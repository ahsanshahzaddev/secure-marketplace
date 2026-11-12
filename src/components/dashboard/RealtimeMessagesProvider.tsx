'use client'

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from 'react'
import type { MessageBusEvent } from '@/server/realtime/message-bus'

type EventSubscriber = (event: MessageBusEvent) => void

export type SseConnectionState = 'connecting' | 'live' | 'reconnecting' | 'disabled'

interface RealtimeMessagesContextValue {
  unreadCount: number
  connectionState: SseConnectionState
  refreshUnreadCount: () => Promise<void>
  subscribeEvents: (listener: EventSubscriber) => () => void
  noteObservedMessageId: (messageId: number) => void
}

const RealtimeMessagesContext = createContext<RealtimeMessagesContextValue | null>(null)

export function useRealtimeMessages(): RealtimeMessagesContextValue {
  const ctx = useContext(RealtimeMessagesContext)
  if (!ctx) {
    throw new Error('useRealtimeMessages must be used inside <RealtimeMessagesProvider>')
  }
  return ctx
}

const BACKOFF_MS = [1000, 2000, 5000, 10000, 15000]

export function RealtimeMessagesProvider({
  enabled,
  initialUnreadCount,
  children,
}: {
  enabled: boolean
  initialUnreadCount: number
  children: ReactNode
}) {
  const [unreadCount, setUnreadCount] = useState(initialUnreadCount)
  const [connectionState, setConnectionState] = useState<SseConnectionState>('connecting')
  const listenersRef = useRef<Set<EventSubscriber>>(new Set())
  const lastEventIdRef = useRef<number>(0)
  const reconnectAttemptRef = useRef<number>(0)

  const refreshUnreadCount = useCallback(async () => {
    if (!enabled) return
    try {
      const res = await fetch('/api/messages/unread-count', { cache: 'no-store' })
      if (!res.ok) return
      const data = await res.json().catch(() => null)
      if (data && typeof data.unreadCount === 'number') {
        setUnreadCount(data.unreadCount)
      }
    } catch {
      // Transient fetch failure; SSE recovery or next focus will refresh.
    }
  }, [enabled])

  const noteObservedMessageId = useCallback((messageId: number) => {
    if (messageId > lastEventIdRef.current) {
      lastEventIdRef.current = messageId
    }
  }, [])

  const subscribeEvents = useCallback((listener: EventSubscriber) => {
    listenersRef.current.add(listener)
    return () => {
      listenersRef.current.delete(listener)
    }
  }, [])

  useEffect(() => {
    if (!enabled) {
      return
    }

    let disposed = false
    let source: EventSource | null = null
    let retryTimer: number | null = null

    const dispatchEvent = (event: MessageBusEvent) => {
      if (event.type === 'message.created') {
        noteObservedMessageId(event.message.id)
      }
      for (const listener of Array.from(listenersRef.current)) {
        try {
          listener(event)
        } catch {
          // Listener isolation
        }
      }
      void refreshUnreadCount()
    }

    const connect = () => {
      if (disposed) return
      const cursor = lastEventIdRef.current > 0 ? `?afterId=${lastEventIdRef.current}` : ''
      const es = new EventSource(`/api/messages/stream${cursor}`)
      source = es

      es.onopen = () => {
        if (disposed) return
        reconnectAttemptRef.current = 0
        setConnectionState('live')
      }

      es.addEventListener('message.created', (rawEvent) => {
        if (disposed) return
        try {
          const parsed = JSON.parse((rawEvent as MessageEvent).data) as MessageBusEvent
          if (parsed && parsed.type === 'message.created') {
            dispatchEvent(parsed)
          }
        } catch {
          // Ignore malformed frame
        }
      })

      es.addEventListener('conversation.read', (rawEvent) => {
        if (disposed) return
        try {
          const parsed = JSON.parse((rawEvent as MessageEvent).data) as MessageBusEvent
          if (parsed && parsed.type === 'conversation.read') {
            dispatchEvent(parsed)
          }
        } catch {
          // Ignore malformed frame
        }
      })

      es.onerror = () => {
        if (disposed) return
        es.close()
        source = null
        setConnectionState('reconnecting')
        const idx = Math.min(reconnectAttemptRef.current, BACKOFF_MS.length - 1)
        const delay = BACKOFF_MS[idx]
        reconnectAttemptRef.current += 1
        retryTimer = window.setTimeout(connect, delay)
      }
    }

    connect()

    return () => {
      disposed = true
      if (retryTimer !== null) {
        window.clearTimeout(retryTimer)
      }
      if (source) {
        source.close()
      }
    }
  }, [enabled, noteObservedMessageId, refreshUnreadCount])

  return (
    <RealtimeMessagesContext.Provider
      value={{
        unreadCount,
        connectionState: enabled ? connectionState : 'disabled',
        refreshUnreadCount,
        subscribeEvents,
        noteObservedMessageId,
      }}
    >
      {children}
    </RealtimeMessagesContext.Provider>
  )
}
