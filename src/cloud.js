// Accounts, sync and friends, on Supabase. The app stays offline-first: everything still saves on the
// device, and when you're signed in and online it syncs with your account in the background.
import { SUPABASE_URL, SUPABASE_ANON_KEY, SITE_URL } from './cloud-config.js';
import * as S from './store.js';
import * as E from './engine.js';
import { mergeDocs, same } from './merge.js';
import { isNative } from './native.js';
import { Preferences } from '@capacitor/preferences';
import { Browser } from '@capacitor/browser';

export const SITE = SITE_URL;
export const cloudConfigured = !!(SUPABASE_URL && SUPABASE_ANON_KEY);
const BASE_KEY = 'arkmode-sync-v1';
const DEVICE_KEY = 'arkmode-device';

let sb = null;
let user = null;
let base = null; // { uid, rev, doc }: the last version this device and the cloud agreed on
let device = '';
let syncing = false, again = false, pushTimer = null, statsAt = 0, lastStats = '';
let channel = null;
let pendingRemote = null;
let firstSync = null;

const set = (patch) => S.setCloud(patch);

async function client() {
  if (sb) return sb;
  const { createClient } = await import('@supabase/supabase-js');
  sb = createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
    auth: { flowType: 'pkce', persistSession: true, autoRefreshToken: true, detectSessionInUrl: !isNative },
  });
  return sb;
}

// ---------- start-up ----------
// Resolves once the first sync has had a go (or after a few seconds), so the 3 AM day change
// runs on merged data instead of running twice on two devices.
export function initCloud() {
  if (!cloudConfigured) { set({ configured: false }); return Promise.resolve(); }
  set({ configured: true, status: 'idle' });
  if (firstSync) return firstSync;
  firstSync = new Promise((resolve) => {
    const done = () => resolve();
    setTimeout(done, 5000);
    (async () => {
      try {
        device = (await Preferences.get({ key: DEVICE_KEY })).value || '';
        if (!device) { device = `${isNative ? 'phone' : 'web'}-${S.uid()}`; await Preferences.set({ key: DEVICE_KEY, value: device }); }
        const raw = (await Preferences.get({ key: BASE_KEY })).value;
        base = raw ? JSON.parse(raw) : null;
        const c = await client();
        c.auth.onAuthStateChange((event, session) => {
          if (event === 'PASSWORD_RECOVERY') set({ recovery: true });
          setTimeout(() => onSession(session?.user || null), 0);
        });
        const { data } = await c.auth.getSession();
        await onSession(data.session?.user || null);
      } catch (e) { set({ status: 'error', error: e.message }); }
      done();
    })();
  });
  S.onLocalSave(() => { if (user) { clearTimeout(pushTimer); pushTimer = setTimeout(syncNow, 2500); } });
  return firstSync;
}

async function onSession(u) {
  if ((u?.id || null) === (user?.id || null)) return;
  user = u;
  if (!u) {
    set({ user: null, profile: null, friends: [], status: 'idle', choice: null });
    if (channel) { try { await sb.removeChannel(channel); } catch {} channel = null; }
    return;
  }
  set({ user: { id: u.id, email: u.email }, status: 'syncing' });
  await loadProfile();
  await syncNow();
  listen();
  loadFriends();
  pullCheers();
}

// ---------- auth ----------
export async function signInGoogle() {
  const c = await client();
  if (isNative) {
    const { data, error } = await c.auth.signInWithOAuth({ provider: 'google', options: { redirectTo: 'arkmode://auth', skipBrowserRedirect: true } });
    if (error) throw error;
    await Browser.open({ url: data.url, presentationStyle: 'popover' });
  } else {
    const { error } = await c.auth.signInWithOAuth({ provider: 'google', options: { redirectTo: location.origin + location.pathname } });
    if (error) throw error;
  }
}
// Google sends you back to arkmode://auth?code=… on the phone.
export async function handleAuthUrl(url) {
  if (!url.startsWith('arkmode://auth')) return false;
  const q = new URL(url.replace('arkmode://auth', 'https://x/auth').replace('#', '?'));
  const code = q.searchParams.get('code');
  const err = q.searchParams.get('error_description');
  try { await Browser.close(); } catch {}
  if (err) { S.toast(err, 'bad'); return true; }
  if (code) {
    const c = await client();
    const { error } = await c.auth.exchangeCodeForSession(code);
    if (error) S.toast(`Sign-in failed: ${error.message}`, 'bad');
  }
  return true;
}
export async function signInEmail(email, password) {
  const c = await client();
  const { error } = await c.auth.signInWithPassword({ email: email.trim(), password });
  if (error) throw new Error(/invalid/i.test(error.message) ? 'Wrong email or password.' : /confirm/i.test(error.message) ? 'Confirm your email first. Check your inbox (and spam).' : error.message);
}
export async function signUpEmail(email, password, name) {
  const c = await client();
  const { data, error } = await c.auth.signUp({ email: email.trim(), password, options: { data: { name: name.trim() }, emailRedirectTo: SITE_URL } });
  if (error) throw new Error(error.message);
  return data.session ? 'in' : 'confirm';
}
export async function resetPassword(email) {
  const c = await client();
  const { error } = await c.auth.resetPasswordForEmail(email.trim(), { redirectTo: SITE_URL });
  if (error) throw new Error(error.message);
}
export async function setNewPassword(password) {
  const c = await client();
  const { error } = await c.auth.updateUser({ password });
  if (error) throw new Error(error.message);
  set({ recovery: false });
}
export async function signOut() {
  const c = await client();
  await syncNow().catch(() => {});
  await c.auth.signOut();
  base = null;
  await Preferences.remove({ key: BASE_KEY });
}

// ---------- sync ----------
async function setBase(rev, doc) {
  base = { uid: user.id, rev, doc };
  try { await Preferences.set({ key: BASE_KEY, value: JSON.stringify(base) }); } catch {}
}
const isFresh = (doc) => !doc.stats?.tasksDone && !Object.keys(doc.history || {}).length && !(doc.pts || []).some((p) => p.papers?.some((x) => x.scores && Object.values(x.scores).some((v) => v != null)));
export const summary = (doc) => ({ lvl: doc.user?.lvl, gp: Math.round(doc.user?.gp || 0), tasks: (doc.tasks || []).length, done: doc.stats?.tasksDone || 0 });

async function push(doc, baseRev) {
  const { data, error } = await sb.rpc('push_state', { p_doc: doc, p_base_rev: baseRev, p_device: device });
  if (error) throw error;
  return data;
}

export async function syncNow() {
  if (!user || !sb) return;
  if (syncing) { again = true; return; }
  if (S.getState()?.cloud?.choice) return; // waiting for you to pick which data to keep
  syncing = true;
  set({ status: 'syncing' });
  try {
    for (let attempt = 0; attempt < 4; attempt++) {
      const { data: row, error } = await sb.from('user_state').select('doc, rev').eq('user_id', user.id).maybeSingle();
      if (error) throw error;
      const local = S.exportDoc();
      const b = base?.uid === user.id ? base : null;
      if (!row) {
        const r = await push(local, 0);
        if (r == null) continue;
        await setBase(r, local); break;
      }
      if (!b) {
        if (isFresh(local)) { S.applyDoc(row.doc); await setBase(row.rev, S.exportDoc()); break; }
        if (same(local, row.doc)) { await setBase(row.rev, row.doc); break; }
        pendingRemote = row;
        set({ choice: { local: summary(local), remote: summary(row.doc) } });
        break;
      }
      const merged = row.rev === b.rev ? local : mergeDocs(b.doc, local, row.doc);
      if (!same(merged, local)) S.applyDoc(merged);
      if (same(merged, row.doc)) { await setBase(row.rev, row.doc); break; }
      const r = await push(merged, row.rev);
      if (r == null) continue; // another device saved in between: merge again
      await setBase(r, merged); break;
    }
    set({ status: 'ok', lastSync: Date.now(), error: null });
    publishStats();
  } catch (e) {
    set({ status: navigator.onLine === false ? 'offline' : 'error', error: e.message || String(e) });
  } finally {
    syncing = false;
    if (again) { again = false; setTimeout(syncNow, 500); }
  }
}

// First sign-in on a device that already has its own progress: you choose.
export async function chooseData(which) {
  const row = pendingRemote;
  if (!row) return;
  set({ choice: null });
  pendingRemote = null;
  if (which === 'cloud') { S.applyDoc(row.doc); await setBase(row.rev, S.exportDoc()); }
  else {
    const local = S.exportDoc();
    const r = await push(local, row.rev);
    if (r != null) await setBase(r, local);
  }
  syncNow();
}

function listen() {
  if (channel || !user) return;
  channel = sb.channel(`ark-${user.id}`)
    .on('postgres_changes', { event: '*', schema: 'public', table: 'user_state', filter: `user_id=eq.${user.id}` }, (p) => {
      if ((p.new?.rev || 0) > (base?.rev || 0)) syncNow();
    })
    .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'cheers', filter: `receiver=eq.${user.id}` }, () => pullCheers())
    .on('postgres_changes', { event: '*', schema: 'public', table: 'friendships' }, () => loadFriends())
    .subscribe();
}

// ---------- profile + what friends see ----------
async function loadProfile() {
  let { data } = await sb.from('profiles').select('name, friend_code, share').eq('id', user.id).maybeSingle();
  if (!data) {
    const name = S.getState().settings.name || 'Player';
    const ins = await sb.from('profiles').insert({ id: user.id, name }).select('name, friend_code, share').single();
    data = ins.data;
  }
  if (data) set({ profile: data });
}
export async function updateProfile(patch) {
  const { data, error } = await sb.from('profiles').update({ ...patch, updated_at: new Date().toISOString() }).eq('id', user.id).select('name, friend_code, share').single();
  if (error) throw new Error(error.message);
  set({ profile: data });
}

export function weekStart(day) {
  const d = E.parseKey(day);
  return E.addDays(day, -((d.getDay() + 6) % 7));
}
export function statsFor(s) {
  const t = S.today();
  const ws = weekStart(t);
  const week = { dmg: 0, focus: 0, xp: 0 };
  Object.entries(s.history || {}).forEach(([k, h]) => {
    if (k >= ws && k <= t) { week.dmg += h.bossDmg || 0; week.focus += h.focusMin || 0; week.xp += h.xp || 0; }
  });
  const dailies = s.tasks.filter((x) => x.type === 'daily');
  const due = dailies.filter((x) => E.isDue(x, t));
  const b = s.boss;
  return {
    lvl: s.user.lvl, title: E.titleFor(s.user.lvl), hp: Math.round(s.user.hp), maxHp: E.MAX_HP,
    streak: Math.max(0, ...dailies.map((x) => x.streak || 0)),
    doneToday: due.filter((x) => x.completed).length, dueToday: due.length,
    week: { start: ws, dmg: Math.round(week.dmg), focus: Math.round(week.focus), xp: Math.round(week.xp) },
    boss: b ? { n: b.n, name: b.name, hp: b.hp, maxHp: b.maxHp, status: b.status } : null,
    frame: s.store?.frame || null, theme: s.settings.theme, active: Date.now(),
  };
}
function publishStats(force = false) {
  if (!user || !sb) return;
  const st = statsFor(S.getState());
  const key = JSON.stringify({ ...st, active: 0 });
  if (!force && key === lastStats && Date.now() - statsAt < 10 * 60000) return;
  lastStats = key; statsAt = Date.now();
  sb.from('profiles').update({ stats: st, updated_at: new Date().toISOString() }).eq('id', user.id).then(() => {}, () => {});
}

// ---------- friends ----------
export async function loadFriends() {
  if (!user || !sb) return;
  const { data, error } = await sb.rpc('friends_overview');
  if (!error) set({ friends: data || [] });
}
export async function addFriend(code) {
  const { data, error } = await sb.rpc('request_friend', { code });
  if (error) throw new Error(error.message);
  loadFriends();
  return data;
}
export async function acceptFriend(fid) {
  const { error } = await sb.from('friendships').update({ status: 'accepted' }).eq('id', fid);
  if (error) throw new Error(error.message);
  loadFriends();
}
export async function removeFriend(fid) {
  const { error } = await sb.from('friendships').delete().eq('id', fid);
  if (error) throw new Error(error.message);
  loadFriends();
}
const CHEER_TEXT = { cheer: 'cheered you on', nudge: 'nudged you: get back to work', gg: 'says GG on the boss' };
export async function sendCheer(to, kind) {
  const { error } = await sb.from('cheers').insert({ receiver: to, kind });
  if (error) throw new Error(error.message);
}
async function pullCheers() {
  if (!user || !sb) return;
  const { data } = await sb.from('cheers').select('id, sender, kind').eq('receiver', user.id).eq('seen', false).order('created_at').limit(10);
  if (!data?.length) return;
  const names = Object.fromEntries((S.getState().cloud?.friends || []).map((f) => [f.user_id, f.name]));
  data.forEach((c, i) => setTimeout(() => S.toast(`${names[c.sender] || 'A friend'} ${CHEER_TEXT[c.kind]}`, 'ach'), i * 1200));
  await sb.from('cheers').update({ seen: true }).in('id', data.map((c) => c.id));
}

export function refreshAll() { if (user) { syncNow(); loadFriends(); pullCheers(); } }
