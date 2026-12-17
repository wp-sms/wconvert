import { __, _x } from '@wordpress/i18n';
import { countsNothing } from '../goals/countsNothing';
import { formatDay, formatRange } from '../lib/format';
import type { GoalReport, Numbers, OptinReport, DashboardPayload } from './api';

/** Every stored arm is counted once; family totals are only a presentation. */
export function families(
  card: GoalReport,
): Array<{ root: OptinReport; arms: OptinReport[]; numbers: Numbers }> {
  const ids = new Set(card.optins.map((row) => row.id));
  const children = new Map<string, OptinReport[]>();
  for (const row of card.optins) {
    if (row.parent_id === null) continue;
    const siblings = children.get(row.parent_id) ?? [];
    siblings.push(row);
    children.set(row.parent_id, siblings);
  }
  return card.optins
    .filter((row) => row.parent_id === null || !ids.has(row.parent_id))
    .map((root) => {
      // Successive child winners leave earlier retired arms nested under
      // former winners. Traverse the whole family, not only its current arms.
      const arms = [root];
      for (let index = 0; index < arms.length; index++) {
        arms.push(...(children.get(arms[index].id) ?? []));
      }
      return { root, arms, numbers: addNumbers(arms, countsNothing(card)) };
    });
}

export function addNumbers(rows: Numbers[], noRate = false): Numbers {
  const total = (
    key: 'headline' | 'conversions' | 'impressions' | 'dismissals',
  ) => rows.reduce((sum, row) => sum + row[key], 0);
  const series = (
    key: 'by_day' | 'conversion_by_day' | 'impression_by_day',
  ) => {
    const result: Record<string, number> = {};
    for (const row of rows)
      for (const [day, value] of Object.entries(row[key]))
        result[day] = (result[day] ?? 0) + value;
    return result;
  };
  const impressions = total('impressions'),
    conversions = total('conversions');
  return {
    headline: total('headline'),
    conversions,
    items_added: rows.reduce((sum, row) => sum + (row.items_added ?? 0), 0),
    impressions,
    dismissals: total('dismissals'),
    conversion_rate: noRate || !impressions ? null : conversions / impressions,
    deliveries: rows.some((row) => row.deliveries !== null)
      ? rows.reduce((sum, row) => sum + (row.deliveries ?? 0), 0)
      : null,
    by_day: series('by_day'),
    conversion_by_day: series('conversion_by_day'),
    impression_by_day: series('impression_by_day'),
  };
}

/** Dates are calendar labels from PHP, never shifted to the browser's zone. */
export const dateLabel = formatDay;
export const rangeLabel = formatRange;

/** Quoting alone does not prevent spreadsheet formulas in merchant-supplied names. */
export function csvCell(value: string | number): string {
  let text = String(value);
  if (/^[\s]*[=+@-]/.test(text) || /^[\t\r\n]/.test(text)) text = `'${text}`;
  return `"${text.replaceAll('"', '""')}"`;
}
export function reportCSV(
  payload: DashboardPayload,
  cards: GoalReport[],
  optinId?: string,
): string {
  // The header row is in the merchant's language, like the screen it was
  // exported from. A spreadsheet reads columns by position, so a translated
  // header changes nothing a formula depends on.
  const rows: (string | number)[][] = [
    [
      __('Campaign', 'wconvert'),
      _x('ID', 'CSV column: a campaign\'s identifier', 'wconvert'),
      _x('Parent ID', 'CSV column: the A/B test a variant belongs to', 'wconvert'),
      __('Goal', 'wconvert'),
      _x('Status', 'CSV column: published, draft or suspended', 'wconvert'),
      __('Metric', 'wconvert'),
      __('Results', 'wconvert'),
      _x('Shown', 'CSV column: how many times a campaign was shown', 'wconvert'),
      _x('Rate', 'CSV column: results divided by times shown', 'wconvert'),
      __('Emails accepted for sending', 'wconvert'),
      _x('From', 'CSV column: first day of the period', 'wconvert'),
      _x('To', 'CSV column: last day of the period', 'wconvert'),
      __('Previous results', 'wconvert'),
      __('Previous shown', 'wconvert'),
      __('Previous rate', 'wconvert'),
      __('Previous emails accepted for sending', 'wconvert'),
      _x('Previous from', 'CSV column: first day of the earlier period', 'wconvert'),
      _x('Previous to', 'CSV column: last day of the earlier period', 'wconvert'),
      __('Items added to basket', 'wconvert'),
      __('Previous items added to basket', 'wconvert'),
    ],
  ];
  for (const card of cards) {
    const message = countsNothing(card);
    for (const optin of card.optins) {
      if (optinId && optin.id !== optinId) continue;
      const prior = payload.previous?.goals
        .find((g) => g.goal === card.goal)
        ?.optins.find((o) => o.id === optin.id);
      rows.push([
        optin.name,
        optin.id,
        optin.parent_id ?? '',
        card.label,
        optin.status,
        card.result_label,
        message ? optin.impressions : optin.conversions,
        optin.impressions,
        message || optin.conversion_rate === null ? '' : String(optin.conversion_rate),
        optin.deliveries ?? '',
        payload.from,
        payload.to,
        prior ? (message ? prior.impressions : prior.conversions) : '',
        prior?.impressions ?? '',
        message || !prior || prior.conversion_rate === null ? '' : String(prior.conversion_rate),
        prior?.deliveries ?? '',
        payload.previous?.from ?? '',
        payload.previous?.to ?? '',
        card.action === 'add_to_cart' ? optin.items_added ?? 0 : '',
        card.action === 'add_to_cart' ? prior?.items_added ?? '' : '',
      ]);
    }
  }
  return '\uFEFF' + rows.map((row) => row.map(csvCell).join(',')).join('\r\n');
}
