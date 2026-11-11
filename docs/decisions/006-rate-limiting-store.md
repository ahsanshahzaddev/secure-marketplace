# ADR 006: Rate Limiting Store Interface

- **Date:** 2026-11-12
- **Status:** Accepted

## Context
Auth, OTP, password reset, and upload/message routes require rate limiting to mitigate brute-force and abuse attacks.

## Decision
Define a minimal `RateLimitStore` interface (`consume`, `reset`) in `src/server/security/rate-limit.ts` backed by `InMemoryRateLimitStore` for this single-instance university prototype.

## Consequences
- **Positive:** Zero external infrastructure (no Redis dependency) while keeping all callers decoupled from the backing store.
- **Trade-off:** State is per-process and resets on server restart; multi-instance production deployments must swap `defaultRateLimitStore` for a Redis or SQLite-backed `RateLimitStore` implementation.
