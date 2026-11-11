import { NextResponse } from 'next/server'
import { assertSameOrigin } from '@/server/security/csrf'
import {
  errorJsonResponse,
  NotFoundError,
  reactivateUser,
  requireAdmin,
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
    const user = await reactivateUser(admin, numericId)
    return NextResponse.json({ user }, { status: 200 })
  } catch (error) {
    return errorJsonResponse(error)
  }
}
