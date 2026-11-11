import { NextResponse } from 'next/server'
import { assertSameOrigin } from '@/server/security/csrf'
import {
  createListingDraft,
  errorJsonResponse,
  getCurrentActor,
  listSellerListings,
  submitListingForReview,
} from '@/server/services'

export async function GET(request: Request) {
  try {
    const actor = await getCurrentActor()
    const url = new URL(request.url)
    const status = url.searchParams.get('status') ?? undefined
    const listings = await listSellerListings(actor, status)
    return NextResponse.json({ listings }, { status: 200 })
  } catch (error) {
    return errorJsonResponse(error)
  }
}

export async function POST(request: Request) {
  try {
    assertSameOrigin(request)
    const actor = await getCurrentActor()
    const body = (await request.json().catch(() => null)) as Record<string, unknown> | null
    const submitImmediately = body?.submit === true

    const draft = await createListingDraft(actor, body)
    if (submitImmediately) {
      const submitted = await submitListingForReview(actor, draft.id, body)
      return NextResponse.json({ listing: submitted }, { status: 201 })
    }
    return NextResponse.json({ listing: draft }, { status: 201 })
  } catch (error) {
    return errorJsonResponse(error)
  }
}
