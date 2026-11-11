import { NextResponse } from 'next/server'
import { setSessionCookie } from '@/server/security/cookies'
import { assertSameOrigin } from '@/server/security/csrf'
import { extractRequestMeta } from '@/server/security/request-meta'
import { errorJsonResponse, loginUser } from '@/server/services'

export async function POST(request: Request) {
  try {
    assertSameOrigin(request)
    const body = await request.json().catch(() => null)
    const result = await loginUser(body, extractRequestMeta(request))

    const response = NextResponse.json(
      {
        user: result.user,
        redirectTo: result.redirectTo,
      },
      { status: 200 },
    )
    setSessionCookie(response, result.rawToken, result.expiresAt)
    return response
  } catch (error) {
    return errorJsonResponse(error)
  }
}
