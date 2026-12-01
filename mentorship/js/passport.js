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
      items.push({ id: 'stage-' + s.stage, kind: 'vocation', stageLabel: label, title: `Completed the ${label} stage of Vocation & Life Pathways`,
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

  // ── Mentor reference letter (added 2026-12-01) ───────────────
  // A starting draft only: built from CONFIRMED Passport items, with
  // [square-bracket] prompts where the mentor must add what they know
  // first-hand. The mentor edits it before downloading; nothing is stored.
  const PURPOSES = {
    university:     { label: 'University (UCAS)', opening: n => `${n}’s university application`, forWhat: 'at university' },
    job:            { label: 'Job',               opening: n => `${n}’s job application`,        forWhat: 'in this role' },
    apprenticeship: { label: 'Apprenticeship',    opening: n => `${n}’s apprenticeship application`, forWhat: 'in this apprenticeship' },
    dofe:           { label: 'Duke of Edinburgh', opening: n => `${n} for the Duke of Edinburgh Award`, forWhat: 'in the Duke of Edinburgh Award' },
    general:        { label: 'Other',             opening: n => `${n}’s application`,             forWhat: 'in this opportunity' },
  };

  function listPhrase(items) {
    const xs = items.filter(Boolean);
    if (xs.length <= 1) return xs[0] || '';
    return xs.slice(0, -1).join(', ') + ' and ' + xs[xs.length - 1];
  }
  const quoted = t => `“${String(t).trim().replace(/[.。]+$/, '')}”`;

  function draftReferenceLetter({ menteeName, mentorName, since, purpose = 'general', passport }) {
    const full = String(menteeName || '').trim() || '[name]';
    const first = full.split(/\s+/)[0];
    const secs = {};
    for (const s of (passport && passport.sections) || []) secs[s.kind] = s.items.filter(i => i.status === 'confirmed');
    const sinceText = since ? new Date(since).toLocaleDateString('en-GB', { month: 'long', year: 'numeric', timeZone: 'UTC' }) : '[month and year]';
    const paras = [];

    const why = PURPOSES[purpose] || PURPOSES.general;
    paras.push(`I am pleased to write in support of ${why.opening(full)}. I have been ${first}’s mentor through Inspire Mentorship, a programme run by Inspire Centre CIC, since ${sinceText}. We meet regularly to work on ${first}’s goals, character and next steps.`);

    const character = secs.character || [];
    if (character.length) {
      const strengths = [...new Set(character.map(i => (i.strengthLabel || '').toLowerCase()).filter(Boolean))];
      paras.push(`${first} has shown real ${listPhrase(strengths)}. For example: ${character.slice(0, 2).map(i => quoted(i.title)).join('; ')}. [Add a short example from your own time with ${first}.]`);
    } else {
      paras.push(`[Describe one or two of ${first}’s strengths, with an example you have seen yourself.]`);
    }

    const contribution = [];
    const vol = secs.volunteering || [];
    if (vol.length) {
      const hours = vol.reduce((t, i) => t + (i.hours || 0), 0);
      contribution.push(hours
        ? `${first} has given ${hours} hour${hours === 1 ? '' : 's'} of volunteering, including ${listPhrase(vol.slice(0, 3).map(i => quoted(i.title)))}.`
        : `${first} volunteers, including ${listPhrase(vol.slice(0, 3).map(i => quoted(i.title)))}.`);
    }
    const lead = secs.leadership || [];
    if (lead.length) contribution.push(`${first} has taken on leadership, including ${listPhrase(lead.slice(0, 3).map(i => quoted(i.title)))}.`);
    const proj = secs.project || [];
    if (proj.length) contribution.push(`${first}’s projects include ${listPhrase(proj.slice(0, 3).map(i => quoted(i.title)))}.`);
    if (contribution.length) paras.push(contribution.join(' '));

    const growth = [];
    const goals = secs.goal || [];
    if (goals.length === 1) growth.push(`During our time together ${first} has set and completed a personal goal: ${quoted(goals[0].title)}.`);
    else if (goals.length) growth.push(`During our time together ${first} has set and completed ${goals.length} personal goals, including ${quoted(goals[0].title)}.`);
    const stages = secs.vocation || [];
    if (stages.length) {
      const names = listPhrase(stages.map(i => i.stageLabel).filter(Boolean).reverse());
      growth.push(`${first} has also completed the ${names} stage${stages.length === 1 ? '' : 's'} of Vocation & Life Pathways, our careers programme, thinking carefully about future study and work.`);
    }
    const courses = secs.course || [];
    if (courses.length) growth.push(`${first} has also completed ${listPhrase(courses.slice(0, 3).map(i => quoted(i.title)))}.`);
    if (growth.length) paras.push(growth.join(' '));

    paras.push(`[Say in your own words why ${first} would do well ${why.forWhat}.] I recommend ${first} warmly. Please contact me through Inspire Centre CIC at inspirecenter_cic@inspireacademic.org if you would like to discuss this reference.`);

    const sign = `Yours faithfully,\n\n${String(mentorName || '').trim() || '[your name]'}\nVolunteer Mentor, Inspire Mentorship\nInspire Centre CIC`;
    return `To whom it may concern,\n\n${paras.join('\n\n')}\n\n${sign}`;
  }

  const api = { KINDS, ORDER, ADDABLE, STRENGTHS, STAGE_LABEL, STATUS_LABEL, PURPOSES, validateEntry, buildPassport, formatDate, draftReferenceLetter };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.Passport = api;
})(typeof window !== 'undefined' ? window : this);
