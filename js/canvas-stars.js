// Canvas fallback for embedded browsers, remote desktops and lost GL contexts.
// Reuse the very same target arrays, so the current scene and gift survive.
function canvasStars(canvas, data) {
  const c=canvas.getContext('2d'),{sin,cos}=Math;
  const palette=['#ff87b4','#ffd58d','#fff5e3','#ff4774','#ffabc6','#b4ceff','#f3bdff','#ffdeda','#b9ffe1'];
  const dots=palette.map(color=>{
    const dot=document.createElement('canvas');dot.width=dot.height=24;
    const ctx=dot.getContext('2d'),g=ctx.createRadialGradient(12,12,0,12,12,12);
    g.addColorStop(0,'#fff');g.addColorStop(.23,color);g.addColorStop(1,color+'00');
    ctx.fillStyle=g;ctx.fillRect(0,0,24,24);return dot;
  });
  let layout;
  const mix=(a,b,k)=>a+(b-a)*k;
  function ease(start,end,t) {
    const x=Math.min(1,Math.max(0,(t-start)/(end-start)));
    return x*x*(3-2*x);
  }
  function resize(l,dpr) {
    layout=l; const ratio=Math.min(dpr,1.35);
    canvas.width=l.w*ratio;canvas.height=l.h*ratio;c.setTransform(ratio,0,0,ratio,0,0);
    c.globalCompositeOperation='lighter';
  }
  function render({t,intro,weights:[tree,heart,galaxy],pose:[yaw,tilt,zoom],beat,parcel,tint,fade=1}) {
    const {w,h,cy,s,font,offset,vertical,paper}=layout;
    const {tree:tx,heart:hx,stars:gx,flake:fx,seed:rx}=data;
    const mid=h*.5-cy, min=Math.min(w,h),max=Math.max(w,h);
    const angle=yaw+t*.078,rt=cos(angle),st=sin(angle);
    const hr=.42*sin(t*.76)+.63*sin(yaw), rh=cos(hr),sh=sin(hr);
    const across=1-tree*tree-heart*heart-galaxy*galaxy;
    const pine=tint[1]>.8?8:tint[2]>.9?5:0;
    c.clearRect(0,0,w,h);
    const count=Math.min(data.count,w<620?10300:14200);
    for(let i=0;i<count*4;i+=4) {
      const a=rx[i],b=rx[i+1],z=rx[i+2],lag=rx[i+3],phase=a*6.283;
      const blink=.5+.5*sin(t*(1.35+lag*2)+phase*5);
      const ink=tx[i+3]===3;
      let x=0,y=0,r=(2.5+3.6*z*z)*Math.max(.71,min/840),color=0,opacity=.56+blink*.35;
      if(z>.97 && blink>.905) r*=2;
      if(tree>0) {
        if(ink) {
          const j=tx[i+2];
          x=((tx[i]+(vertical?0:(j%2-.5)*1.14))*font+(j<2?-offset:offset))*tree;
          y=(mid+.022*s+(tx[i+1]-(vertical?(j%2-.5)*1.135:0))*font)*tree;
          color=b>.55?1:7;
          r=mix(r,Math.max(2.1,font*.047),tree);
        } else {
          const u=tx[i]*rt-tx[i+2]*st,v=tx[i]*st+tx[i+2]*rt, k=zoom*s*tree/(1-v*.36);
          x=u*k;y=mid*tree+(tx[i+1]*cos(tilt-.105)-v*sin(tilt-.105))*k;
          color=tx[i+3]===1||b<.14?1:b>.88?2:pine;
          if(tx[i+3]===2) {r+=s*.019*tree;color=b<.5?1:3;}
          opacity*=1+tree*(v-.22);
        }
      }
      if(heart>0) {
        const u=hx[i]*rh-hx[i+2]*sh,v=hx[i]*sh+hx[i+2]*rh;
        const k=s*.924*heart*zoom*(1+beat*.104)/(1-v*.29);
        x+=u*k;y+=mid*heart+(hx[i+1]-v*(tilt*.72+.09*sin(t*.68)))*k;
        if(heart>=.5) color=hx[i+3]===1?4:3;
        opacity*=1+heart*(hx[i+3]===1?0:v-.41);
      }
      if(galaxy>0) {
        const arm=gx[i+3]===2,theta=arm?.39+.025*t+.14*yaw:.046*sin(t*.29)+.22*sin(yaw);
        const px=gx[i]*(arm?max:w),py=gx[i+1]*(arm?min*.52:h),k=galaxy*(.78+.22*zoom);
        x+=(cos(theta)*px-sin(theta)*py+sin(phase+.22*t)*min*.035)*k;
        y+=(sin(theta)*px+cos(theta)*py+cos(phase+.18*t)*min*.035)*k;
        if(galaxy>=.5) color=a<.55?5:6;
        r*=1-.3*galaxy;
      }
      if(across>.0001) {
        const m=across*(.61+lag*.5),u=x;
        x=u*cos(m)-y*sin(m)+cos(phase)*s*across*.23;
        y=u*sin(m)+y*cos(m)+sin(phase)*s*across*.23;
      }
      if(intro<8.5) {
        const gather=ease(1.07+lag*.37,2.98+lag*.37,intro);
        const burst=ease(4.1+lag*.12,5.15+lag*.23,intro);
        const settle=ease((ink?5.91:5)+lag*.58,(ink?7.8:7.38)+lag*.58,intro);
        const angle=(intro-3.49)*.188, len=min*.783;
        const dx=(fx[i]*cos(angle)-fx[i+1]*sin(angle))*len;
        const dy=(fx[i]*sin(angle)+fx[i+1]*cos(angle))*len;
        const flight=burst*(1+a*3);
        const px=mix((a-.5)*w*1.2+cos(phase+intro)*min*.05,dx,gather)+dx*flight;
        const py=mix((b-.5)*h*1.2+sin(phase+intro)*min*.05,dy,gather)+dy*flight;
        const turn=(1-settle)*(1-gather)*intro*.64+burst*settle;
        x=mix(px*cos(turn)-py*sin(turn),x,settle);y=mix(py*cos(turn)+px*sin(turn),y,settle);
        if(settle<.54) color=z>.8?4:0;
        opacity*=mix(lag>.44+burst*.43?0:.65,1,settle)*ease(0,.69,intro);
        r=mix(2.3+z*z*(5-2*gather),r,settle);
      }
      if(parcel>0) {
        const q=ease(.18*z,.69+.18*z,parcel),arc=q*(1-q)*4;
        if(!ink && a<.63) {
          x=mix(x,fx[i+2]*paper,q)+sin(3*phase+4*parcel)*.35*s*arc;
          y=mix(y,fx[i+3]*paper,q)+s*(.05+.42*lag)*arc;
          opacity*=1-ease(.77,1,parcel);color=0;
        } else opacity*=1-.92*q;
      }
      opacity*=fade;
      const X=w/2+x-r/2,Y=h/2-y-r/2;
      if(X>w||Y>h||X< -r||Y< -r||opacity<.005) continue;
      c.globalAlpha=Math.min(1,opacity);c.drawImage(dots[color],X,Y,r,r);
    }
    c.globalAlpha=1;
  }
  return {resize,render,inkChanged(){}};
}
