import { useCallback, useEffect, useRef, useState, type RefObject } from 'react';

export type CopyStatus = 'idle' | 'copying' | 'copied' | 'failed';

export interface UseCopyOptions {
  /** Return `'copied'` to `'idle'` after this many milliseconds. Omit to stay `'copied'` until `value` changes or `reset()`. */
  readonly resetAfterMs?: number;
  /** Input to focus and select when clipboard write fails so keyboard copy is one key away. */
  readonly fallbackInputRef?: RefObject<HTMLInputElement | null>;
}

export interface UseCopyResult {
  readonly status: CopyStatus;
  readonly copied: boolean;
  readonly copying: boolean;
  readonly failed: boolean;
  readonly copy: () => Promise<boolean>;
  readonly reset: () => void;
}

/**
 * Shared clipboard copy state for admin screens.
 *
 * Scopes status to `value` (so changing `value` immediately returns to
 * `'idle'`), ignores stale async completions, cleans up its reset timer on
 * unmount or re-copy, and optionally selects a read-only input on failure.
 */
export function useCopy(value: string, options: UseCopyOptions = {}): UseCopyResult {
  const { resetAfterMs, fallbackInputRef } = options;
  const [result, setResult] = useState<{ value: string; status: CopyStatus } | null>(null);
  const attemptRef = useRef(0);
  const timerRef = useRef<number | null>(null);
  const mountedRef = useRef(true);

  const clearTimer = useCallback(() => {
    if (timerRef.current !== null) {
      window.clearTimeout(timerRef.current);
      timerRef.current = null;
    }
  }, []);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      attemptRef.current += 1;
      clearTimer();
    };
  }, [clearTimer]);

  // Invalidate any pending copy attempt, reset timer, and stored result when the target value changes.
  useEffect(() => {
    attemptRef.current += 1;
    clearTimer();
    setResult(null);
  }, [value, clearTimer]);

  const reset = useCallback(() => {
    attemptRef.current += 1;
    clearTimer();
    setResult(null);
  }, [clearTimer]);

  const copy = useCallback(async (): Promise<boolean> => {
    const attempt = ++attemptRef.current;
    clearTimer();
    setResult({ value, status: 'copying' });

    try {
      if (typeof navigator === 'undefined' || navigator.clipboard?.writeText === undefined) {
        throw new Error('Clipboard unavailable');
      }
      await navigator.clipboard.writeText(value);
      if (!mountedRef.current || attempt !== attemptRef.current) return false;
      setResult({ value, status: 'copied' });
      if (resetAfterMs !== undefined && resetAfterMs > 0) {
        timerRef.current = window.setTimeout(() => {
          timerRef.current = null;
          if (mountedRef.current && attempt === attemptRef.current) {
            setResult(null);
          }
        }, resetAfterMs);
      }
      return true;
    } catch {
      if (!mountedRef.current || attempt !== attemptRef.current) return false;
      setResult({ value, status: 'failed' });
      const input = fallbackInputRef?.current;
      if (input && input.value === value) {
        input.focus();
        input.select();
      }
      return false;
    }
  }, [value, resetAfterMs, fallbackInputRef, clearTimer]);

  const status: CopyStatus = result?.value === value ? result.status : 'idle';

  return {
    status,
    copied: status === 'copied',
    copying: status === 'copying',
    failed: status === 'failed',
    copy,
    reset,
  };
}
