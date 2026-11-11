import { NextResponse } from 'next/server'
import {
  errorJsonResponse,
  getAdminUserDetail,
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
      throw new NotFoundError('User not found.')
    }
    const user = await getAdminUserDetail(admin, numericId)
    return NextResponse.json({ user }, { status: 200 })
  } catch (error) {
    return errorJsonResponse(error)
  }
}
