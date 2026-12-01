// 一脉仙途 历练动画（W-04 配套）。纯展示：顶部击杀数与灵石按服务器给的 startedAt / killMs / kills 推出；
// 画面上每 5 秒一波妖兽只是节奏表现，不影响收益。坐标用 3 倍设计画布 1170 × 780（见美术任务书 §3）。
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
  let wall0 = performance.now(), floats = [], lastKill = -1, fired = new Set();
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

  function text(str, x, y, {size = 30, color = '#fff', align = 'center', alpha = 1, stroke = 'rgba(10,20,45,.85)'} = {}) {
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.font = `600 ${size}px "PingFang SC","Microsoft YaHei",sans-serif`;
    ctx.textAlign = align;
    ctx.lineWidth = size / 5;
    ctx.strokeStyle = stroke;
    ctx.strokeText(str, x, y);
    ctx.fillStyle = color;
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

  // 画面节奏与收益分开：每 ENC 毫秒遇一波妖兽（纯表现）；顶部击杀数与灵石仍按服务器的真实击杀走
  const ENC = 5000, ENTER = .7, DIE = .6;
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
    ...(e.recipes ?? []).map(id => ({t: '丹方', c: Q[3], rare: true})), e.pill && {t: '稀有丹药', c: Q[4], rare: true}].filter(Boolean);
  const SKILLS = [{n: '剑气', c: '#9ff3ff'}, {n: '雷击', c: '#d9c2ff'}, {n: '火焰', c: '#ffb15a'}, {n: '冰封', c: '#a8dcff'}];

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
    // 当前这一波
    const enc = Math.floor(elapsed / ENC), t = (elapsed % ENC) / 1000;
    const slot = enc % TYPE_ORDER.length, type = TYPES[TYPE_ORDER[slot]];
    const fightEnd = ENTER + type.fight, dieEnd = fightEnd + DIE;
    const entering = !done && t < ENTER, fighting = !done && t >= ENTER && t < fightEnd, dying = !done && t >= fightEnd && t < dieEnd;
    const travelling = !done && (entering || t >= dieEnd);

    scroll.t += travelling ? (wall - scroll.last) : 0;
    scroll.last = wall;
    const zone = img.zones?.[run.zoneId] ?? img.zones?.mountain ?? {far:img.far, mid:img.mid, ground:img.ground, fg:img.fg, monsters:[img.monster]};
    const pool = zone.bands?.[tierBand(run.tier ?? 1)] ?? zone.monsters;
    const tm = tierMonsters(run.tier ?? 1), monster = tm ? tm[slot] : pool[((enc % pool.length) + pool.length) % pool.length];
    ctx.drawImage(zone.far, 0, 0, W, H);
    tile(zone.mid, scroll.t * 40);
    tile(zone.ground, scroll.t * 140);

    // 出手：每 swing 秒一击。闪避 / 暴击 / 施展功法都按 (波次, 第几击) 确定性随机，重绘不跳
    const swingN = fighting ? Math.floor((t - ENTER) / type.swing) : -1, swingAge = fighting ? (t - ENTER) % type.swing : 9;
    const totalSwings = Math.max(1, Math.floor(type.fight / type.swing));
    const missed = n => rnd(enc, n, 1) < (type.miss ? .45 : .06);
    const hitsSoFar = fighting ? Array.from({length: swingN + 1}, (_, n) => n).filter(n => !missed(n) && (n < swingN || swingAge > .25)).length : 0;
    const totalHits = Math.max(1, Array.from({length: totalSwings}, (_, n) => n).filter(n => !missed(n)).length);
    const skills = run.skills ?? [], skillOf = n => (skills.length ? rnd(enc, n, 2) < .3 : n % 3 === 2) ? (skills.length ? skills[Math.floor(rnd(enc, n, 3) * skills.length)] : BASIC) : null;
    const curSkill = fighting && swingN >= 0 && !missed(swingN) ? skillOf(swingN) : null;
    const skillOn = !!curSkill;
    const mName = (MONSTER_NAMES[(run.tier ?? 1) - 1] ?? [])[slot] ?? '妖兽';

    // 妖兽（群怪一次三只）
    const count = type.count ?? 1, alive = dying ? 0 : count;
    if (entering || fighting || dying) {
      const enter = ease(t / ENTER), baseX = lerp(W + 320, STAGE.monsterX, enter);
      const hitFlash = fighting && swingAge > .25 && swingAge < .4 && !missed(swingN) ? 1 : 0;
      for (let k = 0; k < count; k++) {
        const off = count > 1 ? (k - 1) * 150 : 0, fy = STAGE.ground + (count > 1 ? (k % 2) * 30 - 15 : 0);
        // 群怪按血量依次倒下
        const kDead = count > 1 && fighting && hitsSoFar / totalHits > (k + 1) / count;
        if (kDead) continue;
        const dodge = missed(swingN) && swingAge > .2 && swingAge < .5 ? Math.sin((swingAge - .2) / .3 * Math.PI) * 70 : 0;
        const mx = baseX + off + dodge + (hitFlash ? Math.sin(wall * 90) * 8 : 0);
        if (dying) { sprite(monster, mx, fy + (t - fightEnd) / DIE * 40, {scale: type.scale, alpha: Math.max(0, 1 - (t - fightEnd) / DIE * 2), flash: 1 - (t - fightEnd) / DIE}); continue; }
        shadow(mx, 170 * type.scale);
        sprite(monster, mx, fy, {scale: type.scale, sy: 1 + Math.sin(wall * (type === TYPES.fast ? 7 : 3)) * .015, flash: hitFlash * .8});
      }
      if (!dying) {   // 血条 + 类型标记
        const hp = fighting ? 1 - hitsSoFar / totalHits : 1, bx = baseX - 120, by = STAGE.ground - 330 * type.scale - 30;
        ctx.fillStyle = 'rgba(10,15,30,.7)'; ctx.fillRect(bx, by, 240, 16);
        ctx.fillStyle = hp > .3 ? '#d24b4b' : '#ff7b3a'; ctx.fillRect(bx + 2, by + 2, 236 * Math.max(0, hp), 12);
        text(type.label + (count > 1 ? ' ×' + count : ''), bx - 30, by + 16, {size: 30, color: '#ffd27a'});
      }
      if (dying && once('d' + enc)) floats.push({kind: 'death', at: wall, monster, scale: type.scale});
    }
    if (fighting && swingN >= 0 && swingAge > .25 && once('h' + enc + ':' + swingN)) {
      if (missed(swingN)) floats.push({kind: 'text', at: wall, str: '闪避', color: '#c9d2dc'});
      else {
        const crit = rnd(enc, swingN, 4) < (run.crit ?? .12), sk = curSkill;
        const dmg = Math.round((run.atk ?? 50) * (sk ? sk.mult : 1) * (.9 + .2 * rnd(enc, swingN, 5)) * (crit ? 2 : 1));
        floats.push({kind: 'dmg', at: wall, str: (crit ? '暴击 ' : '') + dmg.toLocaleString(), crit, color: sk ? (EL_COLOR[sk.el] ?? '#9ff3ff') : crit ? '#ffd24a' : '#ffffff', dx: (rnd(enc, swingN, 6) - .5) * 120});
        if (sk) { floats.push({kind: 'skill', at: wall, n: EL_FX[sk.el] ?? 0, name: sk.skill, color: EL_COLOR[sk.el] ?? '#9ff3ff'});
          log([{icon: sk.id ? 'gf_' + sk.id : null, c: ''}, {t: '施展', c: '#a9c0d6'}, {t: `【${sk.skill}】`, c: EL_COLOR[sk.el] ?? '#9ff3ff'}, {t: `→ ${mName} `, c: '#a9c0d6'}, {t: (crit ? '暴击 ' : '') + dmg.toLocaleString(), c: crit ? '#ffd24a' : '#fff'}]); }
        else if (crit) log([{t: '一剑暴击 ', c: '#a9c0d6'}, {t: `${mName} -${dmg.toLocaleString()}`, c: '#ffd24a'}]);
      }
    }
    if (dying && once('k' + enc)) log([{t: `击败 ${mName}`, c: '#8fa7a0'}]);

    // 真实击杀到账：顶部飘灵石
    if (kills > lastKill) {
      if (lastKill >= 0) for (let k = lastKill; k < kills; k++) {
        floats.push({kind: 'stone', at: wall, str: `+${run.stonesPerKill.toLocaleString()} 灵石`});
        const ev = (run.done ?? []).find(e => e.k === k), items = ev ? dropParts(ev) : [];
        if (items.some(x => x.rare)) floats.push({kind: 'stone', at: wall + .2, str: '稀有掉落！' + items.filter(x => x.rare).map(x => x.t).join('、')});
        log([{t: '战利品 ', c: '#ffe7a8'}, {t: `灵石 +${run.stonesPerKill.toLocaleString()}`, c: '#ffe08a'}, ...items.flatMap(x => [{t: ' · ', c: '#6f8790'}, x])]);
      }
      lastKill = kills;
    }

    // 修士：赶路踏云；战斗中按节奏出手
    let hx = STAGE.heroX, hy = STAGE.ground, rot = 0;
    if (travelling) {
      const bob = Math.sin(wall * 2.2) * 8;
      hy -= 34 + bob;
      centered(img.cloud, hx + 10, STAGE.ground - 30 - bob, {scale: 1.15, alpha: .95});
    } else { shadow(hx, 90); hy += Math.sin(wall * 2) * 2; }
    if (fighting && swingAge < .45) {
      const age = swingAge;
      if (age < .3) { const k = Math.sin(age / .3 * Math.PI); hx += k * 40; rot = k * .08; }
      centered(img.slash, lerp(hx + 140, STAGE.monsterX - 40, ease(age / .45)), STAGE.ground - 190, {scale: lerp(.5, .9, age / .45), alpha: 1 - age / .45, rot: -.12});
      if (age > .25 && !missed(swingN)) centered(img.hit, STAGE.monsterX - 30, STAGE.ground - 160, {scale: lerp(.5, 1, (age - .25) / .2), alpha: Math.max(0, 1 - (age - .25) / .2)});
    }
    if (defeated) { rot = -.25; hx -= 60; }
    sprite(img.hero, hx, hy, {rot, alpha: defeated ? .6 : 1});

    floats = floats.filter(f => wall - f.at < (f.kind === 'skill' ? .7 : f.kind === 'dmg' ? 1.1 : 1.6));
    for (const f of floats) {
      const a = (wall - f.at) / (f.kind === 'skill' ? .7 : f.kind === 'dmg' ? 1.1 : 1.6);
      if (f.kind === 'death') {
        centered(img.aura, STAGE.monsterX, STAGE.ground - 20, {scale: lerp(.4, 1.3, a), alpha: 1 - a, sx: 1.4});
        centered(img.hit, STAGE.monsterX, STAGE.ground - 150, {scale: lerp(.6, 1.4, a), alpha: Math.max(0, 1 - a * 1.8)});
      } else if (f.kind === 'skill') {
        skillFx(f.n, STAGE.monsterX, STAGE.ground - 170, a);
        text(f.name, STAGE.monsterX, STAGE.ground - 420 - a * 40, {size: 46, color: f.color, alpha: 1 - a * a});
      } else if (f.kind === 'dmg') {
        const pop = a < .15 ? lerp(1.6, 1, a / .15) : 1;
        text(f.str, STAGE.monsterX + f.dx, STAGE.ground - 300 - a * 120, {size: (f.crit ? 58 : 42) * pop, color: f.color, alpha: a < .7 ? 1 : (1 - a) / .3});
      } else if (f.kind === 'stone') {
        text(f.str, W / 2, 150 + a * -20, {size: 40, color: '#ffe08a', alpha: 1 - a});
      } else {
        text(f.str, STAGE.monsterX, STAGE.ground - 340 - a * 90, {size: 36, color: f.color, alpha: 1 - a});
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
export const runFromView = view => view && ({startedAt:view.startedAt, endsAt:view.endsAt, killMs:view.killMs,
  travelMs:view.travelMs, kills:view.plannedKills, stonesPerKill:view.stonesPerKill, zoneId:view.zoneId, zoneName:view.zoneName,
  tier:view.tier, outcome:view.outcome, done:view.done});
