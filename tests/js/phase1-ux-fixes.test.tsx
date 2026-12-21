import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Button, buttonVariants } from '../../resources/admin/src/components/ui/button';
import { Input } from '../../resources/admin/src/components/ui/input';
import { Textarea } from '../../resources/admin/src/components/ui/textarea';
import { groupSummary, planFrom } from '../../resources/admin/src/builder/rules/plan';
import { ChunkBoundary, isChunkLoadError } from '../../resources/admin/src/shell/ChunkBoundary';
import { ProviderTiles } from '../../resources/admin/src/destinations/ProviderTiles';
import type { DestinationType } from '../../resources/admin/src/destinations/api';
import { mountedStyles } from '@renderer/css';

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe('WC-001: outline button, input, and textarea focus indicators survive --shadow-xs: none', () => {
  it('uses outline-based focus-visible styles without shadow-xs or outline-none', () => {
    for (const variant of ['default', 'brand', 'destructive', 'outline', 'secondary', 'ghost', 'link'] as const) {
      const classes = buttonVariants({ variant });
      expect(classes).not.toContain('shadow-xs');
      expect(classes).not.toContain('outline-none');
      expect(classes).toContain('focus-visible:outline-2');
    }

    const { container } = render(
      <>
        <Button variant="outline">Date range</Button>
        <Input aria-label="Name" />
        <Textarea aria-label="Message" />
      </>,
    );
    for (const el of container.querySelectorAll('button, input, textarea')) {
      expect(el.className).not.toContain('shadow-xs');
      expect(el.className).not.toContain('outline-none');
      expect(el.className).toContain('focus-visible:outline-2');
      expect(el.className).toContain('focus-visible:outline-ring');
    }
  });
});

describe('WC-002: malformed display_rules never crash and runtime errors never advise reinstalling', () => {
  it('returns undefined from planFrom when a rule group is missing its rules array', () => {
    expect(planFrom({
      audience: { mode: 'groups', groups: [{ id: 'g1', match: 'all', conditions: [{ type: 'device' }] }] },
      opening: { mode: 'automatic', match: 'all', rules: [{ type: 'time_on_page', seconds: 5 }] },
    })).toBeUndefined();

    expect(planFrom({
      audience: { mode: 'everyone' },
      opening: { mode: 'automatic', match: 'all', rules: 'bad' },
    })).toBeUndefined();

    expect(planFrom({
      audience: { mode: 'groups', groups: [{ id: 'g1', match: 'all', rules: [{ type: 'device', in: ['mobile'] }] }] },
      opening: { mode: 'immediate' },
    })).toBeDefined();
  });

  it('guards groupSummary against malformed groups without throwing', () => {
    const summary = groupSummary({ match: 'all' } as never, []);
    expect(summary.attention).toBe(true);
    expect(summary.text).toBe('Add a rule');
  });

  it('distinguishes dynamic chunk failures from runtime render errors in ChunkBoundary', () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    expect(isChunkLoadError(new Error('Failed to fetch dynamically imported module /chunk.js'))).toBe(true);
    expect(isChunkLoadError(new TypeError("Cannot read properties of undefined (reading 'map')"))).toBe(false);

    const Crash = () => {
      throw new TypeError("Cannot read properties of undefined (reading 'map')");
    };
    render(<ChunkBoundary><Crash /></ChunkBoundary>);

    expect(screen.getByText('Something went wrong displaying this screen.')).toBeInTheDocument();
    expect(screen.getByText('Reload the page. Your site and other campaigns are unaffected.')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Reload page' })).toBeInTheDocument();
    expect(screen.queryByText(/reinstall the plugin/i)).toBeNull();
  });
});

describe('WC-003: ProviderTiles put ready services first without padlocks or hover-only tooltips', () => {
  const provider = (over: Partial<DestinationType>): DestinationType => ({
    id: 'mailpoet',
    label: 'MailPoet',
    description: '',
    icon: 'mail-plus',
    availability: 'unavailable',
    requires_label: 'MailPoet',
    tier: 'free',
    fields: [],
    ...over,
  }) as DestinationType;

  it('orders ready providers ahead of unavailable ones and renders refusal text inline without a padlock', async () => {
    const onChoose = vi.fn();
    const { container } = render(
      <ProviderTiles
        types={[
          provider({ id: 'mailpoet', label: 'MailPoet', availability: 'unavailable', requires_label: 'MailPoet' }),
          provider({ id: 'fluentcrm', label: 'FluentCRM', availability: 'unavailable', requires_label: 'FluentCRM' }),
          provider({ id: 'lead_magnet_email', label: 'Lead magnet email', availability: 'ready', requires_label: undefined }),
          provider({ id: 'admin_email', label: 'Admin notification email', availability: 'ready', requires_label: undefined }),
        ]}
        rule={null}
        suggested={['lead_magnet_email']}
        onChoose={onChoose}
      />,
    );

    const buttons = screen.getAllByRole('button');
    expect(buttons.map((b) => b.textContent)).toEqual([
      expect.stringContaining('Lead magnet email'),
      expect.stringContaining('Admin notification email'),
      expect.stringContaining('MailPoet'),
      expect.stringContaining('FluentCRM'),
    ]);

    // No hover-only tooltip and no padlock icon on unavailable local plugins.
    expect(container.querySelector('[role="tooltip"]')).toBeNull();
    expect(container.querySelector('.lucide-lock')).toBeNull();
    expect(container.querySelectorAll('.lucide-plug')).toHaveLength(2);
    expect(screen.getByText('Needs MailPoet on this site.')).toBeVisible();
    expect(screen.getByText('Needs FluentCRM on this site.')).toBeVisible();

    await userEvent.click(buttons[2]);
    expect(onChoose).not.toHaveBeenCalled();

    await userEvent.click(buttons[0]);
    expect(onChoose).toHaveBeenCalledTimes(1);
  });
});

describe('WC-012: front-end CSS suppresses programmatic heading focus outlines while keeping interactive rings', () => {
  it('removes focus outline on programmatic heading/root landing targets without removing :focus-visible on controls', () => {
    const css = mountedStyles();
    expect(css).toContain(':focus-visible{outline:2px solid var(--wc-accent,#2563eb);outline-offset:2px}');
    expect(css).toContain('.wc-root,.wc-heading{outline:0}');
    expect(css).toContain('.wc-root>.wc-error{margin-block-start:.75rem;outline-color:currentColor;outline-offset:0}');
  });
});
