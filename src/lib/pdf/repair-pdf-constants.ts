export const PDF_REPAIR_LIMITS = {
  maxFileBytes: 75 * 1024 * 1024,
  maxPages: 200,
  maxOutputBytes: 150 * 1024 * 1024,
  maxRenderPixels: 1_200_000,
  maxRenderSide: 1_400,
  maxVisualDifferencePercent: 0.1,
  pixelChannelThreshold: 20
} as const;
