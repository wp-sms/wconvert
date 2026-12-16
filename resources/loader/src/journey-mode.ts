import type { JourneyGraph, TemplateTree } from '@renderer/types';
import { journeyNodes } from './journey-nodes';

export function graphReaches(graph: JourneyGraph, from: string, to: string): boolean {
  const seen = new Set<string>();
  const pending = [from];
  while (pending.length) {
    const current = pending.pop()!;
    if (seen.has(current)) continue;
    seen.add(current);
    for (const edge of graph.edges) if (edge.from === current) {
      if (edge.to === to) return true;
      pending.push(edge.to);
    }
  }
  return false;
}

export function isResultFirst(tree: TemplateTree | null | undefined): boolean {
  if (!tree) return false;
  const result = tree.steps.findIndex(step => step.kind === 'result');
  if (result < 0) return false;
  const submit = tree.steps.findIndex(step => journeyNodes(step.content).some(node => node.type === 'button' && 'action' in node && node.action === 'submit'));
  return submit < 0 || (tree.graph ? graphReaches(tree.graph, tree.steps[result].id, tree.steps[submit].id) : result < submit);
}
