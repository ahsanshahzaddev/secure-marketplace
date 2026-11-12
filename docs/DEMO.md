# SecureMarket Live Demonstration Runbook (`docs/DEMO.md`)

**Estimated presentation duration:** 10–15 minutes  
**Important notice:** All demo accounts, `9999x-xxxxxxx-x` CNIC numbers, addresses, and `SPECIMEN` documents created by `--demo` are 100% synthetic placeholder fixtures for university prototype demonstration.

---

## 1. Pre-Demo Preparation

Reset to a clean, reproducible demo dataset:

```bash
pnpm migrate:fresh
pnpm seed
NODE_ENV=development pnpm seed -- --demo
pnpm dev
```

*(To demonstrate production hardening instead of dev `/dev/outbox`, run `pnpm build && pnpm start` after seeding.)*

---

## 2. Demo Accounts

| Role / Lifecycle State | Email | Password | Intended Demo Purpose |
|---|---|---|---|
| **Administrator** | `admin@securemarket.local` | `SEED_ADMIN_PASSWORD` (from `.env`) | Admin overview, verification review, product/revision review, report moderation, suspension |
| **Verified Seller / Buyer 1** | `seller1@demo.securemarket.local` | `DemoSellerPass!2026` | Verified seller storefront items, pending revision item, buyer/seller chat |
| **Verified Seller / Buyer 2** | `seller2@demo.securemarket.local` | `DemoSellerPass!2026` | Messaging counter-party (`Sony WH-1000XM5`), seller of `ThinkPad X1 Carbon` |
| **Verified Sellers 3–6** | `seller3` .. `seller6@demo.securemarket.local` | `DemoSellerPass!2026` | Populates multi-city catalog filters and public seller profiles |
| **Pending Applicant** | `pending.applicant@demo.securemarket.local` | `DemoSellerPass!2026` | Appears at top of `/admin/verifications` awaiting CNIC/selfie review |
| **Rejected Applicant** | `rejected.applicant@demo.securemarket.local` | `DemoSellerPass!2026` | Demonstrates `/auth/status` rejection feedback & resubmission gate |
| **Suspended Seller** | `suspended.seller@demo.securemarket.local` | `DemoSellerPass!2026` | Demonstrates blocked sign-in (`/auth/status?suspended=1`) and session lock |

---

## 3. Core Functional Walkthrough (~10 minutes)

### Part A — Public Storefront (No Login Required)
1. Open `http://localhost:3000/` and highlight the **Two-Gate Trust Architecture** banner and curated verified stats.
2. Search `"ThinkPad"` from the homepage search bar -> arrives at `/browse?q=ThinkPad`.
3. Open a category filter (e.g., `/category/audio-headphones`) and price/condition controls in `/browse`.
4. Open an approved listing (`/listings/[id]`) to show verified seller badge, listing gallery (clean EXIF-stripped JPEGs), and `"Sign in to connect with verified sellers"` prompt (preventing anonymous spam).
5. Click the seller link (`/u/[id]`) to show public seller profile (strictly hiding CNIC, private address, email, and phone).

### Part B — Registration, Simulated Verification & CNIC Gate
1. Visit `/auth/register`, register a temporary test account, and note redirect to `/auth/verify-email` / `/auth/verify-phone`.
2. Open `/dev/outbox` *(development mode only)* to view the simulated verification link and 6-digit SMS OTP code without external SaaS billing.
3. Visit `/dashboard/verification` to demonstrate the CNIC format check (`XXXXX-XXXXXXX-X`), document uploads (`CNIC_FRONT`, `CNIC_BACK`, `SELFIE`), and WebAuthn passkey registration CTA on `/dashboard/account`.

### Part C — Listing Lifecycle & Post-Approval Safety
1. Sign in as `seller1@demo.securemarket.local` -> open `/dashboard/listings`.
2. Show the seller's listings across `APPROVED`, `PENDING`, `DRAFT`, and `REJECTED` states.
3. Open `/dashboard/listings/new`, select or dynamically normalize a category, attach product photos (`LISTING_PHOTO`) and private ownership evidence (`OWNERSHIP_PHOTO` / `OWNERSHIP_INVOICE` — visible only to owner & admin).
4. Highlight how approved listings lock direct edits to material fields: title/description/photo changes go through a **Listing Revision** (`PENDING`) while the live listing remains unchanged until admin approval.

### Part D — Real-Time Messaging (SSE) & Reporting
1. Open `/dashboard/messages` as `seller1` in Browser A and `seller2` in Browser B (Incognito).
2. Open the **Sony WH-1000XM5** conversation; highlight live `EventSource` SSE delivery, `"Read"` indicator updates (`Messages.readAt`), and header unread badge updates.
3. Open the **Report** dialog on a listing (`/listings/[id]`) or conversation (`/dashboard/messages`) to file a concern with validation and active deduplication.

### Part E — Admin Moderation Portal
1. Sign in as `admin@securemarket.local` -> opens `/admin`.
2. Open `/admin/verifications`: review `pending.applicant@demo.securemarket.local` (`Zainab Nisar`), inspect private `CNIC_FRONT`/`CNIC_BACK`/`SELFIE` streams served from `/api/files/[id]`, and demonstrate Approve / Request Info / Reject.
3. Open `/admin/products/review`: highlight unified **New Listing** vs **Material Revision** filters, side-by-side revision diff (`/admin/products/review/revision/[id]`), and private ownership evidence inspection.
4. Open `/admin/reports`: highlight scoped inspection of a reported conversation thread (admins have no global DM inbox) and enforcement actions.

---

## 4. Seven Live Security Demonstrations (~4 minutes)

Run these quick verification checks (browser DevTools or `curl`) during Q&A to prove security controls live:

1. **Private File Access Denial (`404` on CNIC & Ownership Proof)**  
   Copy a private `CNIC_FRONT` or `OWNERSHIP_PHOTO` `/api/files/<id>` URL while logged in as admin, then open it in an unauthenticated tab (or logged in as another buyer). Expected: HTTP `404` (existence hidden; `Cache-Control: private, no-store`, `X-Content-Type-Options: nosniff` when authorized).

2. **Malicious / Disguised SVG Upload Rejection**  
   ```bash
   echo '<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>' > /tmp/fake.jpg
   ```
   Attempt uploading `/tmp/fake.jpg` on `/dashboard/listings/new` or `POST /api/files`. Expected: HTTP `400`/`415` rejection via magic-byte and `sharp` raster validation.

3. **IDOR Ownership Denial (`404`)**  
   As `seller2`, visit `GET /api/listings/<seller1_draft_id>` or `GET /api/messages/conversations/<unrelated_conv_id>`. Expected: HTTP `404` (never leaks existence of another user's draft or private chat).

4. **Rate Limiting (`429 Too Many Requests` + `Retry-After`)**  
   Submit repeated incorrect logins on `POST /api/auth/login` (>10 attempts in 15 min) or rapid category/message calls. Expected: HTTP `429` with `Retry-After` seconds header.

5. **CSRF Cross-Origin Rejection (`403 Forbidden`)**  
   ```bash
   curl -i -X POST http://localhost:3000/api/auth/logout -H "Origin: https://evil.example"
   ```
   Expected: HTTP `403` (`"Cross-origin request rejected."`).

6. **Mandatory Moderation Rejection Reason (`400 Bad Request`)**  
   Try rejecting a verification application or product listing with an empty or <10-character reason in Admin UI or API. Expected: client & server Zod validation rejects the action until a meaningful reason is provided.

7. **Account Suspension Immediately Revokes Sessions & SSE Streams**  
   Keep an authenticated session & `/api/messages/stream` tab open for a demo seller. Suspend that user from `/admin/users/[id]`. Expected: all active DB sessions are revoked (`revokedAt` stamped), open SSE connection closes on revalidation (`canDeliverConversationEvent` -> `false`), and refresh redirects to `/auth/status?suspended=1`.
