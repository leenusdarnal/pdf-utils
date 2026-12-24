import type { Page, Request } from '@playwright/test';

export interface ExternalRequestMonitor {
  externalRequests(): string[];
  stop(): void;
}

/**
 * Captures cross-origin HTTP(S) requests during a local document workflow.
 * Only method and origin are retained; URLs, query strings and request bodies are not recorded.
 */
export function monitorExternalRequests(page: Page): ExternalRequestMonitor {
  const configuredBase = process.env.PDF_UTILS_PRODUCTION_URL ?? 'http://127.0.0.1:4173/';
  const allowedOrigin = new URL(configuredBase).origin;
  const external = new Set<string>();

  const onRequest = (request: Request) => {
    try {
      const url = new URL(request.url());
      if (
        (url.protocol === 'http:' || url.protocol === 'https:') &&
        url.origin !== allowedOrigin
      ) {
        external.add(request.method() + ' ' + url.origin);
      }
    } catch {
      // Non-HTTP request schemes are not network destinations for this check.
    }
  };

  page.on('request', onRequest);
  return {
    externalRequests: () => [...external].sort(),
    stop: () => page.off('request', onRequest)
  };
}
