import assert from 'node:assert/strict';
import { mergeDocs } from '../src/merge.js';
const t = (id, o = {}) => ({ id, text: id, completed: false, value: 0, streak: 0, ...o });
const base = { user: { hp: 40, exp: 100, lvl: 1, gp: 10, deaths: 0 }, tasks: [t('a'), t('b'), t('c')], stats: { tasksDone: 5 }, history: { '2026-11-07': { bossDmg: 50 } }, settings: { theme: 'neon', focusMinutes: 50 }, boss: { n: 15, hp: 700, maxHp: 765, dealt: 65, status: 'active' }, pts: [] };
const clone = (x) => JSON.parse(JSON.stringify(x));

// phone ticks a (+gold, +xp), Mac ticks b and adds d
const L = clone(base); L.tasks[0] = t('a', { completed: true, value: 1 }); L.user = { ...L.user, gp: 13, exp: 140 }; L.stats.tasksDone = 6; L.boss.hp = 670; L.boss.dealt = 95; L.history['2026-11-07'].bossDmg = 80;
const R = clone(base); R.tasks[1] = t('b', { completed: true, value: 1 }); R.tasks.push(t('d')); R.user = { ...R.user, gp: 12, exp: 130 }; R.stats.tasksDone = 6; R.boss.hp = 680; R.boss.dealt = 85; R.history['2026-11-07'].bossDmg = 70; R.settings.theme = 'monsoon';
let m = mergeDocs(base, L, R);
assert.deepEqual(m.tasks.map((x) => [x.id, x.completed]), [['a', true], ['b', true], ['c', false], ['d', false]]);
assert.equal(m.user.gp, 15); assert.equal(m.user.exp, 20); assert.equal(m.user.lvl, 2); // 170 XP crosses level 1's 150
assert.equal(m.stats.tasksDone, 7);
assert.equal(m.boss.hp, 650); assert.equal(m.boss.dealt, 115);
assert.equal(m.history['2026-11-07'].bossDmg, 100);
assert.equal(m.settings.theme, 'monsoon');

// XP across a level-up on both sides
const L2 = clone(base); L2.user.exp = 140; const R2 = clone(base); R2.user.exp = 145;
m = mergeDocs(base, L2, R2); assert.equal(m.user.lvl, 2); assert.equal(m.user.exp, 35);

// deletes: c deleted on phone, untouched remotely → gone; b deleted remotely but edited locally → kept
const L3 = clone(base); L3.tasks = L3.tasks.filter((x) => x.id !== 'c'); L3.tasks[1].text = 'B edited';
const R3 = clone(base); R3.tasks = R3.tasks.filter((x) => x.id !== 'b'); R3.settings.focusMinutes = 45;
m = mergeDocs(base, L3, R3);
assert.deepEqual(m.tasks.map((x) => x.id).sort(), ['a', 'b']); assert.equal(m.tasks.find((x) => x.id === 'b').text, 'B edited'); assert.equal(m.settings.focusMinutes, 45);

// only one side changed → that side, untouched
const R4 = clone(base); R4.user.hp = 30;
assert.deepEqual(mergeDocs(base, clone(base), R4), R4);
// new boss week replaces old one
const L5 = clone(base); L5.boss.hp = 600; const R5 = clone(base); R5.boss = { n: 16, hp: 805, maxHp: 805, dealt: 0, status: 'active' };
assert.equal(mergeDocs(base, L5, R5).boss.n, 16);
// boss beaten on one side
const L6 = clone(base); L6.boss = { ...L6.boss, hp: 0, status: 'defeated' }; const R6 = clone(base); R6.boss.hp = 690;
assert.equal(mergeDocs(base, L6, R6).boss.status, 'defeated');
// a death on one side wins the user block
const L7 = clone(base); L7.user = { hp: 50, exp: 0, lvl: 1, gp: 0, deaths: 1 }; const R7 = clone(base); R7.user.gp = 30;
assert.equal(mergeDocs(base, L7, R7).user.deaths, 1);
console.log('merge: all tests passed');
