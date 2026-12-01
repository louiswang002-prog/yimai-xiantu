// SCHEMA 含多条语句，worker.mjs 按分号逐条执行。
// 把 Durable Object 的 SQLite（ctx.storage.sql）包成 repository.mjs 需要的 D1 式接口：prepare(sql).bind(...).first()/run()
export const SCHEMA = `CREATE TABLE IF NOT EXISTS core_lab_accounts (
  id TEXT PRIMARY KEY,
  revision INTEGER NOT NULL DEFAULT 0,
  data TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS core_lab_logins (
  username TEXT PRIMARY KEY,
  account_id TEXT NOT NULL,
  salt TEXT NOT NULL,
  hash TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS core_lab_invites (
  code TEXT PRIMARY KEY,
  created_at INTEGER NOT NULL,
  note TEXT NOT NULL DEFAULT '',
  max_uses INTEGER NOT NULL DEFAULT 1,
  used INTEGER NOT NULL DEFAULT 0,
  used_by TEXT NOT NULL DEFAULT '',
  revoked INTEGER NOT NULL DEFAULT 0
);
CREATE TABLE IF NOT EXISTS core_lab_admin_sessions (
  hash TEXT PRIMARY KEY,
  expires INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS core_lab_admin (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  salt TEXT NOT NULL,
  hash TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS core_lab_news (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  at INTEGER NOT NULL,
  data TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS core_lab_chat (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  at INTEGER NOT NULL,
  pid TEXT NOT NULL,
  data TEXT NOT NULL,
  deleted INTEGER NOT NULL DEFAULT 0
);
CREATE TABLE IF NOT EXISTS core_lab_kv (
  k TEXT PRIMARY KEY,
  v TEXT NOT NULL
);
`;
export const sqlAdapter = sql => ({
  prepare: query => ({
    bind: (...args) => ({
      first: async () => sql.exec(query, ...args).toArray()[0] ?? null,
      all: async () => sql.exec(query, ...args).toArray(),
      run: async () => { const cursor = sql.exec(query, ...args); cursor.toArray(); return {meta: {changes: cursor.rowsWritten}}; },
    }),
  }),
});
