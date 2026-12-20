import type { PresentationSession } from '@loader/types';

declare global { interface Window { __wcvObserve?: (session: PresentationSession) => PresentationSession; __wcvRevenue?: (session: PresentationSession) => PresentationSession; __wcvRevenueResult?: (id: string) => void; } }

/** All observation wrapping lives in the optional asset; absent/failed observers leave presentation intact. */
export function observePresentation(session: PresentationSession): PresentationSession {
  let current = session;
  const applied = new Set<unknown>();
  const apply = (observer: ((session: PresentationSession) => PresentationSession) | undefined) => {
    if (!observer || applied.has(observer)) return false;
    applied.add(observer);
    try { current = observer(current); } catch { /* Optional observer. */ }
    return true;
  };
  const onAnalytics = () => { if (apply(window.__wcvObserve)) window.removeEventListener('wconvert:analytics-ready', onAnalytics); };
  const onRevenue = () => { if (apply(window.__wcvRevenue)) window.removeEventListener('wconvert:revenue-ready', onRevenue); };
  if (!apply(window.__wcvObserve)) window.addEventListener('wconvert:analytics-ready', onAnalytics);
  if (!apply(window.__wcvRevenue)) window.addEventListener('wconvert:revenue-ready', onRevenue);
  return {
    get select() { return current.select; },
    get decide() { return current.decide; },
    get watch() { return current.watch; },
    get activeOverlay() { return current.activeOverlay; },
    show: (entry, controls) => current.show(entry, controls),
    dispose: () => {
      window.removeEventListener('wconvert:analytics-ready', onAnalytics);
      window.removeEventListener('wconvert:revenue-ready', onRevenue);
      current.dispose?.();
    },
  };
}
