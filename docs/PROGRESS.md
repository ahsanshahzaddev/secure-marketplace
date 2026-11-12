# Project Progress (`docs/PROGRESS.md`)

## Current Phase: Phase 9 of 9 — Completed (2026-11-12)

### Completed (Phases 1–8)
- **Phase 1:** Foundation stack (`payload@3.93.0`, `next@16.4.6`, `@payloadcms/db-sqlite@3.93.0`, Argon2id, Zod), 12 default-deny collections, migrations, UI kit, ADRs `001`–`006`, seed script.
- **Phase 2:** Opaque-session auth, email & simulated phone OTP verification, password reset, CSRF checks, security headers, `/dev/outbox`.
- **Phase 3:** Private file storage (`sharp` EXIF stripping, `404` ACL streaming), WebAuthn passkeys, dashboard shell, 6-step verification + resubmission wizard.
- **Phase 4:** Admin portal shell (`/admin`), live stats, verification review queue/detail with transactional decisions, user management, suspension/reactivation.
- **Phase 5:** Dynamic categories (`normalizedName` NFKC uniqueness), listing state machine (`resolveListingTransition`), ownership evidence validation, approved listing revisions (`applyRevision`, `rejectRevision`), seller listing dashboard, dev demo seed.
- **Phase 6:** Admin product review queue (`/admin/products/review`), listing/revision detail diffs, moderation `Remove`/`Restore`, category management, central seller-suspension visibility checks.
- **Phase 7:** Storefront (`/`, `/browse`, `/category/[slug]`, `/listings/[id]`, `/u/[id]`), strict public visibility (`APPROVED + ACTIVE + VERIFIED`), Sharp image variant resizing (`thumb|medium|large`), opt-in `users.showCity`, profile editing, password rotation & session/passkey management.
- **Phase 8:** Listing-scoped private buyer-seller conversations (`assertParticipant`), explicit `Messages.readAt` read receipts, single-instance SSE stream (`MessageEventBus`, `GET /api/messages/stream`, `RealtimeMessagesProvider`), and user/admin reporting (`/dashboard/reports`, `/admin/reports*`).

### Completed (Phase 9 — Final Security Audit, Testing, Integration & Documentation)
- **Live SSE session expiration & revocation hardening:** Updated `canDeliverConversationEvent()` (`src/server/services/messaging.ts`) and `GET /api/messages/stream` push listener + heartbeat to revalidate the live DB session (`revokedAt`, `expiresAt`, `SUSPENDED`) via `resolveSessionUserWithPayload()` / `resolveSessionUser()`.
- **Environment & supply-chain hardening:** Added `.superRefine()` rules in `src/server/env.ts` enforcing `PAYLOAD_SECRET !== SESSION_SECRET`, non-placeholder high-entropy production secrets, and `https://` `APP_URL` in production (allowing `http://localhost` / `127.0.0.1` for local verification). Pinned `dompurify >= 3.4.17` override in `pnpm-workspace.yaml` eliminating critical/high `pnpm audit` advisories.
- **Accessibility fixes surfaced by Playwright + Axe:** Fixed missing `role="region"` on `<ToastProvider>` notification container (`src/components/ui/Toast.tsx`) and `AdminShell` dark-sidebar WCAG contrast ratios (`src/components/admin/AdminShell.tsx`: fixed `<Badge>` contrast conflict -> dedicated badge classes, upgraded active nav `bg-sky-700`, replaced ghost button dark text with light `text-slate-100`).
- **Automated security audit, E2E & Accessibility suites:** Created [`tests/phase9-security-audit.test.ts`](../tests/phase9-security-audit.test.ts) (route/action manifest coverage across all 60 API files + zero `'use server'` / `dangerouslySetInnerHTML`, Payload REST/GraphQL deny across all collections, SSE revocation/expiration, mass assignment, path traversal, disguised SVG upload, CSRF, SQLi, rate-limit, sanitized `500` errors) and [`tests/e2e/core-journey.spec.ts`](../tests/e2e/core-journey.spec.ts) (`@playwright/test` + `@axe-core/playwright` WCAG 2.1 AA audit across Home, Browse, Listing Detail, Login, Dashboard, Admin Review, plus live multi-context buyer-seller messaging).
- **Rich idempotent demo dataset & full project documentation:** Expanded `src/server/seed-demo.ts` (9 demo users across `VERIFIED`, `PENDING`, `REJECTED`, `SUSPENDED`; 25 listings across states/categories; 2 pending revisions; 3 conversations; 4 reports across all statuses), authored `README.md` & [`docs/DEMO.md`](./DEMO.md), completed full Section 1–3 audit matrix and inventories in [`docs/SECURITY.md`](./SECURITY.md), and verified production `next start`.

### Remaining Phases
- **None** — All 9 phases of SecureMarket are complete and verified.
