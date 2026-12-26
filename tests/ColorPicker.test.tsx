import { createRef, useState } from 'react';
import { convertCSS, getP3MaxChroma, parseCSS } from 'colorizr';

import ColorPicker from '~/ColorPicker';
import { KEYBOARD_IDLE_MS } from '~/constants';
import { hsvHueToOklchHue, oklchHueToSrgbHsvHue } from '~/modules/colorSpace';
import {
  act,
  fireEvent,
  firePointerDrag,
  mockCanvasContext,
  mockRAFSync,
  mockRect,
  render,
  screen,
  within,
} from '~/test-utils';

const mockOnChange = vi.fn();

function Controlled(props: {
  channels?: Parameters<typeof ColorPicker>[0]['channels'];
  defaultMode?: Parameters<typeof ColorPicker>[0]['defaultMode'];
  initial?: string;
}) {
  const { channels, defaultMode, initial } = props;
  const [color, setColor] = useState(initial ?? '#ff0044');

  return (
    <ColorPicker
      channels={channels}
      color={color}
      defaultMode={defaultMode}
      onChange={next => {
        mockOnChange(next);
        setColor(next);
      }}
    />
  );
}

function typeInto(label: string, value: string) {
  const input = screen.getByRole('textbox', { name: label });

  fireEvent.focus(input);
  fireEvent.change(input, { target: { value } });
  fireEvent.blur(input);
}

describe('ColorPicker', () => {
  let restoreRAF: () => void;
  let canvas: ReturnType<typeof mockCanvasContext>;

  beforeEach(() => {
    vi.clearAllMocks();
    restoreRAF = mockRAFSync();
    canvas = mockCanvasContext();
  });

  afterEach(() => {
    restoreRAF();
    canvas.restore();
  });

  describe('Render', () => {
    it('renders OKLCH mode by default', () => {
      render(<Controlled />);

      expect(screen.getByTestId('ColorPicker')).toMatchSnapshot();
    });

    it('forwards ref to the root element', () => {
      const ref = createRef<HTMLDivElement>();

      render(<ColorPicker ref={ref} color="#ff0044" />);

      expect(ref.current).toBe(screen.getByTestId('ColorPicker'));
    });

    it('forwards callback ref to the root element', () => {
      const ref = vi.fn();

      render(<ColorPicker ref={ref} color="#ff0044" />);

      expect(ref).toHaveBeenCalledWith(screen.getByTestId('ColorPicker'));
    });

    it('renders HSL mode when defaultMode is "hsl"', () => {
      render(<Controlled defaultMode="hsl" />);

      expect(screen.getByTestId('ColorPicker')).toMatchSnapshot();
    });

    it('renders RGB mode with defaultMode is "rgb""', () => {
      render(<Controlled defaultMode="rgb" />);

      expect(screen.getByTestId('ColorPicker')).toMatchSnapshot();
    });

    it('hides the swatch when showSwatch is false', () => {
      render(<ColorPicker color="#ff0044" showSwatch={false} />);

      expect(screen.queryByTestId('Swatch')).not.toBeInTheDocument();
    });

    it('renders the global hue slider when showGlobalHue is true', () => {
      render(<ColorPicker color="#ff0044" showGlobalHue />);

      expect(screen.getByRole('slider', { name: 'GlobalHue' })).toBeInTheDocument();
    });

    it('hides the 2D panel when showPanel is false', () => {
      render(<ColorPicker color="#ff0044" showPanel={false} />);

      expect(screen.queryByTestId('OKLCHPanel')).not.toBeInTheDocument();
      expect(screen.queryByTestId('SaturationPanel')).not.toBeInTheDocument();
    });

    it('shows the sRGB boundary by default', () => {
      render(<ColorPicker color="#ff0044" />);

      expect(screen.getByText('sRGB')).toBeInTheDocument();
    });

    it('hides the sRGB boundary when showSRGBBoundary is false', () => {
      render(<ColorPicker color="#ff0044" showSRGBBoundary={false} />);

      expect(screen.getByTestId('OKLCHPanel')).toBeInTheDocument();
      expect(screen.queryByText('sRGB')).not.toBeInTheDocument();
    });

    it('limits the mode switcher to the provided modes', () => {
      render(<ColorPicker color="#ff0044" modes={['hsl', 'rgb']} />);

      expect(screen.queryByRole('button', { name: 'Switch to OKLCH' })).not.toBeInTheDocument();
      expect(screen.getByRole('button', { name: 'Switch to HSL' })).toBeInTheDocument();
      expect(screen.getByRole('button', { name: 'Switch to RGB' })).toBeInTheDocument();
    });

    it('renders the alpha slider when showAlpha is true', () => {
      render(<ColorPicker color="#ff0044" showAlpha />);

      expect(screen.getByRole('slider', { name: 'Alpha' })).toBeInTheDocument();
    });

    it('does not render the alpha slider by default', () => {
      render(<ColorPicker color="#ff0044" />);

      expect(screen.queryByRole('slider', { name: 'Alpha' })).not.toBeInTheDocument();
    });

    it('renders the eyedropper when showEyeDropper is true and the API is supported', () => {
      (globalThis as unknown as { EyeDropper: unknown }).EyeDropper = function EyeDropperMock() {
        return { open: () => Promise.resolve({ sRGBHex: '#000000' }) };
      };

      render(<ColorPicker color="#ff0044" showEyeDropper />);

      expect(screen.getByTestId('EyeDropper')).toBeInTheDocument();

      delete (globalThis as unknown as { EyeDropper?: unknown }).EyeDropper;
    });

    it('omits the eyedropper when the API is not supported', () => {
      delete (globalThis as unknown as { EyeDropper?: unknown }).EyeDropper;

      render(<ColorPicker color="#ff0044" showEyeDropper />);

      expect(screen.queryByTestId('EyeDropper')).not.toBeInTheDocument();
    });

    it('renders ChannelSliders by default', () => {
      render(<ColorPicker color="#ff0044" />);

      expect(screen.getByTestId('ChannelSliders')).toBeInTheDocument();
    });

    it('passes showInputs through to ChannelSliders when showSliders is true', () => {
      render(<ColorPicker color="#ff0044" defaultMode="hsl" />);

      const channelSliders = screen.getByTestId('ChannelSliders');

      expect(within(channelSliders).getAllByRole('textbox')).toHaveLength(3);
      expect(within(channelSliders).getByRole('textbox', { name: 'Saturation' })).toHaveValue(
        '100',
      );
    });

    it('renders ChannelInputs when showInputs is true and showSliders is false', () => {
      render(<ColorPicker color="#ff0044" showInputs showSliders={false} />);

      expect(screen.getByTestId('ChannelInputs')).toBeInTheDocument();
    });

    it('does not render ChannelInputs when showSliders is true', () => {
      render(<ColorPicker color="#ff0044" showInputs showSliders />);

      expect(screen.queryByTestId('ChannelInputs')).not.toBeInTheDocument();
    });

    it('renders the settings menu trigger when showSettings is true', () => {
      render(<ColorPicker color="#ff0044" showSettings />);

      expect(screen.getByTestId('SettingsTrigger')).toBeInTheDocument();
    });

    it('does not render the settings menu trigger by default', () => {
      render(<ColorPicker color="#ff0044" />);

      expect(screen.queryByTestId('SettingsTrigger')).not.toBeInTheDocument();
    });

    it('centers the options row when only one of eyeDropper/modeSelector/settings is visible', () => {
      render(
        <ColorPicker
          color="#ff0044"
          showEyeDropper
          showModeSelector={false}
          showSettings={false}
        />,
      );

      expect(screen.getByTestId('Options')).toHaveClass('justify-center');
    });

    it('uses justify-between for the options row when two or three options are visible', () => {
      render(<ColorPicker color="#ff0044" showEyeDropper showModeSelector />);

      const options = screen.getByTestId('Options');

      expect(options).toHaveClass('justify-between');
      expect(options).not.toHaveClass('justify-center');
    });

    it('does not render the options row when all three options are hidden', () => {
      render(
        <ColorPicker
          color="#ff0044"
          showEyeDropper={false}
          showModeSelector={false}
          showSettings={false}
        />,
      );

      expect(screen.queryByTestId('Options')).not.toBeInTheDocument();
    });

    it('shows the gamut warning for an out-of-sRGB OKLCH color when displayFormat is narrow', () => {
      render(<ColorPicker color="oklch(0.7 0.3 20)" displayFormat="hex" />);

      expect(screen.getByTestId('GamutWarning')).toBeInTheDocument();
    });

    it('passes labels.gamutWarning to the gamut warning', () => {
      render(
        <ColorPicker
          color="oklch(0.7 0.3 20)"
          displayFormat="hex"
          labels={{ gamutWarning: 'Fuera de sRGB' }}
        />,
      );

      expect(screen.getByRole('button', { name: 'Fuera de sRGB' })).toBeInTheDocument();
    });

    it('hides the gamut warning for an in-sRGB color even when displayFormat is narrow', () => {
      render(<ColorPicker color="#ff0044" displayFormat="hex" />);

      expect(screen.queryByTestId('GamutWarning')).not.toBeInTheDocument();
    });

    it('hides the gamut warning when displayFormat is oklch', () => {
      render(<ColorPicker color="oklch(0.7 0.3 20)" />);

      expect(screen.queryByTestId('GamutWarning')).not.toBeInTheDocument();
    });

    it('hides the gamut warning outside OKLCH mode', () => {
      render(<ColorPicker color="#ff0044" defaultMode="hsl" displayFormat="hex" />);

      expect(screen.queryByTestId('GamutWarning')).not.toBeInTheDocument();
    });
  });

  describe('classNames', () => {
    beforeEach(() => {
      (globalThis as unknown as { EyeDropper: unknown }).EyeDropper = function EyeDropperMock() {
        return { open: () => Promise.resolve({ sRGBHex: '#000000' }) };
      };
    });

    it('lands each slot on the expected element', () => {
      render(
        <ColorPicker
          classNames={{
            root: 'slot-root',
            panel: { root: 'slot-panel-root', thumb: 'slot-panel-thumb' },
            colorInput: { root: 'slot-colorinput-root', input: 'slot-colorinput-input' },
            toolbar: 'slot-toolbar',
            hueSlider: { thumb: 'slot-hue-thumb' },
            swatch: { root: 'slot-swatch-root', color: 'slot-swatch-color' },
            eyeDropper: 'slot-eyedropper',
            modeSelector: {
              root: 'slot-mode-selector',
            },
          }}
          color="oklch(0.5 0.1 120)"
          showAlpha
          showGlobalHue
        />,
      );

      expect(screen.getByTestId('ColorPicker')).toHaveClass('slot-root');
      expect(screen.getByTestId('ColorInput')).toHaveClass('slot-colorinput-root');
      expect(screen.getByTestId('ColorInput').querySelector('input')).toHaveClass(
        'slot-colorinput-input',
      );
      expect(
        within(screen.getByTestId('GlobalHueSlider')).getByTestId('GradientSliderThumb'),
      ).toHaveClass('slot-hue-thumb');
      expect(screen.getByTestId('ModeSelector')).toHaveClass('slot-mode-selector');

      expect(screen.getByTestId('OKLCHPanel')).toHaveClass('slot-panel-root');
      expect(
        screen.getByTestId('OKLCHPanel').querySelector('.slot-panel-thumb'),
      ).toBeInTheDocument();
      expect(screen.getByTestId('ColorPicker').querySelector('.slot-toolbar')).toBeInTheDocument();
      expect(screen.getByTestId('Swatch')).toHaveClass('slot-swatch-root');
      expect(screen.getByTestId('Swatch').firstChild as HTMLElement).toHaveClass(
        'slot-swatch-color',
      );
      expect(screen.getByTestId('EyeDropper')).toHaveClass('slot-eyedropper');
    });

    it('applies channel and numeric input classNames when sliders are shown', () => {
      render(
        <ColorPicker
          classNames={{
            channelSliders: 'slot-channel-sliders',
            channelSlider: { thumb: 'slot-channel-thumb' },
            numericInput: { input: 'slot-numeric-input' },
          }}
          color="oklch(0.5 0.1 120)"
          showInputs
          showSliders
        />,
      );
      const sliders = screen.getByTestId('ChannelSliders');

      expect(sliders).toHaveClass('slot-channel-sliders');
      expect(sliders.querySelectorAll('.slot-channel-thumb')).toHaveLength(3);
      expect(sliders.querySelectorAll('.slot-numeric-input')).toHaveLength(3);
    });

    it('updates displayFormat and outputFormat through the settings menu', () => {
      render(<ColorPicker color="#ff0044" onChange={mockOnChange} showSettings />);

      fireEvent.click(screen.getByTestId('SettingsTrigger'));

      const displayGroup = screen
        .getByText('Display format')
        .closest('[data-testid="RadioGroup"]') as HTMLElement;
      const outputGroup = screen
        .getByText('Output format')
        .closest('[data-testid="RadioGroup"]') as HTMLElement;

      fireEvent.click(within(displayGroup).getByRole('radio', { name: 'Hex' }));
      expect(screen.getByLabelText('Color value')).toHaveValue('#ff0044');
      expect(mockOnChange).not.toHaveBeenCalled();

      fireEvent.click(within(outputGroup).getByRole('radio', { name: 'RGB' }));
      expect(mockOnChange).toHaveBeenCalledTimes(1);
      expect(mockOnChange.mock.calls[0][0]).toMatch(/^rgb\(/);
    });

    it('re-emits when mode changes while outputFormat is "auto"', () => {
      render(
        <ColorPicker color="oklch(0.5 0.1 120)" defaultMode="oklch" onChange={mockOnChange} />,
      );

      mockOnChange.mockClear();
      fireEvent.click(screen.getByRole('button', { name: 'Switch to HSL' }));

      expect(mockOnChange).toHaveBeenCalledTimes(1);
      expect(mockOnChange.mock.calls[0][0]).toMatch(/^#[\da-f]{6}$/i);
    });

    it('does not re-emit when switching between modes that share representation and outputFormat is fixed', () => {
      render(
        <ColorPicker
          color="#5c6b21"
          defaultMode="hsl"
          onChange={mockOnChange}
          outputFormat="hex"
        />,
      );

      mockOnChange.mockClear();
      fireEvent.click(screen.getByRole('button', { name: 'Switch to RGB' }));

      expect(mockOnChange).not.toHaveBeenCalled();
    });

    it('disables the output-format radio when outputFormat prop is set (controlled)', () => {
      render(
        <ColorPicker color="#ff0044" onChange={mockOnChange} outputFormat="rgb" showSettings />,
      );

      fireEvent.click(screen.getByTestId('SettingsTrigger'));

      const outputGroup = screen
        .getByText('Output format')
        .closest('[data-testid="RadioGroup"]') as HTMLElement;

      expect(outputGroup).toHaveAttribute('aria-disabled', 'true');

      mockOnChange.mockClear();
      fireEvent.click(within(outputGroup).getByRole('radio', { name: 'Hex' }));

      expect(mockOnChange).not.toHaveBeenCalled();
    });

    it('disables the display-format radio when displayFormat prop is set (controlled)', () => {
      render(<ColorPicker color="#ff0044" displayFormat="hex" showSettings />);

      fireEvent.click(screen.getByTestId('SettingsTrigger'));

      const displayGroup = screen
        .getByText('Display format')
        .closest('[data-testid="RadioGroup"]') as HTMLElement;

      expect(displayGroup).toHaveAttribute('aria-disabled', 'true');
    });

    it('re-emits when outputFormat prop changes (controlled)', () => {
      const { rerender } = render(
        <ColorPicker color="#ff0044" onChange={mockOnChange} outputFormat="hex" />,
      );

      mockOnChange.mockClear();
      rerender(<ColorPicker color="#ff0044" onChange={mockOnChange} outputFormat="rgb" />);

      expect(mockOnChange).toHaveBeenCalledTimes(1);
      expect(mockOnChange.mock.calls[0][0]).toMatch(/^rgb\(/);
    });

    it('updates visible value when displayFormat prop changes; does not call onChange', () => {
      const { rerender } = render(
        <ColorPicker
          color="oklch(0.5 0.1 120)"
          displayFormat="hex"
          onChange={mockOnChange}
          showColorInput
        />,
      );

      mockOnChange.mockClear();
      rerender(
        <ColorPicker
          color="oklch(0.5 0.1 120)"
          displayFormat="oklch"
          onChange={mockOnChange}
          showColorInput
        />,
      );

      expect((screen.getByLabelText('Color value') as HTMLInputElement).value).toMatch(/^oklch\(/);
      expect(mockOnChange).not.toHaveBeenCalled();
    });

    it('re-emits when precision prop changes', () => {
      const { rerender } = render(
        <ColorPicker
          color="oklch(0.5 0.1 120)"
          onChange={mockOnChange}
          outputFormat="oklch"
          precision={5}
        />,
      );

      mockOnChange.mockClear();
      rerender(
        <ColorPicker
          color="oklch(0.5 0.1 120)"
          onChange={mockOnChange}
          outputFormat="oklch"
          precision={1}
        />,
      );

      expect(mockOnChange).toHaveBeenCalledTimes(1);
      expect(mockOnChange.mock.calls[0][0]).toMatch(/^oklch\(/);
    });

    it('does not re-emit on precision change when output is hex', () => {
      const { rerender } = render(
        <ColorPicker color="#ff0044" onChange={mockOnChange} outputFormat="hex" precision={5} />,
      );

      mockOnChange.mockClear();
      rerender(
        <ColorPicker color="#ff0044" onChange={mockOnChange} outputFormat="hex" precision={2} />,
      );

      expect(mockOnChange).not.toHaveBeenCalled();
    });

    it('re-emits when showAlpha prop toggles off and current alpha is < 1', () => {
      const { rerender } = render(
        <ColorPicker
          color="rgba(255, 0, 68, 0.5)"
          onChange={mockOnChange}
          outputFormat="rgb"
          showAlpha
        />,
      );

      mockOnChange.mockClear();
      rerender(
        <ColorPicker
          color="rgba(255, 0, 68, 0.5)"
          onChange={mockOnChange}
          outputFormat="rgb"
          showAlpha={false}
        />,
      );

      expect(mockOnChange).toHaveBeenCalledTimes(1);
      expect(mockOnChange.mock.calls[0][0]).not.toMatch(/\//);
    });

    it('applies settingsMenu slots when the menu opens', () => {
      render(
        <ColorPicker
          classNames={{
            settingsMenu: { trigger: 'slot-settings-trigger', menu: 'slot-settings-menu' },
          }}
          color="#ff0044"
          showSettings
        />,
      );

      const trigger = screen.getByTestId('SettingsTrigger');

      expect(trigger).toHaveClass('slot-settings-trigger');
      fireEvent.click(trigger);
      expect(screen.getByTestId('SettingsMenu')).toHaveClass('slot-settings-menu');
    });
  });

  describe('labels', () => {
    beforeEach(() => {
      (globalThis as unknown as { EyeDropper: unknown }).EyeDropper = function EyeDropperMock() {
        return { open: () => Promise.resolve({ sRGBHex: '#000000' }) };
      };
    });

    it('renders default English aria-labels when no labels prop is passed', () => {
      render(<ColorPicker color="#ff0044" showAlpha showEyeDropper showGlobalHue showSettings />);

      expect(screen.getByRole('button', { name: 'Pick color from screen' })).toBeInTheDocument();
      expect(screen.getByLabelText('Color value')).toBeInTheDocument();
      expect(screen.getByRole('button', { name: 'Color format settings' })).toBeInTheDocument();
      expect(screen.getByRole('slider', { name: 'GlobalHue' })).toBeInTheDocument();
      expect(screen.getByRole('slider', { name: 'Alpha' })).toBeInTheDocument();
    });

    it('overrides chrome aria-labels via labels prop', () => {
      render(
        <ColorPicker
          color="#ff0044"
          labels={{
            eyeDropper: 'Pipette',
            colorInput: 'Hex code',
          }}
          showEyeDropper
        />,
      );

      expect(screen.getByRole('button', { name: 'Pipette' })).toBeInTheDocument();
      expect(screen.getByLabelText('Hex code')).toBeInTheDocument();
    });

    it('isolates rgbSliders labels from channelInputs labels', () => {
      render(
        <ColorPicker
          color="#ff0044"
          defaultMode="rgb"
          labels={{ rgbSliders: { r: { ariaLabel: 'Rouge' } } }}
        />,
      );

      // Slider gets the override, NumericInputs are inline so they share too
      // (both inside RGBSliders) — but DEFAULT label persists in any other component.
      expect(screen.getByRole('slider', { name: 'Rouge' })).toBeInTheDocument();
    });

    it('renders alpha glyph in standalone ChannelInputs row via labels.channelInputs.a', () => {
      render(
        <ColorPicker
          color="#ff0044"
          labels={{ channelInputs: { a: { label: 'Op', ariaLabel: 'Opacity' } } }}
          showAlpha
          showSliders={false}
        />,
      );

      expect(screen.getByLabelText('Opacity')).toBeInTheDocument();
      expect(screen.getByText('Op')).toBeInTheDocument();
    });

    it('renders custom toolbar AlphaSlider label and ariaLabel', () => {
      render(
        <ColorPicker
          color="#ff0044"
          labels={{
            alphaSlider: { label: <span data-testid="alpha-glyph">A</span>, ariaLabel: 'Opacity' },
          }}
          showAlpha
        />,
      );

      expect(screen.getByRole('slider', { name: 'Opacity' })).toBeInTheDocument();
      expect(screen.getByTestId('alpha-glyph')).toBeInTheDocument();
    });

    it('replaces ModeSelector visible text and aria-label per mode', () => {
      render(
        <ColorPicker
          color="#ff0044"
          labels={{ modeSelector: { oklch: { label: 'OK', ariaLabel: 'OKLCH mode' } } }}
        />,
      );

      expect(screen.getByRole('button', { name: 'OKLCH mode' })).toBeInTheDocument();
      expect(screen.getByText('OK')).toBeInTheDocument();
    });

    it('overrides SettingsMenu chrome strings', () => {
      render(
        <ColorPicker
          color="#ff0044"
          labels={{
            settingsMenu: {
              trigger: 'Format settings',
              title: 'Préférences',
              close: 'Fermer la fenêtre',
              done: 'Fermer',
              displayFormat: 'Affichage',
              outputFormat: 'Sortie',
            },
          }}
          showSettings
        />,
      );

      const trigger = screen.getByRole('button', { name: 'Format settings' });

      fireEvent.click(trigger);

      expect(screen.getByText('Préférences')).toBeInTheDocument();
      expect(screen.getByRole('button', { name: 'Fermer la fenêtre' })).toBeInTheDocument();
      expect(screen.getByText('Fermer')).toBeInTheDocument();
      expect(screen.getByText('Affichage')).toBeInTheDocument();
      expect(screen.getByText('Sortie')).toBeInTheDocument();
    });
  });

  describe('Mode change callback', () => {
    it('fires onChangeMode when the switcher changes mode', () => {
      const onChangeMode = vi.fn();

      render(<ColorPicker color="#ff0044" defaultMode="hsl" onChangeMode={onChangeMode} />);

      fireEvent.click(screen.getByRole('button', { name: 'Switch to OKLCH' }));

      expect(onChangeMode).toHaveBeenCalledWith('oklch');
    });

    it('does not fire onChangeMode when clicking the current mode', () => {
      const onChangeMode = vi.fn();

      render(<ColorPicker color="#ff0044" defaultMode="hsl" onChangeMode={onChangeMode} />);

      fireEvent.click(screen.getByRole('button', { name: 'Switch to HSL' }));

      expect(onChangeMode).not.toHaveBeenCalled();
    });
  });

  describe('Display format', () => {
    it('displays hex when displayFormat="hex" regardless of mode', () => {
      render(<ColorPicker color="#ff0044" displayFormat="hex" />);

      const input = screen.getByLabelText('Color value') as HTMLInputElement;

      expect(input.value).toMatch(/^#[\da-f]{6}$/i);
    });

    it('displays oklch in OKLCH mode with displayFormat="auto"', () => {
      render(<ColorPicker color="#ff0044" />);

      const input = screen.getByLabelText('Color value') as HTMLInputElement;

      expect(input.value).toMatch(/^oklch\(/);
    });
  });

  describe('Alpha', () => {
    it('reads alpha from typed 8-digit hex', () => {
      render(<ColorPicker onChange={mockOnChange} showAlpha />);

      fireEvent.change(screen.getByRole('textbox', { name: 'Color value' }), {
        target: { value: '#ff000080' },
      });

      expect(
        Number(screen.getByRole('slider', { name: 'Alpha' }).getAttribute('aria-valuenow')),
      ).toBeCloseTo(0.5, 2);
      expect(mockOnChange).toHaveBeenCalledTimes(1);
    });

    it('emits a color with alpha suffix when alpha is dragged below 1', () => {
      const onChange = vi.fn();

      render(<ColorPicker color="#ff0044" onChange={onChange} showAlpha />);
      const slider = screen.getByRole('slider', { name: 'Alpha' });

      fireEvent.keyDown(slider, { key: 'Home' });

      expect(onChange).toHaveBeenCalled();
      const last = onChange.mock.calls.at(-1)?.[0] as string;

      expect(last).toMatch(/\/\s*0/);
    });

    it.each(['rgb(255 0 0 / 50)', 'rgb(300 0 0)', 'oklch(1.5 0.1 30)'])(
      'clamps the out-of-range color %s',
      color => {
        const { unmount } = render(<ColorPicker color={color} showAlpha />);

        expect(screen.getByRole('slider', { name: 'Alpha' })).toHaveAttribute('aria-valuenow', '1');
        unmount();

        const { rerender } = render(<ColorPicker color="#ff004480" showAlpha />);

        rerender(<ColorPicker color={color} showAlpha />);

        expect(screen.getByRole('slider', { name: 'Alpha' })).toHaveAttribute('aria-valuenow', '1');
      },
    );

    it('restores the alpha when the color prop returns to its initial value', () => {
      const { rerender } = render(<ColorPicker color="#ff004480" showAlpha />);

      rerender(<ColorPicker color="#0000ff" showAlpha />);
      expect(screen.getByRole('slider', { name: 'Alpha' })).toHaveAttribute('aria-valuenow', '1');

      rerender(<ColorPicker color="#ff004480" showAlpha />);
      expect(screen.getByRole('slider', { name: 'Alpha' })).toHaveAttribute('aria-valuenow', '0.5');
    });

    it('emits without alpha when alpha is 1', () => {
      const onChange = vi.fn();

      // Start below 1 so `End` actually changes the value and triggers an emit.
      render(<ColorPicker color="rgb(255 0 68 / 0.5)" onChange={onChange} showAlpha />);
      const slider = screen.getByRole('slider', { name: 'Alpha' });

      fireEvent.keyDown(slider, { key: 'End' });

      const last = onChange.mock.calls.at(-1)?.[0] as string;

      expect(last).not.toMatch(/\/\s*/);
    });

    it('ignores alpha in external color when showAlpha is false', () => {
      const onChange = vi.fn();

      render(<ColorPicker color="rgb(255 0 68 / 0.5)" onChange={onChange} />);

      fireEvent.keyDown(screen.getByRole('slider', { name: /hue/i }), { key: 'ArrowRight' });

      const last = onChange.mock.calls.at(-1)?.[0] as string;

      expect(last).not.toMatch(/\/\s*0\.5/);
    });

    it('reflects alpha from the color prop when the prop changes under showAlpha', () => {
      const { rerender } = render(<ColorPicker color="rgb(255 0 68 / 1)" showAlpha />);

      expect(screen.getByRole('slider', { name: 'Alpha' })).toHaveAttribute('aria-valuenow', '1');

      rerender(<ColorPicker color="rgb(255 0 68 / 0.5)" showAlpha />);

      expect(screen.getByRole('slider', { name: 'Alpha' })).toHaveAttribute('aria-valuenow', '0.5');
    });
  });

  describe('Mode switching', () => {
    it('switches from HSL to OKLCH on button click', () => {
      render(<Controlled defaultMode="hsl" />);

      fireEvent.click(screen.getByRole('button', { name: 'Switch to OKLCH' }));

      expect(screen.getByTestId('OKLCHPanel')).toBeInTheDocument();
      expect(screen.queryByTestId('SaturationPanel')).not.toBeInTheDocument();
    });

    it('switches from OKLCH back to HSL', () => {
      render(<Controlled />);

      fireEvent.click(screen.getByRole('button', { name: 'Switch to HSL' }));

      expect(screen.queryByTestId('OKLCHPanel')).not.toBeInTheDocument();
      expect(screen.getByTestId('SaturationPanel')).toBeInTheDocument();
    });

    it('keeps a SaturationPanel edit when switching to OKLCH', () => {
      render(<Controlled defaultMode="hsl" />);

      fireEvent.keyDown(screen.getByTestId('SaturationPanel'), {
        key: 'ArrowDown',
        shiftKey: true,
      });

      const edited = mockOnChange.mock.lastCall?.[0] as string;

      expect(screen.getByRole('textbox', { name: 'Color value' })).toHaveValue(edited);

      fireEvent.click(screen.getByRole('button', { name: 'Switch to OKLCH' }));

      const switched = mockOnChange.mock.lastCall?.[0] as string;

      expect(convertCSS(switched, 'hex')).toBe(edited);
    });

    it('keeps an OKLCHPanel edit when switching to HSL', () => {
      render(<Controlled />);

      fireEvent.keyDown(screen.getByTestId('OKLCHPanel'), { key: 'ArrowDown', shiftKey: true });

      const edited = mockOnChange.mock.lastCall?.[0] as string;

      fireEvent.click(screen.getByRole('button', { name: 'Switch to HSL' }));

      expect(mockOnChange.mock.lastCall?.[0]).toBe(convertCSS(edited, 'hex'));
    });

    it('updates the HSL sliders after an edit that left the hex unchanged', () => {
      render(<Controlled defaultMode="hsl" initial="#000000" />);
      const hue = screen.getByRole('textbox', { name: 'Hue' });

      fireEvent.focus(hue);
      fireEvent.change(hue, { target: { value: '120' } });
      fireEvent.blur(hue);

      fireEvent.change(screen.getByRole('textbox', { name: 'Color value' }), {
        target: { value: '#ff0000' },
      });

      expect(screen.getByRole('textbox', { name: 'Hue' })).toHaveValue('0');
      expect(screen.getByRole('textbox', { name: 'Saturation' })).toHaveValue('100');
      expect(screen.getByRole('textbox', { name: 'Lightness' })).toHaveValue('50');
    });
  });

  describe('Emission (output follows resolved format)', () => {
    it('emits hex in HSL mode with default (auto) output format', () => {
      render(<Controlled defaultMode="hsl" />);
      const panel = screen.getByTestId('SaturationPanel');

      mockRect(panel, { left: 0, top: 0, width: 200, height: 100 });
      fireEvent.pointerDown(panel, { clientX: 100, clientY: 50, pointerId: 1 });

      expect(mockOnChange).toHaveBeenCalled();
      expect(mockOnChange.mock.calls[0][0]).toMatch(/^#[\da-f]{6}$/i);
    });

    it('emits OKLCH when OKLCHPanel is dragged in OKLCH mode', () => {
      render(<Controlled />);
      const panel = screen.getByTestId('OKLCHPanel');

      mockRect(panel, { left: 0, top: 0, width: 256, height: 128 });
      fireEvent.pointerDown(panel, { clientX: 128, clientY: 64, pointerId: 1 });

      expect(mockOnChange.mock.calls[0][0]).toMatch(/^oklch\(/);
    });

    it('emits hex when the hue slider changes in HSL mode', () => {
      render(<Controlled defaultMode="hsl" />);

      fireEvent.keyDown(screen.getByRole('slider', { name: /hue/i }), { key: 'ArrowRight' });

      expect(mockOnChange.mock.calls[0][0]).toMatch(/^#[\da-f]{6}$/i);
    });

    it('clamps chroma when an OKLCH ChannelInputs lightness change would strand it past the new max', () => {
      // Start at the green peak with chroma at its P3 max; dropping lightness shrinks the
      // max, so the kept-constant chroma must be clamped down at the input boundary.
      const startMax = getP3MaxChroma({ l: 0.85, c: 0, h: 121.83 });

      render(
        <ColorPicker
          color={`oklch(0.85 ${startMax} 121.83)`}
          onChange={mockOnChange}
          showColorInput={false}
          showSliders={false}
        />,
      );

      const lInput = screen.getAllByRole('textbox')[0];

      fireEvent.focus(lInput);
      fireEvent.change(lInput, { target: { value: '40' } });

      const emitted = mockOnChange.mock.calls.at(-1)?.[0];
      const { c, h, l } = parseCSS(emitted, 'oklch');

      expect(c).toBeLessThanOrEqual(getP3MaxChroma({ l, c: 0, h }) + 1e-6);
      expect(c).toBeLessThan(0.4);
    });

    it('emits OKLCH when the hue slider changes in OKLCH mode', () => {
      render(<Controlled />);

      fireEvent.keyDown(screen.getByRole('slider', { name: /hue/i }), { key: 'ArrowRight' });

      expect(mockOnChange.mock.calls[0][0]).toMatch(/^oklch\(/);
    });

    it('emits hex when the toolbar hue bar changes in HSL mode', () => {
      render(
        <ColorPicker
          color="#ff0044"
          defaultMode="hsl"
          onChange={mockOnChange}
          showGlobalHue
          showSliders={false}
        />,
      );

      fireEvent.keyDown(screen.getByRole('slider', { name: 'GlobalHue' }), { key: 'ArrowRight' });

      expect(mockOnChange.mock.calls[0][0]).toMatch(/^#[\da-f]{6}$/i);
    });

    it('emits OKLCH when the toolbar hue bar changes in OKLCH mode', () => {
      render(
        <ColorPicker
          color="oklch(0.5 0.1 120)"
          onChange={mockOnChange}
          showGlobalHue
          showSliders={false}
        />,
      );

      fireEvent.keyDown(screen.getByRole('slider', { name: 'GlobalHue' }), { key: 'ArrowRight' });

      expect(mockOnChange.mock.calls[0][0]).toMatch(/^oklch\(/);
    });

    it('emits hex when ColorInput is used in HSL mode', () => {
      render(<Controlled defaultMode="hsl" />);
      const input = screen.getByLabelText('Color value');

      fireEvent.focus(input);
      fireEvent.change(input, { target: { value: '#00ff00' } });

      expect(mockOnChange.mock.calls[0][0]).toMatch(/^#[\da-f]{6}$/i);
    });

    it('respects outputFormat="oklch" override in HSL mode', () => {
      render(
        <ColorPicker
          color="#ff0044"
          defaultMode="hsl"
          onChange={mockOnChange}
          outputFormat="oklch"
        />,
      );

      fireEvent.keyDown(screen.getByRole('slider', { name: /hue/i }), { key: 'ArrowRight' });

      expect(mockOnChange.mock.calls[0][0]).toMatch(/^oklch\(/);
    });

    it('respects outputFormat="rgb" in OKLCH mode', () => {
      render(<ColorPicker color="#ff0044" onChange={mockOnChange} outputFormat="rgb" />);

      fireEvent.keyDown(screen.getByRole('slider', { name: /hue/i }), { key: 'ArrowRight' });

      expect(mockOnChange.mock.calls[0][0]).toMatch(/^rgb\(/);
    });

    it('respects precision on emitted oklch output', () => {
      render(
        <ColorPicker color="#ff0044" onChange={mockOnChange} outputFormat="oklch" precision={2} />,
      );

      fireEvent.keyDown(screen.getByRole('slider', { name: /hue/i }), { key: 'ArrowRight' });

      const emitted = mockOnChange.mock.calls[0][0] as string;

      expect(emitted).toMatch(/^oklch\(/);
      const numbers = emitted.match(/\d+(?:\.\d+)?/g) ?? [];

      for (const token of numbers) {
        const decimals = token.split('.')[1]?.length ?? 0;

        expect(decimals).toBeLessThanOrEqual(2);
      }
    });

    it('treats precision=0 as the minimum of 1', () => {
      render(
        <ColorPicker color="#ff0044" onChange={mockOnChange} outputFormat="oklch" precision={0} />,
      );

      fireEvent.keyDown(screen.getByRole('slider', { name: /hue/i }), { key: 'ArrowRight' });

      const emitted = mockOnChange.mock.calls[0][0] as string;

      expect(emitted).toBe('oklch(60% 0.3 20)');
    });

    it('ignores precision for hex output', () => {
      render(
        <ColorPicker
          color="#ff0044"
          defaultMode="hsl"
          onChange={mockOnChange}
          outputFormat="hex"
          precision={2}
        />,
      );

      fireEvent.keyDown(screen.getByRole('slider', { name: /hue/i }), { key: 'ArrowRight' });

      expect(mockOnChange.mock.calls[0][0]).toMatch(/^#[\da-f]{6}$/i);
    });
  });

  describe('External prop sync', () => {
    it('updates internal state when color prop changes', () => {
      const { rerender } = render(
        <ColorPicker color="#ff0000" defaultMode="hsl" onChange={mockOnChange} />,
      );
      const input = screen.getByLabelText('Color value');

      expect((input as HTMLInputElement).value).toBe('#ff0000');

      rerender(<ColorPicker color="#00ff00" defaultMode="hsl" onChange={mockOnChange} />);

      expect((input as HTMLInputElement).value).toBe('#00ff00');
    });

    it('does not re-emit when the prop matches the last emitted value', () => {
      const { rerender } = render(<ColorPicker color="#ff0000" onChange={mockOnChange} />);

      // A drag emits a new OKLCH value and sets lastEmittedRef
      fireEvent.keyDown(screen.getByRole('slider', { name: /hue/i }), { key: 'ArrowRight' });
      const emitted = mockOnChange.mock.calls[0][0];

      mockOnChange.mockClear();

      // Parent "echoes" that value back as the color prop
      rerender(<ColorPicker color={emitted} onChange={mockOnChange} />);

      // No re-emit should occur
      expect(mockOnChange).not.toHaveBeenCalled();
    });
  });

  describe('Hue continuity across modes', () => {
    it('preserves hue when switching HSL → OKLCH', () => {
      render(<Controlled defaultMode="hsl" initial="hsl(120 100% 50%)" />);
      const hueBefore = screen.getByRole('slider', { name: /hue/i }).getAttribute('aria-valuenow');

      fireEvent.click(screen.getByRole('button', { name: 'Switch to OKLCH' }));

      const hueAfter = screen.getByRole('slider', { name: /hue/i }).getAttribute('aria-valuenow');

      // HSL hue and OKLCH hue are not the same number, but both should be non-null
      // and reflect a green-ish hue (OKLCH green is ~142).
      expect(hueBefore).not.toBeNull();
      expect(hueAfter).not.toBeNull();
      expect(Number(hueAfter)).toBeGreaterThan(100);
      expect(Number(hueAfter)).toBeLessThan(180);
    });
  });

  describe('ChannelInputs without sliders', () => {
    it('keeps the HSL hue at S=0 so it can be edited', () => {
      render(
        <ColorPicker
          color="#0088ff"
          defaultMode="hsl"
          onChange={mockOnChange}
          showSliders={false}
        />,
      );

      typeInto('Saturation', '0');

      expect(screen.getByRole('textbox', { name: 'Hue' })).toHaveValue('208');

      typeInto('Hue', '120');
      typeInto('Saturation', '100');

      expect(screen.getByRole('textbox', { name: 'Hue' })).toHaveValue('120');
      expect(mockOnChange.mock.lastCall?.[0]).toBe('#00ff00');
    });

    it('keeps the OKLCH hue when chroma goes to 0 and back', () => {
      render(
        <ColorPicker color="oklch(60% 0.15 250)" onChange={mockOnChange} showSliders={false} />,
      );
      const chroma = screen.getByRole('textbox', { name: 'Chroma' });

      fireEvent.focus(chroma);
      fireEvent.change(chroma, { target: { value: '0' } });

      expect(screen.getByRole('textbox', { name: 'Hue' })).toHaveValue('250.0');

      fireEvent.change(chroma, { target: { value: '0.1' } });

      expect(parseCSS(mockOnChange.mock.lastCall?.[0] as string, 'oklch').h).toBe(250);
    });
  });

  describe('Zero chroma', () => {
    it('keeps the OKLCH hue when chroma goes to 0 and back', () => {
      render(<Controlled initial="oklch(60% 0.15 250)" />);
      const chroma = screen.getByRole('slider', { name: 'Chroma' });

      fireEvent.keyDown(chroma, { key: 'Home' });

      expect(screen.getByRole('textbox', { name: 'Hue' })).toHaveValue('250.0');

      fireEvent.keyDown(chroma, { key: 'ArrowRight', shiftKey: true });

      expect(parseCSS(mockOnChange.mock.lastCall?.[0] as string, 'oklch').h).toBe(250);
    });
  });

  describe('Hue at gray', () => {
    const globalHue = () =>
      Number(screen.getByRole('slider', { name: 'GlobalHue' }).getAttribute('aria-valuenow'));
    const channelHue = () =>
      Number(screen.getByRole('slider', { name: 'Hue' }).getAttribute('aria-valuenow'));

    it('sends an OKLCH slider hue edit at zero chroma to the picker', () => {
      render(<ColorPicker color="oklch(60% 0.15 250)" onChange={mockOnChange} showGlobalHue />);

      fireEvent.keyDown(screen.getByRole('slider', { name: 'Chroma' }), { key: 'Home' });
      typeInto('Hue', '120');

      expect(globalHue()).toBe(120);
      expect(channelHue()).toBe(120);

      fireEvent.keyDown(screen.getByRole('slider', { name: 'Chroma' }), {
        key: 'ArrowRight',
        shiftKey: true,
      });

      expect(parseCSS(mockOnChange.mock.lastCall?.[0] as string, 'oklch').h).toBeCloseTo(120, 0);
    });

    it('shows a global hue edit at zero chroma in the OKLCH sliders', () => {
      render(<ColorPicker color="oklch(60% 0.15 250)" onChange={mockOnChange} showGlobalHue />);

      fireEvent.keyDown(screen.getByRole('slider', { name: 'Chroma' }), { key: 'Home' });
      fireEvent.keyDown(screen.getByRole('slider', { name: 'GlobalHue' }), {
        key: 'ArrowRight',
        shiftKey: true,
      });

      expect(globalHue()).not.toBe(250);
      expect(channelHue()).toBe(globalHue());
    });

    it('keeps the hue in the HSL sliders after switching modes at zero chroma', () => {
      render(<ColorPicker color="oklch(60% 0.15 250)" onChange={mockOnChange} showGlobalHue />);
      const hsvHue = parseCSS(convertCSS('oklch(60% 0.15 250)', 'hex'), 'hsl').h;

      fireEvent.keyDown(screen.getByRole('slider', { name: 'Chroma' }), { key: 'Home' });
      fireEvent.click(screen.getByRole('button', { name: 'Switch to HSL' }));

      expect(channelHue()).toBeCloseTo(hsvHue, 0);
      expect(channelHue()).toBe(globalHue());

      fireEvent.keyDown(screen.getByRole('slider', { name: 'Saturation' }), { key: 'End' });

      expect(parseCSS(mockOnChange.mock.lastCall?.[0] as string, 'hsl').h).toBeCloseTo(hsvHue, 0);
    });

    it('sends an HSL slider hue edit at zero saturation to the picker', () => {
      render(
        <ColorPicker color="#0088ff" defaultMode="hsl" onChange={mockOnChange} showGlobalHue />,
      );

      fireEvent.keyDown(screen.getByRole('slider', { name: 'Saturation' }), { key: 'Home' });
      typeInto('Hue', '120');

      expect(globalHue()).toBe(120);

      fireEvent.keyDown(screen.getByRole('slider', { name: 'Saturation' }), { key: 'End' });

      expect(mockOnChange.mock.lastCall?.[0]).toBe('#00ff00');
    });

    it('keeps ChannelInputs and the global hue on the same hue at zero chroma', () => {
      render(
        <ColorPicker
          color="oklch(60% 0.15 250)"
          onChange={mockOnChange}
          showGlobalHue
          showSliders={false}
        />,
      );

      typeInto('Chroma', '0');
      typeInto('Hue', '120');

      expect(globalHue()).toBe(120);

      fireEvent.keyDown(screen.getByRole('slider', { name: 'GlobalHue' }), {
        key: 'ArrowRight',
        shiftKey: true,
      });

      expect(screen.getByRole('textbox', { name: 'Hue' })).toHaveValue(globalHue().toFixed(1));
    });

    it.each([
      ['sliders', true],
      ['inputs', false],
    ])('follows the global hue in HSL %s when S rounds to gray', (_, showSliders) => {
      render(
        <ColorPicker
          color="#0088ff"
          defaultMode="hsl"
          onChange={mockOnChange}
          showGlobalHue
          showSliders={showSliders}
        />,
      );

      typeInto('Lightness', '11');
      typeInto('Saturation', '1');

      expect(mockOnChange.mock.lastCall?.[0]).toBe('#1c1c1c');

      fireEvent.keyDown(screen.getByRole('slider', { name: 'GlobalHue' }), {
        key: 'ArrowRight',
        shiftKey: true,
      });

      expect(screen.getByRole('textbox', { name: 'Hue' })).toHaveValue(`${globalHue()}`);

      typeInto('Saturation', '80');

      // 8-bit hex at L=11 only holds the hue to a few degrees.
      const { h } = parseCSS(mockOnChange.mock.lastCall?.[0] as string, 'hsl');

      expect(Math.abs(h - globalHue())).toBeLessThan(3);
    });

    it('carries an OKLCH hue edit at gray into HSL mode', () => {
      render(<ColorPicker color="oklch(60% 0.15 250)" onChange={mockOnChange} showGlobalHue />);

      fireEvent.keyDown(screen.getByRole('slider', { name: 'Chroma' }), { key: 'Home' });
      typeInto('Hue', '120');
      fireEvent.click(screen.getByRole('button', { name: 'Switch to HSL' }));
      fireEvent.keyDown(screen.getByRole('slider', { name: 'Saturation' }), { key: 'End' });

      expect(channelHue()).toBeCloseTo(oklchHueToSrgbHsvHue(120), 1);

      // Full saturation bends the OKLCH hue a few degrees; the bug lands near 250.
      const { h } = parseCSS(mockOnChange.mock.lastCall?.[0] as string, 'oklch');

      expect(Math.abs(h - 120)).toBeLessThan(10);
    });

    it('carries an HSL hue edit at gray into OKLCH mode', () => {
      render(
        <ColorPicker color="#0088ff" defaultMode="hsl" onChange={mockOnChange} showGlobalHue />,
      );

      fireEvent.keyDown(screen.getByRole('slider', { name: 'Saturation' }), { key: 'Home' });
      typeInto('Hue', '120');
      fireEvent.click(screen.getByRole('button', { name: 'Switch to OKLCH' }));
      fireEvent.keyDown(screen.getByRole('slider', { name: 'Chroma' }), {
        key: 'ArrowRight',
        shiftKey: true,
      });

      expect(channelHue()).toBeCloseTo(hsvHueToOklchHue(120), 1);
      expect(parseCSS(mockOnChange.mock.lastCall?.[0] as string, 'hsl').h).toBeCloseTo(120, 0);
    });
  });

  describe('Drag integration', () => {
    it('firing a full drag on the OKLCHPanel emits multiple OKLCH values', () => {
      render(<Controlled />);
      const panel = screen.getByTestId('OKLCHPanel');

      mockRect(panel, { left: 0, top: 0, width: 200, height: 100 });

      firePointerDrag(panel, [
        { x: 0, y: 100 },
        { x: 100, y: 50 },
        { x: 200, y: 0 },
      ]);

      expect(mockOnChange.mock.calls.length).toBeGreaterThanOrEqual(3);

      for (const [value] of mockOnChange.mock.calls) {
        expect(value).toMatch(/^oklch\(/);
      }
    });
  });

  describe('Lifecycle callbacks', () => {
    it('emits onChangeStart and onChangeEnd around a panel drag', () => {
      const onChangeStart = vi.fn();
      const onChangeEnd = vi.fn();

      render(
        <ColorPicker color="#ff0044" onChangeEnd={onChangeEnd} onChangeStart={onChangeStart} />,
      );
      const panel = screen.getByTestId('OKLCHPanel');

      mockRect(panel, { left: 0, top: 0, width: 200, height: 100 });
      firePointerDrag(panel, [
        { x: 0, y: 100 },
        { x: 200, y: 0 },
      ]);
      fireEvent.lostPointerCapture(panel, { pointerId: 1 });

      expect(onChangeStart).toHaveBeenCalledTimes(1);
      expect(onChangeEnd).toHaveBeenCalledTimes(1);
      expect(onChangeStart.mock.calls[0][0]).toMatch(/^oklch\(/);
      expect(onChangeEnd.mock.calls[0][0]).toMatch(/^oklch\(/);
    });

    it('emits onChangeStart and onChangeEnd around a channel slider drag', () => {
      const onChangeStart = vi.fn();
      const onChangeEnd = vi.fn();

      render(
        <ColorPicker color="#ff0044" onChangeEnd={onChangeEnd} onChangeStart={onChangeStart} />,
      );
      const lightnessTrack = screen.getByRole('slider', { name: 'Lightness' }).parentElement!;

      mockRect(lightnessTrack, { left: 0, top: 0, width: 200, height: 12 });
      firePointerDrag(lightnessTrack, [
        { x: 50, y: 6 },
        { x: 150, y: 6 },
      ]);
      fireEvent.lostPointerCapture(lightnessTrack, { pointerId: 1 });

      expect(onChangeStart).toHaveBeenCalledTimes(1);
      expect(onChangeEnd).toHaveBeenCalledTimes(1);
    });

    it('onChangeEnd receives the same color as the last onChange after a panel drag', () => {
      const onChange = vi.fn();
      const onChangeEnd = vi.fn();

      render(<ColorPicker color="#ff0044" onChange={onChange} onChangeEnd={onChangeEnd} />);
      const panel = screen.getByTestId('OKLCHPanel');

      mockRect(panel, { left: 0, top: 0, width: 200, height: 100 });
      firePointerDrag(panel, [
        { x: 25, y: 75 },
        { x: 100, y: 50 },
        { x: 175, y: 25 },
      ]);
      fireEvent.lostPointerCapture(panel, { pointerId: 1 });

      expect(onChangeEnd).toHaveBeenCalledTimes(1);
      const lastChange = onChange.mock.calls.at(-1)?.[0];

      expect(onChangeEnd.mock.calls[0][0]).toBe(lastChange);
    });

    it('onChangeEnd receives the same color as the last onChange after a SaturationPanel drag', () => {
      const onChange = vi.fn();
      const onChangeEnd = vi.fn();

      render(
        <ColorPicker
          color="#ff0044"
          defaultMode="hsl"
          onChange={onChange}
          onChangeEnd={onChangeEnd}
        />,
      );
      const panel = screen.getByTestId('SaturationPanel');

      mockRect(panel, { left: 0, top: 0, width: 200, height: 100 });
      firePointerDrag(panel, [
        { x: 25, y: 75 },
        { x: 100, y: 50 },
        { x: 175, y: 25 },
      ]);
      fireEvent.lostPointerCapture(panel, { pointerId: 1 });

      expect(onChangeEnd).toHaveBeenCalledTimes(1);
      const lastChange = onChange.mock.calls.at(-1)?.[0];

      expect(onChangeEnd.mock.calls[0][0]).toBe(lastChange);
    });

    it('Start fires with the pre-drag color and End fires with the post-drag color', () => {
      const onChangeStart = vi.fn();
      const onChangeEnd = vi.fn();

      render(
        <ColorPicker color="#ff0044" onChangeEnd={onChangeEnd} onChangeStart={onChangeStart} />,
      );
      const panel = screen.getByTestId('OKLCHPanel');

      mockRect(panel, { left: 0, top: 0, width: 200, height: 100 });
      firePointerDrag(panel, [
        { x: 0, y: 100 },
        { x: 200, y: 0 },
      ]);
      fireEvent.lostPointerCapture(panel, { pointerId: 1 });

      const startValue = onChangeStart.mock.calls[0][0];
      const endValue = onChangeEnd.mock.calls[0][0];

      // Both formatted; Start reflects pre-drag state, End reflects post-drag.
      expect(startValue).toMatch(/^oklch\(/);
      expect(endValue).toMatch(/^oklch\(/);
      expect(startValue).not.toBe(endValue);
    });

    it('keyboard fires onChangeStart immediately and onChangeEnd after 600 ms idle', () => {
      vi.useFakeTimers();

      try {
        const onChangeStart = vi.fn();
        const onChangeEnd = vi.fn();

        render(
          <ColorPicker color="#ff0044" onChangeEnd={onChangeEnd} onChangeStart={onChangeStart} />,
        );
        const sliders = screen.getAllByRole('slider');
        // Lightness is the first OKLCH slider in the channel block.
        const lightnessThumb = sliders[0];

        fireEvent.keyDown(lightnessThumb, { key: 'ArrowRight' });

        expect(onChangeStart).toHaveBeenCalledTimes(1);
        expect(onChangeEnd).not.toHaveBeenCalled();

        act(() => {
          vi.advanceTimersByTime(KEYBOARD_IDLE_MS);
        });

        expect(onChangeEnd).toHaveBeenCalledTimes(1);
        expect(onChangeEnd.mock.calls[0][0]).toMatch(/^oklch\(/);
        expect(onChangeStart.mock.calls[0][0]).not.toBe(onChangeEnd.mock.calls[0][0]);
      } finally {
        vi.useRealTimers();
      }
    });
  });
});
