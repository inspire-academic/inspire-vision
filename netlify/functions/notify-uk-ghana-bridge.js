// Organiser alert + registrant confirmation for the UK–Ghana Scientific &
// Professional Bridging Programme register-interest page
// (pages/uk-ghana-bridge.html, served at /ghana).
//
// The browser has already saved the row to vision.registrations
// (source = 'uk-ghana-bridge') with the anon key; a failure here never loses
// a registration.
//
// The endpoint is public (registrants have no account), so it does not trust
// the request body. It takes only an email address, then reads that
// person's newest uk-ghana-bridge row from the last 15 minutes with the
// service-role key, and builds both emails from the stored row. No recent
// row, no email. That keeps it from being used to send mail to arbitrary
// addresses. A registrant who has more than 3 rows in 24 hours gets no
// further confirmations, so repeat inserts can't flood someone's inbox.
//
// Env: RESEND_API_KEY and SUPABASE_SERVICE_ROLE_KEY (both already set for
// the other functions). Alerts go to UK_GHANA_NOTIFY_EMAIL if set, else
// SIGNUP_ALERTS_TO, else info@inspireacademic.org (comma-separated lists
// allowed).
const { Resend } = require('resend');
const { getAdminClient } = require('./_lib/adminAuth');
const { MENTORSHIP_REPLY_TO, cicEmailHtml, escapeHtml, firstName, p, link } = require('./_lib/mentorshipEmail');

const SOURCE = 'uk-ghana-bridge';
const FROM = 'Inspire Centre CIC <noreply@inspireacademic.org>';
const PROGRAMME = 'UK–Ghana Scientific & Professional Bridging Programme';
const ROLE_LABEL = {
  mentee: 'Be mentored',
  mentor: 'Be a mentor',
  expert: 'Share expertise (talks, workshops)',
  partner: 'Partner organisation',
  parent: 'Parent/guardian registering a child',
  other: 'Something else / volunteer',
};

const looksLikeEmail = s => typeof s === 'string' && s.length <= 254 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(s);
const ok = body => ({ statusCode: 200, body: JSON.stringify(body) });

exports.handler = async (event) => {
  if (event.httpMethod !== 'POST') return { statusCode: 405, body: 'Method Not Allowed' };
  if (!process.env.RESEND_API_KEY || !process.env.SUPABASE_SERVICE_ROLE_KEY) {
    console.warn('notify-uk-ghana-bridge: RESEND_API_KEY or SUPABASE_SERVICE_ROLE_KEY not set; skipping.');
    return ok({ sent: false, reason: 'not configured' });
  }

  let email;
  try { email = String(JSON.parse(event.body || '{}').email || '').trim().toLowerCase(); } catch { email = ''; }
  if (!looksLikeEmail(email)) return { statusCode: 400, body: JSON.stringify({ error: 'Invalid email' }) };

  const admin = getAdminClient();
  const since24h = new Date(Date.now() - 24 * 3600 * 1000).toISOString();
  const { data: rows, error } = await admin.schema('vision').from('registrations')
    .select('id, full_name, email, phone, role, location, interest_area, message, created_at')
    .eq('source', SOURCE).eq('email', email).gte('created_at', since24h)
    .order('created_at', { ascending: false }).limit(5);
  if (error) {
    console.error('notify-uk-ghana-bridge lookup failed:', error.message);
    return ok({ sent: false, reason: 'lookup failed' });
  }
  const row = rows && rows[0];
  if (!row || Date.now() - new Date(row.created_at).getTime() > 15 * 60 * 1000) {
    return ok({ sent: false, reason: 'no recent registration' });
  }

  const to = (process.env.UK_GHANA_NOTIFY_EMAIL || process.env.SIGNUP_ALERTS_TO || 'info@inspireacademic.org')
    .split(',').map(e => e.trim()).filter(Boolean);
  const when = new Date(row.created_at).toLocaleString('en-GB', { dateStyle: 'long', timeStyle: 'short', timeZone: 'Europe/London' });
  const roleLabel = ROLE_LABEL[row.role] || row.role;
  const line = (k, v) => `<tr><td style="padding:4px 14px 4px 0;color:#555;vertical-align:top;white-space:nowrap">${k}</td><td style="padding:4px 0">${v ? escapeHtml(v) : '<span style="color:#999">Not given</span>'}</td></tr>`;

  const resend = new Resend(process.env.RESEND_API_KEY);
  const sends = [];

  sends.push(resend.emails.send({
    from: FROM,
    reply_to: row.email,
    to,
    subject: `UK–Ghana Bridge interest: ${row.full_name} (${roleLabel})`,
    html: cicEmailHtml({
      preheader: `${row.full_name} registered interest: ${roleLabel}`,
      bodyHtml: p(`<strong>New register-interest for the ${escapeHtml(PROGRAMME)}</strong>`)
        + `<table cellpadding="0" cellspacing="0" border="0" style="font-size:14px;margin:0 0 14px">`
        + line('Name', row.full_name) + line('Email', row.email) + line('WhatsApp / phone', row.phone)
        + line('Wants to', roleLabel) + line('Location', row.location) + line('Details', row.interest_area)
        + line('Message', row.message) + line('Registered', when)
        + `</table>`
        + p(`<span style="color:#777;font-size:12px">Saved in Supabase: vision.registrations, source = '${SOURCE}'. Reply to this email to answer them directly.</span>`),
    }),
  }));

  if (rows.length <= 3) {
    sends.push(resend.emails.send({
      from: FROM,
      reply_to: MENTORSHIP_REPLY_TO,
      to: row.email,
      subject: `We've received your interest: ${PROGRAMME}`,
      html: cicEmailHtml({
        preheader: 'Thank you for registering your interest.',
        bodyHtml: p(`Hi ${firstName(row.full_name)},`)
          + p(`Thank you for registering your interest in the <strong>${escapeHtml(PROGRAMME)}</strong>: a Ghana–UK bridge for science, technical capability, mentorship and the next generation.`)
          + p(`You told us you'd like to: <strong>${escapeHtml(roleLabel)}</strong>.`)
          + p(`Our team will be in touch with programme details, dates and next steps as they are confirmed. If you have a question in the meantime, just reply to this email.`)
          + p(`Know someone who should be part of this? Share ${link('https://inspirevision.org/ghana', 'inspirevision.org/ghana')}.`)
          + p('With thanks,<br>The Inspire team'),
      }),
    }));
  }

  const results = await Promise.allSettled(sends);
  results.forEach((r, i) => {
    if (r.status === 'rejected' || r.value?.error) console.error(`notify-uk-ghana-bridge send ${i} failed:`, r.reason || r.value?.error);
  });
  const good = r => r && r.status === 'fulfilled' && !r.value?.error;
  return ok({ sent: good(results[0]), confirmationSent: good(results[1]) });
};
