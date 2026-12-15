// Organiser alert + registrant confirmation for "Just Come & Simply Be: A Time
// to Rest" (pages/just-come-simply-be.html, served at /simply-be), an Inspire
// Health & Wellbeing programme hosted by Josephine and Deborah,
// Sat 10 April 2027.
//
// Same safety model as notify-uk-ghana-bridge.js: the browser has already
// saved the row to vision.registrations (source = 'just-come-simply-be'),
// this endpoint takes only an email address, reads that person's newest row
// from the last 15 minutes with the service-role key, and builds both emails
// from the stored row. No recent row means no email. More than 3 rows in 24
// hours means no further confirmations.
//
// Env: RESEND_API_KEY, SUPABASE_SERVICE_ROLE_KEY (already set). Alerts go to
// SIMPLY_BE_NOTIFY_EMAIL if set (e.g. add the hosts' addresses there),
// otherwise to info@inspireacademic.org.
const { Resend } = require('resend');
const { getAdminClient } = require('./_lib/adminAuth');
const { MENTORSHIP_REPLY_TO, cicEmailHtml, escapeHtml, firstName, p, link } = require('./_lib/mentorshipEmail');

const SOURCE = 'just-come-simply-be';
const FROM = 'Inspire Health & Wellbeing <noreply@inspireacademic.org>';
const UNIT = 'Health &amp; Wellbeing';
const EVENT = 'Just Come & Simply Be: A Time to Rest';
const WHEN_WHERE = 'Saturday 10 April 2027, 9:30am to 4:30pm, Bridge Manor Hotel & Spa, Chatham, Kent ME5 9AX';
const ROLE_LABEL = {
  attend: 'Come along',
  group: 'Bring friends (group)',
  updates: 'Hear more first',
  partner: 'Support or sponsor',
};

const looksLikeEmail = s => typeof s === 'string' && s.length <= 254 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(s);
const ok = body => ({ statusCode: 200, body: JSON.stringify(body) });

exports.handler = async (event) => {
  if (event.httpMethod !== 'POST') return { statusCode: 405, body: 'Method Not Allowed' };
  if (!process.env.RESEND_API_KEY || !process.env.SUPABASE_SERVICE_ROLE_KEY) {
    console.warn('notify-simply-be: RESEND_API_KEY or SUPABASE_SERVICE_ROLE_KEY not set; skipping.');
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
    console.error('notify-simply-be lookup failed:', error.message);
    return ok({ sent: false, reason: 'lookup failed' });
  }
  const row = rows && rows[0];
  if (!row || Date.now() - new Date(row.created_at).getTime() > 15 * 60 * 1000) {
    return ok({ sent: false, reason: 'no recent registration' });
  }

  const to = (process.env.SIMPLY_BE_NOTIFY_EMAIL || 'info@inspireacademic.org')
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
    subject: `Simply Be interest: ${row.full_name} (${roleLabel}, ${row.interest_area || 'Places: ?'})`,
    html: cicEmailHtml({
      unit: UNIT,
      preheader: `${row.full_name} registered interest: ${roleLabel}`,
      bodyHtml: p(`<strong>New register-interest for ${escapeHtml(EVENT)}</strong>`)
        + `<table cellpadding="0" cellspacing="0" border="0" style="font-size:14px;margin:0 0 14px">`
        + line('Name', row.full_name) + line('Email', row.email) + line('Mobile / WhatsApp', row.phone)
        + line('Wants to', roleLabel) + line('Places', (row.interest_area || '').replace(/^Places:\s*/, ''))
        + line('Town', row.location) + line('Notes', row.message) + line('Registered', when)
        + `</table>`
        + p(`<span style="color:#777;font-size:12px">Saved in Supabase: vision.registrations, source = '${SOURCE}'. Reply to this email to answer them directly.</span>`),
    }),
  }));

  if (rows.length <= 3) {
    sends.push(resend.emails.send({
      from: FROM,
      reply_to: MENTORSHIP_REPLY_TO,
      to: row.email,
      subject: `You're on the list: ${EVENT}`,
      html: cicEmailHtml({
        unit: UNIT,
        preheader: 'Thank you for registering your interest.',
        bodyHtml: p(`Hi ${firstName(row.full_name)},`)
          + p(`Thank you for registering your interest in <strong>Just Come &amp; Simply Be</strong>, a day of restful adventures, food, chats and space to rest and be you.`)
          + p(`<strong>${escapeHtml(WHEN_WHERE)}</strong>`)
          + p(`This isn't a booking yet: we'll be in touch with booking details to secure your place. For anything in the meantime, reply to this email or call 07950 906 390 / 07850 017892.`)
          + p(`Know someone who needs a day to rest? Share ${link('https://inspirevision.org/simply-be', 'inspirevision.org/simply-be')}.`)
          + p('Warmly,<br>Josephine, Deborah and Inspire Health &amp; Wellbeing'),
      }),
    }));
  }

  const results = await Promise.allSettled(sends);
  results.forEach((r, i) => {
    if (r.status === 'rejected' || r.value?.error) console.error(`notify-simply-be send ${i} failed:`, r.reason || r.value?.error);
  });
  const good = r => r && r.status === 'fulfilled' && !r.value?.error;
  return ok({ sent: good(results[0]), confirmationSent: good(results[1]) });
};
