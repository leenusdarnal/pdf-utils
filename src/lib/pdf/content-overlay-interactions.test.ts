import { describe, expect, it } from 'vitest';
import {
  clampNumber,
  clampPercent,
  getKeyboardOverlayPatch,
  getPointerOverlayPatch,
  patchOverlayDrafts,
  type PointerGesture
} from './content-overlay-interactions';
import type { PdfContentOverlay } from './content-overlays';

const textOverlay: PdfContentOverlay = {
  type: 'text',
  pageNumber: 1,
  xPercent: 20,
  yPercent: 30,
  text: 'Example',
  fontSize: 18,
  color: '#123456'
};

function gesture(overrides: Partial<PointerGesture> = {}): PointerGesture {
  return {
    id: 4,
    pointerId: 9,
    mode: 'move',
    startX: 10,
    startY: 20,
    startXPercent: 20,
    startYPercent: 30,
    startWidthPercent: 25,
    ...overrides
  };
}

describe('content overlay interaction helpers', () => {
  it('clamps finite values and uses the lower bound for non-finite values', () => {
    expect(clampNumber(12, 1, 10)).toBe(10);
    expect(clampNumber(-2, 1, 10)).toBe(1);
    expect(clampNumber(Number.NaN, 1, 10)).toBe(1);
    expect(clampPercent(125)).toBe(100);
    expect(clampPercent(-5)).toBe(0);
  });

  it('converts pointer movement into bottom-left page percentages', () => {
    expect(
      getPointerOverlayPatch(gesture(), { clientX: 30, clientY: 30 }, { width: 200, height: 100 })
    ).toEqual({ xPercent: 30, yPercent: 20 });
  });

  it('converts pointer movement into bounded image width changes', () => {
    expect(
      getPointerOverlayPatch(
        gesture({ mode: 'resize' }),
        { clientX: 60, clientY: 20 },
        { width: 200, height: 100 }
      )
    ).toEqual({ widthPercent: 50 });
    expect(
      getPointerOverlayPatch(
        gesture({ mode: 'resize', startWidthPercent: 95 }),
        { clientX: 1000, clientY: 20 },
        { width: 200, height: 100 }
      )
    ).toEqual({ widthPercent: 100 });
  });

  it('ignores unusable preview bounds', () => {
    expect(
      getPointerOverlayPatch(gesture(), { clientX: 30, clientY: 30 }, { width: 0, height: 100 })
    ).toBeNull();
  });

  it('supports precise and accelerated keyboard movement with page bounds', () => {
    expect(getKeyboardOverlayPatch(textOverlay, 'ArrowRight')).toEqual({ xPercent: 21 });
    expect(getKeyboardOverlayPatch(textOverlay, 'ArrowUp', true)).toEqual({ yPercent: 35 });
    expect(getKeyboardOverlayPatch({ ...textOverlay, xPercent: 99 }, 'ArrowRight', true)).toEqual({
      xPercent: 100
    });
    expect(getKeyboardOverlayPatch(textOverlay, 'Escape')).toBeNull();
  });

  it('updates only the matching draft and preserves its metadata', () => {
    const drafts = [
      { id: 1, overlay: textOverlay, label: 'first', token: { retained: true } },
      { id: 2, overlay: { ...textOverlay, xPercent: 5 }, label: 'second' }
    ];
    const updated = patchOverlayDrafts(drafts, 1, { xPercent: 45 });

    expect(updated).not.toBe(drafts);
    expect(updated[0]).toEqual({
      ...drafts[0],
      overlay: { ...textOverlay, xPercent: 45 }
    });
    expect(updated[0].token).toBe(drafts[0].token);
    expect(updated[1]).toBe(drafts[1]);
    expect(drafts[0].overlay.xPercent).toBe(20);
  });
});
