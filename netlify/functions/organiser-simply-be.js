// Read-only list of "Just Come & Simply Be" register-interest sign-ups for
// the event's own organisers (Josephine and Deborah). Used by
// pages/simply-be-organiser.html (/simply-be/organiser).
//
// Access: the caller must be signed in (their Supabase session, sent as a
// Bearer token) AND their email must be on this event's organiser list:
//   SIMPLY_BE_ORGANISERS  comma-separated emails (Netlify env var), plus
//   ADMIN_EMAILS          the site admins, who can see every event anyway.
// Inspire Academic and Inspire Vision share one Supabase project, so the
// organisers sign in with the email and password they already use for
// Inspire Academic: no separate account.
//
// Deliberately NOT requireAdmin(): putting an external host on ADMIN_EMAILS
// would open every admin function on the site, including mentorship and
// safeguarding data about young people. This function only ever reads rows
// with source 'just-come-simply-be' and cannot change anything.
//
// The list lives in an env var, not in this file, because this repo is public.
// (This replaced an earlier "#key=" private-link version on 2026-12-15; link
// keys are no longer accepted.)
const { getAdminClient } = require('./_lib/adminAuth');

const SOURCE = 'just-come-simply-be';

const json = (statusCode, body) => ({
  statusCode,
  headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' },
  body: JSON.stringify(body),
});

const emailList = v => (v || '').split(',').map(e => e.trim().toLowerCase()).filter(Boolean);

exports.handler = async (event) => {
  if (event.httpMethod !== 'POST') return json(405, { error: 'Method Not Allowed' });
  if (!process.env.SUPABASE_SERVICE_ROLE_KEY) return json(500, { error: 'Not configured' });

  const token = (event.headers.authorization || event.headers.Authorization || '').replace(/^Bearer\s+/i, '');
  if (!token) return json(401, { error: 'Please sign in.' });

  const admin = getAdminClient();
  const { data: { user } = {}, error: authError } = await admin.auth.getUser(token);
  if (authError || !user) return json(401, { error: 'Your session has expired. Please sign in again.' });

  const allowed = new Set([...emailList(process.env.SIMPLY_BE_ORGANISERS), ...emailList(process.env.ADMIN_EMAILS)]);
  if (!allowed.has((user.email || '').toLowerCase())) {
    return json(403, { error: 'This account does not have organiser access for Simply Be. If you are an organiser, ask Inspire to add your email.' });
  }

  const { data, error } = await admin.schema('vision').from('registrations')
    .select('created_at, full_name, email, phone, role, location, interest_area, message')
    .eq('source', SOURCE)
    .order('created_at', { ascending: false })
    .limit(2000);
  if (error) {
    console.error('organiser-simply-be list failed:', error.message);
    return json(500, { error: 'Could not load registrations. Please try again.' });
  }
  return json(200, { registrations: data || [], signedInAs: user.email });
};
