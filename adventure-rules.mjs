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

export function adventureTerms(tier) {
  checkTier(tier);
  const band = tier - 1;
  return {attack:config.monsters.attack[band], defense:config.monsters.defense[band],
    health:config.monsters.health[band], fee:config.fees[band], stonesPerKill:config.killStones[band]};
}

export function runFee(tier, zoneId) {
  const zone = zones.get(zoneId);
  if (!zone) throw new RangeError('历练分区无效');
  return Math.round(adventureTerms(tier).fee * zone.feeMult);
}

// 与模拟 _kills_for_band 同式：每击伤害 = 攻击 − 妖兽防御（下限 10%）；每杀 = 赶路 120 秒 + 战斗时间；
// 单杀战斗 > 300 秒判负（整场 0 杀）；承伤 g = 0.5 × 妖攻/(妖攻+玩家防御) × (1 − 闪避)，每杀回血 15%。
// dmgMult：主修功法技能的期望倍率 1 + rate × (mult − 1)（FINAL5 第九节，只取最高的一个），乘在攻击上
export function combatOutcome(tier, {attack, defense, evasion = 0, dmgMult = 1}) {
  const terms = adventureTerms(tier);
  if (!Number.isFinite(attack) || attack <= 0 || !Number.isFinite(defense) || defense < 0) throw new RangeError('玩家属性无效');
  const dodge = Math.min(1, Math.max(0, evasion));
  const hit = attack * (Number.isFinite(dmgMult) && dmgMult > 0 ? dmgMult : 1);
  const strike = Math.max(hit - terms.defense, .1 * hit);
  const combatSeconds = terms.health / strike;
  const killSeconds = config.travelSeconds + combatSeconds;
  if (combatSeconds > config.defeatCombatSeconds) {
    return {combatSeconds, killSeconds, kills:0, outcome:'defeat',
      durationMs:(config.travelSeconds + config.defeatCombatSeconds) * SECOND};
  }
  const timeKills = Math.min(config.killCap, Math.floor(runMs / SECOND / killSeconds));
  const loss = Math.max(config.damageShare * terms.attack / (terms.attack + defense) * (1 - dodge) - config.regenPerKill, 0);
  const surviveKills = loss > 1e-9 ? Math.floor(1 / loss) + 1 : Infinity;
  if (surviveKills < timeKills) {
    return {combatSeconds, killSeconds, kills:surviveKills, outcome:'defeat', durationMs:Math.round(surviveKills * killSeconds * SECOND)};
  }
  return {combatSeconds, killSeconds, kills:timeKills, outcome:timeKills === config.killCap ? 'limit' : 'complete', durationMs:runMs};
}

// 服务器日（按 dayOffsetHours 换算，默认东八区 0 点）。
export const serverDay = now => Math.floor((now + config.dayOffsetHours * 3600 * SECOND) / 86400000);
export const dayStartMs = day => day * 86400000 - config.dayOffsetHours * 3600 * SECOND;
