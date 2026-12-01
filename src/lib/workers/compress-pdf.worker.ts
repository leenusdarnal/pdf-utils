import { compressPdf, type CompressionPreset } from '#lib/pdf/compress-pdf.ts';
import pdfWorkerUrl from 'pdfjs-dist/build/pdf.worker.mjs?url';

interface CompressionRequest {
  type: 'compress';
  source: Blob;
  preset: CompressionPreset;
  targetSizeBytes?: number;
}

type CompressionResponse =
  | {
      type: 'progress';
      completed: number;
      total: number;
      attempt: number;
      maxAttempts: number;
      dpi: number;
    }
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

const workerScope = self as unknown as {
  addEventListener(
    type: 'message',
    listener: (event: MessageEvent<CompressionRequest>) => void
  ): void;
  postMessage(message: CompressionResponse, transfer?: Transferable[]): void;
};

workerScope.addEventListener('message', async (event) => {
  if (event.data.type !== 'compress') return;
  try {
    const { source, preset, targetSizeBytes } = event.data;
    const result = await compressPdf(
      source,
      preset,
      targetSizeBytes,
      (progress) => {
        workerScope.postMessage({ type: 'progress', ...progress });
      },
      undefined,
      pdfWorkerUrl
    );
    const bytes = new ArrayBuffer(result.bytes.byteLength);
    new Uint8Array(bytes).set(result.bytes);
    workerScope.postMessage(
      {
        type: 'complete',
        bytes,
        previewBlob: result.previewBlob,
        originalSizeBytes: result.originalSizeBytes,
        outputSizeBytes: result.outputSizeBytes,
        pageCount: result.pageCount,
        settings: result.settings,
        attempts: result.attempts,
        targetSizeBytes: result.targetSizeBytes,
        targetReached: result.targetReached
      },
      [bytes]
    );
  } catch (cause) {
    workerScope.postMessage({
      type: 'error',
      message: cause instanceof Error ? cause.message : 'The PDF could not be compressed.'
    });
  }
});
