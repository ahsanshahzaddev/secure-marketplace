import { NextResponse } from 'next/server'
import { assertSameOrigin } from '@/server/security/csrf'
import { errorJsonResponse, resetPassword } from '@/server/services'

export async function POST(request: Request) {
  try {
    assertSameOrigin(request)
    const body = await request.json().catch(() => null)
    const result = await resetPassword(body)
    return NextResponse.json(result, { status: 200 })
  } catch (error) {
    return errorJsonResponse(error)
  }
}
