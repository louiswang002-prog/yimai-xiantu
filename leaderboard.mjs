// 天下仙榜（Louis 2026-12-01）：境界榜、灵石榜；秘境榜等秘境开放后接上。
// 境界榜：大境界 → 层数 → 修为，同分时先到的在前（state.rankAt，突破时记下）。
// 灵石榜：当前持有的灵石（不用"累计获得"：退款、取消历练会被重复算成收入，能刷榜）。
// 榜单每 60 秒重算一次（全服存档扫一遍），返回前 50 名和自己的名次。
import { realmNames } from './w01-rules.mjs';
export const BOARDS = {
  realm: {name:'境界榜', key: s => [s.realm ?? 0, s.layer ?? 1, Math.floor(s.xp ?? 0)], tie: s => s.rankAt ?? s.since ?? 0,
    show: s => `${realmNames[s.realm ?? 0] ?? ''}${s.layer ?? 1}层`},
  stones: {name:'灵石榜', key: s => [s.spiritStones ?? 0], tie: s => s.rankAt ?? s.since ?? 0, show: s => String(s.spiritStones ?? 0)},
};
export const TOP = 50, CACHE_MS = 60000;
const cmp = (a, b) => { for (let i = 0; i < a.k.length; i++) if (a.k[i] !== b.k[i]) return b.k[i] - a.k[i]; return a.t - b.t; };

export function rankBoard(rows, board) {
  const def = BOARDS[board];
  const list = rows.filter(r => r.data?.state).map(r => ({id:r.id, s:r.data.state, k:def.key(r.data.state), t:def.tie(r.data.state)})).sort(cmp);
  return list.map((x, i) => ({id:x.id, rank:i + 1, name:x.s.name ?? '无名道友', realm:x.s.realm ?? 0, realmName:realmNames[x.s.realm ?? 0] ?? '', layer:x.s.layer ?? 1,
    value:def.show(x.s), stones:x.s.spiritStones ?? 0, xp:Math.floor(x.s.xp ?? 0)}));
}

export function leaderboards(listRows) {
  const cache = new Map();
  return async function view(board, me, now) {
    if (!BOARDS[board]) throw Object.assign(new Error('没有这个榜单'), {status:400});
    let c = cache.get(board);
    if (!c || now - c.at > CACHE_MS) { c = {at:now, list:rankBoard(await listRows(), board)}; cache.set(board, c); }
    const mine = c.list.find(x => x.id === me);
    const strip = ({id, ...x}) => ({...x, me:id === me});
    return {board, name:BOARDS[board].name, updatedAt:c.at, total:c.list.length, top:c.list.slice(0, TOP).map(strip), me:mine ? strip(mine) : null};
  };
}

// 每次存档前调用：境界上升时记下时间（同境界同层时先到者排前）
export function trackRank(before, state, now) {
  const a = (before.realm ?? 0) * 100 + (before.layer ?? 1), b = (state.realm ?? 0) * 100 + (state.layer ?? 1);
  if (b > a || state.rankAt == null) state.rankAt = b > a ? now : (state.since ?? now);
}
