// Skills & Character Passport (added 2026-12-01) — shared, pure logic.
// Used by dashboard/passport.html (mentee), mentor-portal/mentee-detail.html
// (Passport tab) and tests/passport.spec.js (Node). No DOM, no I/O.
//
// A Passport is built from three sources:
//   * goals the mentee completed            → automatic, no checking needed
//   * Vocation stages their mentor reviewed → automatic, no checking needed
//   * mentorship.passport_entries rows      → added by the mentee, confirmed
//                                              by their mentor (see
//                                              supabase/mentorship_schema_v25_skills_passport.sql)
(function (root) {
  const KINDS = {
    goal:         { label: 'Goals achieved',              icon: '🎯', auto: true },
    vocation:     { label: 'Careers journey',              icon: '🧭', auto: true },
    volunteering: { label: 'Volunteering',                 icon: '🤝', auto: false, prompt: 'Where did you volunteer, and what did you do?' },
    leadership:   { label: 'Leadership',                   icon: '⭐', auto: false, prompt: 'What did you lead, and what happened?' },
    project:      { label: 'Projects',                     icon: '🛠️', auto: false, prompt: 'What did you make or do, and who was it for?' },
    character:    { label: 'Character strengths',          icon: '💪', auto: false, prompt: 'Describe the moment that showed this strength.' },
    course:       { label: 'Courses and certificates',     icon: '📜', auto: false, prompt: 'What did you learn, and who ran it?' },
  };
  // Display order on the page and in the download.
  const ORDER = ['goal', 'vocation', 'volunteering', 'leadership', 'project', 'character', 'course'];
  const ADDABLE = ORDER.filter(k => !KINDS[k].auto);

  // Same keys and labels as onboarding/strengths.html.
  const STRENGTHS = {
    leadership: 'Leadership', creativity: 'Creativity', discipline: 'Discipline', empathy: 'Empathy',
    problem_solving: 'Problem-solving', communication: 'Communication', resilience: 'Resilience', faith: 'Faith',
    curiosity: 'Curiosity', teamwork: 'Teamwork', determination: 'Determination', kindness: 'Kindness',
  };

  const STAGE_LABEL = { discover: 'Discover', explore: 'Explore', test: 'Test', discern: 'Discern', design: 'Design', present: 'Present', review: 'Review' };
  const REVIEWED_STAGE = new Set(['mentor_reviewed', 'complete']);

  const STATUS_LABEL = { pending: 'Waiting for your mentor', confirmed: 'Confirmed by your mentor', returned: 'Sent back by your mentor' };

  // Validate what a mentee typed. Returns { ok, errors: {field: message}, value }.
  function validateEntry(input, today) {
    const errors = {};
    const kind = String(input.kind || '');
    const title = String(input.title || '').trim();
    const description = String(input.description || '').trim();
    const happenedOn = String(input.happened_on || '').trim();
    const hoursRaw = String(input.hours == null ? '' : input.hours).trim();
    const strength = String(input.strength || '').trim();

    if (!ADDABLE.includes(kind)) errors.kind = 'Choose what kind of entry this is.';
    if (!title) errors.title = 'Give your entry a short title.';
    else if (title.length > 120) errors.title = 'Keep the title under 120 characters.';
    if (description.length > 1000) errors.description = 'Keep the description under 1,000 characters.';
    if (!description) errors.description = (KINDS[kind] && KINDS[kind].prompt) || 'Add a sentence or two about it.';
    if (happenedOn) {
      if (!/^\d{4}-\d{2}-\d{2}$/.test(happenedOn) || isNaN(Date.parse(happenedOn))) errors.happened_on = 'Use a real date.';
      else if (today && happenedOn > today) errors.happened_on = 'The date can’t be in the future.';
    }
    let hours = null;
    if (kind === 'volunteering' && hoursRaw) {
      hours = Number(hoursRaw);
      if (!isFinite(hours) || hours <= 0 || hours > 5000) errors.hours = 'Enter the number of hours, for example 4.';
      else hours = Math.round(hours * 10) / 10;
    }
    if (kind === 'character' && !STRENGTHS[strength]) errors.strength = 'Choose the strength this shows.';

    return {
      ok: Object.keys(errors).length === 0,
      errors,
      value: {
        kind, title, description: description || null,
        happened_on: happenedOn || null,
        hours: kind === 'volunteering' ? hours : null,
        strength: kind === 'character' ? strength : null,
      },
    };
  }

  // Build the Passport. `entries` are passport_entries rows; `goals` and
  // `stages` are the mentee's goals and vocation_stage_progress rows.
  // { confirmedOnly: true } leaves out anything not yet confirmed (used for
  // the download and the mentor's "confirmed" list).
  // Returns { sections: [{kind,label,icon,items:[...]}], counts }.
  function buildPassport({ entries = [], goals = [], stages = [] }, opts = {}) {
    const items = [];
    for (const g of goals) {
      if (g.status !== 'completed') continue;
      items.push({ id: 'goal-' + g.id, kind: 'goal', title: g.title || 'A goal', description: g.description || null,
        date: (g.updated_at || g.created_at || '').slice(0, 10) || null, status: 'confirmed', auto: true });
    }
    for (const s of stages) {
      if (!REVIEWED_STAGE.has(s.status)) continue;
      const label = STAGE_LABEL[s.stage] || s.stage;
      items.push({ id: 'stage-' + s.stage, kind: 'vocation', title: `Completed the ${label} stage of Vocation & Life Pathways`,
        description: 'Reviewed with their mentor.', date: (s.mentor_reviewed_at || s.completed_at || s.updated_at || '').slice(0, 10) || null,
        status: 'confirmed', auto: true });
    }
    for (const e of entries) {
      if (opts.confirmedOnly && e.status !== 'confirmed') continue;
      items.push({ id: e.id, kind: e.kind, title: e.title, description: e.description || null,
        date: e.happened_on || (e.created_at || '').slice(0, 10) || null, hours: e.hours == null ? null : Number(e.hours),
        strength: e.strength || null, strengthLabel: e.strength ? (STRENGTHS[e.strength] || e.strength) : null,
        status: e.status, mentorNote: e.mentor_note || null, auto: false, raw: e });
    }
    const byDateDesc = (a, b) => String(b.date || '').localeCompare(String(a.date || ''));
    const sections = ORDER.map(kind => ({ kind, label: KINDS[kind].label, icon: KINDS[kind].icon,
      items: items.filter(i => i.kind === kind).sort(byDateDesc) })).filter(s => s.items.length);
    const counts = {
      confirmed: items.filter(i => i.status === 'confirmed').length,
      pending: items.filter(i => i.status === 'pending').length,
      returned: items.filter(i => i.status === 'returned').length,
      volunteeringHours: items.filter(i => i.kind === 'volunteering' && i.status === 'confirmed' && i.hours).reduce((t, i) => t + i.hours, 0),
    };
    return { sections, counts };
  }

  function formatDate(iso) {
    if (!iso) return '';
    const d = new Date(iso.length === 10 ? iso + 'T12:00:00Z' : iso);
    return isNaN(d) ? '' : d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });
  }

  const api = { KINDS, ORDER, ADDABLE, STRENGTHS, STAGE_LABEL, STATUS_LABEL, validateEntry, buildPassport, formatDate };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.Passport = api;
})(typeof window !== 'undefined' ? window : this);
