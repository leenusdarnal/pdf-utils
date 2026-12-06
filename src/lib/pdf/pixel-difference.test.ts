import { afterEach, describe, expect, it, vi } from 'vitest';
import { calculatePixelDifferencePercent } from './pixel-difference';

describe('calculatePixelDifferencePercent', () => {
  it('counts pixels with channel differences above the threshold', () => {
    const baseline = new Uint8ClampedArray([255, 255, 255, 255, 0, 0, 0, 255]);
    const updated = new Uint8ClampedArray([255, 255, 255, 255, 200, 0, 0, 255]);
    expect(
      calculatePixelDifferencePercent(baseline, updated, {
        channelThreshold: 32,
        precision: 2
      })
    ).toBe(50);
  });

  it('ignores small antialiasing changes and preserves requested precision', () => {
    expect(
      calculatePixelDifferencePercent(
        new Uint8ClampedArray([100, 100, 100, 255]),
        new Uint8ClampedArray([125, 125, 125, 255]),
        { channelThreshold: 32, precision: 3 }
      )
    ).toBe(0);
  });

  it('rejects incompatible pixel buffers', () => {
    expect(() =>
      calculatePixelDifferencePercent(
        new Uint8ClampedArray([0, 0, 0, 255]),
        new Uint8ClampedArray(),
        { channelThreshold: 32, precision: 2 }
      )
    ).toThrow('incompatible pixel buffers');
  });
});

describe('calculatePixelDifferenceInWorker', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.resetModules();
  });

  it('transfers pixel buffers to the worker and returns its result', async () => {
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

    const { calculatePixelDifferenceInWorker } = await import('./pixel-diff-client');
    const baseline = new Uint8ClampedArray([255, 255, 255, 255]);
    const updated = new Uint8ClampedArray([0, 0, 0, 255]);
    const result = calculatePixelDifferenceInWorker(
      baseline,
      updated,
      { channelThreshold: 32, precision: 2 }
    );
    const instance = workers[0]!;
    expect(instance.postMessage).toHaveBeenCalledOnce();
    const [message, transfer] = instance.postMessage.mock.calls[0];
    expect(message).toMatchObject({ type: 'compare', options: { channelThreshold: 32 } });
    expect(transfer).toHaveLength(2);
    instance!.onmessage?.({ data: { type: 'complete', differencePercent: 100 } } as MessageEvent);

    await expect(result).resolves.toBe(100);
    expect(instance!.terminate).toHaveBeenCalledOnce();
  });

  it('terminates the worker and rejects when cancelled', async () => {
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
      new Uint8ClampedArray([0, 0, 0, 255]),
      new Uint8ClampedArray([255, 255, 255, 255]),
      { channelThreshold: 32, precision: 2 },
      controller.signal
    );
    controller.abort();

    await expect(result).rejects.toThrow('PDF operation cancelled');
    expect(workers[0]!.terminate).toHaveBeenCalledOnce();
  });
});
