/**
 * The FormIQ mark: two limb segments meeting at a joint, with the measured angle arc.
 * The same geometry (rounded segments, ringed joint, arc) recurs in the exercise
 * illustrations, the rep markers and the video overlays.
 */
export const MARK = {
  joint: [17, 31] as const,
  a: [36, 12] as const,
  b: [40, 31] as const,
  arcR: 11,
};

export function arcPath(cx: number, cy: number, r: number, a0: number, a1: number): string {
  const x0 = cx + r * Math.cos(a0), y0 = cy + r * Math.sin(a0);
  const x1 = cx + r * Math.cos(a1), y1 = cy + r * Math.sin(a1);
  let d = a1 - a0;
  while (d > Math.PI) d -= 2 * Math.PI;
  while (d < -Math.PI) d += 2 * Math.PI;
  const sweep = d > 0 ? 1 : 0;
  return `M${x0.toFixed(2)} ${y0.toFixed(2)}A${r} ${r} 0 0 ${sweep} ${x1.toFixed(2)} ${y1.toFixed(2)}`;
}

export function LogoMark({ size = 32, tone = 'jade', title }: { size?: number; tone?: 'jade' | 'ivory' | 'mint'; title?: string }) {
  const [jx, jy] = MARK.joint;
  const [ax, ay] = MARK.a;
  const [bx, by] = MARK.b;
  const line = tone === 'jade' ? 'var(--jade)' : tone === 'mint' ? 'var(--mint)' : 'var(--ivory)';
  const arc = tone === 'jade' ? 'var(--jade)' : tone === 'mint' ? 'var(--mint)' : 'var(--mint)';
  const ring = tone === 'jade' ? 'var(--ivory)' : 'var(--stage)';
  const a0 = Math.atan2(by - jy, bx - jx), a1 = Math.atan2(ay - jy, ax - jx);
  return (
    <svg width={size} height={size} viewBox="0 0 48 48" role={title ? 'img' : undefined} aria-label={title} aria-hidden={title ? undefined : true}>
      <path d={arcPath(jx, jy, MARK.arcR, a0, a1)} fill="none" stroke={arc} strokeWidth="2.6" strokeLinecap="round" opacity={tone === 'jade' ? 0.55 : 1} />
      <path d={`M${ax} ${ay}L${jx} ${jy}L${bx} ${by}`} fill="none" stroke={line} strokeWidth="4.4" strokeLinecap="round" strokeLinejoin="round" />
      <circle cx={ax} cy={ay} r="3.4" fill={line} />
      <circle cx={bx} cy={by} r="3.4" fill={line} />
      <circle cx={jx} cy={jy} r="5.6" fill={line} stroke={ring} strokeWidth="2.4" />
    </svg>
  );
}

export function Wordmark({ compact }: { compact?: boolean }) {
  return (
    <span className="wordmark">
      <LogoMark size={compact ? 28 : 34} />
      <span className="wordmark-text">
        <span className="wordmark-name">FormIQ</span>
        {!compact && <span className="wordmark-sub" lang="zh-CN">动作回看</span>}
      </span>
    </span>
  );
}
