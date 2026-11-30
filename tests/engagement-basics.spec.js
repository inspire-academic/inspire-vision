// Engagement basics (added 2026-11-30): the mentor weekly email now also
// flags mentees who haven't been active themselves, with a one-click
// "Send a check-in"; and a new weekly summary email for the programme lead.
// Pure builders only, plus the mentor-portal deep link in a browser.
const { test, expect } = require('@playwright/test');
const { buildMentorDigest, buildMentorEmail, checkInUrl } = require('../netlify/functions/notify-mentor-staleness');
const { buildAdminSummary, buildAdminEmail } = require('../netlify/functions/notify-admin-weekly');

const NOW = Date.parse('2026-11-30T08:00:00Z');
const ago = d => new Date(NOW - d * 864e5).toISOString();
const mentee = (id, name, extra = {}) => ({ id, created_at: ago(200), user_metadata: { mentorship_role: 'mentee', full_name: name }, ...extra });

test.describe('mentor weekly email', () => {
  const assignments = [
    { mentor_id: 'm1', student_id: 'e', student_name: 'Elisha A' },
    { mentor_id: 'm1', student_id: 'k', student_name: 'Kofi B' },
    { mentor_id: 'm2', student_id: 'r', student_name: 'Rita C' },
  ];
  const users = [mentee('e', 'Elisha A', { last_sign_in_at: ago(85) }), mentee('k', 'Kofi B', { last_sign_in_at: ago(2) }), mentee('r', 'Rita C', { last_sign_in_at: ago(3) })];

  test('a mentor message no longer hides a mentee who never came back', () => {
    // Mentor messaged Elisha today (contact "green"), but Elisha hasn't been active for 79 days.
    const digest = buildMentorDigest({
      assignments, users, now: NOW,
      messages: [{ student_id: 'e', created_at: ago(0) }, { student_id: 'k', created_at: ago(1) }, { student_id: 'r', created_at: ago(1) }],
      sessions: [], checkins: [], activity: [{ student_id: 'e', at: ago(79) }],
    });
    expect([...digest.keys()]).toEqual(['m1']);
    expect(digest.get('m1')).toEqual([{ studentId: 'e', name: 'Elisha A', health: 'green', daysInactive: 79 }]);
  });

  test('contact gone quiet still flags, most urgent first', () => {
    const digest = buildMentorDigest({ assignments, users, now: NOW, sessions: [], checkins: [], activity: [],
      messages: [{ student_id: 'k', created_at: ago(20) }] });
    expect(digest.get('m1').map(m => [m.name, m.health])).toEqual([['Elisha A', 'red'], ['Kofi B', 'amber']]);
    expect(digest.get('m2')).toEqual([{ studentId: 'r', name: 'Rita C', health: 'red', daysInactive: null }]);
  });

  test('email: CIC layout, reason in plain words, a check-in link per mentee', () => {
    const { subject, html } = buildMentorEmail({ mentorName: 'Eric Appiah', mentees: [{ studentId: 'e', name: 'Elisha <A>', health: 'red', daysInactive: 79 }] });
    expect(subject).toBe('1 of your mentees could use a check-in'.replace('mentees', 'mentee'));
    expect(html).toContain('Hi Eric,');
    expect(html).toContain('Elisha &lt;A&gt;');
    expect(html).toContain('hasn’t been on Inspire for 79 days; no session or message for over a month');
    expect(html).toContain('mentee-detail.html?student=e&amp;tab=message&amp;template=missed');
    expect(checkInUrl('a b')).toContain('student=a%20b');
  });
});

test.describe('programme-lead weekly summary', () => {
  const base = {
    now: NOW,
    users: [
      mentee('e', 'Elisha A', { last_sign_in_at: ago(85) }),
      mentee('k', 'Kweku Appiah', { created_at: ago(51), last_sign_in_at: ago(51) }),
      mentee('t', 'Claude Test Student', { last_sign_in_at: ago(128) }),
      mentee('n', 'New Mentee', { created_at: ago(2), last_sign_in_at: ago(2) }),
    ],
    activity: [{ student_id: 'e', at: ago(79) }],
    assignments: [{ student_id: 'e', mentor_name: 'Eric Appiah' }, { student_id: 't', mentor_name: 'Eric Appiah' }],
    stages: [{ student_id: 'e', stage: 'explore', status: 'ready_for_review', marked_ready_at: ago(79) }, { student_id: 't', stage: 'review', status: 'ready_for_review', marked_ready_at: ago(100) }],
    applications: [{ mentor_id: 'l', full_name: 'Lordina Owusu', status: 'approved', created_at: ago(8) }, { mentor_id: 'x', full_name: 'Eric Appiah', status: 'approved', created_at: ago(300) }, { mentor_id: 'p', full_name: 'Pat Q', status: 'pending_review', created_at: ago(3) }],
    safeguarding: [{ mentor_id: 'x', status: 'passed' }],
    helpRequests: [{ status: 'new', category: 'urgent' }, { status: 'resolved', category: 'general' }],
  };

  test('collects reviews waiting, quiet mentees, unpaired mentees, mentor actions; test accounts left out', () => {
    const s = buildAdminSummary(base);
    expect(s.waitingReview).toEqual([{ name: 'Elisha A', stage: 'Explore', mentor: 'Eric Appiah', days: 79, studentId: 'e' }]);
    expect(s.quiet.map(m => m.name)).toEqual(['Elisha A', 'Kweku Appiah']);
    expect(s.noMentor.map(m => m.name)).toEqual(['Kweku Appiah', 'New Mentee']);
    expect(s.mentorsToReview).toEqual([{ name: 'Pat Q', days: 3 }]);
    expect(s.mentorsNeedingCheck).toEqual([{ name: 'Lordina Owusu' }]);
    expect(s.newSignups).toEqual([{ name: 'New Mentee', role: 'mentee' }]);
    expect(s.help).toEqual({ open: 1, urgent: 1 });
  });

  test('email lists each section and links to the admin tools', () => {
    const { subject, html } = buildAdminEmail(buildAdminSummary(base), NOW);
    expect(subject).toMatch(/^Mentorship this week: \d+ things to look at$/);
    for (const t of ['Help requests: 1 open, 1 urgent', 'Waiting for a mentor’s review', 'Explore, waiting 79 days', 'Gone quiet (30+ days)', 'Waiting for a mentor', 'Lordina Owusu</strong>: approved, but can’t be paired', 'New this week', '/mentorship/admin/matching.html'])
      expect(html).toContain(t);
    expect(html).not.toContain('Claude Test');
  });

  test('all clear still sends a short note', () => {
    const { subject, html } = buildAdminEmail(buildAdminSummary({ ...base, users: [mentee('k', 'Kofi', { last_sign_in_at: ago(1) })], activity: [], assignments: [{ student_id: 'k', mentor_name: 'Eric' }], stages: [], applications: [], helpRequests: [] }), NOW);
    expect(subject).toBe('Mentorship this week: all clear');
    expect(html).toContain('Nothing needs you this week');
  });
});

test('email link opens the mentee’s Send a Nudge tab with the "we’ve missed you" message ready', async ({ page }) => {
  const SB = 'https://ygtsrdwoikqnrbexjrtl.supabase.co';
  const USER = { id: 'm1', aud: 'authenticated', role: 'authenticated', email: 'mentor@example.invalid', user_metadata: { full_name: 'Sam Mentor', mentorship_role: 'mentor', mentor_status: 'approved' } };
  const session = { access_token: 'fake.jwt.token', refresh_token: 'r', token_type: 'bearer', expires_in: 3600, expires_at: Math.floor(Date.now() / 1000) + 3600, user: USER };
  await page.addInitScript((s) => localStorage.setItem('sb-ygtsrdwoikqnrbexjrtl-auth-token', s), JSON.stringify(session));
  await page.route(`${SB}/**`, (route) => {
    const req = route.request(); const u = new URL(req.url());
    if (u.pathname.startsWith('/auth/v1/user')) return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(USER) });
    if (u.pathname.startsWith('/auth/v1/')) return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(session) });
    const t = u.pathname.split('/rest/v1/')[1] || '';
    const one = (req.headers()['accept'] || '').includes('vnd.pgrst.object');
    if (t === 'mentor_applications') return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(one ? { status: 'approved' } : [{ status: 'approved' }]) });
    if (t === 'mentor_assignments') {
      const row = { id: 'a1', mentor_id: 'm1', student_id: 's1', student_name: 'Elisha Appiah', status: 'active', assigned_at: ago(100) };
      return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(one ? row : [row]) });
    }
    if (one) return route.fulfill({ status: 406, contentType: 'application/json', body: '{"code":"PGRST116"}' });
    return route.fulfill({ status: 200, contentType: 'application/json', headers: { 'content-range': '0-0/0' }, body: '[]' });
  });
  await page.goto('/mentorship/mentor-portal/mentee-detail.html?student=s1&tab=message&template=missed');
  await expect(page.locator('#section-message')).toBeVisible();
  await expect(page.locator('#messageBody')).toHaveValue(/^Hi Elisha! It's been a little while/);
  await expect(page.getByRole('button', { name: /We’ve missed you/ })).toBeVisible();
});
