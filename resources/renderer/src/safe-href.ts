import type { SlotLink } from './types';

export const SAFE_SCHEMES = ['http:', 'https:', 'mailto:'];

export function safeHref(href: SlotLink['href']): string | null {
  if (typeof href !== 'string' || href === '') {
    return null;
  }

  try {
    // A base is supplied so a relative href — which a site-resolved policy URL
    // may well be — parses at all. It is never used in the output.
    return SAFE_SCHEMES.includes(new URL(href, 'https://x.invalid').protocol) ? href : null;
  } catch {
    return null;
  }
}
