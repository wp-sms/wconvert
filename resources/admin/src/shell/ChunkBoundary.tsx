import { Component, type ReactNode } from 'react';
import { __ } from '@wordpress/i18n';
import { Button } from '../components/ui/button';
import { Region, RegionErrorState } from './Region';

/**
 * Distinguishes a failed dynamic chunk/module import from a runtime render error.
 * Reinstalling the plugin only applies when a built chunk is genuinely missing;
 * a runtime/data exception must not send the merchant to reinstall.
 */
export function isChunkLoadError(error: unknown, seen = new Set<unknown>()): boolean {
  if (!error || typeof error !== 'object' || seen.has(error)) return false;
  seen.add(error);
  const name = 'name' in error && typeof error.name === 'string' ? error.name : '';
  const message = 'message' in error && typeof error.message === 'string' ? error.message : '';
  if (name === 'ChunkLoadError') return true;
  if (/Failed to fetch dynamically imported module|Importing a module script failed|error loading dynamically imported module|Unable to preload CSS|Loading (?:CSS )?chunk\b/i.test(message)) {
    return true;
  }
  return 'cause' in error && isChunkLoadError(error.cause, seen);
}

/**
 * The chunk that never came (#363), plus scoped recovery for unexpected render
 * errors. A missing or partly copied chunk — the builder's, a section's, a
 * design's — rejects its import, and without this the screen went blank with
 * the reason only in the console. A browser remembers a failed module for the
 * life of the page, so chunk errors ask for a reload or reinstall; runtime
 * render errors offer Reload without blaming missing plugin files.
 *
 * `way` is the way out. The builder draws its own back link, so it brings one;
 * creation's sits above it in {@see App} and still works. A section sits inside
 * the frame and needs neither; a page that draws its own frame, as the occasion
 * page does, passes `frame` to keep the nav around the message. Decoration —
 * a design thumbnail — passes `failed`, its own stand-in, and no message.
 *
 * Around the builder (`builder/lazy.tsx`), every lazy section (`sections.tsx`)
 * and Campaigns, whose thumbnails are a chunk: a tab left open across an
 * update that deleted a file says what happened instead of going blank.
 */
export class ChunkBoundary extends Component<
  { children: ReactNode; way?: ReactNode; frame?: (content: ReactNode) => ReactNode; failed?: ReactNode },
  { failed: boolean; chunkFailure: boolean }
> {
  state = { failed: false, chunkFailure: false };

  static getDerivedStateFromError(error: unknown): { failed: boolean; chunkFailure: boolean } {
    return { failed: true, chunkFailure: isChunkLoadError(error) };
  }

  render() {
    if (!this.state.failed) return this.props.children;
    // Decoration that failed (a thumbnail) brings its own stand-in; the page around it stays.
    if (this.props.failed !== undefined) return this.props.failed;
    const failed = <Region>
      {this.state.chunkFailure ? (
        <RegionErrorState
          message={__('Part of WConvert didn’t load.', 'wconvert')}
          hint={__('Reload the page. If it keeps happening, reinstall the plugin.', 'wconvert')}
        />
      ) : (
        <RegionErrorState
          message={__('Something went wrong displaying this screen.', 'wconvert')}
          hint={__('Reload the page. Your site and other campaigns are unaffected.', 'wconvert')}
          action={
            <Button type="button" variant="outline" onClick={() => window.location.reload()}>
              {__('Reload page', 'wconvert')}
            </Button>
          }
        />
      )}
    </Region>;
    if (this.props.frame) return this.props.frame(failed);
    // The builder's own frame, so the way out sits where the skeleton put it.
    return this.props.way === undefined ? failed : <div className="wconvert-builder-skeleton">
      <div className="wconvert-builder-skeleton__header">{this.props.way}</div>
      <div className="p-6">{failed}</div>
    </div>;
  }
}
