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
    expect(e.html).toContain('Welcome aboard, Lordina');
    expect(e.html).toContain('https://www.inspirevision.org/mentorship/mentor-portal/index.html');
    expect(e.html).toContain('safeguarding check');
  });
  test('escapes the name and copes with none', () => {
    expect(buildApprovalEmail({ fullName: '<b>x</b> y' }).html).not.toContain('<b>x</b>');
    expect(buildApprovalEmail({ fullName: '' }).html).toContain('Welcome aboard, there');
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
