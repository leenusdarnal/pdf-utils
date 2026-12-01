import type { CompressionPreset, CompressionProgress, PdfCompressionResult } from './compress-pdf';

type WorkerResponse =
  | ({ type: 'progress' } & CompressionProgress)
  | {
      type: 'complete';
      bytes: ArrayBuffer;
      previewBlob: Blob;
      originalSizeBytes: number;
      outputSizeBytes: number;
      pageCount: number;
      settings: { dpi: number; quality: number };
      attempts: number;
      targetSizeBytes: number | null;
      targetReached: boolean | null;
    }
  | { type: 'error'; message: string };

export async function compressPdfInWorker(
  source: File | Blob,
  preset: CompressionPreset,
  targetSizeBytes?: number,
  onProgress?: (progress: CompressionProgress) => void,
  signal?: AbortSignal
): Promise<PdfCompressionResult> {
  if (signal?.aborted) throw new Error('PDF compression cancelled.');

  let worker: Worker;
  try {
    worker = new Worker(new URL('../workers/compress-pdf.worker.ts', import.meta.url), {
      type: 'module'
    });
  } catch {
    const { compressPdf } = await import('./compress-pdf');
    return compressPdf(source, preset, targetSizeBytes, onProgress, signal);
  }

  try {
    return await new Promise((resolve, reject) => {
      let settled = false;
      let startupTimer: ReturnType<typeof setTimeout> | undefined;
      const cleanup = () => {
        if (startupTimer) clearTimeout(startupTimer);
        signal?.removeEventListener('abort', abort);
        worker.terminate();
      };
      const finish = (callback: () => void) => {
        if (settled) return;
        settled = true;
        cleanup();
        callback();
      };
      const abort = () => finish(() => reject(new Error('PDF compression cancelled.')));

      worker.onmessage = (event: MessageEvent<WorkerResponse>) => {
        const message = event.data;
        if (message.type === 'progress') {
          if (startupTimer) {
            clearTimeout(startupTimer);
            startupTimer = undefined;
          }
          try {
            onProgress?.(message);
          } catch (cause) {
            finish(() =>
              reject(cause instanceof Error ? cause : new Error('Progress update failed.'))
            );
          }
        } else if (message.type === 'complete') {
          finish(() =>
            resolve({
              bytes: new Uint8Array(message.bytes),
              previewBlob: message.previewBlob,
              originalSizeBytes: message.originalSizeBytes,
              outputSizeBytes: message.outputSizeBytes,
              pageCount: message.pageCount,
              settings: message.settings,
              attempts: message.attempts,
              targetSizeBytes: message.targetSizeBytes,
              targetReached: message.targetReached
            })
          );
        } else {
          finish(() => reject(new Error(message.message)));
        }
      };
      worker.onerror = () =>
        finish(() => reject(new Error('The PDF compression worker failed. Please try again.')));
      signal?.addEventListener('abort', abort, { once: true });
      startupTimer = setTimeout(() => {
        finish(() => reject(new Error('The PDF compression worker did not initialize in time.')));
      }, 15_000);
      if (signal?.aborted) {
        abort();
        return;
      }
      try {
        worker.postMessage({
          type: 'compress',
          source,
          preset,
          targetSizeBytes
        });
      } catch (cause) {
        finish(() =>
          reject(
            cause instanceof Error
              ? cause
              : new Error('The PDF compression worker could not be started.')
          )
        );
      }
    });
  } catch {
    if (signal?.aborted) throw new Error('PDF compression cancelled.');
    // PDF.js can fail to initialize its nested worker in some browser contexts.
    // Retry with the normal PDF.js worker on the main thread rather than leaving
    // the user with a permanently failed compression operation.
    const { compressPdf } = await import('./compress-pdf');
    return compressPdf(source, preset, targetSizeBytes, onProgress, signal);
  }
}
