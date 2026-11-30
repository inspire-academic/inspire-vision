// "Application received" email to a new mentor applicant (added
// 2026-11-30). Before this, signing up as a mentor sent nothing from
// Inspire — just an on-screen "under review" message — so an applicant had
// no record of what happens next. Called best-effort by mentorship/
// mentors.html right after a successful sign-up.
//
// The sign-up may not leave the browser with a session (when email
// confirmation is on), so the caller can't prove who they are with a
// token. Instead nothing in the request body is trusted except the user id,
// and everything is re-checked server-side so this can't be used to email
// arbitrary people or to spam an applicant:
//   * the account must exist, be a mentor applicant, and have been created
//     in the last 15 minutes;
//   * the email only ever goes to that account's own sign-up address;
//   * it is sent once per account (a flag is stored on the account).
// The approval email (admin-mentors.js) follows once an admin approves them.
const { Resend } = require('resend');
const { getAdminClient } = require('./_lib/adminAuth');
const { MENTORSHIP_FROM, MENTORSHIP_REPLY_TO, cicEmailHtml, firstName, p, link } = require('./_lib/mentorshipEmail');

const FRESH_MS = 15 * 60 * 1000;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// Pure decision — exported for tests/mentor-approval-and-pairing-gate.spec.js.
function decideApplicationEmail({ user, now = Date.now() }) {
  if (!user || !user.email) return { send: false, reason: 'no such account' };
  const meta = user.user_metadata || {};
  if (meta.mentorship_role !== 'mentor') return { send: false, reason: 'not a mentor applicant' };
  if (meta.application_ack_sent_at) return { send: false, reason: 'already sent' };
  const created = Date.parse(user.created_at || '');
  if (!created || now - created > FRESH_MS || created - now > FRESH_MS) return { send: false, reason: 'not a new sign-up' };
  return { send: true };
}

function buildApplicationEmail({ fullName }) {
  const login = 'https://www.inspirevision.org/mentorship/login.html';
  return {
    subject: 'Thank you for applying to mentor with Inspire',
    html: cicEmailHtml({
      preheader: 'We’ve received your mentor application. Here’s what happens next.',
      bodyHtml: [
        p(`Hi ${firstName(fullName)},`),
        p('Thank you for applying to become an Inspire mentor. We’ve received your application, and we’re really glad you want to walk alongside a young person.'),
        p('<strong>What happens next</strong>'),
        p(`1. <strong>Complete your mentor training.</strong> Sign in at ${link(login)} and you’ll be taken to five short modules, including safeguarding. You can do them at your own pace.<br>`
          + '2. <strong>We review your application.</strong> Once your training is complete, we’ll review it and email you when you’re approved. This usually takes a few days.<br>'
          + '3. <strong>Your safeguarding check.</strong> Before we pair you with a mentee, we’ll ask for your DBS details, or help you get a check if you don’t have one.'),
        p('If you have any questions in the meantime, just reply to this email.'),
        p('Thank you,<br>Eric Appiah<br>Founder &amp; Executive Director'),
      ].join('\n'),
    }),
  };
}

exports.handler = async (event) => {
  if (event.httpMethod !== 'POST') return { statusCode: 405, body: 'Method Not Allowed' };

  let userId;
  try { ({ userId } = JSON.parse(event.body || '{}')); } catch (e) {
    return { statusCode: 400, body: JSON.stringify({ error: 'Invalid JSON body' }) };
  }
  if (!userId || !UUID.test(userId)) return { statusCode: 400, body: JSON.stringify({ error: 'Missing or invalid userId' }) };

  if (!process.env.SUPABASE_SERVICE_ROLE_KEY || !process.env.RESEND_API_KEY) {
    console.warn('SUPABASE_SERVICE_ROLE_KEY or RESEND_API_KEY not set — skipping mentor application email.');
    return { statusCode: 200, body: JSON.stringify({ sent: false, reason: 'not configured' }) };
  }

  try {
    const admin = getAdminClient();
    const { data, error: userErr } = await admin.auth.admin.getUserById(userId);
    const user = userErr ? null : data?.user;
    const decision = decideApplicationEmail({ user });
    // Same response whether or not the account exists, so this can't be
    // used to probe which ids are real.
    if (!decision.send) return { statusCode: 200, body: JSON.stringify({ sent: false }) };

    // Mark first, then send: a failed send means one missed email, never a
    // duplicate. updateUserById replaces user_metadata wholesale — merge.
    const { error: markErr } = await admin.auth.admin.updateUserById(userId, {
      user_metadata: { ...user.user_metadata, application_ack_sent_at: new Date().toISOString() },
    });
    if (markErr) throw markErr;

    const email = buildApplicationEmail({ fullName: user.user_metadata?.full_name });
    const { error } = await new Resend(process.env.RESEND_API_KEY).emails.send({
      from: MENTORSHIP_FROM,
      reply_to: MENTORSHIP_REPLY_TO, // resend@3 field name (replyTo is ignored)
      to: user.email,
      subject: email.subject,
      html: email.html,
    });
    if (error) throw error;
    return { statusCode: 200, body: JSON.stringify({ sent: true }) };
  } catch (error) {
    console.error('notify-mentor-application failed:', error);
    // 200 — the application itself is already saved; the applicant still
    // sees the on-screen confirmation.
    return { statusCode: 200, body: JSON.stringify({ sent: false }) };
  }
};

exports.decideApplicationEmail = decideApplicationEmail;
exports.buildApplicationEmail = buildApplicationEmail;
