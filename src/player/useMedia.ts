import { useEffect, useState, useSyncExternalStore } from 'react';
import { videoUrl, type Session } from '../app/session';
import type { RawSample } from '../engine/types';
import { VideoPlayback, VirtualPlayback, type Playback } from './playback';

export interface Media {
  playback: Playback;
  video: HTMLVideoElement | null;
  /** Generated example frames (demo only). */
  demo: RawSample[] | null;
}

/** Create the playback source for a session: its video, the demo animation, or a bare clock. */
export function useMedia(session: Session | null | undefined): Media | null {
  const [media, setMedia] = useState<Media | null>(null);
  useEffect(() => {
    if (!session) { setMedia(null); return; }
    let m: Media;
    const url = session.source !== 'demo' ? videoUrl(session) : null;
    if (url) {
      const v = document.createElement('video');
      v.muted = true;
      v.defaultMuted = true;
      v.playsInline = true;
      v.setAttribute('playsinline', '');
      v.setAttribute('webkit-playsinline', '');
      v.setAttribute('aria-hidden', 'true');
      v.disableRemotePlayback = true;
      v.preload = 'auto';
      v.className = 'stage-video';
      v.src = url;
      m = { playback: new VideoPlayback(v, session.duration), video: v, demo: null };
    } else {
      m = { playback: new VirtualPlayback(session.source === 'demo' ? session.duration : session.result.duration), video: null, demo: session.source === 'demo' ? session.samples ?? null : null };
    }
    setMedia(m);
    return () => {
      m.playback.destroy();
      if (m.video) {
        m.video.pause();
        m.video.removeAttribute('src');
        m.video.load();
      }
    };
  }, [session]);
  return media;
}

/** Re-render on play/pause/rate changes (not per frame). */
export function usePlaybackState(pb: Playback | null | undefined): { paused: boolean; rate: number; duration: number } {
  const key = useSyncExternalStore(
    (cb) => (pb ? pb.onState(cb) : () => undefined),
    () => (pb ? `${pb.paused() ? 1 : 0}|${pb.rate()}|${pb.duration().toFixed(3)}` : '1|1|0'),
  );
  const [p, r, d] = key.split('|');
  return { paused: p === '1', rate: Number(r), duration: Number(d) };
}
