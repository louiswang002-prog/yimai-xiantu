import {codexBonus, codexChapter} from './codex6.mjs';
import museHerbs from './muse-baseline/2-herbs.json' with {type:'json'};
import rules from './w02/herbs.json' with {type:'json'};

const HOUR = 60 * 60 * 1000;
const HOURS_PER_DAY = 24;
const count = value => Number.isSafeInteger(value) && value >= 0;
const source = museHerbs._meta?.shared_rules;
const growth = rules.growthHoursByTier ?? source?.growth_base_hours_by_band;   // w02 覆盖（Louis 2026-12-01）
const probability = value => Number.isFinite(value) && value >= 0 && value <= 1;
export const seedChoice = rules.seedChoice ?? 'random';
const requireData = (ok, field) => {
  if (!ok) throw new Error('W-02 配置缺失或无效：' + field);
};

requireData(Array.isArray(growth) && growth.length > 0 &&
  growth.length === rules.maintenance.dailyPerPlotByTier.length &&
  growth.every(hours => Number.isFinite(hours) && hours > 0), '段位生长时间');
requireData(Array.isArray(rules.years) && rules.years.length > 0, '年份档位');
const years = rules.years.map(row => Object.freeze({...row, probability:source?.year_mutation?.[row.key]}));
requireData(years.every(row => probability(row.probability) && count(row.year) &&
  Number.isFinite(row.growthMultiplier) && row.growthMultiplier > 0) &&
  Math.abs(years.reduce((sum, row) => sum + row.probability, 0) - 1) <= Number.EPSILON, '年份变异');
requireData(['player','random'].includes(seedChoice), '播种选种 seedChoice');
requireData(probability(rules.harvestFate.chance) && probability(rules.harvestFate.doubleYieldChance) &&
  count(rules.harvestFate.yieldMultiplier) && count(rules.harvestFate.qualitySteps), '机缘变异');
requireData(rules.plotsByRealm.length > 0 &&
  rules.plotsByRealm.every((plots, index, all) => count(plots) && plots > (all[index - 1] ?? 0)) &&
  rules.fieldLevelThresholds.every((threshold, index, all) =>
    count(threshold) && threshold > (all[index - 1] ?? 0)), '地块解锁和灵田等级');
const fieldEffects = rules.fieldLevelEffects;
requireData(fieldEffects?.maxLevel === rules.fieldLevelThresholds.length + 1 &&
  probability(fieldEffects.growthSpeedPerLevel) && probability(fieldEffects.yieldBonusPerLevel) &&
  probability(fieldEffects.maintenanceDiscountPerLevel * (fieldEffects.maxLevel - 1)) &&
  probability(fieldEffects.maintenanceDiscountPerLevel), '灵田等级效果');
requireData(count(rules.seedsPerPlot) && rules.seedsPerPlot > 0 &&
  count(rules.yieldPerSeed) && rules.yieldPerSeed > 0 && count(rules.inventory.perSpeciesLimit) &&
  rules.maintenance.dailyPerPlotByTier.every(count), '播种、产量、仓储和养护费');
const quality = rules.quality;
requireData(count(quality.baseScore) && count(quality.growthScoreCap) &&
  Object.values(quality.careBonus ?? {}).every(count) &&
  quality.levels[0]?.minimumScore === 0 &&
  quality.levels.every(level => typeof level.name === 'string' && count(level.minimumScore) &&
    (!Object.hasOwn(level,'chance') || probability(level.chance))), '灵草品质');

export const fieldBaseHours = tier => growth[tier - 1];
export const maxFieldPlots = rules.plotsByRealm.at(-1);
export const seedsPerPlot = rules.seedsPerPlot;
export const fieldYieldPerSeed = rules.yieldPerSeed;

export function unlockedPlots(realm) {
  if (!count(realm)) throw new Error('境界无效');
  return rules.plotsByRealm[realm] ?? maxFieldPlots;
}

export function sampleHerbYear(draw) {
  if (!Number.isFinite(draw) || draw < 0 || draw >= 1) throw new RangeError('年份抽样超界');
  let cumulative = 0;
  for (const row of years) {
    cumulative += row.probability;
    if (draw < cumulative) return row;
  }
  return years.at(-1);
}

export function fieldProgress(state) {
  const harvested = state.fieldHarvested ?? 0;
  const next = rules.fieldLevelThresholds.findIndex(threshold => harvested < threshold);
  return next === -1
    ? {level:fieldEffects.maxLevel, harvested, nextThreshold:null}
    : {level:next + 1, harvested, nextThreshold:rules.fieldLevelThresholds[next]};
}

function getPlot(state, index) {
  if (!count(index) || index >= unlockedPlots(state.realm))
    throw Object.assign(new Error('田块未解锁'), {status:400});
  return state.plots[index];
}

function conflict(message) {
  return Object.assign(new Error(message), {status:409});
}

function pending(code, detail) {
  return conflict(code + ' 规则待确认，' + detail);
}

function configuredPolicy(name, policies, field) {
  if (name === null) return null;
  const policy = Object.hasOwn(policies, name) ? policies[name] : undefined;
  requireData(typeof name === 'string' && typeof policy === 'function', field);
  return policy;
}

function speciesQuantity(herbs, species) {
  const prefix = '[' + JSON.stringify(species) + ',';
  return Object.entries(herbs).reduce((sum, [key, quantity]) =>
    key.startsWith(prefix) ? sum + quantity : sum, 0);
}

function resolveQuality(plot, now, random) {
  const growthScore = Math.min(quality.growthScoreCap, quality.baseScore * (now - plot.plantedAt) / plot.baseMs);
  const score = growthScore + plot.care.reduce((total, kind) => total + quality.careBonus[kind], 0);
  return quality.levels.findLastIndex(level => score >= level.minimumScore &&
    (level.chance === undefined || random() < level.chance));
}

export function createFarmRules({inventory = rules.inventory, maintenance = rules.maintenance,
  overflowPolicies = {}, insufficientFundsPolicies = {}} = {}) {
  const onOverflow = configuredPolicy(inventory.overflowPolicy, {
    ...overflowPolicies,
    暂停({species}) { throw conflict(species + '库存已满'); },
  }, 'U-53');
  const onInsufficientFunds = configuredPolicy(maintenance.insufficientFundsPolicy, {
    ...insufficientFundsPolicies,
    暂停() { throw conflict('灵石不足以支付养护费'); },
  }, 'U-54');

  function plant(state, index, tier, now, yearDraw) {
    if (getPlot(state,index) || !Number.isInteger(tier) || !fieldBaseHours(tier) ||
        !count(state.seeds[tier]) || state.seeds[tier] < seedsPerPlot) throw new Error('无法播种');
    const {year, growthMultiplier} = sampleHerbYear(yearDraw);
    const baseHours = fieldBaseHours(tier);
    const growthHours = baseHours * growthMultiplier;
    const earnedLevels = fieldProgress(state).level - 1;
    const speed = 1 + fieldEffects.growthSpeedPerLevel * earnedLevels;
    const baseFee = maintenance.dailyPerPlotByTier[tier - 1] * Math.ceil(growthHours / HOURS_PER_DAY);
    const fee = baseFee > 0
      ? Math.max(1, Math.floor(baseFee * (1 - fieldEffects.maintenanceDiscountPerLevel * earnedLevels))) : 0;
    if (!count(state.spiritStones)) throw new Error('灵石余额无效');
    let charge = fee;
    if (state.spiritStones < fee) {
      if (!onInsufficientFunds) throw pending('U-54', '灵石不足，播种、种子与余额未变更');
      charge = onInsufficientFunds({state,index,tier,year,fee});
      if (!count(charge) || charge > state.spiritStones || charge > fee) throw new Error('养护费结算无效');
    }
    state.spiritStones -= charge;
    state.seeds[tier] -= seedsPerPlot;
    // 百草录（w11）：生长时间 × grow
    state.plots[index] = {tier,year,plantedAt:now,readyAt:now + growthHours * HOUR / speed * codexBonus(state).grow,
      baseMs:baseHours * HOUR,care:[],maintenancePaid:charge};
  }

  function tend(state, index, kind) {
    const plot = getPlot(state,index);
    if (!plot || !Object.hasOwn(rules.quality.careBonus,kind) || plot.care.includes(kind))
      throw new Error('无法重复打理');
    plot.care.push(kind);
  }

  function collect(state, index, now, species, random) {
    const plot = getPlot(state,index);
    if (!plot || now < plot.readyAt) throw new Error('灵草未成熟或已收获');
    let qualityIndex = resolveQuality(plot,now,random);
    let quantity = fieldYieldPerSeed;
    let fateMutation;
    const fate = rules.harvestFate;
    const cb = codexBonus(state);
    if (random() < fate.chance * cb.fateMult) {   // 运气值放大机缘（w11 fate_mult，最多 ×1.5）
      if (random() < fate.doubleYieldChance) {
        quantity *= fate.yieldMultiplier;
        fateMutation = 'yield';
      } else {
        qualityIndex = Math.min(rules.quality.levels.length - 1, qualityIndex + fate.qualitySteps);
        fateMutation = 'quality';
      }
    }
    const earnedLevels = fieldProgress(state).level - 1;
    if (fateMutation) codexChapter(state, 1);   // 天机录第 1 章：收获变异
    const bonus = quantity * (fieldEffects.yieldBonusPerLevel * earnedLevels + cb.yield - 1);   // 百草录产量加成与灵田等级加成同法（小数部分按概率）
    const guaranteed = Math.floor(bonus);
    const extraChance = bonus - guaranteed;
    quantity += guaranteed;
    if (extraChance > 0 && random() < extraChance) quantity++;
    if (plot.stolen > 0) quantity = Math.max(1, quantity - plot.stolen);   // 被好友偷走的（w10 偷菜，每轮最多 1 次、2–5 株）
    const quality = rules.quality.levels[qualityIndex].name;
    const owned = speciesQuantity(state.herbs,species);
    if (owned + quantity > inventory.perSpeciesLimit) {
      if (!onOverflow) throw pending('U-53', '本次收获将超过单品种库存上限，成熟灵草留在田中');
      const credited = onOverflow({state,species,year:plot.year,quality,quantity,owned,limit:inventory.perSpeciesLimit});
      if (!count(credited) || credited > quantity) throw new Error('灵草库存结算无效');
      quantity = credited;
    }
    const key = JSON.stringify([species,plot.year,quality]);
    state.herbs[key] = (state.herbs[key] ?? 0) + quantity;
    state.fieldHarvested = (state.fieldHarvested ?? 0) + quantity;
    state.plots[index] = null;
    return {species,year:plot.year,quality,quantity,...(fateMutation ? {fateMutation} : {})};
  }

  return {plant,tend,collect};
}

export const {plant,tend,collect} = createFarmRules();
