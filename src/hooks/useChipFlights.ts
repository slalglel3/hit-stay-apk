import { useCallback, useEffect, useRef, useState } from 'react';
import type { ChipDenom } from '../utils/chipDenom';
import {
  type FlightMeta,
  buildFlightTransferPlan,
  getRootElement,
} from '../utils/flightMath';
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

const STAGE1_TAIL_MS = 120;
const BANNER_LINGER_MS = 350;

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

      const plan = buildFlightTransferPlan(event.kind, validTransfers, rootRect, seq, fast);
      if (plan.flights.length === 0) {
        handleMissingOrEmptyFlights();
        return;
      }

      flightMetaRef.current = plan.metas;

      // Stage 1: flights + exact roll-up counter (banner/confetti wait for Stage 2!)
      rollupChipsRef.current = { ...event.prevChipsById };
      rollupPotRef.current = event.prevPot;
      setDisplayChipsById({ ...event.prevChipsById });
      setDisplayPot(event.prevPot);
      setActiveFlights(plan.flights);
      setPhaseSafe(event.kind === 'payout' ? 'flying_payout' : 'flying_ambient');
      pendingOnCompleteRef.current = event.onComplete ?? null;

      plan.flights.forEach((item) => {
        scheduleTimer(() => {
          handleLandingInternal(item, runId);
        }, item.delayMs + item.durationMs + 45);
      });

      scheduleTimer(() => {
        enterStage2OrFinish(event, runId, fast);
      }, plan.maxEndMs + STAGE1_TAIL_MS);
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
