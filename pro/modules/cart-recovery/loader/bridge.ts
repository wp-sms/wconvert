import { registerLeafRenderer } from '@renderer/render';
import type { RuleEvaluator } from '@loader/types';
import type * as Commerce from './context';
import { cookieMatches } from './cart';

const currentOrigin = (() => {
  const src = (document.currentScript as HTMLScriptElement | null)?.src;
  if (!src) return null;
  try { return new URL(src, location.href).origin; } catch { return null; }
})();

function trustedRuntimeUrl(rawUrl: string | null | undefined): string | null {
  if (!rawUrl) return null;
  try {
    const parsed = new URL(rawUrl, location.href);
    if (!/^https?:$/.test(parsed.protocol)) return null;
    if (parsed.origin === location.origin) return parsed.href;
    const scriptSrc = document.getElementById('wconvert-pro-loader-js')?.getAttribute('src');
    const scriptOrigin = currentOrigin ?? (scriptSrc ? new URL(scriptSrc, location.href).origin : null);
    return scriptOrigin !== null && parsed.origin === scriptOrigin ? parsed.href : null;
  } catch {
    return null;
  }
}

/** A shared browser module is fetched only on pages with a commerce projection. */
export function createCartEvaluator(changed: () => void): RuleEvaluator {
  let runtime: typeof Commerce | undefined, stop: (() => void) | undefined, stopped = false, status = 'pending';
  const url = trustedRuntimeUrl(document.getElementById('wconvert-payload')?.getAttribute('data-commerce-runtime'));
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
