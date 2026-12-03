import herbsDoc from './muse-baseline/2-herbs.json' with {type:'json'};
import recipesDoc from './muse-baseline/3-recipes.json' with {type:'json'};
import manualsDoc from './muse-baseline/5-gongfa.json' with {type:'json'};
import equipmentDoc from './w07/equipment.json' with {type:'json'};
import {fieldYieldPerSeed} from './farm-rules.mjs';
import {realmGates, realmPillId, isGate, realmNames} from './w01-rules.mjs';

const types = new Map([['修为','cultivation'],['回气','recovery'],['悟道','insight'],['突破辅','breakthrough'],['突破','breakthrough']]);
const fire = [50,300,1000,5000,20000,80000,300000];
const requireData = (ok,message)=>{if(!ok) throw new Error(message);};
// 配置用 JSON import（Cloudflare Worker 里没有文件系统）；每次复制一份，避免改到共享对象
const DOCS = {'2-herbs.json':herbsDoc,'3-recipes.json':recipesDoc,'5-gongfa.json':manualsDoc};
const read = file => structuredClone(DOCS[file]);
// W-07 装备与物品：总策划 §6 + 数值表 §1.6，逐阶数值取自模拟 v3.5（见文件 _meta）
const equipmentFile = () => structuredClone(equipmentDoc);
function index(rows,prefix,field,count) {
  requireData(Array.isArray(rows) && rows.length===count,'条目数量错误：'+prefix);
  const ids = new Map();
  for(const row of rows) {
    const id=row[field];
    requireData(typeof id==='string' && new RegExp('^'+prefix+'-[0-9]{3}$').test(id) && !ids.has(id) &&
      typeof row.name==='string' && row.name.trim() && ((prefix==='PILL' && row.recipe_id===null && row.band===null) || (Number.isInteger(row.band) && row.band>=0 && row.band<7)),'ID、名称或段位错误：'+id);
    ids.set(id,row);
  }
  return ids;
}

export function loadMuseCatalog() {
  const herbsFile=read('2-herbs.json'), recipesFile=read('3-recipes.json'), manualsFile=read('5-gongfa.json');
  for(const doc of [herbsFile,recipesFile,manualsFile]) requireData(doc._meta?.plan_version==='V3.6.2','配置版本错误');
  const herbs=index(herbsFile.items,'HERB','herb_id',60);
  const recipes=index(recipesFile.recipes,'RECIPE','recipe_id',53);
  const pills=index(recipesFile.pills,'PILL','pill_id',56);
  const manuals=index(manualsFile.items,'GF','gongfa_id',92);
  for(const [id,row] of recipes){
    const pill=pills.get(row.pill_id);
    requireData(pill?.recipe_id===id && pill.band===row.band && pill.grade===row.grade && pill.name===row.pill_name &&
      types.has(row.effect_category) && row.fire_cost===fire[row.band] && Array.isArray(row.ingredients),'丹方引用或火耗错误：'+id);
    const seen=new Set();
    let sum=0;
    for(const line of row.ingredients){
      const herb=herbs.get(line.herb_id);
      requireData(herb && herb.name===line.herb_name && herb.band<=row.band && !seen.has(line.herb_id) &&
        Number.isInteger(line.qty) && line.qty>=2 && line.qty<=4,'材料引用或数量错误：'+id);
      seen.add(line.herb_id);
      sum+=line.qty;
    }
    requireData(sum===row.total_herbs && sum>=5 && sum<=12,'配方材料总数错误：'+id);
  }
  for(const [id,row] of pills) requireData(row.recipe_id===null ? (row.pill_effect===null || row.pill_effect==='仅供收藏') :
    recipes.get(row.recipe_id)?.pill_id===id,'丹药反向引用错误：'+id);
  for(const [id,row] of manuals) requireData(Number.isInteger(row.min_realm?.id) &&
    row.min_realm.id>=0 && row.min_realm.id<21 && Number.isSafeInteger(row.exp_table?.total_exp_to_max) &&
    row.exp_table.total_exp_to_max>0,'功法境界或经验错误：'+id);
  const gear=equipmentFile();
  requireData(gear._meta?.plan_version==='V3.6.2' && Array.isArray(gear.items) && Array.isArray(gear.equipment) &&
    gear.equipment.length===28 && gear.items.some(item=>item.id===gear.manualPageId),'装备配置错误');
  return {
    version:'3.6.2', epicRecipeNormalDrops:true,
    items:gear.items, equipment:gear.equipment, equipmentMaterials:gear.equipmentMaterials, manualPageId:gear.manualPageId,
    herbs:[...herbs].map(([id,r])=>({...r,id,tier:r.band+1,yield_per_seed:fieldYieldPerSeed})),
    recipes:[...recipes].map(([id,r])=>({...r,id,tier:r.band+1,pillId:r.pill_id,fireCost:r.fire_cost,
      ingredients:r.ingredients.map(line=>({...line,herbId:line.herb_id,quantity:line.qty}))})),
    pills:[...[...pills].map(([id,r])=>({...r,id,kind:types.get(recipes.get(r.recipe_id)?.effect_category)??'pending'})),
      // 20 种大境专属丹 × 下/中/上/极（变更补丁 2026-12-01 第 5 条）：RP-<目标大境>-<品>；坊市卖下中上，极品只能自炼（自炼等 realm_pills 配置）
      ...realmGates.pill_names.flatMap((name, i) => realmGates.grades.map((grade, g) => { const target = i + 1, id = realmPillId(target, g), gate = isGate(target);
        return {pill_id:id, id, name, recipe_id:null, band:Math.floor(target / 3), grade, kind:'realm', gift:true, target, gradeIndex:g, gate,
          pill_effect:gate ? `段门：突破进入${realmNames[target]}时服用，成功率 ${realmGates.gate_pill_chance[g] * 100}%（成败都消耗）`
            : `突破进入${realmNames[target]}时服用，成功率 +${realmGates.non_gate_bonus[g] * 100}%`}; }))],
    manuals:[...manuals].map(([id,r])=>({...r,id,grade:r.quality,minRealm:r.min_realm.id,maxXp:r.exp_table.total_exp_to_max})),
  };
}
