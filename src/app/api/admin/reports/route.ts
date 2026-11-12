import { NextResponse } from 'next/server'
import { errorJsonResponse, listAdminReports, requireAdmin } from '@/server/services'

export async function GET(request: Request) {
  try {
    const admin = await requireAdmin()
    const url = new URL(request.url)
    const result = await listAdminReports(admin, {
      status: url.searchParams.get('status') ?? undefined,
      targetType: url.searchParams.get('targetType') ?? undefined,
      reason: url.searchParams.get('reason') ?? undefined,
      q: url.searchParams.get('q') ?? undefined,
      page: url.searchParams.get('page') ?? undefined,
      limit: url.searchParams.get('limit') ?? undefined,
    })
    return NextResponse.json(result, { status: 200 })
  } catch (error) {
    return errorJsonResponse(error)
  }
}
