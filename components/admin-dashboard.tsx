"use client"

import { useState, useEffect, useCallback } from "react"
import { ref, onValue, remove, query, orderByChild } from "firebase/database"
import { signOut } from "firebase/auth"
import type { User } from "firebase/auth"
import { auth, database } from "@/lib/firebase"
import { motion, AnimatePresence } from "framer-motion"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import { Badge } from "@/components/ui/badge"
import { ScrollArea } from "@/components/ui/scroll-area"
import { Skeleton } from "@/components/ui/skeleton"
import { Input } from "@/components/ui/input"
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog"
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import { toast } from "sonner"
import {
  MessageSquare,
  Image as ImageIcon,
  Trash2,
  LogOut,
  Search,
  RefreshCw,
  ShieldCheck,
  Clock,
  User as UserIcon,
  X,
  Inbox,
  Loader2,
  AlertTriangle,
} from "lucide-react"

interface Message {
  id: string
  text?: string
  username?: string
  userId?: string
  timestamp?: number
  imageHash?: string
  replyTo?: {
    id: string
    username: string
    text: string
  }
  [key: string]: unknown
}

// Images in Firebase are stored as { [hash]: dataUrl }
interface ImageMap {
  [hash: string]: string
}

const listItemVariants = {
  hidden: { opacity: 0, y: 8 },
  visible: (i: number) => ({
    opacity: 1,
    y: 0,
    transition: { delay: i * 0.03, duration: 0.3, ease: [0.22, 1, 0.36, 1] },
  }),
  exit: {
    opacity: 0,
    x: -30,
    scale: 0.95,
    transition: { duration: 0.25, ease: "easeInOut" },
  },
}

function formatTimestamp(ts?: number) {
  if (!ts) return "Unknown time"
  const d = new Date(ts)
  const now = new Date()
  const isToday = d.toDateString() === now.toDateString()
  if (isToday) {
    return d.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })
  }
  return d.toLocaleDateString([], { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" })
}

function EmptyState({ icon: Icon, title, description }: { icon: React.ElementType; title: string; description: string }) {
  return (
    <motion.div
      initial={{ opacity: 0, scale: 0.95 }}
      animate={{ opacity: 1, scale: 1 }}
      transition={{ duration: 0.4 }}
      className="flex flex-col items-center justify-center gap-4 py-20"
    >
      <div className="flex size-16 items-center justify-center rounded-full bg-secondary">
        <Icon className="size-8 text-muted-foreground" />
      </div>
      <div className="text-center">
        <p className="text-lg font-medium text-foreground">{title}</p>
        <p className="mt-1 text-sm text-muted-foreground">{description}</p>
      </div>
    </motion.div>
  )
}

function LoadingSkeleton() {
  return (
    <div className="flex flex-col gap-3 p-1">
      {Array.from({ length: 5 }).map((_, i) => (
        <div key={i} className="flex items-start gap-3 rounded-lg border border-border bg-card/50 p-4">
          <Skeleton className="size-9 shrink-0 rounded-full" />
          <div className="flex-1 space-y-2">
            <Skeleton className="h-4 w-28" />
            <Skeleton className="h-3 w-full" />
            <Skeleton className="h-3 w-1/2" />
          </div>
        </div>
      ))}
    </div>
  )
}

export function AdminDashboard({ user }: { user: User }) {
  const [messages, setMessages] = useState<Message[]>([])
  const [imageMap, setImageMap] = useState<ImageMap>({})
  const [loadingMessages, setLoadingMessages] = useState(true)
  const [loadingImages, setLoadingImages] = useState(true)
  const [search, setSearch] = useState("")
  const [deletingId, setDeletingId] = useState<string | null>(null)
  const [previewImage, setPreviewImage] = useState<string | null>(null)

  useEffect(() => {
    const messagesRef = query(ref(database, "messages"), orderByChild("timestamp"))
    const unsubMessages = onValue(messagesRef, (snapshot) => {
      const data = snapshot.val()
      if (data) {
        const list: Message[] = Object.entries(data).map(([id, val]) => ({
          id,
          ...(val as Omit<Message, "id">),
        }))
        list.sort((a, b) => (b.timestamp ?? 0) - (a.timestamp ?? 0))
        setMessages(list)
      } else {
        setMessages([])
      }
      setLoadingMessages(false)
    })

    const imagesRef = ref(database, "images")
    const unsubImages = onValue(imagesRef, (snapshot) => {
      const data = snapshot.val()
      if (data) {
        setImageMap(data as ImageMap)
      } else {
        setImageMap({})
      }
      setLoadingImages(false)
    })

    return () => {
      unsubMessages()
      unsubImages()
    }
  }, [])

  const handleDeleteMessage = useCallback(async (id: string, imageHash?: string) => {
    setDeletingId(id)
    try {
      await remove(ref(database, `messages/${id}`))
      if (imageHash) {
        await remove(ref(database, `images/${imageHash}`))
      }
      toast.success("Message deleted successfully.")
    } catch {
      toast.error("Failed to delete message.")
    } finally {
      setDeletingId(null)
    }
  }, [])

  const handleDeleteImage = useCallback(async (hash: string) => {
    setDeletingId(hash)
    try {
      await remove(ref(database, `images/${hash}`))
      // Also delete any messages that reference this image
      const linkedMessages = messages.filter((m) => m.imageHash === hash)
      for (const msg of linkedMessages) {
        await remove(ref(database, `messages/${msg.id}`))
      }
      toast.success(
        linkedMessages.length > 0
          ? "Image and associated message deleted."
          : "Image deleted successfully."
      )
    } catch {
      toast.error("Failed to delete image.")
    } finally {
      setDeletingId(null)
    }
  }, [messages])

  const handleDeleteAllMessages = useCallback(async () => {
    try {
      await remove(ref(database, "messages"))
      await remove(ref(database, "images"))
      toast.success("All messages and images deleted.")
    } catch {
      toast.error("Failed to delete all messages.")
    }
  }, [])

  const handleDeleteAllImages = useCallback(async () => {
    try {
      await remove(ref(database, "images"))
      // Delete all messages that have an imageHash
      const linkedMessages = messages.filter((m) => m.imageHash)
      for (const msg of linkedMessages) {
        await remove(ref(database, `messages/${msg.id}`))
      }
      toast.success(
        linkedMessages.length > 0
          ? `All images and ${linkedMessages.length} associated message(s) deleted.`
          : "All images deleted."
      )
    } catch {
      toast.error("Failed to delete all images.")
    }
  }, [messages])

  const handleSignOut = useCallback(async () => {
    await signOut(auth)
    toast("Signed out.")
  }, [])

  const imageEntries = Object.entries(imageMap)
  const imageCount = imageEntries.length

  const filteredMessages = messages.filter((m) => {
    if (!search) return true
    const q = search.toLowerCase()
    return (
      (m.text?.toLowerCase().includes(q)) ||
      (m.username?.toLowerCase().includes(q))
    )
  })

  const filteredImages = imageEntries.filter(([hash]) => {
    if (!search) return true
    return hash.toLowerCase().includes(search.toLowerCase())
  })

  return (
    <div className="flex min-h-screen flex-col bg-background">
      {/* Subtle radial background */}
      <div
        className="pointer-events-none fixed inset-0"
        style={{
          background:
            "radial-gradient(ellipse 60% 40% at 50% 0%, oklch(0.22 0.02 260 / 0.25), transparent)",
        }}
      />

      {/* Header */}
      <motion.header
        initial={{ opacity: 0, y: -10 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.4 }}
        className="sticky top-0 z-30 border-b border-border bg-background/80 backdrop-blur-xl"
      >
        <div className="mx-auto flex h-16 max-w-5xl items-center justify-between gap-4 px-4 sm:px-6">
          <div className="flex items-center gap-3">
            <div className="flex size-9 items-center justify-center rounded-lg bg-secondary">
              <ShieldCheck className="size-5 text-foreground" />
            </div>
            <div className="hidden sm:block">
              <h1 className="text-sm font-semibold text-foreground">Noct Admin Chat</h1>
              <p className="text-xs text-muted-foreground">{user.email}</p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <Badge variant="outline" className="hidden gap-1.5 sm:flex">
              <span className="size-1.5 rounded-full bg-emerald-500 pulse-glow" style={{ color: "oklch(0.7 0.2 155)" }} />
              Live
            </Badge>
            <Button variant="ghost" size="sm" onClick={handleSignOut} className="gap-1.5 text-muted-foreground hover:text-foreground">
              <LogOut className="size-4" />
              <span className="hidden sm:inline">Sign Out</span>
            </Button>
          </div>
        </div>
      </motion.header>

      {/* Main Content */}
      <main className="relative mx-auto w-full max-w-5xl flex-1 px-4 py-6 sm:px-6">
        <motion.div
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.4, delay: 0.1 }}
        >
          {/* Stats */}
          <div className="mb-6 grid grid-cols-2 gap-3 sm:grid-cols-4">
            {[
              { label: "Messages", value: messages.length, icon: MessageSquare },
              { label: "Images", value: imageCount, icon: ImageIcon },
            ].map((stat, i) => (
              <motion.div
                key={stat.label}
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ delay: 0.15 + i * 0.05 }}
              >
                <Card className="border-border bg-card/60 backdrop-blur-sm">
                  <CardContent className="flex items-center gap-3 py-3">
                    <div className="flex size-9 items-center justify-center rounded-lg bg-secondary">
                      <stat.icon className="size-4 text-muted-foreground" />
                    </div>
                    <div>
                      <p className="text-2xl font-semibold tabular-nums text-foreground">{stat.value}</p>
                      <p className="text-xs text-muted-foreground">{stat.label}</p>
                    </div>
                  </CardContent>
                </Card>
              </motion.div>
            ))}
          </div>

          {/* Search */}
          <div className="relative mb-4">
            <Search className="absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              placeholder="Search messages, senders..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="h-10 bg-card/60 pl-9 backdrop-blur-sm"
            />
            {search && (
              <button
                onClick={() => setSearch("")}
                className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
                aria-label="Clear search"
              >
                <X className="size-4" />
              </button>
            )}
          </div>

          {/* Tabs */}
          <Tabs defaultValue="messages" className="gap-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <TabsList className="bg-secondary/60 backdrop-blur-sm">
                <TabsTrigger value="messages" className="gap-1.5">
                  <MessageSquare className="size-3.5" />
                  Messages
                  {messages.length > 0 && (
                    <Badge variant="secondary" className="ml-1 h-5 text-[10px]">
                      {messages.length}
                    </Badge>
                  )}
                </TabsTrigger>
                <TabsTrigger value="images" className="gap-1.5">
                  <ImageIcon className="size-3.5" />
                  Images
                  {imageCount > 0 && (
                    <Badge variant="secondary" className="ml-1 h-5 text-[10px]">
                      {imageCount}
                    </Badge>
                  )}
                </TabsTrigger>
              </TabsList>

              <div className="flex gap-2">
                <AlertDialog>
                  <AlertDialogTrigger asChild>
                    <Button variant="destructive" size="sm" className="gap-1.5" disabled={messages.length === 0 && imageCount === 0}>
                      <Trash2 className="size-3.5" />
                      <span className="hidden sm:inline">Delete All</span>
                    </Button>
                  </AlertDialogTrigger>

                  <AlertDialogContent>
                    <AlertDialogHeader>
                      <AlertDialogTitle className="flex items-center gap-2">
                        <AlertTriangle className="size-5 text-destructive" />
                        Delete all data?
                      </AlertDialogTitle>
                      <AlertDialogDescription>
                        This will permanently delete all messages and images from the database. This action cannot be undone.
                      </AlertDialogDescription>
                    </AlertDialogHeader>
                    <AlertDialogFooter>
                      <AlertDialogCancel>Cancel</AlertDialogCancel>
                      <AlertDialogAction
                        className="bg-destructive text-white hover:bg-destructive/90"
                        onClick={async () => {
                          await handleDeleteAllMessages()
                          await handleDeleteAllImages()
                        }}
                      >
                        Delete Everything
                      </AlertDialogAction>
                    </AlertDialogFooter>
                  </AlertDialogContent>
                </AlertDialog>
              </div>
            </div>

            {/* Messages Tab */}
            <TabsContent value="messages">
              <Card className="border-border bg-card/40 backdrop-blur-sm">
                <CardHeader className="flex-row items-center justify-between">
                  <div>
                    <CardTitle className="text-base">Chat Messages</CardTitle>
                    <CardDescription>
                      {filteredMessages.length} message{filteredMessages.length !== 1 ? "s" : ""}{" "}
                      {search && `matching "${search}"`}
                    </CardDescription>
                  </div>
                  {messages.length > 0 && (
                    <AlertDialog>
                      <AlertDialogTrigger asChild>
                        <Button variant="outline" size="sm" className="gap-1.5">
                          <Trash2 className="size-3.5" />
                          Clear All
                        </Button>
                      </AlertDialogTrigger>
                      <AlertDialogContent>
                        <AlertDialogHeader>
                          <AlertDialogTitle>Delete all messages?</AlertDialogTitle>
                          <AlertDialogDescription>
                            This will permanently remove all {messages.length} messages from the database.
                          </AlertDialogDescription>
                        </AlertDialogHeader>
                        <AlertDialogFooter>
                          <AlertDialogCancel>Cancel</AlertDialogCancel>
                          <AlertDialogAction
                            className="bg-destructive text-white hover:bg-destructive/90"
                            onClick={handleDeleteAllMessages}
                          >
                            Delete All Messages
                          </AlertDialogAction>
                        </AlertDialogFooter>
                      </AlertDialogContent>
                    </AlertDialog>
                  )}
                </CardHeader>
                <CardContent>
                  {loadingMessages ? (
                    <LoadingSkeleton />
                  ) : filteredMessages.length === 0 ? (
                    <EmptyState
                      icon={search ? Search : Inbox}
                      title={search ? "No messages found" : "No messages"}
                      description={search ? `No messages matching "${search}"` : "Messages will appear here in real-time"}
                    />
                  ) : (
                    <ScrollArea className="h-[calc(100vh-420px)] min-h-[300px]">
                      <div className="flex flex-col gap-2 pr-3">
                        <AnimatePresence mode="popLayout">
                          {filteredMessages.map((msg, i) => (
                            <motion.div
                              key={msg.id}
                              custom={i}
                              variants={listItemVariants}
                              initial="hidden"
                              animate="visible"
                              exit="exit"
                              layout
                              className="group relative flex items-start gap-3 rounded-lg border border-border bg-background/50 p-4 transition-colors hover:bg-secondary/30"
                            >
                              <div className="flex size-9 shrink-0 items-center justify-center rounded-full bg-secondary">
                                <UserIcon className="size-4 text-muted-foreground" />
                              </div>
                                <div className="min-w-0 flex-1">
                                <div className="flex items-center gap-2">
                                  <span className="truncate text-sm font-medium text-foreground">
                                    {msg.username || "Unknown"}
                                  </span>
                                  <span className="flex shrink-0 items-center gap-1 text-xs text-muted-foreground">
                                    <Clock className="size-3" />
                                    {formatTimestamp(msg.timestamp)}
                                  </span>
                                </div>
                                {msg.replyTo && (
                                  <div className="mt-1 rounded border-l-2 border-muted-foreground/30 bg-secondary/40 px-2 py-1">
                                    <p className="text-[11px] text-muted-foreground">
                                      Replying to <span className="font-medium text-foreground/70">{msg.replyTo.username}</span>
                                    </p>
                                    <p className="text-xs text-muted-foreground/70 truncate">{msg.replyTo.text}</p>
                                  </div>
                                )}
                                {msg.text && (
                                  <p className="mt-1 text-sm leading-relaxed text-muted-foreground break-words">
                                    {msg.text}
                                  </p>
                                )}
                                {msg.imageHash && imageMap[msg.imageHash] && (
                                  <button
                                    onClick={() => setPreviewImage(imageMap[msg.imageHash!])}
                                    className="mt-2 overflow-hidden rounded-md border border-border"
                                  >
                                    <img
                                      src={imageMap[msg.imageHash]}
                                      alt="Message attachment"
                                      className="max-h-40 max-w-[260px] object-cover transition-transform hover:scale-105"
                                      loading="lazy"
                                    />
                                  </button>
                                )}
                              </div>
                              <AlertDialog>
                                <AlertDialogTrigger asChild>
                                  <Button
                                    variant="ghost"
                                    size="icon-sm"
                                    className="shrink-0 opacity-0 transition-opacity group-hover:opacity-100 text-muted-foreground hover:text-destructive"
                                    disabled={deletingId === msg.id}
                                  >
                                    {deletingId === msg.id ? (
                                      <Loader2 className="size-4 animate-spin" />
                                    ) : (
                                      <Trash2 className="size-4" />
                                    )}
                                  </Button>
                                </AlertDialogTrigger>
                                <AlertDialogContent>
                                  <AlertDialogHeader>
                                    <AlertDialogTitle>Delete this message?</AlertDialogTitle>
                                    <AlertDialogDescription>
                                      {msg.text
                                        ? `"${msg.text.slice(0, 80)}${msg.text.length > 80 ? "..." : ""}"`
                                        : "This message"}{" "}
                                      will be permanently removed.
                                    </AlertDialogDescription>
                                  </AlertDialogHeader>
                                  <AlertDialogFooter>
                                    <AlertDialogCancel>Cancel</AlertDialogCancel>
                                    <AlertDialogAction
                                      className="bg-destructive text-white hover:bg-destructive/90"
                                      onClick={() => handleDeleteMessage(msg.id, msg.imageHash)}
                                    >
                                      Delete
                                    </AlertDialogAction>
                                  </AlertDialogFooter>
                                </AlertDialogContent>
                              </AlertDialog>
                            </motion.div>
                          ))}
                        </AnimatePresence>
                      </div>
                    </ScrollArea>
                  )}
                </CardContent>
              </Card>
            </TabsContent>

            {/* Images Tab */}
            <TabsContent value="images">
              <Card className="border-border bg-card/40 backdrop-blur-sm">
                <CardHeader className="flex-row items-center justify-between">
                  <div>
                    <CardTitle className="text-base">Images</CardTitle>
                    <CardDescription>
                      {filteredImages.length} image{filteredImages.length !== 1 ? "s" : ""}{" "}
                      {search && `matching "${search}"`}
                    </CardDescription>
                  </div>
                  {imageCount > 0 && (
                    <AlertDialog>
                      <AlertDialogTrigger asChild>
                        <Button variant="outline" size="sm" className="gap-1.5">
                          <Trash2 className="size-3.5" />
                          Clear All
                        </Button>
                      </AlertDialogTrigger>
                      <AlertDialogContent>
                        <AlertDialogHeader>
                          <AlertDialogTitle>Delete all images?</AlertDialogTitle>
                          <AlertDialogDescription>
                            This will permanently remove all {imageCount} images from the database.
                          </AlertDialogDescription>
                        </AlertDialogHeader>
                        <AlertDialogFooter>
                          <AlertDialogCancel>Cancel</AlertDialogCancel>
                          <AlertDialogAction
                            className="bg-destructive text-white hover:bg-destructive/90"
                            onClick={handleDeleteAllImages}
                          >
                            Delete All Images
                          </AlertDialogAction>
                        </AlertDialogFooter>
                      </AlertDialogContent>
                    </AlertDialog>
                  )}
                </CardHeader>
                <CardContent>
                  {loadingImages ? (
                    <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
                      {Array.from({ length: 6 }).map((_, i) => (
                        <Skeleton key={i} className="aspect-square rounded-lg" />
                      ))}
                    </div>
                  ) : filteredImages.length === 0 ? (
                    <EmptyState
                      icon={search ? Search : ImageIcon}
                      title={search ? "No images found" : "No images"}
                      description={search ? `No images matching "${search}"` : "Images will appear here in real-time"}
                    />
                  ) : (
                    <ScrollArea className="h-[calc(100vh-420px)] min-h-[300px]">
                      <div className="grid grid-cols-2 gap-3 pr-3 sm:grid-cols-3">
                        <AnimatePresence mode="popLayout">
                          {filteredImages.map(([hash, dataUrl], i) => (
                              <motion.div
                                key={hash}
                                custom={i}
                                variants={listItemVariants}
                                initial="hidden"
                                animate="visible"
                                exit="exit"
                                layout
                                className="group relative overflow-hidden rounded-lg border border-border bg-background/50"
                              >
                                <button
                                  onClick={() => setPreviewImage(dataUrl)}
                                  className="block w-full"
                                >
                                  <img
                                    src={dataUrl}
                                    alt="Uploaded image"
                                    className="aspect-square w-full object-cover transition-transform duration-300 group-hover:scale-105"
                                    loading="lazy"
                                  />
                                </button>
                                <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/80 via-black/40 to-transparent p-3 pt-8 opacity-0 transition-opacity duration-200 group-hover:opacity-100">
                                  <p className="truncate text-xs font-mono text-white/80">
                                    {hash.slice(0, 12)}...
                                  </p>
                                </div>
                                <AlertDialog>
                                  <AlertDialogTrigger asChild>
                                    <Button
                                      variant="destructive"
                                      size="icon-sm"
                                      className="absolute right-2 top-2 opacity-0 transition-opacity group-hover:opacity-100"
                                      disabled={deletingId === hash}
                                    >
                                      {deletingId === hash ? (
                                        <Loader2 className="size-3.5 animate-spin" />
                                      ) : (
                                        <Trash2 className="size-3.5" />
                                      )}
                                    </Button>
                                  </AlertDialogTrigger>
                                  <AlertDialogContent>
                                    <AlertDialogHeader>
                                      <AlertDialogTitle>Delete this image?</AlertDialogTitle>
                                      <AlertDialogDescription>
                                        This image will be permanently removed from the database.
                                      </AlertDialogDescription>
                                    </AlertDialogHeader>
                                    <AlertDialogFooter>
                                      <AlertDialogCancel>Cancel</AlertDialogCancel>
                                      <AlertDialogAction
                                        className="bg-destructive text-white hover:bg-destructive/90"
                                        onClick={() => handleDeleteImage(hash)}
                                      >
                                        Delete
                                      </AlertDialogAction>
                                    </AlertDialogFooter>
                                  </AlertDialogContent>
                                </AlertDialog>
                              </motion.div>
                            ))}
                        </AnimatePresence>
                      </div>
                    </ScrollArea>
                  )}
                </CardContent>
              </Card>
            </TabsContent>
          </Tabs>
        </motion.div>
      </main>

      {/* Image Preview Dialog */}
      <Dialog open={!!previewImage} onOpenChange={(open) => !open && setPreviewImage(null)}>
        <DialogContent className="max-w-3xl border-border bg-card p-2 sm:p-4">
          <DialogHeader className="sr-only">
            <DialogTitle>Image Preview</DialogTitle>
          </DialogHeader>
          {previewImage && (
            <img
              src={previewImage}
              alt="Preview"
              className="w-full rounded-md object-contain"
              style={{ maxHeight: "80vh" }}
            />
          )}
        </DialogContent>
      </Dialog>
    </div>
  )
}
