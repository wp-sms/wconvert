import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import apiFetch from '@wordpress/api-fetch';
import { __ } from '@wordpress/i18n';
import { LineSkeleton } from '../shell/LineSkeleton';
import { TryAgain } from '../shell/Region';

// Gallery previews have no campaign. Keep their sample stable across renders.
const SAMPLE = Date.now() + (2 * 24 + 14) * 60 * 60 * 1000;
type Deadline = { mode: 'sample' | 'live' | 'loading' | 'error'; deadline?: number; retry?: () => void };
const PreviewDeadline = createContext<Deadline>({ mode: 'sample', deadline: SAMPLE });

/** Resolve once per campaign edit, shared by canvas, flow cards and Preview & test.
 * PHP owns wall-time conversion, including ambiguous daylight-saving hours.
 */
export function CampaignPreviewDeadline({ endsAt, children }: { endsAt?: string; children: ReactNode }) {
  const wallTime = endsAt?.trim() ?? '';
  const [resolved, setResolved] = useState<{ wallTime: string; value: Deadline }>();
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    if (!wallTime) return;
    const controller = new AbortController();
    let active = true;
    apiFetch<{ ends_at: number | null }>({ path: `/wconvert/v1/schedule/resolve?ends_at=${encodeURIComponent(wallTime)}`, signal: controller.signal })
      .then(value => {
        if (active) setResolved({ wallTime, value: typeof value.ends_at === 'number' && Number.isFinite(value.ends_at)
          ? { mode: 'live', deadline: value.ends_at } : { mode: 'error' } });
      })
      .catch(() => { if (active) setResolved({ wallTime, value: { mode: 'error' } }); });
    return () => { active = false; controller.abort(); };
  }, [wallTime, attempt]);
  const retry = useCallback(() => { setResolved(undefined); setAttempt(current => current + 1); }, []);
  const value: Deadline = !wallTime ? { mode: 'sample', deadline: SAMPLE }
    : resolved?.wallTime === wallTime ? resolved.value : { mode: 'loading' };
  const contextValue = useMemo<Deadline>(
    () => ({ mode: value.mode, deadline: value.deadline, retry }),
    [value.mode, value.deadline, retry],
  );
  return <PreviewDeadline.Provider value={contextValue}>
    {value.mode === 'error' && <PreviewDeadlineStatus />}
    {children}
  </PreviewDeadline.Provider>;
}

export function usePreviewDeadline(): Deadline { return useContext(PreviewDeadline); }

export function PreviewDeadlineNote() {
  const { mode } = usePreviewDeadline();
  if (mode === 'loading') return <div className="wconvert-panel-hint"><LineSkeleton status={__('Updating countdown…', 'wconvert')} /></div>;
  return <p className="wconvert-panel-hint">{mode === 'sample'
    ? __('Sample countdown. Set an end date to preview the actual time remaining.', 'wconvert')
      : mode === 'error' ? __('Countdown unavailable until the deadline can be loaded.', 'wconvert')
        : __('The preview counts down to this campaign’s end date.', 'wconvert')}</p>;
}


/** Also rendered inside Preview & test, where the parent page is inert. */
export function PreviewDeadlineStatus() {
  const { mode, retry } = usePreviewDeadline();
  // Words only: nothing stands here once the deadline lands, so a bar would be a row that vanishes.
  if (mode === 'loading') return <p role="status" className="sr-only">{__('Loading countdown deadline…', 'wconvert')}</p>;
  if (mode !== 'error') return null;
  return <div role="alert" className="wconvert-panel-warn">
    <span>{__('Could not load the countdown deadline. Check the date and your connection.', 'wconvert')}</span>
    {retry && <TryAgain onClick={retry} />}
  </div>;
}
