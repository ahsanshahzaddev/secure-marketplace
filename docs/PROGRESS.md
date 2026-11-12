# Project Progress (`docs/PROGRESS.md`)

## Current Phase: Phase 7 of 9 — Completed (2026-11-12)

### Completed (Phases 1–6)
- Foundation stack (`payload@3.93.0`, `next@16.4.6`, `@payloadcms/db-sqlite@3.93.0`, Argon2id, Zod), 12 default-deny collections, migrations, UI kit, ADRs `001`–`006`, seed script.
- Opaque-session auth, email & simulated phone OTP verification, password reset, CSRF checks, security headers, `/dev/outbox`.
- Private file storage (`sharp` EXIF stripping, `404` ACL streaming), WebAuthn passkeys, dashboard shell, 6-step verification + resubmission wizard.
- Admin portal shell (`/admin`), live stats, verification review queue/detail with transactional decisions, user management, suspension/reactivation.
- Dynamic categories (`normalizedName` NFKC uniqueness), listing state machine (`resolveListingTransition`), ownership evidence validation, approved listing revisions (`applyRevision`, `rejectRevision`), seller listing dashboard, dev demo seed.
- Admin product review queue (`/admin/products/review`), listing/revision detail diffs, moderation `Remove`/`Restore`, category management, central seller-suspension visibility checks.

### Completed (Phase 7)
- Added `users.showCity` (`default: false`) migration (`20261111_234751_add_user_show_city`) so public profile location visibility is strictly opt-in.
- Tightened `isListingPubliclyVisible()`, `listPublicApprovedListingDocs()`, `authorizeFileRead()`, and `isPubliclyReadableFile()` to require `listing.availability === 'ACTIVE'` alongside `listing.status === 'APPROVED'` and `seller.accountStatus === 'VERIFIED'` (sold/removed/suspended listing photos return `404` to non-owner visitors).
- Added Sharp on-demand image variant resizing (`?variant=thumb|medium|large`, max widths `420/960/1600`) after file authorization in `src/server/storage/files.ts` and `GET /api/files/[id]` with split cache headers (`public, max-age=60, must-revalidate` for eligible public assets; `private, no-store` otherwise).
- Created `src/server/services/public-listings.ts` and public API endpoints (`GET /api/listings/public`, `GET /api/listings/public/[id]`) with strict Zod query validation (`publicListingQuerySchema`) and explicit allow-listed public DTOs.
- Built storefront pages: `/` homepage (`"Every seller identity-verified. Every listing reviewed."`, category tiles, recent verified items, trust guide), `/browse` & `/category/[slug]` (`BrowseCatalogClient` with URL-synced search, price/condition filters, sort, active filter chips, mobile drawer, pagination), `/listings/[id]` (gallery, PKR pricing, plain-text description, seller card, related items, Phase 8 `ListingActions` slot, `generateMetadata`), `/u/[id]` (verified-only seller profiles with `showCity` privacy check), plus loading skeletons, error boundaries, and branded 404s.
- Completed verified-user dashboard: overview listing counts & real recent activity (`/dashboard`), strict profile editing (`/dashboard/profile`, `PATCH /api/profile`, `AVATAR` upload/replacement superseding), and account security (`/dashboard/account`: Argon2id password change preserving current session, active session list/revocation, sign-out-everywhere, and final-auth-method passkey deletion guard).
- Added Phase 7 Vitest suite (`tests/phase7-marketplace.test.ts`).

### In Progress
- None (Phase 7 complete; ready for Phase 8).

### Remaining Phases
- **Phase 8:** Messaging (SSE) and reports (user and admin sides).
- **Phase 9:** Security hardening, full test suite, integration, demo documentation.

### Key Decisions Made (Phase 7)
- Added `users.showCity` boolean defaulting to `false` rather than exposing `city` automatically on `/u/[id]`, giving sellers explicit opt-in control over city disclosure.
- Implemented `parseListingSlugOrId()` so `/listings/12` and `/listings/12-title-slug` both resolve directly via the primary listing ID without adding a mutable slug migration on `listings`.
- Enforced `listingAvailability === 'ACTIVE'` inside both `isListingPubliclyVisible()` and `authorizeFileRead()` so marking a listing `SOLD` hides it and its photos from anonymous visitors while preserving seller & admin visibility in `/dashboard/listings` and `/admin/products`.
- Used `showHiddenFields: true` in `account.ts` when verifying `passwordHash` for password rotation and passkey deletion-safety checks so Payload's hidden field protection never breaks security invariants.

### Known Issues / Notes
- `ListingActions` renders functional sign-in / verification CTAs for anonymous and unverified visitors and returns `null` for verified users as the documented Phase 8 mount point for buyer-seller messaging and reporting.
