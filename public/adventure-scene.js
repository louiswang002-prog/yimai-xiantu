// 一脉仙途 历练动画（W-04 配套）。画面与真实击杀一一对应：第 k 只妖兽占用 [startedAt + k·killMs, +killMs)，
// 先赶路 travelMs，再战斗；血量是服务器给的真实血量（monsterHp），伤害数字加起来正好打空血条，倒下那一刻就是服务器记的击杀。
// 攻击越高 killMs 越短（服务器按属性算），画面自然打得越快。坐标用 3 倍设计画布 1170 × 780（见美术任务书 §3）。
export const STAGE = {w:1170, h:780, ground:660, heroX:330, monsterX:840};

// 每个历练区的背景目录与怪物（按击杀序号轮换）。没有素材的区先用妖兽山脉。
// 每个历练地三档怪：1–2 段 low、3–5 段 mid、6–7 段 high（同档有多只时轮流出场）
export const ZONE_ART = {
  mountain: {bg:'bg/mountain', monsters:{low:['m01_wolf'], mid:['m09_tiger'], high:['m10_ape']}},
  valley: {bg:'bg/valley', monsters:{low:['m02_vine'], mid:['m03_bees'], high:['m11_treant']}},
  ruins: {bg:'bg/ruins', monsters:{low:['m04_golem'], mid:['m05_wraith'], high:['m12_bronze']}},
  cave: {bg:'bg/cave', monsters:{low:['m07_scorpion'], mid:['m06_guardian'], high:['m13_jadedragon']}},
  secret: {bg:'bg/secret', monsters:{low:['m08_beast'], mid:['m14_fox'], high:['m15_qilin']}},
};
export const tierBand = tier => tier >= 6 ? 'high' : tier >= 3 ? 'mid' : 'low';
const COMMON_ART = {hero:'cultivator/cultivator.png', cloud:'cultivator/cloud.png', slash:'fx/slash.png', hit:'fx/hit.png', aura:'fx/aura.png',
  fx0:'fx/fx_sword.webp', fx1:'fx/fx_thunder.webp', fx2:'fx/fx_fire.webp', fx3:'fx/fx_ice.webp',
  fx4:'fx/fx_dark.webp', fx5:'fx/fx_light.webp', fx6:'fx/fx_chaos.webp', fx7:'fx/fx_wind.webp'};

export async function loadAdventureArt(base = 'assets/adventure/') {
  const load = async file => { const image = new Image(); image.src = base + file; await image.decode(); return image; };
  const img = Object.fromEntries(await Promise.all(Object.entries(COMMON_ART).map(async ([k, f]) => [k, await load(f)])));
  img.base = base;
  img.zones = Object.fromEntries(await Promise.all(Object.entries(ZONE_ART).map(async ([id, z]) => {
    const [far, mid, ground, fg] = await Promise.all(['far', 'mid', 'ground', 'fg'].map(n => load(z.bg + '/' + n + '.png')));
    const bands = Object.fromEntries(await Promise.all(Object.entries(z.monsters).map(async ([b, list]) => [b, await Promise.all(list.map(m => load('monsters/' + m + '.png')))])));
    return [id, {far, mid, ground, fg, bands, monsters:bands.low}];
  })));
  return img;
}

const ease = t => t < 0 ? 0 : t > 1 ? 1 : t * t * (3 - 2 * t);
const lerp = (a, b, t) => a + (b - a) * t;

// run = {startedAt, endsAt, killMs, kills, travelMs, stonesPerKill, zoneId, zoneName, tier, outcome}
export function createAdventureScene(canvas, img, getRun, clock = () => Date.now(), hooks = {}) {
  const ctx = canvas.getContext('2d');
  const W = STAGE.w, H = STAGE.h;
  let wall0 = performance.now(), floats = [], lastKill = -1, fired = new Set(); const logGate = {};
  const once = key => fired.has(key) ? false : (fired.add(key), fired.size > 200 && fired.delete(fired.values().next().value), true);

  function tile(image, offset, y = 0) {
    // 左右镜像拼接成无缝长条：A | 翻转A | A …，素材两端不用手工接缝
    const w = image.width * (H / image.height);
    const period = w * 2;
    let x = -((offset % period) + period) % period;
    for (let i = 0; x < W; i++, x += w) {
      ctx.save();
      if (i % 2) { ctx.translate(x + w, y); ctx.scale(-1, 1); ctx.drawImage(image, 0, 0, w, H); }
      else ctx.drawImage(image, x, y, w, H);
      ctx.restore();
    }
  }

  function sprite(image, cx, footY, {scale = 1, rot = 0, alpha = 1, flash = 0, sx = 1, sy = 1} = {}) {
    // 角色 / 怪物画布 600 × 600，脚底在 (300, 560)
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.translate(cx, footY);
    ctx.rotate(rot);
    ctx.scale(scale * sx, scale * sy);
    ctx.drawImage(image, -300, -560);
    if (flash > 0) {
      ctx.globalCompositeOperation = 'lighter';
      ctx.globalAlpha = alpha * flash;
      ctx.drawImage(image, -300, -560);
    }
    ctx.restore();
  }

  function centered(image, x, y, {scale = 1, rot = 0, alpha = 1, sx = 1} = {}) {
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.translate(x, y);
    ctx.rotate(rot);
    ctx.scale(scale * sx, scale);
    ctx.drawImage(image, -image.width / 2, -image.height / 2);
    ctx.restore();
  }

  function shadow(x, w) {
    ctx.save();
    ctx.fillStyle = 'rgba(10,20,40,.35)';
    ctx.beginPath();
    ctx.ellipse(x, STAGE.ground + 4, w, w * .14, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  // 圆润粗体：数字用 Arial Rounded，中文用苹方中粗；描边圆角
  const ROUND = '"Arial Rounded MT Bold","SF Pro Rounded","PingFang SC","Hiragino Sans GB","Microsoft YaHei",sans-serif';
  function text(str, x, y, {size = 30, color = '#fff', align = 'center', alpha = 1, stroke = 'rgba(10,20,45,.85)', weight = 700, grad = null, glow = null} = {}) {
    ctx.save();
    ctx.globalAlpha = Math.max(0, Math.min(1, alpha));
    ctx.font = `${weight} ${size}px ${ROUND}`;
    ctx.textAlign = align;
    ctx.lineJoin = 'round';
    ctx.lineWidth = size / 4.2;
    ctx.strokeStyle = stroke;
    if (glow) { ctx.shadowColor = glow; ctx.shadowBlur = size * .5; }
    ctx.strokeText(str, x, y);
    ctx.shadowBlur = 0;
    if (grad) { const g = ctx.createLinearGradient(0, y - size * .9, 0, y + size * .1); grad.forEach((c, i) => g.addColorStop(i / (grad.length - 1), c)); ctx.fillStyle = g; }
    else ctx.fillStyle = color;
    ctx.fillText(str, x, y);
    ctx.restore();
  }

  function hud(run, now, kills) {
    ctx.save();
    const g = ctx.createLinearGradient(0, 0, 0, 120);
    g.addColorStop(0, 'rgba(8,16,40,.75)');
    g.addColorStop(1, 'rgba(8,16,40,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, W, 120);
    ctx.restore();
    text(`${run.zoneName}·${run.tier}段`, 36, 56, {size: 34, align: 'left', color: '#f3e3b3'});
    const left = Math.max(0, run.endsAt - now) / 1000;
    const mm = String(Math.floor(left / 60)).padStart(2, '0'), ss = String(Math.floor(left % 60)).padStart(2, '0');
    text(`${mm}:${ss}`, W / 2, 58, {size: 38});
    text(`击杀 ${kills}`, W - 36, 44, {size: 30, align: 'right'});
    text(`灵石 +${(kills * run.stonesPerKill).toLocaleString()}`, W - 36, 86, {size: 28, align: 'right', color: '#bfe8ff'});
  }

  // 每只妖兽：入场 ENTER 秒、倒下 DIE 秒（都在战斗段内），其余时间是交手
  // 妖兽类型（第一版按出场序号轮换；以后可在怪物表里配）：快攻 / 肉盾 / 闪避 / 群怪
  const TYPES = {
    fast: {label: '疾', fight: 2.2, swing: .45, scale: .95},
    tank: {label: '坚', fight: 3.3, swing: .8, scale: 1.1},
    evade: {label: '幻', fight: 2.8, swing: .55, scale: 1, miss: true},
    swarm: {label: '群', fight: 3.0, swing: .5, scale: 1},
    boss: {label: '王', fight: 4.2, swing: .6, scale: 1.25},
  };
  // 每段 5 张怪物图（ChatGPT 合图第 1–5 格）：快攻、肉盾、闪避、群怪、首领；第 5 波必是首领
  const TYPE_ORDER = ['fast', 'tank', 'evade', 'swarm', 'boss'];
  const tierArt = {};
  const tierMonsters = tier => { const t = Math.min(7, Math.max(1, tier | 0));
    if (!tierArt[t]) { tierArt[t] = {ready: false, list: TYPE_ORDER.map((_, i) => { const im = new Image(); im.src = (img.base ?? 'assets/adventure/') + `monsters/t${t}_${i + 1}.webp`; return im; })};
    }
    if (!tierArt[t].ready) tierArt[t].ready = tierArt[t].list.every(i => i.complete && i.naturalWidth > 0);   // 没加载完先用旧怪物图顶上
    return tierArt[t].ready ? tierArt[t].list : null; };
  const BASIC = {skill: '基础剑诀', mult: 1.3, el: null};
  const EL_FX = {金: 0, 雷: 1, 火: 2, 冰: 3, 暗: 4, 光: 5, 混沌: 6, 风: 7};
  const EL_COLOR = {金: '#ffe9a0', 风: '#b6f7cf', 光: '#fff3b0', 雷: '#d9c2ff', 暗: '#c58cff', 混沌: '#ff9ad5', 火: '#ffb15a', 冰: '#a8dcff'};
  // 第 n 段妖兽对应的境界：每段三个大境界（同服务器 bandOfRealm）
  const REALM_NAMES = ['炼气', '筑基', '金丹', '元婴', '化神', '炼虚', '合体', '大乘', '渡劫', '真仙', '玄仙', '金仙', '太乙', '大罗', '神人', '神将', '神王', '神帝', '混沌真灵', '混沌神魔', '混沌道祖'];
  const tierRealm = t => `${t}段妖兽（${REALM_NAMES[(t - 1) * 3]}～${REALM_NAMES[(t - 1) * 3 + 2]}）`;
  const MONSTER_NAMES = [['青狼', '獠牙野猪', '赤尾狐', '山野毒蜂群', '黑风熊王'], ['影豹', '铁甲蜥', '青鳞蛇', '尸蝠群', '碧眼蟒王'],
    ['骨狼', '石傀儡', '游魂', '蚀金蚁群', '遗迹守护者'], ['雷翼鹰', '玄龟', '云中鹤妖', '幻蝶群', '雷鹏王'], ['炎狮', '熔岩巨人', '冰魄狐', '火鸦群', '赤炎麒麟'],
    ['魔将', '天兵傀儡', '虚空鳐', '天魔虫群', '堕天魔君'], ['噬星蛟', '混沌兽', '虚无之影', '太古凶虫群', '饕餮']];
  const rnd = (a, b, c) => { let h = (a * 73856093) ^ (b * 19349663) ^ (c * 83492791); h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };
  const log = parts => hooks.onLog?.(parts);
  // 掉落按品质着色：白 凡 / 绿 良 / 蓝 精 / 紫 灵 / 橙 仙；丹方、丹药按稀有度
  const Q = ['#e6e6e6', '#7be07b', '#6fb8ff', '#c78cff', '#ffad4a'];
  const dropParts = e => [e.seeds && {t: `种子 ×${e.seeds}`, c: Q[1]}, e.pages && {t: '功法残页', c: Q[2]}, e.enhanceStones && {t: `强化石 ×${e.enhanceStones}`, c: Q[0]},
    e.materials && {t: '妖材', c: Q[0]}, e.fragment && {t: '功法碎片', c: Q[3]},
    e.gear && {t: `${e.gear.tier}阶${['凡品', '良品', '精品', '灵品', '仙品'][e.gear.grade]}${{weapon: '武器', robe: '法衣', charm: '护符', shoes: '鞋履'}[e.gear.slot]}`, c: Q[e.gear.grade] ?? Q[0], rare: e.gear.grade >= 3},
    ...(e.recipes ?? []).map(id => ({t: '丹方·' + (hooks.recipeName?.(id) ?? '秘方'), c: Q[3], rare: true, recipe: id})), e.pill && {t: '稀有丹药', c: Q[4], rare: true}].filter(Boolean);
  const big = n => { n = Math.round(n); for (const [v, u] of [[1e12, '兆'], [1e8, '亿'], [1e4, '万']]) if (n >= v) return +(n / v).toPrecision(3) + u; return n.toLocaleString(); };
  // 第 k 只妖兽的出手表：每一击的时间、是否被闪避、暴击、功法、伤害（总伤害 = 真实血量）
  const plans = new Map();
  function planFight(run, k, slot, fightS) {
    const key = run.startedAt + ':' + k; if (plans.has(key)) return plans.get(key);
    const type = TYPES[TYPE_ORDER[slot]], n = Math.max(1, Math.round(fightS / type.swing)), gap = fightS / n;
    const skills = run.skills ?? [];
    const hits = Array.from({length: n}, (_, i) => {
      const miss = i < n - 1 && rnd(k, i, 1) < (type.miss ? .45 : .06);
      const sk = (skills.length ? rnd(k, i, 2) < .3 : i % 3 === 2) ? (skills.length ? skills[Math.floor(rnd(k, i, 3) * skills.length)] : BASIC) : null;
      const crit = !miss && rnd(k, i, 4) < (run.crit ?? .12);
      const w = miss ? 0 : (sk ? sk.mult : 1) * (crit ? 2 : 1) * (.9 + .2 * rnd(k, i, 5));
      return {at: i * gap, miss, sk: miss ? null : sk, crit, w};
    });
    const total = hits.reduce((a, h) => a + h.w, 0), hp = run.monsterHp ?? 1000;
    let left = hp; for (const h of hits) { h.dmg = hp * h.w / total; left -= h.dmg; h.left = Math.max(0, left); }
    // 妖兽回击：约每 1.7 秒一下；按修士闪避率显示"闪避"，其余几下平分这一只的承伤（同服务端承伤式）
    const ev = run.hero?.evasion ?? 0, mn = Math.max(1, Math.round(fightS / 1.7));
    const mhits = Array.from({length: mn}, (_, i) => ({at: (i + .55) * fightS / mn, dodge: rnd(k, i, 9) < ev}));
    if (mhits.every(m => m.dodge)) mhits[0].dodge = false;
    // 每一下的伤害固定（不闪避时的承伤平分到每一下），闪掉的那下就是 0——闪避高，挨打少
    const per = (run.hero?.gross ?? .3) / Math.max(.05, 1 - ev) / mn;
    for (const m of mhits) m.loss = m.dodge ? 0 : per;
    const plan = {hits, gap, hp, type, mhits};
    plans.set(key, plan); if (plans.size > 6) plans.delete(plans.keys().next().value);
    return plan;
  }

  function skillFx(kind, x, y, a) {   // a: 0→1
    const fxi = img['fx' + kind];
    if (fxi) { ctx.save(); ctx.globalCompositeOperation = 'lighter'; const fade = a < .75 ? 1 : (1 - a) * 4;
      if (kind === 0) centered(fxi, lerp(STAGE.heroX + 160, x, ease(a * 1.4)), y, {scale: .9, alpha: fade});
      else if (kind === 1) centered(fxi, x, y - 90, {scale: 1.05, alpha: a < .1 ? a * 10 : fade});
      else if (kind === 2) centered(fxi, x, y, {scale: lerp(.45, 1.05, ease(a * 1.6)), alpha: fade});
      else if (kind === 3) centered(fxi, x, y + 60, {scale: .95, sx: 1.2, alpha: a < .15 ? a / .15 : fade});
      else if (kind === 5) centered(fxi, x, y - 110, {scale: 1.1, alpha: a < .1 ? a * 10 : fade});   // 光：从天而降的光柱
      else if (kind === 7) centered(fxi, x, y - 40, {scale: lerp(.7, 1, ease(a * 2)), alpha: a < .15 ? a / .15 : fade});   // 风：龙卷
      else centered(fxi, x, y, {scale: lerp(.4, 1.1, ease(a * 1.5)), rot: a * 2.5, alpha: fade});   // 暗 / 混沌：旋涡
      ctx.restore(); return; }
    ctx.save(); ctx.globalCompositeOperation = 'lighter';
    if (kind === 0) {   // 剑气：三道新月弧飞过
      for (let k = 0; k < 3; k++) { const px = lerp(STAGE.heroX + 120, x + 40, ease(a + k * .08)); ctx.globalAlpha = (1 - a) * .9;
        ctx.strokeStyle = '#9ff3ff'; ctx.lineWidth = 14 - k * 3; ctx.shadowColor = '#9ff3ff'; ctx.shadowBlur = 30;
        ctx.beginPath(); ctx.arc(px, y - 40 + k * 40, 90, -1.1, 1.1); ctx.stroke(); }
    } else if (kind === 1) {   // 雷击：从天而降的折线闪电
      ctx.globalAlpha = a < .5 ? 1 : (1 - a) * 2; ctx.strokeStyle = '#efe6ff'; ctx.shadowColor = '#b48cff'; ctx.shadowBlur = 40; ctx.lineWidth = 10;
      ctx.beginPath(); let px = x, py = 0; ctx.moveTo(px, py);
      for (let k = 1; k <= 7; k++) { py = y * k / 7; px = x + (k === 7 ? 0 : Math.sin(k * 12.9 + Math.floor(a * 8)) * 60); ctx.lineTo(px, py); } ctx.stroke();
      ctx.globalAlpha *= .5; ctx.fillStyle = '#d9c2ff'; ctx.beginPath(); ctx.arc(x, y, 120 * a + 40, 0, 7); ctx.fill();
    } else if (kind === 2) {   // 火焰：向外炸开的火球
      for (let k = 0; k < 14; k++) { const ang = k / 14 * 6.283, r = 40 + a * 190; ctx.globalAlpha = (1 - a);
        const g = ctx.createRadialGradient(x + Math.cos(ang) * r, y + Math.sin(ang) * r * .6, 0, x + Math.cos(ang) * r, y + Math.sin(ang) * r * .6, 46);
        g.addColorStop(0, '#fff2b0'); g.addColorStop(.4, '#ff9a3a'); g.addColorStop(1, 'rgba(255,60,0,0)'); ctx.fillStyle = g;
        ctx.beginPath(); ctx.arc(x + Math.cos(ang) * r, y + Math.sin(ang) * r * .6, 46, 0, 7); ctx.fill(); }
    } else {   // 冰封：冰晶围住妖兽
      ctx.globalAlpha = a < .7 ? .9 : (1 - a) * 3; ctx.fillStyle = 'rgba(168,220,255,.85)'; ctx.shadowColor = '#bfe8ff'; ctx.shadowBlur = 24;
      for (let k = 0; k < 8; k++) { const ang = k / 8 * 6.283, r = 150, cx = x + Math.cos(ang) * r, cy = y + Math.sin(ang) * r * .7, hgt = 60 + (k % 3) * 30;
        ctx.beginPath(); ctx.moveTo(cx, cy - hgt * Math.min(1, a * 3)); ctx.lineTo(cx - 18, cy); ctx.lineTo(cx + 18, cy); ctx.closePath(); ctx.fill(); }
    }
    ctx.restore();
  }

  function frame() {
    const now = clock();
    const wall = (performance.now() - wall0) / 1000;
    const run = getRun();
    ctx.clearRect(0, 0, W, H);
    if (!run) { requestAnimationFrame(frame); return; }
    const elapsed = Math.max(0, Math.min(now, run.endsAt) - run.startedAt);
    const done = now >= run.endsAt;
    const kills = done ? run.kills : Math.min(run.kills, Math.floor(elapsed / run.killMs));
    const defeated = done && run.outcome === 'defeat';
    // 当前这一只：k = 第几只（从 0 起），t = 进入这一只的时间段多少秒
    const killS = run.killMs / 1000, kIdx = Math.floor(elapsed / run.killMs);
    // 遇敌间隔 5–10 秒随机（Louis 2026-12-01）；每只总用时仍是服务器的 killMs，留至少 1.2 秒交手
    const baseTravel = (run.travelMs ?? 0) / 1000;
    // 交手时长 = 服务器算的真实战斗秒数（攻击越高越短），入场 / 倒下的动画从赶路里扣，赶路剩多少走多少
    let travelS, ENTER, DIE, fightS;
    if (run.fightMs != null) { ENTER = Math.min(.7, killS * .08); DIE = Math.min(.6, killS * .07);
      fightS = Math.max(.6, Math.min(run.fightMs / 1000, killS - ENTER - DIE - .4)); travelS = killS - ENTER - DIE - fightS; }
    else { travelS = baseTravel >= 5 && killS > 6.2 ? Math.min(killS - 1.2, 5 + 5 * rnd(kIdx, 3, 11)) : Math.min(baseTravel, killS * .6);
      const combatS = killS - travelS; ENTER = Math.min(.8, combatS * .2); DIE = Math.min(.7, combatS * .2); fightS = Math.max(.3, combatS - ENTER - DIE); }
    const k = Math.floor(elapsed / run.killMs), t = (elapsed - k * run.killMs) / 1000;
    const resting = !done && k >= run.kills && run.outcome !== 'defeat';   // 本场击杀已满，等结算
    const slot = k % TYPE_ORDER.length, type = TYPES[TYPE_ORDER[slot]];
    const fightStart = travelS + ENTER, fightEnd = fightStart + fightS;
    const phase = done || resting ? 'idle' : t < travelS ? 'travel' : t < fightStart ? 'enter' : t < fightEnd ? 'fight' : 'die';
    const travelling = phase === 'travel' || resting;
    const entering = phase === 'enter', fighting = phase === 'fight', dying = phase === 'die';

    scroll.t += travelling || entering ? (wall - scroll.last) : 0;
    scroll.last = wall;
    const zone = img.zones?.[run.zoneId] ?? img.zones?.mountain ?? {far:img.far, mid:img.mid, ground:img.ground, fg:img.fg, monsters:[img.monster]};
    const pool = zone.bands?.[tierBand(run.tier ?? 1)] ?? zone.monsters;
    const tm = tierMonsters(run.tier ?? 1), monster = tm ? tm[slot] : pool[((k % pool.length) + pool.length) % pool.length];
    ctx.drawImage(zone.far, 0, 0, W, H);
    tile(zone.mid, scroll.t * 40);
    tile(zone.ground, scroll.t * 140);

    const mName = (MONSTER_NAMES[(run.tier ?? 1) - 1] ?? [])[slot] ?? '妖兽';
    const plan = entering || fighting || dying ? planFight(run, k, slot, fightS) : null;
    const ft = t - fightStart;   // 交手了多少秒
    const hitN = fighting ? Math.min(plan.hits.length - 1, Math.floor(ft / plan.gap)) : -1;
    const swingAge = fighting ? ft - hitN * plan.gap : 9;
    const landed = n => n >= 0 && (n < hitN || swingAge > .25);   // 第 n 击是否已经打中（出手 .25 秒后命中）
    let lastLanded = -1; if (fighting) for (let n = hitN; n >= 0; n--) if (landed(n)) { lastLanded = n; break; }
    const hpLeft = !plan ? 1 : dying ? 0 : lastLanded < 0 ? plan.hp : plan.hits[lastLanded].left;
    const cur = fighting ? plan.hits[hitN] : null;
    // 修士气血：每杀承伤 gross、杀后回血 regen（与服务端战败判定同式）
    const HERO = run.hero, heroMax = HERO?.hp || 0;
    let heroFrac = 1; for (let j = 0; j < Math.min(k, 200); j++) heroFrac = Math.min(1, heroFrac - (HERO?.gross ?? 0) + (HERO?.regen ?? 0));
    let mAge = 9, mCur = null;
    if (fighting || dying) for (const m of plan.mhits) { if (ft >= m.at) { heroFrac -= m.loss; mAge = ft - m.at; mCur = m; } }
    heroFrac = Math.max(0, heroFrac);
    if (mCur && mAge < 1.2 && once('m' + run.startedAt + ':' + k + ':' + mCur.at)) {
      if (mCur.dodge) floats.push({kind: 'heroText', at: wall, str: '闪避', color: '#9ff3ff'});
      else floats.push({kind: 'hurt', at: wall, str: '-' + big(mCur.loss * heroMax), dx: (rnd(k, mCur.at * 10, 7) - .5) * 80});
    }

    if (entering && once('e' + run.startedAt + ':' + k)) log([{t: `遭遇 ${mName}`, c: '#e6d6a8'}, {t: ` · ${tierRealm(run.tier ?? 1)} · 血量 ${big(plan.hp)}`, c: '#9fb3bd'}]);

    // 妖兽（群怪一次三只，按血量依次倒下）
    const count = type.count ?? 1;
    if (entering || fighting || dying) {
      const enter = ease((t - travelS) / ENTER), baseX = lerp(W + 320, STAGE.monsterX, enter);
      const hitFlash = cur && !cur.miss && swingAge > .25 && swingAge < .4 ? 1 : 0;
      const frac = plan ? 1 - hpLeft / plan.hp : 0;
      for (let j = 0; j < count; j++) {
        const off = count > 1 ? (j - 1) * 150 : 0, fy = STAGE.ground + (count > 1 ? (j % 2) * 30 - 15 : 0);
        if (count > 1 && fighting && frac > (j + 1) / count) continue;
        const dodge = cur?.miss && swingAge > .2 && swingAge < .5 ? Math.sin((swingAge - .2) / .3 * Math.PI) * 70 : 0;
        const lunge = mCur && mAge < .35 ? -Math.sin(mAge / .35 * Math.PI) * 90 : 0;
        const mx = baseX + off + dodge + lunge + (hitFlash ? Math.sin(wall * 90) * 8 : 0);
        if (dying) { const d = (t - fightEnd) / DIE; sprite(monster, mx, fy + d * 40, {scale: type.scale, alpha: Math.max(0, 1 - d * 2), flash: 1 - d}); continue; }
        shadow(mx, 170 * type.scale);
        sprite(monster, mx, fy, {scale: type.scale, sy: 1 + Math.sin(wall * (type === TYPES.fast ? 7 : 3)) * .015, flash: hitFlash * .8});
      }
      if (!dying) {   // 血条：真实血量
        const r = hpLeft / plan.hp, bx = baseX - 150, by = STAGE.ground - 330 * type.scale - 40;
        ctx.fillStyle = 'rgba(10,15,30,.75)'; ctx.fillRect(bx, by, 300, 20);
        ctx.fillStyle = r > .3 ? '#d24b4b' : '#ff7b3a'; ctx.fillRect(bx + 2, by + 2, 296 * Math.max(0, r), 16);
        text(type.label + (count > 1 ? ' ×' + count : ''), bx - 32, by + 19, {size: 30, color: '#ffd27a'});
        text(`${big(hpLeft)} / ${big(plan.hp)}`, bx + 150, by - 10, {size: 24, color: '#f0e6d0'});
        text(`${mName} · ${tierRealm(run.tier ?? 1)}`, bx + 150, by - 46, {size: 30, color: '#ffd9a0'});
      }
      if (dying && once('d' + run.startedAt + ':' + k)) floats.push({kind: 'death', at: wall, monster, scale: type.scale});
    }
    if (cur && swingAge > .25 && once('h' + run.startedAt + ':' + k + ':' + hitN)) {
      if (cur.miss) floats.push({kind: 'text', at: wall, str: '闪避', color: '#c9d2dc'});
      else {
        const sk = cur.sk, crit = cur.crit, dmg = big(cur.dmg);
        floats.push({kind: 'dmg', at: wall, str: (crit ? '暴击 ' : '') + dmg, crit, color: sk ? (EL_COLOR[sk.el] ?? '#9ff3ff') : crit ? '#ffd24a' : '#ffffff', dx: (rnd(k, hitN, 6) - .5) * 120});
        if (sk) floats.push({kind: 'skill', at: wall, n: EL_FX[sk.el] ?? 0, name: sk.skill, color: EL_COLOR[sk.el] ?? '#9ff3ff'});
        // 记录别刷屏：功法 / 暴击每 3 秒最多记一条
        if ((sk || crit) && wall - (logGate.at ?? -9) > 3) { logGate.at = wall;
          if (sk) log([{icon: sk.id ? 'gf_' + sk.id : null, c: ''}, {t: '施展', c: '#c9d6de'}, {t: `【${sk.skill}】`, c: EL_COLOR[sk.el] ?? '#9ff3ff'}, {t: `→ ${mName} `, c: '#c9d6de'}, {t: (crit ? '暴击 ' : '') + dmg, c: crit ? '#ffd24a' : '#fff'}]);
          else log([{t: '一剑暴击 ', c: '#c9d6de'}, {t: `${mName} -${dmg}`, c: '#ffd24a'}]); }
      }
    }

    // 真实击杀到账：与倒下同一刻
    if (kills > lastKill) {
      if (lastKill >= 0) for (let j = lastKill; j < kills; j++) {
        const nm = (MONSTER_NAMES[(run.tier ?? 1) - 1] ?? [])[j % TYPE_ORDER.length] ?? '妖兽';
        floats.push({kind: 'stone', at: wall, str: `+${big(run.stonesPerKill)} 灵石`});
        if (run.hero?.regen && heroMax) floats.push({kind: 'heal', at: wall + .1, str: '+' + big(run.hero.regen * heroMax)});
        const ev = (run.done ?? []).find(e => e.k === j), items = ev ? dropParts(ev) : [];
        if (items.some(x => x.rare)) floats.push({kind: 'stone', at: wall + .2, str: '稀有掉落！' + items.filter(x => x.rare).map(x => x.t).join('、')});
        log([{t: `击败 ${nm}`, c: '#e6d6a8'}, {t: '  战利品 ', c: '#9fb3bd'}, {t: `灵石 +${big(run.stonesPerKill)}`, c: '#ffe08a'}, ...items.flatMap(x => [{t: ' · ', c: '#6f8790'}, x])]);
        if (ev?.recipes?.length) hooks.onRecipe?.(ev.recipes);
        if (items.length) floats.push({kind: 'loot', at: wall + .25, str: '获得 ' + items.map(x => x.t).join('、'), color: items.reduce((c, x) => x.rare ? x.c : c, items[0].c)});
      }
      lastKill = kills;
    }
    if (resting && once('r' + run.startedAt)) log([{t: '本场击杀已满，修士踏云休整，等你领取结算', c: '#9fb3bd'}]);

    // 修士：赶路踏云；战斗中按节奏出手
    let hx = STAGE.heroX, hy = STAGE.ground, rot = 0;
    if (travelling) {
      const bob = Math.sin(wall * 2.2) * 8;
      hy -= 34 + bob;
      centered(img.cloud, hx + 10, STAGE.ground - 30 - bob, {scale: 1.15, alpha: .95});
    } else { shadow(hx, 90); hy += Math.sin(wall * 2) * 2; }
    if (fighting && swingAge < .45) {
      const age = swingAge;
      if (age < .3) { const kk = Math.sin(age / .3 * Math.PI); hx += kk * 40; rot = kk * .08; }
      centered(img.slash, lerp(hx + 140, STAGE.monsterX - 40, ease(age / .45)), STAGE.ground - 190, {scale: lerp(.5, .9, age / .45), alpha: 1 - age / .45, rot: -.12});
      if (age > .25 && !cur.miss) centered(img.hit, STAGE.monsterX - 30, STAGE.ground - 160, {scale: lerp(.5, 1, (age - .25) / .2), alpha: Math.max(0, 1 - (age - .25) / .2)});
    }
    const hurt = mCur && !mCur.dodge && mAge < .3, side = mCur?.dodge && mAge < .4 ? -Math.sin(mAge / .4 * Math.PI) * 60 : 0;
    if (hurt) hx += Math.sin(wall * 80) * 10;
    hx += side;
    if (defeated) { rot = -.25; hx -= 60; }
    sprite(img.hero, hx, hy, {rot, alpha: defeated ? .6 : 1, flash: hurt ? .6 : 0});
    if (hurt) centered(img.hit, hx + 30, STAGE.ground - 180, {scale: lerp(.4, .9, mAge / .3), alpha: 1 - mAge / .3, rot: Math.PI});
    if (heroMax && !travelling) {   // 修士气血条
      const bx = STAGE.heroX - 130, by = STAGE.ground - 420;
      ctx.fillStyle = 'rgba(10,15,30,.75)'; ctx.fillRect(bx, by, 260, 18);
      ctx.fillStyle = heroFrac > .3 ? '#4fd08a' : '#ffb04a'; ctx.fillRect(bx + 2, by + 2, 256 * heroFrac, 14);
      text(`${big(heroFrac * heroMax)} / ${big(heroMax)}`, STAGE.heroX, by - 10, {size: 24, color: '#e8fff0'});
    }

    floats = floats.filter(f => wall - f.at < (f.kind === 'skill' ? .7 : f.kind === 'dmg' || f.kind === 'hurt' ? 1.1 : f.kind === 'loot' ? 2.4 : 1.6));
    for (const f of floats) {
      const a = Math.max(0, (wall - f.at) / (f.kind === 'skill' ? .7 : f.kind === 'dmg' || f.kind === 'hurt' ? 1.1 : f.kind === 'loot' ? 2.4 : 1.6));
      if (f.kind === 'death') {
        centered(img.aura, STAGE.monsterX, STAGE.ground - 20, {scale: lerp(.4, 1.3, a), alpha: 1 - a, sx: 1.4});
        centered(img.hit, STAGE.monsterX, STAGE.ground - 150, {scale: lerp(.6, 1.4, a), alpha: Math.max(0, 1 - a * 1.8)});
      } else if (f.kind === 'skill') {
        skillFx(f.n, STAGE.monsterX, STAGE.ground - 170, a);
        text(f.name, STAGE.monsterX, STAGE.ground - 430 - a * 40, {size: 56, weight: 900, color: f.color, glow: f.color, alpha: 1 - a * a});
      } else if (f.kind === 'dmg') {
        // 弹出：先放大再回弹，暴击更大、金色渐变、左右抖
        const pop = a < .12 ? lerp(2.1, .9, a / .12) : a < .22 ? lerp(.9, 1, (a - .12) / .1) : 1;
        const shake = f.crit && a < .25 ? Math.sin(wall * 70) * 10 : 0;
        text(f.str, STAGE.monsterX + f.dx + shake, STAGE.ground - 300 - ease(a) * 140, {size: (f.crit ? 84 : 56) * pop, weight: 900, alpha: a < .7 ? 1 : (1 - a) / .3,
          stroke: f.crit ? '#5a1d00' : 'rgba(10,20,45,.9)', grad: f.crit ? ['#fff7b0', '#ffd24a', '#ff8a1e'] : null, color: f.color, glow: f.crit ? 'rgba(255,170,40,.9)' : null});
      } else if (f.kind === 'hurt') {
        const pop = a < .12 ? lerp(1.9, 1, a / .12) : 1;
        text(f.str, STAGE.heroX + f.dx, STAGE.ground - 330 - ease(a) * 120, {size: 52 * pop, weight: 900, grad: ['#ffd0c8', '#ff5a4a', '#c41f1f'], stroke: '#3a0606', alpha: a < .7 ? 1 : (1 - a) / .3});
      } else if (f.kind === 'loot') {
        const pop = a < .12 ? lerp(1.7, 1, a / .12) : 1;
        text(f.str, W / 2, 230 - a * 40, {size: 48 * pop, weight: 900, color: f.color, glow: f.color, stroke: '#1a1206', alpha: a < .75 ? 1 : (1 - a) / .25});
      } else if (f.kind === 'heal') {
        text(f.str, STAGE.heroX, STAGE.ground - 330 - a * 100, {size: 46, weight: 900, grad: ['#e6ffe9', '#5fe08a'], stroke: '#06331a', alpha: 1 - a});
      } else if (f.kind === 'heroText') {
        const pop = a < .15 ? lerp(1.8, 1, a / .15) : 1;
        text(f.str, STAGE.heroX - 40, STAGE.ground - 360 - a * 80, {size: 54 * pop, weight: 900, grad: ['#ffffff', '#8fe9ff', '#3fb6ff'], stroke: '#06203a', glow: 'rgba(120,220,255,.8)', alpha: 1 - a * a});
      } else if (f.kind === 'stone') {
        text(f.str, W / 2, 160 - a * 30, {size: 46, weight: 900, grad: ['#fff6c8', '#ffd24a'], stroke: '#3b2200', alpha: 1 - a});
      } else {
        const pop = a < .15 ? lerp(1.8, 1, a / .15) : 1;
        text(f.str, STAGE.monsterX, STAGE.ground - 340 - a * 90, {size: 50 * pop, weight: 900, color: f.color, grad: ['#ffffff', '#c9d2dc'], glow: 'rgba(200,220,255,.6)', alpha: 1 - a * a});
      }
    }

    tile(zone.fg, scroll.t * 200);
    hud(run, now, kills);
    if (done) {
      ctx.fillStyle = 'rgba(5,10,25,.45)';
      ctx.fillRect(0, 0, W, H);
      text(defeated ? '战败 · 已获奖励保留' : `历练完成 · 击杀 ${run.kills}`, W / 2, H / 2, {size: 52, color: defeated ? '#ffb4a0' : '#f3e3b3'});
    }
    requestAnimationFrame(frame);
  }
  const scroll = {t: 0, last: 0};
  requestAnimationFrame(frame);
}

// 接口 /core-api/state 的 adventure（adventureView）→ 动画用的 run
export const runFromView = view => view && ({startedAt:view.startedAt, endsAt:view.endsAt, killMs:view.killMs, monsterHp:view.monsterHp, fightMs:view.fightMs, hero:view.hero,
  travelMs:view.travelMs, kills:view.plannedKills, stonesPerKill:view.stonesPerKill, zoneId:view.zoneId, zoneName:view.zoneName,
  tier:view.tier, outcome:view.outcome, done:view.done});
