// Account menu shows the sign-in email and lets people change their name;
// mentors can get a parent report link from the journey review page
// (added 2026-12-06). Supabase and the Netlify Functions are stubbed, so
// nothing real is read or changed.
const { test, expect } = require('@playwright/test');
const { planNameSync } = require('../netlify/functions/update-display-name');

const SB = 'https://ygtsrdwoikqnrbexjrtl.supabase.co';
const STORAGE_KEY = 'sb-ygtsrdwoikqnrbexjrtl-auth-token';
const STUDENT_ID = '00000000-0000-4000-8000-0000000000aa';
const MENTOR = {
  id: '00000000-0000-4000-8000-0000000000bb', aud: 'authenticated', role: 'authenticated', email: 'test-mentor@example.invalid',
  user_metadata: { full_name: 'Test Mentor', mentorship_role: 'mentor', mentor_status: 'approved' },
};
const MENTEE = {
  id: STUDENT_ID, aud: 'authenticated', role: 'authenticated', email: 'amara@example.invalid',
  user_metadata: { full_name: 'Amara Mensah', mentorship_role: 'mentee', onboarding_complete: true },
};
const ASSIGNMENT = { id: 'as-1', mentor_id: MENTOR.id, student_id: STUDENT_ID, student_name: 'Sam Sample', status: 'active' };

async function signIn(page, user) {
  let current = JSON.parse(JSON.stringify(user));
  const calls = { userUpdates: [], sync: [], parentLink: [] };
  const session = { access_token: 'fake.jwt.token', refresh_token: 'r', token_type: 'bearer', expires_in: 3600, expires_at: Math.floor(Date.now() / 1000) + 3600, user };
  await page.addInitScript(([k, v]) => { localStorage.setItem(k, v); localStorage.setItem('iv-palette-hint-seen', '1'); }, [STORAGE_KEY, JSON.stringify(session)]);
  await page.route(`${SB}/**`, (route) => {
    const req = route.request(); const u = new URL(req.url());
    if (u.pathname === '/auth/v1/user' && req.method() === 'PUT') {
      const body = JSON.parse(req.postData() || '{}');
      calls.userUpdates.push(body);
      current = { ...current, user_metadata: { ...current.user_metadata, ...(body.data || {}) } };
      return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(current) });
    }
    if (u.pathname === '/auth/v1/user') return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(current) });
    if (u.pathname.startsWith('/auth/v1/')) return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(session) });
    const table = u.pathname.split('/rest/v1/')[1];
    const one = (req.headers()['accept'] || '').includes('vnd.pgrst.object');
    const rows = table === 'mentor_assignments' && user === MENTOR ? [ASSIGNMENT] : [];
    if (one) return rows.length ? route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(rows[0]) }) : route.fulfill({ status: 406, contentType: 'application/json', body: '{"code":"PGRST116"}' });
    return route.fulfill({ status: 200, contentType: 'application/json', headers: { 'content-range': '0-0/0' }, body: JSON.stringify(rows) });
  });
  await page.route('**/.netlify/functions/update-display-name', (route) => {
    calls.sync.push(route.request().headers()['authorization']);
    return route.fulfill({ status: 200, contentType: 'application/json', body: '{"ok":true,"failed":[]}' });
  });
  await page.route('**/.netlify/functions/vocation-parent-link', (route) => {
    calls.parentLink.push(JSON.parse(route.request().postData() || '{}'));
    return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ token: 't0k', url: 'https://www.inspirevision.org/mentorship/parent-report.html?token=t0k', emailSent: true }) });
  });
  return calls;
}

test('mentor account menu shows the sign-in email and saves a new name', async ({ page }) => {
  const calls = await signIn(page, MENTOR);
  await page.goto(`/mentorship/mentor-portal/vocation-review.html?student=${STUDENT_ID}`);
  await expect(page.locator('#menteeName')).toHaveText("Sam Sample's Journey");
  await page.locator('#topbarAvatar').click();
  const menu = page.locator('#profileDropdown');
  await expect(menu.locator('#profileDropdownName')).toHaveText('Test');
  await expect(menu.locator('#profileDropdownEmail')).toHaveText('test-mentor@example.invalid');
  await expect(menu.getByRole('link', { name: 'Change password' })).toBeVisible();
  await expect(menu.getByRole('button', { name: 'Sign out' })).toBeVisible();

  await menu.getByRole('button', { name: 'Edit my name' }).click();
  const input = menu.locator('#editNameInput');
  await expect(input).toHaveValue('Test Mentor');
  await input.fill('  Kofi   Mentor ');
  await menu.getByRole('button', { name: 'Save' }).click();
  await expect(menu.locator('.acct-status')).toHaveText('Saved.');
  expect(calls.userUpdates.map(b => b.data)).toEqual([{ full_name: 'Kofi Mentor' }]);
  expect(calls.sync).toEqual(['Bearer fake.jwt.token']);
  await expect(menu.locator('#profileDropdownName')).toHaveText('Kofi');
  await expect(page.locator('#topbarAvatar')).toHaveText('K');
  await expect(menu).toHaveClass(/show/); // stayed open while using the form
});

test('an empty name is refused without saving', async ({ page }) => {
  const calls = await signIn(page, MENTEE);
  await page.goto('/mentorship/dashboard/index.html');
  await page.locator('#topbarAvatar').click();
  const menu = page.locator('#profileDropdown');
  await expect(menu.locator('#profileDropdownEmail')).toHaveText('amara@example.invalid');
  await menu.getByRole('button', { name: 'Edit my name' }).click();
  await menu.locator('#editNameInput').fill(' ');
  await menu.getByRole('button', { name: 'Save' }).click();
  await expect(menu.locator('.acct-status')).toHaveText('Please enter your name.');
  expect(calls.userUpdates).toEqual([]);
  await menu.getByRole('button', { name: 'Cancel' }).click();
  await expect(menu.getByRole('button', { name: 'Edit my name' })).toBeVisible();
});

test('mentor gets a parent report link for this mentee from the review page', async ({ page }) => {
  const calls = await signIn(page, MENTOR);
  await page.goto(`/mentorship/mentor-portal/vocation-review.html?student=${STUDENT_ID}`);
  await expect(page.locator('#menteeName')).toHaveText("Sam Sample's Journey");
  await page.getByRole('button', { name: 'Parent report link' }).click();
  await expect(page.locator('#section-notes')).toHaveClass(/active/);
  await page.locator('#parentLinkEmail').fill('parent@example.invalid');
  await page.getByRole('button', { name: 'Get parent link' }).click();
  await expect(page.locator('#parentLinkText')).toHaveText('https://www.inspirevision.org/mentorship/parent-report.html?token=t0k');
  await expect(page.locator('#parentLinkOpen')).toHaveAttribute('href', /parent-report\.html\?token=t0k/);
  await expect(page.locator('#parentLinkStatus')).toHaveText('Link ready and emailed to parent@example.invalid.');
  expect(calls.parentLink).toEqual([{ studentId: STUDENT_ID, parentEmail: 'parent@example.invalid' }]);
});

test('name sync only touches the caller\'s own rows, using the saved name', () => {
  expect(planNameSync({ id: 'u1', user_metadata: { full_name: ' Ama   Owusu ' } })).toEqual([
    { table: 'mentor_assignments', set: { student_name: 'Ama Owusu' }, match: { student_id: 'u1' } },
    { table: 'mentor_assignments', set: { mentor_name: 'Ama Owusu' }, match: { mentor_id: 'u1' } },
    { table: 'mentor_applications', set: { full_name: 'Ama Owusu' }, match: { mentor_id: 'u1' } },
    { table: 'sessions', set: { mentor_name: 'Ama Owusu' }, match: { mentor_id: 'u1' } },
    { table: 'messages', set: { mentor_name: 'Ama Owusu' }, match: { mentor_id: 'u1' } },
  ]);
  expect(planNameSync({ id: 'u1', user_metadata: {} })).toEqual([]);
  expect(planNameSync(null)).toEqual([]);
});
