// Emails a mentee's assigned mentor when the mentee marks a Vocation &
// Life Pathways stage "Ready for Review" (added 2026-11-30). Before this,
// nothing told the mentor at all — a mentee could mark stages ready and
// wait indefinitely unless the mentor happened to open the review page.
//
// Called best-effort by markStageReadyForReview() in
// mentorship/js/vocation-stage.js right after the status UPDATE succeeds.
// The database row is already saved by then, so a failure here never
// loses anything — the mentor still sees the stage on their review page.
//
// Same security shape as notify-mentor-message.js: the caller's own
// Supabase session identifies the mentee, and everything else (the stage
// really is ready_for_review, who the active mentor is, their email) is
// re-derived server-side with the service-role client. The request body
// only names the stage, and is never trusted for authorization.
//
// Reuses RESEND_API_KEY + SUPABASE_SERVICE_ROLE_KEY — no new env vars.
const { Resend } = require('resend');
const { createClient } = require('@supabase/supabase-js');
const { getAdminClient } = require('./_lib/adminAuth');
const { MENTORSHIP_FROM, MENTORSHIP_REPLY_TO } = require('./_lib/mentorshipEmail');

const SUPABASE_URL = 'https://ygtsrdwoikqnrbexjrtl.supabase.co';
// Same public anon/publishable key already used client-side in assets/supabase.js.
const SUPABASE_ANON_KEY = 'sb_publishable_XxmrO4J18iyQ1Srub73BhQ_FBhd8mXR';

const STAGE_LABELS = {
  discover: 'Discover', explore: 'Explore', test: 'Test', discern: 'Discern',
  design: 'Design', present: 'Present', review: 'Review',
};
// Only email for a stage marked ready in the last few minutes, so the
// endpoint can't be replayed later to send a mentor repeated emails.
const FRESH_MS = 10 * 60 * 1000;

const escapeHtml = s => String(s || '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

// Pure decision logic — exported for tests/notify-stage-ready.spec.js.
// Returns { send: true } or { send: false, status, reason }.
function decideStageReadyEmail({ stage, progress, assignment, now = Date.now() }) {
  if (!STAGE_LABELS[stage]) return { send: false, status: 400, reason: 'unknown stage' };
  if (!progress || progress.status !== 'ready_for_review') return { send: false, status: 409, reason: 'stage is not ready for review' };
  const markedAt = Date.parse(progress.marked_ready_at || '');
  if (!markedAt || now - markedAt > FRESH_MS || markedAt - now > FRESH_MS) return { send: false, status: 409, reason: 'not marked ready just now' };
  if (!assignment || !assignment.mentor_id) return { send: false, status: 200, reason: 'no active mentor' };
  return { send: true };
}

function buildStageReadyEmail({ studentId, studentName, mentorName, stage }) {
  const label = STAGE_LABELS[stage];
  // Open the review page on the tab holding that stage's work.
  const tab = { discover: 'discover', test: 'test', discern: 'hypotheses', design: 'reflections', present: 'reflections' }[stage] || 'overview';
  const url = `https://www.inspirevision.org/mentorship/mentor-portal/vocation-review.html?student=${encodeURIComponent(studentId)}&tab=${tab}`;
  const name = escapeHtml(studentName || 'Your mentee');
  return {
    subject: `${studentName || 'Your mentee'} marked ${label} ready for review`,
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
      <div class="tag">Vocation &amp; Life Pathways</div>
      <div style="font-size:20px; font-weight:700">${name} finished ${label}</div>
    </div>
    <div class="content">
      <p>Hi ${escapeHtml(mentorName || 'there')},</p>
      <p>${name} has marked the <strong>${label}</strong> stage ready for your review. Have a look at what they wrote, talk it through with them, then mark it reviewed or send it back with a note.</p>
      <a class="cta" href="${url}">Open their journey review</a>
      <p class="meta" style="margin-top:20px">You're getting this because you're ${name}'s assigned mentor on Inspire Mentorship.</p>
    </div>
  </div>
</body>
</html>`,
  };
}

exports.handler = async (event) => {
  if (event.httpMethod !== 'POST') return { statusCode: 405, body: 'Method Not Allowed' };

  const authHeader = event.headers.authorization || event.headers.Authorization || '';
  const token = authHeader.replace(/^Bearer\s+/i, '');
  if (!token) return { statusCode: 401, body: JSON.stringify({ error: 'Missing Authorization header' }) };
  const anon = createClient(SUPABASE_URL, SUPABASE_ANON_KEY);
  const { data: { user: student }, error: authErr } = await anon.auth.getUser(token);
  if (authErr || !student) return { statusCode: 401, body: JSON.stringify({ error: 'Invalid or expired session' }) };

  let stage;
  try { ({ stage } = JSON.parse(event.body || '{}')); } catch (e) {
    return { statusCode: 400, body: JSON.stringify({ error: 'Invalid JSON body' }) };
  }

  if (!process.env.SUPABASE_SERVICE_ROLE_KEY || !process.env.RESEND_API_KEY) {
    console.warn('SUPABASE_SERVICE_ROLE_KEY or RESEND_API_KEY not set — skipping stage-ready email.');
    return { statusCode: 200, body: JSON.stringify({ sent: false, reason: 'not configured' }) };
  }

  try {
    const admin = getAdminClient();
    const [{ data: progress }, { data: assignment }] = await Promise.all([
      admin.schema('mentorship').from('vocation_stage_progress')
        .select('status, marked_ready_at').eq('student_id', student.id).eq('stage', stage).maybeSingle(),
      admin.schema('mentorship').from('mentor_assignments')
        .select('mentor_id, mentor_name, student_name').eq('student_id', student.id).eq('status', 'active').maybeSingle(),
    ]);

    const decision = decideStageReadyEmail({ stage, progress, assignment });
    if (!decision.send) return { statusCode: decision.status, body: JSON.stringify({ sent: false, reason: decision.reason }) };

    const { data: { user: mentor }, error: mentorErr } = await admin.auth.admin.getUserById(assignment.mentor_id);
    if (mentorErr || !mentor?.email) return { statusCode: 200, body: JSON.stringify({ sent: false, reason: 'mentor has no email on file' }) };

    const email = buildStageReadyEmail({
      studentId: student.id,
      studentName: assignment.student_name || student.user_metadata?.full_name,
      mentorName: mentor.user_metadata?.full_name || assignment.mentor_name,
      stage,
    });
    const resend = new Resend(process.env.RESEND_API_KEY);
    const { data, error } = await resend.emails.send({
      // Same single verified sending domain as the other notify-* functions.
      from: MENTORSHIP_FROM,
      reply_to: MENTORSHIP_REPLY_TO, // resend@3 field name (replyTo is ignored)
      to: mentor.email,
      subject: email.subject,
      html: email.html,
    });
    if (error) throw error;
    return { statusCode: 200, body: JSON.stringify({ sent: true, messageId: data.id }) };
  } catch (error) {
    console.error('notify-stage-ready failed:', error);
    // Still 200 — the stage is already marked ready; a failed email
    // shouldn't surface as an error to the mentee.
    return { statusCode: 200, body: JSON.stringify({ sent: false, error: error.message }) };
  }
};

exports.decideStageReadyEmail = decideStageReadyEmail;
exports.buildStageReadyEmail = buildStageReadyEmail;
