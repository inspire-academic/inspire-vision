// Mentor application review — list / approve / reject pending mentor
// applications. The queryable record of truth is mentorship.mentor_applications
// (mentorship_schema_v5_mentor_applications.sql) — mentors.html inserts a
// row there right after signup. Approval still also touches
// auth.users.user_metadata purely so the account can read its own status
// client-side for the login redirect; that copy is never trusted for
// anything security-relevant (see mentor_applications' own RLS: an
// applicant can create their own pending row and read it back, but there
// is no client UPDATE/DELETE policy at all — only this service-role
// function can change status).
//
// Requires two env vars in Netlify's dashboard, neither of which exist
// yet (Site settings -> Environment variables):
//   SUPABASE_SERVICE_ROLE_KEY — Project Settings -> API -> service_role
//   ADMIN_EMAILS              — comma-separated allowlist, e.g.
//                                "you@example.com,other-admin@example.com"
//
// Every request must carry the caller's own Supabase access token
// (Authorization: Bearer <token>) so we can verify who's asking before
// touching anyone's account. No token, or a token for an email not on
// the allowlist, gets a 401/403 — this endpoint can read every
// mentee's name and email and can grant mentor access to minors, so it
// is not something to leave open.
const { getAdminClient, requireAdmin } = require('./_lib/adminAuth');
const { Resend } = require('resend');
const { MENTORSHIP_FROM, MENTORSHIP_REPLY_TO } = require('./_lib/mentorshipEmail');

// Approval email (added 2026-11-30). Before this, approving a mentor told
// them nothing — a real applicant finished training, was approved five
// days later, and was left "awaiting to hear from us". Pure + exported so
// tests/admin-mentors-approval-email.spec.js can check it without Resend.
const escapeHtml = s => String(s || '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
function buildApprovalEmail({ fullName }) {
  const first = escapeHtml((fullName || '').trim().split(/s+/)[0] || 'there');
  return {
    subject: 'You’re approved as an Inspire mentor',
    html: `
<!DOCTYPE html>
<html>
<head>
  <meta charset="UTF-8">
  <style>
    body { font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Arial, sans-serif; line-height: 1.6; color: #333; }
    .container { max-width: 600px; margin: 0 auto; padding: 20px; }
    .header { background: #0A1628; color: white; padding: 24px 20px; border-radius: 8px 8px 0 0; }
    .header .tag { display:inline-block; background:#B85C1A; color:#fff; font-size:12px; font-weight:700; padding:4px 10px; border-radius:999px; margin-bottom:8px; }
    .content { background: #fff; padding: 24px 20px; border: 1px solid #eee; border-top: none; border-radius: 0 0 8px 8px; }
    .meta { color: #666; font-size: 13px; }
    .cta { display:inline-block; margin-top:8px; background:#B85C1A; color:#fff !important; text-decoration:none; padding:10px 18px; border-radius:8px; font-weight:700; font-size:14px; }
  </style>
</head>
<body>
  <div class="container">
    <div class="header">
      <div class="tag">Inspire Mentorship</div>
      <div style="font-size:20px; font-weight:700">Welcome aboard, ${first}</div>
    </div>
    <div class="content">
      <p>Thank you for completing your mentor training. Your application has been reviewed and <strong>you’re approved as an Inspire mentor</strong>.</p>
      <p>What happens next: we’ll confirm your safeguarding check with you, then pair you with a mentee. You’ll see them in your Mentor Portal as soon as that happens.</p>
      <a class="cta" href="https://www.inspirevision.org/mentorship/mentor-portal/index.html">Open your Mentor Portal</a>
      <p class="meta" style="margin-top:20px">Questions? Just reply to the person who invited you, or contact the Inspire team.</p>
    </div>
  </div>
</body>
</html>`,
  };
}

// Best-effort: the approval itself is already saved when this runs, so a
// missing key or a Resend error is logged, never surfaced as a failure.
async function sendApprovalEmail(user) {
  if (!process.env.RESEND_API_KEY || !user?.email) return { sent: false };
  try {
    const email = buildApprovalEmail({ fullName: user.user_metadata?.full_name });
    const { error } = await new Resend(process.env.RESEND_API_KEY).emails.send({
      from: MENTORSHIP_FROM, // same verified domain as the notify-* functions
      reply_to: MENTORSHIP_REPLY_TO, // resend@3 field name (replyTo is ignored)
      to: user.email,
      subject: email.subject,
      html: email.html,
    });
    if (error) throw error;
    return { sent: true };
  } catch (e) {
    console.error('Mentor approval email failed (approval still saved):', e);
    return { sent: false };
  }
}

// Source of truth for what "mentor training" means, mirrored in
// mentor-onboarding/training.html (see that file's own comment on this
// same constant) — no bundler in this repo, so it's duplicated rather
// than shared. Used both to show progress on the pending list and, more
// importantly, to actually block the 'approve' action below until a
// mentor has done all five — a real gate, not just an admin's guess.
const REQUIRED_TRAINING_MODULE_SLUGS = [
  'safeguarding-basics',
  'active-listening',
  'boundaries-consistency',
  'using-the-platform',
  'ask-dont-tell',
];

async function listPendingMentors(admin) {
  const [{ data, error }, { data: checks, error: checksErr }, { data: training, error: trainingErr }] = await Promise.all([
    admin.schema('mentorship').from('mentor_applications')
      .select('*').eq('status', 'pending_review').order('created_at', { ascending: true }),
    admin.schema('mentorship').from('mentor_safeguarding_checks').select('*'),
    admin.schema('mentorship').from('mentor_training_progress').select('mentor_id, module_slug'),
  ]);
  if (error) throw error;
  if (checksErr) throw checksErr;
  if (trainingErr) throw trainingErr;
  const checkByMentor = new Map((checks || []).map(c => [c.mentor_id, c]));
  const trainingByMentor = new Map();
  (training || []).forEach(t => {
    if (!trainingByMentor.has(t.mentor_id)) trainingByMentor.set(t.mentor_id, new Set());
    trainingByMentor.get(t.mentor_id).add(t.module_slug);
  });
  return (data || []).map(a => ({
    id: a.mentor_id,
    email: a.email,
    full_name: a.full_name || '',
    motivation: a.motivation || '',
    created_at: a.created_at,
    safeguarding_status: checkByMentor.get(a.mentor_id)?.status || 'not_started',
    safeguarding_notes: checkByMentor.get(a.mentor_id)?.notes || '',
    training_completed: (trainingByMentor.get(a.mentor_id) || new Set()).size,
    training_total: REQUIRED_TRAINING_MODULE_SLUGS.length,
  }));
}

exports.handler = async (event) => {
  if (event.httpMethod !== 'POST') {
    return { statusCode: 405, body: 'Method Not Allowed' };
  }
  if (!process.env.SUPABASE_SERVICE_ROLE_KEY) {
    return { statusCode: 200, body: JSON.stringify({ error: 'Not configured — SUPABASE_SERVICE_ROLE_KEY missing' }) };
  }

  const admin = getAdminClient();
  const auth = await requireAdmin(event, admin);
  if (!auth.ok) {
    return { statusCode: auth.status, body: JSON.stringify({ error: auth.error }) };
  }

  try {
    const { action, userId, safeguardingStatus, safeguardingNotes } = JSON.parse(event.body || '{}');

    if (action === 'list') {
      const pending = await listPendingMentors(admin);
      return { statusCode: 200, body: JSON.stringify({ pending }) };
    }

    if (action === 'setSafeguarding') {
      if (!userId) return { statusCode: 400, body: JSON.stringify({ error: 'Missing userId' }) };
      const allowed = ['not_started', 'in_progress', 'passed', 'failed'];
      if (!allowed.includes(safeguardingStatus)) {
        return { statusCode: 400, body: JSON.stringify({ error: 'Invalid safeguardingStatus' }) };
      }
      // Upsert, same reasoning as mentor_applications' approval upsert:
      // this may be the first time a check is recorded for this mentor,
      // so a plain UPDATE could silently affect zero rows.
      const { error: upsertErr } = await admin.schema('mentorship').from('mentor_safeguarding_checks').upsert({
        mentor_id: userId,
        status: safeguardingStatus,
        notes: safeguardingNotes || null,
        checked_by: auth.user.id,
        checked_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      });
      if (upsertErr) return { statusCode: 500, body: JSON.stringify({ error: upsertErr.message }) };
      return { statusCode: 200, body: JSON.stringify({ ok: true }) };
    }

    if (action === 'approve' || action === 'reject') {
      if (!userId) return { statusCode: 400, body: JSON.stringify({ error: 'Missing userId' }) };
      const { data: existing, error: fetchErr } = await admin.auth.admin.getUserById(userId);
      if (fetchErr || !existing?.user) {
        return { statusCode: 404, body: JSON.stringify({ error: 'Mentor application not found' }) };
      }

      // Real gate, not just an admin's judgment call — a mentor can't be
      // approved until mentor-onboarding/training.html shows all four
      // modules complete. Only checked on approve; rejecting never needed it.
      if (action === 'approve') {
        const { data: training, error: trainingErr } = await admin.schema('mentorship')
          .from('mentor_training_progress').select('module_slug').eq('mentor_id', userId);
        if (trainingErr) return { statusCode: 500, body: JSON.stringify({ error: trainingErr.message }) };
        const completed = new Set((training || []).map(t => t.module_slug));
        const missing = REQUIRED_TRAINING_MODULE_SLUGS.filter(slug => !completed.has(slug));
        if (missing.length) {
          return {
            statusCode: 400,
            body: JSON.stringify({
              error: `This mentor hasn't finished mentor training yet — ${REQUIRED_TRAINING_MODULE_SLUGS.length - missing.length} of ${REQUIRED_TRAINING_MODULE_SLUGS.length} modules complete.`,
            }),
          };
        }
      }

      const newStatus = action === 'approve' ? 'approved' : 'rejected';
      // updateUserById replaces user_metadata wholesale — merge in the
      // existing fields so approving someone doesn't wipe their name,
      // email, or application answers. This metadata copy is kept purely
      // so the client can read its own status for the login redirect —
      // it is NOT the authoritative record (see mentor_applications
      // below), because a user can freely rewrite their own metadata.
      const { error: updateErr } = await admin.auth.admin.updateUserById(userId, {
        user_metadata: {
          ...existing.user.user_metadata,
          mentor_status: newStatus,
        },
      });
      if (updateErr) return { statusCode: 500, body: JSON.stringify({ error: updateErr.message }) };

      // Authoritative record (docs/assurance/mentorship/FOLLOWUP-mentor-status-spoofable-picker.md):
      // admin-matching.js's mentor picker must read this, not user_metadata,
      // since only this table is unreachable by the account owner themselves
      // — mentor_applications has no client UPDATE policy at all. Upsert,
      // not update: if mentors.html's own insert at signup ever failed
      // (logged there, best-effort), a plain UPDATE would silently affect
      // zero rows and this approval would appear to succeed while doing
      // nothing — upsert recreates the row from the auth account instead.
      const { error: appErr } = await admin.schema('mentorship').from('mentor_applications').upsert({
        mentor_id: userId,
        email: existing.user.email,
        full_name: existing.user.user_metadata?.full_name || '',
        motivation: existing.user.user_metadata?.mentor_motivation || '',
        status: newStatus,
        reviewed_by: auth.user.id,
        reviewed_at: new Date().toISOString(),
      });
      if (appErr) return { statusCode: 500, body: JSON.stringify({ error: appErr.message }) };

      const emailed = action === 'approve' ? (await sendApprovalEmail(existing.user)).sent : false;
      return { statusCode: 200, body: JSON.stringify({ ok: true, emailed }) };
    }

    return { statusCode: 400, body: JSON.stringify({ error: 'Unknown action' }) };
  } catch (error) {
    console.error('admin-mentors failed:', error);
    return { statusCode: 500, body: JSON.stringify({ error: error.message }) };
  }
};

exports.buildApprovalEmail = buildApprovalEmail;
