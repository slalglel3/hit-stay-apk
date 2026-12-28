import { useEffect, useRef } from 'react';

export type BackAction =
  | 'close_modal'
  | 'close_counter'
  | 'close_raise'
  | 'skip_vfx'
  | 'close_showdown'
  | 'open_exit_confirm'
  | 'exit_app';

export interface BackButtonState {
  hasActiveModal: boolean;
  counterOpen: boolean;
  raiseOpen: boolean;
  isSkippable: boolean;
  showdownVisible: boolean;
  inGame: boolean;
}

/**
 * Pure z-index stack resolver for Android hardware back button handling.
 * Order matches actual visual stacking 1:1 from topmost to bottommost.
 */
export function resolveBackAction(state: BackButtonState): BackAction {
  if (state.hasActiveModal) return 'close_modal';
  if (state.counterOpen) return 'close_counter';
  if (state.raiseOpen) return 'close_raise';
  if (state.isSkippable) return 'skip_vfx';
  if (state.showdownVisible) return 'close_showdown';
  if (state.inGame) return 'open_exit_confirm';
  return 'exit_app';
}

export interface BackButtonHandlerOptions extends BackButtonState {
  onSkipVfx: () => void;
  onCloseCounter: () => void;
  onCloseRaise: () => void;
  onCloseShowdown: () => void;
  onCloseModal: () => void;
  onOpenExitConfirm: () => void;
  onExitApp: () => void;
}

/**
 * Registers Android hardware backButton handling via @capacitor/app (safe no-op in browser).
 */
export function useBackButtonHandler(options: BackButtonHandlerOptions): void {
  const optionsRef = useRef<BackButtonHandlerOptions>(options);
  optionsRef.current = options;

  useEffect(() => {
    let cancelled = false;
    let removeListener: (() => Promise<void> | void) | null = null;

    const register = async () => {
      try {
        const mod = await import('@capacitor/app');
        if (cancelled || !mod?.App || typeof mod.App.addListener !== 'function') return;
        const handle = await mod.App.addListener('backButton', () => {
          const current = optionsRef.current;
          switch (resolveBackAction(current)) {
            case 'close_modal':
              current.onCloseModal();
              return;
            case 'close_counter':
              current.onCloseCounter();
              return;
            case 'close_raise':
              current.onCloseRaise();
              return;
            case 'skip_vfx':
              current.onSkipVfx();
              return;
            case 'close_showdown':
              current.onCloseShowdown();
              return;
            case 'open_exit_confirm':
              current.onOpenExitConfirm();
              return;
            case 'exit_app':
              current.onExitApp();
              return;
          }
        });
        if (cancelled) {
          await handle.remove();
        } else {
          removeListener = () => handle.remove();
        }
      } catch {
        // Ignore when running outside native Capacitor shell
      }
    };

    void register();

    return () => {
      cancelled = true;
      if (removeListener) {
        try {
          void removeListener();
        } catch {
          // Ignore cleanup errors
        }
      }
    };
  }, []);
}
