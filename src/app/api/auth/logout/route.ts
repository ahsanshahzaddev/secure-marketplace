import { NextResponse } from 'next/server'
import { logoutSchema } from '@/lib/validation/auth'
import { clearSessionCookie, getSessionTokenFromNextCookies } from '@/server/security/cookies'
import { assertSameOrigin } from '@/server/security/csrf'
import { errorJsonResponse, getCurrentActor, logoutUser } from '@/server/services'

export async function POST(request: Request) {
  try {
    assertSameOrigin(request)
    const rawBody = await request.json().catch(() => ({}))
    const input = logoutSchema.parse(rawBody ?? {})
    const [rawToken, actor] = await Promise.all([
      getSessionTokenFromNextCookies(),
      getCurrentActor(),
    ])

    await logoutUser(rawToken, actor, input.all)

    const response = NextResponse.json({ ok: true, redirectTo: '/auth/login' }, { status: 200 })
    clearSessionCookie(response)
    return response
  } catch (error) {
    return errorJsonResponse(error)
  }
}
