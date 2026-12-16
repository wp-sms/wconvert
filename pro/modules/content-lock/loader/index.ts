import { pageLabel } from '@renderer/page-labels';
import { notifyCampaign } from '@loader/events';
import type { LoaderModule, PresentationSession } from '@loader/types';
import { decide, audienceAnswer, rulesOf, type Decision } from '@loader/decide';
import { isWithinWindow } from '@loader/schedule';
import { captureEndpoint, googleFontsAllowed } from '@loader/payload';
import { bindJourney } from '@loader/journey';
import { whenInViewport } from '@loader/present';
import { mount } from '@renderer/mount';
import { connectContentLockCore, lockAvailableWith, lockConfigured, lockFamily, lockRegion, REGION, type LockEntry } from './core';

export const CONTENT_LOCK_MODULES: readonly LoaderModule[] = [];
export { REGION, lockConfigured, lockFamily, lockRegion };

export function lockAvailable(entry: LockEntry, input: Decision): boolean {
  return lockAvailableWith(entry, input, { isWithinWindow, audienceAnswer });
}

export function connectContentLock(base: PresentationSession, entries: readonly LockEntry[], changed: () => void): PresentationSession {
  return connectContentLockCore(base, entries, changed, {
    pageLabel, notifyCampaign, decide, audienceAnswer, rulesOf, isWithinWindow,
    captureEndpoint, googleFontsAllowed, bindJourney, whenInViewport, mount,
  });
}
