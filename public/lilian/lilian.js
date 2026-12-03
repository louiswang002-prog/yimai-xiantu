/*!
 * 一脉仙途 · 历练 2.5D 战斗画面  lilian.js
 * 纯 Canvas 2D，无依赖。用法见 README.md。
 *   const L = Lilian.create(canvas, { base:'lilian/img/', auto:false, ... });
 *   await L.ready;  await L.encounter({...});  await L.attack('御剑术',[{dmg:120,crit:false}]);  ...
 */
(function(){
'use strict';
const W=1560,H=880,LW=1695,LH=928,X0=-(LW-W)/2,Y0=-24,FOOT=790,PX=470,MX=1100;
const D=4*LW;                 // 每段赶路的距离：正好是背景循环的整数倍，停下时背景回到原位
const rnd=(a,b)=>a+Math.random()*(b-a);
const ease=k=>1-(1-k)**3;
const mk=(w,h)=>{const c=document.createElement('canvas');c.width=w;c.height=h;return [c,c.getContext('2d')]};
function rg(g,x,y,r,c0,c1){const q=g.createRadialGradient(x,y,0,x,y,r);q.addColorStop(0,c0);q.addColorStop(1,c1);return q}
function fadeEdges(img){const [c,g]=mk(img.width,img.height);g.drawImage(img,0,0);g.globalCompositeOperation='destination-in';const e=.09,q=g.createLinearGradient(0,0,c.width,0);
  q.addColorStop(0,'#0000');q.addColorStop(e,'#000f');q.addColorStop(1-e,'#000f');q.addColorStop(1,'#0000');g.fillStyle=q;g.fillRect(0,0,c.width,c.height);return c}
// 缩小再放大 = 便宜的模糊（苹果手机也支持，不依赖 ctx.filter）
function soft(img,f){const [s,x]=mk(Math.ceil(img.width/f),Math.ceil(img.height/f));x.imageSmoothingQuality='high';x.drawImage(img,0,0,s.width,s.height);return s}

// ===== 人物/怪物姿势：每个角色三张图 xxx_idle / xxx_atk / xxx_hurt。dx=图片左边相对立足点，lift=离地高度 =====
const POSE={hero_idle:{dx:-196,lift:0},hero_atk:{dx:-226,lift:0},hero_hurt:{dx:-225,lift:40},
  wolf_idle:{dx:-243,lift:0},wolf_atk:{dx:-240,lift:60},wolf_hurt:{dx:-235,lift:0}};
// ===== 特效图：a0=图里飞行方向的角度（弧度），ay=锚点（.5 居中，1 底部）=====
const FXI={arc:{a0:0,ay:.5},beam:{a0:-.75,ay:.5},beam2:{a0:0,ay:.5},sword:{a0:0,ay:.5},fire:{a0:.69,ay:.5},ice:{a0:2.44,ay:.5},bolt:{a0:0,ay:1},boom:{a0:0,ay:.92},boomF:{a0:0,ay:.9},
  tornado:{a0:0,ay:.97},shock:{a0:0,ay:.5},circle:{a0:0,ay:.5},mote:{a0:0,ay:.5}};
// ===== 赶路方式 =====
const VEH={cloud:{n:'祥云',img:'v_cloud',fly:190,dy:-8},sword:{n:'飞剑',img:'v_sword',fly:210,dy:-34,sc:1.35,glow:.45},qilin:{n:'麒麟',img:'v_qilin',fly:0,ride:1},mount:{n:'神宠',img:'mount',fly:0,ride:1,sky:0}};

// ===== 技能表：加技能只改这里，不用新画图 =====
// shots 每一发：kind = arc 贴脸斩 / proj 直线飞 / lob 抛物线 / rain 天降 / strike 落雷 / wind 地面旋风 / ground 目标脚下 / boom 目标处爆炸 / self 自己脚下(回血)
//   img=特效图名  col=染色(白图才能染)  raw=1 用原色不染  n=发数  gap=每发间隔秒  delay=延迟  sz=大小
//   boom=1 命中时白色爆炸(染色)  boomF=1 命中时橙色爆炸  fan=1 扇形散开  hits=旋风打几下  nohit=1 只是特效不算伤害  heal=回血量
// mult 只在演示自动模式下算随机伤害用；正式接入时伤害由服务器给。
const SKILLS=[
 {n:'基础剑诀',col:'#d8ecff',mult:1,  shots:[{kind:'arc',img:'arc',sz:1}]},
 {n:'青莲剑气',col:'#6ff0c0',mult:1.4,shots:[{kind:'proj',img:'beam2',sz:.9,n:2,gap:.12}]},
 {n:'烈焰剑诀',col:'#ff8a3a',mult:1.8,shots:[{kind:'arc',img:'arc',sz:1.1},{kind:'boom',img:'boomF',raw:1,sz:.9,delay:.12}]},
 {n:'离火术',  col:'#ff9a3a',mult:1.9,shots:[{kind:'lob',img:'fire',raw:1,sz:.55,boomF:1}]},
 {n:'寒冰锥',  col:'#a8e4ff',mult:1.6,shots:[{kind:'proj',img:'ice',sz:.42,n:3,gap:.1,fan:1}]},
 {n:'御剑术',  col:'#e8f6ff',mult:2,  shots:[{kind:'proj',img:'sword',sz:1,n:2,gap:.25}]},
 {n:'青冥旋风',col:'#9fe8d8',mult:2.2,shots:[{kind:'wind',img:'tornado',sz:.75,hits:4}]},
 {n:'震天波',  col:'#bfd6ff',mult:2,  shots:[{kind:'ground',img:'circle',sz:.8,nohit:1},{kind:'ground',img:'shock',sz:1.1,delay:.25}]},
 {n:'九天雷引',col:'#b98cff',mult:2.2,shots:[{kind:'strike',img:'bolt',sz:1.1,boom:1}]},
 {n:'紫霄神雷',col:'#ffd36a',mult:2.6,shots:[{kind:'strike',img:'bolt',sz:.95,n:3,gap:.2}]},
 {n:'莲华护体',col:'#8affc8',mult:0,  shots:[{kind:'self',img:'circle',sz:.85,heal:300}]},
 {n:'万剑归宗',col:'#fff0b0',mult:3,  shots:[{kind:'rain',img:'beam',sz:.55,n:8,gap:.07},{kind:'strike',img:'bolt',sz:.9,boom:1,delay:.7}]}];
// 一个技能总共打几下（服务器给的 hits 数组长度最好等于它）
const hitCount=sk=>sk.shots.reduce((t,o)=>t+(o.nohit||o.kind=='self'?0:(o.hits||o.n||1)),0);
const skillLen=sk=>Math.max(...sk.shots.map(o=>(o.delay||0)+((o.n||1)-1)*(o.gap||0)+(o.kind=='wind'?1.2:o.kind=='self'?.6:o.kind=='lob'?.55:.3)))+.35;

// ===== 品质：0 凡品 1 灵品 2 宝品 3 仙品 =====
const QUALITY=[{n:'凡品',c:'#e9eef2'},{n:'灵品',c:'#4aa8ff'},{n:'宝品',c:'#b36bff'},{n:'仙品',c:'#ffc23d'}];
// 演示模式随机掉落用
const DEMO_DROPS=[[['寒铁剑','isword']],[['碧波玉佩','pendant'],['云纹道袍','robe']],[['青霜剑','jsword'],['流云法衣','robe']],[['莲台灵珠','orb']]];
const ICONS=['robe','jsword','orb','pendant','isword','stone'];

function create(canvas,opts){
opts=Object.assign({base:'lilian/img/',auto:false,hero:{name:'凌云子',title:'炼气五层',hp:1000,maxHp:1000},stage:'妖兽山脉 · 1段',vehicle:'cloud',
  onLoot:null,onProgress:null,fx:true},opts||{});
const cv=canvas,ctx=cv.getContext('2d');cv.width=W;cv.height=H;
const RM=matchMedia('(prefers-reduced-motion: reduce)').matches;
const IMG={},TC={};let L={},ready=false,alive=true,raf=0;
function tint(n,col){if(!col)return IMG['fx_'+n];const k=n+col;if(TC[k])return TC[k];const im=IMG['fx_'+n],[c,g]=mk(im.width,im.height);g.drawImage(im,0,0);
  g.globalCompositeOperation='multiply';g.fillStyle=col;g.fillRect(0,0,c.width,c.height);g.globalCompositeOperation='destination-in';g.drawImage(im,0,0);return TC[k]=c}

let ringN=0,veh=VEH[opts.vehicle]?opts.vehicle:'cloud',fx=opts.fx,speed=1,paused=false,t=0,shake=0,kills=0,stones=0,ringPulse=0,cam=0,scroll=0,vel=0,flash=0,flashCol='#fff',banner=null;
let HERO=Object.assign({},opts.hero),STAGE=opts.stage;
let P,M=null,phase='hover',timer=0,trav=null,texts=[],parts=[],fxs=[],loot=[],jobs=[],amb=[],landRes=null,turn=0,pick=-1,skI=0;
const vfly=()=>VEH[veh].fly;
P={hp:HERO.hp,max:HERO.maxHp,ghost:HERO.hp,pose:'idle',pt:0,lt:0,kb:0,flash:0,hy:vfly(),cloud:1,ride:VEH[veh].ride?1:0};
amb=Array.from({length:34},(_,i)=>({x:rnd(0,W),y:rnd(0,H),z:rnd(.5,1.7),p:rnd(0,7),petal:i%3==0,r:rnd(0,6)}));
const later=(s,fn)=>jobs.push({s,fn});
const wait=s=>new Promise(r=>later(s,r));
function say(x,y,txt,col,big,tag){texts.push({x,y,txt,col,big,tag,t:0,vx:rnd(-30,30)})}
function burst(x,y,col,n,sp){for(let i=0;i<n;i++){const a=rnd(0,6.28),v=rnd(.3,1)*sp;parts.push({x,y,vx:Math.cos(a)*v,vy:Math.sin(a)*v-180,t:0,life:rnd(.35,.8),col,r:rnd(3,8)})}}
const tgt=()=>({x:M.x-30,y:FOOT-170});
function addFx(o){fxs.push(Object.assign({t:0,rot:0,a0:0},o))}

// ---------- 加载 ----------
const names=['far','mid','ground','near',...Object.keys(POSE),...ICONS.map(i=>'i_'+i),'v_cloud','v_sword','v_qilin',...Object.keys(FXI).map(k=>'fx_'+k)];
let got=0,sceneDir='',cruise=false,MON_LRU=[];const MISS=new Set();
const readyP=Promise.all(names.map(n=>new Promise((ok,no)=>{const i=new Image();i.onload=()=>{IMG[n]=i;got++;opts.onProgress&&opts.onProgress(got,names.length);ok()};i.onerror=()=>no(new Error('素材加载失败：'+n));i.src=opts.base+n+'.webp'})))
 .then(()=>{IMG.nearF=fadeEdges(IMG.near);L={far:soft(IMG.far,2.5),mid:soft(IMG.mid,1.5),near:soft(IMG.nearF,4)};ready=true;if(opts.auto)autoNext()});

// ---------- 战斗动作 ----------
function hitMonster(sk,h,first){if(!M||M.dead)return;const d=Math.max(0,Math.round(h.dmg)),crit=!!h.crit;
  M.hp=Math.max(0,M.hp-d);M.flash=1;M.pose='hurt';M.pt=.28;M.kb=.28;const T=tgt();
  say(M.x+rnd(-110,110),FOOT-450-rnd(0,90),String(d),crit?'#ffd23a':'#ffffff',crit,crit?'暴击':(first?sk.n:''));
  burst(T.x,T.y,crit?'#ffe08a':sk.col,crit?22:10,crit?850:550);shake=Math.max(shake,crit?20:7);
  if(opts.auto&&M.hp<=0)autoKill()}
function cast(sk,hits){const total=hitCount(sk)||1;const per=rnd(90,140)*sk.mult/total;let first=true;
  const next=()=>hits?(hits.length?hits.shift():{dmg:0,crit:false}):(c=>({dmg:per*(c?2.2:1),crit:c}))(Math.random()<.25);
  banner={n:sk.n,col:sk.col,t:0};P.pose='atk';P.pt=.45;
  for(const o of sk.shots){const n=o.n||1,d0=o.delay||0;
    for(let i=0;i<n;i++){const dl=d0+i*(o.gap||0);later(dl,()=>{if(!M||M.dead)return;const T=tgt(),im=tint(o.img,o.raw?null:sk.col),gl=o.raw?.35:.6;
      const done=()=>{if(!M||M.dead)return;const f=first;first=false;hitMonster(sk,next(),f);if(o.boom)addFx({im:tint('boom',sk.col),ay:.92,x:T.x,y:FOOT+10,s0:.4*o.sz+.2,s1:1.05*o.sz,life:.5,glow:.6});
        if(o.boomF)addFx({im:IMG.fx_boomF,ay:.9,x:T.x,y:FOOT+10,s0:.4,s1:.95,life:.55,glow:.35})};
      if(o.kind=='arc'){P.lt=.42;addFx({im,ay:.5,x:T.x-20,y:T.y-10,rot:rnd(-.3,.1),s0:.5*o.sz,s1:1*o.sz,life:.32,glow:gl});later(.06,done)}
      else if(o.kind=='boom'){addFx({im,ay:.9,x:T.x,y:FOOT+10,s0:.4*o.sz,s1:o.sz,life:.55,glow:gl});later(.05,done)}
      else if(o.kind=='proj'||o.kind=='lob'){const sx=PX+150,sy=FOOT-280,ty=T.y+(o.fan?(i-(n-1)/2)*70:rnd(-20,20)),dur=o.kind=='lob'?.55:.26;
        addFx({im,ay:.5,a0:FXI[o.img].a0,x0:sx,y0:sy+(o.fan?(i-(n-1)/2)*40:0),x1:T.x,y1:ty,arc:o.kind=='lob'?260:0,s0:o.sz,s1:o.sz,life:dur,glow:gl,proj:1});later(dur,done)}
      else if(o.kind=='rain'){const sx=T.x-rnd(250,450),sy=-120;addFx({im,ay:.5,a0:FXI[o.img].a0,x0:sx,y0:sy,x1:T.x+rnd(-60,60),y1:T.y+rnd(-40,60),s0:o.sz,s1:o.sz,life:.3,glow:.7,proj:1});later(.3,done)}
      else if(o.kind=='strike'){const x=T.x+rnd(-40,40);addFx({im,ay:1,x,y:FOOT+20,rot:0,s0:o.sz*1.3,s1:o.sz,life:.4,glow:1,flick:1});flash=.55;flashCol=sk.col;later(.05,done)}
      else if(o.kind=='wind'){const dur=1.1;addFx({im,ay:.97,a0:0,x0:PX+120,y0:FOOT+10,x1:T.x,y1:FOOT+10,s0:o.sz,s1:o.sz,life:dur,glow:.5,proj:1,flat:1,spin:1});
        for(let h=0;h<o.hits;h++)later(dur*.55+h*.14,done)}
      else if(o.kind=='ground'){addFx({im,ay:.5,x:T.x,y:FOOT-5,s0:.3*o.sz,s1:o.sz,life:.6,glow:gl});if(!o.nohit){later(.1,done);shake=Math.max(shake,14)}}
      else if(o.kind=='self'){addFx({im,ay:.5,x:PX,y:FOOT,s0:.4*o.sz,s1:o.sz,life:1.1,glow:.8});if(opts.auto)later(.3,()=>healHero(o.heal,sk.n))}})}}}
function healHero(n,label){P.hp=Math.min(P.max,P.hp+n);say(PX,FOOT-500,'+'+Math.round(n),'#5dff8f',false,label||'');burst(PX,FOOT-200,'#8affb4',20,400)}
function monsterHit(h){if(!M||M.dead)return;M.pose='atk';M.pt=.4;M.lt=.4;later(.16,()=>{const d=Math.round(h.dmg),crit=!!h.crit;
  P.hp=h.hp!=null?h.hp:Math.max(0,P.hp-d);P.flash=1;P.pose='hurt';P.pt=.32;P.kb=.32;say(PX,FOOT-500,'-'+d,'#ff5a4a',crit,crit?'暴击':'');burst(PX+40,FOOT-250,'#ff7a6a',12,600);shake=Math.max(shake,crit?16:5)})}
function dropAll(list,g){const x0=M?M.x:MX;
  if(g)later(.4,()=>loot.push({q:1,nm:'灵石 ×'+g,ic:'stone',stone:g,x:x0,y:FOOT-120,gy:FOOT+rnd(0,40),vx:rnd(-200,-60),vy:-1000,b:0,st:'fly',t:0,rot:0}));
  later(.45,()=>{for(const d of list){const q=Math.max(0,Math.min(3,d.quality|0));loot.push({q,nm:String(d.name),ic:ICONS.includes(d.icon)?d.icon:'robe',data:d,x:x0,y:FOOT-120,gy:FOOT+rnd(-20,50),vx:rnd(-560,120),vy:rnd(-1100,-850),b:0,st:'fly',t:0,rot:0})}})}
function collectAll(){for(const it of loot)if(it.st!='collect'){it.st='collect';it.t=0;it.sx=it.x+(fx?cam*.8:0);it.sy=it.y}}

// ---------- 流程：hover(飞着待命) → travel(赶路) → land(落地) → fight → dying → takeoff → hover ----------
function startTravel(mon){const dist=Math.ceil((scroll+D*.75)/D)*D-scroll;trav={s0:scroll,s1:scroll+dist,T:4.2*dist/D};
  M={kind:mon.kind||'wolf',name:mon.name||'青狼',lv:mon.lv??1,hp:mon.hp??mon.maxHp??1000,max:mon.maxHp??mon.hp??1000,a:1,pose:'idle',pt:0,lt:0,kb:0,flash:0,dead:0,x:MX+dist};M.ghost=M.hp;
  phase='travel';timer=0}
// 演示自动模式
function autoNext(){startTravel({name:'青狼',lv:12,hp:1400,maxHp:1400});landRes=()=>{phase='fight';timer=.4}}
function autoAct(){const mine=turn%3!=2;turn++;
  if(mine){const sk=SKILLS[pick>=0?pick:skI++%SKILLS.length];cast(sk,null);timer=.6+skillLen(sk)}
  else{const c=Math.random()<.15;monsterHit({dmg:rnd(55,95)*(c?2:1),crit:c});if(P.hp<P.max*.4)later(.65,()=>healHero(350,'回春丹'));timer=.85}}
function autoKill(){const g=Math.round(rnd(8,20)),n=1+(Math.random()<.6)+(Math.random()<.3),list=[];
  for(let i=0;i<n;i++){let r=rnd(0,100),q=0;const w=[40,30,20,10];while(r>w[q]){r-=w[q];q++}const it=DEMO_DROPS[q][Math.floor(rnd(0,DEMO_DROPS[q].length))];list.push({name:it[0],icon:it[1],quality:q})}
  killSeq(list,g).then(()=>{if(opts.auto)autoNext()})}
function killSeq(list,g){return new Promise(res=>{if(!M){res();return}M.dead=.001;phase='dying';kills++;burst(M.x,FOOT-170,'#cfe6ff',46,850);dropAll(list||[],g||0);
  later(3.2,()=>{collectAll();later(.7,()=>{phase='takeoff';timer=0;M=null;later(.62,res)})})})}

function update(dt){t+=dt;for(const j of jobs)j.s-=dt;const due=jobs.filter(j=>j.s<=0);jobs=jobs.filter(j=>j.s>0);due.forEach(j=>j.fn());
  if(phase=='hover'){P.hy=vfly();P.cloud=1;P.ride=VEH[veh].ride?1:0;if(cruise){vel=D/5;scroll+=vel*dt}else vel=0}   // cruise：赶路途中一直往前飞（一脉仙途：赶路演成探索）
  else if(phase=='travel'){timer+=dt;const k=Math.min(1,timer/trav.T),e=k<.5?4*k*k*k:1-(-2*k+2)**3/2,ns=trav.s0+(trav.s1-trav.s0)*e;vel=(ns-scroll)/Math.max(dt,1e-4);scroll=ns;M.x=MX+(trav.s1-scroll);P.hy=vfly();P.ride=VEH[veh].ride?1:0;P.cloud=1;
    if(k>=1){scroll=trav.s1;vel=0;M.x=MX;phase='land';timer=0}}
  else if(phase=='land'){timer+=dt;const k=Math.min(1,timer/.6);P.hy=vfly()*(1-ease(k));P.cloud=1-k;P.ride=VEH[veh].ride?1-k:0;if(k>=1){P.ride=0;P.hy=0;phase='fight';timer=.4;const r=landRes;landRes=null;r&&r()}}
  else if(phase=='fight'){if(opts.auto){timer-=dt;if(timer<=0)autoAct()}}
  else if(phase=='dying'){M.dead+=dt;M.a=Math.max(0,1-M.dead/.6)}
  else if(phase=='takeoff'){timer+=dt;const k=Math.min(1,timer/.6);P.cloud=k;P.hy=vfly()*ease(Math.max(0,k*1.4-.4));P.ride=VEH[veh].ride?k:0;if(k>=1)phase='hover'}
  for(const e of [P,M]){if(!e)continue;e.pt=Math.max(0,e.pt-dt);if(e.pt<=0)e.pose='idle';e.lt=Math.max(0,e.lt-dt);e.kb=Math.max(0,e.kb-dt);e.flash=Math.max(0,e.flash-dt*4);
    e.ghost=e.ghost>e.hp?Math.max(e.hp,e.ghost-e.max*.6*dt):e.hp}
  for(const p of parts){p.t+=dt;p.x+=p.vx*dt;p.y+=p.vy*dt;p.vy+=800*dt;p.vx*=.97}parts=parts.filter(p=>p.t<p.life);
  for(const f of fxs)f.t+=dt;fxs=fxs.filter(f=>f.t<f.life);for(const f of texts)f.t+=dt;texts=texts.filter(f=>f.t<1.2);
  if(banner){banner.t+=dt;if(banner.t>1.1)banner=null}flash=Math.max(0,flash-dt*3);
  for(const it of loot){it.t+=dt;
    if(it.st=='fly'){it.x+=it.vx*dt;it.vy+=2400*dt;it.y+=it.vy*dt;it.rot+=dt*8;if(it.y>=it.gy&&it.vy>0){it.y=it.gy;if(it.b<1){it.vy*=-.35;it.vx*=.4;it.b++}else{it.st='ground';it.t=0;it.rot=0}}}
    else if(it.st=='collect'&&it.t>=.6){it.done=1;ringPulse=1;if(it.stone)stones+=it.stone;else ringN++;try{opts.onLoot&&opts.onLoot(it.stone?{stone:it.stone}:Object.assign({name:it.nm,quality:it.q,icon:it.ic},it.data||{}))}catch(e){console.error(e)}}}
  loot=loot.filter(i=>!i.done);shake*=Math.pow(.002,dt);ringPulse=Math.max(0,ringPulse-dt*2.5);
  const wind=(phase=='travel'||(phase=='hover'&&cruise))?Math.min(vel,1600)*.35:0;
  for(const a of amb){if(a.petal){a.x-=(40+a.z*30+wind)*dt;a.y+=(30+a.z*12)*dt;a.r+=dt*2}else{a.y-=22*a.z*dt;a.x+=(Math.sin(t*1.2+a.p)*14-wind*a.z)*dt}
    if(a.x<-30){a.x=W+30;a.y=rnd(0,H)}if(a.y>H+30){a.y=-30;a.x=rnd(0,W*1.2)}if(a.y<-30){a.y=H+30;a.x=rnd(0,W)}}}

// 背景循环：一正一反镜像拼接，接缝看不出来
function tile(img,f,ox){const off=((scroll*f)%(2*LW)+2*LW)%(2*LW),b=X0-off+ox;
  for(let k=0;k<4;k++){const x=b+k*LW;if(x>W||x+LW<0)continue;if(k%2==0)ctx.drawImage(img,x,Y0,LW,LH);else{ctx.save();ctx.translate(x+LW,Y0);ctx.scale(-1,1);ctx.drawImage(img,0,0,LW,LH);ctx.restore()}}}
function tileGap(img,f,ox){const off=((scroll*f)%(2*LW)+2*LW)%(2*LW),b=X0-off+ox;for(const x of [b,b+2*LW])if(x<W&&x+LW>0)ctx.drawImage(img,x,Y0,LW,LH)}
function shadow(x,w,a){if(!fx||a<=0)return;ctx.fillStyle=rg(ctx,x,FOOT,w,`rgba(5,10,30,${a})`,'rgba(5,10,30,0)');ctx.save();ctx.translate(x,FOOT);ctx.scale(1,.2);ctx.translate(-x,-FOOT);ctx.fillRect(x-w,FOOT-w,w*2,w*2);ctx.restore()}
function actor(who,e,x,hy){let key=who+'_'+e.pose;if(!IMG[key])key='wolf_'+e.pose;const im=IMG[key],p=POSE[key];
  const breathe=e.pose=='idle'?1+Math.sin(t*2.4+(who=='wolf'?1:0))*.012:1;
  ctx.save();ctx.globalAlpha=e.a??1;ctx.translate(x,FOOT-p.lift-(hy||0));ctx.scale(1,breathe);ctx.drawImage(im,p.dx,-im.height);
  if(e.flash>0){ctx.globalCompositeOperation='lighter';ctx.globalAlpha=(e.a??1)*e.flash*.55;ctx.drawImage(im,p.dx,-im.height)}ctx.restore()}
function bar(x,y,e,col,label){const w=230;ctx.fillStyle='#000b';ctx.fillRect(x-w/2-3,y-3,w+6,20);ctx.fillStyle='#fff';ctx.fillRect(x-w/2,y,w*e.ghost/e.max,14);
  ctx.fillStyle=col;ctx.fillRect(x-w/2,y,w*e.hp/e.max,14);ctx.font='600 28px "Songti SC","Noto Serif SC",serif';ctx.textAlign='center';ctx.lineWidth=6;ctx.strokeStyle='#000c';ctx.strokeText(label,x,y-12);ctx.fillStyle='#f6ecd2';ctx.fillText(label,x,y-12)}
function drawFx(f,ox){const k=f.t/f.life;let x,y,rot=f.rot,s,a;
  if(f.proj){const e=k;x=f.x0+(f.x1-f.x0)*e;y=f.y0+(f.y1-f.y0)*e-(f.arc||0)*4*e*(1-e);const dy=(f.y1-f.y0)-(f.arc||0)*4*(1-2*e),dx=f.x1-f.x0;rot=f.flat?0:Math.atan2(dy,dx)-f.a0;s=f.s0*(f.spin?1+.06*Math.sin(f.t*30):1);a=f.flat?Math.min(1,k*6,(1-k)*5):Math.min(1,k*6)}
  else{x=f.x;y=f.y;s=f.s0+(f.s1-f.s0)*ease(k);a=1-k*k;if(f.flick)a*=.65+.35*Math.sin(f.t*70)}
  const im=f.im,w=im.width*s,h=im.height*s;
  const sx2=f.spin?(Math.sin(f.t*25)>0?1:-1):1;const one=(al,comp)=>{ctx.save();ctx.globalAlpha=al;if(comp)ctx.globalCompositeOperation=comp;ctx.translate(x+ox,y);ctx.rotate(rot);ctx.scale(sx2,1);ctx.drawImage(im,-w/2,-h*f.ay,w,h);ctx.restore()};
  if(f.proj&&!f.flat){for(const b of [.12,.06]){const kx=x-(f.x1-f.x0)*b,ky=y-(f.y1-f.y0)*b;ctx.save();ctx.globalAlpha=a*.3;ctx.globalCompositeOperation='lighter';ctx.translate(kx+ox,ky);ctx.rotate(rot);ctx.drawImage(im,-w/2,-h/2,w,h);ctx.restore()}}
  one(a);one(a*f.glow,'lighter')}
function drawLoot(it,ox){const c=QUALITY[it.q].c,im=IMG['i_'+it.ic];let x=it.x+ox,y=it.y,s=1;
  if(it.st=='collect'){const k=Math.min(1,it.t/.6),e=k*k,tx=W-90,ty=H-90,cx=it.sx,cy=it.sy-420;x=(1-e)**2*it.sx+2*(1-e)*e*cx+e*e*tx;y=(1-e)**2*it.sy+2*(1-e)*e*cy+e*e*ty;s=1-.6*k}
  if(it.st=='ground'){shadow(x,50,.5);const ph=110+it.q*90,pa=.35+.15*Math.sin(t*4);ctx.save();ctx.globalCompositeOperation='lighter';
    const g=ctx.createLinearGradient(0,y-ph,0,y);g.addColorStop(0,c+'00');g.addColorStop(1,c);ctx.globalAlpha=pa;ctx.fillStyle=g;ctx.fillRect(x-24,y-ph,48,ph);
    if(it.q==3){ctx.translate(x,y-45);ctx.rotate(t);ctx.fillStyle=c;ctx.globalAlpha=.22;for(let i=0;i<8;i++){ctx.rotate(Math.PI/4);ctx.fillRect(-4,0,8,105)}}ctx.restore()}
  ctx.save();ctx.translate(x,y-45);ctx.globalCompositeOperation='lighter';ctx.fillStyle=rg(ctx,0,0,85*s,c+'99',c+'00');ctx.fillRect(-85,-85,170,170);
  ctx.globalCompositeOperation='source-over';ctx.rotate(it.rot);const z=96*s;ctx.drawImage(im,-z/2,-z/2,z,z);ctx.restore();
  if(it.st=='ground'){ctx.font='700 28px "Songti SC","Noto Serif SC",serif';ctx.textAlign='center';ctx.lineWidth=6;ctx.strokeStyle='#000d';const ly=y-(140+it.q*90);ctx.strokeText(it.nm,x,ly);ctx.fillStyle=c;ctx.fillText(it.nm,x,ly)}}
function drawText(f){const k=f.t,rise=130*(1-(1-Math.min(1,k))**3),a=k<.8?1:1-(k-.8)/.4;
  const sc=f.big?(k<.1?.6+k*14:Math.max(1.15,2-(k-.1)*4)):(k<.08?k/.08:1),sz=f.big?80:58;
  ctx.save();ctx.globalAlpha=Math.max(0,a);ctx.translate(f.x+f.vx*k,f.y-rise);ctx.scale(sc,sc);ctx.textAlign='center';ctx.lineJoin='round';
  if(f.tag){ctx.font='800 30px "Songti SC","Noto Serif SC",serif';ctx.lineWidth=6;ctx.strokeStyle='#000d';ctx.strokeText(f.tag,0,-sz+2);ctx.fillStyle=f.big?f.col:'#bfe0ff';ctx.fillText(f.tag,0,-sz+2)}
  ctx.font=`900 ${sz}px "Arial Black","PingFang SC",sans-serif`;ctx.lineWidth=f.big?12:9;ctx.strokeStyle=f.big?'#3a1400':'#000c';ctx.strokeText(f.txt,0,0);
  if(f.big){const red=f.col=='#ff5a4a',g=ctx.createLinearGradient(0,-sz,0,0);g.addColorStop(0,red?'#ffd0c0':'#fff6c0');g.addColorStop(1,red?'#e0201a':'#ff9a1a');ctx.fillStyle=g}else ctx.fillStyle=f.col;
  ctx.fillText(f.txt,0,0);ctx.restore()}
function light(c){ctx.save();ctx.globalCompositeOperation='lighter';
  for(let i=0;i<4;i++){const x0=W-260-i*170+Math.sin(t*.3+i)*20;ctx.globalAlpha=.07+.03*Math.sin(t*.6+i*2);const g=ctx.createLinearGradient(0,0,0,H*.9);g.addColorStop(0,'#cfe0ff');g.addColorStop(1,'#cfe0ff00');ctx.fillStyle=g;
    ctx.beginPath();ctx.moveTo(x0,0);ctx.lineTo(x0+80,0);ctx.lineTo(x0-420,H*.9);ctx.lineTo(x0-640,H*.9);ctx.fill()}
  ctx.globalAlpha=1;for(let i=0;i<3;i++){const mx=((((t*26+scroll*.9+i*620)%(W+900))+W+900)%(W+900))-450;ctx.fillStyle=rg(ctx,W-mx,560+i*30,460,'#dfe8ff2a','#dfe8ff00');ctx.fillRect(W-mx-460,100,920,920)}
  for(const a of amb)if(!a.petal){const r=a.z*4,f=.6+.4*Math.sin(t*2+a.p),x=a.x+c*a.z*.4;ctx.fillStyle=rg(ctx,x,a.y,r*3,`rgba(190,225,255,${.8*f})`,'rgba(190,225,255,0)');ctx.fillRect(x-r*3,a.y-r*3,r*6,r*6)}
  if((phase=='travel'||(phase=='hover'&&cruise))&&vel>300){ctx.strokeStyle=`rgba(220,235,255,${Math.min(.22,vel/6000)})`;ctx.lineWidth=2;for(let i=0;i<10;i++){const y=120+i*67,x=W-((t*1400+i*397)%(W+600));ctx.beginPath();ctx.moveTo(x,y);ctx.lineTo(x+220,y);ctx.stroke()}}
  ctx.restore();
  for(const a of amb)if(a.petal){ctx.save();ctx.translate(a.x+c*a.z*.6,a.y);ctx.rotate(a.r);ctx.scale(1,Math.abs(Math.sin(a.r*1.3))+.25);ctx.fillStyle=`rgba(255,${170+a.z*20|0},210,${.55+a.z*.2})`;
    ctx.beginPath();ctx.ellipse(0,0,7*a.z,4.5*a.z,0,0,7);ctx.fill();ctx.restore()}}
let vig=null;
function draw(){if(!ready)return;
  cam=fx&&!RM?Math.sin(t*.35)*40:0;const sx=RM?0:rnd(-1,1)*shake,sy=RM?0:rnd(-1,1)*shake;
  ctx.save();ctx.translate(sx,sy);ctx.imageSmoothingQuality='high';
  if(fx){ctx.drawImage(L.far,X0+cam*.15,Y0,LW,LH);tile(L.mid,.5,cam*.4);tile(IMG.ground,1,cam*.8)}
  else{ctx.drawImage(IMG.far,X0,Y0);tile(IMG.mid,.5,0);tile(IMG.ground,1,0)}
  const ox=fx?cam*.8:0;
  const pl=P.lt>0?Math.sin(Math.PI*(1-P.lt/.42))*140:0,pk=P.kb>0?-Math.sin(Math.PI*(1-P.kb/.32))*50:0;
  const ml=M&&M.lt>0?-Math.sin(Math.PI*(1-M.lt/.4))*200:0,mk2=M&&M.kb>0?Math.sin(Math.PI*(1-M.kb/.3))*50:0;
  const vf=Math.max(1,vfly()),bob=P.hy>0?Math.sin(t*2.2)*10*(P.hy/vf):0,hx=PX+ox+pl+pk,hy=P.hy+bob;
  shadow(hx,150*(1-.45*P.hy/vf),.55*(1-.6*P.hy/vf));if(M&&M.a>0)shadow(M.x+ox+ml+mk2,210*(M.pose=='atk'?.75:1),.55*M.a);
  for(const it of loot)if(it.st!='collect')drawLoot(it,ox);
  const V=VEH[veh];
  if(V.ride){const q=IMG[V.img]||IMG.v_qilin,moving=phase=='travel'||(phase=='hover'&&cruise),gal=P.ride>0&&moving?(V.sky?Math.sin(t*2.4)*14+V.sky:Math.abs(Math.sin(t*9))*14):(V.sky?V.sky*P.ride:0);if(P.ride>0){ctx.save();ctx.globalAlpha=P.ride;ctx.drawImage(q,hx-q.width/2+40,FOOT-q.height-gal);ctx.restore()}
    if(P.ride<1){ctx.save();ctx.globalAlpha=1-P.ride;actor('hero',P,hx,0);ctx.restore()}}
  else{actor('hero',P,hx,hy);if(P.cloud>0){const v=IMG[V.img],vs=V.sc||1,vw=v.width*vs,vh=v.height*vs;ctx.save();ctx.globalAlpha=P.cloud;ctx.drawImage(v,hx-vw/2-20,FOOT-hy+V.dy,vw,vh);ctx.globalCompositeOperation='lighter';ctx.globalAlpha=P.cloud*(V.glow||.15);ctx.drawImage(v,hx-vw/2-20,FOOT-hy+V.dy,vw,vh);ctx.restore()}}if(M&&M.a>0)actor(M.kind,M,M.x+ox+ml+mk2,0);
  for(const f of fxs)drawFx(f,ox);
  ctx.save();ctx.globalCompositeOperation='lighter';for(const p of parts){ctx.globalAlpha=1-p.t/p.life;ctx.fillStyle=p.col;ctx.fillRect(p.x+ox-p.r/2,p.y-p.r/2,p.r,p.r)}ctx.restore();
  if(fx){light(cam);tileGap(L.near,1.5,cam*1.5)}else tileGap(IMG.nearF,1.5,0);
  ctx.restore();
  if(flash>0){ctx.save();ctx.globalCompositeOperation='lighter';ctx.globalAlpha=flash*.35;ctx.fillStyle=flashCol;ctx.fillRect(0,0,W,H);ctx.restore()}
  if(fx){if(!vig){let g;[vig,g]=mk(W,H);const r=g.createRadialGradient(W/2,H*.5,H*.35,W/2,H*.5,W*.62);r.addColorStop(0,'#0000');r.addColorStop(1,'#020616b0');g.fillStyle=r;g.fillRect(0,0,W,H)}ctx.drawImage(vig,0,0)}
  bar(hx,FOOT-(V.ride?0:hy)-490,P,'#4fd17a',HERO.name+(HERO.title?' · '+HERO.title:''));
  if(M&&M.a>0&&phase!='travel')bar(M.x+ox,FOOT-420,M,'#d9443a',`${M.name} Lv.${M.lv}`);
  for(const it of loot)if(it.st=='collect')drawLoot(it,0);
  for(const f of texts)drawText({...f,x:f.x+ox});
  if(banner){const k=banner.t,a=k<.15?k/.15:k>.8?1-(k-.8)/.3:1,s=k<.15?1.4-k*2.6:1;ctx.save();ctx.globalAlpha=Math.max(0,a);ctx.translate(W/2,190);ctx.scale(s,s);ctx.textAlign='center';
    ctx.font='900 64px "Songti SC","Noto Serif SC",serif';ctx.lineWidth=10;ctx.strokeStyle='#000c';ctx.strokeText(banner.n,0,0);const g=ctx.createLinearGradient(0,-56,0,0);g.addColorStop(0,'#fff');g.addColorStop(1,banner.col);ctx.fillStyle=g;ctx.fillText(banner.n,0,0);ctx.restore()}
  ctx.textAlign='left';ctx.lineWidth=7;ctx.strokeStyle='#000b';ctx.font='700 40px "Songti SC","Noto Serif SC",serif';ctx.strokeText(STAGE,40,66);ctx.fillStyle='#f3e3b8';ctx.fillText(STAGE,40,66);
  if(phase=='travel'||phase=='hover'){ctx.font='600 28px "Songti SC",serif';ctx.strokeText(VEH[veh].n+'赶路中…',42,108);ctx.fillStyle='#cfe0ff';ctx.fillText(VEH[veh].n+'赶路中…',42,108)}
  ctx.textAlign='right';ctx.font='600 30px "Songti SC","Noto Serif SC",serif';const s1=`击杀 ${kills}`,s2=`灵石 +${stones}`;
  ctx.strokeText(s1,W-40,58);ctx.strokeText(s2,W-40,98);ctx.fillStyle='#fff';ctx.fillText(s1,W-40,58);ctx.fillStyle='#9fe6ff';ctx.fillText(s2,W-40,98);
  const rs=1+ringPulse*.35;ctx.save();ctx.translate(W-90,H-95);ctx.scale(rs,rs);ctx.globalCompositeOperation='lighter';ctx.fillStyle=rg(ctx,0,0,90,`rgba(110,230,190,${.2+ringPulse*.6})`,'#6ee6be00');ctx.fillRect(-90,-90,180,180);
  ctx.globalCompositeOperation='source-over';ctx.lineWidth=13;ctx.strokeStyle='#2f7a62';ctx.beginPath();ctx.arc(0,8,34,0,7);ctx.stroke();ctx.lineWidth=6;ctx.strokeStyle='#9af5d2';ctx.beginPath();ctx.arc(0,8,34,3.6,5.6);ctx.stroke();
  ctx.fillStyle='#e6c27a';ctx.beginPath();ctx.moveTo(0,-46);ctx.lineTo(13,-30);ctx.lineTo(0,-18);ctx.lineTo(-13,-30);ctx.fill();ctx.restore();
  ctx.font='600 24px "Songti SC",serif';ctx.textAlign='center';ctx.lineWidth=6;ctx.strokeStyle='#000c';ctx.strokeText(`储物戒 ${ringN}`,W-90,H-28);ctx.fillStyle='#d6fbe9';ctx.fillText(`储物戒 ${ringN}`,W-90,H-28)}


// ---------- 主循环 ----------
let last=performance.now();
function loop(now){if(!alive)return;const dt=Math.min(.05,(now-last)/1000);last=now;if(ready&&!paused)update(dt*speed);draw();raf=requestAnimationFrame(loop)}
raf=requestAnimationFrame(loop);
cv.addEventListener('pointerdown',()=>{if(ready)for(const it of loot)if(it.st=='ground'){it.st='collect';it.t=0;it.sx=it.x+(fx?cam*.8:0);it.sy=it.y}});
const findSkill=s=>typeof s=='number'?SKILLS[s]:SKILLS.find(k=>k.n==s);

// ---------- 对外接口 ----------
return {
  ready:readyP,
  skills:SKILLS.map(s=>s.n),
  vehicles:Object.keys(VEH).map(k=>({id:k,name:VEH[k].n})),
  hitCount:s=>{const k=findSkill(s);return k?hitCount(k):0},
  /** 遇怪：赶路→怪物出现→落地。落地后 resolve。mon={name,lv,hp,maxHp,kind:'wolf'} */
  encounter(mon){return readyP.then(()=>new Promise(res=>{if(phase=='fight'||phase=='dying'){res();return}landRes=res;startTravel(mon||{})}))},
  /** 主角放技能。hits=[{dmg,crit}]，按顺序显示，个数最好等于 hitCount(技能)。monHp 传了就以它为准 */
  attack(skill,hits,monHp){const sk=findSkill(skill)||SKILLS[0];if(phase!='fight'||!M)return Promise.resolve();
    cast(sk,(hits||[]).map(h=>({dmg:+h.dmg||0,crit:!!h.crit})));
    return wait(skillLen(sk)).then(()=>{if(M&&monHp!=null)M.hp=Math.max(0,+monHp)})},
  /** 怪物打主角。{dmg,crit,hp:主角剩余血量(可选)} */
  hurt(h){if(phase!='fight')return Promise.resolve();monsterHit(h||{dmg:0});return wait(.6)},
  /** 回血。label 显示在数字上面，比如“回春丹” */
  heal(n,label){healHero(+n||0,label);return wait(.5)},
  /** 怪物死亡+掉落。drops=[{name,quality:0~3,icon:'isword'|'jsword'|'robe'|'pendant'|'orb'|'stone', ...任意字段}], stones=灵石数。拾取完、主角重新上云后 resolve */
  kill(drops,stonesN){return killSeq(drops||[],+stonesN||0)},
  setHero(h){Object.assign(HERO,h||{});if(h&&h.maxHp!=null)P.max=+h.maxHp;if(h&&h.hp!=null){P.hp=+h.hp;P.ghost=Math.max(P.ghost,P.hp)}},
  setStage(s){STAGE=String(s)},
  /** 赶路巡航：hover 时场景持续往前卷动（修士处于前进状态），遇怪前关掉 */
  setCruise(on){cruise=!!on},
  // 神宠坐骑（一脉仙途：神宠图鉴）：id 为空就换回祥云；sky：飞禽类离地的高度
  setMount(id,name,sky){if(!id){veh='cloud';return Promise.resolve(false)}
    return new Promise(ok=>{const i=new Image();i.onload=()=>{IMG.mount=i;VEH.mount.n=name||'神宠';VEH.mount.sky=sky||0;veh='mount';ok(true)};i.onerror=()=>ok(false);i.src=(opts.petBase||'lilian/pet/')+id+'_ride.webp'})},
  /** 载入一种怪物的三张图（dir+kind+'_idle/_atk/_hurt.webp'），立足点取图片底边中点；没载到的怪用狼顶上 */
  loadMonster(kind,dir){if(!kind||IMG[kind+'_idle'])return Promise.resolve(true);if(MISS.has(kind))return Promise.resolve(false);
    return Promise.all(['idle','atk','hurt'].map(p=>new Promise(ok=>{const i=new Image();i.onload=()=>ok([p,i]);i.onerror=()=>ok(null);i.src=dir+kind+'_'+p+'.webp'})))
      .then(r=>{if(r.some(x=>!x)){MISS.add(kind);return false}for(const [p,i] of r){IMG[kind+'_'+p]=i;POSE[kind+'_'+p]={dx:-i.width/2,lift:p=='atk'?40:0}}
        // 一脉仙途：只留最近 4 种怪的图，旧的丢掉（一直历练会攒下几十张大图，苹果手机内存会爆）；再遇到会重新载入
        MON_LRU=MON_LRU.filter(k=>k!==kind);MON_LRU.push(kind);while(MON_LRU.length>4){const old=MON_LRU.shift();if(M&&M.kind===old){MON_LRU.push(old);break}for(const p of ['idle','atk','hurt'])delete IMG[old+'_'+p]}
        return true})},
  /** 换场景（一脉仙途：每段一套远/中/地面/近景）。dir 末尾带 /，里面要有 far/mid/ground/near.webp；加载失败保持原场景 */
  setScene(dir){if(!dir||dir===sceneDir)return Promise.resolve();sceneDir=dir;
    return readyP.then(()=>Promise.all(['far','mid','ground','near'].map(n=>new Promise(ok=>{const i=new Image();i.onload=()=>ok([n,i]);i.onerror=()=>ok(null);i.src=dir+n+'.webp'})))
      .then(r=>{if(sceneDir!==dir||r.some(x=>!x))return;for(const [n,i] of r)IMG[n]=i;IMG.nearF=fadeEdges(IMG.near);L={far:soft(IMG.far,2.5),mid:soft(IMG.mid,1.5),near:soft(IMG.nearF,4)}}))},
  setVehicle(k){if(VEH[k])veh=k},
  setStats(s){if(s.kills!=null)kills=+s.kills;if(s.ring!=null)ringN=+s.ring;if(s.stones!=null)stones=+s.stones},
  setFx(on){fx=!!on},
  setSpeed(x){speed=+x||1},
  pause(p){paused=p!==false},
  /** 演示用：自动模式下只放某个技能（-1 恢复轮流） */
  pick(i){pick=i},
  collectNow(){for(const it of loot)if(it.st=='ground'){it.st='collect';it.t=0;it.sx=it.x+(fx?cam*.8:0);it.sy=it.y}},
  destroy(){alive=false;cancelAnimationFrame(raf)},
  /** 一脉仙途接入加的：destroy 之后接着跑（离开历练页时停掉循环、回来再开，不用重建画布，苹果手机画布内存更稳） */
  resume(){if(alive)return;alive=true;last=performance.now();raf=requestAnimationFrame(loop)}
};
}
window.Lilian={create,SKILLS,QUALITY,VEHICLES:VEH};
})();
