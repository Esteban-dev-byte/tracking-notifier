import { Pool, PoolClient } from 'pg';

/** The pool for standalone queries, or a client inside a transaction. */
export type Connection = Pool | PoolClient;
