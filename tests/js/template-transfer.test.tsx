import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { render, screen, waitFor, cleanup } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, expect, it, onTestFinished, vi } from 'vitest';
import type { Template } from '../../resources/renderer/src/types';
import * as transfer from '../../resources/admin/src/templates/transfer';
import TemplateTransferDialog from '../../resources/admin/src/builder/TemplateTransferDialog';

vi.mock('../../resources/admin/src/templates/transfer', async importOriginal => ({
  ...await importOriginal<typeof transfer>(),
  transferStatus: vi.fn(), uploadDesign: vi.fn(), prepareImport: vi.fn(), applyImport: vi.fn(), cancelImport: vi.fn(), downloadDesign: vi.fn(), importImage: vi.fn(),
}));
const fixture = JSON.parse(readFileSync(resolve(import.meta.dirname, '../fixtures/templates/editor-card.json'), 'utf8')) as Template;
const config = { template: fixture, display_type: 'popup' };
const preview = { digest: 'reviewed', patch: { template: fixture, display_type: 'popup' }, notes: [], links: [{ url: 'https://old.example/offer', uses: 2 }], assets: [] };
const file = () => new File(['zip'], 'offer.wconvert.zip', { type: 'application/zip' });
beforeEach(() => {
  vi.resetAllMocks();
  URL.revokeObjectURL = vi.fn();
  vi.mocked(transfer.transferStatus).mockResolvedValue({ zip: true, max_bytes: 25000000, upload_images: true });
  vi.mocked(transfer.uploadDesign).mockResolvedValue({ id: 'session', name: 'Offer', images: 0, notes: [] });
  vi.mocked(transfer.prepareImport).mockResolvedValue(preview);
  vi.mocked(transfer.applyImport).mockResolvedValue({ patch: preview.patch });
  vi.mocked(transfer.cancelImport).mockResolvedValue({});
});
afterEach(cleanup);

/** Sizes and counts read in the site's digits, like every other number in the admin (ADR 0131). */
it('writes the size limit and link uses in the site’s digits', async () => {
  document.documentElement.lang = 'fa-IR';
  onTestFinished(() => { document.documentElement.lang = ''; });
  const user = userEvent.setup();
  render(<TemplateTransferDialog action="import" design={{ ...fixture, name: 'Current', display_type: 'popup' }} config={config} optin="campaign" onClose={vi.fn()} onApply={vi.fn()} />);
  expect(await screen.findByText(/Up to ۲۳ MB/)).toBeInTheDocument();
  await user.upload(await screen.findByLabelText('Choose a WConvert template file'), file());
  expect(await screen.findByText('Used in ۲ places')).toBeInTheDocument();
});

/** A draft that changed under the import is refused in the dialog, beside Apply — not behind its overlay. */
it('shows a refused apply inside the dialog and stays open', async () => {
  const onApply = vi.fn(() => 'Your draft changed during import.'); const onClose = vi.fn(); const user = userEvent.setup();
  render(<TemplateTransferDialog action="import" design={{ ...fixture, name: 'Current', display_type: 'popup' }} config={config} optin="campaign" onClose={onClose} onApply={onApply} />);
  await user.upload(await screen.findByLabelText('Choose a WConvert template file'), file());
  await user.click(await screen.findByRole('checkbox', { name: 'Keep these links and apply the reviewed changes' }));
  await user.click(screen.getByRole('button', { name: 'Apply to draft' }));
  expect(await screen.findByRole('alert')).toHaveTextContent('Your draft changed during import.');
  expect(screen.getByRole('dialog')).toBeInTheDocument();
  expect(onClose).not.toHaveBeenCalled();
});

it('is Small while it asks for a file and Large once it shows the file’s preview, named for the template', async () => {
  const user = userEvent.setup();
  render(<TemplateTransferDialog action="import" design={{ ...fixture, name: 'Current', display_type: 'popup' }} config={config} optin="campaign" onClose={vi.fn()} onApply={vi.fn()} />);
  const dialog = await screen.findByRole('dialog', { name: 'Import template' });
  expect(dialog).toHaveAttribute('data-size', 'sm');
  await user.upload(await screen.findByLabelText('Choose a WConvert template file'), file());
  await screen.findByText('Review links');
  expect(screen.getByRole('dialog', { name: 'Offer' })).toHaveAttribute('data-size', 'lg');
});

it('exports at Large, named for the design', async () => {
  render(<TemplateTransferDialog action="export" design={{ ...fixture, name: 'Current', display_type: 'popup' }} config={config} optin="campaign" onClose={vi.fn()} onApply={vi.fn()} />);
  expect(await screen.findByRole('dialog', { name: 'Current' })).toHaveAttribute('data-size', 'lg');
});

it('asks before losing a typed link, updated into the preview or not, and only then', async () => {
  const onClose = vi.fn(); const user = userEvent.setup();
  render(<TemplateTransferDialog action="import" design={{ ...fixture, name: 'Current', display_type: 'popup' }} config={config} optin="campaign" onClose={onClose} onApply={vi.fn()} />);
  await user.upload(await screen.findByLabelText('Choose a WConvert template file'), file());
  const link = await screen.findByRole('textbox', { name: 'Link: https://old.example/offer' });
  await user.type(link, '/new');
  await user.keyboard('{Escape}');
  expect(screen.getByRole('group', { name: 'Discard changes?' })).toBeInTheDocument();
  expect(onClose).not.toHaveBeenCalled();
  await user.click(screen.getByRole('button', { name: 'Keep editing' }));

  await user.click(screen.getByRole('button', { name: 'Update preview' }));
  await screen.findByRole('checkbox', { name: 'Keep these links and apply the reviewed changes' });
  expect(transfer.prepareImport).toHaveBeenLastCalledWith('session', 'campaign', config, 'file', { 'https://old.example/offer': 'https://old.example/offer/new' });
  await user.keyboard('{Escape}');
  expect(screen.getByRole('group', { name: 'Discard changes?' })).toBeInTheDocument();
  await user.click(screen.getByRole('button', { name: 'Discard' }));
  expect(onClose).toHaveBeenCalledOnce();
});

it('closes on Escape while nothing was typed', async () => {
  const onClose = vi.fn(); const user = userEvent.setup();
  render(<TemplateTransferDialog action="import" design={{ ...fixture, name: 'Current', display_type: 'popup' }} config={config} optin="campaign" onClose={onClose} onApply={vi.fn()} />);
  await user.upload(await screen.findByLabelText('Choose a WConvert template file'), file());
  await screen.findByRole('textbox', { name: 'Link: https://old.example/offer' });
  await user.keyboard('{Escape}');
  expect(onClose).toHaveBeenCalledOnce();
});

it('previews file content before one explicit reviewed Apply and leaves persistence to the editor', async () => {
  const onApply = vi.fn(); const user = userEvent.setup();
  render(<TemplateTransferDialog action="import" design={{ ...fixture, name: 'Current', display_type: 'popup' }} config={config} optin="campaign" onClose={vi.fn()} onApply={onApply} />);
  await user.upload(await screen.findByLabelText('Choose a WConvert template file'), file());
  await screen.findByText('Review links');
  expect(transfer.prepareImport).toHaveBeenCalledWith('session', 'campaign', config, 'file', {});
  expect(onApply).not.toHaveBeenCalled();
  expect(screen.getByRole('button', { name: 'Apply to draft' })).toHaveAttribute('aria-disabled', 'true');
  await user.click(screen.getByRole('checkbox', { name: 'Keep these links and apply the reviewed changes' }));
  await user.click(screen.getByRole('button', { name: 'Apply to draft' }));
  await waitFor(() => expect(onApply).toHaveBeenCalledExactlyOnceWith(preview.patch));
  expect(transfer.applyImport).toHaveBeenCalledWith('session', 'reviewed');
});

it('requires another preview after changing a link and does not apply on cancellation', async () => {
  const onApply = vi.fn(); const onClose = vi.fn(); const user = userEvent.setup();
  render(<TemplateTransferDialog action="import" design={{ ...fixture, name: 'Current', display_type: 'popup' }} config={config} optin="campaign" onClose={onClose} onApply={onApply} />);
  await user.upload(await screen.findByLabelText('Choose a WConvert template file'), file());
  const link = await screen.findByRole('textbox', { name: 'Link: https://old.example/offer' });
  await user.clear(link); await user.type(link, 'https://new.example/offer');
  expect(screen.getByRole('button', { name: 'Apply to draft' })).toHaveAttribute('aria-disabled', 'true');
  await user.click(screen.getByRole('button', { name: 'Update preview' }));
  await waitFor(() => expect(transfer.prepareImport).toHaveBeenLastCalledWith('session', 'campaign', config, 'file', { 'https://old.example/offer': 'https://new.example/offer' }));
  await user.click(screen.getByRole('button', { name: 'Cancel' }));
  expect(onClose).toHaveBeenCalled(); expect(onApply).not.toHaveBeenCalled();
});

it('keeps the current draft untouched when a file is refused', async () => {
  vi.mocked(transfer.uploadDesign).mockRejectedValue({ message: 'This journey needs Pro.' });
  const onApply = vi.fn(); const user = userEvent.setup();
  render(<TemplateTransferDialog action="import" design={{ ...fixture, name: 'Current', display_type: 'popup' }} config={config} optin="campaign" onClose={vi.fn()} onApply={onApply} />);
  await user.upload(await screen.findByLabelText('Choose a WConvert template file'), file());
  expect(await screen.findByRole('alert')).toHaveTextContent('This journey needs Pro.');
  expect(transfer.prepareImport).not.toHaveBeenCalled(); expect(onApply).not.toHaveBeenCalled();
});

it('keeps successive link edits anchored to the file and resets them when switching content', async () => {
  vi.mocked(transfer.prepareImport).mockImplementation(async (_id, _optin, _config, _mode, links) => ({ ...preview, links: [{ url: links['https://old.example/offer'] ?? 'https://old.example/offer', uses: 2 }] }));
  const user = userEvent.setup();
  render(<TemplateTransferDialog action="import" design={{ ...fixture, name: 'Current', display_type: 'popup' }} config={config} optin="campaign" onClose={vi.fn()} onApply={vi.fn()} />);
  await user.upload(await screen.findByLabelText('Choose a WConvert template file'), file());
  for (const [from, to] of [['old', 'new'], ['new', 'final']]) {
    const link = await screen.findByRole('textbox', { name: `Link: https://${from}.example/offer` });
    await user.clear(link); await user.type(link, `https://${to}.example/offer`);
    await user.click(screen.getByRole('button', { name: 'Update preview' }));
    await screen.findByRole('textbox', { name: `Link: https://${to}.example/offer` });
  }
  expect(transfer.prepareImport).toHaveBeenLastCalledWith('session', 'campaign', config, 'file', { 'https://old.example/offer': 'https://final.example/offer' });
  await user.click(screen.getByRole('radio', { name: 'Keep my current content' }));
  await waitFor(() => expect(transfer.prepareImport).toHaveBeenLastCalledWith('session', 'campaign', config, 'keep', {}));
});

it('asks for an explicit second download when unsupported images must be omitted', async () => {
  const onClose = vi.fn(); const user = userEvent.setup();
  const design = { ...fixture, name: 'Current', display_type: 'popup' };
  vi.mocked(transfer.downloadDesign).mockRejectedValueOnce({ message: 'Some images cannot be exported.', data: { problems: { hero: 'Replace the remote hero image.' } } }).mockResolvedValueOnce(undefined);
  render(<TemplateTransferDialog action="export" design={design} config={config} optin="campaign" onClose={onClose} onApply={vi.fn()} />);
  const download = await screen.findByRole('button', { name: 'Download template' });
  await waitFor(() => expect(download).toBeEnabled());
  await user.click(download);
  expect(await screen.findByText('Some images can’t be included')).toBeVisible();
  expect(onClose).not.toHaveBeenCalled();
  expect(transfer.downloadDesign).toHaveBeenCalledExactlyOnceWith(design, []);
  await user.click(screen.getByRole('button', { name: 'Export without these images' }));
  await waitFor(() => expect(transfer.downloadDesign).toHaveBeenLastCalledWith(design, ['hero']));
  expect(onClose).toHaveBeenCalledOnce();
});

it('returns to file selection when a replacement file is refused instead of retrying a cancelled session', async () => {
  const user = userEvent.setup();
  render(<TemplateTransferDialog action="import" design={{ ...fixture, name: 'Current', display_type: 'popup' }} config={config} optin="campaign" onClose={vi.fn()} onApply={vi.fn()} />);
  await user.upload(await screen.findByLabelText('Choose a WConvert template file'), file());
  await screen.findByRole('button', { name: 'Change file' });
  vi.mocked(transfer.uploadDesign).mockRejectedValueOnce({ message: 'This file is not a WConvert design.' });
  await user.upload(screen.getByLabelText('Choose a WConvert template file'), new File(['bad'], 'other.zip', { type: 'application/zip' }));
  expect(await screen.findByRole('alert')).toHaveTextContent('This file is not a WConvert design.');
  expect(transfer.cancelImport).toHaveBeenCalledWith('session');
  expect(screen.getByRole('button', { name: 'Choose file' })).toBeEnabled();
  expect(screen.queryByRole('button', { name: 'Retry preview' })).not.toBeInTheDocument();
  expect(screen.queryByRole('button', { name: 'Apply to draft' })).not.toBeInTheDocument();
});

it('tracks every original source URL when two links merge and are edited again (#502)', async () => {
  const user = userEvent.setup();
  vi.mocked(transfer.prepareImport)
    .mockResolvedValueOnce({
      digest: 'd1',
      patch: { template: fixture, display_type: 'popup' },
      assets: [],
      notes: [],
      links: [{ url: 'https://a.example', uses: 1 }, { url: 'https://b.example', uses: 1 }],
    })
    .mockResolvedValueOnce({
      digest: 'd2',
      patch: { template: fixture, display_type: 'popup' },
      assets: [],
      notes: [],
      links: [{ url: 'https://b.example', uses: 2 }],
    })
    .mockResolvedValueOnce({
      digest: 'd3',
      patch: { template: fixture, display_type: 'popup' },
      assets: [],
      notes: [],
      links: [{ url: 'https://c.example', uses: 2 }],
    });

  render(<TemplateTransferDialog action="import" design={{ ...fixture, name: 'Current', display_type: 'popup' }} config={config} optin="campaign" onClose={vi.fn()} onApply={vi.fn()} />);
  await user.upload(await screen.findByLabelText('Choose a WConvert template file'), file());

  // Round 1: merge https://a.example into https://b.example
  const linkA = await screen.findByLabelText('Link: https://a.example');
  await user.clear(linkA);
  await user.type(linkA, 'https://b.example');
  await user.click(screen.getByRole('button', { name: 'Update preview' }));

  // Round 2: edit merged https://b.example (2 places) -> https://c.example
  const merged = await screen.findByLabelText('Link: https://b.example');
  await user.clear(merged);
  await user.type(merged, 'https://c.example');
  await user.click(screen.getByRole('button', { name: 'Update preview' }));

  expect(transfer.prepareImport).toHaveBeenLastCalledWith(
    'session',
    'campaign',
    config,
    'file',
    { 'https://a.example': 'https://c.example', 'https://b.example': 'https://c.example' },
  );
});
