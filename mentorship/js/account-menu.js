// Account menu extras (added 2026-12-06). Eric asked for the top-right
// account menu to show the email the person signed in with, and to let
// them change the name shown on their account.
//
// Every dashboard / mentor-portal page has its own copy of the same
// dropdown markup (#profileDropdown, title #profileDropdownName). Rather
// than edit ~30 copies, this one script finds that dropdown and adds:
//   - the sign-in email, under the name (read-only, from the session)
//   - an "Edit my name" item that opens a small form inside the dropdown
//
// Saving writes user_metadata.full_name (what every page greets people
// with), then asks /.netlify/functions/update-display-name to copy the new
// name onto the places that store a copy of it (pairings, mentor
// application, sessions, messages). That second step is best-effort: if
// it fails, the account name is still changed.
//
// Needs /assets/supabase.js (getDB) loaded first. Safe on pages with no
// account dropdown: it does nothing.
(function () {
  const dropdown = document.getElementById('profileDropdown');
  if (!dropdown || typeof window.getDB !== 'function') return;
  const titleEl = document.getElementById('profileDropdownName');

  const el = (tag, cls, text) => { const n = document.createElement(tag); if (cls) n.className = cls; if (text != null) n.textContent = text; return n; };
  const firstWord = s => (s || '').trim().split(/\s+/)[0] || '';

  const style = el('style');
  style.textContent = `
    .acct-email { font-size: 12px; color: var(--text-muted); padding: 0 10px 8px; overflow-wrap: anywhere; }
    .acct-form { display: none; padding: 4px 10px 10px; }
    .acct-form.open { display: block; }
    .acct-form label { display: block; font-size: 11px; font-weight: 700; color: var(--text-soft); margin-bottom: 4px; }
    .acct-form input { width: 100%; box-sizing: border-box; padding: 8px 10px; border-radius: 8px; border: 1px solid var(--border-md); background: var(--card-bg2); color: var(--text); font: inherit; font-size: 13px; }
    .acct-form-row { display: flex; gap: 6px; margin-top: 8px; }
    .acct-form-row button { flex: 1; padding: 7px 10px; border-radius: 8px; font-size: 12px; font-weight: 700; cursor: pointer; border: 1px solid var(--border-md); background: transparent; color: var(--text); }
    .acct-form-row button.primary { background: var(--gold); border-color: var(--gold); color: var(--on-gold, #fff); }
    .acct-form-row button:disabled { opacity: .6; cursor: default; }
    .acct-status { font-size: 12px; margin-top: 6px; min-height: 1em; color: var(--text-muted); }
    .acct-status.err { color: #e5484d; }
  `;
  document.head.appendChild(style);

  const emailEl = el('div', 'acct-email');
  emailEl.id = 'profileDropdownEmail';
  emailEl.hidden = true;

  const editBtn = el('button', 'topbar-dropdown-item', 'Edit my name');
  editBtn.type = 'button';
  editBtn.id = 'editNameBtn';

  const form = el('form', 'acct-form');
  form.id = 'editNameForm';
  form.noValidate = true;
  const label = el('label', null, 'Your name');
  label.htmlFor = 'editNameInput';
  const input = el('input');
  input.id = 'editNameInput';
  input.type = 'text';
  input.maxLength = 80;
  input.autocomplete = 'name';
  const row = el('div', 'acct-form-row');
  const cancelBtn = el('button', null, 'Cancel'); cancelBtn.type = 'button';
  const saveBtn = el('button', 'primary', 'Save'); saveBtn.type = 'submit';
  row.append(cancelBtn, saveBtn);
  const status = el('div', 'acct-status');
  status.setAttribute('role', 'status');
  form.append(label, input, row, status);

  // Email goes straight under the name; the edit item and form go first
  // in the list of actions (above Change password).
  if (titleEl) titleEl.after(emailEl); else dropdown.prepend(emailEl);
  emailEl.after(editBtn, form);

  // The page closes the dropdown on any document click; keep it open
  // while someone is using the form or the edit button.
  [editBtn, form].forEach(n => n.addEventListener('click', e => e.stopPropagation()));

  let currentName = '';

  function showName(fullName) {
    const first = firstWord(fullName);
    if (!first) return;
    if (titleEl) titleEl.textContent = first;
    const avatar = document.getElementById('topbarAvatar');
    if (avatar && !avatar.style.backgroundImage) avatar.textContent = first[0].toUpperCase();
    // Pages that greet by name in the topbar ("Welcome back, Amara 👋").
    const greet = document.getElementById('topbarGreeting');
    if (greet && /^Welcome back, /.test(greet.textContent)) greet.textContent = `Welcome back, ${first} 👋`;
  }

  function closeForm() {
    form.classList.remove('open');
    editBtn.hidden = false;
    status.textContent = ''; status.className = 'acct-status';
  }

  editBtn.addEventListener('click', () => {
    input.value = currentName;
    editBtn.hidden = true;
    form.classList.add('open');
    input.focus();
    input.select();
  });
  cancelBtn.addEventListener('click', closeForm);

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const name = input.value.replace(/\s+/g, ' ').trim();
    if (name.length < 2) { status.className = 'acct-status err'; status.textContent = 'Please enter your name.'; return; }
    if (name === currentName) { closeForm(); return; }
    saveBtn.disabled = true; cancelBtn.disabled = true;
    status.className = 'acct-status'; status.textContent = 'Saving…';
    try {
      const db = await getDB();
      const { data, error } = await db.auth.updateUser({ data: { full_name: name } });
      if (error) throw error;
      currentName = data?.user?.user_metadata?.full_name || name;
      showName(currentName);
      // Copy the new name onto pairings etc. Best-effort.
      try {
        const { data: { session } } = await db.auth.getSession();
        if (session?.access_token) {
          await fetch('/.netlify/functions/update-display-name', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${session.access_token}` },
            body: '{}',
          });
        }
      } catch (syncErr) { console.warn('Name sync failed (account name is still saved):', syncErr); }
      status.textContent = 'Saved.';
      setTimeout(closeForm, 1200);
    } catch (err) {
      console.warn('Name update failed:', err);
      status.className = 'acct-status err';
      status.textContent = 'Could not save your name. Please try again.';
    } finally {
      saveBtn.disabled = false; cancelBtn.disabled = false;
    }
  });

  (async () => {
    try {
      const db = await getDB();
      const { data: { user } } = await db.auth.getUser();
      if (!user) return;
      currentName = (user.user_metadata?.full_name || '').trim();
      if (user.email) { emailEl.textContent = user.email; emailEl.hidden = false; }
    } catch (e) { console.warn('Account menu: could not load the signed-in user:', e); }
  })();
})();
