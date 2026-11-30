// 一脉仙途 历练动画（W-04 配套）。纯展示：时间轴完全由服务器给的 startedAt / killMs / kills 推出，
// 玩家离开再回来按当前时间接着演，和真实击杀数永远对得上。坐标用 3 倍设计画布 1170 × 780（见美术任务书 §3）。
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
const COMMON_ART = {hero:'cultivator/cultivator.png', cloud:'cultivator/cloud.png', slash:'fx/slash.png', hit:'fx/hit.png', aura:'fx/aura.png'};

export async function loadAdventureArt(base = 'assets/adventure/') {
  const load = async file => { const image = new Image(); image.src = base + file; await image.decode(); return image; };
  const img = Object.fromEntries(await Promise.all(Object.entries(COMMON_ART).map(async ([k, f]) => [k, await load(f)])));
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
export function createAdventureScene(canvas, img, getRun, clock = () => Date.now()) {
  const ctx = canvas.getContext('2d');
  const W = STAGE.w, H = STAGE.h;
  let wall0 = performance.now(), floats = [], lastKill = -1, lastSwing = -1;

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

  function frame() {
    const now = clock();
    const wall = (performance.now() - wall0) / 1000;
    const run = getRun();
    ctx.clearRect(0, 0, W, H);
    if (!run) { requestAnimationFrame(frame); return; }
    const elapsed = Math.max(0, Math.min(now, run.endsAt) - run.startedAt);
    const done = now >= run.endsAt;
    const killIdx = Math.floor(elapsed / run.killMs);
    const kills = done ? run.kills : Math.min(run.kills, killIdx);
    const within = elapsed - killIdx * run.killMs;
    const fighting = !done && killIdx < run.kills && within >= run.travelMs;
    const travelling = !done && killIdx < run.kills && !fighting;
    const combatT = fighting ? (within - run.travelMs) / (run.killMs - run.travelMs) : 0;
    const defeated = done && run.outcome === 'defeat';

    // 背景视差：只有赶路时滚动（墙钟驱动，和快进倍率无关）
    scroll.t += travelling ? (wall - scroll.last) : 0;
    scroll.last = wall;
    // 按区取背景与怪物；旧调用方式（img.far / img.monster）照常可用
    const zone = img.zones?.[run.zoneId] ?? img.zones?.mountain ?? {far:img.far, mid:img.mid, ground:img.ground, fg:img.fg, monsters:[img.monster]};
    const pool = zone.bands?.[tierBand(run.tier ?? 1)] ?? zone.monsters;
    const monsterOf = i => pool[((i % pool.length) + pool.length) % pool.length];
    ctx.drawImage(zone.far, 0, 0, W, H);
    tile(zone.mid, scroll.t * 40);
    tile(zone.ground, scroll.t * 140);

    // 怪物：战斗开始时从右侧滑入；死亡时淡出下沉
    if (fighting) {
      const enter = ease(combatT * 12);
      const mx = lerp(W + 320, STAGE.monsterX, enter);
      const hitAge = wall - lastSwing - .32;
      const flash = hitAge > 0 && hitAge < .15 ? 1 - hitAge / .15 : 0;
      const shake = flash ? Math.sin(wall * 90) * 8 : 0;
      shadow(mx, 170);
      sprite(monsterOf(killIdx), mx + shake, STAGE.ground, {sy: 1 + Math.sin(wall * 3) * .012, flash: flash * .8});
      // 血条
      const hp = 1 - combatT;
      ctx.fillStyle = 'rgba(10,15,30,.7)';
      ctx.fillRect(mx - 120, STAGE.ground - 330, 240, 16);
      ctx.fillStyle = hp > .3 ? '#d24b4b' : '#ff7b3a';
      ctx.fillRect(mx - 118, STAGE.ground - 328, 236 * hp, 12);
    }

    // 刚击杀：记一次飘字和死亡特效
    if (kills > lastKill) {
      if (lastKill >= 0) {
        floats.push({kind: 'death', at: wall, monster: monsterOf(kills - 1)});
        floats.push({kind: 'text', at: wall, str: `+${run.stonesPerKill} 灵石`, color: '#bfe8ff'});
      }
      lastKill = kills;
    }

    // 修士：赶路踏云浮动；战斗中每 1.4 秒出一剑
    let hx = STAGE.heroX, hy = STAGE.ground, rot = 0;
    if (travelling) {
      const bob = Math.sin(wall * 2.2) * 8;
      hy -= 34 + bob;
      centered(img.cloud, hx + 10, STAGE.ground - 30 - bob, {scale: 1.15, alpha: .95});
    } else {
      shadow(hx, 90);
      hy += Math.sin(wall * 2) * 2;
    }
    if (fighting && combatT > .06) {
      const swing = Math.floor(wall / 1.4);
      if (swing !== Math.floor((wall - 1 / 60) / 1.4)) lastSwing = wall;
      const age = wall - lastSwing;
      if (age < .3) { const k = Math.sin(age / .3 * Math.PI); hx += k * 40; rot = k * .08; }
      if (age < .45) centered(img.slash, lerp(hx + 140, STAGE.monsterX - 40, ease(age / .45)), STAGE.ground - 190,
        {scale: lerp(.5, .9, age / .45), alpha: 1 - age / .45, rot: -.12});
      if (age > .3 && age < .6) centered(img.hit, STAGE.monsterX - 30, STAGE.ground - 160, {scale: lerp(.5, 1, (age - .3) / .3), alpha: 1 - (age - .3) / .3});
    }
    if (defeated) { rot = -.25; hx -= 60; }
    sprite(img.hero, hx, hy, {rot, alpha: defeated ? .6 : 1});

    // 特效与飘字
    floats = floats.filter(f => wall - f.at < 1.6);
    for (const f of floats) {
      const a = (wall - f.at) / 1.6;
      if (f.kind === 'death') {
        sprite(f.monster, STAGE.monsterX, STAGE.ground + a * 40, {alpha: Math.max(0, 1 - a * 2.5), flash: 1 - a});
        centered(img.aura, STAGE.monsterX, STAGE.ground - 20, {scale: lerp(.4, 1.3, a), alpha: 1 - a, sx: 1.4});
        centered(img.hit, STAGE.monsterX, STAGE.ground - 150, {scale: lerp(.6, 1.4, a), alpha: Math.max(0, 1 - a * 1.8)});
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
  tier:view.tier, outcome:view.outcome});
