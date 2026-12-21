import { groupProblems } from './validation';
import type { DisplayPlan, RuleGroup } from '@loader/display-rules';
import type { Rule, RuleType, RuleVocabulary } from '../api';
import { phraseOf } from './sentence';
import { __ } from '@wordpress/i18n';

import { newAuthoringId as newRuleId } from '../../authoringId';
export { newRuleId };
/** Every rule type on every axis — what reads a stored rule by its declared params. */
export const everyType = (vocabulary: RuleVocabulary): RuleType[] => [...vocabulary.targeting, ...vocabulary.triggers, ...vocabulary.conditions];
export const emptyGroup = (): RuleGroup => ({ id: newRuleId(), match: 'all', rules: [] });
export const freshRule = (rule: Rule): Rule => ({ ...rule, id: newRuleId() });
export const incompletePlan = (): DisplayPlan => ({ audience: { mode: 'everyone' }, opening: { mode: 'automatic', match: 'all', rules: [] } });
const isRecord = (value: unknown): value is Record<string, unknown> =>
  Boolean(value) && typeof value === 'object' && !Array.isArray(value);

const isRuleRow = (value: unknown): boolean =>
  isRecord(value) && typeof value.type === 'string' && value.type !== '';

const isRuleGroup = (value: unknown): value is RuleGroup =>
  isRecord(value)
  && (value.match === 'all' || value.match === 'any')
  && Array.isArray(value.rules)
  && value.rules.every(isRuleRow);

const isAudience = (value: unknown): value is DisplayPlan['audience'] => {
  if (!isRecord(value)) return false;
  if (value.mode === 'everyone') return true;
  return value.mode === 'groups' && Array.isArray(value.groups) && value.groups.every(isRuleGroup);
};

const isOpening = (value: unknown): value is DisplayPlan['opening'] => {
  if (!isRecord(value)) return false;
  if (value.mode === 'immediate') return true;
  if (value.mode === 'click') return Array.isArray(value.rules) && value.rules.every(isRuleRow);
  return value.mode === 'automatic'
    && (value.match === 'all' || value.match === 'any')
    && Array.isArray(value.rules)
    && value.rules.every(isRuleRow);
};

/**
 * Reads a persisted `display_rules` object only when its groups and rule arrays
 * match the `DisplayPlan` contract. Malformed JSON returns `undefined` so
 * `DisplayRules` offers its repair banner and `CampaignDetails` never throws.
 */
export const planFrom = (value: unknown): DisplayPlan | undefined =>
  isRecord(value) && isAudience(value.audience) && isOpening(value.opening)
    ? value as unknown as DisplayPlan
    : undefined;

export function groupSummary(group: RuleGroup, types: readonly RuleType[]) {
  const rules = Array.isArray(group?.rules) ? group.rules : [];
  const safeGroup: RuleGroup = { ...group, rules };
  const parts = rules.map(rule => phraseOf(rule as Rule, types));
  return { text: parts.length ? parts.map(part => part.text).join(group.match === 'all' ? __(' and ', 'wconvert') : __(' or ', 'wconvert')) : __('Add a rule', 'wconvert'),
    attention: !parts.length || parts.some(part => part.attention) || groupProblems(safeGroup, types).length > 0 };
}
