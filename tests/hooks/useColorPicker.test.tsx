import { act, renderHook } from '@testing-library/react';
import { convertCSS, formatCSS, getP3MaxChroma, parseCSS } from 'colorizr';

import useColorPicker, { defaultProps } from '~/hooks/useColorPicker';
import { hsvToHex, isOklchInSRGB } from '~/modules/colorSpace';

describe('useColorPicker', () => {
  it.each(['#000000', '#ff0000'])(
    'emits the new alpha when color and outputFormat change together from %s',
    initialColor => {
      const onChange = vi.fn();
      const { rerender } = renderHook(
        ({ color, outputFormat }: { color: string; outputFormat: 'hex' | 'rgb' }) =>
          useColorPicker({ color, onChange, outputFormat, showAlpha: true }),
        { initialProps: { color: initialColor, outputFormat: 'rgb' } },
      );

      rerender({ color: 'rgb(0 0 0 / 50%)', outputFormat: 'hex' });

      expect(onChange).toHaveBeenCalledTimes(1);
      expect(onChange).toHaveBeenCalledWith('#00000080');
    },
  );

  it('follows the color prop back to its initial value', () => {
    const { rerender, result } = renderHook(
      ({ color }) => useColorPicker({ color, displayFormat: 'hex' }),
      { initialProps: { color: '#ff0000' } },
    );

    rerender({ color: '#0000ff' });
    expect(result.current.displayValue).toBe('#0000ff');

    rerender({ color: '#ff0000' });
    expect(result.current.displayValue).toBe('#ff0000');
  });

  describe('defaultProps', () => {
    it('exports the resolved default configuration', () => {
      expect(defaultProps).toEqual({
        defaultMode: 'oklch',
        displayFormat: 'auto',
        modes: ['oklch', 'hsl', 'rgb'],
        outputFormat: 'auto',
        showAlpha: false,
        showColorInput: true,
        showEyeDropper: true,
        showGlobalHue: false,
        showInputs: true,
        showModeSelector: true,
        showPanel: true,
        showSRGBBoundary: true,
        showSettings: false,
        showSliders: true,
        showSwatch: true,
      });
    });

    it('drops undefined prop overrides so defaults win', () => {
      const { result } = renderHook(() =>
        useColorPicker({ color: '#ff0044', defaultMode: undefined }),
      );

      expect(result.current.mode).toBe('oklch');
    });
  });

  describe('initial state', () => {
    it('falls back to DEFAULT_COLOR when color is undefined', () => {
      const { result } = renderHook(() => useColorPicker({}));

      expect(result.current.displayValue).toMatch(/^oklch\(/);
      expect(result.current.alpha).toBe(1);
    });

    it('reads alpha from the color prop when showAlpha is true', () => {
      const { result } = renderHook(() =>
        useColorPicker({ color: 'rgb(255 0 68 / 0.4)', showAlpha: true }),
      );

      expect(result.current.alpha).toBeCloseTo(0.4, 5);
    });

    it('ignores alpha on the color prop when showAlpha is false', () => {
      const { result } = renderHook(() =>
        useColorPicker({ color: 'rgb(255 0 68 / 0.4)', showAlpha: false }),
      );

      expect(result.current.alpha).toBe(1);
    });
  });

  describe('ref stability across renders', () => {
    it('keeps all handlers referentially stable across renders', () => {
      const { rerender, result } = renderHook((props: { color: string }) => useColorPicker(props), {
        initialProps: { color: '#ff0044' },
      });

      const first = { ...result.current };

      rerender({ color: '#ff0044' });

      expect(result.current.handleChangeAlpha).toBe(first.handleChangeAlpha);
      expect(result.current.handleChangeColorInput).toBe(first.handleChangeColorInput);
      expect(result.current.handleChangeDisplayFormat).toBe(first.handleChangeDisplayFormat);
      expect(result.current.handleChangeHsvHue).toBe(first.handleChangeHsvHue);
      expect(result.current.handleChangeOklchHue).toBe(first.handleChangeOklchHue);
      expect(result.current.handleChangeOklchPanel).toBe(first.handleChangeOklchPanel);
      expect(result.current.handleChangeOutputFormat).toBe(first.handleChangeOutputFormat);
      expect(result.current.handleChangeSaturationPanel).toBe(first.handleChangeSaturationPanel);
      expect(result.current.handleClickMode).toBe(first.handleClickMode);
      expect(result.current.rootRef).toBe(first.rootRef);
    });
  });

  describe('derived memoization', () => {
    it('keeps derived values referentially stable when state does not change', () => {
      const { rerender, result } = renderHook(() => useColorPicker({ color: '#ff0044' }));

      const first = {
        solidColor: result.current.solidColor,
        displayValue: result.current.displayValue,
      };

      rerender();

      expect(result.current.solidColor).toBe(first.solidColor);
      expect(result.current.displayValue).toBe(first.displayValue);
    });

    it('recomputes derived values when hsv state changes', () => {
      const { result } = renderHook(() => useColorPicker({ color: '#ff0044', defaultMode: 'hsl' }));
      const before = result.current.solidColor;

      act(() => {
        result.current.handleChangeHsvHue(200);
      });

      expect(result.current.solidColor).not.toBe(before);
    });
  });

  describe('color input sync with alpha', () => {
    it('updates alpha when the color input value carries an alpha channel', () => {
      const onChange = vi.fn();
      const { result } = renderHook(() =>
        useColorPicker({ color: '#ff0044', onChange, showAlpha: true }),
      );

      act(() => {
        result.current.handleChangeColorInput('rgb(0 128 255 / 0.25)');
      });

      expect(result.current.alpha).toBeCloseTo(0.25, 5);
      expect(onChange).toHaveBeenCalled();
    });
  });

  describe('clamps out-of-P3 chroma to the gamut max', () => {
    // P3 max at L=83.7%, h=121.83 is ~0.236; the input value's 0.32451 is above it.
    const outOfGamut = 'oklch(0.837 0.32451 121.83)';
    const maxChroma = getP3MaxChroma({ l: 0.837, c: 0, h: 121.83 });

    it('clamps initial chroma from the color prop', () => {
      const { result } = renderHook(() => useColorPicker({ color: outOfGamut }));

      expect(result.current.oklch.c).toBeCloseTo(maxChroma, 5);
      expect(result.current.oklch.c).toBeLessThan(0.4);
    });

    it('clamps chroma arriving via handleChangeColorInput', () => {
      const { result } = renderHook(() => useColorPicker({ color: '#ff0044' }));

      act(() => {
        result.current.handleChangeColorInput(outOfGamut);
      });

      expect(result.current.oklch.c).toBeCloseTo(maxChroma, 5);
    });

    it('clamps chroma when the controlled color prop changes', () => {
      const { rerender, result } = renderHook(({ color }) => useColorPicker({ color }), {
        initialProps: { color: 'oklch(0.837 0.1 121.83)' },
      });

      rerender({ color: outOfGamut });

      expect(result.current.oklch.c).toBeCloseTo(maxChroma, 5);
    });

    it('does not let the global hue slider strand chroma above the new hue max', () => {
      const onChange = vi.fn();
      // Start at a hue with a wide gamut, chroma at its max.
      const startMax = getP3MaxChroma({ l: 0.837, c: 0, h: 145 });
      const { result } = renderHook(() =>
        useColorPicker({ color: `oklch(0.837 ${startMax} 145)`, onChange }),
      );

      act(() => {
        result.current.handleChangeOklchHue(121.83);
      });

      expect(result.current.oklch.c).toBeCloseTo(maxChroma, 5);
      expect(parseCSS(onChange.mock.calls.at(-1)?.[0], 'oklch').c).toBeLessThanOrEqual(0.4);
    });

    it('clamps chroma the OKLCH panel pushes past the gamut max', () => {
      const onChange = vi.fn();
      const { result } = renderHook(() =>
        useColorPicker({ color: 'oklch(0.5 0.1 121.83)', onChange }),
      );

      // The panel emits (l, c); feed a c well above the P3 max for this l/h.
      act(() => {
        result.current.handleChangeOklchPanel(0.5, 0.5);
      });

      const { c, h, l } = result.current.oklch;

      expect(c).toBeLessThanOrEqual(getP3MaxChroma({ l, c: 0, h }) + 1e-6);
      expect(parseCSS(onChange.mock.calls.at(-1)?.[0], 'oklch').c).toBeLessThanOrEqual(0.4);
    });

    it('holds the invariant (c ≤ P3 max, emit ≤ 0.4) across every interaction', () => {
      const onChange = vi.fn();
      const { result } = renderHook(() => useColorPicker({ color: outOfGamut, onChange }));

      const assertInvariant = () => {
        const { c, h, l } = result.current.oklch;

        expect(c).toBeLessThanOrEqual(getP3MaxChroma({ l, c: 0, h }) + 1e-6);

        const lastEmit = onChange.mock.calls.at(-1)?.[0];

        if (!lastEmit) {
          return;
        }

        expect(parseCSS(lastEmit, 'oklch').c).toBeLessThanOrEqual(0.4);
      };

      const interactions: Array<() => void> = [
        () => result.current.handleChangeColorInput('oklch(0.85 0.39 145)'),
        () => result.current.handleChangeOklchHue(145),
        () => result.current.handleChangeOklchHue(250),
        () => result.current.handleChangeOklchPanel(0.85, 0.5),
        () => result.current.handleChangeOklchPanel(0.2, 0.5),
        () => result.current.handleChangeColorInput('oklch(0.7 0.38 30)'),
      ];

      assertInvariant();

      interactions.forEach(run => {
        act(() => {
          run();
        });
        assertInvariant();
      });
    });
  });

  describe('onChange output: format × alpha matrix', () => {
    it('emits 8-digit hex when outputFormat=hex and alpha<1', () => {
      const onChange = vi.fn();
      const { result } = renderHook(() =>
        useColorPicker({
          color: 'rgb(255 0 68 / 0.5)',
          onChange,
          outputFormat: 'hex',
          showAlpha: true,
        }),
      );

      act(() => {
        result.current.handleChangeOklchHue(150);
      });

      const emitted = onChange.mock.lastCall?.[0] as string;

      expect(emitted).toMatch(/^#[\da-f]{8}$/);
    });

    it('emits 6-digit hex when outputFormat=hex and showAlpha is false', () => {
      const onChange = vi.fn();
      const { result } = renderHook(() =>
        useColorPicker({
          color: 'rgb(255 0 68 / 0.5)',
          onChange,
          outputFormat: 'hex',
          showAlpha: false,
        }),
      );

      act(() => {
        result.current.handleChangeOklchHue(150);
      });

      const emitted = onChange.mock.lastCall?.[0] as string;

      expect(emitted).toMatch(/^#[\da-f]{6}$/);
    });

    it('emits CSS function with alpha component when outputFormat=rgb and alpha<1', () => {
      const onChange = vi.fn();
      const { result } = renderHook(() =>
        useColorPicker({
          color: 'rgb(255 0 68 / 0.4)',
          onChange,
          outputFormat: 'rgb',
          showAlpha: true,
        }),
      );

      act(() => {
        result.current.handleChangeOklchHue(80);
      });

      const emitted = onChange.mock.lastCall?.[0] as string;

      expect(emitted).toMatch(/^rgb\(/);
      expect(emitted).toMatch(/\//);
    });

    it('emits oklch with alpha component when outputFormat=oklch and alpha<1', () => {
      const onChange = vi.fn();
      const { result } = renderHook(() =>
        useColorPicker({
          color: 'oklch(0.6 0.15 200 / 0.3)',
          onChange,
          outputFormat: 'oklch',
          showAlpha: true,
        }),
      );

      act(() => {
        result.current.handleChangeOklchHue(120);
      });

      const emitted = onChange.mock.lastCall?.[0] as string;

      expect(emitted).toMatch(/^oklch\(/);
      expect(emitted).toMatch(/\//);
    });

    it('omits alpha component when alpha is 1 even with showAlpha=true', () => {
      const onChange = vi.fn();
      const { result } = renderHook(() =>
        useColorPicker({
          color: '#ff0044',
          onChange,
          outputFormat: 'rgb',
          showAlpha: true,
        }),
      );

      act(() => {
        result.current.handleChangeOklchHue(180);
      });

      const emitted = onChange.mock.lastCall?.[0] as string;

      expect(emitted).not.toMatch(/\//);
    });

    it('forwards precision to formatColor for oklch output', () => {
      const onChangeLow = vi.fn();
      const { result: lowResult } = renderHook(() =>
        useColorPicker({
          color: '#ff0044',
          onChange: onChangeLow,
          outputFormat: 'oklch',
          precision: 1,
        }),
      );

      act(() => {
        lowResult.current.handleChangeOklchHue(123);
      });

      const onChangeHigh = vi.fn();
      const { result: highResult } = renderHook(() =>
        useColorPicker({
          color: '#ff0044',
          onChange: onChangeHigh,
          outputFormat: 'oklch',
          precision: 5,
        }),
      );

      act(() => {
        highResult.current.handleChangeOklchHue(123);
      });

      const lowEmitted = onChangeLow.mock.lastCall?.[0] as string;
      const highEmitted = onChangeHigh.mock.lastCall?.[0] as string;

      expect(lowEmitted).not.toBe(highEmitted);
      expect(lowEmitted.length).toBeLessThan(highEmitted.length);
    });

    it('preserves alpha across mode switches and continues emitting it', () => {
      const onChange = vi.fn();
      const { result } = renderHook(() =>
        useColorPicker({
          color: 'rgb(255 0 68 / 0.5)',
          onChange,
          outputFormat: 'auto',
          showAlpha: true,
        }),
      );

      expect(result.current.alpha).toBeCloseTo(0.5, 5);

      act(() => {
        result.current.handleClickMode('hsl');
      });

      expect(result.current.alpha).toBeCloseTo(0.5, 5);

      act(() => {
        result.current.handleChangeHsvHue(120);
      });

      const emitted = onChange.mock.lastCall?.[0] as string;

      expect(emitted).toMatch(/^#[\da-f]{8}$/);
    });
  });

  describe('mode switching keeps the current color', () => {
    it('carries SaturationPanel edits into OKLCH mode', () => {
      const onChange = vi.fn();
      const { result } = renderHook(() =>
        useColorPicker({ color: '#ff0044', defaultMode: 'hsl', onChange, outputFormat: 'hex' }),
      );

      act(() => {
        result.current.handleChangeSaturationPanel(0.2, 0.3);
      });

      const emitted = onChange.mock.lastCall?.[0] as string;

      act(() => {
        result.current.handleClickMode('oklch');
      });

      expect(onChange).toHaveBeenCalledTimes(1);
      expect(convertCSS(formatCSS(result.current.oklch, { format: 'oklch' }), 'hex')).toBe(emitted);
    });

    it('carries HSV hue edits into OKLCH mode', () => {
      const { result } = renderHook(() =>
        useColorPicker({ color: '#ff0044', defaultMode: 'hsl', outputFormat: 'hex' }),
      );

      act(() => {
        result.current.handleChangeHsvHue(120);
      });

      expect(result.current.oklch.h).toBeGreaterThan(120);
      expect(result.current.oklch.h).toBeLessThan(160);
    });

    it('carries OKLCHPanel edits into HSL mode', () => {
      const onChange = vi.fn();
      const { result } = renderHook(() =>
        useColorPicker({ color: '#ff0044', onChange, outputFormat: 'hex' }),
      );

      act(() => {
        result.current.handleChangeOklchPanel(0.3, 0.05);
      });

      const emitted = onChange.mock.lastCall?.[0] as string;

      act(() => {
        result.current.handleClickMode('hsl');
      });

      expect(onChange).toHaveBeenCalledTimes(1);
      expect(hsvToHex(result.current.hsv)).toBe(emitted);
    });
  });

  describe('swatchColor', () => {
    it('stays unclipped when the display format is narrow', () => {
      const { result } = renderHook(() =>
        useColorPicker({ color: 'oklch(60% 0.25 150)', displayFormat: 'hex' }),
      );

      expect(result.current.displayValue).toMatch(/^#/);
      expect(result.current.swatchColor).toMatch(/^oklch\(/);
      expect(parseCSS(result.current.swatchColor, 'oklch').c).toBeCloseTo(
        result.current.oklch.c,
        3,
      );
    });

    it('stays unclipped in HSL mode after a wide-gamut input', () => {
      const { result } = renderHook(() =>
        useColorPicker({ defaultMode: 'hsl', outputFormat: 'oklch' }),
      );

      act(() => {
        result.current.handleChangeColorInput('oklch(60% 0.25 150)');
      });

      expect(parseCSS(result.current.swatchColor, 'oklch').c).toBeCloseTo(
        result.current.oklch.c,
        3,
      );
      expect(isOklchInSRGB(result.current.oklch.l, result.current.oklch.c, 150)).toBe(false);
    });

    it('includes alpha', () => {
      const { result } = renderHook(() =>
        useColorPicker({
          color: 'oklch(60% 0.1 150 / 0.5)',
          displayFormat: 'hex',
          showAlpha: true,
        }),
      );

      expect(result.current.swatchColor).toMatch(/\/ 50%\)$/);
    });
  });

  describe('achromatic colors keep the hue', () => {
    it('keeps the HSV hue when the input turns gray', () => {
      const { result } = renderHook(() => useColorPicker({ color: '#0088ff', defaultMode: 'hsl' }));
      const { h } = result.current.hsv;

      act(() => {
        result.current.handleChangeColorInput(
          formatCSS({ h: 210, s: 0, l: 50 }, { format: 'oklch' }),
        );
      });

      expect(result.current.hsv.h).toBe(h);
      expect(result.current.hsv.s).toBe(0);
    });

    it('keeps the HSV hue and saturation at black', () => {
      const { result } = renderHook(() => useColorPicker({ color: '#0088ff', defaultMode: 'hsl' }));
      const { h, s } = result.current.hsv;

      act(() => {
        result.current.handleChangeColorInput('#000000');
      });

      expect(result.current.hsv).toEqual({ h, s, v: 0 });
    });

    it('keeps the OKLCH hue when a gray is typed', () => {
      const { result } = renderHook(() => useColorPicker({ color: 'oklch(60% 0.15 250)' }));

      act(() => {
        result.current.handleChangeColorInput('#808080');
      });

      expect(result.current.oklch.h).toBe(250);
    });

    it('keeps both hues when the controlled color turns gray', () => {
      const { rerender, result } = renderHook((props: { color: string }) => useColorPicker(props), {
        initialProps: { color: 'oklch(60% 0.15 250)' },
      });
      const hsvHue = result.current.hsv.h;

      rerender({ color: '#808080' });

      expect(result.current.oklch.h).toBe(250);
      expect(result.current.hsv.h).toBe(hsvHue);
    });
  });

  describe('controlled re-render dedup (lastEmittedRef)', () => {
    it('skips state reset when parent re-passes the same just-emitted value', () => {
      const onChange = vi.fn();
      const { rerender, result } = renderHook(
        (props: { color: string }) => useColorPicker({ ...props, onChange, outputFormat: 'oklch' }),
        { initialProps: { color: '#ff0044' } },
      );

      act(() => {
        result.current.handleChangeOklchHue(150);
      });

      const emitted = onChange.mock.lastCall?.[0] as string;
      const oklchAfterInteraction = result.current.oklch;

      rerender({ color: emitted });

      expect(result.current.oklch).toEqual(oklchAfterInteraction);
    });

    it('resets state when parent passes an unrelated color (not the emitted one)', () => {
      const { rerender, result } = renderHook((props: { color: string }) => useColorPicker(props), {
        initialProps: { color: '#ff0044' },
      });

      const before = result.current.oklch;

      rerender({ color: '#00aaff' });

      expect(result.current.oklch).not.toEqual(before);
    });
  });
});
