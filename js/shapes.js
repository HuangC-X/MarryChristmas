/* All destinations are sampled just once. Coordinates use the centre as origin, +y up. */
const Shapes = (() => {
  const tau = 2 * Math.PI;
  const { random: rnd, sin, cos, pow, abs, sqrt } = Math;
  const jitter = () => rnd() + rnd() + rnd() - 1.5;

  // Sixfold cut crystal: bevelled central hexagon, forks and smaller side crystals.
  const facets = [];
  function branch(x, y, u, v, depth = 1) {
    const dx = u - x, dy = v - y;
    const distance = Math.hypot(dx, dy);
    for (let i = 0; i < distance * 280; i++) {
      const t = rnd();
      facets.push([x + dx * t, y + dy * t, depth]);
    }
  }
  branch(0,.078,0,.478,1.5);
  branch(0,.478,.024,.428); branch(.024,.428,0,.375);
  for (const side of [-1,1]) {
    branch(0,.078,side*.119,.15);
    branch(0,.15,side*.119,.15);
    branch(side*.119,.15,side*.077,.207);
    branch(0,.078,side*.068,.039);
    branch(0,.164,side*.142,.252,1.3);
    branch(side*.142,.252,side*.192,.251);
    branch(side*.142,.252,side*.146,.302);
    branch(0,.247,side*.142,.333,1.25);
    branch(side*.067,.288,side*.077,.35);
    branch(side*.103,.307,side*.163,.287);
    branch(0,.324,side*.099,.386,1.15);
    branch(0,.37,side*.06,.412);
    branch(0,.478,side*.024,.428); branch(side*.024,.428,0,.375);
    branch(0,.038,side*.034,.058);
  }
  function crystal(i) {
    const [x,y,width] = facets[Math.floor(rnd()*facets.length)];
    const angle = i%6 * tau/6;
    const frost = (rnd()<.88 ? .005 : .021) * width;
    return [x*cos(angle)-y*sin(angle)+jitter()*frost, y*cos(angle)+x*sin(angle)+jitter()*frost];
  }
  // Sample ink rather than using a text overlay. Each glyph has its own bounding box.
  function glyphs(family) {
    const c = document.createElement('canvas'); c.width=c.height=240;
    const ctx = c.getContext('2d',{willReadFrequently:true});
    ctx.textAlign='center'; ctx.textBaseline='middle'; ctx.font=`206px ${family}`;
    return [...'圣诞快乐'].map(ch => {
      ctx.clearRect(0,0,240,240); ctx.fillText(ch,120,125);
      const bitmap=ctx.getImageData(0,0,240,240).data;
      const dots=[];
      for(let y=0;y<240;y++) for(let x=0;x<240;x++) {
        if(bitmap[(x+y*240)*4+3]>112) dots.push([(x-120)/206,(120-y)/206]);
      }
      return dots.length ? dots : [[0,0]];
    });
  }
  function writeInk(data,family) {
    const letters = glyphs(family);
    for (let j=0; j<data.count; j++) {
      const offset=j*4;
      if(data.tree[offset+3]!==3) continue;
      const i=j%4, ink=letters[i];
      const [x,y]=ink[Math.floor(rnd()*ink.length)];
      data.tree.set([x,y,i,3],offset);
    }
  }
  function pine(i) {
    const p=rnd();
    if(p<.193) return [0,0,i%4,3]; // greeting
    const spiralling=p<.295, bead=p>=.295 && p<.306;
    let a, h, radius;
    if(spiralling) {
      h=rnd();
      const twist=h*5.65*tau;
      a=twist+.8+jitter()*.042;
      radius=(.354-.329*h)*1.02;
      h+=.025*(1-h)*sin(2*a+.9)+jitter()*(rnd()<.77?.005:.024);
    } else {
      // Branches bend down and splay out from the trunk. Stagger tiers and tips.
      const tier=Math.floor(pow(rnd(),1.42)*11);
      const sideCount=19-tier;
      a=tau*(Math.floor(rnd()*sideCount)+.42*(tier%2))/sideCount;
      const tip=bead ? .92+rnd()*.08 : pow(rnd(),.53);
      a+=jitter()*(.21+.024*tier)*(.32+.78*tip);
      const y0=tier/11;
      radius=(.353-.329*y0)*tip*(.95+.06*sin(a*7+tier)+jitter()*.07);
      h=y0+(1-tip)*(.11+.119*(1-y0)) + .021*sin(a*4+tier)*tip + jitter()*.05;
      h=Math.min(1,h);
      if(bead) radius*=1.045;
    }
    return [radius*cos(a),.916*(h-.50),radius*sin(a),bead ? 2 : spiralling ? 1 : 0];
  }
  // The radius falls to zero along a separate rim, not at a fixed z slice.
  function valentine() {
    const a=rnd()*tau, f=rnd();
    const radius=f<.21 ? 1+jitter()*.012 : sqrt(1-pow(rnd(),1.68));
    const depth=sqrt(Math.max(0,1-radius*radius));
    const x=pow(sin(a),3)*.49;
    const y=(13*cos(a)-5*cos(2*a)-2*cos(3*a)-cos(4*a)+2.4)*.031;
    const z=(rnd()<.5?-1:1)*depth*(.205+.048*abs(sin(a)));
    return [radius*x,radius*y,z,f<.21 ? 1 : f>.987 ? 2 : 0];
  }
  function milkyWay(i) {
    const t=rnd();
    if(t<.43) return [(rnd()-.5)*1.58,(rnd()-.5)*1.58,rnd(),0];
    if(t<.72) {
      const x=(rnd()-.5)*1.55;
      return [x,x*.476+.035*sin(x*13)+jitter()*.18,rnd(),1];
    }
    const r=pow(rnd(),.85)*.85, a=13*r+i%5*tau/5+jitter()*.51;
    return [cos(a)*r,sin(a)*r,rnd(),2];
  }
  function stationery() {
    const x=rnd()-.5, p=rnd();
    if(p<.20) return [x,(rnd()<.5?-1:1)*.322];
    if(p<.30) return [Math.sign(x)*.5,(rnd()-.5)*.644];
    if(p<.54) return [x,abs(x)*.76-.058];
    if(p<.68) return [x,.075-abs(x)*.794];
    if(p<.81) return [.089*cos(x*tau),.089*sin(x*tau)-.03];
    return [x,(rnd()-.5)*.644];
  }
  function sample(count) {
    const vector = () => new Float32Array(count*4);
    const data={count,tree:vector(),heart:vector(),stars:vector(),flake:vector(),seed:vector()};
    for(let i=0;i<count;i++) {
      const index=i*4;
      data.tree.set(pine(i),index);
      data.heart.set(valentine(),index);
      data.stars.set(milkyWay(i),index);
      data.flake.set([...crystal(i),...stationery()],index);
      data.seed.set([rnd(),rnd(),rnd(),rnd()],index);
    }
    writeInk(data,'"Ma Shan Zheng","STKaiti",KaiTi,"Noto Serif SC",serif');
    return data;
  }
  return {sample,writeInk};
})();
