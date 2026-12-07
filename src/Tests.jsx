import { useEffect, useRef, useState } from 'preact/hooks';
import { createPortal } from 'preact/compat';
import * as S from './store.js';
import { SUBJECTS, allChapters, ptLabel, ptShort, seriesOf, axisLabel } from './seed.js';
import { Sheet, Icon, fmtDate, relDay } from './ui.jsx';

const MISTAKE_TYPES = [
  { key: 'silly', name: 'Silly mistake' },
  { key: 'concept', name: 'Concept gap' },
  { key: 'calc', name: 'Calculation' },
  { key: 'time', name: 'Ran out of time' },
  { key: 'skipped', name: "Didn't attempt" },
  { key: 'misread', name: 'Misread question' },
];
const typeName = (k) => MISTAKE_TYPES.find((t) => t.key === k)?.name || k;
const SUBJ_NAME = { m: 'Maths', p: 'Physics', c: 'Chemistry' };

export function paperTotal(p) {
  const vals = SUBJECTS.map((s) => p.scores[s.key]);
  if (vals.some((v) => v === null || v === '' || Number.isNaN(v))) return null;
  const maxes = SUBJECTS.map((s) => p.max[s.key]);
  const score = vals.reduce((a, b) => a + Number(b), 0);
  const max = maxes.every((m) => m) ? maxes.reduce((a, b) => a + Number(b), 0) : null;
  return { score, max, pct: max ? (score / max) * 100 : null };
}
const subjPct = (p, k) => (p.scores[k] === null || p.scores[k] === '' || !p.max[k] ? null : (Number(p.scores[k]) / Number(p.max[k])) * 100);

// Every paper with its block attached, oldest first.
function allPapers(pts) {
  return pts.flatMap((pt) => pt.papers.map((p) => ({ ...p, n: pt.n, ptId: pt.id, block: ptLabel(pt), series: seriesOf(p) })))
    .sort((a, b) => a.date.localeCompare(b.date) || a.name.localeCompare(b.name));
}
const scoredOf = (list) => list.filter((p) => paperTotal(p)?.pct != null);
const SERIES = [
  { key: 'all', name: 'All Mains', test: (p) => p.kind === 'mains' },
  { key: 'gtm', name: 'GTM', test: (p) => p.series === 'gtm' },
  { key: 'rptm', name: 'RPTM', test: (p) => p.series === 'rptm' },
  { key: 'ptm', name: 'PTM', test: (p) => p.series === 'ptm' },
  { key: 'pta', name: 'Advanced (old)', test: (p) => p.series === 'pta' },
];

export function TestsScreen({ state }) {
  const [open, setOpen] = useState(null);
  const [focusPaper, setFocusPaper] = useState(null);
  const [full, setFull] = useState(false);
  const [editTargets, setEditTargets] = useState(false);
  const today = S.today();
  const papers = allPapers(state.pts);
  const scored = scoredOf(papers.filter((p) => p.kind === 'mains'));
  const targets = state.settings.targets?.mains || { m: null, p: null, c: null };
  const hasTargets = SUBJECTS.some((s) => targets[s.key]);
  const blocks = state.pts.map((pt) => ({ pt, first: pt.papers[0]?.date || pt.teach?.[0] || '', last: pt.papers.reduce((m, p) => (p.date > m ? p.date : m), '') }));
  const current = blocks.filter((b) => b.last >= today).sort((a, b) => a.first.localeCompare(b.first))[0];
  const upcoming = blocks.filter((b) => b.last >= today && b !== current).sort((a, b) => a.first.localeCompare(b.first));
  const past = blocks.filter((b) => b.last < today).sort((a, b) => b.first.localeCompare(a.first));

  return (
    <>
      <div class="section-head"><h1>Tests</h1><span class="small muted">JEE Main · {fmtDate(state.settings.examDate || '2027-01-28')}</span></div>

      {current && <ThisWeek pt={current.pt} today={today} onOpen={() => setOpen(current.pt.id)} />}

      <div class="spread small" style="margin:14px 0 10px">
        <span class="muted">{hasTargets ? `Targets: ${SUBJECTS.map((s) => `${s.short} ${targets[s.key] ? targets[s.key] + '%' : '—'}`).join(', ')}` : 'No targets set'}</span>
        <button class="link" onClick={() => setEditTargets(true)}>{hasTargets ? 'Edit targets' : 'Set targets'}</button>
      </div>

      <div class="section">
        {scored.length === 0 ? (
          <div class="empty"><p>No scores yet. Open a paper below and enter your marks to start the trend.</p></div>
        ) : (
          <>
            <Summary scored={scored} />
            <button class="card chart-preview" style="margin-top:8px" onClick={() => setFull(true)} aria-label="Open full test history">
              <TrendChart scored={scored.slice(-12)} targets={targets} preview />
              <span class="chart-open small">All {scored.length} tests · tap for full history <Icon name="chev" size={14} /></span>
            </button>
          </>
        )}
      </div>

      <WeakChapters pts={state.pts} />

      {upcoming.length > 0 && (
        <div class="section">
          <div class="section-head"><h2>Coming up</h2><span class="small muted">GTM Wed · RPTM Sat · GTM Sun</span></div>
          {upcoming.map(({ pt }) => <BlockRow key={pt.id} pt={pt} today={today} onOpen={() => setOpen(pt.id)} />)}
        </div>
      )}
      {past.length > 0 && (
        <div class="section">
          <div class="section-head"><h2>Past tests</h2><span class="small muted">kept forever</span></div>
          {past.map(({ pt }) => <BlockRow key={pt.id} pt={pt} today={today} onOpen={() => setOpen(pt.id)} />)}
        </div>
      )}
      {editTargets && <TargetsSheet kind="mains" targets={targets} onClose={() => setEditTargets(false)} />}
      {full && <HistoryView state={state} papers={papers} targets={targets} onClose={() => setFull(false)} onOpenPaper={(ptId, paperId) => { setFocusPaper(paperId || null); setOpen(ptId); }} />}
      {open && <PTSheet pt={state.pts.find((p) => p.id === open)} pts={state.pts} focus={focusPaper} onClose={() => { setOpen(null); setFocusPaper(null); }} />}
    </>
  );
}

const fmtNum = (n) => (Number.isInteger(n) ? n : n.toFixed(1));
const scoreText = (p) => { const t = paperTotal(p); return t ? `${fmtNum(t.score)}${t.max ? '/' + t.max : ''}` : '—'; };

function ThisWeek({ pt, today, onOpen }) {
  return (
    <button class="card this-week" onClick={onOpen}>
      <div class="spread"><span class="squad-kicker" style="color:var(--cy)">{pt.teach && today >= pt.teach[0] ? 'This week' : 'Next up'} · {ptLabel(pt)}</span><Icon name="chev" size={16} /></div>
      <div class="tw-papers">
        {pt.papers.filter((p) => p.kind === 'mains').slice(0, 4).map((p) => {
          const done = paperTotal(p);
          const isToday = p.date === today;
          return (
            <span key={p.id} class={`tw-paper ${p.date < today ? 'past' : ''} ${isToday ? 'today' : ''}`}>
              <b>{p.name}</b>
              <span class="small">{isToday ? 'Today' : fmtDate(p.date, true)}</span>
              <span class="small muted">{done ? scoreText(p) : p.date <= today ? 'Add marks' : relDay(p.date, today)}</span>
            </span>
          );
        })}
        {pt.papers.length > 4 && <span class="tw-paper more"><b>+{pt.papers.length - 4}</b><span class="small muted">more</span></span>}
      </div>
      <div class="tw-syl small">
        {SUBJECTS.map((s) => <span key={s.key}><i class={`subj-dot dot-${s.key}`} />{pt.syllabus[s.key].join(', ')}</span>)}
      </div>
    </button>
  );
}

function BlockRow({ pt, today, onOpen }) {
  const mains = pt.papers.filter((p) => p.kind === 'mains');
  const adv = pt.papers.filter((p) => p.kind === 'adv');
  const first = pt.papers[0]?.date;
  return (
    <button class="pt" onClick={onOpen}>
      <span class="pt-n">{ptShort(pt)}</span>
      <span class="grow" style="min-width:0">
        <span class="score-pill" style="display:block">
          {mains.length > 4 ? `${scoredOf(mains).length}/${mains.length} GTMs logged` : mains.map((p) => `${p.name.replace(/-.*/, '')} ${scoreText(p)}`).join('   ')}
          {adv.length > 0 && `   Adv ${scoreText(adv[0])}`}
        </span>
        <span class="small muted ellipsis">{fmtDate(first)}{first >= today ? ` (${relDay(first, today)})` : ''}: {[...pt.syllabus.m.slice(0, 1), ...pt.syllabus.p.slice(0, 1), ...pt.syllabus.c.slice(0, 1)].join(', ')}</span>
      </span>
    </button>
  );
}

function Summary({ scored }) {
  const last = scored[scored.length - 1];
  const prev = scored[scored.length - 2];
  const lt = paperTotal(last);
  const best = scored.reduce((b, p) => (paperTotal(p).pct > paperTotal(b).pct ? p : b), scored[0]);
  const recent = scored.slice(-3);
  const avg = recent.reduce((a, p) => a + paperTotal(p).pct, 0) / recent.length;
  const change = prev ? lt.pct - paperTotal(prev).pct : null;
  return (
    <div class="stat-grid">
      <div class="stat"><div class="stat-v">{lt.pct.toFixed(1)}%</div><div class="stat-l">{last.name}: {fmtNum(lt.score)}/{lt.max}</div></div>
      <div class="stat"><div class="stat-v">{change == null ? '—' : `${change >= 0 ? '+' : ''}${change.toFixed(1)}`}</div><div class="stat-l">{prev ? `Change vs ${prev.name}` : 'Change vs previous'}</div></div>
      <div class="stat"><div class="stat-v">{avg.toFixed(1)}%</div><div class="stat-l">Average of last {recent.length}</div></div>
      <div class="stat"><div class="stat-v">{paperTotal(best).pct.toFixed(1)}%</div><div class="stat-l">Best: {best.name}</div></div>
    </div>
  );
}

// Line chart: % per subject (and overall) across papers. In preview mode it's just a picture you tap to open.
function TrendChart({ scored, targets = {}, preview = false, sel: selIn, onSel, mode = 'subjects', width, scrollRef }) {
  const [selOwn, setSelOwn] = useState(scored.length - 1);
  const sel = Math.min(selIn ?? selOwn, scored.length - 1);
  const pick = (i) => (onSel ? onSel(i) : setSelOwn(i));
  const W = width || 340, H = preview ? 170 : 220, L = 30, R = 26, T = 12, B = 26;
  const iw = W - L - R, ih = H - T - B;
  const lines = mode === 'total' ? [{ key: 'tot', name: 'Overall', color: 'var(--cy)', v: (p) => paperTotal(p).pct }] : SUBJECTS.map((s) => ({ key: s.key, name: s.name, color: `var(--s-${s.key})`, v: (p) => subjPct(p, s.key) }));
  const vals = [...scored.flatMap((p) => lines.map((l) => l.v(p)).filter((v) => v != null)), ...(mode === 'total' ? [] : SUBJECTS.map((s) => targets[s.key]).filter(Boolean))];
  const lo = Math.min(0, Math.floor(Math.min(...vals) / 10) * 10);
  const hi = 100;
  const x = (i) => L + (scored.length === 1 ? iw / 2 : (i / (scored.length - 1)) * iw);
  const y = (v) => T + ih - ((v - lo) / (hi - lo)) * ih;
  const ticks = [];
  for (let v = lo; v <= hi; v += lo < 0 ? 20 : 25) ticks.push(v);
  const step = scored.length > 1 ? iw / (scored.length - 1) : iw;
  const every = width ? 1 : Math.ceil(scored.length / 8);

  const svg = (
    <svg class="chart" viewBox={`0 0 ${W} ${H}`} style={width ? `width:${W}px;max-width:none` : ''} role="img" aria-label="Score trend">
      {ticks.map((v) => (
        <g key={v}>
          <line x1={L} x2={W - R} y1={y(v)} y2={y(v)} stroke="var(--line)" stroke-width="1" />
          {!width && <text x={L - 6} y={y(v) + 4} font-size="10" fill="var(--faint)" text-anchor="end">{v}</text>}
        </g>
      ))}
      {mode !== 'total' && labelYs(SUBJECTS.filter((s) => targets[s.key]).map((s) => ({ s, y: y(targets[s.key]) }))).map(({ s, y: ty, ly }) => (
        <g key={`t${s.key}`}>
          <line x1={L} x2={W - R} y1={ty} y2={ty} stroke={`var(--s-${s.key})`} stroke-width="1.2" stroke-dasharray="5 4" opacity=".75" />
          <text x={W - R + 4} y={ly + 3.5} font-size="10" fill={`var(--s-${s.key})`}>{s.short}</text>
        </g>
      ))}
      {!preview && <line x1={x(sel)} x2={x(sel)} y1={T} y2={T + ih} stroke="var(--muted)" stroke-width="1" stroke-dasharray="3 3" />}
      {lines.map((l) => {
        const pts = scored.map((p, i) => [i, l.v(p)]).filter(([, v]) => v != null);
        const d = pts.map(([i, v], j) => `${j ? 'L' : 'M'}${x(i).toFixed(1)},${y(v).toFixed(1)}`).join(' ');
        return (
          <g key={l.key}>
            <path d={d} fill="none" stroke={l.color} stroke-width={mode === 'total' ? 2.5 : 2} stroke-linejoin="round" stroke-linecap="round" />
            {pts.map(([i, v]) => <circle key={i} cx={x(i)} cy={y(v)} r={!preview && i === sel ? 5 : 3} fill={l.color} stroke="var(--surface)" stroke-width="2" />)}
          </g>
        );
      })}
      {scored.map((p, i) => (
        <g key={p.id}>
          {(i % every === 0 || i === scored.length - 1) && (
            <text x={x(i)} y={H - 8} font-size="10" fill={!preview && i === sel ? 'var(--text)' : 'var(--faint)'} text-anchor="middle">{axisLabel(p)}</text>
          )}
          {!preview && <rect x={x(i) - step / 2} y={T} width={step} height={ih + B} fill="transparent" onClick={() => pick(i)} style="cursor:pointer" />}
        </g>
      ))}
    </svg>
  );
  if (!width) return svg;
  return (
    <div class="chart-frame" style={`height:${H}px`}>
      <div class="chart-scroll" ref={scrollRef}>{svg}</div>
      <svg class="chart-axis" viewBox={`0 0 ${L} ${H}`} width={L} height={H} aria-hidden="true">
        {ticks.map((v) => <text key={v} x={L - 6} y={y(v) + 4} font-size="10" fill="var(--faint)" text-anchor="end">{v}</text>)}
      </svg>
    </div>
  );
}

// Full test history: every paper ever logged, filter by series, tap any point or row for the details.
function HistoryView({ state, papers, targets, onClose, onOpenPaper }) {
  const [series, setSeries] = useState('all');
  const [mode, setMode] = useState('total');
  const today = S.today();
  const avail = SERIES.filter((x) => x.key === 'all' || scoredOf(papers.filter(x.test)).length);
  const list = scoredOf(papers.filter(SERIES.find((x) => x.key === series).test));
  const [sel, setSel] = useState(list.length - 1);
  const scroller = useRef(null);
  const cur = list[Math.min(Math.max(sel, 0), list.length - 1)];
  const chartW = Math.max(340, list.length * 46 + 56);
  useEffect(() => { setSel(list.length - 1); }, [series]);
  // keep the picked test in the middle of the chart (the latest one when you first open it)
  const jump = (i) => { const el = scroller.current; if (el) { el.style.scrollBehavior = 'auto'; el.scrollLeft = Math.max(0, 30 + i * 46 - el.clientWidth / 2); el.style.scrollBehavior = ''; } };
  useEffect(() => { jump(list.length - 1); }, [series]);
  useEffect(() => { jump(Math.min(Math.max(sel, 0), list.length - 1)); }, [mode]);
  useEffect(() => {
    const onKey = (e) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    window.__sheetClose = onClose;
    return () => { window.removeEventListener('keydown', onKey); if (window.__sheetClose === onClose) window.__sheetClose = null; };
  }, [onClose]);
  const body = useRef(null);
  const selectId = (id) => { const i = list.findIndex((p) => p.id === id); if (i >= 0) { setSel(i); const el = scroller.current; if (el) el.scrollLeft = Math.max(0, 30 + i * 46 - el.clientWidth / 2); body.current?.scrollTo({ top: 0, behavior: 'smooth' }); } };
  const unscored = papers.filter((p) => p.kind === 'mains' && p.date < today && !paperTotal(p));
  const t = cur && paperTotal(cur);

  return createPortal(
    <div class="history" role="dialog" aria-label="Test history">
      <div class="history-head">
        <button class="link" onClick={onClose} aria-label="Back"><Icon name="back" /></button>
        <h2>Test history</h2>
        <span class="small muted">{list.length} papers</span>
      </div>
      <div class="history-body" ref={body}>
        <div class="chips" style="margin-bottom:8px">{avail.map((x) => <button key={x.key} class={`chip ${series === x.key ? 'on' : ''}`} onClick={() => setSeries(x.key)}>{x.name}</button>)}</div>
        <div class="seg small-seg">
          <button class={mode === 'total' ? 'on' : ''} onClick={() => setMode('total')}>Overall %</button>
          <button class={mode === 'subjects' ? 'on' : ''} onClick={() => setMode('subjects')}>By subject</button>
        </div>
        {list.length === 0 ? <div class="empty"><p>No scores in this group yet.</p></div> : (
          <>
            <div class="card history-chart">
              <TrendChart scored={list} targets={mode === 'total' ? {} : targets} sel={sel} onSel={setSel} mode={mode} width={chartW} scrollRef={scroller} />
            </div>
            {mode === 'subjects' && <div class="legend" style="margin-top:6px">{SUBJECTS.map((s) => <span key={s.key}><i class={`subj-dot dot-${s.key}`} />{s.name}</span>)}</div>}
            {cur && (
              <div class="card paper-detail" key={cur.id}>
                <div class="spread" style="align-items:flex-start">
                  <div>
                    <div class="pd-name">{cur.name}</div>
                    <div class="small muted">{fmtDate(cur.date, true)} · {cur.block}{cur.rank ? ` · Rank ${cur.rank}` : ''}</div>
                  </div>
                  <div style="text-align:right"><div class="stat-v" style="font-size:22px">{scoreText(cur)}</div>{t?.pct != null && <div class="small muted">{t.pct.toFixed(1)}%</div>}</div>
                </div>
                <div class="pd-bars">
                  {SUBJECTS.map((s) => {
                    const v = subjPct(cur, s.key);
                    const tg = targets[s.key];
                    return (
                      <div key={s.key} class="pd-row">
                        <span class="row" style="gap:6px"><i class={`subj-dot dot-${s.key}`} />{s.name}</span>
                        <div class="pd-bar"><i style={`width:${Math.max(0, v ?? 0)}%;background:var(--s-${s.key})`} />{tg && cur.kind === 'mains' && <em style={`left:${tg}%`} />}</div>
                        <b>{cur.scores[s.key] ?? '—'}<span class="muted">/{cur.max[s.key] ?? '?'}</span></b>
                      </div>
                    );
                  })}
                </div>
                {cur.note && <p class="small" style="margin:8px 0 0">“{cur.note}”</p>}
                {cur.mistakes?.length > 0 && <p class="small muted" style="margin:6px 0 0">{cur.mistakes.length} {cur.mistakes.length === 1 ? 'mistake' : 'mistakes'} logged, {cur.mistakes.reduce((a, m) => a + (Number(m.marks) || 0), 0)} marks lost{(() => { const top = Object.entries(cur.mistakes.reduce((o, m) => ((o[m.chapter] = (o[m.chapter] || 0) + (Number(m.marks) || 0)), o), {})).sort((a, b) => b[1] - a[1])[0]; return top ? `, most in ${top[0]}` : ''; })()}</p>}
                <button class="btn ghost small" style="margin-top:10px" onClick={() => onOpenPaper(cur.ptId, cur.id)}>Open full paper</button>
              </div>
            )}
          </>
        )}
        <div class="section-head" style="margin-top:18px"><h2>Every paper</h2><span class="small muted">newest first</span></div>
        <div class="card hist-list">
          {[...list].reverse().map((p) => (
            <button key={p.id} class={`hist-row ${cur?.id === p.id ? 'on' : ''}`} onClick={() => selectId(p.id)}>
              <span class="hist-name">{p.name}</span>
              <span class="small muted grow">{fmtDate(p.date)}</span>
              <b>{scoreText(p)}</b>
              <span class="small muted" style="width:46px;text-align:right">{paperTotal(p).pct.toFixed(0)}%</span>
            </button>
          ))}
          {series !== 'pta' && unscored.filter(SERIES.find((x) => x.key === series).test).reverse().map((p) => (
            <button key={p.id} class="hist-row missing" onClick={() => onOpenPaper(p.ptId, p.id)}>
              <span class="hist-name">{p.name}</span>
              <span class="small muted grow">{fmtDate(p.date)}</span>
              <span class="small" style="color:var(--cy)">Add marks</span>
            </button>
          ))}
        </div>
      </div>
    </div>,
    document.body,
  );
}

// Spread target labels so they never sit on top of each other.
function labelYs(items, gap = 11) {
  const sorted = [...items].sort((a, b) => a.y - b.y);
  sorted.forEach((it, i) => { it.ly = i && it.y - sorted[i - 1].ly < gap ? sorted[i - 1].ly + gap : it.y; });
  return sorted;
}

function TargetsSheet({ kind, targets, onClose }) {
  const [t, setT] = useState({ ...targets });
  const save = () => {
    SUBJECTS.forEach((s) => S.setTarget(kind, s.key, t[s.key] === '' || t[s.key] == null ? null : Math.max(0, Math.min(100, Number(t[s.key])))));
    onClose();
  };
  return (
    <Sheet title={`${kind === 'mains' ? 'Mains' : 'Advanced'} targets`} onClose={onClose}
      actions={<button class="btn" onClick={save}>Save targets</button>}>
      <p class="small muted" style="margin:-6px 0 14px">The percentage you're aiming for in each subject. They show as dashed lines on the chart. Leave one blank to skip it.</p>
      {SUBJECTS.map((s) => (
        <label key={s.key} class="field">
          <span class="row" style="gap:8px"><i class={`subj-dot dot-${s.key}`} />{s.name} (%)</span>
          <input class="input" type="number" inputMode="decimal" min="0" max="100" value={t[s.key] ?? ''} placeholder="e.g. 70" onInput={(e) => setT({ ...t, [s.key]: e.target.value })} />
        </label>
      ))}
    </Sheet>
  );
}

function WeakChapters({ pts }) {
  const lost = {};
  const byType = {};
  pts.forEach((pt) => pt.papers.forEach((p) => p.mistakes.forEach((m) => {
    const k = `${m.subj}|${m.chapter}`;
    lost[k] = (lost[k] || 0) + (Number(m.marks) || 0);
    byType[m.type] = (byType[m.type] || 0) + (Number(m.marks) || 0);
  })));
  const rows = Object.entries(lost).sort((a, b) => b[1] - a[1]).slice(0, 6);
  if (!rows.length) return null;
  const top = rows[0][1] || 1;
  const types = Object.entries(byType).sort((a, b) => b[1] - a[1]);
  const totalLost = types.reduce((a, [, v]) => a + v, 0);
  return (
    <div class="section">
      <div class="section-head"><h2>Where marks go</h2><span class="small muted">from your mistake log</span></div>
      <div class="card">
        <div class="weak">
          {rows.map(([k, v]) => {
            const [subj, chapter] = k.split('|');
            return [
              <span key={k + 'n'} class="row" style="gap:8px"><i class={`subj-dot dot-${subj}`} />{chapter}</span>,
              <span key={k + 'v'} class="muted" style="font-variant-numeric:tabular-nums">{v} marks</span>,
              <div key={k + 'b'} class="weak-bar"><div style={`width:${(v / top) * 100}%;background:var(--s-${subj})`} /></div>,
            ];
          })}
        </div>
        <p class="small muted" style="margin:6px 0 0">
          {types.map(([t, v]) => `${typeName(t)} ${Math.round((v / totalLost) * 100)}%`).join(', ')}
        </p>
      </div>
    </div>
  );
}

function PTSheet({ pt, pts, focus, onClose }) {
  useEffect(() => { if (focus) setTimeout(() => document.getElementById(`paper-${focus}`)?.scrollIntoView({ block: 'start', behavior: 'smooth' }), 250); }, [focus]);
  return (
    <Sheet title={ptLabel(pt)} onClose={onClose}>
      <p class="small muted" style="margin:-8px 0 12px">{pt.n >= 19 ? `${fmtDate(pt.teach[0])} to ${fmtDate(pt.teach[1])}` : `Taught ${fmtDate(pt.teach[0])} to ${fmtDate(pt.teach[1])}`}</p>
      <div class="card" style="margin-bottom:14px">
        {SUBJECTS.map((s) => (
          <div key={s.key} class="row" style="align-items:flex-start;margin-bottom:6px;font-size:14px">
            <i class={`subj-dot dot-${s.key}`} style="margin-top:7px" />
            <span><b>{s.name}:</b> {pt.syllabus[s.key].join(', ')}</span>
          </div>
        ))}
      </div>
      {pt.papers.map((p, i) => <PaperCard key={p.id} pt={pt} pts={pts} paper={p} extra={!!p.extra || (pt.n <= 18 && i > 1)} />)}
      <div class="row" style="margin-top:4px">
        <button class="btn ghost small" onClick={() => S.addPaper(pt.id, 'mains')}>Add another paper</button>
      </div>
    </Sheet>
  );
}

function lastAdvMax(pts) {
  const all = pts.flatMap((pt) => pt.papers).filter((p) => p.kind === 'adv' && p.max.m && p.max.p && p.max.c);
  return all.sort((a, b) => b.date.localeCompare(a.date))[0]?.max;
}

function PaperCard({ pt, pts, paper, extra }) {
  const [adding, setAdding] = useState(false);
  const upd = (patch) => S.updatePaper(pt.id, paper.id, patch);
  const total = paperTotal(paper);

  const setScore = (k, v) => {
    const scores = { ...paper.scores, [k]: v === '' ? null : Number(v) };
    let max = paper.max;
    if (paper.kind === 'adv' && !max[k]) max = { ...max, ...(lastAdvMax(pts) || {}) };
    const patch = { scores, max };
    const done = SUBJECTS.every((s) => scores[s.key] !== null);
    if (done && !paper.rewarded) { patch.rewarded = true; S.grantReward('medium', 1, `${paper.name} logged`); }
    upd(patch);
  };

  return (
    <div class="paper" id={`paper-${paper.id}`}>
      <div class="spread" style="margin-bottom:12px">
        <div>
          <input class="input" style="padding:4px 8px;font-weight:700;width:150px;background:none;border-color:transparent" value={paper.name} onInput={(e) => upd({ name: e.target.value })} aria-label="Paper name" />
          <div class="small muted" style="padding-left:8px">{paper.kind === 'mains' ? 'Mains model,' : 'Advanced model,'} <input type="date" class="input" style="display:inline;width:auto;padding:2px 6px;font-size:13px;background:none;border-color:transparent" value={paper.date} onInput={(e) => upd({ date: e.target.value })} aria-label="Paper date" /></div>
        </div>
        {total && <div style="text-align:right"><div class="stat-v" style="font-size:20px">{fmtNum(total.score)}{total.max ? `/${total.max}` : ''}</div>{total.pct != null && <div class="small muted">{total.pct.toFixed(1)}%</div>}</div>}
      </div>
      <div class="score-grid">
        <span class="small muted" />
        <span class="small muted" style="text-align:center">Marks</span>
        <span />
        <span class="small muted" style="text-align:center">Out of</span>
        {SUBJECTS.map((s) => [
          <span key={s.key + 'l'} class="row" style="gap:6px;font-size:14px"><i class={`subj-dot dot-${s.key}`} />{s.short}</span>,
          <input key={s.key + 'v'} class="input" type="number" inputMode="decimal" value={paper.scores[s.key] ?? ''} onChange={(e) => setScore(s.key, e.target.value)} aria-label={`${s.name} marks`} />,
          <span key={s.key + 's'} class="muted">/</span>,
          <input key={s.key + 'm'} class="input" type="number" inputMode="decimal" value={paper.max[s.key] ?? ''} onChange={(e) => upd({ max: { ...paper.max, [s.key]: e.target.value === '' ? null : Number(e.target.value) } })} aria-label={`${s.name} maximum`} />,
        ])}
      </div>
      <div class="row" style="margin-bottom:10px">
        <label class="field grow" style="margin:0">Rank
          <input class="input" value={paper.rank} onInput={(e) => upd({ rank: e.target.value })} placeholder="e.g. 42 / 380" />
        </label>
      </div>
      <label class="field">Note
        <input class="input" value={paper.note} onInput={(e) => upd({ note: e.target.value })} placeholder="What went right or wrong" />
      </label>

      <div class="spread"><h3>Mistakes</h3>{!adding && <button class="link" onClick={() => setAdding(true)}>Log a mistake</button>}</div>
      {paper.mistakes.length === 0 && !adding && <p class="small muted" style="margin:6px 0 0">Log each lost question with its chapter. The Tests screen totals them into your weak chapters.</p>}
      {paper.mistakes.map((m) => (
        <div key={m.id} class="mistake">
          <i class={`subj-dot dot-${m.subj}`} style="margin-top:7px" />
          <div class="grow">
            <div>{m.chapter} <span class="muted">· −{m.marks}</span></div>
            <div class="small muted">{typeName(m.type)}{m.note ? `: ${m.note}` : ''}</div>
          </div>
          <button class="link" aria-label="Delete mistake" onClick={() => upd({ mistakes: paper.mistakes.filter((x) => x.id !== m.id) })}><Icon name="trash" size={17} /></button>
        </div>
      ))}
      {adding && <MistakeForm pt={pt} pts={pts} onCancel={() => setAdding(false)} onAdd={(m) => { upd({ mistakes: [...paper.mistakes, m] }); setAdding(false); }} />}
      {extra && <div style="margin-top:12px"><button class="btn danger small" onClick={() => S.deletePaper(pt.id, paper.id)}>Remove this paper</button></div>}
    </div>
  );
}

function MistakeForm({ pt, pts, onAdd, onCancel }) {
  const [subj, setSubj] = useState('m');
  const own = pt.syllabus[subj];
  const others = allChapters(pts, subj).filter((c) => !own.includes(c));
  const [chapter, setChapter] = useState(own[0]);
  const [type, setType] = useState('silly');
  const [marks, setMarks] = useState(4);
  const [note, setNote] = useState('');
  const pickSubj = (k) => { setSubj(k); setChapter(pt.syllabus[k][0]); };
  return (
    <div style="border-top:1px solid var(--line);padding-top:12px;margin-top:8px">
      <div class="chips" style="margin-bottom:12px">
        {SUBJECTS.map((s) => <button key={s.key} class={`chip ${subj === s.key ? 'on' : ''}`} onClick={() => pickSubj(s.key)}>{s.name}</button>)}
      </div>
      <label class="field">Chapter
        <select class="input" value={chapter} onChange={(e) => setChapter(e.target.value)}>
          <optgroup label={`${ptLabel(pt)} syllabus`}>{own.map((c) => <option key={c}>{c}</option>)}</optgroup>
          <optgroup label="Other chapters">{others.map((c) => <option key={c}>{c}</option>)}<option>Other</option></optgroup>
        </select>
      </label>
      <label class="field">What went wrong
        <select class="input" value={type} onChange={(e) => setType(e.target.value)}>
          {MISTAKE_TYPES.map((t) => <option key={t.key} value={t.key}>{t.name}</option>)}
        </select>
      </label>
      <div class="row">
        <label class="field" style="width:110px">Marks lost
          <input class="input" type="number" inputMode="decimal" value={marks} onInput={(e) => setMarks(e.target.value)} />
        </label>
        <label class="field grow">Note
          <input class="input" value={note} onInput={(e) => setNote(e.target.value)} placeholder="Q14, forgot sign of work" />
        </label>
      </div>
      <div class="row">
        <button class="btn ghost small" onClick={onCancel}>Cancel</button>
        <button class="btn small" onClick={() => onAdd({ id: S.uid(), subj, chapter, type, marks: Number(marks) || 0, note: note.trim() })}>Add mistake</button>
      </div>
    </div>
  );
}

export { SUBJ_NAME };
