// Mentorship colour-theme picker (mentorship/js/theme.js, added 2026-11-30).
// Supabase is stubbed so the dashboard renders for a fake signed-in mentee;
// only the theme behaviour is under test here.
const { test, expect } = require('@playwright/test');

const SB = 'https://ygtsrdwoikqnrbexjrtl.supabase.co';
const USER = { id: '00000000-0000-4000-8000-000000000001', aud: 'authenticated', role: 'authenticated', email: 'amara@example.invalid', user_metadata: { full_name: 'Amara Mensah', mentorship_role: 'mentee' } };
const SHOTS = process.env.THEME_PICKER_SHOTS; // optional folder for review screenshots

async function openDashboard(page, storage = {}) {
  const session = { access_token: 'fake.jwt.token', refresh_token: 'r', token_type: 'bearer', expires_in: 3600, expires_at: Math.floor(Date.now() / 1000) + 3600, user: USER };
  await page.addInitScript(([s, extra]) => {
    if (sessionStorage.getItem('seeded')) return; // only seed once, so reloads keep what the page saved
    sessionStorage.setItem('seeded', '1');
    localStorage.setItem('sb-ygtsrdwoikqnrbexjrtl-auth-token', s);
    for (const [k, v] of Object.entries(extra)) localStorage.setItem(k, v);
  }, [JSON.stringify(session), storage]);
  await page.route(`${SB}/**`, (route) => {
    const u = new URL(route.request().url());
    if (u.pathname.startsWith('/auth/v1/user')) return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(USER) });
    if (u.pathname.startsWith('/auth/v1/')) return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(session) });
    if ((route.request().headers()['accept'] || '').includes('vnd.pgrst.object')) return route.fulfill({ status: 406, contentType: 'application/json', body: '{"code":"PGRST116"}' });
    return route.fulfill({ status: 200, contentType: 'application/json', headers: { 'content-range': '0-0/0' }, body: '[]' });
  });
  await page.goto('/mentorship/dashboard/index.html');
}
const attrs = (page) => page.evaluate(() => [document.documentElement.dataset.theme, document.documentElement.dataset.palette]);

test('first visit lands on the default theme (Warm Clay, light)', async ({ page }) => {
  await openDashboard(page);
  expect(await attrs(page)).toEqual(['light', 'clay']);
});

test('someone who had switched the old toggle to dark keeps dark (Midnight)', async ({ page }) => {
  await openDashboard(page, { 'iv-theme': 'dark' });
  expect(await attrs(page)).toEqual(['dark', 'midnight']);
});

test('the old "light" setting moves to the default theme', async ({ page }) => {
  await openDashboard(page, { 'iv-theme': 'light' });
  expect(await attrs(page)).toEqual(['light', 'clay']);
});

test('picking a theme applies it at once and survives a reload', async ({ page }) => {
  await openDashboard(page);
  const btn = page.locator('#themeToggle');
  await expect(btn).toHaveAttribute('aria-label', 'Choose your colour theme');
  await btn.click();
  const panel = page.locator('#themePicker');
  await expect(panel).toBeVisible();
  await expect(panel.locator('.theme-picker-option')).toHaveText([/Warm Clay/, /Lavender Dusk/, /Sunrise Teal/, /Midnight/]);
  await expect(panel.locator('[data-theme="clay"]')).toHaveAttribute('aria-pressed', 'true');
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/picker-open-clay.png` });

  await panel.locator('[data-theme="lavender"]').click();
  expect(await attrs(page)).toEqual(['light', 'lavender']);
  await expect(panel.locator('[data-theme="lavender"]')).toHaveAttribute('aria-pressed', 'true');
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/picker-open-lavender.png` });

  await page.reload();
  expect(await attrs(page)).toEqual(['light', 'lavender']);

  await page.locator('#themeToggle').click();
  await page.locator('#themePicker [data-theme="midnight"]').click();
  expect(await attrs(page)).toEqual(['dark', 'midnight']);
});

test('Escape closes the picker and returns focus to the button', async ({ page }) => {
  await openDashboard(page);
  await page.locator('#themeToggle').click();
  await expect(page.locator('#themePicker')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.locator('#themePicker')).toBeHidden();
  await expect(page.locator('#themeToggle')).toBeFocused();
  await expect(page.locator('#themeToggle')).toHaveAttribute('aria-expanded', 'false');
});

test('picker fits on a phone screen', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 760 });
  await openDashboard(page);
  await page.locator('#themeToggle').click();
  const box = await page.locator('#themePicker').boundingBox();
  expect(box.x).toBeGreaterThanOrEqual(0);
  expect(box.x + box.width).toBeLessThanOrEqual(360);
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/picker-phone.png` });
});

test('first visit shows the one-time "make it yours" hint; Show me opens the picker', async ({ page }) => {
  await openDashboard(page);
  const hint = page.locator('#themeHint');
  await expect(hint).toBeVisible();
  await expect(hint).toContainText('New: make it yours');
  if (SHOTS) await page.waitForTimeout(450);
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/hint-desktop.png` });
  await hint.getByRole('button', { name: 'Show me' }).click();
  await expect(hint).toHaveCount(0);
  await expect(page.locator('#themePicker')).toBeVisible();
  await page.reload();
  await expect(page.locator('#themeHint')).toHaveCount(0);
});

test('"Not now" dismisses the hint for good', async ({ page }) => {
  await openDashboard(page);
  await page.locator('#themeHint').getByRole('button', { name: 'Not now' }).click();
  await expect(page.locator('#themeHint')).toHaveCount(0);
  await expect(page.locator('#themePicker')).toBeHidden();
  await page.reload();
  await expect(page.locator('#themeHint')).toHaveCount(0);
});

test('no hint for someone who has already picked a theme', async ({ page }) => {
  await openDashboard(page, { 'iv-palette': 'teal' });
  await expect(page.locator('#themeToggle')).toHaveAttribute('data-picker', '1');
  await expect(page.locator('#themeHint')).toHaveCount(0);
});

test('hint fits on a phone screen', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 760 });
  await openDashboard(page);
  const box = await page.locator('#themeHint').boundingBox();
  expect(box.x).toBeGreaterThanOrEqual(0);
  expect(box.x + box.width).toBeLessThanOrEqual(360);
  if (SHOTS) await page.waitForTimeout(450);
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/hint-phone.png` });
});

for (const pg of ['login.html', 'join.html', 'mentors.html']) {
  test(`${pg} follows the theme: default is light Warm Clay, Midnight stays dark`, async ({ page }) => {
    await page.goto('/mentorship/' + pg);
    expect(await attrs(page)).toEqual(['light', 'clay']);
    const bg = await page.evaluate(() => getComputedStyle(document.body).backgroundColor);
    expect(bg).toBe('rgb(251, 247, 241)'); // Warm Clay page colour, not the old black
    if (SHOTS) await page.screenshot({ path: `${SHOTS}/auth-${pg.replace(/\//g, '_')}.png` });
    await page.evaluate(() => localStorage.setItem('iv-palette', 'midnight'));
    await page.reload();
    expect(await attrs(page)).toEqual(['dark', 'midnight']);
    expect(await page.evaluate(() => getComputedStyle(document.body).backgroundColor)).toBe('rgb(22, 19, 16)');
  });
}
