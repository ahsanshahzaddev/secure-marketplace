import { NextResponse } from 'next/server'
import { errorJsonResponse, getAdminDashboardStats, requireAdmin } from '@/server/services'

export async function GET() {
  try {
    const admin = await requireAdmin()
    const stats = await getAdminDashboardStats(admin)
    return NextResponse.json({ stats }, { status: 200 })
  } catch (error) {
    return errorJsonResponse(error)
  }
}
