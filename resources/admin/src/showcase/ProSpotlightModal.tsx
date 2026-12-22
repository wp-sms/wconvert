import { useRef, type RefObject } from 'react';
import { __, sprintf } from '@wordpress/i18n';
import { ArrowUpRight, RotateCcw } from 'lucide-react';
import { Button } from '../components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '../components/ui/dialog';
import { tierName, tierProductName } from '../goals/availability';
import { adminSettings } from '../settings';
import { PLUGINS_URL, proUrl } from '../shell/HeaderTools';
import { ModalSpotlightArt, type SpotlightKind } from './illustrations';
import { PRO_PAGE_ID } from './page';
import { useReplayOnHover } from './useReplayOnHover';
import './showcase.css';

interface SpotlightCopy {
  readonly title: string;
  readonly desc: string;
  readonly bullets: readonly string[];
  readonly duration: number;
}

function spotlightCopy(kind: SpotlightKind): SpotlightCopy {
  switch (kind) {
    case 'triggers':
      return {
        title: __('Exit intent & smart targeting', 'wconvert'),
        desc: __('Show campaigns as visitors move to leave, scroll up, or match UTMs.', 'wconvert'),
        bullets: [
          __('Exit intent, scroll-up, and click-element triggers', 'wconvert'),
          __('Target by referrer, UTM parameters, or ad blockers', 'wconvert'),
          __('Runs locally in the browser — works with every page cache', 'wconvert'),
        ],
        duration: 2350,
      };
    case 'ab':
      return {
        title: __('A/B testing', 'wconvert'),
        desc: __('Split traffic between designs and promote the winner in one click.', 'wconvert'),
        bullets: [
          __('Each browser sees one consistent variant', 'wconvert'),
          __('Compare views, leads, and rates inside Analytics', 'wconvert'),
          __('Keeps losing variant history intact when a test ends', 'wconvert'),
        ],
        duration: 2250,
      };
    case 'quiz':
      return {
        title: __('Branching quizzes & results', 'wconvert'),
        desc: __('Send visitors along tailored lines to personalized recommendations.', 'wconvert'),
        bullets: [
          __('Visual Flow map with color-coded answer lines', 'wconvert'),
          __('Capture email or phone before or after the result', 'wconvert'),
          __('Every answer saves right on the Lead record', 'wconvert'),
        ],
        duration: 2200,
      };
    case 'woo':
      return {
        title: __('WooCommerce cart recovery & sales', 'wconvert'),
        desc: __('Target live baskets, auto-apply coupons, and see orders per campaign.', 'wconvert'),
        bullets: [
          __('Rules for cart items, categories, quantity, and total', 'wconvert'),
          __('One-click coupon links and Add to cart recommendations', 'wconvert'),
          __('Privacy-safe Campaign Sales report for paid orders', 'wconvert'),
        ],
        duration: 2450,
      };
    case 'inline':
      return {
        title: __('Auto inline placement & content lock', 'wconvert'),
        desc: __('Insert forms automatically across posts, or unlock bonus sections on signup.', 'wconvert'),
        bullets: [
          __('Insert before content, after content, or after paragraph N', 'wconvert'),
          __('Never modifies your saved post HTML', 'wconvert'),
          __('Content lock remembers unlocked access in the browser', 'wconvert'),
        ],
        duration: 2300,
      };
    case 'integrations':
      return {
        title: __('ESPs & signed webhooks', 'wconvert'),
        desc: __('Send leads to Mailchimp, Brevo, Mailtrap, or any tool via webhooks.', 'wconvert'),
        bullets: [
          __('Map extra quiz and enquiry answers to provider fields', 'wconvert'),
          __('Standard signed webhooks for Zapier, Make, n8n, and CRMs', 'wconvert'),
          __('Auto retries, outage alerts, and one-click bulk resend', 'wconvert'),
        ],
        duration: 2600,
      };
  }
}

/**
 * Interactive Feature Spotlight modal (ADR 0194), always loaded lazily so its
 * illustrations never enter `main.js`. Plays its smooth preview once on open,
 * offers a Replay button, links to `#pro`, and adapts automatically when Pro
 * is installed inactive.
 */
export function ProSpotlightModal({
  kind,
  onClose,
  returnFocusTo,
}: {
  kind: SpotlightKind | null;
  onClose: () => void;
  returnFocusTo?: RefObject<HTMLElement | null>;
}) {
  const copy = kind ? spotlightCopy(kind) : null;
  const { playing, runId, replay } = useReplayOnHover(copy?.duration ?? 2200, kind !== null);
  const navigatingAway = useRef(false);
  const inactive = adminSettings()?.proInstalledInactive === true;
  const tier = tierName('pro');
  const product = tierProductName('pro');

  return (
    <Dialog open={kind !== null} onOpenChange={(open) => { if (!open) onClose(); }}>
      {kind !== null && copy !== null && (
        <DialogContent
          className="wconvert-pro-modal"
          onCloseAutoFocus={(event) => {
            if (navigatingAway.current) {
              navigatingAway.current = false;
              return;
            }
            if (!returnFocusTo?.current?.isConnected) return;
            event.preventDefault();
            returnFocusTo.current.focus({ preventScroll: true });
          }}
        >
          <div className="wconvert-pro-modal__head">
            <span className="wconvert-pro-pill-tag">{product}</span>
            <DialogTitle>{copy.title}</DialogTitle>
            <DialogDescription className="sr-only">{copy.desc}</DialogDescription>
          </div>
          <div className="wconvert-pro-modal__scroll">
            <div className={`wconvert-pro-modal__art wconvert-pro-motion ${playing ? 'is-playing' : ''}`}>
              <button type="button" className="wconvert-pro-modal__replay" onClick={replay}>
                <RotateCcw aria-hidden="true" className="size-3" />
                {__('Replay', 'wconvert')}
              </button>
              <div key={runId} className="flex w-full justify-center">
                <ModalSpotlightArt kind={kind} />
              </div>
            </div>
            <div className="wconvert-pro-modal__body">
              <p className="wconvert-pro-modal__desc">{copy.desc}</p>
              <ul className="wconvert-pro-modal__bullets">
                {copy.bullets.map((line) => <li key={line}>{line}</li>)}
              </ul>
              <p className="wconvert-pro-modal__note m-0">
                {sprintf(
                  /* translators: %s: the paid tier's name, e.g. “Pro”. */
                  __('Included with all 10 %s modules · Unlimited views & leads.', 'wconvert'),
                  tier,
                )}
              </p>
            </div>
          </div>
          <div className="wconvert-pro-modal__foot wconvert-toolbar">
            <Button type="button" variant="outline" onClick={() => {
              navigatingAway.current = true;
              onClose();
              window.location.hash = `#${PRO_PAGE_ID}`;
            }}>
              {sprintf(/* translators: %s: the paid tier's name, e.g. “Pro”. */ __('All %s features', 'wconvert'), tier)}
            </Button>
            {inactive ? (
              <Button asChild variant="brand">
                <a href={PLUGINS_URL}>
                  {sprintf(/* translators: %s: the paid tier's name, e.g. “Pro”. */ __('Activate %s in Plugins', 'wconvert'), tier)}
                </a>
              </Button>
            ) : (
              <Button asChild variant="brand">
                <a href={proUrl('spotlight-modal')} target="_blank" rel="noopener noreferrer">
                  {sprintf(/* translators: %s: the paid product's name, e.g. “WConvert Pro”. */ __('Get %s', 'wconvert'), product)}
                  <ArrowUpRight aria-hidden="true" className="size-3.5 rtl:-scale-x-100" />
                  <span className="sr-only">{__('(opens in a new tab)', 'wconvert')}</span>
                </a>
              </Button>
            )}
          </div>
        </DialogContent>
      )}
    </Dialog>
  );
}
