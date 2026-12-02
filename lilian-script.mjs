// 历练 2.5D 画面（lilian/lilian.js）的服务端"剧本"（Louis 2026-12-01）：
// 画面只播放，伤害、暴击、妖兽血量、回击、掉落全在这里按本场存档算好。
// 每只妖兽一份：{k, monster, hero, rounds:[{skill, hits:[{dmg,crit}], monHp, counter}], drops, stones, dropsRaw}
// - 同一场同一只怪，任何时候算出来都一样（按场次编号和击杀序号做确定性随机，不动存档里的随机数）。
// - 总伤害 = 妖兽显示血量；回击按开场时算好的承伤（hero.gross / evasion），与战败判定同式。
// - 掉落就是开场时预掷好的 run.events，只发已经打完的那几只（不剧透）。
import {adventureView} from './adventure-service.mjs';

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

// 能在画面里施展的功法：已学会、主属性是攻击或暴击
export function heroSkills(state, catalog) {
  const rows = Object.keys(state.ownedManuals ?? {}).map(id => catalog.manuals.get(id)).filter(m => m && ['攻击', '暴击'].includes(m.main_stat));
  const skills = rows.map(m => { const el = m.skill?.element_name ?? guessEl(m.name);
    return {gongfa:m.name, skill:EL_SKILL[el] ?? '青莲剑气', mult:m.skill?.mult ?? 1.3 + .3 * Math.max(0, Q_ORDER.indexOf(m.quality))}; });
  return {skills, crit:Math.min(.3, .12 + .03 * rows.filter(m => m.main_stat === '暴击').length)};
}

export function dropsOf(e, catalog, recipeName = id => catalog.recipes.get(id)?.name ?? id) {
  if (!e) return [];
  const out = [];
  if (e.gear) out.push({name:`${e.gear.tier}阶${GRADE[e.gear.grade] ?? ''}${GEAR_SLOT[e.gear.slot] ?? '装备'}`, quality:toLilianQ(e.gear.grade), icon:GEAR_ICON[e.gear.slot] ?? 'robe', kind:'gear'});
  for (const id of e.recipes ?? []) out.push({name:'丹方·' + recipeName(id), quality:2, icon:'orb', kind:'recipe', id});
  if (e.pill) out.push({name:'稀有丹药', quality:3, icon:'orb', kind:'pill'});
  if (e.fragment) out.push({name:'功法碎片', quality:2, icon:'pendant', kind:'fragment'});
  if (e.pages) out.push({name:'功法残页', quality:1, icon:'pendant', kind:'pages'});
  if (e.seeds) out.push({name:`种子 ×${e.seeds}`, quality:0, icon:'orb', kind:'seeds'});
  if (e.enhanceStones) out.push({name:`强化石 ×${e.enhanceStones}`, quality:1, icon:'stone', kind:'enhance'});
  if (e.materials) out.push({name:'妖材', quality:0, icon:'stone', kind:'materials'});
  return out;
}

export function fightScript(state, catalog, run, view, k) {
  const tier = run.tier ?? 1, slot = k % 5, seed = (run.serial ?? 0) * 100003 + (run.startedAt % 1e9);
  const name = MONSTER_NAMES[tier - 1]?.[slot] ?? '妖兽', hp = Math.round(view.monsterHp ?? 1000);
  const fightS = (run.fightMs ?? (run.killMs - (view.travelMs ?? 0))) / 1000;
  const {skills, crit} = heroSkills(state, catalog);
  const R = Math.max(1, Math.min(6, Math.round(fightS / 1.6)));
  // 每一回合：基础剑诀或随机一门功法；每一下的分量 = 倍率 × 暴击 × 浮动，最后按妖兽血量分摊
  const rounds = Array.from({length:R}, (_, i) => {
    const use = skills.length && rnd(seed, k * 31 + i, 2) < .35 ? skills[Math.floor(rnd(seed, k * 31 + i, 3) * skills.length)] : null;
    const skill = use?.skill ?? '基础剑诀', n = LILIAN_HITS[skill] ?? 1, mult = use?.mult ?? 1;
    const hits = Array.from({length:n}, (_, j) => { const c = rnd(seed, k * 131 + i * 13 + j, 4) < crit; return {w:mult / n * (c ? 2 : 1) * (.9 + .2 * rnd(seed, k * 131 + i * 13 + j, 5)), crit:c}; });
    return {skill, gongfa:use?.gongfa ?? null, hits};
  });
  const total = rounds.reduce((a, r) => a + r.hits.reduce((b, h) => b + h.w, 0), 0);
  let left = hp;
  for (const r of rounds) { for (const h of r.hits) { h.dmg = Math.max(1, Math.round(hp * h.w / total)); left -= h.dmg; delete h.w; } r.monHp = Math.max(0, left); }
  rounds.at(-1).monHp = 0;
  // 修士气血：每杀承伤 gross、杀后回血 regen（与服务端战败判定同式）；回击平分这一只的承伤，闪掉的那下为 0
  const H = run.hero ?? {hp:1000, gross:0, regen:0, evasion:0}, max = Math.max(1, H.hp || 1000), ev = H.evasion ?? 0;
  let frac = 1; for (let j = 0; j < Math.min(k, 400); j++) frac = Math.min(1, frac - (H.gross ?? 0) + (H.regen ?? 0));
  frac = Math.max(0, frac);
  const heroStart = Math.round(frac * max), per = (H.gross ?? 0) / Math.max(.05, 1 - ev) / Math.max(1, R - 1);
  let heroHp = heroStart;
  rounds.forEach((r, i) => {
    if (i === R - 1) { r.counter = null; return; }
    if (rnd(seed, k * 17 + i, 9) < ev) { r.counter = {dodge:true}; return; }
    const dmg = Math.round(per * max); heroHp = Math.max(0, heroHp - dmg); r.counter = {dmg, crit:false, hp:heroHp};
  });
  const e = (run.events ?? []).find(x => x.k === k);
  const stones = Math.round((k + 1) * run.stonesPerKill) - Math.round(k * run.stonesPerKill);
  return {k, monster:{name, lv:(tier - 1) * 9 + slot * 2 + 1, hp, maxHp:hp, kind:'wolf', tier}, hero:{hp:heroStart, maxHp:max},
    rounds, drops:dropsOf(e, catalog), stones, dropsRaw:e ?? null};
}

// GET adventure-script?from=k：从第 k 只起、已经打完的最多 6 只的剧本
export function adventureScript(state, catalog, now, from = 0) {
  const run = state.adventure, view = adventureView(state, now);
  if (!run || !view) return {active:false};
  const start = Math.max(0, Math.floor(from) || 0), end = Math.min(view.kills, start + 6);
  const scripts = []; for (let k = start; k < end; k++) scripts.push(fightScript(state, catalog, run, view, k));
  return {active:true, startedAt:run.startedAt, endsAt:run.endsAt, killMs:run.killMs, kills:view.kills, plannedKills:run.kills,
    outcome:view.outcome, zoneName:run.zoneName, tier:run.tier, stonesPerKill:run.stonesPerKill, scripts};
}
