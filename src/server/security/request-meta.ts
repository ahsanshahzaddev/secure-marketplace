import type { SessionMeta } from '../services/session'

export function extractRequestMeta(request: Request): SessionMeta {
  const forwarded = request.headers.get('x-forwarded-for')
  const ip = forwarded ? forwarded.split(',')[0]?.trim() : (request.headers.get('x-real-ip') ?? undefined)
  const userAgent = request.headers.get('user-agent') ?? undefined
  return { ip, userAgent }
}
