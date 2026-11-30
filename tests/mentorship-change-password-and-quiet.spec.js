// Change password while signed in + "Gone quiet" admin list (added 2026-11-30).
// Supabase and the admin function are stubbed; nothing real is changed.
const { test, expect } = require('@playwright/test');
const { findQuietMentees } = require('../netlify/functions/_lib/quietMentees');

const SB = 'https://ygtsrdwoikqnrbexjrtl.supabase.co';
const USER = { id: '00000000-0000-4000-8000-000000000001', aud: 'authenticated', role: 'authenticated', email: 'amara@example.invalid', user_metadata: { full_name: 'Amara Mensah', mentorship_role: 'mentee', onboarding_complete: true } };

async function signedIn(page, { currentOk = true, user = USER } = {}) {
  const calls = { checks: [], update: [], logout: [] };
  const session = { access_token: 'fake.jwt.token', refresh_token: 'r', token_type: 'bearer', expires_in: 3600, expires_at: Math.floor(Date.now() / 1000) + 3600, user };
  await page.addInitScript((s) => localStorage.setItem('sb-ygtsrdwoikqnrbexjrtl-auth-token', s), JSON.stringify(session));
  await page.route(`${SB}/**`, (route) => {
    const req = route.request(); const u = new URL(req.url());
    if (u.pathname === '/auth/v1/token' && u.searchParams.get('grant_type') === 'password') {
      calls.checks.push(JSON.parse(req.postData() || '{}'));
      return currentOk ? route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(session) })
        : route.fulfill({ status: 400, contentType: 'application/json', body: JSON.stringify({ code: 400, error_code: 'invalid_credentials', msg: 'Invalid login credentials' }) });
    }
    if (u.pathname === '/auth/v1/user' && req.method() === 'PUT') { calls.update.push(JSON.parse(req.postData() || '{}')); return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(user) }); }
    if (u.pathname === '/auth/v1/user') return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(user) });
    if (u.pathname === '/auth/v1/logout') { calls.logout.push(u.searchParams.get('scope')); return route.fulfill({ status: 204, body: '' }); }
    if (u.pathname.startsWith('/auth/v1/')) return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(session) });
    if ((req.headers()['accept'] || '').includes('vnd.pgrst.object')) return route.fulfill({ status: 406, contentType: 'application/json', body: '{"code":"PGRST116"}' });
    return route.fulfill({ status: 200, contentType: 'application/json', headers: { 'content-range': '0-0/0' }, body: '[]' });
  });
  return calls;
}

test('account menu on the dashboard and mentor portal links to Change password', async ({ page }) => {
  await signedIn(page);
  await page.goto('/mentorship/dashboard/index.html');
  await page.locator('#topbarAvatar').click();
  await expect(page.locator('#profileDropdown').getByRole('link', { name: 'Change password' })).toHaveAttribute('href', '/mentorship/change-password.html');
});

test('signed-out visitors are sent to sign in', async ({ page }) => {
  await page.route(`${SB}/**`, (r) => r.fulfill({ status: 401, contentType: 'application/json', body: '{"msg":"no session"}' }));
  await page.goto('/mentorship/change-password.html');
  await expect(page).toHaveURL(/login\.html/);
});

test('wrong current password: refused, nothing changed', async ({ page }) => {
  const calls = await signedIn(page, { currentOk: false });
  await page.goto('/mentorship/change-password.html');
  await page.locator('#current').fill('Wrong1234');
  await page.locator('#pw1').fill('NewPass123');
  await page.locator('#pw2').fill('NewPass123');
  await page.getByRole('button', { name: 'Change password' }).click();
  await expect(page.locator('#formMsg')).toContainText('current password isn’t right');
  expect(calls.checks).toHaveLength(1);
  expect(calls.update).toHaveLength(0);
});

test('checks the current password, saves the new one, signs out other devices only', async ({ page }) => {
  const calls = await signedIn(page);
  await page.goto('/mentorship/change-password.html');
  await expect(page.getByRole('button', { name: 'Show password' })).toHaveCount(3);
  await page.locator('#current').fill('OldPass123');
  await page.locator('#pw1').fill('NewPass123');
  await page.locator('#pw2').fill('NewPass12');
  await page.getByRole('button', { name: 'Change password' }).click();
  await expect(page.locator('#formMsg')).toContainText('don’t match');
  await page.locator('#pw2').fill('NewPass123');
  await page.getByRole('button', { name: 'Change password' }).click();
  await expect(page.getByText('Password changed')).toBeVisible();
  expect(calls.checks[0]).toMatchObject({ email: 'amara@example.invalid', password: 'OldPass123' });
  expect(calls.update[0].password).toBe('NewPass123');
  expect(calls.logout).toEqual(['others']);
  await expect(page.getByRole('link', { name: 'Back to my dashboard' })).toHaveAttribute('href', '/mentorship/dashboard/');
});

test('an approved mentor is sent back to the mentor portal', async ({ page }) => {
  await signedIn(page, { user: { ...USER, user_metadata: { full_name: 'Sam', mentorship_role: 'mentor', mentor_status: 'approved' } } });
  await page.goto('/mentorship/change-password.html');
  await expect(page.getByRole('link', { name: 'Back to the mentor portal' })).toHaveAttribute('href', '/mentorship/mentor-portal/');
});

// ── Gone quiet ──
const NOW = Date.parse('2026-11-30T12:00:00Z');
const daysAgo = (d) => new Date(NOW - d * 864e5).toISOString();
const mentee = (id, extra = {}) => ({ id, created_at: daysAgo(200), user_metadata: { mentorship_role: 'mentee', full_name: 'Mentee ' + id }, ...extra });

test('quiet = no sign-in AND no activity for 30+ days; activity counts even without a fresh sign-in', () => {
  const users = [
    mentee('a', { last_sign_in_at: daysAgo(85) }),                                   // quiet
    mentee('b', { last_sign_in_at: daysAgo(85) }),                                   // signed in long ago but saved answers 3 days ago
    mentee('c', { last_sign_in_at: daysAgo(5) }),                                    // active
    mentee('d', { created_at: daysAgo(3) }),                                         // brand new, never active: not flagged yet
    mentee('e', { created_at: daysAgo(40) }),                                        // joined 40 days ago, never active: flagged
    { id: 'm', created_at: daysAgo(300), last_sign_in_at: daysAgo(200), user_metadata: { mentorship_role: 'mentor' } }, // mentors ignored
  ];
  const activity = [{ student_id: 'b', at: daysAgo(3) }, { student_id: 'a', at: daysAgo(79) }];
  const q = findQuietMentees({ users, activity, assignments: [{ student_id: 'a', mentor_name: 'Eric Appiah' }], now: NOW });
  expect(q.map(m => m.id)).toEqual(['a', 'e']); // longest quiet first
  expect(q.find(m => m.id === 'a')).toMatchObject({ daysQuiet: 79, mentorName: 'Eric Appiah', everActive: true });
  expect(q.find(m => m.id === 'e')).toMatchObject({ daysQuiet: 40, mentorName: null, everActive: false });
});

test('admin dashboard shows the Gone Quiet list', async ({ page }) => {
  await signedIn(page, { user: { ...USER, user_metadata: {} } });
  await page.route('**/.netlify/functions/admin-reports', (r) => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({
    mentors: { pendingReview: 0 }, mentees: { unassigned: 0 }, assignments: { active: 2 }, helpRequests: { new: 0 },
    quietMentees: { days: 30, list: [
      { id: 'a', name: 'Nathan <b>J</b>', mentorName: 'Eric Appiah', lastActiveAt: daysAgo(120), daysQuiet: 120, everActive: true },
      { id: 'e', name: 'New Person', mentorName: null, lastActiveAt: daysAgo(40), daysQuiet: 40, everActive: false },
    ] },
  }) }));
  await page.goto('/mentorship/admin/index.html');
  await expect(page.getByText('Gone Quiet', { exact: true })).toBeVisible();
  const rows = page.locator('.ix-quiet-row');
  await expect(rows).toHaveCount(2);
  await expect(rows.nth(0)).toContainText('Nathan <b>J</b>'); // shown as text, not HTML
  await expect(rows.nth(0)).toContainText('Mentor: Eric Appiah');
  await expect(rows.nth(0)).toContainText('120');
  await expect(rows.nth(1)).toContainText('Never active since joining');
  await expect(rows.nth(1)).toContainText('No mentor yet');
  await expect(page.locator('.ix-stat').filter({ hasText: 'Mentees gone quiet' })).toContainText('2');
});

test('test accounts are left off the Gone Quiet list; real names containing "test" are not', () => {
  const { isTestAccount } = require('../netlify/functions/_lib/quietMentees');
  for (const n of ['Claude Test Minor', 'E2E Test Mentee', 'Eric_Test Live_Mentee_01']) expect(isTestAccount(n)).toBe(true);
  for (const n of ['Nathan John', 'Testimony Boateng', 'Contessa Mensah']) expect(isTestAccount(n)).toBe(false);
  const users = [mentee('t', { last_sign_in_at: daysAgo(90), user_metadata: { mentorship_role: 'mentee', full_name: 'Claude Test Student' } }), mentee('r', { last_sign_in_at: daysAgo(90) })];
  expect(findQuietMentees({ users, now: NOW }).map(m => m.id)).toEqual(['r']);
});
