// Unit coverage for notify-stage-ready.js (added 2026-11-30): the mentor
// is emailed when a mentee marks a Vocation stage ready for review. Pure
// decision + email-building logic only — no live Supabase/Resend needed.
const { test, expect } = require('@playwright/test');
const { decideStageReadyEmail, buildStageReadyEmail } = require('../netlify/functions/notify-stage-ready');

const NOW = Date.parse('2026-11-30T12:00:00Z');
const minsAgo = n => new Date(NOW - n * 60000).toISOString();
const READY = { status: 'ready_for_review', marked_ready_at: minsAgo(1) };
const MENTOR = { mentor_id: 'm1', mentor_name: 'Eric', student_name: 'Elisha A' };

test.describe('notify-stage-ready — who gets emailed, and when', () => {
  test('a stage marked ready just now, with an active mentor, sends', () => {
    expect(decideStageReadyEmail({ stage: 'discover', progress: READY, assignment: MENTOR, now: NOW })).toEqual({ send: true });
  });
  test('unknown stage names are rejected', () => {
    expect(decideStageReadyEmail({ stage: 'hack', progress: READY, assignment: MENTOR, now: NOW }).send).toBe(false);
  });
  test('a stage that is not actually ready_for_review does not send (body is never trusted)', () => {
    for (const status of ['not_started', 'in_progress', 'mentor_reviewed', 'complete']) {
      expect(decideStageReadyEmail({ stage: 'explore', progress: { status, marked_ready_at: minsAgo(1) }, assignment: MENTOR, now: NOW }).send).toBe(false);
    }
    expect(decideStageReadyEmail({ stage: 'explore', progress: null, assignment: MENTOR, now: NOW }).send).toBe(false);
  });
  test('replaying the call later cannot re-send (only fresh mark-ready counts)', () => {
    expect(decideStageReadyEmail({ stage: 'review', progress: { status: 'ready_for_review', marked_ready_at: minsAgo(30) }, assignment: MENTOR, now: NOW }).send).toBe(false);
    expect(decideStageReadyEmail({ stage: 'review', progress: { status: 'ready_for_review', marked_ready_at: null }, assignment: MENTOR, now: NOW }).send).toBe(false);
  });
  test('no active mentor means nothing is sent, without an error', () => {
    const d = decideStageReadyEmail({ stage: 'discover', progress: READY, assignment: null, now: NOW });
    expect(d).toMatchObject({ send: false, status: 200 });
  });
  test('the email names the mentee and stage, links to the right tab, and escapes names', () => {
    const e = buildStageReadyEmail({ studentId: 'abc-123', studentName: 'Elisha <A>', mentorName: 'Eric', stage: 'discover' });
    expect(e.subject).toBe('Elisha <A> marked Discover ready for review');
    expect(e.html).toContain('Elisha &lt;A&gt;');
    expect(e.html).not.toContain('<A>');
    expect(e.html).toContain('vocation-review.html?student=abc-123&tab=discover');
    expect(buildStageReadyEmail({ studentId: 'x', studentName: 'S', mentorName: 'M', stage: 'discern' }).html).toContain('&tab=hypotheses');
  });
});

// In the browser: Mark Ready calls the function with the mentee's session,
// and a failing email call never stops the stage being marked ready.
const SB = 'https://ygtsrdwoikqnrbexjrtl.supabase.co';
const USER = { id: '00000000-0000-4000-8000-000000000001', aud: 'authenticated', role: 'authenticated', email: 'test-mentee@example.invalid', user_metadata: { full_name: 'Test Mentee' } };
async function openDiscern(page, fnStatus) {
  const session = { access_token: 'fake.jwt.token', refresh_token: 'r', token_type: 'bearer', expires_in: 3600, expires_at: Math.floor(Date.now() / 1000) + 3600, user: USER };
  await page.addInitScript(([k, v]) => localStorage.setItem(k, v), ['sb-ygtsrdwoikqnrbexjrtl-auth-token', JSON.stringify(session)]);
  const calls = [];
  const patches = [];
  await page.route('**/.netlify/functions/notify-stage-ready', (route) => {
    calls.push({ auth: route.request().headers()['authorization'], body: route.request().postDataJSON() });
    return route.fulfill({ status: fnStatus, contentType: 'application/json', body: '{}' });
  });
  await page.route(`${SB}/**`, (route) => {
    const req = route.request();
    const p = new URL(req.url()).pathname;
    if (p.startsWith('/auth/v1/user')) return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(USER) });
    if (p.startsWith('/auth/v1/')) return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(session) });
    if (req.method() === 'PATCH' && p.endsWith('vocation_stage_progress')) patches.push(req.postDataJSON());
    if ((req.headers()['accept'] || '').includes('vnd.pgrst.object')) return route.fulfill({ status: 406, contentType: 'application/json', body: '{"code":"PGRST116"}' });
    return route.fulfill({ status: 200, contentType: 'application/json', body: '[]' });
  });
  await page.goto('/mentorship/dashboard/vocation/discern.html');
  await page.waitForTimeout(2000);
  return { calls, patches };
}

test.describe('Mark Ready → mentor email (browser)', () => {
  test('marking a stage ready calls notify-stage-ready with the mentee session', async ({ page }) => {
    const { calls, patches } = await openDiscern(page, 200);
    await page.click('#markReadyBtn');
    await expect.poll(() => calls.length).toBe(1);
    expect(calls[0]).toEqual({ auth: 'Bearer fake.jwt.token', body: { stage: 'discern' } });
    expect(patches.some(b => b.status === 'ready_for_review')).toBe(true);
  });
  test('if the email call fails, the stage is still marked ready and no error is shown', async ({ page }) => {
    const errors = [];
    page.on('pageerror', e => errors.push(e.message));
    const { calls, patches } = await openDiscern(page, 500);
    await page.click('#markReadyBtn');
    await expect.poll(() => calls.length).toBe(1);
    expect(patches.some(b => b.status === 'ready_for_review')).toBe(true);
    await expect(page.locator('#vocToast')).toHaveCount(0);
    expect(errors).toEqual([]);
  });
});
