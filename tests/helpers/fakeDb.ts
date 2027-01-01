export interface RecordedQuery {
  sql: string;
  args: unknown[];
}

export interface FakeDbHandlers {
  first?: (sql: string, args: unknown[]) => unknown;
  run?: (sql: string, args: unknown[]) => unknown;
  all?: (sql: string, args: unknown[]) => { results: unknown[] };
}

export interface FakeDb {
  queries: RecordedQuery[];
  batch: (stmts: Array<{ run: () => Promise<unknown> }>) => Promise<unknown[]>;
  prepare: (sql: string) => {
    bind: (...args: unknown[]) => {
      first: <T = unknown>() => Promise<T | null>;
      run: () => Promise<unknown>;
      all: <T = unknown>() => Promise<{ results: T[] }>;
    };
  };
}

// Lightweight D1-compatible stub for unit testing server utilities without a database.
export const createFakeDb = (handlers: FakeDbHandlers = {}): FakeDb => {
  const queries: RecordedQuery[] = [];
  return {
    queries,
    async batch(stmts) {
      const out: unknown[] = [];
      for (const s of stmts) out.push(await s.run());
      return out;
    },
    prepare(sql: string) {
      return {
        bind(...args: unknown[]) {
          return {
            async first<T = unknown>() {
              queries.push({ sql, args });
              return (handlers.first?.(sql, args) ?? null) as T | null;
            },
            async run() {
              queries.push({ sql, args });
              return handlers.run?.(sql, args) ?? { success: true };
            },
            async all<T = unknown>() {
              queries.push({ sql, args });
              return (handlers.all?.(sql, args) ?? { results: [] }) as { results: T[] };
            },
          };
        },
      };
    },
  };
};
