// 神宠（2026-12-02 Louis：神宠图鉴，暂定 10 只）
// 现在只是外观：修炼页跟着走、历练赶路骑着走；没有属性加成。怎么获得、加成多少等 Louis / Muse 定。
// 暂定：冰魄雪鹿开局送，其余 9 只先挂在图鉴里显示「获取途径待开放」。
export const PET_IDS = ['deer', 'lion', 'tiger', 'luan', 'fox', 'baize', 'turtle', 'kun', 'peng', 'dragon'];
export const STARTER_PET = 'deer';

export function ensurePet(state) {
  const p = state.pet ??= {owned: [], active: STARTER_PET};
  if (!p.owned.includes(STARTER_PET)) p.owned.unshift(STARTER_PET);
}

export function setPet(state, petId) {
  ensurePet(state);
  if (petId === null || petId === '') { state.pet.active = null; return '神宠回洞府歇息了'; }
  if (!PET_IDS.includes(petId)) throw new Error('没有这只神宠');
  if (!state.pet.owned.includes(petId)) throw new Error('还没有收服这只神宠');
  state.pet.active = petId;
  return '已选为随身神宠';
}
