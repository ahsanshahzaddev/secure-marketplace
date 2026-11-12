import { NextResponse } from 'next/server'
import {
  errorJsonResponse,
  getAuthorizedFileStreamPayload,
  getCurrentActor,
  NotFoundError,
  ValidationError,
} from '@/server/services'
import type { ImageVariant } from '@/server/storage/files'

const VALID_VARIANTS = new Set<ImageVariant>(['thumb', 'medium', 'large'])

export async function GET(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  try {
    const { id } = await context.params
    const numericId = Number(id)
    if (!Number.isInteger(numericId) || numericId <= 0) {
      throw new NotFoundError('File not found.')
    }

    const rawVariant = new URL(request.url).searchParams.get('variant')
    let variant: ImageVariant | null = null
    if (rawVariant !== null && rawVariant !== '') {
      if (!VALID_VARIANTS.has(rawVariant as ImageVariant)) {
        throw new ValidationError('Invalid image variant.')
      }
      variant = rawVariant as ImageVariant
    }

    const actor = await getCurrentActor()
    const file = await getAuthorizedFileStreamPayload(actor, numericId, variant)

    const safeDisposition = file.isInline ? 'inline' : 'attachment'
    const safeFilename = file.filename.replace(/"/g, '')

    return new NextResponse(new Uint8Array(file.buffer), {
      status: 200,
      headers: {
        'Content-Type': file.mimeType,
        'Content-Length': String(file.buffer.length),
        'Content-Disposition': `${safeDisposition}; filename="${safeFilename}"`,
        'X-Content-Type-Options': 'nosniff',
        'Cache-Control': file.isPublicCacheable
          ? 'public, max-age=60, must-revalidate'
          : 'private, no-store',
      },
    })
  } catch (error) {
    return errorJsonResponse(error)
  }
}
