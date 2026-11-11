import { NextResponse } from 'next/server'
import { assertSameOrigin } from '@/server/security/csrf'
import {
  errorJsonResponse,
  getCurrentActor,
  NotFoundError,
  upsertListingRevision,
  ValidationError,
  withdrawListingRevision,
} from '@/server/services'

function parseId(raw: string): number {
  const num = Number(raw)
  if (!Number.isInteger(num) || num <= 0) {
    throw new NotFoundError('Listing not found.')
  }
  return num
}

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  try {
    assertSameOrigin(request)
    const { id } = await context.params
    const actor = await getCurrentActor()
    const body = await request.json().catch(() => null)
    const listing = await upsertListingRevision(actor, parseId(id), body)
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
    const body = (await request.json().catch(() => null)) as { revisionId?: unknown } | null
    const revisionId = Number(body?.revisionId)
    if (!Number.isInteger(revisionId) || revisionId <= 0) {
      throw new ValidationError('Valid revisionId is required.')
    }
    const listing = await withdrawListingRevision(actor, parseId(id), revisionId)
    return NextResponse.json({ listing }, { status: 200 })
  } catch (error) {
    return errorJsonResponse(error)
  }
}
