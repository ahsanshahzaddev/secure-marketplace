import { NextResponse } from 'next/server'
import { assertSameOrigin } from '@/server/security/csrf'
import { errorJsonResponse, verifyEmailToken } from '@/server/services'

export async function POST(request: Request) {
  try {
    assertSameOrigin(request)
    const body = await request.json().catch(() => null)
    const result = await verifyEmailToken(body)
    return NextResponse.json(result, { status: 200 })
  } catch (error) {
    return errorJsonResponse(error)
  }
}
