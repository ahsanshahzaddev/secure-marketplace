import { NextResponse } from 'next/server'
import { clearSessionCookie, getSessionTokenFromNextCookies } from '@/server/security/cookies'
import { assertSameOrigin } from '@/server/security/csrf'
import {
  errorJsonResponse,
  getCurrentActor,
  NotFoundError,
  revokeOwnSession,
} from '@/server/services'

export async function DELETE(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  try {
    assertSameOrigin(request)
    const { id } = await context.params
    const sessionId = Number(id)
    if (!Number.isInteger(sessionId) || sessionId <= 0) {
      throw new NotFoundError('Session not found.')
    }

    const [actor, rawToken] = await Promise.all([
      getCurrentActor(),
      getSessionTokenFromNextCookies(),
    ])

    const result = await revokeOwnSession(actor, sessionId, rawToken)
    const response = NextResponse.json({ ok: true, ...result }, { status: 200 })
    if (result.revokedCurrentSession) {
      clearSessionCookie(response)
    }
    return response
  } catch (error) {
    return errorJsonResponse(error)
  }
}
