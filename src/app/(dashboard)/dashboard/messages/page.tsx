import { redirect } from 'next/navigation'
import { MessagesClient } from '@/components/dashboard/MessagesClient'
import { getCurrentActor, listOwnConversations } from '@/server/services'

export const dynamic = 'force-dynamic'

function parseSelectedConversationId(raw: string | string[] | undefined): number | null {
  const val = Array.isArray(raw) ? raw[0] : raw
  if (!val || !/^[1-9]\d*$/.test(val.trim())) return null
  const num = Number(val.trim())
  return Number.isSafeInteger(num) ? num : null
}

export default async function DashboardMessagesPage({
  searchParams,
}: {
  searchParams: Promise<{ c?: string | string[] }>
}) {
  const actor = await getCurrentActor()
  if (actor.kind === 'anonymous') {
    redirect('/auth/login')
  }
  if (actor.accountStatus === 'SUSPENDED') {
    redirect('/auth/status?suspended=1')
  }

  const sp = await searchParams
  const conversations = await listOwnConversations(actor)
  const requestedId = parseSelectedConversationId(sp.c)
  const selectedId =
    requestedId && conversations.some((c) => c.id === requestedId)
      ? requestedId
      : conversations[0]?.id ?? null

  return (
    <MessagesClient
      currentUserId={actor.userId}
      initialConversations={conversations}
      initialSelectedConversationId={selectedId}
    />
  )
}
