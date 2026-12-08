import { useEffect, useRef } from 'react';
import { AppState, Platform } from 'react-native';

/**
 * Re-runs an action on an interval while the screen is actually being looked
 * at. There is no socket client in this app, so a WhatsApp thread stays
 * current by asking; polling in the background would waste the user's data
 * and keep the backend busy for nobody.
 *
 * It also has a useful side effect on Render's free tier: while a tab is
 * open the instance stays awake, so Meta's webhook deliveries are not lost
 * to a cold start.
 */
export function usePoll(action: () => void | Promise<void>, intervalMs: number, enabled = true) {
  const actionRef = useRef(action);
  actionRef.current = action;

  useEffect(() => {
    if (!enabled || intervalMs <= 0) return;

    let timer: ReturnType<typeof setInterval> | null = null;
    let running = false;

    const tick = async () => {
      // Never let a slow response stack up behind the previous one.
      if (running) return;
      running = true;
      try {
        await actionRef.current();
      } finally {
        running = false;
      }
    };

    const start = () => {
      if (timer) return;
      timer = setInterval(() => void tick(), intervalMs);
    };
    const stop = () => {
      if (!timer) return;
      clearInterval(timer);
      timer = null;
    };

    const visible = () =>
      Platform.OS !== 'web' || typeof document === 'undefined' || !document.hidden;

    if (visible()) start();

    const onVisibility = () => {
      if (visible()) {
        void tick(); // Catch up immediately on returning to the tab.
        start();
      } else {
        stop();
      }
    };

    if (Platform.OS === 'web' && typeof document !== 'undefined') {
      document.addEventListener('visibilitychange', onVisibility);
    }
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'active') {
        void tick();
        start();
      } else {
        stop();
      }
    });

    return () => {
      stop();
      if (Platform.OS === 'web' && typeof document !== 'undefined') {
        document.removeEventListener('visibilitychange', onVisibility);
      }
      sub.remove();
    };
  }, [enabled, intervalMs]);
}
