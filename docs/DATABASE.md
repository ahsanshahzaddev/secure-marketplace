# SecureMarket Database Schema (`docs/DATABASE.md`)

All tables are managed by Payload CMS 3.x with `@payloadcms/db-sqlite` (Drizzle ORM underneath) using explicit migrations in `src/migrations/` (`push: false`). All collections include Payload's `createdAt` and `updatedAt` timestamps and default-deny REST/GraphQL access rules. Phase 7 added `showCity` (`checkbox`, default `false`) on `users` via migration `20261111_234751_add_user_show_city` so public profile city display is strictly opt-in.

## Entity-Relationship Overview

```mermaid
erDiagram
    users ||--o{ sessions : "has"
    users ||--o{ one_time_tokens : "has"
    users ||--o{ webauthn_credentials : "registers"
    users ||--o{ stored_files : "owns"
    users ||--o{ verification_applications : "submits"
    users ||--o{ listings : "sells"
    users ||--o{ categories : "creates"
    users ||--o{ conversations : "participates"
    users ||--o{ messages : "sends"
    users ||--o{ reports : "files"
    verification_applications ||--o{ stored_files : "attaches"
    categories ||--o{ listings : "categorizes"
    categories ||--o{ listing_revisions : "categorizes"
    listings ||--o{ listing_revisions : "revises"
    listings ||--o{ stored_files : "attaches"
    listing_revisions ||--o{ stored_files : "stages"
    listings ||--o{ conversations : "discusses"
    conversations ||--o{ messages : "contains"
```

## Collections Reference

### 1. `users`
- **Auth:** `disableLocalStrategy: true`, custom `opaque-session` strategy.
- **Fields:** `id` (PK), `fullName` (text, req), `displayName` (text, req), `email` (email, req, unique, indexed, lowercased), `phone` (text, req, unique, indexed, E.164), `passwordHash` (text, req, `hidden: true`, `read: false`), `role` (`USER | ADMIN`, default `USER`, indexed), `accountStatus` (`PENDING | UNDER_REVIEW | MORE_INFO_REQUIRED | VERIFIED | REJECTED | SUSPENDED`, default `PENDING`, indexed), `emailVerifiedAt` (date), `phoneVerifiedAt` (date), `verifiedAt` (date), `suspensionReason` (textarea), `avatar` (rel -> `stored-files`), `bio` (textarea), `city` (text, indexed), `showCity` (checkbox, default `false`), `failedLoginCount` (number, default `0`), `lockedUntil` (date).
- **Compound Indexes:** `(role, accountStatus)`, `(accountStatus, createdAt)`.

### 2. `sessions`
- **Fields:** `user` (rel -> `users`, req, indexed), `tokenHash` (text, req, unique, indexed, `hidden: true`), `expiresAt` (date, req, indexed), `revokedAt` (date, indexed), `ip` (text), `userAgent` (text).
- **Compound Indexes:** `(user, revokedAt)`, `(expiresAt, revokedAt)`.

### 3. `one-time-tokens`
- **Fields:** `user` (rel -> `users`, req, indexed), `type` (`EMAIL_VERIFY | PASSWORD_RESET | PHONE_OTP | WEBAUTHN_CHALLENGE`, req, indexed), `tokenHash` (text, req, indexed, `hidden: true`), `expiresAt` (date, req, indexed), `attempts` (number, default `0`), `usedAt` (date), `metadata` (json).
- **Compound Indexes:** `(user, type)`, `(expiresAt, usedAt)`.

### 4. `webauthn-credentials`
- **Fields:** `user` (rel -> `users`, req, indexed), `credentialId` (text, req, unique, indexed), `publicKey` (text, req), `counter` (number, default `0`), `transports` (json), `deviceLabel` (text).

### 5. `stored-files`
- **Fields:** `owner` (rel -> `users`, req, indexed), `kind` (`CNIC_FRONT | CNIC_BACK | SELFIE | AVATAR | LISTING_PHOTO | OWNERSHIP_INVOICE | OWNERSHIP_WARRANTY | OWNERSHIP_PHOTO | OWNERSHIP_OTHER`, req, indexed), `storageKey` (text, req, unique, indexed), `originalNameSanitized` (text, req), `mimeType` (text, req), `sizeBytes` (number, req, min `1`), `application` (rel -> `verification-applications`, indexed), `listing` (rel -> `listings`, indexed), `revision` (rel -> `listing-revisions`, indexed), `sortOrder` (number, default `0`), `supersededAt` (date, indexed).
- **Compound Indexes:** `(owner, kind)`, `(application, kind)`, `(listing, kind)`, `(revision, kind)`.

### 6. `verification-applications`
- **Fields:** `user` (rel -> `users`, req, indexed), `status` (`SUBMITTED | UNDER_REVIEW | MORE_INFO_REQUIRED | APPROVED | REJECTED`, default `SUBMITTED`, indexed), `cnicNumber` (text, req, indexed), `dateOfBirth` (date, req), `address` (textarea, req), `city` (text), `preCheckResult` (json), `infoRequestMessage` (textarea), `submittedAt` (date, req, indexed), `attemptNumber` (number, default `1`, min `1`), `decisions[]` (`decision` in `UNDER_REVIEW | APPROVED | REJECTED | MORE_INFO_REQUIRED`, `reason`, `decidedBy` -> `users`, `decidedAt`).
- **Compound Indexes:** `(status, submittedAt)`, `(user, attemptNumber)`.
- *Migration note (Phase 3–4):* `20261111_223621_add_application_city` added `city` to `verification_applications`; Phase 4 added `'UNDER_REVIEW'` to `decisions[].decision` (no SQLite DDL change required since Payload stores `select` columns as `text`).

### 7. `categories`
- **Fields:** `name` (text, req), `normalizedName` (text, req, unique, indexed), `slug` (text, req, unique, indexed), `isActive` (checkbox, default `true`, indexed), `createdBy` (rel -> `users`).
- **Compound Indexes:** `(isActive, name)`.

### 8. `listings`
- **Fields:** `seller` (rel -> `users`, req, indexed), `title` (text, req, indexed), `description` (textarea, optional in DB for incomplete `DRAFT`s), `price` (number, min `1` when set, indexed), `condition` (`NEW | LIKE_NEW | GOOD | FAIR | FOR_PARTS`, indexed), `category` (rel -> `categories`, indexed), `serialNumber` (text), `ownershipNotes` (textarea), `status` (`DRAFT | PENDING | UNDER_REVIEW | APPROVED | REJECTED | REMOVED`, default `DRAFT`, indexed), `availability` (`ACTIVE | SOLD`, default `ACTIVE`, indexed), `rejectionReason` (textarea), `infoRequestMessage` (textarea), `decisions[]` (`decision` in `UNDER_REVIEW | APPROVED | REJECTED | MORE_INFO_REQUIRED | REMOVED | RESTORED`, `reason`, `decidedBy` -> `users`, `decidedAt`), `approvedAt` (date, indexed), `submittedAt` (date, indexed).
- **Compound Indexes:** `(status, availability, createdAt)`, `(category, status)`, `(seller, status)`.

### 9. `listing-revisions`
- **Fields:** `listing` (rel -> `listings`, req, indexed), `title` (text, req), `description` (textarea, req), `category` (rel -> `categories`, req), `serialNumber` (text), `ownershipNotes` (textarea), `proposedPhotoIds` (json array of `stored-files` IDs in cover-first order), `proposedEvidenceIds` (json array of `stored-files` IDs), `status` (`PENDING | UNDER_REVIEW | APPROVED | REJECTED | WITHDRAWN`, default `PENDING`, indexed), `reason` (textarea), `decisions[]` (`decision` in `UNDER_REVIEW | APPROVED | REJECTED | MORE_INFO_REQUIRED`, `reason`, `decidedBy` -> `users`, `decidedAt`).
- **Compound Indexes:** `(listing, status)`.
- *Migration note (Phase 5–6):* `20261111_225749_listings_drafts_and_revision_files` made `listings.description`, `price`, `condition`, and `category` nullable so incomplete `DRAFT`s can be saved before submission, and added `proposed_photo_ids` / `proposed_evidence_ids` to `listing_revisions`. Phase 6 added select enum options (`UNDER_REVIEW`, `RESTORED` on `listings.decisions[]`; `UNDER_REVIEW`, `MORE_INFO_REQUIRED` on `listing_revisions.decisions[]`), requiring no SQLite DDL change.

### 10. `conversations`
- **Fields:** `listing` (rel -> `listings`, req, indexed), `buyer` (rel -> `users`, req, indexed), `seller` (rel -> `users`, req, indexed), `lastMessageAt` (date, indexed).
- **Compound Indexes:** `UNIQUE(listing, buyer)`, `(buyer, lastMessageAt)`, `(seller, lastMessageAt)`.

### 11. `messages`
- **Fields:** `conversation` (rel -> `conversations`, req, indexed), `sender` (rel -> `users`, req, indexed), `body` (textarea, req), `readAt` (date, indexed).
- **Compound Indexes:** `(conversation, createdAt)`.
- *Design note (Phase 8):* `readAt` records when the non-sender participant explicitly opened/marked the conversation read via `POST /api/messages/conversations/[id]/read`. Querying unread counts counts messages where `sender != viewer` and `readAt` is null, keeping buyer & seller unread state independent and enabling `"Read"` status indicators for senders.

### 12. `reports`
- **Fields:** `reporter` (rel -> `users`, req, indexed), `targetType` (`LISTING | USER | CONVERSATION`, req, indexed), `targetListing` (rel -> `listings`, indexed), `targetUser` (rel -> `users`, indexed), `targetConversation` (rel -> `conversations`, indexed), `reason` (`SCAM_OR_FRAUD | COUNTERFEIT_OR_STOLEN | PROHIBITED_ITEM | HARASSMENT_OR_ABUSE | MISLEADING_INFO | OTHER`, req), `details` (textarea, req), `status` (`OPEN | REVIEWING | RESOLVED | DISMISSED`, default `OPEN`, indexed), `resolutionNote` (textarea), `resolvedBy` (rel -> `users`), `resolvedAt` (date), `activeUniqueKey` (text, unique, indexed, `hidden: true`).
- **Compound Indexes:** `(status, createdAt)`, `(targetType, status)`, `(reporter, status)`, `(targetListing, status)`, `(targetUser, status)`, `(targetConversation, status)`.
- *Migration note (Phase 8):* `20261112_001424_add_report_indexes_and_dedupe_key` added the query indexes and nullable `activeUniqueKey` (`"${reporterId}:${targetType}:${targetId}"` while `OPEN` or `REVIEWING`, cleared to `null` upon `RESOLVED`/`DISMISSED`) to prevent concurrent duplicate active reports per `(reporter, target)`.
