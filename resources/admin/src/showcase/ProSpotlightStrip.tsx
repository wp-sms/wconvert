import { lazy, Suspense, useId, useRef, useState, type ReactNode, type RefObject } from 'react';
import { __, sprintf } from '@wordpress/i18n';
import { Button } from '../components/ui/button';
import { tierName } from '../goals/availability';
import { adminSettings } from '../settings';
import { PLUGINS_URL } from '../shell/HeaderTools';
import { proHintsShown } from '../shell/ProHint';
import type { SpotlightKind } from './illustrations';
import { PRO_PAGE_ID } from './page';
import { useReplayOnHover } from './useReplayOnHover';
import './showcase.css';

const LazySpotlightModal = lazy(() =>
  import('./ProSpotlightModal').then((module) => ({ default: module.ProSpotlightModal })),
);

export type MiniArtKind = 'triggers' | 'targeting' | 'inline' | 'spam' | 'woo-sales' | 'ab';

/**
 * Shared lazy spotlight modal launcher: keeps `ProSpotlightModal` and its
 * large illustrations completely out of `main.js` until a merchant clicks
 * Preview, then keeps the Dialog root mounted after first open so Radix's
 * `onCloseAutoFocus` can reliably restore focus to the launching control.
 */
export function LazySpotlightHost({
  kind,
  onClose,
  returnFocusTo,
}: {
  kind: SpotlightKind | null;
  onClose: () => void;
  returnFocusTo?: RefObject<HTMLElement | null>;
}) {
  const [everOpened, setEverOpened] = useState(false);
  if (kind !== null && !everOpened) setEverOpened(true);
  if (!everOpened) return null;
  return (
    <Suspense fallback={null}>
      <LazySpotlightModal kind={kind} onClose={onClose} returnFocusTo={returnFocusTo} />
    </Suspense>
  );
}

/**
 * Contextual Ice-Blue Pro discovery strip (ADR 0194).
 *
 * Strictly gated on `proHintsShown()` (Free install + `install_plugins` +
 * `wconvert_show_pro_hints` filter on). Calm at rest; plays its tiny mini-art
 * on hover; opens the lazy Feature Spotlight modal on click (or links straight
 * to `#pro` when `spotlight` is omitted, or `plugins.php` when Pro is already
 * installed inactive).
 */
export function ProSpotlightStrip({
  art,
  title,
  description,
  chips,
  spotlight,
  actionLabel,
  className,
}: {
  readonly art?: MiniArtKind;
  readonly title: string;
  readonly description: string;
  readonly chips?: readonly (string | { readonly label: string; readonly icon?: ReactNode })[];
  readonly spotlight?: SpotlightKind;
  readonly actionLabel?: string;
  readonly className?: string;
}) {
  const [open, setOpen] = useState(false);
  const previewTrigger = useRef<HTMLButtonElement | null>(null);
  const { playing, onMouseEnter } = useReplayOnHover(2150);

  if (!proHintsShown()) return null;

  const inactive = adminSettings()?.proInstalledInactive === true;
  const tier = tierName('pro');

  return (
    <>
      <div
        className={`wconvert-pro-strip wconvert-pro-motion ${playing ? 'is-playing' : ''} ${className ?? ''}`}
        onMouseEnter={art ? onMouseEnter : undefined}
      >
        {art && (
          <div className="wconvert-pro-strip__art" aria-hidden="true">
            <MiniStripArt kind={art} />
          </div>
        )}
        <div className="wconvert-pro-strip__copy">
          <div className="wconvert-pro-strip__title">{title}</div>
          <p className="wconvert-pro-strip__desc">{description}</p>
          {chips && chips.length > 0 && (
            <div className="wconvert-pro-strip__chips">
              {chips.map((chip) => {
                const label = typeof chip === 'string' ? chip : chip.label;
                const icon = typeof chip === 'string' ? null : chip.icon;
                return (
                  <span key={label} className="wconvert-pro-strip__chip">
                    {icon}
                    {label}
                  </span>
                );
              })}
            </div>
          )}
        </div>
        <div className="wconvert-toolbar">
          {inactive ? (
            <Button asChild variant="outline">
              <a href={PLUGINS_URL}>
                {sprintf(/* translators: %s: the paid tier's name, e.g. “Pro”. */ __('Activate %s', 'wconvert'), tier)}
              </a>
            </Button>
          ) : spotlight ? (
            <Button ref={previewTrigger} type="button" variant="outline" onClick={() => setOpen(true)}>
              {actionLabel ?? __('Preview', 'wconvert')}
            </Button>
          ) : (
            <Button asChild variant="outline">
              <a href={`#${PRO_PAGE_ID}`}>
                {actionLabel ?? sprintf(/* translators: %s: the paid tier's name, e.g. “Pro”. */ __('Explore %s', 'wconvert'), tier)}
              </a>
            </Button>
          )}
        </div>
      </div>
      {spotlight && <LazySpotlightHost kind={open ? spotlight : null} returnFocusTo={previewTrigger} onClose={() => setOpen(false)} />}
    </>
  );
}

/** Lightweight 68×46 contextual strip illustrations (kept tiny so eager surfaces stay featherweight). */
function MiniStripArt({ kind }: { kind: MiniArtKind }) {
  const maskId = useId();
  const font = 'var(--font-sans)';
  if (kind === 'triggers') {
    return (
      <svg viewBox="0 0 68 46" fill="none">
        <rect x="4" y="4" width="60" height="38" rx="4" fill="var(--pro-paper)" stroke="var(--border)" />
        <defs>
          <mask id={maskId}>
            <path className="wconvert-pro-m-draw" d="M 16 34 C 20 21, 29 12, 41 8" stroke="var(--card)" strokeWidth="6" strokeLinecap="round" />
          </mask>
        </defs>
        <path d="M 16 34 C 20 21, 29 12, 41 8" stroke="var(--action)" strokeWidth="1.8" strokeDasharray="3 2" strokeLinecap="round" mask={`url(#${maskId})`} />
        <circle className="wconvert-pro-m-ring" cx="41" cy="8" r="5" fill="none" stroke="var(--brand)" strokeWidth="1.8" />
        <circle cx="41" cy="8" r="3" fill="var(--brand)" stroke="var(--primary)" strokeWidth="1.1" />
        <g className="wconvert-pro-cursor-strip wconvert-pro-m-cursor">
          <path d="M 0 0 L 1 7 L 3.4 4.8 L 6.5 4.8 Z" fill="var(--primary)" stroke="var(--pro-paper)" strokeWidth="1" paintOrder="stroke" />
        </g>
        <g className="wconvert-pro-m-reveal">
          <rect x="35" y="18" width="25" height="19" rx="3" fill="var(--card)" stroke="var(--primary)" strokeWidth="1.2" />
          <rect x="39" y="28" width="17" height="5" rx="2" fill="var(--brand)" />
        </g>
      </svg>
    );
  }
  if (kind === 'targeting') {
    return (
      <svg viewBox="0 0 68 46" fill="none">
        <rect x="6" y="7" width="56" height="13" rx="6.5" fill="var(--card)" stroke="var(--action)" />
        <text x="34" y="16" textAnchor="middle" fill="var(--secondary-foreground)" fontSize="7.2" fontWeight="700" fontFamily={font}>utm_source</text>
        <g className="wconvert-pro-m-badge-early">
          <rect x="6" y="25" width="56" height="13" rx="6.5" fill="var(--brand)" stroke="var(--primary)" />
          <text x="34" y="34" textAnchor="middle" fill="var(--primary)" fontSize="7.2" fontWeight="700" fontFamily={font}>
            {__('Referrer', 'wconvert')}
          </text>
        </g>
      </svg>
    );
  }
  if (kind === 'inline') {
    return (
      <svg viewBox="0 0 68 46" fill="none">
        <rect x="10" y="4" width="48" height="38" rx="4" fill="var(--card)" stroke="var(--border)" />
        <rect x="16" y="9" width="36" height="4" rx="2" fill="var(--border)" />
        <g className="wconvert-pro-m-badge-early">
          <rect x="16" y="17" width="36" height="11" rx="3" fill="var(--ice)" stroke="var(--action)" />
        </g>
        <rect x="16" y="32" width="36" height="6" rx="2" fill="var(--surface)" stroke="var(--frame-muted)" strokeDasharray="2 2" />
      </svg>
    );
  }
  if (kind === 'spam') {
    return (
      <svg viewBox="0 0 68 46" fill="none">
        <g className="wconvert-pro-m-spam">
          <rect x="6" y="7" width="56" height="14" rx="4" fill="var(--destructive-surface)" />
          <text x="34" y="16.5" textAnchor="middle" fill="var(--destructive)" fontSize="7.2" fontWeight="700" fontFamily={font}>✕ @spam.xyz</text>
        </g>
        <rect x="6" y="25" width="56" height="14" rx="4" fill="var(--success-surface)" />
        <text x="34" y="34.5" textAnchor="middle" fill="var(--success)" fontSize="7.2" fontWeight="700" fontFamily={font}>
          {__('✓ allowlist', 'wconvert')}
        </text>
      </svg>
    );
  }
  if (kind === 'woo-sales') {
    return (
      <svg viewBox="0 0 68 46" fill="none">
        <rect x="4" y="4" width="60" height="38" rx="5" fill="var(--card)" stroke="var(--border)" />
        <text x="34" y="21" textAnchor="middle" fill="var(--success)" fontSize="11" fontWeight="700" fontFamily={font}>$2,480</text>
        <rect className="wconvert-pro-m-bar-win" x="14" y="28" width="40" height="7" rx="3.5" fill="var(--success)" />
      </svg>
    );
  }
  return (
    <svg viewBox="0 0 68 46" fill="none">
      <rect x="6" y="10" width="24" height="28" rx="4" fill="var(--surface)" />
      <g className="wconvert-pro-m-badge-early">
        <rect x="36" y="6" width="26" height="32" rx="4" fill="var(--success-surface)" stroke="var(--success)" />
        <text x="49" y="26" textAnchor="middle" fill="var(--success)" fontSize="9" fontWeight="700" fontFamily={font}>A/B</text>
      </g>
    </svg>
  );
}
