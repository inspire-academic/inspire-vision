// "Forgot password" for Inspire Mentorship (added 2026-11-30).
//
// Mentorship and Inspire Academic share ONE Supabase project, so they share
// one set of accounts: the same email + password signs in on both sites, and
// a password changed on either site changes it everywhere.
//
// Why this function instead of the browser calling
// supabase.auth.resetPasswordForEmail():
//   * Supabase has a single "Reset password" email template per project,
//     and it is Inspire Academic-branded ("Reset your Inspire Academic
//     password ... GCSE Tutoring Platform"). A mentee would receive an
//     Academic email for a site they've never heard of. Changing that
//     template would change Academic's emails too.
//   * So here we ask Supabase (admin generateLink) for a recovery token
//     WITHOUT Supabase sending anything, and send our own email in the
//     Inspire Centre CIC layout, the same as every other Mentorship email.
//
// The link points at /mentorship/reset-password.html?token_hash=...&type=recovery.
// That page only exchanges the token when the person clicks "Continue"
// (same as Academic's reset page), so an email security scanner that opens
// links ahead of the reader can't use up the token. Building the link from
// the token hash also means no change to Supabase's redirect allow list.
//
// Abuse protection: the response is identical whether or not the email has
// an account (no way to probe who is registered), and one account gets at
// most one reset email per RESEND_GAP_MS.
const { Resend } = require('resend');
const { getAdminClient } = require('./_lib/adminAuth');
const { MENTORSHIP_FROM, MENTORSHIP_REPLY_TO, cicEmailHtml, escapeHtml, firstName, p, link } = require('./_lib/mentorshipEmail');

const SITE = 'https://inspirevision.org';
const RESEND_GAP_MS = 60 * 1000;
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const SAME_ANSWER = { statusCode: 200, body: JSON.stringify({ ok: true }) };

// Pure: is it too soon to send another reset email to this account?
function tooSoon(user, now = Date.now()) {
  const last = Date.parse((user && user.user_metadata && user.user_metadata.mentorship_reset_sent_at) || '');
  return !!last && now - last < RESEND_GAP_MS;
}

function resetUrl(hashedToken) {
  return `${SITE}/mentorship/reset-password.html?token_hash=${encodeURIComponent(hashedToken)}&type=recovery`;
}

function buildResetEmail({ fullName, url }) {
  return {
    subject: 'Reset your Inspire password',
    html: cicEmailHtml({
      preheader: 'Choose a new password for your Inspire account.',
      bodyHtml: [
        p(`Hi ${firstName(fullName)},`),
        p('We received a request to reset the password for your Inspire account. Use the button below to choose a new one.'),
        `<p style="margin:22px 0 22px"><a href="${escapeHtml(url)}" style="display:inline-block;background:#B85C1A;color:#ffffff;text-decoration:none;font-weight:700;padding:12px 22px;border-radius:10px">Choose a new password</a></p>`,
        p(`If the button doesn’t work, copy this link into your browser:<br>${link(url)}`),
        p('This link works once and expires in 1 hour. Your new password works on Inspire Mentorship and, if you use it, Inspire Academic, because they share one sign-in.'),
        p('If you didn’t ask for this, you can ignore this email. Your password won’t change.'),
      ].join('\n'),
    }),
  };
}

exports.handler = async (event) => {
  if (event.httpMethod !== 'POST') return { statusCode: 405, body: 'Method Not Allowed' };

  let email;
  try { ({ email } = JSON.parse(event.body || '{}')); } catch (e) {
    return { statusCode: 400, body: JSON.stringify({ error: 'Invalid JSON body' }) };
  }
  email = String(email || '').trim().toLowerCase();
  if (!EMAIL.test(email) || email.length > 254) return { statusCode: 400, body: JSON.stringify({ error: 'Please enter a valid email address.' }) };

  if (!process.env.SUPABASE_SERVICE_ROLE_KEY || !process.env.RESEND_API_KEY) {
    console.warn('SUPABASE_SERVICE_ROLE_KEY or RESEND_API_KEY not set — cannot send reset email.');
    return { statusCode: 503, body: JSON.stringify({ error: 'Password reset is unavailable right now. Please try again later.' }) };
  }

  try {
    const admin = getAdminClient();
    const { data, error } = await admin.auth.admin.generateLink({ type: 'recovery', email });
    // No such account (or any lookup error): same answer as success.
    if (error || !data || !data.user || !data.properties || !data.properties.hashed_token) return SAME_ANSWER;
    const user = data.user;
    if (tooSoon(user)) return SAME_ANSWER;

    // updateUserById replaces user_metadata wholesale, so merge.
    await admin.auth.admin.updateUserById(user.id, {
      user_metadata: { ...user.user_metadata, mentorship_reset_sent_at: new Date().toISOString() },
    });

    const msg = buildResetEmail({ fullName: user.user_metadata && user.user_metadata.full_name, url: resetUrl(data.properties.hashed_token) });
    const { error: sendErr } = await new Resend(process.env.RESEND_API_KEY).emails.send({
      from: MENTORSHIP_FROM,
      reply_to: MENTORSHIP_REPLY_TO, // resend@3 field name
      to: user.email,
      subject: msg.subject,
      html: msg.html,
    });
    if (sendErr) throw sendErr;
    return SAME_ANSWER;
  } catch (err) {
    console.error('mentorship-password-reset failed:', err);
    return { statusCode: 500, body: JSON.stringify({ error: 'We couldn’t send the email just now. Please try again in a minute.' }) };
  }
};

exports.tooSoon = tooSoon;
exports.resetUrl = resetUrl;
exports.buildResetEmail = buildResetEmail;
