// W-04 历练：五区（方案 B）、1 小时一场、战斗结算、掉落、战败；A8 排队（V3.8 修改稿 v0.3 §3）。
import {manualBonus} from './manual-service.mjs';
import {rollLoot,grantLoot} from './adventure-drops.mjs';
import {creditIncome} from './income.mjs';
import {adventureConfig as config, zones, tierCount, layerCount, bandOfRealm, runFee, adventureTerms, combatOutcome, serverDay} from './adventure-rules.mjs';
import {equipmentBonuses} from './inventory.mjs';
import {realmAttributes} from './w01-rules.mjs';
import {qcountKills, qbump} from './quest-stat.mjs';
import {settleSkillQi, SKILL_QI} from './skill-qi.mjs';
import {codexBonus} from './codex6.mjs';

const reject = message => { throw Object.assign(new Error(message), {status:400}); };
const LOG_MAX = 20;

// 地图 = 7 段 × 6 张（FINAL5 第五节"42 张图 = 7 段 × 6 层"）；id 形如 "2:5"（段:第几张）。
// 每个大境界 2 张图：第 1–2 张本段第 1 个大境界开放，3–4 张第 2 个，5–6 张第 3 个。主掉（分区）按 mapZones 轮换，
// 分区还没开放的段（遗迹二段起、洞府三段起、秘境四段起）退回山脉 / 洞府表。
export function mapZone(tier, layer) {
  let id = config.mapZones[layer - 1];
  if (zones.get(id)?.minBand > tier - 1) id = id === 'secret' ? 'cave' : 'mountain';
  if (zones.get(id)?.minBand > tier - 1) id = 'mountain';
  return zones.get(id);
}
export function mapOf(tier, layer) {
  const zone = mapZone(tier, layer), name = config.mapNames?.[tier - 1]?.[layer - 1] ?? `${tier}段第${layer}图`;
  return {id:tier + ':' + layer, tier, layer, zoneId:zone.id, zoneName:zone.name, name, minRealm:(tier - 1) * 3 + Math.floor((layer - 1) / 2)};
}
export function loadAdventure() {
  const maps = new Map();
  for (let tier = 1; tier <= tierCount; tier++) for (let layer = 1; layer <= layerCount; layer++) { const m = mapOf(tier, layer); maps.set(m.id, m); }
  // 掉落倍率也给界面，用来写"常出 / 也出"的模糊介绍（不显示具体概率）
  return {maps, zones:[...zones.values()].map(({id,name,minBand,feeMult,dailyLimit,seedMult,page,recipe,equipment,enhanceStone,material,fragmentMult}) =>
    ({id,name,minBand,feeMult,dailyLimit,drops:{seeds:seedMult,pages:page,recipes:recipe,equipment,enhanceStones:enhanceStone,materials:material,fragments:fragmentMult}}))};
}

function parseRequest(request) {
  if (typeof request?.mapId === 'string') {
    const [a, b] = request.mapId.split(':');
    if (/^\d+$/.test(a)) return {tier:Number(a), layer:Number(b)};
    return {tier:Number(b), zoneId:a};   // 旧版 "ruins:2"
  }
  return {zoneId:request?.zoneId, tier:request?.tier, layer:request?.layer};
}
// 每张已开放地图的预计：每只几下、每场几只（选图界面用；"打得动" = 预计击杀 ≥ 上限一半）
export function mapForecast(state, catalog) {
  const stats = playerStats(state, catalog), band = bandOfRealm(state.realm), out = [];
  for (let tier = 1; tier <= Math.min(tierCount, band + 1); tier++) for (let layer = 1; layer <= layerCount; layer++) {
    const m = mapOf(tier, layer); if (state.realm < m.minRealm) continue;
    const f = combatOutcome(tier, stats, layer), t = adventureTerms(tier, layer), low = tier < band + 1;
    out.push({id:m.id, tier, layer, kills:f.kills, cap:f.cap, hits:Math.ceil(f.combatSeconds), killSeconds:Math.round(f.killSeconds), low,
      stonesPerKill:t.stonesPerKill * (low ? config.lowBandMult : 1), junkPerKill:t.junkPerKill * (low ? config.lowBandMult : 1)});
  }
  return out;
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
  // 图鉴六录（w11）：百兵录攻/防/气血进基础倍率（atk = 基础 × (1 + 功法 + 图鉴) + 装备）；闪避 / 暴击加百分点；万妖录对妖伤害、承伤
  const cb = codexBonus(state, catalog);
  return {attack:base.attack * (1 + gf + cb.atk) + gear.attack, defense:base.defense * (1 + gf + cb.def) + gear.defense, evasion:(gear.evasion ?? 0) + cb.dodgePp / 100,
    health:(base.health ?? 0) * (1 + 1.5 * gf + cb.hp) + (gear.health ?? 0), dmgMult:activeSkill(state, catalog)?.dmgMult ?? 1,
    codexMult:cb.dmgVs * (1 + .5 * cb.critPp / 100), takenMult:cb.dmgTaken};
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
  const req = parseRequest(request);
  const band = bandOfRealm(state.realm);
  const tier = req.tier ?? band + 1;
  if (!Number.isInteger(tier) || tier < 1 || tier > tierCount) reject('历练段位无效');
  let layer = req.layer ?? 1;
  if (req.layer == null && req.zoneId != null) {   // 旧接口（分区 + 段位）：取本段第一张主掉是这个分区的图
    const z = zones.get(req.zoneId); if (!z) reject('历练分区不存在');
    if (z.minBand > band || z.minBand > tier - 1) reject(z.name + '尚未开放');
    layer = Array.from({length:layerCount}, (_, i) => i + 1).find(l => mapZone(tier, l).id === z.id);
    if (!layer) reject(z.name + '尚未开放');
  }
  if (!Number.isInteger(layer) || layer < 1 || layer > layerCount) reject('历练地图无效');
  const map = mapOf(tier, layer), zone = zones.get(map.zoneId), zoneId = zone.id;
  if (tier > band + 1 || state.realm < map.minRealm) reject('境界不足，' + map.name + '尚未开放');
  const day = today(state, now);
  if (zone.dailyLimit !== null && day.secret >= zone.dailyLimit) reject(zone.name + '今日已进入 ' + zone.dailyLimit + ' 次');
  const serial = state.adventureStarts ?? 0;
  const fee = serial < config.freeRuns ? 0 : runFee(tier, zoneId);
  if (!Number.isSafeInteger(state.spiritStones) || state.spiritStones < fee) reject('灵石不足');
  const stats = playerStats(state, catalog), terms = adventureTerms(tier, layer);
  // 技能耗灵气（FINAL8）：先按满放技能算出本场战斗秒数 → 应放次数，开场一次性扣灵气，再按触发比例折算技能倍率
  const sk = activeSkill(state, catalog), full = combatOutcome(tier, stats, layer);
  const casts = sk && serial > 0 ? Math.floor(full.kills * full.combatSeconds / SKILL_QI.interval) : 0;
  const skillQi = settleSkillQi(state, catalog, casts);
  if (sk) stats.dmgMult = 1 + skillQi.ratio * sk.v;
  const fight = skillQi.ratio < 1 ? combatOutcome(tier, stats, layer) : full;
  let {kills, durationMs, outcome} = fight;
  let killMs = fight.killSeconds * 1000, fightMs = Math.round(fight.combatSeconds * 1000);
  let travelMs = fight.travelSeconds * 1000;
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
  const mAtk = terms.attack, dodge = Math.min(1, Math.max(0, stats.evasion ?? 0));
  const hero = {hp:Math.round(stats.health), gross:config.damageShare * mAtk / (mAtk + stats.defense) * (1 - dodge) * stats.takenMult, regen:config.regenPerKill, evasion:dodge};
  const plan = {serial, zoneId, zoneName:map.name, zoneKind:zone.name, mapId:map.id, tier, layer, d:terms.d, low, fee, kills, durationMs, killMs, travelMs, fightMs, outcome, hero,
    monsterHp:terms.health, strike:fight.strike, skillQi:sk ? {...skillQi, skill:sk.name} : null,
    stonesPerKill:terms.stonesPerKill * (low ? config.lowBandMult : 1), junkPerKill:terms.junkPerKill * (low ? config.lowBandMult : 1)};
  plan.events = rollLoot(state, catalog, {...plan, zone}, random);
  state.spiritStones -= fee;
  state.adventureStarts = serial + 1;
  day.runs++;
  if (zone.dailyLimit !== null) day.secret++;
  return plan;
}

// 开场提示：技能灵气扣了多少、放满没有、吃了几颗回气丹
const skillQiNote = q => !q || q.free ? '' : (q.eaten ? `，服回气丹 ${q.eaten} 颗` : '') + (q.ratio >= 1 ? `，技能耗灵气 ${q.used}` : q.used ? `，灵气不够，技能只放 ${Math.round(q.ratio * 100)}%` : '，灵气不够，本场不放技能');
const begin = (plan, at) => ({...plan, startedAt:at, endsAt:at + plan.durationMs});

export function startAdventure(state, catalog, request, now, random) {
  if (state.adventure) reject('请先结算正在进行的历练');
  state.adventure = begin(planRun(state, catalog, request, now, random), now);
  return '已进入' + state.adventure.tier + '段·' + state.adventure.zoneName + skillQiNote(state.adventure.skillQi);
}

// A8：最多排 2 场；只有当天已开场次（在线 + 排队）不足 4 场时才能排，排队只补足到 4 场；在线场次不设上限。
export function queueAdventure(state, catalog, request, now, random) {
  if (!state.adventure) reject('当前没有进行中的历练，请直接开始');
  const queue = state.adventureQueue ??= [];
  if (queue.length >= config.queue.max) reject('最多排队 ' + config.queue.max + ' 场');
  if (today(state, now).runs >= (config.queue.dailyRunCap ?? config.queue.dailyTopUp)) reject('今日历练已达 ' + (config.queue.dailyRunCap ?? config.queue.dailyTopUp) + ' 场，不能再排队');
  queue.push(planRun(state, catalog, request, now, random));
  return '已排队，第 ' + queue.length + ' 场' + skillQiNote(queue.at(-1).skillQi);
}

const killsAt = (run, at) => at >= run.endsAt ? run.kills : Math.min(run.kills, Math.floor(Math.max(0, Math.min(at, run.endsAt) - run.startedAt) / run.killMs));
const mergeDrops = (a, b) => { const o = {...a}; for (const [k, v] of Object.entries(b)) o[k] = Array.isArray(v) ? [...(a[k] ?? []), ...v] : typeof v === 'number' ? (a[k] ?? 0) + v : v ?? a[k]; return o; };
// 边打边发（Louis 2026-12-01：掉落直接进储物戒、显示在战斗记录里）：每杀倒下即发这一杀的掉落和灵石；结算时只补剩下的和极品保底
export function trickleAdventure(state, catalog, at, pageId) {
  const run = state.adventure; if (!run) return;
  const kills = killsAt(run, at), from = run.grantedK ?? 0;
  if (kills <= from) return;
  const drops = grantLoot(state, catalog, run, kills, pageId, {from, pity:false});
  qcountKills(state, run, from, kills);   // 悬赏阁：斩妖计数
  const per = run.stonesPerKill + (run.junkPerKill ?? 0);   // 杂物直接卖给系统入灵石（FINAL5）
  const paid = Math.round(kills * per) - Math.round(from * per);
  if (paid > 0) creditIncome(state, paid, Math.min(at, run.endsAt));
  run.grantedK = kills;
  run.dropsSoFar = mergeDrops(run.dropsSoFar ?? {}, drops);
}

function close(state, catalog, at, exit, pageId) {
  const run = state.adventure;
  const kills = killsAt(run, at);
  const per = run.stonesPerKill + (run.junkPerKill ?? 0);
  const earned = Math.round(kills * per);   // 每杀灵石可能是小数（按层打折后），按整场取整；含杂物
  if (!Number.isSafeInteger(earned) || !Number.isSafeInteger(state.spiritStones + earned)) throw new Error('历练余额异常');
  const from = run.grantedK ?? 0;
  const drops = mergeDrops(run.dropsSoFar ?? {}, grantLoot(state, catalog, run, kills, pageId, {from}));
  qcountKills(state, run, from, kills);
  const rest = earned - Math.round(from * per);
  if (rest > 0) creditIncome(state, rest, at);
  const result = {mapId:run.mapId ?? run.zoneId + ':' + run.tier, zoneId:run.zoneId, zoneName:run.zoneName, tier:run.tier, layer:run.layer ?? 1, startedAt:run.startedAt,
    endedAt:Math.min(at, run.endsAt), kills, earned, junk:Math.round(kills * (run.junkPerKill ?? 0)), fee:run.fee, drops, outcome:exit && at < run.endsAt ? 'exit' : run.outcome};
  if (result.outcome === 'limit' && kills >= run.kills && !run.low) qbump(state, `clear:${result.mapId}`);   // 打满本场上限＝清场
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
    mapId:run.mapId ?? run.zoneId + ':' + run.tier, zoneId:run.zoneId, zoneName:run.zoneName, zoneKind:run.zoneKind ?? null, tier:run.tier, layer:run.layer ?? 1, low:!!run.low,
    startedAt:run.startedAt, endsAt:run.endsAt, fee:run.fee,
    // 动画时间轴（adventure-scene.js）：每杀用时、其中赶路用时、本场计划击杀、每杀灵石
    monsterHp:run.monsterHp ?? adventureTerms(run.tier).health, hero:run.hero ?? null,
    killMs:run.killMs, fightMs:run.fightMs ?? null, travelMs:run.travelMs ?? run.killMs * .3, plannedKills:run.kills, stonesPerKill:run.stonesPerKill, junkPerKill:run.junkPerKill ?? 0,
    kills:now >= run.endsAt ? run.kills : Math.min(run.kills, Math.floor(elapsed / run.killMs)),
    outcome:now >= run.endsAt ? run.outcome : null};
}

export function adventureQueueView(state, now) {
  const day = state.adventureDay?.day === serverDay(now) ? state.adventureDay : {runs:0, secret:0};
  return {queue:(state.adventureQueue ?? []).map(({zoneId,zoneName,tier,layer,fee}) => ({zoneId,zoneName,tier,layer,fee})),
    queueMax:config.queue.max, todayRuns:day.runs, queueOpen:Math.max(0, (config.queue.dailyRunCap ?? config.queue.dailyTopUp) - day.runs)};
}
