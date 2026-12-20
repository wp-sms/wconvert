import type {
  ButtonNode,
  ConsentNode,
  FieldNode,
  FollowupNode,
  HeadingNode,
  LayoutNode,
  SplitNode,
  TemplateNode,
  Tokens,
} from '@renderer/types';

type ChildListKey = 'children' | 'start' | 'end';
type ChildrenLayoutNode = Exclude<LayoutNode, SplitNode>;

function propOf(value: object, key: string): unknown {
  return Object.getOwnPropertyDescriptor(value, key)?.value;
}

export function isSplitNode(node: TemplateNode): node is SplitNode {
  return node.type === 'split';
}

export function isChildrenLayout(node: TemplateNode): node is ChildrenLayoutNode {
  return node.type === 'stack' || node.type === 'row' || node.type === 'grid' || node.type === 'panel' || node.type === 'media';
}

export function isLayoutNode(node: TemplateNode): node is LayoutNode {
  return isSplitNode(node) || isChildrenLayout(node);
}

/** Read a string property off any `TemplateNode` without unsafe casts. */
export function nodeString(node: TemplateNode | undefined, key = 'text'): string {
  if (!node) return '';
  const value = propOf(node, key);
  return value === undefined || value === null ? '' : String(value);
}

/** Read a token bag (`tokens` or `narrow`) off any `TemplateNode`. */
export function nodeTokens(node: TemplateNode, key: 'tokens' | 'narrow'): Tokens | undefined {
  const value = propOf(node, key);
  return value && typeof value === 'object' ? (value as Tokens) : undefined;
}

/** Whether a layout node draws its own surface artwork (`decorations` or `bg-image`). */
export function hasVisualSurface(node: TemplateNode): boolean {
  if (!isLayoutNode(node)) return false;
  if (propOf(node, 'decorations')) return true;
  const bgImage = nodeTokens(node, 'tokens')?.['bg-image'];
  return typeof bgImage === 'string' && !['', 'none'].includes(bgImage.trim());
}

/** Key/list pairs for every child list a layout node declares (in manifest order). */
export function childEntriesOf(node: TemplateNode): readonly (readonly [ChildListKey, readonly TemplateNode[]])[] {
  if (isSplitNode(node)) {
    const entries: [ChildListKey, readonly TemplateNode[]][] = [];
    if (Array.isArray(node.start)) entries.push(['start', node.start]);
    if (Array.isArray(node.end)) entries.push(['end', node.end]);
    return entries;
  }
  if (isChildrenLayout(node) && Array.isArray(node.children)) {
    return [['children', node.children]];
  }
  return [];
}

/** All child lists for a layout node, matching `childKeysOf(node.type)` order (empty array when absent). */
export function childListsOf(node: TemplateNode): readonly (readonly TemplateNode[])[] {
  if (isSplitNode(node)) {
    return [Array.isArray(node.start) ? node.start : [], Array.isArray(node.end) ? node.end : []];
  }
  if (isChildrenLayout(node)) {
    return [Array.isArray(node.children) ? node.children : []];
  }
  return [];
}

/** Rebuild a layout node's child lists by transforming each child into zero or more replacement nodes. */
export function mapChildLists(
  node: TemplateNode,
  each: (child: TemplateNode, parent: TemplateNode) => TemplateNode[],
): TemplateNode {
  if (isSplitNode(node)) {
    return {
      ...node,
      ...(Array.isArray(node.start) ? { start: node.start.flatMap((child) => each(child, node)) } : {}),
      ...(Array.isArray(node.end) ? { end: node.end.flatMap((child) => each(child, node)) } : {}),
    };
  }
  if (isChildrenLayout(node) && Array.isArray(node.children)) {
    return {
      ...node,
      children: node.children.flatMap((child) => each(child, node)),
    };
  }
  return node;
}

/** Transform each whole child list of a layout node (e.g. pruning boundary dividers). */
export function transformChildLists(
  node: TemplateNode,
  transform: (list: readonly TemplateNode[]) => TemplateNode[],
): TemplateNode {
  if (isSplitNode(node)) {
    return {
      ...node,
      ...(Array.isArray(node.start) ? { start: transform(node.start) } : {}),
      ...(Array.isArray(node.end) ? { end: transform(node.end) } : {}),
    };
  }
  if (isChildrenLayout(node) && Array.isArray(node.children)) {
    return {
      ...node,
      children: transform(node.children),
    };
  }
  return node;
}

/** Append `added` to the first child list matching `predicate`, or return `null` when none matches. */
export function appendToMatchingList(
  node: TemplateNode,
  predicate: (list: readonly TemplateNode[]) => boolean,
  added: readonly TemplateNode[],
): TemplateNode | null {
  if (isSplitNode(node)) {
    if (Array.isArray(node.start) && predicate(node.start)) {
      return { ...node, start: [...node.start, ...added] };
    }
    if (Array.isArray(node.end) && predicate(node.end)) {
      return { ...node, end: [...node.end, ...added] };
    }
    return null;
  }
  if (isChildrenLayout(node) && Array.isArray(node.children) && predicate(node.children)) {
    return { ...node, children: [...node.children, ...added] };
  }
  return null;
}

/** Shallow copy of `node` without `id`. */
export function stripNodeId<T extends TemplateNode>(node: T): TemplateNode {
  if (!('id' in node)) return node;
  const copy: Record<string, unknown> = { ...node };
  delete copy.id;
  return copy as TemplateNode;
}

/** Typed helpers for constructing/transforming specific leaf nodes without double casts. */
export const asButton = (node: TemplateNode): ButtonNode | null =>
  node.type === 'button' ? (node as ButtonNode) : null;
export const asField = (node: TemplateNode): FieldNode | null =>
  node.type === 'field' ? (node as FieldNode) : null;
export const asHeading = (node: TemplateNode): HeadingNode | null =>
  node.type === 'heading' ? (node as HeadingNode) : null;
export const makeFollowup = (node: FollowupNode): FollowupNode => node;
export const makeConsent = (node: ConsentNode): ConsentNode => node;
export const makeField = (node: FieldNode): FieldNode => node;
export const makeButton = (node: ButtonNode): ButtonNode => node;
