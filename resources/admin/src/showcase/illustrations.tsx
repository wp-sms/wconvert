import { useId } from 'react';
import { __, sprintf } from '@wordpress/i18n';
import { tierName } from '../goals/availability';

export type SpotlightKind = 'triggers' | 'ab' | 'quiz' | 'woo' | 'inline' | 'integrations';

const FONT = 'var(--font-sans)';

/**
 * Hero 5-beat animated SVG preview: floating bar, exit-intent Bezier cursor
 * glide, ripple, slide-in card, A/B Win bars, and ESP/webhook sync pill.
 * Always rendered `dir="ltr"` so SVG coordinate geometry stays exact in RTL.
 */
export function HeroShowcaseArt() {
  const maskId = useId();
  return (
    <svg viewBox="0 0 420 258" fill="none" role="img" aria-label={__('Preview of exit intent, A/B testing, and integrations', 'wconvert')}>
      {/* Browser Frame & Floating Bar */}
      <rect x="10" y="10" width="330" height="218" rx="10" fill="var(--pro-paper)" stroke="var(--frame-line)" strokeWidth="1.5" />
      <path d="M10 20C10 14.477 14.477 10 20 10H330C335.523 10 340 14.477 340 20V36H10V20Z" fill="var(--surface)" />
      <circle cx="26" cy="23" r="3.5" fill="var(--frame-muted)" />
      <circle cx="38" cy="23" r="3.5" fill="var(--frame-muted)" />
      <circle cx="50" cy="23" r="3.5" fill="var(--frame-muted)" />
      <rect x="68" y="17" width="136" height="12" rx="6" fill="var(--card)" stroke="var(--border)" />

      <rect x="10" y="36" width="330" height="26" fill="var(--primary)" />
      <rect x="58" y="45" width="130" height="8" rx="4" fill="var(--frame-muted)" />
      <rect x="198" y="42" width="66" height="14" rx="4" fill="var(--brand)" />
      <text x="231" y="52" textAnchor="middle" fill="var(--primary)" fontSize="8.5" fontWeight="700" fontFamily={FONT}>
        {__('Save 15%', 'wconvert')}
      </text>

      {/* Ghost page content (strictly underneath cursor & trajectory) */}
      <rect x="28" y="78" width="110" height="10" rx="4" fill="var(--border)" />
      <rect x="28" y="96" width="136" height="7" rx="3.5" fill="var(--accent)" />
      <rect x="28" y="110" width="114" height="7" rx="3.5" fill="var(--accent)" />
      <rect x="28" y="132" width="128" height="72" rx="6" fill="var(--surface)" stroke="var(--border)" strokeDasharray="3 3" />

      {/* Exit trajectory (masked so dashes stay crisp!) + target + cursor ON TOP */}
      <defs>
        <mask id={maskId}>
          <path className="wconvert-pro-m-draw" d="M 98 118 C 106 78, 128 36, 156 18" stroke="var(--card)" strokeWidth="6" strokeLinecap="round" />
        </mask>
      </defs>
      <path d="M 98 118 C 106 78, 128 36, 156 18" stroke="var(--action)" strokeWidth="2" strokeDasharray="4 3" strokeLinecap="round" mask={`url(#${maskId})`} />
      <circle className="wconvert-pro-m-ring" cx="156" cy="18" r="10" fill="none" stroke="var(--brand)" strokeWidth="2.4" />
      <circle className="wconvert-pro-m-ring wconvert-pro-m-ring-2" cx="156" cy="18" r="10" fill="none" stroke="var(--action)" strokeWidth="1.6" />
      <circle cx="156" cy="18" r="5" fill="var(--brand)" stroke="var(--primary)" strokeWidth="1.5" />
      <g className="wconvert-pro-cursor-hero wconvert-pro-m-cursor">
        <path d="M 0 0 L 2 15 L 6.5 10.5 L 13 10.5 Z" fill="var(--primary)" stroke="var(--pro-paper)" strokeWidth="1.6" strokeLinejoin="round" paintOrder="stroke" />
      </g>

      {/* Exit-intent card */}
      <g className="wconvert-pro-m-reveal">
        <rect x="170" y="90" width="156" height="122" rx="8" fill="var(--card)" stroke="var(--primary)" strokeWidth="1.8" />
        <rect x="182" y="102" width="60" height="15" rx="7.5" fill="var(--ice)" />
        <text x="212" y="112.5" textAnchor="middle" fill="var(--secondary-foreground)" fontSize="8.5" fontWeight="700" fontFamily={FONT}>
          {__('Exit intent', 'wconvert')}
        </text>
        <rect x="182" y="126" width="112" height="9" rx="4" fill="var(--primary)" />
        <rect x="182" y="141" width="88" height="6" rx="3" fill="var(--frame-line)" />
        <rect x="182" y="157" width="132" height="19" rx="4" fill="var(--background)" stroke="var(--input)" />
        <rect x="182" y="182" width="132" height="20" rx="5" fill="var(--brand)" stroke="var(--primary)" strokeWidth="1.2" />
        <text x="248" y="195" textAnchor="middle" fill="var(--primary)" fontSize="9" fontWeight="700" fontFamily={FONT}>
          {__('Claim offer', 'wconvert')}
        </text>
      </g>

      {/* Floating A/B Win card */}
      <rect x="278" y="22" width="132" height="54" rx="8" fill="var(--card)" stroke="var(--success)" strokeWidth="1.5" />
      <rect x="288" y="32" width="46" height="14" rx="7" fill="var(--success-surface)" />
      <text x="311" y="42" textAnchor="middle" fill="var(--success)" fontSize="8.5" fontWeight="700" fontFamily={FONT}>
        {__('A/B Win', 'wconvert')}
      </text>
      <text x="342" y="43" fill="var(--success)" fontSize="13" fontWeight="700" fontFamily={FONT}>+38%</text>
      <rect className="wconvert-pro-m-bar wconvert-pro-m-hero-bar-1" x="288" y="54" width="44" height="6" rx="3" fill="var(--border)" />
      <rect className="wconvert-pro-m-bar-win wconvert-pro-m-hero-bar-2" x="288" y="63" width="98" height="6" rx="3" fill="var(--success)" />

      {/* Sync confirmation pill */}
      <g className="wconvert-pro-m-reveal wconvert-pro-m-hero-sync">
        <rect x="218" y="216" width="192" height="31" rx="15.5" fill="var(--ice)" stroke="var(--action)" strokeWidth="1.4" />
        <circle cx="236" cy="231.5" r="6" fill="var(--action)" />
        <path d="M233.5 231.5 L235.5 233.5 L239 229.5" stroke="var(--card)" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
        <text x="250" y="235" fill="var(--secondary-foreground)" fontSize="9.4" fontWeight="600" fontFamily={FONT}>
          Mailchimp · Brevo · Webhook
        </text>
      </g>
    </svg>
  );
}

/** WooCommerce Spotlight illustration: Cart rule -> Coupon bump -> Campaign Sales KPI. */
export function WooSpotlightArt() {
  return (
    <svg viewBox="0 0 340 140" fill="none" role="img" aria-label={__('WooCommerce cart recovery and campaign sales preview', 'wconvert')}>
      <rect x="4" y="6" width="332" height="128" rx="8" fill="var(--card)" stroke="var(--border)" strokeWidth="1.4" />
      <rect x="16" y="20" width="136" height="25" rx="12.5" fill="var(--ice)" stroke="var(--action-border)" />
      <text x="84" y="36" textAnchor="middle" fill="var(--secondary-foreground)" fontSize="10" fontWeight="600" fontFamily={FONT}>
        {__('Cart ≥ $60 · 3 items', 'wconvert')}
      </text>
      <path className="wconvert-pro-m-stream" d="M156 32.5 H182" stroke="var(--action)" strokeWidth="1.8" strokeDasharray="4 3" />
      <path d="M178 28.5 L183 32.5 L178 36.5" stroke="var(--action)" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
      <rect x="188" y="18" width="134" height="104" rx="7" fill="var(--pro-paper)" stroke="var(--primary)" strokeWidth="1.4" />
      <rect x="198" y="28" width="34" height="34" rx="5" fill="var(--ice)" stroke="var(--action-border)" />
      <rect x="239" y="30" width="68" height="8" rx="3" fill="var(--primary)" />
      <rect x="239" y="43" width="46" height="6" rx="3" fill="var(--frame-line)" />
      <g className="wconvert-pro-m-bump">
        <rect x="198" y="72" width="114" height="17" rx="4" fill="var(--brand)" stroke="var(--primary)" strokeWidth="1" />
        <text x="255" y="83.5" textAnchor="middle" fill="var(--primary)" fontSize="8.4" fontWeight="700" fontFamily={FONT}>
          {__('Apply SAVE10 code', 'wconvert')}
        </text>
      </g>
      <rect x="198" y="96" width="114" height="16" rx="4" fill="var(--success-surface)" />
      <text className="wconvert-pro-m-before" x="255" y="107" textAnchor="middle" fill="var(--success)" fontSize="8.5" fontWeight="600" fontFamily={FONT}>
        {__('+ Add matching item', 'wconvert')}
      </text>
      <text className="wconvert-pro-m-after" x="255" y="107" textAnchor="middle" fill="var(--success)" fontSize="8.5" fontWeight="700" fontFamily={FONT}>
        {__('✓ Added to basket', 'wconvert')}
      </text>
      <rect x="16" y="58" width="156" height="64" rx="7" fill="var(--background)" stroke="var(--border)" />
      <text x="28" y="76" fill="var(--muted-foreground)" fontSize="9" fontWeight="700" fontFamily={FONT}>
        {__('CAMPAIGN SALES', 'wconvert')}
      </text>
      <text x="28" y="104" fill="var(--foreground)" fontSize="20" fontWeight="700" fontFamily={FONT}>$2,480</text>
      <g className="wconvert-pro-m-badge">
        <rect x="114" y="88" width="46" height="18" rx="9" fill="var(--success-surface)" />
        <text x="137" y="100" textAnchor="middle" fill="var(--success)" fontSize="9" fontWeight="700" fontFamily={FONT}>+22%</text>
      </g>
    </svg>
  );
}

/** Module Card 1: Triggers & targeting (Bezier cursor glide + offer spring-in). */
export function TriggersCardArt() {
  const maskId = useId();
  return (
    <svg viewBox="0 0 260 124" fill="none" aria-hidden="true">
      <rect x="12" y="10" width="236" height="104" rx="8" fill="var(--card)" stroke="var(--border)" strokeWidth="1.3" />
      <path d="M12 18C12 13.58 15.58 10 20 10H240C244.42 10 248 13.58 248 18V30H12V18Z" fill="var(--surface)" />
      <circle cx="24" cy="20" r="2.5" fill="var(--frame-muted)" />
      <circle cx="33" cy="20" r="2.5" fill="var(--frame-muted)" />
      <rect x="26" y="44" width="76" height="6" rx="3" fill="var(--surface)" />
      <rect x="26" y="56" width="88" height="5" rx="2.5" fill="var(--ghost-soft)" />
      <rect x="26" y="68" width="64" height="5" rx="2.5" fill="var(--ghost-soft)" />
      <defs>
        <mask id={maskId}>
          <path className="wconvert-pro-m-draw" d="M 54 84 C 60 54, 78 30, 110 20" stroke="var(--card)" strokeWidth="6" strokeLinecap="round" />
        </mask>
      </defs>
      <path d="M 54 84 C 60 54, 78 30, 110 20" stroke="var(--action)" strokeWidth="2" strokeDasharray="4 3" strokeLinecap="round" mask={`url(#${maskId})`} />
      <circle className="wconvert-pro-m-ring" cx="110" cy="20" r="8" fill="none" stroke="var(--brand)" strokeWidth="2.2" />
      <circle cx="110" cy="20" r="4.5" fill="var(--brand)" stroke="var(--primary)" strokeWidth="1.4" />
      <g className="wconvert-pro-cursor-card wconvert-pro-m-cursor">
        <path d="M 0 0 L 1.8 13 L 5.6 9.2 L 11.2 9.2 Z" fill="var(--primary)" stroke="var(--card)" strokeWidth="1.5" strokeLinejoin="round" paintOrder="stroke" />
      </g>
      <g className="wconvert-pro-m-reveal">
        <rect x="128" y="40" width="108" height="62" rx="6" fill="var(--pro-paper)" stroke="var(--primary)" strokeWidth="1.4" />
        <rect x="138" y="50" width="64" height="7" rx="3" fill="var(--primary)" />
        <rect x="138" y="63" width="84" height="6" rx="3" fill="var(--frame-muted)" />
        <rect x="138" y="77" width="88" height="16" rx="4" fill="var(--brand)" stroke="var(--primary)" />
        <text x="182" y="88" textAnchor="middle" fill="var(--primary)" fontSize="8.5" fontWeight="700" fontFamily={FONT}>
          {__('Wait — 10% off', 'wconvert')}
        </text>
      </g>
    </svg>
  );
}

/** Module Card 2: A/B testing bar sweep + Winner badge. */
export function AbTestingCardArt() {
  return (
    <svg viewBox="0 0 260 124" fill="none" aria-hidden="true">
      <rect x="14" y="18" width="104" height="90" rx="7" fill="var(--card)" stroke="var(--border)" strokeWidth="1.3" />
      <text x="26" y="36" fill="var(--muted-foreground)" fontSize="10" fontWeight="700" fontFamily={FONT}>{__('Variant A', 'wconvert')}</text>
      <rect x="26" y="48" width="76" height="8" rx="4" fill="var(--surface)" />
      <rect className="wconvert-pro-m-bar" x="26" y="66" width="44" height="10" rx="5" fill="var(--frame-muted)" />
      <text x="26" y="96" fill="var(--muted-foreground)" fontSize="15" fontWeight="700" fontFamily={FONT}>4.1%</text>

      <rect x="132" y="14" width="114" height="96" rx="7" fill="var(--card)" stroke="var(--success)" strokeWidth="1.8" />
      <text x="144" y="33" fill="var(--foreground)" fontSize="10" fontWeight="700" fontFamily={FONT}>{__('Variant B', 'wconvert')}</text>
      <g className="wconvert-pro-m-badge">
        <rect x="194" y="22" width="44" height="15" rx="7.5" fill="var(--success-surface)" />
        <text x="216" y="32.5" textAnchor="middle" fill="var(--success)" fontSize="8.5" fontWeight="700" fontFamily={FONT}>{__('Winner', 'wconvert')}</text>
      </g>
      <rect x="144" y="48" width="88" height="8" rx="4" fill="var(--ice)" />
      <rect className="wconvert-pro-m-bar-win" x="144" y="66" width="88" height="10" rx="5" fill="var(--success)" />
      <text x="144" y="98" fill="var(--success)" fontSize="16" fontWeight="700" fontFamily={FONT}>7.8%</text>
    </svg>
  );
}

/** Module Card 3: Branching quiz paths. */
export function QuizBranchCardArt() {
  return (
    <svg viewBox="0 0 260 124" fill="none" aria-hidden="true">
      <rect x="12" y="38" width="82" height="48" rx="7" fill="var(--card)" stroke="var(--primary)" strokeWidth="1.4" />
      <text x="53" y="57" textAnchor="middle" fill="var(--action)" fontSize="9" fontWeight="700" fontFamily={FONT}>{__('QUESTION', 'wconvert')}</text>
      <rect x="24" y="65" width="58" height="7" rx="3" fill="var(--border)" />

      <path className="wconvert-pro-m-draw" d="M 94 54 C 122 54, 122 30, 150 30" stroke="var(--action)" strokeWidth="2.2" strokeLinecap="round" />
      <path className="wconvert-pro-m-draw-2" d="M 94 70 C 122 70, 122 92, 150 92" stroke="var(--warning)" strokeWidth="2.2" strokeLinecap="round" />

      <g className="wconvert-pro-m-badge">
        <rect x="150" y="14" width="96" height="36" rx="7" fill="var(--ice)" stroke="var(--action)" strokeWidth="1.4" />
        <text x="198" y="35" textAnchor="middle" fill="var(--secondary-foreground)" fontSize="9.8" fontWeight="700" fontFamily={FONT}>{__('Result A · Match', 'wconvert')}</text>
      </g>
      <rect x="150" y="72" width="96" height="36" rx="7" fill="var(--warning-surface)" stroke="var(--warning)" strokeWidth="1.3" />
      <text x="198" y="93" textAnchor="middle" fill="var(--warning)" fontSize="9.8" fontWeight="700" fontFamily={FONT}>{__('Result B · Guide', 'wconvert')}</text>
    </svg>
  );
}

/** Module Card 4: ESPs & Webhooks animated data packets. */
export function IntegrationsCardArt() {
  return (
    <svg viewBox="0 0 260 124" fill="none" aria-hidden="true">
      <rect x="14" y="42" width="50" height="40" rx="8" fill="var(--primary)" />
      <text x="39" y="66" textAnchor="middle" fill="var(--brand)" fontSize="14" fontWeight="700" fontFamily={FONT}>W</text>
      <path d="M 64 62 H 92 M 92 62 C 104 62, 104 26, 116 26 M 92 62 H 116 M 92 62 C 104 62, 104 98, 116 98" stroke="var(--action-border)" strokeWidth="2" strokeLinecap="round" />
      <circle className="wconvert-pro-m-packet wconvert-pro-pkt-c1 wconvert-pro-m-pkt-1" r="4" fill="var(--action)" />
      <circle className="wconvert-pro-m-packet wconvert-pro-pkt-c2 wconvert-pro-m-pkt-2" r="4" fill="var(--action)" />
      <circle className="wconvert-pro-m-packet wconvert-pro-pkt-c3 wconvert-pro-m-pkt-3" r="4" fill="var(--primary)" />

      <rect x="116" y="12" width="134" height="26" rx="6" fill="var(--card)" stroke="var(--primary)" strokeWidth="1.2" />
      <text x="176" y="29" textAnchor="middle" fill="var(--foreground)" fontSize="10" fontWeight="600" fontFamily={FONT}>Mailchimp · Brevo</text>
      <circle className="wconvert-pro-m-badge wconvert-pro-m-tick-1" cx="239" cy="25" r="3.8" fill="var(--success)" />

      <rect x="116" y="49" width="134" height="26" rx="6" fill="var(--card)" stroke="var(--primary)" strokeWidth="1.2" />
      <text x="176" y="66" textAnchor="middle" fill="var(--foreground)" fontSize="10" fontWeight="600" fontFamily={FONT}>Mailtrap Contacts</text>
      <circle className="wconvert-pro-m-badge wconvert-pro-m-tick-2" cx="239" cy="62" r="3.8" fill="var(--success)" />

      <rect x="116" y="86" width="134" height="26" rx="6" fill="var(--brand)" stroke="var(--primary)" strokeWidth="1.2" />
      <text x="175" y="102.5" textAnchor="middle" fill="var(--primary)" fontSize="8.8" fontWeight="700" fontFamily={FONT}>Webhooks · Zapier</text>
      <circle className="wconvert-pro-m-badge wconvert-pro-m-tick-3" cx="239" cy="99" r="3.8" fill="var(--success)" />
    </svg>
  );
}

/** Module Card 5: Auto inline placement + crisp vector padlock unlock crossfade. */
export function InlineLockCardArt() {
  return (
    <svg viewBox="0 0 260 124" fill="none" aria-hidden="true">
      <rect x="40" y="8" width="180" height="108" rx="8" fill="var(--card)" stroke="var(--border)" strokeWidth="1.4" />
      <rect x="54" y="18" width="90" height="7" rx="3" fill="var(--border)" />
      <rect x="54" y="30" width="152" height="6" rx="3" fill="var(--surface)" />
      <g className="wconvert-pro-m-badge-early">
        <rect x="52" y="44" width="156" height="32" rx="6" fill="var(--ice)" stroke="var(--action)" strokeWidth="1.3" />
        <text x="130" y="58" textAnchor="middle" fill="var(--secondary-foreground)" fontSize="8.5" fontWeight="700" fontFamily={FONT}>
          {__('Auto-inserted after para 3', 'wconvert')}
        </text>
        <rect x="86" y="64" width="88" height="6" rx="3" fill="var(--action)" />
      </g>
      <g className="wconvert-pro-m-before">
        <rect x="52" y="84" width="156" height="24" rx="5" fill="var(--background)" stroke="var(--frame-muted)" strokeDasharray="3 2" />
        <rect x="70" y="95" width="9" height="7" rx="1.5" stroke="var(--muted-foreground)" strokeWidth="1.3" />
        <path d="M72 95 V92.5 A2.5 2.5 0 0 1 77 92.5 V95" stroke="var(--muted-foreground)" strokeWidth="1.3" strokeLinecap="round" />
        <text x="138" y="99.5" textAnchor="middle" fill="var(--muted-foreground)" fontSize="9" fontWeight="600" fontFamily={FONT}>
          {__('Locked bonus section', 'wconvert')}
        </text>
      </g>
      <g className="wconvert-pro-m-after">
        <rect x="52" y="84" width="156" height="24" rx="5" fill="var(--success-surface)" stroke="var(--success)" />
        <text x="130" y="99.5" textAnchor="middle" fill="var(--success)" fontSize="9" fontWeight="700" fontFamily={FONT}>
          {__('✓ Unlocked after signup', 'wconvert')}
        </text>
      </g>
    </svg>
  );
}

/** Module Card 6: Analytics tags & spam filters. */
export function AnalyticsSpamCardArt() {
  return (
    <svg viewBox="0 0 260 124" fill="none" aria-hidden="true">
      <rect x="12" y="14" width="114" height="96" rx="7" fill="var(--card)" stroke="var(--border)" strokeWidth="1.3" />
      <text x="24" y="32" fill="var(--action)" fontSize="9" fontWeight="700" fontFamily={FONT}>{__('ANALYTICS', 'wconvert')}</text>
      <rect x="24" y="42" width="90" height="16" rx="4" fill="var(--ice)" />
      <text x="69" y="53" textAnchor="middle" fill="var(--secondary-foreground)" fontSize="9" fontWeight="600" fontFamily={FONT}>GA4 &amp; GTM</text>
      <rect x="24" y="64" width="90" height="16" rx="4" fill="var(--ice)" />
      <text x="69" y="75" textAnchor="middle" fill="var(--secondary-foreground)" fontSize="9" fontWeight="600" fontFamily={FONT}>Plausible</text>
      <g className="wconvert-pro-m-badge-mid">
        <rect x="24" y="86" width="90" height="14" rx="4" fill="var(--success-surface)" />
        <text x="69" y="96" textAnchor="middle" fill="var(--success)" fontSize="8" fontWeight="700" fontFamily={FONT}>
          {__('✓ Events sent', 'wconvert')}
        </text>
      </g>

      <rect x="134" y="14" width="114" height="96" rx="7" fill="var(--card)" stroke="var(--border)" strokeWidth="1.3" />
      <text x="146" y="32" fill="var(--foreground)" fontSize="9" fontWeight="700" fontFamily={FONT}>{__('SPAM FILTERS', 'wconvert')}</text>
      <g className="wconvert-pro-m-spam">
        <rect x="144" y="44" width="94" height="20" rx="4" fill="var(--destructive-surface)" />
        <text x="191" y="57" textAnchor="middle" fill="var(--destructive)" fontSize="8.5" fontWeight="600" fontFamily={FONT}>✕ @disposable.io</text>
      </g>
      <line className="wconvert-pro-m-strike" x1="152" y1="54" x2="230" y2="54" stroke="var(--destructive)" strokeWidth="1.4" strokeLinecap="round" />
      <g className="wconvert-pro-m-badge">
        <rect x="144" y="72" width="94" height="20" rx="4" fill="var(--success-surface)" />
        <text x="191" y="85" textAnchor="middle" fill="var(--success)" fontSize="8.5" fontWeight="700" fontFamily={FONT}>✓ @realbuyer.com</text>
      </g>
    </svg>
  );
}

/** Step 1 Pro Goal card arts. */
export function GoalQuizArt() {
  return (
    <svg viewBox="0 0 220 86" fill="none" aria-hidden="true">
      <rect x="8" y="23" width="66" height="40" rx="6" fill="var(--card)" stroke="var(--primary)" strokeWidth="1.3" />
      <text x="41" y="46" textAnchor="middle" fill="var(--action)" fontSize="9" fontWeight="700" fontFamily={FONT}>{__('Quiz Q1', 'wconvert')}</text>
      <path className="wconvert-pro-m-draw" d="M 74 35 C 96 35, 98 19, 120 19" stroke="var(--action)" strokeWidth="1.8" strokeLinecap="round" />
      <path className="wconvert-pro-m-draw-2" d="M 74 51 C 96 51, 98 67, 120 67" stroke="var(--warning)" strokeWidth="1.8" strokeLinecap="round" />
      <rect x="120" y="7" width="90" height="26" rx="5" fill="var(--card)" stroke="var(--action)" />
      <text x="165" y="23" textAnchor="middle" fill="var(--secondary-foreground)" fontSize="9" fontWeight="700" fontFamily={FONT}>{__('Match A', 'wconvert')}</text>
      <g className="wconvert-pro-m-badge">
        <rect x="120" y="53" width="90" height="26" rx="5" fill="var(--brand)" stroke="var(--primary)" />
        <text x="165" y="69" textAnchor="middle" fill="var(--primary)" fontSize="9" fontWeight="700" fontFamily={FONT}>{__('Match B', 'wconvert')}</text>
      </g>
    </svg>
  );
}

export function GoalCartRecoveryArt() {
  return (
    <svg viewBox="0 0 220 86" fill="none" aria-hidden="true">
      <rect x="14" y="13" width="192" height="60" rx="7" fill="var(--card)" stroke="var(--primary)" strokeWidth="1.3" />
      <rect x="26" y="24" width="76" height="16" rx="8" fill="var(--warning-surface)" />
      <text x="64" y="35" textAnchor="middle" fill="var(--warning)" fontSize="8.5" fontWeight="700" fontFamily={FONT}>{__('3 items in cart', 'wconvert')}</text>
      <g className="wconvert-pro-m-bump">
        <rect x="26" y="47" width="102" height="15" rx="4" fill="var(--brand)" stroke="var(--primary)" />
        <text x="77" y="57.5" textAnchor="middle" fill="var(--primary)" fontSize="8.5" fontWeight="700" fontFamily={FONT}>{__('Apply SAVE10', 'wconvert')}</text>
      </g>
      <g className="wconvert-pro-m-badge-mid">
        <circle cx="174" cy="43" r="18" fill="var(--success-surface)" stroke="var(--success)" />
        <text x="174" y="47" textAnchor="middle" fill="var(--success)" fontSize="11" fontWeight="700" fontFamily={FONT}>$84</text>
      </g>
    </svg>
  );
}

export function GoalBasketValueArt() {
  return (
    <svg viewBox="0 0 220 86" fill="none" aria-hidden="true">
      <rect x="14" y="11" width="88" height="64" rx="6" fill="var(--card)" stroke="var(--border)" />
      <rect x="24" y="19" width="68" height="24" rx="4" fill="var(--surface)" />
      <rect x="24" y="49" width="68" height="16" rx="4" fill="var(--action)" />
      <text x="58" y="60" textAnchor="middle" fill="var(--card)" fontSize="8.5" fontWeight="600" fontFamily={FONT}>{__('+ Add to cart', 'wconvert')}</text>
      <rect x="116" y="11" width="88" height="64" rx="6" fill="var(--card)" stroke="var(--action)" strokeWidth="1.4" />
      <rect x="126" y="19" width="68" height="24" rx="4" fill="var(--ice)" />
      <g className="wconvert-pro-m-bump">
        <rect x="126" y="49" width="68" height="16" rx="4" fill="var(--brand)" stroke="var(--primary)" />
        <text x="160" y="60" textAnchor="middle" fill="var(--primary)" fontSize="8.5" fontWeight="700" fontFamily={FONT}>{__('+ Add extra', 'wconvert')}</text>
      </g>
    </svg>
  );
}

/** Larger modal illustrations for the 6 interactive Feature Spotlights. */
export function ModalSpotlightArt({ kind }: { kind: SpotlightKind }) {
  const maskId = useId();
  if (kind === 'triggers') {
    return (
      <svg viewBox="0 0 360 138" fill="none" aria-hidden="true">
        <rect x="10" y="9" width="340" height="120" rx="8" fill="var(--card)" stroke="var(--border)" strokeWidth="1.4" />
        <path d="M10 17C10 12.58 13.58 9 18 9H342C346.42 9 350 12.58 350 17V31H10V17Z" fill="var(--surface)" />
        <circle cx="24" cy="20" r="3" fill="var(--frame-muted)" />
        <circle cx="34" cy="20" r="3" fill="var(--frame-muted)" />
        <rect x="28" y="48" width="96" height="7" rx="3.5" fill="var(--surface)" />
        <rect x="28" y="62" width="112" height="6" rx="3" fill="var(--ghost-soft)" />
        <rect x="28" y="75" width="84" height="6" rx="3" fill="var(--ghost-soft)" />
        <defs>
          <mask id={maskId}>
            <path className="wconvert-pro-m-draw" d="M 64 96 C 72 56, 98 28, 144 20" stroke="var(--card)" strokeWidth="6" strokeLinecap="round" />
          </mask>
        </defs>
        <path d="M 64 96 C 72 56, 98 28, 144 20" stroke="var(--action)" strokeWidth="2.2" strokeDasharray="4 3" strokeLinecap="round" mask={`url(#${maskId})`} />
        <circle className="wconvert-pro-m-ring" cx="144" cy="20" r="10" fill="none" stroke="var(--brand)" strokeWidth="2.4" />
        <circle cx="144" cy="20" r="5.5" fill="var(--brand)" stroke="var(--primary)" strokeWidth="1.5" />
        <g className="wconvert-pro-cursor-modal wconvert-pro-m-cursor">
          <path d="M 0 0 L 2 15 L 6.5 10.5 L 13 10.5 Z" fill="var(--primary)" stroke="var(--card)" strokeWidth="1.6" strokeLinejoin="round" paintOrder="stroke" />
        </g>
        <g className="wconvert-pro-m-reveal">
          <rect x="172" y="40" width="160" height="76" rx="7" fill="var(--pro-paper)" stroke="var(--primary)" strokeWidth="1.6" />
          <rect x="184" y="51" width="60" height="15" rx="7.5" fill="var(--ice)" />
          <text x="214" y="61.5" textAnchor="middle" fill="var(--secondary-foreground)" fontSize="8.5" fontWeight="700" fontFamily={FONT}>
            {__('Exit intent', 'wconvert')}
          </text>
          <rect x="184" y="73" width="134" height="8" rx="4" fill="var(--primary)" />
          <rect x="184" y="88" width="134" height="18" rx="4" fill="var(--brand)" stroke="var(--primary)" />
          <text x="251" y="100" textAnchor="middle" fill="var(--primary)" fontSize="9" fontWeight="700" fontFamily={FONT}>
            {__('Before you go — 10% off', 'wconvert')}
          </text>
        </g>
      </svg>
    );
  }
  if (kind === 'ab') {
    return (
      <svg viewBox="0 0 360 138" fill="none" aria-hidden="true">
        <rect x="14" y="15" width="154" height="108" rx="8" fill="var(--card)" stroke="var(--border)" strokeWidth="1.4" />
        <text x="28" y="37" fill="var(--muted-foreground)" fontSize="11" fontWeight="700" fontFamily={FONT}>{__('Variant A', 'wconvert')}</text>
        <rect x="28" y="51" width="118" height="9" rx="4" fill="var(--surface)" />
        <rect className="wconvert-pro-m-bar" x="28" y="67" width="66" height="10" rx="5" fill="var(--frame-muted)" />
        <text x="28" y="107" fill="var(--muted-foreground)" fontSize="22" fontWeight="700" fontFamily={FONT}>4.1%</text>
        <rect x="186" y="11" width="160" height="116" rx="8" fill="var(--card)" stroke="var(--success)" strokeWidth="2" />
        <text x="200" y="35" fill="var(--foreground)" fontSize="11" fontWeight="700" fontFamily={FONT}>{__('Variant B', 'wconvert')}</text>
        <g className="wconvert-pro-m-badge">
          <rect x="282" y="22" width="52" height="18" rx="9" fill="var(--success-surface)" />
          <text x="308" y="34" textAnchor="middle" fill="var(--success)" fontSize="9.5" fontWeight="700" fontFamily={FONT}>{__('Winner', 'wconvert')}</text>
        </g>
        <rect x="200" y="51" width="130" height="9" rx="4" fill="var(--ice)" />
        <rect className="wconvert-pro-m-bar-win" x="200" y="67" width="130" height="10" rx="5" fill="var(--success)" />
        <text x="200" y="109" fill="var(--success)" fontSize="24" fontWeight="700" fontFamily={FONT}>7.8%</text>
      </svg>
    );
  }
  if (kind === 'quiz') {
    return (
      <svg viewBox="0 0 360 138" fill="none" aria-hidden="true">
        <rect x="14" y="41" width="104" height="56" rx="8" fill="var(--card)" stroke="var(--primary)" strokeWidth="1.5" />
        <text x="66" y="63" textAnchor="middle" fill="var(--action)" fontSize="10" fontWeight="700" fontFamily={FONT}>{__('QUESTION 1', 'wconvert')}</text>
        <text x="66" y="79" textAnchor="middle" fill="var(--muted-foreground)" fontSize="9.5" fontFamily={FONT}>{__('What’s your goal?', 'wconvert')}</text>
        <path className="wconvert-pro-m-draw" d="M 118 57 C 154 57, 158 31, 198 31" stroke="var(--action)" strokeWidth="2.2" strokeLinecap="round" />
        <path className="wconvert-pro-m-draw-2" d="M 118 81 C 154 81, 158 105, 198 105" stroke="var(--warning)" strokeWidth="2.2" strokeLinecap="round" />
        <g className="wconvert-pro-m-badge">
          <rect x="198" y="11" width="146" height="42" rx="8" fill="var(--ice)" stroke="var(--action)" strokeWidth="1.4" />
          <text x="271" y="36" textAnchor="middle" fill="var(--secondary-foreground)" fontSize="11" fontWeight="700" fontFamily={FONT}>{__('Result A · Starter Kit', 'wconvert')}</text>
        </g>
        <rect x="198" y="83" width="146" height="42" rx="8" fill="var(--warning-surface)" stroke="var(--warning)" strokeWidth="1.4" />
        <text x="271" y="108" textAnchor="middle" fill="var(--warning)" fontSize="11" fontWeight="700" fontFamily={FONT}>
          {sprintf(/* translators: %s: the paid tier's name, e.g. “Pro”. */ __('Result B · %s Bundle', 'wconvert'), tierName('pro'))}
        </text>
      </svg>
    );
  }
  if (kind === 'woo') {
    return (
      <svg viewBox="0 0 388 144" fill="none" aria-hidden="true">
        <rect x="8" y="8" width="372" height="128" rx="9" fill="var(--card)" stroke="var(--border)" strokeWidth="1.4" />
        <rect x="22" y="22" width="156" height="28" rx="14" fill="var(--ice)" stroke="var(--action-border)" />
        <text x="100" y="40" textAnchor="middle" fill="var(--secondary-foreground)" fontSize="10.8" fontWeight="700" fontFamily={FONT}>
          {__('Cart ≥ $60 · Exiting', 'wconvert')}
        </text>
        <path className="wconvert-pro-m-stream" d="M 182 36 H 206" stroke="var(--action)" strokeWidth="1.8" strokeDasharray="4 3" />
        <path d="M 202 32 L 207 36 L 202 40" stroke="var(--action)" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
        <rect x="22" y="62" width="166" height="58" rx="8" fill="var(--background)" stroke="var(--border)" />
        <text x="34" y="80" fill="var(--muted-foreground)" fontSize="9" fontWeight="700" fontFamily={FONT}>
          {__('CAMPAIGN SALES', 'wconvert')}
        </text>
        <text x="34" y="106" fill="var(--success)" fontSize="19" fontWeight="700" fontFamily={FONT}>$2,480</text>
        <g className="wconvert-pro-m-badge">
          <rect x="114" y="90" width="62" height="19" rx="9.5" fill="var(--success-surface)" />
          <text x="145" y="102.5" textAnchor="middle" fill="var(--success)" fontSize="9.5" fontWeight="700" fontFamily={FONT}>
            {__('28 orders', 'wconvert')}
          </text>
        </g>
        <rect x="212" y="20" width="154" height="100" rx="8" fill="var(--pro-paper)" stroke="var(--primary)" strokeWidth="1.5" />
        <text x="289" y="43" textAnchor="middle" fill="var(--foreground)" fontSize="11.5" fontWeight="700" fontFamily={FONT}>
          {__('Finish your order', 'wconvert')}
        </text>
        <g className="wconvert-pro-m-bump">
          <rect x="226" y="55" width="126" height="23" rx="5" fill="var(--brand)" stroke="var(--primary)" strokeWidth="1.2" />
          <text x="289" y="70" textAnchor="middle" fill="var(--primary)" fontSize="9.5" fontWeight="700" fontFamily={FONT}>
            {__('Apply SAVE10 code', 'wconvert')}
          </text>
        </g>
        <rect x="226" y="86" width="126" height="21" rx="5" fill="var(--success-surface)" />
        <text className="wconvert-pro-m-before" x="289" y="100" textAnchor="middle" fill="var(--success)" fontSize="9.2" fontWeight="600" fontFamily={FONT}>
          {__('+ Add matching extra', 'wconvert')}
        </text>
        <text className="wconvert-pro-m-after" x="289" y="100" textAnchor="middle" fill="var(--success)" fontSize="9.2" fontWeight="700" fontFamily={FONT}>
          {__('✓ Added to basket', 'wconvert')}
        </text>
      </svg>
    );
  }
  if (kind === 'inline') {
    return (
      <svg viewBox="0 0 360 138" fill="none" aria-hidden="true">
        <rect x="56" y="7" width="248" height="124" rx="8" fill="var(--card)" stroke="var(--border)" strokeWidth="1.4" />
        <rect x="76" y="19" width="124" height="9" rx="4" fill="var(--border)" />
        <rect x="76" y="34" width="208" height="6" rx="3" fill="var(--surface)" />
        <g className="wconvert-pro-m-badge-early">
          <rect x="74" y="49" width="212" height="36" rx="6" fill="var(--ice)" stroke="var(--action)" strokeWidth="1.4" />
          <text x="180" y="65" textAnchor="middle" fill="var(--secondary-foreground)" fontSize="10" fontWeight="700" fontFamily={FONT}>
            {__('Auto-inserted after paragraph 3', 'wconvert')}
          </text>
          <rect x="118" y="72" width="124" height="6" rx="3" fill="var(--action)" />
        </g>
        <g className="wconvert-pro-m-before">
          <rect x="74" y="93" width="212" height="28" rx="6" fill="var(--background)" stroke="var(--input)" strokeDasharray="3 2" />
          <rect x="108" y="105" width="9" height="7" rx="1.5" stroke="var(--muted-foreground)" strokeWidth="1.3" />
          <path d="M110 105 V102.5 A2.5 2.5 0 0 1 115 102.5 V105" stroke="var(--muted-foreground)" strokeWidth="1.3" strokeLinecap="round" />
          <text x="188" y="110.5" textAnchor="middle" fill="var(--foreground)" fontSize="10" fontWeight="600" fontFamily={FONT}>
            {__('Locked bonus section', 'wconvert')}
          </text>
        </g>
        <g className="wconvert-pro-m-after">
          <rect x="74" y="93" width="212" height="28" rx="6" fill="var(--success-surface)" stroke="var(--success)" />
          <text x="180" y="110.5" textAnchor="middle" fill="var(--success)" fontSize="10" fontWeight="700" fontFamily={FONT}>
            {__('✓ Unlocked after signup', 'wconvert')}
          </text>
        </g>
      </svg>
    );
  }
  return (
    <svg viewBox="0 0 360 138" fill="none" aria-hidden="true">
      <rect x="20" y="44" width="66" height="50" rx="10" fill="var(--primary)" />
      <text x="53" y="75" textAnchor="middle" fill="var(--brand)" fontSize="18" fontWeight="700" fontFamily={FONT}>W</text>
      <path d="M 86 69 H 130 M 130 69 C 150 69, 152 27, 176 27 M 130 69 H 176 M 130 69 C 150 69, 152 111, 176 111" stroke="var(--action-border)" strokeWidth="2.2" strokeLinecap="round" />
      <circle className="wconvert-pro-m-packet wconvert-pro-pkt-m1 wconvert-pro-m-pkt-1" r="4.5" fill="var(--action)" />
      <circle className="wconvert-pro-m-packet wconvert-pro-pkt-m2 wconvert-pro-m-pkt-2" r="4.5" fill="var(--action)" />
      <circle className="wconvert-pro-m-packet wconvert-pro-pkt-m3 wconvert-pro-m-pkt-3" r="4.5" fill="var(--primary)" />

      <rect x="176" y="11" width="164" height="30" rx="7" fill="var(--card)" stroke="var(--primary)" strokeWidth="1.3" />
      <text x="252" y="30" textAnchor="middle" fill="var(--foreground)" fontSize="11.2" fontWeight="600" fontFamily={FONT}>Mailchimp · Brevo</text>
      <circle className="wconvert-pro-m-badge wconvert-pro-m-tick-1" cx="326" cy="26" r="4.5" fill="var(--success)" />

      <rect x="176" y="54" width="164" height="30" rx="7" fill="var(--card)" stroke="var(--primary)" strokeWidth="1.3" />
      <text x="252" y="73" textAnchor="middle" fill="var(--foreground)" fontSize="11.2" fontWeight="600" fontFamily={FONT}>Mailtrap Contacts</text>
      <circle className="wconvert-pro-m-badge wconvert-pro-m-tick-2" cx="326" cy="69" r="4.5" fill="var(--success)" />

      <rect x="176" y="97" width="164" height="30" rx="7" fill="var(--brand)" stroke="var(--primary)" strokeWidth="1.3" />
      <text x="249" y="116" textAnchor="middle" fill="var(--primary)" fontSize="10.2" fontWeight="700" fontFamily={FONT}>Webhooks · Zapier · Make</text>
      <circle className="wconvert-pro-m-badge wconvert-pro-m-tick-3" cx="328" cy="112" r="4.2" fill="var(--success)" />
    </svg>
  );
}
