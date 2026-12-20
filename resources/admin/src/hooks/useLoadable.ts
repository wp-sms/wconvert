import { useCallback, useEffect, useRef, useState } from 'react';
import { failed, LOADING, messageOf, ready, type Loadable } from '../shell/loadable';

export interface UseLoadableOptions<T> {
  /** Change this primitive key to trigger a fresh read. */
  readonly key?: string | number | boolean | null;
  /** When false, skips loading and aborts any in-flight request. Defaults to true. */
  readonly enabled?: boolean;
  /**
   * When true, reloads keep the last `ready` value on screen (GUIDELINES §13):
   * a failed reload populates `refreshError` instead of replacing `state`.
   */
  readonly keepDataOnReload?: boolean;
  /** When true, transitions `state` back to `LOADING` whenever `enabled` becomes false. */
  readonly resetWhenDisabled?: boolean;
  /** Invoked when a read resolves as the latest active request. */
  readonly onSuccess?: (data: T) => void;
  /** Invoked when a read fails as the latest active request. */
  readonly onError?: (cause: unknown) => void;
}

export interface UseLoadableResult<T> {
  readonly state: Loadable<T>;
  readonly refreshError: string | null;
  readonly updating: boolean;
  readonly retry: () => void;
  /** Replace `state` with `ready(next)` (e.g. after a save) and abort any older in-flight read. */
  readonly setData: (next: T | ((current: T) => T)) => void;
  /** Return `state` to `LOADING` and clear `refreshError` (e.g. when switching entities). */
  readonly reset: () => void;
}

/**
 * Shared async loader backed by `Loadable<T>` with `AbortController` cleanup,
 * stale-response rejection, retry, and optional keep-data-on-reload semantics.
 */
export function useLoadable<T>(
  load: (signal: AbortSignal) => Promise<T>,
  options: UseLoadableOptions<T> = {},
): UseLoadableResult<T> {
  const {
    key = null,
    enabled = true,
    keepDataOnReload = false,
    resetWhenDisabled = false,
    onSuccess,
    onError,
  } = options;

  const [state, setState] = useState<Loadable<T>>(LOADING);
  const [refreshError, setRefreshError] = useState<string | null>(null);
  const [updating, setUpdating] = useState(enabled);
  const [attempt, setAttempt] = useState(0);

  const loadRef = useRef(load);
  const onSuccessRef = useRef(onSuccess);
  const onErrorRef = useRef(onError);
  loadRef.current = load;
  onSuccessRef.current = onSuccess;
  onErrorRef.current = onError;

  const requestRef = useRef(0);
  const controllerRef = useRef<AbortController | null>(null);

  useEffect(() => {
    controllerRef.current?.abort();

    if (!enabled) {
      requestRef.current += 1;
      controllerRef.current = null;
      setUpdating(false);
      setRefreshError(null);
      if (resetWhenDisabled) {
        setState(LOADING);
      }
      return;
    }

    const request = ++requestRef.current;
    const controller = new AbortController();
    controllerRef.current = controller;

    setRefreshError(null);
    setUpdating(true);
    setState((current) => (keepDataOnReload && current.status === 'ready' ? current : LOADING));

    void loadRef.current(controller.signal).then(
      (data) => {
        if (controller.signal.aborted || request !== requestRef.current) return;
        setState(ready(data));
        setRefreshError(null);
        setUpdating(false);
        onSuccessRef.current?.(data);
      },
      (cause: unknown) => {
        if (controller.signal.aborted || request !== requestRef.current) return;
        setUpdating(false);
        if (keepDataOnReload) {
          setRefreshError(messageOf(cause));
          setState((current) => (current.status === 'ready' ? current : failed(cause)));
        } else {
          setState(failed(cause));
        }
        onErrorRef.current?.(cause);
      },
    );

    return () => {
      controller.abort();
    };
  }, [enabled, key, attempt, keepDataOnReload, resetWhenDisabled]);

  const retry = useCallback(() => {
    setAttempt((value) => value + 1);
  }, []);

  const setData = useCallback((next: T | ((current: T) => T)) => {
    controllerRef.current?.abort();
    controllerRef.current = null;
    requestRef.current += 1;
    setRefreshError(null);
    setUpdating(false);
    setState((current) => {
      if (typeof next === 'function') {
        if (current.status !== 'ready') return current;
        return ready((next as (value: T) => T)(current.data));
      }
      return ready(next);
    });
  }, []);

  const reset = useCallback(() => {
    setRefreshError(null);
    setState(LOADING);
  }, []);

  return { state, refreshError, updating, retry, setData, reset };
}
