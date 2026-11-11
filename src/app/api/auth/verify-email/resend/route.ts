import { NextResponse } from 'next/server'
import { assertSameOrigin } from '@/server/security/csrf'
import { extractRequestMeta } from '@/server/security/request-meta'
import { errorJsonResponse, getCurrentActor, resendEmailVerification } from '@/server/services'

export async function POST(request: Request) {
  try {
    assertSameOrigin(request)
    const body = await request.json().catch(() => ({}))
    const actor = await getCurrentActor()
    const result = await resendEmailVerification(actor, body ?? {}, extractRequestMeta(request))
    return NextResponse.json(result, { status: 200 })
  } catch (error) {
    return errorJsonResponse(error)
  }
}
