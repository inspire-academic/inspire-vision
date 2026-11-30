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
// Saves every pending edit first (2026-11-29): a stage must never be sent
// to the mentor while its last answers are still in flight or failing.
window.markStageReadyForReview = async function markStageReadyForReview(dbClient, studentId, stage) {
  if (window.flushVocationAutosaves && !(await window.flushVocationAutosaves())) {
    window.vocationToast?.('Some of your answers haven’t saved yet, so this stage wasn’t sent to your mentor. Check your connection and try again. Nothing has been lost.');
    return { error: { message: 'Unsaved changes — not marked ready' } };
  }
  const now = new Date().toISOString();
  const { error } = await dbClient.schema('mentorship').from('vocation_stage_progress')
    .update({ status: 'ready_for_review', marked_ready_at: now, updated_at: now })
    .eq('student_id', studentId).eq('stage', stage);
  // Best-effort email to the assigned mentor (2026-11-30) — before this
  // nothing told them a stage was waiting. Never blocks or fails the
  // mark-ready itself; the function re-checks everything server-side.
  if (!error) {
    try {
      const { data: { session } } = await dbClient.auth.getSession();
      if (session?.access_token) {
        fetch('/.netlify/functions/notify-stage-ready', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${session.access_token}` },
          body: JSON.stringify({ stage }),
          keepalive: true,
        }).catch(e => console.warn('Stage-ready email notify failed (non-fatal):', e));
      }
    } catch (e) { console.warn('Stage-ready email notify failed (non-fatal):', e); }
  }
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
const VOCATION_CONFLICT = 'VOCATION_CONFLICT';

function vocationSaveStatusEl() {
  let el = document.getElementById('vocSaveStatus');
  if (el) return el;
  el = document.createElement('div');
  el.id = 'vocSaveStatus';
  el.setAttribute('role', 'status');
  el.setAttribute('aria-live', 'polite');
  // Solid colours (not the theme's translucent --card-bg) so page text
  // never shows through it, and capped width so it wraps on phones.
  el.style.cssText = 'position:fixed;right:12px;bottom:12px;z-index:1000;max-width:calc(100vw - 24px);padding:8px 14px;border-radius:16px;'
    + 'font-size:12px;font-weight:700;line-height:1.4;box-shadow:0 6px 24px rgba(0,0,0,.4);transition:opacity .3s;opacity:0;pointer-events:none;'
    + 'background:#2a2119;color:#F5F1EA;border:1px solid rgba(255,255,255,.16);';
  document.body.appendChild(el);
  return el;
}

// An expired/invalid session can't be fixed by retrying, so it gets its
// own message telling the mentee to sign in again in another tab (which
// refreshes the shared session) while keeping this page and its unsaved
// answers open; the retry loop then succeeds on its own.
function vocationIsAuthError(err) {
  if (!err) return false;
  const text = `${err.code || ''} ${err.message || ''} ${err.status || ''}`;
  return /PGRST30[13]|JWT|jwt|401|not authenticated|Auth session missing/i.test(text);
}

let vocationSavedHideTimer = null;
function refreshVocationSaveStatus() {
  const savers = window.__vocationAutosavers;
  const failed = savers.some(s => s.state === 'failed');
  const busy = savers.some(s => s.state === 'pending' || s.state === 'saving');
  const conflict = savers.some(s => s.state === 'conflict');
  const el = vocationSaveStatusEl();
  clearTimeout(vocationSavedHideTimer);
  el.style.pointerEvents = 'none';
  if (conflict) {
    el.textContent = 'Not saved — changed in another tab. See the message at the top.';
    el.style.borderColor = '#fbbf24'; el.style.color = '#fcd34d'; el.style.opacity = '1';
  } else if (failed &&savers.some(s => s.state === 'failed' && vocationIsAuthError(s.lastError))) {
    el.innerHTML = 'Not saved — your sign-in has expired. <a href="/mentorship/login.html" target="_blank" rel="noopener" style="color:inherit;text-decoration:underline;pointer-events:auto">Sign in again in a new tab</a>, then come back here. Keep this page open.';
    el.style.borderColor = '#f87171'; el.style.color = '#fca5a5'; el.style.opacity = '1'; el.style.pointerEvents = 'auto';
  } else if (failed) {
    el.textContent = 'Not saved yet — check your connection. Retrying…';
    el.style.borderColor = '#f87171'; el.style.color = '#fca5a5'; el.style.opacity = '1';
  } else if (busy) {
    el.textContent = 'Saving…';
    el.style.borderColor = 'rgba(255,255,255,.16)'; el.style.color = '#F5F1EA'; el.style.opacity = '1';
  } else {
    el.textContent = 'All changes saved ✓';
    el.style.borderColor = 'rgba(255,255,255,.16)'; el.style.color = '#F5F1EA';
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
    } else if (error && error.code === VOCATION_CONFLICT) {
      // Changed in another tab/device since this page loaded it. Retrying
      // would overwrite that, so stop and let the mentee choose (banner).
      s.lastError = error;
      s.state = 'conflict';
      s.failedArgs = args;
      clearTimeout(s.retryTimer);
    } else if (error) {
      console.warn('Autosave failed, will retry:', error);
      s.lastError = error;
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
    } else if (s.state === 'failed' || (s.state === 'conflict' && s.forceNext)) {
      clearTimeout(s.retryTimer);
      s.forceNext = false;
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
    if (window.__vocationReloadingForLatest) return; // mentee chose "Load the latest version"
    if (!window.vocationHasUnsavedChanges()) return;
    flushAllPendingAutosaves();
    e.preventDefault();
    e.returnValue = '';
  });
}

// vocationToast(text) — a visible, dismissing message for one-off actions
// (+Add buttons, toggles, reactions) whose failure used to go only to
// console.warn, leaving the mentee thinking it had worked.
window.vocationToast = function vocationToast(text) {
  let el = document.getElementById('vocToast');
  if (!el) {
    el = document.createElement('div');
    el.id = 'vocToast';
    el.setAttribute('role', 'alert');
    el.style.cssText = 'position:fixed;left:50%;bottom:64px;transform:translateX(-50%);z-index:1001;max-width:min(560px,calc(100vw - 32px));'
      + 'padding:12px 16px;border-radius:12px;font-size:13px;font-weight:600;line-height:1.5;box-shadow:0 6px 24px rgba(0,0,0,.3);'
      + 'background:#2a2119;color:#fca5a5;border:1px solid #f87171;transition:opacity .3s;';
    document.body.appendChild(el);
  }
  el.textContent = text;
  el.style.opacity = '1';
  clearTimeout(el._hide);
  el._hide = setTimeout(() => { el.style.opacity = '0'; }, 9000);
};

// vocationActionFailed(error) — standard handling for a failed one-off
// write. What the mentee typed is never cleared on failure (every caller
// returns before resetting its inputs), so the message can promise that.
window.vocationActionFailed = function vocationActionFailed(error) {
  console.warn('Vocation action failed:', error);
  window.vocationToast(vocationIsAuthError(error)
    ? 'That didn’t save — your sign-in has expired. Sign in again in a new tab, then try again here. What you typed is still on this page.'
    : 'That didn’t save — check your connection and try again. What you typed is still on this page.');
};

// vocationLoadFailed(results) — call right after a page's initial
// Promise.all of Supabase queries. If ANY failed, pause the page instead
// of rendering empty forms: on pages that upsert whole records (Design's
// pathway plan, Discern's statement, Present's prep), a single edit on top
// of an empty, failed load would overwrite the mentee's real saved work.
// Returns true if the page should stop initialising.
window.vocationLoadFailed = function vocationLoadFailed(results) {
  const failed = (results || []).find(r => r && r.error);
  if (!failed) return false;
  console.warn('Vocation page load failed:', failed.error);
  window.vocationPauseForLoadFailure();
  return true;
};

window.vocationPauseForLoadFailure = function vocationPauseForLoadFailure() {
  const content = document.querySelector('main.main .content') || document.body;
  content.querySelectorAll('input, textarea, select, button').forEach(el => { el.disabled = true; });
  if (document.getElementById('vocLoadFailure')) return;
  const banner = document.createElement('div');
  banner.id = 'vocLoadFailure';
  banner.setAttribute('role', 'alert');
  banner.style.cssText = 'margin:0 0 20px;padding:16px 18px;border-radius:14px;border:1px solid #f87171;background:rgba(248,113,113,.08);'
    + 'color:var(--text, #F5F1EA);font-size:14px;line-height:1.6;';
  banner.innerHTML = '<strong style="color:#fca5a5">We couldn’t load your saved work just now.</strong> '
    + 'Editing is paused so nothing you’ve already saved gets overwritten. Check your connection and '
    + '<a href="" onclick="location.reload(); return false;" style="color:inherit; text-decoration:underline">reload the page</a>.';
  content.prepend(banner);
};

// ── Two-tab / two-device overwrite protection (2026-11-30) ─────────
// Most autosaves write a WHOLE record (a Discover section's payload, the
// pathway plan, the presentation prep). With the same page open in two
// tabs — or on a phone and a laptop — the tab holding older data would
// silently overwrite newer answers the moment the mentee touched anything
// there. Now every such save is conditional on the record being unchanged
// since this page loaded it (its updated_at acts as a version):
//   * the page calls vocationTrackVersion() with what it loaded;
//   * vocationGuardedSave() only updates the row if updated_at still
//     matches (or only inserts if it still doesn't exist);
//   * if it changed, nothing is written: the save is held, and a banner
//     lets the mentee load the latest version or keep this tab's version.
// Records the page never tracked (e.g. typed into before the load
// finished) fall back to the old plain upsert.
const vocationVersions = window.__vocationVersions = window.__vocationVersions || new Map();
const VOCATION_FORCE = 'force';
const vocationConflictIds = new Set();
const vocationTabId = Math.random().toString(36).slice(2);
const vocationChannel = ('BroadcastChannel' in window) ? new BroadcastChannel('inspire-vocation-saves') : null;

// vocationTrackVersion(table, key, updatedAt) — record the version this
// page loaded. Pass null/undefined when the record doesn't exist yet.
window.vocationTrackVersion = function vocationTrackVersion(table, key, updatedAt) {
  vocationVersions.set(`${table}|${key}`, updatedAt || null);
};

function vocationIsDuplicateError(err) {
  return !!err && (err.code === '23505' || /duplicate key/i.test(err.message || ''));
}

function vocationConflict(id) {
  vocationConflictIds.add(id);
  window.vocationShowConflict('conflict');
  return { error: { code: VOCATION_CONFLICT, message: 'Changed in another tab or on another device — not saved' } };
}

// vocationGuardedSave(dbClient, table, key, match, values, onConflict)
//   key        — this record's id within the table for version tracking
//   match      — the columns identifying the row, e.g. { student_id }
//   values     — the columns to write (updated_at is added here)
//   onConflict — the upsert conflict target, used for untracked records
window.vocationGuardedSave = async function vocationGuardedSave(dbClient, table, key, match, values, onConflict) {
  const id = `${table}|${key}`;
  const now = new Date().toISOString();
  const row = { ...match, ...values, updated_at: now };
  const from = () => dbClient.schema('mentorship').from(table);
  const known = vocationVersions.get(id);
  let res;
  if (!vocationVersions.has(id) || known === VOCATION_FORCE) {
    res = await from().upsert(row, { onConflict }).select('updated_at');
  } else if (known === null) {
    res = await from().insert(row).select('updated_at');
    if (vocationIsDuplicateError(res.error)) return vocationConflict(id);
  } else {
    let q = from().update({ ...values, updated_at: now });
    Object.entries(match).forEach(([col, val]) => { q = q.eq(col, val); });
    res = await q.eq('updated_at', known).select('updated_at');
    if (!res.error && !(res.data && res.data.length)) return vocationConflict(id);
  }
  if (res.error) return { error: res.error };
  const saved = (res.data && res.data[0] && res.data[0].updated_at) || now;
  vocationVersions.set(id, saved);
  vocationConflictIds.delete(id);
  if (vocationChannel) vocationChannel.postMessage({ id, version: saved, from: vocationTabId });
  return { error: null };
};

// Another tab on this device just saved a record this page also holds:
// warn straight away, before the mentee types over stale data here.
if (vocationChannel) {
  vocationChannel.onmessage = (e) => {
    const { id, version, from } = e.data || {};
    if (from === vocationTabId || !vocationVersions.has(id)) return;
    const known = vocationVersions.get(id);
    if (known === VOCATION_FORCE || known === version) return;
    window.vocationShowConflict('stale');
  };
}

// vocationShowConflict(mode) — 'stale': another tab changed it (nothing
// lost yet); 'conflict': a save here was held back to avoid overwriting.
window.vocationShowConflict = function vocationShowConflict(mode) {
  let banner = document.getElementById('vocConflict');
  if (banner && banner.dataset.mode === 'conflict' && mode === 'stale') return;
  if (!banner) {
    banner = document.createElement('div');
    banner.id = 'vocConflict';
    banner.setAttribute('role', 'alert');
    // Fixed + solid (not inside .content): stage pages lay .content out as
    // a grid, and theme card colours are translucent — either made the
    // message hard to read. Same look in light and dark themes.
    banner.style.cssText = 'position:fixed;top:76px;left:50%;transform:translateX(-50%);width:min(640px, calc(100vw - 24px));z-index:1002;'
      + 'padding:16px 18px;border-radius:14px;border:1px solid #fbbf24;background:#2a2119;box-shadow:0 10px 40px rgba(0,0,0,.45);'
      + 'color:#F5F1EA;font-size:14px;line-height:1.6;';
    document.body.appendChild(banner);
  }
  banner.dataset.mode = mode;
  const btn = 'display:inline-block;margin:10px 10px 0 0;padding:8px 14px;border-radius:999px;font:inherit;font-size:13px;font-weight:700;cursor:pointer;';
  banner.innerHTML = (mode === 'conflict'
    ? '<strong style="color:#fcd34d">Your answers were changed in another tab or on another device.</strong> '
      + 'So nothing gets overwritten, your latest change in this tab hasn’t been saved yet. Choose which version to keep:'
    : '<strong style="color:#fcd34d">This page is open in another tab, and you’ve saved changes there.</strong> '
      + 'Load the latest version before carrying on here, so this tab doesn’t work from older answers.')
    + '<div><button type="button" id="vocConflictReload" style="' + btn + 'background:#fbbf24;color:#1a1410;border:0">Load the latest version</button>'
    + (mode === 'conflict' ? '<button type="button" id="vocConflictKeep" style="' + btn + 'background:transparent;color:inherit;border:1px solid var(--border-md, rgba(255,255,255,.2))">Keep what’s in this tab</button>' : '')
    + '</div>';
  banner.querySelector('#vocConflictReload').addEventListener('click', () => {
    window.__vocationReloadingForLatest = true;
    location.reload();
  });
  const keep = banner.querySelector('#vocConflictKeep');
  if (keep) keep.addEventListener('click', () => {
    vocationConflictIds.forEach(id => vocationVersions.set(id, VOCATION_FORCE));
    vocationConflictIds.clear();
    banner.remove();
    window.__vocationAutosavers.forEach((s) => { if (s.state === 'conflict') { s.forceNext = true; s.runNow(); } });
  });
};

// saveReflection(dbClient, studentId, sectionKey, payload) — save into
// vocation_reflections, the shared autosave table backing most Discover
// submodules, Discern's calling reflection, and Design's 10-year
// conversation. Guarded against two-tab overwrites (see above).
window.saveReflection = async function saveReflection(dbClient, studentId, sectionKey, payload) {
  const { error } = await window.vocationGuardedSave(dbClient, 'vocation_reflections', sectionKey,
    { student_id: studentId, section_key: sectionKey }, { payload }, 'student_id,section_key');
  if (error) console.warn(`saveReflection(${sectionKey}) failed:`, error);
  return { error };
};

// vocationTrackReflections(rows, sectionKeys) — record loaded versions for
// vocation_reflections rows (selected with updated_at); keys with no row
// are tracked as "doesn't exist yet".
window.vocationTrackReflections = function vocationTrackReflections(rows, sectionKeys) {
  const byKey = Object.fromEntries((rows || []).map(r => [r.section_key, r.updated_at]));
  new Set([...(sectionKeys || []), ...Object.keys(byKey)])
    .forEach(k => window.vocationTrackVersion('vocation_reflections', k, byKey[k]));
};

// loadReflections(dbClient, studentId, sectionKeys) -> { [sectionKey]: payload }
window.loadReflections = async function loadReflections(dbClient, studentId, sectionKeys) {
  const { data, error } = await dbClient.schema('mentorship').from('vocation_reflections')
    .select('section_key, payload').eq('student_id', studentId).in('section_key', sectionKeys);
  if (error) { console.warn('loadReflections failed:', error); return {}; }
  return Object.fromEntries((data || []).map(r => [r.section_key, r.payload]));
};
