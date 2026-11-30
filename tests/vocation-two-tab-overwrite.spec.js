// Two-tab / two-device overwrite protection (added 2026-11-30).
//
// Before this, a Vocation page left open in an older tab (or on another
// device) would save its stale copy of a whole record — a Discover
// section, the working statement, the pathway plan — over newer answers
// the moment the mentee touched anything there. Saves are now conditional
// on the record being unchanged since the page loaded it.
//
// Runs without test accounts: a fake signed-in session is seeded, and a
// small in-memory fake database stands in for Supabase, enforcing the same
// rules the real one does (conditional PATCH filters, unique keys on
// insert, merge on upsert). Both tabs share it. Nothing reaches the real
// project.
const { test, expect } = require('@playwright/test');

const SB = 'https://ygtsrdwoikqnrbexjrtl.supabase.co';
const STORAGE_KEY = 'sb-ygtsrdwoikqnrbexjrtl-auth-token';
const USER = { id: '00000000-0000-4000-8000-000000000001', aud: 'authenticated', role: 'authenticated', email: 'test-mentee@example.invalid', user_metadata: { full_name: 'Test Mentee' } };
const UNIQUE = { vocation_reflections: ['student_id', 'section_key'], vocation_stage_progress: ['student_id', 'stage'] };
const uniqueCols = table => UNIQUE[table] || ['student_id'];

function fakeDb() {
  const tables = {};
  const rows = t => (tables[t] = tables[t] || []);
  const filtersOf = url => [...url.searchParams.entries()]
    .filter(([k, v]) => !['select', 'on_conflict', 'order', 'limit'].includes(k) && v.startsWith('eq.'))
    .map(([k, v]) => [k, v.slice(3)]);
  const matches = (row, filters) => filters.every(([k, v]) => String(row[k]) === v);
  const sameKey = (a, b, t) => uniqueCols(t).every(c => a[c] === b[c]);
  return {
    tables,
    get: (t, filters = []) => rows(t).filter(r => matches(r, filters)),
    async handle(route) {
      const req = route.request();
      const url = new URL(req.url());
      const t = url.pathname.split('/rest/v1/')[1] || '';
      const wantsObject = (req.headers()['accept'] || '').includes('vnd.pgrst.object');
      const prefer = req.headers()['prefer'] || '';
      const json = (status, body) => route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(body) });
      const reply = list => (wantsObject
        ? (list.length ? json(200, list[0]) : json(406, { code: 'PGRST116', message: '0 rows' }))
        : json(200, list));
      if (req.method() === 'GET' || req.method() === 'HEAD') return reply(rows(t).filter(r => matches(r, filtersOf(url))));
      let body = {};
      try { body = JSON.parse(req.postData() || '{}'); } catch { /* not JSON */ }
      const incoming = Array.isArray(body) ? body : [body];
      if (req.method() === 'POST') {
        const out = [];
        for (const row of incoming) {
          const existing = rows(t).find(r => sameKey(r, row, t));
          if (existing && prefer.includes('ignore-duplicates')) continue;
          if (existing && prefer.includes('merge-duplicates')) { Object.assign(existing, row); out.push(existing); continue; }
          if (existing) return json(409, { code: '23505', message: `duplicate key value violates unique constraint "${t}_pkey"` });
          const created = { id: `${t}-${rows(t).length + 1}`, created_at: new Date().toISOString(), ...row };
          rows(t).push(created);
          out.push(created);
        }
        return reply(out);
      }
      if (req.method() === 'PATCH') {
        const hit = rows(t).filter(r => matches(r, filtersOf(url)));
        hit.forEach(r => Object.assign(r, incoming[0]));
        return reply(hit);
      }
      if (req.method() === 'DELETE') return route.fulfill({ status: 204, body: '' });
      return json(200, []);
    },
  };
}

async function setup(context) {
  const db = fakeDb();
  const session = { access_token: 'fake.jwt.token', refresh_token: 'fake-refresh', token_type: 'bearer', expires_in: 3600, expires_at: Math.floor(Date.now() / 1000) + 3600, user: USER };
  await context.addInitScript(([k, v]) => localStorage.setItem(k, v), [STORAGE_KEY, JSON.stringify(session)]);
  await context.route(`${SB}/**`, (route) => {
    const p = new URL(route.request().url()).pathname;
    if (p.startsWith('/auth/v1/user')) return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(USER) });
    if (p.startsWith('/auth/v1/')) return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(session) });
    if (p.startsWith('/functions/v1/')) return route.fulfill({ status: 200, contentType: 'application/json', body: '{}' });
    return db.handle(route);
  });
  return db;
}

async function open(context, path, ready) {
  const page = await context.newPage();
  const dialogs = [];
  page.on('dialog', (d) => { dialogs.push(d.type()); d.dismiss(); });
  await page.goto(`/mentorship/dashboard/vocation/${path}`);
  await expect(page.locator(ready).first()).toBeVisible({ timeout: 10000 });
  await page.waitForTimeout(800); // let the initial load finish and versions be recorded
  return { page, dialogs };
}

const alive = db => db.get('vocation_reflections', [['section_key', 'discover.alive']])[0];
const dot = (page, stmt, score) => page.locator(`[data-alive-dot][data-stmt="${stmt}"][data-score="${score}"]`);
const banner = page => page.locator('#vocConflict');

test.describe('Vocation pages — an older tab can never overwrite newer answers', () => {
  test('Discover: a stale tab’s save is held back, and the mentee chooses', async ({ context }) => {
    const db = await setup(context);
    const a = await open(context, 'discover.html', '[data-alive-dot]');
    const b = await open(context, 'discover.html', '[data-alive-dot]');

    await dot(a.page, 0, 3).click();
    await expect.poll(() => alive(db)?.payload?.ratings?.[0]).toBe(3);

    // Tab B hears about it straight away, before anything is typed there.
    await expect(banner(b.page)).toContainText('open in another tab');

    // Tab B (still holding the older, empty section) edits the same section:
    // the save must NOT overwrite tab A's answer.
    await dot(b.page, 1, 5).click();
    await expect(banner(b.page)).toContainText('changed in another tab or on another device');
    await expect(b.page.locator('#vocSaveStatus')).toContainText('Not saved');
    await b.page.waitForTimeout(1500);
    expect(alive(db).payload.ratings).toEqual({ 0: 3 });

    // The mentee explicitly keeps tab B's version: now it is saved.
    await b.page.click('#vocConflictKeep');
    await expect.poll(() => alive(db)?.payload?.ratings).toEqual({ 1: 5 });
    await expect(banner(b.page)).toHaveCount(0);
    await expect(b.page.locator('#vocSaveStatus')).toContainText('All changes saved');
  });

  test('Discover: "Load the latest version" reloads without a leave-page prompt and shows the newer answer', async ({ context }) => {
    const db = await setup(context);
    const a = await open(context, 'discover.html', '[data-alive-dot]');
    const b = await open(context, 'discover.html', '[data-alive-dot]');
    await dot(a.page, 0, 4).click();
    await expect.poll(() => alive(db)?.payload?.ratings?.[0]).toBe(4);
    await dot(b.page, 2, 2).click();
    await expect(b.page.locator('#vocConflictReload')).toBeVisible();
    await b.page.click('#vocConflictReload');
    await expect(dot(b.page, 0, 4)).toHaveClass(/on/, { timeout: 10000 });
    expect(b.dialogs).toEqual([]);
    expect(alive(db).payload.ratings).toEqual({ 0: 4 });
  });

  test('another device (no cross-tab message) is caught at save time', async ({ context }) => {
    const db = await setup(context);
    const b = await open(context, 'discover.html', '[data-alive-dot]');
    // Simulate the phone saving the section after this laptop tab loaded.
    db.tables.vocation_reflections = [{ student_id: USER.id, section_key: 'discover.alive', payload: { ratings: { 0: 1 }, notes: 'from my phone' }, updated_at: '2026-11-30T09:00:00.000Z' }];
    await dot(b.page, 3, 4).click();
    await expect(banner(b.page)).toContainText('changed in another tab or on another device');
    await b.page.waitForTimeout(1500);
    expect(alive(db).payload).toEqual({ ratings: { 0: 1 }, notes: 'from my phone' });
  });

  test('different sections in two tabs both save — no false alarm', async ({ context }) => {
    const db = await setup(context);
    const a = await open(context, 'discover.html', '[data-alive-dot]');
    const b = await open(context, 'discover.html', '[data-alive-dot]');
    await dot(a.page, 0, 5).click();
    await expect.poll(() => alive(db)?.payload?.ratings?.[0]).toBe(5);
    await b.page.click('#flowNextBtn');
    await b.page.locator('[data-strength-chip]').first().click();
    await expect.poll(() => db.get('vocation_reflections', [['section_key', 'discover.strengths']])[0]?.payload?.selected?.length).toBe(1);
    await expect(b.page.locator('#vocSaveStatus')).toContainText('All changes saved');
    expect(alive(db).payload.ratings).toEqual({ 0: 5 });
  });

  test('one tab saving the same section again and again never trips the guard', async ({ context }) => {
    const db = await setup(context);
    const a = await open(context, 'discover.html', '[data-alive-dot]');
    for (const [stmt, score] of [[0, 2], [1, 3], [2, 4], [0, 5]]) {
      await dot(a.page, stmt, score).click();
      await expect(a.page.locator('#vocSaveStatus')).toContainText('All changes saved');
    }
    await a.page.fill('#aliveNotes', 'still me');
    await expect.poll(() => alive(db)?.payload?.notes).toBe('still me');
    expect(alive(db).payload.ratings).toEqual({ 0: 5, 1: 3, 2: 4 });
    await expect(banner(a.page)).toHaveCount(0);
  });

  test('Discern working statement: a stale tab cannot overwrite it either', async ({ context }) => {
    const db = await setup(context);
    const a = await open(context, 'discern.html', '#workingStatement');
    const b = await open(context, 'discern.html', '#workingStatement');
    const statement = () => db.get('vocation_working_statement')[0]?.statement;
    await a.page.fill('#workingStatement', 'Newer statement from tab A');
    await expect.poll(statement).toBe('Newer statement from tab A');
    await b.page.fill('#workingStatement', 'Older tab B');
    await expect(banner(b.page)).toContainText('changed in another tab or on another device');
    await b.page.waitForTimeout(1500);
    expect(statement()).toBe('Newer statement from tab A');
  });
});
