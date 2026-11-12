import { NextResponse } from 'next/server'
import { messageEventBus, type MessageBusEvent } from '@/server/realtime/message-bus'
import { getSessionTokenFromNextCookies } from '@/server/security/cookies'
import {
  AuthError,
  canDeliverConversationEvent,
  errorJsonResponse,
  ForbiddenError,
  getCurrentActor,
  listMissedMessagesAfterId,
  resolveSessionUser,
} from '@/server/services'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

const HEARTBEAT_INTERVAL_MS = 20_000

function formatSseEvent(event: MessageBusEvent): string {
  const lines: string[] = []
  if (event.type === 'message.created') {
    lines.push(`id: ${event.message.id}`)
  }
  lines.push(`event: ${event.type}`)
  lines.push(`data: ${JSON.stringify(event)}`)
  return `${lines.join('\n')}\n\n`
}

export async function GET(request: Request) {
  try {
    const rawSessionToken = await getSessionTokenFromNextCookies()
    const actor = await getCurrentActor()
    if (actor.kind === 'anonymous') {
      throw new AuthError()
    }
    if (actor.accountStatus === 'SUSPENDED') {
      throw new ForbiddenError('Suspended accounts cannot access live messaging.')
    }

    const url = new URL(request.url)
    const afterIdRaw =
      url.searchParams.get('afterId') ?? request.headers.get('last-event-id') ?? undefined
    const missedMessages = await listMissedMessagesAfterId(actor, { afterId: afterIdRaw })

    const encoder = new TextEncoder()
    let closed = false
    let heartbeatTimer: ReturnType<typeof setInterval> | null = null
    let unsubscribe: () => void = () => undefined
    let cleanup = () => undefined

    let subscriptionAccepted = false
    const stream = new ReadableStream<Uint8Array>({
      start(controller) {
        const safeEnqueue = (chunk: string) => {
          if (closed) return
          try {
            controller.enqueue(encoder.encode(chunk))
          } catch {
            cleanup()
          }
        }

        cleanup = () => {
          if (closed) return
          closed = true
          if (heartbeatTimer) {
            clearInterval(heartbeatTimer)
            heartbeatTimer = null
          }
          unsubscribe()
          request.signal.removeEventListener('abort', cleanup)
          try {
            controller.close()
          } catch {
            // Stream already closed.
          }
        }

        const subscription = messageEventBus.subscribe(actor.userId, async (event) => {
          if (closed) return
          const allowed = await canDeliverConversationEvent(
            actor.userId,
            event.conversationId,
            rawSessionToken,
          )
          if (!allowed) {
            cleanup()
            return
          }
          safeEnqueue(formatSseEvent(event))
        })

        subscriptionAccepted = subscription.accepted
        unsubscribe = subscription.unsubscribe

        if (!subscriptionAccepted) {
          closed = true
          controller.close()
          return
        }

        request.signal.addEventListener('abort', cleanup)

        // Flush stream headers immediately + instruct client EventSource retry backoff
        safeEnqueue('retry: 3000\n: connected\n\n')

        for (const msg of missedMessages) {
          safeEnqueue(
            formatSseEvent({
              type: 'message.created',
              conversationId: msg.conversationId,
              message: msg,
            }),
          )
        }

        heartbeatTimer = setInterval(() => {
          void (async () => {
            if (closed) return
            const liveUser = await resolveSessionUser(rawSessionToken)
            if (!liveUser || liveUser.id !== actor.userId || liveUser.accountStatus === 'SUSPENDED') {
              cleanup()
              return
            }
            safeEnqueue(': keepalive\n\n')
          })()
        }, HEARTBEAT_INTERVAL_MS)
        if (typeof heartbeatTimer === 'object' && 'unref' in heartbeatTimer) {
          heartbeatTimer.unref()
        }
      },
      cancel() {
        cleanup()
      },
    })

    if (!subscriptionAccepted) {
      return NextResponse.json(
        { error: 'Too many simultaneous messaging connections open. Close unused tabs first.' },
        { status: 429 },
      )
    }

    return new Response(stream, {
      status: 200,
      headers: {
        'Content-Type': 'text/event-stream; charset=utf-8',
        'Cache-Control': 'no-cache, no-transform',
        Connection: 'keep-alive',
        'X-Accel-Buffering': 'no',
      },
    })
  } catch (error) {
    return errorJsonResponse(error)
  }
}
