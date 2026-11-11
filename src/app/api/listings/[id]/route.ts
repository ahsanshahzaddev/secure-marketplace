import { NextResponse } from 'next/server'
import { assertSameOrigin } from '@/server/security/csrf'
import {
  deleteSellerListing,
  errorJsonResponse,
  getCurrentActor,
  getSellerListing,
  NotFoundError,
  updateListingDraft,
} from '@/server/services'

function parseId(raw: string): number {
  const num = Number(raw)
  if (!Number.isInteger(num) || num <= 0) {
    throw new NotFoundError('Listing not found.')
  }
  return num
}

export async function GET(
  _request: Request,
  context: { params: Promise<{ id: string }> },
) {
  try {
    const { id } = await context.params
    const actor = await getCurrentActor()
    const listing = await getSellerListing(actor, parseId(id))
    return NextResponse.json({ listing }, { status: 200 })
  } catch (error) {
    return errorJsonResponse(error)
  }
}

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  try {
    assertSameOrigin(request)
    const { id } = await context.params
    const actor = await getCurrentActor()
    const body = await request.json().catch(() => null)
    const listing = await updateListingDraft(actor, parseId(id), body)
    return NextResponse.json({ listing }, { status: 200 })
  } catch (error) {
    return errorJsonResponse(error)
  }
}

export async function DELETE(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  try {
    assertSameOrigin(request)
    const { id } = await context.params
    const actor = await getCurrentActor()
    await deleteSellerListing(actor, parseId(id))
    return NextResponse.json({ ok: true }, { status: 200 })
  } catch (error) {
    return errorJsonResponse(error)
  }
}
