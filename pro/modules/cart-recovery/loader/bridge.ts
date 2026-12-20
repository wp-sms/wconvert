import { registerLeafRenderer } from '@renderer/render';
import type { RuleEvaluator } from '@loader/types';
import type * as Commerce from './context';
import { cookieMatches } from './cart';

/** A shared browser module is fetched only on pages with a commerce projection. */
export function createCartEvaluator(changed: () => void): RuleEvaluator {
  let runtime: typeof Commerce | undefined, stop: (() => void) | undefined, stopped = false, status = 'pending';
  const rawUrl = document.getElementById('wconvert-payload')?.getAttribute('data-commerce-runtime');
  let url: string | null = null;
  if (rawUrl) {
    try {
      const parsed = new URL(rawUrl, location.href);
      if (parsed.origin === location.origin && /^https?:$/.test(parsed.protocol)) url = parsed.href;
    } catch { /* malformed runtime url */ }
  }
  if (url) void import(/* @vite-ignore */ url).then((module: typeof Commerce) => {
    if (stopped) return;
    runtime = module; registerLeafRenderer(module.renderProductNode);
    stop = module.watchCart(changed); changed();
  }).catch(() => { status = 'unavailable'; changed(); });
  return {
    holds: rule => rule.context_key ? runtime?.cartMatch(rule.context_key) ?? false : cookieMatches(rule),
    // A projected answer is settled only once the runtime has read the cart; the
    // cookie is read on the spot. "Cart is empty" waits for it (ADR 0139), and
    // `watchCart` asks the shell to decide again when it arrives.
    known: rule => !rule.context_key || (runtime?.cartKnown(rule.context_key) ?? false),
    diagnostic: () => runtime?.contextStatus() ?? (url ? status : ''),
    stop: url ? () => { stopped = true; stop?.(); } : undefined,
  };
}
