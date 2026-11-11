# Project Progress (`docs/PROGRESS.md`)

## Current Phase: Phase 4 of 9 — Completed (2026-11-12)

### Completed (Phases 1–3)
- Stack foundation (`payload@3.93.0`, `next@16.4.6`, `@payloadcms/db-sqlite@3.93.0`, Argon2id, Zod), 12 default-deny collections, migrations, UI kit, ADRs `001`–`006`, seed script.
- Opaque-session authentication, email & simulated phone OTP verification, password reset, CSRF checks, security headers, `/dev/outbox`.
- Private file storage (`sharp` EXIF stripping, magic-byte validation, `404` ACL streaming), WebAuthn passkeys (`@simplewebauthn/*`), dashboard shell, and 6-step identity verification + resubmission wizard.

### Completed (Phase 4)
- Distinct Admin Portal shell (`src/components/admin/AdminShell.tsx`) with sidebar (`Dashboard`, `Verifications`, `Users`), admin info, logout, and `notFound()` (`404`) protection for non-admin users in `src/app/(admin)/layout.tsx`.
- Admin Dashboard (`/admin`) displaying 6 real SQLite count cards linked to filtered queues.
- Verification Review Queue (`/admin/verifications`) with search, status filter, date sort, and pagination (no CNICs or private files in list).
- Application Detail & Review Page (`/admin/verifications/[id]`) displaying applicant details, CNIC front/back & selfie previews via `/api/files/[id]` with lightbox enlargement, email/phone/passkey signals, clearly labeled simulated pre-check, previous attempts, decision history, and transactional actions (`Start Review`, `Approve`, `Reject` with mandatory reason, `Request More Info` with mandatory message) plus outbox email notifications.
- User Management (`/admin/users`, `/admin/users/[id]`) with search, status/role filters, sorting, pagination, verification history links, and `Suspend` (mandatory reason, revokes all active sessions, blocks self/other admins) and `Reactivate` (restores `VERIFIED` only if previously verified, otherwise prior status).
- Added `withPayloadTransaction()` in `src/server/services/payload-client.ts` and `/api/admin/*` route handlers.
- Added Phase 4 Vitest suite (`tests/phase4-admin.test.ts`).

### In Progress
- None (Phase 4 complete; ready for Phase 5).

### Remaining Phases
- **Phase 5:** Dynamic categories, listing submission, ownership evidence, revisions.
- **Phase 6:** Admin product review, product management, category management.
- **Phase 7:** Public marketplace, public profiles, verified-user dashboard.
- **Phase 8:** Messaging (SSE) and reports (user and admin sides).
- **Phase 9:** Security hardening, full test suite, integration, demo documentation.

### Key Decisions Made (Phase 4)
- Derived reactivation status from `users.verifiedAt` + latest `verification-applications.status` so no extra `previousAccountStatus` column was needed.
- Recorded `START_REVIEW` (`UNDER_REVIEW`) in `verification-applications.decisions[]` so review start time and reviewing admin are tracked without a separate audit-log table.
- Wrapped multi-record decision and suspension updates in SQLite Drizzle transactions via `withPayloadTransaction()`.

### Known Issues / Notes
- Product/listing hiding upon user suspension is intentionally deferred to Phases 5–7 when listings exist.
- Admin UI interactive flows were verified via service/integration tests and live HTTP checks; modal/lightbox click interactions were not run in a headless browser.
