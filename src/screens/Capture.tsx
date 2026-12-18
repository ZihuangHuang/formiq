import { useCallback, useEffect, useRef, useState } from 'react';
import { useApp } from '../app/context';
import { useSettings } from '../app/settings';
import { speak, spokenNumber, loadVoices } from '../app/voice';
import { useI18n, type MessageKey } from '../i18n';
import { Icon } from '../components/Icon';
import { Button, IconButton, Segmented } from '../components/ui';
import { EX_NAME, IMPORT_LIMIT, tipKey } from './Home';

type Phase = 'starting' | 'ready' | 'countdown' | 'recording' | 'finishing' | 'error' | 'native';

const MIME_CANDIDATES = [
  'video/mp4;codecs=avc1.42E01E',
  'video/mp4;codecs=avc1',
  'video/mp4',
  'video/webm;codecs=vp9',
  'video/webm;codecs=vp8',
  'video/webm',
];

export function pickRecorderMime(): string | null {
  if (typeof MediaRecorder === 'undefined') return null;
  for (const m of MIME_CANDIDATES) {
    try { if (MediaRecorder.isTypeSupported(m)) return m; } catch { /* ignore */ }
  }
  return '';
}

function cameraError(e: unknown): MessageKey {
  const name = (e as DOMException)?.name ?? '';
  if (name === 'NotAllowedError' || name === 'SecurityError' || name === 'PermissionDeniedError') return 'errCameraDenied';
  if (name === 'NotReadableError' || name === 'TrackStartError' || name === 'AbortError') return 'errCameraBusy';
  if (name === 'NotFoundError' || name === 'DevicesNotFoundError' || name === 'OverconstrainedError') return 'errNoCamera';
  return 'errCameraGeneric';
}

export function Capture() {
  const app = useApp();
  const { settings, update } = useSettings();
  const { t, lang, n } = useI18n();
  const videoRef = useRef<HTMLVideoElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const recRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const startedAtRef = useRef(0);
  const timersRef = useRef<number[]>([]);
  const finishedRef = useRef(false);
  const [phase, setPhase] = useState<Phase>('starting');
  const [error, setError] = useState<MessageKey | null>(null);
  const [count, setCount] = useState(0);
  const [elapsed, setElapsed] = useState(0);
  const [canSwitch, setCanSwitch] = useState(false);
  const nativeRef = useRef<HTMLInputElement>(null);
  const albumRef = useRef<HTMLInputElement>(null);
  const limit = settings.clipLimit;
  const ex = settings.exercise, view = settings.view;
  const facing = settings.facing;
  const landscape = ex === 'pushup' && view === 'side';

  const clearTimers = () => { timersRef.current.forEach((h) => { clearTimeout(h); clearInterval(h); }); timersRef.current = []; };

  const stopTracks = useCallback(() => {
    streamRef.current?.getTracks().forEach((tr) => tr.stop());
    streamRef.current = null;
    if (videoRef.current) videoRef.current.srcObject = null;
  }, []);

  const startCamera = useCallback(async (face: 'user' | 'environment') => {
    stopTracks();
    setPhase('starting');
    setError(null);
    if (!window.isSecureContext) { setError('errInsecure'); setPhase('error'); return; }
    if (!navigator.mediaDevices?.getUserMedia || pickRecorderMime() === null) { setPhase('native'); return; }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: false,
        video: {
          facingMode: { ideal: face },
          width: { ideal: landscape ? 1280 : 720 },
          height: { ideal: landscape ? 720 : 1280 },
          frameRate: { ideal: 30, max: 30 },
        },
      });
      streamRef.current = stream;
      const v = videoRef.current;
      if (v) {
        v.srcObject = stream;
        v.muted = true;
        await v.play().catch(() => undefined);
      }
      try {
        const devs = await navigator.mediaDevices.enumerateDevices();
        setCanSwitch(devs.filter((d) => d.kind === 'videoinput').length > 1);
      } catch { setCanSwitch(false); }
      setPhase('ready');
    } catch (e) {
      setError(cameraError(e));
      setPhase('error');
    }
  }, [landscape, stopTracks]);

  const finish = useCallback((reason: 'stop' | 'limit' | 'interrupted') => {
    const rec = recRef.current;
    if (!rec || finishedRef.current) return;
    finishedRef.current = true;
    clearTimers();
    setPhase('finishing');
    const seconds = (performance.now() - startedAtRef.current) / 1000;
    rec.onstop = () => {
      const type = rec.mimeType || chunksRef.current[0]?.type || 'video/webm';
      const blob = new Blob(chunksRef.current, { type });
      chunksRef.current = [];
      recRef.current = null;
      stopTracks();
      app.setBusy(false);
      if (blob.size === 0 || seconds < 0.8) { app.toast(t('errCorruptVideo')); void startCamera(facing); finishedRef.current = false; return; }
      if (reason === 'limit') app.toast(t('captureLimitReached', { s: limit }));
      if (reason === 'interrupted') app.toast(t('captureInterrupted', { s: Math.round(seconds) }));
      app.navigate({ name: 'analyze', job: { blob, source: 'camera', exercise: ex, view, knownDuration: seconds, limit } }, { replace: true });
    };
    try { rec.requestData(); } catch { /* ignore */ }
    try { rec.stop(); } catch { rec.onstop?.(new Event('stop')); }
  }, [app, ex, facing, limit, startCamera, stopTracks, t, view]);

  const beginRecording = useCallback(() => {
    const stream = streamRef.current;
    if (!stream) return;
    const mime = pickRecorderMime();
    let rec: MediaRecorder;
    try {
      rec = mime ? new MediaRecorder(stream, { mimeType: mime, videoBitsPerSecond: 4_000_000 }) : new MediaRecorder(stream);
    } catch {
      setError('errRecorderUnsupported');
      setPhase('error');
      return;
    }
    chunksRef.current = [];
    finishedRef.current = false;
    rec.ondataavailable = (e) => { if (e.data && e.data.size) chunksRef.current.push(e.data); };
    rec.onerror = () => finish('interrupted');
    recRef.current = rec;
    rec.start(1000);
    startedAtRef.current = performance.now();
    setElapsed(0);
    setPhase('recording');
    app.setBusy(true);
    if (settings.voice) speak(t('speakGo'), lang);
    const tick = window.setInterval(() => {
      const s = (performance.now() - startedAtRef.current) / 1000;
      setElapsed(s);
      if (s >= limit) finish('limit');
    }, 200);
    timersRef.current.push(tick);
  }, [app, finish, lang, limit, settings.voice, t]);

  const onRecordPress = () => {
    if (phase !== 'ready') return;
    const c = settings.countdown;
    if (!c) { beginRecording(); return; }
    setPhase('countdown');
    setCount(c);
    if (settings.voice) speak(spokenNumber(c, lang), lang);
    let left = c;
    const h = window.setInterval(() => {
      left -= 1;
      if (left <= 0) {
        clearInterval(h);
        beginRecording();
        return;
      }
      setCount(left);
      if (settings.voice) speak(spokenNumber(left, lang), lang);
    }, 1000);
    timersRef.current.push(h);
  };

  const cancelCountdown = () => { clearTimers(); setPhase('ready'); };

  useEffect(() => {
    void loadVoices();
    void startCamera(facing);
    const onHide = () => {
      if (document.visibilityState === 'hidden') {
        if (recRef.current && !finishedRef.current) finish('interrupted');
        else if (!recRef.current) { clearTimers(); stopTracks(); setPhase('starting'); }
      } else if (!recRef.current && !streamRef.current && !finishedRef.current) {
        void startCamera(facing);
      }
    };
    document.addEventListener('visibilitychange', onHide);
    window.addEventListener('pagehide', onHide);
    return () => {
      document.removeEventListener('visibilitychange', onHide);
      window.removeEventListener('pagehide', onHide);
      clearTimers();
      const rec = recRef.current;
      if (rec && rec.state !== 'inactive') { rec.onstop = null; try { rec.stop(); } catch { /* ignore */ } }
      recRef.current = null;
      stopTracks();
      app.setBusy(false);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const switchCamera = () => {
    const next = facing === 'user' ? 'environment' : 'user';
    update({ facing: next });
    void startCamera(next);
  };

  const onNativeFile = (f: File | undefined, source: 'camera' | 'import') => {
    if (!f) return;
    app.navigate({ name: 'analyze', job: { blob: f, source, exercise: ex, view, limit: source === 'camera' ? limit : IMPORT_LIMIT } }, { replace: true });
  };

  const remaining = Math.max(0, Math.ceil(limit - elapsed));
  const mm = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;

  return (
    <div className={`screen capture on-stage ${landscape ? 'is-landscape' : ''}`}>
      <header className="capture-top">
        <IconButton icon="close" label={t('captureCancel')} onClick={() => app.back()} />
        <p className="capture-title">
          {t(EX_NAME[ex])} · {t(view === 'side' ? 'captureSideHint' : 'captureFrontHint')}
        </p>
        {canSwitch && phase === 'ready' ? <IconButton icon="switchCamera" label={t('captureSwitch')} onClick={switchCamera} /> : <span className="topbar-spacer" />}
      </header>

      <div className="capture-view">
        <video ref={videoRef} className={`capture-video ${facing === 'user' ? 'is-mirrored' : ''}`} muted playsInline autoPlay aria-hidden="true" />
        {(phase === 'ready' || phase === 'countdown' || phase === 'recording') && <FrameGuide landscape={landscape} recording={phase === 'recording'} />}
        {phase === 'starting' && <p className="capture-status" role="status">{t('captureStarting')}</p>}
        {phase === 'countdown' && (
          <div className="countdown" role="status" aria-live="assertive" aria-label={t('captureCountdownLabel', { s: count })}>
            <span className="countdown-num num" aria-hidden="true">{count}</span>
            <span className="countdown-text">{t('captureGetReady')}</span>
          </div>
        )}
        {phase === 'recording' && (
          <div className="rec-badge" role="status">
            <span className="rec-dot" aria-hidden="true" />
            <span>{t('captureRecording')}</span>
            <span className="num">{mm(elapsed)}</span>
          </div>
        )}
        {(phase === 'error' || phase === 'native') && (
          <div className="capture-fallback" role={phase === 'error' ? 'alert' : undefined}>
            <Icon name={phase === 'error' ? 'warning' : 'camera'} size={40} />
            <p>{phase === 'error' && error ? t(error) : t('captureNativeNote')}</p>
            {phase === 'native' && (
              <Button variant="stage-primary" size="l" block icon="camera" onClick={() => nativeRef.current?.click()}>{t('captureNative')}</Button>
            )}
            <Button variant="stage" size="l" block icon="album" onClick={() => albumRef.current?.click()}>{t('pickFromAlbum')}</Button>
            {phase === 'error' && error !== 'errCameraDenied' && error !== 'errInsecure' && (
              <Button variant="stage" block onClick={() => void startCamera(facing)}>{t('retry')}</Button>
            )}
          </div>
        )}
        <input ref={nativeRef} type="file" accept="video/*" capture="environment" className="visually-hidden" tabIndex={-1} aria-hidden="true"
          onChange={(e) => { onNativeFile(e.target.files?.[0], 'camera'); e.target.value = ''; }} />
        <input ref={albumRef} type="file" accept="video/*,.mp4,.mov,.m4v,.webm" className="visually-hidden" tabIndex={-1} aria-hidden="true"
          onChange={(e) => { onNativeFile(e.target.files?.[0], 'import'); e.target.value = ''; }} />
      </div>

      <div className="capture-panel">
        {phase === 'ready' && (
          <>
            <p className="capture-tip">{t(tipKey(ex, view))}</p>
            <Segmented
              tone="stage"
              label={t('captureCountdown')}
              value={settings.countdown}
              onChange={(v) => update({ countdown: v })}
              options={[
                { value: 0, label: t('countdownOff') },
                { value: 5, label: t('countdownSeconds', { s: 5 }) },
                { value: 10, label: t('countdownSeconds', { s: 10 }) },
              ]}
            />
          </>
        )}
        {phase === 'recording' && <p className="capture-remaining num" aria-live="off">{t('captureRemaining', { s: n(remaining) })}</p>}
        <div className="capture-controls">
          {phase === 'ready' && (
            <button type="button" className="shutter" onClick={onRecordPress} aria-label={t('captureStart')}>
              <span className="shutter-inner" />
            </button>
          )}
          {phase === 'countdown' && <Button variant="stage" size="l" onClick={cancelCountdown}>{t('cancel')}</Button>}
          {phase === 'recording' && (
            <button type="button" className="shutter is-recording" onClick={() => finish('stop')} aria-label={t('captureStopLabel')}>
              <span className="shutter-inner" />
              <span className="shutter-caption">{t('captureStop')}</span>
            </button>
          )}
        </div>
        {(phase === 'ready' || phase === 'recording') && (
          <p className="capture-note"><Icon name="lock" size={18} /> {t('captureNoAudio')} · {t('clipLimitNote', { s: limit })}</p>
        )}
      </div>
    </div>
  );
}

function FrameGuide({ landscape, recording }: { landscape: boolean; recording: boolean }) {
  // Dashed body outline in the shared joint-and-segment language: head, torso and limbs.
  return (
    <svg className={`frame-guide ${recording ? 'is-recording' : ''}`} viewBox={landscape ? '0 0 160 90' : '0 0 90 160'} preserveAspectRatio="xMidYMid meet" aria-hidden="true">
      {landscape ? (
        <g fill="none" stroke="currentColor" strokeWidth="1.2" strokeDasharray="3 3" strokeLinecap="round">
          <rect x="8" y="8" width="144" height="74" rx="6" />
          <circle cx="128" cy="46" r="5" />
          <path d="M120 52 L70 58 L30 66 M112 54 L116 70" />
        </g>
      ) : (
        <g fill="none" stroke="currentColor" strokeWidth="1.2" strokeDasharray="3 3" strokeLinecap="round">
          <rect x="10" y="8" width="70" height="144" rx="6" />
          <circle cx="45" cy="28" r="8" />
          <path d="M45 37 L45 84 M33 42 L57 42 M45 84 L36 116 L36 146 M45 84 L54 116 L54 146 M33 42 L28 66 M57 42 L62 66" />
        </g>
      )}
    </svg>
  );
}
