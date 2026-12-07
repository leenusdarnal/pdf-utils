import { afterEach, describe, expect, it, vi } from 'vitest';

describe('rebuildPdfInWorker', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.resetModules();
  });

  it('transfers source bytes and returns worker output', async () => {
    const workers: Array<{
      onmessage: ((event: MessageEvent) => void) | null;
      onerror: (() => void) | null;
      postMessage: ReturnType<typeof vi.fn>;
      terminate: ReturnType<typeof vi.fn>;
    }> = [];

    class FakeWorker {
      onmessage: ((event: MessageEvent) => void) | null = null;
      onerror: (() => void) | null = null;
      postMessage = vi.fn();
      terminate = vi.fn();
      constructor() {
        workers.push(this);
      }
    }
    vi.stubGlobal('Worker', FakeWorker);

    const { rebuildPdfInWorker } = await import('./repair-pdf-client');
    const source = new Uint8Array([1, 2, 3, 4]);
    const result = rebuildPdfInWorker(source);
    const worker = workers[0]!;
    expect(worker.postMessage).toHaveBeenCalledOnce();
    const [request, transfer] = worker.postMessage.mock.calls[0];
    expect(request).toMatchObject({ type: 'rebuild' });
    expect(transfer).toHaveLength(1);
    worker.onmessage?.({
      data: {
        type: 'complete',
        bytes: new Uint8Array([5, 6, 7]).buffer,
        pageCount: 2
      }
    } as MessageEvent);

    await expect(result).resolves.toMatchObject({
      bytes: new Uint8Array([5, 6, 7]),
      pageCount: 2
    });
    expect(worker.terminate).toHaveBeenCalledOnce();
  });

  it('terminates the worker and rejects on abort', async () => {
    const workers: Array<{ terminate: ReturnType<typeof vi.fn> }> = [];
    class FakeWorker {
      onmessage: ((event: MessageEvent) => void) | null = null;
      onerror: (() => void) | null = null;
      postMessage = vi.fn();
      terminate = vi.fn();
      constructor() {
        workers.push(this);
      }
    }
    vi.stubGlobal('Worker', FakeWorker);

    const { rebuildPdfInWorker } = await import('./repair-pdf-client');
    const controller = new AbortController();
    const result = rebuildPdfInWorker(new Uint8Array([1, 2, 3]), controller.signal);
    controller.abort();

    await expect(result).rejects.toThrow('PDF repair cancelled');
    expect(workers[0]!.terminate).toHaveBeenCalledOnce();
  });
});
