// 符箓（w14_talisman.json，FINAL11，md5 74d0b81e）
// 画符：在符案即时完成，每天最多 10 张；每张 = 灵石 10P（符纸 5P + 工费 5P）+ 本段妖兽材料 2 份。
// 运气：1% 直接出替死符（顶替本次，不重置极品保底）；否则 5% 出极品（效果 × 1.5），连续 49 次没出极品则第 50 次必出。
// 历练符每场最多 1 张：攻击符攻 +15%、护体符防 +15%、噬血符伤害 +10%、减伤符受伤 −20%（极品 × 1.5）。
// 替死符：历练中倒下时自动生效，满血原地继续，每场最多 1 张。突破护身符：大境突破每张 +10%（极品 +15%），与辅助丹共用"最多 3 个、封顶 98%"。
// 灵田符：价格、配方未定（w14 field_talisman 只定效果），暂不开放画符。
import {serverDay} from './adventure-rules.mjs';
import {adventureConfig} from './adventure-rules.mjs';

const fail = m => Object.assign(new Error(m), {status: 400});
export const TAL = {
  dailyLimit: 10, costP: 10, materials: 2, deathRate: .01, epicRate: .05, pity: 50, epicMult: 1.5,
  kinds: {
    atk: {name: '攻击符', v: .15, desc: '历练攻击 +15%'},
    def: {name: '护体符', v: .15, desc: '历练防御 +15%'},
    blood: {name: '噬血符', v: .10, desc: '历练造成伤害 +10%'},
    shield: {name: '减伤符', v: .20, desc: '历练受到伤害 −20%'},
    guard: {name: '突破护身符', v: .10, desc: '大境突破成功率 +10%'},
  },
};
const bandOf = state => Math.min(6, Math.floor((state.realm ?? 0) / 3));
const P = state => adventureConfig.killStones[bandOf(state)];
const T = state => {
  const t = state.tal ??= {inv: {}, death: 0, pity: 0, use: null, death_on: true};
  for (const k of Object.keys(TAL.kinds)) t.inv[k] ??= [0, 0];   // [普通, 极品]
  return t;
};
const effect = (kind, epic) => TAL.kinds[kind].v * (epic ? TAL.epicMult : 1);

export function drawTalisman(state, kind, count, now, random = Math.random) {
  if (!TAL.kinds[kind]) throw fail('没有这种符');
  const n = Number.isInteger(count) && count > 0 ? count : 1, t = T(state), day = serverDay(now);
  if (t.day !== day) { t.day = day; t.drawn = 0; }
  if (t.drawn + n > TAL.dailyLimit) throw fail(`每天最多画 ${TAL.dailyLimit} 张，今天还能画 ${TAL.dailyLimit - t.drawn} 张`);
  const tier = bandOf(state) + 1, mats = state.loot?.materials?.[tier] ?? 0, cost = TAL.costP * P(state) * n;
  if (mats < TAL.materials * n) throw fail(`${tier}段妖兽材料不够（每张 ${TAL.materials} 份）`);
  if ((state.spiritStones ?? 0) < cost) throw fail('灵石不足');
  state.spiritStones -= cost; state.loot.materials[tier] -= TAL.materials * n; t.drawn += n;
  const got = {normal: 0, epic: 0, death: 0};
  for (let i = 0; i < n; i++) {
    if (random() < TAL.deathRate) { t.death++; got.death++; continue; }
    const epic = t.pity >= TAL.pity - 1 || random() < TAL.epicRate;
    t.pity = epic ? 0 : t.pity + 1;
    t.inv[kind][epic ? 1 : 0]++; got[epic ? 'epic' : 'normal']++;
  }
  const name = TAL.kinds[kind].name;
  return `画符 ${n} 张（灵石 ${cost}、妖兽材料 ${TAL.materials * n}）：` + [got.normal && `${name} ×${got.normal}`, got.epic && `极品${name} ×${got.epic}`, got.death && `替死符 ×${got.death}（稀有！）`].filter(Boolean).join('、');
}

// 历练带符：选一种（含极品）或不带；替死符开关
export function setTalismanUse(state, kind, epic, deathOn) {
  const t = T(state);
  if (deathOn !== undefined) { t.death_on = !!deathOn; return deathOn ? '历练会自动带上替死符' : '历练不再带替死符'; }
  if (kind == null) { t.use = null; return '历练不带符'; }
  if (!TAL.kinds[kind] || kind === 'guard') throw fail('这种符不能带进历练');
  t.use = {kind, epic: !!epic};
  return `历练将带上${epic ? '极品' : ''}${TAL.kinds[kind].name}（每场 1 张，开场扣）`;
}
// 开场取符：返回 {mods, used, revive}，并扣库存（历练符开场扣；替死符只在真的倒下时扣，见 consumeDeath）
export function takeRunTalisman(state) {
  const t = state.tal; if (!t) return {mods: null, used: null, revive: false};
  let used = null, mods = null;
  if (t.use && t.inv[t.use.kind]?.[t.use.epic ? 1 : 0] > 0) {
    t.inv[t.use.kind][t.use.epic ? 1 : 0]--; used = {...t.use};
    const v = effect(used.kind, used.epic);
    mods = {atk: used.kind === 'atk' ? v : 0, def: used.kind === 'def' ? v : 0, dmg: used.kind === 'blood' ? v : 0, taken: used.kind === 'shield' ? v : 0};
  }
  return {mods, used, revive: t.death_on !== false && t.death > 0};
}
export const consumeDeath = state => { if (state.tal?.death > 0) state.tal.death--; };
export function applyTalisman(stats, mods) {
  if (!mods) return stats;
  return {...stats, attack: stats.attack * (1 + mods.atk), defense: stats.defense * (1 + mods.def), dmgMult: (stats.dmgMult ?? 1) * (1 + mods.dmg), takenMult: (stats.takenMult ?? 1) * (1 - mods.taken)};
}

// 突破护身符：{n 普通张数, e 极品张数}，与辅助丹合计最多 3；返回加成（百分点），并扣库存
export function guardBonus(state, n = 0, e = 0) {
  const t = T(state);
  if (!Number.isInteger(n) || !Number.isInteger(e) || n < 0 || e < 0) throw fail('护身符数量无效');
  if (t.inv.guard[0] < n || t.inv.guard[1] < e) throw fail('突破护身符不够');
  return {pct: (n * effect('guard', false) + e * effect('guard', true)) * 100, count: n + e, take: () => { t.inv.guard[0] -= n; t.inv.guard[1] -= e; }};
}

export function talismanView(state, now) {
  const t = state.tal, day = serverDay(now), tier = bandOf(state) + 1;
  return {kinds: Object.entries(TAL.kinds).map(([id, k]) => ({id, name: k.name, desc: k.desc, n: t?.inv?.[id]?.[0] ?? 0, e: t?.inv?.[id]?.[1] ?? 0})),
    death: t?.death ?? 0, deathOn: t?.death_on !== false, use: t?.use ?? null, drawnToday: t?.day === day ? t.drawn : 0, dailyLimit: TAL.dailyLimit,
    cost: TAL.costP * P(state), materials: TAL.materials, tier, haveMaterials: state.loot?.materials?.[tier] ?? 0, pity: t?.pity ?? 0};
}
