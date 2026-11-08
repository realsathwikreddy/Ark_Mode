// Three-way merge of two Ark Mode saves that both changed since they were last in sync.
// base = the last version both devices agreed on; local = this device; remote = the cloud.
// Rules: whatever only one side changed wins; lists merge task by task (by id); counters such as gold,
// XP, health and boss damage add up both sides' gains; a true clash on the same field keeps this device's.
import { toNextLevel, MAX_HP } from './engine.js';

const stable = (v) => JSON.stringify(v, (k, x) => (x && typeof x === 'object' && !Array.isArray(x) ? Object.keys(x).sort().reduce((o, key) => ((o[key] = x[key]), o), {}) : x));
export const same = (a, b) => a === b || stable(a) === stable(b);
const isObj = (v) => v && typeof v === 'object' && !Array.isArray(v);
const byId = (arr) => Array.isArray(arr) && arr.length > 0 && arr.every((x) => isObj(x) && x.id != null);

// Fields where both devices' changes should add up rather than one replacing the other.
const COUNTER = [/^stats\.\w+$/, /^history\.[^.]+\.(xp|gp|spent|focusMin|bossDmg)$/, /^boss\.(hp|dealt|hitsOnYou)$/, /^user\.(gp|deaths)$/, /^tasks\.[^.]+\.(countUp|countDown)$/];

const totalXp = (u) => { let t = u.exp || 0; for (let l = 1; l < (u.lvl || 1); l++) t += toNextLevel(l); return t; };
function fromTotal(total) {
  let lvl = 1, left = Math.max(0, total);
  while (left >= toNextLevel(lvl)) { left -= toNextLevel(lvl); lvl++; }
  return { lvl, exp: Math.round(left * 10) / 10 };
}

function mergeUser(b = {}, l = {}, r = {}) {
  const out = merge3(b, l, r, 'user', true);
  // Deaths reset level and gold, so if either side died, trust that side's whole state.
  if ((l.deaths || 0) > (b.deaths || 0) && (r.deaths || 0) === (b.deaths || 0)) return l;
  if ((r.deaths || 0) > (b.deaths || 0) && (l.deaths || 0) === (b.deaths || 0)) return r;
  const xp = totalXp(r) + (totalXp(l) - totalXp(b));
  const { lvl, exp } = fromTotal(xp);
  const hp = Math.max(0, Math.min(MAX_HP, (r.hp ?? MAX_HP) + ((l.hp ?? MAX_HP) - (b.hp ?? MAX_HP))));
  return { ...out, lvl, exp, hp: Math.round(hp * 10) / 10, gp: Math.max(0, Math.round((out.gp || 0) * 100) / 100) };
}

function mergeBoss(b, l, r) {
  if (!l || !r) return l || r || null;
  if (l.n !== r.n) return l.n > r.n ? l : r; // a new week's boss replaces last week's
  const out = merge3(b && b.n === l.n ? b : l, l, r, 'boss', true);
  out.hp = Math.max(0, Math.min(out.maxHp || l.maxHp, out.hp));
  if (l.status !== 'active' || r.status !== 'active') out.status = l.status !== 'active' ? l.status : r.status;
  if (out.hp <= 0 && out.status === 'active') out.status = 'defeated';
  return out;
}

function mergeList(b, l, r, path) {
  const bm = new Map((b || []).map((x) => [x.id, x]));
  const lm = new Map(l.map((x) => [x.id, x]));
  const rm = new Map(r.map((x) => [x.id, x]));
  const order = [...r.map((x) => x.id), ...l.filter((x) => !rm.has(x.id)).map((x) => x.id)];
  const out = [];
  for (const id of order) {
    const bi = bm.get(id), li = lm.get(id), ri = rm.get(id);
    if (li === undefined && ri === undefined) continue;
    if (li === undefined) { if (bi !== undefined && same(ri, bi)) continue; out.push(ri); continue; } // deleted here
    if (ri === undefined) { if (bi !== undefined && same(li, bi)) continue; out.push(li); continue; } // deleted there
    out.push(merge3(bi, li, ri, `${path}.${id}`));
  }
  return out;
}

export function merge3(b, l, r, path = '', inner = false) {
  if (!inner) {
    // Counters: if both devices gained the same amount, that's two gains, not one. So dig in.
    const counterZone = path === '' || /^(stats|history|user|boss)(\.|$)/.test(path);
    if (same(l, r) && !(counterZone && !same(l, b) && b !== undefined)) return l;
    if (same(l, b)) return r;
    if (same(r, b)) return l;
    if (path === 'user') return mergeUser(b, l, r);
    if (path === 'boss') return mergeBoss(b, l, r);
  }
  if (typeof l === 'number' && typeof r === 'number' && typeof b === 'number' && COUNTER.some((re) => re.test(path))) {
    return Math.round((r + (l - b)) * 100) / 100;
  }
  if (Array.isArray(l) && Array.isArray(r)) {
    if ((byId(l) || l.length === 0) && (byId(r) || r.length === 0) && (byId(l) || byId(r))) return mergeList(Array.isArray(b) ? b : [], l, r, path);
    return l;
  }
  if (isObj(l) && isObj(r)) {
    const bb = isObj(b) ? b : {};
    const out = {};
    for (const k of new Set([...Object.keys(r), ...Object.keys(l)])) {
      const p = path ? `${path}.${k}` : k;
      const inL = k in l, inR = k in r, inB = k in bb;
      if (!inL && inB && same(r[k], bb[k])) continue; // removed here, untouched there
      if (!inR && inB && same(l[k], bb[k])) continue;
      if (!inL) { out[k] = r[k]; continue; }
      if (!inR) { out[k] = l[k]; continue; }
      out[k] = merge3(bb[k], l[k], r[k], p);
    }
    return out;
  }
  return l; // same field changed differently on both: this device wins
}

export function mergeDocs(base, local, remote) {
  if (!remote) return local;
  if (!base) return local;
  return merge3(base, local, remote, '');
}
