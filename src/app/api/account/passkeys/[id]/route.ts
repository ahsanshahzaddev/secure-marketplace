import { NextResponse } from 'next/server'
import { assertSameOrigin } from '@/server/security/csrf'
import {
  errorJsonResponse,
  getCurrentActor,
  NotFoundError,
  removeOwnPasskey,
} from '@/server/services'

export async function DELETE(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  try {
    assertSameOrigin(request)
    const { id } = await context.params
    const credentialRecordId = Number(id)
    if (!Number.isInteger(credentialRecordId) || credentialRecordId <= 0) {
      throw new NotFoundError('Passkey not found.')
    }

    const actor = await getCurrentActor()
    const result = await removeOwnPasskey(actor, credentialRecordId)
    return NextResponse.json({ ok: true, ...result }, { status: 200 })
  } catch (error) {
    return errorJsonResponse(error)
  }
}
