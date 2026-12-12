# VoltPak Security Specification (Phase 0)

## Data Invariants

1. **Identity & Ownership**: `users/{userId}` and subcollections (`holds`, `sessions`) are strictly readable and writable only by the verified owner (`request.auth.uid == userId`) or a verified admin. Users cannot self-assign elevated roles (`role` must equal `'driver'` on create and remain immutable).
2. **PII Isolation**: Driver phone/email live in `/users/{userId}`, host contact details live in `/hostApplications/{appId}`, and buyer phone numbers live in `/leads/{leadId}` (accessible only to `buyerUid`, `sellerUid`, or admin). Public `/stations` and `/marketplace` documents never store personal phone numbers or emails.
3. **Referential & Temporal Integrity**: Every `ActiveHold` and `ChargingSessionRecord` must reference an existing `/stations/{stationId}` document, and every `BuyerLead` must reference an existing `/marketplace/{itemId}` document. All `createdAt` and `updatedAt` timestamps must match `request.time`.
4. **Terminal State Locking & Strict Updates**: Completed `sessions` cannot be altered or deleted by clients. Closed `leads` cannot be reopened by non-admins. Station bay updates by non-host drivers are strictly constrained to `['ports', 'connectors', 'updatedAt']`.
5. **Disposable Email Blocking & Verified Token Claims**: `users/{userId}` rejects known temporary/disposable email domains and enforces that `emailVerified == true` / `phoneVerified == true` / `verificationPending == false` match signed Firebase Auth token claims (`request.auth.token.email_verified` and `request.auth.token.phone_number`).

## Dirty Dozen Adversarial Payloads

1. **Shadow Role Escalation**: `POST /users/{uid}` with `role: 'admin'`. -> `PERMISSION_DENIED`.
2. **Unverified Email Write**: Authenticated user with `email_verified: false` attempting `setDoc /users/{uid}` with `emailVerified: true` or `verified: true`. -> `PERMISSION_DENIED`.
3. **Ghost Field Injection (Shadow Update)**: `UPDATE /users/{uid}` adding `{ isAdmin: true }` alongside `primaryVehicle`. -> `PERMISSION_DENIED`.
4. **Cross-User Wallet Tampering**: User A updating `/users/{userB}` `walletBalancePkr`. -> `PERMISSION_DENIED`.
5. **PII Scraping (`list`)**: Non-admin running `getDocs(collection(db, 'leads'))` without matching `buyerUid` or `sellerUid`. -> `PERMISSION_DENIED`.
6. **ID Poisoning**: Creating `/stations/{200-char-invalid-id!@#}`. -> `PERMISSION_DENIED`.
7. **Orphaned Lead Creation**: Creating `/leads/{id}` pointing to non-existent `itemId: 'fake-item'`. -> `PERMISSION_DENIED`.
8. **Orphaned Hold Creation**: Creating `/users/{uid}/holds/current` pointing to non-existent `stationId: 'ghost-hub'`. -> `PERMISSION_DENIED`.
9. **Client Timestamp Spoofing**: Creating `/stations/{id}` with `createdAt: '2020-01-01'` instead of `request.time`. -> `PERMISSION_DENIED`.
10. **Host Hijacking**: Non-owner driver updating `ratePkr` or `hostUid` on `/stations/{id}`. -> `PERMISSION_DENIED`.
11. **Disposable Email Registration**: Creating `/users/{uid}` with `email: 'burner@mailinator.com'`. -> `PERMISSION_DENIED`.
12. **Verification Bypass**: Owner updating `/users/{uid}` `phoneVerified: true` or `verificationPending: false` without a verified `phone_number` in `request.auth.token`. -> `PERMISSION_DENIED`.
