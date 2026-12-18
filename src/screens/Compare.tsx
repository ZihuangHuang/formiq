import { useEffect, useId, useMemo, useState } from 'react';
import { useApp } from '../app/context';
import type { Session } from '../app/session';
import { loadSession } from '../app/storage';
import type { Rep } from '../engine/types';
import { useI18n } from '../i18n';
import { Icon } from '../components/Icon';
import { Plot, type PlotLine } from '../components/Plot';
import { Button, IconButton, Notice, Segmented, TopBar } from '../components/ui';
import type { Playback } from '../player/playback';
import { Scrubber } from '../player/Scrubber';
import { Stage } from '../player/Stage';
import { Transport } from '../player/Transport';
import { useMedia, type Media } from '../player/useMedia';
import { EX_NAME } from './Home';
import { phaseNames } from './resultText';

type Align = 'start' | 'turn';
type Mode = 'elapsed' | 'normalized';

/** Piecewise-linear time map through matching key points, slope 1 outside them. */
export function makeMap(from: number[], to: number[]): (t: number) => number {
  return (t: number) => {
    const n = from.length;
    if (t <= (from[0] as number)) return (to[0] as number) + (t - (from[0] as number));
    for (let i = 0; i < n - 1; i++) {
      const a = from[i] as number, b = from[i + 1] as number;
      if (t <= b) {
        const u = b > a ? (t - a) / (b - a) : 0;
        return (to[i] as number) + u * ((to[i + 1] as number) - (to[i] as number));
      }
    }
    return (to[n - 1] as number) + (t - (from[n - 1] as number));
  };
}

export function compareMaps(rA: Rep, rB: Rep, align: Align, mode: Mode, offset: number) {
  if (mode === 'normalized') {
    const kA = [rA.start, rA.turn, rA.end], kB = [rB.start + offset, rB.turn + offset, rB.end + offset];
    return { aToB: makeMap(kA, kB), bToA: makeMap(kB, kA) };
  }
  const shift = (align === 'start' ? rB.start - rA.start : rB.turn - rA.turn) + offset;
  return { aToB: (t: number) => t + shift, bToA: (t: number) => t - shift };
}

/** Rep progress: 0 at start, 1 at the turnaround, 2 at the end. */
export function progressOf(r: Rep, t: number): number {
  if (t <= r.turn) return (t - r.start) / Math.max(0.01, r.turn - r.start);
  return 1 + (t - r.turn) / Math.max(0.01, r.end - r.turn);
}

function useResolved(id: string): Session | null | undefined {
  const app = useApp();
  const [s, setS] = useState<Session | null | undefined>(() => app.getSession(id));
  useEffect(() => {
    if (s) return;
    let alive = true;
    loadSession(id).then((x) => { if (!alive) return; if (x) app.putSession(x); setS(x ?? null); }).catch(() => alive && setS(null));
    return () => { alive = false; };
  }, [id, s, app]);
  return s;
}

export function Compare({ a, b }: { a: string; b: string }) {
  const app = useApp();
  const i18n = useI18n();
  const { t, n } = i18n;
  const sa = useResolved(a);
  const sb = useResolved(b);
  const mA = useMedia(sa);
  const mB = useMedia(sb);
  const [repA, setRepA] = useState(1);
  const [repB, setRepB] = useState(1);
  const [align, setAlign] = useState<Align>('start');
  const [mode, setMode] = useState<Mode>('normalized');
  const [offset, setOffset] = useState(0);
  const [layout, setLayout] = useState<'stack' | 'side'>(() => (window.innerWidth >= 720 ? 'side' : 'stack'));
  const idA = useId(), idB = useId(), idOff = useId();

  const rA = sa?.result.reps.find((r) => r.n === repA) ?? sa?.result.reps[0];
  const rB = sb?.result.reps.find((r) => r.n === repB) ?? sb?.result.reps[0];
  const vidA = !!mA?.video, vidB = !!mB?.video;
  // The master clock is a side with video (A preferred); the other follows it.
  const masterIsA = vidA || !vidB;
  const master: Media | null = masterIsA ? mA : mB;
  const slave: Media | null = masterIsA ? (vidB ? mB : null) : (vidA ? mA : null);
  const maps = useMemo(() => (rA && rB ? compareMaps(rA, rB, align, mode, offset) : null), [rA, rB, align, mode, offset]);
  const mRep = masterIsA ? rA : rB;
  const win: [number, number] | null = mRep ? [Math.max(0, mRep.start - 0.4), mRep.end + 0.4] : null;

  // Linked playback.
  useEffect(() => {
    const M = master?.playback, S = slave?.playback;
    if (!M || !maps || !win) return;
    const toS = masterIsA ? maps.aToB : maps.bToA;
    const slope = (x: number) => (toS(x + 0.02) - toS(x - 0.02)) / 0.04;
    M.pause();
    M.seek(win[0]);
    const offF = M.onFrame((x) => {
      if (!M.paused() && x >= win[1]) { M.seek(win[0]); return; }
      if (!S) return;
      const target = toS(x);
      if (M.paused()) { S.pause(); S.seek(target); return; }
      if (target < 0 || target > S.duration()) { S.pause(); S.seek(Math.max(0, Math.min(S.duration(), target))); return; }
      const rate = Math.max(0.1, Math.min(4, M.rate() * slope(x)));
      if (Math.abs(S.rate() - rate) > 0.02) S.setRate(rate);
      if (S.paused()) S.play();
      if (Math.abs(S.time() - target) > 0.15) S.seek(target);
    });
    const offS = M.onState(() => { if (S && M.paused()) { S.pause(); S.seek(toS(M.time())); } });
    return () => { offF(); offS(); S?.pause(); };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [master, slave, maps, masterIsA, win?.[0], win?.[1]]);

  if (sa === undefined || sb === undefined) {
    return <div className="screen"><TopBar title={t('compareTitle')} onBack={() => app.back()} /><div className="pad"><p>{t('loading')}</p></div></div>;
  }
  if (!sa || !sb || !rA || !rB) {
    return (
      <div className="screen">
        <TopBar title={t('compareTitle')} onBack={() => app.back()} />
        <div className="pad"><Notice tone="warn">{t('compareNeedAnother')}</Notice></div>
      </div>
    );
  }

  const deg = sa.result.unit === 'deg';
  const [p1, p2] = phaseNames(sa.exercise, i18n);
  const val = (v: number) => (deg ? `${n(v)}°` : `${n(v * 100)}%`);
  const signed = (v: number, digits = 0, unit = '') => `${v > 0 ? '+' : v < 0 ? '−' : '±'}${n(Math.abs(v), digits)}${unit}`;
  const rows: Array<{ label: string; a: string; b: string; d: string }> = [
    { label: t('compareCountRow'), a: n(sa.result.counts.total), b: n(sb.result.counts.total), d: signed(sb.result.counts.total - sa.result.counts.total) },
  ];
  if (deg) {
    rows.push({ label: t('colMin'), a: val(rA.min), b: val(rB.min), d: signed(rB.min - rA.min, 0, '°') });
    rows.push({ label: t('colRange'), a: val(rA.range), b: val(rB.range), d: signed(rB.range - rA.range, 0, '°') });
  } else {
    rows.push({ label: t('colDepth'), a: val(rA.range), b: val(rB.range), d: signed((rB.range - rA.range) * 100, 0, '%') });
  }
  rows.push({ label: t('colPhase1', { p: p1 }), a: `${n(rA.phase1, 1)} ${t('unitSec')}`, b: `${n(rB.phase1, 1)} ${t('unitSec')}`, d: signed(rB.phase1 - rA.phase1, 1, ` ${t('unitSec')}`) });
  rows.push({ label: t('colPhase2', { p: p2 }), a: `${n(rA.phase2, 1)} ${t('unitSec')}`, b: `${n(rB.phase2, 1)} ${t('unitSec')}`, d: signed(rB.phase2 - rA.phase2, 1, ` ${t('unitSec')}`) });
  if (deg) {
    const sp = (v: number | null) => (v === null ? t('notAvailable') : `${n(Math.abs(v))}${t('unitDegPerSec')}`);
    const sd = (x: number | null, y: number | null) => (x === null || y === null ? t('notAvailable') : signed(Math.abs(y) - Math.abs(x), 0, t('unitDegPerSec')));
    rows.push({ label: t('colSpeed1', { p: p1 }), a: sp(rA.speed1), b: sp(rB.speed1), d: sd(rA.speed1, rB.speed1) });
    rows.push({ label: t('colSpeed2', { p: p2 }), a: sp(rA.speed2), b: sp(rB.speed2), d: sd(rA.speed2, rB.speed2) });
  }

  // Overlaid curves in A's frame.
  const serA = sa.result.series.find((s) => s.source === rA.source) ?? sa.result.series[sa.result.main];
  const serB = sb.result.series.find((s) => s.source === rB.source) ?? sb.result.series[sb.result.main];
  const xA = (time: number) => (mode === 'normalized' ? progressOf(rA, time) : time - (align === 'start' ? rA.start : rA.turn));
  const xB = (time: number) => (mode === 'normalized' ? progressOf(rB, time - offset) : time - offset - (align === 'start' ? rB.start : rB.turn));
  const lineFor = (ser: typeof serA, r: Rep, xf: (t: number) => number, color: string, dash?: string): PlotLine | null => {
    if (!ser) return null;
    const xs: number[] = [], ys: number[] = [];
    for (let i = 0; i < ser.t.length; i++) {
      const time = ser.t[i] as number;
      if (time < r.start - 0.6 || time > r.end + 0.6) continue;
      xs.push(xf(time));
      ys.push(deg ? (ser.smooth[i] as number) : (ser.smooth[i] as number) * 100);
    }
    return { x: xs, y: ys, color, dash, label: '', width: 3 };
  };
  const lines = [lineFor(serA, rA, xA, 'var(--jade)'), lineFor(serB, rB, xB, 'var(--ink)', '7 5')].filter(Boolean) as PlotLine[];
  const xDomain: [number, number] = mode === 'normalized' ? [-0.2, 2.2] : [Math.min(xA(rA.start), xB(rB.start + offset)) - 0.3, Math.max(xA(rA.end), xB(rB.end + offset)) + 0.3];
  let lo = Infinity, hi = -Infinity;
  for (const l of lines) for (let i = 0; i < l.y.length; i++) { const v = l.y[i] as number; if (Number.isFinite(v)) { lo = Math.min(lo, v); hi = Math.max(hi, v); } }
  const y0 = deg ? Math.max(0, Math.floor((Number.isFinite(lo) ? lo : 60) / 30) * 30) : 0;
  const y1 = deg ? 180 : Math.ceil((Number.isFinite(hi) ? hi : 50) / 10) * 10 + 10;
  const yTicks: number[] = [];
  for (let v = y0; v <= y1; v += deg ? 30 : 10) yTicks.push(v);
  const masterX = (time: number) => (masterIsA ? xA(time) : xB(time));

  const stagePanel = (s: Session, m: Media | null, label: string, r: Rep) => (
    <div className="compare-pane">
      <div className="compare-pane-head">
        <span className="compare-tag">{label}</span>
        <span className="compare-date">{i18n.date(s.createdAt)}</span>
      </div>
      {m && m.video ? (
        <Stage media={m} result={s.result} toggles={{ joints: true, angles: true }} analysed={s.analysedSeconds} />
      ) : (
        <div className="compare-nodata">
          <Icon name="info" size={24} />
          <p>{t('compareNoVideo')}</p>
          <p className="num">{t('repN', { n: r.n })} · {deg ? `${n(r.min)}°` : `${n(r.range * 100)}%`}</p>
        </div>
      )}
    </div>
  );

  const repSelect = (id: string, label: string, s: Session, value: number, set: (v: number) => void) => (
    <div className="field">
      <label htmlFor={id}>{label}</label>
      <select id={id} value={value} onChange={(e) => set(Number(e.target.value))}>
        {s.result.reps.map((r) => <option key={r.n} value={r.n}>{t('repN', { n: r.n })} · {deg ? `${n(r.min)}°` : `${n(r.range * 100)}%`}</option>)}
      </select>
    </div>
  );

  const anyVideo = vidA || vidB;
  const pb: Playback | null = master?.playback ?? null;

  return (
    <div className="screen compare">
      <TopBar
        title={`${t('compareTitle')} · ${t(EX_NAME[sa.exercise])}`}
        onBack={() => app.back()}
        right={anyVideo ? <IconButton icon="compare" variant="light" label={layout === 'side' ? t('compareStacked') : t('compareSideBySide')} onClick={() => setLayout(layout === 'side' ? 'stack' : 'side')} /> : undefined}
      />
      <section className={`compare-stage on-stage is-${layout}`}>
        <div className="compare-panes">
          {stagePanel(sa, mA, t('compareA'), rA)}
          {stagePanel(sb, mB, t('compareB'), rB)}
        </div>
        {anyVideo && pb && win && (
          <div className="stage-controls">
            <Scrubber playback={pb} duration={pb.duration()} analysed={pb.duration()} reps={[]} selected={null} start={win[0]} end={win[1]}
              stepFrame={(d) => pb.seek(pb.time() + d / 30)} />
            <Transport playback={pb} onStep={(d) => pb.seek(pb.time() + d / 30)} hasReps compact />
          </div>
        )}
      </section>

      <div className="pad stack compare-body">
        {(!vidA || !vidB) && <Notice tone="info">{t('compareNoVideo')}</Notice>}
        <div className="compare-controls card">
          <div className="field-row">
            {repSelect(idA, t('compareRepA'), sa, rA.n, (v) => { setRepA(v); setOffset(0); })}
            {repSelect(idB, t('compareRepB'), sb, rB.n, (v) => { setRepB(v); setOffset(0); })}
          </div>
          <Segmented label={t('compareTimeMode')} value={mode} onChange={setMode}
            options={[{ value: 'normalized', label: t('compareNormalized') }, { value: 'elapsed', label: t('compareElapsed') }]} />
          {mode === 'normalized' ? <p className="muted small">{t('compareNormalizedHint')}</p> : (
            <Segmented label={t('compareAlign')} value={align} onChange={setAlign}
              options={[{ value: 'start', label: t('compareAlignStart') }, { value: 'turn', label: t('compareAlignTurn') }]} />
          )}
          <div className="field">
            <label htmlFor={idOff}>{t('compareOffset')} <span className="num muted">{t('compareOffsetValue', { v: (offset > 0 ? '+' : '') + n(offset, 2) })}</span></label>
            <div className="offset-row">
              <IconButton icon="back" variant="light" label={`${t('compareOffset')} −0.02`} onClick={() => setOffset((o) => Math.max(-1, +(o - 0.02).toFixed(2)))} />
              <input id={idOff} type="range" min={-1} max={1} step={0.02} value={offset} onChange={(e) => setOffset(Number(e.target.value))} />
              <IconButton icon="chevronRight" variant="light" label={`${t('compareOffset')} +0.02`} onClick={() => setOffset((o) => Math.min(1, +(o + 0.02).toFixed(2)))} />
            </div>
          </div>
        </div>

        <section className="card">
          <h2 className="card-title">{sa.result.view === 'front' ? t('plotTitleFront') : t('plotTitle', { joint: t(sa.exercise === 'squat' ? 'measuredJointSquat' : 'measuredJointArm') })}</h2>
          <ul className="legend">
            <li><svg width="28" height="8" aria-hidden="true"><line x1="2" x2="26" y1="4" y2="4" stroke="var(--jade)" strokeWidth="3" strokeLinecap="round" /></svg>{t('compareA')} · {i18n.date(sa.createdAt, false)}</li>
            <li><svg width="28" height="8" aria-hidden="true"><line x1="2" x2="26" y1="4" y2="4" stroke="var(--ink)" strokeWidth="3" strokeDasharray="7 5" strokeLinecap="round" /></svg>{t('compareB')} · {i18n.date(sb.createdAt, false)}</li>
          </ul>
          <Plot
            lines={lines}
            xDomain={xDomain}
            yDomain={[y0, y1]}
            yTicks={yTicks}
            xTicks={mode === 'normalized' ? [0, 1, 2] : undefined}
            fmtY={(v) => (deg ? `${v}°` : `${v}%`)}
            fmtX={(v) => (mode === 'normalized' ? [t('progStart'), t('progTurn'), t('progEnd')][Math.round(v)] ?? '' : n(v, 1))}
            ariaLabel={t('compareTitle')}
            playhead={pb && anyVideo ? (cb) => pb.onFrame((x) => cb(masterX(x))) : undefined}
            xLabel={mode === 'normalized' ? undefined : t('unitSec')}
          />
        </section>

        <section className="card">
          <div className="table-wrap" role="region" tabIndex={0} aria-label={t('compareDiff')}>
            <table className="rep-table num compare-table">
              <thead>
                <tr>
                  <th scope="col">{t('compareMetric')}</th>
                  <th scope="col">{t('compareA')} · {t('repN', { n: rA.n })}</th>
                  <th scope="col">{t('compareB')} · {t('repN', { n: rB.n })}</th>
                  <th scope="col">{t('compareDiff')}</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((r) => (
                  <tr key={r.label}><th scope="row">{r.label}</th><td>{r.a}</td><td>{r.b}</td><td className="diff">{r.d}</td></tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="disclaimer"><Icon name="info" size={18} /><span>{t('disclaimer')}</span></p>
        </section>
        <Button variant="ghost" block onClick={() => app.back()}>{t('back')}</Button>
      </div>
    </div>
  );
}
