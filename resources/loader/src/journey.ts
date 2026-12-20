import { requestCapture, type Reply } from './capture-request';
import { protectionField } from './protection';
import { pageLabel } from '@renderer/page-labels';
import { journeyNotice } from '@renderer/journey-notice';
import type { Mounted } from '@renderer/mount';
import type { PayloadEntry } from './types';
import { clear, bindValidation, noResponse, pending, refuse } from './capture';
import {
  bindStepVisibility,
  collectFields,
  controlsOf,
  focusStep,
  hydrateControls,
  indexNodes,
  nonEmpty,
  saveControls,
  screenReporter,
  submitScreenOf,
} from './journey-shared';
import { fillReward } from './reward';

interface Options { onLeadAccepted?(): void; onCaptured(): void; onDismiss?(): void; onRefused?(kind: 'correctable' | 'unconfirmed'): void; }

/** One mounted page owns unsaved answers and the expiring request capability. */
export function bindJourney(mounted: Mounted, entry: PayloadEntry, options: Options): void {
  const tree = entry.template?.tree;
  if (!tree || tree.submissions.length === 0) return;
  let step = 0;
  let grant: string | undefined;
  let busy = false;
  const [, sendReport] = screenReporter(entry.id, entry.capture_contract, tree);
  const report = (kind: Parameters<typeof sendReport>[0], index = step) => sendReport(kind, index);
  const answers = new Map<string, string | boolean>();
  const accepted = new Set<string>();
  const fixed = new Set<string>();
  const cleared = new Set<string>();
  const nodes = indexNodes(tree);
  const save = () => saveControls(mounted.root, answers, fixed);
  function show(index: number) {
    if (index < 0 || index >= tree!.steps.length) return;
    step = index; mounted.showStep(index); bind(); focusStep(mounted.root);
  }
  function bind() {
    const root = mounted.root;
    if (!root) return;
    const website = protectionField(root);
    bindValidation(root);
    root.setAttribute('aria-label', tree!.steps[step].name);
    const index = step;
    bindStepVisibility(root, () => report('screen_shown', index), () => report('screen_dismissed'));
    if (hydrateControls(root, answers, fixed, cleared, accepted)) {
      journeyNotice(root, pageLabel(19, 'Already saved. You can review these details, but cannot change them.'));
    }
    root.addEventListener('click', event => {
      const button = (event.target as Element).closest<HTMLButtonElement>('button[data-action]');
      const action = button?.dataset.action;
      if (!button || action === 'submit' || (action === 'next' && root instanceof HTMLFormElement)) return;
      event.preventDefault();
      if (busy) return;
      if (action === 'next') {
        const invalid = controlsOf(root).find(input => !input.checkValidity());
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
        report('screen_skipped'); show(submitScreenOf(nodes, submission.id) + 1);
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
      const fields = collectFields(submission, nodes, answers);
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
