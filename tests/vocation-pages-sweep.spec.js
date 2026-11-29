// Safety sweep over every Vocation & Life Pathways page (added 2026-11-29
// after a mentee believed he had lost his Discover answers). What he
// actually hit was a page script error that stopped progress showing, plus
// a completion gate that blocked him at the end. This sweep guards against
// that whole class, on every page, without needing test accounts: a fake
// signed-in session is seeded and every Supabase request is intercepted, so
// nothing reaches the real project.
//
// For each page it checks:
//   * clicking every control / filling every field throws no script error
//     and leaves no save failing;
//   * "Mark Ready for Review" works with minimal answers (no hidden gate);
//   * if saved work fails to load, the page pauses with a message and
//     writes nothing (no blank form saving over real answers).
const { test, expect } = require('@playwright/test');

const SB = 'https://ygtsrdwoikqnrbexjrtl.supabase.co';
const STORAGE_KEY = 'sb-ygtsrdwoikqnrbexjrtl-auth-token';
const USER = { id: '00000000-0000-4000-8000-000000000001', aud: 'authenticated', role: 'authenticated', email: 'test-mentee@example.invalid', user_metadata: { full_name: 'Test Mentee' } };
const FAMILY = { id: 'fam-1', slug: 'medicine-healthcare', name: 'Medicine & Healthcare', description: 'x', icon: 'heartbeat', sort_order: 30 };
const PROFILE = { id: 'prof-1', family_id: 'fam-1', slug: 'doctor', title: 'Doctor', summary: 's', day_in_life: 'd', entry_routes: [], typical_subjects: [], love_notes: 'l', ability_notes: 'a', service_notes: 's', viability_notes: 'v', labour_market: {}, is_placeholder_data: true };
const REFERENCE = { vocation_career_families: [FAMILY], vocation_career_profiles: [PROFILE] };

const PAGES = [
  { path: 'index.html' }, { path: 'start.html' }, { path: 'discover.html', stage: true, flow: true }, { path: 'explore.html', stage: true },
  { path: 'explore-career.html?slug=doctor' }, { path: 'test.html', stage: true, flow: true },
  { path: 'discern.html', stage: true }, { path: 'design.html', stage: true }, { path: 'present.html', stage: true },
  { path: 'review.html', stage: true }, { path: 'report.html' },
];
const SKIP_LABELS = /ready for review|presentation|present mode|full ?screen|download|pdf|send|generate|sign out|delete|remove|continue/i;

async function openPage(page, path, { failLoads = false } = {}) {
  const session = { access_token: 'fake.jwt.token', refresh_token: 'fake-refresh', token_type: 'bearer', expires_in: 3600, expires_at: Math.floor(Date.now() / 1000) + 3600, user: USER };
  await page.addInitScript(([k, v]) => localStorage.setItem(k, v), [STORAGE_KEY, JSON.stringify(session)]);
  const errors = [];
  const writes = [];
  page.on('pageerror', e => errors.push(e.message));
  page.on('dialog', d => d.dismiss());
  await page.route(`${SB}/**`, async (route) => {
    const req = route.request();
    const url = new URL(req.url());
    if (url.pathname.startsWith('/auth/v1/user')) return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(USER) });
    if (url.pathname.startsWith('/auth/v1/')) return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(session) });
    if (url.pathname.startsWith('/functions/v1/')) return route.fulfill({ status: 200, contentType: 'application/json', body: '{}' });
    const table = url.pathname.split('/rest/v1/')[1] || '';
    const wantsObject = (req.headers()['accept'] || '').includes('vnd.pgrst.object');
    if (req.method() === 'GET' || req.method() === 'HEAD') {
      const ref = REFERENCE[table];
      if (failLoads && !ref) return route.fulfill({ status: 500, contentType: 'application/json', body: '{"message":"simulated outage"}' });
      const rows = ref || [];
      if (wantsObject) {
        return rows.length
          ? route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(rows[0]) })
          : route.fulfill({ status: 406, contentType: 'application/json', body: '{"code":"PGRST116","message":"0 rows"}' });
      }
      return route.fulfill({ status: 200, contentType: 'application/json', headers: { 'content-range': `0-${Math.max(rows.length - 1, 0)}/${rows.length}` }, body: JSON.stringify(rows) });
    }
    if (!(req.method() === 'POST' && table === 'vocation_stage_progress')) writes.push(`${req.method()} ${table}`);
    let body = {};
    try { body = JSON.parse(req.postData() || '{}'); } catch { /* not JSON */ }
    const row = { id: `row-${writes.length}`, created_at: new Date().toISOString(), ...(Array.isArray(body) ? body[0] : body) };
    return route.fulfill({ status: req.method() === 'DELETE' ? 204 : 201, contentType: 'application/json', body: req.method() === 'DELETE' ? '' : JSON.stringify(wantsObject ? row : [row]) });
  });
  await page.goto(`/mentorship/dashboard/vocation/${path}`);
  await page.waitForTimeout(2500);
  return { errors, writes };
}

async function exerciseEverything(page) {
  const content = page.locator('main.main .content');
  for (let pass = 0; pass < 8; pass++) { // up to 8 flow steps
    const fields = content.locator('input:visible:not([type=checkbox]):not([type=radio]):not([type=range]):not([disabled]), textarea:visible:not([disabled])');
    for (let i = 0; i < await fields.count(); i++) { try { await fields.nth(i).fill(`sweep ${pass}-${i}`, { timeout: 500 }); } catch { /* re-rendered */ } }
    const buttons = content.locator('button:visible:not([disabled])');
    const count = Math.min(await buttons.count(), 40);
    for (let i = 0; i < count; i++) {
      let label = '';
      try { label = (await buttons.nth(i).innerText({ timeout: 150 })).trim(); } catch { continue; }
      if (SKIP_LABELS.test(label)) continue;
      try { await buttons.nth(i).click({ timeout: 200 }); } catch { /* re-rendered */ }
      await page.waitForTimeout(60);
    }
    const next = page.locator('#flowNextBtn:visible:not([disabled])');
    if (await next.count() && /continue/i.test(await next.innerText())) { await next.click(); await page.waitForTimeout(200); } else if (pass > 0) break;
  }
  await page.waitForTimeout(1800);
}

test.describe('Vocation pages — safety sweep', () => {
  test.describe.configure({ timeout: 180000 });

  for (const p of PAGES) {
    test(`${p.path}: usable with no script errors${p.stage ? ', and Mark Ready is never blocked' : ''}`, async ({ page }) => {
      const { errors } = await openPage(page, p.path);
      await exerciseEverything(page);
      expect(errors, 'script errors').toEqual([]);
      // The save-status pill only exists on pages that autosave.
      const status = page.locator('#vocSaveStatus');
      if (await status.count()) await expect(status).not.toHaveText(/Not saved/);
      if (p.stage) {
        if (p.flow) await page.locator('#flowDots [data-goto]').last().click();
        const ready = page.locator('button:visible', { hasText: /Ready for Review/i }).first();
        await ready.click();
        await expect(ready).toHaveText(/Marked Ready|Reviewed/i, { timeout: 5000 });
      }
    });

    test(`${p.path}: a failed load pauses the page and writes nothing`, async ({ page }) => {
      const { errors, writes } = await openPage(page, p.path, { failLoads: true });
      const paused = await page.locator('#vocLoadFailure, #flowBody [role=alert]').count();
      await exerciseEverything(page);
      expect(errors, 'script errors').toEqual([]);
      if (!['index.html', 'start.html', 'report.html'].includes(p.path)) { // read-only pages: nothing to protect
        expect(paused, 'load-failure message shown').toBeGreaterThan(0);
        expect(writes, 'writes after a failed load').toEqual([]);
      }
    });
  }
});
