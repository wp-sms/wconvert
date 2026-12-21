import type { ReactNode, RefObject } from 'react';
import { __ } from '@wordpress/i18n';
import {
  ArrowDownToLine,
  ArrowLeft,
  ArrowUpFromLine,
  Eye,
  EyeOff,
  Info,
  MonitorPlay,
  MoreHorizontal,
  Redo2,
  Save,
  Undo2,
  Workflow,
} from 'lucide-react';
import { Button } from '../components/ui/button';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from '../components/ui/dropdown-menu';
import { TabsList, TabsTrigger } from '../components/ui/tabs';
import { BrandMark } from '../shell/Brand';
import { AttentionDot, HistoryControls, type BuilderHistoryControls } from './builderHelpers';

export interface BuilderHeaderProps {
  readonly backRef: RefObject<HTMLButtonElement | null>;
  readonly destinationsTabRef: RefObject<HTMLButtonElement | null>;
  readonly previewButtonRef: RefObject<HTMLButtonElement | null>;
  readonly campaignActionsRef: RefObject<HTMLButtonElement | null>;
  readonly backLabel?: string;
  readonly name: string;
  readonly onNameChange: (value: string) => void;
  readonly busy: boolean;
  readonly publishing: boolean;
  readonly dirty: boolean;
  readonly imported: boolean;
  readonly unpublishedChanges: boolean;
  readonly saved: boolean;
  readonly deletedAt: string | null;
  readonly publishedAt: string | null;
  readonly suspended: string | null;
  readonly goalLabel?: string | null;
  readonly blockedTabs: ReadonlySet<string>;
  readonly attentionId: string;
  readonly small: boolean;
  readonly mobileView?: 'edit' | 'flow' | null;
  readonly onToggleMobileView?: () => void;
  readonly hasEntry: boolean;
  readonly hasTemplate: boolean;
  readonly sitePreview: string | null;
  readonly history: BuilderHistoryControls;
  readonly onLeave: () => void;
  readonly onPreview: () => void;
  readonly onSave: () => void;
  readonly onPreloadRules: () => void;
  readonly onPreloadDestinations: () => void;
  readonly onPreloadPreview?: () => void;
  readonly onPreloadDetails?: () => void;
  readonly onImport: () => void;
  readonly onExport: () => void;
  readonly onOpenDetails: () => void;
  readonly canUnpublish?: boolean;
  readonly onUnpublish?: () => void;
  readonly readiness: ReactNode;
}

export function BuilderHeader({
  backRef,
  destinationsTabRef,
  previewButtonRef,
  campaignActionsRef,
  backLabel,
  name,
  onNameChange,
  busy,
  publishing,
  dirty,
  imported,
  unpublishedChanges,
  saved,
  deletedAt,
  publishedAt,
  suspended,
  goalLabel,
  blockedTabs,
  attentionId,
  small,
  mobileView = null,
  onToggleMobileView,
  hasEntry,
  hasTemplate,
  sitePreview,
  history,
  onLeave,
  onPreview,
  onSave,
  onPreloadRules,
  onPreloadDestinations,
  onPreloadPreview,
  onPreloadDetails,
  onImport,
  onExport,
  onOpenDetails,
  canUnpublish = false,
  onUnpublish,
  readiness,
}: BuilderHeaderProps) {
  return (
    <header className="wconvert-workspace__header">
      <Button
        ref={backRef}
        disabled={busy}
        type="button"
        variant="ghost"
        size="icon-sm"
        aria-label={backLabel ?? __('Back to campaigns', 'wconvert')}
        title={backLabel ?? __('Back to campaigns', 'wconvert')}
        onClick={onLeave}
      >
        <ArrowLeft aria-hidden="true" className="rtl:-scale-x-100" />
      </Button>
      <BrandMark className="wconvert-workspace__brand-mark" />
      <span className="sr-only">{__('WConvert', 'wconvert')}</span>
      <h1 className="sr-only">{name || __('Untitled campaign', 'wconvert')}</h1>
      <label className="sr-only" htmlFor="wconvert-optin-name">
        {__('Name', 'wconvert')}
      </label>
      <div className="wconvert-workspace__identity">
        <input
          id="wconvert-optin-name"
          className="wconvert-workspace__name"
          // As wide as the name, so the status sits right beside it (ADR 0136); CSS caps it.
          size={Math.min(32, Math.max(8, (name || __('Untitled campaign', 'wconvert')).length))}
          value={name}
          placeholder={__('Untitled campaign', 'wconvert')}
          disabled={busy}
          onChange={(event) => onNameChange(event.target.value)}
        />
        <span
          className="wconvert-workspace__save-state"
          role="status"
          data-published={!busy && !dirty && !unpublishedChanges && !saved && publishedAt && suspended === null && deletedAt === null ? '' : undefined}
          data-suspended={!busy && !dirty && !unpublishedChanges && !saved && publishedAt && suspended !== null ? '' : undefined}
        >
          {busy
            ? publishing ? __('Publishing…', 'wconvert') : __('Saving…', 'wconvert')
            : dirty
              ? imported ? __('Template imported, not saved', 'wconvert') : __('Unsaved changes', 'wconvert')
              : unpublishedChanges
                ? __('Unpublished changes', 'wconvert')
                : saved
                  ? __('Draft saved', 'wconvert')
                  : deletedAt !== null
                    ? __('In trash', 'wconvert')
                    : publishedAt && suspended !== null
                      ? __('Suspended', 'wconvert')
                      : publishedAt
                        ? __('Published', 'wconvert')
                        : __('Draft', 'wconvert')}
        </span>
        {!small && goalLabel && (
          <button
            type="button"
            className="wconvert-workspace__goal"
            disabled={busy}
            title={goalLabel}
            onPointerEnter={onPreloadDetails}
            onFocus={onPreloadDetails}
            onClick={onOpenDetails}
          >
            {goalLabel}
          </button>
        )}
      </div>
      <TabsList
        className="wconvert-workspace__navigation"
        aria-label={__('What you are editing', 'wconvert')}
      >
        {/* A tab holding something that blocks publishing carries a dot, described rather than renamed. */}
        <TabsTrigger value="edit" aria-describedby={blockedTabs.has('edit') ? attentionId : undefined}>{__('Edit', 'wconvert')}{blockedTabs.has('edit') && <AttentionDot />}</TabsTrigger>
        <TabsTrigger value="rules" onPointerEnter={onPreloadRules} onFocus={onPreloadRules} aria-describedby={blockedTabs.has('rules') ? attentionId : undefined}>{__('Display rules', 'wconvert')}{blockedTabs.has('rules') && <AttentionDot />}</TabsTrigger>
        <TabsTrigger ref={destinationsTabRef} value="destinations" onPointerEnter={onPreloadDestinations} onFocus={onPreloadDestinations} aria-describedby={blockedTabs.has('destinations') ? attentionId : undefined}>{__('Destinations', 'wconvert')}{blockedTabs.has('destinations') && <AttentionDot />}</TabsTrigger>
        <span id={attentionId} hidden>{__('Needs fixing before publishing', 'wconvert')}</span>
      </TabsList>
      <div className="wconvert-workspace__actions">
        {!small && <HistoryControls history={history} />}
        {/* One Preview, no menu (ADR 0138): on narrow phones Preview & Save draft fold into ⋯ so the header stays compact. */}
        {!small && (
          <>
            <Button variant="outline" ref={previewButtonRef} disabled={!hasEntry || busy} onPointerEnter={onPreloadPreview} onFocus={onPreloadPreview} onClick={onPreview}>
              <Eye aria-hidden="true" />
              {__('Preview', 'wconvert')}
            </Button>
            <Button variant="outline" disabled={busy || !dirty} onClick={onSave}>
              {busy
                ? publishing ? __('Publishing…', 'wconvert') : __('Saving…', 'wconvert')
                : __('Save draft', 'wconvert')}
            </Button>
          </>
        )}
        {readiness}
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button ref={campaignActionsRef} variant="ghost" size="icon-sm" disabled={busy} aria-label={__('Campaign actions', 'wconvert')} onPointerEnter={onPreloadDetails} onFocus={onPreloadDetails}>
              <MoreHorizontal aria-hidden="true" />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="wconvert-campaign-actions">
            {small && (
              <>
                <DropdownMenuItem disabled={busy || !dirty} onSelect={onSave}>
                  <Save aria-hidden="true" />
                  {busy
                    ? publishing ? __('Publishing…', 'wconvert') : __('Saving…', 'wconvert')
                    : __('Save draft', 'wconvert')}
                </DropdownMenuItem>
                <DropdownMenuItem disabled={!hasEntry || busy} onSelect={onPreview}>
                  <Eye aria-hidden="true" />
                  {__('Preview', 'wconvert')}
                </DropdownMenuItem>
                <DropdownMenuItem disabled={busy || !history.canUndo} onSelect={history.undo}>
                  <Undo2 aria-hidden="true" className="rtl:-scale-x-100" />
                  {history.labels.undo}
                </DropdownMenuItem>
                <DropdownMenuItem disabled={busy || !history.canRedo} onSelect={history.redo}>
                  <Redo2 aria-hidden="true" className="rtl:-scale-x-100" />
                  {history.labels.redo}
                </DropdownMenuItem>
                {mobileView !== null && onToggleMobileView && (
                  <DropdownMenuItem disabled={busy} onSelect={onToggleMobileView}>
                    <Workflow aria-hidden="true" />
                    {mobileView === 'flow' ? __('Switch to Canvas view', 'wconvert') : __('Switch to Flow view', 'wconvert')}
                  </DropdownMenuItem>
                )}
                <DropdownMenuSeparator />
              </>
            )}
            <DropdownMenuItem disabled={busy} onSelect={onImport}>
              <ArrowUpFromLine aria-hidden="true" />
              {__('Import template', 'wconvert')}
            </DropdownMenuItem>
            <DropdownMenuItem disabled={busy || !hasTemplate} onSelect={onExport}>
              <ArrowDownToLine aria-hidden="true" />
              {__('Export as template', 'wconvert')}
            </DropdownMenuItem>
            {/* The SAVED draft is what the site shows, so unsaved edits ask for a save first (ADR 0151). */}
            {sitePreview !== null && (dirty || !hasTemplate
              ? (
                <DropdownMenuItem aria-disabled="true" onSelect={(event) => event.preventDefault()}>
                  <MonitorPlay aria-hidden="true" />
                  {!hasTemplate ? __('Choose a template to preview on site', 'wconvert') : __('Save draft to preview on site', 'wconvert')}
                </DropdownMenuItem>
              )
              : (
                <DropdownMenuItem asChild disabled={busy}>
                  <a href={sitePreview} target="_blank" rel="noopener noreferrer">
                    <MonitorPlay aria-hidden="true" />
                    {__('Preview on site', 'wconvert')}
                    <span className="sr-only">{__('(opens in a new tab)', 'wconvert')}</span>
                  </a>
                </DropdownMenuItem>
              ))}
            <DropdownMenuItem disabled={busy} onSelect={onOpenDetails}>
              <Info aria-hidden="true" />
              {__('Campaign details', 'wconvert')}
            </DropdownMenuItem>
            {canUnpublish && onUnpublish && (
              <>
                <DropdownMenuSeparator />
                <DropdownMenuItem disabled={busy} onSelect={onUnpublish}>
                  <EyeOff aria-hidden="true" />
                  {__('Unpublish', 'wconvert')}
                </DropdownMenuItem>
              </>
            )}
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
    </header>
  );
}
