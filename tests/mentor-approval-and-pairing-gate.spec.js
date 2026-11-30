// Added 2026-11-30 after a real mentor finished training, was approved,
// and heard nothing — and Matching turned out to allow pairing a mentor
// with no safeguarding check on record. Pure-function coverage only; no
// live Supabase/Resend needed.
const { test, expect } = require('@playwright/test');
const { buildApprovalEmail } = require('../netlify/functions/admin-mentors');
const { mentorPairingBlockReason } = require('../netlify/functions/admin-matching');

test.describe('mentor approval email', () => {
  test('greets by first name, says approved, links to the Mentor Portal', () => {
    const e = buildApprovalEmail({ fullName: 'Lordina Owusu' });
    expect(e.subject).toContain('approved');
    expect(e.html).toContain('Hi Lordina,');
    expect(e.html).toContain('https://www.inspirevision.org/mentorship/mentor-portal/index.html');
    expect(e.html).toContain('DBS certificate number');
    expect(e.html).not.toMatch(/[|]/); // no leftover placeholders
    // Same CIC signature + legal footer as the Zoho signature
    expect(e.html).toContain('Inspire_vision_Logo1.png');
    expect(e.html).toContain('company number 17401026');
    expect(e.html).toContain('Inspire Centre is part of Inspire Vision');
  });
  test('escapes the name and copes with none', () => {
    expect(buildApprovalEmail({ fullName: '<b>x</b> y' }).html).not.toContain('<b>x</b>');
    expect(buildApprovalEmail({ fullName: '' }).html).toContain('Hi there,');
  });
});

test.describe('pairing gate — mentor must be approved and safeguarding-checked', () => {
  test('approved + passed can be paired', () => {
    expect(mentorPairingBlockReason({ applicationStatus: 'approved', safeguardingStatus: 'passed' })).toBeNull();
  });
  test('no safeguarding check on record blocks pairing', () => {
    for (const s of [undefined, null, 'not_started', 'in_progress', 'failed']) {
      expect(mentorPairingBlockReason({ applicationStatus: 'approved', safeguardingStatus: s })).toMatch(/safeguarding check/);
    }
  });
  test('an unapproved mentor is blocked even with a passed check', () => {
    for (const a of [undefined, 'pending_review', 'rejected']) {
      expect(mentorPairingBlockReason({ applicationStatus: a, safeguardingStatus: 'passed' })).toMatch(/approved/);
    }
  });
});

// Every email to mentors/mentees/parents goes out as Inspire Centre CIC with
// replies to the CIC's Zoho alias (2026-11-30). resend@3 only honours
// `reply_to` — `replyTo` is silently ignored — so check the exact key.
test.describe('mentorship emails send as Inspire Centre CIC', () => {
  const fs = require('fs');
  const path = require('path');
  const { MENTORSHIP_FROM, MENTORSHIP_REPLY_TO } = require('../netlify/functions/_lib/mentorshipEmail');
  const FILES = ['admin-mentors', 'notify-mentor-application', 'guardian-consent-request', 'guardian-consent-resend', 'notify-mentor-message',
    'notify-mentor-staleness', 'notify-stage-ready', 'vocation-parent-link', 'vocation-report-email'];
  test('shared sender and reply-to', () => {
    expect(MENTORSHIP_FROM).toBe('Inspire Centre CIC <noreply@inspireacademic.org>');
    expect(MENTORSHIP_REPLY_TO).toBe('inspirecenter_cic@inspireacademic.org');
  });
  for (const f of FILES) {
    test(`${f}.js uses them`, () => {
      const src = fs.readFileSync(path.join(__dirname, '..', 'netlify', 'functions', `${f}.js`), 'utf8');
      expect(src).toContain('from: MENTORSHIP_FROM');
      expect(src).toContain('reply_to: MENTORSHIP_REPLY_TO');
      expect(src).not.toContain('replyTo:');
      expect(src).not.toContain("'Inspire Mentorship <noreply");
    });
  }
});

// "Application received" email on mentor sign-up (2026-11-30).
test.describe('mentor application-received email', () => {
  const { decideApplicationEmail, buildApplicationEmail } = require('../netlify/functions/notify-mentor-application');
  const NOW = Date.parse('2026-11-30T12:00:00Z');
  const fresh = (meta = {}) => ({ email: 'new@example.invalid', created_at: new Date(NOW - 60000).toISOString(), user_metadata: { mentorship_role: 'mentor', full_name: 'New Mentor', ...meta } });
  test('a brand-new mentor applicant gets it', () => {
    expect(decideApplicationEmail({ user: fresh(), now: NOW })).toEqual({ send: true });
  });
  test('never twice, never for old accounts, mentees or missing accounts', () => {
    expect(decideApplicationEmail({ user: fresh({ application_ack_sent_at: '2026-11-30T11:59:00Z' }), now: NOW }).send).toBe(false);
    expect(decideApplicationEmail({ user: { ...fresh(), created_at: '2026-11-01T00:00:00Z' }, now: NOW }).send).toBe(false);
    expect(decideApplicationEmail({ user: fresh({ mentorship_role: 'mentee' }), now: NOW }).send).toBe(false);
    expect(decideApplicationEmail({ user: null, now: NOW }).send).toBe(false);
  });
  test('explains next steps, in the CIC layout', () => {
    const e = buildApplicationEmail({ fullName: 'New Mentor' });
    expect(e.subject).toBe('Thank you for applying to mentor with Inspire');
    expect(e.html).toContain('Hi New,');
    expect(e.html).toContain('five short modules');
    expect(e.html).toContain('https://www.inspirevision.org/mentorship/login.html');
    expect(e.html).toContain('DBS');
    expect(e.html).toContain('company number 17401026');
  });
});

// The sign-up page asks for the email after a successful sign-up — and a
// failing email never breaks the sign-up itself.
test.describe('mentor sign-up page triggers the email', () => {
  const SB = 'https://ygtsrdwoikqnrbexjrtl.supabase.co';
  const NEW_USER = { id: '00000000-0000-4000-8000-0000000000cc', email: 'new-mentor@example.invalid', aud: 'authenticated', role: 'authenticated', created_at: new Date().toISOString(), user_metadata: {} };
  for (const fnStatus of [200, 500]) {
    test(`calls notify-mentor-application (function returns ${fnStatus})`, async ({ page }) => {
      const calls = [];
      await page.route('**/.netlify/functions/notify-mentor-application', (route) => {
        calls.push(route.request().postDataJSON());
        return route.fulfill({ status: fnStatus, contentType: 'application/json', body: '{}' });
      });
      await page.route(`${SB}/**`, (route) => {
        const p = new URL(route.request().url()).pathname;
        if (p.startsWith('/auth/v1/signup')) return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ user: NEW_USER, session: null }) });
        return route.fulfill({ status: 201, contentType: 'application/json', body: '[]' });
      });
      await page.goto('/mentorship/mentors.html');
      await page.fill('#fullName', 'New Mentor');
      await page.fill('#email', 'new-mentor@example.invalid');
      await page.fill('#password', 'a-long-password-1');
      await page.fill('#confirmPassword', 'a-long-password-1');
      await page.fill('#motivation', 'I want to help.');
      await page.check('#safeguarding');
      await page.click('#submitBtn');
      await expect(page.locator('.auth-msg.success')).toContainText("We've emailed you what happens next");
      await expect.poll(() => calls.length).toBe(1);
      expect(calls[0]).toEqual({ userId: NEW_USER.id });
    });
  }
});

test('both mentor emails are signed with full name and title', () => {
  const { buildApprovalEmail: a } = require('../netlify/functions/admin-mentors');
  const { buildApplicationEmail: b } = require('../netlify/functions/notify-mentor-application');
  for (const e of [a({ fullName: 'X' }), b({ fullName: 'X' })]) expect(e.html).toContain('Eric Appiah<br>Founder &amp; Executive Director');
});
