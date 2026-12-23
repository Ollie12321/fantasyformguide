// Fantasy Form Guide: 3D hero scenes (Three.js). data-scene = football | rugby | f1
const canvas = document.getElementById('stage');
if (canvas) init().catch((e) => { console.warn('stage', e); canvas.remove(); });

async function init() {
  const THREE = await import('three');
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const small = innerWidth <= 900;
  const SCENE = canvas.dataset.scene || 'football';
  const cards = JSON.parse(canvas.dataset.cards || '[]');
  try { await Promise.all([document.fonts.load('900 100px "Archivo"'), document.fonts.load('italic 900 100px "Archivo"'), document.fonts.load('800 100px "Archivo"')]); } catch (e) {}

  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.06;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  const maxAniso = renderer.capabilities.getMaxAnisotropy();

  const scene = new THREE.Scene();
  scene.fog = new THREE.Fog(0xe2f1f6, 80, 200);
  const camera = new THREE.PerspectiveCamera(36, 1, 0.1, 420);
  const updaters = [];
  const uTime = { value: 0 }, uHype = { value: 0 };
  let hypeUntil = -9;
  const roar = (s = 4) => { hypeUntil = uTime.value + s; };

  // ---------- light: a bright afternoon
  scene.add(new THREE.HemisphereLight(0xd8f1ff, 0x4a8a3c, 1.25));
  const sun = new THREE.DirectionalLight(0xfff1d2, 2.6);
  sun.position.set(-34, 48, 26);
  sun.castShadow = true;
  sun.shadow.mapSize.set(small ? 1024 : 2048, small ? 1024 : 2048);
  Object.assign(sun.shadow.camera, { left: -66, right: 66, top: 56, bottom: -56, near: 1, far: 170 });
  sun.shadow.bias = -0.0004; sun.shadow.normalBias = 0.02;
  scene.add(sun);

  const tex = (w, h, draw) => {
    const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d'), w, h);
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = maxAniso; return t;
  };
  let seed = 20261223; const rnd = () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296);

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
  const crowdMat = (stretch, lift) => {
    const m = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: .8 });
    m.onBeforeCompile = (sh) => {
      sh.uniforms.uTime = uTime; sh.uniforms.uHype = uHype;
      sh.vertexShader = 'attribute float aPhase;\nattribute float aWave;\nuniform float uTime;\nuniform float uHype;\n' + sh.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>
        float wv = pow(max(0.0, sin(aWave * 6.2832 * 2.0 - uTime * 1.15)), 16.0);
        float cyc = fract(uTime * (0.32 + aPhase * 0.25 + uHype * 0.9) + aPhase * 7.0);
        float jp = step(0.5 - uHype * 0.46, fract(aPhase * 13.7)) * (cyc < 0.14 + uHype * 0.2 ? sin(cyc / (0.14 + uHype * 0.2) * 3.14159) : 0.0) * (1.0 + uHype * 0.9);
        transformed.y *= 1.0 + wv * ${stretch.toFixed(2)};
        transformed.y += wv * ${lift.toFixed(2)} + jp * 0.34 + sin(uTime * 2.4 + aPhase * 6.2832) * 0.022 * (0.5 + aPhase);`);
    };
    m.customProgramCacheKey = () => 'crowd' + stretch + '_' + lift;
    return m;
  };
  const BODY_H = 0.55;
  const bodyMat = crowdMat(0.45, 0.32), headMat = crowdMat(0.0, 0.32 + BODY_H * 0.45), seatMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: .6 });
  const bodyGeo = new THREE.CylinderGeometry(0.15, 0.2, BODY_H, 7); bodyGeo.translate(0, BODY_H / 2, 0);
  const headGeo = new THREE.IcosahedronGeometry(0.13, 1);
  const seatGeo = new THREE.BoxGeometry(0.46, 0.3, 0.42); seatGeo.translate(0, 0.15, 0);
  const shirts = ['#0fa356', '#0fa356', '#0fa356', '#ffffff', '#ffffff', '#ff5a1f', '#c8f53c', '#1d3557', '#e63946', '#8fd3ff', '#222a26', '#ffd23f', '#0b6b38'];
  const skins = ['#f1c27d', '#e0ac69', '#c68642', '#8d5524', '#ffdbac', '#5c3a21', '#f6d0b1'];
  const seatCols = ['#0e8a4a', '#0e8a4a', '#0e8a4a', '#0c7a41', '#ffffff'];
  const ROWS = small ? 12 : 17, RISE = 0.52, DEPTH = 0.86, FRONT = 1.3, GAP = 0.62;
  const tmp = new THREE.Object3D(), col = new THREE.Color(), wpos = new THREE.Vector3();
  function stand(len, place) {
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
    const phase = new Float32Array(total), wave = new Float32Array(total);
    let n = 0, si = 0;
    for (let r = 0; r < ROWS; r++) {
      const fy = FRONT + r * RISE, z = r * DEPTH + DEPTH * .55;
      for (let k = 0; k < perRow; k++) {
        const x = -len / 2 + GAP / 2 + k * GAP;
        tmp.position.set(x, fy, z); tmp.rotation.set(0, 0, 0); tmp.scale.set(1, 1, 1); tmp.updateMatrix();
        seats.setMatrixAt(si, tmp.matrix); seats.setColorAt(si, col.set(pick(seatCols))); si++;
        if (rnd() < 0.84) {
          const jitter = (rnd() - .5) * .1, sc = .9 + rnd() * .22;
          tmp.position.set(x + jitter, fy + 0.22, z - .02); tmp.rotation.set(0, (rnd() - .5) * .5, 0); tmp.scale.set(1, sc, 1); tmp.updateMatrix();
          bodies.setMatrixAt(n, tmp.matrix); bodies.setColorAt(n, col.set(pick(shirts)));
          tmp.position.set(x + jitter, fy + 0.22 + BODY_H * sc + 0.11, z - .02); tmp.scale.set(1, 1, 1); tmp.updateMatrix();
          heads.setMatrixAt(n, tmp.matrix); heads.setColorAt(n, col.set(pick(skins)));
          wpos.set(x, 0, z); grp.localToWorld(wpos);
          phase[n] = rnd(); wave[n] = (Math.atan2(wpos.z, wpos.x) / (Math.PI * 2) + 1) % 1;
          n++;
        }
      }
    }
    [bodies, heads].forEach((im) => {
      im.count = n;
      im.geometry = im.geometry.clone();
      im.geometry.setAttribute('aPhase', new THREE.InstancedBufferAttribute(phase, 1));
      im.geometry.setAttribute('aWave', new THREE.InstancedBufferAttribute(wave, 1));
      im.receiveShadow = true; grp.add(im);
    });
    seats.receiveShadow = true; grp.add(seats);
    scene.add(grp);
  }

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
      for (let i = 0; i < stripes; i++) { g.fillStyle = i % 2 ? '#43b04d' : '#3aa245'; g.fillRect(i * w / stripes, 0, w / stripes + 1, h); }
      for (let k = 0; k < 8000; k++) { g.fillStyle = rnd() < .5 ? 'rgba(255,255,255,.035)' : 'rgba(0,40,0,.04)'; g.fillRect(rnd() * w, rnd() * h, 2 + rnd() * 6, 1 + rnd() * 2); }
      g.strokeStyle = 'rgba(255,255,255,.95)'; g.fillStyle = '#fff'; g.lineWidth = w / 300;
      drawLines(g, w, h, w / ((PW + 3) * 2));
    });
    const pitch = new THREE.Mesh(new THREE.PlaneGeometry(PW + 3, PH + 3), new THREE.MeshStandardMaterial({ map: pt, roughness: .95 }));
    pitch.rotation.x = -Math.PI / 2; pitch.receiveShadow = true; scene.add(pitch);
    ground(0x2f8f3d);
    stand(PW + 6, (g) => { g.position.set(0, 0, -(PH / 2 + 4.2)); g.rotation.y = Math.PI; });
    stand(PH + 4, (g) => { g.position.set(-(PW / 2 + 4.2), 0, 0); g.rotation.y = -Math.PI / 2; });
    stand(PH + 4, (g) => { g.position.set(PW / 2 + 4.2, 0, 0); g.rotation.y = Math.PI / 2; });
    board(PW - 4, 0, -(PH / 2 + 1.9), 0);
    board(PH - 6, -(PW / 2 + 2.6), 0, Math.PI / 2);
    board(PH - 6, PW / 2 + 2.6, 0, -Math.PI / 2);
    [[-1, -1], [1, -1], [-1, 1], [1, 1]].forEach(([sx, sz]) => {
      const g = new THREE.Group();
      const mast = new THREE.Mesh(new THREE.CylinderGeometry(.3, .55, 30, 8), steel); mast.position.y = 15; mast.castShadow = true; g.add(mast);
      const head = new THREE.Mesh(new THREE.BoxGeometry(4.2, 2.6, .5), new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0xfff6d8, emissiveIntensity: .35 }));
      head.position.y = 31; g.add(head);
      g.position.set(sx * (PW / 2 + 15), 0, sz * (PH / 2 + 15)); g.lookAt(0, 0, 0); head.rotation.x = .35;
      scene.add(g);
    });
  }
  // real-metre helpers for line drawing: s = pixels per metre, margin 3 m
  const line = (g, x1, y1, x2, y2) => { g.beginPath(); g.moveTo(x1, y1); g.lineTo(x2, y2); g.stroke(); };

  // ======================================================== PLAYERS
  // Movement comes from Yuka (game AI library): every player is a Yuka Vehicle with
  // arrive, pursuit and separation steering. The figures are jointed models posed from that velocity.
  // Characters: Kenney "Mini Characters" (CC0), loaded with three.js GLTFLoader and cloned with SkeletonUtils.
  let YUKA = null, CHAR = null;
  if (SCENE !== 'f1') {
    const [y, c] = await Promise.allSettled([
      import('https://cdn.jsdelivr.net/npm/yuka@0.7.8/build/yuka.module.js'),
      (async () => {
        const [{ GLTFLoader }, SU] = await Promise.all([import('three/addons/loaders/GLTFLoader.js'), import('three/addons/utils/SkeletonUtils.js')]);
        const ld = new GLTFLoader(), names = ['a', 'b', 'd', 'e', 'f'];
        const [an, ...ms] = await Promise.all(['anim', ...names.map((n) => 'male-' + n)].map((n) => ld.loadAsync('/static/models/' + n + '.glb')));
        return { clips: Object.fromEntries(an.animations.map((k) => [k.name, k])), models: ms.map((g) => g.scene), clone: SU.clone };
      })(),
    ]);
    if (y.status === 'fulfilled') YUKA = y.value; else console.warn('yuka', y.reason);
    if (c.status === 'fulfilled') CHAR = c.value; else console.warn('models', c.reason);
  }
  // team kit on a character: clothing pixels are recoloured by height on the body (shirt / shorts / socks / boots), skin is kept
  const kitMats = {};
  const kitMat = (base, kit) => {
    const key = kit.shirt + kit.shorts + kit.socks;
    if (kitMats[key]) return kitMats[key];
    const m = base.clone(), u = { uShirt: { value: new THREE.Color(kit.shirt) }, uShorts: { value: new THREE.Color(kit.shorts) }, uSocks: { value: new THREE.Color(kit.socks) }, uBoot: { value: new THREE.Color('#1b1f22') } };
    m.onBeforeCompile = (sh) => {
      Object.assign(sh.uniforms, u);
      sh.vertexShader = 'varying float vKY;\n' + sh.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n vKY = position.y;');
      sh.fragmentShader = 'varying float vKY;\nuniform vec3 uShirt, uShorts, uSocks, uBoot;\n' + sh.fragmentShader.replace('#include <map_fragment>', `#include <map_fragment>
        bool skin = vMapUv.x < 0.5 && vMapUv.y > 0.5 && vMapUv.y < 0.75;
        if (!skin) {
          vec3 k = vKY > 0.168 ? uShirt : (vKY > 0.105 ? uShorts : (vKY > 0.032 ? uSocks : uBoot));
          float l = dot(diffuseColor.rgb, vec3(0.299, 0.587, 0.114));
          diffuseColor.rgb = k * (0.86 + 0.28 * smoothstep(0.0, 0.6, l));
        }`);
    };
    m.customProgramCacheKey = () => 'kit' + key;
    return (kitMats[key] = m);
  };
  const CS = 2.35;
  // live scorebug in the corner of the hero
  const SB = { names: SCENE === 'rugby' ? ['GRN', 'NVY'] : ['GRN', 'ORA'], cols: SCENE === 'rugby' ? ['#0fa356', '#1d3557'] : ['#0fa356', '#ff5a1f'], s: [0, 0], len: SCENE === 'rugby' ? 80 : 90, min: -1, el: null };
  if (YUKA && SCENE !== 'f1') {
    const el = document.createElement('div'); el.className = 'scorebug'; el.setAttribute('aria-hidden', 'true');
    el.innerHTML = `<span class="sb-live">Live sim</span><span class="sb-t"><i style="background:${SB.cols[0]}"></i>${SB.names[0]}</span><b class="sb-s">0</b><b class="sb-s">0</b><span class="sb-t">${SB.names[1]}<i style="background:${SB.cols[1]}"></i></span><span class="sb-c">0'</span>`;
    canvas.parentElement.appendChild(el); SB.el = el;
  }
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
    fore: new THREE.BoxGeometry(.11, .36, .11).translate(0, -.38, 0),
    thigh: new THREE.BoxGeometry(.19, .36, .2).translate(0, -.16, 0),
    shin: new THREE.BoxGeometry(.15, .46, .15).translate(0, -.55, 0),
    boot: new THREE.BoxGeometry(.16, .1, .3).translate(0, -.8, .06),
  };
  const hairs = ['#2b1d12', '#4a3020', '#111111', '#7a5230', '#d9b26a', '#1a1a1a', '#5a3a22'];
  const P = (p) => p.v.position;
  const flat = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);
  function player(kit, x, z, team) {
    const root = new THREE.Group(), body = new THREE.Group(); root.add(body);
    let mixer = null, acts = null, arms = [], legs = [];
    if (CHAR) {
      const m = CHAR.clone(CHAR.models[(rnd() * CHAR.models.length) | 0]);
      m.traverse((o) => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; if (/body/.test(o.name)) o.material = kitMat(o.material, kit); } });
      m.scale.setScalar(CS); body.add(m); scene.add(root);
      mixer = new THREE.AnimationMixer(m); acts = {};
      for (const [n, c] of Object.entries(CHAR.clips)) { const a = mixer.clipAction(c); if (/kick|interact|pick-up/.test(n)) { a.setLoop(THREE.LoopOnce); a.clampWhenFinished = true; } acts[n] = a; }
      acts.idle.play(); acts.idle.time = rnd() * 2;
    } else {
    const add = (geo, c, par, sh) => { const m = new THREE.Mesh(geo, mc(c)); m.castShadow = sh === 2 || (!!sh && !small); par.add(m); return m; };
    add(PG.torso, kit.shirt, body, 2).position.y = 1.14;
    add(PG.pelvis, kit.shorts, body).position.y = .86;
    add(PG.head, kit.skin, body, 1).position.y = 1.62;
    add(PG.hair, kit.hair, body).position.set(0, 1.635, -.012);
    const limb = (px, py) => { const g = new THREE.Group(); g.position.set(px, py, 0); body.add(g); return g; };
    const arms0 = [-.32, .32].map((px) => { const g = limb(px, 1.4); add(PG.sleeve, kit.shirt, g); add(PG.fore, kit.skin, g); return g; });
    const legs0 = [-.12, .12].map((px) => { const g = limb(px, .84); add(PG.thigh, kit.shorts, g, 1); add(PG.shin, kit.socks, g, 1); add(PG.boot, '#15191a', g); return g; });
    arms.push(...arms0); legs.push(...legs0);
    root.scale.setScalar(PS); scene.add(root);
    }
    const v = new YUKA.Vehicle();
    v.position.set(x, 0, z); v.maxSpeed = 4.3; v.maxForce = 26; v.updateOrientation = false; v.boundingRadius = .45;
    v.updateNeighborhood = true; v.neighborhoodRadius = 1.5;
    const arrive = new YUKA.ArriveBehavior(new YUKA.Vector3(x, 0, z), .5, .12);
    const sep = new YUKA.SeparationBehavior(); sep.weight = 1.5;
    const pursue = new YUKA.PursuitBehavior(null, .45); pursue.active = false;
    v.steering.add(arrive); v.steering.add(sep); v.steering.add(pursue);
    em.add(v);
    return { root, body, arms, legs, mixer, acts, cur: 'idle', v, arrive, pursue, sep, team, yaw: team ? -Math.PI / 2 : Math.PI / 2, ph: rnd() * 6,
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
    if (p.mixer) { poseModel(p, dt, sp, now); return; }
    const amp = p.down > .05 ? 0 : Math.min(1, sp / 3.6) * .9, s = Math.sin(p.ph);
    p.legs[0].rotation.x = s * amp; p.legs[1].rotation.x = -s * amp;
    p.arms[0].rotation.x = -s * amp * .8; p.arms[1].rotation.x = s * amp * .8;
    p.arms[0].rotation.z = -.08; p.arms[1].rotation.z = .08;
    const k = now - p.kick; if (k >= 0 && k < .35) p.legs[1].rotation.x = -1.5 * Math.sin(k / .35 * Math.PI);
    const th = now - p.throwT; if (th >= 0 && th < .3) { p.arms[0].rotation.x = p.arms[1].rotation.x = -1.3 * Math.sin(th / .3 * Math.PI); }
    let y = Math.abs(Math.sin(p.ph)) * .06 * amp;
    if (p.cheer) {
      y = Math.abs(Math.sin(now * 7 + p.ph)) * .42;
      p.arms[0].rotation.x = p.arms[1].rotation.x = -2.8 + Math.sin(now * 9 + p.ph) * .25; p.arms[0].rotation.z = -.35; p.arms[1].rotation.z = .35;
    }
    p.down += (p.downT - p.down) * Math.min(1, dt * 7);
    p.bindS = (p.bindS || 0) + (p.bind - (p.bindS || 0)) * Math.min(1, dt * 6);
    const bind = p.bindS * (1 - p.down);
    if (bind > .05) { p.arms[0].rotation.x = p.arms[1].rotation.x = -1.5 * bind; }
    p.body.rotation.x = p.down * Math.PI / 2 * .97 + bind * .8;
    p.body.position.y = p.down * .16;
    p.body.rotation.z += ((p.dive > now ? p.diveS : 0) - p.body.rotation.z) * Math.min(1, dt * 12);
    y += Math.abs(p.body.rotation.z) * .2;
    p.root.position.set(P(p).x, y, P(p).z); p.root.rotation.y = p.yaw;
  }

  function play(p, n, fade = .2) {
    if (p.cur === n) return;
    const a = p.acts[n], b = p.acts[p.cur];
    a.reset(); a.enabled = true; a.setEffectiveWeight(1); a.play();
    if (b) a.crossFadeFrom(b, fade, false);
    p.cur = n;
  }
  function poseModel(p, dt, sp, now) {
    const k = now - p.kick, th = now - p.throwT;
    let n = sp < .3 ? 'idle' : sp < 2.7 ? 'walk' : 'sprint';
    if (p.cheer) n = p.i % 3 ? 'jump' : 'emote-yes';
    if (p.bind > .5) n = 'crouch';
    if (k >= 0 && k < .45) n = 'attack-kick-right';
    else if (th >= 0 && th < .4) n = 'interact-right';
    play(p, n, n === 'attack-kick-right' || n === 'interact-right' ? .08 : .22);
    const a = p.acts[p.cur];
    a.timeScale = p.cur === 'walk' ? Math.max(.6, Math.min(1.7, sp / 1.5)) : p.cur === 'sprint' ? Math.max(.85, Math.min(1.5, sp / 4.4)) : p.cur === 'attack-kick-right' ? 1.6 : 1;
    p.mixer.update(dt);
    p.down += (p.downT - p.down) * Math.min(1, dt * 7);
    p.body.rotation.x = p.down * Math.PI / 2 * .96;
    p.body.position.y = p.down * .28;
    p.body.rotation.z += ((p.dive > now ? p.diveS : 0) - p.body.rotation.z) * Math.min(1, dt * 12);
    const y = Math.abs(p.body.rotation.z) * .25;
    p.root.position.set(P(p).x, y, P(p).z); p.root.rotation.y = p.yaw;
  }

  // ======================================================== FOOTBALL
  function football() {
    const PW = 52.5, PH = 34;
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
    const netMat = new THREE.MeshBasicMaterial({ color: 0xffffff, wireframe: true, transparent: true, opacity: .35 });
    [-1, 1].forEach((d) => {
      const g = new THREE.Group(), w = 3.66, hgt = 1.22;
      [-w / 2, w / 2].forEach((z) => { const p = new THREE.Mesh(new THREE.CylinderGeometry(.07, .07, hgt * 2, 12), white); p.position.set(0, hgt, z); g.add(p); });
      const bar = new THREE.Mesh(new THREE.CylinderGeometry(.07, .07, w, 12), white); bar.rotation.x = Math.PI / 2; bar.position.y = hgt * 2; g.add(bar);
      const net = new THREE.Mesh(new THREE.BoxGeometry(1.4, hgt * 2, w, 3, 6, 10), netMat); net.position.set(d * .7, hgt, 0); g.add(net);
      g.children.forEach((c) => (c.castShadow = true));
      g.position.set(d * (PW / 2 - .1), 0, 0); scene.add(g);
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
    const KIT = [{ shirt: '#0fa356', shorts: '#ffffff', socks: '#0fa356' }, { shirt: '#ff5a1f', shorts: '#13243d', socks: '#ff5a1f' }], GKC = ['#ffd23f', '#8fd3ff'];
    const F = [[-24.5, 0], [-17, -11], [-18, -4], [-18, 4], [-17, 11], [-7, -12], [-8, -4], [-8, 4], [-7, 12], [2, -4], [2, 4]];
    const koPos = (p) => (p.i === 10 ? [p.d * -.7, p.d * 1.1] : [p.d * Math.min(p.F[0], -1.8), p.d * p.F[1]]);
    const teams = [0, 1].map((tm) => F.map((f, i) => {
      const kit = { ...KIT[tm], skin: pick(skins), hair: pick(hairs) };
      if (!i) kit.shirt = kit.socks = GKC[tm];
      const p = player(kit, 0, 0, tm);
      Object.assign(p, { d: tm ? -1 : 1, i, F: f, gk: !i }); p.base = i ? 4.2 + rnd() * .5 : 4.4;
      const [x, z] = koPos(p); p.v.position.set(x, 0, z); setT(p, x, z); return p;
    }));
    const all = teams.flat();
    let now = 0, last = 0, owner = null, poss = 0, lastTeam = 0, passer = null, passT = 0, recv = null, recvT = 0, shot = null;
    let state = 'play', stT = 0, scorers = 0, scorer = null, tackleCD = 0;
    const near = (list, x, z, skip) => {
      let b = null, bd = 1e9;
      for (const p of list) { if (p === skip || p.stun > now) continue; const q = (P(p).x - x) ** 2 + (P(p).z - z) ** 2; if (q < bd) { bd = q; b = p; } }
      return b;
    };
    const give = (p, hold, spot) => { owner = p; poss = lastTeam = p.team; p.hold = now + hold; p.next = now + hold + .2 + rnd() * .5; p.spot = spot || null; recv = null; shot = null; };
    const kickoff = (tm) => { bp.set(0, R, 0); bv.set(0, 0, 0); const k = teams[tm][10]; give(k, .6, { x: 0, z: 0 }); k.force = true; state = 'play'; };
    kickoff(0);

    function strike(p, tx, tz, lob) {
      const dx = tx - bp.x, dz = tz - bp.z, dd = Math.hypot(dx, dz) || 1;
      let sp, vy;
      if (lob) { const T = .75 + dd * .022; sp = dd / T * .9; vy = .5 * GRAV * T; } else { sp = .85 * dd + 3.2; vy = .5; }
      bv.set(dx / dd * sp, vy, dz / dd * sp);
      owner = null; passer = p; passT = now + .3; lastTeam = p.team; p.kick = now; p.force = false; p.spot = null;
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
      const miss = rnd() < .2, gz = miss ? (rnd() < .5 ? -1 : 1) * (2.2 + rnd() * 2) : (rnd() - .5) * 3.3, gy = .35 + rnd() * (miss ? 2.6 : 1.8);
      const gx = p.d * (HX + .3), dx = gx - bp.x, dz = gz - bp.z, dd = Math.hypot(dx, dz), sp = 18 + rnd() * 5, T = dd / sp;
      bv.set(dx / dd * sp, (gy - bp.y + .5 * GRAV * T * T) / T, dz / dd * sp);
      owner = null; passer = p; passT = now + .3; lastTeam = p.team; p.kick = now; recv = null;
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

    updaters.push((t) => {
      const dt = Math.min(.05, t - last); last = t; now = t;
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
              else if (dg < 9 || (dg < 17 && rnd() < .5)) shoot(o);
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
        if (bp.y < R) { bp.y = R; bv.y = bv.y < -1.5 ? -bv.y * .45 : 0; }
        if (bp.y <= R + .001) { const f = Math.exp(-.9 * dt); bv.x *= f; bv.z *= f; }
        roll(bv.x, bv.z, dt);
        if (shot && !shot.done) {
          const k = teams[1 - shot.team][0], kx = P(k).x;
          if ((px - kx) * (bp.x - kx) <= 0) {
            shot.done = true;
            if (Math.abs(bp.z - P(k).z) < (k.dive > now ? 1.5 : .9) && bp.y < 2.7 && rnd() < .66) {
              if (rnd() < .45 && bp.y < 1.8) { give(k, 1.1); k.force = true; }
              else { bv.set(-bv.x * .3, 3.5, (rnd() - .5) * 9); lastTeam = k.team; passer = k; passT = now + .3; }
            }
          }
        }
        if (state === 'play' && !owner) {
          if (Math.abs(bp.x) > HX + R && Math.abs(bp.z) < GW && bp.y < BAR) {
            state = 'goal'; stT = now; roar(5); score(bp.x > 0 ? 0 : 1, 1); scorers = bp.x > 0 ? 0 : 1; scorer = passer && passer.team === scorers && !passer.gk ? passer : teams[scorers][10]; shot = null;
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
        if (state === 'goal' && Math.abs(bp.x) > HX + 1.1) { bp.x = Math.sign(bp.x) * (HX + 1.1); bv.x = 0; bv.z *= .5; }
      }
      for (const p of all) pose(p, dt, bp, now);
      syncBall();
    });
    return out;
  }

  // ======================================================== RUGBY
  function rugby() {
    const PW = 60, PH = 35; // 120 x 70 m including in-goal areas, half scale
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
      const p = player({ ...KIT[tm], skin: pick(skins), hair: pick(hairs) }, 0, 0, tm);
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

    updaters.push((t) => {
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
        if (d * cp.x > HX + .9) { st = 'try'; stT = now; roar(4.5); score(atk, 5); car.downT = 1; car.upAt = now + 1.8; tryZ = cp.z; tryBall.set(cp.x + d * .9, BR, cp.z); }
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
          if (good && (now - kickT) / 2.4 > sPost) { A.forEach((p) => { p.cheer = true; }); if (!scored2) { scored2 = true; roar(3); score(atk, 2); } }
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
    stand(62, (g) => { g.position.set(-8, 0, -24.5); g.rotation.y = Math.PI; });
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
      const wheels = [];
      [[.8, .36, 1.45, .36, .36], [-.8, .36, 1.45, .36, .36], [.82, .38, -1.45, .39, .46], [-.82, .38, -1.45, .39, .46]].forEach(([x, y, z, r, wd]) => {
        const geo = new THREE.CylinderGeometry(r, r, wd, 20); geo.rotateZ(Math.PI / 2);
        wheels.push(add(geo, tyre, x, y, z));
      });
      g.scale.setScalar(.78); scene.add(g);
      return { g, wheels, u0: k * .07, speed: .13 - k * .0035, lane: [-1.5, .9, -.4, 1.7][k] };
    });
    const pos = new THREE.Vector3(), ahead = new THREE.Vector3(), nrm = new THREE.Vector3();
    updaters.push((t) => cars.forEach((c) => {
      const u = (c.u0 + t * c.speed + 10) % 1, u2 = (u + .003) % 1;
      curve.getPointAt(u, pos); curve.getPointAt(u2, ahead);
      nrm.set(-(ahead.z - pos.z), 0, ahead.x - pos.x).normalize();
      const lane = c.lane + Math.sin(t * .7 + c.u0 * 20) * .5;
      pos.addScaledVector(nrm, lane); ahead.addScaledVector(nrm, lane);
      c.g.position.copy(pos); c.g.lookAt(ahead);
      c.wheels.forEach((w) => { w.rotation.x = t * 75; });
    }));
    return {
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

  // ---------- layout + camera
  const base = new THREE.Vector3(), look = new THREE.Vector3();
  let wideNow = true, pan = 0, lastF = 0;
  function layout() {
    const r = canvas.getBoundingClientRect(); const w = r.width, h = r.height;
    renderer.setSize(w, h, false); const wide = w > 900; wideNow = wide;
    camera.aspect = w / h; camera.fov = wide ? 36 : 58; camera.updateProjectionMatrix();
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
  function frame() {
    const t = clock.getElapsedTime();
    uTime.value = t;
    uHype.value += ((t < hypeUntil ? 1 : 0) - uHype.value) * Math.min(1, (t - lastF) * 2.5);
    matchClock(t);
    const fdt = Math.min(.1, t - lastF); lastF = t;
    if (cfg.follow && wideNow) { const f = cfg.follow, want = Math.max(f.min, Math.min(f.max, (cfg.ballX() - f.at) * f.k)); pan += (want - pan) * Math.min(1, fdt * .9); }
    camera.position.set(base.x + pan + Math.sin(t * .12) * 2 + mx * 5, base.y + my * -2.5, base.z + Math.cos(t * .12) * 1.5);
    camera.lookAt(look.x + pan, look.y, look.z);
    cardObjs.forEach((o) => {
      o.grp.position.set(o.x + pan, 5.4 + Math.sin(t * 1.1 + o.i * 1.7) * .35, o.z); o.ring.position.set(o.x + pan, .03, o.z);
      o.grp.lookAt(camera.position.x, o.grp.position.y, camera.position.z);
      o.grp.rotateY(Math.sin(t * .6 + o.i) * .12);
      const s = 1 + Math.sin(t * 2 + o.i) * .06; o.ring.scale.set(s, s, s); o.ring.material.opacity = .5 + Math.sin(t * 2 + o.i) * .25;
    });
    updaters.forEach((u) => u(t));
    renderer.render(scene, camera);
  }
  if (reduce) { frame(); canvas.classList.add('live'); return; }
  renderer.setAnimationLoop(() => { if (visible && !document.hidden) frame(); });
  canvas.classList.add('live');
}
