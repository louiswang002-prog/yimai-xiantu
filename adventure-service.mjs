// W-04 历练：五区（方案 B）、1 小时一场、战斗结算、掉落、战败；A8 排队（V3.8 修改稿 v0.3 §3）。
import {manualBonus} from './manual-service.mjs';
import {rollLoot,grantLoot} from './adventure-drops.mjs';
import {creditIncome} from './income.mjs';
import {adventureConfig as config, zones, tierCount, layerCount, bandOfRealm, runFee, adventureTerms, combatOutcome, serverDay, MODES, modeTarget, shownCount, deathQ, deathRun} from './adventure-rules.mjs';
import {takeRunTalisman, applyTalisman, consumeDeath} from './talisman.mjs';
import {equipmentBonuses} from './inventory.mjs';
import {realmAttributes} from './w01-rules.mjs';
import {qcountKills, qbump} from './quest-stat.mjs';
import {settleSkillQi, SKILL_QI} from './skill-qi.mjs';
import {codexBonus} from './codex6.mjs';

const reject = message => { throw Object.assign(new Error(message), {status:400}); };
const LOG_MAX = 20;
const runMs = () => config.runMinutes * 60000;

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
    if (/^R\d+$/.test(a)) return {realm:Number(a.slice(1)), mode:b || 'normal'};   // FINAL9：大境界图 + 模式
    if (/^\d+$/.test(a)) return {tier:Number(a), layer:Number(b)};
    return {tier:Number(b), zoneId:a};   // 旧版 "ruins:2"
  }
  return {zoneId:request?.zoneId, tier:request?.tier, layer:request?.layer};
}
// FINAL9 选图：每个已到达的大境界一张图，每张三种模式。给出旧模型能打的单位数、死亡比例、本场结算单位、预计收入
export function realmMap(realm) {
  const tier = Math.floor(realm / 3) + 1, base = 2 * (realm % 3) + 1, m = mapOf(tier, base);
  return {id:'R' + realm, realm, tier, name:m.name, zoneId:m.zoneId};
}
export function mapForecast(state, catalog) {
  const stats = playerStats(state, catalog), band = bandOfRealm(state.realm), out = [];
  for (let r = 0; r <= state.realm; r++) {
    const rm = realmMap(r);
    for (const mode of Object.keys(MODES)) {
      const {tier, layer} = modeTarget(r, mode), f = combatOutcome(tier, stats, layer, {cutoff:false}), t = adventureTerms(tier, layer), low = tier < band + 1;
      const q = deathQ(tier, layer, stats, f.kills), kSet = Math.round(f.kills * q), zone = mapZone(tier, layer), mul = low ? config.lowBandMult : 1;
      out.push({id:rm.id + ':' + mode, realm:r, mode, name:rm.name, tier, layer, zoneId:zone.id, kOld:f.kills, gate:f.kills > 0 && ((tier === 1 && layer === 1) || f.kills >= f.cap / 2), q, kills:kSet, cap:f.cap, hits:Math.ceil(f.combatSeconds), low,
        shown:shownCount(r), stones:Math.round(kSet * (t.stonesPerKill + t.junkPerKill) * mul), stonesPerKill:t.stonesPerKill * mul, junkPerKill:t.junkPerKill * mul,
        fee:runFee(tier, zone.id)});
    }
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
  let mode = null, mapRealm = null;
  if (req.realm != null) {   // FINAL9：大境界图 + 模式 → 旧模型（段，层）
    if (!Number.isInteger(req.realm) || req.realm < 0 || req.realm > state.realm) reject('境界不足，这张图还没开放');
    if (!MODES[req.mode]) reject('历练模式无效');
    mode = req.mode; mapRealm = req.realm; Object.assign(req, modeTarget(req.realm, req.mode));
  }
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
  if (mode == null && (tier > band + 1 || state.realm < map.minRealm)) reject('境界不足，' + map.name + '尚未开放');
  const day = today(state, now);
  if (zone.dailyLimit !== null && day.secret >= zone.dailyLimit) reject(zone.name + '今日已进入 ' + zone.dailyLimit + ' 次');
  const serial = state.adventureStarts ?? 0;
  const fee = serial < config.freeRuns ? 0 : runFee(tier, zoneId);
  if (!Number.isSafeInteger(state.spiritStones) || state.spiritStones < fee) reject('灵石不足');
  let stats = playerStats(state, catalog); const terms = adventureTerms(tier, layer);
  const tal = mode != null ? takeRunTalisman(state) : {mods:null, used:null, revive:false};   // 符箓：每场最多 1 张历练符（开场扣）+ 替死符
  stats = applyTalisman(stats, tal.mods);
  // 技能耗灵气（FINAL8）：先按满放技能算出本场战斗秒数 → 应放次数，开场一次性扣灵气，再按触发比例折算技能倍率
  const cut = {cutoff:mode == null}, sk = activeSkill(state, catalog), full = combatOutcome(tier, stats, layer, cut);
  // w04 modes_final9.entry_gate：映射层的预期击杀 K_old 须 ≥ 本层上限一半才能进（一段第 1 层按 maps.unlock 兜底，始终可进）
  if (mode != null && !(tier === 1 && layer === 1) && full.kills < full.cap / 2) reject('这一档还打不动：预计击杀不到上限的一半，先提升修为或换装备');
  const casts = sk && serial > 0 ? Math.floor(full.kills * full.combatSeconds / SKILL_QI.interval) : 0;
  const skillQi = settleSkillQi(state, catalog, casts);
  if (sk) stats.dmgMult = 1 + skillQi.ratio * sk.v;
  const fight = skillQi.ratio < 1 ? combatOutcome(tier, stats, layer, cut) : full;
  let {kills, durationMs, outcome} = fight;
  let killMs = fight.killSeconds * 1000, fightMs = Math.round(fight.combatSeconds * 1000);
  let travelMs = fight.travelSeconds * 1000;
  // FINAL9：K_old = 旧模型单位数；死亡比例 q；结算 K_set = round(K_old × q)。单位均摊在一小时里；画面另演 N 只小怪
  let show = null, revived = false;
  if (mode != null) {
    const dr = deathRun(tier, layer, stats, kills, tal.revive); if (dr.revived) { consumeDeath(state); revived = true; }
    const kOld = kills, q = dr.q, kSet = Math.round(kOld * q), N = shownCount(mapRealm);
    if (kOld > 0) {
      killMs = runMs() / kOld; travelMs = 0; fightMs = killMs;
      const smallMs = runMs() / N, deathAt = q < 1 ? Math.max(1, Math.floor(q * N)) : null;
      kills = kSet; durationMs = q < 1 ? Math.round(Math.max(kSet * killMs, deathAt * smallMs)) : runMs();
      outcome = q < 1 ? 'defeat' : kOld >= fight.cap ? 'limit' : 'complete';
      show = {N, kOld, q, smallMs, deathAt, unitHp:terms.health, revivedAt:dr.revived ? 1 : null};
    } else {
      kills = 0; durationMs = 120000; outcome = 'defeat'; show = {N, kOld:0, q:0, smallMs:durationMs, deathAt:1, unitHp:terms.health};
    }
  }
  if (serial === 0 && kills > 0) {
    // V3.8 A7 首场教学：3 分钟，掉落按 10 杀结算。
    kills = config.tutorial.kills;
    durationMs = config.tutorial.minutes * 60000;
    killMs = durationMs / kills;
    travelMs = Math.round(killMs * .3); fightMs = killMs - travelMs;
    outcome = 'complete';
    if (show) show = {...show, N:kills * 3, kOld:kills, q:1, smallMs:durationMs / (kills * 3), deathAt:null};
  }
  const low = tier < band + 1;
  // 画面用：修士气血与每杀承伤（同 combatOutcome 的承伤式），让妖兽也"打回来"
  const mAtk = terms.attack, dodge = Math.min(1, Math.max(0, stats.evasion ?? 0));
  const hero = {hp:Math.round(stats.health), gross:config.damageShare * mAtk / (mAtk + stats.defense) * (1 - dodge) * stats.takenMult, regen:config.regenPerKill, evasion:dodge};
  const plan = {talisman:tal.used, revived, serial, zoneId, zoneName:map.name, zoneKind:zone.name, mapId:map.id, tier, layer, d:terms.d, low, fee, kills, durationMs, killMs, travelMs, fightMs, outcome, hero,
    monsterHp:terms.health, strike:fight.strike, skillQi:sk ? {...skillQi, skill:sk.name} : null,
    stonesPerKill:terms.stonesPerKill * (low ? config.lowBandMult : 1), junkPerKill:terms.junkPerKill * (low ? config.lowBandMult : 1),
    ...(mode != null ? {mode, modeName:MODES[mode].name, mapRealm, show, zoneName:realmMap(mapRealm).name} : {})};
  plan.events = rollLoot(state, catalog, {...plan, zone, gradeWeights:mode != null ? MODES[mode].grade : null}, random);
  // 清场宝箱：q ≥ 0.7 且旧模型打满上限，每天每图每模式第一次（固定灵石 0.5 × P × 上限 × d，再按 G2 表抽一项）
  if (mode != null && show.q >= .7 && show.kOld >= fight.cap && plan.kills > 0 && serial > 0) {
    const key = 'R' + mapRealm + ':' + mode, taken = (state.chestDay?.day === day.day ? state.chestDay.keys : []);
    const queued = [state.adventure, ...(state.adventureQueue ?? [])].some(r => r?.chestKey === key);
    if (!taken.includes(key) && !queued) {
      plan.chestKey = key; plan.chestDayNo = day.day;
      const ev = {k:plan.kills - 1, chest:true, stones:Math.round(.5 * config.killStones[tier - 1] * fight.cap * terms.d * (low ? config.lowBandMult : 1))};
      const roll = random() * 100, g = MODES[mode].grade, cdf = g.reduce((l, w) => [...l, (l.at(-1) ?? 0) + w], []), gr = random();
      if (roll < 45) ev.gear = {tier, slot:config.gear.slots[Math.floor(random() * config.gear.slots.length)], grade:Math.max(0, cdf.findIndex(x => gr < x))};
      else if (roll < 83) ev.materials = 10;
      else ev.pages = 1;   // 残页 15 + 丹方 2（丹方池暂按残页给，见待确认）
      plan.events.push(ev);
    }
  }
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

// FINAL9：单位 → 画面只数（第 k 个单位打完时画面打到第几只）
const smallOf = (run, k) => run.show?.kOld > 0 ? Math.min(run.show.deathAt ?? run.show.N, Math.round(k * run.show.N / run.show.kOld)) : k;
const killsAt = (run, at) => at >= run.endsAt ? run.kills : Math.min(run.kills, Math.floor(Math.max(0, Math.min(at, run.endsAt) - run.startedAt) / run.killMs));
const mergeDrops = (a, b) => { const o = {...a}; for (const [k, v] of Object.entries(b)) o[k] = Array.isArray(v) ? [...(a[k] ?? []), ...v] : typeof v === 'number' ? (a[k] ?? 0) + v : v ?? a[k]; return o; };
// 边打边发（Louis 2026-12-01：掉落直接进储物戒、显示在战斗记录里）：每杀倒下即发这一杀的掉落和灵石；结算时只补剩下的和极品保底
export function trickleAdventure(state, catalog, at, pageId) {
  const run = state.adventure; if (!run) return;
  const kills = killsAt(run, at), from = run.grantedK ?? 0;
  if (kills <= from) return;
  const drops = grantLoot(state, catalog, run, kills, pageId, {from, pity:false});
  if (drops.stones) creditIncome(state, drops.stones, Math.min(at, run.endsAt));
  qcountKills(state, run, smallOf(run, from), smallOf(run, kills)); qbump(state, 'units', kills - from);   // 悬赏阁：斩妖计数（FINAL9 按画面只数）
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
  const fresh = grantLoot(state, catalog, run, kills, pageId, {from});
  if (fresh.stones) creditIncome(state, fresh.stones, at);
  const drops = mergeDrops(run.dropsSoFar ?? {}, fresh);
  qcountKills(state, run, smallOf(run, from), smallOf(run, kills)); qbump(state, 'units', kills - from);
  // 首通（w04 first_clear）：每张旧模型图（段:层）第一次完整打完一场，灵石 10 × 入场费 + 种子 ×3
  let firstClear = null;
  if (run.mode && kills > 0 && kills >= run.kills && run.outcome !== 'defeat' && !(exit && at < run.endsAt)) {
    const fc = state.firstClears ??= [], key = run.tier + ':' + run.layer;
    if (!fc.includes(key)) { fc.push(key); const st = 10 * runFee(run.tier, run.zoneId); creditIncome(state, st, at); state.seeds[run.tier] = (state.seeds[run.tier] ?? 0) + 3; firstClear = {stones:st, seeds:3}; }
  }
  const rest = earned - Math.round(from * per);
  if (rest > 0) creditIncome(state, rest, at);
  const result = {mapId:run.mapId ?? run.zoneId + ':' + run.tier, zoneId:run.zoneId, zoneName:run.zoneName, tier:run.tier, layer:run.layer ?? 1, startedAt:run.startedAt,
    endedAt:Math.min(at, run.endsAt), kills, earned:earned + (drops.stones ?? 0) + (firstClear?.stones ?? 0), junk:Math.round(kills * (run.junkPerKill ?? 0)), fee:run.fee, drops, firstClear, mode:run.mode ?? null, modeName:run.modeName ?? null, shown:run.show ? smallOf(run, kills) : kills, outcome:exit && at < run.endsAt ? 'exit' : run.outcome};
  if (result.outcome === 'limit' && kills >= run.kills && !run.low) qbump(state, `clear:${result.mapId}`);   // 打满本场上限＝清场
  if (run.mode && result.outcome !== 'exit') travelCardAfterRun(state, run, result, kills);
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
  return '历练结算，击杀 ' + result.shown + '，获得灵石 ' + result.earned + (result.firstClear ? '（含首通奖励）' : '') + (result.drops?.chest ? '，开出清场宝箱' : '') + (result.cards ? '，获得历练卡' + [result.cards.h1 && '1 小时 ×' + result.cards.h1, result.cards.h2 && '2 小时 ×' + result.cards.h2].filter(Boolean).join('、') : '') + (run.talisman ? `，用了${run.talisman.epic ? '极品' : ''}${{atk:'攻击符', def:'护体符', blood:'噬血符', shield:'减伤符'}[run.talisman.kind]}` : '') + (run.revived ? '，替死符救了你一命' : '') + (result.outcome === 'defeat' ? '（力竭倒下，已得奖励保留）' : '');
}

export function adventureView(state, now) {
  const run = state.adventure;
  if (!run) return null;
  if (run.show) {   // FINAL9：画面按小怪演（N 只，每只用时 smallMs）；灵石按单位均摊到每只小怪，总数一致
    const sh = run.show, elapsed = Math.max(0, Math.min(now, run.endsAt) - run.startedAt), planned = sh.deathAt ?? sh.N;
    const small = now >= run.endsAt ? planned : Math.min(planned, Math.floor(elapsed / sh.smallMs)), units = killsAt(run, now), per = sh.kOld > 0 ? sh.kOld / sh.N : 0;
    return {done:(run.events ?? []).filter(e => e.k < units), mapId:run.mapId, zoneId:run.zoneId, zoneName:run.zoneName, zoneKind:run.zoneKind ?? null, tier:run.tier, layer:run.layer ?? 1, low:!!run.low,
      mode:run.mode, modeName:run.modeName, shown:sh.N, deathAt:sh.deathAt, units, plannedUnits:run.kills,
      startedAt:run.startedAt, endsAt:run.endsAt, fee:run.fee, monsterHp:sh.unitHp * per, hero:run.hero ? {...run.hero, gross:run.hero.gross * per, regen:run.hero.regen * per} : null,
      killMs:sh.smallMs, fightMs:Math.round(sh.smallMs * .75), travelMs:Math.round(sh.smallMs * .25), plannedKills:planned,
      stonesPerKill:run.stonesPerKill * per, junkPerKill:(run.junkPerKill ?? 0) * per, kills:small, outcome:now >= run.endsAt ? run.outcome : null};
  }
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

// ===== 历练卡（w04 travel_card，FINAL10）=====
// 每场 FINAL9 历练结束判一次：1 小时卡 3%、2 小时卡 1%，地狱翻倍；合计最多存 10 张（先截 1 小时卡）；绑定。
// 用卡：立即结算该"图 + 模式"最近一次完整场（q = 1）的灵石（击杀灵石 + 杂物 / 内丹灵石，不含宝箱、首通）× 1 / × 2；
// 不给掉落物品和修为，不算首通、不开宝箱、不点图鉴、不触发奇遇和遇敌；每天最多用 2 张。
export const TRAVEL_CARD = {p1:.03, p2:.01, hellMult:2, cap:10, perDay:2};
const cardRoll = (seed, n) => { let h = (seed ^ n * 2654435761) >>> 0; h = Math.imul(h ^ (h >>> 15), 2246822519); h = Math.imul(h ^ (h >>> 13), 3266489917); h ^= h >>> 16; return (h >>> 0) / 4294967296; };
function travelCardAfterRun(state, run, result, kills) {
  const key = 'R' + run.mapRealm + ':' + run.mode;
  if (result.outcome !== 'defeat' && kills >= run.kills) {   // 完整场：记下本场灵石（不含宝箱、首通）
    const chest = (run.events ?? []).filter(e => e.chest && e.k < kills).reduce((a, e) => a + (e.stones ?? 0), 0);
    const stones = Math.max(0, result.earned - (result.firstClear?.stones ?? 0) - chest);
    state.cardRuns = {...(state.cardRuns ?? {}), [key]: {stones, at:result.endedAt}};
  }
  const c = state.travelCards ??= {h1:0, h2:0}, m = run.mode === 'hell' ? TRAVEL_CARD.hellMult : 1, seed = Math.floor(run.startedAt / 1000) ^ (state.adventureStarts ?? 0);
  let g1 = cardRoll(seed, 1) < TRAVEL_CARD.p1 * m ? 1 : 0, g2 = cardRoll(seed, 2) < TRAVEL_CARD.p2 * m ? 1 : 0;
  let room = Math.max(0, TRAVEL_CARD.cap - c.h1 - c.h2);
  if (g1 + g2 > room) { const cut = g1 + g2 - room; const c1 = Math.min(g1, cut); g1 -= c1; g2 -= cut - c1; }
  c.h1 += g1; c.h2 += g2;
  if (g1 || g2) result.cards = {h1:g1, h2:g2};
}
export function useTravelCard(state, hours, mapId, now) {
  const fail = m => Object.assign(new Error(m), {status:400});
  if (hours !== 1 && hours !== 2) throw fail('没有这种历练卡');
  const c = state.travelCards ?? {h1:0, h2:0}, k = hours === 1 ? 'h1' : 'h2';
  if (!(c[k] > 0)) throw fail(`没有${hours}小时历练卡`);
  const rec = state.cardRuns?.[mapId];
  if (!rec) throw fail('这张图还没有打完过一整场，不能用卡');
  const day = serverDay(now);
  if (state.cardDay?.day !== day) state.cardDay = {day, used:0};
  if (state.cardDay.used >= TRAVEL_CARD.perDay) throw fail(`每天最多用 ${TRAVEL_CARD.perDay} 张历练卡`);
  const got = rec.stones * hours;
  c[k]--; state.travelCards = c; state.cardDay.used++;
  creditIncome(state, got, now);
  return `使用${hours}小时历练卡：获得灵石 ${got}`;
}
export function travelCardView(state, now) {
  const day = serverDay(now), used = state.cardDay?.day === day ? state.cardDay.used : 0;
  return {h1:state.travelCards?.h1 ?? 0, h2:state.travelCards?.h2 ?? 0, usedToday:used, perDay:TRAVEL_CARD.perDay, cap:TRAVEL_CARD.cap,
    runs:Object.entries(state.cardRuns ?? {}).map(([id, r]) => ({id, stones:r.stones})).sort((a, b) => b.stones - a.stones)};
}
