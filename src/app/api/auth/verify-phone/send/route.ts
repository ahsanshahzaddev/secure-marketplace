import { NextResponse } from 'next/server'
import { assertSameOrigin } from '@/server/security/csrf'
import { errorJsonResponse, getCurrentActor, sendPhoneOtp } from '@/server/services'

export async function POST(request: Request) {
  try {
    assertSameOrigin(request)
    const actor = await getCurrentActor()
    const result = await sendPhoneOtp(actor)
    return NextResponse.json(result, { status: 200 })
  } catch (error) {
    return errorJsonResponse(error)
  }
}
