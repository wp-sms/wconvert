import { registerJourneyRenderer } from '@renderer/render';
import { registerJourneyStyles } from '@renderer/css';
import { registerPremiumJourneyRendererWith } from './render-core';

export { registerPremiumJourneyRendererWith };

/** Called through `renderExtensions` before any boundary that draws a design resolves. */
export function registerPremiumJourneyRenderer(): void {
  registerPremiumJourneyRendererWith(registerJourneyRenderer, registerJourneyStyles);
}
