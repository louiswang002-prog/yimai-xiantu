import * as farm from './rules.mjs';
import {sellHerbs} from './market.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import {loadMuseCatalog} from './muse-catalog.mjs';
import {createHandler,settle} from './api.mjs';
import {loadCatalog} from './inventory.mjs';
import {claimFurnace,openFurnace,usePill} from './alchemy-service.mjs';
import {manualBonus} from './manual-service.mjs';
import {HOUR,cultivationRate} from './rules.mjs';
import field from './w02/herbs.json' with {type:'json'};

const data=loadMuseCatalog();
const catalog=loadCatalog(data);
test('Muse 配置可启动，数量及待定条目保持原样',()=>{
  assert.doesNotThrow(()=>createHandler(null,undefined,undefined,{config:data}));
  assert.deepEqual([data.manuals.length,data.herbs.length,data.recipes.length,data.pills.length],[92,60,53,56 + 80]);   // 56 张 + 20 种大境专属丹 × 4 品
  assert.equal(data.pills.filter(p=>p.kind==='pending' && p.grade===null).length,3);
  assert.equal(data.pills.filter(p=>p.kind==='cultivation' && p.status==='pending').length,0);
  assert.deepEqual(['PILL-016','PILL-020','PILL-022','PILL-049','PILL-062','PILL-066','PILL-075'].map(id=>data.pills.find(p=>p.id===id).name),
    ['延灵丹','千年灵丹','万象金丹','无量丹','神霄丹','鸿蒙丹','仙元丹']);
  assert.equal(data.pills.some(p=>p.name.includes('寿')),false);
  assert.equal(data.manuals.reduce((n,m)=>n+m.maxXp,0),4262000);
  assert.equal(manualBonus({ownedManuals:{'GF-001':1000}}),.5*1000/4262000);
});
test('真实丹方扣料扣火耗，修为剂量跨境固定；没有炼制记录的丹（邮件、礼包、补偿）按当前境界现算也能服用',()=>{
  const a=JSON.stringify(['聚灵草',100,'灵']),b=JSON.stringify(['青芝草',100,'灵']);
  const state={realm:0,xp:0,spiritStones:50,unlockedRecipes:['RECIPE-001'],herbs:{[a]:3,[b]:2}};
  openFurnace(state,catalog,'RECIPE-001',100,0,()=>0);
  assert.equal(state.spiritStones,0);
  assert.deepEqual(state.herbs,{});
  state.realm=6;
  claimFurnace(state,HOUR);
  usePill(state,catalog,'PILL-001',HOUR);
  assert.equal(state.xp,cultivationRate(0)*1800);
  state.pills['PILL-001']=1; state.vein=state.vein??1;
  const xp0=state.xp; usePill(state,catalog,'PILL-001',HOUR);
  assert.ok(state.xp>xp0);
  assert.equal(state.pills['PILL-001'],undefined);
});
test('三档回气丹恢复量正确且不超过灵脉容量',()=>{
  for(const [grade,points] of [['下品',1600],['中品',3200],['极品',6400]]){
    const {id}=data.pills.find(p=>p.kind==='recovery'&&p.grade===grade);
    const state={vein:5,qi:100,pills:{[id]:2}};
    usePill(state,catalog,id,0);
    assert.equal(state.qi,100+points);
    state.qi=9900;
    usePill(state,catalog,id,0);
    assert.equal(state.qi,10000);
  }
});
test('悟道持续一小时，同类续时，经验加成只作用于有效时间',()=>{
  const {id}=data.pills.find(p=>p.kind==='insight');
  const row=data.manuals[0];
  const state={active:true,lastSeen:2*HOUR,since:0,realm:0,qi:0,vein:1,xp:0,pills:{[id]:2},ownedManuals:{[row.id]:0}};
  usePill(state,catalog,id,0);
  assert.equal(state.insightUntil,HOUR);
  usePill(state,catalog,id,0);
  assert.equal(state.insightUntil,2*HOUR);
  settle(state,2*HOUR,{catalog});
  assert.equal(state.ownedManuals[row.id],300);
  state.lastSeen=3*HOUR;
  settle(state,3*HOUR,{catalog});
  assert.equal(state.ownedManuals[row.id],400);
});

test('真实灵草播种收获、配方炼制、服用与剩余灵草出售',()=>{
  const recipe = catalog.recipes.get('RECIPE-001');
  const balance = recipe.fireCost + field.maintenance.dailyPerPlotByTier[0] * recipe.ingredients.length;
  const state={realm:0,xp:0,spiritStones:balance,seeds:{1:2},plots:[null,null],herbs:{},unlockedRecipes:['RECIPE-001']};
  const {plant,collect}=farm;
  plant(state,0,1,0,0);
  plant(state,1,1,0,0);
  const T1 = field.growthHoursByTier[0] * HOUR;
  collect(state,0,T1,'聚灵草',()=>.99);
  collect(state,1,T1,'青芝草',()=>.99);
  assert.equal(state.seeds[1],0);
  openFurnace(state,catalog,'RECIPE-001',100,4*HOUR,()=>0);
  claimFurnace(state,5*HOUR);
  usePill(state,catalog,'PILL-001',5*HOUR);
  assert.equal(state.xp,cultivationRate(0)*1800);
  assert.equal(state.spiritStones,0);
  const remaining = field.yieldPerSeed - recipe.ingredients.find(item => item.herb_name === '青芝草').quantity;
  sellHerbs(state,{herb:'青芝草',year:100,quality:'灵',quantity:remaining},5*HOUR);
  assert.equal(state.spiritStones,remaining * 10);
  assert.throws(()=>sellHerbs(state,{herb:'青芝草',year:100,quality:'灵',quantity:1},5*HOUR),/库存/);
});
