# Security Controls & Verification Matrix (`docs/SECURITY.md`)

| Mechanism | Where Implemented | How to Demonstrate |
|---|---|---|
| **Fail-fast env validation & storage path boundary** | `src/server/env.ts`, `src/server/storage/paths.ts` | Run `PAYLOAD_SECRET=short pnpm exec tsx -e "import './src/server/env'"` or `tests/phase1-foundation.test.ts`. |
| **Argon2id password hashing (OWASP >= 19 MiB, t=2, p=1)** | `src/server/security/argon2.ts`, `src/server/services/auth.ts`, `src/server/seed.ts` | Register/login via `/auth/register` or run `tests/phase2-auth.test.ts` (verifies `$argon2id$` PHC output and 12–128 char policy). |
| **DB-backed opaque sessions & HttpOnly cookie** | `src/server/services/session.ts`, `src/server/security/cookies.ts`, `src/server/security/tokens.ts`, `src/collections/Users.ts` | Inspect `sessions.token_hash` in SQLite (only HMAC-SHA256 hash stored); cookie `sm_session` is `HttpOnly; SameSite=Lax`; logout revokes DB row. |
| **Suspension enforcement on active sessions & login** | `src/server/security/session-lookup.ts`, `src/server/services/auth.ts` | `tests/phase2-auth.test.ts` sets `accountStatus='SUSPENDED'` on an active user and confirms existing session is revoked and login fails with `403`. |
| **Single-use, expiring, attempt-limited one-time tokens** | `src/server/services/auth.ts` | Email verify (24h, single-use), simulated phone OTP (6-digit, 10m, max 5 attempts), password reset (30m, single-use, revokes all sessions) tested in `tests/phase2-auth.test.ts`. |
| **Role, status & layout access guards** | `src/server/services/auth-context.ts`, `src/server/services/actor.ts`, `src/app/(dashboard)/layout.tsx`, `src/app/(admin)/layout.tsx` | Unauthenticated `/dashboard` or `/admin` redirects to `/auth/login`; `PENDING` user redirected to `/auth/status`; non-admin blocked from `/admin` and `requireAdmin()`. |
| **CSRF same-origin check** | `src/server/security/csrf.ts`, `src/app/api/auth/*/route.ts` | Cross-origin `POST` (`Origin: https://evil.example.com`) rejected with `403` in `tests/phase2-auth.test.ts`. |
| **Security headers** | `next.config.ts` | Inspect response headers (`X-Content-Type-Options`, `Referrer-Policy`, `X-Frame-Options`, `Permissions-Policy`, `Content-Security-Policy`, prod `Strict-Transport-Security`). |
| **Default-deny Payload REST & disabled GraphQL** | `src/payload.config.ts`, `src/collections/access.ts`, `src/app/api/[...slug]/route.ts` | `GET /api/users`, `/api/listings`, `/api/sessions` -> HTTP `403`; `POST /api/users/login` -> `403`. |
| **PasswordHash / tokenHash read suppression & explicit DTOs** | `src/collections/Users.ts`, `src/collections/Sessions.ts`, `src/collections/OneTimeTokens.ts`, `src/server/services/dto.ts` | `passwordHash` has `hidden: true` and `read: false`; DTO mappers exclude sensitive columns. |
| **Dev-only outbox isolation** | `src/app/dev/outbox/page.tsx`, `src/app/api/dev/outbox/clear/route.ts` | Returns `404` (`notFound()`) when `NODE_ENV !== 'development'`. |

## Honest Prototype Limitations
- **WebAuthn / Biometrics (Phase 3):** Browsers cannot read raw fingerprints. WebAuthn proves local device user verification for a registered credential, not civil identity.
- **Identity & OTP Simulation (Phases 2–3):** Email, SMS, and NADRA-style pre-check are simulated via provider interfaces (`src/server/providers/*`) with dev outboxes (`data/dev-outbox.json`); no real SMS or SMTP emails are sent.
- **Rate Limiter (ADR 006):** In-process memory store is single-instance only.
