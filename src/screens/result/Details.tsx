import { useId, useState } from 'react';
import { RECOGNITION } from '../../engine/config';
import type { AnalysisResult, Rep } from '../../engine/types';
import { useI18n } from '../../i18n';
import { Icon } from '../../components/Icon';
import { Plot, type PlotLine } from '../../components/Plot';
import type { Playback } from '../../player/playback';
import { phaseNames, repSideText } from '../resultText';

const SIDE_COLOR = { left: 'var(--jade)', right: 'var(--ink-2)', mid: 'var(--jade)' } as const;

export function AnglePlot({ result, playback, selected, onSeek, height = 220 }: {
  result: AnalysisResult; playback?: Playback | null; selected: number | null; onSeek?: (t: number) => void; height?: number;
}) {
  const { t, n } = useI18n();
  const deg = result.unit === 'deg';
  const rule = RECOGNITION[result.exercise][result.view];
  const lines: PlotLine[] = result.series.map((s, i) => ({
    x: s.t,
    y: deg ? s.smooth : Array.from(s.smooth, (v) => v * 100),
    run: s.run,
    color: SIDE_COLOR[s.source],
    dash: s.source === 'right' && result.series.length > 1 ? '6 5' : undefined,
    width: i === result.main ? 3 : 2,
    label: s.source,
  }));
  let lo = Infinity, hi = -Infinity;
  for (const ln of lines) for (let i = 0; i < ln.y.length; i++) { const v = ln.y[i] as number; if (Number.isFinite(v)) { lo = Math.min(lo, v); hi = Math.max(hi, v); } }
  if (!Number.isFinite(lo)) { lo = deg ? 40 : 0; hi = deg ? 180 : 50; }
  const y0 = deg ? Math.max(0, Math.floor(Math.min(lo, rule.deep) / 30) * 30) : Math.floor(Math.min(lo, 0) / 10) * 10;
  const y1 = deg ? 180 : Math.ceil(Math.max(hi, rule.deep * 100) / 10) * 10 + 10;
  const step = deg ? 30 : (y1 - y0) > 60 ? 20 : 10;
  const yTicks: number[] = [];
  for (let v = y0; v <= y1 + 1e-9; v += step) yTicks.push(v);
  const lastT = result.series[0] ? (result.series[0].t[result.series[0].t.length - 1] ?? 0) : 0;
  const dur = Math.max(result.duration, lastT);
  return (
    <Plot
      lines={lines}
      bands={result.reps.map((r) => ({ x0: r.start, x1: r.end, selected: r.n === selected, label: String(r.n) }))}
      rules={[
        { y: deg ? rule.rest : rule.rest * 100, label: t('ruleRest') },
        { y: deg ? rule.deep : rule.deep * 100, label: t('ruleDeep') },
      ]}
      xDomain={[0, Math.max(1, dur)]}
      yDomain={[y0, y1]}
      yTicks={yTicks}
      fmtY={(v) => (deg ? `${v}°` : `${v}%`)}
      fmtX={(v) => n(v, v % 1 ? 1 : 0)}
      height={height}
      ariaLabel={summaryLabel(result, t, n)}
      onSeek={onSeek}
      playhead={playback ? (cb) => playback.onFrame(cb) : undefined}
      xLabel={t('unitSec')}
    />
  );
}

function summaryLabel(r: AnalysisResult, t: ReturnType<typeof useI18n>['t'], n: ReturnType<typeof useI18n>['n']): string {
  const title = r.view === 'front' ? t('plotTitleFront') : t('plotTitle', { joint: t(r.exercise === 'squat' ? 'measuredJointSquat' : 'measuredJointArm') });
  if (!r.reps.length || r.unit !== 'deg') return title;
  const mins = r.reps.map((x) => x.min);
  return `${title}. ${t('plotSummary', { n: r.reps.length, min: n(Math.min(...mins)), max: n(Math.max(...mins)) })}`;
}

export function Details({ result, playback, selected, onSeek, onSelectRep }: {
  result: AnalysisResult; playback: Playback | null; selected: number | null; onSeek: (t: number) => void; onSelectRep: (n: number) => void;
}) {
  const i18n = useI18n();
  const { t, n } = i18n;
  const [open, setOpen] = useState(false);
  const id = useId();
  const deg = result.unit === 'deg';
  const [p1, p2] = phaseNames(result.exercise, i18n);
  const hasSupport = result.reps.some((r) => r.support);
  const supportName = result.exercise === 'pushup' ? t('supportBodyLine') : t('supportUpperArm');
  const title = result.view === 'front' ? t('plotTitleFront') : t('plotTitle', { joint: t(result.exercise === 'squat' ? 'measuredJointSquat' : 'measuredJointArm') });
  const speed = (v: number | null) => (v === null ? <span title={t('notAvailableReason')}>{t('notAvailable')}</span> : `${n(Math.abs(v))}${t('unitDegPerSec')}`);
  const legend = result.series.length > 1;

  return (
    <section className="details card">
      <button type="button" className="details-toggle" aria-expanded={open} aria-controls={id} onClick={() => setOpen(!open)}>
        <Icon name="doc" size={24} />
        <span>{open ? t('hideDetails') : t('details')}</span>
        <Icon name="chevronDown" size={22} className={`chev ${open ? 'is-open' : ''}`} />
      </button>
      <p className="disclaimer"><Icon name="info" size={18} /><span>{t('disclaimer')}</span></p>
      <div id={id} hidden={!open} className="details-body">
        <h3>{title}</h3>
        <p className="muted">{result.view === 'front' ? t('plotDescFront') : t('plotDesc')}</p>
        {legend && (
          <ul className="legend">
            {result.series.map((s) => (
              <li key={s.source}>
                <svg width="28" height="8" aria-hidden="true"><line x1="2" x2="26" y1="4" y2="4" stroke={SIDE_COLOR[s.source]} strokeWidth="3" strokeDasharray={s.source === 'right' ? '6 5' : undefined} strokeLinecap="round" /></svg>
                {s.source === 'left' ? t('repSideLeft') : s.source === 'right' ? t('repSideRight') : t('repSideMid')}
              </li>
            ))}
          </ul>
        )}
        {open && <AnglePlot result={result} playback={playback} selected={selected} onSeek={onSeek} />}
        {result.view === 'side' && <p className="muted small">{t('cameraEstimate')}</p>}

        {result.reps.length > 0 && (
          <div className="table-wrap" role="region" aria-label={t('repList')} tabIndex={0}>
            <table className="rep-table num">
              <caption className="visually-hidden">{t('repList')}</caption>
              <thead>
                <tr>
                  <th scope="col">{t('colRep')}</th>
                  {deg ? (
                    <>
                      <th scope="col">{t('colMin')}</th>
                      <th scope="col">{t('colMax')}</th>
                      <th scope="col">{t('colRange')}</th>
                    </>
                  ) : (
                    <th scope="col">{t('colDepth')}</th>
                  )}
                  <th scope="col">{t('colPhase1', { p: p1 })}</th>
                  <th scope="col">{t('colPhase2', { p: p2 })}</th>
                  {deg && <th scope="col">{t('colSpeed1', { p: p1 })}</th>}
                  {deg && <th scope="col">{t('colSpeed2', { p: p2 })}</th>}
                  {hasSupport && <th scope="col">{supportName}</th>}
                </tr>
              </thead>
              <tbody>
                {result.reps.map((r: Rep) => {
                  const side = repSideText(r, result.exercise, i18n);
                  const flagged = r.flags.includes('low-confidence') || r.flags.includes('gap');
                  return (
                    <tr key={r.n} className={r.n === selected ? 'is-selected' : ''}>
                      <th scope="row">
                        <button type="button" className="link-btn" onClick={() => onSelectRep(r.n)}>
                          {t('repN', { n: r.n })}{side ? ` · ${side}` : ''}
                        </button>
                        {flagged && <span className="amber-tag"><Icon name="warning" size={14} />{t('repFlagReview')}</span>}
                      </th>
                      {deg ? (
                        <>
                          <td>{n(r.min)}°</td>
                          <td>{n(r.max)}°</td>
                          <td>{n(r.range)}°</td>
                        </>
                      ) : (
                        <td>{n(r.range * 100)}%</td>
                      )}
                      <td>{n(r.phase1, 1)} {t('unitSec')}</td>
                      <td>{n(r.phase2, 1)} {t('unitSec')}</td>
                      {deg && <td>{speed(r.speed1)}</td>}
                      {deg && <td>{speed(r.speed2)}</td>}
                      {hasSupport && <td>{r.support ? `${n(r.support.change)}°` : t('notAvailable')}</td>}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}

        <dl className="explain">
          {deg ? (
            <>
              <dt>{t('colMin')}</dt><dd>{t('explainMin')}</dd>
              <dt>{t('colMax')}</dt><dd>{t('explainMax')}</dd>
              <dt>{t('colRange')}</dt><dd>{t('explainRange')}</dd>
            </>
          ) : (
            <><dt>{t('colDepth')}</dt><dd>{t('explainDepth')}</dd></>
          )}
          <dt>{t('colPhase1', { p: p1 })} / {t('colPhase2', { p: p2 })}</dt><dd>{t('explainPhase')}</dd>
          {deg && <><dt>{t('colSpeed1', { p: p1 })}</dt><dd>{t('explainSpeed')}</dd></>}
          {hasSupport && <><dt>{supportName}</dt><dd>{result.exercise === 'pushup' ? t('explainBodyLine') : t('explainUpperArm')}</dd></>}
          <dt>{t('ruleTitle')}</dt><dd>{t('ruleExplain')}</dd>
        </dl>
        <p className="muted small num">{t('dataQuality', { n: result.sampleCount, r: n(result.sampleRate, 0) })}</p>
      </div>
    </section>
  );
}
