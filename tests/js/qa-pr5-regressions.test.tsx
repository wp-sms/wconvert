import { describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import { ActivityChart } from '../../resources/admin/src/stats/ActivityChart';
import { families, reportCSV } from '../../resources/admin/src/stats/reporting';
import type { DashboardPayload, GoalReport, OptinReport } from '../../resources/admin/src/stats/api';

const messageOptin = (overrides: Partial<OptinReport> = {}): OptinReport => ({
  id: '01JQ00000000000000000000AA',
  name: 'Free shipping bar',
  parent_id: null,
  status: 'published',
  published_at: '2026-10-01 00:00:00',
  headline: 42,
  conversions: 0,
  impressions: 42,
  dismissals: 5,
  conversion_rate: null,
  deliveries: null,
  by_day: { '2026-10-01': 12, '2026-10-02': 30 },
  conversion_by_day: { '2026-10-01': 0, '2026-10-02': 0 },
  impression_by_day: { '2026-10-01': 12, '2026-10-02': 30 },
  ...overrides,
});

const messageCard = (optin = messageOptin()): GoalReport => ({
  goal: 'show_message',
  label: 'Show a message',
  action: 'none',
  headline_label: 'Appearances',
  result_label: 'Appearances',
  rate_label: '',
  headline: optin.impressions,
  conversions: 0,
  impressions: optin.impressions,
  dismissals: optin.dismissals,
  conversion_rate: null,
  deliveries: null,
  undelivered_conversions: 0,
  by_day: optin.by_day,
  conversion_by_day: optin.conversion_by_day,
  impression_by_day: optin.impression_by_day,
  optins: [optin],
});

describe('Show a message analytics (#472)', () => {
  it('keeps conversion_rate null in families() and exports impressions as Results in CSV', () => {
    const card = messageCard();
    const priorCard = messageCard(messageOptin({ impressions: 18, headline: 18 }));
    const [family] = families(card);
    expect(family.numbers.conversion_rate).toBeNull();

    const payload: DashboardPayload = {
      from: '2026-10-01',
      to: '2026-10-02',
      days: 2,
      today: '2026-10-03',
      complete_days: true,
      impact: [],
      goals: [card],
      insights: [],
      previous: {
        from: '2026-09-29',
        to: '2026-09-30',
        days: 2,
        impact: [],
        goals: [priorCard],
      },
    };
    const csv = reportCSV(payload, [card]);
    const lines = csv.replace(/^\uFEFF/, '').split('\r\n');
    expect(lines).toHaveLength(2);
    // Metric, Results, Shown, Rate, ..., Previous results, Previous shown, Previous rate
    expect(lines[1]).toContain('"Appearances","42","42",""');
    expect(lines[1]).toContain('"18","18",""');
  });

  it('plots impressions rather than flat-zero conversions and hides Rate tab for Show a message', () => {
    vi.stubGlobal('ResizeObserver', class { observe() {} disconnect() {} });
    const card = messageCard();
    const { container } = render(
      <ActivityChart
        label="Appearances"
        numbers={card}
        countsNothing
      />,
    );
    expect(screen.queryByRole('radio', { name: 'Rate' })).toBeNull();
    // Peak y-axis label should reflect 30 impressions (not 2 from flat-zero conversions)
    expect(container.textContent).toContain('30');
  });
});
