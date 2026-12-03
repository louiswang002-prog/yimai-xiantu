// 悬赏阁（任务系统）：数值在 w08/quests.json，由正式配置 muse-official/w08_quests.json（FINAL10/11，md5 7155aafc）逐数转写。
// - 每日悬赏 5 张（北京 0 点刷新），逐张抽品级（凡 50% / 灵 30% / 玄 15% / 天 5%），赏金 = 品级 P × P_KILL[段] × 段系数 × (1 + 连续全勤加成)。
// - 5 张里固定 1 张交物（75% 交灵草 10 株，25% 交本段修为丹 1 颗）。全勤开宝箱。
// - 宗门委托每周 3 张、急报每天 2 次（全服同时段 2 小时）、境界试炼进新大境发 3 张、机缘奇遇每天至多 1 次。
// - 斩妖数量按画面只数：每日 = 每场只数 × 0.3125 取整到 5；宗门 = × 1.625 取整到 10。指定妖兽在本境图（任意模式）里每 4 只出现 1 只。
// - 进度 = 计数器（state.qstat，见 quest-stat.mjs）现在的值 − 悬赏出现时的值；交物类按库存算，交令时扣。
import config from './w08/quests.json' with {type:'json'};
import {serverDay, dayStartMs} from './adventure-rules.mjs';
import {modeTarget, shownCount} from './adventure-rules.mjs';
import {mapForecast} from './adventure-service.mjs';
import {MONSTER_NAMES} from './lilian-script.mjs';
import {creditIncome} from './income.mjs';
import {addStack} from './inventory.mjs';
import {realmNames} from './w01-rules.mjs';

export const questConfig = config;
const HOUR = 3600000;
const fail = m => Object.assign(new Error(m), {status: 400});
const weekOfDay = day => Math.floor((day + 3) / 7);   // 1970-01-01 是周四，+3 让周一为一周开始
const bandOf = state => Math.min(6, Math.floor((state.realm ?? 0) / 3));
const P = band => config.pKill[Math.min(6, band)] * config.scaleByBand[Math.min(6, band)];   // 赏金单位：P_KILL × 段系数
// 确定性随机：同一天同一玩家生成的悬赏固定（急报按天全服相同）
const rng = seed => { let h = seed >>> 0; return () => { h = Math.imul(h ^ (h >>> 15), 2246822519); h = Math.imul(h ^ (h >>> 13), 3266489917); h ^= h >>> 16; return (h >>> 0) / 4294967296; }; };
const pickW = (r, ws) => { let x = r() * ws.reduce((a, b) => a + b, 0); return ws.findIndex(w => (x -= w) < 0); };
const cnt = (state, key) => state.qstat?.[key] ?? 0;
const roundTo = (x, s) => Math.max(s, Math.floor(x / s + .5) * s);
// 期望值换成整数：2.1 枚 = 2 枚 + 10% 再加 1 枚
const frac = (r, x) => Math.floor(x) + (r() < x - Math.floor(x) ? 1 : 0);
export const streakPct = Q => config.streak.pctPerDay * Math.min(config.streak.maxDays, Q?.streak ?? 0);

// ---- 交物：灵草（本段或低一段，百年以上）/ 本段修为丹 ----
const herbKeys = (state, catalog, q) => Object.entries(state.herbs ?? {}).filter(([k, n]) => {
  if (!(n > 0)) return false; let name; try { [name] = JSON.parse(k); } catch { return false; }
  const h = [...catalog.herbs.values()].find(x => x.name === name);
  return h && (h.band === q.band || h.band === q.band - 1);
});
const herbHave = (state, catalog, q) => herbKeys(state, catalog, q).reduce((a, [, n]) => a + n, 0);
const pillIds = (catalog, band) => [...catalog.pills.values()].filter(p => p.kind === 'cultivation' && p.band === band).map(p => p.id);
const pillHave = (state, q) => (q.pillIds ?? []).reduce((a, id) => a + (state.pills?.[id] ?? 0), 0);

// 本境图（普通模式所在的段）上的指定妖兽：第 slot 种（0–3）
function killQuest(state, r, need, realm = state.realm ?? 0) {
  const {tier} = modeTarget(realm, 'normal'), slot = Math.floor(r() * 4), name = MONSTER_NAMES[tier - 1]?.[slot] ?? '妖兽', where = realmNames[realm] ?? '';
  return {type: 'kill', key: `kr:R${realm}:${slot}`, need, realm, kind: `m${tier}${slot + 1}`, icon: `mon:m${tier}${slot + 1}`,
    title: `斩${name}`, desc: `于【${where}历练】（任意难度）斩杀${name} ×${need}`};
}

const OTHER = {
  care: g => ({key: 'care', need: [4, 6, 10, 15][g], icon: 'art:bubble_water', title: '照料灵田', desc: n => `完成照料（浇水 / 除虫 / 施肥）×${n}`}),
  harvest: g => ({key: 'harvest', need: [2, 3, 5, 8][g], icon: 'art:harvest_burst', title: '收获灵草', desc: n => `收获灵田 ×${n}`}),
  craft: g => ({key: 'craft', need: [1, 2, 3, 4][g], icon: 'art:furnace_idle', title: '开炉炼丹', desc: n => `炼成丹药 ×${n}`}),
  furnace: g => ({key: 'furnace', need: [1, 2, 3, 4][g], icon: 'art:furnace_fire', title: '丹房开炉', desc: n => `开炉 ×${n}`}),
  enhance: (g, s) => Object.keys(s.ring?.worn ?? {}).length ? {key: 'enhance', need: [1, 1, 2, 2][g], icon: 'art:icon_enhance_stone', title: '强化装备', desc: n => `强化装备 ×${n}（成败都算）`} : null,
  dispatch: (g, s) => Object.keys(s.disciples ?? {}).length ? {key: 'dispatch', need: [1, 1, 2, 2][g], icon: 'art:icon_dispatch', title: '派遣弟子', desc: n => `派遣弟子外出 ×${n}`} : null,
};

// 每张悬赏的赏金：灵石按品级 P（发放时再乘连续全勤加成），令牌 / 种子 / 洗练石按期望值折成整数
function dailyReward(state, r, g, {stoneP, tokens, seeds, wash} = {}) {
  const b = bandOf(state), d = config.daily;
  const rw = {stones: Math.round((stoneP ?? config.gradeStoneP[g]) * P(b)), tokens: frac(r, tokens ?? d.tokens)};
  if (g === 2) rw.tokens += d.xuanTokens;
  if (g === 3) rw.tokens += d.tianTokens;
  const sd = frac(r, seeds ?? d.seeds), ws = frac(r, wash ?? d.wash);
  if (sd) rw.seeds = sd; if (ws) rw.wash = ws;
  return rw;
}

function genDaily(state, catalog, r, slot, ctx, used) {
  const g = pickW(r, config.gradeWeights), b = bandOf(state);
  let q = null;
  if (slot === ctx.handSlot) {   // 交物
    const ids = pillIds(catalog, b);
    if (r() < config.handIn.pillShare && ids.length) q = {type: 'pill', deliver: 'pill', need: 1, pillIds: ids, icon: `pill:${ids[0]}`, title: '求丹', desc: `交付本段修为丹 ×1（${catalog.pills.get(ids[0])?.name ?? ''}等任意一种）`};
    else q = {type: 'herb', deliver: 'herb', need: config.handIn.herbs, band: b, icon: 'art:stage_seedling', title: '求购灵草', desc: `交付${b + 1}段${b ? `或${b}段` : ''}灵草 ×${config.handIn.herbs}`};
  } else {
    for (let tries = 0; tries < 30 && !q; tries++) {
      const pick = r() < .5 || (used.kill ?? 0) === 0 && slot === 4 ? 'kill' : Object.keys(OTHER)[Math.floor(r() * Object.keys(OTHER).length)];
      if (pick === 'kill') { if ((used.kill ?? 0) >= 2) continue; q = killQuest(state, r, roundTo(shownCount(state.realm ?? 0) * config.killTargets.dailyMult, config.killTargets.dailyRound)); }
      else { if (used[pick]) continue; const o = OTHER[pick](g, state); if (!o) continue; q = {type: pick, ...o, desc: o.desc(o.need)}; }
    }
  }
  if (!q) return null;
  used[q.type] = (used[q.type] ?? 0) + 1;
  Object.assign(q, {cat: 'd', g, id: `d${ctx.day}-${slot}-${ctx.rev ?? 0}`, reward: dailyReward(state, r, g)});
  if (q.key) q.base = cnt(state, q.key);
  return q;
}

function guildQuest(state, r, i, week) {
  const q = killQuest(state, r, roundTo(shownCount(state.realm ?? 0) * config.killTargets.guildMult, config.killTargets.guildRound));
  return {...q, cat: 'w', g: 3, id: `w${week}-${i}`, base: cnt(state, q.key), title: '宗门委托·' + q.title,
    reward: {stones: Math.round(config.guild.stoneP * P(bandOf(state))), tokens: config.guild.tokens}};
}

// 每次操作前调用：跨日 / 跨周生成新悬赏，急报到点出现，进新大境发试炼，按当日击杀判奇遇
export function ensureQuests(state, catalog, now) {
  if (!state.qseed) state.qseed = (Math.floor(Math.random() * 2 ** 31) ^ now) >>> 0;
  const Q = state.quests ??= {tokens: 0, streak: 0};
  const day = serverDay(now), week = weekOfDay(day);
  if (Q.v !== 11) {   // FINAL11 改版：旧悬赏作废（已得令牌保留），按新规则重新生成
    Object.assign(Q, {v: 11, day: null, week: null, daily: [], weekly: [], urgent: [], trial: [], trialRealm: state.realm ?? 0, shopBought: {}});
  }
  if (Q.day !== day) {
    if (Q.fullDay !== day - 1) Q.streak = 0;   // 昨天没全勤，连击清零
    const r = rng(state.qseed ^ day * 2654435761), used = {}, ctx = {day, handSlot: Math.floor(r() * config.dailyCount)};
    Q.day = day; Q.refreshes = 0; Q.chest = false;
    Q.daily = Array.from({length: config.dailyCount}, (_, i) => genDaily(state, catalog, r, i, ctx, used)).filter(Boolean);
    const u = config.urgent, ur = rng(day * 40503 + 7), span = u.windowEndHour - u.windowStartHour - u.hours;
    Q.urgentPlan = Array.from({length: u.perDay}, (_, i) => dayStartMs(day) + (u.windowStartHour + span * (i + ur()) / u.perDay) * HOUR).map(Math.round);
    Q.urgent = [];
    Q.unitsBase = cnt(state, 'units'); Q.chainSeen = 0; Q.chainRolled = false;
    Q.chain = (Q.chain ?? []).filter(c => !c.claimed && c.day >= day - 1);   // 奇遇留到第二天结束
  }
  if (Q.week !== week) {
    const r = rng(state.qseed ^ week * 97 + 13);
    Q.week = week; Q.shopBought = {};
    Q.weekly = Array.from({length: config.guild.perWeek}, (_, i) => guildQuest(state, r, i, week));
  }
  for (const [i, at] of (Q.urgentPlan ?? []).entries()) {
    if (now < at || now >= at + config.urgent.hours * HOUR || Q.urgent.some(x => x.id === `u${day}-${i}`)) continue;
    const r = rng(state.qseed ^ (day * 31 + i)), q = killQuest(state, r, roundTo(shownCount(state.realm ?? 0) * config.killTargets.dailyMult, config.killTargets.dailyRound));
    const u = config.urgent;
    Q.urgent.push({...q, cat: 'u', g: 1, id: `u${day}-${i}`, base: cnt(state, q.key), expires: at + u.hours * HOUR, title: '急报·' + q.title,
      reward: dailyReward(state, r, 1, {stoneP: u.stoneP, tokens: u.tokens, seeds: u.seeds, wash: u.wash})});
  }
  // 境界试炼：每进一个新大境发 3 张
  if ((state.realm ?? 0) > (Q.trialRealm ?? 0)) {
    const realm = state.realm, r = rng(state.qseed ^ realm * 7717);
    Q.trialRealm = realm;
    Q.trial = [...(Q.trial ?? []).filter(t => !t.claimed), ...Array.from({length: config.trial.count}, (_, i) => {
      const q = killQuest(state, r, roundTo(shownCount(realm) * config.killTargets.dailyMult, config.killTargets.dailyRound));
      return {...q, cat: 't', g: 2, id: `t${realm}-${i}`, base: cnt(state, q.key), title: `${realmNames[realm]}试炼·` + q.title,
        reward: {stones: Math.round(config.trial.stoneP * P(bandOf(state))), tokens: config.trial.tokens}};
    })];
  }
  // 机缘奇遇：当日累计击杀（结算单位）K → 当天出现的总概率 min(30%, 0.5% × K)；每次击杀增加时按条件概率补抽
  const units = cnt(state, 'units') - (Q.unitsBase ?? 0);
  if (!Q.chainRolled && units > (Q.chainSeen ?? 0)) {
    const pr = k => Math.min(config.chain.maxPct, config.chain.pctPerUnit * k), a = pr(Q.chainSeen ?? 0), b = pr(units);
    const r = rng(state.qseed ^ (day * 7919 + units));
    if (r() < (b - a) / (1 - a)) {
      Q.chainRolled = true; const ids = pillIds(catalog, bandOf(state));
      (Q.chain ??= []).push({cat: 'c', g: 2, id: `c${day}`, day, type: 'chain', deliver: 'chain', need: 1, band: bandOf(state), pillIds: ids, icon: 'art:fate_2',
        title: '机缘奇遇', desc: `一位落难修士求助：交付${bandOf(state) + 1}段${bandOf(state) ? `或${bandOf(state)}段` : ''}灵草 ×1、本段修为丹 ×1`, reward: {tokens: config.chain.tokens}});
    }
    Q.chainSeen = units;
  }
}

const progress = (state, catalog, q) => q.deliver === 'herb' ? herbHave(state, catalog, q) : q.deliver === 'pill' ? pillHave(state, q)
  : q.deliver === 'chain' ? Math.min(herbHave(state, catalog, q), pillHave(state, q)) : cnt(state, q.key) - (q.base ?? 0);
const allQuests = Q => [...(Q.daily ?? []), ...(Q.weekly ?? []), ...(Q.urgent ?? []), ...(Q.trial ?? []), ...(Q.chain ?? [])];
export function questView(state, catalog, now) {
  const Q = state.quests; if (!Q) return null;
  const v = q => { const have = Math.min(q.need, Math.max(0, progress(state, catalog, q))), expired = q.expires && now >= q.expires && !q.claimed;
    return {...q, base: undefined, key: undefined, pillIds: undefined, have, done: have >= q.need, expired}; };
  const p = P(bandOf(state)), daily = (Q.daily ?? []).map(v), weekly = (Q.weekly ?? []).map(v), trial = (Q.trial ?? []).filter(t => !t.claimed).map(v), chain = (Q.chain ?? []).filter(c => !c.claimed).map(v);
  const urgent = (Q.urgent ?? []).filter(u => !u.claimed || now < u.expires + HOUR).map(v);
  const rc = config.refreshCostP[Q.refreshes ?? 0];
  return {daily, weekly, urgent, trial, chain, urgentNext: (Q.urgentPlan ?? []).find(at => at > now) ?? null, tokens: Q.tokens ?? 0, streak: Q.streak ?? 0,
    streakPct: streakPct(Q), chest: !!Q.chest, chestReward: {stones: Math.round(config.chest.stoneP * p), tokens: config.chest.tokens},
    refreshCost: rc == null ? null : Math.round(rc * p),
    claimable: [...daily, ...weekly, ...urgent, ...trial, ...chain].filter(q => q.done && !q.claimed && !q.expired).length,
    shop: config.shop.map(s => ({...s, bought: s.once ? +(Q.titles ?? []).includes(s.title) : Q.shopBought?.[s.id] ?? 0,
      weeklyLimit: s.once ? 1 : s.weeklyLimit ?? (s.everyDays ? 1 : 99), soldOut: shopBlock(Q, s, serverDay(now)) != null})),
    titles: Q.titles ?? [], title: Q.title ?? null, gradeNames: config.gradeNames};
}

function grant(state, catalog, rw, now, pageId, pct = 0) {
  const got = [];
  if (rw.stones) { const n = Math.round(rw.stones * (1 + pct / 100)); creditIncome(state, n, now); got.push(`灵石 ${n}${pct ? `（连续全勤 +${pct}%）` : ''}`); }
  if (rw.tokens) { state.quests.tokens = (state.quests.tokens ?? 0) + rw.tokens; got.push(`悬赏令牌 ${rw.tokens}`); }
  const tier = bandOf(state) + 1;
  if (rw.seeds) { state.seeds ??= {}; state.seeds[tier] = (state.seeds[tier] ?? 0) + rw.seeds; got.push(`${tier}段种子 ×${rw.seeds}`); }
  const refine = catalog.equipmentMaterials?.refiningStone;
  if (rw.wash && refine && catalog.items.has(refine)) { addStack(state, catalog, refine, rw.wash); got.push(`洗练石 ×${rw.wash}`); }
  if (rw.recipe) { state.recipeScrolls ??= {}; state.recipeScrolls[rw.recipe] = (state.recipeScrolls[rw.recipe] ?? 0) + 1; got.push(`丹方「${catalog.recipes.get(rw.recipe)?.name ?? catalog.pills.get(catalog.recipes.get(rw.recipe)?.pillId)?.name ?? ''}」`); }
  return got;
}
const take = (state, key, n) => { state[key][n[0]] -= n[1]; if (!state[key][n[0]]) delete state[key][n[0]]; };
function takeHerbs(state, catalog, q, need) {   // 先扣低一段，再扣年份低、品质低的
  let left = need; const ks = herbKeys(state, catalog, q).sort(([a], [b]) => {
    const A = JSON.parse(a), B = JSON.parse(b), ba = [...catalog.herbs.values()].find(x => x.name === A[0]).band, bb = [...catalog.herbs.values()].find(x => x.name === B[0]).band;
    return ba - bb || A[1] - B[1] || '凡灵仙神道'.indexOf(A[2]) - '凡灵仙神道'.indexOf(B[2]); });
  for (const [k, n] of ks) { const t = Math.min(n, left); take(state, 'herbs', [k, t]); left -= t; if (!left) break; }
}
function takePill(state, q, need) { let left = need; for (const id of q.pillIds) { const t = Math.min(state.pills?.[id] ?? 0, left); if (t) take(state, 'pills', [id, t]); left -= t; if (!left) break; } }

export function claimQuest(state, catalog, questId, now, pageId) {
  const Q = state.quests; if (!Q) throw fail('悬赏阁还没开张');
  const q = allQuests(Q).find(x => x.id === questId);
  if (!q) throw fail('没有这张悬赏');
  if (q.claimed) throw fail('这张悬赏已经交过了');
  if (q.expires && now >= q.expires) throw fail('急报已经过时');
  const have = progress(state, catalog, q);
  if (have < q.need) throw fail(q.deliver === 'chain' ? '灵草或修为丹不够' : `还差 ${q.need - Math.max(0, have)}`);
  if (q.deliver === 'herb') takeHerbs(state, catalog, q, q.need);
  if (q.deliver === 'pill') takePill(state, q, q.need);
  let reward = q.reward;
  if (q.deliver === 'chain') {   // 终环：50% 令牌 20；50% 本段未得普通丹方 1 张（池空改给令牌 20）
    takeHerbs(state, catalog, q, 1); takePill(state, q, 1);
    const r = rng(state.qseed ^ (Q.day * 104729 + 3));
    if (r() < config.chain.recipeChance) {
      const owned = new Set([...(state.unlockedRecipes ?? []), ...Object.keys(state.recipeScrolls ?? {})]);
      const pool = [...catalog.recipes.values()].filter(x => (x.tier ?? 1) === bandOf(state) + 1 && catalog.pills.get(x.pillId)?.grade !== '极品' && !owned.has(x.id));
      if (pool.length) reward = {recipe: pool[Math.floor(r() * pool.length)].id};
    }
  }
  q.claimed = true;
  const stonePct = ['d', 'w', 'u', 't'].includes(q.cat) ? streakPct(Q) : 0;   // 连续全勤加成作用于所有灵石赏金
  const got = grant(state, catalog, reward, now, pageId, stonePct);
  let extra = '';
  if (q.cat === 'd' && !Q.chest && Q.daily.length >= config.dailyCount && Q.daily.every(x => x.claimed)) {   // 全勤宝箱
    Q.chest = true; Q.fullDay = Q.day; Q.streak = (Q.streak ?? 0) + 1;
    const c = config.chest, r = rng(state.qseed ^ (Q.day * 6151 + 11)), epic = r() < c.epicChance;
    const rw = {stones: Math.round(c.stoneP * P(bandOf(state))), tokens: c.tokens + (epic ? c.epicTokens : 0), ...(epic ? {} : {seeds: c.seeds})};
    extra = '；全勤宝箱：' + grant(state, catalog, rw, now, pageId, streakPct(Q)).join('、') + `；连续全勤 ${Q.streak} 天`;
  }
  return {message: `交令「${q.title}」：` + got.join('、') + extra, urgent: q.cat === 'u' ? q : null};
}

export function refreshQuest(state, catalog, questId, now) {
  const Q = state.quests, i = (Q?.daily ?? []).findIndex(x => x.id === questId);
  if (i < 0) throw fail('只有每日悬赏可以换');
  if (Q.daily[i].claimed) throw fail('已交令的不能换');
  const costP = config.refreshCostP[Q.refreshes ?? 0];
  if (costP == null) throw fail('今天换悬赏的次数用完了');
  const cost = Math.round(costP * P(bandOf(state)));
  if ((state.spiritStones ?? 0) < cost) throw fail('灵石不足');
  const used = {}; for (const [j, x] of Q.daily.entries()) if (j !== i) used[x.type] = (used[x.type] ?? 0) + 1;
  const r = rng(state.qseed ^ (Q.day * 131 + ((Q.refreshes ?? 0) + 1) * 7919));
  const hand = Q.daily[i].deliver === 'herb' || Q.daily[i].deliver === 'pill';
  const q = genDaily(state, catalog, r, i, {day: Q.day, rev: (Q.refreshes ?? 0) + 1, handSlot: hand ? i : -1}, used);
  if (!q) throw fail('暂时没有新的悬赏');
  state.spiritStones -= cost; Q.refreshes = (Q.refreshes ?? 0) + 1;
  Q.daily[i] = q;
  return cost ? `花费 ${cost} 灵石，换来新悬赏「${q.title}」` : `换来新悬赏「${q.title}」`;
}

function shopBlock(Q, o, day) {
  if (o.once) return (Q.titles ?? []).includes(o.title) ? '这个称号已经有了' : null;
  if (o.everyDays) return Q.shopDay?.[o.id] != null && day - Q.shopDay[o.id] < o.everyDays ? `每 ${o.everyDays / 7} 周限购 1 次` : null;
  if (o.weeklyLimit) return (Q.shopBought?.[o.id] ?? 0) >= o.weeklyLimit ? '本周已买完' : null;
  return null;
}
export function buyQuestShop(state, catalog, offerId, pageId, now = Date.now()) {
  const Q = state.quests, o = config.shop.find(s => s.id === offerId);
  if (!Q || !o) throw fail('没有这件货');
  const day = serverDay(now), block = shopBlock(Q, o, day);
  if (block) throw fail(block);
  if ((Q.tokens ?? 0) < o.tokens) throw fail('悬赏令牌不够');
  const tier = bandOf(state) + 1;
  if (o.id === 'seeds') { state.seeds ??= {}; state.seeds[tier] = (state.seeds[tier] ?? 0) + 5; }
  else if (o.id === 'stones' || o.id === 'pages') {
    const id = o.id === 'stones' ? catalog.equipmentMaterials?.enhancementStone : pageId;
    if (!id || !catalog.items.has(id)) throw fail('这件货暂时缺货');
    addStack(state, catalog, id, o.id === 'stones' ? 3 : 10);
  } else if (o.title) { Q.titles = [...(Q.titles ?? []), o.title]; Q.title ??= o.title; }
  Q.tokens -= o.tokens; Q.shopBought = {...(Q.shopBought ?? {}), [o.id]: (Q.shopBought?.[o.id] ?? 0) + 1};
  if (o.everyDays) Q.shopDay = {...(Q.shopDay ?? {}), [o.id]: day};
  return `用 ${o.tokens} 枚悬赏令牌换得：${o.name}`;
}
export function setQuestTitle(state, title) {
  const Q = state.quests; if (!Q) throw fail('悬赏阁还没开张');
  if (title != null && !(Q.titles ?? []).includes(title)) throw fail('还没有这个称号');
  Q.title = title; return title ? `已佩戴称号「${title}」` : '已取下称号';
}
