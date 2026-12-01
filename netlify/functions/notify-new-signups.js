// New sign-up alerts + mentee welcome email (added 2026-12-01).
//
// Before this, nobody at Inspire heard about a new account: a mentor
// applicant got their own "application received" email, but Eric only
// learned Lordina had applied when she told him. Every 10 minutes
// (netlify.toml schedule) this looks at the accounts created since the
// last few days and:
//   * emails an alert to SIGNUP_ALERTS_TO (default: the info@ Zoho mailbox)
//     for every new account: Mentorship mentee, Mentorship mentor
//     applicant, Faith, or anything else on the shared login (most likely
//     Inspire Academic, which shares this Supabase project's auth.users).
//     Subjects all start "[Inspire sign-up]" so a Zoho filter can file
//     them into one folder;
//   * sends each new Mentorship mentee a welcome email from Eric, sent as
//     the CIC's own Zoho address so replies land in Zoho.
//
// Each account is handled once: a flag is stored in app_metadata (which,
// unlike user_metadata, the user can't edit) BEFORE sending, so a failure
// means one missed email, never a duplicate.
//
// Nothing is sent for accounts that existed before START, so switching
// this on doesn't email the whole back catalogue. A mentee who joins from
// an existing (Academic) account is caught by `mentee_joined_at`, which
// mentorship/join.html now stamps on both join paths.
//
// Scheduled functions can't be called over public HTTP, so there is no
// caller to authenticate. Runs only on the published production deploy.
const { Resend } = require('resend');
const { getAdminClient } = require('./_lib/adminAuth');
const { MENTORSHIP_FROM, MENTORSHIP_REPLY_TO, cicEmailHtml, escapeHtml, firstName, p, link } = require('./_lib/mentorshipEmail');

const START = Date.parse('2026-12-01T00:00:00Z');
const WINDOW_MS = 3 * 864e5;           // never act on anything older than this
const SITE = 'https://www.inspirevision.org';
const ALERT_PREFIX = '[Inspire sign-up]';
// Same verified Resend domain as every other email; sent as the CIC's Zoho
// alias rather than noreply@ so the welcome reads as a real person's email.
const WELCOME_FROM = 'Eric Appiah | Inspire Centre CIC <inspirecenter_cic@inspireacademic.org>';
const DEFAULT_ALERTS_TO = 'info@inspireacademic.org';

const nameOf = u => ((u && u.user_metadata && u.user_metadata.full_name) || '').trim();

function kindOf(user) {
  const m = user.user_metadata || {};
  if (m.mentorship_role === 'mentee') return 'mentee';
  if (m.mentorship_role === 'mentor') return 'mentor';
  if (m.faith_member) return 'faith';
  return 'other';
}

const KIND_LABEL = {
  mentee: 'New Mentorship mentee',
  mentor: 'New mentor application',
  faith: 'New Faith sign-up',
  other: 'New account (Inspire Academic or another Inspire site)',
};

// Pure: which alerts and welcomes are due. Tested in tests/new-signups.spec.js.
function planSignupEmails({ users, now = Date.now(), start = START }) {
  const fresh = t => Number.isFinite(t) && t >= start && t >= now - WINDOW_MS && t <= now + 60e3;
  const alerts = [];
  const welcomes = [];
  for (const u of users) {
    if (!u || !u.email) continue;
    const app = u.app_metadata || {};
    const kind = kindOf(u);
    const created = Date.parse(u.created_at || '');
    const menteeJoined = Date.parse((u.user_metadata || {}).mentee_joined_at || '') || created;
    // A brand-new account, or an existing one that just became a mentee.
    const at = kind === 'mentee' ? menteeJoined : created;
    // mentee_joined_at is user-editable, so at worst an existing mentee could
    // trigger their own one-off welcome and alert; the flags stop repeats.
    if (!fresh(at)) continue;
    if (!app.signup_alert_sent_at) alerts.push({ user: u, kind, at });
    if (kind === 'mentee' && !app.welcome_sent_at) welcomes.push({ user: u, at });
  }
  return { alerts, welcomes };
}

const ukTime = ms => new Date(ms).toLocaleString('en-GB', { timeZone: 'Europe/London', weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });

function buildAlertEmail({ user, kind, at, welcomed }) {
  const m = user.user_metadata || {};
  const name = nameOf(user) || 'No name given';
  const rows = [
    ['Name', escapeHtml(name)],
    ['Email', escapeHtml(user.email)],
    ['Signed up', escapeHtml(ukTime(at))],
  ];
  if (kind === 'mentee') {
    rows.push(['Under 18', m.is_minor ? 'Yes (a consent email went to their parent or guardian)' : 'No']);
    rows.push(['Welcome email', welcomed ? 'Sent from inspirecenter_cic@' : 'Not sent']);
  }
  if (kind === 'mentor' && m.mentor_motivation) rows.push(['Why they want to mentor', escapeHtml(m.mentor_motivation)]);
  const next = {
    mentee: `Pair them with a mentor: ${link(`${SITE}/mentorship/admin/matching.html`, 'Mentorship matching')}`,
    mentor: `Review the application: ${link(`${SITE}/mentorship/admin/mentors.html`, 'Mentor applications')}`,
    faith: '',
    other: 'This account was made on the shared Inspire login, so it is most likely an Inspire Academic sign-up.',
  }[kind];
  const table = '<table cellpadding="0" cellspacing="0" border="0" style="border-collapse:collapse;margin:0 0 14px">'
    + rows.map(([k, v]) => `<tr><td style="padding:4px 14px 4px 0;color:#555;vertical-align:top;white-space:nowrap">${k}</td><td style="padding:4px 0;vertical-align:top">${v}</td></tr>`).join('')
    + '</table>';
  return {
    subject: `${ALERT_PREFIX} ${KIND_LABEL[kind]}: ${name}`,
    html: cicEmailHtml({
      preheader: `${KIND_LABEL[kind]}: ${name}`,
      bodyHtml: [p(`<strong>${escapeHtml(KIND_LABEL[kind])}</strong>`), table, next ? p(next) : ''].join('\n'),
    }),
  };
}

function buildWelcomeEmail({ user }) {
  const minor = !!(user.user_metadata || {}).is_minor;
  const login = `${SITE}/mentorship/login.html`;
  return {
    subject: 'Welcome to Inspire Mentorship',
    html: cicEmailHtml({
      preheader: 'Welcome! Here’s what happens next.',
      bodyHtml: [
        p(`Hi ${firstName(nameOf(user))},`),
        p('Welcome to Inspire Mentorship. I’m really glad you’ve joined us.'),
        p('Inspire Mentorship pairs young people with trained, safeguarding-checked mentors who meet with them regularly to help them grow in confidence, set goals and work out their next steps in school, work and life.'),
        p('<strong>What happens next</strong>'),
        p(`1. <strong>Finish your profile.</strong> Sign in at ${link(login)} and complete the short welcome steps: a little about you, your strengths and your first goals.<br>`
          + '2. <strong>We pair you with a mentor.</strong> We’ll match you with someone who suits you and email you when it’s done.<br>'
          + '3. <strong>Start meeting.</strong> You and your mentor agree when to meet, and you can track your goals, check-ins and progress on your dashboard.'),
        minor ? p('Because you’re under 18, we’ve also emailed your parent or guardian to ask for their consent.') : '',
        p('If you have any questions at all, just reply to this email. It comes straight to me.'),
        p('Welcome aboard,<br>Eric Appiah<br>Founder &amp; Executive Director'),
      ].filter(Boolean).join('\n'),
    }),
  };
}

// Recent accounts. GoTrue's admin list is newest-first, but don't rely on
// it: stop early only when a page shows it's sorted newest-first.
async function listRecentUsers(admin, since) {
  const users = [];
  for (let page = 1; page <= 100; page++) {
    const { data, error } = await admin.auth.admin.listUsers({ page, perPage: 200 });
    if (error) throw error;
    const batch = data.users || [];
    users.push(...batch);
    if (batch.length < 200) break;
    const times = batch.map(u => Date.parse(u.created_at));
    const newestFirst = times.every((t, i) => i === 0 || t <= times[i - 1]);
    if (newestFirst && times[times.length - 1] < since) break;
  }
  return users;
}

async function markSent(admin, user, flag) {
  // updateUserById replaces app_metadata wholesale: merge.
  const fresh = await admin.auth.admin.getUserById(user.id);
  if (fresh.error) throw fresh.error;
  const app = (fresh.data.user && fresh.data.user.app_metadata) || {};
  if (app[flag]) return false; // another run got there first
  const { error } = await admin.auth.admin.updateUserById(user.id, { app_metadata: { ...app, [flag]: new Date().toISOString() } });
  if (error) throw error;
  return true;
}

exports.handler = async () => {
  const to = (process.env.SIGNUP_ALERTS_TO || DEFAULT_ALERTS_TO).split(',').map(e => e.trim()).filter(Boolean);
  if (!process.env.SUPABASE_SERVICE_ROLE_KEY || !process.env.RESEND_API_KEY) {
    console.warn('notify-new-signups: SUPABASE_SERVICE_ROLE_KEY or RESEND_API_KEY not set — skipping.');
    return { statusCode: 200, body: JSON.stringify({ sent: 0, reason: 'not configured' }) };
  }
  const now = Date.now();
  const admin = getAdminClient();
  const resend = new Resend(process.env.RESEND_API_KEY);
  let sent = 0;
  try {
    const users = await listRecentUsers(admin, Math.max(START, now - WINDOW_MS));
    const { alerts, welcomes } = planSignupEmails({ users, now });

    // Welcomes first, so each alert can say whether the welcome went.
    const welcomed = new Set();
    for (const { user } of welcomes) {
      try {
        if (!(await markSent(admin, user, 'welcome_sent_at'))) continue;
        const email = buildWelcomeEmail({ user });
        const { error } = await resend.emails.send({ from: WELCOME_FROM, reply_to: MENTORSHIP_REPLY_TO, to: user.email, subject: email.subject, html: email.html });
        if (error) throw error;
        welcomed.add(user.id); sent++;
      } catch (e) { console.error('notify-new-signups: welcome failed for', user.id, e); }
    }
    for (const a of alerts) {
      try {
        if (!(await markSent(admin, a.user, 'signup_alert_sent_at'))) continue;
        const email = buildAlertEmail({ ...a, welcomed: welcomed.has(a.user.id) });
        const { error } = await resend.emails.send({ from: MENTORSHIP_FROM, reply_to: a.user.email, to, subject: email.subject, html: email.html });
        if (error) throw error;
        sent++;
      } catch (e) { console.error('notify-new-signups: alert failed for', a.user.id, e); }
    }
    return { statusCode: 200, body: JSON.stringify({ sent }) };
  } catch (error) {
    console.error('notify-new-signups failed:', error);
    return { statusCode: 500, body: JSON.stringify({ error: error.message }) };
  }
};

module.exports.planSignupEmails = planSignupEmails;
module.exports.buildAlertEmail = buildAlertEmail;
module.exports.buildWelcomeEmail = buildWelcomeEmail;
module.exports.kindOf = kindOf;
module.exports.START = START;
