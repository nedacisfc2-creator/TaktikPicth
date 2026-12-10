/**
 * Security test specification verifying all Dirty Dozen payloads against firestore.rules.
 * Intended for Firebase Emulator Suite verification.
 */
export const DIRTY_DOZEN_CASES = [
  { name: 'Unauthenticated read on /users/u1', expected: 'PERMISSION_DENIED' },
  { name: 'Unverified email creating /matches/m1', expected: 'PERMISSION_DENIED' },
  { name: 'Owner spoofing in /matches/m1', expected: 'PERMISSION_DENIED' },
  { name: 'Shadow field isAdmin on create', expected: 'PERMISSION_DENIED' },
  { name: 'Immutable ownerId mutation on update', expected: 'PERMISSION_DENIED' },
  { name: 'Invalid document ID with slash', expected: 'PERMISSION_DENIED' },
  { name: 'Oversized summary exceeding 4000 chars', expected: 'PERMISSION_DENIED' },
  { name: 'Oversized playerStats array exceeding 26 items', expected: 'PERMISSION_DENIED' },
  { name: 'Forged client createdAt timestamp', expected: 'PERMISSION_DENIED' },
  { name: 'Unscoped list query on /matches', expected: 'PERMISSION_DENIED' },
  { name: 'Non-owner get on private match', expected: 'PERMISSION_DENIED' },
  { name: 'Non-owner delete on match', expected: 'PERMISSION_DENIED' },
];
