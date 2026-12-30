# Security Specification — SyncFlow Studio

## Data Invariants
1. Every document under `/users/{userId}` and `/workspaces/{userId}/**` belongs strictly to `userId` (`ownerId == request.auth.uid == userId`).
2. OAuth access tokens and refresh tokens are NEVER stored in Firestore; only non-sensitive connection metadata lives in `/workspaces/{userId}/accounts/{accountId}`.
3. Document IDs must match `^[a-zA-Z0-9_\\-]+$` and stay `<= 128` characters.
4. All strings enforce explicit `.size()` upper bounds; no shadow fields are allowed on create or update.
5. Published jobs (`status == 'published'`) are terminal and cannot be modified by clients.
6. All writes require verified auth (`request.auth.token.email_verified == true`) and server timestamps (`request.time`).
7. All `allow list` queries strictly evaluate `resource.data.ownerId == request.auth.uid` and `userId == request.auth.uid`.

## Dirty Dozen Adversarial Payloads
1. Unauthenticated read of `/users/alice`. -> DENIED
2. Authenticated user Bob reading `/users/alice`. -> DENIED
3. Authenticated user Bob creating `/workspaces/alice/videos/vid1` with `ownerId: 'alice'`. -> DENIED
4. Creating a video with extra ghost field `isAdmin: true`. -> DENIED
5. Poisoning document ID with 200-char string containing spaces/slashes. -> DENIED
6. Spoofing `ownerId` during update from `alice` to `bob`. -> DENIED
7. Modifying a `PublishJob` after `status == 'published'` (terminal state lock). -> DENIED
8. Setting `updatedAt` to a client-forged past timestamp instead of `request.time`. -> DENIED
9. Sending a 5000-character string into `title` (`maxLength: 160`). -> DENIED
10. Passing an invalid enum value `platform: 'myspace'` on `SocialAccount`. -> DENIED
11. Unscoped `list` query on `/workspaces/alice/queue` by user Bob. -> DENIED
12. Unverified email user writing to `/users/alice`. -> DENIED
