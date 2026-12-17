import { requestCapture, type Reply } from './capture-request';
import { protectionField } from './protection';
import { pageLabel } from '@renderer/page-labels';
import { journeyNotice } from '@renderer/journey-notice';
import type { Mounted } from '@renderer/mount';
import type { TemplateNode } from '@renderer/types';
import type { PayloadEntry } from './types';
import { beaconEndpoint } from './payload';
import { createBeacon, type BeaconKind } from './beacon';
import { clear, bindValidation, noResponse, pending, refuse } from './capture';
import { journeyNodes } from './journey-nodes';
import { fillReward } from './reward';
import { whenInViewport } from './viewport';

type Input = HTMLInputElement | HTMLSelectElement;
type PhoneControl = HTMLInputElement & { __p?: (value: string) => void; __r?: () => void };
const isCheck = (el: Input): boolean => el instanceof HTMLInputElement && el.type === 'checkbox';
const nonEmpty = (v: unknown): v is string => typeof v === 'string' && v.trim() !== '';
type AnyNode = TemplateNode & { id?: string; name?: string; action?: string; submission?: string };
interface Options { onLeadAccepted?(): void; onCaptured(): void; onDismiss?(): void; onRefused?(kind: 'correctable' | 'unconfirmed'): void; }

/** One mounted page owns unsaved answers and the expiring request capability. */
export function bindJourney(mounted: Mounted, entry: PayloadEntry, options: Options): void {
  const tree = entry.template?.tree;
  if (!tree || tree.submissions.length === 0) return;
  const beacon = createBeacon(beaconEndpoint());
  const counted = new Set<string>();
  const report = (kind: BeaconKind, index = step) => {
    const screen = tree.steps[index]; const key = `${screen.id}:${kind}`;
    if (counted.has(key) || !entry.capture_contract) return;
    counted.add(key); beacon.report(entry.id, kind, `screen:${entry.capture_contract}:${screen.id}`); beacon.flush();
  };
  let step = 0;
  let grant: string | undefined;
  let busy = false;
  const answers = new Map<string, string | boolean>();
  const accepted = new Set<string>();
  const fixed = new Set<string>();
  const cleared = new Set<string>();
  const nodes = new Map<string, { node: AnyNode; screen: number }>();
  tree.steps.forEach((screen, i) => journeyNodes(screen.content).forEach(raw => {
    const node = raw as AnyNode;
    if (typeof node.id === 'string') nodes.set(node.id, { node, screen: i });
  }));
  const submitScreen = (id: string) => [...nodes.values()].find(({ node }) => node.type === 'button' && node.submission === id && node.action === 'submit')?.screen ?? -1;
  const controls = () => [...(mounted.root?.querySelectorAll<Input>('[data-capture-id]') ?? [])];
  const save = () => { for (const input of controls()) if (!fixed.has(input.dataset.captureId!)) answers.set(input.dataset.captureId!, isCheck(input) ? (input as HTMLInputElement).checked : input.dataset.e164 ?? input.value); };
  function show(index: number) {
    if (index < 0 || index >= tree!.steps.length) return;
    step = index; mounted.showStep(index); bind();
    const root = mounted.root;
    if (root?.getClientRects().length) {
      const target = root.querySelector<HTMLElement>('h1,h2,h3,[role="heading"]') ?? root;
      target.tabIndex = -1; target.focus({ preventScroll: true });
    }
  }
  function bind() {
    const root = mounted.root;
    if (!root) return;
    const website = protectionField(root);
    bindValidation(root);
    root.setAttribute('aria-label', tree!.steps[step].name);
    const index = step;
    let stopObserve: (() => void) | undefined;
    const visible = () => {
      stopObserve?.();
      stopObserve = whenInViewport(root, () => { if (root.isConnected) report('screen_shown', index); });
    };
    visible();
    root.addEventListener('wconvert:shown', visible);
    root.addEventListener('wconvert:closed', () => stopObserve?.());
    root.addEventListener('wconvert:dismissed', () => report('screen_dismissed'));
    root.querySelector('.wc-close')?.addEventListener('click', () => report('screen_dismissed'));
    let reviewing = false;
    for (const input of controls()) {
      const id = input.dataset.captureId!;
      const value = answers.get(id);
      if (isCheck(input)) (input as HTMLInputElement).checked = value === true;
      else if (typeof value === 'string') {
        if ((input as PhoneControl).__p) (input as PhoneControl).__p!(value);
        else input.value = value;
      }
      else if (cleared.delete(id)) (input as PhoneControl).__r?.();
      if (fixed.has(id)) {
        reviewing = true;
        input.required = false;
        if (input instanceof HTMLSelectElement || isCheck(input)) input.disabled = true;
        else input.readOnly = true;
      }
    }
    if (reviewing) journeyNotice(root, pageLabel(19, 'Already saved. You can review these details, but cannot change them.'));
    for (const button of root.querySelectorAll<HTMLButtonElement>('button[data-action]')) {
      const d = button.dataset;
      if (accepted.has(d.submission!)) {
        if (d.action === 'submit') { d.action = 'next'; button.textContent = pageLabel(17, 'Continue'); }
        if (d.action === 'skip') button.hidden = button.disabled = true;
      }
    }
    root.addEventListener('click', event => {
      const button = (event.target as Element).closest<HTMLButtonElement>('button[data-action]');
      const action = button?.dataset.action;
      if (!button || action === 'submit' || (action === 'next' && root instanceof HTMLFormElement)) return;
      event.preventDefault();
      if (busy) return;
      if (action === 'next') {
        const invalid = controls().find(input => !input.checkValidity());
        if (invalid) { invalid.reportValidity(); return; }
      }
      save();
      if (action === 'next') { report('screen_advanced'); show(step + 1); }
      if (action === 'back') show(step - 1);
      if (action === 'close') { report('screen_dismissed'); options.onDismiss?.(); mounted.close(); }
      if (action === 'skip') {
        const submission = tree!.submissions.find(s => s.id === button.dataset.submission && !s.required);
        if (!submission || accepted.has(submission.id)) return;
        [...submission.fields, ...submission.consents].forEach(id => { answers.delete(id); cleared.add(id); });
        report('screen_skipped'); show(submitScreen(submission.id) + 1);
      }
    });
    root.addEventListener('submit', event => {
      event.preventDefault();
      if (busy) return;
      const button = (event as SubmitEvent).submitter as HTMLButtonElement | null
        ?? root.querySelector<HTMLButtonElement>('button[type="submit"]');
      if (!button) return;
      if (root instanceof HTMLFormElement && !root.reportValidity()) return;
      save();
      const action = button.dataset.action;
      if (action === 'next') { report('screen_advanced'); show(step + 1); return; }
      if (action !== 'submit') return;
      const submission = tree!.submissions.find(s => s.id === button.dataset.submission);
      if (!submission || accepted.has(submission.id)) return;
      const fields: Record<string, string> = {};
      for (const id of submission.fields) {
      const node = nodes.get(id)?.node;
      if (typeof node?.name === 'string' && typeof answers.get(id) === 'string') fields[node.name] = answers.get(id) as string;
      }
      busy = true; clear(root); const release = pending(root, button);
      void (async () => {
        try {
          const base = { optin_id: entry.id, contract: entry.capture_contract, website: website(), page_url: location.href };
          if (!grant) {
            const start = await requestCapture({ ...base, phase: 'start' });
            if (!nonEmpty(start.grant)) throw {};
            grant = start.grant;
          }
          const result = await requestCapture({ ...base, grant, submission: submission.id, fields,
            consent: submission.consents.length > 0 ? submission.consents.every(id => answers.get(id) === true) : undefined });
          if (!nonEmpty(result.id)) throw {};
          accepted.add(submission.id);
          [...submission.fields, ...submission.consents].forEach(id => fixed.add(id));
          release(); busy = false;
          fillReward(tree!, result.reward);
          if (accepted.size === 1) options.onLeadAccepted?.();
          report('screen_advanced'); show(step + 1);
          if (accepted.size === 1) options.onCaptured();
        } catch (error) {
          release(); busy = false;
          const reply = (error instanceof Error ? {} : error) as Reply;
          const field = reply?.data?.field;
          if (field) {
            const target = field === 'consent' ? nodes.get(submission.consents[0])
              : [...nodes.values()].find(({ node }) => node.name === field);
            if (target && target.screen !== step) show(target.screen);
          }
          if (mounted.root) refuse(mounted.root, reply?.message || noResponse(), field ?? null);
          options.onRefused?.(field || reply?.code?.startsWith('wconvert_verification_') ? 'correctable' : 'unconfirmed');
        }
      })();
    });
  }
  bind();
}
