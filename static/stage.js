// Fantasy Form Guide: sunlit 3D stadium hero (Three.js)
const canvas = document.getElementById('stage');
if (canvas) init().catch((e) => { console.warn('stage', e); canvas.remove(); });

async function init() {
  const THREE = await import('https://cdn.jsdelivr.net/npm/three@0.170.0/build/three.module.min.js');
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const small = innerWidth <= 900;
  const cards = JSON.parse(canvas.dataset.cards || '[]');
  try { await Promise.all([document.fonts.load('900 100px "Archivo"'), document.fonts.load('italic 900 100px "Archivo"'), document.fonts.load('800 100px "Archivo"')]); } catch (e) {}

  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.08;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  const maxAniso = renderer.capabilities.getMaxAnisotropy();

  const scene = new THREE.Scene();
  scene.fog = new THREE.Fog(0xe2f1f6, 80, 190);
  const camera = new THREE.PerspectiveCamera(36, 1, 0.1, 400);
  const uTime = { value: 0 };

  // ---------- light: a bright Saturday afternoon
  scene.add(new THREE.HemisphereLight(0xdaf2ff, 0x3f7f35, 1.2));
  const sun = new THREE.DirectionalLight(0xfff0d0, 2.8);
  sun.position.set(-34, 52, 30);
  sun.castShadow = true;
  sun.shadow.mapSize.set(small ? 1024 : 2048, small ? 1024 : 2048);
  Object.assign(sun.shadow.camera, { left: -62, right: 62, top: 52, bottom: -52, near: 1, far: 170 });
  sun.shadow.bias = -0.0004; sun.shadow.normalBias = 0.02;
  scene.add(sun);
  const fill = new THREE.DirectionalLight(0xcfe8ff, .45); fill.position.set(40, 20, -30); scene.add(fill);

  const tex = (w, h, draw) => {
    const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d'), w, h);
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = maxAniso; return t;
  };
  const rnd = (() => { let s = 20261223; return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296); })();
  const pick = (arr) => arr[(rnd() * arr.length) | 0];

  // ---------- pitch (105 x 68 m at half scale)
  const PW = 52.5, PH = 34;
  const pitchTex = tex(small ? 2048 : 3072, small ? 1340 : 2010, (g, w, h) => {
    const n = 18;
    for (let i = 0; i < n; i++) { g.fillStyle = i % 2 ? '#46b450' : '#3ca647'; g.fillRect(i * w / n, 0, w / n + 1, h); }
    // soft mowing grain
    for (let k = 0; k < 9000; k++) { g.fillStyle = rnd() < .5 ? 'rgba(255,255,255,.035)' : 'rgba(0,40,0,.04)'; g.fillRect(rnd() * w, rnd() * h, 2 + rnd() * 6, 1 + rnd() * 2); }
    const m = w * .028, s = (w - 2 * m) / 105;
    g.strokeStyle = 'rgba(255,255,255,.95)'; g.lineWidth = w / 300; g.fillStyle = '#fff';
    g.strokeRect(m, m, w - 2 * m, h - 2 * m);
    g.beginPath(); g.moveTo(w / 2, m); g.lineTo(w / 2, h - m); g.stroke();
    g.beginPath(); g.arc(w / 2, h / 2, 9.15 * s, 0, Math.PI * 2); g.stroke();
    g.beginPath(); g.arc(w / 2, h / 2, w / 260, 0, Math.PI * 2); g.fill();
    [m, w - m].forEach((x, k) => {
      const d = k ? -1 : 1;
      g.strokeRect(Math.min(x, x + d * 16.5 * s), h / 2 - 20.16 * s, 16.5 * s, 40.32 * s);
      g.strokeRect(Math.min(x, x + d * 5.5 * s), h / 2 - 9.16 * s, 5.5 * s, 18.32 * s);
      g.beginPath(); g.arc(x + d * 11 * s, h / 2, w / 320, 0, Math.PI * 2); g.fill();
      g.beginPath(); g.arc(x + d * 11 * s, h / 2, 9.15 * s, k ? Math.PI * .705 : -Math.PI * .295, k ? Math.PI * 1.295 : Math.PI * .295); g.stroke();
      [m, h - m].forEach((y, j) => { g.beginPath(); g.arc(x, y, 1 * s, j ? (k ? Math.PI : -Math.PI / 2) : (k ? Math.PI / 2 : 0), j ? (k ? Math.PI * 1.5 : 0) : (k ? Math.PI : Math.PI / 2)); g.stroke(); });
    });
  });
  const pitch = new THREE.Mesh(new THREE.PlaneGeometry(PW + 3, PH + 3), new THREE.MeshStandardMaterial({ map: pitchTex, roughness: .95 }));
  pitch.rotation.x = -Math.PI / 2; pitch.receiveShadow = true; scene.add(pitch);
  const apron = new THREE.Mesh(new THREE.PlaneGeometry(170, 140), new THREE.MeshStandardMaterial({ color: 0x2f8d3c, roughness: 1 }));
  apron.rotation.x = -Math.PI / 2; apron.position.y = -0.02; apron.receiveShadow = true; scene.add(apron);
  const track = new THREE.Mesh(new THREE.PlaneGeometry(PW + 12, PH + 9), new THREE.MeshStandardMaterial({ color: 0x2b8238, roughness: 1 }));
  track.rotation.x = -Math.PI / 2; track.position.y = -0.01; track.receiveShadow = true; scene.add(track);

  // ---------- shared materials
  const concrete = new THREE.MeshStandardMaterial({ color: 0xdfe5df, roughness: .9 });
  const concreteDark = new THREE.MeshStandardMaterial({ color: 0xb9c3bb, roughness: .9 });
  const roofMat = new THREE.MeshStandardMaterial({ color: 0xf8faf8, roughness: .45, metalness: .15 });
  const trim = new THREE.MeshStandardMaterial({ color: 0x0fa356, roughness: .5 });
  const white = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: .3 });

  // crowd material: a per-person bob plus a Mexican wave travelling round the ground (done on the GPU)
  const crowdMat = (stretch, lift) => {
    const m = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: .8 });
    m.onBeforeCompile = (sh) => {
      sh.uniforms.uTime = uTime;
      sh.vertexShader = 'attribute float aPhase;\nattribute float aWave;\nuniform float uTime;\n' + sh.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>
        float wv = pow(max(0.0, sin(aWave * 6.2832 * 2.0 - uTime * 1.15)), 16.0);
        transformed.y *= 1.0 + wv * ${stretch.toFixed(2)};
        transformed.y += wv * ${lift.toFixed(2)} + sin(uTime * 2.4 + aPhase * 6.2832) * 0.022 * (0.5 + aPhase);`);
    };
    m.customProgramCacheKey = () => 'crowd' + stretch + '_' + lift;
    return m;
  };
  const bodyMat = crowdMat(0.45, 0.32), headMat = crowdMat(0.0, 0.32 + 0.55 * 0.45), seatMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: .6 });
  const BODY_H = 0.55;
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
    // stepped terrace
    for (let r = 0; r < ROWS; r++) {
      const hgt = FRONT + r * RISE;
      const step = new THREE.Mesh(new THREE.BoxGeometry(len, hgt, DEPTH), r % 2 ? concrete : concreteDark);
      step.position.set(0, hgt / 2, r * DEPTH + DEPTH / 2); step.receiveShadow = true; step.castShadow = r === ROWS - 1;
      grp.add(step);
    }
    const backZ = ROWS * DEPTH, topY = FRONT + ROWS * RISE;
    const wall = new THREE.Mesh(new THREE.BoxGeometry(len, topY + 3.2, 0.5), concrete); wall.position.set(0, (topY + 3.2) / 2, backZ + .25); wall.castShadow = wall.receiveShadow = true; grp.add(wall);
    const front = new THREE.Mesh(new THREE.BoxGeometry(len, .18, .2), trim); front.position.set(0, FRONT + .05, .05); grp.add(front);
    // cantilevered roof, no pillars in front
    const roof = new THREE.Mesh(new THREE.BoxGeometry(len + 1.5, .35, backZ + 4.5), roofMat);
    roof.position.set(0, topY + 3.4, backZ / 2 - 1.5); roof.rotation.x = -0.07; roof.castShadow = true; grp.add(roof);
    const fascia = new THREE.Mesh(new THREE.BoxGeometry(len + 1.5, .7, .25), trim);
    fascia.position.set(0, topY + 3.55 - .1, -3.75 + .2); fascia.rotation.x = -0.07; grp.add(fascia);

    // seats and spectators
    const perRow = Math.floor(len / GAP), total = perRow * ROWS;
    const seats = new THREE.InstancedMesh(seatGeo, seatMat, total);
    const bodies = new THREE.InstancedMesh(bodyGeo, bodyMat, total);
    const heads = new THREE.InstancedMesh(headGeo, headMat, total);
    const phase = new Float32Array(total), wave = new Float32Array(total);
    let n = 0, s = 0;
    for (let r = 0; r < ROWS; r++) {
      const fy = FRONT + r * RISE, z = r * DEPTH + DEPTH * .55;
      for (let k = 0; k < perRow; k++) {
        const x = -len / 2 + GAP / 2 + k * GAP;
        tmp.position.set(x, fy, z); tmp.rotation.set(0, 0, 0); tmp.scale.set(1, 1, 1); tmp.updateMatrix();
        seats.setMatrixAt(s, tmp.matrix); seats.setColorAt(s, col.set(pick(seatCols))); s++;
        if (rnd() < 0.82) {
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
  const DIST = 4.2;
  stand(PW + 6, (g) => { g.position.set(0, 0, -(PH / 2 + DIST)); g.rotation.y = Math.PI; });
  stand(PH + 4, (g) => { g.position.set(-(PW / 2 + DIST), 0, 0); g.rotation.y = -Math.PI / 2; });
  stand(PH + 4, (g) => { g.position.set(PW / 2 + DIST, 0, 0); g.rotation.y = Math.PI / 2; });
  // camera side left open, TV style

  // ---------- scrolling LED boards
  const ledTex = tex(2048, 128, (g, w, h) => {
    g.fillStyle = '#0b1a12'; g.fillRect(0, 0, w, h);
    const items = [['FANTASY', '#ffffff'], ['FORM', '#c8f53c'], ['GUIDE', '#ffffff'], ['·', '#ff5a1f'], ['PLAY CAPTAIN CLASH', '#ff8a3d'], ['·', '#ff5a1f'], ['GUESS THE PLAYER', '#8fd3ff'], ['·', '#ff5a1f']];
    g.font = '900 72px "Archivo", sans-serif'; g.textBaseline = 'middle';
    let x = 30; while (x < w) { for (const [t, c] of items) { g.fillStyle = c; g.fillText(t, x, h / 2 + 4); x += g.measureText(t).width + 30; } }
  });
  ledTex.wrapS = THREE.RepeatWrapping;
  const boards = [];
  const board = (len, x, z, ry) => {
    const t = ledTex.clone(); t.needsUpdate = true; t.repeat.set(len / 30, 1);
    const m = new THREE.Mesh(new THREE.BoxGeometry(len, .9, .12), [concrete, concrete, concrete, concrete, new THREE.MeshBasicMaterial({ map: t }), concrete]);
    m.position.set(x, .45, z); m.rotation.y = ry; m.castShadow = true; scene.add(m); boards.push(t);
  };
  board(PW - 4, 0, -(PH / 2 + 1.9), 0);
  board(PH - 6, -(PW / 2 + 2.6), 0, Math.PI / 2);
  board(PH - 6, PW / 2 + 2.6, 0, -Math.PI / 2);

  // ---------- floodlight pylons
  const steel = new THREE.MeshStandardMaterial({ color: 0xc3ccc6, metalness: .6, roughness: .35 });
  [[-1, -1], [1, -1], [-1, 1], [1, 1]].forEach(([sx, sz]) => {
    const g = new THREE.Group();
    const mast = new THREE.Mesh(new THREE.CylinderGeometry(.28, .55, 32, 10), steel); mast.position.y = 16; mast.castShadow = true; g.add(mast);
    const head = new THREE.Mesh(new THREE.BoxGeometry(4.6, 2.8, .45), new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0xfff6d8, emissiveIntensity: .45 }));
    head.position.y = 33; g.add(head);
    g.position.set(sx * (PW / 2 + 16), 0, sz * (PH / 2 + 16)); g.lookAt(0, 0, 0); head.rotation.x = .35;
    scene.add(g);
  });

  // ---------- goals and corner flags
  const netMat = new THREE.MeshBasicMaterial({ color: 0xffffff, wireframe: true, transparent: true, opacity: .35 });
  [-1, 1].forEach((d) => {
    const g = new THREE.Group(), w = 3.66, hgt = 1.22;
    [-w / 2, w / 2].forEach((z) => { const p = new THREE.Mesh(new THREE.CylinderGeometry(.07, .07, hgt * 2, 12), white); p.position.set(0, hgt, z); g.add(p); });
    const bar = new THREE.Mesh(new THREE.CylinderGeometry(.07, .07, w, 12), white); bar.rotation.x = Math.PI / 2; bar.position.y = hgt * 2; g.add(bar);
    const net = new THREE.Mesh(new THREE.BoxGeometry(1.4, hgt * 2, w, 3, 6, 10), netMat); net.position.set(d * .7, hgt, 0); g.add(net);
    g.children.forEach((c) => (c.castShadow = true));
    g.position.set(d * (PW / 2 - .1), 0, 0); scene.add(g);
  });
  const flagMat = new THREE.MeshStandardMaterial({ color: 0xffd23f, side: THREE.DoubleSide, roughness: .6 });
  const flags = [];
  [[-1, -1], [1, -1], [-1, 1], [1, 1]].forEach(([sx, sz]) => {
    const g = new THREE.Group();
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(.03, .03, 1.5, 6), white); pole.position.y = .75; g.add(pole);
    const flag = new THREE.Mesh(new THREE.PlaneGeometry(.55, .38, 6, 1), flagMat); flag.position.set(.28, 1.3, 0); g.add(flag); flags.push(flag);
    g.position.set(sx * (PW / 2 - .55), 0, sz * (PH / 2 - .55)); g.children.forEach((c) => (c.castShadow = true)); scene.add(g);
  });
  const flagBase = flags[0] ? flags[0].geometry.attributes.position.array.slice() : null;

  // ---------- football with the classic 12-panel pattern
  const ballGeo = new THREE.IcosahedronGeometry(.9, 4);
  const ico = new THREE.IcosahedronGeometry(1, 0).attributes.position;
  const dirs = []; for (let i = 0; i < ico.count; i++) { const v = new THREE.Vector3().fromBufferAttribute(ico, i).normalize(); if (!dirs.some((d) => d.distanceTo(v) < 1e-3)) dirs.push(v); }
  const bp = ballGeo.attributes.position, colors = [], cen = new THREE.Vector3(), va = new THREE.Vector3();
  for (let f = 0; f < bp.count; f += 3) {
    cen.set(0, 0, 0); for (let k = 0; k < 3; k++) cen.add(va.fromBufferAttribute(bp, f + k)); cen.normalize();
    const dark = dirs.some((d) => d.dot(cen) > 0.935), c = dark ? 0.06 : 0.96;
    for (let k = 0; k < 9; k++) colors.push(c);
  }
  ballGeo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  const ball = new THREE.Mesh(ballGeo, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .38 }));
  ball.castShadow = true; scene.add(ball);
  const ballShadow = new THREE.Mesh(new THREE.CircleGeometry(.95, 32), new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: .22 }));
  ballShadow.rotation.x = -Math.PI / 2; ballShadow.position.y = .02; scene.add(ballShadow);

  // ---------- floating captain cards (rounded, bevelled)
  const CW = 4.2, CH = 5.3, CR = .38;
  const shape = new THREE.Shape();
  shape.moveTo(-CW / 2 + CR, -CH / 2); shape.lineTo(CW / 2 - CR, -CH / 2); shape.quadraticCurveTo(CW / 2, -CH / 2, CW / 2, -CH / 2 + CR);
  shape.lineTo(CW / 2, CH / 2 - CR); shape.quadraticCurveTo(CW / 2, CH / 2, CW / 2 - CR, CH / 2); shape.lineTo(-CW / 2 + CR, CH / 2);
  shape.quadraticCurveTo(-CW / 2, CH / 2, -CW / 2, CH / 2 - CR); shape.lineTo(-CW / 2, -CH / 2 + CR); shape.quadraticCurveTo(-CW / 2, -CH / 2, -CW / 2 + CR, -CH / 2);
  const cardGeo = new THREE.ExtrudeGeometry(shape, { depth: .12, bevelEnabled: true, bevelThickness: .05, bevelSize: .05, bevelSegments: 3, curveSegments: 10 });
  cardGeo.translate(0, 0, -.06);
  const cardObjs = cards.map((c, i) => {
    const face = tex(840, 1060, (g, w, h) => {
      g.fillStyle = '#ffffff'; g.fillRect(0, 0, w, h);
      const hg = g.createLinearGradient(0, 0, w, 210); hg.addColorStop(0, '#19c26a'); hg.addColorStop(1, '#0a7a40');
      g.fillStyle = hg; g.fillRect(0, 0, w, 210);
      g.fillStyle = '#c8f53c'; g.fillRect(0, 210, w, 18);
      g.fillStyle = '#ffffff'; g.font = '900 92px "Archivo", sans-serif'; g.fillText('0' + (i + 1), 56, 140);
      g.font = '800 40px "Archivo", sans-serif'; g.textAlign = 'right'; g.fillText('CAPTAIN PICK', w - 56, 128); g.textAlign = 'left';
      g.fillStyle = '#0b1a12'; let fs = 150; g.font = `900 ${fs}px "Archivo", sans-serif`;
      const nm = c.n.toUpperCase(); while (g.measureText(nm).width > w - 112 && fs > 60) { fs -= 6; g.font = `900 ${fs}px "Archivo", sans-serif`; }
      g.fillText(nm, 56, 420);
      g.fillStyle = '#66786d'; g.font = '700 46px "Archivo", sans-serif'; g.fillText(`${c.t} · ${c.p} · ${c.f}`.toUpperCase(), 56, 495);
      g.fillStyle = '#0fa356'; g.font = 'italic 900 300px "Archivo", sans-serif'; g.fillText(c.v.toFixed(1), 44, 850);
      g.fillStyle = '#66786d'; g.font = '800 40px "Archivo", sans-serif'; g.fillText('PROJECTED POINTS', 60, 930);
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
  let wide = true; const base = new THREE.Vector3(), look = new THREE.Vector3();
  function layout() {
    const r = canvas.getBoundingClientRect(); const w = r.width, h = r.height;
    renderer.setSize(w, h, false); wide = w > 900;
    camera.aspect = w / h; camera.fov = wide ? 36 : 58; camera.updateProjectionMatrix();
    const pos = wide ? [[12, 3], [18.2, -1], [24.4, 3]] : [[-4.25, 5], [0, 4], [4.25, 5]];
    cardObjs.forEach((o) => { const [x, z] = pos[o.i] || [0, 0]; o.x = x; o.z = z; o.ring.position.set(x, .03, z); });
    if (wide) { base.set(-3, 15, 38); look.set(9, 3.5, -1); } else { base.set(0, 20, 36); look.set(0, 9, -20); }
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
    camera.position.set(base.x + Math.sin(t * .12) * 2 + mx * 5, base.y + my * -2.5, base.z + Math.cos(t * .12) * 1.5);
    camera.lookAt(look);
    cardObjs.forEach((o) => {
      o.grp.position.set(o.x, 5.4 + Math.sin(t * 1.1 + o.i * 1.7) * .35, o.z);
      o.grp.lookAt(camera.position.x, o.grp.position.y, camera.position.z);
      o.grp.rotateY(Math.sin(t * .6 + o.i) * .12);
      const s = 1 + Math.sin(t * 2 + o.i) * .06; o.ring.scale.set(s, s, s); o.ring.material.opacity = .5 + Math.sin(t * 2 + o.i) * .25;
    });
    const b = Math.abs(Math.sin(t * 2.2)), bx = 10 + Math.sin(t * .5) * 3, bz = 1 + Math.cos(t * .5) * 2;
    ball.position.set(bx, .9 + b * 2.6, bz); ball.rotation.x = t * 3; ball.rotation.z = t * 1.7;
    ballShadow.position.set(bx, .02, bz); const ss = 1 - b * .45; ballShadow.scale.set(ss, ss, ss); ballShadow.material.opacity = .26 - b * .14;
    boards.forEach((bt) => { bt.offset.x = (t * .04) % 1; });
    if (flagBase) flags.forEach((f, k) => {
      const p = f.geometry.attributes.position;
      for (let v = 0; v < p.count; v++) { const x0 = flagBase[v * 3]; p.array[v * 3 + 2] = Math.sin(t * 5 + x0 * 9 + k) * .06 * (x0 + .28) * 2.2; }
      p.needsUpdate = true;
    });
    renderer.render(scene, camera);
  }
  if (reduce) { frame(); canvas.classList.add('live'); return; }
  renderer.setAnimationLoop(() => { if (visible && !document.hidden) frame(); });
  canvas.classList.add('live');
}
