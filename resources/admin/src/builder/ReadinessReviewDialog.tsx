import { useEffect, useId, useState, type ReactNode, type RefObject } from 'react';
import { __, _n, sprintf } from '@wordpress/i18n';
import { Check, Eye, TriangleAlert } from 'lucide-react';
import { Button } from '../components/ui/button';
import {
  AdminDialog,
  AdminDialogBody,
  AdminDialogContent,
  AdminDialogFooter,
  AdminDialogHeader,
} from '../shell/AdminDialog';
import { StatusBadge } from '../optins/StatusBadge';
import { statusOf } from '../optins/api';
import { FactList } from '../shell/FactList';
import { GuideLink, SuspensionGuideLink } from '../shell/GuideLink';
import { GUIDES, docsUrl } from '../shell/docs';
import { campaignFacts, defaultRows, factAct, linksIn } from '../optins/campaignFacts';
import { isFreeInstall } from '../goals/availability';
import { formatCount, humanize, labelOf } from '../lib/format';
import { messageOf } from '../shell/loadable';
import { destinationsSaid } from './destinations';
import { capturedFields } from '../destinations/requirements';
import { type JourneyRepair } from './structure/journeyReadiness';
import { capturesTaken } from './structure/tree';
import { summarise, summaryOf } from './rules/summaries';
import { ISSUE, consentIn, followIssue, type CampaignIssue, type IssueRoutes } from './readiness/campaignIssues';
import { placeholderReminders, summarizeDraftChanges } from './readiness/publishChanges';
import { PlacementGuidance } from './PlacementGuidance';
import { inlinePlacementLabel } from '../inlinePlacement';
import { physicalPlacementLabel, resolvedPlacement } from './PlacementControl';
import { useDirection } from '../hooks/useDirection';
import { CampaignThumbnail } from '../optins/designChunks';
import { CampaignOverview, GoalLine, GoalMeasure } from '../optins/CampaignSummary';
import type { ReadinessDialogProps } from './ReadinessDialog';

const handoffIssueOf = (issues: readonly CampaignIssue[]) => issues.some(issue => issue.key === ISSUE.handoff);

/** A blocker's fix, named for where it takes the merchant. */
function fixLabel(issue: CampaignIssue): string {
  switch (issue.go.to) {
    case 'destinations': return __('Choose a service', 'wconvert');
    case 'rules': case 'schedule': return __('Fix in Display rules', 'wconvert');
    case 'library': return __('Choose a template', 'wconvert');
    case 'placement': return __('Fix placement', 'wconvert');
    default: return __('Fix in the editor', 'wconvert');
  }
}

export interface ReadinessReviewDialogProps extends ReadinessDialogProps {
  readonly open: boolean;
  readonly session: number;
  readonly dismissedReminders?: ReadonlySet<string>;
  readonly onDismissReminder?: (key: string) => void;
  readonly onOpenChange: (open: boolean) => void;
  readonly onResumeChange: (resume: 'blocker' | 'row' | false) => void;
  readonly triggerRef: RefObject<HTMLButtonElement | null>;
  readonly afterCloseRef: RefObject<(() => void) | null>;
}

export function ReadinessReviewDialog({
  open,
  session,
  dismissedReminders,
  onDismissReminder,
  onOpenChange,
  onResumeChange,
  triggerRef,
  afterCloseRef,
  name = '',
  captureMode = 'local',
  issues,
  optinId,
  optin,
  dirty,
  goal,
  goalId,
  rules,
  vocabulary,
  displayType,
  placement,
  contentLock,
  teaser,
  inlinePlacement,
  bound,
  template,
  sampleTemplate,
  draftConfig,
  publishedConfig,
  destinations,
  mappings,
  fieldLabels,
  privacyGuidance = false,
  onGoTo,
  onGoToSchedule,
  onGoToRules,
  onGoToDestinations,
  onGoToDesign,
  onGoToPlacement = onGoToDesign,
  onEditDesign,
  onGoToLook = onEditDesign,
  onEditJourney = onEditDesign,
  onPreview,
  onPublish,
  onKeepLocal,
  onRetryGoal,
}: ReadinessReviewDialogProps) {
  const direction = useDirection();
  const [publishing, setPublishing] = useState(false);
  const [published, setPublished] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [errorRepair, setErrorRepair] = useState<JourneyRepair | null>(null);
  const reasonId = useId();

  useEffect(() => {
    setPublished(false);
    setError(null);
    setErrorRepair(null);
  }, [session]);

  const jump = (action: () => void, from: 'blocker' | 'row' | false = false) => {
    if (publishing) return;
    afterCloseRef.current = action;
    onResumeChange(from);
    onOpenChange(false);
  };

  const publish = async () => {
    setPublishing(true);
    setError(null);
    setErrorRepair(null);
    try {
      await onPublish();
      setPublished(true);
    } catch (cause) {
      setError(messageOf(cause));
      const refusal = cause as { code?: unknown; data?: { issue?: unknown } } | null;
      if (refusal?.code === 'wconvert_optin_form_incomplete' && refusal.data?.issue === 'products') {
        const result = template?.tree.steps.find(screen => screen.kind === 'result' && (screen.products_required || screen.results?.some(result => result.product_filter)));
        if (result) {
          const filtered = result.results?.find(variant => variant.product_filter);
          setErrorRepair({ screenId: result.id, section: 'content', ...(filtered ? { resultId: filtered.id } : { focus: 'products-required' as const }) });
        }
      }
    } finally {
      setPublishing(false);
    }
  };

  const renderContent = () => {
    const where = destinationsSaid(bound, destinations, capturedFields(template), mappings);
    const overlay = displayType !== 'inline';
    const position = physicalPlacementLabel(displayType, placement, direction);
    const summaries = summarise(rules, vocabulary);
    const hasDesign = template !== undefined && template.tree.steps.length > 0;
    const captures = hasDesign ? capturesTaken(template.tree) : [];
    const outcome = goal.status === 'ready' ? goal.data?.outcome : undefined;
    const visibleConsentPath = template ? consentIn(template, true) : null;
    const reviewsPrivacy = privacyGuidance && captures.length > 0;
    const expectsConsent = reviewsPrivacy && outcome?.audience_channel != null;
    const blocking = issues.filter(issue => issue.blocks);
    // Privacy's own problems are review items now; its one fact line is Consent (ADR 0138).
    const reminders = placeholderReminders(template, sampleTemplate)
      .filter(reminder => !dismissedReminders?.has(reminder.key));
    const warnings: Array<CampaignIssue & { readonly dismissible?: boolean }> = [
      ...issues.filter(issue => !issue.blocks && (issue.section === undefined || issue.section === 'privacy')),
      ...reminders,
    ];
    const draftChanges = optin.published_at !== null && (dirty || optin.has_unpublished_changes)
      ? summarizeDraftChanges(draftConfig, publishedConfig)
      : [];
    const unchecked = bound.length > 0 && destinations === null ? [__('Destination details could not be checked. Open Destinations to refresh them.', 'wconvert')] : [];
    const forwarding = captureMode === 'local' || bound.length === 0
      ? {
          said: captureMode === 'local' ? __('Kept in WConvert only', 'wconvert') : __('Saved in Leads', 'wconvert'),
          problems: [...(handoffIssueOf(issues) ? [__('No service chosen yet', 'wconvert')] : []), ...unchecked],
        }
      : { said: where.said, problems: [...where.problems, ...unchecked] };
    const go = (label: string, action: () => void) => <button type="button" className="wconvert-readiness__go" onClick={() => jump(action)}>{label}</button>;
    const placementSaid = overlay
      ? position === null && teaser == null ? undefined : { text: <>
          {position !== null && go(position, onGoToLook)}
          {teaser != null && ['popup', 'slide_in'].includes(displayType) && <span className="block text-note text-muted-foreground">{__('A reopen button follows visitors to eligible pages after they close it.', 'wconvert')}</span>}
          {displayType === 'floating_bar' && resolvedPlacement(displayType, placement) === 'block_start' && <span className="block text-note text-muted-foreground">{__('A top bar moves the page down. Check your site header.', 'wconvert')}</span>}
        </> }
      : { text: <>
          {go(contentLock != null ? __('Content lock', 'wconvert') : inlinePlacementLabel(inlinePlacement) ?? __('Where you place its block or shortcode', 'wconvert'), onGoToPlacement)}
          {contentLock != null && <span className="block text-note text-muted-foreground">{__('Unlocks last 30 days per browser. Readable if the form can’t load.', 'wconvert')}</span>}
        </> };
    // Every row is a way to the tab that changes it; Back to review returns here.
    const facts = campaignFacts({
      rules: summaries,
      onRule: (section) => jump(() => onGoToRules(section), 'row'),
      onDestinations: () => jump(onGoToDestinations, 'row'),
      defaults: defaultRows(rules, captureMode, !isFreeInstall()),
      act: factAct(template, outcome),
      forwarding,
      links: linksIn(template),
      placement: placementSaid,
      collects: captures.length > 0 ? captures.map((field) => labelOf(field, fieldLabels, humanize(field))).join(', ') : undefined,
      consent: reviewsPrivacy
        ? expectsConsent
          ? visibleConsentPath === null ? { text: __('No checkbox on the form', 'wconvert'), attention: true } : { text: __('Checkbox on the form', 'wconvert') }
          : { text: __('Not asked on this form', 'wconvert') }
        : undefined,
    });
    const routes: IssueRoutes = { onGoTo, onGoToSchedule, onGoToRules, onGoToDestinations, onGoToDesign, onGoToPlacement, onEditDesign, onEditJourney, onRetryGoal };
    const fix = (issue: CampaignIssue, fromBlocker = false) => jump(() => followIssue(issue.go, routes), fromBlocker && 'blocker');
    const isPublished = optin.published_at !== null;
    const current = isPublished && !dirty && !optin.has_unpublished_changes;

    // A refused Publish keeps focus and says why (§9): busy is `disabled`,
    // refused is `aria-disabled` with this sentence as its description.
    const refusal = optin.deleted_at !== null
      ? __('This campaign is in the trash. Restore it before publishing.', 'wconvert')
      : current
        ? __('Your saved draft matches the published version.', 'wconvert')
        : blocking.length > 0
          ? _n('Fix the item above first.', 'Fix the items above first.', blocking.length, 'wconvert')
          : null;

    return (
      <>
        <AdminDialogHeader
          title={name || __('Untitled campaign', 'wconvert')}
          badge={<StatusBadge status={statusOf(optin)} />}
          meta={<GoalLine goal={goal} goalId={goalId} also={!published && (dirty || optin.has_unpublished_changes) ? __('Unpublished changes', 'wconvert') : null} />}
        />
        <AdminDialogBody inert={publishing}>
          {optin.suspended !== null && (
            <p className="wconvert-launch-review__notice">
              {optin.suspended}
              <SuspensionGuideLink needs={optin.suspended_needs} />
            </p>
          )}
          {published ? (
            <div className="wconvert-launch-review__success" role="status">
              <Check aria-hidden="true" />
              <div>
                {/* Published but held back by the site: say so rather than "live". */}
                <strong>{optin.suspended !== null ? __('Published, but suspended.', 'wconvert') : __('It’s live.', 'wconvert')}</strong>
                <p>{optin.suspended !== null ? __('Visitors don’t see it until the issue above is resolved.', 'wconvert') : sprintf(
                  /* translators: %s: where, to whom and when it shows, e.g. "Entire site · Everyone · Right away". */
                  __('Visitors see it: %s', 'wconvert'),
                  (['where', 'who', 'when'] as const).map((id) => summaryOf(summaries, id).text).join(' · '),
                )}</p>
              </div>
            </div>
          ) : (
            <>
              {/* One callout for what blocks publishing, each with its fix (ADR 0138). */}
              {blocking.length > 0 && (
                <section role="alert" className="wconvert-launch-review__blockers" aria-labelledby={`${reasonId}-blockers`}>
                  <h3 id={`${reasonId}-blockers`}>
                    <TriangleAlert aria-hidden="true" />
                    {sprintf(
                      /* translators: %s: how many items block publishing. */
                      _n('%s thing to fix before publishing', '%s things to fix before publishing', blocking.length, 'wconvert'),
                      formatCount(blocking.length),
                    )}
                  </h3>
                  <ul>
                    {blocking.map((problem) => (
                      <li key={problem.key}>
                        <p>{problem.said}</p>
                        <div className="wconvert-launch-review__fixes">
                          {problem.offersRetry && onRetryGoal
                            ? <Button type="button" variant="outline" onClick={onRetryGoal}>{__('Try again', 'wconvert')}</Button>
                            : <Button type="button" variant="outline" onClick={() => fix(problem, true)}>{fixLabel(problem)}</Button>}
                          {problem.offersKeepLocal && onKeepLocal && <Button type="button" variant="outline" onClick={onKeepLocal}>{__('Keep in WConvert only', 'wconvert')}</Button>}
                        </div>
                      </li>
                    ))}
                  </ul>
                  <p><GuideLink href={docsUrl(GUIDES.publishBlocked, 'publication-blockers')}>{__('What each check means', 'wconvert')}</GuideLink></p>
                </section>
              )}
              <section className="wconvert-launch-review__section wconvert-launch-review__overview">
                <CampaignOverview thumbnail={hasDesign && <div className="wconvert-campaign-thumbnail"><CampaignThumbnail template={template} displayType={displayType} /></div>}>
                  {!hasDesign && <p>{__('No template chosen yet.', 'wconvert')} <Button type="button" variant="link" onClick={() => jump(onGoToDesign)}>{__('Browse templates', 'wconvert')}</Button></p>}
                  {/* What counts as success, said where publishing is decided (ADR 0183). */}
                  <GoalMeasure goal={goal} />
                </CampaignOverview>
              </section>
              {draftChanges.length > 0 && (
                <ReviewSection title={__('Changes since live', 'wconvert')}>
                  <ul className="wconvert-launch-review__changes">
                    {draftChanges.map((item) => (
                      <li key={item}>{item}</li>
                    ))}
                  </ul>
                </ReviewSection>
              )}
              <ReviewSection title={__('How it runs', 'wconvert')}>
                <FactList facts={facts} />
                {displayType === 'fullscreen' && (
                  <p className="text-note text-muted-foreground">{__('Fullscreen covers the page. Avoid opening right away. Check it on mobile.', 'wconvert')}</p>
                )}
                {bound.length > 0 && (
                  <p className="text-note text-muted-foreground">
                    {__('Publishing does not test delivery.', 'wconvert')}{' '}
                    <button type="button" className="wconvert-readiness__go" onClick={() => jump(onGoToDestinations, 'row')}>
                      {__('Send a test first', 'wconvert')}
                    </button>
                  </p>
                )}
              </ReviewSection>
              {warnings.length > 0 && (
                <ReviewSection
                  title={sprintf(
                    /* translators: %s: how many warnings to look at before publishing; none of them block it. */
                    _n('%s thing to review', '%s things to review', warnings.length, 'wconvert'),
                    formatCount(warnings.length),
                  )}
                >
                  <ul className="wconvert-launch-review__warnings">
                    {warnings.map((problem) => (
                      <li key={problem.key}>
                        {problem.key === ISSUE.policyPage
                          ? <>{problem.said}{' '}<a href="options-privacy.php" target="_blank" rel="noreferrer">{__('Set the Privacy Policy page', 'wconvert')}</a></>
                          : problem.dismissible && onDismissReminder
                            ? <span className="wconvert-launch-review__reminder-row">
                                <button type="button" className="wconvert-readiness__go" onClick={() => fix(problem)}>{problem.said}</button>
                                <button type="button" className="wconvert-launch-review__dismiss" onClick={() => onDismissReminder(problem.key)}>{__('Dismiss', 'wconvert')}</button>
                              </span>
                            : <button type="button" className="wconvert-readiness__go" onClick={() => fix(problem)}>{problem.said}</button>}
                      </li>
                    ))}
                  </ul>
                </ReviewSection>
              )}
            </>
          )}
          {(published || current) && (
            <PlacementGuidance
              optinId={optinId}
              displayType={displayType}
              placement={placement}
              inlinePlacement={inlinePlacement}
              contentLock={contentLock}
              published={published || isPublished}
              // Any page rule, including one that leaves pages out, may leave the homepage out too.
              everywhere={(rules.targeting.include ?? []).length === 0 && (rules.targeting.exclude ?? []).length === 0}
            />
          )}
        </AdminDialogBody>
        <AdminDialogFooter
          back={published
            ? <Button variant="outline" onClick={() => onOpenChange(false)}>{__('Done', 'wconvert')}</Button>
            : hasDesign && <Button variant="outline" disabled={publishing} onClick={() => jump(onPreview)}><Eye aria-hidden="true" />{__('Preview', 'wconvert')}</Button>}
          note={published ? null : (
            <span id={reasonId}>
              {refusal ?? (dirty
                ? __('Publishing saves your latest edits first.', 'wconvert')
                : isPublished
                  ? __('This replaces the published version with your saved draft.', 'wconvert')
                  : null)}
            </span>
          )}
          error={error !== null && (
            <>
              {error}
              {errorRepair && (
                <>
                  {' '}
                  <button type="button" className="wconvert-readiness__go" onClick={() => jump(() => onEditJourney(errorRepair))}>
                    {__('Review product requirements', 'wconvert')}
                  </button>
                </>
              )}
            </>
          )}
        >
          {!published && (
            <Button
              type="button"
              disabled={publishing}
              aria-disabled={refusal !== null || undefined}
              aria-describedby={refusal !== null ? reasonId : undefined}
              onClick={() => { if (refusal === null) void publish(); }}
            >
              {publishing
                ? __('Publishing…', 'wconvert')
                : dirty
                  ? __('Save & publish', 'wconvert')
                  : isPublished
                    ? __('Publish changes', 'wconvert')
                    : __('Publish campaign', 'wconvert')}
            </Button>
          )}
        </AdminDialogFooter>
      </>
    );
  };

  return (
    <AdminDialog
      open={open}
      onOpenChange={(next) => {
        if (!publishing) onOpenChange(next);
      }}
    >
      <AdminDialogContent
        size="md"
        className="wconvert-launch-review"
        showCloseButton={!publishing}
        onCloseAutoFocus={(event) => {
          event.preventDefault();
          const action = afterCloseRef.current;
          afterCloseRef.current = null;
          if (action) action();
          else triggerRef.current?.focus();
        }}
      >
        {open && renderContent()}
      </AdminDialogContent>
    </AdminDialog>
  );
}

function ReviewSection({ title, children }: { readonly title: string; readonly children: ReactNode }) {
  return (
    <section className="wconvert-launch-review__section">
      <div className="wconvert-launch-review__section-head">
        <h3>{title}</h3>
      </div>
      {children}
    </section>
  );
}
