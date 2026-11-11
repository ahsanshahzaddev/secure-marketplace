import { env } from '../env'
import { ForbiddenError } from '../services/errors'

/**
 * Basic CSRF defense for JSON/form state-changing requests.
 * Rejects requests whose Origin (or fallback Referer) does not match the app origin.
 */
export function assertSameOrigin(request: Request): void {
  const method = request.method.toUpperCase()
  if (method === 'GET' || method === 'HEAD' || method === 'OPTIONS') {
    return
  }

  const expectedOrigin = new URL(env.APP_URL).origin
  const hostHeader = request.headers.get('host')
  const originHeader = request.headers.get('origin')
  const refererHeader = request.headers.get('referer')

  const allowedOrigins = new Set<string>([expectedOrigin])
  if (hostHeader) {
    const proto = new URL(env.APP_URL).protocol
    allowedOrigins.add(`${proto}//${hostHeader}`)
  }

  if (originHeader) {
    if (!allowedOrigins.has(originHeader)) {
      throw new ForbiddenError('Cross-origin request rejected.')
    }
    return
  }

  if (refererHeader) {
    try {
      const refererOrigin = new URL(refererHeader).origin
      if (!allowedOrigins.has(refererOrigin)) {
        throw new ForbiddenError('Cross-origin request rejected.')
      }
      return
    } catch {
      throw new ForbiddenError('Invalid request origin.')
    }
  }

  // Allow requests without Origin/Referer only in test/non-browser tool invocations
  // when Sec-Fetch-Site is absent or same-origin.
  const secFetchSite = request.headers.get('sec-fetch-site')
  if (secFetchSite && secFetchSite !== 'same-origin' && secFetchSite !== 'none') {
    throw new ForbiddenError('Cross-site request rejected.')
  }
}
