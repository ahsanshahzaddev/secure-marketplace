import { NextResponse } from 'next/server'
import { assertSameOrigin } from '@/server/security/csrf'
import {
  errorJsonResponse,
  NotFoundError,
  requireAdmin,
  restoreListingByAdmin,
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
      throw new NotFoundError('Listing not found.')
    }
    const body = await request.json().catch(() => ({}))
    const listing = await restoreListingByAdmin(admin, numericId, body ?? {})
    return NextResponse.json({ listing }, { status: 200 })
  } catch (error) {
    return errorJsonResponse(error)
  }
}
