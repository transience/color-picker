import { useState } from 'react';
import { formatCSS, getP3MaxChroma, parseCSS } from 'colorizr';

import OKLCHSliders from '~/ChannelSliders/OKLCHSliders';
import { DEFAULT_COLOR } from '~/constants';
import { fireEvent, mockRAFSync, mockRect, render, screen } from '~/test-utils';

const mockOnChange = vi.fn();

function Controlled(props: {
  channels?: Parameters<typeof OKLCHSliders>[0]['channels'];
  initial?: string;
}) {
  const { channels, initial } = props;
  const [color, setColor] = useState(initial ?? DEFAULT_COLOR);

  return (
    <OKLCHSliders
      channels={channels}
      color={color}
      onChange={next => {
        mockOnChange(next);
        setColor(next);
      }}
    />
  );
}

describe('OKLCHSliders', () => {
  let restoreRAF: () => void;

  beforeEach(() => {
    vi.clearAllMocks();
    restoreRAF = mockRAFSync();
  });

  afterEach(() => {
    restoreRAF();
  });

  describe('relative chroma at the lightness ends', () => {
    const setLightness = (value: string) => {
      const input = screen.getByRole('textbox', { name: /lightness/i });

      fireEvent.change(input, { target: { value } });
      fireEvent.blur(input);
    };

    it.each(['0', '100'])('restores the color after lightness reaches %s', end => {
      render(<Controlled />);

      setLightness('50');
      const before = mockOnChange.mock.lastCall?.[0];

      setLightness(end);
      expect(parseCSS(mockOnChange.mock.lastCall?.[0], 'oklch').c).toBe(0);

      setLightness('50');
      const after = parseCSS(mockOnChange.mock.lastCall?.[0], 'oklch');
      const expected = parseCSS(before, 'oklch');

      expect(after.c).toBeCloseTo(expected.c, 4);
      expect(after.h).toBeCloseTo(expected.h, 3);
    });

    it('stays gray when black comes from outside', () => {
      const { rerender } = render(<OKLCHSliders onChange={mockOnChange} />);

      setLightness('50');
      rerender(<OKLCHSliders color="#000000" onChange={mockOnChange} />);
      setLightness('40');

      expect(parseCSS(mockOnChange.mock.lastCall?.[0], 'oklch').c).toBe(0);
    });
  });

  describe('Render', () => {
    it('renders L, C, H sliders', () => {
      const { container } = render(<OKLCHSliders />);

      expect(container).toMatchSnapshot();
    });

    it('lightness slider uses 0-1 range (not 0-100)', () => {
      render(<OKLCHSliders />);
      const lightness = screen.getByRole('slider', { name: /lightness/i });

      expect(lightness).toHaveAttribute('aria-valuemin', '0');
      expect(lightness).toHaveAttribute('aria-valuemax', '1');
    });

    it('hue slider uses 0-360 range', () => {
      render(<OKLCHSliders />);
      const hue = screen.getByRole('slider', { name: /hue/i });

      expect(hue).toHaveAttribute('aria-valuemin', '0');
      expect(hue).toHaveAttribute('aria-valuemax', '360');
    });

    it('chroma slider uses 0-maxChroma range', () => {
      render(<OKLCHSliders />);
      const chroma = screen.getByRole('slider', { name: /chroma/i });
      const expectedMax = getP3MaxChroma({ l: 0.54, c: 0.914, h: 250 });

      expect(Number(chroma.getAttribute('aria-valuemax'))).toBeCloseTo(expectedMax, 3);
    });

    it('renders default labels L, C, H', () => {
      render(<OKLCHSliders />);

      expect(screen.getByText('L')).toBeInTheDocument();
      expect(screen.getByText('C')).toBeInTheDocument();
      expect(screen.getByText('H')).toBeInTheDocument();
    });

    it('hides hue when channels.h.hidden is true', () => {
      render(<OKLCHSliders channels={{ h: { hidden: true } }} />);

      expect(screen.queryByRole('slider', { name: /hue/i })).not.toBeInTheDocument();
    });

    it('disables chroma via channels.c.disabled', () => {
      render(<OKLCHSliders channels={{ c: { disabled: true } }} />);

      expect(screen.getByRole('slider', { name: /chroma/i })).toHaveAttribute(
        'aria-disabled',
        'true',
      );
    });

    it('omits NumericInputs when showInputs is false', () => {
      render(<OKLCHSliders showInputs={false} />);

      expect(screen.queryByRole('textbox')).not.toBeInTheDocument();
    });
  });

  describe('Emission', () => {
    it('emits OKLCH when lightness changes', () => {
      render(<Controlled />);

      fireEvent.keyDown(screen.getByRole('slider', { name: /lightness/i }), { key: 'ArrowRight' });

      expect(mockOnChange.mock.calls[0][0]).toMatch(/^oklch\(/);
    });

    it('emits OKLCH when chroma changes', () => {
      render(<Controlled />);

      fireEvent.keyDown(screen.getByRole('slider', { name: /chroma/i }), { key: 'ArrowRight' });

      expect(mockOnChange.mock.calls[0][0]).toMatch(/^oklch\(/);
    });

    it('emits OKLCH when hue changes', () => {
      render(<Controlled />);

      fireEvent.keyDown(screen.getByRole('slider', { name: /hue/i }), { key: 'ArrowRight' });

      expect(mockOnChange.mock.calls[0][0]).toMatch(/^oklch\(/);
    });

    it.each([
      ['Lightness', '75'],
      ['Chroma', '0.05'],
      ['Hue', '200'],
    ] as const)('emits OKLCH when the %s NumericInput changes', (label, typed) => {
      render(<Controlled />);
      const input = screen.getByRole('textbox', { name: label });

      fireEvent.focus(input);
      fireEvent.change(input, { target: { value: typed } });

      expect(mockOnChange).toHaveBeenCalled();
      expect(mockOnChange.mock.calls.at(-1)?.[0]).toMatch(/^oklch\(/);
    });
  });

  describe('Relative chroma preservation', () => {
    it('scales chroma to new max when lightness changes', () => {
      // Start with chroma at 50% of max at current l, h
      const initialL = 0.5;
      const initialH = 180;
      const initialMaxC = getP3MaxChroma({ l: initialL, c: 0, h: initialH });
      const initialC = initialMaxC * 0.5;
      const initialColor = `oklch(${initialL} ${initialC} ${initialH})`;

      render(<Controlled initial={initialColor} />);

      // Bump lightness up — chroma should scale to new max while preserving the 50% ratio
      fireEvent.keyDown(screen.getByRole('slider', { name: /lightness/i }), { key: 'ArrowRight' });

      const emitted = mockOnChange.mock.calls[0][0];
      const { c: newC, h: newH, l: newL } = parseCSS(emitted, 'oklch');
      const newMaxC = getP3MaxChroma({ l: newL, c: 0, h: newH });
      const newRelative = newMaxC > 0 ? newC / newMaxC : 0;

      expect(newRelative).toBeCloseTo(0.5, 1);
    });

    it('scales chroma to new max when hue changes', () => {
      const initialL = 0.7;
      const initialH = 30;
      const initialMaxC = getP3MaxChroma({ l: initialL, c: 0, h: initialH });
      const initialC = initialMaxC * 0.3;
      const initialColor = `oklch(${initialL} ${initialC} ${initialH})`;

      render(<Controlled initial={initialColor} />);

      fireEvent.keyDown(screen.getByRole('slider', { name: /hue/i }), {
        key: 'ArrowRight',
        shiftKey: true,
      });

      const emitted = mockOnChange.mock.calls[0][0];
      const { c: newC, h: newH, l: newL } = parseCSS(emitted, 'oklch');
      const newMaxC = getP3MaxChroma({ l: newL, c: 0, h: newH });
      const newRelative = newMaxC > 0 ? newC / newMaxC : 0;

      expect(newRelative).toBeCloseTo(0.3, 1);
    });

    it('chroma change does NOT rescale (direct update)', () => {
      render(<Controlled initial="oklch(0.6 0.1 180)" />);

      fireEvent.keyDown(screen.getByRole('slider', { name: /chroma/i }), { key: 'ArrowRight' });

      const emitted = mockOnChange.mock.calls[0][0];
      const { c, h, l } = parseCSS(emitted, 'oklch');

      expect(l).toBeCloseTo(0.6, 2);
      expect(h).toBeCloseTo(180, 0);
      expect(c).toBeCloseTo(0.101, 3); // 0.1 + step 0.001
    });

    it('does not emit chroma above the gamut max when fed an out-of-gamut color', () => {
      // c=0.32451 at h=121.83 is above the P3 max (~0.236) — relative chroma > 1.
      // Without clamping, dragging hue toward green emits c > 0.4, which the
      // Controlled harness's parseCSS round-trip would throw on.
      render(<Controlled initial="oklch(0.837 0.32451 121.83)" />);

      expect(() => {
        fireEvent.keyDown(screen.getByRole('slider', { name: /hue/i }), {
          key: 'ArrowRight',
          shiftKey: true,
        });
      }).not.toThrow();

      const emitted = mockOnChange.mock.calls[0][0];
      const { c: newC, h: newH, l: newL } = parseCSS(emitted, 'oklch');

      expect(newC).toBeLessThan(0.4);
      expect(newC).toBeLessThanOrEqual(getP3MaxChroma({ l: newL, c: 0, h: newH }) + 1e-6);
    });
  });

  describe('Zero chroma', () => {
    it('keeps the hue when chroma goes to 0 and back', () => {
      render(<Controlled initial="oklch(60% 0.15 250)" />);
      const chroma = screen.getByRole('slider', { name: 'Chroma' });

      fireEvent.keyDown(chroma, { key: 'Home' });

      expect(mockOnChange.mock.lastCall?.[0]).toBe('oklch(60% 0 none)');
      expect(screen.getByRole('slider', { name: 'Hue' })).toHaveAttribute('aria-valuenow', '250');

      fireEvent.keyDown(chroma, { key: 'ArrowRight' });

      expect(parseCSS(mockOnChange.mock.lastCall?.[0] as string, 'oklch').h).toBe(250);
    });
  });

  describe('Lifecycle callbacks', () => {
    it('onChangeStart fires with the current color (not a stale value) on a drag after an external color change', () => {
      const onChangeStart = vi.fn();
      const onChangeEnd = vi.fn();
      const redOklch = formatCSS(parseCSS('#ff0000', 'rgb'), { format: 'oklch' });
      const blueOklch = formatCSS(parseCSS('#0000ff', 'rgb'), { format: 'oklch' });

      const { rerender } = render(
        <OKLCHSliders
          color={redOklch}
          onChange={mockOnChange}
          onChangeEnd={onChangeEnd}
          onChangeStart={onChangeStart}
        />,
      );
      const lightnessTrack = screen.getByRole('slider', { name: /lightness/i }).parentElement!;

      lightnessTrack.getBoundingClientRect = () =>
        ({
          left: 0,
          top: 0,
          width: 200,
          height: 12,
          right: 200,
          bottom: 12,
          x: 0,
          y: 0,
        }) as DOMRect;
      fireEvent.pointerDown(lightnessTrack, { clientX: 100, clientY: 6, pointerId: 1 });
      fireEvent.lostPointerCapture(lightnessTrack, { pointerId: 1 });

      onChangeStart.mockClear();
      onChangeEnd.mockClear();

      rerender(
        <OKLCHSliders
          color={blueOklch}
          onChange={mockOnChange}
          onChangeEnd={onChangeEnd}
          onChangeStart={onChangeStart}
        />,
      );

      fireEvent.pointerDown(lightnessTrack, { clientX: 100, clientY: 6, pointerId: 1 });
      fireEvent.lostPointerCapture(lightnessTrack, { pointerId: 1 });

      expect(onChangeStart).toHaveBeenCalledTimes(1);
      expect(onChangeStart.mock.calls[0][0]).toBe(blueOklch);
    });

    it('multi-channel sequence emits independent, non-overlapping Start/End pairs per touched channel', () => {
      const onChangeStart = vi.fn();
      const onChangeEnd = vi.fn();

      function Wrapper() {
        const [color, setColor] = useState(DEFAULT_COLOR);

        return (
          <OKLCHSliders
            color={color}
            onChange={setColor}
            onChangeEnd={onChangeEnd}
            onChangeStart={onChangeStart}
          />
        );
      }

      render(<Wrapper />);

      const lightnessTrack = screen.getByRole('slider', { name: /lightness/i }).parentElement!;
      const chromaTrack = screen.getByRole('slider', { name: /chroma/i }).parentElement!;

      mockRect(lightnessTrack, { width: 200, height: 12 });
      mockRect(chromaTrack, { width: 200, height: 12 });

      fireEvent.pointerDown(lightnessTrack, { clientX: 60, clientY: 6, pointerId: 1 });
      fireEvent.lostPointerCapture(lightnessTrack, { pointerId: 1 });

      fireEvent.pointerDown(chromaTrack, { clientX: 140, clientY: 6, pointerId: 1 });
      fireEvent.lostPointerCapture(chromaTrack, { pointerId: 1 });

      expect(onChangeStart).toHaveBeenCalledTimes(2);
      expect(onChangeEnd).toHaveBeenCalledTimes(2);

      const startOrder = onChangeStart.mock.invocationCallOrder;
      const endOrder = onChangeEnd.mock.invocationCallOrder;

      expect(startOrder[0]).toBeLessThan(endOrder[0]);
      expect(endOrder[0]).toBeLessThan(startOrder[1]);
      expect(startOrder[1]).toBeLessThan(endOrder[1]);

      expect(onChangeStart.mock.calls[1][0]).toBe(onChangeEnd.mock.calls[0][0]);
    });
  });

  describe('Owner hue', () => {
    it('shows the hue prop only while the color is gray', () => {
      const { rerender } = render(<OKLCHSliders color="oklch(60% 0 none)" hue={120} />);

      expect(screen.getByRole('slider', { name: 'Hue' })).toHaveAttribute('aria-valuenow', '120');

      rerender(<OKLCHSliders color="oklch(60% 0.1 250)" hue={120} />);

      expect(screen.getByRole('slider', { name: 'Hue' })).toHaveAttribute('aria-valuenow', '250');
    });

    it('calls onChangeHue instead of onChange for hue edits while gray', () => {
      const onChangeHue = vi.fn();

      render(
        <OKLCHSliders
          color="oklch(60% 0 none)"
          hue={120}
          onChange={mockOnChange}
          onChangeHue={onChangeHue}
        />,
      );

      fireEvent.keyDown(screen.getByRole('slider', { name: 'Hue' }), { key: 'ArrowRight' });

      expect(onChangeHue).toHaveBeenCalledTimes(1);
      expect(onChangeHue.mock.calls[0][0]).toBeGreaterThan(120);
      expect(mockOnChange).not.toHaveBeenCalled();
    });

    it('emits through onChange for hue edits on a chromatic color', () => {
      const onChangeHue = vi.fn();

      render(
        <OKLCHSliders
          color="oklch(60% 0.1 250)"
          hue={120}
          onChange={mockOnChange}
          onChangeHue={onChangeHue}
        />,
      );

      fireEvent.keyDown(screen.getByRole('slider', { name: 'Hue' }), { key: 'ArrowRight' });

      expect(mockOnChange).toHaveBeenCalledTimes(1);
      expect(onChangeHue).not.toHaveBeenCalled();
    });

    it('emits through onChange while gray when onChangeHue is not given', () => {
      render(<OKLCHSliders color="oklch(60% 0 none)" onChange={mockOnChange} />);

      fireEvent.keyDown(screen.getByRole('slider', { name: 'Hue' }), { key: 'ArrowRight' });

      expect(mockOnChange).toHaveBeenCalledTimes(1);
    });
  });
});
