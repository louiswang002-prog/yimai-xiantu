// 历练 2.5D 画面（lilian/lilian.js）的服务端"剧本"（Louis 2026-12-01）：
// 画面只播放，伤害、暴击、妖兽血量、回击、掉落全在这里按本场存档算好。
// 每只妖兽一份：{k, monster, hero, rounds:[{skill, hits:[{dmg,crit}], monHp, counter}], drops, stones, dropsRaw}
// - 同一场同一只怪，任何时候算出来都一样（按场次编号和击杀序号做确定性随机，不动存档里的随机数）。
// - 总伤害 = 妖兽显示血量；回击按开场时算好的承伤（hero.gross / evasion），与战败判定同式。
// - 掉落就是开场时预掷好的 run.events，只发已经打完的那几只（不剧透）。
import {adventureView, activeSkill} from './adventure-service.mjs';

// lilian.js 里 SKILLS 表每个技能打几下（lilian-script.test.mjs 会对照 lilian.js 校验，改技能表时两边一起改）
export const LILIAN_HITS = {基础剑诀:1, 青莲剑气:2, 烈焰剑诀:2, 离火术:1, 寒冰锥:3, 御剑术:2, 青冥旋风:4, 震天波:1, 九天雷引:1, 紫霄神雷:3, 万剑归宗:9};
// 功法元素 → 画面技能
const EL_SKILL = {金:'御剑术', 风:'青冥旋风', 光:'紫霄神雷', 雷:'九天雷引', 暗:'震天波', 混沌:'万剑归宗', 火:'离火术', 冰:'寒冰锥', 木:'青莲剑气'};
const guessEl = n => /火|炎|焚/.test(n) ? '火' : /雷|霄/.test(n) ? '雷' : /冰|寒/.test(n) ? '冰' : /剑|金|兵/.test(n) ? '金'
  : /幽|冥|魂|死/.test(n) ? '暗' : /光|明|照/.test(n) ? '光' : /混沌|开天|本源/.test(n) ? '混沌' : /风/.test(n) ? '风' : null;
const Q_ORDER = ['凡品', '良品', '精品', '灵品', '仙品', '神品'];
export const MONSTER_NAMES = [['青狼', '獠牙野猪', '赤尾狐', '山野毒蜂群', '黑风熊王'], ['影豹', '铁甲蜥', '青鳞蛇', '尸蝠群', '碧眼蟒王'],
  ['骨狼', '石傀儡', '游魂', '蚀金蚁群', '遗迹守护者'], ['雷翼鹰', '玄龟', '云中鹤妖', '幻蝶群', '雷鹏王'], ['炎狮', '熔岩巨人', '冰魄狐', '火鸦群', '赤炎麒麟'],
  ['魔将', '天兵傀儡', '虚空鳐', '天魔虫群', '堕天魔君'], ['噬星蛟', '混沌兽', '虚无之影', '太古凶虫群', '饕餮']];
const GEAR_ICON = {weapon:'jsword', robe:'robe', charm:'pendant', shoes:'robe'};
const GEAR_SLOT = {weapon:'武器', robe:'法衣', charm:'护符', shoes:'鞋履'};
const GRADE = ['凡品', '良品', '精品', '灵品', '仙品'];
const toLilianQ = g => [0, 1, 1, 2, 3][g] ?? 3;   // 我们五档 → 画面四档（白 / 蓝 / 紫 / 金）

// 确定性随机：同场同怪同一处，永远同一个数
const rnd = (a, b, c) => { let h = (a * 73856093) ^ (b * 19349663) ^ (c * 83492791); h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };

// 画面上的技能：只有生效的那一门主修技能（FINAL5：只取 rate × (mult − 1) 最大的一个），按元素对应 lilian 技能名
export function heroSkill(state, catalog) {
  const sk = activeSkill(state, catalog);
  if (!sk) return null;
  const el = sk.el ?? guessEl(sk.gongfa ?? '') ?? guessEl(sk.name ?? '');
  return {...sk, lilian:EL_SKILL[el] ?? '青莲剑气'};
}
// 画面暴击（只影响数字分布，总伤害仍 = 妖兽血量）：基础 12%，每门主修暴击功法 +3%，最多 30%；暴击一下按 ×1.5 分量
const critOf = (state, catalog) => Math.min(.3, .12 + .03 * Object.keys(state.ownedManuals ?? {}).filter(id => catalog.manuals.get(id)?.main_stat === '暴击').length);

export function dropsOf(e, catalog, recipeName = id => catalog.recipes.get(id)?.name ?? id) {
  if (!e) return [];
  const out = [];
  if (e.gear) out.push({name:`${GRADE[e.gear.grade] ?? ''}·${catalog.equipment?.get(`EQ-${e.gear.slot}-${e.gear.tier}`)?.name ?? `${e.gear.tier}阶${GEAR_SLOT[e.gear.slot] ?? '装备'}`}`, quality:toLilianQ(e.gear.grade), icon:GEAR_ICON[e.gear.slot] ?? 'robe', kind:'gear'});
  for (const id of e.recipes ?? []) out.push({name:'丹方·' + recipeName(id), quality:2, icon:'orb', kind:'recipe', id});
  if (e.pill) out.push({name:'稀有丹药', quality:3, icon:'orb', kind:'pill'});
  if (e.fragment) out.push({name:'功法碎片', quality:2, icon:'pendant', kind:'fragment'});
  if (e.pages) out.push({name:'功法残页', quality:1, icon:'pendant', kind:'pages'});
  if (e.seeds) out.push({name:`种子 ×${e.seeds}`, quality:0, icon:'orb', kind:'seeds'});
  if (e.enhanceStones) out.push({name:`强化石 ×${e.enhanceStones}`, quality:1, icon:'stone', kind:'enhance'});
  if (e.materials) out.push({name:'妖材', quality:0, icon:'stone', kind:'materials'});
  return out;
}

// 《02 规格》逐击：每秒一击，出手次数 = 单只战斗秒数（向上取整，最多 300）；主修技能每 5 秒放一次（按本场累计出手计，跨怪不重置），
// 每次放都有特效；技能一击的分量 = 5 × 期望倍率 − 4，这样每 5 秒的总伤害与期望倍率一致。妖兽每 2 秒回击一次。
// 每一步带 at（本只战斗开始后的毫秒），画面按真实时间播放。finished=false 时（正在打的这只）不给掉落。
export function fightScript(state, catalog, run, view, k, finished = true) {
  const tier = run.tier ?? 1, slot = k % 5, seed = (run.serial ?? 0) * 100003 + (run.startedAt % 1e9);
  const r = (i, j) => rnd(seed, k * 7919 + i, j);
  const grow = run.show ? 2 ** (k / run.show.N) : 1;   // FINAL9：从第 1 只到第 N 只逐渐涨到 2 倍
  const name = MONSTER_NAMES[tier - 1]?.[slot] ?? '妖兽', hp = Math.max(1, Math.round((view.monsterHp ?? 1000) * grow));
  const fightMs = Math.max(500, run.show ? view.fightMs : run.fightMs ?? (run.killMs - (view.travelMs ?? 0))), fightS = fightMs / 1000;
  const sk = heroSkill(state, catalog), crit = critOf(state, catalog);
  const N = Math.max(1, Math.min(300, Math.ceil(fightS - 1e-9)));
  const W = sk ? Math.max(1, 5 * sk.dmgMult - 4) : 1;
  const attacks = Array.from({length:N}, (_, i) => {
    const cast = !!sk && (k * N + i) % 5 === 4 && (!(run.skillQi?.ratio < 1) || r(i, 9) < run.skillQi.ratio), skill = cast ? sk.lilian : '基础剑诀', n = LILIAN_HITS[skill] ?? 1, mult = cast ? W : 1;
    const hits = Array.from({length:n}, (_, j) => { const c = r(i * 13 + j, 4) < crit; return {w:mult / n * (c ? 1.5 : 1) * (.9 + .2 * r(i * 13 + j, 5)), crit:c}; });
    return {type:'attack', at:Math.round((i + 1) * fightMs / N), skill, gongfa:cast ? sk.gongfa : null, skillName:cast ? sk.name : null, hits};
  });
  // 每一击按真实伤害（run.strike = 每秒一击的期望伤害）；最后一击收尾（补足剩余血量）；前面的合计若已超过血量，就整体压低
  const unit = run.strike ?? hp / N, wOf = x => x.hits.reduce((b, h) => b + h.w, 0);
  const pre = attacks.slice(0, -1).reduce((a, x) => a + wOf(x), 0) * unit, scale = pre > hp * .95 ? hp * .95 / pre : 1;
  let left = hp;
  attacks.forEach((x, i) => {
    if (i === N - 1) { const w = wOf(x); x.hits.forEach((h, j) => { h.dmg = j === x.hits.length - 1 ? 0 : Math.max(1, Math.round(left * h.w / w)); }); x.hits.at(-1).dmg = Math.max(1, left - x.hits.slice(0, -1).reduce((a, h) => a + h.dmg, 0)); }
    else for (const h of x.hits) h.dmg = Math.max(1, Math.round(h.w * unit * scale));
    for (const h of x.hits) { left -= h.dmg; delete h.w; }
    x.monHp = Math.max(0, left);
  });
  attacks.at(-1).monHp = 0;
  // 妖兽回击：每 2 秒一下，次数 = max(1, ⌈交手秒数 ÷ 2⌉)；闪避演成"未命中"，期望总承伤 = 本只承伤
  const H = (run.show ? view.hero : run.hero) ?? {hp:1000, gross:0, regen:0, evasion:0}, max = Math.max(1, H.hp || 1000), ev = H.evasion ?? 0;
  let frac = 1; for (let j = 0; j < Math.min(k, 400); j++) frac = Math.min(1, frac - (H.gross ?? 0) + (H.regen ?? 0));
  const heroStart = Math.round(Math.max(0, frac) * max);
  const C = Math.max(1, Math.ceil(fightS / 2)), per = (H.gross ?? 0) / Math.max(.05, 1 - ev) / C;
  let heroHp = heroStart;
  const counters = Array.from({length:C}, (_, i) => {
    const at = Math.min(fightMs - 1, Math.round(fightMs * (i + .5) / C));
    if (r(100 + i, 9) < ev) return {type:'dodge', at};
    const dmg = Math.round(per * max); heroHp = Math.max(0, heroHp - dmg); return {type:'hurt', at, dmg, crit:false, hp:heroHp};
  });
  const steps = [...attacks, ...counters].sort((a, b) => a.at - b.at || (a.type === 'attack' ? 1 : -1));
  // FINAL9：k 是画面上的第几只小怪；只在每个单位的最后一只小怪弹一次战利品（一个单位的全部收益）
  let e = null, stones, junkOut;
  if (run.show?.kOld > 0) {
    const K = run.show.kOld, N = run.show.N, u1 = Math.floor((k + 1) * K / N), u0 = Math.floor(k * K / N), last = u1 > u0;
    e = finished && last ? (run.events ?? []).filter(x => x.k === u1 - 1) : null;
    if (e && e.length > 1) e = e.reduce((a, x) => ({...a, ...x, gear:a.gear ?? x.gear, materials:(a.materials ?? 0) + (x.materials ?? 0), pages:(a.pages ?? 0) + (x.pages ?? 0)}), {}); else e = e?.[0] ?? null;
    const pu = run.stonesPerKill + (run.junkPerKill ?? 0); stones = last ? Math.round(u1 * pu) - Math.round(u0 * pu) : 0;   // 含杂物（画面再拆开显示）
    junkOut = last ? Math.round(u1 * (run.junkPerKill ?? 0)) - Math.round(u0 * (run.junkPerKill ?? 0)) : 0;
  } else {
    e = finished ? (run.events ?? []).find(x => x.k === k) : null;
    const per1 = run.stonesPerKill + (run.junkPerKill ?? 0);
    stones = Math.round((k + 1) * per1) - Math.round(k * per1);
    junkOut = Math.round((k + 1) * (run.junkPerKill ?? 0)) - Math.round(k * (run.junkPerKill ?? 0));
  }
  // monster.kind：怪物图 lilian/mon/m<段><第几只>_*.webp，没图时画面用狼
  return {k, finished, monster:{name, lv:(tier - 1) * 9 + slot * 2 + 1, hp, maxHp:hp, kind:`m${tier}${slot + 1}`, tier}, hero:{hp:heroStart, maxHp:max},
    travelMs:view.travelMs ?? 0, fightMs, steps, drops:dropsOf(e, catalog), stones, junk:junkOut, dropsRaw:e ?? null};
}

// GET adventure-script?from=k：从第 k 只起最多 2 只——已经打完的给全（含掉落），正在打的那只也给（不含掉落），画面按真实时间播
export function adventureScript(state, catalog, now, from = 0) {
  const run = state.adventure, view = adventureView(state, now);
  if (!run || !view) return {active:false};
  const inProgress = now < run.endsAt ? Math.min(view.plannedKills, view.kills + 1) : view.kills;
  const start = Math.max(0, Math.floor(from) || 0), end = Math.min(inProgress, start + 2);
  const scripts = []; for (let k = start; k < end; k++) scripts.push(fightScript(state, catalog, run, view, k, k < view.kills));
  return {active:true, startedAt:run.startedAt, endsAt:run.endsAt, killMs:view.killMs, travelMs:view.travelMs, kills:view.kills, plannedKills:view.plannedKills, shown:view.shown ?? null, modeName:view.modeName ?? null,
    outcome:view.outcome, zoneName:run.zoneName, tier:run.tier, layer:run.layer ?? 1, stonesPerKill:view.stonesPerKill, junkPerKill:view.junkPerKill ?? 0, scripts};
}
