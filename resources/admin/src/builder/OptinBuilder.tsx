import { CampaignPreviewDeadline } from './PreviewDeadline';
import { useCompactEditor } from '../hooks/useCompactEditor';
import { RowsSkeleton } from '../shell/RowsSkeleton';
import { BlockInspector } from './BlockInspector';
import { JourneyEditor, loadJourneyTest } from './JourneyEditor';
import { asksQuestionsIn, submissionScreen } from './structure/journey';
import { isResultFirst } from '../../../loader/src/journey-mode';
import type { JourneyRepair } from './structure/journeyReadiness';
import { contentLockDesignCompatible } from '../inlinePlacement';
import { draftPreviewUrl } from '../siteLinks';
import './editor.css';
import './preview-test.css';
import { Activity, Suspense, lazy, useCallback, useDeferredValue, useEffect, useId, useMemo, useReducer, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import { __, _n, sprintf } from '@wordpress/i18n';
import { Blocks } from 'lucide-react';
import { Button } from '../components/ui/button';
import { Tabs, TabsContent } from '../components/ui/tabs';
import { BackLink, BuilderSkeleton, useEditingFrame } from '../shell/BuilderSkeleton';
import { RegionSkeleton } from '../shell/RegionSkeleton';
import { ConfirmDialog } from '../shell/ConfirmDialog';
import { EmptyState } from '../shell/EmptyState';
import { PageAction } from '../shell/PageActions';
import { PageError, Region, RegionBody, RegionErrorState } from '../shell/Region';
import { LOADING, failed, messageOf, read, ready, type Loadable } from '../shell/loadable';
import { useTemplateTrees } from './useTemplateTrees';
import { CaptureModeChoice } from './CaptureModeChoice';
import { ReadinessDialog } from './ReadinessDialog';
import { notePublished, sitePublishedBefore } from './firstPublish';
import { captureModeOf, routedMode } from './captureMode';
import { campaignIssues, followIssue, type IssueRoutes } from './readiness/campaignIssues';
import { type CampaignResults } from '../optins/CampaignSummary';
import { CountsNothing } from './countsNothing';
import { CaptureRequest, CaptureSwitch, type CaptureChoice } from './CaptureSwitch';
import { captureState, captureSwitch, convertCapture, type CaptureTarget, type Conversion } from './structure/captureConversion';
import { hintIn, primaryMappings } from './destinations';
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
import { draftHistoryLabels, type DraftSnapshot } from './structure/draftEditLabel';
import { draftReducer, INITIAL_DRAFT } from './structure/draftReducer';
import { canRedo, canUndo, redo, undo, type History } from './structure/history';
import { nearestTo, samePath } from './structure/tree';
import { convertingActOf } from './structure/guards';
import type { ConvertingAct } from './structure/catalogue';
import { listGoals, type GoalEntry } from '../goals/api';
import { countsNothing } from '../goals/countsNothing';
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
} from '../templates/api';
import { numbersByOptin, readDashboard, type OptinNumbers } from '../stats/api';
import { readDestinations, type Connection, type Destination, type DestinationsPayload } from '../destinations/api';
import { adminSettings, catalogConfigured } from '../settings';
import { readPrivacyGuidance } from '../privacy/api';
import { copiedConfig, createOptin, publishOptin, statusOf, unpublishOptin } from '../optins/api';
import { editorHref } from '../nav';
import type { EditingState } from '../hooks/useAdminNavigation';
import type { Template, Tokens as TokenBag } from '@renderer/types';
import { formatCount } from '../lib/format';
import {
  DialogChunk,
  HistoryControls,
  TransferSkeleton,
  asConfigPatch,
  chosenName,
  displayTypeOf,
  entryFor,
  type BuilderConfig as Config,
} from './builderHelpers';
import { ChunkBoundary } from '../shell/ChunkBoundary';
import { useBuilderKeyboard } from './useBuilderKeyboard';
import { BuilderHeader } from './BuilderHeader';

export interface OptinBuilderProps {
  readonly id: string;
  readonly onClose: () => void;
  readonly backLabel?: string;
  readonly initialTab?: 'rules';
  readonly initialReview?: boolean;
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
const loadBuilderDetailsDialog = () => import('./BuilderDetailsDialog');
const BuilderDetailsDialog = lazy(() => loadBuilderDetailsDialog().then((module) => ({ default: module.BuilderDetailsDialog })));
const loadChangeGoalDialog = () => import('./ChangeGoalDialog');
const ChangeGoalDialog = lazy(() => loadChangeGoalDialog().then((module) => ({ default: module.ChangeGoalDialog })));
const loadCaptureChangeDialog = () => import('./CaptureChangeDialog');
const CaptureChangeDialog = lazy(() => loadCaptureChangeDialog().then((module) => ({ default: module.CaptureChangeDialog })));

type TabId = 'edit' | 'rules' | 'destinations';

type Width = 'own' | 'narrow';

const CANVAS_VIEW = <Fullscreen />;

export function OptinBuilder({ id, onClose, backLabel, initialTab, initialReview = false, onEditingStateChange, onCreated }: OptinBuilderProps) {
  const [draft, dispatchDraft] = useReducer(draftReducer, INITIAL_DRAFT);
  const present = draft.history?.present ?? null;
  const name = present?.name ?? '';
  const config = present?.config ?? null;
  // The draft's Goal, which Undo restores with the design (ADR 0163), and the
  // one the row holds: a save sends the Goal only when the two differ.
  const goal = present?.goal ?? null;
  const past = draft.history;
  const { saved, imported, baseline, savedSnapshot } = draft;
  const [savedGoal, setSavedGoal] = useState<string | null>(null);
  const [publishedAt, setPublishedAt] = useState<string | null>(null);
  const [publishedConfig, setPublishedConfig] = useState<Record<string, unknown> | null>(null);
  const [analyticsParent, setAnalyticsParent] = useState<string | null>(null);
  const [canChangeGoal, setCanChangeGoal] = useState(true);
  const [unpublishedChanges, setUnpublishedChanges] = useState(false);
  const [publishing, setPublishing] = useState(false);

  const [suspended, setSuspended] = useState<string | null>(null);
  const [suspendedNeeds, setSuspendedNeeds] = useState<string | null>(null);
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

  const dirty = useMemo(() => {
    if (present === null) return false;
    if (
      savedSnapshot !== null
      && savedSnapshot.name === present.name
      && savedSnapshot.config === present.config
      && savedSnapshot.goal === present.goal
    ) {
      return false;
    }
    return baseline !== JSON.stringify(present);
  }, [baseline, savedSnapshot, present]);
  const saveForLeave = useCallback(() => saveLeaveRef.current(), []);
  useEffect(() => { onEditingStateChange?.({ dirty, busy, save: saveForLeave }); }, [dirty, busy, onEditingStateChange, saveForLeave]);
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
  const previewReturnTab = useRef<TabId>('edit');
  const [previewFromRules, setPreviewFromRules] = useState(false);
  const [journeyTestRequest, setJourneyTestRequest] = useState(0);
  // Every tab opened in any way — a click, an issue's route, `?tab=rules` —
  // for this draft. Until the site's first publish, the header's primary
  // action leads to the tabs not yet seen before Review (ADR 0178). Opening
  // directly into Review from the checklist treats the tabs as visited.
  const [visitedTabs, setVisitedTabs] = useState<ReadonlySet<TabId>>(() =>
    initialReview ? new Set<TabId>(['edit', 'rules', 'destinations']) : new Set<TabId>([tab]));
  const [editorView, setEditorView] = useState<'edit' | 'flow'>('edit');
  const [unpublishing, setUnpublishing] = useState(false);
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

  const [goals, setGoals] = useState<Loadable<GoalEntry[]>>(LOADING);

  const [changingGoal, setChangingGoal] = useState(false);
  const [changingGoalMounted, setChangingGoalMounted] = useState(false);
  useEffect(() => {
    if (changingGoal) setChangingGoalMounted(true);
  }, [changingGoal]);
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

  const bound = useMemo(
    () => (Array.isArray(config?.destinations) ? (config.destinations as string[]) : []),
    [config?.destinations],
  );

  const [displaySection, setDisplaySection] = useState<string>();
  const configDisplayRules = config?.display_rules;
  const configTargeting = config?.targeting;
  const configFrequency = config?.frequency;
  const configStartsAt = config?.starts_at;
  const configEndsAt = config?.ends_at;
  const configPriority = config?.priority;
  const displayRules = useMemo<DisplayRulesValue>(() => ({
    display_rules: planFrom(configDisplayRules),
    targeting: (configTargeting ?? {}) as Targeting,
    frequency: (configFrequency ?? {}) as Frequency,
    // **Two flat keys, read into one value.** They are stored beside
    // `frequency` and `priority` rather than nested, which is what
    // `PublishedProjection` ships and what `src/Optin/Schedule.php`
    // normalises; the object is this screen's shape for them, because one
    // control writing both is one patch and one undo step.
    schedule: {
      ...(typeof configStartsAt === 'string' ? { starts_at: configStartsAt } : {}),
      ...(typeof configEndsAt === 'string' ? { ends_at: configEndsAt } : {}),
    },
    priority: typeof configPriority === 'number' ? configPriority : 0,
  }), [configDisplayRules, configTargeting, configFrequency, configStartsAt, configEndsAt, configPriority]);

  const displayPlan = displayRules.display_rules;
  const displayAxes = useMemo(
    () => (vocabulary && displayPlan ? summarise(displayRules, vocabulary) : null),
    [vocabulary, displayPlan, displayRules],
  );
  const displaySummary = useMemo(
    () => (displayAxes
      ? `${summaryOf(displayAxes, 'who').text} · ${summaryOf(displayAxes, 'when').text}`
      : __('Review display rules', 'wconvert')),
    [displayAxes],
  );
  const destinationNames = bound.map(id => read(destinations)?.destinations.find(item => item.id === id)?.label).filter((name): name is string => !!name);
  const captureMode = captureModeOf(config);
  const destinationSummary = captureMode === 'local' ? __('Keep in WConvert only', 'wconvert')
    : destinationNames.length === bound.length && bound.length > 0 ? destinationNames.join(' + ')
      : bound.length > 0 ? sprintf(/* translators: %s: how many destinations the campaign sends leads to. */ _n('%s connected destination', '%s connected destinations', bound.length, 'wconvert'), formatCount(bound.length))
        : __('No connected destinations', 'wconvert');

  const template = config?.template as Template | undefined;
  const templateId = typeof config?.template_id === 'string' ? config.template_id : undefined;
  const templates = gallery?.templates;
  const displayType = config === null ? 'popup' : displayTypeOf(config, templates);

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

  const overlay = config === null || displayType !== 'inline';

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
    let active = true;
    getOptin(id)
      .then((optin) => {
        if (!active) return;
        dispatchDraft({ type: 'load', snapshot: { name: optin.name, config: optin.config, goal: optin.goal } });
        setSavedGoal(optin.goal);
        setPublishedAt(optin.published_at);
        setPublishedConfig(optin.published_config ?? null);
        setCanChangeGoal(optin.can_change_goal);
        setAnalyticsParent(optin.parent_id ?? null);
        setUnpublishedChanges(optin.has_unpublished_changes);
        setSuspended(optin.suspended);
        setSuspendedNeeds(optin.suspended_needs ?? null);
        setDeletedAt(optin.deleted_at);
        setSiblingAct(optin.sibling_act);
      })
      .catch((cause: unknown) => { if (active) setFatal(messageOf(cause)); });
    return () => { active = false; };
  }, [id, attempt]);

  useEffect(() => {
    let active = true;
    getRules()
      .then((next) => { if (active) setVocabulary(next); })
      .catch((cause: unknown) => { if (active) setFatal(messageOf(cause)); });
    listTemplates()
      .then((next) => { if (active) setGallery(next); })
      .catch((cause: unknown) => { if (active) setFatal(messageOf(cause)); });
    return () => { active = false; };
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

    let active = true;
    setStats(LOADING);
    readDashboard(null)
      .then((payload) => { if (active) setStats(ready(numbersByOptin(payload)[id] ?? null)); })
      // Not left LOADING, and not swallowed into "no numbers": a failed read is
      // drawn in Campaign details with a way to try again (§13).
      .catch((cause: unknown) => { if (active) setStats(failed(cause)); });
    return () => { active = false; };
  }, [detailsLoaded, id, goal, publishedAt, statsRead]);

  const edit = useCallback((changes: Config, coalesce?: string) => {
    dispatchDraft({ type: 'editConfig', changes, coalesce, at: Date.now() });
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
        dispatchDraft({
          type: 'saved',
          snapshot: { name: optin.name, config: optin.config, goal: optin.goal },
          resetHistory: nextGoal !== undefined,
        });
        setUnpublishedChanges(optin.has_unpublished_changes);
        // And its copy of the Goal wins for the same reason. It is the column
        // the save actually wrote, so a refused correction leaves the band
        // saying what the Optin still holds rather than what was asked for.
        setSavedGoal(optin.goal);
        setCanChangeGoal(optin.can_change_goal);
        setAnalyticsParent(optin.parent_id ?? null);
      });
  };

  const save = (next: Config = config ?? {}, nextGoal?: string) => {
    if (busy) return Promise.resolve();
    setBusy(true);
    setError(null);
    return persistDraft(next, nextGoal).catch(report).finally(() => setBusy(false));
  };
  const saveRef = useRef(save);
  useEffect(() => { saveRef.current = save; });

  const saveAndConfirm = async (): Promise<boolean> => {
    if (busy) return false;
    setBusy(true);
    setError(null);
    try {
      await persistDraft();
      return true;
    } catch (cause: unknown) {
      report(cause);
      return false;
    } finally {
      setBusy(false);
    }
  };
  const saveLeaveRef = useRef(saveAndConfirm);
  useEffect(() => { saveLeaveRef.current = saveAndConfirm; });

  const unpublish = () => {
    if (busy) return;
    setUnpublishing(false);
    setBusy(true);
    setError(null);
    void unpublishOptin(id)
      .then((updated) => {
        setPublishedAt(updated.published_at);
        if (typeof updated.can_change_goal === 'boolean') setCanChangeGoal(updated.can_change_goal);
        setUnpublishedChanges(updated.has_unpublished_changes);
        setSuspended(updated.suspended);
        setSuspendedNeeds(updated.suspended_needs ?? null);
        setDeletedAt(updated.deleted_at);
      })
      .catch(report)
      .finally(() => setBusy(false));
  };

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
      setPublishedConfig(
        'published_config' in accepted && accepted.published_config && typeof accepted.published_config === 'object'
          ? (accepted.published_config as Record<string, unknown>)
          : config,
      );
      setCanChangeGoal(false);
      setUnpublishedChanges(accepted.has_unpublished_changes);
      setSuspended(accepted.suspended);
      setSuspendedNeeds(accepted.suspended_needs ?? null);
      setDeletedAt(accepted.deleted_at);
      dispatchDraft({ type: 'clearSaved' });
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
      if (busy) {
        return;
      }
      dispatchDraft({ type: 'step', move, canChangeGoal });
    },
    [busy, canChangeGoal],
  );

  useBuilderKeyboard({ dirty, busy, saveRef, stepping });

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
  const undoStep = useMemo(() => stepping(undo), [stepping]);
  const redoStep = useMemo(() => stepping(redo), [stepping]);
  const history = useMemo(() => ({
    labels: historyLabels,
    canUndo: past !== null && canUndo(past) && (canChangeGoal || past.past.at(-1)?.goal === goal),
    canRedo: past !== null && canRedo(past) && (canChangeGoal || past.future[0]?.goal === goal),
    undo: undoStep,
    redo: redoStep,
  }), [historyLabels, past, canChangeGoal, goal, undoStep, redoStep]);
  const activeHistory = useMemo(
    () => ({ ...history, canUndo: !busy && history.canUndo, canRedo: !busy && history.canRedo }),
    [history, busy],
  );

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
    dispatchDraft({ type: 'applyCapture', config: result.config, goal: result.goal });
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

  const leave = useCallback(() => (dirty ? setLeaving(true) : onClose()), [dirty, onClose]);

  const openTreeRow = useCallback((row: 'look' | 'reopen' | 'lock') => {
    setTab('edit');
    setOpenRow(row);
    setSelection(null);
    setOpenToken(null);
  }, []);
  const openLook = useCallback(() => openTreeRow('look'), [openTreeRow]);
  const showReopen = useCallback(() => openTreeRow('reopen'), [openTreeRow]);
  const openPreview = useCallback(() => {
    previewReturnTab.current = tab;
    setPreviewFromRules(tab === 'rules');
    setTab('edit');
    setJourneyTestRequest(value => value + 1);
  }, [tab]);

  const preloadRules = useCallback(() => { void loadDisplayRules().catch(() => undefined); }, []);
  const preloadDestinations = useCallback(() => {
    void loadDestinationsEditor().catch(() => undefined);
    void loadSubmissionSettings().catch(() => undefined);
  }, []);
  const preloadPreview = useCallback(() => { void loadJourneyTest().catch(() => undefined); }, []);
  const preloadDetails = useCallback(() => { void loadBuilderDetailsDialog().catch(() => undefined); }, []);
  const handleNameChange = useCallback((value: string) => {
    dispatchDraft({ type: 'editName', name: value, at: Date.now() });
  }, []);
  const handleSave = useCallback(() => { void saveRef.current(); }, []);
  const handleOpenDetails = useCallback(() => {
    detailsTrigger.current = campaignActions.current;
    setDetails(true);
  }, []);

  const canvasTools = useMemo(() => <DeviceControls width={width} onChange={setWidth} />, [width]);
  const canvasTemplate = useMemo(() => {
    const selectedResult = entry?.tree.steps[step]?.results?.find(result => result.id === editingResult);
    return entry && selectedResult
      ? { ...entry, tree: { ...entry.tree, steps: entry.tree.steps.map((screen, index) => index === step ? { ...screen, results: [{ ...selectedResult, when: undefined }] } : screen) } }
      : entry;
  }, [entry, step, editingResult]);

  const policyUrl = adminSettings()?.policyUrl;
  const configContentLock = config?.content_lock;
  const configInlinePlacement = config?.inline_placement;
  const configSubmissionSettings = config?.submission_settings;
  const configUncheckedLinks = config?.unchecked_links;
  const configIntegrationMappings = config?.integration_mappings;
  const readinessOutcome = readinessGoal.status === 'loading'
    ? undefined
    : readinessGoal.status === 'ready'
      ? readinessGoal.data?.outcome ?? null
      : null;

  const hasConfig = config !== null;
  // Defer expensive full-tree readiness walks during rapid typing and color drags.
  const deferredTemplate = useDeferredValue(template);
  const deferredRules = useDeferredValue(displayRules);
  // The campaign's one issue list (ADR 0133): the review, the header count,
  // each screen's warning, each map badge and each tab's dot all read it.
  const issues = useMemo(
    () => (!hasConfig || vocabulary === null
      ? []
      : campaignIssues({
        template: deferredTemplate,
        rules: deferredRules,
        vocabulary,
        displayType,
        contentLock: configContentLock,
        inlinePlacement: configInlinePlacement,
        outcome: readinessOutcome,
        bound,
        destinations: loadedDestinations ?? null,
        captureMode,
        submissionSettings: configSubmissionSettings,
        uncheckedLinks: configUncheckedLinks,
        integrationMappings: configIntegrationMappings,
        privacyGuidance,
        policyUrl,
      })),
    [
      hasConfig,
      vocabulary,
      deferredTemplate,
      deferredRules,
      displayType,
      configContentLock,
      configInlinePlacement,
      readinessOutcome,
      bound,
      loadedDestinations,
      captureMode,
      configSubmissionSettings,
      configUncheckedLinks,
      configIntegrationMappings,
      privacyGuidance,
      policyUrl,
    ],
  );
  // A blocker answered inside the review (a failed goal read) belongs to no tab.
  const blockedTabs = useMemo(
    () => new Set(issues.flatMap(issue => issue.blocks && issue.tab !== null ? [issue.tab] : [])),
    [issues],
  );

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

  const canPreviewReopen = !!reopenControls.preview && !!config.teaser && ['popup', 'slide_in'].includes(displayType);
  const showingReopen = canPreviewReopen && openRow === 'reopen';
  const canPreviewLock = config.content_lock != null && displayType === 'inline' && !!inlinePlacementControls.preview;
  const lockRow = canPreviewLock && openRow === 'lock';
  const reopenLabel = __('Reopen button', 'wconvert');

  const showingLock = canPreviewLock && (tab === 'rules' || (tab === 'edit' && (previewFromRules || lockRow)));
  const previewPane =
    entry === null ? null : (
      <EditorCanvas
        template={canvasTemplate!}
        step={step}
        width={width}
        selected={selection === null ? null : keyOf(selection.path)}
        onSelect={chooseFromPreview}
        displayType={displayType}
        placement={config.placement}
        tools={canvasTools}
        view={CANVAS_VIEW}
        onStage={openLook}
        hint={sprintf(/* translators: %s: the campaign's format in lower case, e.g. “popup” or “slide-in”. */ __('Click anything on the %s to edit it', 'wconvert'), formatWordOf(displayType))}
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

  // Where each issue's fix is, for the review and the screens alike (ADR 0133).
  const issueRoutes: IssueRoutes = {
    // Design-level fixes always open Look so colors/contrast are editable even when a block is selected (#497).
    onEditDesign: openLook,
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
              placement={displayType === 'inline' ? {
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
              onConnect={() => edit({ capture_mode: 'connected' })}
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
      <BuilderHeader
        backRef={back}
        destinationsTabRef={destinationsTab}
        previewButtonRef={previewButton}
        campaignActionsRef={campaignActions}
        backLabel={backLabel}
        name={name}
        onNameChange={handleNameChange}
        busy={busy}
        publishing={publishing}
        dirty={dirty}
        imported={imported}
        unpublishedChanges={unpublishedChanges}
        saved={saved}
        deletedAt={deletedAt}
        publishedAt={publishedAt}
        suspended={suspended}
        goalLabel={entryOfGoal?.label ?? null}
        blockedTabs={blockedTabs}
        attentionId={attentionId}
        small={small}
        mobileView={small && tab === 'edit' && entry !== null ? editorView : null}
        onToggleMobileView={() => setEditorView((current) => current === 'flow' ? 'edit' : 'flow')}
        hasEntry={entry !== null}
        hasTemplate={template !== undefined}
        sitePreview={sitePreview}
        history={activeHistory}
        onLeave={leave}
        onPreview={openPreview}
        onSave={handleSave}
        onPreloadRules={preloadRules}
        onPreloadDestinations={preloadDestinations}
        onPreloadPreview={preloadPreview}
        onPreloadDetails={preloadDetails}
        onImport={() => setTransfer({ action: 'import', config, name })}
        onExport={() => setTransfer({ action: 'export', config, name })}
        onOpenDetails={handleOpenDetails}
        canUnpublish={publishedAt !== null && deletedAt === null}
        onUnpublish={() => setUnpublishing(true)}
        readiness={(
          <ReadinessDialog
            next={nextStep}
            initialOpen={initialReview}
            name={name}
            captureMode={captureMode}
            issues={issues}
            optinId={id}
            optin={{ published_at: publishedAt, deleted_at: deletedAt, suspended, suspended_needs: suspendedNeeds, has_unpublished_changes: unpublishedChanges }}
            dirty={dirty}
            busy={busy}
            goal={readinessGoal}
            goalId={goal ?? ''}
            rules={displayRules}
            vocabulary={vocabulary}
            displayType={displayType}
            placement={config.placement}
            contentLock={config.content_lock}
            teaser={config.teaser}
            inlinePlacement={config.inline_placement}
            bound={bound}
            template={template}
            sampleTemplate={templateId !== undefined ? trees.get(templateId) : undefined}
            draftConfig={config}
            publishedConfig={publishedConfig}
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
        )}
      />
      {error !== null && <PageError message={error} />}
      <div className="wconvert-workspace__body" inert={busy}>
        <TabsContent value="edit" forceMount className="wconvert-workspace__journey">
          <Activity mode={tab === 'edit' ? 'visible' : 'hidden'}>
          {!entry && <EmptyState icon={Blocks} title={__('Choose a template', 'wconvert')} action={<Button onClick={() => setBrowsing(true)}>{__('Browse templates', 'wconvert')}</Button>}>{__('Start from a ready-made template, then make it yours.', 'wconvert')}</EmptyState>}
          {entry && <JourneyEditor displayType={displayType} dirty={dirty} view={editorView} onViewChange={setEditorView} onUndo={history.canUndo ? history.undo : undefined} embedded labels={gallery.labels} onResultSelect={setEditingResult}
            editorCanvas={previewPane}
            elementSelection={selection ?? undefined}
            onClearElement={() => setSelection(null)}
            formSwitch={formSwitch}
            announce={captureSaid}
            look={{ open: lookOpen, onOpen: openLook, colors: lookColors(entry), summary: lookSummary(displayType, chosenName(templateId, templates)) }}
            lookPanel={lookOpen || showingReopen || lockRow ? <ChunkBoundary><Suspense fallback={<RowsSkeleton rows={5} status={__('Loading style controls…', 'wconvert')} />}><DesignSettings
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
                            displayType={displayType}
                            teaser={config.teaser}
                            onTeaserChange={(teaser) => { edit({ teaser }); setOpenRow(teaser ? 'reopen' : 'look'); }}
                            placement={config.placement}
                            onPlacementChange={(placement) => edit({ placement })}
                            pageSummary={displayType === 'inline' ? inlineSummary : undefined}
                            onEditPlacement={goToInlinePlacement}
                          /></Suspense></ChunkBoundary> : undefined}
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
              placement={displayType === 'inline' ? inlineSummary : undefined}
              onDesign={openLook}
              look={<ScopeStyle key={selection.path.join('.')} template={entry} labels={gallery.labels} path={selection.path} openToken={openToken} onOpenToken={setOpenToken} onSelect={chooseFromTree}
                onChange={(next, coalesce) => edit({ template: next }, coalesce)} copied={copiedLook} onCopy={setCopiedLook} width={width === 'narrow' ? 'narrow' : 'tokens'} onWidth={next => setWidth(next === 'narrow' ? 'narrow' : 'own')} />} /> : undefined}
            testRequest={journeyTestRequest} testReturnFocus={previewButton} previewTitle={name || __('Untitled campaign', 'wconvert')}
            whoSeesIt={close => <ChunkBoundary><Suspense fallback={<RowsSkeleton rows={4} status={__('Loading the sample visit…', 'wconvert')} />}><SampleVisit dirty={dirty} template={template} cartRequired={entryOfGoal?.cart_required} act={offered} value={displayRules} vocabulary={vocabulary}
              onClose={close} onOpenSection={section => { close(); setTab('rules'); setRevealSection({ id: section }); }} /></Suspense></ChunkBoundary>} onTestExit={() => setPreviewFromRules(false)} onTestClose={() => { const returnTab = previewReturnTab.current; previewReturnTab.current = 'edit'; setTab(returnTab); }}
            issues={issues} onIssue={issue => followIssue(issue.go, issueRoutes)} primaryChannel={entryOfGoal?.outcome.audience_channel} tree={entry.tree} tokens={entry.tokens} step={shownStep} repairRequest={journeyRepair ?? undefined}
            focusActions={<><HistoryControls history={activeHistory} />
              <Button type="button" variant="outline" disabled={busy || !dirty} onClick={handleSave}>{busy ? __('Saving…', 'wconvert') : __('Save draft', 'wconvert')}</Button></>}
            onChange={(tree, coalesce) => edit({ template: { ...entry, tree } }, coalesce)} onSelect={chooseStep} displaySummary={displaySummary} destinationSummary={destinationSummary}
            deliveryMode={captureMode === 'local' ? 'local' : bound.length > 0 ? 'connected' : 'none'}
            onGoToDesign={openLook}
            onGoToRules={() => setTab('rules')} onGoToDestinations={() => { setTab('destinations'); destinationsTab.current?.focus(); }} />}
          </Activity>
        </TabsContent>
        <TabsContent value="rules" className="wconvert-workspace__secondary">
          <div className="wconvert-workspace__settings">
            <ChunkBoundary>
              <Suspense fallback={<RegionSkeleton label={__('Display rules', 'wconvert')} lines={6} />}>
                {displayEditor()}
              </Suspense>
            </ChunkBoundary>
          </div>
        </TabsContent>
        <TabsContent value="destinations" className="wconvert-workspace__secondary">
          <div className="wconvert-workspace__settings">
            <ChunkBoundary>
              <Suspense fallback={<RegionSkeleton label={__('Destinations', 'wconvert')} lines={4} />}>
                {destinationEditor}
              </Suspense>
            </ChunkBoundary>
          </div>
        </TabsContent>
      </div>
      {detailsLoaded && <DialogChunk open={details} title={__('Campaign details', 'wconvert')} onClose={() => setDetails(false)}>
        <BuilderDetailsDialog
          open={details}
          onOpenChange={setDetails}
          changingGoal={changingGoal}
          onStartChangeGoal={() => { setDetails(false); setChangingGoal(true); }}
          detailsTriggerRef={detailsTrigger}
          id={id}
          name={name}
          config={config}
          gallery={gallery}
          template={template}
          templateId={templateId}
          entry={entry}
          campaignStatus={campaignStatus}
          goal={goal}
          goalEntry={goalEntry}
          entryOfGoal={entryOfGoal}
          goals={goals}
          canChangeGoal={canChangeGoal}
          dirty={dirty}
          unpublishedChanges={unpublishedChanges}
          publishedAt={publishedAt}
          suspended={suspended}
          analyticsParent={analyticsParent}
          detailResults={detailResults}
          displayAxes={displayAxes}
          inlineSummary={inlineSummary}
          bound={bound}
          destinations={destinations}
          onEdit={edit}
        />
      </DialogChunk>}
      <ConfirmDialog
        open={leaving}
        onOpenChange={setLeaving}
        title={__('Leave without saving?', 'wconvert')}
        description={__('Unsaved changes are lost unless you save the draft first. The published version stays as it is.', 'wconvert')}
        confirmLabel={__('Save draft & leave', 'wconvert')}
        confirmDisabled={busy}
        cancelLabel={__('Keep editing', 'wconvert')}
        secondaryLabel={__('Discard changes', 'wconvert')}
        secondaryVariant="destructive"
        secondaryDisabled={busy}
        onSecondary={() => {
          setLeaving(false);
          onClose();
        }}
        returnFocusTo={back}
        onConfirm={() => {
          setLeaving(false);
          void saveAndConfirm().then((ok) => {
            if (ok) onClose();
          });
        }}
      />
      <ConfirmDialog
        open={unpublishing}
        onOpenChange={setUnpublishing}
        title={__('Unpublish campaign?', 'wconvert')}
        description={__('Visitors stop seeing this campaign on your site. Your draft and collected leads stay.', 'wconvert')}
        confirmLabel={__('Unpublish', 'wconvert')}
        cancelLabel={__('Keep published', 'wconvert')}
        returnFocusTo={campaignActions}
        onConfirm={unpublish}
      />

      {/* The dialog's own body while its code loads, not a sentence pinned to the page. */}
      {transfer && <DialogChunk open title={transfer.action === 'export' ? __('Export as template', 'wconvert') : __('Import template', 'wconvert')}
        onClose={() => { setTransfer(null); campaignActions.current?.focus(); }}
        fallback={<TransferSkeleton action={transfer.action} name={transfer.name} onClose={() => { setTransfer(null); campaignActions.current?.focus(); }} />}>
        <TemplateTransferDialog action={transfer.action} optin={id} config={transfer.config}
          design={{ ...(transfer.config.template as Template), name: transfer.name, display_type: displayTypeOf(transfer.config, templates) }}
          onClose={() => { setTransfer(null); campaignActions.current?.focus(); }}
          onApply={patch => {
            if (config !== transfer.config) return __('Your draft changed during import. Close this and review the file again.', 'wconvert');
            dispatchDraft({ type: 'editConfig', changes: patch, at: Date.now(), imported: true });
            setSelection(null); setStep(0); setTransfer(null); campaignActions.current?.focus();
          }} />
      </DialogChunk>}

      {pickerMounted && <DialogChunk open={browsing} title={__('Change template', 'wconvert')} onClose={() => { setBrowsing(false); browse.current?.focus(); }}>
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
      </DialogChunk>}


      {changingGoalMounted && <DialogChunk open={changingGoal} title={__('Change goal', 'wconvert')} onClose={() => { setChangingGoal(false); campaignActions.current?.focus(); }}>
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
      </DialogChunk>}
    </Tabs>
      {template && captureTarget && <DialogChunk open title={__('Change form', 'wconvert')} onClose={() => { setCapturing(null); captureRow.current?.focus(); }}>
        <CaptureChangeDialog open onOpenChange={next => { if (!next) setCapturing(null); }}
          before={template} displayType={displayTypeOf(config, templates)} target={captureTarget} convert={convert} mode={canChangeGoal ? 'apply' : 'copy'} hadForm={hadForm}
          copyName={copyName}
          onConfirm={canChangeGoal ? applyCapture : copyCapture} returnFocusTo={captureRow} />
      </DialogChunk>}
    </CampaignPreviewDeadline>
    </CaptureRequest.Provider>
    </CountsNothing.Provider>
  );
}
