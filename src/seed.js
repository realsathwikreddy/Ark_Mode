// Starting data: the Narayana Co-Super Chaina (Model-A) revision schedule,
// shifted for Dussehra (PT-12 Mains on 24 Oct, Advanced on 25 Oct, then weekly).
// Each PT has a Saturday Mains paper (PTM) and a Sunday Advanced paper (PTA).
import { addDays } from './engine.js';

export const SUBJECTS = [
  { key: 'm', name: 'Maths', short: 'M' },
  { key: 'p', name: 'Physics', short: 'P' },
  { key: 'c', name: 'Chemistry', short: 'C' },
];

const SYLLABUS = [
  // [teaching start, teaching end, maths, physics, chemistry]
  ['2026-07-27', '2026-08-01', ['Statistics', 'Random variables'], ['Atomic physics & X-rays', 'Nuclear physics', 'Dual nature', 'Semiconductors'], ['Metallurgy', 'Hydrogen']],
  ['2026-08-03', '2026-08-08', ['Quadratic equations', 'Sequences & series', 'Logarithms'], ['Heat transfer', 'Calorimetry & thermal expansion'], ['Structure & IUPAC', 'Isomerism', 'GOC']],
  ['2026-08-10', '2026-08-15', ['Trigonometry & trig equations'], ['Heat & thermodynamics'], ['Hydrocarbons', 'Purification & characterisation']],
  ['2026-08-17', '2026-08-22', ['Matrices', 'Determinants'], ['Electrostatics & Gauss law', 'Gravitation'], ['Alkyl halides', 'Aryl halides', 'Polymers']],
  ['2026-08-24', '2026-08-29', ['Permutations & combinations'], ['Current electricity', 'Capacitors & RC circuits'], ['Alcohols', 'Phenols', 'Ethers']],
  ['2026-08-31', '2026-09-05', ['Probability'], ['Magnetism & matter'], ['Aldehydes & ketones', 'Carboxylic acids']],
  ['2026-09-07', '2026-09-12', ['Binomial theorem', 'Sets & relations'], ['EMI', 'AC & oscillations'], ['Amines', 'Biomolecules', 'Chemistry in everyday life']],
  ['2026-09-14', '2026-09-19', ['Complex numbers'], ['Ray optics'], ['Stoichiometry', 'Gaseous & liquid state']],
  ['2026-09-21', '2026-09-26', ['Functions', 'Inverse trig functions'], ['SHM', 'Error analysis & experiments'], ['Thermodynamics & thermochemistry']],
  ['2026-09-28', '2026-10-03', ['Limits & continuity', 'Derivatives'], ['Waves & sound'], ['Chemical & ionic equilibrium']],
  ['2026-10-05', '2026-10-10', ['Indefinite integration'], ['EM waves', 'Wave optics'], ['Chemical kinetics', 'Atomic structure']],
  ['2026-10-12', '2026-10-17', ['Definite integration'], ['Kinematics', 'NLM & friction'], ['Electrochemistry', 'Solid state']],
  ['2026-10-26', '2026-10-30', ['Area under curves', 'Differential equations'], ['Circular motion', 'Work, power & energy', 'Units & dimensions'], ['Solutions', 'Surface chemistry']],
  ['2026-11-02', '2026-11-06', ['Application of derivatives'], ['COM, momentum & collisions'], ['Periodic table', 'Chemical bonding']],
  ['2026-11-09', '2026-11-13', ['Straight lines', 'Circles'], ['Rotation I'], ['d & f block', 'Coordination compounds']],
  ['2026-11-16', '2026-11-20', ['Parabola', 'Ellipse & hyperbola'], ['Rotation II'], ['Qualitative analysis', 'Group 18']],
  ['2026-11-23', '2026-11-27', ['Vectors'], ['Fluids'], ['s-block', 'Group 13 & 14']],
  ['2026-11-30', '2026-12-04', ['Vectors', '3D geometry'], ['Elasticity', 'Surface tension & viscosity'], ['Group 15, 16 & 17']],
];

// Saturday of each PT week. PT-1..11 ran Sat before the scheduled Sunday; PT-12 moved to 24 Oct.
function mainsDate(n) {
  if (n <= 11) return addDays('2026-08-01', (n - 1) * 7);
  return addDays('2026-10-24', (n - 12) * 7);
}

const emptyScores = () => ({ m: null, p: null, c: null });

export function seedPTs() {
  return SYLLABUS.map(([start, end, m, p, c], i) => {
    const n = i + 1;
    const sat = mainsDate(n);
    return {
      id: `pt${n}`,
      n,
      teach: [start, end],
      syllabus: { m, p, c },
      papers: [
        { id: `pt${n}-m`, kind: 'mains', name: `PTM-${n}`, date: sat, scores: emptyScores(), max: { m: 100, p: 100, c: 100 }, rank: '', note: '', mistakes: [] },
        { id: `pt${n}-a`, kind: 'adv', name: `PTA-${n}`, date: addDays(sat, 1), scores: emptyScores(), max: { m: null, p: null, c: null }, rank: '', note: '', mistakes: [] },
      ],
    };
  });
}

// ---------- Phase-II revision (from 7 Dec 2026) ----------
// Each revision week: GTM on Wed (full syllabus), RPTM on Sat (that week's block), GTM on Sun.
// The Advanced paper (RPTA) is skipped: Sathwik isn't writing JEE Advanced.
// n continues the PT numbering so bosses keep working: revision weeks are 19–23, the GTM sprint is 24.
const REVISION = [
  ['2026-12-07', ['Indefinite integration', 'Definite integration', 'Vectors & 3D'], ['EM waves', 'Wave optics', 'Ray optics', 'Dual nature', 'Atomic structure', 'Nuclear physics'], ['Mole concept', 'Redox', 'Nomenclature', 'GOC', 'Hydrocarbons', 'POC']],
  ['2026-12-14', ['Application of derivatives', 'Conic sections', 'Trigonometry', 'Complex numbers'], ['Electrostatics', 'Capacitance', 'Current electricity', 'Kinematics', 'Laws of motion', 'Circular motion', 'Semiconductors'], ['Electrochemistry', 'Atomic structure', 'd & f block', 'Coordination compounds', 'Salt analysis']],
  ['2026-12-21', ['Differential equations', 'Areas', 'Quadratic equations', 'Sequences & series', 'Matrices & determinants'], ['Magnetism', 'EMI', 'AC', 'Work & energy', 'Centre of mass', 'Momentum & collisions'], ['Chemical equilibrium', 'Ionic equilibrium', 'Carboxylic acids & derivatives', 'Amines', 'Biomolecules']],
  ['2026-12-28', ['Functions', 'Inverse trig functions', 'Limits, continuity & derivatives', 'Straight lines', 'Circles'], ['Rotational mechanics', 'Gravitation', 'SHM', 'Waves'], ['Liquid solutions', 'Chemical kinetics', 'Periodic classification', 'Chemical bonding', 'p-block (basic)']],
  ['2027-01-04', ['Binomial theorem', 'Permutations & combinations', 'Probability & statistics', 'Sets & relations'], ['Calorimetry & thermal expansion', 'KTG', 'Thermodynamics', 'Heat transfer', 'Fluids', 'Elasticity', 'Experiments'], ['Thermodynamics & thermochemistry', 'Alkyl & aryl halides', 'Alcohols, phenols & ethers', 'Aldehydes & ketones']],
];
const FULL = { m: ['Full syllabus'], p: ['Full syllabus'], c: ['Full syllabus'] };
const mainsPaper = (id, name, date, series) => ({ id, kind: 'mains', series, name, date, scores: emptyScores(), max: { m: 100, p: 100, c: 100 }, rank: '', note: '', mistakes: [] });

export function seedRevision() {
  const weeks = REVISION.map(([mon, m, p, c], i) => {
    const w = i + 1;
    return {
      id: `rw${w}`, n: 18 + w, label: `Revision week ${w}`, short: `RW-${w}`,
      teach: [mon, addDays(mon, 6)],
      syllabus: { m, p, c },
      boss: { start: mon, end: addDays(mon, 5) }, // the week's boss falls on the RPTM
      papers: [
        mainsPaper(`gtm${2 * w - 1}`, `GTM-${2 * w - 1}`, addDays(mon, 2), 'gtm'),
        mainsPaper(`rptm${w}`, `RPTM-${w}`, addDays(mon, 5), 'rptm'),
        mainsPaper(`gtm${2 * w}`, `GTM-${2 * w}`, addDays(mon, 6), 'gtm'),
      ],
    };
  });
  const sprint = {
    id: 'gtm-sprint', n: 24, label: 'GTM sprint', short: 'Sprint',
    teach: ['2027-01-11', '2027-01-27'],
    syllabus: FULL,
    boss: { start: '2027-01-11', end: '2027-01-27', scale: 2.5, name: 'The Final Examiner' },
    papers: Array.from({ length: 17 }, (_, i) => mainsPaper(`gtm${11 + i}`, `GTM-${11 + i}`, addDays('2027-01-11', i), 'gtm')),
  };
  return [...weeks, sprint];
}

// How a PT or revision block is named on screen.
export const ptLabel = (pt) => pt?.label || `PT-${pt?.n}`;
export const ptShort = (pt) => pt?.short || `PT-${pt?.n}`;
export const labelForN = (n) => (n >= 19 && n <= 23 ? `Revision week ${n - 18}` : n === 24 ? 'GTM sprint' : `PT-${n}`);
// Which kind of paper: PTM, GTM, RPTM or an old Advanced paper.
export const seriesOf = (p) => p.series || (p.kind === 'adv' ? 'pta' : /^GTM/i.test(p.name) ? 'gtm' : /^RPTM/i.test(p.name) ? 'rptm' : 'ptm');
// Short label for a chart's x-axis: PTM-14 → 14, GTM-3 → G3, RPTM-2 → R2.
export const axisLabel = (p) => { const m = String(p.name).match(/(\d+)\s*$/); const k = seriesOf(p); return `${k === 'gtm' ? 'G' : k === 'rptm' ? 'R' : k === 'pta' ? 'A' : ''}${m ? m[1] : '?'}`; };

export function allChapters(pts, subj) {
  const set = new Set();
  pts.forEach((pt) => (pt.syllabus[subj] || []).forEach((c) => set.add(c)));
  return [...set];
}

const BACKLOG = {
  m: ['Inverse trig functions', 'Trig ratios & identities', 'Trig equations', 'Matrices', 'Indefinite integration', 'Definite integration', 'Statistics'],
  p: ['Elasticity', 'Waves & sound', 'Current electricity'],
  c: ['Purification & characterisation', 'Hydrocarbons', 'Alkyl & aryl halides', 'Alcohols, phenols & ethers', 'Aldehydes & ketones', 'Carboxylic acids', 'Amines', 'Biomolecules'],
};

export const STAGES = [
  { key: 'theory', name: 'Theory' },
  { key: 'practice', name: 'Practice' },
  { key: 'pyq', name: 'PYQs' },
];

export function seedBacklog() {
  const out = [];
  Object.entries(BACKLOG).forEach(([subj, list]) =>
    list.forEach((chapter, i) => out.push({ id: `bl-${subj}-${i}`, subj, chapter, stages: { theory: false, practice: false, pyq: false } })),
  );
  return out;
}

const everyDay = [true, true, true, true, true, true, true];
const monSat = [false, true, true, true, true, true, true];

export function seedTasks(today) {
  return [
    { id: 'h1', type: 'habit', text: 'Solved a PYQ set', notes: '', priority: 'easy', value: 0, up: true, down: false, countUp: 0, countDown: 0, createdAt: Date.now() },
    { id: 'h2', type: 'habit', text: 'Picked up the phone while studying', notes: '', priority: 'easy', value: 0, up: false, down: true, countUp: 0, countDown: 0, createdAt: Date.now() },
    { id: 'd1', type: 'daily', text: "Revise today's class notes", notes: '', priority: 'medium', value: 0, frequency: 'weekly', days: monSat, everyX: 1, startDate: today, streak: 0, completed: false, checklist: [{ id: 'c1', text: 'Maths', done: false }, { id: 'c2', text: 'Physics', done: false }, { id: 'c3', text: 'Chemistry', done: false }], createdAt: Date.now() },
    { id: 'd2', type: 'daily', text: 'Log mistakes from the last paper', notes: '', priority: 'easy', value: 0, frequency: 'weekly', days: [true, false, false, false, false, false, false], everyX: 1, startDate: today, streak: 0, completed: false, checklist: [], createdAt: Date.now() },
    { id: 't1', type: 'todo', text: 'Enter PTM-12 marks', notes: 'Tests tab → PT-12', priority: 'easy', value: 0, due: today, completed: false, checklist: [], createdAt: Date.now() },
    { id: 't2', type: 'todo', text: 'Enter PTA-12 marks', notes: 'Tests tab → PT-12', priority: 'easy', value: 0, due: addDays(today, 1), completed: false, checklist: [], createdAt: Date.now() },
  ];
}

export function seedRewards() {
  return [
    { id: 'r1', text: '30 minutes of YouTube', notes: '', cost: 20 },
    { id: 'r2', text: 'One gaming session', notes: '', cost: 40 },
    { id: 'r3', text: 'Sunday night off', notes: '', cost: 150 },
  ];
}

export { everyDay };
