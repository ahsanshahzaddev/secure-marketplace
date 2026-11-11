import { NextResponse } from 'next/server'
import { assertSameOrigin } from '@/server/security/csrf'
import { extractRequestMeta } from '@/server/security/request-meta'
import { errorJsonResponse, requestPasswordReset } from '@/server/services'

export async function POST(request: Request) {
  try {
    assertSameOrigin(request)
    const body = await request.json().catch(() => null)
    const result = await requestPasswordReset(body, extractRequestMeta(request))
    return NextResponse.json(result, { status: 200 })
  } catch (error) {
    return errorJsonResponse(error)
  }
}
