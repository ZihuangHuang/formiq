import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';

export interface PlotLine {
  x: ArrayLike<number>;
  y: ArrayLike<number>;
  /** Break the line where the run id changes (tracking segments). */
  run?: ArrayLike<number>;
  color: string;
  width?: number;
  dash?: string;
  label: string;
}
export interface PlotBand { x0: number; x1: number; selected?: boolean; label?: string }
export interface PlotRule { y: number; label: string }

/**
 * Lightweight SVG time-series plot. Missing values are drawn as gaps (never interpolated).
 * Tapping or dragging calls onSeek with the x value.
 */
export function Plot({ lines, bands = [], rules = [], xDomain, yDomain, yTicks, xTicks, fmtY, fmtX, height = 220, ariaLabel, onSeek, playhead, xLabel, yLabel, children }: {
  lines: PlotLine[];
  bands?: PlotBand[];
  rules?: PlotRule[];
  xDomain: [number, number];
  yDomain: [number, number];
  yTicks: number[];
  xTicks?: number[];
  fmtY: (v: number) => string;
  fmtX: (v: number) => string;
  height?: number;
  ariaLabel: string;
  onSeek?: (x: number) => void;
  /** Subscribe to the playhead position. */
  playhead?: (cb: (x: number) => void) => () => void;
  xLabel?: string;
  yLabel?: string;
  children?: ReactNode;
}) {
  const wrapRef = useRef<HTMLDivElement>(null);
  const headRef = useRef<SVGLineElement>(null);
  const [w, setW] = useState(320);
  useEffect(() => {
    const el = wrapRef.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setW(Math.max(240, el.clientWidth)));
    ro.observe(el);
    setW(Math.max(240, el.clientWidth));
    return () => ro.disconnect();
  }, []);
  const pad = { l: 46, r: 12, t: 12, b: 30 };
  const iw = w - pad.l - pad.r, ih = height - pad.t - pad.b;
  const [x0, x1] = xDomain, [y0, y1] = yDomain;
  const X = (x: number) => pad.l + ((x - x0) / Math.max(1e-9, x1 - x0)) * iw;
  const Y = (y: number) => pad.t + (1 - (y - y0) / Math.max(1e-9, y1 - y0)) * ih;
  const ticksX = useMemo(() => {
    if (xTicks) return xTicks;
    const span = x1 - x0;
    const step = span > 60 ? 10 : span > 24 ? 5 : span > 8 ? 2 : span > 3 ? 1 : 0.5;
    const out: number[] = [];
    for (let v = Math.ceil(x0 / step) * step; v <= x1 + 1e-9; v += step) out.push(+v.toFixed(3));
    return out;
  }, [x0, x1, xTicks]);

  const paths = useMemo(() => lines.map((ln) => {
    let d = '';
    let pen = false;
    let lastRun: number | undefined;
    for (let i = 0; i < ln.x.length; i++) {
      const x = ln.x[i] as number, y = ln.y[i] as number;
      const run = ln.run ? (ln.run[i] as number) : 0;
      if (!Number.isFinite(y) || !Number.isFinite(x) || run < 0 || x < x0 || x > x1) { pen = false; continue; }
      if (pen && ln.run && run !== lastRun) pen = false;
      d += `${pen ? 'L' : 'M'}${X(x).toFixed(1)} ${Y(Math.max(y0, Math.min(y1, y))).toFixed(1)}`;
      pen = true;
      lastRun = run;
    }
    return d;
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }), [lines, w, height, x0, x1, y0, y1]);

  useEffect(() => {
    if (!playhead) return;
    return playhead((x) => {
      const el = headRef.current;
      if (!el) return;
      const px = X(Math.max(x0, Math.min(x1, x)));
      el.setAttribute('x1', String(px));
      el.setAttribute('x2', String(px));
      el.style.opacity = x >= x0 && x <= x1 ? '1' : '0';
    });
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [playhead, w, x0, x1]);

  const seekAt = (clientX: number, el: Element) => {
    if (!onSeek) return;
    const r = el.getBoundingClientRect();
    const px = ((clientX - r.left) / r.width) * w;
    onSeek(x0 + ((px - pad.l) / iw) * (x1 - x0));
  };

  return (
    <div ref={wrapRef} className="plot">
      <svg
        width={w}
        height={height}
        viewBox={`0 0 ${w} ${height}`}
        role="img"
        aria-label={ariaLabel}
        className={onSeek ? 'is-seekable' : ''}
        onPointerDown={(e) => { (e.currentTarget as Element).setPointerCapture(e.pointerId); seekAt(e.clientX, e.currentTarget); }}
        onPointerMove={(e) => { if (e.buttons) seekAt(e.clientX, e.currentTarget); }}
      >
        {bands.map((b, i) => (
          <rect key={i} x={X(b.x0)} y={pad.t} width={Math.max(1, X(b.x1) - X(b.x0))} height={ih} className={`plot-band ${b.selected ? 'is-selected' : ''}`} />
        ))}
        {yTicks.map((v) => (
          <g key={v}>
            <line x1={pad.l} x2={w - pad.r} y1={Y(v)} y2={Y(v)} className="plot-grid" />
            <text x={pad.l - 8} y={Y(v)} className="plot-tick" textAnchor="end" dominantBaseline="middle">{fmtY(v)}</text>
          </g>
        ))}
        {ticksX.map((v) => (
          <text key={v} x={X(v)} y={height - 8} className="plot-tick" textAnchor="middle">{fmtX(v)}</text>
        ))}
        {rules.map((r, i) => (
          <g key={i}>
            <line x1={pad.l} x2={w - pad.r} y1={Y(r.y)} y2={Y(r.y)} className="plot-rule" />
            <text x={w - pad.r - 2} y={Y(r.y) - 5} className="plot-rule-label" textAnchor="end">{r.label}</text>
          </g>
        ))}
        {lines.map((ln, i) => (
          <path key={i} d={paths[i]} fill="none" stroke={ln.color} strokeWidth={ln.width ?? 2.5} strokeDasharray={ln.dash} strokeLinejoin="round" strokeLinecap="round" />
        ))}
        {bands.map((b, i) => b.label && (
          <text key={'l' + i} x={(X(b.x0) + X(b.x1)) / 2} y={pad.t + 14} className={`plot-band-label num ${b.selected ? 'is-selected' : ''}`} textAnchor="middle">{b.label}</text>
        ))}
        {playhead && <line ref={headRef} x1={pad.l} x2={pad.l} y1={pad.t} y2={pad.t + ih} className="plot-head" />}
        {xLabel && <text x={w - pad.r} y={height - 8} className="plot-axis-label" textAnchor="end" dx={0} dy={-14}>{xLabel}</text>}
        {yLabel && <text x={4} y={pad.t - 2} className="plot-axis-label" dominantBaseline="hanging">{yLabel}</text>}
      </svg>
      {children}
    </div>
  );
}
