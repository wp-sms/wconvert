import { useRef } from 'react';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { useCopy } from '@/hooks/useCopy';

function Harness({ value, resetAfterMs }: { value: string; resetAfterMs?: number }) {
  const input = useRef<HTMLInputElement>(null);
  const { status, copied, copying, failed, copy, reset } = useCopy(value, {
    resetAfterMs,
    fallbackInputRef: input,
  });

  return (
    <div>
      <input ref={input} value={value} readOnly />
      <span data-testid="status">{status}</span>
      <span data-testid="flags">{`${copied}:${copying}:${failed}`}</span>
      <button type="button" onClick={() => { void copy(); }}>Copy</button>
      <button type="button" onClick={reset}>Reset</button>
    </div>
  );
}

describe('useCopy', () => {
  afterEach(() => {
    cleanup();
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('copies text, auto-resets after resetAfterMs, and clears its timer on unmount', async () => {
    vi.useFakeTimers();
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true });

    const { unmount } = render(<Harness value="SAVE20" resetAfterMs={2000} />);
    expect(screen.getByTestId('status').textContent).toBe('idle');

    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Copy' }));
    });
    expect(writeText).toHaveBeenCalledWith('SAVE20');
    expect(screen.getByTestId('status').textContent).toBe('copied');
    expect(screen.getByTestId('flags').textContent).toBe('true:false:false');

    act(() => {
      vi.advanceTimersByTime(2000);
    });
    expect(screen.getByTestId('status').textContent).toBe('idle');

    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Copy' }));
    });
    expect(screen.getByTestId('status').textContent).toBe('copied');

    // Unmounting before the timer expires should not leave stray timers running.
    unmount();
    expect(vi.getTimerCount()).toBe(0);
  });

  it('resets status immediately when value changes, stays idle on A→B→A, and ignores stale async completions', async () => {
    vi.useFakeTimers();
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true });

    const { rerender } = render(<Harness value="A" resetAfterMs={2000} />);
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Copy' }));
    });
    expect(screen.getByTestId('status').textContent).toBe('copied');

    // Switching A -> B -> A clears stored result instead of resurrecting stale "copied" forever.
    rerender(<Harness value="B" resetAfterMs={2000} />);
    expect(screen.getByTestId('status').textContent).toBe('idle');
    act(() => {
      vi.advanceTimersByTime(3000);
    });
    rerender(<Harness value="A" resetAfterMs={2000} />);
    expect(screen.getByTestId('status').textContent).toBe('idle');

    // In-flight copy of A invalidated by A -> B -> A must not apply once it resolves.
    vi.useRealTimers();
    let resolveFirst!: () => void;
    const slowWrite = vi.fn(() => new Promise<void>((resolve) => { resolveFirst = resolve; }));
    Object.defineProperty(navigator, 'clipboard', { value: { writeText: slowWrite }, configurable: true });

    fireEvent.click(screen.getByRole('button', { name: 'Copy' }));
    expect(screen.getByTestId('status').textContent).toBe('copying');

    rerender(<Harness value="B" />);
    expect(screen.getByTestId('status').textContent).toBe('idle');
    rerender(<Harness value="A" />);
    expect(screen.getByTestId('status').textContent).toBe('idle');

    await act(async () => {
      resolveFirst();
    });
    expect(screen.getByTestId('status').textContent).toBe('idle');
  });

  it('marks failed and focuses/selects fallback input when clipboard write rejects', async () => {
    const writeText = vi.fn().mockRejectedValue(new Error('denied'));
    Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true });

    render(<Harness value="[wconvert_optin id='1']" />);
    const input = screen.getByRole('textbox') as HTMLInputElement;
    const selectSpy = vi.spyOn(input, 'select');

    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Copy' }));
    });

    expect(screen.getByTestId('status').textContent).toBe('failed');
    expect(document.activeElement).toBe(input);
    expect(selectSpy).toHaveBeenCalledTimes(1);
  });
});
