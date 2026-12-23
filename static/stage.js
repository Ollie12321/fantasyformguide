// Fantasy Form Guide: 3D hero scenes (Three.js). data-scene = football | rugby | f1
const canvas = document.getElementById('stage');
if (canvas) init().catch((e) => { console.warn('stage', e); canvas.remove(); });

async function init() {
  const THREE = await import('three');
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
  const sfx = { roar() {}, whistle() {}, kick() {}, tick() {} };
  const roar = (s = 4, side = .5) => { hypeUntil = uTime.value + s; uSide.value = side; sfx.roar(s); };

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
  uNight.value = lightsOn ? 1 : 0;
  const H0 = document.documentElement; H0.classList.remove('tod-day', 'tod-dusk', 'tod-night'); H0.classList.add('tod-' + (night ? 'night' : dusk ? 'dusk' : 'day'));
  if (rain) canvas.parentElement.classList.add('wx-rain');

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
  scene.environmentIntensity = night ? .1 : dusk ? .3 : rain ? .4 : .32;
  const fogCol = night ? 0x0b1526 : dusk ? 0xe8b48c : rain ? 0xaab4b8 : 0xdcebf2;
  scene.fog = new THREE.Fog(fogCol, rain ? 55 : 80, rain ? 165 : 210);

  // ---------- lights
  const hemi = night ? new THREE.HemisphereLight(0x4a5c88, 0x0a140e, .16) : dusk ? new THREE.HemisphereLight(0xffcfa8, 0x3a5a30, .55) : new THREE.HemisphereLight(0xd8f1ff, 0x4a8a3c, rain ? .85 : .62);
  scene.add(hemi);
  const sun = new THREE.DirectionalLight(night ? 0xeef3ff : dusk ? 0xffb27a : 0xfff1d2, night ? 1.25 : dusk ? 2.3 : rain ? 1.1 : 2.35);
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

  // ---------- shared materials
  const concrete = new THREE.MeshStandardMaterial({ color: 0xe9eee9, roughness: .85 });
  const roofMat = new THREE.MeshStandardMaterial({ color: 0xf7f9f6, roughness: .5, metalness: .1 });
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
    ground(rain ? 0x2a8236 : 0x2f8f3d);
    stand(PW + 6, (g) => { g.position.set(0, 0, -(PH / 2 + 4.2)); g.rotation.y = Math.PI; }, .5);
    stand(PH + 4, (g) => { g.position.set(-(PW / 2 + 4.2), 0, 0); g.rotation.y = -Math.PI / 2; }, 1);
    stand(PH + 4, (g) => { g.position.set(PW / 2 + 4.2, 0, 0); g.rotation.y = Math.PI / 2; }, 0);
    board(PW - 4, 0, -(PH / 2 + 1.9), 0);
    board(PH - 6, -(PW / 2 + 2.6), 0, Math.PI / 2);
    board(PH - 6, PW / 2 + 2.6, 0, -Math.PI / 2);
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
  function shirtMats(kit, num) {
    const face = (n) => {
      const t = tex(128, 128, (g, w, h) => {
        g.fillStyle = kit.shirt; g.fillRect(0, 0, w, h);
        if (kit.stripe) { g.fillStyle = kit.stripe; for (let i = 1; i < 7; i += 2) g.fillRect(i * w / 7, 0, w / 7, h); }
        if (kit.band) { g.fillStyle = kit.band; g.fillRect(0, h * .34, w, h * .2); }
        if (n) {
          const fg = kit.num || (lum(kit.shirt) > .45 ? '#13243d' : '#ffffff');
          if (kit.stripe) { g.fillStyle = kit.shirt; g.beginPath(); g.roundRect(w * .2, h * .16, w * .6, h * .66, 10); g.fill(); }
          g.font = '900 70px "Archivo", sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillStyle = fg; g.fillText(String(n), w / 2, h * .52);
        }
      });
      return new THREE.MeshStandardMaterial({ map: t, roughness: .72 });
    };
    const key = kit.shirt + (kit.stripe || '') + (kit.band || '');
    const c = shirtCache[key] || (shirtCache[key] = { side: mc(kit.shirt), front: kit.stripe || kit.band ? face(0) : mc(kit.shirt) });
    return [c.side, c.side, c.side, c.side, c.front, num ? face(num) : c.front];
  }
  const P = (p) => p.v.position;
  const flat = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);
  function player(kit, x, z, team, num) {
    const root = new THREE.Group(), body = new THREE.Group(); root.add(body);
    const add = (geo, c, par, sh) => { const m = new THREE.Mesh(geo, typeof c === 'string' ? mc(c) : c); m.castShadow = sh === 2 || (!!sh && !small); par.add(m); return m; };
    add(PG.torso, shirtMats(kit, num), body, 2).position.y = 1.14;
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
    return { root, body, headG, arms, legs, elbows, knees, v, arrive, pursue, sep, team, yaw: team ? -Math.PI / 2 : Math.PI / 2, ph: rnd() * 6, hy: 0,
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
    p.body.rotation.z += ((p.dive > now ? p.diveS : 0) - p.body.rotation.z) * Math.min(1, dt * 12);
    y += Math.abs(p.body.rotation.z) * .2;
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
    out.ballX = () => bp.x; out.follow = { at: 10, k: .75, min: -26, max: 8 };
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
    rec.track([...all.flatMap(rigParts), ball]);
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
      owner = null; passer = p; passT = now + .3; lastTeam = p.team; p.kick = now; p.force = false; p.spot = null; sfx.kick(Math.min(1, sp / 20), bp.x); spray(6, 2);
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
      owner = null; passer = p; passT = now + .3; lastTeam = p.team; p.kick = now; recv = null; sfx.kick(1, bp.x); spray(10, 3);
      shot = { team: p.team, t: now, done: false, dove: false };
    }
    function dead() { // ball out of play: throw-in, corner or goal kick
      const sx = Math.sign(bp.x) || 1, sz = Math.sign(bp.z) || 1;
      bv.set(0, 0, 0);
      if (Math.abs(bp.z) > HZ + R) {
        const x = cl(bp.x, -HX + 1, HX - 1), z = sz * (HZ - .3), p = near(teams[1 - lastTeam].filter((q) => !q.gk), x, z);
        bp.set(x, R, z); give(p, .9, { x, z }); p.force = true; return;
      }
      const def = sx > 0 ? 1 : 0;
      if (lastTeam === def) { const x = sx * (HX - .5), z = sz * (HZ - .5), p = near(teams[1 - def].filter((q) => !q.gk), x, z); bp.set(x, R, z); give(p, 1, { x, z }); p.force = true; }
      else { const k = teams[def][0], x = sx * (HX - 3); bp.set(x, R, 0); give(k, 1, { x, z: 0 }); k.force = true; }
    }

    sims.push((t) => {
      const dt = Math.min(.05, t - last); last = t; now = t;
      if (goalInfo && !goalInfo.played && now > goalInfo.g + 2.3) { goalInfo.played = true; startReplay(goalInfo); }
      for (const p of all) { chase(p, null); p.cheer = false; p.v.maxSpeed = p.stun > now ? .8 : p.base; }

      if (state === 'goal') {
        const k = now - stT, sc = teams[scorers];
        for (const p of all) p.v.maxSpeed = 3.4;
        if (k < 2.6) {
          setT(scorer, scorer.d * (HX - 3), Math.sign(P(scorer).z || 1) * (HZ - 3)); scorer.v.maxSpeed = 4.6; scorer.cheer = k > .2;
          for (const p of sc) if (p !== scorer && !p.gk) { setT(p, P(scorer).x - p.d * 1.2, P(scorer).z + ((p.i % 5) - 2) * .9); p.cheer = flat(P(p), P(scorer)) < 4; }
          for (const p of teams[1 - scorers]) { const [x, z] = koPos(p); setT(p, x, z); p.v.maxSpeed = 1.8; }
          setT(sc[0], ...koPos(sc[0]));
        } else for (const p of all) setT(p, ...koPos(p));
        if (k > 5.6) kickoff(1 - scorers);
      } else {
        // shape: each side's 4-4-2 slides with the ball, pushes up with it and drops off without it
        for (const tm of [0, 1]) {
          const d = tm ? -1 : 1, att = poss === tm, shift = cl(bp.x * d * .6, -9, 13) + (att ? 4 : -1.5);
          for (const p of teams[tm]) {
            if (p.gk) {
              let kz = cl(bp.z * .22, -1.6, 1.6);
              if (shot && shot.team !== tm && !shot.done && now - shot.t > .16 && Math.abs(bv.x) > .1) {
                const tc = (P(p).x - bp.x) / bv.x;
                if (tc > 0) {
                  kz = cl(bp.z + bv.z * tc, -2.4, 2.4); p.v.maxSpeed = 4.8;
                  const dz = kz - P(p).z;
                  if (!shot.dove && tc < .42 && Math.abs(dz) > .55) { shot.dove = true; p.dive = now + .9; p.diveS = 1.35 * Math.sign(dz * Math.sin(p.yaw) || 1); }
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
            setT(o, o.spot.x - o.d * .45, o.spot.z);
            if (now > o.hold && Math.hypot(me.x - o.spot.x, me.z - o.spot.z) < 1.1) { o.spot = null; if (!pass(o)) o.next = now + .2; }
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

      // ---------- ball
      if (owner) {
        const o = owner;
        if (o.spot) bp.set(o.spot.x, R, o.spot.z);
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
              if (rnd() < .45 && bp.y < 1.8) { give(k, 1.1); k.force = true; }
              else { bv.set(-bv.x * .3, 3.5, (rnd() - .5) * 9); lastTeam = k.team; passer = k; passT = now + .3; }
            }
          }
        }
        if (state === 'play' && !owner) {
          if (Math.abs(bp.x) > HX + R && Math.abs(bp.z) < GW && bp.y < BAR) {
            state = 'goal'; stT = now; scorers = bp.x > 0 ? 0 : 1; roar(6, scorers); flares(scorers); score(scorers, 1); goalInfo = { g: now, s: Math.sign(bp.x), z: bp.z, played: false, hit: false }; scorer = passer && passer.team === scorers && !passer.gk ? passer : teams[scorers][10]; shot = null;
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
      for (const p of all) pose(p, dt, bp, now);
      syncBall();
      rec.capture(now);
    });
    // goal replay: cut to a slow-motion angle behind the goal or low on the touchline
    function startReplay(gi) {
      const behind = rnd() < .6, s = gi.s;
      replay = { t: gi.g - 2.5, to: gi.g + .8, speed: .5, label: 'REPLAY', look: new THREE.Vector3(s * HX, 1, gi.z),
        place(cam, lk) {
          if (behind) { cam.set(s * (HX + 7.5), 2.3, gi.z * .3 + 2.2); camOv.fov = wideNow ? 30 : 48; }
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
    out.ballX = () => bp.x; out.follow = { at: 23, k: 1, min: -44, max: 3 };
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
    car.v.position.set(2, 0, 2); car.passAt = 1.2;
    const ruck = new THREE.Vector3(), pf = new THREE.Vector3(), tryBall = new THREE.Vector3(), teeP = new THREE.Vector3(), kTo = new THREE.Vector3(), hv = new THREE.Vector3();
    const hands = (p) => hv.set(P(p).x + Math.sin(p.yaw) * .28, .78, P(p).z + Math.cos(p.yaw) * .28);
    const nearestN = (list, n, x, z) => list.filter((p) => !p.downT).sort((a, b) => ((P(a).x - x) ** 2 + (P(a).z - z) ** 2) - ((P(b).x - x) ** 2 + (P(b).z - z) ** 2)).slice(0, n);

    sims.push((t) => {
      const dt = Math.min(.05, t - last); last = t; now = t;
      const A = teams[atk], D = teams[1 - atk], d = atk ? -1 : 1;
      busy.clear();
      for (const p of all) {
        chase(p, null); p.cheer = false; p.bind = 0;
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
        if (d * cp.x > HX + .9) { st = 'try'; stT = now; roar(5, atk); flares(atk, 4); sfx.whistle(2); score(atk, 5); car.downT = 1; car.upAt = now + 1.8; tryZ = cp.z; tryBall.set(cp.x + d * .9, BR, cp.z); }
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
        if (now - stT >= pDur) { car = pTo; st = 'run'; car.passAt = now + (rnd() < .25 ? 3 : 1 + rnd() * .9); tackler = null; }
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
          if (rnd() < .15) { atk = 1 - atk; car = nearestN(teams[atk], 1, rx, rz)[0]; car.passAt = now + .9 + rnd(); } // turnover
          else { car = A[8]; car.passAt = now + .3; }
          st = 'pickup'; stT = now;
        } else if (st === 'pickup' && (flat(P(car), ruck) < 1 || now - stT > 3)) { st = 'run'; car.passAt = Math.max(car.passAt, now + .2); }
      } else if (st === 'try') {
        const k = now - stT; busy.add(car);
        // TV close-up on the try scorer
        if (k < 2.5) { camOv.on = true; camOv.cut = false; camOv.pos.set(P(car).x - d * 5.5, 2.1, P(car).z + 4.8); camOv.look.set(P(car).x + d * .4, .55, P(car).z); camOv.fov = wideNow ? 27 : 46; } else camOv.on = false;
        for (const p of A) {
          if (p === car) continue; busy.add(p);
          if (p.i % 2 && k < 2.6) { setT(p, P(car).x - d * 1.8, P(car).z + ((p.i % 5) - 2) * 1.1); p.cheer = flat(P(p), P(car)) < 5; }
          else setT(p, d * (HX - 15), clZ(((p.i * 7) % 15 - 7) * 1.8));
          p.v.maxSpeed = 3.5;
        }
        for (const p of D) { busy.add(p); setT(p, d * (HX + 1.6 + (p.i % 2) * .9), (p.i - 7) * .85); p.v.maxSpeed = 2.2; }
        if (k > 2.8) { st = 'conv'; stT = now; teeP.set(d * (HX - 11), 0, clZ(tryZ * .5, 7)); kicker = A[9]; kicked = false; tee.position.set(teeP.x, .075, teeP.z); tee.visible = true; }
      } else if (st === 'conv') {
        const k = now - stT;
        for (const p of all) busy.add(p);
        A.forEach((p) => { if (p !== kicker) { setT(p, teeP.x - d * (5 + (p.i % 4) * 1.4), clZ(teeP.z + ((p.i % 7) - 3) * 2.4)); p.v.maxSpeed = 2.6; } });
        D.forEach((p) => { setT(p, d * (HX + 1.6 + (p.i % 2) * .9), (p.i - 7) * .85); p.v.maxSpeed = 2.6; });
        if (!kicked) {
          if (k < 3.2) setT(kicker, teeP.x - d * 2.6, teeP.z + .8);
          else { setT(kicker, teeP.x - d * .3, teeP.z + .1); kicker.v.maxSpeed = 3; }
          if ((k > 3.2 && flat(P(kicker), teeP) < .6) || k > 9) {
            kicked = true; kickT = now; kicker.kick = now; good = rnd() < .78; scored2 = false;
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

      // ---------- ball
      const dd = atk ? -1 : 1;
      if (st === 'run') { bp.copy(hands(car)); ball.rotation.set(0, car.yaw - Math.PI / 2, 0); }
      else if (st === 'pass') {
        const s = Math.min(1, (now - stT) / pDur); bp.lerpVectors(pf, hands(pTo), s); bp.y += Math.sin(s * Math.PI) * .5;
        ball.rotation.set(0, pTo.yaw - Math.PI / 2, -s * 9);
      } else if (st === 'tackle' || st === 'ruck' || st === 'pickup') { bp.set(ruck.x - dd * .7, BR, ruck.z); ball.rotation.set(0, Math.PI / 2, 0); }
      else if (st === 'try') { bp.copy(tryBall); ball.rotation.set(0, 0, 0); }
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
      syncBall();
    });
    return out;
  }

  // ======================================================== F1
  function f1() {
    ground(0x3c9a45, 220, 170);
    const pts = [[-36, -15], [-10, -15.5], [18, -15], [35, -11], [44, 0], [38, 12], [22, 15.5], [9, 8], [-4, 13], [-22, 18], [-38, 12], [-46, -1]].map(([x, z]) => new THREE.Vector3(x, 0, z));
    const curve = new THREE.CatmullRomCurve3(pts, true, 'centripetal');
    const N = 600, LEN = curve.getLength(), HALF = 3.6;
    const P = [], T = [], NRM = [];
    for (let i = 0; i <= N; i++) {
      const u = i / N, p = curve.getPointAt(u % 1), t = curve.getTangentAt(u % 1);
      P.push(p); T.push(t); NRM.push(new THREE.Vector3(-t.z, 0, t.x));
    }
    const ribbon = (a, b, y, mat, colorFn) => {
      const pos = [], uv = [], col = [];
      for (let i = 0; i < N; i++) {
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
    startLine.rotation.x = -Math.PI / 2; startLine.rotation.z = Math.atan2(T[su].x, T[su].z) + Math.PI / 2; startLine.position.copy(P[su]).setY(.035); scene.add(startLine);
    // start gantry with five lights
    const gan = new THREE.Group(), dark = new THREE.MeshStandardMaterial({ color: 0x1b2420, roughness: .5 });
    [-HALF - 1.5, HALF + 1.5].forEach((o) => { const p = new THREE.Mesh(new THREE.BoxGeometry(.35, 6, .35), dark); p.position.set(0, 3, o); p.castShadow = true; gan.add(p); });
    const beam = new THREE.Mesh(new THREE.BoxGeometry(.7, .9, HALF * 2 + 3.4), dark); beam.position.y = 6; beam.castShadow = true; gan.add(beam);
    const lights = [];
    for (let k = 0; k < 5; k++) { const lm = new THREE.MeshStandardMaterial({ color: 0x330a0a, emissive: 0xff1a1a, emissiveIntensity: 0 }); const l = new THREE.Mesh(new THREE.CylinderGeometry(.26, .26, .1, 16), lm); l.rotation.z = Math.PI / 2; l.position.set(.4, 6, -2.2 + k * 1.1); gan.add(l); lights.push(lm); }
    gan.position.copy(P[su]); gan.rotation.y = Math.atan2(T[su].x, T[su].z) + Math.PI / 2; scene.add(gan);
    updaters.push((t) => { const k = t % 6, on = k < 3.2 ? Math.min(5, Math.floor(k / .6) + 1) : 0; lights.forEach((m, i) => { m.emissiveIntensity = i < on ? 2.4 : 0; }); });
    // grandstand behind the main straight, with a barrier of LED boards
    fanKits = [['#ff5a1f', '#0fa356', '#2f8fe0'], ['#15201a', '#c8f53c', '#ffffff']];
    stand(62, (g) => { g.position.set(-8, 0, -24.5); g.rotation.y = Math.PI; }, .5);
    // night race: light towers round the circuit
    if (lightsOn) for (let i = 0; i < N; i += 50) {
      const p = P[i].clone().addScaledVector(NRM[i], i % 100 ? HALF + 4 : -HALF - 4);
      const pole = new THREE.Mesh(new THREE.CylinderGeometry(.15, .25, 9, 6), steel); pole.position.copy(p).setY(4.5); scene.add(pole);
      const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex, color: 0xfff1d6, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, fog: false }));
      sp.position.copy(p).setY(9.2); sp.scale.setScalar(3); scene.add(sp);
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
    // low-poly race cars in the site's colours (not any real team)
    const liveries = [[0xff5a1f, 0x0b1a12], [0x0fa356, 0xc8f53c], [0x2f8fe0, 0xffffff], [0x15201a, 0xff5a1f]];
    const tyre = new THREE.MeshStandardMaterial({ color: 0x151515, roughness: .8 });
    const cars = liveries.map(([body, accent], k) => {
      const g = new THREE.Group(), bm = new THREE.MeshStandardMaterial({ color: body, roughness: .35, metalness: .2 }), am = new THREE.MeshStandardMaterial({ color: accent, roughness: .4 });
      const add = (geo, mat, x, y, z) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.castShadow = true; g.add(m); return m; };
      add(new THREE.BoxGeometry(1.5, .08, 4.6), dark, 0, .12, 0);
      add(new THREE.BoxGeometry(.62, .42, 2.1), bm, 0, .38, .2);
      add(new THREE.BoxGeometry(.32, .22, 1.5), bm, 0, .3, 1.9);
      add(new THREE.BoxGeometry(1.3, .36, 1.4), bm, 0, .32, -.25);
      add(new THREE.BoxGeometry(.5, .5, 1.4), bm, 0, .55, -1.1);
      add(new THREE.BoxGeometry(.05, .3, 1), am, 0, .9, -1.3);
      add(new THREE.BoxGeometry(.4, .06, .7), dark, 0, .6, .35);
      add(new THREE.SphereGeometry(.15, 12, 10), am, 0, .72, .25);
      const halo = add(new THREE.TorusGeometry(.27, .035, 6, 16, Math.PI), dark, 0, .72, .35); halo.rotation.x = Math.PI / 2;
      add(new THREE.BoxGeometry(1.75, .05, .45), am, 0, .1, 2.45);
      add(new THREE.BoxGeometry(1.2, .32, .3), am, 0, .92, -2.1);
      [-.6, .6].forEach((x) => add(new THREE.BoxGeometry(.05, .6, .5), bm, x, .72, -2.1));
      add(new THREE.BoxGeometry(.3, .1, .05), new THREE.MeshStandardMaterial({ color: 0x400000, emissive: 0xff1a1a, emissiveIntensity: lightsOn || rain ? 7 : 2 }), 0, .55, -2.32);
      const wheels = [];
      [[.8, .36, 1.45, .36, .36], [-.8, .36, 1.45, .36, .36], [.82, .38, -1.45, .39, .46], [-.82, .38, -1.45, .39, .46]].forEach(([x, y, z, r, wd]) => {
        const geo = new THREE.CylinderGeometry(r, r, wd, 20); geo.rotateZ(Math.PI / 2);
        wheels.push(add(geo, tyre, x, y, z));
      });
      g.scale.setScalar(.78); scene.add(g);
      return { g, wheels, u0: k * .07, speed: .13 - k * .0035, lane: [-1.5, .9, -.4, 1.7][k], spark: 1 + rnd() * 3, num: [4, 16, 44, 81][k] };
    });
    const pos = new THREE.Vector3(), ahead = new THREE.Vector3(), nrm = new THREE.Vector3(), w0 = new THREE.Vector3(), back = new THREE.Vector3();
    let lastT = 0, onboard = null, nextOnboard = 9;
    updaters.push((t) => {
      const dt = Math.min(.05, t - lastT); lastT = t;
      cars.forEach((c) => {
        const u = (c.u0 + t * c.speed + 10) % 1, u2 = (u + .003) % 1;
        curve.getPointAt(u, pos); curve.getPointAt(u2, ahead);
        nrm.set(-(ahead.z - pos.z), 0, ahead.x - pos.x).normalize();
        const lane = c.lane + Math.sin(t * .7 + c.u0 * 20) * .5;
        pos.addScaledVector(nrm, lane); ahead.addScaledVector(nrm, lane);
        c.g.position.copy(pos); c.g.lookAt(ahead);
        c.wheels.forEach((w) => { w.rotation.x = t * 75; });
        back.set(0, 0, -1).applyQuaternion(c.g.quaternion);
        // sparks when the floor scrapes on the straights
        const i = Math.floor(u * N), straight = T[i].angleTo(T[(i + 6) % N]) < .04;
        if (straight && t > c.spark) {
          if (t < c.spark + .35) { for (let k = 0; k < 3; k++) { w0.set((rnd() - .5) * .8, .05, -2.1); c.g.localToWorld(w0); glow.spawn({ x: w0.x, y: w0.y, z: w0.z, vx: back.x * (6 + rnd() * 6) + (rnd() - .5) * 3, vy: .5 + rnd() * 2, vz: back.z * (6 + rnd() * 6) + (rnd() - .5) * 3, g: 9, life: .25 + rnd() * .2, s0: .32, s1: .1, c: rnd() < .5 ? '#ffd27a' : '#ff9a3c' }); } }
          else c.spark = t + 2 + rnd() * 4;
        }
        if (rain && rnd() < .7) { w0.set((rnd() - .5) * 1.2, .3, -2.4); c.g.localToWorld(w0); smoke.spawn({ x: w0.x, y: w0.y, z: w0.z, vx: back.x * 2, vy: .6, vz: back.z * 2, drag: 1.2, life: .9, s0: .9, s1: 3.2, c: '#dde3e6', a: .2 }); }
      });
      // onboard camera every so often
      if (!onboard && t > nextOnboard && !reduce) { const c = cars[(rnd() * 3) | 0]; doWipe(() => { onboard = { c, until: t + 3.6 }; showBug('ONBOARD · CAR ' + c.num); }); nextOnboard = t + 99; }
      if (onboard) {
        if (t > onboard.until) { doWipe(() => { onboard = null; camOv.on = false; showBug(''); nextOnboard = t + 14 + rnd() * 8; }); onboard.until = 1e9; }
        camOv.on = true; camOv.cut = true; camOv.fov = wideNow ? 52 : 64;
        camOv.pos.set(0, 1.45, -.9); onboard.c.g.localToWorld(camOv.pos);
        camOv.look.set(0, .9, 9); onboard.c.g.localToWorld(camOv.look);
      }
    });
    return {
      cars: cars.map((c) => c.g),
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
        g.font = '800 40px "Archivo", sans-serif'; g.textAlign = 'right'; g.fillText('CAPTAIN PICK', w - 56, 128); g.textAlign = 'left';
        g.fillStyle = '#0b1a12'; const nm = c.n.toUpperCase(); fit(g, nm, w - 112, 150); g.fillText(nm, 56, 420);
        g.fillStyle = '#66786d'; g.font = '700 46px "Archivo", sans-serif'; g.fillText(`${c.t} · ${c.p} · ${c.f}`.toUpperCase(), 56, 495);
        g.fillStyle = '#0fa356'; g.font = 'italic 900 300px "Archivo", sans-serif'; g.fillText(c.v.toFixed(1), 44, 850);
        g.fillStyle = '#66786d'; g.font = '800 40px "Archivo", sans-serif'; g.fillText('PROJECTED POINTS', 60, 930);
      }
      g.fillStyle = '#ff5a1f'; g.fillRect(0, h - 34, w, 34);
    });
    face.repeat.set(1 / CW, 1 / CH); face.offset.set(.5, .5);
    const grp = new THREE.Group();
    const body = new THREE.Mesh(cardGeo, [new THREE.MeshStandardMaterial({ map: face, roughness: .35 }), new THREE.MeshStandardMaterial({ color: 0xf1f5f0, roughness: .3 })]);
    body.castShadow = true; grp.add(body);
    const ring = new THREE.Mesh(new THREE.RingGeometry(1.6, 2.1, 64), new THREE.MeshBasicMaterial({ color: 0xc8f53c, transparent: true, opacity: .75, side: THREE.DoubleSide }));
    ring.rotation.x = -Math.PI / 2; scene.add(ring);
    scene.add(grp);
    return { grp, ring, i };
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
      o.grp.visible = o.ring.visible = showCards;
      o.grp.position.set(o.x + pan, 5.4 + Math.sin(t * 1.1 + o.i * 1.7) * .35, o.z); o.ring.position.set(o.x + pan, .03, o.z);
      o.grp.lookAt(camera.position.x, o.grp.position.y, camera.position.z);
      o.grp.rotateY(Math.sin(t * .6 + o.i) * .12);
      const s = 1 + Math.sin(t * 2 + o.i) * .06; o.ring.scale.set(s, s, s); o.ring.material.opacity = .5 + Math.sin(t * 2 + o.i) * .25;
    });
    updaters.forEach((u) => u(t, fdt));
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
  if (Q.has('debug')) window.__s = { scene, THREE, camera, renderer };
  if (reduce) { frame(); canvas.classList.add('live'); return; }
  renderer.setAnimationLoop(() => { if (visible && !document.hidden) frame(); });
  canvas.classList.add('live');
  setupSound();

  // ---------- sound (off until the visitor turns it on): crowd bed, roars, whistle, ball strikes, engines
  function setupSound() {
    const btn = document.createElement('button'); btn.className = 'snd'; btn.type = 'button';
    btn.setAttribute('aria-label', 'Turn stadium sound on'); btn.setAttribute('aria-pressed', 'false');
    btn.innerHTML = '<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path d="M4 9h4l5-4v14l-5-4H4z" fill="currentColor"/><path class="w" d="M16 8.5a5 5 0 0 1 0 7M18.5 6a8.5 8.5 0 0 1 0 12" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/><path class="x" d="M16 9l5 6M21 9l-5 6" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg><span>Sound</span>';
    canvas.parentElement.appendChild(btn);
    let ac = null, master = null, bed = null, bedHi = null, eng = [], NB = null;
    const noiseBuf = () => {
      const len = ac.sampleRate * 3, b = ac.createBuffer(1, len, ac.sampleRate), d = b.getChannelData(0);
      let b0 = 0, b1 = 0, b2 = 0; for (let i = 0; i < len; i++) { const w = Math.random() * 2 - 1; b0 = .997 * b0 + w * .03; b1 = .985 * b1 + w * .06; b2 = .95 * b2 + w * .12; d[i] = (b0 + b1 + b2 + w * .05) * .9; }
      return b;
    };
    function start() {
      ac = new (window.AudioContext || window.webkitAudioContext)();
      master = ac.createGain(); master.gain.value = 0; master.connect(ac.destination);
      const nb = NB = noiseBuf();
      const src = (rate) => { const s = ac.createBufferSource(); s.buffer = nb; s.loop = true; s.playbackRate.value = rate; s.start(); return s; };
      if (SCENE !== 'f1') {
        // crowd murmur: two bands of filtered noise breathing slowly
        bed = ac.createGain(); bed.gain.value = .5; bed.connect(master);
        const f1n = ac.createBiquadFilter(); f1n.type = 'bandpass'; f1n.frequency.value = 520; f1n.Q.value = .6; src(1).connect(f1n); f1n.connect(bed);
        bedHi = ac.createGain(); bedHi.gain.value = .12; bedHi.connect(master);
        const f2n = ac.createBiquadFilter(); f2n.type = 'bandpass'; f2n.frequency.value = 1500; f2n.Q.value = 1.1; src(.93).connect(f2n); f2n.connect(bedHi);
        const lfo = ac.createOscillator(), lg = ac.createGain(); lfo.frequency.value = .11; lg.gain.value = .12; lfo.connect(lg); lg.connect(bed.gain); lfo.start();
      } else {
        // engines: one detuned saw pair per car, louder as it passes the camera
        bed = ac.createGain(); bed.gain.value = .12; bed.connect(master);
        const lp = ac.createBiquadFilter(); lp.type = 'bandpass'; lp.frequency.value = 900; lp.Q.value = .5; src(1).connect(lp); lp.connect(bed);
        for (let k = 0; k < 4; k++) {
          const g = ac.createGain(); g.gain.value = 0; const f = ac.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 2200; f.connect(g); g.connect(master);
          const o1 = ac.createOscillator(), o2 = ac.createOscillator(); o1.type = o2.type = 'sawtooth'; o1.frequency.value = 300; o2.frequency.value = 304; o1.connect(f); o2.connect(f); o1.start(); o2.start();
          eng.push({ g, o1, o2, last: 1e9 });
        }
        const carObjs = cfg.cars || [];
        updaters.push(() => {
          if (!ac) return;
          carObjs.slice(0, 4).forEach((c, k) => {
            const e = eng[k], d = c.position.distanceTo(camera.position), dv = d - e.last; e.last = d;
            const pitch = 310 + k * 22 - Math.max(-30, Math.min(30, dv * 90));
            e.o1.frequency.setTargetAtTime(pitch, ac.currentTime, .05); e.o2.frequency.setTargetAtTime(pitch * 1.013, ac.currentTime, .05);
            e.g.gain.setTargetAtTime(Math.min(.09, 2.2 / (d * d * .04 + 4)), ac.currentTime, .08);
          });
        });
      }
      master.gain.setTargetAtTime(.55, ac.currentTime, .4);
    }
    const env = (node, peak, a, d) => { const t0 = ac.currentTime; node.gain.cancelScheduledValues(t0); node.gain.setValueAtTime(node.gain.value, t0); node.gain.linearRampToValueAtTime(peak, t0 + a); node.gain.setTargetAtTime(0, t0 + a, d); };
    sfx.roar = (s) => {
      if (!ac || SCENE === 'f1') return;
      const g = ac.createGain(); g.gain.value = 0; g.connect(master);
      const f = ac.createBiquadFilter(); f.type = 'bandpass'; f.Q.value = .5; f.frequency.setValueAtTime(500, ac.currentTime); f.frequency.linearRampToValueAtTime(1100, ac.currentTime + .6); f.connect(g);
      const b = ac.createBufferSource(); b.buffer = NB; b.loop = true; b.playbackRate.value = .9 + Math.random() * .2; b.connect(f); b.start(); b.stop(ac.currentTime + s + 3);
      env(g, Math.min(1.6, .5 + s * .2), .5, s * .35);
    };
    sfx.whistle = (n = 1) => {
      if (!ac || SCENE === 'f1') return;
      for (let k = 0; k < n; k++) {
        const t0 = ac.currentTime + k * .42, o = ac.createOscillator(), g = ac.createGain(), trem = ac.createOscillator(), tg = ac.createGain();
        o.frequency.value = 2750; trem.frequency.value = 32; tg.gain.value = 140; trem.connect(tg); tg.connect(o.frequency);
        g.gain.setValueAtTime(0, t0); g.gain.linearRampToValueAtTime(.07, t0 + .03); g.gain.setValueAtTime(.07, t0 + .3); g.gain.linearRampToValueAtTime(0, t0 + .36);
        o.connect(g); g.connect(master); o.start(t0); trem.start(t0); o.stop(t0 + .4); trem.stop(t0 + .4);
      }
    };
    sfx.kick = (p = .5) => {
      if (!ac) return;
      const t0 = ac.currentTime, o = ac.createOscillator(), g = ac.createGain(); o.frequency.setValueAtTime(150, t0); o.frequency.exponentialRampToValueAtTime(55, t0 + .09);
      g.gain.setValueAtTime(.18 * p + .04, t0); g.gain.exponentialRampToValueAtTime(.001, t0 + .12); o.connect(g); g.connect(master); o.start(t0); o.stop(t0 + .13);
    };
    btn.addEventListener('click', () => {
      const on = btn.getAttribute('aria-pressed') !== 'true';
      btn.setAttribute('aria-pressed', String(on)); btn.setAttribute('aria-label', on ? 'Turn stadium sound off' : 'Turn stadium sound on');
      if (on) { if (!ac) start(); else { ac.resume(); master.gain.setTargetAtTime(.55, ac.currentTime, .3); } }
      else if (ac) master.gain.setTargetAtTime(0, ac.currentTime, .15);
    });
  }
}
