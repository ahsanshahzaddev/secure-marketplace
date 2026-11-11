import { NextResponse } from 'next/server'
import { assertSameOrigin } from '@/server/security/csrf'
import {
  errorJsonResponse,
  NotFoundError,
  requireAdmin,
  suspendUser,
} from '@/server/services'

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  try {
    assertSameOrigin(request)
    const admin = await requireAdmin()
    const { id } = await context.params
    const numericId = Number(id)
    if (!Number.isInteger(numericId) || numericId <= 0) {
      throw new NotFoundError('User not found.')
    }
    const body = await request.json().catch(() => null)
    const user = await suspendUser(admin, numericId, body)
    return NextResponse.json({ user }, { status: 200 })
  } catch (error) {
    return errorJsonResponse(error)
  }
}
