// Fantasy Form Guide: 3D hero scenes (Three.js). data-scene = football | rugby | f1
const canvas = document.getElementById('stage');
if (canvas) init().catch((e) => { console.warn('stage', e); canvas.remove(); });

async function init() {
  const THREE = await import('three');
  // let the page paint and settle before the 3D starts; the poster image covers the gap
  if (document.readyState !== 'complete') await new Promise((r) => addEventListener('load', r, { once: true }));
  await new Promise((r) => (window.requestIdleCallback ? requestIdleCallback(r, { timeout: 1200 }) : setTimeout(r, 300)));
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const small = innerWidth <= 900;
  const SCENE = canvas.dataset.scene || 'football';
  const cards = new URLSearchParams(location.search).has('nocards') ? [] : JSON.parse(canvas.dataset.cards || '[]');
  const MATCH = JSON.parse(canvas.dataset.match || 'null');
  const Q = new URLSearchParams(location.search), DBG = Q.has('debug');
  try { await Promise.all([document.fonts.load('900 100px "Archivo"'), document.fonts.load('italic 900 100px "Archivo"'), document.fonts.load('800 100px "Archivo"')]); } catch (e) {}

  // quality tier: full effects on laptops, a lighter set on phones and low-power machines
  const lowEnd = small || (navigator.deviceMemory && navigator.deviceMemory <= 4) || (navigator.hardwareConcurrency || 8) <= 4;
  let tier = Q.get('q') || (lowEnd ? 'low' : 'high');

  const renderer = new THREE.WebGLRenderer({ canvas, antialias: tier === 'off', alpha: false, powerPreference: 'high-performance', stencil: false });
  renderer.setPixelRatio(Math.min(devicePixelRatio, tier === 'high' ? 2 : 1.5));
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  const maxAniso = renderer.capabilities.getMaxAnisotropy();

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(36, 1, 0.1, 420);
  const updaters = [], sims = [];
  const uTime = { value: 0 }, uHype = { value: 0 }, uSide = { value: .5 }, uNight = { value: 0 };
  let hypeUntil = -9;
  const sfx = { roar() {}, whistle() {}, kick() {}, tick() {}, sigh() {}, f1start() {}, engines() {} };
  const standGroups = [];
  const roar = (s = 4, side = .5) => { hypeUntil = uTime.value + s; uSide.value = side; sfx.roar(s, side); };

  // ---------- time of day: the sun sits where it really is over England right now
  const RAD = Math.PI / 180;
  function sunElevation(d) {
    const lat = 52.5 * RAD, day = (Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()) - Date.UTC(d.getUTCFullYear(), 0, 0)) / 864e5;
    const decl = -23.44 * RAD * Math.cos(2 * Math.PI / 365 * (day + 10));
    const ha = (d.getUTCHours() + d.getUTCMinutes() / 60 - 1.5 / 15 - 12) * 15 * RAD;
    return Math.asin(Math.sin(lat) * Math.sin(decl) + Math.cos(lat) * Math.cos(decl) * Math.cos(ha)) / RAD;
  }
  const TOD = { day: 32, dusk: 3, night: -14 };
  const elev = Q.get('tod') in TOD ? TOD[Q.get('tod')] : sunElevation(new Date());
  const night = elev < -4, dusk = !night && elev < 10, lightsOn = elev < 4;
  // weather: about one visit in five gets rain (it stays the same for the whole hour)
  const hr = Math.floor(Date.now() / 36e5), wxRoll = ((hr * 2654435761) >>> 0) % 100;
  const rain = Q.get('wx') ? Q.get('wx') === 'rain' : wxRoll < 20;
  const mon = new Date().getMonth(), dayN = Math.floor(Date.now() / 864e5), snowRoll = ((dayN * 2246822519) >>> 0) % 100;
  const snow = Q.get('wx') ? Q.get('wx') === 'snow' : (!rain && (mon === 11 || mon <= 1) && snowRoll < 22);
  uNight.value = lightsOn ? 1 : 0;
  const H0 = document.documentElement; H0.classList.remove('tod-day', 'tod-dusk', 'tod-night'); H0.classList.add('tod-' + (night ? 'night' : dusk ? 'dusk' : 'day'));
  if (rain) canvas.parentElement.classList.add('wx-rain');
  if (snow) canvas.parentElement.classList.add('wx-snow');

  // ---------- sky (three.js Sky: physically based atmosphere) + image-based light from it
  const { Sky } = await import('three/addons/objects/Sky.js');
  const sky = new Sky(); sky.scale.setScalar(390); scene.add(sky);
  const su = sky.material.uniforms;
  su.turbidity.value = rain ? 16 : dusk ? 5 : 3.2; su.rayleigh.value = rain ? .45 : dusk ? 2.6 : night ? 3 : 1.4;
  su.mieCoefficient.value = rain ? .02 : .005; su.mieDirectionalG.value = dusk ? .86 : .78;
  const sunDir = new THREE.Vector3().setFromSphericalCoords(1, (90 - Math.max(elev, -3.6)) * RAD, dusk || night ? -2.3 : -0.92);
  su.sunPosition.value.copy(sunDir);
  const pmrem = new THREE.PMREMGenerator(renderer), envScene = new THREE.Scene();
  envScene.add(new THREE.Mesh(sky.geometry, sky.material));
  scene.environment = pmrem.fromScene(envScene, 0, .1, 1000).texture;
  const F1N = SCENE === 'f1' && night;
  scene.environmentIntensity = F1N ? .22 : night ? .1 : dusk ? .3 : rain ? .4 : .32;
  const fogCol = night ? 0x0b1526 : dusk ? 0xe8b48c : rain ? 0xaab4b8 : 0xdcebf2;
  scene.fog = new THREE.Fog(fogCol, rain ? 55 : F1N ? 110 : 80, rain ? 165 : F1N ? 330 : 210);

  // ---------- lights
  const hemi = night ? new THREE.HemisphereLight(0x5a6c98, 0x0e1a12, F1N ? .3 : .16) : dusk ? new THREE.HemisphereLight(0xffcfa8, 0x3a5a30, .55) : new THREE.HemisphereLight(0xd8f1ff, 0x4a8a3c, rain ? .85 : .62);
  scene.add(hemi);
  const sun = new THREE.DirectionalLight(night ? 0xeef3ff : dusk ? 0xffb27a : 0xfff1d2, night ? (F1N ? 1.3 : 1.25) : dusk ? 2.3 : rain ? 1.1 : 2.35);
  if (night) sun.position.set(-8, 60, 22); else if (dusk) sun.position.copy(sunDir).multiplyScalar(70).setY(Math.max(9, sunDir.y * 70)); else sun.position.set(-34, 48, 26);
  sun.castShadow = true;
  sun.shadow.mapSize.set(small ? 1024 : 2048, small ? 1024 : 2048);
  Object.assign(sun.shadow.camera, { left: -66, right: 66, top: 56, bottom: -56, near: 1, far: 190 });
  sun.shadow.bias = -0.0004; sun.shadow.normalBias = 0.02;
  scene.add(sun);
  const floodSpots = [];

  const tex = (w, h, draw) => {
    const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d'), w, h);
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = maxAniso; return t;
  };
  let seed = 20261223; const rnd = () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296);
  const glowTex = tex(128, 128, (g, w) => { const gr = g.createRadialGradient(w / 2, w / 2, 0, w / 2, w / 2, w / 2); gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(.25, 'rgba(255,255,255,.55)'); gr.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = gr; g.fillRect(0, 0, w, w); });
  const puffTex = tex(128, 128, (g, w) => { for (let k = 0; k < 9; k++) { const x = w / 2 + (rnd() - .5) * w * .35, y = w / 2 + (rnd() - .5) * w * .35, r = w * (.22 + rnd() * .16); const gr = g.createRadialGradient(x, y, 0, x, y, r); gr.addColorStop(0, 'rgba(255,255,255,.5)'); gr.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = gr; g.fillRect(0, 0, w, w); } });

  // ---------- particles: one pool for smoke (soft, normal blend) and one for sparks, flares and spray (additive)
  function particles(n, additive, map) {
    const geo = new THREE.BufferGeometry();
    const pos = new Float32Array(n * 3), colA = new Float32Array(n * 4), size = new Float32Array(n);
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3).setUsage(THREE.DynamicDrawUsage));
    geo.setAttribute('aCol', new THREE.BufferAttribute(colA, 4).setUsage(THREE.DynamicDrawUsage));
    geo.setAttribute('size', new THREE.BufferAttribute(size, 1).setUsage(THREE.DynamicDrawUsage));
    const mat = new THREE.ShaderMaterial({
      uniforms: { map: { value: map }, uScale: { value: 400 } }, transparent: true, depthWrite: false, fog: false,
      blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending,
      vertexShader: 'attribute float size; attribute vec4 aCol; varying vec4 vC; uniform float uScale; void main(){ vC = aCol; vec4 mv = modelViewMatrix * vec4(position, 1.0); gl_PointSize = size * uScale / -mv.z; gl_Position = projectionMatrix * mv; }',
      fragmentShader: 'uniform sampler2D map; varying vec4 vC; void main(){ vec4 t = texture2D(map, gl_PointCoord); gl_FragColor = vec4(vC.rgb, vC.a * t.a); if (gl_FragColor.a < .003) discard; }',
    });
    const pts = new THREE.Points(geo, mat); pts.frustumCulled = false; pts.renderOrder = additive ? 3 : 2; scene.add(pts);
    const P = Array.from({ length: n }, () => ({ life: 0, age: 0, x: 0, y: -99, z: 0, vx: 0, vy: 0, vz: 0, g: 0, drag: 0, s0: 1, s1: 1, a: 1, c: new THREE.Color() }));
    let head = 0;
    return {
      mat,
      spawn(o) { const p = P[head]; head = (head + 1) % n; Object.assign(p, { age: 0, life: o.life, x: o.x, y: o.y, z: o.z, vx: o.vx || 0, vy: o.vy || 0, vz: o.vz || 0, g: o.g || 0, drag: o.drag || 0, s0: o.s0, s1: o.s1 ?? o.s0, a: o.a ?? 1 }); p.c.set(o.c); },
      update(dt) {
        for (let i = 0; i < n; i++) {
          const p = P[i];
          if (p.age >= p.life) { size[i] = 0; continue; }
          p.age += dt; const k = Math.min(1, p.age / p.life), f = Math.exp(-p.drag * dt);
          p.vx *= f; p.vy = p.vy * f - p.g * dt; p.vz *= f; p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt;
          pos[i * 3] = p.x; pos[i * 3 + 1] = p.y; pos[i * 3 + 2] = p.z;
          size[i] = p.s0 + (p.s1 - p.s0) * k;
          colA[i * 4] = p.c.r; colA[i * 4 + 1] = p.c.g; colA[i * 4 + 2] = p.c.b; colA[i * 4 + 3] = p.a * Math.min(1, k * 8) * (1 - k);
        }
        geo.attributes.position.needsUpdate = geo.attributes.aCol.needsUpdate = geo.attributes.size.needsUpdate = true;
      },
    };
  }
  const smoke = particles(small ? 260 : 520, false, puffTex), glow = particles(small ? 300 : 600, true, glowTex);

  // ---------- visible light beams: open cones with a soft additive shader (brightest at the lamp, fading at the edges)
  const beamMats = {};
  const beamMat = (c, k) => beamMats[c + k] || (beamMats[c + k] = new THREE.ShaderMaterial({
    uniforms: { col: { value: new THREE.Color(c) }, k: { value: k } }, transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, fog: false,
    vertexShader: 'varying vec2 vUv; varying vec3 vN; varying vec3 vV; void main(){ vUv = uv; vec4 mv = modelViewMatrix * vec4(position, 1.0); vN = normalize(normalMatrix * normal); vV = normalize(-mv.xyz); gl_Position = projectionMatrix * mv; }',
    fragmentShader: 'uniform vec3 col; uniform float k; varying vec2 vUv; varying vec3 vN; varying vec3 vV; void main(){ float d = clamp(abs(dot(normalize(vN), normalize(vV))), 0.0, 1.0); float y = clamp(vUv.y, 0.0, 1.0); float a = clamp(d * d * y * y * k, 0.0, 1.0); gl_FragColor = vec4(col * a, a); }',
  }));
  const DOWN = new THREE.Vector3(0, -1, 0);
  function lightBeam(from, to, r1, c, k) {
    const len = from.distanceTo(to), geo = new THREE.CylinderGeometry(.3, r1, len, 28, 1, true); geo.translate(0, -len / 2, 0);
    const m = new THREE.Mesh(geo, beamMat(c, k)); m.position.copy(from); m.quaternion.setFromUnitVectors(DOWN, to.clone().sub(from).normalize());
    m.renderOrder = 4; scene.add(m); return m;
  }
  // pools of light on the ground under a lamp (additive, so dark tarmac glows where it is lit)
  const poolMat = (c, a) => new THREE.MeshBasicMaterial({ map: glowTex, color: c, transparent: true, opacity: a, blending: THREE.AdditiveBlending, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 });
  function pool(x, z, r, c, a, y = .05) { const m = new THREE.Mesh(new THREE.PlaneGeometry(r * 2, r * 2), poolMat(c, a)); m.rotation.x = -Math.PI / 2; m.position.set(x, y, z); m.renderOrder = 1; scene.add(m); return m; }
  updaters.push((t, dt) => { smoke.update(dt); glow.update(dt); });

  // ---------- rain: streaks that fall through the floodlights (vertex shader, no CPU work)
  if (rain) {
    const N = small ? 1800 : 4200, pos = new Float32Array(N * 6);
    for (let i = 0; i < N; i++) {
      const x = (rnd() - .5) * 120, y = rnd() * 34, z = (rnd() - .5) * 80 + 6;
      pos.set([x, y, z, x, y, z], i * 6);
    }
    const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    const end = new Float32Array(N * 2); for (let i = 0; i < N; i++) end[i * 2 + 1] = 1;
    geo.setAttribute('aEnd', new THREE.BufferAttribute(end, 1));
    const rs = new Float32Array(N * 2); for (let i = 0; i < N; i++) rs[i * 2] = rs[i * 2 + 1] = rnd();
    geo.setAttribute('aSeed', new THREE.BufferAttribute(rs, 1));
    const rainMat = new THREE.ShaderMaterial({
      uniforms: { uTime, uNight }, transparent: true, depthWrite: false, fog: false,
      vertexShader: 'attribute float aEnd; attribute float aSeed; uniform float uTime; varying float vA; void main(){ vec3 p = position; float sp = 21.0 + aSeed * 7.0; p.y = mod(p.y - uTime * sp, 34.0); p.x += (34.0 - p.y) * 0.18; p.y -= aEnd * 0.55; p.x += aEnd * 0.1; vA = (1.0 - aEnd) * (0.35 + aSeed * 0.4); gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0); }',
      fragmentShader: 'uniform float uNight; varying float vA; void main(){ gl_FragColor = vec4(vec3(0.86, 0.92, 1.0) * (1.0 + uNight * 0.8), vA * (0.32 + uNight * 0.3)); }',
    });
    const streaks = new THREE.LineSegments(geo, rainMat); streaks.frustumCulled = false; scene.add(streaks);
  }

  // ---------- snow: soft flakes drifting down (vertex shader, no CPU work)
  if (snow) {
    const N = small ? 1500 : 3600, pos = new Float32Array(N * 3), sd = new Float32Array(N);
    for (let i = 0; i < N; i++) { pos.set([(rnd() - .5) * 130, rnd() * 34, (rnd() - .5) * 90 + 6], i * 3); sd[i] = rnd(); }
    const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.BufferAttribute(pos, 3)); geo.setAttribute('aSeed', new THREE.BufferAttribute(sd, 1));
    const snowMat = new THREE.ShaderMaterial({
      uniforms: { uTime, uNight, uPx: { value: renderer.getPixelRatio() } }, transparent: true, depthWrite: false, fog: false,
      vertexShader: 'attribute float aSeed; uniform float uTime; uniform float uPx; varying float vA; void main(){ vec3 p = position; float sp = 1.1 + aSeed * 1.3; p.y = mod(p.y - uTime * sp, 34.0); p.x += sin(uTime * (0.4 + aSeed) + aSeed * 30.0) * 1.2; p.z += cos(uTime * 0.5 + aSeed * 20.0) * 0.8; vec4 mv = modelViewMatrix * vec4(p, 1.0); gl_PointSize = uPx * (2.0 + aSeed * 3.5) * (60.0 / max(8.0, -mv.z)); vA = 0.55 + aSeed * 0.45; gl_Position = projectionMatrix * mv; }',
      fragmentShader: 'uniform float uNight; varying float vA; void main(){ vec2 d = gl_PointCoord - 0.5; float a = smoothstep(0.5, 0.1, length(d)); gl_FragColor = vec4(vec3(1.0) * (1.0 + uNight * 0.6), a * vA); }',
    });
    const flakes = new THREE.Points(geo, snowMat); flakes.frustumCulled = false; scene.add(flakes);
  }

  // ---------- shared materials
  const concrete = new THREE.MeshStandardMaterial({ color: 0xe9eee9, roughness: .85 });
  const roofMat = new THREE.MeshStandardMaterial({ color: 0xf7f9f6, roughness: snow ? .9 : .5, metalness: snow ? 0 : .1 });
  const white = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: .3 });
  const steel = new THREE.MeshStandardMaterial({ color: 0xb9c4bd, metalness: .6, roughness: .4 });

  // ---------- 3D crowd: thousands of individual fans on stepped terraces.
  // Each one bobs, some jump on their own, and a Mexican wave runs round the ground (all on the GPU).
  const pick = (arr) => arr[(rnd() * arr.length) | 0];
  const concreteDark = new THREE.MeshStandardMaterial({ color: 0xc3ccc4, roughness: .9 });
  const trim = new THREE.MeshStandardMaterial({ color: 0x0fa356, roughness: .5 });
  const crowdMat = (stretch, lift, scarf) => {
    const m = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: .8 });
    m.onBeforeCompile = (sh) => {
      sh.uniforms.uTime = uTime; sh.uniforms.uHype = uHype; sh.uniforms.uSide = uSide;
      sh.vertexShader = 'attribute float aPhase;\nattribute float aWave;\nattribute float aTeam;\nuniform float uTime;\nuniform float uHype;\nuniform float uSide;\n' + sh.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>
        float fan = 1.0 - abs(aTeam - uSide);
        float hy = uHype * fan;
        float wv = pow(max(0.0, sin(aWave * 6.2832 * 2.0 - uTime * 1.15)), 16.0);
        float cyc = fract(uTime * (0.32 + aPhase * 0.25 + hy * 0.9) + aPhase * 7.0);
        float jp = step(0.5 - hy * 0.46, fract(aPhase * 13.7)) * (cyc < 0.14 + hy * 0.2 ? sin(cyc / (0.14 + hy * 0.2) * 3.14159) : 0.0) * (1.0 + hy * 0.9);
        ${scarf ? 'transformed *= clamp(hy * 1.8 - 0.2, 0.0, 1.0); transformed.x += sin(uTime * 7.0 + aPhase * 30.0) * 0.07 * hy;' : ''}
        transformed.y *= 1.0 + wv * ${stretch.toFixed(2)};
        transformed.y += wv * ${lift.toFixed(2)} + jp * 0.34 + sin(uTime * 2.4 + aPhase * 6.2832) * 0.022 * (0.5 + aPhase);`);
    };
    m.customProgramCacheKey = () => 'crowd' + stretch + '_' + lift + (scarf ? 's' : '');
    return m;
  };
  const BODY_H = 0.55;
  const bodyMat = crowdMat(0.45, 0.32), headMat = crowdMat(0.0, 0.32 + BODY_H * 0.45), scarfMat = crowdMat(0.0, 0.32 + BODY_H * 0.45, true), seatMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: .6 });
  const bodyGeo = new THREE.CylinderGeometry(0.15, 0.2, BODY_H, 7); bodyGeo.translate(0, BODY_H / 2, 0);
  const headGeo = new THREE.IcosahedronGeometry(0.13, 1);
  const scarfGeo = new THREE.BoxGeometry(0.82, 0.15, 0.03); scarfGeo.translate(0, .42, 0);
  const seatGeo = new THREE.BoxGeometry(0.46, 0.3, 0.42); seatGeo.translate(0, 0.15, 0);
  const neutral = ['#222a26', '#ffffff', '#1d3557', '#8fd3ff', '#c8f53c', '#e6e2d8', '#5a5f66'];
  const skins = ['#f1c27d', '#e0ac69', '#c68642', '#8d5524', '#ffdbac', '#5c3a21', '#f6d0b1'];
  const seatCols = ['#0e8a4a', '#0e8a4a', '#0e8a4a', '#0c7a41', '#ffffff'];
  // fan colours per side; each sport sets these from its two teams before building the ground
  let fanKits = [['#0fa356', '#0fa356', '#ffffff'], ['#ff5a1f', '#ff5a1f', '#13243d']];
  const ROWS = small ? 12 : 17, RISE = 0.52, DEPTH = 0.86, FRONT = 1.3, GAP = 0.62;
  const tmp = new THREE.Object3D(), col = new THREE.Color(), wpos = new THREE.Vector3();
  const ends = { 0: [], 1: [] }, phoneSpots = [];
  // side: 0 = home end, 1 = away end, .5 = mixed main stand
  function stand(len, place, side = .5) {
    const grp = new THREE.Group();
    place(grp); grp.updateMatrixWorld(true);
    for (let r = 0; r < ROWS; r++) {
      const hgt = FRONT + r * RISE;
      const step = new THREE.Mesh(new THREE.BoxGeometry(len, hgt, DEPTH), r % 2 ? concrete : concreteDark);
      step.position.set(0, hgt / 2, r * DEPTH + DEPTH / 2); step.receiveShadow = true; step.castShadow = r === ROWS - 1;
      grp.add(step);
    }
    const backZ = ROWS * DEPTH, topY = FRONT + ROWS * RISE;
    const wall = new THREE.Mesh(new THREE.BoxGeometry(len, topY + 3.2, 0.5), concrete); wall.position.set(0, (topY + 3.2) / 2, backZ + .25); wall.castShadow = wall.receiveShadow = true; grp.add(wall);
    const front = new THREE.Mesh(new THREE.BoxGeometry(len, .18, .2), trim); front.position.set(0, FRONT + .05, .05); grp.add(front);
    const roof = new THREE.Mesh(new THREE.BoxGeometry(len + 1.5, .35, backZ + 4.5), roofMat);
    roof.position.set(0, topY + 3.4, backZ / 2 - 1.5); roof.rotation.x = -0.07; roof.castShadow = true; grp.add(roof);
    const fascia = new THREE.Mesh(new THREE.BoxGeometry(len + 1.5, .7, .25), trim);
    fascia.position.set(0, topY + 3.45, -3.55); fascia.rotation.x = -0.07; grp.add(fascia);
    const perRow = Math.floor(len / GAP), total = perRow * ROWS;
    const seats = new THREE.InstancedMesh(seatGeo, seatMat, total);
    const bodies = new THREE.InstancedMesh(bodyGeo, bodyMat, total);
    const heads = new THREE.InstancedMesh(headGeo, headMat, total);
    const scarves = new THREE.InstancedMesh(scarfGeo, scarfMat, total);
    const phase = new Float32Array(total), wave = new Float32Array(total), team = new Float32Array(total);
    let n = 0, si = 0;
    for (let r = 0; r < ROWS; r++) {
      const fy = FRONT + r * RISE, z = r * DEPTH + DEPTH * .55;
      for (let k = 0; k < perRow; k++) {
        const x = -len / 2 + GAP / 2 + k * GAP;
        tmp.position.set(x, fy, z); tmp.rotation.set(0, 0, 0); tmp.scale.set(1, 1, 1); tmp.updateMatrix();
        seats.setMatrixAt(si, tmp.matrix); seats.setColorAt(si, col.set(pick(seatCols))); si++;
        if (rnd() < 0.86) {
          const q = rnd(), tm = side === .5 ? (q < .55 ? 0 : q < .78 ? 1 : .5) : (q < .9 ? side : .5);
          const shirt = tm === .5 ? pick(neutral) : pick(fanKits[tm]);
          const jitter = (rnd() - .5) * .1, sc = .9 + rnd() * .22;
          tmp.position.set(x + jitter, fy + 0.22, z - .02); tmp.rotation.set(0, (rnd() - .5) * .5, 0); tmp.scale.set(1, sc, 1); tmp.updateMatrix();
          bodies.setMatrixAt(n, tmp.matrix); bodies.setColorAt(n, col.set(shirt));
          tmp.position.set(x + jitter, fy + 0.22 + BODY_H * sc + 0.11, z - .02); tmp.scale.set(1, 1, 1); tmp.updateMatrix();
          heads.setMatrixAt(n, tmp.matrix); heads.setColorAt(n, col.set(pick(skins)));
          scarves.setMatrixAt(n, tmp.matrix); scarves.setColorAt(n, col.set(tm === .5 ? shirt : fanKits[tm][(n % 3) ? 0 : fanKits[tm].length - 1]));
          wpos.set(x, 0, z); grp.localToWorld(wpos);
          phase[n] = rnd(); wave[n] = (Math.atan2(wpos.z, wpos.x) / (Math.PI * 2) + 1) % 1; team[n] = tm;
          if (rnd() < .09) { const hp = new THREE.Vector3(x, fy + 1.05, z); grp.localToWorld(hp); phoneSpots.push(hp); }
          n++;
        }
      }
    }
    [bodies, heads, scarves].forEach((im) => {
      im.count = n;
      im.geometry = im.geometry.clone();
      im.geometry.setAttribute('aPhase', new THREE.InstancedBufferAttribute(phase, 1));
      im.geometry.setAttribute('aWave', new THREE.InstancedBufferAttribute(wave, 1));
      im.geometry.setAttribute('aTeam', new THREE.InstancedBufferAttribute(team, 1));
      im.receiveShadow = true; grp.add(im);
    });
    scarves.receiveShadow = false;
    seats.receiveShadow = true; grp.add(seats);
    scene.add(grp);
    if (side !== .5) ends[side].push({ grp, len });
    standGroups.push({ grp, len, side });
  }
  // flares and coloured smoke from the scoring side's end
  const flareJobs = [];
  function flares(side, dur = 4.5) {
    const list = ends[side]; if (!list.length) return;
    const { grp, len } = list[0];
    const c = fanKits[side][0], c2 = fanKits[side][fanKits[side].length - 1];
    for (let k = 0; k < (small ? 3 : 5); k++) {
      const p = new THREE.Vector3((k / ((small ? 3 : 5) - 1) - .5) * len * .75 + (rnd() - .5) * 2, FRONT + (1 + (k % 3)) * RISE + 1, (1 + (k % 3)) * DEPTH);
      grp.localToWorld(p); flareJobs.push({ p, until: uTime.value + dur * (.75 + rnd() * .3), c: k % 2 ? c2 : c, acc: 0 });
    }
  }
  updaters.push((t, dt) => {
    for (let i = flareJobs.length - 1; i >= 0; i--) {
      const j = flareJobs[i]; if (t > j.until) { flareJobs.splice(i, 1); continue; }
      j.acc += dt;
      while (j.acc > .045) {
        j.acc -= .045;
        glow.spawn({ x: j.p.x + (rnd() - .5) * .2, y: j.p.y, z: j.p.z, vy: 1.2 + rnd(), vx: (rnd() - .5) * .6, vz: (rnd() - .5) * .6, life: .35, s0: 1.1, s1: .2, c: rnd() < .5 ? '#ff3b2a' : '#ffd0a0', a: .9 });
        if (rnd() < .6) smoke.spawn({ x: j.p.x, y: j.p.y + .4, z: j.p.z, vy: 1.6 + rnd() * .8, vx: .4 + (rnd() - .5) * .8, vz: (rnd() - .5) * .8, drag: .5, life: 3.6 + rnd() * 1.5, s0: 1.4, s1: 7 + rnd() * 3, c: j.c, a: .55 });
      }
    }
  });

  // ---------- scrolling LED boards
  const ledTex = tex(2048, 128, (g, w, h) => {
    g.fillStyle = '#0b1a12'; g.fillRect(0, 0, w, h);
    const items = [['FANTASY', '#ffffff'], ['FORM', '#c8f53c'], ['GUIDE', '#ffffff'], ['·', '#ff5a1f'], ['PLAY CAPTAIN CLASH', '#ff8a3d'], ['·', '#ff5a1f'], ['GUESS THE PLAYER', '#8fd3ff'], ['·', '#ff5a1f']];
    g.font = '900 72px "Archivo", sans-serif'; g.textBaseline = 'middle';
    let x = 30; while (x < w) { for (const [t, c] of items) { g.fillStyle = c; g.fillText(t, x, h / 2 + 4); x += g.measureText(t).width + 30; } }
  });
  ledTex.wrapS = THREE.RepeatWrapping;
  const boardTex = [];
  const board = (len, x, z, ry) => {
    const t = ledTex.clone(); t.needsUpdate = true; t.repeat.set(len / 30, 1);
    const m = new THREE.Mesh(new THREE.BoxGeometry(len, .9, .12), [concrete, concrete, concrete, concrete, new THREE.MeshBasicMaterial({ map: t }), concrete]);
    m.position.set(x, .45, z); m.rotation.y = ry; m.castShadow = true; scene.add(m); boardTex.push(t);
  };
  updaters.push((t) => boardTex.forEach((bt) => { bt.offset.x = (t * .04) % 1; }));

  // ---------- grass
  const ground = (color, w = 170, d = 140) => { const m = new THREE.Mesh(new THREE.PlaneGeometry(w, d), new THREE.MeshStandardMaterial({ color, roughness: 1 })); m.rotation.x = -Math.PI / 2; m.position.y = -0.02; m.receiveShadow = true; scene.add(m); };

  // ---------- a stadium around a pitch (football and rugby)
  let bigScreen = null;
  function stadium(PW, PH, drawLines, stripes) {
    const W = small ? 2048 : 3072, H = Math.round(W * (PH + 3) / (PW + 3));
    const pt = tex(W, H, (g, w, h) => {
      const a = rain ? ['#3a9a44', '#33903e'] : ['#43b04d', '#3aa245'];
      for (let i = 0; i < stripes; i++) { g.fillStyle = i % 2 ? a[0] : a[1]; g.fillRect(i * w / stripes, 0, w / stripes + 1, h); }
      // faint cross-mowing, then wear in the goalmouths and the centre circle
      for (let j = 0; j < 8; j++) { g.fillStyle = j % 2 ? 'rgba(255,255,255,.018)' : 'rgba(0,30,0,.018)'; g.fillRect(0, j * h / 8, w, h / 8 + 1); }
      const wear = (x, y, rx, ry, al) => { g.save(); g.translate(x, y); g.scale(rx, ry); const gr = g.createRadialGradient(0, 0, 0, 0, 0, 1); gr.addColorStop(0, `rgba(120,105,60,${al})`); gr.addColorStop(.6, `rgba(110,110,60,${al * .45})`); gr.addColorStop(1, 'rgba(110,110,60,0)'); g.fillStyle = gr; g.beginPath(); g.arc(0, 0, 1, 0, Math.PI * 2); g.fill(); g.restore(); };
      const s = w / (PW + 3);
      wear(w * .5, h * .5, 4 * s, 4 * s, .16);
      [1.5 + 1.2, PW + 1.5 - 1.2].forEach((x) => { wear(x * s, h * .5, 2.6 * s, 3.6 * s, .3); wear(x * s, h * .5, 6 * s, 5 * s, .1); });
      for (let k = 0; k < 9000; k++) { g.fillStyle = rnd() < .5 ? 'rgba(255,255,255,.035)' : 'rgba(0,40,0,.045)'; g.fillRect(rnd() * w, rnd() * h, 2 + rnd() * 6, 1 + rnd() * 2); }
      g.strokeStyle = 'rgba(255,255,255,.95)'; g.fillStyle = '#fff'; g.lineWidth = w / 300;
      drawLines(g, w, h, w / ((PW + 3) * 2));
    });
    const pitch = new THREE.Mesh(new THREE.PlaneGeometry(PW + 3, PH + 3), new THREE.MeshStandardMaterial({ map: pt, roughness: rain ? .42 : .95, envMapIntensity: rain ? 1.4 : 1 }));
    pitch.rotation.x = -Math.PI / 2; pitch.receiveShadow = true; scene.add(pitch);
    ground(snow ? 0xe6eeec : rain ? 0x2a8236 : 0x2f8f3d);
    stand(PW + 6, (g) => { g.position.set(0, 0, -(PH / 2 + 4.2)); g.rotation.y = Math.PI; }, .5);
    stand(PH + 4, (g) => { g.position.set(-(PW / 2 + 4.2), 0, 0); g.rotation.y = -Math.PI / 2; }, 1);
    stand(PH + 4, (g) => { g.position.set(PW / 2 + 4.2, 0, 0); g.rotation.y = Math.PI / 2; }, 0);
    board(PW - 4, 0, -(PH / 2 + 1.9), 0);
    board(PH - 6, -(PW / 2 + 2.6), 0, Math.PI / 2);
    board(PH - 6, PW / 2 + 2.6, 0, -Math.PI / 2);
    {
      const SW = 12, SH = SW * 9 / 16, g = new THREE.Group(), live = tier === 'high' && !small;
      const rt = live ? new THREE.WebGLRenderTarget(512, 288, { samples: 2 }) : null;
      const still = tex(512, 288, (c, w, h) => { const gr = c.createLinearGradient(0, 0, w, h); gr.addColorStop(0, '#0fa356'); gr.addColorStop(1, '#0b1a12'); c.fillStyle = gr; c.fillRect(0, 0, w, h); c.fillStyle = '#fff'; c.textAlign = 'center'; c.font = '900 54px "Archivo", sans-serif'; c.fillText('FANTASY', w / 2, 120); c.fillStyle = '#c8f53c'; c.font = 'italic 900 54px "Archivo", sans-serif'; c.fillText('FORM GUIDE', w / 2, 182); });
      const scrM = new THREE.MeshBasicMaterial({ map: live ? rt.texture : still, color: new THREE.Color(.92, .92, .92), fog: false });
      const scr = new THREE.Mesh(new THREE.PlaneGeometry(SW, SH), scrM); g.add(scr);
      const frameM = new THREE.MeshStandardMaterial({ color: 0x15191a, roughness: .5, metalness: .4 });
      const fr = new THREE.Mesh(new THREE.BoxGeometry(SW + .7, SH + 2.4, .6), frameM); fr.position.set(0, -.75, -.35); fr.castShadow = true; g.add(fr);
      const sbT = tex(1024, 96, () => {}), sbM = new THREE.MeshBasicMaterial({ map: sbT, fog: false });
      const strip = new THREE.Mesh(new THREE.PlaneGeometry(SW, SW * 96 / 1024), sbM); strip.position.set(0, -SH / 2 - .85, .01); g.add(strip);
      let lastS = '';
      const drawStrip = (tag) => { const c = sbT.image.getContext('2d'), w = 1024, h = 96, key = SB.s.join('-') + tag; if (key === lastS) return; lastS = key; c.fillStyle = '#0b1a12'; c.fillRect(0, 0, w, h); c.font = '900 56px "Archivo", sans-serif'; c.textBaseline = 'middle'; c.fillStyle = SB.cols[0]; c.fillRect(0, 0, 14, h); c.fillStyle = SB.cols[1]; c.fillRect(w - 14, 0, 14, h); c.fillStyle = '#fff'; c.textAlign = 'left'; c.fillText(SB.names[0], 40, 52); c.textAlign = 'right'; c.fillText(SB.names[1], w - 40, 52); c.textAlign = 'center'; c.fillStyle = '#c8f53c'; c.fillText(SB.s[0] + ' - ' + SB.s[1], w / 2, 52); if (tag) { c.fillStyle = '#ff5a1f'; c.font = '900 30px "Archivo", sans-serif'; c.fillText(tag, w / 2 + 190, 52); } sbT.needsUpdate = true; };
      [-SW / 2 + 1, SW / 2 - 1].forEach((x) => { const leg = new THREE.Mesh(new THREE.CylinderGeometry(.22, .3, 8, 8), steel); leg.position.set(x, -SH / 2 - 5.5, -.4); g.add(leg); });
      // in the far-right corner between the two stands, angled at the hero camera, so it stays in frame on every screen shape
      g.position.set(PW / 2 + 8.75, 7, -(PH / 2 + 5.5)); g.rotation.y = -.5; scene.add(g);
      const tvCam = new THREE.PerspectiveCamera(38, 16 / 9, .5, 260), tvLook = new THREE.Vector3(), tvPos = new THREE.Vector3();
      let fN = 0;
      bigScreen = {
        g, tvCam, rt,
        update(dt) {
          drawStrip(replay ? 'REPLAY' : '');
          if (!live || !cfg.ballV) return;
          if (++fN % 2) return;
          const b = cfg.ballV();
          tvPos.set(b.x * .8, 16, PH / 2 + 3); tvCam.position.lerp(tvPos, fN < 3 ? 1 : .2); tvLook.lerp(b, fN < 3 ? 1 : .25); tvCam.lookAt(tvLook);
          scr.visible = false; const hid = cardObjs.flatMap((o) => [o.grp, o.ring, o.lead]), vis = hid.map((m) => m.visible); hid.forEach((m) => { m.visible = false; }); const prev = renderer.getRenderTarget(); renderer.setRenderTarget(rt); renderer.clear(); renderer.render(scene, tvCam); renderer.setRenderTarget(prev); scr.visible = true; hid.forEach((m, k) => { m.visible = vis[k]; });
        },
      };
    }
    const headMatF = new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0xfff6d8, emissiveIntensity: lightsOn ? 9 : .35 });
    [[-1, -1], [1, -1], [-1, 1], [1, 1]].forEach(([sx, sz]) => {
      const g = new THREE.Group();
      const mast = new THREE.Mesh(new THREE.CylinderGeometry(.3, .55, 30, 8), steel); mast.position.y = 15; mast.castShadow = true; g.add(mast);
      const head = new THREE.Mesh(new THREE.BoxGeometry(4.2, 2.6, .5), headMatF);
      head.position.y = 31; g.add(head);
      g.position.set(sx * (PW / 2 + 15), 0, sz * (PH / 2 + 15)); g.lookAt(0, 0, 0); head.rotation.x = .35;
      scene.add(g);
      if (lightsOn) {
        const hp = new THREE.Vector3(); head.getWorldPosition(hp);
        const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex, color: 0xfff4dc, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, opacity: night ? .95 : .6, fog: false }));
        sp.position.copy(hp); sp.scale.setScalar(night ? 16 : 10); scene.add(sp);
        const aim = new THREE.Vector3(sx * -6, 0, sz * -4);
        lightBeam(hp, aim, 16, 0xfff4dc, (rain ? .2 : night ? .1 : .05) * (small ? .8 : 1));
        if (tier === 'high') {
          const L = new THREE.SpotLight(0xf3f6ff, night ? 2.4 : 1.1, 0, .5, .75, 0); L.position.copy(hp); L.target.position.set(sx * -6, 0, sz * -4);
          scene.add(L, L.target); floodSpots.push(L);
        }
      }
    });
  }
  // real-metre helpers for line drawing: s = pixels per metre, margin 3 m
  const line = (g, x1, y1, x2, y2) => { g.beginPath(); g.moveTo(x1, y1); g.lineTo(x2, y2); g.stroke(); };

  // ======================================================== PLAYERS
  // Movement comes from Yuka (game AI library): every player is a Yuka Vehicle with
  // arrive, pursuit and separation steering. The figures are jointed models posed from that velocity.
  let YUKA = null;
  if (SCENE !== 'f1') { try { YUKA = await import('https://cdn.jsdelivr.net/npm/yuka@0.7.8/build/yuka.module.js'); } catch (e) { console.warn('yuka', e); } }
  // live scorebug in the corner of the hero
  const SB = { names: SCENE === 'rugby' ? ['GRN', 'NVY'] : ['GRN', 'ORA'], cols: SCENE === 'rugby' ? ['#0fa356', '#1d3557'] : ['#0fa356', '#ff5a1f'], s: [0, 0], len: SCENE === 'rugby' ? 80 : 90, min: -1, el: null };
  if (MATCH && SCENE === 'football') { SB.names = [MATCH.h.n, MATCH.a.n]; SB.cols = [MATCH.h.shirt, MATCH.a.shirt]; }
  if (YUKA && SCENE !== 'f1') {
    const el = document.createElement('div'); el.className = 'scorebug'; el.setAttribute('aria-hidden', 'true');
    const cap = MATCH && SCENE === 'football' ? `<span class="sb-cap">Simulated preview · ${MATCH.when}</span>` : '';
    el.innerHTML = `${cap}<span class="sb-live">Live sim</span><span class="sb-t"><i style="background:${SB.cols[0]}"></i>${SB.names[0]}</span><b class="sb-s">0</b><b class="sb-s">0</b><span class="sb-t">${SB.names[1]}<i style="background:${SB.cols[1]}"></i></span><span class="sb-c">0'</span>`;
    canvas.parentElement.appendChild(el); SB.el = el;
  }
  // broadcast overlays: replay / onboard bug and the wipe between camera cuts
  const bug = document.createElement('div'); bug.className = 'tvbug'; bug.setAttribute('aria-hidden', 'true'); canvas.parentElement.appendChild(bug);
  const wipe = document.createElement('div'); wipe.className = 'tvwipe'; wipe.setAttribute('aria-hidden', 'true'); canvas.parentElement.appendChild(wipe);
  const doWipe = (mid) => { wipe.classList.remove('go'); void wipe.offsetWidth; wipe.classList.add('go'); setTimeout(mid, 260); };
  const showBug = (txt) => { bug.textContent = txt || ''; bug.classList.toggle('on', !!txt); };
  const score = (team, pts) => {
    SB.s[team] += pts; if (!SB.el) return;
    const b = SB.el.querySelectorAll('.sb-s'); b[team].textContent = SB.s[team];
    SB.el.classList.remove('flash'); void SB.el.offsetWidth; SB.el.classList.add('flash');
  };
  const matchClock = (t) => {
    if (!SB.el) return;
    const m = Math.floor(t / 4) % SB.len;
    if (m === SB.min) return;
    if (m < SB.min) { SB.s = [0, 0]; SB.el.querySelectorAll('.sb-s').forEach((b) => { b.textContent = '0'; }); }
    SB.min = m; SB.el.querySelector('.sb-c').textContent = m + 1 + "'";
  };
  const em = YUKA ? new YUKA.EntityManager() : null;
  const PS = .82;
  const matC = {}, mc = (c) => matC[c] || (matC[c] = new THREE.MeshStandardMaterial({ color: c, roughness: .72 }));
  const PG = {
    torso: new THREE.BoxGeometry(.5, .6, .28),
    pelvis: new THREE.BoxGeometry(.46, .2, .26),
    head: new THREE.SphereGeometry(.16, 14, 10),
    hair: new THREE.SphereGeometry(.17, 14, 8, 0, Math.PI * 2, 0, Math.PI * .5),
    sleeve: new THREE.BoxGeometry(.15, .24, .15).translate(0, -.1, 0),
    fore: new THREE.BoxGeometry(.11, .36, .11).translate(0, -.18, 0),
    thigh: new THREE.BoxGeometry(.19, .36, .2).translate(0, -.16, 0),
    shin: new THREE.BoxGeometry(.15, .46, .15).translate(0, -.21, 0),
    boot: new THREE.BoxGeometry(.16, .1, .3).translate(0, -.46, .06),
  };
  const hairs = ['#2b1d12', '#4a3020', '#111111', '#7a5230', '#d9b26a', '#1a1a1a', '#5a3a22'];
  const lum = (hex) => { const c = new THREE.Color(hex); return .2126 * c.r + .7152 * c.g + .0722 * c.b; };
  // shirt faces: stripes front and back, the squad number on the back
  const shirtCache = {};
  function shirtMats(kit, num, name) {
    const face = (n, nm) => {
      const t = tex(nm ? 256 : 128, nm ? 256 : 128, (g, w, h) => {
        g.fillStyle = kit.shirt; g.fillRect(0, 0, w, h);
        if (kit.stripe) { g.fillStyle = kit.stripe; for (let i = 1; i < 7; i += 2) g.fillRect(i * w / 7, 0, w / 7, h); }
        if (kit.band) { g.fillStyle = kit.band; g.fillRect(0, h * .34, w, h * .2); }
        if (n) {
          const fg = kit.num || (lum(kit.shirt) > .45 ? '#13243d' : '#ffffff');
          if (kit.stripe) { g.fillStyle = kit.shirt; g.beginPath(); g.roundRect(w * .2, h * .16, w * .6, h * .66, 10); g.fill(); }
          g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillStyle = fg;
          if (nm) {
            const up = nm.toUpperCase(); let fs = 40; g.font = `800 ${fs}px "Archivo", sans-serif`; while (g.measureText(up).width > w * .78 && fs > 20) { fs -= 2; g.font = `800 ${fs}px "Archivo", sans-serif`; }
            g.fillText(up, w / 2, h * .24); g.font = '900 120px "Archivo", sans-serif'; g.fillText(String(n), w / 2, h * .6);
          } else { g.font = '900 70px "Archivo", sans-serif'; g.fillText(String(n), w / 2, h * .52); }
        }
      });
      return new THREE.MeshStandardMaterial({ map: t, roughness: .72 });
    };
    const key = kit.shirt + (kit.stripe || '') + (kit.band || '');
    const c = shirtCache[key] || (shirtCache[key] = { side: mc(kit.shirt), front: kit.stripe || kit.band ? face(0) : mc(kit.shirt) });
    return [c.side, c.side, c.side, c.side, c.front, num ? face(num, name) : c.front];
  }
  const P = (p) => p.v.position;
  const flat = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);
  function player(kit, x, z, team, num) {
    const root = new THREE.Group(), body = new THREE.Group(); root.add(body);
    const add = (geo, c, par, sh) => { const m = new THREE.Mesh(geo, typeof c === 'string' ? mc(c) : c); m.castShadow = sh === 2 || (!!sh && !small); par.add(m); return m; };
    const torso = add(PG.torso, shirtMats(kit, num), body, 2); torso.position.y = 1.14;
    add(PG.pelvis, kit.shorts, body).position.y = .86;
    const headG = new THREE.Group(); headG.position.y = 1.62; body.add(headG);
    add(PG.head, kit.skin, headG, 1);
    add(PG.hair, kit.hair, headG).position.set(0, .015, -.012);
    const limb = (par, px, py) => { const g = new THREE.Group(); g.position.set(px, py, 0); par.add(g); return g; };
    const elbows = [], knees = [];
    const arms = [-.32, .32].map((px) => { const g = limb(body, px, 1.4); add(PG.sleeve, kit.sleeve || kit.shirt, g); const e = limb(g, 0, -.2); add(PG.fore, kit.skin, e); elbows.push(e); return g; });
    const legs = [-.12, .12].map((px) => { const g = limb(body, px, .84); add(PG.thigh, kit.shorts, g, 1); const k = limb(g, 0, -.34); add(PG.shin, kit.socks, k, 1); add(PG.boot, '#15191a', k); knees.push(k); return g; });
    root.scale.setScalar(PS); scene.add(root);
    const v = new YUKA.Vehicle();
    v.position.set(x, 0, z); v.maxSpeed = 4.3; v.maxForce = 26; v.updateOrientation = false; v.boundingRadius = .45;
    v.updateNeighborhood = true; v.neighborhoodRadius = 1.5;
    const arrive = new YUKA.ArriveBehavior(new YUKA.Vector3(x, 0, z), .5, .12);
    const sep = new YUKA.SeparationBehavior(); sep.weight = 1.5;
    const pursue = new YUKA.PursuitBehavior(null, .45); pursue.active = false;
    v.steering.add(arrive); v.steering.add(sep); v.steering.add(pursue);
    em.add(v);
    return { root, body, headG, arms, legs, elbows, knees, v, arrive, pursue, sep, team, torso, kit, num, yaw: team ? -Math.PI / 2 : Math.PI / 2, ph: rnd() * 6, hy: 0,
      down: 0, downT: 0, upAt: 0, stun: 0, kick: -9, throwT: -9, hold: 0, next: 0, dive: 0, diveS: 0, cheer: false, bind: 0,
      broke: 0, passAt: 0, spot: null, force: false, base: 4.3 };
  }
  const setT = (p, x, z) => { p.arrive.target.set(x, 0, z); };
  const chase = (p, q) => { p.pursue.evader = q ? q.v : null; p.pursue.active = !!q; p.arrive.active = !q; p.sep.active = !q; };
  function pose(p, dt, look, now) {
    const vel = p.v.velocity, sp = Math.hypot(vel.x, vel.z);
    if (p.dive < now && p.down < .5) {
      const want = sp > .4 ? Math.atan2(vel.x, vel.z) : Math.atan2(look.x - P(p).x, look.z - P(p).z);
      let dy = want - p.yaw; dy = Math.atan2(Math.sin(dy), Math.cos(dy)); p.yaw += dy * Math.min(1, dt * 9);
    }
    p.ph += dt * (2 + sp * 2.3);
    const amp = p.down > .05 ? 0 : Math.min(1, sp / 3.6) * .9, s = Math.sin(p.ph), c = Math.cos(p.ph);
    p.legs[0].rotation.x = s * amp; p.legs[1].rotation.x = -s * amp;
    p.knees[0].rotation.x = Math.max(0, -c) * amp * 1.5 + .05; p.knees[1].rotation.x = Math.max(0, c) * amp * 1.5 + .05;
    p.arms[0].rotation.x = -s * amp * .8; p.arms[1].rotation.x = s * amp * .8;
    p.arms[0].rotation.z = -.08; p.arms[1].rotation.z = .08;
    p.elbows[0].rotation.x = p.elbows[1].rotation.x = -(.25 + amp * .75);
    const k = now - p.kick; if (k >= 0 && k < .35) { const q = k / .35; p.legs[1].rotation.x = -1.5 * Math.sin(q * Math.PI); p.knees[1].rotation.x = Math.max(0, Math.cos(q * Math.PI * 1.4)) * 1.1; }
    const th = now - p.throwT; if (th >= 0 && th < .3) { p.arms[0].rotation.x = p.arms[1].rotation.x = -1.3 * Math.sin(th / .3 * Math.PI); p.elbows[0].rotation.x = p.elbows[1].rotation.x = -.3; }
    let y = Math.abs(Math.sin(p.ph)) * .06 * amp;
    if (p.cheer) {
      y = Math.abs(Math.sin(now * 7 + p.ph)) * .42;
      p.arms[0].rotation.x = p.arms[1].rotation.x = -2.8 + Math.sin(now * 9 + p.ph) * .25; p.arms[0].rotation.z = -.35; p.arms[1].rotation.z = .35;
      p.elbows[0].rotation.x = p.elbows[1].rotation.x = -.15;
    }
    p.down += (p.downT - p.down) * Math.min(1, dt * 7);
    p.bindS = (p.bindS || 0) + (p.bind - (p.bindS || 0)) * Math.min(1, dt * 6);
    const bind = p.bindS * (1 - p.down);
    if (bind > .05) { p.arms[0].rotation.x = p.arms[1].rotation.x = -1.5 * bind; }
    const lean = Math.min(1, sp / 4.4) * .16 * (1 - p.down) * (p.cheer ? 0 : 1);
    p.body.rotation.x = p.down * Math.PI / 2 * .97 + bind * .8 + lean;
    p.body.position.y = p.down * .16;
    p.body.rotation.z += ((p.dive > now ? p.diveS : 0) - p.body.rotation.z) * Math.min(1, dt * (p.dive > now ? 12 : 3.5));
    y += Math.abs(p.body.rotation.z) * .2;
    if (p.dive > now) {
      // full stretch: arms past the head, a little air under the body
      const q = 1 - (p.dive - now) / .9;
      p.arms[0].rotation.x = p.arms[1].rotation.x = -2.95; p.arms[0].rotation.z = -.15; p.arms[1].rotation.z = .15; p.elbows[0].rotation.x = p.elbows[1].rotation.x = -.05;
      p.legs[0].rotation.x = .25; p.legs[1].rotation.x = -.15; p.knees[0].rotation.x = .3; p.knees[1].rotation.x = .1;
      y += Math.sin(Math.min(1, q * 1.7) * Math.PI) * .5;
    }
    if (p.holdUp) { p.arms[0].rotation.x = p.arms[1].rotation.x = -2.95; p.arms[0].rotation.z = -.2; p.arms[1].rotation.z = .2; p.elbows[0].rotation.x = p.elbows[1].rotation.x = -1.15; }
    if (p.jumpT > now) { const q = 1 - (p.jumpT - now) / .5; y += Math.sin(q * Math.PI) * .55; p.arms[0].rotation.x = p.arms[1].rotation.x = -1.3; p.arms[0].rotation.z = -.5; p.arms[1].rotation.z = .5; p.knees[0].rotation.x = p.knees[1].rotation.x = .7; }
    { const hk = now - (p.headT || -9); if (hk >= 0 && hk < .3) p.body.rotation.x += Math.sin(hk / .3 * Math.PI) * .55; }
    p.kn = (p.kn || 0) + ((p.kneelT || 0) - (p.kn || 0)) * Math.min(1, dt * 7);
    p.rd = (p.rd || 0) + ((p.rideT || 0) - (p.rd || 0)) * Math.min(1, dt * 6);
    p.legs[0].rotation.z = -.14 * p.kn - .35 * p.rd; p.legs[1].rotation.z = .14 * p.kn + .35 * p.rd;
    if (p.kn > .02) {
      // on the knees by the corner flag, leaning back, arms out to the crowd
      const q = p.kn;
      p.legs[0].rotation.x = p.legs[1].rotation.x = p.legs[0].rotation.x * (1 - q); p.knees[0].rotation.x = p.knees[1].rotation.x = 1.55 * q + p.knees[0].rotation.x * (1 - q);
      p.body.position.y -= .44 * q; p.body.rotation.x -= .45 * q; y *= 1 - q;
      p.arms[0].rotation.x = p.arms[1].rotation.x = -2.3 * q + p.arms[0].rotation.x * (1 - q); p.arms[0].rotation.z = -.9 * q; p.arms[1].rotation.z = .9 * q; p.elbows[0].rotation.x = p.elbows[1].rotation.x = -.1;
    }
    p.lf = (p.lf || 0) + ((p.liftT || 0) - (p.lf || 0)) * Math.min(1, dt * 6);
    if (p.lf > .02) {
      const q = p.lf; y += 1.15 * q;
      p.arms[0].rotation.x = p.arms[1].rotation.x = -3 * q + p.arms[0].rotation.x * (1 - q); p.arms[0].rotation.z = -.1; p.arms[1].rotation.z = .1; p.elbows[0].rotation.x = p.elbows[1].rotation.x = -.1;
      p.legs[0].rotation.x = p.legs[1].rotation.x = 0; p.knees[0].rotation.x = p.knees[1].rotation.x = .15;
    }
    if (p.rd > .02) {
      const q = p.rd;
      p.body.rotation.x += .95 * q; y = y * (1 - q) + .38 * q;
      p.arms[0].rotation.x = p.arms[1].rotation.x = -1.6 * q + p.arms[0].rotation.x * (1 - q); p.knees[0].rotation.x = p.knees[1].rotation.x = 1.2 * q;
    }
    // the head follows the ball
    let hw = Math.atan2(look.x - P(p).x, look.z - P(p).z) - p.yaw; hw = Math.atan2(Math.sin(hw), Math.cos(hw));
    p.hy += (Math.max(-1.1, Math.min(1.1, hw)) * (1 - p.down) - p.hy) * Math.min(1, dt * 6); p.headG.rotation.y = p.hy;
    p.root.position.set(P(p).x, y, P(p).z); p.root.rotation.y = p.yaw;
  }
  // parts of each player that a replay needs to put back
  const rigParts = (p) => [p.root, p.body, p.headG, ...p.arms, ...p.elbows, ...p.legs, ...p.knees];

  // replay recorder: samples every tracked object at 30 Hz into a ring buffer, plays it back slowed down
  const REC_HZ = 30, REC_LEN = 7 * REC_HZ;
  const rec = { objs: [], buf: null, times: new Float64Array(REC_LEN), n: 0, head: 0, last: -9,
    track(list) { this.objs = list; this.buf = new Float32Array(REC_LEN * list.length * 7); },
    capture(t) {
      if (!this.buf || t - this.last < 1 / REC_HZ) return; this.last = t;
      const o = this.head * this.objs.length * 7;
      this.objs.forEach((m, i) => { const k = o + i * 7; this.buf[k] = m.position.x; this.buf[k + 1] = m.position.y; this.buf[k + 2] = m.position.z; this.buf[k + 3] = m.quaternion.x; this.buf[k + 4] = m.quaternion.y; this.buf[k + 5] = m.quaternion.z; this.buf[k + 6] = m.quaternion.w; });
      this.times[this.head] = t; this.head = (this.head + 1) % REC_LEN; this.n = Math.min(REC_LEN, this.n + 1);
    },
    apply(t) {
      let i0 = -1, i1 = -1;
      for (let j = 0; j < this.n; j++) { const i = (this.head - this.n + j + REC_LEN) % REC_LEN; if (this.times[i] <= t) i0 = i; else { i1 = i; break; } }
      if (i0 < 0) i0 = i1; if (i1 < 0) i1 = i0; if (i0 < 0) return;
      const t0 = this.times[i0], t1 = this.times[i1], a = t1 > t0 ? (t - t0) / (t1 - t0) : 0, L = this.objs.length * 7;
      this.objs.forEach((m, i) => {
        const k0 = i0 * L + i * 7, k1 = i1 * L + i * 7, B = this.buf;
        m.position.set(B[k0] + (B[k1] - B[k0]) * a, B[k0 + 1] + (B[k1 + 1] - B[k0 + 1]) * a, B[k0 + 2] + (B[k1 + 2] - B[k0 + 2]) * a);
        m.quaternion.set(B[k0 + 3], B[k0 + 4], B[k0 + 5], B[k0 + 6]); qB.set(B[k1 + 3], B[k1 + 4], B[k1 + 5], B[k1 + 6]); m.quaternion.slerp(qB, a);
      });
    },
  };
  const qB = new THREE.Quaternion();
  // broadcast camera: a cut or a push to another angle, blended over the normal hero camera
  const camOv = { on: false, w: 0, cut: false, pos: new THREE.Vector3(), look: new THREE.Vector3(), fov: 36 };
  let replay = null, dispT = 0, dispDt = 0;

  // ---------- camera director: short cuts to first person (player, keeper, referee, kicker) and broadcast angles
  const director = { cur: null, pending: false, next: 7 };
  const dirTgt = new THREE.Vector3(), dirTgt2 = new THREE.Vector3();
  function camCut(spec) {
    if (director.cur || director.pending || replay || reduce) return false;
    director.pending = true;
    doWipe(() => { director.pending = false; if (replay) return; director.cur = spec; spec.look = null; spec.pos = null; showBug(spec.label || ''); spec.start && spec.start(); });
    return true;
  }
  function endCut(hard) {
    const c = director.cur; if (!c || c.ending) return; c.ending = true;
    const fin = () => { c.end && c.end(); if (director.cur === c) director.cur = null; camOv.on = false; showBug(''); };
    if (hard) fin(); else doWipe(fin);
  }
  // first person: eye height, a little head bob, the view eased towards what the player is watching
  function povCut(who, label, dur, now, aim) {
    return camCut({ label, until: now + dur, fov: [64, 76],
      end() { if (this.hid) this.hid.root.visible = true; },
      place(pos, look) {
        const p = typeof who === 'function' ? who() : who;
        if (p !== this.hid) { if (this.hid) this.hid.root.visible = true; p.root.visible = false; this.hid = p; }
        const fx = Math.sin(p.yaw), fz = Math.cos(p.yaw), bob = Math.abs(Math.sin(p.ph)) * .03;
        dirTgt2.set(P(p).x + fx * .14, 1.36 + bob, P(p).z + fz * .14);
        if (!this.pos) this.pos = dirTgt2.clone(); else this.pos.lerp(dirTgt2, .3);
        pos.copy(this.pos);
        aim(dirTgt, p, fx, fz);
        if (!this.look) this.look = dirTgt.clone(); else this.look.lerp(dirTgt, .09);
        look.copy(this.look);
      } });
  }

  // ======================================================== FOOTBALL
  function football() {
    const PW = 52.5, PH = 34;
    const KIT = MATCH ? [MATCH.h, MATCH.a].map((k) => ({ shirt: k.shirt, shorts: k.shorts, socks: k.socks, stripe: k.stripe, sleeve: k.sleeve, band: k.band })) : [{ shirt: '#0fa356', shorts: '#ffffff', socks: '#0fa356' }, { shirt: '#ff5a1f', shorts: '#13243d', socks: '#ff5a1f' }];
    const GKC = MATCH ? [MATCH.h.gk, MATCH.a.gk] : ['#ffd23f', '#8fd3ff'];
    fanKits = KIT.map((k) => [k.shirt, k.shirt, k.stripe || k.sleeve || k.band || k.shorts]);
    stadium(PW, PH, (g, w, h, s) => {
      const m = 3 * s;
      g.strokeRect(m, m, w - 2 * m, h - 2 * m);
      line(g, w / 2, m, w / 2, h - m);
      g.beginPath(); g.arc(w / 2, h / 2, 9.15 * s, 0, Math.PI * 2); g.stroke();
      g.beginPath(); g.arc(w / 2, h / 2, .35 * s, 0, Math.PI * 2); g.fill();
      [m, w - m].forEach((x, k) => {
        const d = k ? -1 : 1;
        g.strokeRect(Math.min(x, x + d * 16.5 * s), h / 2 - 20.16 * s, 16.5 * s, 40.32 * s);
        g.strokeRect(Math.min(x, x + d * 5.5 * s), h / 2 - 9.16 * s, 5.5 * s, 18.32 * s);
        g.beginPath(); g.arc(x + d * 11 * s, h / 2, .3 * s, 0, Math.PI * 2); g.fill();
        g.beginPath(); g.arc(x + d * 11 * s, h / 2, 9.15 * s, k ? Math.PI * .705 : -Math.PI * .295, k ? Math.PI * 1.295 : Math.PI * .295); g.stroke();
        [m, h - m].forEach((y, j) => { g.beginPath(); g.arc(x, y, 1 * s, j ? (k ? Math.PI : -Math.PI / 2) : (k ? Math.PI / 2 : 0), j ? (k ? Math.PI * 1.5 : 0) : (k ? Math.PI : Math.PI / 2)); g.stroke(); });
      });
    }, 14);
    // goals
    const netMat = new THREE.MeshBasicMaterial({ color: 0xffffff, wireframe: true, transparent: true, opacity: lightsOn ? .5 : .35, fog: true });
    const nets = [];
    [-1, 1].forEach((d) => {
      const g = new THREE.Group(), w = 3.66, hgt = 1.22;
      [-w / 2, w / 2].forEach((z) => { const p = new THREE.Mesh(new THREE.CylinderGeometry(.07, .07, hgt * 2, 12), white); p.position.set(0, hgt, z); g.add(p); });
      const bar = new THREE.Mesh(new THREE.CylinderGeometry(.07, .07, w, 12), white); bar.rotation.x = Math.PI / 2; bar.position.y = hgt * 2; g.add(bar);
      const net = new THREE.Mesh(new THREE.BoxGeometry(1.4, hgt * 2, w, 5, 10, 16), netMat); net.position.set(d * .7, hgt, 0); g.add(net);
      g.children.forEach((c) => (c.castShadow = true));
      g.position.set(d * (PW / 2 - .1), 0, 0); scene.add(g);
      nets.push({ d, net, base: net.geometry.attributes.position.array.slice(), hitT: -9, hy: 0, hz: 0, amp: 0 });
    });
    // the back of the net bulges where the ball hits it, then springs back
    const netHit = (d, y, z, amp, t) => { const n = nets.find((q) => q.d === d); Object.assign(n, { hitT: t, hy: y - 1.22, hz: z, amp }); };
    const netUpdate = (t) => nets.forEach((n) => {
      const k = t - n.hitT; if (k < 0 || k > 2.5) { if (n.amp) { n.net.geometry.attributes.position.array.set(n.base); n.net.geometry.attributes.position.needsUpdate = true; n.amp = 0; } return; }
      const A = n.amp * Math.exp(-k * 2.6) * Math.cos(k * 13) * Math.min(1, k * 25), p = n.net.geometry.attributes.position, B = n.base;
      for (let i = 0; i < p.count; i++) {
        const x = B[i * 3], y = B[i * 3 + 1], z = B[i * 3 + 2], back = (x * n.d + .7) / 1.4;
        const f = Math.exp(-((y - n.hy) ** 2 + (z - n.hz) ** 2) / .9) * back;
        p.array[i * 3] = x + n.d * A * f;
      }
      p.needsUpdate = true;
    });
    // corner flags
    const flagMat = new THREE.MeshStandardMaterial({ color: 0xffd23f, side: THREE.DoubleSide, roughness: .6 });
    const flags = [];
    [[-1, -1], [1, -1], [-1, 1], [1, 1]].forEach(([sx, sz]) => {
      const g = new THREE.Group();
      const pole = new THREE.Mesh(new THREE.CylinderGeometry(.03, .03, 1.5, 6), white); pole.position.y = .75; g.add(pole);
      const flag = new THREE.Mesh(new THREE.PlaneGeometry(.55, .38, 6, 1), flagMat); flag.position.set(.28, 1.3, 0); g.add(flag); flags.push(flag);
      g.position.set(sx * (PW / 2 - .55), 0, sz * (PH / 2 - .55)); g.children.forEach((c) => (c.castShadow = true)); scene.add(g);
    });
    const fb = flags[0].geometry.attributes.position.array.slice();
    updaters.push((t) => flags.forEach((f, k) => {
      const p = f.geometry.attributes.position;
      for (let v = 0; v < p.count; v++) { const x0 = fb[v * 3]; p.array[v * 3 + 2] = Math.sin(t * 5 + x0 * 9 + k) * .06 * (x0 + .28) * 2.2; }
      p.needsUpdate = true;
    }));
    // football with the classic 12-panel pattern
    const ballGeo = new THREE.IcosahedronGeometry(.9, 4);
    const ico = new THREE.IcosahedronGeometry(1, 0).attributes.position;
    const dirs = []; for (let i = 0; i < ico.count; i++) { const v = new THREE.Vector3().fromBufferAttribute(ico, i).normalize(); if (!dirs.some((d) => d.distanceTo(v) < 1e-3)) dirs.push(v); }
    const bpos = ballGeo.attributes.position, colors = [], cen = new THREE.Vector3(), va = new THREE.Vector3();
    for (let f = 0; f < bpos.count; f += 3) {
      cen.set(0, 0, 0); for (let k = 0; k < 3; k++) cen.add(va.fromBufferAttribute(bpos, f + k)); cen.normalize();
      const c = dirs.some((d) => d.dot(cen) > 0.935) ? 0.06 : 0.96;
      for (let k = 0; k < 9; k++) colors.push(c);
    }
    ballGeo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
    const ball = new THREE.Mesh(ballGeo, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .38 }));
    ball.castShadow = true; scene.add(ball);
    const out = {
      cards: { wide: [[12, 3], [18.2, -1], [24.4, 3]], narrow: [[-4.25, 5], [0, 4], [4.25, 5]] },
      cam: { wide: [[-3, 15, 38], [9, 3.5, -1]], narrow: [[0, 20, 36], [0, 9, -20]] },
    };
    const R = .26; ball.scale.setScalar(R / .9);
    const bsh = blob(R * 1.3);
    const bp = new THREE.Vector3(0, R, 0), bv = new THREE.Vector3(), axis = new THREE.Vector3();
    const roll = (dx, dz, k) => { const s = Math.hypot(dx, dz); if (s < 1e-4) return; axis.set(dz / s, 0, -dx / s); ball.rotateOnWorldAxis(axis, s * k / R); };
    const syncBall = () => { ball.position.copy(bp); bsh.position.set(bp.x, .02, bp.z); const ss = 1 / (1 + Math.max(0, bp.y - R) * .35); bsh.scale.setScalar(ss); bsh.material.opacity = .28 * ss; };
    out.ballX = () => bp.x; out.ballV = () => bp; out.follow = { at: 10, k: .75, min: -26, max: 8 };
    if (!em) { syncBall(); return out; }

    // ---------- the match: Yuka steers all 22 players; a small rule set (pass, dribble, tackle, shoot, save) plays the game
    const HX = PW / 2, HZ = PH / 2, GW = 1.83, BAR = 2.44, GRAV = 13;
    const cl = (v, a, b) => Math.max(a, Math.min(b, v));
    const NUMS = [1, 2, 5, 6, 3, 7, 4, 8, 11, 9, 10];
    const F = [[-24.5, 0], [-17, -11], [-18, -4], [-18, 4], [-17, 11], [-7, -12], [-8, -4], [-8, 4], [-7, 12], [2, -4], [2, 4]];
    const koPos = (p) => (p.i === 10 ? [p.d * -.7, p.d * 1.1] : [p.d * Math.min(p.F[0], -1.8), p.d * p.F[1]]);
    const teams = [0, 1].map((tm) => F.map((f, i) => {
      const kit = { ...KIT[tm], skin: pick(skins), hair: pick(hairs) };
      if (!i) { kit.shirt = kit.socks = kit.sleeve = GKC[tm]; kit.stripe = kit.band = null; kit.shorts = '#1b2420'; }
      const p = player(kit, 0, 0, tm, NUMS[i]);
      Object.assign(p, { d: tm ? -1 : 1, i, F: f, gk: !i }); p.base = i ? 4.2 + rnd() * .5 : 4.4;
      const [x, z] = koPos(p); p.v.position.set(x, 0, z); setT(p, x, z); return p;
    }));
    const all = teams.flat();
    // the referee: all black, keeps a diagonal a few metres off the ball
    const ref = player({ shirt: '#15191a', shorts: '#15191a', socks: '#15191a', sleeve: '#15191a', skin: pick(skins), hair: pick(hairs) }, -6, -9, 0, 0);
    ref.base = 4; ref.v.position.set(-6, 0, -9);
    const flagM = new THREE.MeshStandardMaterial({ color: 0xff3b2a, side: THREE.DoubleSide, roughness: .6 });
    const linos = [[-1, 1], [1, -1]].map(([side, half]) => {
      const L = player({ shirt: '#e6f53c', shorts: '#15191a', socks: '#15191a', sleeve: '#e6f53c', skin: pick(skins), hair: pick(hairs) }, half * HX / 2, side * (HZ + 1.1), 0, 0);
      L.base = 4.4; L.side = side; L.half = half; L.flagUntil = 0;
      const stick = new THREE.Mesh(new THREE.CylinderGeometry(.018, .018, .55, 6), white); stick.position.set(0, -.36, .12); stick.rotation.x = Math.PI / 2; L.elbows[1].add(stick);
      const fl = new THREE.Mesh(new THREE.PlaneGeometry(.3, .22), flagM); fl.position.set(0, -.4, .3); fl.rotation.y = Math.PI / 2; L.elbows[1].add(fl);
      L.v.position.set(half * HX / 2, 0, side * (HZ + 1.1));
      return L;
    });
    let setPiece = null;
    const celeb = { slid: 0, rider: null, cam: false, sz: 1 };
    if (DBG) window.__fb = { linos, celeb, teams, get owner() { return owner; }, bp, get sp() { return setPiece; }, get st() { return state; }, corner() { owner = null; shot = null; lastTeam = 1; bp.set(HX + 1, R, 6); dead(); }, throwin() { owner = null; shot = null; lastTeam = 1; bp.set(8, R, -HZ - 1); dead(); } };
    rec.track([...all.flatMap(rigParts), ...rigParts(ref), ...linos.flatMap(rigParts), ball]);
    // the floating cards belong to real players in this match: each one rides above his man
    const named = [];
    cards.forEach((c, ci) => {
      const tm = c.side ?? 0, want = c.p === 'DEF' ? [4, 1, 3, 2] : c.p === 'FWD' ? [9, 10, 8, 5] : c.p === 'GK' ? [0] : [6, 7, 5, 8, 9];
      const slot = want.find((i) => !named.includes(teams[tm][i])); if (slot == null) return;
      const p = teams[tm][slot]; named[ci] = p;
      if (c.n) { p.torso.material = shirtMats(p.kit, p.num, c.n); p.cardName = c.n; }
    });
    out.anchor = (ci, v) => { const p = named[ci]; return p ? v.set(p.root.position.x, 1.5, p.root.position.z) : null; };
    let goalInfo = null;
    const spray = (n, sp) => { if (!rain) return; for (let k = 0; k < n; k++) glow.spawn({ x: bp.x, y: .1, z: bp.z, vx: (rnd() - .5) * sp, vy: 1 + rnd() * sp * .6, vz: (rnd() - .5) * sp, g: 9, life: .45, s0: .18, s1: .08, c: '#dfefff', a: .5 }); };
    let now = 0, last = 0, owner = null, poss = 0, lastTeam = 0, passer = null, passT = 0, recv = null, recvT = 0, shot = null;
    let state = 'play', stT = 0, scorers = 0, scorer = null, tackleCD = 0;
    const near = (list, x, z, skip) => {
      let b = null, bd = 1e9;
      for (const p of list) { if (p === skip || p.stun > now) continue; const q = (P(p).x - x) ** 2 + (P(p).z - z) ** 2; if (q < bd) { bd = q; b = p; } }
      return b;
    };
    const give = (p, hold, spot) => { owner = p; poss = lastTeam = p.team; p.hold = now + hold; p.next = now + hold + .2 + rnd() * .5; p.spot = spot || null; recv = null; shot = null; };
    const kickoff = (tm, quiet) => { bp.set(0, R, 0); bv.set(0, 0, 0); const k = teams[tm][10]; give(k, .6, { x: 0, z: 0 }); k.force = true; state = 'play'; if (!quiet) sfx.whistle(1); };
    kickoff(0, true);

    function strike(p, tx, tz, lob) {
      const dx = tx - bp.x, dz = tz - bp.z, dd = Math.hypot(dx, dz) || 1;
      let sp, vy;
      if (lob) { const T = .75 + dd * .022; sp = dd / T * .9; vy = .5 * GRAV * T; } else { sp = .85 * dd + 3.2; vy = .5; }
      bv.set(dx / dd * sp, vy, dz / dd * sp);
      owner = null; passer = p; passT = now + .3; lastTeam = p.team; p.kick = now; p.force = false; p.spot = null; sfx.kick(Math.min(1, sp / 20), bp); spray(6, 2);
    }
    function pass(p) {
      const me = P(p); let best = null, bs = -1e9;
      for (const m of teams[p.team]) {
        if (m === p) continue;
        const mp = P(m), dx = mp.x - me.x, dd = Math.hypot(dx, mp.z - me.z);
        if (dd < 4 || dd > 30) continue;
        let opp = 1e9; for (const o of teams[1 - p.team]) opp = Math.min(opp, flat(P(o), mp));
        const s = dx * p.d * .5 + Math.min(opp, 6) * 1.3 - Math.abs(dd - 12) * .2 + rnd() * 3 - (m.gk ? 9 : 0);
        if (s > bs) { bs = s; best = m; }
      }
      if (!best) return false;
      const bpv = best.v.velocity, tx = cl(P(best).x + bpv.x * .6, -HX + 1, HX - 1), tz = cl(P(best).z + bpv.z * .6, -HZ + 1, HZ - 1);
      strike(p, tx, tz, Math.hypot(tx - me.x, tz - me.z) > 17 || p.gk);
      recv = best; recvT = now + 2.5; return true;
    }
    function shoot(p) {
      const miss = rnd() < (DBG ? 0 : .17), gz = miss ? (rnd() < .5 ? -1 : 1) * (2.2 + rnd() * 2) : (rnd() - .5) * 3.3, gy = .35 + rnd() * (miss ? 2.6 : 1.8);
      const gx = p.d * (HX + .3), dx = gx - bp.x, dz = gz - bp.z, dd = Math.hypot(dx, dz), sp = 18 + rnd() * 5, T = dd / sp;
      bv.set(dx / dd * sp, (gy - bp.y + .5 * GRAV * T * T) / T, dz / dd * sp);
      owner = null; passer = p; passT = now + .3; lastTeam = p.team; p.kick = now; recv = null; sfx.kick(1, bp); spray(10, 3);
      shot = { team: p.team, t: now, done: false, dove: false };
      if (!director.cur && !director.pending && !replay) {
        const k = teams[1 - p.team][0], r = rnd();
        if (r < .3) povCut(k, 'KEEPER CAM', 2.3, now, (v) => v.set(bp.x, Math.max(.5, bp.y), bp.z));
        else if (r < .55) { const sx = p.d; camCut({ label: '', until: now + 2.2, fov: [42, 58], place(pos, look) { pos.set(sx * (HX + 2.05), 2.1, P(p).z * .15 + 1.2); dirTgt.set(bp.x, Math.max(.4, bp.y), bp.z); if (!this.look) this.look = dirTgt.clone(); else this.look.lerp(dirTgt, .2); look.copy(this.look); } }); }
      }
    }
    function dead() { // ball out of play: throw-in, corner or goal kick, and the linesman's flag goes up
      if (shot) { sfx.sigh(); shot = null; }
      const sx = Math.sign(bp.x) || 1, sz = Math.sign(bp.z) || 1;
      bv.set(0, 0, 0); setPiece = null;
      if (Math.abs(bp.z) > HZ + R) {
        const L = linos.find((l) => l.side === sz); if (L) L.flagUntil = now + 1.3;
        const x = cl(bp.x, -HX + 2, HX - 2), z = sz * (HZ + .35), p = near(teams[1 - lastTeam].filter((q) => !q.gk), x, z);
        bp.set(x, R, z); give(p, 1.5, { x, z, throwIn: sz }); p.force = true; return;
      }
      const L = linos.find((l) => l.half === sx); if (L) L.flagUntil = now + 1.3;
      const def = sx > 0 ? 1 : 0;
      if (lastTeam === def) {
        const x = sx * (HX - .5), z = sz * (HZ - .5), p = near(teams[1 - def].filter((q) => !q.gk), x, z);
        const hold = Math.max(2.8, flat(P(p), { x, z }) / 5 + 1.4); bp.set(x, R, z); give(p, hold, { x, z, corner: true }); p.force = true; p.v.maxSpeed = 5.5;
        setPiece = { atk: 1 - def, sx, sz, t: now, taker: p, cross: 0, headed: false };
        if (!director.cur && !director.pending && !replay && rnd() < (DBG ? 1 : .7)) camCut({ label: 'CORNER', until: now + hold + 2.8, fov: [40, 56], place(pos, look) { pos.set(sx * (HX - 25), 9.5, -sz * 12); look.set(sx * (HX - 2), 0, sz * 2.5); } });
      } else { const k = teams[def][0], x = sx * (HX - 3); bp.set(x, R, 0); give(k, 1, { x, z: 0 }); k.force = true; }
    }
    function cross(o) {
      // whip it in to head height where one of the runners will arrive
      const sp = setPiece, runners = teams[sp.atk].filter((q) => q.i >= 5), tg = runners[(rnd() * runners.length) | 0];
      const tx = sp.sx * (HX - 4 - rnd() * 4), tz = cl(P(tg).z + (rnd() - .5) * 2, -5, 5);
      const dx = tx - bp.x, dz = tz - bp.z, dd = Math.hypot(dx, dz), T = .95 + dd * .02;
      bv.set(dx / T, (1.75 - bp.y + .5 * GRAV * T * T) / T, dz / T);
      owner = null; passer = o; passT = now + .3; lastTeam = o.team; o.kick = now; o.spot = null; o.force = false; sfx.kick(.7, bp);
      sp.cross = now; sp.tx = tx; sp.tz = tz; sp.tg = tg; sp.arr = now + T; recv = null;
    }
    function throwIn(o) {
      const me = P(o); let best = null, bs = -1e9;
      for (const m of teams[o.team]) { if (m === o || m.gk) continue; const d = flat(P(m), me); if (d < 3.5 || d > 15) continue; const sc = -Math.abs(d - 8) + rnd() * 4; if (sc > bs) { bs = sc; best = m; } }
      o.spot = null; o.holdUp = false;
      if (!best) { o.next = now + .2; return; }
      strike(o, P(best).x, P(best).z, true); o.kick = -9; o.throwT = now; recv = best; recvT = now + 2.5;
    }

    sims.push((t) => {
      const dt = Math.min(.05, t - last); last = t; now = t;
      if (goalInfo && !goalInfo.played && now > goalInfo.g + 2.3) { goalInfo.played = true; startReplay(goalInfo); }
      if (goalInfo && !goalInfo.crowd && now > goalInfo.g + .5 && !director.cur && !director.pending) {
        goalInfo.crowd = true; const sx = goalInfo.s;
        camCut({ label: '', until: now + 1.6, fov: [40, 56], place(pos, look) { pos.set(sx * (HX - 5), 2.2, 9 + Math.sin(now) * .5); look.set(sx * (HX + 10), 4.6, 2); } });
      }
      for (const p of all) { chase(p, null); p.cheer = (p.celebUntil || 0) > now; p.v.maxSpeed = p.stun > now ? .8 : p.base; }

      if (state === 'goal') {
        const k = now - stT, sc = teams[scorers];
        for (const p of all) p.v.maxSpeed = 3.4;
        if (k < 6) {
          if (k < .05) { celeb.slid = 0; celeb.rider = null; celeb.cam = false; celeb.sz = Math.sign(P(scorer).z) || 1; }
          const fx = scorer.d * (HX - 2.2), fz = celeb.sz * (HZ - 2.2), dF = Math.hypot(P(scorer).x - fx, P(scorer).z - fz);
          setT(scorer, fx, fz);
          if (!celeb.slid && dF < 3.4 && k > .4) celeb.slid = now;
          if (celeb.slid) { scorer.kneelT = 1; scorer.cheer = false; scorer.sep.active = false; scorer.v.maxSpeed = Math.max(0, 5.4 - (now - celeb.slid) * 6); }
          else { scorer.v.maxSpeed = 5.4; scorer.cheer = k > .2; }
          for (const p of sc) if (p !== scorer && !p.gk) {
            const dd = flat(P(p), P(scorer));
            if (celeb.slid && dd < 4) {
              p.sep.active = false; const a = p.i * 2.1 + .5; setT(p, P(scorer).x + Math.cos(a) * .7, P(scorer).z + Math.sin(a) * .7);
              if (!celeb.rider && dd < 1.3 && now > celeb.slid + .6) celeb.rider = p;
              p.cheer = p !== celeb.rider;
            } else { setT(p, P(scorer).x - p.d * 1.2, P(scorer).z + ((p.i % 5) - 2) * .9); p.cheer = dd < 5; p.v.maxSpeed = 5; }
          }
          if (celeb.rider) celeb.rider.rideT = 1;
          for (const p of teams[1 - scorers]) { const [x, z] = koPos(p); setT(p, x, z); p.v.maxSpeed = 1.8; }
          setT(sc[0], ...koPos(sc[0]));
          if (celeb.slid && !celeb.cam && k > 2.4 && !director.cur && !director.pending && !replay) {
            celeb.cam = true; const sx = scorer.d, sz = celeb.sz;
            camCut({ label: '', until: now + 2.8, fov: [30, 46], place(pos, look) { pos.set(fx + sx * 1.4, 2.9, fz + sz * 3.9); look.set(P(scorer).x - sx * .5, .8, P(scorer).z - sz * .6); } });
          }
        } else for (const p of all) { setT(p, ...koPos(p)); p.kneelT = 0; p.rideT = 0; }
        if (k > 7.4) { for (const p of all) { p.kneelT = 0; p.rideT = 0; } kickoff(1 - scorers); }
      } else {
        // shape: each side's 4-4-2 slides with the ball, pushes up with it and drops off without it
        for (const tm of [0, 1]) {
          const d = tm ? -1 : 1, att = poss === tm, shift = cl(bp.x * d * .6, -9, 13) + (att ? 4 : -1.5);
          const SP = setPiece && now < (setPiece.cross ? setPiece.cross + 2 : 1e9) ? setPiece : null;
          for (const p of teams[tm]) {
            if (SP && p !== owner) {
              const sx = SP.sx, sz = SP.sz;
              if (tm === SP.atk) {
                if (p.gk) setT(p, -sx * (HX - 16), 0);
                else if (p === SP.tg) { setT(p, SP.tx, SP.tz); p.sep.active = false; }
                else if (p.i >= 5) setT(p, sx * (HX - 4.5 - ((p.i * 37) % 5) - (SP.cross ? -1.5 : 0)), ((p.i * 53) % 9 - 4) * .95);
                else if (p.i >= 3) setT(p, sx * (HX - 17), (p.i === 3 ? -6 : 6));
                else setT(p, sx * 2, (p.i === 1 ? -8 : 8));
              } else {
                if (p.gk) { setT(p, sx * (HX - .7), sz * .5); continue; }
                if (p.i === 1) setT(p, sx * (HX - .5), sz * (GW - .25));
                else if (p.i === 4) setT(p, sx * (HX - .5), -sz * (GW - .25));
                else if (p.i >= 9) setT(p, sx * (HX - 22), (p.i === 9 ? -5 : 5));
                else { const q = teams[SP.atk][p.i + 3] || teams[SP.atk][p.i]; setT(p, P(q).x + sx * .7, P(q).z + (P(q).z > 0 ? -.4 : .4)); }
              }
              p.v.maxSpeed = p.base + .9;
              continue;
            }
            if (p.gk) {
              let kz = cl(bp.z * .22, -1.6, 1.6);
              if (shot && shot.team !== tm && !shot.done && now - shot.t > .16 && Math.abs(bv.x) > .1) {
                const tc = (P(p).x - bp.x) / bv.x;
                if (tc > 0) {
                  kz = cl(bp.z + bv.z * tc, -2.4, 2.4); p.v.maxSpeed = 4.8;
                  const dz = kz - P(p).z;
                  if (!shot.dove && tc < .42 && Math.abs(dz) > .55) { shot.dove = true; p.dive = now + .9; p.diveS = 1.42 * Math.sign(dz * Math.sin(p.yaw) || 1); p.v.velocity.z = Math.sign(dz) * 7.5; p.v.velocity.x *= .3; }
                  if (p.dive > now) p.v.maxSpeed = 7.5;
                }
              }
              setT(p, -d * (HX - 1.1), kz);
              continue;
            }
            setT(p, d * cl(p.F[0] + shift, -21, HX - 4), d * cl(p.F[1] * (att ? 1.15 : .8) + bp.z * d * .35, -HZ + 1.5, HZ - 1.5));
          }
        }
        if (owner) {
          const o = owner, me = P(o); o.sep.active = false;
          if (o.spot) {
            const S = o.spot;
            if (S.throwIn) { setT(o, S.x, S.z); o.holdUp = true; }
            else if (S.corner) setT(o, S.x + Math.sign(S.x) * .7, S.z + Math.sign(S.z) * .5);
            else setT(o, S.x - o.d * .45, S.z);
            if (now > o.hold && Math.hypot(me.x - S.x, me.z - S.z) < 1.2) { if (S.corner && setPiece) cross(o); else if (S.throwIn) throwIn(o); else { o.spot = null; if (!pass(o)) o.next = now + .2; } }
          } else if (now > o.hold) {
            const gx = o.d * HX; let dx = gx - me.x, dz = cl(me.z * .5, -5, 5) - me.z; const dd = Math.hypot(dx, dz) || 1; dx /= dd; dz /= dd;
            const c = near(teams[1 - o.team], me.x, me.z), cd = c ? flat(P(c), me) : 99;
            if (cd < 4) { dx += (me.x - P(c).x) / cd * (4 - cd) * .3; dz += (me.z - P(c).z) / cd * (4 - cd) * .3; }
            setT(o, cl(me.x + dx * 3, -HX + .8, HX - .8), cl(me.z + dz * 3, -HZ + .8, HZ - .8)); o.v.maxSpeed = o.gk ? 2 : 3.7;
            if (now > o.next) {
              const dg = Math.hypot(gx - me.x, me.z);
              if (o.force || o.gk) { if (!pass(o)) o.next = now + .3; }
              else if (dg < 9 || (dg < (DBG ? 40 : 18) && rnd() < .55)) shoot(o);
              else if (cd < 2.6 || rnd() < .5) { if (!pass(o)) o.next = now + .4; }
              else o.next = now + .45 + rnd() * .6;
            }
          } else setT(o, me.x, me.z);
        }
        if (owner && !owner.spot && now > owner.hold && !owner.gk) {
          // the nearest defender presses (Yuka pursuit), the next one covers
          const o = owner, opp = teams[1 - o.team].filter((q) => !q.gk), pr = near(opp, P(o).x, P(o).z);
          if (pr) {
            chase(pr, o); pr.v.maxSpeed = pr.base + .3;
            const cv = near(opp, P(o).x, P(o).z, pr); if (cv) setT(cv, P(o).x - o.d * 3, P(o).z * .8);
            if (now > tackleCD && flat(P(pr), P(o)) < .9) {
              tackleCD = now + .5;
              if (rnd() < .4) {
                const a = Math.atan2(P(o).z - P(pr).z, P(o).x - P(pr).x) + (rnd() - .5) * 1.6, s = 3 + rnd() * 3;
                bv.set(Math.cos(a) * s, 1.2, Math.sin(a) * s);
                o.stun = now + .8; owner = null; passer = pr; passT = now + .25; lastTeam = pr.team; pr.kick = now;
              }
            }
          }
        }
        if (!owner) {
          // loose ball: the nearest player on each side goes for it, plus whoever it was passed to
          const px = bp.x + bv.x * .35, pz = bp.z + bv.z * .35, live = shot && !shot.done;
          for (const tm of [0, 1]) {
            const inBox = Math.abs(bp.x - (tm ? HX : -HX)) < 8 && Math.abs(bp.z) < 10;
            const c = near(teams[tm].filter((q) => !q.gk || (inBox && !live)), px, pz, now < passT ? passer : null);
            if (c) { setT(c, cl(px, -HX - 1, HX + 1), cl(pz, -HZ - 1, HZ + 1)); c.v.maxSpeed = c.base + .3; }
          }
          if (recv && now < recvT) { setT(recv, px, pz); recv.sep.active = false; }
        }
      }

      em.update(dt);
      for (const p of all) { const q = P(p); q.x = cl(q.x, -HX - 3, HX + 3); q.z = cl(q.z, -HZ - 2.5, HZ + 2.5); q.y = 0; }
      if (state === 'goal' && celeb.rider && scorer) { const r = celeb.rider, q = P(r); q.x = P(scorer).x - Math.sin(scorer.yaw) * .32; q.z = P(scorer).z - Math.cos(scorer.yaw) * .32; r.v.velocity.set(0, 0, 0); r.yaw = scorer.yaw; }

      // ---------- ball
      if (owner) {
        const o = owner;
        if (o.spot && o.spot.throwIn) bp.set(P(o).x, 1.6, P(o).z - o.spot.throwIn * .12);
        else if (o.spot) bp.set(o.spot.x, R, o.spot.z);
        else if (o.gk) bp.set(P(o).x + Math.sin(o.yaw) * .35, .78, P(o).z + Math.cos(o.yaw) * .35);
        else { const nx = P(o).x + Math.sin(o.yaw) * .5, nz = P(o).z + Math.cos(o.yaw) * .5; roll(nx - bp.x, nz - bp.z, 1); bp.set(nx, R, nz); }
        bv.set(0, 0, 0);
      } else {
        const px = bp.x;
        bv.y -= GRAV * dt; bp.addScaledVector(bv, dt);
        if (bp.y < R) { bp.y = R; if (bv.y < -1.5) { if (bv.y < -3) spray(5, 1.6); bv.y = -bv.y * .45; } else bv.y = 0; }
        if (bp.y <= R + .001) { const f = Math.exp(-.9 * dt); bv.x *= f; bv.z *= f; }
        roll(bv.x, bv.z, dt);
        if (shot && !shot.done) {
          const k = teams[1 - shot.team][0], kx = P(k).x;
          if ((px - kx) * (bp.x - kx) <= 0) {
            shot.done = true;
            if (Math.abs(bp.z - P(k).z) < (k.dive > now ? 1.5 : .9) && bp.y < 2.7 && rnd() < (DBG ? 0 : .56)) {
              sfx.sigh(); sfx.kick(.7, bp);
              if (rnd() < .45 && bp.y < 1.8) { give(k, 1.1); k.force = true; }
              else { bv.set(-bv.x * .3, 3.5, (rnd() - .5) * 9); lastTeam = k.team; passer = k; passT = now + .3; }
            }
          }
        }
        if (setPiece && setPiece.cross && !setPiece.headed && state === 'play' && !owner) {
          for (const p of all) if (!p.gk && (p.jumpT || 0) < now - .3 && bv.y < 1 && bp.y > .9 && bp.y < 3 && Math.hypot(P(p).x - bp.x, P(p).z - bp.z) < 1.6) p.jumpT = now + .5;
          if (bp.y > 1.05 && bp.y < 2.6) {
            let hb = null, hd = 1;
            for (const p of all) { if (p.gk || (p === passer && now < passT)) continue; const d = Math.hypot(P(p).x - bp.x, P(p).z - bp.z); if (d < hd) { hd = d; hb = p; } }
            if (hb) {
              setPiece.headed = true; hb.headT = now; hb.jumpT = Math.max(hb.jumpT || 0, now + .3);
              if (hb.team === setPiece.atk && rnd() < .85) { shoot(hb); hb.kick = -9; }
              else { bv.set(-setPiece.sx * (9 + rnd() * 6), 5 + rnd() * 2, (rnd() - .5) * 10); passer = hb; passT = now + .3; lastTeam = hb.team; owner = null; sfx.kick(.5, bp); }
            }
          }
        }
        if (setPiece && setPiece.cross && now > setPiece.cross + 2.4) setPiece = null;
        if (state === 'play' && !owner) {
          if (Math.abs(bp.x) > HX + R && Math.abs(bp.z) < GW && bp.y < BAR) {
            endCut(); state = 'goal'; stT = now; scorers = bp.x > 0 ? 0 : 1; roar(6, scorers); flares(scorers); score(scorers, 1); goalInfo = { g: now, s: Math.sign(bp.x), z: bp.z, played: false, hit: false }; scorer = passer && passer.team === scorers && !passer.gk ? passer : teams[scorers][10]; shot = null;
          } else if (Math.abs(bp.x) > HX + R || Math.abs(bp.z) > HZ + R) dead();
          else {
            for (const p of all) {
              if (p.stun > now || (p === passer && now < passT)) continue;
              if (bp.y < (p.gk ? 2.2 : 1) && Math.hypot(P(p).x - bp.x, P(p).z - bp.z) < (p.gk ? 1 : .62)) {
                give(p, p.gk ? 1 : 0); if (p.gk) p.force = true; p.next = now + (p.gk ? 1.2 : .2 + rnd() * .5); break;
              }
            }
          }
        }
        if (state === 'goal' && Math.abs(bp.x) > HX + 1.1) { if (goalInfo && !goalInfo.hit) { goalInfo.hit = true; netHit(Math.sign(bp.x), bp.y, bp.z, Math.min(.75, .2 + Math.abs(bv.x) * .03), now); } bp.x = Math.sign(bp.x) * (HX + 1.1); bv.x = 0; bv.z *= .5; }
      }
      {
        const side = bp.z > 0 ? -1 : 1;
        setT(ref, cl(bp.x - 7 * (poss ? -1 : 1), -HX + 2, HX - 2), cl(bp.z + side * 8, -HZ + 1, HZ - 1));
        ref.v.maxSpeed = state === 'goal' ? 2 : ref.base;
        const q = P(ref); q.x = cl(q.x, -HX - 2, HX + 2); q.z = cl(q.z, -HZ - 2, HZ + 2); q.y = 0;
        pose(ref, dt, bp, now);
      }
      for (const L of linos) {
        const def = teams[L.half > 0 ? 1 : 0].map((q) => P(q).x).sort((a, b) => (b - a) * L.half), line = L.half > 0 ? Math.max(def[1], bp.x) : Math.min(def[1], bp.x);
        setT(L, cl(line, L.half > 0 ? 0 : -HX + 1, L.half > 0 ? HX - 1 : 0), L.side * (HZ + 1.1)); L.v.maxSpeed = state === 'goal' ? 2 : L.base;
        const q = P(L); q.y = 0; q.z = L.side * (HZ + 1.1);
        pose(L, dt, bp, now);
        if (L.flagUntil > now) { L.arms[1].rotation.x = -2.9; L.arms[1].rotation.z = .15; L.elbows[1].rotation.x = -.05; }
      }
      for (const p of all) pose(p, dt, bp, now);
      // director: every so often ride along with whoever is attacking, or with the referee
      if (state === 'play' && now > director.next && !director.cur && !director.pending && !replay) {
        const o = owner;
        if (o && !o.gk && !o.spot && o.d * P(o).x > -10) {
          if (rnd() < .22) povCut(ref, 'REF CAM', 3.6, now, (v) => v.set(bp.x, Math.max(.5, bp.y), bp.z));
          else {
            const tag = (o.cardName ? o.cardName.toUpperCase() : SB.names[o.team] + ' #' + o.num) + ' · PLAYER CAM';
            povCut(o, tag, 3.8, now, (v, p, fx, fz) => (owner === p
              ? v.set(p.d * HX, 1, cl(P(p).z * .5, -3, 3)).lerp(dirTgt2.set(P(p).x + fx * 10, 1, P(p).z + fz * 10), .5)
              : v.set(bp.x, Math.max(.5, bp.y), bp.z)));
          }
          director.next = now + 11 + rnd() * 8;
        }
      }
      syncBall();
      rec.capture(now);
    });
    // taps on the hero: the ball (or whoever has it) shoots, a teammate calls for a pass, the ref blows up
    out.pokeables = () => [ball, ref.root, ...all.map((q) => q.root)];
    out.poke = (obj, pt) => {
      if (state !== 'play') return null;
      if (obj === ball || (owner && obj === owner.root) || (pt && Math.hypot(pt.x - bp.x, pt.z - bp.z) < 2.2)) {
        if (owner && !owner.gk && !owner.spot) { shoot(owner); return 'Shot!'; }
        if (!owner) { const gx = (bp.x >= 0 ? 1 : -1) * HX, dx = gx - bp.x, dz = -bp.z, dd = Math.hypot(dx, dz) || 1; bv.set(dx / dd * 17, 4.5, dz / dd * 17); passer = null; sfx.kick(1, bp); return 'Boom!'; }
        return null;
      }
      if (obj === ref.root) { sfx.whistle(1); ref.celebUntil = now + .8; return 'Ref!'; }
      const p = all.find((q) => q.root === obj); if (!p) return null;
      if (owner && owner !== p && owner.team === p.team && !owner.spot && !p.gk) { const lob = flat(P(owner), P(p)) > 17; strike(owner, P(p).x, P(p).z, lob); recv = p; recvT = now + 2.5; return 'Pass!'; }
      p.celebUntil = now + 1.4; return p.cardName ? p.cardName + '!' : 'Hey!';
    };
    // goal replay: cut to a slow-motion angle behind the goal or low on the touchline
    function startReplay(gi) {
      const behind = rnd() < .6, s = gi.s;
      replay = { t: gi.g - 2.5, to: gi.g + .8, speed: .5, label: 'REPLAY', look: new THREE.Vector3(s * HX, 1, gi.z),
        place(cam, lk) {
          // just behind the net, in front of the advertising boards (further back is inside the end stand)
          if (behind) { cam.set(s * (HX + 2.05), 1.9, gi.z * .3 + 1.4); camOv.fov = wideNow ? 40 : 56; }
          else { cam.set(s * (HX - 13), 1.5, HZ + 4); camOv.fov = wideNow ? 26 : 44; }
          lk.lerp(ball.position, .18);
        },
        done() { syncBall(); },
      };
    }
    // shot trail behind a hard-hit ball
    const TR = 16, trPos = new Float32Array(TR * 6), trA = new Float32Array(TR * 2), hist = [];
    const trGeo = new THREE.BufferGeometry(); trGeo.setAttribute('position', new THREE.BufferAttribute(trPos, 3)); trGeo.setAttribute('aA', new THREE.BufferAttribute(trA, 1));
    const idx = []; for (let i = 0; i < TR - 1; i++) { const a = i * 2; idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); } trGeo.setIndex(idx);
    const trail = new THREE.Mesh(trGeo, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending,
      vertexShader: 'attribute float aA; varying float vA; void main(){ vA = aA; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: 'varying float vA; void main(){ gl_FragColor = vec4(vec3(1.0, 0.98, 0.85), vA * 0.55); }' }));
    trail.frustumCulled = false; scene.add(trail);
    let trS = 0; const prev = new THREE.Vector3(), side = new THREE.Vector3(), dir = new THREE.Vector3(), toCam = new THREE.Vector3();
    updaters.push(() => {
      netUpdate(dispT);
      const sp = dispDt > 0 ? ball.position.distanceTo(prev) / dispDt : 0; prev.copy(ball.position);
      trS += ((sp > 11 ? 1 : 0) - trS) * Math.min(1, dispDt * 8 + .02);
      hist.unshift(ball.position.clone()); if (hist.length > TR) hist.pop();
      for (let i = 0; i < TR; i++) {
        const p = hist[Math.min(i, hist.length - 1)], q = hist[Math.min(i + 1, hist.length - 1)];
        dir.subVectors(p, q); if (dir.lengthSq() < 1e-8) dir.set(1, 0, 0); toCam.subVectors(camera.position, p);
        side.crossVectors(dir, toCam).normalize().multiplyScalar(R * .8 * (1 - i / TR));
        trPos.set([p.x + side.x, p.y + side.y, p.z + side.z, p.x - side.x, p.y - side.y, p.z - side.z], i * 6);
        trA[i * 2] = trA[i * 2 + 1] = (1 - i / TR) * trS;
      }
      trGeo.attributes.position.needsUpdate = trGeo.attributes.aA.needsUpdate = true;
    });
    return out;
  }


  // ======================================================== RUGBY
  function rugby() {
    const PW = 60, PH = 35; // 120 x 70 m including in-goal areas, half scale
    fanKits = [['#0fa356', '#0fa356', '#ffffff'], ['#1d3557', '#1d3557', '#e63946']];
    stadium(PW, PH, (g, w, h, s) => {
      const m = 3 * s, X = (fx) => m + fx * s, Y = (fy) => m + fy * s;
      g.strokeRect(X(0), Y(0), 120 * s, 70 * s);
      [10, 110, 32, 88, 60].forEach((fx) => line(g, X(fx), Y(0), X(fx), Y(70)));
      g.setLineDash([2 * s, 1.6 * s]);
      [50, 70].forEach((fx) => line(g, X(fx), Y(0), X(fx), Y(70)));
      [5, 15, 55, 65].forEach((fy) => line(g, X(10), Y(fy), X(110), Y(fy)));
      g.setLineDash([]);
    }, 12);
    // H posts on each try line
    const pad = new THREE.MeshStandardMaterial({ color: 0x0fa356, roughness: .7 });
    [-1, 1].forEach((d) => {
      const g = new THREE.Group();
      [-2.8, 2.8].forEach((z) => {
        const up = new THREE.Mesh(new THREE.CylinderGeometry(.09, .09, 8, 12), white); up.position.set(0, 4, z); up.castShadow = true; g.add(up);
        const p = new THREE.Mesh(new THREE.BoxGeometry(.55, 1.1, .55), pad); p.position.set(0, .55, z); p.castShadow = true; g.add(p);
      });
      const bar = new THREE.Mesh(new THREE.CylinderGeometry(.08, .08, 5.6, 12), white); bar.rotation.x = Math.PI / 2; bar.position.y = 1.5; bar.castShadow = true; g.add(bar);
      g.position.set(d * 25, 0, 0); scene.add(g);
    });
    // rugby ball
    const ballTex = tex(512, 256, (g, w, h) => {
      g.fillStyle = '#ffffff'; g.fillRect(0, 0, w, h);
      g.fillStyle = '#0fa356'; g.fillRect(w * .18, 0, w * .06, h); g.fillRect(w * .76, 0, w * .06, h);
      g.fillStyle = '#c8f53c'; g.fillRect(w * .24, 0, w * .03, h); g.fillRect(w * .73, 0, w * .03, h);
      g.fillStyle = '#d7dcd8'; for (let i = 0; i < 4; i++) g.fillRect(0, h * (i / 4) - 1, w, 2);
    });
    const ballGeo = new THREE.SphereGeometry(.6, 32, 20); ballGeo.rotateZ(Math.PI / 2); ballGeo.scale(1.55, 1, 1);
    const ball = new THREE.Mesh(ballGeo, new THREE.MeshStandardMaterial({ map: ballTex, roughness: .5 }));
    ball.castShadow = true; scene.add(ball);
    const tee = new THREE.Mesh(new THREE.CylinderGeometry(.09, .16, .15, 12), new THREE.MeshStandardMaterial({ color: 0xff5a1f, roughness: .6 }));
    tee.castShadow = true; tee.visible = false; scene.add(tee);
    const out = {
      cards: { wide: [[17.5, -4]], narrow: [[0, 2]] },
      cam: { wide: [[-1, 12.5, 33], [12, 4, -2]], narrow: [[0, 22, 40], [0, 9, -20]] },
    };
    const BS = .26, BR = .6 * BS; ball.scale.setScalar(BS);
    const shadow = blob(.32);
    const bp = new THREE.Vector3(0, BR, 0);
    const syncBall = () => { ball.position.copy(bp); shadow.position.set(bp.x, .02, bp.z); const sc = 1 / (1 + Math.max(0, bp.y - BR) * .4); shadow.scale.setScalar(sc); shadow.material.opacity = .26 * sc; };
    out.ballX = () => bp.x; out.ballV = () => bp; out.follow = { at: 23, k: 1, min: -44, max: 3 };
    if (!em) { ball.rotation.set(0, .5, -1.15); syncBall(); return out; }

    // ---------- the match: 15 v 15, Yuka steers everyone; carries, passes, tackles, rucks, tries and conversions
    const HX = 25, DEAD = 29.5, HZ = 17.5;
    const KIT = [{ shirt: '#0fa356', shorts: '#ffffff', socks: '#0fa356' }, { shirt: '#1d3557', shorts: '#1d3557', socks: '#e63946' }];
    const FW = [[2, -1.6], [2.4, -3], [3.2, -4.4], [2.2, 1.8], [3, 3.2], [3.8, 4.6], [4.6, -.8], [5, 1.2]]; // forward pods: [behind, across]
    const BL = [9, 12, 13, 10, 11, 14]; // the back line, inside to out
    const clZ = (z, m = 16) => Math.max(-m, Math.min(m, z)), clX = (x) => Math.max(-DEAD + 1, Math.min(DEAD - 1, x));
    const teams = [0, 1].map((tm) => Array.from({ length: 15 }, (_, i) => {
      const p = player({ ...KIT[tm], skin: pick(skins), hair: pick(hairs) }, 0, 0, tm, i + 1);
      Object.assign(p, { i, d: tm ? -1 : 1 }); p.base = i < 8 ? 4.1 + rnd() * .3 : 4.5 + rnd() * .4;
      const x = tm ? 7 + (i % 3) * 1.6 : -1 - (i % 4) * 1.4, z = (i - 7) * (tm ? 2.3 : 1.9);
      p.v.position.set(x, 0, z); setT(p, x, z); return p;
    }));
    const all = teams.flat(), busy = new Set();
    let now = 0, last = 0, atk = 0, car = teams[0][9], st = 'run', stT = 0, side = 1, tackler = null, tacklerT = 0, ruckers = [];
    let scored2 = false, pTo = null, pDur = .4, tryZ = 0, kicker = null, kicked = false, kickT = 0, good = true, sPost = .6, aimZ = 0;
    const SQ = { x: 0, z: 0, sz: 1, rider: null }, sqKick = new THREE.Vector3(), PACK = [[.55, -.55], [.55, 0], [.55, .55], [1.3, -.3], [1.3, .3], [1.45, -.95], [1.45, .95], [2.1, 0]];
    const startScrum = (x, z, feed) => {
      st = 'scrum'; stT = now; SQ.f = 0; atk = feed; SQ.x = clX(Math.max(-HX + 5, Math.min(HX - 5, x))); SQ.z = clZ(z, 11); tackler = null; ruckers = [];
      for (const p of all) { p.downT = 0; p.upAt = 0; }
      showBug('KNOCK-ON · SCRUM');
      if (director.cur) endCut(true);
      if (!director.pending && !replay) camCut({ label: 'SCRUM', until: now + 11, fov: [30, 46], place(pos, look) { pos.set(SQ.x, 3.6, SQ.z + 13); look.set(SQ.x - 2.6, .6, SQ.z); } });
    };
    const startLineout = (x, sz, thr) => {
      st = 'lineout'; stT = now; SQ.f = 0; atk = thr; SQ.x = clX(Math.max(-HX + 6, Math.min(HX - 6, x))); SQ.sz = sz; tackler = null; ruckers = [];
      for (const p of all) { p.downT = 0; p.upAt = 0; p.liftT = 0; }
      if (director.cur) endCut(true);
      if (!director.pending && !replay) { const dd = atk ? -1 : 1; camCut({ label: 'LINEOUT', until: now + 10, fov: [32, 48], place(pos, look) { pos.set(SQ.x - dd * 6, 2.8, sz * (HZ - 13)); look.set(SQ.x, 1.2, sz * (HZ - 4.5)); const fx = look.x - pos.x, fz = look.z - pos.z, fl = Math.hypot(fx, fz) || 1; look.x += fz / fl * 2.6; look.z -= fx / fl * 2.6; } }); }
    };
    if (DBG) window.__rg = { scrum() { startScrum(P(car).x, P(car).z, atk); }, lineout() { startLineout(P(car).x + (atk ? -6 : 6), 1, 1 - atk); }, get st() { return st; }, tryNow() { if (st !== 'run') return; const q = P(car); q.x = (atk ? -1 : 1) * (HX - 1.5); car.broke = now + 3; } };
    car.v.position.set(2, 0, 2); car.passAt = 1.2;
    out.pokeables = () => [ball, ...all.map((q) => q.root)];
    out.poke = (obj, pt) => {
      if (st !== 'run') return null;
      if (obj === ball || obj === car.root || (pt && Math.hypot(pt.x - P(car).x, pt.z - P(car).z) < 2.5)) { car.broke = now + 1.8; return 'Line break!'; }
      const p = all.find((q) => q.root === obj); if (!p) return null;
      p.celebUntil = now + 1.4; return 'Hey!';
    };
    // the card rides on whoever has the ball, like a broadcast player tag
    out.anchor = (ci, v) => (st === 'run' || st === 'pickup' ? v.set(P(car).x, 1.5, P(car).z) : v.set(bp.x, 1.5, bp.z));
    const ruck = new THREE.Vector3(), pf = new THREE.Vector3(), tryBall = new THREE.Vector3(), teeP = new THREE.Vector3(), kTo = new THREE.Vector3(), hv = new THREE.Vector3();
    const hands = (p) => hv.set(P(p).x + Math.sin(p.yaw) * .28, .78, P(p).z + Math.cos(p.yaw) * .28);
    const nearestN = (list, n, x, z) => list.filter((p) => !p.downT).sort((a, b) => ((P(a).x - x) ** 2 + (P(a).z - z) ** 2) - ((P(b).x - x) ** 2 + (P(b).z - z) ** 2)).slice(0, n);

    sims.push((t) => {
      const dt = Math.min(.05, t - last); last = t; now = t;
      const A = teams[atk], D = teams[1 - atk], d = atk ? -1 : 1;
      busy.clear();
      for (const p of all) {
        chase(p, null); p.cheer = (p.celebUntil || 0) > now; p.bind = 0;
        if (p.upAt && now > p.upAt) { p.downT = 0; p.upAt = 0; }
        p.v.maxSpeed = p.downT ? 0 : p.stun > now ? 1 : p.base;
        if (p.downT) { p.v.velocity.set(0, 0, 0); busy.add(p); setT(p, P(p).x, P(p).z); }
      }
      // attacking shape: scrum-half at the base, forward pods either side, the backs in a deep diagonal on the open side
      const attack = (cx, cz) => {
        let k = 0;
        for (const i of BL) { const p = A[i]; if (busy.has(p)) continue; k++; setT(p, clX(cx - d * (1.2 + k * 1.25)), clZ(cz + side * (k * 2.7 + .6))); }
        if (!busy.has(A[8])) setT(A[8], clX(cx - d * 1.5), clZ(cz - side * .5));
        FW.forEach(([b, l], i) => { if (!busy.has(A[i])) setT(A[i], clX(cx - d * b), clZ(cz + l * side)); });
      };
      // defensive line across the pitch in front of the ball, fullback deep
      const defend = (cx, cz, gap) => {
        const lx = d * Math.min(HX + 1, cx * d + gap);
        const free = D.filter((p) => !busy.has(p) && p.i !== 14).sort((a, b) => P(a).z - P(b).z), n = free.length;
        free.forEach((p, k) => setT(p, lx, clZ(cz * .5 + (k - (n - 1) / 2) * 2.4, 16.5)));
        if (!busy.has(D[14])) setT(D[14], d * Math.min(HX + 1, cx * d + 11), cz * .4);
      };

      if (st === 'run') {
        const cp = P(car); busy.add(car);
        let nb = null, nd = 1e9;
        for (const o of D) { if (o.downT || o.stun > now) continue; const q = flat(P(o), cp); if (q < nd) { nd = q; nb = o; } }
        if (!tackler || tackler.downT || tackler.stun > now || now > tacklerT) { tackler = nb; tacklerT = now + .5; }
        setT(car, cp.x + d * 7, clZ(cp.z * .85 + (nb && nd < 3 ? (P(nb).z < cp.z ? 1.2 : -1.2) : 0), 14));
        car.sep.active = false;
        car.v.maxSpeed = car.broke > now ? 5.5 : car.base + .2;
        if (tackler) { busy.add(tackler); chase(tackler, car); tackler.v.maxSpeed = 5; }
        attack(cp.x, cp.z); defend(cp.x, cp.z, 3.2);
        if (d * cp.x > HX + .9) { endCut(); st = 'try'; stT = now; roar(5, atk); flares(atk, 4); sfx.whistle(2); score(atk, 5); car.downT = 1; car.upAt = now + 1.8; tryZ = cp.z; tryBall.set(cp.x + d * .9, BR, cp.z); }
        else if (tackler && car.broke < now && flat(P(tackler), cp) < 1) {
          if (rnd() < .58) { st = 'tackle'; stT = now; car.downT = 1; tackler.downT = 1; ruck.set(cp.x, 0, cp.z); }
          else { car.broke = now + 1.3; tackler.downT = 1; tackler.upAt = now + 1; tackler.stun = now + 1.4; tackler = null; }
        } else if (now > car.passAt && Math.abs(cp.z) < 12.5) {
          let r = null, rd = 1e9;
          for (const p of A) {
            if (p === car || p.i < 8 || p.downT) continue;
            const q = flat(P(p), cp);
            if (d * (P(p).x - cp.x) < -.4 && side * (P(p).z - cp.z) > .6 && q < 10 && q < rd) { rd = q; r = p; }
          }
          if (r) { st = 'pass'; stT = now; pf.copy(bp); pTo = r; pDur = .2 + rd * .06; car.throwT = now; } else car.passAt = now + .4;
        }
      } else if (st === 'pass') {
        busy.add(pTo); setT(pTo, P(pTo).x + d * 5, P(pTo).z); pTo.sep.active = false;
        attack(bp.x, bp.z); defend(bp.x, bp.z, 3.2);
        if (now - stT >= pDur) {
          if (rnd() < .07) startScrum(P(pTo).x, P(pTo).z, 1 - atk);
          else { car = pTo; st = 'run'; car.passAt = now + (rnd() < .25 ? 3 : 1 + rnd() * .9); tackler = null; }
        }
      } else if (st === 'tackle' || st === 'ruck' || st === 'pickup') {
        const rx = ruck.x, rz = ruck.z;
        if (st === 'tackle' && now - stT > .7) { st = 'ruck'; stT = now; ruckers = [...nearestN(A, 3, rx, rz), ...nearestN(D, 2, rx, rz)]; }
        if (st === 'ruck') {
          ruckers.forEach((p, j) => {
            busy.add(p); const own = p.team === atk, k = own ? j : j - 3;
            setT(p, rx + (own ? -d : d) * (.85 + (k % 2) * .3), rz + (k - (own ? 1 : .5)) * .62); p.v.maxSpeed = 3.5;
            if (flat(P(p), ruck) < 1.5) p.bind = 1;
          });
          if (!busy.has(A[8])) { busy.add(A[8]); setT(A[8], rx - d * 1.3, rz); }
        }
        if (st === 'pickup') { busy.add(car); setT(car, rx - d * .5, rz); car.v.maxSpeed = 3.5; car.sep.active = false; }
        attack(rx - d * 1.2, rz); defend(rx, rz, 3.6);
        if (st === 'ruck' && now - stT > 1.6) {
          car.upAt = now; if (tackler) tackler.upAt = now;
          side = rz < 0 ? 1 : -1; tackler = null; ruckers = [];
          if (rnd() < .15) { atk = 1 - atk; car = nearestN(teams[atk], 1, rx, rz)[0]; car.passAt = now + .9 + rnd(); st = 'pickup'; stT = now; } // turnover
          else if (rnd() < .14 && Math.abs(rx) < HX - 8) { car = A[8]; st = 'touch'; stT = now; kicker = A[8]; const sz = rz > 0 ? 1 : -1; sqKick.set(clX(rx + d * (11 + rnd() * 6)), BR, sz * (HZ + .8)); kicker.kick = now + .5; sfx.kick(.8, bp); showBug('KICK TO TOUCH'); }
          else { car = A[8]; car.passAt = now + .3; st = 'pickup'; stT = now; }
        } else if (st === 'pickup' && (flat(P(car), ruck) < 1 || now - stT > 3)) { st = 'run'; car.passAt = Math.max(car.passAt, now + .2); }
      } else if (st === 'scrum') {
        // eight a side bind, crouch, engage and shove; the scrum-half feeds and picks up at the back
        const cx = SQ.x, cz = SQ.z;
        if (!SQ.f) { let ok = now - stT > 6; if (!ok) { ok = true; PACK.forEach(([b, l], i) => { if (flat(P(A[i]), { x: cx - d * (b + .55), z: cz + l }) > .8 || flat(P(D[i]), { x: cx + d * (b + .55), z: cz - l }) > .8) ok = false; }); } if (ok) SQ.f = now; }
        const k = SQ.f ? now - SQ.f + 1.2 : Math.min(1.1, now - stT), gap = k < 2 ? .55 : 0, push = k > 2.2 ? Math.sin((k - 2.2) * 2.4) * .22 : 0;
        PACK.forEach(([b, l], i) => {
          const a = A[i], o = D[i]; busy.add(a); busy.add(o);
          setT(a, cx - d * (b + gap) + push, cz + l); setT(o, cx + d * (b + gap) + push, cz - l);
          a.v.maxSpeed = o.v.maxSpeed = k < 2 ? 4.6 : 1.2; a.sep.active = o.sep.active = false;
          if (k > 1.2 && flat(P(a), { x: cx - d * (b + gap) + push, z: cz + l }) < .5) a.bind = 1;
          if (k > 1.2 && flat(P(o), { x: cx + d * (b + gap) + push, z: cz - l }) < .5) o.bind = 1;
        });
        busy.add(A[8]); busy.add(D[8]);
        setT(A[8], k < 3.5 ? cx - d * .3 : cx - d * 2.8, k < 3.5 ? cz + 1.3 : cz + .4); setT(D[8], cx + d * .4, cz + 1.5);
        attack(cx - d * 4, cz); defend(cx, cz, 4.5);
        if (k > 4.6) { endCut(); car = A[8]; ruck.set(cx - d * 2.6, 0, cz); st = 'pickup'; stT = now; side = cz < 0 ? 1 : -1; car.passAt = now + .4; showBug(''); }
      } else if (st === 'touch') {
        attack(sqKick.x - d * 3, sqKick.z * .6); defend(sqKick.x, sqKick.z * .6, 2);
        if (now - stT > 2.4) startLineout(sqKick.x, Math.sign(sqKick.z), 1 - atk);
      } else if (st === 'lineout') {
        // two lines at right angles to touch, the hooker throws, a lock goes up on his lifters' hands
        const sz = SQ.sz, lx = SQ.x, hook = A[1], jump = A[4], lifters = [A[3], A[6]];
        if (!SQ.f && (now - stT > 5 || (flat(P(hook), { x: lx, z: sz * (HZ + .4) }) < .8 && flat(P(jump), { x: lx - d * .45, z: sz * (HZ - 5.35) }) < .8))) SQ.f = now;
        const k = SQ.f ? now - SQ.f + 1.4 : Math.min(1.3, now - stT);
        const slots = [0, 2, 3, 4, 5, 6, 7];
        slots.forEach((i, n) => {
          const a = A[i], o = D[i]; busy.add(a); busy.add(o);
          const z = sz * (HZ - 2.5 - n * .95);
          setT(a, lx - d * .45, a === jump ? sz * (HZ - 2.5 - 3 * .95) : z); setT(o, lx + d * .45, sz * (HZ - 2.5 - (n === 3 ? 3 : n) * .95));
          a.v.maxSpeed = o.v.maxSpeed = 4.5;
        });
        lifters.forEach((q, n) => setT(q, lx - d * .45, sz * (HZ - 2.5 - 3 * .95) + (n ? -1 : 1) * sz * .55));
        busy.add(hook); setT(hook, lx, sz * (HZ + .4)); hook.holdUp = k < 2.4; hook.v.maxSpeed = 4.5;
        jump.liftT = k > 2.15 && k < 3.6 ? 1 : 0; D[4].liftT = k > 2.3 && k < 3.2 ? .6 : 0;
        if (k > 2.4 && k < 2.6) hook.throwT = now - .1;
        busy.add(A[8]); setT(A[8], lx - d * 2.5, sz * (HZ - 6));
        attack(lx - d * 6, sz * (HZ - 11)); defend(lx, sz * (HZ - 10), 6);
        if (k > 3.9) { endCut(); hook.holdUp = false; jump.liftT = 0; D[4].liftT = 0; pf.copy(bp); pTo = A[8]; pDur = .45; car = jump; st = 'pass'; stT = now; side = -sz; }
      } else if (st === 'try') {
        const k = now - stT; busy.add(car);
        // TV close-up on the try scorer
        if (k < 3.3) { camOv.on = true; camOv.cut = false; camOv.pos.set(P(car).x - d * 5.5, 2.1, P(car).z + 4.8); camOv.look.set(P(car).x + d * .4, .55, P(car).z); camOv.fov = wideNow ? 27 : 46; } else camOv.on = false;
        if (k < .05) { SQ.rider = null; SQ.tb = false; }
        if (k > .4 && !SQ.tb) { SQ.tb = true; showBug('TRY!'); }
        if (k > 1.25) { car.cheer = true; if (car.downT) { car.downT = 0; car.upAt = 0; } }
        for (const p of A) {
          if (p === car) continue; busy.add(p);
          const dd2 = flat(P(p), P(car));
          if (p.i % 2 && k < 3.4) {
            if (k > 1.2 && dd2 < 3.5) { p.sep.active = false; const a = p.i * 1.9; setT(p, P(car).x + Math.cos(a) * .75, P(car).z + Math.sin(a) * .75); if (!SQ.rider && dd2 < 1.3 && k > 1.6) SQ.rider = p; }
            else setT(p, P(car).x - d * 1.8, P(car).z + ((p.i % 5) - 2) * 1.1);
            p.cheer = dd2 < 5 && p !== SQ.rider;
          } else setT(p, d * (HX - 15), clZ(((p.i * 7) % 15 - 7) * 1.8));
          p.v.maxSpeed = 3.5;
        }
        if (SQ.rider) { SQ.rider.rideT = k < 3.2 ? 1 : 0; if (k > 3.2) SQ.rider = null; }
        for (const p of D) { busy.add(p); setT(p, d * (HX + 1.6 + (p.i % 2) * .9), (p.i - 7) * .85); p.v.maxSpeed = 2.2; }
        if (k > 3.6) { for (const p of A) p.rideT = 0; SQ.rider = null; showBug(''); st = 'conv'; stT = now; teeP.set(d * (HX - 11), 0, clZ(tryZ * .5, 7)); kicker = A[9]; kicker.cam = false; kicked = false; tee.position.set(teeP.x, .075, teeP.z); tee.visible = true; }
      } else if (st === 'conv') {
        const k = now - stT;
        for (const p of all) busy.add(p);
        A.forEach((p) => { if (p !== kicker) { setT(p, teeP.x - d * (5 + (p.i % 4) * 1.4), clZ(teeP.z + ((p.i % 7) - 3) * 2.4)); p.v.maxSpeed = 2.6; } });
        D.forEach((p) => { setT(p, d * (HX + 1.6 + (p.i % 2) * .9), (p.i - 7) * .85); p.v.maxSpeed = 2.6; });
        if (k > 2.4 && !kicker.cam && !director.cur && !director.pending) {
          kicker.cam = true; const dd = d;
          povCut(kicker, 'KICKER CAM', 4.8, now, (v) => (kicked ? v.set(bp.x, bp.y, bp.z) : v.set(dd * HX, 2.6, 0)));
        }
        if (!kicked) {
          if (k < 3.2) setT(kicker, teeP.x - d * 2.6, teeP.z + .8);
          else { setT(kicker, teeP.x - d * .3, teeP.z + .1); kicker.v.maxSpeed = 3; }
          if ((k > 3.2 && flat(P(kicker), teeP) < .6) || k > 9) {
            kicked = true; kickT = now; kicker.kick = now; sfx.kick(1, bp); good = rnd() < .78; scored2 = false;
            const zPost = good ? (rnd() - .5) * 3.4 : (rnd() < .5 ? -1 : 1) * (3.3 + rnd() * 1.8);
            sPost = (HX - teeP.x * d) / (HX + 6 - teeP.x * d); aimZ = teeP.z + (zPost - teeP.z) / sPost;
          }
        } else {
          setT(kicker, P(kicker).x, P(kicker).z);
          if (good && (now - kickT) / 2.4 > sPost) { A.forEach((p) => { p.cheer = true; }); if (!scored2) { scored2 = true; roar(3, atk); score(atk, 2); } }
          if (now - kickT > 4.4) { st = 'reset'; stT = now; tee.visible = false; }
        }
      } else if (st === 'reset' || st === 'kick') {
        // restart: the side that conceded kicks off from halfway
        for (const p of all) { busy.add(p); p.v.maxSpeed = 3.6; }
        if (st === 'reset') {
          D.forEach((p) => setT(p, p.i === 9 ? d * 1 : d * 1.8, p.i === 9 ? .3 : clZ((p.i - 7) * 2.2)));
          A.forEach((p) => setT(p, -d * (5 + (p.i % 3) * 4.5), clZ(((p.i * 7) % 15 - 7) * 2.1)));
          if (now - stT > 4.6) { st = 'kick'; stT = now; kTo.set(-d * (10 + rnd() * 5), BR, (rnd() - .5) * 16); D[9].kick = now; }
        } else {
          const s = (now - stT) / 2.5, cat = nearestN(A, 1, kTo.x, kTo.z)[0];
          D.forEach((p) => setT(p, clX(d * 1.8 + (kTo.x + d * 3 - d * 1.8) * Math.min(1, s)), clZ(kTo.z * Math.min(1, s) + (p.i - 7) * 1.7)));
          A.forEach((p, i) => { if (p !== cat) setT(p, clX(kTo.x - d * (2 + (i % 4) * 1.5)), clZ(kTo.z + ((i % 7) - 3) * 2.4)); });
          setT(cat, kTo.x, kTo.z); cat.v.maxSpeed = 4.8;
          if (s >= 1) {
            const got = all.filter((p) => !p.downT && flat(P(p), kTo) < 1.1).sort((a, b) => flat(P(a), kTo) - flat(P(b), kTo))[0];
            if (got || s > 2) { car = got || cat; atk = car.team; st = 'run'; side = kTo.z < 0 ? 1 : -1; car.passAt = now + 1; tackler = null; }
          }
        }
      }

      em.update(dt);
      for (const p of all) { const q = P(p); q.x = Math.max(-DEAD - 2, Math.min(DEAD + 2, q.x)); q.z = clZ(q.z, HZ + 2); q.y = 0; }
      if (st === 'try' && SQ.rider) { const r = SQ.rider, q = P(r); q.x = P(car).x - Math.sin(car.yaw) * .32; q.z = P(car).z - Math.cos(car.yaw) * .32; r.v.velocity.set(0, 0, 0); }

      // ---------- ball
      const dd = atk ? -1 : 1;
      if (st === 'run') { bp.copy(hands(car)); ball.rotation.set(0, car.yaw - Math.PI / 2, 0); }
      else if (st === 'pass') {
        const s = Math.min(1, (now - stT) / pDur); bp.lerpVectors(pf, hands(pTo), s); bp.y += Math.sin(s * Math.PI) * .5;
        ball.rotation.set(0, pTo.yaw - Math.PI / 2, -s * 9);
      } else if (st === 'tackle' || st === 'ruck' || st === 'pickup') { bp.set(ruck.x - dd * .7, BR, ruck.z); ball.rotation.set(0, Math.PI / 2, 0); }
      else if (st === 'try') { if (now - stT > 1.25) { bp.copy(hands(car)); bp.y = 1.9; } else bp.copy(tryBall); ball.rotation.set(0, 0, 0); }
      else if (st === 'scrum') {
        const k = SQ.f ? now - SQ.f + 1.2 : 0;
        if (k < 3.3) bp.copy(hands(A[8]));
        else { const s = Math.min(1, (k - 3.3) / 1); bp.set(SQ.x - dd * 2.6 * s, BR, SQ.z + 1.1 * (1 - s)); }
        ball.rotation.set(0, Math.PI / 2, 0);
      } else if (st === 'touch') {
        const s = Math.min(1, Math.max(0, (now - stT - .5) / 1.9));
        if (s <= 0) bp.copy(hands(A[8])); else { bp.lerpVectors(ruck, sqKick, s); bp.y = BR + .8 + 9 * s * (1 - s); } ball.rotation.set(0, 0, -s * 10);
      } else if (st === 'lineout') {
        const k = SQ.f ? now - SQ.f + 1.4 : 0, hook = A[1], jump = A[4];
        if (k < 2.4) bp.set(P(hook).x, 1.55, P(hook).z - SQ.sz * .12);
        else if (k < 3) { const s = (k - 2.4) / .6; bp.set(P(hook).x + (P(jump).x - P(hook).x) * s, 1.55 + (2.75 - 1.55) * s + 1.6 * s * (1 - s), P(hook).z + (P(jump).z - P(hook).z) * s); }
        else bp.set(P(jump).x, .95 + 1.15 * (jump.lf || 0) + .9, P(jump).z);
        ball.rotation.set(0, Math.PI / 2, 0);
      }
      else if (st === 'conv') {
        const base = d > 0 ? .5 : .5 + Math.PI;
        if (!kicked) { bp.set(teeP.x, .15 + BR * 1.3, teeP.z); ball.rotation.set(0, base, -1.15); }
        else {
          const s = (now - kickT) / 2.4, y = .3 + 2.1 * s + 24 * s * (1 - s);
          if (y > BR) { bp.set(teeP.x + (d * (HX + 6) - teeP.x) * s, y, teeP.z + (aimZ - teeP.z) * s); ball.rotation.set(0, base, -1.15 - s * 14); }
          else bp.y = BR;
        }
      } else if (st === 'reset') { bp.set(0, BR, 0); ball.rotation.set(0, 0, 0); }
      else if (st === 'kick') {
        const s = Math.min(1, (now - stT) / 2.5);
        bp.set(kTo.x * s, BR + 22 * s * (1 - s), kTo.z * s); ball.rotation.set(0, 0, -s * 12);
      }
      for (const p of all) pose(p, dt, bp, now);
      if (st === 'run' && now > director.next && !director.cur && !director.pending && !replay) {
        povCut(() => (st === 'pass' ? pTo : car), 'BALL CARRIER CAM', 4, now, (v, p, fx, fz) => v.set(P(p).x + p.d * 12, 1, P(p).z * .7).lerp(dirTgt2.set(P(p).x + fx * 10, 1, P(p).z + fz * 10), .35));
        director.next = now + 13 + rnd() * 8;
      }
      syncBall();
    });
    return out;
  }

  // ======================================================== F1
  function f1() {
    ground(night ? 0x2c7a36 : 0x3c9a45, 420, 420);
    const pts = [[-36, -15], [-10, -15.5], [18, -15], [35, -11], [44, 0], [38, 12], [22, 15.5], [9, 8], [-4, 13], [-22, 18], [-38, 12], [-46, -1]].map(([x, z]) => new THREE.Vector3(x, 0, z));
    const curve = new THREE.CatmullRomCurve3(pts, true, 'centripetal');
    const N = 600, LEN = curve.getLength(), HALF = 3.6;
    const P = [], T = [], NRM = [];
    for (let i = 0; i <= N; i++) {
      const u = i / N, p = curve.getPointAt(u % 1), t = curve.getTangentAt(u % 1);
      P.push(p); T.push(t); NRM.push(new THREE.Vector3(-t.z, 0, t.x));
    }
    const ribbon = (a, b, y, mat, colorFn, i0 = 0, i1 = N) => {
      const pos = [], uv = [], col = [];
      for (let ii = i0; ii < i1; ii++) {
        const i = ((ii % N) + N) % N;
        const q = [[i, a], [i, b], [i + 1, a], [i + 1, b]].map(([j, o]) => P[j].clone().addScaledVector(NRM[j], o).setY(y));
        const u0 = i / N * LEN, u1 = (i + 1) / N * LEN;
        pos.push(...q[0].toArray(), ...q[2].toArray(), ...q[1].toArray(), ...q[1].toArray(), ...q[2].toArray(), ...q[3].toArray());
        uv.push(u0, 0, u1, 0, u0, 1, u0, 1, u1, 0, u1, 1);
        if (colorFn) { const c = colorFn(i); for (let k = 0; k < 6; k++) col.push(c.r, c.g, c.b); }
      }
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
      if (colorFn) geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
      geo.computeVertexNormals();
      mat.side = THREE.DoubleSide; const m = new THREE.Mesh(geo, mat); m.receiveShadow = true; scene.add(m); return m;
    };
    const asphalt = tex(512, 512, (g, w, h) => {
      g.fillStyle = '#3d4342'; g.fillRect(0, 0, w, h);
      for (let k = 0; k < 14000; k++) { const v = 50 + rnd() * 40; g.fillStyle = `rgba(${v},${v + 4},${v + 3},.5)`; g.fillRect(rnd() * w, rnd() * h, 1.5, 1.5); }
    });
    asphalt.wrapS = asphalt.wrapT = THREE.RepeatWrapping; asphalt.repeat.set(1 / 8, 1);
    ribbon(-HALF - 2.2, HALF + 2.2, .005, new THREE.MeshStandardMaterial({ color: 0x8fbf7e, roughness: 1 }));
    ribbon(-HALF, HALF, .02, new THREE.MeshStandardMaterial({ map: asphalt, roughness: .92 }));
    const lineMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: .6 }); ribbon(HALF - .28, HALF - .12, .03, lineMat); ribbon(-HALF + .12, -HALF + .28, .03, lineMat);
    // kerbs on the corners only
    const red = new THREE.Color('#e3242b'), wht = new THREE.Color('#ffffff'), grass = new THREE.Color('#8fbf7e');
    const curv = (i) => T[i].angleTo(T[Math.min(N, i + 6)]);
    const kerbCol = (i) => (curv(i) > .085 ? ((i >> 1) % 2 ? red : wht) : grass);
    const kerbMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .7 });
    ribbon(HALF, HALF + 1, .04, kerbMat, kerbCol); ribbon(-HALF - 1, -HALF, .04, kerbMat, kerbCol);
    // start line near the grandstand
    let su = 0, best = 1e9; for (let i = 0; i < N; i++) { const d = P[i].distanceTo(new THREE.Vector3(-20, 0, -15.3)); if (d < best) { best = d; su = i; } }
    const chk = tex(256, 64, (g, w, h) => { for (let x = 0; x < 16; x++) for (let y = 0; y < 4; y++) { g.fillStyle = (x + y) % 2 ? '#111' : '#fff'; g.fillRect(x * 16, y * 16, 16, 16); } });
    const startLine = new THREE.Mesh(new THREE.PlaneGeometry(HALF * 2, 1), new THREE.MeshStandardMaterial({ map: chk, roughness: .8 }));
    startLine.rotation.x = -Math.PI / 2; startLine.rotation.z = Math.atan2(-T[su].x, -T[su].z); startLine.position.copy(P[su]).setY(.035); scene.add(startLine);
    // start gantry with five lights
    const gan = new THREE.Group(), dark = new THREE.MeshStandardMaterial({ color: 0x1b2420, roughness: .5 });
    [-HALF - 1.5, HALF + 1.5].forEach((o) => { const p = new THREE.Mesh(new THREE.BoxGeometry(.35, 6, .35), dark); p.position.set(0, 3, o); p.castShadow = true; gan.add(p); });
    const beam = new THREE.Mesh(new THREE.BoxGeometry(.7, .9, HALF * 2 + 3.4), dark); beam.position.y = 6; beam.castShadow = true; gan.add(beam);
    const lights = [];
    for (let k = 0; k < 5; k++) { const lm = new THREE.MeshStandardMaterial({ color: 0x330a0a, emissive: 0xff1a1a, emissiveIntensity: 0 }); const l = new THREE.Mesh(new THREE.CylinderGeometry(.3, .3, .1, 16), lm); l.rotation.z = Math.PI / 2; l.position.set(.4, 6, -2.2 + k * 1.1); gan.add(l); const l2 = l.clone(); l2.position.x = -.4; gan.add(l2); lights.push(lm); }
    gan.position.copy(P[su]); gan.rotation.y = Math.atan2(T[su].x, T[su].z) + Math.PI / 2; scene.add(gan);
    // grandstand behind the main straight, with a barrier of LED boards
    fanKits = [['#ff5a1f', '#0fa356', '#2f8fe0'], ['#15201a', '#c8f53c', '#ffffff']];
    stand(62, (g) => { g.position.set(-8, 0, -24.5); g.rotation.y = Math.PI; }, .5);
    // night race: light towers all the way round, each throwing a pool of light on the track and a soft beam
    if (lightsOn) {
      const lampMat = new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0xfff1d6, emissiveIntensity: 8 });
      const lampGeo = new THREE.BoxGeometry(1.6, .35, .7), poleGeo = new THREE.CylinderGeometry(.12, .22, 9, 6);
      const step = small ? 40 : 25;
      for (let i = 0; i < N; i += step) {
        const out = (i / step) % 2 ? 1 : -1, p = P[i].clone().addScaledVector(NRM[i], out * (HALF + 3.2));
        const pole = new THREE.Mesh(poleGeo, steel); pole.position.copy(p).setY(4.5); pole.castShadow = true; scene.add(pole);
        const lamp = new THREE.Mesh(lampGeo, lampMat); lamp.position.copy(p).setY(9.1); lamp.lookAt(P[i].x, 9.1, P[i].z); lamp.rotateY(Math.PI / 2); scene.add(lamp);
        const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex, color: 0xfff1d6, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, fog: false }));
        sp.position.copy(p).setY(9.2); sp.scale.setScalar(2.8); scene.add(sp);
        const hit = P[i].clone().addScaledVector(NRM[i], out * -.8);
        pool(hit.x, hit.z, 9.5, 0xffe8c4, night ? .42 : .2, .045);
        if (!small) lightBeam(new THREE.Vector3(p.x, 9, p.z), hit, 6.5, 0xfff0d8, rain ? .2 : .085);
      }
    }
    // pit building along the inside of the main straight, garages lit at night
    {
      const L = 34, pitTex = tex(1024, 128, (g, w, h) => {
        g.fillStyle = '#e9eee9'; g.fillRect(0, 0, w, h);
        for (let k = 0; k < 16; k++) { const x = 10 + k * 63; g.fillStyle = lightsOn ? '#fff2cf' : '#4a5550'; g.fillRect(x, 46, 50, 70); g.fillStyle = lightsOn ? '#ffd27a' : '#2f3834'; g.fillRect(x, 104, 50, 12); }
        g.fillStyle = '#0fa356'; g.fillRect(0, 0, w, 26); g.fillStyle = '#ffffff'; g.font = '900 20px "Archivo", sans-serif'; g.fillText('FANTASY FORM GUIDE  ·  PIT LANE', 16, 20);
      });
      pitTex.repeat.set(1, 1);
      const face = new THREE.MeshStandardMaterial({ map: pitTex, emissiveMap: pitTex, emissive: lightsOn ? 0xffffff : 0x000000, emissiveIntensity: lightsOn ? 1.1 : 0, roughness: .7 });
      const pit = new THREE.Mesh(new THREE.BoxGeometry(L, 3.4, 4), [concrete, concrete, roofMat, concrete, face, concrete]);
      const a = P[(su + 24) % N], b = P[(su + N - 24) % N], mid = a.clone().add(b).multiplyScalar(.5), inward = NRM[su].clone();
      const toCentre = new THREE.Vector3(0, 0, 0).sub(P[su]); if (inward.dot(toCentre) < 0) inward.negate();
      pit.position.copy(mid).addScaledVector(inward, HALF + 6.5).setY(1.7);
      pit.lookAt(P[su].x, 1.7, P[su].z); pit.castShadow = pit.receiveShadow = true; scene.add(pit);
      if (lightsOn) { const c = pit.position.clone().addScaledVector(inward, -4); pool(c.x, c.z, 12, 0xfff0d0, .22, .04); }
    }
    // city skyline behind the grandstand: lit windows after dark
    {
      const winTex = tex(128, 256, (g, w, h) => {
        g.fillStyle = '#5d6a73'; g.fillRect(0, 0, w, h);
        for (let y = 8; y < h - 8; y += 14) for (let x = 8; x < w - 8; x += 14) { const on = rnd() < (lightsOn ? .55 : .0); g.fillStyle = on ? (rnd() < .7 ? '#ffd99a' : '#cfe6ff') : 'rgba(30,40,48,.55)'; g.fillRect(x, y, 8, 9); }
      });
      winTex.wrapS = winTex.wrapT = THREE.RepeatWrapping;
      for (let k = 0; k < (small ? 0 : 34); k++) {
        const w = 5 + rnd() * 9, h = small ? 6 + rnd() * rnd() * 14 : 10 + rnd() * rnd() * 40, d = 5 + rnd() * 6, x = -120 + k * (240 / (small ? 18 : 34)) + (rnd() - .5) * 4, z = (small ? -130 : -92) - rnd() * 34;
        const t = winTex.clone(); t.needsUpdate = true; t.repeat.set(w / 9, h / 18); t.offset.set(rnd(), rnd());
        const m = new THREE.MeshStandardMaterial({ map: t, emissiveMap: t, emissive: lightsOn ? 0xffffff : 0x000000, emissiveIntensity: lightsOn ? 1.6 : 0, roughness: .6, color: lightsOn ? 0x667080 : 0xb8c4cc });
        const bd = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m); bd.position.set(x, h / 2, z); scene.add(bd);
        if (lightsOn && rnd() < .3) { const r = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex, color: 0xff3b2a, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, fog: false })); r.position.set(x, h + .6, z); r.scale.setScalar(2.2); scene.add(r); }
      }
    }
    board(52, -9, -21.2, 0);
    // trees around the circuit
    const trunkGeo = new THREE.CylinderGeometry(.18, .25, 1.4, 6), leafGeo = new THREE.ConeGeometry(1.4, 3.6, 8);
    const spots = [];
    for (let k = 0; k < 400 && spots.length < (small ? 40 : 70); k++) {
      const x = (rnd() - .5) * 150, z = (rnd() - .5) * 90 + 8;
      if ((z < -21 && x > -42 && x < 26) || z > 23) continue;
      let inside = false; for (let i = 0, j = N - 6; i < N; j = i, i += 6) { const a = P[i], b = P[j]; if ((a.z > z) !== (b.z > z) && x < (b.x - a.x) * (z - a.z) / (b.z - a.z) + a.x) inside = !inside; }
      if (inside) continue;
      let near = 1e9; for (let i = 0; i < N; i += 6) near = Math.min(near, Math.hypot(P[i].x - x, P[i].z - z));
      if (near > 9) spots.push([x, z, .8 + rnd() * .6]);
    }
    const trunks = new THREE.InstancedMesh(trunkGeo, new THREE.MeshStandardMaterial({ color: 0x7a5a3a }), spots.length);
    const leaves = new THREE.InstancedMesh(leafGeo, new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: .9 }), spots.length);
    const o = new THREE.Object3D(), lc = new THREE.Color();
    spots.forEach(([x, z, s], i) => {
      o.position.set(x, .7 * s, z); o.scale.setScalar(s); o.rotation.set(0, 0, 0); o.updateMatrix(); trunks.setMatrixAt(i, o.matrix);
      o.position.set(x, (1.4 + 1.8) * s, z); o.updateMatrix(); leaves.setMatrixAt(i, o.matrix); leaves.setColorAt(i, lc.set(['#2f7d3a', '#3a8f45', '#276b31', '#4a9c4f'][i % 4]));
    });
    trunks.castShadow = leaves.castShadow = true; scene.add(trunks, leaves);
    // pit lane: a strip of asphalt inside the main straight, in front of the garages
    const inSign = (() => { const toC = new THREE.Vector3().sub(P[su]); return NRM[su].dot(toC) > 0 ? 1 : -1; })();
    const PIT0 = su - 54, PIT1 = su + 50, PITO = inSign * (HALF + 2.75);
    {
      const a = inSign > 0 ? HALF + 1.2 : -HALF - 4.3, b = inSign > 0 ? HALF + 4.3 : -HALF - 1.2;
      ribbon(a, b, .022, new THREE.MeshStandardMaterial({ map: asphalt, roughness: .9, color: 0xd8dcdc }), null, PIT0 + 8, PIT1 - 8);
      const wl = inSign > 0 ? HALF + 1.2 : -HALF - 1.38;
      ribbon(wl, wl + .18, .032, lineMat, null, PIT0 + 8, PIT1 - 8);
      const box = tex(64, 64, (g, w, h) => { g.strokeStyle = '#ffd23f'; g.lineWidth = 5; g.strokeRect(4, 4, w - 8, h - 8); });
      for (let k = 0; k < 10; k++) {
        const i = su - 20 + k * 5, m = new THREE.Mesh(new THREE.PlaneGeometry(1.7, 3.6), new THREE.MeshBasicMaterial({ map: box, transparent: true, depthWrite: false }));
        m.rotation.x = -Math.PI / 2; m.rotation.z = Math.atan2(-T[i].x, -T[i].z); m.position.copy(P[i]).addScaledVector(NRM[i], PITO).setY(.04); scene.add(m);
      }
    }
    // the racing line: pull to the inside of each corner, wide on the way in and out
    const K = new Float32Array(N), RL = new Float32Array(N), VA = new Float32Array(N), STR = new Uint8Array(N);
    {
      const raw = new Float32Array(N), dT = new THREE.Vector3();
      for (let i = 0; i < N; i++) { K[i] = T[i].angleTo(T[(i + 6) % N]); dT.copy(T[(i + 6) % N]).sub(T[i]); raw[i] = THREE.MathUtils.clamp(dT.dot(NRM[i]) * 16, -2.2, 2.2); }
      for (let i = 0; i < N; i++) { let a = 0; for (let j = -14; j <= 14; j++) a += raw[(i + j + 8 + N) % N]; RL[i] = a / 29; }
      for (let i = 0; i < N; i++) { let st = 1; for (let j = 0; j < 30; j++) if (K[(i + j) % N] > .05) { st = 0; break; } STR[i] = st; }
    }
    const VMAX = 45, VMIN = 21, ACC = 21, BRK = 58, ds = LEN / N;
    for (let i = 0; i < N; i++) VA[i] = VMAX - (VMAX - VMIN) * THREE.MathUtils.smoothstep(K[i], .02, .11);
    for (let pass = 0; pass < 2; pass++) for (let i = N - 1; i >= 0; i--) VA[i] = Math.min(VA[i], Math.sqrt(VA[(i + 1) % N] ** 2 + 2 * BRK * ds));
    // ten low-poly race cars in the site's colours (not any real team)
    const liveries = [[0xff5a1f, 0x0b1a12], [0x0fa356, 0xc8f53c], [0x2f8fe0, 0xffffff], [0x15201a, 0xff5a1f], [0xc8f53c, 0x15201a], [0xffffff, 0x0fa356], [0x7b3fe4, 0xc8f53c], [0xffc21a, 0x15201a], [0xe3242b, 0xffffff], [0x00a6a6, 0xff5a1f]];
    const NUMS = [4, 16, 44, 81, 1, 63, 12, 23, 10, 31];
    const tyre = new THREE.MeshStandardMaterial({ color: 0x151515, roughness: .8 });
    const cars = liveries.map(([body, accent], k) => {
      const g = new THREE.Group(), bm = new THREE.MeshStandardMaterial({ color: body, roughness: .35, metalness: .2, emissive: lightsOn ? body : 0, emissiveIntensity: lightsOn ? .22 : 0 }), am = new THREE.MeshStandardMaterial({ color: accent, roughness: .4 });
      const add = (geo, mat, x, y, z) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.castShadow = k < 6 || !small; g.add(m); return m; };
      add(new THREE.BoxGeometry(1.5, .08, 4.6), dark, 0, .12, 0);
      add(new THREE.BoxGeometry(.62, .42, 2.1), bm, 0, .38, .2);
      add(new THREE.BoxGeometry(.32, .22, 1.5), bm, 0, .3, 1.9);
      add(new THREE.BoxGeometry(1.3, .36, 1.4), bm, 0, .32, -.25);
      const eng = add(new THREE.BoxGeometry(.5, .5, 1.4), bm, 0, .55, -1.1);
      add(new THREE.BoxGeometry(.05, .3, 1), am, 0, .9, -1.3);
      add(new THREE.BoxGeometry(.4, .06, .7), dark, 0, .6, .35);
      add(new THREE.SphereGeometry(.15, 12, 10), am, 0, .72, .25);
      const halo = add(new THREE.TorusGeometry(.27, .035, 6, 16, Math.PI), dark, 0, .72, .35); halo.rotation.x = Math.PI / 2;
      add(new THREE.BoxGeometry(1.75, .05, .45), am, 0, .1, 2.45);
      add(new THREE.BoxGeometry(1.2, .32, .3), am, 0, .92, -2.1);
      [-.6, .6].forEach((x) => add(new THREE.BoxGeometry(.05, .6, .5), bm, x, .72, -2.1));
      add(new THREE.BoxGeometry(.3, .1, .05), new THREE.MeshStandardMaterial({ color: 0x400000, emissive: 0xff1a1a, emissiveIntensity: lightsOn || rain ? 7 : 2 }), 0, .55, -2.32);
      // race number on both sides of the engine cover
      const nt = tex(128, 96, (c, w, h) => { c.fillStyle = '#ffffff'; c.beginPath(); c.roundRect(8, 8, w - 16, h - 16, 14); c.fill(); c.fillStyle = '#0b1a12'; c.font = 'italic 900 64px "Archivo", sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText(String(NUMS[k]), w / 2, h / 2 + 3); });
      [-1, 1].forEach((sd) => { const m = new THREE.Mesh(new THREE.PlaneGeometry(.62, .46), new THREE.MeshStandardMaterial({ map: nt, roughness: .5 })); m.position.set(sd * .256, 0, .05); m.rotation.y = sd * Math.PI / 2; eng.add(m); });
      const wheels = [];
      [[.8, .36, 1.45, .36, .36], [-.8, .36, 1.45, .36, .36], [.82, .38, -1.45, .39, .46], [-.82, .38, -1.45, .39, .46]].forEach(([x, y, z, r, wd]) => {
        const geo = new THREE.CylinderGeometry(r, r, wd, 20); geo.rotateZ(Math.PI / 2);
        wheels.push(add(geo, tyre, x, y, z));
      });
      g.scale.setScalar(.78); scene.add(g);
      return { g, wheels, k, num: NUMS[k], pace: 1, s: 0, v: 0, lane: 0, laneT: null, lap: 0, spark: 1 + rnd() * 3, lock: 0, braking: false, pit: null, pitted: false, react: 0, rot: 0 };
    });
    // pit crew: five people who run out to whichever car stops
    const crew = [];
    {
      const suit = new THREE.MeshStandardMaterial({ color: 0x15201a, roughness: .7 }), helm = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: .4 });
      for (let k = 0; k < 5; k++) {
        const g = new THREE.Group();
        const b = new THREE.Mesh(new THREE.BoxGeometry(.38, .62, .26), suit); b.position.y = .62; b.castShadow = true; g.add(b);
        [-.1, .1].forEach((x) => { const l = new THREE.Mesh(new THREE.BoxGeometry(.13, .34, .14), suit); l.position.set(x, .17, 0); g.add(l); });
        const h = new THREE.Mesh(new THREE.SphereGeometry(.15, 10, 8), helm); h.position.y = 1.05; g.add(h);
        if (k === 4) { const st = new THREE.Mesh(new THREE.CylinderGeometry(.02, .02, 1.2, 6), steel); st.position.set(.22, .9, 0); g.add(st); const disc = new THREE.Mesh(new THREE.CylinderGeometry(.2, .2, .03, 16), new THREE.MeshStandardMaterial({ color: 0xff1a1a })); disc.rotation.x = Math.PI / 2; disc.position.set(.22, 1.5, 0); g.add(disc); g.userData.disc = disc.material; }
        g.visible = false; scene.add(g); crew.push(g);
      }
    }
    const wpos = (sAbs, lane, out) => { const u = (((su / N) * LEN + sAbs) % LEN + LEN) % LEN / LEN; curve.getPointAt(u, out); const i = Math.floor(u * N) % N; return out.addScaledVector(NRM[i], lane); };
    const idxOf = (sAbs) => Math.floor(((((su / N) * LEN + sAbs) % LEN + LEN) % LEN) / LEN * N) % N;
    const pos = new THREE.Vector3(), ahead = new THREE.Vector3(), w0 = new THREE.Vector3(), back = new THREE.Vector3(), cv = new THREE.Vector3();
    let lastT = 0, onboard = null, nextOnboard = 1e9, nextPit = 0, pitCam = null;
    const LAPS = 6;
    const race = { st: 'grid', t0: 0, lt: 0, out: 0, order: cars.slice(), winner: null, endT: 0, played: false };
    const grid = (t) => {
      race.st = 'grid'; race.t0 = t; race.lt = t + 1.4; race.out = race.lt + 4.5 + .4 + rnd() * 1.5; race.played = false; race.winner = null;
      race.order.forEach((c, n) => { c.s = -(3.2 + n * 3.4); c.lane = n % 2 ? -1.25 : 1.25; c.laneT = null; c.v = 0; c.lap = 0; c.pit = null; c.pitted = false; c.lock = 0; c.pace = .93 + rnd() * .1; c.deg = (rnd() - .3) * .012; c.react = .05 + rnd() * .3; c.g.visible = true; });
      crew.forEach((m) => { m.visible = false; });
      nextPit = 1e9; onboard = null; nextOnboard = 1e9; pitCam = null;
      sfx.engines(.18);
    };
    grid(0);
    if (DBG) window.__f1 = { su, P, T, NRM, gan, LEN, inSign, startLine, cars, race };
    const startCam = () => {
      const a = P[(su + 46) % N].clone().addScaledVector(NRM[(su + 46) % N], -inSign * (HALF + .4)).setY(2.1);
      camOv.on = true; camOv.cut = true; camOv.fov = wideNow ? 36 : 52; camOv.pos.copy(a);
      camOv.look.copy(P[(su + N - 8) % N]).addScaledVector(NRM[su], inSign * .8).setY(3.3);
    };
    updaters.push((t) => {
      const dt = Math.min(.05, t - lastT); lastT = t;
      // lights: one red light a second, a pause, then all out
      const lit = race.st === 'grid' ? (t < race.lt ? 0 : t < race.out ? Math.min(5, Math.floor((t - race.lt) / .9) + 1) : 0) : 0;
      lights.forEach((m, i) => { m.emissiveIntensity = i < lit ? (night ? 2.2 : 1.5) : 0; });
      if (race.st === 'grid') {
        if (!reduce) { startCam(); showBug(lit ? 'LIGHTS · ' + '●'.repeat(lit) : 'FORMATION · GRID'); }
        if (!race.played && t > race.out - 2.05) { race.played = true; sfx.f1start(); }
        if (t >= race.out) { race.st = 'race'; race.goT = t; sfx.engines(.55); showBug("IT'S LIGHTS OUT"); nextPit = t + 9 + rnd() * 5; }
      } else if (race.st === 'race' && camOv.on && !onboard && !pitCam && t > race.goT + 2.4) {
        camOv.on = false; showBug(''); nextOnboard = t + 6 + rnd() * 4;
      }
      // order by distance covered
      const run = cars.slice().sort((a, b) => b.s - a.s);
      for (const c of cars) {
        const i = idxOf(c.s);
        let target = VA[i] * c.pace;
        if (race.st === 'grid' || (race.st === 'race' && t < race.goT + c.react)) target = 0;
        if (race.st === 'done') target = Math.min(target, 16);
        // the car in front: follow, or pull out and pass on a straight
        let ah = null, gap = 1e9;
        for (const o of cars) { if (o === c || o.pit) continue; const d = o.s - c.s; if (d > 0 && d < gap && Math.abs(o.lane - c.lane) < 1.6) { gap = d; ah = o; } }
        if (!c.pit && ah && gap < 7.5 && race.st === 'race') {
          const quicker = c.pace > ah.pace + .004 || c.v > ah.v + 1.5;
          if (quicker && (STR[i] || VA[i] > 34) && c.laneT === null && !ah.passing) { c.laneT = THREE.MathUtils.clamp(ah.lane >= 0 ? ah.lane - 2.1 : ah.lane + 2.1, -2.6, 2.6); c.passing = ah; c.passT = t; }
          if (c.laneT === null || Math.abs(c.lane - c.laneT) > 1) target = Math.min(target, ah.v + (gap - 3.4) * 1.6);
        }
        if (c.passing && (c.s > c.passing.s + 4.2 || t > c.passT + 4 || c.passing.pit)) { if (c.s > c.passing.s + 4.2 && rnd() < .3 && race.st === 'race' && !onboard && !pitCam) showBug('OVERTAKE · CAR ' + c.num + ' P' + (cars.slice().sort((a, b) => b.s - a.s).indexOf(c) + 1)), setTimeout(() => { if (!onboard && !pitCam && camOv.on === false) showBug(''); }, 1800); c.passing = null; c.laneT = null; }
        if (c.passing) target *= 1.13;
        if (cars.some((o) => o.passing === c)) target *= .97;
        if ((c.boost || 0) > t) target *= 1.12;
        // brakes: a late lunge now and then locks a front wheel
        const wasBraking = c.braking; c.braking = target < c.v - 2;
        if (c.braking && !wasBraking && c.v - target > 6 && rnd() < .3 && race.st === 'race') c.lock = t + .55 + rnd() * .3;
        c.v = c.v < target ? Math.min(target, c.v + ACC * dt * (c.v < 8 ? 1.4 : 1)) : Math.max(target, c.v - BRK * dt);
        // pit stop
        if (c.pit) {
          const P_ = c.pit;
          if (P_.ph === 'in') { c.v = Math.min(c.v, Math.min(c.s > P_.s0 - 6 ? 17 : 99, Math.max(2.5, Math.sqrt(2 * 24 * Math.max(0, P_.box - c.s))))); if (c.s >= P_.box - .2) { c.s = P_.box; c.v = 0; P_.ph = 'stop'; P_.t = t; P_.dur = 2.1 + rnd() * .9; } }
          else if (P_.ph === 'stop') { c.v = 0; if (t > P_.t + P_.dur) { P_.ph = 'out'; P_.done = t; if (pitCam && pitCam.c === c) showBug('PIT STOP · CAR ' + c.num + ' · ' + P_.dur.toFixed(1) + 'S'); } }
          else if (P_.ph === 'out') { c.v = Math.min(c.v, 12 + Math.max(0, c.s - P_.box) * 1.2); if (c.s > P_.s1) { c.pit = null; c.laneT = null; } }
        } else if (race.st === 'race' && t > nextPit && !c.pitted && c.lap >= 1 && c.lap < LAPS - 1) {
          const into = ((idxOf(c.s) - PIT0) % N + N) % N;
          if (into > N - 40 && into < N - 6) {
            const sNow = c.s, toEntry = (N - into) * ds;
            const boxIdx = su - 20 + c.k * 5, toBox = ((boxIdx - idxOf(sNow)) % N + N) % N * ds;
            c.pit = { ph: 'in', s0: sNow + toEntry, box: sNow + toBox, s1: sNow + ((PIT1 - idxOf(sNow)) % N + N) % N * ds };
            c.pitted = true; c.pace += .02; nextPit = t + 13 + rnd() * 8;
          }
        }
        c.s += c.v * dt;
        const lapNow = Math.floor(c.s / LEN); if (lapNow > c.lap) { c.lap = lapNow; c.pace -= c.deg || 0; if (race.st === 'race' && c.lap >= LAPS && !race.winner) { race.winner = c; race.st = 'done'; race.endT = t; showBug('CHEQUERED FLAG · CAR ' + c.num + ' WINS'); camOv.on = false; onboard = null; pitCam = null; } }
        // lane: racing line, overtaking line, or the pit lane
        let want = c.laneT !== null ? c.laneT : RL[i] * .8 + (c.k % 3 - 1) * .25;
        if (c.pit) { const inLane = c.s > c.pit.s0 - 8; want = inLane ? PITO : RL[i]; if (c.pit.ph === 'out' && c.s > c.pit.s1 - 6) want = RL[i]; }
        if (race.st === 'grid') want = c.lane;
        if (c.lock > t) want += Math.sign(-RL[i] || 1) * .9;
        c.lane += (want - c.lane) * Math.min(1, dt * (c.pit ? 3.6 : 2.4));
        if (!c.pit) c.lane = THREE.MathUtils.clamp(c.lane, -HALF + .9, HALF - .9);
        wpos(c.s, c.lane, pos); wpos(c.s + 1.2, c.lane + (want - c.lane) * .08, ahead);
        c.g.position.copy(pos); c.g.lookAt(ahead);
        const lockF = c.lock > t;
        c.rot += c.v * dt * 3.2;
        c.wheels.forEach((w, n) => { w.rotation.x = lockF && n === (RL[i] > 0 ? 0 : 1) ? w.rotation.x : c.rot; });
        back.set(0, 0, -1).applyQuaternion(c.g.quaternion);
        if (lockF) for (let k = 0; k < 2; k++) { w0.set(RL[i] > 0 ? .8 : -.8, .15, 1.45); c.g.localToWorld(w0); smoke.spawn({ x: w0.x, y: w0.y, z: w0.z, vx: back.x * 3 + (rnd() - .5), vy: .5 + rnd() * .5, vz: back.z * 3 + (rnd() - .5), drag: 1.4, life: 1.1 + rnd() * .6, s0: .5, s1: 2.6 + rnd(), c: '#e8ecef', a: .5 }); }
        // wheelspin smoke off the line
        if (race.st === 'race' && t < race.goT + c.react + .9 && t > race.goT + c.react) for (let k = 0; k < 2; k++) { w0.set((k ? 1 : -1) * .82, .2, -1.45); c.g.localToWorld(w0); smoke.spawn({ x: w0.x, y: w0.y, z: w0.z, vx: back.x * 2 + (rnd() - .5), vy: .4, vz: back.z * 2 + (rnd() - .5), drag: 1.6, life: .9, s0: .4, s1: 2, c: '#dfe4e6', a: .35 }); }
        // sparks when the floor scrapes on the straights
        if (STR[i] && c.v > 30 && t > c.spark) {
          if (t < c.spark + .35) { for (let k = 0; k < 3; k++) { w0.set((rnd() - .5) * .8, .05, -2.1); c.g.localToWorld(w0); glow.spawn({ x: w0.x, y: w0.y, z: w0.z, vx: back.x * (6 + rnd() * 6) + (rnd() - .5) * 3, vy: .5 + rnd() * 2, vz: back.z * (6 + rnd() * 6) + (rnd() - .5) * 3, g: 9, life: .25 + rnd() * .2, s0: .32, s1: .1, c: rnd() < .5 ? '#ffd27a' : '#ff9a3c' }); } }
          else c.spark = t + 2 + rnd() * 5;
        }
        if ((c.boost || 0) > t || c.passing) for (let k = 0; k < 2; k++) { w0.set((rnd() - .5) * .5, .45, -2.5); c.g.localToWorld(w0); glow.spawn({ x: w0.x, y: w0.y, z: w0.z, vx: back.x * 4 + (rnd() - .5), vy: .3, vz: back.z * 4 + (rnd() - .5), life: .35, s0: .8, s1: .1, c: rnd() < .5 ? '#c8f53c' : '#ff9a3c', a: .85 }); }
        if (rain && c.v > 8 && rnd() < .7) { w0.set((rnd() - .5) * 1.2, .3, -2.4); c.g.localToWorld(w0); smoke.spawn({ x: w0.x, y: w0.y, z: w0.z, vx: back.x * 2, vy: .6, vz: back.z * 2, drag: 1.2, life: .9, s0: .9, s1: 3.2, c: '#dde3e6', a: .2 }); }
      }
      // pit crew around the stopped car, and a pit-wall camera
      const stopped = cars.find((c) => c.pit && c.pit.ph === 'stop');
      if (stopped) {
        const g = stopped.g, spots = [[1.35, 1.45], [-1.35, 1.45], [1.35, -1.45], [-1.35, -1.45], [0, 3.4]];
        crew.forEach((m, k) => { m.visible = true; w0.set(spots[k][0], 0, spots[k][1]); g.localToWorld(w0); m.position.set(w0.x, 0, w0.z); m.lookAt(g.position.x, 0, g.position.z); if (k < 4) m.position.y = Math.abs(Math.sin(t * 18 + k)) * .04; if (m.userData.disc) m.userData.disc.color.set(t > stopped.pit.t + stopped.pit.dur - .5 ? 0x18c964 : 0xff1a1a); });
        if (!pitCam && !onboard && !reduce && race.st === 'race') { pitCam = { c: stopped }; doWipe(() => { showBug('PIT STOP · CAR ' + stopped.num); }); }
      } else crew.forEach((m) => { m.visible = false; });
      if (pitCam) {
        const c = pitCam.c;
        if (!c.pit || (c.pit.ph === 'out' && t > c.pit.done + 1.2)) { pitCam = null; doWipe(() => { camOv.on = false; showBug(''); }); }
        else { camOv.on = true; camOv.cut = true; camOv.fov = wideNow ? 32 : 48; camOv.pos.copy(c.g.position).addScaledVector(NRM[idxOf(c.s)], -inSign * 7.5).add(cv.set(0, 3.4, 0)).addScaledVector(T[idxOf(c.s)], 7.5); camOv.look.copy(c.g.position).setY(.6); }
      }
      // race over: a slow lap, then back to the grid in finishing order
      if (race.st === 'done' && t > race.endT + 7) { race.order = run; doWipe(() => grid(lastT)); race.st = 'reset'; }
      // onboard camera every so often during the race
      if (race.st === 'race' && !onboard && !pitCam && t > nextOnboard && !reduce) { const c = run[(rnd() * 4) | 0]; doWipe(() => { onboard = { c, until: lastT + 3.8 }; showBug('ONBOARD · CAR ' + c.num + ' · P' + (run.indexOf(c) + 1)); }); nextOnboard = t + 99; }
      if (onboard) {
        if (t > onboard.until) { doWipe(() => { onboard = null; camOv.on = false; showBug(''); nextOnboard = lastT + 12 + rnd() * 8; }); onboard.until = 1e9; }
        camOv.on = true; camOv.cut = true; camOv.fov = wideNow ? 52 : 64;
        camOv.pos.set(0, 1.45, -.9); onboard.c.g.localToWorld(camOv.pos);
        camOv.look.set(0, .9, 9); onboard.c.g.localToWorld(camOv.look);
      }
    });
    return {
      pokeables: () => cars.map((c) => c.g),
      poke: (obj) => { const c = cars.find((q) => q.g === obj); if (!c) return null; if (race.st === 'grid') return 'Wait for the lights!'; c.boost = lastT + 2.6; return 'DRS! Car ' + c.num; },
      cars: cars.map((c) => c.g), cardScale: .72, anchorRate: 16,
      anchor: (ci, v) => v.copy(cars[ci % cars.length].g.position).setY(.7),
      cards: { wide: [[20, 1]], narrow: [[1, 15]] },
      cam: { wide: [[-8, 26, 50], [10, 1, -3]], narrow: [[0, 34, 52], [0, 4, -10]] },
    };
  }

  // soft round shadow for balls
  function blob(r) {
    const m = new THREE.Mesh(new THREE.CircleGeometry(r, 32), new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: .22, depthWrite: false }));
    m.rotation.x = -Math.PI / 2; m.position.y = .02; scene.add(m); return m;
  }

  const cfg = (SCENE === 'rugby' ? rugby : SCENE === 'f1' ? f1 : football)();

  // ---------- floating cards (rounded, bevelled)
  const CW = 4.2, CH = 5.3, CR = .38;
  const shape = new THREE.Shape();
  shape.moveTo(-CW / 2 + CR, -CH / 2); shape.lineTo(CW / 2 - CR, -CH / 2); shape.quadraticCurveTo(CW / 2, -CH / 2, CW / 2, -CH / 2 + CR);
  shape.lineTo(CW / 2, CH / 2 - CR); shape.quadraticCurveTo(CW / 2, CH / 2, CW / 2 - CR, CH / 2); shape.lineTo(-CW / 2 + CR, CH / 2);
  shape.quadraticCurveTo(-CW / 2, CH / 2, -CW / 2, CH / 2 - CR); shape.lineTo(-CW / 2, -CH / 2 + CR); shape.quadraticCurveTo(-CW / 2, -CH / 2, -CW / 2 + CR, -CH / 2);
  const cardGeo = new THREE.ExtrudeGeometry(shape, { depth: .12, bevelEnabled: true, bevelThickness: .05, bevelSize: .05, bevelSegments: 3, curveSegments: 10 });
  cardGeo.translate(0, 0, -.06);
  const fit = (g, txt, max, size, weight = '900') => { let fs = size; g.font = `${weight} ${fs}px "Archivo", sans-serif`; while (g.measureText(txt).width > max && fs > 40) { fs -= 6; g.font = `${weight} ${fs}px "Archivo", sans-serif`; } };
  const leadGeo = new THREE.CylinderGeometry(.035, .035, 1, 6); leadGeo.translate(0, .5, 0);
  const cardObjs = cards.map((c, i) => {
    const face = tex(840, 1060, (g, w, h) => {
      g.fillStyle = '#ffffff'; g.fillRect(0, 0, w, h);
      const top = c.k === 'soon' ? (c.c || '#0a7a40') : '#0a7a40';
      const hg = g.createLinearGradient(0, 0, w, 210); hg.addColorStop(0, c.k === 'soon' ? (c.c2 || '#19c26a') : '#19c26a'); hg.addColorStop(1, top);
      g.fillStyle = hg; g.fillRect(0, 0, w, 210);
      g.fillStyle = '#c8f53c'; g.fillRect(0, 210, w, 18);
      if (c.k === 'soon') {
        g.fillStyle = '#ffffff'; g.font = '900 58px "Archivo", sans-serif'; g.fillText(c.a, 56, 132);
        g.fillStyle = '#c8f53c'; g.beginPath(); g.roundRect(56, 300, 380, 74, 37); g.fill();
        g.fillStyle = '#0b1a12'; g.font = '800 40px "Archivo", sans-serif'; g.fillText('COMING SOON', 84, 351);
        g.fillStyle = '#0b1a12'; fit(g, c.b, w - 112, 150); g.fillText(c.b, 56, 530);
        g.fillStyle = c.c || '#0fa356'; fit(g, c.d, w - 100, 230, 'italic 900'); g.fillText(c.d, 48, 820);
        g.fillStyle = '#66786d'; g.font = '800 40px "Archivo", sans-serif'; g.fillText('FANTASYFORMGUIDE.COM', 60, 930);
      } else {
        g.fillStyle = '#ffffff'; g.font = '900 92px "Archivo", sans-serif'; g.fillText('0' + (i + 1), 56, 140);
        g.font = '800 40px "Archivo", sans-serif'; g.textAlign = 'right'; g.fillText(c.l || 'CAPTAIN PICK', w - 56, 128); g.textAlign = 'left';
        g.fillStyle = '#0b1a12'; const nm = c.n.toUpperCase(); fit(g, nm, w - 112, 150); g.fillText(nm, 56, 420);
        g.fillStyle = '#66786d'; g.font = '700 46px "Archivo", sans-serif'; g.fillText(`${c.t} · ${c.p} · ${c.f}`.toUpperCase(), 56, 495);
        g.fillStyle = '#0fa356'; g.font = 'italic 900 300px "Archivo", sans-serif'; g.fillText(c.v.toFixed(1), 44, 850);
        g.fillStyle = '#66786d'; g.font = '800 40px "Archivo", sans-serif'; g.fillText('PROJECTED POINTS', 60, 930);
      }
      g.fillStyle = '#ff5a1f'; g.fillRect(0, h - 34, w, 34);
    });
    face.repeat.set(1 / CW, 1 / CH); face.offset.set(.5, .5);
    const grp = new THREE.Group();
    const mats = [new THREE.MeshStandardMaterial({ map: face, roughness: .35, transparent: true }), new THREE.MeshStandardMaterial({ color: 0xf1f5f0, roughness: .3, transparent: true })];
    const body = new THREE.Mesh(cardGeo, mats);
    body.castShadow = true; grp.add(body);
    const ring = new THREE.Mesh(new THREE.RingGeometry(1.6, 2.1, 64), new THREE.MeshBasicMaterial({ color: 0xc8f53c, transparent: true, opacity: .75, side: THREE.DoubleSide, depthWrite: false }));
    ring.rotation.x = -Math.PI / 2; scene.add(ring);
    const lead = new THREE.Mesh(leadGeo, new THREE.MeshBasicMaterial({ color: 0xc8f53c, transparent: true, depthWrite: false })); lead.renderOrder = 5; scene.add(lead);
    scene.add(grp);
    return { grp, ring, lead, mats, i, cur: null, a: 1 };
  });

  // ---------- phone lights twinkling in the crowd once the floodlights are on
  if (lightsOn && phoneSpots.length) {
    const n = Math.min(phoneSpots.length, small ? 500 : 1400), pos = new Float32Array(n * 3), sd = new Float32Array(n);
    for (let i = 0; i < n; i++) { const p = phoneSpots[(i * 7919) % phoneSpots.length]; pos.set([p.x, p.y, p.z], i * 3); sd[i] = rnd(); }
    const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.BufferAttribute(pos, 3)); geo.setAttribute('aSeed', new THREE.BufferAttribute(sd, 1));
    const pm = new THREE.ShaderMaterial({ uniforms: { uTime, map: { value: glowTex }, uHype }, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
      vertexShader: 'attribute float aSeed; uniform float uTime; uniform float uHype; varying float vA; void main(){ float k = floor(uTime * 1.6 + aSeed * 9.0); float on = step(0.9 - uHype * 0.25, fract(sin(aSeed * 91.7 + k * 13.1) * 43758.5)); vA = on * (0.55 + 0.45 * sin(uTime * 18.0 + aSeed * 40.0)); vec4 mv = modelViewMatrix * vec4(position, 1.0); gl_PointSize = on * 300.0 * 0.5 / -mv.z; gl_Position = projectionMatrix * mv; }',
      fragmentShader: 'uniform sampler2D map; varying float vA; void main(){ float a = texture2D(map, gl_PointCoord).a * vA; if (a < .01) discard; gl_FragColor = vec4(vec3(0.95, 0.97, 1.0) * 1.6, a); }' });
    const pts = new THREE.Points(geo, pm); pts.frustumCulled = false; scene.add(pts);
  }

  // ---------- post-processing (pmndrs postprocessing + N8AO): soft contact shadows, lens blur, glow, grade, vignette, grain
  let composer = null, aoPass = null, dofPass = null, dof = null;
  const lookNow = new THREE.Vector3();
  if (tier !== 'off') {
    try {
      const PP = await import('postprocessing');
      composer = new PP.EffectComposer(renderer, { frameBufferType: THREE.HalfFloatType, multisampling: tier === 'high' ? 4 : 0 });
      composer.addPass(new PP.RenderPass(scene, camera));
      if (tier === 'high') {
        try {
          const { N8AOPostPass } = await import('n8ao');
          aoPass = new N8AOPostPass(scene, camera, 800, 450);
          Object.assign(aoPass.configuration, { aoRadius: 1.4, distanceFalloff: .5, intensity: 2.2, halfRes: true, aoSamples: 12, denoiseSamples: 4, denoiseRadius: 8, gammaCorrection: false });
          composer.addPass(aoPass);
        } catch (e) { console.warn('ao', e); }
        dof = new PP.DepthOfFieldEffect(camera, { worldFocusDistance: 38, worldFocusRange: 75, bokehScale: 1.1, resolutionScale: .5 });
        dof.target = lookNow;
        dofPass = new PP.EffectPass(camera, dof); composer.addPass(dofPass);
      }
      const bloom = new PP.BloomEffect({ mipmapBlur: true, luminanceThreshold: lightsOn ? .8 : 1.05, luminanceSmoothing: .2, intensity: lightsOn ? 1.3 : .35, radius: .7 });
      const tone = new PP.ToneMappingEffect({ mode: PP.ToneMappingMode.ACES_FILMIC });
      // one small grading pass: contrast and saturation, clamped so dark shadows stay dark
      const grade = new PP.Effect('grade', 'uniform float sat; uniform float con; void mainImage(const in vec4 inputColor, const in vec2 uv, out vec4 outputColor) { vec3 c = clamp(inputColor.rgb, 0.0, 1.0); c = clamp((c - 0.5) * con + 0.5, 0.0, 1.0); float l = dot(c, vec3(0.2126, 0.7152, 0.0722)); outputColor = vec4(clamp(mix(vec3(l), c, sat), 0.0, 1.0), inputColor.a); }',
        { uniforms: new Map([['sat', new THREE.Uniform(night ? 1.05 : rain ? .92 : 1.14)], ['con', new THREE.Uniform(1.1)]]) });
      const vig = new PP.VignetteEffect({ offset: .32, darkness: night ? .55 : .4 });
      const fx = [bloom, tone, grade, vig];
      if (tier === 'low') fx.push(new PP.SMAAEffect());
      else { const grain = new PP.NoiseEffect({ premultiply: true }); grain.blendMode.opacity.value = .16; fx.push(grain); }
      composer.addPass(new PP.EffectPass(camera, ...fx));
      renderer.toneMapping = THREE.NoToneMapping;
    } catch (e) { console.warn('post', e); composer = null; }
  }

  // ---------- layout + camera
  const base = new THREE.Vector3(), look = new THREE.Vector3();
  const aTgt = new THREE.Vector3(), aFrom = new THREE.Vector3(), aTo = new THREE.Vector3(), aProj = new THREE.Vector3(), UPV = new THREE.Vector3(0, 1, 0);
  let wideNow = true, pan = 0, lastF = 0, baseFov = 36, W = 1, H = 1;
  function layout() {
    const r = canvas.getBoundingClientRect(); W = r.width; H = r.height;
    renderer.setSize(W, H, false); if (composer) composer.setSize(W, H, false);
    const wide = W > 900; wideNow = wide;
    camera.aspect = W / H; baseFov = wide ? 36 : 58; camera.fov = baseFov; camera.updateProjectionMatrix();
    const pos = wide ? cfg.cards.wide : cfg.cards.narrow;
    cardObjs.forEach((o) => { const [x, z] = pos[o.i] || [0, 0]; o.x = x; o.z = z; });
    const [b, l] = wide ? cfg.cam.wide : cfg.cam.narrow; base.set(...b); look.set(...l);
  }
  layout(); addEventListener('resize', layout);

  // ---------- taps on the 3D scene (every tap answers back)
  {
    const ray = new THREE.Raycaster(), ndc = new THREE.Vector2(), ground = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0), gp = new THREE.Vector3();
    const ripples = [], ringGeo = new THREE.RingGeometry(.7, 1, 48);
    const ripple = (p) => { const m = new THREE.Mesh(ringGeo, new THREE.MeshBasicMaterial({ color: 0xc8f53c, transparent: true, depthWrite: false, side: THREE.DoubleSide })); m.rotation.x = -Math.PI / 2; m.position.set(p.x, .06, p.z); scene.add(m); ripples.push({ m, t: 0 }); };
    updaters.push((t, dt) => { for (let i = ripples.length - 1; i >= 0; i--) { const r = ripples[i]; r.t += dt; const k = r.t / .8; r.m.scale.setScalar(.5 + k * 3.5); r.m.material.opacity = 1 - k; if (k >= 1) { scene.remove(r.m); r.m.material.dispose(); ripples.splice(i, 1); } } });
    const rootOf = (o, set) => { while (o) { if (set.has(o)) return o; o = o.parent; } return null; };
    const hint = document.createElement('div'); hint.className = 'poke-hint'; hint.setAttribute('aria-hidden', 'true');
    hint.textContent = SCENE === 'f1' ? 'Tap a car for a boost' : SCENE === 'rugby' ? 'Tap the ball carrier or the crowd' : 'Tap the ball, a player or the crowd';
    if (!localStorage.getItem('ffg_poked') && !reduce) { canvas.parentElement.appendChild(hint); setTimeout(() => hint.classList.add('on'), 3500); }
    canvas.addEventListener('pointerdown', (e) => {
      if (replay || camOv.w > .5) return;
      const r = canvas.getBoundingClientRect(); ndc.set((e.clientX - r.left) / r.width * 2 - 1, -(e.clientY - r.top) / r.height * 2 + 1);
      ray.setFromCamera(ndc, camera);
      const pokes = cfg.pokeables ? cfg.pokeables() : [], set = new Set(pokes), stands = new Set(standGroups.map((g) => g.grp));
      const hits = ray.intersectObjects([...pokes, ...standGroups.map((g) => g.grp)], true);
      let what = null, at = null;
      for (const h of hits) {
        const p = rootOf(h.object, set);
        if (p) { what = cfg.poke(p, h.point); at = h.point; if (what) break; continue; }
        const sg = rootOf(h.object, stands);
        if (sg) { const g = standGroups.find((q) => q.grp === sg); roar(3, g.side); if (g.side !== .5) flares(g.side, 3); what = 'Crowd goes wild'; at = h.point; break; }
      }
      if (!what && ray.ray.intersectPlane(ground, gp)) { at = gp; what = cfg.poke && SCENE !== 'f1' ? cfg.poke(null, gp) : null; }
      if (at) { ripple(at); for (let k = 0; k < 12; k++) glow.spawn({ x: at.x, y: at.y + .2, z: at.z, vx: (rnd() - .5) * 5, vy: 2 + rnd() * 3, vz: (rnd() - .5) * 5, g: 9, life: .5, s0: .45, s1: .1, c: k % 2 ? '#c8f53c' : '#ffffff', a: .9 }); }
      if (hint.isConnected) { hint.classList.remove('on'); localStorage.setItem('ffg_poked', '1'); setTimeout(() => hint.remove(), 400); }
      window.dispatchEvent(new CustomEvent('ffg:poke', { detail: { what: what || '', x: e.clientX, y: e.clientY } }));
    });
  }

  let mx = 0, my = 0;
  addEventListener('pointermove', (e) => { mx = e.clientX / innerWidth - .5; my = e.clientY / innerHeight - .5; });

  let visible = true;
  new IntersectionObserver(([e]) => { visible = e.isIntersecting; }).observe(canvas);
  const clock = new THREE.Clock();
  let simT = 0, perfN = 0, perfT = 0, perfStage = 0;
  function frame() {
    const t = clock.getElapsedTime();
    const fdt = Math.min(.1, t - lastF); lastF = t;
    uTime.value = t;
    uHype.value += ((t < hypeUntil ? 1 : 0) - uHype.value) * Math.min(1, fdt * 2.5);

    // live match, or a slowed-down replay of the last few seconds
    if (replay && !replay.started) { replay.started = true; doWipe(() => { replay.live = true; showBug(replay.label); }); }
    if (replay && replay.live) {
      replay.t += fdt * replay.speed; rec.apply(Math.min(replay.t, replay.to)); dispT = replay.t; dispDt = fdt * replay.speed;
      replay.place(camOv.pos, replay.look); camOv.look.copy(replay.look); camOv.on = true; camOv.cut = true;
      if (replay.t >= replay.to && !replay.ending) { replay.ending = true; const r = replay; doWipe(() => { r.done(); replay = null; camOv.on = false; showBug(''); }); }
    } else {
      simT += fdt; sims.forEach((u) => u(simT)); dispT = simT; dispDt = fdt;
    }
    if (director.cur) {
      const c = director.cur;
      if (replay || simT > c.until) endCut(!!replay);
      else if (!c.ending) { c.place(camOv.pos, camOv.look); camOv.on = true; camOv.cut = true; camOv.fov = wideNow ? c.fov[0] : c.fov[1]; }
    }
    matchClock(simT);

    if (cfg.follow && wideNow) { const f = cfg.follow, want = Math.max(f.min, Math.min(f.max, (cfg.ballX() - f.at) * f.k)); pan += (want - pan) * Math.min(1, fdt * .9); }
    camera.position.set(base.x + pan + Math.sin(t * .12) * 2 + mx * 5, base.y + my * -2.5, base.z + Math.cos(t * .12) * 1.5);
    lookNow.set(look.x + pan, look.y, look.z);
    // broadcast camera on top: hard cuts for replays and onboards, a quick push for close-ups
    const wT = camOv.on ? 1 : 0;
    camOv.w = camOv.cut ? wT : camOv.w + (wT - camOv.w) * Math.min(1, fdt * 3.2);
    let fov = baseFov;
    if (camOv.w > .001) { camera.position.lerp(camOv.pos, camOv.w); lookNow.lerp(camOv.look, camOv.w); fov = baseFov + (camOv.fov - baseFov) * camOv.w; }
    if (Math.abs(camera.fov - fov) > .01) { camera.fov = fov; camera.updateProjectionMatrix(); }
    if (wideNow && camOv.w > .001) camera.setViewOffset(W, H, -W * .17 * camOv.w, 0, W, H); else if (camera.view && camera.view.enabled) camera.clearViewOffset();
    camera.lookAt(lookNow);
    const showCards = camOv.w < .5;
    cardObjs.forEach((o) => {
      const bob = Math.sin(t * 1.1 + o.i * 1.7);
      if (cfg.anchor && cfg.anchor(o.i, aTgt)) {
        // tag mode: the card hangs above its player (or car) on a thin line, the ring sits at his feet
        const sc = (cfg.cardScale || .68) * (wideNow ? 1 : 1.25), rate = cfg.anchorRate || 5;
        if (!o.cur) o.cur = aTgt.clone(); else o.cur.lerp(aTgt, Math.min(1, fdt * rate));
        o.grp.scale.setScalar(sc);
        const lift = 1.6 + CH * sc / 2 + o.i * .5 + bob * .1;
        o.grp.position.set(o.cur.x, aTgt.y + lift, o.cur.z);
        o.ring.position.set(aTgt.x, .04, aTgt.z); o.ring.scale.setScalar(.42 + Math.sin(t * 3 + o.i) * .03);
        aFrom.set(aTgt.x, aTgt.y + .35, aTgt.z); aTo.set(o.grp.position.x, o.grp.position.y - CH * sc / 2 + .05, o.grp.position.z);
        const L = aFrom.distanceTo(aTo); o.lead.position.copy(aFrom); o.lead.scale.set(1, L, 1); o.lead.quaternion.setFromUnitVectors(UPV, aTo.sub(aFrom).normalize());
      } else {
        o.grp.position.set(o.x + pan, 5.4 + bob * .35, o.z); o.ring.position.set(o.x + pan, .03, o.z);
        const s = 1 + Math.sin(t * 2 + o.i) * .06; o.ring.scale.set(s, s, s); o.lead.visible = false;
      }
      o.grp.lookAt(camera.position.x, o.grp.position.y, camera.position.z);
      o.grp.rotateY(Math.sin(t * .6 + o.i) * .12);
      // fade a card out while it passes behind the headline text on wide screens
      aProj.copy(o.grp.position).project(camera);
      const want = !showCards ? 0 : wideNow ? Math.max(0, Math.min(1, ((aProj.x + 1) / 2 - .47) / .07)) : 1;
      o.a += (want - o.a) * Math.min(1, fdt * 8);
      const vis = o.a > .02; o.grp.visible = o.ring.visible = vis; if (cfg.anchor) o.lead.visible = vis;
      o.mats[0].opacity = o.mats[1].opacity = o.a; o.lead.material.opacity = o.a * .9; o.ring.material.opacity = o.a * (.5 + Math.sin(t * 2 + o.i) * .25);
    });
    updaters.forEach((u) => u(t, fdt));
    if (bigScreen) bigScreen.update(fdt);
    if (composer) composer.render(fdt); else renderer.render(scene, camera);

    // if this machine struggles, drop the heavy effects, then the resolution
    if (perfStage < 2 && t > 2) {
      perfN++; perfT += fdt;
      if (perfT > 2.5) {
        const fps = perfN / perfT; perfN = 0; perfT = 0;
        if (fps < 44 && perfStage === 0) { perfStage = 1; if (aoPass) aoPass.enabled = false; if (dofPass) dofPass.enabled = false; }
        else if (fps < 30 && perfStage === 1) { perfStage = 2; renderer.setPixelRatio(1); layout(); }
        else perfStage = 2;
      }
    }
  }
  if (Q.has('debug')) window.__s = { scene, THREE, camera, renderer, get composer() { return composer; }, get bigScreen() { return bigScreen; } };
  if (reduce) { frame(); canvas.classList.add('live'); return; }
  // compile every shader off the main thread first (KHR_parallel_shader_compile), then draw the first
  // frames while the canvas is still invisible behind the poster, so the page never freezes on reveal
  try { await renderer.compileAsync(scene, camera); } catch (e) {}
  await new Promise((r) => requestAnimationFrame(r));
  frame(); await new Promise((r) => setTimeout(r, 30)); frame();
  renderer.setAnimationLoop(() => { if (visible && !document.hidden) frame(); });
  requestAnimationFrame(() => canvas.classList.add('live'));
  setupSound();

  // ---------- sound (off until the visitor turns it on): real CC0 recordings (static/audio/CREDITS.txt),
  // played through three.js positional audio so the crowd surrounds a first-person camera and cars pass by
  function setupSound() {
    // share the page's audio engine with the rest of the site, so one unlock covers both (phones are strict about this)
    try { if (window.FFGplay && window.FFGplay.ctx) { const c = window.FFGplay.ctx(); if (c) THREE.AudioContext.setContext(c); } } catch (e) {}
    const wake = () => { try { const c = THREE.AudioContext.getContext(); if (c.state !== 'running') { const r = c.resume(); if (r && r.catch) r.catch(() => {}); } } catch (e) {} };
    const btn = document.createElement('button'); btn.className = 'snd'; btn.type = 'button';
    btn.setAttribute('aria-pressed', 'false');
    btn.innerHTML = '<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path d="M4 9h4l5-4v14l-5-4H4z" fill="currentColor"/><path class="w" d="M16 8.5a5 5 0 0 1 0 7M18.5 6a8.5 8.5 0 0 1 0 12" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/><path class="x" d="M16 9l5 6M21 9l-5 6" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg><span>Sound</span>';
    canvas.parentElement.appendChild(btn);
    let listener = null, ready = null, B = {}, on = false;
    const names = SCENE === 'f1' ? ['f1_loop', 'f1_pass', 'f1_start'] : ['crowd_bed', 'goal_roar', 'sigh', 'whistle', 'kick'];
    const loopIt = (a, buf, off = 0) => { a.setBuffer(buf); a.setLoop(true); a.setLoopStart(.06); a.setLoopEnd(buf.duration - .06); a.offset = off; a.play(); return a; };
    async function start() {
      listener = new THREE.AudioListener(); camera.add(listener); listener.setMasterVolume(0);
      const loader = new THREE.AudioLoader();
      const got = await Promise.all(names.map((n) => loader.loadAsync('/static/audio/' + n + '.mp3?v=1')));
      names.forEach((n, k) => { B[n] = got[k]; });
      if (SCENE !== 'f1') {
        // a quiet bed everywhere, plus a source in every stand so the noise comes from the terraces
        const bed = new THREE.Audio(listener); loopIt(bed, B.crowd_bed); bed.setVolume(small ? .6 : .35);
        standGroups.forEach((s, k) => {
          const a = new THREE.PositionalAudio(listener); a.setRefDistance(14); a.setRolloffFactor(.9); a.setDistanceModel('inverse');
          a.position.set(0, 4, 5); s.grp.add(a); loopIt(a, B.crowd_bed, (k * 5.3) % B.crowd_bed.duration); a.setVolume(.8); s.snd = a;
        });
      } else {
        // every car carries its own engine; the start-line straight gets an occasional full-field pass
        const eng = [];
        (cfg.cars || []).forEach((g, k) => {
          const a = new THREE.PositionalAudio(listener); a.setRefDistance(5); a.setRolloffFactor(1.3); a.setDistanceModel('inverse');
          g.add(a); loopIt(a, B.f1_loop, k * 2.7); a.setVolume(.55); a.setPlaybackRate(.94 + (k % 5) * .04); eng.push(a);
        });
        sfx.engines = (v) => eng.forEach((a) => a.gain.gain.setTargetAtTime(v, listener.context.currentTime, .25));
      }
      listener.gain.gain.setTargetAtTime(small ? 1.15 : .9, listener.context.currentTime, .4);
    }
    const play = (buf, vol = 1, rate = 1, at = null, ref = 12) => {
      if (!on || !buf) return;
      const a = at ? new THREE.PositionalAudio(listener) : new THREE.Audio(listener);
      if (at) { a.setRefDistance(ref); a.position.copy(at); scene.add(a); }
      a.setBuffer(buf); a.setVolume(vol); a.setPlaybackRate(rate); a.play();
      a.source.onended = () => { if (at) scene.remove(a); a.disconnect(); };
    };
    const kp = new THREE.Vector3();
    sfx.roar = (s, side = .5) => {
      if (!on) return;
      play(B.goal_roar, Math.min(1, .45 + s * .1), .96 + Math.random() * .08);
      const st = standGroups.find((g) => g.side === side); if (st) { st.grp.getWorldPosition(kp); play(B.goal_roar, .9, 1, kp.setY(5), 20); }
    };
    sfx.sigh = () => play(B.sigh, .7, .95 + Math.random() * .1);
    sfx.f1start = () => play(B.f1_start, .85);
    sfx.whistle = (n = 1) => { for (let k = 0; k < n; k++) setTimeout(() => play(B.whistle, .55, k === n - 1 ? 1 : 1.04), k * 420); };
    sfx.kick = (p = .5, at) => play(B.kick, .25 + p * .6, .9 + Math.random() * .2, at && at.isVector3 ? kp.copy(at) : null, 8);
    // sound is on unless the visitor has muted it; browsers only allow it to start after their first click, tap or key press
    const pref = () => localStorage.getItem('ffg_sound') !== '0';
    // until the browser lets audio play, the button says so honestly and pulses
    const show = (v) => { const wait = !v && pref() && !armed; btn.setAttribute('aria-pressed', String(v)); btn.classList.toggle('wait', wait); btn.querySelector('span').textContent = v ? 'Sound on' : wait ? 'Tap for sound' : 'Muted'; };
    let armed = false;
    async function setOn(v, tell) {
      on = v; show(v);
      if (tell) { localStorage.setItem('ffg_sound', v ? '1' : '0'); window.dispatchEvent(new CustomEvent('ffg:sound', { detail: v })); }
      if (v) {
        btn.classList.toggle('loading', !ready);
        if (!ready) ready = start().catch((e) => { console.warn('sound', e); });
        await ready; btn.classList.remove('loading');
        if (on && listener) { listener.context.resume().catch(() => {}); listener.gain.gain.setTargetAtTime(small ? 1.15 : .9, listener.context.currentTime, .3); }
      } else if (listener) listener.gain.gain.setTargetAtTime(0, listener.context.currentTime, .15);
    }
    show(false);
    btn.addEventListener('click', () => { wake(); const was = armed; armed = true; unhook(); setOn(was ? !on : true, true); });
    window.addEventListener('ffg:sound', (e) => { if (e.detail) wake(); if (!!e.detail !== on) { unhook(); setOn(!!e.detail, false); } });
    const GEST = ['click', 'keydown', 'touchend'];
    const first = (e) => { if (e.target && e.target.closest && e.target.closest('.snd, .gsnd, .xp-snd')) return; wake(); armed = true; unhook(); if (pref() && !on) setOn(true, false); else show(on); };
    const unhook = () => GEST.forEach((g) => window.removeEventListener(g, first, true));
    GEST.forEach((g) => window.addEventListener(g, first, true));
    // some browsers allow sound straight away (for example after a click on the previous page of the site): start at once if so
    if (pref()) {
      try {
        const ctx = THREE.AudioContext.getContext();
        const go = () => { if (ctx.state === 'running' && !on && !armed) { armed = true; unhook(); setOn(true, false); } };
        go(); ctx.addEventListener('statechange', go); if (ctx.state !== 'running') ctx.resume().then(go).catch(() => {});
      } catch (e) {}
    }
  }
}
