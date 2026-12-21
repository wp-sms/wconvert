import { describe, expect, it, vi } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { Template } from '@renderer/types';
import { occasionTotals } from '../../resources/admin/src/lib/occasion';
import { ImportOccasionMenu } from '../../resources/admin/src/occasions/ImportOccasion';
import { placeholderReminders, summarizeDraftChanges } from '../../resources/admin/src/builder/readiness/publishChanges';
import { ReadinessDialog, type ReadinessDialogProps } from '../../resources/admin/src/builder/ReadinessDialog';
import { inlineChoices } from '../../resources/blocks/inline-optin/src/optins';
import { ready } from '../../resources/admin/src/shell/loadable';
import { CAPTURE_OUTCOME } from './support/outcomes';
import { ruleTypes } from './support/rule-types';
import { freeDesign } from './support/designs';
import type { GoalEntry } from '../../resources/admin/src/goals/api';
import type { DashboardPayload, GoalReport, OptinReport } from '../../resources/admin/src/stats/api';

vi.mock('../../resources/admin/src/discovery/api', () => ({
  pickerData: vi.fn().mockResolvedValue({
    schema: 1, today: '2026-10-01', timezone: 'UTC', collections: [],
    preferences: { schema: 1, revision: 0, saved: [], hidden: [] },
    occasions: { schema: 1, revision: 0, items: [] },
  }),
  saveOccasions: vi.fn(),
}));

const GOAL: GoalEntry = {
  id: 'grow_email_list', label: 'Grow my email list', description: '',
  outcome: CAPTURE_OUTCOME, headline_kind: 'conversion', headline_label: 'Email submissions', rate_label: 'Email submission rate',
  tier: 'free', availability: 'ready',
};

describe('Phase 4 strategic UX improvements (WC-005, WC-017, WC-018, WC-021)', () => {
  it('WC-005: rolls up Submissions, Clicks, Quiz completions, and Basket additions separately with own-group denominators', () => {
    const row = (id: string, impressions: number, conversions: number, dismissals: number): OptinReport => ({
      id, name: id, parent_id: null, status: 'published', published_at: null,
      headline: conversions, impressions, conversions, dismissals,
      conversion_rate: impressions ? conversions / impressions : null,
      deliveries: null, by_day: {}, conversion_by_day: {}, impression_by_day: {},
    });
    const report = {
      goals: [
        { action: 'submit', optins: [row('popup', 2000, 71, 400)] },
        { action: 'click', optins: [row('bar', 2333, 1039, 520)] },
        { action: 'match', optins: [row('quiz', 500, 120, 40)] },
        { action: 'none', optins: [row('notice', 1000, 0, 100)] },
      ] as unknown as GoalReport[],
    } as Pick<DashboardPayload, 'goals'>;

    const totals = occasionTotals(report, new Set(['popup', 'bar', 'quiz', 'notice']));
    expect(totals.shown).toBe(5833);
    expect(totals.dismissed).toBe(1060);
    expect(totals.submissions).toBe(71);
    expect(totals.submissionRate).toBeCloseTo(71 / 2000);
    expect(totals.clicks).toBe(1039);
    expect(totals.clickRate).toBeCloseTo(1039 / 2333);
    expect(totals.outcomes.map((o) => [o.key, o.label, o.count])).toEqual([
      ['submit', 'Submissions', 71],
      ['click', 'Clicks', 1039],
      ['match', 'Quiz completions', 120],
    ]);
  });

  it('WC-017: surfaces a labeled outline Plan an occasion CTA on zero-occasion sites without duplicating the brand CTA', async () => {
    const { rerender } = render(<ImportOccasionMenu prominent onImported={vi.fn()} onCreated={vi.fn()} />);
    const planButton = screen.getByRole('button', { name: 'Plan an occasion' });
    expect(planButton).toBeVisible();
    expect(planButton).not.toHaveAttribute('data-variant', 'brand');

    await userEvent.click(planButton);
    expect(await screen.findByRole('dialog', { name: 'New occasion' })).toBeVisible();

    rerender(<ImportOccasionMenu prominent={false} onImported={vi.fn()} onCreated={vi.fn()} />);
    expect(screen.queryByRole('button', { name: 'Plan an occasion' })).toBeNull();
  });

  it('WC-018: parses lightweight inline campaign preview metadata for the Gutenberg block editor', () => {
    const parsed = inlineChoices({
      campaigns: [
        {
          id: '01JQ0000000000000000000001',
          name: 'Custom Quote',
          status: 'published',
          editUrl: 'https://site.test/edit',
          goalLabel: 'Collect enquiries',
          headline: 'Tell us about your project',
          fields: ['Name', 'Email', 'Message'],
          cta: 'Request a quote',
        },
      ],
      manageUrl: null,
      createUrl: null,
    });
    expect(parsed?.campaigns[0]).toEqual({
      id: '01JQ0000000000000000000001',
      name: 'Custom Quote',
      status: 'published',
      editUrl: 'https://site.test/edit',
      goalLabel: 'Collect enquiries',
      headline: 'Tell us about your project',
      fields: ['Name', 'Email', 'Message'],
      cta: 'Request a quote',
    });
  });

  it('WC-021: detects untouched sample coupon codes and brand names strictly against the library template and lets merchants dismiss or jump to them', async () => {
    const sample = freeDesign('punched-ticket');
    const draft = structuredClone(sample) as Template;

    const reminders = placeholderReminders(draft, sample);
    expect(reminders.some((r) => r.key.startsWith('placeholder:code:') && r.said.includes('FIRST15'))).toBe(true);
    expect(reminders.some((r) => r.key.startsWith('placeholder:wordmark:') && r.said.includes('Good Thing'))).toBe(true);
    expect(reminders.every((r) => !r.blocks)).toBe(true);

    // Also catches playbook-prefilled empty coupon blocks even before sampleTemplate loads.
    const emptyCodeDraft = structuredClone(sample) as Template;
    const stripCode = (node: Record<string, unknown>): void => {
      if (node.type === 'code') delete node.text;
      if (Array.isArray(node.children)) node.children.forEach((child) => stripCode(child as Record<string, unknown>));
    };
    emptyCodeDraft.tree.steps.forEach((step) => stripCode(step.content as unknown as Record<string, unknown>));
    const emptyReminders = placeholderReminders(emptyCodeDraft, undefined);
    expect(emptyReminders.some((r) => r.key.startsWith('placeholder:code-empty:'))).toBe(true);

    const onGoTo = vi.fn();
    const reviewProps: ReadinessDialogProps = {
      name: 'Welcome Ticket',
      optinId: '01JQ00000000000000000000AA',
      optin: { published_at: null, deleted_at: null, suspended: null, has_unpublished_changes: false },
      dirty: false,
      busy: false,
      issues: [],
      goal: ready(GOAL),
      goalId: GOAL.id,
      rules: { display_rules: { audience: { mode: 'everyone' }, opening: { mode: 'immediate' } }, targeting: {}, frequency: {}, schedule: {}, priority: 0 },
      vocabulary: ruleTypes(),
      displayType: 'popup',
      bound: [],
      template: draft,
      sampleTemplate: sample,
      destinations: [],
      captureMode: 'local',
      fieldLabels: { email: 'Email address' },
      onGoTo,
      onGoToSchedule: vi.fn(),
      onGoToRules: vi.fn(),
      onGoToDestinations: vi.fn(),
      onGoToDesign: vi.fn(),
      onEditDesign: vi.fn(),
      onPreview: vi.fn(),
      onPublish: vi.fn().mockResolvedValue(undefined),
    };

    render(<ReadinessDialog {...reviewProps} />);
    await userEvent.click(screen.getByRole('button', { name: 'Review & publish' }));
    const dialog = await screen.findByRole('dialog');
    const codeItem = within(dialog).getByRole('button', { name: /Still using the sample coupon code “FIRST15”/ });
    expect(codeItem).toBeVisible();
    // Dismissing the brand name reminder removes only that reminder while keeping the coupon code reminder.
    const brandLi = within(dialog).getByRole('button', { name: /Still using the sample brand name “Good Thing”/ }).closest('li')!;
    await userEvent.click(within(brandLi).getByRole('button', { name: 'Dismiss' }));
    expect(within(dialog).queryByRole('button', { name: /Good Thing/ })).toBeNull();
    expect(within(dialog).getByRole('button', { name: /FIRST15/ })).toBeVisible();

    // Clicking the coupon reminder jumps directly to the code slot.
    await userEvent.click(within(dialog).getByRole('button', { name: /FIRST15/ }));
    expect(onGoTo).toHaveBeenCalledOnce();
  });

  it('WC-021: summarizes changed sections concisely before publishing edits to an already-live campaign', async () => {
    const sample = freeDesign('centred-card');
    const liveConfig = {
      template_id: 'centred-card',
      display_type: 'popup',
      template: structuredClone(sample),
      display_rules: { audience: { mode: 'everyone' }, opening: { mode: 'immediate' } },
      capture_mode: 'local',
      destinations: [],
    };
    const draftTemplate: Template = {
      ...structuredClone(sample),
      tokens: { ...sample.tokens, accent: '#ff0000' },
    };
    const draftConfig = {
      ...structuredClone(liveConfig),
      template: draftTemplate,
      display_rules: { audience: { mode: 'match', groups: [] }, opening: { mode: 'immediate' } },
    };

    const changes = summarizeDraftChanges(draftConfig, liveConfig);
    expect(changes).toEqual(['Look & colors', 'Display rules (Audience)']);
    expect(summarizeDraftChanges(liveConfig, liveConfig)).toEqual([]);

    // Split layouts (start/end panes) are also traversed for headline and field diffs.
    const splitLive = {
      template_id: 'inline-split',
      display_type: 'inline',
      template: {
        tokens: {},
        tree: { v: 2, steps: [{ id: 's1', name: 'Details', kind: 'input', content: { type: 'split', start: [], end: [{ type: 'heading', text: 'Original split heading' }] } }], submissions: [] },
      },
    };
    const splitDraft = {
      ...structuredClone(splitLive),
      template: {
        tokens: {},
        tree: { v: 2, steps: [{ id: 's1', name: 'Details', kind: 'input', content: { type: 'split', start: [], end: [{ type: 'heading', text: 'Updated split heading' }] } }], submissions: [] },
      },
    };
    expect(summarizeDraftChanges(splitDraft, splitLive)).toEqual(['Headline text']);

    render(
      <ReadinessDialog
        name="Live Offer"
        optinId="01JQ00000000000000000000AB"
        optin={{ published_at: '2026-10-01 00:00:00', deleted_at: null, suspended: null, has_unpublished_changes: true }}
        dirty={false}
        busy={false}
        issues={[]}
        goal={ready(GOAL)}
        goalId={GOAL.id}
        rules={{ display_rules: { audience: { mode: 'everyone' }, opening: { mode: 'immediate' } }, targeting: {}, frequency: {}, schedule: {}, priority: 0 }}
        vocabulary={ruleTypes()}
        displayType="popup"
        bound={[]}
        template={draftTemplate}
        draftConfig={draftConfig}
        publishedConfig={liveConfig}
        destinations={[]}
        captureMode="local"
        fieldLabels={{ email: 'Email address' }}
        onGoTo={vi.fn()}
        onGoToSchedule={vi.fn()}
        onGoToRules={vi.fn()}
        onGoToDestinations={vi.fn()}
        onGoToDesign={vi.fn()}
        onEditDesign={vi.fn()}
        onPreview={vi.fn()}
        onPublish={vi.fn().mockResolvedValue(undefined)}
      />,
    );

    await userEvent.click(screen.getByRole('button', { name: 'Review & publish' }));
    const dialog = await screen.findByRole('dialog');
    expect(within(dialog).getByRole('heading', { name: 'Changes since live' })).toBeVisible();
    expect(within(dialog).getByText('Look & colors')).toBeVisible();
    expect(within(dialog).getByText('Display rules (Audience)')).toBeVisible();
  });
});
