# Security Specification & Threat Model

## 1. Data Invariants
1. **Coach Profile Ownership**: A `users/{userId}` document may only be read, created, or updated by the verified authenticated user whose `request.auth.uid == userId`.
2. **Match Analysis Ownership**: A `matches/{matchId}` document must always have `ownerId == request.auth.uid` on creation, and `ownerId` and `createdAt` are immutable forever.
3. **Controlled Public Sharing**: Only `get` (single document fetch by ID) is permitted on `matches/{matchId}` when `isPublic == true`. Collection `list` queries are strictly locked to `resource.data.ownerId == request.auth.uid`.
4. **Temporal & Schema Integrity**: Every create and update enforces `request.time` for `createdAt` / `updatedAt`, strict key allowlists (`hasAll` + `hasOnly` on create, `affectedKeys().hasOnly(...)` on update), bounded array lengths, and bounded string lengths.

## 2. The "Dirty Dozen" Attack Payloads
1. Unauthenticated read/write to `/users/uid1`.
2. Unverified email (`email_verified: false`) attempting to create `/matches/m1`.
3. Identity spoofing: user A creating `/matches/m1` with `ownerId: "userB"`.
4. Shadow field injection on create (`isAdmin: true` or `extra: "hack"`).
5. Shadow field injection on update (`affectedKeys` containing `ownerId` or `createdAt`).
6. Oversized document ID (`150` chars or invalid characters like `../`).
7. Oversized `summary` string (`> 4000` chars) or `title` (`> 140` chars).
8. Unbounded array injection (`playerStats` with 50 items or `homeStrengths` with 20 items).
9. Forged client timestamps (`createdAt` != `request.time`).
10. Unauthorized `list` query on `/matches` without `where('ownerId', '==', uid)`.
11. Non-owner reading a private match (`isPublic == false`).
12. Non-owner updating or deleting another coach's match.
