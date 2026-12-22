import { Suspense, useCallback, useEffect, useRef, useState } from 'react';
import { __ } from '@wordpress/i18n';
import { Plus, TriangleAlert } from 'lucide-react';
import { GoalScreen, OptinBuilder } from './builder/lazy';
import { ChunkBoundary } from './shell/ChunkBoundary';
import { OptinList } from './optins/OptinList';
import { AnalyticsSection, LeadsSection, OccasionSection, SendingIssuesSection, SettingsSection } from './sections';
import { destinationsAfter } from './destinations/api';
import { issueCount } from './destinations/issueCount';
import { Badge } from './components/ui/badge';
import { Button } from './components/ui/button';
import { BackLink } from './shell/BuilderSkeleton';
import { PageBack } from './shell/PageActions';
import { Shell } from './shell/Shell';
import { createHref, editorHref, hashFor, leadsHref, occasionHref, optinsHref, reportHref, sendingIssuesHref, takeDesignLink } from './nav';
import { ImportOccasionMenu } from './occasions/ImportOccasion';
import type { OccasionNotice } from './occasions/api';
import { useAdminNavigation, type EditingState } from './hooks/useAdminNavigation';
import { ConfirmDialog } from './shell/ConfirmDialog';
import { RegionSkeleton } from './shell/RegionSkeleton';
import { extraPageFor, registerPage } from './extraPages';
import { HELP_PAGE } from './help/page';
import { PRO_PAGE } from './showcase/page';
import { markSubmenuCurrent } from './shell/menuHighlight';
import { canAdminister } from './settings';

// Free's own registered pages (ADR 0144, ADR 0194). Here rather than in
// `main.tsx`, so Pro's entry, which imports this app and not free's entry,
// resolves the routes cleanly too.
registerPage(HELP_PAGE);
registerPage(PRO_PAGE);

/**
 * The WConvert admin screen.
 *
 * **One section at a time, and the builder replaces even the tabs.** The
 * builder is a place a merchant sits down with; everything else is a list or a
 * report they read in passing, and the two do not belong on one page. That
 * distinction was always the design — what was missing until #62 is the nav
 * the v1 map decided ("conventional nav in v1"), without which the four
 * reading screens were one scroll and the create flow sat permanently on top
 * of them.
 *
 * Creating an Optin still lands IN the builder, which is what the goal-first
 * flow has always described: pick a [[Goal]], pick a [[Playbook]] under it,
 * land in an editor holding a prefilled Optin. What changed is where that flow
 * starts from — a button on the Optin list rather than the top of every visit.
 *
 * **The frame is WConvert's as of ADR 0035** and the hash router underneath it
 * extends #62 with addressable reading state and guarded editor routes. `nav.ts` was always the load-bearing half of that
 * ticket; the `nav-tab` strip it fed was scaffolding, and {@see Shell} is what
 * replaced it.
 */
export function App() {
  const navigation = useAdminNavigation();
  const { route, navigate, onEditingStateChange } = navigation;
  const isAdmin = canAdminister();
  const section = !isAdmin && route.section === 'settings' ? 'optins' : route.section;
  const leadsView = !isAdmin && route.leadsView === 'issues' ? undefined : route.leadsView;
  const [campaignBusy, setCampaignBusy] = useState(false);
  // Null until the list is in, so the header's occasion menu never flashes on an empty site.
  const [campaignsEmpty, setCampaignsEmpty] = useState<boolean | null>(null);
  const [occasionsCount, setOccasionsCount] = useState<number | null>(null);
  const campaignBusyRef = useRef(false);
  const onCampaignEditingStateChange = useCallback((state: EditingState) => {
    campaignBusyRef.current = state.busy;
    setCampaignBusy(state.busy);
    onEditingStateChange(state);
  }, [onEditingStateChange]);
  const creating = route.creating;
  // "Use this template" on wconvert.io lands here once, then becomes a route.
  useEffect(() => {
    const design = takeDesignLink();
    if (design) navigate(createHref({ design }));
  }, [navigate]);
  const startCreating = () => { if (!campaignBusyRef.current) navigate(createHref()); };
  // What a copy or an import did, shown where it is about (GUIDELINES §8).
  const [notice, setNotice] = useState<OccasionNotice | null>(null);
  const [listVersion, setListVersion] = useState(0);
  useEffect(() => {
    setNotice((current) => current && (current.kind === 'copy'
      ? route.occasionId === current.occasion
      : section === 'optins' && route.occasionId === undefined && !creating && route.editId === undefined) ? current : null);
  }, [navigation.hash]); // eslint-disable-line react-hooks/exhaustive-deps -- a notice outlives renders, not navigation.
  const [sendingCount, setSendingCount] = useState<number | null>(null);
  const [sendingRefresh, setSendingRefresh] = useState(0);
  useEffect(() => {
    if (!isAdmin || section !== 'leads' || leadsView === 'issues') return;
    let active = true;
    setSendingCount(null);
    void destinationsAfter(sendingRefresh).then((data) => { if (active) setSendingCount(issueCount(data)); }).catch(() => { if (active) setSendingCount(null); });
    return () => { active = false; };
  }, [isAdmin, section, leadsView, sendingRefresh]);

  // wp-admin's WConvert submenu names every section (ADR 0176); all are one
  // page, so the current one is marked here from the hash. Help marks itself.
  useEffect(() => {
    if (section === 'optins' || route.editId !== undefined || route.occasionId !== undefined || extraPageFor(navigation.hash)) return undefined;
    return markSubmenuCurrent(section);
  }, [section, route.editId, route.occasionId, navigation.hash]);

  const createButton = (
    <Button variant="brand" disabled={campaignBusy} onClick={startCreating}>
      <Plus aria-hidden="true" />
      {__('Create campaign', 'wconvert')}
    </Button>
  );

  // A page another bundle registered (`extraPages`): the frame, no tab
  // current, and the page — reached by its hash, never by a tab.
  const page = extraPageFor(navigation.hash);
  // Move focus to the incoming section/page heading on top-level SPA route changes
  // (never on initial mount and never on intra-section parameter changes).
  const topRoute = route.editId !== undefined
    ? `edit:${route.editId}`
    : route.occasionId !== undefined
      ? `occasion:${route.occasionId}`
      : page && (isAdmin || page.id === 'help')
        ? `page:${page.id}`
        : `section:${section}:${creating ? 'create' : section === 'leads' && leadsView === 'issues' ? 'issues' : 'main'}`;
  const lastTopRoute = useRef(topRoute);
  const focusTick = useRef(0);
  if (lastTopRoute.current !== topRoute) {
    lastTopRoute.current = topRoute;
    focusTick.current += 1;
  }
  const focusHeadingKey = focusTick.current;

  // Navigation keeps the editor mounted while unsaved changes await a decision.
  // Its accepted route changes only after the merchant discards or saves them.
  if (route.editId !== undefined) {
    return <>
      <OptinBuilder key={navigation.hash} id={route.editId} initialTab={route.editorTab} initialReview={route.editorReview}
        backLabel={route.returnTo.startsWith('#analytics') ? __('Back to analytics', 'wconvert')
          : route.returnTo.startsWith('#leads') ? __('Back to leads', 'wconvert') : __('Back to campaigns', 'wconvert')}
        onEditingStateChange={navigation.onEditingStateChange}
        onCreated={(createdId) => navigate(editorHref(createdId, route.returnTo))}
        onClose={() => navigate(route.returnTo)} />
      <ConfirmDialog open={navigation.pending} onOpenChange={(open) => { if (!open && !navigation.saving) navigation.stay(); }}
        title={__('Leave without saving?', 'wconvert')}
        description={__('Unsaved changes are lost unless you save the draft first. The published version stays as it is.', 'wconvert')}
        confirmLabel={navigation.saving ? __('Saving…', 'wconvert') : navigation.canSave ? __('Save draft & leave', 'wconvert') : __('Discard changes', 'wconvert')}
        variant={navigation.canSave ? 'default' : 'destructive'}
        confirmDisabled={navigation.saving}
        keepOpenOnConfirm={navigation.canSave}
        cancelLabel={__('Keep editing', 'wconvert')}
        secondaryLabel={navigation.canSave ? __('Discard changes', 'wconvert') : undefined}
        secondaryVariant="destructive"
        secondaryDisabled={navigation.saving}
        onSecondary={navigation.canSave ? navigation.discard : undefined}
        onConfirm={navigation.canSave ? navigation.saveAndLeave : navigation.discard}
        returnFocusTo={navigation.returnFocusTo} />
    </>;
  }

  if (route.occasionId !== undefined) {
    return <OccasionSection key={route.occasionId} id={route.occasionId}
      notice={notice?.kind === 'copy' && notice.occasion === route.occasionId ? notice : null}
      onNotice={setNotice} onDismissNotice={() => setNotice(null)} navigate={navigate}
      onEdit={(id) => navigation.requestNavigation(editorHref(id, navigation.hash))} />;
  }

  if (page && (isAdmin || page.id === 'help')) {
    return (
      <Shell page={page} focusHeadingKey={focusHeadingKey}>
        <ChunkBoundary>
          <Suspense fallback={page.skeleton ? <page.skeleton /> : <RegionSkeleton label={page.title} lines={5} />}>
            <page.Component />
          </Suspense>
        </ChunkBoundary>
      </Shell>
    );
  }

  return (
    <Shell section={section} focusHeadingKey={focusHeadingKey} hidePageHeading={section === 'optins' && creating}
      // Leads opens straight on its submissions, with no subtitle above the table (ADR 0091).
      hideDescription={section === 'leads'}
      pageTitle={section === 'leads' && leadsView === 'issues' ? __('Sending issues', 'wconvert') : undefined}
      // An empty list carries its own Create button; one primary action per screen.
      actions={section === 'optins' && !creating ? <>
        {/* Import is here even before the site has an occasion (#280), but
            not before its first campaign: a new site's only door is the
            getting-started card (ADR 0176). */}
        {campaignsEmpty === false && <ImportOccasionMenu disabled={campaignBusy} prominent={occasionsCount === 0} onImported={(imported) => { setNotice(imported); setListVersion((n) => n + 1); }}
          onCreated={(occasion) => navigate(occasionHref(occasion))} />}
        {!campaignsEmpty && createButton}
      </> : isAdmin && section === 'leads' && leadsView !== 'issues' && sendingCount !== null && sendingCount > 0
        // The count is destinations with a known problem, not undelivered
        // submissions; the amber badge is the shared "held back" colour.
        ? <Button asChild variant="outline"><a href={sendingIssuesHref()}>
          <TriangleAlert aria-hidden="true" />{__('Sending issues', 'wconvert')}
          <Badge variant="warning" className="tabular-nums">{sendingCount}</Badge>
        </a></Button>
        : undefined}>
      {section === 'leads' && leadsView === 'issues' && <PageBack href={leadsHref(route.leads)}>{__('Back to leads', 'wconvert')}</PageBack>}
      {/* A backstop: each chunk Campaigns loads has its own boundary (a
          thumbnail falls back to its box), but nothing here may blank the admin. */}
      {section === 'optins' && <ChunkBoundary>
        <OptinsSection
          key={listVersion}
          creating={creating}
          design={route.design}
          occasion={route.occasion}
          notice={notice?.kind === 'import' ? notice : null}
          onDismissNotice={() => setNotice(null)}
          onOccasionChange={(occasion) => navigate(optinsHref({ occasion }))}
          onOpenOccasion={(occasion) => navigate(occasionHref(occasion))}
          onCreateInOccasion={(occasion) => { if (!campaignBusyRef.current) navigate(createHref({ occasion })); }}
          onEditingStateChange={onCampaignEditingStateChange}
          onCreate={startCreating}
          onEmptyChange={setCampaignsEmpty}
          onOccasionsCountChange={setOccasionsCount}
          onCancelCreate={() => navigate(optinsHref({ occasion: route.occasion }))}
          // A new campaign's editor returns to the list, never back into creation.
          onEdit={(id) => navigation.requestNavigation(editorHref(id, creating ? hashFor('optins') : navigation.hash || hashFor('optins')))}
          onReview={(id) => navigation.requestNavigation(editorHref(id, creating ? hashFor('optins') : navigation.hash || hashFor('optins'), undefined, { review: true }))}
        />
      </ChunkBoundary>}
      {section === 'analytics' && <AnalyticsSection query={route.report} onQueryChange={(query) => navigate(reportHref(query))} />}
      {section === 'leads' && <>
        {leadsView === 'issues' ? <SendingIssuesSection mode="issues" onIssueCount={setSendingCount} onEditingStateChange={navigation.onEditingStateChange} /> : <LeadsSection query={route.leads} onRefresh={() => setSendingRefresh((value) => value + 1)} onQueryChange={(query) => navigate(leadsHref(query))} />}
      </>}
      {section === 'settings' && isAdmin && <SettingsSection group={route.settingsGroup} destinationId={route.destinationId} onEditingStateChange={navigation.onEditingStateChange} />}
      <ConfirmDialog open={navigation.pending} onOpenChange={(open) => { if (!open) navigation.stay(); }}
        title={__('Leave without saving?', 'wconvert')} description={__('Unsaved changes are lost. What you saved stays as it is.', 'wconvert')}
        confirmLabel={__('Discard changes', 'wconvert')} variant="destructive" cancelLabel={__('Keep editing', 'wconvert')}
        onConfirm={navigation.discard} returnFocusTo={navigation.returnFocusTo} />
    </Shell>
  );
}

/**
 * The Optin list, with creation behind the button that starts it.
 *
 * **Not two doors into creation.** {@see OptinList} says in as many words that
 * it does not create an Optin, because a second door skipping the [[Goal]]
 * registry is the drift the registry exists to stop (ADR 0026). This keeps
 * that: the button opens the same goal-first flow, and the only thing it
 * changes is that the flow is not already open.
 *
 * The button itself now lives in the page header — a screen's primary action
 * beside the screen's name, rather than floating above the table it does not
 * act on.
 */
function OptinsSection({
  creating,
  design,
  occasion,
  notice,
  onDismissNotice,
  onOccasionChange,
  onOpenOccasion,
  onCreateInOccasion,
  onEditingStateChange,
  onCreate,
  onEmptyChange,
  onOccasionsCountChange,
  onCancelCreate,
  onEdit,
  onReview,
}: {
  creating: boolean;
  design?: string;
  /** The list's Occasion filter, and the occasion a new campaign is created into. */
  occasion?: string;
  notice: OccasionNotice | null;
  onDismissNotice: () => void;
  onOccasionChange: (occasion?: string) => void;
  onOpenOccasion: (occasion: string) => void;
  onCreateInOccasion: (occasion: string) => void;
  onEditingStateChange: (state: EditingState) => void;
  onCreate: () => void;
  onEmptyChange: (empty: boolean | null) => void;
  onOccasionsCountChange: (count: number | null) => void;
  onCancelCreate: () => void;
  onEdit: (id: string) => void;
  onReview: (id: string) => void;
}) {
  const onListBusyChange = useCallback((busy: boolean) => onEditingStateChange({ dirty: false, busy }), [onEditingStateChange]);
  if (creating) {
    return <CreationFlow occasion={occasion} design={design} onCancel={onCancelCreate} onEdit={onEdit} onEditingStateChange={onEditingStateChange} />;
  }

  /*
   * `onCreate` is the SAME door the page header opens, handed down so the
   * empty state can carry it. An empty screen whose only way forward is a
   * button in a band the merchant has already read past is an empty screen
   * with a dead end in it (ADR 0039).
   */
  return (
    <div className="flex flex-col gap-5">
      <OptinList onEdit={onEdit} onReview={onReview} onCreate={onCreate} onBusyChange={onListBusyChange} onEmptyChange={onEmptyChange}
        onOccasionsCountChange={onOccasionsCountChange}
        occasion={occasion} notice={notice} onDismissNotice={onDismissNotice} onOccasionChange={onOccasionChange}
        onOpenOccasion={onOpenOccasion} onCreateInOccasion={onCreateInOccasion} />
    </div>
  );
}

/** Owns creation's temporary navigation guard until the editor takes over. */
function CreationFlow({ occasion, design, onCancel, onEdit, onEditingStateChange }: {
  occasion?: string;
  design?: string;
  onCancel: () => void;
  onEdit: (id: string) => void;
  onEditingStateChange: (state: EditingState) => void;
}) {
  const [busy, setBusy] = useState(false);
  const ownsGuard = useRef(true);
  useEffect(() => {
    ownsGuard.current = true;
    return () => { ownsGuard.current = false; };
  }, []);
  const onBusyChange = useCallback((next: boolean) => {
    if (!ownsGuard.current) return;
    setBusy(next);
    onEditingStateChange({ dirty: false, busy: next });
  }, [onEditingStateChange]);
  const leave = () => {
    if (busy) return;
    ownsGuard.current = false;
    onEditingStateChange({ dirty: false, busy: false });
    onCancel();
  };
  return <>
    <BackLink className="mb-4" onClose={leave} disabled={busy} />
    <GoalScreen occasion={occasion} design={design} onBusyChange={onBusyChange} onCheckOptins={leave} onCreated={(id) => {
      // Release before navigating; a late child cleanup must not overwrite
      // the newly mounted editor's dirty/busy state.
      ownsGuard.current = false;
      onEditingStateChange({ dirty: false, busy: false });
      onCancel();
      onEdit(id);
    }} />
  </>;
}
