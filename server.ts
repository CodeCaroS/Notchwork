import 'dotenv/config';
import express from 'express';
import path from 'path';
import { fileURLToPath } from 'url';
import { z } from 'zod';
import compression from 'compression';
import { toNodeHandler } from 'better-auth/node';
import { migrate } from 'drizzle-orm/node-postgres/migrator';
import { db } from './src/db/index.ts';
import { requireAuth, type AuthRequest } from './src/middleware/auth.ts';
import { auth, CLIENT_IP_HEADER, enabledProviders } from './src/server/auth.ts';
import { createRateLimiter } from './src/middleware/rateLimit.ts';
import {
  clearBingoYear,
  createCollection,
  createCollectionItem,
  createEntry,
  createHabitWithLevels,
  createStarterCollectionsForUser,
  createStarterHabitsForUser,
  deleteCollection,
  deleteCollectionItem,
  deleteEntry,
  deleteHabit,
  deleteUserAccount,
  getAllUserDataForExport,
  getReflection,
  saveReflection,
  getFutureMonthCounts,
  getOrCreateUser,
  fillEmptyBingoCells,
  listBingoCellsForYear,
  listCollectionsWithItems,
  listEntriesForDate,
  listEntriesForMonth,
  listHabitsWithLogs,
  listOpenTasksBefore,
  migrateTasksBulk,
  saveBingoBoardBulk,
  searchUserData,
  updateCollection,
  updateCollectionItem,
  updateEntry,
  updateHabitWithLevels,
  updateUserPreferences,
  upsertBingoCell,
  upsertHabitLog,
} from './src/db/queries.ts';
import type { EntryStatus, EntryType, Locale, ThemeMode } from './src/shared/types.ts';


const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const MONTH_RE = /^\d{4}-(0[1-9]|1[0-2])$/;
/** A day that exists: 2026-02-31 does not. */
const dateSchema = z.iso.date();
const isDate = (value: string) => dateSchema.safeParse(value).success;
/** Database ids are 32-bit integers; anything bigger cannot exist. */
const MAX_ID = 2_147_483_647;
const idSchema = z.number().int().positive().max(MAX_ID);
const HEX_COLOR_RE = /^#[0-9a-fA-F]{6}$/;

const preferencesSchema = z.object({
  displayName: z.string().trim().max(80).nullable().optional(),
  locale: z.enum(['de', 'en']).optional(),
  theme: z.enum(['light', 'dark']).optional(),
  highContrastSymbols: z.boolean().optional(),
});

const createEntrySchema = z.object({
  entryDate: dateSchema,
  type: z.enum(['task', 'event', 'note']),
  content: z.string().trim().min(1).max(2000),
  status: z.enum(['open', 'done', 'migrated', 'scheduled', 'cancelled']).optional(),
  priority: z.boolean().optional(),
  monthOnly: z.boolean().optional(),
  clientId: z.string().regex(/^[\w-]{8,64}$/).optional(),
});

const updateEntrySchema = z.object({
  content: z.string().trim().min(1).max(2000).optional(),
  status: z.enum(['open', 'done', 'migrated', 'scheduled', 'cancelled']).optional(),
  type: z.enum(['task', 'event', 'note']).optional(),
  priority: z.boolean().optional(),
  entryDate: dateSchema.optional(),
  monthOnly: z.boolean().optional(),
});

const reflectionSchema = z
  .object({
    date: dateSchema,
    morning: z.string().max(2000).optional(),
    evening: z.string().max(2000).optional(),
  })
  .refine((v) => v.morning !== undefined || v.evening !== undefined, { message: 'Nothing to save.' });

const migrateBulkSchema = z.object({
  taskIds: z.array(idSchema).min(1).max(200),
  targetDate: dateSchema,
  as: z.enum(['migrated', 'scheduled']).optional(),
});

const habitLevelInputSchema = z.object({
  id: idSchema.optional(),
  label: z.string().trim().min(1).max(40),
  color: z.string().regex(HEX_COLOR_RE),
  symbol: z.string().trim().min(1).max(4),
});

const createHabitSchema = z.object({
  name: z.string().trim().min(1).max(80),
  description: z.string().trim().max(280).nullable().optional(),
  levels: z.array(habitLevelInputSchema).min(1).max(6),
});

const updateHabitSchema = z.object({
  name: z.string().trim().min(1).max(80).optional(),
  description: z.string().trim().max(280).nullable().optional(),
  archived: z.boolean().optional(),
  levels: z.array(habitLevelInputSchema).min(1).max(6).optional(),
});

const habitLogSchema = z.object({
  habitId: idSchema,
  logDate: dateSchema,
  levelId: idSchema.nullable(),
  note: z.string().trim().max(500).nullable().optional(),
});

const bingoCellSchema = z.object({
  year: z.number().int().min(2000).max(2100),
  position: z.number().int().min(0).max(24),
  title: z.string().trim().max(120),
  note: z.string().trim().max(500).nullable().optional(),
  completed: z.boolean(),
  completedAt: dateSchema.nullable().optional(),
  isFree: z.boolean().optional(),
});

const bingoBulkSchema = z.object({
  year: z.number().int().min(2000).max(2100),
  cells: z.array(bingoCellSchema.omit({ year: true })).min(1).max(25),
});

const bingoFillSchema = z.object({
  year: z.number().int().min(2000).max(2100),
  titles: z.array(z.string().trim().min(1).max(120)).min(1).max(25),
  freeCenter: z.boolean(),
  today: dateSchema,
});

const createCollectionSchema = z.object({
  title: z.string().trim().min(1).max(80),
  description: z.string().trim().max(240).nullable().optional(),
  // First items, saved together with the list or not at all.
  items: z.array(z.string().trim().min(1).max(400)).max(50).optional(),
});

const updateCollectionSchema = z.object({
  title: z.string().trim().min(1).max(80).optional(),
  description: z.string().trim().max(240).nullable().optional(),
});

const createCollectionItemSchema = z.object({
  content: z.string().trim().min(1).max(400),
  note: z.string().trim().max(500).nullable().optional(),
});

const updateCollectionItemSchema = z.object({
  content: z.string().trim().min(1).max(400).optional(),
  note: z.string().trim().max(500).nullable().optional(),
  done: z.boolean().optional(),
});

function hasNul(value: unknown): boolean {
  if (typeof value === 'string') return value.includes('\0');
  if (typeof value === 'object' && value !== null) return Object.values(value).some(hasNul);
  return false;
}

function parseIdParam(raw: string | string[]): number | null {
  const num = Number(raw);
  if (!Number.isInteger(num) || num <= 0 || num > MAX_ID) return null;
  return num;
}

/** Further lines of a note stay part of its list item. */
function indented(note: string): string {
  return note.replace(/\n/g, '\n  ');
}

function formatEntryBulletMarkdown(type: string, status: string, priority: boolean): string {
  const star = priority ? '★ ' : '';
  if (type === 'event') return `- ○ ${star}`;
  if (type === 'note') return `- – ${star}`;
  switch (status) {
    case 'done':
      return `- [x] ${star}`;
    case 'migrated':
      return `- [>] ${star}`;
    case 'scheduled':
      return `- [<] ${star}`;
    case 'cancelled':
      return `- [-] ${star}`;
    default:
      return `- [ ] ${star}`;
  }
}

function buildMarkdownExport(
  data: Awaited<ReturnType<typeof getAllUserDataForExport>>,
): string {
  const lines: string[] = [];
  const exportedAt = new Date().toISOString().slice(0, 10);
  const locale = data.user?.locale === 'en' ? 'en' : 'de';

  lines.push('---');
  lines.push('source: Notchwork');
  lines.push(`exported: ${exportedAt}`);
  lines.push(`locale: ${locale}`);
  lines.push('---');
  lines.push('');
  lines.push('# Notchwork Export');
  lines.push('');

  // Habits summary
  lines.push(locale === 'en' ? '## Habits' : '## Gewohnheiten');
  lines.push('');
  if (data.habits.length === 0) {
    lines.push(locale === 'en' ? '_No habits yet._' : '_Noch keine Gewohnheiten._');
    lines.push('');
  } else {
    const levelMap = new Map(data.levels.map((l) => [l.id, l]));
    for (const h of data.habits) {
      const hLevels = data.levels.filter((l) => l.habitId === h.id);
      const hLogs = data.logs.filter((l) => l.habitId === h.id && (l.levelId !== null || l.note));
      lines.push(`### ${h.name}${h.archived ? (locale === 'en' ? ' (archived)' : ' (archiviert)') : ''}`);
      if (h.description) lines.push(h.description);
      lines.push('');
      lines.push(
        (locale === 'en' ? 'Levels: ' : 'Stufen: ') +
          hLevels.map((l) => `${l.symbol} ${l.label}`).join(' · '),
      );
      lines.push(
        (locale === 'en' ? 'Logged days: ' : 'Erfasste Tage: ') + String(hLogs.filter((l) => l.levelId !== null).length),
      );
      if (hLogs.length > 0) {
        lines.push('');
        for (const log of hLogs) {
          const lvl = log.levelId ? levelMap.get(log.levelId) : null;
          const notePart = log.note ? ` — ${indented(log.note)}` : '';
          lines.push(`- \`${log.logDate}\` ${lvl ? `${lvl.symbol} ${lvl.label}` : '·'}${notePart}`);
        }
      }
      lines.push('');
    }
  }

  // Year Bingo 5×5 tables
  if (data.bingoCells && data.bingoCells.length > 0) {
    lines.push(locale === 'en' ? '## Year Bingo' : '## Jahres-Bingo');
    lines.push('');
    const years = Array.from(new Set(data.bingoCells.map((c) => c.year))).sort((a, b) => b - a);
    for (const yr of years) {
      lines.push(`### ${yr}`);
      lines.push('| 1 | 2 | 3 | 4 | 5 |');
      lines.push('| --- | --- | --- | --- | --- |');
      const byPos = new Map(data.bingoCells.filter((c) => c.year === yr).map((c) => [c.position, c]));
      for (let r = 0; r < 5; r++) {
        const cols: string[] = [];
        for (let c = 0; c < 5; c++) {
          const cell = byPos.get(r * 5 + c);
          if (!cell || (!cell.title && !cell.isFree)) {
            cols.push(' ');
          } else {
            const safeTitle = cell.title.replace(/\|/g, '\\|');
            cols.push(`${cell.completed || cell.isFree ? '✓ ' : ''}${safeTitle}`);
          }
        }
        lines.push(`| ${cols.join(' | ')} |`);
      }
      const noted = [...byPos.values()].filter((cell) => cell.note);
      if (noted.length > 0) lines.push('', ...noted.map((cell) => `- ${cell.title || cell.position + 1}: ${indented(cell.note ?? '')}`));
      lines.push('');
    }
  }

  // Collections checklists
  if (data.collections && data.collections.length > 0) {
    lines.push(locale === 'en' ? '## Collections' : '## Sammlungen');
    lines.push('');
    for (const coll of data.collections) {
      lines.push(`### ${coll.title}`);
      if (coll.description) lines.push(coll.description);
      const cItems = data.collectionItems.filter((i) => i.collectionId === coll.id);
      for (const item of cItems) {
        lines.push(`- [${item.done ? 'x' : ' '}] ${item.content}${item.note ? ` — ${indented(item.note)}` : ''}`);
      }
      lines.push('');
    }
  }

  // Daily logs grouped by date
  lines.push(locale === 'en' ? '## Daily Logs' : '## Tageseinträge');
  lines.push('');
  if (data.entries.length === 0) {
    lines.push(locale === 'en' ? '_No entries yet._' : '_Noch keine Einträge._');
    lines.push('');
  } else {
    const byDate = new Map<string, typeof data.entries>();
    for (const e of data.entries) {
      // Future-log entries belong to their month, not to its 1st.
      const heading = e.monthOnly
        ? `${e.entryDate.slice(0, 7)} (${locale === 'en' ? 'month' : 'Monat'})`
        : e.entryDate;
      const list = byDate.get(heading) ?? [];
      list.push(e);
      byDate.set(heading, list);
    }
    for (const [date, items] of byDate.entries()) {
      lines.push(`### ${date}`);
      for (const item of items) {
        const prefix = formatEntryBulletMarkdown(item.type, item.status, item.priority);
        lines.push(`${prefix}${item.content}`);
      }
      lines.push('');
    }
  }

  if (data.reflections.length > 0) {
    lines.push(locale === 'en' ? '## Reflection' : '## Rückblick');
    lines.push('');
    for (const r of data.reflections) {
      lines.push(`### ${r.reflectionDate}`);
      if (r.morning) lines.push(`- ${locale === 'en' ? 'Morning' : 'Morgens'}: ${r.morning}`);
      if (r.evening) lines.push(`- ${locale === 'en' ? 'Evening' : 'Abends'}: ${r.evening}`);
      lines.push('');
    }
  }

  return lines.join('\n');
}

async function resolveUser(req: AuthRequest) {
  const uid = req.user!.id;
  const email = req.user!.email ?? '';
  const displayName = req.user!.name || null;
  return getOrCreateUser(uid, email, displayName);
}

async function createServer() {
  // Apply pending database migrations (set RUN_MIGRATIONS=false to skip).
  if (process.env.RUN_MIGRATIONS !== 'false') {
    await migrate(db, { migrationsFolder: path.resolve(__dirname, 'drizzle') });
  }

  const app = express();
  // Which proxies may name the client IP in X-Forwarded-For. Off by default: a
  // server reachable directly from the internet must not believe that header,
  // or every request could claim a new IP and walk past the rate limits. Behind
  // one reverse proxy that overwrites the header, set TRUST_PROXY=1.
  const trustProxy = process.env.TRUST_PROXY?.trim();
  app.set(
    'trust proxy',
    !trustProxy || trustProxy === 'false' ? false : /^\d+$/.test(trustProxy) ? Number(trustProxy) : trustProxy,
  );
  app.disable('x-powered-by');

  const isProduction = process.env.NODE_ENV === 'production';
  const servedOverHttps = (process.env.APP_URL || '').startsWith('https://');

  // Strict CSP: only our own scripts, styles, fonts and API. Vite's dev server
  // injects inline scripts for hot reload, so the CSP applies in production only.
  const contentSecurityPolicy = [
    "default-src 'self'",
    "script-src 'self'",
    "style-src 'self'",
    "img-src 'self' data: blob:",
    "font-src 'self' data:",
    "connect-src 'self'",
    "manifest-src 'self'",
    "worker-src 'self'",
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self' https://accounts.google.com",
    "frame-ancestors 'none'",
    ...(servedOverHttps ? ['upgrade-insecure-requests'] : []),
  ].join('; ');

  app.use((_req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=(), interest-cohort=()');
    res.setHeader('X-Frame-Options', 'DENY');
    res.setHeader('Cross-Origin-Opener-Policy', 'same-origin');
    res.setHeader('Cross-Origin-Resource-Policy', 'same-origin');
    if (isProduction) {
      res.setHeader('Content-Security-Policy', contentSecurityPolicy);
    }
    if (servedOverHttps) {
      res.setHeader('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
    }
    next();
  });

  // Compress text answers (Brotli or gzip, with Vary: Accept-Encoding). Sign-in
  // answers stay uncompressed: they carry secrets, and compressing secrets next
  // to attacker-chosen text is what BREACH-style attacks measure.
  app.use(
    compression({
      filter: (req, res) => !req.path.startsWith('/api/auth') && compression.filter(req, res),
    }),
  );

  // Better Auth must see the raw request body, so it is mounted before express.json().
  app.all('/api/auth/{*path}', (req, _res, next) => {
    req.headers[CLIENT_IP_HEADER] = req.ip || req.socket.remoteAddress || '';
    next();
  }, toNodeHandler(auth));

  // Cross-site request forgery: the session cookie is SameSite=Lax, which OWASP
  // counts as an extra layer only. State-changing API calls must also come from
  // our own origin. Browsers send Origin (or at least Sec-Fetch-Site) on such
  // requests; a request with neither is not from a browser page and carries no
  // ambient cookies from a foreign site.
  const appOrigin = new URL(process.env.APP_URL || 'http://localhost:3000').origin;
  const unsafeMethods = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);
  app.use('/api', (req, res, next) => {
    if (!unsafeMethods.has(req.method)) return next();
    const origin = req.get('origin');
    const fetchSite = req.get('sec-fetch-site');
    const foreignOrigin = origin !== undefined && origin !== appOrigin;
    const foreignSite = fetchSite !== undefined && fetchSite !== 'same-origin' && fetchSite !== 'none';
    if (foreignOrigin || (origin === undefined && foreignSite)) {
      res.status(403).json({ error: 'Cross-site request refused.' });
      return;
    }
    next();
  });

  app.use(express.json({ limit: '256kb' }));

  // Postgres cannot store NUL characters in text; refuse them before a query fails on them.
  app.use('/api', (req, res, next) => {
    if (hasNul(req.body) || hasNul(req.query)) {
      res.status(400).json({ error: 'Unsupported character.' });
      return;
    }
    next();
  });

  // API answers are personal: browsers may keep them but must ask again before
  // reuse, and shared caches (proxies, CDNs) must not store them at all.
  app.use('/api', (_req, res, next) => {
    res.setHeader('Cache-Control', 'private, no-cache');
    next();
  });

  const generalApiLimiter = createRateLimiter({
    windowMs: 60_000,
    maxRequests: 150,
    keyPrefix: 'api',
  });

  app.use('/api', generalApiLimiter);

  // Which sign-in providers are configured on this server (for the login screen)
  app.get('/api/auth-providers', (_req, res) => {
    res.json(enabledProviders);
  });

  // User profile & preferences
  app.get('/api/me', requireAuth, async (req: AuthRequest, res) => {
    try {
      const user = await resolveUser(req);
      res.json({
        user: {
          id: user.id,
          uid: user.uid,
          email: user.email,
          displayName: user.displayName,
          locale: user.locale as Locale,
          theme: user.theme as ThemeMode,
          highContrastSymbols: user.highContrastSymbols,
          createdAt: user.createdAt,
        },
      });
    } catch (error) {
      console.error('GET /api/me failed:', error);
      res.status(500).json({ error: 'Failed to load profile.' });
    }
  });

  app.patch('/api/me', requireAuth, async (req: AuthRequest, res) => {
    const parsed = preferencesSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid preference data.' });
      return;
    }
    try {
      const user = await resolveUser(req);
      const updated = await updateUserPreferences(user.id, parsed.data);
      res.json({
        user: {
          id: updated.id,
          uid: updated.uid,
          email: updated.email,
          displayName: updated.displayName,
          locale: updated.locale as Locale,
          theme: updated.theme as ThemeMode,
          highContrastSymbols: updated.highContrastSymbols,
          createdAt: updated.createdAt,
        },
      });
    } catch (error) {
      console.error('PATCH /api/me failed:', error);
      res.status(500).json({ error: 'Failed to update preferences.' });
    }
  });

  // Daily / Monthly Entries
  app.get('/api/entries', requireAuth, async (req: AuthRequest, res) => {
    try {
      const user = await resolveUser(req);
      const dateParam = typeof req.query.date === 'string' ? req.query.date : '';
      const monthParam = typeof req.query.month === 'string' ? req.query.month : '';

      if (dateParam) {
        if (!isDate(dateParam)) {
          res.status(400).json({ error: 'Invalid date format.' });
          return;
        }
        const rows = await listEntriesForDate(user.id, dateParam);
        res.json({ entries: rows });
        return;
      }

      if (monthParam) {
        if (!MONTH_RE.test(monthParam)) {
          res.status(400).json({ error: 'Invalid month format.' });
          return;
        }
        const rows = await listEntriesForMonth(user.id, monthParam);
        res.json({ entries: rows });
        return;
      }

      res.status(400).json({ error: 'Provide either date or month query parameter.' });
    } catch (error) {
      console.error('GET /api/entries failed:', error);
      res.status(500).json({ error: 'Failed to load entries.' });
    }
  });

  app.get('/api/entries/open', requireAuth, async (req: AuthRequest, res) => {
    const beforeParam = typeof req.query.before === 'string' ? req.query.before : '';
    if (!isDate(beforeParam)) {
      res.status(400).json({ error: 'Invalid before date format.' });
      return;
    }
    try {
      const user = await resolveUser(req);
      const rows = await listOpenTasksBefore(user.id, beforeParam);
      res.json({ entries: rows });
    } catch (error) {
      console.error('GET /api/entries/open failed:', error);
      res.status(500).json({ error: 'Failed to load open tasks.' });
    }
  });

  app.post('/api/entries', requireAuth, async (req: AuthRequest, res) => {
    const parsed = createEntrySchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid entry payload.' });
      return;
    }
    try {
      const user = await resolveUser(req);
      const created = await createEntry(user.id, {
        entryDate: parsed.data.entryDate,
        type: parsed.data.type as EntryType,
        content: parsed.data.content,
        status: parsed.data.status,
        priority: parsed.data.priority,
        monthOnly: parsed.data.monthOnly,
        clientId: parsed.data.clientId,
      });
      res.status(201).json({ entry: created });
    } catch (error) {
      console.error('POST /api/entries failed:', error);
      res.status(500).json({ error: 'Failed to create entry.' });
    }
  });

  app.post('/api/entries/migrate-bulk', requireAuth, async (req: AuthRequest, res) => {
    const parsed = migrateBulkSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid migration payload.' });
      return;
    }
    try {
      const user = await resolveUser(req);
      const migrated = await migrateTasksBulk(
        user.id,
        parsed.data.taskIds,
        parsed.data.targetDate,
        parsed.data.as,
      );
      res.json({ migratedCount: migrated.length, entries: migrated });
    } catch (error) {
      console.error('POST /api/entries/migrate-bulk failed:', error);
      res.status(500).json({ error: 'Failed to migrate tasks.' });
    }
  });

  app.patch('/api/entries/:id', requireAuth, async (req: AuthRequest, res) => {
    const entryId = parseIdParam(req.params.id);
    if (!entryId) {
      res.status(400).json({ error: 'Invalid entry id.' });
      return;
    }
    const parsed = updateEntrySchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid update payload.' });
      return;
    }
    try {
      const user = await resolveUser(req);
      const updated = await updateEntry(user.id, entryId, {
        content: parsed.data.content,
        status: parsed.data.status as EntryStatus | undefined,
        type: parsed.data.type as EntryType | undefined,
        priority: parsed.data.priority,
        entryDate: parsed.data.entryDate,
        monthOnly: parsed.data.monthOnly,
      });
      if (!updated) {
        res.status(404).json({ error: 'Entry not found.' });
        return;
      }
      res.json({ entry: updated });
    } catch (error) {
      console.error('PATCH /api/entries/:id failed:', error);
      res.status(500).json({ error: 'Failed to update entry.' });
    }
  });

  app.delete('/api/entries/:id', requireAuth, async (req: AuthRequest, res) => {
    const entryId = parseIdParam(req.params.id);
    if (!entryId) {
      res.status(400).json({ error: 'Invalid entry id.' });
      return;
    }
    try {
      const user = await resolveUser(req);
      const removed = await deleteEntry(user.id, entryId);
      if (!removed) {
        res.status(404).json({ error: 'Entry not found.' });
        return;
      }
      res.json({ deleted: true });
    } catch (error) {
      console.error('DELETE /api/entries/:id failed:', error);
      res.status(500).json({ error: 'Failed to delete entry.' });
    }
  });

  // Habits & Year Logs
  app.get('/api/habits', requireAuth, async (req: AuthRequest, res) => {
    const year = new Date().getFullYear();
    const from = typeof req.query.from === 'string' ? req.query.from : `${year}-01-01`;
    const to = typeof req.query.to === 'string' ? req.query.to : `${year}-12-31`;
    if (!isDate(from) || !isDate(to)) {
      res.status(400).json({ error: 'Invalid date format.' });
      return;
    }
    try {
      const user = await resolveUser(req);
      const items = await listHabitsWithLogs(user.id, from, to);
      res.json({ habits: items });
    } catch (error) {
      console.error('GET /api/habits failed:', error);
      res.status(500).json({ error: 'Failed to load habits.' });
    }
  });

  app.post('/api/habits', requireAuth, async (req: AuthRequest, res) => {
    const parsed = createHabitSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid habit payload.' });
      return;
    }
    try {
      const user = await resolveUser(req);
      const created = await createHabitWithLevels(user.id, parsed.data);
      res.status(201).json({ habit: created });
    } catch (error) {
      console.error('POST /api/habits failed:', error);
      res.status(500).json({ error: 'Failed to create habit.' });
    }
  });

  app.post('/api/habits/starter', requireAuth, async (req: AuthRequest, res) => {
    const localeRaw = req.body?.locale === 'en' ? 'en' : 'de';
    try {
      const user = await resolveUser(req);
      const created = await createStarterHabitsForUser(user.id, localeRaw);
      res.status(201).json({ habits: created });
    } catch (error) {
      console.error('POST /api/habits/starter failed:', error);
      res.status(500).json({ error: 'Failed to add starter habits.' });
    }
  });

  app.patch('/api/habits/:id', requireAuth, async (req: AuthRequest, res) => {
    const habitId = parseIdParam(req.params.id);
    if (!habitId) {
      res.status(400).json({ error: 'Invalid habit id.' });
      return;
    }
    const parsed = updateHabitSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid habit update payload.' });
      return;
    }
    try {
      const user = await resolveUser(req);
      const updated = await updateHabitWithLevels(user.id, habitId, parsed.data);
      if (!updated) {
        res.status(404).json({ error: 'Habit not found.' });
        return;
      }
      res.json({ habit: updated });
    } catch (error) {
      console.error('PATCH /api/habits/:id failed:', error);
      res.status(500).json({ error: 'Failed to update habit.' });
    }
  });

  app.delete('/api/habits/:id', requireAuth, async (req: AuthRequest, res) => {
    const habitId = parseIdParam(req.params.id);
    if (!habitId) {
      res.status(400).json({ error: 'Invalid habit id.' });
      return;
    }
    try {
      const user = await resolveUser(req);
      const removed = await deleteHabit(user.id, habitId);
      if (!removed) {
        res.status(404).json({ error: 'Habit not found.' });
        return;
      }
      res.json({ deleted: true });
    } catch (error) {
      console.error('DELETE /api/habits/:id failed:', error);
      res.status(500).json({ error: 'Failed to delete habit.' });
    }
  });

  app.put('/api/habit-logs', requireAuth, async (req: AuthRequest, res) => {
    const parsed = habitLogSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid habit log payload.' });
      return;
    }
    try {
      const user = await resolveUser(req);
      const result = await upsertHabitLog(user.id, parsed.data);
      if (!result) {
        res.status(404).json({ error: 'Habit not found.' });
        return;
      }
      if ('invalidLevel' in result) {
        res.status(400).json({ error: 'Selected level does not belong to this habit.' });
        return;
      }
      res.json({ result });
    } catch (error) {
      console.error('PUT /api/habit-logs failed:', error);
      res.status(500).json({ error: 'Failed to save habit log.' });
    }
  });

  // Year Bingo (5×5)
  app.get('/api/bingo', requireAuth, async (req: AuthRequest, res) => {
    const yearRaw = typeof req.query.year === 'string' ? Number(req.query.year) : new Date().getFullYear();
    const year = Number.isInteger(yearRaw) && yearRaw >= 2000 && yearRaw <= 2100 ? yearRaw : new Date().getFullYear();
    try {
      const user = await resolveUser(req);
      const cells = await listBingoCellsForYear(user.id, year);
      res.json({ year, cells });
    } catch (error) {
      console.error('GET /api/bingo failed:', error);
      res.status(500).json({ error: 'Failed to load bingo board.' });
    }
  });

  app.put('/api/bingo/cell', requireAuth, async (req: AuthRequest, res) => {
    const parsed = bingoCellSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid bingo cell payload.' });
      return;
    }
    try {
      const user = await resolveUser(req);
      const cell = await upsertBingoCell(user.id, parsed.data);
      res.json({ cell });
    } catch (error) {
      console.error('PUT /api/bingo/cell failed:', error);
      res.status(500).json({ error: 'Failed to save bingo cell.' });
    }
  });

  app.put('/api/bingo/bulk', requireAuth, async (req: AuthRequest, res) => {
    const parsed = bingoBulkSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid bingo board payload.' });
      return;
    }
    try {
      const user = await resolveUser(req);
      const cells = await saveBingoBoardBulk(user.id, parsed.data.year, parsed.data.cells);
      res.json({ year: parsed.data.year, cells });
    } catch (error) {
      console.error('PUT /api/bingo/bulk failed:', error);
      res.status(500).json({ error: 'Failed to save bingo board.' });
    }
  });

  // Adds ideas to empty squares only; 409 when they no longer all fit.
  app.post('/api/bingo/fill', requireAuth, async (req: AuthRequest, res) => {
    const parsed = bingoFillSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid bingo ideas payload.' });
      return;
    }
    try {
      const user = await resolveUser(req);
      const cells = await fillEmptyBingoCells(user.id, parsed.data);
      if (!cells) {
        res.status(409).json({ error: 'Not enough empty squares.' });
        return;
      }
      res.json({ year: parsed.data.year, cells });
    } catch (error) {
      console.error('POST /api/bingo/fill failed:', error);
      res.status(500).json({ error: 'Failed to save bingo ideas.' });
    }
  });

  app.delete('/api/bingo/:year', requireAuth, async (req: AuthRequest, res) => {
    const yearRaw = Number(req.params.year);
    if (!Number.isInteger(yearRaw) || yearRaw < 2000 || yearRaw > 2100) {
      res.status(400).json({ error: 'Invalid year.' });
      return;
    }
    try {
      const user = await resolveUser(req);
      await clearBingoYear(user.id, yearRaw);
      res.json({ cleared: true });
    } catch (error) {
      console.error('DELETE /api/bingo/:year failed:', error);
      res.status(500).json({ error: 'Failed to clear bingo board.' });
    }
  });

  // Collections (Sammlungen)
  app.get('/api/collections', requireAuth, async (req: AuthRequest, res) => {
    try {
      const user = await resolveUser(req);
      const rows = await listCollectionsWithItems(user.id);
      res.json({ collections: rows });
    } catch (error) {
      console.error('GET /api/collections failed:', error);
      res.status(500).json({ error: 'Failed to load collections.' });
    }
  });

  app.post('/api/collections', requireAuth, async (req: AuthRequest, res) => {
    const parsed = createCollectionSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid collection payload.' });
      return;
    }
    try {
      const user = await resolveUser(req);
      const created = await createCollection(user.id, parsed.data);
      res.status(201).json({ collection: created });
    } catch (error) {
      console.error('POST /api/collections failed:', error);
      res.status(500).json({ error: 'Failed to create collection.' });
    }
  });

  app.post('/api/collections/starter', requireAuth, async (req: AuthRequest, res) => {
    const localeRaw: Locale = req.body?.locale === 'en' ? 'en' : 'de';
    try {
      const user = await resolveUser(req);
      const created = await createStarterCollectionsForUser(user.id, localeRaw);
      res.status(201).json({ collections: created });
    } catch (error) {
      console.error('POST /api/collections/starter failed:', error);
      res.status(500).json({ error: 'Failed to create starter collections.' });
    }
  });

  app.patch('/api/collections/:id', requireAuth, async (req: AuthRequest, res) => {
    const collectionId = parseIdParam(req.params.id);
    if (!collectionId) {
      res.status(400).json({ error: 'Invalid collection id.' });
      return;
    }
    const parsed = updateCollectionSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid collection update.' });
      return;
    }
    try {
      const user = await resolveUser(req);
      const updated = await updateCollection(user.id, collectionId, parsed.data);
      if (!updated) {
        res.status(404).json({ error: 'Collection not found.' });
        return;
      }
      res.json({ collection: updated });
    } catch (error) {
      console.error('PATCH /api/collections/:id failed:', error);
      res.status(500).json({ error: 'Failed to update collection.' });
    }
  });

  app.delete('/api/collections/:id', requireAuth, async (req: AuthRequest, res) => {
    const collectionId = parseIdParam(req.params.id);
    if (!collectionId) {
      res.status(400).json({ error: 'Invalid collection id.' });
      return;
    }
    try {
      const user = await resolveUser(req);
      const removed = await deleteCollection(user.id, collectionId);
      if (!removed) {
        res.status(404).json({ error: 'Collection not found.' });
        return;
      }
      res.json({ deleted: true });
    } catch (error) {
      console.error('DELETE /api/collections/:id failed:', error);
      res.status(500).json({ error: 'Failed to delete collection.' });
    }
  });

  app.post('/api/collections/:id/items', requireAuth, async (req: AuthRequest, res) => {
    const collectionId = parseIdParam(req.params.id);
    if (!collectionId) {
      res.status(400).json({ error: 'Invalid collection id.' });
      return;
    }
    const parsed = createCollectionItemSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid item payload.' });
      return;
    }
    try {
      const user = await resolveUser(req);
      const created = await createCollectionItem(user.id, collectionId, parsed.data);
      if (!created) {
        res.status(404).json({ error: 'Collection not found.' });
        return;
      }
      res.status(201).json({ item: created });
    } catch (error) {
      console.error('POST /api/collections/:id/items failed:', error);
      res.status(500).json({ error: 'Failed to add item.' });
    }
  });

  app.patch('/api/collection-items/:id', requireAuth, async (req: AuthRequest, res) => {
    const itemId = parseIdParam(req.params.id);
    if (!itemId) {
      res.status(400).json({ error: 'Invalid item id.' });
      return;
    }
    const parsed = updateCollectionItemSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid item update.' });
      return;
    }
    try {
      const user = await resolveUser(req);
      const updated = await updateCollectionItem(user.id, itemId, parsed.data);
      if (!updated) {
        res.status(404).json({ error: 'Item not found.' });
        return;
      }
      res.json({ item: updated });
    } catch (error) {
      console.error('PATCH /api/collection-items/:id failed:', error);
      res.status(500).json({ error: 'Failed to update item.' });
    }
  });

  app.delete('/api/collection-items/:id', requireAuth, async (req: AuthRequest, res) => {
    const itemId = parseIdParam(req.params.id);
    if (!itemId) {
      res.status(400).json({ error: 'Invalid item id.' });
      return;
    }
    try {
      const user = await resolveUser(req);
      const removed = await deleteCollectionItem(user.id, itemId);
      if (!removed) {
        res.status(404).json({ error: 'Item not found.' });
        return;
      }
      res.json({ deleted: true });
    } catch (error) {
      console.error('DELETE /api/collection-items/:id failed:', error);
      res.status(500).json({ error: 'Failed to delete item.' });
    }
  });

  // Future preview (next 6 months entry counts)
  app.get('/api/reflections', requireAuth, async (req: AuthRequest, res) => {
    const date = typeof req.query.date === 'string' ? req.query.date : '';
    if (!isDate(date)) {
      res.status(400).json({ error: 'Invalid date.' });
      return;
    }
    try {
      const user = await resolveUser(req);
      res.json({ reflection: await getReflection(user.id, date) });
    } catch (error) {
      console.error('GET /api/reflections failed:', error);
      res.status(500).json({ error: 'Failed to load reflection.' });
    }
  });

  app.put('/api/reflections', requireAuth, async (req: AuthRequest, res) => {
    const parsed = reflectionSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid reflection.' });
      return;
    }
    try {
      const user = await resolveUser(req);
      const { date, morning, evening } = parsed.data;
      const patch: { morning?: string; evening?: string } = {};
      if (morning !== undefined) patch.morning = morning;
      if (evening !== undefined) patch.evening = evening;
      res.json({ reflection: await saveReflection(user.id, date, patch) });
    } catch (error) {
      console.error('PUT /api/reflections failed:', error);
      res.status(500).json({ error: 'Failed to save reflection.' });
    }
  });

  app.get('/api/future', requireAuth, async (req: AuthRequest, res) => {
    const startRaw = typeof req.query.start === 'string' ? req.query.start : new Date().toISOString().slice(0, 7);
    if (!MONTH_RE.test(startRaw)) {
      res.status(400).json({ error: 'Invalid start month.' });
      return;
    }
    try {
      const user = await resolveUser(req);
      const months = await getFutureMonthCounts(user.id, startRaw, 6);
      res.json({ months });
    } catch (error) {
      console.error('GET /api/future failed:', error);
      res.status(500).json({ error: 'Failed to load future overview.' });
    }
  });

  // Global Instant Search (Cmd/Ctrl+K)
  app.get('/api/search', requireAuth, async (req: AuthRequest, res) => {
    const q = typeof req.query.q === 'string' ? req.query.q.trim() : '';
    if (q.length < 2 || q.length > 100) {
      res.json({ entries: [], habits: [], bingo: [], collections: [] });
      return;
    }
    try {
      const user = await resolveUser(req);
      const results = await searchUserData(user.id, q);
      res.json(results);
    } catch (error) {
      console.error('GET /api/search failed:', error);
      res.status(500).json({ error: 'Search failed.' });
    }
  });

  // Export (Markdown / JSON)
  app.get('/api/export', requireAuth, async (req: AuthRequest, res) => {
    const format = req.query.format === 'markdown' ? 'markdown' : 'json';
    const stamp = new Date().toISOString().slice(0, 10);
    try {
      const user = await resolveUser(req);
      const data = await getAllUserDataForExport(user.id);
      if (format === 'markdown') {
        const md = buildMarkdownExport(data);
        res.setHeader('Content-Type', 'text/markdown; charset=utf-8');
        res.setHeader('Content-Disposition', `attachment; filename="notchwork-export-${stamp}.md"`);
        res.send(md);
        return;
      }
      res.setHeader('Content-Type', 'application/json; charset=utf-8');
      res.setHeader('Content-Disposition', `attachment; filename="notchwork-export-${stamp}.json"`);
      res.send(
        JSON.stringify(
          {
            exportedAt: new Date().toISOString(),
            app: 'Notchwork',
            ...data,
          },
          null,
          2,
        ),
      );
    } catch (error) {
      console.error('GET /api/export failed:', error);
      res.status(500).json({ error: 'Failed to export data.' });
    }
  });

  // One-click account & data deletion (GDPR Art. 17)
  app.delete('/api/account', requireAuth, async (req: AuthRequest, res) => {
    try {
      await deleteUserAccount(req.user!.id);
      res.clearCookie('better-auth.session_token');
      res.clearCookie('__Secure-better-auth.session_token', { secure: true });
      res.json({ deleted: true });
    } catch (error) {
      console.error('DELETE /api/account failed:', error);
      res.status(500).json({ error: 'Failed to delete account data.' });
    }
  });

  // Catch unknown /api routes cleanly
  app.all('/api/{*path}', (_req, res) => {
    res.status(404).json({ error: 'API endpoint not found.' });
  });

  // Vite dev middleware vs production static serve
  if (!isProduction) {
    // Vite is a build tool: loaded only in development, so the production
    // bundle and image do not need it.
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    // Files under /assets carry a content hash in their name: a new build gets
    // new names, so browsers may keep them for a year without asking. The page,
    // the service worker and the manifest keep fixed names and must be checked
    // on every load, or an old app would linger after an update.
    app.use(
      express.static(distPath, {
        index: false,
        setHeaders: (res, filePath) => {
          const rel = path.relative(distPath, filePath).replaceAll('\\', '/');
          if (rel.startsWith('assets/')) {
            res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
          } else if (/\.(html|webmanifest)$|^(sw|registerSW|workbox-[\w-]+)\.js$/.test(rel)) {
            res.setHeader('Cache-Control', 'no-cache');
          } else {
            res.setHeader('Cache-Control', 'public, max-age=86400');
          }
        },
      }),
    );
    app.get('/{*path}', (_req, res) => {
      res.setHeader('Cache-Control', 'no-cache');
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  const port = Number(process.env.PORT || 3000);
  app.listen(port, '0.0.0.0', (error) => {
    // Express 5 hands a failed listen (port taken) to this callback.
    if (error) {
      console.error('Server failed to start:', error);
      process.exit(1);
    }
    console.log(`Notchwork server running on http://0.0.0.0:${port}`);
  });
}

createServer().catch((err) => {
  console.error('Server failed to start:', err);
  process.exit(1);
});
