import { afterEach, describe, expect, it, vi } from 'vitest';
import { mergePdfFilesInWorker } from './merge-pdf-client';

class MockWorker {
  static latest: MockWorker;
  onmessage: ((event: MessageEvent) => void) | null = null;
  onerror: ((event: ErrorEvent) => void) | null = null;
  terminated = false;
  postedMessage: unknown;

  constructor(
    readonly scriptUrl: URL,
    readonly options: WorkerOptions
  ) {
    MockWorker.latest = this;
  }

  postMessage(message: unknown) {
    this.postedMessage = message;
  }

  terminate() {
    this.terminated = true;
  }

  emit(message: unknown) {
    this.onmessage?.({ data: message } as MessageEvent);
  }
}

describe('mergePdfFilesInWorker', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('reports progress and resolves the transferred PDF bytes', async () => {
    vi.stubGlobal('Worker', MockWorker);
    const progress: string[] = [];
    const promise = mergePdfFilesInWorker(
      [new Blob(['first']), new Blob(['second'])],
      undefined,
      (completed, total, name) => progress.push(`${completed}/${total} ${name}`)
    );

    const worker = MockWorker.latest;
    worker.emit({ type: 'progress', completed: 1, total: 2, fileName: 'first.pdf' });
    worker.emit({ type: 'progress', completed: 2, total: 2, fileName: 'second.pdf' });
    worker.emit({ type: 'complete', bytes: new Uint8Array([1, 2, 3]).buffer });

    await expect(promise).resolves.toEqual(new Uint8Array([1, 2, 3]));
    expect(progress).toEqual(['1/2 first.pdf', '2/2 second.pdf']);
    expect(worker.terminated).toBe(true);
  });

  it('terminates the worker immediately when cancelled', async () => {
    vi.stubGlobal('Worker', MockWorker);
    const controller = new AbortController();
    const promise = mergePdfFilesInWorker(
      [new Blob(['first']), new Blob(['second'])],
      controller.signal
    );
    const worker = MockWorker.latest;

    controller.abort();

    await expect(promise).rejects.toThrow('PDF merge cancelled');
    expect(worker.terminated).toBe(true);
  });

  it('rejects worker errors and terminates the worker', async () => {
    vi.stubGlobal('Worker', MockWorker);
    const promise = mergePdfFilesInWorker([new Blob(['first']), new Blob(['second'])]);
    const worker = MockWorker.latest;
    worker.emit({ type: 'error', message: 'Invalid PDF input.' });

    await expect(promise).rejects.toThrow('Invalid PDF input.');
    expect(worker.terminated).toBe(true);
  });
});
