# Security Specification — AI Smart Data Cleaner

## Data Invariants
1. User profiles (`/users/{userId}`) are readable and writable only by the owning user or an administrator; users cannot self-escalate `role` or `status`.
2. Datasets (`/datasets/{datasetId}`) are strictly owned by `ownerId == request.auth.uid` (or readable by an administrator).
3. Dataset row chunks (`/datasets/{datasetId}/chunks/{chunkId}`) enforce the Master Gate by verifying parent dataset ownership via `get(/databases/$(database)/documents/datasets/$(datasetId)).data.ownerId == request.auth.uid`, and `original` chunks cannot be overwritten after creation.
4. Cleaning history (`/cleaningHistory/{historyId}`), AI suggestions (`/aiSuggestions/{suggestionId}`), and quality reports (`/reports/{reportId}`) must reference an existing parent dataset owned by `request.auth.uid`.
5. Audit logs (`/auditLogs/{logId}`) are append-only for authenticated users (scoped to their own `userId`) and readable only by administrators or the owning user.
6. All server-provided timestamps (`createdAt`, `updatedAt`, `grantedAt`) must equal `request.time`.

## Adversarial Test Payloads ("Dirty Dozen")
1. Unauthenticated read on `/datasets/ds_1` -> PERMISSION_DENIED.
2. Unverified email user creating `/users/uid_1` -> PERMISSION_DENIED.
3. Self-escalation: standard user creating `/users/uid_1` with `role: "admin"` -> PERMISSION_DENIED.
4. Shadow update: user updating `/users/uid_1` with `affectedKeys` including `role` -> PERMISSION_DENIED.
5. Cross-tenant read: user A reading `/datasets/ds_b` owned by user B -> PERMISSION_DENIED.
6. Cross-tenant list: user A querying `/datasets` without `ownerId == request.auth.uid` -> PERMISSION_DENIED.
7. ID poisoning: creating `/datasets/<2000-char-id>` -> PERMISSION_DENIED.
8. Orphaned chunk write: creating `/datasets/nonexistent/chunks/c1` -> PERMISSION_DENIED.
9. Original data tampering: updating a `kind: "original"` chunk in `/datasets/ds_1/chunks/c1` -> PERMISSION_DENIED.
10. Timestamp spoofing: creating `/cleaningHistory/h1` with backdated `createdAt` != `request.time` -> PERMISSION_DENIED.
11. Audit log tampering: non-admin updating or deleting `/auditLogs/l1` -> PERMISSION_DENIED.
12. Unbounded array injection: creating `/datasets/ds_1` with >100 columns -> PERMISSION_DENIED.
