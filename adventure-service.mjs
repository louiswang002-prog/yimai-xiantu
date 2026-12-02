// W-04 历练：五区（方案 B）、1 小时一场、战斗结算、掉落、战败；A8 排队（V3.8 修改稿 v0.3 §3）。
import {manualBonus} from './manual-service.mjs';
import {rollLoot,grantLoot} from './adventure-drops.mjs';
import {creditIncome} from './income.mjs';
import {adventureConfig as config, zones, tierCount, bandOfRealm, runFee, adventureTerms, combatOutcome, serverDay} from './adventure-rules.mjs';
import {equipmentBonuses} from './inventory.mjs';
import {realmAttributes} from './w01-rules.mjs';

const reject = message => { throw Object.assign(new Error(message), {status:400}); };
const LOG_MAX = 20;

// 地图列表 = 分区 × 段位，供界面选择；id 形如 "ruins:2"。
export function loadAdventure() {
  const maps = new Map();
  for (const zone of zones.values()) {
    for (let tier = zone.minBand + 1; tier <= tierCount; tier++) {
      maps.set(zone.id + ':' + tier, {zoneId:zone.id, tier, minRealm:(tier - 1) * 3, name:zone.name + '·' + tier + '段'});
    }
  }
  // 掉落倍率也给界面，用来写"常出 / 也出"的模糊介绍（不显示具体概率）
  return {maps, zones:[...zones.values()].map(({id,name,minBand,feeMult,dailyLimit,seedMult,page,recipe,equipment,enhanceStone,material,fragmentMult}) =>
    ({id,name,minBand,feeMult,dailyLimit,drops:{seeds:seedMult,pages:page,recipes:recipe,equipment,enhanceStones:enhanceStone,materials:material,fragments:fragmentMult}}))};
}

function parseRequest(request) {
  if (typeof request?.mapId === 'string') {
    const [zoneId,tier] = request.mapId.split(':');
    return {zoneId, tier:Number(tier)};
  }
  return {zoneId:request?.zoneId, tier:request?.tier};
}

function today(state, now) {
  const day = serverDay(now);
  if (state.adventureDay?.day !== day) state.adventureDay = {day, runs:0, secret:0};
  return state.adventureDay;
}

// 功法加成 gf（FINAL5 第九节）：攻、防 ×(1 + gf)，血 ×(1 + 1.5 × gf)；技能期望倍率另算（activeSkill）
export function playerStats(state, catalog) {
  const base = realmAttributes(state.realm, state.layer);
  const gf = manualBonus(state);
  const gear = equipmentBonuses(state, catalog);
  return {attack:base.attack * (1 + gf) + gear.attack, defense:base.defense * (1 + gf) + gear.defense, evasion:gear.evasion,
    health:(base.health ?? 0) * (1 + 1.5 * gf) + (gear.health ?? 0), dmgMult:activeSkill(state, catalog)?.dmgMult ?? 1};
}
// 生效的主修技能：已学功法里带技能的（34 部主修），只取 rate × (mult − 1) 最大的那一个（FINAL5 第九节）
export function activeSkill(state, catalog) {
  let best = null;
  for (const id of Object.keys(state.ownedManuals ?? {})) {
    const m = catalog.manuals?.get(id), sk = m?.skill;
    if (!sk || !(sk.rate > 0) || !(sk.mult > 1)) continue;
    const v = sk.rate * (sk.mult - 1);
    if (!best || v > best.v) best = {v, id, gongfa:m.name, name:sk.skill_name, mult:sk.mult, rate:sk.rate, el:sk.element_name ?? null, dmgMult:1 + v};
  }
  return best;
}

// 开场或排队都在这一步定局：校验、预扣入场费、按当时属性算本场击杀与时长、预掷掉落。
function planRun(state, catalog, request, now, random) {
  const {zoneId, tier: requested} = parseRequest(request);
  const zone = zones.get(zoneId);
  if (!zone) reject('历练分区不存在');
  const band = bandOfRealm(state.realm);
  const tier = requested ?? band + 1;
  if (!Number.isInteger(tier) || tier < 1 || tier > tierCount) reject('历练段位无效');
  if (zone.minBand > band) reject(zone.name + '尚未开放');
  if (tier > band + 1 || tier - 1 < zone.minBand) reject('境界不足');
  const day = today(state, now);
  if (zone.dailyLimit !== null && day.secret >= zone.dailyLimit) reject(zone.name + '今日已进入 ' + zone.dailyLimit + ' 次');
  const serial = state.adventureStarts ?? 0;
  const fee = serial < config.freeRuns ? 0 : runFee(tier, zoneId);
  if (!Number.isSafeInteger(state.spiritStones) || state.spiritStones < fee) reject('灵石不足');
  const stats = playerStats(state, catalog), fight = combatOutcome(tier, stats);
  let {kills, durationMs, outcome} = fight;
  let killMs = fight.killSeconds * 1000, fightMs = Math.round(fight.combatSeconds * 1000);
  let travelMs = config.travelSeconds * 1000;
  if (serial === 0 && kills > 0) {
    // V3.8 A7 首场教学：3 分钟，掉落按 10 杀结算。
    kills = config.tutorial.kills;
    durationMs = config.tutorial.minutes * 60000;
    killMs = durationMs / kills;
    travelMs = Math.round(killMs * .3); fightMs = killMs - travelMs;
    outcome = 'complete';
  }
  const low = tier < band + 1;
  // 画面用：修士气血与每杀承伤（同 combatOutcome 的承伤式），让妖兽也"打回来"
  const mAtk = adventureTerms(tier).attack, dodge = Math.min(1, Math.max(0, stats.evasion ?? 0));
  const hero = {hp:Math.round(stats.health), gross:config.damageShare * mAtk / (mAtk + stats.defense) * (1 - dodge), regen:config.regenPerKill, evasion:dodge};
  const plan = {serial, zoneId, zoneName:zone.name, tier, low, fee, kills, durationMs, killMs, travelMs, fightMs, outcome, hero,
    stonesPerKill:adventureTerms(tier).stonesPerKill * (low ? config.lowBandMult : 1)};
  plan.events = rollLoot(state, catalog, {...plan, zone}, random);
  state.spiritStones -= fee;
  state.adventureStarts = serial + 1;
  day.runs++;
  if (zone.dailyLimit !== null) day.secret++;
  return plan;
}

const begin = (plan, at) => ({...plan, startedAt:at, endsAt:at + plan.durationMs});

export function startAdventure(state, catalog, request, now, random) {
  if (state.adventure) reject('请先结算正在进行的历练');
  state.adventure = begin(planRun(state, catalog, request, now, random), now);
  return '已进入' + state.adventure.zoneName + '·' + state.adventure.tier + '段';
}

// A8：最多排 2 场；只有当天已开场次（在线 + 排队）不足 4 场时才能排，排队只补足到 4 场；在线场次不设上限。
export function queueAdventure(state, catalog, request, now, random) {
  if (!state.adventure) reject('当前没有进行中的历练，请直接开始');
  const queue = state.adventureQueue ??= [];
  if (queue.length >= config.queue.max) reject('最多排队 ' + config.queue.max + ' 场');
  if (today(state, now).runs >= (config.queue.dailyRunCap ?? config.queue.dailyTopUp)) reject('今日历练已达 ' + (config.queue.dailyRunCap ?? config.queue.dailyTopUp) + ' 场，不能再排队');
  queue.push(planRun(state, catalog, request, now, random));
  return '已排队，第 ' + queue.length + ' 场';
}

const killsAt = (run, at) => at >= run.endsAt ? run.kills : Math.min(run.kills, Math.floor(Math.max(0, Math.min(at, run.endsAt) - run.startedAt) / run.killMs));
const mergeDrops = (a, b) => { const o = {...a}; for (const [k, v] of Object.entries(b)) o[k] = Array.isArray(v) ? [...(a[k] ?? []), ...v] : typeof v === 'number' ? (a[k] ?? 0) + v : v ?? a[k]; return o; };
// 边打边发（Louis 2026-12-01：掉落直接进储物戒、显示在战斗记录里）：每杀倒下即发这一杀的掉落和灵石；结算时只补剩下的和极品保底
export function trickleAdventure(state, catalog, at, pageId) {
  const run = state.adventure; if (!run) return;
  const kills = killsAt(run, at), from = run.grantedK ?? 0;
  if (kills <= from) return;
  const drops = grantLoot(state, catalog, run, kills, pageId, {from, pity:false});
  const paid = Math.round(kills * run.stonesPerKill) - Math.round(from * run.stonesPerKill);
  if (paid > 0) creditIncome(state, paid, Math.min(at, run.endsAt));
  run.grantedK = kills;
  run.dropsSoFar = mergeDrops(run.dropsSoFar ?? {}, drops);
}

function close(state, catalog, at, exit, pageId) {
  const run = state.adventure;
  const kills = killsAt(run, at);
  const earned = Math.round(kills * run.stonesPerKill);   // 每杀灵石可能是小数（节奏放大后），按整场取整
  if (!Number.isSafeInteger(earned) || !Number.isSafeInteger(state.spiritStones + earned)) throw new Error('历练余额异常');
  const from = run.grantedK ?? 0;
  const drops = mergeDrops(run.dropsSoFar ?? {}, grantLoot(state, catalog, run, kills, pageId, {from}));
  const rest = earned - Math.round(from * run.stonesPerKill);
  if (rest > 0) creditIncome(state, rest, at);
  const result = {mapId:run.zoneId + ':' + run.tier, zoneId:run.zoneId, tier:run.tier, startedAt:run.startedAt,
    endedAt:Math.min(at, run.endsAt), kills, earned, fee:run.fee, drops, outcome:exit && at < run.endsAt ? 'exit' : run.outcome};
  state.lastAdventure = result;
  state.adventureLog = [...(state.adventureLog ?? []), result].slice(-LOG_MAX);
  state.adventure = null;
  const next = state.adventureQueue?.shift();
  if (next) state.adventure = begin(next, Math.min(at, run.endsAt));
  return result;
}

// 排队场离线按顺序完成：前一场到点即结算、下一场紧接着开始。最后一场留给玩家领取。
export function settleAdventures(state, now, catalog, pageId) {
  while (state.adventure && state.adventure.endsAt <= now && state.adventureQueue?.length) {
    close(state, catalog, state.adventure.endsAt, false, pageId);
  }
  trickleAdventure(state, catalog, now, pageId);
}

export function finishAdventure(state, now, exit, catalog, pageId) {
  settleAdventures(state, now, catalog, pageId);
  const run = state.adventure;
  if (!run || (!exit && now < run.endsAt)) reject('历练未完成或已结算');
  const result = close(state, catalog, now, exit, pageId);
  return '历练结算，击杀 ' + result.kills + '，获得灵石 ' + result.earned + (result.outcome === 'defeat' ? '（战败，已获奖励保留）' : '');
}

export function adventureView(state, now) {
  const run = state.adventure;
  if (!run) return null;
  const elapsed = Math.max(0, Math.min(now, run.endsAt) - run.startedAt);
  const kills = now >= run.endsAt ? run.kills : Math.min(run.kills, Math.floor(elapsed / run.killMs));
  return {done:(run.events ?? []).filter(e => e.k < kills),   // 已打完的击杀里掉了什么（还没打到的不给，免得剧透）
    mapId:run.zoneId + ':' + run.tier, zoneId:run.zoneId, zoneName:run.zoneName, tier:run.tier,
    startedAt:run.startedAt, endsAt:run.endsAt, fee:run.fee,
    // 动画时间轴（adventure-scene.js）：每杀用时、其中赶路用时、本场计划击杀、每杀灵石
    monsterHp:adventureTerms(run.tier).health * (config._pace?.factor ?? 1), hero:run.hero ?? null,   // 显示用血量：按 Muse 基线血量显示（节奏 ×P 只缩短每只的战斗时长，不缩小伤害数字）
    killMs:run.killMs, fightMs:run.fightMs ?? null, travelMs:run.travelMs ?? Math.min(config.travelSeconds * 1000, run.killMs * .3), plannedKills:run.kills, stonesPerKill:run.stonesPerKill,
    kills:now >= run.endsAt ? run.kills : Math.min(run.kills, Math.floor(elapsed / run.killMs)),
    outcome:now >= run.endsAt ? run.outcome : null};
}

export function adventureQueueView(state, now) {
  const day = state.adventureDay?.day === serverDay(now) ? state.adventureDay : {runs:0, secret:0};
  return {queue:(state.adventureQueue ?? []).map(({zoneId,zoneName,tier,fee}) => ({zoneId,zoneName,tier,fee})),
    queueMax:config.queue.max, todayRuns:day.runs, queueOpen:Math.max(0, (config.queue.dailyRunCap ?? config.queue.dailyTopUp) - day.runs)};
}
