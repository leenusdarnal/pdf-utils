import { describe, expect, it } from 'vitest';
import { createLatestRequestGuard } from './latest-request';

describe('latest request guard', () => {
  it('rejects an older completion after a newer request starts', () => {
    const guard = createLatestRequestGuard();
    const olderRequest = guard.begin();
    const latestRequest = guard.begin();

    expect(guard.isCurrent(olderRequest)).toBe(false);
    expect(guard.isCurrent(latestRequest)).toBe(true);
  });

  it('invalidates an outstanding request when the owning workspace closes', () => {
    const guard = createLatestRequestGuard();
    const pendingRequest = guard.begin();

    guard.invalidate();

    expect(guard.isCurrent(pendingRequest)).toBe(false);
  });

  it('keeps the latest request valid after rejecting an older completion', () => {
    const guard = createLatestRequestGuard();
    const olderRequest = guard.begin();
    const latestRequest = guard.begin();

    expect(guard.isCurrent(olderRequest)).toBe(false);
    expect(guard.isCurrent(latestRequest)).toBe(true);
  });
});
