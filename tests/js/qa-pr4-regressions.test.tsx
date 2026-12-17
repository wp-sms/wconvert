import { describe, expect, it, vi } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { Template } from '@renderer/types';
import { answerSources } from '../../resources/admin/src/builder/answerSources';
import { SwitchSetting } from '../../resources/admin/src/shell/SwitchSetting';

describe('answerSources graph reachability and submit screen boundary (#470)', () => {
  it('discovers upstream Pro graph questions appended later in tree.steps and excludes downstream questions', () => {
    const template: Template = {
      tokens: {},
      tree: {
        v: 3,
        steps: [
          {
            id: 's_q1',
            name: 'First',
            kind: 'input',
            content: {
              type: 'stack',
              children: [
                { type: 'question', id: 'q1', label: 'Primary goal?', answer_type: 'single', required: true, options: [{ value: 'a', label: 'A' }] },
                { type: 'button', action: 'next', label: 'Next' },
              ],
            },
          },
          {
            id: 's_submit',
            name: 'Contact',
            kind: 'input',
            content: {
              type: 'stack',
              children: [
                { type: 'field', id: 'f_email', name: 'email', label: 'Email', required: true },
                { type: 'button', action: 'submit', submission: 'primary', label: 'Send' },
              ],
            },
          },
          {
            id: 's_after',
            name: 'After',
            kind: 'acknowledgement',
            content: {
              type: 'stack',
              children: [
                { type: 'question', id: 'q_after', label: 'After question?', answer_type: 'text', required: false },
              ],
            },
          },
          {
            id: 's_inserted',
            name: 'Inserted upstream',
            kind: 'input',
            content: {
              type: 'stack',
              children: [
                { type: 'question', id: 'q_new', label: 'Team size?', answer_type: 'single', required: true, options: [{ value: 's', label: 'Small' }] },
                { type: 'button', action: 'next', label: 'Next' },
              ],
            },
          },
        ],
        submissions: [{ id: 'primary', required: true, fields: ['f_email'], consents: [] }],
        graph: {
          entry: 's_q1',
          edges: [
            { id: 'e1', from: 's_q1', to: 's_inserted', kind: 'default' },
            { id: 'e2', from: 's_inserted', to: 's_submit', kind: 'default' },
            { id: 'e3', from: 's_submit', to: 's_after', kind: 'default' },
          ],
        },
      },
    };

    const ids = answerSources(template, 'primary').map((source) => source.id);
    expect(ids).toContain('q1');
    expect(ids).toContain('q_new');
    expect(ids).not.toContain('q_after');
  });

  it('uses the submit button screen rather than the first field screen in linear multi-screen forms', () => {
    const template: Template = {
      tokens: {},
      tree: {
        v: 2,
        steps: [
          {
            id: 's0',
            name: 'Step 1',
            kind: 'input',
            content: {
              type: 'stack',
              children: [
                { type: 'field', id: 'f_email', name: 'email', label: 'Email', required: true },
                { type: 'button', action: 'next', label: 'Next' },
              ],
            },
          },
          {
            id: 's1',
            name: 'Step 2',
            kind: 'input',
            content: {
              type: 'stack',
              children: [
                { type: 'field', id: 'f_interest', name: 'interest', label: 'Interest', required: false, options: [{ value: 'news', label: 'News' }] },
                { type: 'button', action: 'submit', submission: 'primary', label: 'Submit' },
              ],
            },
          },
        ],
        submissions: [{ id: 'primary', required: true, fields: ['f_email', 'f_interest'], consents: [] }],
      },
    };

    expect(answerSources(template, 'primary').map((source) => source.id)).toEqual(['field:interest']);
  });
});

describe('SwitchSetting confirmation dialog (#498)', () => {
  it('keeps draft checked for retry when confirmed save fails, and reverts on cancel', async () => {
    const user = userEvent.setup();
    const save = vi.fn().mockRejectedValueOnce(new Error('Network error'));
    render(
      <SwitchSetting
        title="Google Fonts"
        label="Load selected fonts from Google"
        hint="Load fonts from Google servers."
        setting="google_fonts"
        saveLabel="Save Google Fonts"
        read={async () => ({ enabled: false })}
        save={save}
        enableConfirmation={{
          title: 'Enable Google Fonts?',
          description: 'Fonts load from Google.',
          confirm: 'Enable Google Fonts',
          cancel: 'Cancel',
        }}
      />,
    );

    const checkbox = await screen.findByRole('checkbox', { name: /Load selected fonts from Google/ });
    await user.click(checkbox);
    await user.click(screen.getByRole('button', { name: 'Save Google Fonts' }));
    await user.click(await screen.findByRole('button', { name: 'Enable Google Fonts' }));

    await waitFor(() => expect(save).toHaveBeenCalledWith(true));
    expect(await screen.findByText('Network error')).toBeInTheDocument();
    expect(checkbox).toBeChecked();
    expect(screen.getByRole('button', { name: 'Save Google Fonts' })).toBeEnabled();

    // Cancel path still reverts draft to saved (false)
    await user.click(screen.getByRole('button', { name: 'Save Google Fonts' }));
    await user.click(await screen.findByRole('button', { name: 'Cancel' }));
    await waitFor(() => expect(checkbox).not.toBeChecked());
  });
});
