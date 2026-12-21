import apiFetch from '@wordpress/api-fetch';
import { adminSettings } from '../settings';

/** One [[Lead]] — one capture event, as `GET /wconvert/v1/leads` returns it. */
export interface Lead {
  id: string;
  optin_id: string;
  email: string | null;
  phone: string | null;
  fields: Record<string, string>;
  question_answers?: readonly { id: string; question: string; type: string; values: readonly string[]; labels: readonly string[] }[];
  created_at: string;
}

/**
 * The Leads sharing one identifier, collapsed for reading.
 *
 * **It is not a person, and `submissions` is not a count of people.**
 * Identifiers are optional and one person may submit under two of them, so
 * the number of groups is a count of identifiers seen — a different quantity
 * wearing the same clothes. Nothing in this file reports it as a total.
 */
export interface LeadGroup {
  identifier: string;
  submissions: number;
  latest_id: string;
  latest_at: string | null;
  latest_name?: string | null;
}

/**
 * **One total, and it is `submissions`.**
 *
 * The toggle changes what a row is and nothing else. That is a property of the
 * server's payload rather than of this type — see `WConvert\Lead\LeadLog`.
 * Optional purpose counts describe the same submission events under each
 * purpose; neither those counts nor grouping count people.
 */
export interface LeadLog {
  purpose_counts?: { all: number; subscribers: number; enquiries: number; other?: number };
  submissions: number;
  grouped: boolean;
  leads: Lead[];
  groups: LeadGroup[];
  next_cursor: string | null;
  snapshot: string;
}

/** Shareable filters. Grouping and paging change the view, not this search scope. */
export interface LeadQuery {
  order?: 'oldest';
  search?: string;
  purpose?: 'subscribers' | 'enquiries' | 'other';
  optinId?: string;
  identifier?: string;
  leadId?: string;
  from?: string;
  to?: string;
}

export interface LeadPage extends LeadQuery {
  includeCounts?: boolean;
  grouped?: boolean;
  cursor?: string;
  snapshot?: string;
  groupIdentifier?: string;
}

export interface Retention {
  days: number | null;
  max_days: number;
}

export interface ErasureResult {
  identifier: string;
  removed: number;
}

export interface DeleteLeadsResult {
  removed: number;
}

export const leadParams = (filter: LeadPage): Record<string, string> => Object.fromEntries(
  Object.entries({ optin_id: filter.optinId, identifier: filter.identifier, lead_id: filter.leadId,
    search: filter.search, purpose: filter.purpose, order: filter.order,
    from: filter.from, to: filter.to, cursor: filter.cursor, snapshot: filter.snapshot,
    group_identifier: filter.groupIdentifier }).filter((entry): entry is [string, string] => typeof entry[1] === 'string' && entry[1] !== ''),
);

export const readLog = (filter: LeadPage = {}, signal?: AbortSignal) =>
  apiFetch<LeadLog>({
    path: '/wconvert/v1/leads/query',
    method: 'POST',
    signal,
    data: {
      ...leadParams(filter),
      grouped: filter.grouped ? '1' : '0',
      ...(filter.includeCounts ? { include_counts: '1' } : {}),
    },
  });

export const readRetention = (signal?: AbortSignal) =>
  apiFetch<Retention>({ path: '/wconvert/v1/leads/retention', ...(signal ? { signal } : {}) });

export const saveRetention = (days: number | null) =>
  apiFetch<Retention>({ path: '/wconvert/v1/leads/retention', method: 'POST', data: { days } });

/** Exact-identifier privacy erasure; the repeated value is the destructive confirmation. */
export const eraseIdentifier = (identifier: string) =>
  apiFetch<ErasureResult>({
    path: '/wconvert/v1/leads/identifier',
    method: 'DELETE',
    data: { identifier, confirmed_identifier: identifier },
  });

/** Delete specific submissions by ID (e.g. test or spam rows) without touching other rows from the same email or phone. */
export const deleteLeads = (ids: readonly string[]) =>
  apiFetch<DeleteLeadsResult>({
    path: '/wconvert/v1/leads/selected',
    method: 'DELETE',
    data: { ids: [...ids] },
  });

export const canExport = (): boolean => adminSettings()?.exportUrl !== undefined;

/** Submit export filters in the request body so contact details never enter browser or server URL logs. */
export const exportLeads = (filter: LeadPage = {}, format: 'leads' | 'questions' = 'leads'): boolean => {
  const base = adminSettings()?.exportUrl;

  if (base === undefined) {
    return false;
  }

  const params = leadParams({ ...filter, cursor: undefined });
  if (format === 'questions') params.format = 'questions';
  const form = document.createElement('form');
  form.method = 'post';
  form.action = base;
  form.hidden = true;

  for (const [name, value] of Object.entries(params)) {
    const input = document.createElement('input');
    input.type = 'hidden';
    input.name = name;
    input.value = value;
    form.appendChild(input);
  }

  document.body.appendChild(form);
  form.submit();
  form.remove();

  return true;
};
