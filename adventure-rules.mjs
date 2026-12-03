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
export function combatOutcome(tier, {attack, defense, evasion = 0, dmgMult = 1, codexMult = 1, takenMult = 1}, layer = 1) {
  const terms = adventureTerms(tier, layer);
  if (!Number.isFinite(attack) || attack <= 0 || !Number.isFinite(defense) || defense < 0) throw new RangeError('玩家属性无效');
  const dodge = Math.min(1, Math.max(0, evasion));
  const hit = attack * (Number.isFinite(dmgMult) && dmgMult > 0 ? dmgMult : 1) * (codexMult > 0 ? codexMult : 1);
  const strike = Math.max(hit - terms.defense, .1 * hit);
  const combatSeconds = terms.health / strike;
  const killSeconds = terms.travelSeconds + combatSeconds;
  const base = {combatSeconds, killSeconds, strike, travelSeconds:terms.travelSeconds, cap:terms.cap};
  if (combatSeconds > config.defeatCombatSeconds) {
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
