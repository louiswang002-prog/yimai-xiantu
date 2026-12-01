// Cloudflare Worker 入口（新网址 yimai-xiantu-v2）。
// 静态文件（game.html / 图片 / 字体）由 Workers Static Assets 直接发；/core-api/* 交给一个 Durable Object，
// 存档放在它自带的 SQLite 里（不用另外建数据库），所有请求在同一处顺序执行，不会互相覆盖。
import {DurableObject} from 'cloudflare:workers';
import {createHandler} from './api.mjs';
import {repository} from './repository.mjs';
import {loadMuseCatalog} from './muse-catalog.mjs';
import {sqlAdapter, SCHEMA} from './worker-db.mjs';

export class GameStore extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    for (const statement of SCHEMA.split(';').map(x => x.trim()).filter(Boolean)) ctx.storage.sql.exec(statement);
    this.api = createHandler(repository(sqlAdapter(ctx.storage.sql)), Date.now, undefined, {config: loadMuseCatalog(), adminPassword: env.ADMIN_PASSWORD ?? '', openRegister: false});
  }
  fetch(request) { return this.api(request); }
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (url.pathname.startsWith('/core-api/')) {
      if (request.method === 'POST' && Number(request.headers.get('content-length') ?? 0) > 4096) return new Response(null, {status: 413});
      return env.GAME.get(env.GAME.idFromName('main')).fetch(request);
    }
    if (url.pathname === '/admin' || url.pathname === '/admin/') return Response.redirect(new URL('/admin.html', url), 302);
    if (url.pathname === '/') return Response.redirect(new URL('/game.html', url), 302);
    return env.ASSETS.fetch(request);
  },
};
