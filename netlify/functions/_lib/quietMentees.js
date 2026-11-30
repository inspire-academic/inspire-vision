// "Gone quiet" mentees for the admin dashboard (added 2026-11-30).
//
// A mentee counts as quiet when they haven't been active for QUIET_DAYS.
// "Active" is the most recent of: signing in, a check-in, a journal entry,
// a goal change, or any Vocation answer saved. last_sign_in_at alone isn't
// enough: Supabase only updates it on a fresh password sign-in, not when a
// remembered session carries on. Elisha, for example, last "signed in" on
// 6 Sep but saved Vocation answers until 12 Sep.
//
// Only timestamps are read, never the content of journals, check-ins or
// answers. Pure function, so it's tested without a database
// (tests/mentorship-change-password-and-quiet.spec.js).
const QUIET_DAYS = 30;
const DAY = 24 * 60 * 60 * 1000;
// Test accounts ("Claude Test Mentee", "E2E Test Mentee", "Eric_Test Live_Mentee_01")
// are left off the list so it only shows real young people. Eric's call, 2026-11-30.
const TEST_NAME = /(^|[^a-z])(test|e2e)([^a-z]|$)/i;
const isTestAccount = name => TEST_NAME.test(name || '');

function latest(...isoDates) {
  let best = 0;
  for (const d of isoDates) { const t = Date.parse(d || ''); if (t > best) best = t; }
  return best;
}

// users: auth users. activity: [{ student_id, at }] from any activity table.
// assignments: active mentor_assignments rows ({ student_id, mentor_name }).
function findQuietMentees({ users, activity = [], assignments = [], now = Date.now(), days = QUIET_DAYS }) {
  const lastActivity = new Map();
  for (const a of activity) {
    const t = Date.parse(a.at || '');
    if (t && t > (lastActivity.get(a.student_id) || 0)) lastActivity.set(a.student_id, t);
  }
  const mentorOf = new Map(assignments.map(a => [a.student_id, a.mentor_name]));
  const cutoff = now - days * DAY;
  return users
    .filter(u => u.user_metadata && u.user_metadata.mentorship_role === 'mentee' && !isTestAccount(u.user_metadata.full_name))
    .map(u => {
      // Never active at all: fall back to when the account was made, so a
      // brand-new sign-up isn't flagged on day one.
      const last = Math.max(latest(u.last_sign_in_at), lastActivity.get(u.id) || 0) || latest(u.created_at);
      return {
        id: u.id,
        name: (u.user_metadata.full_name || '').trim() || 'Unnamed mentee',
        mentorName: mentorOf.get(u.id) || null,
        lastActiveAt: last ? new Date(last).toISOString() : null,
        daysQuiet: last ? Math.floor((now - last) / DAY) : null,
        everActive: !!(u.last_sign_in_at || lastActivity.get(u.id)),
      };
    })
    .filter(m => m.lastActiveAt && Date.parse(m.lastActiveAt) < cutoff)
    .sort((a, b) => b.daysQuiet - a.daysQuiet);
}

module.exports = { findQuietMentees, isTestAccount, QUIET_DAYS };
