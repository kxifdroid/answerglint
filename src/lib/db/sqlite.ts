import 'server-only';
import postgres from 'postgres';
import { AsyncLocalStorage } from 'node:async_hooks';
import * as sqlite from './sqlite-core';
import type { DatabaseClient, DatabaseRow } from './sqlite-core';

export type { DatabaseClient, DatabaseQueryResult, DatabaseRow } from './sqlite-core';

const context = new AsyncLocalStorage<DatabaseClient>();
let pool: ReturnType<typeof postgres> | undefined;

function parameter(value: unknown): string | number | boolean | null {
  if (value === undefined || value === null) return null;
  if (value instanceof Date) return value.toISOString();
  if (typeof value === 'bigint') return value.toString();
  if (typeof value === 'object') return JSON.stringify(value);
  if (typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean') return value;
  throw new TypeError('Unsupported database parameter');
}

export async function withTransaction<T>(operation: (client: DatabaseClient) => Promise<T>): Promise<T> {
  const url = process.env.POSTGRES_URL;
  if (!url) return sqlite.withTransaction(operation);
  const active = context.getStore();
  if (active) return operation(active);

  pool ??= postgres(url, { prepare: false, max: 2, idle_timeout: 20, connect_timeout: 10 });
  const result = await pool.begin(async transaction => {
    await transaction.unsafe('set local search_path = answerglint, pg_catalog');
    const client: DatabaseClient = {
      async query<Row extends object = DatabaseRow>(text: string, values: unknown[] = []) {
        const rows = await transaction.unsafe<Row[]>(text, values.map(parameter));
        return { rows: Array.from(rows), rowCount: rows.count };
      },
    };
    return { value: await context.run(client, () => operation(client)) };
  });
  return result.value;
}

export function sql<T extends object = DatabaseRow>(text: string, values: unknown[] = []) {
  return withTransaction(client => client.query<T>(text, values));
}
