import { useI18n } from '../i18n';
import { IconButton, Segmented } from '../components/ui';
import type { Playback } from './playback';
import { usePlaybackState } from './useMedia';
import { useEffect, useRef } from 'react';

export const SPEEDS = [0.25, 0.5, 1] as const;

export function TimeReadout({ playback, duration }: { playback: Playback; duration: number }) {
  const { n, t } = useI18n();
  const ref = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    const paint = (time: number) => { if (ref.current) ref.current.textContent = n(time, 1); };
    paint(playback.time());
    return playback.onFrame(paint);
  }, [playback, n]);
  return (
    <p className="time-readout num" aria-hidden="true">
      <span ref={ref}>0.0</span> / {n(duration, 1)} {t('unitSec')}
    </p>
  );
}

export function Transport({ playback, onStep, onRep, hasReps, loop, onLoop, joints, onJoints, angles, onAngles, showAngles, fullscreen, onFullscreen, compact }: {
  playback: Playback;
  onStep: (dir: 1 | -1) => void;
  onRep?: (dir: 1 | -1) => void;
  hasReps: boolean;
  loop?: boolean;
  onLoop?: () => void;
  joints?: boolean;
  onJoints?: () => void;
  angles?: boolean;
  onAngles?: () => void;
  showAngles?: boolean;
  fullscreen?: boolean;
  onFullscreen?: () => void;
  compact?: boolean;
}) {
  const { t } = useI18n();
  const { paused, rate } = usePlaybackState(playback);
  return (
    <div className="transport">
      <div className="transport-main">
        {onRep && <IconButton icon="prevRep" label={t('prevRep')} onClick={() => onRep(-1)} disabled={!hasReps} />}
        <IconButton icon="stepBack" label={t('prevFrame')} onClick={() => { playback.pause(); onStep(-1); }} />
        <IconButton
          icon={paused ? 'play' : 'pause'}
          label={paused ? t('play') : t('pause')}
          variant="primary"
          size={64}
          onClick={() => (paused ? playback.play() : playback.pause())}
        />
        <IconButton icon="stepForward" label={t('nextFrame')} onClick={() => { playback.pause(); onStep(1); }} />
        {onRep && <IconButton icon="nextRep" label={t('nextRep')} onClick={() => onRep(1)} disabled={!hasReps} />}
      </div>
      <div className="transport-sub">
        <Segmented
          tone="stage"
          label={t('speed')}
          hideLabel
          value={rate as (typeof SPEEDS)[number]}
          onChange={(v) => playback.setRate(v)}
          options={SPEEDS.map((s) => ({ value: s, label: `${s}×` }))}
        />
        {!compact && (
          <div className="transport-toggles">
            {onLoop && <IconButton icon="loop" label={t('loopRep')} caption={t('loopRep')} pressed={!!loop} onClick={onLoop} disabled={!hasReps} />}
            {onJoints && <IconButton icon="joints" label={t('showJoints')} caption={t('showJoints')} pressed={!!joints} onClick={onJoints} />}
            {onAngles && showAngles && <IconButton icon="angle" label={t('overlayAngles')} caption={t('overlayAngles')} pressed={!!angles} onClick={onAngles} />}
            {onFullscreen && <IconButton icon={fullscreen ? 'exitFullscreen' : 'fullscreen'} label={fullscreen ? t('exitFullscreen') : t('fullscreen')} caption={fullscreen ? t('exitFullscreen') : t('fullscreen')} onClick={onFullscreen} />}
          </div>
        )}
      </div>
    </div>
  );
}
