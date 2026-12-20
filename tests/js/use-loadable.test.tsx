import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { useLoadable, type UseLoadableOptions } from '@/hooks/useLoadable';

function Harness({
  load,
  options,
}: {
  load: (signal: AbortSignal) => Promise<string>;
  options?: UseLoadableOptions<string>;
}) {
  const { state, refreshError, updating, retry, setData, reset } = useLoadable(load, options);

  return (
    <div>
      <span data-testid="status">{state.status}</span>
      <span data-testid="value">{state.status === 'ready' ? state.data : state.status === 'failed' ? state.message : ''}</span>
      <span data-testid="refresh-error">{refreshError ?? ''}</span>
      <span data-testid="updating">{String(updating)}</span>
      <button type="button" onClick={retry}>Retry</button>
      <button type="button" onClick={() => setData('manual')}>Set</button>
      <button type="button" onClick={reset}>Reset</button>
    </div>
  );
}

describe('useLoadable', () => {
  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it('loads data, aborts previous requests on unmount or key change, and retries on failure', async () => {
    const signals: AbortSignal[] = [];
    const load = vi.fn((signal: AbortSignal) => {
      signals.push(signal);
      if (signals.length === 1) return Promise.reject(new Error('Network down'));
      return Promise.resolve(`ok-${signals.length}`);
    });

    const { rerender, unmount } = render(<Harness load={load} options={{ key: 'a' }} />);
    await act(async () => {});

    expect(screen.getByTestId('status').textContent).toBe('failed');
    expect(screen.getByTestId('value').textContent).toBe('Network down');

    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Retry' }));
    });
    expect(screen.getByTestId('status').textContent).toBe('ready');
    expect(screen.getByTestId('value').textContent).toBe('ok-2');

    // Pending request on key change is aborted when unmounted.
    const pendingLoad = vi.fn((signal: AbortSignal) => {
      signals.push(signal);
      return new Promise<string>(() => undefined);
    });
    rerender(<Harness load={pendingLoad} options={{ key: 'b' }} />);
    expect(signals[2].aborted).toBe(false);

    unmount();
    expect(signals[2].aborted).toBe(true);
  });

  it('keeps ready data on reload when keepDataOnReload is enabled and surfaces refreshError on failure', async () => {
    let call = 0;
    const load = vi.fn(() => {
      call += 1;
      if (call === 1) return Promise.resolve('initial');
      return Promise.reject(new Error('Refresh failed'));
    });

    render(<Harness load={load} options={{ keepDataOnReload: true }} />);
    await act(async () => {});

    expect(screen.getByTestId('status').textContent).toBe('ready');
    expect(screen.getByTestId('value').textContent).toBe('initial');
    expect(screen.getByTestId('refresh-error').textContent).toBe('');

    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Retry' }));
    });
    expect(screen.getByTestId('status').textContent).toBe('ready');
    expect(screen.getByTestId('value').textContent).toBe('initial');
    expect(screen.getByTestId('refresh-error').textContent).toBe('Refresh failed');
  });

  it('aborts an in-flight read when setData replaces the value', async () => {
    let resolvePending!: (value: string) => void;
    let capturedSignal!: AbortSignal;
    const load = vi.fn((signal: AbortSignal) => {
      capturedSignal = signal;
      return new Promise<string>((resolve) => { resolvePending = resolve; });
    });

    render(<Harness load={load} />);
    expect(capturedSignal.aborted).toBe(false);

    fireEvent.click(screen.getByRole('button', { name: 'Set' }));
    expect(capturedSignal.aborted).toBe(true);
    expect(screen.getByTestId('status').textContent).toBe('ready');
    expect(screen.getByTestId('value').textContent).toBe('manual');

    await act(async () => {
      resolvePending('stale');
    });
    expect(screen.getByTestId('value').textContent).toBe('manual');
  });
});
