import config from './w05/offline.json' with {type:'json'};
import field from './w02/herbs.json' with {type:'json'};
import {HOUR, realmNames, sessionGraceMs} from './w01-rules.mjs';
import {adventureConfig, adventureTerms, serverDay} from './adventure-rules.mjs';
import {furnaceView} from './alchemy-service.mjs';
import {adventureView} from './adventure-service.mjs';

const DAY = 24 * HOUR;
const seed = config.seedSupplement;
const gift = config.returnGift;
const reminders = config.reminders;
const positiveInt = value => Number.isSafeInteger(value) && value > 0;
const isHour = value => Number.isInteger(value) && value >= 0 && value < DAY / HOUR;
if (![seed.intervalHours,seed.perInterval,seed.dailyMax,seed.inventoryCap,gift.absenceDays,
  gift.cooldownDays,gift.seeds,gift.entryFeeMultiplier,reminders.dailyMax,config.saveDefaults.life_index].every(positiveInt) ||
  !isHour(reminders.quietFromHour) || !isHour(reminders.quietUntilHour) ||
  typeof reminders.enabledByDefault !== 'boolean' || !Array.isArray(config.saveDefaults.legacy_slots) ||
  field.seedTierByRealm.length !== realmNames.length ||
  !field.seedTierByRealm.every(tier=>positiveInt(tier)&&tier<=adventureConfig.fees.length)) {
  throw Error('W-05 离线配置无效');
}

const conflict = message => Object.assign(new Error(message),{status:409});
const within = (eventAt, from, to) => eventAt > from && eventAt <= to;

function supplementSeeds(state, tier, from, to) {
  const interval = seed.intervalHours * HOUR;
  let total = Object.values(state.seeds).reduce((sum,quantity)=>sum+quantity,0);
  let quantity = 0;
  let day = state.offlineSeedDay;
  for(let at=from+interval;at<=to && total<seed.inventoryCap;at+=interval){
    // An interval ending exactly at midnight belongs to the day it just completed.
    const date = serverDay(at-1);
    if (day?.date!==date) day={date,quantity:0};
    const give = Math.min(seed.perInterval,seed.dailyMax-day.quantity,seed.inventoryCap-total);
    if (!give) continue;
    day.quantity+=give;
    total+=give;
    quantity+=give;
  }
  if (quantity) {
    state.seeds[tier]=(state.seeds[tier]??0)+quantity;
    state.offlineSeedDay=day;
  }
  return quantity;
}

function returnGift(state, tier, from, to) {
  if (to-from < gift.absenceDays*DAY ||
      (state.lastReturnGiftAt!==undefined && to-state.lastReturnGiftAt < gift.cooldownDays*DAY)) return null;
  const stones = adventureTerms(tier).fee * gift.entryFeeMultiplier;
  if (!Number.isSafeInteger(state.spiritStones+stones) ||
      !Number.isSafeInteger((state.seeds[tier]??0)+gift.seeds)) throw Error('回归礼库存或余额异常');
  state.spiritStones+=stones;
  state.seeds[tier]=(state.seeds[tier]??0)+gift.seeds;
  state.lastReturnGiftAt=to;
  return {tier,seeds:gift.seeds,stones};
}

export function advanceSession(data, now, settle, settleQueue, touch = true) {
  const {state} = data;
  const presence = data.presence ?? (data.sessions?.length ? {seenAt:state.lastSeen} : null);
  const from = presence ? (presence.offlineAt ?? presence.seenAt+sessionGraceMs) : null;
  const resumed = from !== null && now > from;
  if (resumed) {
    // Measure the online portion without changing how the live settlement distributes manual XP.
    const online = {...state,ownedManuals:undefined};
    settle(online,from);
    const furnaceCount = furnaceView(state).queue.filter(batch=>within(batch.readyAt,from,now)).length;
    const maturePlots=state.plots.flatMap((plot,index)=>plot && within(plot.readyAt,from,now) ? [index] : []);
    settle(state,now);
    settleQueue(now);
    const tier = field.seedTierByRealm[state.realm];
    const seedCount = supplementSeeds(state,tier,from,now);
    const reward = returnGift(state,tier,from,now);
    const run = adventureView(state,now);
    state.offlineSummary={from,to:now,cultivationXp:state.xp-online.xp,qiRecovered:state.qi-online.qi,
      furnaceCount,seedTier:tier,seedCount,maturePlotCount:maturePlots.length,maturePlots,
      adventureLog:(state.adventureLog??[]).filter(row=>within(row.endedAt,from,now)),
      adventureReady:run && within(run.endsAt,from,now) ? run : null,
      returnGift:reward};
  } else {
    settle(state,now);
    settleQueue(now);
  }
  if (touch || resumed) {
    data.presence={seenAt:now};
    state.lastSeen=now;
  }
  return resumed;
}

export function disconnect(data, now) {
  data.presence={seenAt:now,offlineAt:now};
  data.state.lastSeen=now-sessionGraceMs;
}

export function trackAdventureQueue(state) {
  const queue=state.adventureQueue??[];
  if (!state.adventure) {
    delete state.adventureReminder;
  } else if (queue.length) {
    state.adventureReminder={serial:queue.at(-1).serial,
      readyAt:state.adventure.endsAt+queue.reduce((total,plan)=>total+plan.durationMs,0)};
  } else if (state.adventureReminder?.serial===state.adventure.serial) {
    state.adventureReminder.readyAt=state.adventure.endsAt;
  } else {
    delete state.adventureReminder;
  }
}

export function trackFurnaceQueue(state) {
  const queue=furnaceView(state).queue;
  const readyAt=queue.at(-1)?.readyAt;
  if (queue.length>1) state.furnaceQueueReadyAt=readyAt;
  else if (readyAt===undefined || state.furnaceQueueReadyAt!==readyAt) delete state.furnaceQueueReadyAt;
}

export function setReminders(state, enabled, now) {
  if (typeof enabled!=='boolean') throw Object.assign(new Error('提醒开关必须是布尔值'),{status:400});
  const old=state.reminders??{};
  state.reminders={...old,enabled,enabledAt:enabled && !old.enabled ? now : old.enabledAt};
  return enabled ? '已开启提醒' : '已关闭提醒';
}

function dueEvents(state) {
  const queue=furnaceView(state).queue;
  const furnaceQueueReadyAt=state.furnaceQueueReadyAt ?? (queue.length>1 ? queue.at(-1).readyAt : undefined);
  const result=queue.filter(batch=>batch.readyAt!==furnaceQueueReadyAt)
    .map(batch=>({id:'furnace:'+batch.readyAt,type:'furnaceReady',readyAt:batch.readyAt}));
  const longest=state.plots.reduce((best,plot,index)=>{
    if (plot && (!best || plot.readyAt-plot.plantedAt>best.duration)) {
      return {id:'plot:'+index+':'+plot.plantedAt,type:'longestCropMature',readyAt:plot.readyAt,duration:plot.readyAt-plot.plantedAt};
    }
    return best;
  },null);
  if (longest) {
    const {duration,...event}=longest;
    result.push(event);
  }
  if (furnaceQueueReadyAt!==undefined) result.push({id:'furnace-queue:'+furnaceQueueReadyAt,
    type:'queueComplete',queue:'alchemy',readyAt:furnaceQueueReadyAt});
  if (state.adventureReminder) result.push({id:'adventure-queue:'+state.adventureReminder.serial,
    type:'queueComplete',queue:'adventure',readyAt:state.adventureReminder.readyAt});
  return result;
}

export function reminderView(state, now) {
  const settings=state.reminders??{};
  const enabled=settings.enabled??reminders.enabledByDefault;
  const date=serverDay(now);
  const hour=new Date(now+adventureConfig.dayOffsetHours*HOUR).getUTCHours();
  const {quietFromHour:start,quietUntilHour:end}=reminders;
  const quiet=start<=end ? hour>=start && hour<end : hour>=start || hour<end;
  const sentToday=settings.date===date ? settings.count : 0;
  const available=enabled && !quiet && sentToday<reminders.dailyMax;
  const event=available ? dueEvents(state).filter(row=>row.readyAt>=(settings.enabledAt??now) && row.readyAt<=now &&
      !settings.sent?.includes(row.id)).sort((a,b)=>a.readyAt-b.readyAt)[0] ?? null : null;
  return {enabled,quiet,sentToday,event};
}

export function acknowledgeReminder(state, id, now) {
  const {event,sentToday}=reminderView(state,now);
  if (!event || id!==event.id) throw conflict('提醒不可确认');
  state.reminders.date=serverDay(now);
  state.reminders.count=sentToday+1;
  state.reminders.sent=[...(state.reminders.sent??[]),id];
  return '已确认提醒';
}
