import config from './w01/W-01_修炼配置.json' with {type:'json'};

export const HOUR = 60 * 60 * 1000;
const SECONDS_PER_HOUR = HOUR / 1000;
const {realms,tuna,breakthrough,attributes,qi,spirit_vein:vein} = config;
export const realmNames = Object.freeze([...realms.names]);
export const layersPerRealm = realms.layers_per_realm;
export const sessionGraceMs = tuna.session_grace_ms;
export const offlineRate = tuna.offline.mult;
export const offlineCapMs = tuna.offline.cap_hours * HOUR;
export const breakthroughPillMax = breakthrough.pill_max;

const positive = value => Number.isFinite(value) && value > 0;
const probability = value => Number.isFinite(value) && value >= 0 && value <= 1;
const requireData = (ok, field) => {
  if (!ok) throw new Error('W-01 正式配置缺失或无效：' + field);
};
const table = (data, check) => Array.isArray(data) && data.length === realmNames.length && data.every(check);

requireData(realmNames.length > 0 && realmNames.every(name => typeof name === 'string' && name.trim()) &&
  new Set(realmNames).size === realmNames.length && table(realms.days,positive) &&
  table(realms.band_of_realm, band => Number.isSafeInteger(band) && band >= 0) &&
  positive(realms.requirement_base.start) && positive(realms.requirement_base.multiplier) &&
  Number.isSafeInteger(layersPerRealm) && layersPerRealm > 0, '境界与每境需求');
requireData(probability(tuna.rate.share) && tuna.rate.share > 0 && positive(tuna.rate.calibration_hours) &&
  positive(tuna.gentle_b.tuna_mult) && positive(tuna.gentle_b.need_scale) &&
  probability(offlineRate) && positive(tuna.offline.cap_hours) && positive(sessionGraceMs), '吐纳与离线');
requireData(probability(breakthrough.small_base) && probability(breakthrough.major_base) &&
  probability(breakthrough.cap) && probability(breakthrough.floor) && breakthrough.floor <= breakthrough.cap &&
  probability(breakthrough.fail_streak_bonus) && probability(breakthrough.pill_bonus_per) &&
  Number.isSafeInteger(breakthroughPillMax) && breakthroughPillMax > 0 && breakthrough.pill_scope === 'major' &&
  positive(breakthrough.qi_cost.small) && positive(breakthrough.qi_cost.major) &&
  probability(breakthrough.fail_deduct.small) && probability(breakthrough.fail_deduct.major), '突破');
requireData(table(attributes.attack_base,positive) && table(attributes.defense_base,positive) &&
  table(attributes.hp_base,positive) && positive(attributes.per_layer_mult) &&
  positive(attributes.power_weights.attack) && positive(attributes.power_weights.defense) &&
  positive(attributes.power_weights.health), '境界属性与战力');
requireData(positive(qi.capacity_per_level) && positive(qi.recovery_per_level_per_hour), '灵气');

export function rawRealmRequirement(realm) {
  if (!Number.isInteger(realm) || realm < 0 || realm >= realmNames.length) throw new RangeError('境界无效');
  return realms.requirement_base.start * realms.requirement_base.multiplier ** realm;
}

export const realmRequirement = realm => rawRealmRequirement(realm) * tuna.gentle_b.need_scale;
export const layerThreshold = (realm, layer) => layer * (realmRequirement(realm) / layersPerRealm);

// 灵脉（FINAL5 第三节，Louis 2026-12-01 定以总表为主）：等级上限 min(10, 大境 + 2)；升级费 1000 × 3^(等级 − 1)；
// 吐纳倍率 g = 1 + 0.04 × (等级 − 1)，基础吐纳再除以"升满时的 g"做归一化——升满的人速度不变，没升满的人变慢。
export const veinCap = realm => Math.min(10, realm + 2);
export const veinUpgradeCost = level => vein.upgrade_cost.base * vein.upgrade_cost.multiplier ** (level - 1);
export const veinTunaMult = level => 1 + vein.tuna_per_level * (level - 1);
// 吐纳速度（每秒修为）。不传灵脉等级 = 按升满算（与旧口径相同，供只看境界基线的地方用）
export function cultivationRate(realm, veinLevel = veinCap(realm)) {
  const rawRate = tuna.rate.share * rawRealmRequirement(realm) / realms.days[realm] /
    (tuna.rate.calibration_hours * SECONDS_PER_HOUR);
  const lv = Math.max(1, Math.min(veinCap(realm), veinLevel | 0 || 1));
  return rawRate * tuna.gentle_b.tuna_mult * veinTunaMult(lv) / veinTunaMult(veinCap(realm));
}

export function breakthroughRules(major, failures, pillCount) {
  if (!Number.isSafeInteger(failures) || failures < 0 ||
      !Number.isInteger(pillCount) || pillCount < 0 || pillCount > breakthroughPillMax)
    throw new RangeError('突破参数无效');
  if (!major && pillCount) throw Object.assign(new Error('突破丹仅可用于大境突破'), {status:400});
  const baseline = major ? breakthrough.major_base : breakthrough.small_base;
  const chance = baseline + breakthrough.pill_bonus_per * pillCount + breakthrough.fail_streak_bonus * failures;
  return {
    qi: major ? breakthrough.qi_cost.major : breakthrough.qi_cost.small,
    chance: Math.max(breakthrough.floor, Math.min(breakthrough.cap, chance)) * 100,
    lossPercent: (major ? breakthrough.fail_deduct.major : breakthrough.fail_deduct.small) * 100,
  };
}

// ---- 大境专属丹与段门（变更补丁 2026-12-01 第 5 条；数值在 W-01.realm_gates，待 Muse 正式配置替换）----
export const realmGates = config.realm_gates;
export const isGate = targetRealm => realmGates.gates.includes(targetRealm);
// 专属丹 id：RP-<目标大境两位>-<品 0 下 1 中 2 上 3 极>，比如 RP-01-1 = 中品筑基丹
export const realmPillId = (target, grade) => `RP-${String(target).padStart(2, '0')}-${grade}`;
export const parseRealmPill = id => { const m = /^RP-(\d\d)-([0-3])$/.exec(id ?? ''); return m ? {target:+m[1], grade:+m[2]} : null; };
export const realmPillName = target => realmGates.pill_names[target - 1];
// 大境突破的成功率（targetRealm = 突破后进入的大境）：
// 段门：服专属丹 = 品级成功率 + 每颗辅助丹 10%（最多 3 颗，封顶 98%），失败扣 5%；硬冲 = 5%，失败扣 10%；连败第 10 次必成
// 非段门：原规则（60% + 连败 + 辅助丹）再加专属丹品级加成（+10/20/30/45%），封顶 98%
export function majorRules(targetRealm, failures, auxCount, pillGrade) {
  const g = realmGates, gate = isGate(targetRealm), hasPill = Number.isInteger(pillGrade);
  if (!Number.isInteger(auxCount) || auxCount < 0 || auxCount > g.aux_max) throw new RangeError('辅助丹数量无效');
  const qiCost = breakthrough.qi_cost.major;
  if (gate) {
    if (failures >= g.gate_pity_fails - 1) return {qi:qiCost, chance:100, lossPercent:0, gate, pity:true};
    if (!hasPill) return {qi:qiCost, chance:g.gate_hard_chance * 100, lossPercent:g.gate_hard_fail_deduct * 100, gate};
    return {qi:qiCost, chance:Math.round(Math.min(g.cap, g.gate_pill_chance[pillGrade] + g.gate_aux_bonus * auxCount) * 1e6) / 1e4, lossPercent:g.gate_pill_fail_deduct * 100, gate};
  }
  const base = breakthroughRules(true, failures, auxCount);
  return {...base, chance:Math.round(Math.min(g.cap * 100, base.chance + (hasPill ? g.non_gate_bonus[pillGrade] * 100 : 0)) * 1e4) / 1e4, gate};
}

export const qiCapacity = veinLevel => qi.capacity_per_level * veinLevel;
export const qiRegenPerHour = veinLevel => qi.recovery_per_level_per_hour * veinLevel;
export const breakthroughPillBonus = breakthrough.pill_bonus_per * 100;

export function recoverQi(current, veinLevel, elapsedMs) {
  return Math.min(qiCapacity(veinLevel),
    current + qi.recovery_per_level_per_hour * veinLevel * Math.max(0, elapsedMs) / HOUR);
}

export const realmLayerMultiplier = layer => attributes.per_layer_mult ** (layer - 1);

export function combatPower({attack,defense,health}) {
  const weights = attributes.power_weights;
  return attack * weights.attack + defense * weights.defense + health * weights.health;
}

export function realmAttributes(realm, layer) {
  const mult = realmLayerMultiplier(layer);
  const stats = {attack:attributes.attack_base[realm] * mult, defense:attributes.defense_base[realm] * mult,
    health:attributes.hp_base[realm] * mult};
  return {...stats,power:combatPower(stats)};
}
