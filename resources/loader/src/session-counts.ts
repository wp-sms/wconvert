import { captureEndpoint, isRecord } from './payload';
/** Tab-local functional pacing, with document-memory fallback when storage is denied. */
export const SESSION_KEY = 'wcv_display_session_v1';
export function sessionCounts() {
  const endpoint = captureEndpoint();
  let key = SESSION_KEY;
  try { if (endpoint) key += `:${new URL(endpoint, location.href).pathname}`; } catch { /* malformed endpoint */ }
  let counts: Record<string, number> = {};
  try {
    const parsed: unknown = JSON.parse(sessionStorage.getItem(key) ?? '{}');
    if (isRecord(parsed)) {
      counts = Object.fromEntries(Object.entries(parsed).filter((entry): entry is [string, number] => entry[0].length <= 64 && Number.isSafeInteger(entry[1]) && (entry[1] as number) > 0).slice(-128));
    }
  } catch { /* No cookie or persistent fallback. */ }
  return {
    read: () => counts,
    increment(id: string) {
      const next = (counts[id] ?? 0) + 1;
      delete counts[id];
      counts[id] = next;
      counts = Object.fromEntries(Object.entries(counts).slice(-128));
      try { sessionStorage.setItem(key, JSON.stringify(counts)); } catch { /* This document only. */ }
    },
  };
}
