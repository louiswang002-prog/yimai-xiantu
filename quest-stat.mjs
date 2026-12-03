import {countBandKills} from './codex6.mjs';
// 悬赏阁计数器（state.qstat）：各种行为的累计次数。悬赏出现时记下当时的值，进度 = 现在 − 当时。
// 这个文件不依赖别的模块，历练 / 灵田 / 丹房等地方直接调用。
export function qbump(state, key, n = 1) {
  if (!(n > 0)) return;
  const q = state.qstat ??= {};
  q[key] = (q[key] ?? 0) + n;
}
// 历练第 from…to−1 只（k 从 0 起）倒下：按妖兽编号 m<段><第几只>（每张图 5 种轮流，第 5 种是首领）和地图计数；回低段打的不算
export function qcountKills(state, run, from, to) {
  if (!(to > from)) return;
  // 图鉴：回低段打的也算见过
  const c = state.codex ??= {mon: [], pill: [], herb: [], gf: []}; c.mon ??= [];
  for (let k = from; k < Math.min(to, from + 5); k++) { const id = `m${run.tier}${k % 5 + 1}`; if (!c.mon.includes(id)) c.mon.push(id); }
  countBandKills(state, run.tier, to - from);
  { const id = run.mapId ?? `${run.tier}:${run.layer ?? 1}`, seen = state.mapsSeen ??= []; if (!seen.includes(id)) seen.push(id); }   // 图鉴「地图」页   // 万妖录：本段累计击杀（回低段打的也算那一段）
  if (run.low) return;
  const map = run.mapId ?? `${run.tier}:${run.layer ?? 1}`;
  for (let k = from; k < to; k++) qbump(state, `k:m${run.tier}${k % 5 + 1}@${map}`);
  qbump(state, `kall:${run.tier}`, to - from);
  qbump(state, `kmap:${map}`, to - from);
  if (run.mapRealm != null) for (let k = from; k < to; k++) qbump(state, `kr:R${run.mapRealm}:${k % 4}`);   // FINAL9 本境图：指定妖兽每 4 只 1 只，任意模式都算
}
