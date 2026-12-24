import { useEffect, useRef } from 'react';

export interface BackButtonHandlerOptions {
  isSkippable: boolean;
  counterOpen: boolean;
  showdownVisible: boolean;
  hasActiveModal: boolean;
  inGame: boolean;
  onSkipVfx: () => void;
  onCloseCounter: () => void;
  onCloseShowdown: () => void;
  onCloseModal: () => void;
  onOpenExitConfirm: () => void;
  onExitApp: () => void;
}

/**
 * Registers Android hardware backButton handling via @capacitor/app (safe no-op in browser).
 * Priority: skippable VFX -> counter -> showdown overlay -> modal -> exit confirm -> exitApp.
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
          if (current.isSkippable) {
            current.onSkipVfx();
            return;
          }
          if (current.counterOpen) {
            current.onCloseCounter();
            return;
          }
          if (current.showdownVisible) {
            current.onCloseShowdown();
            return;
          }
          if (current.hasActiveModal) {
            current.onCloseModal();
            return;
          }
          if (current.inGame) {
            current.onOpenExitConfirm();
            return;
          }
          current.onExitApp();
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
