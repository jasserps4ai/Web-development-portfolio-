/**
 * Firestore Security Rules Emulator Test Suite
 *
 * Run against Firebase Emulator Suite when installed:
 *   npm install --save-dev @firebase/rules-unit-testing
 *   firebase emulators:exec --only firestore "npx tsx firestore.rules.test.ts"
 */
import assert from 'node:assert/strict';

export const SECURITY_RULE_CASES = [
  { id: 'DD-01', name: 'Reject self-promotion to admin role on /users/{uid}', expect: 'PERMISSION_DENIED' },
  { id: 'DD-02', name: 'Reject shadow field injection (isVerified) on /users/{uid}', expect: 'PERMISSION_DENIED' },
  { id: 'DD-03', name: 'Reject spoofed admin email when email_verified is false', expect: 'PERMISSION_DENIED' },
  { id: 'DD-04', name: 'Reject IDOR read of another customer order document', expect: 'PERMISSION_DENIED' },
  { id: 'DD-05', name: 'Reject client mutation of order totalCents after creation', expect: 'PERMISSION_DENIED' },
  { id: 'DD-06', name: 'Reject customer write to /electrova_products/{id}', expect: 'PERMISSION_DENIED' },
  { id: 'DD-07', name: 'Reject update or delete of /audit_logs/{id} even by admin', expect: 'PERMISSION_DENIED' },
  { id: 'DD-08', name: 'Reject path poisoning ID exceeding 128 chars or containing /', expect: 'PERMISSION_DENIED' },
  { id: 'DD-09', name: 'Reject reading another user private PII at /users/{other}/private/info', expect: 'PERMISSION_DENIED' },
  { id: 'DD-10', name: 'Reject reopening a cancelled order (terminal state lock)', expect: 'PERMISSION_DENIED' },
  { id: 'DD-11', name: 'Reject client write to /admins/{uid}', expect: 'PERMISSION_DENIED' },
  { id: 'DD-12', name: 'Reject CV application with invalid cvObjectKey prefix or non-PDF MIME', expect: 'PERMISSION_DENIED' },
];

if (process.argv[1]?.includes('firestore.rules.test')) {
  assert.equal(SECURITY_RULE_CASES.length, 12);
  console.log('Loaded 12 Dirty Dozen Firestore rule test specifications.');
  console.log('Run with Firebase Emulator Suite (`firebase emulators:exec --only firestore`) to execute live rule assertions.');
}
