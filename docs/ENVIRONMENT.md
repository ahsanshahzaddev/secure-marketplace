# Environment Variables (`docs/ENVIRONMENT.md`)

All runtime environment variables are validated fail-fast by [`src/server/env.ts`](../src/server/env.ts) using Zod. Never commit `.env` to version control; copy `.env.example` to `.env` for local runs.

| Variable | Required | Default | Constraints / Notes |
|---|---|---|---|
| `NODE_ENV` | No | `development` | `development \| test \| production` |
| `APP_URL` | No | `http://localhost:3000` | Valid URL used for server base URL and WebAuthn origin checks; must use `https://` in `production` (except `localhost` / `127.0.0.1`) |
| `DATABASE_URL` | Yes | — | Must start with `file:` or `libsql:` (e.g., `file:./data/securemarket.db`) |
| `PAYLOAD_SECRET` | Yes | — | Minimum 32 characters (`openssl rand -hex 32`); must be high-entropy non-placeholder in `production` and distinct from `SESSION_SECRET` |
| `SESSION_SECRET` | Yes | — | Minimum 32 characters (`openssl rand -hex 32`), distinct from `PAYLOAD_SECRET` |
| `ARGON2_MEMORY_COST` | No | `19456` | Integer >= `19456` KiB (OWASP minimum 19 MiB) |
| `ARGON2_TIME_COST` | No | `2` | Integer >= `2` iterations (OWASP minimum) |
| `ARGON2_PARALLELISM` | No | `1` | Integer >= `1` |
| `PRIVATE_STORAGE_DIR` | No | `./private-storage` | Non-empty path; validated to resolve strictly outside `public/` |
| `SEED_ADMIN_EMAIL` | Seed only | — | Valid email for the seeded admin account |
| `SEED_ADMIN_PASSWORD` | Seed only | — | Strong password (>=12 chars, upper, lower, digit, symbol, not matching email local part) |
| `SEED_ADMIN_FULL_NAME` | Seed only | `SecureMarket Admin` | Display/full name for seeded admin |
| `SEED_ADMIN_PHONE` | Seed only | `+923000000000` | Valid E.164 phone number |
