# Setup & Operations Guide (`docs/SETUP.md`)

## Prerequisites
- **Node.js:** `^22.23.4` or `>=24.22.1` (tested on `v26.13.0`)
- **pnpm:** `12.x` (tested on `12.16.1`)

## 1. Install Dependencies
```bash
pnpm install
```
`pnpm-workspace.yaml` explicitly approves build scripts for `esbuild`, `sharp`, `@node-rs/argon2`, and `@libsql/client`.

## 2. Configure Environment
```bash
cp .env.example .env
mkdir -p data private-storage
```
Populate `PAYLOAD_SECRET` and `SESSION_SECRET` with distinct 32+ character secrets (`openssl rand -hex 32`), and set `SEED_ADMIN_PASSWORD` to a strong password before seeding.

## 3. Run Migrations & Seed
```bash
pnpm migrate
pnpm seed
```
To reset the database cleanly from migrations:
```bash
pnpm migrate:fresh
pnpm seed
```

## 4. Run & Verify
```bash
pnpm dev         # Starts Next.js dev server (includes /dev/ui in development)
pnpm typecheck   # TypeScript strict check
pnpm lint        # ESLint
pnpm test        # Vitest suite
pnpm build       # Production build check
```

## Windows / WSL Notes for Native Modules
This project uses native/N-API packages (`@node-rs/argon2`, `@libsql/client`, `sharp`, `esbuild`):
- **WSL2 (recommended on Windows):** Run all commands inside the Linux filesystem (`/home/<user>/...`, not `/mnt/c/...`) for fast SQLite file I/O and reliable N-API binary resolution. Ensure `build-essential` and `python3` are available if any fallback compilation occurs.
- **Native Windows:** `@node-rs/argon2` and `@libsql/client` distribute prebuilt Windows x64 N-API `.node` binaries. If `pnpm` blocks postinstall scripts or a fallback build is triggered, install Visual Studio C++ Build Tools and run `pnpm approve-builds`. Always keep `serverExternalPackages: ['@node-rs/argon2', '@libsql/client', 'sharp']` in `next.config.ts` so Next.js does not bundle `.node` binaries.
