import { __, sprintf } from '@wordpress/i18n';
import { tierName, tierProductName } from '../goals/availability';
import type { ExtraPage } from '../extraPages';
import { lazyScreen } from '../lib/requestActivity';
import { ProSkeleton } from './ProSkeleton';

/** The Pro showcase page's hash on the one WConvert screen (`#pro`, ADR 0194). */
export const PRO_PAGE_ID = 'pro';

/**
 * WConvert → WConvert Pro (ADR 0194): Free's dedicated in-app showcase page,
 * reached from the WordPress submenu, header pill, Settings card, footer link,
 * and contextual discovery cards. Lazy-loaded so it adds zero weight to main.js.
 */
export const PRO_PAGE: ExtraPage = {
  id: PRO_PAGE_ID,
  get title() { return tierProductName('pro'); },
  get description() {
    return sprintf(
      /* translators: %s: the paid tier's name, e.g. “Pro”. */
      __('Every %s feature in one add-on. No view or lead limits.', 'wconvert'),
      tierName('pro'),
    );
  },
  Component: lazyScreen(() => import('./ProPage').then((module) => ({ default: module.ProPage }))),
  skeleton: ProSkeleton,
};
