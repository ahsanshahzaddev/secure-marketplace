import { NextResponse } from 'next/server'
import { assertSameOrigin } from '@/server/security/csrf'
import {
  errorJsonResponse,
  getCurrentActor,
  NotFoundError,
  sendConversationMessage,
} from '@/server/services'

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  try {
    assertSameOrigin(request)
    const actor = await getCurrentActor()
    const { id } = await context.params
    const numericId = Number(id)
    if (!Number.isInteger(numericId) || numericId <= 0) {
      throw new NotFoundError('Conversation not found.')
    }
    const body = await request.json().catch(() => null)
    const message = await sendConversationMessage(actor, numericId, body)
    return NextResponse.json({ message }, { status: 201 })
  } catch (error) {
    return errorJsonResponse(error)
  }
}
