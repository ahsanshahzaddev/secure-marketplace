import { NextResponse } from 'next/server'
import { assertSameOrigin } from '@/server/security/csrf'
import { errorJsonResponse, getCurrentActor, verifyPhoneOtp } from '@/server/services'

export async function POST(request: Request) {
  try {
    assertSameOrigin(request)
    const body = await request.json().catch(() => null)
    const actor = await getCurrentActor()
    const result = await verifyPhoneOtp(actor, body)
    return NextResponse.json(result, { status: 200 })
  } catch (error) {
    return errorJsonResponse(error)
  }
}
