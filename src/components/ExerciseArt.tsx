/** Original exercise illustrations built from the logo geometry: rounded limb segments, ringed measured joint and its angle arc. */
import type { ExerciseId, ViewMode } from '../engine/types';
import { arcPath } from './Logo';

type Pt = readonly [number, number];
interface Figure { head: Pt; segs: Array<[Pt, Pt]>; joint: Pt; a: Pt; b: Pt; ground: number; extra?: 'dumbbell' }

const SIDE: Record<ExerciseId, Figure> = {
  squat: (() => {
    const ankle: Pt = [86, 104], knee: Pt = [108, 78], hip: Pt = [72, 72], sh: Pt = [86, 38];
    return { head: [96, 23], segs: [[sh, hip], [hip, knee], [knee, ankle], [ankle, [101, 106]], [sh, [110, 50]], [[110, 50], [128, 50]]], joint: knee, a: hip, b: ankle, ground: 108 };
  })(),
  pushup: (() => {
    const ankle: Pt = [24, 96], hip: Pt = [72, 82], sh: Pt = [114, 70], el: Pt = [102, 89], wr: Pt = [118, 102];
    return { head: [132, 61], segs: [[ankle, hip], [hip, sh], [sh, el], [el, wr], [ankle, [18, 104]]], joint: el, a: sh, b: wr, ground: 106 };
  })(),
  curl: (() => {
    const ankle: Pt = [78, 104], knee: Pt = [79, 82], hip: Pt = [77, 60], sh: Pt = [80, 31], el: Pt = [82, 56], wr: Pt = [104, 40];
    return { head: [82, 16], segs: [[sh, hip], [hip, knee], [knee, ankle], [ankle, [92, 106]], [sh, el], [el, wr]], joint: el, a: sh, b: wr, ground: 108, extra: 'dumbbell' };
  })(),
};

/** Front view figures: symmetric stance; the left/right comparison is suggested by paired joints. */
const FRONT: Record<ExerciseId, Figure> = {
  squat: (() => {
    const lh: Pt = [68, 66], rh: Pt = [92, 66], lk: Pt = [56, 84], rk: Pt = [104, 84], la: Pt = [62, 104], ra: Pt = [98, 104];
    const ls: Pt = [62, 36], rs: Pt = [98, 36];
    return { head: [80, 20], segs: [[ls, rs], [ls, lh], [rs, rh], [lh, rh], [lh, lk], [lk, la], [rh, rk], [rk, ra], [ls, [68, 56]], [rs, [92, 56]]], joint: rk, a: rh, b: ra, ground: 108 };
  })(),
  pushup: (() => {
    const ls: Pt = [58, 60], rs: Pt = [102, 60], le: Pt = [44, 80], re: Pt = [116, 80], lw: Pt = [52, 102], rw: Pt = [108, 102];
    return { head: [80, 50], segs: [[ls, rs], [ls, le], [le, lw], [rs, re], [re, rw], [[70, 62], [70, 86]], [[90, 62], [90, 86]]], joint: re, a: rs, b: rw, ground: 106 };
  })(),
  curl: (() => {
    const ls: Pt = [62, 32], rs: Pt = [98, 32], le: Pt = [58, 58], re: Pt = [102, 58], lw: Pt = [58, 36], rw: Pt = [102, 36];
    return { head: [80, 16], segs: [[ls, rs], [ls, [68, 62]], [rs, [92, 62]], [[68, 62], [92, 62]], [[70, 62], [68, 104]], [[90, 62], [92, 104]], [ls, le], [le, lw], [rs, re], [re, rw]], joint: re, a: rs, b: rw, ground: 108 };
  })(),
};

export function ExerciseArt({ exercise, view = 'side', size = 120, active }: { exercise: ExerciseId; view?: ViewMode; size?: number; active?: boolean }) {
  const f = (view === 'front' ? FRONT : SIDE)[exercise];
  const [jx, jy] = f.joint;
  const a0 = Math.atan2(f.a[1] - jy, f.a[0] - jx), a1 = Math.atan2(f.b[1] - jy, f.b[0] - jx);
  const r = 13;
  const wedge = `M${jx} ${jy}L${(jx + r * Math.cos(a0)).toFixed(2)} ${(jy + r * Math.sin(a0)).toFixed(2)}${arcPath(jx, jy, r, a0, a1).replace(/^M[^A]+/, '')}Z`;
  return (
    <svg className="exercise-art" width={size} height={size * 0.75} viewBox="0 0 160 120" aria-hidden="true" focusable="false">
      <line x1="10" x2="150" y1={f.ground} y2={f.ground} stroke="var(--line-strong)" strokeWidth="2" strokeLinecap="round" />
      <path d={wedge} fill="var(--jade)" opacity={active ? 0.16 : 0.1} />
      <path d={arcPath(jx, jy, r, a0, a1)} fill="none" stroke="var(--jade)" strokeWidth="2.4" strokeLinecap="round" />
      <g stroke="var(--ink)" strokeWidth="7" strokeLinecap="round" strokeLinejoin="round" fill="none">
        {f.segs.map(([p, q], i) => <line key={i} x1={p[0]} y1={p[1]} x2={q[0]} y2={q[1]} />)}
      </g>
      {f.extra === 'dumbbell' && (
        <g stroke="var(--ink-2)" strokeLinecap="round">
          <line x1="104" y1="31" x2="104" y2="49" strokeWidth="4" />
          <line x1="100" y1="31" x2="108" y2="31" strokeWidth="6" />
          <line x1="100" y1="49" x2="108" y2="49" strokeWidth="6" />
        </g>
      )}
      <circle cx={f.head[0]} cy={f.head[1]} r="9.5" fill="var(--ink)" />
      <line x1={f.a[0]} y1={f.a[1]} x2={jx} y2={jy} stroke="var(--jade)" strokeWidth="7" strokeLinecap="round" />
      <line x1={jx} y1={jy} x2={f.b[0]} y2={f.b[1]} stroke="var(--jade)" strokeWidth="7" strokeLinecap="round" />
      <circle cx={jx} cy={jy} r="6.5" fill="var(--jade)" stroke="var(--surface)" strokeWidth="3" />
    </svg>
  );
}
