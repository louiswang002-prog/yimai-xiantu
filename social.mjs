// 传音（社交）：好友、私聊、拜访洞府、偷菜、浇灌。规则数值来自 w10_social.json（正式，v3.8-106-final）。
// - 好友：一方申请、另一方同意；最多 50 位。存 kv 'fr:<pid>' = {f:[pid], in:[pid], out:[pid]}。
// - 私聊：只能和好友；每对存 kv 'dm:<a>:<b>' 最近 100 条；未读存 kv 'dmu:<pid>' = {pub: 条数}。
// - 拜访：好友或仙榜上的任何人都能拜访，只能看对方灵田，不能动对方的东西，除了偷菜和浇灌。
// - 偷菜（w10 stealing）：成熟满 1 小时后才能偷；每块地每轮最多被偷 1 次；每人每天最多偷 10 次；每次 2–5 株；万年灵草不能偷。
// - 浇灌（w10 watering）：每次剩余生长时间 × 0.98；每块地每轮最多 5 次；合计最多缩短 10%；不加产量。
// - 被偷 / 被浇灌会在对方的「来访记录」里留一条（kv 'vlog:<pid>'，最近 30 条）。
// 对外只露公开编号 pub（玩家 id 的散列），不露玩家 id。
import w10 from './muse-official/w10_social.json' with {type:'json'};
import {realmNames} from './w01-rules.mjs';

const fail = (m, status = 400) => Object.assign(new Error(m), {status});
const ST = w10.stealing_偷菜, WA = w10.watering_浇灌;
export const SOCIAL = {
  friendMax: 50, dmKeep: 100, dmMax: 60, vlogKeep: 30, onlineMs: 5 * 60e3,
  steal: {protectMs: ST.protection_after_maturity_hours * 3600e3, perPlot: ST.max_thefts_per_plot_per_cycle, perDay: ST.max_thefts_per_person_per_day, min: 2, max: 5, maxYear: 1000},
  water: {mult: .98, perPlot: WA.per_plot_per_cycle_max, cap: .10},
};
// 公开编号：玩家 id 的 FNV-1a 64 位散列取 12 位十六进制
export function pubOf(pid) {
  let h = 0xcbf29ce484222325n; const P = 0x100000001b3n, M = (1n << 64n) - 1n;
  for (const c of String(pid) + '|yimai-pub') { h ^= BigInt(c.charCodeAt(0)); h = (h * P) & M; }
  return h.toString(16).padStart(16, '0').slice(0, 12);
}
const dayOf = now => Math.floor((now + 8 * 3600e3) / 86400e3);   // 北京时间 0 点
const pair = (a, b) => 'dm:' + [a, b].sort().join(':');

export function socialService({db, kv}) {
  const J = async (k, d) => { try { return JSON.parse(await kv.get(k)) ?? d; } catch { return d; } };
  const S = (k, v) => kv.set(k, JSON.stringify(v));
  let pubCache = null;
  async function resolve(pub) {
    if (typeof pub !== 'string' || !/^[0-9a-f]{12}$/.test(pub)) throw fail('没有这位道友');
    if (!pubCache?.has(pub)) { pubCache = new Map((await db.list()).map(r => [pubOf(r.id), r.id])); }
    const pid = pubCache.get(pub); if (!pid) throw fail('没有这位道友');
    return pid;
  }
  const card = (pid, row, now) => { const s = row?.data?.state ?? {};
    return {pub: pubOf(pid), name: s.name ?? row?.data?.profile?.name ?? '无名道友', realm: s.realm ?? 0, realmName: realmNames[s.realm ?? 0] ?? '', layer: s.layer ?? 1,
      online: now - (s.lastSeen ?? 0) < SOCIAL.onlineMs}; };
  const frOf = pid => J('fr:' + pid, {f: [], in: [], out: []});
  const isFriend = async (a, b) => (await frOf(a)).f.includes(b);
  async function logVisit(pid, entry) { const l = await J('vlog:' + pid, []); l.unshift(entry); await S('vlog:' + pid, l.slice(0, SOCIAL.vlogKeep)); }

  async function view(me, now) {
    const fr = await frOf(me), rows = new Map((await db.list()).map(r => [r.id, r])), unread = await J('dmu:' + me, {});
    const list = ids => ids.filter(id => rows.has(id)).map(id => card(id, rows.get(id), now));
    const friends = list(fr.f).map(c => ({...c, unread: unread[c.pub] ?? 0})).sort((a, b) => b.unread - a.unread || b.online - a.online || b.realm - a.realm);
    const myState = rows.get(me)?.data?.state ?? {}, t = myState.socialDay?.day === dayOf(now) ? myState.socialDay.steals : 0;
    return {me: pubOf(me), friends, incoming: list(fr.in), outgoing: list(fr.out).map(c => c.pub), visits: await J('vlog:' + me, []),
      stealLeft: SOCIAL.steal.perDay - t, unread: Object.values(unread).reduce((a, b) => a + b, 0) + fr.in.length};
  }
  async function add(me, pub, name) {
    const him = await resolve(pub); if (him === me) throw fail('不能加自己');
    const a = await frOf(me), b = await frOf(him);
    if (a.f.includes(him)) return '已经是好友了';
    if (a.f.length >= SOCIAL.friendMax) throw fail(`好友最多 ${SOCIAL.friendMax} 位`);
    if (a.in.includes(him)) {   // 对方申请过我 → 直接成为好友
      if (b.f.length >= SOCIAL.friendMax) throw fail('对方好友已满');
      a.in = a.in.filter(x => x !== him); b.out = b.out.filter(x => x !== me); a.f.push(him); b.f.push(me);
      await S('fr:' + me, a); await S('fr:' + him, b); await logVisit(him, {at: Date.now(), kind: 'friend', name}); return '已结为好友';
    }
    if (a.out.includes(him)) return '已经申请过了，等对方同意';
    a.out.push(him); if (!b.in.includes(me)) b.in.push(me);
    a.out = a.out.slice(-50); b.in = b.in.slice(-50);
    await S('fr:' + me, a); await S('fr:' + him, b); return '好友申请已发出';
  }
  async function remove(me, pub) {
    const him = await resolve(pub), a = await frOf(me), b = await frOf(him);
    a.f = a.f.filter(x => x !== him); a.in = a.in.filter(x => x !== him); a.out = a.out.filter(x => x !== him);
    b.f = b.f.filter(x => x !== me); b.in = b.in.filter(x => x !== me); b.out = b.out.filter(x => x !== me);
    await S('fr:' + me, a); await S('fr:' + him, b); return '已处理';
  }
  async function dmList(me, pub, after) {
    const him = await resolve(pub), msgs = await J(pair(me, him), []), u = await J('dmu:' + me, {});
    if (u[pub]) { delete u[pub]; await S('dmu:' + me, u); }
    return {msgs: msgs.filter(m => m.id > (after || 0)).map(m => ({...m, mine: m.from === pubOf(me)}))};
  }
  async function dmSend(me, pub, text, now) {
    const him = await resolve(pub);
    if (!await isFriend(me, him)) throw fail('只能给好友发私聊');
    const k = pair(me, him), msgs = await J(k, []), last = msgs[msgs.length - 1];
    if (last && last.from === pubOf(me) && now - last.at < 2000) throw fail('发得太快了', 429);
    msgs.push({id: (last?.id ?? 0) + 1, at: now, from: pubOf(me), text});
    await S(k, msgs.slice(-SOCIAL.dmKeep));
    const u = await J('dmu:' + him, {}); u[pubOf(me)] = (u[pubOf(me)] ?? 0) + 1; await S('dmu:' + him, u);
    return {ok: true};
  }
  // ---- 拜访洞府 ----
  function plotView(p, now, mine) {
    if (!p) return null;
    const ripe = now >= p.readyAt, prot = p.readyAt + SOCIAL.steal.protectMs;
    return {tier: p.tier, herbName: p.herbName ?? '灵草', year: p.year, readyAt: p.readyAt, ripe, stolen: !!p.stolen, water: p.water ?? 0,
      canSteal: !mine && ripe && now >= prot && !p.stolen && p.year < 10000, protectUntil: ripe && now < prot ? prot : null,
      canWater: !mine && !ripe && (p.water ?? 0) < SOCIAL.water.perPlot && (p.waterCut ?? 0) < SOCIAL.water.cap - 1e-9};
  }
  async function visit(me, pub, now) {
    const him = await resolve(pub), row = await db.read(him); if (!row) throw fail('没有这位道友');
    const meRow = await db.read(me), t = meRow?.data?.state?.socialDay?.day === dayOf(now) ? meRow.data.state.socialDay.steals : 0;
    return {...card(him, row, now), friend: await isFriend(me, him), self: him === me, plots: (row.data.state.plots ?? []).map(p => plotView(p, now, him === me)), stealLeft: SOCIAL.steal.perDay - t};
  }
  // 改别人的灵田：读 → 改 → 按版本号写回，冲突重试 3 次
  async function mutate(pid, fn) {
    for (let i = 0; i < 3; i++) {
      const row = await db.read(pid); if (!row) throw fail('没有这位道友');
      const out = fn(row.data.state);
      if (await db.swap(pid, row.revision, row.data)) return out;
    }
    throw fail('对方正忙，稍后再试', 409);
  }
  async function act(me, myName, pub, index, kind, now, random = Math.random) {
    const him = await resolve(pub); if (him === me) throw fail('自己的地自己打理');
    if (!Number.isInteger(index) || index < 0 || index > 20) throw fail('没有这块地');
    if (kind === 'water') {
      const msg = await mutate(him, s => {
        const p = s.plots?.[index]; if (!p) throw fail('这块地是空的');
        if (now >= p.readyAt) throw fail('已经成熟了，不用浇');
        if ((p.water ?? 0) >= SOCIAL.water.perPlot) throw fail('这块地这一轮已经浇够了');
        const total = p.readyAt - p.plantedAt, rest = p.readyAt - now;
        const cut = Math.min(rest * (1 - SOCIAL.water.mult), SOCIAL.water.cap * total - (p.waterCut ?? 0) * total);
        if (!(cut > 0)) throw fail('这块地这一轮已经浇够了');
        p.readyAt -= cut; p.water = (p.water ?? 0) + 1; p.waterCut = (p.waterCut ?? 0) + cut / total;
        return `帮忙浇灌${p.herbName ?? '灵草'}，提前 ${Math.max(1, Math.round(cut / 60e3))} 分钟成熟`;
      });
      await logVisit(him, {at: now, kind: 'water', name: myName, pub: pubOf(me)});
      return {message: msg};
    }
    if (kind !== 'steal') throw fail('不认识的操作');
    // 先查自己今天的次数（真正扣在自己存档里，见 api）
    const meRow = await db.read(me), day = dayOf(now), sd = meRow.data.state.socialDay?.day === day ? meRow.data.state.socialDay : {day, steals: 0};
    if (sd.steals >= SOCIAL.steal.perDay) throw fail(`今天已经偷了 ${SOCIAL.steal.perDay} 次，明天再来`);
    const got = await mutate(him, s => {
      const p = s.plots?.[index]; if (!p) throw fail('这块地是空的');
      if (now < p.readyAt) throw fail('还没成熟');
      if (now < p.readyAt + SOCIAL.steal.protectMs) throw fail('刚成熟的灵草有 1 小时保护，等等再来');
      if (p.stolen) throw fail('这块地这一轮已经被偷过了');
      if (p.year >= 10000) throw fail('万年灵草有阵法护着，偷不了');
      const n = SOCIAL.steal.min + Math.floor(random() * (SOCIAL.steal.max - SOCIAL.steal.min + 1));
      p.stolen = n; p.stolenBy = pubOf(me);
      return {n, herbName: p.herbName ?? '灵草', year: p.year};
    });
    await logVisit(him, {at: now, kind: 'steal', name: myName, pub: pubOf(me), herb: got.herbName, n: got.n});
    return got;
  }
  return {view, add, remove, dmList, dmSend, visit, act, resolve, pubOf};
}
export {dayOf as socialDayOf};
