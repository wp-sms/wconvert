import { useEffect, useId, useRef, useState, type KeyboardEvent } from 'react';
import { __, sprintf } from '@wordpress/i18n';
import { ArrowDown, ArrowUpRight, Check, CircleCheck, Mail, Send, Webhook, Zap } from 'lucide-react';
import { Button } from '../components/ui/button';
import { isFreeInstall, tierName, tierProductName } from '../goals/availability';
import { useDirection } from '../hooks/useDirection';
import { adminSettings, hasWooCommerce } from '../settings';
import { PLUGINS_URL, PORTAL_DOWNLOADS_URL, proUrl } from '../shell/HeaderTools';
import { markSubmenuCurrent } from '../shell/menuHighlight';
import { PageAction } from '../shell/PageActions';
import { EmptyState } from '../shell/EmptyState';
import { Region } from '../shell/Region';
import {
  AbTestingCardArt,
  AnalyticsSpamCardArt,
  HeroShowcaseArt,
  InlineLockCardArt,
  IntegrationsCardArt,
  QuizBranchCardArt,
  TriggersCardArt,
  WooSpotlightArt,
} from './illustrations';
import { PRO_PAGE_ID } from './page';
import { useReplayOnHover } from './useReplayOnHover';
import './showcase.css';

type FormatKey = 'bar' | 'slidein' | 'fullscreen' | 'reopen';

interface FormatSpec {
  readonly key: FormatKey;
  readonly tab: string;
  readonly title: string;
  readonly desc: string;
  readonly bullets: readonly string[];
}

const NewTab = () => <span className="sr-only">{__('(opens in a new tab)', 'wconvert')}</span>;

/**
 * Dedicated in-app WConvert Pro showcase (`#pro`, ADR 0194).
 *
 * Purely local, bundled copy and crisp SVG illustrations — zero remote calls,
 * zero Pro runtime code, and calm-at-rest hover previews. Adapts cleanly when
 * WooCommerce is active or when Pro is installed inactive.
 */
export function ProPage() {
  useEffect(() => markSubmenuCurrent(PRO_PAGE_ID), []);
  const compareRef = useRef<HTMLDivElement>(null);
  const [format, setFormat] = useState<FormatKey>('bar');
  const [reopenOpen, setReopenOpen] = useState(false);
  const [reopenPing, setReopenPing] = useState(false);
  const pingTimer = useRef<number | null>(null);
  const tabBaseId = useId();
  const dir = useDirection();
  const tabRefs = useRef<Partial<Record<FormatKey, HTMLButtonElement | null>>>({});
  const reopenPillRef = useRef<HTMLButtonElement | null>(null);

  useEffect(() => () => {
    if (pingTimer.current !== null) window.clearTimeout(pingTimer.current);
  }, []);

  const heroAnim = useReplayOnHover(3350);
  const wooAnim = useReplayOnHover(2450);

  const tier = tierName('pro');
  const product = tierProductName('pro');
  const woo = hasWooCommerce();
  const inactive = adminSettings()?.proInstalledInactive === true;

  if (!isFreeInstall()) {
    return (
      <Region label={product}>
        <EmptyState
          icon={CircleCheck}
          title={sprintf(/* translators: %s: the paid product's name, e.g. “WConvert Pro”. */ __('%s is active on this site', 'wconvert'), product)}
          action={<Button asChild variant="outline"><a href="#optins">{__('Back to campaigns', 'wconvert')}</a></Button>}
        >
          {sprintf(/* translators: %s: the paid tier's name, e.g. “Pro”. */ __('All 10 %s modules are ready to use.', 'wconvert'), tier)}
        </EmptyState>
      </Region>
    );
  }

  const formats: readonly FormatSpec[] = [
    {
      key: 'bar',
      tab: __('Floating bar', 'wconvert'),
      title: __('Floating bar', 'wconvert'),
      desc: __('Pin an announcement or signup strip to the top or bottom edge.', 'wconvert'),
      bullets: [
        __('Top or bottom placement, RTL-ready', 'wconvert'),
        __('Never breaks sticky site headers', 'wconvert'),
        __('40+ floating bar templates included', 'wconvert'),
      ],
    },
    {
      key: 'slidein',
      tab: __('Slide-in', 'wconvert'),
      title: __('Slide-in', 'wconvert'),
      desc: __('A quiet corner card that engages readers without blocking content.', 'wconvert'),
      bullets: [
        __('Place in any corner (RTL-aware)', 'wconvert'),
        __('Pairs cleanly with scroll triggers', 'wconvert'),
        __('40+ slide-in templates included', 'wconvert'),
      ],
    },
    {
      key: 'fullscreen',
      tab: __('Fullscreen', 'wconvert'),
      title: __('Fullscreen modal', 'wconvert'),
      desc: __('Full-viewport focus for launches, seasonal sales, and major offers.', 'wconvert'),
      bullets: [
        __('Clean Esc & keyboard dismissal', 'wconvert'),
        __('Adapts smoothly down to 360px phones', 'wconvert'),
        __('Zero scrolling welcome-mat gimmicks', 'wconvert'),
      ],
    },
    {
      key: 'reopen',
      tab: __('Reopen button', 'wconvert'),
      title: __('Reopen button', 'wconvert'),
      desc: __('Let visitors reopen a dismissed offer from a corner pill — click to try.', 'wconvert'),
      bullets: [
        __('Never auto-expands without a click', 'wconvert'),
        __('Keeps typed form input on the same page', 'wconvert'),
        __('Hides automatically once they convert', 'wconvert'),
      ],
    },
  ];

  const activeFormat = formats.find((item) => item.key === format) ?? formats[0];

  const selectFormat = (next: FormatKey) => {
    setFormat(next);
    if (next !== 'reopen') setReopenOpen(false);
  };

  const onFormatTabKeyDown = (event: KeyboardEvent<HTMLButtonElement>, index: number) => {
    const forward = dir === 'rtl' ? 'ArrowLeft' : 'ArrowRight';
    const backward = dir === 'rtl' ? 'ArrowRight' : 'ArrowLeft';
    let nextIndex = -1;
    if (event.key === forward) nextIndex = (index + 1) % formats.length;
    else if (event.key === backward) nextIndex = (index - 1 + formats.length) % formats.length;
    else if (event.key === 'Home') nextIndex = 0;
    else if (event.key === 'End') nextIndex = formats.length - 1;
    if (nextIndex < 0) return;
    event.preventDefault();
    const nextKey = formats[nextIndex].key;
    selectFormat(nextKey);
    tabRefs.current[nextKey]?.focus();
  };

  const toggleReopen = (force?: boolean, returnFocus = false) => {
    const next = typeof force === 'boolean' ? force : !reopenOpen;
    setReopenOpen(next);
    if (!next) {
      if (returnFocus) reopenPillRef.current?.focus();
      setReopenPing(true);
      if (pingTimer.current !== null) window.clearTimeout(pingTimer.current);
      pingTimer.current = window.setTimeout(() => setReopenPing(false), 420);
    }
  };

  const primaryCta = (surface: 'pro-page-hero' | 'pro-page-formats' | 'pro-page-footer', label: string, variant: 'brand' | 'outline' = 'brand') =>
    inactive ? (
      <Button asChild variant={variant}>
        <a href={PLUGINS_URL}>
          {sprintf(/* translators: %s: the paid tier's name, e.g. “Pro”. */ __('Activate %s in Plugins', 'wconvert'), tier)}
        </a>
      </Button>
    ) : (
      <Button asChild variant={variant}>
        <a href={proUrl(surface)} target="_blank" rel="noopener noreferrer">
          {label}
          <ArrowUpRight aria-hidden="true" className="size-4 rtl:-scale-x-100" />
          <NewTab />
        </a>
      </Button>
    );

  const getProductLabel = sprintf(/* translators: %s: the paid product's name, e.g. “WConvert Pro”. */ __('Get %s', 'wconvert'), product);

  return (
    <div className="wconvert-pro-page">
      {!inactive && (
        <PageAction>
          <Button asChild variant="outline">
            <a href={PORTAL_DOWNLOADS_URL} target="_blank" rel="noopener noreferrer">
              {__('Already bought? Download', 'wconvert')}
              <ArrowUpRight aria-hidden="true" className="size-4 rtl:-scale-x-100" />
              <NewTab />
            </a>
          </Button>
        </PageAction>
      )}

      {/* 1. Espresso Hero */}
      <section className="wconvert-pro-hero" aria-labelledby="wconvert-pro-hero-heading">
        <div>
          <span className="wconvert-pro-hero__eyebrow">
            {sprintf(/* translators: %s: the paid tier's name, e.g. “Pro”. */ __('One %s · All 10 modules', 'wconvert'), tier)}
          </span>
          <h2 id="wconvert-pro-hero-heading" className="wconvert-pro-hero__title">
            {__('Convert more visits into', 'wconvert')}{' '}
            <em>{__('leads & sales.', 'wconvert')}</em>
          </h2>
          <p className="wconvert-pro-hero__lede">
            {woo
              ? __('Add cart recovery, exit intent, A/B tests, quizzes, and ESP/webhook sync.', 'wconvert')
              : __('Add exit intent, new formats, A/B tests, quizzes, and ESP/webhook sync.', 'wconvert')}
          </p>
          <div className="wconvert-pro-hero__actions">
            {primaryCta('pro-page-hero', getProductLabel)}
            <Button
              type="button"
              variant="outline"
              className="wconvert-pro-hero__secondary"
              onClick={() => {
                const reduced = typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
                compareRef.current?.scrollIntoView({ behavior: reduced ? 'auto' : 'smooth' });
              }}
            >
              {sprintf(/* translators: %s: the paid tier's name, e.g. “Pro”. */ __('Compare Free & %s', 'wconvert'), tier)}
              <ArrowDown aria-hidden="true" className="size-4" />
            </Button>
          </div>
          <ul className="wconvert-pro-hero__trust">
            <li><Check aria-hidden="true" />{__('All features on every plan', 'wconvert')}</li>
            <li><Check aria-hidden="true" />{__('Unlimited views & leads', 'wconvert')}</li>
            <li><Check aria-hidden="true" />{__('1, 5, or unlimited sites', 'wconvert')}</li>
          </ul>
        </div>

        <div
          className={`wconvert-pro-hero__art wconvert-pro-art wconvert-pro-motion ${heroAnim.playing ? 'is-playing' : ''}`}
          onMouseEnter={heroAnim.onMouseEnter}
        >
          <HeroShowcaseArt />
          <span className="wconvert-pro-cue wconvert-pro-cue--dark" aria-hidden="true">
            {__('▶ Hover to preview', 'wconvert')}
          </span>
        </div>
      </section>

      {/* 2. Dynamic WooCommerce Spotlight (only when WooCommerce is active!) */}
      {woo && (
        <section
          className={`wconvert-pro-woo wconvert-pro-motion ${wooAnim.playing ? 'is-playing' : ''}`}
          aria-labelledby="wconvert-pro-woo-heading"
          onMouseEnter={wooAnim.onMouseEnter}
        >
          <div>
            <span className="wconvert-pro-woo__badge">{__('WooCommerce active', 'wconvert')}</span>
            <h2 id="wconvert-pro-woo-heading" className="wconvert-pro-woo__title">
              {__('Recover carts & raise order value', 'wconvert')}
            </h2>
            <p className="wconvert-pro-woo__lede">
              {__('React to live cart items, auto-apply coupons, and track campaign sales.', 'wconvert')}
            </p>
            <div className="wconvert-pro-woo__pills">
              {[
                __('Cart recovery', 'wconvert'),
                __('Basket rules', 'wconvert'),
                __('Auto-apply coupons', 'wconvert'),
                __('Cross-sell cards', 'wconvert'),
                __('Quiz product picks', 'wconvert'),
                __('Sales report', 'wconvert'),
              ].map((pill) => <span key={pill} className="wconvert-pro-woo__pill">{pill}</span>)}
            </div>
          </div>
          <div className="wconvert-pro-art">
            <WooSpotlightArt />
            <span className="wconvert-pro-cue" aria-hidden="true">{__('▶ Hover', 'wconvert')}</span>
          </div>
        </section>
      )}

      {/* 3. Interactive 4-Format Mini-Stage */}
      <section className="wconvert-pro-stage-card" aria-labelledby="wconvert-pro-formats-heading">
        <div className="wconvert-pro-stage-head">
          <div>
            <h2 id="wconvert-pro-formats-heading">
              {sprintf(/* translators: %s: the paid tier's name, e.g. “Pro”. */ __('%s formats', 'wconvert'), tier)}
            </h2>
            <p>{__('Click a format to preview how it appears on a page.', 'wconvert')}</p>
          </div>
          <div className="wconvert-pro-format-tabs" role="tablist" aria-label={sprintf(/* translators: %s: the paid tier's name, e.g. “Pro”. */ __('%s formats', 'wconvert'), tier)}>
            {formats.map((item, index) => (
              <button
                key={item.key}
                ref={(node) => { tabRefs.current[item.key] = node; }}
                type="button"
                role="tab"
                id={`${tabBaseId}-${item.key}`}
                tabIndex={format === item.key ? 0 : -1}
                aria-selected={format === item.key}
                aria-controls={`${tabBaseId}-panel`}
                className="wconvert-pro-format-tab"
                onClick={() => selectFormat(item.key)}
                onKeyDown={(event) => onFormatTabKeyDown(event, index)}
              >
                {item.tab}
              </button>
            ))}
          </div>
        </div>

        <div
          id={`${tabBaseId}-panel`}
          role="tabpanel"
          aria-labelledby={`${tabBaseId}-${activeFormat.key}`}
          className="wconvert-pro-stage-grid"
        >
          <div className="wconvert-pro-browser wconvert-pro-motion">
            <div className="wconvert-pro-browser__chrome" aria-hidden="true">
              <span className="wconvert-pro-browser__dot" />
              <span className="wconvert-pro-browser__dot" />
              <span className="wconvert-pro-browser__dot" />
              <span className="wconvert-pro-browser__url">yoursite.com/spring-collection</span>
            </div>
            <div className="wconvert-pro-browser__page">
              <div className="wconvert-pro-ghost-line wconvert-pro-ghost-line--heading" aria-hidden="true" />
              <div className="wconvert-pro-ghost-line wconvert-pro-ghost-line--w78" aria-hidden="true" />
              <div className="wconvert-pro-ghost-line wconvert-pro-ghost-line--w65" aria-hidden="true" />
              <div className="wconvert-pro-ghost-box" aria-hidden="true" />
              <div className="wconvert-pro-ghost-line wconvert-pro-ghost-line--w82" aria-hidden="true" />

              {format === 'bar' && (
                <div key="bar" className="wconvert-pro-demo-bar">
                  <span>{__('Free shipping over $50 —', 'wconvert')} <strong>{__('ends Sunday', 'wconvert')}</strong></span>
                  <span className="wconvert-pro-demo-bar__cta">{__('Shop now', 'wconvert')}</span>
                </div>
              )}

              {format === 'slidein' && (
                <div key="slidein" className="wconvert-pro-demo-slidein">
                  <h4>{__('Weekly field notes', 'wconvert')}</h4>
                  <p>{__('Short tips every Sunday. Unsubscribe anytime.', 'wconvert')}</p>
                  <div className="wconvert-pro-demo-input-row">
                    <span className="wconvert-pro-demo-input">you@domain.com</span>
                    <span className="wconvert-pro-demo-btn">{__('Join', 'wconvert')}</span>
                  </div>
                </div>
              )}

              {format === 'fullscreen' && (
                <div key="fullscreen" className="wconvert-pro-demo-fullscreen">
                  <span className="wconvert-pro-demo-fullscreen__tag">{__('Seasonal offer', 'wconvert')}</span>
                  <h4>{__('15% off your first order', 'wconvert')}</h4>
                  <p>{__('Enter your email to reveal your code right away.', 'wconvert')}</p>
                  <span className="wconvert-pro-demo-fullscreen__cta">{__('Unlock 15% reward', 'wconvert')}</span>
                </div>
              )}

              {format === 'reopen' && (
                <div key="reopen">
                  <div
                    className="wconvert-pro-demo-reopen-card"
                    data-open={reopenOpen ? 'true' : 'false'}
                    aria-hidden={!reopenOpen}
                    inert={!reopenOpen}
                  >
                    <div className="wconvert-pro-demo-reopen-card__head">
                      <strong>{__('Your welcome code', 'wconvert')}</strong>
                      <button
                        type="button"
                        className="wconvert-pro-demo-reopen-card__close"
                        tabIndex={reopenOpen ? 0 : -1}
                        aria-label={__('Close preview card', 'wconvert')}
                        onClick={() => toggleReopen(false, true)}
                      >
                        ✕
                      </button>
                    </div>
                    <p>{__('Reopened on click. Never auto-expands.', 'wconvert')}</p>
                    <span className="wconvert-pro-demo-code">WELCOME10</span>
                  </div>
                  <button
                    ref={reopenPillRef}
                    type="button"
                    className="wconvert-pro-demo-reopen-pill"
                    aria-expanded={reopenOpen}
                    data-ping={reopenPing ? 'true' : undefined}
                    onClick={() => toggleReopen()}
                  >
                    <span className="wconvert-pro-demo-reopen-dot" aria-hidden="true" />
                    <span>{__('Get 10% off · Click me', 'wconvert')}</span>
                  </button>
                </div>
              )}
            </div>
          </div>

          <div className="wconvert-pro-stage-copy">
            <h3>{activeFormat.title}</h3>
            <p>{activeFormat.desc}</p>
            <ul>
              {activeFormat.bullets.map((bullet) => <li key={bullet}>{bullet}</li>)}
            </ul>
            <div className="wconvert-toolbar">
              {primaryCta(
                'pro-page-formats',
                sprintf(/* translators: %s: the paid tier's name, e.g. “Pro”. */ __('Unlock %s formats', 'wconvert'), tier),
                'outline',
              )}
            </div>
          </div>
        </div>
      </section>

      {/* 4. All 10 Pro Modules (6 illustrated cards) */}
      <div className="wconvert-pro-section-head">
        <h2>{sprintf(/* translators: %s: the paid tier's name, e.g. “Pro”. */ __('All 10 %s modules', 'wconvert'), tier)}</h2>
        <span>{__('Hover any card to watch how it works', 'wconvert')}</span>
      </div>

      <div className="wconvert-pro-grid">
        <ModuleCard
          duration={2250}
          eyebrow={__('Triggers & targeting', 'wconvert')}
          title={__('Exit intent, scroll up & UTM rules', 'wconvert')}
          description={__('Trigger as visitors leave, scroll up, or match UTMs and referrers.', 'wconvert')}
          art={<TriggersCardArt />}
        />
        <ModuleCard
          duration={2200}
          eyebrow={__('Optimization', 'wconvert')}
          title={__('A/B testing', 'wconvert')}
          description={__('Compare campaign variants side by side and pick the winner.', 'wconvert')}
          art={<AbTestingCardArt />}
        />
        <ModuleCard
          duration={2150}
          eyebrow={__('Journeys', 'wconvert')}
          title={__('Branching quizzes', 'wconvert')}
          description={__('Route answers to tailored results, product picks, or follow-up forms.', 'wconvert')}
          art={<QuizBranchCardArt />}
        />
        <ModuleCard
          duration={2550}
          eyebrow={__('Integrations', 'wconvert')}
          title={__('ESPs & signed webhooks', 'wconvert')}
          description={__('Sync leads with field mapping or push to Zapier, Make, and n8n.', 'wconvert')}
          art={<IntegrationsCardArt />}
          footer={
            <div className="wconvert-pro-chip-row">
              <span className="wconvert-pro-chip"><Mail aria-hidden="true" />Mailchimp</span>
              <span className="wconvert-pro-chip"><Send aria-hidden="true" />Brevo</span>
              <span className="wconvert-pro-chip"><Mail aria-hidden="true" />Mailtrap</span>
              <span className="wconvert-pro-chip"><Webhook aria-hidden="true" />{__('Webhooks', 'wconvert')}</span>
              <span className="wconvert-pro-chip"><Zap aria-hidden="true" />Zapier · Make · n8n</span>
            </div>
          }
        />
        <ModuleCard
          duration={2250}
          eyebrow={__('Editorial', 'wconvert')}
          title={__('Auto inline & content lock', 'wconvert')}
          description={__('Auto-insert forms after any paragraph, or unlock content on signup.', 'wconvert')}
          art={<InlineLockCardArt />}
        />
        <ModuleCard
          duration={2150}
          eyebrow={__('Measurement & hygiene', 'wconvert')}
          title={__('Analytics tags & spam filters', 'wconvert')}
          description={__('Send events to your analytics tag and block disposable email domains.', 'wconvert')}
          art={<AnalyticsSpamCardArt />}
        />
      </div>

      {/* 5. Compact Free vs Pro Comparison Table */}
      <div ref={compareRef} className="wconvert-pro-section-head">
        <h2>{sprintf(/* translators: %s: the paid tier's name, e.g. “Pro”. */ __('Free vs %s', 'wconvert'), tier)}</h2>
        <span>{sprintf(/* translators: %s: the paid tier's name, e.g. “Pro”. */ __('Free never expires · %s adds growth tools', 'wconvert'), tier)}</span>
      </div>

      <div className="wconvert-pro-compare">
        <table>
          <thead>
            <tr>
              <th scope="col">{__('Feature', 'wconvert')}</th>
              <th scope="col">{__('Free (Installed)', 'wconvert')}</th>
              <th scope="col" className="wconvert-pro-compare__pro">{product}</th>
            </tr>
          </thead>
          <tbody>
            <tr>
              <th scope="row">{__('Shown, leads & campaigns', 'wconvert')}</th>
              <td><span className="wconvert-pro-tick" aria-hidden="true">✓</span>{__('Unlimited', 'wconvert')}</td>
              <td className="wconvert-pro-compare__pro"><span className="wconvert-pro-tick" aria-hidden="true">✓</span>{__('Unlimited', 'wconvert')}</td>
            </tr>
            <tr>
              <th scope="row">{__('Formats & templates', 'wconvert')}</th>
              <td>{__('Popups & inline (150+ designs)', 'wconvert')}</td>
              <td className="wconvert-pro-compare__pro"><span className="wconvert-pro-tick" aria-hidden="true">✓</span>{__('+ Bars, slide-ins, fullscreen, reopen (270+)', 'wconvert')}</td>
            </tr>
            <tr>
              <th scope="row">{__('Triggers & targeting', 'wconvert')}</th>
              <td>{__('Load, delay, scroll, device, hours, roles', 'wconvert')}</td>
              <td className="wconvert-pro-compare__pro"><span className="wconvert-pro-tick" aria-hidden="true">✓</span>{__('+ Exit intent, scroll up, click, UTMs, referrer', 'wconvert')}</td>
            </tr>
            <tr>
              <th scope="row">{__('Quizzes & A/B tests', 'wconvert')}</th>
              <td>{__('Linear multi-step forms', 'wconvert')}</td>
              <td className="wconvert-pro-compare__pro"><span className="wconvert-pro-tick" aria-hidden="true">✓</span>{__('+ Branching quizzes & A/B testing', 'wconvert')}</td>
            </tr>
            <tr>
              <th scope="row">{__('Inline & content lock', 'wconvert')}</th>
              <td>{__('Manual block & shortcode', 'wconvert')}</td>
              <td className="wconvert-pro-compare__pro"><span className="wconvert-pro-tick" aria-hidden="true">✓</span>{__('+ Auto paragraph insert & content lock', 'wconvert')}</td>
            </tr>
            {woo && (
              <tr>
                <th scope="row">{__('WooCommerce', 'wconvert')}</th>
                <td>{__('Target store pages', 'wconvert')}</td>
                <td className="wconvert-pro-compare__pro"><span className="wconvert-pro-tick" aria-hidden="true">✓</span>{__('+ Cart recovery, cross-sells, auto-coupons, sales', 'wconvert')}</td>
              </tr>
            )}
            <tr>
              <th scope="row">{__('Integrations', 'wconvert')}</th>
              <td>{__('MailPoet, FluentCRM, lead-magnet email', 'wconvert')}</td>
              <td className="wconvert-pro-compare__pro"><span className="wconvert-pro-tick" aria-hidden="true">✓</span>{__('+ Mailchimp, Brevo, Mailtrap, Webhooks', 'wconvert')}</td>
            </tr>
            <tr>
              <th scope="row">{__('Analytics & spam', 'wconvert')}</th>
              <td>{__('Built-in stats, Turnstile, reCAPTCHA, hCaptcha', 'wconvert')}</td>
              <td className="wconvert-pro-compare__pro"><span className="wconvert-pro-tick" aria-hidden="true">✓</span>{__('+ GA4, GTM, Plausible, email/domain filters', 'wconvert')}</td>
            </tr>
          </tbody>
        </table>
      </div>

      {/* 6. Bottom CTA */}
      <section className="wconvert-pro-bottom" aria-labelledby="wconvert-pro-bottom-heading">
        <div>
          <h2 id="wconvert-pro-bottom-heading">
            {sprintf(/* translators: %s: the paid tier's name, e.g. “Pro”. */ __('Ready for all 10 %s modules?', 'wconvert'), tier)}
          </h2>
          <p>{__('Install alongside Free — your campaigns, leads, and stats stay intact.', 'wconvert')}</p>
        </div>
        <div className="wconvert-pro-bottom__actions">
          {primaryCta('pro-page-footer', getProductLabel)}
          {!inactive && (
            <Button asChild variant="outline">
              <a href={PORTAL_DOWNLOADS_URL} target="_blank" rel="noopener noreferrer">
                {__('Download', 'wconvert')}
                <ArrowUpRight aria-hidden="true" className="size-4 rtl:-scale-x-100" />
                <NewTab />
              </a>
            </Button>
          )}
        </div>
      </section>
    </div>
  );
}

function ModuleCard({
  duration,
  eyebrow,
  title,
  description,
  art,
  footer,
}: {
  readonly duration: number;
  readonly eyebrow: string;
  readonly title: string;
  readonly description: string;
  readonly art: React.ReactNode;
  readonly footer?: React.ReactNode;
}) {
  const { playing, onMouseEnter } = useReplayOnHover(duration);
  return (
    <article
      className={`wconvert-pro-card wconvert-pro-motion ${playing ? 'is-playing' : ''}`}
      onMouseEnter={onMouseEnter}
    >
      <div className="wconvert-pro-card__art wconvert-pro-art">
        {art}
        <span className="wconvert-pro-cue" aria-hidden="true">{__('▶ Hover', 'wconvert')}</span>
      </div>
      <div className="wconvert-pro-card__body">
        <span className="wconvert-pro-card__eyebrow">{eyebrow}</span>
        <h3>{title}</h3>
        <p>{description}</p>
        {footer}
      </div>
    </article>
  );
}
