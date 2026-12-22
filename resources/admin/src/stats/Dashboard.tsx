import { ReportNavigationProvider, ReportShortcuts, ReportTarget, useReportJump } from './ReportNavigation';
import { DeliveryAttention } from './DeliveryAttention';
import { CommerceReport, reportExtensions, type CommerceSummary } from './extensions';
import { Interests } from './Interests';
import { Insights } from './Insights';
import { ProductActivityReport } from './ProductActivityReport';
import { JourneyReport } from './JourneyReport';
import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { __, _n, sprintf } from '@wordpress/i18n';
import {
  ArrowDown,
  ArrowUpRight,
  Download,
  Mail,
  Megaphone,
  MousePointerClick,
  ChartColumn,
  Plus,
} from 'lucide-react';
import { Button } from '../components/ui/button';
import { PageAction, PageHeading } from '../shell/PageActions';
import { PageError, Region, RegionErrorState } from '../shell/Region';
import { Disclosure } from '../shell/Disclosure';
import { EmptyState } from '../shell/EmptyState';
import { GUIDES, docsUrl } from '../shell/docs';
import { InfoTip } from '../shell/InfoTip';
import { CheckRow } from '../shell/CheckRow';
import { DateRangePicker, type DatePreset, type DateRange } from '../shell/DateRangePicker';
import {
  LOADING,
  failed,
  messageOf,
  ready,
  type Loadable,
} from '../shell/loadable';
import { createHref, isReportOverview, reportHref, type ReportQuery } from '../nav';
import { siteToday } from '../leads/calendar';
import { formatMoney } from '../lib/format';
import { periodOf, readReport, type DashboardPayload, type GoalReport, type PeriodQuery } from './api';
import { formatCount, formatRate } from './format';
import { countsNothing } from '../goals/countsNothing';
import { families, rangeLabel, reportCSV } from './reporting';
import { AboutTip, CampaignTable, Change, ChangeValue, changeOf, Experiment, GoalDetail } from './ReportDetails';
import './analytics.css';
import { ReviewCard } from '../onboarding/ReviewCard';
import { tierName } from '../goals/availability';
import { hasWooCommerce } from '../settings';
import { ProSpotlightStrip } from '../showcase/ProSpotlightStrip';
import { AnalyticsSkeleton, ReportBack, ReportHeadingSkeleton } from './AnalyticsSkeleton';
import {
  MonthlyTargets,
  useMonthlyTargets,
  type TargetReference,
} from './MonthlyTargets';

/**
 * Analytics opens on the last 30 days, today so far included (ADR 0177), and
 * asks for them by name: the picker shows the window being read, so the
 * bundle cannot leave the length to a server default it would then have to
 * guess (ADR 0132).
 */
const DEFAULT_DAYS = 30;
/** `StatRange::MAX_DAYS`, the longest custom range the server reads. */
const MAX_DAYS = 366;
const PRESETS: readonly DatePreset[] = ['today', 'yesterday', '7', '30', '90', 'this_month', 'last_month'];
/** The presets that are a count of days: Yesterday's one complete day, and the last 7/30/90 days through today. */
const ROLLING: Partial<Record<DatePreset, number>> = { yesterday: 1, '7': 7, '30': 30, '90': 90 };

const monthOf = (day: string) => day.slice(0, 7);
const monthBefore = (day: string) => {
  const first = new Date(`${monthOf(day)}-01T12:00:00Z`);
  first.setUTCMonth(first.getUTCMonth() - 1);
  return first.toISOString().slice(0, 7);
};
const monthEnd = (month: string) => {
  const last = new Date(`${month}-01T12:00:00Z`);
  last.setUTCMonth(last.getUTCMonth() + 1, 0);
  return last.toISOString().slice(0, 10);
};

/** The window a route names, in the precedence `ReportQuery` documents. */
function windowOf(query: ReportQuery): PeriodQuery {
  if (query.today) return { today: true };
  if (query.from !== undefined && query.to !== undefined) return { from: query.from, to: query.to };
  if (query.month) return { month: query.month };
  return { days: query.days ?? DEFAULT_DAYS };
}

const withoutWindow = (query: ReportQuery): ReportQuery => ({
  ...query, today: undefined, from: undefined, to: undefined, month: undefined, days: undefined,
});

/**
 * How the picker reads a window. A bookmarked month that is neither this nor
 * last month, or a length no preset names, reads as its dates.
 */
function rangeOf(query: PeriodQuery, today: string | null, payload: DashboardPayload | null): DateRange {
  if (query.today) return { preset: 'today' };
  if (query.from !== undefined && query.to !== undefined) return { preset: 'custom', from: query.from, to: query.to };
  if (query.month) {
    if (today && query.month === monthOf(today)) return { preset: 'this_month' };
    if (today && query.month === monthBefore(today)) return { preset: 'last_month' };
    return { preset: 'custom', from: `${query.month}-01`, to: monthEnd(query.month) };
  }
  const days = query.days ?? DEFAULT_DAYS;
  const preset = (Object.keys(ROLLING) as DatePreset[]).find((key) => ROLLING[key] === days);
  return preset ? { preset } : { preset: 'custom', from: payload?.from ?? '', to: payload?.to ?? '' };
}

/**
 * A choice as a route names it. Months come from the server's `today` when a
 * report has loaded, and the site's timezone otherwise — never the browser's.
 */
function queryOf(range: DateRange, today: string | null): PeriodQuery {
  switch (range.preset) {
    case 'today': return { today: true };
    case 'custom': return { from: range.from, to: range.to };
    case 'this_month': return today ? { month: monthOf(today) } : { days: DEFAULT_DAYS };
    case 'last_month': return today ? { month: monthBefore(today) } : { days: DEFAULT_DAYS };
    default: return { days: ROLLING[range.preset] ?? DEFAULT_DAYS };
  }
}

const periodLabel = (days: number) =>
  days === 1
    ? __('Yesterday', 'wconvert')
    : sprintf(
        /* translators: %s: how many days the report covers, today included, e.g. “30”. */ _n('Last %s day', 'Last %s days', days, 'wconvert'),
        formatCount(days),
      );

/** What the targets editor reads a field against: the window this report counted. */
function referenceOf(payload: DashboardPayload): TargetReference | undefined {
  if (payload.days === 0) return undefined;
  const window = periodOf(payload);
  const label = window.today
    ? __('Today so far', 'wconvert')
    : window.days !== undefined
      ? periodLabel(window.days)
      : rangeLabel(payload.from, payload.to);
  return { label, counts: Object.fromEntries(payload.impact.map((item) => [item.id, item.count])) };
}

export function Dashboard(props: { query?: ReportQuery; onQueryChange?: (query: ReportQuery) => void } = {}) {
  return <ReportNavigationProvider><DashboardContent {...props} /></ReportNavigationProvider>;
}

function DashboardContent({
  query,
  onQueryChange,
}: { query?: ReportQuery; onQueryChange?: (query: ReportQuery) => void } = {}) {
  const [localQuery, setLocalQuery] = useState<ReportQuery>({});
  const selection = query ?? localQuery;
  const change = (next: ReportQuery) =>
    onQueryChange ? onQueryChange(next) : setLocalQuery(next);
  const [report, setReport] = useState<Loadable<DashboardPayload>>(LOADING);
  const [refreshError, setRefreshError] = useState<string | null>(null);
  const [updating, setUpdating] = useState(false);
  const [retry, setRetry] = useState(0);
  const [sales, setSales] = useState<CommerceSummary | null>(null);
  useEffect(() => {
    void reportExtensions.preloadCommerce?.().catch(() => undefined);
  }, []);
  useEffect(() => {
    let active = true;
    setUpdating(true);
    readReport(windowOf({ today: selection.today, from: selection.from, to: selection.to, month: selection.month, days: selection.days }))
      .then((data) => {
        if (active) {
          setReport(ready(data));
          setRefreshError(null);
        }
      })
      .catch((cause: unknown) => {
        if (active) {
          setReport((current) =>
            current.status === 'ready' ? current : failed(cause),
          );
          setRefreshError(messageOf(cause));
        }
      })
      .finally(() => {
        if (active) setUpdating(false);
      });
    return () => {
      active = false;
    };
  }, [selection.today, selection.from, selection.to, selection.month, selection.days, retry]);
  const payload = report.status === 'ready' ? report.data : null;
  const campaignNames = useMemo(
    () => (payload ? Object.fromEntries(payload.goals.flatMap(goal => goal.optins.map(campaign => [campaign.id, campaign.name]))) : undefined),
    [payload],
  );
  // Links, insights and per-campaign reports follow the window that LOADED.
  const accepted: ReportQuery = payload
    ? { ...withoutWindow(selection), ...periodOf(payload) }
    : selection;
  const live = payload
    ? periodOf(payload).today === true || (payload.complete_days === false && payload.days === 1 && !payload.month)
    : selection.today === true;
  const compare = selection.compare !== false && !live;
  // Nothing earlier anywhere is one note, not a "New this period" on every card.
  const comparable = payload?.previous?.impact.some((item) => item.count > 0) ?? false;
  const focusedId = selection.optinId ?? selection.experiment;
  const card = payload?.goals.find((g) =>
    focusedId
      ? g.optins.some((o) => o.id === focusedId)
      : g.goal === selection.goal,
  );
  const optin = card?.optins.find((o) => o.id === focusedId);
  const impact = payload?.impact.find((i) => i.id === selection.impact);
  const overview = isReportOverview(selection);
  const targets = useMonthlyTargets(overview);
  const scopedCards = card
    ? [card]
    : impact
      ? (payload?.goals.filter((g) => impact.goals.includes(g.goal)) ?? [])
      : (payload?.goals ?? []);
  const previous = compare && comparable ? payload?.previous : undefined;
  const insightIds = new Set(scopedCards.flatMap(g => g.optins.filter(o => !focusedId || (selection.experiment ? families(g).find(f => f.arms.some(a => a.id === focusedId))?.arms.some(a => a.id === o.id) : o.id === focusedId)).map(o => o.id)));
  const insights = (payload?.insights ?? []).filter(item => (overview || insightIds.has(item.optin_id)) && (compare || item.rule_id === 'no_appearances'));
  const priorCard = previous?.goals.find((g) => g.goal === card?.goal);
  const hasGoals = !payload || payload.goals.length > 0;
  // The picker never shows a window that is not on screen (ADR 0132): while a
  // choice loads it names the choice without dates; after a failed change it
  // names the window still shown, with that window's dates.
  const today = payload?.today ?? siteToday();
  const showingAccepted = payload !== null && refreshError !== null && !updating;
  const pickerValue = rangeOf(showingAccepted ? periodOf(payload) : windowOf(selection), today, payload);
  const pickerLive = pickerValue.preset === 'today'
    || (pickerValue.preset === 'custom' && pickerValue.from === today && pickerValue.to === today);
  const summary =
    !payload || updating
      ? null
      : live
          ? sprintf(/* translators: %s: the report's date range, e.g. “Oct 1 – 23, 2026”. */ __('%s so far', 'wconvert'), rangeLabel(payload.from, payload.to))
          : rangeLabel(payload.from, payload.to);
  const exportReport = () => {
    if (!payload) return;
    const exportCards =
      selection.experiment && card && optin
        ? [
            {
              ...card,
              optins:
                families(card).find((family) =>
                  family.arms.some((arm) => arm.id === optin.id),
                )?.arms ?? [],
            },
          ]
        : scopedCards;
    const csv = reportCSV(
      compare ? payload : { ...payload, previous: undefined },
      exportCards,
      selection.optinId,
    );
    const url = URL.createObjectURL(
      new Blob([csv], { type: 'text/csv;charset=utf-8' }),
    );
    const link = document.createElement('a');
    link.href = url;
    link.download = `wconvert-${payload.from}-${payload.to}.csv`;
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 0);
  };
  const priorCount = (id: string) => payload?.previous?.impact.find((p) => p.id === id)?.count ?? 0;
  return (
    <div className="wconvert-analytics">
      <PageAction>
        <div className="wa-header-actions">
          {payload && hasGoals && <ReportShortcuts />}
          {(hasGoals || !overview) && (
            <DateRangePicker
              key={pickerValue.preset === 'custom' ? `${pickerValue.from}:${pickerValue.to}` : 'preset'}
              label={__('Report period', 'wconvert')}
              value={pickerValue}
              presets={today ? PRESETS : PRESETS.filter((preset) => preset !== 'this_month' && preset !== 'last_month')}
              summary={summary}
              today={today}
              maxDays={MAX_DAYS}
              onChange={(range) => change({ ...withoutWindow(selection), ...queryOf(range, today) })}
              footer={
                hasGoals && (
                  // Refused, not hidden, for Today: it keeps focus so the reason is reachable (§14).
                  <CheckRow
                    className="wa-compare-row"
                    label={__('Compare with the previous period', 'wconvert')}
                    hint={
                      pickerLive
                        ? __('Today is still in progress.', 'wconvert')
                        : payload?.previous && !updating
                          ? rangeLabel(payload.previous.from, payload.previous.to)
                          : undefined
                    }
                    checked={selection.compare !== false && !pickerLive}
                    aria-disabled={pickerLive || undefined}
                    // The handler declines; React puts the controlled box back.
                    onChange={(event) => {
                      if (!pickerLive) change({ ...selection, compare: event.target.checked });
                    }}
                  />
                )
              }
            />
          )}
          {hasGoals && (
            <Button
              variant="outline"
              className="wa-export"
              disabled={!payload || updating}
              onClick={exportReport}
            >
              <Download aria-hidden="true" />
              {__('Export CSV', 'wconvert')}
            </Button>
          )}
        </div>
      </PageAction>
      {/* The review card sits on the overview only, above the report (ADR 0191). */}
      {overview && <ReviewCard />}
      {updating && payload && (
        <p className="wa-muted" role="status">
          {__('Updating report…', 'wconvert')}
        </p>
      )}
      {refreshError && payload && (
        <PageError
          message={sprintf(
            /* translators: %s: the error message explaining why the report failed to load. */ __(
              'Could not load that period. Showing the last report and dates. %s',
              'wconvert',
            ),
            refreshError,
          )}
          onRetry={() => setRetry((n) => n + 1)}
        />
      )}
      {!overview && <ReportBack query={accepted} />}
      {!overview && report.status === 'loading' && <ReportHeadingSkeleton query={selection} />}
      {!overview && report.status === 'failed' && <PageHeading title={__('Analytics', 'wconvert')} />}
      {report.status === 'failed' && (
        <Region label={__('Analytics', 'wconvert')}>
          <RegionErrorState
            message={report.message}
            onRetry={() => setRetry((n) => n + 1)}
          />
        </Region>
      )}
      {/* What the chunk's fallback drew, so the hand-off is one shape. */}
      {report.status === 'loading' && <AnalyticsSkeleton />}
      {/* A re-read keeps the report on screen, dimmed under its line, as Leads' rows do (§12). */}
      <div className={updating && payload ? 'wa-report-sheet opacity-60' : 'wa-report-sheet'} aria-busy={(updating && payload !== null) || undefined}>
      {payload && compare && payload.previous && !comparable && payload.goals.length > 0 && (
        <p className="wa-muted wa-compare-note">
          {sprintf(
            /* translators: %s: the earlier date range being compared against, e.g. “Sep 1 – 30, 2026”. */ __('Nothing to compare in %s.', 'wconvert'),
            rangeLabel(payload.previous.from, payload.previous.to),
          )}
        </p>
      )}
      {payload && payload.goals.length === 0 && overview ? (
        // Nothing to target, sell or compare yet: the one way forward is a campaign (ADR 0132).
        <Region>
          <EmptyState
            icon={ChartColumn}
            title={__(
              'Your first results start with a live campaign',
              'wconvert',
            )}
            guide={docsUrl(GUIDES.readResults)}
            guideLabel={__('How results are read', 'wconvert')}
            action={
              <Button asChild>
                <a href={createHref()}><Plus aria-hidden="true" />{__('Create campaign', 'wconvert')}</a>
              </Button>
            }
          >
            {__(
              'Publish a campaign and its results appear here.',
              'wconvert',
            )}
          </EmptyState>
        </Region>
      ) : payload && overview ? (
        <>
          {/* Current sending status comes before the window's numbers: "is anything broken" is asked first. */}
          <DeliveryAttention />
          <section className="wa-impact-grid" aria-label={__('Overall impact', 'wconvert')}>
            {/* One rule for every impact: no goal, no count and nothing earlier is no card (ADR 0116). */}
            {payload.impact.filter((item) => item.goals.length > 0 || item.count > 0 || priorCount(item.id) > 0).map((item, index) => (
              <ImpactCard
                key={item.id}
                primary={index === 0}
                label={item.label}
                note={item.note}
              >
                <a
                  className="wa-impact-main"
                  href={reportHref({
                    ...periodOf(payload),
                    impact: item.id,
                    compare: selection.compare,
                  })}
                >
                  <span className="wa-impact-label">
                    <span className="wa-impact-name">{item.label}</span>
                    <ArrowUpRight aria-hidden="true" className="rtl:-scale-x-100" />
                  </span>
                  <strong>{formatCount(item.count)}</strong>
                  {previous && (
                    <Change
                      current={item.count}
                      previous={
                        previous.impact.find((p) => p.id === item.id)?.count
                      }
                    />
                  )}
                </a>
              </ImpactCard>
            ))}
            {sales && <SalesCard summary={sales} />}
          </section>
          {payload.impact.find((i) => i.id === 'impressions')?.count === 0 && (
            <p className="wa-notice">
              {live
                ? __('Nothing has been shown yet today.', 'wconvert')
                : __('Nothing was shown in this period.', 'wconvert')}
            </p>
          )}
          <Insights items={insights} query={accepted} />
          <ReportTarget name="goals" label={__('Results by goal', 'wconvert')}>
          <div className="wa-section-heading">
            <h2>{__('Results by goal', 'wconvert')}</h2>
          </div>
          <div className="wa-goal-grid">
            {payload.goals.map((g) => {
              // Per goal only: two goals' rates measure different acts, so there is no site-wide rate (CONTEXT).
              // A message's result is its Impressions (ADR 0163).
              const result = (card: GoalReport) => (countsNothing(card) ? card.impressions : card.conversions);
              const before = previous?.goals.find((p) => p.goal === g.goal);
              const goalChange = previous ? changeOf(result(g), before ? result(before) : 0) : null;
              return (
                <a
                  className="wa-goal-card"
                  key={g.goal}
                  href={reportHref({
                    ...periodOf(payload),
                    goal: g.goal,
                    compare: selection.compare,
                  })}
                >
                  <span className="wa-goal-icon">
                    {g.action === 'submit' ? (
                      <Mail aria-hidden="true" />
                    ) : countsNothing(g) ? (
                      <Megaphone aria-hidden="true" />
                    ) : (
                      <MousePointerClick aria-hidden="true" />
                    )}
                  </span>
                  <span>
                    <b>{g.label}</b>
                    <span>
                      <strong>{formatCount(result(g))}</strong>{' '}
                      {g.result_label}
                    </span>
                    <small>
                      {g.impressions === 0
                        ? __('Not shown in these dates', 'wconvert')
                        : countsNothing(g) ? __('Rate not counted', 'wconvert') : sprintf(
                            /* translators: 1: the goal's rate, 2: times shown. */
                            __('%1$s of %2$s shown', 'wconvert'),
                            formatRate(g.conversion_rate),
                            formatCount(g.impressions),
                          )}
                      {goalChange && (
                        <>
                          {' · '}
                          <span className="wa-change"><ChangeValue change={goalChange} /></span>
                        </>
                      )}
                      {' · '}
                      {sprintf(
                        /* translators: %s: how many campaigns serve this goal, e.g. “3”. */ _n(
                          '%s campaign',
                          '%s campaigns',
                          families(g).length,
                          'wconvert',
                        ),
                        formatCount(families(g).length),
                      )}
                    </small>
                  </span>
                  <ArrowUpRight className="wa-goal-arrow rtl:-scale-x-100" aria-hidden="true" />
                </a>
              );
            })}
          </div>
          </ReportTarget>
        </>
      ) : payload && selection.experiment && card && optin ? (
        <Experiment
          key={optin.id}
          card={card}
          optin={optin}
          previous={priorCard}
          payload={payload}
          query={accepted}
          disabled={updating}
          onRefresh={() => setRetry((n) => n + 1)}
        />
      ) : payload && card ? (
        <GoalDetail
          key={optin?.id ?? card.goal}
          card={card}
          optin={optin}
          previous={priorCard}
          payload={payload}
          query={accepted}
          disabled={updating}
          onRefresh={() => setRetry((n) => n + 1)}
        />
      ) : payload && impact ? (
        <>
          <PageHeading title={<bdi>{impact.label}</bdi>} aside={<AboutTip name={impact.label}>{impact.note}</AboutTip>} />
          <CampaignTable
            cards={scopedCards}
            payload={payload}
            query={accepted}
          />
        </>
      ) : payload && !overview ? (
        <>
          <PageHeading title={__('Analytics', 'wconvert')} />
          <Region>
            <EmptyState
              icon={ChartColumn}
              title={__('This report is not available', 'wconvert')}
            >
              {__(
                'Choose a report from Analytics. A never-published campaign has none.',
                'wconvert',
              )}
            </EmptyState>
          </Region>
        </>
      ) : null}
      {payload && !overview && <Insights items={insights} query={accepted} />}
      {payload && optin && !selection.experiment && <ProductActivityReport id={optin.id} period={payload} />}
      {/* No campaign yet is no sales to link, so no placeholder for them either. */}
      {payload && payload.goals.length > 0 && (overview || (optin && !selection.experiment)) && <CommerceReport period={payload} campaignNames={campaignNames} optinId={overview ? undefined : optin?.id} onSummary={overview ? setSales : undefined} />}
      {payload && optin && !selection.experiment && <><JourneyReport id={optin.id} period={payload} /><Interests id={optin.id} period={payload} /></>}
      {payload && overview && payload.goals.length > 0 && <ReportTarget name="targets" label={__('Monthly targets', 'wconvert')}><MonthlyTargets report={targets} reference={referenceOf(payload)} /></ReportTarget>}
      {payload && overview && payload.goals.length > 0 && (
        hasWooCommerce() ? (
          <ProSpotlightStrip
            art="woo-sales"
            spotlight="woo"
            title={sprintf(/* translators: %s: the paid tier's name, e.g. “Pro”. */ __('Track WooCommerce sales & GA4 events with %s', 'wconvert'), tierName('pro'))}
            description={__('See paid orders per campaign, compare A/B tests, and forward GA4/GTM/Plausible events.', 'wconvert')}
          />
        ) : (
          <ProSpotlightStrip
            art="ab"
            spotlight="ab"
            title={__('Add A/B reports & GA4 / GTM / Plausible', 'wconvert')}
            description={__('Compare campaign variants and forward events to your analytics tag.', 'wconvert')}
          />
        )
      )}
      {payload && payload.goals.length > 0 && (
        <Disclosure variant="inline" title={__('How these numbers work', 'wconvert')} className="wa-help">
          {/* A glossary to scan: the term, then one short line (ADR 0132). */}
          <dl className="wa-help-terms">
            {[
              [__('Submissions', 'wconvert'), __('One per form fill, repeats included: not unique people or confirmed subscribers.', 'wconvert')],
              [__('Clicks', 'wconvert'), __('Offer and cart clicks show interest, not purchases or recovered revenue.', 'wconvert')],
              [__('Rates', 'wconvert'), __('Submissions or clicks ÷ shown. A dash means not shown.', 'wconvert')],
              [__('Email handoffs', 'wconvert'), __('Emails accepted for sending, by send day. Not inbox arrivals or downloads.', 'wconvert')],
              [__('Today', 'wconvert'), __('Still running, so periods ending today can read low against earlier ones.', 'wconvert')],
              [__('History', 'wconvert'), __('Totals stay after unpublishing or deleting a campaign, or removing old submissions.', 'wconvert')],
            ].map(([term, meaning]) => <div key={term}><dt>{term}</dt><dd>{meaning}</dd></div>)}
          </dl>
        </Disclosure>
      )}
      </div>
    </div>
  );
}

/**
 * A headline: its figure is the link, and what it counts waits in a tip so the
 * row reads as numbers (ADR 0185). The tip stands beside the link rather than in
 * it, because a button inside a link cannot be reached by keyboard.
 */
function ImpactCard({ primary = false, label, note, children }: { primary?: boolean; label: string; note: string; children: ReactNode }) {
  return (
    <div className={`wa-impact ${primary ? 'wa-impact-primary' : ''}`}>
      {children}
      <span className="wa-impact-tip">
        <InfoTip label={sprintf(/* translators: %s: the name of a headline number, e.g. “Submissions”. */ __('About %s', 'wconvert'), label)}>{note}</InfoTip>
      </span>
    </div>
  );
}

/**
 * Linked sales as a fifth headline (ADR 0132), for stores whose sales report
 * is complete and has linked orders. It jumps to Campaign sales rather than
 * leaving the page, and keeps the qualifier: linked, not caused.
 */
function SalesCard({ summary }: { summary: CommerceSummary }) {
  const target = useReportJump('sales');
  const amount = summary.amount !== null && summary.currency !== null
    ? formatMoney(summary.amount, summary.currency)
    : null;
  return (
    <ImpactCard label={__('Linked sales', 'wconvert')} note={__('Paid orders after a signup or click. Linked, not caused.', 'wconvert')}>
      <button type="button" className="wa-impact-main wa-impact-sales" aria-controls={target?.controls} onClick={() => target?.jump()}>
        <span className="wa-impact-label">
          <span className="wa-impact-name">{__('Linked sales', 'wconvert')}</span>
          <ArrowDown aria-hidden="true" />
        </span>
        <strong>{amount ?? formatCount(summary.orders)}</strong>
        <span className="wa-change">
          {amount
            ? sprintf(/* translators: %s: how many paid orders were linked to a signup or click, e.g. “12”. */ _n('%s order', '%s orders', summary.orders, 'wconvert'), formatCount(summary.orders))
            : _n('Linked order; the amount is in Campaign sales', 'Linked orders; amounts are in Campaign sales', summary.orders, 'wconvert')}
        </span>
      </button>
    </ImpactCard>
  );
}
