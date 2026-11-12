# SecureMarket Architecture

## 1. Verified Compatibility Matrix
Verified against the npm registry (`pnpm view`) and Payload CMS peerDependency declarations on **2026-11-12**:

| Package | Pinned Version | Peer / Compatibility Source |
|---|---|---|
| `payload` | `3.93.0` | npm `payload@3.93.0`; `engines.node`: `^22.23.4 \|\| >=24.22.1` |
| `@payloadcms/next` | `3.93.0` | npm `@payloadcms/next@3.93.0`; requires `payload@3.93.0`, `next: >=15.2.9 <15.3.0 \|\| >=15.3.9 <15.4.0 \|\| >=15.4.11 <15.5.0 \|\| >=16.3.3 <17.0.0`, `graphql: ^16.8.1` |
| `@payloadcms/db-sqlite` | `3.93.0` | npm `@payloadcms/db-sqlite@3.93.0`; requires `payload@3.93.0` (Drizzle `0.45.2` + `@libsql/client@0.14.0`) |
| `next` | `16.4.6` | npm `next@16.4.6`; satisfies `@payloadcms/next` `>=16.3.3 <17.0.0` |
| `react` / `react-dom` | `19.3.1` | npm `react@19.3.1`; satisfies `next@16.4.6` (`^19.0.0`) |
| `graphql` | `16.15.0` | npm `graphql@^16.8.1`; required peer of `payload` and `@payloadcms/next` (v17 excluded) |
| `@node-rs/argon2` | `2.2.2` | npm `@node-rs/argon2@2.2.2`; prebuilt N-API binary verified on Node `v26.13.0` |
| `zod` | `4.6.7` | npm `zod@4.6.7` |
| `@simplewebauthn/server` / `@simplewebauthn/browser` | `14.1.0` / `14.0.0` | npm exact pins; WebAuthn registration & server attestation verification |
| `typescript` | `5.9.3` | Satisfies `@typescript-eslint/parser` (`<6.1.0`) |
| `eslint` / `eslint-config-next` | `9.39.5` / `16.4.6` | Satisfies `eslint-plugin-react` / `jsx-a11y` / `import` (`^9`) |
| `tailwindcss` / `@tailwindcss/postcss` | `4.3.5` | Tailwind v4 PostCSS integration |

*Notes:* All `@payloadcms/*` packages and `payload` are pinned to exact version `3.93.0` (no `^`). Native/DB packages (`@node-rs/argon2`, `@libsql/client`, `sharp`) are listed in `serverExternalPackages` in `next.config.ts`.

## 2. Layering & Security Boundaries
```text
Next.js Pages / Route Handlers / Server Actions
        │   (validates input with Zod, extracts Actor from session cookie)
        ▼
src/server/services/*   ◄── ONLY code allowed to import Payload (via payload-client.ts)
        │   (enforces explicit authorization via Actor helpers, maps to explicit DTOs)
        ▼
Payload CMS 3.x Local API + @payloadcms/db-sqlite (Drizzle ORM) ──► SQLite
```

### Key Architectural Rules
1. **Single Database Layer:** All schema definitions live in `src/collections/*.ts` and execute through `@payloadcms/db-sqlite` (Drizzle underneath). Schema changes happen exclusively via Payload migrations (`push: false`).
2. **Default-Deny Payload Surface:** GraphQL is disabled (`graphQL.disable: true`), Payload's REST catch-all (`src/app/api/[...slug]/route.ts`) is active and returns `403` across all collections (`defaultDenyCollectionAccess`), and Payload's built-in `/admin` UI is omitted (see [ADR 001](./decisions/001-argon2id-auth-and-payload-admin.md)).
3. **Service-Layer Convention (for Phases 2–9):**
   - Every service function accepts `actor: Actor` as its first parameter (`anonymous | user | admin`).
   - Services validate untrusted input with Zod (`src/lib/validation/*`).
   - Services enforce authorization explicitly (`assertAuthenticated`, `assertVerified`, `assertAdmin`, `assertOwner`) before running queries/mutations via `getPayloadClient()`.
   - Services map every Payload document to an explicit allow-listed DTO (`src/server/services/dto.ts`); raw Payload documents, `passwordHash`, and `tokenHash` never cross the service boundary.
   - Route handlers wrap execution in `try/catch` and return `errorJsonResponse(err)` from `src/server/services/errors.ts` so internal errors never leak.

## 3. Directory Structure
- `src/app/(public)/`: Public storefront routes (`/`).
- `src/app/(dashboard)/dashboard/`: Verified-user dashboard routes.
- `src/app/(admin)/admin/`: Custom admin moderation portal routes.
- `src/app/auth/`: Sign-in, registration, email/phone verification, password reset, and account status routes (`/auth/login`, `/auth/register`, `/auth/verify-email`, `/auth/verify-phone`, `/auth/forgot-password`, `/auth/reset-password`, `/auth/status`).
- `src/app/api/`: Route handlers (`/api/health`, `/api/auth/*`, Payload default-deny catch-all `/api/[...slug]`, and dev-only `/api/dev/outbox/clear`).
- `src/app/dev/ui/` and `src/app/dev/outbox/`: Development-only UI showcase and simulated Email/SMS outbox (`notFound()` outside `NODE_ENV=development`).
- `src/collections/`: Payload collection schemas and `access.ts`.
- `src/migrations/`: Drizzle/Payload SQLite migrations.
- `src/server/services/`: Service layer (`auth.ts`, `auth-context.ts`, `session.ts`, `categories.ts`), `Actor` authorization, typed errors, DTOs, `payload-client.ts`.
- `src/server/security/`: Argon2id password hashing, CSPRNG/HMAC token utilities, session cookies, CSRF origin verification, session lookup, and rate-limit store interface.
- `src/server/storage/`: Private storage path resolution (`private-storage/` outside `public/`).
- `src/server/providers/`: Interfaces and dev/simulated implementations for email, SMS (`data/dev-outbox.json` in non-production), and identity pre-checks.
- `src/lib/validation/`: Shared Zod schemas used on both server and client.
- `src/components/ui/`: Shared accessible UI primitives (native HTML controls + custom accessible `Dialog`, `Tabs`, `Toast` without duplicate third-party widget libraries).
- `src/components/layout/`: `SiteHeader`, `AccountMenu`, and `SiteFooter`.

## 4. Authentication & Access Control Flow (Phase 2)
1. **Registration & Login:** `/api/auth/register` and `/api/auth/login` validate inputs with Zod (`src/lib/validation/auth.ts`), enforce same-origin CSRF checks (`assertSameOrigin`) and in-memory rate limits, hash/verify passwords via Argon2id, and issue an `HttpOnly; SameSite=Lax` `sm_session` cookie containing a 32-byte opaque token whose HMAC-SHA256 digest is stored in `sessions`.
2. **Session Resolution & Guards:** `getCurrentActor()`, `requireUser()`, `requireVerified()`, and `requireAdmin()` in `src/server/services/auth-context.ts` resolve the cookie against `sessions`. Suspended accounts are rejected on login and have existing sessions revoked immediately upon resolution. Server layouts in `src/app/(dashboard)/layout.tsx` and `src/app/(admin)/layout.tsx` enforce page-level redirects alongside service-layer assertions.
3. **Verification & Password Reset (Local Testing):**
   - Email verification tokens (`EMAIL_VERIFY`, 24h TTL, single-use) and password reset tokens (`PASSWORD_RESET`, 30m TTL, single-use, revokes all user sessions) are written to the development outbox (`data/dev-outbox.json`) and viewable at `/dev/outbox`.
   - Phone verification (`PHONE_OTP`, 6-digit code, 10m TTL, max 5 attempts) is explicitly simulated via `DevOutboxSmsProvider` and displayed at `/dev/outbox`.
4. **Security Headers:** Configured in `next.config.ts` (`X-Content-Type-Options`, `Referrer-Policy`, `X-Frame-Options`, `Permissions-Policy` allowing `camera=(self)` for Phase 3 selfie capture, `Content-Security-Policy`, and production `Strict-Transport-Security`).

## 5. Private Storage, WebAuthn & Verification Flow (Phase 3)
1. **Private File Storage (`src/server/storage/files.ts`, `src/server/services/files.ts`):**
   - `POST /api/files` authenticates the actor, enforces rate limits, inspects magic bytes + file extensions (JPEG/PNG/WebP <= 5 MB; PDF <= 8 MB only for ownership document kinds; SVGs/HTML/executables rejected), re-encodes images with `sharp` (auto-orienting and stripping all EXIF/GPS metadata), and stores bytes under random UUID keys inside `PRIVATE_STORAGE_DIR`.
   - `GET /api/files/[id]` delegates to `authorizeFileRead(actor, fileDoc, context)` and returns `404` on any unauthorized or superseded-by-user read so file existence is never leaked. Superseded files remain readable by admins for reviewing historical application attempts. `cleanupOrphanedFiles()` removes unattached uploads past cutoff age.
2. **WebAuthn Passkeys (`src/server/services/webauthn.ts`):**
   - `POST /api/webauthn/register/options` generates platform-preferred options with `userVerification: 'required'` and stores a 5-minute single-use `WEBAUTHN_CHALLENGE` in `one-time-tokens`.
   - `POST /api/webauthn/register/verify` consumes the challenge immediately, validates `expectedOrigin` and `rpID` from `APP_URL`, and stores the public key credential in `webauthn-credentials`. SecureMarket never receives raw biometrics. Requires `localhost` or `HTTPS`.
3. **Identity Verification & Resubmission (`src/server/services/verification.ts`, `/dashboard/verification`):**
   - Validates email/phone verification, Pakistani CNIC format, age >= 18, owned non-superseded CNIC front/back & selfie uploads (via `getUserMedia` live capture or labeled fallback), and >= 1 registered passkey.
   - Runs `SimulatedIdentityCheckProvider` (`preCheckResult`: **Automated pre-check (simulated)**), creates a `verification-applications` record (`SUBMITTED`), prevents concurrent active applications, and transitions `users.accountStatus` to `UNDER_REVIEW`. Resubmissions on `MORE_INFO_REQUIRED` or `REJECTED` create a new `attemptNumber` while preserving prior applications and marking replaced files `supersededAt`.

## 6. Admin Portal, Verification Review & User Moderation (Phase 4)
1. **Admin Shell & Access Protection (`src/app/(admin)/layout.tsx`, `src/components/admin/AdminShell.tsx`):**
   - Distinct dark-slate sidebar layout (`Dashboard`, `Verifications`, `Users`) separated from the storefront and user dashboard.
   - Layout redirects `anonymous` to `/auth/login` and returns `notFound()` (`404`) to signed-in non-admin users; every admin page and `/api/admin/*` route independently calls `requireAdmin()` -> `assertAdmin(actor)`.
2. **Verification Review Workflow (`src/server/services/admin.ts`):**
   - Strict state machine: `SUBMITTED -> UNDER_REVIEW` (`START_REVIEW`), and `SUBMITTED | UNDER_REVIEW -> APPROVED | REJECTED | MORE_INFO_REQUIRED`. Terminal applications cannot be re-decided; rejected or more-info users submit a new attempt via Phase 3's resubmission flow.
   - Multi-record updates (`verification-applications` status/decisions + `users` accountStatus/`verifiedAt`) execute atomically inside `withPayloadTransaction()` using Drizzle SQLite `beginTransaction`/`commitTransaction`/`rollbackTransaction`.
   - Each final decision triggers an email notification through `emailProvider.send(...)` (viewable at `/dev/outbox` in dev).
3. **User Suspension & Reactivation:**
   - Suspending a user requires a reason (`suspendUserSchema`), forbids targeting self or any `ADMIN`, sets `accountStatus = 'SUSPENDED'`, and revokes all active sessions atomically inside `withPayloadTransaction()`.
   - Reactivation derives the restored status from `user.verifiedAt` and the user's latest `verification-applications` record: `verifiedAt` present (or `APPROVED` app) restores `VERIFIED`; otherwise restores `UNDER_REVIEW`, `MORE_INFO_REQUIRED`, `REJECTED`, or `PENDING` (never promoting unverified users to `VERIFIED`).

## 7. Dynamic Categories, Listing State Machine & Revisions (Phase 5)
1. **Dynamic Categories (`src/server/services/categories.ts`, `src/lib/validation/listings.ts`):**
   - Names are validated (2–40 chars, letters/numbers/spaces/`&`/`-`/`,`, rejecting HTML, control chars, and punctuation-only inputs) and normalized with Unicode NFKC, whitespace collapsing, and lowercasing (`normalizedName` unique index).
   - Verified users can create categories immediately (`POST /api/categories`, rate-limited); concurrent duplicate inserts catch SQLite uniqueness errors and return the existing active category.
   - Active categories are immediately selectable by verified sellers; inactive categories cannot be selected; public marketplace filters (`listPublicMarketplaceCategories`) include only active categories with at least one `APPROVED` listing.
2. **Listing State Machine (`resolveListingTransition` in `src/server/services/listings.ts`):**
   - `DRAFT --(SUBMIT, seller)--> PENDING`
   - `PENDING --(WITHDRAW, seller)--> DRAFT`
   - `PENDING --(START_REVIEW, admin in Phase 6)--> UNDER_REVIEW`
   - `UNDER_REVIEW --(APPROVE, admin in Phase 6)--> APPROVED`
   - `UNDER_REVIEW --(REJECT, admin in Phase 6)--> REJECTED`
   - `UNDER_REVIEW --(REQUEST_MORE_INFO, admin in Phase 6)--> DRAFT`
   - `REJECTED --(EDIT_TO_DRAFT, seller)--> DRAFT`
   - `APPROVED --(REMOVE, admin in Phase 6)--> REMOVED`
   - Sellers can delete `DRAFT` and `REJECTED` listings, and toggle `APPROVED` availability (`ACTIVE` | `SOLD`) without admin review.
3. **Ownership Evidence & Approved Revisions (`src/server/services/revisions.ts`):**
   - Submission requires 1–8 `LISTING_PHOTO`s and at least 1 ownership evidence file (`OWNERSHIP_INVOICE`, `OWNERSHIP_WARRANTY`, `OWNERSHIP_PHOTO`, or `OWNERSHIP_OTHER` with >=10-char note); a serial number alone is rejected.
   - On `APPROVED` listings, `price`, `condition`, and `availability` apply immediately via `PATCH /api/listings/[id]/non-material`. Material edits (`title`, `description`, `category`, `serialNumber`, `ownershipNotes`, `photos`, `evidence`) create or update a single open `PENDING` `listing-revisions` row, leaving the live listing visible and unchanged. Newly uploaded revision files stay attached only to `revision` (`listing=null`) and private until `applyRevision()` promotes them atomically inside `withPayloadTransaction()`.

## 8. Admin Product Review, Moderation & Category Management (Phase 6)
1. **Unified Product Review Queue (`src/server/services/admin-products.ts`, `/admin/products/review`):**
   - Merges open `PENDING` and `UNDER_REVIEW` new listings (`NEW_LISTING`) and material revisions (`REVISION`), sorted oldest-first by default, filterable by type, status, and search query.
   - Detail views (`/admin/products/review/listing/[id]` and `/admin/products/review/revision/[id]`) inspect photos and private ownership evidence grouped by kind (`OWNERSHIP_*`) via `/api/files/[id]`; revision reviews compare current approved data side-by-side with proposed edits and staged files.
   - Review mutations enforce `expectedStatus` concurrency checks inside `withPayloadTransaction()`, validate seller `VERIFIED` status and active categories on approval, append `decisions[]`, and notify sellers via `emailProvider`.
2. **Product Moderation & Dynamic Visibility (`listPublicApprovedListingDocs`, `authorizeFileRead`):**
   - `removeListingByAdmin()` (`APPROVED -> REMOVED`) records a mandatory reason, withdraws any open revision so it leaves the review queue, and blocks public photo reads immediately (`404`).
   - `restoreListingByAdmin()` (`REMOVED -> APPROVED`) is admin-only and blocked unless seller is `VERIFIED`, category is active, and photos/evidence/fields remain valid.
   - Suspending a seller does not bulk-mutate listing records; instead `isListingPubliclyVisible()` (`listPublicApprovedListingDocs`, `listPublicMarketplaceCategories`, and `authorizeFileRead` for `LISTING_PHOTO`) checks BOTH `listing.status === 'APPROVED'` AND `seller.accountStatus === 'VERIFIED'`. Reactivating the seller automatically restores visibility.
3. **Category Management (`/admin/categories`, `/api/admin/categories*`):**
   - Create reuses Phase 5 NFKC normalization; Rename enforces normalized uniqueness while preserving `slug` stability; Activate/Deactivate hides inactive categories from seller pickers while retaining existing assignments; Delete is rejected with `409 Conflict` if any `listings` or `listing-revisions` reference the category.

## 9. Public Marketplace, Profiles & Account Completion (Phase 7)
1. **Single Public Visibility & Explicit DTOs (`src/server/services/public-listings.ts`):**
   - Public storefront queries (`listPublicListings`, `getPublicListingDetail`, `getPublicSellerProfile`, `getHomepageData`) and image delivery (`authorizeFileRead`) reuse `isListingPubliclyVisible()` which requires `listing.status === 'APPROVED'` AND `listing.availability === 'ACTIVE'` AND `seller.accountStatus === 'VERIFIED'`.
   - Every response maps through explicit allow-listed DTOs (`PublicListingCardDto`, `PublicListingDetailDto`, `PublicSellerCardDto`, `PublicProfileDto`, `UserSessionDto`), preventing emails, phones, CNIC numbers, ownership proofs, moderation notes, `passwordHash`, or `tokenHash` from crossing API or RSC boundaries.
   - Product details accept both numeric IDs (`/listings/12`) and slugged IDs (`/listings/12-thinkpad-x1-carbon`) via `parseListingSlugOrId()`, display plain-text descriptions safely (`whitespace-pre-wrap`), show up to 4 related listings in the same category, and expose `ListingActions` as the Phase 8 extension point.
2. **Variant Image Delivery & Cache Headers (`src/server/storage/files.ts`, `src/app/api/files/[id]/route.ts`):**
   - `GET /api/files/[id]` supports `?variant=thumb|medium|large` (`420px`, `960px`, `1600px` max width via Sharp with `withoutEnlargement: true`) executed strictly *after* central authorization passes.
   - Only publicly active approved listing photos (`APPROVED + ACTIVE + VERIFIED`) and active avatars of `VERIFIED` users emit `Cache-Control: public, max-age=60, must-revalidate`; all private/sold/removed/superseded files emit `private, no-store` (or return `404`).
3. **Public Seller Profiles & Verified Dashboard Settings (`src/server/services/account.ts`):**
   - `/u/[id]` renders verified sellers only (`PENDING`, `SUSPENDED`, and missing users identically return `404 notFound()`), displaying `city` strictly when `showCity === true`.
   - `/dashboard/profile` (`PATCH /api/profile`) uses `.strict()` Zod validation (`updateProfileSchema`) to reject protected field tampering (`email`, `phone`, `fullName`, `role`, `accountStatus`) and validates `AVATAR` ownership/kind before superseding the old avatar.
   - `/dashboard/account` provides Argon2id password rotation (`POST /api/account/password`, keeping the active session logged in while revoking other sessions), active session inspection/revocation (`DELETE /api/account/sessions/[id]`), and passkey removal (`DELETE /api/account/passkeys/[id]`) blocked unless at least one usable auth method remains.

## 10. Buyer-Seller Messaging (SSE) & Moderation Reports (Phase 8)
1. **Private Conversation Service (`src/server/services/messaging.ts`):**
   - Conversations are uniquely scoped per `(listing, buyer)` pair on publicly visible (`APPROVED` + `ACTIVE` + seller `VERIFIED`) listings; sellers cannot start conversations on their own listings, and no contact button appears on `/u/[id]`.
   - Every operation (`getConversationDetail`, `sendConversationMessage`, `markConversationRead`, and SSE pre-delivery check `canDeliverConversationEvent`) passes through the central `assertParticipant(conversationId, actor)` gate and returns `404 NotFoundError` to non-participants.
   - Replies enforce `1..2000` plain text, rate limits, non-suspended verified/participant status, and read-only lock automatically when a listing becomes `SOLD`/`REMOVED` or either participant is `SUSPENDED`/unverified.
2. **Independent Read Tracking (`Messages.readAt`):**
   - Because each two-party message has one sender and one counterparty recipient, `Messages.readAt` (marked exclusively when the recipient invokes `POST /api/messages/conversations/[id]/read`) encodes both independent unread counts (`sender !== viewerId && !readAt`) and sender `"Read"` indicators without redundant per-user cursor columns. Opening the conversation list or fetching history never marks messages read implicitly.
3. **Single-Instance SSE Architecture (`src/server/realtime/message-bus.ts`, `GET /api/messages/stream`):**
   - Real-time push uses Node.js Runtime Server-Sent Events (`force-dynamic`, `text/event-stream`, 20s `: keepalive` heartbeats, `afterId` cursor catch-up, max `5` concurrent streams per user, `globalThis` singleton in-process bus) instead of Socket.IO so streams share Next.js's existing HttpOnly cookie auth cleanly on a single Node server. Events publish strictly *after* database commit and revalidate `canDeliverConversationEvent()` before pushing any frame. In development HMR, `globalThis` preserves subscriptions across module reloads; multi-instance horizontal scaling can swap in a Redis Pub/Sub `MessageEventBus` without changing services or route handlers.
4. **Reporting & Scoped Admin Moderation (`src/server/services/reports.ts`, `/dashboard/reports`, `/admin/reports*`):**
   - Verified users can file `LISTING`, `USER`, or `CONVERSATION` reports (participant-only; no self-reports), deduplicated while active (`OPEN`/`REVIEWING`) via `Reports.activeUniqueKey`. Reporters see only report `status` and generic `resolutionNote`, never moderator identity or user-level actions.
   - Admins have no general message browser: `CONVERSATION` message logs are viewable exclusively inside `/admin/reports/[id]` strictly scoped to `report.targetConversation`. Enforce actions delegate directly to Phase 6 `removeListingByAdmin()` and Phase 4 `suspendUser()` with `expectedStatus` concurrency checks.

## 11. Final Hardening, Route Audit & Testing (Phase 9)
- **Live SSE Session Revalidation:** `canDeliverConversationEvent()` (`src/server/services/messaging.ts`) and `GET /api/messages/stream` pass the active `sm_session` cookie token to `resolveSessionUserWithPayload()` on both event delivery and keepalive heartbeats so expired, logged-out, or suspended sessions close open SSE streams automatically.
- **Fail-Fast Secret & Production URL Validation:** `src/server/env.ts` `.superRefine()` requires `PAYLOAD_SECRET !== SESSION_SECRET`, rejects placeholder or low-entropy secrets in `production`, and requires HTTPS on non-local `APP_URL` in `production`.
- **Automated Route/Action Manifest & E2E Accessibility:** `tests/phase9-security-audit.test.ts` statically and functionally verifies all 60 API route files, zero `'use server'` actions, zero `dangerouslySetInnerHTML`, Payload REST/GraphQL denials, CSRF, IDOR, mass assignment, disguised SVG rejection, and rate limits; `tests/e2e/core-journey.spec.ts` runs Chromium end-to-end tests + `@axe-core/playwright` accessibility checks against `next start`.
- **Demo Runbook & Full Threat Model:** Documented in `README.md`, [DEMO.md](./DEMO.md), and [SECURITY.md](./SECURITY.md).

## 12. Architecture Decision Records (ADRs)
- [ADR 001: Argon2id Password Hashing and Payload Admin Coexistence](./decisions/001-argon2id-auth-and-payload-admin.md)
- [ADR 002: Default-Deny Payload Surface](./decisions/002-default-deny-payload-surface.md)
- [ADR 003: Real-Time Messaging via SSE](./decisions/003-realtime-sse-messaging.md)
- [ADR 004: Private File Storage and Authorized Streaming](./decisions/004-private-file-storage.md)
- [ADR 005: Listing Revisions for Post-Approval Material Edits](./decisions/005-listing-revisions.md)
- [ADR 006: Rate Limiting Store Interface](./decisions/006-rate-limiting-store.md)
