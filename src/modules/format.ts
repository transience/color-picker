import { addAlphaToHex, convertCSS, formatCSS, parseCSS } from 'colorizr';

import type { ColorFormat, ColorMode } from '../types';

const NARROW_FORMATS: ReadonlySet<ColorFormat> = new Set(['hex', 'hsl', 'rgb']);

/**
 * Format `color` in the target `format`. Use `alpha` to emit a value with
 * alpha (for hex this yields 8-digit hex; for other formats the
 * `formatCSS`/`alpha` option is used). Omit `alpha` or pass `1` for an opaque
 * result. `precision` forwards to `formatCSS` (minimum 1; no-op for hex).
 *
 * `'auto'` is NOT a valid format here — resolve it via `resolveDisplayFormat`
 * or `resolveOutputFormat` first.
 */
export function formatColor(
  color: string,
  format: Exclude<ColorFormat, 'auto'>,
  alpha?: number,
  precision?: number,
): string {
  // An explicit 1 removes any alpha the input carries; colorizr keeps it otherwise.
  const outputAlpha = alpha !== undefined && alpha < 1 ? alpha : 1;

  if (format === 'hex') {
    return addAlphaToHex(convertCSS(color, 'hex'), outputAlpha);
  }

  const model = parseCSS(color, format);

  return formatCSS(model, {
    format,
    alpha: outputAlpha,
    // formatCSS only accepts integers of 1 or more
    precision: precision === undefined ? undefined : Math.max(1, Math.trunc(precision) || 1),
  });
}

/**
 * True when the format is sRGB-bound and can't represent wide-gamut colors
 * without clipping.
 */
export function isNarrowFormat(format: ColorFormat): boolean {
  return NARROW_FORMATS.has(format);
}

/**
 * Resolve a `displayFormat` of `'auto'` against the current `mode`. Any other
 * value passes through unchanged.
 */
export function resolveDisplayFormat(
  displayFormat: ColorFormat,
  mode: ColorMode,
): Exclude<ColorFormat, 'auto'> {
  if (displayFormat !== 'auto') {
    return displayFormat;
  }

  return mode === 'oklch' ? 'oklch' : 'hex';
}

/**
 * Resolve an `outputFormat` of `'auto'` against the current `mode`
 * (`'oklch'` → `'oklch'`, otherwise `'hex'`). Display format is
 * intentionally not consulted — display is visual only.
 */
export function resolveOutputFormat(
  outputFormat: ColorFormat,
  mode: ColorMode,
): Exclude<ColorFormat, 'auto'> {
  if (outputFormat !== 'auto') {
    return outputFormat;
  }

  return mode === 'oklch' ? 'oklch' : 'hex';
}
