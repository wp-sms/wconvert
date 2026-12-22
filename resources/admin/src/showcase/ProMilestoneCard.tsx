import { useState } from 'react';
import { __, _n, sprintf } from '@wordpress/i18n';
import { Check } from 'lucide-react';
import { Button } from '../components/ui/button';
import { tierName } from '../goals/availability';
import { formatCount } from '../lib/format';
import { adminSettings, hasWooCommerce } from '../settings';
import { dismissProMilestone } from './proMilestoneApi';
import { PRO_PAGE_ID } from './page';
import { useReplayOnHover } from './useReplayOnHover';
import './showcase.css';

/**
 * Dismissed during this page load: mirrors `ReviewCard` so navigating between
 * sections never flashes the card back before a reload.
 */
let dismissedThisLoad = false;

/** For tests: forget a dismissal from an earlier render. */
export function resetProMilestoneCardForTests(): void {
  dismissedThisLoad = false;
}

/**
 * Dismissible milestone card above Campaigns on active Free installs (ADR 0194).
 *
 * The server decides when it shows (`wconvertAdmin.proMilestone`): only after
 * the getting-started checklist is hidden, the review card is not showing,
 * `ProHints::shown()` is true, Pro is not installed inactive, this user has not
 * dismissed it, and lifetime conversions reached the threshold.
 */
export function ProMilestoneCard() {
  const milestone = adminSettings()?.proMilestone ?? null;
  const [dismissed, setDismissed] = useState(dismissedThisLoad);
  const { playing, onMouseEnter } = useReplayOnHover(2050);

  if (milestone === null || dismissed) return null;

  const woo = hasWooCommerce();
  const formatted = formatCount(milestone.conversions);
  const eyebrow = sprintf(
    /* translators: %s: formatted lifetime conversion count, e.g. “210”. */
    _n('%s conversion captured', '%s conversions captured', milestone.conversions, 'wconvert'),
    formatted,
  );

  const dismiss = () => {
    dismissedThisLoad = true;
    void dismissProMilestone().catch(() => undefined);
    setDismissed(true);
    const title = document.querySelector<HTMLElement>('#wconvert-admin .wconvert-page-title');
    if (title) {
      title.tabIndex = -1;
      title.focus();
    }
  };

  return (
    <section
      className={`wconvert-pro-milestone wconvert-pro-motion ${playing ? 'is-playing' : ''}`}
      aria-labelledby="wconvert-pro-milestone-title"
      onMouseEnter={onMouseEnter}
    >
      <div className="wconvert-pro-milestone__body">
        <div className="wconvert-pro-milestone__art" aria-hidden="true">
          <svg viewBox="0 0 94 64" fill="none">
            <rect x="4" y="6" width="86" height="52" rx="6" fill="var(--background)" stroke="var(--border)" />
            <path className="wconvert-pro-m-draw" d="M 14 46 L 34 36 L 52 40 L 76 16" stroke="var(--success)" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" />
            <circle className="wconvert-pro-m-badge" cx="76" cy="16" r="5" fill="var(--brand)" stroke="var(--primary)" strokeWidth="1.5" />
            <rect x="12" y="13" width="44" height="12" rx="6" fill="var(--ice)" />
            <text x="34" y="21.5" textAnchor="middle" fill="var(--secondary-foreground)" fontSize="7.2" fontWeight="700" fontFamily="var(--font-sans)">
              {formatted}
            </text>
          </svg>
        </div>
        <div>
          <div className="wconvert-pro-milestone__eyebrow">
            <Check aria-hidden="true" />
            <span>{eyebrow}</span>
          </div>
          <h2 id="wconvert-pro-milestone-title" className="wconvert-pro-milestone__title">
            {woo
              ? __('Ready to recover abandoned carts too?', 'wconvert')
              : __('Ready to convert even more visits?', 'wconvert')}
          </h2>
          <p className="wconvert-pro-milestone__lede">
            {woo
              ? __('Add cart recovery, exit intent, A/B tests, and email/webhook sync.', 'wconvert')
              : __('Add exit intent, A/B tests, and Mailchimp, Brevo, or Zapier sync.', 'wconvert')}
          </p>
        </div>
        <div className="wconvert-pro-milestone__actions wconvert-toolbar">
          <Button asChild>
            <a href={`#${PRO_PAGE_ID}`}>
              {sprintf(/* translators: %s: the paid tier's name, e.g. “Pro”. */ __('Explore %s', 'wconvert'), tierName('pro'))}
            </a>
          </Button>
          <Button type="button" variant="ghost" onClick={dismiss}>
            {__('Dismiss', 'wconvert')}
          </Button>
        </div>
      </div>
    </section>
  );
}
