import { nextRetryDelayMs } from '../../src/domain/retry-policy';

describe('nextRetryDelayMs', () => {
  it('grows on every attempt and stops after the fifth', () => {
    const delays = [1, 2, 3, 4, 5].map((n) => nextRetryDelayMs(n, 5000, () => 0));
    expect(delays).toEqual([5000, 20000, 80000, 320000, null]);
  });

  it('adds at most 20 % of jitter', () => {
    expect(nextRetryDelayMs(1, 5000, () => 1)).toBe(6000);
  });
});
