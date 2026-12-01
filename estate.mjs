import {HOUR} from './rules.mjs';
import {creditIncome} from './income.mjs';

const returnByTalent = new Map([['凡骨',50],['灵根',60],['地灵根',75],['天灵根',100]]);
const buildings = ['主殿','山门','庭院','东偏殿','石桥','西偏殿','灵泉','药圃','观星阁','闭关洞','藏宝阁','演武台'];

export function estateView(state) {
  const level = state.estateLevel ?? 1;
  return {level,capacity:level+2,buildings:buildings.slice(0,level+2)};
}

function charge(state,cost) {
  if (!Number.isSafeInteger(state.spiritStones) || state.spiritStones < cost) throw new Error('灵石不足');
  state.spiritStones -= cost;
}

export function upgradeEstate(state) {
  const level = state.estateLevel ?? 1;
  if (level >= Math.min(10,state.realm+2)) throw new Error('已达当前境界营造上限');
  charge(state,2000 * 3 ** (level-1));
  state.estateLevel = level+1;
}

function disciple(state,id) {
  const member = typeof id === 'string' && state.disciples && Object.hasOwn(state.disciples,id) && state.disciples[id];
  if (!member || !returnByTalent.has(member.talent)) throw new Error('弟子不存在或资质未确认');
  return member;
}

// 派遣（Louis 2026-12-01）：每趟 4 小时，每名弟子每天最多 6 趟；一天的总花费和总收获与原来"每天一次"完全相同，
// 只是拆成 6 份：每趟约 1/6。只能一趟一趟派（Louis 2026-12-01：不做连派，让玩家多上线）。
// 拆份用累计取整：第 k 趟累计值 = round(总额 × k / 6)，每满 6 趟正好等于原来一天的值，不多也不少。
export const TRIP_HOURS = 4, TRIPS_PER_DAY = 6;
const share = (base, from, to) => Math.round(base * to / TRIPS_PER_DAY) - Math.round(base * from / TRIPS_PER_DAY);
export function tripsLeft(member, now) {
  const day = Math.floor(now / (24 * HOUR));
  return TRIPS_PER_DAY - (member.tripDay?.day === day ? member.tripDay.used : 0);
}
// 养精蓄锐（Claude 2026-12-01，Louis 授权决定）：弟子在洞府歇得越久，下一趟带回越多——每歇满 4 小时多算一份，最多 3 份；
// 一份 = 原来一天的 1/6，一天合计最多 6 份。常上线的一趟一份；一天只来一次的，这一趟按 3 份算，不至于只拿 1/6。
export const MAX_SHARES_PER_TRIP = 3;
export function nextShares(member, now) {
  const rested = Math.floor(Math.max(0, now - (member.backAt ?? 0)) / (TRIP_HOURS * HOUR));
  return Math.max(1, Math.min(MAX_SHARES_PER_TRIP, rested, tripsLeft(member, now)));
}
export function dispatch(state,id,now,trips = 1) {
  const member = disciple(state,id);
  const day = Math.floor(now / (24 * HOUR));
  if (member.task) throw new Error('已派遣或待领取');
  const left = tripsLeft(member, now);
  if (left <= 0) throw new Error('今日派遣次数已满');
  if (trips !== 1) throw new Error('每次只能派一趟');
  const seeds = Object.values(state.seeds);
  if (!seeds.every(q => Number.isSafeInteger(q) && q >= 0) || seeds.reduce((a,b)=>a+b,0) >= 30) {
    throw new Error('种子已足或库存异常');
  }
  const shares = nextShares(member, now);
  const scale = 4 ** Math.floor(state.realm / 3), p = member.tripPhase ?? 0, q = p + shares;
  charge(state,share(100*scale,p,q));
  member.tripPhase = q % TRIPS_PER_DAY;
  member.tripDay = {day, used:(member.tripDay?.day === day ? member.tripDay.used : 0) + shares};
  member.dispatchDay = day;
  member.task = {readyAt:now+TRIP_HOURS*HOUR, trips:1, shares, coins:share(returnByTalent.get(member.talent)*scale,p,q), seeds:share(2,p,q)};
}

export function claimDispatch(state,id,now) {
  const member = disciple(state,id);
  if (!member.task || now < member.task.readyAt) throw new Error('任务未完成或已领取');
  const seeds = state.seeds[1] ?? 0, add = member.task.seeds ?? 2;   // 老存档的任务按原来的 2 粒
  if (!Number.isSafeInteger(seeds+add) || seeds < 0) throw new Error('种子库存异常');
  creditIncome(state,member.task.coins,now);
  state.seeds[1] = seeds+add;
  member.backAt = now;
  delete member.task;
}

export function recruit(state,now,random) {
  const roster = state.disciples ?? {};
  const count = Object.keys(roster).length;
  const day = Math.floor(now / (24*HOUR));
  if (count >= estateView(state).capacity) throw new Error('门庭人数已满');
  if (day <= (state.recruitDay ?? -1)) throw new Error('今日已招募');
  const roll = random();
  const talent = roll < .5 ? '凡骨' : roll < .8 ? '灵根' : roll < .95 ? '地灵根' : '天灵根';
  const id = 'disciple-' + (count+1);
  if (Object.hasOwn(roster,id)) throw new Error('弟子编号冲突');
  charge(state,1000*(count+1));
  state.disciples = {...roster,[id]:{talent}};
  state.recruitDay = day;
  return talent;
}

// 新界面用：营造、门庭两页要显示的费用与状态（规则同上面各函数，只读不改）
export function estatePanel(state,now) {
  const view = estateView(state), level = view.level, max = Math.min(10,state.realm+2);
  const day = Math.floor(now / (24*HOUR)), roster = state.disciples ?? {}, count = Object.keys(roster).length;
  const scale = 4 ** Math.floor(state.realm / 3);
  const seedTotal = Object.values(state.seeds ?? {}).reduce((a,b)=>a+(Number.isSafeInteger(b) ? b : 0),0);
  return {...view, maxLevel:max, upgradeCost:level >= max ? null : 2000 * 3 ** (level-1),
    recruitCost:count >= view.capacity ? null : 1000*(count+1), recruitedToday:day <= (state.recruitDay ?? -1),
    dispatchCost:100*scale, tripCost:Math.round(100*scale/TRIPS_PER_DAY), tripHours:TRIP_HOURS, tripsPerDay:TRIPS_PER_DAY, seedsFull:seedTotal >= 30,
    disciples:Object.entries(roster).map(([id,m]) => ({id,talent:m.talent,coins:(returnByTalent.get(m.talent) ?? 0)*scale,
      tripCoins:Math.round((returnByTalent.get(m.talent) ?? 0)*scale/TRIPS_PER_DAY), tripsLeft:tripsLeft(m,now), nextShares:m.task ? null : nextShares(m,now),
      task:m.task ?? null, dispatchedToday:tripsLeft(m,now) <= 0}))};
}
