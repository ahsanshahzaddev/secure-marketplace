import { NextResponse } from 'next/server'
import { assertSameOrigin } from '@/server/security/csrf'
import {
  deleteAdminCategory,
  errorJsonResponse,
  NotFoundError,
  requireAdmin,
  updateAdminCategory,
} from '@/server/services'

function parsePositiveId(raw: string): number {
  const numericId = Number(raw)
  if (!Number.isInteger(numericId) || numericId <= 0) {
    throw new NotFoundError('Category not found.')
  }
  return numericId
}

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  try {
    assertSameOrigin(request)
    const admin = await requireAdmin()
    const { id } = await context.params
    const body = await request.json().catch(() => null)
    const category = await updateAdminCategory(admin, parsePositiveId(id), body)
    return NextResponse.json({ category }, { status: 200 })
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
    const admin = await requireAdmin()
    const { id } = await context.params
    await deleteAdminCategory(admin, parsePositiveId(id))
    return NextResponse.json({ deleted: true }, { status: 200 })
  } catch (error) {
    return errorJsonResponse(error)
  }
}
