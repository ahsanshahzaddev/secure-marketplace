# Project Progress (`docs/PROGRESS.md`)

## Current Phase: Phase 8 of 9 — Completed (2026-11-12)

### Completed (Phases 1–7)
- Foundation stack (`payload@3.93.0`, `next@16.4.6`, `@payloadcms/db-sqlite@3.93.0`, Argon2id, Zod), 12 default-deny collections, migrations, UI kit, ADRs `001`–`006`, seed script.
- Opaque-session auth, email & simulated phone OTP verification, password reset, CSRF checks, security headers, `/dev/outbox`.
- Private file storage (`sharp` EXIF stripping, `404` ACL streaming), WebAuthn passkeys, dashboard shell, 6-step verification + resubmission wizard.
- Admin portal shell (`/admin`), live stats, verification review queue/detail with transactional decisions, user management, suspension/reactivation.
- Dynamic categories (`normalizedName` NFKC uniqueness), listing state machine (`resolveListingTransition`), ownership evidence validation, approved listing revisions (`applyRevision`, `rejectRevision`), seller listing dashboard, dev demo seed.
- Admin product review queue (`/admin/products/review`), listing/revision detail diffs, moderation `Remove`/`Restore`, category management, central seller-suspension visibility checks.
- Storefront (`/`, `/browse`, `/category/[slug]`, `/listings/[id]`, `/u/[id]`), strict public visibility (`APPROVED + ACTIVE + VERIFIED`), Sharp image variant resizing (`thumb|medium|large`), opt-in `users.showCity`, profile editing, password rotation & session/passkey management.

### Completed (Phase 8)
- Added `Reports` indexes (`reporter`, `targetListing`, `targetUser`, `targetConversation`) and nullable unique `activeUniqueKey` via migration `20261112_001424_add_report_indexes_and_dedupe_key`.
- Implemented Zod validation (`src/lib/validation/messaging.ts`, `src/lib/validation/reports.ts`) and private conversation service (`src/server/services/messaging.ts`) with central `assertParticipant` `404` authorization, unique `(listing, buyer)` transaction creation, explicit read tracking (`Messages.readAt`), read-only enforcement, rate limiting, and zero PII DTOs.
- Built pluggable `MessageEventBus` + `InProcessMessageEventBus` singleton (`src/server/realtime/message-bus.ts`) and SSE route (`GET /api/messages/stream`, `runtime = 'nodejs'`, `force-dynamic`, `afterId` catch-up, 20s heartbeat, `MAX_SSE_CONNECTIONS_PER_USER = 5`, `canDeliverConversationEvent` pre-delivery check) plus REST APIs under `/api/messages/*` and `/api/reports/*` with `assertSameOrigin` CSRF protection.
- Extended `ListingActions` on `/listings/[id]` with Contact Seller + Listing Report controls for verified buyers (hidden for own listings), added user reporting to `/u/[id]` (without any contact button), built single-stream `RealtimeMessagesProvider`, unread indicators in `DashboardShell`, `/dashboard/messages` chat inbox (optimistic send + retry, day separators, `"Read"` indicator, verbatim privacy notice, mobile flow), and `/dashboard/reports`.
- Implemented reporting & moderation services (`src/server/services/reports.ts`), extended `getAdminDashboardStats` & `AdminShell` open report badge, and built `/admin/reports` + `/admin/reports/[id]` with strictly scoped `CONVERSATION` transcript inspection and `ConfirmDialog` moderation actions delegating to `removeListingByAdmin` and `suspendUser`.
- Added Phase 8 Vitest suite (`tests/phase8-messaging-reports.test.ts`).

### In Progress
- None (Phase 8 complete; ready for Phase 9).

### Remaining Phases
- **Phase 9:** Security hardening, full test suite, integration, demo documentation.

### Key Decisions Made (Phase 8)
- Reused `Messages.readAt` set exclusively via `POST /api/messages/conversations/[id]/read` rather than extra per-user cursor columns: each message has one sender and one counterparty reader, so `sender !== viewerId && !readAt` cleanly tracks independent unread state and powers sender `"Read"` status simultaneously.
- Defined an explicit `MessageEventBus` interface backed by an in-process `globalThis` singleton for single-instance Node SSE so Next.js dev HMR retains subscribers and multi-instance Redis Pub/Sub can be dropped in later without altering route handlers or messaging services.
- Used a nullable unique `activeUniqueKey` (`"${reporterId}:${targetType}:${targetId}"` while `OPEN`/`REVIEWING`, `null` on `RESOLVED`/`DISMISSED`) on `Reports` so SQLite enforces duplicate active report prevention even under race conditions.
- Restricted admin conversation reading strictly to `CONVERSATION` report detail views (`targetConversation` derived solely from the `Report` row) with zero general conversation browsing.

### Known Issues / Notes
- Live browser UI + SSE visual interaction in Chromium could not be executed locally because Playwright/Chromium are not installed; HTTP API + live `text/event-stream` delivery were verified directly against `next start`.
