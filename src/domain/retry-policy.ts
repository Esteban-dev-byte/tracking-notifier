export const MAX_ATTEMPTS = 5;

const GROWTH_FACTOR = 4;
const MAX_JITTER = 0.2;

/**
 * Delay before the next attempt, or null when there are none left.
 * A 5 s base gives 5 s, 20 s, 80 s and 320 s. Up to 20 % of jitter keeps
 * notifications that failed together from hitting the client all at once.
 */
export function nextRetryDelayMs(
  attemptsMade: number,
  baseDelayMs: number,
  random: () => number = Math.random,
): number | null {
  if (attemptsMade >= MAX_ATTEMPTS) return null;
  const delay = baseDelayMs * GROWTH_FACTOR ** (attemptsMade - 1);
  return Math.round(delay * (1 + random() * MAX_JITTER));
}
