import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createHandler } from './api.mjs';
import { openRepo } from './sqlite.mjs';

test('崩溃记录：前端补报，后台能看到、能清空', async () => {
  const repository = openRepo(join(mkdtempSync(join(tmpdir(), 'core-crash-')), 't.sqlite'));
  const api = createHandler(repository.repo, () => 1000, () => 0, {adminPassword: 'pw'});
  const call = async (route, body, token) => { const r = await api(new Request('http://localhost/core-api/' + route, {method: body ? 'POST' : 'GET', body: body && JSON.stringify(body), headers: token ? {Authorization: 'Bearer ' + token} : {}})); return {status: r.status, data: await r.json()}; };
  assert.equal((await call('crash', {name: '凌云子', screen: 'codex', sheet: '万象图鉴', trail: ['页:home', '窗:万象图鉴'], ua: 'iPhone OS 17_5', up: 300})).status, 200);
  assert.equal((await call('admin-crash')).status, 401);
  const login = await call('admin-login', {password: 'pw'});
  const token = login.data.token ?? login.data.session;
  const {data} = await call('admin-crash', undefined, token);
  assert.equal(data.list.length, 1); assert.equal(data.list[0].screen, 'codex'); assert.deepEqual(data.list[0].trail, ['页:home', '窗:万象图鉴']);
  await call('admin-crash-clear', {}, token);
  assert.equal((await call('admin-crash', undefined, token)).data.list.length, 0);
});

test('后台调号：境界层数 + 全部神宠，要后台登录', async () => {
  const repository = openRepo(join(mkdtempSync(join(tmpdir(), 'core-boost-')), 't.sqlite'));
  const api = createHandler(repository.repo, () => 1000, () => 0, {adminPassword: 'pw'});
  const call = async (route, body, token) => { const r = await api(new Request('http://localhost/core-api/' + route, {method: body ? 'POST' : 'GET', body: body && JSON.stringify(body), headers: token ? {Authorization: 'Bearer ' + token} : {}})); return {status: r.status, data: await r.json()}; };
  const {key} = (await call('register', {})).data; const session = (await call('login', {key})).data.session;
  const id = session.split('.')[0];
  assert.equal((await call('admin-boost', {id, realm: 1, layer: 6, pets: true})).status, 401);
  const token = (await call('admin-login', {password: 'pw'})).data.token;
  const r = await call('admin-boost', {id: id.slice(0, 8), realm: 1, layer: 6, pets: true}, token);
  assert.equal(r.status, 200); assert.equal(r.data.pets, 10);
  const st = (await call('state', undefined, session)).data;
  assert.equal(st.realm, 1); assert.equal(st.layer, 6); assert.equal(st.pet.owned.length, 10);
});
