import { useState } from 'preact/hooks';
import * as S from './store.js';
import * as C from './cloud.js';
import { Sheet } from './ui.jsx';

const ago = (t) => {
  if (!t) return '';
  const s = Math.round((Date.now() - t) / 1000);
  return s < 10 ? 'just now' : s < 60 ? `${s}s ago` : s < 3600 ? `${Math.round(s / 60)} min ago` : `${Math.round(s / 3600)} h ago`;
};

const GoogleG = () => (
  <svg viewBox="0 0 48 48" width="18" height="18" aria-hidden="true">
    <path fill="#FFC107" d="M43.6 20.5H42V20H24v8h11.3C33.7 32.7 29.2 36 24 36c-6.6 0-12-5.4-12-12s5.4-12 12-12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 12.9 4 4 12.9 4 24s8.9 20 20 20 20-8.9 20-20c0-1.3-.1-2.4-.4-3.5z" />
    <path fill="#FF3D00" d="M6.3 14.7l6.6 4.8C14.7 15.1 19 12 24 12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 16.3 4 9.7 8.3 6.3 14.7z" />
    <path fill="#4CAF50" d="M24 44c5.2 0 9.9-2 13.4-5.2l-6.2-5.2C29.2 35.1 26.7 36 24 36c-5.2 0-9.6-3.3-11.3-8l-6.5 5C9.5 39.6 16.2 44 24 44z" />
    <path fill="#1976D2" d="M43.6 20.5H42V20H24v8h11.3c-.8 2.2-2.2 4.2-4.1 5.6l6.2 5.2C37 39.2 44 34 44 24c0-1.3-.1-2.4-.4-3.5z" />
  </svg>
);

// The card at the top of You: signed out → sign-in button; signed in → sync status, name, friend code.
export function AccountCard({ state, go }) {
  const c = state.cloud || {};
  const [open, setOpen] = useState(false);
  if (!c.configured) return null;
  if (!c.user) {
    return (
      <div class="section">
        <div class="card account-card">
          <div class="grow">
            <div class="account-title">Sign in to sync &amp; add friends</div>
            <div class="small muted">Your progress on your phone and laptop, plus squad raids with friends.</div>
          </div>
          <button class="btn" onClick={() => setOpen(true)}>Sign in</button>
        </div>
        {open && <SignInSheet onClose={() => setOpen(false)} />}
      </div>
    );
  }
  const p = c.profile || {};
  const status = c.status === 'syncing' ? 'Syncing…' : c.status === 'offline' ? 'Offline: will sync when you’re back' : c.status === 'error' ? `Sync problem: ${c.error}` : `Synced ${ago(c.lastSync)}`;
  return (
    <div class="section">
      <div class="card account-card">
        <span class={`sync-dot ${c.status || ''}`} />
        <div class="grow" style="min-width:0">
          <div class="account-title">{p.name || 'You'}</div>
          <div class="small muted ellipsis">{c.user.email}</div>
          <div class={`small ${c.status === 'error' ? 'bad-text' : 'muted'}`}>{status}</div>
        </div>
        <button class="btn ghost small" onClick={() => setOpen(true)}>Account</button>
      </div>
      <button class="card friend-code-card" onClick={() => go('friends')}>
        <span class="small muted">Your friend code</span>
        <b class="friend-code">{p.friend_code || '······'}</b>
        <span class="small" style="color:var(--cy)">Friends →</span>
      </button>
      {open && <AccountSheet state={state} onClose={() => setOpen(false)} />}
    </div>
  );
}

export function SignInSheet({ onClose }) {
  const [mode, setMode] = useState('in'); // in | up | reset
  const [email, setEmail] = useState('');
  const [pw, setPw] = useState('');
  const [name, setName] = useState(S.getState().settings.name || '');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState(null);

  const run = async (fn) => {
    setBusy(true); setMsg(null);
    try { await fn(); } catch (e) { setMsg({ bad: true, text: e.message || String(e) }); }
    setBusy(false);
  };
  const submit = (e) => {
    e.preventDefault();
    if (mode === 'reset') return run(async () => { await C.resetPassword(email); setMsg({ text: 'Sent. Open the link in your email to set a new password.' }); });
    if (!email.includes('@')) return setMsg({ bad: true, text: 'Enter your email.' });
    if (pw.length < 8) return setMsg({ bad: true, text: 'Password needs at least 8 characters.' });
    if (mode === 'up') {
      return run(async () => {
        const r = await C.signUpEmail(email, pw, name || 'Player');
        if (r === 'confirm') setMsg({ text: `Almost there: we emailed a link to ${email}. Tap it, then sign in here.` });
        else onClose();
      });
    }
    return run(async () => { await C.signInEmail(email, pw); onClose(); });
  };

  return (
    <Sheet title={mode === 'up' ? 'Create account' : mode === 'reset' ? 'Reset password' : 'Sign in'} onClose={onClose}>
      {mode !== 'reset' && (
        <>
          <button class="btn google-btn" disabled={busy} onClick={() => run(async () => { await C.signInGoogle(); })}>
            <GoogleG /> Continue with Google
          </button>
          <div class="or"><span>or with email</span></div>
        </>
      )}
      <form class="auth-form" onSubmit={submit}>
        {mode === 'up' && <label class="field">Name<input class="input" value={name} onInput={(e) => setName(e.target.value)} maxLength={40} autoComplete="nickname" /></label>}
        <label class="field">Email<input class="input" type="email" value={email} onInput={(e) => setEmail(e.target.value)} autoComplete="email" inputMode="email" /></label>
        {mode !== 'reset' && <label class="field">Password<input class="input" type="password" value={pw} onInput={(e) => setPw(e.target.value)} autoComplete={mode === 'up' ? 'new-password' : 'current-password'} /></label>}
        {msg && <p class={`small ${msg.bad ? 'bad-text' : ''}`} style="margin:4px 0 0">{msg.text}</p>}
        <button class="btn" type="submit" disabled={busy} style="width:100%;margin-top:10px">
          {busy ? 'Wait…' : mode === 'up' ? 'Create account' : mode === 'reset' ? 'Send reset link' : 'Sign in'}
        </button>
      </form>
      <div class="auth-links small">
        {mode === 'in' && <><button class="link" onClick={() => setMode('up')}>New here? Create an account</button><button class="link" onClick={() => setMode('reset')}>Forgot password?</button></>}
        {mode !== 'in' && <button class="link" onClick={() => setMode('in')}>Back to sign in</button>}
      </div>
    </Sheet>
  );
}

function AccountSheet({ state, onClose }) {
  const c = state.cloud || {};
  const p = c.profile || {};
  const [name, setName] = useState(p.name || '');
  const [msg, setMsg] = useState('');
  const save = async () => {
    try { await C.updateProfile({ name: name.trim().slice(0, 40) || 'Player' }); S.setSetting('name', name.trim() || 'Sathwik'); setMsg('Saved.'); } catch (e) { setMsg(e.message); }
  };
  return (
    <Sheet title="Account" onClose={onClose}>
      <label class="field">Name friends see
        <div class="row"><input class="input grow" value={name} onInput={(e) => setName(e.target.value)} maxLength={40} /><button class="btn small" onClick={save}>Save</button></div>
      </label>
      {msg && <p class="small muted">{msg}</p>}
      <div class="row-item">
        <div class="grow"><div>Share my stats with friends</div><div class="small muted">Level, streak, this week’s boss damage and focus time. Your tasks, marks and plans are never shared.</div></div>
        <input type="checkbox" class="check-big" checked={p.share !== false} onChange={(e) => C.updateProfile({ share: e.target.checked })} />
      </div>
      <div class="row-item">
        <div class="grow"><div>Sync now</div><div class="small muted">{c.lastSync ? `Last synced ${ago(c.lastSync)}` : 'Not synced yet'}</div></div>
        <button class="btn ghost small" onClick={() => C.syncNow()}>Sync</button>
      </div>
      <p class="small muted">AI keys, your PIN and screen-time limits stay on each device and are never uploaded.</p>
      <button class="btn ghost" style="width:100%;margin-top:8px" onClick={async () => { await C.signOut(); onClose(); }}>Sign out</button>
      <p class="small muted" style="margin-top:8px">Signing out keeps this device’s data. It just stops syncing.</p>
    </Sheet>
  );
}

// First sign-in on a device that already has progress, when the account has different progress.
export function ChoiceSheet({ state }) {
  const ch = state.cloud?.choice;
  if (!ch) return null;
  const Box = ({ t, d, which, note }) => (
    <button class="card choice-box" onClick={() => C.chooseData(which)}>
      <b>{t}</b>
      <span class="small muted">Level {d.lvl ?? '–'} · {d.gp} gold · {d.tasks} tasks · {d.done} done</span>
      <span class="small" style="color:var(--cy)">{note}</span>
    </button>
  );
  return (
    <Sheet title="Which progress should we keep?" onClose={() => {}}>
      <p class="small muted" style="margin-top:0">This device and your account both have progress. Pick one; it replaces the other everywhere.</p>
      <Box t="Keep this device’s" d={ch.local} which="device" note="Upload this device to my account" />
      <Box t="Keep my account’s" d={ch.remote} which="cloud" note="Replace this device with my account" />
    </Sheet>
  );
}

// Opened from the password reset email (website).
export function NewPasswordSheet({ state }) {
  const [pw, setPw] = useState('');
  const [msg, setMsg] = useState('');
  if (!state.cloud?.recovery) return null;
  return (
    <Sheet title="Set a new password" onClose={() => S.setCloud({ recovery: false })}>
      <input class="input" type="password" value={pw} onInput={(e) => setPw(e.target.value)} placeholder="New password (8+ characters)" autoComplete="new-password" />
      {msg && <p class="small bad-text">{msg}</p>}
      <button class="btn" style="width:100%;margin-top:10px" onClick={async () => {
        if (pw.length < 8) return setMsg('At least 8 characters.');
        try { await C.setNewPassword(pw); S.toast('Password changed', 'good'); } catch (e) { setMsg(e.message); }
      }}>Save password</button>
    </Sheet>
  );
}
