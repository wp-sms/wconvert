import type { Template } from '@renderer/types';
import type { BuilderConfig as Config } from '../builderHelpers';
import { fieldMappingsKept, type FieldMappings } from '../destinations';
import type { DraftSnapshot } from './draftEditLabel';
import { historyOf, remember, type History } from './history';
import { referencedJourney } from './journey';

export interface DraftState {
  /** Null until the Optin loads; holds the present draft alongside its undo/redo stacks. */
  readonly history: History<DraftSnapshot> | null;
  /** Last loaded or server-saved snapshot for fast identity dirty checks before JSON.stringify. */
  readonly savedSnapshot: DraftSnapshot | null;
  /** JSON serialisation of `savedSnapshot` for equality across undo/redo back to baseline. */
  readonly baseline: string;
  /** True immediately after a manual save; cleared by any edit, undo/redo, or publish. */
  readonly saved: boolean;
  /** True immediately after a template import; cleared by save or undo/redo. */
  readonly imported: boolean;
}

export const INITIAL_DRAFT: DraftState = {
  history: null,
  savedSnapshot: null,
  baseline: '',
  saved: false,
  imported: false,
};

export type DraftAction =
  | { readonly type: 'load'; readonly snapshot: DraftSnapshot }
  | { readonly type: 'editConfig'; readonly changes: Config; readonly coalesce?: string; readonly at: number; readonly imported?: boolean }
  | { readonly type: 'editName'; readonly name: string; readonly at: number }
  | { readonly type: 'applyCapture'; readonly config: Config; readonly goal: string }
  | { readonly type: 'saved'; readonly snapshot: DraftSnapshot; readonly resetHistory: boolean }
  | { readonly type: 'step'; readonly move: (held: History<DraftSnapshot>) => History<DraftSnapshot>; readonly canChangeGoal: boolean }
  | { readonly type: 'clearSaved' };

function applyConfigChanges(current: Config, changes: Config): Config {
  // Gallery metadata is display-only; edits store the renderer's document.
  const changedTemplate = changes.template as Template | undefined;
  const normalized = changedTemplate
    ? { ...changes, template: { tree: referencedJourney(changedTemplate.tree), tokens: changedTemplate.tokens } }
    : changes;

  const next: Config = { ...current, ...normalized };
  if (changedTemplate && next.submission_settings && typeof next.submission_settings === 'object') {
    const kept = new Set(changedTemplate.tree.submissions.map((sub) => sub.id));
    next.submission_settings = Object.fromEntries(
      Object.entries(next.submission_settings as Record<string, unknown>).filter(([id]) => kept.has(id)),
    );
  }
  if (changedTemplate && next.integration_mappings && typeof next.integration_mappings === 'object') {
    // One rule for what a new design keeps, shared with the swap note that warns about it.
    next.integration_mappings = fieldMappingsKept(next.integration_mappings as FieldMappings, changedTemplate.tree);
  }
  return next;
}

/**
 * Atomic reducer unifying the OptinBuilder's working draft (`name`, `config`,
 * `goal`) with its undo/redo history, saved baseline, and imported flag.
 *
 * Eliminates the post-render `useEffect` that previously synced `past` after
 * every keystroke and triggered a second full builder render per edit.
 */
export function draftReducer(state: DraftState, action: DraftAction): DraftState {
  switch (action.type) {
    case 'load':
      return {
        history: historyOf(action.snapshot),
        savedSnapshot: action.snapshot,
        baseline: JSON.stringify(action.snapshot),
        saved: false,
        imported: false,
      };

    case 'editConfig': {
      if (state.history === null) return state;
      const present = state.history.present;
      const nextConfig = applyConfigChanges(present.config, action.changes);
      const into = action.coalesce ? { key: action.coalesce, at: action.at } : null;
      const history = remember(state.history, { ...present, config: nextConfig }, into);
      return {
        ...state,
        history,
        saved: false,
        imported: action.imported ? true : state.imported,
      };
    }

    case 'editName': {
      if (state.history === null) return state;
      const present = state.history.present;
      if (action.name === present.name) {
        return state.saved ? { ...state, saved: false } : state;
      }
      const history = remember(
        state.history,
        { ...present, name: action.name },
        { key: 'name', at: action.at },
      );
      return { ...state, history, saved: false };
    }

    case 'applyCapture': {
      if (state.history === null) return state;
      const present = state.history.present;
      if (action.config === present.config && action.goal === present.goal) {
        return state.saved ? { ...state, saved: false } : state;
      }
      const history = remember(
        state.history,
        { ...present, config: action.config, goal: action.goal },
        null,
      );
      return { ...state, history, saved: false };
    }

    case 'saved': {
      // Normalization accepts this edit rather than pushing a new undo step.
      // Changing an unpublished Goal saves immediately, starting a fresh local
      // history so Undo never implies an unperformed server write.
      const history = state.history === null || action.resetHistory
        ? historyOf(action.snapshot)
        : { ...state.history, present: action.snapshot, merged: null };
      return {
        history,
        savedSnapshot: action.snapshot,
        baseline: JSON.stringify(action.snapshot),
        saved: true,
        imported: false,
      };
    }

    case 'step': {
      if (state.history === null) return state;
      const next = action.move(state.history);
      // Once the Goal is fixed, Undo stops at a step that changed it: the
      // design and its Goal travel together, and the Goal cannot go back.
      if (next === state.history || (!action.canChangeGoal && next.present.goal !== state.history.present.goal)) {
        return state;
      }
      return {
        ...state,
        history: next,
        saved: false,
        imported: false,
      };
    }

    case 'clearSaved':
      return state.saved ? { ...state, saved: false } : state;
  }
}
