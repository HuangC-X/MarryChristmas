(() => {
  'use strict';
  const $ = id => document.getElementById(id);
  const modes = [...document.querySelectorAll('[data-scene]')];
  const cover = $('intro-overlay'), hud=$('hud'), skip=$('skip'), orbit=$('orbit');
  const parcel=$('parcel'), envelope=$('envelope'), toast=$('toast'), webgl=$('webgl');
  const reduced=matchMedia('(prefers-reduced-motion: reduce)');
  const THEME_NAMES = ['樱花粉','冰晶蓝','极光绿'];
  const palette = [ ['樱花粉',[1,.226,.46]], ['冰晶蓝',[.21,.65,1]], ['极光绿',[.19,.91,.69]] ];
  const flurries = [['中雪',1],['大雪',2.4],['小雪',.45]];
  const state = {
    t:0, intro:0, weights:[1,0,0], pose:[0,0,1], beat:0, parcel:0,
    density:flurries[0][1], tint:palette[0][1].slice(), fade:1, flight:0
  };
  const goal = [0,0,1];
  const data=Shapes.sample(innerWidth<700?16200:24800);
  let wonderland=null, layout, particles, dpr=1, frameHandle=0, previous=0, phase='cover', theme=0, snow=0;
  let mode=0, morph=1, before=[1,0,0], toastTimer, lastDialogClose=-Infinity, spread=0;
  let lastDrawFocus=null, pendingGift=null, deck=[];
  let letterReady=false, snowTarget=state.density;
  const clamp=(x,a=0,b=1)=>Math.min(b,Math.max(a,x));
  const ease=x=>x*x*(3-2*x);
  const signIn = el => el.focus({preventScroll:true});
  function message(text) {
    toast.textContent=text; toast.classList.add('show'); clearTimeout(toastTimer);
    toastTimer=setTimeout(()=>toast.classList.remove('show'),1900);
  }
  function setPhase(next) {
    document.body.dataset.phase=phase=next;
    hud.hidden=phase!=='visit';
    skip.hidden=phase!=='intro';
    $('return-btn').hidden=phase!=='quiet';
    cover.inert=phase!=='cover';
    if(phase!=='visit') toast.classList.remove('show');
  }
  function setMode(index,instant=false) {
    before=state.weights.slice(); mode=index; morph=instant || reduced.matches ? 1:0;
    document.body.dataset.mode=modes[index].dataset.scene;
    modes.forEach((el,i)=>el.setAttribute('aria-pressed',String(i===index)));
    if(wonderland) wonderland.setMode(modes[index].dataset.scene);
    goal[0]=goal[1]=0; goal[2]=1;
    if(morph===1) for(let i=0;i<3;i++) state.weights[i]=+(i===mode);
    if(instant) state.pose.splice(0,3,...goal);
  }
  function transition(dt) {
    // Starting a second change snapshots the *current* barycentric weights.
    if(morph<1) {
      morph=Math.min(1,morph+dt/1.61);
      const k=ease(morph);
      for(let i=0;i<3;i++) state.weights[i]=before[i]*(1-k)+(i===mode?k:0);
    }
    const lag=reduced.matches?1:1-Math.exp(-dt*9);
    for(let i=0;i<3;i++) {
      state.pose[i]+=(goal[i]-state.pose[i])*lag;
      state.tint[i]+=(palette[theme][1][i]-state.tint[i])*lag*.58;
    }
    state.density+=(snowTarget-state.density)*lag;
    if(Math.abs(state.density-snowTarget)<.001) state.density=snowTarget;
  }
  function resize() {
    const w=innerWidth,h=innerHeight;
    const paper=Math.min(w*(h<=510?.7:.76),h*(h<=510?.60:.57),h<=510?350:466);
    if(wonderland) wonderland.resize();
    if(wonderland) {
      // 开场粒子树、星冠与「圣诞快乐」按 3D 场景默认机位的投影对齐，交接时无缝衔接
      const m=wonderland.metrics();
      layout={w,h,s:m.tree.s,cy:m.tree.cy,font:m.greeting.font,offset:m.greeting.offset,vertical:m.greeting.vertical,paper};
    } else {
      const short=h<=500, mobile=w<=900&&!short;
      const vertical=w/h<1.1 || w<=660;
      const ceiling=short?52:mobile?115:Math.max(92,h*.134);
      const floor=short?53:mobile?112:Math.max(107,h*.143);
      const room=Math.max(120,h-ceiling-floor);
      const s=Math.min(room/1.157,w*(vertical?.77:.728),h*.607);
      const cy=ceiling+room*.48;
      const font=Math.min(s*(vertical?.184:.191),w*(vertical?.103:.098));
      const offset=vertical?Math.min(w*.395,s*.56):Math.min(w*.5-font*1.18,s*.682);
      layout={w,h,s,cy,font,offset,vertical,paper};
    }
    dpr=Math.min(devicePixelRatio||1,1.65,Math.max(.83,Math.sqrt(2940000/(w*h))));
    particles.resize(layout,dpr);
  }
  function fallback() {
    const main=$('constellation'),next=main.cloneNode(false);
    main.replaceWith(next);particles=canvasStars(next,data);
    document.body.dataset.renderer='canvas';
  }
  function setup() {
    try {
      wonderland=Wonderland.create($('webgl'));
      document.body.dataset.renderer='webgl';
    } catch(error) {
      console.warn('3D 奇境初始化失败，降级为 2D 星空',error); wonderland=null;
    }
    if(!wonderland) {fallback();return;}
    try {
      const canvas=$('constellation');
      const opts={alpha:true,antialias:false,stencil:false,depth:false,powerPreference:'high-performance'};
      const gl=window.THREE && (canvas.getContext('webgl2',opts)||canvas.getContext('webgl',opts));
      if(!gl) throw new Error('overlay webgl unavailable');
      particles=Starlight.create(canvas,data,gl);
      canvas.addEventListener('webglcontextlost',event=>{
        event.preventDefault(); wonderland=null; fallback(); resize();
      },{once:true});
    } catch(error) {
      console.warn('开场粒子层降级为 2D',error); wonderland=null; fallback();
    }
  }
  const constellation=$('constellation');
  function renderScene(d) {
    if(wonderland) {
      let sceneAlpha=1;
      if(phase==='cover') sceneAlpha=0;
      else if(phase==='intro') sceneAlpha=ease(clamp((state.intro-7.8)/1.8));
      webgl.style.opacity=sceneAlpha.toFixed(3);
      wonderland.setVisible(phase!=='cover' && (phase!=='intro' || state.intro>7.4));
      wonderland.setOrbit(state.pose[0],state.pose[1],state.pose[2]);
      if(phase!=='cover') wonderland.frame(d);
      // 叠加层只在开场与信封飞行时显示，避免跳过开场后残留上一帧粒子
      constellation.hidden=!(phase==='intro' || phase==='flight');
    }
    if(phase==='intro' || phase==='flight') {
      // 叠加层：开场十秒的粉雪→雪花→炸开→聚树，以及信封从粒子中飞出的过程
      state.fade = phase==='intro' ? 1-ease(clamp((state.intro-8.15)/1.5)) : 1;
      state.flight = phase==='flight' ? 1 : 0;
      if(phase==='flight') {
        const saved=state.pose; state.pose=[0,0,1];
        particles.render(state);
        state.pose=saved;
      } else particles.render(state);
    } else if(!wonderland) {
      state.fade = phase==='cover' ? 0 : 1;
      state.flight = 0;
      particles.render(state);
    }
  }
  // Measure in elapsed seconds, not frame counts. Pause the timeline in a hidden tab.
  const quality={dt:1/60,window:0};
  function calibrate(dt) {
    if(dt<=0||dt>.16||phase!=='visit'||morph<1) return;
    quality.dt+=.055*(dt-quality.dt);quality.window+=dt;
    if(quality.window<2.25) return;
    quality.window=0;
    const ceiling=Math.min(devicePixelRatio||1,1.65,Math.max(.83,Math.sqrt(2940000/(layout.w*layout.h))));
    const next=quality.dt>.022?Math.max(Math.min(.86,ceiling),dpr-.14):quality.dt<.0176?Math.min(ceiling,dpr+.06):dpr;
    if(Math.abs(next-dpr)>.03) { dpr=next; particles.resize(layout,dpr); }
  }
  function finishOpening() {
    if(wonderland && wonderland.introElapsed<8.4) wonderland.skipIntro();
    state.intro=10; state.fade=0; state.flight=0;
    setPhase('visit'); signIn(modes[0]);
  }
  function frame(now) {
    frameHandle=0;
    const dt=previous?Math.max(0,(now-previous)*.001):0; previous=now;
    const d=Math.min(dt,.05);
    if(phase==='intro') {
      state.intro+=dt;
      if(state.intro>=10) finishOpening();
    }
    if(phase==='visit' ||phase==='quiet') calibrate(dt);
    transition(d);
    if(phase==='return' && morph===1) startFlight();
    if(phase==='flight') {
      state.parcel=Math.min(1,state.parcel+(reduced.matches?1:dt/3.18));
      parcel.style.setProperty('--paper-light',ease(clamp((state.parcel-.663)/.337)));
      parcel.style.setProperty('--dim',ease(clamp((state.parcel-.39)/.49)));
      if(state.parcel>=1) {
        setPhase('ready');envelope.disabled=false;signIn(envelope);
      }
    } else if(phase==='opening') {
      spread+=dt;
      if(spread>=1.21||reduced.matches) reveal();
    }
    state.t+=d*(reduced.matches?.12:1);
    const u=state.t%1.15;
    state.beat=reduced.matches?0:Math.exp(-(((u-.16)/.066)**2))+.72*Math.exp(-(((u-.36)/.082)**2));
    renderScene(d);
    if(!document.hidden && phase!=='reading' && phase!=='ready') frameHandle=requestAnimationFrame(frame);
  }
  function resume() {
    if(!frameHandle && !document.hidden && !['cover','reading','ready'].includes(phase)) {
      previous=0;frameHandle=requestAnimationFrame(frame);
    }
  }
  function enter(replay=false) {
    setMode(0,true); state.t=state.intro=0; state.parcel=0; state.fade=1; state.flight=0; previous=0;
    if(wonderland) {
      wonderland.setTheme(theme); wonderland.setSnow(snowTarget);
      wonderland.replayIntro(); wonderland.setMode('tree'); wonderland.setOrbit(0,0,1);
    }
    if(!replay) toggleMusic(true);
    if(reduced.matches && !replay) { if(wonderland) wonderland.skipIntro(); finishOpening(); }
    else {setPhase('intro');signIn(skip);}
    resume();
  }
  function toggleMusic(play) {
    try {
      MusicBox.toggle(play);
      $('music-btn').setAttribute('aria-pressed',String(MusicBox.playing));
    } catch { message('此浏览器暂时无法播放八音盒'); }
  }
  $('enter-btn').onclick=()=>enter();
  skip.onclick=finishOpening;
  modes.forEach((el,i)=>{el.onclick=()=>{if(mode!==i) setMode(i);};});
  $('replay-btn').onclick=()=>enter(true);
  $('music-btn').onclick=()=>toggleMusic();
  $('reset-cam-btn').onclick=()=>{setMode(0);goal[0]=goal[1]=0;goal[2]=1;message('回到圣诞树');};
  $('quiet-btn').onclick=()=>{setPhase('quiet');signIn($('return-btn'));};
  $('return-btn').onclick=()=>{setPhase('visit');signIn($('quiet-btn'));};
  $('fireworks-btn').onclick=()=>{
    if(wonderland) wonderland.firework(); else message('当前设备仅支持 2D 星空');
  };
  $('lantern-btn').onclick=()=>{
    if(wonderland) wonderland.lantern(); else message('当前设备仅支持 2D 星空');
  };
  $('theme-btn').onclick=()=>{
    theme=(theme+1)%THEME_NAMES.length;
    if(wonderland) wonderland.setTheme(theme);
    message(THEME_NAMES[theme]);
  };
  $('snow-btn').onclick=()=>{
    snow=(snow+1)%flurries.length; snowTarget=flurries[snow][1];
    if(wonderland) wonderland.setSnow(snowTarget);
    $('snow-btn').querySelector('span').textContent=flurries[snow][0];
    $('snow-btn').setAttribute('aria-label',`切换雪量，当前${flurries[snow][0]}`);
    message(flurries[snow][0]);
  };
  // The invitation opens only after its particles have landed. No draw is spent
  // until the seal is tapped; closing the animation cannot forfeit a gift.
  const allowed=()=>phase==='visit' && performance.now()-lastDialogClose>320;
  function draw() {
    if(!allowed()) return;
    lastDrawFocus=$('draw-gift-btn');pendingGift=null;
    if(mode!==0 || morph!==1) {setMode(0);setPhase('return');}
    else startFlight();
  }
  function startFlight() {
    setPhase('flight');state.parcel=0;state.fade=1;state.flight=1;
    goal[0]=0;goal[1]=0;goal[2]=1;
    parcel.classList.remove('opened');parcel.style.setProperty('--paper-light','0');parcel.style.setProperty('--dim','0');
    envelope.disabled=true;parcel.showModal();
  }
  function unseal() {
    if(phase!=='ready') return;
    setPhase('opening');envelope.disabled=true;parcel.classList.add('opened');spread=0;resume();
  }
  function reveal() {
    if(!deck.length) deck=['letter','voucher'];
    pendingGift=deck.splice(Math.floor(Math.random()*deck.length),1)[0];
    parcel.close();state.parcel=0;showGift(pendingGift);
  }
  function showGift(kind) {
    setPhase('reading');
    const dialog=$(kind+'-modal');dialog.showModal();
    if(kind==='letter') dialog.querySelector('.paper').scrollTop=0;
    signIn(dialog.querySelector('.close'));
  }
  function closeGift() {
    document.querySelector('dialog[open]')?.close();
    state.parcel=0;state.fade=0;state.flight=0;pendingGift=null;spread=0;
    setPhase('visit');lastDialogClose=performance.now();signIn(lastDrawFocus || modes[mode]);resume();
  }
  $('draw-gift-btn').onclick=draw;envelope.onclick=unseal;
  for(const kind of ['letter','voucher']) {
    const btn=$(`open-${kind}-btn`);
    btn.onclick=()=>{if(allowed()){lastDrawFocus=btn;showGift(kind);}};
  }
  $('switch-to-letter-btn').onclick=()=>{$('voucher-modal').close();showGift('letter');};
  $('download-voucher-btn').onclick=()=>{
    const a=document.createElement('a');
    a.download=`致${CONFIG.recipient}_2026金戒指兑换券_${CONFIG.voucherCode.replace(':','')}.${usingExternalVoucher&&/\.jpg$/i.test(externalVoucherSrc)?'jpg':'png'}`;
    a.href=usingExternalVoucher?externalVoucherSrc:$('voucher-canvas').toDataURL('image/png');a.click();
  };
  document.querySelectorAll('dialog').forEach(el=>{
    el.addEventListener('cancel',e=>{e.preventDefault();closeGift();});
    el.addEventListener('click',e=>{if(e.target===el && el!==parcel) closeGift();});
    el.querySelector('.close').onclick=closeGift;
  });
  document.addEventListener('keydown',event=>{
    if(event.key!=='Escape'||event.repeat) return;
    if(phase==='intro') finishOpening();
    else if(phase==='return') {setPhase('visit');signIn(lastDrawFocus);}
    else if(phase==='quiet') $('return-btn').click();
  });
  const pointers=new Map();let dragged=false;
  const movable=()=>phase==='visit'||phase==='quiet';
  function distance() {
    const [a,b]=pointers.values();return Math.hypot(a.x-b.x,a.y-b.y);
  }
  orbit.addEventListener('pointerdown',e=>{
    if(!movable()||e.button!==0) return;
    dragged=pointers.size>0;
    orbit.setPointerCapture(e.pointerId);
    pointers.set(e.pointerId,{x:e.clientX,y:e.clientY,startX:e.clientX,startY:e.clientY});
  });
  orbit.addEventListener('pointermove',e=>{
    const p=pointers.get(e.pointerId);
    if(!p || !movable()) return;
    const old=pointers.size===2?distance():0;
    const dx=e.clientX-p.x,dy=e.clientY-p.y;p.x=e.clientX;p.y=e.clientY;
    if(Math.hypot(p.x-p.startX,p.y-p.startY)>6) dragged=true;
    if(old>0) goal[2]=clamp(goal[2]*distance()/old,.72,1.42);
    else if(dragged) {goal[0]+=dx*.009;goal[1]=clamp(goal[1]+dy*.004,-.33,.37);}
  });
  orbit.addEventListener('pointerup',e=>{
    const p=pointers.get(e.pointerId);pointers.delete(e.pointerId);
  });
  orbit.addEventListener('lostpointercapture',e=>pointers.delete(e.pointerId));
  orbit.addEventListener('wheel',e=>{
    if(!movable()||e.ctrlKey) return;
    e.preventDefault();goal[2]=clamp(goal[2]*Math.exp(-e.deltaY*.001),.72,1.42);
  },{passive:false});
  document.addEventListener('visibilitychange',()=>{
    if(document.hidden) {cancelAnimationFrame(frameHandle);frameHandle=0;}
    else resume();
  });
  initLetterContent();initVoucherMedia();
  setup();resize();
  window.NightShow={state,get phase(){return phase;},get mode(){return mode;},get wonderland(){return wonderland;}};
  window.addEventListener('resize',resize);
  document.fonts.load('206px "Ma Shan Zheng"','圣诞快乐').then(()=>{
    if(letterReady) return;
    letterReady=true;
    Shapes.writeInk(data,'"Ma Shan Zheng","STKaiti",KaiTi,"Noto Serif SC",serif');
    if(particles.inkChanged) particles.inkChanged();
    if(wonderland) wonderland.inkChanged();
  }).catch(()=>{});
})();
