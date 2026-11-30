const rates = [1,1,1,.9,.9,.8,.8,.7,.6,.5];
const recycleBase = [1,2,3,5,8];
const recycleScale = [10,12,15,18,22,26,30];

export function enhancementTerms(tier, currentTier, level) {
  if (!Number.isInteger(tier) || tier < 1 || tier > 7 ||
      !Number.isInteger(currentTier) || currentTier < tier || currentTier > 7 ||
      !Number.isInteger(level) || level < 0 || level >= (tier === currentTier ? 10 : 3)) {
    throw new RangeError('不满足强化条件或已达上限');
  }
  return {
    chance: rates[level],
    stones: 2 * (level + 1),
    cost: 1000 * 2 ** tier * Math.max(level,1),
  };
}

export function recyclingYield(tier, currentTier, grade) {
  if (!recycleScale[tier - 1] || !recycleBase[grade] ||
      !Number.isInteger(currentTier) || currentTier < 1 || currentTier > 7) {
    throw new RangeError('装备回收参数无效');
  }
  return Math.floor(recycleScale[tier - 1] * recycleBase[grade] / (currentTier - tier >= 3 ? 20 : 10));
}
