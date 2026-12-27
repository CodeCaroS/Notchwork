/**
 * API tests against the real server and a throwaway Postgres.
 *
 * Run with a database whose name contains "test" (it is wiped first):
 *   TEST_SQL_HOST=127.0.0.1 TEST_SQL_PORT=5432 TEST_SQL_USER=notchwork \
 *   TEST_SQL_PASSWORD=... TEST_SQL_DB_NAME=notchwork_test npm test
 * Without TEST_SQL_DB_NAME these tests are skipped.
 */
import { spawn, type ChildProcess } from 'node:child_process';
import { createHmac, randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import pg from 'pg';

const dbName = process.env['TEST_SQL_DB_NAME'];
const run = Boolean(dbName);
const SECRET = 'api-test-secret-0123456789abcdefghijklmnop';
const PORT = 3400 + Math.floor(Math.random() * 400);
const BASE = `http://127.0.0.1:${PORT}`;

const dbConfig = {
  host: process.env['TEST_SQL_HOST'] || '127.0.0.1',
  port: Number(process.env['TEST_SQL_PORT'] || 5432),
  user: process.env['TEST_SQL_USER'] || 'notchwork',
  password: process.env['TEST_SQL_PASSWORD'] || '',
  database: dbName,
};

let server: ChildProcess | undefined;
let db: pg.Client;

/** Creates a signed-in user straight in the auth tables and returns its cookie header. */
async function signIn(email: string): Promise<{ id: string; cookie: string }> {
  const id = randomUUID();
  const token = randomUUID().replace(/-/g, '');
  await db.query('insert into auth_user (id, name, email) values ($1, $2, $3)', [id, email, email]);
  await db.query(
    "insert into auth_session (id, expires_at, token, user_id, updated_at) values ($1, now() + interval '1 day', $2, $3, now())",
    [randomUUID(), token, id],
  );
  const signature = createHmac('sha256', SECRET).update(token).digest('base64');
  return { id, cookie: `better-auth.session_token=${encodeURIComponent(`${token}.${signature}`)}` };
}

function api(path: string, cookie?: string, init: RequestInit = {}) {
  const headers = new Headers(init.headers);
  if (cookie) headers.set('Cookie', cookie);
  if (init.body) headers.set('Content-Type', 'application/json');
  return fetch(BASE + path, { ...init, headers });
}

async function waitForServer() {
  for (let i = 0; i < 120; i++) {
    try {
      const res = await fetch(`${BASE}/api/auth/ok`);
      if (res.ok) return;
    } catch {
      // not up yet
    }
    await new Promise((r) => setTimeout(r, 500));
  }
  throw new Error('Server did not start');
}

describe.skipIf(!run)('API', () => {
  beforeAll(async () => {
    if (!dbName?.includes('test')) throw new Error('TEST_SQL_DB_NAME must contain "test"; it gets wiped.');
    db = new pg.Client(dbConfig);
    await db.connect();
    await db.query('drop schema if exists public cascade; drop schema if exists drizzle cascade; create schema public;');

    // Strip Vitest's markers: Better Auth turns off its origin checks when it thinks it runs in a test.
    const parentEnv = Object.fromEntries(
      Object.entries(process.env).filter(([key]) => !key.startsWith('VITEST') && key !== 'TEST' && key !== 'NODE_ENV'),
    );
    server = spawn(process.execPath, ['node_modules/tsx/dist/cli.mjs', 'server.ts'], {
      env: {
        ...parentEnv,
        NODE_ENV: 'production',
        PORT: String(PORT),
        APP_URL: BASE,
        BETTER_AUTH_SECRET: SECRET,
        GOOGLE_CLIENT_ID: 'test-client.apps.googleusercontent.com',
        GOOGLE_CLIENT_SECRET: 'test',
        SQL_HOST: dbConfig.host,
        SQL_PORT: String(dbConfig.port),
        SQL_USER: dbConfig.user,
        SQL_PASSWORD: dbConfig.password,
        SQL_DB_NAME: dbName,
        DOTENV_CONFIG_PATH: 'tests/no-such.env',
      },
      stdio: ['ignore', 'inherit', 'inherit'],
    });
    await waitForServer();
  });

  afterAll(async () => {
    server?.kill();
    await db?.end();
  });

  it('sends security headers with a strict CSP', async () => {
    // An API route: the built frontend (dist/) does not exist in CI.
    const res = await api('/api/auth-providers');
    const csp = res.headers.get('content-security-policy') ?? '';
    expect(csp).toContain("script-src 'self'");
    expect(csp).toContain("frame-ancestors 'none'");
    expect(csp).not.toContain('unsafe-inline');
    expect(res.headers.get('x-frame-options')).toBe('DENY');
    expect(res.headers.get('x-content-type-options')).toBe('nosniff');
  });

  it('reports the configured sign-in providers', async () => {
    const res = await api('/api/auth-providers');
    expect(await res.json()).toEqual({ google: true });
  });

  it('refuses state-changing requests from another site', async () => {
    const user = await signIn('csrf@example.com');
    const body = JSON.stringify({ entryDate: '2026-03-02', type: 'task', content: 'csrf' });
    const foreign = await api('/api/entries', user.cookie, { method: 'POST', body, headers: { Origin: 'https://evil.example' } });
    expect(foreign.status).toBe(403);
    const crossSite = await api('/api/entries', user.cookie, { method: 'POST', body, headers: { 'Sec-Fetch-Site': 'cross-site' } });
    expect(crossSite.status).toBe(403);
    const own = await api('/api/entries', user.cookie, { method: 'POST', body, headers: { Origin: BASE } });
    expect(own.status).toBe(201);
  });

  it('answers unknown API routes with a JSON 404, also nested ones', async () => {
    for (const path of ['/api/nope', '/api/nope/deeper/still']) {
      const res = await api(path);
      expect(res.status).toBe(404);
      expect(await res.json()).toEqual({ error: 'API endpoint not found.' });
    }
  });

  it('rejects requests without a session', async () => {
    expect((await api('/api/me')).status).toBe(401);
    expect((await api('/api/entries?date=2026-12-21')).status).toBe(401);
    expect((await api('/api/export')).status).toBe(401);
    const forged = 'better-auth.session_token=abc.def';
    expect((await api('/api/me', forged)).status).toBe(401);
  });

  it('refuses redirects to foreign sites after sign-in', async () => {
    const res = await api('/api/auth/sign-in/social', undefined, {
      method: 'POST',
      body: JSON.stringify({ provider: 'google', callbackURL: 'https://evil.example/' }),
    });
    const body = await res.text();
    expect(res.status, body).toBe(403);
    expect(body).toContain('INVALID_CALLBACK_URL');

    const ok = await api('/api/auth/sign-in/social', undefined, {
      method: 'POST',
      body: JSON.stringify({ provider: 'google', callbackURL: '/' }),
    });
    const { url } = await ok.json();
    expect(new URL(url).host).toBe('accounts.google.com');
    expect(new URL(url).searchParams.get('code_challenge_method')).toBe('S256');
  });

  it('creates, updates and lists entries for the signed-in user', async () => {
    const { cookie } = await signIn('anna@example.com');
    const me = await api('/api/me', cookie);
    expect(me.status).toBe(200);
    expect((await me.json()).user.email).toBe('anna@example.com');

    const created = await api('/api/entries', cookie, {
      method: 'POST',
      body: JSON.stringify({ entryDate: '2026-12-21', type: 'task', content: 'Steuer', priority: true }),
    });
    expect(created.status).toBe(201);
    const { entry } = await created.json();

    const patched = await api(`/api/entries/${entry.id}`, cookie, {
      method: 'PATCH',
      body: JSON.stringify({ status: 'done' }),
    });
    expect(patched.status).toBe(200);

    const list = await (await api('/api/entries?date=2026-12-21', cookie)).json();
    expect(list.entries).toHaveLength(1);
    expect(list.entries[0]).toMatchObject({ content: 'Steuer', status: 'done', priority: true });
  });

  it('migrates a task to today or schedules it into a later month', async () => {
    const { cookie } = await signIn('mira@example.com');
    const make = async (content: string) =>
      (
        await (
          await api('/api/entries', cookie, {
            method: 'POST',
            body: JSON.stringify({ entryDate: '2026-11-03', type: 'task', content }),
          })
        ).json()
      ).entry.id as number;
    const keep = await make('Steuer');
    const later = await make('Fahrrad');

    const migrated = await api('/api/entries/migrate-bulk', cookie, {
      method: 'POST',
      body: JSON.stringify({ taskIds: [keep], targetDate: '2026-12-21' }),
    });
    expect(migrated.status).toBe(200);
    const scheduled = await api('/api/entries/migrate-bulk', cookie, {
      method: 'POST',
      body: JSON.stringify({ taskIds: [later], targetDate: '2027-03-01', as: 'scheduled' }),
    });
    expect(scheduled.status).toBe(200);

    const old = (await (await api('/api/entries?date=2026-11-03', cookie)).json()).entries;
    expect(old.map((e: { status: string }) => e.status).sort()).toEqual(['migrated', 'scheduled']);
    // The scheduled copy sits in the future log for March, without a day.
    const march = (await (await api('/api/entries?month=2027-03', cookie)).json()).entries;
    expect(march).toEqual([expect.objectContaining({ content: 'Fahrrad', status: 'open', monthOnly: true })]);
  });

  it('saves the morning and evening reflection per day', async () => {
    const { cookie } = await signIn('ruth@example.com');
    const empty = await (await api('/api/reflections?date=2026-12-21', cookie)).json();
    expect(empty.reflection).toMatchObject({ morning: '', evening: '' });

    const put = (body: object) =>
      api('/api/reflections', cookie, { method: 'PUT', body: JSON.stringify(body) });
    expect((await put({ date: '2026-12-21', morning: 'Steuer fertig machen' })).status).toBe(200);
    expect((await put({ date: '2026-12-21', evening: 'Ruhiger Tag' })).status).toBe(200);
    expect((await put({ date: '2026-12-21' })).status).toBe(400);
    expect((await put({ date: '21.12.2026', morning: 'x' })).status).toBe(400);

    const back = await (await api('/api/reflections?date=2026-12-21', cookie)).json();
    expect(back.reflection).toMatchObject({ morning: 'Steuer fertig machen', evening: 'Ruhiger Tag' });

    const other = await signIn('sven@example.com');
    const foreign = await (await api('/api/reflections?date=2026-12-21', other.cookie)).json();
    expect(foreign.reflection.morning).toBe('');

    const md = await (await api('/api/export?format=markdown', cookie)).text();
    expect(md).toContain('Ruhiger Tag');
  });

  it('keeps future-log entries in their month until they get a day', async () => {
    const { cookie } = await signIn('nora@example.com');
    const created = await api('/api/entries', cookie, {
      method: 'POST',
      body: JSON.stringify({ entryDate: '2027-03-01', type: 'task', content: 'Reifen wechseln', monthOnly: true }),
    });
    expect(created.status).toBe(201);
    const { entry } = await created.json();
    expect(entry.monthOnly).toBe(true);

    const day = (await (await api('/api/entries?date=2027-03-01', cookie)).json()).entries;
    expect(day).toHaveLength(0);
    const future = (await (await api('/api/future?start=2027-01', cookie)).json()).months;
    const march = future.find((m: { monthKey: string }) => m.monthKey === '2027-03');
    expect(march.items).toEqual([expect.objectContaining({ content: 'Reifen wechseln', monthOnly: true })]);

    const placed = await api(`/api/entries/${entry.id}`, cookie, {
      method: 'PATCH',
      body: JSON.stringify({ entryDate: '2027-03-14', monthOnly: false }),
    });
    expect(placed.status).toBe(200);
    const onDay = (await (await api('/api/entries?date=2027-03-14', cookie)).json()).entries;
    expect(onDay).toEqual([expect.objectContaining({ content: 'Reifen wechseln', monthOnly: false })]);
  });

  it('creates a list together with its first items, or not at all', async () => {
    const user = await signIn('goals@example.com');
    const items = ['Third idea', 'First idea', 'Second idea'];
    const created = await api('/api/collections', user.cookie, { method: 'POST', body: JSON.stringify({ title: 'Goals', items }) });
    expect(created.status).toBe(201);
    const invalid = await api('/api/collections', user.cookie, { method: 'POST', body: JSON.stringify({ title: 'Broken', items: ['ok', ' '] }) });
    expect(invalid.status).toBe(400);
    const { collections } = (await (await api('/api/collections', user.cookie)).json()) as {
      collections: { title: string; items: { content: string; done: boolean }[] }[];
    };
    expect(collections.map((c) => c.title)).toEqual(['Goals']);
    expect(collections[0].items.map((i) => i.content)).toEqual(items);
  });

  it('puts bingo ideas on empty squares only and never overwrites a goal', async () => {
    const user = await signIn('bingo@example.com');
    type Cell = { position: number; title: string; note: string | null; completed: boolean; completedAt: string | null; isFree: boolean };
    const fill = (titles: string[], freeCenter = false) =>
      api('/api/bingo/fill', user.cookie, {
        method: 'POST',
        body: JSON.stringify({ year: 2027, titles, freeCenter, today: '2027-01-06' }),
      });
    const mine = { position: 0, title: 'Mine', note: 'keep', completed: true, completedAt: '2027-01-05', isFree: false };
    await api('/api/bingo/bulk', user.cookie, {
      method: 'PUT',
      body: JSON.stringify({ year: 2027, cells: [mine, { position: 1, title: '', completed: false }] }),
    });

    const res = await fill(['A', 'B'], true);
    expect(res.status).toBe(200);
    const { cells } = (await res.json()) as { cells: Cell[] };
    expect(cells.map((c) => [c.position, c.title])).toEqual([[0, 'Mine'], [1, 'A'], [2, 'B'], [12, '']]);
    expect(cells[0]).toMatchObject(mine);
    expect(cells[3]).toMatchObject({ isFree: true, completed: true, completedAt: '2027-01-06' });

    // 21 squares are left: 22 ideas save nothing, a second free middle neither.
    expect((await fill(Array.from({ length: 22 }, (_, i) => `Idea ${i}`))).status).toBe(409);
    expect((await fill(['C'], true)).status).toBe(409);
    const after = (await (await api('/api/bingo?year=2027', user.cookie)).json()) as { cells: Cell[] };
    expect(after.cells).toHaveLength(4);
  });

  it('saves an entry once, however often it is sent, and takes its status along', async () => {
    const user = await signIn('twice@example.com');
    const other = await signIn('twice-other@example.com');
    const body = JSON.stringify({ entryDate: '2026-05-04', type: 'task', content: 'once', status: 'done', clientId: 'abcdef123456' });
    const send = async (cookie: string) =>
      ((await (await api('/api/entries', cookie, { method: 'POST', body })).json()) as { entry: { id: number; status: string } }).entry;
    const [first, second] = [await send(user.cookie), await send(user.cookie)];
    expect(first.status).toBe('done');
    expect(second.id).toBe(first.id);
    // The id counts per person: nobody gets another person's entry back.
    expect((await send(other.cookie)).id).not.toBe(first.id);
    const { entries } = (await (await api('/api/entries?date=2026-05-04', user.cookie)).json()) as { entries: unknown[] };
    expect(entries).toHaveLength(1);
  });

  it('copies a task once when it is migrated twice at the same time', async () => {
    const user = await signIn('race@example.com');
    const { entry } = (await (
      await api('/api/entries', user.cookie, { method: 'POST', body: JSON.stringify({ entryDate: '2026-05-04', type: 'task', content: 'move me' }) })
    ).json()) as { entry: { id: number } };
    const migrate = () =>
      api('/api/entries/migrate-bulk', user.cookie, { method: 'POST', body: JSON.stringify({ taskIds: [entry.id], targetDate: '2026-05-05' }) });
    await Promise.all(Array.from({ length: 6 }, migrate));
    const { entries } = (await (await api('/api/entries?date=2026-05-05', user.cookie)).json()) as { entries: unknown[] };
    expect(entries).toHaveLength(1);
  });

  it('creates the starter habits and lists once for parallel requests', async () => {
    const user = await signIn('starter@example.com');
    const start = (path: string) => api(path, user.cookie, { method: 'POST', body: JSON.stringify({ locale: 'en' }) });
    const answers = await Promise.all(
      Array.from({ length: 12 }, (_, i) => start(i % 2 ? '/api/habits/starter' : '/api/collections/starter')),
    );
    expect(answers.every((res) => res.status === 201)).toBe(true);
    const { habits } = (await (await api('/api/habits', user.cookie)).json()) as { habits: unknown[] };
    const { collections } = (await (await api('/api/collections', user.cookie)).json()) as { collections: unknown[] };
    expect([habits.length, collections.length]).toEqual([3, 3]);
  });

  it('keeps the note of a habit day until it is removed, and lists logs across years', async () => {
    const user = await signIn('notes@example.com');
    await api('/api/habits/starter', user.cookie, { method: 'POST', body: '{}' });
    type Habit = { id: number; levels: { id: number }[]; logs: { logDate: string; levelId: number | null; note: string | null }[] };
    const load = async (range: string) =>
      ((await (await api(`/api/habits?${range}`, user.cookie)).json()) as { habits: Habit[] }).habits[0];
    const { id: habitId, levels } = await load('from=2026-01-01&to=2027-12-31');
    const log = (data: object) =>
      api('/api/habit-logs', user.cookie, { method: 'PUT', body: JSON.stringify({ habitId, logDate: '2026-12-31', ...data }) });
    const logs = async () => (await load('from=2026-01-01&to=2027-12-31')).logs;

    await log({ levelId: levels[2].id, note: '5 km' });
    await log({ levelId: levels[0].id });
    expect(await logs()).toMatchObject([{ logDate: '2026-12-31', levelId: levels[0].id, note: '5 km' }]);
    await log({ levelId: null });
    expect(await logs()).toMatchObject([{ levelId: null, note: '5 km' }]);
    expect((await load('from=2027-01-01&to=2027-12-31')).logs).toEqual([]);
    await log({ levelId: null, note: null });
    expect(await logs()).toEqual([]);
    expect((await api('/api/habits?from=2026-02-31&to=2026-12-31', user.cookie)).status).toBe(400);
  });

  it('refuses days that do not exist, ids out of range and characters Postgres cannot store', async () => {
    const user = await signIn('strict@example.com');
    const create = (data: object) =>
      api('/api/entries', user.cookie, { method: 'POST', body: JSON.stringify({ entryDate: '2026-05-04', type: 'task', content: 'x', ...data }) });
    expect((await create({ entryDate: '2026-02-31' })).status).toBe(400);
    expect((await create({ content: 'secret\0text' })).status).toBe(400);
    expect((await api('/api/search?q=%00', user.cookie)).status).toBe(400);
    expect((await api('/api/entries?month=2026-13', user.cookie)).status).toBe(400);
    expect((await api('/api/entries/99999999999', user.cookie, { method: 'DELETE' })).status).toBe(400);
  });

  it('validates entry input', async () => {
    const { cookie } = await signIn('val@example.com');
    const bad = [
      { entryDate: '21.12.2026', type: 'task', content: 'x' },
      { entryDate: '2026-12-21', type: 'todo', content: 'x' },
      { entryDate: '2026-12-21', type: 'task', content: '   ' },
      { entryDate: '2026-12-21', type: 'task', content: 'x'.repeat(2001) },
    ];
    for (const body of bad) {
      const res = await api('/api/entries', cookie, { method: 'POST', body: JSON.stringify(body) });
      expect(res.status, JSON.stringify(body).slice(0, 60)).toBe(400);
    }
  });

  it("keeps users out of each other's data", async () => {
    const anna = await signIn('anna2@example.com');
    const ben = await signIn('ben@example.com');
    const { entry } = await (
      await api('/api/entries', anna.cookie, {
        method: 'POST',
        body: JSON.stringify({ entryDate: '2026-12-22', type: 'note', content: 'privat' }),
      })
    ).json();

    const benList = await (await api('/api/entries?date=2026-12-22', ben.cookie)).json();
    expect(benList.entries).toHaveLength(0);

    const patch = await api(`/api/entries/${entry.id}`, ben.cookie, {
      method: 'PATCH',
      body: JSON.stringify({ content: 'gehackt' }),
    });
    expect(patch.status).not.toBe(200);
    expect((await api(`/api/entries/${entry.id}`, ben.cookie, { method: 'DELETE' })).status).not.toBe(200);

    const annaList = await (await api('/api/entries?date=2026-12-22', anna.cookie)).json();
    expect(annaList.entries[0].content).toBe('privat');

    await api('/api/habits/starter', anna.cookie, { method: 'POST', body: JSON.stringify({ locale: 'de' }) });
    const { habits } = await (await api('/api/habits?year=2026', anna.cookie)).json();
    expect(habits.length).toBeGreaterThan(0);
    const habit = habits[0];
    const foreignLog = await api('/api/habit-logs', ben.cookie, {
      method: 'PUT',
      body: JSON.stringify({ habitId: habit.id, logDate: '2026-12-22', levelId: habit.levels[0].id }),
    });
    expect(foreignLog.status).toBe(404);
  });

  it('exports JSON and Markdown', async () => {
    const { cookie } = await signIn('export@example.com');
    await api('/api/entries', cookie, {
      method: 'POST',
      body: JSON.stringify({ entryDate: '2026-12-21', type: 'event', content: 'Zahnarzt' }),
    });
    const json = await api('/api/export?format=json', cookie);
    expect(json.headers.get('content-disposition')).toMatch(/attachment/);
    const data = await json.json();
    expect(JSON.stringify(data)).toContain('Zahnarzt');

    const md = await api('/api/export?format=markdown', cookie);
    expect(md.headers.get('content-type')).toMatch(/text\/markdown/);
    expect(await md.text()).toContain('Zahnarzt');
  });

  it('exports notes and future-log months, and searches for % as text', async () => {
    const user = await signIn('export-notes@example.com');
    const send = (path: string, method: string, body: object) => api(path, user.cookie, { method, body: JSON.stringify(body) });
    await send('/api/entries', 'POST', { entryDate: '2027-03-01', type: 'task', content: 'Someday in March', monthOnly: true });
    await send('/api/entries', 'POST', { entryDate: '2027-03-01', type: 'task', content: '100% done' });
    await send('/api/bingo/cell', 'PUT', { year: 2027, position: 4, title: 'Sea', note: 'with Mia\n# soon', completed: false });
    const markdown = await (await api('/api/export?format=markdown', user.cookie)).text();
    expect(markdown).toContain('### 2027-03 (Monat)\n- [ ] Someday in March');
    expect(markdown).toContain('- Sea: with Mia\n  # soon');
    const find = async (q: string) =>
      ((await (await api(`/api/search?q=${encodeURIComponent(q)}`, user.cookie)).json()) as { entries: { content: string }[] }).entries;
    expect((await find('0% d')).map((e) => e.content)).toEqual(['100% done']);
    expect(await find('S%y')).toEqual([]);
    expect(await find('S_meday')).toEqual([]);
  });

  it('deletes the account with all data and ends the session', async () => {
    const { id, cookie } = await signIn('gone@example.com');
    await api('/api/entries', cookie, {
      method: 'POST',
      body: JSON.stringify({ entryDate: '2026-12-21', type: 'task', content: 'weg' }),
    });
    expect((await api('/api/account', cookie, { method: 'DELETE' })).status).toBe(200);
    expect((await api('/api/me', cookie)).status).toBe(401);

    const left = await db.query(
      `select
         (select count(*) from auth_user where id = $1)::int as auth_users,
         (select count(*) from auth_session where user_id = $1)::int as sessions,
         (select count(*) from users where uid = $1)::int as users,
         (select count(*) from entries e join users u on u.id = e.user_id where u.uid = $1)::int as entries`,
      [id],
    );
    expect(left.rows[0]).toEqual({ auth_users: 0, sessions: 0, users: 0, entries: 0 });
  });
});
