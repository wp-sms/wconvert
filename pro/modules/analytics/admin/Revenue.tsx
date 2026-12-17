import { DataTable, DataTableHead, DataTableBody, DataTableRow, DataTableColumn, DataTableCell } from '@/shell/DataTable';
import { ReportTarget } from '@/stats/ReportNavigation';
import { ShoppingBag, SlidersHorizontal } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Disclosure } from '@/shell/Disclosure';
import { RegionSkeleton } from '@/shell/RegionSkeleton';
import { EmptyState } from '@/shell/EmptyState';
import { GuideLink } from '@/shell/GuideLink';
import { InfoTip } from '@/shell/InfoTip';
import { ReportDisclosure } from '@/stats/ReportDisclosure';
import { reportHref } from '@/nav';
import { useCallback, useEffect, useRef, useState } from 'react';
import apiFetch from '@wordpress/api-fetch';
import { __, sprintf } from '@wordpress/i18n';
import { OptionStrip } from '@/shell/OptionStrip';
import { Region, RegionHeader, RegionBody, RegionFooter, RegionError, RegionErrorState } from '@/shell/Region';
import { ConfirmDialog } from '@/shell/ConfirmDialog';
import { messageOf } from '@/shell/loadable';
import { Button } from '@/components/ui/button';
import type { ReportExtensionProps } from '@/stats/extensions';
import { periodOf, periodParams, type PeriodQuery } from '@/stats/api';
import { GUIDES } from '@/shell/docs';
import { proDocsUrl } from '../../../resources/admin/src/docs';
import { formatCount, formatDay, formatMoney, formatRange, formatWhen, labelOf } from '@/lib/format';
import { canAdminister } from '@/settings';
interface Report {
  available: boolean; consent_ready: boolean; wp_consent_detected?: boolean; site_matches: boolean;
  settings: { enabled: boolean; since: string | null; consent?: 'wp' | 'site' };
  days?: number; month?: string; from?: string; to?: string; complete?: boolean; eligible_orders?: number; linked_orders?: number;
  currencies?: { currency: string; orders: number; amount: number | null; unallocated_refunds: number }[];
  orders?: { campaign: string; refunded: boolean; paid: string; status: string; id: number; currency: string; amount: number | null; url: string | null }[];
}
/** An amount in its order's currency, with the store's symbol; a missing one is said, not zeroed. */
function money(amount: number | null, currency: string) {
  return amount === null ? __('Unavailable', 'wconvert-pro') : formatMoney(amount, currency);
}

/**
 * WooCommerce's order statuses in words. The report sends the stored status,
 * with or without its `wc-` prefix; a status a plugin added reads as "Other
 * status", never as its slug.
 */
function orderStatus(status: string): string {
  return labelOf(status.replace(/^wc-/, ''), {
    pending: __('Pending payment', 'wconvert-pro'),
    processing: __('Processing', 'wconvert-pro'),
    'on-hold': __('On hold', 'wconvert-pro'),
    completed: __('Completed', 'wconvert-pro'),
    cancelled: __('Cancelled', 'wconvert-pro'),
    refunded: __('Refunded', 'wconvert-pro'),
    failed: __('Failed', 'wconvert-pro'),
    'checkout-draft': __('Draft', 'wconvert-pro'),
  }, __('Other status', 'wconvert-pro'));
}

/** Thrown when a response answers a different period than the one on screen. */
const MISMATCH = 'period';
export default function Revenue({ period, optinId, campaignNames = {}, onSummary }: ReportExtensionProps) {
  // The window travels with the report it answered, so its links keep those dates after a failed change.
  const [stored, setReport] = useState<(Report & { scope?: string; window?: PeriodQuery }) | null>(null);
  const report = stored?.scope === optinId ? stored : null;
  const [updating, setUpdating] = useState(false);
  const [error, setError] = useState('');
  // Apart from `error`, because its door saves again where that one reads again.
  const [saveFailure, setSaveFailure] = useState<{ message: string; patch: { enabled?: boolean; consent?: 'wp' | 'site' } } | null>(null);
  const [busy, setBusy] = useState(false);
  const [confirmOff, setConfirmOff] = useState(false);
  const [retry, setRetry] = useState(0);
  const toggle = useRef<HTMLButtonElement>(null);
  const windowQuery = periodParams(periodOf(period)).toString();
  // Whether the collapsed section is open, and what a save found it as (ADR 0185).
  const [expanded, setExpanded] = useState(false);
  const [foldedAtSave, setFoldedAtSave] = useState<boolean | null>(null);
  const expand = useCallback(() => setExpanded(true), []);
  const refocusToggle = useRef(false);
  // A new report decides for itself: what a save or a click found holds for this one only.
  useEffect(() => { setFoldedAtSave(null); setExpanded(false); }, [windowQuery, optinId]);
  // A busy button is `disabled` (§14), which drops the focus it held, so it comes back when the save ends.
  useEffect(() => {
    if (busy || !refocusToggle.current) return;
    refocusToggle.current = false;
    if (document.activeElement === document.body) toggle.current?.focus();
  }, [busy]);
  useEffect(() => {
    const controller = new AbortController();
    setUpdating(true); setError('');
    const params = new URLSearchParams(windowQuery);
    if (optinId) params.set('optin_id', optinId);
    void apiFetch<Report>({ path: `/wconvert/v1/revenue?${params}`, signal: controller.signal }).then(data => {
      if (controller.signal.aborted) return;
      if (data.from && (data.from !== period.from || data.to !== period.to)) throw new Error(MISMATCH);
      setReport({ ...data, scope: optinId, window: periodOf(period) });
    }).catch((cause: unknown) => {
      if (controller.signal.aborted) return;
      const reason = cause instanceof Error && cause.message === MISMATCH ? '' : messageOf(cause);
      setError(sprintf(/* translators: %s: the reason loading failed, as the server gave it; may be empty. */ __('Could not load campaign sales for these dates. %s', 'wconvert-pro'), reason).trim());
      setExpanded(true);
    }).finally(() => { if (!controller.signal.aborted) setUpdating(false); });
    return () => controller.abort();
  }, [period.from, period.to, windowQuery, optinId, retry]); // eslint-disable-line react-hooks/exhaustive-deps -- keyed on the dates, not the period object, so a new object for the same window does not refetch
  // The overview's Linked sales card (ADR 0132): only a complete report for
  // exactly these dates, with linked orders. A stale or partial one says nothing.
  const current = !optinId && report?.complete && report.from === period.from && report.to === period.to && period.days > 0 ? report : null;
  const single = current?.currencies?.length === 1 ? current.currencies[0] : null;
  const summaryOrders = current?.linked_orders ?? 0;
  const summaryAmount = single?.amount ?? null;
  const summaryCurrency = single?.currency ?? null;
  useEffect(() => {
    onSummary?.(summaryOrders > 0 ? { orders: summaryOrders, amount: summaryAmount, currency: summaryCurrency } : null);
  }, [onSummary, summaryOrders, summaryAmount, summaryCurrency]);
  useEffect(() => () => onSummary?.(null), [onSummary]);
  // Off with nothing to read in these dates, this is one closed row (ADR 0185).
  // A store that never set up tracking has no saved address, so `site_matches`
  // is false there too: only a store with a `since` can have had its address
  // change. A report too large to total has not said that nothing was linked.
  const nothingToRead = !!report && !report.settings.enabled && (report.settings.since === null || (report.site_matches && report.complete === true && (report.linked_orders ?? 0) === 0));
  // A failure is never folded away, because nothing here hides one (see RegionError).
  // A save does not rebuild the section under the merchant: turning tracking off
  // keeps it open with its confirmation, and turning it on from the closed row
  // keeps the row. A store's first setup still swaps its steps for the report.
  const folded = !error && !saveFailure && (foldedAtSave ?? nothingToRead);
  async function change(patch: { enabled?: boolean; consent?: 'wp' | 'site' }) {
    refocusToggle.current = patch.enabled !== undefined;
    setBusy(true); setSaveFailure(null); setFoldedAtSave(folded);
    try {
      const saved = await apiFetch<{ settings: Report['settings'] }>({ path: '/wconvert/v1/revenue', method: 'POST', data: patch });
      setReport(previous => previous ? { ...previous, settings: saved.settings, site_matches: true, consent_ready: saved.settings.consent === 'site' || !!previous.wp_consent_detected } : previous);
      setRetry(n => n + 1);
    }
    catch (cause) { setExpanded(true); setSaveFailure({ patch, message: sprintf(/* translators: %s: the reason the request failed, as the server gave it. */ __('Could not save the tracking setting. %s', 'wconvert-pro'), messageOf(cause)) }); }
    finally { setBusy(false); }
  }
  if (!report && !error) return <RegionSkeleton label={__('Campaign sales', 'wconvert-pro')} className="wa-report" icon={<ShoppingBag />} description lines={3} />;
  if (report && !report.available) return report.settings.since ? <Region className="wa-report"><RegionHeader title={__('Campaign sales', 'wconvert-pro')} icon={<ShoppingBag />} /><EmptyState icon={ShoppingBag} title={__('WooCommerce is unavailable', 'wconvert-pro')}>{__('Activate WooCommerce to read sales. Your tracking settings are kept.', 'wconvert-pro')}</EmptyState></Region> : null;
  const Failure = report ? RegionError : RegionErrorState;
  const enabled = !!report?.settings.enabled && report.site_matches;
  const consentPolicy: 'wp' | 'site' = report?.settings.consent === 'site' ? 'site' : 'wp';
  const firstSetup = report && !report.settings.since;
  const status = !enabled ? __('Tracking is off', 'wconvert-pro') : !report.consent_ready ? __('Needs consent setup', 'wconvert-pro') : __('Tracking is on', 'wconvert-pro');
  const isAdmin = canAdminister();
  // Turning tracking off is confirmed; turning it on is the setup step itself.
  const trackingControl = isAdmin && report && !optinId ? <Button ref={toggle} variant={firstSetup ? 'default' : 'outline'} disabled={busy} onClick={() => enabled ? setConfirmOff(true) : void change({ enabled: true })}>{busy ? __('Saving…', 'wconvert-pro') : enabled ? __('Turn off tracking', 'wconvert-pro') : __('Turn on tracking', 'wconvert-pro')}</Button> : null;
  const consentControl = isAdmin && report && !optinId ? <div className="grid gap-1.5">
    <OptionStrip
      label={__('Consent handling', 'wconvert-pro')}
      value={consentPolicy}
      disabled={busy}
      onChange={next => void change({ consent: next === 'site' ? 'site' : 'wp' })}
      options={[
        { value: 'wp', label: __('WP Consent API', 'wconvert-pro') },
        { value: 'site', label: __('Managed by my site', 'wconvert-pro') },
      ]}
    />
    <p className="m-0 text-note text-muted-foreground">{consentPolicy === 'wp'
      ? __('Link orders only when your consent manager allows statistics.', 'wconvert-pro')
      : __('Use this when your site does not use a WP Consent API plugin or handles consent outside it.', 'wconvert-pro')}</p>
  </div> : null;
  const title = __('Campaign sales', 'wconvert-pro');
  const description = __('Paid orders linked to your campaigns.', 'wconvert-pro');
  const badge = report && <Badge variant={enabled && !report.consent_ready ? 'warning' : 'outline'}>{status}</Badge>;
  const body = <>
    {saveFailure && <RegionError message={saveFailure.message} onRetry={() => void change(saveFailure.patch)} />}
    {error && <Failure message={error} onRetry={() => setRetry(n => n + 1)} />}
    {report && <>
      {firstSetup ? <><RegionBody className="wa-sales-setup">
        <div><h3>{__('Link campaigns to paid orders', 'wconvert-pro')}</h3><p className="wa-muted">{__('Link future orders to a signup or click. Earlier orders stay unlinked.', 'wconvert-pro')}</p>
          <ol className="wa-setup-steps">
            <li><strong>{__('Set up consent', 'wconvert-pro')}</strong><span>{consentPolicy === 'site' ? __('Site-managed consent selected. Orders link without requiring WP Consent API.', 'wconvert-pro') : report.consent_ready ? __('Consent integration detected. Visitors must still grant statistics consent.', 'wconvert-pro') : __('Use a WP Consent API plugin, or switch Consent handling to Managed by my site.', 'wconvert-pro')}</span></li>
            <li><strong>{__('Turn on tracking', 'wconvert-pro')}</strong><span>{__('A signup or eligible click can link one checkout within 30 minutes.', 'wconvert-pro')}</span></li>
          </ol>
          {consentControl}
        </div>
        </RegionBody><RegionFooter><div className="wa-report-actions">{trackingControl}{isAdmin && optinId && <Button asChild variant="outline"><a href={reportHref()}>{__('Open sales setup', 'wconvert-pro')}</a></Button>}<GuideLink href={proDocsUrl(GUIDES.campaignSales)}>{__('Setup guide', 'wconvert-pro')}</GuideLink></div>
      </RegionFooter></> : <>
        <RegionBody>
          <div className="wa-report-meta"><span>{report.from && report.to ? formatRange(report.from, report.to) : __('Report not loaded', 'wconvert-pro')}</span><span>{__('By order paid date', 'wconvert-pro')}</span>{updating && <span role="status">{__('Updating… Previous dates shown.', 'wconvert-pro')}</span>}</div>
          {enabled && !report.consent_ready && <div className="wa-report-notice"><strong>{__('Finish consent setup to link new orders.', 'wconvert-pro')}</strong><GuideLink href={proDocsUrl(GUIDES.campaignSales, 'turn-on-tracking')}>{__('Setup guide', 'wconvert-pro')}</GuideLink></div>}
          {!report.site_matches && <p className="wa-report-notice">{__('Site address changed. Turn tracking on again in Tracking & setup below.', 'wconvert-pro')}</p>}
          {report.complete === undefined ? <p className="wa-muted">{__('Sales totals have not loaded yet.', 'wconvert-pro')}</p>
            : report.complete === false ? <EmptyState icon={ShoppingBag} title={__('Choose a shorter period', 'wconvert-pro')}>{__('This report is too large to total. No partial totals are shown.', 'wconvert-pro')}</EmptyState>
            : (report.linked_orders ?? 0) === 0 ? <EmptyState icon={ShoppingBag} title={__('No linked orders in this period', 'wconvert-pro')}>{__('A consented signup or click can link a checkout within 30 minutes.', 'wconvert-pro')}</EmptyState>
            : <SalesTotals report={report} />}
          {report.complete && period.days > 0 && <p className="wa-muted wa-report-context">{__('A link does not prove the campaign caused the sale.', 'wconvert-pro')}</p>}
          {report.complete && period.days > 0 && <p className="wa-muted wa-report-store-total">{sprintf(/* translators: %s: how many eligible paid orders the store had, e.g. “1,204”. */ __('%s eligible paid orders across your store in this period.', 'wconvert-pro'), formatCount(report.eligible_orders ?? 0))} <InfoTip label={__('About linked orders', 'wconvert-pro')}>{__('Orders may be unlinked because consent was not granted, the interaction expired or tracking failed.', 'wconvert-pro')}</InfoTip></p>}
        </RegionBody>
        {report.complete && period.days > 0 && !!report.orders?.length && <ReportDisclosure title={__('View linked orders', 'wconvert-pro')}>
          <p className="wa-muted">{sprintf(/* translators: %s: the most linked orders listed, e.g. “50”. */ __('Up to %s recent linked orders.', 'wconvert-pro'), formatCount(50))}</p>
          <DataTable label={__('Linked orders', 'wconvert-pro')}>
            <DataTableHead><DataTableColumn>{__('Order', 'wconvert-pro')}</DataTableColumn><DataTableColumn>{__('Campaign', 'wconvert-pro')}</DataTableColumn><DataTableColumn>{__('Paid on', 'wconvert-pro')}</DataTableColumn><DataTableColumn>{__('Status', 'wconvert-pro')}</DataTableColumn><DataTableColumn numeric>{__('Net product revenue', 'wconvert-pro')}</DataTableColumn></DataTableHead>
            <DataTableBody>{report.orders.map(order => <DataTableRow key={order.id}>
              <DataTableCell label={__('Order', 'wconvert-pro')}>{order.url ? <a href={order.url}>#{order.id}</a> : `#${order.id}`}</DataTableCell>
              <DataTableCell label={__('Campaign', 'wconvert-pro')}>{campaignNames[order.campaign] ? <a href={reportHref({ ...report.window, optinId: order.campaign })}><bdi>{campaignNames[order.campaign]}</bdi></a> : __('Deleted campaign', 'wconvert-pro')}</DataTableCell>
              <DataTableCell label={__('Paid on', 'wconvert-pro')}>{formatDay(order.paid)}</DataTableCell>
              <DataTableCell label={__('Status', 'wconvert-pro')}>{orderStatus(order.status)}{order.refunded && <small className="block wa-muted">{__('Refund recorded', 'wconvert-pro')}</small>}</DataTableCell>
              <DataTableCell label={__('Net product revenue', 'wconvert-pro')} numeric>{money(order.amount, order.currency)}</DataTableCell>
            </DataTableRow>)}</DataTableBody>
          </DataTable>
        </ReportDisclosure>}
        <ReportDisclosure title={__('Tracking & setup', 'wconvert-pro')}>
          <div className="wa-report-setting"><SlidersHorizontal aria-hidden="true" className="size-5" /><div><strong>{status}</strong><p className="wa-muted">{__('Turning tracking off keeps existing order links.', 'wconvert-pro')}</p></div><div className="wconvert-toolbar">{trackingControl}{isAdmin && optinId && <a href={reportHref()}>{__('Manage tracking', 'wconvert-pro')}</a>}</div></div>
          {consentControl}
          <p className="wa-muted">{sprintf(/* translators: %s: the date and time tracking was first turned on, e.g. “Oct 9, 2026, 2:22 PM”. */ __('First turned on %s', 'wconvert-pro'), formatWhen(report.settings.since, 'detail'))}</p>
          <GuideLink href={proDocsUrl(GUIDES.campaignSales)}>{__('Setup guide', 'wconvert-pro')}</GuideLink>
        </ReportDisclosure>
      </>}
      <ReportDisclosure title={__('How sales are linked', 'wconvert-pro')}>
        <dl className="wa-report-definitions">
          <div><dt>{__('Last interaction · 30-minute window', 'wconvert-pro')}</dt><dd>{__('An accepted signup, offer click, cart-return click or quiz result-link click can link one checkout in the same WooCommerce session. Being shown, dismissals and coupon copies do not qualify.', 'wconvert-pro')}</dd></div>
          <div><dt>{__('Net product revenue', 'wconvert-pro')}</dt><dd>{__('After discounts and product refunds, excluding tax, shipping and fees.', 'wconvert-pro')}</dd></div>
          <div><dt>{__('Paid orders only', 'wconvert-pro')}</dt><dd>{__('Later refunds update the original period. Unmarked gateway test payments may count.', 'wconvert-pro')}</dd></div>
        </dl>
        <p className="wa-muted">{__('Sales require statistics consent. Other devices and later sessions are not linked.', 'wconvert-pro')}</p>
      </ReportDisclosure>
    </>}
    <ConfirmDialog
      open={confirmOff}
      onOpenChange={setConfirmOff}
      title={__('Turn off sales tracking?', 'wconvert-pro')}
      description={__('New orders won’t link to campaigns. Linked orders stay in this report.', 'wconvert-pro')}
      confirmLabel={__('Turn off tracking', 'wconvert-pro')}
      onConfirm={() => void change({ enabled: false })}
      returnFocusTo={toggle}
    />
  </>;
  return <ReportTarget name="sales" label={__('Sales', 'wconvert-pro')} onJump={expand}>
    {folded
      ? <Disclosure
          className="wa-report wa-sales-fold"
          bodyClassName="wa-sales-fold-body"
          open={expanded}
          onToggle={setExpanded}
          title={<span className="wa-sales-fold-row">
            <span className="wconvert-region-icon" aria-hidden="true"><ShoppingBag /></span>
            <span className="wa-sales-fold-name"><span className="text-heading font-semibold">{title}</span><span className="wa-muted">{description}</span></span>
            {badge}
          </span>}
        >{body}</Disclosure>
      : <Region className="wa-report"><RegionHeader title={title} icon={<ShoppingBag />} description={description} trailing={badge} />{body}</Region>}
  </ReportTarget>;
}

function SalesTotals({ report }: { report: Report }) {
  const currencies = report.currencies ?? [];
  if (currencies.length === 1) {
    const row = currencies[0];
    return <dl className="wa-report-metrics" aria-label={__('Linked sales', 'wconvert-pro')}>
      <div><dt>{__('Net product revenue', 'wconvert-pro')}</dt><dd>{money(row.amount, row.currency)}</dd><small>{__('After discounts and product refunds', 'wconvert-pro')}</small>{row.unallocated_refunds > 0 && <p className="wa-muted">{__('A refund has no product allocation.', 'wconvert-pro')}</p>}</div>
      <div><dt>{__('Linked paid orders', 'wconvert-pro')}</dt><dd>{formatCount(row.orders)}</dd><small>{__('After a signup or eligible click', 'wconvert-pro')}</small></div>
      <div><dt>{__('Average order value', 'wconvert-pro')}</dt><dd>{money(row.amount === null ? null : row.amount / row.orders, row.currency)}</dd><small>{__('Based on net product revenue', 'wconvert-pro')}</small></div>
    </dl>;
  }
  return <DataTable label={__('Linked product revenue by currency', 'wconvert-pro')}>
    <DataTableHead><DataTableColumn>{__('Currency', 'wconvert-pro')}</DataTableColumn><DataTableColumn numeric>{__('Paid orders', 'wconvert-pro')}</DataTableColumn><DataTableColumn numeric>{__('Net product revenue', 'wconvert-pro')}</DataTableColumn><DataTableColumn numeric>{__('Average order value', 'wconvert-pro')}</DataTableColumn></DataTableHead>
    <DataTableBody>{currencies.map(row => <DataTableRow key={row.currency}>
      <DataTableCell label={__('Currency', 'wconvert-pro')}>{row.currency}</DataTableCell><DataTableCell label={__('Paid orders', 'wconvert-pro')} numeric>{formatCount(row.orders)}</DataTableCell>
      <DataTableCell label={__('Net product revenue', 'wconvert-pro')} numeric>{money(row.amount, row.currency)}{row.unallocated_refunds > 0 && <small className="block">{__('A refund has no product allocation.', 'wconvert-pro')}</small>}</DataTableCell>
      <DataTableCell label={__('Average order value', 'wconvert-pro')} numeric>{money(row.amount === null ? null : row.amount / row.orders, row.currency)}</DataTableCell>
    </DataTableRow>)}</DataTableBody>
  </DataTable>;
}
