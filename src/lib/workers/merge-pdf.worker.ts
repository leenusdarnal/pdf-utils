import { mergePdfFiles } from '#lib/pdf/merge-pdfs.ts';

interface MergeWorkerFile {
  name: string;
  blob: Blob;
}

interface MergeWorkerRequest {
  type: 'merge';
  files: MergeWorkerFile[];
}

type MergeWorkerResponse =
  | { type: 'progress'; completed: number; total: number; fileName: string }
  | { type: 'complete'; bytes: ArrayBuffer }
  | { type: 'error'; message: string };

const workerScope = self as unknown as {
  addEventListener(
    type: 'message',
    listener: (event: MessageEvent<MergeWorkerRequest>) => void
  ): void;
  postMessage(message: MergeWorkerResponse, transfer?: Transferable[]): void;
};

workerScope.addEventListener('message', async (event) => {
  if (event.data.type !== 'merge') return;

  try {
    const { files } = event.data;
    const bytes = await mergePdfFiles(
      files.map((file) => file.blob),
      undefined,
      (completed, total) => {
        workerScope.postMessage({
          type: 'progress',
          completed,
          total,
          fileName: files[completed - 1]?.name ?? 'PDF ' + completed
        });
      }
    );

    const output = new ArrayBuffer(bytes.byteLength);
    new Uint8Array(output).set(bytes);
    workerScope.postMessage({ type: 'complete', bytes: output }, [output]);
  } catch (cause) {
    workerScope.postMessage({
      type: 'error',
      message: cause instanceof Error ? cause.message : 'The PDFs could not be merged.'
    });
  }
});
