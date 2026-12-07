import { calculatePixelDifferencePercent, type PixelDifferenceOptions } from './pixel-difference';

type WorkerResponse =
  { type: 'complete'; differencePercent: number } | { type: 'error'; message: string };

/**
 * Run the CPU-bound RGBA scan off the UI thread. If module workers cannot be
 * constructed (for example, an unsupported embedded browser), use the same
 * deterministic implementation locally.
 */
export async function calculatePixelDifferenceInWorker(
  baseline: Uint8ClampedArray,
  updated: Uint8ClampedArray,
  options: PixelDifferenceOptions,
  signal?: AbortSignal
): Promise<number> {
  if (signal?.aborted) throw new Error('PDF operation cancelled.');

  let worker: Worker;
  try {
    worker = new Worker(new URL('../workers/pixel-diff.worker.ts', import.meta.url), {
      type: 'module'
    });
  } catch {
    if (signal?.aborted) throw new Error('PDF operation cancelled.');
    return calculatePixelDifferencePercent(baseline, updated, options);
  }

  return new Promise((resolve, reject) => {
    let settled = false;
    const cleanup = () => {
      signal?.removeEventListener('abort', abort);
      worker.terminate();
    };
    const finish = (callback: () => void) => {
      if (settled) return;
      settled = true;
      cleanup();
      callback();
    };
    const abort = () => finish(() => reject(new Error('PDF operation cancelled.')));

    worker.onmessage = (event: MessageEvent<WorkerResponse>) => {
      const message = event.data;
      if (message.type === 'complete') {
        finish(() => resolve(message.differencePercent));
      } else {
        finish(() => reject(new Error(message.message)));
      }
    };
    worker.onerror = () =>
      finish(() => reject(new Error('The pixel comparison worker failed. Please try again.')));

    signal?.addEventListener('abort', abort, { once: true });
    if (signal?.aborted) {
      abort();
      return;
    }

    // The renderer produced these independent buffers specifically for this
    // comparison. Transfer their storage instead of copying multi-megabyte
    // pixel arrays into the worker.
    const baselineBuffer =
      baseline.byteOffset === 0 && baseline.byteLength === baseline.buffer.byteLength
        ? (baseline.buffer as ArrayBuffer)
        : (baseline.slice().buffer as ArrayBuffer);
    const updatedBuffer =
      updated.byteOffset === 0 && updated.byteLength === updated.buffer.byteLength
        ? (updated.buffer as ArrayBuffer)
        : (updated.slice().buffer as ArrayBuffer);

    try {
      worker.postMessage(
        { type: 'compare', baseline: baselineBuffer, updated: updatedBuffer, options },
        [baselineBuffer, updatedBuffer]
      );
    } catch (cause) {
      finish(() =>
        reject(
          cause instanceof Error ? cause : new Error('The pixel comparison worker could not start.')
        )
      );
    }
  });
}
