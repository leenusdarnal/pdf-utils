import { rebuildPdfBytes } from '#lib/pdf/repair-pdf-rebuild.ts';

interface RepairRequest {
  type: 'rebuild';
  bytes: ArrayBuffer;
}

type RepairResponse =
  | { type: 'progress'; phase: 'rebuilding'; totalPages: number }
  | { type: 'complete'; bytes: ArrayBuffer; pageCount: number }
  | { type: 'error'; message: string };

const workerScope = self as unknown as {
  addEventListener(
    type: 'message',
    listener: (event: MessageEvent<RepairRequest>) => void
  ): void;
  postMessage(message: RepairResponse, transfer?: Transferable[]): void;
};

workerScope.addEventListener('message', async (event) => {
  if (event.data.type !== 'rebuild') return;
  try {
    const result = await rebuildPdfBytes(new Uint8Array(event.data.bytes), (totalPages) => {
      workerScope.postMessage({ type: 'progress', phase: 'rebuilding', totalPages });
    });
    const output = new Uint8Array(result.bytes);
    workerScope.postMessage(
      { type: 'complete', bytes: output.buffer, pageCount: result.pageCount },
      [output.buffer]
    );
  } catch (cause) {
    workerScope.postMessage({
      type: 'error',
      message: cause instanceof Error ? cause.message : 'The PDF structure could not be rebuilt.'
    });
  }
});
