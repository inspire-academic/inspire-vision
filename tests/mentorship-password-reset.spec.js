// Mentorship "forgot password" flow (added 2026-11-30):
//   login.html -> forgot-password.html -> email (mentorship-password-reset.js)
//   -> reset-password.html?token_hash=...&type=recovery -> login.html?reset=done
// Supabase and the email service are stubbed; nothing real is sent or changed.
const { test, expect } = require('@playwright/test');
const path = require('path');

const SB = 'https://ygtsrdwoikqnrbexjrtl.supabase.co';
const FN = path.join(__dirname, '..', 'netlify', 'functions', 'mentorship-password-reset.js');

// ── Server function, with Supabase admin + Resend replaced by fakes ──
function loadFunction({ user, linkError, sendError } = {}) {
  const calls = { generateLink: [], update: [], sent: [] };
  const adminPath = require.resolve(path.join(__dirname, '..', 'netlify', 'functions', '_lib', 'adminAuth.js'));
  const resendPath = require.resolve('resend', { paths: [path.dirname(FN)] });
  delete require.cache[FN];
  require.cache[adminPath] = { id: adminPath, filename: adminPath, loaded: true, exports: {
    getAdminClient: () => ({ auth: { admin: {
      generateLink: async (args) => { calls.generateLink.push(args); return linkError || !user ? { data: null, error: linkError || { message: 'User not found' } } : { data: { user, properties: { hashed_token: 'abc123hash' } }, error: null }; },
      updateUserById: async (id, attrs) => { calls.update.push({ id, attrs }); return { error: null }; },
    } } }),
  } };
  require.cache[resendPath] = { id: resendPath, filename: resendPath, loaded: true, exports: {
    Resend: function () { this.emails = { send: async (m) => { calls.sent.push(m); return sendError ? { error: sendError } : { data: { id: 'x' }, error: null }; } }; },
  } };
  const mod = require(FN);
  delete require.cache[adminPath]; delete require.cache[resendPath]; delete require.cache[FN];
  return { mod, calls };
}
const post = (body) => ({ httpMethod: 'POST', body: JSON.stringify(body) });
const ENV = { SUPABASE_SERVICE_ROLE_KEY: 'k', RESEND_API_KEY: 'r' };
const USER = { id: 'u1', email: 'amara@example.invalid', user_metadata: { full_name: 'Amara Mensah', mentorship_role: 'mentee' } };

test.describe('mentorship-password-reset function', () => {
  test.beforeEach(() => Object.assign(process.env, ENV));

  test('sends one Mentorship-branded email from the CIC, with a token_hash link to the Mentorship reset page', async () => {
    const { mod, calls } = loadFunction({ user: USER });
    const res = await mod.handler(post({ email: '  Amara@Example.invalid ' }));
    expect(res.statusCode).toBe(200);
    expect(calls.generateLink[0]).toEqual({ type: 'recovery', email: 'amara@example.invalid' });
    expect(calls.sent).toHaveLength(1);
    const m = calls.sent[0];
    expect(m.to).toBe('amara@example.invalid');
    expect(m.from).toBe('Inspire Centre CIC <noreply@inspireacademic.org>');
    expect(m.reply_to).toBe('inspirecenter_cic@inspireacademic.org');
    expect(m.subject).toBe('Reset your Inspire password');
    expect(m.html).toContain('https://inspirevision.org/mentorship/reset-password.html?token_hash=abc123hash&amp;type=recovery');
    expect(m.html).toContain('Hi Amara,');
    expect(m.html).not.toMatch(/GCSE|Tutoring Platform/);
    // remembers when it sent, keeping the rest of the profile
    expect(calls.update[0].attrs.user_metadata).toMatchObject({ full_name: 'Amara Mensah', mentorship_role: 'mentee' });
    expect(calls.update[0].attrs.user_metadata.mentorship_reset_sent_at).toBeTruthy();
  });

  test('unknown email gets the same answer and no email (no way to probe who has an account)', async () => {
    const known = await loadFunction({ user: USER }).mod.handler(post({ email: 'amara@example.invalid' }));
    const { mod, calls } = loadFunction({ user: null });
    const unknown = await mod.handler(post({ email: 'nobody@example.invalid' }));
    expect(unknown).toEqual(known);
    expect(calls.sent).toHaveLength(0);
  });

  test('at most one email a minute per account', async () => {
    const recent = { ...USER, user_metadata: { ...USER.user_metadata, mentorship_reset_sent_at: new Date(Date.now() - 20000).toISOString() } };
    const { mod, calls } = loadFunction({ user: recent });
    const res = await mod.handler(post({ email: 'amara@example.invalid' }));
    expect(res.statusCode).toBe(200);
    expect(calls.sent).toHaveLength(0);
    expect(mod.tooSoon({ user_metadata: { mentorship_reset_sent_at: new Date(Date.now() - 61000).toISOString() } })).toBe(false);
  });

  test('rejects bad input and non-POST', async () => {
    const { mod, calls } = loadFunction({ user: USER });
    expect((await mod.handler({ httpMethod: 'GET' })).statusCode).toBe(405);
    expect((await mod.handler(post({ email: 'not-an-email' }))).statusCode).toBe(400);
    expect((await mod.handler({ httpMethod: 'POST', body: '{' })).statusCode).toBe(400);
    expect(calls.generateLink).toHaveLength(0);
  });

  test('email the link safely even if a name contains HTML', async () => {
    const { mod } = loadFunction();
    const { html } = mod.buildResetEmail({ fullName: '<b>Eve</b>', url: mod.resetUrl('t') });
    expect(html).toContain('Hi &lt;b&gt;Eve&lt;/b&gt;,');
  });
});

// ── Pages in the browser ──
async function stubSupabase(page, { verifyOk = true } = {}) {
  const calls = { verify: 0, update: [], logout: 0 };
  const user = { id: 'u1', aud: 'authenticated', role: 'authenticated', email: 'amara@example.invalid', user_metadata: { mentorship_role: 'mentee' } };
  await page.route(`${SB}/**`, async (route) => {
    const req = route.request(); const u = new URL(req.url());
    if (u.pathname === '/auth/v1/verify') {
      calls.verify++;
      if (!verifyOk) return route.fulfill({ status: 403, contentType: 'application/json', body: JSON.stringify({ code: 403, error_code: 'otp_expired', msg: 'Email link is invalid or has expired' }) });
      return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ access_token: 'a.b.c', refresh_token: 'r', token_type: 'bearer', expires_in: 3600, expires_at: Math.floor(Date.now() / 1000) + 3600, user }) });
    }
    if (u.pathname === '/auth/v1/user' && req.method() === 'PUT') { calls.update.push(JSON.parse(req.postData() || '{}')); return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(user) }); }
    if (u.pathname === '/auth/v1/logout') { calls.logout++; return route.fulfill({ status: 204, body: '' }); }
    if (u.pathname.startsWith('/auth/v1/user')) return route.fulfill({ status: 401, contentType: 'application/json', body: '{"msg":"no session"}' });
    return route.fulfill({ status: 200, contentType: 'application/json', body: '[]' });
  });
  return calls;
}

test('sign-in page: show/hide password and a Forgot password link that carries the email over', async ({ page }) => {
  await stubSupabase(page);
  await page.goto('/mentorship/login.html');
  const pw = page.locator('#password');
  await pw.fill('Secret123');
  const eye = page.getByRole('button', { name: 'Show password' });
  await eye.click();
  await expect(pw).toHaveAttribute('type', 'text');
  await expect(page.getByRole('button', { name: 'Hide password' })).toHaveAttribute('aria-pressed', 'true');
  await page.getByRole('button', { name: 'Hide password' }).click();
  await expect(pw).toHaveAttribute('type', 'password');

  await page.locator('#email').fill('amara@example.invalid');
  await page.getByRole('link', { name: 'Forgot password?' }).click();
  await expect(page).toHaveURL(/forgot-password\.html$/);
  await expect(page.locator('#email')).toHaveValue('amara@example.invalid');
});

test('sign-up and mentor application pages have show/hide on both password boxes', async ({ page }) => {
  for (const pg of ['join.html', 'mentors.html']) {
    await page.goto('/mentorship/' + pg);
    await expect(page.getByRole('button', { name: 'Show password' })).toHaveCount(2);
  }
});

test('forgot-password page sends the request and shows "check your email"', async ({ page }) => {
  let sent = null;
  await page.route('**/.netlify/functions/mentorship-password-reset', (r) => { sent = JSON.parse(r.request().postData()); return r.fulfill({ status: 200, contentType: 'application/json', body: '{"ok":true}' }); });
  await page.goto('/mentorship/forgot-password.html');
  await page.locator('#email').fill('nope');
  await page.getByRole('button', { name: 'Send reset link' }).click();
  await expect(page.locator('#authMsg')).toContainText('valid email');
  await page.locator('#email').fill('amara@example.invalid');
  await page.getByRole('button', { name: 'Send reset link' }).click();
  await expect(page.getByText('Check your email')).toBeVisible();
  await expect(page.locator('#sentTo')).toHaveText('amara@example.invalid');
  expect(sent).toEqual({ email: 'amara@example.invalid' });
});

test('reset page: link is only used on click, then the new password is saved and they go back to sign in', async ({ page }) => {
  const calls = await stubSupabase(page);
  await page.goto('/mentorship/reset-password.html?token_hash=abc123hash&type=recovery');
  await expect(page).toHaveURL(/reset-password\.html$/); // token cleared from the address bar
  await expect(page.getByRole('button', { name: 'Continue' })).toBeVisible();
  await page.waitForTimeout(500);
  expect(calls.verify).toBe(0); // opening the link alone doesn't use the token

  await page.getByRole('button', { name: 'Continue' }).click();
  await expect(page.locator('#formCard')).toBeVisible();
  expect(calls.verify).toBe(1);

  await page.locator('#pw1').fill('NewPass123');
  await expect(page.locator('#reqLen')).toHaveClass(/met/);
  await expect(page.locator('#reqUpper')).toHaveClass(/met/);
  await expect(page.locator('#reqNum')).toHaveClass(/met/);
  await expect(page.getByRole('button', { name: 'Show password' })).toHaveCount(2);
  await page.locator('#pw2').fill('NewPass124');
  await page.getByRole('button', { name: 'Save new password' }).click();
  await expect(page.locator('#formMsg')).toContainText('don’t match');
  expect(calls.update).toHaveLength(0);

  await page.locator('#pw2').fill('NewPass123');
  await page.getByRole('button', { name: 'Save new password' }).click();
  await expect(page).toHaveURL(/login\.html\?reset=done$/);
  await expect(page.locator('#authMsg')).toContainText('Your password has been changed');
  expect(calls.update).toHaveLength(1);
  expect(calls.update[0].password).toBe('NewPass123');
  expect(calls.logout).toBe(1);
});

test('reset page: an expired or used link says so and offers a new one', async ({ page }) => {
  await stubSupabase(page, { verifyOk: false });
  await page.goto('/mentorship/reset-password.html?token_hash=old&type=recovery');
  await page.getByRole('button', { name: 'Continue' }).click();
  await expect(page.getByText('This link has expired')).toBeVisible();
  await expect(page.getByRole('link', { name: 'Send me a new link' })).toHaveAttribute('href', '/mentorship/forgot-password.html');
});

test('reset page opened with no token goes straight to the expired message', async ({ page }) => {
  await stubSupabase(page);
  await page.goto('/mentorship/reset-password.html');
  await expect(page.getByText('This link has expired')).toBeVisible();
});

test('passwords shorter than 8 characters are refused', async ({ page }) => {
  const calls = await stubSupabase(page);
  await page.goto('/mentorship/reset-password.html?token_hash=abc&type=recovery');
  await page.getByRole('button', { name: 'Continue' }).click();
  await page.locator('#pw1').fill('Short1');
  await page.locator('#pw2').fill('Short1');
  await page.getByRole('button', { name: 'Save new password' }).click();
  await expect(page.locator('#formMsg')).toContainText('at least 8');
  expect(calls.update).toHaveLength(0);
});
