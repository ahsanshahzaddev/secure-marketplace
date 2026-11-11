import { NextResponse } from 'next/server'
import {
  errorJsonResponse,
  getCurrentActor,
  getVerificationOverview,
} from '@/server/services'

export async function GET() {
  try {
    const actor = await getCurrentActor()
    const overview = await getVerificationOverview(actor)
    return NextResponse.json({ overview }, { status: 200 })
  } catch (error) {
    return errorJsonResponse(error)
  }
}
