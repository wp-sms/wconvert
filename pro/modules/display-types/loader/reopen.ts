import { pageLabel } from '@renderer/page-labels';
import { scheduledMount } from '@loader/scheduled-mount';
import { campaignLifecycle } from '@loader/events';
import { googleFontsAllowed } from '@loader/payload';
import type { OptinControls, PayloadEntry } from '@loader/types';
import { captureInto } from '@loader/present';
import { mount } from '@renderer/mount';
import { mountPopover } from './popover';

import { reminder, type Teaser } from './reminder';

/** Translated by `PageLabels` and read off the page, as the close button's name is. */
export function reminderLabels(): [string, string] {
  return [pageLabel(21, 'Dismiss reminder'), pageLabel(22, 'Submission received — View details')];
}

export type Recoverable = PayloadEntry & { teaser?: Teaser };
/** Decode the compact published representation at Pro's composition boundary. */
export function unpack(entry: Recoverable): Recoverable {
  if (!Array.isArray(entry.teaser)) return entry;
  const [label, placement, gap, background, color, mobile] = entry.teaser;
  const corners = ['block_start_inline_start', 'block_start_inline_end', 'block_end_inline_start', 'block_end_inline_end'];
  return { ...entry, teaser: { label, placement: corners[placement], gap: gap ?? undefined, background, color,
    ...(mobile ? { mobile: { visible: mobile[0] ?? undefined, placement: corners[mobile[1]], gap: mobile[2] ?? undefined } } : {}) } };
}
export interface ReopenView { open(explicit?: boolean): boolean; isOpen(): boolean; refresh(): void; dispose(): void }
interface RecoveryOptions {
  restoring: boolean;
  allowed(continuing?: boolean): boolean;
  minimized(): void;
  stopped(): void;
  opened(): void;
}

/** A presentation of the same mounted form, not another campaign or form step. */
export function showReopen(entry: Recoverable, controls: OptinControls, recovery?: RecoveryOptions, bindCapture?: typeof captureInto): ReopenView | false {
  if (!entry.template || !entry.teaser?.label) return false;
  let completed = false;
  let expanded = false;
  let removed = false;
  const seen = new Set<string>();
  const once = (kind: keyof OptinControls) => {
    if (!seen.has(kind)) { seen.add(kind); controls[kind](); }
  };
  const { host, button, close, media, layout, confirmation } = reminder(entry.teaser, entry.template.tokens, reminderLabels());
  let returnFocus: HTMLElement | null = null;
  const origin = document.activeElement instanceof HTMLElement ? document.activeElement : null;
  const hide = () => { if (!host.isConnected) return; if (host.hasAttribute('popover')) { try { host.hidePopover?.(); } catch { /* degraded fixed fallback */ } } host.remove(); };
  const remind = () => {
    if (removed || !layout() || (!completed && recovery?.allowed() === false)) { hide(); return; }
    if (host.isConnected) return;
    document.body.appendChild(host);
    try { host.showPopover?.(); } catch { host.removeAttribute('popover'); }
  };
  const convert = () => {
    if (completed) return;
    completed = true; recovery?.stopped(); once('convert');
    if (!expanded && !removed) { button.textContent = confirmation; remind(); }
    else hide();
  };
  const dismiss = () => {
    expanded = false;
    if (completed) { removed = true; hide(); }
    else { recovery?.minimized(); once('dismiss'); remind(); if (returnFocus) button.focus(); }
  };
  const lifecycle = campaignLifecycle(entry);
  const mounted = scheduledMount(entry.display_type === 'slide_in' ? mountPopover : mount, {
    ...lifecycle,
    displayType: entry.display_type, placement: entry.placement, template: entry.template, endsAt: entry.ends_at,
    googleFonts: googleFontsAllowed(),
    onDismiss: dismiss,
    onClosed: () => {
      lifecycle.onClosed();
      if (!expanded) return;
      expanded = false;
      if (completed) { removed = true; hide(); }
      else if (recovery?.allowed() === false) hide();
    },
    onConvert: convert,
  });
  if (!mounted.mounted) return false;
  const open = (explicit = false) => {
    if (removed || (!explicit && !layout()) || (!completed && recovery?.allowed() === false)) { hide(); return false; }
    if (expanded) return true;
    hide();
    try { mounted.show(); } catch { mounted.close(); return false; }
    expanded = true; once('impression');
    if (entry.display_type === 'slide_in') {
      const root = mounted.root;
      if (root) { root.tabIndex = -1; root.focus(); }
    }
    return true;
  };
  button.addEventListener('click', () => { returnFocus = button; open(); });
  const dismissReminder = () => {
    const focused = document.activeElement === host;
    removed = true; hide(); recovery?.stopped();
    if (focused && origin?.isConnected) origin.focus({ preventScroll: true });
  };
  close.addEventListener('click', dismissReminder);
  host.addEventListener('keydown', event => { if (event.key === 'Escape') { event.stopPropagation(); dismissReminder(); } });
  (bindCapture ?? (window as Window & { __wcvJourneysCapture?: typeof captureInto }).__wcvJourneysCapture ?? captureInto)(mounted, entry, { impression: () => once('impression'), dismiss, convert });
  if (recovery?.restoring) { mounted.close(); remind(); }
  else {
    // Mobile visibility controls the reminder, never the initial campaign.
    try { mounted.show(); } catch { mounted.close(); return false; }
    expanded = true; once('impression'); recovery?.opened();
  }
  const refresh = () => {
    if (removed) return;
    if (completed) { if (!expanded) remind(); return; }
    if (recovery?.allowed(expanded) === false) { hide(); if (expanded) { expanded = false; mounted.close(); } }
    else if (!expanded) remind();
  };
  media.addEventListener('change', refresh);
  return { open: (explicit = false) => open(explicit) === true, isOpen: () => expanded, refresh, dispose() { removed = true; hide(); mounted.close(); media.removeEventListener('change', refresh); } };
}
