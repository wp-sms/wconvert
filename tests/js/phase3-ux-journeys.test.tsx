import { createRef, useState } from 'react';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import LABELS_FIXTURE from '../fixtures/template-labels.json';
import { Tabs } from '../../resources/admin/src/components/ui/tabs';
import { BuilderHeader } from '../../resources/admin/src/builder/BuilderHeader';
import { ReadinessDialog } from '../../resources/admin/src/builder/ReadinessDialog';
import { Tokens, TokenField } from '../../resources/admin/src/builder/Tokens';
import { JourneyEditor } from '../../resources/admin/src/builder/JourneyEditor';
import { JourneyTest } from '../../resources/admin/src/builder/JourneyTest';
import SampleVisit from '../../resources/admin/src/builder/rules/SampleVisit';
import { AdminDialog, AdminDialogContent } from '../../resources/admin/src/shell/AdminDialog';
import { ConfirmDialog } from '../../resources/admin/src/shell/ConfirmDialog';
import { EventTable } from '../../resources/admin/src/leads/EventTable';
import { LeadDetail } from '../../resources/admin/src/leads/LeadDetail';
import { GettingStarted } from '../../resources/admin/src/optins/GettingStarted';
import { checklistOf } from '../../resources/admin/src/optins/checklist';
import { editorHref, routeFrom } from '../../resources/admin/src/nav';
import { ready } from '../../resources/admin/src/shell/loadable';
import type { Template } from '@renderer/types';
import type { TemplateLabels } from '../../resources/admin/src/templates/api';
import { CAPTURE_OUTCOME } from './support/outcomes';
import { ruleTypes } from './support/rule-types';
import { freeDesign } from './support/designs';

const LABELS = LABELS_FIXTURE as unknown as TemplateLabels;
const FORM_DESIGN = freeDesign('centred-card');
const LINK_DESIGN = freeDesign('offer-panel');

describe('Phase 3 UX Journeys regressions', () => {
  it('WC-007: folds Save draft, Preview, Undo/Redo, and Canvas/Flow into Campaign actions on narrow screens', async () => {
    const onSave = vi.fn();
    const onPreview = vi.fn();
    const onToggleMobileView = vi.fn();
    render(
      <Tabs value="edit">
        <BuilderHeader
          backRef={createRef()}
          destinationsTabRef={createRef()}
          previewButtonRef={createRef()}
          campaignActionsRef={createRef()}
          name="Spring Offer"
          onNameChange={vi.fn()}
          busy={false}
          publishing={false}
          dirty
          imported={false}
          unpublishedChanges={false}
          saved={false}
          deletedAt={null}
          publishedAt="2026-10-01 10:00:00"
          suspended={null}
          goalLabel="Grow my email list"
          blockedTabs={new Set()}
          attentionId="att"
          small
          mobileView="edit"
          onToggleMobileView={onToggleMobileView}
          hasEntry
          hasTemplate
          sitePreview={null}
          history={{ labels: { undo: 'Undo change', redo: 'Redo change' }, canUndo: true, canRedo: false, undo: vi.fn(), redo: vi.fn() }}
          onLeave={vi.fn()}
          onPreview={onPreview}
          onSave={onSave}
          onPreloadRules={vi.fn()}
          onPreloadDestinations={vi.fn()}
          onImport={vi.fn()}
          onExport={vi.fn()}
          onOpenDetails={vi.fn()}
          canUnpublish
          onUnpublish={vi.fn()}
          readiness={<button type="button">Review &amp; publish</button>}
        />
      </Tabs>,
    );

    // Row 1 keeps only Back, name, primary CTA and ⋯ (no standalone Preview or Save draft buttons).
    expect(screen.queryByRole('button', { name: 'Preview' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Save draft' })).toBeNull();

    await userEvent.click(screen.getByRole('button', { name: 'Campaign actions' }));
    expect(screen.getByRole('menuitem', { name: 'Save draft' })).toBeEnabled();
    expect(screen.getByRole('menuitem', { name: 'Preview' })).toBeEnabled();
    expect(screen.getByRole('menuitem', { name: 'Switch to Flow view' })).toBeEnabled();
    expect(screen.getByRole('menuitem', { name: 'Unpublish' })).toBeEnabled();

    await userEvent.click(screen.getByRole('menuitem', { name: 'Switch to Flow view' }));
    expect(onToggleMobileView).toHaveBeenCalledOnce();
  });

  it('WC-008: omits warning icon and count from Next buttons and deep-links Checklist Step 2 into Review & publish', async () => {
    const onGo = vi.fn();
    const issues = [{ key: 'policy', tab: 'edit' as const, blocks: false, said: 'No Privacy Policy page selected.', go: { to: 'edit-design' as const } }];
    const { rerender } = render(
      <ReadinessDialog
        next={{ label: 'Next: Display rules', onGo }}
        issues={issues}
        optinId="01JQ00000000000000000000AA"
        optin={{ published_at: null, deleted_at: null, suspended: null, has_unpublished_changes: false }}
        dirty={false}
        busy={false}
        goal={ready({ id: 'g', label: 'Grow my email list', description: '', outcome: CAPTURE_OUTCOME, headline_kind: 'conversion', headline_label: 'Conversions', rate_label: 'Rate', tier: 'free', availability: 'ready' })}
        goalId="g"
        rules={{ display_rules: { audience: { mode: 'everyone' }, opening: { mode: 'immediate' } }, targeting: {}, frequency: {}, schedule: {}, priority: 0 }}
        vocabulary={ruleTypes()}
        displayType="popup"
        bound={[]}
        template={FORM_DESIGN}
        destinations={[]}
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

    const nextButton = screen.getByRole('button', { name: 'Next: Display rules' });
    expect(nextButton.querySelector('svg')).toBeNull();

    // Deep-link round-trip and initialOpen on ReadinessDialog.
    const href = editorHref('01JQ00000000000000000000AA', '#optins', undefined, { review: true });
    expect(routeFrom(href)).toMatchObject({ editId: '01JQ00000000000000000000AA', editorReview: true });

    const onReview = vi.fn();
    const checklist = checklistOf([
      { id: '01JQ00000000000000000000AA', name: 'Draft', goal: 'grow_email_list', parent_id: null, published_at: null, deleted_at: null, has_unpublished_changes: false, suspended: null, arms: [], occasion: null, display_type: 'popup', starts_at: null, ends_at: null },
    ], { first_publish: null, first_impression: null, first_conversion: null }, () => false);
    const step2 = render(<GettingStarted checklist={checklist} onEdit={vi.fn()} onReview={onReview} onHide={vi.fn()} />);
    await userEvent.click(within(step2.container).getByRole('button', { name: 'Review & publish' }));
    expect(onReview).toHaveBeenCalledExactlyOnceWith('01JQ00000000000000000000AA');
    step2.unmount();

    rerender(
      <ReadinessDialog
        initialOpen
        issues={issues}
        optinId="01JQ00000000000000000000AA"
        optin={{ published_at: null, deleted_at: null, suspended: null, has_unpublished_changes: false }}
        dirty={false}
        busy={false}
        goal={ready({ id: 'g', label: 'Grow my email list', description: '', outcome: CAPTURE_OUTCOME, headline_kind: 'conversion', headline_label: 'Conversions', rate_label: 'Rate', tier: 'free', availability: 'ready' })}
        goalId="g"
        rules={{ display_rules: { audience: { mode: 'everyone' }, opening: { mode: 'immediate' } }, targeting: {}, frequency: {}, schedule: {}, priority: 0 }}
        vocabulary={ruleTypes()}
        displayType="popup"
        bound={[]}
        template={FORM_DESIGN}
        destinations={[]}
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
    expect(await screen.findByRole('dialog')).toBeInTheDocument();
  });

  it('WC-011: labels wordmark as Brand name, hides duplicate On this screen chips on Canvas, and shows desktop Goal + Unpublish', async () => {
    expect(LABELS.roles.wordmark).toBe('Brand name');
    expect(LABELS.roles.wordmark).not.toBe(LABELS.placeholders.name);

    const onOpenDetails = vi.fn();
    const onUnpublish = vi.fn();
    const header = render(
      <Tabs value="edit">
        <BuilderHeader
          backRef={createRef()}
          destinationsTabRef={createRef()}
          previewButtonRef={createRef()}
          campaignActionsRef={createRef()}
          name="Live Offer"
          onNameChange={vi.fn()}
          busy={false}
          publishing={false}
          dirty={false}
          imported={false}
          unpublishedChanges={false}
          saved={false}
          deletedAt={null}
          publishedAt="2026-10-01 10:00:00"
          suspended={null}
          goalLabel="Grow my email list"
          blockedTabs={new Set()}
          attentionId="att2"
          small={false}
          hasEntry
          hasTemplate
          sitePreview={null}
          history={{ labels: { undo: 'Undo', redo: 'Redo' }, canUndo: false, canRedo: false, undo: vi.fn(), redo: vi.fn() }}
          onLeave={vi.fn()}
          onPreview={vi.fn()}
          onSave={vi.fn()}
          onPreloadRules={vi.fn()}
          onPreloadDestinations={vi.fn()}
          onImport={vi.fn()}
          onExport={vi.fn()}
          onOpenDetails={onOpenDetails}
          canUnpublish
          onUnpublish={onUnpublish}
          readiness={<button type="button">Review &amp; publish</button>}
        />
      </Tabs>,
    );
    await userEvent.click(within(header.container).getByRole('button', { name: 'Grow my email list' }));
    expect(onOpenDetails).toHaveBeenCalledOnce();
    await userEvent.click(within(header.container).getByRole('button', { name: 'Campaign actions' }));
    await userEvent.click(screen.getByRole('menuitem', { name: 'Unpublish' }));
    expect(onUnpublish).toHaveBeenCalledOnce();
    header.unmount();

    render(
      <JourneyEditor
        embedded
        displayType="popup"
        labels={LABELS}
        tree={FORM_DESIGN.tree}
        tokens={FORM_DESIGN.tokens}
        step={0}
        onChange={vi.fn()}
        onSelect={vi.fn()}
        onSelectElement={vi.fn()}
        editorCanvas={<div>Canvas</div>}
      />,
    );
    expect(screen.queryByRole('heading', { name: 'On this screen' })).toBeNull();
    expect(screen.getByRole('textbox', { name: 'Screen name' })).toBeInTheDocument();
  });

  it('WC-013: keeps Persian names start-aligned with <bdi>, wraps URLs cleanly, and supports single/bulk row selection', async () => {
    const onToggleSelect = vi.fn();
    const onToggleAll = vi.fn();
    const lead = {
      id: '01J0000000AAAAAAAAAAAAAAAA',
      optin_id: 'OPTIN1',
      email: 'mina@example.com',
      phone: null,
      fields: { name: 'مینا حسینی', page_url: 'https://example.com/very-long-blog-post-slug-for-testing/' },
      created_at: '2026-08-01 09:30:00',
    };
    const table = render(
      <EventTable
        leads={[lead]}
        nameOf={() => 'Newsletter'}
        returnTo="#leads"
        onOpen={vi.fn()}
        selected={new Set()}
        onToggleSelect={onToggleSelect}
        onToggleAll={onToggleAll}
      />,
    );
    const bdi = table.container.querySelector('bdi');
    expect(bdi?.textContent).toBe('مینا حسینی');
    expect(bdi?.parentElement).toHaveClass('text-start');
    expect(bdi?.parentElement).not.toHaveAttribute('dir', 'auto');

    await userEvent.click(screen.getByRole('checkbox', { name: 'Select submission from مینا حسینی' }));
    expect(onToggleSelect).toHaveBeenCalledExactlyOnceWith(lead.id);
    table.unmount();

    const onDelete = vi.fn();
    const onErase = vi.fn();
    render(
      <AdminDialog open onOpenChange={vi.fn()}>
        <AdminDialogContent>
          <LeadDetail
            lead={lead}
            campaign="Newsletter"
            returnTo="#leads"
            closes
            onBack={vi.fn()}
            onDelete={onDelete}
            onErase={onErase}
          />
        </AdminDialogContent>
      </AdminDialog>,
    );
    const pageUrl = screen.getByText(lead.fields.page_url);
    expect(pageUrl).toHaveClass('[overflow-wrap:anywhere]');
    expect(pageUrl).not.toHaveClass('break-all');
    await userEvent.click(screen.getByRole('button', { name: 'Delete this submission' }));
    expect(onDelete).toHaveBeenCalledExactlyOnceWith(lead);
    expect(onErase).not.toHaveBeenCalled();
  });

  it('WC-014: offers Save draft & leave + destructive Discard changes and reflects dirty state in Preview footers', async () => {
    const onConfirm = vi.fn();
    const onSecondary = vi.fn();
    const dialog = render(
      <ConfirmDialog
        open
        onOpenChange={vi.fn()}
        title="Leave without saving?"
        description="Unsaved changes are lost unless you save the draft first."
        confirmLabel="Save draft & leave"
        cancelLabel="Keep editing"
        secondaryLabel="Discard changes"
        secondaryVariant="destructive"
        onSecondary={onSecondary}
        onConfirm={onConfirm}
      />,
    );
    const discard = screen.getByRole('button', { name: 'Discard changes' });
    expect(discard).toHaveAttribute('data-variant', 'destructive');
    await userEvent.click(screen.getByRole('button', { name: 'Save draft & leave' }));
    expect(onConfirm).toHaveBeenCalledOnce();
    dialog.unmount();

    const visitClean = render(
      <SampleVisit
        dirty={false}
        vocabulary={ruleTypes()}
        onClose={vi.fn()}
        value={{ display_rules: { audience: { mode: 'everyone' }, opening: { mode: 'immediate' } }, targeting: {}, frequency: {}, schedule: {}, priority: 0 }}
      />,
    );
    expect(screen.getByText('Previewing current draft. Nothing opens on your site.')).toBeVisible();
    visitClean.unmount();

    const visitDirty = render(
      <SampleVisit
        dirty
        vocabulary={ruleTypes()}
        onClose={vi.fn()}
        value={{ display_rules: { audience: { mode: 'everyone' }, opening: { mode: 'immediate' } }, targeting: {}, frequency: {}, schedule: {}, priority: 0 }}
      />,
    );
    expect(screen.getByText('Previewing unsaved changes. Nothing opens on your site.')).toBeVisible();
    visitDirty.unmount();

    const journeyClean = render(<JourneyTest dirty={false} template={FORM_DESIGN} onEdit={vi.fn()} onClose={vi.fn()} />);
    expect(screen.getByText('Previewing current draft.')).toBeVisible();
    journeyClean.unmount();

    render(<JourneyTest dirty template={FORM_DESIGN} onEdit={vi.fn()} onClose={vi.fn()} />);
    expect(screen.getByText('Previewing unsaved changes.')).toBeVisible();
  });

  it('WC-015: filters Look colors by format & form presence, folds secondary colors, and renders heading-leading presets', () => {
    function LookHarness({ template, displayType }: { template: Template; displayType: string }) {
      const [openToken, setOpenToken] = useState<string | null>(null);
      return (
        <Tokens
          template={template}
          labels={LABELS}
          displayType={displayType}
          design={template.tokens}
          openToken={openToken}
          onOpenToken={setOpenToken}
          onChange={vi.fn()}
          onError={vi.fn()}
        />
      );
    }

    const inlineOffer = render(<LookHarness template={LINK_DESIGN} displayType="inline" />);
    expect(screen.queryByRole('button', { name: /Choose a color for Backdrop/ })).toBeNull();
    expect(screen.queryByRole('button', { name: /Choose a color for Field background/ })).toBeNull();
    expect(screen.getByRole('button', { name: /Choose a color for Background/ })).toBeVisible();
    expect(screen.getByText('More colors')).toBeInTheDocument();
    inlineOffer.unmount();

    render(
      <TokenField
        simple
        label="Heading line spacing"
        token="heading-leading"
        labels={LABELS}
        value=""
        fallback="1.12"
        standard="1.12"
        design="1.12"
        open={false}
        onOpenChange={vi.fn()}
        onChange={vi.fn()}
      />,
    );
    const select = screen.getByRole('combobox', { name: 'Heading line spacing' });
    expect(within(select).getAllByRole('option').map((option) => option.textContent)).toEqual(['Tight', 'Normal', 'Relaxed']);
  });
});
