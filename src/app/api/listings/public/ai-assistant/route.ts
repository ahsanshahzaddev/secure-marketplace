import { NextResponse } from 'next/server'
import { assertSameOrigin } from '@/server/security/csrf'
import { extractRequestMeta } from '@/server/security/request-meta'
import {
  askPublicListingShoppingAssistant,
  errorJsonResponse,
  getCurrentActor,
} from '@/server/services'

export async function POST(request: Request) {
  try {
    assertSameOrigin(request)
    const actor = await getCurrentActor()
    const body = await request.json().catch(() => null)
    const result = await askPublicListingShoppingAssistant(
      actor,
      body,
      extractRequestMeta(request),
    )
    return NextResponse.json(result, { status: 200 })
  } catch (error) {
    return errorJsonResponse(error)
  }
}
