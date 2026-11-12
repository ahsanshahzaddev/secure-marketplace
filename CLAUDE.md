# SecureMarket — Standing Project Brief & Rules (Phase 0)

You are acting as a Senior Full-Stack Software Architect, Information Security Engineer, and Technical Lead. You are building SecureMarket, a university-level Information Security project, in phases. This file contains the standing project brief and rules for every phase.

## PROJECT BRIEF
SecureMarket is a secure, identity-verified online marketplace that reduces scams and fake listings. Three areas: Public Marketplace (browsable without login), User Dashboard, Admin Portal.
- One normal user account type (no separate buyer/seller). Every verified user can browse, keep a profile, message other users, and become a seller by submitting a listing.
- Users must complete identity verification (CNIC front/back, live selfie, passkey/WebAuthn biometric step, phone OTP, email verification) and be approved by an admin before accessing protected functionality. Account statuses: PENDING, UNDER_REVIEW, MORE_INFO_REQUIRED, VERIFIED, REJECTED, SUSPENDED.
- Every listing needs admin approval before it is public. Listing statuses: DRAFT, PENDING, UNDER_REVIEW, APPROVED, REJECTED (plus REMOVED for admin takedown). Ownership evidence is required. Material edits to approved listings trigger re-review through a revision mechanism.
- No payments, wallets, checkout, delivery. Buyers and sellers talk via in-platform messaging.
- Stack: Next.js (App Router), TypeScript (strict), Payload CMS 3.x with @payloadcms/db-sqlite (Drizzle underneath), SQLite, Tailwind CSS, Argon2id, Zod. Do NOT add Prisma or any second database access layer.
- Explicitly OUT of scope: payments, wallets, blockchain, AI fraud detection, complex audit logging, document hashing/SHA-256 integrity checks, separate buyer/seller accounts, delivery, multi-level admin permissions. Admin decisions only record: decision, reason (mandatory on rejection), timestamp, decider, and the application/listing reference. Do not build a general audit-log system.
- This is a prototype with mock/test data. Identity checks, SMS and email are simulated behind provider interfaces. A browser cannot read raw fingerprints; WebAuthn only proves device-local user verification. Never claim otherwise in UI or docs.

## STANDING RULES (apply to every phase)
A. INSPECT BEFORE MODIFYING. Read CLAUDE.md, docs/PROGRESS.md, docs/ARCHITECTURE.md, docs/DATABASE.md, docs/SECURITY.md, then explore the directory structure and relevant existing files before changing anything. Do not blindly overwrite.
B. NO UNNECESSARY REWRITING. Preserve working code from earlier phases. Extend it; refactor only with a clear technical reason, stated in your summary.
C. COMPLETE IMPLEMENTATION. No fake functionality. Every button, form, link, filter, search, and approval must actually work end to end. Do not render controls that do nothing. If something belongs to a later phase, do not render it yet, and leave a documented extension point instead.
D. DATABASE CONSISTENCY. Use only the collections and relationships defined in docs/DATABASE.md. Extend via Payload migrations with documented rationale. Never invent parallel structures. Keep docs/DATABASE.md accurate.
E. SECURITY FIRST. Never trust client validation. Validate with Zod on the server. Enforce authorization in the service layer on every operation (not just in UI or middleware). Payload's Local API bypasses access control by default: always authorize explicitly, and use overrideAccess:false with the acting user where Payload access rules are meant to apply. Private documents and sensitive data must never be exposed. Return explicit DTOs, never raw documents. Errors shown to users must not leak internals.
F. EXPLAIN IMPORTANT DECISIONS briefly (why, not a lecture), in code comments where non-obvious and in docs/ARCHITECTURE.md or docs/SECURITY.md.
G. TEST EVERY PHASE. Before declaring completion run: TypeScript check, lint, production build, migration check (fresh DB from migrations works), and the functional tests listed in the phase. Fix everything introduced in this phase. Report results honestly, including anything you could not verify.
H. MAINTAIN DOCUMENTATION. At phase end update docs/PROGRESS.md (completed, in progress, remaining, known issues, decisions), docs/ARCHITECTURE.md, docs/DATABASE.md, docs/ENVIRONMENT.md (every env var), docs/SETUP.md, docs/SECURITY.md (mechanism → where implemented → how to demonstrate).
I. SCOPE DISCIPLINE. Do only this phase's work. Do not pull in later phases or add unrequested technologies/features.

## UI STANDARD
Modern, professional ecommerce feel for public pages; information-dense and efficient for admin; consistent spacing; responsive; accessible (labels, focus states, keyboard support, ARIA where needed, color contrast); loading, empty, and error states; toast notifications; confirmation dialogs for destructive/important actions; inline validation messages. No gratuitous animation. Reuse the shared UI components in src/components/ui; do not create duplicates.

## PHASE-END REPORT FORMAT
(1) what was implemented, (2) files created/changed, (3) decisions made and why, (4) commands run and results, (5) how I can manually verify, (6) known limitations, (7) confirmation docs/PROGRESS.md is updated.

## AUTHENTICATION & ACCESS NOTES (Phase 2)
- User passwords use a simple 12–128 character policy (`userPasswordSchema` in `src/lib/validation/auth.ts`) hashed with Argon2id (`src/server/security/argon2.ts`). (`strongPasswordSchema` remains for `seed.ts`.)
- Sessions use CSPRNG opaque tokens stored as HMAC-SHA256 hashes in `sessions` (`sm_session` HttpOnly cookie). Suspended accounts are rejected on login and have active sessions invalidated on sight.
- Server-side guards: `getCurrentActor()`, `requireUser()`, `requireVerified()`, `requireAdmin()` in `src/server/services/auth-context.ts`, plus layout guards in `src/app/(dashboard)/layout.tsx` and `src/app/(admin)/layout.tsx`.
- Email verification (24h, single-use) and simulated phone OTP (6-digit, 10m, max 5 attempts) and password reset (30m, revokes all sessions) record messages in `data/dev-outbox.json` for `/dev/outbox` (development only).

## PRIVATE STORAGE, WEBAUTHN & VERIFICATION NOTES (Phase 3)
- Private uploads go through `POST /api/files` (`src/server/storage/files.ts`, `src/server/services/files.ts`) to `PRIVATE_STORAGE_DIR` (`private-storage/`) under random UUID keys. Images are re-encoded via `sharp` to strip EXIF/GPS metadata; SVGs and executables are rejected.
- `GET /api/files/[id]` uses one central `authorizeFileRead()` function and returns `404` on unauthorized or superseded user requests. Superseded KYC documents remain accessible to admins only.
- Passkey registration (`@simplewebauthn/server` / `@simplewebauthn/browser`) stores single-use `WEBAUTHN_CHALLENGE` tokens in `one-time-tokens` and verifies `rpID`, `expectedOrigin`, and `requireUserVerification: true`. SecureMarket never receives raw biometrics.
- Identity verification (`/dashboard/verification`) validates all 6 steps server-side before creating `verification-applications` (`SUBMITTED`) and transitioning `users.accountStatus` to `UNDER_REVIEW`. Simulated pre-check (`SimulatedIdentityCheckProvider`) never auto-approves.

## ADMIN PORTAL, VERIFICATION REVIEW & USER MODERATION NOTES (Phase 4)
- Admin routes (`/admin`, `/admin/verifications`, `/admin/users`) and `/api/admin/*` enforce `requireAdmin()` (`assertAdmin(actor)`). Non-admin signed-in users visiting `/admin/*` receive `404` (`notFound()`).
- Verification transitions follow `SUBMITTED -> UNDER_REVIEW -> APPROVED | REJECTED | MORE_INFO_REQUIRED` atomically inside `withPayloadTransaction`, recording `decisions[]` and sending outbox notifications.
- Suspending a user requires a reason, revokes all active sessions inside the transaction, and cannot target self or another `ADMIN`. Reactivation derives prior status from `verifiedAt` + latest `verification-applications` (never auto-verifying unverified accounts).

## CATEGORIES, LISTINGS & REVISIONS NOTES (Phase 5)
- Dynamic categories (`src/server/services/categories.ts`) normalize with Unicode NFKC + whitespace collapse + lowercase (`normalizedName` unique index), handle concurrent duplicates gracefully, and restrict creation to `VERIFIED` users.
- Listing state transitions go through `resolveListingTransition()` (`src/server/services/listings.ts`). Incomplete `DRAFT` listings save freely; submission requires all fields, 1–8 `LISTING_PHOTO`s, and >=1 ownership evidence file (serial number alone is insufficient).
- Approved listing edits split into immediate non-material updates (`price`, `condition`, `availability`) and `listing-revisions` for material edits (`title`, `description`, `category`, `serialNumber`, `ownershipNotes`, `photos`, `evidence`). Revision-staged photos remain private until `applyRevision()` promotes them atomically.

## ADMIN PRODUCT REVIEW, MODERATION & CATEGORY MANAGEMENT (Phase 6)
- Product Review Queue (`/admin/products/review`, `src/server/services/admin-products.ts`) merges open `PENDING` / `UNDER_REVIEW` new listings and revisions, sorted oldest-first by default, with `START_REVIEW -> UNDER_REVIEW -> APPROVE | REJECT | REQUEST_MORE_INFO` transitions, stale-state `expectedStatus` concurrency checks, decision history entries, and outbox email notices.
- Public visibility (`isListingPubliclyVisible`, `listPublicApprovedListingDocs`, and `authorizeFileRead` for `LISTING_PHOTO`) requires BOTH `listing.status === 'APPROVED'` AND `seller.accountStatus === 'VERIFIED'` so seller suspension hides listings and public photos immediately without mutating listing rows.
- Product Management (`/admin/products`) supports Admin `Remove` (`APPROVED -> REMOVED` with reason, closing open revisions) and `Restore` (`REMOVED -> APPROVED` only when seller is `VERIFIED`, category is active, and photos/evidence remain intact).
- Category Management (`/admin/categories`) supports Create, Rename (keeping `slug` stable), Activate/Deactivate, and Delete (blocked if referenced by any listing or revision).

## PUBLIC MARKETPLACE, PROFILES & ACCOUNT COMPLETION (Phase 7)
- Public catalog (`src/server/services/public-listings.ts`, `/browse`, `/category/[slug]`, `/listings/[id]`, `/u/[id]`, `GET /api/listings/public*`) strictly filters to `APPROVED` + `ACTIVE` listings owned by `VERIFIED` sellers using explicit allow-listed DTOs (`PublicListingCardDto`, `PublicListingDetailDto`, `PublicProfileDto`).
- `GET /api/files/[id]` supports Sharp `?variant=thumb|medium|large` resizing after authorization and requires `availability === 'ACTIVE'` for anonymous `LISTING_PHOTO` access; `city` on `/u/[id]` is withheld unless `users.showCity === true`.
- Verified user `/dashboard/profile` (`PATCH /api/profile`) enforces `.strict()` allow-list validation and `AVATAR` ownership checks; `/dashboard/account` (`POST /api/account/password`, `DELETE /api/account/sessions/[id]`, `DELETE /api/account/passkeys/[id]`) preserves the active session on password rotation and prevents deleting the final usable auth method.

## BUYER-SELLER MESSAGING (SSE) & MODERATION REPORTS (Phase 8)
- Private listing-scoped conversations (`src/server/services/messaging.ts`) enforce `assertParticipant()` (`404` for outsiders), unique `(listing, buyer)` creation on `APPROVED + ACTIVE + VERIFIED` listings, explicit `POST /api/messages/conversations/[id]/read` read tracking via `Messages.readAt`, and read-only lock when sold, removed, or suspended.
- Real-time delivery uses Node.js SSE (`GET /api/messages/stream`, `src/server/realtime/message-bus.ts` `MessageEventBus` singleton, `afterId` catch-up, max `5` connections/user, 20s heartbeat, `canDeliverConversationEvent()` revalidation), shared cleanly across dashboard nav and `/dashboard/messages` via `RealtimeMessagesProvider`.
- User reporting (`src/server/services/reports.ts`, `/dashboard/reports`, `POST /api/reports`) deduplicates active reports via `Reports.activeUniqueKey`, blocks self-reports and non-participant conversation reports, and feeds `/admin/reports*` where conversation messages are visible strictly inside `CONVERSATION` report details and enforcement delegates to `removeListingByAdmin()` and `suspendUser()`.

## SECURITY AUDIT, TESTING & DEMO COMPLETION (Phase 9)
- `src/server/services/messaging.ts` (`canDeliverConversationEvent`) and `GET /api/messages/stream` revalidate live `sm_session` DB state (`revokedAt`, `expiresAt`, `SUSPENDED`) before delivering frames or keepalive heartbeats.
- `src/server/env.ts` rejects `PAYLOAD_SECRET === SESSION_SECRET`, weak/placeholder production secrets, and non-HTTPS non-local `APP_URL` in production; `pnpm-workspace.yaml` pins `dompurify >= 3.4.17` (`0` critical/high `pnpm audit` advisories).
- `tests/phase9-security-audit.test.ts` enforces full route-handler guard manifest coverage (`60` API handlers, `0` Server Actions, `0` `dangerouslySetInnerHTML`) plus security regression tests; `tests/e2e/core-journey.spec.ts` runs Playwright Chromium + `@axe-core/playwright` checks (`pnpm test:e2e`).
- Idempotent specimen dataset in `src/server/seed-demo.ts` + demo guide in `docs/DEMO.md` + complete audit/inventories in `docs/SECURITY.md`.
