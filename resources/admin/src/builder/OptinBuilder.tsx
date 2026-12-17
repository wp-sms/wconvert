import { CampaignPreviewDeadline } from './PreviewDeadline';
import { CampaignAnalytics } from '../analyticsIntegration';
import { CampaignOccasion } from '../occasions/CampaignOccasion';
import { useCompactEditor } from '../hooks/useCompactEditor';
import { DropdownMenu, DropdownMenuTrigger, DropdownMenuContent, DropdownMenuItem } from '../components/ui/dropdown-menu';
import { RowsSkeleton } from '../shell/RowsSkeleton';
import { BlockInspector } from './BlockInspector';
import { JourneyEditor } from './JourneyEditor';
import { ProductActivityReport } from '../stats/ProductActivityReport';
import { JourneyReport } from '../stats/JourneyReport';
import { referencedJourney, submissionScreen } from './structure/journey';
import { isResultFirst } from '../../../loader/src/journey-mode';
import type { JourneyRepair } from './structure/journeyReadiness';
import { contentLockDesignCompatible } from '../inlinePlacement';
import { draftPreviewUrl } from '../siteLinks';
import './editor.css';
import './preview-test.css';
import { Activity, Suspense, lazy, useCallback, useEffect, useId, useMemo, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import { __, _n, sprintf } from '@wordpress/i18n';
import {
  ArrowLeft,
  ArrowDownToLine,
  ArrowUpFromLine,
  Blocks,
  Eye,
  Info,
  MonitorPlay,
  MoreHorizontal,
  Redo2,
  Undo2,
} from 'lucide-react';
import { Button } from '../components/ui/button';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '../components/ui/tabs';
import { BackLink, BuilderSkeleton, useEditingFrame } from '../shell/BuilderSkeleton';
import { RegionSkeleton } from '../shell/RegionSkeleton';
import { Dialog } from '../components/ui/dialog';
import { PickerDialogBody } from '../discovery/PickerDialog';
import { ConfirmDialog } from '../shell/ConfirmDialog';
import { EmptyState } from '../shell/EmptyState';
import { PageAction } from '../shell/PageActions';
import { PageError, Region, RegionBody, RegionErrorState } from '../shell/Region';
import { LOADING, failed, messageOf, read, ready, type Loadable } from '../shell/loadable';
import { asksQuestionsIn } from './TemplateDesignDetail';
import { useTemplateTrees } from './useTemplateTrees';
import { CaptureModeChoice } from './CaptureModeChoice';
import { ReadinessDialog } from './ReadinessDialog';
import { notePublished, sitePublishedBefore } from './firstPublish';
import { captureModeOf, routedMode } from './captureMode';
import { campaignIssues, followIssue, type IssueRoutes } from './readiness/campaignIssues';
import { ForDevelopers } from '../optins/DetailsDialog';
import { CampaignSummary, HowItRuns, type CampaignResults, GoalLine } from '../optins/CampaignSummary';
import { campaignFacts, factAct, linksIn } from '../optins/campaignFacts';
import { CountsNothing } from './countsNothing';
import { CaptureRequest, CaptureSwitch, type CaptureChoice } from './CaptureSwitch';
import { CaptureChangeDialog } from './CaptureChangeDialog';
import { captureState, captureSwitch, convertCapture, type CaptureTarget, type Conversion } from './structure/captureConversion';
import { destinationsSaid } from './destinations';
import { capturedFields } from '../destinations/requirements';
import { fieldMappingsKept, hintIn, primaryMappings, type FieldMappings } from './destinations';
import { planFrom } from './rules/plan';
import { summarise, summaryOf, type DisplayRulesValue } from './rules/summaries';
import { ScopeStyle } from './ScopeStyle';
import { InlinePlacementSettings, inlinePlacementLabel, ContentLockPreview } from '../inlinePlacement';
import { inlinePlacementControls, type ContentLockPreviewState } from '../inlinePlacementSlots';
import { ReopenPreview, reopenControls } from '../reopenControls';
import { EditorCanvas, DeviceControls } from './EditorCanvas';
import { ScreenElements } from './BlockEditing';
import { formatWordOf, lookColors, lookSummary } from './EditTree';
import { Fullscreen } from './Fullscreen';
import { AdminDialog, AdminDialogBody, AdminDialogContent, AdminDialogFooter, AdminDialogHeader } from '../components/ui/admin-dialog';
import { Disclosure } from '../shell/Disclosure';
import { StatusBadge } from '../optins/StatusBadge';
import { draftHistoryLabels, type DraftSnapshot } from './structure/draftEditLabel';
import { canRedo, canUndo, historyOf, redo, remember, undo, type History } from './structure/history';
import { nearestTo, samePath } from './structure/tree';
import { convertingActOf } from './structure/guards';
import type { ConvertingAct } from './structure/catalogue';
import { listGoals, type GoalEntry } from '../goals/api';
import { CampaignThumbnail } from '../optins/designChunks';
import { offerableGoals } from '../goals/GoalCard';
import { countsNothing } from '../goals/countsNothing';
import { ChangeGoalDialog } from './ChangeGoalDialog';
import { slotsOf, type Path } from './panel';
import { validDraftInterestOptions } from './InterestOptions';
import {
  getOptin,
  getRules,
  saveOptin,
  type Frequency,
  type RuleVocabulary,
  type Targeting,
} from './api';
import { keyOf, pathOfKey, type Selection, type SlotKey } from './slots';
import {
  getTemplateTrees,
  listTemplates,
  prepareTemplate,
  type TemplateIndex,
  type TemplateIndexEntry,
  type TemplateEntry,
} from '../templates/api';
import { numbersByOptin, readDashboard, type OptinNumbers } from '../stats/api';
import { readDestinations, type Connection, type Destination, type DestinationsPayload } from '../destinations/api';
import { adminSettings, catalogConfigured } from '../settings';
import { readPrivacyGuidance } from '../privacy/api';
import { copiedConfig, createOptin, publishOptin, statusOf } from '../optins/api';
import { editorHref, reportHref } from '../nav';
import { BrandMark } from '../shell/Brand';
import type { EditingState } from '../hooks/useAdminNavigation';
import type { Template, Tokens as TokenBag } from '@renderer/types';
import { formatCount } from '../lib/format';

export interface OptinBuilderProps {
  readonly id: string;
  readonly onClose: () => void;
  readonly backLabel?: string;
  readonly initialTab?: 'rules';
  readonly onEditingStateChange?: (state: EditingState) => void;
  readonly onCreated?: (id: string) => void;
}

const TemplateTransferDialog = lazy(() => import('./TemplateTransferDialog'));
const SampleVisit = lazy(() => import('./rules/SampleVisit'));
const loadDisplayRules = () => import('./rules/DisplayRules');
const DisplayRules = lazy(() => loadDisplayRules().then((module) => ({ default: module.DisplayRules })));
const loadDestinationsEditor = () => import('./DestinationsEditor');
const DestinationsEditor = lazy(() => loadDestinationsEditor().then((module) => ({ default: module.DestinationsEditor })));
const loadSubmissionSettings = () => import('./SubmissionSettings');
const SubmissionSettings = lazy(() => loadSubmissionSettings().then((module) => ({ default: module.SubmissionSettings })));
const loadDesignSettings = () => import('./DesignSettings');
const DesignSettings = lazy(() => loadDesignSettings().then((module) => ({ default: module.DesignSettings })));
const loadTemplatePickerDialog = () => import('./TemplatePickerDialog');
const TemplatePickerDialog = lazy(() => loadTemplatePickerDialog().then((module) => ({ default: module.TemplatePickerDialog })));
const DevExport = lazy(() => import('./DevExport').then((module) => ({ default: module.DevExport })));
const PayloadMeter = lazy(() => import('./PayloadMeter').then((module) => ({ default: module.PayloadMeter })));

type Config = Record<string, unknown>;

type TabId = 'edit' | 'rules' | 'destinations';

type Width = 'own' | 'narrow';

const TYPES_INTO = new Set(['text', 'search', 'url', 'tel', 'email', 'password', 'number']);

function typesInto(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) {
    return false;
  }

  return (
    target.isContentEditable ||
    target instanceof HTMLTextAreaElement ||
    (target instanceof HTMLInputElement && TYPES_INTO.has(target.type))
  );
}

export function OptinBuilder({ id, onClose, backLabel, initialTab, onEditingStateChange, onCreated }: OptinBuilderProps) {
  const [name, setName] = useState('');
  const [config, setConfig] = useState<Config | null>(null);
  // The draft's Goal, which Undo restores with the design (ADR 0163), and the
  // one the row holds: a save sends the Goal only when the two differ.
  const [goal, setGoal] = useState<string | null>(null);
  const [savedGoal, setSavedGoal] = useState<string | null>(null);
  const [publishedAt, setPublishedAt] = useState<string | null>(null);
  const [analyticsParent, setAnalyticsParent] = useState<string | null>(null);
  const [canChangeGoal, setCanChangeGoal] = useState(true);
  const [unpublishedChanges, setUnpublishedChanges] = useState(false);
  const [publishing, setPublishing] = useState(false);

  const [suspended, setSuspended] = useState<string | null>(null);
  const [deletedAt, setDeletedAt] = useState<string | null>(null);
  const [vocabulary, setVocabulary] = useState<RuleVocabulary | null>(null);
  const [gallery, setGallery] = useState<TemplateIndex | null>(null);

  const [browsing, setBrowsing] = useState(false);
  const [pickerMounted, setPickerMounted] = useState(false);
  const browse = useRef<HTMLButtonElement>(null);
  const restoreBrowseFocus = useRef(false);
  useEffect(() => {
    if (browsing) setPickerMounted(true);
  }, [browsing]);

  const [fatal, setFatal] = useState<string | null>(null);
  // Bumped by Try again after a failed first read, so every read runs again.
  const [attempt, setAttempt] = useState(0);
  const attentionId = useId();
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const [saved, setSaved] = useState(false);
  const [baseline, setBaseline] = useState('');
  const dirty = config !== null && baseline !== JSON.stringify({ name, config, goal });
  useEffect(() => { onEditingStateChange?.({ dirty, busy }); }, [dirty, busy, onEditingStateChange]);
  const small = useCompactEditor(640);
  const sitePreview = draftPreviewUrl(id);
  const [editingResult, setEditingResult] = useState<string | undefined>();
  const [lockPreview, setLockPreview] = useState<ContentLockPreviewState>('locked');
  useEffect(() => {
    if (!browsing && !busy && restoreBrowseFocus.current) {
      restoreBrowseFocus.current = false;
      browse.current?.focus();
    }
  }, [browsing, busy]);
  const [details, setDetails] = useState(false);
  const [detailsLoaded, setDetailsLoaded] = useState(false);
  const detailsTrigger = useRef<HTMLButtonElement | null>(null);
  useEffect(() => {
    if (details) setDetailsLoaded(true);
  }, [details]);
  useEditingFrame();
  const [tab, setTab] = useState<TabId>(initialTab ?? 'edit');
  const [journeyVisited, setJourneyVisited] = useState(true);
  const previewReturnTab = useRef<TabId>('edit');
  const [previewFromRules, setPreviewFromRules] = useState(false);
  const [journeyTestRequest, setJourneyTestRequest] = useState(0);
  useEffect(() => { if (tab === 'edit') setJourneyVisited(true); }, [tab]);
  // Every tab opened in any way — a click, an issue's route, `?tab=rules` —
  // for this draft. Until the site's first publish, the header's primary
  // action leads to the tabs not yet seen before Review (ADR 0178).
  const [visitedTabs, setVisitedTabs] = useState<ReadonlySet<TabId>>(() => new Set([tab]));
  useEffect(() => { setVisitedTabs(visited => visited.has(tab) ? visited : new Set([...visited, tab])); }, [tab]);
  const [firstCampaign, setFirstCampaign] = useState(() => !sitePublishedBefore());
  const [journeyRepair, setJourneyRepair] = useState<(JourneyRepair & { serial: number }) | null>(null);
  const journeyRepairSerial = useRef(0);

  const [openToken, setOpenToken] = useState<string | null>(null);

  const [copiedLook, setCopiedLook] = useState<TokenBag | null>(null);
  const [step, setStep] = useState(0);
  const [width, setWidth] = useState<Width>('own');
  const [selection, setSelection] = useState<Selection | null>(null);
  // Which of the Edit tree's rows that are not a screen is open: the Look, the
  // reopen button or the locked content preview (ADR 0134). One value, so
  // opening one closes the others; null leaves the screen or element panel.
  const [openRow, setOpenRow] = useState<'look' | 'reopen' | 'lock' | null>(null);
  const lookOpen = openRow === 'look';
  // What the element panel's ⇄ swap said, announced in the tree's one live region.
  const [swapSaid, setSwapSaid] = useState<{ said: string; serial: number } | null>(null);

  const [stats, setStats] = useState<Loadable<OptinNumbers | null>>(LOADING);
  const [statsRead, setStatsRead] = useState(0);

  const [transfer, setTransfer] = useState<{ action: 'import' | 'export'; config: Config; name: string } | null>(null);
  const [imported, setImported] = useState(false);
  const [past, setPast] = useState<History<DraftSnapshot> | null>(null);

  const [goals, setGoals] = useState<Loadable<GoalEntry[]>>(LOADING);

  const [changingGoal, setChangingGoal] = useState(false);
  // Campaign actions (⋯). Change goal opens from Campaign details, reached through it, so focus returns here (ADR 0136).
  const campaignActions = useRef<HTMLButtonElement>(null);

  const [siblingAct, setSiblingAct] = useState<ConvertingAct | null>(null);


  const [destinations, setDestinations] = useState<Loadable<DestinationsPayload>>(LOADING);
  /** A re-read that failed while routes were on screen: they stay, and this says so (ADR 0060). */
  const [destinationsStale, setDestinationsStale] = useState<string | null>(null);

  const [privacyGuidance, setPrivacyGuidance] = useState(false);

  const [focusRow, setFocusRow] = useState<{ path: Path } | null>(null);

  const [revealSection, setRevealSection] = useState<{ id: string; focus?: string } | null>(null);
  const [leaving, setLeaving] = useState(false);
  const back = useRef<HTMLButtonElement>(null);
  const destinationsTab = useRef<HTMLButtonElement>(null);
  const previewButton = useRef<HTMLButtonElement>(null);

  const coalescing = useRef<string | null>(null);

  const report = useCallback((cause: unknown) => setError(messageOf(cause)), []);

  const goalEntry: Loadable<GoalEntry | null> = useMemo(() => {
    if (goals.status === 'loading' || goal === null) {
      return LOADING;
    }

    return ready(goals.status === 'ready' ? (goals.data.find((each) => each.id === goal) ?? null) : null);
  }, [goals, goal]);

  const entryOfGoal = goalEntry.status === 'ready' ? goalEntry.data : null;

  const numbers = stats.status === 'ready' ? stats.data : null;
  const campaignStatus = statusOf({ published_at: publishedAt, deleted_at: deletedAt, suspended, has_unpublished_changes: unpublishedChanges });
  // A draft has no period; a read that answered nothing has none to name either.
  const detailResults: CampaignResults = publishedAt === null || (stats.status === 'ready' && numbers === null) ? { status: 'ready', days: 0 }
    : stats.status === 'loading' ? { status: 'loading' }
      : stats.status === 'failed' ? { status: 'failed', onRetry: () => setStatsRead((value) => value + 1) }
        : { status: 'ready', days: numbers!.days, result: { count: numbers!.report.headline, shown: numbers!.report.impressions, rate: numbers!.report.conversion_rate, label: entryOfGoal?.headline_label ?? numbers!.label, counted: !countsNothing(entryOfGoal?.outcome) } };

  const bound = Array.isArray(config?.destinations) ? (config.destinations as string[]) : [];

  const [displaySection, setDisplaySection] = useState<string>();
  const displayRules = {
    display_rules: planFrom(config?.display_rules),
    targeting: (config?.targeting ?? {}) as Targeting,
    frequency: (config?.frequency ?? {}) as Frequency,
    // **Two flat keys, read into one value.** They are stored beside
    // `frequency` and `priority` rather than nested, which is what
    // `PublishedProjection` ships and what `src/Optin/Schedule.php`
    // normalises; the object is this screen's shape for them, because one
    // control writing both is one patch and one undo step.
    schedule: {
      ...(typeof config?.starts_at === 'string' ? { starts_at: config.starts_at } : {}),
      ...(typeof config?.ends_at === 'string' ? { ends_at: config.ends_at } : {}),
    },
    priority: typeof config?.priority === 'number' ? config.priority : 0,
  };

  const displayPlan = displayRules.display_rules;
  const displayAxes = vocabulary && displayPlan ? summarise(displayRules, vocabulary) : null;
  const displaySummary = displayAxes
    ? `${summaryOf(displayAxes, 'who').text} · ${summaryOf(displayAxes, 'when').text}`
    : __('Review display rules', 'wconvert');
  const destinationNames = bound.map(id => read(destinations)?.destinations.find(item => item.id === id)?.label).filter((name): name is string => !!name);
  const captureMode = captureModeOf(config);
  const destinationSummary = captureMode === 'local' ? __('Keep in WConvert only', 'wconvert')
    : destinationNames.length === bound.length && bound.length > 0 ? destinationNames.join(' + ')
      : bound.length > 0 ? sprintf(/* translators: %s: how many destinations the campaign sends leads to. */ _n('%s connected destination', '%s connected destinations', bound.length, 'wconvert'), formatCount(bound.length))
        : __('No connected destinations', 'wconvert');

  const template = config?.template as Template | undefined;
  const templateId = typeof config?.template_id === 'string' ? config.template_id : undefined;
  const templates = gallery?.templates;

  // A message offers no act (ADR 0163): its design edits are a formless
  // design's, and nothing it does can stop it showing.
  const offered: ConvertingAct | null = template === undefined ? 'submit' : (convertingActOf(template.tree)[0] ?? null);
  const act: ConvertingAct = offered ?? 'click';

  // Results can stand alone, but an optional email signup after them is still
  // a marketing submission. Show the same explicit storage choice as email forms.
  const signupAt = template?.tree.submissions[0] ? submissionScreen(template.tree, template.tree.submissions[0].id) : -1;
  const captureOutcome = entryOfGoal?.outcome && act === 'match' && template && signupAt >= 0 && isResultFirst(template.tree)
    ? { ...entryOfGoal.outcome, audience_channel: 'email' }
    : entryOfGoal?.outcome;
  const readinessGoal = goalEntry.status === 'ready' && goalEntry.data && captureOutcome
    ? ready({ ...goalEntry.data, outcome: captureOutcome }) : goalEntry;

  const overlay = config === null || displayTypeOf(config, templates) !== 'inline';

  const { trees, want, failed: failedTrees, retry: retryTree } = useTemplateTrees(getTemplateTrees);

  useEffect(() => {
    if (templateId !== undefined) {
      want(templateId);
    }
  }, [templateId, want]);

  const entry = useMemo(
    () =>
      template === undefined || templates === undefined ? null : entryFor(template, templateId, templates),
    [template, templateId, templates],
  );

  // A draft started without a setup has no design yet; the library is the
  // first thing it needs, so it opens once rather than waiting to be found.
  const offeredLibrary = useRef<string | null>(null);
  useEffect(() => {
    if (config === null || gallery === null || config.template !== undefined || offeredLibrary.current === id) return;
    offeredLibrary.current = id;
    setBrowsing(true);
  }, [config, gallery, id]);

  const initializedCampaign = useRef<string | null>(null);
  useEffect(() => {
    if (!entry || initializedCampaign.current === id) return;
    initializedCampaign.current = id;
    setStep(entry.tree.graph ? Math.max(0, entry.tree.steps.findIndex(screen => screen.id === entry.tree.graph?.entry)) : 0);
  }, [entry, id]);

  useEffect(() => {
    getOptin(id)
      .then((optin) => {
        setName(optin.name);
        setConfig(optin.config);
        setBaseline(JSON.stringify({ name: optin.name, config: optin.config, goal: optin.goal }));
        setGoal(optin.goal);
        setSavedGoal(optin.goal);
        setPublishedAt(optin.published_at);
        setCanChangeGoal(optin.can_change_goal);
        setAnalyticsParent(optin.parent_id ?? null);
        setUnpublishedChanges(optin.has_unpublished_changes);
        setSuspended(optin.suspended);
        setDeletedAt(optin.deleted_at);
        setSiblingAct(optin.sibling_act);
      })
      .catch((cause: unknown) => setFatal(messageOf(cause)));
  }, [id, attempt]);

  useEffect(() => {
    getRules()
      .then(setVocabulary)
      .catch((cause: unknown) => setFatal(messageOf(cause)));
    listTemplates()
      .then(setGallery)
      .catch((cause: unknown) => setFatal(messageOf(cause)));
  }, [attempt]);

  const loadGoals = useCallback((fresh = false) => {
    setGoals(LOADING);
    (fresh && typeof listGoals.fresh === 'function' ? listGoals.fresh() : listGoals())
      .then((entries) => setGoals(ready(entries)))
      .catch((cause: unknown) => setGoals(failed(cause)));
  }, []);
  useEffect(() => { loadGoals(); }, [loadGoals]);

  const destinationRequest = useRef(0);
  const refreshDestinations = useCallback(() => {
    const request = ++destinationRequest.current;
    // A refresh keeps the routes on screen (ADR 0060): the Add picker refreshes
    // as it opens, and must not blank itself while the answer arrives. Only a
    // read with nothing to keep shows loading; a failed re-read keeps the
    // routes and reports itself beside them.
    setDestinations((current) => current.status === 'ready' ? current : LOADING);
    setDestinationsStale(null);
    void readDestinations()
      .then((payload) => { if (request === destinationRequest.current) setDestinations(ready(payload)); })
      .catch((cause: unknown) => {
        if (request !== destinationRequest.current) return;
        setDestinations((current) => current.status === 'ready' ? current : failed(cause));
        setDestinationsStale(messageOf(cause));
      });
  }, []);
  useEffect(() => {
    const requests = destinationRequest;
    refreshDestinations();
    return () => { requests.current++; };
  }, [refreshDestinations]);

  useEffect(() => {
    let active = true;
    void readPrivacyGuidance()
      .then(({ enabled }) => { if (active) setPrivacyGuidance(enabled); })
      // Guidance is additive. A failed preference read must not block editing
      // or publishing, and it must not guess that the merchant enabled it.
      .catch(() => undefined);
    return () => { active = false; };
  }, []);

  useEffect(() => {
    if (config === null) return;

    const key = coalescing.current;

    coalescing.current = null;

    const into = key === null ? null : { key, at: Date.now() };

    setPast((current) => {
      const snapshot = { name, config, goal };
      if (current === null) return historyOf(snapshot);
      if (current.present.name === name && current.present.config === config && current.present.goal === goal) return current;
      return remember(current, snapshot, into);
    });
  }, [name, config, goal]);

  useEffect(() => {
    if (template === undefined) {
      return;
    }

    setSelection((current) => {
      if (current === null) {
        return current;
      }

      const path = nearestTo(template.tree, current.path);

      if (path === null) {
        return null;
      }

      return samePath(path, current.path) ? current : { ...current, path };
    });
  }, [template]);

  useEffect(() => {
    if (!detailsLoaded || publishedAt === null || goal === null) {
      return;
    }

    setStats(LOADING);
    readDashboard(null)
      .then((payload) => setStats(ready(numbersByOptin(payload)[id] ?? null)))
      // Not left LOADING, and not swallowed into "no numbers": a failed read is
      // drawn in Campaign details with a way to try again (§13).
      .catch((cause: unknown) => setStats(failed(cause)));
  }, [detailsLoaded, id, goal, publishedAt, statsRead]);

  useEffect(() => {
    if (!dirty) {
      return;
    }

    const warn = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      // The wording is the browser's and has been for years; what this does is
      // opt in to being asked at all.
      event.returnValue = '';
    };

    window.addEventListener('beforeunload', warn);

    return () => window.removeEventListener('beforeunload', warn);
  }, [dirty]);

  const edit = useCallback((changes: Config, coalesce?: string) => {
    coalescing.current = coalesce ?? null;
    // Gallery metadata is display-only; edits store the renderer's document.
    const changedTemplate = changes.template as Template | undefined;
    if (changedTemplate) changes = { ...changes, template: { tree: referencedJourney(changedTemplate.tree), tokens: changedTemplate.tokens } };

    setConfig((current) => {
      if (current === null) return current;
      const next = { ...current, ...changes };
      if (changedTemplate && next.submission_settings && typeof next.submission_settings === 'object') {
        const kept = new Set(changedTemplate.tree.submissions.map(sub => sub.id));
        next.submission_settings = Object.fromEntries(Object.entries(next.submission_settings).filter(([id]) => kept.has(id)));
      }
      if (changedTemplate && next.integration_mappings && typeof next.integration_mappings === 'object') {
        // One rule for what a new design keeps, shared with the swap note that warns about it.
        next.integration_mappings = fieldMappingsKept(next.integration_mappings as FieldMappings, changedTemplate.tree);
      }
      return next;
    });
    setSaved(false);
  }, []);

  const persistDraft = (next: Config = config ?? {}, nextGoal?: string) => {
    const design = next.template as Template | undefined;
    if (design && slotsOf(design.tree).some((slot) => slot.captures === 'interest'
      && !validDraftInterestOptions(slot.values.options))) {
      return Promise.reject(new Error(__('Can’t save: interest choices need a label and unique valid sent value.', 'wconvert')));
    }
    return saveOptin(
      id,
      name,
      next,
      // Change goal names one; otherwise a Goal the form switch changed travels too.
      nextGoal ?? (goal !== null && goal !== savedGoal ? goal : undefined),
      typeof next.template_id === 'string' ? next.template_id : undefined,
    )
      .then((optin) => {
        // The server's copy wins: it normalises against both vocabularies on
        // the way in, and a screen that kept its own would show a rule or a
        // node that was dropped at the boundary.
        setName(optin.name);
        setConfig(optin.config);
        setUnpublishedChanges(optin.has_unpublished_changes);
        // Normalization accepts this edit; it is not another user action.
        // Changing an unpublished Goal saves immediately, so
        // that explicit save starts a new local history rather than offering
        // an Undo that would silently need another server write.
        const present = { name: optin.name, config: optin.config, goal: optin.goal };
        coalescing.current = null;
        setPast((current) => current === null || nextGoal !== undefined
          ? historyOf(present) : { ...current, present, merged: null });
        // And its copy of the Goal wins for the same reason. It is the column
        // the save actually wrote, so a refused correction leaves the band
        // saying what the Optin still holds rather than what was asked for.
        setGoal(optin.goal);
        setSavedGoal(optin.goal);
        setCanChangeGoal(optin.can_change_goal);
        setAnalyticsParent(optin.parent_id ?? null);
        setSaved(true);
        setImported(false);
        setBaseline(JSON.stringify({ name: optin.name, config: optin.config, goal: optin.goal }));
      });
  };

  const save = (next: Config = config ?? {}, nextGoal?: string) => {
    if (busy) return Promise.resolve();
    setBusy(true);
    setError(null);
    return persistDraft(next, nextGoal).catch(report).finally(() => setBusy(false));
  };
  const saveRef = useRef(save);
  saveRef.current = save;

  const publish = async () => {
    setBusy(true);
    setPublishing(true);
    setError(null);
    try {
      // A refused save must never promote the previously saved draft.
      if (dirty) await persistDraft();
      const accepted = await publishOptin(id);
      notePublished();
      setFirstCampaign(false);
      setPublishedAt(accepted.published_at);
      setCanChangeGoal(false);
      setUnpublishedChanges(accepted.has_unpublished_changes);
      setSuspended(accepted.suspended);
      setDeletedAt(accepted.deleted_at);
      setSaved(false);
    } finally {
      setBusy(false);
      setPublishing(false);
    }
  };

  const chooseFromPreview = useCallback((key: SlotKey) => {
    // One editing surface now, so there is no longer a tab this must NOT yank
    // a merchant away from: clicking a block asks to edit that block.
    setTab('edit');
    setOpenRow(null);
    setOpenToken(null);
    setSelection({ path: pathOfKey(key), from: 'preview' });
  }, []);

  const chooseFromTree = useCallback((path: Path) => {
    setOpenRow(null);
    setOpenToken(null);
    setSelection({ path, from: 'tree' });

    if (typeof path[0] === 'number') {
      setStep(path[0]);
    }
  }, []);

  const prepareDesign = useCallback((picked: string, mode: 'keep' | 'sample', sample: Template) =>
    mode === 'sample'
      ? prepareTemplate(picked, { tree: sample.tree, tokens: sample.tokens }, picked, goal ?? undefined)
      : prepareTemplate(picked, template ?? { tree: { v: 2, steps: [], submissions: [] }, tokens: {} }, templateId, goal ?? undefined),
  [template, templateId, goal]);

  const stepping = useCallback(
    (move: (held: History<DraftSnapshot>) => History<DraftSnapshot>) => () => {
      if (past === null || busy) {
        return;
      }

      const next = move(past);

      // Once the Goal is fixed, Undo stops at a step that changed it: the
      // design and its Goal travel together, and the Goal cannot go back.
      if (next === past || (!canChangeGoal && next.present.goal !== goal)) {
        return;
      }

      setPast(next);
      setImported(false);
      coalescing.current = null;
      setName(next.present.name);
      setConfig(next.present.config);
      setGoal(next.present.goal);
      setSaved(false);
    },
    [past, busy, canChangeGoal, goal],
  );

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (!(event.metaKey || event.ctrlKey) || event.altKey) {
        return;
      }

      const key = event.key.toLowerCase();
      if (key === 's') {
        if (event.target instanceof HTMLElement && event.target.closest('[role="dialog"], [role="alertdialog"]')) {
          return;
        }
        event.preventDefault();
        if (dirty && !busy) {
          void saveRef.current();
        }
        return;
      }

      if (key !== 'z' && !(key === 'y' && event.ctrlKey && !event.metaKey)) {
        return;
      }

      if (typesInto(event.target) || (event.target instanceof HTMLElement && event.target.closest('[role="dialog"], [role="alertdialog"]'))) {
        return;
      }

      event.preventDefault();
      stepping(key === 'y' || event.shiftKey ? redo : undo)();
    };

    window.addEventListener('keydown', onKeyDown);

    return () => window.removeEventListener('keydown', onKeyDown);
  }, [stepping, dirty, busy]);

  const goTo = (path: Path) => {
    setTab('edit');
    chooseFromTree(path);
    setFocusRow({ path });
  };

  const goToSchedule = () => {
    setTab('rules');
    setRevealSection({ id: 'dates', focus: 'wconvert-ends-at' });
  };

  const historyLabels = useMemo(() => draftHistoryLabels(past), [past]);
  const history = {
    labels: historyLabels,
    canUndo: past !== null && canUndo(past) && (canChangeGoal || past.past.at(-1)?.goal === goal),
    canRedo: past !== null && canRedo(past) && (canChangeGoal || past.future[0]?.goal === goal),
    undo: stepping(undo),
    redo: stepping(redo),
  };

  // The form switch (ADR 0163): what it is offered on, what each choice
  // would build, and the box that applies it as one Undo step or copies it.
  const [capturing, setCapturing] = useState<CaptureChoice | null>(null);
  const [captureSaid, setCaptureSaid] = useState<{ said: string; serial: number } | undefined>();
  const captureRow = useRef<HTMLElement | null>(null);
  const goalList = goals.status === 'ready' ? goals.data : null;
  const switchOffer = config && goal && goalList ? captureSwitch(config, goal, goalList) : null;
  const formState = template ? captureState(template.tree) : 'none';
  const loadedDestinations = read(destinations)?.destinations;
  const destinationChannels = useMemo(() => (loadedDestinations ?? []).map(item => ({ id: item.id, label: item.label,
    // A route that names no audience channel (a webhook, a file delivery) takes either.
    channels: item.requirements?.audience_channels ?? ['email', 'phone'] })), [loadedDestinations]);
  const convert = useCallback((target: CaptureTarget) => convertCapture({ config: config ?? {}, goal: goal ?? '' }, target,
    { goals: goalList ?? [], destinations: destinationChannels }), [config, goal, goalList, destinationChannels]);
  const captureTarget = useMemo((): CaptureTarget | null => capturing === null ? null
    : capturing === 'none' ? { capture: 'none' } : { capture: capturing }, [capturing]);
  // A form this draft held before comes back with default words; only Undo restores its edits.
  const hadForm = formState === 'none' && past !== null && [...past.past, ...past.future].some(snapshot => {
    const tree = (snapshot.config.template as Template | undefined)?.tree;
    return tree !== undefined && ['email', 'phone'].includes(captureState(tree));
  });
  const applyCapture = (result: Conversion) => {
    coalescing.current = null;
    setConfig(result.config);
    setGoal(result.goal);
    setSaved(false);
    const after = captureState((result.config.template as Template).tree);
    const done = after === 'none' ? __('Form removed.', 'wconvert')
      : formState === 'none' ? (after === 'phone' ? __('Phone form added.', 'wconvert') : __('Email form added.', 'wconvert'))
        : (after === 'phone' ? __('Now asks for a phone number.', 'wconvert') : __('Now asks for an email address.', 'wconvert'));
    const newGoal = goalList?.find(entry => entry.id === result.goal);
    setCaptureSaid(current => ({ serial: (current?.serial ?? 0) + 1,
      said: result.goal !== goal && newGoal
        ? sprintf(/* translators: 1: what changed, e.g. “Email form added.” 2: the new goal's name. */ __('%1$s The goal is now “%2$s”.', 'wconvert'), done, newGoal.label) : done }));
  };
  const signupCopy = () => sprintf(/* translators: %s: the campaign's name. A copy that asks for contact details. */ __('%s (form)', 'wconvert'), name);
  const offerCopy = () => sprintf(/* translators: %s: the campaign's name. A copy without a form. */ __('%s (offer)', 'wconvert'), name);
  const copyName = formState === 'none' ? signupCopy() : offerCopy();
  // The same create, confirmation and cleaning as Duplicate for another goal.
  const copyCapture = (result: Conversion) => {
    setBusy(true);
    return createOptin(copyName, result.goal, copiedConfig(result.config))
      .then((created) => {
        onEditingStateChange?.({ dirty: false, busy: false });
        if (onCreated) onCreated(created.id);
        else window.location.hash = editorHref(created.id);
      })
      .catch((cause: unknown) => {
        throw new Error(sprintf(/* translators: %s: the error the server gave, e.g. “Sorry, you are not allowed to do that.” */ __('Copy not confirmed. Check the campaigns list before trying again. %s', 'wconvert'), messageOf(cause)));
      })
      .finally(() => setBusy(false));
  };
  const requestCapture = switchOffer?.offered && canChangeGoal ? setCapturing : null;
  // What the gallery converts designs against, kept stable between renders.
  const captureFit = useMemo(() => goal && goalList && config ? { goal, goals: goalList, config } : undefined, [goal, goalList, config]);
  const goalOutcome = entryOfGoal?.outcome;
  const anyBound = bound.length > 0;
  const pickerFit = useMemo(() => ({ outcome: goalOutcome, bound: anyBound, sibling: siblingAct, act, capture: captureFit }),
    [goalOutcome, anyBound, siblingAct, act, captureFit]);
  const formSwitch = switchOffer?.offered && <CaptureSwitch state={switchOffer.state} copy={!canChangeGoal} published={publishedAt !== null} sectionRef={captureRow}
    onChoose={choice => { if (choice !== formState) setCapturing(choice); }} />;

  const leave = () => (dirty ? setLeaving(true) : onClose());


  if (fatal !== null) {
    return (
      <div className="flex flex-col gap-5">
        <PageAction>
          <BackLink onClose={onClose} label={backLabel} />
        </PageAction>
        <Region label={__('Campaign builder', 'wconvert')}>
          <RegionErrorState message={fatal} onRetry={() => { setFatal(null); setAttempt((value) => value + 1); }} />
        </Region>
      </div>
    );
  }

  if (config === null || vocabulary === null || gallery === null) {
    return <BuilderSkeleton onClose={onClose} backLabel={backLabel} />;
  }

  const canPreviewReopen = !!reopenControls.preview && !!config.teaser && ['popup', 'slide_in'].includes(displayTypeOf(config, templates));
  const showingReopen = canPreviewReopen && openRow === 'reopen';
  const canPreviewLock = config.content_lock != null && displayTypeOf(config, templates) === 'inline' && !!inlinePlacementControls.preview;
  const lockRow = canPreviewLock && openRow === 'lock';
  const openTreeRow = (row: 'look' | 'reopen' | 'lock') => {
    setTab('edit');
    setOpenRow(row);
    setSelection(null);
    setOpenToken(null);
  };
  const reopenLabel = __('Reopen button', 'wconvert');
  const showReopen = () => openTreeRow('reopen');

  const openPreview = () => {
    previewReturnTab.current = tab;
    setPreviewFromRules(tab === 'rules');
    setTab('edit');
    setJourneyTestRequest(value => value + 1);
  };
  const openLook = () => openTreeRow('look');

  const showingLock = canPreviewLock && (tab === 'rules' || (tab === 'edit' && (previewFromRules || lockRow)));
  const selectedResult = entry?.tree.steps[step]?.results?.find(result => result.id === editingResult);
  const canvasTemplate = entry && selectedResult ? { ...entry, tree: { ...entry.tree, steps: entry.tree.steps.map((screen, index) => index === step ? { ...screen, results: [{ ...selectedResult, when: undefined }] } : screen) } } : entry;
  const previewPane =
    entry === null ? null : (
      <EditorCanvas
        template={canvasTemplate!}
        step={step}
        width={width}
        selected={selection === null ? null : keyOf(selection.path)}
        onSelect={chooseFromPreview}
        displayType={displayTypeOf(config, templates)}
        placement={config.placement}
        tools={<DeviceControls width={width} onChange={setWidth} />}
        view={<Fullscreen />}
        onStage={openLook}
        hint={sprintf(/* translators: %s: the campaign's format in lower case, e.g. “popup” or “slide-in”. */ __('Click anything on the %s to edit it', 'wconvert'), formatWordOf(displayTypeOf(config, templates)))}
        screen={showingLock ? { inFlow: true, label: __('Content lock', 'wconvert'), controls: <ContentLockPreview controls template={entry} state={lockPreview} onStateChange={setLockPreview} />, content: <ContentLockPreview template={entry} state={lockPreview} onStateChange={setLockPreview} /> } : showingReopen ? { label: reopenLabel, content: <ReopenPreview value={config.teaser} template={entry} mobile={width === 'narrow'} onReopen={() => { setOpenRow(null); setStep(0); }} /> } : undefined}
      />
    );
  const shownStep = Math.min(step, Math.max((entry?.tree.steps.length ?? 1) - 1, 0));
  const chooseStep = (next: number) => {
    setOpenRow(null);
    setStep(next);
    setSelection(null);
    setOpenToken(null);
  };
  const inlineSummary = config.content_lock != null ? __('Content lock', 'wconvert') : config.inline_placement == null
    ? __('Manual', 'wconvert')
    : inlinePlacementLabel(config.inline_placement) ?? __('Check automatic placement', 'wconvert');
  const goToInlinePlacement = () => {
    setTab('rules');
    setRevealSection({ id: 'placement', focus: 'wconvert-display-placement' });
  };

  // The campaign's one issue list (ADR 0133): the review, the header count,
  // each screen's warning, each map badge and each tab's dot all read it.
  const issues = campaignIssues({ template, rules: displayRules, vocabulary, displayType: displayTypeOf(config, templates),
    contentLock: config.content_lock, inlinePlacement: config.inline_placement,
    outcome: readinessGoal.status === 'loading' ? undefined : readinessGoal.status === 'ready' ? readinessGoal.data?.outcome ?? null : null,
    bound, destinations: read(destinations)?.destinations ?? null, captureMode,
    submissionSettings: config.submission_settings, uncheckedLinks: config.unchecked_links, integrationMappings: config.integration_mappings,
    privacyGuidance, policyUrl: adminSettings()?.policyUrl });
  // A blocker answered inside the review (a failed goal read) belongs to no tab.
  const blockedTabs = new Set(issues.flatMap(issue => issue.blocks && issue.tab !== null ? [issue.tab] : []));
  // Where each issue's fix is, for the review and the screens alike (ADR 0133).
  const issueRoutes: IssueRoutes = {
    // The design in place: the open element if there is one, else the Look.
    onEditDesign: () => { if (selection === null) openLook(); else setTab('edit'); },
    onEditJourney: repair => { setTab('edit'); setOpenRow(null); if (repair) setJourneyRepair({ ...repair, serial: ++journeyRepairSerial.current }); },
    onGoToDesign: () => { setTab('edit'); setBrowsing(true); },
    onGoToPlacement: goToInlinePlacement,
    onGoToDestinations: () => { setTab('destinations'); destinationsTab.current?.focus(); },
    onGoToRules: (section) => { setTab('rules'); setRevealSection({ id: section }); },
    onGoTo: goTo,
    onGoToSchedule: goToSchedule,
    onRetryGoal: () => loadGoals(true),
  };

  // Every design that saves a lead asks where it goes, whatever the goal (ADR 0133).
  const capturesLead = template !== undefined && template.tree.submissions.some(signup => submissionScreen(template.tree, signup.id) >= 0);

  // The first campaign is led through the tabs a new merchant otherwise never opens;
  // non-form campaigns skip Destinations since they collect no leads.
  const guidedTabs = capturesLead ? (['rules', 'destinations'] as const) : (['rules'] as const);
  const nextTab = firstCampaign && publishedAt === null ? guidedTabs.find(id => !visitedTabs.has(id)) : undefined;
  const nextStep = nextTab === undefined ? undefined : nextTab === 'rules'
    ? { label: __('Next: Display rules', 'wconvert'), onGo: () => setTab('rules') }
    : { label: __('Next: Destinations', 'wconvert'), onGo: () => setTab('destinations') };

  const displayEditor = () => <DisplayRules
              reopenEnabled={canPreviewReopen}
              audienceRequirement={entryOfGoal?.audience_requirement}
              initialSection={displaySection}
              onSectionChange={setDisplaySection}
              act={offered}
              vocabulary={vocabulary}
              value={displayRules}
              overlay={overlay}
              onChange={(patch) => edit({ ...asConfigPatch(patch), ...(patch.display_rules ? { rules: undefined } : {}) } as Config)}
              reveal={revealSection}
              placement={displayTypeOf(config, templates) === 'inline' ? {
                summary: inlineSummary,
                // The same condition Review & publish blocks on, held here instead (ADR 0132).
                opensRightAway: config.inline_placement != null || config.content_lock != null,
                heldBy: config.content_lock != null ? 'content_lock' : 'automatic',
                controls: <InlinePlacementSettings optinId={id} published={publishedAt !== null} config={config} vocabulary={vocabulary} onChange={edit} />,
              } : undefined}
            />;
  const connectionSaved = (account: Connection) => {
    destinationRequest.current++;
    setDestinations((current) => current.status === 'ready'
      ? ready({ ...current.data, connections: [...current.data.connections.filter((existing) => existing.id !== account.id), account] }) : current);
  };
  const destinationsSaved = (updated: readonly Destination[]) => {
    destinationRequest.current++;
    setDestinations((current) => current.status === 'ready'
      ? ready({ ...current.data, destinations: [...updated] }) : current);
  };
  const routes: Loadable<readonly Destination[]> = destinations.status === 'ready' ? ready(destinations.data.destinations) : destinations;
  const localCapture = captureMode === 'local';
  const hint = hintIn(config);
  const destinationEditor = !capturesLead && bound.length === 0 ? (
    <Region className="wconvert-destinations-region">
      <RegionBody>
        <EmptyState
          icon={Blocks}
          title={__('This campaign has no form', 'wconvert')}
          action={requestCapture
            ? <Button type="button" variant="outline" onClick={() => requestCapture('email')}>{__('Add an email form', 'wconvert')}</Button>
            : <Button type="button" variant="outline" onClick={() => setTab('edit')}>{__('Back to design', 'wconvert')}</Button>}
        >
          {__('Destinations only run when a campaign collects contact details. Add a form to save submissions or send them to an email or SMS service.', 'wconvert')}
        </EmptyState>
      </RegionBody>
    </Region>
  ) : <>
            {capturesLead && <CaptureModeChoice disabled={busy} selectedCount={bound.length} mode={captureMode}
              onChange={(mode) => edit({ capture_mode: mode, ...(mode === 'local' ? { destinations: [] } : {}) })} />}
            <DestinationsEditor
              outcome={captureOutcome}
              template={template}
              bound={bound}
              local={localCapture}
              title={template?.tree.submissions[1] ? __('Main form', 'wconvert') : undefined}
              available={routes}
              types={read(destinations)?.types ?? []}
              connections={read(destinations)?.connections ?? []}
              testEmail={read(destinations)?.test_sample?.email ?? null}
              optinId={id}
              channel={captureOutcome?.audience_channel ? { channel: captureOutcome.audience_channel, strict: false } : null}
              suggested={[...(hint?.types ?? []), ...(captureOutcome?.destination_type ? [captureOutcome.destination_type] : [])]}
              onConnectionSaved={connectionSaved}
              onKeepLocal={() => edit({ capture_mode: 'local', destinations: [] })}
              onRefresh={refreshDestinations}
              refreshError={destinationsStale}
              onSaved={destinationsSaved}
              onChange={(next) => {
                const current = (config.integration_mappings ?? {}) as Record<string, Record<string, Record<string, string>>>;
                const submissionId = template?.tree.submissions[0]?.id;
                // Choosing a service connects; removing the last one anywhere keeps leads here (ADR 0133).
                edit({ destinations: next, capture_mode: routedMode({ ...config, destinations: next }), ...(submissionId && Object.keys(current).length > 0 ? {
                  integration_mappings: { ...current, [submissionId]: Object.fromEntries(Object.entries(current[submissionId] ?? {}).filter(([id]) => next.includes(id))) },
                } : {}) });
              }}
              mappings={((config.integration_mappings as Record<string, Record<string, Record<string, string>>> | undefined)?.[template?.tree.submissions[0]?.id ?? ''] ?? {})}
              onMappingChange={(destinationId, map) => {
                const current = (config.integration_mappings ?? {}) as Record<string, Record<string, Record<string, string>>>;
                const submissionId = template?.tree.submissions[0]?.id;
                if (submissionId) edit({ integration_mappings: { ...current, [submissionId]: { ...current[submissionId], [destinationId]: map } } });
              }}
            />
            <SubmissionSettings types={read(destinations)?.types ?? []} connections={read(destinations)?.connections ?? []} onConnectionSaved={connectionSaved}
              onSaved={destinationsSaved} onRefresh={refreshDestinations} refreshError={destinationsStale} testEmail={read(destinations)?.test_sample?.email ?? null}
              optinId={id} template={template} primaryChannel={captureOutcome?.audience_channel} config={config}
              available={routes} onChange={edit} />
  </>;

  return (
    <CountsNothing.Provider value={countsNothing(entryOfGoal?.outcome)}>
    <CaptureRequest.Provider value={requestCapture}>
    <CampaignPreviewDeadline endsAt={displayRules.schedule.ends_at}>
    <Tabs
      value={tab}
      onValueChange={(value) => {
        flushSync(() => setOpenToken(null));
        setTab(value as TabId);
      }}
      className="wconvert-workspace gap-0"
    >
      <header className="wconvert-workspace__header">
        <Button
          ref={back}
          disabled={busy}
          type="button"
          variant="ghost"
          size="icon-sm"
          aria-label={backLabel ?? __('Back to campaigns', 'wconvert')}
          title={backLabel ?? __('Back to campaigns', 'wconvert')}
          onClick={leave}
        >
          <ArrowLeft aria-hidden="true" className="rtl:-scale-x-100" />
        </Button>
        <BrandMark className="wconvert-workspace__brand-mark" />
        <span className="sr-only">{__('WConvert', 'wconvert')}</span>
        <h1 className="sr-only">{name || __('Untitled campaign', 'wconvert')}</h1>
        <label className="sr-only" htmlFor="wconvert-optin-name">
          {__('Name', 'wconvert')}
        </label>
        <div className="wconvert-workspace__identity">
          <input
            id="wconvert-optin-name"
            className="wconvert-workspace__name"
            // As wide as the name, so the status sits right beside it (ADR 0136); CSS caps it.
            size={Math.min(32, Math.max(8, (name || __('Untitled campaign', 'wconvert')).length))}
            value={name}
            placeholder={__('Untitled campaign', 'wconvert')}
            disabled={busy}
            onChange={(event) => {
              coalescing.current = 'name';
              setName(event.target.value);
              setSaved(false);
            }}
          />
          <span
            className="wconvert-workspace__save-state"
            role="status"
            data-published={!busy && !dirty && !unpublishedChanges && !saved && publishedAt && suspended === null && deletedAt === null ? '' : undefined}
            data-suspended={!busy && !dirty && !unpublishedChanges && !saved && publishedAt && suspended !== null ? '' : undefined}
          >
            {busy
              ? publishing ? __('Publishing…', 'wconvert') : __('Saving…', 'wconvert')
              : dirty
                ? imported ? __('Template imported, not saved', 'wconvert') : __('Unsaved changes', 'wconvert')
                : unpublishedChanges
                  ? __('Unpublished changes', 'wconvert')
                  : saved
                  ? __('Draft saved', 'wconvert')
                  : deletedAt !== null
                    ? __('In trash', 'wconvert')
                    : publishedAt && suspended !== null
                      ? __('Suspended', 'wconvert')
                      : publishedAt
                        ? __('Published', 'wconvert')
                        : __('Draft', 'wconvert')}
          </span>
        </div>
        <TabsList
          className="wconvert-workspace__navigation"
          aria-label={__('What you are editing', 'wconvert')}
        >
          {/* A tab holding something that blocks publishing carries a dot, described rather than renamed. */}
          <TabsTrigger value="edit" aria-describedby={blockedTabs.has('edit') ? attentionId : undefined}>{__('Edit', 'wconvert')}{blockedTabs.has('edit') && <AttentionDot />}</TabsTrigger>
          <TabsTrigger value="rules" onPointerEnter={() => { void loadDisplayRules().catch(() => undefined); }} onFocus={() => { void loadDisplayRules().catch(() => undefined); }} aria-describedby={blockedTabs.has('rules') ? attentionId : undefined}>{__('Display rules', 'wconvert')}{blockedTabs.has('rules') && <AttentionDot />}</TabsTrigger>
          <TabsTrigger ref={destinationsTab} value="destinations" onPointerEnter={() => { void loadDestinationsEditor().catch(() => undefined); void loadSubmissionSettings().catch(() => undefined); }} onFocus={() => { void loadDestinationsEditor().catch(() => undefined); void loadSubmissionSettings().catch(() => undefined); }} aria-describedby={blockedTabs.has('destinations') ? attentionId : undefined}>{__('Destinations', 'wconvert')}{blockedTabs.has('destinations') && <AttentionDot />}</TabsTrigger>
          <span id={attentionId} hidden>{__('Needs fixing before publishing', 'wconvert')}</span>
        </TabsList>
        <div className="wconvert-workspace__actions">

          {!small && <HistoryControls
            history={{ ...history, canUndo: !busy && history.canUndo, canRedo: !busy && history.canRedo }}
          />}
          {/* One Preview, no menu (ADR 0138): its two tabs are inside the dialog. */}
          <Button variant="outline" ref={previewButton} size={small ? 'icon-sm' : 'default'} aria-label={__('Preview', 'wconvert')} disabled={entry === null || busy} onClick={openPreview}>
            <Eye aria-hidden="true" />
            {!small && __('Preview', 'wconvert')}
          </Button>
          <Button variant="outline" disabled={busy || !dirty} onClick={() => void save()}>
            {busy
              ? publishing ? __('Publishing…', 'wconvert') : __('Saving…', 'wconvert')
              : __('Save draft', 'wconvert')}
          </Button>
          <ReadinessDialog
            next={nextStep}
            name={name}
            captureMode={captureMode}
            issues={issues}
            optinId={id}
            optin={{ published_at: publishedAt, deleted_at: deletedAt, suspended, has_unpublished_changes: unpublishedChanges }}
            dirty={dirty}
            busy={busy}
            goal={readinessGoal}
            goalId={goal ?? ''}
            rules={displayRules}
            vocabulary={vocabulary}
            displayType={displayTypeOf(config, templates)}
            placement={config.placement}
            contentLock={config.content_lock}
            teaser={config.teaser}
            inlinePlacement={config.inline_placement}
            bound={bound}
            template={template}
            destinations={read(destinations)?.destinations ?? null}
            mappings={primaryMappings(config.integration_mappings, template)}
            fieldLabels={gallery.labels.fields}
            privacyGuidance={privacyGuidance}
            onPublish={publish}
            onKeepLocal={() => edit({ capture_mode: 'local', destinations: [] })}
            onGoToLook={openLook}
            onPreview={openPreview}
            {...issueRoutes}
          />
          <DropdownMenu><DropdownMenuTrigger asChild><Button ref={campaignActions} variant="ghost" size="icon-sm" disabled={busy} aria-label={__('Campaign actions', 'wconvert')}><MoreHorizontal aria-hidden="true" /></Button></DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="wconvert-campaign-actions">
              {small && <><DropdownMenuItem disabled={busy || !history.canUndo} onSelect={history.undo}><Undo2 aria-hidden="true" className="rtl:-scale-x-100" />{history.labels.undo}</DropdownMenuItem>
              <DropdownMenuItem disabled={busy || !history.canRedo} onSelect={history.redo}><Redo2 aria-hidden="true" className="rtl:-scale-x-100" />{history.labels.redo}</DropdownMenuItem></>}
              <DropdownMenuItem disabled={busy} onSelect={() => setTransfer({ action: 'import', config, name })}><ArrowUpFromLine aria-hidden="true" />{__('Import template', 'wconvert')}</DropdownMenuItem>
              <DropdownMenuItem disabled={busy || !template} onSelect={() => setTransfer({ action: 'export', config, name })}><ArrowDownToLine aria-hidden="true" />{__('Export as template', 'wconvert')}</DropdownMenuItem>
              {/* The SAVED draft is what the site shows, so unsaved edits ask for a save first (ADR 0151). */}
              {sitePreview !== null && (dirty || !template
                ? <DropdownMenuItem aria-disabled="true" onSelect={(event) => event.preventDefault()}><MonitorPlay aria-hidden="true" />{!template ? __('Choose a template to preview on site', 'wconvert') : __('Save draft to preview on site', 'wconvert')}</DropdownMenuItem>
                : <DropdownMenuItem asChild disabled={busy}><a href={sitePreview} target="_blank" rel="noopener noreferrer"><MonitorPlay aria-hidden="true" />{__('Preview on site', 'wconvert')}<span className="sr-only">{__('(opens in a new tab)', 'wconvert')}</span></a></DropdownMenuItem>)}
              <DropdownMenuItem disabled={busy} onSelect={() => { detailsTrigger.current = campaignActions.current; setDetails(true); }}><Info aria-hidden="true" />{__('Campaign details', 'wconvert')}</DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      </header>
      {error !== null && <PageError message={error} />}
      <div className="wconvert-workspace__body" inert={busy}>
        <TabsContent value="edit" forceMount={journeyVisited || undefined} className="wconvert-workspace__journey">
          <Activity mode={tab === 'edit' ? 'visible' : 'hidden'}>
          {!entry && <EmptyState icon={Blocks} title={__('Choose a template', 'wconvert')} action={<Button onClick={() => setBrowsing(true)}>{__('Browse templates', 'wconvert')}</Button>}>{__('Start from a ready-made template, then make it yours.', 'wconvert')}</EmptyState>}
          {entry && <JourneyEditor displayType={displayTypeOf(config, templates)} onUndo={history.canUndo ? history.undo : undefined} embedded labels={gallery.labels} onResultSelect={setEditingResult}
            editorCanvas={previewPane}
            elementSelection={selection ?? undefined}
            onClearElement={() => setSelection(null)}
            formSwitch={formSwitch}
            announce={captureSaid}
            look={{ open: lookOpen, onOpen: openLook, colors: lookColors(entry), summary: lookSummary(displayTypeOf(config, templates), chosenName(templateId, templates)) }}
            lookPanel={lookOpen || showingReopen || lockRow ? <Suspense fallback={<RowsSkeleton rows={5} status={__('Loading style controls…', 'wconvert')} />}><DesignSettings
                            pictureStep={shownStep}
                            pictureWidth={width === 'narrow' ? 'narrow' : 'tokens'}
                            browseRef={browse}
                            template={entry}
                            labels={gallery.labels}
                            name={chosenName(templateId, templates)}
                            openToken={openToken}
                            onOpenToken={setOpenToken}
                            design={templateId === undefined ? {} : (trees.get(templateId)?.tokens ?? {})}
                            onChange={(next, coalesce) => edit({ template: next }, coalesce)}
                            onError={report}
                            onBrowse={() => setBrowsing(true)}
                            displayType={displayTypeOf(config, templates)}
                            teaser={config.teaser}
                            onTeaserChange={(teaser) => { edit({ teaser }); setOpenRow(teaser ? 'reopen' : 'look'); }}
                            placement={config.placement}
                            onPlacementChange={(placement) => edit({ placement })}
                            pageSummary={displayTypeOf(config, templates) === 'inline' ? inlineSummary : undefined}
                            onEditPlacement={goToInlinePlacement}
                          /></Suspense> : undefined}
            elements={<ScreenElements template={entry} labels={gallery.labels} act={act} step={shownStep} selected={selection?.path ?? null}
              onSelect={chooseFromTree} onChange={(next, coalesce) => edit({ template: next }, coalesce)}
              onUndo={history.canUndo && !busy ? history.undo : undefined} draft={config} focus={focusRow} announcement={swapSaid} />}
            extraRows={[
              ...(canPreviewReopen ? [{ key: 'reopen', label: reopenLabel, current: showingReopen, onSelect: showReopen }] : []),
              ...(canPreviewLock ? [{ key: 'lock', label: __('Locked content preview', 'wconvert'), current: lockRow, onSelect: () => openTreeRow('lock') }] : []),
            ]}
            editingScreen={!lookOpen && !showingReopen && !lockRow}
            onSelectElement={chooseFromTree}
            elementPanel={!lookOpen && selection && selection.path.length > 1 ? <BlockInspector template={entry} labels={gallery.labels} path={selection.path} act={act} onBack={() => setSelection(null)}
              onChange={(next, coalesce) => edit({ template: next }, coalesce)} onSwap={(next, said) => { edit({ template: next }); setSwapSaid(current => ({ said, serial: (current?.serial ?? 0) + 1 })); }}
              endsAt={displayRules.schedule.ends_at} startsAt={displayRules.schedule.starts_at} onEndDateChange={value => edit({ ends_at: value || undefined }, 'schedule:ends_at')} onSetEndDate={goToSchedule} onPlacement={goToInlinePlacement}
              placement={displayTypeOf(config, templates) === 'inline' ? inlineSummary : undefined}
              onDesign={openLook}
              look={<ScopeStyle key={selection.path.join('.')} template={entry} labels={gallery.labels} path={selection.path} openToken={openToken} onOpenToken={setOpenToken} onSelect={chooseFromTree}
                onChange={(next, coalesce) => edit({ template: next }, coalesce)} copied={copiedLook} onCopy={setCopiedLook} width={width === 'narrow' ? 'narrow' : 'tokens'} onWidth={next => setWidth(next === 'narrow' ? 'narrow' : 'own')} />} /> : undefined}
            testRequest={journeyTestRequest} testReturnFocus={previewButton} previewTitle={name || __('Untitled campaign', 'wconvert')}
            whoSeesIt={close => <Suspense fallback={<RowsSkeleton rows={4} status={__('Loading the sample visit…', 'wconvert')} />}><SampleVisit template={template} cartRequired={entryOfGoal?.cart_required} act={offered} value={displayRules} vocabulary={vocabulary}
              onClose={close} onOpenSection={section => { close(); setTab('rules'); setRevealSection({ id: section }); }} /></Suspense>} onTestExit={() => setPreviewFromRules(false)} onTestClose={() => { const returnTab = previewReturnTab.current; previewReturnTab.current = 'edit'; setTab(returnTab); }}
            issues={issues} onIssue={issue => followIssue(issue.go, issueRoutes)} primaryChannel={entryOfGoal?.outcome.audience_channel} tree={entry.tree} tokens={entry.tokens} step={shownStep} repairRequest={journeyRepair ?? undefined}
            focusActions={<><HistoryControls history={{ ...history, canUndo: !busy && history.canUndo, canRedo: !busy && history.canRedo }} />
              <Button type="button" variant="outline" disabled={busy || !dirty} onClick={() => void save()}>{busy ? __('Saving…', 'wconvert') : __('Save draft', 'wconvert')}</Button></>}
            onChange={(tree, coalesce) => edit({ template: { ...entry, tree } }, coalesce)} onSelect={chooseStep} displaySummary={displaySummary} destinationSummary={destinationSummary}
            deliveryMode={captureMode === 'local' ? 'local' : bound.length > 0 ? 'connected' : 'none'}
            onGoToDesign={openLook}
            onGoToRules={() => setTab('rules')} onGoToDestinations={() => { setTab('destinations'); destinationsTab.current?.focus(); }} />}
          </Activity>
        </TabsContent>
        <TabsContent value="rules" className="wconvert-workspace__secondary">
          <div className="wconvert-workspace__settings">
            <Suspense fallback={<RegionSkeleton label={__('Display rules', 'wconvert')} lines={6} />}>
              {displayEditor()}
            </Suspense>
          </div>
        </TabsContent>
        <TabsContent value="destinations" className="wconvert-workspace__secondary">
          <div className="wconvert-workspace__settings">
            <Suspense fallback={<RegionSkeleton label={__('Destinations', 'wconvert')} lines={4} />}>
              {destinationEditor}
            </Suspense>
          </div>
        </TabsContent>
      </div>
      <AdminDialog open={details} onOpenChange={setDetails}>
        <AdminDialogContent size="md" className="wconvert-optin-details" onCloseAutoFocus={(event) => {
          event.preventDefault();
          if (!changingGoal) detailsTrigger.current?.focus();
        }}>
          <AdminDialogHeader
            title={name || __('Untitled campaign', 'wconvert')}
            badge={<StatusBadge status={campaignStatus} />}
            meta={<GoalLine goal={goalEntry} goalId={goal ?? ''} also={dirty ? __('Unsaved changes', 'wconvert') : unpublishedChanges ? __('Unpublished changes', 'wconvert') : null} />}
          />
          <AdminDialogBody className="wconvert-campaign-detail__body">
            {/* The list's Details body, read live from this draft (ADR 0138); the editor's own sections follow it. */}
            <CampaignSummary
              notes={[suspended, publishedAt !== null && (dirty || unpublishedChanges) ? __('The previous version is still published. Review & publish to replace it.', 'wconvert') : null,
                withdrawnNote(templateId === undefined ? undefined : gallery.withdrawn?.[templateId])].filter((note): note is string => !!note)}
              thumbnail={template !== undefined && template.tree.steps.length > 0
                ? <div className="wconvert-campaign-thumbnail"><CampaignThumbnail template={template} displayType={displayTypeOf(config, templates)} /></div>
                : undefined}
              goal={goalEntry}
              goalAction={goals.status === 'ready' && offerableGoals(goals.data, 'creation_flow', goal ?? '').length > 1 && (
                <Button type="button" variant="outline" onClick={() => { setDetails(false); setChangingGoal(true); }}>
                  {canChangeGoal ? __('Change goal', 'wconvert') : __('Duplicate for another goal', 'wconvert')}
                </Button>
              )}
              results={detailResults}
              status={campaignStatus}
              howItRuns={displayAxes && <HowItRuns facts={campaignFacts({
                rules: displayAxes,
                where: displayTypeOf(config, templates) === 'inline' ? { text: config.content_lock == null && config.inline_placement == null ? __('Where you place its block or shortcode', 'wconvert') : inlineSummary } : undefined,
                act: factAct(template, entryOfGoal?.outcome),
                forwarding: destinationsSaid(bound, read(destinations)?.destinations ?? null, capturedFields(template), primaryMappings(config.integration_mappings, template)),
                links: linksIn(template),
              })} />}
              developers={<ForDevelopers value={id} variant={analyticsParent !== null} />}
            >
              <CampaignOccasion value={typeof config.occasion === 'string' ? config.occasion : undefined} onChange={occasion => edit({ occasion })} />
              <CampaignAnalytics value={config.analytics} parentId={analyticsParent} onChange={analytics => edit({ analytics })} />
              {/* Under the dialog's own h2, among its h3 sections. */}
              {details && id && <><ProductActivityReport id={id} level={3} /><JourneyReport id={id} level={3} /></>}
              {details && entry && adminSettings()?.dev === true && (
                <Disclosure variant="inline" title={__('Developer tools', 'wconvert')}>
                  <Suspense fallback={<RowsSkeleton rows={3} status={__('Loading developer tools…', 'wconvert')} />}>
                    <PayloadMeter template={entry} />
                    <DevExport entry={entry} onChange={(next) => edit({ template: next })} />
                  </Suspense>
                </Disclosure>
              )}
            </CampaignSummary>
          </AdminDialogBody>
          <AdminDialogFooter back={<Button type="button" variant="outline" onClick={() => setDetails(false)}>{__('Done', 'wconvert')}</Button>}>
            <Button variant="outline" asChild><a href={reportHref({ optinId: id })}>{__('View report', 'wconvert')}</a></Button>
          </AdminDialogFooter>
        </AdminDialogContent>
      </AdminDialog>
      <ConfirmDialog
        open={leaving}
        onOpenChange={setLeaving}
        title={__('Leave without saving?', 'wconvert')}
        description={__('Unsaved changes are lost. The saved draft and published version stay.', 'wconvert')}
        confirmLabel={__('Discard changes', 'wconvert')}
        cancelLabel={__('Keep editing', 'wconvert')}
        returnFocusTo={back}
        onConfirm={() => {
          setLeaving(false);
          onClose();
        }}
      />

      {/* The dialog's own body while its code loads, not a sentence pinned to the page. */}
      {transfer && <Suspense fallback={<TransferSkeleton action={transfer.action} name={transfer.name} onClose={() => { setTransfer(null); campaignActions.current?.focus(); }} />}>
        <TemplateTransferDialog action={transfer.action} optin={id} config={transfer.config}
          design={{ ...(transfer.config.template as Template), name: transfer.name, display_type: displayTypeOf(transfer.config, templates) }}
          onClose={() => { setTransfer(null); campaignActions.current?.focus(); }}
          onApply={patch => {
            if (config !== transfer.config) return __('Your draft changed during import. Close this and review the file again.', 'wconvert');
            edit(patch); setSelection(null); setStep(0); setImported(true); setTransfer(null); campaignActions.current?.focus();
          }} />
      </Suspense>}

      {pickerMounted && <Suspense fallback={null}>
        <TemplatePickerDialog fieldMappings={config.integration_mappings} asksQuestions={asksQuestionsIn(template)}
          open={browsing}
          onOpenChange={setBrowsing}
          onClosed={() => browse.current?.focus()}
          onLibraryChanged={catalogConfigured() ? async () => { setGallery(await (typeof listTemplates.fresh === 'function' ? listTemplates.fresh() : listTemplates())); } : undefined}
          index={gallery}
          trees={trees}
          displayType={displayTypeOf(config, templates)}
          chosen={templateId}
          hasCurrentDesign={template !== undefined}
          contentLock={config.content_lock != null}
          fit={pickerFit}
          goalLabel={entryOfGoal?.label}
          busy={busy}
          onNear={want}
          failed={failedTrees}
          onRetry={retryTree}
          onPrepare={prepareDesign}
          onChoose={(picked, prepared) => {
            if (prepared === undefined) return;
            restoreBrowseFocus.current = true;
            const chosenDesign = gallery.templates.find((design) => design.id === picked);
            if (!chosenDesign) return;
            const changes: Config = {
              template: prepared,
              template_id: picked,
              display_type: chosenDesign.display_type,
            };

            if (displayTypeOf(config, templates) !== chosenDesign.display_type) {
              changes.placement = null;
              changes.inline_placement = null;
              changes.content_lock = null;
              if (!['popup', 'slide_in'].includes(chosenDesign.display_type)) changes.teaser = null;
            }

            if (config.content_lock != null && !contentLockDesignCompatible(chosenDesign.display_type, prepared)) changes.content_lock = null;
            // A design taken without its form has no leads to send (ADR 0163).
            if (captureState(prepared.tree) === 'none') { changes.destinations = []; changes.capture_mode = undefined; }
            edit(changes);
            setSelection(null);
            setStep(0);
            setBrowsing(false);
          }}
        />
      </Suspense>}


      <ChangeGoalDialog
        open={changingGoal}
        returnFocusTo={campaignActions}
        // Radix restores focus to its own trigger and this dialog has none, so
        // `returnFocusTo` names the control that puts the caret back (ADR 0136).
        onOpenChange={setChangingGoal}
        goals={goals}
        current={goal ?? ''}
        duplicate={!canChangeGoal}
        onRetry={() => loadGoals(true)}
        // Both paths resolve or reject into the dialog, which stays open and
        // shows a refusal beside its button rather than on the page behind it.
        onChange={(picked) => {
          setBusy(true);
          setError(null);
          if (canChangeGoal) return persistDraft(config ?? {}, picked).finally(() => setBusy(false));
          return createOptin(sprintf(/* translators: %s: the campaign's name, e.g. “Spring sale”. */ __('%s — copy', 'wconvert'), name), picked, copiedConfig(config ?? {}))
            .then((created) => {
              onEditingStateChange?.({ dirty: false, busy: false });
              if (onCreated) onCreated(created.id);
              else window.location.hash = editorHref(created.id);
            })
            .catch((cause: unknown) => {
              throw new Error(sprintf(/* translators: %s: the error the server gave, e.g. “Sorry, you are not allowed to do that.” */ __('Copy not confirmed. Check the campaigns list before trying again. %s', 'wconvert'), messageOf(cause)));
            })
            .finally(() => setBusy(false));
        }}
      />
    </Tabs>
      {template && captureTarget && <CaptureChangeDialog open onOpenChange={next => { if (!next) setCapturing(null); }}
        before={template} displayType={displayTypeOf(config, templates)} target={captureTarget} convert={convert} mode={canChangeGoal ? 'apply' : 'copy'} hadForm={hadForm}
        copyName={copyName}
        onConfirm={canChangeGoal ? applyCapture : copyCapture} returnFocusTo={captureRow} />}
    </CampaignPreviewDeadline>
    </CaptureRequest.Provider>
    </CountsNothing.Provider>
  );
}

function HistoryControls({
  history,
}: {
  readonly history: {
    readonly labels: { undo: string; redo: string };
    readonly canUndo: boolean;
    readonly canRedo: boolean;
    readonly undo: () => void;
    readonly redo: () => void;
  };
}) {
  const label = history.labels;

  return (
    <span className="wconvert-history">
      <Button
        type="button"
        variant="ghost"
        size="icon-sm"
        title={label.undo}
        disabled={!history.canUndo}
        onClick={history.undo}
      >
        <Undo2 aria-hidden="true" className="rtl:-scale-x-100" />
        <span className="sr-only">{label.undo}</span>
      </Button>
      <Button
        type="button"
        variant="ghost"
        size="icon-sm"
        title={label.redo}
        disabled={!history.canRedo}
        onClick={history.redo}
      >
        <Redo2 aria-hidden="true" className="rtl:-scale-x-100" />
        <span className="sr-only">{label.redo}</span>
      </Button>
    </span>
  );
}

const EVERY_INSTALL_HAS = 'popup';

function asConfigPatch(patch: Partial<DisplayRulesValue>): Record<string, unknown> {
  if (patch.schedule === undefined) {
    return patch as Record<string, unknown>;
  }

  const { schedule, ...rest } = patch;

  return { ...rest, starts_at: schedule.starts_at, ends_at: schedule.ends_at };
}

function displayTypeOf(config: Config, templates: readonly TemplateIndexEntry[] | undefined): string {
  const declared = config.display_type;
  const templateId = config.template_id;
  const chosen = typeof templateId === 'string'
    ? templates?.find((entry) => entry.id === templateId)
    : undefined;

  return typeof declared === 'string' ? declared : (chosen?.display_type ?? EVERY_INSTALL_HAS);
}

function chosenName(
  templateId: string | undefined,
  templates: readonly TemplateIndexEntry[] | undefined,
): string {
  if (templateId === undefined) {
    return __('Custom template', 'wconvert');
  }

  // Never the stored ID on screen (ADR 0131): a design no longer installed is named as such.
  return templates?.find((each) => each.id === templateId)?.name ?? __('Removed template', 'wconvert');
}

function entryFor(
  template: Template,
  templateId: string | undefined,
  templates: readonly TemplateIndexEntry[],
): TemplateEntry {
  const source = templates.find((each) => each.id === templateId);

  return {
    id: templateId ?? 'optin',
    name: source?.name ?? templateId ?? '',
    display_type: source?.display_type ?? EVERY_INSTALL_HAS,
    // Carried so the dev-only export writes the library entry a design would
    // ACTUALLY ship as: `tier` is one of the entry's five keys now, and an
    // export missing it is an entry that reads as free by default rather than
    // by decision (`entry.ts`).
    tier: source?.tier,
    tree: template.tree,
    tokens: template.tokens,
  };
}

/** A tab's mark for something that blocks publishing; the words are its description. */
/**
 * The import/export dialog while its code downloads: the dialog it will be,
 * titled, with its body as a region skeleton — so the click opens the dialog
 * at once, and Escape still closes it.
 */
function TransferSkeleton({ action, name, onClose }: { action: 'import' | 'export'; name: string; onClose: () => void }) {
  const title = action === 'export' ? name || __('Export as template', 'wconvert') : __('Import template', 'wconvert');
  return <Dialog open onOpenChange={(open) => { if (!open) onClose(); }}>
    <AdminDialogContent size={action === 'export' ? 'lg' : 'sm'} className="wconvert-transfer-dialog">
      <AdminDialogHeader title={<bdi>{title}</bdi>} />
      <PickerDialogBody className="wconvert-transfer"><RegionSkeleton label={title} lines={4} /></PickerDialogBody>
    </AdminDialogContent>
  </Dialog>;
}

function AttentionDot() {
  return <span className="wconvert-tab-attention" aria-hidden="true" />;
}

/**
 * A design the library withdrew (ADR 0156). The campaign keeps its copy —
 * nothing is ever removed from a site remotely — so this only says so, and why.
 */
function withdrawnNote(reason: string | undefined): string | null {
  if (reason === undefined) return null;
  if (reason === 'rights') return __('Template withdrawn over image or content rights. Your copy stays. Choose another.', 'wconvert');
  if (reason === 'broken') return __('Template withdrawn because of a problem. Your copy stays. Choose another.', 'wconvert');
  return __('Template withdrawn from the WConvert library. Your copy stays and keeps working.', 'wconvert');
}
