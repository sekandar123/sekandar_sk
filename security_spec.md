# MYRA AI Long-Term Memory Security Specification

## 1. Data Invariants
- Every memory document lives strictly under `/users/{userId}/memories/{memoryId}`.
- Only an authenticated, email-verified user whose `request.auth.uid == userId` may read, list, create, update, or delete memories in their own namespace.
- `id` in the payload must match `{memoryId}` and conform to `^[a-zA-Z0-9_\-]+$` (4..64 chars).
- `ownerUid` must equal `request.auth.uid` on creation and remain immutable on update.
- `createdAt` must equal `request.time` on creation and remain immutable on update; `updatedAt` must equal `request.time` on both creation and update.
- No extra shadow/ghost fields allowed (`keys().hasAll(...) && keys().hasOnly(...)` on create; strict `affectedKeys().hasOnly(...)` on update).
- Every string has explicit `.size()` bounds; `tags` list has `size() <= 8`.

## 2. Adversarial Test Vectors
1. Unauthenticated `get`/`list`/`create`/`update`/`delete` -> `PERMISSION_DENIED`.
2. Signed-in user A reading/listing/writing `/users/userB/memories/*` -> `PERMISSION_DENIED`.
3. Signed-in user with `email_verified == false` writing -> `PERMISSION_DENIED`.
4. Path variable poisoning (`memoryId` > 128 chars or containing spaces/symbols) -> `PERMISSION_DENIED`.
5. Shadow field injection (`isAdmin: true`, `sharedWith: ['*']`) -> `PERMISSION_DENIED`.
6. Owner UID spoofing (`ownerUid: 'otherUid'`) -> `PERMISSION_DENIED`.
7. Client timestamp forgery (`createdAt` or `updatedAt` != `request.time`) -> `PERMISSION_DENIED`.
8. Immutable field tampering (`ownerUid`, `id`, `source`, or `createdAt` modified on update) -> `PERMISSION_DENIED`.
9. Unbounded value poisoning (`value` > 600 chars) -> `PERMISSION_DENIED`.
10. Unbounded array injection (`tags.size() > 8`) -> `PERMISSION_DENIED`.
11. Invalid category enum (`category: 'passwords'`) -> `PERMISSION_DENIED`.
12. `id` mismatch (`payload.id != memoryId`) -> `PERMISSION_DENIED`.

## 3. Private Owner & Device Authorization Invariants
- Only the verified MYRA Owner (`request.auth.token.email_verified == true && request.auth.token.email == 'sekandarsk316@gmail.com'`) may access private memories, five independent AI brains, device registry, or device notifications.
- Any other signed-in user (even email-verified) receives `PERMISSION_DENIED` on every `/users/{userId}/*` document.
- Every device registration document lives at `/users/{userId}/devices/{deviceId}` and enforces `id == deviceId`, `ownerUid == userId == request.auth.uid`, valid status enum (`pending`, `approved`, `revoked`), valid `appMode` (`desktop`, `web`), and strict field size/key checks.
- Device notifications live at `/users/{userId}/device_notifications/{notifId}` with immutable `deviceId`, `deviceName`, `message`, and `createdAt`; only `read` may be updated by the verified Owner.
- Server-side Express routes (`/api/brains/*`, `/api/agents/chat`, `/api/chat`, `/api/tts`, `/api/studio/*`, `/api/whatsapp/*`, `/api/phone/*`, `/api/browser/*`, `/api/laptop-relay/action`) independently verify the Firebase ID token cryptographically (RS256 against Google public x509 certs) AND verify the device's approved status and per-device proof secret before executing.
- Ordinary users or unverified email accounts can never self-approve devices, spoof `X-Owner-Uid`, or invoke Owner management endpoints.

## 4. Device Authorization Adversarial Test Vectors
1. Non-owner verified user reading `/users/{ownerUid}/devices/*` -> `PERMISSION_DENIED`.
2. Owner with `email_verified == false` reading/writing memories or devices -> `PERMISSION_DENIED`.
3. Device update attempting to change immutable `id`, `ownerUid`, or `requestedAt` -> `PERMISSION_DENIED`.
4. Device payload injecting shadow field (`isAdmin: true`, `secretToken: 'x'`) -> `PERMISSION_DENIED`.
5. Backend request with spoofed `X-Owner-Uid` and no valid Bearer token -> `HTTP 401`.
6. Backend request from `pending` or `revoked` device -> `HTTP 403`.
7. Non-owner calling `POST /api/devices/:id/approve` -> `HTTP 403`.
8. Approved device ID sent with wrong/missing `X-Myra-Device-Secret` -> `HTTP 403`.

