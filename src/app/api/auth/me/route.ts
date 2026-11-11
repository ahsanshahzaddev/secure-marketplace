import { NextResponse } from 'next/server'
import { errorJsonResponse, getCurrentUserSelf } from '@/server/services'

export async function GET() {
  try {
    const user = await getCurrentUserSelf()
    if (!user) {
      return NextResponse.json(
        { error: { code: 'AUTH_ERROR', message: 'Authentication required' } },
        { status: 401 },
      )
    }
    return NextResponse.json({ user }, { status: 200 })
  } catch (error) {
    return errorJsonResponse(error)
  }
}
