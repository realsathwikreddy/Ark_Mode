import { useRef, useState } from 'preact/hooks';
import { haptic } from './native.js';
import { sfx } from './sfx.js';

// The focus-time dial: grab the glowing knob and wind it round like a kitchen timer.
// One full turn is 60 minutes; keep winding for more. Every finished hour lights an outer orbit.
// Clicks under your finger every 5 minutes, a chime at each hour. Mouse wheel and arrow keys work too.
const SIZE = 280, C = SIZE / 2, R = 104;
const pad = (n) => String(n).padStart(2, '0');

export function TimeDial({ value, onChange, min = 5, max = 180, color = 'var(--cy)', label = 'Focus length' }) {
  const [drag, setDrag] = useState(false);
  const svg = useRef(null);
  const last = useRef(null); // previous pointer angle while dragging
  const acc = useRef(value); // unrounded minutes while dragging

  const set = (m) => {
    const v = Math.max(min, Math.min(max, Math.round(m)));
    if (v !== value) {
      if (Math.floor(v / 60) !== Math.floor(value / 60)) { haptic('medium'); sfx.tick(); }
      else if (Math.floor(v / 5) !== Math.floor(value / 5)) haptic('light');
      onChange(v);
    }
  };
  const angleOf = (e) => {
    const r = svg.current.getBoundingClientRect();
    const x = e.clientX - (r.left + r.width / 2), y = e.clientY - (r.top + r.height / 2);
    return Math.atan2(x, -y); // 0 at 12 o'clock, clockwise positive
  };
  const down = (e) => {
    e.preventDefault();
    svg.current.setPointerCapture?.(e.pointerId);
    setDrag(true);
    last.current = angleOf(e);
    acc.current = value;
    // tapping the ring away from the knob jumps there (within the current hour)
    const a = (last.current + 2 * Math.PI) % (2 * Math.PI);
    const within = (a / (2 * Math.PI)) * 60;
    const knob = value % 60 || (value >= 60 ? 60 : 0);
    if (Math.abs(within - knob) > 6 && Math.abs(within - knob) < 54) {
      const hour = Math.floor((value - 0.001) / 60) * 60;
      acc.current = hour + within;
      set(acc.current);
    }
  };
  const move = (e) => {
    if (!drag || last.current == null) return;
    const a = angleOf(e);
    let d = a - last.current;
    if (d > Math.PI) d -= 2 * Math.PI;
    if (d < -Math.PI) d += 2 * Math.PI;
    last.current = a;
    acc.current = Math.max(min, Math.min(max, acc.current + (d / (2 * Math.PI)) * 60));
    set(acc.current);
  };
  const up = () => { setDrag(false); last.current = null; };
  const key = (e) => {
    const step = { ArrowUp: 1, ArrowRight: 1, ArrowDown: -1, ArrowLeft: -1, PageUp: 5, PageDown: -5 }[e.key];
    if (step) { e.preventDefault(); set(value + step); }
  };
  const wheel = (e) => { e.preventDefault(); set(value + (e.deltaY < 0 ? 1 : -1)); };

  const laps = Math.floor(value / 60);
  const part = value % 60;
  const showFull = part === 0 && value > 0;
  const frac = showFull ? 1 : part / 60;
  const ang = frac * 2 * Math.PI;
  const kx = C + R * Math.sin(ang), ky = C - R * Math.cos(ang);
  const circ = 2 * Math.PI * R;
  const ends = new Date(Date.now() + value * 60000).toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit', hour12: true }).replace(/\s?([ap])\.?m\.?/i, (_, x) => ` ${x.toUpperCase()}M`);
  const hrs = Math.floor(value / 60), mins = value % 60;

  return (
    <div class={`dial no-swipe ${drag ? 'dragging' : ''}`} style={`--dial:${color}`}>
      <svg ref={svg} viewBox={`0 0 ${SIZE} ${SIZE}`} width={SIZE} height={SIZE} role="slider" tabindex="0"
        aria-label={label} aria-valuemin={min} aria-valuemax={max} aria-valuenow={value} aria-valuetext={`${value} minutes`}
        onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up} onKeyDown={key} onWheel={wheel}>
        <defs>
          <linearGradient id="dialGrad" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0" stop-color="var(--dial)" />
            <stop offset="1" stop-color="var(--mg)" />
          </linearGradient>
          <filter id="dialGlow" x="-30%" y="-30%" width="160%" height="160%"><feGaussianBlur stdDeviation="4" /></filter>
        </defs>

        {/* finished hours orbit outside the dial */}
        {Array.from({ length: Math.ceil(max / 60) }, (_, i) => {
          const rr = R + 22 + i * 9;
          const on = i < laps && !(showFull && i === laps - 1);
          return <circle key={i} class={`dial-orbit ${on ? 'on' : ''}`} cx={C} cy={C} r={rr} />;
        })}

        {/* minute ticks */}
        {Array.from({ length: 60 }, (_, i) => {
          const a = (i / 60) * 2 * Math.PI, major = i % 5 === 0;
          const r1 = R - 16, r2 = R - (major ? 26 : 21);
          const lit = i < Math.round(frac * 60) || showFull;
          return <line key={i} class={`dial-tick ${major ? 'major' : ''} ${lit ? 'lit' : ''}`} x1={C + r1 * Math.sin(a)} y1={C - r1 * Math.cos(a)} x2={C + r2 * Math.sin(a)} y2={C - r2 * Math.cos(a)} />;
        })}
        {[0, 15, 30, 45].map((m) => {
          const a = (m / 60) * 2 * Math.PI, r = R - 38;
          return <text key={m} class="dial-num" x={C + r * Math.sin(a)} y={C - r * Math.cos(a) + 4} text-anchor="middle">{m}</text>;
        })}

        {/* track and the wound-up arc */}
        <circle cx={C} cy={C} r={R} class="dial-track" />
        <circle cx={C} cy={C} r={R} class="dial-arc glow" stroke="url(#dialGrad)" filter="url(#dialGlow)" stroke-dasharray={circ} stroke-dashoffset={circ * (1 - frac)} transform={`rotate(-90 ${C} ${C})`} />
        <circle cx={C} cy={C} r={R} class="dial-arc" stroke="url(#dialGrad)" stroke-dasharray={circ} stroke-dashoffset={circ * (1 - frac)} transform={`rotate(-90 ${C} ${C})`} />

        {/* the knob */}
        <g class="dial-knob" transform={`translate(${kx} ${ky})`}>
          <circle r="22" class="knob-halo" />
          <circle r="13" class="knob-core" />
          <path d="M-4 -3.5h8M-4 0h8M-4 3.5h8" class="knob-grip" transform={`rotate(${(ang * 180) / Math.PI})`} />
        </g>
        <circle cx={C} cy={C} r={R + 30} fill="transparent" class="dial-hit" />
      </svg>
      <div class="dial-center" aria-hidden="true">
        <div class="dial-big">{hrs > 0 ? <>{hrs}<small>h</small>{pad(mins)}</> : mins}<small>{hrs > 0 ? '' : 'min'}</small></div>
        <div class="dial-sub">done by {ends}</div>
      </div>
    </div>
  );
}
