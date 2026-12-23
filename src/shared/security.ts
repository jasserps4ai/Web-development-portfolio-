import { z } from 'zod';

export const ID_PATTERN = /^[a-zA-Z0-9_-]+$/;
export const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;
export const TIME_PATTERN = /^\d{2}:\d{2}$/;

export const safeIdSchema = z
  .string()
  .trim()
  .min(1)
  .max(128)
  .regex(ID_PATTERN, 'Invalid identifier characters');

export const safeTextSchema = (maxLen: number, minLen = 1) =>
  z
    .string()
    .trim()
    .min(minLen)
    .max(maxLen)
    .transform((val) => val.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, ''));

export const checkoutRequestSchema = z.object({
  app: z.enum(['electrova', 'bite']),
  items: z
    .array(
      z.object({
        id: safeIdSchema,
        quantity: z.number().int().min(1).max(20),
      }),
    )
    .min(1)
    .max(25),
  paymentMode: z.enum(['simulated_card', 'simulated_credits']).default('simulated_card'),
  notes: safeTextSchema(300, 0).optional().default(''),
});

export const uploadValidationSchema = z.object({
  purpose: z.enum(['cv', 'product_image', 'course_image']),
  filename: safeTextSchema(160, 1),
  mimeType: safeTextSchema(100, 1),
  sizeBytes: z.number().int().min(1).max(5 * 1024 * 1024),
  headerBase64: z.string().max(128).optional().default(''),
});

export const productFormSchema = z.object({
  name: safeTextSchema(100, 2),
  category: z.enum(['Compute', 'Optics', 'Audio', 'Power', 'Wearables']),
  priceDollars: z.number().min(1).max(100000),
  stock: z.number().int().min(0).max(10000),
  summary: safeTextSchema(400, 4),
});

export const serviceFormSchema = z.object({
  title: safeTextSchema(100, 2),
  category: z.enum(['Strategy', 'Wellness', 'Architecture', 'Security']),
  durationMinutes: z.number().int().min(15).max(360),
  priceDollars: z.number().min(1).max(50000),
  specialist: safeTextSchema(80, 2),
  summary: safeTextSchema(400, 4),
});

export const courseFormSchema = z.object({
  title: safeTextSchema(120, 2),
  track: z.enum(['Security', 'Systems', 'Design', 'Quantum']),
  level: z.enum(['Foundation', 'Intermediate', 'Advanced']),
  instructor: safeTextSchema(80, 2),
  lessonCount: z.number().int().min(1).max(200),
  durationHours: z.number().int().min(1).max(500),
  summary: safeTextSchema(400, 4),
});

export const jobFormSchema = z.object({
  title: safeTextSchema(120, 2),
  department: z.enum(['Security', 'Engineering', 'Design', 'Operations']),
  location: safeTextSchema(80, 2),
  workMode: z.enum(['Remote', 'Hybrid', 'Onsite']),
  salaryRange: safeTextSchema(60, 2),
  summary: safeTextSchema(500, 4),
});

export const menuItemFormSchema = z.object({
  name: safeTextSchema(100, 2),
  course: z.enum(['Starters', 'Mains', 'Tasting', 'Desserts', 'Beverages']),
  priceDollars: z.number().min(1).max(10000),
  dietary: z.enum(['Standard', 'Vegan', 'Gluten-Free', 'Pescatarian']),
  description: safeTextSchema(400, 4),
});

export const formatCurrency = (cents: number): string =>
  new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency: 'USD',
    maximumFractionDigits: cents % 100 === 0 ? 0 : 2,
  }).format(cents / 100);

export function sanitizeDisplayUrl(raw: string | undefined, fallback = ''): string {
  if (!raw) return fallback;
  const trimmed = raw.trim();
  if (trimmed.startsWith('/src/assets/')) return trimmed;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
      return parsed.toString();
    }
    return fallback;
  } catch {
    return fallback;
  }
}

export function hasPathTraversal(filename: string): boolean {
  return (
    filename.includes('..') ||
    filename.includes('/') ||
    filename.includes('\\') ||
    filename.includes('\0') ||
    /^[a-zA-Z]:/.test(filename)
  );
}

export function slugifySafeId(input: string): string {
  const cleaned = input
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 64);
  return cleaned || `item-${Date.now()}`;
}

export function stripDangerousHtml(value: string): string {
  return value.replace(/[<>]/g, (ch) => (ch === '<' ? '‹' : '›')).trim();
}
