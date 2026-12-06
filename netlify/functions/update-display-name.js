// Copies a person's new display name onto the rows that keep their own
// copy of it (added 2026-12-06, with the "Edit my name" account menu item
// in mentorship/js/account-menu.js).
//
// Names are stored twice in Mentorship: the source of truth is the auth
// user's user_metadata.full_name, and several tables keep a denormalized
// copy taken at the time the row was made (mentor_assignments.student_name
// / mentor_name, mentor_applications.full_name, sessions.mentor_name,
// messages.mentor_name). Without this, a changed name would show on the
// person's own pages but the old name would stay on their mentor's or
// mentee's pages.
//
// Security: the caller's own Supabase session identifies them. The new
// name is read back from their auth record server-side (the client has
// just saved it there with auth.updateUser) — the request body is ignored,
// so nobody can write a name onto someone else's rows, and a caller can
// only ever copy their own current name onto rows that are about them.
//
// Reuses SUPABASE_SERVICE_ROLE_KEY — no new env vars.
const { getAdminClient } = require('./_lib/adminAuth');

// Pure: which updates to make for this user. Exported for tests.
function planNameSync(user) {
  const name = String(user?.user_metadata?.full_name || '').replace(/\s+/g, ' ').trim().slice(0, 80);
  if (!user?.id || name.length < 2) return [];
  return [
    { table: 'mentor_assignments', set: { student_name: name }, match: { student_id: user.id } },
    { table: 'mentor_assignments', set: { mentor_name: name }, match: { mentor_id: user.id } },
    { table: 'mentor_applications', set: { full_name: name }, match: { mentor_id: user.id } },
    { table: 'sessions', set: { mentor_name: name }, match: { mentor_id: user.id } },
    { table: 'messages', set: { mentor_name: name }, match: { mentor_id: user.id } },
  ];
}

exports.planNameSync = planNameSync;

exports.handler = async (event) => {
  if (event.httpMethod !== 'POST') return { statusCode: 405, body: 'Method Not Allowed' };
  const authHeader = event.headers.authorization || event.headers.Authorization || '';
  const token = authHeader.replace(/^Bearer\s+/i, '');
  if (!token) return { statusCode: 401, body: JSON.stringify({ error: 'Missing Authorization header' }) };
  if (!process.env.SUPABASE_SERVICE_ROLE_KEY) {
    return { statusCode: 200, body: JSON.stringify({ error: 'Not configured — SUPABASE_SERVICE_ROLE_KEY missing' }) };
  }

  const admin = getAdminClient();
  const { data: { user } = {}, error: authErr } = await admin.auth.getUser(token);
  if (authErr || !user) return { statusCode: 401, body: JSON.stringify({ error: 'Invalid or expired session' }) };

  const plan = planNameSync(user);
  if (!plan.length) return { statusCode: 400, body: JSON.stringify({ error: 'No name on this account' }) };

  const failed = [];
  for (const step of plan) {
    const { error } = await admin.schema('mentorship').from(step.table).update(step.set).match(step.match);
    if (error) { console.warn(`update-display-name: ${step.table} failed:`, error.message); failed.push(step.table); }
  }
  return { statusCode: 200, body: JSON.stringify({ ok: failed.length === 0, failed }) };
};
