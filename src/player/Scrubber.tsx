import { useEffect, useRef } from 'react';
import type { Rep } from '../engine/types';
import { useI18n } from '../i18n';
import type { Playback } from './playback';

/**
 * Accessible slider over the clip with rep boundaries. Arrow keys step one measured frame,
 * Page keys one second. Dragging pauses playback and seeks precisely (coalesced).
 */
export function Scrubber({ playback, duration, analysed, reps, selected, onSelectRep, stepFrame, start = 0, end }: {
  playback: Playback;
  duration: number;
  analysed: number;
  reps: Rep[];
  selected: number | null;
  onSelectRep?: (n: number) => void;
  stepFrame: (dir: 1 | -1) => void;
  /** Optional window (compare view). */
  start?: number;
  end?: number;
}) {
  const { t, n } = useI18n();
  const trackRef = useRef<HTMLDivElement>(null);
  const thumbRef = useRef<HTMLDivElement>(null);
  const fillRef = useRef<HTMLDivElement>(null);
  const sliderRef = useRef<HTMLDivElement>(null);
  const dragging = useRef(false);
  const wasPlaying = useRef(false);
  const lo = start, hi = end ?? duration;
  const span = Math.max(0.001, hi - lo);
  const pct = (time: number) => Math.max(0, Math.min(100, ((time - lo) / span) * 100));

  useEffect(() => {
    let lastAria = -1;
    const paint = (time: number) => {
      const p = pct(time);
      if (thumbRef.current) thumbRef.current.style.left = `${p}%`;
      if (fillRef.current) fillRef.current.style.width = `${p}%`;
      const s = sliderRef.current;
      if (s && (playback.paused() || Math.abs(time - lastAria) > 1)) {
        lastAria = time;
        s.setAttribute('aria-valuenow', time.toFixed(2));
        s.setAttribute('aria-valuetext', t('scrubberValue', { t: n(time, 1), d: n(duration, 1) }));
      }
    };
    paint(playback.time());
    const off1 = playback.onFrame(paint);
    const off2 = playback.onState(() => paint(playback.time()));
    return () => { off1(); off2(); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [playback, lo, hi, duration]);

  const timeAt = (clientX: number) => {
    const r = trackRef.current!.getBoundingClientRect();
    const u = Math.max(0, Math.min(1, (clientX - r.left) / r.width));
    return lo + u * span;
  };

  return (
    <div className="scrubber">
      <div
        ref={sliderRef}
        className="scrubber-hit"
        role="slider"
        tabIndex={0}
        aria-label={t('scrubber')}
        aria-valuemin={lo}
        aria-valuemax={hi}
        onPointerDown={(e) => {
          if (e.button !== 0) return;
          (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
          dragging.current = true;
          wasPlaying.current = !playback.paused();
          playback.pause();
          playback.seek(timeAt(e.clientX));
        }}
        onPointerMove={(e) => { if (dragging.current) playback.seek(timeAt(e.clientX)); }}
        onPointerUp={(e) => {
          if (!dragging.current) return;
          dragging.current = false;
          playback.seek(timeAt(e.clientX));
          if (wasPlaying.current) playback.play();
        }}
        onPointerCancel={() => { dragging.current = false; }}
        onKeyDown={(e) => {
          const cur = playback.time();
          let handled = true;
          if (e.key === 'ArrowRight' || e.key === 'ArrowUp') { playback.pause(); stepFrame(1); }
          else if (e.key === 'ArrowLeft' || e.key === 'ArrowDown') { playback.pause(); stepFrame(-1); }
          else if (e.key === 'PageUp') playback.seek(Math.min(hi, cur + 1));
          else if (e.key === 'PageDown') playback.seek(Math.max(lo, cur - 1));
          else if (e.key === 'Home') playback.seek(lo);
          else if (e.key === 'End') playback.seek(hi);
          else handled = false;
          if (handled) e.preventDefault();
        }}
      >
        <div ref={trackRef} className="scrubber-track">
          {analysed < hi - 0.05 && <div className="scrubber-unanalysed" style={{ left: `${pct(analysed)}%`, right: 0 }} />}
          <div ref={fillRef} className="scrubber-fill" />
          {reps.map((r) => (
            <div
              key={r.n}
              className={`scrubber-rep ${selected === r.n ? 'is-selected' : ''} ${r.flags.length ? 'is-flagged' : ''}`}
              style={{ left: `${pct(r.start)}%`, width: `${Math.max(0.6, pct(r.end) - pct(r.start))}%` }}
            >
              <span className="scrubber-turn" style={{ left: `${((r.turn - r.start) / Math.max(0.01, r.end - r.start)) * 100}%` }} />
            </div>
          ))}
          <div ref={thumbRef} className="scrubber-thumb" />
        </div>
      </div>
      {onSelectRep && reps.length > 0 && (
        <div className="scrubber-labels" aria-hidden="true">
          {reps.map((r) => (
            <button
              key={r.n}
              type="button"
              tabIndex={-1}
              className={`scrubber-label num ${selected === r.n ? 'is-selected' : ''}`}
              style={{ left: `${pct(r.turn)}%` }}
              onClick={() => onSelectRep(r.n)}
            >
              {r.n}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
