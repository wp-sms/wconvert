import { useEffect, useId, useRef, useState } from 'react';
import { ArrowDownToLine, ArrowUpFromLine, Check, FileArchive, Image, Link, TriangleAlert } from 'lucide-react';
import { __, _n, sprintf } from '@wordpress/i18n';
import { Input } from '../components/ui/input';
import { Badge } from '../components/ui/badge';
import { Button } from '../components/ui/button';
import { Skeleton } from '../components/ui/skeleton';
import { Dialog } from '../components/ui/dialog';
import { AdminDialogContent, AdminDialogFooter, AdminDialogHeader } from '../components/ui/admin-dialog';
import { PickerDialogBody } from '../discovery/PickerDialog';
import { TryAgain } from '../shell/Region';
import { PreviewControls } from '../discovery/PreviewControls';
import { PreviewFrame } from '../discovery/PreviewFrame';
import { messageOf } from '../shell/loadable';
import { formatCount } from '../lib/format';
import {
  transferStatus, uploadDesign, prepareImport, applyImport, cancelImport, downloadDesign, importImage, withPreviewImages,
  type TransferDesign, type TransferStatus, type TransferPreview, type Config,
} from '../templates/transfer';
import { NativeSelect } from '../components/ui/native-select';
import { CheckRow } from '../shell/CheckRow';

export default function TemplateTransferDialog({ action, design, config, optin, onClose, onApply }: {
  action: 'import' | 'export'; design: TransferDesign; config: Config; optin: string;
  /** Returns a reason when the draft can no longer take the patch; the dialog shows it and stays open. */
  onClose: () => void; onApply: (patch: Config) => string | void;
}) {
  const contentId = useId();
  const [status, setStatus] = useState<TransferStatus | null>(null);
  const [statusFailed, setStatusFailed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [problems, setProblems] = useState<Record<string, string>>({});
  const [preview, setPreview] = useState<TransferPreview | null>(null);
  const [mode, setMode] = useState<'file' | 'keep'>('file');
  const [links, setLinks] = useState<Record<string, string>>({});
  const [linksEdited, setLinksEdited] = useState(false);
  const [reviewed, setReviewed] = useState(false);
  const [images, setImages] = useState<Record<string, string>>({});
  const [step, setStep] = useState(0);
  const [result, setResult] = useState(0);
  const [mobile, setMobile] = useState(false);
  const [fitHeight, setFitHeight] = useState(true);
  const [fileName, setFileName] = useState('');
  const [importName, setImportName] = useState('');
  const [dragging, setDragging] = useState(false);
  const fileInput = useRef<HTMLInputElement>(null);
  const session = useRef<string | null>(null);
  const committedLinks = useRef<Record<string, string>>({});
  const urls = useRef<Record<string, string>>({});
  const alive = useRef(true);
  // The design, or the file's once one is chosen. Until then there is no subject, only the action.
  const title = action === 'export' ? design.name || __('Export as template', 'wconvert') : importName || __('Import template', 'wconvert');
  const readStatus = () => {
    setStatusFailed(false); setError(null);
    transferStatus().then(value => { if (alive.current) setStatus(value); })
      .catch(reason => { if (alive.current) { setStatusFailed(true); setError(messageOf(reason)); } });
  };
  useEffect(() => {
    alive.current = true;
    readStatus();
    return () => {
      alive.current = false;
      if (session.current) void cancelImport(session.current).catch(() => undefined);
      Object.values(urls.current).forEach(URL.revokeObjectURL);
    };
  }, []);

  const run = async (work: () => Promise<void>) => {
    setBusy(true); setError(null);
    try { await work(); }
    catch (reason) {
      if (!alive.current) return;
      setError(messageOf(reason));
      const detail = reason as { data?: { problems?: Record<string, string> } };
      if (detail.data?.problems) setProblems(detail.data.problems);
    } finally { if (alive.current) setBusy(false); }
  };
  const prepare = async (id: string, nextMode = mode, resetLinks = false) => {
    setPreview(null); setReviewed(false);
    const nextCommitted: Record<string, string> = {};
    const replacements: Record<string, string> = {};
    if (!resetLinks) {
      Object.entries(committedLinks.current).forEach(([source, value]) => {
        const updated = links[value] ?? value;
        nextCommitted[source] = updated;
        if (updated !== source) replacements[source] = updated;
      });
      Object.entries(links).forEach(([source, value]) => {
        if (!(source in nextCommitted) && !Object.values(committedLinks.current).includes(source)) {
          nextCommitted[source] = value;
          if (value !== source) replacements[source] = value;
        }
      });
    }
    const next = await prepareImport(id, optin, config, nextMode, replacements);
    const loaded: Record<string, string> = {};
    try {
      const outcomes = await Promise.allSettled(next.assets.map(async asset => {
        loaded[asset.id] = urls.current[asset.id] ?? await importImage(id, asset.id);
      }));
      const failed = outcomes.find(outcome => outcome.status === 'rejected');
      if (failed?.status === 'rejected') throw failed.reason;
    } catch (reason) {
      Object.entries(loaded).forEach(([id, url]) => { if (!urls.current[id]) URL.revokeObjectURL(url); });
      throw reason;
    }
    if (!alive.current) { Object.values(loaded).forEach(URL.revokeObjectURL); return; }
    Object.entries(urls.current).forEach(([id, url]) => { if (!(id in loaded)) URL.revokeObjectURL(url); });
    urls.current = loaded; setImages(loaded);
    if (resetLinks) {
      committedLinks.current = Object.fromEntries(next.links.map(link => [link.url, link.url]));
    } else {
      committedLinks.current = nextCommitted;
    }
    setLinksEdited(Object.keys(replacements).length > 0);
    setPreview(next); setLinks({}); setStep(0); setResult(0);
  };
  const upload = (file: File | undefined) => {
    if (!file) return;
    void run(async () => {
      if (status && file.size > status.max_bytes) throw new Error(__('This file exceeds your site’s upload limit.', 'wconvert'));
      if (session.current) await cancelImport(session.current);
      session.current = null; setFileName(''); setImportName('');
      Object.values(urls.current).forEach(URL.revokeObjectURL); urls.current = {}; setImages({}); setPreview(null);
      const uploaded = await uploadDesign(file);
      session.current = uploaded.id;
      setFileName(file.name); setImportName(uploaded.name);
      if (!alive.current) { await cancelImport(uploaded.id); return; }
      await prepare(uploaded.id, mode, true);
    });
  };
  const changingLinks = Object.keys(links).length > 0;
  const rendered = action === 'export' ? design : preview ? withPreviewImages(preview.patch.template, images) : undefined;
  const results = rendered?.tree.steps[step]?.results ?? [];
  const notices = preview ? [...new Set(preview.notes)] : [];
  const close = () => { if (!busy) onClose(); };

  const hasReview = !!preview && (preview.links.length > 0 || notices.length > 0);
  const hasProblems = Object.keys(problems).length > 0;
  const showWorkspace = action === 'export' || !!session.current;
  const busyLabel = action === 'export' ? __('Creating your file…', 'wconvert') : preview ? __('Adding template to draft…', 'wconvert') : __('Preparing your preview…', 'wconvert');
  const reasonId = `${contentId}-reason`;
  // Typed link edits, whether or not the preview has caught up with them.
  const dirty = changingLinks || linksEdited;
  // Busy is `disabled`; a refusal is `aria-disabled` with the reason in the footer note (§9).
  const applyRefusal = !preview ? null
    : changingLinks ? __('Update the preview to apply your changed links.', 'wconvert')
    : hasReview && !reviewed ? __('Tick the review box to apply.', 'wconvert')
    : null;

  return <Dialog open onOpenChange={open => { if (!open) close(); }}>
    {/* Choosing a file is a short form; once there is one, this is a preview (§9). */}
    <AdminDialogContent size={showWorkspace ? 'lg' : 'sm'} className="wconvert-transfer-dialog" dirty={dirty && !busy} showCloseButton={!busy}
      onEscapeKeyDown={event => { if (busy) event.preventDefault(); }} onInteractOutside={event => { if (busy) event.preventDefault(); }}>
      <AdminDialogHeader title={<bdi>{title}</bdi>} meta={action === 'export'
        ? __('Take this campaign’s look to another WConvert site as a template.', 'wconvert')
        : __('Bring a template from another WConvert site into this campaign.', 'wconvert')} />
      <PickerDialogBody className="wconvert-transfer" aria-busy={busy}>
        {!status && !statusFailed && <div role="status" className="grid gap-2"><span className="sr-only">{__('Checking file support…', 'wconvert')}</span><Skeleton aria-hidden="true" className="h-40 w-full" /></div>}
        {statusFailed && <div className="grid justify-items-start gap-3"><p>{__('File support could not be checked.', 'wconvert')}</p><TryAgain onClick={readStatus} /></div>}
        {status && !status.zip && <p className="wconvert-transfer__alert">{__('This feature needs PHP ZIP support. Ask your host to enable it.', 'wconvert')}</p>}
        {action === 'import' && status?.zip && <input ref={fileInput} className="sr-only" type="file" tabIndex={-1} aria-label={__('Choose a WConvert template file', 'wconvert')} accept=".zip,application/zip" disabled={busy}
          onClick={event => { event.currentTarget.value = ''; }} onChange={event => upload(event.target.files?.[0])} />}
        {action === 'import' && status?.zip && !showWorkspace && <div className="wconvert-transfer__start">
          <div className="wconvert-transfer__dropzone" data-dragging={dragging || undefined}
            onDragOver={event => { event.preventDefault(); if (!busy) setDragging(true); }}
            onDragLeave={event => { if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setDragging(false); }}
            onDrop={event => { event.preventDefault(); setDragging(false); if (!busy) upload(event.dataTransfer.files[0]); }}>
            <span className="wconvert-transfer__file-icon" aria-hidden="true"><FileArchive /></span>
            <h3>{__('Drop your template file here', 'wconvert')}</h3>
            <p>{__('A .wconvert.zip file exported from WConvert', 'wconvert')}</p>
            <Button disabled={busy} onClick={() => fileInput.current?.click()}><ArrowUpFromLine aria-hidden="true" />{__('Choose file', 'wconvert')}</Button>
            <small>{sprintf(/* translators: %s: the largest file size allowed, in megabytes, e.g. “8”. */ __('Up to %s MB', 'wconvert'), formatCount(Math.floor(status.max_bytes / 1048576)))}</small>
          </div>

        </div>}
        {showWorkspace && <div className="wconvert-transfer__workspace">
          <section className="wconvert-transfer__preview" aria-label={__('Template preview', 'wconvert')}>
            <div className="wconvert-transfer__preview-heading"><span>{__('Template preview', 'wconvert')}</span><Badge variant="outline">{action === 'export' ? __('Current draft', 'wconvert') : __('Before you apply', 'wconvert')}</Badge></div>
            {rendered ? <>
              <PreviewControls mobile={mobile} onMobile={setMobile} template={rendered} step={step} onStep={value => { setStep(value); setResult(0); }} fitHeight={fitHeight} onFitHeight={setFitHeight} disabled={busy} />
              {results.length > 0 && <label className="wconvert-transfer__result">{__('Result to preview', 'wconvert')}<NativeSelect className="text-note" value={result} onChange={event => setResult(Number(event.target.value))}>{results.map((item, index) => <option key={item.id} value={index}>{item.heading || sprintf(/* translators: %s: the result's position in the list, starting at 1. */ __('Result %s', 'wconvert'), formatCount(index + 1))}</option>)}</NativeSelect></label>}
              <PreviewFrame template={rendered} displayType={action === 'export' ? design.display_type : preview!.patch.display_type} mobile={mobile} step={step} result={results[result]} fitHeight={fitHeight} />
            </> : busy ? <div role="status" className="wconvert-transfer__placeholder"><span className="sr-only">{__('Preparing your preview…', 'wconvert')}</span><Skeleton aria-hidden="true" className="h-full min-h-[20rem] w-full" /></div>
              : <div className="wconvert-transfer__placeholder"><FileArchive aria-hidden="true" /><p>{__('The preview could not be prepared.', 'wconvert')}</p><TryAgain onClick={() => void run(() => prepare(session.current!))} /></div>}
          </section>
          <div className="wconvert-transfer__settings">
            <div className="wconvert-transfer__identity"><FileArchive aria-hidden="true" /><div><h3>{action === 'export' ? design.name : importName}</h3><p>{action === 'export' ? __('WConvert template file · .zip', 'wconvert') : fileName}</p></div>
              {action === 'import' && <Button variant="ghost" disabled={busy} onClick={() => fileInput.current?.click()}>{__('Change file', 'wconvert')}</Button>}
            </div>
            {action === 'export' ? <>
              <section className="wconvert-transfer__section"><h3>{__('Included in your file', 'wconvert')}</h3>
                <ul className="wconvert-transfer__included">
                  <li><Check aria-hidden="true" /><div><strong>{__('Design & content', 'wconvert')}</strong><p>{__('Layout, styles, text, buttons, and screens', 'wconvert')}</p></div></li>
                  <li><Image aria-hidden="true" /><div><strong>{__('Supported images', 'wconvert')}</strong><p>{__('Packed into the file for use on another site', 'wconvert')}</p></div></li>
                  <li><Check aria-hidden="true" /><div><strong>{__('Your latest edits', 'wconvert')}</strong><p>{__('Includes changes you haven’t saved yet', 'wconvert')}</p></div></li>
                </ul>
              </section>
              <div className="wconvert-transfer__note"><h3>{__('Design only', 'wconvert')}</h3><p>{__('Campaign settings, connections and leads stay here. Some features may not transfer.', 'wconvert')}</p></div>
              {hasProblems && <section className="wconvert-transfer__warning"><h3><TriangleAlert aria-hidden="true" />{__('Some images can’t be included', 'wconvert')}</h3><ul>{Object.entries(problems).map(([slot, message]) => <li key={slot}>{message}</li>)}</ul><p>{__('Continue without these images, or cancel and replace them in the editor.', 'wconvert')}</p></section>}
            </> : <>
              <fieldset className="wconvert-transfer__section wconvert-transfer__content wconvert-radio-cards" disabled={busy}><legend>{__('Content to use', 'wconvert')}</legend>
                {(['file', 'keep'] as const).map(value => <label className="wconvert-radio-card" key={value}>
                  <input type="radio" name={contentId} aria-labelledby={`${contentId}-${value}-name`} aria-describedby={`${contentId}-${value}`} value={value} checked={mode === value} onChange={() => { setMode(value); if (session.current) void run(() => prepare(session.current!, value, true)); }} />
                  <span><strong id={`${contentId}-${value}-name`}>{value === 'file' ? __('Use file content', 'wconvert') : __('Keep my current content', 'wconvert')}</strong><small id={`${contentId}-${value}`}>{value === 'file' ? __('Start with the text and images in this file.', 'wconvert') : __('Fit your existing content into the new design.', 'wconvert')}</small></span>
                </label>)}
              </fieldset>
              {preview && <>
                {notices.length > 0 && <section className="wconvert-transfer__warning"><h3><TriangleAlert aria-hidden="true" />{__('Needs review', 'wconvert')}</h3><ul>{notices.map(note => <li key={note}>{note}</li>)}</ul></section>}
                {preview.links.length > 0 && <section className="wconvert-transfer__section"><h3><Link aria-hidden="true" />{__('Review links', 'wconvert')}<Badge variant="outline">{preview.links.length}</Badge></h3><p>{__('Keep these addresses or update them for this site.', 'wconvert')}</p>
                  {preview.links.map((link, index) => <label className="wconvert-transfer__link" key={link.url} htmlFor={`${contentId}-link-${index}`}><span><strong>{sprintf(/* translators: %s: the link's position in the list, starting at 1. */ __('Link %s', 'wconvert'), formatCount(index + 1))}</strong><small>{sprintf(/* translators: %s: how many places in the design use this link. */ _n('Used in %s place', 'Used in %s places', link.uses, 'wconvert'), formatCount(link.uses))}</small></span>
                    <Input id={`${contentId}-link-${index}`} type="text" value={links[link.url] ?? link.url} disabled={busy} aria-label={sprintf(/* translators: %s: the link's web address, e.g. “https://example.com/offer”. */ __('Link: %s', 'wconvert'), link.url)} onChange={event => { setLinks(current => ({ ...current, [link.url]: event.target.value })); setReviewed(false); }} />
                  </label>)}
                  <p className="wconvert-transfer__hint">{__('Linked files are not included.', 'wconvert')}</p>
                </section>}
                {changingLinks ? <div className="wconvert-transfer__update"><p>{__('Update the preview to review your changed links.', 'wconvert')}</p><Button variant="outline" disabled={busy} onClick={() => { if (session.current) void run(() => prepare(session.current!)); }}>{__('Update preview', 'wconvert')}</Button></div>
                  : hasReview && <CheckRow className="wconvert-transfer__review" checked={reviewed} disabled={busy} onChange={event => setReviewed(event.target.checked)} label={preview.links.length > 0 ? __('Keep these links and apply the reviewed changes', 'wconvert') : __('Apply the reviewed changes', 'wconvert')} />}
                <>{preview.assets.length > 0 && <p className="wconvert-transfer__hint">{__('Included images are added to your Media Library when you apply.', 'wconvert')}</p>}</>
              </>}
            </>}
          </div>
        </div>}
        {action === 'import' && status && !status.upload_images && <p className="wconvert-transfer__note">{__('Your account can import text-only templates. Image files require upload permission.', 'wconvert')}</p>}
      </PickerDialogBody>
      <AdminDialogFooter
        back={<Button variant="outline" disabled={busy} onClick={close}>{__('Cancel', 'wconvert')}</Button>}
        note={<span role="status" id={reasonId}>{busy ? busyLabel : applyRefusal ?? (action === 'import' ? __('Applies to this draft. Undo restores your previous design.', 'wconvert') : '')}</span>}
        error={error && <><TriangleAlert aria-hidden="true" className="me-1 inline size-4 align-text-bottom" />{error}</>}
      >
        {action === 'export' ? <Button disabled={busy || !status?.zip} onClick={() => void run(async () => { await downloadDesign(design, Object.keys(problems)); if (alive.current) onClose(); })}>
          <ArrowDownToLine aria-hidden="true" />{hasProblems ? __('Export without these images', 'wconvert') : __('Download template', 'wconvert')}
        </Button> : showWorkspace && <Button disabled={busy || !preview} aria-disabled={applyRefusal !== null || undefined}
          aria-describedby={applyRefusal !== null ? reasonId : undefined} onClick={() => {
            if (applyRefusal !== null) return;
            void run(async () => {
              if (!preview || !session.current) return;
              const result = await applyImport(session.current, preview.digest);
              const refused = alive.current ? onApply(result.patch) : undefined;
              if (refused) throw new Error(refused);
            });
          }}>{busy && preview ? __('Applying…', 'wconvert') : __('Apply to draft', 'wconvert')}</Button>}
      </AdminDialogFooter>
    </AdminDialogContent>
  </Dialog>;
}
