import type { CSSProperties } from 'react';

export type IconName =
  | 'labyrinth'
  | 'skull'
  | 'chest'
  | 'flag'
  | 'dice'
  | 'trap'
  | 'crown'
  | 'users'
  | 'bot'
  | 'copy'
  | 'leave'
  | 'book'
  | 'chat'
  | 'scroll'
  | 'spark'
  | 'eye'
  | 'plus'
  | 'x'
  | 'check'
  | 'arrow'
  | 'swords'
  | 'cards'
  | 'wifi'
  | 'shield'
  | 'bolt'
  | 'menu'
  | 'coin'
  | 'info'
  | 'search'
  | 'trash'
  | 'lock'
  | 'trophy'
  | 'door'
  | 'refresh'
  | 'alert'
  | 'compass'
  | 'target'
  | 'hand'
  | 'play'
  | 'send'
  | 'heart'
  | 'heal'
  | 'map';

const PATHS: Record<IconName, JSX.Element> = {
  labyrinth: (
    <>
      <path d="M3 3h18v18H3z" />
      <path d="M7 7h10v10H7z" />
      <path d="M10 10h4v4h-4z" />
      <path d="M21 7h-4M7 3v4M3 17h4M17 21v-4" />
    </>
  ),
  skull: (
    <>
      <path d="M12 3c-4.4 0-7.5 3.2-7.5 7.4 0 2.5 1.2 4.2 2.7 5.3V19a2 2 0 0 0 2 2h5.6a2 2 0 0 0 2-2v-3.3c1.5-1.1 2.7-2.8 2.7-5.3C19.5 6.2 16.4 3 12 3Z" />
      <circle cx="9" cy="11" r="1.6" />
      <circle cx="15" cy="11" r="1.6" />
      <path d="M10.5 17.5v2M13.5 17.5v2M12 14v1.5" />
    </>
  ),
  chest: (
    <>
      <path d="M3.5 10h17v9.5h-17z" />
      <path d="M3.5 10 5 5.5h14L20.5 10" />
      <path d="M3.5 13.5h17" />
      <rect x="10" y="11.5" width="4" height="4.2" rx="1" />
      <path d="M12 15.7v2" />
    </>
  ),
  flag: (
    <>
      <path d="M6 21V4" />
      <path d="M6 4.5h11l-2.2 4.2L17 13H6" />
      <path d="M3.5 21h5" />
    </>
  ),
  dice: (
    <>
      <rect x="4" y="4" width="16" height="16" rx="3.2" />
      <circle cx="8.5" cy="8.5" r="1" fill="currentColor" stroke="none" />
      <circle cx="15.5" cy="8.5" r="1" fill="currentColor" stroke="none" />
      <circle cx="12" cy="12" r="1" fill="currentColor" stroke="none" />
      <circle cx="8.5" cy="15.5" r="1" fill="currentColor" stroke="none" />
      <circle cx="15.5" cy="15.5" r="1" fill="currentColor" stroke="none" />
    </>
  ),
  trap: (
    <>
      <path d="M4 19h16" />
      <path d="m5 19 2.5-8h9L19 19" />
      <path d="M8 11V7M12 11V5M16 11V7" />
      <path d="m7.5 19 1.2-4M12 19v-4M16.5 19l-1.2-4" />
    </>
  ),
  crown: (
    <>
      <path d="m3 8 4.5 4L12 5l4.5 7L21 8l-2 11H5L3 8Z" />
      <path d="M5 19h14" />
    </>
  ),
  users: (
    <>
      <circle cx="9" cy="8" r="3.2" />
      <path d="M3 20c0-3.4 2.7-6 6-6s6 2.6 6 6" />
      <path d="M16 5.4a3 3 0 0 1 0 5.8" />
      <path d="M17 14.6c2.3.7 4 2.8 4 5.4" />
    </>
  ),
  bot: (
    <>
      <rect x="4" y="8" width="16" height="11" rx="3" />
      <path d="M12 4v4" />
      <circle cx="9" cy="13" r="1.2" />
      <circle cx="15" cy="13" r="1.2" />
      <path d="M9 16.5h6" />
    </>
  ),
  copy: (
    <>
      <rect x="8" y="8" width="11" height="12" rx="2" />
      <path d="M16 8V6a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h2" />
    </>
  ),
  leave: (
    <>
      <path d="M10 4H5a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h5" />
      <path d="M14 8l4 4-4 4" />
      <path d="M18 12H9" />
    </>
  ),
  book: (
    <>
      <path d="M4 5.5A2.5 2.5 0 0 1 6.5 3H20v15.5H6.5A2.5 2.5 0 0 0 4 21V5.5Z" />
      <path d="M4 18.5A2.5 2.5 0 0 1 6.5 16H20" />
      <path d="M8 7.5h7" />
      <path d="M8 11h5" />
    </>
  ),
  chat: (
    <>
      <path d="M4 5h16v11H9l-5 4V5Z" />
      <path d="M8 9h8" />
      <path d="M8 12h5" />
    </>
  ),
  scroll: (
    <>
      <path d="M6 4h12v16H6z" />
      <path d="M9 8h6" />
      <path d="M9 12h6" />
      <path d="M9 16h4" />
    </>
  ),
  spark: (
    <>
      <path d="M12 2.5 14 9l6.5 2-6.5 2-2 6.5L10 13l-6.5-2L10 9l2-6.5Z" />
    </>
  ),
  eye: (
    <>
      <path d="M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12Z" />
      <circle cx="12" cy="12" r="3" />
    </>
  ),
  plus: (
    <>
      <path d="M12 5v14" />
      <path d="M5 12h14" />
    </>
  ),
  x: (
    <>
      <path d="m6 6 12 12" />
      <path d="m18 6-12 12" />
    </>
  ),
  check: (
    <>
      <path d="m4.5 12.5 5 5L20 6.5" />
    </>
  ),
  arrow: (
    <>
      <path d="M4 12h15" />
      <path d="m13 6 6 6-6 6" />
    </>
  ),
  swords: (
    <>
      <path d="M4 4h4l9.5 9.5-4 4L4 8V4Z" />
      <path d="m14.5 17.5 3-3 2.5 2.5-3 3-2.5-2.5Z" />
      <path d="M20 4h-4L6.5 13.5l4 4L20 8V4Z" />
      <path d="m9.5 17.5-3-3L4 17l3 3 2.5-2.5Z" />
    </>
  ),
  cards: (
    <>
      <rect x="7" y="4" width="11" height="15" rx="2" />
      <path d="M4.5 7.5 3 8.2l2 11.3 8.5-1.5" />
    </>
  ),
  wifi: (
    <>
      <path d="M4 9.5a12 12 0 0 1 16 0" />
      <path d="M7 13a8 8 0 0 1 10 0" />
      <path d="M10 16.3a3.5 3.5 0 0 1 4 0" />
      <circle cx="12" cy="19.3" r="0.8" />
    </>
  ),
  shield: (
    <>
      <path d="M12 3 5 6v5.5c0 4.3 2.8 7.5 7 9.5 4.2-2 7-5.2 7-9.5V6l-7-3Z" />
      <path d="M9 12.2 11.2 14.5 15.2 10" />
    </>
  ),
  bolt: (
    <>
      <path d="M13 2.5 4.5 13.5H11l-1 8 8.5-11H12l1-8Z" />
    </>
  ),
  menu: (
    <>
      <path d="M4 7h16" />
      <path d="M4 12h16" />
      <path d="M4 17h16" />
    </>
  ),
  coin: (
    <>
      <circle cx="12" cy="12" r="8.5" />
      <circle cx="12" cy="12" r="5.5" />
      <path d="M12 9v6" />
      <path d="M10 10.5h4" />
      <path d="M10 13.5h4" />
    </>
  ),
  info: (
    <>
      <circle cx="12" cy="12" r="9" />
      <path d="M12 11v5.5" />
      <circle cx="12" cy="7.7" r="0.8" />
    </>
  ),
  search: (
    <>
      <circle cx="10.5" cy="10.5" r="6.5" />
      <path d="m15.5 15.5 5 5" />
    </>
  ),
  trash: (
    <>
      <path d="M4 7h16" />
      <path d="M9 7V4h6v3" />
      <path d="M6.5 7 7.5 20h9L17.5 7" />
      <path d="M10 11v5M14 11v5" />
    </>
  ),
  lock: (
    <>
      <rect x="5" y="10.5" width="14" height="10" rx="2.5" />
      <path d="M8 10.5V7.5a4 4 0 0 1 8 0v3" />
      <circle cx="12" cy="15.5" r="1.2" />
    </>
  ),
  trophy: (
    <>
      <path d="M8 4h8v5a4 4 0 0 1-8 0V4Z" />
      <path d="M8 6H4.5v1.5A3.5 3.5 0 0 0 8 11" />
      <path d="M16 6h3.5v1.5A3.5 3.5 0 0 1 16 11" />
      <path d="M12 13v4" />
      <path d="M8.5 20h7" />
      <path d="M10 17h4l1 3H9l1-3Z" />
    </>
  ),
  door: (
    <>
      <path d="M4 21h16" />
      <path d="M6 21V4h12v17" />
      <path d="M14 12.5h.01" />
      <path d="M6 8h12" />
    </>
  ),
  refresh: (
    <>
      <path d="M20 11a8 8 0 0 0-14.6-4.5L4 8" />
      <path d="M4 4v4h4" />
      <path d="M4 13a8 8 0 0 0 14.6 4.5L20 16" />
      <path d="M20 20v-4h-4" />
    </>
  ),
  alert: (
    <>
      <path d="M12 3.5 2.8 20h18.4L12 3.5Z" />
      <path d="M12 10v4.5" />
      <circle cx="12" cy="17.2" r="0.8" />
    </>
  ),
  compass: (
    <>
      <circle cx="12" cy="12" r="9" />
      <path d="m15.8 8.2-2.2 5.4-5.4 2.2 2.2-5.4 5.4-2.2Z" />
    </>
  ),
  target: (
    <>
      <circle cx="12" cy="12" r="8.5" />
      <circle cx="12" cy="12" r="4.5" />
      <circle cx="12" cy="12" r="1" fill="currentColor" stroke="none" />
    </>
  ),
  hand: (
    <>
      <path d="M8 13V5.5a1.5 1.5 0 0 1 3 0V11" />
      <path d="M11 11V4.5a1.5 1.5 0 0 1 3 0V11" />
      <path d="M14 11V6a1.5 1.5 0 0 1 3 0v7" />
      <path d="M17 10.5a1.5 1.5 0 0 1 3 0V15c0 3.5-2.5 6-6 6h-1.5c-2 0-3.4-.8-4.5-2.5L4 13.5a1.6 1.6 0 0 1 2.5-2L8 13" />
    </>
  ),
  play: (
    <>
      <path d="M7 4.5v15l12-7.5L7 4.5Z" />
    </>
  ),
  send: (
    <>
      <path d="M21 3 10 14" />
      <path d="M21 3 14.5 21l-4.5-7-7-4.5L21 3Z" />
    </>
  ),
  heart: (
    <>
      <path d="M12 20s-7.5-4.6-7.5-10A4.5 4.5 0 0 1 12 7.2 4.5 4.5 0 0 1 19.5 10c0 5.4-7.5 10-7.5 10Z" />
    </>
  ),
  heal: (
    <>
      <path d="M9.5 3.5h5v5.5h5.5v5h-5.5v5.5h-5V14H4v-5h5.5V3.5Z" />
    </>
  ),
  map: (
    <>
      <path d="m3 6 6-2 6 2 6-2v14l-6 2-6-2-6 2V6Z" />
      <path d="M9 4v14M15 6v14" />
    </>
  ),
};

export function Icon({
  name,
  size = 18,
  className,
  style,
}: {
  readonly name: IconName;
  readonly size?: number;
  readonly className?: string;
  readonly style?: CSSProperties;
}) {
  return (
    <svg
      className={`icon ${className ?? ''}`}
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.7"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      style={style}
    >
      {PATHS[name]}
    </svg>
  );
}
