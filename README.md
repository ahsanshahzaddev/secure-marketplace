# SecureMarket — Identity-Verified Peer-to-Peer Classifieds Prototype

SecureMarket is a security-focused peer-to-peer classifieds marketplace built as a university capstone prototype. Every listing published on the public storefront passes a **two-gate trust model**:

1. **Identity Gate:** Prospective sellers verify email, simulated phone OTP, and submit CNIC + selfie documents alongside optional WebAuthn passkeys for manual administrator review before listing or messaging privileges unlock.
2. **Moderation & Revision Gate:** Every product listing must include private ownership proof (`OWNERSHIP_INVOICE`, `OWNERSHIP_WARRANTY`, `OWNERSHIP_PHOTO`, or `OWNERSHIP_OTHER`) and be approved by an administrator. Post-approval edits to material fields (`title`, `description`, `category`, `photos`, `evidence`) stage into `listing-revisions` while the live public listing remains untouched until reviewed.

---

## Architecture Overview

```mermaid
flowchart TB
  Browser["Browser (Next.js SSR & Client UI)"] -->|"HttpOnly Cookie + CSRF Origin Check"| API["Next.js App Router Pages & /api/* Handlers"]
  API -->|"Zod Input Validation"| Services["Domain Service Layer (src/server/services/*)\nActor Guards • DTO Allowlists • Rate Limits"]
  Services -->|"Payload Local API (overrideAccess after guards)"| Payload["Payload CMS 3.93.0\n(defaultDeny REST/GraphQL disabled)"]
  Payload -->|"Drizzle ORM (@payloadcms/db-sqlite)"| SQLite[("SQLite Database\n(./data/securemarket.db)")]
  Services -->|"Magic Bytes + Sharp EXIF Strip"| Storage[("Private File Storage\n(./private-storage/, outside public/)")]
  Services -->|"Post-Commit Publish + Session Revalidation"| SSE["In-Process EventBus\n(GET /api/messages/stream SSE)"]
```

---

## Pinned Technology Stack

| Component | Version | Purpose |
|---|---|---|
| Node.js | `26.13.0` (`^22.23.4 \|\| >=24.22.1`) | Server runtime & N-API native module support |
| Package Manager | `pnpm 12.16.1` | Exact lockfile & `pnpm-workspace.yaml` overrides |
| Next.js / React | `16.4.6` / `19.3.1` | App Router SSR, React Server Components, Route Handlers |
| Payload CMS + SQLite | `3.93.0` (`@payloadcms/next`, `@payloadcms/db-sqlite`) | Unified Drizzle/SQLite schema, migrations, Local API |
| Authentication & Crypto | `@node-rs/argon2` `2.2.2`, `@simplewebauthn/server` `14.1.0` | Argon2id password hashing, CSPRNG sessions, Passkeys |
| Media Processing | `sharp` `0.35.5` | Raster verification, resize, EXIF/GPS metadata stripping |
| Validation & Styling | `zod` `4.6.7`, Tailwind CSS `4.3.5` | Shared client/server validation schemas & responsive UI |
| Testing & Audit | Vitest `5.1.0`, Playwright `1.65.0`, `@axe-core/playwright` `4.14.0` | Unit/security audit suites, real browser E2E & WCAG checks |

---

## Quickstart & Local Demo Setup

```bash
# 1. Install dependencies (native builds approved via pnpm-workspace.yaml)
pnpm install

# 2. Configure local environment & directories
cp .env.example .env
mkdir -p data private-storage
# Populate PAYLOAD_SECRET and SESSION_SECRET with distinct 32+ char random secrets,
# and set SEED_ADMIN_PASSWORD in .env.

# 3. Initialize schema & seed demo dataset (SPECIMEN data only)
pnpm migrate:fresh
pnpm seed
NODE_ENV=development pnpm seed -- --demo

# 4. Run development server
pnpm dev
```

For presenter instructions, demo accounts, and 7 live security demonstrations, see [docs/DEMO.md](docs/DEMO.md).

---

## Available Scripts

| Command | Description |
|---|---|
| `pnpm dev` | Starts Next.js development server (enables `/dev/outbox` and `/dev/ui`) |
| `pnpm build` | Builds production Next.js bundle |
| `pnpm start` | Runs built Next.js production server (`/dev/*` returns `404`) |
| `pnpm typecheck` | Runs strict TypeScript compiler check (`tsc --noEmit`) |
| `pnpm lint` | Runs ESLint across source and test files |
| `pnpm test` | Runs Vitest Phase 1–9 unit, integration, and security audit suites |
| `pnpm test:e2e` | Runs Playwright headless Chromium E2E + Axe accessibility checks |
| `pnpm migrate` / `pnpm migrate:fresh` | Runs SQLite migrations via Payload Drizzle adapter |
| `pnpm seed` | Seeds admin user + 6 starter categories (`-- --demo` adds specimen fixtures) |

---

## Environment Variables Summary

Validated fail-fast at startup in [`src/server/env.ts`](src/server/env.ts) (see [docs/ENVIRONMENT.md](docs/ENVIRONMENT.md) for full constraints):

| Variable | Description |
|---|---|
| `NODE_ENV` | `development \| test \| production` |
| `APP_URL` | Base origin for cookies/WebAuthn (HTTPS required in prod except `localhost` / `127.0.0.1`) |
| `DATABASE_URL` | SQLite/libsql connection string (e.g., `file:./data/securemarket.db`) |
| `PAYLOAD_SECRET` | 32+ char secret for Payload CMS internals (must differ from `SESSION_SECRET`) |
| `SESSION_SECRET` | 32+ char HMAC secret for hashing session and OTP/reset tokens |
| `ARGON2_MEMORY_COST`, `ARGON2_TIME_COST`, `ARGON2_PARALLELISM` | Enforced at or above OWASP Argon2id minimums (`19456` KiB, `2`, `1`) |
| `PRIVATE_STORAGE_DIR` | File storage directory guaranteed to resolve outside `public/` |
| `SEED_ADMIN_*` | Bootstrap admin credentials used only by `src/server/seed.ts` |

---

## Project Structure

- `src/app/` — App Router storefront `(public)/`, seller `(dashboard)/`, moderation `(admin)/`, `/auth/*`, `/api/*`, and dev-only `/dev/*`.
- `src/collections/` — Payload 3 collections (`Users`, `Sessions`, `OneTimeTokens`, `WebAuthnCredentials`, `VerificationApplications`, `StoredFiles`, `Categories`, `Listings`, `ListingRevisions`, `Conversations`, `Messages`, `Reports`) with default-deny access.
- `src/server/` — Business logic services (`services/`), Argon2/CSPRNG/CSRF/rate-limit utilities (`security/`), EXIF-stripping private storage (`storage/`), SSE bus (`realtime/`), and simulated email/SMS/KYC providers (`providers/`).
- `src/lib/validation/` — Shared Zod validation schemas (`strict` allowlists preventing mass assignment).
- `src/components/` — Accessible custom UI kit (`ui/`), marketplace views, seller workflows, real-time messaging client, and admin moderation tools.
- `tests/` — Phase 1–9 Vitest integration/security suites + Playwright/Axe E2E suite (`tests/e2e/`).
- `docs/` — Architecture, DB schema, ADRs, Setup, Demo Runbook, Security Audit & Threat Model.

---

## Security & Explicit Prototype Limitations

Full technical details and route inventories live in [docs/SECURITY.md](docs/SECURITY.md):
- **Key protections:** Argon2id password hashing, CSPRNG `HttpOnly; SameSite=Lax; Secure` DB sessions, immediate session/SSE invalidation on suspension/revocation/expiry, default-deny Payload REST (`403`) & disabled GraphQL, same-origin CSRF enforcement (`0` Server Actions), EXIF-stripped private file storage served with `404` anti-probing and `private, no-store` / `nosniff`, strict Zod mass-assignment prevention, and rate limits across auth/uploads/listings/chat/moderation.
- **Explicit prototype limitations:** Email and SMS OTP use a local development outbox simulation (`DevOutbox`); CNIC identity review relies on format validation and visual admin review (no live NADRA or biometric facial AI); rate limiting and SSE broadcast operate in-memory for a single Node.js instance; CSP uses `script-src 'self' 'unsafe-inline'` for Next.js hydration compatibility.

---

## Troubleshooting

- **Native N-API binaries (`@node-rs/argon2`, `sharp`, `@libsql/client`):** On Windows, run inside **WSL2** on the Linux filesystem (not `/mnt/c/`), and keep `serverExternalPackages` intact in `next.config.ts`. See [docs/SETUP.md](docs/SETUP.md).
- **WebAuthn passkeys:** Browsers require a secure context (`http://localhost:3000` or HTTPS). Visiting via raw LAN HTTP IP will block `navigator.credentials.create()`.
- **Playwright Chromium in offline environments:** `playwright.config.ts` supports `PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH` and auto-detects locally cached `~/.cache/ms-playwright/chromium*` builds if Playwright's default browser revision differs.
