import { NextResponse } from 'next/server'
import { getSessionTokenFromNextCookies } from '@/server/security/cookies'
import { assertSameOrigin } from '@/server/security/csrf'
import {
  changeOwnPassword,
  errorJsonResponse,
  getCurrentActor,
  ValidationError,
} from '@/server/services'

export async function POST(request: Request) {
  try {
    assertSameOrigin(request)
    const [actor, rawToken] = await Promise.all([
      getCurrentActor(),
      getSessionTokenFromNextCookies(),
    ])

    let body: unknown
    try {
      body = await request.json()
    } catch {
      throw new ValidationError('Invalid JSON request body.')
    }

    const result = await changeOwnPassword(actor, rawToken, body)
    return NextResponse.json({ ok: true, ...result }, { status: 200 })
  } catch (error) {
    return errorJsonResponse(error)
  }
}
