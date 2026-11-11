# Project Progress (`docs/PROGRESS.md`)

## Current Phase: Phase 5 of 9 — Completed (2026-11-12)

### Completed (Phases 1–4)
- Foundation stack (`payload@3.93.0`, `next@16.4.6`, `@payloadcms/db-sqlite@3.93.0`, Argon2id, Zod), 12 default-deny collections, migrations, UI kit, ADRs `001`–`006`, seed script.
- Opaque-session auth, email & simulated phone OTP verification, password reset, CSRF checks, security headers, `/dev/outbox`.
- Private file storage (`sharp` EXIF stripping, `404` ACL streaming), WebAuthn passkeys, dashboard shell, 6-step verification + resubmission wizard.
- Admin portal shell (`/admin`), live stats, verification review queue/detail with transactional decisions, user management, suspension/reactivation.

### Completed (Phase 5)
- Dynamic categories (`src/server/services/categories.ts`, `POST /api/categories`, `CategoryPicker.tsx`): NFKC + whitespace + case-insensitive normalization, concurrency-safe duplicate handling, rate limiting, verified-only creation, and `listPublicMarketplaceCategories()` for categories with approved listings.
- Migration `20261111_225749_listings_drafts_and_revision_files` enabling incomplete `DRAFT` listings and storing `proposedPhotoIds`/`proposedEvidenceIds` on `listing-revisions`.
- Server-enforced listing state machine (`resolveListingTransition`), draft/submit/withdraw/delete/non-material update endpoints (`/api/listings*`), ownership evidence rules (invoice/warranty/photo/other; serial number alone rejected), and foreign-file rejection (`src/server/services/listings.ts`).
- Approved listing revision pipeline (`src/server/services/revisions.ts`, `/api/listings/[id]/revision`): single open revision per listing, withdraw, `rejectRevision()`, atomic `applyRevision()`, and strict privacy for revision-staged files.
- Seller dashboard pages (`/dashboard/listings`, `/dashboard/listings/new`, `/dashboard/listings/[id]`, `/dashboard/listings/[id]/edit`) with photo preview/reorder, multi-type private evidence uploads, status filters, and availability toggle (`ACTIVE` | `SOLD`).
- Idempotent dev-only demo seed (`pnpm seed -- --demo` / `SEED_DEMO=true`) creating placeholder demo product & `SPECIMEN` evidence images.
- Added Phase 5 Vitest suite (`tests/phase5-listings.test.ts`).

### In Progress
- None (Phase 5 complete; ready for Phase 6).

### Remaining Phases
- **Phase 6:** Admin product review, product management, category management.
- **Phase 7:** Public marketplace, public profiles, verified-user dashboard.
- **Phase 8:** Messaging (SSE) and reports (user and admin sides).
- **Phase 9:** Security hardening, full test suite, integration, demo documentation.

### Key Decisions Made (Phase 5)
- Made `listings.description`, `price`, `condition`, and `category` nullable in SQLite via migration so incomplete `DRAFT`s save cleanly while `submitListingFieldsSchema` enforces all required fields on submission.
- Added `proposedPhotoIds` and `proposedEvidenceIds` (`json`) to `listing-revisions` so `applyRevision()` preserves exact cover order and handles kept vs newly staged vs superseded files atomically.
- Kept revision-staged photos detached from `listing` (`listing=null`, `revision=rev.id`) so `authorizeFileRead()` automatically denies anonymous/other-user reads (`404`) until `applyRevision()` promotes them.

### Known Issues / Notes
- Admin approval UI for listings and revisions arrives in Phase 6 (`applyRevision()` and `rejectRevision()` are implemented and unit-tested now).
- Public storefront browsing of approved listings arrives in Phase 7.
