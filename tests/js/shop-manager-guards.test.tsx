import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { HelpPage } from '../../resources/admin/src/help/HelpPage';
import Revenue from '../../pro/modules/analytics/admin/Revenue';

vi.mock('@wordpress/api-fetch', () => ({
  default: vi.fn(async () => ({
    available: true,
    consent_ready: true,
    site_matches: true,
    settings: { enabled: false, since: null, consent: 'wp' },
  })),
}));

afterEach(() => {
  cleanup();
  delete window.wconvertAdmin;
});

describe('Shop Manager UI guards (canAdminister === false)', () => {
  it('hides Settings and Site Health links on HelpPage for non-administrators', () => {
    window.wconvertAdmin = { exportUrl: '', installedTier: 'pro', canAdminister: false };
    render(<HelpPage />);
    expect(screen.queryByRole('link', { name: /Settings → AI agents/i })).toBeNull();
    expect(screen.queryByRole('link', { name: /Tools → Site Health → Info/i })).toBeNull();
  });

  it('shows Settings and Site Health links on HelpPage for administrators', () => {
    window.wconvertAdmin = { exportUrl: '', installedTier: 'pro', canAdminister: true };
    render(<HelpPage />);
    expect(screen.getByRole('link', { name: /Settings → AI agents/i })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /Tools → Site Health → Info/i })).toBeInTheDocument();
  });

  it('hides Campaign sales tracking and consent mutation controls for non-administrators', async () => {
    window.wconvertAdmin = { exportUrl: '', installedTier: 'pro', canAdminister: false };
    render(<Revenue period={{ days: 30, from: '2026-11-18', to: '2026-12-17' }} campaignNames={{}} />);
    expect(await screen.findByText('Link campaigns to paid orders')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Turn on tracking/i })).toBeNull();
    expect(screen.queryByRole('radiogroup', { name: /Consent handling/i })).toBeNull();
  });
});
