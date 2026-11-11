import { NextResponse } from 'next/server'
import { assertSameOrigin } from '@/server/security/csrf'
import {
  createDynamicCategory,
  errorJsonResponse,
  listAdminCategories,
  requireAdmin,
} from '@/server/services'

export async function GET(request: Request) {
  try {
    const admin = await requireAdmin()
    const url = new URL(request.url)
    const categories = await listAdminCategories(admin, {
      search: url.searchParams.get('search') ?? undefined,
    })
    return NextResponse.json({ categories }, { status: 200 })
  } catch (error) {
    return errorJsonResponse(error)
  }
}

export async function POST(request: Request) {
  try {
    assertSameOrigin(request)
    const admin = await requireAdmin()
    const body = await request.json().catch(() => null)
    const result = await createDynamicCategory(admin, body)
    return NextResponse.json(result, { status: result.created ? 201 : 200 })
  } catch (error) {
    return errorJsonResponse(error)
  }
}
