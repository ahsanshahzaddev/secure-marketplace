import { NextResponse } from 'next/server'
import { errorJsonResponse, listPublicListings } from '@/server/services'

export async function GET(request: Request) {
  try {
    const url = new URL(request.url)
    const rawQuery: Record<string, string> = {}
    url.searchParams.forEach((value, key) => {
      rawQuery[key] = value
    })

    const data = await listPublicListings(rawQuery)
    return NextResponse.json(data, {
      status: 200,
      headers: { 'Cache-Control': 'no-store' },
    })
  } catch (error) {
    return errorJsonResponse(error)
  }
}
