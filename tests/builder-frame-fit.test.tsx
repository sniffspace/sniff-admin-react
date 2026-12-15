import { act, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { AppFrame } from '../src/modules/app-pages/AppFrame';

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

/**
 * Positions a local frame below a toolbar without opening an external page.
 *
 * @param width - The editing area width including the border.
 * @param height - The available browser height.
 * @param top - The distance from the browser top to the visitor viewport.
 * @returns The live iframe and the editor that owns it.
 */
function canvas(width: number, height: number, top: number) {
  vi.stubGlobal('innerHeight', height);
  vi.stubGlobal('innerWidth', width);
  vi.spyOn(Element.prototype, 'clientWidth', 'get').mockReturnValue(width);
  vi.spyOn(HTMLIFrameElement.prototype, 'getBoundingClientRect').mockReturnValue(new DOMRect(0, top, width, 0));
  const editor = render(<AppFrame src="about:blank" title="Visitor" device="phone" liveEdit />);
  return { editor, frame: screen.getByTitle('Visitor') };
}

it('fits a long visitor page below its tools at phone width and after resizing', () => {
  const { frame, editor } = canvas(314, 844, 428);
  expect(frame).toHaveStyle({ width: '390px', height: '500px', transform: 'scale(0.8)' });
  expect(frame.parentElement).toHaveStyle({ width: '312px', height: '400px' });
  vi.stubGlobal('innerHeight', 644);
  act(() => { window.dispatchEvent(new Event('resize')); });
  expect(frame.parentElement).toHaveStyle({ height: '200px' });
  editor.rerender(<AppFrame src="about:blank" title="Visitor" device="computer" liveEdit />);
  expect(frame).toHaveStyle({ width: '1440px' });
  expect(frame.parentElement).toHaveStyle({ width: '312px', height: '200px' });
  fireEvent.load(frame);
  expect(screen.queryByRole('status')).toBeNull();
  editor.unmount();
});

it('preserves the original device dimensions outside the editing canvas', () => {
  const { frame, editor } = canvas(1600, 810, 338);
  editor.rerender(<AppFrame src="about:blank" title="Visitor" device="computer" />);
  expect(frame).toHaveStyle({ width: '1440px', height: '900px' });
  editor.rerender(<AppFrame src="about:blank" title="Visitor" device="phone" />);
  expect(frame).toHaveStyle({ width: '390px', height: '844px' });
  fireEvent.load(frame);
  expect(screen.queryByRole('status')).toBeNull();
  editor.unmount();
});
