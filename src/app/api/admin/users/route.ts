import { NextResponse } from 'next/server'
import { errorJsonResponse, listAdminUsers, requireAdmin } from '@/server/services'

export async function GET(request: Request) {
  try {
    const admin = await requireAdmin()
    const url = new URL(request.url)
    const result = await listAdminUsers(admin, {
      status: url.searchParams.get('status') ?? undefined,
      role: url.searchParams.get('role') ?? undefined,
      search: url.searchParams.get('search') ?? undefined,
      sort: url.searchParams.get('sort') ?? undefined,
      page: url.searchParams.get('page') ?? undefined,
      limit: url.searchParams.get('limit') ?? undefined,
    })
    return NextResponse.json(result, { status: 200 })
  } catch (error) {
    return errorJsonResponse(error)
  }
}
