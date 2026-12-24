import type { CSSProperties, MouseEvent, ReactNode } from 'react';
import { ART, artUrl } from './art';
import { cardInfo, cn } from './gameLogic';
import { useZoomHandlers } from './Zoom';

export type CardSize =
  | 'xs'
  | 'sm'
  | 'md'
  | 'lg'
  | 'xl'
  | 'hand'
  | 'prompt'
  | 'ref'
  | 'detail'
  | 'ownMonster'
  | 'rivalMonster'
  | 'treasureOwn'
  | 'treasureRival';

export interface CardArtProps {
  defId: string;
  size?: CardSize;
  className?: string;
  onClick?: (e: MouseEvent<HTMLElement>) => void;
  disabled?: boolean;
  selected?: boolean;
  dimmed?: boolean;
  glow?: 'gold' | 'green' | 'red' | 'violet' | null;
  /** Hover zoom (default true). */
  zoom?: boolean;
  title?: string;
  /** Small pill overlaid on the bottom edge (e.g. "2 treasures", "+3"). */
  badge?: ReactNode;
  /** Tiny marker in the top-right corner (e.g. "×15"). */
  corner?: ReactNode;
  /** data-uid attribute for animation / selection hooks. */
  uid?: string;
  style?: CSSProperties;
  ariaLabel?: string;
}

/**
 * A card face rendered from the real scan/sheet art in CARD-ART. Sizes are set
 * in CSS; portrait cards and landscape monster cards keep their natural ratio.
 */
export function CardArt({
  defId,
  size = 'md',
  className,
  onClick,
  disabled,
  selected,
  dimmed,
  glow,
  zoom = true,
  title,
  badge,
  corner,
  uid,
  style,
  ariaLabel,
}: CardArtProps) {
  const url = artUrl(defId);
  const info = cardInfo(defId);
  const zoomHandlers = useZoomHandlers(defId, zoom);
  const cls = cn(
    'card-art',
    `card-art-${size}`,
    info?.kind === 'treasure' && 'is-treasure',
    info !== null && info.charClass === null && info.power !== null && 'is-landscape',
    selected && 'is-selected',
    dimmed && 'is-dimmed',
    disabled && 'is-disabled',
    glow !== undefined && glow !== null && `glow-${glow}`,
    className,
  );
  const content = (
    <>
      {url !== undefined ? (
        <img className="card-art-img" src={url} alt={info?.name ?? defId} draggable={false} loading="lazy" decoding="async" />
      ) : (
        <span className="card-art-missing">{info?.name ?? defId}</span>
      )}
      {badge !== undefined && badge !== null && <span className="card-art-badge">{badge}</span>}
      {corner !== undefined && corner !== null && <span className="card-art-corner">{corner}</span>}
    </>
  );

  if (onClick !== undefined) {
    return (
      <button
        type="button"
        className={cls}
        onClick={onClick}
        disabled={disabled}
        title={title ?? info?.name}
        aria-label={ariaLabel ?? info?.name}
        aria-pressed={selected}
        data-uid={uid}
        style={style}
        {...zoomHandlers}
      >
        {content}
      </button>
    );
  }
  return (
    <div className={cls} title={title ?? info?.name} data-uid={uid} style={style} {...zoomHandlers}>
      {content}
    </div>
  );
}

export type BackKind = 'adventure' | 'reverse' | 'treasure';

export function CardBack({
  kind = 'adventure',
  size = 'md',
  className,
  badge,
  title,
}: {
  kind?: BackKind;
  size?: CardSize;
  className?: string;
  badge?: ReactNode;
  title?: string;
}) {
  const url = kind === 'treasure' ? ART.backTreasure : kind === 'reverse' ? ART.backReverse : ART.backAdventure;
  const label = kind === 'treasure' ? 'Treasure Card (face down)' : 'Adventure Card (face down)';
  return (
    <div
      className={cn('card-back', `card-art-${size}`, className)}
      style={url !== undefined ? { backgroundImage: `url(${url})` } : undefined}
      role="img"
      aria-label={title ?? label}
      title={title ?? label}
    >
      {badge !== undefined && badge !== null && <span className="card-art-badge">{badge}</span>}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Dice
// ---------------------------------------------------------------------------

const PIPS: Record<number, readonly number[]> = {
  1: [4],
  2: [0, 8],
  3: [0, 4, 8],
  4: [0, 2, 6, 8],
  5: [0, 2, 4, 6, 8],
  6: [0, 2, 3, 5, 6, 8],
};

/** A six-sided die face drawn with CSS pips. */
export function Die({ value, size = 'md', muted }: { value: number; size?: 'sm' | 'md' | 'lg'; muted?: boolean }) {
  const v = Math.max(1, Math.min(6, value));
  const pips = PIPS[v] ?? [];
  return (
    <span className={cn('die', `die-${size}`, v === 6 && 'die-max', muted && 'die-muted')} role="img" aria-label={`die showing ${v}`}>
      {Array.from({ length: 9 }, (_, i) => (
        <span key={i} className={cn('die-cell', pips.includes(i) && 'die-pip')} />
      ))}
    </span>
  );
}

// ---------------------------------------------------------------------------
// Small presentational badges
// ---------------------------------------------------------------------------

export function Pill({
  children,
  tone = 'neutral',
  title,
  className,
}: {
  children: ReactNode;
  tone?: 'neutral' | 'gold' | 'green' | 'red' | 'violet' | 'blue';
  title?: string;
  className?: string;
}) {
  return (
    <span className={cn('pill', `pill-${tone}`, className)} title={title}>
      {children}
    </span>
  );
}
