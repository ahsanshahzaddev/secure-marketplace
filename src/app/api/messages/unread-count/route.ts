import { NextResponse } from 'next/server'
import { errorJsonResponse, getCurrentActor, getUnreadMessageCount } from '@/server/services'

export async function GET() {
  try {
    const actor = await getCurrentActor()
    const result = await getUnreadMessageCount(actor)
    return NextResponse.json(result, { status: 200 })
  } catch (error) {
    return errorJsonResponse(error)
  }
}
