// 每日签到（Louis 2026-12-01 要求，奖励由 Claude 定，数值暂定、待 Muse 复核，见 待确认.md）。
// 七天一轮，按北京时间每天 0 点刷新；断签不清零，下次接着领下一天。奖励随境界大段（每 3 个境界一段）变化。
import {ring, addStack} from './inventory.mjs';

const DAY = 24 * 60 * 60 * 1000, BEIJING = 8 * 60 * 60 * 1000;
export const checkinDay = now => Math.floor((now + BEIJING) / DAY);
const bandOf = state => Math.min(6, Math.floor((state.realm ?? 0) / 3));

// 七天的奖励：类型 + 数量（灵石按段位 ×4^段 放大，与派遣、历练的段位倍率一致）
export const CHECKIN_PLAN = [
  {kind:'seeds', n:3},          // 第 1 天：本段灵草种子 3 粒（到手即开袋定品种）
  {kind:'stones', n:200},       // 第 2 天：灵石 200 × 段位倍率
  {kind:'pills', n:2},          // 第 3 天：本段下品修为丹 2 颗
  {kind:'pages', n:3},          // 第 4 天：功法残页 3 张
  {kind:'enhance', n:5},        // 第 5 天：强化石 5 颗
  {kind:'herbs', n:10},         // 第 6 天：本段百年灵品灵草 10 株（品种随机）
  {kind:'gear', grade:2},       // 第 7 天：本段精品装备 1 件（部位随机）
];

function cultivationPill(catalog, band) {
  const all = [...catalog.pills.values()].filter(p => p.kind === 'cultivation' && p.grade === '下品');
  return all.find(p => p.band === band) ?? all.filter(p => p.band <= band).at(-1) ?? all[0];
}

// 给界面看：今天领没领、下一份是第几天、七天各是什么
export function checkinView(state, catalog, now, pageId) {
  const c = state.checkin ?? {day:-1, count:0}, band = bandOf(state), scale = 4 ** band;
  const pill = cultivationPill(catalog, band);
  const items = CHECKIN_PLAN.map((r, i) => ({day:i + 1, kind:r.kind,
    label:{seeds:`${band + 1}段种子 ×${r.n}`, stones:`灵石 ×${r.n * scale}`, pills:`${pill?.name ?? '修为丹'} ×${r.n}`, pages:`功法残页 ×${r.n}`,
      enhance:`强化石 ×${r.n}`, herbs:`${band + 1}段灵草 ×${r.n}`, gear:`${band + 1}阶精品装备 ×1`}[r.kind]}));
  return {claimed:c.day >= checkinDay(now), next:c.count % CHECKIN_PLAN.length, count:c.count, items, pageReady:!!pageId};
}

export function claimCheckin(state, catalog, now, random, {pageId, herbsByTier} = {}) {
  const today = checkinDay(now), c = state.checkin ?? {day:-1, count:0};
  if (c.day >= today) throw new Error('今日已签到，明天再来');
  const index = c.count % CHECKIN_PLAN.length, r = CHECKIN_PLAN[index], band = bandOf(state), tier = band + 1, scale = 4 ** band;
  let got;
  switch (r.kind) {
    case 'seeds': state.seeds = state.seeds ?? {}; state.seeds[tier] = (state.seeds[tier] ?? 0) + r.n; got = `${tier}段种子 ×${r.n}`; break;
    case 'stones': state.spiritStones = (state.spiritStones ?? 0) + r.n * scale; got = `灵石 ×${r.n * scale}`; break;
    case 'pills': { const p = cultivationPill(catalog, band); state.pills = state.pills ?? {}; state.pills[p.id] = (state.pills[p.id] ?? 0) + r.n; got = `${p.name} ×${r.n}`; break; }
    case 'pages': if (!pageId) throw new Error('功法残页尚未配置'); addStack(state, catalog, pageId, r.n); got = `功法残页 ×${r.n}`; break;
    case 'enhance': { const id = catalog.equipmentMaterials?.enhancementStone; if (!id) throw new Error('强化石尚未配置'); addStack(state, catalog, id, r.n); got = `强化石 ×${r.n}`; break; }
    case 'herbs': {
      const pool = herbsByTier?.get(tier) ?? [], h = pool[Math.floor(random() * pool.length)];
      if (!h) throw new Error('灵草配置缺失');
      const key = JSON.stringify([h.name, 100, '灵']); state.herbs = state.herbs ?? {}; state.herbs[key] = (state.herbs[key] ?? 0) + r.n;
      got = `百年灵品${h.name} ×${r.n}`; break;
    }
    case 'gear': {
      const defs = [...catalog.equipment.values()].filter(d => d.tier === tier), d = defs[Math.floor(random() * defs.length)];
      if (!d) throw new Error('装备配置缺失');
      const g = ring(state).gear, id = 'checkin-' + today;
      const caps = catalog.equipmentMaterials?.affixCaps;
      g[id] = {definitionId:d.id, grade:r.grade, ...(caps ? {affix:caps[r.grade] * (.5 + .5 * random())} : {})};
      got = `精品${d.name}`; break;
    }
  }
  state.checkin = {day:today, count:c.count + 1};
  return `第 ${index + 1} 天签到：${got}`;
}
