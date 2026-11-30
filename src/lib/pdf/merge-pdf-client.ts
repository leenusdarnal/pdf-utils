type MergeWorkerResponse =
  | { type: 'progress'; completed: number; total: number; fileName: string }
  | { type: 'complete'; bytes: ArrayBuffer }
  | { type: 'error'; message: string };

export async function mergePdfFilesInWorker(
  sources: readonly Blob[],
  signal?: AbortSignal,
  onProgress?: (completed: number, total: number, fileName: string) => void
): Promise<Uint8Array> {
  if (signal?.aborted) throw new Error('PDF merge cancelled.');

  let worker: Worker;
  try {
    worker = new Worker(new URL('../workers/merge-pdf.worker.ts', import.meta.url), {
      type: 'module'
    });
  } catch {
    const { mergePdfFiles } = await import('./merge-pdfs');
    return mergePdfFiles(sources, signal, onProgress);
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
    const abort = () => finish(() => reject(new Error('PDF merge cancelled.')));

    worker.onmessage = (event: MessageEvent<MergeWorkerResponse>) => {
      const message = event.data;
      if (message.type === 'progress') {
        try {
          onProgress?.(message.completed, message.total, message.fileName);
        } catch (cause) {
          finish(() =>
            reject(
              cause instanceof Error ? cause : new Error('The PDF merge progress update failed.')
            )
          );
        }
      } else if (message.type === 'complete') {
        finish(() => resolve(new Uint8Array(message.bytes)));
      } else {
        finish(() => reject(new Error(message.message)));
      }
    };
    worker.onerror = () =>
      finish(() => reject(new Error('The PDF merge worker failed. Please try again.')));

    signal?.addEventListener('abort', abort, { once: true });
    if (signal?.aborted) {
      abort();
      return;
    }

    try {
      worker.postMessage({
        type: 'merge',
        files: sources.map((blob, index) => ({
          name:
            typeof File !== 'undefined' && blob instanceof File ? blob.name : 'PDF ' + (index + 1),
          blob
        }))
      });
    } catch (cause) {
      finish(() =>
        reject(
          cause instanceof Error ? cause : new Error('The PDF merge worker could not be started.')
        )
      );
    }
  });
}
