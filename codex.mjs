// 图鉴收录（state.codex）：见过 / 拿到过就记下，之后用掉、卖掉也不会消失
// mon：打倒过的妖兽编号 m<段><第几只>；pill：丹药 id；herb：灵草名；gf：功法 id
export function codexAdd(state, kind, id) {
  const c = state.codex ??= {mon: [], pill: [], herb: [], gf: []};
  const list = c[kind] ??= [];
  if (!list.includes(id)) list.push(id);
}
export function codexSync(state) {
  for (const key of Object.keys(state.qstat ?? {})) { const m = /^k:(m\d\d)@/.exec(key); if (m) codexAdd(state, 'mon', m[1]); }
  for (const [id, n] of Object.entries(state.pills ?? {})) if (n > 0) codexAdd(state, 'pill', id);
  for (const k of Object.keys(state.herbs ?? {})) { try { const name = JSON.parse(k)[0]; if (typeof name === 'string') codexAdd(state, 'herb', name); } catch {} }
  for (const id of Object.keys(state.ownedManuals ?? {})) codexAdd(state, 'gf', id);
}
