# ADR 004: Private File Storage and Authorized Streaming

- **Date:** 2026-11-12
- **Status:** Accepted (Implemented in Phase 3)

## Context
Payload's built-in `upload: true` collections serve files from predictable URLs by default. Identity documents (CNIC front/back, selfie) and ownership proofs (invoices, warranties) must never be publicly accessible or guessable.

## Decision
1. `stored-files` is a standard metadata collection (NOT a Payload `upload` collection).
2. Uploaded bytes are written to `PRIVATE_STORAGE_DIR` (`./private-storage`), verified to resolve outside `public/` (`src/server/storage/paths.ts`), under CSPRNG `storageKey` filenames.
3. File metadata records link to `owner` and optionally `application`, `listing`, or `revision`.
4. Phase 3 adds `GET /api/files/[id]` which authenticates the `Actor`, verifies per-kind authorization (e.g., KYC documents only for owner or admin; approved listing photos for public; pending listing photos/ownership proofs only for owner or admin), validates magic bytes on upload, and streams with `X-Content-Type-Options: nosniff` and `Cache-Control: private, no-store`.
