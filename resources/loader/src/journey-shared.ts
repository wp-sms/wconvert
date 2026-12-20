import { pageLabel } from '@renderer/page-labels';
import type { TemplateNode, TemplateTree } from '@renderer/types';
import { beaconEndpoint } from './payload';
import { sharedBeacon, type BeaconKind } from './beacon';
import { journeyNodes } from './journey-nodes';
import { whenInViewport } from './viewport';

export type JourneyInput = HTMLInputElement | HTMLSelectElement;
type PhoneControl = HTMLInputElement & { __p?: (value: string) => void; __r?: () => void };
export type AnyJourneyNode = TemplateNode & { id?: string; name?: string; action?: string; submission?: string };
export type NodeMap = Map<string, { node: AnyJourneyNode; screen: number }>;

const isCheck = (el: JourneyInput): boolean => el instanceof HTMLInputElement && el.type === 'checkbox';
export const nonEmpty = (v: unknown): v is string => typeof v === 'string' && v.trim() !== '';
export const controlsOf = (root: HTMLElement | null): JourneyInput[] => [...(root?.querySelectorAll<JourneyInput>('[data-capture-id]') ?? [])];

export function indexNodes(tree: TemplateTree): NodeMap {
  const nodes: NodeMap = new Map();
  tree.steps.forEach((screen, i) => journeyNodes(screen.content).forEach(raw => {
    const node = raw as AnyJourneyNode;
    if (typeof node.id === 'string') nodes.set(node.id, { node, screen: i });
  }));
  return nodes;
}

export const submitScreenOf = (nodes: NodeMap, id: string): number =>
  [...nodes.values()].find(({ node }) => node.type === 'button' && node.submission === id && node.action === 'submit')?.screen ?? -1;

export function screenReporter(id: string, contract: string | undefined, tree: TemplateTree): [ReturnType<typeof sharedBeacon>, (kind: BeaconKind, index: number) => void] {
  const beacon = sharedBeacon(beaconEndpoint());
  const counted = new Set<string>();
  return [beacon, (kind, index) => {
    const screen = tree.steps[index];
    const key = `${screen.id}:${kind}`;
    if (counted.has(key) || !contract) return;
    counted.add(key);
    beacon.report(id, kind, `screen:${contract}:${screen.id}`);
    beacon.flush();
  }];
}

export function focusStep(root: HTMLElement | null): void {
  if (root?.getClientRects().length) {
    const target = root.querySelector<HTMLElement>('h1,h2,h3,[role="heading"]') ?? root;
    target.tabIndex = -1;
    target.focus({ preventScroll: true });
  }
}

export function bindStepVisibility(root: HTMLElement, onShow: () => void, onDismiss: () => void, onClose?: () => void): void {
  let stop: (() => void) | undefined;
  const visible = () => {
    stop?.();
    stop = whenInViewport(root, () => { if (root.isConnected) onShow(); });
  };
  visible();
  root.addEventListener('wconvert:shown', visible);
  root.addEventListener('wconvert:closed', () => { stop?.(); onClose?.(); });
  root.addEventListener('wconvert:dismissed', onDismiss);
}

export function saveControls(root: HTMLElement | null, answers: Map<string, string | boolean>, fixed: Set<string>): void {
  for (const input of controlsOf(root)) {
    if (!fixed.has(input.dataset.captureId!)) {
      answers.set(input.dataset.captureId!, isCheck(input) ? (input as HTMLInputElement).checked : input.dataset.e164 ?? input.value);
    }
  }
}

export function hydrateControls(root: HTMLElement, answers: Map<string, string | boolean>, fixed: Set<string>, cleared: Set<string>, accepted: Set<string>): boolean {
  let reviewing = false;
  for (const input of controlsOf(root)) {
    const id = input.dataset.captureId!;
    const value = answers.get(id);
    if (isCheck(input)) (input as HTMLInputElement).checked = value === true;
    else if (typeof value === 'string') {
      if ((input as PhoneControl).__p) (input as PhoneControl).__p!(value);
      else input.value = value;
    } else if (cleared.delete(id)) (input as PhoneControl).__r?.();
    if (fixed.has(id)) {
      reviewing = true;
      input.required = false;
      if (input instanceof HTMLSelectElement || isCheck(input)) input.disabled = true;
      else input.readOnly = true;
    }
  }
  for (const button of root.querySelectorAll<HTMLButtonElement>('button[data-action]')) {
    const d = button.dataset;
    if (accepted.has(d.submission!)) {
      if (d.action === 'submit') { d.action = 'next'; button.textContent = pageLabel(17, 'Continue'); }
      if (d.action === 'skip') button.hidden = button.disabled = true;
    }
  }
  return reviewing;
}

export function collectFields(submission: TemplateTree['submissions'][number], nodes: NodeMap, answers: Map<string, string | boolean>): Record<string, string> {
  const fields: Record<string, string> = {};
  for (const id of submission.fields) {
    const node = nodes.get(id)?.node;
    if (typeof node?.name === 'string' && typeof answers.get(id) === 'string') fields[node.name] = answers.get(id) as string;
  }
  return fields;
}
