# SecureMarket Security Architecture, Audit & Threat Model (`docs/SECURITY.md`)

**Audit Date:** 2026-11-12  
**Audit Scope:** Full application security review, automated route/action guard coverage, dependency audit, production `next start` verification, and Playwright + Axe end-to-end verification (Phases 1–9).

---

## 1. Security Audit Matrix (Sections 1A–1J)

Status legend:
- **PASS** — Verified directly in code, automated tests, and/or live `next start` runtime.
- **FIXED** — Vulnerability or gap discovered during Phase 9 audit, fixed in code, and re-verified.
- **ACCEPTED LIMITATION** — Explicit architectural or prototype boundary documented honestly for university evaluation.

| Area | Control Checked | Status | Verification & Notes |
|---|---|---|---|
| **1A** | **Argon2id password hashing** (`@node-rs/argon2`, OWASP min memory `19456` KiB, time `2`, parallelism `1`) | **PASS** | `src/server/security/argon2.ts`, `tests/phase1-foundation.test.ts`, `tests/phase2-auth.test.ts`. |
| **1A** | **Opaque DB-backed sessions** (32-byte CSPRNG, HMAC-SHA256 `tokenHash`, `sm_session` `HttpOnly; SameSite=Lax; Secure` in prod) | **PASS** | `src/server/services/session.ts`, `src/server/security/cookies.ts`; `Secure; HttpOnly; SameSite=lax` verified on live `next start`. |
| **1A** | **Password change & reset session revocation; suspension immediate lock** | **PASS** | `src/server/services/account.ts` (keeps current session, revokes others), `src/server/services/auth.ts` (revokes all on reset), `resolveSessionUserWithPayload()` revokes `SUSPENDED` sessions immediately. |
| **1A** | **Live SSE stream revalidation on session expiry / revocation** | **FIXED** | `canDeliverConversationEvent()` and `GET /api/messages/stream` heartbeat & push listener now pass `rawSessionToken` into `resolveSessionUserWithPayload()` / `resolveSessionUser()`, closing open SSE streams on revocation, expiry, or suspension. Verified in `tests/phase9-security-audit.test.ts`. |
| **1B** | **Payload REST & GraphQL default-deny** across all collections (`users`, `sessions`, etc.) | **PASS** | `payload.config.ts` sets `graphQL: { disable: true }` (`/api/graphql` -> `404` in `next start`); `src/collections/access.ts` denies REST (`403` on all 12 domain collections, `403`/`501` on `payload-*`). Verified in `tests/phase9-security-audit.test.ts`. |
| **1B** | **Strict Actor guards & anti-IDOR** (`404` on foreign listings, files, conversations, reports; non-admin `/admin` returns `404`) | **PASS** | `src/server/services/actor.ts`, `src/app/(admin)/layout.tsx` (`notFound()` for non-admins); verified in Phases 3–8 tests & `next start` smoke run. |
| **1B** | **Mass assignment protection** (`role`, `accountStatus`, `status`, `seller`, `approvedAt` server-controlled) | **PASS** | Strict Zod schemas (`updateProfileSchema.strict()` rejects forbidden fields with `400`; `registerUser`/`createListingDraft` force server values). Verified in `tests/phase9-security-audit.test.ts`. |
| **1C** | **Private storage isolation outside `public/` + traversal rejection** | **PASS** | `env.ts` blocks `PRIVATE_STORAGE_DIR` inside `public/`; `resolvePrivateStoragePath()` enforces strict `[a-zA-Z0-9._-]+` basename check (`tests/phase1-foundation.test.ts`, `tests/phase9-security-audit.test.ts`). |
| **1C** | **Upload MIME/magic-byte check, size cap, Sharp EXIF stripping, disguised SVG/HTML block** | **PASS** | `src/server/storage/files.ts`, `src/server/services/files.ts`; JPEG/PNG/WebP re-encoded via `sharp`, SVG/HTML rejected (`tests/phase3-verification.test.ts`, `tests/phase9-security-audit.test.ts`). |
| **1C** | **Private file response headers** (`private, no-store`, `X-Content-Type-Options: nosniff`, superseded privacy) | **PASS** | `src/app/api/files/[id]/route.ts`; `CNIC_*`/`SELFIE`/`OWNERSHIP_*` and superseded user files return `404` to non-authorized callers (`tests/phase9-security-audit.test.ts`). |
| **1D** | **Zero `dangerouslySetInnerHTML`, SQLi parameterized ORM queries, escaped plain text** | **PASS** | Automated scan confirms `0` `dangerouslySetInnerHTML`; SQLite queries run via Payload/Drizzle parameterized bindings (`tests/phase9-security-audit.test.ts`). |
| **1D** | **CSP `script-src` inline script allowance (`'unsafe-inline'`)** | **ACCEPTED LIMITATION** | `next.config.ts` uses `script-src 'self' 'unsafe-inline'` so Next.js 16 hydration scripts work without per-request nonce middleware. Mitigated by React escaping, zero `dangerouslySetInnerHTML`, `object-src`/`frame-ancestors 'none'`, and strict DTO allowlists. |
| **1E** | **Error handling & stack/PII hiding** | **PASS** | `errorJsonResponse()` returns generic `500` `"An unexpected error occurred."` on unknown errors; Next `error.tsx` routes show `<RouteErrorView>` without internals (`tests/phase9-security-audit.test.ts`). |
| **1F** | **Rate limiting** (`429` + `Retry-After`) across auth, upload, verification, listings, messaging, reports, admin | **PASS** | Implemented across `auth.ts`, `account.ts`, `files.ts`, `verification.ts`, `webauthn.ts`, `categories.ts`, `listings.ts`, `messaging.ts`, `reports.ts`, `admin.ts`, `admin-products.ts`. |
| **1F** | **Single-instance in-memory rate limiter** (ADR 006) | **ACCEPTED LIMITATION** | `InMemoryRateLimitStore` resets on process restart and does not share state across multiple Node instances; swappable via `RateLimitStore` interface. |
| **1G** | **CSRF protection** on all mutating API endpoints (`assertSameOrigin`) + `0` Server Actions | **PASS** | Automated manifest test verifies `assertSameOrigin()` on every `POST`/`PATCH`/`DELETE` handler and rejects cross-origin `Origin`/`Referer`/`Sec-Fetch-Site` with `403`. Requests omitting all origin headers (CLI/curl) remain permitted unless `Sec-Fetch-Site` is cross-site. |
| **1H** | **Distinct `PAYLOAD_SECRET` vs `SESSION_SECRET` & production secret/URL validation** | **FIXED** | `src/server/env.ts` `.superRefine()` now enforces `PAYLOAD_SECRET !== SESSION_SECRET`, rejects repeating/placeholder secrets in `production`, and requires HTTPS `APP_URL` in `production` (allowing `http://localhost` / `127.0.0.1` for local prod verification). |
| **1H** | **Production `/dev/*` routes completely disabled + full security headers (`next.config.ts`)** | **PASS** | `/dev/outbox`, `/dev/ui`, and `POST /api/dev/outbox/clear` verified returning `404` under `next start`; CSP, HSTS, `X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`, `Referrer-Policy`, and `Permissions-Policy` verified live. |
| **1I** | **Dependency vulnerability audit (`dompurify` critical/high patched)** | **FIXED** | Added `dompurify: '>=3.4.17'` override in `pnpm-workspace.yaml`; `pnpm audit` critical/high dropped from `1 critical / 1 high` to `0 critical / 0 high`. Three transitive dev/framework advisories remain (documented in Section 5). |
| **1J** | **KYC / Biometric verification realism & simulated notifications** | **ACCEPTED LIMITATION** | Pre-checks validate format/inputs only (no external NADRA or automated biometric facial matching); identity/ownership reviews rely on human admin inspection, and Email/SMS OTP providers use `DevOutbox` simulation (`docs/DEMO.md`). |

---

## 2. Complete Route & Server Action Guard Inventory

Automated enforcement lives in [`tests/phase9-security-audit.test.ts`](../tests/phase9-security-audit.test.ts), which scans every file under `src/app/` and fails if any API route or HTTP method is added without registration in `ROUTE_SECURITY_MANIFEST` or if any `'use server'` directive appears.

- **Next.js Server Actions (`'use server'`):** `0` (all mutations go through CSRF-checked Route Handlers under `src/app/api/`).

### API Route Handlers (60 Files)

| Route Path | Methods | CSRF (`assertSameOrigin`) | Auth / Ownership Guard | Rate Limit Scope |
|---|---|---|---|---|
| `/api/[...slug]` | `GET, POST, DELETE, PATCH` | — *(Payload REST disabled)* | `defaultDenyCollectionAccess` / `defaultDenyAuthAccess` -> `403` | — |
| `/api/health` | `GET` | — | `PUBLIC` | — |
| `/api/auth/register` | `POST` | Yes | `PUBLIC` (forces `USER` + `PENDING`) | `10 / 15m` per IP |
| `/api/auth/login` | `POST` | Yes | `PUBLIC` (blocks `SUSPENDED` + lockouts) | `10 / 15m` per IP+email |
| `/api/auth/logout` | `POST` | Yes | `AUTH` (`getCurrentActor`) | — |
| `/api/auth/me` | `GET` | — | `PUBLIC` (returns `user: null` or `UserSelfDto`) | — |
| `/api/auth/verify-email` | `POST` | Yes | `PUBLIC` (256-bit HMAC token lookup) | — |
| `/api/auth/verify-email/resend` | `POST` | Yes | `AUTH` | `5 / 10m` per IP |
| `/api/auth/verify-phone/send` | `POST` | Yes | `AUTH` | `5 / 10m` per user |
| `/api/auth/verify-phone/verify` | `POST` | Yes | `AUTH` (max 5 wrong OTP attempts) | `15 / 10m` per user |
| `/api/auth/forgot-password` | `POST` | Yes | `PUBLIC` (anti-enumeration generic 200) | `5 / 15m` per IP |
| `/api/auth/reset-password` | `POST` | Yes | `PUBLIC` (token-bound, revokes all sessions) | — |
| `/api/profile` | `GET, PATCH` | Yes (`PATCH`) | `VERIFIED` (`assertVerified`, self-only) | — |
| `/api/account/sessions` | `GET` | — | `AUTH` (self sessions only) | — |
| `/api/account/sessions/[id]` | `DELETE` | Yes | `OWNER_OR_ADMIN` (`user === actor.userId`, blocks last? preserves/revokes cleanly) | — |
| `/api/account/passkeys/[id]` | `DELETE` | Yes | `OWNER_OR_ADMIN` (`user === actor.userId`) | — |
| `/api/account/password` | `POST` | Yes | `AUTH` (verifies current Argon2id password, revokes other sessions) | `5 / 15m` per user |
| `/api/webauthn/register/options` | `POST` | Yes | `AUTH` (`rpID` & origin derived from `APP_URL`) | `20 / 10m` per user |
| `/api/webauthn/register/verify` | `POST` | Yes | `AUTH` (`verifyRegistrationResponse`) | — |
| `/api/files` | `POST` | Yes | `AUTH` (`assertAuthenticated`, Sharp re-encode) | `30 / 10m` per user |
| `/api/files/[id]` | `GET` | — | `OWNER_OR_ADMIN` / `authorizeFileRead()` (`404` otherwise) | — |
| `/api/verification` | `GET` | — | `AUTH` (`assertAuthenticated`, own apps) | — |
| `/api/verification/submit` | `POST` | Yes | `AUTH` (email + phone verified required, own files only) | `10 / 1h` per user |
| `/api/categories` | `GET, POST` | Yes (`POST`) | `GET`: `PUBLIC`; `POST`: `VERIFIED` | `20 / 1h` per user |
| `/api/listings/public` | `GET` | — | `PUBLIC` (`APPROVED` + `ACTIVE` + `seller.VERIFIED` only) | — |
| `/api/listings/public/[id]` | `GET` | — | `PUBLIC` (strict visibility check, `404` otherwise) | — |
| `/api/listings` | `GET, POST` | Yes (`POST`) | `VERIFIED` (`seller === actor.userId`) | `20 / 1h` on submit |
| `/api/listings/[id]` | `GET, PATCH, DELETE` | Yes (`PATCH, DELETE`) | `OWNER_OR_ADMIN` (`assertOwner`) | — |
| `/api/listings/[id]/submit` | `POST` | Yes | `OWNER_OR_ADMIN` (`assertOwner`, ownership proof check) | `20 / 1h` per user |
| `/api/listings/[id]/withdraw` | `POST` | Yes | `OWNER_OR_ADMIN` (`assertOwner`) | — |
| `/api/listings/[id]/non-material` | `PATCH` | Yes | `OWNER_OR_ADMIN` (`assertOwner`, price/availability only) | — |
| `/api/listings/[id]/revision` | `POST, DELETE` | Yes | `OWNER_OR_ADMIN` (`assertOwner`) | — |
| `/api/messages/conversations` | `GET, POST` | Yes (`POST`) | `VERIFIED` (`buyer = actor.userId`, target listing public & not self) | `20 / 1h` conv, `30 / 1m` msg |
| `/api/messages/conversations/[id]` | `GET` | — | `PARTICIPANT` (`assertParticipant` -> `404` non-participant) | — |
| `/api/messages/conversations/[id]/messages` | `POST` | Yes | `PARTICIPANT` + `VERIFIED` (`assertParticipant`) | `30 / 1m` per user |
| `/api/messages/conversations/[id]/read` | `POST` | Yes | `PARTICIPANT` (`assertParticipant`) | — |
| `/api/messages/unread-count` | `GET` | — | `AUTH` (`assertAuthenticated`, own count) | — |
| `/api/messages/stream` | `GET` | — | `AUTH` + live DB session revalidation + `canDeliverConversationEvent` | Max `5` streams/user |
| `/api/reports` | `GET, POST` | Yes (`POST`) | `GET`: `AUTH` (own reports); `POST`: `VERIFIED` | `10 / 1h` per user |
| `/api/admin/stats` | `GET` | — | `ADMIN` (`requireAdmin`) | — |
| `/api/admin/verifications` | `GET` | — | `ADMIN` (`requireAdmin`) | — |
| `/api/admin/verifications/[id]` | `GET` | — | `ADMIN` (`requireAdmin`) | — |
| `/api/admin/verifications/[id]/review` | `POST` | Yes | `ADMIN` (`requireAdmin`, mandatory rejection reason) | `60 / 10m` per admin+action |
| `/api/admin/users` | `GET` | — | `ADMIN` (`requireAdmin`) | — |
| `/api/admin/users/[id]` | `GET` | — | `ADMIN` (`requireAdmin`) | — |
| `/api/admin/users/[id]/suspend` | `POST` | Yes | `ADMIN` (`requireAdmin`, revokes user sessions) | `60 / 10m` per admin+action |
| `/api/admin/users/[id]/reactivate` | `POST` | Yes | `ADMIN` (`requireAdmin`) | `60 / 10m` per admin+action |
| `/api/admin/products` | `GET` | — | `ADMIN` (`requireAdmin`) | — |
| `/api/admin/products/[id]` | `GET` | — | `ADMIN` (`requireAdmin`) | — |
| `/api/admin/products/[id]/remove` | `POST` | Yes | `ADMIN` (`requireAdmin`) | `60 / 10m` per admin+action |
| `/api/admin/products/[id]/restore` | `POST` | Yes | `ADMIN` (`requireAdmin`) | `60 / 10m` per admin+action |
| `/api/admin/products/review` | `GET` | — | `ADMIN` (`requireAdmin`) | — |
| `/api/admin/products/review/listing/[id]` | `GET, POST` | Yes (`POST`) | `ADMIN` (`requireAdmin`) | `60 / 10m` per admin+action |
| `/api/admin/products/review/revision/[id]` | `GET, POST` | Yes (`POST`) | `ADMIN` (`requireAdmin`) | `60 / 10m` per admin+action |
| `/api/admin/categories` | `GET, POST` | Yes (`POST`) | `ADMIN` (`requireAdmin`) | `60 / 10m` per admin+action |
| `/api/admin/categories/[id]` | `PATCH, DELETE` | Yes | `ADMIN` (`requireAdmin`) | `60 / 10m` per admin+action |
| `/api/admin/reports` | `GET` | — | `ADMIN` (`requireAdmin`) | — |
| `/api/admin/reports/[id]` | `GET` | — | `ADMIN` (`requireAdmin`, scoped `targetConversation` messages) | `60 / 10m` per admin |
| `/api/admin/reports/[id]/review` | `POST` | Yes | `ADMIN` (`requireAdmin`, delegates to `removeListingByAdmin` / `suspendUser`) | `60 / 10m` per admin |
| `/api/dev/outbox/clear` | `POST` | Yes | `DEV_ONLY` (`404` when `NODE_ENV !== 'development'`) | — |

### App Router Page Guards (38 `page.tsx` Routes)

| Route Group | Routes Count | Guard Mechanism |
|---|---|---|
| Public storefront (`src/app/(public)/**`) | 5 (`/`, `/browse`, `/category/[slug]`, `/listings/[id]`, `/u/[id]`) | Public read-only SSR via `getPublicListingDetail`, `searchPublicListings`, `getPublicUserProfile` (never exposes non-approved/non-verified items or private PII). |
| Auth pages (`src/app/auth/**`) | 8 (`/auth`, `/auth/login`, `/auth/register`, `/auth/verify-email`, `/auth/verify-phone`, `/auth/forgot-password`, `/auth/reset-password`, `/auth/status`) | Public entry + token/session state checks; `/auth/status` reads current actor status cleanly. |
| Dashboard (`src/app/(dashboard)/dashboard/**`) | 10 (`/dashboard`, `/profile`, `/account`, `/verification`, `/listings`, `/listings/new`, `/listings/[id]`, `/listings/[id]/edit`, `/messages`, `/reports`) | `src/app/(dashboard)/layout.tsx` redirects anonymous to `/auth/login` and suspended users to `/auth/status?suspended=1`; child pages check `requireVerified()` / `assertOwner()` / `assertParticipant()` in service layer. |
| Admin portal (`src/app/(admin)/admin/**`) | 13 (`/admin`, `/verifications`, `/verifications/[id]`, `/products`, `/products/[id]`, `/products/review`, `/products/review/listing/[id]`, `/products/review/revision/[id]`, `/categories`, `/users`, `/users/[id]`, `/reports`, `/reports/[id]`) | `src/app/(admin)/layout.tsx` redirects anonymous to `/auth/login` and calls `notFound()` (`404`) for any non-admin or suspended user; every service enforces `assertAdmin()`. |
| Development-only (`src/app/dev/**`) | 2 (`/dev/outbox`, `/dev/ui`) | Immediately invoke `notFound()` whenever `process.env.NODE_ENV !== 'development'`. |

---

## 3. Justified `overrideAccess: true` Inventory

Because all Payload collections set `defaultDenyCollectionAccess` / `defaultDenyAuthAccess` to keep Payload's external REST/Admin surface locked (`403`), only server-side modules inside `src/server/` pass `overrideAccess: true` *after* validating authorization:

| Module (`src/server/**`) | Why `overrideAccess: true` Is Required | Explicit Pre-Query Guard / Constraint |
|---|---|---|
| `security/session-lookup.ts` | Reads `sessions` and `users`, and revokes `SUSPENDED` sessions | Indexed `tokenHash` lookup (HMAC-SHA256 of cookie); never returns raw hashes |
| `services/session.ts` | Creates, lists, revokes, and purges opaque DB sessions | Scoped strictly to authenticated `actor.userId` except login/logout setup |
| `services/auth.ts` | Registers users, verifies credentials/tokens, stores `one-time-tokens` | Validates Zod + Argon2id + rate limits; forces `USER` & `PENDING`; maps to DTOs |
| `services/account.ts` | Changes passwords, manages sessions/passkeys, edits public seller profile | `assertAuthenticated` / `assertVerified`; `user === actor.userId` ownership check |
| `services/webauthn.ts` | Reads/writes `webauthn-credentials` and `WEBAUTHN_CHALLENGE` tokens | `assertAuthenticated`; `user === actor.userId` ownership & origin verify |
| `services/files.ts` | Creates `stored-files` metadata & executes authorized streaming / orphan cleanup | `assertAuthenticated` on upload; `authorizeFileRead(actor, fileDoc)` -> `404` |
| `services/verification.ts` | Creates & reads `verification-applications`, links CNIC/selfie `stored-files` | `assertAuthenticated`; `owner === actor.userId` on files & apps |
| `services/categories.ts` | Normalizes & manages active categories (`NFKC` dedupe) | `assertVerified` on create; public sees active categories only |
| `services/listings.ts` | Seller listing drafts, submission, non-material updates, withdrawal | `assertVerified` + `assertOwner(actor, listing.seller)` on every mutation/read |
| `services/revisions.ts` | Post-approval listing edits staged as `listing-revisions` + atomic merge | `assertOwner` for seller draft/withdraw; `assertAdmin` for review/merge |
| `services/public-listings.ts` | Storefront catalog, homepage stats, public listing & seller profiles | Hard-enforces `status === 'APPROVED' && availability === 'ACTIVE' && seller.accountStatus === 'VERIFIED'` |
| `services/messaging.ts` | Conversations, messages, read receipts, unread counts, SSE verification | `assertVerified` + `assertParticipant` (`404` non-participant); live session revalidation |
| `services/reports.ts` | User report filing (`activeUniqueKey` dedupe) & scoped admin report review | `assertVerified` on create (`reporter === actor.userId`); `assertAdmin` on moderation |
| `services/admin.ts` | Admin dashboard stats, verification review, user suspend/reactivate | `assertAdmin(actor)` + `expectedStatus` optimistic check + mandatory reason |
| `services/admin-products.ts` | Admin product review queue, listing/revision approval/rejection, categories | `assertAdmin(actor)` + `expectedStatus` optimistic check + mandatory reason |
| `seed.ts` & `seed-demo.ts` | CLI database bootstrap & dev-only `--demo` fixture generator | Local CLI scripts only; `seed-demo.ts` throws unless `NODE_ENV === 'development'` |

---

## 4. Rate-Limit Controls

| Feature / Endpoint Group | Store Key Pattern | Limit & Window |
|---|---|---|
| Registration (`auth.ts`) | `register:ip:<ip>` | `10` requests / `15 minutes` |
| Sign-In (`auth.ts`) | `login:<ip>:<email>` | `10` requests / `15 minutes` |
| Resend Verification Email (`auth.ts`) | `verify-email-resend:<ip>` | `5` requests / `10 minutes` |
| Send Phone OTP (`auth.ts`) | `phone-otp-send:<userId>` | `5` requests / `10 minutes` |
| Verify Phone OTP (`auth.ts`) | `phone-otp-verify:<userId>` | `15` requests / `10 minutes` *(plus 5 wrong-attempt token lockout)* |
| Forgot Password (`auth.ts`) | `forgot-password:<ip>` | `5` requests / `15 minutes` |
| Password Change (`account.ts`) | `account:pw-change:<userId>` | `5` requests / `15 minutes` |
| WebAuthn Register Options (`webauthn.ts`) | `webauthn-opts:<userId>` | `20` requests / `10 minutes` |
| Private File Upload (`files.ts`) | `file-upload:<userId>` | `30` requests / `10 minutes` |
| Verification Submit (`verification.ts`) | `verification-submit:<userId>` | `10` requests / `60 minutes` |
| Category Creation (`categories.ts`) | `category-create:<userId>` | `20` requests / `60 minutes` |
| Listing Submission (`listings.ts`) | `listing-submit:<userId>` | `20` requests / `60 minutes` |
| New Conversation (`messaging.ts`) | `msg:new-conv:<userId>` | `20` requests / `60 minutes` |
| Send Message (`messaging.ts`) | `msg:send:<userId>` | `30` requests / `1 minute` |
| User Report Submit (`reports.ts`) | `reports:submit:<userId>` | `10` requests / `60 minutes` |
| Admin Moderation Actions (`admin.ts`, `admin-products.ts`, `reports.ts`) | `admin*:<action>:<adminId>` | `60` requests / `10 minutes` |

---

## 5. Dependency Audit Summary (`pnpm audit`)

1. **Before Phase 9 remediation:** `pnpm audit` reported `8` advisories (`1 critical`, `1 high`, `2 moderate`, `4 low`), led by `dompurify <=3.4.16` (transitive dependency pulled via Payload editor packages).
2. **Phase 9 remediation:** Added `overrides: { dompurify: '>=3.4.17' }` in `pnpm-workspace.yaml` and refreshed the lockfile via `pnpm install`.
3. **Current `pnpm audit` status:** `0 critical`, `0 high`, `2 moderate`, `1 low`:
   - `esbuild <=0.24.2` (*moderate*, dev/migration-time bundler under `drizzle-kit`, no untrusted runtime input).
   - `minimatch <11.0.1` (*moderate*, dev-only lint tooling under `@typescript-eslint`).
   - `deepmerge <=4.3.1` (*low*, `patched_versions: null` upstream inside `payload`).

---

## 6. Threat Model & Prototype Boundaries

| Threat / Risk | Attack / Failure Vector | Implemented Mitigation | Residual Risk / Prototype Note |
|---|---|---|---|
| **Credential Stuffing / Weak Passwords** | Automated guessing of user passwords | Argon2id (`19456` KiB, `2` iters), strict complexity schema, per-IP+email rate limit + account lockouts | Password breaches on external sites still require passkeys (`WebAuthn`) or user hygiene |
| **Session Hijacking / Long-Lived SSE** | Stolen cookie or revoked session kept open on SSE stream | CSPRNG token + HMAC-SHA256 hash in DB; `HttpOnly; SameSite=Lax; Secure` cookie; live session revalidation inside `canDeliverConversationEvent()` + SSE heartbeat | Without HTTPS in external prod, cookie interception is prevented by `parseEnv` enforcing `https://` `APP_URL` |
| **Cross-Site Request Forgery (CSRF)** | Malicious external page submits POST/PATCH/DELETE | `assertSameOrigin()` checks `Origin` -> `Referer` -> `Sec-Fetch-Site` on every mutating handler; zero Next.js Server Actions | Clients that strip both `Origin` and `Referer` completely (`Sec-Fetch-Site` absent) rely on `SameSite=Lax` cookie protection |
| **IDOR on Files, Chats, Listings & Reports** | Tampering numeric IDs in URLs or bodies | Every service enforces `assertOwner`, `assertParticipant`, or `authorizeFileRead`, consistently returning `404` to hide resource existence | Admin account compromise grants legitimate moderation view access; protect admin credentials strictly |
| **Payload REST / GraphQL Bypass** | Calling `/api/users` or `/api/graphql` directly | `graphQL.disable: true`, `defaultDenyCollectionAccess`/`defaultDenyAuthAccess` -> `403` on all domain collections | New Payload collections must always use `access: defaultDenyCollectionAccess` |
| **Malicious File Upload & EXIF PII Leak** | Uploading SVG/HTML XSS or raw phone GPS photos | Magic-byte inspection, MIME allowlist, size caps, strict UUID storage keys outside `public/`, `sharp` re-encoding strips EXIF metadata | Zero antivirus binary scanning; relies on format decode + `nosniff` + `private, no-store` |
| **Privilege Escalation / Mass Assignment** | Injecting `role: ADMIN`, `status: APPROVED`, `seller: 1` | Strict Zod schemas reject unexpected fields; services explicitly construct allowlisted payloads & DTOs | Future endpoints must continue never passing raw `request.json()` into `payload.create`/`update` |
| **Stealth Edits on Approved Listings** | Seller swaps cheap item into expensive scam post-approval | Material fields locked once `APPROVED`; edits stage in `listing-revisions` while public listing stays intact until admin review | Non-material updates (`price`, `availability`) remain immediate under seller discretion |
| **KYC / Biometric Realism** | Fake specimen IDs submitted by dishonest sellers | Human admin review queue inspecting private `CNIC_FRONT`/`BACK`/`SELFIE` + duplicate CNIC warning + format pre-checks | **No NADRA API or facial AI matching.** Prototype relies strictly on manual admin judgment |
| **Simulated Outbox & Single-Instance Runtime** | Production expectations for email/OTP & scaling | Clean provider interfaces (`EmailProvider`, `SmsProvider`, `RateLimitStore`, `MessageEventBus`); `/dev/outbox` `404` outside development | Must wire real SMTP/SMS + Redis stores before deploying multi-instance production infrastructure |
