// 储物戒里的丹方（Louis 2026-12-01）：历练掉的丹方先进储物戒，点"使用"才学会（进丹方册）；
// 已经学会的多余丹方可以"分解"，化成炼丹进度（累计炉时 furnaceMs，丹炉等级按累计炉时升级，等级越高成丹率越高）。
// 分解所得 = 每张 段位 × 品级小时数（下品 1 / 中品 2 / 上品 3 / 极品 8），见 待确认.md。
const HOUR = 3600000;
export const DECOMPOSE_HOURS = {下品: 1, 中品: 2, 上品: 3, 极品: 8};
const fail = m => Object.assign(new Error(m), {status: 400});
export const decomposeHours = (catalog, id) => { const r = catalog.recipes.get(id); if (!r) return 0;
  return (r.tier ?? 1) * (DECOMPOSE_HOURS[catalog.pills.get(r.pillId)?.grade] ?? 1); };

export function learnRecipe(state, catalog, id) {
  const r = catalog.recipes.get(id), s = state.recipeScrolls ?? {};
  if (!r || !(s[id] > 0)) throw fail('储物戒里没有这张丹方');
  if ((state.unlockedRecipes ?? []).includes(id)) throw fail('这张丹方已经学会了，可以分解');
  s[id] -= 1; if (!s[id]) delete s[id];
  state.unlockedRecipes = [...(state.unlockedRecipes ?? []), id];
  return `参悟丹方「${r.name ?? id}」，已收入丹方册`;
}

export function decomposeRecipe(state, catalog, id, count = 1) {
  const r = catalog.recipes.get(id), s = state.recipeScrolls ?? {};
  if (!Number.isInteger(count) || count < 1) throw fail('数量不对');
  if (!r || !(s[id] >= count)) throw fail('储物戒里没有这么多张');
  if (!(state.unlockedRecipes ?? []).includes(id)) throw fail('还没学会的丹方不能分解，先使用');
  s[id] -= count; if (!s[id]) delete s[id];
  const hours = decomposeHours(catalog, id) * count;
  state.furnaceMs = (state.furnaceMs ?? 0) + hours * HOUR;
  return `分解丹方「${r.name ?? id}」×${count}，炼丹进度 +${hours} 小时`;
}
