import { useEffect, useState } from 'react';
import { CHIPS_ATLAS, CHIPS_ATLAS_URL, getChipFrame } from '../assets/atlas';
import { decomposeChipAmount, type ChipDenom } from '../utils/chipDenom';

export type ChipStackSize = 'xs' | 'sm' | 'md';

interface ChipStackViewProps {
  amount: number;
  size?: ChipStackSize;
  maxStacks?: number;
  className?: string;
}

const SIZE_PX: Record<ChipStackSize, { chip: number; stepY: number; gap: number }> = {
  xs: { chip: 18, stepY: 3, gap: 3 },
  sm: { chip: 22, stepY: 3.5, gap: 4 },
  md: { chip: 28, stepY: 4, gap: 5 },
};

const MAX_VISUAL_PER_COL = 4;

type AtlasStatus = 'loading' | 'ready' | 'error';
const atlasStatusCache = new Map<string, AtlasStatus>();
const atlasListeners = new Map<string, Set<(s: AtlasStatus) => void>>();

function subscribeAtlasStatus(url: string, cb: (s: AtlasStatus) => void): () => void {
  let listeners = atlasListeners.get(url);
  if (!listeners) {
    listeners = new Set();
    atlasListeners.set(url, listeners);
  }
  listeners.add(cb);

  if (!atlasStatusCache.has(url) && typeof Image !== 'undefined') {
    atlasStatusCache.set(url, 'loading');
    const img = new Image();
    img.onload = () => {
      atlasStatusCache.set(url, 'ready');
      atlasListeners.get(url)?.forEach((fn) => fn('ready'));
    };
    img.onerror = () => {
      atlasStatusCache.set(url, 'error');
      atlasListeners.get(url)?.forEach((fn) => fn('error'));
    };
    img.src = url;
  }

  return () => {
    atlasListeners.get(url)?.delete(cb);
  };
}

function useAtlasImageStatus(url: string): AtlasStatus {
  const [status, setStatus] = useState<AtlasStatus>(
    () => atlasStatusCache.get(url) ?? 'loading',
  );

  useEffect(() => {
    const cached = atlasStatusCache.get(url);
    if (cached && cached !== status) {
      setStatus(cached);
    }
    return subscribeAtlasStatus(url, setStatus);
  }, [url, status]);

  return status;
}

function getChipSpriteStyle(denom: ChipDenom, sizePx: number, useAtlas: boolean) {
  if (useAtlas) {
    const frame = getChipFrame(denom, 0);
    if (
      frame &&
      frame.w > 0 &&
      frame.h > 0 &&
      CHIPS_ATLAS.size.w > 0 &&
      CHIPS_ATLAS.size.h > 0
    ) {
      const scaleX = sizePx / frame.w;
      const scaleY = sizePx / frame.h;
      return {
        width: `${sizePx}px`,
        height: `${sizePx}px`,
        minWidth: `${sizePx}px`,
        minHeight: `${sizePx}px`,
        backgroundImage: `url(${CHIPS_ATLAS_URL})`,
        backgroundSize: `${CHIPS_ATLAS.size.w * scaleX}px ${CHIPS_ATLAS.size.h * scaleY}px`,
        backgroundPosition: `-${frame.x * scaleX}px -${frame.y * scaleY}px`,
        backgroundRepeat: 'no-repeat',
      };
    }
  }
  return {
    width: `${sizePx}px`,
    height: `${sizePx}px`,
    minWidth: `${sizePx}px`,
    minHeight: `${sizePx}px`,
  };
}

export function ChipStackView({
  amount,
  size = 'sm',
  maxStacks = 3,
  className = '',
}: ChipStackViewProps) {
  const atlasStatus = useAtlasImageStatus(CHIPS_ATLAS_URL);
  const useAtlas = atlasStatus === 'ready';
  const dims = SIZE_PX[size];
  const safeAmount = Number.isFinite(amount) ? Math.max(0, Math.floor(amount)) : 0;

  const reservedHeight = dims.chip + (MAX_VISUAL_PER_COL - 1) * dims.stepY;
  const minReservedWidth = dims.chip;

  if (safeAmount === 0) {
    return (
      <div
        className={`chip-stack-view ${className}`}
        style={{
          visibility: 'hidden',
          height: `${reservedHeight}px`,
          minWidth: `${minReservedWidth}px`,
          minHeight: `${reservedHeight}px`,
        }}
        aria-hidden="true"
      />
    );
  }

  const { d10, d5, d1 } = decomposeChipAmount(safeAmount);
  const columns: { denom: ChipDenom; count: number }[] = [];
  if (d10 > 0) columns.push({ denom: 10, count: Math.min(d10, MAX_VISUAL_PER_COL) });
  if (d5 > 0) columns.push({ denom: 5, count: Math.min(d5, MAX_VISUAL_PER_COL) });
  if (d1 > 0) columns.push({ denom: 1, count: Math.min(d1, MAX_VISUAL_PER_COL) });

  const visibleCols = columns.slice(0, Math.max(1, maxStacks));

  return (
    <div
      className={`chip-stack-view ${className}`}
      style={{
        height: `${reservedHeight}px`,
        minHeight: `${reservedHeight}px`,
        gap: `${dims.gap}px`,
      }}
      aria-label={`칩 ${safeAmount}개`}
    >
      {visibleCols.map((col) => {
        const colHeight = dims.chip + (col.count - 1) * dims.stepY;
        return (
          <div
            key={col.denom}
            className="chip-stack-col"
            style={{
              width: `${dims.chip}px`,
              minWidth: `${dims.chip}px`,
              height: `${colHeight}px`,
              minHeight: `${colHeight}px`,
            }}
          >
            {Array.from({ length: col.count }).map((_, i) => (
              <span
                key={i}
                className={`chip-disc denom-${col.denom} ${useAtlas ? 'is-sprite' : 'is-fallback'}`}
                style={{
                  ...getChipSpriteStyle(col.denom, dims.chip, useAtlas),
                  bottom: `${i * dims.stepY}px`,
                  zIndex: i + 1,
                }}
              />
            ))}
          </div>
        );
      })}
    </div>
  );
}
