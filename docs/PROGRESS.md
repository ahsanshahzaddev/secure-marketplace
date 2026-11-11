# Project Progress (`docs/PROGRESS.md`)

## Current Phase: Phase 3 of 9 — Completed (2026-11-12)

### Completed (Phases 1–2)
- Foundation stack (`payload@3.93.0`, `@payloadcms/next@3.93.0`, `@payloadcms/db-sqlite@3.93.0`, `next@16.4.6`, `react@19.3.1`, `@node-rs/argon2@2.2.2`, `zod@4.6.7`), 12 default-deny collections, initial migration, UI kit, ADRs `001`–`006`, idempotent seed.
- Argon2id auth, opaque DB-backed sessions, email verification, simulated phone OTP, password reset, CSRF checks, security headers, `/dev/outbox`, and access control helpers.

### Completed (Phase 3)
- Installed exact pinned `@simplewebauthn/server@14.1.0` and `@simplewebauthn/browser@14.0.0`.
- Added `city` field to `verification-applications` with Payload migration `20261111_223621_add_application_city` and enabled SQLite WAL + `busyTimeout: 5000` in `src/payload.config.ts`.
- Implemented private file storage pipeline (`src/server/storage/files.ts`, `src/server/services/files.ts`, `POST /api/files`, `GET /api/files/[id]`): magic-byte inspection, SVG/executable rejection, size limits, Sharp re-encoding with EXIF/GPS stripping, central `authorizeFileRead()` returning `404` on unauthorized/superseded user reads, and `cleanupOrphanedFiles()`.
- Implemented WebAuthn passkey registration (`src/server/services/webauthn.ts`, `/api/webauthn/register/options`, `/api/webauthn/register/verify`) using single-use `WEBAUTHN_CHALLENGE` tokens and strict RP/origin/UV checks.
- Implemented identity verification & resubmission service (`src/server/services/verification.ts`, `/api/verification`, `/api/verification/submit`), extending `SimulatedIdentityCheckProvider` (`Automated pre-check (simulated)`).
- Built responsive Dashboard Shell (`Overview`, `Verification`, `Account`), reusable `VerificationStatusBanner`, and 6-step Verification Wizard (`/dashboard/verification`) including live `getUserMedia` selfie capture + fallback upload, specimen CNIC warning, passkey step, and resubmission workflow.
- Added Phase 3 Vitest suite (`tests/phase3-verification.test.ts`).

### In Progress
- None (Phase 3 complete; ready for Phase 4).

### Remaining Phases
- **Phase 4:** Admin portal shell, verification review queue, user management, dashboard stats.
- **Phase 5:** Dynamic categories, listing submission, ownership evidence, revisions.
- **Phase 6:** Admin product review, product management, category management.
- **Phase 7:** Public marketplace, public profiles, verified-user dashboard.
- **Phase 8:** Messaging (SSE) and reports (user and admin sides).
- **Phase 9:** Security hardening, full test suite, integration, demo documentation.

### Key Decisions Made (Phase 3)
- Opened `(dashboard)/layout.tsx` to all authenticated non-`SUSPENDED` users so `PENDING`/`MORE_INFO_REQUIRED`/`REJECTED` users can complete `/dashboard/verification`, while keeping `requireVerified()` strict for marketplace actions.
- Added `city` directly onto `verification-applications` via migration so every submission attempt retains a complete address snapshot.
- Enabled SQLite `wal: true` and `busyTimeout: 5000` in `src/payload.config.ts` and `fileParallelism: false` in `vitest.config.ts` to prevent `SQLITE_BUSY` under concurrent writes.

### Known Issues / Notes
- Browser-native `getUserMedia` camera capture and hardware WebAuthn passkey prompts were verified in server/unit tests (with mocked attestation for passkey crypto) and require manual testing in a local browser on `http://localhost:3000`.
- Application approval/rejection remains pending until Phase 4 builds the Admin Portal.
