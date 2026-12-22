import { useCallback, useEffect, useRef, useState } from 'react';

/**
 * Calm-at-rest, hover-triggered animation runner (ADR 0194).
 *
 * Illustrations stay crisp and still at rest. Hovering (or pressing Replay in a
 * spotlight modal) adds `.is-playing` for one smooth cycle (`durationMs`), and
 * locks re-entry until the cycle finishes so cursor nudges never snap an
 * animation mid-flight. Respects `prefers-reduced-motion: reduce`.
 */
export function useReplayOnHover(durationMs: number, autoPlay = false) {
  const [playing, setPlaying] = useState(false);
  const [runId, setRunId] = useState(0);
  const lockRef = useRef(false);
  const timerRef = useRef<number | null>(null);
  const rafRef = useRef<number | null>(null);

  const reducedMotion = () =>
    typeof window !== 'undefined'
    && typeof window.matchMedia === 'function'
    && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  const clearTimers = useCallback(() => {
    if (timerRef.current !== null) {
      window.clearTimeout(timerRef.current);
      timerRef.current = null;
    }
    if (rafRef.current !== null) {
      window.cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
  }, []);

  const trigger = useCallback((force = false) => {
    if (reducedMotion()) return;
    if (lockRef.current && !force) return;
    clearTimers();
    lockRef.current = true;
    setPlaying(false);
    rafRef.current = window.requestAnimationFrame(() => {
      rafRef.current = window.requestAnimationFrame(() => {
        setRunId((n) => n + 1);
        setPlaying(true);
        timerRef.current = window.setTimeout(() => {
          lockRef.current = false;
          timerRef.current = null;
        }, durationMs);
      });
    });
  }, [clearTimers, durationMs]);

  useEffect(() => {
    if (autoPlay) trigger(true);
    return () => {
      clearTimers();
      lockRef.current = false;
    };
  }, [autoPlay, clearTimers, trigger]);

  const onMouseEnter = useCallback(() => trigger(false), [trigger]);
  const replay = useCallback(() => trigger(true), [trigger]);

  return { playing, runId, onMouseEnter, replay };
}
