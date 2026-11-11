import { NextResponse } from 'next/server'
import { assertSameOrigin } from '@/server/security/csrf'
import {
  errorJsonResponse,
  getCurrentActor,
  verifyPasskeyRegistration,
} from '@/server/services'

export async function POST(request: Request) {
  try {
    assertSameOrigin(request)
    const actor = await getCurrentActor()
    const body = await request.json().catch(() => null)
    const credential = await verifyPasskeyRegistration(actor, body)
    return NextResponse.json({ credential }, { status: 201 })
  } catch (error) {
    return errorJsonResponse(error)
  }
}
