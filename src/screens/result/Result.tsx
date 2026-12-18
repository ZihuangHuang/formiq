import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { reanalyse } from '../../app/analysis';
import { useApp } from '../../app/context';
import { useSettings } from '../../app/settings';
import type { Session } from '../../app/session';
import { canSpeak, loadVoices, speak } from '../../app/voice';
import type { Issue, Rep } from '../../engine/types';
import { useI18n, type I18n, type MessageKey } from '../../i18n';
import { Icon } from '../../components/Icon';
import { Button, IconButton, Notice, Switch, TopBar } from '../../components/ui';
import { Stage } from '../../player/Stage';
import { Scrubber } from '../../player/Scrubber';
import { TimeReadout, Transport } from '../../player/Transport';
import { useMedia } from '../../player/useMedia';
import { EX_NAME } from '../Home';
import { armsText, headlineText, observationText, repSideText, reviewText, spokenSummary } from '../resultText';
import { Details } from './Details';
import { Symmetry } from './Symmetry';
import { ComparePicker, SaveSheet, SummarySheet } from './sheets';

const JOINT: Record<string, MessageKey> = {
  shoulder: 'jointShoulder', elbow: 'jointElbow', wrist: 'jointWrist', hip: 'jointHip', knee: 'jointKnee', ankle: 'jointAnkle',
};

export function issueText(i: Issue, { t }: I18n): string {
  const joint = i.joint ? t(JOINT[i.joint] ?? 'jointKnee') : '';
  switch (i.code) {
    case 'no-person': return t('issueNoPerson');
    case 'joint-hidden': return t('issueJointHidden', { joint });
    case 'joint-out-of-frame': return t('issueJointOut', { joint });
    case 'competing': return t('issueCompeting');
    case 'subject-change': return t('issueSubjectChange');
    case 'view-mismatch-front': return t('issueViewFront');
    case 'view-mismatch-side': return t('issueViewSide');
    case 'low-sample-rate': return t('issueLowRate');
    case 'few-samples': return t('issueFewSamples');
  }
}

/** Split a translated sentence around a number so the number can be set large. */
function splitAround(text: string, marker: string): [string, string] {
  const i = text.indexOf(marker);
  return i < 0 ? [text, ''] : [text.slice(0, i), text.slice(i + marker.length)];
}

export function Result({ id }: { id: string }) {
  const app = useApp();
  const { settings, update } = useSettings();
  const i18n = useI18n();
  const { t, n } = i18n;
  const session = app.getSession(id);
  const [result, setResult] = useState(session?.result);
  const media = useMedia(session);
  const pb = media?.playback ?? null;
  const [selected, setSelected] = useState<number | null>(null);
  const [loop, setLoop] = useState(false);
  const [fs, setFs] = useState<'off' | 'native' | 'pseudo'>('off');
  const [sheet, setSheet] = useState<'save' | 'compare' | 'summary' | null>(null);
  const [, setVersion] = useState(0);
  const stageRef = useRef<HTMLElement>(null);
  const toggles = settings.overlay;

  useEffect(() => { void loadVoices(); }, []);

  const frameTimes = useMemo(() => {
    if (!result) return new Float64Array();
    const ts = result.tracked.filter((s) => s.pose).map((s) => s.t);
    return Float64Array.from(ts);
  }, [result]);

  const reps = useMemo(() => result?.reps ?? [], [result]);
  const selRep = reps.find((r) => r.n === selected) ?? null;
  const selRepRef = useRef<Rep | null>(null);
  selRepRef.current = selRep;
  const loopRef = useRef(loop);
  loopRef.current = loop;

  // Loop the selected repetition.
  useEffect(() => {
    if (!pb) return;
    return pb.onFrame((time) => {
      const r = selRepRef.current;
      if (!loopRef.current || !r || pb.paused()) return;
      if (time >= r.end + 0.3 || time < r.start - 0.8) pb.seek(Math.max(0, r.start - 0.3));
    });
  }, [pb]);

  const stepFrame = useCallback((dir: 1 | -1) => {
    if (!pb) return;
    const cur = pb.time();
    if (frameTimes.length) {
      let target = cur;
      if (dir > 0) { for (let i = 0; i < frameTimes.length; i++) if ((frameTimes[i] as number) > cur + 1e-3) { target = frameTimes[i] as number; break; } }
      else { for (let i = frameTimes.length - 1; i >= 0; i--) if ((frameTimes[i] as number) < cur - 1e-3) { target = frameTimes[i] as number; break; } }
      pb.seek(target);
    } else pb.seek(cur + dir / 15);
  }, [pb, frameTimes]);

  const selectRep = useCallback((num: number, play = true) => {
    const r = reps.find((x) => x.n === num);
    if (!r || !pb) return;
    setSelected(num);
    setLoop(true);
    pb.pause();
    pb.seek(Math.max(0, r.start - 0.3));
    if (play) {
      if (pb.rate() === 1) pb.setRate(0.5);
      pb.play();
    }
  }, [reps, pb]);

  const onRep = useCallback((dir: 1 | -1) => {
    if (!pb || !reps.length) return;
    const cur = pb.time();
    const base = selRep ? selRep.start : cur;
    const next = dir > 0 ? reps.find((r) => r.start > base + 0.05) ?? reps[0] : [...reps].reverse().find((r) => r.start < base - 0.05) ?? reps[reps.length - 1];
    if (next) selectRep(next.n, false);
  }, [pb, reps, selRep, selectRep]);

  // Fullscreen (native where possible, an in-page fallback on iPhone).
  useEffect(() => {
    const onChange = () => { if (!document.fullscreenElement && fs === 'native') setFs('off'); };
    document.addEventListener('fullscreenchange', onChange);
    return () => document.removeEventListener('fullscreenchange', onChange);
  }, [fs]);
  const toggleFs = async () => {
    if (fs === 'native') { await document.exitFullscreen?.().catch(() => undefined); setFs('off'); return; }
    if (fs === 'pseudo') { setFs('off'); return; }
    const el = stageRef.current;
    if (el?.requestFullscreen && document.fullscreenEnabled) {
      try { await el.requestFullscreen({ navigationUI: 'hide' }); setFs('native'); return; } catch { /* fall back */ }
    }
    setFs('pseudo');
  };
  useEffect(() => {
    if (fs !== 'pseudo') return;
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setFs('off'); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [fs]);

  if (!session || !result) {
    return (
      <div className="screen">
        <TopBar title={t('resultTitle')} onBack={() => app.resetTo({ name: 'home' })} />
        <div className="pad"><Notice tone="info">{t('loading')}</Notice></div>
      </div>
    );
  }

  const demo = session.source === 'demo';
  const exName = t(EX_NAME[session.exercise]);
  const headline = headlineText(result, i18n);
  const arms = armsText(result, i18n);
  const obs = observationText(result, i18n);
  const MARK = '\u2063';
  const [hBefore, hAfter] = result.status === 'ok' && result.counts.total > 0
    ? splitAround(t(result.exercise === 'curl' ? 'countHeadlineArms' : 'countHeadline', { n: MARK }), MARK)
    : [headline, ''];
  const showSwap = !demo && !!session.samples && (result.view === 'front' || result.exercise === 'curl');
  const visibleIssues = result.issues;
  const partials = result.review.filter((r) => r.kind === 'partial').length;

  const swapSides = (on: boolean) => {
    if (!session.samples) return;
    const next = reanalyse(session.samples, session.result, on);
    session.result = next;
    setResult(next);
    setSelected(null);
  };

  const readAloud = () => speak(spokenSummary(result, i18n), i18n.lang);

  return (
    <div className={`screen result ${fs === 'pseudo' ? 'has-pseudo-fs' : ''}`}>
      <TopBar
        title={<>{exName}<span className="topbar-sub"> · {t(result.view === 'side' ? 'sideLabel' : 'frontLabel')}</span></>}
        onBack={() => app.back()}
        right={canSpeak(i18n.lang) ? <IconButton icon="speaker" label={t('readAloud')} variant="light" onClick={readAloud} /> : undefined}
      />
      <div className="result-grid">
        <section
          ref={stageRef}
          className={`stage on-stage ${fs !== 'off' ? 'is-fullscreen' : ''} ${fs === 'pseudo' ? 'is-pseudo-fs' : ''}`}
          aria-label={t('resultTitle')}
          onKeyDown={(e) => {
            const tag = (e.target as HTMLElement).tagName;
            if (e.key === ' ' && tag !== 'BUTTON' && tag !== 'INPUT' && pb) { e.preventDefault(); if (pb.paused()) pb.play(); else pb.pause(); }
          }}
        >
          <p className="stage-headline" aria-hidden="true">
            {result.status === 'ok' && result.counts.total > 0 ? (
              <>{hBefore}<span className="stage-headline-num num">{result.counts.total}</span>{hAfter}</>
            ) : headline}
          </p>
          {media && pb ? (
            <>
              <Stage
                media={media}
                result={result}
                toggles={toggles}
                analysed={session.analysedSeconds}
                demo={demo}
                dataOnly={<div className="stage-empty"><Icon name="info" size={28} /><p>{session.videoMissing ? t('historyMissingVideo') : t('videoUnavailable')}</p></div>}
              />
              <div className="stage-controls">
                <Scrubber
                  playback={pb}
                  duration={pb.duration() || session.duration}
                  analysed={session.analysedSeconds}
                  reps={reps}
                  selected={selected}
                  onSelectRep={(num) => selectRep(num)}
                  stepFrame={stepFrame}
                />
                <TimeReadout playback={pb} duration={pb.duration() || session.duration} />
                <Transport
                  playback={pb}
                  onStep={stepFrame}
                  onRep={onRep}
                  hasReps={reps.length > 0}
                  loop={loop}
                  onLoop={() => setLoop(!loop)}
                  joints={toggles.joints}
                  onJoints={() => update({ overlay: { ...toggles, joints: !toggles.joints } })}
                  angles={toggles.angles}
                  onAngles={() => update({ overlay: { ...toggles, angles: !toggles.angles } })}
                  showAngles={result.unit === 'deg'}
                  fullscreen={fs !== 'off'}
                  onFullscreen={() => void toggleFs()}
                />
              </div>
            </>
          ) : <div className="stage-frame-wrap"><div className="stage-frame" /></div>}
        </section>

        <div className="result-side">
          {demo && <Notice tone="info" title={t('demoBadge')}>{t('demoNote')}</Notice>}

          <section className="card summary" aria-live="polite">
            <p className={`headline ${result.status !== 'ok' ? 'is-empty' : ''}`}>
              {result.status === 'ok' && result.counts.total > 0 ? (
                <>
                  {hBefore}<span className="headline-num num">{result.counts.total}</span>{hAfter}
                </>
              ) : headline}
            </p>
            {arms && <p className="headline-sub num">{arms}</p>}
            {result.status === 'no-reps' && (
              <>
                <p className="muted">{t('statusNoRepsHint')}</p>
                {partials > 0 && <p className="muted">{t('statusNoRepsPartial', { n: partials })}</p>}
              </>
            )}
            {result.status === 'ok' && (obs ? (
              <button type="button" className="observation" onClick={() => result.observation && selectRep(result.observation.rep)}>
                <svg width="28" height="28" viewBox="0 0 48 48" aria-hidden="true"><path d="M36 12L17 31L40 31" fill="none" stroke="currentColor" strokeWidth="4.4" strokeLinecap="round" strokeLinejoin="round" /><circle cx="17" cy="31" r="5.6" fill="currentColor" /></svg>
                <span>{obs}</span>
                <Icon name="chevronRight" size={22} />
              </button>
            ) : (
              <p className="muted observation-neutral">{t('observationNeutral')}</p>
            ))}
          </section>

          {visibleIssues.length > 0 && (
            <div className="issues">
              {visibleIssues.map((i, k) => <Notice key={k} tone="warn">{issueText(i, i18n)}</Notice>)}
            </div>
          )}

          {reps.length > 0 && (
            <section className="reps" aria-labelledby="reps-title">
              <h2 id="reps-title" className="section-title">{t('repList')}</h2>
              <ol className="rep-list">
                {reps.map((r) => {
                  const side = repSideText(r, result.exercise, i18n);
                  const flagged = r.flags.includes('low-confidence') || r.flags.includes('gap') || r.flags.includes('competing');
                  const value = result.unit === 'deg' ? `${n(r.min)}°` : `${n(r.range * 100)}%`;
                  return (
                    <li key={r.n}>
                      <button
                        type="button"
                        className={`rep-chip ${selected === r.n ? 'is-selected' : ''} ${result.observation?.rep === r.n ? 'is-noted' : ''}`}
                        aria-pressed={selected === r.n}
                        aria-label={t('repSelect', { n: r.n, t: t('repAt', { t: n(r.start, 1) }) }) + (side ? `, ${side}` : '') + (flagged ? `, ${t('repFlagReview')}` : '')}
                        onClick={() => selectRep(r.n)}
                      >
                        <span className="rep-chip-n">{t('repN', { n: r.n })}</span>
                        <span className="rep-chip-v num">{value}</span>
                        <span className="rep-chip-t num">{side ?? t('repAt', { t: n(r.start, 1) })}</span>
                        {flagged && <Icon name="warning" size={16} className="rep-chip-flag" />}
                      </button>
                    </li>
                  );
                })}
              </ol>
              {result.unit === 'deg' && <p className="muted small">{t('repChipHint')}</p>}
            </section>
          )}

          {result.review.length > 0 && (
            <section className="card review" aria-labelledby="review-title">
              <h2 id="review-title" className="card-title">{t('reviewTitle')}</h2>
              <ul className="review-list">
                {result.review.map((r, k) => (
                  <li key={k}>
                    <button type="button" className="review-row" onClick={() => { if (pb) { setSelected(null); setLoop(false); pb.pause(); pb.seek(Math.max(0, r.start - 0.3)); } }}>
                      <Icon name="warning" size={18} className="amber-icon" />
                      <span>{reviewText(r, exName, i18n)}</span>
                      <span className="num muted">{t('reviewAt', { a: n(r.start, 1), b: n(r.end, 1) })}</span>
                    </button>
                  </li>
                ))}
              </ul>
            </section>
          )}

          {result.status !== 'unclear' && <Symmetry result={result} onSelectRep={(num) => selectRep(num)} selected={selected} />}

          <section className="actions" aria-label={t('menu')}>
            {!demo && (
              session.savedId ? (
                <Button variant="secondary" block icon="check" disabled>{t('saved')}</Button>
              ) : (
                <Button variant="primary" size="l" block icon="save" onClick={() => setSheet('save')}>{t('saveSession')}</Button>
              )
            )}
            {!demo && result.status === 'ok' && (
              <Button variant="secondary" block icon="compare" onClick={() => setSheet('compare')}>{t('compareWith')}</Button>
            )}
            {!demo && result.status === 'ok' && (
              <Button variant="secondary" block icon="share" onClick={() => setSheet('summary')}>{t('shareSummary')}</Button>
            )}
            <Button variant={demo ? 'primary' : 'ghost'} block icon="camera" onClick={() => app.navigate({ name: 'capture' })}>{t('recordAgain')}</Button>
            {!session.savedId && !demo && <p className="muted small center">{t('saveUnsavedNote')}</p>}
          </section>

          {showSwap && (
            <section className="card">
              <Switch label={t('swapSides')} hint={t('swapSidesHint')} checked={result.mirrored} onChange={swapSides} />
            </section>
          )}

          <Details result={result} playback={pb} selected={selected} onSeek={(time) => { pb?.pause(); pb?.seek(time); }} onSelectRep={(num) => selectRep(num, false)} />
        </div>
      </div>

      <SaveSheet open={sheet === 'save'} session={session} onClose={() => setSheet(null)} onSaved={() => setVersion((v) => v + 1)} />
      <ComparePicker open={sheet === 'compare'} session={session} onClose={() => setSheet(null)} />
      <SummarySheet open={sheet === 'summary'} session={session as Session} onClose={() => setSheet(null)} />
    </div>
  );
}
