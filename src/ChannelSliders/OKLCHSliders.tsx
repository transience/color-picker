import { useMemo } from 'react';
import { formatCSS, getP3MaxChroma, type LCH } from 'colorizr';

import useChannelState from '~/hooks/useChannelState';
import useEmitLifecycle from '~/hooks/useEmitLifecycle';
import { deriveOklch, isGrayOklch, type OklchChannels, withHue } from '~/modules/channels';
import { clamp, resolveLabel } from '~/modules/helpers';

import GradientSlider from '../components/GradientSlider';
import NumericInput from '../components/NumericInput';
import { DEFAULT_COLOR, DEFAULT_LABELS, oklchHueGradient } from '../constants';
import type {
  ChannelsConfig,
  ColorPickerLabels,
  GradientSliderClassNames,
  NumericInputClassNames,
} from '../types';

interface OKLCHSlidersProps {
  /**
   * Per-channel toggles for `l`, `c`, and `h` (`disabled`, `hidden`).
   * The chroma slider's max range updates dynamically with the current
   * lightness/hue via `getP3MaxChroma`.
   */
  channels?: ChannelsConfig;
  /** Per-part className overrides forwarded to each channel's `GradientSlider`. */
  channelSliderClassNames?: GradientSliderClassNames;
  /** Current color as any CSS string parseable by `colorizr`. */
  color?: string;
  /**
   * Hue to show while the color is gray (chroma 0), when the string carries
   * none. Pair with `onChangeHue` so the owner keeps a single hue.
   */
  hue?: number;
  /** Per-channel label/aria overrides. Falls back to `DEFAULT_LABELS.oklchSliders`. */
  labels?: ColorPickerLabels['oklchSliders'];
  /** Per-part className overrides forwarded to each channel's `NumericInput`. */
  numericInputClassNames?: NumericInputClassNames;
  /** Called with an OKLCH CSS string whenever any of L/C/H changes. */
  onChange?: (value: string) => void;
  /**
   * Called once when an interaction on any of L/C/H ends. Receives the most
   * recently emitted OKLCH CSS string (or the incoming `color` if no value
   * was emitted during the interaction).
   */
  onChangeEnd?: (value: string) => void;
  /**
   * Called instead of `onChange` for hue edits while the color is gray, since
   * the emitted color would be unchanged.
   */
  onChangeHue?: (hue: number) => void;
  /**
   * Called once when an interaction on any of L/C/H begins. Receives the
   * incoming `color` (the value before any change).
   */
  onChangeStart?: (value: string) => void;
  /**
   * Render a `NumericInput` as each slider's `endContent`.
   * @default true
   */
  showInputs?: boolean;
}

export default function OKLCHSliders(props: OKLCHSlidersProps) {
  const {
    channels,
    channelSliderClassNames,
    color = DEFAULT_COLOR,
    hue,
    labels,
    numericInputClassNames,
    onChange,
    onChangeEnd,
    onChangeHue,
    onChangeStart,
    showInputs = true,
  } = props;

  const { emit, notifyEnd, notifyStart } = useEmitLifecycle<string>({
    onChange,
    onChangeEnd,
    onChangeStart,
    value: color,
  });

  const [localLch, setLch] = useChannelState(color, deriveOklch);
  const isGray = isGrayOklch(localLch);
  const { c, h, l } = withHue(localLch, isGray, hue);
  const lightnessConfig = channels?.l;
  const chromaConfig = channels?.c;
  const hueConfig = channels?.h;

  const slot = (key: 'c' | 'h' | 'l') => {
    const fallback = DEFAULT_LABELS.oklchSliders[key];

    return {
      label: resolveLabel(fallback.label, labels?.[key]?.label),
      ariaLabel: labels?.[key]?.ariaLabel ?? fallback.ariaLabel,
    };
  };

  const lightnessSlot = slot('l');
  const chromaSlot = slot('c');
  const hueSlot = slot('h');

  const maxChroma = useMemo(() => getP3MaxChroma({ l, c: 0, h }), [l, h]);

  const lightnessGradient = useMemo(
    () =>
      `linear-gradient(to right, oklch(0 ${c} ${h}), oklch(${l} ${c} ${h}), oklch(1 ${c} ${h}))`,
    [c, h, l],
  );

  const chromaGradient = useMemo(
    () => `linear-gradient(to right, oklch(${l} 0 ${h}), oklch(${l} ${maxChroma} ${h}))`,
    [l, h, maxChroma],
  );

  const relativeChroma =
    maxChroma > 0 ? clamp(c / maxChroma, 0, 1) : (localLch.relativeChroma ?? 0);

  const update = (okLCH: LCH, keep?: Pick<OklchChannels, 'relativeChroma'>) => {
    const next = formatCSS(okLCH, { format: 'oklch' });

    setLch({ ...okLCH, ...keep }, next);
    emit(next);
  };

  const updateRelative = (lightness: number, nextHue: number) => {
    const newMaxChroma = getP3MaxChroma({ l: lightness, c: 0, h: nextHue });

    update({ l: lightness, c: relativeChroma * newMaxChroma, h: nextHue }, { relativeChroma });
  };

  const handleChangeLightness = (lightness: number) => {
    updateRelative(lightness, h);
  };

  const handleChangeChroma = (chroma: number) => {
    update({ l, c: Number.isNaN(chroma) ? 0 : chroma, h });
  };

  const handleChangeHue = (nextHue: number) => {
    if (isGray && onChangeHue) {
      setLch({ ...localLch, h: nextHue });
      onChangeHue(nextHue);

      return;
    }

    updateRelative(l, nextHue);
  };

  return (
    <>
      {!lightnessConfig?.hidden && (
        <GradientSlider
          aria-label={lightnessSlot.ariaLabel}
          classNames={channelSliderClassNames}
          data-testid="LightnessSlider"
          endContent={
            showInputs ? (
              <NumericInput
                aria-label={lightnessSlot.ariaLabel}
                classNames={numericInputClassNames}
                isDisabled={lightnessConfig?.disabled}
                max={100}
                min={0}
                onChange={v => handleChangeLightness(v / 100)}
                onChangeEnd={notifyEnd}
                onChangeStart={notifyStart}
                step={0.1}
                suffix="%"
                value={(l * 100).toFixed(1)}
              />
            ) : undefined
          }
          gradient={lightnessGradient}
          isDisabled={lightnessConfig?.disabled}
          maxValue={1}
          onChange={handleChangeLightness}
          onChangeEnd={notifyEnd}
          onChangeStart={notifyStart}
          startContent={lightnessSlot.label}
          step={0.001}
          value={l}
        />
      )}
      {!chromaConfig?.hidden && (
        <GradientSlider
          aria-label={chromaSlot.ariaLabel}
          classNames={channelSliderClassNames}
          data-testid="ChromaSlider"
          endContent={
            showInputs ? (
              <NumericInput
                aria-label={chromaSlot.ariaLabel}
                classNames={numericInputClassNames}
                isDisabled={chromaConfig?.disabled}
                max={maxChroma}
                min={0}
                onChange={handleChangeChroma}
                onChangeEnd={notifyEnd}
                onChangeStart={notifyStart}
                step={0.001}
                suffix=" "
                value={c.toFixed(3)}
              />
            ) : undefined
          }
          gradient={chromaGradient}
          isDisabled={chromaConfig?.disabled}
          maxValue={maxChroma}
          onChange={handleChangeChroma}
          onChangeEnd={notifyEnd}
          onChangeStart={notifyStart}
          startContent={chromaSlot.label}
          step={0.001}
          value={c}
        />
      )}
      {!hueConfig?.hidden && (
        <GradientSlider
          aria-label={hueSlot.ariaLabel}
          classNames={channelSliderClassNames}
          data-testid="HueSlider"
          endContent={
            showInputs ? (
              <NumericInput
                aria-label={hueSlot.ariaLabel}
                classNames={numericInputClassNames}
                isDisabled={hueConfig?.disabled}
                max={360}
                min={0}
                onChange={handleChangeHue}
                onChangeEnd={notifyEnd}
                onChangeStart={notifyStart}
                step={0.1}
                suffix="°"
                value={h.toFixed(1)}
              />
            ) : undefined
          }
          gradient={oklchHueGradient}
          isDisabled={hueConfig?.disabled}
          maxValue={360}
          onChange={handleChangeHue}
          onChangeEnd={notifyEnd}
          onChangeStart={notifyStart}
          startContent={hueSlot.label}
          step={0.01}
          value={h}
        />
      )}
    </>
  );
}
