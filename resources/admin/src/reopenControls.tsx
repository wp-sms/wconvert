import { Suspense, type ComponentType } from 'react';
import { __ } from '@wordpress/i18n';
import type { Template } from '@renderer/types';
import { ChunkBoundary } from './shell/ChunkBoundary';
import { RegionSkeleton } from './shell/RegionSkeleton';

export interface ReopenProps {
  value: unknown;
  template: Template;
  onChange(value: unknown): void;
}
export interface ReopenPreviewProps {
  value: unknown;
  template: Template;
  mobile: boolean;
  onReopen(): void;
}
export const reopenControls: {
  component?: ComponentType<ReopenProps>;
  preview?: ComponentType<ReopenPreviewProps>;
} = {};

export function ReopenPreview(props: ReopenPreviewProps) {
  const Preview = reopenControls.preview;
  return Preview ? <ChunkBoundary failed={null}><Suspense fallback={null}><Preview {...props} /></Suspense></ChunkBoundary> : null;
}

export function ReopenSettings(props: ReopenProps) {
  const Control = reopenControls.component;
  // The named skeleton every region loads with (ADR 0131), not a bare line.
  return Control ? <ChunkBoundary><Suspense fallback={<RegionSkeleton label={__('Reopen settings', 'wconvert')} lines={2} />}><Control {...props} /></Suspense></ChunkBoundary> : (
    // Reached only where the module that draws the button is absent, so it
    // speaks only about a saved setting and sells nothing (ADR 0116).
    props.value ? <p>{__('A reopen button is saved, but isn’t shown on this site.', 'wconvert')}</p> : null
  );
}
