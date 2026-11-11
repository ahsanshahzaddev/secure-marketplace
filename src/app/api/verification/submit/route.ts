import { NextResponse } from 'next/server'
import { assertSameOrigin } from '@/server/security/csrf'
import {
  errorJsonResponse,
  getCurrentActor,
  submitVerificationApplication,
} from '@/server/services'

export async function POST(request: Request) {
  try {
    assertSameOrigin(request)
    const actor = await getCurrentActor()
    const body = await request.json().catch(() => null)
    const application = await submitVerificationApplication(actor, body)
    return NextResponse.json({ application }, { status: 201 })
  } catch (error) {
    return errorJsonResponse(error)
  }
}
