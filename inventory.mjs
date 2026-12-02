import { enhancementTerms, recyclingYield } from './equipment-rules.mjs';
const slots = Object.freeze(['weapon','robe','charm','shoes']);
const keys = ['attack','defense','health','evasion'];
const grades = [1, 1.15, 1.3, 1.5, 1.8];
const validId = id => typeof id === 'string' && /^[a-zA-Z0-9_-]{1,80}$/.test(id) && !['constructor','prototype','__proto__'].includes(id);
const nonnegative = value => Number.isFinite(value) && value >= 0;
const tables = ['items','equipment','recipes','manuals','pills','herbs'];

export function loadCatalog(source = {version:'3.6.2'}) {
  if (!source || source.version !== '3.6.2') throw new Error('配置版本必须为 3.6.2');
  const catalog = {};
  for (const table of tables) {
    const rows = source[table] ?? [];
    if (!Array.isArray(rows)) throw new Error('配置表必须为数组：' + table);
    const index = new Map();
    for (const row of rows) {
      if (!row || !validId(row.id) || typeof row.name !== 'string' || !row.name.trim() || index.has(row.id)) {
        throw new Error('配置条目无效或 ID 重复：' + table);
      }
      const data = structuredClone(row);
      if (table === 'equipment' && (!slots.includes(data.slot) ||
        !Number.isInteger(data.tier) || data.tier < 1 || data.tier > 7 ||
        !data.base || Object.entries(data.base).some(([key, value]) => !keys.includes(key) || !nonnegative(value)))) {
        throw new Error('装备基础配置无效：' + data.id);
      }
      index.set(data.id, data);
    }
    catalog[table] = index;
  }
  const economy = source.equipmentMaterials ?? {};
  for (const key of ['enhancementStone','refiningStone']) {
    if (economy[key] !== undefined && !catalog.items.has(economy[key])) throw new Error('装备材料配置无效：' + key);
  }
  if (economy.enhancementStone !== undefined && economy.enhancementStone === economy.refiningStone) {
    throw new Error('强化石和洗练石必须使用独立 ID');
  }
  if (economy.cumulativeUpgrade !== undefined &&
      (!Array.isArray(economy.cumulativeUpgrade) || economy.cumulativeUpgrade.length !== 11 ||
       economy.cumulativeUpgrade[0] !== 0 || economy.cumulativeUpgrade.some((value,index,array) =>
         !Number.isFinite(value) || value < 0 || (index > 0 && value < array[index-1])))) {
    throw new Error('强化累计系数配置无效');
  }
  if (economy.refineRounding !== undefined && !['floor','ceil','round'].includes(economy.refineRounding)) {
    throw new Error('洗练取整配置无效');
  }
  if (economy.debtRounding !== undefined && !['floor','ceil','round'].includes(economy.debtRounding)) {
    throw new Error('补差价取整配置无效');
  }
  if (economy.affixCaps !== undefined && (!Array.isArray(economy.affixCaps) || economy.affixCaps.length !== grades.length ||
      economy.affixCaps.some(value => !nonnegative(value) || value >= 1))) {
    throw new Error('词条上限配置无效');
  }
  Object.defineProperty(catalog,'equipmentMaterials',{value:structuredClone(economy)});
  Object.defineProperty(catalog,'epicRecipeNormalDrops',{value:source.epicRecipeNormalDrops===true});
  return catalog;
}

export function ring(state) {
  return state.ring ??= {stacks:{},gear:{},worn:{},upgrade:{}};
}

export function addStack(state, catalog, id, delta) {
  if (!catalog.items.has(id) || !Number.isSafeInteger(delta) || !delta) throw new Error('物品参数无效');
  const {stacks} = ring(state);
  const next = (stacks[id] ?? 0) + delta;
  if (!Number.isSafeInteger(next) || next < 0) throw new Error('库存不足或超出计数范围');
  if (next) stacks[id] = next;
  else delete stacks[id];
}

function equipment(state,catalog,id) {
  const storage = ring(state);
  const entry = validId(id) && Object.hasOwn(storage.gear,id) ? storage.gear[id] : null;
  const definition = entry && catalog.equipment.get(entry.definitionId);
  if (!definition || !Number.isInteger(entry.grade) || !grades[entry.grade]) throw new Error('装备不存在或配置未导入');
  return {entry, definition};
}

export function wear(state,catalog,id) {
  const {definition} = equipment(state,catalog,id);
  if (definition.tier > Math.floor(state.realm / 3) + 1) throw new Error('境界不足');
  const {worn} = ring(state);
  const current = worn[definition.slot];
  if (current && equipment(state,catalog,current).definition.tier !== definition.tier) {
    const oldTier = equipment(state,catalog,current).definition.tier;
    const level = ring(state).upgrade[definition.slot] ?? 0;
    const cumulative = catalog.equipmentMaterials.cumulativeUpgrade;
    if (!cumulative || definition.tier <= oldTier) throw new Error('跨阶换装等待补差价配置或降阶规则接入');
    const debt = state.debt ?? 0;
    const raw = 1000*(2**definition.tier-2**oldTier)*cumulative[level];
    const mode = catalog.equipmentMaterials.debtRounding;
    const cost = mode ? Math[mode](raw) : raw;
    if (!Number.isSafeInteger(cost) || !Number.isSafeInteger(debt) || debt < 0 ||
        !Number.isSafeInteger(debt+cost)) throw new Error('补差价金额或取整口径无效');
    state.debt = debt + cost;
  }
  worn[definition.slot] = id;
}

export function remove(state, slot) {
  if (!slots.includes(slot)) throw new Error('装备部位无效');
  const storage = ring(state);
  const current = storage.worn[slot];
  if (!current) throw new Error('该部位未穿戴装备');
  if (storage.upgrade[slot] > 0) throw new Error('已强化部位等待换装记账接入');
  delete storage.worn[slot];
}

// 词条（模拟口径）：一个比例，作用于该部位主属性；上限按品级 affixCaps
const affixRatio = entry => Number.isFinite(entry.affix) && entry.affix > 0 ? entry.affix : 0;
export const affixCap = (catalog,grade) => catalog.equipmentMaterials.affixCaps?.[grade] ?? 0;
const refineCost = (catalog,tier) => {
  const price = 275 * 3**(tier-1)/10, mode = catalog.equipmentMaterials.refineRounding;
  return Number.isInteger(price) ? price : mode ? Math[mode](price) : null;
};

export function equipmentBonuses(state,catalog) {
  const {worn,upgrade} = ring(state);
  const total = {attack:0,defense:0,health:0,evasion:0};
  for (const slot of slots) {
    const id = worn[slot];
    if (!id) continue;
    const {entry,definition} = equipment(state,catalog,id);
    if (definition.slot !== slot) throw new Error('装备部位不一致');
    for (const key of keys) {
      total[key] += (definition.base[key] ?? 0) * grades[entry.grade] * (1 + .05 * (upgrade[slot] ?? 0)) * (1 + affixRatio(entry));
      total[key] += entry.affixes?.[key] ?? 0;
    }
  }
  return total;
}

export function enhance(state,catalog,id,random,now = Date.now()) {
  const {definition} = equipment(state,catalog,id);
  const storage = ring(state);
  const {slot,tier} = definition;
  if (storage.worn[slot] !== id) throw new Error('请先穿戴该装备');
  if ((state.owed ?? 0) > 0 || (state.debt ?? 0) > 0) throw new Error('欠账尚未结清');
  const level = storage.upgrade[slot] ?? 0;
  const terms = enhancementTerms(tier,Math.floor(state.realm / 3) + 1,level);
  const material = catalog.equipmentMaterials.enhancementStone;
  if (!material) throw new Error('强化石配置尚未导入');
  // 每天最多强化 N 次（FINAL5 第八节；东八区 0 点重置，成功失败都算）
  const perDay = catalog.equipmentMaterials.enhancePerDay, day = Math.floor((now + 8 * 3600000) / 86400000);
  const used = state.enhanceDay?.day === day ? state.enhanceDay.count : 0;
  if (perDay && used >= perDay) throw new Error(`今天已强化 ${perDay} 次，明天再来`);
  if (!Number.isSafeInteger(state.spiritStones) || state.spiritStones < terms.cost) throw new Error('灵石不足');
  addStack(state,catalog,material,-terms.stones);
  state.spiritStones -= terms.cost;
  if (perDay) state.enhanceDay = {day, count:used + 1};
  const success = random() < terms.chance;
  storage.upgrade[slot] = success ? level + 1 : level >= 5 ? level - 1 : level;
  return success ? '强化成功' : '强化失败';
}

export function refine(state,catalog,id,now,random) {
  const {entry,definition} = equipment(state,catalog,id);
  if ((state.owed ?? 0) !== 0 || (state.debt ?? 0) !== 0) throw new Error('欠账尚未结清');
  if (catalog.equipmentMaterials.affixCaps) {
    const cap = affixCap(catalog,entry.grade), material = catalog.equipmentMaterials.refiningStone;
    if (!(cap > 0)) throw new Error('凡品没有可洗练的词条');
    // 洗练按 FINAL5：只有灵品、仙品能洗；每件每天 1 次（东八区 0 点重置）
    const minGrade = catalog.equipmentMaterials.refineMinGrade ?? 0;
    if (entry.grade < minGrade) throw new Error('只有灵品、仙品装备可以洗练');
    if (!material) throw new Error('洗练石配置尚未导入');
    const day = Math.floor((now + 8 * 3600000) / 86400000);
    if (entry.refinedDay === day) throw new Error('这件装备今天已经洗练过了，明天再来');
    const cost = refineCost(catalog,definition.tier);
    if (cost === null) throw new Error('洗练费用取整口径待确认');
    if (!Number.isSafeInteger(state.spiritStones) || state.spiritStones < cost) throw new Error('灵石不足');
    addStack(state,catalog,material,-1);
    state.spiritStones -= cost;
    const before = affixRatio(entry);
    entry.affix = cap*(.5+.5*random());
    entry.refinedDay = day;
    return `洗练完成：词条 ${(before*100).toFixed(1)}% → ${(entry.affix*100).toFixed(1)}%`;
  }
  const rules = definition.refineCaps;
  const material = catalog.equipmentMaterials.refiningStone;
  const affixes = Object.keys(entry.affixes ?? {});
  if (!material || !affixes.length || !rules || affixes.some(key =>
    !Object.hasOwn(rules,key) || !Number.isFinite(rules[key]) || rules[key] <= 0)) {
    throw new Error('洗练词条或洗练石配置尚未导入');
  }
  const day = Math.max(state.refinement?.day ?? 0,Math.floor(now/86400000));
  const count = state.refinement?.day === day ? state.refinement.count : 0;
  if (count >= 10) throw new Error('达到每日洗练上限');
  const price = 275 * 3**(definition.tier-1)/10;
  const mode = catalog.equipmentMaterials.refineRounding;
  if (!Number.isInteger(price) && !mode) throw new Error('洗练费用取整口径待确认');
  const cost = mode ? Math[mode](price) : price;
  if (!Number.isSafeInteger(state.spiritStones) || state.spiritStones < cost) throw new Error('灵石不足');
  addStack(state,catalog,material,-1);
  state.spiritStones -= cost;
  entry.affixes = Object.fromEntries(affixes.map(key=>[key,rules[key]*(.5+.5*random())]));
  state.refinement = {day,count:count+1};
  return '洗练完成';
}

export function recycle(state,catalog,id) {
  const {entry,definition} = equipment(state,catalog,id);
  const storage = ring(state);
  if (Object.values(storage.worn).includes(id)) throw new Error('请先卸下该装备');
  const material = catalog.equipmentMaterials.refiningStone;
  if (!material) throw new Error('洗练石配置尚未导入');
  const quantity = recyclingYield(definition.tier,Math.floor(state.realm / 3) + 1,entry.grade);
  if (quantity) addStack(state,catalog,material,quantity);
  delete storage.gear[id];
  return '回收获得洗练石 ×' + quantity;
}

export const combatPower = ({attack,defense,health}) => 3 * attack + 2 * defense + .15 * health;

// 装备在某部位强化等级下的属性（换上后会继承部位强化等级，所以对比时都按部位等级算）
function gearStats(definition,entry,level) {
  const stats = {};
  for (const key of keys) if (definition.base[key]) stats[key] = definition.base[key] * grades[entry.grade] * (1 + .05 * level) * (1 + affixRatio(entry));
  return stats;
}
const currentTierOf = state => Math.floor(state.realm / 3) + 1;
export function ringView(state,catalog) {
  const storage = ring(state);
  const materials = catalog.equipmentMaterials ?? {};
  const count = id => (id && storage.stacks[id]) || 0;
  const today = state.refinement?.day === undefined ? 0 : state.refinement.count;
  const currentTier = currentTierOf(state);
  const debtBlocked = (state.owed ?? 0) > 0 || (state.debt ?? 0) > 0;
  const enhanceView = slot => {
    const id = storage.worn[slot];
    const definition = id && catalog.equipment.get(storage.gear[id]?.definitionId);
    const level = storage.upgrade[slot] ?? 0;
    if (!definition) return {level};
    const cap = definition.tier === currentTier ? 10 : 3;
    if (level >= cap) return {level, cap, blocked:definition.tier === currentTier ? '已强化到上限' : '非当前阶装备最多 +3'};
    const terms = enhancementTerms(definition.tier,Math.max(currentTier,definition.tier),level);
    return {level, cap, chance:terms.chance, stones:terms.stones, stonesHave:count(materials.enhancementStone), cost:terms.cost,
      dropOnFail:level >= 5, perDay:catalog.equipmentMaterials.enhancePerDay ?? null, blocked:debtBlocked ? '欠账尚未结清' : !materials.enhancementStone ? '强化石配置尚未导入' : null};
  };
  return {
    stacks:Object.entries(storage.stacks).map(([id,quantity]) => ({id,quantity,name:catalog.items.get(id)?.name ?? id})),
    equipment:Object.entries(storage.gear).map(([id,entry]) => {
      const definition = catalog.equipment.get(entry.definitionId);
      const worn = !!definition && storage.worn[definition.slot] === id;
      if (!definition) return {id,name:entry.definitionId,slot:null,tier:null,grade:entry.grade,worn:false};
      const level = storage.upgrade[definition.slot] ?? 0;
      const stats = gearStats(definition,entry,level);
      const cap = affixCap(catalog,entry.grade);
      const wornId = storage.worn[definition.slot];
      const wornTier = wornId ? catalog.equipment.get(storage.gear[wornId]?.definitionId)?.tier : null;
      let swapDebt = 0;
      if (!worn && wornTier && definition.tier > wornTier && materials.cumulativeUpgrade) {
        const raw = 1000*(2**definition.tier-2**wornTier)*materials.cumulativeUpgrade[level];
        swapDebt = materials.debtRounding ? Math[materials.debtRounding](raw) : raw;
      }
      let recycleYield = null;
      try { recycleYield = recyclingYield(definition.tier,currentTier,entry.grade); } catch {}
      return {id,name:definition.name,slot:definition.slot,tier:definition.tier,grade:entry.grade,worn,
        stats, power:combatPower({attack:stats.attack ?? 0,defense:stats.defense ?? 0,health:stats.health ?? 0}),
        affix:affixRatio(entry), affixCap:cap, refineCost:cap > 0 ? refineCost(catalog,definition.tier) : null,
        refinable:cap > 0 && entry.grade >= (materials.refineMinGrade ?? 0), refinedToday:entry.refinedDay === Math.floor((Date.now() + 8 * 3600000) / 86400000),
        wearable:definition.tier <= currentTier, downgrade:!!wornTier && definition.tier < wornTier, swapDebt, recycleYield};
    }),
    upgrade:{...storage.upgrade},
    enhance:Object.fromEntries(slots.map(slot => [slot,enhanceView(slot)])),
    refineToday:today, refineDailyMax:10,
    debt:state.debt ?? 0, owed:state.owed ?? 0, currentTier,
    bonuses:equipmentBonuses(state,catalog),
    equipmentPower:combatPower(equipmentBonuses(state,catalog)),
  };
}

// 旧存档：配置导入前，历练只把装备、强化石、残页记在 state.loot。配置到位后一次性转进储物戒。
export function migrateLoot(state,catalog,pageId) {
  const loot = state.loot;
  if (!loot) return;
  const storage = ring(state);
  const stone = catalog.equipmentMaterials?.enhancementStone;
  if (loot.enhanceStones && stone && catalog.items.has(stone)) { addStack(state,catalog,stone,loot.enhanceStones); delete loot.enhanceStones; }
  if (loot.manualPages && pageId && catalog.items.has(pageId)) { addStack(state,catalog,pageId,loot.manualPages); delete loot.manualPages; }
  if (Array.isArray(loot.gear) && loot.gear.length) {
    const rest = [];
    for (const g of loot.gear) {
      const definition = [...catalog.equipment.values()].find(row => row.slot === g.slot && row.tier === g.tier);
      if (!definition || !grades[g.grade]) { rest.push(g); continue; }
      storage.seq = (storage.seq ?? 0) + 1;
      const id = 'migrated-' + storage.seq;
      storage.gear[id] = {definitionId:definition.id, grade:g.grade, affix:affixCap(catalog,g.grade) * (.5 + .5 * ((storage.seq * 0.6180339887) % 1))};
    }
    if (rest.length) loot.gear = rest; else delete loot.gear;
  }
}
