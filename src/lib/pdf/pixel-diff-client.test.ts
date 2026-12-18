import { afterEach, describe, expect, it, vi } from 'vitest';

describe('calculatePixelDifferenceInWorker lifecycle', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.resetModules();
  });

  it('terminates the pixel worker when the operation is aborted', async () => {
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

    const { calculatePixelDifferenceInWorker } = await import('./pixel-diff-client');
    const controller = new AbortController();
    const result = calculatePixelDifferenceInWorker(
      new Uint8ClampedArray([255, 255, 255, 255]),
      new Uint8ClampedArray([255, 255, 255, 255]),
      { channelThreshold: 32, precision: 2 },
      controller.signal
    );
    controller.abort();

    await expect(result).rejects.toThrow('PDF operation cancelled');
    expect(workers[0]!.terminate).toHaveBeenCalledOnce();
  });

  it('terminates the pixel worker after receiving a result', async () => {
    const workers: Array<{
      onmessage: ((event: MessageEvent) => void) | null;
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

    const { calculatePixelDifferenceInWorker } = await import('./pixel-diff-client');
    const result = calculatePixelDifferenceInWorker(
      new Uint8ClampedArray([255, 255, 255, 255]),
      new Uint8ClampedArray([255, 255, 255, 255]),
      { channelThreshold: 32, precision: 2 }
    );
    workers[0]!.onmessage?.({
      data: { type: 'complete', differencePercent: 0 }
    } as MessageEvent);

    await expect(result).resolves.toBe(0);
    expect(workers[0]!.terminate).toHaveBeenCalledOnce();
  });
});
