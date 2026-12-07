import { useEffect, useState } from 'preact/hooks';
import * as S from './store.js';
import { SUBJECTS, STAGES } from './seed.js';
import { Icon, Sheet } from './ui.jsx';
import { scheduleFocusEnd, haptic } from './native.js';
import { sfx } from './sfx.js';
import { Planner } from './Planner.jsx';
import { TimeDial } from './Dial.jsx';

const SUBTABS = [{ key: 'plan', name: 'Plan' }, { key: 'focus', name: 'Focus' }, { key: 'backlog', name: 'Backlog' }];

export function StudyScreen({ state, sub = 'plan', setSub }) {
  const startFromBlock = (b, minutes) => {
    S.startFocus(minutes, b.title, b.subj || 'm');
    scheduleFocusEnd({ start: Date.now(), minutes, kind: 'focus' });
    sfx.tick(); haptic('light');
    setSub('focus');
  };
  return (
    <>
      <div class="seg" role="tablist">
        {SUBTABS.map((t) => <button key={t.key} class={sub === t.key ? 'on' : ''} role="tab" aria-selected={sub === t.key} onClick={() => { sfx.whoosh(); setSub(t.key); }}>{t.name}</button>)}
      </div>
      <div class="sub-pane" key={sub}>
        {sub === 'plan' && <Planner state={state} onFocus={startFromBlock} />}
        {sub === 'focus' && <Focus state={state} />}
        {sub === 'backlog' && <Backlog state={state} />}
      </div>
    </>
  );
}

function Focus({ state }) {
  const run = state.focus.running;
  const [, tick] = useState(0);
  const [mins, setMins] = useState(state.settings.focusMinutes || 50);
  const [brkMins, setBrkMins] = useState(state.settings.breakMinutes || 10);
  const [mode, setMode] = useState('focus'); // which length the dial is setting
  const [subj, setSubj] = useState('m');

  useEffect(() => {
    if (!run) return;
    const t = setInterval(() => tick((n) => n + 1), 1000);
    return () => clearInterval(t);
  }, [run]);

  const remaining = run ? Math.max(0, run.start + run.minutes * 60000 - Date.now()) : mins * 60000;
  useEffect(() => {
    if (run && remaining <= 0) {
      S.stopFocus(true);
      scheduleFocusEnd(null);
    }
  }, [run, remaining <= 0]);

  const mm = Math.floor(remaining / 60000);
  const ss = Math.floor((remaining % 60000) / 1000);
  const total = run ? run.minutes * 60000 : mins * 60000;
  const frac = run ? 1 - remaining / total : 0;
  const R = 100, C = 2 * Math.PI * R;
  const ringColor = run?.kind === 'break' ? 'var(--xp)' : `var(--s-${run?.subj || subj})`;

  const today = S.today();
  const todayMin = state.focus.sessions.filter((x) => x.day === today).reduce((a, x) => a + x.min, 0);
  const bySubj = SUBJECTS.map((s) => ({ ...s, min: state.focus.sessions.filter((x) => x.day === today && x.subj === s.key).reduce((a, x) => a + x.min, 0) }));

  const start = () => {
    sfx.tick(); haptic('light');
    S.setSetting('focusMinutes', mins);
    S.startFocus(mins, SUBJECTS.find((s) => s.key === subj).name, subj);
    scheduleFocusEnd({ start: Date.now(), minutes: mins, kind: 'focus' });
  };
  const brk = () => {
    const b = brkMins;
    sfx.tick(); haptic('light');
    S.setSetting('breakMinutes', b);
    S.startBreak(b);
    scheduleFocusEnd({ start: Date.now(), minutes: b, kind: 'break' });
  };

  return (
    <div class="section">
      <div class="card timer">
        {run ? (
          <div class="ring">
            <svg viewBox="0 0 220 220" width="220" height="220" aria-hidden="true">
              <circle cx="110" cy="110" r={R} fill="none" stroke="rgba(255,255,255,.06)" stroke-width="5" />
              <circle class="arc" cx="110" cy="110" r={R} fill="none" stroke={ringColor} stroke-width="5" stroke-linecap="round" stroke-dasharray={C} stroke-dashoffset={C * (1 - frac)} style={`transition:stroke-dashoffset 1s linear;--ring:${ringColor}`} />
            </svg>
            <div>
              <div class="timer-face">{mm >= 60 ? `${Math.floor(mm / 60)}:${String(mm % 60).padStart(2, '0')}:${String(ss).padStart(2, '0')}` : `${String(mm).padStart(2, '0')}:${String(ss).padStart(2, '0')}`}</div>
              <div class="small muted" style="margin-top:6px">{run.kind === 'break' ? 'Break' : run.label}</div>
            </div>
          </div>
        ) : (
          <>
            <div class="dial-mode">
              <button class={mode === 'focus' ? 'on' : ''} onClick={() => setMode('focus')}>Focus <b>{mins}m</b></button>
              <button class={mode === 'break' ? 'on brk' : ''} onClick={() => setMode('break')}>Break <b>{brkMins}m</b></button>
            </div>
            {mode === 'focus'
              ? <TimeDial key="f" value={mins} onChange={setMins} min={5} max={180} color={`var(--s-${subj})`} label="Focus length" />
              : <TimeDial key="b" value={brkMins} onChange={setBrkMins} min={1} max={60} color="var(--xp)" label="Break length" />}
            <p class="small muted dial-hint">Wind the knob round. One turn is an hour.</p>
          </>
        )}

        {!run && (
          <>
            {mode === 'focus' && (
              <div class="chips" style="justify-content:center;margin:6px 0 14px">
                {SUBJECTS.map((s) => <button key={s.key} class={`chip ${subj === s.key ? 'on' : ''}`} onClick={() => setSubj(s.key)}>{s.name}</button>)}
              </div>
            )}
            <div class="row" style="justify-content:center;margin-top:4px">
              {mode === 'focus'
                ? <button class="btn" onClick={start}>Start {mins >= 60 ? `${Math.floor(mins / 60)}h ${mins % 60 ? `${mins % 60}m ` : ''}` : `${mins} min `}focus</button>
                : <button class="btn" onClick={brk}>Start {brkMins} min break</button>}
            </div>
          </>
        )}
        {run && (
          <div class="row" style="justify-content:center;margin-top:12px">
            <button class="btn ghost" onClick={() => { S.stopFocus(false); scheduleFocusEnd(null); }}>{run.kind === 'break' ? 'End break' : 'Stop and log'}</button>
          </div>
        )}
        <p class="small muted" style="margin:14px 0 0">
          {todayMin ? `${Math.floor(todayMin / 60)}h ${todayMin % 60}m focused today: ${bySubj.filter((s) => s.min).map((s) => `${s.name} ${s.min}m`).join(', ')}` : 'Each 25 minutes of focus pays like an easy task. Keeps running if you switch apps.'}
        </p>
      </div>
    </div>
  );
}

function Backlog({ state }) {
  const [adding, setAdding] = useState(false);
  const [filter, setFilter] = useState('all');
  const items = state.backlog.filter((b) => filter === 'all' || b.subj === filter);
  const stagesDone = state.backlog.reduce((a, b) => a + Object.values(b.stages).filter(Boolean).length, 0);
  const stagesAll = state.backlog.length * STAGES.length;
  const cleared = state.backlog.filter((b) => Object.values(b.stages).every(Boolean)).length;

  return (
    <div class="section">
      <div class="section-head">
        <h2>Backlog</h2>
        <button class="link" onClick={() => setAdding(true)}>Add chapter</button>
      </div>
      {state.backlog.length > 0 && (
        <p class="small muted" style="margin:-4px 0 10px">{cleared} of {state.backlog.length} chapters cleared</p>
      )}
      <div class="chips" style="margin-bottom:10px">
        <button class={`chip ${filter === 'all' ? 'on' : ''}`} onClick={() => setFilter('all')}>All</button>
        {SUBJECTS.map((s) => <button key={s.key} class={`chip ${filter === s.key ? 'on' : ''}`} onClick={() => setFilter(s.key)}>{s.name}</button>)}
      </div>
      <div class="card">
        {items.length === 0 && <p class="muted small" style="margin:0">Nothing here. Add a chapter you still need to finish.</p>}
        {items.map((b) => (
          <div key={b.id} class="bl">
            <i class={`subj-dot dot-${b.subj}`} />
            <span class="grow" style={Object.values(b.stages).every(Boolean) ? 'color:var(--muted);text-decoration:line-through' : ''}>{b.chapter}</span>
            {STAGES.map((st) => (
              <button key={st.key} class={`stage ${b.stages[st.key] ? 'on' : ''}`} aria-pressed={b.stages[st.key]} onClick={() => S.toggleStage(b.id, st.key)}>{st.name}</button>
            ))}
          </div>
        ))}
        {stagesAll > 0 && <div class="progress-line"><div style={`width:${(stagesDone / stagesAll) * 100}%`} /></div>}
      </div>
      {adding && <AddChapter onClose={() => setAdding(false)} items={state.backlog} />}
    </div>
  );
}

function AddChapter({ onClose, items }) {
  const [subj, setSubj] = useState('m');
  const [name, setName] = useState('');
  const [mode, setMode] = useState('add');
  return (
    <Sheet title={mode === 'add' ? 'Add backlog chapter' : 'Remove chapters'} onClose={onClose}
      actions={mode === 'add' ? <><button class="btn ghost" onClick={() => setMode('remove')}>Remove instead</button><button class="btn" disabled={!name.trim()} onClick={() => { S.addBacklog(subj, name.trim()); onClose(); }}>Add</button></> : null}>
      {mode === 'add' ? (
        <>
          <div class="chips" style="margin-bottom:14px">
            {SUBJECTS.map((s) => <button key={s.key} class={`chip ${subj === s.key ? 'on' : ''}`} onClick={() => setSubj(s.key)}>{s.name}</button>)}
          </div>
          <label class="field">Chapter
            <input class="input" value={name} onInput={(e) => setName(e.target.value)} placeholder="Rotation" autoFocus />
          </label>
          <p class="small muted" style="margin:0 0 8px">Each stage you tick (theory, practice, PYQs) pays like a hard task. Clearing all three pays double on the last one.</p>
        </>
      ) : (
        items.map((b) => (
          <div key={b.id} class="bl">
            <i class={`subj-dot dot-${b.subj}`} /><span class="grow">{b.chapter}</span>
            <button class="link" aria-label={`Remove ${b.chapter}`} onClick={() => S.deleteBacklog(b.id)}><Icon name="trash" size={18} /></button>
          </div>
        ))
      )}
    </Sheet>
  );
}
