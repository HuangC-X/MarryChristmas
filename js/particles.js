/* A single GPU buffer morphs between all of the destinations, even mid-flight.
   Pixel coordinates allow the ink, envelope and the projected 3D tree to meet
   their CSS counterparts exactly on rotation and on very wide displays.
   A second additive pass of the same buffer adds bloom; an orthographic overlay
   draws the five-point crown star, light pool and core glows. */
const Starlight = (() => {
  const vertex = `
    attribute vec4 aTree, aHeart, aStars, aFlake, aSeed;
    uniform vec2 viewport;
    uniform vec4 frame;      // centre y, tree height, glyph size, letter offset
    uniform vec3 weights, cameraPose, tint;
    uniform float time, intro, beat, parcel, paperWidth, pixelRatio, vertical, lowMotion, fade, bloom, flight;
    varying vec3 hue;
    varying float opacity, kind;
    mat2 turn(float a) { float c=cos(a), s=sin(a); return mat2(c,s,-s,c); }
    float sq(float n) { return n*n; }
    void main() {
      if (bloom > .5 && (aSeed.z < .78 || fade < .012)) { gl_Position = vec4(2., 2., 2., 1.); gl_PointSize = 0.; return; }
      float phase = aSeed.x*6.2831853;
      float gleam = .5+.5*sin(time*(1.35+aSeed.w*2.)+phase*5.);
      float glint = smoothstep(.87,1.,gleam)*step(.913,aSeed.z);
      float minor = min(viewport.x,viewport.y);
      float scale = clamp(minor/800.,.73,1.6);
      float size = (2.5+4.2*aSeed.z*aSeed.z+glint*9.)*scale;
      float light = .62+.31*gleam;
      vec3 gold=vec3(1.,.733,.345);
      vec3 rose=vec3(1.,.225,.476);
      vec3 frost=vec3(1.,.88,.92);
      vec2 origin = vec2(0.,viewport.y*.5-frame.x);
      float spin=cameraPose.x, tilt=cameraPose.y, zoom=cameraPose.z;
      vec2 pos=vec2(0.);
      hue=vec3(0.); opacity=0.; kind=0.;
      float lag=aSeed.w*.58;
      float reveal=smoothstep(5.+lag,7.38+lag,intro);
      bool isLetter=aTree.w>2.5;
      if(weights.x>.00001) {
        vec2 p;
        vec3 col;
        float k=1.;
        if(isLetter) {
          float i=aTree.z;
          float right=step(1.5,i)*2.-1.;
          float j=mod(i,2.)-.5;
          vec2 word=mix(vec2(j*1.14,0.),vec2(0.,-j*1.135),vertical);
          p=origin+(word+aTree.xy)*frame.z+vec2(right*frame.w,0.);
          float sweep=exp(-sq((aTree.y-mod(time*.6,3.)+1.)*4.));
          col=mix(vec3(1.,.47,.59),vec3(1.,.834,.533),.52+.44*aTree.y+.23*aSeed.w)+sweep*.36;
          reveal=smoothstep(5.91+lag,7.8+lag,intro);
          k=clamp(frame.z/100.,.65,1.48);
          size=mix(size,(2.8+aSeed.z*2.+glint*5.)*k,weights.x);
          k=.98;
        } else {
          vec3 t=aTree.xyz;
          t.xz=turn(spin+time*.078)*t.xz;
          t.yz=turn(tilt-.105)*t.yz;
          float z=1./(1.-t.z*.36);
          p=origin+t.xy*zoom*frame.y*z;
          float glitter=exp(-sq((t.y-mod(time*.31,1.68)+.8)*10.));
          col=mix(tint,frost,.05+.68*pow(aSeed.y,3.));
          if(aSeed.y<.13) col=gold;
          if(aTree.w>.5) col=mix(gold,vec3(1.,.962,.8),aSeed.w*.68);
          k=(.73+t.z*1.03)*(.72+.5*aSeed.z)+glitter*.2;
          if(aTree.w>.5) k=1.02;
          if(aTree.w>1.5) {
            col=aSeed.w<.38?vec3(.94,.16,.29):mix(gold,rose,step(.69,aSeed.w));
            size=mix(size,frame.y*(.019+.013*aSeed.z)*z*zoom,weights.x);
            kind=weights.x;
          }
          col+=glitter*vec3(.24,.13,.15);
          size*=mix(1.,z*sqrt(zoom)*(1.+glitter*.46),weights.x);
        }
        pos+=weights.x*p; hue+=weights.x*col; opacity+=weights.x*k*light;
      }
      if(weights.y>.00001) {
        vec3 h=aHeart.xyz;
        float wave = 1.+beat*.104;
        float yaw = .42*sin(time*.76)+.63*sin(spin);
        h.xz=turn(yaw)*h.xz;
        h.yz=turn(tilt*.72+.09*sin(time*.68))*h.yz;
        float z=1./(1.-h.z*.29);
        vec2 p=h.xy*wave*zoom*frame.y*z*.924+origin;
        float rim=1.-step(.5,abs(aHeart.w-1.));
        float pearl=step(1.5,aHeart.w);
        float spec=exp(-sq((h.x+h.y*.55+.23)*6.)-sq((h.y-.25)*4.));
        vec3 col=mix(vec3(.81,.034,.152),vec3(1.,.24,.41),clamp(.65+h.z*2.,0.,1.));
        col=mix(col,vec3(1.,.605,.74),rim*.74+spec*.36+beat*.15);
        if(pearl>.5) col=mix(rose,gold,step(.76,aSeed.x));
        size=mix(size,(2.4+2.7*aSeed.z+glint*9.+beat*.9)*scale*z*zoom+pearl*frame.y*.018,weights.y);
        kind+=weights.y*pearl;
        pos+=weights.y*p; hue+=col*weights.y;
        opacity+=weights.y*light*clamp(.48+rim*.54+pearl*.58+h.z*1.35,.14,1.);
      }
      if(weights.z>.00001) {
        vec2 p=aStars.xy;
        float z=aStars.z;
        if(aStars.w>1.5) {
          p=turn(.023*time+spin*.14)*p;
          p=turn(.39)*vec2(p.x*max(viewport.x,viewport.y),p.y*minor*.49);
        } else {
          p*=viewport;
          p=turn(.046*sin(time*.29)+.22*sin(spin))*p;
        }
        p=p*(.79+.21*zoom)+vec2(sin(phase+.22*time)+sin(spin),cos(phase+.18*time)+tilt*5.)*z*minor*.054;
        float flash=step(.982,aSeed.y);
        size=mix(size,(1.32+z*z*3.54+flash*(4.+gleam*9.))*scale,weights.z);
        pos+=weights.z*p;
        vec3 col=mix(vec3(.4,.62,1.),vec3(1.,.67,.83),aSeed.x);
        hue+=weights.z*mix(col,frost,flash*.52);
        opacity+=weights.z*(.39+z*.54)*(.31+gleam*.69);
      }
      float transit=1.-dot(weights,weights);
      if(transit>.00001) {
        pos=turn(transit*(.61+aSeed.w*.5))*pos;
        pos+=vec2(cos(phase),sin(phase))*transit*frame.y*(.045+.32*aSeed.y);
        opacity*=1.-.45*transit;
      }
      if(intro<8.5) {
        float gather=smoothstep(1.07+lag*.65,2.98+lag*.65,intro);
        float burst=smoothstep(4.1+lag*.21,5.15+lag*.4,intro);
        vec2 cloud=vec2(aSeed.x-.5,aSeed.y-.5)*viewport*1.23;
        cloud=turn(.125*intro+sin(aSeed.z*8.)*.069*intro)*cloud;
        cloud+=vec2(sin(phase+intro),cos(3.*phase+intro))*minor*.061;
        vec2 snowflake=turn((intro-3.49)*.188)*aFlake.xy*minor*.783;
        vec2 flying=mix(turn(gather*1.3)*cloud,snowflake,gather);
        vec2 radial=normalize(aFlake.xy+.0001)*(.22+1.01*aSeed.x)*max(viewport.x,viewport.y);
        flying=mix(flying,turn(aSeed.y*.96-.48)*radial,1.-sq(1.-burst));
        pos=mix(turn(-reveal*(1.2+aSeed.z))*flying,pos,reveal);
        float flash=exp(-sq((intro-4.23)*6.));
        float ice=gather*(1.-burst);
        float shimmer=smoothstep(.92,1.,aSeed.z);
        float density=step(aSeed.w,.44+.43*burst);
        vec3 pink=mix(rose,vec3(1.,.67,.78),gleam*.35+ice*.45+flash*.4);
        hue=mix(pink,hue,reveal);
        opacity=mix(light*mix(.62,.72,ice)*density,opacity,reveal)*smoothstep(0.,.69,intro);
        size=mix((2.1+pow(aSeed.z,3.)*(6.8-3.5*ice)+shimmer*gleam*9.+flash*5.)*scale,size,reveal);
        kind*=reveal;
      }
      // Fly the front portion of the tree forward; the other lights recede behind the paper.
      if(parcel>.0001) {
        float depart=smoothstep(.0+.18*aSeed.z,.69+.18*aSeed.z,parcel);
        if(!isLetter && aSeed.x<.63) {
          vec2 paper=aFlake.zw*paperWidth;
          vec2 lift=vec2(sin(phase*3.+parcel*4.)*frame.y*.35,frame.y*(.05+.42*aSeed.w));
          pos=mix(pos,paper,depart)+lift*(4.*depart*(1.-depart));
          hue=mix(hue,mix(rose,frost,aSeed.y),depart);
          opacity=mix(opacity,.9,depart)*(1.-smoothstep(.77,1.,parcel));
          size=mix(size,3.9*scale+glint*6.,depart); kind*=1.-depart;
        } else { opacity*=1.-.92*depart; }
        if(flight>.5) opacity*=depart;
      }
      opacity *= fade;
      gl_Position=vec4(pos*2./viewport,0.,1.);
      gl_PointSize=clamp(size*pixelRatio*(bloom>.5?4.8:1.),1.36,bloom>.5?104.:42.);
    }
  `;
  const fragment = `
    uniform float bloom;
    varying vec3 hue;
    varying float opacity,kind;
    void main() {
      vec2 uv=gl_PointCoord*2.-1.;
      float d=length(uv);
      if(bloom>.5) {
        float g=pow(max(0.,1.-d),2.3);
        if(g<.004||opacity<.01) discard;
        gl_FragColor=vec4(hue,g*opacity*.062); return;
      }
      if(d>1. || opacity<.01) discard;
      float core=max(0.,1.-d);
      vec2 spike=exp(-abs(uv)*vec2(16.));
      float a=core*core*(.96+.4*core)+(spike.x+spike.y)*core*.19;
      vec3 c=hue+vec3(.19,.154,.13)*pow(core,4.);
      if(kind>.01) {
        float gloss=1.-smoothstep(.03,.33,length(uv-vec2(-.24,-.31)));
        float surface=(.69-.33*uv.y)+.54*smoothstep(.54,.86,d);
        c=mix(c,hue*surface+vec3(gloss*.95),kind);
        a=mix(a,1.-smoothstep(.77,.99,d),kind);
      }
      gl_FragColor=vec4(c,min(1.,a*opacity));
    }
  `;

  /* ---------- 光效贴图与五角星冠（正交叠加层，单位 = 像素） ---------- */
  function glowTexture(stops) {
    const c=document.createElement('canvas'); c.width=c.height=128;
    const x=c.getContext('2d'), g=x.createRadialGradient(64,64,0,64,64,64);
    for(const [p,col] of stops) g.addColorStop(p,col);
    x.fillStyle=g; x.fillRect(0,0,128,128);
    return new THREE.CanvasTexture(c);
  }
  function flareTexture() {
    const c=document.createElement('canvas'); c.width=c.height=256;
    const x=c.getContext('2d'); x.translate(128,128);
    const g=x.createRadialGradient(0,0,0,0,0,128);
    g.addColorStop(0,'rgba(255,248,220,.95)'); g.addColorStop(.10,'rgba(255,228,170,.55)');
    g.addColorStop(.34,'rgba(255,186,150,.14)'); g.addColorStop(1,'rgba(255,170,140,0)');
    x.fillStyle=g; x.fillRect(-128,-128,256,256);
    x.lineCap='round';
    for(const [ang,len,wid,al] of [[0,126,2.6,.92],[Math.PI/2,126,2.6,.92],[Math.PI/4,64,1.5,.52],[-Math.PI/4,64,1.5,.52],[Math.PI/8,40,1,.3],[-Math.PI/8,40,1,.3],[3*Math.PI/8,40,1,.3],[5*Math.PI/8,40,1,.3]]) {
      for(const s of [1,-1]) {
        const dx=Math.cos(ang)*len*s, dy=Math.sin(ang)*len*s;
        const lg=x.createLinearGradient(0,0,dx,dy);
        lg.addColorStop(0,`rgba(255,250,228,${al})`); lg.addColorStop(.55,`rgba(255,226,178,${al*.45})`); lg.addColorStop(1,'rgba(255,210,160,0)');
        x.strokeStyle=lg; x.lineWidth=wid; x.beginPath(); x.moveTo(0,0); x.lineTo(dx,dy); x.stroke();
      }
    }
    return new THREE.CanvasTexture(c);
  }
  function starShape() {
    const sh=new THREE.Shape();
    for(let i=0;i<10;i++) {
      const a=-Math.PI/2+i*Math.PI/5, r=i%2?.42:1;
      const px=Math.cos(a)*r, py=Math.sin(a)*r;
      if(i) sh.lineTo(px,py); else sh.moveTo(px,py);
    }
    sh.closePath(); return sh;
  }
  function buildCrown() {
    const scene=new THREE.Scene();
    const camera=new THREE.OrthographicCamera(-1,1,1,-1,0,200);
    camera.position.set(0,0,50);
    const group=new THREE.Group(); group.visible=false; scene.add(group);

    const flareMat=new THREE.SpriteMaterial({map:flareTexture(),transparent:true,blending:THREE.AdditiveBlending,depthTest:false,depthWrite:false,opacity:0});
    const flare=new THREE.Sprite(flareMat); flare.scale.set(5.2,5.2,1); group.add(flare);

    const haloMat=new THREE.SpriteMaterial({map:glowTexture([[0,'rgba(255,214,160,.85)'],[.35,'rgba(255,150,140,.32)'],[1,'rgba(255,110,130,0)']]),transparent:true,blending:THREE.AdditiveBlending,depthTest:false,depthWrite:false,opacity:0});
    const halo=new THREE.Sprite(haloMat); halo.scale.set(3.3,3.3,1); halo.position.z=-.4; group.add(halo);

    const spin=new THREE.Group(); group.add(spin);
    const geo=new THREE.ExtrudeGeometry(starShape(),{depth:.30,bevelEnabled:true,bevelThickness:.09,bevelSize:.075,bevelSegments:2,curveSegments:1});
    geo.center();
    const starMat=new THREE.MeshBasicMaterial({color:0xffe19a,transparent:true,opacity:0});
    const star=new THREE.Mesh(geo,starMat); spin.add(star);
    const innerMat=new THREE.MeshBasicMaterial({color:0xfff3c8,transparent:true,opacity:0});
    const inner=new THREE.Mesh(geo,innerMat);
    inner.scale.setScalar(.46); inner.rotation.z=Math.PI/5; inner.position.z=.255; spin.add(inner);

    const poolMat=new THREE.SpriteMaterial({map:glowTexture([[0,'rgba(255,190,170,.7)'],[.4,'rgba(255,120,150,.28)'],[1,'rgba(255,90,140,0)']]),transparent:true,blending:THREE.AdditiveBlending,depthTest:false,depthWrite:false,opacity:0});
    const pool=new THREE.Sprite(poolMat); pool.position.z=-1; scene.add(pool);

    const heartMat=new THREE.SpriteMaterial({map:glowTexture([[0,'rgba(255,150,185,.75)'],[.45,'rgba(255,50,110,.32)'],[1,'rgba(255,30,100,0)']]),transparent:true,blending:THREE.AdditiveBlending,depthTest:false,depthWrite:false,opacity:0});
    const heartGlow=new THREE.Sprite(heartMat); heartGlow.position.z=-1; scene.add(heartGlow);

    const galaxyMat=new THREE.SpriteMaterial({map:glowTexture([[0,'rgba(170,130,255,.42)'],[.5,'rgba(90,70,200,.16)'],[1,'rgba(40,30,130,0)']]),transparent:true,blending:THREE.AdditiveBlending,depthTest:false,depthWrite:false,opacity:0});
    const galaxyGlow=new THREE.Sprite(galaxyMat); galaxyGlow.position.z=-1; scene.add(galaxyGlow);

    return {scene,camera,group,spin,flare,flareMat,halo,haloMat,starMat,innerMat,pool,poolMat,heartGlow,heartMat,galaxyGlow,galaxyMat};
  }

  function create(canvas, data, gl) {
    const renderer = new THREE.WebGLRenderer({canvas,context:gl,alpha:true,antialias:false,stencil:false,depth:false});
    renderer.setClearColor(0,0);
    renderer.autoClear=false;
    const scene=new THREE.Scene(), camera=new THREE.Camera();
    const geo=new THREE.BufferGeometry();
    // r128 takes the draw count from position even for clip-space shaders.
    geo.setAttribute('position',new THREE.BufferAttribute(new Float32Array(data.count*3),3));
    for(const [key,arr] of Object.entries(data)) if(key!=='count') {
      geo.setAttribute('a'+key[0].toUpperCase()+key.slice(1),new THREE.BufferAttribute(arr,4));
    }
    const uniforms={};
    for(const k of ['time','intro','parcel','vertical','pixelRatio','beat','paperWidth','fade','bloom','flight']) uniforms[k]={value:0};
    for(const k of ['weights','cameraPose','tint']) uniforms[k]={value:new THREE.Vector3()};
    uniforms.viewport={value:new THREE.Vector2()};
    uniforms.frame={value:new THREE.Vector4()};
    const material=new THREE.ShaderMaterial({uniforms,vertexShader:vertex,fragmentShader:fragment,
      transparent:true,depthTest:false,depthWrite:false,blending:THREE.AdditiveBlending});
    const points=new THREE.Points(geo,material); points.frustumCulled=false;scene.add(points);

    const bloomUniforms=Object.assign({},uniforms,{bloom:{value:1}});
    const bloomMaterial=new THREE.ShaderMaterial({uniforms:bloomUniforms,vertexShader:vertex,fragmentShader:fragment,
      transparent:true,depthTest:false,depthWrite:false,blending:THREE.AdditiveBlending});
    const bloomPoints=new THREE.Points(geo,bloomMaterial); bloomPoints.frustumCulled=false;scene.add(bloomPoints);

    const crown=buildCrown();
    const view={w:1,h:1,cy:0,s:1};
    const clamp01=x=>Math.min(1,Math.max(0,x));

    return {
      hasCrown: true,
      resize(layout,dpr) {
        const {w,h,cy,s,font,offset,vertical,paper}=layout;
        view.w=w;view.h=h;view.cy=cy;view.s=s;
        renderer.setDrawingBufferSize(w,h,dpr);
        uniforms.pixelRatio.value=dpr;
        uniforms.viewport.value.set(w,h);
        uniforms.frame.value.set(cy,s,font,offset);
        uniforms.vertical.value=+vertical;
        uniforms.paperWidth.value=paper;
        crown.camera.left=-w/2;crown.camera.right=w/2;crown.camera.top=h/2;crown.camera.bottom=-h/2;
        crown.camera.updateProjectionMatrix();
      },
      inkChanged() { geo.attributes.aTree.needsUpdate=true; },
      render(state) {
        const {t,intro,parcel,beat,pose,weights,tint}=state;
        const fade=state.fade===undefined?1:state.fade;
        uniforms.time.value=t; uniforms.intro.value=intro; uniforms.parcel.value=parcel; uniforms.beat.value=beat;
        uniforms.fade.value=fade; uniforms.bloom.value=0;
        uniforms.flight.value=state.flight?.valueOf()||0;
        uniforms.cameraPose.value.fromArray(pose); uniforms.weights.value.fromArray(weights); uniforms.tint.value.fromArray(tint);

        const {w,h,cy,s}=view;
        const grow=clamp01((intro-7.0)/1.3), settle=grow*grow*(3-2*grow);
        const parcelFade=1-clamp01(parcel*2.3);
        const crownAlpha=weights[0]*settle*parcelFade*fade;
        const topY=h*.5-cy+.455*s;
        const R=s*.049;
        crown.group.visible=crownAlpha>.004;
        if(crown.group.visible) {
          crown.group.position.set(0, topY+R*.92+Math.sin(t*2.1)*R*.10, 0);
          crown.group.scale.setScalar(R*(0.62+.38*settle));
          crown.spin.rotation.y=.36*Math.sin(t*.85);
          crown.spin.rotation.z=.07*Math.sin(t*1.35);
          crown.starMat.opacity=crownAlpha;
          crown.innerMat.opacity=crownAlpha*.96;
          crown.flareMat.opacity=crownAlpha*(.48+.16*Math.sin(t*2.6));
          crown.flareMat.rotation=t*.22;
          crown.haloMat.opacity=crownAlpha*.52;
        }
        crown.pool.visible=crownAlpha>.004;
        if(crown.pool.visible) {
          crown.pool.position.set(0, topY-.91*s, 0);
          crown.pool.scale.set(s*2.3, s*.62, 1);
          crown.poolMat.opacity=crownAlpha*.34;
        }
        const hw=weights[1];
        crown.heartGlow.visible=hw>.004;
        if(crown.heartGlow.visible) {
          crown.heartGlow.position.set(0, h*.5-cy, 0);
          const gs=s*(1.05+beat*.16)*pose[2];
          crown.heartGlow.scale.set(gs,gs,1);
          crown.heartMat.opacity=hw*(.38+beat*.22);
        }
        const gw=weights[2];
        crown.galaxyGlow.visible=gw>.004;
        if(crown.galaxyGlow.visible) {
          crown.galaxyGlow.position.set(0, h*.5-cy, 0);
          crown.galaxyGlow.scale.set(s*2.1, s*1.55, 1);
          crown.galaxyMat.opacity=gw*.5;
        }

        renderer.clear();
        renderer.render(scene,camera);
        if(crown.group.visible||crown.pool.visible||crown.heartGlow.visible||crown.galaxyGlow.visible) {
          renderer.clearDepth();
          renderer.render(crown.scene,crown.camera);
        }
      }
    };
  }
  return {create};
})();
