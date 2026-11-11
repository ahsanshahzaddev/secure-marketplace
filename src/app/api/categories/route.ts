import { NextResponse } from 'next/server'
import { assertSameOrigin } from '@/server/security/csrf'
import {
  createDynamicCategory,
  errorJsonResponse,
  getCurrentActor,
  listPublicMarketplaceCategories,
  listSelectableCategories,
} from '@/server/services'

export async function GET(request: Request) {
  try {
    const url = new URL(request.url)
    const scope = url.searchParams.get('scope')
    if (scope === 'selectable') {
      const actor = await getCurrentActor()
      const categories = await listSelectableCategories(actor)
      return NextResponse.json({ categories }, { status: 200 })
    }
    const categories = await listPublicMarketplaceCategories()
    return NextResponse.json({ categories }, { status: 200 })
  } catch (error) {
    return errorJsonResponse(error)
  }
}

export async function POST(request: Request) {
  try {
    assertSameOrigin(request)
    const actor = await getCurrentActor()
    const body = await request.json().catch(() => null)
    const result = await createDynamicCategory(actor, body)
    return NextResponse.json(result, { status: result.created ? 201 : 200 })
  } catch (error) {
    return errorJsonResponse(error)
  }
}
