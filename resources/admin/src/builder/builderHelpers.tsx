import { memo, Suspense, useEffect, type ReactNode } from 'react';
import { __ } from '@wordpress/i18n';
import { Redo2, Undo2 } from 'lucide-react';
import { Button } from '../components/ui/button';
import { Dialog } from '../components/ui/dialog';
import { AdminDialogBody, AdminDialogContent, AdminDialogFooter, AdminDialogHeader } from '../components/ui/admin-dialog';
import { PickerDialogBody } from '../discovery/PickerDialog';
import { ChunkBoundary } from '../shell/ChunkBoundary';
import { RegionErrorState } from '../shell/Region';
import { RegionSkeleton } from '../shell/RegionSkeleton';
import type { DisplayRulesValue } from './rules/summaries';
import type { TemplateEntry, TemplateIndexEntry } from '../templates/api';
import type { Template } from '@renderer/types';

export type BuilderConfig = Record<string, unknown>;

export interface BuilderHistoryControls {
  readonly labels: { undo: string; redo: string };
  readonly canUndo: boolean;
  readonly canRedo: boolean;
  readonly undo: () => void;
  readonly redo: () => void;
}

const TYPES_INTO = new Set(['text', 'search', 'url', 'tel', 'email', 'password', 'number']);
const EVERY_INSTALL_HAS = 'popup';

export function typesInto(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) {
    return false;
  }

  return (
    target.isContentEditable
    || target instanceof HTMLTextAreaElement
    || (target instanceof HTMLInputElement && TYPES_INTO.has(target.type))
  );
}

export const HistoryControls = memo(function HistoryControls({
  history,
}: {
  readonly history: BuilderHistoryControls;
}) {
  const label = history.labels;

  return (
    <span className="wconvert-history">
      <Button
        type="button"
        variant="ghost"
        size="icon-sm"
        title={label.undo}
        disabled={!history.canUndo}
        onClick={history.undo}
      >
        <Undo2 aria-hidden="true" className="rtl:-scale-x-100" />
        <span className="sr-only">{label.undo}</span>
      </Button>
      <Button
        type="button"
        variant="ghost"
        size="icon-sm"
        title={label.redo}
        disabled={!history.canRedo}
        onClick={history.redo}
      >
        <Redo2 aria-hidden="true" className="rtl:-scale-x-100" />
        <span className="sr-only">{label.redo}</span>
      </Button>
    </span>
  );
});

export function asConfigPatch(patch: Partial<DisplayRulesValue>): Record<string, unknown> {
  if (patch.schedule === undefined) {
    return patch as Record<string, unknown>;
  }

  const { schedule, ...rest } = patch;

  return { ...rest, starts_at: schedule.starts_at, ends_at: schedule.ends_at };
}

export function displayTypeOf(config: BuilderConfig, templates: readonly TemplateIndexEntry[] | undefined): string {
  const declared = config.display_type;
  const templateId = config.template_id;
  const chosen = typeof templateId === 'string'
    ? templates?.find((entry) => entry.id === templateId)
    : undefined;

  return typeof declared === 'string' ? declared : (chosen?.display_type ?? EVERY_INSTALL_HAS);
}

export function chosenName(
  templateId: string | undefined,
  templates: readonly TemplateIndexEntry[] | undefined,
): string {
  if (templateId === undefined) {
    return __('Custom template', 'wconvert');
  }

  // Never the stored ID on screen (ADR 0131): a design no longer installed is named as such.
  return templates?.find((each) => each.id === templateId)?.name ?? __('Removed template', 'wconvert');
}

export function entryFor(
  template: Template,
  templateId: string | undefined,
  templates: readonly TemplateIndexEntry[],
): TemplateEntry {
  const source = templates.find((each) => each.id === templateId);

  return {
    id: templateId ?? 'optin',
    name: source?.name ?? templateId ?? '',
    display_type: source?.display_type ?? EVERY_INSTALL_HAS,
    // Carried so the dev-only export writes the library entry a design would
    // ACTUALLY ship as: `tier` is one of the entry's five keys now, and an
    // export missing it is an entry that reads as free by default rather than
    // by decision (`entry.ts`).
    tier: source?.tier,
    tree: template.tree,
    tokens: template.tokens,
  };
}

/**
 * The import/export dialog while its code downloads: the dialog it will be,
 * titled, with its body as a region skeleton — so the click opens the dialog
 * at once, and Escape still closes it.
 */
export function TransferSkeleton({ action, name, onClose }: { action: 'import' | 'export'; name: string; onClose: () => void }) {
  const title = action === 'export' ? name || __('Export as template', 'wconvert') : __('Import template', 'wconvert');
  return (
    <Dialog open onOpenChange={(open) => { if (!open) onClose(); }}>
      <AdminDialogContent size={action === 'export' ? 'lg' : 'sm'} className="wconvert-transfer-dialog">
        <AdminDialogHeader title={<bdi>{title}</bdi>} />
        <PickerDialogBody className="wconvert-transfer"><RegionSkeleton label={title} lines={4} /></PickerDialogBody>
      </AdminDialogContent>
    </Dialog>
  );
}

function DialogLoadingOverlay({ title, onClose }: { title: string; onClose: () => void }) {
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

  return (
    <div
      role="status"
      aria-busy="true"
      className="fixed inset-0 z-50 flex items-center justify-center bg-overlay"
    >
      <div className="wconvert-dialog w-full max-w-md rounded-lg border bg-card p-6 shadow-lg">
        <RegionSkeleton label={title} lines={3} />
        <div className="mt-4 flex justify-end">
          <Button type="button" variant="outline" onClick={onClose}>{__('Cancel', 'wconvert')}</Button>
        </div>
      </div>
    </div>
  );
}

export function DialogChunk({
  open,
  title,
  onClose,
  fallback,
  children,
}: {
  open: boolean;
  title: string;
  onClose: () => void;
  fallback?: ReactNode;
  children: ReactNode;
}) {
  const loading = fallback ?? (open ? <DialogLoadingOverlay title={title} onClose={onClose} /> : null);
  const failed = open ? (
    <Dialog open onOpenChange={(next) => { if (!next) onClose(); }}>
      <AdminDialogContent size="sm">
        <AdminDialogHeader title={title} />
        <AdminDialogBody>
          <RegionErrorState
            message={__('Part of WConvert didn’t load.', 'wconvert')}
            hint={__('Save your draft if needed, then reload the page. If it keeps happening, reinstall the plugin.', 'wconvert')}
          />
        </AdminDialogBody>
        <AdminDialogFooter>
          <Button type="button" variant="outline" onClick={onClose}>{__('Close', 'wconvert')}</Button>
        </AdminDialogFooter>
      </AdminDialogContent>
    </Dialog>
  ) : null;
  return (
    <ChunkBoundary failed={failed}>
      <Suspense fallback={loading}>{children}</Suspense>
    </ChunkBoundary>
  );
}

export function AttentionDot() {
  return <span className="wconvert-tab-attention" aria-hidden="true" />;
}

/**
 * A design the library withdrew (ADR 0156). The campaign keeps its copy —
 * nothing is ever removed from a site remotely — so this only says so, and why.
 */
export function withdrawnNote(reason: string | undefined): string | null {
  if (reason === undefined) return null;
  if (reason === 'rights') return __('Template withdrawn over image or content rights. Your copy stays. Choose another.', 'wconvert');
  if (reason === 'broken') return __('Template withdrawn because of a problem. Your copy stays. Choose another.', 'wconvert');
  return __('Template withdrawn from the WConvert library. Your copy stays and keeps working.', 'wconvert');
}
