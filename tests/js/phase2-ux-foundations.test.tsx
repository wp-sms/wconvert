import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { TemplateTree } from '@renderer/types';
import { HelpPage } from '../../resources/admin/src/help/HelpPage';
import { Settings } from '../../resources/admin/src/settings-page/Settings';
import { DateRangePicker } from '../../resources/admin/src/shell/DateRangePicker';
import { Shell } from '../../resources/admin/src/shell/Shell';
import { FlowMap } from '../../resources/admin/src/builder/flow/FlowMap';
import { productHealthLabel } from '../../resources/admin/src/optins/ProductHealth';
import { place } from '../../resources/admin/src/stage/geometry';
import { DesignStage } from '../../resources/admin/src/stage/DesignStage';
import { routeFrom, settingsHref } from '../../resources/admin/src/nav';

const api = vi.hoisted(() => ({
  readSiteAllowance: vi.fn(),
  saveSiteAllowance: vi.fn(),
  listOptins: vi.fn(),
  readDestinations: vi.fn(),
}));
vi.mock('../../resources/admin/src/optins/api', async (original) => ({
  ...(await original<typeof import('../../resources/admin/src/optins/api')>()),
  readSiteAllowance: api.readSiteAllowance,
  saveSiteAllowance: api.saveSiteAllowance,
  recentOptins: api.listOptins,
}));
vi.mock('../../resources/admin/src/destinations/api', () => ({ recentDestinations: api.readDestinations }));
vi.mock('../../resources/admin/src/destinations/Destinations', () => ({
  Destinations: () => <section><h2>Destinations</h2></section>,
}));
vi.mock('../../resources/admin/src/leads/api', () => ({
  readRetention: vi.fn(async () => ({ days: null, max_days: 3650 })),
  saveRetention: vi.fn(async (days: number | null) => ({ days, max_days: 3650 })),
}));
vi.mock('../../resources/admin/src/privacy/api', () => ({
  readDataMap: vi.fn(async () => ({
    retention_days: null,
    destinations: [],
    browser: { key: 'wcv1', local_storage_expiry_days: null, cookie_fallback: true, cookie_fallback_days: 365, contains_contact_details: false, contains_visitor_identifier: false, stores_ab_assignment: false, cart_recovery: null },
    beacon_rate_limit_seconds: 60,
    capture_rate_limit_seconds: 600,
  })),
  readPrivacyGuidance: vi.fn(async () => ({ enabled: true })),
  savePrivacyGuidance: vi.fn(async (enabled: boolean) => ({ enabled })),
  readTeamAccess: vi.fn(async () => ({ enabled: false })),
  saveTeamAccess: vi.fn(async (enabled: boolean) => ({ enabled })),
}));
vi.mock('../../resources/admin/src/agents/api', () => ({
  readAgentPublishing: vi.fn(async () => ({ enabled: false })),
  saveAgentPublishing: vi.fn(async (enabled: boolean) => ({ enabled })),
}));
const apiFetch = vi.hoisted(() => vi.fn());
vi.mock('@wordpress/api-fetch', () => ({ default: apiFetch }));

const { HeaderTools } = await import('../../resources/admin/src/shell/HeaderTools');

beforeEach(() => {
  vi.clearAllMocks();
  api.listOptins.mockResolvedValue([]);
  api.readDestinations.mockResolvedValue({ destinations: [], failures: [] });
  apiFetch.mockResolvedValue({ enabled: false });
});

afterEach(() => {
  delete window.wconvertAdmin;
});

describe('Phase 2 UX Foundations', () => {
  it('WC-006: renders the formatted date summary inside the DateRangePicker popover for narrow viewports', async () => {
    render(
      <DateRangePicker
        label="Report period"
        value={{ preset: '30' }}
        presets={['7', '30']}
        summary="Nov 22 – Dec 21, 2026"
        today="2026-12-21"
        onChange={vi.fn()}
      />,
    );
    await userEvent.click(screen.getByRole('button', { name: /^Report period/ }));
    const popover = screen.getByRole('dialog');
    expect(within(popover).getByText('Nov 22 – Dec 21, 2026')).toHaveClass('wconvert-date-picker__summary');
  });

  it('WC-010: moves site preferences to Site & access and gates WooCommerce Team access', async () => {
    expect(routeFrom(settingsHref('site'))).toMatchObject({ section: 'settings', settingsGroup: 'site' });

    window.wconvertAdmin = { exportUrl: '', installedTier: 'free', hasWooCommerce: false, teamAccessEnabled: false };
    const { unmount } = render(<Settings group="site" />);
    expect(await screen.findByRole('heading', { name: 'Google Fonts' })).toBeInTheDocument();
    expect(await screen.findByRole('heading', { name: 'AI agents' })).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'Team access' })).toBeNull();
    await userEvent.type(screen.getByRole('searchbox', { name: 'Search settings' }), 'shop manager');
    expect(screen.queryByRole('link', { name: /Allow WooCommerce Shop Managers/ })).toBeNull();
    unmount();

    // If an admin already enabled team access before deactivating WooCommerce, keep it revocable.
    window.wconvertAdmin = { exportUrl: '', installedTier: 'free', hasWooCommerce: false, teamAccessEnabled: true };
    const revocable = render(<Settings group="site" />);
    expect(await screen.findByRole('heading', { name: 'Team access' })).toBeInTheDocument();
    revocable.unmount();

    window.wconvertAdmin = { exportUrl: '', installedTier: 'free', hasWooCommerce: true };
    render(<Settings group="site" />);
    expect(await screen.findByRole('heading', { name: 'Team access' })).toBeInTheDocument();
    await userEvent.type(screen.getByRole('searchbox', { name: 'Search settings' }), 'shop manager');
    expect(screen.getByRole('link', { name: 'Allow WooCommerce Shop Managers · Site & access' })).toBeInTheDocument();
  });

  it('WC-010: keeps Connections & destinations strictly focused on Destinations', async () => {
    render(<Settings group="connections" />);
    expect(await screen.findByRole('heading', { name: 'Destinations' })).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'AI agents' })).toBeNull();
  });

  it('WC-016 + WC-019: keeps Free HelpPage free of Pro terms, lists real destinations, and pads the Quick fixes link label', () => {
    window.wconvertAdmin = { exportUrl: '', installedTier: 'free' };
    const { unmount } = render(<HelpPage />);
    expect(screen.getByText('Forms and fields')).toBeInTheDocument();
    expect(screen.queryByText('Forms and quizzes')).toBeNull();
    expect(screen.getByText('Analytics')).toBeInTheDocument();
    expect(screen.queryByText('Analytics and testing')).toBeNull();
    expect(screen.getByText('My inline campaign is missing')).toBeInTheDocument();
    expect(screen.queryByText(/locked content/)).toBeNull();
    expect(screen.getByText(/MailPoet or FluentCRM.*notification emails/)).toBeInTheDocument();
    const fixesCard = screen.getByRole('region', { name: 'Quick fixes' });
    expect(within(fixesCard).getByRole('link', { name: /^All guides/ })).toBeInTheDocument();
    unmount();

    window.wconvertAdmin = { exportUrl: '', installedTier: 'pro', tiers: { pro: { name: 'Pro', product_name: 'WConvert Pro' } } };
    render(<HelpPage />);
    expect(screen.getByText('Forms and quizzes')).toBeInTheDocument();
    expect(screen.getByText('Analytics and testing')).toBeInTheDocument();
    expect(screen.getByText('My inline campaign or locked content is missing')).toBeInTheDocument();
    expect(screen.getByText(/Mailchimp, Brevo, Mailtrap, email and webhooks/)).toBeInTheDocument();
  });

  it('WC-016: hides Pro branching legend items and redundant Try a visitor on linear Free flows', () => {
    const w = vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(1000);
    const h = vi.spyOn(HTMLElement.prototype, 'clientHeight', 'get').mockReturnValue(800);
    try {
      const linear: TemplateTree = {
        v: 2,
        steps: [
          { id: 's1', name: 'Details', kind: 'input', content: { type: 'panel', children: [{ type: 'field', id: 'f1', name: 'email', label: 'Email' }] } },
          { id: 's2', name: 'Thanks', kind: 'acknowledgement', content: { type: 'panel', children: [{ type: 'heading', id: 'h1', text: 'Done' }] } },
        ],
        submissions: [],
      };
      window.wconvertAdmin = { exportUrl: '', journeys: false };
      render(<FlowMap tree={linear} selected={null} onSelect={vi.fn()} onSelectPath={vi.fn()} />);
      const legend = screen.getByRole('note', { name: 'Line key' });
      expect(within(legend).getByText('Everyone on this line')).toBeInTheDocument();
      expect(within(legend).queryByText('Only visitors with that answer')).toBeNull();
      expect(within(legend).queryByText('Goes around · if skipped')).toBeNull();
      expect(screen.queryByRole('button', { name: 'Try a visitor' })).toBeNull();
    } finally {
      w.mockRestore();
      h.mockRestore();
    }
  });

  it('WC-016: reports “No alerts yet” instead of “Everything is running” when zero campaigns are published', async () => {
    apiFetch.mockResolvedValue({ rules_configured: false, rules_available: true });
    api.listOptins.mockResolvedValue([
      { id: '01JQ00000000000000000000AA', name: 'Draft', goal: 'grow_email_list', parent_id: null, published_at: null, has_unpublished_changes: false, deleted_at: null, suspended: null, arms: [] },
    ]);
    render(<HeaderTools />);
    await userEvent.click(await screen.findByRole('button', { name: 'Notifications' }));
    const dialog = await screen.findByRole('dialog');
    expect(await within(dialog).findByText('No alerts yet')).toBeInTheDocument();
    expect(within(dialog).queryByText(/Everything is running/)).toBeNull();
  });

  it('WC-019: focuses the incoming page heading and announces the section when focusHeadingKey increments', () => {
    const { rerender } = render(<Shell section="optins" focusHeadingKey={0}><p>Body</p></Shell>);
    const heading = screen.getByRole('heading', { level: 1, name: 'Campaigns' });
    expect(heading).toHaveAttribute('tabindex', '-1');
    expect(heading).not.toHaveFocus();

    rerender(<Shell section="analytics" focusHeadingKey={1}><p>Body</p></Shell>);
    const nextHeading = screen.getByRole('heading', { level: 1, name: 'Analytics' });
    expect(nextHeading).toHaveFocus();
  });

  it('WC-022: suppresses “Products not checked” when WooCommerce is explicitly inactive', () => {
    const unknown = { id: 'A', basis: 'draft' as const, checks: [{ label: 'Quiz', state: 'unknown' as const, message: 'Activate WooCommerce to check products.' }] };
    window.wconvertAdmin = { exportUrl: '', hasWooCommerce: false };
    expect(productHealthLabel(unknown)).toBeNull();

    window.wconvertAdmin = { exportUrl: '', hasWooCommerce: true };
    expect(productHealthLabel(unknown)).toBe('Products not checked');
  });

  it('WC-022: forwards thumb framing through useFitScale in DesignStage without altering card framing', () => {
    const box = { width: 84, height: 63 };
    const normalSlide = place({ format: 'slide_in', device: 'desktop', zoom: 'fit', cap: 1.25, rtl: false }, box, { width: 416, height: 300 });
    const thumbSlide = place({ format: 'slide_in', device: 'desktop', zoom: 'fit', cap: 1.25, rtl: false, thumb: true }, box, { width: 416, height: 300 });
    expect(thumbSlide.scale).toBeGreaterThan(normalSlide.scale);

    const cw = vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(280);
    const ch = vi.spyOn(HTMLElement.prototype, 'clientHeight', 'get').mockReturnValue(125);
    const ow = vi.spyOn(HTMLElement.prototype, 'offsetWidth', 'get').mockReturnValue(416);
    const oh = vi.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockReturnValue(300);
    try {
      const sample = {
        tokens: { bg: '#ffffff', fg: '#222222' },
        tree: { v: 2 as const, steps: [{ id: 's1', name: 'One', kind: 'input' as const, content: { type: 'panel' as const, children: [{ type: 'heading' as const, id: 'h1', text: 'Hello' }] } }], submissions: [] },
      };
      const cardView = render(<DesignStage displayType="slide_in" size="card" lazy={false} source={{ live: { template: sample } }} />);
      const cardScale = Number(cardView.container.querySelector('.wconvert-stage')?.getAttribute('data-scale'));
      cardView.unmount();

      const thumbView = render(<DesignStage displayType="slide_in" size="thumb" lazy={false} source={{ live: { template: sample } }} />);
      const thumbScale = Number(thumbView.container.querySelector('.wconvert-stage')?.getAttribute('data-scale'));
      thumbView.unmount();

      expect(thumbScale).toBeGreaterThan(cardScale);
    } finally {
      cw.mockRestore();
      ch.mockRestore();
      ow.mockRestore();
      oh.mockRestore();
    }
  });
});
