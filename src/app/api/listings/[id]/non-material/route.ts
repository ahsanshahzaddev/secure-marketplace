import { NextResponse } from 'next/server'
import { assertSameOrigin } from '@/server/security/csrf'
import {
  errorJsonResponse,
  getCurrentActor,
  NotFoundError,
  updateApprovedListingNonMaterial,
} from '@/server/services'

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  try {
    assertSameOrigin(request)
    const { id } = await context.params
    const numericId = Number(id)
    if (!Number.isInteger(numericId) || numericId <= 0) {
      throw new NotFoundError('Listing not found.')
    }
    const actor = await getCurrentActor()
    const body = await request.json().catch(() => null)
    const listing = await updateApprovedListingNonMaterial(actor, numericId, body)
    return NextResponse.json({ listing }, { status: 200 })
  } catch (error) {
    return errorJsonResponse(error)
  }
}
