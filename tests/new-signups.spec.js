// New sign-up alerts + mentee welcome (added 2026-12-01). Pure planner and
// email builders only — the scheduled handler talks to live Supabase/Resend.
const { test, expect } = require('@playwright/test');
const { planSignupEmails, buildAlertEmail, buildWelcomeEmail, START } = require('../netlify/functions/notify-new-signups');

const NOW = Date.parse('2026-12-01T12:00:00Z');
const at = h => new Date(NOW - h * 36e5).toISOString();
const user = (id, meta = {}, extra = {}) => ({ id, email: `${id}@example.invalid`, created_at: at(1), user_metadata: meta, app_metadata: {}, ...extra });

test('plans an alert for every new account and a welcome for new mentees only', () => {
  const users = [
    user('mentee1', { full_name: 'Ama Mensah', mentorship_role: 'mentee' }),
    user('mentor1', { full_name: 'Lordina O', mentorship_role: 'mentor' }),
    user('faith1', { full_name: 'F', faith_member: true }),
    user('acad1', { full_name: 'Academic Kid' }),
  ];
  const { alerts, welcomes } = planSignupEmails({ users, now: NOW });
  expect(alerts.map(a => [a.user.id, a.kind])).toEqual([['mentee1', 'mentee'], ['mentor1', 'mentor'], ['faith1', 'faith'], ['acad1', 'other']]);
  expect(welcomes.map(w => w.user.id)).toEqual(['mentee1']);
});

test('never emails old accounts, and each account only once', () => {
  const users = [
    user('before-start', { mentorship_role: 'mentee' }, { created_at: new Date(START - 36e5).toISOString() }),
    user('alerted', { mentorship_role: 'mentee' }, { app_metadata: { signup_alert_sent_at: at(0.5), welcome_sent_at: at(0.5) } }),
    user('half', { mentorship_role: 'mentee' }, { app_metadata: { welcome_sent_at: at(0.5) } }),
  ];
  const { alerts, welcomes } = planSignupEmails({ users, now: NOW });
  expect(alerts.map(a => a.user.id)).toEqual(['half']);
  expect(welcomes).toEqual([]);
});

test('an existing (Academic) account that joins as a mentee today is welcomed', () => {
  const old = user('bridged', { mentorship_role: 'mentee', mentee_joined_at: at(0.2) }, { created_at: '2025-05-01T09:00:00Z' });
  const oldMentee = user('oldmentee', { mentorship_role: 'mentee' }, { created_at: '2026-09-01T09:00:00Z' });
  const { alerts, welcomes } = planSignupEmails({ users: [old, oldMentee], now: NOW });
  expect(alerts.map(a => a.user.id)).toEqual(['bridged']);
  expect(welcomes.map(w => w.user.id)).toEqual(['bridged']);
});

test('alert email: filterable subject, details, next step, names escaped', () => {
  const u = user('m', { full_name: 'Lordina <O>', mentorship_role: 'mentor', mentor_motivation: 'I love teaching' });
  const { subject, html } = buildAlertEmail({ user: u, kind: 'mentor', at: NOW });
  expect(subject).toBe('[Inspire sign-up] New mentor application: Lordina <O>');
  expect(html).toContain('Lordina &lt;O&gt;');
  expect(html).toContain('I love teaching');
  expect(html).toContain('/mentorship/admin/mentors.html');

  const mentee = buildAlertEmail({ user: user('k', { full_name: 'Kofi', mentorship_role: 'mentee', is_minor: true }), kind: 'mentee', at: NOW, welcomed: true });
  expect(mentee.subject).toBe('[Inspire sign-up] New Mentorship mentee: Kofi');
  expect(mentee.html).toContain('Sent from inspirecenter_cic@');
  expect(mentee.html).toContain('parent or guardian');
  expect(mentee.html).toContain('/mentorship/admin/matching.html');
});

test('welcome email: from Eric, next steps, guardian line only for under-18s', () => {
  const adult = buildWelcomeEmail({ user: user('a', { full_name: 'Ama Mensah', mentorship_role: 'mentee' }) });
  expect(adult.subject).toBe('Welcome to Inspire Mentorship');
  expect(adult.html).toContain('Hi Ama,');
  expect(adult.html).toContain('Eric Appiah');
  expect(adult.html).toContain('/mentorship/login.html');
  expect(adult.html).not.toContain('parent or guardian');
  const minor = buildWelcomeEmail({ user: user('b', { full_name: 'Kofi', mentorship_role: 'mentee', is_minor: true }) });
  expect(minor.html).toContain('parent or guardian');
});
