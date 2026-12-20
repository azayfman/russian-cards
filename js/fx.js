// The living painting: a WebGL layer that draws the theme's painting with depth parallax, slow drift,
// heat shimmer, water, fog, light rays, lightning, glow and a particle system. Falls back to a still image.
import { S } from './store.js';
import { clamp, lerp, rnd } from './util.js';

const VS = `attribute vec2 p;varying vec2 v;void main(){v=p*.5+.5;v.y=1.-v.y;gl_Position=vec4(p,0.,1.);}`;
const FS = `precision highp float;
varying vec2 v;uniform sampler2D uImg,uDepth;uniform vec2 uC,uSc,uPar,uTap,uRes;uniform float uT,uHaze,uGlow,uFlick,uFlash,uFlashX,uFog,uGrain,uVig,uMono,uPulse,uTapAge,uInt,uWarm;
uniform vec3 uFogCol,uRays,uWater,uGrade;
float h21(vec2 p){p=fract(p*vec2(123.34,456.21));p+=dot(p,p+45.32);return fract(p.x*p.y);}
float ns(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(h21(i),h21(i+vec2(1,0)),f.x),mix(h21(i+vec2(0,1)),h21(i+vec2(1,1)),f.x),f.y);}
float fbm(vec2 p){float a=.5,s=0.;for(int i=0;i<3;i++){s+=a*ns(p);p=p*2.03+7.1;a*=.5;}return s;}
void main(){
 vec2 s=v;
 // tap ripple in screen space
 if(uTapAge<1.2){vec2 d=s-uTap;d.x*=uRes.x/uRes.y;float r=length(d);float w=sin(46.*(r-uTapAge*.55))*exp(-uTapAge*3.2)*smoothstep(.5,0.,abs(r-uTapAge*.55));s+=normalize(d+1e-5)*w*.008*uInt;}
 vec2 uv=uC+(s-.5)*uSc;
 float d=texture2D(uDepth,clamp(uv,0.,1.)).r;
 uv+=uPar*(d-.42)*uSc;
 // water band
 float wb=smoothstep(uWater.x,uWater.x+.06,uv.y)*(1.-smoothstep(uWater.y-.02,uWater.y+.04,uv.y))*uWater.z;
 uv.x+=(sin(uv.y*190.+uT*1.7)+sin(uv.y*83.-uT*1.1+uv.x*9.))*.0011*wb*uInt;
 uv.y+=sin(uv.x*60.+uT*.9)*.0007*wb*uInt;
 vec3 c0=texture2D(uImg,clamp(uv,0.,1.)).rgb;
 float hot=smoothstep(.12,.5,c0.r-c0.b)*smoothstep(.25,.75,c0.r);
 // heat shimmer rises through warm, bright areas
 float hz=uHaze*uInt*(.35+.65*hot);
 vec2 q=uv+vec2(ns(uv*vec2(26.,40.)+vec2(0.,-uT*.9))-.5,ns(uv*vec2(31.,22.)+vec2(4.,-uT*.7))-.5)*.0042*hz;
 vec3 c=texture2D(uImg,clamp(q,0.,1.)).rgb;
 float l=dot(c,vec3(.2126,.7152,.0722));
 // glow pulse and flicker on the fires and lamps
 float n1=fbm(vec2(uT*.55,uv.x*3.));
 c+=c*hot*uGlow*uInt*(.22+.5*n1);
 c*=1.+uFlick*uInt*(fbm(vec2(uT*2.6,3.))-.48)*.34*(.4+.6*smoothstep(.2,.8,l+hot));
 // bright highlights breathe a little (moon, sun, sky)
 c+=c*smoothstep(.62,.95,l)*uGlow*.18*sin(uT*.6+uv.x*4.)*uInt;
 // fog drifting through the middle distance
 float fg=fbm(uv*vec2(3.2,5.)+vec2(uT*.018,uT*.006))*fbm(uv*vec2(7.,9.)-vec2(uT*.011,0.));
 c=mix(c,uFogCol,clamp(fg*2.4*uFog*uInt*(.35+.65*(1.-abs(d-.45)*1.6)),0.,.6));
 // light rays from a point
 if(uRays.z>0.){vec2 dr=uv-uRays.xy;float a=atan(dr.y,dr.x);float ry=pow(clamp(ns(vec2(a*3.2+uT*.04,1.))*.62+ns(vec2(a*8.-uT*.025,4.))*.45,0.,1.),1.7);ry*=exp(-length(dr)*2.6)*smoothstep(0.,.12,length(dr));c+=vec3(1.,.93,.78)*ry*uRays.z*.34*uInt*(1.-d*.6);}
 // monochrome paintings lose their colour before the flash and the reaction are added, so those still show
 c=mix(c,vec3(dot(c,vec3(.2126,.7152,.0722))),uMono);
 // lightning: the far sky lights up, nearer layers stay in silhouette
 float sky=pow(1.-d,1.6);
 c+=vec3(.82,.88,1.)*uFlash*(sky*(.55+.6*exp(-abs(uv.x-uFlashX)*3.))+.06);
 // reaction to answers
 c*=1.+max(uPulse,0.)*.28;c=mix(c,vec3(l)*vec3(1.,.72,.68),clamp(-uPulse,0.,1.)*.55);
 c=mix(c,c*uGrade*2.,.18*step(.001,dot(uGrade,vec3(1.))));
 c*=1.+uWarm*vec3(.06,.0,-.06);
 float vg=length((v-.5)*vec2(.9,1.05));c*=1.-uVig*smoothstep(.35,.95,vg)*.75;
 c+=(h21(v*uRes+fract(uT)*91.7)-.5)*.055*uGrain;
 gl_FragColor=vec4(c,1.);}`;
const PVS = `attribute vec2 aP;attribute float aS,aR,aK;attribute vec4 aC;varying vec4 c;varying float r,k;uniform float uD;void main(){c=aC;r=aR;k=aK;gl_Position=vec4(aP,0.,1.);gl_PointSize=aS*uD;}`;
const PFS = `precision mediump float;varying vec4 c;varying float r,k;void main(){vec2 p=gl_PointCoord-.5;float cs=cos(r),sn=sin(r);p=vec2(p.x*cs-p.y*sn,p.x*sn+p.y*cs);float a;
 if(k<.5){a=smoothstep(.5,0.,length(p));a*=a;}                                   // soft glow dot
 else if(k<1.5){a=smoothstep(.5,.38,length(p*vec2(1.,2.3)));}                    // leaf / petal / flake of ash
 else if(k<2.5){a=smoothstep(.5,.0,length(p))*.5;}                               // big soft mist puff
 else if(k<3.5){float d=length(p);a=smoothstep(.5,0.,d)*smoothstep(.5,0.,d);a+=smoothstep(.06,0.,abs(p.x))*smoothstep(.5,0.,abs(p.y))*.7+smoothstep(.06,0.,abs(p.y))*smoothstep(.5,0.,abs(p.x))*.7;}  // star with a cross
 else{a=smoothstep(.5,.12,length(p));}                                           // soft opaque dot (snow, seeds)
 float op=step(.5,k)*step(k,1.5)+step(3.5,k);
 gl_FragColor=vec4(c.rgb*c.a*a,c.a*a*op);}`;

const MAXP = 260, STRIDE = 9;
const st = { gl: null, cv: null, ok: false, prog: null, pprog: null, u: {}, pu: {}, tex: null, dtex: null, img: [1, 1], theme: null, raf: 0, last: 0, t: 0, dpr: 1, scale: .75, w: 0, h: 0,
  par: [0, 0], parT: [0, 0], tilt: [0, 0], flash: 0, flashX: .5, flashQ: [], pulse: 0, tap: [.5, .5], tapT: -9, ps: [], buf: null, vbuf: null, slow: 0, frames: 0, visible: true, sesDim: 0, listeners: {},
  boltAt: -9e9, texFor: null, stillFor: null, failed: false, loading: null, prev: 0, ivCur: 1e9, dts: [], gov: '' };
// Reduce motion: the app's own switch, Focus mode, or the phone's setting. The painting then holds still and nothing flashes.
const mq = typeof matchMedia === 'function' ? matchMedia('(prefers-reduced-motion: reduce)') : null;
export const rmNow = () => !!(S.reduceMotion || S.focusMode || (mq && mq.matches));
const body = () => document.body.classList;
const hexv = h => { h = (h || '#000').replace('#', ''); return [0, 2, 4].map(i => parseInt(h.slice(i, i + 2), 16) / 255); };
function sh(gl, type, src) { const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s); if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s)); return s; }
function program(gl, vs, fs) { const p = gl.createProgram(); gl.attachShader(p, sh(gl, gl.VERTEX_SHADER, vs)); gl.attachShader(p, sh(gl, gl.FRAGMENT_SHADER, fs)); gl.linkProgram(p); if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p)); return p; }
const uni = (gl, p, names) => Object.fromEntries(names.map(n => [n, gl.getUniformLocation(p, n)]));

// Keep the still image available from the first paint. Compiling shaders
// and uploading textures must never hold up the first usable study screen.
let interactive=false, pending=false, attempted=false;
export function startEffects() {
  interactive=true;
  if (!st.cv || document.hidden) return;
  if (!S.fx || rmNow()) { showStill(); return; }
  if (pending || attempted) return;
  pending=true;
  requestAnimationFrame(()=>{
    const run=()=>{
      pending=false;
      if (document.hidden || !S.fx || rmNow()) return;
      initGL(st.cv);
      if (st.ok && st.theme) setTheme(st.theme,true);
      else showStill();
    };
    if (window.requestIdleCallback) window.requestIdleCallback(run,{timeout:1400});
    else setTimeout(run,40);
  });
}
function initGL(canvas) {
  attempted=true;
  try {
    const gl = canvas.getContext('webgl', { alpha: false, antialias: false, depth: false, stencil: false, powerPreference: 'low-power', preserveDrawingBuffer: false });
    if (!gl) throw new Error('no webgl');
    st.gl = gl; st.prog = program(gl, VS, FS); st.pprog = program(gl, PVS, PFS);
    st.u = uni(gl, st.prog, ['uImg', 'uDepth', 'uC', 'uSc', 'uPar', 'uTap', 'uRes', 'uT', 'uHaze', 'uGlow', 'uFlick', 'uFlash', 'uFlashX', 'uFog', 'uGrain', 'uVig', 'uMono', 'uPulse', 'uTapAge', 'uInt', 'uWarm', 'uFogCol', 'uRays', 'uWater', 'uGrade']);
    st.pu = uni(gl, st.pprog, ['uD']); st.aP = gl.getAttribLocation(st.prog, 'p'); st.pa = Object.fromEntries(['aP', 'aS', 'aR', 'aK', 'aC'].map(n => [n, gl.getAttribLocation(st.pprog, n)]));
    st.vbuf = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, st.vbuf); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    st.buf = gl.createBuffer(); st.parr = new Float32Array(MAXP * STRIDE);
    gl.bindBuffer(gl.ARRAY_BUFFER, st.buf); gl.bufferData(gl.ARRAY_BUFFER, st.parr.byteLength, gl.DYNAMIC_DRAW);
    if (!st.ctxWired) { st.ctxWired = true;
      // lost: show the still painting until the context comes back (setTheme fades back to the canvas then)
      canvas.addEventListener('webglcontextlost', e => { e.preventDefault(); st.ok = false; stop(); canvas.classList.remove('on'); st.tex = st.dtex = null; showStill(); });
      canvas.addEventListener('webglcontextrestored', () => { st.gl = null; st.tex = st.dtex = null; initGL(canvas); if (st.theme) setTheme(st.theme, true); }); }
    st.ok = true;
  } catch (e) { st.ok = false; st.gl = null; }
  resize();
}
export function initFx(canvas) {
  st.cv=canvas;
  if (st.wired) return st.ok;
  st.wired = true;          // listeners are attached once, even if the GL context is rebuilt
  window.addEventListener('resize', () => { resize(); kick(); });          // a resized canvas is blank until it is drawn again, also when the loop rests
  document.addEventListener('visibilitychange', () => { st.visible = !document.hidden; if (interactive) startEffects(); kick(); });
  if (mq) { const ch = () => { resize(); applyParams(); kick(); }; mq.addEventListener ? mq.addEventListener('change', ch) : mq.addListener && mq.addListener(ch); }
  // a session opening or closing decides whether the painting can be seen; the loop rests while it cannot
  if (typeof MutationObserver === 'function') new MutationObserver(() => kick()).observe(document.body, { attributes: true, attributeFilter: ['class'] });
  window.addEventListener('online', () => { if (st.failed && st.theme) setTheme(st.theme, true); });       // a painting that could not load offline
  window.addEventListener('pointermove', e => { if (!S.fxParallax) return; st.parT[0] = (e.clientX / innerWidth - .5) * -1; st.parT[1] = (e.clientY / innerHeight - .5) * -1; }, { passive: true });
  const rest = e => { if (e.pointerType !== 'mouse') st.parT[0] = st.parT[1] = 0; };          // let go: the view settles back
  window.addEventListener('pointerup', rest, { passive: true }); window.addEventListener('pointercancel', rest, { passive: true });
  window.addEventListener('scroll', () => { st.scrollY = window.scrollY; }, { passive: true });
  return st.ok;
}
export const fxOk = () => st.ok;
function texture(gl, img) { const t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, t); gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, img);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE); return t; }
const loadImg = src => new Promise((res, rej) => { const i = new Image(); i.decoding = 'async'; i.onload = () => res(i); i.onerror = rej; i.src = src; });

// Never upload a full 2880px painting to a small canvas in Auto. Leave
// room for camera movement and for the automatic quality governor.
function scaleFor(w,h) {
  return Math.min(1,st.maxTexture/Math.max(w,h),S.fxQuality==='high'?1:
    Math.max(st.cv.width/w, st.cv.height/h)*1.35);
}
// Blob decoding can run on a browser image thread. Passing a large HTML
// image to WebGL directly can instead stall input on the main thread.
async function paintingImage(url) {
  if (typeof createImageBitmap!=='function') return loadImg(url);
  const response=await fetch(url);
  if (!response.ok) throw new Error('Painting unavailable');
  try { return await createImageBitmap(await response.blob()); }
  catch { return loadImg(url); }
}
async function textureImage(img) {
  const k=scaleFor(img.width,img.height);
  if (k>=1) return img;
  const width=Math.max(1,Math.floor(img.width*k)), height=Math.max(1,Math.floor(img.height*k));
  if (typeof createImageBitmap==='function') {
    try {
      const scaled=await createImageBitmap(img,{resizeWidth:width,resizeHeight:height,resizeQuality:'high'});
      if (scaled.width===width && scaled.height===height) return scaled;
      scaled.close?.();
    } catch { /* Older Safari only supports the non-resizing path. */ }
  }
  const c=document.createElement('canvas');
  c.width=width; c.height=height;
  c.getContext('2d').drawImage(img,0,0,width,height);
  return c;
}
let loadTok = 0, detailTimer;

export async function setTheme(theme, force) {
  if (!force && st.theme && st.theme.id === theme.id) { applyParams(); return; }
  const tok = ++loadTok; const still = document.getElementById('bgimg'); const dir = 'themes/' + theme.id + '/';
  st.cv.classList.remove('on'); const keep = st.stillFor === theme.id;      // the full still of this painting is already up: keep it
  if (still) { if (!keep) still.style.backgroundImage = `url(${dir}thumb.webp)`; still.style.backgroundPosition = (theme.focus * 100) + '% 50%'; still.classList.add('on'); }
  st.theme = theme; st.ps.length = 0; st.flashQ.length = 0; st.flash = 0; if (!keep) st.stillFor = null; st.failed = false; st.loading = null;
  if (!st.ok || !S.fx || rmNow()) { showStill(); stop(); if (interactive) startEffects(); return; }
  st.loading = theme.id;
  let img;
  try {
    const [painting, dep] = await Promise.all([paintingImage(dir+'bg.webp'), loadImg(dir+'depth.webp').catch(()=>null)]);
    img=painting;
    if (!dep) throw new Error('Missing depth image');
    if (tok!==loadTok) return;
    if (!st.ok || !S.fx || rmNow()) { st.loading=null; showStill(); return; }
    const gl=st.gl;
    st.maxTexture=gl.getParameter(gl.MAX_TEXTURE_SIZE);
    const src=await textureImage(img);
    try {
      if (tok!==loadTok) return;
      st.loading=null;
      if (!st.ok || st.gl!==gl || !S.fx || rmNow()) { showStill(); return; }
      dropTex();
      st.tex=texture(gl,src); st.dtex=texture(gl,dep);
      st.img=[img.width,img.height]; st.texFor=theme.id;
      st.textureScale=src.width/img.width;
    } finally { if (src!==img) src.close?.(); }
    applyParams(); seedParticles();
  } catch (e) {
    // not saved for offline yet, or a file is missing: the thumbnail stays, the old painting is let go, and the
    // painting is tried again when the connection returns
    if (tok !== loadTok) return; st.loading = null; stop(); st.cv.classList.remove('on'); dropTex(); st.failed = true; showStill();
  } finally { img?.close?.(); }
}
function dropTex() { const gl = st.gl; try { if (gl && st.tex) gl.deleteTexture(st.tex); if (gl && st.dtex) gl.deleteTexture(st.dtex); } catch (e) { } st.tex = st.dtex = null; st.texFor = null; }
// The still painting: the thumbnail stays until the full image has loaded, so a slow or missing file never leaves a flat colour.
function showStill() {
  const s = document.getElementById('bgimg'); if (!interactive || !s || !st.theme) return; s.classList.add('on');
  const id = st.theme.id, src = `themes/${id}/bg.webp`; if (st.stillFor === id) return;
  loadImg(src).then(() => { if (st.theme && st.theme.id === id) { s.style.backgroundImage = `url(${src})`; st.stillFor = id; } }).catch(() => { if (st.theme?.id === id) st.failed = true; });
}
let stillT = 0;
export function applyParams() {
  st.fx = (st.theme && st.theme.fx) || {};
  const gov = (S.fxFps || 60) + '/' + S.fxQuality; if (gov !== st.gov) { st.gov = gov; st.autoScale = 0; st.dts = []; st.ivCur = 1e9; }      // a new limit or quality starts the auto quality afresh
  if (!S.fx || rmNow()) { stop(); clearTimeout(stillT); showStill(); st.cv.classList.remove('on'); return; }
  if (!st.ok || !st.theme) { if (interactive) startEffects(); return; }
  if (!st.tex || st.texFor !== st.theme.id) { if (!st.failed && st.loading !== st.theme.id) setTheme(st.theme, true); return; }      // turned on after starting with it off: load it now
  const was = st.cv.classList.contains('on'); st.cv.classList.add('on'); seedParticles(true); kick();
  // the still fades out once the canvas has faded in over it (both sit at the same depth, the still on top)
  if (!was) { clearTimeout(stillT); stillT = setTimeout(() => { const s = document.getElementById('bgimg'); if (s && st.ok && S.fx && !S.focusMode && st.cv.classList.contains('on')) s.classList.remove('on'); }, 950); }
}
function resize() {
  const cv = st.cv; if (!cv || !st.ok || !S.fx || rmNow()) return; const q = S.fxQuality, dpr = Math.min(window.devicePixelRatio || 1, 2.5);
  st.scale = q === 'low' ? .45 : q === 'med' ? .65 : q === 'high' ? .9 : st.autoScale || .7;
  st.dpr = dpr * st.scale; st.w = cv.clientWidth || innerWidth; st.h = cv.clientHeight || innerHeight;
  const W = Math.max(2, Math.round(st.w * st.dpr)), H = Math.max(2, Math.round(st.h * st.dpr));
  if (cv.width !== W || cv.height !== H) { cv.width = W; cv.height = H; }
  if (st.gl) st.gl.viewport(0, 0, W, H);
  // A much larger window or switching to High deserves a sharper texture.
  if (st.tex && scaleFor(...st.img)>st.textureScale*1.2) {
    clearTimeout(detailTimer);
    detailTimer=setTimeout(()=>{
      if (!st.loading && st.ok && st.tex && S.fx && !rmNow() && scaleFor(...st.img)>st.textureScale*1.2)
        setTheme(st.theme,true);
    },260);
  }
}
export const fxResize = resize;
function stop() { cancelAnimationFrame(st.raf); st.raf = 0; }
function kick() { if (!st.ok || rmNow() || !S.fx || !st.tex || !st.visible) { stop(); return; } if (!st.raf) { st.last = 0; st.raf = requestAnimationFrame(frame); } }
// The loop runs only while the painting can be seen and moves. Under reduce motion, behind an opaque session or with the canvas
// faded out it draws one frame and rests; kick() draws again when something changes.
const live = () => !rmNow() && st.cv.classList.contains('on') && !(body().contains('in-session') && body().contains('focus'));
export const fxKick = kick;

// ----- particles
const KIND = {
  embers: { k: 0, add: 1, size: [3, 9], life: [4, 9], spawn: p => { p.x = Math.random(); p.y = 1.05; p.vx = (Math.random() - .5) * .03; p.vy = -(.05 + Math.random() * .1); p.wob = 1 + Math.random() * 2; }, alpha: (p, u) => Math.sin(u * 3.14) * (.55 + .45 * Math.sin(p.ph + p.age * 9)) },
  sparks: { k: 3, add: 1, size: [6, 14], life: [5, 10], spawn: p => { p.x = Math.random(); p.y = Math.random(); p.vx = (Math.random() - .5) * .012; p.vy = -(.004 + Math.random() * .014); p.wob = .6; }, alpha: (p, u) => Math.sin(u * 3.14) * (.5 + .5 * Math.sin(p.ph + p.age * 3)) },
  dust: { k: 0, add: 1, size: [2.5, 6], life: [9, 18], spawn: p => { p.x = Math.random() * 1.1; p.y = Math.random(); p.vx = -(.004 + Math.random() * .012); p.vy = .004 + Math.random() * .012; p.wob = .7; }, alpha: (p, u) => Math.sin(u * 3.14) * (.45 + .4 * Math.sin(p.ph + p.age * 2.3)) },
  motes: { k: 0, add: 1, size: [3, 8], life: [8, 16], spawn: p => { p.x = Math.random(); p.y = Math.random(); p.vx = (Math.random() - .5) * .014; p.vy = -(.002 + Math.random() * .012); p.wob = .8; }, alpha: (p, u) => Math.sin(u * 3.14) * (.4 + .45 * Math.sin(p.ph + p.age * 1.8)) },
  fireflies: { k: 0, add: 1, size: [5, 11], life: [6, 13], spawn: p => { p.x = Math.random(); p.y = .25 + Math.random() * .7; p.vx = (Math.random() - .5) * .03; p.vy = (Math.random() - .5) * .02; p.wob = 3; }, alpha: (p, u) => Math.sin(u * 3.14) * Math.max(0, Math.sin(p.ph + p.age * 2.2)) },
  stars: { k: 3, add: 1, size: [4, 10], life: [5, 14], spawn: p => { p.x = Math.random(); p.y = Math.random() * .62; p.vx = 0; p.vy = 0; p.wob = 0; }, alpha: (p, u) => Math.sin(u * 3.14) * (.35 + .65 * Math.abs(Math.sin(p.ph + p.age * 1.6))) },
  snow: { k: 0, add: 0, size: [3, 8], life: [9, 16], spawn: p => { p.x = Math.random() * 1.2 - .1; p.y = -.05; p.vx = -.01 + (Math.random() - .5) * .03; p.vy = .05 + Math.random() * .07; p.wob = 1.5; }, alpha: (p, u) => Math.min(1, u * 8) * .85 },
  ash: { k: 1, add: 0, size: [4, 9], life: [8, 15], spawn: p => { p.x = Math.random() * 1.2 - .1; p.y = -.05; p.vx = .012 + (Math.random() - .5) * .03; p.vy = .035 + Math.random() * .05; p.wob = 1.8; p.vr = (Math.random() - .5) * 2.4; }, alpha: (p, u) => Math.min(1, u * 8) * .6 },
  leaves: { k: 1, add: 0, size: [9, 17], life: [9, 16], spawn: p => { p.x = Math.random() * 1.2 - .1; p.y = -.06; p.vx = .02 + (Math.random() - .5) * .04; p.vy = .045 + Math.random() * .05; p.wob = 2.6; p.vr = (Math.random() - .5) * 3.4; }, alpha: (p, u) => Math.min(1, u * 8) * .9 },
  confetti: { k: 1, add: 0, size: [7, 14], life: [9, 16], spawn: p => { p.x = Math.random(); p.y = Math.random(); p.vx = (Math.random() - .5) * .03; p.vy = (Math.random() - .5) * .03; p.wob = 1.5; p.vr = (Math.random() - .5) * 2; }, alpha: (p, u) => Math.sin(u * 3.14) * .8 },
  seeds: { k: 0, add: 0, size: [2.5, 5.5], life: [7, 13], spawn: p => { p.x = -.05; p.y = Math.random(); p.vx = .05 + Math.random() * .07; p.vy = (Math.random() - .6) * .02; p.wob = 1.2; }, alpha: (p, u) => Math.sin(u * 3.14) * .8 },
  spray: { k: 0, add: 1, size: [2.5, 6], life: [2, 4.5], spawn: p => { p.x = Math.random(); p.y = .45 + Math.random() * .5; p.vx = .03 + Math.random() * .05; p.vy = -(.02 + Math.random() * .06); p.wob = .5; p.g = .05; }, alpha: (p, u) => Math.sin(u * 3.14) * .7 },
  mist: { k: 2, add: 1, size: [120, 260], life: [14, 26], spawn: p => { p.x = Math.random() * 1.3 - .15; p.y = .3 + Math.random() * .6; p.vx = .006 + Math.random() * .014; p.vy = (Math.random() - .5) * .004; p.wob = .2; }, alpha: (p, u) => Math.sin(u * 3.14) * .16 },
};
function spawn(p, K, cols, fresh) {
  K.spawn(p); p.life = lerp(K.life[0], K.life[1], Math.random()); p.age = fresh ? Math.random() * p.life : 0; p.size = lerp(K.size[0], K.size[1], Math.random() * Math.random() + .15 * Math.random());
  p.ph = Math.random() * 6.28; p.rot = Math.random() * 6.28; p.vr = p.vr || 0; p.g = p.g || 0; p.col = cols[rnd(cols.length)]; p.K = K;
  if (fresh && (K === KIND.snow || K === KIND.ash || K === KIND.leaves || K === KIND.embers)) p.y = Math.random();
}
function seedParticles(keep) {
  const f = st.fx || {}, K = KIND[f.p]; const want = !K || !S.fxParticles ? 0 : Math.min(MAXP - 60, Math.round((f.pn || 40) * (S.fxDensity || 1) * clamp(S.fxIntensity, .3, 1.6)));
  const cols = (f.pc || ['#ffffff']).map(hexv);
  const amb = st.ps.filter(p => !p.burst), bursts = st.ps.filter(p => p.burst);
  if (!keep || amb.length !== want || (amb[0] && amb[0].K !== K)) { amb.length = 0; for (let i = 0; i < want; i++) { const p = {}; spawn(p, K, cols, true); amb.push(p); } }
  st.ps = amb.concat(bursts); st.pcols = cols; st.pK = K;
}
// A short burst of light at a screen point (0..1), used when answers land and when the screen is tapped.
export function burst(x, y, n = 12, cols, o = {}) {
  if (!st.ok || rmNow() || !S.fx || !S.fxParticles) return; const cs = (cols || (st.fx.pc) || ['#ffe2aa']).map(hexv);
  for (let i = 0; i < n && st.ps.length < MAXP; i++) {
    const a = Math.random() * 6.28, sp = (o.speed || .22) * (.3 + Math.random());
    st.ps.push({ burst: 1, x, y, vx: Math.cos(a) * sp * (st.h / st.w), vy: Math.sin(a) * sp - (o.up || .05), g: o.g ?? .25, wob: 0, vr: (Math.random() - .5) * 6, rot: Math.random() * 6.28, age: 0, life: (o.life || .9) * (.6 + Math.random() * .6), size: lerp(o.size ? o.size[0] : 4, o.size ? o.size[1] : 11, Math.random()), ph: 0, col: cs[rnd(cs.length)],
      K: { k: o.k ?? 3, add: o.add ?? 1, alpha: (p, u) => (1 - u) * (1 - u) } });
  }
  kick();
}
export function pulse(v) { if (rmNow()) return; st.pulse = v; kick(); }
export function tapRipple(x, y) { if (!S.fxTouch || !st.ok || rmNow()) return; st.tap = [x, y]; st.tapT = st.t; }
// One soft swell of light per bolt, at most one bolt every 3 s, and none at all under reduce motion. The old bolt was a
// strobe of up to four full-screen flashes in under half a second (above the three-flashes-a-second limit for photosensitivity).
// Returns whether a bolt was shown, so thunder only follows a flash that happened.
export function lightning(x) {
  if (!st.ok || rmNow() || !S.fxLight) return false; const now = Date.now(); if (now - st.boltAt < 3000) return false; st.boltAt = now;
  st.flashQ.push({ t: st.t, x: x ?? Math.random() }); kick(); return true;
}
const BOLT_RISE = .12, BOLT_FALL = .38, BOLT_MAX = .14;          // seconds up, seconds down, light added at the brightest (about +0.15 at most)
const swell = a => a < BOLT_RISE ? a / BOLT_RISE : Math.max(0, 1 - (a - BOLT_RISE) / BOLT_FALL) ** 2;
export function setTilt(x, y) { st.tilt[0] = clamp(x, -1, 1); st.tilt[1] = clamp(y, -1, 1); }
export function onFx(ev, fn) { (st.listeners[ev] ??= []).push(fn); }
const emit = (ev, a) => (st.listeners[ev] || []).forEach(f => { try { f(a); } catch (e) { } });

function frame(now) {
  st.raf = requestAnimationFrame(frame);
  // the gap between animation frames shows the display's own rate (30 Hz in Low Power Mode); measured before frames are skipped for the limit
  const raw = now - st.prev; st.prev = now; if (raw > 4 && raw < 200) st.ivCur = Math.min(st.ivCur, raw);
  const rest = !live(); if (rest) stop();          // nothing moves or nothing shows: this frame is drawn, then the loop rests until kick()
  // behind a study session the painting sits under a scrim and a blur: 30 frames a second look the same there and cost half
  const cap = Math.min(S.fxFps || 60, body().contains('in-session') ? 30 : 120), minDt = 1000 / cap - 2; if (cap !== st.capWas) { st.capWas = cap; st.dts = []; }
  if (!rest && st.last && now - st.last < minDt) return;
  let dt = st.last ? (now - st.last) / 1000 : .016; st.last = now; if (dt > .1) dt = .1;
  // adaptive resolution: if frames run long, render fewer pixels. Long means late against both the limit asked for and the
  // display's own rate, so a 30 fps limit or a 30 Hz display is not taken for a slow phone.
  if (S.fxQuality === 'auto' && !rest) { st.dts.push(dt * 1000); if (st.dts.length >= 90) { const exp = Math.max(1000 / cap, st.ivCur < 1e9 ? st.ivCur : 0), r = st.dts.filter(d => d > exp * 1.5).length / st.dts.length, a = st.autoScale || .7; st.dts = []; st.ivCur = 1e9;
    if (r > .35 && a > .4) { st.autoScale = a - .12; resize(); } else if (r < .03 && a < .8) { st.autoScale = a + .05; resize(); } } }
  const rm = rmNow(); const I = rm ? 0 : clamp(S.fxIntensity, 0, 1.6); if (rm) { st.flashQ.length = 0; st.pulse = 0; }
  st.t += dt * (rm ? .15 : 1);
  const gl = st.gl, f = st.fx || {}, th = st.theme; if (!gl || !th) return;
  // camera: cover fit, slow drift across the hidden part of the painting, parallax from tilt/touch/scroll
  const sa = st.w / st.h, ia = st.img[0] / st.img[1]; let scx = 1, scy = 1; if (ia > sa) scx = sa / ia; else scy = ia / sa;
  const zoom = 1.06 + (S.fxDrift && !rm ? Math.sin(st.t * .021) * .02 : 0); scx /= zoom; scy /= zoom;
  const roomX = (1 - scx) / 2, roomY = (1 - scy) / 2;
  let cx = th.focus, cy = .5;
  if (S.fxDrift && !rm) { cx += Math.sin(st.t * .0165) * roomX * th.pan * clamp(S.fxIntensity, .2, 1.2); cy += Math.sin(st.t * .012) * roomY * .6; }
  cy += clamp((st.scrollY || 0) / 1400, 0, 1) * roomY * .5;
  cx = clamp(cx, scx / 2 + .004, 1 - scx / 2 - .004); cy = clamp(cy, scy / 2 + .002, 1 - scy / 2 - .002);
  const pk = S.fxParallax && !rm ? .055 * clamp(S.fxIntensity, .2, 1.5) : 0;
  st.par[0] = lerp(st.par[0], (st.parT[0] * .55 + st.tilt[0]) * pk, .06); st.par[1] = lerp(st.par[1], (st.parT[1] * .4 + st.tilt[1]) * pk, .06);
  // lightning
  if (S.fxLight && f.bolt && !rm && Math.random() < f.bolt * dt * clamp(S.fxIntensity, .3, 1.4) && lightning()) emit('bolt');
  let fl = 0, fx = st.flashX;
  for (let i = st.flashQ.length - 1; i >= 0; i--) { const q = st.flashQ[i], a = st.t - q.t; if (a > BOLT_RISE + BOLT_FALL) { st.flashQ.splice(i, 1); continue; } const v = swell(Math.max(0, a)); if (v > fl) { fl = v; fx = q.x; } }
  st.flash = fl * BOLT_MAX * clamp(S.fxIntensity, 0, 1); st.flashX = fx; st.pulse *= Math.pow(.02, dt);      // the 'strength of all effects' slider softens it too
  if (Math.abs(st.pulse) < .003) st.pulse = 0;
  gl.disable(gl.BLEND); gl.useProgram(st.prog); const u = st.u;
  gl.bindBuffer(gl.ARRAY_BUFFER, st.vbuf); const loc = st.aP; gl.enableVertexAttribArray(loc); gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
  gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, st.tex); gl.uniform1i(u.uImg, 0); gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, st.dtex); gl.uniform1i(u.uDepth, 1);
  gl.uniform2f(u.uC, cx, cy); gl.uniform2f(u.uSc, scx, scy); gl.uniform2f(u.uPar, st.par[0], st.par[1]); gl.uniform2f(u.uRes, st.cv.width, st.cv.height);
  gl.uniform2f(u.uTap, st.tap[0], st.tap[1]); gl.uniform1f(u.uTapAge, st.t - st.tapT); gl.uniform1f(u.uT, st.t % 4000); gl.uniform1f(u.uInt, I);
  const warp = S.fxWarp ? 1 : 0, light = S.fxLight ? 1 : 0;
  gl.uniform1f(u.uHaze, (f.haze || 0) * warp); gl.uniform3f(u.uWater, f.water ? f.water[0] : 2, f.water ? f.water[1] : 2, (f.water ? f.water[2] : 0) * warp);
  gl.uniform1f(u.uGlow, (f.glow || 0) * light); gl.uniform1f(u.uFlick, (f.flick || 0) * light); gl.uniform1f(u.uFlash, st.flash * light); gl.uniform1f(u.uFlashX, st.flashX);
  const fc = hexv(f.fog ? f.fog[1] : '#000000'); gl.uniform1f(u.uFog, S.fxFog && f.fog ? f.fog[0] : 0); gl.uniform3f(u.uFogCol, fc[0], fc[1], fc[2]);
  gl.uniform3f(u.uRays, f.rays ? f.rays[0] : 0, f.rays ? f.rays[1] : 0, f.rays && S.fxLight ? f.rays[2] : 0);
  const gc = f.grade ? hexv(f.grade) : [0, 0, 0]; gl.uniform3f(u.uGrade, gc[0], gc[1], gc[2]);
  gl.uniform1f(u.uGrain, S.fxGrain ? 1 : 0); gl.uniform1f(u.uVig, S.fxVignette ? .8 : 0); gl.uniform1f(u.uMono, f.mono ? .92 : 0); gl.uniform1f(u.uPulse, S.fxReact ? st.pulse : 0); gl.uniform1f(u.uWarm, 0);
  gl.drawArrays(gl.TRIANGLES, 0, 3);
  // particles
  const ps = st.ps; if (!ps.length) return;
  const arr = st.parr; let n = 0; const order = [];
  for (let i = ps.length - 1; i >= 0; i--) {
    const p = ps[i]; p.age += dt * (p.burst ? 1 : (rm ? .2 : 1));
    if (p.age >= p.life) { if (p.burst) { ps.splice(i, 1); continue; } spawn(p, st.pK, st.pcols, false); }
    const sp = p.burst ? 1 : I; p.vy += p.g * dt;
    p.x += (p.vx + Math.sin(p.ph + p.age * 1.3) * .012 * p.wob) * dt * sp * (st.h / st.w > 1.2 ? 1.6 : 1); p.y += (p.vy + Math.cos(p.ph * 1.7 + p.age * .9) * .006 * p.wob) * dt * sp; p.rot += p.vr * dt;
    order.push(p);
  }
  // additive (light) particles first, then alpha ones
  order.sort((a, b) => (b.K.add - a.K.add));
  for (const p of order) {
    const al = clamp(p.K.alpha(p, p.age / p.life), 0, 1);
    const o = n * STRIDE; arr[o] = (p.x + st.par[0] * 1.6) * 2 - 1; arr[o + 1] = 1 - (p.y + st.par[1] * 1.6) * 2; arr[o + 2] = p.size * (p.K.k === 1 ? (.55 + .45 * Math.abs(Math.cos(p.rot * .7))) : 1);
    arr[o + 3] = p.rot; arr[o + 4] = p.K.add ? (p.K.k === 2 ? 2 : p.K.k === 3 ? 3 : 0) : (p.K.k === 1 ? 1 : 4); arr[o + 5] = p.col[0]; arr[o + 6] = p.col[1]; arr[o + 7] = p.col[2]; arr[o + 8] = al; n++;
  }
  const nAdd = order.findIndex(p => !p.K.add), addCount = nAdd < 0 ? n : nAdd;
  gl.useProgram(st.pprog); gl.bindBuffer(gl.ARRAY_BUFFER, st.buf); gl.bufferSubData(gl.ARRAY_BUFFER, 0, arr.subarray(0, n * STRIDE));
  const A = (name, size, off) => { const l = st.pa[name]; if (l < 0) return; gl.enableVertexAttribArray(l); gl.vertexAttribPointer(l, size, gl.FLOAT, false, STRIDE * 4, off * 4); };
  A('aP', 2, 0); A('aS', 1, 2); A('aR', 1, 3); A('aK', 1, 4); A('aC', 4, 5);
  gl.uniform1f(st.pu.uD, st.dpr); gl.enable(gl.BLEND);
  if (addCount > 0) { gl.blendFunc(gl.ONE, gl.ONE); gl.drawArrays(gl.POINTS, 0, addCount); }
  if (n - addCount > 0) { gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); gl.drawArrays(gl.POINTS, addCount, n - addCount); }
}

// ----- tilt (gyroscope). iOS asks for permission, and only from a tap.
let tiltOn = false;
function onOri(e) { if (e.gamma == null) return; setTilt(clamp(e.gamma / 28, -1, 1) * -1, clamp((e.beta - 45) / 32, -1, 1) * -1); }
export async function enableTilt(on) {
  if (!on) { window.removeEventListener('deviceorientation', onOri); tiltOn = false; setTilt(0, 0); return true; }
  try {
    const D = window.DeviceOrientationEvent; if (!D) return false;
    if (typeof D.requestPermission === 'function') { const r = await D.requestPermission(); if (r !== 'granted') return false; }
    if (!tiltOn) { window.addEventListener('deviceorientation', onOri, { passive: true }); tiltOn = true; } return true;
  } catch (e) { return false; }
}

// ----- confetti (2D canvas on top of everything)
const CF = { ps: [], raf: 0 };
export function confetti(n = 90, y = .35, cols) {
  if (!S.confetti || rmNow()) return; const cv = document.getElementById('fx'); if (!cv) return;
  const dpr = Math.min(2, devicePixelRatio || 1), W = cv.clientWidth, H = cv.clientHeight; if (cv.width !== W * dpr) { cv.width = W * dpr; cv.height = H * dpr; }
  const css = getComputedStyle(document.documentElement); const acc = css.getPropertyValue('--acc').trim() || '#e2b25a', acc2 = css.getPropertyValue('--acc2').trim() || '#b3271f';
  cols = cols || [acc, acc2, '#ffffff', '#ffe9a8', '#7fd6a0', '#8ab8ff'];
  for (let i = 0; i < n; i++) CF.ps.push({ x: W / 2 + (Math.random() - .5) * W * .5, y: H * y, vx: (Math.random() - .5) * 15, vy: -Math.random() * 15 - 4, r: Math.random() * 6 + 5, c: cols[rnd(cols.length)], a: Math.random() * 6.28, va: (Math.random() - .5) * .4, l: 0, f: Math.random() * .2 + .08, m: 300, s: rnd(3) });
  if (!CF.raf) {
    // the motion is counted in 60 Hz steps of real time, so it falls at the same speed at 30, 60 or 120 frames a second
    const ctx = cv.getContext('2d'); let last = 0; const loop = now => {
      const k = last ? clamp((now - last) / 16.67, .25, 4) : 1; last = now;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0); ctx.clearRect(0, 0, W, H); CF.ps = CF.ps.filter(p => p.y < H + 30 && p.l < p.m);
      for (const p of CF.ps) {
        p.vy += .3 * k; p.vx *= Math.pow(.99, k); p.vx += Math.sin(p.l * .07 + p.a) * .1 * k; if (p.vy > 5.2) p.vy = 5.2; p.x += p.vx * k; p.y += p.vy * k; p.a += p.va * k; p.l += k;
        ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(p.a); ctx.fillStyle = p.c; ctx.globalAlpha = p.l > p.m - 60 ? (p.m - p.l) / 60 : 1; ctx.scale(Math.cos(p.l * p.f) || .05, 1);
        if (p.s === 0) ctx.fillRect(-p.r / 2, -p.r / 3, p.r, p.r * .66); else if (p.s === 1) { ctx.beginPath(); ctx.moveTo(0, -p.r * .8); ctx.lineTo(p.r * .5, 0); ctx.lineTo(0, p.r * .8); ctx.lineTo(-p.r * .5, 0); ctx.fill(); } else { ctx.beginPath(); ctx.arc(0, 0, p.r * .42, 0, 6.28); ctx.fill(); }
        ctx.restore();
      }
      CF.raf = CF.ps.length ? requestAnimationFrame(loop) : 0; if (!CF.raf) ctx.clearRect(0, 0, W, H);
    }; CF.raf = requestAnimationFrame(loop);
  }
}
