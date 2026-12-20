import apiFetch from '@wordpress/api-fetch';

export interface PrivacyDestination {
  id: string;
  label: string;
  type: string;
  type_label: string;
  /** Null means the configured type is no longer registered on this install. */
  fields: string[] | null;
}

export interface PrivacyDataMap {
  google_fonts?: boolean;
  /** Present while the weekly summary email is on (ADR 0176). */
  weekly_summary?: { recipients: string[] } | null;
  analytics_integration?: { configured: boolean; route: string; consent: string } | null;
  retention_days: number | null;
  destinations: PrivacyDestination[];
  browser: {
    additional?: string[];
    key: string;
    local_storage_expiry_days: null;
    cookie_fallback: boolean;
    cookie_fallback_days: number;
    contains_contact_details: boolean;
    contains_visitor_identifier: boolean;
    stores_ab_assignment: boolean;
    reopen_session: string | null;
    content_unlock?: string | null;
    cart_recovery: null | {
      key: string;
      expires_with_cart_session: boolean;
      contains_item_count: boolean;
      contains_cart_total: boolean;
      contains_contact_details: boolean;
    };
  };
  product_activity_retention_days?: number | null;
  beacon_rate_limit_seconds: number;
  capture_rate_limit_seconds: number;
  protection_provider?: string;
  resource_send_limit_seconds?: number;
}

export interface PrivacyGuidance {
  enabled: boolean;
}

export const readDataMap = (signal?: AbortSignal) => apiFetch<PrivacyDataMap>({
  path: '/wconvert/v1/privacy/data-map',
  ...(signal ? { signal } : {}),
});

export const readPrivacyGuidance = () => apiFetch<PrivacyGuidance>({
  path: '/wconvert/v1/privacy/guidance',
});

export const savePrivacyGuidance = (enabled: boolean) => apiFetch<PrivacyGuidance>({
  path: '/wconvert/v1/privacy/guidance',
  method: 'POST',
  data: { enabled },
});

export const readTeamAccess = () => apiFetch<{ enabled: boolean }>({
  path: '/wconvert/v1/access',
});

export const saveTeamAccess = (enabled: boolean) => apiFetch<{ enabled: boolean }>({
  path: '/wconvert/v1/access',
  method: 'POST',
  data: { enabled },
});
