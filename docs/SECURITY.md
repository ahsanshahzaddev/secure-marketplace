# Security Controls & Verification Matrix (`docs/SECURITY.md`)

| Mechanism | Where Implemented | How to Demonstrate |
|---|---|---|
| **Fail-fast env validation & storage path boundary** | `src/server/env.ts`, `src/server/storage/paths.ts` | Run `PAYLOAD_SECRET=short pnpm exec tsx -e "import './src/server/env'"` or `tests/phase1-foundation.test.ts`. |
| **Argon2id password hashing (OWASP >= 19 MiB, t=2, p=1)** | `src/server/security/argon2.ts`, `src/server/services/auth.ts`, `src/server/seed.ts` | Register/login via `/auth/register` or run `tests/phase2-auth.test.ts`. |
| **DB-backed opaque sessions & HttpOnly cookie** | `src/server/services/session.ts`, `src/server/security/cookies.ts`, `src/server/security/tokens.ts`, `src/collections/Users.ts` | `sessions.token_hash` stores HMAC-SHA256 only; `sm_session` cookie is `HttpOnly; SameSite=Lax`. |
| **Suspension enforcement on active sessions & login** | `src/server/security/session-lookup.ts`, `src/server/services/auth.ts` | `tests/phase2-auth.test.ts` confirms `SUSPENDED` invalidates active sessions and rejects login (`403`). |
| **Single-use, expiring, attempt-limited one-time tokens** | `src/server/services/auth.ts`, `src/server/services/webauthn.ts` | Email verify (24h), simulated phone OTP (6-digit, 10m, max 5 attempts), password reset (30m, revokes all sessions), WebAuthn challenge (5m, single-use). |
| **Magic-byte validation, Sharp EXIF/GPS stripping & SVG rejection** | `src/server/storage/files.ts`, `src/server/services/files.ts` | `tests/phase3-verification.test.ts` uploads EXIF-tagged JPEG, SVG, disguised SVG, PDF-as-CNIC, and oversized image; verifies EXIF removal and rejections. |
| **Centralized private file ACL returning 404 on unauthorized/superseded access** | `src/server/services/files.ts` (`authorizeFileRead`), `src/app/api/files/[id]/route.ts` | `tests/phase3-verification.test.ts` verifies owner/admin access, `404` for anonymous/other users, and `404` for users on superseded files (admin retains access). |
| **WebAuthn origin/RP/UV enforcement** | `src/server/services/webauthn.ts` | `tests/phase3-verification.test.ts` verifies `rpID`, `userVerification: 'required'`, single-use challenge, and wrong-origin rejection. |
| **Server-side verification submission & ownership enforcement** | `src/server/services/verification.ts` | `tests/phase3-verification.test.ts` confirms cross-user file IDs, missing passkeys, invalid CNIC/age, and duplicate active applications are rejected. |
| **Admin portal 404/403 isolation & server guards** | `src/app/(admin)/layout.tsx`, `src/server/services/admin.ts`, `src/app/api/admin/*/route.ts` | `tests/phase4-admin.test.ts` confirms anonymous/normal users are rejected; non-admin `/admin` page access returns `404` (`notFound()`). |
| **Transactional decision workflow & mandatory reasons** | `src/server/services/admin.ts`, `src/server/services/payload-client.ts`, `src/lib/validation/admin.ts` | `tests/phase4-admin.test.ts` verifies state transitions, rejection of empty reasons/messages, terminal immutability, and `VERIFIED` promotion. |
| **Self/admin suspension block, session revocation & safe reactivation** | `src/server/services/admin.ts` (`suspendUser`, `reactivateUser`) | `tests/phase4-admin.test.ts` verifies self/admin blocks, immediate session revocation, and exact status restoration (`VERIFIED` vs `PENDING`). |
| **Verified-only listing/category operations & state machine** | `src/server/services/categories.ts`, `src/server/services/listings.ts` | `tests/phase5-listings.test.ts` confirms unverified users are blocked, client-forged `seller`/`status` are ignored, and invalid transitions fail. |
| **Listing & revision file ownership and privacy** | `src/server/services/files.ts`, `src/server/services/listings.ts`, `src/server/services/revisions.ts` | `tests/phase5-listings.test.ts` confirms foreign file IDs are rejected, ownership evidence stays private (`404`), and revision photos stay private until `applyRevision()` promotes them. |
| **CSRF same-origin check & security headers** | `src/server/security/csrf.ts`, `next.config.ts` | Cross-origin `POST` rejected (`403`); `X-Content-Type-Options`, `Referrer-Policy`, `X-Frame-Options`, `Permissions-Policy` (`camera=(self)`), `CSP`. |
| **Default-deny Payload REST & disabled GraphQL** | `src/payload.config.ts`, `src/collections/access.ts`, `src/app/api/[...slug]/route.ts` | `GET /api/users`, `/api/listings`, `/api/sessions` -> `403`; `POST /api/users/login` -> `403`. |

## Honest Prototype Limitations
- **No Real Civil Identity Verification:** CNIC checks are regex format validation plus simulated pre-checks (`SimulatedIdentityCheckProvider`) and human admin review in Phase 4. Use mock/specimen documents only.
- **WebAuthn / Biometrics:** Browsers cannot read raw fingerprints. WebAuthn proves device-local user verification for a registered credential (`localhost` or `HTTPS` required), not civil identity; SecureMarket never receives fingerprints or facial biometrics.
- **Selfie Capture:** Uses browser `getUserMedia` (plus fallback image upload); **no facial recognition, liveness detection, or automated face matching** exists.
- **No Antivirus Scanning:** Uploaded files are validated by magic bytes, size limits, and Sharp image re-encoding; antivirus scanning is out of scope.
- **Email & SMS Simulation:** Email and phone OTP remain simulated via provider interfaces (`src/server/providers/*`) and `data/dev-outbox.json` (`/dev/outbox`).
- **Rate Limiter (ADR 006):** In-process memory store is single-instance only.
