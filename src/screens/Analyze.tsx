import { useEffect, useRef, useState } from 'react';
import { errorMessage, isAbort, runAnalysis, type Progress } from '../app/analysis';
import { useApp, type AnalyzeJob } from '../app/context';
import { newId, type Session } from '../app/session';
import { useSettings } from '../app/settings';
import { speak } from '../app/voice';
import { spokenSummary } from './resultText';
import { probeVideo, VideoError, type ProbedVideo } from '../media/probe';
import { useI18n, type MessageKey } from '../i18n';
import { ExerciseArt } from '../components/ExerciseArt';
import { Button, Notice, ProgressRing, TopBar } from '../components/ui';
import { TOTAL_ASSET_BYTES } from '../pose/assets';
import { EX_NAME } from './Home';

const VIDEO_ERR: Record<string, MessageKey> = {
  unsupported: 'errUnsupportedVideo',
  corrupt: 'errCorruptVideo',
  'too-long': 'errTooLong',
  empty: 'errEmpty',
  'too-large': 'errTooLarge',
  'no-video-track': 'errNoVideoTrack',
};

export function Analyze({ job }: { job: AnalyzeJob }) {
  const app = useApp();
  const { settings } = useSettings();
  const i18n = useI18n();
  const { t, n } = i18n;
  const [progress, setProgress] = useState<Progress | null>(null);
  const [error, setError] = useState<MessageKey | null>(null);
  const [probe, setProbe] = useState<ProbedVideo | null>(null);
  const [attempt, setAttempt] = useState(0);
  const ctrlRef = useRef<AbortController | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const probeRef = useRef<ProbedVideo | null>(null);

  useEffect(() => {
    const ctrl = new AbortController();
    ctrlRef.current = ctrl;
    let alive = true;
    setError(null);
    setProgress(null);
    (async () => {
      try {
        let p = probeRef.current;
        if (!p) {
          p = await probeVideo(job.blob, job.knownDuration);
          probeRef.current = p;
          if (!alive) return;
          setProbe(p);
        }
        const out = await runAnalysis({
          url: p.url,
          duration: p.duration,
          limit: job.limit,
          exercise: job.exercise,
          view: job.view,
          signal: ctrl.signal,
          onProgress: (pr) => { if (alive) setProgress(pr); },
        });
        if (!alive) return;
        const session: Session = {
          id: newId(),
          createdAt: Date.now(),
          exercise: job.exercise,
          view: job.view,
          source: job.source,
          result: out.result,
          samples: out.samples,
          video: { blob: job.blob, url: p.url, mime: p.mime, hasAudio: job.source === 'camera' ? false : p.hasAudio },
          analysedSeconds: out.analysedSeconds,
          duration: p.duration,
        };
        probeRef.current = null; // the URL now belongs to the session
        app.putSession(session);
        if (settings.voice) {
          speak(spokenSummary(session.result, i18n), i18n.lang);
        }
        app.navigate({ name: 'result', id: session.id }, { replace: true });
      } catch (e) {
        if (!alive) return;
        if (isAbort(e)) return;
        if (e instanceof VideoError) setError(VIDEO_ERR[e.code] ?? 'errUnsupportedVideo');
        else setError(errorMessage(e));
      }
    })();
    return () => { alive = false; ctrl.abort(); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [job, attempt]);

  useEffect(() => () => { if (probeRef.current) URL.revokeObjectURL(probeRef.current.url); }, []);

  const cancel = () => {
    ctrlRef.current?.abort();
    app.toast(t('analyseCancelled'));
    app.back();
  };

  const isModel = progress?.phase === 'model';
  const value = !progress ? null : progress.phase === 'model' ? progress.loaded / Math.max(1, progress.total) : progress.done / Math.max(1, progress.total);
  const mb = (b: number) => n(b / 1e6, 1);
  const longClip = probe && probe.duration > job.limit + 0.5;

  return (
    <div className="screen analyze">
      <TopBar title={t('analyzingTitle')} />
      <div className="analyze-body">
        {!error ? (
          <>
            <ProgressRing value={value} label={isModel ? t('loadingModel') : t('analysingFrames')}>
              <ExerciseArt exercise={job.exercise} view={job.view} size={92} active />
              <span className="ring-pct num" aria-hidden="true">{value === null ? '' : `${Math.round(value * 100)}%`}</span>
            </ProgressRing>
            <p className="analyze-ex">{t(EX_NAME[job.exercise])} · {t(job.view === 'side' ? 'sideLabel' : 'frontLabel')}</p>
            <ol className="analyze-steps">
              <li className={isModel ? 'is-active' : progress ? 'is-done' : 'is-active'}>
                <span className="step-dot" aria-hidden="true" />
                <span>
                  {t('loadingModel')}
                  {isModel && <span className="num step-sub"> {t('loadingModelBytes', { loaded: mb(progress.loaded), total: mb(progress.total || TOTAL_ASSET_BYTES) })}</span>}
                </span>
              </li>
              <li className={progress?.phase === 'frames' ? 'is-active' : ''}>
                <span className="step-dot" aria-hidden="true" />
                <span>
                  {t('analysingFrames')}
                  {progress?.phase === 'frames' && <span className="num step-sub"> {t('analysingProgress', { pct: Math.round((value ?? 0) * 100) })}</span>}
                </span>
              </li>
            </ol>
            {longClip && <Notice tone="info">{t('longClip', { total: Math.round(probe.duration), limit: job.limit })}</Notice>}
            <p className="privacy-note"><span>{t('privacyNote')}</span></p>
            <Button variant="secondary" block onClick={cancel}>{t('analyseCancel')}</Button>
          </>
        ) : (
          <div className="analyze-error" role="alert">
            <Notice tone="warn" title={t(error)} />
            {(error === 'errModelLoad' || error === 'errAnalysisFailed' || error === 'errOutOfMemory') && (
              <Button variant="primary" size="l" block onClick={() => setAttempt((a) => a + 1)}>{t('analyseRetry')}</Button>
            )}
            <Button variant="secondary" size="l" block icon="album" onClick={() => fileRef.current?.click()}>{t('chooseAnother')}</Button>
            {job.source === 'camera' && <Button variant="ghost" block icon="camera" onClick={() => app.navigate({ name: 'capture' }, { replace: true })}>{t('recordAgain')}</Button>}
            <Button variant="ghost" block onClick={() => app.back()}>{t('back')}</Button>
            <input ref={fileRef} type="file" accept="video/*,.mp4,.mov,.m4v,.webm" className="visually-hidden" tabIndex={-1} aria-hidden="true"
              onChange={(e) => {
                const f = e.target.files?.[0];
                e.target.value = '';
                if (f) app.navigate({ name: 'analyze', job: { ...job, blob: f, source: 'import', knownDuration: undefined } }, { replace: true });
              }} />
          </div>
        )}
      </div>
    </div>
  );
}
