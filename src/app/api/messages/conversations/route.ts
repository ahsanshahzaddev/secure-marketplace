import { NextResponse } from 'next/server'
import { assertSameOrigin } from '@/server/security/csrf'
import {
  errorJsonResponse,
  getCurrentActor,
  listOwnConversations,
  startConversation,
} from '@/server/services'

export async function GET() {
  try {
    const actor = await getCurrentActor()
    const conversations = await listOwnConversations(actor)
    return NextResponse.json({ conversations }, { status: 200 })
  } catch (error) {
    return errorJsonResponse(error)
  }
}

export async function POST(request: Request) {
  try {
    assertSameOrigin(request)
    const actor = await getCurrentActor()
    const body = await request.json().catch(() => null)
    const result = await startConversation(actor, body)
    return NextResponse.json(result, { status: result.created ? 201 : 200 })
  } catch (error) {
    return errorJsonResponse(error)
  }
}
