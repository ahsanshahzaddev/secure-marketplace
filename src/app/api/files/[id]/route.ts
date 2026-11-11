import { NextResponse } from 'next/server'
import {
  errorJsonResponse,
  getAuthorizedFileStreamPayload,
  getCurrentActor,
  NotFoundError,
} from '@/server/services'

export async function GET(
  _request: Request,
  context: { params: Promise<{ id: string }> },
) {
  try {
    const { id } = await context.params
    const numericId = Number(id)
    if (!Number.isInteger(numericId) || numericId <= 0) {
      throw new NotFoundError('File not found.')
    }

    const actor = await getCurrentActor()
    const file = await getAuthorizedFileStreamPayload(actor, numericId)

    const safeDisposition = file.isInline ? 'inline' : 'attachment'
    const safeFilename = file.filename.replace(/"/g, '')

    return new NextResponse(new Uint8Array(file.buffer), {
      status: 200,
      headers: {
        'Content-Type': file.mimeType,
        'Content-Length': String(file.buffer.length),
        'Content-Disposition': `${safeDisposition}; filename="${safeFilename}"`,
        'X-Content-Type-Options': 'nosniff',
        'Cache-Control': 'private, no-store',
      },
    })
  } catch (error) {
    return errorJsonResponse(error)
  }
}
