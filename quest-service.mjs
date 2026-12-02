// 悬赏阁（任务系统，Louis 2026-12-01）：规则见 任务系统设计-悬赏阁.md，数值在 w08/quests.json（待 Muse 定稿）。
// - 每日悬赏 5 张（北京 0 点刷新），宗门委托每周 3 张（周一刷新），急报每天全服同时段出现（2 小时、赏金翻倍）。
// - 悬赏一出现就开始计数：进度 = 计数器（state.qstat，见 quest-stat.mjs）现在的值 − 出现时的值；交物类按储物戒现有数量算，交令时扣。
// - 目标量按"约几场历练"定（本图预计每场击杀，来自 mapForecast），所以各境界难度相近。
import config from './w08/quests.json' with {type:'json'};
import {adventureConfig, serverDay, dayStartMs} from './adventure-rules.mjs';
import {mapForecast, mapOf} from './adventure-service.mjs';
import {MONSTER_NAMES} from './lilian-script.mjs';
import {creditIncome} from './income.mjs';
import {addStack} from './inventory.mjs';
import {realmPillId, realmNames} from './w01-rules.mjs';

export const questConfig = config;
const HOUR = 3600000;
const fail = m => Object.assign(new Error(m), {status: 400});
const weekOfDay = day => Math.floor((day + 3) / 7);   // 1970-01-01 是周四，+3 让周一为一周开始
const P = band => adventureConfig.killStones[Math.min(6, band)];
// 确定性随机：同一天同一玩家生成的悬赏固定（急报按天全服相同）
const rng = seed => { let h = seed >>> 0; return () => { h = Math.imul(h ^ (h >>> 15), 2246822519); h = Math.imul(h ^ (h >>> 13), 3266489917); h ^= h >>> 16; return (h >>> 0) / 4294967296; }; };
const pickW = (r, ws) => { let x = r() * ws.reduce((a, b) => a + b, 0); return ws.findIndex(w => (x -= w) < 0); };
const cnt = (state, key) => state.qstat?.[key] ?? 0;

// ---- 交物：灵草 / 丹药 ----
const herbKeys = (state, catalog, q) => Object.entries(state.herbs ?? {}).filter(([k, n]) => {
  if (!(n > 0)) return false; let name, year; try { [name, year] = JSON.parse(k); } catch { return false; }
  if (year < (q.year ?? 100)) return false;
  if (q.herbName) return name === q.herbName;
  const h = [...catalog.herbs.values()].find(x => x.name === name);
  return h && (q.band == null || h.band === q.band);
});
const herbHave = (state, catalog, q) => herbKeys(state, catalog, q).reduce((a, [, n]) => a + n, 0);

function makeQuest(state, catalog, r, cat, g, type, ctx) {
  const band = Math.floor((state.realm ?? 0) / 3), fc = ctx.fc, mult = cat === 'u' ? config.urgent.runs : cat === 'w' ? config.weekly.runs : config.runsByGrade[g];
  const best = fc.filter(f => !f.low && f.kills > 0).sort((a, b) => b.tier * 10 + b.layer - (a.tier * 10 + a.layer));
  const pickMap = () => best.length ? best[Math.floor(r() * Math.min(best.length, 3))] : null;   // 打得动的最高三张图里挑
  const q = {cat, g, type};
  switch (type) {
    case 'kill': case 'boss': {
      const f = pickMap(); if (!f) return null;
      const slot = type === 'boss' ? 4 : Math.floor(r() * 4), m = mapOf(f.tier, f.layer), name = MONSTER_NAMES[f.tier - 1]?.[slot] ?? '妖兽';
      q.key = `k:m${f.tier}${slot + 1}@${m.id}`; q.need = Math.max(type === 'boss' ? 1 : 2, Math.round(f.kills / 5 * mult * (type === 'boss' ? .6 : 1)));
      Object.assign(q, {map: m.id, tier: f.tier, layer: f.layer, kind: `m${f.tier}${slot + 1}`, icon: `mon:m${f.tier}${slot + 1}`,
        title: `${type === 'boss' ? '讨伐' : '斩'}${name}`, desc: `于【${m.name}】${type === 'boss' ? '讨伐' : '斩杀'}${name} ×${q.need}`}); break;
    }
    case 'killAny': {
      const f = pickMap(); if (!f) return null; const m = mapOf(f.tier, f.layer);
      q.key = `kmap:${m.id}`; q.need = Math.max(5, Math.round(f.kills * mult));
      Object.assign(q, {map: m.id, tier: f.tier, layer: f.layer, icon: `zone:${m.zoneId}`, title: '清剿妖兽', desc: `于【${m.name}】斩杀妖兽 ×${q.need}`}); break;
    }
    case 'clear': {
      const full = fc.filter(f => !f.low && f.kills >= f.cap); if (!full.length) return null;
      const f = full[Math.floor(r() * full.length)], m = mapOf(f.tier, f.layer);
      Object.assign(q, {key: `clear:${m.id}`, need: 1, map: m.id, tier: f.tier, layer: f.layer, icon: `zone:${m.zoneId}`, title: '清场', desc: `在【${m.name}】打满一场（击杀达到上限）`}); break;
    }
    case 'herb': {
      const n = [4, 6, 10, 2][g] * (cat === 'w' ? 5 : 1), year = g === 3 ? 1000 : 100, hb = g >= 2 ? band : null;
      const bandHerbs = [...catalog.herbs.values()].filter(h => h.band === Math.min(band, 6));
      const named = g === 2 && bandHerbs.length ? bandHerbs[Math.floor(r() * bandHerbs.length)].name : null;
      Object.assign(q, {deliver: 'herb', need: n, year, band: named ? null : hb, herbName: named, icon: named ? `herb:${bandHerbs.find(h => h.name === named).id}` : 'art:stage_seedling',
        title: '求购灵草', desc: `交付${year >= 1000 ? '千年' : '百年以上'}${named ?? (hb != null ? `${hb + 1}段` : '')}灵草 ×${n}`}); break;
    }
    case 'pill': {
      const learned = (state.unlockedRecipes ?? []).map(id => catalog.recipes.get(id)).filter(x => x && ['cultivation', 'recovery'].includes(catalog.pills.get(x.pillId)?.kind));
      if (!learned.length) return null; const rc = learned[Math.floor(r() * learned.length)], pill = catalog.pills.get(rc.pillId);
      Object.assign(q, {deliver: 'pill', need: [1, 1, 2, 3][g], pillId: pill.id, icon: `pill:${pill.id}`, title: '求丹', desc: `交付【${pill.name}】×${[1, 1, 2, 3][g]}`}); break;
    }
    case 'craft': Object.assign(q, {key: 'craft', need: cat === 'w' ? 10 : [1, 2, 3, 4][g], icon: 'art:furnace_idle', title: '开炉炼丹'}); q.desc = `炼成丹药 ×${q.need}`; break;
    case 'furnace': Object.assign(q, {key: 'furnace', need: [1, 2, 3, 4][g], icon: 'art:furnace_fire', title: '丹房开炉'}); q.desc = `开炉 ×${q.need}`; break;
    case 'care': Object.assign(q, {key: 'care', need: [4, 6, 10, 15][g], icon: 'art:bubble_water', title: '照料灵田'}); q.desc = `完成照料（浇水 / 除虫 / 施肥）×${q.need}`; break;
    case 'harvest': Object.assign(q, {key: 'harvest', need: cat === 'w' ? 20 : [2, 3, 5, 8][g], icon: 'art:harvest_burst', title: '收获灵草'}); q.desc = `收获灵田 ×${q.need}`; break;
    case 'sell': Object.assign(q, {key: 'sell', need: [10, 15, 25, 40][g], icon: 'art:icon_stone', title: '坊市售草'}); q.desc = `在坊市卖出灵草 ×${q.need}`; break;
    case 'dispatch': if (!Object.keys(state.disciples ?? {}).length) return null; Object.assign(q, {key: 'dispatch', need: [1, 1, 2, 2][g], icon: 'art:icon_dispatch', title: '派遣弟子'}); q.desc = `派遣弟子外出 ×${q.need}`; break;
    case 'enhance': if (!Object.keys(state.ring?.worn ?? {}).length) return null; Object.assign(q, {key: 'enhance', need: [1, 1, 2, 2][g], icon: 'art:icon_enhance_stone', title: '强化装备'}); q.desc = `强化装备 ×${q.need}（成败都算）`; break;
    case 'breakthrough': Object.assign(q, {key: 'bt', need: [1, 1, 2, 2][g], icon: 'art:qi_ring', title: '破境'}); q.desc = `突破成功 ×${q.need}`; break;
    default: return null;
  }
  if (q.key) q.base = cnt(state, q.key);
  // 赏金
  const p = P(band);
  if (cat === 'w') q.reward = {stones: config.weekly.stonesP * p, tokens: config.weekly.tokens, pages: config.weekly.pages};
  else {
    const m = cat === 'u' ? config.urgent.mult : 1;
    q.reward = {stones: config.rewardStonesP[g] * p * m, tokens: config.rewardTokens[g] * m};
    if (g === 1) q.reward.seeds = 2;
    if (g === 2) r() < .5 ? q.reward.enhance = 3 : q.reward.pages = 2;
    if (g === 3) Object.assign(q.reward, {pages: 3, enhance: 3});
  }
  return q;
}

const DAILY_TYPES = [['kill', 4], ['killAny', 1], ['boss', 1], ['clear', 1], ['herb', 2], ['pill', 1], ['craft', 1], ['furnace', 1], ['care', 1], ['harvest', 1], ['sell', 1], ['dispatch', 1], ['enhance', 1], ['breakthrough', 1]];
const WEEKLY_TYPES = ['kill', 'killAny', 'craft', 'harvest', 'herb'];
function genDaily(state, catalog, r, slot, ctx, used) {
  for (let tries = 0; tries < 40; tries++) {
    const g = pickW(r, config.gradeWeights), [type] = DAILY_TYPES[pickW(r, DAILY_TYPES.map(t => t[1]))];
    if ((used[type] ?? 0) >= (type === 'kill' ? 2 : 1)) continue;
    if (type === 'clear' && g < 2) continue;
    const q = makeQuest(state, catalog, r, 'd', g, type, ctx); if (!q) continue;
    used[type] = (used[type] ?? 0) + 1; q.id = `d${ctx.day}-${slot}-${ctx.rev ?? 0}`; return q;
  }
  return null;
}

// 每次操作前调用：跨日 / 跨周生成新悬赏，急报到点出现
export function ensureQuests(state, catalog, now) {
  if (!state.qseed) state.qseed = (Math.floor(Math.random() * 2 ** 31) ^ now) >>> 0;
  const Q = state.quests ??= {tokens: 0, streak: 0};
  const day = serverDay(now), week = weekOfDay(day);
  let fc = null; const ctx = () => ({day, fc: fc ??= mapForecast(state, catalog)});
  if (Q.day !== day) {
    // 昨天全勤 → 连击 +1；断了清零
    if (Q.fullDay !== day - 1) Q.streak = 0;   // 昨天没全勤，连击清零
    const r = rng(state.qseed ^ day * 2654435761), c = ctx(), used = {};
    Q.day = day; Q.refreshes = 0; Q.chest = false;
    Q.daily = Array.from({length: config.dailyCount}, (_, i) => genDaily(state, catalog, r, i, c, used)).filter(Boolean);
    // 急报：全服同一时段（按日子算），出现时才给目标
    const ur = rng(day * 40503 + 7), span = config.urgent.windowEndHour - config.urgent.windowStartHour - config.urgent.hours;
    Q.urgentPlan = Array.from({length: config.urgent.perDay}, (_, i) => dayStartMs(day) + (config.urgent.windowStartHour + span * (i + ur()) / config.urgent.perDay) * HOUR).map(Math.round);
    Q.urgent = [];
  }
  if (Q.week !== week) {
    const r = rng(state.qseed ^ week * 97 + 13), c = ctx(), types = [...WEEKLY_TYPES].sort(() => r() - .5);
    Q.week = week; Q.weekly = []; Q.shopBought = {};
    for (const t of types) { if (Q.weekly.length >= config.weeklyCount) break; const q = makeQuest(state, catalog, r, 'w', 3, t, c); if (q) { q.id = `w${week}-${Q.weekly.length}`; Q.weekly.push(q); } }
  }
  for (const [i, at] of (Q.urgentPlan ?? []).entries()) {
    if (now < at || now >= at + config.urgent.hours * HOUR || Q.urgent.some(u => u.id === `u${day}-${i}`)) continue;
    const r = rng(state.qseed ^ (day * 31 + i)), q = makeQuest(state, catalog, r, 'u', 1 + Math.floor(r() * 2), 'kill', ctx());
    if (q) { q.id = `u${day}-${i}`; q.expires = at + config.urgent.hours * HOUR; Q.urgent.push(q); }
  }
}

const progress = (state, catalog, q) => q.deliver === 'herb' ? herbHave(state, catalog, q) : q.deliver === 'pill' ? state.pills?.[q.pillId] ?? 0 : cnt(state, q.key) - (q.base ?? 0);
export function questView(state, catalog, now) {
  const Q = state.quests; if (!Q) return null;
  const v = q => { const have = Math.min(q.need, Math.max(0, progress(state, catalog, q))), expired = q.expires && now >= q.expires && !q.claimed;
    return {...q, base: undefined, key: undefined, have, done: have >= q.need, expired}; };
  const daily = (Q.daily ?? []).map(v), p = P(Math.floor((state.realm ?? 0) / 3));
  return {daily, weekly: (Q.weekly ?? []).map(v), urgent: (Q.urgent ?? []).filter(u => !u.claimed || now < u.expires + HOUR).map(v),
    urgentNext: (Q.urgentPlan ?? []).find(at => at > now) ?? null, tokens: Q.tokens ?? 0, streak: Q.streak ?? 0,
    streakPct: Math.min(config.streakPctMax, config.streakPctPerDay * (Q.streak ?? 0)), chest: !!Q.chest, chestReward: {stones: config.chest.stonesP * p, tokens: config.chest.tokens},
    refreshCost: (config.refreshCostP[Q.refreshes ?? 0] ?? null) == null ? null : config.refreshCostP[Q.refreshes ?? 0] * p,
    claimable: [...daily, ...(Q.weekly ?? []).map(v), ...(Q.urgent ?? []).map(v)].filter(q => q.done && !q.claimed && !q.expired).length,
    shop: config.shop.map(s => ({...s, bought: Q.shopBought?.[s.id] ?? 0})), gradeNames: config.gradeNames};
}

function grant(state, catalog, rw, now, pageId, pct = 0) {
  const got = [];
  if (rw.stones) { const n = Math.round(rw.stones * (1 + pct / 100)); creditIncome(state, n, now); got.push(`灵石 ${n}${pct ? `（连击 +${pct}%）` : ''}`); }
  if (rw.tokens) { state.quests.tokens = (state.quests.tokens ?? 0) + rw.tokens; got.push(`悬赏令牌 ${rw.tokens}`); }
  const tier = Math.min(7, Math.floor((state.realm ?? 0) / 3) + 1);
  if (rw.seeds) { state.seeds ??= {}; state.seeds[tier] = (state.seeds[tier] ?? 0) + rw.seeds; got.push(`${tier}段种子 ×${rw.seeds}`); }
  const stone = catalog.equipmentMaterials?.enhancementStone;
  if (rw.enhance && stone && catalog.items.has(stone)) { addStack(state, catalog, stone, rw.enhance); got.push(`强化石 ×${rw.enhance}`); }
  if (rw.pages && pageId && catalog.items.has(pageId)) { addStack(state, catalog, pageId, rw.pages); got.push(`功法残页 ×${rw.pages}`); }
  return got;
}

export function claimQuest(state, catalog, questId, now, pageId) {
  const Q = state.quests; if (!Q) throw fail('悬赏阁还没开张');
  const q = [...(Q.daily ?? []), ...(Q.weekly ?? []), ...(Q.urgent ?? [])].find(x => x.id === questId);
  if (!q) throw fail('没有这张悬赏');
  if (q.claimed) throw fail('这张悬赏已经交过了');
  if (q.expires && now >= q.expires) throw fail('急报已经过时');
  const have = progress(state, catalog, q);
  if (have < q.need) throw fail(`还差 ${q.need - Math.max(0, have)}`);
  if (q.deliver === 'herb') {   // 先扣年份低、品质低的
    let left = q.need; const ks = herbKeys(state, catalog, q).sort(([a], [b]) => JSON.parse(a)[1] - JSON.parse(b)[1] || '凡灵仙神道'.indexOf(JSON.parse(a)[2]) - '凡灵仙神道'.indexOf(JSON.parse(b)[2]));
    for (const [k, n] of ks) { const t = Math.min(n, left); state.herbs[k] -= t; if (!state.herbs[k]) delete state.herbs[k]; left -= t; if (!left) break; }
  }
  if (q.deliver === 'pill') { state.pills[q.pillId] -= q.need; if (!state.pills[q.pillId]) delete state.pills[q.pillId]; }
  q.claimed = true;
  const pct = q.cat === 'd' ? Math.min(config.streakPctMax, config.streakPctPerDay * (Q.streak ?? 0)) : 0;
  const got = grant(state, catalog, q.reward, now, pageId, pct);
  let extra = '';
  if (q.cat === 'd' && !Q.chest && Q.daily.length >= config.dailyCount && Q.daily.every(x => x.claimed)) {   // 全勤宝箱
    Q.chest = true; Q.fullDay = Q.day; Q.streak = (Q.streak ?? 0) + 1;
    const p = P(Math.floor((state.realm ?? 0) / 3));
    extra = '；全勤宝箱：' + grant(state, catalog, {stones: config.chest.stonesP * p, tokens: config.chest.tokens}, now, pageId).join('、') + `；连续全勤 ${Q.streak} 天`;
  }
  return {message: `交令「${q.title}」：` + got.join('、') + extra, urgent: q.cat === 'u' ? q : null};
}

export function refreshQuest(state, catalog, questId, now) {
  const Q = state.quests, i = (Q?.daily ?? []).findIndex(x => x.id === questId);
  if (i < 0) throw fail('只有每日悬赏可以换');
  if (Q.daily[i].claimed) throw fail('已交令的不能换');
  const costP = config.refreshCostP[Q.refreshes ?? 0];
  if (costP == null) throw fail('今天换悬赏的次数用完了');
  const cost = costP * P(Math.floor((state.realm ?? 0) / 3));
  if ((state.spiritStones ?? 0) < cost) throw fail('灵石不足');
  state.spiritStones -= cost; Q.refreshes = (Q.refreshes ?? 0) + 1;
  const used = {}; for (const [j, x] of Q.daily.entries()) if (j !== i) used[x.type] = (used[x.type] ?? 0) + 1;
  const r = rng(state.qseed ^ (Q.day * 131 + Q.refreshes * 7919));
  const q = genDaily(state, catalog, r, i, {day: Q.day, fc: mapForecast(state, catalog), rev: Q.refreshes}, used);
  if (!q) throw fail('暂时没有新的悬赏');
  Q.daily[i] = q;
  return cost ? `花费 ${cost} 灵石，换来新悬赏「${q.title}」` : `换来新悬赏「${q.title}」`;
}

export function buyQuestShop(state, catalog, offerId, pageId) {
  const Q = state.quests, o = config.shop.find(s => s.id === offerId);
  if (!Q || !o) throw fail('没有这件货');
  if ((Q.shopBought?.[o.id] ?? 0) >= o.weeklyLimit) throw fail('本周已买完');
  if ((Q.tokens ?? 0) < o.tokens) throw fail('悬赏令牌不够');
  const tier = Math.min(7, Math.floor((state.realm ?? 0) / 3) + 1);
  if (o.id === 'seeds') { state.seeds ??= {}; state.seeds[tier] = (state.seeds[tier] ?? 0) + 5; }
  else if (o.id === 'stones' || o.id === 'pages') {
    const id = o.id === 'stones' ? catalog.equipmentMaterials?.enhancementStone : pageId;
    if (!id || !catalog.items.has(id)) throw fail('这件货暂时缺货');
    addStack(state, catalog, id, o.id === 'stones' ? 5 : 10);
  } else if (o.id === 'realmPill') {
    const target = (state.realm ?? 0) + 1; if (target >= realmNames.length) throw fail('已到最高境界');
    const id = realmPillId(target, 1); state.pills ??= {}; state.pills[id] = (state.pills[id] ?? 0) + 1;
  }
  Q.tokens -= o.tokens; Q.shopBought = {...(Q.shopBought ?? {}), [o.id]: (Q.shopBought?.[o.id] ?? 0) + 1};
  return `用 ${o.tokens} 枚悬赏令牌换得：${o.name}`;
}
