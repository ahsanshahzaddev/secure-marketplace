export interface RateLimitResult {
  allowed: boolean
  remaining: number
  resetAt: number
  retryAfterSeconds: number
}

export interface RateLimitPolicy {
  limit: number
  windowMs: number
}

/**
 * Store interface allowing the single-instance in-memory store to be swapped
 * for Redis or SQLite without changing callers (see ADR 006).
 */
export interface RateLimitStore {
  consume(key: string, policy: RateLimitPolicy, nowMs?: number): Promise<RateLimitResult>
  reset(key: string): Promise<void>
}

interface Bucket {
  count: number
  resetAt: number
}

export class InMemoryRateLimitStore implements RateLimitStore {
  private readonly buckets = new Map<string, Bucket>()

  async consume(
    key: string,
    policy: RateLimitPolicy,
    nowMs: number = Date.now(),
  ): Promise<RateLimitResult> {
    const existing = this.buckets.get(key)
    if (!existing || existing.resetAt <= nowMs) {
      const resetAt = nowMs + policy.windowMs
      this.buckets.set(key, { count: 1, resetAt })
      this.pruneExpired(nowMs)
      return {
        allowed: true,
        remaining: Math.max(0, policy.limit - 1),
        resetAt,
        retryAfterSeconds: 0,
      }
    }

    if (existing.count >= policy.limit) {
      const retryAfterSeconds = Math.max(1, Math.ceil((existing.resetAt - nowMs) / 1000))
      return {
        allowed: false,
        remaining: 0,
        resetAt: existing.resetAt,
        retryAfterSeconds,
      }
    }

    existing.count += 1
    return {
      allowed: true,
      remaining: Math.max(0, policy.limit - existing.count),
      resetAt: existing.resetAt,
      retryAfterSeconds: 0,
    }
  }

  async reset(key: string): Promise<void> {
    this.buckets.delete(key)
  }

  private pruneExpired(nowMs: number): void {
    if (this.buckets.size < 1000) return
    for (const [k, bucket] of this.buckets.entries()) {
      if (bucket.resetAt <= nowMs) {
        this.buckets.delete(k)
      }
    }
  }
}

export const defaultRateLimitStore: RateLimitStore = new InMemoryRateLimitStore()
