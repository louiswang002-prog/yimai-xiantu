import {codexBonus, codexChapter} from './codex6.mjs';
import { recipeTerms, furnaceLevel, pillBreathingMs, herbYears, herbQualities, alchemyConfig } from './alchemy-rules.mjs';
import { cultivationRate, BREAKTHROUGH_PILLS } from './rules.mjs';
import species from './species.json' with {type:'json'};

const qualities = herbQualities;
const years = herbYears;
const grades = ['下品','中品','极品'];
const count = n => Number.isSafeInteger(n) && n >= 0;
const reject = message => { throw Object.assign(new Error(message), {status:400}); };

export function validateAlchemy(catalog) {
  for (const herb of catalog.herbs.values()) {
    if (!species[herb.tier - 1]?.includes(herb.name)) throw new Error('灵草名称或段位与 V3.6.2 不符：' + herb.id);
  }
  for (const pill of catalog.pills.values()) {
    if (pill.gift) continue;   // 礼包专用丹（筑基丹）不走炼制配置校验
    if ((pill.kind !== 'pending' || pill.grade !== null) && !grades.includes(pill.grade) ||
        !['cultivation','breakthrough','support','pending','recovery','insight'].includes(pill.kind) ||
        (pill.kind === 'breakthrough' && !BREAKTHROUGH_PILLS.includes(pill.name))) {
      throw new Error('丹药配置无效：' + pill.id);
    }
  }
  for (const recipe of catalog.recipes.values()) {
    const pill = catalog.pills.get(recipe.pillId);
    const ingredients = recipe.ingredients;
    if (!pill || !Number.isInteger(recipe.tier) || recipe.tier < 1 || recipe.tier > 7 ||
        !count(recipe.fireCost) || !Array.isArray(ingredients) || ingredients.length < 2 || ingredients.length > 5) {
      throw new Error('丹方配置无效：' + recipe.id);
    }
    const names = new Set();
    let total = 0;
    for (const line of ingredients) {
      const herb = catalog.herbs.get(line?.herbId);
      if (!herb || herb.tier > recipe.tier || names.has(herb.name) ||
          !count(line.quantity) || line.quantity < 2 || line.quantity > 4) {
        throw new Error('丹方材料无效：' + recipe.id);
      }
      names.add(herb.name);
      total += line.quantity;
    }
    if (total < 5 || total > 12) throw new Error('丹方材料总数无效：' + recipe.id);
    const chance = recipe.success_rate?.by_lowest_year;
    const output = alchemyConfig.outputTableOverride ?? recipe.output_qty?.table;
    if (!chance || !['百年','千年','万年'].every(name => Number.isFinite(chance[name]) && chance[name] > 0 && chance[name] <= 100) ||
        !output || !qualities.every(name => Number.isSafeInteger(output[name]) && output[name] >= 1) ||
        !Number.isFinite(recipe.alchemy_time_hours) || recipe.alchemy_time_hours <= 0) {
      throw new Error('丹方成功率、炉时或出丹表无效：' + recipe.id);
    }
  }
}

// 新角色开局预置的丹方（只取当前配置里存在的）。
export const starterRecipes = catalog =>
  alchemyConfig.starterRecipes.filter(id => catalog.recipes.has(id));

// 旧存档只有单炉字段 furnace，读取时并入排队列表。
function queueOf(state) {
  if (state.furnace) {
    (state.furnaceQueue ??= []).unshift(state.furnace);
    delete state.furnace;
  }
  return state.furnaceQueue ??= [];
}

function stockOf(herbs, name, year) {
  return qualities.reduce((sum, quality) => sum + (herbs[JSON.stringify([name,year,quality])] ?? 0), 0);
}

// 每味药材的年份：玩家可逐味指定；未指定时默认取库存够用的最低年份。系统不会把指定年份自动降档替代。
function resolveYears(state, catalog, recipe, requested) {
  const herbs = state.herbs ?? {};
  return recipe.ingredients.map(({herbId, quantity}) => {
    const name = catalog.herbs.get(herbId).name;
    const options = years.map(year => ({year, available: stockOf(herbs, name, year), enough: stockOf(herbs, name, year) >= quantity}));
    let chosen = typeof requested === 'number' ? requested
      : requested && typeof requested === 'object' ? requested[herbId] : undefined;
    if (chosen !== undefined && !years.includes(chosen)) reject('材料年份无效');
    const fallback = options.find(option => option.enough)?.year ?? null;
    if (chosen === undefined) chosen = fallback;
    return {herbId, name, quantity, options, year: chosen, enough: chosen !== null && options.find(o => o.year === chosen).enough};
  });
}

function plan(state, catalog, recipe, requested) {
  const lines = resolveYears(state, catalog, recipe, requested);
  const herbs = {...(state.herbs ?? {})};
  let minimumQuality = qualities.length - 1;
  let ok = lines.every(line => line.enough);
  if (ok) {
    for (const line of lines) {
      let remaining = line.quantity;
      for (const [index, quality] of qualities.entries()) {
        const key = JSON.stringify([line.name, line.year, quality]);
        const available = herbs[key] ?? 0;
        if (!count(available)) reject('材料库存异常');
        const used = Math.min(available, remaining);
        if (!used) continue;
        minimumQuality = Math.min(minimumQuality, index);
        remaining -= used;
        if (used === available) delete herbs[key];
        else herbs[key] -= used;
        if (!remaining) break;
      }
      if (remaining) ok = false;
    }
  }
  const minimumYear = lines.every(line => line.year !== null) ? Math.min(...lines.map(line => line.year)) : null;
  return {lines, herbs, ok, minimumYear, minimumQuality: qualities[minimumQuality]};
}

function queuedLevel(state, queue) {
  return furnaceLevel((state.furnaceMs ?? 0) + queue.reduce((sum, batch) => sum + batch.durationMs, 0));
}

// 选材界面用：每味药材各年份库存、是否够用、默认选中年份，以及按实际配置药材算出的预计成功率与出丹数。
export function alchemyPreview(state, catalog, recipeId, requested) {
  const recipe = catalog.recipes.get(recipeId);
  if (!recipe) reject('丹方不存在');
  const queue = queueOf(state);
  const draft = plan(state, catalog, recipe, requested);
  const level = queuedLevel(state, queue);
  const terms = draft.ok ? recipeTerms(recipe, {minimumYear: draft.minimumYear, minimumQuality: draft.minimumQuality, level}) : null;
  return {
    recipeId, unlocked: Boolean(state.unlockedRecipes?.includes(recipeId)), fireCost: recipe.fireCost,
    ingredients: draft.lines.map(({herbId, name, quantity, options, year, enough}) => ({herbId, name, quantity, year, enough,
      years: options.map(option => ({...option, disabled: !option.enough}))})),
    ready: draft.ok, minimumYear: draft.minimumYear, minimumQuality: draft.ok ? draft.minimumQuality : null,
    successPercent: terms ? Math.min(98, terms.successPercent + codexBonus(state, catalog).succPp) : null, expectedYield: terms?.yieldCount ?? null,
    durationMs: terms ? (firstFurnace(state, queue) ? alchemyConfig.firstFurnaceMinutes * 60000 : Math.round(terms.durationMs * codexBonus(state, catalog).furnTime)) : null,
    furnaceLevel: level, queueLength: queue.length, queueMax: alchemyConfig.queueMax,
    note: '预计出丹与成功率按实际配置药材计算',
  };
}

// 新号首炉（V3.8 §5.2）：从没开过炉的号才算；旧存档有炉时、炉中批次或丹药库存都不算首炉。
const firstFurnace = (state, queue) => alchemyConfig.firstFurnaceMinutes !== null && !state.firstFurnaceDone &&
  !queue.length && !(state.furnaceMs > 0) && !Object.keys(state.pills ?? {}).length;

export function openFurnace(state, catalog, recipeId, requested, now, random) {
  const recipe = catalog.recipes.get(recipeId);
  if (!recipe || !state.unlockedRecipes?.includes(recipeId)) reject('丹方未取得或正式配置未导入');
  const queue = queueOf(state);
  if (queue.length >= alchemyConfig.queueMax) reject('丹炉排队已满（最多 ' + alchemyConfig.queueMax + ' 炉，含当前炉），请先领取');
  if (!count(state.spiritStones) || state.spiritStones < recipe.fireCost) reject('灵石不足或余额未接入');
  const draft = plan(state, catalog, recipe, requested);
  if (!draft.ok) reject('指定年份的材料不足');
  const pill = catalog.pills.get(recipe.pillId);
  const terms = recipeTerms(recipe, {minimumYear: draft.minimumYear, minimumQuality: draft.minimumQuality,
    level: queuedLevel(state, queue)});
  // 百丹录（w11）：炉时 × furnTime、成功率 + succPp（封顶 98%）、炼丹经验（炉时累计）× alchExp
  const cb = codexBonus(state, catalog);
  let durationMs = Math.round(terms.durationMs * cb.furnTime);
  if (firstFurnace(state, queue)) durationMs = alchemyConfig.firstFurnaceMinutes * 60000;
  terms.successPercent = Math.min(98, terms.successPercent + cb.succPp);
  const startedAt = Math.max(now, queue.at(-1)?.readyAt ?? now);
  const successful = random() * 100 < terms.successPercent;
  state.herbs = draft.herbs;
  state.spiritStones -= recipe.fireCost;   // 火耗在开炉／排队时预扣
  state.firstFurnaceDone = true;
  queue.push({recipeId, pillId: pill.id, startedAt, readyAt: startedAt + durationMs, durationMs,
    successPercent: terms.successPercent, quantity: successful ? terms.yieldCount : 0, exp: cb.alchExp, grade: pill.grade,
    dose: pill.kind === 'cultivation' ? cultivationRate(state.realm, state.vein) * codexBonus(state, catalog).cult * pillBreathingMs(pill.grade) / 1000 : null});
}

function deliver(state, batch) {
  const inventory = state.pills ?? {};
  const balance = (inventory[batch.pillId] ?? 0) + batch.quantity;
  if (!count(balance)) reject('丹药库存异常');
  if (batch.quantity) {
    inventory[batch.pillId] = balance;
    if (Number.isFinite(batch.dose) && batch.dose > 0) {
      const lots = (state.pillDoses ??= {})[batch.pillId] ??= [];
      const tail = lots.at(-1);
      if (tail?.dose === batch.dose) tail.quantity += batch.quantity;
      else lots.push({dose:batch.dose, quantity:batch.quantity});
    }
  }
  state.pills = inventory;
  state.furnaceMs = (state.furnaceMs ?? 0) + batch.durationMs * (batch.exp ?? 1);   // 成功、失败都累计炉时（百丹录加炼丹经验）
  if (batch.quantity && batch.grade === '极品') codexChapter(state, 2);   // 天机录第 2 章：炼丹极品
}

// 领取所有已完成的炉（含离线期间完成的排队炉），按排队顺序结算。
export function claimFurnace(state, now) {
  const queue = queueOf(state);
  const done = [];
  while (queue.length && queue[0].readyAt <= now) done.push(queue.shift());
  if (!done.length) reject('丹炉未完成或已领取');
  for (const batch of done) deliver(state, batch);
  return done.map(batch => batch.quantity ? '炼丹成功，领取 ×' + batch.quantity : '炼丹失败，材料和火耗已消耗').join('；');
}

export function debitPill(state, catalog, pillId, kind, quantity = 1) {
  const pill = catalog.pills.get(pillId);
  const available = state.pills?.[pillId];
  if (!pill || pill.kind !== kind || !count(available) || available < quantity) reject('丹药类别不符或库存不足');
  if (available === quantity) delete state.pills[pillId];
  else state.pills[pillId] -= quantity;
  return pill;
}

export const qiPillRestore=(grade,realm)=>[1600,3200,6400][grades.indexOf(grade)]*Math.max(1,Math.min(10,(realm??0)+2)/5);

export function usePill(state,catalog,pillId,now) {
  const pill = catalog.pills.get(pillId);
  if (pill?.kind==='cultivation') {
    // 自己炼的丹按炼制时记下的药量；邮件、礼包、任务、补偿发的丹没有记录，按服用时的境界现算（与炼制同一公式）
    const lots = state.pillDoses?.[pillId], lot = lots?.[0];
    const tracked = lot && Number.isFinite(lot.dose) && lot.dose > 0 && count(lot.quantity) && lot.quantity > 0;
    const dose = tracked ? lot.dose : cultivationRate(state.realm, state.vein) * codexBonus(state, catalog).cult * pillBreathingMs(pill.grade) / 1000;
    if (!Number.isFinite(dose) || dose <= 0 || !Number.isFinite(state.xp + dose)) reject('该丹药药量无效');
    debitPill(state,catalog,pillId,'cultivation');
    state.xp+=dose;
    if (tracked) { if (--lot.quantity===0) lots.shift(); if (!lots.length) delete state.pillDoses[pillId]; }
    return `已服用${pill.name}，修为 +${Math.round(dose).toLocaleString()}`;
  }
  if (pill?.kind==='recovery') {
    if (state.qi>=2000*state.vein) reject('灵气已满');
    debitPill(state,catalog,pillId,'recovery');
    // FINAL8：回复 = 基础值（下 1600 / 中 3200 / 极 6400）× max(1, 灵脉等级上限 ÷ 5)，灵脉等级上限 = min(10, 大境 + 2)；不给修为
    state.qi=Math.min(2000*state.vein,state.qi+qiPillRestore(pill.grade,state.realm));
    return '已服用回气丹';
  }
  if (pill?.kind==='insight') {
    debitPill(state,catalog,pillId,'insight');
    state.insightUntil=Math.max(now,state.insightUntil??now)+3600000;
    return '已服用悟道丹';
  }
  if (pill && (pill.kind === 'pending' || alchemyConfig.collectibleOnly.includes(pill.id))) reject(alchemyConfig.collectibleMessage);
  reject('该丹药功效未开放，突破丹请在突破时使用');
}

export function furnaceView(state) {
  const queue = state.furnaceQueue ?? (state.furnace ? [state.furnace] : []);
  const level = furnaceLevel(state.furnaceMs ?? 0);
  const first = queue[0];
  return {
    batch: first ? {pillId:first.pillId, readyAt:first.readyAt, startedAt:first.readyAt - first.durationMs} : null,
    queue: queue.map(({recipeId, pillId, startedAt, readyAt, durationMs}) =>
      ({recipeId, pillId, startedAt: startedAt ?? readyAt - durationMs, readyAt})),
    queueMax: alchemyConfig.queueMax, level,
  };
}
