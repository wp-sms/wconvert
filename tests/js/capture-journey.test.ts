import { afterEach, expect, it, vi } from 'vitest';
import { mount } from '@renderer/mount';
import { bindJourney } from '@loader/journey';
import type { Template } from '@renderer/types';
import sourceJson from '../../resources/templates/library/journey-email-then-sms.json';
import { removedScreen, referencedJourney } from '../../resources/admin/src/builder/structure/journey';
import enquiryJson from '../../resources/templates/library/journey-enquiry.json';
import { consentShown } from './support/designs';
const source = consentShown(sourceJson);
const enquiry = consentShown(enquiryJson);

afterEach(() => { document.body.replaceChildren(); vi.unstubAllGlobals(); });
function setup(template: Template) {
  const tag = document.createElement('script'); tag.id = 'wconvert-payload'; tag.setAttribute('data-capture', '/capture'); document.body.append(tag);
  const anchor = document.createElement('div'); document.body.append(anchor);
  const mounted = mount({ template, displayType: 'inline', anchor }); mounted.show();
  const captured = vi.fn(); bindJourney(mounted, { id: 'campaign', template, capture_contract: 'contract' }, { onCaptured: captured });
  return { mounted, captured };
}
const settle = async () => { for (let i = 0; i < 12; i++) await Promise.resolve(); };
it('keeps the accepted email fixed, skips SMS, and does not send the first signup twice', async () => {
  const fetcher = vi.fn().mockResolvedValueOnce({ ok: true, json: async () => ({ grant: 'secret' }) })
    .mockResolvedValueOnce({ ok: true, json: async () => ({ id: 'lead', submission: 'email-signup' }) });
  vi.stubGlobal('fetch', fetcher);
  const { mounted, captured } = setup(source as Template);
  mounted.root!.querySelector<HTMLInputElement>('[name="email"]')!.value = 'visitor@example.com';
  mounted.root!.querySelector<HTMLInputElement>('[name="consent"]')!.checked = true;
  mounted.root!.querySelector<HTMLButtonElement>('[data-action="submit"]')!.click();
  await settle();
  expect(captured).toHaveBeenCalledOnce();
  expect(mounted.root!.textContent).toContain('optional');
  mounted.root!.querySelector<HTMLButtonElement>('[data-action="back"]')!.click();
  expect(mounted.root!.querySelector<HTMLInputElement>('[name="email"]')!.readOnly).toBe(true);
  expect(mounted.root!.textContent).toContain('Already saved. You can review these details, but cannot change them.');
  mounted.root!.querySelector<HTMLButtonElement>('[data-action="next"]')!.click();
  mounted.root!.querySelector<HTMLButtonElement>('[data-action="skip"]')!.click();
  expect(mounted.root!.textContent).toContain('Details received');
  expect(fetcher).toHaveBeenCalledTimes(2);
  expect(JSON.parse(fetcher.mock.calls[1][1].body).fields).toEqual({ email: 'visitor@example.com' });
});
it('keeps enquiry answers on the page and sends nothing when Next or Back is clicked', () => {
  const fetcher = vi.fn(); vi.stubGlobal('fetch', fetcher);
  const { mounted } = setup(enquiry as Template);
  const select = mounted.root!.querySelector<HTMLSelectElement>('[name="interest"]')!; select.value = 'quote';
  mounted.root!.querySelector<HTMLButtonElement>('[data-action="next"]')!.click();
  mounted.root!.querySelector<HTMLButtonElement>('[data-action="back"]')!.click();
  expect(mounted.root!.querySelector<HTMLSelectElement>('[name="interest"]')!.value).toBe('quote');
  expect(fetcher).not.toHaveBeenCalled();
});
it('does not advance past an optional phone number that needs correction', () => {
  const template = structuredClone(enquiry) as Template;
  const first = template.tree.steps[0].content as unknown as { children: Array<Record<string, unknown>> };
  first.children[1] = { type: 'field', id: 'n2', name: 'phone', label: 'Phone', required: false, phone_country: 'US' };
  const { mounted } = setup(template);
  const phone = mounted.root!.querySelector<HTMLInputElement>('[name="phone"]')!;
  phone.value = '202';
  phone.setCustomValidity('Enter a longer phone number.');
  mounted.root!.querySelector<HTMLButtonElement>('[data-action="next"]')!.click();
  expect(mounted.root!.querySelector('[name="phone"]')).toBe(phone);
  phone.setCustomValidity('');
  mounted.root!.querySelector<HTMLButtonElement>('[data-action="next"]')!.click();
  expect(mounted.root!.textContent).toContain('How can we contact you?');
});
it('advances an offer screen without sending visitor data', async () => {
  const { default: offer } = await import('../../resources/templates/library/journey-offer-first.json');
  const fetcher = vi.fn(); vi.stubGlobal('fetch', fetcher);
  const { mounted } = setup(offer as Template);
  mounted.root!.querySelector<HTMLButtonElement>('[data-action="next"]')!.click();
  expect(mounted.root!.querySelector('[name="email"]')).not.toBeNull();
  expect(fetcher).not.toHaveBeenCalled();
});
it('retries an unconfirmed SMS response with the same grant and never repeats email', async () => {
  const fetcher = vi.fn().mockResolvedValueOnce({ ok: true, json: async () => ({ grant: 'secret' }) })
    .mockResolvedValueOnce({ ok: true, json: async () => ({ id: 'lead' }) })
    .mockRejectedValueOnce(new TypeError('Connection lost'))
    .mockResolvedValueOnce({ ok: true, json: async () => ({ id: 'lead', replay: true }) });
  vi.stubGlobal('fetch', fetcher);
  const { mounted, captured } = setup(source as Template);
  mounted.root!.querySelector<HTMLInputElement>('[name="email"]')!.value = 'visitor@example.com';
  mounted.root!.querySelector<HTMLInputElement>('[name="consent"]')!.checked = true;
  mounted.root!.querySelector<HTMLButtonElement>('[data-action="submit"]')!.click(); await settle();
  mounted.root!.querySelector<HTMLInputElement>('[name="phone"]')!.value = '+12025551234';
  mounted.root!.querySelector<HTMLInputElement>('[name="consent"]')!.checked = true;
  mounted.root!.querySelector<HTMLButtonElement>('[data-action="submit"]')!.click(); await settle();
  expect(mounted.root!.textContent).toContain('Submission not confirmed');
  expect(mounted.root!.querySelector<HTMLInputElement>('[name="phone"]')!.value).toBe('+12025551234');
  mounted.root!.querySelector<HTMLButtonElement>('[data-action="submit"]')!.click(); await settle();
  expect(captured).toHaveBeenCalledOnce();
  expect(fetcher).toHaveBeenCalledTimes(4);
  expect(fetcher.mock.calls[2][1].body).toBe(fetcher.mock.calls[3][1].body);
  expect(JSON.parse(fetcher.mock.calls[3][1].body)).toMatchObject({grant: 'secret', submission: 'sms-signup', fields: {phone: '+12025551234'}});
  expect(mounted.root!.textContent).toContain('Details received');
});

it('submits the phone enhancer’s international value instead of its visible local text', async () => {
  vi.stubGlobal('__wcPhone', (root: HTMLElement) => {
    const input = root.querySelector<HTMLInputElement>('input[name="phone"]') as (HTMLInputElement & { __p?: (value: string) => void }) | null;
    if (!input) return;
    input.value = '202 555 1234';
    input.dataset.e164 = '+12025551234';
    input.__p = value => { input.dataset.e164 = value; };
  });
  const fetcher = vi.fn().mockResolvedValueOnce({ ok: true, json: async () => ({ grant: 'secret' }) })
    .mockResolvedValueOnce({ ok: true, json: async () => ({ id: 'lead' }) })
    .mockResolvedValueOnce({ ok: true, json: async () => ({ id: 'lead' }) });
  vi.stubGlobal('fetch', fetcher);
  const { mounted } = setup(source as Template);
  mounted.root!.querySelector<HTMLInputElement>('[name="email"]')!.value = 'visitor@example.com';
  mounted.root!.querySelector<HTMLInputElement>('[name="consent"]')!.checked = true;
  mounted.root!.querySelector<HTMLButtonElement>('[data-action="submit"]')!.click(); await settle();
  expect(mounted.root!.querySelector<HTMLInputElement>('[name="phone"]')!.value).toBe('202 555 1234');
  mounted.root!.querySelector<HTMLInputElement>('[name="consent"]')!.checked = true;
  mounted.root!.querySelector<HTMLButtonElement>('[data-action="submit"]')!.click(); await settle();
  expect(JSON.parse(fetcher.mock.calls[2][1].body).fields.phone).toBe('+12025551234');
});

it('offers the earned guide while SMS is still optional without another capture', async () => {
  const template = structuredClone(source) as Template;
  const content = template.tree.steps[1].content as unknown as { children: unknown[] };
  content.children.push({ type: 'followup', label: 'Open guide', href: 'https://example.com/guide' });
  const fetcher = vi.fn().mockResolvedValueOnce({ ok: true, json: async () => ({ grant: 'secret' }) })
    .mockResolvedValueOnce({ ok: true, json: async () => ({ id: 'lead' }) });
  vi.stubGlobal('fetch', fetcher);
  const { mounted, captured } = setup(template);
  expect(mounted.root!.querySelector('a[href="https://example.com/guide"]')).toBeNull();
  mounted.root!.querySelector<HTMLInputElement>('[name="email"]')!.value = 'visitor@example.com';
  mounted.root!.querySelector<HTMLInputElement>('[name="consent"]')!.checked = true;
  mounted.root!.querySelector<HTMLButtonElement>('[data-action="submit"]')!.click(); await settle();
  const link = mounted.root!.querySelector<HTMLAnchorElement>('a[href="https://example.com/guide"]')!;
  expect(link).not.toBeNull();
  expect(link.hasAttribute('data-convert')).toBe(false);
  expect(mounted.root!.querySelector('[name="phone"]')).not.toBeNull();
  expect(fetcher).toHaveBeenCalledTimes(2);
  expect(captured).toHaveBeenCalledOnce();
});


it('keeps an offer reachable after removing SMS and sends only the email signup', async () => {
  const template = structuredClone(source) as Template;
  const tree = referencedJourney({ ...template.tree, steps: [template.tree.steps[0], {
    id: 'earned-offer', name: 'Your offer', kind: 'content', content: { type: 'stack', children: [
      { type: 'text', text: 'Your saved offer' }, { type: 'button', action: 'next', label: 'Continue' },
    ] },
  }, ...template.tree.steps.slice(1)] });
  const fetcher = vi.fn().mockResolvedValueOnce({ ok: true, json: async () => ({ grant: 'secret' }) })
    .mockResolvedValueOnce({ ok: true, json: async () => ({ id: 'lead' }) });
  vi.stubGlobal('fetch', fetcher);
  const { mounted, captured } = setup({ ...template, tree: removedScreen(tree, 2) });
  mounted.root!.querySelector<HTMLInputElement>('[name="email"]')!.value = 'visitor@example.com';
  mounted.root!.querySelector<HTMLInputElement>('[name="consent"]')!.checked = true;
  mounted.root!.querySelector<HTMLButtonElement>('[data-action="submit"]')!.click(); await settle();
  expect(mounted.root!.textContent).toContain('Your saved offer');
  mounted.root!.querySelector<HTMLButtonElement>('[data-action="next"]')!.click();
  expect(mounted.root!.textContent).toContain('Details received');
  expect(fetcher).toHaveBeenCalledTimes(2);
  expect(captured).toHaveBeenCalledOnce();
});

it.each([['skips', 'skip'], ['completes', 'submit']])('shows the code and link the signup earned when the visitor %s SMS', async (_, last) => {
  const template = structuredClone(source) as Template;
  (template.tree.steps[2].content as unknown as { children: unknown[] }).children.push(
    { type: 'code', hidden: true, copy: true, apply_label: 'Apply' }, { type: 'followup', hidden: true, label: 'Shop now' });
  const reward = { received: [{ text: 'FRIDAY25', apply_href: 'https://example.com/cart/?coupon=FRIDAY25' }, { href: 'https://example.com/shop' }] };
  const fetcher = vi.fn().mockResolvedValueOnce({ ok: true, json: async () => ({ grant: 'secret' }) })
    .mockResolvedValueOnce({ ok: true, json: async () => ({ id: 'lead', reward }) })
    .mockResolvedValueOnce({ ok: true, json: async () => ({ id: 'lead' }) });
  vi.stubGlobal('fetch', fetcher);
  const writeText = vi.fn().mockResolvedValue(undefined);
  vi.stubGlobal('navigator', { ...navigator, clipboard: { writeText } });
  const { mounted } = setup(template);
  mounted.root!.querySelector<HTMLInputElement>('[name="email"]')!.value = 'visitor@example.com';
  mounted.root!.querySelector<HTMLInputElement>('[name="consent"]')!.checked = true;
  mounted.root!.querySelector<HTMLButtonElement>('[data-action="submit"]')!.click(); await settle();
  if (last === 'submit') {
    mounted.root!.querySelector<HTMLInputElement>('[name="phone"]')!.value = '+12025551234';
    mounted.root!.querySelector<HTMLInputElement>('[name="consent"]')!.checked = true;
  }
  mounted.root!.querySelector<HTMLButtonElement>(`[data-action="${last}"]`)!.click(); await settle();
  const root = mounted.root!;
  expect(root.textContent).toContain('Details received');
  expect(root.querySelector('.wc-code')!.textContent).toBe('FRIDAY25');
  expect([...root.querySelectorAll<HTMLAnchorElement>('a.wc-button')].map(anchor => anchor.href))
    .toEqual(['https://example.com/cart/?coupon=FRIDAY25', 'https://example.com/shop']);
  root.querySelector<HTMLButtonElement>('.wc-code ~ button')!.click(); await settle();
  expect(writeText).toHaveBeenCalledWith('FRIDAY25');
});

it('shows accessible inline validation errors and clears them when the visitor edits', () => {
  const { mounted } = setup(structuredClone(source) as Template);
  const root = mounted.root!;
  const email = root.querySelector<HTMLInputElement>('[name="email"]')!;
  root.querySelector<HTMLButtonElement>('[data-action="submit"]')!.click();
  const alert = root.querySelector<HTMLElement>('.wc-error[role="alert"]');
  expect(alert).not.toBeNull();
  expect(email).toHaveAttribute('aria-invalid', 'true');
  email.value = 'visitor@example.com';
  email.dispatchEvent(new Event('input', { bubbles: true }));
  expect(root.querySelector('.wc-error')).toBeNull();
  expect(email).not.toHaveAttribute('aria-invalid');
});

it('marks only the active submit button as aria-busy while sending', async () => {
  let resolveSecond!: (value: unknown) => void;
  const fetcher = vi.fn()
    .mockResolvedValueOnce({ ok: true, json: async () => ({ grant: 'g1' }) })
    .mockResolvedValueOnce({ ok: true, json: async () => ({ id: 'lead-0' }) })
    .mockImplementationOnce(() => new Promise(resolve => { resolveSecond = resolve; }));
  vi.stubGlobal('fetch', fetcher);
  const { mounted } = setup(structuredClone(source) as Template);
  mounted.root!.querySelector<HTMLInputElement>('[name="email"]')!.value = 'visitor@example.com';
  mounted.root!.querySelector<HTMLInputElement>('[name="consent"]')!.checked = true;
  mounted.root!.querySelector<HTMLButtonElement>('[data-action="submit"]')!.click();
  await settle();
  const root = mounted.root!;
  const submit = root.querySelector<HTMLButtonElement>('[data-action="submit"]')!;
  const skip = root.querySelector<HTMLButtonElement>('[data-action="skip"]')!;
  root.querySelector<HTMLInputElement>('[name="phone"]')!.value = '+12025551234';
  root.querySelector<HTMLInputElement>('[name="consent"]')!.checked = true;
  submit.click();
  expect(submit).toHaveAttribute('aria-busy', 'true');
  expect(submit.disabled).toBe(true);
  expect(skip.disabled).toBe(true);
  expect(skip).not.toHaveAttribute('aria-busy');
  resolveSecond({ ok: true, json: async () => ({ id: 'lead-1' }) });
  await settle();
});
