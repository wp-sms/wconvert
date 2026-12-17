import { Suspense, lazy, type RefObject } from 'react';
import { __ } from '@wordpress/i18n';
import { CampaignAnalytics } from '../analyticsIntegration';
import { CampaignOccasion } from '../occasions/CampaignOccasion';
import { ProductActivityReport } from '../stats/ProductActivityReport';
import { JourneyReport } from '../stats/JourneyReport';
import { Button } from '../components/ui/button';
import { AdminDialog, AdminDialogBody, AdminDialogContent, AdminDialogFooter, AdminDialogHeader } from '../components/ui/admin-dialog';
import { Disclosure } from '../shell/Disclosure';
import { RowsSkeleton } from '../shell/RowsSkeleton';
import { read, type Loadable } from '../shell/loadable';
import { StatusBadge } from '../optins/StatusBadge';
import { ForDevelopers } from '../optins/DetailsDialog';
import { CampaignSummary, GoalLine, HowItRuns, type CampaignResults } from '../optins/CampaignSummary';
import { campaignFacts, factAct, linksIn } from '../optins/campaignFacts';
import { CampaignThumbnail } from '../optins/designChunks';
import { offerableGoals } from '../goals/GoalCard';
import type { GoalEntry } from '../goals/api';
import type { DestinationsPayload } from '../destinations/api';
import { capturedFields } from '../destinations/requirements';
import { destinationsSaid, primaryMappings } from './destinations';
import type { AxisSummaries } from './rules/summaries';
import { adminSettings } from '../settings';
import { reportHref } from '../nav';
import type { OptinStatus } from '../optins/api';
import type { TemplateEntry, TemplateIndex } from '../templates/api';
import type { Template } from '@renderer/types';
import { displayTypeOf, withdrawnNote, type BuilderConfig } from './builderHelpers';

const DevExport = lazy(() => import('./DevExport').then((module) => ({ default: module.DevExport })));
const PayloadMeter = lazy(() => import('./PayloadMeter').then((module) => ({ default: module.PayloadMeter })));

export interface BuilderDetailsDialogProps {
  readonly open: boolean;
  readonly onOpenChange: (open: boolean) => void;
  readonly changingGoal: boolean;
  readonly onStartChangeGoal: () => void;
  readonly detailsTriggerRef: RefObject<HTMLButtonElement | null>;
  readonly id: string;
  readonly name: string;
  readonly config: BuilderConfig;
  readonly gallery: TemplateIndex;
  readonly template: Template | undefined;
  readonly templateId: string | undefined;
  readonly entry: TemplateEntry | null;
  readonly campaignStatus: OptinStatus;
  readonly goal: string | null;
  readonly goalEntry: Loadable<GoalEntry | null>;
  readonly entryOfGoal: GoalEntry | null;
  readonly goals: Loadable<GoalEntry[]>;
  readonly canChangeGoal: boolean;
  readonly dirty: boolean;
  readonly unpublishedChanges: boolean;
  readonly publishedAt: string | null;
  readonly suspended: string | null;
  readonly analyticsParent: string | null;
  readonly detailResults: CampaignResults;
  readonly displayAxes: AxisSummaries | null;
  readonly inlineSummary: string;
  readonly bound: readonly string[];
  readonly destinations: Loadable<DestinationsPayload>;
  readonly onEdit: (changes: BuilderConfig, coalesce?: string) => void;
}

export function BuilderDetailsDialog({
  open,
  onOpenChange,
  changingGoal,
  onStartChangeGoal,
  detailsTriggerRef,
  id,
  name,
  config,
  gallery,
  template,
  templateId,
  entry,
  campaignStatus,
  goal,
  goalEntry,
  entryOfGoal,
  goals,
  canChangeGoal,
  dirty,
  unpublishedChanges,
  publishedAt,
  suspended,
  analyticsParent,
  detailResults,
  displayAxes,
  inlineSummary,
  bound,
  destinations,
  onEdit,
}: BuilderDetailsDialogProps) {
  const templates = gallery.templates;
  const format = displayTypeOf(config, templates);

  return (
    <AdminDialog open={open} onOpenChange={onOpenChange}>
      <AdminDialogContent size="md" className="wconvert-optin-details" onCloseAutoFocus={(event) => {
        event.preventDefault();
        if (!changingGoal) detailsTriggerRef.current?.focus();
      }}>
        {open && (
          <>
            <AdminDialogHeader
              title={name || __('Untitled campaign', 'wconvert')}
              badge={<StatusBadge status={campaignStatus} />}
              meta={<GoalLine goal={goalEntry} goalId={goal ?? ''} also={dirty ? __('Unsaved changes', 'wconvert') : unpublishedChanges ? __('Unpublished changes', 'wconvert') : null} />}
            />
            <AdminDialogBody className="wconvert-campaign-detail__body">
              {/* The list's Details body, read live from this draft (ADR 0138); the editor's own sections follow it. */}
              <CampaignSummary
                notes={[
                  suspended,
                  publishedAt !== null && (dirty || unpublishedChanges) ? __('The previous version is still published. Review & publish to replace it.', 'wconvert') : null,
                  withdrawnNote(templateId === undefined ? undefined : gallery.withdrawn?.[templateId]),
                ].filter((note): note is string => !!note)}
                thumbnail={template !== undefined && template.tree.steps.length > 0
                  ? <div className="wconvert-campaign-thumbnail"><CampaignThumbnail template={template} displayType={format} /></div>
                  : undefined}
                goal={goalEntry}
                goalAction={goals.status === 'ready' && offerableGoals(goals.data, 'creation_flow', goal ?? '').length > 1 && (
                  <Button type="button" variant="outline" onClick={onStartChangeGoal}>
                    {canChangeGoal ? __('Change goal', 'wconvert') : __('Duplicate for another goal', 'wconvert')}
                  </Button>
                )}
                results={detailResults}
                status={campaignStatus}
                howItRuns={displayAxes && <HowItRuns facts={campaignFacts({
                  rules: displayAxes,
                  where: format === 'inline' ? { text: config.content_lock == null && config.inline_placement == null ? __('Where you place its block or shortcode', 'wconvert') : inlineSummary } : undefined,
                  act: factAct(template, entryOfGoal?.outcome),
                  forwarding: destinationsSaid(bound, read(destinations)?.destinations ?? null, capturedFields(template), primaryMappings(config.integration_mappings, template)),
                  links: linksIn(template),
                })} />}
                developers={<ForDevelopers value={id} variant={analyticsParent !== null} />}
              >
                <CampaignOccasion value={typeof config.occasion === 'string' ? config.occasion : undefined} onChange={(occasion) => onEdit({ occasion })} />
                <CampaignAnalytics value={config.analytics} parentId={analyticsParent} onChange={(analytics) => onEdit({ analytics })} />
                {/* Under the dialog's own h2, among its h3 sections. */}
                {id && <><ProductActivityReport id={id} level={3} /><JourneyReport id={id} level={3} /></>}
                {entry && adminSettings()?.dev === true && (
                  <Disclosure variant="inline" title={__('Developer tools', 'wconvert')}>
                    <Suspense fallback={<RowsSkeleton rows={3} status={__('Loading developer tools…', 'wconvert')} />}>
                      <PayloadMeter template={entry} />
                      <DevExport entry={entry} onChange={(next) => onEdit({ template: next })} />
                    </Suspense>
                  </Disclosure>
                )}
              </CampaignSummary>
            </AdminDialogBody>
            <AdminDialogFooter back={<Button type="button" variant="outline" onClick={() => onOpenChange(false)}>{__('Done', 'wconvert')}</Button>}>
              <Button variant="outline" asChild><a href={reportHref({ optinId: id })}>{__('View report', 'wconvert')}</a></Button>
            </AdminDialogFooter>
          </>
        )}
      </AdminDialogContent>
    </AdminDialog>
  );
}
