// W-04 历练规则：全部数值读 w04/adventure.json（出处见该文件 _meta.lines）。
import config from './w04/adventure.json' with {type:'json'};

const SECOND = 1000;
export const adventureConfig = config;
export const tierCount = config.killStones.length;
export const runMs = config.runMinutes * 60 * SECOND;
export const zones = new Map(config.zones.map(zone => [zone.id, zone]));
export const bandOfRealm = realm => Math.floor(realm / 3);

function checkTier(tier) {
  if (!Number.isInteger(tier) || tier < 1 || tier > tierCount) throw new RangeError('历练段位无效');
}

export const layerCount = config.layers.caps.length;
const checkLayer = layer => { if (!Number.isInteger(layer) || layer < 1 || layer > layerCount) throw new RangeError('历练地图无效'); };
// 第 t 层怪物 = 基准[b] × (基准[b+1] ÷ 基准[b])^((t−1)/6)；七段没有下一段，按六→七段的比例外推
const nextBase = (list, band) => list[band + 1] ?? list[band] * list[band] / list[band - 1];
const interp = (list, band, layer) => list[band] * (nextBase(list, band) / list[band]) ** ((layer - 1) / layerCount);
// 层折扣 d = 20 ÷ 本层击杀上限（FINAL5 规则 B）
export const layerD = layer => config.layers.capBase / config.layers.caps[(layer ?? 1) - 1];

export function adventureTerms(tier, layer = 1) {
  checkTier(tier); checkLayer(layer);
  const band = tier - 1, cap = config.layers.caps[layer - 1], d = layerD(layer);
  return {attack:interp(config.monsters.attack, band, layer), defense:interp(config.monsters.defense, band, layer),
    health:interp(config.monsters.health, band, layer), fee:config.fees[band], cap, d,
    travelSeconds:config.layers.travelBaseSeconds * config.layers.capBase / cap,
    stonesPerKill:config.killStones[band] * d, junkPerKill:(config.junkK?.[band] ?? 0) * config.killStones[band]};
}

export function runFee(tier, zoneId) {
  const zone = zones.get(zoneId);
  if (!zone) throw new RangeError('历练分区无效');
  return Math.round(adventureTerms(tier).fee * zone.feeMult);
}

// 《02 规格》逐击战斗：每秒一击，每击 = max(攻 × dmg_mult − 怪防, 0.1 × 攻 × dmg_mult)；每只 = 赶路 + 战斗；
// 单只战斗 > 300 秒判"打不动"（整场 0 杀）；承伤 g = 0.5 × 怪攻/(怪攻+玩家防) × (1 − 闪避)，每杀回血 15%。
// dmgMult：主修技能期望倍率 1 + rate × (mult − 1)（只取最高一门）
// codexMult：图鉴对妖伤害 × 暴击加成；takenMult：图鉴承伤系数（w11 万妖录 / 百兵录）
export function combatOutcome(tier, {attack, defense, evasion = 0, dmgMult = 1, codexMult = 1, takenMult = 1}, layer = 1, {cutoff = true} = {}) {
  const terms = adventureTerms(tier, layer);
  if (!Number.isFinite(attack) || attack <= 0 || !Number.isFinite(defense) || defense < 0) throw new RangeError('玩家属性无效');
  const dodge = Math.min(1, Math.max(0, evasion));
  const hit = attack * (Number.isFinite(dmgMult) && dmgMult > 0 ? dmgMult : 1) * (codexMult > 0 ? codexMult : 1);
  const strike = Math.max(hit - terms.defense, .1 * hit);
  const combatSeconds = terms.health / strike;
  const killSeconds = terms.travelSeconds + combatSeconds;
  const base = {combatSeconds, killSeconds, strike, travelSeconds:terms.travelSeconds, cap:terms.cap};
  if (cutoff && combatSeconds > config.defeatCombatSeconds) {   // FINAL9 新历练不用 300 秒规则（cutoff:false）
    return {...base, kills:0, outcome:'defeat', durationMs:(terms.travelSeconds + config.defeatCombatSeconds) * SECOND};
  }
  const timeKills = Math.min(terms.cap, Math.floor(runMs / SECOND / killSeconds));
  const loss = Math.max(config.damageShare * terms.attack / (terms.attack + defense) * (1 - dodge) * (takenMult > 0 ? takenMult : 1) - config.regenPerKill, 0);
  const surviveKills = loss > 1e-9 ? Math.floor(1 / loss) + 1 : Infinity;
  if (surviveKills < timeKills) {
    return {...base, kills:surviveKills, outcome:'defeat', durationMs:Math.round(surviveKills * killSeconds * SECOND)};
  }
  return {...base, kills:timeKills, outcome:timeKills === terms.cap ? 'limit' : 'complete', durationMs:runMs};
}

// 服务器日（按 dayOffsetHours 换算，默认东八区 0 点）。
export const serverDay = now => Math.floor((now + config.dayOffsetHours * 3600 * SECOND) / 86400000);
export const dayStartMs = day => day * 86400000 - config.dayOffsetHours * 3600 * SECOND;

// ===== FINAL9 历练改版（07 今日补丁第一节）=====
// 玩家看到的是"每个大境界一张图 × 普通 / 困难 / 地狱"；服务器把它对应到旧模型的（段，层）结算。
// 映射暂按 07：普通 = 本境，困难高 1 层，地狱高 3 层；本境 = 本段第 2×(境内序号)+1 层（炼气 = 一段第 1 层）。
// 等 Muse 导出 w04 FINAL9（modes_final9.mapping_L3）后改成读表。
export const MODES = {normal:{name:'普通', up:0, grade:[.70, .30, 0, 0, 0]}, hard:{name:'困难', up:1, grade:[.05, .15, .60, .18, .02]}, hell:{name:'地狱', up:3, grade:[0, .05, .25, .45, .25]}};
export function modeTarget(realm, mode) {
  const m = MODES[mode]; if (!m || !Number.isInteger(realm) || realm < 0) throw new RangeError('历练模式无效');
  let tier = Math.floor(realm / 3) + 1, layer = 2 * (realm % 3) + 1 + m.up;
  while (layer > layerCount) { layer -= layerCount; tier++; }
  if (tier > tierCount) { tier = tierCount; layer = layerCount; }
  return {tier, layer};
}
// 画面上一场演 N = 120 + 25 × 大境序号 只
export const shownCount = realm => 120 + 25 * realm;
// 死亡判定：依次打 K 只单位怪，第 i 只攻（防血同涨）× 2^(i/K)，每只承伤同 combatOutcome、每杀回 15%；血打空即死。返回 q（全程不死 = 1）
export function deathQ(tier, layer, stats, K) { return deathRun(tier, layer, stats, K).q; }
// revive = 带了替死符：第一次倒下时满血原地继续（每场最多 1 张）；返回 {q, revived}
export function deathRun(tier, layer, {defense, evasion = 0, takenMult = 1}, K, revive = false) {
  if (!(K > 0)) return {q:0, revived:false};
  const t = adventureTerms(tier, layer), dodge = Math.min(1, Math.max(0, evasion));
  let hp = 1, revived = false;
  for (let i = 1; i <= K; i++) {
    const a = t.attack * 2 ** ((i - 1) / K);   // w04 death_judgment：第 i 只（0 起）× G^(i/K)
    hp -= config.damageShare * a / (a + defense) * (1 - dodge) * (takenMult > 0 ? takenMult : 1);
    if (hp <= 0) { if (revive && !revived) { revived = true; hp = 1; continue; } return {q:i / K, revived}; }
    hp = Math.min(1, hp + config.regenPerKill);
  }
  return {q:1, revived};
}
