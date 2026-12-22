import { NextResponse } from 'next/server'
import { assertSameOrigin } from '@/server/security/csrf'
import {
  errorJsonResponse,
  generateListingDraftFromPhotos,
  getCurrentActor,
} from '@/server/services'

export async function POST(request: Request) {
  try {
    assertSameOrigin(request)
    const actor = await getCurrentActor()
    const body = await request.json().catch(() => null)
    const generated = await generateListingDraftFromPhotos(actor, body)
    return NextResponse.json({ generated }, { status: 200 })
  } catch (error) {
    return errorJsonResponse(error)
  }
}
