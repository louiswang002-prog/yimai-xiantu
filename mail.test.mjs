import test from 'node:test';
import assert from 'node:assert/strict';
import {loadCatalog, ring} from './inventory.mjs';
import {loadMuseCatalog} from './muse-catalog.mjs';
import {ensureNewbieMail, claimMail, ZHUJI_PILL} from './mail-service.mjs';
const catalog0 = () => loadCatalog(loadMuseCatalog());

test('新手礼包邮件：炼气新号只发一次；领取后四件套自动穿上、两炉灵草、种子、灵石、筑基丹、攻击功法到账', () => {
  const catalog = loadCatalog(loadMuseCatalog());
  const state = {realm: 0, layer: 1, spiritStones: 0, seeds: {1: 0}};
  const r = ring(state); r.gear['starter-weapon'] = {definitionId: 'EQ-weapon-1', grade: 0}; r.worn.weapon = 'starter-weapon';
  ensureNewbieMail(state, catalog, 1); ensureNewbieMail(state, catalog, 2);
  assert.equal(state.mail.length, 1);
  const msg = claimMail(state, catalog, 'newbie');
  assert.match(msg, /灵石 2000/);
  assert.equal(state.spiritStones, 2000);
  assert.equal(state.seeds[1], 3);
  assert.equal(state.pills[ZHUJI_PILL], 1);
  assert.equal(catalog.pills.get(ZHUJI_PILL).name, '筑基丹');
  assert.equal(ZHUJI_PILL, 'RP-01-1');
  assert.equal(state.ownedManuals['GF-001'], 0);
  // 聚气散一炉：聚灵草 3 + 青芝草 2 → 两炉各 ×2
  assert.equal(state.herbs[JSON.stringify(['聚灵草', 100, '凡'])], 6);
  assert.equal(state.herbs[JSON.stringify(['青芝草', 100, '凡'])], 4);
  for (const slot of ['weapon', 'robe', 'charm', 'shoes']) assert.equal(r.gear[r.worn[slot]].grade, 1, slot);
  assert.throws(() => claimMail(state, catalog, 'newbie'), /已经领过/);
});

test('新手礼包邮件：已经筑基的老号不发', () => {
  const catalog = loadCatalog(loadMuseCatalog());
  const state = {realm: 1, layer: 1};
  ensureNewbieMail(state, catalog, 1);
  assert.equal(state.mail, undefined);
  assert.equal(state.newbieMail, 1);
});

test('中品筑基丹：炼气十层突破筑基 +20%（60% → 80%），成败都消耗；不在十层不让用；段门硬冲不能加辅助丹', async () => {
  const {createHandler} = await import('./api.mjs'), {openRepo} = await import('./sqlite.mjs');
  const {repo, close} = openRepo(':memory:');
  let draw = .85;
  const api = createHandler(repo, () => Date.UTC(2026, 11, 1), () => draw, {config: loadMuseCatalog(), adminPassword: 'pw-123456', openRegister: false, starterKit: true});
  const call = async (path, body, auth) => (await api(new Request('http://x/core-api/' + path, {method: body ? 'POST' : 'GET',
    headers: {'Content-Type': 'application/json', ...(auth ? {Authorization: 'Bearer ' + auth} : {})}, body: body ? JSON.stringify(body) : undefined}))).json();
  const {token} = await call('admin-login', {password: 'pw-123456'});
  const [code] = (await call('admin-invite', {count: 1, note: 'zj'}, token)).codes;
  const up = await call('signup', {invite: code, username: 'zhuji1', password: 'abcdef', name: '筑基'});
  let st = await call('state', undefined, up.session);
  st = (await call('action', {id: 'm1', revision: st.revision, action: 'claimMail', mailId: 'newbie'}, up.session)).state;
  assert.equal(st.pills[ZHUJI_PILL], 1);
  assert.equal(catalog0().pills.get(ZHUJI_PILL).grade, '中品');
  const early = await call('action', {id: 'b0', revision: st.revision, action: 'breakthrough', realmPillId: ZHUJI_PILL}, up.session);
  assert.match(early.error, /只能在突破进入筑基时服用/);
  const id = up.session.split('.')[0], row = await repo.read(id);
  Object.assign(row.data.state, {layer: 10, xp: 1e9, qi: 1e9, failures: 0}); row.data.state.pills[ZHUJI_PILL] = 2; await repo.swap(id, row.revision, row.data);
  st = await call('state', undefined, up.session);
  assert.deepEqual([st.cultivation.next.realmPill.name, st.cultivation.next.realmPill.gate, st.cultivation.next.realmPill.chances[1][0]], ['筑基丹', false, 80]);
  let res = await call('action', {id: 'b1', revision: st.revision, action: 'breakthrough', realmPillId: ZHUJI_PILL}, up.session);
  assert.ok(res.state, JSON.stringify(res));
  assert.equal(res.state.realm, 0); assert.equal(res.state.pills[ZHUJI_PILL], 1);   // 85 ≥ 80：失败，丹照样消耗
  draw = .79;
  { const r2 = await repo.read(id); r2.data.state.qi = 1e9; r2.data.state.vein = 10; await repo.swap(id, r2.revision, r2.data); }   // 灵气补满
  st = await call('state', undefined, up.session);
  res = await call('action', {id: 'b2', revision: st.revision, action: 'breakthrough', realmPillId: ZHUJI_PILL}, up.session);
  assert.ok(res.state, JSON.stringify(res));
  assert.equal(res.state.realm, 1); assert.equal(res.state.pills[ZHUJI_PILL], undefined);
  close();
});

test('旧版礼包的必成筑基丹（PILL-ZHUJI）自动换成中品筑基丹', () => {
  const catalog = catalog0();
  const state = {realm: 0, newbieMail: 1, pills: {'PILL-ZHUJI': 1}, mail: [{id: 'x', claimed: false, items: {pills: {'PILL-ZHUJI': 1}}, body: '炼气十层冲击筑基时服下，必定成功'}]};
  ensureNewbieMail(state, catalog, 1);
  assert.deepEqual(state.pills, {[ZHUJI_PILL]: 1});
  assert.deepEqual(state.mail[0].items.pills, {[ZHUJI_PILL]: 1});
  assert.doesNotMatch(state.mail[0].body, /必定成功/);
});

test('网页版更新补偿：建号早于发放时间才发；每号一封、只领一次；30 天后过期；内容按网页版', async () => {
  const {ensureCompMail, COMP, compExpires} = await import('./mail-service.mjs');
  const {PET_IDS} = await import('./pets.mjs');
  const cat = loadCatalog(loadMuseCatalog()), pageId = [...cat.items.keys()].find(k => /PAGE|page/.test(k)) ?? null;
  const old = {realm: 4, pet: {owned: ['deer'], active: 'deer'}, mail: []};
  assert.equal(ensureCompMail(old, cat, COMP.cutoff + 1000, COMP.cutoff - 86400e3, pageId), true);
  assert.equal(ensureCompMail(old, cat, COMP.cutoff + 2000, COMP.cutoff - 86400e3, pageId), false);   // 只发一封
  const m = old.mail[0];
  assert.equal(m.items.pills[COMP.pill], 20); assert.deepEqual(m.items.seeds, {2: 20}); assert.equal(m.expires, compExpires());
  const fresh = {realm: 0, mail: []};
  assert.equal(ensureCompMail(fresh, cat, COMP.cutoff + 1000, COMP.cutoff + 1, pageId), false);   // 发放后新建的号不发
  claimMail(old, cat, COMP.id);
  assert.equal(old.pills[COMP.pill], 20); assert.equal(old.seeds[2], 20); assert.deepEqual(new Set(old.pet.owned), new Set(PET_IDS));
  assert.throws(() => claimMail(old, cat, COMP.id), /领过/);
});
