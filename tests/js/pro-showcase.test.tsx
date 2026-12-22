import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { ProPage } from '../../resources/admin/src/showcase/ProPage';
import { ProGoalRow } from '../../resources/admin/src/showcase/ProGoalRow';
import { ProSpotlightStrip } from '../../resources/admin/src/showcase/ProSpotlightStrip';
import { InspectView } from '../../resources/admin/src/gallery/InspectDialog';
import { CampaignMenu } from '../../resources/admin/src/optins/CampaignMenu';
import { proUrl, PLUGINS_URL } from '../../resources/admin/src/shell/HeaderTools';
import type { GalleryCard } from '../../resources/admin/src/gallery/model';
import type { OptinSummary } from '../../resources/admin/src/optins/api';

const milestoneApi = vi.hoisted(() => ({ dismissProMilestone: vi.fn() }));
vi.mock('../../resources/admin/src/showcase/proMilestoneApi', () => milestoneApi);

const { ProMilestoneCard, resetProMilestoneCardForTests } = await import(
  '../../resources/admin/src/showcase/ProMilestoneCard'
);

const PRO = { pro: { name: 'Pro', product_name: 'WConvert Pro' } };
const boot = (extra: Record<string, unknown> = {}) => {
  window.wconvertAdmin = {
    exportUrl: '',
    installedTier: 'free',
    proHints: true,
    hasWooCommerce: false,
    tiers: PRO,
    ...extra,
  };
};

beforeEach(() => {
  vi.clearAllMocks();
  resetProMilestoneCardForTests();
  milestoneApi.dismissProMilestone.mockResolvedValue({ dismissed: true });
});

afterEach(() => {
  cleanup();
  delete window.wconvertAdmin;
  window.location.hash = '';
});

describe('Pro showcase page (#pro)', () => {
  it('adapts to WooCommerce presence and tags pricing CTAs with fixed UTMs', () => {
    boot({ hasWooCommerce: false });
    const { unmount } = render(<ProPage />);
    expect(screen.queryByText('WooCommerce active')).toBeNull();
    expect(screen.queryByRole('rowheader', { name: 'WooCommerce' })).toBeNull();
    const heroLinks = screen.getAllByRole('link', { name: /Get WConvert Pro/ });
    expect(heroLinks[0]).toHaveAttribute('href', proUrl('pro-page-hero'));
    expect(heroLinks[1]).toHaveAttribute('href', proUrl('pro-page-footer'));
    unmount();

    boot({ hasWooCommerce: true });
    render(<ProPage />);
    expect(screen.getByText('WooCommerce active')).toBeInTheDocument();
    expect(screen.getByRole('rowheader', { name: 'WooCommerce' })).toBeInTheDocument();
  });

  it('switches interactive format previews and toggles the Reopen demo pill', async () => {
    boot();
    render(<ProPage />);
    expect(screen.getByRole('heading', { level: 3, name: 'Floating bar' })).toBeInTheDocument();

    await userEvent.click(screen.getByRole('tab', { name: 'Slide-in' }));
    expect(screen.getByRole('heading', { level: 3, name: 'Slide-in' })).toBeInTheDocument();

    await userEvent.click(screen.getByRole('tab', { name: 'Reopen button' }));
    const pill = screen.getByRole('button', { name: /Get 10% off/ });
    const card = screen.getByText('WELCOME10', { selector: 'span' }).closest('[data-open]') as HTMLElement;
    expect(card).toHaveAttribute('data-open', 'false');
    expect(card).toHaveAttribute('aria-hidden', 'true');
    expect(screen.queryByRole('button', { name: 'Close preview card' })).toBeNull();

    await userEvent.click(pill);
    expect(card).toHaveAttribute('data-open', 'true');
    expect(card).toHaveAttribute('aria-hidden', 'false');
    const closeBtn = screen.getByRole('button', { name: 'Close preview card' });
    await userEvent.click(closeBtn);
    expect(card).toHaveAttribute('data-open', 'false');
    expect(card).toHaveAttribute('aria-hidden', 'true');
    expect(pill).toHaveFocus();
  });

  it('flips CTAs to Plugins when Pro is installed inactive and renders active confirmation on Pro', () => {
    boot({ proInstalledInactive: true });
    const { unmount } = render(<ProPage />);
    for (const link of screen.getAllByRole('link', { name: 'Activate Pro in Plugins' })) {
      expect(link).toHaveAttribute('href', PLUGINS_URL);
    }
    expect(screen.queryByRole('link', { name: /Get WConvert Pro/ })).toBeNull();
    unmount();

    boot({ installedTier: 'pro', proHints: false });
    render(<ProPage />);
    expect(screen.getByText('WConvert Pro is active on this site')).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: /Get WConvert Pro/ })).toBeNull();
  });
});

describe('Campaigns Pro milestone card', () => {
  it('shows nothing when server omitted proMilestone', () => {
    boot({ proMilestone: null });
    const { container } = render(<ProMilestoneCard />);
    expect(container).toBeEmptyDOMElement();
  });

  it('renders localized count, adapts for WooCommerce, and dismisses permanently for this load', async () => {
    boot({ hasWooCommerce: true, proMilestone: { conversions: 210 } });
    const first = render(<ProMilestoneCard />);
    const region = screen.getByRole('region', { name: 'Ready to recover abandoned carts too?' });
    expect(within(region).getByText('210 conversions captured')).toBeInTheDocument();
    expect(within(region).getByRole('link', { name: 'Explore Pro' })).toHaveAttribute('href', '#pro');

    await userEvent.click(within(region).getByRole('button', { name: 'Dismiss' }));
    expect(milestoneApi.dismissProMilestone).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole('region')).toBeNull();
    first.unmount();

    render(<ProMilestoneCard />);
    expect(screen.queryByRole('region')).toBeNull();
  });
});

describe('Contextual spotlight strips, modal, Pro goals, and template inspect callout', () => {
  it('hides strips and Pro goals when proHints is off, and opens the lazy Spotlight modal when enabled', async () => {
    boot({ proHints: false });
    const { container, unmount } = render(
      <>
        <ProSpotlightStrip art="triggers" spotlight="triggers" title="Gesture triggers" description="Open on exit." />
        <ProGoalRow />
      </>,
    );
    expect(container).toBeEmptyDOMElement();
    unmount();

    boot({ proHints: true, hasWooCommerce: true });
    render(
      <>
        <ProSpotlightStrip art="triggers" spotlight="triggers" title="Gesture triggers" description="Open on exit." chips={['Exit intent']} />
        <ProGoalRow />
      </>,
    );
    expect(screen.getByText('Find a match (Quiz)')).toBeInTheDocument();
    expect(screen.getByText('Recover abandoned carts')).toBeInTheDocument();
    expect(screen.getByText('Increase basket value')).toBeInTheDocument();

    const previewButtons = screen.getAllByRole('button', { name: 'Preview' });
    await userEvent.click(previewButtons[0]);
    const dialog = await screen.findByRole('dialog');
    expect(within(dialog).getByText('Exit intent & smart targeting')).toBeInTheDocument();
    expect(within(dialog).getByRole('link', { name: /Get WConvert Pro/ })).toHaveAttribute('href', proUrl('spotlight-modal'));

    await userEvent.click(within(dialog).getByRole('button', { name: 'All Pro features' }));
    expect(window.location.hash).toBe('#pro');
  });

  it('restores focus to the launching Preview button and CampaignMenu trigger when dismissed with Escape', async () => {
    boot({ proHints: true, variants: { availability: 'locked', tier: 'pro' } });
    const row = {
      id: '01J9XK2B4M0000000000000001',
      name: 'Welcome Popup',
      parent_id: null,
      published_at: '2026-10-01T00:00:00Z',
      deleted_at: null,
      has_unpublished_changes: false,
      suspended: null,
      arms: [],
    } as unknown as OptinSummary;
    render(
      <>
        <ProSpotlightStrip art="triggers" spotlight="triggers" title="Gesture triggers" description="Open on exit." />
        <CampaignMenu
          row={row}
          name="Welcome Popup"
          parent={row}
          arm={false}
          busy={false}
          navigationBusy={false}
          missingDesign={false}
          reportReady={false}
          period={{ days: 30 }}
          onDuplicate={vi.fn()}
          onTest={vi.fn()}
          onDecision={vi.fn()}
        />
      </>,
    );

    const preview = screen.getByRole('button', { name: 'Preview' });
    await userEvent.click(preview);
    await screen.findByRole('dialog');
    await userEvent.keyboard('{Escape}');
    await vi.waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(preview).toHaveFocus();

    const more = screen.getByRole('button', { name: 'More actions for Welcome Popup' });
    await userEvent.click(more);
    await userEvent.click(screen.getByRole('menuitem', { name: /Split-test \(A\/B\)/ }));
    await screen.findByRole('dialog');
    await userEvent.keyboard('{Escape}');
    await vi.waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(more).toHaveFocus();
  });

  it('shows the Ice-Blue Pro callout inside InspectView for locked templates only', () => {
    boot({ proHints: true });
    const lockedCard: GalleryCard = {
      key: 'sunday-roast',
      name: 'Sunday Roast Slide-in',
      words: 'sunday roast slide-in',
      displayType: 'slide_in',
      facets: null,
      captures: ['email'],
      act: 'submit',
      tier: 'pro',
      availability: 'locked',
      recommended: null,
      newerRevision: null,
      source: 'online',
      thumbnail: null,
      template_id: 'sunday-roast',
      designName: null,
      designKey: 'sunday-roast',
      business_types: [],
      tags: [],
      sha256: null,
      previewUrl: null,
    };
    const { unmount } = render(
      <InspectView card={lockedCard} action={null} onBack={vi.fn()} />,
    );
    expect(screen.getByText('Included with WConvert Pro')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /Get WConvert Pro/ })).toHaveAttribute('href', proUrl('template-inspect'));
    unmount();

    render(<InspectView card={{ ...lockedCard, availability: 'ready' }} action={null} onBack={vi.fn()} />);
    expect(screen.queryByText('Included with WConvert Pro')).toBeNull();
  });
});
