// Weekly Mentorship summary for the programme lead (added 2026-11-30).
//
// Every Monday (netlify.toml schedule), one email to the admins listing
// what needs a decision or a nudge, so nobody has to remember to open the
// admin dashboard:
//   * Vocation stages waiting for a mentor's review, oldest first
//   * mentees who've gone quiet (30+ days; same rule as the admin page's
//     "Gone quiet" list, test accounts left off)
//   * mentees still waiting for a mentor
//   * mentors waiting: applications to review, and approved mentors who
//     can't be paired yet because no safeguarding check is recorded
//   * open help requests, and new sign-ups this week
// Sections with nothing in them are left out; if every section is empty
// the email still goes, saying so, so silence never means "it broke".
//
// Recipients: MENTORSHIP_DIGEST_TO if set, else ADMIN_EMAILS (the same
// allowlist that gates the admin pages). Scheduled functions can't be
// called over public HTTP, so there is no caller to authenticate.
// Names and dates only; never journal, check-in or answer content.
const { Resend } = require('resend');
const { getAdminClient } = require('./_lib/adminAuth');
const { MENTORSHIP_FROM, MENTORSHIP_REPLY_TO, cicEmailHtml, escapeHtml, p } = require('./_lib/mentorshipEmail');
const { findQuietMentees, isTestAccount, QUIET_DAYS } = require('./_lib/quietMentees');
const { fetchMenteeActivity, listAllUsers } = require('./_lib/menteeActivity');

const SITE = 'https://www.inspirevision.org';
const DAY = 864e5;
const STAGE_LABEL = { discover: 'Discover', explore: 'Explore', test: 'Test', discern: 'Discern', design: 'Design', present: 'Present', review: 'Review' };

const daysSince = (iso, now) => Math.max(0, Math.floor((now - Date.parse(iso)) / DAY));
const nameOf = u => ((u && u.user_metadata && u.user_metadata.full_name) || '').trim() || 'Unnamed';

// Pure: everything the email says, from plain data. Tested in
// tests/engagement-basics.spec.js.
function buildAdminSummary({ users, activity, assignments, stages, applications, safeguarding, helpRequests, now = Date.now() }) {
  const byId = new Map(users.map(u => [u.id, u]));
  const realMentee = u => u && u.user_metadata && u.user_metadata.mentorship_role === 'mentee' && !isTestAccount(nameOf(u));
  const mentorOf = new Map(assignments.map(a => [a.student_id, a.mentor_name]));

  const waitingReview = stages
    .filter(s => s.status === 'ready_for_review' && realMentee(byId.get(s.student_id)))
    .map(s => ({ name: nameOf(byId.get(s.student_id)), stage: STAGE_LABEL[s.stage] || s.stage, mentor: mentorOf.get(s.student_id) || null, days: daysSince(s.marked_ready_at || s.updated_at, now), studentId: s.student_id }))
    .sort((a, b) => b.days - a.days);

  const quiet = findQuietMentees({ users, activity, assignments, now });

  const noMentor = users
    .filter(u => realMentee(u) && !mentorOf.has(u.id))
    .map(u => ({ name: nameOf(u), days: daysSince(u.created_at, now) }))
    .sort((a, b) => b.days - a.days);

  const passed = new Set(safeguarding.filter(c => c.status === 'passed').map(c => c.mentor_id));
  const mentorsToReview = applications.filter(a => a.status === 'pending_review' && !isTestAccount(a.full_name))
    .map(a => ({ name: (a.full_name || '').trim() || 'Unnamed', days: daysSince(a.created_at, now) }));
  const mentorsNeedingCheck = applications.filter(a => a.status === 'approved' && !passed.has(a.mentor_id) && !isTestAccount(a.full_name))
    .map(a => ({ name: (a.full_name || '').trim() || 'Unnamed' }));

  const openHelp = helpRequests.filter(h => h.status !== 'resolved');
  const newSignups = users.filter(u => u.user_metadata && ['mentee', 'mentor'].includes(u.user_metadata.mentorship_role)
    && !isTestAccount(nameOf(u)) && now - Date.parse(u.created_at) <= 7 * DAY)
    .map(u => ({ name: nameOf(u), role: u.user_metadata.mentorship_role }));

  return {
    waitingReview, quiet, noMentor, mentorsToReview, mentorsNeedingCheck, newSignups,
    help: { open: openHelp.length, urgent: openHelp.filter(h => h.category === 'urgent').length },
  };
}

function buildAdminEmail(s, now = Date.now()) {
  const sections = [];
  const list = items => `<ul style="margin:0 0 18px;padding-left:20px">${items.map(i => `<li style="margin:0 0 6px">${i}</li>`).join('')}</ul>`;
  const h = t => `<p style="margin:18px 0 8px;font-weight:700;color:#B85C1A">${t}</p>`;
  const plural = (n, w) => `${n} ${w}${n === 1 ? '' : 's'}`;

  if (s.help.open) sections.push(h(`Help requests: ${s.help.open} open${s.help.urgent ? `, ${s.help.urgent} urgent` : ''}`)
    + p(`<a href="${SITE}/mentorship/admin/safeguarding.html" style="color:#B85C1A;font-weight:700">Open the safeguarding queue</a>`));
  if (s.waitingReview.length) sections.push(h('Waiting for a mentor’s review') + list(s.waitingReview.map(r =>
    `<strong>${escapeHtml(r.name)}</strong>: ${escapeHtml(r.stage)}, waiting ${plural(r.days, 'day')}${r.mentor ? ` (mentor: ${escapeHtml(r.mentor)})` : ' (no mentor yet)'}`)));
  if (s.quiet.length) sections.push(h(`Gone quiet (${QUIET_DAYS}+ days)`) + list(s.quiet.map(m =>
    `<strong>${escapeHtml(m.name)}</strong>: ${m.everActive ? `last active ${plural(m.daysQuiet, 'day')} ago` : `never active since joining ${plural(m.daysQuiet, 'day')} ago`}${m.mentorName ? ` (mentor: ${escapeHtml(m.mentorName)})` : ' (no mentor yet)'}`)));
  if (s.noMentor.length) sections.push(h('Waiting for a mentor') + list(s.noMentor.map(m =>
    `<strong>${escapeHtml(m.name)}</strong>: joined ${plural(m.days, 'day')} ago`))
    + p(`<a href="${SITE}/mentorship/admin/matching.html" style="color:#B85C1A;font-weight:700">Open mentor matching</a>`));
  if (s.mentorsToReview.length || s.mentorsNeedingCheck.length) sections.push(h('Mentors') + list([
    ...s.mentorsToReview.map(m => `<strong>${escapeHtml(m.name)}</strong>: application waiting for review (${plural(m.days, 'day')})`),
    ...s.mentorsNeedingCheck.map(m => `<strong>${escapeHtml(m.name)}</strong>: approved, but can’t be paired until a safeguarding check is recorded`),
  ]));
  if (s.newSignups.length) sections.push(h('New this week') + list(s.newSignups.map(u => `${escapeHtml(u.name)} (${u.role})`)));

  const count = s.waitingReview.length + s.quiet.length + s.noMentor.length + s.mentorsToReview.length + s.mentorsNeedingCheck.length + s.help.open;
  const date = new Date(now).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Europe/London' });
  return {
    subject: count ? `Mentorship this week: ${plural(count, 'thing')} to look at` : 'Mentorship this week: all clear',
    html: cicEmailHtml({
      preheader: count ? 'Reviews waiting, quiet mentees and pairings to make.' : 'Nothing needs you this week.',
      bodyHtml: [
        p(`<strong>Weekly Mentorship summary, ${escapeHtml(date)}</strong>`),
        count ? p('Here’s what needs a decision or a nudge this week.') : p('Nothing needs you this week: no reviews waiting, nobody quiet, everyone has a mentor.'),
        ...sections,
        p(`<a href="${SITE}/mentorship/admin/" style="color:#B85C1A;font-weight:700">Open Mentorship Admin</a>`),
      ].join('\n'),
    }),
  };
}

exports.handler = async () => {
  const to = (process.env.MENTORSHIP_DIGEST_TO || process.env.ADMIN_EMAILS || '').split(',').map(e => e.trim()).filter(Boolean);
  if (!process.env.SUPABASE_SERVICE_ROLE_KEY || !process.env.RESEND_API_KEY || !to.length) {
    console.warn('notify-admin-weekly: missing SUPABASE_SERVICE_ROLE_KEY, RESEND_API_KEY or recipients — skipping.');
    return { statusCode: 200, body: JSON.stringify({ sent: false, reason: 'not configured' }) };
  }
  try {
    const admin = getAdminClient();
    const m = admin.schema('mentorship');
    const pick = async (q) => { const { data, error } = await q; if (error) throw error; return data || []; };
    const [users, activity, assignments, stages, applications, safeguarding, helpRequests] = await Promise.all([
      listAllUsers(admin),
      fetchMenteeActivity(admin),
      pick(m.from('mentor_assignments').select('student_id, mentor_name').eq('status', 'active')),
      pick(m.from('vocation_stage_progress').select('student_id, stage, status, marked_ready_at, updated_at').eq('status', 'ready_for_review')),
      pick(m.from('mentor_applications').select('mentor_id, full_name, status, created_at')),
      pick(m.from('mentor_safeguarding_checks').select('mentor_id, status')),
      pick(m.from('help_requests').select('status, category')),
    ]);
    const summary = buildAdminSummary({ users, activity, assignments, stages, applications, safeguarding, helpRequests });
    const email = buildAdminEmail(summary);
    const { error } = await new Resend(process.env.RESEND_API_KEY).emails.send({
      from: MENTORSHIP_FROM,
      reply_to: MENTORSHIP_REPLY_TO, // resend@3 field name
      to,
      subject: email.subject,
      html: email.html,
    });
    if (error) throw error;
    return { statusCode: 200, body: JSON.stringify({ sent: true }) };
  } catch (error) {
    console.error('notify-admin-weekly failed:', error);
    return { statusCode: 500, body: JSON.stringify({ error: error.message }) };
  }
};

exports.buildAdminSummary = buildAdminSummary;
exports.buildAdminEmail = buildAdminEmail;
