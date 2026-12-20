import type { LoaderModule } from '../types';

/**
 * `time_on_page` — fires N seconds after NAVIGATION START.
 *
 * `performance.now()`, never a timestamp taken when this script executed. That
 * one line is the whole rule: delay-JS plugins run the loader seconds after
 * navigation, and a loader clocking from its own execution silently DOUBLES
 * every time-based rule — under a 5-second delay a "show after 5 seconds"
 * Optin fires at ten. Measured on Flying Scripts' default 5s fallback: from
 * navigation start it fired at 5,142 ms; from script start, nothing in a
 * 9-second window (ADR 0004). Not a crash — a wrong number nobody notices.
 */
export const timeOnPage: LoaderModule = {
  id: 'time_on_page',
  kind: 'trigger',
  consentCategory: null,
  create: (changed) => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    let target = Infinity;

    return {
      holds: (rule) => {
        const now = performance.now(), ms = Number(rule.seconds) * 1000;
        if (ms > now && ms < target) {
          clearTimeout(timer);
          timer = setTimeout(() => { target = Infinity; changed(); }, Math.max(1, (target = ms) - now));
        }
        return now >= ms;
      },
      stop: () => clearTimeout(timer),
    };
  },
};
