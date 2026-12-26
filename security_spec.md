# CREO AI OS Firestore Security Spec

## 1. Data Invariants
1. Every document lives strictly under `/users/{uid}` or a subcollection of `/users/{uid}`.
2. A user can only read, create, update, or delete documents under their own `{uid}` path (`request.auth.uid == uid`).
3. Every write operation requires a verified Google email (`request.auth.token.email_verified == true`).
4. Subcollection documents cannot be created unless the parent `/users/{uid}` profile exists (`exists(...)`).
5. Every `ownerUid` field must equal `request.auth.uid` on create and remain immutable on update.
6. Every document `id`, `uid`, and `createdAt` timestamp is immutable after creation.
7. Every `createdAt` (on create) and `updatedAt` (on create/update) must equal `request.time`.
8. Document IDs must match `^[a-zA-Z0-9_\-]+$` and be at most 128 characters.
9. Shadow fields (unexpected keys) are rejected on create via `keys().hasOnly(...)` and on update via `affectedKeys().hasOnly(...)`.
10. Terminal approval states (`rejected`, `executed`) cannot be mutated after reaching that state.
11. Built-in agents cannot be deleted via client rules (`existing().isBuiltIn == false`).
12. Usage events and messages enforce bounded string lengths and numeric ranges to prevent resource poisoning.

## 2. Dirty Dozen Payloads (Must Return PERMISSION_DENIED)
1. **Cross-user profile read**: User B attempts `get /users/userA`.
2. **Unverified email write**: User with `email_verified: false` attempts `create /users/userA/tasks/1`.
3. **Owner UID spoofing**: User A attempts `create /users/userA/tasks/1` with `ownerUid: "userB"`.
4. **Shadow field injection**: User A attempts `create /users/userA/tasks/1` with extra field `isAdmin: true`.
5. **Immutable role escalation**: User A attempts `update /users/userA` changing `role` from `"owner"` to `"admin"`.
6. **Timestamp spoofing**: User A attempts `create /users/userA/memories/1` with client-forged `createdAt: 2020-01-01`.
7. **ID poisoning**: User A attempts `create /users/userA/tasks/<150-char-junk>` violating `isValidId()`.
8. **Value poisoning**: User A attempts `update /users/userA/tasks/1` setting `title` to a 5,000-character string.
9. **Terminal approval tampering**: User A attempts `update /users/userA/approvals/1` changing `status` from `"executed"` back to `"approved"`.
10. **Built-in agent deletion**: User A attempts `delete /users/userA/agents/1` where `isBuiltIn == true`.
11. **Unbounded array injection**: User A attempts `create /users/userA/documents/1` with 25 tags (exceeds max 10).
12. **Blanket list scraping**: User B attempts `list /users/userA/memories` without owning `userA`.
