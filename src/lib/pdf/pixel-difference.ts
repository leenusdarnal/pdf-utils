export interface PixelDifferenceOptions {
  channelThreshold: number;
  precision: number;
}

/** Compare RGBA buffers, ignoring small antialiasing differences per channel. */
export function calculatePixelDifferencePercent(
  baseline: Uint8ClampedArray,
  updated: Uint8ClampedArray,
  options: PixelDifferenceOptions
): number {
  if (baseline.length !== updated.length || baseline.length % 4 !== 0) {
    throw new Error('The rendered pages have incompatible pixel buffers.');
  }
  if (baseline.length === 0) return 0;

  const pixelCount = baseline.length / 4;
  let changedPixels = 0;
  for (let index = 0; index < baseline.length; index += 4) {
    if (
      Math.abs(baseline[index] - updated[index]) > options.channelThreshold ||
      Math.abs(baseline[index + 1] - updated[index + 1]) > options.channelThreshold ||
      Math.abs(baseline[index + 2] - updated[index + 2]) > options.channelThreshold ||
      Math.abs(baseline[index + 3] - updated[index + 3]) > options.channelThreshold
    ) {
      changedPixels += 1;
    }
  }

  return Number(((changedPixels / pixelCount) * 100).toFixed(options.precision));
}
