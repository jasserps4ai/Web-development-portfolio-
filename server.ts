import crypto from 'node:crypto';
import path from 'node:path';
import fs from 'node:fs';
import express, { type NextFunction, type Request, type Response } from 'express';
import helmet from 'helmet';
import rateLimit from 'express-rate-limit';
import { createServer as createViteServer } from 'vite';
import { SERVER_PRICE_BOOK } from './src/shared/catalog.ts';
import {
  checkoutRequestSchema,
  hasPathTraversal,
  uploadValidationSchema,
} from './src/shared/security.ts';

const PORT = Number(process.env.PORT) || 3000;
const IS_PROD = process.env.NODE_ENV === 'production';

// Ephemeral CSPRNG secret fallback if env var is unset (never hardcoded literal secret).
const SERVER_HMAC_SECRET =
  process.env.CHECKOUT_HMAC_SECRET && process.env.CHECKOUT_HMAC_SECRET.length >= 16
    ? process.env.CHECKOUT_HMAC_SECRET
    : crypto.randomBytes(32).toString('hex');

const app = express();
app.disable('x-powered-by');
app.set('trust proxy', 1);

// Security headers via Helmet (CSP tuned for AI Studio preview iframe, Firebase, and Google Fonts).
app.use(
  helmet({
    frameguard: false, // Controlled explicitly via CSP frame-ancestors for AI Studio preview iframe.
    contentSecurityPolicy: {
      useDefaults: true,
      directives: {
        defaultSrc: ["'self'"],
        scriptSrc: ["'self'", "'unsafe-inline'", 'https://apis.google.com', 'https://www.gstatic.com'],
        styleSrc: ["'self'", "'unsafe-inline'", 'https://fonts.googleapis.com'],
        fontSrc: ["'self'", 'https://fonts.gstatic.com', 'data:'],
        imgSrc: ["'self'", 'data:', 'blob:', 'https://lh3.googleusercontent.com'],
        connectSrc: [
          "'self'",
          'https://*.googleapis.com',
          'https://*.firebaseio.com',
          'https://*.firebaseapp.com',
          'https://identitytoolkit.googleapis.com',
          'https://securetoken.googleapis.com',
          'wss://*.firebaseio.com',
        ],
        frameSrc: ["'self'", 'https://*.firebaseapp.com', 'https://accounts.google.com'],
        frameAncestors: [
          "'self'",
          'https://aistudio.google.com',
          'https://*.google.com',
          'https://*.googleusercontent.com',
          'https://*.run.app',
        ],
        upgradeInsecureRequests: IS_PROD ? [] : null,
        objectSrc: ["'none'"],
        baseUri: ["'self'"],
      },
    },
    crossOriginOpenerPolicy: { policy: 'same-origin-allow-popups' },
    crossOriginEmbedderPolicy: false,
    crossOriginResourcePolicy: { policy: 'cross-origin' },
    referrerPolicy: { policy: 'strict-origin-when-cross-origin' },
    hsts: IS_PROD ? { maxAge: 31536000, includeSubDomains: true } : false,
  }),
);

// Additional hardened headers
app.use((_req: Request, res: Response, next: NextFunction) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=(), payment=()');
  next();
});

// Strict body size enforcement to prevent payload flooding
app.use(express.json({ limit: '256kb' }));
app.use(express.urlencoded({ extended: false, limit: '256kb' }));

// Strip prototype pollution keys recursively from JSON payloads
function sanitizeObject(value: unknown, depth = 0): unknown {
  if (depth > 8 || value === null || typeof value !== 'object') {
    return value;
  }
  if (Array.isArray(value)) {
    return value.map((entry) => sanitizeObject(entry, depth + 1));
  }
  const clean: Record<string, unknown> = {};
  for (const [key, val] of Object.entries(value as Record<string, unknown>)) {
    if (key === '__proto__' || key === 'constructor' || key === 'prototype') {
      continue;
    }
    clean[key] = sanitizeObject(val, depth + 1);
  }
  return clean;
}

app.use((req: Request, _res: Response, next: NextFunction) => {
  if (req.body && typeof req.body === 'object') {
    req.body = sanitizeObject(req.body);
  }
  next();
});

// Rate limiters
const apiLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: 120,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Too many requests. Please try again shortly.' },
});

const sensitiveLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: 30,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Rate limit reached for sensitive operation. Wait one minute.' },
});

app.use('/api', apiLimiter);

// Authoritative server-side checkout pricing engine (ignores any client-supplied prices or totals)
app.post('/api/checkout/calculate', sensitiveLimiter, (req: Request, res: Response) => {
  const parsed = checkoutRequestSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid order payload.', code: 'INVALID_INPUT' });
    return;
  }

  const { app: appId, items, paymentMode } = parsed.data;
  const priceBook = SERVER_PRICE_BOOK[appId];
  let subtotalCents = 0;
  let itemCount = 0;
  const verifiedItems: { id: string; name: string; quantity: number; unitPriceCents: number; lineTotalCents: number }[] = [];

  for (const reqItem of items) {
    const entry = priceBook[reqItem.id];
    if (!entry) {
      res.status(400).json({ error: `Unknown catalog item requested.`, code: 'ITEM_NOT_FOUND' });
      return;
    }
    const lineTotalCents = entry.priceCents * reqItem.quantity;
    subtotalCents += lineTotalCents;
    itemCount += reqItem.quantity;
    verifiedItems.push({
      id: reqItem.id,
      name: entry.name,
      quantity: reqItem.quantity,
      unitPriceCents: entry.priceCents,
      lineTotalCents,
    });
  }

  const taxCents = Math.round(subtotalCents * 0.08);
  const shippingCents = appId === 'electrova' ? (subtotalCents >= 100000 ? 0 : 2500) : 600;
  const totalCents = subtotalCents + taxCents + shippingCents;

  const signaturePayload = `${appId}|${paymentMode}|${subtotalCents}|${taxCents}|${shippingCents}|${totalCents}|${itemCount}`;
  const verificationHash = crypto
    .createHmac('sha256', SERVER_HMAC_SECRET)
    .update(signaturePayload)
    .digest('hex');

  const rawClientPriceAttempt =
    Array.isArray(req.body?.items) &&
    req.body.items.some(
      (i: unknown) => typeof i === 'object' && i !== null && ('priceCents' in i || 'totalCents' in i),
    );

  res.json({
    verified: true,
    simulatedPayment: true,
    app: appId,
    paymentMode,
    itemCount,
    items: verifiedItems,
    itemsSummary: verifiedItems.map((v) => `${v.quantity}x ${v.name}`).join(', ').slice(0, 580),
    subtotalCents,
    taxCents,
    shippingCents,
    totalCents,
    verificationHash,
    tamperedFieldsIgnored: Boolean(rawClientPriceAttempt),
  });
});

// Strict upload validator (checks traversal, executable extensions, MIME allowlist, size limit, magic bytes)
const ALLOWED_UPLOAD_RULES = {
  cv: {
    extensions: ['.pdf'],
    mimes: ['application/pdf'],
    maxBytes: 2 * 1024 * 1024,
    folder: 'vault/cv',
  },
  product_image: {
    extensions: ['.png', '.jpg', '.jpeg', '.webp'],
    mimes: ['image/png', 'image/jpeg', 'image/webp'],
    maxBytes: 5 * 1024 * 1024,
    folder: 'media/products',
  },
  course_image: {
    extensions: ['.png', '.jpg', '.jpeg', '.webp'],
    mimes: ['image/png', 'image/jpeg', 'image/webp'],
    maxBytes: 5 * 1024 * 1024,
    folder: 'media/courses',
  },
} as const;

function matchesMagicBytes(purpose: 'cv' | 'product_image' | 'course_image', bytes: Buffer): boolean {
  if (bytes.length < 4) return false;
  // Block executable signatures explicitly
  if (bytes[0] === 0x4d && bytes[1] === 0x5a) return false; // Windows MZ
  if (bytes[0] === 0x7f && bytes[1] === 0x45 && bytes[2] === 0x4c && bytes[3] === 0x46) return false; // ELF
  if (bytes[0] === 0x23 && bytes[1] === 0x21) return false; // Shebang script

  if (purpose === 'cv') {
    return bytes.subarray(0, 5).toString('ascii') === '%PDF-';
  }
  const isPng = bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47;
  const isJpg = bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff;
  const isWebp =
    bytes.length >= 12 &&
    bytes.subarray(0, 4).toString('ascii') === 'RIFF' &&
    bytes.subarray(8, 12).toString('ascii') === 'WEBP';
  return isPng || isJpg || isWebp;
}

app.post('/api/uploads/validate', sensitiveLimiter, (req: Request, res: Response) => {
  const parsed = uploadValidationSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ allowed: false, reason: 'Upload metadata failed schema validation.' });
    return;
  }

  const { purpose, filename, mimeType, sizeBytes, headerBase64 } = parsed.data;
  const rule = ALLOWED_UPLOAD_RULES[purpose];

  if (hasPathTraversal(filename)) {
    res.status(400).json({ allowed: false, reason: 'Unsafe path characters detected in filename.' });
    return;
  }

  const lowerName = filename.toLowerCase();
  const ext = path.extname(lowerName);
  const parts = lowerName.split('.');
  const dangerousExts = ['exe', 'sh', 'bat', 'cmd', 'js', 'mjs', 'php', 'py', 'html', 'svg', 'ps1'];
  if (parts.length > 2 && parts.slice(1, -1).some((segment) => dangerousExts.includes(segment))) {
    res.status(400).json({ allowed: false, reason: 'Double-extension executable filename blocked.' });
    return;
  }

  if (!rule.extensions.includes(ext as never)) {
    res.status(400).json({ allowed: false, reason: `Extension ${ext || '(none)'} is not permitted.` });
    return;
  }

  if (!rule.mimes.includes(mimeType.toLowerCase() as never)) {
    res.status(400).json({ allowed: false, reason: 'MIME type does not match allowed policy.' });
    return;
  }

  if (sizeBytes > rule.maxBytes) {
    res.status(400).json({
      allowed: false,
      reason: `File exceeds ${Math.round(rule.maxBytes / (1024 * 1024))} MB limit.`,
    });
    return;
  }

  if (!headerBase64) {
    res.status(400).json({ allowed: false, reason: 'File signature bytes required for verification.' });
    return;
  }

  const bytes = Buffer.from(headerBase64, 'base64');
  if (!matchesMagicBytes(purpose, bytes)) {
    res.status(400).json({ allowed: false, reason: 'File header bytes do not match declared file format.' });
    return;
  }

  const safeObjectKey = `${rule.folder}/${crypto.randomUUID()}${ext}`;
  res.json({
    allowed: true,
    safeObjectKey,
    verifiedMime: mimeType.toLowerCase(),
    sizeBytes,
    publicAccess: false,
  });
});

// Safe security posture readout (no secrets, tokens, or stack traces)
app.get('/api/security/posture', (_req: Request, res: Response) => {
  res.json({
    headers: [
      { name: 'Content-Security-Policy', enabled: true, value: 'Configured via Helmet' },
      { name: 'X-Content-Type-Options', enabled: true, value: 'nosniff' },
      { name: 'Referrer-Policy', enabled: true, value: 'strict-origin-when-cross-origin' },
      { name: 'Permissions-Policy', enabled: true, value: 'camera=(), microphone=(), geolocation=(), payment=()' },
      { name: 'Strict-Transport-Security', enabled: IS_PROD, value: IS_PROD ? 'max-age=31536000' : 'Active in HTTPS production' },
    ],
    rateLimiting: { apiPerMinute: 120, sensitivePerMinute: 30 },
    bodySizeLimit: '256kb',
    serverPricingAuthority: true,
    hmacConfigured: true,
    uploadMagicByteCheck: true,
    adminSdkConfigured: false,
    note: 'Starter runtime uses hardened Firestore Security Rules and stateless Express verification routes with no service-account secrets bundled.',
  });
});

// Generic error handler — never expose internal stack traces
app.use('/api', (_req: Request, res: Response) => {
  res.status(404).json({ error: 'API route not found.' });
});

app.use((err: unknown, _req: Request, res: Response, _next: NextFunction) => {
  if (err && typeof err === 'object' && 'type' in err && (err as { type?: string }).type === 'entity.too.large') {
    res.status(413).json({ error: 'Request payload exceeds 256 KB limit.' });
    return;
  }
  res.status(500).json({ error: 'An unexpected server error occurred.' });
});

async function start() {
  if (!IS_PROD) {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    if (fs.existsSync(distDir)) {
      app.use(express.static(distDir));
      app.get('*', (_req, res) => {
        res.sendFile(path.join(distDir, 'index.html'));
      });
    }
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Aetherium Suite server listening on port ${PORT}`);
  });
}

start();
