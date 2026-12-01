// 账号（邀请码注册 + 账号密码登录）与后台（管理员登录、邀请码生成、玩家总览）。
// 存档仍在 core_lab_accounts；账号、邀请码、管理员会话各一张表（见 0000_core_lab.sql / worker-db.mjs）。
import {realmNames, sessionGraceMs, qiCapacity} from './w01-rules.mjs';
import {fieldProgress, unlockedPlots} from './farm-rules.mjs';
import {furnaceView} from './alchemy-service.mjs';

const hex = bytes => Array.from(bytes, v => v.toString(16).padStart(2, '0')).join('');
const rand = n => crypto.getRandomValues(new Uint8Array(n));
const fail = (message, status = 400) => Object.assign(new Error(message), {status});

// 密码：PBKDF2-SHA256，10 万次（Cloudflare Workers 的上限），每个账号独立盐
export async function hashPassword(password, salt = hex(rand(16))) {
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(password), 'PBKDF2', false, ['deriveBits']);
  const bits = await crypto.subtle.deriveBits({name: 'PBKDF2', hash: 'SHA-256', salt: new TextEncoder().encode(salt), iterations: 100000}, key, 256);
  return {salt, hash: hex(new Uint8Array(bits))};
}
export const sameText = (a, b) => {   // 定长比较，避免按字符提前返回
  if (typeof a !== 'string' || typeof b !== 'string') return false;
  let diff = a.length ^ b.length;
  for (let i = 0; i < Math.max(a.length, b.length); i++) diff |= (a.charCodeAt(i) || 0) ^ (b.charCodeAt(i) || 0);
  return diff === 0;
};

export const USERNAME = /^[A-Za-z0-9_]{4,20}$/;
export const checkSignup = ({invite, username, password, name}) => {
  if (typeof invite !== 'string' || !/^[A-Z0-9-]{4,24}$/.test(invite.trim().toUpperCase())) throw fail('邀请码格式不对');
  if (typeof username !== 'string' || !USERNAME.test(username)) throw fail('账号需 4–20 位字母、数字或下划线');
  if (typeof password !== 'string' || password.length < 6 || password.length > 64) throw fail('密码需 6–64 位');
  if (typeof name !== 'string' || !/^[\p{Script=Han}A-Za-z0-9]{1,8}$/u.test(name.trim())) throw fail('道号需 1–8 个汉字、字母或数字');
};

// 邀请码：XIAN-XXXX-XXXX，去掉容易看错的 0/O/1/I
const ALPHA = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
export const newInviteCode = () => { const b = rand(8); return 'XIAN-' + [...b.slice(0, 4)].map(v => ALPHA[v % 32]).join('') + '-' + [...b.slice(4)].map(v => ALPHA[v % 32]).join(''); };

// 失败次数限制：同一账号或同一来源 10 分钟内错 8 次就先锁住
export function limiter(max = 8, windowMs = 600000) {
  const hits = new Map();
  return {
    check(key, now) { const h = hits.get(key); if (h && now - h.at < windowMs && h.n >= max) throw fail('尝试次数过多，请 10 分钟后再试', 429); },
    fail(key, now) { const h = hits.get(key); hits.set(key, h && now - h.at < windowMs ? {at: h.at, n: h.n + 1} : {at: now, n: 1}); if (hits.size > 5000) hits.clear(); },
    clear(key) { hits.delete(key); },
  };
}

const sum = obj => Object.values(obj ?? {}).reduce((a, b) => a + (Number(b) || 0), 0);
// 后台一行玩家：只读存档，不结算、不改动
export function playerSummary(id, data, now, pingAt, maxTier, pillName = x => x) {
  const s = data.state, p = data.profile ?? {};
  const seenAt = Math.max(pingAt ?? 0, data.presence?.seenAt ?? 0, s.lastSeen ?? 0);
  const online = (data.sessions?.length ?? 0) > 0 && (pingAt ? now - pingAt < 45000 : (!data.presence?.offlineAt && now - seenAt < sessionGraceMs));
  const plots = s.plots ?? [];
  const planted = plots.filter(Boolean).length, ready = plots.filter(x => x && x.readyAt <= now).length;
  const furnace = furnaceView(s);
  const pills = s.pills ?? {};
  return {
    id: id.slice(0, 8), name: s.name ?? p.name ?? '（未取道号）', username: p.username ?? '', invite: p.invite ?? '',
    createdAt: p.createdAt ?? null, lastLogin: p.lastLogin ?? null, loginCount: p.loginCount ?? 0, seenAt, online,
    realm: realmNames[s.realm] ?? '', realmIndex: s.realm, layer: s.layer, level: s.realm + 1,
    xp: Math.floor(s.xp ?? 0), stones: s.spiritStones ?? 0, qi: Math.floor(s.qi ?? 0), qiMax: qiCapacity(s.vein ?? 1),
    vein: s.vein ?? 1, estate: s.estateLevel ?? 1, failures: s.failures ?? 0,
    tier: Math.min(maxTier, Math.floor((s.realm ?? 0) / 3) + 1),
    field: {level: fieldProgress(s).level, harvested: s.fieldHarvested ?? 0, unlocked: unlockedPlots(s.realm ?? 0), planted, ready},
    seeds: sum(s.seeds), herbs: sum(s.herbs),
    pills: {total: sum(pills), kinds: Object.entries(pills).filter(([, n]) => n > 0).map(([pid, n]) => [pillName(pid), n])},
    furnace: {level: furnace.level ?? null, queue: furnace.queue?.length ?? 0},
    manuals: Object.keys(s.ownedManuals ?? {}).length,
    gear: Object.keys(s.ring?.gear ?? {}).length,
    adventure: s.adventure ? {map: (s.adventure.zoneName ?? s.adventure.zoneId ?? '历练') + (s.adventure.tier ? ' · ' + s.adventure.tier + '段' : ''), endsAt: s.adventure.endsAt ?? null} : null,
    adventureRuns: s.adventureStarts ?? 0,
  };
}
