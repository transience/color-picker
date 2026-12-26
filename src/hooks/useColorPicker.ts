import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { convertCSS, formatCSS, parseCSS } from 'colorizr';

import { DEFAULT_COLOR, DEFAULT_MODES } from '~/constants';
import { isGrayOklch } from '~/modules/channels';
import {
  clampOklchToP3,
  colorToHsv,
  hsvHueToOklchHue,
  hsvToHex,
  isGrayHsv,
  isOklchInSRGB,
  oklchHueToSrgbHsvHue,
  parseAlpha,
  preserveHsvHue,
  preserveOklchHue,
} from '~/modules/colorSpace';
import {
  formatColor,
  isNarrowFormat,
  resolveDisplayFormat,
  resolveOutputFormat,
} from '~/modules/format';
import { mergeProps } from '~/modules/helpers';

import type {
  ColorFormat,
  ColorMode,
  ColorPickerProps,
  HSV,
  OklchColor,
  UseColorPickerReturn,
} from '~/types';

import useInteractionAttribute from './useInteractionAttribute';

export const defaultProps = {
  defaultMode: 'oklch',
  displayFormat: 'auto',
  modes: DEFAULT_MODES,
  outputFormat: 'auto',
  showAlpha: false,
  showColorInput: true,
  showEyeDropper: true,
  showGlobalHue: false,
  showInputs: true,
  showModeSelector: true,
  showPanel: true,
  showSettings: false,
  showSliders: true,
  showSRGBBoundary: true,
  showSwatch: true,
} satisfies ColorPickerProps;

// A gray carries no hue, so the other space keeps its previous hue, unless
// this commit changed the hue: then it's mapped across.
function hsvToOklch(value: HSV, previous: { hsv: HSV; oklch: OklchColor }): OklchColor {
  const next = preserveOklchHue(clampOklchToP3(parseCSS(hsvToHex(value), 'oklch')), previous.oklch);

  return isGrayHsv(value) && value.h !== previous.hsv.h
    ? { ...next, h: hsvHueToOklchHue(value.h) }
    : next;
}

function oklchToHsv(value: OklchColor, previous: { hsv: HSV; oklch: OklchColor }): HSV {
  const next = preserveHsvHue(colorToHsv(formatCSS(value, { format: 'oklch' })), previous.hsv);

  return isGrayOklch(value) && value.h !== previous.oklch.h
    ? { ...next, h: oklchHueToSrgbHsvHue(value.h) }
    : next;
}

export default function useColorPicker(props: ColorPickerProps): UseColorPickerReturn {
  // Detect controlled-ness from raw props (before mergeProps fills defaults).
  // When a format prop is passed, it owns the value; the settings radio is
  // disabled and internal state is ignored.
  const isOutputFormatControlled = props.outputFormat !== undefined;
  const isDisplayFormatControlled = props.displayFormat !== undefined;

  // `merged` is a new object every render because React hands the component a
  // fresh `props` ref per render. Wrapping in useMemo with [props] would invalidate
  // every render — fake stability. Derived memos below depend on primitives extracted
  // from `merged`, which React compares by value, so those memos are real.
  const merged = mergeProps(defaultProps, props);
  const {
    color,
    defaultMode,
    displayFormat: displayFormatProp,
    onChange,
    onChangeEnd,
    onChangeMode,
    onChangeStart,
    outputFormat: outputFormatProp,
    precision,
    showAlpha,
  } = merged;

  const initialColor = color ?? DEFAULT_COLOR;

  const [alpha, setAlpha] = useState<number>(() => (showAlpha ? parseAlpha(initialColor) : 1));
  const [displayFormatState, setDisplayFormatState] = useState<ColorFormat>(displayFormatProp);
  const [hsv, setHsv] = useState<HSV>(() =>
    colorToHsv(formatCSS(clampOklchToP3(parseCSS(initialColor, 'oklch')), { format: 'oklch' })),
  );
  const [mode, setMode] = useState<ColorMode>(defaultMode);
  const [oklch, setOklch] = useState<OklchColor>(() =>
    clampOklchToP3(parseCSS(initialColor, 'oklch')),
  );
  const [outputFormatState, setOutputFormatState] = useState<ColorFormat>(outputFormatProp);
  const rootRef = useInteractionAttribute();

  const displayFormat = isDisplayFormatControlled ? displayFormatProp : displayFormatState;
  const outputFormat = isOutputFormatControlled ? outputFormatProp : outputFormatState;

  const lastEmittedRef = useRef(initialColor);
  const mountedRef = useRef(false);

  const alphaRef = useRef(alpha);
  const displayFormatRef = useRef(displayFormat);
  const hsvRef = useRef(hsv);
  const modeRef = useRef(mode);
  const oklchRef = useRef(oklch);
  const onChangeRef = useRef(onChange);
  const onChangeEndRef = useRef(onChangeEnd);
  const onChangeModeRef = useRef(onChangeMode);
  const onChangeStartRef = useRef(onChangeStart);
  const outputFormatRef = useRef(outputFormat);
  const precisionRef = useRef(precision);
  const showAlphaRef = useRef(showAlpha);

  alphaRef.current = alpha;
  displayFormatRef.current = displayFormat;
  hsvRef.current = hsv;
  modeRef.current = mode;
  oklchRef.current = oklch;
  onChangeRef.current = onChange;
  onChangeEndRef.current = onChangeEnd;
  onChangeModeRef.current = onChangeMode;
  onChangeStartRef.current = onChangeStart;
  outputFormatRef.current = outputFormat;
  precisionRef.current = precision;
  showAlphaRef.current = showAlpha;

  // Both color states are written together so switching modes never reads a
  // stale copy.
  const commitOklch = useCallback((next: OklchColor) => {
    const nextHsv = oklchToHsv(next, { hsv: hsvRef.current, oklch: oklchRef.current });

    oklchRef.current = next;
    hsvRef.current = nextHsv;
    setOklch(next);
    setHsv(nextHsv);
  }, []);

  const commitHsv = useCallback((next: HSV) => {
    const nextOklch = hsvToOklch(next, { hsv: hsvRef.current, oklch: oklchRef.current });

    hsvRef.current = next;
    oklchRef.current = nextOklch;
    setHsv(next);
    setOklch(nextOklch);
  }, []);

  const commitColor = useCallback(
    (value: string) => {
      const next = preserveOklchHue(clampOklchToP3(parseCSS(value, 'oklch')), oklchRef.current);

      commitOklch(next);

      return next;
    },
    [commitOklch],
  );

  useEffect(() => {
    if (color !== undefined && color !== lastEmittedRef.current) {
      // The parent now holds this value, so a later return to an earlier one
      // isn't mistaken for our own echo.
      lastEmittedRef.current = color;
      commitColor(color);

      if (showAlphaRef.current) {
        const nextAlpha = parseAlpha(color);

        // The re-emit effects below run before the state update lands.
        alphaRef.current = nextAlpha;
        setAlpha(nextAlpha);
      }
    }
  }, [color, commitColor]);

  const renderOutput = useCallback((oklchValue: string) => {
    const resolved = resolveOutputFormat(outputFormatRef.current, modeRef.current);
    const alphaForOutput =
      showAlphaRef.current && alphaRef.current < 1 ? alphaRef.current : undefined;

    return formatColor(oklchValue, resolved, alphaForOutput, precisionRef.current);
  }, []);

  const emit = useCallback(
    (oklchValue: string) => {
      const final = renderOutput(oklchValue);

      lastEmittedRef.current = final;
      onChangeRef.current?.(final);

      return final;
    },
    [renderOutput],
  );

  const formatCurrent = useCallback(() => {
    const oklchValue =
      modeRef.current === 'oklch'
        ? formatCSS(oklchRef.current, 'oklch')
        : convertCSS(hsvToHex(hsvRef.current), 'oklch');

    return renderOutput(oklchValue);
  }, [renderOutput]);

  const reemitIfChanged = useCallback(() => {
    const final = formatCurrent();

    if (final === lastEmittedRef.current) return;
    lastEmittedRef.current = final;
    onChangeRef.current?.(final);
  }, [formatCurrent]);

  useEffect(() => {
    if (!isOutputFormatControlled || !mountedRef.current) return;
    reemitIfChanged();
  }, [outputFormatProp, isOutputFormatControlled, reemitIfChanged]);

  useEffect(() => {
    if (!mountedRef.current) return;
    reemitIfChanged();
  }, [precision, reemitIfChanged]);

  useEffect(() => {
    if (!mountedRef.current) return;
    reemitIfChanged();
  }, [showAlpha, reemitIfChanged]);

  useEffect(() => {
    mountedRef.current = true;
  }, []);

  const handleChangeAlpha = useCallback(
    (next: number) => {
      setAlpha(next);
      alphaRef.current = next;

      const base =
        modeRef.current === 'oklch'
          ? formatCSS(oklchRef.current, 'oklch')
          : convertCSS(hsvToHex(hsvRef.current), 'oklch');

      emit(base);
    },
    [emit],
  );

  const handleChangeColorInput = useCallback(
    (value: string) => {
      const oklchValue = formatCSS(commitColor(value), { format: 'oklch' });

      if (showAlphaRef.current) {
        const nextAlpha = parseAlpha(value);

        setAlpha(nextAlpha);
        alphaRef.current = nextAlpha;
      }

      emit(oklchValue);
    },
    [commitColor, emit],
  );

  const handleChangeDisplayFormat = useCallback(
    (format: ColorFormat) => {
      if (isDisplayFormatControlled) return;
      setDisplayFormatState(format);
      displayFormatRef.current = format;
    },
    [isDisplayFormatControlled],
  );

  const handleChangeHsvHue = useCallback(
    (h: number) => {
      const next = { ...hsvRef.current, h };

      commitHsv(next);
      emit(convertCSS(hsvToHex(next), 'oklch'));
    },
    [commitHsv, emit],
  );

  const handleChangeOklchHue = useCallback(
    (h: number) => {
      const next = clampOklchToP3({ ...oklchRef.current, h });

      commitOklch(next);
      emit(formatCSS(next, 'oklch'));
    },
    [commitOklch, emit],
  );

  const handleChangeOklchPanel = useCallback(
    (l: number, c: number) => {
      const next = clampOklchToP3({ ...oklchRef.current, c, l });

      commitOklch(next);
      emit(formatCSS(next, 'oklch'));
    },
    [commitOklch, emit],
  );

  const handleChangeOutputFormat = useCallback(
    (format: ColorFormat) => {
      if (isOutputFormatControlled) return;
      setOutputFormatState(format);
      outputFormatRef.current = format;
      reemitIfChanged();
    },
    [isOutputFormatControlled, reemitIfChanged],
  );

  const handleChangeSaturationPanel = useCallback(
    (s: number, v: number) => {
      const next = { h: hsvRef.current.h, s, v };

      commitHsv(next);
      emit(convertCSS(hsvToHex(next), 'oklch'));
    },
    [commitHsv, emit],
  );

  const handleClickMode = useCallback(
    (value: ColorMode) => {
      if (value === modeRef.current) return;

      setMode(value);
      modeRef.current = value;
      onChangeModeRef.current?.(value);
      reemitIfChanged();
    },
    [reemitIfChanged],
  );

  // Invariant: child sliders/panels call this BEFORE mutating their value, so
  // `formatCurrent()` here returns the pre-interaction color. Reordering a
  // child to call `notifyStart` after `handleMove` would silently break
  // the public `onChangeStart`'s "value before any change" contract.
  const handleInteractionStart = useCallback(() => {
    if (!onChangeStartRef.current) return;
    onChangeStartRef.current(formatCurrent());
  }, [formatCurrent]);

  const handleInteractionEnd = useCallback(() => {
    if (!onChangeEndRef.current) return;
    onChangeEndRef.current(formatCurrent());
  }, [formatCurrent]);

  // Primitive derivations: un-memoized. Comparison / ternary cost is below the
  // useMemo call + dep-array overhead. React compares primitives by value in
  // downstream dep arrays, so stability is preserved.
  const isOklch = mode === 'oklch';
  const currentHue = isOklch ? oklch.h : hsv.h;
  const resolvedDisplayFormat = resolveDisplayFormat(displayFormat, mode);
  const alphaForDisplay = showAlpha && alpha < 1 ? alpha : undefined;

  // Colorizr-backed derivations: memoized — color-space conversions and gamut
  // math are worth skipping when inputs are unchanged.
  const solidColor = useMemo(
    () => (isOklch ? formatCSS(oklch, { format: 'oklch' }) : hsvToHex(hsv)),
    [isOklch, oklch, hsv],
  );
  const canonicalOklch = useMemo(
    () => (isOklch ? solidColor : convertCSS(solidColor, 'oklch')),
    [isOklch, solidColor],
  );
  const displayValue = useMemo(
    () => formatColor(canonicalOklch, resolvedDisplayFormat, alphaForDisplay, precision),
    [canonicalOklch, resolvedDisplayFormat, alphaForDisplay, precision],
  );
  // From the OKLCH state: a narrow display format and the HSV state are
  // sRGB-bound and would clip a wide-gamut color.
  const swatchColor = useMemo(
    () => formatColor(formatCSS(oklch, { format: 'oklch' }), 'oklch', alphaForDisplay),
    [oklch, alphaForDisplay],
  );
  const showGamutWarning = useMemo(
    () =>
      isOklch && isNarrowFormat(resolvedDisplayFormat) && !isOklchInSRGB(oklch.l, oklch.c, oklch.h),
    [isOklch, resolvedDisplayFormat, oklch.l, oklch.c, oklch.h],
  );

  return {
    rootRef,
    alpha,
    currentHue,
    displayFormat,
    displayValue,
    handleChangeAlpha,
    handleChangeColorInput,
    handleChangeDisplayFormat,
    handleChangeHsvHue,
    handleChangeOklchHue,
    handleChangeOklchPanel,
    handleChangeOutputFormat,
    handleChangeSaturationPanel,
    handleClickMode,
    handleInteractionEnd,
    handleInteractionStart,
    hsv,
    isOklch,
    mode,
    oklch,
    outputFormat,
    props: merged,
    showGamutWarning,
    solidColor,
    swatchColor,
  };
}
