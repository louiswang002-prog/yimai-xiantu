// 图鉴六录（w11_codex.json，md5 d7ee6be0，FINAL8 基线低档 tier 0.5）：登记交物 + 按计数给的连续加成。
// 百草录 60（每种首次交 8 株）、百丹录 53 + 3 味收藏（交 1 颗）、百兵录 140 = 7 阶 × 4 部位 × 5 品（交 1 件没穿的）、
// 万法录 92（学会即算）、万妖录 140 = 每段 20 格（本段累计击杀满 200 后每格交 5 份本段妖材）、天机录 5 章（机缘事件触发即登记）。
// 存档：state.cx = {herb:[名], pill:[丹药id], extra:[丹药id], gear:['阶-部位-品'], mon:{段:格数}, chap:[章]}；state.bandKills = {段:击杀}
import cfg from './muse-official/w11_codex.json' with {type:'json'};
import {adventureConfig} from './adventure-rules.mjs';
import {ring} from './inventory.mjs';

export const TIER = cfg.switches.codex_tier.value;   // 0.5
export const SLOTS = ['weapon', 'robe', 'charm', 'shoes'];
export const GRADES = 5, TIERS = 7, BANDS = 7, CELLS = cfg.monster_display.cells_per_band;
export const EXTRA_PILLS = ['PILL-036', 'PILL-039', 'PILL-071'];   // 只掉不炼的 3 味收藏
export const CHAPTERS = cfg.records.fate.chapters.map(s => s.replace(/^第 \d 章：/, ''));
const HERB_COST = 8, MON_COST = 5;
// 击杀门槛：模拟里本段累计 200 杀；游戏历练节奏 ×P（每杀掉率 ÷P），门槛跟着 ×P 才等价
export const MON_KILLS = 200 * (adventureConfig._pace?.factor ?? 1);

const fail = m => { throw Object.assign(new Error(m), {status: 400}); };
const cx = state => {
  const c = state.cx ??= {};
  c.herb ??= []; c.pill ??= []; c.extra ??= []; c.gear ??= []; c.mon ??= {}; c.chap ??= [];
  return c;
};

// ---------- 计数 ----------
export function codexCounts(state) {
  const c = cx(state), regTot = Object.values(c.mon).reduce((a, n) => a + n, 0);
  return {herb: c.herb.length, pill: c.pill.length, extra: c.extra.length, gear: c.gear.length, gf: Object.keys(state.ownedManuals ?? {}).length,
    monster: regTot, segFull: Object.values(c.mon).filter(n => n >= CELLS).length, chapter: c.chap.length};
}

// ---------- 奖励公式（w11 rewards，全部 × tier_mult） ----------
const R = cfg.rewards;
const ITEM = [0.0008, 0.0012, 0.0017, 0.0022, 0.0026], STAGE = [0.0030, 0.0040, 0.0050, 0.0060, 0.0075], STAGE_AT = [5, 10, 20, 30, 35], QSET = 0.0030;
const D_ITEM = [0.00025, 0.00035, 0.0005, 0.00065, 0.00085], D_STAGE = [0.0010, 0.0012, 0.0015, 0.0018, 0.0018], D_QSET = 0.09;
const C_ITEM = [0.0002, 0.0004, 0.0006, 0.0008, 0.0011], C_STAGE = [0.0007, 0.0009, 0.0011, 0.0013, 0.0013], C_QSET = 0.06;
const PP_CAP = 3.0 * TIER;
// 下 / 中 / 极 三档丹方的炉时系数（PILL_SPEED_RATE_V372）
const SPEED = {'下品': 0.0016, '中品': 0.0020, '极品': 0.0030}, SPEED_EXTRA = 0.0020;

function gearLine(c, slotIdx, item, stage, qset) {
  const own = c.gear.map(k => k.split('-').map(Number)).filter(([, s]) => s === slotIdx);
  const items = own.reduce((a, [, , g]) => a + item[g], 0);
  const n = own.length, st = STAGE_AT.reduce((a, at, i) => a + (n >= at ? stage[i] : 0), 0);
  const sets = Array.from({length: GRADES}, (_, g) => c.gear.filter(k => +k.split('-')[2] === g).length >= TIERS * SLOTS.length ? qset : 0).reduce((a, b) => a + b, 0);
  return items + st + sets;
}

export function codexBonus(state, catalog) {
  const n = codexCounts(state), c = cx(state), t = TIER;
  const enh = slot => Math.min(1.5, 1 + 0.05 * (ring(state).upgrade?.[slot] ?? 0));   // 强化收藏：按当前佩戴强化等级，封顶 ×1.5
  let furn = 0;
  for (const id of c.pill) { const g = catalog?.pills?.get(id)?.grade; furn += SPEED[g] ?? 0; }
  const luck = Math.min(100, 5 * n.chapter + 5 * n.segFull + 20 * (n.gear >= TIERS * SLOTS.length * GRADES) + 20 * (n.gf >= 92));
  return {
    counts: n, luck,
    fateMult: Math.min(1.5, 1 + 0.05 * (luck / 10)),
    cult: 1 + t * (0.001 * n.gf + 0.01 * Math.floor(n.gf / 10) + 0.018 * (n.gf >= 92)),
    grow: 1 - t * 0.002 * n.herb,
    yield: 1 + t * 0.04 * Math.floor(n.herb / 10),
    alchExp: 1 + t * 0.04 * Math.floor(n.pill / 10),
    furnTime: 1 - t * (furn + SPEED_EXTRA * n.extra),
    succPp: t * 0.02 * Math.floor(n.pill / 10) * 100,   // 炼丹成功率加的百分点
    atk: t * gearLine(c, 0, ITEM, STAGE, QSET) * enh('weapon'),
    def: t * gearLine(c, 1, ITEM, STAGE, QSET) * enh('robe'),
    hp: t * gearLine(c, 2, ITEM, STAGE, QSET) * enh('charm'),
    critPp: Math.min(PP_CAP, t * gearLine(c, 0, C_ITEM, C_STAGE, C_QSET) * enh('weapon')),
    dodgePp: Math.min(PP_CAP, t * gearLine(c, 3, D_ITEM, D_STAGE, D_QSET) * enh('shoes')),
    dmgVs: 1 + t * 0.0008 * n.monster,
    dmgTaken: 1 - t * 0.008 * Math.floor(n.monster / 20),
  };
}

// ---------- 登记 ----------
export function registerHerb(state, catalog, name) {
  const c = cx(state);
  if (![...catalog.herbs.values()].some(h => h.name === name)) fail('没有这种灵草');
  if (c.herb.includes(name)) fail('已登记');
  // 先交年份低、品质低的
  const keys = Object.keys(state.herbs ?? {}).filter(k => { try { return JSON.parse(k)[0] === name; } catch { return false; } })
    .sort((a, b) => { const [, ya, qa] = JSON.parse(a), [, yb, qb] = JSON.parse(b); return ya - yb || String(qa).localeCompare(String(qb)); });
  const have = keys.reduce((a, k) => a + state.herbs[k], 0);
  if (have < HERB_COST) fail(`${name}不足 ${HERB_COST} 株`);
  let left = HERB_COST;
  for (const k of keys) { const use = Math.min(left, state.herbs[k]); state.herbs[k] -= use; if (!state.herbs[k]) delete state.herbs[k]; left -= use; if (!left) break; }
  c.herb.push(name);
  return `百草录登记：${name}（交 ${HERB_COST} 株）`;
}
export function registerPill(state, catalog, pillId) {
  const c = cx(state), extra = EXTRA_PILLS.includes(pillId);
  const p = catalog.pills.get(pillId);
  if (!p || (!extra && !p.recipe_id)) fail('这枚丹药不能登记');
  if ((extra ? c.extra : c.pill).includes(pillId)) fail('已登记');
  if (!((state.pills?.[pillId] ?? 0) > 0)) fail(`没有${p.name}`);
  if (--state.pills[pillId] === 0) delete state.pills[pillId];
  const doses = state.pillDoses?.[pillId]; if (doses?.length && --doses[0].quantity <= 0) { doses.shift(); if (!doses.length) delete state.pillDoses[pillId]; }
  (extra ? c.extra : c.pill).push(pillId);
  return `百丹录登记：${p.name}`;
}
export const gearKey = (tier, slot, grade) => `${tier}-${SLOTS.indexOf(slot)}-${grade}`;
export function registerGear(state, catalog, itemId) {
  const c = cx(state), r = ring(state), it = r.gear[itemId];
  const d = it && catalog.equipment.get(it.definitionId);
  if (!d) fail('没有这件装备');
  if (Object.values(r.worn).includes(itemId)) fail('穿着的装备不能交');
  const key = gearKey(d.tier, d.slot, it.grade);
  if (c.gear.includes(key)) fail('已登记');
  delete r.gear[itemId];
  c.gear.push(key);
  return `百兵录登记：${d.tier}阶${d.name ?? d.slot}`;
}
export function registerMonster(state, band) {
  const c = cx(state), b = Number(band);
  if (!Number.isInteger(b) || b < 1 || b > BANDS) fail('没有这一段');
  const done = c.mon[b] ?? 0;
  if (done >= CELLS) fail('本段已登记满');
  if ((state.bandKills?.[b] ?? 0) < MON_KILLS) fail(`本段累计击杀满 ${MON_KILLS} 只后才能登记`);
  const mats = state.loot?.materials?.[b] ?? 0;
  if (mats < MON_COST) fail(`${b}段妖材不足 ${MON_COST} 份`);
  state.loot.materials[b] = mats - MON_COST;
  c.mon[b] = done + 1;
  return `万妖录登记：${b}段第 ${done + 1} 格（交妖材 ${MON_COST} 份）`;
}
// 天机录：机缘事件触发即登记一章（无消耗）
export function codexChapter(state, ch) { const c = cx(state); if (!c.chap.includes(ch)) { c.chap.push(ch); return true; } return false; }
export function countBandKills(state, tier, n) { if (n > 0) { const k = state.bandKills ??= {}; k[tier] = (k[tier] ?? 0) + n; } }

// 一键登记：能交的都交（灵草、丹药、没穿的装备、妖材）
export function registerAll(state, catalog) {
  const c = cx(state), got = [];
  const tryDo = f => { try { f(); return true; } catch { return false; } };
  for (const h of catalog.herbs.values()) if (!c.herb.includes(h.name) && tryDo(() => registerHerb(state, catalog, h.name))) got.push('草');
  for (const [id, n] of Object.entries(state.pills ?? {})) if (n > 0 && tryDo(() => registerPill(state, catalog, id))) got.push('丹');
  const r = ring(state), worn = new Set(Object.values(r.worn));
  for (const id of Object.keys(r.gear)) if (!worn.has(id) && tryDo(() => registerGear(state, catalog, id))) got.push('兵');
  for (let b = 1; b <= BANDS; b++) while (tryDo(() => registerMonster(state, b))) got.push('妖');
  if (!got.length) fail('暂时没有能登记的');
  const k = s => got.filter(x => x === s).length;
  return '登记：' + [['灵草', '草'], ['丹药', '丹'], ['装备', '兵'], ['妖兽', '妖']].filter(([, s]) => k(s)).map(([n, s]) => `${n} ${k(s)}`).join('、');
}

// 给界面：每录已登记什么、还能登记什么、当前加成、下一档
export function codexView(state, catalog) {
  const c = cx(state), b = codexBonus(state, catalog), r = ring(state), worn = new Set(Object.values(r.worn));
  const herbHave = {};
  for (const [k, n] of Object.entries(state.herbs ?? {})) { try { const name = JSON.parse(k)[0]; herbHave[name] = (herbHave[name] ?? 0) + n; } catch {} }
  const spareGear = {};
  for (const [id, it] of Object.entries(r.gear)) { if (worn.has(id)) continue; const d = catalog.equipment.get(it.definitionId); if (d) { const k = gearKey(d.tier, d.slot, it.grade); if (!c.gear.includes(k)) spareGear[k] ??= id; } }
  return {...structuredClone(c), bonus: b, herbHave, spareGear, bandKills: state.bandKills ?? {}, monKills: MON_KILLS, chapters: CHAPTERS,
    pillSlots: [...catalog.recipes.values()].map(x => x.pillId), extraPills: EXTRA_PILLS,
    full: cfg.reference_values.full_completion};
}
