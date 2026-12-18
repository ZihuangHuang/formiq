import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import type { AnalysisResult } from '../engine/types';
import { useI18n } from '../i18n';
import { Icon } from '../components/Icon';
import { containRect, drawDemoFigure, drawOverlay, nearestIndex, poseAt, type OverlayToggles, type Rect } from './overlay';
import { floorIndex } from './playback';
import type { Media } from './useMedia';

/**
 * The dark video stage: media (video, demo animation or nothing), the overlay canvas and
 * small status badges. Overlays are drawn inside the presented-frame callback so marks stay
 * on the frame they were measured on.
 */
export function Stage({ media, result, toggles, analysed, demo, label, children, dataOnly }: {
  media: Media;
  result: AnalysisResult;
  toggles: OverlayToggles;
  analysed: number;
  demo?: boolean;
  label?: ReactNode;
  children?: ReactNode;
  dataOnly?: ReactNode;
}) {
  const { t } = useI18n();
  const frameRef = useRef<HTMLDivElement>(null);
  const hostRef = useRef<HTMLDivElement>(null);
  const footRef = useRef<HTMLCanvasElement>(null);
  const overRef = useRef<HTMLCanvasElement>(null);
  const [repBadge, setRepBadge] = useState<{ n: number; total: number } | null>(null);
  const [gap, setGap] = useState(false);
  const togglesRef = useRef(toggles);
  togglesRef.current = toggles;

  const times = useMemo(() => Float64Array.from(result.tracked, (s) => s.t), [result]);
  const demoTimes = useMemo(() => (media.demo ? Float64Array.from(media.demo, (s) => s.t) : null), [media.demo]);
  const maxGap = Math.max(0.08, 1.5 / Math.max(1, result.sampleRate));
  const main = result.series[result.main];
  const ar = result.width && result.height ? result.width / result.height : 16 / 9;

  // Mount the video element.
  useEffect(() => {
    const host = hostRef.current;
    const v = media.video;
    if (!host || !v) return;
    host.appendChild(v);
    return () => { if (v.parentNode === host) host.removeChild(v); };
  }, [media.video]);

  useEffect(() => {
    const frame = frameRef.current;
    if (!frame) return;
    let rect: Rect = { x: 0, y: 0, w: 0, h: 0 };
    let dpr = 1;
    let lastRep = -2;
    let lastGap = false;
    const size = () => {
      const w = frame.clientWidth, h = frame.clientHeight;
      dpr = Math.min(2.5, window.devicePixelRatio || 1);
      for (const c of [overRef.current, footRef.current]) {
        if (!c) continue;
        c.width = Math.round(w * dpr);
        c.height = Math.round(h * dpr);
        c.style.width = `${w}px`;
        c.style.height = `${h}px`;
      }
      const mw = media.video?.videoWidth || result.width, mh = media.video?.videoHeight || result.height;
      rect = containRect(w, h, mw, mh);
    };
    const draw = (time: number) => {
      // demo footage
      const fc = footRef.current;
      if (fc && media.demo && demoTimes) {
        const g = fc.getContext('2d')!;
        g.setTransform(dpr, 0, 0, dpr, 0, 0);
        g.clearRect(0, 0, fc.width, fc.height);
        const i = Math.max(0, floorIndex(demoTimes, time));
        const a = media.demo[i], b = media.demo[i + 1];
        const pa = a?.poses[0];
        if (pa) {
          let pose = pa;
          const pb = b?.poses[0];
          if (pb && b && a && b.t > a.t) {
            const u = Math.max(0, Math.min(1, (time - a.t) / (b.t - a.t)));
            pose = pa.map((v, k) => (k % 4 < 2 ? v + ((pb[k] as number) - v) * u : v)) as Float32Array;
          }
          drawDemoFigure(g, rect, pose, result.width, result.height);
        }
      }
      const oc = overRef.current;
      if (!oc) return;
      const g = oc.getContext('2d')!;
      g.setTransform(dpr, 0, 0, dpr, 0, 0);
      g.clearRect(0, 0, oc.width, oc.height);
      const tg = togglesRef.current;
      const inAnalysed = time <= analysed + 0.05;
      const hit = result.tracked.length && inAnalysed ? poseAt(result.tracked, times, time, maxGap) : null;
      if (hit && (tg.joints || tg.angles)) {
        const k = main ? nearestIndex(main.t, time, maxGap) : -1;
        drawOverlay({
          ctx: g,
          rect,
          dpr,
          result,
          pose: hit.pose,
          value: k >= 0 && main ? (main.smooth[k] as number) : NaN,
          quality: k >= 0 && main ? (main.quality[k] as number) : NaN,
          toggles: tg,
          labels: { left: t('markLeft'), right: t('markRight'), uncertain: '?' },
          emphasis: false,
        });
      }
      const isGap = result.tracked.length > 0 && inAnalysed && !hit && (tg.joints || tg.angles);
      if (isGap !== lastGap) { lastGap = isGap; setGap(isGap); }
      // rep indicator
      let cur = -1;
      for (const r of result.reps) if (time >= r.start - 0.05 && time <= r.end + 0.05) { cur = r.n; break; }
      if (cur !== lastRep) { lastRep = cur; setRepBadge(cur > 0 ? { n: cur, total: result.counts.total } : null); }
    };
    size();
    draw(media.playback.time());
    const ro = new ResizeObserver(() => { size(); draw(media.playback.time()); });
    ro.observe(frame);
    const onMeta = () => { size(); draw(media.playback.time()); };
    media.video?.addEventListener('loadedmetadata', onMeta);
    media.video?.addEventListener('loadeddata', onMeta);
    const off = media.playback.onFrame(draw);
    const offState = media.playback.onState(() => draw(media.playback.time()));
    return () => {
      ro.disconnect();
      off();
      offState();
      media.video?.removeEventListener('loadedmetadata', onMeta);
      media.video?.removeEventListener('loadeddata', onMeta);
    };
  }, [media, result, times, demoTimes, maxGap, main, analysed, t]);

  // Redraw on toggle changes.
  useEffect(() => { media.playback.seek(media.playback.time()); }, [toggles.joints, toggles.angles, media.playback]);

  return (
    <div className="stage-frame-wrap">
      <div ref={frameRef} className="stage-frame" style={{ ['--ar' as string]: String(ar) }}>
        <div ref={hostRef} className="stage-media" />
        {media.demo && <canvas ref={footRef} className="stage-canvas" aria-hidden="true" />}
        {!media.video && !media.demo && dataOnly}
        <canvas ref={overRef} className="stage-canvas stage-overlay" aria-hidden="true" />
        {demo && (
          <div className="demo-badge" role="note">
            <Icon name="info" size={18} />
            <span>{t('demoBadge')}</span>
          </div>
        )}
        {label && <div className="stage-label">{label}</div>}
        {repBadge && (
          <div className="rep-badge num" aria-hidden="true">
            <svg width="22" height="22" viewBox="0 0 48 48"><path d="M36 12L17 31L40 31" fill="none" stroke="currentColor" strokeWidth="5" strokeLinecap="round" strokeLinejoin="round" /><circle cx="17" cy="31" r="6" fill="currentColor" /></svg>
            <span>{t('repN', { n: repBadge.n })}</span>
            <span className="rep-badge-total">/ {repBadge.total}</span>
          </div>
        )}
        {gap && (
          <div className="gap-chip" role="status">
            <Icon name="warning" size={16} />
            <span>{t('gapNow')}</span>
          </div>
        )}
        {children}
      </div>
    </div>
  );
}
