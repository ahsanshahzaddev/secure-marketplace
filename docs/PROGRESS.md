# Project Progress (`docs/PROGRESS.md`)

## Current Phase: Phase 6 of 9 — Completed (2026-11-12)

### Completed (Phases 1–5)
- Foundation stack (`payload@3.93.0`, `next@16.4.6`, `@payloadcms/db-sqlite@3.93.0`, Argon2id, Zod), 12 default-deny collections, migrations, UI kit, ADRs `001`–`006`, seed script.
- Opaque-session auth, email & simulated phone OTP verification, password reset, CSRF checks, security headers, `/dev/outbox`.
- Private file storage (`sharp` EXIF stripping, `404` ACL streaming), WebAuthn passkeys, dashboard shell, 6-step verification + resubmission wizard.
- Admin portal shell (`/admin`), live stats, verification review queue/detail with transactional decisions, user management, suspension/reactivation.
- Dynamic categories (`normalizedName` NFKC uniqueness), listing state machine (`resolveListingTransition`), ownership evidence validation, approved listing revisions (`applyRevision`, `rejectRevision`), seller listing dashboard, dev demo seed.

### Completed (Phase 6)
- Admin navigation (`AdminShell.tsx`) & extended Admin Dashboard (`/admin`, `getAdminDashboardStats()`) covering total/pending/approved/rejected/removed listings, pending new listings & revisions, and total categories linked to filtered admin queues.
- Combined Product Review Queue (`/admin/products/review`, `GET /api/admin/products/review`) with type filter (`NEW_LISTING` | `REVISION`), status filter (`PENDING` | `UNDER_REVIEW`), search, oldest-first sorting, and pagination.
- Listing & Revision Review Detail pages (`/admin/products/review/listing/[id]`, `/admin/products/review/revision/[id]`) with private ownership evidence grouped by kind, gallery lightbox, side-by-side revision diff view, `ConfirmDialog` moderation actions (`START_REVIEW`, `APPROVE`, `REJECT`, `REQUEST_MORE_INFO`), `expectedStatus` concurrency checks, decision timelines, and email notifications.
- Product Management (`/admin/products`, `/admin/products/[id]`, `/api/admin/products/*`) with filtering/sorting, Admin `Remove` (`APPROVED -> REMOVED`, closing open revisions) and `Restore` (`REMOVED -> APPROVED` only when seller is `VERIFIED`, category active, and fields/photos/evidence intact).
- Central public visibility enforcement (`isListingPubliclyVisible`, `listPublicApprovedListingDocs`, `authorizeFileRead` requiring `listing.status === 'APPROVED'` AND `seller.accountStatus === 'VERIFIED'`) so seller suspension immediately hides listings, public category filters, and anonymous photo access without mutating listing statuses.
- Category Management (`/admin/categories`, `/api/admin/categories*`): create, rename (preserving slug stability), activate/deactivate, and reference-protected delete.
- Added Phase 6 Vitest suite (`tests/phase6-admin-products.test.ts`).

### In Progress
- None (Phase 6 complete; ready for Phase 7).

### Remaining Phases
- **Phase 7:** Public marketplace, public profiles, verified-user dashboard.
- **Phase 8:** Messaging (SSE) and reports (user and admin sides).
- **Phase 9:** Security hardening, full test suite, integration, demo documentation.

### Key Decisions Made (Phase 6)
- Enforced public visibility dynamically through shared helpers (`isListingPubliclyVisible`, `listPublicApprovedListingDocs`, and `authorizeFileRead`) rather than bulk-mutating listing statuses on seller suspension/reactivation, ensuring suspended sellers' original `APPROVED` state is preserved cleanly upon reactivation.
- Kept existing category `slug` values unchanged on admin rename in `updateAdminCategory()` so external links/bookmarks remain stable, while updating `normalizedName` and enforcing duplicate protection.
- Returned revisions on `REQUEST_MORE_INFO` to `PENDING` with the admin message in `reason` (surfaced to the seller UI) so the one-open-revision invariant holds and the live `APPROVED` listing remains visible while the seller updates the revision.

### Known Issues / Notes
- Public storefront browsing pages (`/`, `/listings/[id]`) arrive in Phase 7; public visibility rules (`listPublicApprovedListingDocs`, `authorizeFileRead`, `listPublicMarketplaceCategories`) are already in place and verified by tests.
