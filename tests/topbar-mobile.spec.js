// The dashboard topbar greeting must stay inside the 64px bar on phones
// (added 2026-11-30). Before the fix, a long name like "Welcome back,
// Christabel" wrapped onto 3-5 lines in a ~70-100px slot and spilled out of
// the bar over the page. Fake signed-in session, every Supabase request
// intercepted — nothing reaches the real project.
const { test, expect } = require('@playwright/test');

const SB = 'https://ygtsrdwoikqnrbexjrtl.supabase.co';
const KEY = 'sb-ygtsrdwoikqnrbexjrtl-auth-token';
const USER = { id: '00000000-0000-4000-8000-000000000001', aud: 'authenticated', role: 'authenticated', email: 'test@example.invalid', user_metadata: { full_name: 'Christabel Abena Oduro-Mensah', mentorship_role: 'mentor', mentor_status: 'approved' } };
const PAGES = ['dashboard/index.html', 'dashboard/vocation/index.html', 'dashboard/vocation/discover.html', 'dashboard/goals.html', 'mentor-portal/index.html'];

for (const width of [320, 375]) {
  for (const path of PAGES) {
    test(`${width}px ${path}: greeting stays inside the topbar`, async ({ page }) => {
      await page.setViewportSize({ width, height: 700 });
      const session = { access_token: 'fake.jwt.token', refresh_token: 'fake-refresh', token_type: 'bearer', expires_in: 3600, expires_at: Math.floor(Date.now() / 1000) + 3600, user: USER };
      await page.addInitScript(([k, v]) => localStorage.setItem(k, v), [KEY, JSON.stringify(session)]);
      await page.route(`${SB}/**`, (route) => {
        const p = new URL(route.request().url()).pathname;
        if (p.startsWith('/auth/v1/user')) return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(USER) });
        if (p.startsWith('/auth/v1/')) return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(session) });
        return route.fulfill({ status: 200, contentType: 'application/json', body: '[]' });
      });
      await page.goto(`/mentorship/${path}`);
      await expect(page.locator('.topbar-greeting')).toContainText('Christabel', { timeout: 10000 });
      const box = await page.evaluate(() => {
        const bar = document.querySelector('.topbar').getBoundingClientRect();
        const w = document.querySelector('.topbar-welcome').getBoundingClientRect();
        return { inside: w.top >= bar.top && w.bottom <= bar.bottom, barH: bar.height, pageOverflow: document.documentElement.scrollWidth > innerWidth };
      });
      expect(box.barH).toBe(64);
      expect(box.inside, 'greeting must not spill out of the bar').toBe(true);
      expect(box.pageOverflow).toBe(false);
    });
  }
}
