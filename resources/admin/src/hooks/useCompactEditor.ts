import { useEffect, useState } from 'react';

/** Narrow editors use drawers; resizing never hides or discards a draft. */
export function useCompactEditor(maxWidth = 1000): boolean {
  const [compact, setCompact] = useState(() => typeof window !== 'undefined' && window.innerWidth <= maxWidth);
  useEffect(() => {
    if (typeof window === 'undefined') return;
    if (typeof window.matchMedia === 'function') {
      const media = window.matchMedia(`(max-width: ${maxWidth}px)`);
      const onChange = (event: MediaQueryListEvent) => setCompact(event.matches);
      media.addEventListener('change', onChange);
      return () => media.removeEventListener('change', onChange);
    }
    const follow = () => setCompact(window.innerWidth <= maxWidth);
    window.addEventListener('resize', follow);
    return () => window.removeEventListener('resize', follow);
  }, [maxWidth]);
  return compact;
}
