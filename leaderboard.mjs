import {pubOf} from './social.mjs';
// 天下仙榜（Louis 2026-12-01）：境界榜、灵石榜、战力榜；秘境榜等秘境开放后接上。
// 境界榜：大境界 → 层数 → 修为，同分时先到的在前（state.rankAt，突破时记下）。
// 灵石榜：当前持有的灵石（不用"累计获得"：退款、取消历练会被重复算成收入，能刷榜）。
// 战力榜：和人物页显示的战力同一个算法（境界属性 + 装备加成，按 W-01 战力权重）。
// 榜单每 60 秒重算一次（全服存档扫一遍），返回前 50 名和自己的名次。
// 每周称号：北京时间每周一 0 点按当时榜单给前三名发称号，挂一周（聊天名字前、榜单上显示）。
import { realmNames } from './w01-rules.mjs';
export const BOARDS = {
  realm: {name:'境界榜', key:s => [s.realm ?? 0, s.layer ?? 1, Math.floor(s.xp ?? 0)], titles:['仙道魁首', '问道先驱']},
  stones: {name:'灵石榜', key:s => [s.spiritStones ?? 0], titles:['灵石首富', '腰缠万贯']},
  power: {name:'战力榜', key:(s, ctx) => [Math.round(ctx.power?.(s) ?? 0)], titles:['战力无双', '万夫莫敌']},
};
export const TOP = 50, CACHE_MS = 60000, WEEK_MS = 7 * 864e5;
// 北京时间的第几周（周一 0 点换周）：1970-01-05 是周一
export const weekOf = now => Math.floor((now + 8 * 3600e3 - 4 * 864e5) / WEEK_MS);
const cmp = (a, b) => { for (let i = 0; i < a.k.length; i++) if (a.k[i] !== b.k[i]) return b.k[i] - a.k[i]; return a.t - b.t; };

export function rankBoard(rows, board, ctx = {}) {
  const def = BOARDS[board];
  const list = rows.filter(r => r.data?.state).map(r => ({id:r.id, s:r.data.state, k:def.key(r.data.state, ctx), t:r.data.state.rankAt ?? r.data.state.since ?? 0})).sort(cmp);
  return list.map((x, i) => ({id:x.id, rank:i + 1, name:x.s.name ?? '无名道友', realm:x.s.realm ?? 0, realmName:realmNames[x.s.realm ?? 0] ?? '', layer:x.s.layer ?? 1,
    stones:x.s.spiritStones ?? 0, xp:Math.floor(x.s.xp ?? 0), power:Math.round(ctx.power?.(x.s) ?? 0)}));
}

// 本周称号：{pid: ['灵石首富', ...]}。kv 记着 {week, titles}；换周后第一次用到时按当时的榜单重算
export function weeklyTitles(rows, ctx = {}) {
  const out = {};
  for (const [board, def] of Object.entries(BOARDS))
    rankBoard(rows, board, ctx).slice(0, 3).forEach(p => (out[p.id] ??= []).push(p.rank === 1 ? def.titles[0] : def.titles[1]));
  return out;
}

export function leaderboards(listRows, ctx = {}, kv = null) {
  const cache = new Map();
  let titles = null;
  async function titlesNow(now) {
    const week = weekOf(now);
    if (titles?.week === week) return titles.map;
    let saved = null; try { saved = kv ? JSON.parse(await kv.get('rank-titles')) : null; } catch {}
    if (saved?.week !== week) { saved = {week, map:weeklyTitles(await listRows(), ctx)}; if (kv) await kv.set('rank-titles', JSON.stringify(saved)); }
    titles = saved; return saved.map;
  }
  async function view(board, me, now) {
    if (!BOARDS[board]) throw Object.assign(new Error('没有这个榜单'), {status:400});
    let c = cache.get(board);
    if (!c || now - c.at > CACHE_MS) { c = {at:now, list:rankBoard(await listRows(), board, ctx)}; cache.set(board, c); }
    const map = await titlesNow(now), mine = c.list.find(x => x.id === me);
    const strip = ({id, ...x}) => ({...x, pub:pubOf(id), titles:map[id] ?? [], me:id === me});
    return {board, name:BOARDS[board].name, updatedAt:c.at, total:c.list.length, week:weekOf(now), top:c.list.slice(0, TOP).map(strip), me:mine ? strip(mine) : null};
  }
  view.titlesOf = async (pid, now) => (await titlesNow(now))[pid] ?? [];
  return view;
}

// 每次存档前调用：境界上升时记下时间（同境界同层时先到者排前）
export function trackRank(before, state, now) {
  const a = (before.realm ?? 0) * 100 + (before.layer ?? 1), b = (state.realm ?? 0) * 100 + (state.layer ?? 1);
  if (b > a || state.rankAt == null) state.rankAt = b > a ? now : (state.since ?? now);
}
