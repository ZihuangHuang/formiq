/**
 * Target times that still need a frame after the playback pass. Playback can skip frames
 * (hidden page, busy phone, throttled decoder); any stretch longer than 2.5 sample steps
 * is filled in by seeking, so a skipped stretch can never pass for "no movement".
 */
export function missingTimes(times: number[], step: number, end: number): number[] {
  const out: number[] = [];
  const pts = [...times].sort((a, b) => a - b);
  let prev = -step;
  for (const t of [...pts, end + step]) {
    if (t - prev > 2.5 * step) {
      for (let x = prev + step; x < t - step * 0.5 && x <= end + 1e-9; x += step) out.push(Math.max(0, Math.min(x, end - 0.001)));
    }
    prev = Math.max(prev, t);
  }
  return out;
}
