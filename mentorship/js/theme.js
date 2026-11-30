// Mentorship colour themes (added 2026-11-30).
//
// Replaces the old light/dark moon-sun toggle with a small theme picker, so
// each young person can make the dashboard feel like their own space.
// Everyone lands on DEFAULT_THEME until they pick something else; their
// choice is remembered on this device (localStorage "iv-palette").
//
// Load this synchronously in <head> (before any content paints) so the saved
// theme is applied with no flash of the wrong colours:
//   <script src="/mentorship/js/theme.js"></script>
//
// Each theme sets two attributes on <html>:
//   data-theme   "light" | "dark" — the existing light/dark rules in
//                mentorship.css (and any page-level [data-theme] rules) key
//                off this, so they keep working unchanged.
//   data-palette the theme key — the colour tokens for each light theme live
//                in mentorship.css's "COLOUR THEMES" block.
// The dark theme ("midnight") is the original warm-black look, unchanged.
(function () {
  var THEMES = [
    { key: 'clay',     name: 'Warm Clay',     mode: 'light', swatch: ['#FBF7F1', '#B85C1A', '#4F7A5E'] },
    { key: 'lavender', name: 'Lavender Dusk', mode: 'light', swatch: ['#F6F4FB', '#5B47C7', '#FFD447'] },
    { key: 'teal',     name: 'Sunrise Teal',  mode: 'light', swatch: ['#F3F8F6', '#0E7470', '#F4B63F'] },
    { key: 'midnight', name: 'Midnight',      mode: 'dark',  swatch: ['#161310', '#B85C1A', '#F5F1EA'] },
  ];
  // The one everyone starts on. Change this single value to change the default.
  var DEFAULT_THEME = 'clay';
  var KEY = 'iv-palette';
  var HINT_KEY = 'iv-palette-hint-seen';
  var html = document.documentElement;

  function find(key) {
    for (var i = 0; i < THEMES.length; i++) if (THEMES[i].key === key) return THEMES[i];
    return null;
  }
  function read() {
    try {
      var saved = localStorage.getItem(KEY);
      if (find(saved)) return saved;
      // Someone who deliberately switched the old toggle back to dark keeps dark.
      if (localStorage.getItem('iv-theme') === 'dark') return 'midnight';
    } catch (e) { /* storage blocked — fall through to the default */ }
    return DEFAULT_THEME;
  }
  function apply(key) {
    var t = find(key) || find(DEFAULT_THEME);
    html.setAttribute('data-theme', t.mode);
    html.setAttribute('data-palette', t.key);
    return t;
  }

  apply(read());

  window.mentorshipTheme = { themes: THEMES, current: read, set: function (key) {
    var t = apply(key);
    try { localStorage.setItem(KEY, t.key); } catch (e) {}
    try { window.dispatchEvent(new CustomEvent('mentorship-theme-change', { detail: { theme: t.key } })); } catch (e) {}
    return t;
  } };

  // ── Picker: takes over the topbar's existing #themeToggle button ──
  function buildPicker() {
    var btn = document.getElementById('themeToggle');
    if (!btn || btn.dataset.picker) return;
    btn.dataset.picker = '1';
    btn.setAttribute('aria-label', 'Choose your colour theme');
    btn.setAttribute('title', 'Choose your colours');
    btn.setAttribute('aria-haspopup', 'true');
    btn.setAttribute('aria-expanded', 'false');
    btn.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">'
      + '<path d="M12 3a9 9 0 1 0 0 18c1.1 0 1.8-.8 1.8-1.7 0-.5-.2-.9-.5-1.2-.3-.3-.5-.7-.5-1.2 0-.9.8-1.7 1.8-1.7H17a4 4 0 0 0 4-4c0-4.5-4-8.2-9-8.2z"/>'
      + '<circle cx="7.5" cy="11" r="1.2"/><circle cx="10.5" cy="7" r="1.2"/><circle cx="15" cy="7.5" r="1.2"/></svg>';

    var wrap = document.createElement('div');
    wrap.className = 'theme-picker-wrap';
    btn.parentNode.insertBefore(wrap, btn);
    wrap.appendChild(btn);

    var panel = document.createElement('div');
    panel.className = 'theme-picker';
    panel.id = 'themePicker';
    panel.setAttribute('role', 'group');
    panel.setAttribute('aria-label', 'Colour themes');
    panel.hidden = true;
    var title = document.createElement('div');
    title.className = 'theme-picker-title';
    title.textContent = 'Make it yours';
    panel.appendChild(title);
    THEMES.forEach(function (t) {
      var b = document.createElement('button');
      b.type = 'button';
      b.className = 'theme-picker-option';
      b.dataset.theme = t.key;
      var sw = document.createElement('span');
      sw.className = 'theme-picker-swatch';
      sw.setAttribute('aria-hidden', 'true');
      sw.style.background = 'linear-gradient(135deg,' + t.swatch[0] + ' 0 45%,' + t.swatch[1] + ' 45% 78%,' + t.swatch[2] + ' 78%)';
      var label = document.createElement('span');
      label.textContent = t.name;
      var tick = document.createElement('span');
      tick.className = 'theme-picker-tick';
      tick.setAttribute('aria-hidden', 'true');
      tick.textContent = '✓';
      b.appendChild(sw); b.appendChild(label); b.appendChild(tick);
      b.addEventListener('click', function () {
        window.mentorshipTheme.set(t.key);
        sync();
      });
      panel.appendChild(b);
    });
    var note = document.createElement('div');
    note.className = 'theme-picker-note';
    note.textContent = 'Saved on this device. Change it any time.';
    panel.appendChild(note);
    wrap.appendChild(panel);

    function sync() {
      var cur = read();
      panel.querySelectorAll('.theme-picker-option').forEach(function (o) {
        o.setAttribute('aria-pressed', String(o.dataset.theme === cur));
      });
    }
    function open(show) {
      panel.hidden = !show;
      btn.setAttribute('aria-expanded', String(show));
      if (show) {
        sync();
        var sel = panel.querySelector('[aria-pressed="true"]') || panel.querySelector('button');
        if (sel) sel.focus();
      }
    }
    // ── One-time "New: make it yours" hint ──
    // Shown once per device, the first time someone lands on a page with the
    // picker. Gone for good once they open the picker, pick a theme, or tap
    // "Not now".
    var hint = null;
    function hintSeen() {
      try { return !!(localStorage.getItem(HINT_KEY) || localStorage.getItem(KEY)); } catch (e) { return true; }
    }
    function dismissHint() {
      try { localStorage.setItem(HINT_KEY, '1'); } catch (e) {}
      if (hint) { hint.remove(); hint = null; }
      btn.classList.remove('theme-picker-new');
    }
    if (!hintSeen()) {
      hint = document.createElement('div');
      hint.className = 'theme-hint';
      hint.id = 'themeHint';
      hint.setAttribute('role', 'note');
      hint.innerHTML = '<strong>New: make it yours</strong>'
        + '<span>Pick the colours for your dashboard.</span>'
        + '<div class="theme-hint-actions"><button type="button" class="theme-hint-show">Show me</button>'
        + '<button type="button" class="theme-hint-later">Not now</button></div>';
      hint.querySelector('.theme-hint-show').addEventListener('click', function (e) { e.stopPropagation(); dismissHint(); open(true); });
      hint.querySelector('.theme-hint-later').addEventListener('click', function (e) { e.stopPropagation(); dismissHint(); btn.focus(); });
      hint.addEventListener('click', function (e) { e.stopPropagation(); });
      wrap.appendChild(hint);
      btn.classList.add('theme-picker-new');
    }
    window.addEventListener('mentorship-theme-change', dismissHint);

    btn.addEventListener('click', function (e) { e.stopPropagation(); dismissHint(); open(panel.hidden); });
    panel.addEventListener('click', function (e) { e.stopPropagation(); });
    document.addEventListener('click', function () { if (!panel.hidden) open(false); });
    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape' && !panel.hidden) { open(false); btn.focus(); }
    });
    sync();
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', buildPicker);
  else buildPicker();
})();
