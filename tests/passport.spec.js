// Skills & Character Passport (added 2026-12-01): shared logic, the
// mentee's page, the mentor's Passport tab, the weekly mentor email and
// the trust rules in the v25 migration. Supabase is mocked throughout.
const { test, expect } = require('@playwright/test');
const fs = require('fs');
const path = require('path');
const P = require('../mentorship/js/passport.js');
const { buildMentorDigest, buildMentorEmail } = require('../netlify/functions/notify-mentor-staleness');

const SB = 'https://ygtsrdwoikqnrbexjrtl.supabase.co';

test.describe('shared Passport logic', () => {
  test('validateEntry: requires kind, title and a description; checks hours, dates and strengths', () => {
    expect(P.validateEntry({}).errors).toMatchObject({ kind: expect.any(String), title: expect.any(String), description: expect.any(String) });
    const ok = P.validateEntry({ kind: 'volunteering', title: ' Food bank ', description: 'Sorted donations', hours: '4', happened_on: '2026-11-07' }, '2026-12-01');
    expect(ok.ok).toBe(true);
    expect(ok.value).toEqual({ kind: 'volunteering', title: 'Food bank', description: 'Sorted donations', happened_on: '2026-11-07', hours: 4, strength: null });
    expect(P.validateEntry({ kind: 'volunteering', title: 'x', description: 'y', hours: '-2' }).errors.hours).toBeTruthy();
    expect(P.validateEntry({ kind: 'project', title: 'x', description: 'y', happened_on: '2027-01-01' }, '2026-12-01').errors.happened_on).toMatch(/future/);
    expect(P.validateEntry({ kind: 'character', title: 'x', description: 'y' }).errors.strength).toBeTruthy();
    expect(P.validateEntry({ kind: 'character', title: 'x', description: 'y', strength: 'resilience' }).ok).toBe(true);
    // Automatic kinds can't be added by hand.
    expect(P.validateEntry({ kind: 'goal', title: 'x', description: 'y' }).errors.kind).toBeTruthy();
    // Hours only kept for volunteering; strength only for character.
    expect(P.validateEntry({ kind: 'project', title: 'x', description: 'y', hours: '3', strength: 'faith' }).value).toMatchObject({ hours: null, strength: null });
  });

  test('buildPassport: completed goals and reviewed stages are automatic; unconfirmed entries left out of the download', () => {
    const data = {
      goals: [{ id: 'g1', title: 'Read 6 books', status: 'completed', updated_at: '2026-11-20T10:00:00Z' }, { id: 'g2', title: 'Still going', status: 'active' }],
      stages: [{ stage: 'discover', status: 'mentor_reviewed', mentor_reviewed_at: '2026-10-01T00:00:00Z' }, { stage: 'explore', status: 'ready_for_review' }],
      entries: [
        { id: 'e1', kind: 'volunteering', title: 'Food bank', status: 'confirmed', hours: '4.0', happened_on: '2026-11-07' },
        { id: 'e2', kind: 'leadership', title: 'Debate captain', status: 'pending', created_at: '2026-11-30T00:00:00Z' },
        { id: 'e3', kind: 'project', title: 'Website', status: 'returned', mentor_note: 'Add dates' },
      ],
    };
    const all = P.buildPassport(data);
    expect(all.sections.map(s => s.kind)).toEqual(['goal', 'vocation', 'volunteering', 'leadership', 'project']);
    expect(all.sections[1].items[0].title).toBe('Completed the Discover stage of Vocation & Life Pathways');
    expect(all.counts).toEqual({ confirmed: 3, pending: 1, returned: 1, volunteeringHours: 4 });
    const download = P.buildPassport(data, { confirmedOnly: true });
    expect(download.sections.map(s => s.kind)).toEqual(['goal', 'vocation', 'volunteering']);
  });
});

test.describe('reference letter draft', () => {
  const passport = P.buildPassport({
    goals: [{ id: 'g1', title: 'Read 6 books this term', status: 'completed', updated_at: '2026-11-20' }],
    stages: [{ stage: 'discover', status: 'mentor_reviewed', mentor_reviewed_at: '2026-10-01' }, { stage: 'explore', status: 'mentor_reviewed', mentor_reviewed_at: '2026-11-01' }],
    entries: [
      { id: 'e1', kind: 'volunteering', title: 'Food bank volunteer', status: 'confirmed', hours: 12 },
      { id: 'e2', kind: 'character', title: 'Kept going after a bad maths mock', strength: 'resilience', status: 'confirmed' },
      { id: 'e3', kind: 'project', title: 'Not yet confirmed', status: 'pending' },
    ],
  }, { confirmedOnly: true });

  test('built from confirmed entries only, with prompts for what only the mentor knows', () => {
    const text = P.draftReferenceLetter({ menteeName: 'Ama Mensah', mentorName: 'Sam Mentor', since: '2026-09-01', purpose: 'university', passport });
    expect(text).toContain('I am pleased to write in support of Ama Mensah’s university application.');
    expect(text).toContain('since September 2026');
    expect(text).toContain('Ama has shown real resilience. For example: “Kept going after a bad maths mock”.');
    expect(text).toContain('Ama has given 12 hours of volunteering, including “Food bank volunteer”.');
    expect(text).toContain('has set and completed a personal goal: “Read 6 books this term”.');
    expect(text).toContain('completed the Discover and Explore stages of Vocation & Life Pathways');
    expect(text).toContain('[Say in your own words why Ama would do well at university.]');
    expect(text).toMatch(/Sam Mentor\nVolunteer Mentor, Inspire Mentorship\nInspire Centre CIC$/);
    expect(text).not.toContain('Not yet confirmed');
  });

  test('an empty Passport still gives a usable skeleton', () => {
    const text = P.draftReferenceLetter({ menteeName: 'Kofi', passport: P.buildPassport({}), purpose: 'dofe' });
    expect(text).toContain('in support of Kofi for the Duke of Edinburgh Award');
    expect(text).toContain('[month and year]');
    expect(text).toContain('[Describe one or two of Kofi’s strengths');
    expect(text).toContain('[your name]');
  });
});

test.describe('database trust rules (v25 migration)', () => {
  const sql = fs.readFileSync(path.join(__dirname, '../supabase/mentorship_schema_v25_skills_passport.sql'), 'utf8');
  test('a mentee can only ever write pending entries, and only mentors confirm through the RPC', () => {
    const insert = sql.match(/CREATE POLICY "Students add own passport entries as pending"[\s\S]*?;/)[0];
    expect(insert).toMatch(/status = 'pending'/);
    expect(insert).toMatch(/reviewed_by IS NULL/);
    const update = sql.match(/CREATE POLICY "Students edit own unconfirmed passport entries"[\s\S]*?;/)[0];
    expect(update).toMatch(/USING \(auth\.uid\(\) = student_id AND status IN \('pending','returned'\)\)/);
    expect(update).toMatch(/WITH CHECK[\s\S]*status = 'pending'/);
    // No mentor UPDATE policy: confirmation only via the SECURITY DEFINER function.
    expect(sql).not.toMatch(/Mentors[^"]*"\s*ON mentorship\.passport_entries FOR UPDATE/);
    const fn = sql.match(/CREATE OR REPLACE FUNCTION mentorship\.review_passport_entry[\s\S]*?\$\$;/)[0];
    expect(fn).toMatch(/SECURITY DEFINER/);
    expect(fn).toMatch(/a\.mentor_id = auth\.uid\(\) AND a\.student_id = e\.student_id AND a\.status = 'active'/);
    expect(fn).toMatch(/e\.status <> 'pending'/);
    expect(sql).toMatch(/REVOKE ALL ON FUNCTION mentorship\.review_passport_entry\(uuid, text, text\) FROM PUBLIC, anon/);
  });
});

test('every mentee sidebar links to My Passport', () => {
  const root = path.join(__dirname, '../mentorship');
  for (const f of ['dashboard/index.html', 'dashboard/goals.html', 'dashboard/journal.html', 'dashboard/mentor.html', 'journey.html', 'dashboard/passport.html']) {
    const html = fs.readFileSync(path.join(root, f), 'utf8');
    expect(html, f).toMatch(/href="\/mentorship\/dashboard\/passport\.html">[\s\S]*?My Passport/);
    expect(html, f).not.toMatch(/>\s*Achievements\s*</);
  }
});

test.describe('weekly mentor email', () => {
  const assignments = [{ mentor_id: 'm1', student_id: 's1', student_name: 'Ama Mensah' }];
  const NOW = Date.parse('2026-12-07T08:00:00Z');
  const recent = new Date(NOW - 2 * 864e5).toISOString();
  const users = [{ id: 's1', created_at: recent, last_sign_in_at: recent, user_metadata: { mentorship_role: 'mentee', full_name: 'Ama Mensah' } }];

  test('a mentee with nothing wrong but Passport entries waiting is listed, with a link to the Passport tab', () => {
    const digest = buildMentorDigest({ assignments, users, now: NOW, activity: [{ student_id: 's1', at: recent }],
      messages: [{ student_id: 's1', created_at: recent }], sessions: [], checkins: [],
      passportPending: [{ student_id: 's1' }, { student_id: 's1' }] });
    expect(digest.get('m1')).toEqual([{ studentId: 's1', name: 'Ama Mensah', health: 'green', daysInactive: null, passportWaiting: 2 }]);
    const { subject, html } = buildMentorEmail({ mentorName: 'Sam Mentor', mentees: digest.get('m1') });
    expect(subject).toBe('2 Passport entries waiting for you');
    expect(html).toContain('Skills &amp; Character Passport');
    expect(html).toContain('mentee-detail.html?student=s1&amp;tab=passport');
    expect(html).not.toContain('could use a word from you');
  });

  test('no Passport entries and nothing else: no email', () => {
    const digest = buildMentorDigest({ assignments, users, now: NOW, activity: [{ student_id: 's1', at: recent }],
      messages: [{ student_id: 's1', created_at: recent }], sessions: [], checkins: [] });
    expect(digest.size).toBe(0);
  });
});

// ── Browser tests with a mocked Supabase ────────────────────────
function mockSupabase(page, { user, tables, onWrite }) {
  const session = { access_token: 'fake.jwt.token', refresh_token: 'r', token_type: 'bearer', expires_in: 3600, expires_at: Math.floor(Date.now() / 1000) + 3600, user };
  return Promise.all([
    page.addInitScript((s) => { localStorage.setItem('sb-ygtsrdwoikqnrbexjrtl-auth-token', s); localStorage.setItem('iv-palette-hint-seen', '1'); }, JSON.stringify(session)),
    page.route(`${SB}/**`, async (route) => {
      const req = route.request(); const u = new URL(req.url());
      if (u.pathname.startsWith('/auth/v1/user')) return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(user) });
      if (u.pathname.startsWith('/auth/v1/')) return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(session) });
      const t = u.pathname.split('/rest/v1/')[1] || '';
      const one = (req.headers()['accept'] || '').includes('vnd.pgrst.object');
      if (req.method() !== 'GET') {
        const result = onWrite ? onWrite(t, req.method(), req.postDataJSON(), u) : null;
        return route.fulfill({ status: req.method() === 'POST' && !t.startsWith('rpc/') ? 201 : 200, contentType: 'application/json', body: JSON.stringify(result ?? []) });
      }
      const rows = tables[t];
      if (rows === undefined) return one ? route.fulfill({ status: 406, contentType: 'application/json', body: '{"code":"PGRST116"}' })
        : route.fulfill({ status: 200, contentType: 'application/json', headers: { 'content-range': '0-0/0' }, body: '[]' });
      const val = typeof rows === 'function' ? rows(u) : rows;
      return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(one ? (Array.isArray(val) ? val[0] : val) : val) });
    }),
  ]);
}

test('mentee page: shows automatic entries, validates, and sends a new entry as pending', async ({ page }) => {
  const MENTEE = { id: 's1', aud: 'authenticated', role: 'authenticated', email: 'mentee@example.invalid', user_metadata: { full_name: 'Ama Mensah', mentorship_role: 'mentee' } };
  const writes = [];
  let entries = [];
  await mockSupabase(page, {
    user: MENTEE,
    tables: {
      passport_entries: () => entries,
      goals: [{ id: 'g1', title: 'Read 6 books', status: 'completed', updated_at: '2026-11-20T10:00:00Z', created_at: '2026-09-01T00:00:00Z' }],
      vocation_stage_progress: [{ stage: 'discover', status: 'mentor_reviewed', mentor_reviewed_at: '2026-10-01T00:00:00Z' }],
    },
    onWrite: (t, method, body) => {
      writes.push({ t, method, body });
      if (t === 'passport_entries' && method === 'POST') entries = [{ id: 'e1', created_at: '2026-12-01T10:00:00Z', ...body }];
      return null;
    },
  });
  await page.goto('/mentorship/dashboard/passport.html');
  await expect(page.locator('.nav-item.active')).toHaveText(/My Passport/);
  await expect(page.getByText('Read 6 books')).toBeVisible();
  await expect(page.getByText('Completed the Discover stage of Vocation & Life Pathways')).toBeVisible();
  await expect(page.locator('#ppStats')).toContainText('2on your Passport');
  // Automatic items aren't "confirmed by your mentor" (a goal never is).
  await expect(page.locator('[data-entry="goal-g1"] .pp-status')).toHaveText('On your Passport');

  await page.getByRole('button', { name: '+ Add an entry' }).click();
  await page.getByRole('button', { name: 'Send to my mentor' }).click();
  await expect(page.locator('#err-kind')).toHaveText('Choose what kind of entry this is.');
  expect(writes).toEqual([]);

  await page.getByRole('radio', { name: /Volunteering/ }).click();
  await expect(page.locator('#hoursField')).toBeVisible();
  await expect(page.locator('#descriptionLabel')).toHaveText('Where did you volunteer, and what did you do?');
  await page.fill('#entryTitle', 'Food bank');
  await page.fill('#entryDescription', 'Sorted donations on Saturdays');
  await page.fill('#entryHours', '4');
  await page.getByRole('button', { name: 'Send to my mentor' }).click();

  await expect(page.getByText('Sent to your mentor.')).toBeVisible();
  const insert = writes.find(w => w.t === 'passport_entries' && w.method === 'POST');
  expect(insert.body).toMatchObject({ student_id: 's1', kind: 'volunteering', title: 'Food bank', hours: 4, status: 'pending', reviewed_by: null });
  await expect(page.locator('[data-entry="e1"] .pp-status')).toHaveText('Waiting for your mentor');
});

test('mentee page: a returned entry shows the mentor note and can be resubmitted', async ({ page }) => {
  const MENTEE = { id: 's1', aud: 'authenticated', role: 'authenticated', email: 'mentee@example.invalid', user_metadata: { full_name: 'Ama Mensah', mentorship_role: 'mentee' } };
  const writes = [];
  await mockSupabase(page, {
    user: MENTEE,
    tables: { passport_entries: [{ id: 'e3', kind: 'project', title: 'Website', description: 'For my aunt', status: 'returned', mentor_note: 'Can you add the dates?', created_at: '2026-11-25T00:00:00Z' }], goals: [], vocation_stage_progress: [] },
    onWrite: (t, method, body, u) => { writes.push({ t, method, body, q: u.search }); return null; },
  });
  await page.goto('/mentorship/dashboard/passport.html');
  await expect(page.getByText('Your mentor says: Can you add the dates?')).toBeVisible();
  await page.getByRole('button', { name: 'Edit and send again' }).click();
  await page.fill('#entryDate', '2026-11-01');
  await page.getByRole('button', { name: 'Send to my mentor again' }).click();
  await expect.poll(() => writes.length).toBe(1);
  expect(writes[0]).toMatchObject({ t: 'passport_entries', method: 'PATCH', body: { status: 'pending', happened_on: '2026-11-01', mentor_note: null, reviewed_by: null } });
  expect(writes[0].q).toContain('id=eq.e3');
});

test('mentor tab: lists pending entries, confirms through the RPC, and needs a note to send back', async ({ page }) => {
  const MENTOR = { id: 'm1', aud: 'authenticated', role: 'authenticated', email: 'mentor@example.invalid', user_metadata: { full_name: 'Sam Mentor', mentorship_role: 'mentor', mentor_status: 'approved' } };
  const rpcs = [];
  await mockSupabase(page, {
    user: MENTOR,
    tables: {
      mentor_applications: [{ status: 'approved' }],
      mentor_assignments: [{ id: 'a1', mentor_id: 'm1', student_id: 's1', student_name: 'Ama Mensah', status: 'active', assigned_at: '2026-09-01T00:00:00Z', commitment_acknowledged_at: '2026-09-02T00:00:00Z' }],
      goals: [{ id: 'g1', title: 'Read 6 books', status: 'completed', updated_at: '2026-11-20T10:00:00Z' }],
      passport_entries: [
        { id: 'e1', student_id: 's1', kind: 'volunteering', title: 'Food bank', description: 'Sorted donations', hours: 4, status: 'pending', created_at: '2026-12-01T00:00:00Z' },
        { id: 'e2', student_id: 's1', kind: 'character', title: 'Kept going', description: 'After a bad mock', strength: 'resilience', status: 'pending', created_at: '2026-12-01T00:00:00Z' },
      ],
      vocation_stage_progress: [],
    },
    onWrite: (t, method, body) => { rpcs.push({ t, body }); return t.startsWith('rpc/') ? body.decision : null; },
  });
  await page.goto('/mentorship/mentor-portal/mentee-detail.html?student=s1&tab=passport');
  await expect(page.locator('#section-passport')).toBeVisible();
  await expect(page.locator('#passportTabCount')).toHaveText('2');
  await expect(page.locator('#passportConfirmed')).toContainText('Read 6 books');

  await page.locator('[data-passport="e1"]').getByRole('button', { name: 'Confirm' }).click();
  await expect.poll(() => rpcs.length).toBe(1);
  expect(rpcs[0]).toEqual({ t: 'rpc/review_passport_entry', body: { entry_id: 'e1', decision: 'confirmed', note: null } });
  await expect(page.locator('#passportConfirmed')).toContainText('Food bank');
  await expect(page.locator('#passportTabCount')).toHaveText('1');

  const card = page.locator('[data-passport="e2"]');
  await card.getByRole('button', { name: 'Send back' }).click();
  await card.getByRole('button', { name: 'Send back with this note' }).click();
  await expect(card.locator('[data-msg]')).toHaveText('Add a short note so they know what to change.');
  expect(rpcs.length).toBe(1);
  await card.locator('textarea').fill('Can you say which mock and what you changed?');
  await card.getByRole('button', { name: 'Send back with this note' }).click();
  await expect.poll(() => rpcs.length).toBe(2);
  expect(rpcs[1].body).toEqual({ entry_id: 'e2', decision: 'returned', note: 'Can you say which mock and what you changed?' });
  await expect(page.locator('#passportPending')).toContainText('Nothing waiting for you.');

  // Reference letter: drafted from what's now confirmed (Food bank included).
  await page.evaluate(() => { window.print = () => { window.__printed = true; }; });
  await page.getByRole('button', { name: 'Draft a reference letter' }).click();
  const letter = page.locator('#letterText');
  await expect(letter).toHaveValue(/I am pleased to write in support of Ama Mensah’s university application\./);
  await expect(letter).toHaveValue(/Ama has given 4 hours of volunteering, including “Food bank”\./);
  await expect(letter).toHaveValue(/Sam Mentor\nVolunteer Mentor/);
  await page.getByRole('button', { name: 'Download letter' }).click();
  await expect(page.locator('#letterMsg')).toHaveText('Replace or delete every [square-bracket] note before downloading.');
  expect(await page.evaluate(() => window.__printed)).toBeFalsy();
  await letter.fill('To whom it may concern,\n\nAma is <brilliant>.\n\nYours faithfully,\nSam Mentor');
  await page.getByRole('button', { name: 'Download letter' }).click();
  expect(await page.evaluate(() => window.__printed)).toBe(true);
  await expect(page.locator('#letterPrint .lp-body')).toHaveText('To whom it may concern,\n\nAma is <brilliant>.\n\nYours faithfully,\nSam Mentor');
  await expect(page.locator('#letterPrint')).toContainText('company number 17401026');
});
