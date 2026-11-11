import { NextResponse } from 'next/server'
import { assertSameOrigin } from '@/server/security/csrf'
import {
  errorJsonResponse,
  getAdminRevisionReviewDetail,
  NotFoundError,
  requireAdmin,
  reviewListingRevision,
} from '@/server/services'

function parsePositiveId(raw: string): number {
  const numericId = Number(raw)
  if (!Number.isInteger(numericId) || numericId <= 0) {
    throw new NotFoundError('Listing revision not found.')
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
    const revision = await getAdminRevisionReviewDetail(admin, parsePositiveId(id))
    return NextResponse.json({ revision }, { status: 200 })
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
    const revision = await reviewListingRevision(admin, parsePositiveId(id), body)
    return NextResponse.json({ revision }, { status: 200 })
  } catch (error) {
    return errorJsonResponse(error)
  }
}
