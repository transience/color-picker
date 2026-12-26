import { formatCSS, parseCSS } from 'colorizr';

import ChannelInputs from '~/ChannelInputs';
import { fireEvent, render, screen } from '~/test-utils';

describe('ChannelInputs', () => {
  it.each(['hsl', 'oklch', 'rgb'] as const)('clamps an out-of-range color in %s mode', mode => {
    render(<ChannelInputs color="rgb(300 0 0)" mode={mode} />);

    expect(screen.getAllByRole('textbox')).toHaveLength(3);
  });

  describe('Render', () => {
    it('renders correctly in HSL mode', () => {
      render(<ChannelInputs mode="hsl" />);

      expect(screen.getByTestId('ChannelInputs')).toMatchSnapshot();
    });

    it('renders correctly in RGB mode', () => {
      render(<ChannelInputs mode="rgb" />);

      expect(screen.getByTestId('ChannelInputs')).toMatchSnapshot();
    });

    it('renders correctly in OKLCH mode', () => {
      render(<ChannelInputs mode="oklch" />);

      expect(screen.getByTestId('ChannelInputs')).toMatchSnapshot();
    });

    it('displays rounded HSL values', () => {
      render(<ChannelInputs alpha={1} color="hsl(180 50% 40%)" mode="hsl" />);

      expect(screen.getByDisplayValue('180')).toBeInTheDocument();
      expect(screen.getByDisplayValue('50')).toBeInTheDocument();
      expect(screen.getByDisplayValue('40')).toBeInTheDocument();
    });

    it('displays rounded RGB values', () => {
      render(<ChannelInputs alpha={1} color="rgb(100 150 200)" mode="rgb" />);

      expect(screen.getByDisplayValue('100')).toBeInTheDocument();
      expect(screen.getByDisplayValue('150')).toBeInTheDocument();
      expect(screen.getByDisplayValue('200')).toBeInTheDocument();
    });

    it('does not render an alpha input by default', () => {
      render(<ChannelInputs alpha={0.5} color="#ff0044" mode="hsl" />);

      expect(screen.getAllByRole('textbox')).toHaveLength(3);
      expect(screen.queryByText('A')).not.toBeInTheDocument();
    });

    it('adds a 4th alpha input labelled A when showAlpha is true', () => {
      render(<ChannelInputs alpha={0.5} color="#ff0044" mode="hsl" showAlpha />);

      expect(screen.getAllByRole('textbox')).toHaveLength(4);
      expect(screen.getByText('A')).toBeInTheDocument();
    });

    it('displays alpha with 2-decimal precision', () => {
      render(<ChannelInputs alpha={0.5} color="#ff0044" mode="hsl" showAlpha />);

      expect(screen.getByDisplayValue('0.50')).toBeInTheDocument();
    });

    it('renders custom channel labels from the labels prop', () => {
      render(
        <ChannelInputs
          alpha={1}
          color="#ff0044"
          labels={{
            h: { label: 'Hue' },
            s: { label: 'Sat' },
            l: { label: 'Lum' },
          }}
          mode="hsl"
        />,
      );

      expect(screen.getByText('Hue')).toBeInTheDocument();
      expect(screen.getByText('Sat')).toBeInTheDocument();
      expect(screen.getByText('Lum')).toBeInTheDocument();
      expect(screen.queryByText('H')).not.toBeInTheDocument();
    });
  });

  describe('Behavior', () => {
    it.each([
      ['hsl', 'hsl(0 100% 50%)', 0, '180'],
      ['hsl', 'hsl(0 100% 50%)', 1, '40'],
      ['hsl', 'hsl(0 100% 50%)', 2, '30'],
      ['rgb', 'rgb(100 100 100)', 0, '200'],
      ['rgb', 'rgb(100 100 100)', 1, '150'],
      ['rgb', 'rgb(100 100 100)', 2, '50'],
      ['oklch', 'oklch(0.5 0.1 120)', 0, '75'],
      ['oklch', 'oklch(0.5 0.1 120)', 1, '0.05'],
      ['oklch', 'oklch(0.5 0.1 120)', 2, '200'],
    ] as const)(
      'emits an OKLCH string when the %s channel at index %d changes',
      (mode, color, index, typed) => {
        const onChange = vi.fn();

        render(<ChannelInputs alpha={1} color={color} mode={mode} onChange={onChange} />);

        const input = screen.getAllByRole('textbox')[index];

        fireEvent.focus(input);
        fireEvent.change(input, { target: { value: typed } });

        expect(onChange).toHaveBeenCalled();
        expect(onChange.mock.calls.at(-1)?.[0]).toMatch(/^oklch\(/);
      },
    );

    it('emits the concrete OKLCH conversion when an RGB channel changes', () => {
      const onChange = vi.fn();
      const startColor = 'rgb(100 100 100)';
      const startRgb = parseCSS(startColor, 'rgb');
      const expected = formatCSS({ ...startRgb, r: 200 }, { format: 'oklch' });

      render(<ChannelInputs alpha={1} color={startColor} mode="rgb" onChange={onChange} />);

      const rInput = screen.getAllByRole('textbox')[0];

      fireEvent.focus(rInput);
      fireEvent.change(rInput, { target: { value: '200' } });

      expect(onChange).toHaveBeenLastCalledWith(expected);
    });

    it('emits the concrete OKLCH conversion when an HSL channel changes', () => {
      const onChange = vi.fn();
      const startColor = 'hsl(0 100% 50%)';
      const startHsl = parseCSS(startColor, 'hsl');
      const expected = formatCSS({ ...startHsl, h: 180 }, { format: 'oklch' });

      render(<ChannelInputs alpha={1} color={startColor} mode="hsl" onChange={onChange} />);

      const hInput = screen.getAllByRole('textbox')[0];

      fireEvent.focus(hInput);
      fireEvent.change(hInput, { target: { value: '180' } });

      expect(onChange).toHaveBeenLastCalledWith(expected);
    });

    it('emits the concrete OKLCH conversion when an OKLCH channel changes (L=75% → l=0.75)', () => {
      const onChange = vi.fn();
      const startColor = 'oklch(0.5 0.1 120)';
      const startLch = parseCSS(startColor, 'oklch');
      const expected = formatCSS({ ...startLch, l: 0.75 }, { format: 'oklch' });

      render(<ChannelInputs alpha={1} color={startColor} mode="oklch" onChange={onChange} />);

      const lInput = screen.getAllByRole('textbox')[0];

      fireEvent.focus(lInput);
      fireEvent.change(lInput, { target: { value: '75' } });

      expect(onChange).toHaveBeenLastCalledWith(expected);
    });

    it('emits onChangeAlpha with the parsed alpha value', () => {
      const onChangeAlpha = vi.fn();

      render(
        <ChannelInputs
          alpha={1}
          color="#ff0044"
          mode="hsl"
          onChangeAlpha={onChangeAlpha}
          showAlpha
        />,
      );

      const alphaInput = screen.getAllByRole('textbox')[3];

      fireEvent.focus(alphaInput);
      fireEvent.change(alphaInput, { target: { value: '0.5' } });

      expect(onChangeAlpha).toHaveBeenCalledWith(0.5);
    });

    it('clamps the alpha input above 1 back to 1', () => {
      const onChangeAlpha = vi.fn();

      render(
        <ChannelInputs
          alpha={0.5}
          color="#ff0044"
          mode="hsl"
          onChangeAlpha={onChangeAlpha}
          showAlpha
        />,
      );

      const alphaInput = screen.getAllByRole('textbox')[3];

      fireEvent.focus(alphaInput);
      fireEvent.change(alphaInput, { target: { value: '2' } });

      expect(onChangeAlpha).toHaveBeenLastCalledWith(1);
    });

    it('fires onChangeStart with the pre-interaction color', () => {
      const onChangeStart = vi.fn();

      render(
        <ChannelInputs
          alpha={1}
          color="hsl(0 100% 50%)"
          mode="hsl"
          onChangeStart={onChangeStart}
        />,
      );

      const hueInput = screen.getAllByRole('textbox')[0];

      fireEvent.focus(hueInput);
      fireEvent.change(hueInput, { target: { value: '180' } });

      expect(onChangeStart).toHaveBeenCalledWith('hsl(0 100% 50%)');
    });

    it('fires onChangeEnd with the value just emitted via onChange (not the prop)', () => {
      const onChange = vi.fn();
      const onChangeEnd = vi.fn();

      render(
        <ChannelInputs
          alpha={1}
          color="hsl(0 100% 50%)"
          mode="hsl"
          onChange={onChange}
          onChangeEnd={onChangeEnd}
        />,
      );

      const hueInput = screen.getAllByRole('textbox')[0];

      fireEvent.focus(hueInput);
      fireEvent.change(hueInput, { target: { value: '180' } });
      fireEvent.blur(hueInput);

      expect(onChange).toHaveBeenCalled();
      const lastEmitted = onChange.mock.calls.at(-1)?.[0];

      expect(onChangeEnd).toHaveBeenCalledWith(lastEmitted);
      expect(onChangeEnd).not.toHaveBeenCalledWith('hsl(0 100% 50%)');
    });

    it('filters non-numeric characters instead of emitting', () => {
      const onChange = vi.fn();

      render(<ChannelInputs alpha={1} color="hsl(0 100% 50%)" mode="hsl" onChange={onChange} />);

      const hueInput = screen.getAllByRole('textbox')[0];

      fireEvent.focus(hueInput);
      fireEvent.change(hueInput, { target: { value: 'abc' } });

      expect(onChange).not.toHaveBeenCalled();
    });
  });

  describe('Styling', () => {
    it('appends className to the root wrapper', () => {
      render(
        <ChannelInputs
          alpha={1}
          classNames={{ root: 'extra-wrapper' }}
          color="#ff0044"
          mode="hsl"
        />,
      );

      expect(screen.getByTestId('ChannelInputs')).toHaveClass('extra-wrapper');
    });

    it('forwards numericInputClassNames to every NumericInput', () => {
      render(
        <ChannelInputs
          alpha={1}
          color="#ff0044"
          mode="hsl"
          numericInputClassNames={{ input: 'custom-numeric-input' }}
          showAlpha
        />,
      );

      const inputs = screen.getAllByRole('textbox');

      expect(inputs).toHaveLength(4);

      for (const input of inputs) {
        expect(input).toHaveClass('custom-numeric-input');
      }
    });
  });

  describe('Native attribute forwarding', () => {
    it('forwards native HTML attrs to the root', () => {
      render(
        <ChannelInputs
          alpha={1}
          color="oklch(54% 0.194 250)"
          data-foo="bar"
          id="custom-channels"
          mode="oklch"
        />,
      );
      const root = screen.getByTestId('ChannelInputs');

      expect(root).toHaveAttribute('data-foo', 'bar');
      expect(root).toHaveAttribute('id', 'custom-channels');
    });
  });
});
