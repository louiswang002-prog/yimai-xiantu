// 一脉仙途 新界面（洞府 / 灵田 / 修炼 / 丹房）。数据全部来自 /core-api，素材见 assets/web/manifest.json。
// 布局坐标是 1170×2532 设计画布；顶栏和导航由 shell.js 的 buildShell() 统一绘制。
(() => {
'use strict';
const W = 1170, H = 2532, HOUR = 3600000;
const stage = document.getElementById('stage'), phone = stage.parentElement;
const fit = () => { const t = `scale(${phone.clientWidth / W})`; stage.style.transform = t; if (newsLayer) newsLayer.style.transform = t; };
let newsLayer = null;
new ResizeObserver(fit).observe(phone);

// ---------- 崩溃记录 ----------
// iPhone 内存超限时系统会直接杀掉页面再自动刷新，页面里什么也来不及做。所以平时把"当前在哪、最近干了什么"
// 写进 localStorage，切到后台 / 正常离开时标记为"安全"；下次打开发现上次不是安全退出，就补报一条给后台。
const CW = (() => {
  const K = 'yimai-alive', t0 = Date.now(); let rec = {screen: '', sheet: '', trail: [], err: ''};
  try {
    const last = JSON.parse(localStorage.getItem(K) || 'null');
    if (last && last.live && Date.now() - last.ts < 30 * 60000) {
      const body = JSON.stringify({name: last.name, ua: navigator.userAgent, screen: last.screen, sheet: last.sheet, trail: last.trail, err: last.err,
        up: Math.round((last.ts - last.t0) / 1000), vw: `${screen.width}x${screen.height}@${devicePixelRatio}`, mem: navigator.deviceMemory ? navigator.deviceMemory + 'GB' : ''});
      setTimeout(() => fetch('/core-api/crash', {method: 'POST', headers: {'Content-Type': 'application/json'}, body, keepalive: true}).catch(() => {}), 3000);
    }
  } catch {}
  const save = live => { try { localStorage.setItem(K, JSON.stringify({...rec, live, t0, ts: Date.now(), name: S?.name ?? ''})); } catch {} };
  let pend = 0; const soon = () => { if (!pend) pend = setTimeout(() => { pend = 0; if (!document.hidden) save(true); }, 400); };
  addEventListener('pagehide', () => save(false));
  document.addEventListener('visibilitychange', () => save(!document.hidden));
  addEventListener('error', e => { rec.err = String(e.message || e.error || '').slice(0, 200); soon(); });
  addEventListener('unhandledrejection', e => { rec.err = String(e.reason?.message || e.reason || '').slice(0, 200); soon(); });
  setInterval(() => { if (!document.hidden) save(true); }, 20000);
  return {
    screen(n) { rec.screen = n; rec.sheet = ''; this.step('页:' + n); },
    sheet(t) { rec.sheet = String(t || '').slice(0, 30); this.step('窗:' + rec.sheet); },
    step(x) { rec.trail.push(x); if (rec.trail.length > 20) rec.trail.shift(); soon(); },
  };
})();

// ---------- 小工具 ----------
// 小窗叠小窗时只显示最上面那个（下面的先藏起来，关掉上面的再露出来）：两层整屏窗口同时画，苹果手机会内存超限
new MutationObserver(() => { const ms = [...stage.querySelectorAll(':scope > .sheetmask')]; let top = true;
  for (let i = ms.length - 1; i >= 0; i--) { ms[i].style.display = top ? '' : 'none'; if (ms[i].dataset.keep !== '1') top = false; } }).observe(stage, {childList: true});
let ART = {}, ASP = {};
const el = (tag, cls, style, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (style) Object.assign(e.style, style); if (text != null) e.textContent = text; return e; };
const img = (k, x, y, w, h, extra) => { const i = new Image(); i.src = ART[k]?.src ?? ''; i.draggable = false;
  Object.assign(i.style, {left: x + 'px', top: y + 'px', width: w + 'px', ...(h ? {height: h + 'px'} : {}), ...extra}); return i; };
const div = (x, y, w, h, extra) => el('div', 'abs', {left: x + 'px', top: y + 'px', width: w + 'px', ...(h ? {height: h + 'px'} : {}), ...extra});
const tap = (x, y, w, h, fn, extra) => { const d = el('div', 'tap', {left: x + 'px', top: y + 'px', width: w + 'px', height: h + 'px', ...extra}); d.onclick = e => { e.stopPropagation(); fn(); }; return d; };
const text = (s, x, y, w, size, extra, cls = 't') => el('div', 'abs ' + cls, {left: x + 'px', top: y + 'px', width: w + 'px', textAlign: 'center', fontSize: size + 'px', ...extra}, s);
const fmtTime = ms => { const s = Math.max(0, Math.ceil(ms / 1000)); const h = Math.floor(s / 3600), m = Math.floor(s % 3600 / 60), ss = s % 60;
  return h ? `${h}:${String(m).padStart(2, '0')}:${String(ss).padStart(2, '0')}` : `${m}:${String(ss).padStart(2, '0')}`; };
// 大数字：万、亿、兆、京、垓，保留三位有效数字；小于 10 的小数也保留三位有效数字（吐纳每秒 0.143）
const fmtNum = n => { n = Number(n) || 0; for (const [v, u] of [[1e20, '垓'], [1e16, '京'], [1e12, '兆'], [1e8, '亿'], [1e4, '万']]) if (Math.abs(n) >= v) return +(n / v).toPrecision(3) + u;
  return Math.abs(n) < 10 && n % 1 ? String(+n.toPrecision(3)) : String(Math.floor(n)); };
const fmtDur = sec => { sec = Math.max(0, sec); return sec < 90 ? '1 分钟' : sec < 5400 ? Math.ceil(sec / 60) + ' 分钟' : sec < 172800 ? +(sec / 3600).toFixed(1) + ' 小时' : +(sec / 86400).toFixed(1) + ' 天'; };
const YEARS = [100, 1000, 10000], YEAR_NAME = {100: '百年', 1000: '千年', 10000: '万年'}, YEAR_COLOR = {100: '#cfe0d0', 1000: '#7fd6ff', 10000: '#ffd27a'};
const LAYER = '一二三四五六七八九十';

// ---------- 接口 ----------
let session = localStorage.getItem('yimai-session') || '';
let S = null, fetchedAt = 0, CAT = {herbs: [], recipes: [], pills: []}, FAC = null, busy = false;
const now = () => (S?.now ?? Date.now()) + performance.now() - fetchedAt;
async function req(route, body) {
  if (body !== undefined) CW.step(body?.action ? route + ':' + body.action : route);
  const r = await fetch('/core-api/' + route, {method: body === undefined ? 'GET' : 'POST',
    headers: {'Content-Type': 'application/json', ...(session ? {Authorization: 'Bearer ' + session} : {})},
    body: body === undefined ? undefined : JSON.stringify(body)});
  const data = await r.json().catch(() => ({}));
  try { const nh = r.headers.get('X-News'); if (nh && data && typeof data === 'object') data.news = JSON.parse(decodeURIComponent(nh)); } catch {}
  if (!r.ok) throw Object.assign(new Error(data.error || '服务暂不可用'), {status: r.status});
  return data;
}
async function ensureSession() {
  if (session) { try { await req('state'); return; } catch (e) { if (e.status !== 401) throw e; } }
  // 老测试号（本机存着登录码）继续自动登录；新玩家走登录页：邀请码注册 / 账号密码登录
  const key = localStorage.getItem('yimai-key');
  if (key) { try { session = (await req('login', {key})).session; localStorage.setItem('yimai-session', session); return; } catch (e) { if (e.status !== 401) throw e; } }
  session = await loginScreen(); localStorage.setItem('yimai-session', session);
}
function logout() {
  run(async () => { try { await req('logout', {}); } catch {} session = ''; localStorage.removeItem('yimai-session'); localStorage.removeItem('yimai-key'); location.reload(); });
}

// ---------- 登录页（以后接微信登录；现在凭邀请码注册） ----------
const ICON = {
  user: '<svg viewBox="0 0 24 24"><circle cx="12" cy="8" r="4.2"/><path d="M3.5 21c.8-4.6 4.2-7 8.5-7s7.7 2.4 8.5 7z"/></svg>',
  lock: '<svg viewBox="0 0 24 24"><rect x="4.5" y="10" width="15" height="11" rx="2"/><path d="M8 10V7.5a4 4 0 0 1 8 0V10" fill="none" stroke="currentColor" stroke-width="2.2"/></svg>',
  seal: '<svg viewBox="0 0 24 24"><path d="M4 4h16v16H4z" fill="none" stroke="currentColor" stroke-width="2"/><path d="M8 8h8M8 12h8M8 16h5" stroke="currentColor" stroke-width="2"/></svg>',
  name: '<svg viewBox="0 0 24 24"><path d="M12 2c3 4 6 6 6 11a6 6 0 0 1-12 0c0-5 3-7 6-11z"/></svg>',
  chat: '<svg viewBox="0 0 24 24"><ellipse cx="9.5" cy="10" rx="7.5" ry="6.3"/><ellipse cx="16" cy="15.5" rx="6" ry="5" opacity=".85"/></svg>',
};
function loginScreen() {
  return new Promise(resolve => {
    let mode = 'in', busyL = false;
    const remembered = (() => { try { return localStorage.getItem('yimai-user') ?? ''; } catch { return ''; } })();
    const invite = new URLSearchParams(location.search).get('invite') ?? '';
    if (invite) mode = 'up';
    stage.replaceChildren();
    document.body.style.setProperty('--bd', `url("${ART.login_bg.src}")`);
    stage.append(div(0, 0, W, H, {background: 'linear-gradient(#141a20, #0c1014 60%, #07090c)'}),
      img('login_bg', 0, 0, W, W * ASP.login_bg, {maskImage: 'linear-gradient(#000 82%, transparent)', WebkitMaskImage: 'linear-gradient(#000 82%, transparent)'}),
      div(0, 1080, W, 1452, {background: 'radial-gradient(ellipse 70% 30% at 50% 20%, rgba(190,200,210,.10), transparent 70%)'}));
    const root = div(0, 0, W, H, {}); root.className = 'abs login'; stage.append(root);
    const toastL = el('div', 'toast t'); stage.append(toastL);
    const say = m => { toastL.textContent = m; toastL.style.display = 'block'; clearTimeout(say.t); say.t = setTimeout(() => toastL.style.display = 'none', 2600); };
    const field = (icon, ph, type, y, value = '', attrs = {}) => {
      const box = div(190, y, 790, 104); box.className = 'abs lfield';
      const ic = el('div', 'lic'); ic.innerHTML = ICON[icon];
      const inp = el('input'); Object.assign(inp, {type, placeholder: ph, value, autocomplete: 'off', spellcheck: false, ...attrs});
      box.append(ic, inp); root.append(box); return inp;
    };
    const draw = () => {
      root.replaceChildren();
      const up = mode === 'up', top = 1290, bottom = up ? 2390 : 2230;
      const panel = div(90, top, 990, bottom - top); panel.className = 'abs lpanel';
      panel.append(el('i', 'lc tl'), el('i', 'lc tr'), el('i', 'lc bl'), el('i', 'lc br'));
      root.append(panel);
      [['登 录', 'in', 230], ['注 册', 'up', 590]].forEach(([n, m, x]) => {
        const t = tap(x, 1196, 350, 100, () => { if (mode !== m) { mode = m; draw(); } }); t.className = 'tap ltab' + (mode === m ? ' on' : '');
        t.append(text(n, 0, 22, 350, 46, {}, 't')); root.append(t); });
      let y = top + 70; const f = {};
      if (up) {
        f.invite = field('seal', '请输入邀请码', 'text', y, invite, {autocapitalize: 'characters'}); y += 128;
        f.name = field('name', '道号（游戏中的名字，1–8 字）', 'text', y, '', {maxLength: 8}); y += 128;
      }
      f.user = field('user', up ? '设置账号（4–20 位字母或数字）' : '请输入账号', 'text', y, up ? '' : remembered, {autocapitalize: 'none', maxLength: 20}); y += 128;
      f.pass = field('lock', up ? '设置密码（至少 6 位）' : '请输入密码', 'password', y, '', {maxLength: 64, autocomplete: up ? 'new-password' : 'current-password'}); y += 128;
      let remember = !!remembered || !up;
      if (!up) {
        const r = tap(200, y, 400, 60, () => { remember = !remember; ck.textContent = remember ? '✓' : ''; });
        const ck = el('div', 'abs lck', null, remember ? '✓' : ''); r.append(ck, text('记住账号', 70, 6, 220, 36, {textAlign: 'left', color: '#d9cdb0'}));
        root.append(r); y += 90;
      } else y += 20;
      const go = async () => {
        if (busyL) return; busyL = true;
        try {
          const body = up ? {invite: f.invite.value.trim(), name: f.name.value.trim(), username: f.user.value.trim(), password: f.pass.value}
            : {username: f.user.value.trim(), password: f.pass.value};
          if (!body.username || !body.password || (up && (!body.invite || !body.name))) { say('请把信息填写完整'); return; }
          const res = await req(up ? 'signup' : 'signin', body);
          try { if (remember || up) localStorage.setItem('yimai-user', body.username); else localStorage.removeItem('yimai-user'); } catch {}
          if (up) history.replaceState(null, '', location.pathname + location.hash);
          resolve(res.session);
        } catch (e) { say(e.message); } finally { busyL = false; }
      };
      root.querySelectorAll('input').forEach(i => i.addEventListener('keydown', e => { if (e.key === 'Enter') go(); }));
      const bw = 640, b = tap((W - bw) / 2, y, bw, bw * ASP.btn_main, go);
      b.append(img('btn_main', 0, 0, bw, bw * ASP.btn_main), text(up ? '凭 邀 请 码 入 道' : '踏 入 仙 途', 0, bw * ASP.btn_main / 2 - 30, bw, 52, {}, 't gold'));
      root.append(b); y += bw * ASP.btn_main + 40;
      root.append(tap(285, y, 600, 60, () => { mode = up ? 'in' : 'up'; draw(); }).appendChild(text(up ? '已有账号？去登录 ›' : '还没有账号？凭邀请码注册 ›', 0, 0, 600, 34, {color: '#e8cf91'})).parentNode);
      y += 100;
      root.append(div(190, y + 22, 250, 2, {background: 'linear-gradient(90deg, transparent, #8a7445)'}), text('其他方式', 440, y, 290, 32, {color: '#9a8c6c'}),
        div(730, y + 22, 250, 2, {background: 'linear-gradient(90deg, #8a7445, transparent)'}));
      const wx = tap(395, y + 66, 380, 96, () => say('微信登录即将开放，内测期间请用邀请码注册'), {}); wx.className = 'tap lwx';
      const wi = el('div', 'lic'); wi.innerHTML = ICON.chat; wx.append(wi, text('微信登录', 100, 24, 240, 40, {textAlign: 'left', color: '#d7f0d9'}));
      root.append(wx);
    };
    draw();
    stage.append(text('内测期间凭邀请码注册 · 账号仅用于本游戏', 0, 2462, W, 30, {color: '#8d8470'}));
  });
}
let seenInit = false;
function receive(state) { S = state; mailBtnUpdate(); questReceive(); if (!seenInit) { seenInit = true; recipeSeen(); gfSeen(); } fetchedAt = performance.now(); current?.update?.(); shellUpdate(); guide(); feedNews(state.news); }
async function refresh() { try { receive(await req('state')); } catch (e) { if (e.status === 401) { session = ''; await ensureSession(); } } }
// 发一次操作；返回 message。连续操作要逐个 await（服务端按 revision 校验）。
async function act(action, fields = {}) {
  let res;
  try { res = await req('action', {id: crypto.randomUUID(), revision: S.revision, action, ...fields}); }
  catch (e) { if (e.status !== 409) throw e; await refresh(); res = await req('action', {id: crypto.randomUUID(), revision: S.revision, action, ...fields}); }   // 好友偷菜 / 浇灌会改你的存档版本：刷新后自动重发一次
  receive(res.state); feedNews(res.news); return res.message || '';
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
  if (S.name) SH.nameT.textContent = S.name;
}
// 每个页面右上角的「玄机」小标志：点开看这里是做什么的、怎么玩、藏着什么惊喜（第一次没看过时会发光）
const INFO = {
  home: ['洞府', '你在修仙界的根基。各处设施都在这里：灵田种草、丹房炼丹、坊市买卖、营造扩建、灵脉蓄气、门庭收徒。',
    ['点岛屿进入对应设施', '离线时洞府照常运转，回来会告诉你这段时间发生了什么'], '洞府越大，能收的弟子越多；境界越高，能扩建得越高。'],
  field: ['灵田', '种下灵草种子，等它长成。灵草是炼丹的主料，也能拿去坊市卖灵石。',
    ['每粒种子到手就定了是哪种灵草，播种时挑着种', '长出百年、千年还是万年全看气运：百年最快，万年最慢也最珍贵', '生长中会随机缺水、起虫、缺肥，及时照料品质就高（凡 → 灵 → 仙 → 神 → 道）', '收获得越多，灵田等级越高：长得更快、产得更多、养护费更低'],
    '每次收获都有一丝机缘：可能产量翻倍，也可能品质再升一档。道品灵草要靠运气才出得来。'],
  alchemy: ['丹房', '用灵草按丹方炼丹。丹药能加修为、回灵气、提升悟性，或帮你冲破境界瓶颈。',
    ['丹方开局送几张，更多的靠历练掉落', '灵草年份和品质越好，炼出的丹越好', '丹炉用得越久等级越高'], '有些丹方极为稀有，只在高段历练里偶然掉落；打得够多，总会遇上一张。'],
  market: ['坊市', '买种子、卖灵草的地方。', ['货架上的种子每天限购', '每天前若干株灵草原价收购，之后只给一成价'], '把万年、高品质的灵草留着炼丹，往往比卖掉更划算。'],
  build: ['营造', '扩建洞府。每扩一级，多一座建筑，门庭也能多收弟子。', ['扩建花灵石，越往上越贵', '能扩到多高取决于你的境界'], '建筑一座座亮起来，洞府会越来越气派。'],
  vein: ['灵脉', '洞府地下的灵脉，决定你能存多少灵气、回得多快。', ['突破境界要消耗灵气', '灵脉等级越高，灵气上限越高、恢复越快', '每升一级吐纳 +4%：没升满的修炼会慢一些', '灵脉等级受境界限制（大境界 + 2，最多 10 级）'], '灵气不够时别硬等，先把灵脉升上去。'],
  gate: ['门庭', '收弟子、派弟子外出办事，带回灵石和种子。', ['每天可招募一名弟子，资质随机', '每趟 4 小时，一趟一趟派；弟子歇得越久，下一趟带回越多（最多 3 份），每天合计 6 份', '资质越好，带回的越多'],
    '资质从凡骨、灵根、地灵根到天灵根，天灵根可遇不可求。'],
  cultivate: ['修炼', '吐纳不停，修为自己会涨；修为够了就能突破，层数、境界越来越高。',
    ['离线也在吐纳，只是慢一些', '突破要消耗灵气，有几率失败，失败会掉一点修为', '大境界突破可以服丹提高成功率'], '每突破一个大境界，攻防气血大涨，也能进更高段的历练和灵田。'],
  adventure: ['历练', '出门打妖兽，赚灵石、装备、丹方、功法残页、强化石。',
    ['每个副本掉的东西侧重不同，卡片上写着"多出"什么', '攻击越高打得越快；打不过会战败，已打的照样结算', '离开、下线也会继续打，最多能排队两场'], '天地秘境每天只开一次，机缘最盛；稀有掉落出现时战斗记录会金光一闪。'],
  gongfa: ['功法', '修炼功法能全面提升属性。', ['历练掉功法残页，攒够 10 张合成一部随机功法', '功法会自己慢慢修炼，越修越强', '攻击类功法在历练中会被施展，修得更快'], '功法有凡、良、精、灵、玄、地、天、仙、神多个品级，越高越难得。'],
  ring: ['储物戒', '你所有的东西都在这里：装备、材料、灵草、丹药、种子、丹方、功法。', ['点装备直接和身上的比一比，可换上或回收', '回收装备得洗练石，用来洗练词条', '历练掉的丹方先放这里，点「使用」才学会；学会后多余的可分解成炼丹进度，丹炉升级、成丹率更高'], '同一件装备，品阶越高词条越好，洗练能把词条洗到更高。'],
  profile: ['人物', '你的修士：四件装备、属性和战力。', ['强化等级跟着部位走，换新装备不浪费', '洗练可以重掷装备词条', '点储物戒里的装备可以直接对比'], '战力决定你能打多高段的历练。'],
};
function infoBadge(name) {
  const info = INFO[name]; if (!info) return null;
  let seen = false; try { seen = localStorage.getItem('yimai-info-' + name) === '1'; } catch {}
  const b = tap(684, 352, 76, 76, () => { try { localStorage.setItem('yimai-info-' + name, '1'); } catch {} b.classList.remove('fresh'); openInfo(info); });
  b.className = 'tap ibadge' + (seen ? '' : ' fresh');
  b.append(ART.ui_medal ? img('ui_medal', 0, 0, 76, 76 * ASP.ui_medal) : el('div', 'ibadge-in', null, '玄'));
  return b;
}
function openInfo([title, what, how, surprise]) {
  const lines = how.length;
  const sh = sheet(Math.max(520, (H - 820 - lines * 70) / 2 - 80), 760 + lines * 70, title, what);
  const B = sh.body;
  B.append(text('怎么玩', 0, 0, 960, 36, {}, 't gold'));
  how.forEach((h, i) => B.append(el('div', 'abs', {left: '60px', top: 62 + i * 70 + 'px', width: '16px', height: '16px', transform: 'rotate(45deg)', background: '#d6b46c', boxShadow: '0 0 8px #d6b46c'}),
    text(h, 96, 48 + i * 70, 840, 30, {textAlign: 'left', whiteSpace: 'normal', lineHeight: '40px', color: '#f1ead6'})));
  const y = 70 + lines * 70;
  B.append(div(40, y, 880, 150, {borderRadius: '16px', background: 'linear-gradient(90deg, rgba(120,80,20,.35), rgba(60,40,10,.15))', border: '1px solid rgba(255,214,140,.45)'}),
    ...(ART.ui_star ? [img('ui_star', 62, y + 8, 46, 46 * ASP.ui_star)] : []), text(ART.ui_star ? '惊喜' : '✦ 惊喜', ART.ui_star ? 118 : 70, y + 16, 300, 32, {textAlign: 'left', color: '#ffd27a', fontWeight: 700}),
    text(surprise, 70, y + 60, 820, 28, {textAlign: 'left', whiteSpace: 'normal', lineHeight: '38px', color: '#ffe7b8'}),
    smallBtn('知道了', 330, y + 190, 300, () => sh.close()));
}
// ---------- 全服传闻：高品级的东西一出，屏幕上方滚动三次 ----------
// 品级色阶（与服务端 trophies 一致）：0 白 / 1 绿 / 2 蓝 / 3 紫 / 4 橙 / 5 赤 / 6 金
const QCOLOR = ['#e6e6e6', '#7be07b', '#6fb8ff', '#c78cff', '#ffad4a', '#ff6a5a', '#ffe066'];
const qOfGrade = g => g ?? 0, qOfHerb = q => Math.max(0, ['凡', '灵', '仙', '神', '道'].indexOf(q));
const qOfPill = g => ({下品: 1, 中品: 2, 上品: 3, 极品: 4}[g] ?? 5), qOfGf = q => ({凡: 0, 良: 1, 精: 2, 灵: 3, 玄: 4, 地: 5, 天: 5, 仙: 6, 神: 6}[q] ?? 0);
const qGlow = q => q >= 3 ? `0 0 10px ${QCOLOR[q]}` : 'none';
const ticker = {queue: [], playing: false, seen: new Set(JSON.parse(localStorage.getItem('yimai-news') ?? '[]'))};
function feedNews(list) {
  for (const n of list ?? []) { const k = n.at + ':' + n.id; if (ticker.seen.has(k)) continue; ticker.seen.add(k); ticker.queue.push(n); }
  try { localStorage.setItem('yimai-news', JSON.stringify([...ticker.seen].slice(-60))); } catch {}
  playNews();
}
function playNews() {
  if (ticker.playing || !ticker.queue.length || !newsLayer) return;
  const n = ticker.queue.shift(); ticker.playing = true;
  const y = 488, c = QCOLOR[n.q] ?? QCOLOR[4];   // 放在「一脉仙途」标题下方，最醒目（Louis 2026-12-01）
  const band = el('div', 'newsband', {top: y + 'px', '--qc': c});
  const line = el('div', 'newsline');
  if (ART.ui_star) { const st = new Image(); st.src = ART.ui_star.src; st.className = 'newsstar'; line.append(st); }
  const agoMin = Math.floor((now() - n.at) / 60000), ago = agoMin < 3 ? '' : agoMin < 60 ? `（${agoMin} 分钟前）` : agoMin < 1440 ? `（${Math.floor(agoMin / 60)} 小时前）` : `（${Math.floor(agoMin / 1440)} 天前）`;
  line.append(el('span', null, {color: '#f3d58a', fontWeight: 700}, '天降机缘  '), el('span', null, {color: '#f1ead6'}, `恭喜【${n.who}】${n.verb ?? '获得' + n.kind} `),
    el('span', 'newsitem', {color: c, textShadow: `0 0 12px ${c}, 0 0 2px #000`}, `「${n.what}」`), el('span', null, {color: '#a9b4bd', fontSize: '30px'}, ago));
  band.append(line); newsLayer.append(band);
  requestAnimationFrame(() => {
    const w = line.offsetWidth, dur = (W + w) / 260 * 1000;
    // 刚发生的滚三遍；不在线时错过的，上线补播一遍
    const live = now() - n.at < 3 * 60000;
    const a = line.animate([{transform: `translateX(${W}px)`}, {transform: `translateX(${-w}px)`}], {duration: dur, iterations: live ? 3 : 1, easing: 'linear'});
    a.onfinish = () => { band.remove(); ticker.playing = false; setTimeout(playNews, 400); };
  });
}

const SCREENS = {};
window.__yimai = {SCREENS, show: n => show(n), recipeDrop: ids => recipeDrop(ids), gongfaDrop: id => gongfaDrop(id), S: () => S, get LIL() { return LIL; }};   // 调试 / 截图用
function show(name) {
  if (name !== 'adventure') lilianStop();   // 离开历练页就停掉 2.5D 画面的动画循环
  // 换页前把旧页的图片断开，苹果手机才会尽快释放解码后的内存（只是移出页面，图片内存不一定马上回收）
  for (const i of stage.querySelectorAll('img')) i.removeAttribute('src');
  stage.replaceChildren(); clearInterval(show.timer);
  CW.screen(name);
  current = SCREENS[name]; current.key = '';   // 新建了一套空界面，update 不能因为“内容没变”就跳过
  current.build();
  const tab = {home: 0, field: 0, alchemy: 0, market: 0, build: 0, vein: 0, gate: 0, cultivate: 1, adventure: 2, social: 3, gongfa: 4, profile: 4, ring: 4}[name];
  const bgImg = stage.querySelector('img'); document.body.style.setProperty('--bd', bgImg?.src ? `url("${bgImg.src}")` : 'none');
  SH = buildShell(stage, img, el, ASP, {seal: current.seal, tab, name: S?.name ?? '凌云子', onInstall: isStandalone() ? null : openInstall,
    back: current.back ? () => show(current.back) : null,
    onTab: i => show(['home', 'cultivate', 'adventure', 'social', 'profile'][i])});
  const ib = infoBadge(name); if (ib) stage.append(ib);
  const cb = chatBar(); if (cb) stage.append(cb);
  const mb = mailBtn(); if (mb) stage.append(mb);
  stage.append(noticeBtn());
  stage.append(tap(820, 212, 320, 96, () => openRank()));   // 右上角「天下仙榜」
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
if (navigator.standalone === true) { document.documentElement.classList.add('ios-standalone'); requestAnimationFrame(() => fit()); }   // 老 iOS 不认 display-mode 媒体查询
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
// 新弹窗框（ChatGPT 第 8 批 UI）：墨色半透明底 + 细金线双边框（九宫格）+ 顶边莲花；没有素材时退回旧翡翠框
function xFrame(x, y, w, h) {
  // 玉简窗口（ChatGPT 12-02）：上 120 / 下 90 / 左右 110 九宫格；窗口宽固定 1080，只竖着拉伸，顶上自带标题槽
  if (ART.jade_frame) return div(x, y, w, h, {boxSizing: 'border-box', borderStyle: 'solid', borderWidth: '120px 110px 90px',
    borderImage: `url(${ART.jade_frame.src}) 120 110 90 fill / 120px 110px 90px stretch`});   // 不加 drop-shadow：整窗大小的滤镜层苹果手机很吃内存
  if (!ART.ui_frame) return div(x, y, w, h, {boxSizing: 'border-box', borderStyle: 'solid', borderWidth: '140px 170px',
    borderImage: `url(${ART.sheet_panel.src}) 140 170 fill / 140px 170px stretch`});
  const s = .8, box = div(x, y, w, h);
  box.append(div(9 * s, 9 * s, w - 18 * s, h - 18 * s, {borderRadius: 18 * s + 'px',
      background: 'radial-gradient(ellipse 80% 40% at 50% 0%, rgba(120,150,190,.16), transparent 70%), linear-gradient(rgba(12,20,34,.95), rgba(6,11,20,.96))',
      boxShadow: '0 18px 60px rgba(0,0,0,.65)'}),
    div(0, 0, w, h, {boxSizing: 'border-box', borderStyle: 'solid', borderWidth: `${130 * s}px ${220 * s}px`,
      borderImage: `url(${ART.ui_frame.src}) 130 220 / ${130 * s}px ${220 * s}px stretch`}),
    img('ui_lotus', w / 2 - 190 * s, 0, 380 * s, 80 * s));
  return box;
}
// 面板：sheet_panel 九宫格拉伸，可滚动内容区
function sheet(top, h, title, sub, opt = {}) {
  CW.sheet(title);
  h += 40;   // 标题整体下移，避开顶部花饰
  // opt.maskH：遮罩只盖到这个高度，下面的修为 / 灵气条不遮（服丹后马上看得到变化）
  const mask = div(0, 0, W, opt.maskH ?? H, {background: opt.maskH ? 'linear-gradient(rgba(0,0,0,.5),rgba(0,0,0,.35) 85%,rgba(0,0,0,0))' : 'rgba(0,0,0,.45)', zIndex: 20}); mask.onclick = () => mask.remove(); mask.classList.add('sheetmask'); if (opt.keepBelow) mask.dataset.keep = '1';
  const box = xFrame(45, top, 1080, h);
  box.onclick = e => e.stopPropagation();
  const panel = div(45, top, 1080, h); panel.onclick = e => e.stopPropagation();
  const jade = !!ART.jade_frame;
  if (jade) panel.append(text(title, 300, 18, 480, 46, {height: '56px', lineHeight: '56px', whiteSpace: 'nowrap', overflow: 'hidden'}, 't gold'));   // 标题写在框顶自带的玉槽里
  else { if (ART.ui_plaque) panel.append(img('ui_plaque', 200, 76, 680, 680 * ASP.ui_plaque));
    panel.append(text(title, 0, ART.ui_plaque ? 86 : 104, 1080, ART.ui_plaque ? 44 : 50, {}, 't gold')); }
  if (sub) panel.append(text(sub, 60, jade ? 150 : 172, 960, 30, {color: '#d6ece4', whiteSpace: 'normal', textShadow: '0 1px 3px rgba(0,0,0,.8)'}));
  const body = el('div', 'scroll', {left: '60px', top: '230px', width: '960px', height: h - 300 + 'px'});
  panel.append(body);
  // 右上角关闭按钮（Louis 2026-12-01：聊天窗盖满屏幕时点外面关不掉，"回不去"）
  const x = ART.jade_close ? (() => { const d = el('div', 'sheetx', {position: 'absolute', left: '950px', top: '0px', width: '130px', height: '130px'}); d.append(img('jade_close', 18, 18, 96, 96)); return d; })() : el('div', 'sheetx t', {position: 'absolute', left: '948px', top: '36px', width: '92px', height: '92px', lineHeight: '86px', textAlign: 'center', fontSize: '56px',
    color: '#ffe7a8', borderRadius: '50%', border: '3px solid #c9a55a', background: 'radial-gradient(circle at 40% 35%,#2b4a52,#0d1c22 75%)', boxShadow: '0 4px 12px rgba(0,0,0,.6)', cursor: 'pointer', zIndex: 2}, '×');
  Object.assign(x.style, {cursor: 'pointer', zIndex: 2, position: 'absolute'});
  x.onclick = e => { e.stopPropagation(); res.close(); }; panel.append(x);
  mask.append(box, panel); stage.append(mask);
  const res = {mask, body, close: () => mask.remove()};
  return res;
}
// 玉简按钮（ChatGPT 12-02）：off = 灰色不可点版；没有素材时退回旧按钮
function jadeBtn(label, x, y, w, fn, off) {
  if (!ART.jade_btn) return smallBtn(label, x, y, w, fn, off);
  const h = w * ASP.jade_btn, b = tap(x, y, w, h, fn);
  b.append(img(off ? 'jade_btn_off' : 'jade_btn', 0, 0, w, h), text(label, 0, h / 2 - 20, w, 30, {height: '40px', lineHeight: '40px', fontWeight: 700, color: off ? '#b8c0c0' : '#fff3d0', textShadow: '0 1px 3px rgba(0,0,0,.8)'}));
  return b;
}
// 确认框：花灵石这类操作先问一句
function confirmBox(msg, ok) {
  const sh = sheet(900, 560, '请确认', '', {keepBelow: true});
  sh.body.append(text(msg, 20, 20, 920, 200, {whiteSpace: 'normal', lineHeight: '50px', color: '#f1ead6'}),
    smallBtn('取 消', 120, 250, 300, () => sh.close()), smallBtn('确 定', 540, 250, 300, () => { sh.close(); ok(); }));
  return sh;
}
// 按钮四色（第 8 批 UI）：金 = 主要操作，青玉 = 一般，朱红 = 回收 / 退出这类要小心的，灰墨 = 不可用
const BTN_KIND = label => { const k = label.replace(/\s/g, '');
  return /^(回收|提前退出|确认退出|作废|退出登录)$/.test(k) ? 'red' : /^(知道了|换上|出发|领取结算|强化|合成|设置并进入|买1粒|升级|扩建|招募|一键穿戴|领取|派遣)$/.test(k) ? 'gold' : 'jade'; };
const BTN_TEXT = {gold: {color: '#4a2a08', textShadow: '0 1px 0 rgba(255,246,214,.6)'}, jade: {color: '#143c36', textShadow: '0 1px 0 rgba(230,255,246,.5)'},
  red: {color: '#fff2e2', textShadow: '0 1px 3px rgba(80,10,0,.8)'}, grey: {color: '#d9dde2', textShadow: '0 1px 3px rgba(0,0,0,.8)'}};
const smallBtn = (label, x, y, w, fn, dim) => { const h = w * ASP.btn_small, b = tap(x, y, w, h, fn);
  const kind = dim ? 'grey' : BTN_KIND(label), key = 'ui_btn_' + kind;
  if (!ART[key]) { if (dim) b.classList.add('dim'); b.append(img('btn_small', 0, 0, w, h), text(label, 0, h / 2 - 22, w, 30, {height: '44px', lineHeight: '44px'})); return b; }
  // 素材按钮的"平整按身"约占整图宽 85%、高 65%：按身宽对齐按钮宽，上下居中；花饰自然溢出
  const iw = w / .85, ih = .27 * w / .65, by = h / 2 - .135 * w;
  b.append(img(key, -iw * .075, by - ih * .22, iw, ih), text(label, 0, h / 2 - 22, w, 30, {height: '44px', lineHeight: '44px', fontWeight: 700, ...BTN_TEXT[kind]}));
  return b; };
const mist = (top, dur, op, flip) => { const m = el('div', 'mistr', {top: top + 'px', animationDuration: dur + 's', opacity: op});
  for (const x of [0, 1100, 2200]) m.append(img('mist', x, 0, 1300, 229, flip ? {transform: 'scaleX(-1)'} : {})); return m; };

// ---------- 灵田的共用判断 ----------
const plotStage = p => { const t = (now() - p.plantedAt) / (p.readyAt - p.plantedAt); return t >= 1 ? 4 : t >= .6 ? 3 : t >= .3 ? 2 : t >= .1 ? 1 : 0; };
// 照料是否到了：新种的田由服务器随机定好干旱 / 虫害 / 缺肥出现的时刻（p.events）；老田沿用旧规则
const careDue = (p, c) => p.events ? (p.events.find(e => e.kind === c)?.at ?? Infinity) <= now() : (c !== 'weed' || plotStage(p) >= 2);
const needOf = p => ['water', 'weed', 'fertilize'].find(c => !p.care.includes(c) && careDue(p, c));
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
      if (name === '灵脉') g.append(img('vein_aura', cx - 90, cy - 250, 180, 262, {animation: 'aura 3.2s ease-in-out infinite', transformOrigin: '50% 100%'}));
      if (bld) { const bw = w * bf, bh = bw * ASP[bld]; g.append(img(bld, cx - bw / 2, cy + w * .13 - bh, bw, bh)); }
      // 岛名牌：小匾额（深青漆底 + 双层细金边 + 两侧菱形金饰），里面放书法字，字小而精
      const pw = 210, plH = 78, pyy = cy + w * (bld ? .14 : .16), plX = cx - pw / 2;
      const plate = div(plX, pyy, pw, plH, {pointerEvents: 'none', borderRadius: '10px',
        background: 'linear-gradient(rgba(16,44,48,.92),rgba(6,20,26,.92))',
        border: '2px solid #d9b46a', boxShadow: 'inset 0 0 0 4px rgba(6,20,26,.95),inset 0 0 0 5px rgba(217,180,106,.55),0 4px 12px rgba(0,0,0,.55),0 0 14px rgba(255,214,140,.25)'});
      for (const side of [-1, 1]) plate.append(el('div', 'abs', {left: (side < 0 ? -11 : pw - 13) + 'px', top: plH / 2 - 13 + 'px', width: '20px', height: '20px', transform: 'rotate(45deg)',
        background: 'linear-gradient(135deg,#fff0b8,#c9933c)', border: '2px solid #2a1606', boxShadow: '0 0 6px rgba(255,214,140,.6)'}));
      const cal = 'cal_' + name;
      if (ART[cal]) { const ch = 54, cw = Math.min(pw - 44, ch / ASP[cal]); plate.append(img(cal, (pw - cw) / 2 - 2, (plH - cw * ASP[cal]) / 2 - 2, cw, cw * ASP[cal])); }
      else plate.append(text(name, 0, 14, pw, 40, {height: '50px', lineHeight: '50px', letterSpacing: '8px', textIndent: '8px'}, 'cal'));
      plate.dataset.guide = name; g.append(plate);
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
    for (const [x, y] of LAMPS) stage.append(img('lantern_glow', x - 120, y - 110, 240, 216, {animation: 'flick 2.7s infinite'}));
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
    badge(470, 'icon_book', '药典', () => this.openBook());
    badge(730, 'icon_mortar_cut', '炼丹', () => show('alchemy'));
    // 底部操作条：按钮放在操作条正中；主字 + 一行状态小字
    const BY = 2052, BH = 1130 * ASP.action_bar, MW = 560, MH = MW * ASP.btn_main;
    stage.append(img('action_bar', 20, BY, 1130));
    this.main = tap(585 - MW / 2, BY + BH / 2 - MH / 2, MW, MH, () => this.mainAction());
    this.mainT = text('', 0, MH * .16, MW, 50, {letterSpacing: '10px', textIndent: '10px', height: '62px', lineHeight: '62px'}, 'cal');
    this.subT = text('', 0, MH * .62, MW, 26, {color: '#f1e2b8', letterSpacing: '2px', height: '32px', lineHeight: '32px'});
    this.calImg = img('btn_main', MW * .14, MH * .1, MW * .72, MH * .5, {objectFit: 'contain', display: 'none', filter: 'drop-shadow(0 2px 0 #2a1204) drop-shadow(0 0 8px rgba(255,214,140,.5))'});
    this.main.append(img('btn_main', 0, 0, MW, MH), this.mainT, this.calImg, this.subT); stage.append(this.main);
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
    const ck = 'cal_' + this.mainT.textContent; if (ART[ck]) { if (this.calImg.dataset.k !== ck) { this.calImg.src = ART[ck].src; this.calImg.dataset.k = ck; } this.calImg.style.display = ''; this.mainT.style.visibility = 'hidden'; }
    this.subT.textContent = ripe ? `${ripe} 块灵草已成熟` : care ? `${care} 块灵田待照料` : this.mode === 'sow' ? `${empty} 块空地可播种`
      : soon < Infinity ? `最快 ${fmtTime(soon)} 后成熟` + (S.accel?.open && S.accel.fieldLeftMs >= 60000 ? ' · 点下面可灵石催熟' : '') : '去历练或坊市寻些种子';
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
    if (p.care.includes('water') || (p.events && !careDue(p, 'water'))) g.append(img('soil_wet', 0, 0, s.w, s.h));
    if (!p.care.includes('weed') && careDue(p, 'weed') && st < 4) g.append(img('bugs', s.w * .15, s.h * .2, s.w * .7));
    const key = st === 0 ? 'stage_seed' : st === 1 ? 'stage_sprout' : st === 2 ? 'stage_seedling' : herbKeyOf(p.herbId), r = ASP[key];
    const k = st === 0 ? .42 * s.w : st === 1 ? .48 * s.w : (st === 2 ? .48 : st === 3 ? .62 : .8) * s.w / r;
    const base = s.h * (st >= 2 ? .58 : .52), top = base - k * r + (st === 0 ? k * r * .35 : 0), ph = k * r;
    // 仙气：光晕（年份色）→ 万年再加一道光柱 → 灵气粒子缓缓上升
    if (late) {
      const aw = s.w * (ripe ? 1.15 : .95), ah = Math.max(ph * 1.25, s.w * .8);
      g.append(div(s.w / 2 - aw / 2, base - ah * .82, aw, ah, {pointerEvents: 'none', borderRadius: '50%',
        background: `radial-gradient(ellipse at 50% 60%,rgba(${T.glow},${ripe ? .85 : .45}),rgba(${T.glow},${ripe ? .32 : .15}) 45%,rgba(${T.glow},0) 70%)`,
        animation: `pulse ${ripe ? 2.2 : 3.4}s ease-in-out infinite`}));
      if (T.beam) { const bw = s.w * .34, bh = s.w * (ripe ? 1.7 : 1.15);
        g.append(div(s.w / 2 - bw / 2, base - bh, bw, bh, {pointerEvents: 'none', transformOrigin: '50% 100%',
          background: `linear-gradient(to top,rgba(${T.glow},.75),rgba(${T.glow},.25) 45%,rgba(${T.glow},0))`, borderRadius: '40%',
          animation: 'beam 3s ease-in-out infinite'})); }
      const n = Math.round(T.motes * (ripe ? 1.5 : .8));
      for (let m = 0; m < n; m++) { const sz = 10 + (m * 7) % 12, x0 = s.w * (.22 + ((m * 37) % 56) / 100), dur = 2.6 + (m * 0.53) % 2.2;
        g.append(div(x0 - sz / 2, base - ph * .3, sz, sz, {pointerEvents: 'none', borderRadius: '50%',
          background: `radial-gradient(circle,rgba(255,255,255,.95),rgba(${T.glow},.9) 40%,rgba(${T.glow},0) 72%)`,
          '--mx': ((m % 2 ? 1 : -1) * (12 + (m * 11) % 30)) + 'px', '--my': -(ph * .9 + 120) + 'px',
          animation: `mote ${dur}s ease-out infinite`, animationDelay: -((m * 0.71) % dur) + 's', opacity: 0})); }
    }
    g.append(img(key, s.w / 2 - k / 2, top, k, null, {transformOrigin: '50% 100%', animation: st > 0 ? 'sway 4s ease-in-out infinite' : '', animationDelay: -(i * .7 % 4) + 's'}));   // 不加发光滤镜：后面那圈光晕已够亮，滤镜叠在摇摆动画上很吃内存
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
    if (!this.mode) {
      // 灵石催熟（v38 stone_accel）：筑基起，每天最多 4 小时，按快熟的先来，单块最多缩一半
      const A = S.accel ?? {};
      if (!A.open) return toast('灵草生长中 · 筑基后可用灵石催熟');
      if (!(A.fieldLeftMs >= 60000)) return toast('今日催熟额度已用完（每天 4 小时）');
      const hrs = A.fieldLeftMs / 3600000;
      return confirmBox(`用灵石催熟？今日还能缩短 ${+hrs.toFixed(1)} 小时，每小时 ${fmtNum(A.fieldPerHour)} 灵石（按快熟的先来，每块地最多缩短一半）`, () => run(async () => toast(await act('accelField', {index: -1}))));
    }
    if (this.mode === 'sow') return this.openSeeds(S.plots.findIndex((p, i) => !p && i < S.unlocked));
    await run(async () => { let n = 0;
      for (let i = 0; i < S.unlocked; i++) { const p = S.plots[i]; if (!p) continue;
        if (this.mode === 'harvest' && plotStage(p) === 4) { const m = await act('collect', {index: i}); this.burst(i, m); n++; }
        else if (this.mode === 'care' && plotStage(p) < 4) { const k = needOf(p); if (k) { await act('tend', {index: i, kind: k}); this.fx(i, k); n++; } } }
      toast((this.mode === 'harvest' ? '收获 ' : '照料 ') + n + ' 块地'); });
  },
  openSeeds(i) {
    const tiers = Object.entries(S.seeds).filter(([, n]) => n > 0).map(([t]) => Number(t));
    if (!tiers.length) return toast('没有种子了，可去坊市货架、历练或门庭派遣获得');
    this.tier = tiers.includes(this.tier) ? this.tier : tiers.at(-1);
    // 种子带名字：按品种列出袋里的粒数，点哪种种哪种；还没定名的（新到手、未结算）显示为"未开袋"
    const bag = Object.entries(S.seedNames?.[this.tier] ?? {}).filter(([, n]) => n > 0);
    const named = bag.reduce((a, [, n]) => a + n, 0), unknown = Math.max(0, (S.seeds[this.tier] ?? 0) - named);
    const herbOf = id => CAT.herbs.find(h => h.id === id) ?? {id, name: id};
    const items = [...bag.map(([id, n]) => ({h: herbOf(id), n})), ...(unknown ? [{h: null, n: unknown}] : [])];
    const sh = sheet(1000, 1040, `${i + 1}号灵田 · 选择种子`, `${this.tier}段种子 ×${S.seeds[this.tier]} · 长成百年 / 千年 / 万年看气运`);
    if (tiers.length > 1) tiers.forEach((t, k) => sh.body.append(smallBtn(t + '段', k * 180, 0, 170, () => { this.tier = t; sh.close(); this.openSeeds(i); }, t !== this.tier)));
    const top = tiers.length > 1 ? 80 : 0, sw = 150, gap = 45;
    const plant = herb => run(async () => { sh.close(); await act('plant', {index: i, tier: this.tier, ...(herb ? {herbId: herb.id} : {})}); toast(`${i + 1}号灵田种下${S.plots[i]?.herbName ?? ''}`); });
    items.forEach(({h, n}, k) => { const x = (k % 5) * (sw + gap) + 15, y = top + Math.floor(k / 5) * (sw + 90);
      const c = tap(x, y, sw, sw + 80, () => plant(h));
      c.append(img('seed_slot', 0, 0, sw, sw * ASP.seed_slot), img(h ? herbKeyOf(h.id) : 'stage_sprout', sw * .14, sw * .1, sw * .72, sw * .8, {objectFit: 'contain'}),
        text(h ? h.name : '未开袋', -20, sw + 4, sw + 40, 30), text('×' + n, -20, sw + 40, sw + 40, 26, {color: '#ffe08a'})); sh.body.append(c); });
    const rows = Math.ceil(items.length / 5);
    const fillAll = () => run(async () => { sh.close(); let n = 0;
      for (let j = 0; j < S.unlocked; j++) if (!S.plots[j] && (S.seeds[this.tier] ?? 0) > 0) { await act('plant', {index: j, tier: this.tier}); n++; }
      toast(`种满 ${n} 块地`); });
    sh.body.append(smallBtn('随机种满空地', 300, top + rows * (sw + 90) + 10, 360, fillAll));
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
// ---------- 修炼：七段道场 · 随时辰换天色 · 每半小时换天象 ----------
// 段 = 每 3 个大境界一段；进新段（元婴、合体、真仙、太乙金仙、天神、神帝）时闪光换道场
const DOJO = [
  {n: '竹溪道场', d: 'dojo_b1_day', nt: 'dojo_b1_night', acc: '143,240,207'},
  {n: '朝霞峰', d: 'dojo_b2_day', nt: null, acc: '255,208,138'},
  {n: '洞天石府', d: 'dojo_b3_day', nt: 'dojo_b3_night', acc: '143,216,255'},
  {n: '云台仙岛', d: 'dojo_b4_day', nt: 'dojo_b4_night', acc: '191,227,255'},
  {n: '鹤隐浮台', d: 'dojo_b5_day', nt: null, acc: '255,230,168'},
  {n: '紫府神宫', d: 'dojo_b6_day', nt: 'dojo_b6_night', acc: '214,184,255'},
  {n: '莲界混沌', d: 'dojo_b7_day', nt: null, acc: '255,210,240'}];
const REALMS = ['炼气', '筑基', '金丹', '元婴', '化神', '炼虚', '合体', '大乘', '渡劫', '真仙', '玄仙', '金仙', '太乙金仙', '大罗金仙', '神人', '天神', '神王', '神皇', '神帝', '真灵', '道祖'];
const bandOf = r => Math.min(DOJO.length - 1, Math.floor(r / 3));
const TIMES = {dawn: '黎明', day: '白昼', dusk: '黄昏', night: '夜晚'}, WEATHERS = ['clear', 'petal', 'fly', 'mist', 'snow'],
  WX_NAME = {clear: '晴', petal: '飘花', fly: '萤火', mist: '云雾', snow: '细雪'};
const SKY = {dawn: 'linear-gradient(#f3b8a6,#fde3c4 55%,#cfe2f0)', day: 'linear-gradient(#8fc4ec,#d9ecf8 60%,#eef5fb)',
  dusk: 'linear-gradient(#53407a,#e08b6b 55%,#f6c98e)', night: 'linear-gradient(#050a1c,#122448 60%,#1b2f55)'};
const TINT = {dawn: 'rgba(255,190,170,.28)', day: 'rgba(0,0,0,0)', dusk: 'rgba(255,140,90,.32)', night: 'rgba(30,50,120,.62)'};
// 5–7 黎明、7–17 白昼、17–19 黄昏、19–5 夜晚（按玩家本地时间）
const timeOfDay = (d = new Date()) => { const h = d.getHours(); return h >= 5 && h < 7 ? 'dawn' : h >= 7 && h < 17 ? 'day' : h >= 17 && h < 19 ? 'dusk' : 'night'; };
// 天象：按「日期 + 半小时序号」取，全服同一时刻一样（用北京时间算，避免各地时区不同）
const weatherNow = (t = Date.now()) => { const d = new Date(t + 8 * HOUR), k = Math.floor((d.getUTCFullYear() * 400 + d.getUTCMonth() * 31 + d.getUTCDate()) * 48 + d.getUTCHours() * 2 + (d.getUTCMinutes() >= 30 ? 1 : 0));
  return WEATHERS[(k * 16807) % 2147483647 % WEATHERS.length]; };
const REDUCED = matchMedia('(prefers-reduced-motion: reduce)').matches;
const DEV = /[?&]dev=1/.test(location.search) || localStorage.getItem('yimai-dev') === '1';
if (/[?&]dev=1/.test(location.search)) try { localStorage.setItem('yimai-dev', '1'); } catch {}
const PLAT_Y = 1450, HERO_W = 400;   // 人物坐的位置（道场石台中心）

SCREENS.cultivate = {
  seal: '修炼',
  realmShown() { return this.preview ?? S.realm; },
  buffsUpdate(ins) {
    const A = S.accel ?? {}, list = [];
    if (ins > 0) list.push({k: 'insight', ch: '悟', c: '#7fe8ff', frac: Math.min(1, ins / 3600000), tip: () => `悟道加速 · 修炼变快 · 还剩 ${fmtTime((S.insightUntil ?? 0) - now())}`});
    if (A.open && (A.furnaceLeftMs + A.fieldLeftMs) >= 60000) list.push({k: 'accel', ch: '速', c: '#ffd27a', frac: (A.furnaceLeftMs + A.fieldLeftMs) / (6 * 3600000),
      tip: () => `灵石加速 · 今日还能缩短：丹炉 ${+(A.furnaceLeftMs / 3600000).toFixed(1)} 小时、灵田 ${+(A.fieldLeftMs / 3600000).toFixed(1)} 小时`});
    const key = list.map(b => b.k).join();
    if (key !== this.buffKey) { this.buffKey = key; this.buffRow.replaceChildren(); this.buffEls = {};
      const n = list.length, x0 = W / 2 - (n * 96 - 12) / 2;
      list.forEach((b, i) => { const art = ART['buff_' + b.k], x = x0 + i * 96;
        const t = tap(x, 6, 84, 84, () => this.buffTip(x + 42, b.tip()));
        const ring = div(0, 0, 84, 84, {borderRadius: '50%'});
        t.append(ring, art ? img('buff_' + b.k, 8, 8, 68, 68) : div(8, 8, 68, 68, {borderRadius: '50%', background: 'radial-gradient(circle at 40% 35%,#2b5a5a,#0c2026 75%)', border: '2px solid #d6b46c'}),
          ...(art ? [] : [text(b.ch, 8, 22, 68, 34, {color: b.c, fontWeight: 700})]));
        this.buffRow.append(t); this.buffEls[b.k] = ring; }); }
    // 外圈倒计时：剩余比例画成一圈亮弧
    for (const b of list) { const r = this.buffEls?.[b.k]; if (r) r.style.background = `conic-gradient(${b.c} ${b.frac * 360}deg, rgba(0,0,0,.45) 0)`; }
  },
  buffTip(cx, msg) {
    this.tipEl?.remove();
    const w = Math.min(900, 60 + msg.length * 30), x = Math.max(20, Math.min(W - w - 20, cx - w / 2));
    const t = this.tipEl = div(x, 1488, w, 76, {borderRadius: '16px', background: 'linear-gradient(rgba(30,70,70,.95),rgba(10,30,34,.95))', border: '2px solid #d6b46c', boxShadow: '0 6px 18px rgba(0,0,0,.6)', zIndex: 15});
    t.append(text(msg, 0, 20, w, 30, {color: '#f1ead6', fontSize: '28px', whiteSpace: 'nowrap'})); stage.append(t);
    clearTimeout(this.tipTimer); this.tipTimer = setTimeout(() => t.remove(), 3000);
  },
  build() {
    this.shown = null; this.front = 0; this.preview = this.preview ?? null;
    this.sky = div(0, 0, W, H, {transition: 'background 1.2s'}); stage.append(this.sky);
    const SZ = 2000, SX = (W - SZ) / 2, SY = 250;
    this.sc = [0, 1].map(k => img('dojo_b1_day', SX, SY, SZ, SZ, {transition: 'opacity 1.4s ease', opacity: 0, objectFit: 'cover'}));
    this.tint = div(0, 0, W, H, {mixBlendMode: 'multiply', transition: 'background 1.2s, opacity 1.2s', pointerEvents: 'none'});
    this.glow = div(0, 0, W, H, {pointerEvents: 'none', transition: 'opacity 1.2s', background: `radial-gradient(60% 30% at 50% ${PLAT_Y / H * 100}%,rgba(255,236,190,.22),transparent 70%)`});
    stage.append(...this.sc, this.tint, this.glow);
    // 一块粒子画布（半分辨率）：星星、灵气汇聚、天象
    this.cv = el('canvas', 'abs', {left: 0, top: 0, width: W + 'px', height: H + 'px', pointerEvents: 'none'}); this.cv.width = W / 2; this.cv.height = H / 2;
    this.cx = this.cv.getContext('2d'); this.cx.scale(.5, .5); stage.append(this.cv);
    // 打坐人物 + 光晕（立绘待换正式图）
    const hh = HERO_W * ASP.hero_sit;
    this.aura = div(585 - 260, PLAT_Y - hh * .6 - 260, 520, 520, {borderRadius: '50%', pointerEvents: 'none', opacity: .4,
      animation: REDUCED ? '' : 'breath2 4s ease-in-out infinite'});
    this.ring = img('qi_ring', 585 - 330, PLAT_Y - hh * .55 - 307, 660, 660 * ASP.qi_ring, {pointerEvents: 'none', opacity: .5, animation: REDUCED ? '' : 'qspin 24s linear infinite'});
    stage.append(this.ring);
    const heroTap = tap(585 - 260, PLAT_Y - hh, 520, hh + 40, () => this.focus()); stage.append(heroTap);
    stage.append(this.aura, img('hero_sit', 585 - HERO_W / 2, PLAT_Y - hh + 40, HERO_W, hh, {animation: REDUCED ? '' : 'breath 4s ease-in-out infinite', transformOrigin: '50% 100%'}));   // 不加 drop-shadow：滤镜叠在常驻动画上，苹果手机很吃内存
    this.floats = div(0, 0, W, H, {pointerEvents: 'none'}); stage.append(this.floats);
    // 道场 · 时辰 · 天象 + 洞天图录
    const chip = {height: '64px', padding: '0 26px', fontSize: '30px', background: 'rgba(8,16,28,.68)', border: '2px solid rgba(214,180,108,.6)', color: '#eef3f7'};
    this.place = el('div', 'pill t', {left: '40px', top: '628px', ...chip}); stage.append(this.place);
    // 洞天图录 已并入图鉴「道场」（Louis 2026-12-02）
    // 每日签到：左侧小印，没领时发光带红点
    this.ck = tap(44, 720, 150, 190, () => openCheckin()); this.ck.className = 'tap ckbadge';
    // 玉牌图标（ChatGPT 出图）：普通 / 亮起两张叠着，有可领时显示亮起那张
    const badgeArt = (b, k, ch, cls) => { if (!ART['ui_' + k]) return b.append(el('div', 'ckseal ' + cls, null, ch));
      const a = img('ui_' + k, 10, -18, 130, 130 * ASP['ui_' + k]), o = img('ui_' + k + '_on', 8, -19, 134, 134 * ASP['ui_' + k + '_on']); a.classList.add('bimg'); o.classList.add('bimg-on'); b.append(a, o); };
    badgeArt(this.ck, 'btn_checkin', '签', '');
    this.ck.append(text('每日签到', -20, 150, 190, 30, {color: '#ffe7a8'}));
    stage.append(this.ck);
    // 服丹：不用再回丹房 / 储物戒（Louis 2026-12-01）；红点 = 手里有能直接服的丹
    this.pillBtn = tap(44, 960, 150, 190, () => SCREENS.alchemy.openBag.call(SCREENS.alchemy)); this.pillBtn.className = 'tap ckbadge';
    badgeArt(this.pillBtn, 'btn_pill', '丹', 'pillseal'); this.pillBtn.append(text('服用丹药', -20, 150, 190, 30, {color: '#ffe7a8'}));
    this.pillDot = img('notify_dot', 112, -6, 44, 44, {display: 'none'}); this.pillBtn.append(this.pillDot); stage.append(this.pillBtn);
    // 丹药效果倒计时（悟道加速）和灵气回满倒计时
    // 悬赏阁入口（左侧第三个玉牌）
    this.questBtn = tap(44, 1200, 150, 190, () => openQuests()); this.questBtn.className = 'tap ckbadge'; this.questBtn.dataset.guide = '悬赏';
    badgeArt(this.questBtn, 'btn_quest', '赏', ''); this.questBtn.append(text('悬赏阁', -20, 150, 190, 30, {color: '#ffe7a8'}));
    this.questDot = img('notify_dot', 112, -6, 44, 44, {display: 'none'}); this.questBtn.append(this.questDot); stage.append(this.questBtn);
    // 图鉴入口（右侧玉牌）：有新收录没看过时亮起
    this.codexBtn = tap(W - 194, 830, 150, 190, () => openCodex()); this.codexBtn.className = 'tap ckbadge';
    badgeArt(this.codexBtn, 'btn_codex', '鉴', ''); this.codexBtn.append(text('万象图鉴', -20, 150, 190, 30, {color: '#ffe7a8'}));
    this.codexDotEl = img('notify_dot', 112, -6, 44, 44, {display: 'none'}); this.codexBtn.append(this.codexDotEl); stage.append(this.codexBtn);
    this.codexDot = () => { if (!this.codexBtn?.isConnected) return; const f = codexFresh(); this.codexBtn.classList.toggle('lit', f); this.codexDotEl.style.display = f ? '' : 'none'; };
    this.codexDot();
    // 随身神宠：在石台前来回溜达
    this.petLayer = div(0, 0, W, H, {pointerEvents: 'none'}); stage.append(this.petLayer); this.petSpawn();
    this.buffT = el('div', 'pill t', {right: '40px', top: '720px', ...chip, display: 'none', color: '#9ff3ff'}); stage.append(this.buffT);
    // 状态小图标（Louis 12-02）：修士脚下、境界名上方一排小圆标，外圈是倒计时；点一下弹出名字和剩余时间
    this.buffRow = div(0, 1578, W, 96, {pointerEvents: 'auto'}); stage.append(this.buffRow); this.buffKey = '';
    if (DEV) { const dv = tap(40, 712, 300, 56, () => this.devRealm()); dv.append(el('div', 'pill t', {left: 0, top: 0, width: '300px', ...chip, height: '56px', fontSize: '26px', borderColor: '#d06060', color: '#ffb0a0'}, '调试 · 设置境界')); stage.append(dv); }
    // 底部：鎏金玉框面板（参考寻道大千/一念逍遥：进度一直看得见、点修士有反馈），不再用整块黑底
    stage.append(div(0, 1580, W, H - 1580, {background: 'linear-gradient(rgba(6,11,20,0),rgba(6,11,20,.45) 40%,rgba(6,11,20,.75))', pointerEvents: 'none'}));
    this.realmT = text('', 0, 1660, W, 66, {letterSpacing: '8px', textIndent: '8px', height: '86px', lineHeight: '86px'}, 'cal'); stage.append(this.realmT);
    const PX = 30, PY = 1752, PW = W - 60, PH = PW * ASP.stat_frame;
    stage.append(img('stat_frame', PX, PY, PW, PH));
    // 修为条：深色内槽 + 金色流光填充 + 扫光
    const BX = 165, BY = PY + 112, BW = W - 330, BH = 48;
    const track = div(BX, BY, BW, BH, {borderRadius: '27px', background: 'rgba(3,10,14,.75)', boxShadow: 'inset 0 2px 8px rgba(0,0,0,.8),0 0 0 2px rgba(214,180,108,.55)', overflow: 'hidden'});
    this.xpFill = el('div', 'abs', {left: 0, top: 0, height: '100%', width: '0%', overflow: 'hidden', borderRadius: '27px', transition: 'width .8s ease'});
    this.xpFill.append(img('bar_fill_xp', 0, -8, BW, BH + 16, {objectFit: 'fill'}),
      el('div', 'abs', {left: 0, top: 0, width: '30%', height: '100%', background: 'linear-gradient(90deg,transparent,rgba(255,255,255,.7),transparent)', animation: REDUCED ? '' : 'sheen 3s linear infinite'}));
    this.xpR = el('div', 'abs t', {left: 0, top: 0, width: '100%', height: '100%', lineHeight: BH + 'px', textAlign: 'center', fontSize: '32px', color: '#fff', fontWeight: 700, fontVariantNumeric: 'tabular-nums', textShadow: '0 0 4px #2a1204,0 1px 3px #000'});
    track.append(this.xpFill, this.xpR); stage.append(track);
    const line = (x, y, w, align, color, size = 30) => { const e = el('div', 'abs t', {left: x + 'px', top: y + 'px', width: w + 'px', textAlign: align, fontSize: size + 'px', color, textShadow: '0 1px 3px #000', whiteSpace: 'nowrap'}); stage.append(e); return e; };
    this.rateT = line(BX, BY + 60, 420, 'left', '#9ff0d0');
    this.eta = line(BX + BW - 420, BY + 60, 420, 'right', '#ffe7a8');
    // 灵气：细的青色流光条
    this.qiL = line(BX, BY + 106, 120, 'left', '#bfe8ff');
    const QX = BX + 100, QW = BW - 100 - 330;
    const qt = div(QX, BY + 118, QW, 18, {borderRadius: '9px', background: 'rgba(3,10,14,.75)', boxShadow: '0 0 0 1px rgba(160,220,255,.45)', overflow: 'hidden'});
    this.qiFill = el('div', 'abs', {left: 0, top: 0, height: '100%', width: '0%', overflow: 'hidden', transition: 'width .8s'});
    this.qiFill.append(img('bar_fill_qi', 0, -4, QW, 26, {objectFit: 'fill'})); qt.append(this.qiFill); stage.append(qt);
    this.qiR = line(BX + BW - 320, BY + 106, 320, 'right', '#bfe8ff', 28);
    this.note = line(0, PY + PH - 58, W, 'center', '#8fa3b8', 24);
    this.veinL = this.note;
    this.hint = text('轻点修士 · 凝神聚气', 0, PY + PH + 18, W, 28, {color: 'rgba(230,240,235,.7)', textShadow: '0 1px 3px #000', animation: REDUCED ? '' : 'pulse 2.6s ease-in-out infinite'}); stage.append(this.hint);
    const bw = 560, bh = bw * ASP.btn_breakthrough; this.bt = tap((W - bw) / 2, PY + PH - 10, bw, bh, () => this.breakthrough());
    this.btT = el('div', 'abs cal', {left: 0, top: 0, width: bw + 'px', height: bh + 'px', lineHeight: bh + 'px', textAlign: 'center', fontSize: '42px', letterSpacing: '4px'});
    this.bt.append(img('btn_breakthrough', 0, 0, bw, bh), this.btT); stage.append(this.bt);
    this.flash = div(0, 0, W, H, {background: '#fff7dc', opacity: 0, pointerEvents: 'none'});
    this.ban = div(0, 330, W, 200, {pointerEvents: 'none', opacity: 0, textAlign: 'center'});
    this.banT = text('', 0, 0, W, 80, {color: '#fff4d6', textShadow: '0 0 24px rgba(240,200,105,.9),0 2px 6px #000'}, 'cal'); this.banS = text('', 0, 100, W, 34, {color: '#f0c869', textShadow: '0 1px 4px #000'});
    this.ban.append(this.banT, this.banS); stage.append(this.flash, this.ban);
    this.P = []; this.A = []; this.stars = Array.from({length: 80}, () => [Math.random() * W, Math.random() * H * .45, Math.random() * 2.6 + .6, Math.random() * 6]);
    this.last = performance.now(); const loop = t => { if (!this.cv.isConnected) return; this.frame(t); requestAnimationFrame(loop); }; requestAnimationFrame(loop);
    this.setScene(true);
  },
  dojoIndex() { let pick = null; try { pick = localStorage.getItem('yimai-dojo'); } catch {}
    const max = bandOf(this.realmShown()); return pick != null && pick !== 'auto' && +pick <= max ? +pick : max; },
  setScene(first) {
    const b = this.dojoIndex(), t = timeOfDay(), D = DOJO[b], night = t === 'night', key = night && D.nt ? D.nt : D.d;
    this.sky.style.background = SKY[t]; this.tint.style.background = TINT[t]; this.tint.style.opacity = (night ? !D.nt : t !== 'day') ? 1 : 0;
    this.glow.style.opacity = night ? 1 : .4; this.acc = D.acc;
    this.aura.style.background = `radial-gradient(circle,rgba(${D.acc},.9),rgba(${D.acc},0) 66%)`;
    this.place.textContent = `${D.n} · ${TIMES[t]} · ${WX_NAME[weatherNow()]}`;
    this.ring.style.animationDuration = (24 - Math.min(16, bandOf(this.realmShown()) * 2.5)) + 's';   // 境界越高灵气环转得越快
    if (this.shown === key) return;
    const nx = this.sc[1 - this.front], cur = this.sc[this.front]; nx.src = ART[key].src;
    const go = () => { nx.style.opacity = 1; cur.style.opacity = 0; this.front = 1 - this.front; };
    if (first) { nx.style.transition = 'none'; go(); requestAnimationFrame(() => { nx.style.transition = 'opacity 1.4s ease'; }); } else if (nx.complete) go(); else nx.onload = go;
    this.shown = key;
  },
  liveXp() { return Math.min(S.target, S.xp + (S.active ? S.cultivation.xpRate * Math.max(0, now() - S.now) / 1000 : 0)); },
  update() {
    if (!S?.cultivation) return;
    this.ck?.classList.toggle('fresh', S.checkinView ? !S.checkinView.claimed : false);
    const C = S.cultivation, xp = this.liveXp(), full = xp >= S.target, nx = C.next, rate = C.xpRate;
    this.realmT.textContent = `${S.realmName} · ${LAYER[S.layer - 1] ?? S.layer}层`;
    this.xpR.textContent = `修为 ${fmtNum(xp)} / ${fmtNum(S.target)}`;
    this.xpFill.style.width = Math.min(100, xp / S.target * 100) + '%';
    const left = (S.target - xp) / rate;
    this.eta.textContent = full ? '修为圆满' : `约 ${fmtDur(left)}后可突破`;
    this.rateT.textContent = `吐纳 +${fmtNum(rate)}/秒`;
    this.qiL.textContent = '灵气';
    this.qiFill.style.width = Math.max(0, Math.min(100, S.qi / S.qiMax * 100)) + '%';
    const qiLeft = S.qi < S.qiMax ? (S.qiMax - S.qi) / C.qiPerHour * HOUR : 0;
    this.qiR.textContent = `${fmtNum(Math.max(0, Math.floor(S.qi)))}/${fmtNum(S.qiMax)}` + (qiLeft > 0 ? ` · ${fmtTime(qiLeft)}回满` : ' · 已满');
    const ins = (S.insightUntil ?? 0) - now();
    this.buffT.style.display = 'none';
    this.buffsUpdate(ins);
    const canPill = Object.entries(S.pills ?? {}).some(([id, n]) => n > 0 && ['cultivation', 'recovery', 'insight'].includes(pillOf(id)?.kind));
    this.pillDot.style.display = canPill ? '' : 'none'; this.pillBtn.classList.toggle('lit', canPill);
    this.codexDot?.(); const qc = S.questView?.claimable ?? 0; this.questDot.style.display = qc ? '' : 'none'; this.questBtn.classList.toggle('lit', qc > 0);
    const nextName = nx.major ? REALMS[S.realm + 1] : `${LAYER[S.layer] ?? S.layer + 1}层`;
    const qiShort = S.qi < nx.qi;
    this.bt.style.display = full ? '' : 'none'; this.hint.style.display = full ? 'none' : '';
    this.btT.textContent = qiShort ? `灵气不足 · 需 ${fmtNum(nx.qi)}` : nx.major ? (bandOf(S.realm + 1) !== bandOf(S.realm) ? `冲击段门 · ${nextName}` : `突破至 ${nextName}`) : `突破 · ${nextName}`;
    this.bt.classList.toggle('dim', qiShort);
    this.note.textContent = full ? (qiShort ? `灵气每小时恢复 ${fmtNum(C.qiPerHour)}，升级灵脉恢复更快` : `成功率 ${Math.round(nx.chance)}% · 消耗灵气 ${fmtNum(nx.qi)}`)
      : `灵脉 Lv.${S.vein} · 下线后按 ${Math.round(C.offlineRate * 100)}% 继续吐纳，每日最多 8 小时`;
  },
  tick() {
    if ((this.n = (this.n ?? 0) + 1) % 5 === 0) refresh();   // 修为在服务端结算，每 5 秒同步一次
    if (!S?.cultivation) return;
    this.setScene(); this.update();
    if (S.active && this.liveXp() < S.target) {   // 每秒在人物头顶跳一次 +修为
      const f = text(`+${fmtNum(S.cultivation.xpRate)} 修为`, 0, PLAT_Y - HERO_W * ASP.hero_sit - 40, W, 34, {color: `rgb(${this.acc})`, fontWeight: 700, textShadow: '0 1px 4px #000', animation: 'up 1.6s ease-out forwards'});
      this.floats.append(f); setTimeout(() => f.remove(), 1700); }
  },
  frame(t) {
    const cx = this.cx, dt = Math.min(.05, (t - this.last) / 1000), tod = timeOfDay(), wx = weatherNow(), CXp = 585, CYp = PLAT_Y - 120;
    this.last = t; cx.clearRect(0, 0, W, H);
    if (tod === 'night') for (const s of this.stars) { cx.globalAlpha = .4 + .4 * Math.sin(t / 900 + s[3]); cx.fillStyle = '#fff'; cx.beginPath(); cx.arc(s[0], s[1], s[2], 0, 7); cx.fill(); }
    if (!REDUCED) {
      // 灵气从四周向人物汇聚：境界越高越密
      const want = 18 + bandOf(this.realmShown()) * 8;
      if (this.P.length < want && Math.random() < .5) { const a = Math.random() * 6.283, r = 700; this.P.push({x: CXp + Math.cos(a) * r, y: CYp + Math.sin(a) * r * .8, life: 0, s: 3 + Math.random() * 4}); }
      cx.fillStyle = `rgb(${this.acc})`;
      this.P = this.P.filter(p => { p.life += dt; const dx = CXp - p.x, dy = CYp - p.y, d = Math.hypot(dx, dy), sp = 110 + p.life * 240;
        p.x += (dx / d * sp + dy / d * sp * .6) * dt; p.y += (dy / d * sp - dx / d * sp * .6) * dt;
        cx.globalAlpha = Math.min(1, p.life) * Math.min(1, d / 120); cx.beginPath(); cx.arc(p.x, p.y, p.s, 0, 7); cx.fill(); return d > 30; });
      const amb = {clear: 0, petal: 26, fly: 22, mist: 5, snow: 60}[wx];
      if (this.A.length < amb && Math.random() < .3) this.A.push({x: Math.random() * W, y: wx === 'snow' || wx === 'petal' ? -20 : H * (.2 + Math.random() * .4),
        vx: (Math.random() - .5) * .8 + (wx === 'petal' ? .6 : 0), vy: wx === 'snow' ? 1 + Math.random() : wx === 'petal' ? 1.2 + Math.random() * .8 : (Math.random() - .5) * .4,
        r: wx === 'mist' ? 160 + Math.random() * 200 : wx === 'snow' ? 3 + Math.random() * 3 : 5 + Math.random() * 4, t: Math.random() * 6, life: 0, w: wx});
      this.A = this.A.filter(a => { if (a.w !== wx) return false; a.life += dt; a.t += dt; a.x += (a.vx + Math.sin(a.t) * .6) * 60 * dt * .6; a.y += a.vy * 60 * dt;
        if (a.w === 'petal') { cx.globalAlpha = .85; cx.fillStyle = '#ffc2d6'; cx.beginPath(); cx.ellipse(a.x, a.y, a.r * 1.6, a.r, a.t, 0, 7); cx.fill(); }
        else if (a.w === 'snow') { cx.globalAlpha = .9; cx.fillStyle = '#fff'; cx.beginPath(); cx.arc(a.x, a.y, a.r, 0, 7); cx.fill(); }
        else if (a.w === 'fly') { cx.globalAlpha = .5 + .5 * Math.sin(a.t * 3); cx.fillStyle = '#fff3a0'; cx.beginPath(); cx.arc(a.x, a.y, a.r, 0, 7); cx.fill(); }
        else { cx.globalAlpha = Math.min(.18, a.life * .05); const g = cx.createRadialGradient(a.x, a.y, 0, a.x, a.y, a.r); g.addColorStop(0, '#fff'); g.addColorStop(1, 'rgba(255,255,255,0)'); cx.fillStyle = g; cx.beginPath(); cx.arc(a.x, a.y, a.r, 0, 7); cx.fill(); }
        return a.y < H + 40 && a.x > -300 && a.x < W + 300 && a.life < 40; });
    }
    cx.globalAlpha = 1;
  },
  focus() {
    if (REDUCED) return;
    const CXp = 585, CYp = PLAT_Y - 120;
    for (let k = 0; k < 36; k++) { const a = k / 36 * 6.283, r = 260 + Math.random() * 220; this.P.push({x: CXp + Math.cos(a) * r, y: CYp + Math.sin(a) * r * .8, life: .4, s: 4 + Math.random() * 5}); }
    this.ring.style.transition = 'opacity .2s'; this.ring.style.opacity = 1; setTimeout(() => { this.ring.style.transition = 'opacity 1.2s'; this.ring.style.opacity = .55; }, 220);
    const f = text('凝神', 0, PLAT_Y - HERO_W * ASP.hero_sit - 110, W, 44, {color: '#fff4d6', textShadow: `0 0 16px rgb(${this.acc}),0 1px 4px #000`, animation: 'up 1.4s ease-out forwards'}, 'cal');
    this.floats.append(f); setTimeout(() => f.remove(), 1500);
  },
  banner(a, b) { this.banT.textContent = a; this.banS.textContent = b; this.ban.style.animation = 'none'; void this.ban.offsetWidth; this.ban.style.animation = 'ban 3.2s ease forwards'; },
  enterBand(realm) {   // 进新段：白光一闪 → 1.4 秒淡入新道场 → 横幅「踏入××」
    this.flash.style.animation = 'none'; void this.flash.offsetWidth; this.flash.style.animation = 'fl 1.2s ease-out';
    setTimeout(() => this.setScene(), 350); this.banner('踏入' + REALMS[realm], '新洞天 · ' + DOJO[bandOf(realm)].n);
  },
  breakthrough() {
    const nx = S.cultivation.next;
    if (S.qi < nx.qi) return toast(`灵气不足，需要 ${fmtNum(nx.qi)}，等待恢复`);
    if (!nx.major) return this.attempt();
    // 大境界（变更补丁第 5 条）：专属丹（下/中/上/极）+ 辅助丹（每颗 +10%，最多 3 颗）；段门不服专属丹只能硬冲 5%，连败第 10 次必成
    const toR = S.realm + 1, rp = nx.realmPill, gate = rp?.gate ?? bandOf(toR) !== bandOf(S.realm);
    const myRp = [3, 2, 1, 0].map(g => [g, `RP-${String(toR).padStart(2, '0')}-${g}`]).filter(([, id]) => (S.pills?.[id] ?? 0) > 0), bestRp = myRp[0];
    const aux = Object.entries(S.pills ?? {}).filter(([id, n]) => n > 0 && pillOf(id)?.kind === 'breakthrough'), auxBest = aux[0];
    const na = auxBest ? Math.min(nx.pillMax, auxBest[1]) : 0, GR = ['下品', '中品', '上品', '极品'];
    // 突破护身符（w14）：辅助丹不足 3 个时用护身符补足，极品优先；每张 +10%（极品 +15%），封顶 98%
    const TG = S.talismans?.kinds?.find(k => k.id === 'guard') ?? {n: 0, e: 0}, gFree = Math.max(0, (nx.pillMax ?? 3) - na);
    const ge = Math.min(gFree, TG.e), gn = Math.min(gFree - ge, TG.n), gPct = ge * 15 + gn * 10, gTxt = ge + gn ? ` + ${ge + gn} 张护身符` : '';
    const gx = ge + gn ? {guards: [gn, ge]} : {}, withG = c => Math.min(98, c + gPct);
    const rows = (bestRp ? 1 : 0) + 3, sh = sheet(2060 - (330 + rows * 170), 330 + rows * 170, (gate ? '段门 · 突破至' : '突破至') + REALMS[toR],
      gate ? `踏入新洞天「${DOJO[bandOf(toR)].n}」· 还差 ${rp?.pityLeft ?? '?'} 次失败必成` : '大境界突破');
    const opt = (y, title, sub, fn) => { const b = tap(20, y, 920, 150, fn); if (!fn) b.classList.add('dim');
      b.append(div(0, 0, 920, 150, {borderRadius: '24px', border: '2px solid rgba(214,180,108,.55)', background: 'rgba(255,255,255,.05)'}),
        text(title, 40, 30, 860, 40, {textAlign: 'left', color: '#ffe7a8'}, 't'), text(sub, 40, 90, 860, 28, {textAlign: 'left', color: '#a9c0d6'})); sh.body.append(b); };
    let y = 10;
    if (bestRp) { const [g, id] = bestRp, c = rp?.chances?.[g]?.[na] ?? 0;
      opt(y, `服${GR[g]}${rp?.name ?? '专属丹'}` + (na ? ` + ${na} 颗${pillOf(auxBest[0])?.name ?? '辅助丹'}` : '') + gTxt,
        `成功率 ${Math.round(withG(c))}% · 成败都消耗 · 失败扣修为 ${Math.round(gate ? rp.lossPercent : nx.lossPercent)}%`,
        () => { sh.close(); this.attempt({realmPillId: id, ...(na ? {pillId: auxBest[0], pillCount: na} : {}), ...gx}); }); y += 170; }
    if (gate) opt(y, '硬冲段门', `成功率 ${Math.round(nx.chance)}% · 失败扣修为 ${Math.round(nx.lossPercent)}% · 不能加辅助丹`, () => { sh.close(); this.attempt(); });
    else opt(y, (na ? `服 ${na} 颗${pillOf(auxBest[0])?.name ?? '辅助丹'}突破` : '直接突破') + gTxt,
      `成功率 ${Math.round(withG(na ? nx.withPills[na - 1] : nx.chance))}% · 已连败 ${nx.failures} 次，每败一次成功率提高 · 失败扣修为 ${Math.round(nx.lossPercent)}%`,
      () => { sh.close(); const e = {...(na ? {pillId: auxBest[0], pillCount: na} : {}), ...gx}; this.attempt(Object.keys(e).length ? e : undefined); });
    y += 170;
    opt(y, `去坊市买${rp?.name ?? '专属丹'}`, gate ? `段门服丹成功率：下 50% · 中 65% · 上 80% · 极 95%（极品只能自炼）` : `专属丹加成：下 +10% · 中 +20% · 上 +30% · 极 +45%`, () => { sh.close(); SCREENS.market.tab = 0; show('market'); });
    y += 170;
    opt(y, '再攒一攒', '准备好了再来', () => sh.close());
  },
  attempt(extra) {
    const before = {realm: S.realm, layer: S.layer};
    run(async () => { const m = await act('breakthrough', extra); const fail = /失败/.test(m);
      if (fail) return toast(m);
      if (S.realm !== before.realm && bandOf(S.realm) !== bandOf(before.realm)) this.enterBand(S.realm);
      else this.banner('突破 · ' + S.realmName + (S.realm !== before.realm ? '' : (LAYER[S.layer - 1] ?? S.layer) + '层'), '境界稳固');
      this.update(); });
  },
  gallery() { const sh = sheet(560, 1640, '洞天图录', '突破大段解锁新道场；已解锁的可自选，选「随境界」则自动跟随'); this.galleryInto(sh.body, () => sh.close()); },
  // 随身神宠：静静伴在修士右前方（Louis 2026-12-02：来回平移像纸片在滑，太不自然）
  // 不再走动；地上有影子、按时辰压暗；偶尔回头 / 轻跳 / 抖一抖，飞禽在半空慢慢浮动
  petSpawn() {
    if (!this.petLayer?.isConnected) return;
    this.petLayer.replaceChildren(); clearTimeout(this.petT);
    const p = petOf(petActive()); if (!p) return;
    const sit = ART['pet_' + p.id + '_sit'];   // 有卧姿图就用卧姿（待 ChatGPT 出图），没有就用站姿
    const floaty = sit ? p.id === 'kun' : !!p.sky, pw = sit ? 290 : 250, cx = 900, FOOTY = PLAT_Y + 70, lift = floaty ? (sit ? 70 : 150) : 0;
    const tod = timeOfDay(), tone = {night: 'brightness(.7) saturate(.8) hue-rotate(-8deg)', dusk: 'brightness(.92) sepia(.18)', dawn: 'brightness(.96) sepia(.1)', day: ''}[tod];
    const sh = div(cx - pw * .42, FOOTY - 22, pw * .84, 44, {borderRadius: '50%', background: 'radial-gradient(closest-side,rgba(0,0,0,.45),rgba(0,0,0,0))', transition: 'transform 2s ease-in-out, opacity 2s'});
    const wrap = div(cx - pw / 2, 0, pw, null, {pointerEvents: 'auto', cursor: 'pointer', transition: 'transform .35s ease'});
    const body = sit ? img('pet_' + p.id + '_sit', 0, 0, pw, null) : rawImg(petSrc(p.id, 'walk'), 0, 0, pw, null);
    Object.assign(body.style, {transformOrigin: '50% 100%', animation: REDUCED ? '' : floaty ? 'petfloat 4.5s ease-in-out infinite' : 'petidle 3.2s ease-in-out infinite'});
    wrap.append(body); this.petLayer.append(sh, wrap);
    const home = sit ? 1 : -1; let face = home;   // 默认朝左，看着修士（伴坐图本身朝左，走路图朝右要翻过来）
    const place = () => { wrap.style.top = (FOOTY - (body.offsetHeight || pw * .6) - lift) + 'px'; wrap.style.transform = `scaleX(${face})`; if (lift) { sh.style.opacity = '.45'; sh.style.transform = 'scale(.7)'; } };
    body.onload = place; place();
    const hop = () => body.animate([{transform: 'translateY(0)'}, {transform: 'translateY(-34px) scaleY(1.03)'}, {transform: 'translateY(0) scaleY(.96)'}, {transform: 'translateY(0)'}], {duration: 620, easing: 'ease-out'});
    // 睡觉 / 专属动作（有图的神宠）：夜里睡；点它或偶尔自己做一次专属动作，1.8 秒后回到原姿势
    const pose = k => ART['pet_' + p.id + '_' + k], restK = sit && tod === 'night' && pose('sleep') ? 'sleep' : 'sit';
    if (restK === 'sleep') { body.src = ART['pet_' + p.id + '_sleep'].src; body.style.animation = ''; }
    const act = () => { if (!pose('act')) return hop(); body.src = ART['pet_' + p.id + '_act'].src; clearTimeout(this.petA);
      this.petA = setTimeout(() => { body.src = ART['pet_' + p.id + '_' + restK].src; }, 1800); };
    wrap.onclick = e => { e.stopPropagation(); act(); toast(restK === 'sleep' ? `${p.n}被你吵醒，伸了个懒腰` : `${p.n}蹭了蹭你`); };
    const idle = () => {
      if (!wrap.isConnected) return;
      const r = Math.random();
      if (r < .35) { face = -face; wrap.style.transform = `scaleX(${face})`; this.petT = setTimeout(() => { face = home; wrap.style.transform = `scaleX(${face})`; this.petT = setTimeout(idle, 6000 + Math.random() * 6000); }, 2500 + Math.random() * 2500); return; }
      if (restK === 'sleep') { this.petT = setTimeout(idle, 8000); return; }   // 睡着就不动
      if (r < .45 && pose('act')) act();
      else if (r < .6) hop();
      else body.animate([{transform: 'rotate(0)'}, {transform: 'rotate(-2deg)'}, {transform: 'rotate(2deg)'}, {transform: 'rotate(0)'}], {duration: 700});
      this.petT = setTimeout(idle, 6000 + Math.random() * 6000);
    };
    this.petT = setTimeout(idle, 4000);
  },
  galleryInto(box, close) {
    const sh = {body: box, close}, max = bandOf(this.realmShown());
    let pick = 'auto'; try { pick = localStorage.getItem('yimai-dojo') ?? 'auto'; } catch {}
    const items = [['auto', '随境界', null], ...DOJO.map((d, i) => [String(i), d.n, d.d])];
    items.forEach(([k, n, key], i) => { const x = (i % 3) * 320, y = Math.floor(i / 3) * 340, ok = k === 'auto' || +k <= max;
      const b = tap(x, y, 300, 320, ok ? () => { try { localStorage.setItem('yimai-dojo', k); } catch {} sh.close(); this.setScene(); } : () => toast(`${n}：境界到「${REALMS[+k * 3]}」解锁`));
      b.append(div(0, 0, 300, 260, {borderRadius: '20px', overflow: 'hidden', border: `4px solid ${pick === k ? '#f0c869' : 'rgba(255,255,255,.15)'}`, background: '#16243a'}));
      if (key) b.append(img(key, 4, 4, 292, 252, {objectFit: 'cover', borderRadius: '16px', filter: ok ? '' : 'grayscale(1) brightness(.35)'}));
      else b.append(text('自动', 0, 100, 300, 48, {color: '#8ff0cf'}, 't'));
      b.append(text(ok ? n : '未解锁', 0, 272, 300, 30, {color: ok ? '#eef3f7' : '#7d8794'}));
      sh.body.append(b); });
  },
  devRealm() {   // 只改本机显示，不动存档：用来看各段道场与进段动画
    const sh = sheet(300, 1900, '调试 · 设置境界', '只改这台设备上的显示，不改存档；选新段会播放进段动画');
    [...REALMS, '恢复真实境界'].forEach((r, i) => { const x = (i % 3) * 320, y = Math.floor(i / 3) * 140;
      const b = tap(x, y, 300, 120, () => { sh.close(); const was = bandOf(this.realmShown()); this.preview = i < REALMS.length ? i : null;
        try { localStorage.removeItem('yimai-dojo'); } catch {}
        if (bandOf(this.realmShown()) !== was) this.enterBand(this.realmShown()); else this.setScene(); });
      b.append(div(0, 0, 300, 120, {borderRadius: '18px', border: '2px solid rgba(214,180,108,.5)', background: this.realmShown() === i ? 'rgba(240,200,105,.25)' : 'rgba(255,255,255,.05)'}),
        text(i < REALMS.length ? `${['一', '二', '三', '四', '五', '六', '七'][bandOf(i)]}段 · ${r}` : r, 0, 38, 300, 32, {color: '#eef3f7'}));
      sh.body.append(b); });
  },
};

const FURNACE_HOURS = [0, 20, 50, 100, 160, 250, 360, 500, 680, 900];
// 丹药图标：按功效分色（修为绿 / 回气蓝 / 悟道紫 / 突破赤 / 突破辅白），按品阶分 1～3 级
const EFFECT_KEY = {修为: 'xp', 回气: 'qi', 悟道: 'wu', 突破: 'bt', 突破辅: 'aux'}, KIND_KEY = {cultivation: 'xp', recovery: 'qi', insight: 'wu', breakthrough: 'bt', realm: 'bt'};
const GRADE_N = {下品: 1, 中品: 2, 上品: 2, 极品: 3};
const pillIcon = (effect, grade) => `pill_${effect ?? 'xp'}_${GRADE_N[grade] ?? 1}`;
const pillOf = id => CAT.pills.find(p => p.id === id);
const recipeOf = id => CAT.recipes.find(r => r.recipe_id === id || r.id === id);
const iconOfRecipe = r => pillIcon(EFFECT_KEY[r?.effect_category] ?? KIND_KEY[pillOf(r?.pill_id)?.kind], r?.grade);
// 丹方（卷轴）图标：按品级分色（下绿 / 中蓝 / 上紫 / 极橙），右下角是它炼出的丹；有 ChatGPT 正式图（recipe_<品级>）时优先用
const RGRADE_N = {下品: 1, 中品: 2, 上品: 3, 极品: 4};
const scrollIcon = r => { const g = RGRADE_N[r?.grade] ?? 1; if (ART['recipe_' + g]) return 'recipe_' + g;
  const k = `rscroll_${EFFECT_KEY[r?.effect_category] ?? KIND_KEY[pillOf(r?.pill_id)?.kind] ?? 'xp'}_${g}`; return ART[k] ? k : iconOfRecipe(r); };
const decomposeH = r => r ? (r.band + 1) * (FAC?.decomposeHours?.[r.grade] ?? 1) : 0;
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
    // 火星：小圆点，不用滤镜和混合模式（34 个带滤镜的动画图在苹果手机上很吃内存）
    for (let i = 0; i < 20; i++) { const z = 8 + Math.random() * 14; this.embers.append(div(FX - 200 + Math.random() * 400, FY + FH * .72, z, z, {borderRadius: '50%', pointerEvents: 'none', background: 'radial-gradient(circle,#fff3c0,rgba(255,150,40,.9) 45%,rgba(255,90,20,0) 72%)',
      animation: `ember ${1.6 + Math.random() * 1.6}s ease-out infinite`, animationDelay: -Math.random() * 3 + 's', '--ex': (Math.random() * 260 - 130) + 'px'})); }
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
    this.subT.textContent = ready.length ? '点「收丹」逐炉结算（可能炸炉）' : cur ? `还需 ${fmtTime(cur.readyAt - t)} · 离线照常炼制` + (S.accel?.open && S.accel.furnaceLeftMs >= 60000 ? ' · 点炉位可灵石加速' : '') : '选一张丹方开炉';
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
  // 灵石加速（v38 stone_accel）：筑基起，每天最多 2 小时，每炉最多缩短一半
  accel() { const A = S.accel ?? {};
    if (!A.open) return toast('筑基后可用灵石加速丹炉');
    if (!(A.furnaceLeftMs >= 60000)) return toast('今日丹炉加速额度已用完（每天 2 小时）');
    const go = () => run(async () => { toast(await act('accelFurnace')); this.update(); });
    return confirmBox(`用灵石加速这一炉？今日还能缩短 ${+(A.furnaceLeftMs / 3600000).toFixed(1)} 小时，每小时 ${fmtNum(A.furnacePerHour)} 灵石（每炉最多缩短一半）`, go); },
  tapSlot(i) { const b = S.alchemy.queue[i]; if (!b) return this.openMat(this.recent()[0]); if (b.readyAt <= now()) this.claim(); else if (b.startedAt <= now() && S.accel?.open && S.accel.furnaceLeftMs >= 60000) this.accel(); else toast(`${recipeOf(b.recipeId)?.name}：还需 ${fmtTime(b.readyAt - now())}`); },
  mainAction() { const q = S.alchemy.queue; if (q.some(b => b.readyAt <= now())) return this.claim();
    if (q.length >= (S.alchemy?.queueMax ?? 2) && S.accel?.open) return this.accel();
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
        text(o ? r.name : '？？？', ch, ch * .16, cw - ch - 20, 34, {textAlign: 'left', color: o ? QCOLOR[qOfPill(r.grade)] : '#8a9aa8', fontWeight: 700, textShadow: o ? `0 2px 4px #000, ${qGlow(qOfPill(r.grade))}`.replace(', none', '') : ''}),
        text(`${r.band + 1}段 · ${r.grade} · ${r.effect_category}`, ch, ch * .56, cw - ch - 20, 22, {textAlign: 'left', color: '#a9c0d6'}));
      sh.body.append(c); });
  },
  // 丹药小窗（Louis 12-02）：放在修炼页上半部分，不挡修为 / 灵气条和突破按钮；高度跟着丹药数量走；服用后原地刷新
  openBag() {
    const items = Object.entries(S.pills ?? {}).filter(([, n]) => n > 0)
      .sort(([a], [b]) => ['insight', 'cultivation', 'recovery', 'breakthrough', 'realm'].indexOf(pillOf(a)?.kind) - ['insight', 'cultivation', 'recovery', 'breakthrough', 'realm'].indexOf(pillOf(b)?.kind));
    const RH = 150, rows = Math.max(1, Math.min(6, items.length)), h = 250 + rows * RH, bottom = 1620;
    const ins = (S.insightUntil ?? 0) - now();
    const sh = sheet(Math.max(300, bottom - h - 40), h, '丹药', ins > 0 ? `悟道加速中 · 剩余 ${fmtTime(ins)}（再服一颗顺延 1 小时）` : '服用后下方修为、灵气立刻变化', {maskH: 1650});
    const draw = () => { sh.body.replaceChildren(); const list = Object.entries(S.pills ?? {}).filter(([, n]) => n > 0).filter(([id]) => items.some(([x]) => x === id));
      if (!list.length) sh.body.append(text('还没有丹药，开炉炼一炉吧', 0, 40, 960, 34, {color: '#a9c0d6'}));
      list.forEach(([id, n], i) => { const p = pillOf(id), y = i * RH, kind = p?.kind, q = qOfPill(p?.grade), c = QCOLOR[q] ?? '#fff';
        // 一行：品级色物品格 + 名字数量 + 效果 + 右侧按钮（不能服的灰按钮写原因）
        if (ART.jade_row) sh.body.append(img('jade_row', 0, y, 960, 960 * ASP.jade_row), img('slot_q' + Math.min(4, q), 62, y + 12, 122, 122 * ASP['slot_q' + Math.min(4, q)]),
            img(iconOfPill(id), 80, y + 26, 86, 90, {objectFit: 'contain'}));
        else sh.body.append(div(0, y, 960, RH - 16, {borderRadius: '18px', background: 'linear-gradient(90deg,rgba(40,90,84,.55),rgba(14,40,44,.35))', border: '1px solid rgba(214,180,108,.45)'}),
          div(14, y + 10, 114, 114, {borderRadius: '16px', background: 'radial-gradient(circle,rgba(0,0,0,.25),rgba(0,0,0,.55))', border: `3px solid ${c}`, boxShadow: `inset 0 0 14px ${c}55`}),
          img(iconOfPill(id), 22, y + 18, 98, 98, {objectFit: 'contain'}));
        const tx = ART.jade_row ? 210 : 150;
        sh.body.append(text(`${p?.name ?? id}`, tx, y + 26, 360, 38, {textAlign: 'left', color: c, fontWeight: 700, textShadow: '0 1px 3px #000'}),
          text('×' + n, tx, y + 26, 440, 34, {textAlign: 'right', color: '#ffe7a8', textShadow: '0 1px 3px #000'}),
          text(PILL_USE[kind] ?? '仅供收藏', tx, y + 78, 460, 26, {textAlign: 'left', color: '#d6ece4', textShadow: '0 1px 3px #000'}));
        const can = ['cultivation', 'recovery', 'insight'].includes(kind), full = kind === 'recovery' && S.qi >= S.qiMax;
        if (can && !full) sh.body.append(jadeBtn('服 用', 690, y + 36, 230, () => run(async () => { toast(await act('usePill', {pillId: id})); draw(); })));
        else sh.body.append(jadeBtn(full ? '灵气已满' : kind === 'breakthrough' || kind === 'realm' ? '突破时用' : '收藏', 690, y + 36, 230, () => toast(full ? '灵气已满，用掉一些再服' : '在突破时选择服用'), true));
      }); };
    draw();
  },
};

// ======================================================================
// 储物戒：人物页的子页面。装备 / 材料 / 灵草 / 丹药 / 种子，四格一行；点格子看详情
// ======================================================================
const PILL_USE = {cultivation: '增加修为', recovery: '恢复灵气', insight: '1 小时内修炼加速', breakthrough: '突破时使用', realm: '大境突破时服用'};
const shortEffect = s => String(s ?? '').split(/[（(]/)[0];
const GRADE_NAME = ['凡品', '良品', '精品', '灵品', '仙品'], SLOT_NAME = {weapon: '武器', robe: '法衣', charm: '护符', shoes: '鞋履'};
const MAIN_KEY = {weapon: 'attack', robe: 'defense', charm: 'health', shoes: 'evasion'}, STAT_NAME = {attack: '攻击', defense: '防御', health: '气血', evasion: '闪避'};
const fmtStat = (k, v) => k === 'evasion' ? (v * 100).toFixed(1) + '%' : fmtNum(Math.round(v));
const ITEM_DESC = {'ITEM-ENHANCE': '强化已穿戴的装备', 'ITEM-REFINE': '洗练装备词条；回收装备获得', 'ITEM-PAGE': '10 张合成一部随机功法'};
// 七阶分三档图：1–2 阶低阶、3–5 阶中阶、6–7 阶高阶
const gearIcon = (slot, tier) => `${slot}_${tier >= 6 ? 3 : tier >= 3 ? 2 : 1}`;
const matIcon = name => /强化/.test(name) ? 'icon_enhance_stone' : /洗练/.test(name) ? 'icon_refine_stone' : /残页/.test(name) ? 'icon_manual_page'
  : /碎片/.test(name) ? 'icon_fragment' : 'icon_monster_mat';
// 新得的丹方 / 功法：储物戒里标"新"，点过一次就算看过（记在本机）
const seenSet = (k, all) => { try { const v = localStorage.getItem(k); if (v) return new Set(JSON.parse(v));
  if (S) localStorage.setItem(k, JSON.stringify(all)); return new Set(all); } catch { return new Set(all); } };
const recipeSeen = () => seenSet('yimai-recipe-seen', S?.unlockedRecipes ?? []);
const gfSeen = () => seenSet('yimai-gf-seen', Object.keys(S?.ownedManuals ?? {}));
const newRecipes = () => { const own = new Set(S?.unlockedRecipes ?? []); return Object.keys(S?.recipeScrolls ?? {}).filter(id => S.recipeScrolls[id] > 0 && !own.has(id)); };
const newGongfa = () => { const seen = gfSeen(); return Object.keys(S?.ownedManuals ?? {}).filter(id => !seen.has(id)); };
const markSeen = (k, get, ids) => { try { const seen = get(); ids.forEach(id => seen.add(id)); localStorage.setItem(k, JSON.stringify([...seen])); } catch {} };
const markRecipeSeen = ids => markSeen('yimai-recipe-seen', recipeSeen, ids), markGfSeen = ids => markSeen('yimai-gf-seen', gfSeen, ids);
const gfOf = id => (CAT.manuals ?? []).find(x => (x.gongfa_id ?? x.id) === id);
const gfIconKey = id => ART['gf_' + id] ? 'gf_' + id : 'entry_gongfa';
// 得宝卡：发光的大图标 + 名字，点"收入储物戒"收下（东西早已到账，这一下是给手感）；多件依次弹
const treasureQueue = [];
function treasureCard(card) {
  treasureQueue.push(card); if (treasureQueue.length > 1) return;
  const next = () => { const c = treasureQueue[0]; if (!c) return;
    const sh = sheet(560, 1080, c.title, c.from), b = sh.body;
    const done = go => { sh.close(); c.seen?.(); treasureQueue.shift(); go?.(); setTimeout(next, 250); };
    sh.mask.onclick = () => done();
    b.append(div(330, 10, 300, 300, {borderRadius: '50%', background: `radial-gradient(circle, ${c.color}88, transparent 68%)`, animation: 'pulse 2.4s ease-in-out infinite'}),
      img(c.icon, 360, 40, 240, 240, {objectFit: 'contain', animation: 'fxpop .7s ease-out'}),
      text(c.name, 0, 320, 960, 64, {fontSize: '58px', height: '72px', lineHeight: '72px', color: c.color, fontWeight: 800, textShadow: `0 3px 6px #000, 0 0 24px ${c.color}`}),
      text(c.sub, 0, 410, 960, 32, {color: '#cfe0d0'}),
      text(c.desc, 80, 460, 800, 30, {color: '#a9c0d6', whiteSpace: 'normal', lineHeight: '40px', height: '84px'}),
      smallBtn('收入储物戒', 90, 590, 360, () => done()), smallBtn(c.go[0], 510, 590, 360, () => done(c.go[1])));
  };
  next();
}
// 历练中掉了丹方
const recipeDrop = ids => ids.forEach(id => { const r = recipeOf(id), learned = (S.unlockedRecipes ?? []).includes(id);
  treasureCard({title: learned ? '获得丹方（已学会）' : '获得丹方', from: '历练掉落 · 已放入储物戒「丹方」', icon: scrollIcon(r), name: r?.name ?? id, color: QCOLOR[qOfPill(r?.grade)] ?? '#c78cff',
    sub: r ? `${r.band + 1}段 · ${r.grade} · ${r.effect_category}` : '',
    desc: learned ? `这张已经会了，可在储物戒分解：炼丹进度 +${decomposeH(r)} 小时` : (shortEffect(pillOf(r?.pill_id)?.pill_effect) || '使用后收入丹方册，可开炉炼制'),
    go: learned ? ['分 解', () => recipeAct('decomposeRecipe', id)] : ['使 用', () => recipeAct('learnRecipe', id)]}); });
const recipeAct = (action, id, quantity) => run(async () => { const m = await act(action, {recipeId: id, ...(quantity ? {quantity} : {})}); toast(m);
  if (action === 'learnRecipe') { const e = img('pill_burst', 355, 1000, 460, null, {mixBlendMode: 'screen', animation: 'fxpop 1.4s ease-out forwards', zIndex: 30}); stage.append(e); setTimeout(() => e.remove(), 1500); } });
// 储物戒里点丹方：弹窗看详情，没学会的"使用"，已学会的"分解"（化成炼丹进度）
function recipeSheet(id) {
  const r = recipeOf(id), n = S.recipeScrolls?.[id] ?? 0, learned = (S.unlockedRecipes ?? []).includes(id), c = QCOLOR[qOfPill(r?.grade)] ?? '#c78cff';
  const sh = sheet(420, 1340, r?.name ?? id, `丹方 · ${r ? r.band + 1 + '段 · ' + r.grade + ' · ' + r.effect_category : ''} · 储物戒里 ${n} 张`), b = sh.body;
  b.append(div(330, 0, 300, 300, {borderRadius: '50%', background: `radial-gradient(circle, ${c}66, transparent 68%)`}), img(scrollIcon(r), 350, 10, 260, 260, {objectFit: 'contain'}),
    text(learned ? '已学会' : '未参悟', 0, 280, 960, 40, {color: learned ? '#9fb3bd' : '#ffd27a', fontWeight: 700}),
    text('炼成：' + (shortEffect(pillOf(r?.pill_id)?.pill_effect) || r?.name || ''), 60, 340, 840, 30, {color: '#cfe0d0', whiteSpace: 'normal', lineHeight: '42px', height: '90px'}));
  const lvl = S.alchemy?.level ?? 1, hours = (S.furnaceMs ?? 0) / 3600e3, nextH = FURNACE_HOURS[lvl], per = FAC?.furnaceBonusPerLevel ?? 1;
  const note = learned
    ? `分解：每张化为炼丹进度 +${decomposeH(r)} 小时（按段位和品级，越高越多）。\n炼丹进度就是丹炉的累计炉时，攒够升丹炉等级，每级成丹率 +${per}%。现在丹炉 ${lvl} 级` + (nextH != null ? `，已累计 ${Math.floor(hours)} 小时，升 ${lvl + 1} 级要 ${nextH} 小时。` : '，已满级。')
    : '使用：参悟这张丹方，收入丹方册，之后就能在丹房开炉炼制。\n学会以后再得到同样的丹方，可以在这里分解成炼丹进度。';
  b.append(text(note, 60, 450, 840, 28, {color: '#a9c0d6', whiteSpace: 'pre-line', textAlign: 'left', lineHeight: '42px', height: '180px'}));
  if (!learned) b.append(smallBtn('使 用', 300, 680, 360, () => { sh.close(); recipeAct('learnRecipe', id); }));
  else { b.append(smallBtn('分解 1 张', 120, 680, 340, () => { sh.close(); recipeAct('decomposeRecipe', id); }));
    if (n > 1) b.append(smallBtn(`全部分解 ×${n}`, 500, 680, 340, () => { sh.close(); recipeAct('decomposeRecipe', id, n); })); }
  b.append(smallBtn('看丹方册', 300, 820, 360, () => { sh.close(); show('alchemy'); setTimeout(() => SCREENS.alchemy.openBook?.(), 200); }));
}
// 合成出了功法
const gongfaDrop = id => { const m = gfOf(id) ?? {};
  treasureCard({title: '合成功法', from: '十张残页化为一部 · 已放入储物戒「功法」', icon: gfIconKey(id), name: m.name ?? '未知功法', color: QCOLOR[qOfGf(m.quality)] ?? '#fff',
    sub: `${m.quality ?? ''}品 · ${m.type ?? ''} · ${m.main_stat ?? ''}`, desc: m.skill?.skill_name ? `功法技能【${m.skill.skill_name}】历练中会施展` : '修炼时自动参悟，加成修为',
    go: ['看功法', () => show('gongfa')], seen: () => markGfSeen([id])}); };
// ======================================================================
// 世界频道：底部菜单上方一条横条显示最新一句，点开是聊天窗；可炫耀装备 / 丹方 / 功法
// ======================================================================
const EMOJI_NAMES = ['道友好', '闭关中', '渡劫了', '发财了', '炸炉了', '出丹啦', '出神器', '求带', '溜了', '厉害', '非酋', '真的假的', '挂机中', '道友留步', '送你的', '气死了'];
const emojiKey = n => 'emoji_' + String(n).padStart(2, '0');
const CHAT = {msgs: [], last: 0, on: true, muteUntil: 0, open: null, timer: null, bar: null, unread: 0};
const realmColor = r => QCOLOR[Math.min(6, Math.floor((r ?? 0) / 3))] ?? '#e6e6e6';
const hhmm = at => { const d = new Date(at + 8 * 3600e3); return String(d.getUTCHours()).padStart(2, '0') + ':' + String(d.getUTCMinutes()).padStart(2, '0'); };
const shareColor = sh => sh.kind === 'gear' ? QCOLOR[sh.grade] : sh.kind === 'recipe' ? QCOLOR[qOfPill(sh.grade)] : QCOLOR[qOfGf(sh.quality)];
const shareTitle = sh => sh.kind === 'gear' ? `${GRADE_NAME[sh.grade] ?? ''}·${sh.name}${sh.level ? ' +' + sh.level : ''}` : sh.kind === 'recipe' ? `丹方·${sh.name}` : `功法·${sh.name}`;
async function chatPoll() {
  if (!session || !S) return;
  try {
    const r = await req('chat?after=' + CHAT.last);
    CHAT.on = r.on; CHAT.muteUntil = r.muteUntil;
    const gone = new Set(r.removed ?? []); const before = CHAT.msgs.length;
    const have = new Set(CHAT.msgs.map(m => m.id)); r.msgs = r.msgs.filter(m => !have.has(m.id));   // 两次拉取同时发出时不重复加
    CHAT.msgs = [...CHAT.msgs.filter(m => !gone.has(m.id)), ...r.msgs.filter(m => !gone.has(m.id))].slice(-100);
    if (r.msgs.length) { const others = r.msgs.filter(m => !m.mine);
      if (CHAT.ready && !CHAT.open) { CHAT.unread += others.length; if (others.length) chatBubble(others.at(-1)); } CHAT.last = r.msgs.at(-1).id; }
    if (r.msgs.length || CHAT.msgs.length !== before + r.msgs.length) { chatBarUpdate(); CHAT.open?.render(); }
  } catch {}
}
function chatLoop() { clearTimeout(CHAT.timer); CHAT.timer = setTimeout(async () => { if (!document.hidden) await chatPoll(); chatLoop(); }, CHAT.open ? 3000 : 8000); }
// 入口：右上角「天下仙榜」下面的圆形「聊」按钮（那一块没有功能按钮，哪页都不挡东西）；有未读显示红色数字。
// 来新消息时左边弹出一个大字气泡，停 4 秒自动收起，点气泡直接打开聊天窗（Louis 2026-12-01：原来底部横条看不见还挡按钮）
const CHAT_BTN = {x: 1026, y: 322, s: 118};
// ---------- 邮件（Louis 2026-12-01：新手礼包走邮件） ----------
// 「聊」按钮左边一个圆形「信」按钮（正下方会挡灵田的药典和人物页的退出登录）；有没领的邮件时右上角红点。没有任何邮件时不显示
const MAIL_BTN = {x: 896, y: 322, s: 118};
// 公告：聊天按钮下面一个「告」字圆钮；有没看过的新公告时亮红点
const NOTICE_BTN = {x: 1026, y: 452, s: 118}, NOTICE = {list: null, el: null};
const noticeSeen = () => { try { return localStorage.getItem('yimai-notice-seen') ?? ''; } catch { return ''; } };
function noticeBtn() {
  const b = tap(NOTICE_BTN.x, NOTICE_BTN.y, NOTICE_BTN.s, NOTICE_BTN.s, () => openNotices(), {zIndex: 16});
  b.className = 'tap chatbtn'; NOTICE.el = b; noticePaint();
  if (!NOTICE.list) req('notices').then(r => { NOTICE.list = r.list ?? []; noticePaint(); if (NOTICE.list[0] && NOTICE.list[0].id !== noticeSeen()) setTimeout(openNotices, 800); }).catch(() => {});   // 有新公告：上线自动弹一次
  return b;
}
function noticePaint() {
  const b = NOTICE.el; if (!b) return;
  // 翠玉圆框（和「聊」同款）里放卷轴图标，下面一行「公告」小字
  const ring = el('div', 'chatbtn-in', {fontSize: 0}); ring.append(img('icon_manual_page', 14, 12, 64, 69, {objectFit: 'contain'}));
  b.replaceChildren(ring, text('公告', -20, 112, NOTICE_BTN.s + 40, 30, {color: '#f3e2b0', textShadow: '0 1px 3px #000, 0 0 6px #000'}));
  if (NOTICE.list?.[0] && NOTICE.list[0].id !== noticeSeen()) b.append(el('div', 'chatbtn-n t', null, '新'));
}
function openNotices() {
  const list = NOTICE.list ?? [];
  try { if (list[0]) localStorage.setItem('yimai-notice-seen', list[0].id); } catch {}
  noticePaint();
  // 最新一条展开，往期折起来（点标题展开 / 收起）；窗口固定高度，内容多了上下滑
  const sh = sheet(300, 1760, '公 告', '更新内容与通知'), B = sh.body;
  if (!list.length) { B.append(text('暂无公告', 0, 60, 960, 34, {color: '#9aa4ac'})); return; }
  const box = el('div', null, {position: 'relative', width: '960px', paddingBottom: '40px'});
  list.forEach((n, i) => {
    const d = new Date(n.at), date = `${d.getMonth() + 1} 月 ${d.getDate()} 日`;
    // 浅底深字：不用 .t（它带深色描边阴影，浅底上会糊成一团）
    const card = el('div', null, {position: 'relative', margin: '0 0 24px', padding: '24px 36px', borderRadius: '22px', background: i ? '#ece3cb' : '#f7f0dc', border: '3px solid #c9a55a', color: '#2a2216', textAlign: 'left', textShadow: 'none', fontFamily: 'XianSerif,serif', whiteSpace: 'normal', cursor: 'pointer'});
    const head = el('div', null, {display: 'flex', alignItems: 'baseline', gap: '18px'});
    const arrow = el('span', null, {fontSize: '28px', color: '#8a6a30', marginLeft: 'auto'});
    head.append(el('span', null, {fontSize: i ? '34px' : '38px', fontWeight: 700, color: '#6a3e0a'}, n.title), el('span', null, {fontSize: '24px', color: '#8a7a5a'}, date), arrow);
    const bodyEl = el('div', null, {fontSize: '31px', lineHeight: '52px', whiteSpace: 'pre-wrap', color: '#2a2216', marginTop: '14px'}, n.body);
    const set = open => { bodyEl.style.display = open ? '' : 'none'; arrow.textContent = open ? '收起 ▲' : '展开 ▼'; };
    let open = i === 0; set(open);
    card.onclick = e => { e.stopPropagation(); open = !open; set(open); };
    card.append(head, bodyEl); box.append(card);
  });
  if (list.length > 1) box.append(el('div', null, {textAlign: 'center', color: '#9fb3bd', fontSize: '26px', textShadow: 'none'}, '往期公告点标题展开'));
  B.append(box);
}
let mailBtnEl = null;
function mailBtn() {
  if (!(S?.mail ?? []).some(m => !m.claimed)) return (mailBtnEl = null);   // 邮件都领完就不显示（Louis：新手领完礼包信按钮消失）
  const b = tap(MAIL_BTN.x, MAIL_BTN.y, MAIL_BTN.s, MAIL_BTN.s, () => openMail(), {zIndex: 16});
  b.className = 'tap chatbtn'; b.dataset.guide = '邮件'; mailBtnEl = b; mailPaint(b); return b;
}
function mailBtnUpdate() {
  if (!S) return;
  if (!mailBtnEl?.isConnected && (S.mail ?? []).some(m => !m.claimed) && current && SH) { const nb = mailBtn(); if (nb) stage.append(nb); return; }   // 第一次收到邮件时补上按钮
  if (mailBtnEl?.isConnected) mailPaint(mailBtnEl);
}
function mailPaint(b) {
  const n = (S.mail ?? []).filter(m => !m.claimed && !mailGone(m)).length;
  if (!n) { b.remove(); mailBtnEl = null; return; }
  b.replaceChildren(el('div', 'chatbtn-in mailbtn-in t', null, '信'));
  if (n) b.append(el('div', 'chatbtn-n t', null, String(n)));
}
function openMail() {
  const list = S.mail ?? [];
  if (list.length === 1) return openMailOne(list[0]);
  const sh = sheet(700, 1100, '邮件', '系统发来的礼包和补偿');
  list.forEach((m, i) => { const y = i * 170, b = tap(0, y, 960, 150, () => { sh.close(); openMailOne(m); });
    b.append(div(0, 0, 960, 150, {borderRadius: '20px', border: '2px solid rgba(214,180,108,.5)', background: m.claimed ? 'rgba(255,255,255,.03)' : 'rgba(255,214,140,.08)'}),
      text(m.title, 40, 30, 600, 40, {textAlign: 'left', color: m.claimed ? '#9aa8b0' : '#ffe7a8'}, 't'),
      text(m.claimed ? '已领取' : mailGone(m) ? '已过期' : '未领取', 700, 52, 220, 34, {textAlign: 'right', color: m.claimed || mailGone(m) ? '#8a98a0' : '#ff9a7a'}));
    if (m.expires && !m.claimed && !mailGone(m)) b.append(text(mailLeft(m), 40, 92, 600, 28, {textAlign: 'left', color: '#c4d4dc', fontSize: '24px'}));
    sh.body.append(b); });
}
// 有效期：补偿邮件 30 天
const mailGone = m => m.expires && Date.now() > m.expires;
const mailLeft = m => { const d = Math.ceil((m.expires - Date.now()) / 86400e3); return d > 1 ? `还有 ${d} 天过期` : '今天过期'; };
function openMailOne(m) {
  const lines = m.lines ?? [], rows = Math.ceil(lines.length / 2);
  const sh = sheet(Math.max(420, 1150 - rows * 75), 700 + rows * 150, m.title, '来自：' + (m.from ?? '系统'));
  const B = sh.body;
  B.append(text(m.body ?? '', 20, 0, 920, 30, {textAlign: 'left', whiteSpace: 'normal', lineHeight: '46px', color: '#f1ead6'}));
  const y0 = 200;
  lines.forEach((l, i) => { const x = (i % 2) * 480, y = y0 + Math.floor(i / 2) * 150, key = ART[l.icon] ? l.icon : (l.fallback ?? 'icon_ring');
    B.append(div(x, y, 460, 130, {borderRadius: '18px', background: 'rgba(255,255,255,.05)', border: `2px solid ${QCOLOR[l.q ?? 0]}55`}),
      img(key, x + 14, y + 10, 110, 110, {objectFit: 'contain'}),
      text(l.name, x + 136, y + 22, 310, 34, {textAlign: 'left', color: QCOLOR[l.q ?? 0], fontWeight: 700}),
      text('×' + fmtNum(l.n), x + 136, y + 74, 310, 30, {textAlign: 'left', color: '#c4d4dc'})); });
  const by = y0 + rows * 150 + 30;
  if (m.claimed || mailGone(m)) B.append(text(m.claimed ? '已领取' : '已过期', 0, by + 20, 960, 40, {color: '#8a98a0'}));
  else if (m.expires) B.append(text(mailLeft(m), 0, by - 44, 960, 30, {color: '#c4d4dc', fontSize: '26px'}));
  if (!m.claimed && !mailGone(m)) B.append(smallBtn('领取', 330, by, 300, () => run(async () => { const msg = await act('claimMail', {mailId: m.id}); sh.close(); toast(msg); })));
}
function chatBar() {
  if (!CHAT.on) return null;
  const b = tap(CHAT_BTN.x, CHAT_BTN.y, CHAT_BTN.s, CHAT_BTN.s, () => openChat(), {zIndex: 16});
  b.className = 'tap chatbtn';
  CHAT.bar = b; chatBarUpdate(true); return b;
}
function chatBarUpdate(force) {
  const b = CHAT.bar; if (!b || (!force && !b.isConnected)) return;
  b.replaceChildren(el('div', 'chatbtn-in t', null, '聊'));
  if (CHAT.unread) b.append(el('div', 'chatbtn-n t', null, CHAT.unread > 99 ? '99+' : String(CHAT.unread)));
}
function chatBubble(m) {
  if (!CHAT.bar?.isConnected || CHAT.open) return;
  stage.querySelectorAll('.chatbubble').forEach(e => e.remove());
  const txt = `【${m.realmName}】${m.name}：${m.text || ''}${m.share ? ' [' + shareTitle(m.share) + ']' : ''}${m.emoji ? ' [' + (EMOJI_NAMES[m.emoji - 1] ?? '表情') + ']' : ''}`;
  const w = 600, bub = tap((mailBtnEl?.isConnected ? MAIL_BTN.x : CHAT_BTN.x) - w - 14, CHAT_BTN.y + 14, w, 90, () => { bub.remove(); openChat(); }, {zIndex: 17});
  bub.className = 'tap chatbubble';
  bub.append(el('div', 'chatbubble-in', null, txt));
  stage.append(bub);
  setTimeout(() => { bub.classList.add('out'); setTimeout(() => bub.remove(), 400); }, 4000);
}
function shareDetail(sh) {
  const c = shareColor(sh), d = sheet(700, 760, shareTitle(sh), '道友炫耀'), b = d.body;
  const icon = sh.kind === 'gear' ? gearIcon(sh.slot, sh.tier) : sh.kind === 'recipe' ? scrollIcon(recipeOf(sh.id)) : gfIconKey(sh.id);
  const lines = sh.kind === 'gear' ? [...Object.entries(sh.stats ?? {}).filter(([k, v]) => STAT_NAME[k] && v).map(([k, v]) => `${STAT_NAME[k]} ${fmtStat(k, v)}`),
      sh.affixCap ? `词条 +${(sh.affix * 100).toFixed(1)}%` : null, `战力 ${fmtNum(Math.round(sh.power ?? 0))}`]
    : sh.kind === 'recipe' ? [`${sh.band + 1}段 · ${sh.grade} · ${sh.effect}`] : [`${sh.quality}品 · ${sh.type} · ${sh.stat}`, sh.skill ? `技能【${sh.skill}】` : null];
  b.append(img(icon, 380, 0, 200, 200, {objectFit: 'contain'}), text(sh.name, 0, 210, 960, 50, {color: c, fontWeight: 800, textShadow: `0 2px 4px #000, 0 0 18px ${c}`}),
    ...lines.filter(Boolean).map((t, i) => text(t, 0, 280 + i * 46, 960, 32, {color: '#cfe0d0'})));
}
function sharePicker(done) {
  const st = S.storage ?? {}, list = [
    ...(st.equipment ?? []).filter(e => e.slot).sort((a, b) => (b.power ?? 0) - (a.power ?? 0)).map(e => ({share: {kind: 'gear', id: e.id}, icon: gearIcon(e.slot, e.tier), name: e.name, c: QCOLOR[e.grade], sub: `${e.tier}阶${GRADE_NAME[e.grade]}${e.worn ? ' · 穿戴中' : ''}`})),
    ...(S.unlockedRecipes ?? []).map(id => ({id, r: recipeOf(id)})).filter(x => x.r).sort((a, b) => b.r.band - a.r.band).map(({id, r}) => ({share: {kind: 'recipe', id}, icon: scrollIcon(r), name: r.name, c: QCOLOR[qOfPill(r.grade)], sub: `丹方 · ${r.grade}`})),
    ...Object.keys(S.ownedManuals ?? {}).map(id => ({id, m: gfOf(id) ?? {}})).map(({id, m}) => ({share: {kind: 'gongfa', id}, icon: gfIconKey(id), name: m.name ?? id, c: QCOLOR[qOfGf(m.quality)], sub: `功法 · ${m.quality ?? ''}品`}))];
  const sh = sheet(300, 1800, '炫耀', '挑一件发到世界频道，别人能点开看属性');
  if (!list.length) sh.body.append(text('储物戒里还没有能炫耀的东西', 0, 60, 960, 34, {color: '#a9c0d6'}));
  list.forEach((it, i) => { const x = (i % 4) * 240, y = Math.floor(i / 4) * 250, c = tap(x, y, 220, 240, () => { sh.close(); done(it.share); });
    c.append(img('item_slot', 10, 0, 200, 200 * ASP.item_slot), img(it.icon, 40, 24, 140, 140, {objectFit: 'contain'}),
      text(it.name, -10, 186, 240, 28, {color: it.c, fontWeight: 700, whiteSpace: 'nowrap', overflow: 'hidden'}), text(it.sub, -10, 216, 240, 22, {color: '#a9c0d6'}));
    sh.body.append(c); });
  sh.body.append(div(0, Math.ceil(list.length / 4) * 250 + 20, 10, 10));
}
function emojiPicker(done) {
  const sh = sheet(700, 1240, '表情', '点一个直接发到世界频道');
  EMOJI_NAMES.forEach((nm, i) => { const x = (i % 4) * 240, y = Math.floor(i / 4) * 230, c = tap(x, y, 230, 220, () => { sh.close(); done(i + 1); });
    c.append(div(0, 0, 230, 220, {borderRadius: '20px', background: 'rgba(255,255,255,.06)', border: '1px solid rgba(255,220,140,.25)'}),
      img(emojiKey(i + 1), 8, 10, 214, 200, {objectFit: 'contain'})); sh.body.append(c); });
}
// ======================================================================
// 天下仙榜：境界榜 / 灵石榜 / 秘境榜（秘境开放后接上）。前 50 名，自己的名次固定在底部
// ======================================================================
const RANK_TABS = [['realm', '境界榜'], ['power', '战力榜'], ['stones', '灵石榜'], ['secret', '秘境榜']];
// 每周称号的颜色：榜首金、前三紫
const TITLE_TOP = ['仙道魁首', '灵石首富', '战力无双'];
const titleTag = t => el('span', null, {display: 'inline-block', marginRight: '10px', padding: '0 12px', borderRadius: '8px', fontSize: '0.72em', lineHeight: '1.5em', verticalAlign: 'middle',
  color: TITLE_TOP.includes(t) ? '#3a2406' : '#fff', background: TITLE_TOP.includes(t) ? 'linear-gradient(90deg,#ffe9a0,#e2b13c)' : 'linear-gradient(90deg,#b07cff,#7a3fd0)', fontWeight: 800}, t);
const MEDAL = ['linear-gradient(145deg,#fff3b0,#e2b13c 45%,#9a6a12)', 'linear-gradient(145deg,#ffffff,#c9d2dc 45%,#7d8894)', 'linear-gradient(145deg,#ffd9b0,#c9803e 45%,#7a4416)'];
const rankBadge = n => n <= 3
  ? (ART['rank_medal_' + n] ? img('rank_medal_' + n, 0, 0, 96, 96, {objectFit: 'contain'})
    : el('div', 'abs t', {left: '8px', top: '8px', width: '80px', height: '80px', lineHeight: '80px', borderRadius: '50%', background: MEDAL[n - 1], color: '#3a2406',
        fontSize: '40px', fontWeight: 900, textAlign: 'center', boxShadow: '0 0 18px rgba(255,210,120,.55), inset 0 2px 4px rgba(255,255,255,.7)'}, String(n)))
  : el('div', 'abs t', {left: '0', top: '18px', width: '96px', height: '60px', lineHeight: '60px', textAlign: 'center', fontSize: '38px', color: '#cfe0d0', fontWeight: 700}, String(n));
function rankRow(p, board, y, mine) {
  const r = div(0, y, 960, 112, {borderRadius: '18px', background: mine ? 'linear-gradient(90deg, rgba(120,90,20,.55), rgba(60,40,10,.35))' : p.rank <= 3 ? 'rgba(255,220,140,.10)' : 'rgba(255,255,255,.05)',
    border: mine ? '2px solid #e8c56a' : '1px solid rgba(255,220,140,.18)', boxShadow: mine ? '0 0 20px rgba(232,197,106,.35)' : 'none'});
  if (ART.rank_row && !mine) r.append(img('rank_row', 0, 0, 960, 112));
  const badge = div(18, 8, 96, 96); badge.append(rankBadge(p.rank)); r.append(badge);
  const nm = text('', 140, 18, 500, 44, {textAlign: 'left', color: realmColor(p.realm), fontWeight: 800, fontSize: '40px', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis'});
  (p.titles ?? []).slice(0, 2).forEach(t => nm.append(titleTag(t))); nm.append(p.name + (p.me ? '（我）' : ''));
  r.append(nm,
    text(board === 'stones' ? `${p.realmName}${p.layer}层` : `修为 ${fmtNum(p.xp ?? 0)}`, 140, 66, 460, 30, {textAlign: 'left', color: '#9fb3bd', fontSize: '28px'}),
    board === 'stones' ? text(fmtNum(p.stones), 520, 34, 340, 46, {textAlign: 'right', color: '#ffe08a', fontSize: '42px', fontWeight: 800})
      : board === 'power' ? text('战力 ' + fmtNum(p.power), 560, 34, 370, 46, {textAlign: 'right', color: '#ffb86a', fontSize: '40px', fontWeight: 800})
      : text(`${p.realmName} · ${p.layer}层`, 560, 34, 370, 46, {textAlign: 'right', color: realmColor(p.realm), fontSize: '38px', fontWeight: 800}));
  if (board === 'stones') r.append(img('icon_stone', 874, 28, 58));
  if (p.pub && !p.me) { r.style.cursor = 'pointer'; r.onclick = () => nameCard(p); }   // 点仙榜上的道友：加好友 / 拜访
  return r;
}
function openRank(tab = 'realm') {
  const sh = sheet(150, 2180, '天下仙榜', '前 50 名 · 每分钟刷新 · 每周一 0 点按榜发称号'), b = sh.body;
  b.style.height = '1880px'; b.style.overflow = 'hidden';
  const tw = 960 / RANK_TABS.length;
  RANK_TABS.forEach(([k, nm], i) => { const on = k === tab, w = on ? tw : tw - 16, h = w * ASP[on ? 'tab_on' : 'tab_off'];
    const t = tap(i * tw, 0, tw, 110, () => { sh.close(); openRank(k); });
    t.append(img(on ? 'tab_on' : 'tab_off', (tw - w) / 2, 110 - h, w, h), text(nm, 0, 110 - h / 2 - 22, tw, 40, {fontSize: on ? '42px' : '38px', color: on ? '#fff3c8' : '#cfe0d0', fontWeight: on ? 800 : 400}));
    b.append(t); });
  const box = el('div', 'scroll', {left: '0px', top: '130px', width: '960px', height: '1540px'}); b.append(box);
  if (tab === 'secret') { box.append(text('秘境尚未开放', 0, 380, 960, 60, {fontSize: '50px', color: '#e6d6a8', fontWeight: 700}),
    text('开放后按通关的最高层数排名，敬请期待', 0, 470, 960, 36, {color: '#9fb3bd'})); return; }
  box.append(text('正在读取……', 0, 300, 960, 40, {color: '#9fb3bd'}));
  req('leaderboard?board=' + tab).then(v => {
    box.replaceChildren();
    if (!v.top.length) return box.append(text('还没有人上榜', 0, 300, 960, 40, {color: '#9fb3bd'}));
    v.top.forEach((p, i) => box.append(rankRow(p, tab, i * 126, p.me)));
    box.append(div(0, v.top.length * 126, 10, 20));
    const me = v.me;
    b.append(me ? rankRow(me, tab, 1690, true) : text('你还没上榜', 0, 1710, 960, 40, {color: '#9fb3bd'}),
      text(`共 ${v.total} 位道友上榜`, 0, 1812, 960, 28, {color: '#7f8f98', fontSize: '26px'}));
  }).catch(e => { box.replaceChildren(text(e.message, 0, 300, 960, 40, {color: '#ff8a7a'})); });
}
function openChat() {
  CHAT.unread = 0; chatBarUpdate();
  const sh = sheet(260, 1900, '世界频道', '文明论道 · 练气二层以上可发言 · 每条 60 字内 · 5 秒一条');
  sh.body.style.height = '1500px'; mountChat(sh.body);
}
// 世界频道面板：放进任意 960 × 1500 的容器（世界频道弹窗、传音页「世界」页签共用）
function mountChat(B) {
  const box = el('div', 'scroll', {left: '0px', top: '0px', width: '960px', height: '1350px'}); B.append(box);
  const input = el('input', 'chatinput', {}); input.maxLength = 60; const canTalk = (S.realm ?? 0) > 0 || (S.layer ?? 1) >= 2; input.placeholder = canTalk ? '说点什么…' : '练气二层以上才能发言'; input.disabled = !canTalk; input.enterKeyHint = 'send';
  const send = async (share, emoji) => {
    if (!((S.realm ?? 0) > 0 || (S.layer ?? 1) >= 2)) return toast('练气二层以上才能在世界频道发言');
    if (CHAT.muteUntil > Date.now()) return toast('你被禁言了');
    const t = emoji ? '' : input.value.trim(); if (!t && !share && !emoji) return;
    try { await req('chat-send', {text: t, ...(share ? {share} : {}), ...(emoji ? {emoji} : {})}); if (!emoji) input.value = ''; await chatPoll(); } catch (e) { toast(e.message); }
  };
  input.onkeydown = e => { if (e.key === 'Enter') send(); };
  B.append(input, smallBtn('表 情', 490, 1380, 150, () => emojiPicker(n => send(null, n))), smallBtn('发 送', 650, 1380, 150, () => send()), smallBtn('炫 耀', 810, 1380, 150, () => sharePicker(share => send(share))));
  const render = () => {
    const atBottom = box.scrollHeight - box.scrollTop - box.clientHeight < 80;
    box.replaceChildren();
    if (!CHAT.on) return box.append(text('世界频道已关闭', 0, 300, 960, 40, {color: '#a9c0d6'}));
    if (!CHAT.msgs.length) box.append(text('还没有人说话，来当第一个吧', 0, 300, 960, 36, {color: '#a9c0d6'}));
    for (const m of CHAT.msgs) {
      const row = el('div', null, {position: 'relative', padding: '14px 10px 16px', borderBottom: '1px solid rgba(255,220,140,.12)'});
      row.append(el('div', null, {fontSize: '28px', color: '#9fb3bd', lineHeight: '40px'}),
        el('div', null, {fontSize: '34px', lineHeight: '48px', color: '#efe8d6', wordBreak: 'break-all'}));
      const [head, body] = row.children;
      if (m.title) head.append(titleTag(m.title));
      const who = el('span', null, {color: realmColor(m.realm), fontWeight: 700, cursor: m.pub && !m.mine ? 'pointer' : 'default'}, `【${m.realmName}】${m.name}`);
      if (m.pub && !m.mine) who.onclick = e => { e.stopPropagation(); nameCard({pub: m.pub, name: m.name, realm: m.realm, realmName: m.realmName}); };
      head.append(who, el('span', null, {marginLeft: '14px'}, hhmm(m.at)));
      if (m.mine) head.children[m.title ? 1 : 0].style.textShadow = '0 0 10px rgba(255,220,140,.6)';
      if (m.text) body.append(el('span', null, {}, m.text));
      if (m.emoji && ART[emojiKey(m.emoji)]) { const e = new Image(); e.src = ART[emojiKey(m.emoji)].src; e.alt = EMOJI_NAMES[m.emoji - 1] ?? '';
        Object.assign(e.style, {position: 'static', display: 'block', width: '300px', height: 'auto', marginTop: '6px', filter: 'drop-shadow(0 4px 10px rgba(0,0,0,.5))'}); body.append(e); }
      if (m.share) { const c = shareColor(m.share), chip = el('span', null, {display: 'inline-block', marginLeft: m.text ? '12px' : '0', padding: '0 18px', borderRadius: '24px',
          border: `2px solid ${c}`, color: c, fontWeight: 700, background: 'rgba(0,0,0,.35)', boxShadow: `0 0 12px ${c}66`, cursor: 'pointer'}, `「${shareTitle(m.share)}」`);
        chip.onclick = e => { e.stopPropagation(); shareDetail(m.share); }; body.append(chip); }
      box.append(row);
    }
    if (atBottom || !render.done) box.scrollTop = box.scrollHeight; render.done = true;
  };
  const closeIt = () => { CHAT.open = null; chatLoop(); };
  const mo = new MutationObserver(() => { if (!B.isConnected) { mo.disconnect(); closeIt(); } }); mo.observe(stage, {childList: true, subtree: true});
  CHAT.open = {render}; render(); chatPoll(); chatLoop();
}
// ---------- 传音（社交）：世界 / 宗门 / 组队 / 好友（social.mjs，w10）----------
const SOC = {tab: 0, data: null, timer: null};
async function socLoad() { try { SOC.data = await req('social'); } catch (e) { toast(e.message); } return SOC.data; }
// 名片：世界频道点名字、仙榜点一行都弹这个
async function nameCard(p) {
  if (!SOC.data) await socLoad();
  const sh = sheet(760, 760, p.name, `${p.realmName ?? ''}${p.layer ? ' · ' + p.layer + '层' : ''}`);
  const fr = SOC.data?.friends?.some(f => f.pub === p.pub), asked = SOC.data?.outgoing?.includes(p.pub);
  sh.body.append(smallBtn('拜访洞府', 60, 80, 400, () => { sh.close(); openVisit(p.pub); }),
    fr ? smallBtn('私 聊', 500, 80, 400, () => { sh.close(); openDm(p); })
      : smallBtn(asked ? '已申请' : '加好友', 500, 80, 400, () => run(async () => { const r = await req('social-add', {pub: p.pub}); SOC.data = r; toast(r.message); sh.close(); }), asked),
    text('拜访可以帮忙浇灌，也可以顺手摘点成熟的灵草', 0, 230, 960, 30, {color: '#a9c0d6', fontSize: '26px'}));
}
// 私聊
function openDm(f) {
  const sh = sheet(260, 1900, '私聊 · ' + f.name, `${f.realmName ?? ''} · ${f.online ? '在线' : '离线'}`);
  sh.body.style.height = '1500px';
  const box = el('div', 'scroll', {left: '0px', top: '0px', width: '960px', height: '1350px'}), input = el('input', 'chatinput', {});
  input.maxLength = 60; input.placeholder = '说点什么…'; input.enterKeyHint = 'send';
  let msgs = [], last = 0, timer;
  const render = () => { box.replaceChildren(); if (!msgs.length) box.append(text('还没有聊过，打个招呼吧', 0, 300, 960, 36, {color: '#a9c0d6'}));
    for (const m of msgs) { const row = el('div', null, {position: 'relative', padding: '12px 10px', textAlign: m.mine ? 'right' : 'left'});
      row.append(el('div', null, {fontSize: '26px', color: '#9fb3bd'}, (m.mine ? '我' : f.name) + ' · ' + hhmm(m.at)),
        el('div', null, {display: 'inline-block', maxWidth: '760px', fontSize: '34px', lineHeight: '46px', padding: '10px 22px', borderRadius: '22px', wordBreak: 'break-all', textAlign: 'left',
          color: '#efe8d6', background: m.mine ? 'rgba(60,120,100,.65)' : 'rgba(10,30,40,.7)', border: '1px solid rgba(201,165,90,.45)'}, m.text));
      box.append(row); }
    box.scrollTop = box.scrollHeight; };
  const poll = async () => { if (!sh.mask.isConnected) return clearTimeout(timer); try { const r = await req(`dm?pub=${f.pub}&after=${last}`); if (r.msgs.length) { msgs.push(...r.msgs); last = msgs[msgs.length - 1].id; render(); } } catch {} timer = setTimeout(poll, 3000); };
  const send = async () => { const t = input.value.trim(); if (!t) return; try { await req('dm-send', {pub: f.pub, text: t}); input.value = ''; clearTimeout(timer); poll(); } catch (e) { toast(e.message); } };
  input.onkeydown = e => { if (e.key === 'Enter') send(); };
  sh.body.append(box, input, smallBtn('发 送', 810, 1380, 150, send)); render(); poll();
}
// 拜访洞府：看对方灵田，可以浇灌、偷菜（w10）
async function openVisit(pub) {
  let V; try { V = await req('visit?pub=' + pub); } catch (e) { return toast(e.message); }
  const sh = sheet(300, 1800, `拜访 · ${V.name}的洞府`, `${V.realmName} · ${V.layer}层 · ${V.online ? '在线' : '离线'}`);
  const render = () => { sh.body.replaceChildren(); const B = sh.body, t0 = Date.now();
    B.append(text(`今天还能摘 ${V.stealLeft} 次 · 成熟满 1 小时可摘，每块地每轮只能被摘 1 次，万年灵草摘不了`, 0, 0, 960, 28, {color: '#ffe7a8', fontSize: '25px'}),
      text('浇灌：帮对方缩短生长时间，每块地每轮最多 5 次', 0, 40, 960, 26, {color: '#a9c0d6', fontSize: '24px'}));
    const plots = V.plots.map((p, i) => [p, i]).filter(([p]) => p);
    if (!plots.length) B.append(text('灵田里空空的，什么也没种', 0, 300, 960, 36, {color: '#a9c0d6'}));
    plots.forEach(([p, i], k) => { const y = 100 + k * 170, yr = p.year >= 10000 ? '万年' : p.year >= 1000 ? '千年' : '百年';
      B.append(div(0, y, 960, 150, {borderRadius: '16px', background: 'rgba(20,60,70,.45)', border: '1px solid rgba(201,165,90,.5)'}),
        img(ART.stage_seedling ? 'stage_seedling' : 'icon_seed_bag', 20, y + 15, 120, 120, {objectFit: 'contain'}),
        text(`${yr}${p.herbName}`, 160, y + 18, 480, 40, {textAlign: 'left'}, 't gold'),
        text(p.ripe ? (p.stolen ? '已成熟 · 这一轮已被摘过' : p.protectUntil ? `已成熟 · ${fmtTime(p.protectUntil - t0)} 后可摘` : '已成熟') : `还要 ${fmtTime(p.readyAt - t0)} · 已浇灌 ${p.water}/5`, 160, y + 80, 520, 30, {textAlign: 'left', color: p.ripe ? '#8fe0a0' : '#c4d4dc', fontSize: '26px'}));
      const go = kind => run(async () => { const r = await req('visit-act', {pub, index: i, kind}); V = r; toast(r.message); fxBurst(kind === 'steal' ? 'fx_upgrade' : 'fx_upgrade'); render(); refresh(); });
      if (p.canSteal) B.append(smallBtn('摘 取', 720, y + 40, 220, () => go('steal'), V.stealLeft <= 0));
      else if (p.canWater) B.append(smallBtn('浇 灌', 720, y + 40, 220, () => go('water'))); });
  };
  render();
}
SCREENS.social = {
  seal: '传音',
  build() {
    stage.append(img('bg_sky', 0, 0, W, H), div(0, 480, W, 1580, {background: 'linear-gradient(rgba(8,28,36,.2), rgba(8,28,36,.85) 180px)'}));
    const tabs = ['世界', '宗门', '组队', '好友'];
    this.tabEls = tabs.map((n, i) => { const c = tap(105 + i * 218, 520, 206, 76, () => { SOC.tab = i; this.key = ''; this.update(); }); stage.append(c); return c; });
    this.body = div(105, 620, 960, 1500); stage.append(this.body);
    clearInterval(SOC.timer); SOC.timer = setInterval(() => { if (current !== SCREENS.social) return clearInterval(SOC.timer); if (SOC.tab === 3 && !document.hidden) socLoad().then(() => { this.key = ''; this.update(); }); }, 20000);
    socLoad().then(() => { this.key = ''; this.update(); });
  },
  update() {
    const D = SOC.data, k = SOC.tab + '|' + JSON.stringify(D ?? null);
    if (k === this.key) return; this.key = k;
    this.tabEls.forEach((c, i) => { const on = i === SOC.tab; c.replaceChildren(div(0, 0, 206, 76, {borderRadius: '38px', background: on ? 'linear-gradient(#f3d58a,#b8873a)' : 'rgba(10,30,40,.7)', border: '2px solid #c9a55a'}),
      text(['世界', '宗门', '组队', '好友'][i], 0, 18, 206, 36, {color: on ? '#3a2208' : '#e6efe2', fontWeight: on ? 800 : 400}));
      if (i === 3 && D?.unread) c.append(img('notify_dot', 172, -8, 40, 40)); });
    const B = this.body;
    if (SOC.tab === 0) { if (!B.dataset.world) { B.replaceChildren(); B.dataset.world = '1'; mountChat(B); } return; }
    B.dataset.world = ''; B.replaceChildren();
    if (SOC.tab === 1 || SOC.tab === 2) {
      const [t, d1, d2] = SOC.tab === 1 ? ['宗门频道', '宗门即将开放', '开放后，这里是同门道友的专属频道：宗门公告置顶，成员在线一目了然。'] : ['组队频道', '组队即将开放', '开放后可以在这里招募队友、一起闯历练，队伍成员在这里聊天。'];
      B.append(div(60, 200, 840, 620, {borderRadius: '30px', background: 'rgba(10,30,40,.7)', border: '2px solid rgba(201,165,90,.6)'}),
        img('nav_chat', 400, 250, 160, 160 * (ASP.nav_chat ?? 1)), text(t, 60, 470, 840, 50, {}, 't gold'), text(d1, 60, 550, 840, 40, {color: '#ffe7a8'}),
        text(d2, 120, 620, 720, 120, {color: '#a9c0d6', whiteSpace: 'normal', lineHeight: '46px', fontSize: '30px'}));
      return;
    }
    // 好友
    if (!D) return B.append(text('正在读取……', 0, 300, 960, 40, {color: '#9fb3bd'}));
    const list = el('div', 'scroll', {left: '0px', top: '0px', width: '960px', height: '1420px'}); B.append(list);
    let y = 0;
    list.append(text(`我的编号：${D.me}（发给朋友；仙榜、世界频道点名字也能加）`, 0, y, 820, 28, {textAlign: 'left', color: '#a9c0d6', fontSize: '24px'})); y += 50;
    const addBox = el('input', 'chatinput', {left: '0px', top: y + 'px', width: '620px'}); addBox.placeholder = '输入道友编号加好友'; addBox.maxLength = 12;
    list.append(addBox, smallBtn('加好友', 660, y - 6, 300, () => run(async () => { const r = await req('social-add', {pub: addBox.value.trim().toLowerCase()}); SOC.data = r; toast(r.message); this.key = ''; this.update(); }))); y += 110;
    const head = t => { list.append(text(t, 0, y, 960, 34, {textAlign: 'left', color: '#ffe7a8'}, 't')); y += 56; };
    if (D.incoming.length) { head(`好友申请（${D.incoming.length}）`);
      for (const f of D.incoming) { list.append(div(0, y, 960, 110, {borderRadius: '14px', background: 'rgba(60,50,20,.5)', border: '1px solid rgba(201,165,90,.5)'}),
          text(`【${f.realmName}】${f.name}`, 30, y + 34, 500, 40, {textAlign: 'left', color: realmColor(f.realm)}),
          smallBtn('同 意', 560, y + 16, 180, () => run(async () => { const r = await req('social-add', {pub: f.pub}); SOC.data = r; toast(r.message); this.key = ''; this.update(); })),
          smallBtn('拒 绝', 760, y + 16, 180, () => run(async () => { const r = await req('social-del', {pub: f.pub}); SOC.data = r; this.key = ''; this.update(); }))); y += 126; } }
    head(`好友（${D.friends.length}/50）· 今天还能摘 ${D.stealLeft} 次`);
    if (!D.friends.length) { list.append(text('还没有好友。在世界频道或仙榜点道友名字就能加', 0, y, 960, 30, {color: '#9fb3bd', fontSize: '26px'})); y += 70; }
    for (const f of D.friends) {
      list.append(div(0, y, 960, 130, {borderRadius: '14px', background: 'rgba(20,60,70,.45)', border: '1px solid rgba(201,165,90,.5)'}),
        div(30, y + 50, 22, 22, {borderRadius: '11px', background: f.online ? '#5fe08a' : '#5a6a70'}),
        text(`【${f.realmName}】${f.name}`, 70, y + 22, 520, 40, {textAlign: 'left', color: realmColor(f.realm), whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis'}),
        text(`${f.layer}层 · ${f.online ? '在线' : '离线'}`, 70, y + 76, 400, 28, {textAlign: 'left', color: '#9fb3bd', fontSize: '24px'}));
      const dm = smallBtn('私 聊', 560, y + 26, 180, () => { f.unread = 0; openDm(f); }); if (f.unread) dm.append(img('notify_dot', 140, -10, 40, 40));
      list.append(dm, smallBtn('拜 访', 760, y + 26, 180, () => openVisit(f.pub))); y += 146;
    }
    if (D.visits.length) { head('来访记录');
      for (const v of D.visits.slice(0, 15)) { list.append(text(`${hhmm(v.at)}　${v.name} ${v.kind === 'steal' ? `摘走了你的${v.herb} ×${v.n}` : v.kind === 'water' ? '帮你浇了灵田' : '和你结为好友'}`, 0, y, 960, 30,
        {textAlign: 'left', color: v.kind === 'steal' ? '#ffb0a0' : '#c4d4dc', fontSize: '26px'})); y += 46; } }
    list.append(div(0, y + 40, 10, 10));
  },
};
// 储物戒里东西的总数，用来给人物页的入口亮红点
const ringCount = () => { const L = S?.loot ?? {}, st = S?.storage ?? {};
  return newRecipes().length + newGongfa().length + (st.equipment ?? []).filter(e => !e.worn).length + (L.gear?.length ?? 0) + (st.stacks ?? []).reduce((t, x) => t + x.quantity, 0)
    + (L.enhanceStones ?? 0) + (L.manualPages ?? 0) + Object.values(L.materials ?? {}).reduce((t, n) => t + n, 0) + Object.values(L.fragments ?? {}).reduce((t, n) => t + n, 0); };
SCREENS.ring = {
  seal: '储物', back: 'profile', cat: 0, sel: null,
  CATS: ['装备', '材料', '灵草', '丹药', '种子', '丹方', '功法'],
  items() {
    const L = S.loot ?? {};
    if (this.cat === 0) {
      const own = (S.storage?.equipment ?? []).filter(e => !e.worn && e.slot).map(e => ({key: e.id, n: 1, name: e.name, icon: gearIcon(e.slot, e.tier), grade: e.grade, q: e.grade,
        title: e.name, sub: `${e.tier}阶 · ${GRADE_NAME[e.grade] ?? ''} · ${STAT_NAME[MAIN_KEY[e.slot]]} ${fmtStat(MAIN_KEY[e.slot], e.stats?.[MAIN_KEY[e.slot]] ?? 0)}`,
        desc: (e.affixCap ? `词条 +${(e.affix * 100).toFixed(1)}%，` : '') + `穿上加${STAT_NAME[MAIN_KEY[e.slot]]}；用不上可以回收换洗练石`,
        need: !e.wearable ? `境界达到「${REALMS[(e.tier - 1) * 3] ?? ''}」才能穿` : e.downgrade ? '比身上的低阶，不能换下去' : e.swapDebt ? `换上要补差价 ${fmtNum(e.swapDebt)} 灵石（记账）` : '',
        better: (() => { const w = (S.storage?.equipment ?? []).find(x => x.worn && x.slot === e.slot), k = MAIN_KEY[e.slot]; return e.wearable && !e.downgrade && (e.stats?.[k] ?? 0) > (w?.stats?.[k] ?? 0); })(),
        gear: e, go: ['对比 / 换上', () => gearCompare(e, () => { this.key = ''; this.update(); })]}));
      const pend = {}; for (const g of L.gear ?? []) { const k = `${g.slot}-${g.tier}-${g.grade}`; pend[k] = (pend[k] ?? 0) + 1; }
      return [...own, ...Object.entries(pend).map(([k, n]) => { const [slot, tier, grade] = k.split('-'); return {key: 'p' + k, n, icon: gearIcon(slot, +tier), grade: +grade, q: +grade,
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
      return {key: k, n, name, icon: herbKeyOf(h?.herb_id ?? h?.id), tag: YEAR_NAME[year] ?? year + '年', tagColor: YEAR_COLOR[year], year, q: qOfHerb(quality),
        title: `${YEAR_NAME[year] ?? year + '年'}${name}`, sub: `${quality}品 · ${h?.element ?? ''} · ${h ? h.band + 1 + '段' : ''}`,
        desc: h?.main_use ?? '', need: (() => { const rs = CAT.recipes.filter(r => (r.ingredients ?? []).some(x => (x.herb_name ?? x.name) === name)).map(r => r.name); return rs.length ? '可炼：' + rs.slice(0, 6).join('、') + (rs.length > 6 ? ` 等 ${rs.length} 种` : '') : ''; })(),
        go: ['去丹房', () => show('alchemy')]}; })
      .sort((a, b) => a.name.localeCompare(b.name, 'zh') || b.year - a.year);
    if (this.cat === 3) return Object.entries(S.pills ?? {}).filter(([, n]) => n > 0).map(([id, n]) => {
      const p = pillOf(id), use = ['cultivation', 'recovery', 'insight'].includes(p?.kind);
      return {key: id, n, name: p?.name ?? id, icon: iconOfPill(id), q: qOfPill(p?.grade), title: p?.name ?? id, sub: `${p?.grade ?? ''} · ${PILL_USE[p?.kind] ?? '仅供收藏'}`,
        desc: shortEffect(p?.pill_effect), need: ['breakthrough', 'realm'].includes(p?.kind) ? '在修炼页点「突破」时选择服用' : p?.kind === 'recovery' && S.qi >= S.qiMax ? '灵气已满时不能服' : '',
        go: use ? ['服 用', () => run(async () => { toast(await act('usePill', {pillId: id})); })] : ['breakthrough', 'realm'].includes(p?.kind) ? ['去修炼', () => show('cultivate')] : null}; });
    if (this.cat === 5) { const own = new Set(S.unlockedRecipes ?? []);
      return Object.entries(S.recipeScrolls ?? {}).filter(([, n]) => n > 0).map(([id, n]) => ({id, n, r: recipeOf(id)})).filter(x => x.r)
        .sort((a, b) => own.has(a.id) - own.has(b.id) || b.r.band - a.r.band || qOfPill(b.r.grade) - qOfPill(a.r.grade))
        .map(({id, n, r}) => ({key: 'r' + id, n, name: r.name, icon: scrollIcon(r), q: qOfPill(r.grade), recipe: id, tag: own.has(id) ? null : '新',
          title: r.name, sub: `丹方 · ${r.band + 1}段 · ${r.grade} · ${own.has(id) ? '已学会，可分解' : '未参悟'}`,
          desc: own.has(id) ? `分解每张炼丹进度 +${decomposeH(r)} 小时` : '点「使用」学会，收入丹方册',
          open: () => recipeSheet(id), go: own.has(id) ? ['分 解', () => recipeSheet(id)] : ['使 用', () => recipeSheet(id)]})); }
    if (this.cat === 6) { const fresh = new Set(newGongfa());
      return Object.entries(S.ownedManuals ?? {}).map(([id, xp]) => ({id, xp, m: gfOf(id) ?? {}})).sort((a, b) => fresh.has(b.id) - fresh.has(a.id) || qOfGf(b.m.quality) - qOfGf(a.m.quality))
        .map(({id, xp, m}) => { const max = m.exp_table?.total_exp_to_max ?? m.maxXp ?? 1;
          return {key: 'g' + id, n: 1, name: m.name ?? id, icon: gfIconKey(id), q: qOfGf(m.quality), gongfa: id, tag: fresh.has(id) ? '新' : null, tagColor: '#ff6a5a',
            title: m.name ?? id, sub: `功法 · ${m.quality ?? ''}品 · ${m.type ?? ''} · ${m.main_stat ?? ''} · 参悟 ${Math.floor(Math.min(1, xp / max) * 100)}%`,
            desc: m.skill?.skill_name ? `技能【${m.skill.skill_name}】历练中施展` : '修炼时自动参悟，加成修为', go: ['看功法', () => show('gongfa')]}; }); }
    return Object.entries(S.seeds ?? {}).filter(([, n]) => n > 0).flatMap(([t, n]) => {
      const bag = Object.entries(S.seedNames?.[t] ?? {}).filter(([, c]) => c > 0), named = bag.reduce((a, [, c]) => a + c, 0);
      const herb = id => CAT.herbs.find(h => h.id === id) ?? {id, name: id};
      return [...bag.map(([id, c]) => ({key: t + ':' + id, n: c, name: herb(id).name + '种子', icon: herbKeyOf(id), title: `${herb(id).name}种子`,
          sub: `${t}段 · 长成百年、千年还是万年看气运`, desc: herb(id).main_use ? '用途：' + herb(id).main_use : `可种出${t}段灵草`, go: ['去灵田', () => show('field')]})),
        ...(n > named ? [{key: t + ':?', n: n - named, name: `${t}段种子`, icon: 'stage_seed', title: `${t}段灵草种子（未开袋）`, sub: '下次操作时开袋，随机是哪种灵草', desc: `可种出${t}段灵草`, go: ['去灵田', () => show('field')]}] : [])];
    });
  },
  // Louis 12-02：去掉底部大详情框；格子一行 5 个铺满；点任何物品弹一个小玉简窗：介绍、用途、需求、按钮
  build() {
    try { localStorage.setItem('yimai-ring-seen', String(ringCount())); } catch {}
    stage.append(img('bg_sky', 0, 0, W, H), img('bg_ring', 0, 480, W, null, {maskImage: 'linear-gradient(transparent, #000 220px)', WebkitMaskImage: 'linear-gradient(transparent, #000 220px)'}),
      div(30, 740, W - 60, 1400, {borderRadius: '28px', background: 'linear-gradient(rgba(6,20,26,.78),rgba(6,20,26,.62))', border: '2px solid rgba(214,180,108,.55)'}));
    this.tabRow = div(30, 640, W - 60, 90); stage.append(this.tabRow);
    this.grid = el('div', 'scroll', {left: '55px', top: '765px', width: (W - 110) + 'px', height: '1360px'});
    stage.append(this.grid);
  },
  counts() { const c = this.cat, out = this.CATS.map((_, i) => { this.cat = i; try { return this.items().length; } catch { return 0; } }); this.cat = c; return out; },
  update() {
    if (!this.grid) return;
    const items = this.items(), cnt = this.counts(), key = items.map(x => x.key + x.n).join() + this.cat + cnt.join();
    if (key === this.key) return; this.key = key;
    // 页签：玉牌按钮 + 数量
    const tw = (W - 60) / this.CATS.length;
    this.tabRow.replaceChildren(...this.CATS.map((n, i) => { const on = i === this.cat, t = tap(i * tw + 4, 0, tw - 8, 80, () => { this.cat = i; this.update(); });
      t.append(div(0, 0, tw - 8, 80, {borderRadius: '16px', background: on ? 'linear-gradient(#f6dc94,#c08c3a)' : 'linear-gradient(#1e4a46,#0e2a2c)', border: `2px solid ${on ? '#fff0b8' : '#8a7340'}`}),
        text(n, 0, 8, tw - 8, 34, {fontSize: '30px', color: on ? '#3a2208' : '#e6efe2', fontWeight: on ? 700 : 400}),
        text(String(cnt[i]), 0, 44, tw - 8, 26, {fontSize: '22px', color: on ? '#5a3a10' : '#9fb8b0'}));
      return t; }));
    const cols = 5, cs = 192, gap = (W - 110 - cols * cs) / (cols - 1), rh = cs + 64;
    this.grid.replaceChildren();
    if (!items.length) { this.grid.append(text({0: '历练会掉落装备', 1: '历练会掉落强化石、残页、妖材', 2: '灵田收获的灵草放在这里', 3: '丹房炼出的丹药放在这里', 4: '历练、坊市、门庭派遣可得种子', 5: '历练会掉落丹方', 6: '残页合成功法后在这里'}[this.cat] ?? '', 0, 300, W - 110, 36, {color: '#a9c0d6'}),
      text(`还没有${this.CATS[this.cat]}`, 0, 230, W - 110, 44, {}, 't gold')); return; }
    this.grid.append(div(0, 0, 10, Math.ceil(items.length / cols) * rh + 20));
    items.forEach((it, i) => { const x = (i % cols) * (cs + gap), y = Math.floor(i / cols) * rh, q = Math.max(0, Math.min(4, it.grade ?? it.q ?? 0));
      const c = tap(x, y, cs, rh - 8, () => { if (it.gongfa) { markGfSeen([it.gongfa]); this.key = ''; } this.info(it); });
      const slot = ART['slot_q' + q] ? 'slot_q' + q : 'item_slot';
      c.append(img(slot, 0, 0, cs, cs * (ASP[slot] ?? 1)), img(it.icon, cs * .17, cs * .15, cs * .66, cs * .66, {objectFit: 'contain'}));
      if (!(it.gongfa || (it.recipe && it.n < 2))) c.append(text('×' + fmtNum(it.n), cs * .3, cs - 50, cs * .58, 26, {textAlign: 'right', textShadow: '0 1px 3px #000'}));
      if (it.tag === '新') c.append(text('新', cs - 56, 0, 50, 50, {height: '50px', lineHeight: '50px', fontSize: '28px', fontWeight: 800, color: '#fff', borderRadius: '50%', background: 'radial-gradient(circle at 35% 30%, #ff8a6a, #c81e1e)'}));
      else if (it.tag) c.append(text(it.tag, 16, 14, 90, 24, {textAlign: 'left', color: it.tagColor, textShadow: '0 1px 3px #000'}));
      if (it.better) c.append(img('arrow_up', cs - 44, 8, 34, null));
      c.append(text(it.name ?? it.title, -10, cs + 6, cs + 20, 26, {fontSize: '24px', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis', color: it.q != null ? QCOLOR[it.q] ?? '#e6efe2' : '#e6efe2'}));
      this.grid.append(c); });
  },
  // 物品小窗：介绍 / 用途 / 需求 + 操作按钮
  info(it) {
    const lines = [['介绍', it.sub], ['用途', String(it.desc || it.use || '').replace(/^用途：/, '')], ...(it.need ? [['需求', it.need]] : [])].filter(([, v]) => v);
    const h = 360 + lines.length * 92 + 260, sh = sheet(Math.max(400, 1700 - h), h, it.gongfa ? it.title : `${it.title}`, '');
    const B = sh.body, q = Math.max(0, Math.min(4, it.grade ?? it.q ?? 0)), slot = ART['slot_q' + q] ? 'slot_q' + q : 'item_slot';
    B.append(img(slot, 20, 0, 170, 170 * (ASP[slot] ?? 1)), img(it.icon, 48, 26, 114, 114, {objectFit: 'contain'}),
      text(it.title, 220, 20, 720, 42, {textAlign: 'left', color: it.q != null ? QCOLOR[it.q] ?? '#ffe7a8' : '#ffe7a8', fontWeight: 700, textShadow: '0 1px 3px #000'}),
      text(it.gongfa ? '' : `持有 ×${fmtNum(it.n)}`, 220, 84, 720, 30, {textAlign: 'left', color: '#d6ece4'}));
    lines.forEach(([k, v], i) => { const y = 200 + i * 92;
      B.append(text(k, 20, y, 100, 30, {textAlign: 'left', color: '#ffd27a', fontWeight: 700}),
        text(v, 130, y, 810, 28, {textAlign: 'left', color: '#eef6f2', whiteSpace: 'normal', lineHeight: '38px', textShadow: '0 1px 3px #000'})); });
    const by = 200 + lines.length * 92 + 10, btns = [];
    if (it.go) btns.push([it.go[0], () => { sh.close(); it.go[1](); }]);
    if (it.open && !it.go) btns.push(['详 情', () => { sh.close(); it.open(); }]);
    const share = it.gear ? {kind: 'gear', id: it.gear.id} : it.recipe ? {kind: 'recipe', id: it.recipe} : it.gongfa ? {kind: 'gongfa', id: it.gongfa} : null;
    if (share && CHAT.on && ((S.realm ?? 0) > 0 || (S.layer ?? 1) >= 2)) btns.push(['炫 耀', () => run(async () => { await req('chat-send', {text: '', share}); toast('已发到世界频道'); chatPoll(); sh.close(); })]);
    const bw = 280, gx = (960 - btns.length * bw - (btns.length - 1) * 30) / 2;
    btns.forEach(([l, f], i) => B.append(jadeBtn(l, gx + i * (bw + 30), by, bw, f)));
    if (!btns.length) B.append(text('点空白处关闭', 0, by + 20, 960, 28, {color: '#9fb8b0'}));
  },
};

// 每日签到弹窗：七天一轮，今天这格高亮，领过的打勾
const CK_ICON = {seeds: 'icon_seed_bag', stones: 'icon_stone', pills: 'icon_pills', pages: 'icon_manual_page', enhance: 'icon_enhance_stone', herbs: 'stage_sprout', gear: 'icon_ring'};
function openCheckin() {
  const v = S.checkinView; if (!v) return toast('签到暂不可用');
  const sh = sheet(560, 1260, '每日签到', `七天一轮 · 北京时间每天 0 点刷新 · 断签不清零 · 已签 ${v.count} 天`);
  const B = sh.body, cw = 300, ch = 250;
  v.items.forEach((it, i) => {
    const x = (i % 3) * (cw + 30), y = Math.floor(i / 3) * (ch + 24), wide = i === 6;
    const done = i < v.next || (v.claimed && i === (v.next + 6) % 7 && v.next === 0 && v.count > 0), today = !v.claimed && i === v.next;
    const w = wide ? cw * 3 + 60 : cw, card = div(wide ? 0 : x, y, w, ch, {borderRadius: '18px', background: today ? 'linear-gradient(rgba(120,90,30,.55),rgba(60,40,10,.4))' : 'rgba(255,255,255,.05)',
      border: today ? '2px solid #f3d58a' : '1px solid rgba(214,180,108,.35)', boxShadow: today ? '0 0 22px rgba(243,213,138,.55)' : 'none', opacity: done ? .55 : 1});
    card.append(text(`第 ${it.day} 天`, 0, 14, w, 30, {color: today ? '#ffe7a8' : '#a9c0d6'}),
      img(CK_ICON[it.kind] ?? 'icon_pills', w / 2 - 55, 58, 110, 110, {objectFit: 'contain'}),
      text(it.label, 0, 186, w, 28, {color: it.kind === 'gear' ? QCOLOR[2] : '#f1ead6', fontWeight: 700}));
    if (done) card.append(text('✓', w - 70, 8, 60, 48, {color: '#7fe08a', fontWeight: 700}));
    B.append(card);
  });
  const by = 3 * (ch + 24) + 20;
  B.append(v.claimed ? text('今日已签到，明天再来', 0, by + 20, 960, 34, {color: '#a9c0d6'})
    : smallBtn('领 取', 330, by, 300, () => run(async () => { toast(await act('checkin')); sh.close(); })));
}

// 每个部位比身上更好的那件（按战力；能穿、不降阶、不用补差价）
function bestGear() {
  const eq = S.storage?.equipment ?? [], out = [];
  for (const slot of Object.keys(SLOT_NAME)) {
    const worn = eq.find(e => e.slot === slot && e.worn), cand = eq.filter(e => e.slot === slot && !e.worn && e.wearable && !e.downgrade && !e.swapDebt && (e.power ?? 0) > (worn?.power ?? 0));
    if (cand.length) out.push(cand.reduce((a, b) => (b.power ?? 0) > (a.power ?? 0) ? b : a));
  }
  return out;
}
// 装备对比：不管在储物戒还是人物页，点一件装备就弹出来——左边身上穿的，右边这一件，逐项比属性、强化、词条、战力
const STAT_ORDER = ['attack', 'defense', 'health', 'evasion'];
const GRADE_COLOR = ['#e6e6e6', '#7be07b', '#6fb8ff', '#c78cff', '#ffad4a'];
function gearCompare(e, after = () => {}) {
  const st = S.storage ?? {}, slot = e.slot, name = SLOT_NAME[slot], main = MAIN_KEY[slot];
  const worn = (st.equipment ?? []).find(x => x.slot === slot && x.worn), self = worn?.id === e.id, left = self ? null : worn;
  const lv = st.enhance?.[slot]?.level ?? 0, debt = (st.debt ?? 0) + (st.owed ?? 0);
  const keys = STAT_ORDER.filter(k => (e.stats?.[k] ?? 0) || (left?.stats?.[k] ?? 0));
  const rows = [['品阶', g => `${g.tier}阶 ${GRADE_NAME[g.grade] ?? ''}`, null],
    ['强化', () => lv ? `+${lv}` : '+0', null],
    ...keys.map(k => [STAT_NAME[k], g => fmtStat(k, g.stats?.[k] ?? 0), g => g.stats?.[k] ?? 0, k]),
    ['词条', g => g.affixCap ? `+${(g.affix * 100).toFixed(1)}%` : '无', g => g.affixCap ? g.affix : 0, 'affix'],
    ['战力', g => fmtNum(g.power ?? 0), g => g.power ?? 0, 'power']];
  const H0 = 680 + rows.length * 74;
  const sh = sheet(Math.max(520, (H - H0 - 200) / 2), H0, self ? `${name} · 穿戴中` : `${name}对比`, self ? '强化等级跟着部位走，换装不浪费' : left ? '左边是身上穿的，右边是这一件' : `身上还没有${name}`);
  const B = sh.body;
  const card = (g, x, label, hl) => {
    B.append(text(label, x, 0, 400, 28, {color: hl ? '#ffe08a' : '#a9c0d6'}));
    if (!g) return B.append(div(x + 125, 48, 150, 150, {border: '2px dashed rgba(201,165,90,.5)', borderRadius: '18px'}), text('未穿戴', x, 104, 400, 32, {color: '#7f9890'}));
    const fg = 'frame_g' + (g.grade + 1);
    B.append(img('item_slot', x + 125, 44, 150, 150 * ASP.item_slot), img(fg, x + 120, 40, 160, 160 * ASP[fg]), img(gearIcon(slot, g.tier), x + 145, 62, 110, 120, {objectFit: 'contain'}),
      text(g.name + (lv ? ` +${lv}` : ''), x, 212, 400, 36, {color: GRADE_COLOR[g.grade] ?? '#fff', fontWeight: 700}));
  };
  card(left, 0, '身上穿的', false); card(e, 560, self ? '穿戴中' : '这一件', true);
  B.append(text('VS', 400, 104, 160, 44, {}, 't gold'));
  rows.forEach(([label, show, val, k], i) => {
    const y = 280 + i * 74;
    B.append(div(0, y - 8, 960, 64, {background: i % 2 ? 'transparent' : 'rgba(255,255,255,.05)', borderRadius: '10px'}),
      text(left ? show(left) : '—', 0, y, 380, 32, {textAlign: 'right', color: '#dfe8e2'}),
      text(label, 400, y, 160, 30, {color: '#a9c0d6'}),
      text(show(e), 580, y, 220, 32, {textAlign: 'left', color: '#fff4d6', fontWeight: 700}));
    if (val && left) { const d = val(e) - val(left);
      if (Math.abs(d) > 1e-9 && ART.ui_up) B.append(img(d > 0 ? 'ui_up' : 'ui_down', 790, y - 6, 30, 30 * ASP[d > 0 ? 'ui_up' : 'ui_down']));
      if (Math.abs(d) > 1e-9) B.append(text((ART.ui_up ? '　 ' : d > 0 ? '▲ ' : '▼ ') + (k === 'affix' ? (Math.abs(d) * 100).toFixed(1) + '%' : k === 'power' ? fmtNum(Math.abs(d)) : fmtStat(k, Math.abs(d))),
        790, y + 2, 170, 28, {textAlign: 'left', color: d > 0 ? '#7fe08a' : '#ff8a7a'})); }
  });
  const by = 300 + rows.length * 74;
  if (self) {
    B.append(smallBtn('强化 / 洗练', 300, by, 360, () => { sh.close(); SCREENS.profile.openSlot(slot, name); }));
  } else {
    const why = !e.wearable ? '境界不足，还穿不上' : e.downgrade ? '不能换成更低阶的' : null;
    B.append(text(why ?? (e.swapDebt ? `换上需补差价 ${fmtNum(e.swapDebt)} 灵石（记账）` : debt ? `欠账 ${fmtNum(debt)}` : ''), 0, by - 46, 960, 26, {color: why ? '#ff8a7a' : '#ffd27a'}));
    B.append(smallBtn('换 上', 140, by, 300, () => why ? toast(why) : run(async () => { toast(await act('equip', {equipmentId: e.id})); sh.close(); after(); }), !!why),
      smallBtn('回 收', 520, by, 300, () => { if (gearCompare.arm !== e.id) { gearCompare.arm = e.id; return toast(`再点一次确认回收，得洗练石 ${e.recycleYield ?? 0}`); }
        gearCompare.arm = null; run(async () => { toast(await act('recycle', {equipmentId: e.id})); sh.close(); after(); }); }));
  }
}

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
    // 一键穿戴：每个部位换上储物戒里战力更高、能穿、不用补差价的那件
    this.best = smallBtn('一键穿戴', 395, 1650, 380, () => run(async () => {
      const list = bestGear(); if (!list.length) return toast('身上已经是最好的了');
      for (const e of list) await act('equip', {equipmentId: e.id});
      toast('已换上：' + list.map(e => e.name).join('、'));
    }));
    this.bestDot = div(745, 1650, 26, 26, {borderRadius: '13px', background: '#e0453a', border: '2px solid #ffe7a8', display: 'none'});
    stage.append(this.best, this.bestDot);
    const lo = tap(960, 520, 180, 64, logout, {borderRadius: '32px', border: '2px solid rgba(214,180,108,.7)', background: 'rgba(8,16,30,.6)'});
    lo.append(text('退出登录', 0, 13, 180, 30, {color: '#e8cf91'})); stage.append(lo);
  },
  update() {
    if (this.bestDot) this.bestDot.style.display = bestGear().length ? '' : 'none';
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
    // 窗口高度跟内容走，底边停在属性面板上方（Louis 12-02：窗口太大），下面的战力 / 攻防不遮，强化完马上看得到变化
    const need = (worn ? 490 : 0) + 60 + cands.length * 190 + 20, h = Math.min(1500, need + 250), bottom = 1780;
    const sh = sheet(Math.max(300, bottom - h - 40), h, `${name}${enh.level ? ' +' + enh.level : ''}`, debt ? `欠账 ${fmtNum(debt)} 灵石：还清前不能强化、洗练` : '强化等级跟着部位走，换装不浪费', {maskH: 1810});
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
      const eDay = Math.floor((now() + 8 * 3600e3) / 864e5), eLeft = enh.perDay ? enh.perDay - (S.enhanceDay?.day === eDay ? S.enhanceDay.count : 0) : null;
      const eb = enh.blocked || (eLeft != null && eLeft <= 0 ? `今天已强化 ${enh.perDay} 次，明天再来` : enh.stonesHave < enh.stones ? '强化石不足' : S.spiritStones < enh.cost ? '灵石不足' : null);
      sh.body.append(text(enh.chance == null ? (enh.blocked ?? '') : `强化 +${enh.level} → +${enh.level + 1} · 成功率 ${Math.round(enh.chance * 100)}% · 强化石 ${enh.stonesHave}/${enh.stones} · 灵石 ${fmtNum(enh.cost)}`,
        0, y, 670, 28, {textAlign: 'left', whiteSpace: 'normal', lineHeight: '38px'}),
        text((enh.dropOnFail ? '这一级失败会掉 1 级' : '这一级失败不掉级') + (eLeft != null ? ` · 今日还可强化 ${Math.max(0, eLeft)} 次` : ''), 0, y + 84, 670, 24, {textAlign: 'left', color: enh.dropOnFail ? '#ff9a7a' : '#a9c0d6'}),
        smallBtn('强 化', 700, y + 24, 240, () => (eb || enh.chance == null) ? toast(eb || enh.blocked || '暂不能强化') : run(async () => { const msg = await act('enhance', {equipmentId: worn.id}); toast(msg); fxBurst(/成功/.test(msg) ? 'fx_enhance' : 'fx_enhance_fail'); reopen(); }), !!eb || enh.chance == null));
      y += 140;
      // 洗练
      const rb = debt ? '欠账' : !worn.affixCap ? '凡品' : worn.refinable === false ? '品级' : worn.refinedToday ? '已满' : null;
      sh.body.append(text(!worn.affixCap ? '洗练：凡品没有词条' : worn.refinable === false ? '洗练：只有灵品、仙品装备可以洗练' : `洗练：词条重掷为上限的 50%–100% · 洗练石 1 · 灵石 ${fmtNum(worn.refineCost ?? 0)} · 每件每天 1 次${worn.refinedToday ? '（今天已洗）' : ''}`,
        0, y, 680, 28, {textAlign: 'left', whiteSpace: 'normal', lineHeight: '36px'}),
        smallBtn('洗 练', 700, y + 4, 240, () => rb ? toast({欠账: '欠账尚未结清', 凡品: '凡品没有词条', 品级: '只有灵品、仙品装备可以洗练', 已满: '这件装备今天已经洗练过了'}[rb]) : run(async () => { toast(await act('refine', {equipmentId: worn.id})); reopen(); }), !!rb));
      y += 120;
    }
    sh.body.append(text(cands.length ? '储物戒里可换的' : '储物戒里没有其他' + name, 0, y, 960, 32, {}, 't gold')); y += 60;
    for (const e of cands) {
      gearRow(e, y);
      sh.body.append(tap(0, y, 740, 160, () => { sh.close(); gearCompare(e, () => this.openSlot(slot, name)); }));
      const d = (e.stats?.[key] ?? 0) - (worn?.stats?.[key] ?? 0);
      if (worn) sh.body.append(img(d >= 0 ? 'arrow_up' : 'arrow_down', 600, y + 4, 30, null), text(fmtStat(key, Math.abs(d)), 636, y + 6, 160, 30, {textAlign: 'left', color: d >= 0 ? '#7fe08a' : '#ff8a7a'}));
      const why = !e.wearable ? '境界不足' : e.downgrade ? '不能换低阶' : null;
      sh.body.append(text(why ?? (e.swapDebt ? `补差价 ${fmtNum(e.swapDebt)}（记账）` : ''), 185, y + 132, 560, 24, {textAlign: 'left', color: why ? '#ff8a7a' : '#ffd27a'}),
        smallBtn('对 比', 770, y + 40, 180, () => { sh.close(); gearCompare(e, () => this.openSlot(slot, name)); }));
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
  seal: '功法', back: 'profile',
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
      smallBtn('合 成', 700, 140, 200, () => pages < 10 ? toast(`残页不足，还差 ${10 - pages} 张`) : run(async () => { const had = new Set(Object.keys(S.ownedManuals ?? {})); gfSeen(); const m = await act('synthesizeManual');
        const got = Object.keys(S.ownedManuals ?? {}).filter(id => !had.has(id)); got.length ? got.forEach(gongfaDrop) : toast(m); }), pages < 10));
    if (key === this.key) return; this.key = key;
    const rows = owned.map(([id, xp]) => { const m = CAT.manuals.find(x => (x.gongfa_id ?? x.id) === id) ?? {}; return {m, xp, max: m.exp_table?.total_exp_to_max ?? m.maxXp ?? 1}; })
      .sort((a, b) => Q_ORDER.indexOf(b.m.quality) - Q_ORDER.indexOf(a.m.quality));
    this.list.replaceChildren(div(0, 0, 10, rows.length * 160));
    if (!rows.length) this.list.append(text('还没有功法', 0, 200, 800, 38, {}, 't gold'), text('历练会掉功法残页，攒够 10 张就能合成', 0, 260, 800, 28, {color: '#a9c0d6'}));
    rows.forEach(({m, xp, max}, i) => { const y = i * 160, pct = Math.min(1, xp / max);
      const gk = 'gf_' + (m.gongfa_id ?? m.id);
      this.list.append(ART[gk] ? img(gk, 0, y + 6, 124, 124, {filter: 'drop-shadow(0 2px 6px rgba(0,0,0,.6))'}) : img('entry_gongfa', 0, y + 10, 120, 120 * ASP.entry_gongfa),
        text(m.name ?? '未知功法', 140, y + 14, 420, 38, {textAlign: 'left', color: QCOLOR[qOfGf(m.quality)], textShadow: `0 2px 4px #000${qOfGf(m.quality) >= 3 ? ', ' + qGlow(qOfGf(m.quality)) : ''}`, fontWeight: 700}),
        text(`${m.quality ?? ''}品 · ${m.type ?? ''} · ${m.main_stat ?? ''}`, 140, y + 62, 420, 26, {textAlign: 'left', color: '#cfe0d0'}),
        div(140, y + 104, 620, 16, {background: 'rgba(0,0,0,.45)', borderRadius: '8px', border: '1px solid rgba(255,220,140,.4)'}),
        div(140, y + 104, 620 * pct, 16, {background: 'linear-gradient(90deg,#3fb58f,#ffe08a)', borderRadius: '8px'}),
        text(pct >= 1 ? '已圆满' : `${Math.floor(pct * 100)}%`, 560, y + 62, 200, 26, {textAlign: 'right', color: '#a9c0d6'})); });
  },
};

// ======================================================================
// 历练：上半是动画（adventure-scene.js，时间轴全由服务端推出），下半是选区 / 进行中 / 结算
// ======================================================================
// 2.5D 战斗画面（lilian/lilian.js，auto:false）：只播放。每只妖兽的剧本（技能、每一下伤害、暴击、血量、回击、掉落）
// 都由服务器 GET adventure-script 给出；画面按服务器的击杀时间往前追，落后太多就跳到最新一只。加载失败时退回旧画面 adventure-scene.js。
let advScene = null;
const LIL = {token: 0, L: null, logAt: 0};
const loadLilian = () => window.Lilian ? Promise.resolve() : (loadLilian.p ??= new Promise((ok, no) => { const sc = document.createElement('script'); sc.src = 'lilian/lilian.js';
  sc.onload = ok; sc.onerror = () => { loadLilian.p = null; no(new Error('战斗画面加载失败')); }; document.head.append(sc); }));
const sleep = ms => new Promise(r => setTimeout(r, ms));
const LQ = ['#e9eef2', '#4aa8ff', '#b36bff', '#ffc23d'];
const advKillsNow = a => { const t = now(); return t >= a.endsAt ? a.plannedKills : Math.min(a.plannedKills, Math.floor(Math.max(0, t - a.startedAt) / a.killMs)); };
// 离开历练页：停掉动画循环但保留实例（L.destroy 只停循环；回来用 L.resume 接着跑，不重建画布）
function lilianStop() { LIL.token++; try { LIL.L?.destroy(); } catch {} }
async function lilianStart(canvas) {
  lilianStop(); const tok = LIL.token, alive = () => tok === LIL.token && canvas.isConnected;
  if (LIL.L && LIL.canvas === canvas) { LIL.L.resume(); LIL.L.setStats({ring: ringCount()}); { const p = petOf(petActive()); LIL.L.setMount(p?.id, p?.n, p?.sky); } lilianLoop(LIL.L, alive); return; }
  try {
    await loadLilian(); if (!alive()) return;
    const L = Lilian.create(canvas, {base: 'lilian/img/', auto: false, vehicle: 'cloud', hero: {name: S?.name ?? '修士', title: `${S?.realmName ?? ''}${LAYER[(S?.layer ?? 1) - 1] ?? ''}层`, hp: 1000, maxHp: 1000},
      stage: S?.adventure ? `${S.adventure.zoneName}${S.adventure.modeName ? ' · ' + S.adventure.modeName : ''}` : '洞府外 · 待命',
      onLoot: () => { try { LIL.L?.setStats({ring: ringCount()}); } catch {} } });   // 只更新画面里储物戒的数字；真正入库在服务器
    LIL.L = L; LIL.canvas = canvas; canvas.style.visibility = 'hidden';
    await L.ready; { const p = petOf(petActive()); if (p) await L.setMount(p.id, p.n, p.sky); } canvas.style.visibility = 'visible'; if (!alive()) return;   // 中途离开又回来：由回来那次的 resume 接管 L.setStats({ring: ringCount()});
    lilianLoop(L, alive);
    // 自动降画质：开头 4 秒测帧率，低于 40 帧就关掉 2.5D 景深 / 光效（README 里的 setFx(false)），手机上更顺
    if (localStorage.getItem('yimai-lilian-fx') === '0') L.setFx(false);
    else { let n = 0; const t0 = performance.now(), c = () => { if (!alive()) return; n++; if (performance.now() - t0 < 4000) requestAnimationFrame(c);
      else if (n / 4 < 40) { L.setFx(false); LIL.lowFx = true; } }; requestAnimationFrame(c); }
  } catch (e) { if (alive()) { advScene.error = e.message; oldScene(canvas); } }
}
// 按真实时间播（02 规格：时间不压缩）：每只 = 赶路（演成探索）+ 逐击战斗（每秒一击、技能每 5 秒、妖兽每 2 秒回击）。
// 中途进来就从当前这一击接着演；落后超过 1.5 秒的击直接跳过（血条按服务器剧本对齐）
// 每段一套 2.5D 场景（ChatGPT 出图，lilian/scene/t1…t7）
// 一段、二段多一套变体：第 4–6 张图用 b 套（t1b / t2b），其余段 6 张图共用一套
const SCENE_B = new Set([1, 2]);
const sceneDir = (tier, layer = 1) => { const t = Math.min(7, Math.max(1, tier || 1)); return `lilian/scene/t${t}${SCENE_B.has(t) && layer >= 4 ? 'b' : ''}/`; };
async function lilianLoop(L, alive) {
  let run = null, done = -1, explored = -1; const cache = new Map();
  const fetchK = async (adv, k, needFinal) => {
    const c = cache.get(k); if (c && (!needFinal || c.finished)) return c;
    let r; try { r = await req('adventure-script?from=' + k); } catch { return null; }
    if (!r.active || r.startedAt !== adv.startedAt) return null;
    for (const x of r.scripts) cache.set(x.k, x); return cache.get(k) ?? null; };
  const waitUntil = async at => { while (alive()) { const d = at - now(); if (d <= 0) return true; await sleep(Math.min(d, 1000)); } return false; };
  while (alive()) {
    const adv = S?.adventure;
    if (!adv) { L.setCruise(false); if (run) { run = null; L.setStage('洞府外 · 待命'); } L.setScene(sceneDir(Math.floor((S?.realm ?? 0) / 3) + 1)); await sleep(1000); continue; }
    if (run !== adv.startedAt) { run = adv.startedAt; cache.clear(); done = -1; explored = -1;
      L.setStage(`${adv.zoneName}${adv.modeName ? " · " + adv.modeName : ""}`); L.setScene(sceneDir(adv.tier, adv.layer)); }
    const t = now(), k = Math.floor((t - adv.startedAt) / adv.killMs);
    if (k >= adv.plannedKills || t >= adv.endsAt) { L.setCruise(false); await sleep(1000); continue; }
    if (k <= done) { await sleep(500); continue; }
    const per = adv.stonesPerKill + (adv.junkPerKill ?? 0); L.setStats({kills: k, stones: Math.round(k * per), ring: ringCount()});
    const kStart = adv.startedAt + k * adv.killMs, fightStart = kStart + (adv.travelMs ?? 0);
    if (t < fightStart - 2500) {   // 赶路：演成探索
      if (explored !== k) { explored = k; SCREENS.adventure.pushLog([{t: EXPLORE[(k + (adv.startedAt % 7)) % EXPLORE.length], c: '#8fa7a0'}]); }
      L.setCruise(true); await waitUntil(fightStart - 2500); continue; }
    L.setCruise(false);
    const sc = await fetchK(adv, k, false); if (!alive()) return; if (!sc) { await sleep(1500); continue; }
    await playKill(L, sc, alive, fightStart, adv, k);
    if (!alive()) return; done = k; cache.delete(k - 1);
  }
}
const EXPLORE = ['继续前行，搜寻妖兽踪迹……', '林间有窸窣声，修士放慢脚步', '远处有别的修士御剑掠过', '拨开草丛，发现一行新鲜的兽爪印', '山风送来一股腥气，妖兽就在附近', '路过一株野生灵草，随手采下'];
async function playKill(L, sc, alive, fightStart, adv, k) {
  const A = SCREENS.adventure, m = sc.monster, el0 = now() - fightStart;
  const past = sc.steps.filter(x => x.at <= el0), lastAtk = past.filter(x => x.type === 'attack').at(-1);
  L.setHero({name: S.name ?? '修士', title: `${S.realmName ?? ''}${LAYER[(S.layer ?? 1) - 1] ?? ''}层`, hp: past.filter(x => x.type === 'hurt').at(-1)?.hp ?? sc.hero.hp, maxHp: sc.hero.maxHp});
  if (!past.length) A.pushLog([{t: `遭遇 ${m.name}`, c: '#e6d6a8'}, {t: ` · 血量 ${fmtNum(m.hp)}`, c: '#9fb3bd'}]);
  await Promise.race([L.loadMonster(m.kind, 'lilian/mon/'), sleep(1500)]);   // 怪物图（ChatGPT 出图，陆续补齐）
  await L.encounter({...m, hp: lastAtk?.monHp ?? m.hp}); if (!alive()) return;
  for (const x of sc.steps) {
    if (x.at <= el0) continue;
    if (!(await (async () => { const d = fightStart + x.at - now(); if (d > 0) await sleep(d); return alive(); })())) return;
    const late = now() - (fightStart + x.at), last = x === sc.steps.at(-1);
    if (x.type === 'attack') {
      if (late > 1500 && !last) continue;   // 落后太多：跳过这一击（下一击的血条会对齐）
      const dmg = x.hits.reduce((a, h) => a + h.dmg, 0), crit = x.hits.some(h => h.crit);
      if (x.gongfa) A.pushLog([{t: '施展', c: '#c9d6de'}, {t: `【${x.skillName ?? x.skill}】`, c: '#9ff3ff'}, {t: `→ ${m.name} `, c: '#c9d6de'}, {t: (crit ? '暴击 ' : '') + fmtNum(dmg), c: crit ? '#ffd24a' : '#fff'}]);
      L.attack(x.skill, x.hits, x.monHp);   // 不等动画播完，按时间表走
    } else if (late > 1500) continue;
    else if (x.type === 'hurt') L.hurt(x);
    else if (x.type === 'dodge' && Date.now() - LIL.logAt > 4000) { LIL.logAt = Date.now(); A.pushLog([{t: `闪开了 ${m.name} 的扑击`, c: '#9ff3ff'}]); }
  }
  // 这只倒下：拿带掉落的完整剧本
  await sleep(Math.max(0, fightStart + sc.fightMs - now()) + 300); if (!alive()) return;
  let fin = sc; for (let i = 0; i < 3 && !fin.finished; i++) { try { const r = await req('adventure-script?from=' + k); fin = r.scripts?.find(x => x.k === k) ?? fin; } catch {} if (!fin.finished) await sleep(1000); }
  if (!fin.stones && !fin.drops.length) A.pushLog([{t: `击败 ${m.name}`, c: '#e6d6a8'}]);   // FINAL9：一个单位里前面几只小怪不掉东西
  else A.pushLog([{t: `击败 ${m.name}`, c: '#e6d6a8'}, {t: ' 战利品 ', c: '#9fb3bd'}, {t: `灵石 +${fin.stones - (fin.junk ?? 0)}`, c: '#bfe8ff'}, ...(fin.junk ? [{t: ` · 杂物 ${fin.junk}`, c: '#9fb3bd'}] : []),
    ...fin.drops.map(d => ({t: ' · ' + d.name, c: LQ[d.quality] ?? '#fff', rare: d.quality >= 2}))]);
  if (fin.dropsRaw?.recipes?.length) recipeDrop(fin.dropsRaw.recipes);
  // 悬赏进度：这只妖兽 / 这张图正好是悬赏目标时，战斗记录里报一声
  if (!adv.low) for (const q of [...(S.questView?.daily ?? []), ...(S.questView?.weekly ?? []), ...(S.questView?.urgent ?? [])]) {
    if (q.claimed || q.expired || q.map !== adv.mapId || !(q.kind === m.kind || q.type === 'killAny')) continue;
    const have = Math.min(q.need, q.have + (QUEST.add[q.id] = (QUEST.add[q.id] ?? 0) + 1));
    if (have <= q.need) A.pushLog([{t: '【悬赏】', c: '#ffd27a'}, {t: `${q.title} ${have}/${q.need}`, c: have >= q.need ? '#ffe066' : '#e6d6a8', rare: have >= q.need}, ...(have >= q.need ? [{t: ' 可交令！', c: '#ffe066', rare: true}] : [])]);
  }
  await L.kill(fin.drops, fin.stones);
  const per = adv.stonesPerKill + (adv.junkPerKill ?? 0); L.setStats({kills: k + 1, stones: Math.round((k + 1) * per), ring: ringCount()});
}
// 旧画面（加载 2.5D 失败时用）
function oldScene(canvas) {
  canvas.width = 1170; canvas.height = 780; canvas.style.height = '780px'; canvas.style.top = '-60px'; canvas.style.visibility = 'visible';
  import('./adventure-scene.js').then(async m => {
    const art = await m.loadAdventureArt('assets/adventure/');
    m.createAdventureScene(canvas, art, () => current === SCREENS.adventure && S?.adventure ? {...m.runFromView(S.adventure), ...combatStats()} : null, now,
      {onLog: parts => SCREENS.adventure.pushLog(parts), recipeName: id => recipeOf(id)?.name, onRecipe: ids => recipeDrop(ids)});
  }).catch(() => {});
}
const advCanvas = () => {
  if (advScene) return advScene.canvas;
  const canvas = el('canvas', 'abs', {left: '0px', top: '0px', width: '1170px', height: '660px'});
  advScene = {canvas};
  return canvas;
};
// 历练表现用的战斗数据：攻击取境界攻击；技能 = 已学的攻击类功法（主属性攻击/暴击），没有技能配置的按名字猜元素、按品级给倍率（只影响画面数字）
const ATTACK_STATS = ['攻击', '暴击'];
const guessEl = n => /火|炎|焚/.test(n) ? '火' : /雷|霄/.test(n) ? '雷' : /冰|寒/.test(n) ? '冰' : /剑|金|兵/.test(n) ? '金' : /幽|冥|魂|死/.test(n) ? '暗' : /光|明|照/.test(n) ? '光' : /混沌|开天|本源/.test(n) ? '混沌' : null;
function combatStats() {
  const owned = Object.keys(S.ownedManuals ?? {}), rows = (CAT.manuals ?? []).filter(r => owned.includes(r.id) && ATTACK_STATS.includes(r.main_stat));
  const skills = rows.map(r => ({id: r.gongfa_id ?? r.id, gongfa: r.name, skill: r.skill?.skill_name ?? r.name, mult: r.skill?.mult ?? 1.3 + .3 * Math.max(0, Q_ORDER.indexOf(r.grade)), el: r.skill?.element_name ?? guessEl(r.name)}));
  const crit = Math.min(.3, .12 + .03 * rows.filter(r => r.main_stat === '暴击').length);
  return {atk: S.realmAttributes?.attack ?? 50, crit, skills};
}
const DROP_TEXT = d => [d.seeds && `种子 ${d.seeds}`, d.manualPages && `残页 ${d.manualPages}`, d.enhanceStones && `强化石 ${d.enhanceStones}`,
  d.materials && `妖材 ${d.materials}`, d.fragments?.length && `碎片 ${d.fragments.length}`, d.equipment?.length && `装备 ${d.equipment.length} 件`,
  d.recipes?.length && `丹方 ${d.recipes.map(id => recipeOf(id)?.name ?? id).join('、')}`, d.pills?.length && `丹药 ${d.pills.length}`,
  d.pity && '（极品保底触发）'].filter(Boolean).join(' · ');
// 副本介绍（展示文案）与掉落提示：按 w04 各区掉落倍率比较，本区在全部副本里排前（≥ 最高值八成）算"多出"
const ZONE_FLAVOR = {mountain: '群兽盘踞的连绵山岭，磨砺身手之地', valley: '灵气氤氲，遍地灵草', ruins: '残垣断柱间藏着前人的传承',
  cave: '古仙坐化之所，法宝遗珍尚存', secret: '天地造化所钟，每日只开一次'};
const DROP_NAMES = {equipment: '装备', recipes: '丹方', pages: '功法残页', fragments: '功法碎片', enhanceStones: '强化石', seeds: '灵草种子', materials: '妖材'};
function zoneDrops(z, zones) {
  const often = [], also = [];
  for (const [k, n] of Object.entries(DROP_NAMES)) { const v = z.drops?.[k] ?? 0; if (!v) continue;
    (v >= .8 * Math.max(...zones.map(x => x.drops?.[k] ?? 0)) ? often : also).push(n); }
  return often.length ? '多出 ' + often.join('、') + (also.length ? ' 等' : '') : '也出 ' + also.slice(0, 3).join('、') + ' 等';
}
SCREENS.adventure = {
  seal: '历练', mode: 'start', tier: null, exitArm: false,
  build() {
    stage.append(img('bg_sky', 0, 0, W, H), mist(1500, 90, .3, 1));
    const frame = div(0, 600, W, 660, {overflow: 'hidden', borderTop: '3px solid #c9a55a', borderBottom: '3px solid #c9a55a', boxShadow: '0 0 30px rgba(0,0,0,.6)', background: '#0b1a2c'});
    // 没在历练时，画面停在所选历练地的远景（far / mid / ground 三层叠起来）
    this.preview = div(0, 0, W, 660); this.previewZone = '';
    frame.append(this.preview, advCanvas()); stage.append(frame);
    if (!advScene.error) lilianStart(advScene.canvas);
    this.idle = text('', 0, 880, W, 40, {color: '#cfe0d0'}); stage.append(this.idle);
    const box = xFrame(45, 1350, 1080, 870);
    this.panel = div(45, 1350, 1080, 870); stage.append(box, this.panel);
    this.key = '';
  },
  tick() { this.update(); },
  update() {
    if (!this.panel) return;
    const run = S.adventure, t = now();
    this.idle.textContent = run ? '' : '选一处历练之地，修士便会出发';
    const pz = run ? '' : sceneDir(this.tier ?? this.bestMap()?.tier ?? Math.floor(S.realm / 3) + 1);   // 没在打：画面停在所选段的场景
    if (pz !== this.previewZone) { this.previewZone = pz;
      this.preview.replaceChildren(...(pz ? ['far', 'mid', 'ground'].map(n => { const i = new Image(); i.src = `${pz}${n}.webp`;
        Object.assign(i.style, {position: 'absolute', left: '0px', top: '0px', height: '660px', width: 'auto'}); return i; }) : [])); }
    this.idle.style.display = 'none';
    const kills = run ? (t >= run.endsAt ? run.plannedKills : Math.min(run.plannedKills, Math.floor(Math.max(0, t - run.startedAt) / run.killMs))) : 0;
    // 每秒只改数字，不重建面板（重建会让记录框和按钮一闪一闪）
    if (this.dynT) this.dynT.textContent = run ? `击杀 ${kills} / ${run.shown ?? run.plannedKills} · 灵石 +${fmtNum(Math.round(kills * (run.stonesPerKill + (run.junkPerKill ?? 0))))}` + (t >= run.endsAt ? '' : ` · 剩余 ${fmtTime(run.endsAt - t)}`) : '';
    const key = [run?.startedAt, run && t >= run.endsAt, this.mode, this.tier, this.zone, this.exitArm, S.revision, JSON.stringify(S.adventureQueue?.queue ?? [])].join();
    if (key === this.key) return; this.key = key; this.dynT = null;
    if (run && t >= run.endsAt && !this.pulled) { this.pulled = true; refresh(); }
    if (!run || t < run.endsAt) this.pulled = false;
    const P = this.panel; P.replaceChildren();
    if (run && this.mode !== 'queue') return this.showRun(P, run, kills, t);
    this.showPicker(P);
  },
  pushLog(parts) {
    (this.logLines ??= []).push(parts); if (this.logLines.length > 30) this.logLines.shift();
    if (!this.logBox) return;
    const row = el('div', null, {fontSize: '30px', lineHeight: '46px', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis', animation: 'fadein .4s ease-out', textShadow: '0 1px 3px #000'});
    for (const p of parts) { if (p.icon && ART[p.icon]) { const ic = new Image(); ic.src = ART[p.icon].src; Object.assign(ic.style, {position: 'static', width: '40px', height: '40px', verticalAlign: '-10px', marginRight: '8px'}); row.append(ic); }
      if (p.t) row.append(el('span', null, {color: p.c, fontWeight: p.rare ? 700 : 400, textShadow: p.rare ? `0 0 8px ${p.c}` : 'none'}, p.t)); }
    this.logBox.append(row); while (this.logBox.childElementCount > 7) this.logBox.firstChild.remove();
  },
  showRun(P, adv, kills, t) {
    const done = t >= adv.endsAt, q = S.adventureQueue ?? {queue: []};
    P.append(text(`${adv.zoneName}${adv.modeName ? " · " + adv.modeName : ""}`, 0, 96, 1080, 48, {}, 't gold'),
      this.dynT = text(`击杀 ${kills} / ${adv.shown ?? adv.plannedKills} · 灵石 +${fmtNum(Math.round(kills * (adv.stonesPerKill + (adv.junkPerKill ?? 0))))}` + (done ? '' : ` · 剩余 ${fmtTime(adv.endsAt - t)}`), 0, 156, 1080, 32, {color: '#e6efe2'}));
    // 战斗记录：施展了什么功法、打出多少、掉了什么（按品质着色）
    if (!this.logFrame) {
      this.logFrame = div(110, 206, 860, 336, {borderRadius: '14px', background: 'rgba(2,10,14,.55)', boxShadow: 'inset 0 0 0 1px rgba(201,165,90,.45),inset 0 4px 14px rgba(0,0,0,.6)', overflow: 'hidden'});
      this.logBox = el('div', 'abs', {left: '22px', right: '22px', bottom: '10px', fontFamily: 'XianSerif,serif'});
      this.logFrame.append(this.logBox);
      for (const parts of (this.logLines ?? []).slice(-7)) { this.pushLog.call({logLines: [], logBox: this.logBox}, parts); }
      if (!this.logBox.childElementCount) this.pushLog([{t: combatStats().skills.length ? '修士出发：每秒出手一次，主修功法每 5 秒施展一次' : '还没学会攻击类功法，先用基础剑诀；合成功法后可在战斗中施展', c: '#8fa7a0'}]);
    }
    P.append(this.logFrame);
    P.append(smallBtn(done ? '领取结算' : this.exitArm ? '确认退出' : '提前退出', 170, 560, 340, () => run(async () => {
      if (!done && !this.exitArm) { this.exitArm = true; this.key = ''; return toast('提前退出只结算已完成的击杀，再点一次确认'); }
      this.exitArm = false; toast(await act(done ? 'claimAdventure' : 'exitAdventure')); this.key = ''; })),
      smallBtn('排 队', 570, 560, 340, () => (q.queue.length >= (q.queueMax ?? 2) || !q.queueOpen) ? toast(q.queueOpen ? '排队已满' : '今日排队场次已用完') : (this.mode = 'queue', this.key = '', this.update()),
        q.queue.length >= (q.queueMax ?? 2) || !q.queueOpen));
    P.append(text(`排队 ${q.queue.length} / ${q.queueMax ?? 2}` + (q.queue.length ? '：' + q.queue.map(x => x.zoneName).join('、') : '') + ` · 今日还可排 ${q.queueOpen ?? 0} 场`, 80, 660, 920, 28, {color: '#c4d4dc', whiteSpace: 'normal'}),
      text('每秒出手一次，攻击越高打得越快 · 离开或下线也会继续打 · 掉落即时放入储物戒', 80, 708, 920, 26, {color: '#9fb3bd', whiteSpace: 'normal', lineHeight: '34px'}));
  },
  // 选图（FINAL5 / 02 规格）：每段 6 张图；卡片写预计每只几下、每场几只；低于当前段的标"碾压"，打不动的标"太危险"；
  // 默认选"打得动的最高图"（预计每场击杀 ≥ 本图上限一半）
  // FINAL9 选图：每个大境界一张图，每张分普通 / 困难 / 地狱。推荐"能全程打完（不会倒下）的最难一档"
  bestMap() { const MO = {normal: 0, hard: 1, hell: 2}, ok = (S.adventureMaps ?? []).filter(f => f.gate && f.q >= 1);
    return ok.length ? ok.reduce((a, b) => (b.realm * 3 + MO[b.mode] > a.realm * 3 + MO[a.mode] ? b : a)) : (S.adventureMaps ?? [])[0] ?? null; },
  showPicker(P) {
    const queue = this.mode === 'queue', zones = FAC?.zones ?? [], fc = S.adventureMaps ?? [], best = this.bestMap();
    const top = Math.floor(S.realm / 3) + 1, tier = Math.min(this.tier ?? (best ? Math.floor(best.realm / 3) + 1 : top), top);
    const free = Math.max(0, (FAC?.freeRuns ?? 0) - (S.adventureStarts ?? 0));
    P.append(text(queue ? '排队下一场' : '选择历练之地', 0, 96, 1080, 48, {}, 't gold'),
      text((free ? `新手前 ${free} 场免入场费 · ` : '') + (S.travelCards?.h1 + S.travelCards?.h2 > 0 ? `历练卡：1 小时 ×${S.travelCards.h1} · 2 小时 ×${S.travelCards.h2} · 今日已用 ${S.travelCards.usedToday}/${S.travelCards.perDay}（打完过整场的图可用）` : '普通稳妥 · 困难装备好些才打得穿 · 地狱好东西多，也容易倒下'), 0, 156, 1080, 26, {color: S.travelCards?.h1 + S.travelCards?.h2 > 0 ? '#ffe08a' : '#c4d4dc', fontSize: '26px'}));
    { const TU = S.talismans?.use, tk = TU && S.talismans.kinds.find(k => k.id === TU.kind);
      P.append(smallBtn(tk ? `符：${TU.epic ? '极' : ''}${tk.name}` : '符 箓', 840, 92, 200, () => openTalismans())); }
    for (let i = 1; i <= top; i++) { const on = i === tier, c = tap(540 - top * 59 + (i - 1) * 118, 204, 104, 58, () => { this.tier = i; this.key = ''; this.update(); });
      c.append(div(0, 0, 104, 58, {borderRadius: '29px', background: on ? 'linear-gradient(#f3d58a,#b8873a)' : 'rgba(10,30,40,.6)', border: '2px solid #c9a55a'}),
        text(i + '段', 0, 11, 104, 32, {color: on ? '#3a2208' : '#e6efe2'})); P.append(c); }
    // 技能耗灵气（FINAL8）：筑基起才有；两个开关
    const SQ = S.skillQi ?? {}, sq = SQ.cost > 0;
    if (sq) { const chip = (label, key, x) => { const on = SQ[key] !== false, c = tap(x, 274, 420, 50, () => run(async () => { toast(await act('setSkillQi', {kind: key, enabled: !on})); this.key = ''; this.update(); }));
        c.append(div(0, 0, 420, 50, {borderRadius: '25px', background: on ? 'rgba(60,110,90,.7)' : 'rgba(10,30,40,.6)', border: `2px solid ${on ? '#8fe0a0' : '#7a8a90'}`}),
          text(`${on ? '✓' : '✗'} ${label}`, 0, 10, 420, 30, {color: on ? '#d8ffe0' : '#a9b6bc', fontSize: '26px'})); return c; };
      P.append(text(`技能每放一次耗灵气 ${SQ.cost}，开场一次扣好；灵气不够技能就少放`, 0, 236, 1080, 26, {color: '#9fd8ff', fontSize: '24px'}),
        chip('保留突破灵气', 'reserve', 100), chip('灵气不够自动服回气丹', 'autoPill', 560)); }
    const list = el('div', 'scroll', {left: '95px', top: (sq ? 340 : 282) + 'px', width: '890px', height: (queue ? 480 : 520) - (sq ? 58 : 0) + 'px'}); P.append(list);
    const realms = [...new Set(fc.map(f => f.realm))].filter(r => Math.floor(r / 3) + 1 === tier).sort((a, b) => a - b);
    const CH = 420, MODE_C = {normal: '#8fe0a0', hard: '#ffb46a', hell: '#ff7a6a'};
    list.append(div(0, 0, 10, realms.length * CH));
    realms.forEach((r, i) => {
      const rows = ['normal', 'hard', 'hell'].map(m => fc.find(f => f.realm === r && f.mode === m)).filter(Boolean), y = i * CH, f0 = rows[0];
      const z = zones.find(x => x.id === f0.zoneId) ?? {};
      const card = div(0, y, 890, CH - 16, {borderRadius: '16px', overflow: 'hidden', background: 'rgba(12,36,46,.62)', border: '1px solid rgba(201,165,90,.55)'});
      card.append(img('zone_' + f0.zoneId, 10, 10, 200, 120, {borderRadius: '10px', objectFit: 'cover'}),
        text(`${REALMS[r]} · ${f0.name}`, 230, 14, 640, 42, {textAlign: 'left'}, 't gold'),
        text(`画面上一场约 ${f0.shown} 只妖兽 · 主掉：${z.name ?? ''}`, 230, 66, 640, 26, {textAlign: 'left', color: '#ffe08a', fontSize: '25px'}),
        text(`越往后妖兽越强，倒下就结束，已得奖励保留`, 230, 100, 640, 24, {textAlign: 'left', color: '#a9c0d6', fontSize: '23px'}));
      rows.forEach((f, k) => {
        const ry = 146 + k * 86, fee = (S.adventureStarts ?? 0) < (FAC?.freeRuns ?? 0) ? 0 : f.fee, on = best?.id === f.id;
        const tag = !f.gate ? ['打不动', '#ff7a6a'] : f.q < 1 ? [`约打到 ${Math.round(f.q * 100)}% 倒下`, '#ffb46a'] : f.realm < S.realm ? ['稳', '#8fe0a0'] : ['能打完', '#8fe0a0'];
        card.append(div(10, ry, 870, 76, {borderRadius: '12px', background: on ? 'rgba(60,110,100,.55)' : 'rgba(0,0,0,.22)', border: on ? '2px solid #f3d58a' : '1px solid rgba(255,255,255,.08)'}),
          text({normal: '普通', hard: '困难', hell: '地狱'}[f.mode], 24, ry + 18, 90, 36, {color: MODE_C[f.mode], fontWeight: 700, textAlign: 'left'}),
          text(!f.gate ? '妖兽太强，打不动' : `预计灵石 +${fmtNum(f.stones)}`, 120, ry + 8, 420, 30, {textAlign: 'left', color: '#e6efe2'}),
          text(`${tag[0]} · 入场 ${fee ? fmtNum(fee) : '免费'}`, 120, ry + 42, 460, 26, {textAlign: 'left', color: tag[1], fontSize: '24px'}));
        const TC = S.travelCards, rec = TC?.runs?.find(x => x.id === f.id);
        if (!queue && rec && (TC.h1 + TC.h2) > 0) card.append(smallBtn('用 卡', 520, ry + 6, 150, () => useCardSheet(f, rec), TC.usedToday >= TC.perDay));
        if (f.gate) card.append(smallBtn(queue ? '排 队' : '出 发', 690, ry + 6, 170, () => run(async () => {
          toast(await act(queue ? 'queueAdventure' : 'startAdventure', {mapId: f.id})); this.mode = 'start'; this.tier = null; this.key = ''; })));
      });
      list.append(card);
    });
    const rows = realms;
    // 打开时滚到推荐图
    const bi = rows.indexOf(best?.realm); if (bi > 0 && !this.scrolled) { this.scrolled = true; requestAnimationFrame(() => { list.scrollTop = bi * CH; }); }
    if (queue) P.append(smallBtn('返 回', 400, 780, 280, () => { this.mode = 'start'; this.key = ''; this.update(); }));
    else if (S.lastAdventure) P.append(text('上一场：击杀 ' + (S.lastAdventure.shown ?? S.lastAdventure.kills) + ` · 灵石 +${fmtNum(S.lastAdventure.earned)}` + (DROP_TEXT(S.lastAdventure.drops ?? {}) ? ' · ' + DROP_TEXT(S.lastAdventure.drops ?? {}) : ''),
      110, 812, 860, 24, {color: '#a9c0d6', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis'}));
  },
};

// 符箓（w14）：画符（符案）、历练带符、替死符开关。护身符在大境突破时自动补足
function openTalismans() {
  const sh = sheet(300, 1700, '符案 · 画符', '');
  const render = () => { if (!sh.mask.isConnected) return; const V = S.talismans; sh.body.replaceChildren(); if (!V) return;
    const B = sh.body;
    B.append(text(`今日已画 ${V.drawnToday}/${V.dailyLimit} · 每张灵石 ${fmtNum(V.cost)} + ${V.tier}段妖兽材料 ${V.materials} 份（现有 ${V.haveMaterials}）`, 0, 20, 960, 28, {color: '#ffe7a8', fontSize: '25px'}),
      text(`5% 出极品（效果 ×1.5），连续 50 次必出；1% 直接出替死符 · 已连续 ${V.pity} 次未出极品`, 0, 60, 960, 26, {color: '#a9c0d6', fontSize: '23px'}));
    V.kinds.forEach((k, i) => { const y = 110 + i * 190, using = V.use?.kind === k.id;
      B.append(div(0, y, 960, 172, {borderRadius: '16px', background: using ? 'rgba(60,110,100,.55)' : 'rgba(20,60,70,.45)', border: using ? '2px solid #f3d58a' : '1px solid rgba(201,165,90,.5)'}),
        text(k.name, 30, y + 18, 400, 40, {textAlign: 'left'}, 't gold'), text(k.desc + (k.id === 'guard' ? '（大境突破时自动补足到 3 个）' : '（每场 1 张）'), 30, y + 70, 620, 26, {textAlign: 'left', color: '#c4d4dc', fontSize: '23px'}),
        text(`库存 ${k.n} · 极品 ${k.e}`, 30, y + 112, 400, 28, {textAlign: 'left', color: '#ffd27a'}),
        smallBtn('画 1 张', 640, y + 14, 140, () => run(async () => { toast(await act('drawTalisman', {talKind: k.id, quantity: 1})); render(); }), V.drawnToday >= V.dailyLimit),
        smallBtn('画 5 张', 800, y + 14, 140, () => run(async () => { toast(await act('drawTalisman', {talKind: k.id, quantity: 5})); render(); }), V.drawnToday + 5 > V.dailyLimit));
      if (k.id !== 'guard') { const has = k.n + k.e > 0, ep = k.e > 0;
        B.append(smallBtn(using ? '不 带' : ep ? '带极品' : '带 上', 720, y + 96, 220, () => run(async () => { toast(await act('useTalisman', using ? {} : {talKind: k.id, epic: ep})); render(); }), !using && !has)); } });
    const y = 110 + V.kinds.length * 190;
    B.append(div(0, y, 960, 130, {borderRadius: '16px', background: 'rgba(60,30,40,.45)', border: '1px solid rgba(255,140,120,.5)'}),
      text(`替死符 ×${V.death}`, 30, y + 18, 400, 40, {textAlign: 'left', color: '#ffb0a0'}, 't'), text('历练倒下时自动生效，满血原地继续；只能画符时 1% 遇到', 30, y + 74, 640, 26, {textAlign: 'left', color: '#c4d4dc', fontSize: '23px'}),
      smallBtn(V.deathOn ? '自动带上 ✓' : '不带', 720, y + 34, 220, () => run(async () => { toast(await act('useTalisman', {enabled: !V.deathOn})); render(); })));
  };
  sh.render = render; render();
}
// 历练卡：选 1 小时 / 2 小时，按这张图这一档最近一次完整场的灵石结算
function useCardSheet(f, rec) {
  const TC = S.travelCards, sh = sheet(560, 620, '使用历练卡', '');
  sh.body.append(text(`${REALMS[f.realm]} · ${{normal: '普通', hard: '困难', hell: '地狱'}[f.mode]}：最近一次完整场灵石 ${fmtNum(rec.stones)}`, 0, 10, 960, 34, {color: '#e6efe2'}),
    text('只给灵石，不给掉落和修为；每天最多用 2 张', 0, 60, 960, 28, {color: '#a9c0d6'}));
  [[1, TC.h1], [2, TC.h2]].forEach(([h, n], i) => sh.body.append(smallBtn(`${h} 小时卡（${n} 张）→ +${fmtNum(rec.stones * h)}`, 130, 140 + i * 130, 700, () => run(async () => {
    toast(await act('useCard', {quantity: h, mapId: f.id})); sh.close(); fxBurst('fx_upgrade'); }), !n)));
}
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
  const box = xFrame(45, 960, 1080, 1260);
  scr.panel = div(45, 960, 1080, 1260); stage.append(box, scr.panel); scr.key = '';
}
const row = (P, y, h) => P.append(div(110, y, 860, h, {borderRadius: '14px', background: 'rgba(20,60,70,.45)', border: '1px solid rgba(201,165,90,.5)'}));
const TALENT_COLOR = {凡骨: '#cfd6d2', 灵根: '#8fe0a0', 地灵根: '#7fc8ff', 天灵根: '#ffd27a'};

SCREENS.market = {
  seal: '坊市', back: 'home', tab: 0,
  build() { facilityFrame(this, 'bg_market'); },
  update() {
    if (!this.panel) return;
    const key = JSON.stringify([this.tab, S.herbs, S.seeds, S.seedPurchases, S.herbSales, S.spiritStones, S.pills, S.realm]); if (key === this.key) return; this.key = key;
    const P = this.panel; P.replaceChildren();
    P.append(text('坊市', 0, 74, 1080, 46, {}, 't gold'));
    ['货 架', '出售灵草'].forEach((n, i) => { const on = i === this.tab, c = tap(250 + i * 300, 150, 280, 70, () => { this.tab = i; this.key = ''; this.update(); });
      c.append(div(0, 0, 280, 70, {borderRadius: '35px', background: on ? 'linear-gradient(#f3d58a,#b8873a)' : 'rgba(10,30,40,.6)', border: '2px solid #c9a55a'}), text(n, 0, 16, 280, 32, {color: on ? '#3a2208' : '#e6efe2'})); P.append(c); });
    let y = 260;
    if (this.tab === 0) {
      const offers = FAC?.seedOffers ?? [], day = Math.floor(now() / 86400000), bought = S.seedPurchases?.day === day ? S.seedPurchases.counts : {};
      // 大境专属丹（变更补丁第 5 条）：系统只卖下一关要用的那种，下 / 中 / 上三品；极品只能自炼
      const rs = S.realmPillShop;
      if (rs) { const GC = ['#7be07b', '#6fb8ff', '#c78cff'];
        row(P, y, 226); P.append(img('pill_bt_2', 130, y + 14, 90, 90, {objectFit: 'contain'}), text(`${rs.name}（突破进入${rs.realmName}${rs.gate ? ' · 段门' : ''}）`, 240, y + 14, 700, 38, {textAlign: 'left'}, 't gold'),
          text(rs.gate ? '段门服丹成功率 下 50% / 中 65% / 上 80%；成败都消耗' : '突破成功率 下 +10% / 中 +20% / 上 +30%；成败都消耗', 240, y + 62, 700, 26, {textAlign: 'left', color: '#a9c0d6'}));
        rs.offers.forEach((o, i) => { const held = S.pills?.[o.id] ?? 0; P.append(smallBtn(`${o.grade} ${fmtNum(o.price)}`, 130 + i * 280, y + 136, 260, () => run(async () => toast(await act('buyRealmPill', {pillId: o.id}))), S.spiritStones < o.price),
          ...(held ? [text(`已有 ${held}`, 130 + i * 280, y + 200, 260, 22, {color: GC[i]})] : [])); });
        y += 242; }
      if (!offers.length) return P.append(img('icon_seed_bag', 440, y + 20, 200), text('种子货架待配置', 0, y + 280, 1080, 38, {}, 't gold'));
      for (const o of offers) { const left = o.dailyLimit - (bought[o.id] ?? 0);
        row(P, y, 110); P.append(img('icon_seed_bag', 130, y + 10, 90, 90, {objectFit: 'contain'}), text(`${o.tier}段灵草种子`, 240, y + 14, 400, 38, {textAlign: 'left'}, 't gold'),
          text(`单价 ${fmtNum(o.price)} 灵石 · 今日还可买 ${left}`, 240, y + 64, 460, 26, {textAlign: 'left', color: '#a9c0d6'}),
          smallBtn('买 1 粒', 730, y + 22, 220, () => left <= 0 ? toast('今日已达限购') : run(async () => { const was = {...(S.seedNames?.[o.tier] ?? {})}; await act('buySeeds', {offerId: o.id, quantity: 1});
            const got = Object.entries(S.seedNames?.[o.tier] ?? {}).find(([id, n]) => n > (was[id] ?? 0)); toast(got ? `开袋：得到 ${CAT.herbs.find(h => h.id === got[0])?.name ?? got[0]}种子` : '买到 1 粒种子'); }), left <= 0));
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
  build() { facilityFrame(this, 'bg_vein'); this.orb = img(ART.vein_orb ? 'vein_orb' : 'vein_aura', 450, 560, 270, null, {animation: 'float 5s ease-in-out infinite'}); stage.append(div(400, 520, 370, 370, {borderRadius: '50%', background: 'radial-gradient(closest-side,rgba(90,240,210,.45),rgba(90,240,210,0))', pointerEvents: 'none'}), this.orb); },
  update() {
    if (!this.panel) return;
    const v = S.veinPanel ?? {}, key = JSON.stringify([v, Math.floor(S.qi), S.spiritStones]); if (key === this.key) return; this.key = key;
    const P = this.panel; P.replaceChildren();
    const pct = Math.min(1, (S.qi ?? 0) / (v.qiMax || 1));
    P.append(text(`灵脉 ${v.level ?? 1} 级`, 0, 74, 1080, 46, {}, 't gold'),
      text(`灵脉决定灵气容量和吐纳速度：每级吐纳 +4%，现在 ×${(1 + .04 * ((v.level ?? 1) - 1)).toFixed(2)}${S.cultivation?.xpRateMax ? `（本境界升满的 ${Math.round(100 * S.cultivation.xpRate / S.cultivation.xpRateMax)}%）` : ''}`, 0, 140, 1080, 26, {color: '#a9c0d6'}),
      text(`灵气 ${fmtNum(Math.max(0, Math.floor(S.qi ?? 0)))} / ${fmtNum(v.qiMax ?? 0)}`, 0, 230, 1080, 34, {}, 't gold'),
      img('bar_qi_frame', 190, 270, 700),
      div(270, 352, 540, 40, {background: 'rgba(0,0,0,.35)', borderRadius: '20px'}),
      div(270, 352, 540 * pct, 40, {background: 'linear-gradient(90deg,#2fa8b4,#9ff0e8)', borderRadius: '20px', boxShadow: '0 0 18px rgba(120,240,220,.6)'}));
    const cost = v.upgradeCost;
    P.append(text(cost == null ? '已达当前境界上限，突破大境后可继续升级' : `升到 ${v.level + 1} 级：灵气上限 ${fmtNum(v.qiMax)} → ${fmtNum(v.nextQiMax)} · 吐纳 +4% · 需 ${fmtNum(cost)} 灵石`, 0, 520, 1080, 30, {color: '#cfe0d0'}),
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
      text(`每趟 ${e.tripHours ?? 4} 小时，带回灵石，偶有一段种子；歇得越久带回越多（最多 3 份），每天合计 ${e.tripsPerDay ?? 6} 份`, 0, 140, 1080, 26, {color: '#a9c0d6'}));
    const rc = e.recruitCost, rb = rc == null ? '门庭人数已满，营造升级可扩容' : e.recruitedToday ? '今日已招募，明天再来' : S.spiritStones < rc ? '灵石不足' : null;
    P.append(img('icon_recruit', 120, 180, 80), text(rc == null ? '门庭已满' : `招募一名弟子需 ${fmtNum(rc)} 灵石（资质随机）`, 210, 214, 500, 28, {textAlign: 'left'}),
      smallBtn('招 募', 730, 196, 220, () => rb ? toast(rb) : run(async () => toast(await act('recruit'))), !!rb));
    if (!ds.length) return P.append(text('还没有弟子', 0, 420, 1080, 34, {color: '#a9c0d6'}));
    ds.forEach((d, i) => { const y = 300 + i * 150, ready = d.task && t >= d.task.readyAt;
      row(P, y, 132);
      const face = div(122, y + 8, 116, 116, {borderRadius: '58px', overflow: 'hidden', border: `3px solid ${TALENT_COLOR[d.talent]}`, background: '#0b1a2c'});
      face.append(img('disciple_' + (i % 3 + 1), -20, 0, 156, 156 * ASP['disciple_' + (i % 3 + 1)])); P.append(face);
      P.append(text(`弟子 ${i + 1}`, 256, y + 16, 200, 36, {textAlign: 'left'}, 't gold'), text(d.talent, 400, y + 18, 200, 34, {textAlign: 'left', color: TALENT_COLOR[d.talent]}),
        text(d.task ? (ready ? `已归来，可领取 ${fmtNum(d.task.coins)} 灵石${d.task.seeds ? ` · 种子 ${d.task.seeds}` : ''}` : `外出中（${d.task.shares ?? 1} 份）· ${fmtTime(d.task.readyAt - t)} 后归来`)
          : d.tripsLeft > 0 ? `这趟带回 ${d.nextShares ?? 1} 份 · 约 ${fmtNum((d.tripCoins ?? d.coins) * (d.nextShares ?? 1))} 灵石 · 今日还剩 ${d.tripsLeft} 份` : '今日 6 份已领满，明日再派', 256, y + 74, 460, 26, {textAlign: 'left', color: '#a9c0d6'}));
      const left = d.tripsLeft ?? (d.dispatchedToday ? 0 : 1);
      const why = left <= 0 ? '今日派遣次数已满' : e.seedsFull ? '种子已有 30 粒，暂不派遣' : S.spiritStones < (e.tripCost ?? e.dispatchCost) ? '灵石不足' : null;
      const go = n => why ? toast(why) : run(async () => toast(await act('dispatch', {discipleId: d.id, trips: n})));
      if (ready) P.append(smallBtn('领 取', 730, y + 30, 220, () => run(async () => toast(await act('claimDispatch', {discipleId: d.id})))));
      else if (!d.task) P.append(smallBtn('派 遣', 730, y + 30, 220, () => go(1), !!why));
    });
  },
};


// ======================================================================
// 悬赏阁（任务系统，Louis 2026-12-01）：每日 5 张 / 宗门委托每周 3 张 / 急报 / 令牌商店。数据全在服务器（questView）
// ======================================================================
const QCOL = ['#e6e6e6', '#7be07b', '#6fb8ff', '#d9a0ff'];
const questIcon = (q, x, y, s) => { const [t, v] = String(q.icon ?? '').split(':');
  if (t === 'mon') { const i = new Image(); i.src = `lilian/mon/${v}_idle.webp`; i.onerror = () => { i.src = 'lilian/img/wolf_idle.webp'; }; Object.assign(i.style, {position: 'absolute', left: x + 'px', top: y + 'px', width: s + 'px', height: s + 'px', objectFit: 'contain'}); return i; }
  const k = t === 'zone' ? 'zone_' + v : t === 'herb' ? herbKeyOf(v) : t === 'pill' ? iconOfPill(v) : v;
  return img(ART[k] ? k : 'icon_book', x, y, s, s, {objectFit: t === 'zone' ? 'cover' : 'contain', borderRadius: t === 'zone' ? '12px' : '0'}); };
const QGO = {chain: 'field', kill: 'adventure', boss: 'adventure', killAny: 'adventure', clear: 'adventure', herb: 'field', harvest: 'field', care: 'field', pill: 'alchemy', craft: 'alchemy', furnace: 'alchemy',
  sell: 'market', dispatch: 'gate', enhance: 'profile', breakthrough: 'cultivate'};
const rewardText = rw => [rw.stones && `灵石 ${fmtNum(rw.stones)}`, rw.tokens && `令牌 ${rw.tokens}`, rw.seeds && `种子 ×${rw.seeds}`, rw.enhance && `强化石 ×${rw.enhance}`, rw.pages && `残页 ×${rw.pages}`, rw.wash && `洗练石 ×${rw.wash}`, rw.recipe && '丹方 1 张'].filter(Boolean).join(' · ');
const QUEST = {tab: 0, seenUrgent: new Set(JSON.parse(localStorage.getItem('yimai-urgent') ?? '[]')), add: {}};
function questReceive() {
  QUEST.add = {};
  for (const u of S?.questView?.urgent ?? []) if (!u.claimed && !u.expired && !QUEST.seenUrgent.has(u.id)) {
    QUEST.seenUrgent.add(u.id); try { localStorage.setItem('yimai-urgent', JSON.stringify([...QUEST.seenUrgent].slice(-20))); } catch {}
    setTimeout(() => toast(`【急报】${u.desc}，两小时内完成赏金翻倍！`), 600); }
  QUEST.sheet?.render?.();
}
// ===== 图鉴 + 神宠（Louis 2026-12-02：修炼页一个图鉴入口，别处的图鉴都归到这里；神宠修炼页跟着走、历练骑着赶路）=====
const PETS = [
  {id: 'deer', n: '冰魄雪鹿', g: 0, d: '雪域灵鹿，鹿角凝冰，踏雪而行，周身流转淡蓝冰纹。性情温顺，是修士最常见的随身灵宠。', how: '开局赠送'},
  {id: 'lion', n: '赤焰狻猊', g: 0, d: '狮形神兽，鬃毛是燃烧的赤金火焰，额生独角。性烈护主，奔走时火光拖出长尾。'},
  {id: 'tiger', n: '啸天雷虎', g: 0, d: '银白巨虎，周身青紫雷纹。一声长啸雷光缠尾，山中百兽闻声退避。'},
  {id: 'luan', n: '青鸾', g: 1, sky: 70, d: '青碧神鸟，尾翎如飘带，鸣声清越。相传见青鸾者，仙缘将至。'},
  {id: 'fox', n: '九尾天狐', g: 1, d: '上古灵狐之尊，九尾如扇，额心一点朱纹。通晓人心，灵性极高。'},
  {id: 'baize', n: '白泽', g: 1, d: '通万物之灵的瑞兽，知天下异兽之情。性情温和聪慧，伴主修行。'},
  {id: 'turtle', n: '镇海玄武', g: 2, d: '墨绿巨龟，背负古篆阵纹，玄蛇缠身。足踏海浪，可镇一方水脉。'},
  {id: 'kun', n: '北冥鲲', g: 2, sky: 90, d: '北冥有鱼，其名为鲲。深海蓝身缀满星点，鳍如云翼，游于九天。'},
  {id: 'peng', n: '金翅大鹏', g: 2, sky: 80, d: '金羽巨鸟，双翅如金刃，一振九万里。目光所及，妖邪难藏。'},
  {id: 'dragon', n: '应龙', g: 3, sky: 90, d: '生有双翼的神龙，金鳞流光。上古助禹治水，万兽之尊。'}];
const PET_GRADE = [{n: '灵品', c: '#8ff0b0', bg: 'linear-gradient(#3a9a68,#16503a)'}, {n: '仙品', c: '#d9a8ff', bg: 'linear-gradient(#9a5cd0,#4a2470)'},
  {n: '神品', c: '#ffc27a', bg: 'linear-gradient(#d0702a,#6a2a10)'}, {n: '至尊', c: '#fff0a0', bg: 'linear-gradient(90deg,#d94a4a,#e8b43a,#4ac07a,#4a8ad9,#b04ad9)'}];
const petOf = id => PETS.find(p => p.id === id);
const petOwned = () => S?.pet?.owned ?? ['deer'];
const petActive = () => (S?.pet ? S.pet.active : 'deer') ?? null;
const petSrc = (id, part) => `lilian/pet/${id}_${part}.webp`;
const rawImg = (src, x, y, w, h, extra) => { const i = img('', x, y, w, h, extra); i.src = src; return i; };
const MON_NAMES = [['青狼', '獠牙野猪', '赤尾狐', '山野毒蜂群', '黑风熊王'], ['影豹', '铁甲蜥', '青鳞蛇', '尸蝠群', '碧眼蟒王'],
  ['骨狼', '石傀儡', '游魂', '蚀金蚁群', '遗迹守护者'], ['雷翼鹰', '玄龟', '云中鹤妖', '幻蝶群', '雷鹏王'], ['炎狮', '熔岩巨人', '冰魄狐', '火鸦群', '赤炎麒麟'],
  ['魔将', '天兵傀儡', '虚空鳐', '天魔虫群', '堕天魔君'], ['噬星蛟', '混沌兽', '虚无之影', '太古凶虫群', '饕餮']];
const MON_ART = new Set('m11 m12 m13 m14 m15 m21 m22 m23 m24 m25 m31 m32 m33 m34 m35 m41 m42 m43 m44 m45 m51 m52 m53 m54 m55 m61 m62 m63 m64 m65 m71 m72 m73 m74 m75'.split(' '));
const SEG = ['一', '二', '三', '四', '五', '六', '七'];
// 每一类：条目列表 { id, name, art(图), raw(是不是直接给地址), got, q(颜色档), lines(详情文字) }
const CODEX = {tab: 0, sheet: null};
// 图鉴六录（w11_codex）：数据来自服务器 S.codex6（已登记、可登记、当前加成）；got = 已登记，can = 现在就能登记
const pctTxt = (v, d = 1) => `${v >= 0 ? '+' : '−'}${Math.abs(v * 100).toFixed(d)}%`;
const SLOT_CN = {weapon: '武器', robe: '法衣', charm: '护符', shoes: '鞋履'}, SLOT_IDX = ['weapon', 'robe', 'charm', 'shoes'];
const FORM_CN = ['常见', '精英', '凶厉', '异种'], FORM_TINT = ['', 'hue-rotate(40deg) saturate(1.4)', 'hue-rotate(-30deg) saturate(1.8) brightness(1.05)', 'hue-rotate(170deg) saturate(1.6)'];
const codexTabs = () => {
  const X = S?.codex6 ?? {}, B = X.bonus ?? {}, N = B.counts ?? {}, seen = S?.codex ?? {}, has = (k, id) => (seen[k] ?? []).includes(id);
  const reg = (k, id) => (X[k] ?? []).includes(id);
  const herbs = (CAT.herbs ?? []).map(h => { const got = reg('herb', h.name), have = X.herbHave?.[h.name] ?? 0;
    return {id: h.id, name: h.name, art: herbKeyOf(h.id), got, seen: got || has('herb', h.name), can: !got && have >= 8, q: Math.min(6, h.tier ?? 1),
      act: {kind: 'herb', herbId: h.id}, cost: '交 8 株', lines: [`${h.tier ?? 1} 阶灵草 · 库存 ${have} 株`, got ? '已登记' : '登记：首次交 8 株（先交年份、品质低的）', '获得：灵田种植 · 签到 · 坊市']}; });
  const pillIds = X.pillSlots ?? [], extra = X.extraPills ?? [];
  const pills = [...pillIds, ...extra].map(id => { const p = pillOf(id) ?? {name: id}, ex = extra.includes(id), got = ex ? reg('extra', id) : reg('pill', id), have = S?.pills?.[id] ?? 0;
    return {id, name: p.name, art: iconOfPill(id), got, seen: got || has('pill', id), can: !got && have > 0, q: qOfPill(p.grade), act: {kind: 'pill', pillId: id}, cost: '交 1 颗',
      lines: [`${p.grade ?? ''} · ${PILL_USE[p.kind] ?? '仅供收藏'} · 库存 ${have}`, got ? '已登记' : '登记：交 1 颗', ex ? '获得：七段历练掉落 · 稀有收藏' : '获得：丹房炼制']}; });
  const gears = [];
  for (let t = 1; t <= 7; t++) SLOT_IDX.forEach((slot, si) => { for (let g = 0; g < 5; g++) { const key = `${t}-${si}-${g}`, got = reg('gear', key), spare = X.spareGear?.[key];
    gears.push({id: key, name: `${t}阶${SLOT_CN[slot]}`, art: gearIcon(slot, t), got, seen: got || !!spare, can: !got && !!spare, q: g, act: {kind: 'gear', equipmentId: spare}, cost: '交 1 件',
      lines: [`${t} 阶 · ${GRADE_NAME[g] ?? ''} · ${SLOT_CN[slot]}`, got ? '已登记' : spare ? '登记：交一件没穿的（储物戒里有）' : '登记：交一件没穿的同阶同品装备', '获得：历练掉落 · 签到 · 宝箱']}); } });
  const gfs = (CAT.manuals ?? []).map(m => { const id = m.gongfa_id ?? m.id; return {id, name: m.name ?? id, art: gfIconKey(id), got: !!(S?.ownedManuals ?? {})[id], q: qOfGf(m.quality),
    lines: [`${m.quality ?? ''}品功法${m.min_realm ? ` · ${m.min_realm}可修` : ''}`, '学会即登记，不用交东西', '获得：历练掉落残页，十页合成一部']}; });
  const kills = X.bandKills ?? {}, need = X.monKills ?? 200, mats = S?.loot?.materials ?? {};
  const mons = MON_NAMES.flatMap((row, t) => row.map((n, s) => { const id = `m${t + 1}${s + 1}`, cells = X.mon?.[t + 1] ?? 0;
    const forms = FORM_CN.map((_, f) => f * 5 + s < cells), lit = forms.filter(Boolean).length, next = cells < 20 && cells % 5 === s;
    return {id, name: n, raw: MON_ART.has(id) ? `lilian/mon/${id}_idle.webp` : 'lilian/img/wolf_idle.webp', got: lit > 0, seen: lit > 0 || has('mon', id), boss: s === 4, forms,
      can: next && (kills[t + 1] ?? 0) >= need && (mats[t + 1] ?? 0) >= 5, act: {kind: 'mon', tier: t + 1}, cost: '交 5 份妖材',
      lines: [`${SEG[t]}段${s === 4 ? '首领' : '妖兽'} · 已点亮 ${lit}/4 形态（${FORM_CN.filter((_, f) => forms[f]).join('、') || '无'}）`,
        `本段累计击杀 ${fmtNum(kills[t + 1] ?? 0)} / ${fmtNum(need)} · ${SEG[t]}段妖材 ${mats[t + 1] ?? 0} 份`,
        `击杀满 ${fmtNum(need)} 后每交 5 份本段妖材点亮一格，按 常见 → 精英 → 凶厉 → 异种 依次点亮`]}; }));
  const chaps = (X.chapters ?? []).map((n, i) => ({id: 'ch' + i, name: n, art: ART['fate_' + i] ? 'fate_' + i : 'ui_star', got: (X.chap ?? []).includes(i),
    lines: [`第 ${i + 1} 章 · ${n}`, '机缘事件发生时自动登记，不用交东西', ['修炼时顿悟', '灵田收获出现变异', '炼成极品丹药', '历练中遇到机缘', '派遣弟子带回稀有种子'][i] ?? '']}));
  const maps = (FAC?.maps ?? []).map(m => ({id: m.id, name: m.name, art: 'zone_' + m.zoneId, got: (S?.mapsSeen ?? []).includes(m.id),
    lines: [`${m.tier}段第 ${m.layer} 张 · ${m.zoneName ?? ''}`, '历练图鉴加成（灵石 +2%／6 张，最多 +14%）随历练改版一起上线']}));
  const own = new Set(petOwned());
  const pets = PETS.map(p => ({id: p.id, name: p.n, raw: ART['pet_' + p.id + '_sit']?.src ?? petSrc(p.id, 'walk'), got: own.has(p.id), pet: p}));
  const nx = (have, step, what) => `再登记 ${step - have % step} 个：${what}`;
  return [
    ['灵草', herbs, 4, `生长 ${pctTxt(B.grow - 1)} · 产量 ${pctTxt(B.yield - 1)}`, N.herb >= 60 ? '百草录已集齐' : nx(N.herb ?? 0, 10, '产量 +2%')],
    ['丹药', pills, 4, `炉时 ${pctTxt(B.furnTime - 1)} · 成功率 +${(B.succPp ?? 0).toFixed(0)}% · 炼丹经验 ${pctTxt(B.alchExp - 1, 0)}`, N.pill >= 53 ? '百丹录已集齐' : nx(N.pill ?? 0, 10, '成功率 +1%、炼丹经验 +2%')],
    ['装备', gears, 5, `攻 ${pctTxt(B.atk ?? 0, 2)} 防 ${pctTxt(B.def ?? 0, 2)} 血 ${pctTxt(B.hp ?? 0, 2)} · 闪避 +${(B.dodgePp ?? 0).toFixed(2)} 暴击 +${(B.critPp ?? 0).toFixed(2)}`,
      '每部位登记满 5/10/20/30/35 件有阶段奖励；同一品级 28 件集齐再加；身上装备强化越高加得越多（最多 ×1.5）'],
    ['功法', gfs, 4, `修炼速度 ${pctTxt(B.cult - 1, 2)}`, N.gf >= 92 ? '万法录已集齐' : `每部 +0.05%，每 10 部再 +0.5%，92 部集齐再 +0.9%`],
    ['妖兽', mons, 5, `对妖伤害 ${pctTxt(B.dmgVs - 1, 2)} · 承伤 ${pctTxt(B.dmgTaken - 1)}`, `每格 +0.04% 对妖伤害；每满 20 格承伤 −0.4%；一段 20 格集齐运气 +5`],
    ['天机', chaps, 3, `运气 ${B.luck ?? 0} · 机缘 ×${(B.fateMult ?? 1).toFixed(2)}`, '运气来自：天机每章 +5、万妖每段集齐 +5、百兵集齐 +20、万法集齐 +20'],
    ['地图', maps, 3, '历练过的地图会点亮', '历练图鉴加成随历练改版一起上线'],
    ['神宠', pets, 3, '选一只随身：修炼页陪着你，历练当坐骑', '纯外观，不加属性'],
    ['洞天', null, 3, '', '']];
};
const codexCount = () => codexTabs().reduce((a, [, l]) => a + (l ? l.filter(e => e.got).length : 0), 0);
// 红点：有能登记的（交了就有加成）
const codexFresh = () => codexTabs().some(([, l]) => l?.some(e => e.can));
function openCodex(tab) {
  if (tab != null) CODEX.tab = tab;
  try { localStorage.setItem('yimai-codex-seen', String(codexCount())); } catch {}
  SCREENS.cultivate.codexDot?.();
  const sh = sheet(150, 2150, '万象图鉴', ''); CODEX.sheet = sh;
  const render = () => {
    const tabs = codexTabs(), B = sh.body; B.replaceChildren();
    tabs.forEach(([n, list], i) => { const on = i === CODEX.tab, c = tap(i * 107.5, 0, 100, 72, () => { CODEX.tab = i; render(); }), dot = list?.some(e => e.can);
      c.append(div(0, 0, 100, 72, {borderRadius: '14px', background: on ? 'linear-gradient(#f6dc94,#c08c3a)' : 'linear-gradient(#1e4a46,#0e2a2c)', border: `2px solid ${on ? '#fff0b8' : '#8a7340'}`,
        boxShadow: on ? '0 0 18px rgba(255,214,120,.55)' : 'none'}));
      const tk = 'tab_' + ['herb', 'pill', 'gear', 'gf', 'mon', 'fate', 'map', 'pet', 'dojo'][i];
      if (ART[tk]) c.append(img(tk, 4, 14, 44, 44), text(n, 44, 22, 54, 28, {fontSize: '24px', color: on ? '#3a2208' : '#d6e6dc', fontWeight: on ? 700 : 400, whiteSpace: 'nowrap'}));
      else c.append(text(n, 0, 18, 100, 36, {fontSize: '30px', color: on ? '#3a2208' : '#d6e6dc', fontWeight: on ? 700 : 400}));
      if (dot) c.append(div(82, -4, 20, 20, {borderRadius: '50%', background: '#e8453c', border: '2px solid #fff3c4'}));
      B.append(c); });
    const [name, list, cols, now1, next1] = tabs[CODEX.tab];
    const box = el('div', 'scroll', {left: '0px', top: list ? '250px' : '110px', width: '960px', height: list ? '1670px' : '1810px'}); B.append(box);
    if (!list) { SCREENS.cultivate.galleryInto(box, () => sh.close()); return; }
    const cnt = name === '妖兽' ? [S?.codex6?.bonus?.counts?.monster ?? 0, 140] : [list.filter(e => e.got).length, list.length];   // 万妖录按格数（每段 20 格）
    const got = cnt[0], cans = list.filter(e => e.can).length;
    // 顶部：已登记几个、当前加成、下一档
    B.append(text(`已登记 ${got} / ${cnt[1]}`, 0, 92, 300, 34, {textAlign: 'left', color: '#ffe7a8'}),
      div(250, 104, cans ? 430 : 710, 16, {borderRadius: '8px', background: 'rgba(0,0,0,.55)', border: '2px solid #a8874a'}),
      div(252, 106, (cans ? 426 : 706) * got / Math.max(1, cnt[1]), 12, {borderRadius: '6px', background: 'linear-gradient(90deg,#3fc8a0,#f3d58a)'}),
      text('当前：' + now1, 0, 142, 960, 32, {textAlign: 'left', color: '#bff0d8', fontSize: '28px', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis'}),
      text(next1, 0, 188, 960, 30, {textAlign: 'left', color: '#c4d4dc', fontSize: '24px', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis'}));
    if (cans) B.append(smallBtn(`一键登记 ${cans}`, 700, 84, 260, () => run(async () => { toast(await act('codexReg', {kind: 'all'})); render(); SCREENS.cultivate.codexDot?.(); })));
    const cw = cols === 3 ? 306 : cols === 5 ? 180 : 228, gap = (960 - cols * cw) / (cols - 1), ch = cw * 4 / 3;
    list.forEach((e, i) => { const x = (i % cols) * (cw + gap), y = Math.floor(i / cols) * (ch + 20);
      const active = e.pet && petActive() === e.id;
      const b = tap(x, y, cw, ch, () => codexDetail(e, name, render)), lit = e.got || e.seen || e.can;
      b.append(img(lit || e.raw ? 'ui_codex_card' : 'ui_codex_lock', 0, 0, cw, ch, e.got ? {} : lit ? {opacity: .55} : e.raw ? {opacity: .35} : {}));
      const pad = cw * .12, iw = cw - pad * 2, ih = ch * .62;
      if (e.raw) b.append(rawImg(e.raw, pad, ch * .1, iw, ih, {objectFit: 'contain', opacity: e.got ? 1 : lit ? .5 : .18}));
      else if (e.art && lit) b.append(img(e.art, pad + iw * .15, ch * .14, iw * .7, ih * .8, {objectFit: 'contain', opacity: e.got ? 1 : .45}));
      if (e.forms) e.forms.forEach((on, f) => b.append(div(cw / 2 - 46 + f * 24, ch * .7, 18, 18, {borderRadius: '50%', border: '2px solid #d6b46c', background: on ? ['#e8e2c8', '#7be07b', '#ff8a5a', '#c78cff'][f] : 'rgba(0,0,0,.5)'})));
      if (e.can) b.append(div(cw - 96, 8, 88, 34, {borderRadius: '17px', background: 'linear-gradient(#ffe08a,#d99a2a)', border: '2px solid #fff3c4', boxShadow: 'none'}),
        text('可登记', cw - 96, 11, 88, 28, {fontSize: '20px', color: '#4a2a06', fontWeight: 700}));
      b.append(div(cw * .08, ch * .78, cw * .84, ch * .13, {borderRadius: '10px', background: e.got ? 'rgba(20,48,44,.82)' : 'rgba(20,20,22,.7)', border: '1px solid rgba(214,180,108,.6)'}),
        text(lit ? e.name : '？？？', cw * .08, ch * .78 + (ch * .13 - 30) / 2, cw * .84, 30, {fontSize: cw > 260 ? '28px' : cw < 200 ? '20px' : '24px', color: e.got ? (e.q != null ? QCOLOR[e.q] ?? '#fff' : '#f4ead0') : lit ? '#b8b0a0' : '#8a8a8a',
          whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis'}));
      if (e.pet) { const G = PET_GRADE[e.pet.g]; b.append(div(cw - 92, 14, 80, 40, {borderRadius: '20px', background: G.bg, border: '2px solid #f3d58a', opacity: e.got ? 1 : .6}),
        text(G.n, cw - 92, 18, 80, 30, {fontSize: '22px', color: '#fff', textShadow: '0 1px 2px #000'})); }
      if (e.boss) b.append(text('首领', 12, 12, 70, 30, {fontSize: '22px', color: '#ffb0a0', textShadow: '0 1px 3px #000'}));
      if (active) { b.prepend(img('ui_codex_card_on', -cw * .08, -ch * .08, cw * 1.16, ch * 1.16, {pointerEvents: 'none'}));
        b.append(div(cw / 2 - 70, ch * .66, 140, 38, {borderRadius: '19px', background: 'linear-gradient(#f6dc94,#c08c3a)'}), text('随身中', cw / 2 - 70, ch * .66 + 4, 140, 30, {fontSize: '22px', color: '#3a2208'})); }
      box.append(b); });
    box.append(div(0, Math.ceil(list.length / cols) * (ch + 20) + 40, 10, 10));
  };
  CODEX.render = render; render();
}
function codexDetail(e, cat, back) {
  const sh = sheet(240, 1900, cat === '神宠' ? '神宠图鉴' : cat + '图鉴', ''), B = sh.body;
  B.append(div(60, 0, 840, 760, {borderRadius: '30px', background: 'radial-gradient(60% 55% at 50% 55%,rgba(180,230,255,.35),rgba(10,30,40,.0) 70%)'}));
  if (e.raw) B.append(rawImg(e.got || e.pet ? e.raw : '', 80, 40, 800, 660, {objectFit: 'contain', opacity: e.got ? 1 : .25}));
  else if (e.art) B.append(img(e.art, 280, 120, 400, 400, {objectFit: 'contain'}));
  B.append(div(230, 740, 500, 100, {borderRadius: '50px', background: 'linear-gradient(#24584f,#0f2e2c)', border: '3px solid #d6b46c', boxShadow: '0 0 24px rgba(214,180,108,.4)'}),
    text(e.got || e.seen || e.can ? e.name : '？？？', 230, 762, 500, 56, {fontSize: '48px', color: '#ffe7a8', letterSpacing: '6px'}, 'cal'));
  let y = 870;
  if (e.pet) { const G = PET_GRADE[e.pet.g]; B.append(div(400, y, 160, 54, {borderRadius: '27px', background: G.bg, border: '2px solid #f3d58a'}), text(G.n, 400, y + 10, 160, 34, {color: '#fff', textShadow: '0 1px 3px #000'})); y += 90; }
  const lines = e.pet ? [e.pet.d] : e.lines ?? [];
  const card = div(40, y, 880, e.pet ? 420 : 260, {borderRadius: '24px', background: 'rgba(250,244,226,.94)', border: '3px solid #c9a55a', boxSizing: 'border-box', padding: '34px 44px', color: '#3a3020', fontSize: '32px', lineHeight: '54px', textAlign: 'left'});
  card.className += ' t';
  card.append(el('div', null, null, lines[0] ?? ''));
  if (e.pet) {
    card.append(el('div', null, {marginTop: '18px', fontSize: '28px', color: '#5a4a2a'}, '随身：修炼页陪你四处走动　坐骑：历练赶路骑着它'),
      el('div', null, {marginTop: '10px', fontSize: '28px', color: '#2f6a58'}, '获取途径：' + (e.pet.how ?? '暂未开放 · 敬请期待')));
  } else lines.slice(1).forEach(l => card.append(el('div', null, {marginTop: '10px', fontSize: '28px', color: '#5a4a2a'}, l)));
  B.append(card); y += (e.pet ? 420 : 260) + 50;
  if (e.act && !e.got) B.append(e.can ? smallBtn(`登 记（${e.cost}）`, 230, y, 500, () => run(async () => { toast(await act('codexReg', e.act)); fxBurst?.('fx_upgrade'); sh.close(); back?.(); SCREENS.cultivate.codexDot?.(); }))
    : text('还不能登记：' + (e.lines?.[1] ?? ''), 0, y + 20, 960, 34, {color: '#9aa4ac', fontSize: '26px'}));
  else if (e.act && e.forms && e.can) B.append(smallBtn(`点亮下一格（${e.cost}）`, 230, y, 500, () => run(async () => { toast(await act('codexReg', e.act)); sh.close(); back?.(); })));
  if (e.pet) {
    const on = petActive() === e.id;
    if (!e.got) B.append(text('尚未收服', 0, y + 20, 960, 40, {color: '#9aa4ac'}));
    else if (on) B.append(smallBtn('让它回洞府歇息', 280, y, 400, () => run(async () => { toast(await act('setPet', {petId: null})); petChanged(); sh.close(); back?.(); })));
    else B.append(smallBtn('选为灵宠', 280, y, 400, () => run(async () => { toast(await act('setPet', {petId: e.id})); fxBurst?.('fx_upgrade'); petChanged(); sh.close(); back?.(); })));
  }
}
// 神宠换了：修炼页那只、历练坐骑都跟着换
function petChanged() {
  SCREENS.cultivate.petSpawn?.();
  const p = petOf(petActive());
  if (LIL.L) LIL.L.setMount(p?.id, p?.n, p?.sky);
}
async function openQuests() {
  try { await act('tick'); } catch {}
  const sh = sheet(300, 1840, '悬赏阁', ''); QUEST.sheet = sh;
  const render = () => {
    if (!sh.mask.isConnected) { QUEST.sheet = null; return; }
    const V = S.questView; sh.body.replaceChildren(); if (!V) return sh.body.append(text('悬赏阁还没开张，稍后再来', 0, 200, 960, 36, {color: '#a9c0d6'}));
    const B = sh.body, now0 = now();
    B.append(text(`悬赏令牌 ${V.tokens}　·　连续全勤 ${V.streak} 天${V.streakPct ? `（每日赏金 +${V.streakPct}%）` : ''}`, 0, -40, 960, 30, {color: '#ffe7a8'}));
    const tabs = ['每日悬赏', '宗门委托', '急报', '令牌商店'];
    tabs.forEach((n, i) => { const on = i === QUEST.tab, c = tap(i * 242, 6, 230, 66, () => { QUEST.tab = i; render(); });
      const dot = i === 0 ? [...V.daily, ...(V.trial ?? []), ...(V.chain ?? [])].some(q => q.done && !q.claimed) : i === 1 ? V.weekly.some(q => q.done && !q.claimed) : i === 2 ? V.urgent.some(q => !q.claimed && !q.expired) : false;
      c.append(div(0, 0, 230, 66, {borderRadius: '33px', background: on ? 'linear-gradient(#f3d58a,#b8873a)' : 'rgba(10,30,40,.6)', border: '2px solid #c9a55a'}), text(n, 0, 15, 230, 32, {color: on ? '#3a2208' : '#e6efe2'}));
      if (dot) c.append(img('notify_dot', 196, -8, 40, 40)); B.append(c); });
    const list = el('div', 'scroll', {left: '0px', top: '96px', width: '960px', height: '1330px'}); B.append(list);
    const card = (q, y) => {
      const H = 960 * (ART.ui_quest_card ? ASP.ui_quest_card : .18), box = div(0, y, 960, H + 70);
      if (ART.ui_quest_card) box.append(img('ui_quest_card', 0, 0, 960, H));
      // 品级边框：九宫格拉伸到整张告示卡（四角花饰不变形）
      const fr = 'ui_quest_frame_' + (q.cat === 'w' ? 4 : q.cat === 'u' || q.cat === 'c' ? 3 : q.g + 1);
      if (ART[fr]) box.append(div(-6, -6, 972, H + 12, {boxSizing: 'border-box', borderStyle: 'solid', borderWidth: '38px 80px', borderImage: `url(${ART[fr].src}) 38 80 / 38px 80px stretch`, pointerEvents: 'none'}));
      box.append(questIcon(q, 64, 38, 100));
      const gname = q.cat === 'w' ? '宗门' : q.cat === 'u' ? '急报' : q.cat === 't' ? '试炼' : q.cat === 'c' ? '奇遇' : (S.questView.gradeNames?.[q.g] ?? '') + '品';
      box.append(text(`〔${gname}〕${q.title}`, 200, 22, 560, 38, {textAlign: 'left', color: q.cat === 'u' || q.cat === 'c' ? '#ff9a7a' : q.cat === 'w' || q.cat === 't' ? QCOL[3] : QCOL[q.g], fontWeight: 700}),
        text(q.desc, 200, 70, 560, 28, {textAlign: 'left', color: '#e6efe2', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis'}));
      const have = Math.min(q.need, q.have + (QUEST.add[q.id] ?? 0));
      box.append(div(200, 116, 420, 16, {borderRadius: '8px', background: 'rgba(0,0,0,.5)', border: '1px solid rgba(201,165,90,.5)'}),
        div(200, 116, 420 * have / q.need, 16, {borderRadius: '8px', background: q.done ? 'linear-gradient(90deg,#f3d58a,#ffcf5a)' : 'linear-gradient(90deg,#5fd0a8,#2f9b7c)'}),
        text(`${fmtNum(have)} / ${fmtNum(q.need)}`, 630, 106, 150, 30, {textAlign: 'left', color: '#c4d4dc'}));
      if (q.cat === 'u' && ART.ui_quest_urgent) box.append(img('ui_quest_urgent', 820, -18, 110, 110 * ASP.ui_quest_urgent, {transform: 'rotate(-12deg)', opacity: q.expired ? .4 : 1}));
      box.append(text('赏：' + rewardText(q.reward) + (q.expires && !q.claimed ? (q.expired ? ' · 已过时' : ` · 剩 ${fmtTime(q.expires - now0)}`) : ''), 20, H + 26, 560, 28, {textAlign: 'left', color: '#ffd27a', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis'}));
      const bx = 770, by = H + 22;
      if (q.claimed) box.append(text('已交令', bx, by + 6, 180, 34, {color: '#8a98a0'}));
      else if (q.expired) box.append(text('已过时', bx, by + 6, 180, 34, {color: '#8a98a0'}));
      else if (q.done) box.append(smallBtn('交 令', bx, by - 8, 180, () => run(async () => { const m = await act('claimQuest', {questId: q.id}); toast(m); fxBurst('fx_upgrade'); })));
      else { box.append(smallBtn('前 往', bx, by - 8, 180, () => { sh.close(); if (q.tier) SCREENS.adventure.tier = q.tier; show(QGO[q.type] ?? 'home'); }));
        if (q.cat === 'd' && V.refreshCost != null) box.append(smallBtn(V.refreshCost ? `换 ${fmtNum(V.refreshCost)}` : '换 一张', 580, by - 8, 180, () => run(async () => toast(await act('refreshQuest', {questId: q.id}))))); }
      list.append(box); return H + 110; };
    let y = 0;
    if (QUEST.tab === 0) {
      for (const q of [...(V.chain ?? []), ...(V.trial ?? []), ...V.daily]) y += card(q, y);
      list.append(text(V.chest ? '今日全勤宝箱已领取 ✓' : `5 张全部交令可得全勤宝箱：${rewardText(V.chestReward)}，并累计连续全勤（每天 +5%，最多 +30%，所有悬赏灵石都加）`, 20, y + 10, 920, 28, {textAlign: 'left', color: '#c4d4dc', whiteSpace: 'normal', lineHeight: '40px'})); y += 120;
    } else if (QUEST.tab === 1) { for (const q of V.weekly) y += card(q, y); list.append(text('宗门委托每周一 0 点刷新，目标大、赏金丰厚', 0, y + 10, 960, 28, {color: '#c4d4dc'})); y += 80; }
    else if (QUEST.tab === 2) {
      for (const q of V.urgent) y += card(q, y);
      list.append(text(V.urgentNext ? `下一道急报约在 ${new Date(V.urgentNext).toLocaleTimeString('zh-CN', {hour: '2-digit', minute: '2-digit'})} 发布（全服同时）` : '今天的急报都已发完，明天再来', 0, y + 20, 960, 30, {color: '#c4d4dc'})); y += 100;
    } else {
      if (V.title) { list.append(text(`佩戴中：「${V.title}」`, 40, 0, 600, 34, {textAlign: 'left', color: '#ffe7a8'}), smallBtn('取 下', 700, -10, 220, () => run(async () => toast(await act('questTitle', {title: null}))))); }
      const top = V.title ? 70 : 0;
      V.shop.forEach((o, i) => { const yy = top + i * 150, own = o.title && V.titles?.includes(o.title);
        const lim = o.title ? (own ? '已拥有' : '限购一次 · 纯显示') : o.everyDays ? `每 ${o.everyDays / 7} 周限购 1 次${o.soldOut ? ' · 已买' : ''}` : o.weeklyLimit < 99 ? `本周 ${o.bought}/${o.weeklyLimit}` : '不限购';
        list.append(div(0, yy, 960, 130, {borderRadius: '14px', background: 'rgba(20,60,70,.45)', border: '1px solid rgba(201,165,90,.5)'}));
        list.append(text(o.name, 40, yy + 20, 560, 38, {textAlign: 'left'}, 't gold'), text(`${o.tokens} 令牌 · ${lim}`, 40, yy + 74, 560, 28, {textAlign: 'left', color: '#a9c0d6'}));
        if (own) list.append(smallBtn(V.title === o.title ? '佩戴中' : '佩 戴', 700, yy + 28, 220, () => run(async () => toast(await act('questTitle', {title: o.title}))), V.title === o.title));
        else list.append(smallBtn('兑 换', 700, yy + 28, 220, () => run(async () => toast(await act('questShop', {offerId: o.id}))), o.soldOut || V.tokens < o.tokens)); });
      y = top + V.shop.length * 150 + 20; list.append(text('强化石每周一刷新限购；神宠兑换稍后开放', 0, y, 960, 28, {color: '#c4d4dc'})); y += 60;
    }
    list.append(div(0, 0, 10, y));
  };
  sh.render = render; render();
}
// ---------- 新手引导 ----------
// Louis 2026-12-01 重做：领新手礼包 → 洞府每座岛（灵田、丹房、坊市/营造/灵脉/门庭）→ 人物与装备 → 储物戒 → 功法 → 修炼 → 历练。
// 进度存本机（yimai-guide2），随时可跳过；老玩家不显示。target 是要圈的按钮文字（或 data-guide），nav 是底部第几格
const HOME = () => current === SCREENS.home;
const GUIDE = [
  {screen: 'home', target: '邮件', say: '欢迎来到洞府！你有一封「新手礼包」邮件，点右上角的「信」打开领取', done: () => (S.mail ?? []).some(m => m.id === 'newbie' && m.claimed) || !(S.mail ?? []).length},
  {screen: 'home', say: '礼包到手：一套良品装备（已经穿上）、两炉灵草、三粒种子、两千灵石、一部攻击功法，还有一颗中品筑基丹。下面带你把洞府转一圈', ok: true},
  {screen: 'home', target: '灵田', say: '先去灵田。灵草是炼丹的主料，也能卖灵石', done: () => current === SCREENS.field},
  {screen: 'field', target: '种满空地', say: '点这里，把礼包里的种子种下去', done: () => S.plots.some(Boolean)},
  {screen: 'field', say: '灵草要长一阵子，期间会缺水、起虫、缺肥——田上冒图标时点一下照料，品质就高。成熟后点地收获', ok: true},
  {say: '点左上角的返回，回到洞府', done: HOME},
  {screen: 'home', target: '丹房', say: '再去丹房。礼包里的灵草刚好够炼两炉「聚气散」', done: () => current === SCREENS.alchemy},
  {screen: 'alchemy', target: '开 炉', say: '点「开炉」，选聚气散，开炉炼丹', done: () => (S.alchemy?.queue?.length ?? 0) > 0},
  {screen: 'alchemy', say: '丹药炼好后回来点「收丹」。聚气散服下加修为；丹炉用得越久等级越高，成丹越好。历练掉的丹方能学会更多丹药', ok: true},
  {say: '点左上角的返回，回到洞府', done: HOME},
  {screen: 'home', say: '洞府其他几处：坊市买种子、卖灵草；营造扩建洞府；灵脉存灵气，突破要用；门庭收弟子，派他们外出带回灵石和种子', ok: true},
  {nav: 4, say: '点下面的「人物」，看看你的修士', done: () => current === SCREENS.profile},
  {screen: 'profile', say: '礼包的良品四件套已经穿上了：武器、法衣、护符、鞋履。点身上的装备可以强化、洗练；历练会掉更好的装备', ok: true},
  {screen: 'profile', target: '储物戒', say: '点「储物戒」，你所有的东西都放在这里', done: () => current === SCREENS.ring},
  {screen: 'ring', say: '储物戒按装备、材料、灵草、丹药、种子、丹方、功法分类。装备可对比换上或回收；历练掉的丹方点「使用」才学会，多余的可分解', ok: true},
  {nav: 3, say: '点下面的「功法」', done: () => current === SCREENS.gongfa},
  {screen: 'gongfa', at: 1400, say: '礼包送的攻击功法《太玄引气诀》已经在自己修炼了。攻击功法在历练中会施展技能、打出更高伤害。历练掉功法残页，攒够 10 张合成新功法', ok: true},
  {nav: 1, say: '点下面的「修炼」', done: () => current === SCREENS.cultivate},
  {screen: 'cultivate', target: '突 破', say: '吐纳一直自动进行，下线也不停。修为攒满点「突破」升层；到炼气十层冲击筑基时，服下礼包的中品筑基丹，成功率 +20%', ok: true},
  {nav: 2, say: '最后，点下面的「历练」去斩妖', done: () => current === SCREENS.adventure},
  {screen: 'adventure', target: '出 发', say: '选一处历练之地，出发吧。打妖兽赚灵石，还会掉种子、丹方、装备和功法残页', done: () => !!S.adventure},
  {say: '修士出发了，下线也会接着打。灵草成熟、丹药炼成、弟子归来时，洞府会亮红点提醒你。每页右上角的「玄」字小牌能随时看说明。祝道途顺遂！', ok: true},
];
const GKEY = 'yimai-guide2';
const guideStep = () => { let v = null; try { v = localStorage.getItem(GKEY); } catch {}
  if (v === null) { v = S.realm === 0 && S.layer === 1 && !S.adventureStarts && !Object.values(S.plots ?? {}).some(Boolean) ? '0' : 'done';
    try { localStorage.setItem(GKEY, v); } catch {} }
  return v === 'done' ? null : Number(v); };
const guideSet = v => { try { localStorage.setItem(GKEY, String(v)); } catch {} guide.key = ''; guide(); };
function guideTarget(label, nav) {
  if (nav != null || stage.querySelector(`[data-guide="${label}"]`)) {   // 底部导航格 / 带 data-guide 的元素（岛名牌、信按钮）直接圈
    const e = nav != null ? stage.querySelectorAll('.nav .tab')[nav] : stage.querySelector(`[data-guide="${label}"]`); if (!e) return null;
    const k = W / stage.getBoundingClientRect().width, o = stage.getBoundingClientRect(), r = e.getBoundingClientRect();
    return {x: (r.left - o.left) * k, y: (r.top - o.top) * k, w: r.width * k, h: r.height * k};
  }
  const want = label.replace(/\s+/g, ''), hit = [...stage.querySelectorAll('*')].find(e => e.childElementCount === 0 && e.textContent.replace(/\s+/g, '') === want && e.offsetParent !== null && !e.closest('.guide'));
  let c = hit; while (c && !c.onclick) c = c.parentElement; if (!hit) return null;
  const k = W / stage.getBoundingClientRect().width, o = stage.getBoundingClientRect();
  // 可点区域太大（比如整座浮岛）时只圈文字牌，免得光圈盖住半个屏幕
  const r = (c && c.getBoundingClientRect().width * k <= 500 ? c : hit).getBoundingClientRect();
  return {x: (r.left - o.left) * k, y: (r.top - o.top) * k, w: r.width * k, h: r.height * k};
}
function guide() {
  if (!S || !current) return;
  // 弹窗（聊天、表情、得宝卡……）开着时先收起引导，免得盖在弹窗上点不到；关掉弹窗后下一秒自动回来
  if (stage.querySelector('.sheetmask')) { stage.querySelectorAll('.guide').forEach(e => e.remove()); guide.key = ''; return; }
  let i = guideStep();
  while (i != null && i < GUIDE.length && GUIDE[i].done?.()) { i++; try { localStorage.setItem(GKEY, i >= GUIDE.length ? 'done' : String(i)); } catch {} }
  if (i != null && i >= GUIDE.length) i = null;
  const step = i == null ? null : GUIDE[i], name = Object.keys(SCREENS).find(k => SCREENS[k] === current);
  const key = i + '|' + name + '|' + stage.childElementCount;
  if (key === guide.key && stage.querySelector('.guide')) return; guide.key = key;
  stage.querySelectorAll('.guide').forEach(e => e.remove());
  if (!step || (step.screen && step.screen !== name)) return;
  const r = step.target || step.nav != null ? guideTarget(step.target, step.nav) : null;
  if (r) stage.append(el('div', 'abs guide', {left: r.x - 14 + 'px', top: r.y - 14 + 'px', width: r.w + 28 + 'px', height: r.h + 28 + 'px', borderRadius: '28px',
    border: '6px solid #ffe08a', boxShadow: '0 0 40px #ffd25a, inset 0 0 30px rgba(255,210,90,.5)', pointerEvents: 'none', zIndex: 40, animation: 'pulse 1.4s ease-in-out infinite'}));
  const by = r ? (r.y > 1300 ? Math.max(560, r.y - 330) : Math.min(1900, r.y + r.h + 50)) : step.at ?? 1050;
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
  const sh = sheet(Math.max(560, (H - 470 - lines.length * 124) / 2 - 60), 430 + lines.length * 124, '离开这段时间', `你离开了 ${away}，洞府一直在运转`);
  lines.forEach(([k, v], i) => sh.body.append(text(k, 50, i * 124 + 26, 170, 46, {textAlign: 'left'}, 't gold'),
    text(v, 220, i * 124 + 30, 720, 34, {textAlign: 'left', whiteSpace: 'normal', lineHeight: '46px', color: '#f1ead6'})));
  sh.body.append(smallBtn('知道了', 330, lines.length * 124 + 40, 300, () => sh.close()));
}

// ---------- 启动 ----------
(async () => {
  const man = await (await fetch('assets/web/manifest.json')).json();
  ART = man; ASP = Object.fromEntries(Object.entries(man).map(([k, v]) => [k, v.asp]));
  stage.append(text('载入中…', 0, 1200, W, 48));
  newsLayer = el('div', 'newslayer'); phone.append(newsLayer); fit();
  try {
    await ensureSession();
    const [st, herbs, recipes, pills, fac, manuals] = await Promise.all([req('state'), req('herbs'), req('recipes'), req('pills'), req('facilities'), req('manuals')]);
    CAT = {herbs: herbs.entries, recipes: recipes.entries, pills: pills.entries, manuals: manuals.entries}; FAC = fac; S = st; fetchedAt = performance.now();
    if (!S.active) await act('breathing');   // 吐纳常开：玩家一进游戏就在修炼，不提供停止开关
  } catch (e) { stage.replaceChildren(text('连接失败：' + e.message, 0, 1200, W, 40)); return; }
  show(SCREENS[location.hash.slice(1)] ? location.hash.slice(1) : 'home');
  welcomeBack(); saveSnap(); feedNews(S.news); chatPoll().then(() => { CHAT.unread = 0; CHAT.ready = true; chatBarUpdate(); }); chatLoop();
  setInterval(async () => { await refresh(); if (!document.hidden) saveSnap(); }, 15000);
  document.addEventListener('visibilitychange', async () => { if (document.hidden) return saveSnap(); await refresh(); welcomeBack(); saveSnap(); });
})();
})();
