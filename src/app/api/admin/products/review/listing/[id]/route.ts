import { NextResponse } from 'next/server'
import { assertSameOrigin } from '@/server/security/csrf'
import {
  errorJsonResponse,
  getAdminProductDetail,
  NotFoundError,
  requireAdmin,
  reviewListingSubmission,
} from '@/server/services'

function parsePositiveId(raw: string): number {
  const numericId = Number(raw)
  if (!Number.isInteger(numericId) || numericId <= 0) {
    throw new NotFoundError('Listing not found.')
  }
  return numericId
}

export async function GET(
  _request: Request,
  context: { params: Promise<{ id: string }> },
) {
  try {
    const admin = await requireAdmin()
    const { id } = await context.params
    const listing = await getAdminProductDetail(admin, parsePositiveId(id))
    return NextResponse.json({ listing }, { status: 200 })
  } catch (error) {
    return errorJsonResponse(error)
  }
}

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  try {
    assertSameOrigin(request)
    const admin = await requireAdmin()
    const { id } = await context.params
    const body = await request.json().catch(() => null)
    const listing = await reviewListingSubmission(admin, parsePositiveId(id), body)
    return NextResponse.json({ listing }, { status: 200 })
  } catch (error) {
    return errorJsonResponse(error)
  }
}
