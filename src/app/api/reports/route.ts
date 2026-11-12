import { NextResponse } from 'next/server'
import { assertSameOrigin } from '@/server/security/csrf'
import {
  errorJsonResponse,
  getCurrentActor,
  listOwnReports,
  submitReport,
} from '@/server/services'

export async function GET() {
  try {
    const actor = await getCurrentActor()
    const reports = await listOwnReports(actor)
    return NextResponse.json({ reports }, { status: 200 })
  } catch (error) {
    return errorJsonResponse(error)
  }
}

export async function POST(request: Request) {
  try {
    assertSameOrigin(request)
    const actor = await getCurrentActor()
    const body = await request.json().catch(() => null)
    const report = await submitReport(actor, body)
    return NextResponse.json({ report }, { status: 201 })
  } catch (error) {
    return errorJsonResponse(error)
  }
}
