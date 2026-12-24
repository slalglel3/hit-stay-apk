import { useCallback, useEffect, useRef, useState } from 'react';
import { type ChipDenom, buildFlightChipDenoms } from '../utils/chipDenom';
import { soundSynth, triggerHaptic } from '../audio/soundSynth';

export type VfxAnchorId = 'pot' | string;
export type SequencePhase = 'idle' | 'flying_ambient' | 'flying_payout' | 'celebrating';

export interface ChipFlightItem {
  id: string;
  denom: ChipDenom;
  fromX: number;
  fromY: number;
  ctrlX: number;
  ctrlY: number;
  toX: number;
  toY: number;
  fromScale: number;
  toScale: number;
  delayMs: number;
  durationMs: number;
  spinDeg: number;
  isBonus?: boolean;
}

export interface RoundVfxBanner {
  kind: 'human_win' | 'ai_win' | 'split' | 'all_bust' | 'champion';
  title: string;
  subtitle?: string;
  winnerIds: string[];
  deltas: Record<string, number>;
  bonusWinnerIds: string[];
}

export interface VfxDispatchEvent {
  kind: 'ante' | 'bet' | 'payout';
  isMatchEnd?: boolean;
  transfers: { from: VfxAnchorId; to: VfxAnchorId; amount: number; isBonus?: boolean }[];
  banner?: RoundVfxBanner;
  prevChipsById: Record<string, number>;
  prevPot: number;
  nextChipsById: Record<string, number>;
  nextPot: number;
  onComplete?: () => void;
}

export interface ChipFlightsApi {
  activeFlights: ChipFlightItem[];
  onFlightLand: (item: ChipFlightItem) => void;
  banner: RoundVfxBanner | null;
  confettiTriggerSeq: number;
  winnerGlowIds: string[];
  calmWinnerIds: string[];
  bonusWinnerIds: string[];
  deltaBadges: Record<string, number>;
  displayChipsById: Record<string, number> | null;
  displayPot: number | null;
  potBounceSeq: number;
  dieRollSeq: number;
  sequencePhase: SequencePhase;
  isSkippable: boolean;
  isSequencing: boolean;
  emitEvent: (event: VfxDispatchEvent) => void;
  triggerDieRoll: () => void;
  skipActiveSequence: () => void;
  clearAllVfx: () => void;
}

interface FlightMeta {
  from: VfxAnchorId;
  to: VfxAnchorId;
  stepAmount: number;
  stepIndex: number;
}

interface AnchorPoint {
  x: number;
  y: number;
  scale: number;
}

const MAX_CONCURRENT_CHIPS = 8;
const STAGE1_TAIL_MS = 120;
const BANNER_LINGER_MS = 350;

function getRootElement(): HTMLElement | null {
  if (typeof document === 'undefined') return null;
  return document.querySelector<HTMLElement>('.app-shell') ?? document.getElementById('root');
}

function escapeAttrValue(value: string): string {
  if (typeof CSS !== 'undefined' && typeof CSS.escape === 'function') {
    return CSS.escape(value);
  }
  return value.replace(/["\\]/g, '\\$&');
}

function readDepthScale(el: HTMLElement): number {
  const raw =
    el.getAttribute('data-depth-scale') ??
    el.closest('[data-depth-scale]')?.getAttribute('data-depth-scale');
  if (!raw) return 1.0;
  const parsed = Number.parseFloat(raw);
  if (!Number.isFinite(parsed)) return 1.0;
  return Math.max(0.5, Math.min(1.5, parsed));
}

function measureAnchor(id: VfxAnchorId, rootRect: DOMRect): AnchorPoint | null {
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

function computeControlPoint(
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

function splitAmountAcrossSteps(total: number, steps: number): number[] {
  const safeTotal = Math.max(0, Math.floor(total));
  if (steps <= 0) return [];
  const base = Math.floor(safeTotal / steps);
  const rem = safeTotal - base * steps;
  return Array.from({ length: steps }, (_, i) => (i === steps - 1 ? base + rem : base));
}

function allocateDenomsForTransfers(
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

function buildDeltaBadges(banner: RoundVfxBanner | undefined): Record<string, number> {
  if (!banner) return {};
  const badges: Record<string, number> = {};
  for (const [playerId, delta] of Object.entries(banner.deltas)) {
    if (delta !== 0) {
      badges[playerId] = delta;
    }
  }
  return badges;
}

function getCelebrateDurationMs(
  banner: RoundVfxBanner,
  isMatchEnd: boolean,
  fast: boolean,
): number {
  if (banner.kind === 'champion') {
    return fast ? 1050 : 1800;
  }
  if (banner.kind === 'ai_win' && isMatchEnd) {
    return fast ? 700 : 1100;
  }
  return fast ? 650 : 1050;
}

export function useChipFlights(
  aiSpeed: 'normal' | 'fast',
  hapticsEnabled: boolean,
  soundEnabled: boolean,
): ChipFlightsApi {
  const [activeFlights, setActiveFlights] = useState<ChipFlightItem[]>([]);
  const [banner, setBanner] = useState<RoundVfxBanner | null>(null);
  const [confettiTriggerSeq, setConfettiTriggerSeq] = useState<number>(0);
  const [winnerGlowIds, setWinnerGlowIds] = useState<string[]>([]);
  const [calmWinnerIds, setCalmWinnerIds] = useState<string[]>([]);
  const [bonusWinnerIds, setBonusWinnerIds] = useState<string[]>([]);
  const [deltaBadges, setDeltaBadges] = useState<Record<string, number>>({});
  const [displayChipsById, setDisplayChipsById] = useState<Record<string, number> | null>(null);
  const [displayPot, setDisplayPot] = useState<number | null>(null);
  const [potBounceSeq, setPotBounceSeq] = useState<number>(0);
  const [dieRollSeq, setDieRollSeq] = useState<number>(0);
  const [sequencePhase, setSequencePhase] = useState<SequencePhase>('idle');

  const isSkippable = sequencePhase === 'flying_payout' || sequencePhase === 'celebrating';
  const isSequencing = sequencePhase !== 'idle';

  const aiSpeedRef = useRef(aiSpeed);
  const hapticsRef = useRef(hapticsEnabled);
  const soundRef = useRef(soundEnabled);
  const sequencePhaseRef = useRef<SequencePhase>(sequencePhase);
  aiSpeedRef.current = aiSpeed;
  hapticsRef.current = hapticsEnabled;
  soundRef.current = soundEnabled;
  sequencePhaseRef.current = sequencePhase;

  const timersRef = useRef<Set<ReturnType<typeof setTimeout>>>(new Set());
  const landedIdsRef = useRef<Set<string>>(new Set());
  const flightMetaRef = useRef<Map<string, FlightMeta>>(new Map());
  const pendingOnCompleteRef = useRef<(() => void) | null>(null);
  const pendingBannerRef = useRef<RoundVfxBanner | null>(null);
  const activeBannerKindRef = useRef<RoundVfxBanner['kind'] | null>(null);
  const rollupChipsRef = useRef<Record<string, number> | null>(null);
  const rollupPotRef = useRef<number | null>(null);
  const seqCounterRef = useRef<number>(0);
  const activeRunIdRef = useRef<number>(0);

  const clearTimers = useCallback(() => {
    timersRef.current.forEach((id) => clearTimeout(id));
    timersRef.current.clear();
  }, []);

  const scheduleTimer = useCallback((fn: () => void, ms: number) => {
    const id = setTimeout(() => {
      timersRef.current.delete(id);
      fn();
    }, Math.max(0, ms));
    timersRef.current.add(id);
    return id;
  }, []);

  const resetRollupOverrides = useCallback(() => {
    rollupChipsRef.current = null;
    rollupPotRef.current = null;
    setDisplayChipsById(null);
    setDisplayPot(null);
  }, []);

  const clearVisualHighlights = useCallback(() => {
    setBanner(null);
    setWinnerGlowIds([]);
    setCalmWinnerIds([]);
    setBonusWinnerIds([]);
    setDeltaBadges({});
  }, []);

  const setPhaseSafe = useCallback((next: SequencePhase) => {
    sequencePhaseRef.current = next;
    setSequencePhase(next);
  }, []);

  const handleLandingInternal = useCallback((item: ChipFlightItem, runId: number) => {
    if (runId !== activeRunIdRef.current) return;
    if (landedIdsRef.current.has(item.id)) return;
    landedIdsRef.current.add(item.id);

    const meta = flightMetaRef.current.get(item.id);
    flightMetaRef.current.delete(item.id);

    setActiveFlights((prev) => prev.filter((f) => f.id !== item.id));

    if (meta) {
      soundSynth.playChipLanding(meta.stepIndex, soundRef.current);
      if (meta.to === 'pot') {
        setPotBounceSeq((s) => s + 1);
      }
      if (rollupChipsRef.current !== null && rollupPotRef.current !== null && meta.stepAmount > 0) {
        if (meta.from === 'pot') {
          rollupPotRef.current = Math.max(0, rollupPotRef.current - meta.stepAmount);
        } else {
          const prevFrom = rollupChipsRef.current[meta.from] ?? 0;
          rollupChipsRef.current = {
            ...rollupChipsRef.current,
            [meta.from]: Math.max(0, prevFrom - meta.stepAmount),
          };
        }
        if (meta.to === 'pot') {
          rollupPotRef.current += meta.stepAmount;
        } else {
          const prevTo = rollupChipsRef.current[meta.to] ?? 0;
          rollupChipsRef.current = {
            ...rollupChipsRef.current,
            [meta.to]: prevTo + meta.stepAmount,
          };
        }
        setDisplayChipsById({ ...rollupChipsRef.current });
        setDisplayPot(rollupPotRef.current);
      }
    }
  }, []);

  const onFlightLand = useCallback(
    (item: ChipFlightItem) => {
      handleLandingInternal(item, activeRunIdRef.current);
    },
    [handleLandingInternal],
  );

  const finalizeActiveSequence = useCallback(
    (invokeCallback: boolean, clearVisuals: boolean) => {
      activeRunIdRef.current += 1;
      clearTimers();
      landedIdsRef.current.clear();
      flightMetaRef.current.clear();
      activeBannerKindRef.current = null;
      setActiveFlights([]);
      resetRollupOverrides();
      setPhaseSafe('idle');

      if (clearVisuals) {
        clearVisualHighlights();
      }

      const cb = pendingOnCompleteRef.current;
      pendingOnCompleteRef.current = null;
      pendingBannerRef.current = null;
      if (invokeCallback && cb) {
        cb();
      }
    },
    [clearTimers, clearVisualHighlights, resetRollupOverrides, setPhaseSafe],
  );

  const skipActiveSequence = useCallback(() => {
    const phase = sequencePhaseRef.current;
    // CRITICAL (Bug 1 fix): never swallow taps or skip ambient ante/bet flights.
    if (phase !== 'flying_payout' && phase !== 'celebrating') return;
    const isChampionPending = pendingBannerRef.current?.kind === 'champion';
    const isChampionActive = activeBannerKindRef.current === 'champion';
    if (phase === 'flying_payout' && isChampionPending) {
      // Ensure champion confetti & fanfare still fire if player skips straight out of Stage 1
      setConfettiTriggerSeq((s) => s + 1);
      soundSynth.playChampionFanfare(soundRef.current);
    }
    // Always clear banner before opening ShowdownOverlay so z-65 banner never covers z-50 modal.
    setBanner(null);
    activeBannerKindRef.current = null;
    finalizeActiveSequence(true, !(isChampionActive || isChampionPending));
  }, [finalizeActiveSequence]);

  const clearAllVfx = useCallback(() => {
    finalizeActiveSequence(false, true);
  }, [finalizeActiveSequence]);

  const triggerDieRoll = useCallback(() => {
    setDieRollSeq((s) => s + 1);
  }, []);

  const triggerBannerAudioAndVisuals = useCallback(
    (nextBanner: RoundVfxBanner, isMatchEnd: boolean) => {
      activeBannerKindRef.current = nextBanner.kind;
      setBanner(nextBanner);
      setBonusWinnerIds(nextBanner.bonusWinnerIds);
      setDeltaBadges(buildDeltaBadges(nextBanner));

      if (nextBanner.kind === 'champion') {
        setWinnerGlowIds(nextBanner.winnerIds);
        setCalmWinnerIds([]);
        setConfettiTriggerSeq((s) => s + 1);
        soundSynth.playChampionFanfare(soundRef.current);
        triggerHaptic([25, 45, 35, 45, 70], hapticsRef.current);
      } else if (nextBanner.kind === 'human_win') {
        setWinnerGlowIds(nextBanner.winnerIds);
        setCalmWinnerIds([]);
        soundSynth.playWin(soundRef.current);
        triggerHaptic([18, 28, 30], hapticsRef.current);
      } else if (nextBanner.kind === 'split' || nextBanner.kind === 'all_bust') {
        setWinnerGlowIds(nextBanner.winnerIds);
        setCalmWinnerIds([]);
        soundSynth.playSplitChime(soundRef.current);
        triggerHaptic([18, 28, 18], hapticsRef.current);
      } else {
        setWinnerGlowIds([]);
        setCalmWinnerIds(nextBanner.winnerIds);
        if (isMatchEnd) {
          soundSynth.playLose(soundRef.current);
          triggerHaptic([30, 40], hapticsRef.current);
        } else {
          triggerHaptic([18, 24], hapticsRef.current);
        }
      }
    },
    [],
  );

  const enterStage2OrFinish = useCallback(
    (event: VfxDispatchEvent, runId: number, fast: boolean) => {
      if (runId !== activeRunIdRef.current) return;
      landedIdsRef.current.clear();
      flightMetaRef.current.clear();
      setActiveFlights([]);
      resetRollupOverrides();

      if (event.kind === 'payout' && event.banner) {
        const isMatchEnd = Boolean(event.isMatchEnd);
        pendingBannerRef.current = null;
        setPhaseSafe('celebrating');
        triggerBannerAudioAndVisuals(event.banner, isMatchEnd);

        const celebrateMs = getCelebrateDurationMs(event.banner, isMatchEnd, fast);
        const bannerKind = event.banner.kind;

        scheduleTimer(() => {
          if (runId !== activeRunIdRef.current) return;
          // Clear banner immediately before opening ShowdownOverlay so z-65 banner never overlaps modal.
          setBanner(null);
          activeBannerKindRef.current = null;
          setPhaseSafe('idle');
          const cb = pendingOnCompleteRef.current;
          pendingOnCompleteRef.current = null;
          cb?.();

          if (bannerKind !== 'champion') {
            scheduleTimer(() => {
              if (runId !== activeRunIdRef.current) return;
              clearVisualHighlights();
            }, BANNER_LINGER_MS);
          }
        }, celebrateMs);
      } else {
        activeBannerKindRef.current = null;
        setPhaseSafe('idle');
        const cb = pendingOnCompleteRef.current;
        pendingOnCompleteRef.current = null;
        cb?.();
      }
    },
    [
      clearVisualHighlights,
      resetRollupOverrides,
      scheduleTimer,
      setPhaseSafe,
      triggerBannerAudioAndVisuals,
    ],
  );

  const emitEvent = useCallback(
    (event: VfxDispatchEvent) => {
      // Cancel any previous in-flight sequence cleanly before launching a new one
      if (pendingOnCompleteRef.current) {
        const staleCb = pendingOnCompleteRef.current;
        pendingOnCompleteRef.current = null;
        clearTimers();
        landedIdsRef.current.clear();
        flightMetaRef.current.clear();
        setActiveFlights([]);
        resetRollupOverrides();
        staleCb();
      } else {
        clearTimers();
        landedIdsRef.current.clear();
        flightMetaRef.current.clear();
      }

      clearVisualHighlights();
      activeBannerKindRef.current = null;
      pendingBannerRef.current = event.banner ?? null;

      const runId = activeRunIdRef.current + 1;
      activeRunIdRef.current = runId;
      const seq = ++seqCounterRef.current;
      const fast = aiSpeedRef.current === 'fast';

      const validTransfers = event.transfers.filter((t) => t.amount > 0);
      const isPayoutWithBanner = event.kind === 'payout' && Boolean(event.banner);

      const handleMissingOrEmptyFlights = () => {
        pendingOnCompleteRef.current = event.onComplete ?? null;
        if (isPayoutWithBanner) {
          // CRITICAL (Bug 3 fix): never skip Stage 2 celebration even if anchors are missing
          // or reduced-motion is enabled.
          enterStage2OrFinish(event, runId, fast);
        } else {
          resetRollupOverrides();
          setActiveFlights([]);
          setPhaseSafe('idle');
          const cb = pendingOnCompleteRef.current;
          pendingOnCompleteRef.current = null;
          cb?.();
        }
      };

      if (validTransfers.length === 0) {
        handleMissingOrEmptyFlights();
        return;
      }

      const rootEl = getRootElement();
      const rootRect = rootEl?.getBoundingClientRect() ?? null;
      if (!rootRect) {
        handleMissingOrEmptyFlights();
        return;
      }

      const isSplitPayout = event.kind === 'payout' && validTransfers.length > 1;
      const denomLists =
        event.kind === 'ante'
          ? validTransfers.map((t) => {
              const first = buildFlightChipDenoms(t.amount, 1);
              return first.length > 0 ? first : [1 as ChipDenom];
            })
          : allocateDenomsForTransfers(validTransfers);

      const flights: ChipFlightItem[] = [];
      let globalStepIdx = 0;
      let maxEndMs = 0;

      validTransfers.forEach((transfer, tIdx) => {
        const fromPt = measureAnchor(transfer.from, rootRect);
        const toPt = measureAnchor(transfer.to, rootRect);
        if (!fromPt || !toPt) return;

        const denoms = denomLists[tIdx] ?? [];
        const stepAmounts = splitAmountAcrossSteps(transfer.amount, denoms.length);

        const baseDuration =
          event.kind === 'ante'
            ? fast
              ? 200
              : 340
            : event.kind === 'bet'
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
          event.kind === 'ante'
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
          event.kind === 'ante'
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
            event.kind === 'ante'
              ? 28 + (tIdx % 3) * 7
              : event.kind === 'bet'
                ? 46 + (cIdx % 4) * 8
                : isSplitPayout
                  ? 48 + ((tIdx + cIdx) % 4) * 12
                  : 64 + (cIdx % 4) * 10;

          const ctrl = computeControlPoint(fromPt, toPt, arcBase, radialBias);
          const delayMs = transferDelay + cIdx * innerStagger;
          const spinDeg = (cIdx % 2 === 0 ? 1 : -1) * (360 + (cIdx % 3) * 90);
          const id = `cf-${seq}-${tIdx}-${cIdx}`;
          const item: ChipFlightItem = {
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
          };

          flights.push(item);
          flightMetaRef.current.set(id, {
            from: transfer.from,
            to: transfer.to,
            stepAmount: stepAmounts[cIdx] ?? 0,
            stepIndex: globalStepIdx,
          });
          globalStepIdx++;
          maxEndMs = Math.max(maxEndMs, delayMs + baseDuration);
        });
      });

      if (flights.length === 0) {
        handleMissingOrEmptyFlights();
        return;
      }

      // Stage 1: flights + exact roll-up counter (banner/confetti wait for Stage 2!)
      rollupChipsRef.current = { ...event.prevChipsById };
      rollupPotRef.current = event.prevPot;
      setDisplayChipsById({ ...event.prevChipsById });
      setDisplayPot(event.prevPot);
      setActiveFlights(flights);
      setPhaseSafe(event.kind === 'payout' ? 'flying_payout' : 'flying_ambient');
      pendingOnCompleteRef.current = event.onComplete ?? null;

      // Deterministic backup landing timers (guarded by landedIdsRef so each fires once)
      flights.forEach((item) => {
        scheduleTimer(() => {
          handleLandingInternal(item, runId);
        }, item.delayMs + item.durationMs + 45);
      });

      // Stage 1 completion -> Stage 2 celebration (for payout) or idle finish
      scheduleTimer(() => {
        enterStage2OrFinish(event, runId, fast);
      }, maxEndMs + STAGE1_TAIL_MS);
    },
    [
      clearTimers,
      clearVisualHighlights,
      enterStage2OrFinish,
      handleLandingInternal,
      resetRollupOverrides,
      scheduleTimer,
      setPhaseSafe,
    ],
  );

  useEffect(() => {
    return () => {
      activeRunIdRef.current += 1;
      clearTimers();
      pendingOnCompleteRef.current = null;
    };
  }, [clearTimers]);

  return {
    activeFlights,
    onFlightLand,
    banner,
    confettiTriggerSeq,
    winnerGlowIds,
    calmWinnerIds,
    bonusWinnerIds,
    deltaBadges,
    displayChipsById,
    displayPot,
    potBounceSeq,
    dieRollSeq,
    sequencePhase,
    isSkippable,
    isSequencing,
    emitEvent,
    triggerDieRoll,
    skipActiveSequence,
    clearAllVfx,
  };
}
