# Project Progress (`docs/PROGRESS.md`)

## Current Phase: Phase 2 of 9 — Completed (2026-11-12)

### Completed (Phase 1)
- Stack setup (`payload@3.93.0`, `@payloadcms/next@3.93.0`, `@payloadcms/db-sqlite@3.93.0`, `next@16.4.6`, `react@19.3.1`, `@node-rs/argon2@2.2.2`, `zod@4.6.7`).
- Zod env validation, Argon2id module, `RateLimitStore`, private storage path helper, provider interfaces.
- All 12 Payload collections with default-deny access, SQLite migration (`20261111_220653_initial_schema`), service-layer skeleton, UI kit, `/dev/ui`, and idempotent seed script.
- ADRs `001`–`006` and full baseline docs.

### Completed (Phase 2)
- User registration (`/auth/register`, `POST /api/auth/register`) with Zod validation, email normalization, Pakistan (`+92`) E.164 phone normalization, Argon2id password hashing (12–128 char simple policy), forced `USER` role and `PENDING` status, and uniqueness checks.
- Login (`/auth/login`, `POST /api/auth/login`), logout & logout-all-sessions (`POST /api/auth/logout`), and `GET /api/auth/me`.
- Opaque DB-backed session management (`src/server/services/session.ts`, `src/server/security/session-lookup.ts`, `sm_session` HttpOnly cookie, Payload `opaqueSessionStrategy` wired in `Users.ts`), with immediate session revocation for `SUSPENDED` users.
- Email verification (`/auth/verify-email`, 24h single-use token, resend flow) and simulated phone OTP (`/auth/verify-phone`, 6-digit OTP, 10m TTL, max 5 attempts).
- Password reset (`/auth/forgot-password`, `/auth/reset-password`, 30m single-use token, generic response on email lookup, revokes all active user sessions on reset).
- Account status page (`/auth/status`) with verification progress, suspension notice, and sign-out-all confirmation dialog.
- Development-only outbox (`/dev/outbox`, `data/dev-outbox.json`, `notFound()` outside development).
- Server-side access helpers (`getCurrentActor`, `requireUser`, `requireVerified`, `requireAdmin`) and server layout guards (`src/app/(dashboard)/layout.tsx`, `src/app/(admin)/layout.tsx`), plus header account menu (`SiteHeader`, `AccountMenu`).
- CSRF same-origin enforcement (`src/server/security/csrf.ts`) and Next.js security headers (`next.config.ts`, allowing `camera=(self)` for Phase 3).
- Comprehensive Phase 2 Vitest suite (`tests/phase2-auth.test.ts`).

### In Progress
- None (Phase 2 complete; ready for Phase 3).

### Remaining Phases
- **Phase 3:** Private file upload/streaming pipeline & user-side identity verification (CNIC, selfie, WebAuthn).
- **Phase 4:** Admin portal shell, verification review queue, user management, dashboard stats.
- **Phase 5:** Dynamic categories, listing submission, ownership evidence, revisions.
- **Phase 6:** Admin product review, product management, category management.
- **Phase 7:** Public marketplace, public profiles, verified-user dashboard.
- **Phase 8:** Messaging (SSE) and reports (user and admin sides).
- **Phase 9:** Security hardening, full test suite, integration, demo documentation.

### Key Decisions Made (Phase 2)
- Kept user password validation simple (12–128 characters via `userPasswordSchema`) per Phase 2 policy while retaining `strongPasswordSchema` for `seed.ts`.
- Persisted dev outbox entries in `data/dev-outbox.json` (dev/test only) so `/dev/outbox` sees links/OTPs reliably across Next.js dev workers.
- Extracted `resolveSessionUserWithPayload` into `src/server/security/session-lookup.ts` to keep `collections/Users.ts` free of circular imports with `payload-client.ts`.

### Known Issues / Notes
- `PENDING` users who complete email + phone verification still remain `PENDING` until Phase 3 adds identity application submission (CNIC, selfie, WebAuthn) and Phase 4 adds admin approval.
- `/dashboard` and `/admin` layouts enforce access control, while their inner pages remain minimal shells until Phases 3–6.
