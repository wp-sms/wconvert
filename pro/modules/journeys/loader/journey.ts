import { pageLabel } from '@renderer/page-labels';
import { safeHref } from '@renderer/safe-href';
import { requestCapture, type Reply } from '@loader/capture-request';
import { protectionField } from '@loader/protection';
import { answerReview } from '@renderer/answer-review';
import { journeyNotice } from '@renderer/journey-notice';
import type { Mounted } from '@renderer/mount';
import type { PayloadEntry } from '@loader/types';
import { bindValidation, clear, noResponse, pending, refuse } from '@loader/capture';
import { chooseResult, journeyTrace, type Answers } from '@loader/journey-rules';
import { graphTrace } from '@loader/journey-graph';
import { journeyNodes } from '@loader/journey-nodes';
import { isResultFirst } from '@loader/journey-mode';
import { journeyCapturePrefix } from '@loader/journey-capture';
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
} from '@loader/journey-shared';
import { fillReward } from '@loader/reward';
import { resultProducts } from './result-products';

interface Options { onLeadAccepted?(): void; onCaptured(): void; onCompleted?(): void; onDismiss?(): void; onRefused?(kind: 'correctable' | 'unconfirmed'): void; }

/** One mounted page owns unsaved answers and the expiring request capability. */
export function bindJourney(mounted: Mounted, entry: PayloadEntry, options: Options): void {
  const tree = entry.template?.tree;
  if (!tree || (tree.submissions.length === 0 && !tree.steps.some(screen => screen.kind === 'result'))) return;
  const route = (answers: Answers) => tree.graph ? graphTrace(tree.steps, tree.graph, answers) : journeyTrace(tree.steps, answers);
  const activeFor = (answers: Answers) => route(answers).answers;
  const nodes = indexNodes(tree);
  const resultAt = tree.steps.findIndex(screen => screen.kind === 'result');
  const resultFirst = isResultFirst(tree);
  const entryIndex = tree.graph ? Math.max(0, tree.steps.findIndex(screen => screen.id === tree.graph?.entry)) : 0;
  let step = entryIndex;
  let grant: string | undefined;
  let busy = false;
  const [beacon, sendReport] = screenReporter(entry.id, entry.capture_contract, tree);
  const report = (kind: Parameters<typeof sendReport>[0], index = step) => sendReport(kind, index);
  const resultClick = () => {
    beacon.report(entry.id, 'result_click'); beacon.flush();
    try { window.__wcvRevenueResult?.(entry.id); } catch { /* Optional observer. */ }
  };
  const answers = new Map<string, string | boolean>();
  const questionAnswers: Answers = {};
  const productScope = {};
  let completed = false;
  let stopProducts: (() => void) | undefined;
  const visited: number[] = [step];
  const accepted = new Set<string>();
  const fixed = new Set<string>();
  const lockedQuestions = new Set<string>();
  const cleared = new Set<string>();
  const validQuestions = (root: HTMLElement): boolean => {
    for (const node of nodes.values()) {
      if (node.screen !== step || node.node.type !== 'question' || typeof node.node.id !== 'string') continue;
      const questionId = node.node.id;
      const inputs = [...root.querySelectorAll<HTMLInputElement | HTMLTextAreaElement>('[data-question-id]')].filter(input => input.dataset.questionId === questionId);
      if (!inputs.length) continue;
      const answered = inputs[0] instanceof HTMLTextAreaElement ? inputs[0].value.trim() !== '' : inputs.some(input => input instanceof HTMLInputElement && input.checked);
      if ('required' in node.node && node.node.required === true && !answered) {
        inputs[0].setCustomValidity(pageLabel(100, 'Please answer this question.')); inputs[0].reportValidity(); inputs[0].focus(); return false;
      }
      inputs[0].setCustomValidity('');
    }
    return true;
  };
  const save = () => {
    saveControls(mounted.root, answers, fixed);
    const groups = new Map<string, (HTMLInputElement | HTMLTextAreaElement)[]>();
    for (const input of mounted.root?.querySelectorAll<HTMLInputElement | HTMLTextAreaElement>('[data-question-id]') ?? []) {
      const id = input.dataset.questionId ?? '';
      groups.set(id, [...(groups.get(id) ?? []), input]);
    }
    for (const [id, inputs] of groups) {
      if (lockedQuestions.has(id)) continue;
      const first = inputs[0];
      if (first instanceof HTMLTextAreaElement) {
        const value = first.value.trim();
        if (value) questionAnswers[id] = value; else delete questionAnswers[id];
      } else if (first.type === 'checkbox') {
        const values = inputs.filter(input => input instanceof HTMLInputElement && input.checked).map(input => input.value);
        if (values.length) questionAnswers[id] = values; else delete questionAnswers[id];
      } else {
        const value = inputs.find(input => input instanceof HTMLInputElement && input.checked)?.value;
        if (value) questionAnswers[id] = value; else delete questionAnswers[id];
      }
    }
    const active = activeFor(questionAnswers);
    for (const id of Object.keys(questionAnswers)) if (!(id in active)) delete questionAnswers[id];
  };
  const next = (index: number, direction: 1 | -1): number => {
    const path = route(questionAnswers).indices;
    const position = path.indexOf(index);
    return path[position + direction] ?? index;
  };
  function show(index: number) {
    if (index < 0 || index >= tree!.steps.length) return;
    stopProducts?.(); stopProducts = undefined;
    step = index; mounted.showStep(index); bind();
    if (tree!.steps[index].kind === 'result') {
      const result = chooseResult(tree!.steps[index].results ?? [], activeFor(questionAnswers));
      const root = mounted.root;
      const heading = root?.querySelector<HTMLElement>('[data-result-heading]');
      const body = root?.querySelector<HTMLElement>('[data-result-body]');
      const link = root?.querySelector<HTMLAnchorElement>('[data-result-link]');
      if (heading) heading.textContent = result?.heading ?? '';
      if (body) body.textContent = result?.body ?? '';
      if (link) {
        link.textContent = result?.link_label ?? '';
        const href = safeHref(result?.href);
        if (href) { link.href = href; link.rel = 'noopener'; link.hidden = false; }
        else { link.removeAttribute('href'); link.removeAttribute('rel'); link.hidden = true; }
      }
      const products = root?.querySelector<HTMLElement>('[data-result-products]');
      if (products) stopProducts = resultProducts.show(products, result, resultClick, entry.id, tree!.steps[index].id, productScope);
      if (!completed) { completed = true; options.onCompleted?.(); }
    }
    focusStep(mounted.root);
  }
  function bind() {
    const root = mounted.root;
    if (!root) return;
    const website = protectionField(root);
    bindValidation(root);
    root.setAttribute('aria-label', tree!.steps[step].name);
    if (tree!.steps[step].review_answers) answerReview(root, visited.filter(index => index !== step).flatMap(index => journeyNodes(tree!.steps[index].content)), activeFor(questionAnswers), pageLabel(20, 'Review your answers'));
    if (step === entryIndex && resultAt >= 0 && !resultFirst) {
      journeyNotice(root, pageLabel(18, 'Contact details are required before you see your result.'));
    }
    const index = step;
    bindStepVisibility(
      root,
      () => report('screen_shown', index),
      () => report('screen_dismissed'),
      () => { stopProducts?.(); stopProducts = undefined; },
    );
    let reviewing = hydrateControls(root, answers, fixed, cleared, accepted);
    for (const input of root.querySelectorAll<HTMLInputElement | HTMLTextAreaElement>('[data-question-id]')) {
      const value = questionAnswers[input.dataset.questionId ?? ''];
      if (input instanceof HTMLTextAreaElement) input.value = typeof value === 'string' ? value : '';
      else input.checked = Array.isArray(value) ? value.includes(input.value) : value === input.value;
      if (lockedQuestions.has(input.dataset.questionId ?? '')) { input.disabled = true; reviewing = true; }
      input.addEventListener('input', () => { for (const peer of root.querySelectorAll<HTMLInputElement | HTMLTextAreaElement>('[data-question-id]')) if (peer.dataset.questionId === input.dataset.questionId) peer.setCustomValidity(''); clear(root); });
    }
    if (reviewing) journeyNotice(root, pageLabel(19, 'Already saved. You can review these details, but cannot change them.'));
    if (tree!.steps[step].kind === 'result') {
      root.querySelector('[data-result-link]')?.addEventListener('click', () => { if (completed || !resultFirst) resultClick(); });
    }
    root.addEventListener('click', event => {
      const button = (event.target as Element).closest<HTMLButtonElement>('button[data-action]');
      const action = button?.dataset.action;
      if (!button || action === 'submit' || (action === 'next' && root instanceof HTMLFormElement)) return;
      event.preventDefault();
      if (busy) return;
      if (action === 'next') {
        if (!validQuestions(root)) return;
        const invalid = [...controlsOf(root), ...root.querySelectorAll<HTMLInputElement | HTMLTextAreaElement>('[data-question-id]')].find(input => !input.checkValidity());
        if (invalid) { invalid.reportValidity(); return; }
      }
      save();
      if (action === 'next') { report('screen_advanced'); const target = next(step, 1); if (target !== step) { visited.push(target); show(target); } }
      if (action === 'back') { visited.pop(); show(visited[visited.length - 1] ?? next(step, -1)); }
      if (action === 'close') { report('screen_dismissed'); options.onDismiss?.(); mounted.close(); }
      if (action === 'skip') {
        const submission = tree!.submissions.find(s => s.id === button.dataset.submission && !s.required);
        if (!submission || accepted.has(submission.id)) return;
        [...submission.fields, ...submission.consents].forEach(id => { answers.delete(id); cleared.add(id); });
        report('screen_skipped'); const target = next(submitScreenOf(nodes, submission.id), 1); visited.push(target); show(target);
      }
    });
    root.addEventListener('submit', event => {
      event.preventDefault();
      if (busy) return;
      const button = (event as SubmitEvent).submitter as HTMLButtonElement | null
        ?? root.querySelector<HTMLButtonElement>('button[type="submit"]');
      if (!button) return;
      if (root instanceof HTMLFormElement && !root.reportValidity()) return;
      if (!validQuestions(root)) return;
      save();
      if (button.dataset.action === 'next') { report('screen_advanced'); const target = next(step, 1); if (target !== step) { visited.push(target); show(target); } return; }
      if (button.dataset.action !== 'submit') return;
      const submission = tree!.submissions.find(s => s.id === button.dataset.submission);
      if (!submission || accepted.has(submission.id)) return;
      const snapshot = journeyCapturePrefix(tree!.steps, tree!.graph, step, questionAnswers);
      if (!snapshot) { refuse(root, noResponse(), null); options.onRefused?.('correctable'); return; }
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
          const result = await requestCapture({ ...base, grant, submission: submission.id, fields, question_answers: snapshot.answers,
            consent: submission.consents.length > 0 ? submission.consents.every(id => answers.get(id) === true) : undefined });
          if (!nonEmpty(result.id)) throw {};
          accepted.add(submission.id);
          [...submission.fields, ...submission.consents].forEach(id => fixed.add(id));
          snapshot.questionIds.forEach(id => lockedQuestions.add(id));
          release(); busy = false;
          fillReward(tree!, result.reward);
          if (accepted.size === 1) options.onLeadAccepted?.();
          report('screen_advanced'); const target = next(step, 1); if (target !== step) { visited.push(target); show(target); }
          if (accepted.size === 1 && resultAt < 0) options.onCaptured();
        } catch (error) {
          release(); busy = false;
          const reply = (error instanceof Error ? {} : error) as Reply;
          const field = reply?.data?.field;
          if (field) {
            const target = field === 'consent' ? nodes.get(submission.consents[0])
              : nodes.get(field) ?? [...nodes.values()].find(({ node }) => node.name === field);
            if (target && target.screen !== step) {
              const back = visited.lastIndexOf(target.screen);
              if (back >= 0) visited.length = back + 1;
              else visited.push(target.screen);
              show(target.screen);
            }
          }
          const isQuestion = !!field && nodes.get(field)?.node.type === 'question';
          if (mounted.root) refuse(mounted.root, reply?.message || noResponse(), isQuestion ? `wcq-${field}` : field ?? null);
          options.onRefused?.(field || reply?.code?.startsWith('wconvert_verification_') ? 'correctable' : 'unconfirmed');
        }
      })();
    });
  }
  if (tree.graph && step !== 0) mounted.showStep(step);
  bind();
}
