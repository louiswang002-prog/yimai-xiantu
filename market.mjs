import {creditIncome} from './income.mjs';
import species from './species.json' with {type:'json'};

const prices = [10,50,200,750,3000,12000,50000];
export const herbPrices = Object.freeze([...prices]);   // 新界面坊市显示用；每天前 30 株原价，之后 1/10
const tiers = new Map(species.flatMap((group,tier) => group.map(name => [name,tier])));
const dayMs = 86400000;

export function sellHerbs(state,{herb,year,quality,quantity},now) {
  const tier = tiers.get(herb);
  if (tier === undefined || ![100,1000,10000].includes(year) ||
      !['凡','灵','仙','神','道'].includes(quality) || !Number.isSafeInteger(quantity) || quantity <= 0) {
    throw new Error('出售参数无效');
  }
  const key = JSON.stringify([herb,year,quality]);
  const available = state.herbs[key];
  if (!Number.isSafeInteger(available) || available < quantity) throw new Error('灵草库存不足');
  const previous = state.herbSales;
  const day = Math.max(previous?.day ?? 0,Math.floor(now / dayMs));
  const sold = previous?.day === day ? previous.count : 0;
  const fullRate = Math.min(quantity,Math.max(0,30-sold));
  const gain = fullRate * prices[tier] + (quantity-fullRate) * prices[tier] / 10;
  const balance = state.spiritStones;
  if (!Number.isSafeInteger(balance) || balance < 0 || !Number.isSafeInteger(balance + gain)) {
    throw new Error('灵石余额无效或尚未接入');
  }
  creditIncome(state,gain,now);
  if (quantity === available) delete state.herbs[key];
  else state.herbs[key] -= quantity;

  state.herbSales = {day,count:Math.min(30,sold + quantity)};
  return '出售灵草获得灵石 ×' + gain;
}

export function loadSeedOffers(rows = []) {
  if (!Array.isArray(rows)) throw new Error('种子商品表必须为数组');
  const offers = new Map();
  for (const row of rows) {
    if (!row || typeof row.id !== 'string' || !/^[a-zA-Z0-9_-]{1,80}$/.test(row.id) ||
        offers.has(row.id) || !Number.isInteger(row.tier) || row.tier < 1 || row.tier > 7 ||
        !Number.isSafeInteger(row.price) || row.price <= 0 ||
        !Number.isSafeInteger(row.dailyLimit) || row.dailyLimit <= 0) {
      throw new Error('种子商品配置错误');
    }
    offers.set(row.id,structuredClone(row));
  }
  return offers;
}

export function buySeeds(state,offers,offerId,quantity,now) {
  const offer = offers.get(offerId);
  if (!offer || !Number.isSafeInteger(quantity) || quantity <= 0) throw new Error('种子商品未开放或数量无效');
  const previous = state.seedPurchases;
  const day = Math.max(previous?.day ?? 0,Math.floor(now / dayMs));
  const bought = previous?.day === day ? previous.counts : {};
  const total = (Object.hasOwn(bought,offerId) ? bought[offerId] : 0) + quantity;
  if (!Number.isSafeInteger(total) || total > offer.dailyLimit) throw new Error('超过每日限购');
  const cost = offer.price * quantity;
  if (!Number.isSafeInteger(cost) || !Number.isSafeInteger(state.spiritStones) || state.spiritStones < cost) {
    throw new Error('灵石不足');
  }
  const available = state.seeds[offer.tier] ?? 0;
  if (!Number.isSafeInteger(available) || available < 0 || !Number.isSafeInteger(available + quantity)) {
    throw new Error('种子库存异常');
  }
  state.spiritStones -= cost;
  state.seeds[offer.tier] = available + quantity;
  state.seedPurchases = {day,counts:{...bought,[offerId]:total}};
  return '已购买种子 ×' + quantity;
}
