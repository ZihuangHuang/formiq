import type { AnalysisResult } from '../../engine/types';
import { useI18n, type MessageKey } from '../../i18n';
import { Icon } from '../../components/Icon';
import { Notice } from '../../components/ui';

const REASON: Record<NonNullable<AnalysisResult['symmetry']['reason']>, MessageKey> = {
  'side-view': 'lrSideOnly',
  'not-front-footage': 'lrNotFront',
  'shoulders-unreliable': 'lrUnreliable',
  alternating: 'lrAlternating',
  'no-reps': 'lrNoReps',
  'arms-unreliable': 'lrArmsUnreliable',
};

export function Symmetry({ result, onSelectRep, selected }: { result: AnalysisResult; onSelectRep: (n: number) => void; selected: number | null }) {
  const { t, n } = useI18n();
  const s = result.symmetry;
  if (!s.available) {
    return (
      <section className="card lr" aria-labelledby="lr-title">
        <h2 id="lr-title" className="card-title">{t('lrTitle')}</h2>
        <p className="muted">{t(s.reason ? REASON[s.reason] : 'lrSideOnly')}</p>
      </section>
    );
  }
  const pct = (v: number | undefined) => (v === undefined || !Number.isFinite(v) ? null : v * 100);
  if (s.metric === 'wrist-peak-timing') {
    return (
      <section className="card lr" aria-labelledby="lr-title">
        <h2 id="lr-title" className="card-title">{t('lrTitle')}</h2>
        <p className="muted">{t('lrPeakWhat')}</p>
        <ul className="lr-list">
          {s.reps.map((r) => {
            const d = r.peakDelta;
            const text = d === undefined || !Number.isFinite(d) ? t('notAvailable')
              : Math.abs(d) < 0.05 ? t('lrPeakSame')
              : d < 0 ? t('lrPeakLeftFirst', { s: n(Math.abs(d), 2) }) : t('lrPeakRightFirst', { s: n(Math.abs(d), 2) });
            return (
              <li key={r.n}>
                <button type="button" className={`lr-row ${selected === r.n ? 'is-selected' : ''}`} onClick={() => onSelectRep(r.n)}>
                  <span className="lr-rep">{t('repN', { n: r.n })}</span>
                  <span className="lr-text">{text}</span>
                  <TimingBar delta={d} />
                </button>
              </li>
            );
          })}
        </ul>
      </section>
    );
  }
  const diffs = s.reps.map((r) => r.diff).filter((v): v is number => v !== undefined && Number.isFinite(v));
  const mean = diffs.length ? diffs.reduce((a, b) => a + b, 0) / diffs.length : 0;
  const maxDrop = Math.max(0.05, ...s.reps.flatMap((r) => [r.leftDrop ?? 0, r.rightDrop ?? 0]));
  return (
    <section className="card lr" aria-labelledby="lr-title">
      <h2 id="lr-title" className="card-title">{t('lrTitle')}</h2>
      <p className="muted">{t('lrShoulderWhat')}</p>
      {s.tiltWarning && s.baselineTilt !== undefined && (
        <Notice tone="warn">{t('lrTiltWarn', { deg: n(Math.abs(s.baselineTilt)) })}</Notice>
      )}
      <p className="lr-summary">
        {Math.abs(mean) < 0.02 ? t('lrSummaryEven') : t('lrSummary', { side: t(mean > 0 ? 'lrSideLeft' : 'lrSideRight'), v: n(Math.abs(mean) * 100) })}
      </p>
      <div className="lr-key" aria-hidden="true">
        <span><i className="lr-swatch is-left" />{t('lrLeft')}</span>
        <span><i className="lr-swatch is-right" />{t('lrRight')}</span>
      </div>
      <ul className="lr-list">
        {s.reps.map((r) => {
          const l = pct(r.leftDrop), rr = pct(r.rightDrop), d = pct(r.diff);
          return (
            <li key={r.n}>
              <button type="button" className={`lr-row ${selected === r.n ? 'is-selected' : ''}`} onClick={() => onSelectRep(r.n)}>
                <span className="lr-rep">{t('repN', { n: r.n })}</span>
                <span className="lr-bars" aria-hidden="true">
                  <span className="lr-bar is-left" style={{ width: `${Math.max(2, ((r.leftDrop ?? 0) / maxDrop) * 100)}%` }} />
                  <span className="lr-bar is-right" style={{ width: `${Math.max(2, ((r.rightDrop ?? 0) / maxDrop) * 100)}%` }} />
                </span>
                <span className="lr-text num">
                  {l === null || rr === null ? t('notAvailable') : (
                    <>
                      <span className="visually-hidden">{t('lrLeft')} {t('lrDropValue', { v: n(l) })}, {t('lrRight')} {t('lrDropValue', { v: n(rr) })}, </span>
                      <span aria-hidden="true">{n(l)}% / {n(rr)}%</span>
                      {d !== null && <span className="lr-diff"> · {t('lrDiff', { v: (d > 0 ? '+' : '') + n(d) })}</span>}
                    </>
                  )}
                </span>
              </button>
            </li>
          );
        })}
      </ul>
      <p className="muted small"><Icon name="info" size={16} /> {t('lrTiltNote')}</p>
    </section>
  );
}

function TimingBar({ delta }: { delta: number | undefined }) {
  if (delta === undefined || !Number.isFinite(delta)) return null;
  const x = Math.max(-0.4, Math.min(0.4, delta)) / 0.4;
  return (
    <span className="timing-bar" aria-hidden="true">
      <span className="timing-mid" />
      <span className="timing-dot" style={{ left: `${50 + x * 45}%` }} />
    </span>
  );
}
