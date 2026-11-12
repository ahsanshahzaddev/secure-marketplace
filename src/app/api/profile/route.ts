import { NextResponse } from 'next/server'
import { assertSameOrigin } from '@/server/security/csrf'
import {
  AuthError,
  errorJsonResponse,
  getCurrentActor,
  getCurrentUserSelf,
  updateOwnProfile,
  ValidationError,
} from '@/server/services'

export async function GET() {
  try {
    const user = await getCurrentUserSelf()
    if (!user) {
      throw new AuthError('Authentication required.')
    }
    return NextResponse.json({ profile: user }, { status: 200 })
  } catch (error) {
    return errorJsonResponse(error)
  }
}

export async function PATCH(request: Request) {
  try {
    assertSameOrigin(request)
    const actor = await getCurrentActor()

    let body: unknown
    try {
      body = await request.json()
    } catch {
      throw new ValidationError('Invalid JSON request body.')
    }

    const profile = await updateOwnProfile(actor, body)
    return NextResponse.json({ ok: true, profile }, { status: 200 })
  } catch (error) {
    return errorJsonResponse(error)
  }
}
