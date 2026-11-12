import { NextResponse } from 'next/server'
import { errorJsonResponse, getPublicListingDetail } from '@/server/services'

export async function GET(
  _request: Request,
  context: { params: Promise<{ id: string }> },
) {
  try {
    const { id } = await context.params
    const data = await getPublicListingDetail(id)
    return NextResponse.json(data, {
      status: 200,
      headers: { 'Cache-Control': 'no-store' },
    })
  } catch (error) {
    return errorJsonResponse(error)
  }
}
