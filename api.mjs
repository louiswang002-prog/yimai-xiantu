import {accelFurnace, accelField, accelView} from './stone-accel.mjs';
import {codexBonus, codexView, registerHerb, registerPill, registerGear, registerMonster, registerAll} from './codex6.mjs';
const codexCult = s => codexBonus(s).cult;
import {setSkillQi, skillQiPrefs, skillQiCost} from './skill-qi.mjs';
import {loadManualRules,synthesizeManual,trainManuals,manualBonus} from './manual-service.mjs';
import {estateView,upgradeEstate,dispatch,claimDispatch,recruit, estatePanel } from './estate.mjs';
import { loadAdventure, startAdventure, queueAdventure, finishAdventure, settleAdventures, adventureView, adventureQueueView, mapForecast , useTravelCard, travelCardView} from './adventure-service.mjs';
import { sellHerbs, loadSeedOffers, buySeeds, herbPrices } from './market.mjs';
import { validateAlchemy, openFurnace, claimFurnace, usePill, debitPill, furnaceView, alchemyPreview, starterRecipes } from './alchemy-service.mjs';
import { loadCatalog, ring, ringView, wear, remove, addStack, enhance, recycle, refine, migrateLoot, equipmentBonuses } from './inventory.mjs';
import { readJson } from './request.mjs';

// 公告列表 = 后台发布的 + 内置的（按 id 去重，后台删掉的内置公告记在 notices-del），新的在前
async function noticeList(chat) {
  let list = [], del = [];
  try { list = JSON.parse(await chat.kv.get('notices')) ?? []; } catch {}
  try { del = JSON.parse(await chat.kv.get('notices-del')) ?? []; } catch {}
  const ids = new Set(list.map(n => n.id));
  return [...list, ...DEFAULT_NOTICES.filter(n => !ids.has(n.id) && !del.includes(n.id))].sort((a, b) => b.at - a.at);
}
// 游戏公告：后台发布，存在 kv 'notices'；还没发过时显示这条默认的更新说明
const DEFAULT_NOTICES = [{id: 'n-comp1204', at: Date.UTC(2026, 11, 4, 20, 0), title: '更新补偿已发放', body: "各位道友：\n感谢大家在这段时间更新里的耐心和反馈。补偿已经发到每位道友的邮件里，点右上角「信」领取：\n\n· 聚灵丹 ×20\n· 全部灵宠\n· 功法残页 ×50\n· 灵草种子 ×20（按你当前所在的段）\n\n每个账号限领一次，30 天内有效，过期作废。补偿发给发放时已经建好的账号。\n\n有问题欢迎在世界频道告诉我们！"}, {id: 'n-soc1', at: Date.UTC(2026, 11, 4, 2, 0), title: '新功能：传音（好友、私聊、拜访偷菜）', body: "各位道友：\n底部导航的「功法」换成了「传音」，功法挪到「人物」页里（右下角的功法入口）。\n\n【传音】\n· 世界：就是原来的世界频道。\n· 宗门、组队：频道先建好，玩法即将开放。\n· 好友：在世界频道点道友名字、或在天下仙榜点一行，就能加好友、拜访洞府；也可以输入对方编号加好友。好友之间可以私聊。\n\n【拜访洞府】\n· 帮忙浇灌：缩短对方灵草的生长时间，每块地每轮最多浇 5 次。\n· 顺手摘取：灵草成熟满 1 小时后可以摘，每次 2–5 株；每块地每轮只能被摘 1 次；每人每天最多摘 10 次；万年灵草摘不了。\n· 谁来摘过、谁来浇过，都会记在「好友」页的来访记录里。成熟了记得早点收！"}, {id: 'n-f11a', at: Date.UTC(2026, 11, 4, 1, 0), title: '新玩法上线：悬赏阁新版、历练卡、符箓', body: "各位道友：\n下面三块已经上线，坊市玩家摊位、道场装饰、神宠兑换会陆续跟上。\n\n【悬赏阁新版】\n· 每日悬赏 5 张，品级分凡、灵、玄、天，品级越高赏金越多；玄品、天品额外多给令牌。\n· 5 张里固定有 1 张交物（交灵草 10 株，或交本段修为丹 1 颗）。\n· 斩妖目标改成在本境历练图斩指定妖兽，普通、困难、地狱都算。\n· 5 张全部交令开全勤宝箱，连续全勤每天 +5% 灵石赏金，最多 +30%。\n· 宗门委托每周 3 张；急报每天 2 次，限时 2 小时，赏金翻倍。\n· 新增境界试炼：每进一个新大境界发 3 张。\n· 新增机缘奇遇：当天历练打得越多越容易遇到，交 1 株灵草和 1 颗修为丹，可得令牌或丹方。\n· 令牌商店：功法残页、强化石、灵草种子，另有 4 个称号（各 60 令牌，纯显示）。\n· 旧的悬赏已作废，已有的令牌全部保留。\n\n【历练卡】\n· 历练结束时有几率获得 1 小时卡或 2 小时卡，地狱模式几率翻倍，最多存 10 张。\n· 在选图页对打完过整场的图点「用卡」，立即拿到那一场的灵石（2 小时卡拿两倍），不给掉落物品和修为。每天最多用 2 张。\n\n【符箓】\n· 历练选图页右上角点「符箓」进入符案画符：每张花灵石和本段妖兽材料，每天最多画 10 张。\n· 攻击符、护体符、噬血符、减伤符：选好「带上」后每场历练开场用 1 张。\n· 画符有 5% 出极品（效果 ×1.5），连续 50 次必出；还有 1% 直接出稀有的替死符：历练倒下时自动满血复活继续打。\n· 突破护身符：大境界突破时自动补足（与辅助丹合计最多 3 个，成功率最高 98%）。\n\n有问题或建议，欢迎在世界频道告诉我们！"}, {id: 'n-pre1204', at: Date.UTC(2026, 11, 3, 23, 15), title: '更新预告：悬赏阁、符箓、坊市等新玩法', body: "各位道友：\n接下来几天会陆续更新一批新玩法，每块做好就上线，不另行停服。更新时如果页面自动刷新一下，属于正常现象，修炼、历练进度都不会丢。\n\n【即将上线】\n· 悬赏阁新版：每日悬赏、宗门任务、急报、奇遇、试炼，完成可得灵石和悬赏令牌；令牌商店可兑换强化石、残页、称号和神宠。\n· 历练卡：历练结束时有几率获得，使用后立即拿到 1 或 2 小时的历练灵石和杂物。\n· 符箓：在符案画符，有攻击符、护体符、噬血符、减伤符、突破护身符、替死符、灵田符，画符有几率出极品。\n· 洗练锁：洗练装备时可以锁住满意的词条，只重洗其余的。\n· 坊市新版：道友之间互相买卖，显示参考价，一键挂单。\n· 外观：道场装饰、神宠饰品、世界传音。\n· 图鉴：统一入口，分页签浏览。\n\n具体上线时间以后续公告为准。有问题或建议，欢迎在世界频道告诉我们！"}, {id: 'n-f9', at: Date.UTC(2026, 11, 3, 17, 30), title: '历练改版上线（12 月 3 日）', body: "历练全面改版，今天上线，各位道友上线可以先去历练页看看。\n\n【历练：普通 · 困难 · 地狱】\n· 每个大境界一张历练图，每张分普通、困难、地狱三档。\n  - 普通：稳妥，适合本境修士，也适合回头补材料。\n  - 困难：装备要比一般好一些才打得穿。\n  - 地狱：好装备、好材料主要在这里，也最容易倒下。\n· 选图时每档都写着预计灵石，以及能不能打完、约打到几成会倒下。\n· 一场 1 小时，画面上一场会遇到 120 只以上的妖兽（境界越高越多），越往后越强。\n· 每打完一小队妖兽弹一次战利品（灵石、杂物和掉落），不再一只一只零碎地加。\n· 力竭倒下本场就结束，已经得到的奖励全部保留。\n· 装备品质按难度来：普通多出凡品、良品；困难多出精品；地狱多出灵品、仙品。\n· 新增清场宝箱：一场打满且没有倒下，每天每张图每个难度可开一次。\n· 新增首通奖励：每张图第一次完整打完，奖励灵石和种子。\n\n【敬请期待】\n· 历练卡：历练中有几率获得，使用后立即拿到 1–2 小时的历练收益。\n· 悬赏阁新版、坊市玩家摊位、道场装饰与神宠饰品、世界传音。\n\n数值还在内测调整中，觉得太难或太简单，欢迎在世界频道告诉我们！"}, {id: 'n-v38', at: Date.UTC(2026, 11, 3, 12), title: '《一脉仙途》V3.8 更新公告', body: "各位道友：\nV3.8 版本已经上线，修炼、突破、图鉴、神宠都有新内容。主要更新如下。\n\n【一、境界与突破】\n· 境界名重新整理，共 21 个大境界：炼气、筑基、金丹、元婴、化神、炼虚、合体、大乘、渡劫、真仙、玄仙、金仙、太乙金仙、大罗金仙、神人、天神、神王、神皇、神帝、真灵、道祖。\n· 每个大境界都有专属突破丹，分下、中、上、极四品，品质越高，成功率越高。\n· 进入元婴、合体、真仙、太乙金仙、天神、神帝这六个境界时，需要服用突破丹或者硬闯关卡。连续失败到第 10 次必定成功，不会一直卡住。\n· 原有的破境丹、澄心丹、定心丹分别更名为破障丹、清心丹、护脉丹，作为辅助丹继续使用。\n· 新手礼包新增：中品筑基丹 1 颗、下品回灵丹 5 颗。\n\n【二、灵气与技能】\n· 历练中释放功法技能会消耗灵气，灵气不足时只能普通攻击。\n· 回气丹的回复量随灵脉等级提高。\n· 新增\"保留突破灵气\"开关（默认开启），技能不会把突破需要的灵气用掉。\n\n【三、灵石加速】\n· 筑基之后，可以花灵石加速丹炉和灵田。每天有额度上限，每一炉、每一块地最多缩短一半的时间。\n\n【四、图鉴】\n· 修炼页新增\"万象图鉴\"入口，灵草、丹药、装备、功法、妖兽、天机、地图、神宠、洞天全部收在这里。\n· 登记图鉴可以获得永久加成，包括修炼速度、攻防、炼丹成功率、灵草产量等。每一页都写明当前的加成和下一档奖励。\n\n【五、神宠】\n· 新增 10 只神宠：冰魄雪鹿、赤焰狻猊、啸天雷虎、青鸾、九尾天狐、白泽、镇海玄武、北冥鲲、金翅大鹏、应龙。\n· 开局赠送冰魄雪鹿，其余神宠的获取方式即将开放。\n· 选定的神宠会在道场里陪你打坐、夜里睡觉，点它会做专属动作；历练赶路时，它会作为坐骑载你前行。\n· 神宠为纯外观，不影响任何数值。\n\n【六、其他】\n· 储物戒改版：点任何物品都会弹出介绍、用途和需求。\n· 修复苹果手机打开图鉴、反复切换页面时闪退；修复储物戒、功法页第二次打开空白。\n\n【敬请期待】\n· 历练改版：每张地图分普通、困难、地狱三种难度，妖兽越打越强，战斗逐招实打，途中可能遇到其他道友。\n· 坊市玩家摊位：道友之间互相买卖灵草、丹药、强化石等。\n· 道场装饰、神宠饰品、世界传音。\n· 好友互动：浇灌灵田、论道、交换物品。\n· 悬赏阁、符箓、历练卡。\n\n祝各位道友仙途顺遂，早证大道！"}];
import { checkinView, claimCheckin } from './checkin.mjs';
import { chatStore, cleanText, canSpeak } from './chat-service.mjs';
import { leaderboards, trackRank } from './leaderboard.mjs';
import { ensureNewbieMail, claimMail, ensureCompMail, COMP, compEligible, compExpires } from './mail-service.mjs';
import { buyRealmPill, realmPillShop } from './realm-pill.mjs';
import { ensurePet, setPet, PET_IDS } from './pets.mjs';
import { codexSync } from './codex.mjs';
import { ensureQuests, questView, claimQuest, refreshQuest, buyQuestShop, setQuestTitle } from './quest-service.mjs';
import { qbump } from './quest-stat.mjs';
import { socialService, pubOf, socialDayOf } from './social.mjs';
import { drawTalisman, setTalismanUse, guardBonus, talismanView } from './talisman.mjs';
import { adventureScript } from './lilian-script.mjs';
import { learnRecipe, decomposeRecipe } from './recipe-scroll.mjs';
import { alchemyConfig } from './alchemy-rules.mjs';
import { DECOMPOSE_HOURS } from './recipe-scroll.mjs';
import { hashPassword, sameText, checkSignup, newInviteCode, limiter, playerSummary } from './account-service.mjs';
import { serverDay, dayStartMs, adventureConfig, runFee, adventureTerms } from './adventure-rules.mjs';
import {advanceSession, disconnect, reminderView, setReminders, acknowledgeReminder,
  trackAdventureQueue, trackFurnaceQueue} from './offline-service.mjs';
import {
  cultivationRate, breakthroughRules, majorRules, isGate, realmGates, parseRealmPill, realmPillName, breakthroughPillMax, recoverQi, qiCapacity, HOUR, qiRegenPerHour, breakthroughPillBonus,
  layerThreshold, layersPerRealm, realmRequirement, realmNames, realmAttributes, combatPower, veinCap, veinUpgradeCost,
  offlineRate, offlineCapMs, sessionGraceMs,
} from './w01-rules.mjs';
import { createFarmRules, fieldBaseHours, fieldProgress, maxFieldPlots, unlockedPlots, seedChoice } from './farm-rules.mjs';
import species from './species.json' with {type: 'json'};
import herbRules from './w02/herbs.json' with {type: 'json'};
const careEvents = herbRules.careEvents;
const roll = () => crypto.getRandomValues(new Uint32Array(1))[0] / 2 ** 32;
const token = () => Array.from(crypto.getRandomValues(new Uint8Array(24)), v => v.toString(16).padStart(2, '0')).join('');
const digest = async value => Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(value))), v => v.toString(16).padStart(2, '0')).join('');
const fail = (message, status = 400) => Object.assign(new Error(message), { status });
// 装备、功法规则抛出的都是给玩家看的中文原因，转成 400 原样返回（其余未知错误仍显示“操作无法完成”）
const shown = fn => { try { return fn(); } catch (error) { if (error.status) throw error; throw fail(error.message); } };
const goal = s => layerThreshold(s.realm,s.layer);
const initial = now => ({
  realm: 0, layer: 1, xp: 0, spiritStones: 1000, qi: qiCapacity(1), vein: 1, failures: 0, since: now,
  active: false, lastSeen: now, plots: Array(maxFieldPlots).fill(null), seeds: {1: 6}, herbs: {},
});
// 返回 [from,to) 内计入离线吐纳的时间段：每个服务器日取最早的 offlineCapMs，已用额度记在 s.offlineTuna。
export function offlineSpans(s, from, to) {
  const spans=[];
  for (let a=from; a<to;) {
    const day=serverDay(a), end=Math.min(to, dayStartMs(day+1));
    const used=s.offlineTuna?.day===day ? s.offlineTuna.ms : 0;
    const take=Math.max(0, Math.min(end-a, offlineCapMs-used));
    if (take>0) { spans.push([a,a+take]); s.offlineTuna={day, ms:used+take}; }
    a=end;
  }
  return spans;
}
export function settle(s, now, manualRules) {
  now = Math.max(now, s.since);
  s.qi = recoverQi(s.qi, s.vein, now - s.since);
  if (s.active) {
    const onlineUntil = s.lastSeen + sessionGraceMs;
    const online = Math.max(0, Math.min(now, onlineUntil) - s.since);
    // 离线吐纳：每个服务器日最多计 offlineCapMs（按日重置，Muse V3.8 补充脚本第 1247–1252 行逐日计）。
    const counted = offlineSpans(s, Math.max(s.since, onlineUntil), now);
    const offline = counted.reduce((t,[a,b])=>t+b-a,0);
    const boostedUntil=Math.min(now,s.insightUntil??s.since);
    const onlineBoost=Math.max(0,Math.min(boostedUntil,onlineUntil)-s.since);
    const offlineBoost=counted.reduce((t,[a,b])=>t+Math.max(0,Math.min(b,boostedUntil)-a),0);
    trainManuals(s,manualRules,online+offline*offlineRate+.5*(onlineBoost+offlineBoost*offlineRate),now);
    s.xp += cultivationRate(s.realm, s.vein) * codexCult(s) * (online + offline * offlineRate) / 1000;   // 万法录修速加成（w11）
  }
  s.since = now;
}
// realmGrade：服的大境专属丹品级（0 下 1 中 2 上 3 极，不服为 undefined）；大境突破按 majorRules（段门 / 非段门）
export function attempt(s, random = roll, pillCount = 0, consume = () => {}, realmGrade, guard = null) {
  const major = s.layer === layersPerRealm;
  if (major && s.realm === realmNames.length - 1) throw fail('已达最高境界');
  if (major && isGate(s.realm + 1) && pillCount && realmGrade === undefined) throw fail('段门硬冲不能加辅助丹，请先服专属丹');
  const rules = major ? majorRules(s.realm + 1, s.failures, pillCount, realmGrade) : breakthroughRules(false, s.failures, pillCount);
  if (guard?.count) {   // 突破护身符（w14）：只用于大境突破（段门要先服专属丹），与辅助丹合计最多 3 个，封顶 98%
    if (!major) throw fail('突破护身符只能用于大境界突破');
    if (isGate(s.realm + 1) && realmGrade === undefined) throw fail('段门硬冲不能用护身符，请先服专属丹');
    if (pillCount + guard.count > realmGates.aux_max) throw fail(`辅助丹和护身符合计最多 ${realmGates.aux_max} 个`);
    if (!rules.pity) rules.chance = Math.round(Math.min(realmGates.cap * 100, rules.chance + guard.pct) * 1e4) / 1e4;
  }
  if (s.xp < goal(s)) throw fail('修为不足');
  if (s.qi < rules.qi) throw fail('灵气不足，等待恢复');
  consume();
  s.qi -= rules.qi;
  if (random() * 100 >= rules.chance) {
    const loss = realmRequirement(s.realm) * rules.lossPercent / 100;
    s.xp = Math.max(layerThreshold(s.realm,s.layer - 1), s.xp - loss);
    s.failures++;
    return '突破失败，境界与层数保留';
  }
  s.failures = 0;
  if (major) {
    // 与 Muse 模拟一致：大境突破成功后修为清零，不结转到下一境（V3.8 补充脚本第 2434 行 tot = 0）。
    s.xp = 0;
    s.realm++;
    s.layer = 1;
  } else s.layer++;
  return '突破成功';
}
export function upgradeVein(state) {
  const level = state.vein;
  if (!Number.isInteger(level) || level < 1 || level >= veinCap(state.realm)) {
    throw fail('灵脉已达当前境界上限');
  }
  const cost = veinUpgradeCost(level);
  if (!Number.isSafeInteger(state.spiritStones) || state.spiritStones < cost) {
    throw fail('灵石不足或余额未接入');
  }
  state.spiritStones -= cost;
  state.vein++;
}

const present = ({furnace, furnaceQueue, adventure, adventureQueue, ...state}, revision, now) => ({
  ...state, manualBonus:manualBonus(state), estate:estateView(state), adventure:adventureView({adventure},now), adventureQueue:adventureQueueView({...state,adventureQueue},now), alchemy:furnaceView({...state,furnace,furnaceQueue}), revision, now, qiMax: qiCapacity(state.vein), target: goal(state),
  estatePanel:estatePanel(state,now),
  // 技能耗灵气（FINAL8）：筑基起每放一次耗多少、两个开关
  accel:accelView(state, now),   // 灵石加速：今日剩余额度与每小时价格
  skillQi:{...skillQiPrefs(state), cost:state.realm >= 1 ? skillQiCost(state.realm) : 0},
  veinPanel:{level:state.vein, maxLevel:Math.min(10,state.realm+2), qiMax:qiCapacity(state.vein),
    nextQiMax:state.vein < Math.min(10,state.realm+2) ? qiCapacity(state.vein+1) : null,
    upgradeCost:state.vein < veinCap(state.realm) ? veinUpgradeCost(state.vein) : null},
  realmName: realmNames[state.realm], realmAttributes:realmAttributes(state.realm,state.layer),
  // 修炼页要的实时数字：吐纳每秒修为、离线倍率、灵气每小时恢复、下一次突破的成功率与消耗（全部来自 W-01 配置）
  cultivation:{xpRate:cultivationRate(state.realm, state.vein) * codexCult(state), xpRateMax:cultivationRate(state.realm) * codexCult(state), offlineRate, qiPerHour:qiRegenPerHour(state.vein),
    next:{major:state.layer===layersPerRealm, ...(state.layer===layersPerRealm && state.realm < realmNames.length - 1 ? majorRules(state.realm + 1, state.failures, 0) : breakthroughRules(state.layer===layersPerRealm, state.failures, 0)),
      pillBonus:breakthroughPillBonus, pillMax:breakthroughPillMax, failures:state.failures,
      withPills:state.layer===layersPerRealm && !isGate(state.realm + 1) ? Array.from({length:breakthroughPillMax},(_,i)=>breakthroughRules(true,state.failures,i+1).chance) : [],
      // 大境专属丹（变更补丁第 5 条）：这一关能用哪种丹、各品级 0~3 颗辅助丹时的成功率
      realmPill:state.layer===layersPerRealm && state.realm < realmNames.length - 1 ? {target:state.realm + 1, name:realmPillName(state.realm + 1), gate:isGate(state.realm + 1),
        pityLeft:isGate(state.realm + 1) ? Math.max(0, realmGates.gate_pity_fails - state.failures) : null,
        chances:[0,1,2,3].map(g => Array.from({length:breakthroughPillMax + 1}, (_, a) => majorRules(state.realm + 1, state.failures, a, g).chance)),
        lossPercent:majorRules(state.realm + 1, state.failures, 0, 0).lossPercent} : null}},
  unlocked: unlockedPlots(state.realm), fieldProgress:fieldProgress(state), realmPillShop:realmPillShop(state),
});
// 悬赏阁视图要 catalog，在下发处补（present 拿不到 catalog）

// ---- 全服传闻：谁得了高品级的东西，所有在线玩家屏幕上方滚动三次 ----
// 品级色阶统一成 0 白 / 1 绿 / 2 蓝 / 3 紫 / 4 橙 / 5 赤 / 6 金（界面按这个上色）
const HERB_Q = ['凡','灵','仙','神','道'], PILL_Q = {下品:1, 中品:2, 极品:4}, GF_Q = {凡:0,良:1,精:2,灵:3,玄:4,地:5,天:5,仙:6,神:6};
const GEAR_Q = ['凡品','良品','精品','灵品','仙品'];
export const snapshot = s => ({realm:s.realm ?? 0, layer:s.layer ?? 1, herbs:{...(s.herbs ?? {})}, gear:new Set(Object.keys(s.ring?.gear ?? {})), recipes:new Set([...(s.unlockedRecipes ?? []), ...Object.keys(s.recipeScrolls ?? {})]),
  pills:{...(s.pills ?? {})}, manuals:new Set(Object.keys(s.ownedManuals ?? {}))});
// 门槛是展示用（待确认.md）：万年或神品以上灵草、灵品以上装备、任何丹方、极品或稀有丹药、灵品以上功法
export function trophies(before, s, catalog) {
  const out = [];
  // 突破大境界（Louis 2026-12-01 要求一并全服播报）
  if ((s.realm ?? 0) > before.realm) out.push({verb:'突破大境界，晋入', what:realmNames[s.realm] ?? '新境界', kind:'境界', q:Math.min(6, 2 + Math.floor(s.realm / 3))});
  for (const [key, n] of Object.entries(s.herbs ?? {})) {
    if (!(n > (before.herbs[key] ?? 0))) continue;
    let name, year, quality; try { [name, year, quality] = JSON.parse(key); } catch { continue; }
    const q = Math.max(HERB_Q.indexOf(quality), year >= 10000 ? 3 : 0);
    if (year >= 10000 || HERB_Q.indexOf(quality) >= 3) out.push({what:`${year >= 10000 ? '万年' : year >= 1000 ? '千年' : '百年'}·${quality}品 ${name}`, kind:'灵草', q});
  }
  for (const [gid, g] of Object.entries(s.ring?.gear ?? {})) {
    if (before.gear.has(gid) || !(g.grade >= 3)) continue;
    const d = catalog.equipment.get(g.definitionId);
    out.push({what:`${GEAR_Q[g.grade]} ${d?.name ?? '法宝'}`, kind:'装备', q:g.grade});
  }
  for (const rid of new Set([...(s.unlockedRecipes ?? []), ...Object.keys(s.recipeScrolls ?? {})])) {
    if (before.recipes.has(rid)) continue;
    const r = catalog.recipes.get(rid); if (!r) continue;
    out.push({what:`${r.grade}丹方《${r.name}》`, kind:'丹方', q:Math.max(3, PILL_Q[r.grade] ?? 3)});
  }
  for (const [pid, n] of Object.entries(s.pills ?? {})) {
    if (!(n > (before.pills[pid] ?? 0))) continue;
    const p = catalog.pills.get(pid); if (!p || (p.grade && p.grade !== '极品')) continue;
    out.push({what:`${p.grade ?? '稀有'}丹药 ${p.name}`, kind:'丹药', q:p.grade ? 4 : 5});
  }
  for (const mid of Object.keys(s.ownedManuals ?? {})) {
    if (before.manuals.has(mid)) continue;
    const m = catalog.manuals.get(mid); if (!m || (GF_Q[m.quality] ?? 0) < 3) continue;
    out.push({what:`${m.quality}品功法《${m.name}》`, kind:'功法', q:GF_Q[m.quality]});
  }
  return out;
}
const response = (data, status = 200) => Response.json(data, {status, headers: {'Cache-Control':'no-store'}});
export function createHandler(db, clock = Date.now, random = roll, options = {}) {
  const {plant,tend,collect} = createFarmRules(options.farm);
  const catalog = loadCatalog(options.config);
  validateAlchemy(catalog);
  const seedOffers = loadSeedOffers(options.config?.seedOffers);
  const adventure = loadAdventure();
  const manualRules = loadManualRules(catalog,options.config?.manualPageId);
  const advance = (data, now, touch) => advanceSession(data,now,
    (state,at)=>{ migrateLoot(state,catalog,manualRules?.pageId); settle(state,at,manualRules??{catalog}); },
    at=>settleAdventures(data.state,at,catalog,manualRules?.pageId),touch);
  const herbsByTier = new Map();
  for (const herb of catalog.herbs.values()) {
    const pool = herbsByTier.get(herb.tier) ?? [];
    pool.push(herb);
    herbsByTier.set(herb.tier,pool);
  }
  // 种子带名字（Louis 2026-12-01）：种子一到手就随机定好是哪种灵草，存在 state.seedNames[段][品种] = 粒数，
  // 总数始终等于 state.seeds[段]；播种时玩家挑一种种下（不挑就从袋里随机抽一粒）。返回是否有改动。
  const seedPool = tier => { const pool = herbsByTier.get(tier); return pool?.length ? pool.map(h => h.id) : (species[tier - 1] ?? []); };
  // 品种用独立随机源（不占用注入的 random，避免打乱突破、掉落等按次数校验的随机序列）
  const seedRoll = () => crypto.getRandomValues(new Uint32Array(1))[0] / 2 ** 32;
  const nameSeeds = state => {
    let changed = false;
    for (const [tier, n] of Object.entries(state.seeds ?? {})) {
      const ids = seedPool(Number(tier)); if (!ids.length || !Number.isSafeInteger(n)) continue;
      state.seedNames ??= {}; const bag = state.seedNames[tier] ??= {};
      let have = Object.values(bag).reduce((a, b) => a + b, 0);
      while (have < n) { const id = ids[Math.floor(seedRoll() * ids.length)]; bag[id] = (bag[id] ?? 0) + 1; have++; changed = true; }
      while (have > n) { const keys = Object.keys(bag).filter(k => bag[k] > 0); const k = keys[Math.floor(seedRoll() * keys.length)]; if (--bag[k] <= 0) delete bag[k]; have--; changed = true; }
    }
    return changed;
  };
  const tables = Object.fromEntries(Object.entries(catalog).map(([key,entries]) => [key,entries.size]));
  const tries = limiter(), pings = new Map();
  // 传闻存进数据库（core_lab_news），保留 3 天：没在线的人上线后也能补看；没有数据库时（部分单元测试）退回内存
  const NEWS_KEEP = 3 * 24 * HOUR, memNews = []; let memSeq = 0;
  const announce = async (s, list, now) => {
    for (const t of list) {
      const item = {who:s.name ?? '一位道友', ...t};
      if (db?.db) {
        await db.db.prepare('INSERT INTO core_lab_news (at, data) VALUES (?, ?)').bind(now, JSON.stringify(item)).run();
        await db.db.prepare('DELETE FROM core_lab_news WHERE at < ?').bind(now - NEWS_KEEP).run();
      } else { memNews.push({id:++memSeq, at:now, ...item}); if (memNews.length > 30) memNews.shift(); }
    }
  };
  const recentNews = async now => {
    if (!db?.db) return memNews.filter(n => now - n.at < NEWS_KEEP).slice(-12);
    const rows = await db.db.prepare('SELECT id, at, data FROM core_lab_news WHERE at >= ? ORDER BY id DESC LIMIT 12').bind(now - NEWS_KEEP).all();
    return rows.reverse().map(r => ({id:r.id, at:r.at, ...JSON.parse(r.data)}));
  };
  // 世界频道（chat-service.mjs）
  const chat = chatStore(db?.db ?? null);
  // 战力：和人物页一样（境界属性 + 装备加成，W-01 战力权重）
  const powerOf = s => { const a = realmAttributes(s.realm ?? 0, s.layer ?? 1), g = equipmentBonuses(s, catalog);
    return combatPower({attack:(a.attack ?? 0) + (g.attack ?? 0), defense:(a.defense ?? 0) + (g.defense ?? 0), health:(a.health ?? 0) + (g.health ?? 0)}); };
  const boards = leaderboards(() => db.list(), {power:powerOf}, chat.kv);
  const social = socialService({db, kv:chat.kv});
  const chatView = (m, me) => ({id:m.id, at:m.at, name:m.name, title:m.title ?? null, realm:m.realm, realmName:m.realmName, text:m.text, share:m.share ?? null, emoji:m.emoji ?? null, mine:m.pid === me, pub:m.pid ? pubOf(m.pid) : null});
  // 炫耀：只能发自己有的东西，服务器照存档生成快照（别人看到的属性是真的）
  const shareOf = (state, share) => {
    if (share == null) return null;
    const {kind, id} = share ?? {};
    if (typeof id !== 'string') throw fail('要炫耀的东西不对');
    if (kind === 'gear') {
      const g = ringView(state, catalog).equipment.find(e => e.id === id && e.slot);
      if (!g) throw fail('储物戒里没有这件装备');
      return {kind, name:g.name, tier:g.tier, grade:g.grade, slot:g.slot, stats:g.stats, power:g.power, affix:g.affix, affixCap:g.affixCap,
        level:g.worn ? ring(state).upgrade[g.slot] ?? 0 : 0};
    }
    if (kind === 'recipe') {
      const r = catalog.recipes.get(id);
      if (!r || !(state.unlockedRecipes ?? []).includes(id)) throw fail('你还没有这张丹方');
      return {kind, id, name:r.name, grade:r.grade, band:r.band, effect:r.effect_category};
    }
    if (kind === 'gongfa') {
      const m = catalog.manuals.get(id);
      if (!m || !Object.hasOwn(state.ownedManuals ?? {}, id)) throw fail('你还没有这部功法');
      return {kind, id, name:m.name, quality:m.quality, type:m.type, stat:m.main_stat, skill:m.skill?.skill_name ?? null};
    }
    throw fail('要炫耀的东西不对');
  };
  const maxTier = Math.max(1, ...[...adventure.maps.values()].map(map => map.tier));
  const sql = () => { if (!db?.db) throw fail('账号服务未接入', 503); return db.db; };
  // 新手礼：一把一阶凡品法剑并直接穿上（Louis 2026-12-01 玩家反馈"刚上来不出装备打不过"）。
  // 裸装一段每只要 6 分多钟，一小时只能打 9 只；有这把剑约 2.5 分钟一只、能打满 20 只。只在线上开（options.starterKit），老号补发一次。
  const giveStarterKit = state => {
    if (!options.starterKit || state.starterKit) return;
    state.starterKit = 1;
    const r = ring(state), def = [...catalog.equipment.values()].find(d => d.slot === 'weapon' && d.tier === 1);
    if (!def || r.worn.weapon) return;
    if (!Object.hasOwn(r.gear, 'starter-weapon')) r.gear['starter-weapon'] = {definitionId:def.id, grade:0};
    r.worn.weapon = 'starter-weapon';
  };
  // 建一个新存档（和原 register 相同的开局），返回 key 的摘要 id
  const createSave = async (now, extra = {}) => {
    const state = initial(now);
    state.unlockedRecipes = starterRecipes(catalog);
    Object.assign(state, extra.state ?? {});
    giveStarterKit(state);
    ensureNewbieMail(state, catalog, now);
    ensurePet(state);
    const id = await digest(token());
    await db.insert(id, {state, receipts:[], sessions:[], profile:extra.profile});
    return id;
  };
  // 给账号开一个会话（登录、注册成功后都走这里）
  const openSession = async (id, now) => {
    for (let attempt = 0; attempt < 3; attempt++) {
      const row = await db.read(id);
      if (!row) throw fail('账号不存在', 401);
      const secret = token();
      advance(row.data,Math.max(now,row.data.state.since));
      row.data.sessions = [...row.data.sessions.slice(-7), await digest(secret)];
      const p = row.data.profile ??= {};
      p.lastLogin = now; p.loginCount = (p.loginCount ?? 0) + 1;
      if (await db.swap(id, row.revision, row.data)) return id + '.' + secret;
    }
    throw fail('请重新登录', 409);
  };
  const adminCheck = async (request, now) => {
    const m = /^Bearer adm\.([a-f0-9]{48})$/.exec(request.headers.get('Authorization') || '');
    if (!m) throw fail('请先登录后台', 401);
    const row = await sql().prepare('SELECT expires FROM core_lab_admin_sessions WHERE hash = ?').bind(await digest(m[1])).first();
    if (!row || row.expires < now) throw fail('后台登录已过期，请重新登录', 401);
  };
  return async request => {
    try {
      const path = new URL(request.url).pathname.split('/').at(-1);
      const method = request.method;
      const ip = request.headers.get('CF-Connecting-IP') ?? 'local';
      if (path === 'signup' && method === 'POST') {
        const body = await readJson(request,['invite','username','password','name']);
        checkSignup(body);
        const now = clock(), invite = body.invite.trim().toUpperCase(), username = body.username.toLowerCase(), name = body.name.trim();
        tries.check('ip:' + ip, now);
        const db2 = sql();
        if (await db2.prepare('SELECT 1 AS x FROM core_lab_logins WHERE username = ?').bind(username).first()) throw fail('这个账号已被注册');
        const code = await db2.prepare('SELECT code FROM core_lab_invites WHERE code = ? AND revoked = 0 AND used < max_uses').bind(invite).first();
        if (!code) { tries.fail('ip:' + ip, now); throw fail('邀请码无效或已用完'); }
        const {salt, hash} = await hashPassword(body.password);
        const took = await db2.prepare('UPDATE core_lab_invites SET used = used + 1, used_by = CASE WHEN used_by = \'\' THEN ? ELSE used_by || \',\' || ? END WHERE code = ? AND revoked = 0 AND used < max_uses').bind(username, username, invite).run();
        if (took.meta.changes !== 1) throw fail('邀请码无效或已用完');
        const id = await createSave(now, {state:{name}, profile:{name, username, invite, createdAt:now, loginCount:0}});
        try { await db2.prepare('INSERT INTO core_lab_logins (username,account_id,salt,hash) VALUES (?,?,?,?)').bind(username, id, salt, hash).run(); }
        catch { await db2.prepare('UPDATE core_lab_invites SET used = used - 1 WHERE code = ?').bind(invite).run(); throw fail('这个账号已被注册'); }
        return response({session: await openSession(id, now), name}, 201);
      }
      if (path === 'signin' && method === 'POST') {
        const {username, password} = await readJson(request,['username','password']);
        if (typeof username !== 'string' || typeof password !== 'string' || username.length > 20 || password.length > 64) throw fail('账号或密码错误', 401);
        const now = clock(), user = username.toLowerCase();
        tries.check('u:' + user, now); tries.check('ip:' + ip, now);
        const row = await sql().prepare('SELECT account_id, salt, hash FROM core_lab_logins WHERE username = ?').bind(user).first();
        const {hash} = await hashPassword(password, row?.salt ?? '0000');
        if (!row || !sameText(hash, row.hash)) { tries.fail('u:' + user, now); tries.fail('ip:' + ip, now); throw fail('账号或密码错误', 401); }
        tries.clear('u:' + user);
        return response({session: await openSession(row.account_id, now)});
      }
      // 后台密码：优先用 Cloudflare 机密 ADMIN_PASSWORD；没设时由第一次打开后台的人设置（只存加盐摘要）
      const storedAdmin = () => sql().prepare('SELECT salt, hash FROM core_lab_admin WHERE id = 1').bind().first();
      const adminSession = async now => {
        const secret = token();
        await sql().prepare('DELETE FROM core_lab_admin_sessions WHERE expires < ?').bind(now).run();
        await sql().prepare('INSERT INTO core_lab_admin_sessions (hash, expires) VALUES (?, ?)').bind(await digest(secret), now + 30 * 24 * HOUR).run();
        return 'adm.' + secret;
      };
      // 崩溃记录：页面被系统杀掉（iPhone 内存超限会自动刷新）后，下次打开时前端补报一条。只存最近 300 条
      if (path === 'comp-stats' && method === 'GET') {   // 补偿发放统计：只有人数，不含任何玩家信息
        const rows = await db.list(); let eligible = 0, delivered = 0, claimed = 0;
        for (const r of rows) { if (!compEligible(r.data?.profile?.createdAt)) continue; eligible++;
          if (r.data?.state?.compMail?.[COMP.id]) delivered++; if ((r.data?.state?.mail ?? []).some(m => m.id === COMP.id && m.claimed)) claimed++; }
        return response({id: COMP.id, cutoff: COMP.cutoff, expires: compExpires(), eligible, delivered, claimed});
      }
      if (path === 'crash' && method === 'POST') {
        const now = clock(); tries.check('crash:' + ip, now); tries.fail('crash:' + ip, now);
        let body = {}; try { body = JSON.parse((await request.text()).slice(0, 6000)); } catch {}
        const cut = (v, n) => typeof v === 'string' ? v.slice(0, n) : '';
        const rec = {at: now, ip: cut(ip, 60), name: cut(body.name, 24), ua: cut(body.ua, 240), screen: cut(body.screen, 30), sheet: cut(body.sheet, 40), up: Number(body.up) || 0, mem: cut(body.mem, 40), vw: cut(body.vw, 20),
          trail: Array.isArray(body.trail) ? body.trail.slice(-20).map(x => cut(x, 60)) : [], err: cut(body.err, 300)};
        let list = []; try { list = JSON.parse(await chat.kv.get('crash-log')) ?? []; } catch {}
        list.push(rec); await chat.kv.set('crash-log', JSON.stringify(list.slice(-300)));
        return response({ok:true});
      }
      if (path === 'admin-status' && method === 'GET') return response({configured: !!options.adminPassword || !!await storedAdmin()});
      if (path === 'admin-setup' && method === 'POST') {
        const {password} = await readJson(request,['password']);
        if (options.adminPassword || await storedAdmin()) throw fail('后台密码已设置过，请直接登录', 409);
        if (typeof password !== 'string' || password.length < 6 || password.length > 64) throw fail('密码需 6–64 位');
        const {salt, hash} = await hashPassword(password);
        try { await sql().prepare('INSERT INTO core_lab_admin (id, salt, hash) VALUES (1, ?, ?)').bind(salt, hash).run(); }
        catch { throw fail('后台密码已设置过，请直接登录', 409); }
        return response({token: await adminSession(clock())}, 201);
      }
      if (path === 'admin-login' && method === 'POST') {
        const {password} = await readJson(request,['password']);
        const now = clock();
        tries.check('admin', now);
        let ok;
        if (options.adminPassword) ok = sameText(String(password ?? ''), options.adminPassword);
        else {
          const row = await storedAdmin();
          if (!row) throw fail('后台密码还没设置，请先设置', 409);
          ok = sameText((await hashPassword(String(password ?? '').slice(0, 64), row.salt)).hash, row.hash);
        }
        if (!ok) { tries.fail('admin', now); throw fail('后台密码错误', 401); }
        tries.clear('admin');
        return response({token: await adminSession(now)});
      }
      if (path.startsWith('admin-')) {
        const now = clock();
        await adminCheck(request, now);
        if (path === 'admin-players' && method === 'GET') {
          const rows = await db.list();
          const notes = new Map((await sql().prepare('SELECT code, note FROM core_lab_invites').bind().all()).map(r => [r.code, r.note]));
          const players = rows.map(row => ({...playerSummary(row.id, row.data, now, pings.get(row.id), maxTier, pid => catalog.pills.get(pid)?.name ?? pid), inviteFor: notes.get(row.data.profile?.invite) ?? ''}))
            .sort((a, b) => Number(b.online) - Number(a.online) || b.seenAt - a.seenAt);
          return response({now, players, online:players.filter(p => p.online).length});
        }
        if (path === 'admin-invites' && method === 'GET') {
          const invites = await sql().prepare('SELECT code, created_at AS createdAt, note, max_uses AS maxUses, used, used_by AS usedBy, revoked FROM core_lab_invites ORDER BY created_at DESC LIMIT 500').bind().all();
          return response({invites});
        }
        if (path === 'admin-invite' && method === 'POST') {
          const {count = 1, note = '', maxUses = 1} = await readJson(request,['count','note','maxUses']);
          if (!Number.isInteger(count) || count < 1 || count > 50) throw fail('一次生成 1–50 个');
          if (!Number.isInteger(maxUses) || maxUses < 1 || maxUses > 1000) throw fail('每个码可用 1–1000 次');
          if (typeof note !== 'string' || !note.trim() || note.length > 20) throw fail('请写上这个码给谁（最多 20 字）');
          const codes = [];
          for (let i = 0; i < count; i++) {
            const code = newInviteCode();
            await sql().prepare('INSERT INTO core_lab_invites (code, created_at, note, max_uses) VALUES (?,?,?,?)').bind(code, now, note.trim(), maxUses).run();
            codes.push(code);
          }
          return response({codes}, 201);
        }
        if (path === 'admin-revoke' && method === 'POST') {
          const {code} = await readJson(request,['code']);
          if (typeof code !== 'string') throw fail('缺少邀请码');
          await sql().prepare('UPDATE core_lab_invites SET revoked = 1 WHERE code = ?').bind(code).run();
          return response({ok:true});
        }
        // 调号（后台测试用）：把某个玩家调到指定境界 / 层数，可选送齐全部神宠。只改境界、层数、修为、神宠，别的不动
        if (path === 'admin-boost' && method === 'POST') {
          const {id: pid, realm, layer, pets} = await readJson(request, ['id', 'realm', 'layer', 'pets']);
          if (typeof pid !== 'string' || !Number.isInteger(realm) || !Number.isInteger(layer) || realm < 0 || realm >= realmNames.length || layer < 1 || layer > layersPerRealm) throw fail('参数不对');
          // 后台列表里的 id 只显示前 8 位：按前缀（或邀请码 / 账号）找到唯一的那个号
          const hits = (await db.list()).filter(r => r.id === pid || r.id.startsWith(pid) || r.data.profile?.invite === pid || r.data.profile?.username === pid);
          if (hits.length !== 1) throw fail(hits.length ? '对上了多个号，请换个更精确的' : '没有这个玩家', 404);
          const fullId = hits[0].id;
          for (let k = 0; k < 5; k++) {
            const row = await db.read(fullId); if (!row) throw fail('没有这个玩家', 404);
            const st = row.data.state;
            st.realm = realm; st.layer = layer; st.failures = 0; st.xp = layerThreshold(realm, layer - 1);
            if (pets) { ensurePet(st); for (const p of PET_IDS) if (!st.pet.owned.includes(p)) st.pet.owned.push(p); }
            if (await db.swap(fullId, row.revision, row.data)) return response({ok: true, realmName: realmNames[realm], layer, pets: st.pet?.owned?.length ?? 0});
          }
          throw fail('玩家正在操作，稍后再试', 409);
        }
        if (path === 'admin-notices' && method === 'GET') return response({list: await noticeList(chat)});
        if (path === 'admin-notice' && method === 'POST') {
          const {title, body, del} = await readJson(request, ['title', 'body', 'del']);
          let list = []; try { list = JSON.parse(await chat.kv.get('notices')) ?? []; } catch {}
          if (typeof del === 'string') {
            list = list.filter(n => n.id !== del);
            if (DEFAULT_NOTICES.some(n => n.id === del)) { let d = []; try { d = JSON.parse(await chat.kv.get('notices-del')) ?? []; } catch {} if (!d.includes(del)) d.push(del); await chat.kv.set('notices-del', JSON.stringify(d)); }
          }
          else {
            const t = String(title ?? '').trim().slice(0, 40), b = String(body ?? '').trim().slice(0, 3000);
            if (!t || !b) throw fail('标题和内容都要填');
            list.unshift({id: 'n-' + now.toString(36), at: now, title: t, body: b});
          }
          await chat.kv.set('notices', JSON.stringify(list.slice(0, 30)));
          return response({list: await noticeList(chat)});
        }
        if (path === 'admin-crash' && method === 'GET') {
          let list = []; try { list = JSON.parse(await chat.kv.get('crash-log')) ?? []; } catch {}
          return response({list: list.slice().reverse()});
        }
        if (path === 'admin-crash-clear' && method === 'POST') { await chat.kv.set('crash-log', '[]'); return response({ok:true}); }
        if (path === 'admin-chat' && method === 'GET') {
          const set = await chat.settings(), names = new Map((await db.list()).map(r => [r.id, r.data.state?.name ?? r.data.profile?.name ?? '']));
          const msgs = (await chat.list(0, now, {all:true, limit:300})).map(m => ({...chatView(m, ''), pid:m.pid, deleted:!!m.deleted}));
          const mutes = Object.entries(set.mutes).filter(([, v]) => v.until > now).map(([pid, v]) => ({pid, name:names.get(pid) || v.name || pid.slice(0, 8), until:v.until}));
          return response({on:set.on, words:set.words, mutes, msgs});
        }
        if (path === 'admin-chat-del' && method === 'POST') {
          const {id} = await readJson(request,['id']);
          if (!Number.isInteger(id)) throw fail('消息编号不对');
          await chat.remove(id); return response({ok:true});
        }
        if (path === 'admin-chat-mute' && method === 'POST') {
          const {pid, minutes, name = ''} = await readJson(request,['pid','minutes','name']);
          if (typeof pid !== 'string' || !/^[a-f0-9]{64}$/.test(pid)) throw fail('玩家不对');
          if (!Number.isInteger(minutes) || minutes < -1) throw fail('禁言时长不对');
          await chat.mute(pid, minutes === 0 ? 0 : minutes === -1 ? 8.64e15 : now + minutes * 60000, String(name).slice(0, 20));
          return response({ok:true});
        }
        if (path === 'admin-chat-on' && method === 'POST') {
          const {on} = await readJson(request,['on']);
          if (typeof on !== 'boolean') throw fail('开关不对');
          await chat.setOn(on); return response({ok:true});
        }
        if (path === 'admin-chat-words' && method === 'POST') {
          const {words} = await readJson(request,['words']);
          if (!Array.isArray(words) || words.length > 500 || !words.every(w => typeof w === 'string' && w.trim() && w.length <= 20)) throw fail('屏蔽词每个最多 20 字，最多 500 个');
          await chat.setWords([...new Set(words.map(w => w.trim()))]); return response({ok:true});
        }
        // 搬家用：导出全部存档（玩家、账号、邀请码、聊天、传闻、设置），在新服务器上用 `node server.mjs --import 文件` 导入
        if (path === 'admin-export' && method === 'GET') {
          const dump = {format: 'yimai-backup-1', at: now, tables: {}};
          for (const t of ['core_lab_accounts', 'core_lab_logins', 'core_lab_invites', 'core_lab_admin', 'core_lab_news', 'core_lab_chat', 'core_lab_kv'])
            dump.tables[t] = await sql().prepare(`SELECT * FROM ${t}`).bind().all();
          return new Response(JSON.stringify(dump), {headers: {'Content-Type': 'application/json; charset=utf-8', 'Content-Disposition': `attachment; filename="yimai-backup-${now}.json"`, 'Cache-Control': 'no-store'}});
        }
        if (path === 'admin-logout' && method === 'POST') {
          const m = /^Bearer adm\.([a-f0-9]{48})$/.exec(request.headers.get('Authorization'));
          await sql().prepare('DELETE FROM core_lab_admin_sessions WHERE hash = ?').bind(await digest(m[1])).run();
          return response({ok:true});
        }
        throw fail('未知接口', 404);
      }
      if (path === 'config' && method === 'GET') return response({version:'3.6.2',tables});
      if (path === 'register' && method === 'POST') {
        if (options.openRegister === false) throw fail('请用邀请码注册', 403);
        const key = token();
        const now = clock();
        const state = initial(now);
        state.unlockedRecipes = starterRecipes(catalog);   // W-03：开局预置丹方 001/002/003
        if ((await readJson(request,['fixture'])).fixture === true) {
          state.xp = goal(state);
          if (options.previewEquipment && catalog.equipment.has('fixture_sword')) {
            ring(state).gear['fixture-sword-instance'] = {definitionId:'fixture_sword',grade:0};
            addStack(state,catalog,'fixture_token',1);
          }
          plant(state, 1, 1, now - fieldBaseHours(1) * HOUR, 0);
        }
        await db.insert(await digest(key), {state, receipts:[], sessions:[]});
        return response({key}, 201);
      }
      if (path === 'login' && method === 'POST') {
        const {key} = await readJson(request,['key']);
        if (typeof key !== 'string' || !/^[a-f0-9]{48}$/.test(key)) throw fail('测试登录码无效', 401);
        const id = await digest(key);
        const row = await db.read(id);
        if (!row) throw fail('测试登录码无效', 401);
        const secret = token();
        const hash = await digest(secret);
        advance(row.data,Math.max(clock(),row.data.state.since));
        row.data.sessions = [...row.data.sessions.slice(-7), hash];
        { const p = row.data.profile ??= {}; p.lastLogin = clock(); p.loginCount = (p.loginCount ?? 0) + 1; }
        if (!await db.swap(id, row.revision, row.data)) throw fail('请重新登录', 409);
        return response({session:id + '.' + secret});
      }
      const match = /^Bearer ([a-f0-9]{64})\.([a-f0-9]{48})$/.exec(request.headers.get('Authorization') || '');
      if (!match) throw fail('请先登录测试账号', 401);
      const [, id, secret] = match;
      const row = await db.read(id);
      const hash = await digest(secret);
      if (!row?.data.sessions.includes(hash)) throw fail('测试会话已退出或失效', 401);
      pings.set(id, clock());
      const {state, receipts} = row.data;
      const now = Math.max(clock(), state.since);
      if (method === 'GET' && path === 'alchemy-preview') {
        const query = new URL(request.url).searchParams;
        let years;
        try { years = query.has('years') ? JSON.parse(query.get('years')) : undefined; }
        catch { throw fail('材料年份格式无效'); }
        return response(alchemyPreview(structuredClone(state), catalog, query.get('recipeId'), years));
      }
      if (method === 'GET' && ['recipes','manuals','pills','herbs'].includes(path)) {
        return response({version:'3.6.2',entries:[...catalog[path].values()]});
      }
      if (path === 'facilities' && method === 'GET') {
        return response({seedOffers:[...seedOffers.values()],maps:[...adventure.maps].map(([id,map])=>({id,zoneId:map.zoneId,zoneName:map.zoneName,tier:map.tier,layer:map.layer,
          minRealm:map.minRealm,name:map.name,fee:runFee(map.tier,map.zoneId),stonesPerKill:adventureTerms(map.tier,map.layer).stonesPerKill,
          junkPerKill:adventureTerms(map.tier,map.layer).junkPerKill,cap:adventureTerms(map.tier,map.layer).cap})),freeRuns:adventureConfig.freeRuns,herbPrices,herbSellDaily:30,zones:adventure.zones,manualPageId:manualRules?.pageId??null,seedChoice,epicPityKills:adventureConfig.epicPity?.kills ?? null,furnaceBonusPerLevel:alchemyConfig.furnaceBonusPerLevelPercent,decomposeHours:DECOMPOSE_HOURS});
      }
      if (path==='reminders' && method==='GET') return response(reminderView(state,now));
      if (path === 'adventure-script' && method === 'GET') return response(adventureScript(state, catalog, now, Number(new URL(request.url).searchParams.get('from'))));
      if (path === 'leaderboard' && method === 'GET') return response(await boards(new URL(request.url).searchParams.get('board') ?? 'realm', id, now));
      if (path === 'notices' && method === 'GET') return response({list: await noticeList(chat)});
      if (path === 'chat' && method === 'GET') {
        const set = await chat.settings(), mute = set.mutes[id]?.until > now ? set.mutes[id].until : 0;
        if (!set.on) return response({on:false, msgs:[], removed:[], muteUntil:mute});
        const after = Math.max(0, Number(new URL(request.url).searchParams.get('after')) || 0);
        return response({on:true, msgs:(await chat.list(after, now)).map(m => chatView(m, id)), removed:await chat.deletedSince(now), muteUntil:mute});
      }
      if (path === 'chat-send' && method === 'POST') {
        const body = await readJson(request,['text','share','emoji']), set = await chat.settings();
        if (!set.on) throw fail('世界频道已关闭');
        if (!canSpeak(state)) throw fail('练气二层以上才能在世界频道发言', 403);
        if (set.mutes[id]?.until > now) throw fail('你被禁言了，' + (set.mutes[id].until > now + 365 * 24 * HOUR ? '永久' : '到 ' + new Date(set.mutes[id].until + 8 * HOUR).toISOString().slice(5, 16).replace('T', ' ')), 403);
        const text = cleanText(body.text, set.words), share = shareOf(state, body.share);
        if (body.emoji != null && !(Number.isInteger(body.emoji) && body.emoji >= 1 && body.emoji <= 16)) throw fail('没有这个表情');
        const emoji = body.emoji ?? null;   // 修仙表情包 1–16（assets/web/emoji_NN）
        if (!text && !share && !emoji) throw fail('说点什么吧');
        const title = (await boards.titlesOf(id, now))[0] ?? null;
        const msg = {name:state.name ?? row.data.profile?.name ?? '无名道友', ...(title ? {title} : {}), realm:state.realm ?? 0, realmName:realmNames[state.realm ?? 0] ?? '', text, ...(share ? {share} : {}), ...(emoji ? {emoji} : {})};
        const newId = await chat.post(id, msg, now);
        return response({ok:true, id:newId}, 201);
      }
      // 传音：好友 / 私聊 / 拜访 / 偷菜 / 浇灌（social.mjs）
      const myName = state.name ?? row.data.profile?.name ?? '无名道友';
      if (path === 'social' && method === 'GET') return response(await social.view(id, now));
      if (path === 'social-add' && method === 'POST') { const {pub} = await readJson(request,['pub']); return response({message:await social.add(id, pub, myName), ...(await social.view(id, now))}); }
      if (path === 'social-del' && method === 'POST') { const {pub} = await readJson(request,['pub']); return response({message:await social.remove(id, pub), ...(await social.view(id, now))}); }
      if (path === 'dm' && method === 'GET') { const u = new URL(request.url).searchParams; return response(await social.dmList(id, u.get('pub'), Number(u.get('after')) || 0)); }
      if (path === 'dm-send' && method === 'POST') {
        const {pub, text} = await readJson(request,['pub','text']); const set = await chat.settings();
        if (set.mutes[id]?.until > now) throw fail('你被禁言了', 403);
        const t = cleanText(text, set.words); if (!t) throw fail('说点什么吧');
        return response(await social.dmSend(id, pub, t, now), 201);
      }
      if (path === 'visit' && method === 'GET') return response(await social.visit(id, new URL(request.url).searchParams.get('pub'), now));
      if (path === 'visit-act' && method === 'POST') {
        const {pub, index, kind} = await readJson(request,['pub','index','kind']);
        const out = await social.act(id, myName, pub, index, kind, now, random);
        if (kind === 'steal') {   // 偷到的灵草记进自己的存档（品质按凡品），今日次数 +1
          for (let i = 0; i < 3; i++) {
            const r = await db.read(id), st = r.data.state, day = socialDayOf(now);
            const sd = st.socialDay?.day === day ? st.socialDay : {day, steals:0}; sd.steals++; st.socialDay = sd;
            const key = JSON.stringify([out.herbName, out.year, '凡']); st.herbs ??= {}; st.herbs[key] = (st.herbs[key] ?? 0) + out.n;
            if (await db.swap(id, r.revision, r.data)) return response({message:`顺手摘走${out.year >= 1000 ? '千年' : '百年'}${out.herbName} ×${out.n}`, ...(await social.visit(id, pub, now))});
          }
          throw fail('状态已更新，请重试', 409);
        }
        return response({message:out.message, ...(await social.visit(id, pub, now))});
      }
      if (method === 'GET' && ['state','offline'].includes(path)) {
        const before=snapshot(state);
        const resumed=advance(row.data,now,false);
        if (resumed) { nameSeeds(state); trackRank(before, state, now); }
        const comp = ensureCompMail(state, catalog, now, row.data.profile?.createdAt, manualRules?.pageId);   // 网页版更新补偿：上线就投递
        if ((resumed || comp) && !await db.swap(id,row.revision,row.data)) throw fail('状态已更新，请重试',409);
        if (resumed) await announce(state, trophies(before, state, catalog), now);
        if (path==='offline') return response({summary:state.offlineSummary??null});
        return response({...present(state, row.revision+Number(resumed || comp), now),adventureMaps:mapForecast(state,catalog),travelCards:travelCardView(state,now),talismans:talismanView(state,now),questView:questView(state,catalog,now),storage:ringView(state,catalog),checkinView:checkinView(state,catalog,now,manualRules?.pageId),codex6:codexView(state,catalog),news:await recentNews(now)});
      }
      if (path === 'logout' && method === 'POST') {
        await readJson(request,[]);
        advance(row.data,now);
        row.data.sessions = row.data.sessions.filter(value => value !== hash);
        if (!row.data.sessions.length) disconnect(row.data,now);
        if (!await db.swap(id, row.revision, row.data)) throw fail('请重试退出', 409);
        return response({ok:true});
      }
      if (path !== 'action' || method !== 'POST') throw fail('未知接口', 404);
      const {id: requestId, revision, action, index, kind, tier, equipmentId, slot, recipeId, year, years, pillId, pillCount, herb, quality, quantity, offerId, mapId, zoneId, discipleId, enabled, reminderId, herbId, trips, mailId, realmPillId, questId, petId, title, guards, talKind, epic} =
        await readJson(request,['id','revision','action','index','kind','tier','equipmentId','slot','recipeId','year','years','pillId','pillCount','herb','quality','quantity','offerId','mapId','zoneId','discipleId','enabled','reminderId','herbId','trips','mailId','realmPillId','questId','petId','title','guards','talKind','epic']);
      if (typeof requestId !== 'string' || !/^[\w-]{1,64}$/.test(requestId) || (!Number.isSafeInteger(revision) || revision < 0)) throw fail('无效请求');
      const signature = JSON.stringify([revision, action, index, kind, tier, equipmentId, slot, recipeId, year, pillId, pillCount, herb, quality, quantity, offerId, mapId, discipleId,
        ...(talKind === undefined && epic === undefined ? [] : ['tal', talKind, epic]), ...(guards === undefined ? [] : ['guard', guards]), ...(title === undefined ? [] : ['title', title]), ...(action === 'useTalisman' ? [enabled] : []),
        ...(years === undefined ? [] : [years]), ...(zoneId === undefined ? [] : ['zone', zoneId]), ...(herbId === undefined ? [] : ['herb', herbId]),
        ...(action==='setReminders' || action==='setSkillQi' ? [enabled] : []), ...(action==='ackReminder' ? [reminderId] : []), ...(trips === undefined ? [] : ['trips', trips]), ...(mailId === undefined ? [] : ['mail', mailId]), ...(realmPillId === undefined ? [] : ['rp', realmPillId]), ...(questId === undefined ? [] : ['q', questId]), ...(petId === undefined ? [] : ['pet', petId])]);
      const previous = receipts.find(entry => entry.id === requestId);
      if (previous) {
        if (previous.signature !== signature) throw fail('请求编号冲突', 409);
        return response(previous.result);
      }
      // Older saves record breakthrough IDs only in the rolling response cache.
      const breakthroughRequestIds = row.data.breakthroughRequestIds ?? receipts
        .filter(entry => JSON.parse(entry.signature)[1] === 'breakthrough')
        .map(entry => entry.id);
      if (breakthroughRequestIds.includes(requestId)) throw fail('此突破请求已结算，请刷新状态', 409);
      if (revision !== row.revision) throw fail('状态已更新，请重试', 409);
      const before = snapshot(state);
      advance(row.data,now);
      giveStarterKit(state);
      ensureNewbieMail(state, catalog, now);
      ensureCompMail(state, catalog, now, row.data.profile?.createdAt, manualRules?.pageId);
      ensureQuests(state, catalog, now);
      ensurePet(state);
      let message = '', questNews = null;
      switch (action) {
        case 'tick':
          break;
        case 'breathing':
          state.active = !state.active;
          break;
        case 'setReminders':
          message=setReminders(state,enabled,now);
          break;
        case 'ackReminder':
          message=acknowledgeReminder(state,reminderId,now);
          break;
        case 'claimQuest': { if (typeof questId !== 'string') throw fail('没有这张悬赏');
          const out = shown(() => claimQuest(state, catalog, questId, now, manualRules?.pageId)); message = out.message;
          if (out.urgent) questNews = {verb:'完成急报', what:out.urgent.title, kind:'悬赏', q:4};
          break; }
        case 'codexReg': message = shown(() => kind === 'herb' ? registerHerb(state, catalog, catalog.herbs.get(herbId)?.name ?? herbId) :
          kind === 'pill' ? registerPill(state, catalog, pillId) : kind === 'gear' ? registerGear(state, catalog, equipmentId) :
          kind === 'mon' ? registerMonster(state, tier) : kind === 'all' ? registerAll(state, catalog) : (() => { throw fail('登记类型无效'); })()); break;
        case 'accelFurnace': message = shown(() => accelFurnace(state, now, Number.isInteger(quantity) && quantity > 0 ? quantity * 60000 : Infinity)); break;
        case 'accelField': if (!Number.isInteger(index)) throw fail('地块无效'); message = shown(() => accelField(state, now, index, Number.isInteger(quantity) && quantity > 0 ? quantity * 60000 : Infinity)); break;
        case 'setSkillQi': message = shown(() => setSkillQi(state, kind, enabled)); break;
        case 'setPet': if (petId !== null && typeof petId !== 'string') throw fail('没有这只神宠'); message = shown(() => setPet(state, petId)); break;
        case 'refreshQuest': if (typeof questId !== 'string') throw fail('没有这张悬赏'); message = shown(() => refreshQuest(state, catalog, questId, now)); break;
        case 'questShop': if (typeof offerId !== 'string') throw fail('没有这件货'); message = shown(() => buyQuestShop(state, catalog, offerId, manualRules?.pageId, now)); break;
        case 'drawTalisman': message = shown(() => drawTalisman(state, talKind, quantity, now, random)); break;
        case 'useTalisman': message = shown(() => setTalismanUse(state, talKind ?? null, epic, enabled)); break;
        case 'useCard': message = shown(() => useTravelCard(state, quantity, mapId, now)); break;
        case 'questTitle': message = shown(() => setQuestTitle(state, typeof title === 'string' ? title : null)); break;
        case 'claimMail':
          if (typeof mailId !== 'string') throw fail('没有这封邮件');
          message = shown(() => claimMail(state, catalog, mailId));
          break;
        case 'breakthrough':
          let rg;   // 大境专属丹：只能在对应大境的突破时用，每次 1 颗，成败都消耗
          if (realmPillId !== undefined) {
            const rp = parseRealmPill(realmPillId);
            if (!rp) throw fail('专属丹无效');
            if (state.layer !== layersPerRealm || rp.target !== state.realm + 1) throw fail(realmPillName(rp.target) + '只能在突破进入' + realmNames[rp.target] + '时服用');
            if (!((state.pills ?? {})[realmPillId] > 0)) throw fail('没有这颗丹');
            rg = rp.grade;
          }
          if (pillId === realmPillId && pillId !== undefined) throw fail('辅助丹请另选');
          if (pillId !== undefined && (!Number.isInteger(pillCount) || pillCount < 1 || pillCount > breakthroughPillMax)) {
            throw fail('突破丹用量必须是 1 至 ' + breakthroughPillMax + ' 枚');
          }
          if (pillId === undefined && pillCount !== undefined) throw fail('请选择突破丹');
          const guardUse = Array.isArray(guards) && (guards[0] || guards[1]) ? shown(() => guardBonus(state, guards[0] ?? 0, guards[1] ?? 0)) : null;
          message = attempt(state, random, pillCount ?? 0, () => {
            if (pillId !== undefined) debitPill(state,catalog,pillId,'breakthrough',pillCount);
            if (realmPillId !== undefined) { state.pills[realmPillId] -= 1; if (!state.pills[realmPillId]) delete state.pills[realmPillId]; }
            guardUse?.take();
          }, rg, guardUse);
          break;
        case 'synthesizeManual':
          message = '合成功法：' + shown(() => synthesizeManual(state,manualRules,random));
          break;
        case 'openFurnace':
          if (years !== undefined && (!years || typeof years !== 'object' || Array.isArray(years))) throw fail('材料年份格式无效');
          openFurnace(state,catalog,recipeId,years ?? year,now,random);
          trackFurnaceQueue(state);
          message = state.furnaceQueue.length > 1 ? '已排队，前一炉完成后开始' : '已开炉';
          break;
        case 'claimFurnace':
          message = claimFurnace(state,now);
          trackFurnaceQueue(state);
          break;
        case 'learnRecipe':
          message = shown(() => learnRecipe(state,catalog,recipeId));
          break;
        case 'decomposeRecipe':
          message = shown(() => decomposeRecipe(state,catalog,recipeId,quantity ?? 1));
          break;
        case 'usePill':
          message = usePill(state,catalog,pillId,now);
          break;
        case 'upgradeVein':
          upgradeVein(state);
          message = '灵脉已升级';
          break;
        case 'upgradeEstate':
          upgradeEstate(state);
          message = '洞府已升级';
          break;
        case 'checkin':
          message = shown(() => claimCheckin(state, catalog, now, random, {pageId:manualRules?.pageId, herbsByTier}));
          break;
        case 'recruit':
          message = '招募弟子，资质：' + recruit(state,now,random);
          break;
        case 'dispatch':
          dispatch(state,discipleId,now,trips ?? 1);
          message = `弟子已派遣 ${trips ?? 1} 趟，${(trips ?? 1) * 4} 小时后回来`;
          break;
        case 'claimDispatch':
          claimDispatch(state,discipleId,now);
          message = '已领取派遣收益';
          break;
        case 'startAdventure':
          message = startAdventure(state,catalog,{mapId,zoneId,tier},now,random);
          break;
        case 'queueAdventure':
          message = queueAdventure(state,catalog,{mapId,zoneId,tier},now,random);
          trackAdventureQueue(state);
          break;
        case 'claimAdventure':
        case 'exitAdventure':
          message = finishAdventure(state,now,action === 'exitAdventure',catalog,manualRules?.pageId);
          trackAdventureQueue(state);
          break;
        case 'buyRealmPill':
          if (typeof pillId !== 'string') throw fail('没有这种丹');
          message = shown(() => buyRealmPill(state, pillId));
          break;
        case 'buySeeds':
          message = buySeeds(state,seedOffers,offerId,quantity,now);
          break;
        case 'sellHerbs':
          message = sellHerbs(state,{herb,year,quality,quantity},now);
          break;
        case 'enhance':
          message = shown(() => enhance(state,catalog,equipmentId,random,now));
          break;
        case 'refine':
          message = shown(() => refine(state,catalog,equipmentId,now,random));
          break;
        case 'recycle':
          message = shown(() => recycle(state,catalog,equipmentId));
          break;
        case 'equip':
          shown(() => wear(state,catalog,equipmentId));
          message = '已穿戴';
          break;
        case 'unequip':
          shown(() => remove(state,slot));
          message = '已卸下';
          break;
        case 'plant':
        case 'tend':
        case 'collect': {
          if (!Number.isInteger(index) || index < 0 || index >= unlockedPlots(state.realm)) throw fail('田块未解锁');
          if (action === 'plant') {
            const pool=herbsByTier.get(tier);
            nameSeeds(state);
            const bag = state.seedNames?.[tier] ?? {};
            // 挑哪粒：指定了就必须袋里有；没指定就按袋里各品种粒数随机抽一粒
            let pick = herbId;
            if (pick !== undefined && !(bag[pick] > 0)) throw fail('没有这种种子');
            if (pick === undefined) { const keys = Object.keys(bag).filter(k => bag[k] > 0), total = keys.reduce((a, k) => a + bag[k], 0);
              let r = random() * total; pick = keys.find(k => (r -= bag[k]) < 0) ?? keys.at(-1); }
            const chosen = pick === undefined ? undefined : pool?.length ? pool.find(h => h.id === pick) : {name:pick};
            plant(state,index,tier,now,random());
            if (pick !== undefined && bag[pick] > 0 && --bag[pick] <= 0) delete bag[pick];
            if (chosen) Object.assign(state.plots[index], chosen.id ? {herbId:chosen.id,element:chosen.element,herbName:chosen.name} : {herbName:chosen.name});
            else if (pool?.length) {
              const herb=pool[Math.floor(random()*pool.length)];
              Object.assign(state.plots[index],{herbId:herb.id,element:herb.element,herbName:herb.name});
            } else {
              const fallbackPool = species[tier - 1];
              state.plots[index].herbName = fallbackPool[Math.floor(random() * fallbackPool.length)];
            }
            const plot = state.plots[index], span = plot.readyAt - plot.plantedAt;
            if (careEvents) plot.events = Object.entries(careEvents).filter(([k]) => !k.startsWith('_'))
              .map(([kind,[a,b]]) => ({kind, at:plot.plantedAt + Math.round(span * (a + (b - a) * random()))}));
          }
          else if (action === 'tend') {
            // 照料事件随机出现（w02 careEvents）：还没出现的不能提前做
            const ev = state.plots[index]?.events?.find(e => e.kind === kind);
            if (ev && ev.at > now) throw fail({water:'这块灵田还不缺水',weed:'这块灵田还没起虫',fertilize:'这块灵田还不缺肥'}[kind] ?? '还不需要照料');
            tend(state, index, kind);
          }
          else {
            const pool = species[state.plots[index]?.tier - 1];
            if (!pool) throw fail('尚未播种或已经收获');
            const crop = collect(state, index, now, state.plots[index].herbName ?? pool[Math.floor(random() * pool.length)], random);
            message = '收获 ' + crop.year + '年' + crop.quality + '品' + crop.species + ' ×' + crop.quantity;
            if (crop.fateMutation) message += crop.fateMutation === 'yield' ? '（机缘变异：产量翻倍）' : '（机缘变异：品质提升）';
          }
          break;
        }
        default: throw fail('未知操作');
      }
      // 悬赏阁计数（历练斩妖在 adventure-service 里计）
      { const hb = Object.values(before.herbs).reduce((a, n) => a + n, 0), ha = Object.values(state.herbs ?? {}).reduce((a, n) => a + n, 0);
        const pb = Object.values(before.pills).reduce((a, n) => a + n, 0), pa = Object.values(state.pills ?? {}).reduce((a, n) => a + n, 0);
        if (action === 'tend') qbump(state, 'care');
        if (action === 'collect' && ha > hb) qbump(state, 'harvest');
        if (action === 'openFurnace') qbump(state, 'furnace');
        if (action === 'claimFurnace' && pa > pb) qbump(state, 'craft', pa - pb);
        if (action === 'breakthrough' && (state.realm !== before.realm || state.layer !== before.layer)) qbump(state, 'bt');
        if (action === 'enhance') qbump(state, 'enhance');
        if (action === 'dispatch') qbump(state, 'dispatch', trips ?? 1);
        if (action === 'sellHerbs' && hb > ha) qbump(state, 'sell', hb - ha); }
      trackRank(before, state, now);
      codexSync(state);
      const result = {state:{...present(structuredClone(state), row.revision + 1, now),adventureMaps:mapForecast(state,catalog),travelCards:travelCardView(state,now),talismans:talismanView(state,now),questView:questView(state,catalog,now),storage:ringView(state,catalog),checkinView:checkinView(state,catalog,now,manualRules?.pageId),codex6:codexView(state,catalog)}, message};
      if (action === 'breakthrough') breakthroughRequestIds.push(requestId);
      if (breakthroughRequestIds.length) row.data.breakthroughRequestIds = breakthroughRequestIds;
      row.data.receipts = [...receipts.slice(-15), {id:requestId, signature, result}];
      nameSeeds(state);
      if (!await db.swap(id, row.revision, row.data)) throw fail('状态已更新，请重试', 409);
      await announce(state, [...trophies(before, state, catalog), ...(questNews ? [questNews] : [])], now);
      // 传闻放在响应头里（不进入回执，断线重放时响应体保持一致）
      const out = response(result); out.headers.set('X-News', encodeURIComponent(JSON.stringify(await recentNews(now)))); return out;
    } catch (error) {
      return response({error:error.status ? error.message : error instanceof SyntaxError ? '请求格式无效' : '操作无法完成'}, error.status || 400);
    }
  };
}
