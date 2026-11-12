import { NextResponse } from 'next/server'
import {
  errorJsonResponse,
  getAdminReportDetail,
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
      throw new NotFoundError('Report not found.')
    }
    const report = await getAdminReportDetail(admin, numericId)
    return NextResponse.json({ report }, { status: 200 })
  } catch (error) {
    return errorJsonResponse(error)
  }
}
