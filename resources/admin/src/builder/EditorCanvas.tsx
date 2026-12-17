import { memo, useDeferredValue, useMemo, useState, type ReactNode } from 'react';
import { __ } from '@wordpress/i18n';
import { MousePointer2, X } from 'lucide-react';
import { OptionStrip } from '../shell/OptionStrip';
import { InfoTip } from '../shell/InfoTip';
import { DesignStage } from '../stage/DesignStage';
import { resolvedPlacement } from './PlacementControl';
import { resolvedToken } from './panel';
import type { SlotKey } from './slots';
import type { Template } from '@renderer/types';
import { NativeSelect } from '../components/ui/native-select';

export type PreviewWidth = 'own' | 'narrow';
export function MobileAppearanceNote() {
  return <InfoTip label={__('About mobile editing', 'wconvert')}>{__('Editing mobile appearance. Text and blocks are shared across sizes.', 'wconvert')}</InfoTip>;
}

export function DeviceControls({
  width,
  onChange,
}: {
  width: PreviewWidth;
  onChange: (width: PreviewWidth) => void;
}) {
  return (
    // The same strip the template picker's preview and Preview & test use (§7).
    <div className="wconvert-device-controls"><OptionStrip label={__('Preview size', 'wconvert')} value={width === 'narrow' ? 'mobile' : 'desktop'}
      options={[{ value: 'desktop', label: __('Desktop', 'wconvert') }, { value: 'mobile', label: __('Mobile', 'wconvert') }]}
      onChange={value => onChange(value === 'mobile' ? 'narrow' : 'own')} />
      {width === 'narrow' && <MobileAppearanceNote />}</div>
  );
}

export const EditorCanvas = memo(function EditorCanvas({
  template,
  step,
  width,
  selected,
  onSelect,
  displayType,
  placement,
  screen,
  tools,
  view,
  hint,
  onStage,
}: {
  template: Template;
  step: number;
  width: PreviewWidth;
  selected: SlotKey | null;
  onSelect: (key: SlotKey) => void;
  displayType: string;
  placement?: unknown;
  screen?: { label: string; content: ReactNode; controls?: ReactNode; inFlow?: boolean };
  /** Desktop/Mobile, in the middle of the bar: one bar for the canvas (ADR 0134). */
  tools?: ReactNode;
  /** Full screen, grouped with the zoom at the end: both change how the canvas is viewed, not what is on it. */
  view?: ReactNode;
  /** "Click anything on the popup to edit it": what the bar says while the design is the thing on screen. */
  hint?: string;
  /** A click on the empty stage around the design: the Edit tab opens the Look. */
  onStage?: () => void;
}) {
  const [zoom, setZoom] = useState<'fit' | 'actual'>('fit');
  const [scale, setScale] = useState(1);
  const [message, setMessage] = useState('');
  // Keep typing responsive while Shadow DOM preview remounts catch up.
  const deferredTemplate = useDeferredValue(template);
  const shown = Math.min(step, Math.max(deferredTemplate.tree.steps.length - 1, 0));
  const stageSource = useMemo(() => ({ live: { template: deferredTemplate } }), [deferredTemplate]);
  const stagePlacement = useMemo(() => resolvedPlacement(displayType, placement), [displayType, placement]);
  const closeStyle = useMemo(() => closeLook(deferredTemplate.tokens), [deferredTemplate.tokens]);
  return (
    <section className="wconvert-canvas" data-width={width} aria-label={__('Design canvas', 'wconvert')}>
      <div className="wconvert-canvas__bar">
        {screen?.label ? <span>{screen.label}</span> : hint ? <span className="wconvert-canvas__hint-line"><MousePointer2 aria-hidden="true" />{hint}</span> : <span>{deferredTemplate.tree.steps[shown]?.name}</span>}
        {tools}
        <div className="wconvert-canvas__view wconvert-toolbar">
          {view}
          <label>
            <span className="sr-only">{__('Canvas zoom', 'wconvert')}</span>
            <NativeSelect className="text-note" value={zoom} onChange={(event) => setZoom(event.target.value === 'actual' ? 'actual' : 'fit')}>
              <option value="fit">
                {__('Fit', 'wconvert')} · {Math.round(scale * 100)}%
              </option>
              <option value="actual">100%</option>
            </NativeSelect>
          </label>
        </div>
      </div>
      {screen?.controls}
      {/* The canvas is the stage at its canvas size, capped at 1× (ADR 0170). */}
      <div className="wconvert-canvas__stage">
        <DesignStage
          size="canvas"
          displayType={displayType}
          device={width === 'narrow' ? 'mobile' : 'desktop'}
          zoom={zoom}
          step={shown}
          placement={stagePlacement}
          source={stageSource}
          selected={selected}
          onSelect={onSelect}
          inFlow={screen?.inFlow}
          onScale={setScale}
          onStage={onStage}
          chrome={displayType !== 'inline' && (
            <button
              type="button"
              className="wconvert-canvas__close"
              // Drawn in the design's own close colours and shape (ADR 0159),
              // so a change in the Look's Close button section shows here.
              style={closeStyle}
              aria-label={__('Close preview', 'wconvert')}
              onClick={() => setMessage(__('Visitors can always close this campaign.', 'wconvert'))}
            >
              <X aria-hidden="true" />
            </button>
          )}
        >
          {screen?.content}
        </DesignStage>
      </div>
      <div className="wconvert-canvas__hint" role="status">
        {message || (screen ? __('Preview mode', 'wconvert') : hint ? null : (
          <>
            <MousePointer2 aria-hidden="true" />
            {__('Click an element to edit it', 'wconvert')}
          </>
        ))}
      </div>
    </section>
  );
});

/** The design's own close colours and shape, resolved as the renderer draws them. */
function closeLook(tokens: Template['tokens']) {
  const look = (part: string) => resolvedToken(tokens, `close-${part}`);

  return { color: look('fg'), background: look('bg'), border: `1px solid ${look('border')}`, borderRadius: look('radius') };
}
