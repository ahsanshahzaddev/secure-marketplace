import { NextResponse } from 'next/server'
import {
  errorJsonResponse,
  getAdminProductDetail,
  NotFoundError,
  requireAdmin,
} from '@/server/services'

export async function GET(
  _request: Request,
  context: { params: Promise<{ id: string }> },
) {
  try {
    const admin = await requireAdmin()
    const { id } = await context.params
    const numericId = Number(id)
    if (!Number.isInteger(numericId) || numericId <= 0) {
      throw new NotFoundError('Listing not found.')
    }
    const listing = await getAdminProductDetail(admin, numericId)
    return NextResponse.json({ listing }, { status: 200 })
  } catch (error) {
    return errorJsonResponse(error)
  }
}
