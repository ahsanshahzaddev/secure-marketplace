import { NextResponse } from 'next/server'
import { clearDevOutbox } from '@/server/providers/dev-outbox-store'
import { assertSameOrigin } from '@/server/security/csrf'
import { errorJsonResponse } from '@/server/services'

export async function POST(request: Request) {
  if (process.env.NODE_ENV !== 'development') {
    return NextResponse.json({ error: { code: 'NOT_FOUND', message: 'Not found' } }, { status: 404 })
  }
  try {
    assertSameOrigin(request)
    clearDevOutbox()
    return NextResponse.json({ ok: true }, { status: 200 })
  } catch (error) {
    return errorJsonResponse(error)
  }
}
