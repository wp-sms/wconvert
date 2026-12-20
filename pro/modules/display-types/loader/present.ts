import { scheduledMount } from '@loader/scheduled-mount';
import { observePresentation } from '../../analytics/loader/bridge';
import { campaignLifecycle, notifyCampaign } from '@loader/events';
import type { OptinControls, PayloadEntry, PresentationSession, Presenter } from '@loader/types';
import type { TemplateTree } from '@renderer/types';
import { captureInto, createTemplatePresenter, whenInViewport } from '@loader/present';
import { captureEndpoint, googleFontsAllowed } from '@loader/payload';
import { decide, audienceAnswer, rulesOf } from '@loader/decide';
import { isWithinWindow } from '@loader/schedule';
import { bindJourney } from '@loader/journey';
import { pageLabel } from '@renderer/page-labels';
import { mount } from '@renderer/mount';
import { mountPopover } from './popover';
import { mountFullscreen } from './fullscreen';
import { selectAutomatic, showAutomatic } from '../../inline-placement/loader';
import { connectRecovery } from './recovery';
import type { connectContentLockCore, LockEntry } from '../../content-lock/loader/core';

const preserveQueryLinks = (mounted: { readonly root: HTMLElement | null }): void => {
  const host = mounted.root?.getRootNode();
  host?.addEventListener('click', (event) => {
    const link = (event.target as Element).closest?.<HTMLAnchorElement>('a.wc-button[href^="?"]');
    const raw = link?.getAttribute('href');
    if (!link || !raw || !location.search) return;
    const params = new URLSearchParams(location.search);
    for (const [key, value] of new URLSearchParams(raw)) params.set(key, value);
    link.href = `${location.pathname}?${params}${location.hash}`;
  });
};

const capture: typeof captureInto = (mounted, entry, controls) => {
  preserveQueryLinks(mounted);
  const fn = (window as Window & { __wcvJourneysCapture?: typeof captureInto }).__wcvJourneysCapture;
  (fn ?? captureInto)(mounted, entry, controls);
};

const basePresenter = createTemplatePresenter(capture);

function connectLock(base: PresentationSession, entries: readonly PayloadEntry[], changed: () => void): PresentationSession {
  const deps = {
    pageLabel, notifyCampaign, decide, audienceAnswer, rulesOf, isWithinWindow,
    captureEndpoint, googleFontsAllowed, bindJourney, whenInViewport, mount,
  };
  const get = () => (window as Window & { __wcvContentLock?: typeof connectContentLockCore }).__wcvContentLock;
  const fn = get();
  if (fn) return fn(base, entries as readonly LockEntry[], changed, deps);
  if (!entries.some(entry => (entry as LockEntry).content_lock?.mode === 'hide')) return base;
  let current = base;
  const onReady = () => {
    const late = get();
    if (!late || current !== base) return;
    current = late(base, entries as readonly LockEntry[], changed, deps);
    changed();
  };
  window.addEventListener('wconvert:content-lock-ready', onReady, { once: true });
  return {
    get select() { return current.select; },
    get decide() { return current.decide; },
    get watch() { return current.watch; },
    get activeOverlay() { return current.activeOverlay; },
    show: (entry, controls) => current.show(entry, controls),
    dispose: () => { window.removeEventListener('wconvert:content-lock-ready', onReady); current.dispose?.(); },
  };
}

/**
 * Pro's presenter: the three Display Types free has no container for, and
 * free's presenter for everything else.
 *
 * ============================================================================
 * IT DELEGATES. IT DOES NOT REPLACE.
 * ============================================================================
 * Pro ships a COMPLETE loader and dequeues free's, so on a Pro install this is
 * what draws the popups and the inline Optins too (ADR 0014). Reimplementing
 * either would put a second popup on the installs that pay for support, free
 * to drift from the one every other install runs — the same failure
 * `pro/tests/js/loader-boundary.test.ts` guards one layer up, where Pro's
 * module list must carry every free module.
 *
 * So the branch is as narrow as it can be: three Display Types are Pro's, and
 * the `else` is free's presenter with the entry and the controls handed
 * through untouched. Everything free's presenter knows about a popup — the
 * missing snapshot that spends no allowance, the anchor an inline Optin needs,
 * the two moments an Impression has — keeps working here because it is still
 * that code doing it.
 *
 * ============================================================================
 * WHAT PRO HAS TO REPEAT, AND WHY IT IS THE SHORT LIST.
 * ============================================================================
 * Only the four lines free's presenter spends on an overlay: refuse an entry
 * with no design, mount, bind capture, report the Impression. Capture comes
 * through free's exported {@link captureInto} rather than a copy, which is
 * what it was exported for — a submit-metered Optin converts when the Lead
 * lands and the CONTAINER cannot know whether it did, so the reporting has to
 * live on this side of the boundary either way (ADR 0025).
 *
 * **The Impression is reported on show, with no viewport to wait for.**
 * Fullscreen, floating bars and slide-ins render in the top layer, so
 * being rendered is being on screen. `inline` is the one that waits, and it is
 * free's to draw (CONTEXT.md, Impression).
 */
export const proPresenter: Presenter = {
  connect: ({ entries, changed }) => observePresentation(connectLock(connectRecovery(proPresenter, entries, changed, capture), entries, changed)),
  select: selectAutomatic,
  isResultFirst: (tree) => (window as Window & { __wcvJourneysResultFirst?: (tree: TemplateTree | null | undefined) => boolean }).__wcvJourneysResultFirst?.(tree) ?? false,
  show(entry: PayloadEntry, controls: OptinControls): void | boolean {
    if (entry.display_type !== 'floating_bar' && entry.display_type !== 'slide_in' && entry.display_type !== 'fullscreen') {
      return showAutomatic(entry, controls, basePresenter);
    }

    const template = entry.template;

    // An Optin whose snapshot is missing or malformed has nothing to draw. It
    // reports no Impression, so its allowance is unspent and it is shown again
    // on the next page view rather than silently consumed here — free's answer
    // for a popup, and there is no reason for a bar to have a different one.
    if (template === undefined || template === null) {
      return false;
    }

    const mounted = scheduledMount(entry.display_type === 'fullscreen' ? mountFullscreen : mountPopover, {
      ...campaignLifecycle(entry),
      displayType: entry.display_type,
      placement: entry.placement,
      template,
      // As free's presenter does, and it is one line rather than a shared
      // helper for the same reason the other four are: this branch is as narrow
      // as it can be, and everything else is free's code doing it.
      endsAt: entry.ends_at,
      googleFonts: googleFontsAllowed(),
      // Called rather than handed over: `controls` is the shell's object and a
      // bare reference to a method on it is a `this` waiting to be lost.
      onDismiss: () => controls.dismiss(),
      onConvert: () => controls.convert(),
    });

    if (!mounted.mounted) {
      return false;
    }

    try {
      mounted.show();
    } catch {
      mounted.close();
      return false;
    }

    capture(mounted, entry, controls);

    controls.impression();
    return true;
  },
};
