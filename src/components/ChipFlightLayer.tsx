import { useEffect, useRef, useState } from 'react';
import { CHIPS_ATLAS, CHIPS_ATLAS_URL, getChipFrame } from '../assets/atlas';
import type { ChipFlightItem } from '../hooks/useChipFlights';

interface ChipFlightLayerProps {
  flights: ChipFlightItem[];
  onLand: (item: ChipFlightItem) => void;
}

const FLIGHT_CHIP_PX = 28;
const SPIN_FRAME_COUNT = 6;

function easeOutCubic(t: number): number {
  const u = 1 - t;
  return 1 - u * u * u;
}

function getSpriteBackgroundStyle(
  denom: ChipFlightItem['denom'],
  frameIdx: number,
  useAtlas: boolean,
): { backgroundSize: string; backgroundPosition: string } | null {
  if (!useAtlas) return null;
  const frame = getChipFrame(denom, frameIdx % SPIN_FRAME_COUNT);
  if (
    !frame ||
    frame.w <= 0 ||
    frame.h <= 0 ||
    CHIPS_ATLAS.size.w <= 0 ||
    CHIPS_ATLAS.size.h <= 0
  ) {
    return null;
  }
  const scaleX = FLIGHT_CHIP_PX / frame.w;
  const scaleY = FLIGHT_CHIP_PX / frame.h;
  return {
    backgroundSize: `${CHIPS_ATLAS.size.w * scaleX}px ${CHIPS_ATLAS.size.h * scaleY}px`,
    backgroundPosition: `-${frame.x * scaleX}px -${frame.y * scaleY}px`,
  };
}

export function ChipFlightLayer({ flights, onLand }: ChipFlightLayerProps) {
  const [atlasReady, setAtlasReady] = useState(false);
  const useAtlas = atlasReady;
  const nodeMapRef = useRef<Map<string, HTMLDivElement>>(new Map());
  const startTimesRef = useRef<Map<string, number>>(new Map());
  const landedIdsRef = useRef<Set<string>>(new Set());
  const rafIdRef = useRef<number | null>(null);
  const onLandRef = useRef(onLand);
  onLandRef.current = onLand;
  const flightsRef = useRef(flights);
  flightsRef.current = flights;
  const useAtlasRef = useRef(useAtlas);
  useAtlasRef.current = useAtlas;

  useEffect(() => {
    const activeIds = new Set(flights.map((f) => f.id));

    for (const id of startTimesRef.current.keys()) {
      if (!activeIds.has(id)) {
        startTimesRef.current.delete(id);
      }
    }
    for (const id of landedIdsRef.current.values()) {
      if (!activeIds.has(id)) {
        landedIdsRef.current.delete(id);
      }
    }

    if (flights.length === 0) {
      if (rafIdRef.current !== null) {
        cancelAnimationFrame(rafIdRef.current);
        rafIdRef.current = null;
      }
      return;
    }

    const prefersReduced =
      typeof window !== 'undefined' &&
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    if (prefersReduced) {
      // Land items immediately without breaking Stage 2 celebration timers in useChipFlights
      for (const item of flights) {
        if (!landedIdsRef.current.has(item.id)) {
          landedIdsRef.current.add(item.id);
          onLandRef.current(item);
        }
      }
      return;
    }

    const tick = (now: number) => {
      const currentFlights = flightsRef.current;
      let hasPending = false;
      const ready = useAtlasRef.current;

      for (const item of currentFlights) {
        if (landedIdsRef.current.has(item.id)) continue;

        let start = startTimesRef.current.get(item.id);
        if (start === undefined) {
          start = now;
          startTimesRef.current.set(item.id, start);
        }

        const elapsed = now - start - item.delayMs;
        const el = nodeMapRef.current.get(item.id);

        if (elapsed < 0) {
          hasPending = true;
          if (el) el.style.opacity = '0';
          continue;
        }

        const dur = Math.max(16, item.durationMs);
        const rawT = Math.min(1, elapsed / dur);
        const eased = easeOutCubic(rawT);
        const u = 1 - eased;

        const x =
          u * u * item.fromX + 2 * u * eased * item.ctrlX + eased * eased * item.toX;
        const y =
          u * u * item.fromY + 2 * u * eased * item.ctrlY + eased * eased * item.toY;

        const fromS = Number.isFinite(item.fromScale) ? item.fromScale : 1;
        const toS = Number.isFinite(item.toScale) ? item.toScale : 1;
        const baseScale = fromS + (toS - fromS) * eased;
        const scale = baseScale + 0.22 * Math.sin(rawT * Math.PI);
        const rot = item.spinDeg * eased;

        if (el) {
          const half = FLIGHT_CHIP_PX / 2;
          el.style.opacity = rawT < 0.08 ? String(rawT / 0.08) : '1';
          el.style.transform = `translate3d(${x - half}px, ${y - half}px, 0) scale(${scale}) rotate(${rot}deg)`;

          const frameIdx = Math.floor(rawT * SPIN_FRAME_COUNT * 1.5) % SPIN_FRAME_COUNT;
          const sprite = getSpriteBackgroundStyle(item.denom, frameIdx, ready);
          if (sprite) {
            el.style.backgroundImage = `url(${CHIPS_ATLAS_URL})`;
            el.style.backgroundSize = sprite.backgroundSize;
            el.style.backgroundPosition = sprite.backgroundPosition;
            el.style.backgroundRepeat = 'no-repeat';
          }
        }

        if (rawT >= 1) {
          landedIdsRef.current.add(item.id);
          if (el) el.style.opacity = '0';
          onLandRef.current(item);
        } else {
          hasPending = true;
        }
      }

      if (hasPending) {
        rafIdRef.current = requestAnimationFrame(tick);
      } else {
        rafIdRef.current = null;
      }
    };

    if (rafIdRef.current === null) {
      rafIdRef.current = requestAnimationFrame(tick);
    }

    return () => {
      if (rafIdRef.current !== null) {
        cancelAnimationFrame(rafIdRef.current);
        rafIdRef.current = null;
      }
    };
  }, [flights]);

  useEffect(() => {
    const nodes = nodeMapRef.current;
    const starts = startTimesRef.current;
    const landed = landedIdsRef.current;
    return () => {
      if (rafIdRef.current !== null) {
        cancelAnimationFrame(rafIdRef.current);
        rafIdRef.current = null;
      }
      nodes.clear();
      starts.clear();
      landed.clear();
    };
  }, []);

  return (
    <div className="chip-flight-layer" aria-hidden="true">
      <img
        src={CHIPS_ATLAS_URL}
        alt=""
        aria-hidden="true"
        onLoad={() => setAtlasReady(true)}
        onError={() => setAtlasReady(false)}
        style={{
          position: 'absolute',
          width: '0px',
          height: '0px',
          opacity: 0,
          pointerEvents: 'none',
        }}
      />

      {flights.map((item) => {
        const sprite = getSpriteBackgroundStyle(item.denom, 0, useAtlas);
        const initialScale = Number.isFinite(item.fromScale) ? item.fromScale : 1;
        return (
          <div
            key={item.id}
            ref={(el) => {
              if (el) {
                nodeMapRef.current.set(item.id, el);
              } else {
                nodeMapRef.current.delete(item.id);
              }
            }}
            className={`flight-chip denom-${item.denom} ${useAtlas ? 'is-sprite' : 'is-fallback'} ${item.isBonus ? 'is-bonus-spark' : ''}`}
            style={{
              width: `${FLIGHT_CHIP_PX}px`,
              height: `${FLIGHT_CHIP_PX}px`,
              minWidth: `${FLIGHT_CHIP_PX}px`,
              minHeight: `${FLIGHT_CHIP_PX}px`,
              opacity: 0,
              transform: `translate3d(${item.fromX - FLIGHT_CHIP_PX / 2}px, ${item.fromY - FLIGHT_CHIP_PX / 2}px, 0) scale(${initialScale})`,
              ...(sprite
                ? {
                    backgroundImage: `url(${CHIPS_ATLAS_URL})`,
                    backgroundSize: sprite.backgroundSize,
                    backgroundPosition: sprite.backgroundPosition,
                    backgroundRepeat: 'no-repeat',
                  }
                : {}),
            }}
          />
        );
      })}
    </div>
  );
}
