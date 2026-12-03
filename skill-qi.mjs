// 技能耗灵气（FINAL8，W-01 skill_qi，muse-official/W-01.json md5 838d82c8）：
// 筑基起，历练中主修功法技能每放一次耗灵气 = 2 × 灵脉等级上限（min(10, 大境 + 2)）；技能按战斗时间每 5 秒一次，赶路不放。
// 开场结算：可用灵气 = 当前灵气 + 本场 1 小时自然回复 − 保留量；触发比例 = min(1, ⌊可用 ÷ 每次耗气⌋ ÷ 应放次数)；
// 有效倍率 = 1 + 比例 × rate × (mult − 1)；开场一次性扣灵气。保留量（默认开）= 下一次突破所需灵气（小境 400 / 大境 1500）。
// 灵气不够时开场自动吃回气丹（默认开）。
import official from './muse-official/W-01.json' with {type:'json'};
import {qiCapacity, qiRegenPerHour, layersPerRealm} from './w01-rules.mjs';
import {qiPillRestore} from './alchemy-service.mjs';

const C = official.skill_qi;
export const SKILL_QI = {
  startMajor: C.start_major.value, interval: C.cast_interval_sec.value,
  reserveDefault: C.reserve_breakthrough_qi.value, autoPillDefault: C.auto_eat_qi_pill.value,
  qiCost: official.breakthrough.qi_cost,
};
export const skillQiCost = realm => 2 * Math.min(10, realm + 2);
export const skillQiPrefs = state => ({reserve: state.skillQi?.reserve ?? SKILL_QI.reserveDefault, autoPill: state.skillQi?.autoPill ?? SKILL_QI.autoPillDefault});
export function setSkillQi(state, key, on) {
  if (!['reserve', 'autoPill'].includes(key) || typeof on !== 'boolean') throw Object.assign(new Error('设置无效'), {status: 400});
  state.skillQi = {...skillQiPrefs(state), [key]: on};
  return key === 'reserve' ? (on ? '已开启：保留突破灵气' : '已关闭：保留突破灵气') : (on ? '已开启：灵气不够自动服回气丹' : '已关闭：自动服回气丹');
}
export const reserveQi = state => state.layer >= layersPerRealm ? SKILL_QI.qiCost.major : SKILL_QI.qiCost.small;

// 回气丹（kind recovery），按品级从低到高吃：下品先吃
const QI_ORDER = ['下品', '中品', '极品'];
function eatOne(state, catalog) {
  const pills = [...catalog.pills.values()].filter(p => p.kind === 'recovery' && (state.pills?.[p.id] ?? 0) > 0)
    .sort((a, b) => QI_ORDER.indexOf(a.grade) - QI_ORDER.indexOf(b.grade));
  const p = pills[0];
  if (!p) return null;
  if (--state.pills[p.id] === 0) delete state.pills[p.id];
  state.qi = Math.min(qiCapacity(state.vein), state.qi + qiPillRestore(p.grade, state.realm));
  return p;
}

// 开场一次性结算。casts = 本场应放次数（战斗秒数 ÷ 5，向下取整）。返回 {ratio, cost, need, used, eaten}；炼气或没有技能时 ratio = 1、不耗。
export function settleSkillQi(state, catalog, casts) {
  if ((state.realm ?? 0) < SKILL_QI.startMajor || !(casts > 0)) return {ratio: 1, cost: 0, need: 0, used: 0, eaten: 0, free: true};
  const cost = skillQiCost(state.realm), prefs = skillQiPrefs(state), need = casts * cost;
  const reserve = prefs.reserve ? reserveQi(state) : 0, regen = qiRegenPerHour(state.vein);
  const avail = () => Math.max(0, state.qi + regen - reserve);
  let eaten = 0;
  // 自动服丹：灵气满了吃不进就停（回复量封顶灵气上限）
  while (prefs.autoPill && avail() < need && state.qi < qiCapacity(state.vein) && eatOne(state, catalog)) eaten++;
  const fire = Math.min(casts, Math.floor(avail() / cost)), used = fire * cost;
  state.qi -= used;   // 可以暂时低于 0（借了本场 1 小时的自然回复），之后按时间回
  return {ratio: Math.min(1, fire / casts), cost, need, used, eaten, casts};
}
