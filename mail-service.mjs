// 邮件（Louis 2026-12-01）：先用来发新手礼包；以后系统补偿、活动奖励也走这里。
// state.mail = [{id, title, body, from, at, items, claimed}]，点"领取"才入账。
// 新手礼包：一阶良品装备四件套（领取时空位或更差的同阶装备自动换上）、两炉聚气散的灵草、一段种子 ×3、灵石 2,000、筑基丹 ×1。
// 只发给还在炼气的号（已经筑基的老号不发），每个号只发一次（state.newbieMail）。
import {ring, addStack} from './inventory.mjs';
import {PET_IDS, ensurePet} from './pets.mjs';
import {realmPillId} from './w01-rules.mjs';
// 新手礼包的筑基丹 = 中品筑基丹（变更补丁第 5 条：送 1 颗中品，突破筑基 +20%，不是必成）
export const ZHUJI_PILL = realmPillId(1, 1);
export const QI_PILL = 'PILL-003';   // 回灵丹（下品回气丹）
const SLOTS = ['weapon', 'robe', 'charm', 'shoes'];
const fail = m => Object.assign(new Error(m), {status: 400});

export function newbieGift(catalog) {
  const recipe = catalog.recipes.get('RECIPE-001'), herbs = [];
  for (const line of recipe?.ingredients ?? []) herbs.push({herbId: line.herbId, name: catalog.herbs.get(line.herbId)?.name, year: 100, quality: '凡', n: line.quantity * 2});
  const gear = SLOTS.map(slot => [...catalog.equipment.values()].find(d => d.slot === slot && d.tier === 1)).filter(Boolean).map(d => ({definitionId: d.id, grade: 1}));
  // 攻击功法：炼气可学的最低级攻击主修（太玄引气诀 GF-001，凡品，带技能「太玄一气」）—— Louis 2026-12-01 追加
  // FINAL8（W-01 newbie_gift.gift_qi_pills）：再送 5 颗下品回灵丹，筑基后技能耗灵气时回气用
  return {stones: 2000, seeds: {1: 3}, herbs, gear, pills: {[ZHUJI_PILL]: 1, [QI_PILL]: 5}, manuals: ['GF-001']};
}

// 邮件里给玩家看的清单：[{icon, name, n, q}]（q 是品级色 0 白 1 绿 3 紫…）
const SLOT_NAME = {weapon: '武器', robe: '法衣', charm: '护符', shoes: '鞋履'};
export function mailLines(it, catalog) {
  const out = [];
  for (const g of it.gear ?? []) { const d = catalog.equipment.get(g.definitionId); if (d) out.push({icon: `${d.slot}_1`, name: `良品·${d.name ?? SLOT_NAME[d.slot]}`, n: 1, q: g.grade}); }
  for (const id of it.manuals ?? []) { const m = catalog.manuals.get(id); if (m) out.push({icon: 'gf_' + id, fallback: 'entry_gongfa', name: `功法《${m.name}》`, n: 1, q: 0}); }
  for (const [id, n] of Object.entries(it.pills ?? {})) out.push({icon: id === QI_PILL ? 'pill_qi_1' : 'pill_bt_2', fallback: 'icon_pills', name: (catalog.pills.get(id)?.grade ?? '') + (catalog.pills.get(id)?.name ?? id), n, q: 2});
  for (const h of it.herbs ?? []) out.push({icon: 'herb_' + String(Number(h.herbId.slice(-3))).padStart(3, '0'), fallback: 'stage_seedling', name: `百年${h.name}`, n: h.n, q: 0});
  for (const [tier, n] of Object.entries(it.seeds ?? {})) out.push({icon: 'icon_seed_bag', name: `${'一二三四五六七'[tier - 1] ?? ''}段灵草种子`, n, q: 0});
  if (it.pages) out.push({icon: 'icon_manual_page', name: '功法残页', n: it.pages.n, q: 1});
  if (it.pets) out.push({icon: 'pet_deer_sit', fallback: 'icon_pet', name: '全部灵宠', n: PET_IDS.length, q: 3});
  if (it.stones) out.push({icon: 'icon_stone', name: '灵石', n: it.stones, q: 0});
  return out;
}

export function ensureNewbieMail(state, catalog, now) {
  // 旧版礼包的"必成筑基丹"（PILL-ZHUJI）一律换成中品筑基丹
  if (state.pills?.['PILL-ZHUJI']) { state.pills[ZHUJI_PILL] = (state.pills[ZHUJI_PILL] ?? 0) + state.pills['PILL-ZHUJI']; delete state.pills['PILL-ZHUJI']; }
  for (const m of state.mail ?? []) if (!m.claimed && m.items?.pills?.['PILL-ZHUJI']) { m.items.pills = {[ZHUJI_PILL]: m.items.pills['PILL-ZHUJI']}; m.lines = mailLines(m.items, catalog); m.body = m.body.replace('炼气十层冲击筑基时服下，必定成功', '炼气十层冲击筑基时服下，成功率 +20%'); }
  for (const m of state.mail ?? []) if (m.id === 'newbie' && !m.claimed && m.items?.pills && !m.items.pills[QI_PILL]) {
    m.items.pills[QI_PILL] = 5; m.lines = mailLines(m.items, catalog); if (!m.body.includes('回灵丹')) m.body = m.body.replace(/。$/, '；回灵丹五颗，筑基后历练放技能耗灵气，不够时服下回气。'); }
  if (state.newbieMail) return;
  state.newbieMail = 1;
  if ((state.realm ?? 0) > 0) return;
  const items = newbieGift(catalog);
  (state.mail ??= []).unshift({id: 'newbie', title: '新手礼包', from: '一脉仙途', at: now, claimed: false, items, lines: mailLines(items, catalog),
    body: '道友初入仙途，特备薄礼：一套良品装备、两炉聚气散的灵草、三粒灵草种子、两千灵石、攻击功法《太玄引气诀》一部，另附中品筑基丹一枚——炼气十层冲击筑基时服下，成功率 +20%；回灵丹五颗，筑基后历练放技能耗灵气，不够时服下回气。'});
}

export function claimMail(state, catalog, mailId) {
  const mail = (state.mail ?? []).find(m => m.id === mailId);
  if (!mail) throw fail('没有这封邮件');
  if (mail.claimed) throw fail('这封邮件已经领过了');
  if (mail.expires && Date.now() > mail.expires) throw fail('这封邮件已过期');
  const it = mail.items ?? {}, got = [];
  if (it.stones) { state.spiritStones = (state.spiritStones ?? 0) + it.stones; got.push(`灵石 ${it.stones}`); }
  for (const [tier, n] of Object.entries(it.seeds ?? {})) { state.seeds ??= {}; state.seeds[tier] = (state.seeds[tier] ?? 0) + n; got.push(`种子 ×${n}`); }
  for (const h of it.herbs ?? []) {
    const key = JSON.stringify([h.name, h.year, h.quality]); state.herbs ??= {};
    state.herbs[key] = (state.herbs[key] ?? 0) + h.n; got.push(`${h.name} ×${h.n}`);
  }
  for (let [id, n] of Object.entries(it.pills ?? {})) { if (id === 'PILL-ZHUJI') id = ZHUJI_PILL; state.pills ??= {}; state.pills[id] = (state.pills[id] ?? 0) + n; got.push(`${catalog.pills.get(id)?.name ?? id} ×${n}`); }
  for (const id of it.manuals ?? []) {
    const m = catalog.manuals.get(id); if (!m) continue;
    state.ownedManuals ??= {};
    if (!Object.hasOwn(state.ownedManuals, id)) { state.ownedManuals[id] = 0; got.push(`功法《${m.name}》`); }
    else { state.ownedManuals[id] = Math.min(m.maxXp, state.ownedManuals[id] + m.maxXp * .1); got.push(`功法《${m.name}》（已有，转为修炼进度）`); }
  }
  if (it.gear?.length) {
    const r = ring(state);
    it.gear.forEach((g, i) => {
      const def = catalog.equipment.get(g.definitionId); if (!def) return;
      const id = `mail-${mail.id}-${i}`; r.gear[id] = {definitionId: g.definitionId, grade: g.grade};
      const worn = r.gear[r.worn[def.slot]], wornDef = worn && catalog.equipment.get(worn.definitionId);
      if (!worn || (wornDef?.tier === def.tier && (worn.grade ?? 0) < g.grade)) r.worn[def.slot] = id;   // 空位或同阶更差 → 自动换上
    });
    got.push(`装备 ${it.gear.length} 件（已自动穿上）`);
  }
  if (it.pages && catalog.items.has(it.pages.id)) { addStack(state, catalog, it.pages.id, it.pages.n); got.push(`功法残页 ×${it.pages.n}`); }
  if (it.pets) { ensurePet(state); const add = PET_IDS.filter(p => !state.pet.owned.includes(p)); state.pet.owned.push(...add); got.push(add.length ? `灵宠 ${add.length} 只（网页版灵宠已全部拥有）` : '灵宠（已全部拥有）'); }
  mail.claimed = true;
  return '领取成功：' + got.join('、');
}

// 网页版更新补偿（12-04）：发给发放时已经存在的账号（建号时间 ≤ COMP.cutoff），每号一封、只能领一次，30 天有效。
// 聚灵丹 ×20、网页版现有灵宠全部、功法残页 ×50、种子 ×20（按收到邮件时所在段）。玩家上线拉存档或做任何操作时投递。
export const COMP = {id: 'comp-1204', cutoff: Date.UTC(2026, 11, 4, 20, 0), days: 30, pill: 'PILL-006'};
export const compExpires = () => COMP.cutoff + COMP.days * 86400e3;
export function compEligible(createdAt) { return (createdAt ?? 0) <= COMP.cutoff; }
export function ensureCompMail(state, catalog, now, createdAt, pageId) {
  if (now < COMP.cutoff || now > compExpires() || state.compMail?.[COMP.id] || !compEligible(createdAt)) return false;
  state.compMail = {...(state.compMail ?? {}), [COMP.id]: now};
  const tier = Math.min(7, Math.floor((state.realm ?? 0) / 3) + 1);
  const items = {pills: {[COMP.pill]: 20}, pets: true, seeds: {[tier]: 20}, ...(pageId ? {pages: {id: pageId, n: 50}} : {})};
  (state.mail ??= []).unshift({id: COMP.id, title: '网页版更新补偿', from: '一脉仙途', at: now, expires: compExpires(), claimed: false, items, lines: mailLines(items, catalog),
    body: '感谢各位道友在更新期间的耐心。奉上补偿：聚灵丹二十颗、网页版现有灵宠全部、功法残页五十张、本段灵草种子二十粒。每个账号限领一次，30 天内有效。'});
  return true;
}
