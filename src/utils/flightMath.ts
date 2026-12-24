import { type ChipDenom, buildFlightChipDenoms } from './chipDenom';
import type { ChipFlightItem, VfxAnchorId, VfxDispatchEvent } from '../hooks/useChipFlights';

export interface AnchorPoint {
  x: number;
  y: number;
  scale: number;
}

export interface FlightMeta {
  from: VfxAnchorId;
  to: VfxAnchorId;
  stepAmount: number;
  stepIndex: number;
}

export interface FlightTransferPlan {
  flights: ChipFlightItem[];
  metas: Map<string, FlightMeta>;
  maxEndMs: number;
}

export const MAX_CONCURRENT_CHIPS = 8;

export function getRootElement(): HTMLElement | null {
  if (typeof document === 'undefined') return null;
  return document.querySelector<HTMLElement>('.app-shell') ?? document.getElementById('root');
}

function escapeAttrValue(value: string): string {
  if (typeof CSS !== 'undefined' && typeof CSS.escape === 'function') {
    return CSS.escape(value);
  }
  return value.replace(/["\\]/g, '\\$&');
}

export function readDepthScale(el: HTMLElement): number {
  const raw =
    el.getAttribute('data-depth-scale') ??
    el.closest('[data-depth-scale]')?.getAttribute('data-depth-scale');
  if (!raw) return 1.0;
  const parsed = Number.parseFloat(raw);
  if (!Number.isFinite(parsed)) return 1.0;
  return Math.max(0.5, Math.min(1.5, parsed));
}

export function measureVfxAnchor(id: VfxAnchorId, rootRect: DOMRect): AnchorPoint | null {
  if (typeof document === 'undefined') return null;
  const selector =
    id === 'pot' ? '[data-pot-anchor="true"]' : `[data-seat-id="${escapeAttrValue(id)}"]`;
  const el = document.querySelector<HTMLElement>(selector);
  if (!el) return null;
  const rect = el.getBoundingClientRect();
  if (rect.width === 0 && rect.height === 0) return null;
  return {
    x: rect.left + rect.width / 2 - rootRect.left,
    y: rect.top + rect.height / 2 - rootRect.top,
    scale: id === 'pot' ? 1.0 : readDepthScale(el),
  };
}

export function computeControlPoint(
  from: { x: number; y: number },
  to: { x: number; y: number },
  arcHeight: number,
  radialBias: number,
): { x: number; y: number } {
  const midX = (from.x + to.x) / 2;
  const midY = (from.y + to.y) / 2;
  const dx = to.x - from.x;
  const dy = to.y - from.y;
  const dist = Math.hypot(dx, dy) || 1;
  const nx = -dy / dist;
  const ny = dx / dist;
  const upwardSign = ny <= 0 ? 1 : -1;
  const lateralOffset = radialBias * arcHeight * 0.45;
  return {
    x: midX + nx * upwardSign * arcHeight * 0.25 + lateralOffset,
    y: midY - Math.abs(arcHeight) + ny * upwardSign * arcHeight * 0.15,
  };
}

export function splitAmountAcrossSteps(total: number, steps: number): number[] {
  const safeTotal = Math.max(0, Math.floor(total));
  if (steps <= 0) return [];
  const base = Math.floor(safeTotal / steps);
  const rem = safeTotal - base * steps;
  return Array.from({ length: steps }, (_, i) => (i === steps - 1 ? base + rem : base));
}

export function allocateDenomsForTransfers(
  transfers: VfxDispatchEvent['transfers'],
): ChipDenom[][] {
  if (transfers.length === 0) return [];
  if (transfers.length === 1) {
    return [buildFlightChipDenoms(transfers[0].amount, MAX_CONCURRENT_CHIPS)];
  }
  const perTransferBudget = Math.max(1, Math.floor(MAX_CONCURRENT_CHIPS / transfers.length));
  const raw = transfers.map((t) => {
    const list = buildFlightChipDenoms(t.amount, perTransferBudget);
    if (list.length === 0 && t.amount > 0) return [1 as ChipDenom];
    return list;
  });
  let total = raw.reduce((acc, arr) => acc + arr.length, 0);
  while (total > MAX_CONCURRENT_CHIPS) {
    let largestIdx = -1;
    let largestLen = 1;
    for (let i = 0; i < raw.length; i++) {
      if (raw[i].length > largestLen) {
        largestLen = raw[i].length;
        largestIdx = i;
      }
    }
    if (largestIdx < 0) break;
    raw[largestIdx].pop();
    total--;
  }
  return raw;
}

export function buildFlightTransferPlan(
  eventKind: VfxDispatchEvent['kind'],
  validTransfers: VfxDispatchEvent['transfers'],
  rootRect: DOMRect,
  seq: number,
  fast: boolean,
): FlightTransferPlan {
  const isSplitPayout = eventKind === 'payout' && validTransfers.length > 1;
  const denomLists =
    eventKind === 'ante'
      ? validTransfers.map((t) => {
          const first = buildFlightChipDenoms(t.amount, 1);
          return first.length > 0 ? first : [1 as ChipDenom];
        })
      : allocateDenomsForTransfers(validTransfers);

  const flights: ChipFlightItem[] = [];
  const metas = new Map<string, FlightMeta>();
  let globalStepIdx = 0;
  let maxEndMs = 0;

  validTransfers.forEach((transfer, tIdx) => {
    const fromPt = measureVfxAnchor(transfer.from, rootRect);
    const toPt = measureVfxAnchor(transfer.to, rootRect);
    if (!fromPt || !toPt) return;

    const denoms = denomLists[tIdx] ?? [];
    const stepAmounts = splitAmountAcrossSteps(transfer.amount, denoms.length);

    const baseDuration =
      eventKind === 'ante'
        ? fast
          ? 200
          : 340
        : eventKind === 'bet'
          ? fast
            ? 230
            : 380
          : isSplitPayout
            ? fast
              ? 290
              : 500
            : fast
              ? 300
              : 520;

    const innerStagger =
      eventKind === 'ante'
        ? fast
          ? 15
          : 25
        : isSplitPayout
          ? fast
            ? 22
            : 35
          : fast
            ? 28
            : 45;

    const transferDelay =
      eventKind === 'ante'
        ? tIdx * (fast ? 15 : 25)
        : isSplitPayout
          ? 0
          : tIdx * (fast ? 28 : 45);

    const radialBias =
      validTransfers.length > 1
        ? (tIdx / (validTransfers.length - 1)) * 2 - 1
        : 0;

    denoms.forEach((denom, cIdx) => {
      const arcBase =
        eventKind === 'ante'
          ? 28 + (tIdx % 3) * 7
          : eventKind === 'bet'
            ? 46 + (cIdx % 4) * 8
            : isSplitPayout
              ? 48 + ((tIdx + cIdx) % 4) * 12
              : 64 + (cIdx % 4) * 10;

      const ctrl = computeControlPoint(fromPt, toPt, arcBase, radialBias);
      const delayMs = transferDelay + cIdx * innerStagger;
      const spinDeg = (cIdx % 2 === 0 ? 1 : -1) * (360 + (cIdx % 3) * 90);
      const id = `cf-${seq}-${tIdx}-${cIdx}`;
      flights.push({
        id,
        denom,
        fromX: fromPt.x,
        fromY: fromPt.y,
        ctrlX: ctrl.x,
        ctrlY: ctrl.y,
        toX: toPt.x,
        toY: toPt.y,
        fromScale: fromPt.scale,
        toScale: toPt.scale,
        delayMs,
        durationMs: baseDuration,
        spinDeg,
        isBonus: transfer.isBonus && cIdx === denoms.length - 1 ? true : undefined,
      });
      metas.set(id, {
        from: transfer.from,
        to: transfer.to,
        stepAmount: stepAmounts[cIdx] ?? 0,
        stepIndex: globalStepIdx,
      });
      globalStepIdx++;
      maxEndMs = Math.max(maxEndMs, delayMs + baseDuration);
    });
  });

  return { flights, metas, maxEndMs };
}
