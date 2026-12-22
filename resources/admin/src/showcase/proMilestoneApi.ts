import apiFetch from '@wordpress/api-fetch';

/** Permanently dismiss the Free Pro milestone card for the current user (ADR 0194). */
export const dismissProMilestone = () =>
  apiFetch<{ dismissed: boolean }>({ path: '/wconvert/v1/pro-milestone/dismiss', method: 'POST' });
