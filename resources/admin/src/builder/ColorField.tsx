import { Suspense, createContext, lazy, startTransition, useCallback, useContext, useId, type CSSProperties } from 'react';
import { useDirection } from '../hooks/useDirection';
import { __, sprintf } from '@wordpress/i18n';
import { Popover, PopoverContent, PopoverTrigger } from '../components/ui/popover';

const RgbaStringColorPicker = lazy(() =>
  import('react-colorful').then((module) => ({ default: module.RgbaStringColorPicker })),
);
import { StyleValueInput } from './StyleValueInput';
import { colorName } from './colorName';
import { cssOnlyNote, useAdvanced } from './advanced';
import { resolvedToken } from './panel';
import type { Tokens } from '@renderer/types';

/**
 * The colors the design already uses, offered first in every color popover
 * (ADR 0136): most color changes are "make this the button color", and a
 * merchant should not have to find that by dragging a picker.
 */
export const DesignColors = createContext<readonly string[]>([]);

/** The design's own colors, resolved, in the order its palette lists them. */
export const designColorsOf = (tokens: Tokens): readonly string[] =>
  ['bg', 'fg', 'muted', 'accent', 'accent-fg', 'border', 'input-bg'].map(token => resolvedToken(tokens, token));

/** Convert hex including alpha for the RGBA picker; opening never writes a value. */
export function rgbaForPicker(value: string): string | null {
  const hex = value.trim().match(/^#([0-9a-f]{3,4}|[0-9a-f]{6}|[0-9a-f]{8})$/i)?.[1];
  if (!hex) {
    const match = value.trim().match(/^rgba?\(([^()]+)\)$/i);
    const parts = match?.[1].trim().split(/[\s,/]+/) ?? [];
    if (parts.length < 3 || parts.length > 4 || parts.some(part => !/^-?(?:\d*\.)?\d+%?$/.test(part))) return null;
    const channel = (part: string, maximum: number) => Math.min(maximum, Math.max(0, parseFloat(part) * (part.endsWith('%') ? maximum / 100 : 1)));
    const [r, g, b] = parts.slice(0, 3).map(part => Math.round(channel(part, 255)));
    const a = parts[3] ? Math.round(channel(parts[3], 1) * 1000) / 1000 : 1;
    return `rgba(${r}, ${g}, ${b}, ${a})`;
  }
  const full = hex.length < 5 ? [...hex].map(c => c + c).join('') : hex;
  const [r, g, b] = [0, 2, 4].map(i => parseInt(full.slice(i, i + 2), 16));
  const a = full.length === 8 ? Math.round(parseInt(full.slice(6), 16) / 255 * 1000) / 1000 : 1;
  return `rgba(${r}, ${g}, ${b}, ${a})`;
}

export function ColorField({
  label,
  fallback,
  value,
  paint = (shown: string) => shown,
  clearable = false,
  open,
  onOpenChange,
  onChange,
}: {
  label: string;
  fallback: string;
  value: string;
  /** What the swatch and picker show for a value: a design-colour reference, resolved. */
  paint?: (shown: string) => string;
  /** Offers None, which writes `transparent` (ADR 0159). */
  clearable?: boolean;
  /**
   * **Controlled, and the panel is what holds it** — so the effect in
   * {@see Tokens} can close it when `<Activity>` hides the tab. An uncontrolled
   * Radix popover portals to `document.body` and survives its own tab being
   * hidden, which is how a color picker came to sit over the Content tab.
   */
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onChange: (value: string) => void;
}) {
  // Empty means "whatever the design says", so the swatch and the picker both
  // open on the design's own value while the STORED value stays empty.
  const direction = useDirection();
  const shown = value === '' ? fallback : value;
  const painted = paint(shown);
  const pickerColor = rgbaForPicker(painted);
  const clear = pickerColor?.endsWith(', 0)') === true;
  // The plain view names the color; the hex is Advanced's (ADR 0135).
  const advanced = useAdvanced();
  const designColors = useContext(DesignColors).filter((color, at, all) => all.indexOf(color) === at);
  const choice = useId();
  // Mark high-frequency color-picker drags as interruptible transitions so
  // React 19 keeps pointer interactions smooth while still delivering every
  // change synchronously for keyboard steps and history coalescing.
  const onPickerChange = useCallback((next: string) => {
    startTransition(() => onChange(next));
  }, [onChange]);

  return (
    <Popover open={open} onOpenChange={onOpenChange}>
      <PopoverTrigger asChild>
        <button type="button" className="wconvert-swatch">
          {/*
            The color arrives as a custom property rather than as
            `background`, because the chip paints a chequerboard underneath —
            a translucent backdrop has to READ as translucent, and the
            shorthand would wipe the pattern it shows through.
          */}
          <span
            aria-hidden="true"
            className="wconvert-swatch__chip"
            style={{ '--wconvert-chip': painted } as CSSProperties}
          />
          <span className="wconvert-swatch__text">
            <span className="wconvert-swatch__name">{label}</span>
            <span className="wconvert-swatch__value" data-code={advanced || undefined}>{advanced ? shown : clear ? __('None', 'wconvert') : colorName(painted)}</span>
          </span>
          <span className="sr-only">
            {sprintf(
              /* translators: %s: what the color is for, e.g. “Background”. */
              __('Choose a color for %s', 'wconvert'),
              label,
            )}
          </span>
        </button>
      </PopoverTrigger>
      <PopoverContent align="end" side={direction === 'rtl' ? 'right' : 'left'} collisionPadding={12} className="wconvert-color-popover" onEscapeKeyDown={(event) => {
        // Radix handles Escape during capture, before the input can cancel its draft.
        if (event.target instanceof HTMLInputElement && event.target.dataset.styleValuePending === 'true') event.preventDefault();
      }}>
        <div className="wconvert-color-picker">
          <strong>{label}</strong>
          {designColors.length > 0 && <div className="wconvert-color-picker__design" role="group" aria-label={__('This design’s colors', 'wconvert')}>
            <span aria-hidden="true">{__('This design’s colors', 'wconvert')}</span>
            {/* One name with None below, so they are one set; none checked is a color typed or picked by hand (GUIDELINES §7). */}
            <div>{designColors.map(color => <label key={color} className="wconvert-color-picker__dot" title={colorName(color)} style={{ '--wconvert-chip': color } as CSSProperties}>
              <input type="radio" className="sr-only" name={choice} aria-label={colorName(color)} checked={color.toLowerCase() === painted.toLowerCase()} onChange={() => onChange(color)} />
            </label>)}</div>
          </div>}
          {clearable && <label className="wconvert-color-picker__none">
            <input type="radio" className="sr-only" name={choice} checked={clear} onChange={() => onChange('transparent')} />
            {__('None', 'wconvert')}
          </label>}
          {pickerColor !== null ? (
            <Suspense fallback={<div className="react-colorful" aria-hidden="true" />}>
              <RgbaStringColorPicker color={pickerColor} onChange={onPickerChange} />
            </Suspense>
          )
            : <p>{advanced ? __('Use a hex or RGB color to get the picker.', 'wconvert') : cssOnlyNote()}</p>}

          {/*
            The exact value is Advanced's (ADR 0135), named for the TOKEN
            rather than "Value", because a popover announcing "Value, edit
            text" tells a screen-reader user the value of what.
          */}
          {advanced && <label className="wconvert-slot__key">
            {sprintf(
              /* translators: %s: what the color is for, e.g. “Background”. */
              __('%s value', 'wconvert'),
              label,
            )}
            <StyleValueInput type="text" className="regular-text" placeholder={fallback}
              value={shown} onCommit={onChange} />
          </label>}

          {/*
            The way back to the design's own color is {@see Reset}, in the
            row beside the swatch rather than a click deep inside the picker
            — which is what makes "what have I actually changed?" answerable
            by looking rather than by opening fifteen popovers.
          */}
        </div>
      </PopoverContent>
    </Popover>
  );
}
