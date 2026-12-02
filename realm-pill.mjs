// 大境专属丹的坊市系统价（变更补丁 2026-12-01 第 5 条；数值在 W-01.realm_gates，待 Muse 正式配置）：
// 市场价：段门 = 500 × 每杀灵石[新段]，非段门 = 100 × 每杀灵石[本段]；系统只卖下 / 中 / 上（× 0.6 / 1 / 1.8），极品只能自炼。
// 只卖"下一次大境突破"要用的那一种（突破进入 当前大境 + 1）。
import {realmGates, isGate, parseRealmPill, realmPillId, realmPillName, realmNames} from './w01-rules.mjs';
import {adventureConfig} from './adventure-rules.mjs';

const fail = m => Object.assign(new Error(m), {status: 400});
export const marketPrice = target => (isGate(target) ? realmGates.market_price_mult.gate : realmGates.market_price_mult.non_gate) * adventureConfig.killStones[Math.min(6, Math.floor(target / 3))];
export const shopPrice = (target, grade) => Math.round(marketPrice(target) * realmGates.shop_grade_mult[grade]);

export function realmPillShop(state) {
  const target = (state.realm ?? 0) + 1;
  if (target >= realmNames.length) return null;
  return {target, name: realmPillName(target), gate: isGate(target), realmName: realmNames[target],
    offers: realmGates.shop_grade_mult.map((_, g) => ({id: realmPillId(target, g), grade: realmGates.grades[g], price: shopPrice(target, g)}))};
}

export function buyRealmPill(state, pillId) {
  const rp = parseRealmPill(pillId), shop = realmPillShop(state);
  if (!rp || !shop) throw fail('没有这种丹');
  if (rp.target !== shop.target) throw fail('坊市只卖下一次大境突破要用的专属丹');
  if (rp.grade >= realmGates.shop_grade_mult.length) throw fail('极品专属丹只能自炼');
  const price = shopPrice(rp.target, rp.grade);
  if (!Number.isSafeInteger(state.spiritStones) || state.spiritStones < price) throw fail('灵石不足');
  state.spiritStones -= price;
  state.pills ??= {}; state.pills[pillId] = (state.pills[pillId] ?? 0) + 1;
  return `买到${realmGates.grades[rp.grade]}${shop.name}，花费 ${price} 灵石`;
}
