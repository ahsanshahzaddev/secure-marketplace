import { NextResponse } from 'next/server'
import {
  errorJsonResponse,
  listAdminProductReviewQueue,
  requireAdmin,
} from '@/server/services'

export async function GET(request: Request) {
  try {
    const admin = await requireAdmin()
    const url = new URL(request.url)
    const result = await listAdminProductReviewQueue(admin, {
      type: url.searchParams.get('type') ?? undefined,
      status: url.searchParams.get('status') ?? undefined,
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
