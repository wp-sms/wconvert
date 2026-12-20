import { useCallback, useEffect, useRef, useState } from 'react';
import { messageOf } from '../shell/loadable';
import { pickerData, saveOccasions, savePreferences, type PickerData, type PickerPreferences, type Occasion } from './api';
import { msUntilNextSiteDay, siteDay } from './model';

/** Stale reads cannot overwrite a save. Errors preserve the usable local library. */
export function usePicker(active = true) {
  const [data, setData] = useState<PickerData | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const operation = useRef(0); const mounted = useRef(false); const writing = useRef(false);
  const clock = useRef<{ server: number; received: number; timezone: string; offset: number } | null>(null);
  const reload = useCallback(async () => {
    if (writing.current) return;
    const request = ++operation.current;
    try { const result = await pickerData(); if (mounted.current && request === operation.current) {
      clock.current = result.server_time === undefined ? null : { server: result.server_time * 1000, received: performance.now(), timezone: result.timezone, offset: result.timezone_offset ?? 0 };
      setData(result); setError(null);
    } }
    catch (cause) { if (mounted.current && request === operation.current) setError(messageOf(cause)); }
  }, []);
  const syncToday = useCallback(() => {
    const value = clock.current;
    if (!value || document.visibilityState !== 'visible') return;
    const today = siteDay(value.server + performance.now() - value.received, value.timezone, value.offset);
    setData(previous => previous && previous.today !== today ? { ...previous, today } : previous);
  }, []);
  useEffect(() => {
    mounted.current = true;
    const generation = operation;
    if (!active) return () => { mounted.current = false; generation.current++; };
    void reload();
    const resume = () => {
      if (document.visibilityState !== 'visible') return;
      syncToday();
      void reload();
    };
    document.addEventListener('visibilitychange', resume);
    return () => { mounted.current = false; generation.current++; document.removeEventListener('visibilitychange', resume); };
  }, [active, reload, syncToday]);
  const currentToday = data?.today;
  useEffect(() => {
    if (!active || currentToday === undefined || !clock.current) return;
    let timer: number | undefined;
    // No remote refresh. Schedule one wake at site midnight instead of polling.
    const schedule = () => {
      const value = clock.current;
      if (!value) return;
      const now = value.server + performance.now() - value.received;
      const delay = msUntilNextSiteDay(now, value.timezone, value.offset);
      timer = window.setTimeout(() => {
        syncToday();
        schedule();
      }, delay);
    };
    schedule();
    return () => { if (timer !== undefined) window.clearTimeout(timer); };
  }, [active, currentToday, syncToday]);
  const preferences = async (next: PickerPreferences) => {
    if (writing.current) return;
    writing.current = true; const request = ++operation.current; setSaving(true); setError(null);
    try { const result = await savePreferences(next); if (mounted.current && request === operation.current) setData(value => value && ({ ...value, preferences: result })); }
    catch (cause) { if (mounted.current && request === operation.current) setError(messageOf(cause)); return false; }
    finally { writing.current = false; if (mounted.current) setSaving(false); }
  };
  const occasions = async (items: Occasion[]) => {
    if (writing.current || !data) return;
    writing.current = true; const request = ++operation.current; setSaving(true); setError(null);
    try { const result = await saveOccasions({ ...data.occasions, items }); if (mounted.current && request === operation.current) setData(value => value && ({ ...value, occasions: result })); return true; }
    catch (cause) { if (mounted.current && request === operation.current) setError(messageOf(cause)); return false; }
    finally { writing.current = false; if (mounted.current) setSaving(false); }
  };
  const toggleSaved = (key: string) => {
    if (!data) return;
    const saved = data.preferences.saved.includes(key) ? data.preferences.saved.filter(id => id !== key) : [...data.preferences.saved, key];
    void preferences({ ...data.preferences, saved });
  };
  return { data, error, saving, reload, preferences, occasions, toggleSaved };
}
