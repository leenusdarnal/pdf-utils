import type { PdfContentOverlay } from './content-overlays';

export interface PointerGesture {
  id: number;
  pointerId: number;
  mode: 'move' | 'resize';
  startX: number;
  startY: number;
  startXPercent: number;
  startYPercent: number;
  startWidthPercent: number;
}

export interface PointerPosition {
  clientX: number;
  clientY: number;
}

export interface PreviewBounds {
  width: number;
  height: number;
}

export function clampNumber(value: number, min: number, max: number): number {
  return Number.isFinite(value) ? Math.min(max, Math.max(min, value)) : min;
}

export function clampPercent(value: number): number {
  return clampNumber(value, 0, 100);
}

/** Calculate a percentage-based overlay update from a captured pointer gesture. */
export function getPointerOverlayPatch(
  gesture: PointerGesture,
  position: PointerPosition,
  bounds: PreviewBounds
): (Partial<PdfContentOverlay> & { widthPercent?: number }) | null {
  if (bounds.width <= 0 || bounds.height <= 0) return null;

  if (gesture.mode === 'resize') {
    return {
      widthPercent: clampNumber(
        gesture.startWidthPercent + ((position.clientX - gesture.startX) / bounds.width) * 100,
        1,
        100
      )
    };
  }

  return {
    xPercent: clampPercent(
      gesture.startXPercent + ((position.clientX - gesture.startX) / bounds.width) * 100
    ),
    yPercent: clampPercent(
      gesture.startYPercent - ((position.clientY - gesture.startY) / bounds.height) * 100
    )
  };
}

/** Return the position change represented by an arrow-key press, if any. */
export function getKeyboardOverlayPatch(
  overlay: PdfContentOverlay,
  key: string,
  shiftKey = false
): (Partial<PdfContentOverlay> & { widthPercent?: number }) | null {
  const step = shiftKey ? 5 : 1;

  switch (key) {
    case 'ArrowLeft':
      return { xPercent: clampPercent(overlay.xPercent - step) };
    case 'ArrowRight':
      return { xPercent: clampPercent(overlay.xPercent + step) };
    case 'ArrowDown':
      return { yPercent: clampPercent(overlay.yPercent - step) };
    case 'ArrowUp':
      return { yPercent: clampPercent(overlay.yPercent + step) };
    default:
      return null;
  }
}

/** Apply an overlay patch immutably while preserving draft metadata and image files. */
export function patchOverlayDrafts<T extends { id: number; overlay: PdfContentOverlay }>(
  drafts: T[],
  id: number,
  patch: Partial<PdfContentOverlay>
): T[] {
  return drafts.map((draft) =>
    draft.id === id
      ? { ...draft, overlay: { ...draft.overlay, ...patch } as PdfContentOverlay }
      : draft
  );
}
