import { useId, useState, type ReactNode } from 'react';
import { __, sprintf } from '@wordpress/i18n';
import { Check as CheckIcon, CheckCircle2, CircleAlert, Dot, X } from 'lucide-react';
import { Button } from '../../components/ui/button';
import { AdminDialogBody, AdminDialogFooter } from '../../shell/AdminDialog';
import { labelOf } from '../../lib/format';
import { audienceRules, type Answer } from '../../../../loader/src/display-rules';
import { phraseOf } from './sentence';
import type { Rule, RuleVocabulary } from '../api';
import { questions, type DisplayRulesValue } from './summaries';
import type { SectionId } from './picks';
import type { ConvertingAct } from '../structure/catalogue';
import type { Template, ProductsNode } from '@renderer/types';
import { nodesOf, nodeAt } from '../structure/tree';
import { adminSettings, commerceSupported } from '../../settings';
import { isFreeInstall, tierProductName } from '../../goals/availability';
import { wallKey, wallNow } from '../../lib/wallTime';
import { everyType } from './plan';
import { SampleBasket, emptyBasket, useBasketPreview } from './SampleBasket';
import { checkVisit, DATED, HISTORIES, historyLabel, isScheduled, pageChoices, type BasketCheck, type Check, type History, type Visitor } from './visit';
import { NativeSelect } from '../../components/ui/native-select';
import { Field } from '../../shell/Field';
import { Input } from '../../components/ui/input';

/** Rule types the visitor form asks about in its own words; any other audience rule is a plain yes or no. */
const NATURAL = ['device', 'logged_in', 'role', 'referrer', 'query_param', 'time_of_day', 'ad_blocking'];
const SOURCES = ['search', 'social', 'direct'];

/**
 * Preview's **Who sees it** tab: describe one visitor, read whether this
 * campaign shows to them and when (ADR 0129, amended by ADR 0138 — a tab of
 * Preview now, not a dialog of its own). Hypothetical facts only — this module
 * has no storage, listeners, beacons or capture imports, and nothing opens on
 * the site.
 */
export default function SampleVisit({ value, vocabulary, onClose, onOpenSection, template, cartRequired = false, act = 'submit', dirty = false }: {
  value: DisplayRulesValue; vocabulary: RuleVocabulary; onClose: () => void; onOpenSection?: (section: SectionId) => void;
  /** Null for a message: nothing converts, so "Signed up before" is not a history it can have. */
  template?: Template; cartRequired?: boolean; act?: ConvertingAct | null;
  /** Whether the draft currently holds unsaved changes, for footer truthfulness. */
  dirty?: boolean;
}) {
  const plan = value.display_rules;
  const audience = plan ? audienceRules(plan) : [];
  const has = (type: string) => audience.some(rule => rule.type === type);
  const pages = pageChoices(value, vocabulary);
  const roleParam = vocabulary.targeting.find(type => type.type === 'role')?.params.value;
  const roleValues = [...new Set([...(roleParam?.options.map(option => option.value) ?? []),
    ...audience.filter(rule => rule.type === 'role').flatMap(rule => Array.isArray(rule.value) ? rule.value.map(String) : []), ...(value.targeting.roles ?? [])])];
  const domains = [...new Set(audience.filter(rule => rule.type === 'referrer').flatMap(rule => Array.isArray(rule.in) ? rule.in.map(String) : []))]
    .filter(source => !SOURCES.includes(source));
  const scheduled = isScheduled(value.schedule);
  const timezone = adminSettings()?.timezone;

  const fresh = (): Visitor => ({
    page: (pages.find(choice => choice.admitted) ?? pages[0]).value, device: 'desktop', signedIn: false, role: roleValues[0],
    source: 'search', query: '', clock: wallNow(timezone).slice(11), adBlocking: 'no', history: 'new', daysAgo: value.frequency.cooldownDays ?? 7,
  });
  const [visitor, setVisitor] = useState(fresh);
  const [basket, setBasket] = useState(emptyBasket);
  const set = (patch: Partial<Visitor>) => setVisitor(previous => ({ ...previous, ...patch }));
  const reset = () => { setVisitor(fresh()); setBasket(emptyBasket()); };

  const productPath = template ? nodesOf(template.tree).find(node => node.type === 'products' && !(nodeAt(template.tree, node.path) as { hidden?: boolean })?.hidden)?.path : undefined;
  const products = productPath && template ? nodeAt(template.tree, productPath) as ProductsNode : undefined;
  const cartRules = audience.filter(rule => rule.type.startsWith('cart_'));
  let requiredCartId = 'sample-required-cart';
  while (cartRules.some(rule => rule.id === requiredCartId)) requiredCartId += '-';
  if (cartRequired) cartRules.push({ id: requiredCartId, type: 'cart_has_items' });
  const usesBasket = cartRules.length > 0 || !!products;
  const basketEnabled = usesBasket && commerceSupported();
  const preview = useBasketPreview(basketEnabled, basket, cartRules, products);
  // Not bought and missing a plugin are opposites, so the vocabulary says which this is (GUIDELINES §14).
  const cartType = everyType(vocabulary).find(type => type.type.startsWith('cart_'));
  const basketCheck: BasketCheck = !usesBasket ? { status: 'unused' }
    : !basketEnabled ? { status: 'fail', reason: cartType?.availability === 'unavailable'
      ? sprintf(
        /* translators: %s: a plugin's name, e.g. “WooCommerce”. */
        __('Basket testing needs %s on this site.', 'wconvert'), cartType.requires_label ?? __('another plugin', 'wconvert'))
      : isFreeInstall() ? __('Basket testing isn’t available on this site.', 'wconvert') : sprintf(
        /* translators: %s: the product that includes basket testing, e.g. “WConvert Pro”. */
        __('Basket testing is included with %s.', 'wconvert'), tierProductName(cartType?.tier ?? 'pro')) }
      : preview.error ? { status: 'fail', reason: __('The sample basket could not be checked.', 'wconvert') }
        : !preview.result ? { status: 'checking' }
          : !preview.result.eligible || (cartRequired && preview.result.rules[requiredCartId] !== true)
            ? { status: 'fail', reason: __('This basket fails the campaign’s requirements or has no eligible recommendations.', 'wconvert') }
            : { status: 'pass', answers: Object.fromEntries(cartRules.map(rule => [String(rule.id),
              preview.result!.state === 'blocked' ? 'blocked' : preview.result!.rules[String(rule.id)] ?? false] as [string, Answer])) };
  const result = checkVisit(value, vocabulary, visitor, basketCheck, act);

  const all = everyType(vocabulary);
  const others = audience.filter(rule => !NATURAL.includes(rule.type) && !rule.type.startsWith('cart_'));
  const asksAccount = has('logged_in') || has('role') || value.targeting.logged_in !== undefined || value.targeting.roles !== undefined;
  const asksRole = has('role') || value.targeting.roles !== undefined;
  const roleLabels = Object.fromEntries((roleParam?.options ?? []).map(option => [option.value, option.label]));
  const roleLabel = (role: string) => labelOf(role, roleLabels, __('Another role', 'wconvert'));
  const asked = questions();
  const checking = result.checking === true;
  const Headline = checking ? Dot : result.opens ? CheckCircle2 : CircleAlert;

  const failing = result.checks.find(row => row.status === 'fail');
  const field = (key: string, label: string, control: (id: string) => ReactNode) => <VisitField key={key} label={label}>{control}</VisitField>;
  const where = [
    pages.length > 1 && field('page', __('Page they’re on', 'wconvert'), id =>
      <NativeSelect id={id} value={visitor.page} onChange={event => set({ page: event.target.value })}>
        {pages.map(choice => <option key={choice.value} value={choice.value}>{choice.label}</option>)}
      </NativeSelect>),
    has('query_param') && field('query', __('Page address', 'wconvert'), id =>
      <Input id={id} type="text" placeholder="?utm_source=newsletter" value={visitor.query} onChange={event => set({ query: event.target.value })} />),
  ];
  const who = [
    field('device', __('Device', 'wconvert'), id =>
      <NativeSelect id={id} value={visitor.device} onChange={event => set({ device: event.target.value as Visitor['device'] })}>
        <option value="mobile">{__('Phone', 'wconvert')}</option>
        <option value="tablet">{__('Tablet', 'wconvert')}</option>
        <option value="desktop">{__('Computer', 'wconvert')}</option>
      </NativeSelect>),
    asksAccount && field('signed-in', __('Signed in', 'wconvert'), id =>
      <NativeSelect id={id} value={visitor.signedIn ? 'yes' : 'no'} onChange={event => set({ signedIn: event.target.value === 'yes' })}>
        <option value="no">{__('No', 'wconvert')}</option>
        <option value="yes">{__('Yes', 'wconvert')}</option>
      </NativeSelect>),
    asksRole && visitor.signedIn && roleValues.length > 0 && field('role', __('Role', 'wconvert'), id =>
      <NativeSelect id={id} value={visitor.role} onChange={event => set({ role: event.target.value })}>
        {roleValues.map(role => <option key={role} value={role}>{roleLabel(role)}</option>)}
      </NativeSelect>),
    has('referrer') && field('source', __('Came from', 'wconvert'), id =>
      <NativeSelect id={id} value={visitor.source} onChange={event => set({ source: event.target.value })}>
        <option value="search">{__('A search engine', 'wconvert')}</option>
        <option value="social">{__('Social media', 'wconvert')}</option>
        <option value="direct">{__('Typed the address (direct)', 'wconvert')}</option>
        {domains.map(domain => <option key={domain} value={domain}>{domain}</option>)}
        <option value="elsewhere">{__('Another site', 'wconvert')}</option>
      </NativeSelect>),
    has('ad_blocking') && field('ad-blocking', __('Ad blocker', 'wconvert'), id =>
      <NativeSelect id={id} value={visitor.adBlocking} onChange={event => set({ adBlocking: event.target.value as Visitor['adBlocking'] })}>
        <option value="no">{__('No', 'wconvert')}</option>
        <option value="yes">{__('Yes', 'wconvert')}</option>
        <option value="unknown">{__('Can’t tell', 'wconvert')}</option>
      </NativeSelect>),
    ...others.map(rule => field(String(rule.id), sprintf(
      /* translators: %s: a rule, e.g. “their cart is not empty”. */
      __('Does this visitor match: %s?', 'wconvert'), phraseOf(rule as Rule, all).text), id =>
      <NativeSelect id={id} value={visitor.answers?.[String(rule.id)] ? 'yes' : 'no'}
        onChange={event => set({ answers: { ...visitor.answers, [String(rule.id)]: event.target.value === 'yes' } })}>
        <option value="no">{__('No', 'wconvert')}</option>
        <option value="yes">{__('Yes', 'wconvert')}</option>
      </NativeSelect>)),
  ];
  const when = [
    has('time_of_day') && field('clock', __('Time on your site’s clock', 'wconvert'), id =>
      <Input id={id} type="time" value={visitor.clock} onChange={event => set({ clock: event.target.value })} />),
    scheduled && field('date', __('Visit date', 'wconvert'), id =>
      <NativeSelect id={id} value={visitor.date === undefined ? 'today' : 'pick'}
        onChange={event => set({ date: event.target.value === 'today' ? undefined : wallKey(value.schedule.starts_at) ?? wallNow(timezone) })}>
        <option value="today">{__('Today', 'wconvert')}</option>
        <option value="pick">{__('Pick a date and time', 'wconvert')}</option>
      </NativeSelect>),
    scheduled && visitor.date !== undefined && field('date-time', __('Date and time', 'wconvert'), id =>
      <Input id={id} type="datetime-local" value={visitor.date?.replace(' ', 'T')}
        onChange={event => { const date = wallKey(event.target.value); if (date) set({ date }); }} />),
  ];
  const howOften = [
    field('history', __('Before this visit', 'wconvert'), id =>
      <NativeSelect id={id} value={visitor.history} onChange={event => set({ history: event.target.value as History })}>
        {HISTORIES.filter(history => act !== null || history !== 'converted').map(history =>
          <option key={history} value={history}>{history === 'days-ago' ? __('Saw it on an earlier day', 'wconvert') : historyLabel(history, undefined, act)}</option>)}
      </NativeSelect>),
    DATED.includes(visitor.history) && field('days-ago', __('How many days ago', 'wconvert'), id =>
      <Input id={id} type="number" min={1} max={3650} value={visitor.daysAgo} onChange={event => set({ daysAgo: Math.max(1, Math.floor(Number(event.target.value)) || 1) })} />),
  ];

  return <>
    <AdminDialogBody className="wconvert-sample-body">
      <section className="wconvert-sample-visitor" aria-labelledby="wconvert-sample-visitor">
        <h3 id="wconvert-sample-visitor" className="sr-only">{__('The visitor', 'wconvert')}</h3>
        <p className="wconvert-sample-intro">{__('Describe one visitor. Only what this campaign’s rules ask about is listed.', 'wconvert')}</p>
        <Group title={__('Where', 'wconvert')}>{where}</Group>
        <Group title={__('Who', 'wconvert')}>{who}</Group>
        <Group title={__('When', 'wconvert')}>{when}</Group>
        <Group title={__('How often', 'wconvert')}>{howOften}</Group>
        {basketEnabled && <Group title={__('Basket', 'wconvert')}><SampleBasket value={basket} onChange={setBasket} result={preview.result} error={preview.error} onRetry={preview.retry} products={products}
          legacyTotal={cartRules.some(rule => rule.type === 'cart_value_min')} /></Group>}
      </section>
      <aside className="wconvert-sample-verdict" aria-label={__('Result', 'wconvert')}>
        <div className="wconvert-sample-result" data-opens={checking ? undefined : result.opens} role="status" aria-live="polite" aria-atomic="true">
          <Headline aria-hidden="true" />
          <div><strong>{result.headline}</strong>{result.reason && <p>{result.reason}</p>}
            {failing && onOpenSection && <Button type="button" variant="link" className="wconvert-sample-fix" onClick={() => onOpenSection(failing.section)}>{__('Fix in Display rules', 'wconvert')}</Button>}</div>
        </div>
        <ul className="wconvert-sample-checks">
          {result.checks.map(row => <CheckRow key={row.section} row={row} question={asked[row.section]}
            onChange={onOpenSection && (() => onOpenSection(row.section))} />)}
        </ul>
      </aside>
    </AdminDialogBody>
    <AdminDialogFooter note={dirty ? __('Previewing unsaved changes. Nothing opens on your site.', 'wconvert') : __('Previewing current draft. Nothing opens on your site.', 'wconvert')}
      back={<Button type="button" variant="outline" onClick={onClose}>{__('Done', 'wconvert')}</Button>}>
      <Button type="button" variant="outline" onClick={reset}>{__('Reset visitor', 'wconvert')}</Button>
    </AdminDialogFooter>
  </>;
}

/** One of the visitor's groups — Where, Who, When, Basket — or nothing when the rules ask none of it. */
function Group({ title, children }: { title: string; children: ReactNode }) {
  const items = (Array.isArray(children) ? children : [children]).filter(Boolean);
  if (items.length === 0) return null;
  return <fieldset className="wconvert-sample-group">
    <legend className="wconvert-sample-group__title">{title}</legend>
    <div className="wconvert-sample-fields">{items}</div>
  </fieldset>;
}

function VisitField({ label, children }: { label: string; children: (id: string) => ReactNode }) {
  const id = useId();
  return <Field className="wconvert-sample-field" label={label} htmlFor={id}>{children(id)}</Field>;
}

function CheckRow({ row, question, onChange }: { row: Check; question: string; onChange?: () => void }) {
  const Mark = row.status === 'pass' ? CheckIcon : row.status === 'fail' ? X : Dot;
  const said = row.status === 'pass' ? __('Passes', 'wconvert') : row.status === 'fail' ? __('Stops it', 'wconvert') : __('Not a condition', 'wconvert');
  return <li data-status={row.status}>
    <Mark className="wconvert-sample-mark" aria-hidden="true" />
    <span className="sr-only">{said}: </span>
    <span className="wconvert-sample-question">{question}</span>
    <span className="wconvert-sample-answer">{row.text}</span>
    {onChange && <button type="button" className="wconvert-sample-change" onClick={onChange}
      aria-label={sprintf(
        /* translators: %s: a display question, e.g. “Who sees it?”. */
        __('Change: %s', 'wconvert'), question)}>{__('Change', 'wconvert')}</button>}
  </li>;
}
