'use client'

import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type FormEvent,
  type KeyboardEvent,
} from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import {
  AlertCircle,
  ArrowLeft,
  Check,
  CheckCheck,
  ExternalLink,
  MessageSquare,
  RotateCcw,
  Send,
  ShieldAlert,
  ShieldCheck,
} from 'lucide-react'
import { useRealtimeMessages } from '@/components/dashboard/RealtimeMessagesProvider'
import { ReportDialogButton } from '@/components/reports/ReportDialogButton'
import { Avatar, Badge, Button, Card, EmptyState, Skeleton } from '@/components/ui'
import { cn } from '@/lib/cn'
import { formatPkr, formatShortDate } from '@/lib/format'
import type { MessageBusEvent } from '@/server/realtime/message-bus'
import type {
  ConversationSummaryDto,
  MessageItemDto,
} from '@/server/services/messaging'

type UiMessage = MessageItemDto & {
  optimisticKey?: string
  pending?: boolean
  failed?: boolean
  errorMessage?: string
}

function formatTimeOnly(iso: string): string {
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) return ''
  return new Intl.DateTimeFormat('en-US', {
    hour: 'numeric',
    minute: '2-digit',
  }).format(date)
}

function getDayKey(iso: string): string {
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return 'unknown'
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

function formatDayLabel(iso: string): string {
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) return ''
  const now = new Date()
  const todayKey = getDayKey(now.toISOString())
  const yesterday = new Date(now)
  yesterday.setDate(now.getDate() - 1)
  const yesterdayKey = getDayKey(yesterday.toISOString())
  const key = getDayKey(iso)
  if (key === todayKey) return 'Today'
  if (key === yesterdayKey) return 'Yesterday'
  return formatShortDate(iso)
}

function formatRelativeTime(iso: string | null): string {
  if (!iso) return ''
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return ''
  const now = new Date()
  if (getDayKey(iso) === getDayKey(now.toISOString())) {
    return formatTimeOnly(iso)
  }
  return formatShortDate(iso)
}

export function MessagesClient({
  currentUserId,
  initialConversations,
  initialSelectedConversationId,
}: {
  currentUserId: number
  initialConversations: ConversationSummaryDto[]
  initialSelectedConversationId: number | null
}) {
  const router = useRouter()
  const { connectionState, refreshUnreadCount, subscribeEvents, noteObservedMessageId } =
    useRealtimeMessages()

  const [conversations, setConversations] = useState<ConversationSummaryDto[]>(initialConversations)
  const [selectedId, setSelectedId] = useState<number | null>(initialSelectedConversationId)
  const [messages, setMessages] = useState<UiMessage[]>([])
  const [loadingMessages, setLoadingMessages] = useState(Boolean(initialSelectedConversationId))
  const [detailError, setDetailError] = useState<string | null>(null)
  const [draft, setDraft] = useState('')
  const [sending, setSending] = useState(false)

  const selectedIdRef = useRef<number | null>(selectedId)
  const bottomAnchorRef = useRef<HTMLDivElement | null>(null)

  useEffect(() => {
    selectedIdRef.current = selectedId
  }, [selectedId])

  const selectedConversation = useMemo(
    () => conversations.find((c) => c.id === selectedId) ?? null,
    [conversations, selectedId],
  )

  const scrollToBottom = useCallback(() => {
    window.requestAnimationFrame(() => {
      bottomAnchorRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' })
    })
  }, [])

  const markAsRead = useCallback(
    async (conversationId: number) => {
      try {
        const res = await fetch(`/api/messages/conversations/${conversationId}/read`, {
          method: 'POST',
        })
        if (!res.ok) return
        const data = await res.json().catch(() => null)
        const readAt: string = data?.readAt ?? new Date().toISOString()

        setConversations((prev) =>
          prev.map((c) => (c.id === conversationId ? { ...c, unreadCount: 0 } : c)),
        )
        setMessages((prev) =>
          prev.map((m) => (!m.isOwnMessage && !m.readAt ? { ...m, readAt } : m)),
        )
        await refreshUnreadCount()
      } catch {
        // Ignore transient mark-read failures; user can reload or next read succeeds.
      }
    },
    [refreshUnreadCount],
  )

  const refreshConversationsList = useCallback(async () => {
    try {
      const res = await fetch('/api/messages/conversations', { cache: 'no-store' })
      if (!res.ok) return
      const data = await res.json().catch(() => null)
      if (data && Array.isArray(data.conversations)) {
        setConversations(data.conversations)
      }
    } catch {
      // Non-fatal
    }
  }, [])

  const loadConversationDetail = useCallback(
    async (conversationId: number) => {
      try {
        const res = await fetch(`/api/messages/conversations/${conversationId}`, {
          cache: 'no-store',
        })
        const data = await res.json().catch(() => null)
        if (!res.ok || !data?.conversation) {
          setDetailError(
            (typeof data?.error === 'object' ? data.error?.message : data?.error) ??
              'Could not load this conversation.',
          )
          setMessages([])
          return
        }

        const loadedMsgs: MessageItemDto[] = Array.isArray(data.messages) ? data.messages : []
        for (const msg of loadedMsgs) {
          noteObservedMessageId(msg.id)
        }

        setConversations((prev) => {
          const exists = prev.some((c) => c.id === data.conversation.id)
          if (!exists) return [data.conversation, ...prev]
          return prev.map((c) => (c.id === data.conversation.id ? data.conversation : c))
        })
        setMessages(loadedMsgs)
        scrollToBottom()

        const hasUnreadIncoming = loadedMsgs.some((m) => !m.isOwnMessage && !m.readAt)
        if (hasUnreadIncoming || data.conversation.unreadCount > 0) {
          await markAsRead(conversationId)
        }
      } catch {
        setDetailError('Network error while loading conversation.')
      } finally {
        setLoadingMessages(false)
      }
    },
    [markAsRead, noteObservedMessageId, scrollToBottom],
  )

  useEffect(() => {
    if (!selectedId) return
    void Promise.resolve().then(() => loadConversationDetail(selectedId))
  }, [selectedId, loadConversationDetail])

  // Real-time SSE event handler shared through RealtimeMessagesProvider
  useEffect(() => {
    const unsubscribe = subscribeEvents((event: MessageBusEvent) => {
      if (event.type === 'message.created') {
        const incoming = event.message
        const isCurrentConv = selectedIdRef.current === incoming.conversationId
        const isOwn = incoming.senderId === currentUserId

        // Refresh list metadata / reorder cleanly (and handle newly created conversations)
        setConversations((prev) => {
          const target = prev.find((c) => c.id === incoming.conversationId)
          if (!target) {
            void refreshConversationsList()
            return prev
          }
          const updated: ConversationSummaryDto = {
            ...target,
            lastMessagePreview:
              incoming.body.length > 140 ? `${incoming.body.slice(0, 140)}…` : incoming.body,
            lastMessageAt: incoming.createdAt,
            unreadCount: isCurrentConv || isOwn ? target.unreadCount : target.unreadCount + 1,
          }
          return [updated, ...prev.filter((c) => c.id !== incoming.conversationId)]
        })

        if (isCurrentConv) {
          setMessages((prev) => {
            if (prev.some((m) => m.id === incoming.id)) {
              return prev
            }
            // Also deduplicate matching optimistic message just in case SSE arrives before fetch finishes
            const normalizedIncoming: UiMessage = {
              id: incoming.id,
              conversationId: incoming.conversationId,
              senderId: incoming.senderId,
              isOwnMessage: isOwn,
              body: incoming.body,
              readAt: incoming.readAt,
              createdAt: incoming.createdAt,
            }
            const next = [...prev, normalizedIncoming]
            next.sort((a, b) => {
              const tDiff = new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime()
              return tDiff !== 0 ? tDiff : a.id - b.id
            })
            return next
          })
          scrollToBottom()

          if (!isOwn) {
            void markAsRead(incoming.conversationId)
          }
        }
      } else if (event.type === 'conversation.read') {
        if (event.readerUserId !== currentUserId && selectedIdRef.current === event.conversationId) {
          setMessages((prev) =>
            prev.map((m) =>
              m.isOwnMessage && !m.readAt ? { ...m, readAt: event.readAt } : m,
            ),
          )
        }
      }
    })

    return unsubscribe
  }, [
    currentUserId,
    markAsRead,
    refreshConversationsList,
    scrollToBottom,
    subscribeEvents,
  ])

  function handleSelectConversation(conversationId: number) {
    setDetailError(null)
    setLoadingMessages(conversationId !== selectedId)
    setSelectedId(conversationId)
    router.replace(`/dashboard/messages?c=${conversationId}`, { scroll: false })
  }

  function handleBackToList() {
    setSelectedId(null)
    setMessages([])
    setDetailError(null)
    router.replace('/dashboard/messages', { scroll: false })
  }

  async function transmitMessage(conversationId: number, text: string, optimisticKey: string) {
    try {
      const res = await fetch(`/api/messages/conversations/${conversationId}/messages`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ body: text }),
      })
      const data = await res.json().catch(() => null)
      if (!res.ok || !data?.message) {
        const errMsg =
          (typeof data?.error === 'object' ? data.error?.message : data?.error) ??
          'Message failed to send.'
        setMessages((prev) =>
          prev.map((m) =>
            m.optimisticKey === optimisticKey
              ? { ...m, pending: false, failed: true, errorMessage: errMsg }
              : m,
          ),
        )
        return
      }

      const persisted = data.message as MessageItemDto
      noteObservedMessageId(persisted.id)

      setMessages((prev) => {
        const withoutOpt = prev.filter(
          (m) => m.optimisticKey !== optimisticKey && m.id !== persisted.id,
        )
        const next = [...withoutOpt, persisted]
        next.sort((a, b) => {
          const tDiff = new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime()
          return tDiff !== 0 ? tDiff : a.id - b.id
        })
        return next
      })

      setConversations((prev) => {
        const target = prev.find((c) => c.id === conversationId)
        if (!target) return prev
        const updated: ConversationSummaryDto = {
          ...target,
          lastMessagePreview:
            persisted.body.length > 140 ? `${persisted.body.slice(0, 140)}…` : persisted.body,
          lastMessageAt: persisted.createdAt,
        }
        return [updated, ...prev.filter((c) => c.id !== conversationId)]
      })
      scrollToBottom()
    } catch {
      setMessages((prev) =>
        prev.map((m) =>
          m.optimisticKey === optimisticKey
            ? {
                ...m,
                pending: false,
                failed: true,
                errorMessage: 'Network error. Check your connection and retry.',
              }
            : m,
        ),
      )
    }
  }

  async function handleSendMessage(event?: FormEvent) {
    event?.preventDefault()
    if (!selectedConversation || selectedConversation.isReadOnly || sending) return

    const trimmed = draft.trim()
    if (!trimmed) return
    if (trimmed.length > 2000) return

    const optimisticKey = `opt-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`
    const nowIso = new Date().toISOString()

    const optimisticMsg: UiMessage = {
      id: -Date.now(),
      conversationId: selectedConversation.id,
      senderId: currentUserId,
      isOwnMessage: true,
      body: trimmed,
      readAt: null,
      createdAt: nowIso,
      optimisticKey,
      pending: true,
      failed: false,
    }

    setDraft('')
    setSending(true)
    setMessages((prev) => [...prev, optimisticMsg])
    scrollToBottom()

    try {
      await transmitMessage(selectedConversation.id, trimmed, optimisticKey)
    } finally {
      setSending(false)
    }
  }

  function handleRetry(msg: UiMessage) {
    if (!msg.optimisticKey) return
    const key = msg.optimisticKey
    setMessages((prev) =>
      prev.map((m) =>
        m.optimisticKey === key ? { ...m, pending: true, failed: false, errorMessage: undefined } : m,
      ),
    )
    void transmitMessage(msg.conversationId, msg.body, key)
  }

  function handleKeyDown(e: KeyboardEvent<HTMLTextAreaElement>) {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault()
      void handleSendMessage()
    }
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Messages</h1>
          <p className="text-sm text-slate-600">
            Private buyer-seller conversations scoped to specific marketplace listings.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <span
            className={cn(
              'inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-medium',
              connectionState === 'live'
                ? 'border-emerald-200 bg-emerald-50 text-emerald-900'
                : connectionState === 'reconnecting'
                  ? 'border-amber-200 bg-amber-50 text-amber-900'
                  : 'border-slate-200 bg-slate-50 text-slate-700',
            )}
          >
            <span
              className={cn(
                'h-2 w-2 rounded-full',
                connectionState === 'live'
                  ? 'bg-emerald-600'
                  : connectionState === 'reconnecting'
                    ? 'bg-amber-600 animate-pulse'
                    : 'bg-slate-400',
              )}
              aria-hidden="true"
            />
            {connectionState === 'live'
              ? 'Live updates on'
              : connectionState === 'reconnecting'
                ? 'Reconnecting…'
                : 'Connecting…'}
          </span>
        </div>
      </div>

      {conversations.length === 0 ? (
        <Card className="p-6">
          <EmptyState
            icon={<MessageSquare className="h-5 w-5" aria-hidden="true" />}
            title="No conversations yet"
            description="When you contact a verified seller on a listing—or a buyer messages you about yours—the conversation appears here."
            action={
              <Link
                href="/browse"
                className="inline-flex h-9 items-center rounded-lg bg-[#0f4c81] px-4 text-sm font-medium text-white hover:bg-[#0c3d68]"
              >
                Browse marketplace
              </Link>
            }
          />
        </Card>
      ) : (
        <div className="grid min-h-[580px] overflow-hidden rounded-xl border border-slate-200 bg-white shadow-xs lg:grid-cols-[320px_1fr]">
          {/* Conversation list */}
          <aside
            aria-label="Conversation threads"
            className={cn(
              'flex flex-col border-b border-slate-200 lg:border-r lg:border-b-0',
              selectedId !== null ? 'hidden lg:flex' : 'flex',
            )}
          >
            <div className="border-b border-slate-100 px-4 py-3 text-xs font-semibold tracking-wide text-slate-500 uppercase">
              Conversations ({conversations.length})
            </div>

            <div className="flex-1 divide-y divide-slate-100 overflow-y-auto">
              {conversations.map((conv) => {
                const active = conv.id === selectedId
                return (
                  <button
                    key={conv.id}
                    type="button"
                    onClick={() => handleSelectConversation(conv.id)}
                    className={cn(
                      'flex w-full items-start gap-3 px-4 py-3 text-left transition-colors cursor-pointer',
                      active ? 'bg-sky-50/70' : 'hover:bg-slate-50',
                    )}
                  >
                    <Avatar
                      name={conv.counterparty.displayName}
                      src={
                        conv.counterparty.avatarFileId
                          ? `/api/files/${conv.counterparty.avatarFileId}?variant=thumb`
                          : null
                      }
                      size="sm"
                      verified={conv.counterparty.isVerified}
                    />

                    <div className="min-w-0 flex-1">
                      <div className="flex items-center justify-between gap-2">
                        <span className="truncate text-sm font-semibold text-slate-900">
                          {conv.counterparty.displayName}
                        </span>
                        <span className="shrink-0 text-[11px] text-slate-500">
                          {formatRelativeTime(conv.lastMessageAt ?? conv.createdAt)}
                        </span>
                      </div>

                      <div className="mt-0.5 flex items-center gap-1.5">
                        <span className="truncate text-xs font-medium text-[#0f4c81]">
                          {conv.listing.title}
                        </span>
                      </div>

                      <div className="mt-1 flex items-center justify-between gap-2">
                        <p className="truncate text-xs text-slate-600">
                          {conv.lastMessagePreview ?? 'No messages yet'}
                        </p>
                        {conv.unreadCount > 0 ? (
                          <span className="inline-flex min-w-5 shrink-0 items-center justify-center rounded-full bg-[#0f4c81] px-1.5 py-0.5 text-[10px] font-bold text-white">
                            {conv.unreadCount}
                          </span>
                        ) : null}
                      </div>
                    </div>
                  </button>
                )
              })}
            </div>
          </aside>

          {/* Active conversation thread */}
          <section
            aria-label="Active conversation"
            className={cn(
              'flex min-h-[540px] flex-col bg-slate-50/40',
              selectedId === null ? 'hidden lg:flex' : 'flex',
            )}
          >
            {!selectedConversation ? (
              <div className="flex flex-1 items-center justify-center p-8 text-center">
                <div className="max-w-sm space-y-2">
                  <MessageSquare className="mx-auto h-8 w-8 text-slate-400" aria-hidden="true" />
                  <p className="text-sm font-semibold text-slate-900">Select a conversation</p>
                  <p className="text-xs text-slate-600">
                    Choose a thread on the left to read messages and respond in real time.
                  </p>
                </div>
              </div>
            ) : (
              <>
                {/* Sticky listing + counterparty header */}
                <div className="border-b border-slate-200 bg-white px-4 py-3">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div className="flex min-w-0 items-center gap-2.5">
                      <button
                        type="button"
                        onClick={handleBackToList}
                        className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-slate-200 text-slate-700 hover:bg-slate-100 lg:hidden cursor-pointer"
                        aria-label="Back to conversation list"
                      >
                        <ArrowLeft className="h-4 w-4" aria-hidden="true" />
                      </button>

                      <Avatar
                        name={selectedConversation.counterparty.displayName}
                        src={
                          selectedConversation.counterparty.avatarFileId
                            ? `/api/files/${selectedConversation.counterparty.avatarFileId}?variant=thumb`
                            : null
                        }
                        size="sm"
                        verified={selectedConversation.counterparty.isVerified}
                      />

                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <Link
                            href={`/u/${selectedConversation.counterparty.id}`}
                            className="truncate text-sm font-semibold text-slate-900 hover:underline"
                          >
                            {selectedConversation.counterparty.displayName}
                          </Link>
                          {selectedConversation.counterparty.isVerified ? (
                            <Badge variant="success">
                              <ShieldCheck className="mr-1 h-3 w-3" aria-hidden="true" />
                              Verified
                            </Badge>
                          ) : null}
                          <Badge variant="neutral">
                            {selectedConversation.viewerRole === 'BUYER' ? 'Seller' : 'Buyer'}
                          </Badge>
                        </div>

                        <div className="mt-0.5 flex flex-wrap items-center gap-2 text-xs text-slate-600">
                          {selectedConversation.listing.thumbnailFileId ? (
                            // eslint-disable-next-line @next/next/no-img-element -- Authenticated/private thumbnail route
                            <img
                              src={`/api/files/${selectedConversation.listing.thumbnailFileId}?variant=thumb`}
                              alt={selectedConversation.listing.title}
                              className="h-5 w-5 rounded border border-slate-200 object-cover"
                            />
                          ) : null}
                          <span className="truncate font-medium text-slate-800">
                            {selectedConversation.listing.title}
                          </span>
                          <span>·</span>
                          <span className="font-semibold text-slate-900">
                            {formatPkr(selectedConversation.listing.pricePkr)}
                          </span>
                          {selectedConversation.listing.isPubliclyVisible ? (
                            <Link
                              href={`/listings/${selectedConversation.listing.slugId}`}
                              className="inline-flex items-center gap-1 font-medium text-[#0f4c81] hover:underline"
                            >
                              View listing
                              <ExternalLink className="h-3 w-3" aria-hidden="true" />
                            </Link>
                          ) : (
                            <Badge variant="warning">
                              {selectedConversation.listing.availability === 'SOLD'
                                ? 'Sold'
                                : selectedConversation.listing.status}
                            </Badge>
                          )}
                        </div>
                      </div>
                    </div>

                    <ReportDialogButton
                      targetType="CONVERSATION"
                      targetId={selectedConversation.id}
                      buttonLabel="Report conversation"
                      variant="outline"
                      size="sm"
                    />
                  </div>
                </div>

                {/* Required privacy notice */}
                <div className="border-b border-amber-200/80 bg-amber-50/70 px-4 py-2 text-[11px] leading-relaxed text-amber-950">
                  Reports can be reviewed by SecureMarket admins. Never share passwords or one-time
                  codes. Arrange deals carefully; SecureMarket does not process payments.
                </div>

                {/* Messages stream */}
                <div className="flex-1 space-y-3 overflow-y-auto px-4 py-4">
                  {loadingMessages ? (
                    <div className="space-y-3">
                      <Skeleton className="h-12 w-2/3" />
                      <Skeleton className="ml-auto h-12 w-1/2" />
                      <Skeleton className="h-16 w-3/4" />
                    </div>
                  ) : detailError ? (
                    <div
                      role="alert"
                      className="rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-900"
                    >
                      {detailError}
                    </div>
                  ) : messages.length === 0 ? (
                    <p className="py-8 text-center text-xs text-slate-500">
                      No messages in this conversation yet.
                    </p>
                  ) : (
                    messages.map((msg, index) => {
                      const prev = index > 0 ? messages[index - 1] : null
                      const showDaySeparator =
                        !prev || getDayKey(prev.createdAt) !== getDayKey(msg.createdAt)

                      return (
                        <div key={msg.optimisticKey ?? msg.id} className="space-y-2">
                          {showDaySeparator ? (
                            <div className="flex items-center justify-center py-1">
                              <span className="rounded-full border border-slate-200 bg-white px-2.5 py-0.5 text-[11px] font-medium text-slate-500">
                                {formatDayLabel(msg.createdAt)}
                              </span>
                            </div>
                          ) : null}

                          <div
                            className={cn(
                              'flex flex-col',
                              msg.isOwnMessage ? 'items-end' : 'items-start',
                            )}
                          >
                            <div
                              className={cn(
                                'max-w-[82%] rounded-2xl px-3.5 py-2.5 text-sm leading-relaxed shadow-xs sm:max-w-[70%]',
                                msg.isOwnMessage
                                  ? msg.failed
                                    ? 'border border-red-300 bg-red-50 text-red-950'
                                    : 'bg-[#0f4c81] text-white'
                                  : 'border border-slate-200 bg-white text-slate-900',
                              )}
                            >
                              <p className="whitespace-pre-wrap break-words">{msg.body}</p>
                            </div>

                            <div className="mt-1 flex items-center gap-1.5 px-1 text-[11px] text-slate-500">
                              <span>{formatTimeOnly(msg.createdAt)}</span>
                              {msg.isOwnMessage ? (
                                msg.pending ? (
                                  <span>Sending…</span>
                                ) : msg.failed ? (
                                  <span className="inline-flex items-center gap-1 font-medium text-red-700">
                                    <AlertCircle className="h-3 w-3" aria-hidden="true" />
                                    {msg.errorMessage ?? 'Failed'}
                                    <button
                                      type="button"
                                      onClick={() => handleRetry(msg)}
                                      className="inline-flex items-center gap-0.5 underline hover:text-red-900 cursor-pointer"
                                    >
                                      <RotateCcw className="h-3 w-3" aria-hidden="true" />
                                      Retry
                                    </button>
                                  </span>
                                ) : msg.readAt ? (
                                  <span className="inline-flex items-center gap-0.5 font-medium text-emerald-700">
                                    <CheckCheck className="h-3.5 w-3.5" aria-hidden="true" />
                                    Read
                                  </span>
                                ) : (
                                  <span className="inline-flex items-center gap-0.5 text-slate-500">
                                    <Check className="h-3.5 w-3.5" aria-hidden="true" />
                                    Sent
                                  </span>
                                )
                              ) : null}
                            </div>
                          </div>
                        </div>
                      )
                    })
                  )}
                  <div ref={bottomAnchorRef} />
                </div>

                {/* Composer or Read-Only notice */}
                <div className="border-t border-slate-200 bg-white p-3.5">
                  {selectedConversation.isReadOnly ? (
                    <div className="flex items-start gap-2.5 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2.5 text-xs text-slate-700">
                      <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-slate-500" aria-hidden="true" />
                      <span>
                        {selectedConversation.readOnlyReason ??
                          'This conversation is read-only and no longer accepts new replies.'}
                      </span>
                    </div>
                  ) : (
                    <form onSubmit={handleSendMessage} className="space-y-2">
                      <div className="flex items-end gap-2">
                        <label htmlFor="chat-message-input" className="sr-only">
                          Write a message
                        </label>
                        <textarea
                          id="chat-message-input"
                          value={draft}
                          onChange={(e) => setDraft(e.target.value)}
                          onKeyDown={handleKeyDown}
                          rows={2}
                          maxLength={2000}
                          placeholder="Write your reply (Enter to send, Shift+Enter for new line)..."
                          className="block max-h-32 min-h-[44px] flex-1 resize-y rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-[#0f4c81] focus:outline-none"
                        />
                        <Button
                          type="submit"
                          variant="primary"
                          size="md"
                          disabled={sending || draft.trim().length === 0 || draft.trim().length > 2000}
                          loading={sending}
                        >
                          <Send className="h-4 w-4" aria-hidden="true" />
                          Send
                        </Button>
                      </div>
                      <div className="flex items-center justify-between text-[11px] text-slate-500">
                        <span>Plain text only · Max 2,000 characters</span>
                        <span
                          className={cn(
                            draft.trim().length > 1900 ? 'font-semibold text-amber-800' : '',
                          )}
                        >
                          {draft.trim().length}/2000
                        </span>
                      </div>
                    </form>
                  )}
                </div>
              </>
            )}
          </section>
        </div>
      )}
    </div>
  )
}
