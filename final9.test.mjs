import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createHandler } from './api.mjs';
import { openRepo } from './sqlite.mjs';
import { modeTarget, deathQ, shownCount } from './adventure-rules.mjs';

test('FINAL9 映射：普通 = 本境、困难 +1 层、地狱 +3 层', () => {
  assert.deepEqual(modeTarget(0, 'normal'), {tier: 1, layer: 1});
  assert.deepEqual(modeTarget(0, 'hard'), {tier: 1, layer: 2});
  assert.deepEqual(modeTarget(0, 'hell'), {tier: 1, layer: 4});
  assert.deepEqual(modeTarget(2, 'hell'), {tier: 2, layer: 2});
  assert.deepEqual(modeTarget(20, 'hell'), {tier: 7, layer: 6});
  assert.equal(shownCount(0), 120); assert.equal(shownCount(4), 220);
  assert.equal(deathQ(1, 1, {defense: 1e9}, 10), 1);
  assert.ok(deathQ(7, 6, {defense: 1}, 50) < .2);
});

test('验收：新炼气角色打一段普通 → 画面 120 只、约每 12 只一个单位、单位 = 20 灵石 + 杂物 120、一小时约 1400 灵石', async () => {
  let t = Date.UTC(2026, 11, 3, 4);
  const repository = openRepo(join(mkdtempSync(join(tmpdir(), 'core-f9-')), 't.sqlite'));
  const api = createHandler(repository.repo, () => t, () => .5, {});
  const call = async (route, body, session) => { const r = await api(new Request('http://localhost/core-api/' + route, {method: body ? 'POST' : 'GET', body: body && JSON.stringify(body), headers: session ? {Authorization: 'Bearer ' + session} : {}})); return r.json(); };
  const {key} = await call('register', {}); const s = (await call('login', {key})).session;
  let st = await call('state', undefined, s);
  const act = async (action, f = {}) => { const r = await call('action', {id: crypto.randomUUID(), revision: st.revision, action, ...f}, s); if (r.state) st = r.state; return r; };
  await act('startAdventure', {mapId: 'R0:normal'}); t += 4 * 60000; await act('claimAdventure', {});   // 首场教学
  const f = st.adventureMaps.find(m => m.id === 'R0:normal');
  assert.ok(f.kOld >= 8 && f.kOld <= 13, 'K_old=' + f.kOld);
  const before = st.spiritStones;
  await act('startAdventure', {mapId: 'R0:normal'});
  const v = st.adventure; assert.equal(v.shown, 120); assert.equal(v.modeName, '普通');
  t += 61 * 60000; const r = await act('claimAdventure', {});
  const got = st.spiritStones - before + (st.lastAdventure.fee ?? 0) - (st.lastAdventure.firstClear?.stones ?? 0);
  assert.ok(got >= 1100 && got <= 1800, '一小时 ' + got + ' 灵石 · ' + r.message);
  assert.ok(Math.abs(120 / f.kOld - 12) < 3);
  console.log('ACCEPT', JSON.stringify({kOld: f.kOld, q: f.q, perUnit: f.stonesPerKill + f.junkPerKill, hour: got, msg: r.message}));
});
