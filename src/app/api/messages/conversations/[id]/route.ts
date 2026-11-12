import { NextResponse } from 'next/server'
import {
  errorJsonResponse,
  getConversationDetail,
  getCurrentActor,
  NotFoundError,
} from '@/server/services'

export async function GET(
  _request: Request,
  context: { params: Promise<{ id: string }> },
) {
  try {
    const actor = await getCurrentActor()
    const { id } = await context.params
    const numericId = Number(id)
    if (!Number.isInteger(numericId) || numericId <= 0) {
      throw new NotFoundError('Conversation not found.')
    }
    const detail = await getConversationDetail(actor, numericId)
    return NextResponse.json(detail, { status: 200 })
  } catch (error) {
    return errorJsonResponse(error)
  }
}
