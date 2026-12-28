import { describe, expect, it } from 'vitest';
import { type BackButtonState, resolveBackAction } from '../hooks/useBackButtonHandler';

function makeState(overrides: Partial<BackButtonState> = {}): BackButtonState {
  return {
    hasActiveModal: false,
    counterOpen: false,
    raiseOpen: false,
    isSkippable: false,
    showdownVisible: false,
    inGame: true,
    ...overrides,
  };
}

describe('resolveBackAction z-index priority', () => {
  it('closes active modal first even when showdown, counter, raise, or VFX are open', () => {
    expect(
      resolveBackAction(
        makeState({
          hasActiveModal: true,
          counterOpen: true,
          raiseOpen: true,
          isSkippable: true,
          showdownVisible: true,
        }),
      ),
    ).toBe('close_modal');

    expect(
      resolveBackAction(makeState({ hasActiveModal: true, showdownVisible: true })),
    ).toBe('close_modal');
  });

  it('closes CounterDrawer before raise sheet, VFX skip, and showdown', () => {
    expect(
      resolveBackAction(
        makeState({
          counterOpen: true,
          raiseOpen: true,
          isSkippable: true,
          showdownVisible: true,
        }),
      ),
    ).toBe('close_counter');
  });

  it('closes raise bottom sheet before VFX skip and showdown', () => {
    expect(
      resolveBackAction(
        makeState({
          raiseOpen: true,
          isSkippable: true,
          showdownVisible: true,
        }),
      ),
    ).toBe('close_raise');
  });

  it('skips skippable VFX before closing showdown or exiting game', () => {
    expect(
      resolveBackAction(
        makeState({
          isSkippable: true,
          showdownVisible: true,
        }),
      ),
    ).toBe('skip_vfx');
  });

  it('closes showdown overlay before opening exit confirm modal', () => {
    expect(resolveBackAction(makeState({ showdownVisible: true }))).toBe('close_showdown');
  });

  it('opens exit confirm when in game with no overlays', () => {
    expect(resolveBackAction(makeState({ inGame: true }))).toBe('open_exit_confirm');
  });

  it('exits app when on home screen with no overlays', () => {
    expect(resolveBackAction(makeState({ inGame: false }))).toBe('exit_app');
  });
});
