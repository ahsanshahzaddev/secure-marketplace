# ADR 005: Listing Revisions for Post-Approval Material Edits

- **Date:** 2026-11-12
- **Status:** Accepted (Implemented in Phases 5–6)

## Context
When a seller edits an already-`APPROVED` listing (title, description, category, serial number, ownership notes, or photos/evidence), allowing unreviewed edits to go live directly would bypass Gate 2 moderation. Conversely, taking the approved listing offline immediately degrades marketplace continuity.

## Decision
Keep the live `APPROVED` listing record unchanged and visible on the public storefront while material edits create/update a `listing-revisions` record (`PENDING` / `UNDER_REVIEW`) with any new `stored-files` attached via `revision`. When an admin approves the revision in Phase 6, the service copies the approved fields onto the live `listings` row, promotes revision files to `listing`, marks superseded files with `supersededAt`, and records the decision in `decisions[]`.
