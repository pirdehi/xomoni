// @vitest-environment happy-dom
import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { JourneyMagnifier, MAGNIFY_SCALE, MAGNIFY_STEP, glassAt, glassMoved } from './journey-magnifier';

const BOX = { left: 100, top: 50, width: 400, height: 200 };

describe('where the glass is (#736)', () => {
  it('is the pointer in percent of the map, kept within it', () => {
    expect(glassAt(BOX, 300, 150)).toEqual({ x: 50, y: 50 });
    expect(glassAt(BOX, 100, 50)).toEqual({ x: 0, y: 0 });
    expect(glassAt(BOX, 900, -40)).toEqual({ x: 100, y: 0 });
    // A map not laid out yet: the middle.
    expect(glassAt({ left: 0, top: 0, width: 0, height: 0 }, 10, 10)).toEqual({ x: 50, y: 50 });
  });

  it('moves by a step with the arrow keys, never off the map, and not for other keys', () => {
    expect(glassMoved({ x: 50, y: 50 }, 'ArrowRight')).toEqual({ x: 50 + MAGNIFY_STEP, y: 50 });
    expect(glassMoved({ x: 50, y: 50 }, 'ArrowUp')).toEqual({ x: 50, y: 50 - MAGNIFY_STEP });
    expect(glassMoved({ x: 2, y: 98 }, 'ArrowLeft')).toEqual({ x: 0, y: 98 });
    expect(glassMoved({ x: 2, y: 98 }, 'ArrowDown')).toEqual({ x: 2, y: 100 });
    expect(glassMoved({ x: 50, y: 50 }, 'a')).toBeNull();
  });
});

describe('JourneyMagnifier (#736)', () => {
  const setup = () => {
    render(
      <JourneyMagnifier label="Your whole map, under a magnifier">
        <p>The map</p>
      </JourneyMagnifier>,
    );
    const frame = screen.getByRole('group', { name: 'Your whole map, under a magnifier' });
    vi.spyOn(frame, 'getBoundingClientRect').mockReturnValue({
      ...BOX,
      x: 100,
      y: 50,
      right: 500,
      bottom: 250,
      toJSON: () => BOX,
    });
    const content = frame.querySelector<HTMLElement>('[data-part="magnified"]')!;
    return { frame, content };
  };

  it('magnifies around the point pressed, follows the pointer, and is put down by a second press', () => {
    const { frame, content } = setup();
    expect(content.style.transform).toBe('none');
    fireEvent.pointerDown(frame, { button: 0, clientX: 200, clientY: 100 });
    expect(frame).toHaveAttribute('data-magnified');
    expect(content.style.transform).toBe(`scale(${String(MAGNIFY_SCALE)})`);
    expect(content.style.transformOrigin).toBe('25.00% 25.00%');
    fireEvent.pointerMove(frame, { clientX: 500, clientY: 250 });
    expect(content.style.transformOrigin).toBe('100.00% 100.00%');
    fireEvent.pointerDown(frame, { button: 0, clientX: 500, clientY: 250 });
    expect(frame).not.toHaveAttribute('data-magnified');
    expect(content.style.transform).toBe('none');
  });

  it('ignores the pointer while it isn’t magnifying, and any button but the main one', () => {
    const { frame, content } = setup();
    fireEvent.pointerMove(frame, { clientX: 200, clientY: 100 });
    fireEvent.pointerDown(frame, { button: 2, clientX: 200, clientY: 100 });
    expect(content.style.transform).toBe('none');
  });

  it('works from the keyboard: Enter magnifies the middle, the arrows move the glass, Escape puts it down', () => {
    const { frame, content } = setup();
    expect(frame).toHaveAttribute('tabindex', '0');
    expect(screen.getByText(/press Enter, to look closer/)).toBeInTheDocument();
    fireEvent.keyDown(frame, { key: 'Enter' });
    expect(content.style.transformOrigin).toBe('50.00% 50.00%');
    expect(screen.getByText(/press Escape, to put it down/)).toBeInTheDocument();
    fireEvent.keyDown(frame, { key: 'ArrowRight' });
    expect(content.style.transformOrigin).toBe(`${(50 + MAGNIFY_STEP).toFixed(2)}% 50.00%`);
    fireEvent.keyDown(frame, { key: 'Escape' });
    expect(content.style.transform).toBe('none');
    // Space works as Enter does.
    fireEvent.keyDown(frame, { key: ' ' });
    expect(frame).toHaveAttribute('data-magnified');
  });

  it('lets a finger drag the glass over the map, and a tap that doesn’t drag put it down (#736)', () => {
    const { frame, content } = setup();
    const finger = { pointerType: 'touch', pointerId: 7, button: 0 };
    fireEvent.pointerDown(frame, { ...finger, clientX: 200, clientY: 100 });
    expect(content.style.transformOrigin).toBe('25.00% 25.00%');
    // A finger doesn't hover: lifted, its moves change nothing.
    fireEvent.pointerUp(frame, { ...finger, clientX: 200, clientY: 100 });
    fireEvent.pointerMove(frame, { ...finger, clientX: 400, clientY: 200 });
    expect(content.style.transformOrigin).toBe('25.00% 25.00%');
    // Pressed again on the magnified map, it drags the glass, and lifting it keeps the glass up.
    fireEvent.pointerDown(frame, { ...finger, clientX: 300, clientY: 150 });
    expect(frame).toHaveAttribute('data-magnified');
    fireEvent.pointerMove(frame, { ...finger, clientX: 303, clientY: 151 });
    expect(content.style.transformOrigin).toBe('25.00% 25.00%');
    fireEvent.pointerMove(frame, { ...finger, clientX: 400, clientY: 200 });
    expect(content.style.transformOrigin).toBe('75.00% 75.00%');
    fireEvent.pointerUp(frame, { ...finger, clientX: 400, clientY: 200 });
    expect(frame).toHaveAttribute('data-magnified');
    // A tap that doesn't drag puts it down.
    fireEvent.pointerDown(frame, { ...finger, clientX: 400, clientY: 200 });
    fireEvent.pointerUp(frame, { ...finger, clientX: 402, clientY: 201 });
    expect(frame).not.toHaveAttribute('data-magnified');
    expect(content.style.transform).toBe('none');
  });

  it('forgets a finger’s press the browser takes back, without putting the glass down', () => {
    const { frame } = setup();
    const finger = { pointerType: 'touch', pointerId: 8, button: 0 };
    fireEvent.pointerDown(frame, { ...finger, clientX: 200, clientY: 100 });
    fireEvent.pointerUp(frame, finger);
    fireEvent.pointerDown(frame, { ...finger, clientX: 200, clientY: 100 });
    fireEvent.pointerCancel(frame, finger);
    fireEvent.pointerUp(frame, finger);
    expect(frame).toHaveAttribute('data-magnified');
  });
});
