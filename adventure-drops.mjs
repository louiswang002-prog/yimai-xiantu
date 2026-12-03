// W-04 历练掉落：开场时按计划击杀数逐杀预掷（退出或战败只发放已完成击杀之前的部分），
// 这样排队场、离线结算和状态预览看到的是同一份结果。概率出处见 w04/adventure.json。
import {ring,addStack,affixCap} from './inventory.mjs';
import {adventureConfig as config} from './adventure-rules.mjs';

const gradeCdf = config.gear.gradeWeights.reduce((list,weight)=>[...list,(list.at(-1) ?? 0)+weight],[]);
const pick = (list,random) => list[Math.floor(random()*list.length)];
const hit = (chance,random) => chance > 0 && random() < chance;

// 丹方掉落先进储物戒（state.recipeScrolls：丹方 id → 张数），玩家"使用"才学会；已学会的多余丹方可分解成炼丹进度（recipe-scroll.mjs）。
// 掉落池仍只出"没学会、手里也没有"的；某段的池子空了（都有了），这一格掉落改出一张已有的（只能分解），不再落空。
function recipePools(state,catalog,tier) {
  const owned = new Set([...(state.unlockedRecipes ?? []), ...Object.keys(state.recipeScrolls ?? {}).filter(id => state.recipeScrolls[id] > 0)]);
  for (const run of [state.adventure, ...(state.adventureQueue ?? [])]) {
    for (const event of run?.events ?? []) for (const id of event.recipes ?? []) owned.add(id);
  }
  const normal = [], epic = [], allNormal = [], allEpic = [];
  for (const recipe of catalog.recipes.values()) {
    if (recipe.tier > tier) continue;
    const isEpic = catalog.pills.get(recipe.pillId)?.grade === '极品';
    (isEpic ? allEpic : allNormal).push(recipe.id);
    if (!owned.has(recipe.id)) (isEpic ? epic : normal).push(recipe.id);
  }
  return {normal,epic,allNormal,allEpic};
}

export function rollLoot(state,catalog,plan,random) {
  // d：按层打折（FINAL5 规则 B）——种子、残页、丹方、碎片、收藏丹乘 d，装备乘 √d，强化石、妖材不乘
  const zone = plan.zone, band = plan.tier - 1, low = plan.low ? config.lowBandMult : 1, d = plan.d ?? 1, sd = Math.sqrt(d);
  const events = [];
  const pools = recipePools(state,catalog,plan.tier);
  const fragmentTiers = config.fragments.tierStartBands.filter(start => start <= band).length;
  const missingPills = band >= config.dropOnlyPills.minBand ?
    config.dropOnlyPills.ids.filter(id => !(state.pills?.[id] > 0)) : [];
  const take = (pool,chance,all) => {
    if (!pool.length) return all?.length && hit(chance,random) ? all[Math.floor(random()*all.length)] : null;   // 都有了：出一张重复的
    if (!hit(chance,random)) return null;
    return pool.splice(Math.floor(random()*pool.length),1)[0];
  };
  for (let k = 0; k < plan.kills; k++) {
    const event = {k};
    if (hit(config.seedRate[band] * zone.seedMult * d,random)) {
      let seeds = 0;
      for (let i = 0; i < config.seedsPerDrop; i++) if (random() < low) seeds++;
      if (seeds) event.seeds = seeds;
    }
    if (hit(zone.page * config.pageMult * low * d,random)) event.pages = 1;
    // 强化石按段打折（FINAL5：1 / 1 / 1 / 0.6 / 0.3 / 0.15 / 0.1），每次掉的块数不变
    if (hit(zone.enhanceStone * low * (config.enhanceStoneBandMult?.[band] ?? 1),random)) event.enhanceStones = Math.floor(config.enhanceStonesPerDrop) + (random() < config.enhanceStonesPerDrop % 1 ? 1 : 0);
    if (hit(zone.material,random)) event.materials = 1;
    if (fragmentTiers && hit(config.fragments.rate * zone.fragmentMult * low * d,random)) {
      event.fragment = [Math.floor(random()*fragmentTiers),Math.floor(random()*config.fragments.manualsPerTier),
        Math.floor(random()*config.fragments.slots)].join('-');
    }
    if (hit(zone.equipment * low * sd,random)) {
      const roll = random();
      // FINAL9：装备品质按模式（普通 / 困难 / 地狱各一张表）；旧图仍按 gear.gradeWeights
      const cdf = plan.gradeWeights ? plan.gradeWeights.reduce((list,w)=>[...list,(list.at(-1) ?? 0)+w],[]) : gradeCdf;
      event.gear = {tier: random() < config.gear.sameTierChance ? band + 1 : Math.max(band,1),
        slot: pick(config.gear.slots,random), grade: Math.max(0, cdf.findIndex(limit => roll < limit))};
    }
    const recipes = [take(pools.normal,zone.recipe * low * d,pools.allNormal),take(pools.epic,zone.epicRecipe * low * d,pools.allEpic)].filter(Boolean);
    if (recipes.length) event.recipes = recipes;
    const pill = take(missingPills,config.dropOnlyPills.rate * d);
    if (pill) event.pill = pill;
    if (Object.keys(event).length > 1) events.push(event);
  }
  return events;
}

// from：从第几杀开始发（之前的已在战斗中即时发过）；pity：是否做本场结束时的极品保底（只有结算时做）
export function grantLoot(state,catalog,run,kills,pageId,{from = 0, pity: doPity = true} = {}) {
  const result = {stones:0,chest:false,seeds:0,manualPages:0,enhanceStones:0,materials:0,fragments:[],recipes:[],equipment:[],pills:[]};
  const loot = state.loot ??= {};
  const scrolls = state.recipeScrolls ??= {};
  const stone = catalog.equipmentMaterials?.enhancementStone;
  for (const event of run.events ?? []) {
    if (event.k < from) continue;
    if (event.k >= kills) break;
    if (event.chest) { result.chest = true; result.stones += event.stones ?? 0;
      if (run.chestKey) { const day = run.chestDayNo ?? null; state.chestDay ??= {day, keys:[]}; if (state.chestDay.day !== day) state.chestDay = {day, keys:[]}; if (!state.chestDay.keys.includes(run.chestKey)) state.chestDay.keys.push(run.chestKey); } }
    result.seeds += event.seeds ?? 0;
    result.manualPages += event.pages ?? 0;
    result.enhanceStones += event.enhanceStones ?? 0;
    result.materials += event.materials ?? 0;
    if (event.fragment) {
      loot.fragments ??= {};
      loot.fragments[event.fragment] = (loot.fragments[event.fragment] ?? 0) + 1;
      result.fragments.push(event.fragment);
    }
    for (const id of event.recipes ?? []) {
      if (!catalog.recipes.has(id)) continue;
      scrolls[id] = (scrolls[id] ?? 0) + 1;   // 进储物戒，使用后才学会
      result.recipes.push(id);
    }
    if (event.pill) {
      state.pills ??= {};
      state.pills[event.pill] = (state.pills[event.pill] ?? 0) + 1;
      result.pills.push(event.pill);
    }
    if (event.gear) {
      const {tier,slot,grade} = event.gear;
      const definition = [...(catalog.equipment?.values() ?? [])].find(row => row.slot === slot && row.tier === tier);
      if (definition) {
        const gear = ring(state).gear;
        const id = 'adventure-' + run.serial + '-' + event.k + (event.chest ? 'c' : '');
        if (Object.hasOwn(gear,id)) throw new Error('历练装备奖励编号重复');
        // 词条按模拟口径：上限 × [50%,100%]；用奖励编号推一个固定值，不额外消耗随机数（保证同一场历练结果可复现）
        const u = ((run.serial ?? 0) * 0.7548776662 + event.k * 0.5698402910) % 1;
        gear[id] = {definitionId:definition.id,grade,...(catalog.equipmentMaterials?.affixCaps ? {affix:affixCap(catalog,grade)*(.5+.5*u)} : {})};
        result.equipment.push(id);
      } else {
        (loot.gear ??= []).push({tier,slot,grade});
        result.equipment.push(slot + '-' + tier + '-' + grade);
      }
    }
  }
  if (result.seeds) state.seeds[run.tier] = (state.seeds[run.tier] ?? 0) + result.seeds;
  if (result.manualPages) {
    if (pageId && catalog.items.has(pageId)) addStack(state,catalog,pageId,result.manualPages);
    else loot.manualPages = (loot.manualPages ?? 0) + result.manualPages;
  }
  if (result.enhanceStones) {
    if (stone && catalog.items.has(stone)) addStack(state,catalog,stone,result.enhanceStones);
    else loot.enhanceStones = (loot.enhanceStones ?? 0) + result.enhanceStones;
  }
  if (result.materials) {
    loot.materials ??= {};
    loot.materials[run.tier] = (loot.materials[run.tier] ?? 0) + result.materials;
  }
  // 极品丹方保底（Muse 第 10 批 P3，epicPity.kills）：本场没得极品丹方就累加实际击杀数，够数后从未得的同段及以下极品丹方里给一张并清零；
  // 本场得了任意极品丹方即清零；池空时不给，计数停在上限
  const pity = config.epicPity;
  if (doPity && pity?.kills > 0) {
    const isEpic = id => catalog.pills.get(catalog.recipes.get(id)?.pillId)?.grade === '极品';
    if (result.recipes.some(isEpic)) state.epicPity = 0;
    else {
      let count = (state.epicPity ?? 0) + Math.max(0,kills) * (run.d ?? 1);   // 有效击杀：每杀计 d
      if (count >= pity.kills) {
        const pool = recipePools(state,catalog,run.tier).epic;
        if (pool.length) {
          const id = pool[(run.serial ?? 0) % pool.length];
          scrolls[id] = (scrolls[id] ?? 0) + 1;
          result.recipes.push(id);
          result.pity = id;
          count = 0;
        } else count = pity.kills;
      }
      state.epicPity = count;
    }
  }
  return result;
}
