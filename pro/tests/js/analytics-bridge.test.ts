import { afterEach, expect, it, vi } from 'vitest';
import { observePresentation } from '../../modules/analytics/loader/bridge';
import type { OptinControls, PayloadEntry } from '../../../resources/loader/src/types';

const entry = { id: 'one' } as PayloadEntry;
const controls = (): OptinControls => ({ impression: vi.fn(), dismiss: vi.fn(), convert: vi.fn() });
const sessions: Array<{ dispose?: () => void }> = [];
const observe = (session: Parameters<typeof observePresentation>[0]) => {
  const wrapped = observePresentation(session);
  sessions.push(wrapped);
  return wrapped;
};
afterEach(() => {
  while (sessions.length > 0) sessions.pop()?.dispose?.();
  delete window.__wcvObserve; delete window.__wcvRevenue; vi.unstubAllGlobals();
});

it('keeps revenue observation and presentation working if the external observer fails', () => {
  window.__wcvObserve = () => { throw new Error('Broken external observer'); };
  const revenue = vi.fn(session => session);
  window.__wcvRevenue = revenue;
  const show = vi.fn(); const acts = controls();
  observe({ show }).show(entry, acts);
  expect(revenue).toHaveBeenCalledOnce();
  expect(show).toHaveBeenCalledWith(entry, acts);
});

it('keeps the presenter functional when analytics is absent or its observer fails', () => {
  const show = vi.fn();
  const session = observe({ show });
  const acts = controls();
  session.show(entry, acts);
  expect(show).toHaveBeenCalledWith(entry, acts);
  window.__wcvObserve = () => { throw new Error('Broken observer'); };
  observe({ show }).show(entry, acts);
  expect(show).toHaveBeenCalledTimes(2);
  acts.convert();
  expect(acts.convert).toHaveBeenCalledOnce();
});

it('installs wrappers only with the adapter and preserves actions when a tag throws', async () => {
  const element = document.createElement('script');
  element.type = 'application/json';
  element.id = 'wconvert-analytics-config';
  element.textContent = JSON.stringify({ route: 'gtag', measurement_id: 'G-TEST123', consent: 'site', dismissals: true,
    campaigns: { one: { campaign: 'one', goal: 'click', outcome: 'click', label: '' } } });
  document.head.append(element);
  const listeners = vi.spyOn(document, 'addEventListener');
  const tag = vi.fn(); vi.stubGlobal('gtag', tag);
  try {
    await import('../../modules/analytics/loader/main');
    if (!window.__wcvObserve) document.dispatchEvent(new Event('DOMContentLoaded'));
    const original = controls(); const acts = { ...original };
    observe({ show: () => {} }).show(entry, acts);
    acts.impression(); acts.convert(); acts.dismiss();
    expect(tag.mock.calls.map(call => call[1])).toEqual(['wconvert_impression', 'wconvert_conversion', 'wconvert_dismiss']);
    tag.mockImplementation(() => { throw new Error('Tag failed'); });
    acts.convert();
    expect(original.convert).toHaveBeenCalledTimes(2);
    expect(original.impression).toHaveBeenCalledOnce();
    expect(original.dismiss).toHaveBeenCalledOnce();
  } finally {
    for (const [event, listener] of listeners.mock.calls) document.removeEventListener(event, listener);
    listeners.mockRestore(); element.remove();
  }
});

it('attaches analytics and revenue observers when those optional scripts arrive after observePresentation', () => {
  const show = vi.fn((_entry, acts: OptinControls) => { acts.convert(); });
  const wrapped = observe({ show });
  const analyticsWrap = vi.fn((session) => session);
  const revenueWrap = vi.fn((session) => session);
  window.__wcvObserve = analyticsWrap;
  window.__wcvRevenue = revenueWrap;
  window.dispatchEvent(new Event('wconvert:analytics-ready'));
  window.dispatchEvent(new Event('wconvert:revenue-ready'));
  wrapped.show(entry, controls());
  expect(analyticsWrap).toHaveBeenCalledOnce();
  expect(revenueWrap).toHaveBeenCalledOnce();
  expect(show).toHaveBeenCalledOnce();
});
