import { __ } from '@wordpress/i18n';
import { Skeleton } from '../components/ui/skeleton';

/**
 * First-load skeleton while the lazy `#pro` showcase chunk downloads (ADR 0194).
 * Mirrors the hero, format stage, and 3-column module bento proportions so the
 * page settles without jumping.
 */
export function ProSkeleton() {
  return (
    <div className="grid gap-6">
      <p role="status" className="sr-only">{__('Loading showcase…', 'wconvert')}</p>
      <Skeleton aria-hidden="true" className="h-72 w-full rounded-xl" />
      <Skeleton aria-hidden="true" className="h-72 w-full rounded-lg" />
      <div aria-hidden="true" className="grid gap-4 md:grid-cols-3">
        <Skeleton className="h-60 rounded-lg" />
        <Skeleton className="h-60 rounded-lg" />
        <Skeleton className="h-60 rounded-lg" />
      </div>
    </div>
  );
}
