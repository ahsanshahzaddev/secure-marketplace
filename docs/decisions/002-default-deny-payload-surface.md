# ADR 002: Default-Deny Payload Surface (REST & GraphQL)

- **Date:** 2026-11-12
- **Status:** Accepted

## Context
Payload CMS 3.x auto-generates REST and GraphQL endpoints for every collection, and its Local API defaults to `overrideAccess: true`. Left open, REST/GraphQL endpoints would expose internal fields (`sessions`, `one-time-tokens`, `verification-applications`, `stored-files`) or allow unintended queries.

## Decision
1. **Disable GraphQL completely** in `src/payload.config.ts` (`graphQL: { disable: true, disableIntrospectionInProduction: true, disablePlaygroundInProduction: true }`) and do not mount any GraphQL route handler.
2. **Apply `defaultDenyCollectionAccess` / `defaultDenyAuthAccess`** (`() => false` on `create`, `read`, `update`, `delete`, `admin`, `unlock`) to every collection in `src/collections/`.
3. **Mount Payload's REST catch-all** at `src/app/api/[...slug]/route.ts` so standard Payload paths (`/api/users`, `/api/listings`, `/api/sessions`, etc.) actively enforce and return `403 Forbidden` rather than relying on obscurity, while Next.js static API routes (`/api/health`, `/api/auth/...`, etc.) take precedence for our service-backed endpoints.
4. **Centralize all data access in `src/server/services/*`**: only `src/server/services/payload-client.ts` obtains a Payload instance. Every service function takes an explicit `Actor`, validates inputs with Zod, checks authorization (`assertAuthenticated`, `assertVerified`, `assertAdmin`, `assertOwner`), and maps records to explicit DTOs.

## Verification
- Verified in `tests/phase1-foundation.test.ts`: unauthenticated `GET /api/users`, `/api/sessions`, `/api/listings`, `/api/categories`, `/api/stored-files` all return HTTP `403`, and `POST /api/users/login` fails (`403`/`404`) with local strategy disabled.

## Consequences
- **Positive:** Eliminates mass-assignment, over-posting, and accidental data exposure via auto-generated CRUD APIs.
- **Negative:** Every client interaction requires an explicit Next.js route handler or Server Action backed by a service function.
