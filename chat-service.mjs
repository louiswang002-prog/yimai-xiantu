// 世界频道（Louis 2026-12-01）：所有人一个频道；名字前带境界；可"炫耀"储物戒里的装备 / 丹方 / 功法。
// 存进 core_lab_chat（保留 3 天，上线拉最近 50 条）；开关、禁言、屏蔽词存 core_lab_kv。没有数据库时（单元测试）退回内存。
// 防乱：每条最多 60 字，同一人 5 秒一条，屏蔽词打 *，后台可删消息、禁言、关频道。
// 发言门槛（Louis 2026-12-01）：练气二层及以上才能在世界频道发言（Louis 改为二层），低于的只能看——挡小号刷屏
export const CHAT_MIN_REALM = 0, CHAT_MIN_LAYER = 2;
export const canSpeak = s => (s.realm ?? 0) > CHAT_MIN_REALM || ((s.realm ?? 0) === CHAT_MIN_REALM && (s.layer ?? 1) >= CHAT_MIN_LAYER);
export const CHAT_MAX = 60, CHAT_GAP_MS = 5000, CHAT_KEEP_MS = 3 * 24 * 3600 * 1000, CHAT_PAGE = 50;
// 基础屏蔽词（脏话 / 引流 / 赌博色情类）；后台可以加。只做打码，不拦截整条。
export const BASE_WORDS = ['傻逼', '煞笔', '沙比', '傻b', 'sb', '操你', '草你', '肏', '尼玛', '你妈', '妈的', '他妈', '日你', '去死', '贱人', '婊子', '狗日',
  '王八蛋', '畜生', '杂种', '滚蛋', '脑残', '弱智', 'fuck', 'shit', 'bitch', '加微信', '加v', '加qq', '加群', '代练', '外挂', '刷钻', '赌博', '博彩', '色情',
  '约炮', '裸聊', '黄片', '毒品', '冰毒', '法轮', '台独', '藏独', '疆独', '六四', '习近平', '共产党'];

const norm = s => s.toLowerCase().replace(/[\s​-‏·.,，。、!！?？_\-*]/g, '');
export function maskWords(text, words) {
  let out = text;
  for (const w of words) {
    if (!w) continue;
    // 允许词中间夹空格、符号（"傻 逼"），按字母不区分大小写
    const re = new RegExp([...w].map(c => c.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('[\\s\\u200b-\\u200f·.,，。、!！?？_\\-*]*'), 'gi');
    out = out.replace(re, m => '*'.repeat([...m].filter(c => norm(c)).length || 1));
  }
  return out;
}

export function chatStore(db) {
  const mem = {rows: [], seq: 0, kv: new Map()};
  const kvGet = async k => db ? (await db.prepare('SELECT v FROM core_lab_kv WHERE k = ?').bind(k).first())?.v ?? null : mem.kv.get(k) ?? null;
  const kvSet = async (k, v) => db ? db.prepare('INSERT INTO core_lab_kv (k, v) VALUES (?, ?) ON CONFLICT(k) DO UPDATE SET v = excluded.v').bind(k, v).run() : mem.kv.set(k, v);
  const json = async (k, d) => { try { return JSON.parse(await kvGet(k)) ?? d; } catch { return d; } };
  const last = new Map();   // 发言间隔：只在内存（Durable Object 单实例）
  return {
    kv: {get: kvGet, set: kvSet},
    async settings() { return {on: (await kvGet('chat-on')) !== '0', words: await json('chat-words', []), mutes: await json('chat-mutes', {})}; },
    setOn: on => kvSet('chat-on', on ? '1' : '0'),
    setWords: words => kvSet('chat-words', JSON.stringify(words)),
    async mute(pid, until, name) { const m = await json('chat-mutes', {}); if (until) m[pid] = {until, name}; else delete m[pid]; await kvSet('chat-mutes', JSON.stringify(m)); },
    async list(after, now, {all = false, limit = CHAT_PAGE} = {}) {
      const since = now - CHAT_KEEP_MS;
      if (!db) return mem.rows.filter(r => r.at >= since && r.id > after && (all || !r.deleted)).slice(-limit);
      const rows = await db.prepare(`SELECT id, at, pid, data, deleted FROM core_lab_chat WHERE at >= ? AND id > ?${all ? '' : ' AND deleted = 0'} ORDER BY id DESC LIMIT ?`).bind(since, after, limit).all();
      return rows.reverse().map(r => ({id: r.id, at: r.at, pid: r.pid, deleted: r.deleted, ...JSON.parse(r.data)}));
    },
    async lastId() { if (!db) return mem.seq; return (await db.prepare('SELECT MAX(id) AS m FROM core_lab_chat').bind().first())?.m ?? 0; },
    async deletedSince(now) {   // 被后台删掉的消息 id：客户端据此从窗口里拿掉
      if (!db) return mem.rows.filter(r => r.deleted && r.at >= now - CHAT_KEEP_MS).map(r => r.id);
      return (await db.prepare('SELECT id FROM core_lab_chat WHERE deleted = 1 AND at >= ?').bind(now - CHAT_KEEP_MS).all()).map(r => r.id);
    },
    async post(pid, msg, now) {
      const wait = (last.get(pid) ?? -Infinity) + CHAT_GAP_MS - now;
      if (wait > 0) throw Object.assign(new Error(`发言太快，${Math.ceil(wait / 1000)} 秒后再发`), {status: 429});
      last.set(pid, now);
      if (!db) { const row = {id: ++mem.seq, at: now, pid, deleted: 0, ...msg}; mem.rows.push(row); if (mem.rows.length > 500) mem.rows.shift(); return row.id; }
      await db.prepare('INSERT INTO core_lab_chat (at, pid, data) VALUES (?, ?, ?)').bind(now, pid, JSON.stringify(msg)).run();
      await db.prepare('DELETE FROM core_lab_chat WHERE at < ?').bind(now - CHAT_KEEP_MS).run();
      return this.lastId();
    },
    async remove(id) { if (!db) { const r = mem.rows.find(x => x.id === id); if (r) r.deleted = 1; return; } await db.prepare('UPDATE core_lab_chat SET deleted = 1 WHERE id = ?').bind(id).run(); },
  };
}

// 检查一条发言：去掉换行和首尾空白、限长、打码。返回干净的文字（可以为空，只要带了炫耀的东西）。
export function cleanText(raw, words) {
  if (raw != null && typeof raw !== 'string') throw Object.assign(new Error('消息格式不对'), {status: 400});
  const text = String(raw ?? '').replace(/[\r\n\t]+/g, ' ').replace(/[\u0000-\u001f\u007f]/g, '').trim();
  if ([...text].length > CHAT_MAX) throw Object.assign(new Error(`一条最多 ${CHAT_MAX} 个字`), {status: 400});
  return maskWords(text, [...BASE_WORDS, ...words]);
}
