import { afterEach, describe, expect, it, vi } from 'vitest';
import { closeButton, shell } from '@renderer/mount';
import { mountPopover } from '../../pro/modules/display-types/loader/popover';
import { reserveBesideClose } from '../../pro/modules/display-types/loader/close-reserve';
import { treeFixture } from './support/journey';

const template = {
  tree: treeFixture({
    steps: [
      { type: 'stack', children: [{ type: 'heading', role: 'headline', text: 'Ten percent off your first order' }] },
      { type: 'stack', children: [{ type: 'heading', role: 'success_headline', text: 'Request received' }] },
    ],
  }),
  tokens: {},
};

afterEach(() => document.body.replaceChildren());

/*
 * Where the control sits and what gets room beside it is layout, which jsdom
 * does not do; tools/visual-tests/close-reserve.mjs checks that in a browser
 * (ADR 0158). What jsdom can hold is the contract around it.
 */
describe('the close control', () => {
  it('is handed to decorate with every step shell renders, including a swapped one', () => {
    const seen: Array<[HTMLElement, HTMLElement]> = [];
    const chrome = closeButton(() => undefined);
    const parts = shell(template, chrome, { template, decorate: (root, control) => seen.push([root, control]) });

    const next = parts.step(1);

    expect(seen.map(([root]) => root)).toEqual([expect.any(HTMLElement), next]);
    expect(seen.every(([root, control]) => control === chrome && root.contains(chrome) === (root === next))).toBe(true);
  });

  it('is marked as a bar’s on a floating bar and on no other Pro surface', () => {
    const marked = Object.fromEntries((['floating_bar', 'slide_in', 'fullscreen'] as const).map(displayType => {
      mountPopover({ template, displayType, shadowMode: 'open' }).show();
      const control = [...document.querySelectorAll('*')].map(element => element.shadowRoot?.querySelector('.wc-close')).find(Boolean);
      document.body.replaceChildren();
      return [displayType, control instanceof HTMLElement && control.dataset.bar !== undefined];
    }));

    expect(marked).toEqual({ floating_bar: true, slide_in: false, fullscreen: false });
  });

  it('shifts a button outside a row with marginInlineEnd rather than padding inside it (#521)', () => {
    let callback: ResizeObserverCallback | null = null;
    const OrigRO = globalThis.ResizeObserver;
    globalThis.ResizeObserver = class {
      constructor(cb: ResizeObserverCallback) { callback = cb; }
      observe() {}
      unobserve() {}
      disconnect() {}
    } as unknown as typeof ResizeObserver;

    try {
      const root = document.createElement('div');
      const stack = document.createElement('div');
      stack.className = 'wc-stack';
      const btn = document.createElement('button');
      btn.className = 'wc-button';
      stack.append(btn);
      const close = document.createElement('button');
      close.className = 'wc-close';
      root.append(stack, close);
      document.body.append(root);

      Object.defineProperty(close, 'offsetWidth', { value: 32, configurable: true });
      vi.spyOn(close, 'getBoundingClientRect').mockReturnValue({ left: 8, right: 40, top: 8, bottom: 40, width: 32, height: 32, x: 8, y: 8, toJSON: () => ({}) });
      const btnRect = vi.spyOn(btn, 'getBoundingClientRect').mockReturnValue({ left: 20, right: 220, top: 10, bottom: 50, width: 200, height: 40, x: 20, y: 10, toJSON: () => ({}) });

      reserveBesideClose(root, close);
      callback!([], {} as ResizeObserver);

      expect(btn.style.marginInlineEnd).toBe('40px');
      expect(btn.style.paddingInlineEnd).toBe('');
      expect(btn.dataset.wcr).toBe('m');

      // On subsequent resize where it no longer collides, marginInlineEnd is cleared cleanly.
      btnRect.mockReturnValue({ left: 60, right: 260, top: 10, bottom: 50, width: 200, height: 40, x: 60, y: 10, toJSON: () => ({}) });
      callback!([], {} as ResizeObserver);
      expect(btn.style.marginInlineEnd).toBe('');
      expect(btn.hasAttribute('data-wcr')).toBe(false);
    } finally {
      globalThis.ResizeObserver = OrigRO;
    }
  });
});
