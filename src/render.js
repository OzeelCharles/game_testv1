// Pipeline de rendu HDR : scène -> AO -> particules douces -> arme -> bloom -> étalonnage.
import * as THREE from 'three';
import { A } from './assets.js';
import { G, clamp, settings, V } from './core.js';
import { Batch, proxies, ombres } from './mesh.js';
import { Crowd } from './crowd.js';

// sh : ombres recalculées une image sur sh ; half : fumées en demi-résolution ; lod : portée des sacs détaillés ; min : plancher de la résolution dynamique
export const QUALITY = {
  low: { cap: 0.8, samples: 0, shadow: 2048, range: 38, ao: false, rays: false, sh: 2, grass: 0.3, half: true, lod: 0.4, min: 0.6, label: 'Basse' },
  medium: { cap: 1, samples: 2, shadow: 2048, range: 45, ao: true, rays: true, grass: 0.6, half: true, lod: 0.7, min: 0.6, label: 'Moyenne' },
  high: { cap: 1.25, samples: 4, shadow: 4096, range: 58, ao: true, rays: true, grass: 1, half: true, lod: 1, min: 0.6, label: 'Haute' },
  ultra: { cap: 2, samples: 4, shadow: 4096, range: 62, ao: true, rays: true, grass: 1, half: false, lod: 1.5, min: 0.7, label: 'Ultra' },
};
export const Q = () => QUALITY[settings.quality] || QUALITY.high;

// Brume : densité, part de lueur côté soleil (le terrain, les objets et les fumées partagent ces valeurs)
export const FOG = { d: 0.0054, sun: 0.55 };
const glv = v => `vec3(${v.x.toFixed(5)},${v.y.toFixed(5)},${v.z.toFixed(5)})`;
const FSV = 'varying vec2 vUv; void main(){ vUv=uv; gl_Position=vec4(position.xy,0.,1.); }';

export class Renderer {
  constructor(canvas) {
    const r = this.r = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance', stencil: false, depth: false }); // la scène a ses propres cibles : le canevas ne reçoit que l'image finale
    r.toneMapping = THREE.NoToneMapping; r.shadowMap.enabled = true; r.shadowMap.type = THREE.PCFShadowMap; r.autoClear = false; r.info.autoReset = false;
    // Carte graphique réellement utilisée : sur un portable, Chrome choisit souvent la puce intégrée
    const gl = r.getContext(), x = gl.getExtension('WEBGL_debug_renderer_info'); this.gpu = String(gl.getParameter(x ? x.UNMASKED_RENDERER_WEBGL : gl.RENDERER)); this.weak = /Intel(?!.*Arc.*[AB]\d{3})|SwiftShader|Basic Render|Radeon(\(TM\))? (Graphics|Vega)/i.test(this.gpu);
    if (settings.auto) settings.quality = this.weak ? 'low' : 'high'; this.timer = gl.getExtension('EXT_disjoint_timer_query_webgl2'); this.gpuMs = 0; this.up = 0; this.hold = 3;
    const sm = r.shadowMap, shadows = sm.render; sm.render = (...a) => { for (const m of proxies) { const u = m.userData; u.g = m.geometry; u.n = m.count; m.geometry = u.sg; if (u.sc !== undefined) m.count = u.sc; } for (const k in ombres) ombres[k].visible = true; shadows.apply(sm, a); for (const k in ombres) ombres[k].visible = false; for (const m of proxies) { m.geometry = m.userData.g; m.count = m.userData.n; } };
    this.scene = new THREE.Scene(); this.fxScene = new THREE.Scene(); this.vmScene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(settings.fov, 1, 0.08, 1800);
    this.vmCam = new THREE.PerspectiveCamera(52, 1, 0.01, 10);
    this.quadCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
    this.quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2)); this.quad.frustumCulled = false; this.qs = new THREE.Scene(); this.qs.add(this.quad);
    this.scale = 1; this.fxu = { hurt: 0, supp: 0, flash: 0, desat: 0, scope: 0, drone: 0, boue: 0, sang: 0 };
  }

  setupLight() {
    const { scene, r } = this, sun = A.sunDir;
    // Le soleil du HDRI est très bas : on garde l'azimut, on relève un peu pour éclairer les tranchées.
    const az = Math.atan2(sun.z, sun.x), el = Math.max(Math.asin(clamp(sun.y, -1, 1)), 0.36);
    this.sunDir = V(Math.cos(az) * Math.cos(el), Math.sin(el), Math.sin(az) * Math.cos(el));
    this.skySun = sun.clone();
    this.fogCol = new THREE.Color(0.2, 0.207, 0.23); this.fogSun = new THREE.Color(0.86, 0.5, 0.27);
    const C = THREE.ShaderChunk;
    C.fog_pars_vertex = '#ifdef USE_FOG\nvarying vec3 vFogV;\n#endif';
    C.fog_vertex = '#ifdef USE_FOG\nvFogV=mvPosition.xyz;\n#endif';
    C.fog_pars_fragment = `#ifdef USE_FOG
      uniform vec3 fogColor; varying vec3 vFogV; uniform float fogDensity;
      vec3 applyFog(vec3 c,vec3 wd){ float L=length(wd); float y=max(cameraPosition.y+wd.y*.5,0.); float f=1.-exp(-pow(L*fogDensity*(.55+.75*exp(-y*.09)),1.25)); vec3 dir=wd/max(L,.001);
        float s=max(dot(normalize(dir*vec3(1,.6,1)),${glv(sun)}),0.); return mix(c,mix(fogColor,${glv(V(this.fogSun.r, this.fogSun.g, this.fogSun.b))},pow(s,7.)*${FOG.sun}*min(1.,${FOG.d}/fogDensity)),f); }\n#endif`;
    C.fog_fragment = '#ifdef USE_FOG\ngl_FragColor.rgb=applyFog(gl_FragColor.rgb,(vec4(vFogV,0.)*viewMatrix).xyz);\n#endif';
    scene.fog = new THREE.FogExp2(0xffffff, FOG.d); scene.fog.color.copy(this.fogCol);
    const pm = new THREE.PMREMGenerator(r); const env = pm.fromEquirectangular(A.sky).texture; pm.dispose();
    scene.environment = this.vmScene.environment = env; scene.environmentIntensity = 1.0; this.vmScene.environmentIntensity = 0.85;
    // Ciel en cube, sans tampon de profondeur ; l'image d'origine ne sert plus ensuite
    scene.background = new THREE.WebGLCubeRenderTarget(A.sky.image.height, { depthBuffer: false }).fromEquirectangularTexture(r, A.sky).texture; scene.backgroundIntensity = 0.44; A.sky.dispose(); A.sky = null;
    const L = this.sun = new THREE.DirectionalLight(0xffc793, 4.1); L.castShadow = true; scene.add(L, L.target);
    L.shadow.bias = -0.0004; L.shadow.normalBias = 0.045; L.shadow.radius = 2.2;
    this.vmSun = new THREE.DirectionalLight(0xffc793, 2.6); this.vmScene.add(this.vmSun, this.vmSun.target);
    this.vmFlash = new THREE.PointLight(0xffa550, 0, 4); this.vmFlash.position.set(0, 0.05, -0.9); this.vmScene.add(this.vmFlash);
  }

  mat(frag, uniforms, extra = {}) { return new THREE.ShaderMaterial({ vertexShader: FSV, fragmentShader: 'precision highp float; varying vec2 vUv;\n' + frag, uniforms, depthTest: false, depthWrite: false, toneMapped: false, ...extra }); }

  init() {
    this.setupLight();
    const u = v => ({ value: v });
    this.mAO = this.mat(`uniform highp sampler2D tD; uniform mat4 iP; uniform vec2 res; uniform float pr;
      vec3 vp(vec2 u){ vec4 p=iP*vec4(vec3(u,texture2D(tD,u).r)*2.-1.,1.); return p.xyz/p.w; }
      void main(){ vec3 P=vp(vUv); if(P.z<-140.){gl_FragColor=vec4(1);return;} vec2 e=1./res;
        vec3 a=vp(vUv+vec2(e.x,0))-P,b=P-vp(vUv-vec2(e.x,0)),c=vp(vUv+vec2(0,e.y))-P,d=P-vp(vUv-vec2(0,e.y));
        vec3 N=normalize(cross(abs(a.z)<abs(b.z)?a:b,abs(c.z)<abs(d.z)?c:d));
        float R=.95, rp=clamp(R*pr/-P.z,.004,.16), o=0.; float ph=fract(52.9829189*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715))))*6.2831;
        for(int i=0;i<14;i++){ float k=(float(i)+.5)/14.; float an=ph+float(i)*2.39996; vec2 uv=vUv+vec2(cos(an),sin(an)*res.x/res.y)*rp*k; vec3 v=vp(uv)-P; float l=dot(v,v); o+=max(dot(v,N)-.025*(1.-P.z*.02),0.)/(l+.01)*smoothstep(R*R*1.6,0.,l); }
        gl_FragColor=vec4(clamp(1.-o*2.0/14.*1.25,0.,1.),0,0,1); }`, { tD: u(null), iP: u(new THREE.Matrix4()), res: u(new THREE.Vector2()), pr: u(1) });
    this.mBlur = this.mat(`uniform sampler2D tA; uniform highp sampler2D tD; uniform vec2 dir; uniform vec2 nf; float z(vec2 u){return nf.x*nf.y/(nf.y-texture2D(tD,u).r*(nf.y-nf.x));}
      void main(){ float c=z(vUv),s=0.,w=0.; for(int i=-3;i<=3;i++){ vec2 u=vUv+dir*float(i); float k=exp(-float(i*i)*.14)*exp(-abs(z(u)-c)/(c*.02+.02)); s+=texture2D(tA,u).r*k; w+=k; } gl_FragColor=vec4(s/w,0,0,1); }`, { tA: u(null), tD: u(null), dir: u(new THREE.Vector2()), nf: u(new THREE.Vector2()) });
    // Les fumées en demi-résolution sont recollées ici, pondérées par la profondeur pour ne pas baver sur les silhouettes
    this.mComp = this.mat(`uniform sampler2D tC,tA,tF; uniform highp sampler2D tD; uniform float ao; uniform vec2 hr,nf; float z(vec2 u){return nf.x*nf.y/(nf.y-texture2D(tD,u).r*(nf.y-nf.x));}
      void main(){ vec4 c=texture2D(tC,vUv); float a=mix(1.,texture2D(tA,vUv).r,ao); c.rgb*=mix(vec3(a),vec3(1),.1); c.rgb=min(c.rgb,vec3(60.));
        if(hr.x>0.){ vec2 p=vUv*hr-.5,b=floor(p),f=p-b; float zc=z(vUv),w=0.; vec4 s=vec4(0); for(int i=0;i<4;i++){ vec2 o=vec2(float(i&1),float(i>>1)),q=(clamp(b+o,vec2(0),hr-1.)+.5)/hr; float k=(o.x>.5?f.x:1.-f.x)*(o.y>.5?f.y:1.-f.y)/(.03+abs(z(q)-zc)/zc)+1e-5; s+=texture2D(tF,q)*k; w+=k; } s/=w; c.rgb=s.rgb+c.rgb*(1.-s.a); }
        gl_FragColor=vec4(c.rgb,1.); }`, { tC: u(null), tA: u(null), tF: u(null), tD: u(null), ao: u(1), hr: u(new THREE.Vector2()), nf: u(new THREE.Vector2()) });
    this.mRays = this.mat(`uniform highp sampler2D tD; uniform sampler2D tC; uniform vec2 sun; void main(){ vec2 d=(sun-vUv)/34.; vec2 p=vUv; vec3 s=vec3(0); float w=1.; float j=fract(52.98*fract(dot(gl_FragCoord.xy,vec2(.0671,.00583)))); p+=d*j;
      for(int i=0;i<34;i++){ if(textureLod(tD,p,0.).r>.99999) s+=min(textureLod(tC,p,0.).rgb,vec3(5.))*w; w*=.957; p+=d; } gl_FragColor=vec4(s/34.,1); }`, { tD: u(null), tC: u(null), sun: u(new THREE.Vector2()) });
    this.mDown = this.mat(`uniform sampler2D t; uniform vec2 e; uniform float first; void main(){ vec3 s=texture2D(t,vUv).rgb*.25; s+=(texture2D(t,vUv+e*vec2(1,1)).rgb+texture2D(t,vUv+e*vec2(-1,1)).rgb+texture2D(t,vUv+e*vec2(1,-1)).rgb+texture2D(t,vUv+e*vec2(-1,-1)).rgb)*.1875;
      if(first>.5){ s=min(s,vec3(14.)); float l=max(s.r,max(s.g,s.b)); s*=smoothstep(1.1,3.4,l); } gl_FragColor=vec4(s,1); }`, { t: u(null), e: u(new THREE.Vector2()), first: u(0) });
    this.mUp = this.mat('uniform sampler2D t; uniform vec2 e; void main(){ vec3 s=texture2D(t,vUv).rgb*.25; s+=(texture2D(t,vUv+vec2(e.x,0)).rgb+texture2D(t,vUv-vec2(e.x,0)).rgb+texture2D(t,vUv+vec2(0,e.y)).rgb+texture2D(t,vUv-vec2(0,e.y)).rgb)*.125; s+=(texture2D(t,vUv+e).rgb+texture2D(t,vUv-e).rgb+texture2D(t,vUv+e*vec2(1,-1)).rgb+texture2D(t,vUv+e*vec2(-1,1)).rgb)*.0625; gl_FragColor=vec4(s*.8,1); }', { t: u(null), e: u(new THREE.Vector2()) }, { blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, transparent: true });
    this.mPose = this.mat('uniform sampler2D t; void main(){ gl_FragColor=texture2D(t,vUv); }', { t: u(null) }, { blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, transparent: true });
    this.mFinal = this.mat(`uniform sampler2D tC,tB,tR; uniform float time,hurt,supp,flash,desat,scope,drone,boue,sang,rays,aspect,expo; uniform vec2 res;
      float h(vec2 p){ return fract(sin(dot(p,vec2(12.9898,78.233)))*43758.5453); }
      // Éclaboussures : paquets irréguliers et fines gouttes, tirés d'un bruit seuillé
      float vn(vec2 p){ vec2 i=floor(p),f=fract(p); f=f*f*(3.-2.*f); return mix(mix(h(i),h(i+vec2(1,0)),f.x),mix(h(i+vec2(0,1)),h(i+1.),f.x),f.y); }
      float taches(vec2 q,float k){ float g=vn(q*3.1)*.5+vn(q*8.3+4.)*.3+vn(q*21.+9.)*.2,f=vn(q*37.)*.6+vn(q*71.+3.)*.4; return max(smoothstep(0.,.1,g-1.+.5*k)*(.75+.25*vn(q*90.)),smoothstep(0.,.07,f-1.03+.32*k)*.8); }
      vec3 aces(vec3 v){ mat3 a=mat3(.59719,.076,.0284,.35458,.90834,.13383,.04823,.01566,.83777),b=mat3(1.60475,-.10208,-.00327,-.53108,1.10813,-.07276,-.07367,-.00605,1.07602); v=a*v; v=(v*(v+.0245786)-.000090537)/(v*(.983729*v+.432951)+.238081); return clamp(b*v,0.,1.); }
      void main(){ vec2 q=vUv-.5, uv=vUv; float r2=dot(q*vec2(aspect,1.),q*vec2(aspect,1.));
        if(drone>.5){ float gl=step(.985,h(vec2(floor(uv.y*90.),floor(time*14.)))); uv.x+=gl*(h(vec2(time,uv.y))-.5)*.05; uv=.5+(uv-.5)*(1.+r2*.14)/(1.+.035*(aspect*aspect+1.)); uv=clamp(uv,.002,.998); }
        float ca=.0009+supp*.0045+flash*.004+drone*.002; vec3 c; c.r=texture2D(tC,uv+q*ca).r; c.g=texture2D(tC,uv).g; c.b=texture2D(tC,uv-q*ca).b;
        vec3 bl=(texture2D(tC,uv+vec2(1,0)/res).rgb+texture2D(tC,uv-vec2(1,0)/res).rgb+texture2D(tC,uv+vec2(0,1)/res).rgb+texture2D(tC,uv-vec2(0,1)/res).rgb)*.25;
        c=max(c+(c-min(bl,vec3(8.)))*.22,0.);
        float bk=smoothstep(.12,.6,r2)*(supp*.9+hurt*.6+flash); if(bk>.02){ vec3 s=vec3(0); for(int i=0;i<10;i++){ float a=float(i)*2.4; s+=texture2D(tC,uv+vec2(cos(a),sin(a)*aspect)*.0065*bk*sqrt(float(i)+.5)*.5).rgb; } c=mix(c,s*.1,min(bk*1.6,1.)); }
        c+=texture2D(tB,uv).rgb*.22; c+=texture2D(tR,uv).rgb*rays*vec3(1.,.8,.6);
        c*=expo*(1.+flash*1.5)*vec3(1.02,1.,.9); c=aces(c);
        float l=dot(c,vec3(.2126,.7152,.0722)); c=mix(vec3(l),c,mix(1.,.12,max(desat,hurt*.75))); c=mix(c*vec3(.95,1.,1.035),c*vec3(1.05,1.,.93),smoothstep(.1,.75,l));
        c=pow(c,vec3(1./2.2)); c=mix(c,c*c*(3.-2.*c),.3);
        c*=1.-smoothstep(.18,1.05,r2)*(.34+supp*.45); c+=(h(uv*res+fract(time)*91.)-.5)*(.012+drone*.08+supp*.02);
        c=mix(c,vec3(.32,.015,.01)*(.35+l),smoothstep(.12,.8,r2)*hurt*.8);
        if(boue+sang>.01){ vec2 e=q*vec2(aspect,1.); float m=smoothstep(.05,.55,r2); if(boue>.01) c=mix(c,vec3(.115,.085,.06)*(.45+l),taches(e,m*boue)*.9); if(sang>.01) c=mix(c,vec3(.2,.008,.006)*(.35+l),taches(e+21.3,m*sang)*.8); }
        if(scope>.5){ float d=length(q*vec2(aspect,1.)); c*=smoothstep(.462,.445,d); }
        if(drone>.5){ c=mix(c,vec3(l*.95,l*1.02,l*.9)*1.1,.45); c*=.93+.07*sin(uv.y*res.y*1.6); }
        gl_FragColor=vec4(c,1.); }`, { tC: u(null), tB: u(null), tR: u(null), time: u(0), hurt: u(0), supp: u(0), flash: u(0), desat: u(0), scope: u(0), drone: u(0), boue: u(0), sang: u(0), rays: u(0), aspect: u(1), expo: u(1), res: u(new THREE.Vector2()) });
    this.applyQuality(); addEventListener('resize', () => this.resize());
  }

  applyQuality() {
    const q = Q(), s = this.sun.shadow; if (s.map) { s.map.depthTexture.dispose(); s.map.dispose(); }
    // Seule la profondeur sert : la couleur, que WebGL impose, tient sur un octet au lieu de quatre
    const d = new THREE.DepthTexture(q.shadow, q.shadow, THREE.UnsignedIntType); d.compareFunction = THREE.LessEqualCompare; d.minFilter = d.magFilter = THREE.LinearFilter; s.map = new THREE.WebGLRenderTarget(q.shadow, q.shadow, { format: THREE.RedFormat, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter, depthTexture: d }); this.neuve = true;
    s.mapSize.set(q.shadow, q.shadow); const c = s.camera; c.left = c.bottom = -q.range; c.right = c.top = q.range; c.near = 1; c.far = 260; c.updateProjectionMatrix();
    this.scale = 1; this.resize();
  }

  /** Recrée les cibles ; le canevas n'est redimensionné que si la fenêtre a changé (l'opération est coûteuse). */
  resize() {
    const w = innerWidth || 1280, h = innerHeight || 720, q = Q(), pr = Math.min(devicePixelRatio || 1, q.cap) * this.scale;
    const cr = Math.min(devicePixelRatio || 1, 2), key = `${w}x${h}@${cr}`; if (key !== this.key) { this.key = key; this.r.setPixelRatio(cr); this.r.setSize(w, h, false); }
    const W = Math.max(320, (w * pr) | 0), Hh = Math.max(180, (h * pr) | 0); this.W = W; this.H = Hh;
    for (const t of [this.rt, this.rt2, this.rtA, this.fxH, this.ao1, this.ao2, this.rays, ...(this.mips || [])]) { t?.depthTexture?.dispose(); t?.dispose(); }
    const mk = (a, b, o = {}) => new THREE.WebGLRenderTarget(Math.max(1, a | 0), Math.max(1, b | 0), { type: THREE.HalfFloatType, depthBuffer: false, ...o });
    const dt = new THREE.DepthTexture(W, Hh, THREE.UnsignedIntType);
    this.rt = mk(W, Hh, { samples: q.samples, depthBuffer: true, depthTexture: dt }); this.rt2 = mk(W, Hh); this.rtA = mk(W, Hh, { samples: q.samples ? 4 : 0, depthBuffer: true }); // arme en main : seule à avoir besoin d'anticrénelage après la composition
    this.ao1 = mk(W / 2, Hh / 2, { type: THREE.UnsignedByteType }); this.ao2 = mk(W / 2, Hh / 2, { type: THREE.UnsignedByteType }); this.rays = mk(W / 4, Hh / 4);
    this.fxH = q.half ? mk(W / 2, Hh / 2, { minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter }) : null;
    this.mips = []; for (let i = 1; i <= 6; i++) this.mips.push(mk(W >> i, Hh >> i));
    this.camera.aspect = this.vmCam.aspect = w / h; this.camera.updateProjectionMatrix(); this.vmCam.updateProjectionMatrix();
  }

  /** Dessine un objet de profil (avant à droite, -Z) dans un canevas 2D, éclairé comme l'arme en main. */
  photo(o, cv) {
    const r = this.r, w = cv.width, h = cv.height, s = new THREE.Scene(), b = new THREE.Box3(); s.environment = this.scene.environment; s.environmentIntensity = 0.8; const l = new THREE.DirectionalLight(0xffead2, 2.1), l2 = new THREE.DirectionalLight(0xa8c0e0, 0.9); l.position.set(3, 4, -1.5); l2.position.set(2, -1, 3); s.add(o, l, l2); o.traverse(q => { if (q.name === 'ret') q.visible = false; }); o.updateMatrixWorld(true); o.traverse(q => { if (q.isMesh && q.visible) b.expandByObject(q); });
    const c = b.getCenter(V()), z = b.getSize(V()), k = Math.max(z.z / w, z.y / h) * 1.1 / 2, cam = new THREE.OrthographicCamera(-w * k, w * k, h * k, -h * k, 0.01, 20); cam.position.set(c.x + 5, c.y + 0.5, c.z); cam.lookAt(c); const t = (this.rtP ||= new THREE.WebGLRenderTarget(w, h, { samples: 4, type: THREE.HalfFloatType })), px = new Uint16Array(w * h * 4), was = r.getRenderTarget(), col = r.getClearColor(new THREE.Color()), al = r.getClearAlpha();
    r.setRenderTarget(t); r.setClearColor(0, 0); r.clear(); r.render(s, cam); r.readRenderTargetPixels(t, 0, 0, w, h, px); r.setRenderTarget(was); r.setClearColor(col, al); const g = cv.getContext('2d'), im = g.createImageData(w, h), f = THREE.DataUtils.fromHalfFloat;
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const i = ((h - 1 - y) * w + x) * 4, j = (y * w + x) * 4, a = f(px[i + 3]); if (a <= 0) continue; for (let n = 0; n < 3; n++) { const v = f(px[i + n]) / a; im.data[j + n] = 255 * Math.pow(v * (v * 0.6 + 0.9) / (v * (v * 0.6 + 1.1) + 0.3), 1 / 2.2); } im.data[j + 3] = 255 * Math.min(1, a); } g.putImageData(im, 0, 0);
  }
  pass(m, target) { this.quad.material = m; this.r.setRenderTarget(target); this.r.render(this.qs, this.quadCam); }

  /** Suit la caméra avec la carte d'ombres, calée sur la grille de texels pour éviter le scintillement. */
  updateSun() {
    const c = this.camera, q = Q(), f = V(); c.getWorldDirection(f); f.y = 0; f.normalize(); const p = c.position.clone().addScaledVector(f, q.range * 0.62);
    const t = 2 * q.range / q.shadow, L = this.sun; const z = this.sunDir, x = V(0, 1, 0).cross(z).normalize(), y = z.clone().cross(x);
    const a = Math.round(p.dot(x) / t) * t, b = Math.round(p.dot(y) / t) * t, d = p.dot(z); this.sunBox = { x, y, a, b, R: q.range };
    p.set(0, 0, 0).addScaledVector(x, a).addScaledVector(y, b).addScaledVector(z, d); L.target.position.copy(p); L.position.copy(p).addScaledVector(z, 130); L.updateMatrixWorld(); L.target.updateMatrixWorld();
  }

  /** Champ horizontal de la caméra, élargi, pour écarter les lots qui sont dans le dos. Change d'identifiant quand il faut retrier. */
  champ() {
    const c = this.camera, v = (this.vue ||= { id: 0, fx: 1, fz: 0, c: -2, h: 0 }), f = V(); c.getWorldDirection(f); const l = Math.hypot(f.x, f.z); let h = Math.PI;
    if (l > 0.55) { f.x /= l; f.z /= l; h = 0; const ty = Math.tan(c.fov * Math.PI / 360), tx = ty * c.aspect, p = V(); for (const i of [-1, 1]) for (const j of [-1, 1]) { p.set(i * tx, j * ty, -1).transformDirection(c.matrixWorld); const q = Math.hypot(p.x, p.z); h = q < 0.3 ? Math.PI : Math.max(h, Math.acos(clamp((p.x * f.x + p.z * f.z) / q, -1, 1))); if (h === Math.PI) break; } }
    const M = 0.2, e = Math.acos(clamp(f.x * v.fx + f.z * v.fz, -1, 1)); // marge de 11 degrés, retri quand elle est consommée
    if (h >= Math.PI - M) { if (v.c > -2) { v.c = -2; v.h = Math.PI; v.id++; } return v; }
    if (v.c <= -2 || h + e > v.h + M * 0.9 || h < v.h - 0.35) { v.fx = f.x; v.fz = f.z; v.h = h; v.c = Math.cos(Math.min(Math.PI, h + M)); v.id++; } return v;
  }
  /**
   * Faut-il redessiner la carte d'ombres ? Au plus 80 fois par seconde : au-delà, l'écart ne se voit pas et coûte un tiers de l'image.
   * Jamais sur deux images de suite tant que le jeu dépasse 42 i/s : sinon, une image un peu lente en entraîne d'autres.
   * Une image nettement plus longue que les autres reporte les ombres de 25 ms au plus, au lieu d'ajouter leur coût au pic.
   */
  ombrer(q) {
    const t = performance.now(), dt = Math.min(100, t - (this.tR || 0)), pic = dt > (this.dtM ||= 10) * 1.4; this.tR = t; this.dtM += (dt - this.dtM) * 0.05; this.sn = (this.sn | 0) + 1; const age = t - (this.tS || 0) + 1;
    if (!Batch.all && !this.neuve && (q.sh > 1 ? this.sn % q.sh : age < 12.5 || (this.suite && age < 24) || (pic && age < 25))) { this.suite = false; return false; } this.tS = t; this.neuve = false; return (this.suite = true);
  }
  render(showVM) {
    const { r, camera: c } = this, q = Q(); r.info.reset(); this.updateSun(); c.updateMatrixWorld(); this.clock(true); const lk = Math.max(1, Math.round(78 / c.fov)) * q.lod; const vue = this.champ(); Crowd.update(c, this.sunBox); for (const g of G.world?.grass || []) g.im.visible = Batch.all || Math.hypot(Math.max(0, Math.abs((g.cx + 0.5) * 32 - c.position.x) - 16), Math.max(0, Math.abs((g.cz + 0.5) * 32 - c.position.z) - 16)) < 95 * lk; for (const b of Batch.lods) { b.sort(c.position, lk, this.sunBox, vue); if (b.sh) b.sh.visible = Batch.all || b.sh.count > 0; b.m.visible = Batch.all || b.m.count > 0 || b.m.userData.sc > 0; if (b.far) b.far.visible = Batch.all || b.far.count > 0; } for (let i = 0, L = Batch.rangs; i < L.length; i++) { const b = L[this.tour = ((this.tour | 0) + 1) % L.length]; if (b.range(c.position) && !Batch.all) break; } // un lot par image au plus
    r.shadowMap.autoUpdate = this.ombrer(q);
    r.setRenderTarget(this.rt); r.clear(); r.render(this.scene, c);
    const D = this.rt.depthTexture;
    if (q.ao) {
      let u = this.mAO.uniforms; u.tD.value = D; u.iP.value.copy(c.projectionMatrixInverse); u.res.value.set(this.ao1.width, this.ao1.height); u.pr.value = c.projectionMatrix.elements[0] * 0.5; this.pass(this.mAO, this.ao1);
      u = this.mBlur.uniforms; u.tD.value = D; u.nf.value.set(c.near, c.far); u.tA.value = this.ao1.texture; u.dir.value.set(1 / this.ao1.width, 0); this.pass(this.mBlur, this.ao2);
      u.tA.value = this.ao2.texture; u.dir.value.set(0, 1 / this.ao1.height); this.pass(this.mBlur, this.ao1);
    }
    const uc = this.mComp.uniforms, F2 = this.fxH; if (F2) { this.onFx?.(D, F2.width, F2.height, 1); r.setRenderTarget(F2); r.setClearColor(0, 0); r.clear(); r.render(this.fxScene, c); r.setClearColor(0, 1); uc.tF.value = F2.texture; uc.tD.value = D; uc.nf.value.set(c.near, c.far); uc.hr.value.set(F2.width, F2.height); } else uc.hr.value.set(0, 0);
    uc.tC.value = this.rt.texture; uc.tA.value = this.ao1.texture; uc.ao.value = q.ao ? 1 : 0; this.pass(this.mComp, this.rt2);
    this.onFx?.(D, this.W, this.H, F2 ? 2 : 0); r.render(this.fxScene, c);
    if (showVM) {
      this.vmSun.position.copy(this.sunDir).transformDirection(c.matrixWorldInverse).multiplyScalar(3); this.vmScene.environmentRotation.setFromRotationMatrix(c.matrixWorldInverse);
      r.setRenderTarget(this.rtA); r.setClearColor(0, 0); r.clear(); r.render(this.vmScene, this.vmCam); r.setClearColor(0, 1); this.mPose.uniforms.t.value = this.rtA.texture; this.pass(this.mPose, this.rt2);
    }
    const F = this.mFinal.uniforms; let ray = 0;
    if (q.rays) {
      const s = this.skySun.clone().multiplyScalar(1000).add(c.position).project(c), f = V(); c.getWorldDirection(f); const k = f.dot(this.skySun);
      if (k > 0.1) { ray = clamp((k - 0.1) * 0.4, 0, 0.22) * (this.rayK ?? 1); const u = this.mRays.uniforms; u.tD.value = D; u.tC.value = this.rt2.texture; u.sun.value.set(s.x * 0.5 + 0.5, s.y * 0.5 + 0.5); this.pass(this.mRays, this.rays); }
    }
    let src = this.rt2; const d = this.mDown.uniforms, up = this.mUp.uniforms;
    this.mips.forEach((m, i) => { d.t.value = src.texture; d.e.value.set(1 / src.width, 1 / src.height); d.first.value = i ? 0 : 1; this.pass(this.mDown, m); src = m; });
    for (let i = this.mips.length - 1; i > 0; i--) { up.t.value = this.mips[i].texture; up.e.value.set(1 / this.mips[i].width, 1 / this.mips[i].height); this.pass(this.mUp, this.mips[i - 1]); }
    F.tC.value = this.rt2.texture; F.tB.value = this.mips[0].texture; F.tR.value = this.rays.texture; F.rays.value = ray; F.time.value = G.time % 100; F.aspect.value = c.aspect; F.expo.value = 1.16; F.res.value.set(this.W, this.H);
    for (const k of ['hurt', 'supp', 'flash', 'desat', 'scope', 'drone', 'boue', 'sang']) F[k].value = this.fxu[k];
    this.pass(this.mFinal, null); this.clock(false);
  }

  /** Chronomètre le GPU sur une image de temps en temps, sans jamais l'attendre. */
  clock(begin) {
    const X = this.timer, gl = this.r.getContext(); if (!X) return;
    if (!begin) { if (this.qOn) { gl.endQuery(X.TIME_ELAPSED_EXT); this.qOn = false; } return; }
    if (this.q && !this.qOn && gl.getQueryParameter(this.q, gl.QUERY_RESULT_AVAILABLE)) { const ms = gl.getQueryParameter(this.q, gl.QUERY_RESULT) / 1e6; if (!this.stale && !gl.getParameter(X.GPU_DISJOINT_EXT) && ms > 0 && ms < 500) this.gpuMs = this.gpuMs ? this.gpuMs * 0.8 + ms * 0.2 : ms; gl.deleteQuery(this.q); this.q = null; this.stale = false; }
    if (!this.q && (this.qn = (this.qn | 0) + 1) % 5 === 0) { this.q = gl.createQuery(); gl.beginQuery(X.TIME_ELAPSED_EXT, this.q); this.qOn = true; }
  }

  /**
   * Résolution dynamique : vise 60 images par seconde à partir du temps GPU mesuré, appelée chaque seconde.
   * ms : durée moyenne d'une image, js : part du processeur. Si le processeur limite, baisser la résolution ne servirait à rien.
   */
  adapt(ms, js) {
    const s = this.scale, min = Q().min, g = this.gpuMs || (ms > 17.5 && js < ms * 0.7 ? ms : ms < 13 ? ms : 13), snap = v => Math.round(v * 20) / 20; this.age = (this.age || 0) + 1; let n = s;
    if (g > 14.2 && s > min) { n = Math.max(min, Math.min(snap(s * Math.max(0.7, Math.sqrt(12 / g))), s - 0.05)); this.up = 0; if (this.rose && this.age < 12) this.hold = Math.min(60, this.hold * 2); this.rose = false; } // remontée annulée aussitôt : on attendra plus longtemps avant de retenter
    else if (s < 1 && g * ((s + 0.05) / s) ** 2 < 11.5) { if (++this.up >= this.hold) { n = Math.min(1, snap(s + (g < 7 ? 0.1 : 0.05))); this.up = 0; this.rose = true; } } else this.up = 0;
    if (n !== s) { this.scale = n; this.age = 0; this.gpuMs = 0; this.stale = !!this.q; this.resize(); } // une mesure en cours porte encore sur l'ancienne taille
  }
}
