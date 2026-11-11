import { NextResponse } from 'next/server'
import {
  errorJsonResponse,
  listAdminProducts,
  requireAdmin,
} from '@/server/services'

export async function GET(request: Request) {
  try {
    const admin = await requireAdmin()
    const url = new URL(request.url)
    const result = await listAdminProducts(admin, {
      status: url.searchParams.get('status') ?? undefined,
      categoryId: url.searchParams.get('categoryId') ?? undefined,
      sellerId: url.searchParams.get('sellerId') ?? undefined,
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
