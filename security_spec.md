# Security Specification & Payload-First TDD Plan

## 1. Data Invariants
1. **Default Deny**: Any unmatched Firestore path denies read and write access.
2. **Identity Integrity**: Every user-owned document (`orders`, `bookings`, `enrollments`, `applications`) MUST enforce `incoming().ownerId == request.auth.uid` on create and `incoming().ownerId == existing().ownerId` on update.
3. **Zero Client Self-Escalation**: Users can ONLY create `users/{uid}` with `role == 'customer'`. Role changes to `staff` or `admin` are blocked on client SDKs. Admin privileges require either a trusted `admins/{uid}` document or the verified bootstrap email (`email_verified == true`).
4. **PII Isolation**: Emails, phones, and addresses live strictly inside `users/{uid}/private/{docId}` readable only by `isOwner(uid)` or `isAdmin()`.
5. **Append-Only Audit Logs**: `audit_logs/{logId}` rejects ALL `update` and `delete` operations even from admins, and restricts `read`/`list` exclusively to admins.
6. **Immutable Pricing & Terminal States**: Customers cannot modify catalog prices (`electrova_products`, `bite_menu`, `bookify_services`), order totals (`subtotalCents`, `taxCents`, `shippingCents`, `totalCents`, `verificationHash`), or update records after reaching terminal states (`cancelled`, `delivered`, `completed`, `hired`, `rejected`).
7. **Temporal Integrity & Path Hardening**: Every ID path parameter satisfies `^[a-zA-Z0-9_\-]+$` and `size() <= 128`. All `createdAt`/`updatedAt` timestamps equal `request.time`.
8. **Secure List Queries**: Private collections enforce `resource.data.ownerId == request.auth.uid || isAdmin()` directly inside `allow list`.

## 2. The "Dirty Dozen" Attack Payloads
1. **Privilege Escalation on Signup**: `POST /users/{uid}` with `{ role: "admin" }` -> MUST be denied.
2. **Shadow Field Injection (Mass Assignment)**: `PATCH /users/{uid}` adding `{ isVerified: true, credits: 99999 }` -> MUST be denied by `affectedKeys().hasOnly()`.
3. **Email Spoofing Without Verification**: Auth token with `email: "jasserhacker2@gmail.com"`, `email_verified: false` -> MUST be denied admin access.
4. **IDOR Order Read**: Customer A calls `getDoc(doc(db, 'orders', orderB))` -> MUST be denied.
5. **Price Tampering Attack**: Customer submits `POST /api/checkout/calculate` with `{ items: [{ id: "el-1", quantity: 1, priceCents: 1 }] }` -> Server MUST ignore client `priceCents` and return authoritative catalog total.
6. **Order Total Modification**: Customer calls `updateDoc(doc(db, 'orders', orderA), { totalCents: 0 })` -> MUST be denied.
7. **Unauthorized Catalog Mutation**: Customer creates or modifies `/electrova_products/el-1` -> MUST be denied.
8. **Audit Log Tampering**: Admin or customer calls `updateDoc` or `deleteDoc` on `/audit_logs/{logId}` -> MUST be denied.
9. **Path Poisoning / Denial of Wallet**: Creating a document with ID length > 128 or illegal characters (`../../etc/passwd`) -> MUST be denied by `isValidId()`.
10. **Malicious CV Upload**: Uploading `shell.pdf.exe`, mismatched MIME `text/html`, oversized file (> 2MB), or spoofed bytes without `%PDF-` magic header -> MUST be rejected by `/api/uploads/validate`.
11. **Terminal State Replay**: Customer attempts to reopen an order where `existing().status == 'cancelled'` -> MUST be denied.
12. **XSS & Prototype Pollution Payload**: Submitting `<script>alert(1)</script>` or `{"__proto__": {"admin": true}}` in notes/search/forms -> Rendered safely via React text nodes and stripped by server-side Zod validation.

## 3. Automated Verification
Run `tests/security-suite.ts` for unit + API integration checks covering all 12 scenarios, and execute `firestore.rules.test.ts` against the Firebase Emulator Suite (`@firebase/rules-unit-testing`) when an emulator runtime is available.
