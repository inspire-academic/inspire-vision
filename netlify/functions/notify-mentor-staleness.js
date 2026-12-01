// Weekly scheduled digest: emails each mentor whose mentee(s) could use a
// check-in. Built 2026-09; extended 2026-11-30.
//
// A mentee is listed when EITHER:
//   * contact has gone quiet: no session, message or check-in for 15+ days
//     (the same green/amber/red computation admin-matching.js and
//     mentor-portal/mentees.html use: green <=14 days, amber 15-30, red >30
//     or never), OR
//   * the mentee themselves hasn't been active on Inspire for 14+ days
//     (no sign-in, check-in, journal, goal or Vocation answer), added
//     2026-11-30. Without this, a mentor sending a message turned the
//     pairing "green" even if the mentee never opened it.
// Each mentee in the email has a "Send a check-in" link that opens their
// page in the mentor portal with a friendly "we've missed you" message
// ready to edit and send (mentee-detail.html?tab=message&template=missed).
//
// Scheduled via netlify.toml (`schedule = "0 8 * * 1"`, weekly Monday
// 08:00 UTC). Netlify does not allow scheduled functions to be invoked
// over public HTTP, only by the platform's own scheduler, so there is no
// caller to authenticate.
//
// Also lists Skills & Character Passport entries waiting for the mentor
// to confirm (added 2026-12-01), with a link to the mentee's Passport tab.
//
// A mentor with nothing to flag gets no email that week: silence here
// means "nothing needs you", not "we forgot you".
const { Resend } = require('resend');
const { getAdminClient } = require('./_lib/adminAuth');
const { MENTORSHIP_FROM, MENTORSHIP_REPLY_TO, cicEmailHtml, escapeHtml, firstName, p } = require('./_lib/mentorshipEmail');
const { findQuietMentees } = require('./_lib/quietMentees');
const { fetchMenteeActivity, listAllUsers } = require('./_lib/menteeActivity');

const SITE = 'https://www.inspirevision.org';
const INACTIVE_DAYS = 14;

// Pure — no I/O — so it can be unit-tested directly (see
// tests/notify-mentor-staleness.spec.js). Contact health only.
function groupStaleAssignmentsByMentor(assignments, sessions, messages, checkins, now = Date.now()) {
  const healthFor = contactHealth(sessions, messages, checkins, now);
  const byMentor = new Map();
  for (const a of assignments) {
    const health = healthFor(a.student_id);
    if (health === 'green') continue;
    if (!byMentor.has(a.mentor_id)) byMentor.set(a.mentor_id, []);
    byMentor.get(a.mentor_id).push({ name: a.student_name, health });
  }
  return byMentor;
}

function contactHealth(sessions, messages, checkins, now) {
  const latestByStudent = new Map();
  const bump = (studentId, ts) => {
    if (!ts) return;
    const t = new Date(ts).getTime();
    const cur = latestByStudent.get(studentId);
    if (!cur || t > cur) latestByStudent.set(studentId, t);
  };
  (sessions || []).forEach(s => bump(s.student_id, s.scheduled_at));
  (messages || []).forEach(m => bump(m.student_id, m.created_at));
  (checkins || []).forEach(c => bump(c.student_id, c.created_at));
  return (studentId) => {
    const latest = latestByStudent.get(studentId);
    if (!latest) return 'red';
    const days = (now - latest) / 86400000;
    return days <= 14 ? 'green' : days <= 30 ? 'amber' : 'red';
  };
}

// Pure. Contact health + the mentee's own activity, per mentor.
// Returns Map mentorId -> [{ studentId, name, health, daysInactive }],
// most urgent first.
function buildMentorDigest({ assignments, sessions, messages, checkins, users, activity, passportPending = [], now = Date.now() }) {
  const healthFor = contactHealth(sessions, messages, checkins, now);
  const waiting = new Map();
  for (const pp of passportPending) waiting.set(pp.student_id, (waiting.get(pp.student_id) || 0) + 1);
  const inactive = new Map(findQuietMentees({ users, activity, now, days: INACTIVE_DAYS }).map(m => [m.id, m.daysQuiet]));
  const byMentor = new Map();
  for (const a of assignments) {
    const health = healthFor(a.student_id);
    const daysInactive = inactive.has(a.student_id) ? inactive.get(a.student_id) : null;
    const passportWaiting = waiting.get(a.student_id) || undefined;
    if (health === 'green' && daysInactive === null && !passportWaiting) continue;
    if (!byMentor.has(a.mentor_id)) byMentor.set(a.mentor_id, []);
    byMentor.get(a.mentor_id).push({ studentId: a.student_id, name: a.student_name, health, daysInactive, passportWaiting });
  }
  const urgency = m => (m.health === 'red' ? 2 : m.health === 'amber' ? 1 : 0) * 1000 + (m.daysInactive || 0);
  for (const list of byMentor.values()) list.sort((x, y) => urgency(y) - urgency(x));
  return byMentor;
}

function checkInUrl(studentId) {
  return `${SITE}/mentorship/mentor-portal/mentee-detail.html?student=${encodeURIComponent(studentId)}&tab=message&template=missed`;
}

function passportUrl(studentId) {
  return `${SITE}/mentorship/mentor-portal/mentee-detail.html?student=${encodeURIComponent(studentId)}&tab=passport`;
}

const needsCheckIn = m => m.health !== 'green' || (m.daysInactive !== null && m.daysInactive !== undefined);

function buildMentorEmail({ mentorName, mentees }) {
  const checkIns = mentees.filter(needsCheckIn);
  const passportTotal = mentees.reduce((t, m) => t + (m.passportWaiting || 0), 0);
  const rows = checkIns.map(m => {
    const why = [];
    if (m.daysInactive !== null && m.daysInactive !== undefined) why.push(`hasn’t been on Inspire for ${m.daysInactive} days`);
    if (m.health === 'red') why.push('no session or message for over a month');
    else if (m.health === 'amber') why.push('no session or message for over two weeks');
    return `<li style="margin:0 0 12px"><strong>${escapeHtml(m.name || 'Your mentee')}</strong>: ${why.join('; ')}.<br>`
      + `<a href="${escapeHtml(checkInUrl(m.studentId))}" style="color:#B85C1A;font-weight:700">Send a check-in</a></li>`;
  }).join('');
  const passportRows = mentees.filter(m => m.passportWaiting).map(m =>
    `<li style="margin:0 0 12px"><strong>${escapeHtml(m.name || 'Your mentee')}</strong>: ${m.passportWaiting} Passport ${m.passportWaiting === 1 ? 'entry' : 'entries'} to confirm.<br>`
    + `<a href="${escapeHtml(passportUrl(m.studentId))}" style="color:#B85C1A;font-weight:700">Review their Passport</a></li>`).join('');
  const n = checkIns.length;
  const checkInBlock = n ? [
    p(`Here’s who could use a word from you this week:`),
    `<ul style="margin:0 0 14px;padding-left:20px">${rows}</ul>`,
    p('Each link opens their page with a short, friendly message ready for you to edit and send. A message, a session in the diary, or simply asking how they are can be enough to bring someone back.'),
    p('If you’ve already been in touch another way, no action is needed.'),
  ] : [];
  const passportBlock = passportTotal ? [
    p('<strong>Skills &amp; Character Passport</strong>'),
    p('These entries are waiting for you. Confirm the ones you’re happy are true and fairly described, or send them back with a short note.'),
    `<ul style="margin:0 0 14px;padding-left:20px">${passportRows}</ul>`,
  ] : [];
  return {
    subject: n
      ? `${n} of your mentee${n === 1 ? '' : 's'} could use a check-in`
      : `${passportTotal} Passport ${passportTotal === 1 ? 'entry' : 'entries'} waiting for you`,
    html: cicEmailHtml({
      preheader: n ? 'A quick message this week can make a big difference.' : 'Your mentee has added to their Passport.',
      bodyHtml: [
        p(`Hi ${firstName(mentorName)},`),
        ...checkInBlock,
        ...passportBlock,
        p('Thank you,<br>Eric Appiah<br>Founder &amp; Executive Director'),
      ].join('\n'),
    }),
  };
}

exports.handler = async () => {
  if (!process.env.SUPABASE_SERVICE_ROLE_KEY || !process.env.RESEND_API_KEY) {
    console.warn('SUPABASE_SERVICE_ROLE_KEY or RESEND_API_KEY not set — skipping mentor staleness digest.');
    return { statusCode: 200, body: JSON.stringify({ sent: 0, reason: 'not configured' }) };
  }

  try {
    const admin = getAdminClient();

    const [{ data: assignments, error: assignErr }, users] = await Promise.all([
      admin.schema('mentorship').from('mentor_assignments').select('*').eq('status', 'active'),
      listAllUsers(admin),
    ]);
    if (assignErr) throw assignErr;
    if (!assignments || !assignments.length) {
      return { statusCode: 200, body: JSON.stringify({ sent: 0, reason: 'no active assignments' }) };
    }

    const studentIds = assignments.map(a => a.student_id);
    const [{ data: sessions }, { data: messages }, { data: checkins }, activity, passport] = await Promise.all([
      admin.schema('mentorship').from('sessions').select('student_id, scheduled_at').in('student_id', studentIds),
      admin.schema('mentorship').from('messages').select('student_id, created_at').in('student_id', studentIds),
      admin.schema('mentorship').from('check_ins').select('student_id, created_at').in('student_id', studentIds),
      fetchMenteeActivity(admin),
      admin.schema('mentorship').from('passport_entries').select('student_id').eq('status', 'pending').in('student_id', studentIds),
    ]);
    // The Passport table arrives with migration v25; until it's run, skip it.
    const passportPending = passport && !passport.error ? (passport.data || []) : [];
    const usersById = new Map(users.map(u => [u.id, u]));
    const byMentor = buildMentorDigest({ assignments, sessions, messages, checkins, users, activity, passportPending });

    if (!byMentor.size) {
      return { statusCode: 200, body: JSON.stringify({ sent: 0, reason: 'nobody needs a check-in this week' }) };
    }

    const resend = new Resend(process.env.RESEND_API_KEY);
    let sent = 0;
    const failures = [];

    for (const [mentorId, mentees] of byMentor) {
      const mentor = usersById.get(mentorId);
      if (!mentor?.email) continue;
      const email = buildMentorEmail({ mentorName: mentor.user_metadata?.full_name, mentees });
      try {
        const { error } = await resend.emails.send({
          from: MENTORSHIP_FROM,
          reply_to: MENTORSHIP_REPLY_TO, // resend@3 field name (replyTo is ignored)
          to: mentor.email,
          subject: email.subject,
          html: email.html,
        });
        if (error) throw error;
        sent += 1;
      } catch (error) {
        console.error(`notify-mentor-staleness: failed to email mentor ${mentorId}:`, error);
        failures.push(mentorId);
      }
    }

    return { statusCode: 200, body: JSON.stringify({ sent, mentorsFlagged: byMentor.size, failures }) };
  } catch (error) {
    console.error('notify-mentor-staleness failed:', error);
    return { statusCode: 500, body: JSON.stringify({ error: error.message }) };
  }
};

exports.groupStaleAssignmentsByMentor = groupStaleAssignmentsByMentor;
exports.buildMentorDigest = buildMentorDigest;
exports.buildMentorEmail = buildMentorEmail;
exports.checkInUrl = checkInUrl;
exports.passportUrl = passportUrl;
