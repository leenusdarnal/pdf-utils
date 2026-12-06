import { calculatePixelDifferencePercent, type PixelDifferenceOptions } from '#lib/pdf/pixel-difference.ts';

interface PixelDifferenceRequest {
  type: 'compare';
  baseline: ArrayBuffer;
  updated: ArrayBuffer;
  options: PixelDifferenceOptions;
}

type PixelDifferenceResponse =
  | { type: 'complete'; differencePercent: number }
  | { type: 'error'; message: string };

const workerScope = self as unknown as {
  addEventListener(
    type: 'message',
    listener: (event: MessageEvent<PixelDifferenceRequest>) => void
  ): void;
  postMessage(message: PixelDifferenceResponse): void;
};

workerScope.addEventListener('message', (event) => {
  if (event.data.type !== 'compare') return;
  try {
    const differencePercent = calculatePixelDifferencePercent(
      new Uint8ClampedArray(event.data.baseline),
      new Uint8ClampedArray(event.data.updated),
      event.data.options
    );
    workerScope.postMessage({ type: 'complete', differencePercent });
  } catch (cause) {
    workerScope.postMessage({
      type: 'error',
      message: cause instanceof Error ? cause.message : 'Pixel comparison failed.'
    });
  }
});
