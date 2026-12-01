import {loadManualRules,synthesizeManual,trainManuals,manualBonus} from './manual-service.mjs';
import {estateView,upgradeEstate,dispatch,claimDispatch,recruit, estatePanel } from './estate.mjs';
import { loadAdventure, startAdventure, queueAdventure, finishAdventure, settleAdventures, adventureView, adventureQueueView } from './adventure-service.mjs';
import { sellHerbs, loadSeedOffers, buySeeds, herbPrices } from './market.mjs';
import { validateAlchemy, openFurnace, claimFurnace, usePill, debitPill, furnaceView, alchemyPreview, starterRecipes } from './alchemy-service.mjs';
import { loadCatalog, ring, ringView, wear, remove, addStack, enhance, recycle, refine, migrateLoot } from './inventory.mjs';
import { readJson } from './request.mjs';
import { serverDay, dayStartMs, adventureConfig, runFee, adventureTerms } from './adventure-rules.mjs';
import {advanceSession, disconnect, reminderView, setReminders, acknowledgeReminder,
  trackAdventureQueue, trackFurnaceQueue} from './offline-service.mjs';
import {
  cultivationRate, breakthroughRules, breakthroughPillMax, recoverQi, qiCapacity, HOUR, qiRegenPerHour, breakthroughPillBonus,
  layerThreshold, layersPerRealm, realmRequirement, realmNames, realmAttributes,
  offlineRate, offlineCapMs, sessionGraceMs,
} from './w01-rules.mjs';
import { createFarmRules, fieldBaseHours, fieldProgress, maxFieldPlots, unlockedPlots, seedChoice } from './farm-rules.mjs';
import species from './species.json' with {type: 'json'};
const roll = () => crypto.getRandomValues(new Uint32Array(1))[0] / 2 ** 32;
const token = () => Array.from(crypto.getRandomValues(new Uint8Array(24)), v => v.toString(16).padStart(2, '0')).join('');
const digest = async value => Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(value))), v => v.toString(16).padStart(2, '0')).join('');
const fail = (message, status = 400) => Object.assign(new Error(message), { status });
// 装备、功法规则抛出的都是给玩家看的中文原因，转成 400 原样返回（其余未知错误仍显示“操作无法完成”）
const shown = fn => { try { return fn(); } catch (error) { if (error.status) throw error; throw fail(error.message); } };
const goal = s => layerThreshold(s.realm,s.layer);
const initial = now => ({
  realm: 0, layer: 1, xp: 0, spiritStones: 1000, qi: qiCapacity(1), vein: 1, failures: 0, since: now,
  active: false, lastSeen: now, plots: Array(maxFieldPlots).fill(null), seeds: {1: 6}, herbs: {},
});
// 返回 [from,to) 内计入离线吐纳的时间段：每个服务器日取最早的 offlineCapMs，已用额度记在 s.offlineTuna。
export function offlineSpans(s, from, to) {
  const spans=[];
  for (let a=from; a<to;) {
    const day=serverDay(a), end=Math.min(to, dayStartMs(day+1));
    const used=s.offlineTuna?.day===day ? s.offlineTuna.ms : 0;
    const take=Math.max(0, Math.min(end-a, offlineCapMs-used));
    if (take>0) { spans.push([a,a+take]); s.offlineTuna={day, ms:used+take}; }
    a=end;
  }
  return spans;
}
export function settle(s, now, manualRules) {
  now = Math.max(now, s.since);
  s.qi = recoverQi(s.qi, s.vein, now - s.since);
  if (s.active) {
    const onlineUntil = s.lastSeen + sessionGraceMs;
    const online = Math.max(0, Math.min(now, onlineUntil) - s.since);
    // 离线吐纳：每个服务器日最多计 offlineCapMs（按日重置，Muse V3.8 补充脚本第 1247–1252 行逐日计）。
    const counted = offlineSpans(s, Math.max(s.since, onlineUntil), now);
    const offline = counted.reduce((t,[a,b])=>t+b-a,0);
    const boostedUntil=Math.min(now,s.insightUntil??s.since);
    const onlineBoost=Math.max(0,Math.min(boostedUntil,onlineUntil)-s.since);
    const offlineBoost=counted.reduce((t,[a,b])=>t+Math.max(0,Math.min(b,boostedUntil)-a),0);
    trainManuals(s,manualRules,online+offline*offlineRate+.5*(onlineBoost+offlineBoost*offlineRate),now);
    s.xp += cultivationRate(s.realm) * (online + offline * offlineRate) / 1000;
  }
  s.since = now;
}
export function attempt(s, random = roll, pillCount = 0, consume = () => {}) {
  const major = s.layer === layersPerRealm;
  if (major && s.realm === realmNames.length - 1) throw fail('已达最高境界');
  const rules = breakthroughRules(major, s.failures, pillCount);
  if (s.xp < goal(s)) throw fail('修为不足');
  if (s.qi < rules.qi) throw fail('灵气不足，等待恢复');
  consume();
  s.qi -= rules.qi;
  if (random() * 100 >= rules.chance) {
    const loss = realmRequirement(s.realm) * rules.lossPercent / 100;
    s.xp = Math.max(layerThreshold(s.realm,s.layer - 1), s.xp - loss);
    s.failures++;
    return '突破失败，境界与层数保留';
  }
  s.failures = 0;
  if (major) {
    // 与 Muse 模拟一致：大境突破成功后修为清零，不结转到下一境（V3.8 补充脚本第 2434 行 tot = 0）。
    s.xp = 0;
    s.realm++;
    s.layer = 1;
  } else s.layer++;
  return '突破成功';
}
export function upgradeVein(state) {
  const level = state.vein;
  if (!Number.isInteger(level) || level < 1 || level >= Math.min(10,state.realm + 2)) {
    throw fail('灵脉已达当前境界上限');
  }
  const cost = 1000 * 2 ** (level - 1);
  if (!Number.isSafeInteger(state.spiritStones) || state.spiritStones < cost) {
    throw fail('灵石不足或余额未接入');
  }
  state.spiritStones -= cost;
  state.vein++;
}

const present = ({furnace, furnaceQueue, adventure, adventureQueue, ...state}, revision, now) => ({
  ...state, manualBonus:manualBonus(state), estate:estateView(state), adventure:adventureView({adventure},now), adventureQueue:adventureQueueView({...state,adventureQueue},now), alchemy:furnaceView({...state,furnace,furnaceQueue}), revision, now, qiMax: qiCapacity(state.vein), target: goal(state),
  estatePanel:estatePanel(state,now),
  veinPanel:{level:state.vein, maxLevel:Math.min(10,state.realm+2), qiMax:qiCapacity(state.vein),
    nextQiMax:state.vein < Math.min(10,state.realm+2) ? qiCapacity(state.vein+1) : null,
    upgradeCost:state.vein < Math.min(10,state.realm+2) ? 1000 * 2 ** (state.vein - 1) : null},
  realmName: realmNames[state.realm], realmAttributes:realmAttributes(state.realm,state.layer),
  // 修炼页要的实时数字：吐纳每秒修为、离线倍率、灵气每小时恢复、下一次突破的成功率与消耗（全部来自 W-01 配置）
  cultivation:{xpRate:cultivationRate(state.realm), offlineRate, qiPerHour:qiRegenPerHour(state.vein),
    next:{major:state.layer===layersPerRealm, ...breakthroughRules(state.layer===layersPerRealm, state.failures, 0),
      pillBonus:breakthroughPillBonus, pillMax:breakthroughPillMax, failures:state.failures,
      withPills:state.layer===layersPerRealm ? Array.from({length:breakthroughPillMax},(_,i)=>breakthroughRules(true,state.failures,i+1).chance) : []}},
  unlocked: unlockedPlots(state.realm), fieldProgress:fieldProgress(state),
});
const response = (data, status = 200) => Response.json(data, {status, headers: {'Cache-Control':'no-store'}});
export function createHandler(db, clock = Date.now, random = roll, options = {}) {
  const {plant,tend,collect} = createFarmRules(options.farm);
  const catalog = loadCatalog(options.config);
  validateAlchemy(catalog);
  const seedOffers = loadSeedOffers(options.config?.seedOffers);
  const adventure = loadAdventure();
  const manualRules = loadManualRules(catalog,options.config?.manualPageId);
  const advance = (data, now, touch) => advanceSession(data,now,
    (state,at)=>{ migrateLoot(state,catalog,manualRules?.pageId); settle(state,at,manualRules??{catalog}); },
    at=>settleAdventures(data.state,at,catalog,manualRules?.pageId),touch);
  const herbsByTier = new Map();
  for (const herb of catalog.herbs.values()) {
    const pool = herbsByTier.get(herb.tier) ?? [];
    pool.push(herb);
    herbsByTier.set(herb.tier,pool);
  }
  const tables = Object.fromEntries(Object.entries(catalog).map(([key,entries]) => [key,entries.size]));
  return async request => {
    try {
      const path = new URL(request.url).pathname.split('/').at(-1);
      const method = request.method;
      if (path === 'config' && method === 'GET') return response({version:'3.6.2',tables});
      if (path === 'register' && method === 'POST') {
        const key = token();
        const now = clock();
        const state = initial(now);
        state.unlockedRecipes = starterRecipes(catalog);   // W-03：开局预置丹方 001/002/003
        if ((await readJson(request,['fixture'])).fixture === true) {
          state.xp = goal(state);
          if (options.previewEquipment && catalog.equipment.has('fixture_sword')) {
            ring(state).gear['fixture-sword-instance'] = {definitionId:'fixture_sword',grade:0};
            addStack(state,catalog,'fixture_token',1);
          }
          plant(state, 1, 1, now - fieldBaseHours(1) * HOUR, 0);
        }
        await db.insert(await digest(key), {state, receipts:[], sessions:[]});
        return response({key}, 201);
      }
      if (path === 'login' && method === 'POST') {
        const {key} = await readJson(request,['key']);
        if (typeof key !== 'string' || !/^[a-f0-9]{48}$/.test(key)) throw fail('测试登录码无效', 401);
        const id = await digest(key);
        const row = await db.read(id);
        if (!row) throw fail('测试登录码无效', 401);
        const secret = token();
        const hash = await digest(secret);
        advance(row.data,Math.max(clock(),row.data.state.since));
        row.data.sessions = [...row.data.sessions.slice(-7), hash];
        if (!await db.swap(id, row.revision, row.data)) throw fail('请重新登录', 409);
        return response({session:id + '.' + secret});
      }
      const match = /^Bearer ([a-f0-9]{64})\.([a-f0-9]{48})$/.exec(request.headers.get('Authorization') || '');
      if (!match) throw fail('请先登录测试账号', 401);
      const [, id, secret] = match;
      const row = await db.read(id);
      const hash = await digest(secret);
      if (!row?.data.sessions.includes(hash)) throw fail('测试会话已退出或失效', 401);
      const {state, receipts} = row.data;
      const now = Math.max(clock(), state.since);
      if (method === 'GET' && path === 'alchemy-preview') {
        const query = new URL(request.url).searchParams;
        let years;
        try { years = query.has('years') ? JSON.parse(query.get('years')) : undefined; }
        catch { throw fail('材料年份格式无效'); }
        return response(alchemyPreview(structuredClone(state), catalog, query.get('recipeId'), years));
      }
      if (method === 'GET' && ['recipes','manuals','pills','herbs'].includes(path)) {
        return response({version:'3.6.2',entries:[...catalog[path].values()]});
      }
      if (path === 'facilities' && method === 'GET') {
        return response({seedOffers:[...seedOffers.values()],maps:[...adventure.maps].map(([id,map])=>({id,zoneId:map.zoneId,tier:map.tier,
          minRealm:map.minRealm,name:map.name,fee:runFee(map.tier,map.zoneId),stonesPerKill:adventureTerms(map.tier).stonesPerKill})),freeRuns:adventureConfig.freeRuns,herbPrices,herbSellDaily:30,zones:adventure.zones,manualPageId:manualRules?.pageId??null,seedChoice,epicPityKills:adventureConfig.epicPity?.kills ?? null});
      }
      if (path==='reminders' && method==='GET') return response(reminderView(state,now));
      if (method === 'GET' && ['state','offline'].includes(path)) {
        const resumed=advance(row.data,now,false);
        if (resumed && !await db.swap(id,row.revision,row.data)) throw fail('状态已更新，请重试',409);
        if (path==='offline') return response({summary:state.offlineSummary??null});
        return response({...present(state, row.revision+Number(resumed), now),storage:ringView(state,catalog)});
      }
      if (path === 'logout' && method === 'POST') {
        await readJson(request,[]);
        advance(row.data,now);
        row.data.sessions = row.data.sessions.filter(value => value !== hash);
        if (!row.data.sessions.length) disconnect(row.data,now);
        if (!await db.swap(id, row.revision, row.data)) throw fail('请重试退出', 409);
        return response({ok:true});
      }
      if (path !== 'action' || method !== 'POST') throw fail('未知接口', 404);
      const {id: requestId, revision, action, index, kind, tier, equipmentId, slot, recipeId, year, years, pillId, pillCount, herb, quality, quantity, offerId, mapId, zoneId, discipleId, enabled, reminderId, herbId} =
        await readJson(request,['id','revision','action','index','kind','tier','equipmentId','slot','recipeId','year','years','pillId','pillCount','herb','quality','quantity','offerId','mapId','zoneId','discipleId','enabled','reminderId','herbId']);
      if (typeof requestId !== 'string' || !/^[\w-]{1,64}$/.test(requestId) || (!Number.isSafeInteger(revision) || revision < 0)) throw fail('无效请求');
      const signature = JSON.stringify([revision, action, index, kind, tier, equipmentId, slot, recipeId, year, pillId, pillCount, herb, quality, quantity, offerId, mapId, discipleId,
        ...(years === undefined ? [] : [years]), ...(zoneId === undefined ? [] : ['zone', zoneId]), ...(herbId === undefined ? [] : ['herb', herbId]),
        ...(action==='setReminders' ? [enabled] : []), ...(action==='ackReminder' ? [reminderId] : [])]);
      const previous = receipts.find(entry => entry.id === requestId);
      if (previous) {
        if (previous.signature !== signature) throw fail('请求编号冲突', 409);
        return response(previous.result);
      }
      // Older saves record breakthrough IDs only in the rolling response cache.
      const breakthroughRequestIds = row.data.breakthroughRequestIds ?? receipts
        .filter(entry => JSON.parse(entry.signature)[1] === 'breakthrough')
        .map(entry => entry.id);
      if (breakthroughRequestIds.includes(requestId)) throw fail('此突破请求已结算，请刷新状态', 409);
      if (revision !== row.revision) throw fail('状态已更新，请重试', 409);
      advance(row.data,now);
      let message = '';
      switch (action) {
        case 'tick':
          break;
        case 'breathing':
          state.active = !state.active;
          break;
        case 'setReminders':
          message=setReminders(state,enabled,now);
          break;
        case 'ackReminder':
          message=acknowledgeReminder(state,reminderId,now);
          break;
        case 'breakthrough':
          if (pillId !== undefined && (!Number.isInteger(pillCount) || pillCount < 1 || pillCount > breakthroughPillMax)) {
            throw fail('突破丹用量必须是 1 至 ' + breakthroughPillMax + ' 枚');
          }
          if (pillId === undefined && pillCount !== undefined) throw fail('请选择突破丹');
          message = attempt(state, random, pillCount ?? 0, () => {
            if (pillId !== undefined) debitPill(state,catalog,pillId,'breakthrough',pillCount);
          });
          break;
        case 'synthesizeManual':
          message = '合成功法：' + shown(() => synthesizeManual(state,manualRules,random));
          break;
        case 'openFurnace':
          if (years !== undefined && (!years || typeof years !== 'object' || Array.isArray(years))) throw fail('材料年份格式无效');
          openFurnace(state,catalog,recipeId,years ?? year,now,random);
          trackFurnaceQueue(state);
          message = state.furnaceQueue.length > 1 ? '已排队，前一炉完成后开始' : '已开炉';
          break;
        case 'claimFurnace':
          message = claimFurnace(state,now);
          trackFurnaceQueue(state);
          break;
        case 'usePill':
          message = usePill(state,catalog,pillId,now);
          break;
        case 'upgradeVein':
          upgradeVein(state);
          message = '灵脉已升级';
          break;
        case 'upgradeEstate':
          upgradeEstate(state);
          message = '洞府已升级';
          break;
        case 'recruit':
          message = '招募弟子，资质：' + recruit(state,now,random);
          break;
        case 'dispatch':
          dispatch(state,discipleId,now);
          message = '弟子已派遣';
          break;
        case 'claimDispatch':
          claimDispatch(state,discipleId,now);
          message = '已领取派遣收益';
          break;
        case 'startAdventure':
          message = startAdventure(state,catalog,{mapId,zoneId,tier},now,random);
          break;
        case 'queueAdventure':
          message = queueAdventure(state,catalog,{mapId,zoneId,tier},now,random);
          trackAdventureQueue(state);
          break;
        case 'claimAdventure':
        case 'exitAdventure':
          message = finishAdventure(state,now,action === 'exitAdventure',catalog,manualRules?.pageId);
          trackAdventureQueue(state);
          break;
        case 'buySeeds':
          message = buySeeds(state,seedOffers,offerId,quantity,now);
          break;
        case 'sellHerbs':
          message = sellHerbs(state,{herb,year,quality,quantity},now);
          break;
        case 'enhance':
          message = shown(() => enhance(state,catalog,equipmentId,random));
          break;
        case 'refine':
          message = shown(() => refine(state,catalog,equipmentId,now,random));
          break;
        case 'recycle':
          message = shown(() => recycle(state,catalog,equipmentId));
          break;
        case 'equip':
          shown(() => wear(state,catalog,equipmentId));
          message = '已穿戴';
          break;
        case 'unequip':
          shown(() => remove(state,slot));
          message = '已卸下';
          break;
        case 'plant':
        case 'tend':
        case 'collect': {
          if (!Number.isInteger(index) || index < 0 || index >= unlockedPlots(state.realm)) throw fail('田块未解锁');
          if (action === 'plant') {
            const pool=herbsByTier.get(tier);
            let chosen;
            if (herbId !== undefined) {
              // 播种时自选品种（w02/herbs.json seedChoice = player）：只能选本段品种池里的。
              if (seedChoice !== 'player') throw fail('当前不能自选品种');
              chosen = pool?.length ? pool.find(h => h.id === herbId) : (species[tier - 1]?.includes(herbId) ? {name:herbId} : undefined);
              if (!chosen) throw fail('该品种不属于此段位');
            }
            plant(state,index,tier,now,random());
            if (chosen) Object.assign(state.plots[index], chosen.id ? {herbId:chosen.id,element:chosen.element,herbName:chosen.name} : {herbName:chosen.name});
            else if (pool?.length) {
              const herb=pool[Math.floor(random()*pool.length)];
              Object.assign(state.plots[index],{herbId:herb.id,element:herb.element,herbName:herb.name});
            } else {
              const fallbackPool = species[tier - 1];
              state.plots[index].herbName = fallbackPool[Math.floor(random() * fallbackPool.length)];
            }
          }
          else if (action === 'tend') tend(state, index, kind);
          else {
            const pool = species[state.plots[index]?.tier - 1];
            if (!pool) throw fail('尚未播种或已经收获');
            const crop = collect(state, index, now, state.plots[index].herbName ?? pool[Math.floor(random() * pool.length)], random);
            message = '收获 ' + crop.year + '年' + crop.quality + '品' + crop.species + ' ×' + crop.quantity;
            if (crop.fateMutation) message += crop.fateMutation === 'yield' ? '（机缘变异：产量翻倍）' : '（机缘变异：品质提升）';
          }
          break;
        }
        default: throw fail('未知操作');
      }
      const result = {state:{...present(structuredClone(state), row.revision + 1, now),storage:ringView(state,catalog)}, message};
      if (action === 'breakthrough') breakthroughRequestIds.push(requestId);
      if (breakthroughRequestIds.length) row.data.breakthroughRequestIds = breakthroughRequestIds;
      row.data.receipts = [...receipts.slice(-15), {id:requestId, signature, result}];
      if (!await db.swap(id, row.revision, row.data)) throw fail('状态已更新，请重试', 409);
      return response(result);
    } catch (error) {
      return response({error:error.status ? error.message : error instanceof SyntaxError ? '请求格式无效' : '操作无法完成'}, error.status || 400);
    }
  };
}
