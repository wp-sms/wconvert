import { useRef, useState, type ReactNode } from 'react';
import { __, sprintf } from '@wordpress/i18n';
import { Badge } from '../components/ui/badge';
import { Button } from '../components/ui/button';
import { tierName, tierProductName } from '../goals/availability';
import { adminSettings, hasWooCommerce } from '../settings';
import { PLUGINS_URL } from '../shell/HeaderTools';
import { proHintsShown } from '../shell/ProHint';
import { GoalBasketValueArt, GoalCartRecoveryArt, GoalQuizArt, type SpotlightKind } from './illustrations';
import { LazySpotlightHost } from './ProSpotlightStrip';
import { useReplayOnHover } from './useReplayOnHover';
import './showcase.css';

/**
 * Separated "More goals with WConvert Pro" row below Free goals on Creation
 * Step 1 (ADR 0194). Strictly gated on `proHintsShown()`, shows WooCommerce
 * commerce goals ONLY when WooCommerce is active, and opens the lazy Spotlight
 * preview modal on click (or links straight to Plugins when Pro is installed
 * inactive).
 */
export function ProGoalRow() {
  const [spotlight, setSpotlight] = useState<SpotlightKind | null>(null);
  const triggerRef = useRef<HTMLElement | null>(null);

  if (!proHintsShown()) return null;

  const woo = hasWooCommerce();
  const tier = tierName('pro');
  const product = tierProductName('pro');
  const inactive = adminSettings()?.proInstalledInactive === true;

  const openSpotlight = (kind: SpotlightKind, trigger: HTMLElement | null) => {
    triggerRef.current = trigger;
    setSpotlight(kind);
  };

  return (
    <section className="wconvert-pro-goals" aria-labelledby="wconvert-pro-goals-heading">
      <div className="wconvert-pro-goals__head">
        <h3 id="wconvert-pro-goals-heading">
          {sprintf(/* translators: %s: the paid product's name, e.g. “WConvert Pro”. */ __('More goals with %s', 'wconvert'), product)}
        </h3>
        <span>{__('Hover or click to preview', 'wconvert')}</span>
      </div>
      <div className="wconvert-pro-goals__grid">
        <ProGoalCard
          title={__('Find a match (Quiz)', 'wconvert')}
          badge={tier}
          description={__('Send answers to tailored product or page recommendations.', 'wconvert')}
          art={<GoalQuizArt />}
          inactive={inactive}
          tier={tier}
          onPreview={(trigger) => openSpotlight('quiz', trigger)}
        />
        {woo && (
          <>
            <ProGoalCard
              title={__('Recover abandoned carts', 'wconvert')}
              badge={sprintf(/* translators: %s: the paid tier's name, e.g. “Pro”. */ __('%s · Woo', 'wconvert'), tier)}
              description={__('Bring departing shoppers back with a 1-click coupon.', 'wconvert')}
              art={<GoalCartRecoveryArt />}
              inactive={inactive}
              tier={tier}
              onPreview={(trigger) => openSpotlight('woo', trigger)}
            />
            <ProGoalCard
              title={__('Increase basket value', 'wconvert')}
              badge={sprintf(/* translators: %s: the paid tier's name, e.g. “Pro”. */ __('%s · Woo', 'wconvert'), tier)}
              description={__('Suggest matching extras while shoppers build their cart.', 'wconvert')}
              art={<GoalBasketValueArt />}
              inactive={inactive}
              tier={tier}
              onPreview={(trigger) => openSpotlight('woo', trigger)}
            />
          </>
        )}
      </div>
      <LazySpotlightHost kind={spotlight} returnFocusTo={triggerRef} onClose={() => setSpotlight(null)} />
    </section>
  );
}

function ProGoalCard({
  title,
  badge,
  description,
  art,
  inactive,
  tier,
  onPreview,
}: {
  readonly title: string;
  readonly badge: string;
  readonly description: string;
  readonly art: ReactNode;
  readonly inactive: boolean;
  readonly tier: string;
  readonly onPreview: (trigger: HTMLElement | null) => void;
}) {
  const { playing, onMouseEnter } = useReplayOnHover(2100);
  return (
    <article
      className={`wconvert-pro-goal-card wconvert-pro-motion ${playing ? 'is-playing' : ''}`}
      onMouseEnter={onMouseEnter}
    >
      <div className="wconvert-pro-goal-card__art wconvert-pro-art" aria-hidden="true">
        {art}
      </div>
      <div className="wconvert-pro-goal-card__body">
        <div className="wconvert-pro-goal-card__title-row">
          <h4>{title}</h4>
          <Badge variant="secondary">{badge}</Badge>
        </div>
        <p>{description}</p>
        <div className="wconvert-toolbar">
          {inactive ? (
            <Button asChild variant="outline">
              <a href={PLUGINS_URL}>
                {sprintf(/* translators: %s: the paid tier's name, e.g. “Pro”. */ __('Activate %s', 'wconvert'), tier)}
              </a>
            </Button>
          ) : (
            <Button type="button" variant="outline" onClick={(event) => onPreview(event.currentTarget)}>
              {__('Preview', 'wconvert')}
            </Button>
          )}
        </div>
      </div>
    </article>
  );
}
