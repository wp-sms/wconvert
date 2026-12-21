import { lazy, useEffect, useId, useRef, useState } from 'react';
import { __, _n, sprintf } from '@wordpress/i18n';
import { ArrowLeft, TriangleAlert } from 'lucide-react';
import { Button } from '../components/ui/button';
import { DialogChunk } from './builderHelpers';
import type { OptinState } from '../optins/api';
import { formatCount } from '../lib/format';
import type { Loadable } from '../shell/loadable';
import type { MappingsByDestination } from '../destinations/requirements';
import type { JourneyRepair } from './structure/journeyReadiness';
import type { CampaignIssue } from './readiness/campaignIssues';
import type { CaptureMode } from './captureMode';
import type { Path } from './panel';
import type { RuleVocabulary } from './api';
import type { DisplayRulesValue } from './rules/summaries';
import type { Destination } from '../destinations/api';
import type { GoalEntry } from '../goals/api';
import type { Template } from '@renderer/types';

const loadReadinessReviewDialog = () => import('./ReadinessReviewDialog');
const ReadinessReviewDialog = lazy(() => loadReadinessReviewDialog().then((module) => ({ default: module.ReadinessReviewDialog })));

export interface ReadinessDialogProps {
  /**
   * Before the site's first publish, the tab the header leads to next instead
   * of opening the review (ADR 0178). Absent, the button opens the review.
   */
  readonly next?: { readonly label: string; readonly onGo: () => void };
  /** Opens the review dialog automatically once on mount (e.g. from Getting Started Step 2). */
  readonly initialOpen?: boolean;
  /** The campaign's name: the dialog is about it, so it is the title. */
  readonly name?: string;
  readonly captureMode?: CaptureMode;
  /** The campaign's one issue list (ADR 0133): the same one every other count reads. */
  readonly issues: readonly CampaignIssue[];
  readonly optinId: string;
  readonly optin: OptinState;
  readonly dirty: boolean;
  readonly busy: boolean;
  readonly goal: Loadable<GoalEntry | null>;
  readonly goalId: string;
  readonly rules: DisplayRulesValue;
  readonly vocabulary: RuleVocabulary;
  readonly displayType: string;
  readonly placement?: unknown;
  readonly contentLock?: unknown;
  readonly teaser?: unknown;
  readonly inlinePlacement?: unknown;
  readonly bound: readonly string[];
  readonly template: Template | undefined;
  /** Unmodified library template for strict pre-publish sample placeholder reminders. */
  readonly sampleTemplate?: Template;
  /** Current draft config, paired with publishedConfig to summarize changes on live campaigns. */
  readonly draftConfig?: Record<string, unknown> | null;
  readonly publishedConfig?: Record<string, unknown> | null;
  readonly destinations: readonly Destination[] | null;
  /** The first signup's field mappings: a mapped field is sent, not "saved only" (#365). */
  readonly mappings?: MappingsByDestination;
  readonly fieldLabels: Readonly<Record<string, string>>;
  readonly privacyGuidance?: boolean;
  readonly onGoTo: (path: Path) => void;
  readonly onGoToSchedule: () => void;
  readonly onGoToRules: (section: string) => void;
  readonly onGoToDestinations: () => void;
  readonly onGoToDesign: () => void;
  readonly onGoToPlacement?: () => void;
  readonly onEditDesign: () => void;
  /** Opens the Look panel: colors, fonts, position and the reopen button. */
  readonly onGoToLook?: () => void;
  readonly onEditJourney?: (repair?: JourneyRepair) => void;
  readonly onPreview: () => void;
  /** Saves any unsaved draft before promoting it; rejects without hiding the dialog. */
  readonly onPublish: () => Promise<void>;
  /** Switches a list campaign to Keep in WConvert only, in place (ADR 0132). */
  readonly onKeepLocal?: () => void;
  /** Reads the campaign's goal again after a failed read. */
  readonly onRetryGoal?: () => void;
}

export function ReadinessDialog(props: ReadinessDialogProps) {
  const { next, initialOpen = false, issues, busy } = props;
  const [open, setOpen] = useState(false);
  const [mounted, setMounted] = useState(false);
  const [session, setSession] = useState(0);
  const [dismissedReminders, setDismissedReminders] = useState<ReadonlySet<string>>(() => new Set());
  // After jumping to fix a blocker or to change a row, the way back stays on
  // screen: until the blockers are fixed, or until the review is reopened.
  const [resume, setResume] = useState<'blocker' | 'row' | false>(false);
  const trigger = useRef<HTMLButtonElement>(null);
  const afterClose = useRef<(() => void) | null>(null);
  const openedInitially = useRef(false);
  const reasonId = useId();

  useEffect(() => {
    if (!initialOpen || openedInitially.current || busy) return;
    openedInitially.current = true;
    setMounted(true);
    setResume(false);
    setSession((value) => value + 1);
    setOpen(true);
  }, [initialOpen, busy]);

  const blockingCount = issues.reduce((count, issue) => count + (issue.blocks ? 1 : 0), 0);
  const reviewCount = issues.length;
  const resumable = resume === 'row' || (resume === 'blocker' && blockingCount > 0);
  const preload = () => { void loadReadinessReviewDialog().catch(() => undefined); };
  const reopen = () => {
    setMounted(true);
    setResume(false);
    setSession((value) => value + 1);
    setOpen(true);
  };

  return (
    <>
      {resumable && !open && (
        <Button type="button" variant="outline" className="wconvert-readiness__resume" disabled={busy} onPointerEnter={preload} onFocus={preload} onClick={reopen}>
          <ArrowLeft aria-hidden="true" className="rtl:-scale-x-100" />
          {blockingCount > 0 ? sprintf(
            /* translators: %s: how many items still block publishing. */
            _n('Back to review · %s left', 'Back to review · %s left', blockingCount, 'wconvert'),
            formatCount(blockingCount),
          ) : __('Back to review', 'wconvert')}
        </Button>
      )}
      <Button
        ref={trigger}
        variant="brand"
        disabled={busy}
        aria-describedby={!next && blockingCount > 0 ? `${reasonId}-count` : undefined}
        onPointerEnter={next ? undefined : preload}
        onFocus={next ? undefined : preload}
        onClick={next?.onGo ?? reopen}
      >
        {!next && reviewCount > 0 && <TriangleAlert aria-hidden="true" />}
        {next?.label ?? __('Review & publish', 'wconvert')}
        {!next && blockingCount > 0 && <span id={`${reasonId}-count`} hidden>{sprintf(
          /* translators: %s: how many items block publishing. */
          _n('%s item blocks publishing', '%s items block publishing', blockingCount, 'wconvert'),
          formatCount(blockingCount),
        )}</span>}
        {!next && blockingCount > 0 && (
          <span className="wconvert-readiness__count" aria-hidden="true">
            {sprintf(/* translators: %s: how many items block publishing. */ _n('%s to fix', '%s to fix', blockingCount, 'wconvert'), formatCount(blockingCount))}
          </span>
        )}
      </Button>
      {mounted && (
        <DialogChunk open={open} title={__('Review & publish', 'wconvert')} onClose={() => { setOpen(false); trigger.current?.focus(); }}>
          <ReadinessReviewDialog
            {...props}
            open={open}
            session={session}
            dismissedReminders={dismissedReminders}
            onDismissReminder={(key) => setDismissedReminders((prev) => new Set([...prev, key]))}
            onOpenChange={setOpen}
            onResumeChange={setResume}
            triggerRef={trigger}
            afterCloseRef={afterClose}
          />
        </DialogChunk>
      )}
    </>
  );
}
