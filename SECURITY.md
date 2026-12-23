# Security Architecture & Verification Report

## 1. Architecture Overview
Aetherium Suite houses five independent futuristic applications (`ELECTROVA`, `BOOKIFY`, `NEXORA`, `CAREERLY`, `BITE`) backed by a shared defense-in-depth architecture:

- **Frontend**: React 19, TypeScript, Vite, Tailwind CSS v4 (strict text bindings with zero `dangerouslySetInnerHTML`).
- **Identity & Data**: Firebase Authentication (Google Sign-In + Email/Password with email verification and password reset) and Cloud Firestore (`ai-studio-7e4830cd-7480-4e17-a0df-8d0d4b9c77e1`).
- **Trusted Server Layer (`server.ts`)**: Express 4 with Helmet security headers, `express-rate-limit`, prototype-pollution sanitization, strict `256kb` request body caps, authoritative checkout pricing engine (`/api/checkout/calculate`), and magic-byte file upload validator (`/api/uploads/validate`).

## 2. Threat Model & Implemented Controls
| Control Area | Implementation | Status |
| --- | --- | --- |
| Broken Access Control / IDOR | Default-deny Firestore rules; `orders`, `bookings`, `enrollments`, and `applications` enforce `ownerId == request.auth.uid \|\| isAdmin()` on both `get` and `list`. | Implemented in `firestore.rules` |
| Privilege Escalation | Users can only create `users/{uid}` with `role == 'customer'`. Role changes and `/admins/{uid}` writes are blocked on client SDKs. Admin email requires `email_verified == true`. | Implemented in `firestore.rules` |
| Mass Assignment | Every rule calls `isValid*()` enforcing `hasAll()` + `hasOnly()`; updates restrict changed fields with `affectedKeys().hasOnly()`. | Implemented in `firestore.rules` |
| Price & Business Logic Tampering | `POST /api/checkout/calculate` ignores all client-submitted prices/totals and recalculates subtotal, 8% tax, shipping, and HMAC-SHA256 verification hash from `SERVER_PRICE_BOOK`. | Implemented & testable in UI |
| File Upload Safety | `POST /api/uploads/validate` checks path traversal, double executable extensions, extension allowlist, MIME allowlist, size limit (2 MB PDF / 5 MB image), blocks `MZ`/`ELF`/`#!` headers, verifies `%PDF-`/image magic bytes, and outputs UUID vault keys. | Implemented & testable in UI |
| XSS & Unsafe URLs | Safe React text bindings everywhere, `stripDangerousHtml()` for notes, `sanitizeDisplayUrl()` blocking `javascript:` and `data:` schemes, and Helmet CSP. | Implemented |
| PII Isolation | Emails, phones, and addresses stored strictly under `users/{uid}/private/{docId}` readable only by owner or verified admin. | Implemented in `firestore.rules` |
| Append-Only Audit Logging | `audit_logs` rejects all `update` and `delete` operations even for admins; reads restricted strictly to admins. | Implemented in `firestore.rules` |
| Rate Limiting & DoS | `120 req/min` global `/api` cap, `30 req/min` cap on checkout/upload routes, `256kb` JSON payload limit. | Implemented in `server.ts` |
| Security Headers | Helmet CSP, `X-Content-Type-Options: nosniff`, `Referrer-Policy`, `Permissions-Policy`, production HSTS. | Implemented in `server.ts` |

## 3. Known Limitations (Transparent Disclosure)
1. **Starter Runtime & Firebase Admin SDK**: Starter-tier hosted environments do not grant IAM service-account access for `firebase-admin` Firestore reads/writes. Accordingly, no service-account secrets are bundled; Firestore enforcement runs directly via Cloud Firestore Security Rules.
2. **Email/Password Provider Activation**: Google Sign-In works immediately via ProvisionFirebase. To enable Email/Password sign-up/reset, turn on the Email/Password provider in Firebase Console under *Authentication -> Sign-in method*.
3. **Simulated Payments**: Checkout strictly uses clearly labeled simulated payment flows for portfolio demonstration. Do not enter real card numbers.
4. **Firebase Storage Binary Uploads**: `CAREERLY` validates PDFs server-side and stores private UUID `vault/cv/<uuid>.pdf` metadata keys. Production binary storage should pair this validator with private Firebase Storage rules or signed Cloud Storage URLs.
5. **External Penetration Testing**: Automated unit tests and live in-app negative API probes are implemented, but no external third-party penetration test or OWASP ZAP scan against a live production deployment has been performed.

## 4. Running Security Tests
- **Unit & Validation Suite**: `npm run test:security`
- **In-App Live API Probes**: Sign in and open any app's **Security** tab -> click **Run Security Probes**.
- **Firestore Emulator Rules Spec**: See `firestore.rules.test.ts` (run with `firebase emulators:exec --only firestore`).

## 5. Final Review Summary
| Finding / Check | Severity | Affected Component | Remediation / Verification |
| --- | --- | --- | --- |
| Client-submitted checkout prices | High | `ELECTROVA`, `BITE` | Server ignores client prices and returns HMAC-signed authoritative totals. Verified via live probe. |
| Executable CV masquerading as PDF | High | `CAREERLY` | Server checks extension, double-extension, MIME, size, and `%PDF-` magic bytes. Verified via live probe. |
| Email spoofing on bootstrap admin | Critical | `firestore.rules` | Enforced `request.auth.token.email_verified == true` inside `isAdmin()`. |
| Audit log tampering | High | `firestore.rules` | `allow update, delete: if false;` on `/audit_logs/{logId}`. |
| Path traversal filenames | Medium | `server.ts`, `src/shared/security.ts` | Blocked `..`, `/`, `\`, null bytes, and drive prefixes; generates UUID object keys. |

## 6. Reporting Vulnerabilities
Report suspected issues privately to the repository maintainer with steps to reproduce and affected route/rule path. Do not test against unrelated external systems.
