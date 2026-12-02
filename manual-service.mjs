import {addStack} from './inventory.mjs';
import {HOUR} from './rules.mjs';
import {adventureConfig} from './adventure-rules.mjs';

const grades = ['凡','良','精','灵','玄','地','天','仙','神'];
const cumulative = [.30,.55,.70,.82,.90,.92,.96,.99,1];

export function loadManualRules(catalog,pageId) {
  if (pageId === undefined) return null;
  if (!catalog.items.has(pageId)) throw new Error('功法残页引用无效');
  const pools=grades.map(grade=>[...catalog.manuals.values()].filter(row=>row.grade===grade));
  if (pools.flat().length !== catalog.manuals.size || pools.some(pool=>!pool.length ||
      pool.some(row=>!Number.isInteger(row.minRealm) || row.minRealm<0 || row.minRealm>20 ||
        !Number.isSafeInteger(row.maxXp) || row.maxXp<=0))) throw new Error('功法档位与经验配置不完整');
  return {pools,pageId,catalog,focus:adventureConfig.manualFocus};
}

export function synthesizeManual(state,rules,random) {
  if (!rules) throw new Error('正式功法配置尚未导入');
  const roll=random();
  const grade=cumulative.findIndex(limit=>roll<limit);
  const pool=rules.pools[grade];
  const row=pool[Math.floor(random()*pool.length)];
  const owned=state.ownedManuals ?? {};
  const current=Object.hasOwn(owned,row.id) ? owned[row.id] : undefined;
  const points=state.enlightenment ?? 0;
  if (current>=row.maxXp && !Number.isSafeInteger(points+2*(grade+1))) throw new Error('悟道点异常');
  addStack(state,rules.catalog,rules.pageId,-10);
  if (current===undefined) owned[row.id]=0;
  else if (current<row.maxXp) owned[row.id]=Math.min(row.maxXp,current+row.maxXp*.1);
  else state.enlightenment=points+2*(grade+1);
  state.ownedManuals=owned;
  return row.name;
}

export function trainManuals(state,rules,elapsedMs,now=Date.now()) {
  if (!rules || !state.ownedManuals || elapsedMs<=0) return;
  const training=Object.entries(state.ownedManuals).map(([id,xp])=>[rules.catalog.manuals.get(id),xp])
    .filter(([row,xp])=>row && xp<row.maxXp);
  if (!training.length) return;
  // 历练中：攻击类功法按 focus.attackWeight 倾斜分经验，总量不变（w04 manualFocus）
  const focus=rules.focus, adventuring=focus && state.adventure && state.adventure.endsAt>now;
  const weight=row=>adventuring && focus.attackStats.includes(row.main_stat) ? focus.attackWeight : 1;
  const total=100*2**(state.realm/2)*elapsedMs/HOUR, sumW=training.reduce((t,[row])=>t+weight(row),0);
  for (const [row,xp] of training) {
    const share=total*weight(row)/sumW;
    const gained=share/(1+.5*Math.max(0,row.minRealm-state.realm));
    state.ownedManuals[row.id]=Math.min(row.maxXp,xp+gained);
  }
}

export function manualBonus(state) {
  const values=Object.values(state.ownedManuals??{});
  const xp=values.reduce((total,value)=>total+(Number.isFinite(value)&&value>0 ? value : 0),0);
  return .5*Math.min(values.length/92,xp/4262000);   // FINAL5 第九节：分母 4,262,000（= 九档升满经验之和；旧 4,233,000 作废）
}
