// 图鉴收录（state.codex）：见过 / 拿到过就记下，之后用掉、卖掉也不会消失
// mon：打倒过的妖兽编号 m<段><第几只>；pill：丹药 id；herb：灵草名；gf：功法 id
export function codexAdd(state, kind, id) {
  const c = state.codex ??= {mon: [], pill: [], herb: [], gf: []};
  const list = c[kind] ??= [];
  if (!list.includes(id)) list.push(id);
}
export function codexSync(state) {
  // 老存档一次性补：图鉴六录的本段累计击杀、去过的地图（从悬赏计数器里取，回低段的击杀那时没记，只能从现在开始算）
  if (!state.cxMig) { state.cxMig = 1; state.bandKills ??= {}; for (const [k, n] of Object.entries(state.qstat ?? {})) { const m = /^kall:(\d)$/.exec(k); if (m) state.bandKills[m[1]] = Math.max(state.bandKills[m[1]] ?? 0, n); }
    state.mapsSeen = [...new Set([...(state.mapsSeen ?? []), ...Object.keys(state.qstat ?? {}).filter(k => k.startsWith('kmap:')).map(k => k.slice(5))])]; }
  for (const key of Object.keys(state.qstat ?? {})) { const m = /^k:(m\d\d)@/.exec(key); if (m) codexAdd(state, 'mon', m[1]); }
  for (const [id, n] of Object.entries(state.pills ?? {})) if (n > 0) codexAdd(state, 'pill', id);
  for (const k of Object.keys(state.herbs ?? {})) { try { const name = JSON.parse(k)[0]; if (typeof name === 'string') codexAdd(state, 'herb', name); } catch {} }
  for (const id of Object.keys(state.ownedManuals ?? {})) codexAdd(state, 'gf', id);
}
