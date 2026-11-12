export interface RealtimeMessagePayload {
  id: number
  conversationId: number
  senderId: number
  body: string
  readAt: string | null
  createdAt: string
}

export type MessageBusEvent =
  | {
      type: 'message.created'
      conversationId: number
      message: RealtimeMessagePayload
    }
  | {
      type: 'conversation.read'
      conversationId: number
      readerUserId: number
      readAt: string
    }

export type MessageEventListener = (event: MessageBusEvent) => void | Promise<void>

export interface MessageBusSubscription {
  accepted: boolean
  unsubscribe: () => void
}

/**
 * Single-instance pub/sub abstraction for real-time messaging push over SSE.
 * A future multi-instance deployment can swap this implementation for Redis Pub/Sub
 * without modifying messaging services or SSE route handlers.
 */
export interface MessageEventBus {
  readonly maxConnectionsPerUser: number
  subscribe(userId: number, listener: MessageEventListener): MessageBusSubscription
  publishToUsers(userIds: number[], event: MessageBusEvent): Promise<void>
  getActiveConnectionCount(userId: number): number
  resetForTests(): void
}

export const MAX_SSE_CONNECTIONS_PER_USER = 5

class InProcessMessageEventBus implements MessageEventBus {
  readonly maxConnectionsPerUser = MAX_SSE_CONNECTIONS_PER_USER
  private readonly subscribers = new Map<number, Set<MessageEventListener>>()

  subscribe(userId: number, listener: MessageEventListener): MessageBusSubscription {
    let userSet = this.subscribers.get(userId)
    if (!userSet) {
      userSet = new Set<MessageEventListener>()
      this.subscribers.set(userId, userSet)
    }

    if (userSet.size >= this.maxConnectionsPerUser) {
      return {
        accepted: false,
        unsubscribe: () => undefined,
      }
    }

    userSet.add(listener)

    return {
      accepted: true,
      unsubscribe: () => {
        const current = this.subscribers.get(userId)
        if (!current) return
        current.delete(listener)
        if (current.size === 0) {
          this.subscribers.delete(userId)
        }
      },
    }
  }

  async publishToUsers(userIds: number[], event: MessageBusEvent): Promise<void> {
    const uniqueIds = Array.from(new Set(userIds))
    const deliveries: Promise<void>[] = []

    for (const userId of uniqueIds) {
      const listeners = this.subscribers.get(userId)
      if (!listeners || listeners.size === 0) continue

      for (const listener of Array.from(listeners)) {
        deliveries.push(
          Promise.resolve(listener(event)).catch(() => {
            // Stream failures must never roll back or reject message persistence.
          }),
        )
      }
    }

    await Promise.all(deliveries)
  }

  getActiveConnectionCount(userId: number): number {
    return this.subscribers.get(userId)?.size ?? 0
  }

  resetForTests(): void {
    this.subscribers.clear()
  }
}

const globalForBus = globalThis as typeof globalThis & {
  __secureMarketMessageBus?: MessageEventBus
}

export const messageEventBus: MessageEventBus =
  globalForBus.__secureMarketMessageBus ?? new InProcessMessageEventBus()

if (!globalForBus.__secureMarketMessageBus) {
  globalForBus.__secureMarketMessageBus = messageEventBus
}
