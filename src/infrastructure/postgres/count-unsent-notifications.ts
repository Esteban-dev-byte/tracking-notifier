import { Connection } from './connection';

/** Always returns both statuses, so that the metric shows 0 instead of vanishing. */
export async function countUnsentNotifications(
  db: Connection,
): Promise<{ PENDING: number; FAILED: number }> {
  const { rows } = await db.query<{ pending: number; failed: number }>(
    `SELECT (SELECT count(*)::int FROM notifications WHERE status = 'PENDING') AS pending,
            (SELECT count(*)::int FROM notifications WHERE status = 'FAILED') AS failed`,
  );
  return { PENDING: rows[0].pending, FAILED: rows[0].failed };
}
