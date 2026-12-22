import { afterEach, expect, it } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import { MoreWithPro } from '../../resources/admin/src/settings-page/MoreWithPro';
import { ProPage } from '../../resources/admin/src/showcase/ProPage';
import { PORTAL_DOWNLOADS_URL } from '../../resources/admin/src/shell/HeaderTools';

/**
 * S11 (amended by ADR 0194): a free install whose owner already paid finds the
 * download in two places — on the `#pro` showcase page, and under More with Pro
 * in Settings. Plain links: no remote call, and no locked feature (wp.org
 * guidelines 5, 7 and 11).
 */
afterEach(() => { cleanup(); delete window.wconvertAdmin; });

it('offers the download under More with Pro', () => {
  window.wconvertAdmin = { exportUrl: '', installedTier: 'free', tiers: { pro: { name: 'Pro', product_name: 'WConvert Pro' } } };
  render(<MoreWithPro />);

  expect(screen.getByText(/Already bought Pro\?/)).toBeInTheDocument();
  expect(screen.getByRole('link', { name: /Download it from your account/ })).toHaveAttribute('href', PORTAL_DOWNLOADS_URL);
});

it('offers the download on the Pro showcase page for a free install only', () => {
  window.wconvertAdmin = { exportUrl: '', installedTier: 'free', tiers: { pro: { name: 'Pro', product_name: 'WConvert Pro' } } };
  const { unmount } = render(<ProPage />);
  expect(screen.getAllByRole('link', { name: /Download/ }).some((link) => link.getAttribute('href') === PORTAL_DOWNLOADS_URL)).toBe(true);
  unmount();

  window.wconvertAdmin = { exportUrl: '', installedTier: 'pro', tiers: { pro: { name: 'Pro', product_name: 'WConvert Pro' } } };
  render(<ProPage />);
  expect(screen.queryByRole('link', { name: /Download/ })).toBeNull();
});
