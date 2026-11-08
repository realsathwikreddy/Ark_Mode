import { useEffect, useState } from 'preact/hooks';
import * as S from './store.js';
import * as E from './engine.js';
import * as C from './cloud.js';
import { Share } from '@capacitor/share';
import { isNative, haptic } from './native.js';
import { SignInSheet } from './Account.jsx';

const ago = (t) => {
  if (!t) return 'never';
  const m = Math.round((Date.now() - t) / 60000);
  return m < 2 ? 'active now' : m < 60 ? `${m} min ago` : m < 1440 ? `${Math.round(m / 60)} h ago` : `${Math.round(m / 1440)} d ago`;
};

// Everyone in the squad this week: you plus accepted friends who share their stats.
export function squad(state) {
  const c = state.cloud || {};
  const ws = C.weekStart(S.today());
  const me = { id: 'me', name: `${c.profile?.name || state.settings.name} (you)`, stats: C.statsFor(state), me: true };
  const friends = (c.friends || []).filter((f) => f.status === 'accepted').map((f) => ({ id: f.user_id, fid: f.fid, name: f.name, stats: f.stats, hidden: !f.stats }));
  const all = [me, ...friends];
  const week = (m) => (m.stats?.week?.start === ws ? m.stats.week : { dmg: 0, focus: 0, xp: 0 });
  const raidHp = all.reduce((n, m) => n + E.bossMaxHp(m.stats?.lvl || 1), 0);
  const dealt = all.reduce((n, m) => n + week(m).dmg, 0);
  return { all, friends, week, raidHp, dealt, ws };
}

const RAID_NAMES = ['The Syllabus Hydra', 'Backlog Leviathan', 'The Negative-Marking Wraith', 'Deadline Colossus', 'The Silly-Mistake Swarm', 'Revision Titan'];
const raidName = (ws) => RAID_NAMES[Math.abs([...ws].reduce((h, ch) => h * 31 + ch.charCodeAt(0), 7)) % RAID_NAMES.length];

export function SquadCard({ state, go }) {
  const c = state.cloud || {};
  const [signin, setSignin] = useState(false);
  if (!c.configured) return null;
  if (!c.user) {
    return (
      <>
        <button class="card squad-card teaser" onClick={() => setSignin(true)}>
          <div class="squad-head"><span class="squad-kicker">Squad raid</span><span class="pill">New</span></div>
          <div class="small muted">Sign in, add your friends with a code, and take down a weekly raid boss together.</div>
        </button>
        {signin && <SignInSheet onClose={() => setSignin(false)} />}
      </>
    );
  }
  const q = squad(state);
  const pct = Math.min(100, (q.dealt / q.raidHp) * 100);
  const top = [...q.all].sort((a, b) => q.week(b).dmg - q.week(a).dmg).slice(0, 3);
  const incoming = (c.friends || []).filter((f) => f.status === 'pending' && f.incoming).length;
  return (
    <button class="card squad-card" onClick={() => go('friends')}>
      <div class="squad-head">
        <span class="squad-kicker">Squad raid · {raidName(q.ws)}</span>
        {incoming > 0 ? <span class="pill hot">{incoming} request{incoming > 1 ? 's' : ''}</span> : <span class="small muted">{q.all.length} in squad</span>}
      </div>
      <div class="raid-bar"><i style={`width:${pct}%`} /><span>{Math.round(q.dealt)} / {q.raidHp}</span></div>
      <div class="squad-top">
        {top.map((m, i) => <span key={m.id} class={m.me ? 'me' : ''}><b>{i + 1}</b> {m.name.replace(' (you)', '')} <em>{Math.round(q.week(m).dmg)}</em></span>)}
      </div>
      {q.friends.length === 0 && <div class="small muted" style="margin-top:6px">Add friends to raid together →</div>}
    </button>
  );
}

export function FriendsScreen({ state }) {
  const c = state.cloud || {};
  const [code, setCode] = useState('');
  const [msg, setMsg] = useState(null);
  const [board, setBoard] = useState('dmg');
  const [signin, setSignin] = useState(false);
  useEffect(() => { C.loadFriends(); const t = setInterval(C.loadFriends, 30000); return () => clearInterval(t); }, []);

  if (!c.configured) return <div class="section"><div class="card small muted">Accounts aren’t set up in this build yet.</div></div>;
  if (!c.user) {
    return (
      <div class="section">
        <div class="card" style="text-align:center;padding:28px 18px">
          <div class="account-title" style="font-size:20px">Raid with your friends</div>
          <p class="small muted">Every week your squad fights a raid boss together. Your daily work does the damage. Sign in to get your friend code.</p>
          <button class="btn" onClick={() => setSignin(true)}>Sign in</button>
        </div>
        {signin && <SignInSheet onClose={() => setSignin(false)} />}
      </div>
    );
  }

  const q = squad(state);
  const p = c.profile || {};
  const incoming = (c.friends || []).filter((f) => f.status === 'pending' && f.incoming);
  const outgoing = (c.friends || []).filter((f) => f.status === 'pending' && !f.incoming);
  const pct = Math.min(100, (q.dealt / q.raidHp) * 100);
  const beaten = q.dealt >= q.raidHp;

  const add = async (e) => {
    e.preventDefault();
    const v = code.trim().toUpperCase();
    if (v.length !== 6) return setMsg({ bad: true, text: 'Friend codes are 6 characters.' });
    try {
      const r = await C.addFriend(v);
      const text = { sent: 'Request sent. It shows up for them right away.', accepted: 'You’re friends now.', exists: 'Already friends (or a request is waiting).', self: 'That’s your own code.', not_found: 'No one has that code. Check it again.' }[r] || r;
      setMsg({ bad: r === 'not_found' || r === 'self', text });
      if (r === 'sent' || r === 'accepted') { setCode(''); haptic('success'); }
    } catch (err) { setMsg({ bad: true, text: err.message }); }
  };
  const shareCode = async () => {
    const text = `Add me on Ark Mode, my friend code is ${p.friend_code}. Get the app: ${C.SITE}`;
    try {
      if (isNative) await Share.share({ text });
      else if (navigator.share) await navigator.share({ text });
      else { await navigator.clipboard.writeText(text); S.toast('Copied', 'good'); }
    } catch {}
  };
  const cheer = async (m, kind) => {
    try { await C.sendCheer(m.id, kind); haptic('light'); S.toast({ cheer: `Cheered ${m.name}`, nudge: `Nudged ${m.name}`, gg: `GG sent to ${m.name}` }[kind], 'good'); }
    catch (e) { S.toast(e.message, 'bad'); }
  };
  const metric = { dmg: (m) => q.week(m).dmg, focus: (m) => q.week(m).focus, streak: (m) => m.stats?.streak || 0, lvl: (m) => (m.stats?.lvl || 0) * 1000 + 0 };
  const unit = { dmg: 'dmg', focus: 'min', streak: 'days', lvl: '' };
  const ranked = [...q.all].filter((m) => !m.hidden).sort((a, b) => metric[board](b) - metric[board](a));

  return (
    <>
      <div class="section">
        <div class={`card raid ${beaten ? 'beaten' : ''}`}>
          <div class="squad-kicker">This week’s raid</div>
          <div class="raid-name">{raidName(q.ws)}</div>
          <div class="raid-bar big"><i style={`width:${pct}%`} /><span>{beaten ? 'Defeated!' : `${Math.round(q.raidHp - q.dealt)} HP left`}</span></div>
          <div class="small muted">Every bit of boss damage anyone in the squad does this week hits the raid too. Its health grows with each member. Resets Monday.</div>
        </div>
      </div>

      <div class="section">
        <div class="section-head"><h2>Leaderboard</h2><span class="small muted">this week</span></div>
        <div class="chips" style="margin-bottom:10px">
          {[['dmg', 'Boss damage'], ['focus', 'Focus'], ['streak', 'Streak'], ['lvl', 'Level']].map(([k, n]) => <button key={k} class={`chip ${board === k ? 'on' : ''}`} onClick={() => setBoard(k)}>{n}</button>)}
        </div>
        <div class="card board">
          {ranked.map((m, i) => (
            <div key={m.id} class={`board-row ${m.me ? 'me' : ''}`}>
              <span class={`rank r${i + 1}`}>{i + 1}</span>
              <span class="grow ellipsis">{m.name}</span>
              <b>{board === 'lvl' ? `Lv ${m.stats?.lvl || 1}` : `${Math.round(metric[board](m))} ${unit[board]}`}</b>
            </div>
          ))}
        </div>
      </div>

      {incoming.length > 0 && (
        <div class="section">
          <div class="section-head"><h2>Requests</h2></div>
          {incoming.map((f) => (
            <div key={f.fid} class="card row-item">
              <span class="grow"><b>{f.name}</b><span class="small muted"> wants to be friends</span></span>
              <button class="btn small" onClick={() => C.acceptFriend(f.fid)}>Accept</button>
              <button class="btn ghost small" onClick={() => C.removeFriend(f.fid)}>Decline</button>
            </div>
          ))}
        </div>
      )}

      <div class="section">
        <div class="section-head"><h2>Friends</h2><span class="small muted">{q.friends.length}</span></div>
        {q.friends.length === 0 && <div class="card small muted">No friends yet. Share your code below, or type theirs.</div>}
        {q.friends.map((m) => <FriendCard key={m.id} m={m} week={q.week(m)} onCheer={cheer} />)}
        {outgoing.map((f) => (
          <div key={f.fid} class="card row-item pending">
            <span class="grow"><b>{f.name}</b><span class="small muted"> · request sent</span></span>
            <button class="link small" onClick={() => C.removeFriend(f.fid)}>Cancel</button>
          </div>
        ))}
      </div>

      <div class="section">
        <div class="section-head"><h2>Add a friend</h2></div>
        <div class="card">
          <div class="spread" style="align-items:center">
            <div><div class="small muted">Your code</div><div class="friend-code big">{p.friend_code}</div></div>
            <button class="btn ghost small" onClick={shareCode}>Share</button>
          </div>
          <form class="row" style="margin-top:12px" onSubmit={add}>
            <input class="input grow code-input" value={code} onInput={(e) => setCode(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6))} placeholder="Their code" autoCapitalize="characters" />
            <button class="btn" type="submit">Add</button>
          </form>
          {msg && <p class={`small ${msg.bad ? 'bad-text' : ''}`} style="margin:8px 0 0">{msg.text}</p>}
        </div>
      </div>
    </>
  );
}

function FriendCard({ m, week, onCheer }) {
  const [menu, setMenu] = useState(false);
  const s = m.stats;
  if (!s) {
    return (
      <div class="card friend">
        <div class="friend-top"><span class="avatar">{m.name[0]?.toUpperCase()}</span><div class="grow"><b>{m.name}</b><div class="small muted">Keeps their stats private</div></div></div>
        <div class="friend-actions"><button class="chip" onClick={() => onCheer(m, 'cheer')}>Cheer</button></div>
      </div>
    );
  }
  const hpPct = Math.max(0, Math.min(100, (s.hp / (s.maxHp || 50)) * 100));
  return (
    <div class="card friend">
      <div class="friend-top">
        <span class="avatar">{m.name[0]?.toUpperCase()}<i class={Date.now() - (s.active || 0) < 10 * 60000 ? 'on' : ''} /></span>
        <div class="grow" style="min-width:0">
          <b class="ellipsis">{m.name}</b>
          <div class="small muted">Lv {s.lvl} {s.title} · {ago(s.active)}</div>
        </div>
        <button class="link small" aria-label="More" onClick={() => setMenu(!menu)}>⋯</button>
      </div>
      <div class="mini-hp"><i style={`width:${hpPct}%`} /></div>
      <div class="friend-stats small">
        <span><b>{s.doneToday}/{s.dueToday}</b> dailies today</span>
        <span><b>{s.streak}</b> day streak</span>
        <span><b>{Math.round(week.dmg)}</b> dmg this week</span>
        <span><b>{Math.round(week.focus)}</b> min focus</span>
      </div>
      {s.boss && s.boss.status === 'active' && <div class="small muted" style="margin-top:6px">Fighting {s.boss.name}: {s.boss.hp}/{s.boss.maxHp} HP left</div>}
      <div class="friend-actions">
        <button class="chip" onClick={() => onCheer(m, 'cheer')}>Cheer</button>
        <button class="chip" onClick={() => onCheer(m, 'nudge')}>Nudge</button>
        {s.boss?.status === 'defeated' && <button class="chip" onClick={() => onCheer(m, 'gg')}>GG</button>}
        {menu && <button class="chip danger" onClick={() => { if (confirmRemove(m)) C.removeFriend(m.fid); }}>Remove friend</button>}
      </div>
    </div>
  );
}
const confirmRemove = () => true; // the ⋯ tap is the confirmation (no browser dialogs inside the app)
