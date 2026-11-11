# ADR 001: Argon2id Password Hashing and Payload Admin Panel Coexistence

- **Date:** 2026-11-12
- **Status:** Accepted

## Context
SecureMarket requires **Argon2id** (with OWASP-compliant parameters) for all stored user passwords. Payload CMS 3.x's built-in `auth` local strategy uses PBKDF2-SHA256 (`salt` and `hash` columns managed internally by Payload's `generatePasswordHash`) and does not expose a supported password-hashing override for its local login flow.

## Decision
1. **Disable Payload's local auth strategy** on `users` (`auth: { disableLocalStrategy: true, strategies: [opaqueSessionStrategy] }`).
2. Store an explicit `passwordHash` field (`hidden: true`, `access: { read: () => false, create: () => false, update: () => false }`) hashed exclusively via `@node-rs/argon2` (`Algorithm.Argon2id`, OWASP floor `m=19456, t=2, p=1` configurable via env).
3. Authenticate users and admins in Phase 2 through our custom auth service, issuing CSPRNG opaque session tokens stored as hashes in `sessions` and delivered via `HttpOnly; SameSite=Lax; Secure` cookies. The custom Payload `AuthStrategy` resolves the session cookie so `req.user` and `overrideAccess: false` work cleanly when needed.
4. **Do not expose Payload's built-in `/admin` panel.** When `disableLocalStrategy: true` is configured on `users`, Payload's built-in `/admin/login` has no local login form. Creating a separate PBKDF2 admin collection would violate the Argon2id-only rule, and the product already defines a custom Admin Portal at `/admin`. Payload serves purely as the embedded backend/data engine and migration layer.

## Verification
- Verified in `node_modules/payload/dist/auth/getAuthFields.js` that `disableLocalStrategy: true` omits `salt`/`hash` fields and causes `login`, `forgotPassword`, `resetPassword`, `unlock`, and `registerFirstUser` operations to reject with `Forbidden`.
- Verified `@node-rs/argon2` installs cleanly, produces `$argon2id$v=19$m=19456,t=2,p=1$...` hashes, and executes inside Next.js (`serverExternalPackages`) and Vitest.

## Consequences
- **Positive:** 100% Argon2id compliance, full control over session revocation, lockout, and WebAuthn/OTP flows, and zero route collision on `/admin`.
- **Negative:** No built-in Payload CMS visual admin UI; all moderation and CRUD workflows are built intentionally in `src/app/(admin)/admin`.
