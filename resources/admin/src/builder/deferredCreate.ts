import { providePageLabels } from '@renderer/page-labels';
import { adminSettings } from '../settings';

/**
 * The goal-first creation flow, split from the full editor chunk so clicking
 * "Create campaign" does not download drag-and-drop, style tokens, rules, or
 * destinations before a Goal is even chosen.
 */
providePageLabels(adminSettings()?.pageLabels);

export { GoalScreen } from '../goals/GoalScreen';
