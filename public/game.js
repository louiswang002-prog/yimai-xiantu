// 一脉仙途 新界面（洞府 / 灵田 / 修炼 / 丹房）。数据全部来自 /core-api，素材见 assets/web/manifest.json。
// 布局坐标是 1170×2532 设计画布；顶栏和导航由 shell.js 的 buildShell() 统一绘制。
(() => {
'use strict';
const W = 1170, H = 2532, HOUR = 3600000;
const stage = document.getElementById('stage'), phone = stage.parentElement;
const fit = () => stage.style.transform = `scale(${phone.clientWidth / W})`;
new ResizeObserver(fit).observe(phone);

// ---------- 小工具 ----------
let ART = {}, ASP = {};
const el = (tag, cls, style, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (style) Object.assign(e.style, style); if (text != null) e.textContent = text; return e; };
const img = (k, x, y, w, h, extra) => { const i = new Image(); i.src = ART[k]?.src ?? ''; i.draggable = false;
  Object.assign(i.style, {left: x + 'px', top: y + 'px', width: w + 'px', ...(h ? {height: h + 'px'} : {}), ...extra}); return i; };
const div = (x, y, w, h, extra) => el('div', 'abs', {left: x + 'px', top: y + 'px', width: w + 'px', ...(h ? {height: h + 'px'} : {}), ...extra});
const tap = (x, y, w, h, fn, extra) => { const d = el('div', 'tap', {left: x + 'px', top: y + 'px', width: w + 'px', height: h + 'px', ...extra}); d.onclick = e => { e.stopPropagation(); fn(); }; return d; };
const text = (s, x, y, w, size, extra, cls = 't') => el('div', 'abs ' + cls, {left: x + 'px', top: y + 'px', width: w + 'px', textAlign: 'center', fontSize: size + 'px', ...extra}, s);
const fmtTime = ms => { const s = Math.max(0, Math.ceil(ms / 1000)); const h = Math.floor(s / 3600), m = Math.floor(s % 3600 / 60), ss = s % 60;
  return h ? `${h}:${String(m).padStart(2, '0')}:${String(ss).padStart(2, '0')}` : `${m}:${String(ss).padStart(2, '0')}`; };
const fmtNum = n => n >= 1e8 ? (n / 1e8).toFixed(2) + '亿' : n >= 1e4 ? (n / 1e4).toFixed(2) + '万' : String(Math.floor(n));
const YEARS = [100, 1000, 10000], YEAR_NAME = {100: '百年', 1000: '千年', 10000: '万年'}, YEAR_COLOR = {100: '#cfe0d0', 1000: '#7fd6ff', 10000: '#ffd27a'};
const LAYER = '一二三四五六七八九十';

// ---------- 接口 ----------
let session = localStorage.getItem('yimai-session') || '';
let S = null, fetchedAt = 0, CAT = {herbs: [], recipes: [], pills: []}, FAC = null, busy = false;
const now = () => (S?.now ?? Date.now()) + performance.now() - fetchedAt;
async function req(route, body) {
  const r = await fetch('/core-api/' + route, {method: body === undefined ? 'GET' : 'POST',
    headers: {'Content-Type': 'application/json', ...(session ? {Authorization: 'Bearer ' + session} : {})},
    body: body === undefined ? undefined : JSON.stringify(body)});
  const data = await r.json().catch(() => ({}));
  if (!r.ok) throw Object.assign(new Error(data.error || '服务暂不可用'), {status: r.status});
  return data;
}
async function ensureSession() {
  if (session) { try { await req('state'); return; } catch (e) { if (e.status !== 401) throw e; } }
  let key = localStorage.getItem('yimai-key');
  if (!key) { key = (await req('register', {})).key; localStorage.setItem('yimai-key', key); }
  session = (await req('login', {key})).session; localStorage.setItem('yimai-session', session);
}
function receive(state) { S = state; fetchedAt = performance.now(); current?.update?.(); shellUpdate(); guide(); }
async function refresh() { try { receive(await req('state')); } catch (e) { if (e.status === 401) { session = ''; await ensureSession(); } } }
// 发一次操作；返回 message。连续操作要逐个 await（服务端按 revision 校验）。
async function act(action, fields = {}) {
  const res = await req('action', {id: crypto.randomUUID(), revision: S.revision, action, ...fields});
  receive(res.state); return res.message || '';
}
async function run(fn) { if (busy) return; busy = true; try { await fn(); } catch (e) { toast(e.message); await refresh(); } finally { busy = false; } }

// ---------- 外壳与提示 ----------
let SH = null, current = null, toastEl, toastTimer;
function toast(s) { toastEl.textContent = s; toastEl.style.display = 'block'; clearTimeout(toastTimer); toastTimer = setTimeout(() => toastEl.style.display = 'none', 2200); }
function shellUpdate() {
  if (!SH || !S) return;
  SH.realmT.textContent = `${S.realmName} · ${LAYER[S.layer - 1] ?? S.layer}层`;
  SH.stoneT.textContent = fmtNum(S.spiritStones);
  SH.lvl.textContent = String(S.realm + 1);
}
const SCREENS = {};
function show(name) {
  stage.replaceChildren(); clearInterval(show.timer);
  current = SCREENS[name]; current.build();
  const tab = {home: 0, field: 0, alchemy: 0, market: 0, build: 0, vein: 0, gate: 0, cultivate: 1, adventure: 2, gongfa: 3, profile: 4, ring: 4}[name];
  const bgImg = stage.querySelector('img'); document.body.style.setProperty('--bd', bgImg?.src ? `url("${bgImg.src}")` : 'none');
  SH = buildShell(stage, img, el, ASP, {seal: current.seal, tab, name: '凌云子', onInstall: isStandalone() ? null : openInstall,
    back: current.back ? () => show(current.back) : null,
    onTab: i => show(['home', 'cultivate', 'adventure', 'gongfa', 'profile'][i])});
  toastEl = el('div', 'toast t'); stage.append(toastEl);
  shellUpdate(); current.update?.();
  show.timer = setInterval(() => { current.tick?.(); guide(); }, 1000);
  setTimeout(guide, 300);
  location.hash = name;
}
// 添加到桌面：从桌面打开是全屏（没有浏览器地址栏，也就没有黑边）。安卓 Chrome 直接弹安装框，iPhone 给步骤
let installEvt = null;
addEventListener('beforeinstallprompt', e => { e.preventDefault(); installEvt = e; });
const isStandalone = () => matchMedia('(display-mode: standalone)').matches || matchMedia('(display-mode: fullscreen)').matches || navigator.standalone === true;
function openInstall() {
  if (installEvt) { installEvt.prompt(); installEvt.userChoice.finally(() => { installEvt = null; }); return; }
  const ua = navigator.userAgent, inApp = /MicroMessenger|QQ\/|Weibo|DingTalk/i.test(ua), ios = /iPhone|iPad|iPod/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1);
  const steps = inApp ? ['点右上角「···」', '选「在浏览器中打开」', '在浏览器里再点一次这个按钮']
    : ios ? ['点 Safari 底部的「分享」按钮（方框加向上箭头；新版在「···」里）', '往下找到「添加到主屏幕」', '打开「作为网页 App 打开」，点右上角「添加」']
    : ['点浏览器右上角菜单「⋮」', '选「添加到主屏幕」或「安装应用」', '确认添加'];
  const sh = sheet(760, 1000, '添加到桌面', '从桌面图标进入就是全屏，像 App 一样');
  const ic = new Image(); ic.src = 'assets/web/icon-512.png'; Object.assign(ic.style, {left: '380px', top: '10px', width: '200px', height: '200px', borderRadius: '44px', boxShadow: '0 0 24px rgba(255,214,140,.45)'});
  sh.body.append(ic);
  steps.forEach((t, k) => sh.body.append(text(String(k + 1), 40, 260 + k * 150, 70, 40, {height: '70px', lineHeight: '70px', borderRadius: '50%', border: '2px solid #c9a75a', color: '#ffe7a8'}),
    text(t, 140, 262 + k * 150, 800, 32, {textAlign: 'left', whiteSpace: 'normal', lineHeight: '46px'})));
}
// 面板：sheet_panel 九宫格拉伸，可滚动内容区
function sheet(top, h, title, sub) {
  const mask = div(0, 0, W, H, {background: 'rgba(0,0,0,.45)', zIndex: 20}); mask.onclick = () => mask.remove();
  const box = div(45, top, 1080, h, {boxSizing: 'border-box', borderStyle: 'solid', borderWidth: '140px 170px',
    borderImage: `url(${ART.sheet_panel.src}) 140 170 fill / 140px 170px stretch`});
  box.onclick = e => e.stopPropagation();
  const panel = div(45, top, 1080, h); panel.onclick = e => e.stopPropagation();
  panel.append(text(title, 0, 78, 1080, 46, {}, 't gold'));
  if (sub) panel.append(text(sub, 60, 138, 960, 28, {color: '#a9c0d6', whiteSpace: 'normal'}));
  const body = el('div', 'scroll', {left: '60px', top: '190px', width: '960px', height: h - 260 + 'px'});
  panel.append(body); mask.append(box, panel); stage.append(mask);
  return {mask, body, close: () => mask.remove()};
}
const smallBtn = (label, x, y, w, fn, dim) => { const h = w * ASP.btn_small, b = tap(x, y, w, h, fn); if (dim) b.classList.add('dim');
  b.append(img('btn_small', 0, 0, w, h), text(label, 0, h / 2 - 22, w, 30, {height: '44px', lineHeight: '44px'})); return b; };
const mist = (top, dur, op, flip) => { const m = el('div', 'mistr', {top: top + 'px', animationDuration: dur + 's', opacity: op});
  for (const x of [0, 1100, 2200]) m.append(img('mist', x, 0, 1300, 229, flip ? {transform: 'scaleX(-1)'} : {})); return m; };

// ---------- 灵田的共用判断 ----------
const plotStage = p => { const t = (now() - p.plantedAt) / (p.readyAt - p.plantedAt); return t >= 1 ? 4 : t >= .6 ? 3 : t >= .3 ? 2 : t >= .1 ? 1 : 0; };
const needOf = p => ['water', 'weed', 'fertilize'].find(c => !p.care.includes(c) && (c !== 'weed' || plotStage(p) >= 2));
// 有单独插画的灵草用自己的图（herb_011… 到了自动生效）；还没画的先用通用灵苗，别冒充成青芝草
const herbKeyOf = id => { const k = 'herb_' + String(Number(String(id ?? '').slice(-3)) || 0).padStart(3, '0'); return ART[k] ? k : 'stage_seedling'; };
const fieldBusy = () => S && S.plots.slice(0, S.unlocked).some(p => p && (plotStage(p) === 4 || needOf(p)));
const furnaceReady = () => S?.alchemy?.queue?.some(b => b.readyAt <= now());

// ======================================================================
// 洞府（浮岛）
// ======================================================================
SCREENS.home = {
  seal: '洞府',
  build() {
    stage.append(img('bg_sky', 0, 0, W, H), mist(1600, 90, .25, 1), mist(2050, 70, .3, 0));
    for (const [x, y, w, f] of [[250, 1090, 640, 0], [260, 1800, 620, 1]]) stage.append(img('bridge', x, y, w, null, {opacity: .95, ...(f ? {transform: 'scaleX(-1)'} : {})}));
    this.dots = {};
    const ISL = [['门庭', 'island_2', 235, 470, 700, 640, 500, 'bld_gate', .62, 0], ['丹房', 'island_6', 660, 940, 520, 610, 370, 'bld_alchemy', .62, 1.3],
      ['灵田', 'island_4', -20, 960, 520, 640, 470, 'bld_field', .62, .6], ['灵脉', 'island_3', 345, 1370, 480, 620, 400, null, 0, 2],
      ['营造', 'island_1', 660, 1760, 520, 650, 360, 'bld_build', .66, .9], ['坊市', 'island_5', -10, 1780, 560, 590, 450, 'bld_market', .66, 1.7]];
    const go = {灵田: () => show('field'), 丹房: () => show('alchemy'), 坊市: () => show('market'), 营造: () => show('build'), 灵脉: () => show('vein'), 门庭: () => show('gate')};
    for (const [name, isl, x, y, w, px, py, bld, bf, ph] of ISL) {
      const k = w / 1254, cx = px * k, cy = py * k;
      const g = tap(x, y, w, w, go[name] ?? (() => toast(name + '：新界面还在制作，旧版入口在 index.html')), {animation: 'float 6s ease-in-out infinite', animationDelay: -ph + 's'});
      g.append(img(isl, 0, 0, w, w));
      if (name === '灵脉') g.append(img('vein_aura', cx - 90, cy - 250, 180, 262, {mixBlendMode: 'screen', animation: 'aura 3.2s ease-in-out infinite', transformOrigin: '50% 100%'}));
      if (bld) { const bw = w * bf, bh = bw * ASP[bld]; g.append(img(bld, cx - bw / 2, cy + w * .13 - bh, bw, bh)); }
      // 岛名：墨云衬底 + 鎏金大字（有书法字图 cal_xx 时自动换成图）
      const pw = 260, pyy = cy + w * (bld ? .1 : .12);
      g.append(div(cx - 190, pyy - 34, 380, 150, {pointerEvents: 'none', borderRadius: '50%',
        background: 'radial-gradient(ellipse at 50% 50%,rgba(4,12,26,.78),rgba(4,12,26,.45) 45%,rgba(4,12,26,0) 70%)'}));
      const cal = 'cal_' + name;
      g.append(ART[cal] ? img(cal, cx - 130, pyy - 20, 260, 260 * ASP[cal], {filter: 'drop-shadow(0 0 10px rgba(255,214,140,.5))'})
        : text(name, cx - 160, pyy - 6, 320, 64, {height: '84px', lineHeight: '84px', letterSpacing: '14px', textIndent: '14px'}, 'cal'));
      const dot = img('notify_dot', cx + pw / 2 - 26, pyy - 26, 50, 50, {animation: 'bob 1.6s ease-in-out infinite', display: 'none'});
      g.append(dot); this.dots[name] = dot; stage.append(g);
    }
  },
  update() { this.dots.灵田.style.display = fieldBusy() ? '' : 'none'; this.dots.丹房.style.display = furnaceReady() ? '' : 'none';
    this.dots.门庭.style.display = (S.estatePanel?.disciples ?? []).some(d => d.task && now() >= d.task.readyAt) ? '' : 'none'; },
  tick() { this.update(); },
};

// ======================================================================
// 灵田
// ======================================================================
const ROWS = [{top: 925, w: 280, cx: [265, 590, 915]}, {top: 1217, w: 310, cx: [235, 585, 935]}, {top: 1575, w: 340, cx: [205, 585, 965]}];
const LAMPS = [[64, 1040], [1104, 1030], [44, 1365], [1116, 1365], [164, 1805], [1030, 1915], [600, 812]];
const slot = i => { const r = ROWS[Math.floor(i / 3)], w = r.w, h = Math.round(w * ASP.plot_empty); return {x: r.cx[i % 3] - w / 2, y: r.top, w, h, cx: r.cx[i % 3], soilY: r.top + h * .5}; };
const CARE_NAME = {water: '浇水', weed: '除虫', fertilize: '施肥'};
// 年份档：颜色 / 光晕 / 灵气粒子数。幼苗阶段不区分，快成熟（第 3 阶段）起显出年份气象，成熟时最盛
const TIER = {100: {c: '#b6f7cf', glow: '150,245,190', motes: 3, beam: 0},
  1000: {c: '#9fe4ff', glow: '120,205,255', motes: 6, beam: 0},
  10000: {c: '#ffd77a', glow: '255,206,110', motes: 10, beam: 1}};
const tierOf = y => TIER[y] ?? TIER[100];
SCREENS.field = {
  seal: '灵田', back: 'home',
  build() {
    stage.append(img('bg_garden', 0, 0, W, H));
    for (const [x, y] of LAMPS) stage.append(img('lantern_glow', x - 120, y - 110, 240, 216, {mixBlendMode: 'screen', animation: 'flick 2.7s infinite'}));
    this.layer = div(0, 0, W, H); this.over = div(0, 0, W, H, {pointerEvents: 'none'});   // over：名牌、气泡永远压在所有灵草上面
    stage.append(this.layer, mist(1080, 70, .32, 0), mist(1600, 95, .26, 1), this.over);
    this.cells = [];
    // 灵田等级：带金边的玉牌
    this.lvT = el('div', 'pill t', {left: '140px', top: '532px', height: '64px', padding: '0 30px', fontSize: '32px', letterSpacing: '2px', color: '#e8f3df',
      background: 'linear-gradient(rgba(14,34,40,.88),rgba(6,16,22,.82))', border: '3px solid rgba(214,180,108,.85)',
      boxShadow: '0 0 0 2px rgba(20,10,4,.6),0 0 18px rgba(255,214,140,.25),inset 0 0 14px rgba(150,230,200,.12)'});
    stage.append(this.lvT);
    const badge = (y, icon, label, fn) => { const g = tap(990, y, 150, 242, fn);
      g.append(img('side_badge', 0, 0, 150), img(icon, 17, 14, 116, 116, {objectFit: 'contain'}), text(label, 0, 136, 150, 36, {}, 't gold')); stage.append(g); };
    badge(360, 'icon_book', '药典', () => this.openBook());
    badge(620, 'icon_mortar_cut', '炼丹', () => show('alchemy'));
    // 底部操作条：按钮放在操作条正中；主字 + 一行状态小字
    const BY = 2052, BH = 1130 * ASP.action_bar, MW = 560, MH = MW * ASP.btn_main;
    stage.append(img('action_bar', 20, BY, 1130));
    this.main = tap(585 - MW / 2, BY + BH / 2 - MH / 2, MW, MH, () => this.mainAction());
    this.mainT = text('', 0, MH * .16, MW, 50, {letterSpacing: '10px', textIndent: '10px', height: '62px', lineHeight: '62px'}, 'cal');
    this.subT = text('', 0, MH * .62, MW, 26, {color: '#f1e2b8', letterSpacing: '2px', height: '32px', lineHeight: '32px'});
    this.main.append(img('btn_main', 0, 0, MW, MH), this.mainT, this.subT); stage.append(this.main);
  },
  // 一块地的外观签名：只有签名变了才重画（计时与进度条每秒原地更新，动画不重启）
  sig(i) { const p = S.plots[i]; if (i >= S.unlocked) return 'L'; if (!p) return 'E';
    return [p.plantedAt, p.year, plotStage(p), p.care.join(), needOf(p) || '', p.herbName].join('|'); },
  update() {
    if (!S) return;
    for (let i = 0; i < 9; i++) {
      const sg = this.sig(i), c = this.cells[i];
      if (!c || c.sig !== sg) { c?.g.remove(); c?.top?.remove(); this.cells[i] = this.drawPlot(i, sg); this.layer.append(this.cells[i].g); if (this.cells[i].top) this.over.append(this.cells[i].top); }
      const p = S.plots[i], cell = this.cells[i];
      if (cell.timeT && p) { const left = p.readyAt - now(), f = Math.min(1, Math.max(0, 1 - left / (p.readyAt - p.plantedAt)));
        cell.timeT.textContent = fmtTime(left); cell.fill.style.width = (f * 100).toFixed(2) + '%'; }
    }
    let ripe = 0, care = 0, empty = 0, soon = Infinity;
    for (let i = 0; i < S.unlocked; i++) { const p = S.plots[i]; if (!p) empty++; else if (plotStage(p) === 4) ripe++; else { soon = Math.min(soon, p.readyAt - now()); if (needOf(p)) care++; } }
    this.mode = ripe ? 'harvest' : care ? 'care' : empty && this.seedTotal() ? 'sow' : '';
    this.mainT.textContent = {harvest: '一键收获', care: '一键照料', sow: '种满空地', '': '灵草生长中'}[this.mode];
    this.subT.textContent = ripe ? `${ripe} 块灵草已成熟` : care ? `${care} 块灵田待照料` : this.mode === 'sow' ? `${empty} 块空地可播种`
      : soon < Infinity ? `最快 ${fmtTime(soon)} 后成熟` : '去历练或坊市寻些种子';
    this.main.classList.toggle('dim', !this.mode);
    this.lvT.textContent = `灵田 Lv${S.fieldProgress.level} · 累计收获 ${S.fieldProgress.harvested} 株`;
  },
  drawPlot(i, sg) {
    const s = slot(i), p = S.plots[i], locked = i >= S.unlocked, cell = {sig: sg};
    const g = cell.g = tap(s.x, s.y, s.w, s.h, () => this.tapPlot(i));
    g.append(img(locked ? 'plot_locked' : 'plot_empty', 0, 0, s.w, s.h));
    if (locked) { const pw = s.w * .36, ph = pw * ASP.plaque;
      g.append(img('plaque', s.w / 2 - pw / 2, s.h / 2 - ph * .62, pw, ph),
        text('未开垦', s.w / 2 - pw / 2, s.h / 2 - ph * .3, pw, pw * .3, {writingMode: 'vertical-rl', height: ph * .5 + 'px', lineHeight: 1.15, display: 'flex', alignItems: 'center', justifyContent: 'center'}),
        text('境界提升后开垦', 0, s.h * .86, s.w, s.w * .075));
      return cell; }
    if (!p) { const nw = s.w * .9, nh = nw * ASP.nameplate;
      g.append(img('nameplate', s.w / 2 - nw / 2, s.h - nh * .55, nw, nh), text('空闲 · 点此播种', 0, s.h - nh * .55 + nh * .14, s.w, nh * .45));
      return cell; }
    const st = plotStage(p), ripe = st === 4, T = tierOf(p.year), late = st >= 3;
    if (p.care.includes('water')) g.append(img('soil_wet', 0, 0, s.w, s.h));
    if (!p.care.includes('weed') && st >= 2) g.append(img('bugs', s.w * .15, s.h * .2, s.w * .7));
    const key = st === 0 ? 'stage_seed' : st === 1 ? 'stage_sprout' : st === 2 ? 'stage_seedling' : herbKeyOf(p.herbId), r = ASP[key];
    const k = st === 0 ? .42 * s.w : st === 1 ? .48 * s.w : (st === 2 ? .48 : st === 3 ? .62 : .8) * s.w / r;
    const base = s.h * (st >= 2 ? .58 : .52), top = base - k * r + (st === 0 ? k * r * .35 : 0), ph = k * r;
    // 仙气：光晕（年份色）→ 万年再加一道光柱 → 灵气粒子缓缓上升
    if (late) {
      const aw = s.w * (ripe ? 1.15 : .95), ah = Math.max(ph * 1.25, s.w * .8);
      g.append(div(s.w / 2 - aw / 2, base - ah * .82, aw, ah, {pointerEvents: 'none', mixBlendMode: 'screen', borderRadius: '50%',
        background: `radial-gradient(ellipse at 50% 60%,rgba(${T.glow},${ripe ? .85 : .45}),rgba(${T.glow},${ripe ? .32 : .15}) 45%,rgba(${T.glow},0) 70%)`,
        animation: `pulse ${ripe ? 2.2 : 3.4}s ease-in-out infinite`}));
      if (T.beam) { const bw = s.w * .34, bh = s.w * (ripe ? 1.7 : 1.15);
        g.append(div(s.w / 2 - bw / 2, base - bh, bw, bh, {pointerEvents: 'none', mixBlendMode: 'screen', transformOrigin: '50% 100%',
          background: `linear-gradient(to top,rgba(${T.glow},.75),rgba(${T.glow},.25) 45%,rgba(${T.glow},0))`, filter: 'blur(6px)',
          animation: 'beam 3s ease-in-out infinite'})); }
      const n = Math.round(T.motes * (ripe ? 1.5 : .8));
      for (let m = 0; m < n; m++) { const sz = 10 + (m * 7) % 12, x0 = s.w * (.22 + ((m * 37) % 56) / 100), dur = 2.6 + (m * 0.53) % 2.2;
        g.append(div(x0 - sz / 2, base - ph * .3, sz, sz, {pointerEvents: 'none', borderRadius: '50%', mixBlendMode: 'screen',
          background: `radial-gradient(circle,rgba(255,255,255,.95),rgba(${T.glow},.9) 40%,rgba(${T.glow},0) 72%)`,
          '--mx': ((m % 2 ? 1 : -1) * (12 + (m * 11) % 30)) + 'px', '--my': -(ph * .9 + 120) + 'px',
          animation: `mote ${dur}s ease-out infinite`, animationDelay: -((m * 0.71) % dur) + 's', opacity: 0})); }
    }
    g.append(img(key, s.w / 2 - k / 2, top, k, null, {transformOrigin: '50% 100%', animation: st > 0 ? 'sway 4s ease-in-out infinite' : '', animationDelay: -(i * .7 % 4) + 's',
      filter: ripe ? `drop-shadow(0 0 18px rgb(${T.glow})) brightness(1.12)` : late ? `drop-shadow(0 0 10px rgba(${T.glow},.85))` : ''}));
    // 灵草名牌：立在灵草根前——年份（年份色）+ 品种，下一行是倒计时 / 可采摘，最下是流动的生长进度条
    const known = late || FAC?.seedChoice === 'player', yn = YEAR_NAME[p.year] ?? '', cw = s.w * .76, q = s.w / 320, chh = 104 * q;
    const card = el('div', 'abs', {left: s.w / 2 - cw / 2 + 'px', top: s.h - chh * .78 + 'px', width: cw + 'px', height: chh + 'px', borderRadius: 18 * q + 'px', pointerEvents: 'none',
      background: 'linear-gradient(rgba(6,18,24,.86),rgba(3,10,14,.8))', border: `2px solid ${T.c}`,
      boxShadow: late ? `0 0 16px rgba(${T.glow},.65)` : '0 2px 8px rgba(0,0,0,.6)'});
    const nm = el('div', 'abs t', {left: 0, top: 4 * q + 'px', width: '100%', textAlign: 'center', fontSize: 27 * q + 'px', lineHeight: 34 * q + 'px'});
    nm.append(el('span', null, {color: T.c, fontWeight: 700, marginRight: '8px'}, yn), el('span', null, {color: '#f3ead0'}, known ? p.herbName ?? '灵草' : '灵种'));
    card.append(nm);
    if (ripe) card.append(el('div', 'abs cal', {left: 0, top: 38 * q + 'px', width: '100%', textAlign: 'center', fontSize: 38 * q + 'px', lineHeight: 54 * q + 'px', letterSpacing: '6px', textIndent: '6px'}, '可采摘'));
    else {
      cell.timeT = el('div', 'abs', {left: 0, top: 36 * q + 'px', width: '100%', textAlign: 'center', fontSize: 37 * q + 'px', lineHeight: 44 * q + 'px', fontWeight: 700,
        fontFamily: 'XianSerif,serif', color: '#fff', fontVariantNumeric: 'tabular-nums', textShadow: `0 0 8px rgba(${T.glow},.6)`});
      const bar = el('div', 'abs', {left: 14 * q + 'px', right: 14 * q + 'px', bottom: 9 * q + 'px', height: 9 * q + 'px', borderRadius: '6px', overflow: 'hidden', background: 'rgba(255,255,255,.14)'});
      cell.fill = el('div', 'abs', {left: 0, top: 0, height: '100%', width: '0%', borderRadius: '6px', overflow: 'hidden',
        background: `linear-gradient(90deg,rgba(${T.glow},.5),${T.c})`, boxShadow: `0 0 8px rgba(${T.glow},.9)`});
      cell.fill.append(el('div', 'abs', {left: 0, top: 0, width: '45%', height: '100%', background: 'linear-gradient(90deg,transparent,rgba(255,255,255,.9),transparent)',
        animation: 'sheen 2.2s linear infinite'}));
      bar.append(cell.fill); card.append(cell.timeT, bar);
    }
    const front = cell.top = div(s.x, s.y, s.w, s.h, {pointerEvents: 'none'}); front.append(card);
    const need = !ripe && needOf(p), bub = (kind, x, y, w) => { const hh = w * ASP.bubble, b = div(x, y, w, hh, {animation: 'bob 1.5s ease-in-out infinite', pointerEvents: 'none'});
      b.append(img('bubble', 0, 0, w, hh), img('bubble_' + kind, w * .1, hh * .48 - w * .4, w * .8, w * .8, {objectFit: 'contain'})); front.append(b); };
    if (ripe) bub('harvest', s.w - 84, Math.max(top + ph * .15, -90), 108);
    else if (need) bub({water: 'water', weed: 'bug', fertilize: 'fertilize'}[need], s.w - 78, -60, 104);
    return cell;
  },
  tick() { this.update(); },
  seedTotal: () => Object.values(S?.seeds ?? {}).reduce((a, b) => a + b, 0),
  tapPlot(i) {
    if (i >= S.unlocked) return toast('境界提升后自动开垦');
    const p = S.plots[i];
    if (!p) return this.openSeeds(i);
    if (plotStage(p) === 4) return run(async () => { const m = await act('collect', {index: i}); this.burst(i, m); });
    const need = needOf(p);
    if (need) return run(async () => { await act('tend', {index: i, kind: need}); this.fx(i, need); });
    // 品种随机：长出叶形（第 3 阶段）之前不揭晓，留一点开出什么的期待
    toast(`${plotStage(p) >= 3 || FAC?.seedChoice === 'player' ? p.herbName ?? '灵草' : '灵种萌发，品种尚未显形'} · 还需 ${fmtTime(p.readyAt - now())} 成熟`);
  },
  fx(i, kind) { const s = slot(i), k = {water: 'water_splash', weed: 'fx_bugs_fly', fertilize: 'sparkle'}[kind];
    const e = img(k, s.cx - 120, s.soilY - 90, 240, null, {mixBlendMode: kind === 'weed' ? 'normal' : 'screen', animation: 'fxpop 1s ease-out forwards'});
    stage.append(e, text(CARE_NAME[kind], s.cx - 120, s.soilY - 200, 240, 40, {animation: 'up 1.4s ease-out forwards', color: '#d6f5b0'}));
    setTimeout(() => { e.remove(); }, 1200); },
  burst(i, msg) { const s = slot(i), e = img('harvest_burst', s.cx - 160, s.soilY - 250, 320, null, {mixBlendMode: 'screen', animation: 'fxpop 1s ease-out forwards'});
    const t = text(msg.replace(/^收获 /, '+'), s.cx - 300, s.soilY - 280, 600, 40, {animation: 'up 1.6s ease-out forwards', color: '#d6f5b0'});
    stage.append(e, t); setTimeout(() => { e.remove(); t.remove(); }, 1600); },
  async mainAction() {
    if (!this.mode) return toast('没有成熟或待照料的灵田');
    if (this.mode === 'sow') return this.openSeeds(S.plots.findIndex((p, i) => !p && i < S.unlocked));
    await run(async () => { let n = 0;
      for (let i = 0; i < S.unlocked; i++) { const p = S.plots[i]; if (!p) continue;
        if (this.mode === 'harvest' && plotStage(p) === 4) { const m = await act('collect', {index: i}); this.burst(i, m); n++; }
        else if (this.mode === 'care' && plotStage(p) < 4) { const k = needOf(p); if (k) { await act('tend', {index: i, kind: k}); this.fx(i, k); n++; } } }
      toast((this.mode === 'harvest' ? '收获 ' : '照料 ') + n + ' 块地'); });
  },
  openSeeds(i) {
    const tiers = Object.entries(S.seeds).filter(([, n]) => n > 0).map(([t]) => Number(t));
    if (!tiers.length) return toast('没有种子了，可去坊市货架购买');
    this.tier = tiers.includes(this.tier) ? this.tier : tiers.at(-1);
    const pool = CAT.herbs.filter(h => h.tier === this.tier), choose = FAC?.seedChoice === 'player';
    const sh = sheet(1080, 960, `${i + 1}号灵田 · 选择种子`, `${this.tier}段种子 ×${S.seeds[this.tier]} · ${choose ? '点一下就种下，种什么收什么' : '品种随机'}`);
    if (tiers.length > 1) tiers.forEach((t, k) => sh.body.append(smallBtn(t + '段', k * 180, 0, 170, () => { this.tier = t; sh.close(); this.openSeeds(i); }, t !== this.tier)));
    const top = tiers.length > 1 ? 80 : 0, sw = 150, gap = 45;
    const plant = herb => run(async () => { sh.close(); await act('plant', {index: i, tier: this.tier, ...(herb && choose ? {herbId: herb.id} : {})}); toast(`${i + 1}号灵田种下${S.plots[i]?.herbName ?? ''}`); });
    (choose ? pool : [null]).forEach((h, k) => { const x = (k % 5) * (sw + gap) + 15, y = top + Math.floor(k / 5) * (sw + 70);
      const c = tap(x, y, sw, sw + 60, () => plant(h));
      c.append(img('seed_slot', 0, 0, sw, sw * ASP.seed_slot), img(h ? herbKeyOf(h.id) : 'stage_sprout', sw * .14, sw * .1, sw * .72, sw * .8, {objectFit: 'contain'}),
        text(h ? h.name : '随机', -20, sw + 4, sw + 40, 30)); sh.body.append(c); });
    const fillAll = () => run(async () => { sh.close(); const h = choose ? pool[0] : null; let n = 0;
      for (let j = 0; j < S.unlocked; j++) if (!S.plots[j] && (S.seeds[this.tier] ?? 0) > 0) { await act('plant', {index: j, tier: this.tier, ...(h ? {herbId: h.id} : {})}); n++; }
      toast(`种满 ${n} 块地`); });
    sh.body.append(smallBtn('随机种满空地', 300, top + 2 * (sw + 70) + 10, 360, fillAll));
  },
  openBook() {
    const sh = sheet(330, 1840, '药典', '一段灵草：用途与五行');
    CAT.herbs.filter(h => h.tier === 1).forEach((h, k) => { const y = k * 160;
      sh.body.append(img(herbKeyOf(h.id), 0, y, 120, 140, {objectFit: 'contain'}), text(`${h.name} · ${h.element}`, 140, y + 14, 800, 36, {textAlign: 'left'}, 't gold'),
        text(h.main_use, 140, y + 70, 800, 28, {textAlign: 'left', color: '#a9c0d6'})); });
  },
};

// ======================================================================
// 修炼
// ======================================================================
SCREENS.cultivate = {
  seal: '修炼',
  build() {
    stage.append(img('bg_sky', 0, 0, W, H), mist(1250, 90, .3, 1));
    const IW = 1000, IX = 85, IY = 520, k = IW / 1254, CX = IX + 620 * k, CY = IY + 470 * k; this.C = [CX, CY];
    const isl = div(IX, IY, IW, IW, {animation: 'float 6s ease-in-out infinite'});
    const cw = 380, ch = cw * ASP.cultivator_sit;
    this.ring = img('qi_ring', CX - IX - 260, CY - IY - 390, 520, 520 * ASP.qi_ring, {mixBlendMode: 'screen', opacity: .9, animation: 'spin 18s linear infinite'});
    isl.append(img('island_cultivate', 0, 0, IW, IW), this.ring, img('cultivator_sit', CX - IX - cw / 2 - 15, CY - IY + 120 - ch, cw, ch, {animation: 'breath 4s ease-in-out infinite', transformOrigin: '50% 100%'}));
    stage.append(isl);
    this.motes = div(0, 0, W, H); stage.append(this.motes, mist(1500, 70, .35, 0));
    for (let i = 0; i < 14; i++) { const a = Math.random() * 6.28, r = 360 + Math.random() * 120;
      this.motes.append(img('sparkle', CX + Math.cos(a) * r, CY - 170 + Math.sin(a) * r * .6, 22 + Math.random() * 14, null,
        {animation: `suck ${3 + Math.random() * 2}s ease-in infinite`, animationDelay: -Math.random() * 4 + 's', '--dx': -Math.cos(a) * r + 'px', '--dy': -Math.sin(a) * r * .6 + 'px'})); }
    stage.append(this.title = text('', 0, 1610, W, 54, {}, 't gold'));
    const FW = 980, FH = FW * ASP.bar_frame, IL = .102 * FW, IWW = .796 * FW, IT = .25 * FH, IH = .51 * FH;
    const bar = (y, fill) => { const b = div((W - FW) / 2, y, FW, FH), clip = div(IL, IT, 0, IH, {overflow: 'hidden', borderRadius: IH / 2 + 'px'});
      clip.append(img(fill, 0, 0, IWW, IH)); const t = text('', IL, IT, IWW, 32, {height: IH + 'px', lineHeight: IH + 'px', fontWeight: 700});
      b.append(img('bar_frame', 0, 0, FW, FH), clip, t); stage.append(b); return {clip, t, w: IWW}; };
    this.xp = bar(1690, 'bar_fill_xp'); this.qi = bar(1825, 'bar_fill_qi');
    this.note = text('', 0, 1965, W, 30, {color: '#a9c0d6'}); stage.append(this.note);
    const bw = 450, bh = bw * ASP.banner_success; this.bt = tap((W - bw) / 2, 2060, bw, bh, () => this.breakthrough());
    this.bt.append(img('banner_success', 0, 0, bw, bh), text('突 破', 0, bh / 2 - 34, bw, 54, {letterSpacing: '14px'}, 't gold')); stage.append(this.bt);
  },
  update() {
    if (!S) return;
    this.title.textContent = `${S.realmName} · ${LAYER[S.layer - 1] ?? S.layer}层`;
    const xp = Math.min(1, S.xp / S.target), qi = Math.min(1, S.qi / S.qiMax);
    this.xp.clip.style.width = this.xp.w * xp + 'px'; this.xp.t.textContent = `修为 ${fmtNum(S.xp)} / ${fmtNum(S.target)}`;
    this.qi.clip.style.width = this.qi.w * qi + 'px'; this.qi.t.textContent = `灵气 ${fmtNum(S.qi)} / ${fmtNum(S.qiMax)}`;
    this.note.textContent = S.xp >= S.target ? '修为已满 · 可以突破' : '吐纳中 · 修为自动增长 · 离线按半速计，每日最多 8 小时';
    this.bt.classList.toggle('dim', S.xp < S.target);
  },
  tick() { if ((this.n = (this.n ?? 0) + 1) % 5 === 0) refresh(); },   // 修为在服务端结算，每 5 秒同步一次
  breakthrough() {
    if (S.xp < S.target) return toast(`修为不足，还差 ${fmtNum(S.target - S.xp)}`);
    run(async () => { const m = await act('breakthrough'); const fail = /失败/.test(m), [CX, CY] = this.C;
      const e = fail ? img('breakthrough_fail', CX - 260, CY - 300, 520, null, {animation: 'fxpop 1.6s ease-out forwards'})
        : img('breakthrough_pillar', CX - 220, CY - 820, 440, null, {mixBlendMode: 'screen', animation: 'fxpop 1.8s ease-out forwards'});
      stage.append(e); setTimeout(() => e.remove(), 1900); toast(m || (fail ? '突破失败' : '突破成功')); });
  },
};

// ======================================================================
// 丹房
// ======================================================================
const FURNACE_HOURS = [0, 20, 50, 100, 160, 250, 360, 500, 680, 900];
// 丹药图标：按功效分色（修为绿 / 回气蓝 / 悟道紫 / 突破赤 / 突破辅白），按品阶分 1～3 级
const EFFECT_KEY = {修为: 'xp', 回气: 'qi', 悟道: 'wu', 突破: 'bt', 突破辅: 'aux'}, KIND_KEY = {cultivation: 'xp', recovery: 'qi', insight: 'wu', breakthrough: 'bt'};
const GRADE_N = {下品: 1, 中品: 2, 上品: 2, 极品: 3};
const pillIcon = (effect, grade) => `pill_${effect ?? 'xp'}_${GRADE_N[grade] ?? 1}`;
const pillOf = id => CAT.pills.find(p => p.id === id);
const recipeOf = id => CAT.recipes.find(r => r.recipe_id === id || r.id === id);
const iconOfRecipe = r => pillIcon(EFFECT_KEY[r?.effect_category] ?? KIND_KEY[pillOf(r?.pill_id)?.kind], r?.grade);
const iconOfPill = id => { const r = CAT.recipes.find(x => x.pill_id === id), p = pillOf(id); return r ? iconOfRecipe(r) : pillIcon(KIND_KEY[p?.kind], p?.grade); };
SCREENS.alchemy = {
  seal: '丹房', back: 'home',
  build() {
    stage.append(img('bg_alchemy', 0, 0, W, H));
    const PX = 576, PY = 1552, FW = 520, FH = FW * ASP.furnace_fire, FX = PX, FY = PY + 70 - FH; this.F = {FX, FY, FW, FH};
    // 程序化丹火：后层火舌 + 前层炉底火（炉心蓝焰比例随丹炉等级），炉身受光、地面火光、火星、烟
    const CW = 900, CH = 900, CX0 = FX - CW / 2, CY0 = PY + 90 - CH;
    const mk = () => { const c = el('canvas', '', {position: 'absolute', left: CX0 + 'px', top: CY0 + 'px', width: CW + 'px', height: CH + 'px', pointerEvents: 'none'}); c.width = CW; c.height = CH; return c; };
    const back = mk(), front = mk();
    const sprite = stops => { const s = el('canvas'); s.width = s.height = 128; const g = s.getContext('2d'), r = g.createRadialGradient(64, 64, 0, 64, 64, 64);
      stops.forEach(([o, c]) => r.addColorStop(o, c)); g.fillStyle = r; g.fillRect(0, 0, 128, 128); return s; };
    const sprFire = sprite([[0, 'rgba(255,240,190,1)'], [.2, 'rgba(255,190,80,.85)'], [.5, 'rgba(240,90,20,.4)'], [1, 'rgba(160,20,0,0)']]);
    const sprBlue = sprite([[0, 'rgba(235,252,255,1)'], [.25, 'rgba(120,220,255,.85)'], [.6, 'rgba(40,120,255,.35)'], [1, 'rgba(10,40,200,0)']]);
    const ox = CW / 2, fireY = FY + FH * .80 - CY0; let P = [];
    const spawn = (isFront, blue) => {
      if (isFront) { const core = Math.random() < blue; return {x: ox + (Math.random() - .5) * FW * (core ? .26 : .42), y: fireY + (core ? 30 : 40) + Math.random() * 16, vx: (Math.random() - .5) * .4,
        vy: -(1 + Math.random() * 1.2) * (core ? 1.5 : 1), life: 0, max: (core ? 24 : 16) + Math.random() * 14, size: (core ? 48 : 34) + Math.random() * 34, front: 1, blue: core, w: Math.random() * 6.28, pull: core ? .02 : 0}; }
      const side = Math.random() < .6, sx = side ? (Math.random() < .5 ? -1 : 1) : 0, big = Math.random() < .2;
      return {x: side ? ox + sx * FW * (.30 + Math.random() * .12) : ox + (Math.random() - .5) * FW * .5, y: fireY + (side ? -10 : 20) + Math.random() * 20, vx: sx * (.25 + Math.random() * .5),
        vy: -(2.2 + Math.random() * 2.6) * (big ? 1.3 : 1), life: 0, max: (side ? 70 : 45) + Math.random() * 40, size: (big ? 110 : 55) + Math.random() * 40, front: 0, blue: Math.random() < blue * .35, w: Math.random() * 6.28, pull: side ? .004 : .01};
    };
    const lit = img('furnace_fire', FX - FW / 2, FY, FW, FH, {filter: 'sepia(1) saturate(5) hue-rotate(-20deg) brightness(1.5)', mixBlendMode: 'screen',
      WebkitMaskImage: 'linear-gradient(transparent 45%,#000 85%)', maskImage: 'linear-gradient(transparent 45%,#000 85%)', opacity: 0});
    const floorLit = div(FX - 420, PY - 120, 840, 300, {borderRadius: '50%', background: 'radial-gradient(closest-side,rgba(255,170,70,.75),rgba(255,110,30,.35) 45%,transparent)', mixBlendMode: 'screen', pointerEvents: 'none'});
    this.fIdle = img('furnace_idle', FX - FW / 2, FY, FW, FH); this.fFire = img('furnace_fire', FX - FW / 2, FY, FW, FH);
    this.embers = div(0, 0, 0, 0);
    for (let i = 0; i < 34; i++) this.embers.append(img('sparkle', FX - 200 + Math.random() * 400, FY + FH * .72, 8 + Math.random() * 18, null, {filter: 'sepia(1) saturate(6) hue-rotate(-15deg)', mixBlendMode: 'screen',
      animation: `ember ${1.6 + Math.random() * 1.6}s ease-out infinite`, animationDelay: -Math.random() * 3 + 's', '--ex': (Math.random() * 260 - 130) + 'px'}));
    this.smoke = div(0, 0, 0, 0);
    for (let i = 0; i < 3; i++) this.smoke.append(img('smoke', FX - 70 + i * 20, FY - 260, 140, null, {opacity: 0, animation: 'rise 4.5s ease-out infinite', animationDelay: -i * 1.5 + 's'}));
    stage.append(floorLit, back, this.fIdle, this.fFire, lit, front, this.embers, this.smoke);
    const t0 = performance.now(), self = this;
    (function loop(t) {
      if (!back.isConnected) return;
      const on = self.firing, heat = .82 + .12 * Math.sin((t - t0) / 1000 * 7.3) + .07 * Math.sin((t - t0) / 1000 * 13.1 + 1) + .05 * Math.sin((t - t0) / 1000 * 2.1);
      const blue = Math.min(.85, .05 + (S?.alchemy?.level ?? 1) * .08);
      if (on) { for (let i = 0; i < 4; i++) P.push(spawn(0, blue)); for (let i = 0; i < 3; i++) P.push(spawn(1, blue)); }
      const bg = back.getContext('2d'), fg = front.getContext('2d'); bg.clearRect(0, 0, CW, CH); fg.clearRect(0, 0, CW, CH);
      bg.globalCompositeOperation = fg.globalCompositeOperation = 'lighter';
      P = P.filter(p => p.life < p.max);
      for (const p of P) { p.life++; const k = p.life / p.max; p.w += .15; p.x += p.vx + Math.sin(p.w) * .9 * (1 - k) + (ox - p.x) * p.pull; p.y += p.vy * heat; p.vy *= .995;
        const s = p.size * (1 - k * .8), a = (k < .12 ? k / .12 : 1 - (k - .12) / .88) * (p.blue ? .55 : p.front ? .35 : .32);
        const g = p.front ? fg : bg; g.globalAlpha = Math.max(0, a); g.drawImage(p.blue ? sprBlue : sprFire, p.x - s / 2, p.y - s * .9, s, s * 1.8); }
      lit.style.opacity = on ? .35 + .45 * (heat - .75) : 0; floorLit.style.opacity = on ? .55 + .6 * (heat - .8) : .15;
      requestAnimationFrame(loop);
    })(t0);
    // 丹炉等级牌
    const LW = 380, LH = LW * ASP.furnace_level, lv = div(20, 1230, LW, LH + 40);
    this.lvT = text('', LW * .3, LH * .2, LW * .62, 36, {}, 't gold');
    const lvBar = div(LW * .32, LH * .62, LW * .56, 10, {borderRadius: '5px', background: 'rgba(0,0,0,.55)', overflow: 'hidden'});
    this.lvFill = el('div', '', {height: '100%', background: 'linear-gradient(90deg,#b9863a,#f2d27e)'}); lvBar.append(this.lvFill);
    this.lvS = text('', 0, LH + 4, LW, 24, {color: '#cfe0d0'}); lv.append(img('furnace_level', 0, 0, LW, LH), this.lvT, lvBar, this.lvS); stage.append(lv);
    // 炉位
    const q = div(850, 1040, 290); q.append(text('炉位（最多 2 炉）', 0, -44, 290, 26, {color: '#cfe0d0'}));
    this.slots = [0, 1].map(i => { const b = tap(60, i * 200, 170, 170, () => this.tapSlot(i)), fr = img('furnace_slot', 0, 0, 170, 170),
      ic = img('pill_001', 28, 26, 114, 114, {objectFit: 'contain'}), t = text('', -40, 168, 250, 26); b.append(fr, ic, t); q.append(b); return {fr, ic, t}; });
    stage.append(q);
    // 左侧徽章
    const badge = (y, icon, label, fn) => { const g = tap(30, y, 150, 242, fn);
      g.append(img('side_badge', 0, 0, 150), img(icon, 17, 14, 116, 116, {objectFit: 'contain'}), text(label, 0, 136, 150, 34, {}, 't gold')); stage.append(g); };
    badge(640, 'icon_book', '丹方', () => this.openBook()); badge(900, 'icon_pills', '丹药', () => this.openBag());
    // 状态、最近丹方、按钮
    stage.append(div(0, 1660, W, 600, {background: 'linear-gradient(rgba(5,14,20,0),rgba(5,14,20,.55) 25%,rgba(5,14,20,.7))'}));
    stage.append(this.stT = text('', 0, 1690, W, 50, {}, 't gold'), this.subT = text('', 0, 1758, W, 30, {color: '#cfe0d0'}));
    this.recentBox = div(0, 1820, W, 240); stage.append(this.recentBox);
    const bw = 420, bh = bw * ASP.btn_breakthrough; this.btn = tap(585 - bw / 2, 2085, bw, bh, () => this.mainAction());
    this.btnT = text('', 0, bh / 2 - 30, bw, 48, {letterSpacing: '10px'}, 't gold'); this.btn.append(img('btn_breakthrough', 0, 0, bw, bh), this.btnT); stage.append(this.btn);
  },
  recent() { const own = S.unlockedRecipes ?? []; let r = JSON.parse(localStorage.getItem('yimai-recent') || '[]').filter(id => own.includes(id));
    for (const id of own) if (r.length < 3 && !r.includes(id)) r.push(id); return r.slice(0, 3); },
  update() {
    if (!S) return;
    const q = S.alchemy.queue, t = now(), ready = q.filter(b => b.readyAt <= t), cur = q.find(b => b.readyAt > t && b.startedAt <= t);
    this.firing = !!cur; const hot = q.length > 0;
    this.fIdle.style.display = hot ? 'none' : ''; this.fFire.style.display = hot ? '' : 'none';
    this.embers.style.display = this.firing ? '' : 'none'; this.smoke.style.display = hot ? '' : 'none';
    const nm = b => recipeOf(b.recipeId)?.name ?? b.pillId;
    this.stT.textContent = ready.length ? `丹成 · ${ready.map(nm).join('、')}` : cur ? `炼制中 · ${nm(cur)}` : q.length ? '等待开炉' : '丹炉空闲';
    this.subT.textContent = ready.length ? '点「收丹」逐炉结算（可能炸炉）' : cur ? `还需 ${fmtTime(cur.readyAt - t)} · 离线照常炼制` : '选一张丹方开炉';
    this.btnT.textContent = ready.length ? '收 丹' : q.length >= S.alchemy.queueMax ? '炉位已满' : q.length ? '排 队' : '开 炉';
    this.slots.forEach((s, i) => { const b = q[i]; s.ic.style.display = b ? '' : 'none'; s.fr.style.filter = b ? '' : 'brightness(.7)';
      const fk = !b ? 'furnace_slot' : b.readyAt <= t ? 'furnace_slot_done' : b.startedAt <= t ? 'furnace_slot_active' : 'furnace_slot';
      if (s.k !== fk) { s.k = fk; s.fr.src = ART[fk].src; const big = fk !== 'furnace_slot'; Object.assign(s.fr.style, {left: big ? '-8px' : '0', top: big ? '-8px' : '0', width: big ? '186px' : '170px', height: big ? '186px' : '170px'}); }
      if (b) { s.ic.src = ART[iconOfRecipe(recipeOf(b.recipeId))].src; s.t.textContent = b.readyAt <= t ? '可收丹' : b.startedAt > t ? '等待中' : fmtTime(b.readyAt - t); } else s.t.textContent = '空'; });
    const L = S.alchemy.level, hrs = (S.furnaceMs ?? 0) / HOUR, next = FURNACE_HOURS[L] ?? null;
    this.lvT.textContent = `丹炉 Lv${L}`; this.lvFill.style.width = next ? Math.min(100, hrs / next * 100) + '%' : '100%';
    this.lvS.textContent = next ? `${hrs.toFixed(1)}/${next} 小时 · 成功率 +${L}%` : `已满级 · 成功率 +${L}%`;
    const key = this.recent().join();
    if (key !== this.recentKey) { this.recentKey = key; this.recentBox.replaceChildren();
      this.recent().forEach((id, i) => { const r = recipeOf(id), sw = 150, x = 585 - (3 * sw + 160) / 2 + i * (sw + 80), c = tap(x, 0, sw, 220, () => this.openMat(id));
        c.append(img('seed_slot', 0, 0, sw, sw * ASP.seed_slot), img(iconOfRecipe(r), sw * .13, sw * .12, sw * .74, sw * .74, {objectFit: 'contain'}), text(r?.name ?? id, -40, sw + 4, sw + 80, 30));
        this.recentBox.append(c); }); }
  },
  tick() { this.update(); },
  tapSlot(i) { const b = S.alchemy.queue[i]; if (!b) return this.openMat(this.recent()[0]); if (b.readyAt <= now()) this.claim(); else toast(`${recipeOf(b.recipeId)?.name}：还需 ${fmtTime(b.readyAt - now())}`); },
  mainAction() { const q = S.alchemy.queue; if (q.some(b => b.readyAt <= now())) return this.claim();
    if (q.length >= S.alchemy.queueMax) return toast('两个炉位都在用，等丹成后收丹'); this.openMat(this.recent()[0]); },
  claim() { run(async () => { const m = await act('claimFurnace'); const {FX, FY} = this.F;
    m.split('；').forEach((one, i) => setTimeout(() => { const fail = /失败/.test(one);
      const e = img(fail ? 'fx_explode' : 'pill_burst', FX - (fail ? 300 : 230), FY - (fail ? 160 : 140), fail ? 600 : 460, null, {mixBlendMode: fail ? 'normal' : 'screen', animation: 'fxpop 1.4s ease-out forwards'});
      stage.append(e); setTimeout(() => e.remove(), 1500); toast(fail ? '炸炉！材料与火耗已损失' : one); }, i * 1600)); }); },
  async openMat(rid, years) {
    if (!rid) return toast('还没有丹方');
    const r = recipeOf(rid), qs = new URLSearchParams({recipeId: rid}); if (years) qs.set('years', JSON.stringify(years));
    let p; try { p = await req('alchemy-preview?' + qs); } catch (e) { return toast(e.message); }
    const rowH = 150, h = 380 + p.ingredients.length * rowH + 260;
    const sh = sheet(2240 - h - 40, h, `${r.name} · ${r.grade}`, '每味药材可选年份 · 成功率按全炉最低年份计 · 同年份先用低品质');
    const chosen = Object.fromEntries(p.ingredients.map(l => [l.herbId, l.year ?? 100]));
    p.ingredients.forEach((l, i) => { const y = i * rowH, row = div(0, y, 960, rowH - 10);
      const cur = l.years.find(o => o.year === l.year);
      row.append(img(herbKeyOf(l.herbId), 0, 0, 110, 120, {objectFit: 'contain'}), text(`${l.name} ×${l.quantity}`, 125, 8, 330, 34, {textAlign: 'left'}),
        text(l.enough ? `库存 ${cur?.available ?? 0}（${YEAR_NAME[l.year]}）` : '库存不够', 125, 60, 330, 26, {textAlign: 'left', color: l.enough ? '#a9c0d6' : '#ff9d8a'}));
      l.years.forEach((o, k) => { const on = o.year === l.year, cw = 150, chh = cw * ASP['year_tag_' + o.year];
        const chip = tap(465 + k * 160, 50 - chh / 2, cw, chh, () => { if (o.disabled) return; sh.close(); this.openMat(rid, {...chosen, [l.herbId]: o.year}); },
          {opacity: o.disabled ? .35 : 1, filter: on ? 'drop-shadow(0 0 10px #ffe7a8) brightness(1.1)' : 'brightness(.85)', transform: on ? 'scale(1.08)' : ''});
        chip.append(img('year_tag_' + o.year, 0, 0, cw, chh), text(`${YEAR_NAME[o.year]} ${o.available}`, 0, chh / 2 - 18, cw, 26, {height: '36px', lineHeight: '36px', color: o.year === 10000 ? '#5a3a08' : '#16324a', textShadow: 'none', fontWeight: 700}));
        row.append(chip); });
      sh.body.append(row); });
    const by = p.ingredients.length * rowH + 10, info = text('', 0, by, 960, 32, {whiteSpace: 'normal', lineHeight: '52px'});
    const full = S.alchemy.queue.length >= S.alchemy.queueMax;
    if (p.ready) { info.innerHTML = `成功率 <b style="color:#ffe7a8">${p.successPercent}%</b>（含丹炉 Lv${p.furnaceLevel} +${p.furnaceLevel}%）<br>预计出丹 ${p.expectedYield} 颗 · 炉时 ${fmtTime(p.durationMs)} · 火耗 ${p.fireCost} 灵石`;
      sh.body.append(info, smallBtn(full ? '炉位已满' : S.alchemy.queue.length ? '排入第 2 炉' : '开 炉', 300, by + 130, 360, () => {
        if (full) return toast('最多 2 炉，先收丹');
        run(async () => { sh.close(); const m = await act('openFurnace', {recipeId: rid, years: chosen});
          localStorage.setItem('yimai-recent', JSON.stringify([rid, ...this.recent().filter(x => x !== rid)])); this.recentKey = ''; this.update(); toast(m); }); }, full)); }
    else { info.textContent = '材料不足，无法开炉'; sh.body.append(info, smallBtn('去灵田种药', 300, by + 100, 360, () => { sh.close(); show('field'); })); }
  },
  openBook() {
    const own = new Set(S.unlockedRecipes ?? []), pity = FAC?.epicPityKills, sh = sheet(300, 1900, '丹方册', `已得 ${own.size} / ${CAT.recipes.length} · 未得丹方靠历练掉落` + (pity ? ` · 极品保底 ${fmtNum(S.epicPity ?? 0)} / ${fmtNum(pity)} 杀` : ''));
    [...CAT.recipes].sort((a, b) => a.band - b.band).forEach((r, i) => { const o = own.has(r.recipe_id), cw = 460, ch = cw * ASP.recipe_card, x = (i % 2) * 490, y = Math.floor(i / 2) * (ch + 30);
      const c = tap(x, y, cw, ch, () => o ? (sh.close(), this.openMat(r.recipe_id)) : toast(`未获得：在历练 ${r.band + 1} 段掉落`));
      c.append(img('recipe_card', 0, 0, cw, ch), img(iconOfRecipe(r), ch * .1, ch * .12, ch * .76, ch * .76, {objectFit: 'contain', filter: o ? '' : 'grayscale(.6) brightness(.5) opacity(.85)'}),
        text(o ? r.name : '？？？', ch, ch * .16, cw - ch - 20, 34, {textAlign: 'left', color: o ? '' : '#8a9aa8'}, o ? 't gold' : 't'),
        text(`${r.band + 1}段 · ${r.grade} · ${r.effect_category}`, ch, ch * .56, cw - ch - 20, 22, {textAlign: 'left', color: '#a9c0d6'}));
      sh.body.append(c); });
  },
  openBag() {
    const items = Object.entries(S.pills ?? {}).filter(([, n]) => n > 0);
    const sh = sheet(1020, 1200, '丹药', '修为丹药量按炼制时境界固定 · 突破丹在突破时使用');
    if (!items.length) sh.body.append(text('还没有丹药，开炉炼一炉吧', 0, 40, 960, 34, {color: '#a9c0d6'}));
    items.forEach(([id, n], i) => { const p = pillOf(id), y = i * 170, kind = p?.kind;
      sh.body.append(img(iconOfPill(id), 20, y, 130, 130, {objectFit: 'contain'}), text(`${p?.name ?? id} ×${n}`, 170, y + 18, 540, 38, {textAlign: 'left'}, 't gold'),
        text({cultivation: '增加修为', recovery: '恢复灵气', insight: '1 小时内修炼加速', breakthrough: '突破时使用'}[kind] ?? '仅供收藏', 170, y + 74, 540, 26, {textAlign: 'left', color: '#a9c0d6'}));
      if (['cultivation', 'recovery', 'insight'].includes(kind)) sh.body.append(smallBtn('服 用', 700, y + 30, 240, () => run(async () => { const m = await act('usePill', {pillId: id}); toast(m); sh.close(); this.openBag(); })));
    });
  },
};

// ======================================================================
// 储物戒：人物页的子页面。装备 / 材料 / 灵草 / 丹药 / 种子，四格一行；点格子看详情
// ======================================================================
const PILL_USE = {cultivation: '增加修为', recovery: '恢复灵气', insight: '1 小时内修炼加速', breakthrough: '突破时使用'};
const shortEffect = s => String(s ?? '').split(/[（(]/)[0];
const GRADE_NAME = ['凡品', '良品', '精品', '灵品', '仙品'], SLOT_NAME = {weapon: '武器', robe: '法衣', charm: '护符', shoes: '鞋履'};
const MAIN_KEY = {weapon: 'attack', robe: 'defense', charm: 'health', shoes: 'evasion'}, STAT_NAME = {attack: '攻击', defense: '防御', health: '气血', evasion: '闪避'};
const fmtStat = (k, v) => k === 'evasion' ? (v * 100).toFixed(1) + '%' : fmtNum(Math.round(v));
const ITEM_DESC = {'ITEM-ENHANCE': '强化已穿戴的装备', 'ITEM-REFINE': '洗练装备词条；回收装备获得', 'ITEM-PAGE': '10 张合成一部随机功法'};
// 七阶分三档图：1–2 阶低阶、3–5 阶中阶、6–7 阶高阶
const gearIcon = (slot, tier) => `${slot}_${tier >= 6 ? 3 : tier >= 3 ? 2 : 1}`;
const matIcon = name => /强化/.test(name) ? 'icon_enhance_stone' : /洗练/.test(name) ? 'icon_refine_stone' : /残页/.test(name) ? 'icon_manual_page'
  : /碎片/.test(name) ? 'icon_fragment' : 'icon_monster_mat';
// 储物戒里东西的总数，用来给人物页的入口亮红点
const ringCount = () => { const L = S?.loot ?? {}, st = S?.storage ?? {};
  return (st.equipment ?? []).filter(e => !e.worn).length + (L.gear?.length ?? 0) + (st.stacks ?? []).reduce((t, x) => t + x.quantity, 0)
    + (L.enhanceStones ?? 0) + (L.manualPages ?? 0) + Object.values(L.materials ?? {}).reduce((t, n) => t + n, 0) + Object.values(L.fragments ?? {}).reduce((t, n) => t + n, 0); };
SCREENS.ring = {
  seal: '储物', back: 'profile', cat: 0, sel: null,
  CATS: ['装备', '材料', '灵草', '丹药', '种子'],
  items() {
    const L = S.loot ?? {};
    if (this.cat === 0) {
      const own = (S.storage?.equipment ?? []).filter(e => !e.worn && e.slot).map(e => ({key: e.id, n: 1, name: e.name, icon: gearIcon(e.slot, e.tier), grade: e.grade,
        title: e.name, sub: `${e.tier}阶 · ${GRADE_NAME[e.grade] ?? ''} · ${STAT_NAME[MAIN_KEY[e.slot]]} ${fmtStat(MAIN_KEY[e.slot], e.stats?.[MAIN_KEY[e.slot]] ?? 0)}`,
        desc: (e.affixCap ? `词条 +${(e.affix * 100).toFixed(1)}%；` : '') + `回收得洗练石 ${e.recycleYield ?? 0}；换装在人物页`,
        go: ['回 收', () => { if (this.confirm !== e.id) { this.confirm = e.id; return toast(`再点一次确认回收，得洗练石 ${e.recycleYield ?? 0}`); }
          this.confirm = null; run(async () => toast(await act('recycle', {equipmentId: e.id}))); }]}));
      const pend = {}; for (const g of L.gear ?? []) { const k = `${g.slot}-${g.tier}-${g.grade}`; pend[k] = (pend[k] ?? 0) + 1; }
      return [...own, ...Object.entries(pend).map(([k, n]) => { const [slot, tier, grade] = k.split('-'); return {key: 'p' + k, n, icon: gearIcon(slot, +tier), grade: +grade,
        name: `${tier}阶${SLOT_NAME[slot]}`, title: `${tier}阶${GRADE_NAME[grade]}${SLOT_NAME[slot]}`, sub: '历练掉落 · 已记录', desc: '装备配置导入后自动转为可穿戴装备'}; })];
    }
    if (this.cat === 1) {
      const list = (S.storage?.stacks ?? []).filter(x => x.quantity > 0).map(x => ({key: x.id, n: x.quantity, name: x.name, icon: matIcon(x.name), title: x.name, sub: '材料', desc: ITEM_DESC[x.id] ?? '',
        ...(x.id === FAC?.manualPageId ? {go: ['去功法', () => show('gongfa')]} : {})}));
      if (L.enhanceStones) list.push({key: 'stone', n: L.enhanceStones, name: '强化石', icon: 'icon_enhance_stone', title: '强化石', sub: '历练掉落', desc: '用于装备强化（强化接入后可用）'});
      if (L.manualPages) list.push({key: 'page', n: L.manualPages, name: '功法残页', icon: 'icon_manual_page', title: '功法残页', sub: '历练掉落', desc: '10 张合成一部随机功法', go: ['去功法', () => show('gongfa')]});
      for (const [t, n] of Object.entries(L.materials ?? {})) if (n > 0) list.push({key: 'mat' + t, n, name: `${t}段妖材`, icon: ART['mat_1'] ? `mat_${t >= 6 ? 3 : t >= 3 ? 2 : 1}` : 'icon_monster_mat', title: `${t}段妖兽材料`, sub: '历练掉落', desc: '坊市与营造用材料'});
      const frag = Object.values(L.fragments ?? {}).reduce((t, n) => t + n, 0);
      if (frag) list.push({key: 'frag', n: frag, name: '功法碎片', icon: 'icon_fragment', title: '功法碎片', sub: '历练掉落（二段起）', desc: '功法升阶材料'});
      return list;
    }
    if (this.cat === 2) return Object.entries(S.herbs ?? {}).filter(([, n]) => n > 0).map(([k, n]) => {
      const [name, year, quality] = JSON.parse(k), h = CAT.herbs.find(x => x.name === name);
      return {key: k, n, name, icon: herbKeyOf(h?.herb_id ?? h?.id), tag: YEAR_NAME[year] ?? year + '年', tagColor: YEAR_COLOR[year], year,
        title: `${YEAR_NAME[year] ?? year + '年'}${name}`, sub: `${quality}品 · ${h?.element ?? ''} · ${h ? h.band + 1 + '段' : ''}`,
        desc: h?.main_use ?? '', go: ['去丹房', () => show('alchemy')]}; })
      .sort((a, b) => a.name.localeCompare(b.name, 'zh') || b.year - a.year);
    if (this.cat === 3) return Object.entries(S.pills ?? {}).filter(([, n]) => n > 0).map(([id, n]) => {
      const p = pillOf(id), use = ['cultivation', 'recovery', 'insight'].includes(p?.kind);
      return {key: id, n, name: p?.name ?? id, icon: iconOfPill(id), title: p?.name ?? id, sub: `${p?.grade ?? ''} · ${PILL_USE[p?.kind] ?? '仅供收藏'}`,
        desc: shortEffect(p?.pill_effect),
        go: use ? ['服 用', () => run(async () => { toast(await act('usePill', {pillId: id})); })] : p?.kind === 'breakthrough' ? ['去修炼', () => show('cultivate')] : null}; });
    return Object.entries(S.seeds ?? {}).filter(([, n]) => n > 0).map(([t, n]) => ({key: t, n, name: `${t}段种子`, icon: 'stage_seed',
      title: `${t}段灵草种子`, sub: FAC?.seedChoice === 'player' ? '播种时可选品种' : '播种时品种随机', desc: `可种出${t}段灵草`, go: ['去灵田', () => show('field')]}));
  },
  build() {
    try { localStorage.setItem('yimai-ring-seen', String(ringCount())); } catch {}
    stage.append(img('bg_sky', 0, 0, W, H), img('bg_ring', 0, 480, W, null, {maskImage: 'linear-gradient(transparent, #000 220px)', WebkitMaskImage: 'linear-gradient(transparent, #000 220px)'}));
    this.tabs = this.CATS.map((n, i) => { const t = tap(45 + i * 216, 630, 216, 110, () => { this.cat = i; this.sel = null; this.update(); }); stage.append(t); return t; });
    stage.append(img('bag_panel', 45, 740, 1080));
    this.grid = el('div', 'scroll', {left: '135px', top: '885px', width: '900px', height: '880px'});
    this.detail = div(105, 1800, 960, 300);
    stage.append(this.grid, this.detail);
  },
  update() {
    if (!this.grid) return;
    this.tabs.forEach((t, i) => { const on = i === this.cat, w = on ? 216 : 200, h = w * ASP[on ? 'tab_on' : 'tab_off'];
      t.replaceChildren(img(on ? 'tab_on' : 'tab_off', (216 - w) / 2, 110 - h, w, h), text(this.CATS[i], 0, 110 - h / 2 - 20, 216, 34, {height: '40px', lineHeight: '40px', color: on ? '#ffe7a8' : '#b9c7c0'}, on ? 't gold' : 't')); });
    const items = this.items(), key = items.map(x => x.key + x.n).join() + this.cat + this.sel;
    if (key === this.key) return; this.key = key;
    const cs = 200, gap = 33, rh = 250;
    this.grid.replaceChildren(div(0, 0, 10, Math.max(4, Math.ceil(items.length / 4)) * rh));
    if (!this.sel || !items.some(x => x.key === this.sel)) this.sel = items[0]?.key ?? null;
    for (let i = 0; i < Math.max(16, Math.ceil(items.length / 4) * 4); i++) {
      const it = items[i], x = (i % 4) * (cs + gap), y = Math.floor(i / 4) * rh, sh = cs * ASP.item_slot;
      const c = tap(x, y, cs, sh, () => { if (it) { this.sel = it.key; this.update(); } });
      c.append(img('item_slot', 0, 0, cs, sh));
      if (it) {
        if (it.grade != null) c.append(img('frame_g' + (it.grade + 1), -6, -4, cs + 12, (cs + 12) * ASP['frame_g' + (it.grade + 1)]));
        if (it.key === this.sel) c.append(img('item_slot_sel', -24, -12, cs + 48, (cs + 48) * ASP.item_slot_sel, {animation: 'pulse 2.4s ease-in-out infinite'}));
        c.append(img(it.icon, cs * .16, sh * .14, cs * .68, sh * .66, {objectFit: 'contain'}),
          text('×' + fmtNum(it.n), cs * .3, sh - 58, cs * .6, 28, {textAlign: 'right'}));
        if (it.tag) c.append(text(it.tag, 18, 20, 80, 24, {textAlign: 'left', color: it.tagColor}));
      }
      this.grid.append(c);
    }
    const it = items.find(x => x.key === this.sel);
    this.detail.replaceChildren(img('stat_frame', 0, 0, 960));
    if (!it) return this.detail.append(text(`还没有${this.CATS[this.cat]}`, 0, 120, 960, 36, {color: '#a9c0d6'}));
    this.detail.append(img(it.icon, 80, 80, 160, 160, {objectFit: 'contain'}),
      text(`${it.title} ×${fmtNum(it.n)}`, 270, 82, 640, 42, {textAlign: 'left'}, 't gold'),
      text(it.sub, 270, 138, 640, 28, {textAlign: 'left', color: '#cfe0d0'}),
      text(it.desc, 270, 176, it.go ? 400 : 620, 26, {textAlign: 'left', color: '#a9c0d6', whiteSpace: 'normal', lineHeight: '34px', height: '70px', overflow: 'hidden'}));
    if (it.go) this.detail.append(smallBtn(it.go[0], 690, 150, 220, it.go[1]));
  },
};

// ======================================================================
// 人物：立绘 + 四件装备 + 储物戒 / 功法入口 + 属性（境界属性 + 装备加成）
// ======================================================================
const SLOTS = [['weapon', '武器', 80, 760], ['robe', '法衣', 80, 1080], ['charm', '护符', 890, 760], ['shoes', '鞋履', 890, 1080]];
SCREENS.profile = {
  seal: '人物',
  build() {
    stage.append(img('bg_sky', 0, 0, W, H), img('bg_profile', 0, 480, W, null, {maskImage: 'linear-gradient(transparent, #000 220px)', WebkitMaskImage: 'linear-gradient(transparent, #000 220px)'}), div(0, 480, W, 1755, {background: 'linear-gradient(transparent, rgba(5,12,26,.25) 220px)'}));
    const cw = 640, ch = cw * ASP.char_stand;
    stage.append(img('char_platform', 135, 1440, 900, null, {animation: 'pulse 4s ease-in-out infinite'}),
      img('char_stand', (W - cw) / 2, 1560 - ch, cw, ch, {animation: 'breath 5s ease-in-out infinite', transformOrigin: '50% 100%'}));
    this.slots = SLOTS.map(([slot, name, x, y]) => { const c = tap(x, y, 200, 200, () => this.openSlot(slot, name)); stage.append(c); return c; });
    const entry = (k, label, x, go) => { const c = tap(x, 1390, 200, 230, go); c.append(img(k, 10, 0, 180, 180 * ASP[k]), text(label, -20, 200, 240, 32, {}, 't gold')); stage.append(c); return c; };
    this.ringBtn = entry('entry_ring', '储物戒', 80, () => show('ring'));
    entry('entry_gongfa', '功法', 890, () => show('gongfa'));
    this.dot = img('notify_dot', 150, 0, 44, 44, {display: 'none'}); this.ringBtn.append(this.dot);
    stage.append(this.realm = text('', 0, 1768, W, 34, {color: '#e6efe2', textShadow: '0 2px 6px #000'}), this.debt = img('icon_debt', 960, 1620, 130, 130, {display: 'none', transform: 'rotate(-12deg)'}));
    this.stats = div(105, 1830, 960, 300); stage.append(this.stats);
  },
  update() {
    if (!this.stats) return;
    let seen = 0; try { seen = Number(localStorage.getItem('yimai-ring-seen') ?? 0); } catch {}
    this.dot.style.display = ringCount() > seen ? 'block' : 'none';
    const debt = (S.storage?.debt ?? 0) + (S.storage?.owed ?? 0);
    this.debt.style.display = debt ? 'block' : 'none';
    this.realm.textContent = `${S.realmName}${LAYER[S.layer - 1] ?? S.layer}层 · 修为 ${fmtNum(S.xp)} / ${fmtNum(S.target)}` + (debt ? ` · 欠账 ${fmtNum(debt)}` : '');
    const st = S.storage ?? {}, worn = Object.fromEntries((st.equipment ?? []).filter(e => e.worn).map(e => [e.slot, e]));
    this.slots.forEach((c, i) => { const [slot, name] = SLOTS[i], e = worn[slot];
      c.replaceChildren(...(e ? [img('item_slot', 0, -5, 200, 200 * ASP.item_slot), img('frame_g' + (e.grade + 1), -6, -9, 212, 212 * ASP['frame_g' + (e.grade + 1)]),
          img(gearIcon(slot, e.tier), 30, 25, 140, 150, {objectFit: 'contain'})] : [img('equip_' + slot, 0, 0, 200, 200, {filter: 'saturate(.5) brightness(.75)'})]),
        text(e ? e.name : name, -20, 206, 240, 30, {color: e ? '#ffe7a8' : '#b9c7c0'}, e ? 't gold' : 't')); });
    const a = S.realmAttributes ?? {}, b = st.bonuses ?? {}, sum = k => (a[k] ?? 0) + (b[k] ?? 0);
    const power = Math.round(3 * sum('attack') + 2 * sum('defense') + .15 * sum('health'));
    const row = (label, k, x, y) => [text(label, x, y, 120, 30, {textAlign: 'left', color: '#a9c0d6'}),
      text(fmtNum(sum(k)) + (b[k] ? ` (+${fmtNum(b[k])})` : ''), x + 110, y - 4, 260, 36, {textAlign: 'left'})];
    this.stats.replaceChildren(img('stat_frame', 0, 0, 960),
      text('战力 ' + fmtNum(power), 0, 58, 960, 46, {}, 't gold'),
      ...row('攻击', 'attack', 200, 135), ...row('防御', 'defense', 560, 135),
      ...row('气血', 'health', 200, 195), ...row('闪避', 'evasion', 560, 195));
  },
  openSlot(slot, name) {
    const st = S.storage ?? {}, key = MAIN_KEY[slot], all = (st.equipment ?? []).filter(e => e.slot === slot);
    const worn = all.find(e => e.worn), cands = all.filter(e => !e.worn).sort((x, y) => (y.stats?.[key] ?? 0) - (x.stats?.[key] ?? 0));
    if (!all.length) return toast(`还没有${name}，历练会掉落`);
    const enh = st.enhance?.[slot] ?? {level: 0}, debt = (st.debt ?? 0) + (st.owed ?? 0);
    const sh = sheet(560, 1640, `${name}${enh.level ? ' +' + enh.level : ''}`, debt ? `欠账 ${fmtNum(debt)} 灵石：还清前不能强化、洗练` : '强化等级跟着部位走，换装不浪费');
    const reopen = () => { sh.close(); this.openSlot(slot, name); };
    let y = 0;
    const gearRow = (e, y) => { const g = 'frame_g' + (e.grade + 1);
      sh.body.append(img('item_slot', 10, y, 150, 150 * ASP.item_slot), img(g, 5, y - 4, 160, 160 * ASP[g]), img(gearIcon(slot, e.tier), 30, y + 18, 110, 120, {objectFit: 'contain'}),
        text(e.name, 185, y + 6, 520, 38, {textAlign: 'left'}, 't gold'),
        text(`${e.tier}阶 · ${GRADE_NAME[e.grade] ?? ''} · ${STAT_NAME[key]} ${fmtStat(key, e.stats?.[key] ?? 0)}`, 185, y + 56, 560, 28, {textAlign: 'left', color: '#cfe0d0'}),
        text(e.affixCap ? `词条 +${(e.affix * 100).toFixed(1)}%（上限 ${(e.affixCap * 100).toFixed(0)}%）` : '凡品无词条', 185, y + 96, 560, 26, {textAlign: 'left', color: '#a9c0d6'})); };
    if (worn) {
      gearRow(worn, y); y += 180;
      // 强化
      const eb = enh.blocked || (enh.stonesHave < enh.stones ? '强化石不足' : S.spiritStones < enh.cost ? '灵石不足' : null);
      sh.body.append(text(enh.chance == null ? (enh.blocked ?? '') : `强化 +${enh.level} → +${enh.level + 1} · 成功率 ${Math.round(enh.chance * 100)}% · 强化石 ${enh.stonesHave}/${enh.stones} · 灵石 ${fmtNum(enh.cost)}`,
        0, y, 960, 28, {textAlign: 'left', whiteSpace: 'normal'}),
        text(enh.dropOnFail ? '这一级失败会掉 1 级' : '这一级失败不掉级', 0, y + 40, 600, 24, {textAlign: 'left', color: enh.dropOnFail ? '#ff9a7a' : '#a9c0d6'}),
        smallBtn('强 化', 700, y + 10, 240, () => (eb || enh.chance == null) ? toast(eb || enh.blocked || '暂不能强化') : run(async () => { const msg = await act('enhance', {equipmentId: worn.id}); toast(msg); fxBurst(/成功/.test(msg) ? 'fx_enhance' : 'fx_enhance_fail'); reopen(); }), !!eb || enh.chance == null));
      y += 110;
      // 洗练
      const rb = debt ? '欠账' : !worn.affixCap ? '凡品' : (st.refineToday ?? 0) >= (st.refineDailyMax ?? 10) ? '已满' : null;
      sh.body.append(text(worn.affixCap ? `洗练：词条重掷为上限的 50%–100% · 洗练石 1 · 灵石 ${fmtNum(worn.refineCost ?? 0)} · 今日 ${st.refineToday ?? 0}/${st.refineDailyMax ?? 10}` : '洗练：凡品没有词条',
        0, y, 680, 28, {textAlign: 'left', whiteSpace: 'normal', lineHeight: '36px'}),
        smallBtn('洗 练', 700, y + 4, 240, () => rb ? toast({欠账: '欠账尚未结清', 凡品: '凡品没有词条', 已满: '今天洗练次数已用完'}[rb]) : run(async () => { toast(await act('refine', {equipmentId: worn.id})); reopen(); }), !!rb));
      y += 120;
    }
    sh.body.append(text(cands.length ? '储物戒里可换的' : '储物戒里没有其他' + name, 0, y, 960, 32, {}, 't gold')); y += 60;
    for (const e of cands) {
      gearRow(e, y);
      const d = (e.stats?.[key] ?? 0) - (worn?.stats?.[key] ?? 0);
      if (worn) sh.body.append(img(d >= 0 ? 'arrow_up' : 'arrow_down', 600, y + 4, 30, null), text(fmtStat(key, Math.abs(d)), 636, y + 6, 160, 30, {textAlign: 'left', color: d >= 0 ? '#7fe08a' : '#ff8a7a'}));
      const why = !e.wearable ? '境界不足' : e.downgrade ? '不能换低阶' : null;
      sh.body.append(text(why ?? (e.swapDebt ? `补差价 ${fmtNum(e.swapDebt)}（记账）` : ''), 185, y + 132, 560, 24, {textAlign: 'left', color: why ? '#ff8a7a' : '#ffd27a'}),
        smallBtn('换 上', 770, y + 40, 180, () => why ? toast(why) : run(async () => { toast(await act('equip', {equipmentId: e.id})); reopen(); }), !!why));
      y += 190;
    }
    sh.body.append(div(0, 0, 10, y + 40));
  },
};

// ======================================================================
// 功法：已得功法与修炼进度、残页合成
// ======================================================================
const Q_ORDER = ['凡', '良', '精', '灵', '玄', '地', '天', '仙', '神'];
SCREENS.gongfa = {
  seal: '功法',
  pages() { const id = FAC?.manualPageId; return id ? (S.storage?.stacks ?? []).find(x => x.id === id)?.quantity ?? 0 : S.loot?.manualPages ?? 0; },
  build() {
    stage.append(img('bg_sky', 0, 0, W, H), img('bg_gongfa', 0, 480, W, null, {maskImage: 'linear-gradient(transparent, #000 220px)', WebkitMaskImage: 'linear-gradient(transparent, #000 220px)'}));
    this.head = div(105, 630, 960, 290); stage.append(this.head);
    stage.append(img('bag_panel', 105, 935, 960, 1283));
    this.list = el('div', 'scroll', {left: '185px', top: '1070px', width: '800px', height: '1030px'}); stage.append(this.list);
  },
  update() {
    if (!this.list) return;
    const owned = Object.entries(S.ownedManuals ?? {}), pages = this.pages();
    const key = JSON.stringify(owned.map(([id, xp]) => [id, Math.floor(xp)])) + pages;
    this.head.replaceChildren(img('stat_frame', 0, 0, 960), img('icon_manual_page', 70, 84, 130, 140, {objectFit: 'contain'}),
      text(`功法加成 +${((S.manualBonus ?? 0) * 100).toFixed(2)}%`, 230, 80, 440, 40, {textAlign: 'left'}, 't gold'),
      text(`已得 ${owned.length} / ${CAT.manuals?.length ?? 0} 部 · 残页 ${pages} / 10`, 230, 136, 460, 28, {textAlign: 'left', color: '#cfe0d0'}),
      text('历练掉残页，10 张合成一部随机功法', 230, 180, 460, 24, {textAlign: 'left', color: '#a9c0d6'}),
      smallBtn('合 成', 700, 140, 200, () => pages < 10 ? toast(`残页不足，还差 ${10 - pages} 张`) : run(async () => toast(await act('synthesizeManual'))), pages < 10));
    if (key === this.key) return; this.key = key;
    const rows = owned.map(([id, xp]) => { const m = CAT.manuals.find(x => (x.gongfa_id ?? x.id) === id) ?? {}; return {m, xp, max: m.exp_table?.total_exp_to_max ?? m.maxXp ?? 1}; })
      .sort((a, b) => Q_ORDER.indexOf(b.m.quality) - Q_ORDER.indexOf(a.m.quality));
    this.list.replaceChildren(div(0, 0, 10, rows.length * 160));
    if (!rows.length) this.list.append(text('还没有功法', 0, 200, 800, 38, {}, 't gold'), text('历练会掉功法残页，攒够 10 张就能合成', 0, 260, 800, 28, {color: '#a9c0d6'}));
    rows.forEach(({m, xp, max}, i) => { const y = i * 160, pct = Math.min(1, xp / max);
      this.list.append(img('entry_gongfa', 0, y + 10, 120, 120 * ASP.entry_gongfa),
        text(m.name ?? '未知功法', 140, y + 14, 420, 38, {textAlign: 'left'}, 't gold'),
        text(`${m.quality ?? ''}品 · ${m.type ?? ''} · ${m.main_stat ?? ''}`, 140, y + 62, 420, 26, {textAlign: 'left', color: '#cfe0d0'}),
        div(140, y + 104, 620, 16, {background: 'rgba(0,0,0,.45)', borderRadius: '8px', border: '1px solid rgba(255,220,140,.4)'}),
        div(140, y + 104, 620 * pct, 16, {background: 'linear-gradient(90deg,#3fb58f,#ffe08a)', borderRadius: '8px'}),
        text(pct >= 1 ? '已圆满' : `${Math.floor(pct * 100)}%`, 560, y + 62, 200, 26, {textAlign: 'right', color: '#a9c0d6'})); });
  },
};

// ======================================================================
// 历练：上半是动画（adventure-scene.js，时间轴全由服务端推出），下半是选区 / 进行中 / 结算
// ======================================================================
let advScene = null;
const advCanvas = () => {
  if (advScene) return advScene.canvas;
  const canvas = el('canvas', 'abs', {left: '0px', top: '0px', width: '1170px', height: '780px'}); canvas.width = 1170; canvas.height = 780;
  advScene = {canvas, ready: import('./adventure-scene.js').then(async m => {
    const art = await m.loadAdventureArt('assets/adventure/');
    m.createAdventureScene(canvas, art, () => current === SCREENS.adventure ? m.runFromView(S?.adventure) : null, now);
  }).catch(e => { advScene.error = e.message; })};
  return canvas;
};
const DROP_TEXT = d => [d.seeds && `种子 ${d.seeds}`, d.manualPages && `残页 ${d.manualPages}`, d.enhanceStones && `强化石 ${d.enhanceStones}`,
  d.materials && `妖材 ${d.materials}`, d.fragments?.length && `碎片 ${d.fragments.length}`, d.equipment?.length && `装备 ${d.equipment.length} 件`,
  d.recipes?.length && `丹方 ${d.recipes.map(id => recipeOf(id)?.name ?? id).join('、')}`, d.pills?.length && `丹药 ${d.pills.length}`,
  d.pity && '（极品保底触发）'].filter(Boolean).join(' · ');
SCREENS.adventure = {
  seal: '历练', mode: 'start', tier: null, exitArm: false,
  build() {
    stage.append(img('bg_sky', 0, 0, W, H), mist(1500, 90, .3, 1));
    const frame = div(0, 540, W, 780, {overflow: 'hidden', borderTop: '3px solid #c9a55a', borderBottom: '3px solid #c9a55a', boxShadow: '0 0 30px rgba(0,0,0,.6)', background: '#0b1a2c'});
    // 没在历练时，画面停在所选历练地的远景（far / mid / ground 三层叠起来）
    this.preview = div(0, 0, W, 780); this.previewZone = '';
    frame.append(this.preview, advCanvas()); stage.append(frame);
    this.idle = text('', 0, 880, W, 40, {color: '#cfe0d0'}); stage.append(this.idle);
    const box = div(45, 1350, 1080, 870, {boxSizing: 'border-box', borderStyle: 'solid', borderWidth: '140px 170px',
      borderImage: `url(${ART.sheet_panel.src}) 140 170 fill / 140px 170px stretch`});
    this.panel = div(45, 1350, 1080, 870); stage.append(box, this.panel);
    this.key = '';
  },
  tick() { this.update(); },
  update() {
    if (!this.panel) return;
    const run = S.adventure, t = now();
    this.idle.textContent = run ? '' : '选一处历练之地，修士便会出发';
    const pz = run ? '' : (this.zone ?? 'mountain');
    if (pz !== this.previewZone) { this.previewZone = pz;
      this.preview.replaceChildren(...(pz ? ['far', 'mid', 'ground'].map(n => { const i = new Image(); i.src = `assets/adventure/bg/${pz}/${n}.png`;
        Object.assign(i.style, {position: 'absolute', left: '0px', top: '0px', height: '780px', width: 'auto'}); return i; }) : [])); }
    this.idle.style.display = 'none';
    const kills = run ? (t >= run.endsAt ? run.plannedKills : Math.min(run.plannedKills, Math.floor(Math.max(0, t - run.startedAt) / run.killMs))) : 0;
    const key = [run?.startedAt, kills, run && Math.ceil(Math.max(0, run.endsAt - t) / 1000), this.mode, this.tier, this.zone, this.exitArm, S.revision].join();
    if (key === this.key) return; this.key = key;
    if (run && t >= run.endsAt && !this.pulled) { this.pulled = true; refresh(); }
    if (!run || t < run.endsAt) this.pulled = false;
    const P = this.panel; P.replaceChildren();
    if (run && this.mode !== 'queue') return this.showRun(P, run, kills, t);
    this.showPicker(P);
  },
  showRun(P, adv, kills, t) {
    const done = t >= adv.endsAt, q = S.adventureQueue ?? {queue: []};
    P.append(text(`${adv.zoneName} · ${adv.tier}段`, 0, 70, 1080, 46, {}, 't gold'),
      text(`击杀 ${kills} / ${adv.plannedKills} · 灵石 +${fmtNum(kills * adv.stonesPerKill)}` + (done ? '' : ` · 剩余 ${fmtTime(adv.endsAt - t)}`), 0, 140, 1080, 32, {color: '#cfe0d0'}),
      text(`排队 ${q.queue.length} / ${q.queueMax ?? 2}` + (q.queue.length ? '：' + q.queue.map(x => `${x.zoneName}${x.tier}段`).join('、') : '') + ` · 今日还可排 ${q.queueOpen ?? 0} 场`, 80, 200, 920, 28, {color: '#a9c0d6', whiteSpace: 'normal'}));
    P.append(text('离开页面或下线也会继续打；排队的场次会接着自动开打。掉落在每场结算时发放。', 80, 330, 920, 26, {color: '#8fa7a0', whiteSpace: 'normal', lineHeight: '36px'}));
    if (S.lastAdventure) P.append(text('上一场：' + (DROP_TEXT(S.lastAdventure.drops ?? {}) || '无掉落') + ` · 灵石 +${fmtNum(S.lastAdventure.earned)}`, 80, 250, 920, 26, {color: '#a9c0d6', whiteSpace: 'normal', lineHeight: '36px'}));
    P.append(smallBtn(done ? '领取结算' : this.exitArm ? '确认退出' : '提前退出', 170, 560, 340, () => run(async () => {
      if (!done && !this.exitArm) { this.exitArm = true; this.key = ''; return toast('提前退出只结算已完成的击杀，再点一次确认'); }
      this.exitArm = false; toast(await act(done ? 'claimAdventure' : 'exitAdventure')); this.key = ''; })),
      smallBtn('排 队', 570, 560, 340, () => (q.queue.length >= (q.queueMax ?? 2) || !q.queueOpen) ? toast(q.queueOpen ? '排队已满' : '今日排队场次已用完') : (this.mode = 'queue', this.key = '', this.update()),
        q.queue.length >= (q.queueMax ?? 2) || !q.queueOpen));
  },
  showPicker(P) {
    const queue = this.mode === 'queue', maps = FAC?.maps ?? [], zones = FAC?.zones ?? [];
    const open = maps.filter(m => S.realm >= m.minRealm), top = Math.max(1, ...open.map(m => m.tier));
    const tier = Math.min(this.tier ?? top, top);
    const free = Math.max(0, (FAC?.freeRuns ?? 0) - (S.adventureStarts ?? 0));
    P.append(text(queue ? '排队下一场' : '选择历练之地', 0, 66, 1080, 44, {}, 't gold'),
      text((free ? `新手前 ${free} 场免入场费 · ` : '') + '段位越高，妖兽越强、掉落越好', 0, 124, 1080, 26, {color: '#a9c0d6'}));
    for (let i = 1; i <= top; i++) { const on = i === tier, c = tap(140 + (i - 1) * 118, 170, 104, 60, () => { this.tier = i; this.key = ''; this.update(); });
      c.append(div(0, 0, 104, 60, {borderRadius: '30px', background: on ? 'linear-gradient(#f3d58a,#b8873a)' : 'rgba(10,30,40,.6)', border: '2px solid #c9a55a'}),
        text(i + '段', 0, 12, 104, 30, {color: on ? '#3a2208' : '#e6efe2'})); P.append(c); }
    zones.forEach((z, i) => {
      const m = maps.find(x => x.zoneId === z.id && x.tier === tier), y = 260 + i * 104, locked = !m || S.realm < m.minRealm || z.minBand > tier - 1;
      const fee = m ? (S.adventureStarts ?? 0) < (FAC?.freeRuns ?? 0) ? 0 : m.fee : 0;
      const on = (this.zone ?? 'mountain') === z.id;
      const row = tap(110, y, 600, 92, () => { this.zone = z.id; this.key = ''; this.update(); });
      P.append(row, div(110, y, 860, 92, {borderRadius: '14px', pointerEvents: 'none', background: locked ? 'rgba(0,0,0,.25)' : on ? 'rgba(40,90,90,.6)' : 'rgba(20,60,70,.45)', border: on ? '2px solid #f3d58a' : '1px solid rgba(201,165,90,.5)'}),
        text(z.name, 140, y + 12, 300, 38, {textAlign: 'left', color: locked ? '#7d8a86' : '#ffe7a8'}, 't gold'),
        text(locked ? `${z.minBand + 1}段起开放` : `入场 ${fmtNum(fee)} · 每杀 ${fmtNum(m.stonesPerKill)} 灵石${z.dailyLimit ? ` · 每日 ${z.dailyLimit} 次` : ''}`, 140, y + 56, 560, 24, {textAlign: 'left', color: '#a9c0d6'}));
      if (!locked) P.append(smallBtn(queue ? '排 队' : '出 发', 740, y + 14, 210, () => run(async () => {
        toast(await act(queue ? 'queueAdventure' : 'startAdventure', {zoneId: z.id, tier})); this.mode = 'start'; this.key = ''; })));
    });
    if (queue) P.append(smallBtn('返 回', 400, 790, 280, () => { this.mode = 'start'; this.key = ''; this.update(); }));
    else if (S.lastAdventure) P.append(text('上一场：击杀 ' + S.lastAdventure.kills + ` · 灵石 +${fmtNum(S.lastAdventure.earned)}` + (DROP_TEXT(S.lastAdventure.drops ?? {}) ? ' · ' + DROP_TEXT(S.lastAdventure.drops ?? {}) : ''),
      110, 790, 860, 24, {color: '#a9c0d6', whiteSpace: 'normal', lineHeight: '32px'}));
  },
};

// 一次性特效：屏幕中间放一张特效图，放大淡出后移除（强化成功/失败、升级）
function fxBurst(key) {
  if (!ART[key]) return;
  const f = img(key, (W - 640) / 2, 900, 640, null, {zIndex: 60, pointerEvents: 'none', animation: 'fxpop 1.1s ease-out forwards'});
  stage.append(f); setTimeout(() => f.remove(), 1200);
}

// ======================================================================
// 洞府四个设施：坊市 / 营造 / 灵脉 / 门庭。费用与状态全部来自服务端（estatePanel、veinPanel、/facilities）
// 第 5 批美术到之前，先用天空底 + 面板；素材到了换 bg_* 即可
// ======================================================================
function facilityFrame(scr, bgKey) {
  stage.append(img(ART[bgKey] ? bgKey : 'bg_sky', 0, ART[bgKey] ? 480 : 0, W, ART[bgKey] ? null : H, ART[bgKey] ? {maskImage: 'linear-gradient(transparent, #000 220px)', WebkitMaskImage: 'linear-gradient(transparent, #000 220px)'} : {}),
    ...(ART[bgKey] ? [] : [mist(1500, 90, .3, 1)]));
  const box = div(45, 960, 1080, 1260, {boxSizing: 'border-box', borderStyle: 'solid', borderWidth: '140px 170px',
    borderImage: `url(${ART.sheet_panel.src}) 140 170 fill / 140px 170px stretch`});
  scr.panel = div(45, 960, 1080, 1260); stage.append(box, scr.panel); scr.key = '';
}
const row = (P, y, h) => P.append(div(110, y, 860, h, {borderRadius: '14px', background: 'rgba(20,60,70,.45)', border: '1px solid rgba(201,165,90,.5)'}));
const TALENT_COLOR = {凡骨: '#cfd6d2', 灵根: '#8fe0a0', 地灵根: '#7fc8ff', 天灵根: '#ffd27a'};

SCREENS.market = {
  seal: '坊市', back: 'home', tab: 0,
  build() { facilityFrame(this, 'bg_market'); },
  update() {
    if (!this.panel) return;
    const key = JSON.stringify([this.tab, S.herbs, S.seeds, S.seedPurchases, S.herbSales, S.spiritStones]); if (key === this.key) return; this.key = key;
    const P = this.panel; P.replaceChildren();
    P.append(text('坊市', 0, 74, 1080, 46, {}, 't gold'));
    ['货 架', '出售灵草'].forEach((n, i) => { const on = i === this.tab, c = tap(250 + i * 300, 150, 280, 70, () => { this.tab = i; this.key = ''; this.update(); });
      c.append(div(0, 0, 280, 70, {borderRadius: '35px', background: on ? 'linear-gradient(#f3d58a,#b8873a)' : 'rgba(10,30,40,.6)', border: '2px solid #c9a55a'}), text(n, 0, 16, 280, 32, {color: on ? '#3a2208' : '#e6efe2'})); P.append(c); });
    let y = 260;
    if (this.tab === 0) {
      const offers = FAC?.seedOffers ?? [], day = Math.floor(now() / 86400000), bought = S.seedPurchases?.day === day ? S.seedPurchases.counts : {};
      if (!offers.length) return P.append(img('icon_seed_bag', 440, 280, 200), text('货架商品待配置', 0, 540, 1080, 38, {}, 't gold'), text('种子目前从历练掉落和门庭派遣获得', 0, 600, 1080, 28, {color: '#a9c0d6'}));
      for (const o of offers) { const left = o.dailyLimit - (bought[o.id] ?? 0);
        row(P, y, 110); P.append(img('icon_seed_bag', 130, y + 10, 90, 90, {objectFit: 'contain'}), text(`${o.tier}段灵草种子`, 240, y + 14, 400, 38, {textAlign: 'left'}, 't gold'),
          text(`单价 ${fmtNum(o.price)} 灵石 · 今日还可买 ${left}`, 240, y + 64, 460, 26, {textAlign: 'left', color: '#a9c0d6'}),
          smallBtn('买 1 粒', 730, y + 22, 220, () => left <= 0 ? toast('今日已达限购') : run(async () => toast(await act('buySeeds', {offerId: o.id, quantity: 1}))), left <= 0));
        y += 126; }
      return;
    }
    const prices = FAC?.herbPrices ?? [], day = Math.floor(now() / 86400000), sold = S.herbSales?.day === day ? S.herbSales.count : 0, full = Math.max(0, (FAC?.herbSellDaily ?? 30) - sold);
    P.append(text(`今日还可原价出售 ${full} 株，之后按一成价收购`, 0, 236, 1080, 26, {color: '#a9c0d6'}));
    const herbs = Object.entries(S.herbs ?? {}).filter(([, n]) => n > 0).map(([k, n]) => { const [name, year, quality] = JSON.parse(k), h = CAT.herbs.find(x => x.name === name); return {name, year, quality, n, h, price: prices[h?.band ?? 0] ?? 0}; })
      .sort((a, b) => b.price - a.price || b.year - a.year);
    if (!herbs.length) return P.append(text('没有可出售的灵草', 0, 420, 1080, 34, {color: '#a9c0d6'}));
    const list = el('div', 'scroll', {left: '110px', top: '290px', width: '860px', height: '860px'}); P.append(list);
    list.append(div(0, 0, 10, herbs.length * 126));
    herbs.forEach((x, i) => { const y = i * 126;
      list.append(div(0, y, 860, 110, {borderRadius: '14px', background: 'rgba(20,60,70,.45)', border: '1px solid rgba(201,165,90,.5)'}),
        img(herbKeyOf(x.h?.herb_id ?? x.h?.id), 20, y + 8, 90, 94, {objectFit: 'contain'}),
        text(`${YEAR_NAME[x.year] ?? x.year + '年'}${x.name} ×${x.n}`, 130, y + 14, 420, 36, {textAlign: 'left', color: YEAR_COLOR[x.year]}, 't gold'),
        text(`${x.quality}品 · 每株 ${fmtNum(x.price)} 灵石`, 130, y + 62, 420, 26, {textAlign: 'left', color: '#a9c0d6'}),
        smallBtn('卖 1', 520, y + 22, 150, () => run(async () => toast(await act('sellHerbs', {herb: x.name, year: x.year, quality: x.quality, quantity: 1})))),
        smallBtn('全 卖', 690, y + 22, 150, () => { if (this.arm !== x.name + x.year + x.quality) { this.arm = x.name + x.year + x.quality; return toast(`再点一次，卖出全部 ${x.n} 株`); }
          this.arm = null; run(async () => toast(await act('sellHerbs', {herb: x.name, year: x.year, quality: x.quality, quantity: x.n}))); })); });
  },
};

SCREENS.build = {
  seal: '营造', back: 'home',
  build() { facilityFrame(this, 'bg_build'); },
  update() {
    if (!this.panel) return;
    const e = S.estatePanel ?? {}, key = JSON.stringify([e, S.spiritStones]); if (key === this.key) return; this.key = key;
    const P = this.panel; P.replaceChildren();
    const ALL = ['主殿', '山门', '庭院', '东偏殿', '石桥', '西偏殿', '灵泉', '药圃', '观星阁', '闭关洞', '藏宝阁', '演武台'];
    P.append(img('icon_estate_lv', 150, 40, 110), text(String(e.level ?? 1), 150, 70, 110, 44, {}, 't gold'), text(`洞府 ${e.level ?? 1} 级`, 0, 74, 1080, 46, {}, 't gold'),
      text(`当前境界可营造到 ${e.maxLevel} 级 · 门庭可容弟子 ${e.capacity} 人`, 0, 140, 1080, 28, {color: '#cfe0d0'}));
    ALL.forEach((b, i) => { const on = (e.buildings ?? []).includes(b), x = 150 + (i % 4) * 200, y = 230 + Math.floor(i / 4) * 150;
      P.append(div(x, y, 180, 120, {borderRadius: '16px', background: on ? 'rgba(60,110,90,.55)' : 'rgba(0,0,0,.3)', border: on ? '2px solid #f3d58a' : '1px dashed rgba(201,165,90,.4)'}),
        text(b, x, y + 24, 180, 34, {color: on ? '#ffe7a8' : '#6f7d79'}, on ? 't gold' : 't'), text(on ? '已建' : '未建', x, y + 70, 180, 24, {color: on ? '#a9e0b8' : '#6f7d79'})); });
    P.append(text('营造升级：每升一级新增一处建筑，门庭多容一名弟子', 0, 720, 1080, 26, {color: '#a9c0d6'}));
    const cost = e.upgradeCost;
    P.append(text(cost == null ? '已达当前境界上限，突破大境后可继续营造' : `升到 ${e.level + 1} 级需 ${fmtNum(cost)} 灵石`, 0, 790, 1080, 32, {}, 't gold'),
      smallBtn('营 造', 390, 860, 300, () => cost == null ? toast('已达当前境界营造上限') : S.spiritStones < cost ? toast('灵石不足') : run(async () => { toast(await act('upgradeEstate')); fxBurst('fx_upgrade'); }), cost == null || S.spiritStones < cost));
  },
};

SCREENS.vein = {
  seal: '灵脉', back: 'home',
  build() { facilityFrame(this, 'bg_vein'); this.orb = img(ART.vein_orb ? 'vein_orb' : 'vein_aura', 450, 560, 270, null, {animation: 'float 5s ease-in-out infinite', filter: 'drop-shadow(0 0 40px rgba(90,240,210,.7))'}); stage.append(this.orb); },
  update() {
    if (!this.panel) return;
    const v = S.veinPanel ?? {}, key = JSON.stringify([v, Math.floor(S.qi), S.spiritStones]); if (key === this.key) return; this.key = key;
    const P = this.panel; P.replaceChildren();
    const pct = Math.min(1, (S.qi ?? 0) / (v.qiMax || 1));
    P.append(text(`灵脉 ${v.level ?? 1} 级`, 0, 74, 1080, 46, {}, 't gold'),
      text('灵脉决定灵气容量；突破境界要消耗灵气，灵气会随时间恢复', 0, 140, 1080, 26, {color: '#a9c0d6'}),
      text(`灵气 ${fmtNum(S.qi ?? 0)} / ${fmtNum(v.qiMax ?? 0)}`, 0, 230, 1080, 34, {}, 't gold'),
      img('bar_qi_frame', 190, 270, 700),
      div(270, 352, 540, 40, {background: 'rgba(0,0,0,.35)', borderRadius: '20px'}),
      div(270, 352, 540 * pct, 40, {background: 'linear-gradient(90deg,#2fa8b4,#9ff0e8)', borderRadius: '20px', boxShadow: '0 0 18px rgba(120,240,220,.6)'}));
    const cost = v.upgradeCost;
    P.append(text(cost == null ? '已达当前境界上限，突破大境后可继续升级' : `升到 ${v.level + 1} 级：灵气上限 ${fmtNum(v.qiMax)} → ${fmtNum(v.nextQiMax)} · 需 ${fmtNum(cost)} 灵石`, 0, 520, 1080, 30, {color: '#cfe0d0'}),
      smallBtn('升 级', 390, 590, 300, () => cost == null ? toast('已达当前境界上限') : S.spiritStones < cost ? toast('灵石不足') : run(async () => { toast(await act('upgradeVein')); fxBurst('fx_upgrade'); }), cost == null || S.spiritStones < cost));
  },
};

SCREENS.gate = {
  seal: '门庭', back: 'home',
  build() { facilityFrame(this, 'bg_gate'); },
  tick() { this.update(); },
  update() {
    if (!this.panel) return;
    const e = S.estatePanel ?? {}, t = now(), ds = e.disciples ?? [];
    const key = JSON.stringify([e, S.spiritStones, ds.map(d => d.task && Math.ceil((d.task.readyAt - t) / 1000))]); if (key === this.key) return; this.key = key;
    const P = this.panel; P.replaceChildren();
    P.append(text(`门庭弟子 ${ds.length} / ${e.capacity ?? 0}`, 0, 74, 1080, 46, {}, 't gold'),
      text('派遣弟子外出 4 小时，带回灵石和 2 粒一段种子；每名弟子每天一次', 0, 140, 1080, 26, {color: '#a9c0d6'}));
    const rc = e.recruitCost, rb = rc == null ? '门庭人数已满，营造升级可扩容' : e.recruitedToday ? '今日已招募，明天再来' : S.spiritStones < rc ? '灵石不足' : null;
    P.append(img('icon_recruit', 120, 180, 80), text(rc == null ? '门庭已满' : `招募一名弟子需 ${fmtNum(rc)} 灵石（资质随机）`, 210, 214, 500, 28, {textAlign: 'left'}),
      smallBtn('招 募', 730, 196, 220, () => rb ? toast(rb) : run(async () => toast(await act('recruit'))), !!rb));
    if (!ds.length) return P.append(text('还没有弟子', 0, 420, 1080, 34, {color: '#a9c0d6'}));
    ds.forEach((d, i) => { const y = 300 + i * 150, ready = d.task && t >= d.task.readyAt;
      row(P, y, 132);
      const face = div(122, y + 8, 116, 116, {borderRadius: '58px', overflow: 'hidden', border: `3px solid ${TALENT_COLOR[d.talent]}`, background: '#0b1a2c'});
      face.append(img('disciple_' + (i % 3 + 1), -20, 0, 156, 156 * ASP['disciple_' + (i % 3 + 1)])); P.append(face);
      P.append(text(`弟子 ${i + 1}`, 256, y + 16, 200, 36, {textAlign: 'left'}, 't gold'), text(d.talent, 400, y + 18, 200, 34, {textAlign: 'left', color: TALENT_COLOR[d.talent]}),
        text(d.task ? (ready ? '已归来，可领取' : `外出中 · ${fmtTime(d.task.readyAt - t)} 后归来`) : d.dispatchedToday ? '今日已派遣' : `可派遣 · 带回 ${fmtNum(d.coins)} 灵石`, 256, y + 74, 420, 26, {textAlign: 'left', color: '#a9c0d6'}));
      const why = d.dispatchedToday ? '今日已派遣' : e.seedsFull ? '种子已有 30 粒，暂不派遣' : S.spiritStones < e.dispatchCost ? '灵石不足' : null;
      if (ready) P.append(smallBtn('领 取', 730, y + 30, 220, () => run(async () => toast(await act('claimDispatch', {discipleId: d.id})))));
      else if (!d.task) P.append(smallBtn(`派遣 ${fmtNum(e.dispatchCost)}`, 700, y + 30, 250, () => why ? toast(why) : run(async () => toast(await act('dispatch', {discipleId: d.id}))), !!why));
    });
  },
};

// ---------- 新手引导 ----------
// 第一次进游戏：种第一块地 → 看修炼 → 第一次历练。进度存本机（yimai-guide），随时可跳过；老玩家不显示
const GUIDE = [
  {screen: 'home', target: '灵田', say: '欢迎来到洞府！先去灵田，种下第一株灵草', done: () => current === SCREENS.field},
  {screen: 'field', target: '种满空地', say: '点这里，把空着的灵田都种上。灵草成熟后能炼丹，也能卖钱', done: () => S.plots.some(Boolean)},
  {target: '修炼', say: '灵草要长一阵子。先去看看修炼', done: () => current === SCREENS.cultivate},
  {screen: 'cultivate', target: '突 破', say: '吐纳一直在自动进行，下线也不停。修为攒满后点「突破」提升境界', ok: true},
  {target: '历练', say: '去历练斩妖：赚灵石，掉种子、丹方和装备', done: () => current === SCREENS.adventure},
  {screen: 'adventure', target: '出 发', say: '选一处历练之地，出发吧', done: () => !!S.adventure},
  {say: '修士出发了，下线也会接着打。灵草成熟、丹药炼成、弟子归来时，洞府会亮红点提醒你。祝道途顺遂！', ok: true},
];
const guideStep = () => { let v = null; try { v = localStorage.getItem('yimai-guide'); } catch {}
  if (v === null) { v = S.realm === 0 && S.layer === 1 && !S.adventureStarts && !Object.keys(S.herbs ?? {}).length ? '0' : 'done';
    try { localStorage.setItem('yimai-guide', v); } catch {} }
  return v === 'done' ? null : Number(v); };
const guideSet = v => { try { localStorage.setItem('yimai-guide', String(v)); } catch {} guide.key = ''; guide(); };
function guideTarget(label) {
  const want = label.replace(/\s+/g, ''), hit = [...stage.querySelectorAll('*')].find(e => e.childElementCount === 0 && e.textContent.replace(/\s+/g, '') === want && e.offsetParent !== null && !e.closest('.guide'));
  let c = hit; while (c && !c.onclick) c = c.parentElement; if (!hit) return null;
  const k = W / stage.getBoundingClientRect().width, o = stage.getBoundingClientRect();
  // 可点区域太大（比如整座浮岛）时只圈文字牌，免得光圈盖住半个屏幕
  const r = (c && c.getBoundingClientRect().width * k <= 500 ? c : hit).getBoundingClientRect();
  return {x: (r.left - o.left) * k, y: (r.top - o.top) * k, w: r.width * k, h: r.height * k};
}
function guide() {
  if (!S || !current) return;
  let i = guideStep();
  while (i != null && i < GUIDE.length && GUIDE[i].done?.()) { i++; try { localStorage.setItem('yimai-guide', i >= GUIDE.length ? 'done' : String(i)); } catch {} }
  if (i != null && i >= GUIDE.length) i = null;
  const step = i == null ? null : GUIDE[i], name = Object.keys(SCREENS).find(k => SCREENS[k] === current);
  const key = i + '|' + name + '|' + stage.childElementCount;
  if (key === guide.key && stage.querySelector('.guide')) return; guide.key = key;
  stage.querySelectorAll('.guide').forEach(e => e.remove());
  if (!step || (step.screen && step.screen !== name)) return;
  const r = step.target ? guideTarget(step.target) : null;
  if (r) stage.append(el('div', 'abs guide', {left: r.x - 14 + 'px', top: r.y - 14 + 'px', width: r.w + 28 + 'px', height: r.h + 28 + 'px', borderRadius: '28px',
    border: '6px solid #ffe08a', boxShadow: '0 0 40px #ffd25a, inset 0 0 30px rgba(255,210,90,.5)', pointerEvents: 'none', zIndex: 40, animation: 'pulse 1.4s ease-in-out infinite'}));
  const by = r ? (r.y > 1300 ? Math.max(560, r.y - 330) : Math.min(1900, r.y + r.h + 50)) : 1050;
  const box = el('div', 'abs guide', {left: '90px', top: by + 'px', width: '990px', minHeight: '220px', boxSizing: 'border-box', padding: '36px 48px 90px', zIndex: 41,
    background: 'linear-gradient(rgba(14,44,52,.96),rgba(8,26,34,.96))', border: '3px solid #c9a55a', borderRadius: '30px', boxShadow: '0 10px 40px rgba(0,0,0,.6)'});
  box.append(el('div', 't', {fontSize: '40px', lineHeight: '60px', color: '#f3ead2', whiteSpace: 'normal', position: 'static', textAlign: 'left'}, step.say));
  const skip = el('div', 't', {position: 'absolute', left: '48px', bottom: '24px', fontSize: '30px', color: '#8fa7a0', cursor: 'pointer'}, i < GUIDE.length - 1 ? '跳过引导' : '');
  skip.onclick = e => { e.stopPropagation(); guideSet('done'); };
  box.append(skip);
  if (step.ok) { const ok = el('div', 't gold', {position: 'absolute', right: '48px', bottom: '20px', fontSize: '38px', cursor: 'pointer'}, '知道了 ›');
    ok.onclick = e => { e.stopPropagation(); guideSet(i + 1 >= GUIDE.length ? 'done' : i + 1); }; box.append(ok); }
  stage.append(box);
}

// ---------- 离开归来 ----------
// 本机记一份状态快照（页面在前台时每次刷新都更新）；隔 10 分钟以上再打开或切回来，弹一张“离开这段时间”的结算单
const SNAP_KEY = 'yimai-snap';
function saveSnap() { if (!S) return; try { localStorage.setItem(SNAP_KEY, JSON.stringify({t: S.now, realm: S.realm, layer: S.layer, xp: S.xp, stones: S.spiritStones, starts: S.adventureStarts ?? 0})); } catch {} }
function welcomeBack() {
  let o = null; try { o = JSON.parse(localStorage.getItem(SNAP_KEY)); } catch {}
  if (!o || !S || S.now - o.t < 10 * 60000) return;
  const lines = [];
  if (o.realm === S.realm && o.layer === S.layer && S.xp > o.xp) lines.push(['修炼', `吐纳不停，修为 +${fmtNum(Math.floor(S.xp - o.xp))}`]);
  const ds = S.spiritStones - o.stones; if (ds) lines.push(['灵石', `${ds > 0 ? '+' : ''}${fmtNum(ds)}`]);
  const runs = (S.adventureStarts ?? 0) - o.starts;
  if (runs > 0) lines.push(['历练', `又打了 ${runs} 场` + (S.lastAdventure ? `，最近一场击杀 ${S.lastAdventure.kills}` + (DROP_TEXT(S.lastAdventure.drops ?? {}) ? '：' + DROP_TEXT(S.lastAdventure.drops ?? {}) : '') : '')]);
  if (S.adventure && now() >= S.adventure.endsAt) lines.push(['历练', '当前这场已打完，等你领取结算']);
  const ripe = S.plots.slice(0, S.unlocked).filter(p => p && plotStage(p) === 4).length, care = S.plots.slice(0, S.unlocked).filter(p => p && needOf(p)).length;
  if (ripe) lines.push(['灵田', `${ripe} 块灵草成熟，可以收获`]); else if (care) lines.push(['灵田', `${care} 块灵田需要照料`]);
  const pills = (S.alchemy?.queue ?? []).filter(b => b.readyAt <= now()).length; if (pills) lines.push(['丹房', `${pills} 炉丹药已成，可以收丹`]);
  const back = (S.estatePanel?.disciples ?? []).filter(d => d.task && now() >= d.task.readyAt).length; if (back) lines.push(['门庭', `${back} 名弟子已归来`]);
  if (!lines.length) return;
  const gap = S.now - o.t, d = Math.floor(gap / 86400000), h = Math.floor(gap % 86400000 / 3600000), m = Math.floor(gap % 3600000 / 60000);
  const away = d ? `${d} 天${h ? h + ' 小时' : ''}` : h ? `${h} 小时${m ? m + ' 分' : ''}` : `${m} 分钟`;
  const sh = sheet(760, 520 + lines.length * 110, '离开这段时间', `你离开了 ${away}，洞府一直在运转`);
  lines.forEach(([k, v], i) => sh.body.append(text(k, 40, i * 110 + 20, 160, 40, {textAlign: 'left'}, 't gold'),
    text(v, 200, i * 110 + 24, 740, 30, {textAlign: 'left', whiteSpace: 'normal', lineHeight: '40px', color: '#e6efe2'})));
  sh.body.append(smallBtn('知道了', 330, lines.length * 110 + 50, 300, () => sh.close()));
}

// ---------- 启动 ----------
(async () => {
  const man = await (await fetch('assets/web/manifest.json')).json();
  ART = man; ASP = Object.fromEntries(Object.entries(man).map(([k, v]) => [k, v.asp]));
  stage.append(text('载入中…', 0, 1200, W, 48));
  try {
    await ensureSession();
    const [st, herbs, recipes, pills, fac, manuals] = await Promise.all([req('state'), req('herbs'), req('recipes'), req('pills'), req('facilities'), req('manuals')]);
    CAT = {herbs: herbs.entries, recipes: recipes.entries, pills: pills.entries, manuals: manuals.entries}; FAC = fac; S = st; fetchedAt = performance.now();
    if (!S.active) await act('breathing');   // 吐纳常开：玩家一进游戏就在修炼，不提供停止开关
  } catch (e) { stage.replaceChildren(text('连接失败：' + e.message, 0, 1200, W, 40)); return; }
  show(SCREENS[location.hash.slice(1)] ? location.hash.slice(1) : 'home');
  welcomeBack(); saveSnap();
  setInterval(async () => { await refresh(); if (!document.hidden) saveSnap(); }, 15000);
  document.addEventListener('visibilitychange', async () => { if (document.hidden) return saveSnap(); await refresh(); welcomeBack(); saveSnap(); });
})();
})();
