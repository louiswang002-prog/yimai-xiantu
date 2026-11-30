// 一脉仙途 公共外壳：顶栏 + 页面 Logo/印章 + 返回键 + 底部导航。所有页面共用同一份，位置只在这里改。
// opts = {seal:'灵田', back:()=>{}, tab:0, onTab:(i,name)=>{}, name, realm, level, stones}
function buildShell(stage, img, el, ASP, opts){
  const W=1170;
  stage.append(el('div','abs',{left:0,top:0,width:W+'px',height:'300px',background:'linear-gradient(rgba(6,14,32,.55),rgba(6,14,32,0))'}),img('topbar_shade',0,0,W,300));
  // 头像、等级、名字、境界
  stage.append(img('avatar_frame',24,120,150),img('portrait',37,133,124));
  const lvl=el('div','abs t',{left:'112px',top:'240px',width:'66px',height:'40px',lineHeight:'40px',textAlign:'center',fontSize:'30px'},String(opts.level??1));
  stage.append(img('level_badge',112,226,66,68),lvl);
  const nameT=el('div','abs t gold',{left:'190px',top:'128px',fontSize:'46px',fontWeight:700},opts.name??'凌云子');
  const realmT=el('div','abs t',{left:'190px',top:'188px',fontSize:'34px',color:'#cfe0d0'},opts.realm??'');
  stage.append(nameT,realmT);
  // 灵石：唯一通用货币，固定右上角
  stage.append(img('currency_plate',896,138,250),img('icon_stone',872,128,62));
  const stoneT=el('div','abs t',{left:'934px',width:'206px',top:'146px',height:'34px',lineHeight:'34px',textAlign:'center',fontSize:'34px'},opts.stones??'');
  stage.append(stoneT);
  stage.append(img('rank_tag',820,220,320));
  stage.append(el('div','abs t gold',{left:'873px',width:'252px',top:'238px',height:'40px',lineHeight:'40px',textAlign:'center',fontSize:'40px',letterSpacing:'4px',textIndent:'4px'},'天下仙榜'));
  // 右上角「添加到桌面」（已从桌面打开时不显示）
  if(opts.onInstall){const b=el('div','abs',{left:'1042px',top:'18px',width:'108px',height:'112px',cursor:'pointer'});
    const ic=new Image();ic.src='assets/web/icon-192.png';ic.draggable=false;
    Object.assign(ic.style,{left:'22px',top:'0',width:'64px',height:'64px',borderRadius:'16px',border:'2px solid #d6b46c',boxShadow:'0 0 12px rgba(255,214,140,.6)'});
    const plus=el('div','abs t',{left:'72px',top:'-10px',width:'34px',height:'34px',lineHeight:'30px',textAlign:'center',fontSize:'30px',borderRadius:'50%',background:'#b0352a',border:'2px solid #ffe7a8',color:'#fff'},'+');
    b.append(ic,plus,el('div','abs t',{left:'-12px',width:'132px',top:'70px',textAlign:'center',fontSize:'24px',color:'#ffe7a8'},'添加桌面'));
    b.onclick=opts.onInstall;stage.append(b)}
  // 游戏 Logo + 页面印章（每页同一位置，只换印章字）
  stage.append(img('logo',40,330,560),img('seal_tag',600,320,68));
  stage.append(el('div','abs t',{left:'600px',width:'68px',top:'360px',textAlign:'center',fontSize:'40px',lineHeight:'1.1',writingMode:'vertical-rl',height:'120px',display:'flex',alignItems:'center',justifyContent:'center'},opts.seal));
  // 子页面才有返回键（首页没有）
  if(opts.back){const b=el('div','abs',{left:'30px',top:'512px',width:'96px',height:'96px',cursor:'pointer'});b.append(img('btn_back',0,0,96,96));b.onclick=opts.back;stage.append(b)}
  // 底部导航：底板 + 5 格；图标统一放进 120×120 的格子、底边对齐，文字落在底板正中
  const nav=el('div','nav');nav.append(img('nav_bar',8,165,1154,160));
  const TABS=[['洞府','nav_home'],['修炼','nav_cultivate'],['历练','nav_adventure'],['功法','nav_gongfa'],['人物','nav_profile']];
  const tabs=TABS.map(([n,k],i)=>{
    const d=el('div','tab',{left:i*234+'px'});
    const glow=img('nav_on',-3,-20,240,240,{mixBlendMode:'screen',opacity:.9});glow.className='glow';
    const box=120,r=ASP[k],w=r>1?box/r:box,h=r>1?box:box*r;
    const ic=img(k,117-w/2,172-h,w,h);ic.className='ic';
    d.append(glow,ic,el('div','lbl t',null,n));
    d.onclick=()=>{select(i);opts.onTab?.(i,n)};
    nav.append(d);return d});
  const select=i=>tabs.forEach((d,j)=>d.classList.toggle('on',i===j));
  select(opts.tab??0);stage.append(nav);
  return {nameT,realmT,stoneT,lvl,select};
}
