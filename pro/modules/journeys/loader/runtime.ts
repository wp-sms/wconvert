import { notifyCampaign } from '@loader/events';
import type { Mounted } from '@renderer/mount';
import type { TemplateTree } from '@renderer/types';
import { isResultFirst } from '@loader/journey-mode';
import type { OptinControls, PayloadEntry } from '@loader/types';
import type { registerJourneyRenderer } from '@renderer/render';
import type { registerJourneyStyles } from '@renderer/css';
import { bindJourney } from './journey';
import { registerPremiumJourneyRendererWith } from './render-core';
import { registerQuizProducts } from '../../cart-recovery/loader/result-products';

export interface JourneyRuntimeHost {
  registerJourneyRenderer: typeof registerJourneyRenderer;
  registerJourneyStyles: typeof registerJourneyStyles;
}

declare global {
  interface Window {
    __wcvJourneysInit?: (host: JourneyRuntimeHost) => void;
    __wcvJourneysCapture?: (mounted: Mounted, entry: PayloadEntry, controls: OptinControls) => void;
    __wcvJourneysResultFirst?: (tree: TemplateTree | null | undefined) => boolean;
  }
}

window.__wcvJourneysInit = (host) => {
  registerPremiumJourneyRendererWith(host.registerJourneyRenderer, host.registerJourneyStyles);
  registerQuizProducts();
};

window.__wcvJourneysResultFirst = isResultFirst;

window.__wcvJourneysCapture = (mounted, entry, controls) => {
  bindJourney(mounted, entry, {
    onLeadAccepted: () => notifyCampaign(entry, 'capture'),
    onCaptured: () => controls.convert(),
    onCompleted: () => controls.convert(),
    onDismiss: () => controls.dismiss(),
  });
};

window.dispatchEvent(new Event('wconvert:journeys-ready'));
