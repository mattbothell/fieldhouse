// The only page anyone sees before signing in: sign in, request an account, the
// "request sent" note, and the forced password change after a temporary password.
// Self-contained (inline styles and script), so none of the app is sent with it.

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

const LOGO = '<svg width="40" height="40" viewBox="0 0 30 30" aria-hidden="true"><rect x="1" y="1" width="28" height="28" rx="7" fill="#4CC9F0"/><path d="M9 21 L21 9" stroke="#0B0E13" stroke-width="3" stroke-linecap="round"/></svg>';

// Must match the server's rule in worker.js.
const RULE = 'At least 9 characters, including a symbol such as ! # or $';

const field = (name, label, type = 'text', extra = '', hint = '') => `
  <label class="field"><span>${label}</span><input name="${name}" type="${type}" ${extra}>${hint ? `<small>${hint}</small>` : ''}</label>`;

export function loginPage(view, user) {
  const views = {
    login: `
      <form data-view="login" data-action="/auth/login">
        <div class="head"><h1>Login to download</h1><p>The schedule is free to browse. The Fieldhouse apps are for approved members.</p></div>
        ${field('username', 'Username', 'text', 'autocomplete="username" autocapitalize="none" required autofocus')}
        ${field('password', 'Password', 'password', 'autocomplete="current-password" required')}
        <p class="error" role="alert"></p>
        <button class="primary" type="submit">Sign in</button>
        <div class="divider"><span></span>No account?<span></span></div>
        <a class="secondary" href="/request">Request an account</a>
      </form>`,
    request: `
      <form data-view="request" data-action="/auth/request">
        <div class="head"><h1>Request an account</h1><p>The administrator reviews every request. You can sign in once it's approved.</p></div>
        <div class="two">
          ${field('firstName', 'First name', 'text', 'autocomplete="given-name" required')}
          ${field('lastName', 'Last name', 'text', 'autocomplete="family-name" required')}
        </div>
        ${field('email', 'Email', 'email', 'autocomplete="email" required')}
        ${field('username', 'Username', 'text', 'autocomplete="username" autocapitalize="none" required pattern="[A-Za-z0-9_.\\-]{3,32}"', '3–32 letters, numbers, dots, dashes or underscores')}
        ${field('password', 'Password', 'password', 'autocomplete="new-password" required minlength="9" data-strong', RULE)}
        ${field('confirm', 'Confirm password', 'password', 'autocomplete="new-password" required')}
        <label class="field"><span>Why do you want access? <em>(optional)</em></span><textarea name="note" rows="2" maxlength="500"></textarea></label>
        <p class="error" role="alert"></p>
        <button class="primary" type="submit">Send request</button>
        <a class="link" href="/login">Back to sign in</a>
      </form>`,
    requested: `
      <div class="done">
        <div class="check"><svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg></div>
        <h1>Request sent</h1>
        <p>Your request is waiting for approval. Try signing in later; until it's approved, signing in will say it's still pending.</p>
        <a class="secondary" href="/login">Back to sign in</a>
      </div>`,
    change: `
      <form data-view="change" data-action="/auth/change-password">
        <div class="head"><h1>Create a new password</h1><p>You signed in with a temporary password${user ? `, ${esc(user.username)}` : ''}. Choose your own to continue.</p></div>
        ${field('newPassword', 'New password', 'password', `autocomplete="new-password" required minlength="9" data-strong autofocus`, RULE)}
        ${field('confirm', 'Confirm new password', 'password', 'autocomplete="new-password" required')}
        <p class="error" role="alert"></p>
        <button class="primary" type="submit">Save and continue</button>
        <button class="link" type="button" id="signout">Sign out</button>
      </form>`,
  };

  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<meta name="theme-color" content="#0B0E13">
<meta name="robots" content="noindex, nofollow">
<title>Fieldhouse · Login to download</title>
<link rel="preconnect" href="https://fonts.googleapis.com">
<link href="https://fonts.googleapis.com/css2?family=Barlow+Condensed:wght@700&family=Inter:wght@400;600;700&display=swap" rel="stylesheet">
<link rel="icon" href="data:image/svg+xml,${encodeURIComponent(LOGO)}">
<style>
:root { color-scheme: dark; }
* { box-sizing: border-box; }
body { margin: 0; min-height: 100vh; background: #0B0E13; color: #F2F4F7; font: 15px/1.45 Inter, system-ui, -apple-system, sans-serif; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 28px; padding: 40px 16px; }
.brand { display: flex; align-items: center; gap: 12px; font: 700 38px/1 'Barlow Condensed', 'Arial Narrow', sans-serif; letter-spacing: 0.5px; }
main { width: 100%; max-width: 420px; background: #151A22; border: 1px solid #232A35; border-radius: 18px; padding: 28px; }
form, .done { display: flex; flex-direction: column; gap: 16px; }
h1 { margin: 0; font: 700 30px/1.1 'Barlow Condensed', 'Arial Narrow', sans-serif; }
.head p, .done p { margin: 4px 0 0; color: #9AA4B2; font-size: 14px; }
.done p { color: #C9D1DB; }
.field { display: flex; flex-direction: column; gap: 6px; min-width: 0; }
.field > span { font-size: 13px; font-weight: 600; color: #C9D1DB; }
.field em { font-style: normal; font-weight: 400; color: #9AA4B2; }
.field small { font-size: 12px; color: #9AA4B2; }
input, textarea { width: 100%; height: 46px; padding: 0 14px; border-radius: 10px; border: 1px solid #333C49; background: #0B0E13; color: #F2F4F7; font: inherit; font-size: 16px; }
textarea { height: auto; padding: 10px 14px; resize: vertical; }
input:focus, textarea:focus, button:focus-visible, a:focus-visible { outline: 2px solid #4CC9F0; outline-offset: 2px; }
.two { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 12px; }
.primary, .secondary { height: 48px; border-radius: 10px; font: inherit; font-weight: 700; cursor: pointer; display: flex; align-items: center; justify-content: center; text-decoration: none; }
.primary { border: 0; background: #4CC9F0; color: #0B0E13; }
.primary:disabled { opacity: 0.6; cursor: default; }
.secondary { border: 1px solid #333C49; background: transparent; color: #F2F4F7; font-weight: 600; }
.link { align-self: center; min-height: 44px; display: flex; align-items: center; border: 0; background: none; color: #4CC9F0; font: inherit; cursor: pointer; text-decoration: none; }
.divider { display: flex; align-items: center; gap: 12px; color: #6B7480; font-size: 13px; }
.divider span { flex: 1; height: 1px; background: #232A35; }
.error { margin: 0; color: #FF8A8C; font-size: 14px; }
.error:empty { display: none; }
.check { width: 52px; height: 52px; border-radius: 50%; background: rgba(76, 201, 240, 0.15); color: #4CC9F0; display: flex; align-items: center; justify-content: center; }
footer { color: #6B7480; font-size: 12px; }
@media (max-width: 420px) { main { padding: 22px 18px; } .brand { font-size: 32px; } .two { grid-template-columns: 1fr; } }
</style>
</head>
<body>
<div class="brand">${LOGO}<span>FIELDHOUSE</span></div>
<main>${views[view] ?? views.login}</main>
<footer><a href="/" style="color:#9AA4B2">← Back to the schedule</a></footer>
<script>
document.querySelectorAll('form[data-action]').forEach((form) => {
  const error = form.querySelector('.error');
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    error.textContent = '';
    const data = Object.fromEntries(new FormData(form));
    const pass = data.password ?? data.newPassword;
    if (form.querySelector('[data-strong]') && !/[^A-Za-z0-9]/.test(pass)) { error.textContent = 'Your password needs at least one symbol, such as ! # or $.'; return; }
    if ('confirm' in data && data.confirm !== pass) { error.textContent = "The passwords don't match."; return; }
    const button = form.querySelector('button[type=submit]');
    button.disabled = true;
    try {
      const res = await fetch(form.dataset.action, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(data) });
      const out = await res.json().catch(() => ({}));
      if (!res.ok) { error.textContent = out.error || 'Something went wrong. Try again.'; return; }
      const view = form.dataset.view;
      if (view === 'request') {
        document.querySelector('main').innerHTML = ${JSON.stringify(views.requested)};
      } else if (view === 'login' && out.mustChangePassword) {
        location.replace('/login');
      } else {
        location.replace('/#/download');
      }
    } catch {
      error.textContent = "Couldn't reach Fieldhouse. Check your connection and try again.";
    } finally {
      button.disabled = false;
    }
  });
});
document.getElementById('signout')?.addEventListener('click', async () => {
  await fetch('/auth/logout', { method: 'POST' });
  location.replace('/login');
});
</script>
</body>
</html>`;
}
