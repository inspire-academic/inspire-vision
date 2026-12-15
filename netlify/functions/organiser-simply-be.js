// Read-only list of "Just Come & Simply Be" register-interest sign-ups for
// the event's own organisers (Josephine and Deborah), behind a private link:
// /simply-be/organiser#key=<key>. Used by pages/simply-be-organiser.html.
//
// Why a link key, not the admin login: ADMIN_EMAILS (requireAdmin) opens
// every admin function on the site, including mentorship and safeguarding
// data about young people. An external event host must only ever see this
// one event's rows, so this function checks its own key and nothing it does
// touches any other table or source.
//
// Only the SHA-256 of the key is stored here, so the repo never holds the
// key itself. To revoke or rotate the link: generate a new random key, put
// its SHA-256 hex in the SIMPLY_BE_ORGANISER_KEY_SHA256 env var in Netlify
// (which overrides the default below), and send the organisers the new link.
const crypto = require('crypto');
const { getAdminClient } = require('./_lib/adminAuth');

const SOURCE = 'just-come-simply-be';
const DEFAULT_KEY_SHA256 = '4a682529070d17b498da3c689ec8b641af438c2899d2a4e6a451a17dfbf65374';

const json = (statusCode, body) => ({
  statusCode,
  headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' },
  body: JSON.stringify(body),
});

function keyMatches(key) {
  if (typeof key !== 'string' || key.length < 20 || key.length > 200) return false;
  const expected = Buffer.from((process.env.SIMPLY_BE_ORGANISER_KEY_SHA256 || DEFAULT_KEY_SHA256).trim(), 'hex');
  const actual = crypto.createHash('sha256').update(key).digest();
  return expected.length === actual.length && crypto.timingSafeEqual(expected, actual);
}

exports.handler = async (event) => {
  if (event.httpMethod !== 'POST') return json(405, { error: 'Method Not Allowed' });
  if (!process.env.SUPABASE_SERVICE_ROLE_KEY) return json(500, { error: 'Not configured' });

  let key = '';
  try { key = JSON.parse(event.body || '{}').key; } catch { /* falls through to 403 */ }
  if (!keyMatches(key)) return json(403, { error: 'This organiser link is not valid. Please ask Inspire for a new one.' });

  const { data, error } = await getAdminClient().schema('vision').from('registrations')
    .select('created_at, full_name, email, phone, role, location, interest_area, message')
    .eq('source', SOURCE)
    .order('created_at', { ascending: false })
    .limit(2000);
  if (error) {
    console.error('organiser-simply-be list failed:', error.message);
    return json(500, { error: 'Could not load registrations. Please try again.' });
  }
  return json(200, { registrations: data || [] });
};
