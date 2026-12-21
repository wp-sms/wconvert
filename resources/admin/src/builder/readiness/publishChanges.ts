import { __, sprintf } from '@wordpress/i18n';
import type { Template } from '@renderer/types';
import { nodeAt, nodesOf } from '../structure/tree';
import type { CampaignIssue } from './campaignIssues';

/**
 * A dismissible pre-publish reminder for untouched template sample copy
 * (coupon codes and sample brand names), checked strictly against the
 * unmodified library template so custom copy never triggers false positives.
 */
export interface PlaceholderReminder extends CampaignIssue {
  readonly dismissible: true;
}

function collectSampleStrings(sampleTemplate: Template): { codes: Set<string>; wordmarks: Set<string> } {
  const codes = new Set<string>();
  const wordmarks = new Set<string>();
  for (const block of nodesOf(sampleTemplate.tree)) {
    const node = nodeAt(sampleTemplate.tree, block.path) as { type?: string; role?: string; text?: unknown } | null;
    if (!node || typeof node.text !== 'string') continue;
    const text = node.text.trim();
    if (!text) continue;
    if (node.type === 'code' || node.role === 'code_value') codes.add(text);
    else if (node.role === 'wordmark') wordmarks.add(text);
  }
  return { codes, wordmarks };
}

/** Non-blocking, dismissible reminders for empty coupon codes or untouched sample codes/brand names. */
export function placeholderReminders(
  template: Template | undefined,
  sampleTemplate: Template | undefined,
): PlaceholderReminder[] {
  if (!template) return [];
  const sample = sampleTemplate ? collectSampleStrings(sampleTemplate) : { codes: new Set<string>(), wordmarks: new Set<string>() };

  const seen = new Set<string>();
  const reminders: PlaceholderReminder[] = [];

  for (const block of nodesOf(template.tree)) {
    if (block.hidden) continue;
    const node = nodeAt(template.tree, block.path) as { type?: string; role?: string; text?: unknown } | null;
    if (!node) continue;
    const text = typeof node.text === 'string' ? node.text.trim() : '';

    if (node.type === 'code' || node.role === 'code_value') {
      if (text === '') {
        const key = `placeholder:code-empty:${block.path.join('.')}`;
        if (!seen.has(key)) {
          seen.add(key);
          reminders.push({
            key,
            said: __('No coupon code entered yet — add your store’s code before publishing.', 'wconvert'),
            blocks: false,
            tab: null,
            go: { to: 'element', path: block.path },
            dismissible: true,
          });
        }
        continue;
      }
      if (sample.codes.has(text)) {
        const key = `placeholder:code:${text}`;
        if (!seen.has(key)) {
          seen.add(key);
          reminders.push({
            key,
            said: sprintf(
              /* translators: %s: a sample coupon code from the template, e.g. “FIRST15”. */
              __('Still using the sample coupon code “%s” — make sure it exists in your store.', 'wconvert'),
              text,
            ),
            blocks: false,
            tab: null,
            go: { to: 'element', path: block.path },
            dismissible: true,
          });
        }
      }
    } else if (node.role === 'wordmark' && text !== '' && sample.wordmarks.has(text)) {
      const key = `placeholder:wordmark:${text}`;
      if (!seen.has(key)) {
        seen.add(key);
        reminders.push({
          key,
          said: sprintf(
            /* translators: %s: a sample brand name from the template, e.g. “Good Thing”. */
            __('Still using the sample brand name “%s” — replace it with yours.', 'wconvert'),
            text,
          ),
          blocks: false,
          tab: null,
          go: { to: 'element', path: block.path },
          dismissible: true,
        });
      }
    }
  }

  return reminders;
}

/** Stable JSON serialization so key order differences never create false diffs. */
function stableJson(value: unknown): string {
  if (value === null || typeof value !== 'object') return JSON.stringify(value);
  if (Array.isArray(value)) return `[${value.map(stableJson).join(',')}]`;
  const entries = Object.entries(value as Record<string, unknown>)
    .filter(([, v]) => v !== undefined)
    .sort(([a], [b]) => a.localeCompare(b));
  return `{${entries.map(([k, v]) => `${JSON.stringify(k)}:${stableJson(v)}`).join(',')}}`;
}

function differs(a: unknown, b: unknown): boolean {
  return stableJson(a ?? null) !== stableJson(b ?? null);
}

function collectNodeSlice(template: unknown, predicate: (node: Record<string, unknown>) => boolean): unknown[] {
  const result: unknown[] = [];
  const tree = (template as { tree?: { steps?: Array<{ content?: unknown }> } } | null)?.tree;
  const steps = Array.isArray(tree?.steps) ? tree.steps : [];
  const walk = (node: unknown): void => {
    if (!node || typeof node !== 'object') return;
    const rec = node as Record<string, unknown>;
    if (predicate(rec)) result.push(rec);
    for (const branch of ['children', 'start', 'end'] as const) {
      const items = rec[branch];
      if (Array.isArray(items)) {
        for (const child of items) walk(child);
      }
    }
  };
  for (const step of steps) walk(step?.content);
  return result;
}

function summarizeContentChanges(draftTemplate: unknown, liveTemplate: unknown): string[] {
  const draftTree = (draftTemplate as { tree?: { steps?: unknown[]; graph?: unknown } } | null)?.tree;
  const liveTree = (liveTemplate as { tree?: { steps?: unknown[]; graph?: unknown } } | null)?.tree;
  if (!differs(draftTree, liveTree)) return [];

  const parts: string[] = [];
  const draftSteps = Array.isArray(draftTree?.steps) ? draftTree.steps : [];
  const liveSteps = Array.isArray(liveTree?.steps) ? liveTree.steps : [];

  if (draftSteps.length !== liveSteps.length || differs(draftTree?.graph, liveTree?.graph)) {
    parts.push(__('Screens & flow', 'wconvert'));
  }

  const draftHeadings = collectNodeSlice(draftTemplate, (n) => n.type === 'heading').map((n) => (n as { text?: unknown }).text);
  const liveHeadings = collectNodeSlice(liveTemplate, (n) => n.type === 'heading').map((n) => (n as { text?: unknown }).text);
  if (differs(draftHeadings, liveHeadings)) {
    parts.push(__('Headline text', 'wconvert'));
  }

  const draftFields = collectNodeSlice(draftTemplate, (n) => n.type === 'field' || n.type === 'consent' || n.type === 'question');
  const liveFields = collectNodeSlice(liveTemplate, (n) => n.type === 'field' || n.type === 'consent' || n.type === 'question');
  if (differs(draftFields, liveFields)) {
    parts.push(__('Form fields', 'wconvert'));
  }

  if (parts.length === 0) return [__('Content & copy', 'wconvert')];
  if (parts.length > 2) return [__('Content & copy', 'wconvert')];
  return parts;
}

/**
 * Produce a compact, human-readable list of sections changed between a saved/in-progress
 * draft and the currently published live configuration.
 */
export function summarizeDraftChanges(
  draftConfig: Record<string, unknown> | null | undefined,
  publishedConfig: Record<string, unknown> | null | undefined,
): string[] {
  if (!draftConfig || !publishedConfig) return [];

  const changes: string[] = [];
  const draftTemplate = draftConfig.template as { tokens?: unknown; tree?: unknown } | undefined;
  const liveTemplate = publishedConfig.template as { tokens?: unknown; tree?: unknown } | undefined;

  const templateSwitched =
    differs(draftConfig.template_id, publishedConfig.template_id) ||
    differs(draftConfig.display_type ?? 'popup', publishedConfig.display_type ?? 'popup');

  if (templateSwitched) {
    changes.push(__('Template or format', 'wconvert'));
  } else {
    changes.push(...summarizeContentChanges(draftTemplate, liveTemplate));
  }

  if (differs(draftTemplate?.tokens, liveTemplate?.tokens)) {
    changes.push(__('Look & colors', 'wconvert'));
  }

  if (differs(draftConfig.placement, publishedConfig.placement) || differs(draftConfig.teaser, publishedConfig.teaser)) {
    changes.push(__('Placement', 'wconvert'));
  }

  const draftRules = (draftConfig.display_rules ?? null) as { audience?: unknown; opening?: unknown } | null;
  const liveRules = (publishedConfig.display_rules ?? null) as { audience?: unknown; opening?: unknown } | null;
  if (differs(draftRules?.audience, liveRules?.audience)) {
    changes.push(__('Display rules (Audience)', 'wconvert'));
  }
  if (differs(draftRules?.opening, liveRules?.opening)) {
    changes.push(__('Display rules (Trigger)', 'wconvert'));
  }
  if (
    differs(draftConfig.targeting, publishedConfig.targeting) ||
    differs(draftConfig.inline_placement, publishedConfig.inline_placement) ||
    differs(draftConfig.content_lock, publishedConfig.content_lock)
  ) {
    changes.push(__('Display rules (Where)', 'wconvert'));
  }
  if (
    differs(draftConfig.frequency, publishedConfig.frequency) ||
    differs(draftConfig.priority ?? 0, publishedConfig.priority ?? 0)
  ) {
    changes.push(__('Display rules (How often)', 'wconvert'));
  }
  if (
    differs(draftConfig.starts_at ?? null, publishedConfig.starts_at ?? null) ||
    differs(draftConfig.ends_at ?? null, publishedConfig.ends_at ?? null)
  ) {
    changes.push(__('Display rules (Schedule)', 'wconvert'));
  }

  if (
    differs(draftConfig.capture_mode ?? null, publishedConfig.capture_mode ?? null) ||
    differs(draftConfig.destinations ?? [], publishedConfig.destinations ?? []) ||
    differs(draftConfig.submission_settings ?? null, publishedConfig.submission_settings ?? null) ||
    differs(draftConfig.integration_mappings ?? null, publishedConfig.integration_mappings ?? null)
  ) {
    changes.push(__('Destinations', 'wconvert'));
  }

  if (changes.length === 0 && differs(draftConfig, publishedConfig)) {
    changes.push(__('Campaign settings', 'wconvert'));
  }

  return changes;
}
