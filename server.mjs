// 一脉仙途 · 自有服务器版（腾讯云等普通 Linux 服务器用）
// 和 Cloudflare 版（worker.mjs）同一套游戏代码：静态文件从 public/ 发，/core-api/* 交给 api.mjs，存档放本机 SQLite 文件。
// 前面再放一个 Caddy 负责 HTTPS（见 deploy/install.sh）。
//
// 启动：node server.mjs                     （默认只监听 127.0.0.1:8080，由 Caddy 转发）
// 导入：node server.mjs --import 备份.json   （从 Cloudflare 后台「下载全部存档」得到的文件；只在新库为空时导入）
// 环境变量：PORT、HOST、YIMAI_DB（默认 data/yimai.sqlite）、ADMIN_PASSWORD（可不设，第一次打开后台时自己设）
import {createServer} from 'node:http';
import {readFile, stat, mkdir} from 'node:fs/promises';
import {readFileSync} from 'node:fs';
import {DatabaseSync} from 'node:sqlite';
import {dirname, extname, resolve, sep} from 'node:path';
import {fileURLToPath} from 'node:url';
import {createHandler} from './api.mjs';
import {repository} from './repository.mjs';
import {loadMuseCatalog} from './muse-catalog.mjs';
import {SCHEMA} from './worker-db.mjs';

const root = fileURLToPath(new URL('.', import.meta.url));
const pub = resolve(root, 'public');
const dbPath = resolve(root, process.env.YIMAI_DB ?? 'data/yimai.sqlite');
await mkdir(dirname(dbPath), {recursive: true});
const database = new DatabaseSync(dbPath);
database.exec('PRAGMA busy_timeout=5000; PRAGMA journal_mode=WAL; PRAGMA synchronous=NORMAL');
for (const statement of SCHEMA.split(';').map(x => x.trim()).filter(Boolean)) database.exec(statement);

function importDump(dump) {
  const counts = {};
  database.exec('BEGIN');
  try {
    for (const [table, rows] of Object.entries(dump.tables)) {
      if (!/^core_lab_[a-z_]+$/.test(table)) continue;
      database.exec(`DELETE FROM ${table}`);
      for (const row of rows) {
        const cols = Object.keys(row);
        if (!cols.every(c => /^[a-z_]+$/.test(c))) throw new Error('列名不对');
        database.prepare(`INSERT INTO ${table} (${cols.join(',')}) VALUES (${cols.map(() => '?').join(',')})`).run(...cols.map(c => row[c]));
      }
      counts[table] = rows.length;
    }
    database.exec('COMMIT');
  } catch (e) { database.exec('ROLLBACK'); throw e; }
  return counts;
}
// 导入备份（搬家）
const imp = process.argv.indexOf('--import');
if (imp > 0) {
  const dump = JSON.parse(readFileSync(process.argv[imp + 1], 'utf8'));
  if (dump.format !== 'yimai-backup-1') throw new Error('不是一脉仙途的备份文件');
  const have = database.prepare('SELECT COUNT(*) AS n FROM core_lab_accounts').get().n;
  if (have > 0 && !process.argv.includes('--force')) { console.error(`新库里已经有 ${have} 个玩家，为防覆盖已停止。确定要覆盖请加 --force`); process.exit(1); }
  const counts = importDump(dump);
  console.log(counts, '导入完成');
  process.exit(0);
}

const adapter = {
  prepare: query => {
    const st = database.prepare(query);
    return {bind: (...args) => ({
      first: async () => st.get(...args) ?? null,
      all: async () => st.all(...args),
      run: async () => ({meta: {changes: Number(st.run(...args).changes)}}),
    })};
  },
};
const api = createHandler(repository(adapter), Date.now, undefined, {config: loadMuseCatalog(), adminPassword: process.env.ADMIN_PASSWORD ?? '', openRegister: false, starterKit: true});

// 和 Durable Object 一样：接口请求一个一个排队处理，存档不会互相覆盖
let queue = Promise.resolve();
const serial = fn => { const p = queue.then(fn, fn); queue = p.catch(() => {}); return p; };

const MIME = {'.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json; charset=utf-8',
  '.webmanifest': 'application/manifest+json', '.png': 'image/png', '.jpg': 'image/jpeg', '.webp': 'image/webp', '.svg': 'image/svg+xml', '.woff': 'font/woff', '.woff2': 'font/woff2', '.ico': 'image/x-icon', '.mp3': 'audio/mpeg', '.ogg': 'audio/ogg'};

createServer(async (req, res) => {
  try {
    const url = new URL(req.url, 'http://localhost');
    // 搬家（只在全新空服务器上可用：还没有任何玩家、也没设后台密码），由老后台「迁移到新服务器」按钮一次性推过来
    if (url.pathname === '/core-api/migrate-import') {
      const cors = {'Access-Control-Allow-Origin': 'https://yimaixiantu.com', 'Access-Control-Allow-Methods': 'POST, OPTIONS', 'Access-Control-Allow-Headers': 'Content-Type'};
      if (req.method === 'OPTIONS') { res.writeHead(204, cors).end(); return; }
      const fresh = database.prepare('SELECT COUNT(*) AS n FROM core_lab_accounts').get().n === 0 && database.prepare('SELECT COUNT(*) AS n FROM core_lab_admin').get().n === 0;
      if (req.method !== 'POST' || !fresh) { res.writeHead(403, {...cors, 'Content-Type': 'application/json'}).end(JSON.stringify({error: '新服务器已有数据，不能再导入'})); return; }
      const parts = []; let bytes = 0;
      for await (const chunk of req) { bytes += chunk.length; if (bytes > 50e6) { res.writeHead(413, cors).end(); return; } parts.push(chunk); }
      try {
        const dump = JSON.parse(Buffer.concat(parts).toString('utf8'));
        if (dump.format !== 'yimai-backup-1') throw new Error('格式不对');
        const counts = await serial(() => importDump(dump));
        res.writeHead(200, {...cors, 'Content-Type': 'application/json'}).end(JSON.stringify({ok: true, counts}));
      } catch (e) { res.writeHead(400, {...cors, 'Content-Type': 'application/json'}).end(JSON.stringify({error: String(e.message)})); }
      return;
    }
    if (url.pathname.startsWith('/core-api/')) {
      const parts = []; let bytes = 0;
      for await (const chunk of req) { bytes += chunk.length; if (bytes > 4096) { res.writeHead(413).end(); return; } parts.push(chunk); }
      const headers = new Headers();
      for (const [k, v] of Object.entries(req.headers)) if (typeof v === 'string' && k !== 'cf-connecting-ip') headers.set(k, v);
      // 真实 IP（登录限次用）：Caddy 转发时放在 X-Forwarded-For；直连就用对方地址
      const local = ['127.0.0.1', '::1', '::ffff:127.0.0.1'].includes(req.socket.remoteAddress);
      headers.set('CF-Connecting-IP', (local && String(req.headers['x-forwarded-for'] ?? '').split(',')[0].trim()) || req.socket.remoteAddress || 'local');
      const response = await serial(() => api(new Request(url, {method: req.method, headers, body: req.method === 'POST' ? Buffer.concat(parts) : undefined})));
      res.writeHead(response.status, Object.fromEntries(response.headers));
      res.end(Buffer.from(await response.arrayBuffer()));
      return;
    }
    if (req.method !== 'GET' && req.method !== 'HEAD') { res.writeHead(405).end(); return; }
    if (url.pathname === '/') { res.writeHead(302, {Location: '/game.html'}).end(); return; }
    const file = resolve(pub, '.' + decodeURIComponent(url.pathname));
    if (!file.startsWith(pub + sep)) { res.writeHead(404).end(); return; }
    let info; try { info = await stat(file); } catch { res.writeHead(404).end('not found'); return; }
    if (!info.isFile()) { res.writeHead(404).end(); return; }
    const etag = `"${info.size.toString(36)}-${Math.floor(info.mtimeMs).toString(36)}"`;
    // 缓存：带 ?v=（manifest 里按内容算的版本号）的图永久缓存；其它图片/字体缓存 1 小时、过期后先用旧的后台再更新；页面和脚本每次都问一下有没有新版
    const media = /\.(webp|png|jpe?g|gif|svg|woff2?|ttf|otf|mp3|ogg|m4a|wav)$/i.test(file);
    const cache = media && url.searchParams.has('v') ? 'public, max-age=31536000, immutable'
      : media ? 'public, max-age=3600, stale-while-revalidate=604800' : 'public, max-age=0, must-revalidate';
    const head = {'Content-Type': MIME[extname(file)] ?? 'application/octet-stream', ETag: etag, 'Cache-Control': cache};
    if (req.headers['if-none-match'] === etag) { res.writeHead(304, head).end(); return; }
    res.writeHead(200, head);
    res.end(req.method === 'HEAD' ? undefined : await readFile(file));
  } catch (error) {
    console.error(error);
    if (!res.headersSent) res.writeHead(500, {'Content-Type': 'application/json'});
    res.end(JSON.stringify({error: '服务暂不可用'}));
  }
}).listen(Number(process.env.PORT ?? 8080), process.env.HOST ?? '127.0.0.1', () => console.log(`一脉仙途 已启动：http://${process.env.HOST ?? '127.0.0.1'}:${process.env.PORT ?? 8080}  存档：${dbPath}`));
