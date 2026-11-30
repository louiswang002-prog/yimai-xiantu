import { HOUR } from './rules.mjs';
import recipesFile from './muse-baseline/3-recipes.json' with {type:'json'};
import config from './w03/alchemy.json' with {type:'json'};

// 年份与品质的顺序：前低后高。年份查表用中文档名（recipes.json success_rate.by_lowest_year 的键）。
export const herbYears = Object.freeze([100, 1000, 10000]);
export const yearNames = Object.freeze(new Map([[100,'百年'],[1000,'千年'],[10000,'万年']]));
export const herbQualities = Object.freeze(['凡','灵','仙','神','道']);

// 修为丹折吐纳小时（总策划 §4.4 建议值；W-03 未改动，沿用原实现）。
const breathingHours = new Map([['下品', .5], ['中品', 1], ['极品', 2]]);

const furnaceThresholds = recipesFile._meta?.furnace?.threshold_hours;
const requireData = (ok, field) => { if (!ok) throw new Error('W-03 炼丹配置缺失或无效：' + field); };
requireData(Array.isArray(furnaceThresholds) && furnaceThresholds[0] === 0 &&
  furnaceThresholds.every((h, i, all) => Number.isFinite(h) && (i === 0 || h > all[i - 1])), '丹炉等级阈值');
requireData(Array.isArray(config.starterRecipes) && Number.isSafeInteger(config.queueMax) && config.queueMax >= 1 &&
  Number.isFinite(config.successCapPercent) && config.successCapPercent > 0 && config.successCapPercent <= 100 &&
  Number.isFinite(config.furnaceBonusPerLevelPercent) && config.furnaceBonusPerLevelPercent >= 0 &&
  (config.firstFurnaceMinutes === null || (Number.isFinite(config.firstFurnaceMinutes) && config.firstFurnaceMinutes > 0)) &&
  Array.isArray(config.collectibleOnly), 'w03/alchemy.json');

export const alchemyConfig = Object.freeze(config);
export const furnaceMaxLevel = furnaceThresholds.length;

export function pillBreathingMs(grade) {
  const hours = breathingHours.get(grade);
  if (hours === undefined) throw new RangeError('无效丹药品级');
  return hours * HOUR;
}

// 丹炉等级 1–10：累计有效炼丹时长（成功、失败都计）达到阈值即升级。
export function furnaceLevel(completedMs) {
  if (!Number.isFinite(completedMs) || completedMs < 0) throw new RangeError('无效累计炉时');
  let level = 1;
  for (const [i, hours] of furnaceThresholds.entries()) if (completedMs >= hours * HOUR) level = i + 1;
  return level;
}

// 单张丹方在给定最低年份、最低品质、丹炉等级下的炉时、成功率与出丹数，数值全部读丹方配置。
export function recipeTerms(recipe, { minimumYear, minimumQuality, level }) {
  const chanceTable = recipe?.success_rate?.by_lowest_year;
  const outputTable = config.outputTableOverride ?? recipe?.output_qty?.table;
  const yearName = yearNames.get(minimumYear);
  const base = chanceTable?.[yearName];
  const yieldCount = outputTable?.[minimumQuality];
  if (!yearName || !Number.isFinite(base) || !Number.isSafeInteger(yieldCount) || yieldCount < 1 ||
      !Number.isFinite(recipe.alchemy_time_hours) || recipe.alchemy_time_hours <= 0 ||
      !Number.isInteger(level) || level < 1 || level > furnaceMaxLevel) {
    throw new RangeError('无效炼丹参数');
  }
  return {
    durationMs: recipe.alchemy_time_hours * HOUR,
    successPercent: Math.min(config.successCapPercent, base + config.furnaceBonusPerLevelPercent * level),
    yieldCount,
  };
}
