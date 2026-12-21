# Security Specification — Al-Masa Technical Services

## 1. Data Invariants
1. Every `service_requests/{requestId}` document MUST use an alphanumeric/dash/underscore ID `<= 128` characters.
2. Customers may submit a new booking request without signing in, provided ALL required keys exist, NO shadow keys exist, `status == 'pending'`, and `createdAt == request.time && updatedAt == request.time`.
3. If `customerUid` is supplied on create, the caller MUST be authenticated and `customerUid == request.auth.uid`.
4. All PII (`phone`, `address`, `customerName`) in `service_requests` MUST only be readable (`get`, `list`) by a verified admin (`isAdmin()`) or the authenticated creator matching `resource.data.customerUid == request.auth.uid`.
5. Only a verified admin may change request status across `pending -> confirmed -> completed -> cancelled` or delete records.
6. The bootstrapped admin email check strictly requires `request.auth.token.email_verified == true`.
7. `admins/{adminUid}` cannot be created, updated, or deleted via client SDKs (prevents self-assigned admin escalation).

## 2. Dirty Dozen Attack Payloads
1. **Ghost Field Injection**: Creating a booking with an extra field `isAdmin: true` -> DENIED (`hasOnly`).
2. **Status Shortcutting on Create**: Submitting a booking with `status: 'completed'` -> DENIED (`status == 'pending'`).
3. **Timestamp Spoofing**: Creating a booking with a hardcoded `createdAt` string instead of `serverTimestamp()` -> DENIED (`createdAt == request.time`).
4. **UID Spoofing**: Creating a booking with `customerUid: 'someone-else-uid'` -> DENIED (`customerUid == request.auth.uid`).
5. **Oversized Address DoW**: Sending a 50KB `address` string -> DENIED (`address.size() <= 250`).
6. **ID Poisoning**: Writing to `service_requests/bad$id%with%spaces` -> DENIED (`isValidId(requestId)`).
7. **Invalid Phone Format**: Submitting `phone: 'not-a-phone'` -> DENIED (`matches('^\\+?[0-9\\s\\-]{8,20}$')`).
8. **Blanket PII List Scrape**: Unauthenticated or non-admin user calling `list` on `service_requests` without matching `customerUid` -> DENIED.
9. **Unverified Admin Email Spoof**: User with matching email string but `email_verified: false` reading `service_requests` -> DENIED.
10. **Non-Admin Status Mutation**: Random signed-in user updating a booking's `status` to `'cancelled'` -> DENIED.
11. **Self-Assigned Admin Escalation**: Writing a doc to `admins/{myUid}` -> DENIED (`allow write: if false`).
12. **Terminal State Overwrite**: Non-admin attempting to edit a `completed` or `cancelled` booking -> DENIED.

## 3. Red Team Audit Notes
- Shadow Update Test: `isValidServiceRequest` enforces `hasOnly(...)` on create and `affectedKeys().hasOnly(['status', 'updatedAt'])` on update.
- Value Poisoning Test: `isValidServiceRequest(incoming())` wraps the entire `allow update` check before checking `isAdmin()`.
- Cost / DoW Order: Auth check (where applicable) -> static `isValidId` + `isValidServiceRequest` -> relational `exists()`.
