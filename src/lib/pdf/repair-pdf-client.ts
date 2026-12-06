interface RepairWorkerProgress {
  phase: 'rebuilding';
  totalPages: number;
}

interface RepairWorkerResult {
  bytes: Uint8Array;
  pageCount: number;
}

type WorkerResponse =
  | { type: 'progress'; phase: 'rebuilding'; totalPages: number }
  | { type: 'complete'; bytes: ArrayBuffer; pageCount: number }
  | { type: 'error'; message: string };

export async function rebuildPdfInWorker(
  sourceBytes: Uint8Array,
  signal?: AbortSignal,
  onProgress?: (progress: RepairWorkerProgress) => void
): Promise<RepairWorkerResult> {
  if (signal?.aborted) throw new Error('PDF repair cancelled.');

  let worker: Worker;
  try {
    worker = new Worker(new URL('../workers/repair-pdf.worker.ts', import.meta.url), {
      type: 'module'
    });
  } catch {
    if (signal?.aborted) throw new Error('PDF repair cancelled.');
    const { rebuildPdfBytes } = await import('./repair-pdf-rebuild');
    const result = await rebuildPdfBytes(sourceBytes, (totalPages) => {
      onProgress?.({ phase: 'rebuilding', totalPages });
    });
    if (signal?.aborted) throw new Error('PDF repair cancelled.');
    return result;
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
    const abort = () => finish(() => reject(new Error('PDF repair cancelled.')));

    worker.onmessage = (event: MessageEvent<WorkerResponse>) => {
      const message = event.data;
      if (message.type === 'progress') {
        try {
          onProgress?.({ phase: message.phase, totalPages: message.totalPages });
        } catch (cause) {
          finish(() =>
            reject(cause instanceof Error ? cause : new Error('PDF repair progress update failed.'))
          );
        }
      } else if (message.type === 'complete') {
        finish(() =>
          resolve({ bytes: new Uint8Array(message.bytes), pageCount: message.pageCount })
        );
      } else {
        finish(() => reject(new Error(message.message)));
      }
    };
    worker.onerror = () =>
      finish(() => reject(new Error('The PDF repair worker failed. Please try again.')));

    signal?.addEventListener('abort', abort, { once: true });
    if (signal?.aborted) {
      abort();
      return;
    }

    try {
      // The source buffer has already passed the header/signature checks and
      // is not used again by the caller; transfer it rather than clone it.
      worker.postMessage({ type: 'rebuild', bytes: sourceBytes.buffer as ArrayBuffer }, [
        sourceBytes.buffer as ArrayBuffer
      ]);
    } catch (cause) {
      finish(() =>
        reject(
          cause instanceof Error ? cause : new Error('The PDF repair worker could not be started.')
        )
      );
    }
  });
}
