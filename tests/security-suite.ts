import assert from 'node:assert/strict';
import {
  checkoutRequestSchema,
  hasPathTraversal,
  sanitizeDisplayUrl,
  stripDangerousHtml,
  uploadValidationSchema,
} from '../src/shared/security.ts';

let passed = 0;
let failed = 0;

function test(name: string, fn: () => void) {
  try {
    fn();
    passed += 1;
    console.log(`PASS  ${name}`);
  } catch (err) {
    failed += 1;
    console.error(`FAIL  ${name}:`, err);
  }
}

test('Blocks path traversal filenames', () => {
  assert.equal(hasPathTraversal('../../etc/passwd'), true);
  assert.equal(hasPathTraversal('..\\secret.pdf'), true);
  assert.equal(hasPathTraversal('C:\\windows\\cmd.exe'), true);
  assert.equal(hasPathTraversal('resume-2026.pdf'), false);
});

test('Sanitizes unsafe javascript: and data: URLs', () => {
  assert.equal(sanitizeDisplayUrl('javascript:alert(1)'), '');
  assert.equal(sanitizeDisplayUrl('data:text/html,<script>alert(1)</script>'), '');
  assert.equal(sanitizeDisplayUrl('https://example.com/photo.jpg'), 'https://example.com/photo.jpg');
  assert.equal(sanitizeDisplayUrl('/src/assets/images/test.jpg'), '/src/assets/images/test.jpg');
});

test('Strips dangerous angle brackets in user text notes', () => {
  const sanitized = stripDangerousHtml('<script>alert("xss")</script>');
  assert.equal(sanitized.includes('<'), false);
  assert.equal(sanitized.includes('>'), false);
});

test('Rejects negative or extreme checkout quantities', () => {
  const negative = checkoutRequestSchema.safeParse({
    app: 'electrova',
    items: [{ id: 'el-obsidian-workstation', quantity: -5 }],
  });
  assert.equal(negative.success, false);

  const oversized = checkoutRequestSchema.safeParse({
    app: 'bite',
    items: [{ id: 'bt-glazed-scallop', quantity: 999 }],
  });
  assert.equal(oversized.success, false);
});

test('Rejects oversized upload metadata and invalid identifiers', () => {
  const hugeFile = uploadValidationSchema.safeParse({
    purpose: 'cv',
    filename: 'cv.pdf',
    mimeType: 'application/pdf',
    sizeBytes: 25 * 1024 * 1024,
    headerBase64: '',
  });
  assert.equal(hugeFile.success, false);

  const injectedId = checkoutRequestSchema.safeParse({
    app: 'electrova',
    items: [{ id: '../admin/override', quantity: 1 }],
  });
  assert.equal(injectedId.success, false);
});

console.log(`\nSecurity suite completed: ${passed} passed, ${failed} failed.`);
if (failed > 0) {
  process.exit(1);
}
