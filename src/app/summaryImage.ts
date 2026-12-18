/**
 * Renders the shareable session summary entirely on the device. It contains only the
 * exercise, rep count and simple per-rep numbers — never video frames, faces or landmarks.
 */
import type { I18n } from '../i18n';
import type { Session } from './session';
import { avg } from './session';
import { EX_NAME } from '../screens/Home';
import { headlineText } from '../screens/resultText';

const W = 1080, H = 1350;
const FONT = '"PingFang SC", "Hiragino Sans GB", "Noto Sans SC", "Noto Sans CJK SC", "Microsoft YaHei", system-ui, sans-serif';

export function summaryNumbers(s: Session) {
  const r = s.result;
  const range = r.unit === 'deg' ? avg(r.reps.map((x) => x.range)) : null;
  const tempo = avg(r.reps.map((x) => x.end - x.start));
  return { range, tempo };
}

export function summaryText(s: Session, i18n: I18n): string {
  const { t, n } = i18n;
  const { range } = summaryNumbers(s);
  return t('summaryText', {
    ex: t(EX_NAME[s.exercise]),
    n: s.result.counts.total,
    extra: range !== null ? t('summaryTextRange', { v: n(range) }) : '',
  });
}

export function drawSummary(canvas: HTMLCanvasElement, s: Session, i18n: I18n, includeDate: boolean): void {
  const { t, n } = i18n;
  canvas.width = W;
  canvas.height = H;
  const g = canvas.getContext('2d')!;
  g.fillStyle = '#F6F7F2';
  g.fillRect(0, 0, W, H);
  // card
  g.fillStyle = '#FFFFFF';
  rr(g, 60, 60, W - 120, H - 120, 48);
  g.fill();
  // mark
  const mark = (x: number, y: number, k: number) => {
    g.save();
    g.translate(x, y);
    g.scale(k, k);
    g.strokeStyle = 'rgba(0,100,73,0.55)';
    g.lineWidth = 2.6;
    g.lineCap = 'round';
    g.beginPath();
    const a0 = Math.atan2(0, 23), a1 = Math.atan2(-19, 19);
    g.arc(17, 31, 11, a0, a1, true);
    g.stroke();
    g.strokeStyle = '#006449';
    g.lineWidth = 4.4;
    g.lineJoin = 'round';
    g.beginPath(); g.moveTo(36, 12); g.lineTo(17, 31); g.lineTo(40, 31); g.stroke();
    g.fillStyle = '#006449';
    for (const [cx, cy, r] of [[36, 12, 3.4], [40, 31, 3.4], [17, 31, 5.6]] as const) { g.beginPath(); g.arc(cx, cy, r, 0, Math.PI * 2); g.fill(); }
    g.restore();
  };
  mark(120, 118, 2.2);
  g.fillStyle = '#10241F';
  g.font = `700 44px ${FONT}`;
  g.textBaseline = 'middle';
  g.fillText('FormIQ', 240, 170);
  g.fillStyle = '#56665F';
  g.font = `500 32px ${FONT}`;
  g.fillText(i18n.lang === 'zh' ? '动作回看' : 'Movement Replay', 400, 172);

  // headline
  const r = s.result;
  g.fillStyle = '#006449';
  g.font = `600 40px ${FONT}`;
  g.fillText(`${t(EX_NAME[s.exercise])} · ${t(s.view === 'side' ? 'sideLabel' : 'frontLabel')}`, 120, 300);
  g.fillStyle = '#10241F';
  g.font = `800 200px ${FONT}`;
  g.textBaseline = 'alphabetic';
  const num = String(r.counts.total);
  g.fillText(num, 112, 520);
  const nw = g.measureText(num).width;
  g.font = `700 56px ${FONT}`;
  g.fillText(i18n.lang === 'zh' ? '次' : r.counts.total === 1 ? 'rep' : 'reps', 132 + nw, 512);
  g.fillStyle = '#33463F';
  g.font = `500 38px ${FONT}`;
  wrap(g, headlineText(r, i18n), 120, 590, W - 240, 52);

  // metrics
  const { range, tempo } = summaryNumbers(s);
  let y = 700;
  const metric = (label: string, value: string) => {
    g.fillStyle = '#EEF0E8';
    rr(g, 120, y, W - 240, 110, 24);
    g.fill();
    g.fillStyle = '#56665F';
    g.font = `500 34px ${FONT}`;
    g.textBaseline = 'middle';
    g.fillText(label, 156, y + 55);
    g.fillStyle = '#10241F';
    g.font = `700 46px ${FONT}`;
    g.textAlign = 'right';
    g.fillText(value, W - 156, y + 55);
    g.textAlign = 'left';
    y += 130;
  };
  if (range !== null) metric(t('summaryRangeLabel'), `${n(range)}°`);
  if (tempo !== null) metric(t('summaryTempoLabel'), `${n(tempo, 1)} ${t('unitSec')}`);

  // per-rep bars (range of motion only)
  if (r.reps.length && r.unit === 'deg') {
    const top = y + 30, h = 180, left = 120, right = W - 120;
    const max = Math.max(...r.reps.map((x) => x.range), 1);
    const bw = Math.min(70, ((right - left) / r.reps.length) * 0.6);
    const gap = (right - left) / r.reps.length;
    r.reps.forEach((x, i) => {
      const bh = Math.max(6, (x.range / max) * h);
      const cx = left + gap * (i + 0.5);
      g.fillStyle = r.observation?.rep === x.n ? '#10241F' : '#006449';
      rr(g, cx - bw / 2, top + h - bh, bw, bh, 10);
      g.fill();
      g.fillStyle = '#56665F';
      g.font = `600 28px ${FONT}`;
      g.textAlign = 'center';
      g.fillText(String(x.n), cx, top + h + 34);
      g.textAlign = 'left';
    });
  }

  // footer
  g.fillStyle = '#56665F';
  g.font = `500 28px ${FONT}`;
  g.textBaseline = 'alphabetic';
  if (includeDate) g.fillText(i18n.date(s.createdAt), 120, H - 150);
  g.fillText(t('summaryFooter'), 120, H - 108);
}

function rr(g: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  g.beginPath();
  g.moveTo(x + r, y);
  g.arcTo(x + w, y, x + w, y + h, r);
  g.arcTo(x + w, y + h, x, y + h, r);
  g.arcTo(x, y + h, x, y, r);
  g.arcTo(x, y, x + w, y, r);
  g.closePath();
}

function wrap(g: CanvasRenderingContext2D, text: string, x: number, y: number, maxW: number, lh: number) {
  let line = '';
  for (const ch of Array.from(text)) {
    if (g.measureText(line + ch).width > maxW && line) { g.fillText(line, x, y); y += lh; line = ch; }
    else line += ch;
  }
  if (line) g.fillText(line, x, y);
}

export function canvasBlob(c: HTMLCanvasElement): Promise<Blob> {
  return new Promise((res, rej) => c.toBlob((b) => (b ? res(b) : rej(new Error('toBlob failed'))), 'image/png'));
}

export function downloadBlob(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
}

export async function copyText(text: string): Promise<boolean> {
  try {
    if (navigator.clipboard?.writeText) { await navigator.clipboard.writeText(text); return true; }
  } catch { /* fall back */ }
  try {
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.setAttribute('readonly', '');
    ta.style.position = 'fixed';
    ta.style.opacity = '0';
    document.body.appendChild(ta);
    ta.select();
    const ok = document.execCommand('copy');
    ta.remove();
    return ok;
  } catch {
    return false;
  }
}
