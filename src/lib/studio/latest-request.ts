export interface LatestRequestGuard {
  begin(): number;
  isCurrent(requestId: number): boolean;
  invalidate(): void;
}

/** Tracks the newest asynchronous UI request so stale completions cannot replace newer state. */
export function createLatestRequestGuard(): LatestRequestGuard {
  let currentRequestId = 0;

  return {
    begin() {
      currentRequestId += 1;
      return currentRequestId;
    },
    isCurrent(requestId) {
      return requestId === currentRequestId;
    },
    invalidate() {
      currentRequestId += 1;
    }
  };
}
