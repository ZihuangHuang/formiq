/** Original line icon set (24×24, 2px strokes) drawn in the same joint-and-segment language as the logo. */
import type { SVGProps } from 'react';

const P: Record<string, string> = {
  camera: 'M3 8.5A2.5 2.5 0 0 1 5.5 6h1.8l1.4-2h6.6l1.4 2h1.8A2.5 2.5 0 0 1 21 8.5v9a2.5 2.5 0 0 1-2.5 2.5h-13A2.5 2.5 0 0 1 3 17.5zM12 16.5a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7z',
  album: 'M4 5.5A1.5 1.5 0 0 1 5.5 4h13A1.5 1.5 0 0 1 20 5.5v13a1.5 1.5 0 0 1-1.5 1.5h-13A1.5 1.5 0 0 1 4 18.5zM4 16l4.5-4.5 3.5 3.5 2.5-2.5L20 18M15.5 9.5a1.5 1.5 0 1 0 0-.01',
  play: 'M8 5.5v13l10.5-6.5z',
  pause: 'M8 5v14M16 5v14',
  stepBack: 'M17 6l-7 6 7 6M7 6v12',
  stepForward: 'M7 6l7 6-7 6M17 6v12',
  prevRep: 'M11 6l-6 6 6 6M19 6l-6 6 6 6',
  nextRep: 'M13 6l6 6-6 6M5 6l6 6-6 6',
  loop: 'M17 3l3 3-3 3M20 6H9a5 5 0 0 0-5 5M7 21l-3-3 3-3M4 18h11a5 5 0 0 0 5-5',
  fullscreen: 'M4 9V4h5M15 4h5v5M20 15v5h-5M9 20H4v-5',
  exitFullscreen: 'M9 4v5H4M20 9h-5V4M15 20v-5h5M4 15h5v5',
  joints: 'M5 19l6-7 8 3M11 12V5M11 12a1.6 1.6 0 1 0 0-.01M5 19a1.3 1.3 0 1 0 0-.01M19 15a1.3 1.3 0 1 0 0-.01M11 5a1.3 1.3 0 1 0 0-.01',
  share: 'M12 15V3.5M7.5 8L12 3.5 16.5 8M5 12v6.5A1.5 1.5 0 0 0 6.5 20h11a1.5 1.5 0 0 0 1.5-1.5V12',
  save: 'M5 4.5A1.5 1.5 0 0 1 6.5 3h11A1.5 1.5 0 0 1 19 4.5V21l-7-4.5L5 21z',
  check: 'M4.5 12.5l5 5 10-11',
  trash: 'M4 7h16M9 7V4.5h6V7M6.5 7l1 13h9l1-13M10 11v5.5M14 11v5.5',
  compare: 'M3.5 5h17v14h-17zM12 5v14',
  history: 'M4 6h16M4 12h16M4 18h10',
  settings: 'M12 15.5a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7zM19.4 13.5l1.6 1.2-2 3.5-1.9-.7a7.6 7.6 0 0 1-2.2 1.3L14.6 21h-4l-.3-2.2a7.6 7.6 0 0 1-2.2-1.3l-1.9.7-2-3.5 1.6-1.2a7.7 7.7 0 0 1 0-2.6L4.2 9.7l2-3.5 1.9.7a7.6 7.6 0 0 1 2.2-1.3L10.6 3h4l.3 2.2a7.6 7.6 0 0 1 2.2 1.3l1.9-.7 2 3.5-1.6 1.2a7.7 7.7 0 0 1 0 2.6z',
  close: 'M6 6l12 12M18 6L6 18',
  back: 'M15 5l-7 7 7 7',
  chevronRight: 'M9 5l7 7-7 7',
  chevronDown: 'M5 9l7 7 7-7',
  info: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM12 11v5.5M12 7.6v.4',
  warning: 'M12 3.5l9.5 16.5h-19zM12 10v4.5M12 17.2v.3',
  switchCamera: 'M3 8.5A2.5 2.5 0 0 1 5.5 6h1.8l1.4-2h6.6l1.4 2h1.8A2.5 2.5 0 0 1 21 8.5v9a2.5 2.5 0 0 1-2.5 2.5h-13A2.5 2.5 0 0 1 3 17.5zM8.5 12.5a3.5 3.5 0 0 1 6-2.4M15.5 13.5a3.5 3.5 0 0 1-6 2.4M14.5 8v2.1h-2.1M9.5 18v-2.1h2.1',
  qr: 'M4 4h6v6H4zM14 4h6v6h-6zM4 14h6v6H4zM14 14h2.5v2.5H14zM17.5 17.5H20V20h-2.5zM14 18.5V20M18.5 14H20',
  copy: 'M8 8h11.5v12H8zM5 16V4.5A.5.5 0 0 1 5.5 4H16',
  download: 'M12 3.5V15M7.5 10.5L12 15l4.5-4.5M5 19.5h14',
  speaker: 'M4 9.5h3.5L12 5.5v13l-4.5-4H4zM15.5 9a4 4 0 0 1 0 6M18 6.5a7.5 7.5 0 0 1 0 11',
  lang: 'M4 5h9M8.5 3.5V5M11 5c-1 4.5-3.5 7.5-7 9M6.5 8.5c1 2 2.5 3.5 4.5 4.5M13 20l4-9.5 4 9.5M14.3 17h5.4',
  text: 'M4 7V5h10v2M9 5v14M7 19h4M14 12v-1.5h7V12M17.5 10.5V19M16 19h3',
  lock: 'M6 11h12v9.5H6zM8.5 11V8a3.5 3.5 0 0 1 7 0v3',
  phone: 'M7.5 3h9A1.5 1.5 0 0 1 18 4.5v15a1.5 1.5 0 0 1-1.5 1.5h-9A1.5 1.5 0 0 1 6 19.5v-15A1.5 1.5 0 0 1 7.5 3zM11 17.5h2',
  plus: 'M12 5v14M5 12h14',
  timer: 'M12 21a8 8 0 1 0 0-16 8 8 0 0 0 0 16zM12 9v4l2.5 2M9.5 2.5h5',
  angle: 'M4 19h16M4 19L15 6M11 19a7 7 0 0 0-2.2-5.1',
  sparkle: 'M12 3v5M12 16v5M3 12h5M16 12h5',
  external: 'M14 4h6v6M20 4l-9 9M18 14v5.5a.5.5 0 0 1-.5.5h-13a.5.5 0 0 1-.5-.5v-13a.5.5 0 0 1 .5-.5H10',
  doc: 'M6 3h8.5L19 7.5V21H6zM14 3v5h5M9 12h7M9 16h7',
  wifiOff: 'M3 3l18 18M8.5 16.5a5 5 0 0 1 7 0M5 12.5a10 10 0 0 1 4.5-2.4M19 12.5a10 10 0 0 0-3-2M2 8.5a15 15 0 0 1 4.5-2.8M12 20h.01M22 8.5A15 15 0 0 0 11 4.5',
};

export type IconName = keyof typeof P;

export function Icon({ name, size = 24, filled, ...rest }: { name: IconName; size?: number; filled?: boolean } & SVGProps<SVGSVGElement>) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill={filled ? 'currentColor' : 'none'}
      stroke="currentColor"
      strokeWidth={2}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
      {...rest}
    >
      <path d={P[name]} />
    </svg>
  );
}
