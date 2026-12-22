import { useId } from 'react';
import { __, sprintf } from '@wordpress/i18n';
import { ExternalLink } from 'lucide-react';
import { Button } from '../components/ui/button';
import { tierName } from '../goals/availability';
import { adminSettings, hasWooCommerce } from '../settings';
import { PLUGINS_URL, PORTAL_DOWNLOADS_URL } from '../shell/HeaderTools';
import { PRO_PAGE_ID } from '../showcase/page';
import { useReplayOnHover } from '../showcase/useReplayOnHover';
import '../showcase/showcase.css';

/**
 * Illustrated Espresso Pro card in Settings (ADR 0116, upgraded by ADR 0194):
 * bundled copy with zero remote calls, linking into the dedicated `#pro`
 * showcase page (or Plugins when Pro is installed inactive) plus a quiet
 * download link for existing buyers.
 */
export function MoreWithPro() {
  const headingId = useId();
  const { playing, onMouseEnter } = useReplayOnHover(2250);
  const tier = tierName('pro');
  const inactive = adminSettings()?.proInstalledInactive === true;
  const woo = hasWooCommerce();

  return (
    <aside
      className={`wconvert-more-pro wconvert-pro-motion ${playing ? 'is-playing' : ''}`}
      aria-labelledby={headingId}
      onMouseEnter={onMouseEnter}
    >
      <div className="wconvert-more-pro__art" aria-hidden="true">
        <svg viewBox="0 0 210 54" fill="none">
          <rect x="4" y="7" width="58" height="40" rx="5" fill="var(--pro-paper)" />
          <rect x="10" y="14" width="36" height="5" rx="2" fill="var(--primary)" />
          <rect x="10" y="25" width="46" height="14" rx="3" fill="var(--brand)" />
          <path className="wconvert-pro-m-stream" d="M66 27 H88" stroke="var(--brand)" strokeWidth="1.8" strokeDasharray="3 3" />
          <rect x="92" y="9" width="112" height="16" rx="4" fill="var(--frame-tint)" stroke="var(--frame-line)" />
          <text x="148" y="20" textAnchor="middle" fill="var(--ice)" fontSize="8.4" fontWeight="600" fontFamily="var(--font-sans)">
            {__('Exit · A/B · Quizzes', 'wconvert')}
          </text>
          <rect x="92" y="31" width="112" height="16" rx="4" fill="var(--frame-tint)" stroke="var(--frame-line)" />
          <text x="148" y="42" textAnchor="middle" fill="var(--pro-paper)" fontSize="8.4" fontWeight="600" fontFamily="var(--font-sans)">
            {woo ? __('ESPs · Webhooks · Woo', 'wconvert') : __('ESPs · Webhooks · GA4', 'wconvert')}
          </text>
        </svg>
      </div>
      <h2 id={headingId}>
        {sprintf(/* translators: %s: the paid tier's name, e.g. “Pro”. */ __('More with %s', 'wconvert'), tier)}
      </h2>
      <p>
        {sprintf(/* translators: %s: the paid tier's name, e.g. “Pro”. */ __('All 10 %s modules in one add-on — zero view limits.', 'wconvert'), tier)}
      </p>
      {inactive ? (
        <div className="wconvert-toolbar">
          <Button asChild variant="brand" className="wconvert-more-pro__cta">
            <a href={PLUGINS_URL}>{__('Activate it', 'wconvert')}</a>
          </Button>
        </div>
      ) : (
        <>
          <div className="wconvert-toolbar">
            <Button asChild variant="brand" className="wconvert-more-pro__cta">
              <a href={`#${PRO_PAGE_ID}`}>
                {sprintf(/* translators: %s: the paid tier's name, e.g. “Pro”. */ __('Explore %s', 'wconvert'), tier)}
              </a>
            </Button>
          </div>
          <p className="wconvert-more-pro__bought">
            {sprintf(/* translators: %s: the paid tier's name, e.g. “Pro”. */ __('Already bought %s?', 'wconvert'), tier)}{' '}
            <a className="inline-flex items-center gap-1" href={PORTAL_DOWNLOADS_URL} target="_blank" rel="noopener noreferrer">
              {__('Download it from your account', 'wconvert')}
              <ExternalLink aria-hidden="true" className="size-3 rtl:-scale-x-100" />
              <span className="sr-only">{__('(opens in a new tab)', 'wconvert')}</span>
            </a>
          </p>
        </>
      )}
    </aside>
  );
}
