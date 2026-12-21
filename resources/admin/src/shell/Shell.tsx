import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { __ } from '@wordpress/i18n';
import { SECTIONS, hashFor, type SectionId } from '../nav';
import { adminSettings, canAdminister } from '../settings';
import { PageActionSlotProvider, PageTitle, type PageHeadingContent } from './PageActions';
import './header.css';
import { BrandMark, PlanBadge } from './Brand';
import { HeaderTools } from './HeaderTools';
import { Footer } from './Footer';
import { useAdminMenuFloor } from './useAdminMenuFloor';
import { preloadSection } from '../sectionLoaders';
import type { ExtraPage } from '../extraPages';

/** Harbor shared frame: dark navigation, light page heading and service footer (ADR 0097). */
export function Shell({
  section,
  actions,
  pageTitle,
  pageDescription,
  hideDescription = false,
  bareHeader = false,
  hidePageHeading = false,
  wide = false,
  page,
  focusHeadingKey = 0,
  children,
}: {
  section?: SectionId;
  /** A registered page (`extraPages`): the frame with no tab current, and its own heading. */
  page?: Pick<ExtraPage, 'id' | 'title' | 'description'>;
  actions?: ReactNode;
  pageTitle?: string;
  /** A page's own line under its title, in place of the section's. */
  pageDescription?: ReactNode;
  hideDescription?: boolean;
  bareHeader?: boolean;
  hidePageHeading?: boolean;
  wide?: boolean;
  /** Incremented by the router on top-level view changes so keyboard focus lands on the new heading. */
  focusHeadingKey?: number;
  children: ReactNode;
}) {
  const [target, setTarget] = useState<HTMLElement | null>(null);
  const [backTarget, setBackTarget] = useState<HTMLElement | null>(null);
  const [heading, setHeading] = useState<PageHeadingContent | null>(null);
  const navigable = section !== undefined || page !== undefined;
  const banded = !hidePageHeading && (navigable || bareHeader);
  const slot = useMemo(() => ({ present: banded, target, backTarget, setHeading }), [banded, target, backTarget]);
  const tier = adminSettings()?.installedTier ?? 'free';
  const footed = navigable && !hidePageHeading;
  const panel = useRef<HTMLDivElement>(null);
  const main = useRef<HTMLElement>(null);
  const headingRef = useRef<HTMLHeadingElement>(null);
  const resolvedTitle = pageTitle ?? page?.title ?? SECTIONS.find((entry) => entry.id === section)?.label;
  const [announcement, setAnnouncement] = useState('');
  useEffect(() => {
    if (focusHeadingKey <= 0) return;
    if (typeof resolvedTitle === 'string' && resolvedTitle !== '') setAnnouncement(resolvedTitle);
    const active = document.activeElement;
    // Respect explicit in-page focus (e.g., Settings search jumping to a control).
    if (active && main.current?.contains(active)) return;
    headingRef.current?.focus({ preventScroll: true });
  }, [focusHeadingKey, resolvedTitle]);
  // The floor exists to put the footer at the page's bottom; with none, there is nothing to carry down.
  useAdminMenuFloor(panel, footed);
  return (
    <PageActionSlotProvider value={slot}>
      <div
        ref={panel}
        data-measure={wide ? 'wide' : 'default'}
        data-section={section}
        className="wconvert-panel font-sans text-body leading-normal text-foreground"
      >
        <header className="wconvert-panel-nav">
          <div className="wconvert-measure wconvert-masthead mx-auto w-full">
            {/* The wordmark goes home, as in every admin frame; the editor's own header has Back. */}
            <a className="wconvert-brand" href={hashFor('optins')} aria-label={__('WConvert campaigns', 'wconvert')}>
              <BrandMark variant="inverse" />
              <span>{__('WConvert', 'wconvert')}</span>
            </a>
            {navigable && <HeaderTools currentPage={page?.id} />}
          </div>
          {navigable && (
            <div className="wconvert-measure wconvert-navigation-row mx-auto w-full">
              <nav className="wconvert-section-nav" aria-label={__('WConvert sections', 'wconvert')}>
                <ul>{SECTIONS.filter((entry) => entry.id !== 'settings' || canAdminister()).map((entry) => (
                  <li key={entry.id}>
                    <a href={hashFor(entry.id)} aria-current={section === entry.id ? 'page' : undefined}
                      onPointerEnter={() => preloadSection(entry.id)} onFocus={() => preloadSection(entry.id)}>
                      {entry.label}
                    </a>
                  </li>
                ))}</ul>
              </nav>
              <span className="wconvert-brand-plan"><PlanBadge tier={tier} currentPage={page?.id} /></span>
            </div>
          )}
        </header>
        {banded && (
          <div className="wconvert-panel-heading">
            <div className="wconvert-measure wconvert-page-heading mx-auto w-full">
              {!navigable ? (
                <div ref={setTarget} />
              ) : (
                <>
                  <div ref={setBackTarget} className="contents" />
                  <div className="wconvert-page-actions flex flex-wrap items-center gap-x-3 gap-y-2">
                    <PageTitle
                      headingRef={headingRef}
                      {...(heading ?? {
                        title: resolvedTitle,
                        description: hideDescription ? undefined : pageDescription ?? (page ? page.description : section && descriptionFor(section)),
                      })}
                    />
                    {actions}
                    <div ref={setTarget} className="contents" />
                  </div>
                </>
              )}
            </div>
          </div>
        )}
        <main ref={main} className="wconvert-panel-main wconvert-measure mx-auto w-full">
          <span className="sr-only" aria-live="polite" aria-atomic="true">{announcement}</span>
          {hidePageHeading && section && (
            <h1 ref={headingRef} tabIndex={-1} className="sr-only">{SECTIONS.find((entry) => entry.id === section)?.label}</h1>
          )}
          {children}
        </main>
        {footed && <Footer currentPage={page?.id} />}
      </div>
    </PageActionSlotProvider>
  );
}
function descriptionFor(section: SectionId): string {
  switch (section) {
    case 'optins':
      return __('Your on-site forms and offers, in one place.', 'wconvert');
    case 'analytics':
      return __('How each goal is performing.', 'wconvert');
    case 'leads':
      return __('Every form submission, as it was captured.', 'wconvert');
    case 'settings':
      return __('Shared setup for every campaign.', 'wconvert');
  }
}
