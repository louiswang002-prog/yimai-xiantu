// 把 Durable Object 的 SQLite（ctx.storage.sql）包成 repository.mjs 需要的 D1 式接口：prepare(sql).bind(...).first()/run()
export const SCHEMA = `CREATE TABLE IF NOT EXISTS core_lab_accounts (
  id TEXT PRIMARY KEY,
  revision INTEGER NOT NULL DEFAULT 0,
  data TEXT NOT NULL
)`;
export const sqlAdapter = sql => ({
  prepare: query => ({
    bind: (...args) => ({
      first: async () => sql.exec(query, ...args).toArray()[0] ?? null,
      run: async () => { const cursor = sql.exec(query, ...args); cursor.toArray(); return {meta: {changes: cursor.rowsWritten}}; },
    }),
  }),
});
