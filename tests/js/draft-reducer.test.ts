import { describe, expect, it } from 'vitest';
import { draftReducer, INITIAL_DRAFT } from '@/builder/structure/draftReducer';
import { COALESCE_WINDOW, redo, undo } from '@/builder/structure/history';

const baseSnapshot = {
  name: 'Spring sale',
  config: { priority: 10 },
  goal: 'grow_email_list',
};

describe('draftReducer', () => {
  it('loads a snapshot atomically into history and baseline', () => {
    const loaded = draftReducer(INITIAL_DRAFT, { type: 'load', snapshot: baseSnapshot });
    expect(loaded.history?.present).toEqual(baseSnapshot);
    expect(loaded.history?.past).toEqual([]);
    expect(loaded.savedSnapshot).toBe(baseSnapshot);
    expect(loaded.baseline).toBe(JSON.stringify(baseSnapshot));
    expect(loaded.saved).toBe(false);
    expect(loaded.imported).toBe(false);
  });

  it('coalesces typing within the window and splits across controls or after timeout', () => {
    let state = draftReducer(INITIAL_DRAFT, { type: 'load', snapshot: baseSnapshot });
    state = draftReducer(state, { type: 'editName', name: 'Spring sale!', at: 1000 });
    state = draftReducer(state, { type: 'editName', name: 'Spring sale!!', at: 1200 });
    expect(state.history?.past).toHaveLength(1);
    expect(state.history?.present.name).toBe('Spring sale!!');

    // Past the coalesce window starts a second undo entry.
    state = draftReducer(state, { type: 'editName', name: 'Spring sale!!!', at: 1200 + COALESCE_WINDOW });
    expect(state.history?.past).toHaveLength(2);

    // Non-coalesced config edit breaks the chain and marks imported when requested.
    state = draftReducer(state, { type: 'editConfig', changes: { priority: 20 }, at: 3000, imported: true });
    expect(state.history?.past).toHaveLength(3);
    expect(state.imported).toBe(true);
    expect(state.saved).toBe(false);

    // Undo restores the previous snapshot and clears imported in one transition.
    state = draftReducer(state, { type: 'step', move: undo, canChangeGoal: true });
    expect(state.history?.present.config.priority).toBe(10);
    expect(state.imported).toBe(false);

    // Redo steps forward cleanly.
    state = draftReducer(state, { type: 'step', move: redo, canChangeGoal: true });
    expect(state.history?.present.config.priority).toBe(20);
  });

  it('prevents undo across a goal change once canChangeGoal is false', () => {
    let state = draftReducer(INITIAL_DRAFT, { type: 'load', snapshot: baseSnapshot });
    state = draftReducer(state, {
      type: 'applyCapture',
      config: { priority: 10, capture_mode: 'local' },
      goal: 'promote_offer',
    });
    expect(state.history?.present.goal).toBe('promote_offer');

    const blocked = draftReducer(state, { type: 'step', move: undo, canChangeGoal: false });
    expect(blocked).toBe(state);

    const allowed = draftReducer(state, { type: 'step', move: undo, canChangeGoal: true });
    expect(allowed.history?.present.goal).toBe('grow_email_list');
  });

  it('replaces present without pushing a new undo step on save, and resets history on explicit goal save', () => {
    let state = draftReducer(INITIAL_DRAFT, { type: 'load', snapshot: baseSnapshot });
    state = draftReducer(state, { type: 'editConfig', changes: { priority: 99 }, at: 1000 });
    expect(state.history?.past).toHaveLength(1);

    const normalized = { name: 'Spring sale', config: { priority: 99, normalized: true }, goal: 'grow_email_list' };
    const afterSave = draftReducer(state, { type: 'saved', snapshot: normalized, resetHistory: false });
    expect(afterSave.history?.past).toHaveLength(1);
    expect(afterSave.history?.present).toEqual(normalized);
    expect(afterSave.saved).toBe(true);
    expect(afterSave.savedSnapshot).toBe(normalized);

    const cleared = draftReducer(afterSave, { type: 'clearSaved' });
    expect(cleared.saved).toBe(false);

    const goalSaved = { ...normalized, goal: 'promote_offer' };
    const afterGoalSave = draftReducer(afterSave, { type: 'saved', snapshot: goalSaved, resetHistory: true });
    expect(afterGoalSave.history?.past).toEqual([]);
    expect(afterGoalSave.history?.present).toEqual(goalSaved);
  });
});
