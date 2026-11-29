// Regression tests for a mentee's report (2026-11-29) that he filled in the
// whole Discover questionnaire and lost everything at the end.
//
// Root cause: all seven Discover sections shared ONE debounced autosave,
// and a debouncer only remembers its last call. Answering briskly (each
// click < 700ms after the previous one, across section boundaries) kept
// replacing the pending save, so only the final section ever reached
// Supabase. Save failures were also silent (console.warn only).
//
// Unlike the other vocation-*.spec.js files these need no test accounts:
// a fake signed-in session is seeded and every Supabase request is
// intercepted, so nothing reaches the real project and the tests run
// everywhere, including CI.
const { test, expect } = require('@playwright/test');

const SB = 'https://ygtsrdwoikqnrbexjrtl.supabase.co';
const STORAGE_KEY = 'sb-ygtsrdwoikqnrbexjrtl-auth-token';
const USER = {
  id: '00000000-0000-4000-8000-000000000001', aud: 'authenticated', role: 'authenticated',
  email: 'test-mentee@example.invalid', user_metadata: { full_name: 'Test Mentee' },
};
const EXPECTED = ['discover.alive', 'discover.strengths', 'discover.environment', 'discover.hard_things', 'discover.character'];

async function openDiscover(page, { failReflectionPosts = 0, failReflectionLoad = false } = {}) {
  const session = {
    access_token: 'fake.jwt.token', refresh_token: 'fake-refresh', token_type: 'bearer',
    expires_in: 3600, expires_at: Math.floor(Date.now() / 1000) + 3600, user: USER,
  };
  await page.addInitScript(([k, v]) => localStorage.setItem(k, v), [STORAGE_KEY, JSON.stringify(session)]);
  const saved = {}; // section_key -> last payload the fake server accepted
  let posts = 0;
  await page.route(`${SB}/**`, async (route) => {
    const req = route.request();
    const url = req.url();
    if (url.includes('/auth/v1/user')) return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(USER) });
    if (url.includes('/auth/v1/')) return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(session) });
    if (url.includes('/rest/v1/vocation_reflections')) {
      if (req.method() === 'GET') {
        return failReflectionLoad
          ? route.fulfill({ status: 500, contentType: 'application/json', body: '{"message":"boom"}' })
          : route.fulfill({ status: 200, contentType: 'application/json', body: '[]' });
      }
      posts++;
      if (posts <= failReflectionPosts) return route.fulfill({ status: 503, contentType: 'application/json', body: '{"message":"unavailable"}' });
      const body = JSON.parse(req.postData() || '{}');
      (Array.isArray(body) ? body : [body]).forEach(r => { saved[r.section_key] = r.payload; });
      return route.fulfill({ status: 201, body: '' });
    }
    if (req.method() === 'GET') return route.fulfill({ status: 200, contentType: 'application/json', body: '[]' });
    return route.fulfill({ status: req.method() === 'POST' ? 201 : 204, body: '' });
  });
  await page.goto('/mentorship/dashboard/vocation/discover.html');
  return saved;
}

// ~120ms between clicks: brisk, but realistic for someone who knows their answers.
async function answerBriskly(page) {
  const fast = () => page.waitForTimeout(120);
  await page.locator('[data-alive-dot]').first().waitFor();
  for (const stmt of [0, 1, 2, 3]) { await page.locator(`[data-alive-dot][data-stmt="${stmt}"][data-score="4"]`).click(); await fast(); }
  await page.click('#flowNextBtn'); await fast();
  for (const area of ['Problem solving', 'Creativity']) { await page.locator(`[data-strength-chip="${area}"]`).click(); await fast(); }
  await page.click('#flowNextBtn'); await fast(); // nominees
  await page.click('#flowNextBtn'); await fast(); // values
  await page.click('#flowNextBtn'); await fast(); // environment
  for (const i of [0, 1, 2]) { await page.locator(`[data-env="${i}"][data-side="b"]`).click(); await fast(); }
  await page.click('#flowNextBtn'); await fast(); // hard things
  for (const i of [0, 1, 2]) { await page.locator(`[data-hard-dot][data-item="${i}"][data-score="5"]`).click(); await fast(); }
  await page.click('#flowNextBtn'); await fast(); // character
  await page.locator('[data-char-chip="Courage"]').click(); await fast();
  await page.fill('#charReflection', 'Someone reliable who finishes what they start.');
}

test.describe('Discover — answers are never silently lost', () => {
  test('answering briskly saves every section with its final answers', async ({ page }) => {
    const saved = await openDiscover(page);
    await answerBriskly(page);
    await expect(page.locator('#vocSaveStatus')).toHaveText(/All changes saved/, { timeout: 5000 });
    for (const key of EXPECTED) expect(saved[key], `${key} should be saved`).toBeTruthy();
    expect(Object.keys(saved['discover.alive'].ratings)).toHaveLength(4);
    expect(saved['discover.strengths'].selected).toEqual(['Problem solving', 'Creativity']);
    expect(saved['discover.character'].reflection).toBe('Someone reliable who finishes what they start.');

    await page.click('#flowNextBtn'); // Mark Discover Ready for Review
    await expect(page.locator('#flowNextBtn')).toHaveText(/Marked Ready/);
  });

  test('failed saves are shown and retried until they succeed', async ({ page }) => {
    const saved = await openDiscover(page, { failReflectionPosts: 3 });
    await answerBriskly(page);
    await expect(page.locator('#vocSaveStatus')).toHaveText(/Not saved yet/, { timeout: 5000 });
    await expect(page.locator('#vocSaveStatus')).toHaveText(/All changes saved/, { timeout: 10000 });
    for (const key of EXPECTED) expect(saved[key], `${key} should be saved after retry`).toBeTruthy();
  });

  test('if saved answers fail to load, the questionnaire pauses instead of showing blank forms', async ({ page }) => {
    const saved = await openDiscover(page, { failReflectionLoad: true });
    await expect(page.locator('#flowBody')).toContainText('couldn’t load your saved answers', { timeout: 10000 });
    await expect(page.locator('#flowBody [data-alive-dot]')).toHaveCount(0);
    expect(Object.keys(saved)).toHaveLength(0);
  });
});
