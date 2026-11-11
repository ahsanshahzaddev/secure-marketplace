import { NextResponse } from 'next/server'
import { assertSameOrigin } from '@/server/security/csrf'
import {
  errorJsonResponse,
  getCurrentActor,
  uploadPrivateFile,
  ValidationError,
} from '@/server/services'

export async function POST(request: Request) {
  try {
    assertSameOrigin(request)
    const actor = await getCurrentActor()
    const formData = await request.formData().catch(() => null)
    if (!formData) {
      throw new ValidationError('Invalid multipart upload payload.')
    }

    const kind = formData.get('kind')
    const file = formData.get('file')
    if (!(file instanceof File)) {
      throw new ValidationError('A file is required.')
    }

    const arrayBuffer = await file.arrayBuffer()
    const stored = await uploadPrivateFile(actor, {
      kind,
      filename: file.name,
      buffer: Buffer.from(arrayBuffer),
    })

    return NextResponse.json({ file: stored }, { status: 201 })
  } catch (error) {
    return errorJsonResponse(error)
  }
}
