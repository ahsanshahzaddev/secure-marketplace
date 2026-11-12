import { NextResponse } from 'next/server'
import { getSessionTokenFromNextCookies } from '@/server/security/cookies'
import { errorJsonResponse, getCurrentActor, listOwnSessions } from '@/server/services'

export async function GET() {
  try {
    const [actor, rawToken] = await Promise.all([
      getCurrentActor(),
      getSessionTokenFromNextCookies(),
    ])
    const sessions = await listOwnSessions(actor, rawToken)
    return NextResponse.json({ sessions }, { status: 200 })
  } catch (error) {
    return errorJsonResponse(error)
  }
}
