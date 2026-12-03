// 灵石加速（v38_rules.json stone_accel，md5 923bd97c，FINAL7 第 39 批 B4 定稿）：
// 筑基起开放。丹炉每天最多缩短 2 小时，每小时 20 × 每杀灵石[当前段]；灵田每天最多缩短 4 小时，每小时 10 × 每杀灵石[当前段]；
// 每一炉、每块地每个周期最多缩短总时长的 50%；两个额度分开算。按分钟计价（不足 1 小时按比例）。每天东八区 0 点重置。
import v38 from './muse-official/v38_rules.json' with {type:'json'};
import {adventureConfig, bandOfRealm, serverDay} from './adventure-rules.mjs';

const A = v38.stone_accel, HOUR = 3600000, MIN = 60000;
export const ACCEL = {
  startMajor: 1,
  furnace: {capMs: A.furnace_daily_cap_hours.value * HOUR, perHour: 20},
  field: {capMs: A.field_daily_cap_hours.value * HOUR, perHour: 10},
  maxFrac: A.max_shorten_fraction_per_cycle.value,
};
const fail = m => { throw Object.assign(new Error(m), {status: 400}); };
const pricePerHour = (state, kind) => ACCEL[kind].perHour * adventureConfig.killStones[bandOfRealm(state.realm)];
function quota(state, kind, now) {
  const day = serverDay(now), q = state.accel?.day === day ? state.accel : (state.accel = {day, furnace: 0, field: 0});
  return Math.max(0, ACCEL[kind].capMs - (q[kind] ?? 0));
}
export function accelView(state, now) {
  if ((state.realm ?? 0) < ACCEL.startMajor) return {open: false};
  return {open: true, furnaceLeftMs: quota(state, 'furnace', now), fieldLeftMs: quota(state, 'field', now),
    furnacePerHour: pricePerHour(state, 'furnace'), fieldPerHour: pricePerHour(state, 'field')};
}
// 实际能缩短多少：想要的、今日剩余额度、这一炉 / 这块地剩下的 50% 额度、离完成还差多少，取最小；再按灵石够不够往下压（按分钟）
function plan(state, kind, now, wantMs, doneMs, total, remainMs) {
  if ((state.realm ?? 0) < ACCEL.startMajor) fail('筑基后才能用灵石加速');
  const per = pricePerHour(state, kind);
  let ms = Math.min(wantMs, quota(state, kind, now), Math.max(0, ACCEL.maxFrac * total - doneMs), remainMs);
  ms = Math.floor(ms / MIN) * MIN;
  const afford = Math.floor((state.spiritStones ?? 0) / (per / 60)) * MIN;
  ms = Math.min(ms, afford);
  if (ms < MIN) fail(quota(state, kind, now) < MIN ? '今日加速额度已用完' : afford < MIN ? '灵石不足' : remainMs < MIN ? '马上就好了' : '这一轮最多缩短一半，已到上限');
  return {ms, cost: Math.ceil(per * ms / HOUR)};
}
function spend(state, kind, ms, cost) { state.spiritStones -= cost; state.accel[kind] = (state.accel[kind] ?? 0) + ms; }

// 丹炉：加速正在炼的这一炉（排在后面的炉跟着提前）
export function accelFurnace(state, now, wantMs = Infinity) {
  if (state.furnace) { (state.furnaceQueue ??= []).unshift(state.furnace); delete state.furnace; }
  const q = state.furnaceQueue ?? [], i = q.findIndex(b => b.readyAt > now);
  if (i < 0) fail('没有正在炼的丹');
  const b = q[i], {ms, cost} = plan(state, 'furnace', now, wantMs, b.accelMs ?? 0, b.durationMs, b.readyAt - now);
  b.accelMs = (b.accelMs ?? 0) + ms; b.readyAt -= ms;
  for (const n of q.slice(i + 1)) { n.startedAt -= ms; n.readyAt -= ms; }
  spend(state, 'furnace', ms, cost);
  return `丹炉加速 ${Math.round(ms / MIN)} 分钟，花费灵石 ${cost}`;
}
// 灵田：加速一块地；index = -1 时按快熟的先来，能加的都加
export function accelField(state, now, index, wantMs = Infinity) {
  const plots = state.plots ?? [];
  const one = i => { const p = plots[i]; if (!p || p.readyAt <= now) fail('这块地没有在长的灵草');
    const total = (p.readyAt + (p.accelMs ?? 0)) - p.plantedAt, {ms, cost} = plan(state, 'field', now, wantMs, p.accelMs ?? 0, total, p.readyAt - now);
    p.accelMs = (p.accelMs ?? 0) + ms; p.readyAt -= ms; spend(state, 'field', ms, cost); return {ms, cost}; };
  if (index !== -1) { const {ms, cost} = one(index); return `催熟 ${Math.round(ms / MIN)} 分钟，花费灵石 ${cost}`; }
  const order = plots.map((p, i) => [p, i]).filter(([p]) => p && p.readyAt > now).sort((a, b) => a[0].readyAt - b[0].readyAt).map(([, i]) => i);
  if (!order.length) fail('没有在长的灵草');
  let ms = 0, cost = 0, last;
  for (const i of order) { try { const r = one(i); ms += r.ms; cost += r.cost; } catch (e) { last = e; } }
  if (!ms) throw last;
  return `催熟共 ${Math.round(ms / MIN)} 分钟，花费灵石 ${cost}`;
}
