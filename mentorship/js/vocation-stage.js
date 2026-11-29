// ============================================
// Inspire Vocation & Life Pathways — shared stage-machine helpers
// Loaded after /assets/supabase.js, before each page's own inline
// script. Plain globals (window.X), matching this codebase's existing
// no-build-step convention (same shape as assets/supabase.js/nav.js) —
// not a components framework. Everything else (auth boilerplate,
// sidebar/topbar, per-page form wiring) stays copy-pasted per page.
// ============================================

// Ordered stage metadata — single source of truth for stage keys/labels/
// routes across every dashboard/vocation/*.html page.
window.VOCATION_STAGES = [
  { key: 'discover', label: 'Discover', short: '1', href: '/mentorship/dashboard/vocation/discover.html' },
  { key: 'explore', label: 'Explore', short: '2', href: '/mentorship/dashboard/vocation/explore.html' },
  { key: 'test', label: 'Test', short: '3', href: '/mentorship/dashboard/vocation/test.html' },
  { key: 'discern', label: 'Discern', short: '4', href: '/mentorship/dashboard/vocation/discern.html' },
  { key: 'design', label: 'Design', short: '5', href: '/mentorship/dashboard/vocation/design.html' },
  { key: 'present', label: 'Present', short: '6', href: '/mentorship/dashboard/vocation/present.html' },
  { key: 'review', label: 'Review', short: '7', href: '/mentorship/dashboard/vocation/review.html' },
];

window.VOCATION_STATUS_LABELS = {
  not_started: 'Not Started',
  in_progress: 'In Progress',
  ready_for_review: 'Ready for Review',
  mentor_reviewed: 'Mentor Reviewed',
  complete: 'Complete',
};

window.VOCATION_STATUS_BADGE_CLASS = {
  not_started: 'badge-muted',
  in_progress: 'badge-in-progress',
  ready_for_review: 'badge-ready',
  mentor_reviewed: 'badge-reviewed',
  complete: 'badge-complete',
};

// stageStatusBadge(status) -> HTML string for a <span class="badge ...">
window.stageStatusBadge = function stageStatusBadge(status) {
  const s = status || 'not_started';
  const cls = window.VOCATION_STATUS_BADGE_CLASS[s] || 'badge-muted';
  const label = window.VOCATION_STATUS_LABELS[s] || s;
  return `<span class="badge ${cls}">${label}</span>`;
};

// renderStageStepper(container, progressByStage, currentStageKey)
// progressByStage: { [stageKey]: { status } }
window.renderStageStepper = function renderStageStepper(container, progressByStage, currentStageKey) {
  if (!container) return;
  const stages = window.VOCATION_STAGES;
  let html = '';
  stages.forEach((stage, i) => {
    const status = (progressByStage && progressByStage[stage.key] && progressByStage[stage.key].status) || 'not_started';
    const isCurrent = stage.key === currentStageKey;
    html += `
      <a class="vocation-stage-step ${status}${isCurrent ? ' current' : ''}" href="${stage.href}" title="${stage.label} — ${window.VOCATION_STATUS_LABELS[status]}">
        <div class="vocation-stage-step-circle">${status === 'complete' || status === 'mentor_reviewed' ? '✓' : stage.short}</div>
        <div class="vocation-stage-step-label">${stage.label}</div>
      </a>`;
    if (i < stages.length - 1) {
      const doneEnough = status === 'mentor_reviewed' || status === 'complete';
      html += `<div class="vocation-stage-connector${doneEnough ? ' done' : ''}"></div>`;
    }
  });
  container.innerHTML = html;
};

// upsertStageProgress(dbClient, studentId, stage) — lazy row creation,
// called once per stage page load. Safe to call repeatedly (ON CONFLICT
// DO NOTHING via ignoreDuplicates).
window.upsertStageProgress = async function upsertStageProgress(dbClient, studentId, stage) {
  const { error } = await dbClient.schema('mentorship').from('vocation_stage_progress')
    .upsert({ student_id: studentId, stage }, { onConflict: 'student_id,stage', ignoreDuplicates: true });
  if (error) console.warn(`upsertStageProgress(${stage}) failed:`, error);
};

// markStageInProgress(dbClient, studentId, stage) — call once a mentee
// starts actually filling something in on a not_started stage.
window.markStageInProgress = async function markStageInProgress(dbClient, studentId, stage) {
  const { error } = await dbClient.schema('mentorship').from('vocation_stage_progress')
    .update({ status: 'in_progress', updated_at: new Date().toISOString() })
    .eq('student_id', studentId).eq('stage', stage).eq('status', 'not_started');
  if (error) console.warn(`markStageInProgress(${stage}) failed:`, error);
};

// markStageReadyForReview(dbClient, studentId, stage)
window.markStageReadyForReview = async function markStageReadyForReview(dbClient, studentId, stage) {
  const now = new Date().toISOString();
  const { error } = await dbClient.schema('mentorship').from('vocation_stage_progress')
    .update({ status: 'ready_for_review', marked_ready_at: now, updated_at: now })
    .eq('student_id', studentId).eq('stage', stage);
  return { error };
};

// debounceAutosave(fn, ms) — generic debounce wrapper for jsonb/text
// autosave fields (vocation_reflections, pathway_plan, etc.).
//
// These stage pages are plain multi-page navigation, not an SPA: clicking
// any sidebar/stepper link to another stage tears down this page's JS
// immediately. If a mentee types something and clicks away within the
// debounce window, the pending setTimeout is simply discarded and
// Supabase never sees the write — silently, with no error. Confirmed as
// the cause of reported "it took away what I typed" reports. Every
// debounced save registers a flush() below so it can be fired early
// (immediately, not after the full delay) the moment the tab is hidden
// or the page starts unloading — this can't guarantee the request
// completes, but it gives it a real head start instead of none.
//
// 2026-11-29 — hardened after a mentee reported losing a whole Discover
// questionnaire. Saves used to be fire-and-forget: a failed write (dropped
// connection, expired session) only reached console.warn, so the page
// looked fine while nothing was stored. Now:
//   * fn may return { error } (or throw); a failed save is retried every
//     few seconds until it succeeds or is superseded by a newer edit;
//   * saves from the same debouncer run one at a time, in order, so an
//     older payload can never land after a newer one;
//   * a small status pill shows "Saving… / All changes saved / Not
//     saved — retrying" so a failure is visible, not silent;
//   * leaving the page with anything unsaved triggers the browser's
//     "Leave site?" prompt (and flushes immediately) instead of losing it.
// Use debounceAutosaveByKey() when one save function handles several
// independent records (e.g. one row per section): a single debouncer
// only remembers its LAST call, so sharing one across records drops
// every earlier record's pending save.
window.__vocationAutosavers = window.__vocationAutosavers || [];

function vocationSaveStatusEl() {
  let el = document.getElementById('vocSaveStatus');
  if (el) return el;
  el = document.createElement('div');
  el.id = 'vocSaveStatus';
  el.setAttribute('role', 'status');
  el.setAttribute('aria-live', 'polite');
  el.style.cssText = 'position:fixed;right:16px;bottom:16px;z-index:1000;padding:8px 14px;border-radius:999px;'
    + 'font-size:12px;font-weight:700;box-shadow:0 4px 16px rgba(0,0,0,.25);transition:opacity .3s;opacity:0;pointer-events:none;'
    + 'background:var(--card-bg, #221d18);color:var(--text, #F5F1EA);border:1px solid var(--border, rgba(255,255,255,.12));';
  document.body.appendChild(el);
  return el;
}

let vocationSavedHideTimer = null;
function refreshVocationSaveStatus() {
  const savers = window.__vocationAutosavers;
  const failed = savers.some(s => s.state === 'failed');
  const busy = savers.some(s => s.state === 'pending' || s.state === 'saving');
  const el = vocationSaveStatusEl();
  clearTimeout(vocationSavedHideTimer);
  if (failed) {
    el.textContent = 'Not saved yet — check your connection. Retrying…';
    el.style.borderColor = '#f87171'; el.style.color = '#fca5a5'; el.style.opacity = '1';
  } else if (busy) {
    el.textContent = 'Saving…';
    el.style.borderColor = ''; el.style.color = ''; el.style.opacity = '1';
  } else {
    el.textContent = 'All changes saved ✓';
    el.style.borderColor = ''; el.style.color = '';
    vocationSavedHideTimer = setTimeout(() => { el.style.opacity = '0'; }, 2500);
  }
}

// True while any edit on this page is not yet confirmed saved.
window.vocationHasUnsavedChanges = function vocationHasUnsavedChanges() {
  return window.__vocationAutosavers.some(s => s.state !== 'idle');
};

window.debounceAutosave = function debounceAutosave(fn, ms = 800) {
  const s = { timer: null, pendingArgs: null, failedArgs: null, retryTimer: null, state: 'idle', chain: Promise.resolve() };

  const attempt = async (args) => {
    s.state = 'saving';
    refreshVocationSaveStatus();
    let error = null;
    try {
      const res = await fn(...args);
      error = res && res.error ? res.error : null;
    } catch (e) {
      error = e;
    }
    if (s.timer !== null) {
      // A newer edit arrived while this one was saving; its own run will
      // carry the latest state, so this result no longer matters.
      s.state = 'pending';
    } else if (error) {
      console.warn('Autosave failed, will retry:', error);
      s.state = 'failed';
      s.failedArgs = args;
      clearTimeout(s.retryTimer);
      s.retryTimer = setTimeout(() => { if (s.state === 'failed') s.runNow(); }, 4000);
    } else {
      s.state = 'idle';
      s.failedArgs = null;
    }
    refreshVocationSaveStatus();
  };

  // runNow() — fire the pending (or failed) save immediately. Returns a
  // promise that resolves once every queued save has finished.
  s.runNow = () => {
    let args = null;
    if (s.timer !== null) {
      clearTimeout(s.timer);
      s.timer = null;
      args = s.pendingArgs;
      s.pendingArgs = null;
    } else if (s.state === 'failed') {
      clearTimeout(s.retryTimer);
      args = s.failedArgs;
    }
    if (args) s.chain = s.chain.then(() => attempt(args));
    return s.chain;
  };

  window.__vocationAutosavers.push(s);
  return (...args) => {
    s.pendingArgs = args;
    clearTimeout(s.retryTimer);
    if (s.state !== 'saving') s.state = 'pending';
    clearTimeout(s.timer);
    s.timer = setTimeout(s.runNow, ms);
    refreshVocationSaveStatus();
  };
};

// debounceAutosaveByKey(fn, ms) — like debounceAutosave, but keeps a
// separate debounce per first argument. Call as saver(key, ...rest);
// fn receives (key, ...rest).
window.debounceAutosaveByKey = function debounceAutosaveByKey(fn, ms = 800) {
  const byKey = new Map();
  return (key, ...rest) => {
    if (!byKey.has(key)) byKey.set(key, window.debounceAutosave((...a) => fn(key, ...a), ms));
    byKey.get(key)(...rest);
  };
};

// flushVocationAutosaves() — save everything pending right now and wait
// for it. Resolves true if everything is saved, false if anything failed.
window.flushVocationAutosaves = async function flushVocationAutosaves() {
  await Promise.all(window.__vocationAutosavers.map(s => s.runNow()));
  return !window.vocationHasUnsavedChanges();
};

if (!window.__vocationFlushListenersAdded) {
  window.__vocationFlushListenersAdded = true;
  const flushAllPendingAutosaves = () => {
    window.__vocationAutosavers.forEach((s) => { try { s.runNow(); } catch (e) { console.warn('Autosave flush failed:', e); } });
  };
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') flushAllPendingAutosaves();
  });
  window.addEventListener('pagehide', flushAllPendingAutosaves);
  window.addEventListener('beforeunload', (e) => {
    if (!window.vocationHasUnsavedChanges()) return;
    flushAllPendingAutosaves();
    e.preventDefault();
    e.returnValue = '';
  });
}

// saveReflection(dbClient, studentId, sectionKey, payload) — upsert into
// vocation_reflections, the shared autosave table backing most Discover
// submodules, Discern's calling reflection, and Design's 10-year
// conversation.
window.saveReflection = async function saveReflection(dbClient, studentId, sectionKey, payload) {
  const { error } = await dbClient.schema('mentorship').from('vocation_reflections')
    .upsert(
      { student_id: studentId, section_key: sectionKey, payload, updated_at: new Date().toISOString() },
      { onConflict: 'student_id,section_key' },
    );
  if (error) console.warn(`saveReflection(${sectionKey}) failed:`, error);
  return { error };
};

// loadReflections(dbClient, studentId, sectionKeys) -> { [sectionKey]: payload }
window.loadReflections = async function loadReflections(dbClient, studentId, sectionKeys) {
  const { data, error } = await dbClient.schema('mentorship').from('vocation_reflections')
    .select('section_key, payload').eq('student_id', studentId).in('section_key', sectionKeys);
  if (error) { console.warn('loadReflections failed:', error); return {}; }
  return Object.fromEntries((data || []).map(r => [r.section_key, r.payload]));
};
