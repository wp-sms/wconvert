import type { LoaderModule } from '../types';

/** Visible-page time without observed input. No input values or event history. */
export const inactivity: LoaderModule = {
  id: 'inactivity', kind: 'trigger', consentCategory: null,
  create(changed) {
    let since = performance.now();
    let timer: ReturnType<typeof setTimeout> | undefined;
    let target = Infinity;
    let min = Infinity;
    const elapsed = () => document.hidden ? 0 : performance.now() - since;
    const arm = () => {
      if (timer !== undefined || document.hidden || !Number.isFinite(target)) return;
      timer = setTimeout(() => {
        timer = undefined;
        if (!document.hidden && elapsed() >= target) { target = Infinity; changed(); }
        else arm();
      }, Math.max(1, target - elapsed()));
    };
    const reset = () => {
      since = performance.now();
      if (min < target) { target = min; clearTimeout(timer); timer = undefined; }
      arm();
    };
    const events = ['pointerdown', 'pointermove', 'keydown', 'touchstart', 'click', 'scroll'];
    for (const name of events) window.addEventListener(name, reset, { passive: true, capture: true });
    document.addEventListener('visibilitychange', reset, true);
    return {
      holds(rule) {
        const ms = Number(rule.seconds) * 1000;
        if (!Number.isFinite(ms) || ms <= 0) return false;
        if (ms < min) min = ms;
        const now = elapsed();
        if (ms > now && ms < target) { target = ms; clearTimeout(timer); timer = undefined; arm(); }
        return !document.hidden && now >= ms;
      },
      stop() {
        clearTimeout(timer);
        for (const name of events) window.removeEventListener(name, reset, true);
        document.removeEventListener('visibilitychange', reset, true);
      },
    };
  },
};
