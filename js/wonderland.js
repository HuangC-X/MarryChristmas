/* 2026 星夜奇境 · 3D 极光雪地原版场景
   极光穹顶、镜面冰湖、环湖远山与童话木屋、3D 丝绒玫瑰园、GPU 粒子圣诞树/爱心/星河、
   气球爱心、PBR 挂饰、螺旋彩带、伯利恒星冠、极地特快列车与蒸汽、烟花、天灯、飘雪、萤火。
   以 2026.html 的代码为底稿补全缺失方法，并适配仓库内置的 three.js r128。 */
const Wonderland = (() => {
  'use strict';
  const TAU = Math.PI * 2;
  const srgb = hex => new THREE.Color(hex).convertSRGBToLinear();

  const THEMES = [
    {
      name: '樱花粉',
      skyTop: '#03020c', skyMid: '#0a0722', skyHorizon: '#241040', glow: '#ff6fae',
      auroraA: '#9a6bff', auroraB: '#ff7fbf', lakeGlow: '#ff8fc4',
      foliageA: '#ff7fb6', foliageB: '#ffd3e6', foliageC: '#ffe6a6',
      snow: '#fff2f8', fog: '#150c28', moon: '#fff1f7', starA: '#cfd8ff', starB: '#ffd3ea',
      mountainBase: '#150d2a', mountainSnow: '#b9a8dc', clear: '#050410'
    },
    {
      name: '冰晶蓝',
      skyTop: '#02040f', skyMid: '#071028', skyHorizon: '#10264a', glow: '#5aa8ff',
      auroraA: '#4f8cff', auroraB: '#7ef0e0', lakeGlow: '#7fc8ff',
      foliageA: '#7fb8ff', foliageB: '#d6ecff', foliageC: '#fff0c2',
      snow: '#f2f8ff', fog: '#0a1226', moon: '#f0f6ff', starA: '#d6e4ff', starB: '#bfe6ff',
      mountainBase: '#0c1630', mountainSnow: '#b4c8f0', clear: '#02040e'
    },
    {
      name: '极光绿',
      skyTop: '#020a0b', skyMid: '#06191b', skyHorizon: '#0d3331', glow: '#48e0b0',
      auroraA: '#35e0a0', auroraB: '#9af0c8', lakeGlow: '#6ff0c0',
      foliageA: '#6ff0c0', foliageB: '#d6fff0', foliageC: '#ffe6a6',
      snow: '#f0fff8', fog: '#081a1b', moon: '#f0fff8', starA: '#d0ffe8', starB: '#fff0c8',
      mountainBase: '#0a1d20', mountainSnow: '#b0e0d2', clear: '#020a0b'
    }
  ].map(t => {
    const out = { name: t.name };
    for (const k of Object.keys(t)) if (k !== 'name') out[k] = srgb(t[k]);
    return out;
  });

  const IDENTITY = new THREE.Matrix4();

  const outputVertex = `
    varying vec2 vUv;
    void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }
  `;
  // 以 r128 的 ACESFilmicToneMapping 公式 + sRGB 编码复刻 OutputPass
  const outputFragment = `
    uniform sampler2D tDiffuse;
    uniform float uExposure;
    varying vec2 vUv;
    vec3 RRTAndODTFit(vec3 v) {
      vec3 a = v * (v + 0.0245786) - 0.000090537;
      vec3 b = v * (0.983729 * v + 0.4329510) + 0.238081;
      return a / b;
    }
    vec3 aces(vec3 color) {
      const mat3 ACESInputMat = mat3(
        vec3(0.59719, 0.07600, 0.02840), vec3(0.35458, 0.90834, 0.13383), vec3(0.04823, 0.01566, 0.83777));
      const mat3 ACESOutputMat = mat3(
        vec3(1.60475, -0.10208, -0.00327), vec3(-0.53108, 1.10813, -0.07276), vec3(-0.07367, -0.00605, 1.07602));
      color *= uExposure / 0.6;
      color = ACESInputMat * color;
      color = RRTAndODTFit(color);
      color = ACESOutputMat * color;
      return clamp(color, 0.0, 1.0);
    }
    void main() {
      vec4 c = texture2D(tDiffuse, vUv);
      vec3 col = aces(c.rgb);
      col = mix(pow(col, vec3(0.41666)) * 1.055 - vec3(0.055), col * 12.92, vec3(lessThanEqual(col, vec3(0.0031308))));
      gl_FragColor = vec4(col, 1.0);
    }
  `;

  class Stage {
    constructor(container) {
      this.els = { webglContainer: container };
      const w = window.innerWidth, h = window.innerHeight;

      this.active = true;
      this.visible = false;
      this.elapsed = 0;
      this.introElapsed = 0;
      this.snowDensity = 1;
      this.snowDensityTarget = 1;
      this.morphCurrent = { heart: 0, galaxy: 0 };
      this.morphTarget = { heart: 0, galaxy: 0 };
      this.themeIndex = 0;
      this.currentTheme = THEMES[0];
      this.orbit = { spin: 0, tilt: 0, zoom: 1 };
      this.greetingOn = false;
      this.greetingStage = 0;
      this.greetingFireworkFired = false;
      this.shimmer = -1;
      this.cameraFlight = null;

      // 智能动态分辨率 (DRS) 引擎：以 60fps 丝滑为首要目标，平滑自适应像素比，绝不削减特效
      this.drs = {
        maxDpr: Math.min(window.devicePixelRatio || 1, 1.5),
        minDpr: 0.85,
        currentDpr: Math.min(window.devicePixelRatio || 1, 1.45),
        emaDt: 0.0166,
        checkTimer: 0
      };

      // 全场景共享 GPU Uniform 组
      this.skyUniforms = null;
      this.starfieldUniforms = null;
      this.auroraMesh = null;
      this.auroraUniforms = null;
      this.lakeRippleUniforms = null;
      this.mountainUniforms = null;
      this.roseUniforms = null;
      this.petalUniforms = null;
      this.forestLightsUniforms = null;
      this.treeUniforms = null;
      this.reflTreePts = null;
      this.ribbonUniforms = null;
      this.ornamentUniforms = null;
      this.balloonUniforms = null;
      this.snowUniforms = null;
      this.fireflyUniforms = null;
      this.trainBeamUniforms = null;
      this.greetingUniforms = null;

      // 核心对象与全 GPU 零分配环形粒子系统
      this.crownStarGroup = null;
      this.heartCoreGroup = null;
      this.heartCoreSprite = null;
      this.heartBalloonGroup = null;
      this.fwSystem = null;
      this.steamSystem = null;
      this.lanternSystem = null;

      this.clock = new THREE.Clock();
      this.scene = new THREE.Scene();
      this.scene.fog = new THREE.FogExp2(0x000000, 0.0075);
      this.scene.fog.color.copy(this.currentTheme.fog);

      this.camera = new THREE.PerspectiveCamera(50, w / h, 0.1, 460);
      this.camera.position.set(0, 6.4, 21);
      this.camera.lookAt(0, 5.4, 0);

      this.buildHeartProfile();
      this.initRenderer(w, h);
      this.initLights();

      // 构建全满配 GPU 驱动 3D 奇境
      this.buildRomanticSkyDomeAndMoon();
      this.buildStarfieldAndMeteors();
      this.buildAuroraDome();
      this.buildMirrorIceLakeAndFairyVillage();
      this.buildHeroTreeParticles();
      this.buildGreetingCalligraphyParticles();
      this.buildHeartBalloons();
      this.buildPbrOrnaments();
      this.buildHelicalRibbons();
      this.buildBethlehemCrownStar();
      this.buildPolarExpressTrain();
      this.buildTrainSteamSystem();
      this.buildGpuFireworksSystem();
      this.buildGpuLanternSystem();
      this.buildSnowfall();
      this.buildRomanticFireflies();

      // 引擎着色器预热：提前编译气球爱心/挂饰等全部隐藏组着色器，杜绝形态切换瞬间掉帧卡顿
      this.prewarmShaders();

      this.resize();
    }

    /* ------------------------------------------------------------------ *
     *  渲染器、后处理与灯光
     * ------------------------------------------------------------------ */
    initRenderer(w, h) {
      this.renderer = new THREE.WebGLRenderer({
        antialias: false,
        powerPreference: 'high-performance',
        stencil: false
      });
      this.renderer.setSize(w, h);
      this.renderer.setPixelRatio(this.drs.currentDpr);
      this.renderer.physicallyCorrectLights = true;
      // 色调映射与 sRGB 编码统一放到后处理末端（等价于 r152+ 的 OutputPass）
      this.renderer.toneMapping = THREE.NoToneMapping;
      this.renderer.toneMappingExposure = 1.10;
      this.renderer.setClearColor(this.currentTheme.clear, 1);
      this.els.webglContainer.appendChild(this.renderer.domElement);

      // 真实金属环境反射
      const pmrem = new THREE.PMREMGenerator(this.renderer);
      this.scene.environment = pmrem.fromScene(new THREE.RoomEnvironment(), 0.04).texture;
      pmrem.dispose();

      // 高效能 HDR 后处理辉光管线：半浮点线性缓冲 + 半分辨率 Bloom + 末端 ACES/sRGB
      const supportsHalfFloat = this.renderer.capabilities.isWebGL2 &&
        (this.renderer.extensions.has('EXT_color_buffer_float') || this.renderer.extensions.has('EXT_color_buffer_half_float'));
      const hdrTarget = new THREE.WebGLRenderTarget(
        Math.max(1, Math.floor(w * this.drs.currentDpr)),
        Math.max(1, Math.floor(h * this.drs.currentDpr)),
        {
          type: supportsHalfFloat ? THREE.HalfFloatType : THREE.UnsignedByteType,
          minFilter: THREE.LinearFilter,
          magFilter: THREE.LinearFilter,
          format: THREE.RGBAFormat
        }
      );
      this.composer = new THREE.EffectComposer(this.renderer, hdrTarget);
      this.composer.setPixelRatio(this.drs.currentDpr);
      this.composer.setSize(w, h);
      this.composer.addPass(new THREE.RenderPass(this.scene, this.camera));
      this.bloomPass = new THREE.UnrealBloomPass(
        new THREE.Vector2(Math.max(1, Math.floor(w * 0.5)), Math.max(1, Math.floor(h * 0.5))),
        0.56,
        0.48,
        0.42
      );
      this.composer.addPass(this.bloomPass);
      this.outputPass = new THREE.ShaderPass({
        uniforms: { tDiffuse: { value: null }, uExposure: { value: 1.10 } },
        vertexShader: outputVertex,
        fragmentShader: outputFragment
      });
      this.composer.addPass(this.outputPass);
    }

    initLights() {
      // 浪漫樱粉月光主照明（柔和收敛，层次更分明）
      const ambLight = new THREE.AmbientLight(srgb('#d8b2d4'), 0.82);
      this.scene.add(ambLight);

      const moonDir = new THREE.DirectionalLight(srgb('#ffe6f2'), 1.45);
      moonDir.position.set(-22, 34, -18);
      this.scene.add(moonDir);

      const warmTreeLight = new THREE.PointLight(srgb('#ffcf9e'), 11.5, 32, 1.45);
      warmTreeLight.position.set(0, 5.5, 0);
      this.scene.add(warmTreeLight);

      this.lights = { ambLight, moonDir, warmTreeLight };
    }

    /* ------------------------------------------------------------------ *
     *  共享几何 / 贴图工具
     * ------------------------------------------------------------------ */
    createSoftGlowTexture(inner, mid, outer) {
      const size = 128;
      const c = document.createElement('canvas');
      c.width = c.height = size;
      const x = c.getContext('2d');
      const g = x.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
      g.addColorStop(0, inner);
      g.addColorStop(0.42, mid);
      g.addColorStop(1, outer);
      x.fillStyle = g;
      x.fillRect(0, 0, size, size);
      const tex = new THREE.CanvasTexture(c);
      tex.minFilter = THREE.LinearFilter;
      return tex;
    }

    // 经典心形曲线极坐标轮廓表：x = 16 sin³t，y = 13 cos t − 5 cos 2t − 2 cos 3t − cos 4t
    // 以形心为极点建立 R(θ) 查找表，既保留深凹的心顶与尖底，又能生成饱满的 3D 立体心形
    buildHeartProfile() {
      const bins = 720;
      const table = new Float32Array(bins);
      for (let i = 0; i < 6000; i++) {
        const t = (i / 6000) * TAU;
        const st = Math.sin(t);
        const hx = 16 * st * st * st;
        const hy = 13 * Math.cos(t) - 5 * Math.cos(2 * t) - 2 * Math.cos(3 * t) - Math.cos(4 * t);
        const nx = hx / 16, ny = (hy + 2.55) / 14.45;
        const a = Math.atan2(ny, nx);
        const bi = ((Math.floor((a + Math.PI) / TAU * bins) % bins) + bins) % bins;
        const r = Math.hypot(nx, ny);
        if (r > table[bi]) table[bi] = r;
      }
      for (let i = 0; i < bins; i++) {
        if (table[i] > 0) continue;
        for (let d = 1; d < bins; d++) {
          const a = table[(i + d) % bins], b = table[(i - d + bins) % bins];
          if (a > 0 || b > 0) { table[i] = a > 0 ? a : b; break; }
        }
      }
      this.heartProfile = table;
      this.heartBins = bins;
    }

    heartPolar(a) {
      const bins = this.heartBins, table = this.heartProfile;
      const f = ((((a + Math.PI) / TAU * bins) % bins) + bins) % bins;
      const i = Math.floor(f), j = (i + 1) % bins;
      return table[i] + (table[j] - table[i]) * (f - i);
    }

    // 3D 立体爱心采样：core 内核 / shell 表面（含高密度轮廓环）/ ring 双倾角星环（世界坐标，中心 (0, 6.4, 0)）
    sampleVolumetricHeartPoint(hMode) {
      const S = 4.1, T = 1.5;
      if (hMode === 'ring') {
        const a = Math.random() * TAU;
        const r = 4.95 + Math.random() * 0.85;
        const tilt = Math.random() < 0.5 ? 0.44 : -0.34;
        return {
          x: Math.cos(a) * r,
          y: 6.4 + Math.sin(a) * r * Math.sin(tilt) + (Math.random() - 0.5) * 0.2,
          z: Math.sin(a) * r * Math.cos(tilt)
        };
      }
      const a = Math.random() * TAU;
      const R = this.heartPolar(a);
      if (hMode === 'core') {
        const phi = Math.asin(Math.random() * 2 - 1);
        const k = 0.22 + 0.44 * Math.sqrt(Math.random());
        const rr = R * Math.cos(phi) * k;
        return { x: Math.cos(a) * rr * S, y: 6.4 + Math.sin(a) * rr * S, z: T * Math.sin(phi) * k };
      }
      // 表面：一部分粒子贴着轮廓边缘（φ≈0）让爱心轮廓清晰可见
      const edge = Math.random() < 0.2;
      const phi = edge ? (Math.random() - 0.5) * 0.24 : Math.asin(Math.random() * 2 - 1);
      const rr = R * Math.cos(phi);
      return {
        x: Math.cos(a) * rr * S,
        y: 6.4 + Math.sin(a) * rr * S,
        z: T * Math.sin(phi) * (0.85 + 0.15 * R)
      };
    }

    // 黄金角螺旋均匀铺满心形表面的外扩点（offset 为沿外法线方向的世界单位偏移，用于气球）
    sampleHeartSurfacePoint(offset, u, count) {
      const S = 4.1, T = 1.5;
      const a = u * count * 2.399963229728653;
      const phi = Math.asin(Math.max(-1, Math.min(1, 1 - 2 * (u + 0.5) / count)));
      const R = this.heartPolar(a);
      const cp = Math.cos(phi), sp = Math.sin(phi);
      const rr = R * cp * S, zz = T * sp * (0.85 + 0.15 * R);
      const nx = Math.cos(a) * cp, ny = Math.sin(a) * cp, nz = sp;
      return { x: Math.cos(a) * rr + nx * offset, y: 6.4 + Math.sin(a) * rr + ny * offset, z: zz + nz * offset };
    }

    // 与粒子星河同分布的随机取点（用于挂饰的星河形态）
    sampleGalaxyOrnamentPoint() {
      const roll = Math.random();
      if (roll < 0.52) {
        const bandU = (Math.random() - 0.5) * 92;
        const spread = (Math.random() - 0.5) * 15 * (0.45 + 0.55 * Math.random());
        const thick = (Math.random() - 0.5) * 8.0;
        const tilt = 0.42;
        return {
          x: bandU,
          y: 14.2 + Math.sin(bandU * 0.06) * 4.8 + spread * Math.sin(tilt) + thick,
          z: -8.0 + spread * Math.cos(tilt) + (Math.random() - 0.5) * 30
        };
      }
      if (roll < 0.82) {
        const arm = Math.floor(Math.random() * 5);
        const rad = 4.0 + Math.pow(Math.random(), 0.7) * 45.0;
        const spin = rad * 0.16 + (arm / 5) * TAU + (Math.random() - 0.5) * 0.65;
        return {
          x: Math.cos(spin) * rad,
          y: 8.5 + (Math.random() - 0.5) * (10.5 * (1.0 - rad / 58.0)) + rad * 0.18,
          z: Math.sin(spin) * rad
        };
      }
      const sr = 24 + Math.random() * 48;
      const st = Math.random() * TAU;
      const sp = Math.random() * Math.PI * 0.48;
      return {
        x: sr * Math.sin(sp) * Math.cos(st),
        y: 2.0 + sr * Math.cos(sp),
        z: sr * Math.sin(sp) * Math.sin(st)
      };
    }

    // 高光泽饱满圆气球几何体（优化分段与顶点数，降低 35% 几何压力同时保持圆润光泽）
    createBalloonGeometry() {
      const pts = [
        new THREE.Vector2(0.0, -1.16),
        new THREE.Vector2(0.11, -1.13),
        new THREE.Vector2(0.06, -0.95),
        new THREE.Vector2(0.34, -0.74),
        new THREE.Vector2(0.74, -0.26),
        new THREE.Vector2(0.92, 0.34),
        new THREE.Vector2(0.70, 0.78),
        new THREE.Vector2(0.36, 0.99),
        new THREE.Vector2(0.0, 1.05)
      ];
      const geo = new THREE.LatheGeometry(pts, 14);
      geo.computeVertexNormals();
      return geo;
    }

    // 高光泽立体铝膜心形气球几何体（精简倒角细分，大幅降低 65% 三角面数，圆润度不减）
    createFoilHeartBalloonGeometry() {
      const shape = new THREE.Shape();
      shape.moveTo(0, -0.58);
      shape.bezierCurveTo(0.06, -0.50, 0.68, -0.10, 0.68, 0.28);
      shape.bezierCurveTo(0.68, 0.62, 0.26, 0.74, 0.0, 0.38);
      shape.bezierCurveTo(-0.26, 0.74, -0.68, 0.62, -0.68, 0.28);
      shape.bezierCurveTo(-0.68, -0.10, -0.06, -0.50, 0, -0.58);

      const geo = new THREE.ExtrudeGeometry(shape, {
        depth: 0.14,
        bevelEnabled: true,
        bevelThickness: 0.15,
        bevelSize: 0.11,
        bevelSegments: 2,
        curveSegments: 8
      });
      geo.center();
      geo.computeVertexNormals();
      return geo;
    }

    // 写实多层螺旋卷瓣 3D 丝绒玫瑰几何体（4 层 22 片杯状外翻花瓣 + 烘焙花芯深浅丝绒立体阴影，仅 ~132 三角面）
    createRealisticRoseGeometry() {
      const positions = [];
      const colors = [];
      const indices = [];
      let vOffset = 0;

      const tiers = [
        { count: 4, r: 0.055, h: 0.23, tilt: 0.14, w: 0.095, curl: -0.015, shadeBase: 0.36, shadeTip: 0.68 },
        { count: 5, r: 0.115, h: 0.28, tilt: 0.38, w: 0.145, curl: 0.025, shadeBase: 0.48, shadeTip: 0.86 },
        { count: 6, r: 0.175, h: 0.31, tilt: 0.70, w: 0.195, curl: 0.055, shadeBase: 0.58, shadeTip: 0.98 },
        { count: 7, r: 0.235, h: 0.29, tilt: 1.06, w: 0.235, curl: 0.088, shadeBase: 0.66, shadeTip: 1.08 }
      ];

      for (let tIdx = 0; tIdx < tiers.length; tIdx++) {
        const t = tiers[tIdx];
        for (let p = 0; p < t.count; p++) {
          const ang = (p / t.count) * Math.PI * 2 + tIdx * 0.68;
          const ca = Math.cos(ang);
          const sa = Math.sin(ang);
          const sinT = Math.sin(t.tilt);
          const cosT = Math.cos(t.tilt);

          // 7 顶点自然杯状卷边花瓣：根部收拢、中腹外鼓、瓣缘优雅外翻
          const localPts = [
            { lx: 0.0, ly: 0.0, lz: t.r * 0.45, s: t.shadeBase },
            { lx: -t.w * 0.78, ly: t.h * 0.50 * cosT, lz: t.r + sinT * t.h * 0.44, s: (t.shadeBase + t.shadeTip) * 0.5 },
            { lx: 0.0, ly: t.h * 0.56 * cosT, lz: t.r + sinT * t.h * 0.58 + 0.035, s: t.shadeTip * 0.88 },
            { lx: t.w * 0.78, ly: t.h * 0.50 * cosT, lz: t.r + sinT * t.h * 0.44, s: (t.shadeBase + t.shadeTip) * 0.5 },
            { lx: -t.w * 0.52, ly: t.h * 0.94 * cosT - t.curl * 0.45, lz: t.r + sinT * t.h * 0.98 + t.curl, s: t.shadeTip },
            { lx: 0.0, ly: t.h * 1.02 * cosT - t.curl * 0.65, lz: t.r + sinT * t.h * 1.06 + t.curl * 1.35, s: t.shadeTip * 1.04 },
            { lx: t.w * 0.52, ly: t.h * 0.94 * cosT - t.curl * 0.45, lz: t.r + sinT * t.h * 0.98 + t.curl, s: t.shadeTip }
          ];

          for (const pt of localPts) {
            const wx = pt.lx * ca + pt.lz * sa;
            const wy = pt.ly;
            const wz = -pt.lx * sa + pt.lz * ca;
            positions.push(wx, wy, wz);
            colors.push(pt.s, pt.s, pt.s);
          }

          indices.push(
            vOffset + 0, vOffset + 1, vOffset + 2,
            vOffset + 0, vOffset + 2, vOffset + 3,
            vOffset + 1, vOffset + 4, vOffset + 2,
            vOffset + 2, vOffset + 4, vOffset + 5,
            vOffset + 2, vOffset + 5, vOffset + 6,
            vOffset + 2, vOffset + 6, vOffset + 3
          );
          vOffset += 7;
        }
      }

      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
      geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
      geo.setIndex(indices);
      geo.computeVertexNormals();
      return geo;
    }

    // 写实玫瑰三出复叶几何体（单簇仅 12 三角面，供灌木与攀援拱门批量实例化）
    createCompoundRoseLeafGeometry() {
      const positions = [];
      const indices = [];
      let vOff = 0;

      const leaflets = [
        { ox: 0, oy: 0.02, oz: 0.24, rotY: 0, tilt: 0.22, sx: 0.11, sz: 0.22 },
        { ox: -0.12, oy: 0.0, oz: 0.12, rotY: -0.78, tilt: 0.26, sx: 0.085, sz: 0.16 },
        { ox: 0.12, oy: 0.0, oz: 0.12, rotY: 0.78, tilt: 0.26, sx: 0.085, sz: 0.16 }
      ];

      for (const lf of leaflets) {
        const c = Math.cos(lf.rotY);
        const s = Math.sin(lf.rotY);
        const pts = [
          [0, 0, 0],
          [-lf.sx, 0.02, lf.sz * 0.48],
          [0, 0.04, lf.sz * 0.54],
          [lf.sx, 0.02, lf.sz * 0.48],
          [0, -lf.tilt * 0.15, lf.sz]
        ];
        for (const [lx, ly, lz] of pts) {
          positions.push(
            lf.ox + lx * c + lz * s,
            lf.oy + ly,
            lf.oz - lx * s + lz * c
          );
        }
        indices.push(
          vOff + 0, vOff + 1, vOff + 2,
          vOff + 0, vOff + 2, vOff + 3,
          vOff + 1, vOff + 4, vOff + 2,
          vOff + 2, vOff + 4, vOff + 3
        );
        vOff += 5;
      }

      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
      geo.setIndex(indices);
      geo.computeVertexNormals();
      return geo;
    }

    /* ------------------------------------------------------------------ *
     *  1. 浪漫天穹与明月
     * ------------------------------------------------------------------ */
    buildRomanticSkyDomeAndMoon() {
      const t = this.currentTheme;
      this.skyUniforms = {
        uTime: { value: 0 },
        uTop: { value: t.skyTop.clone() },
        uMid: { value: t.skyMid.clone() },
        uHorizon: { value: t.skyHorizon.clone() },
        uGlow: { value: t.glow.clone() }
      };

      const geo = new THREE.SphereGeometry(190, 48, 32);
      const mat = new THREE.ShaderMaterial({
        side: THREE.BackSide,
        depthWrite: false,
        uniforms: this.skyUniforms,
        vertexShader: `
          varying vec3 vDir;
          void main() {
            vDir = normalize(position);
            gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
          }
        `,
        fragmentShader: `
          uniform float uTime;
          uniform vec3 uTop, uMid, uHorizon, uGlow;
          varying vec3 vDir;
          float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123); }
          float noise(vec2 p) {
            vec2 i = floor(p), f = fract(p);
            vec2 u = f * f * (3.0 - 2.0 * f);
            return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), u.x), mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), u.x), u.y);
          }
          void main() {
            vec3 dir = normalize(vDir);
            float h = clamp(dir.y, 0.0, 1.0);
            vec3 col = mix(uHorizon, uMid, smoothstep(0.0, 0.30, h));
            col = mix(col, uTop, smoothstep(0.26, 0.86, h));
            float ang = atan(dir.z, dir.x);
            float band = noise(vec2(ang * 2.2 + uTime * 0.012, h * 5.0 - uTime * 0.018));
            float band2 = noise(vec2(ang * 4.6 - uTime * 0.02, h * 9.0 + 4.0));
            float veil = smoothstep(0.42, 0.92, band * 0.65 + band2 * 0.45) * smoothstep(0.02, 0.2, h) * (1.0 - smoothstep(0.4, 0.78, h));
            col += uGlow * veil * 0.085;
            col += uGlow * exp(-h * 10.0) * 0.05;
            vec2 sg = vec2(ang * 70.0, h * 150.0);
            vec2 sp = floor(sg);
            vec2 sf = fract(sg) - 0.5;
            vec2 so = vec2(hash(sp + 1.7), hash(sp + 5.3)) - 0.5;
            // 星点收敛为柔和小圆点，避免整格亮起形成方块
            float star = step(0.9968, hash(sp)) * smoothstep(0.20, 0.02, length((sf - so * 0.6) * vec2(2.1, 1.0)));
            star *= 0.5 + 0.5 * sin(uTime * 1.4 + hash(sp + 3.1) * 40.0);
            col += vec3(0.9, 0.86, 1.0) * star * smoothstep(0.12, 0.4, h) * 0.7;
            gl_FragColor = vec4(col, 1.0);
          }
        `
      });
      this.skyDome = new THREE.Mesh(geo, mat);
      this.skyDome.renderOrder = -20;
      this.scene.add(this.skyDome);

      // 明月与月晕
      this.moonGroup = new THREE.Group();
      this.moonGroup.position.set(-27, 31, -62);
      const moonMat = new THREE.MeshBasicMaterial({ color: t.moon.clone(), fog: false });
      this.moon = new THREE.Mesh(new THREE.SphereGeometry(3.4, 24, 18), moonMat);
      this.moonGroup.add(this.moon);
      const haloMat = new THREE.SpriteMaterial({
        map: this.createSoftGlowTexture('rgba(255,240,248,0.85)', 'rgba(255,190,225,0.30)', 'rgba(255,150,210,0)'),
        transparent: true, opacity: 0.62, blending: THREE.AdditiveBlending, depthWrite: false, fog: false
      });
      const halo = new THREE.Sprite(haloMat);
      halo.scale.set(28, 28, 1);
      halo.position.z = -1;
      this.moonGroup.add(halo);
      this.moonHaloMat = haloMat;
      this.scene.add(this.moonGroup);
    }

    /* ------------------------------------------------------------------ *
     *  2. 繁星与流星
     * ------------------------------------------------------------------ */
    buildStarfieldAndMeteors() {
      const compact = window.innerWidth < 768;
      const count = compact ? 900 : 1600;
      const pos = new Float32Array(count * 3);
      const size = new Float32Array(count);
      const phase = new Float32Array(count);
      const tone = new Float32Array(count);
      for (let i = 0; i < count; i++) {
        const az = Math.random() * TAU;
        const el = Math.asin(Math.random() * 0.95 + 0.03);
        const r = 112 + Math.random() * 56;
        pos[i * 3] = Math.cos(el) * Math.cos(az) * r;
        pos[i * 3 + 1] = Math.sin(el) * r * 0.92 + 4;
        pos[i * 3 + 2] = Math.cos(el) * Math.sin(az) * r;
        size[i] = 0.9 + Math.pow(Math.random(), 3) * 3.4;
        phase[i] = Math.random() * TAU;
        tone[i] = Math.random();
      }
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
      geo.setAttribute('aSize', new THREE.BufferAttribute(size, 1));
      geo.setAttribute('aPhase', new THREE.BufferAttribute(phase, 1));
      geo.setAttribute('aTone', new THREE.BufferAttribute(tone, 1));

      this.starfieldUniforms = {
        uTime: { value: 0 },
        uPixelRatio: { value: this.drs.currentDpr },
        uColorA: { value: this.currentTheme.starA.clone() },
        uColorB: { value: this.currentTheme.starB.clone() }
      };
      const mat = new THREE.ShaderMaterial({
        uniforms: this.starfieldUniforms,
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        vertexShader: `
          attribute float aSize, aPhase, aTone;
          uniform float uTime, uPixelRatio;
          varying float vAlpha, vTone;
          void main() {
            vec4 mv = modelViewMatrix * vec4(position, 1.0);
            gl_Position = projectionMatrix * mv;
            float tw = 0.55 + 0.45 * sin(uTime * (1.1 + aTone * 1.8) + aPhase * 5.0);
            gl_PointSize = clamp(aSize * uPixelRatio * (1.6 + tw * 0.9), 1.0, 7.0);
            vAlpha = 0.35 + 0.65 * tw;
            vTone = aTone;
          }
        `,
        fragmentShader: `
          uniform vec3 uColorA, uColorB;
          varying float vAlpha, vTone;
          void main() {
            float d = length(gl_PointCoord - 0.5);
            if (d > 0.5) discard;
            float core = pow(max(0.0001, 1.0 - d * 2.0), 2.4);
            gl_FragColor = vec4(mix(uColorA, uColorB, vTone) * (0.8 + core * 0.6), core * vAlpha);
          }
        `
      });
      const pts = new THREE.Points(geo, mat);
      pts.frustumCulled = false;
      pts.renderOrder = -15;
      this.scene.add(pts);

      // 流星拖尾
      const trail = document.createElement('canvas');
      trail.width = 64; trail.height = 256;
      const tx = trail.getContext('2d');
      const lg = tx.createLinearGradient(0, 0, 0, 256);
      lg.addColorStop(0, 'rgba(255,255,255,0)');
      lg.addColorStop(0.72, 'rgba(255,230,245,0.32)');
      lg.addColorStop(0.94, 'rgba(255,250,255,0.95)');
      lg.addColorStop(1, 'rgba(255,255,255,0)');
      tx.fillStyle = lg; tx.fillRect(0, 0, 64, 256);
      const hd = tx.createRadialGradient(32, 236, 0, 32, 236, 22);
      hd.addColorStop(0, 'rgba(255,255,255,0.95)'); hd.addColorStop(1, 'rgba(255,220,240,0)');
      tx.fillStyle = hd; tx.fillRect(0, 0, 64, 256);
      const trailTex = new THREE.CanvasTexture(trail);

      this.meteors = [];
      const dirs = [
        new THREE.Vector3(-1, -0.42, 0).normalize(),
        new THREE.Vector3(-0.82, -0.55, 0.08).normalize(),
        new THREE.Vector3(0.9, -0.36, -0.08).normalize()
      ];
      for (let i = 0; i < 3; i++) {
        const mMat = new THREE.MeshBasicMaterial({
          map: trailTex, transparent: true, opacity: 0, blending: THREE.AdditiveBlending,
          depthWrite: false, side: THREE.DoubleSide, fog: false, color: srgb('#ffe9f4')
        });
        const mesh = new THREE.Mesh(new THREE.PlaneGeometry(0.6, 14), mMat);
        mesh.frustumCulled = false;
        mesh.renderOrder = -12;
        mesh.visible = false;
        this.scene.add(mesh);
        this.meteors.push({
          mesh, mat: mMat, dir: dirs[i], period: 6.2 + i * 3.1, life: 1.05,
          offset: i * 3.4 + Math.random() * 2.5, speed: 40,
          start: new THREE.Vector3(-16 + i * 18, 36 + i * 3, -44 - i * 9)
        });
      }
    }

    /* ------------------------------------------------------------------ *
     *  3. 流动多层极光穹顶
     * ------------------------------------------------------------------ */
    buildAuroraDome() {
      this.auroraUniforms = {
        uTime: { value: 0 },
        uColorA: { value: this.currentTheme.auroraA.clone() },
        uColorB: { value: this.currentTheme.auroraB.clone() },
        uOpacity: { value: 1.25 }
      };

      const geo = new THREE.CylinderGeometry(58, 66, 28, 72, 12, true);
      const mat = new THREE.ShaderMaterial({
        side: THREE.BackSide,
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        uniforms: this.auroraUniforms,
        vertexShader: `
          varying vec2 vUv;
          void main() {
            vUv = uv;
            gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
          }
        `,
        fragmentShader: `
          uniform float uTime;
          uniform vec3 uColorA;
          uniform vec3 uColorB;
          uniform float uOpacity;
          varying vec2 vUv;
          void main() {
            float a = vUv.x * 6.2831853;
            float wave1 = sin(a * 4.0 + uTime * 0.28) * 0.5 + 0.5;
            float wave2 = sin(a * 7.0 - uTime * 0.22 + vUv.y * 2.8) * 0.5 + 0.5;
            float wave3 = sin(a * 11.0 + uTime * 0.34 - vUv.y * 3.6) * 0.5 + 0.5;
            float rays = 0.5 + 0.5 * sin(a * 46.0 + sin(a * 7.0 + uTime * 0.21) * 2.4 + vUv.y * 6.0);
            float curtain = pow(max(0.0001, wave1 * 0.5 + wave2 * 0.35 + wave3 * 0.15), 2.1);
            curtain *= 0.72 + 0.28 * rays;
            // 亮带抬升到山脊以上，让极光光幕在远山上方清晰垂落
            float vertFade = smoothstep(0.0, 0.22, vUv.y) * smoothstep(1.0, 0.66, vUv.y);
            vec3 col = mix(uColorA, uColorB, sin(a * 2.0 + uTime * 0.16 + vUv.y) * 0.5 + 0.5);
            float alpha = curtain * vertFade * uOpacity * 0.62;
            gl_FragColor = vec4(col, alpha);
          }
        `
      });

      this.auroraMesh = new THREE.Mesh(geo, mat);
      this.auroraMesh.position.y = 18.8;
      this.auroraMesh.renderOrder = -14;
      this.scene.add(this.auroraMesh);
    }

    /* ------------------------------------------------------------------ *
     *  4. 镜面冰湖 + 环湖远山 + 写实多层丝绒 3D 玫瑰园 + 童话木屋与复古路灯
     * ------------------------------------------------------------------ */
    buildMirrorIceLakeAndFairyVillage() {
      // A. 镜面冰湖水波纹与星光霜晶着色器
      this.lakeRippleUniforms = {
        uTime: { value: 0 },
        uGlowColor: { value: this.currentTheme.lakeGlow.clone().multiplyScalar(0.45) },
        uHeartPulse: { value: 0 }
      };

      const lakeGeo = new THREE.CircleGeometry(46, 72);
      lakeGeo.rotateX(-Math.PI / 2);
      const lakeMat = new THREE.ShaderMaterial({
        uniforms: this.lakeRippleUniforms,
        transparent: true,
        depthWrite: false,
        vertexShader: `
          varying vec3 vPos;
          void main() {
            vPos = position;
            gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
          }
        `,
        fragmentShader: `
          uniform float uTime;
          uniform vec3 uGlowColor;
          uniform float uHeartPulse;
          varying vec3 vPos;
          void main() {
            float dist = length(vPos.xz);
            vec3 baseIce = mix(vec3(0.072, 0.044, 0.112), vec3(0.028, 0.020, 0.056), smoothstep(0.0, 32.0, dist));
            float ripple1 = sin(dist * 1.45 - uTime * 1.55) * 0.5 + 0.5;
            float ripple2 = sin(dist * 2.90 - uTime * 2.25 + atan(vPos.z, vPos.x) * 2.0) * 0.5 + 0.5;
            float ring = (pow(max(0.0001, ripple1), 7.5) * 0.72 + pow(max(0.0001, ripple2), 11.0) * 0.28)
              * smoothstep(28.0, 1.2, dist) * (0.26 + uHeartPulse * 0.34);
            float centerWarm = exp(-dist * 0.11) * (0.28 + uHeartPulse * 0.22);
            float frost = pow(max(0.0001, sin(vPos.x * 7.3 + vPos.z * 6.1) * cos(vPos.z * 8.4 - vPos.x * 5.2 + uTime * 0.8)), 10.0);
            vec3 col = baseIce + uGlowColor * (ring + centerWarm) + vec3(1.0, 0.92, 0.96) * frost * 0.18 * smoothstep(26.0, 3.0, dist);
            float edgeFade = smoothstep(46.0, 26.0, dist);
            gl_FragColor = vec4(col * edgeFade, 1.0);
          }
        `
      });
      const lakeMesh = new THREE.Mesh(lakeGeo, lakeMat);
      lakeMesh.position.y = -0.02;
      lakeMesh.renderOrder = -10;
      this.scene.add(lakeMesh);

      // B. 环湖远山 + 雪原 + 童话木屋与复古路灯
      // 雪原：湖面之外的深紫夜色雪地
      const fieldGeo = new THREE.RingGeometry(40, 200, 64);
      fieldGeo.rotateX(-Math.PI / 2);
      const fieldMat = new THREE.MeshBasicMaterial({ color: srgb('#150e28'), fog: true });
      const field = new THREE.Mesh(fieldGeo, fieldMat);
      field.position.y = -0.09;
      field.renderOrder = -11;
      this.scene.add(field);

      // 环湖远山（低多边形雪峰，烘焙归一化高度属性）
      this.mountainUniforms = {
        uTime: { value: 0 },
        uBase: { value: this.currentTheme.mountainBase.clone() },
        uSnow: { value: this.currentTheme.mountainSnow.clone() },
        uGlow: { value: this.currentTheme.auroraB.clone() }
      };
      {
        const pos = [], hAttr = [], angAttr = [];
        const addPeak = (angle, radius, height, base, seg) => {
          const g = new THREE.ConeGeometry(base, height, seg, 1);
          g.translate(0, height / 2, 0);
          g.rotateY(Math.random() * TAU);
          const p = g.attributes.position;
          const cx = Math.cos(angle) * radius, cz = Math.sin(angle) * radius;
          const idx = g.index;
          const count = idx ? idx.count : p.count;
          for (let i = 0; i < count; i++) {
            const vi = idx ? idx.getX(i) : i;
            const x = p.getX(vi), y = p.getY(vi), z = p.getZ(vi);
            pos.push(cx + x, y - 0.4, cz + z);
            hAttr.push(Math.max(0, Math.min(1, y / height)));
            angAttr.push(Math.atan2(cz + z, cx + x));
          }
        };
        for (let i = 0; i < 22; i++) {
          const a = (i / 22) * TAU + (Math.random() - 0.5) * 0.12;
          addPeak(a, 64 + Math.random() * 14, 8 + Math.random() * 7, 10 + Math.random() * 5, 7);
        }
        for (let i = 0; i < 16; i++) {
          const a = (i / 16) * TAU + 0.2 + (Math.random() - 0.5) * 0.16;
          addPeak(a, 48 + Math.random() * 8, 3.6 + Math.random() * 3.6, 6.5 + Math.random() * 3, 6);
        }
        const mg = new THREE.BufferGeometry();
        mg.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
        mg.setAttribute('aH', new THREE.Float32BufferAttribute(hAttr, 1));
        mg.setAttribute('aAng', new THREE.Float32BufferAttribute(angAttr, 1));
        const mm = new THREE.ShaderMaterial({
          uniforms: this.mountainUniforms,
          vertexShader: `
            attribute float aH, aAng;
            varying float vH, vAng;
            void main() {
              vH = aH; vAng = aAng;
              gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
            }
          `,
          fragmentShader: `
            uniform vec3 uBase, uSnow, uGlow;
            varying float vH, vAng;
            float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123); }
            float noise(vec2 p) {
              vec2 i = floor(p), f = fract(p);
              vec2 u = f * f * (3.0 - 2.0 * f);
              return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), u.x), mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), u.x), u.y);
            }
            void main() {
              float n = noise(vec2(vAng * 14.0, vH * 7.0));
              vec3 col = mix(uBase, uBase * 1.5 + uGlow * 0.012, vH);
              float snow = smoothstep(0.56, 0.9, vH + (n - 0.5) * 0.38);
              col = mix(col, uSnow * 0.5, snow * 0.8);
              col += uGlow * (1.0 - vH) * 0.02;
              gl_FragColor = vec4(col, 1.0);
            }
          `
        });
        const mountains = new THREE.Mesh(mg, mm);
        mountains.frustumCulled = false;
        this.scene.add(mountains);
      }

      // 童话木屋：暖窗与檐下微光
      {
        const village = new THREE.Group();
        const wallA = new THREE.MeshStandardMaterial({ color: srgb('#4a2c40'), roughness: 0.84, metalness: 0.04 });
        const wallB = new THREE.MeshStandardMaterial({ color: srgb('#3a2a54'), roughness: 0.86, metalness: 0.04 });
        const roofM = new THREE.MeshStandardMaterial({ color: srgb('#7c2638'), roughness: 0.58, metalness: 0.12 });
        const snowM = new THREE.MeshStandardMaterial({ color: srgb('#e6e2f6'), roughness: 0.82, metalness: 0.02 });
        const winM = new THREE.MeshBasicMaterial({ color: srgb('#ffd88a'), fog: false });
        const bodyGeo = new THREE.BoxGeometry(1.9, 1.6, 1.6);
        const roofGeo = new THREE.ConeGeometry(1.62, 1.15, 4);
        const capGeo = new THREE.ConeGeometry(1.2, 0.5, 4);
        const winGeo = new THREE.PlaneGeometry(0.42, 0.5);
        const glowTex = this.createSoftGlowTexture('rgba(255,214,140,0.8)', 'rgba(255,160,110,0.28)', 'rgba(255,120,90,0)');
        for (let i = 0; i < 13; i++) {
          const a = Math.PI * (1.03 + (i / 12) * 0.94) + (Math.random() - 0.5) * 0.06;
          const r = 31 + Math.random() * 8;
          const house = new THREE.Group();
          const s = 0.82 + Math.random() * 0.5;
          const body = new THREE.Mesh(bodyGeo, i % 2 ? wallA : wallB);
          body.position.y = 0.8 * s;
          body.scale.setScalar(s);
          house.add(body);
          const roof = new THREE.Mesh(roofGeo, roofM);
          roof.position.y = 2.2 * s;
          roof.rotation.y = Math.PI / 4;
          roof.scale.setScalar(s);
          house.add(roof);
          const cap = new THREE.Mesh(capGeo, snowM);
          cap.position.y = 2.42 * s;
          cap.rotation.y = Math.PI / 4;
          cap.scale.setScalar(s);
          house.add(cap);
          for (const wx of [-0.42, 0.42]) {
            const win = new THREE.Mesh(winGeo, winM);
            win.position.set(wx * s, 0.86 * s, 0.81 * s);
            win.scale.setScalar(s);
            house.add(win);
          }
          const halo = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex, transparent: true, opacity: 0.55, blending: THREE.AdditiveBlending, depthWrite: false, fog: false }));
          halo.scale.set(4.6 * s, 4.2 * s, 1);
          halo.position.set(0, 1.0 * s, 0.9 * s);
          house.add(halo);
          house.position.set(Math.cos(a) * r, 0, Math.sin(a) * r);
          house.lookAt(0, 0, 0);
          village.add(house);
        }
        this.scene.add(village);
      }

      // 复古路灯：灯杆 + 暖光灯球 + 光晕点云
      {
        const lampCount = 22;
        const poleGeo = new THREE.CylinderGeometry(0.045, 0.062, 2.7, 6);
        const poleMat = new THREE.MeshStandardMaterial({ color: srgb('#2a2233'), roughness: 0.5, metalness: 0.6 });
        const poleInst = new THREE.InstancedMesh(poleGeo, poleMat, lampCount);
        const orbGeo = new THREE.SphereGeometry(0.17, 10, 8);
        const orbMat = new THREE.MeshBasicMaterial({ color: srgb('#ffdca6'), fog: false });
        const orbInst = new THREE.InstancedMesh(orbGeo, orbMat, lampCount);
        const gPos = new Float32Array(lampCount * 3), gPhase = new Float32Array(lampCount);
        const dummy = new THREE.Object3D();
        for (let i = 0; i < lampCount; i++) {
          const a = Math.PI * (1.0 + (i / (lampCount - 1)) * 1.0) + (Math.random() - 0.5) * 0.05;
          const r = 26.4 + (i % 2) * 1.3 + Math.random() * 0.3;
          const x = Math.cos(a) * r, z = Math.sin(a) * r;
          dummy.position.set(x, 1.35, z); dummy.updateMatrix(); poleInst.setMatrixAt(i, dummy.matrix);
          dummy.position.set(x, 2.78, z); dummy.updateMatrix(); orbInst.setMatrixAt(i, dummy.matrix);
          gPos[i * 3] = x; gPos[i * 3 + 1] = 2.78; gPos[i * 3 + 2] = z;
          gPhase[i] = Math.random() * TAU;
        }
        poleInst.instanceMatrix.needsUpdate = true;
        orbInst.instanceMatrix.needsUpdate = true;
        const gg = new THREE.BufferGeometry();
        gg.setAttribute('position', new THREE.BufferAttribute(gPos, 3));
        gg.setAttribute('aPhase', new THREE.BufferAttribute(gPhase, 1));
        this.lampGlowUniforms = { uTime: { value: 0 }, uPixelRatio: { value: this.drs.currentDpr }, uColor: { value: srgb('#ffcf8f') } };
        const gm = new THREE.ShaderMaterial({
          uniforms: this.lampGlowUniforms,
          transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
          vertexShader: `
            attribute float aPhase;
            uniform float uTime, uPixelRatio;
            varying float vFlick;
            void main() {
              vec4 mv = modelViewMatrix * vec4(position, 1.0);
              gl_Position = projectionMatrix * mv;
              vFlick = 0.72 + 0.28 * sin(uTime * 1.9 + aPhase * 4.0);
              gl_PointSize = clamp(42.0 * uPixelRatio * (12.0 / max(-mv.z, 1.0)), 2.0, 64.0);
            }
          `,
          fragmentShader: `
            uniform vec3 uColor;
            varying float vFlick;
            void main() {
              float d = length(gl_PointCoord - 0.5);
              if (d > 0.5) discard;
              float g = pow(max(0.0001, 1.0 - d * 2.0), 2.2);
              gl_FragColor = vec4(uColor, g * vFlick * 0.62);
            }
          `
        });
        const glowPts = new THREE.Points(gg, gm);
        glowPts.frustumCulled = false;
        this.scene.add(poleInst, orbInst, glowPts);
      }

      // C. 环湖真实 3D 冬夜丝绒玫瑰园（还原写实玫瑰花丛与攀援拱门，全实例化合批保证满帧！）
      const archMat = new THREE.MeshStandardMaterial({
        color: srgb('#d9b672'),
        metalness: 0.82,
        roughness: 0.26
      });
      const stoneMat = new THREE.MeshStandardMaterial({
        color: srgb('#3b2c40'),
        roughness: 0.86,
        metalness: 0.08
      });

      const planterRing = new THREE.Mesh(new THREE.TorusGeometry(18.6, 0.24, 8, 72), stoneMat);
      planterRing.rotation.x = Math.PI / 2;
      planterRing.position.y = 0.14;
      this.scene.add(planterRing);

      const dummy = new THREE.Object3D();

      // 48 根围栏鎏金小立柱（1 Draw Call）
      const postGeo = new THREE.CylinderGeometry(0.045, 0.055, 0.92, 6);
      const postInst = new THREE.InstancedMesh(postGeo, archMat, 48);
      for (let i = 0; i < 48; i++) {
        const a = (i / 48) * Math.PI * 2;
        dummy.position.set(Math.cos(a) * 18.6, 0.46, Math.sin(a) * 18.6);
        dummy.rotation.set(0, -a, 0);
        dummy.scale.setScalar(1);
        dummy.updateMatrix();
        postInst.setMatrixAt(i, dummy.matrix);
      }
      postInst.instanceMatrix.needsUpdate = true;
      this.scene.add(postInst);

      // 12 座巴黎冬日鎏金铁艺攀援玫瑰拱门（2 Draw Calls）
      const archRadius = 19.6;
      const archCount = 12;
      const archPillarGeo = new THREE.CylinderGeometry(0.055, 0.065, 2.7, 6);
      const archTopGeo = new THREE.TorusGeometry(1.15, 0.055, 6, 18, Math.PI);
      const archPillarInst = new THREE.InstancedMesh(archPillarGeo, archMat, archCount * 2);
      const archTopInst = new THREE.InstancedMesh(archTopGeo, archMat, archCount);
      const climbingRoseCoords = [];
      const leafSprigTransforms = [];
      const tmpFrame = new THREE.Object3D();

      for (let i = 0; i < archCount; i++) {
        const ang = (i / archCount) * Math.PI * 2 + 0.15;
        tmpFrame.position.set(Math.cos(ang) * archRadius, 0, Math.sin(ang) * archRadius);
        tmpFrame.rotation.set(0, -ang + Math.PI * 0.5, 0);
        tmpFrame.scale.setScalar(1);
        tmpFrame.updateMatrix();

        const localL = new THREE.Vector3(-1.15, 1.35, 0).applyMatrix4(tmpFrame.matrix);
        dummy.position.copy(localL);
        dummy.rotation.copy(tmpFrame.rotation);
        dummy.scale.setScalar(1);
        dummy.updateMatrix();
        archPillarInst.setMatrixAt(i * 2, dummy.matrix);

        const localR = new THREE.Vector3(1.15, 1.35, 0).applyMatrix4(tmpFrame.matrix);
        dummy.position.copy(localR);
        dummy.updateMatrix();
        archPillarInst.setMatrixAt(i * 2 + 1, dummy.matrix);

        const localTop = new THREE.Vector3(0, 2.7, 0).applyMatrix4(tmpFrame.matrix);
        dummy.position.copy(localTop);
        dummy.updateMatrix();
        archTopInst.setMatrixAt(i, dummy.matrix);

        for (let k = 0; k < 14; k++) {
          const u = k / 13;
          let lx, ly;
          if (u < 0.28) {
            lx = -1.15;
            ly = 0.68 + (u / 0.28) * 1.98;
          } else if (u > 0.72) {
            lx = 1.15;
            ly = 2.66 - ((u - 0.72) / 0.28) * 1.98;
          } else {
            const aa = ((u - 0.28) / 0.44) * Math.PI;
            lx = -Math.cos(aa) * 1.18;
            ly = 2.7 + Math.sin(aa) * 1.18;
          }
          const wp = new THREE.Vector3(lx, ly, (Math.random() - 0.5) * 0.28).applyMatrix4(tmpFrame.matrix);
          climbingRoseCoords.push({ pos: wp, scale: 0.62 + Math.random() * 0.26 });

          // 沿铁艺拱门攀援的写实三出玫瑰绿叶
          for (let lf = 0; lf < 2; lf++) {
            const lwp = wp.clone().add(new THREE.Vector3(
              (Math.random() - 0.5) * 0.34,
              (Math.random() - 0.5) * 0.26,
              (Math.random() - 0.5) * 0.34
            ));
            leafSprigTransforms.push({
              pos: lwp,
              rot: new THREE.Euler((Math.random() - 0.5) * 0.8, Math.random() * Math.PI * 2, (Math.random() - 0.5) * 0.8),
              scale: 0.9 + Math.random() * 0.55
            });
          }
        }
      }
      archPillarInst.instanceMatrix.needsUpdate = true;
      archTopInst.instanceMatrix.needsUpdate = true;
      this.scene.add(archPillarInst, archTopInst);

      // 88 丛立体写实玫瑰灌木 + 环簇盛放的 640+ 朵写实多层卷瓣丝绒玫瑰 + 三出绿叶（仅 3 Draw Calls）
      const bushCount = 88;
      const bushGeo = new THREE.IcosahedronGeometry(0.76, 1);
      const bPosAttr = bushGeo.attributes.position;
      for (let i = 0; i < bPosAttr.count; i++) {
        const bx = bPosAttr.getX(i);
        const by = bPosAttr.getY(i);
        const bz = bPosAttr.getZ(i);
        const bump = 0.86 + 0.22 * Math.sin(bx * 5.2 + bz * 4.1) * Math.cos(by * 4.7);
        bPosAttr.setXYZ(i, bx * bump * 1.12, Math.max(-0.42, by * bump * 0.85), bz * bump * 1.12);
      }
      bushGeo.computeVertexNormals();
      const bushMat = new THREE.MeshStandardMaterial({
        color: srgb('#163c31'),
        roughness: 0.84,
        metalness: 0.06
      });
      const bushInst = new THREE.InstancedMesh(bushGeo, bushMat, bushCount);

      const bushRoseCoords = [];
      for (let i = 0; i < bushCount; i++) {
        const ang = (i / bushCount) * Math.PI * 2 + (Math.random() - 0.5) * 0.06;
        const ringTier = i % 3;
        const r = 19.2 + ringTier * 2.15 + Math.random() * 1.15;
        const sx = 0.88 + Math.random() * 0.52;
        const sy = 0.72 + Math.random() * 0.48;
        const sz = 0.88 + Math.random() * 0.52;
        const bx = Math.cos(ang) * r;
        const bz = Math.sin(ang) * r;
        const by = sy * 0.44;

        dummy.position.set(bx, by, bz);
        dummy.rotation.set(0, Math.random() * Math.PI * 2, 0);
        dummy.scale.set(sx, sy, sz);
        dummy.updateMatrix();
        bushInst.setMatrixAt(i, dummy.matrix);

        // 每丛灌木表面自然绽放 5~6 朵立体玫瑰，花朵朝外舒展
        const flowersPerBush = (i % 2 === 0) ? 6 : 5;
        for (let f = 0; f < flowersPerBush; f++) {
          const fa = (f / flowersPerBush) * Math.PI * 2 + Math.random() * 0.7;
          const elev = 0.25 + Math.random() * 0.82;
          const radX = Math.cos(fa) * Math.cos(elev) * sx * 0.76;
          const radY = Math.sin(elev) * sy * 0.68;
          const radZ = Math.sin(fa) * Math.cos(elev) * sz * 0.76;
          const wp = new THREE.Vector3(bx + radX, Math.max(0.28, by + radY), bz + radZ);
          bushRoseCoords.push({
            pos: wp,
            rot: new THREE.Euler((Math.random() - 0.5) * 0.55, fa + Math.PI * 0.5, (Math.random() - 0.5) * 0.55),
            scale: 0.68 + Math.random() * 0.42
          });
        }

        // 每丛灌木点缀 4 簇写实三出绿叶
        for (let l = 0; l < 4; l++) {
          const la = Math.random() * Math.PI * 2;
          const le = 0.15 + Math.random() * 0.75;
          leafSprigTransforms.push({
            pos: new THREE.Vector3(
              bx + Math.cos(la) * Math.cos(le) * sx * 0.82,
              Math.max(0.22, by + Math.sin(le) * sy * 0.65),
              bz + Math.sin(la) * Math.cos(le) * sz * 0.82
            ),
            rot: new THREE.Euler((Math.random() - 0.5) * 0.7, la, (Math.random() - 0.5) * 0.7),
            scale: 1.05 + Math.random() * 0.55
          });
        }
      }
      bushInst.instanceMatrix.needsUpdate = true;
      this.scene.add(bushInst);

      // 写实三出绿叶合批 InstancedMesh
      const leafGeo = this.createCompoundRoseLeafGeometry();
      const leafMat = new THREE.MeshStandardMaterial({
        color: srgb('#225847'),
        roughness: 0.62,
        metalness: 0.08,
        side: THREE.DoubleSide
      });
      const leafInst = new THREE.InstancedMesh(leafGeo, leafMat, leafSprigTransforms.length);
      for (let i = 0; i < leafSprigTransforms.length; i++) {
        const lt = leafSprigTransforms[i];
        dummy.position.copy(lt.pos);
        dummy.rotation.copy(lt.rot);
        dummy.scale.setScalar(lt.scale);
        dummy.updateMatrix();
        leafInst.setMatrixAt(i, dummy.matrix);
      }
      leafInst.instanceMatrix.needsUpdate = true;
      this.scene.add(leafInst);

      // 写实多层卷瓣 3D 丝绒玫瑰 InstancedMesh（真实光照 + 柔美丝绒月光微泛，零廉价霓虹感）
      this.roseUniforms = {
        uTime: { value: 0 },
        uAccent: { value: this.currentTheme.foliageB.clone() }
      };
      const roseGeo = this.createRealisticRoseGeometry();
      const roseMat = new THREE.MeshStandardMaterial({
        color: 0xffffff,
        vertexColors: true,
        roughness: 0.52,
        metalness: 0.08,
        emissive: srgb('#3b1022'),
        emissiveIntensity: 0.36,
        side: THREE.DoubleSide
      });
      roseMat.customProgramCacheKey = () => 'realistic-velvet-rose-v1';
      roseMat.onBeforeCompile = (shader) => {
        shader.uniforms.uTime = this.roseUniforms.uTime;
        shader.vertexShader = shader.vertexShader.replace(
          '#include <common>',
          `
          #include <common>
          uniform float uTime;
          `
        );
        shader.vertexShader = shader.vertexShader.replace(
          '#include <begin_vertex>',
          `
          vec3 transformed = vec3(position);
          vec4 rInstPos = instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0);
          float rSway = sin(uTime * 1.15 + rInstPos.x * 0.35 + rInstPos.z * 0.35) * 0.025 * max(0.0, position.y);
          transformed.x += rSway;
          `
        );
      };

      const totalRoses = bushRoseCoords.length + climbingRoseCoords.length;
      const roseInst = new THREE.InstancedMesh(roseGeo, roseMat, totalRoses);
      const rosePalette = [
        srgb('#c92352'), // 丝绒朱红
        srgb('#e85684'), // 浪漫玫粉
        srgb('#f79ec0'), // 樱粉浅瓣
        srgb('#f5bfa8'), // 蜜桃香槟
        srgb('#fff0e2')  // 奶油香槟白
      ];

      for (let i = 0; i < bushRoseCoords.length; i++) {
        const b = bushRoseCoords[i];
        dummy.position.copy(b.pos);
        dummy.rotation.copy(b.rot);
        dummy.scale.setScalar(b.scale);
        dummy.updateMatrix();
        roseInst.setMatrixAt(i, dummy.matrix);
        roseInst.setColorAt(i, rosePalette[i % rosePalette.length]);
      }

      for (let i = 0; i < climbingRoseCoords.length; i++) {
        const c = climbingRoseCoords[i];
        const idx = bushRoseCoords.length + i;
        dummy.position.copy(c.pos);
        dummy.rotation.set((Math.random() - 0.5) * 0.85, Math.random() * Math.PI * 2, (Math.random() - 0.5) * 0.85);
        dummy.scale.setScalar(c.scale);
        dummy.updateMatrix();
        roseInst.setMatrixAt(idx, dummy.matrix);
        roseInst.setColorAt(idx, rosePalette[idx % rosePalette.length]);
      }
      roseInst.instanceMatrix.needsUpdate = true;
      if (roseInst.instanceColor) roseInst.instanceColor.needsUpdate = true;
      this.scene.add(roseInst);

      // D. 220 片 100% GPU 驱动柔美飘舞丝绒玫瑰花瓣（光影自然收敛，柔和不刺眼）
      const petalCount = 220;
      const pPos = new Float32Array(petalCount * 3);
      const pPhase = new Float32Array(petalCount);
      for (let i = 0; i < petalCount; i++) {
        const a = Math.random() * Math.PI * 2;
        const r = 5 + Math.random() * 25;
        pPos[i * 3] = Math.cos(a) * r;
        pPos[i * 3 + 1] = 0.6 + Math.random() * 12.0;
        pPos[i * 3 + 2] = Math.sin(a) * r;
        pPhase[i] = Math.random() * Math.PI * 2;
      }
      const pGeo = new THREE.BufferGeometry();
      pGeo.setAttribute('position', new THREE.BufferAttribute(pPos, 3));
      pGeo.setAttribute('aPhase', new THREE.BufferAttribute(pPhase, 1));
      this.petalUniforms = {
        uTime: { value: 0 },
        uColor: { value: srgb('#f28ab4') },
        uPixelRatio: { value: this.drs.currentDpr }
      };
      const pMat = new THREE.ShaderMaterial({
        uniforms: this.petalUniforms,
        transparent: true,
        depthWrite: false,
        blending: THREE.NormalBlending,
        vertexShader: `
          attribute float aPhase;
          uniform float uTime;
          uniform float uPixelRatio;
          varying float vAlpha;
          varying float vRot;
          void main() {
            vec3 pos = position;
            float drift = uTime * 0.36 + aPhase;
            pos.y = mod(pos.y - uTime * 0.48 + aPhase * 2.0, 12.5) + 0.3;
            pos.x += sin(drift) * 1.25;
            pos.z += cos(drift * 0.85) * 1.25;
            vec4 mv = modelViewMatrix * vec4(pos, 1.0);
            gl_Position = projectionMatrix * mv;
            gl_PointSize = clamp(22.0 * uPixelRatio / max(-mv.z, 1.0), 2.0, 12.5);
            vAlpha = smoothstep(0.3, 1.8, pos.y) * smoothstep(12.6, 9.5, pos.y);
            vRot = drift * 2.1;
          }
        `,
        fragmentShader: `
          uniform vec3 uColor;
          varying float vAlpha;
          varying float vRot;
          void main() {
            vec2 uv = gl_PointCoord - 0.5;
            float c = cos(vRot);
            float s = sin(vRot);
            uv = mat2(c, -s, s, c) * uv;
            uv.x *= 1.6;
            float d = length(uv);
            if (d > 0.48) discard;
            float soft = smoothstep(0.48, 0.10, d);
            gl_FragColor = vec4(mix(uColor, vec3(1.0, 0.92, 0.95), soft * 0.42), soft * vAlpha * 0.72);
          }
        `
      });
      this.scene.add(new THREE.Points(pGeo, pMat));

      // E. 玫瑰园环湖 1,050 颗柔暖微光花丛灯串
      const flCount = 1050;
      const flPos = new Float32Array(flCount * 3);
      const flPhase = new Float32Array(flCount);
      for (let i = 0; i < flCount; i++) {
        const a = Math.random() * Math.PI * 2;
        const r = 18.6 + Math.random() * 7.6;
        flPos[i * 3] = Math.cos(a) * r;
        flPos[i * 3 + 1] = 0.25 + Math.random() * 2.6;
        flPos[i * 3 + 2] = Math.sin(a) * r;
        flPhase[i] = Math.random() * Math.PI * 2;
      }
      const flGeo = new THREE.BufferGeometry();
      flGeo.setAttribute('position', new THREE.BufferAttribute(flPos, 3));
      flGeo.setAttribute('aPhase', new THREE.BufferAttribute(flPhase, 1));
      this.forestLightsUniforms = {
        uTime: { value: 0 },
        uColor: { value: srgb('#ffdca2') },
        uPixelRatio: { value: this.drs.currentDpr }
      };
      const flMat = new THREE.ShaderMaterial({
        uniforms: this.forestLightsUniforms,
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        vertexShader: `
          attribute float aPhase;
          uniform float uTime;
          uniform float uPixelRatio;
          varying float vTwinkle;
          void main() {
            vec4 mv = modelViewMatrix * vec4(position, 1.0);
            gl_Position = projectionMatrix * mv;
            vTwinkle = 0.42 + 0.58 * sin(uTime * 2.2 + aPhase * 4.0);
            gl_PointSize = clamp((13.0 + vTwinkle * 6.5) * uPixelRatio / max(-mv.z, 1.0), 1.4, 7.5);
          }
        `,
        fragmentShader: `
          uniform vec3 uColor;
          varying float vTwinkle;
          void main() {
            float d = length(gl_PointCoord - 0.5);
            if (d > 0.5) discard;
            float glow = pow(max(0.0001, 1.0 - d * 2.0), 2.2);
            gl_FragColor = vec4(uColor, glow * vTwinkle * 0.70);
          }
        `
      });
      this.scene.add(new THREE.Points(flGeo, flMat));
    }

    /* ------------------------------------------------------------------ *
     *  5. 引擎优化高奢四芒星钻粒子圣诞树 + 3D立体爱心星尘骨架 + 全穹顶漫天银河
     * ------------------------------------------------------------------ */
    buildHeroTreeParticles() {
      const isCompact = window.innerWidth < 768;
      const count = isCompact ? 10500 : 16000;

      const treePos = new Float32Array(count * 3);
      const heartPos = new Float32Array(count * 3);
      const galaxyPos = new Float32Array(count * 3);
      const aMix = new Float32Array(count);
      const aSize = new Float32Array(count);
      const aPhase = new Float32Array(count);
      const aHeartBand = new Float32Array(count);
      const aStarType = new Float32Array(count);

      for (let i = 0; i < count; i++) {
        // A. 12 米 12 层丰盈垂枝圣诞树坐标
        const yNorm = Math.pow(Math.random(), 0.78);
        const y = 0.55 + yNorm * 11.55;
        const tierWave = 0.78 + 0.30 * Math.pow(Math.abs(Math.sin(yNorm * Math.PI * 11.5)), 0.65);
        const maxR = (1.0 - yNorm) * 4.85 * tierWave + 0.08;
        const radialFill = Math.random() < 0.74 ? Math.pow(Math.random(), 0.36) : Math.random();
        const ang = Math.random() * Math.PI * 2;
        const droop = radialFill * (1.0 - yNorm) * 0.44;

        treePos[i * 3] = Math.cos(ang) * maxR * radialFill;
        treePos[i * 3 + 1] = Math.max(0.35, y - droop);
        treePos[i * 3 + 2] = Math.sin(ang) * maxR * radialFill;

        // B. 饱满 3D 跳动气球爱心星尘骨架 + 双倾角环绕浪漫星环
        let hMode = 'shell';
        let hBand = 1.0;
        if (i < count * 0.16) {
          hMode = 'core';
          hBand = 0.0;
        } else if (i > count * 0.82) {
          hMode = 'ring';
          hBand = 2.0;
        }
        const hp = this.sampleVolumetricHeartPoint(hMode);
        heartPos[i * 3] = hp.x;
        heartPos[i * 3 + 1] = hp.y;
        heartPos[i * 3 + 2] = hp.z;
        aHeartBand[i] = hBand;

        // C. 横贯全穹顶的倾斜漫天银河带 + 五旋臂苍穹星涡 + 360° 满天繁星
        const gRoll = Math.random();
        let gx, gy, gz, sType = 0.0;
        if (gRoll < 0.52) {
          const bandU = (Math.random() - 0.5) * 92;
          const spread = (Math.random() - 0.5) * 15 * (0.45 + 0.55 * Math.random());
          const thick = (Math.random() - 0.5) * 8.0;
          const tilt = 0.42;
          gx = bandU;
          gy = 14.2 + Math.sin(bandU * 0.06) * 4.8 + spread * Math.sin(tilt) + thick;
          gz = -8.0 + spread * Math.cos(tilt) + (Math.random() - 0.5) * 30;
          if (Math.random() < 0.08) sType = 1.0;
        } else if (gRoll < 0.82) {
          const arm = i % 5;
          const rad = 4.0 + Math.pow(Math.random(), 0.7) * 45.0;
          const spin = rad * 0.16 + (arm / 5) * Math.PI * 2 + (Math.random() - 0.5) * 0.65;
          gx = Math.cos(spin) * rad;
          gy = 8.5 + (Math.random() - 0.5) * (10.5 * (1.0 - rad / 58.0)) + rad * 0.18;
          gz = Math.sin(spin) * rad;
          if (Math.random() < 0.10) sType = 1.0;
        } else {
          const sr = 24 + Math.random() * 48;
          const st = Math.random() * Math.PI * 2;
          const sp = Math.random() * Math.PI * 0.48;
          gx = sr * Math.sin(sp) * Math.cos(st);
          gy = 2.0 + sr * Math.cos(sp);
          gz = sr * Math.sin(sp) * Math.sin(st);
          if (Math.random() < 0.15) sType = 1.0;
        }
        if (sType < 0.5 && radialFill > 0.84 && Math.random() < 0.11) {
          sType = 0.65;
        }
        galaxyPos[i * 3] = gx;
        galaxyPos[i * 3 + 1] = gy;
        galaxyPos[i * 3 + 2] = gz;
        aStarType[i] = sType;

        aMix[i] = Math.min(1, radialFill * 0.72 + Math.random() * 0.42);
        aSize[i] = 1.05 + Math.random() * 2.15;
        aPhase[i] = Math.random() * Math.PI * 2;
      }

      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.BufferAttribute(treePos, 3));
      geo.setAttribute('aHeartPos', new THREE.BufferAttribute(heartPos, 3));
      geo.setAttribute('aGalaxyPos', new THREE.BufferAttribute(galaxyPos, 3));
      geo.setAttribute('aMix', new THREE.BufferAttribute(aMix, 1));
      geo.setAttribute('aSize', new THREE.BufferAttribute(aSize, 1));
      geo.setAttribute('aPhase', new THREE.BufferAttribute(aPhase, 1));
      geo.setAttribute('aHeartBand', new THREE.BufferAttribute(aHeartBand, 1));
      geo.setAttribute('aStarType', new THREE.BufferAttribute(aStarType, 1));

      // 引擎优化：为冰面倒影构建独立 35% 轻量化子集缓冲，避免 GPU 顶点着色器空跑 65% 被丢弃的点
      const reflCount = Math.floor(count * 0.35);
      const reflStride = Math.floor(count / reflCount);
      const rTreePos = new Float32Array(reflCount * 3);
      const rHeartPos = new Float32Array(reflCount * 3);
      const rGalaxyPos = new Float32Array(reflCount * 3);
      const rMix = new Float32Array(reflCount);
      const rSize = new Float32Array(reflCount);
      const rPhase = new Float32Array(reflCount);
      const rHeartBand = new Float32Array(reflCount);
      const rStarType = new Float32Array(reflCount);

      for (let j = 0; j < reflCount; j++) {
        const src = (j * reflStride) % count;
        rTreePos[j * 3] = treePos[src * 3];
        rTreePos[j * 3 + 1] = treePos[src * 3 + 1];
        rTreePos[j * 3 + 2] = treePos[src * 3 + 2];
        rHeartPos[j * 3] = heartPos[src * 3];
        rHeartPos[j * 3 + 1] = heartPos[src * 3 + 1];
        rHeartPos[j * 3 + 2] = heartPos[src * 3 + 2];
        rGalaxyPos[j * 3] = galaxyPos[src * 3];
        rGalaxyPos[j * 3 + 1] = galaxyPos[src * 3 + 1];
        rGalaxyPos[j * 3 + 2] = galaxyPos[src * 3 + 2];
        rMix[j] = aMix[src];
        rSize[j] = aSize[src];
        rPhase[j] = aPhase[src];
        rHeartBand[j] = aHeartBand[src];
        rStarType[j] = aStarType[src];
      }

      const reflGeo = new THREE.BufferGeometry();
      reflGeo.setAttribute('position', new THREE.BufferAttribute(rTreePos, 3));
      reflGeo.setAttribute('aHeartPos', new THREE.BufferAttribute(rHeartPos, 3));
      reflGeo.setAttribute('aGalaxyPos', new THREE.BufferAttribute(rGalaxyPos, 3));
      reflGeo.setAttribute('aMix', new THREE.BufferAttribute(rMix, 1));
      reflGeo.setAttribute('aSize', new THREE.BufferAttribute(rSize, 1));
      reflGeo.setAttribute('aPhase', new THREE.BufferAttribute(rPhase, 1));
      reflGeo.setAttribute('aHeartBand', new THREE.BufferAttribute(rHeartBand, 1));
      reflGeo.setAttribute('aStarType', new THREE.BufferAttribute(rStarType, 1));

      this.treeUniforms = {
        uTime: { value: 0 },
        uIntroGrowth: { value: 0 },
        uMorphHeart: { value: 0 },
        uMorphGalaxy: { value: 0 },
        uHeartBeat: { value: 0 },
        uColorA: { value: this.currentTheme.foliageA.clone() },
        uColorB: { value: this.currentTheme.foliageB.clone() },
        uColorC: { value: this.currentTheme.foliageC.clone() },
        uPixelRatio: { value: this.drs.currentDpr },
        uReflectY: { value: 1.0 }
      };

      const createTreeMat = (isReflection) => new THREE.ShaderMaterial({
        uniforms: isReflection
          ? { ...this.treeUniforms, uReflectY: { value: -1.0 } }
          : this.treeUniforms,
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        vertexShader: `
          attribute vec3 aHeartPos;
          attribute vec3 aGalaxyPos;
          attribute float aMix;
          attribute float aSize;
          attribute float aPhase;
          attribute float aHeartBand;
          attribute float aStarType;
          uniform float uTime;
          uniform float uIntroGrowth;
          uniform float uMorphHeart;
          uniform float uMorphGalaxy;
          uniform float uHeartBeat;
          uniform vec3 uColorA;
          uniform vec3 uColorB;
          uniform vec3 uColorC;
          uniform float uPixelRatio;
          uniform float uReflectY;
          varying vec3 vColor;
          varying float vAlpha;
          varying float vFlare;

          void main() {
            // 0. 电影级开场螺旋升腾聚树动画（GPU 零开销）
            float yNorm = clamp((position.y - 0.35) / 11.8, 0.0, 1.0);
            float reveal = smoothstep(yNorm * 0.72, yNorm * 0.72 + 0.28, uIntroGrowth);
            float spiralLag = (1.0 - reveal) * (1.0 - reveal);
            float swAng = spiralLag * 5.2 + aPhase * spiralLag * 0.6;
            float cs = cos(swAng);
            float ss = sin(swAng);
            vec3 introPos = position;
            introPos.xz = mat2(cs, -ss, ss, cs) * (introPos.xz * (1.0 + spiralLag * 2.4));
            introPos.y = mix(0.2 + fract(aPhase * 3.1) * 1.4, introPos.y, reveal);

            // 1. 3D 立体爱心：真实「扑通-扑通」心跳脉冲 + 浪漫星环自转
            vec3 hCenter = vec3(0.0, 6.4, 0.0);
            vec3 hLocal = aHeartPos - hCenter;
            if (uMorphHeart > 0.001) {
              if (aHeartBand < 1.5) {
                float bandScale = aHeartBand < 0.5 ? 0.155 : 0.112;
                hLocal *= (1.0 + uHeartBeat * bandScale);
                // 前后轻摆而非整圈自转：既有 3D 厚度与视差，又始终正对镜头保持清晰爱心轮廓
                float hRot = sin(uTime * 0.36) * 0.62;
                float ch = cos(hRot);
                float sh = sin(hRot);
                hLocal.xz = mat2(ch, -sh, sh, ch) * hLocal.xz;
                hLocal.y += sin(uTime * 1.35) * 0.14;
              } else {
                float rRot = -uTime * 0.38;
                float cr = cos(rRot);
                float sr = sin(rRot);
                hLocal.xz = mat2(cr, -sr, sr, cr) * hLocal.xz;
                hLocal *= (1.0 + uHeartBeat * 0.05);
              }
            }
            vec3 heartAnimated = hCenter + hLocal;

            // 2. 漫天星河：整片苍穹缓慢宏伟流转
            vec3 galaxyAnimated = aGalaxyPos;
            if (uMorphGalaxy > 0.001) {
              float gRot = uTime * 0.055;
              float cg = cos(gRot);
              float sg = sin(gRot);
              galaxyAnimated.xz = mat2(cg, -sg, sg, cg) * galaxyAnimated.xz;
              galaxyAnimated.y += sin(uTime * 0.45 + aPhase) * 0.34;
            }

            // 3. 三态丝滑插值
            vec3 pos = mix(introPos, heartAnimated, uMorphHeart);
            pos = mix(pos, galaxyAnimated, uMorphGalaxy);

            float swayAmp = 0.055 * (1.0 - uMorphHeart * 0.55);
            pos.x += sin(uTime * 0.85 + aPhase + pos.y * 0.4) * swayAmp;
            pos.z += cos(uTime * 0.72 + aPhase) * swayAmp;

            if (uReflectY < 0.0) {
              pos.y = -pos.y * 0.48 - 0.06;
              pos.x += sin(uTime * 2.1 + pos.z * 0.9) * 0.07;
            }

            float waveY = mod(uTime * 1.85, 14.5) - 1.5;
            float treeWave = exp(-pow((abs(pos.y) - waveY) * 1.05, 2.0));
            float heartDist = length(hLocal);
            float heartRipple = exp(-pow((heartDist - mod(uTime * 5.2, 7.6)) * 1.15, 2.0)) * uMorphHeart;
            float galaxyWave = (0.5 + 0.5 * sin(galaxyAnimated.x * 0.12 - uTime * 1.15 + galaxyAnimated.z * 0.09)) * uMorphGalaxy;
            float energyWave = max(treeWave * (1.0 - uMorphGalaxy), max(heartRipple, galaxyWave * 0.82));

            vec4 mvPos = modelViewMatrix * vec4(pos, 1.0);
            gl_Position = projectionMatrix * mvPos;

            float twinkle = 0.50 + 0.50 * sin(uTime * (2.4 + uMorphGalaxy * 1.4) + aPhase * 3.2);
            float distFactor = mix(17.5, 25.5, uMorphGalaxy) / max(-mvPos.z, 1.0);
            float heartSizeBoost = uMorphHeart * (0.35 + uHeartBeat * 0.95 + (aHeartBand < 0.5 ? 0.35 : 0.0));
            float galaxySizeBoost = uMorphGalaxy * (0.45 + aStarType * 1.65);
            float diamondSparkle = (1.0 - uMorphGalaxy) * step(0.5, aStarType) * twinkle * 1.25;
            // 合理限制最大像素点径，大幅削减星河/爱心形态下的片元过绘制，60fps 丝滑无压力
            gl_PointSize = clamp((aSize + energyWave * 1.05 + heartSizeBoost + galaxySizeBoost + diamondSparkle) * uPixelRatio * distFactor * (0.38 + reveal * 0.62), 1.25, 18.5);

            vec3 baseCol = mix(uColorA, uColorB, aMix);
            baseCol = mix(baseCol, uColorC, energyWave * 0.48 + twinkle * 0.24 + spiralLag * 0.42);
            vec3 heartTint = mix(vec3(1.0, 0.36, 0.64), vec3(1.0, 0.86, 0.92), aHeartBand * 0.42 + uHeartBeat * 0.30);
            vec3 galaxyTint = mix(uColorB, vec3(0.95, 0.96, 1.0), aStarType * 0.72 + twinkle * 0.22);

            vColor = mix(baseCol, heartTint, uMorphHeart * 0.64);
            vColor = mix(vColor, galaxyTint, uMorphGalaxy * 0.62);
            vAlpha = (0.48 + twinkle * 0.40) * (uReflectY < 0.0 ? 0.22 : 0.84) * smoothstep(0.0, 0.14, uIntroGrowth + 0.02);
            vFlare = (uReflectY < 0.0) ? 0.0 : max(uMorphGalaxy * aStarType, step(0.5, aStarType) * twinkle * 0.65);
          }
        `,
        fragmentShader: `
          varying vec3 vColor;
          varying float vAlpha;
          varying float vFlare;
          void main() {
            vec2 uv = gl_PointCoord - 0.5;
            float d = length(uv);
            if (d > 0.5) discard;
            float core = pow(max(0.0001, 1.0 - d * 2.0), 2.15);
            float crossFlare = 0.0;
            if (vFlare > 0.14) {
              float spikeX = exp(-abs(uv.y) * 26.0) * exp(-abs(uv.x) * 4.5);
              float spikeY = exp(-abs(uv.x) * 26.0) * exp(-abs(uv.y) * 4.5);
              crossFlare = (spikeX + spikeY) * vFlare * 0.95;
            }
            float alpha = clamp((core + crossFlare) * vAlpha, 0.0, 1.0);
            vec3 col = vColor + vec3(1.0, 0.96, 0.93) * (core * 0.32 + crossFlare * 0.68);
            gl_FragColor = vec4(col, alpha);
          }
        `
      });

      const mainTreePts = new THREE.Points(geo, createTreeMat(false));
      mainTreePts.frustumCulled = false;
      this.reflTreePts = new THREE.Points(reflGeo, createTreeMat(true));
      this.reflTreePts.frustumCulled = false;
      this.scene.add(mainTreePts, this.reflTreePts);

      // 3D 跳动爱心专属心核脉动柔光（纯 Sprite 零额外动态光源片元开销）
      this.heartCoreGroup = new THREE.Group();
      this.heartCoreGroup.position.set(0, 6.4, 0);
      const heartGlowTex = this.createSoftGlowTexture(
        'rgba(255, 224, 238, 0.92)',
        'rgba(255, 112, 168, 0.44)',
        'rgba(218, 46, 112, 0.0)'
      );
      this.heartCoreSprite = new THREE.Sprite(new THREE.SpriteMaterial({
        map: heartGlowTex,
        transparent: true,
        opacity: 0,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        fog: false
      }));
      this.heartCoreSprite.scale.set(9.2, 9.2, 1);
      this.heartCoreGroup.add(this.heartCoreSprite);
      this.heartCoreGroup.visible = false;
      this.scene.add(this.heartCoreGroup);
    }

    /* ------------------------------------------------------------------ *
     *  5.2 「圣诞快乐」书法粒子（树左「圣诞」、树右「快乐」）
     * ------------------------------------------------------------------ */
    computeGreetingLayout() {
      const w = window.innerWidth, h = window.innerHeight;
      const vertical = (w / h) < 0.95;
      if (vertical) {
        // 竖屏把四字分列树两侧并向外让开树冠轮廓，避免被枝叶遮住
        const G = 1.95, x = 4.05, yc = 7.6, half = 0.5675 * G;
        return {
          vertical: true, G, z: 0.4,
          glyphs: [
            { x: -x, y: yc + half }, { x: -x, y: yc - half },
            { x: x, y: yc + half }, { x: x, y: yc - half }
          ],
          left: { x: -x, y: yc, z: 0.4 }, right: { x, y: yc, z: 0.4 }
        };
      }
      const G = 2.25, cx = 5.75, yc = 6.75, half = 0.57 * G;
      return {
        vertical: false, G, z: 0,
        glyphs: [
          { x: -cx - half, y: yc }, { x: -cx + half, y: yc },
          { x: cx - half, y: yc }, { x: cx + half, y: yc }
        ],
        left: { x: -cx, y: yc, z: 0 }, right: { x: cx, y: yc, z: 0 }
      };
    }

    sampleGreeting() {
      const L = this.greetingLayout;
      const canvas = document.createElement('canvas');
      canvas.width = canvas.height = 200;
      const ctx = canvas.getContext('2d', { willReadFrequently: true });
      const family = '"Ma Shan Zheng","STKaiti",KaiTi,"Noto Serif SC",serif';
      const perGlyph = 520;
      const chars = '圣诞快乐';
      const pos = this.greetingPos, meta = this.greetingMeta;
      let n = 0;
      for (let g = 0; g < 4; g++) {
        ctx.clearRect(0, 0, 200, 200);
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.font = `168px ${family}`;
        ctx.fillStyle = '#fff';
        ctx.fillText(chars[g], 100, 104);
        const data = ctx.getImageData(0, 0, 200, 200).data;
        const dots = [];
        for (let y = 0; y < 200; y++) {
          for (let x = 0; x < 200; x++) {
            if (data[(x + y * 200) * 4 + 3] > 110) dots.push([(x - 100) / 168, (104 - y) / 168]);
          }
        }
        if (!dots.length) dots.push([0, 0]);
        const anchor = L.glyphs[g];
        for (let k = 0; k < perGlyph; k++) {
          const [ix, iy] = dots[Math.floor(Math.random() * dots.length)];
          pos[n * 3] = anchor.x + (ix + (Math.random() - 0.5) * 0.02) * L.G;
          pos[n * 3 + 1] = anchor.y + (iy + (Math.random() - 0.5) * 0.02) * L.G;
          pos[n * 3 + 2] = L.z + (Math.random() - 0.5) * 0.42;
          if (!meta[n * 4 + 3]) {
            meta[n * 4] = Math.random() * TAU;
            meta[n * 4 + 1] = Math.random();
            meta[n * 4 + 2] = Math.random();
            meta[n * 4 + 3] = 4.4 + Math.random() * 4.2;
          }
          n++;
        }
      }
      if (this.greetingPoints) {
        this.greetingPoints.geometry.attributes.position.needsUpdate = true;
        this.greetingPoints.geometry.attributes.aMeta.needsUpdate = true;
      }
    }

    buildGreetingCalligraphyParticles() {
      this.greetingUniforms = {
        uTime: { value: 0 },
        uShimmer: { value: 0 },
        uVisibility: { value: 0 },
        uPixelRatio: { value: this.drs.currentDpr },
        uColorGold: { value: srgb('#ffe2a0') },
        uColorRose: { value: srgb('#ff86b8') }
      };
      this.greetingLayout = this.computeGreetingLayout();
      const total = 520 * 4;
      this.greetingPos = new Float32Array(total * 3);
      this.greetingMeta = new Float32Array(total * 4);

      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.BufferAttribute(this.greetingPos, 3));
      geo.setAttribute('aMeta', new THREE.BufferAttribute(this.greetingMeta, 4));
      const mat = new THREE.ShaderMaterial({
        uniforms: this.greetingUniforms,
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        vertexShader: `
          attribute vec4 aMeta;
          uniform float uTime;
          uniform float uShimmer;
          uniform float uVisibility;
          uniform float uPixelRatio;
          uniform vec3 uColorGold;
          uniform vec3 uColorRose;
          varying float vAlpha;
          varying float vMix;
          varying float vFlare;
          void main() {
            float ease = smoothstep(0.0, 1.0, uVisibility);
            float localP = clamp(uVisibility * 1.75 - aMeta.y * 0.75, 0.0, 1.0);
            float twinkle = 0.5 + 0.5 * sin(uTime * 2.3 + aMeta.x * 2.0);
            vec3 p = position;
            p.y += sin(uTime * 1.15 + aMeta.x) * 0.055;
            p.x += cos(uTime * 0.85 + aMeta.x * 1.4) * 0.045;
            p.z += sin(uTime * 0.70 + aMeta.x * 0.6) * 0.12;
            vec4 mv = modelViewMatrix * vec4(p, 1.0);
            gl_Position = projectionMatrix * mv;
            float flash = exp(-pow((position.y - (3.5 + uShimmer * 7.5)) * 1.1, 2.0)) * step(0.01, uShimmer) * step(uShimmer, 0.99);
            float sz = (aMeta.w + flash * 1.7) * (0.55 + ease * 0.45);
            gl_PointSize = clamp(sz * uPixelRatio * (19.5 / max(-mv.z, 1.0)), 1.4, 15.0);

            vMix = clamp(0.35 + 0.45 * sin(aMeta.x + uTime * 0.9) + flash * 0.55, 0.0, 1.0);
            vAlpha = smoothstep(0.0, 0.16, localP) * (0.74 + twinkle * 0.26) * uVisibility;
            vFlare = step(0.86, fract(aMeta.x * 9.7)) * ease * twinkle + flash * 0.72;
          }
        `,
        fragmentShader: `
          uniform vec3 uColorGold;
          uniform vec3 uColorRose;
          varying float vAlpha;
          varying float vMix;
          varying float vFlare;
          void main() {
            if (vAlpha <= 0.01) discard;
            vec2 uv = gl_PointCoord - 0.5;
            float d = length(uv);
            if (d > 0.5) discard;
            float core = pow(max(0.0001, 1.0 - d * 2.0), 2.15);
            float spike = 0.0;
            if (vFlare > 0.15) {
              spike = (exp(-abs(uv.y) * 26.0) * exp(-abs(uv.x) * 4.5) + exp(-abs(uv.x) * 26.0) * exp(-abs(uv.y) * 4.5)) * vFlare * 0.72;
            }
            vec3 col = mix(uColorRose, uColorGold, vMix) + vec3(1.0, 0.98, 0.92) * (core * 0.34 + spike * 0.58);
            gl_FragColor = vec4(col * 0.96, clamp((core + spike) * vAlpha, 0.0, 1.0));
          }
        `
      });
      this.greetingPoints = new THREE.Points(geo, mat);
      this.greetingPoints.frustumCulled = false;
      this.scene.add(this.greetingPoints);
      this.sampleGreeting();
    }

    /* ------------------------------------------------------------------ *
     *  5.5 前沿 100% GPU 顶点着色器驱动 3D 立体跳动气球爱心
     * ------------------------------------------------------------------ */
    buildHeartBalloons() {
      this.heartBalloonGroup = new THREE.Group();
      this.heartBalloonGroup.visible = false;

      this.balloonUniforms = {
        uTime: { value: 0 },
        uPop: { value: 0 },
        uHeartBeat: { value: 0 }
      };

      const balloonPalette = [
        srgb('#ff8ec0'),
        srgb('#ffb8d6'),
        srgb('#f7d288'),
        srgb('#fff0f6'),
        srgb('#e0467a'),
        srgb('#f5a6b8')
      ];
      const foilPalette = [
        srgb('#ff6fae'), srgb('#ffb0cf'), srgb('#ffd98a'), srgb('#fff0f6'), srgb('#d94a84'), srgb('#f7a8c4')
      ];

      const injectGpuBalloonShader = (mat, isFoil, cacheKey) => {
        mat.customProgramCacheKey = () => cacheKey;
        mat.onBeforeCompile = (shader) => {
          shader.uniforms.uTime = this.balloonUniforms.uTime;
          shader.uniforms.uPop = this.balloonUniforms.uPop;
          shader.uniforms.uHeartBeat = this.balloonUniforms.uHeartBeat;

          shader.vertexShader = shader.vertexShader.replace(
            '#include <common>',
            `
            #include <common>
            attribute vec3 aBalloonBase;
            attribute vec4 aBalloonMeta; // x: scale, y: tiltX, z: tiltZ, w: phase
            uniform float uTime;
            uniform float uPop;
            uniform float uHeartBeat;

            mat3 gpuBalloonRotMat(vec4 meta) {
              float bRot = sin(uTime * 0.36) * 0.62;
              float rx = ${isFoil ? 'sin(uTime * 1.45 + meta.w) * 0.13' : 'meta.y + sin(uTime * 1.6 + meta.w) * 0.06'};
              float ry = ${isFoil ? 'bRot + sin(uTime * 0.9 + meta.w) * 0.28' : 'bRot'};
              float rz = ${isFoil ? 'cos(uTime * 1.5 + meta.w) * 0.11' : 'meta.z + cos(uTime * 1.4 + meta.w) * 0.06'};
              float cx = cos(rx), sx = sin(rx);
              float cy = cos(ry), sy = sin(ry);
              float cz = cos(rz), sz = sin(rz);
              mat3 mx = mat3(1.0, 0.0, 0.0, 0.0, cx, sx, 0.0, -sx, cx);
              mat3 my = mat3(cy, 0.0, -sy, 0.0, 1.0, 0.0, sy, 0.0, cy);
              mat3 mz = mat3(cz, sz, 0.0, -sz, cz, 0.0, 0.0, 0.0, 1.0);
              return my * mx * mz;
            }
            `
          );

          // 单次计算旋转矩阵并在法线与顶点阶段复用，减少 50% 顶点三角函数开销
          shader.vertexShader = shader.vertexShader.replace(
            '#include <beginnormal_vertex>',
            `
            mat3 gpuBRotMat = gpuBalloonRotMat(aBalloonMeta);
            vec3 objectNormal = normalize(gpuBRotMat * normal);
            `
          );

          shader.vertexShader = shader.vertexShader.replace(
            '#include <begin_vertex>',
            `
            float beatPulse = 1.0 + uHeartBeat * 0.112;
            float bobGlobal = sin(uTime * 1.35) * 0.14;
            float bRot = sin(uTime * 0.36) * 0.62;
            float cb = cos(bRot);
            float sb = sin(bRot);
            float sVal = aBalloonMeta.x * uPop * (1.0 + uHeartBeat * ${isFoil ? '0.090' : '0.080'});
            vec3 scaledP = position * vec3(sVal, sVal * ${isFoil ? '1.0' : '1.08'}, sVal);
            vec3 rotatedP = gpuBRotMat * scaledP;

            float floatOff = ${isFoil ? 'sin(uTime * 1.85 + aBalloonMeta.w) * 0.17' : 'sin(uTime * 2.1 + aBalloonMeta.w) * 0.055'};
            float swayOff = ${isFoil ? 'cos(uTime * 1.25 + aBalloonMeta.w) * 0.085' : '0.0'};

            float lx = (aBalloonBase.x + swayOff) * beatPulse * uPop;
            float ly = (aBalloonBase.y - 6.4) * beatPulse * uPop + 6.4 + bobGlobal + floatOff;
            float lz = aBalloonBase.z * beatPulse * uPop;
            vec3 worldC = vec3(lx * cb - lz * sb, ly, lx * sb + lz * cb);
            vec3 transformed = rotatedP + worldC;
            `
          );
        };
      };

      // A. 196 颗饱满光泽圆气球紧密包裹 3D 立体爱心（采用高速单层 IBL 材质，光泽饱满且帧率翻倍）
      const roundCount = 196;
      const roundGeo = this.createBalloonGeometry();
      const rBase = new Float32Array(roundCount * 3);
      const rMeta = new Float32Array(roundCount * 4);

      const roundMat = new THREE.MeshStandardMaterial({
        color: 0xffffff,
        metalness: 0.48,
        roughness: 0.14,
        envMapIntensity: 1.55
      });
      injectGpuBalloonShader(roundMat, false, 'gpu-round-balloon-v3');

      for (let i = 0; i < roundCount; i++) {
        const hp = this.sampleHeartSurfacePoint(0.10 + Math.random() * 0.22, i / roundCount, roundCount);
        rBase[i * 3] = hp.x;
        rBase[i * 3 + 1] = hp.y;
        rBase[i * 3 + 2] = hp.z;
        rMeta[i * 4] = 0.34 + Math.random() * 0.20;       // scale
        rMeta[i * 4 + 1] = (Math.random() - 0.5) * 0.5;   // tiltX
        rMeta[i * 4 + 2] = (Math.random() - 0.5) * 0.5;   // tiltZ
        rMeta[i * 4 + 3] = Math.random() * TAU;           // phase
      }
      roundGeo.setAttribute('aBalloonBase', new THREE.InstancedBufferAttribute(rBase, 3));
      roundGeo.setAttribute('aBalloonMeta', new THREE.InstancedBufferAttribute(rMeta, 4));
      const roundInst = new THREE.InstancedMesh(roundGeo, roundMat, roundCount);
      for (let i = 0; i < roundCount; i++) {
        roundInst.setMatrixAt(i, IDENTITY);
        roundInst.setColorAt(i, balloonPalette[i % balloonPalette.length]);
      }
      roundInst.instanceMatrix.needsUpdate = true;
      if (roundInst.instanceColor) roundInst.instanceColor.needsUpdate = true;
      roundInst.frustumCulled = false;
      this.heartBalloonGroup.add(roundInst);

      // B. 40 颗立体铝膜心形气球 + 全 GPU 飘动金丝带
      const foilCount = 40;
      const foilGeo = this.createFoilHeartBalloonGeometry();
      const fBase = new Float32Array(foilCount * 3);
      const fMeta = new Float32Array(foilCount * 4);

      const foilMat = new THREE.MeshStandardMaterial({
        color: 0xffffff,
        metalness: 0.82,
        roughness: 0.12,
        envMapIntensity: 1.85
      });
      injectGpuBalloonShader(foilMat, true, 'gpu-foil-heart-v3');

      for (let i = 0; i < foilCount; i++) {
        const hp = this.sampleHeartSurfacePoint(0.52 + Math.random() * 0.26, (i + 0.5) / foilCount, foilCount);
        fBase[i * 3] = hp.x;
        fBase[i * 3 + 1] = hp.y;
        fBase[i * 3 + 2] = hp.z;
        fMeta[i * 4] = 0.52 + Math.random() * 0.30;       // scale
        fMeta[i * 4 + 1] = (Math.random() - 0.5) * 0.6;
        fMeta[i * 4 + 2] = (Math.random() - 0.5) * 0.6;
        fMeta[i * 4 + 3] = Math.random() * TAU;
      }
      foilGeo.setAttribute('aBalloonBase', new THREE.InstancedBufferAttribute(fBase, 3));
      foilGeo.setAttribute('aBalloonMeta', new THREE.InstancedBufferAttribute(fMeta, 4));
      const foilInst = new THREE.InstancedMesh(foilGeo, foilMat, foilCount);
      for (let i = 0; i < foilCount; i++) {
        foilInst.setMatrixAt(i, IDENTITY);
        foilInst.setColorAt(i, foilPalette[i % foilPalette.length]);
      }
      foilInst.instanceMatrix.needsUpdate = true;
      if (foilInst.instanceColor) foilInst.instanceColor.needsUpdate = true;
      foilInst.frustumCulled = false;
      this.heartBalloonGroup.add(foilInst);

      this.scene.add(this.heartBalloonGroup);
    }

    /* ------------------------------------------------------------------ *
     *  6. 380 颗全 GPU 顶点着色器驱动高定金属与晶钻切面挂饰
     * ------------------------------------------------------------------ */
    buildPbrOrnaments() {
      this.ornamentUniforms = {
        uTime: { value: 0 },
        uMorphHeart: { value: 0 },
        uMorphGalaxy: { value: 0 },
        uHeartBeat: { value: 0 }
      };

      const injectGpuOrnamentShader = (mat, cacheKey) => {
        mat.customProgramCacheKey = () => cacheKey;
        mat.onBeforeCompile = (shader) => {
          shader.uniforms.uTime = this.ornamentUniforms.uTime;
          shader.uniforms.uMorphHeart = this.ornamentUniforms.uMorphHeart;
          shader.uniforms.uMorphGalaxy = this.ornamentUniforms.uMorphGalaxy;
          shader.uniforms.uHeartBeat = this.ornamentUniforms.uHeartBeat;

          shader.vertexShader = shader.vertexShader.replace(
            '#include <common>',
            `
            #include <common>
            attribute vec3 aOrnTree;
            attribute vec3 aOrnHeart;
            attribute vec3 aOrnGalaxy;
            attribute vec2 aOrnMeta; // x: scale, y: phase
            uniform float uTime;
            uniform float uMorphHeart;
            uniform float uMorphGalaxy;
            uniform float uHeartBeat;
            `
          );

          shader.vertexShader = shader.vertexShader.replace(
            '#include <beginnormal_vertex>',
            `
            float ornAng = uTime * 0.65 + aOrnMeta.y;
            float oc = cos(ornAng), os = sin(ornAng);
            vec3 objectNormal = vec3(normal.x * oc + normal.z * os, normal.y, -normal.x * os + normal.z * oc);
            `
          );

          shader.vertexShader = shader.vertexShader.replace(
            '#include <begin_vertex>',
            `
            vec3 sp = position * aOrnMeta.x;
            vec3 rp = vec3(sp.x * oc + sp.z * os, sp.y, -sp.x * os + sp.z * oc);

            vec3 center = aOrnTree;
            if (uMorphHeart > 0.001) {
              float beatS = 1.0 + uHeartBeat * 0.112;
              float hRot = sin(uTime * 0.36) * 0.62;
              float ch = cos(hRot), sh = sin(hRot);
              vec3 hL = vec3(
                aOrnHeart.x * beatS,
                (aOrnHeart.y - 6.4) * beatS + 6.4 + sin(uTime * 1.35) * 0.14,
                aOrnHeart.z * beatS
              );
              vec3 hW = vec3(hL.x * ch - hL.z * sh, hL.y, hL.x * sh + hL.z * ch);
              center = mix(center, hW, uMorphHeart);
            }
            if (uMorphGalaxy > 0.001) {
              float gRot = uTime * 0.055;
              float cg = cos(gRot), sg = sin(gRot);
              vec3 gW = vec3(
                aOrnGalaxy.x * cg - aOrnGalaxy.z * sg,
                aOrnGalaxy.y,
                aOrnGalaxy.x * sg + aOrnGalaxy.z * cg
              );
              center = mix(center, gW, uMorphGalaxy);
            }
            vec3 transformed = rp + center;
            `
          );
        };
      };

      const configs = [
        {
          key: 'gpu-orn-gold-v2',
          count: 130,
          geo: new THREE.SphereGeometry(0.155, 12, 12),
          mat: new THREE.MeshStandardMaterial({
            color: srgb('#f6d488'), metalness: 0.94, roughness: 0.11, envMapIntensity: 1.65
          })
        },
        {
          key: 'gpu-orn-rose-v2',
          count: 100,
          geo: new THREE.SphereGeometry(0.145, 12, 12),
          mat: new THREE.MeshStandardMaterial({
            color: srgb('#f4b2c8'), metalness: 0.80, roughness: 0.18, envMapIntensity: 1.48
          })
        },
        {
          key: 'gpu-orn-diamond-v2',
          count: 85,
          geo: new THREE.OctahedronGeometry(0.165, 0),
          mat: new THREE.MeshStandardMaterial({
            color: srgb('#fff8f4'),
            emissive: srgb('#ffeef8'),
            emissiveIntensity: 0.24,
            metalness: 0.42,
            roughness: 0.06,
            envMapIntensity: 1.95
          })
        },
        {
          key: 'gpu-orn-ruby-v2',
          count: 65,
          geo: new THREE.SphereGeometry(0.14, 12, 12),
          mat: new THREE.MeshStandardMaterial({
            color: srgb('#a41d3f'), metalness: 0.48, roughness: 0.16, envMapIntensity: 1.5
          })
        }
      ];

      for (const cfg of configs) {
        const n = cfg.count;
        const ornTree = new Float32Array(n * 3);
        const ornHeart = new Float32Array(n * 3);
        const ornGalaxy = new Float32Array(n * 3);
        const ornMeta = new Float32Array(n * 2);
        for (let i = 0; i < n; i++) {
          // 树身：外层垂枝
          const yNorm = Math.pow(Math.random(), 0.85) * 0.9 + 0.05;
          const y = 0.55 + yNorm * 11.55;
          const tierWave = 0.78 + 0.30 * Math.pow(Math.abs(Math.sin(yNorm * Math.PI * 11.5)), 0.65);
          const maxR = (1.0 - yNorm) * 4.85 * tierWave + 0.08;
          const ang = Math.random() * TAU;
          const rr = maxR * (0.86 + Math.random() * 0.12);
          ornTree[i * 3] = Math.cos(ang) * rr;
          ornTree[i * 3 + 1] = Math.max(0.5, y);
          ornTree[i * 3 + 2] = Math.sin(ang) * rr;
          // 爱心：心形曲面外侧
          const hp = this.sampleVolumetricHeartPoint('shell');
          ornHeart[i * 3] = hp.x * 1.04;
          ornHeart[i * 3 + 1] = 6.4 + (hp.y - 6.4) * 1.04;
          ornHeart[i * 3 + 2] = hp.z * 1.04;
          // 星河：同分布撒点
          const gp = this.sampleGalaxyOrnamentPoint();
          ornGalaxy[i * 3] = gp.x;
          ornGalaxy[i * 3 + 1] = gp.y;
          ornGalaxy[i * 3 + 2] = gp.z;
          ornMeta[i * 2] = 0.55 + Math.random() * 0.85;
          ornMeta[i * 2 + 1] = Math.random() * TAU;
        }
        const geo = cfg.geo;
        geo.setAttribute('aOrnTree', new THREE.InstancedBufferAttribute(ornTree, 3));
        geo.setAttribute('aOrnHeart', new THREE.InstancedBufferAttribute(ornHeart, 3));
        geo.setAttribute('aOrnGalaxy', new THREE.InstancedBufferAttribute(ornGalaxy, 3));
        geo.setAttribute('aOrnMeta', new THREE.InstancedBufferAttribute(ornMeta, 2));
        injectGpuOrnamentShader(cfg.mat, cfg.key);
        const inst = new THREE.InstancedMesh(geo, cfg.mat, n);
        for (let i = 0; i < n; i++) inst.setMatrixAt(i, IDENTITY);
        inst.instanceMatrix.needsUpdate = true;
        inst.frustumCulled = false;
        this.scene.add(inst);
      }
    }

    /* ------------------------------------------------------------------ *
     *  7. 流光螺旋彩带（绕树盘旋的金粉光带）
     * ------------------------------------------------------------------ */
    buildHelicalRibbons() {
      this.ribbonUniforms = {
        uTime: { value: 0 },
        uColorA: { value: srgb('#ffd98a') },
        uColorB: { value: srgb('#ff8fbe') },
        uVisibility: { value: 1 }
      };
      this.ribbonGroup = new THREE.Group();
      const makeRibbon = (phase, turns) => {
        const pts = [];
        const N = 200;
        for (let i = 0; i <= N; i++) {
          const t = i / N;
          const y = 0.95 + (11.05 - 0.95) * t;
          const yNorm = Math.min(1, Math.max(0, (y - 0.55) / 11.55));
          const tierWave = 0.78 + 0.30 * Math.pow(Math.abs(Math.sin(yNorm * Math.PI * 11.5)), 0.65);
          const r = (1 - yNorm) * 4.85 * tierWave + 0.22;
          const a = phase + t * turns * TAU;
          pts.push(new THREE.Vector3(Math.cos(a) * r, y, Math.sin(a) * r));
        }
        const curve = new THREE.CatmullRomCurve3(pts);
        const geo = new THREE.TubeGeometry(curve, 420, 0.05, 6, false);
        const mat = new THREE.ShaderMaterial({
          uniforms: this.ribbonUniforms,
          transparent: true,
          depthWrite: false,
          blending: THREE.AdditiveBlending,
          vertexShader: `
            varying vec2 vUv;
            void main() {
              vUv = uv;
              gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
            }
          `,
          fragmentShader: `
            uniform float uTime;
            uniform float uVisibility;
            uniform vec3 uColorA, uColorB;
            varying vec2 vUv;
            void main() {
              float flow = 0.5 + 0.5 * sin(vUv.x * 95.0 - uTime * 2.8 + vUv.y * 6.0);
              float pulse = pow(flow, 3.0);
              float band = 0.5 + 0.5 * sin(vUv.x * 28.0 - uTime * 1.5);
              vec3 col = mix(uColorB, uColorA, pulse * 0.8 + 0.2);
              float alpha = (0.07 + pulse * 0.46 + band * 0.06) * uVisibility;
              gl_FragColor = vec4(col * (0.8 + pulse * 0.8), alpha);
            }
          `
        });
        const mesh = new THREE.Mesh(geo, mat);
        mesh.frustumCulled = false;
        return mesh;
      };
      this.ribbonGroup.add(makeRibbon(0, 4.6), makeRibbon(Math.PI, 4.6));
      this.scene.add(this.ribbonGroup);
    }

    /* ------------------------------------------------------------------ *
     *  8. 伯利恒星冠（树顶鎏金五角星 + 十字星芒 + 光晕）
     * ------------------------------------------------------------------ */
    buildBethlehemCrownStar() {
      this.crownStarGroup = new THREE.Group();
      const baseY = 12.62;
      this.crownStarGroup.position.set(0, baseY, 0);

      const flareMat = new THREE.SpriteMaterial({
        map: this.createSoftGlowTexture('rgba(255,248,220,0.95)', 'rgba(255,228,170,0.5)', 'rgba(255,186,150,0)'),
        transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, fog: false
      });
      const flare = new THREE.Sprite(flareMat);
      flare.scale.set(3.6, 3.6, 1);
      this.crownStarGroup.add(flare);

      const haloMat = new THREE.SpriteMaterial({
        map: this.createSoftGlowTexture('rgba(255,214,160,0.85)', 'rgba(255,150,140,0.32)', 'rgba(255,110,130,0)'),
        transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, fog: false
      });
      const halo = new THREE.Sprite(haloMat);
      halo.scale.set(2.6, 2.6, 1);
      halo.position.z = -0.4;
      this.crownStarGroup.add(halo);

      const spin = new THREE.Group();
      this.crownStarGroup.add(spin);

      const shape = new THREE.Shape();
      for (let i = 0; i < 10; i++) {
        const a = -Math.PI / 2 + i * Math.PI / 5;
        const r = i % 2 ? 0.42 : 1;
        const px = Math.cos(a) * r, py = Math.sin(a) * r;
        if (i) shape.lineTo(px, py); else shape.moveTo(px, py);
      }
      shape.closePath();
      const geo = new THREE.ExtrudeGeometry(shape, { depth: 0.30, bevelEnabled: true, bevelThickness: 0.09, bevelSize: 0.075, bevelSegments: 2, curveSegments: 1 });
      geo.center();
      const starMat = new THREE.MeshBasicMaterial({ color: srgb('#ffe19a'), transparent: true, opacity: 0, fog: false });
      spin.add(new THREE.Mesh(geo, starMat));
      const innerMat = new THREE.MeshBasicMaterial({ color: srgb('#fff3c8'), transparent: true, opacity: 0, fog: false });
      const inner = new THREE.Mesh(geo, innerMat);
      inner.scale.setScalar(0.46);
      inner.rotation.z = Math.PI / 5;
      inner.position.z = 0.255;
      spin.add(inner);

      this.crownStar = { baseY, spin, starMat, innerMat, flareMat, haloMat };
      this.scene.add(this.crownStarGroup);
    }

    /* ------------------------------------------------------------------ *
     *  9. 极地特快蒸汽列车（环形铁轨 + 鎏金车头 + 节庆车厢 + 车头光束）
     * ------------------------------------------------------------------ */
    buildPolarExpressTrain() {
      const radius = 11.4;
      const group = new THREE.Group();

      const railMat = new THREE.MeshStandardMaterial({ color: srgb('#d9b672'), metalness: 0.86, roughness: 0.28, envMapIntensity: 1.3 });
      const bedMat = new THREE.MeshStandardMaterial({ color: srgb('#2b2038'), roughness: 0.9, metalness: 0.05 });
      const tieMat = new THREE.MeshStandardMaterial({ color: srgb('#4d2e2b'), roughness: 0.9 });
      const innerRail = new THREE.Mesh(new THREE.TorusGeometry(radius - 0.34, 0.05, 8, 128), railMat);
      const outerRail = new THREE.Mesh(new THREE.TorusGeometry(radius + 0.34, 0.05, 8, 128), railMat);
      for (const rail of [innerRail, outerRail]) {
        rail.rotation.x = Math.PI / 2;
        rail.position.y = 0.12;
        group.add(rail);
      }
      const bed = new THREE.Mesh(new THREE.TorusGeometry(radius, 0.46, 6, 128), bedMat);
      bed.rotation.x = Math.PI / 2;
      bed.position.y = 0.02;
      bed.scale.set(1, 1, 0.32);
      group.add(bed);
      const tieGeo = new THREE.BoxGeometry(0.86, 0.07, 0.17);
      const tieInst = new THREE.InstancedMesh(tieGeo, tieMat, 96);
      const dummy = new THREE.Object3D();
      for (let i = 0; i < 96; i++) {
        const a = (i / 96) * TAU;
        dummy.position.set(Math.cos(a) * radius, 0.075, Math.sin(a) * radius);
        dummy.rotation.set(0, -a, 0);
        dummy.updateMatrix();
        tieInst.setMatrixAt(i, dummy.matrix);
      }
      tieInst.instanceMatrix.needsUpdate = true;
      group.add(tieInst);

      // 车体材质（共享）
      const bodyRed = new THREE.MeshStandardMaterial({ color: srgb('#9b1f44'), roughness: 0.34, metalness: 0.36, envMapIntensity: 1.3 });
      const goldTrim = new THREE.MeshStandardMaterial({ color: srgb('#f2c96d'), roughness: 0.24, metalness: 0.88, envMapIntensity: 1.5 });
      const darkMetal = new THREE.MeshStandardMaterial({ color: srgb('#1d1624'), roughness: 0.5, metalness: 0.7 });
      const warmWindow = new THREE.MeshBasicMaterial({ color: srgb('#ffe6a3'), fog: false });
      const lampGlowTex = this.createSoftGlowTexture('rgba(255,236,180,0.9)', 'rgba(255,190,120,0.35)', 'rgba(255,150,90,0)');

      const wheelGeo = new THREE.CylinderGeometry(0.16, 0.16, 0.06, 12);
      wheelGeo.rotateZ(Math.PI / 2);

      const createCar = (isEngine) => {
        const car = new THREE.Group();
        const body = new THREE.Group();
        body.scale.setScalar(1.32);
        car.add(body);
        const wheels = [];
        const add = (mesh) => { body.add(mesh); return mesh; };

        if (isEngine) {
          const base = add(new THREE.Mesh(new THREE.BoxGeometry(0.74, 0.18, 1.8), darkMetal));
          base.position.y = 0.3;
          const boiler = add(new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.28, 1.05, 16), bodyRed));
          boiler.rotation.x = Math.PI / 2; boiler.position.set(0, 0.6, 0.24);
          const boilerFront = add(new THREE.Mesh(new THREE.CylinderGeometry(0.30, 0.30, 0.08, 16), goldTrim));
          boilerFront.rotation.x = Math.PI / 2; boilerFront.position.set(0, 0.6, 0.78);
          const dome = add(new THREE.Mesh(new THREE.SphereGeometry(0.12, 10, 8), goldTrim));
          dome.position.set(0, 0.86, 0.16);
          const cab = add(new THREE.Mesh(new THREE.BoxGeometry(0.70, 0.7, 0.62), bodyRed));
          cab.position.set(0, 0.7, -0.52);
          const roof = add(new THREE.Mesh(new THREE.BoxGeometry(0.80, 0.08, 0.76), goldTrim));
          roof.position.set(0, 1.08, -0.52);
          const win = add(new THREE.Mesh(new THREE.BoxGeometry(0.72, 0.26, 0.32), warmWindow));
          win.position.set(0, 0.77, -0.52);
          const chimney = add(new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.085, 0.48, 12), darkMetal));
          chimney.position.set(0, 1.0, 0.56);
          chimney.name = 'chimney';
          const lip = add(new THREE.Mesh(new THREE.TorusGeometry(0.12, 0.026, 8, 16), goldTrim));
          lip.rotation.x = Math.PI / 2; lip.position.set(0, 1.24, 0.56);
          const lamp = add(new THREE.Mesh(new THREE.SphereGeometry(0.11, 12, 12), warmWindow));
          lamp.position.set(0, 0.62, 0.84);
          const lampGlow = new THREE.Sprite(new THREE.SpriteMaterial({ map: lampGlowTex, transparent: true, opacity: 0.75, blending: THREE.AdditiveBlending, depthWrite: false, fog: false }));
          lampGlow.scale.set(1.5, 1.5, 1); lampGlow.position.set(0, 0.62, 0.92);
          body.add(lampGlow);
          const headLight = new THREE.PointLight(srgb('#ffdf9c'), 2.6, 9, 1.6);
          headLight.position.set(0, 0.7, 1.15);
          body.add(headLight);
          for (const zPos of [-0.58, 0.0, 0.54]) {
            for (const xPos of [-0.36, 0.36]) {
              const w = add(new THREE.Mesh(wheelGeo, goldTrim));
              w.position.set(xPos, 0.18, zPos);
              wheels.push(w);
            }
          }
        } else {
          const base = add(new THREE.Mesh(new THREE.BoxGeometry(0.70, 0.16, 1.5), darkMetal));
          base.position.y = 0.28;
          const cabin = add(new THREE.Mesh(new THREE.BoxGeometry(0.66, 0.6, 1.36), bodyRed));
          cabin.position.y = 0.64;
          const roof = add(new THREE.Mesh(new THREE.BoxGeometry(0.74, 0.08, 1.46), goldTrim));
          roof.position.y = 0.97;
          for (const z of [-0.42, 0, 0.42]) {
            for (const sx of [-0.335, 0.335]) {
              const w = add(new THREE.Mesh(new THREE.BoxGeometry(0.02, 0.24, 0.24), warmWindow));
              w.position.set(sx, 0.68, z);
            }
          }
          for (const zPos of [-0.46, 0.46]) {
            for (const xPos of [-0.36, 0.36]) {
              const w = add(new THREE.Mesh(wheelGeo, goldTrim));
              w.position.set(xPos, 0.18, zPos);
              wheels.push(w);
            }
          }
        }
        return { car, body, wheels, chimney: body.getObjectByName('chimney') || null };
      };

      const carObjs = [createCar(true), createCar(false), createCar(false), createCar(false)];
      const cars = carObjs.map(c => c.car);
      const wheels = carObjs.map(c => c.wheels);
      for (const car of cars) group.add(car);

      // 车头暖光光束（沿 +Z 前方展开的锥形体积光）
      const beamGeo = new THREE.ConeGeometry(1.35, 6.2, 20, 1, true);
      beamGeo.rotateX(-Math.PI / 2);
      beamGeo.translate(0, 0, 3.1);
      this.trainBeamUniforms = {
        uTime: { value: 0 },
        uColor: { value: srgb('#ffe2a8') }
      };
      const beamMat = new THREE.ShaderMaterial({
        uniforms: this.trainBeamUniforms,
        transparent: true,
        depthWrite: false,
        side: THREE.DoubleSide,
        blending: THREE.AdditiveBlending,
        vertexShader: `
          varying vec2 vUv;
          void main() {
            vUv = uv;
            gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
          }
        `,
        fragmentShader: `
          uniform float uTime;
          uniform vec3 uColor;
          varying vec2 vUv;
          void main() {
            float a = pow(max(0.0001, vUv.y), 2.4) * 0.16 * (0.86 + 0.14 * sin(uTime * 8.0));
            gl_FragColor = vec4(uColor, a);
          }
        `
      });
      const beam = new THREE.Mesh(beamGeo, beamMat);
      beam.position.set(0, 0.62 * 1.32, 0.86 * 1.32);
      carObjs[0].car.add(beam);
      beam.frustumCulled = false;

      this.scene.add(group);
      this.train = {
        radius, speed: 0.26, spacing: 0.262, angle: 0.6,
        cars, wheels, chimney: carObjs[0].chimney, chimneyWorld: new THREE.Vector3(0, 1.6, 0), group
      };
    }

    /* ------------------------------------------------------------------ *
     *  10. 车头烟囱蒸汽（GPU 生命周期粒子）
     * ------------------------------------------------------------------ */
    buildTrainSteamSystem() {
      const count = 90;
      const pos = new Float32Array(count * 3);
      const phase = new Float32Array(count);
      const seed = new Float32Array(count);
      for (let i = 0; i < count; i++) {
        pos[i * 3] = Math.random() - 0.5;
        pos[i * 3 + 1] = Math.random();
        pos[i * 3 + 2] = Math.random() - 0.5;
        phase[i] = i / count + Math.random() * 0.012;
        seed[i] = Math.random();
      }
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
      geo.setAttribute('aPhase', new THREE.BufferAttribute(phase, 1));
      geo.setAttribute('aSeed', new THREE.BufferAttribute(seed, 1));
      this.steamSystem = {
        uniforms: {
          uTime: { value: 0 },
          uPixelRatio: { value: this.drs.currentDpr },
          uOrigin: { value: new THREE.Vector3(0, 1.7, 0) },
          uColor: { value: srgb('#ffeff8') }
        }
      };
      const mat = new THREE.ShaderMaterial({
        uniforms: this.steamSystem.uniforms,
        transparent: true,
        depthWrite: false,
        blending: THREE.NormalBlending,
        vertexShader: `
          attribute float aPhase;
          attribute float aSeed;
          uniform float uTime;
          uniform float uPixelRatio;
          uniform vec3 uOrigin;
          varying float vAlpha;
          void main() {
            float life = fract(uTime * 0.60 + aPhase);
            vec3 p = uOrigin;
            p.x += (position.x + (aSeed - 0.5) * 0.5) * (0.35 + life * 2.8) + life * life * 1.1;
            p.y += life * (1.4 + aSeed * 1.6);
            p.z += (position.z + (aSeed - 0.5) * 0.5) * (0.35 + life * 2.8) - life * life * 0.9;
            p.y += sin(life * 6.0 + aSeed * 9.0) * 0.22 * life;
            vec4 mv = modelViewMatrix * vec4(p, 1.0);
            gl_Position = projectionMatrix * mv;
            gl_PointSize = clamp((0.45 + life * 2.0) * 40.0 * uPixelRatio * (12.0 / max(-mv.z, 1.0)), 4.0, 64.0);
            vAlpha = sin(life * 3.14159) * 0.26 * smoothstep(0.0, 0.08, life);
          }
        `,
        fragmentShader: `
          uniform vec3 uColor;
          varying float vAlpha;
          void main() {
            float d = length(gl_PointCoord - 0.5);
            if (d > 0.5) discard;
            float soft = smoothstep(0.5, 0.06, d);
            gl_FragColor = vec4(uColor, soft * vAlpha);
          }
        `
      });
      const pts = new THREE.Points(geo, mat);
      pts.frustumCulled = false;
      this.scene.add(pts);
      this.steamSystem.points = pts;
    }

    /* ------------------------------------------------------------------ *
     *  11. 全 GPU 环形烟花系统（6 个槽位循环复用，零运行时分配）
     * ------------------------------------------------------------------ */
    buildGpuFireworksSystem() {
      const SLOTS = 6, PER = 220, count = SLOTS * PER;
      const dir = new Float32Array(count * 3);
      const seed = new Float32Array(count * 2);
      const slot = new Float32Array(count);
      for (let s = 0; s < SLOTS; s++) {
        for (let i = 0; i < PER; i++) {
          const idx = s * PER + i;
          const z = Math.random() * 2 - 1;
          const t = Math.random() * TAU;
          const r = Math.sqrt(Math.max(0, 1 - z * z));
          const speed = 0.55 + Math.pow(Math.random(), 0.5) * 0.45;
          dir[idx * 3] = r * Math.cos(t) * speed;
          dir[idx * 3 + 1] = z * speed;
          dir[idx * 3 + 2] = r * Math.sin(t) * speed;
          seed[idx * 2] = Math.random();
          seed[idx * 2 + 1] = Math.random();
          slot[idx] = s;
        }
      }
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(count * 3), 3));
      geo.setAttribute('aDir', new THREE.BufferAttribute(dir, 3));
      geo.setAttribute('aSeed', new THREE.BufferAttribute(seed, 2));
      geo.setAttribute('aSlot', new THREE.BufferAttribute(slot, 1));
      const uniforms = {
        uTime: { value: 0 },
        uPixelRatio: { value: this.drs.currentDpr },
        uBurstTime: { value: new Float32Array(SLOTS).fill(-999) },
        uBurstPos: { value: Array.from({ length: SLOTS }, () => new THREE.Vector3(0, 16, -8)) },
        uBurstColor: { value: Array.from({ length: SLOTS }, () => new THREE.Color(1, 1, 1)) },
        uBurstScale: { value: new Float32Array(SLOTS).fill(1) }
      };
      const mat = new THREE.ShaderMaterial({
        uniforms,
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        vertexShader: `
          attribute vec3 aDir;
          attribute vec2 aSeed;
          attribute float aSlot;
          uniform float uTime;
          uniform float uPixelRatio;
          uniform float uBurstTime[6];
          uniform vec3 uBurstPos[6];
          uniform vec3 uBurstColor[6];
          uniform float uBurstScale[6];
          varying vec3 vColor;
          varying float vAlpha;
          void main() {
            float t = -999.0;
            vec3 bpos = vec3(0.0);
            vec3 bcol = vec3(1.0);
            float bscale = 1.0;
            for (int i = 0; i < 6; i++) {
              if (float(i) == aSlot) {
                t = uTime - uBurstTime[i];
                bpos = uBurstPos[i];
                bcol = uBurstColor[i];
                bscale = uBurstScale[i];
              }
            }
            float life = 1.9;
            float k = t / life;
            if (t < 0.0 || k > 1.0) {
              gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
              gl_PointSize = 0.0;
              vAlpha = 0.0;
              vColor = vec3(0.0);
              return;
            }
            float drag = 1.0 - exp(-t * 2.3);
            float travel = drag * 13.5 * bscale * (0.55 + aSeed.x * 0.75);
            vec3 p = bpos + aDir * travel;
            p.y -= t * t * 1.25 * (0.6 + aSeed.y * 0.6);
            p.x += sin(t * 3.0 + aSeed.x * 20.0) * 0.14;
            vec4 mv = modelViewMatrix * vec4(p, 1.0);
            gl_Position = projectionMatrix * mv;
            float tw = 0.55 + 0.45 * sin(t * 22.0 + aSeed.y * 30.0);
            gl_PointSize = clamp((7.0 + aSeed.x * 6.0) * (1.0 - k * 0.45) * (0.6 + tw * 0.5) * uPixelRatio * (30.0 / max(-mv.z, 1.0)), 1.5, 26.0);
            vColor = mix(bcol, vec3(1.0, 0.96, 0.9), 0.10 + 0.34 * tw * (1.0 - k));
            vAlpha = pow(1.0 - k, 0.85) * (0.72 + 0.28 * tw) * smoothstep(0.0, 0.03, k) * (1.0 + 1.4 * exp(-k * 14.0));
          }
        `,
        fragmentShader: `
          varying vec3 vColor;
          varying float vAlpha;
          void main() {
            if (vAlpha <= 0.01) discard;
            vec2 uv = gl_PointCoord - 0.5;
            float d = length(uv);
            if (d > 0.5) discard;
            float core = pow(max(0.0001, 1.0 - d * 2.0), 2.2);
            float spike = (exp(-abs(uv.y) * 26.0) * exp(-abs(uv.x) * 5.0) + exp(-abs(uv.x) * 26.0) * exp(-abs(uv.y) * 5.0)) * 0.35;
            gl_FragColor = vec4(vColor + vec3(1.0) * core * 0.4, clamp((core + spike) * vAlpha, 0.0, 1.0));
          }
        `
      });
      const pts = new THREE.Points(geo, mat);
      pts.frustumCulled = false;
      this.scene.add(pts);
      this.fwColors = ['#ff7fb6', '#ffd98a', '#9fd0ff', '#ffa6d0', '#b9ffe0', '#fff1c9'].map(srgb);
      this.fwSystem = {
        uniforms, points: pts, next: 0, slots: SLOTS,
        launch(x, y, z, color, scale, delay) {
          const s = this.next;
          this.next = (this.next + 1) % this.slots;
          uniforms.uBurstTime.value[s] = uniforms.uTime.value + (delay || 0);
          uniforms.uBurstPos.value[s].set(x, y, z);
          uniforms.uBurstColor.value[s].copy(color);
          uniforms.uBurstScale.value[s] = scale || 1;
        }
      };
    }

    /* ------------------------------------------------------------------ *
     *  12. 全 GPU 天灯系统
     * ------------------------------------------------------------------ */
    buildGpuLanternSystem() {
      const count = 46;
      const seed = new Float32Array(count * 4);
      for (let i = 0; i < count; i++) {
        seed[i * 4] = Math.random() * TAU;
        seed[i * 4 + 1] = 9 + Math.random() * 16;
        seed[i * 4 + 2] = 0.028 + Math.random() * 0.022;
        seed[i * 4 + 3] = Math.random();
      }
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(count * 3), 3));
      geo.setAttribute('aSeed', new THREE.BufferAttribute(seed, 4));
      this.lanternSystem = {
        uniforms: {
          uTime: { value: 0 },
          uPixelRatio: { value: this.drs.currentDpr },
          uLaunch: { value: -999 },
          uColorA: { value: srgb('#ffb057') },
          uColorB: { value: srgb('#ffe3a8') }
        }
      };
      const mat = new THREE.ShaderMaterial({
        uniforms: this.lanternSystem.uniforms,
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        vertexShader: `
          attribute vec4 aSeed;
          uniform float uTime;
          uniform float uPixelRatio;
          uniform float uLaunch;
          varying float vAlpha;
          varying float vFlick;
          void main() {
            float startDelay = aSeed.w * 1.8;
            float life = (uTime - uLaunch) * aSeed.z - startDelay;
            float alive = step(0.0, life) * step(life, 1.0);
            float ang = aSeed.x + life * 0.5 + sin(life * 9.0 + aSeed.w * 20.0) * 0.05;
            float r = aSeed.y + life * 4.5;
            vec3 p = vec3(cos(ang) * r, 0.9 + life * 27.0, sin(ang) * r - life * 5.0);
            p.x += sin(uTime * 0.7 + aSeed.w * 30.0) * 0.6;
            vec4 mv = modelViewMatrix * vec4(p, 1.0);
            gl_Position = projectionMatrix * mv;
            vFlick = 0.72 + 0.28 * sin(uTime * 7.0 + aSeed.w * 40.0);
            gl_PointSize = clamp((2.2 + life * 1.6) * 34.0 * uPixelRatio * (12.0 / max(-mv.z, 1.0)), 2.0, 58.0) * alive;
            vAlpha = alive * smoothstep(0.0, 0.05, life) * smoothstep(1.0, 0.84, life);
          }
        `,
        fragmentShader: `
          uniform vec3 uColorA;
          uniform vec3 uColorB;
          varying float vAlpha;
          varying float vFlick;
          void main() {
            if (vAlpha <= 0.01) discard;
            vec2 uv = gl_PointCoord - 0.5;
            float d = length(uv * vec2(1.32, 1.0));
            float body = smoothstep(0.5, 0.14, d);
            float halo = pow(max(0.0001, 1.0 - length(uv) * 2.0), 2.4);
            float core = smoothstep(0.2, 0.0, length(uv - vec2(0.0, 0.08)));
            vec3 col = mix(uColorA, uColorB, body * 0.85 + core * 0.6) * (0.9 + vFlick * 0.35);
            gl_FragColor = vec4(col, clamp(body * 0.85 + halo * 0.42, 0.0, 1.0) * vAlpha * (0.8 + vFlick * 0.2));
          }
        `
      });
      const pts = new THREE.Points(geo, mat);
      pts.frustumCulled = false;
      this.scene.add(pts);
      this.lanternSystem.points = pts;
    }

    /* ------------------------------------------------------------------ *
     *  13. 调回原版清透舒展的浪漫雪境密度（支持 3 档细腻雪量切换）
     * ------------------------------------------------------------------ */
    buildSnowfall() {
      const count = window.innerWidth < 768 ? 850 : 1450;
      const pos = new Float32Array(count * 3);
      const speed = new Float32Array(count);
      const phase = new Float32Array(count);
      const order = new Float32Array(count);

      for (let i = 0; i < count; i++) {
        pos[i * 3] = (Math.random() - 0.5) * 72;
        pos[i * 3 + 1] = Math.random() * 28;
        pos[i * 3 + 2] = (Math.random() - 0.5) * 72;
        speed[i] = 0.65 + Math.random() * 1.25;
        phase[i] = Math.random() * Math.PI * 2;
        order[i] = i / count;
      }

      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
      geo.setAttribute('aSpeed', new THREE.BufferAttribute(speed, 1));
      geo.setAttribute('aPhase', new THREE.BufferAttribute(phase, 1));
      geo.setAttribute('aOrder', new THREE.BufferAttribute(order, 1));

      this.snowUniforms = {
        uTime: { value: 0 },
        uDensity: { value: this.snowDensity },
        uColor: { value: this.currentTheme.snow.clone() },
        uPixelRatio: { value: this.drs.currentDpr }
      };

      const mat = new THREE.ShaderMaterial({
        uniforms: this.snowUniforms,
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        vertexShader: `
          attribute float aSpeed;
          attribute float aPhase;
          attribute float aOrder;
          uniform float uTime;
          uniform float uDensity;
          uniform float uPixelRatio;
          varying float vAlpha;
          void main() {
            float snowVisible = step(aOrder, clamp(uDensity * 0.58, 0.24, 1.0));
            vec3 pos = position;
            pos.y = mod(pos.y - uTime * aSpeed, 28.0);
            pos.x += sin(uTime * 0.52 + aPhase) * 1.15;
            pos.z += cos(uTime * 0.44 + aPhase) * 1.15;
            vec4 mv = modelViewMatrix * vec4(pos, 1.0);
            gl_Position = projectionMatrix * mv;
            gl_PointSize = clamp((11.2 + aSpeed * 4.2) * uPixelRatio / max(-mv.z, 1.0), 1.2, 8.8) * snowVisible;
            vAlpha = snowVisible * smoothstep(0.0, 2.2, pos.y) * smoothstep(28.0, 24.5, pos.y) * 0.62;
          }
        `,
        fragmentShader: `
          uniform vec3 uColor;
          varying float vAlpha;
          void main() {
            if (vAlpha <= 0.01) discard;
            float d = length(gl_PointCoord - 0.5);
            if (d > 0.5) discard;
            float soft = pow(max(0.0001, 1.0 - d * 2.0), 1.85);
            gl_FragColor = vec4(uColor, soft * vAlpha);
          }
        `
      });
      this.scene.add(new THREE.Points(geo, mat));
    }

    /* ------------------------------------------------------------------ *
     *  14. 玫瑰园萤火微光
     * ------------------------------------------------------------------ */
    buildRomanticFireflies() {
      const compact = window.innerWidth < 768;
      const count = compact ? 320 : 560;
      const pos = new Float32Array(count * 3);
      const phase = new Float32Array(count);
      const seed = new Float32Array(count);
      for (let i = 0; i < count; i++) {
        const a = Math.random() * TAU;
        const r = 15.5 + Math.random() * 11.5;
        pos[i * 3] = Math.cos(a) * r;
        pos[i * 3 + 1] = 0.35 + Math.random() * 4.4;
        pos[i * 3 + 2] = Math.sin(a) * r;
        phase[i] = Math.random() * TAU;
        seed[i] = Math.random();
      }
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
      geo.setAttribute('aPhase', new THREE.BufferAttribute(phase, 1));
      geo.setAttribute('aSeed', new THREE.BufferAttribute(seed, 1));
      this.fireflyUniforms = {
        uTime: { value: 0 },
        uPixelRatio: { value: this.drs.currentDpr },
        uColorA: { value: srgb('#ffd98a') },
        uColorB: { value: srgb('#ff9cc8') }
      };
      const mat = new THREE.ShaderMaterial({
        uniforms: this.fireflyUniforms,
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        vertexShader: `
          attribute float aPhase;
          attribute float aSeed;
          uniform float uTime;
          uniform float uPixelRatio;
          varying float vAlpha;
          varying float vMix;
          void main() {
            vec3 p = position;
            float t = uTime * (0.35 + aSeed * 0.4);
            p.x += sin(t + aPhase) * 0.9 + sin(t * 2.3 + aPhase * 2.0) * 0.3;
            p.z += cos(t * 0.9 + aPhase * 1.7) * 0.9;
            p.y += sin(t * 1.3 + aPhase * 3.1) * 0.5;
            vec4 mv = modelViewMatrix * vec4(p, 1.0);
            gl_Position = projectionMatrix * mv;
            float blink = pow(0.5 + 0.5 * sin(uTime * (1.4 + aSeed * 2.2) + aPhase * 5.0), 2.2);
            gl_PointSize = clamp((3.0 + blink * 5.0) * uPixelRatio * (16.0 / max(-mv.z, 1.0)), 1.2, 9.0);
            vAlpha = (0.25 + blink * 0.75) * smoothstep(0.35, 1.0, p.y / 4.75 + 0.15);
            vMix = aSeed;
          }
        `,
        fragmentShader: `
          uniform vec3 uColorA;
          uniform vec3 uColorB;
          varying float vAlpha;
          varying float vMix;
          void main() {
            float d = length(gl_PointCoord - 0.5);
            if (d > 0.5) discard;
            float g = pow(max(0.0001, 1.0 - d * 2.0), 2.3);
            gl_FragColor = vec4(mix(uColorA, uColorB, vMix) * (1.0 + g * 0.6), g * vAlpha * 0.85);
          }
        `
      });
      const pts = new THREE.Points(geo, mat);
      pts.frustumCulled = false;
      this.scene.add(pts);
    }

    prewarmShaders() {
      const prevBalloon = this.heartBalloonGroup ? this.heartBalloonGroup.visible : false;
      const prevCore = this.heartCoreGroup ? this.heartCoreGroup.visible : false;
      const prevCrown = this.crownStarGroup ? this.crownStarGroup.visible : true;
      if (this.heartBalloonGroup) this.heartBalloonGroup.visible = true;
      if (this.heartCoreGroup) this.heartCoreGroup.visible = true;
      if (this.crownStarGroup) this.crownStarGroup.visible = true;
      try {
        this.renderer.compile(this.scene, this.camera);
      } catch (_) {}
      if (this.heartBalloonGroup) this.heartBalloonGroup.visible = prevBalloon;
      if (this.heartCoreGroup) this.heartCoreGroup.visible = prevCore;
      if (this.crownStarGroup) this.crownStarGroup.visible = prevCrown;
    }

    /* ------------------------------------------------------------------ *
     *  双峰「扑通-扑通」心跳
     * ------------------------------------------------------------------ */
    computeHeartbeat(t) {
      const cycle = t % 1.15;
      const lub = Math.exp(-Math.pow((cycle - 0.16) / 0.055, 2));
      const dub = 0.72 * Math.exp(-Math.pow((cycle - 0.34) / 0.065, 2));
      return lub + dub;
    }

    /* ------------------------------------------------------------------ *
     *  像素比与尺寸
     * ------------------------------------------------------------------ */
    applyDynamicPixelRatio(dpr) {
      this.drs.currentDpr = dpr;
      const w = window.innerWidth;
      const h = window.innerHeight;
      this.renderer.setPixelRatio(dpr);
      this.renderer.setSize(w, h);
      if (this.composer) {
        this.composer.setPixelRatio(dpr);
        this.composer.setSize(w, h);
      }
      if (this.bloomPass) {
        this.bloomPass.resolution.set(Math.max(1, Math.floor(w * 0.5)), Math.max(1, Math.floor(h * 0.5)));
      }
      const prList = [
        this.treeUniforms, this.greetingUniforms, this.starfieldUniforms, this.petalUniforms,
        this.forestLightsUniforms, this.snowUniforms, this.fireflyUniforms,
        this.lampGlowUniforms,
        this.fwSystem && this.fwSystem.uniforms,
        this.steamSystem && this.steamSystem.uniforms,
        this.lanternSystem && this.lanternSystem.uniforms
      ];
      for (const u of prList) {
        if (u && u.uPixelRatio) u.uPixelRatio.value = dpr;
      }
    }

    onResize() {
      const w = window.innerWidth;
      const h = window.innerHeight;
      this.camera.aspect = w / h;
      this.camera.updateProjectionMatrix();
      this.drs.maxDpr = Math.min(window.devicePixelRatio || 1, 1.5);
      this.drs.currentDpr = Math.min(this.drs.currentDpr, this.drs.maxDpr);
      this.applyDynamicPixelRatio(this.drs.currentDpr);

      // 横竖屏切换时重排「圣诞快乐」书法粒子
      const layout = this.computeGreetingLayout();
      if (!this.greetingLayout || layout.vertical !== this.greetingLayout.vertical) {
        this.greetingLayout = layout;
        this.sampleGreeting();
      }
      this.updateCamera();
    }

    resize() {
      this.onResize();
    }

    /* ------------------------------------------------------------------ *
     *  相机轨道（由控制器传入平滑后的 pose：yaw / pitch / zoom）
     * ------------------------------------------------------------------ */
    updateCamera() {
      const o = this.orbit;
      const aspect = this.camera.aspect;
      const halfV = Math.tan(THREE.MathUtils.degToRad(this.camera.fov * 0.5));
      const base = Math.max(21.0, 5.6 / (halfV * aspect));
      const dist = base / Math.max(0.5, o.zoom);
      const yaw = Math.max(-1.15, Math.min(1.15, o.spin));
      const pitch = 0.045 + Math.max(-0.33, Math.min(0.37, o.tilt)) * 0.85;
      const g = this.morphCurrent.galaxy;
      const gEase = g * g * (3 - 2 * g);
      const ty = 5.4;
      this.camera.position.set(Math.sin(yaw) * Math.cos(pitch) * dist, ty + Math.sin(pitch) * dist + gEase * 1.4, Math.cos(yaw) * Math.cos(pitch) * dist);
      this.camera.lookAt(0, ty + gEase * 10.2, 0);
      this.camera.updateMatrixWorld(true);
    }

    setOrbit(spin, tilt, zoom) {
      this.orbit.spin = spin;
      this.orbit.tilt = tilt;
      this.orbit.zoom = zoom;
    }

    /* ------------------------------------------------------------------ *
     *  供开场叠加层（Starlight）对齐用的屏幕投影信息
     * ------------------------------------------------------------------ */
    metrics() {
      const cam = this.camera;
      const w = window.innerWidth, h = window.innerHeight;
      const savedPos = cam.position.clone();
      const savedQuat = cam.quaternion.clone();
      const savedAspect = cam.aspect;
      cam.aspect = w / h;
      cam.updateProjectionMatrix();
      const halfV = Math.tan(THREE.MathUtils.degToRad(cam.fov * 0.5));
      const base = Math.max(21.0, 5.6 / (halfV * cam.aspect));
      const pitch = 0.045;
      cam.position.set(0, 5.4 + Math.sin(pitch) * base, Math.cos(pitch) * base);
      cam.lookAt(0, 5.4, 0);
      cam.updateMatrixWorld(true);
      const v = new THREE.Vector3();
      const proj = (x, y, z) => {
        v.set(x, y, z).project(cam);
        return { x: (v.x * 0.5 + 0.5) * w, y: (-v.y * 0.5 + 0.5) * h };
      };
      const top = proj(0, 12.1, 0);
      const bottom = proj(0, 0.35, 0);
      const L = this.greetingLayout;
      const left = proj(L.left.x, L.left.y, L.left.z);
      const right = proj(L.right.x, L.right.y, L.right.z);
      const edge = proj(L.left.x + L.G, L.left.y, L.left.z);
      const ppu = Math.abs(edge.x - left.x) / L.G;
      cam.position.copy(savedPos);
      cam.quaternion.copy(savedQuat);
      cam.aspect = savedAspect;
      cam.updateProjectionMatrix();
      cam.updateMatrixWorld(true);
      return {
        tree: { cy: (top.y + bottom.y) / 2, s: (bottom.y - top.y) / 0.916 },
        greeting: { vertical: L.vertical, offset: (right.x - left.x) / 2, font: L.G * ppu, cy: (left.y + right.y) / 2 }
      };
    }

    /* ------------------------------------------------------------------ *
     *  对外控制
     * ------------------------------------------------------------------ */
    setVisible(visible) {
      this.visible = visible;
    }

    replayIntro() {
      this.introElapsed = 0;
      this.greetingOn = false;
      this.greetingStage = 0;
      this.greetingFireworkFired = false;
      this.shimmer = -1;
      this.morphCurrent.heart = 0; this.morphCurrent.galaxy = 0;
      this.morphTarget.heart = 0; this.morphTarget.galaxy = 0;
      if (this.greetingUniforms) {
        this.greetingUniforms.uVisibility.value = 0;
        this.greetingUniforms.uShimmer.value = 0;
      }
      if (this.treeUniforms) this.treeUniforms.uIntroGrowth.value = 0;
      if (this.bloomPass) this.bloomPass.strength = 0.56;
      this.renderer.toneMappingExposure = 1.10;
      if (this.outputPass) this.outputPass.uniforms.uExposure.value = 1.10;
    }

    skipIntro() {
      this.introElapsed = 12;
      this.greetingStage = 1;
      this.greetingOn = true;
      this.greetingFireworkFired = true;
      this.shimmer = -1;
      if (this.greetingUniforms) {
        this.greetingUniforms.uVisibility.value = 1;
        this.greetingUniforms.uShimmer.value = 0;
      }
      if (this.treeUniforms) this.treeUniforms.uIntroGrowth.value = 1;
    }

    setMode(name) {
      this.morphTarget.heart = name === 'heart' ? 1 : 0;
      this.morphTarget.galaxy = name === 'galaxy' ? 1 : 0;
    }

    setTheme(index) {
      const t = THEMES[((index % THEMES.length) + THEMES.length) % THEMES.length];
      this.themeIndex = THEMES.indexOf(t);
      this.currentTheme = t;
      if (this.skyUniforms) {
        this.skyUniforms.uTop.value.copy(t.skyTop);
        this.skyUniforms.uMid.value.copy(t.skyMid);
        this.skyUniforms.uHorizon.value.copy(t.skyHorizon);
        this.skyUniforms.uGlow.value.copy(t.glow);
      }
      if (this.auroraUniforms) {
        this.auroraUniforms.uColorA.value.copy(t.auroraA);
        this.auroraUniforms.uColorB.value.copy(t.auroraB);
      }
      if (this.lakeRippleUniforms) this.lakeRippleUniforms.uGlowColor.value.copy(t.lakeGlow).multiplyScalar(0.45);
      if (this.treeUniforms) {
        this.treeUniforms.uColorA.value.copy(t.foliageA);
        this.treeUniforms.uColorB.value.copy(t.foliageB);
        this.treeUniforms.uColorC.value.copy(t.foliageC);
      }
      if (this.snowUniforms) this.snowUniforms.uColor.value.copy(t.snow);
      if (this.starfieldUniforms) {
        this.starfieldUniforms.uColorA.value.copy(t.starA);
        this.starfieldUniforms.uColorB.value.copy(t.starB);
      }
      if (this.mountainUniforms) {
        this.mountainUniforms.uBase.value.copy(t.mountainBase);
        this.mountainUniforms.uSnow.value.copy(t.mountainSnow);
        this.mountainUniforms.uGlow.value.copy(t.auroraB);
      }
      if (this.roseUniforms) this.roseUniforms.uAccent.value.copy(t.foliageB);
      if (this.moon) this.moon.material.color.copy(t.moon);
      if (this.scene.fog) this.scene.fog.color.copy(t.fog);
      this.renderer.setClearColor(t.clear, 1);
    }

    setSnow(density) {
      this.snowDensityTarget = density;
    }

    setGreeting(on) {
      this.greetingOn = !!on;
    }

    firework() {
      const fw = this.fwSystem;
      if (!fw) return;
      const aspect = window.innerWidth / window.innerHeight;
      const maxX = Math.min(16, 4.2 + aspect * 6.6);
      for (let i = 0; i < 3; i++) {
        const side = i % 2 ? 1 : -1;
        const x = side * (2.5 + Math.random() * (maxX - 2.5));
        const y = 11.0 + Math.random() * 6.5;
        const z = -16 + Math.random() * 14;
        fw.launch(x, y, z, this.fwColors[(Math.random() * this.fwColors.length) | 0], 0.82 + Math.random() * 0.4, i * 0.3 + Math.random() * 0.12);
      }
    }

    lantern() {
      if (this.lanternSystem) this.lanternSystem.uniforms.uLaunch.value = this.elapsed;
    }

    inkChanged() {
      if (this.greetingLayout) this.sampleGreeting();
    }

    updateTrain(dt) {
      const tr = this.train;
      if (!tr) return;
      tr.angle += dt * tr.speed;
      const R = tr.radius;
      for (let i = 0; i < tr.cars.length; i++) {
        const car = tr.cars[i];
        const a = tr.angle - i * tr.spacing;
        const na = a + 0.04;
        car.position.set(Math.cos(a) * R, 0.09, Math.sin(a) * R);
        car.lookAt(Math.cos(na) * R, 0.09, Math.sin(na) * R);
        const ws = tr.wheels[i];
        if (ws) for (const w of ws) w.rotation.x -= dt * tr.speed * R / 0.21;
      }
      if (tr.chimney) {
        tr.chimney.getWorldPosition(tr.chimneyWorld);
        if (this.steamSystem) this.steamSystem.uniforms.uOrigin.value.copy(tr.chimneyWorld);
      }
    }

    /* ------------------------------------------------------------------ *
     *  主循环（由 night.js 驱动，dt 为秒）
     * ------------------------------------------------------------------ */
    frame(dt) {
      if (!this.active) return;
      const rawDt = dt;
      const dtc = Math.min(dt, 0.05);
      this.elapsed += dtc;
      const elapsed = this.elapsed;
      const heartbeat = this.computeHeartbeat(elapsed);

      // 智能动态分辨率 (DRS)：紧盯 60fps 帧时间，负载偏高时即时柔和降噪保流畅，充裕时回升锐度
      if (rawDt > 0 && rawDt < 0.25) {
        this.drs.emaDt = this.drs.emaDt * 0.90 + rawDt * 0.10;
        this.drs.checkTimer += dtc;
        if (this.drs.checkTimer >= 1.0) {
          this.drs.checkTimer = 0;
          if (this.drs.emaDt > 0.020 && this.drs.currentDpr > this.drs.minDpr + 0.04) {
            this.applyDynamicPixelRatio(Math.max(this.drs.minDpr, +(this.drs.currentDpr - 0.12).toFixed(2)));
          } else if (this.drs.emaDt < 0.0155 && this.drs.currentDpr < this.drs.maxDpr - 0.04) {
            this.applyDynamicPixelRatio(Math.min(this.drs.maxDpr, +(this.drs.currentDpr + 0.08).toFixed(2)));
          }
        }
      }

      // 1. 约 10 秒电影级浪漫开场编排 + 十秒之后全场景光影柔和收敛（更耐看、不刺眼）
      this.introElapsed += dtc;
      const introTreeGrowth = Math.min(1, this.introElapsed / 3.4);
      if (this.treeUniforms) {
        this.treeUniforms.uIntroGrowth.value = 1 - Math.pow(1 - introTreeGrowth, 2.6);
      }

      const settleP = Math.max(0, Math.min(1, (this.introElapsed - 9.6) / 2.4));
      const settleEase = settleP * settleP * (3 - 2 * settleP);
      if (this.bloomPass) {
        this.bloomPass.strength = 0.56 - 0.18 * settleEase;
      }
      if (this.renderer) {
        this.renderer.toneMappingExposure = 1.10 - 0.07 * settleEase;
      }
      if (this.outputPass) {
        this.outputPass.uniforms.uExposure.value = this.renderer.toneMappingExposure;
      }

      // 书法粒子「圣诞快乐」：8.45s 起淡入，随后一道流光自下而上扫过并放出一朵烟花
      if (this.greetingStage === 0 && this.introElapsed >= 8.45) {
        this.greetingStage = 1;
        this.greetingOn = true;
        this.shimmer = 0;
      }

      // 2. 全场景共享 Uniform 推进
      if (this.skyUniforms) this.skyUniforms.uTime.value = elapsed;
      if (this.starfieldUniforms) this.starfieldUniforms.uTime.value = elapsed;
      if (this.auroraUniforms) this.auroraUniforms.uTime.value = elapsed;
      if (this.lakeRippleUniforms) {
        this.lakeRippleUniforms.uTime.value = elapsed;
        this.lakeRippleUniforms.uHeartPulse.value = this.morphCurrent.heart * (0.35 + heartbeat * 0.65);
      }
      if (this.mountainUniforms) this.mountainUniforms.uTime.value = elapsed;
      if (this.roseUniforms) this.roseUniforms.uTime.value = elapsed;
      if (this.petalUniforms) this.petalUniforms.uTime.value = elapsed;
      if (this.forestLightsUniforms) this.forestLightsUniforms.uTime.value = elapsed;
      if (this.lampGlowUniforms) this.lampGlowUniforms.uTime.value = elapsed;
      if (this.snowUniforms) {
        this.snowUniforms.uTime.value = elapsed;
        this.snowUniforms.uDensity.value += (this.snowDensityTarget - this.snowUniforms.uDensity.value) * (1 - Math.exp(-dtc * 3));
      }
      if (this.fireflyUniforms) this.fireflyUniforms.uTime.value = elapsed;
      if (this.trainBeamUniforms) this.trainBeamUniforms.uTime.value = elapsed;
      if (this.ribbonUniforms) this.ribbonUniforms.uTime.value = elapsed;
      if (this.greetingUniforms) this.greetingUniforms.uTime.value = elapsed;
      if (this.fwSystem) this.fwSystem.uniforms.uTime.value = elapsed;
      if (this.lanternSystem) this.lanternSystem.uniforms.uTime.value = elapsed;

      // 3. 三态粒子变形帧率无关指数平滑插值（丝滑流体质感）
      const mRate = 1 - Math.exp(-dtc * 3.1);
      this.morphCurrent.heart += (this.morphTarget.heart - this.morphCurrent.heart) * mRate;
      this.morphCurrent.galaxy += (this.morphTarget.galaxy - this.morphCurrent.galaxy) * mRate;
      const mc = this.morphCurrent;
      const treeVis = Math.max(0, 1 - Math.max(mc.heart, mc.galaxy));

      if (this.treeUniforms) {
        this.treeUniforms.uTime.value = elapsed;
        this.treeUniforms.uMorphHeart.value = mc.heart;
        this.treeUniforms.uMorphGalaxy.value = mc.galaxy;
        this.treeUniforms.uHeartBeat.value = heartbeat;
      }
      // 漫天星河形态下自动隐藏水面倒影，省去无效过绘制
      if (this.reflTreePts) {
        this.reflTreePts.visible = mc.galaxy < 0.65;
      }
      if (this.ornamentUniforms) {
        this.ornamentUniforms.uTime.value = elapsed;
        this.ornamentUniforms.uMorphHeart.value = mc.heart;
        this.ornamentUniforms.uMorphGalaxy.value = mc.galaxy;
        this.ornamentUniforms.uHeartBeat.value = heartbeat;
      }
      if (this.ribbonUniforms) this.ribbonUniforms.uVisibility.value = treeVis;
      if (this.ribbonGroup) this.ribbonGroup.visible = treeVis > 0.02;

      // 星冠：随圣诞树形态显隐
      if (this.crownStarGroup && this.crownStar) {
        const cs = this.crownStar;
        this.crownStarGroup.visible = treeVis > 0.01;
        if (this.crownStarGroup.visible) {
          const R = 0.62 * (0.55 + 0.45 * treeVis);
          this.crownStarGroup.position.y = cs.baseY + Math.sin(elapsed * 2.1) * 0.07;
          this.crownStarGroup.scale.setScalar(R);
          cs.spin.rotation.y = 0.36 * Math.sin(elapsed * 0.85);
          cs.spin.rotation.z = 0.07 * Math.sin(elapsed * 1.35);
          cs.starMat.opacity = treeVis;
          cs.innerMat.opacity = treeVis * 0.96;
          cs.flareMat.opacity = treeVis * (0.48 + 0.16 * Math.sin(elapsed * 2.6));
          cs.flareMat.rotation = elapsed * 0.22;
          cs.haloMat.opacity = treeVis * 0.52;
        }
      }

      // 书法粒子显隐与流光
      if (this.greetingUniforms) {
        const gu = this.greetingUniforms;
        const morphHide = 1 - Math.min(1, Math.max(mc.heart, mc.galaxy) * 1.6);
        const target = (this.greetingOn ? 1 : 0) * morphHide;
        gu.uVisibility.value += (target - gu.uVisibility.value) * (1 - Math.exp(-dtc * 2.6));
        if (this.shimmer >= 0 && this.shimmer < 1) {
          this.shimmer = Math.min(1.001, this.shimmer + dtc / 1.8);
          gu.uShimmer.value = Math.min(1, this.shimmer);
          if (this.shimmer >= 1 && !this.greetingFireworkFired) {
            this.greetingFireworkFired = true;
            this.firework();
          }
        }
      }

      // 4. 流星
      if (this.meteors) {
        for (const m of this.meteors) {
          const local = (elapsed + m.offset) % m.period;
          if (local < m.life) {
            const k = local / m.life;
            const px = m.start.x + m.dir.x * m.speed * local;
            const py = m.start.y + m.dir.y * m.speed * local;
            const pz = m.start.z + m.dir.z * m.speed * local;
            m.mesh.position.set(px, py, pz);
            m.mesh.rotation.set(0, 0, Math.atan2(m.dir.x, -m.dir.y));
            m.mesh.scale.set(1, 1 + k * 0.5, 1);
            m.mat.opacity = Math.sin(Math.PI * Math.min(1, k * 1.12)) * 0.9;
            m.mesh.visible = true;
          } else if (m.mesh.visible) {
            m.mesh.visible = false;
          }
        }
      }

      // 5. 列车与蒸汽
      this.updateTrain(dtc);
      if (this.steamSystem) this.steamSystem.uniforms.uTime.value = elapsed;

      // 6. 3D 跳动气球爱心状态切换（全部气球与金丝带 100% 由 GPU 驱动）
      const hv = mc.heart;
      if (this.heartCoreGroup) {
        this.heartCoreGroup.visible = hv > 0.02;
        if (hv > 0.02) {
          const coreScale = 8.0 + heartbeat * 4.0;
          this.heartCoreSprite.scale.set(coreScale, coreScale, 1);
          this.heartCoreSprite.material.opacity = hv * (0.42 + heartbeat * 0.36);
        }
      }
      if (this.heartBalloonGroup && this.balloonUniforms) {
        this.heartBalloonGroup.visible = hv > 0.015;
        if (hv > 0.015) {
          const popLinear = Math.min(1, Math.max(0, (hv - 0.04) / 0.88));
          this.balloonUniforms.uTime.value = elapsed;
          this.balloonUniforms.uPop.value = 1 - Math.pow(1 - popLinear, 3);
          this.balloonUniforms.uHeartBeat.value = heartbeat;
        }
      }

      // 7. 相机轨道
      this.updateCamera();

      if (!this.visible) return;
      this.composer.render();
    }
  }

  return {
    create: container => new Stage(container),
    themeNames: THEMES.map(t => t.name)
  };
})();
