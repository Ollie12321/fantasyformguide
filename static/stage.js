// Fantasy Form Guide: 3D hero scenes (Three.js). data-scene = football | rugby | f1
const canvas = document.getElementById('stage');
if (canvas) init().catch((e) => { console.warn('stage', e); canvas.remove(); });

async function init() {
  const THREE = await import('https://cdn.jsdelivr.net/npm/three@0.170.0/build/three.module.min.js');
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
  const uTime = { value: 0 };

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
      sh.uniforms.uTime = uTime;
      sh.vertexShader = 'attribute float aPhase;\nattribute float aWave;\nuniform float uTime;\n' + sh.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>
        float wv = pow(max(0.0, sin(aWave * 6.2832 * 2.0 - uTime * 1.15)), 16.0);
        float cyc = fract(uTime * (0.32 + aPhase * 0.25) + aPhase * 7.0);
        float jp = step(0.5, fract(aPhase * 13.7)) * (cyc < 0.14 ? sin(cyc / 0.14 * 3.14159) : 0.0);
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
    const bp = ballGeo.attributes.position, colors = [], cen = new THREE.Vector3(), va = new THREE.Vector3();
    for (let f = 0; f < bp.count; f += 3) {
      cen.set(0, 0, 0); for (let k = 0; k < 3; k++) cen.add(va.fromBufferAttribute(bp, f + k)); cen.normalize();
      const c = dirs.some((d) => d.dot(cen) > 0.935) ? 0.06 : 0.96;
      for (let k = 0; k < 9; k++) colors.push(c);
    }
    ballGeo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
    const ball = new THREE.Mesh(ballGeo, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .38 }));
    ball.castShadow = true; scene.add(ball);
    const shadow = blob(.95);
    updaters.push((t) => {
      const b = Math.abs(Math.sin(t * 2.2)), bx = 10 + Math.sin(t * .5) * 3, bz = 1 + Math.cos(t * .5) * 2;
      ball.position.set(bx, .9 + b * 2.6, bz); ball.rotation.x = t * 3; ball.rotation.z = t * 1.7;
      shadow.position.set(bx, .02, bz); const ss = 1 - b * .45; shadow.scale.set(ss, ss, ss); shadow.material.opacity = .26 - b * .14;
    });
    return {
      cards: { wide: [[12, 3], [18.2, -1], [24.4, 3]], narrow: [[-4.25, 5], [0, 4], [4.25, 5]] },
      cam: { wide: [[-3, 15, 38], [9, 3.5, -1]], narrow: [[0, 20, 36], [0, 9, -20]] },
    };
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
    // rugby ball: a conversion kick sailing through the posts
    const ballTex = tex(512, 256, (g, w, h) => {
      g.fillStyle = '#ffffff'; g.fillRect(0, 0, w, h);
      g.fillStyle = '#0fa356'; g.fillRect(w * .18, 0, w * .06, h); g.fillRect(w * .76, 0, w * .06, h);
      g.fillStyle = '#c8f53c'; g.fillRect(w * .24, 0, w * .03, h); g.fillRect(w * .73, 0, w * .03, h);
      g.fillStyle = '#d7dcd8'; for (let i = 0; i < 4; i++) g.fillRect(0, h * (i / 4) - 1, w, 2);
    });
    const ballGeo = new THREE.SphereGeometry(.6, 32, 20); ballGeo.rotateZ(Math.PI / 2); ballGeo.scale(1.55, 1, 1);
    const ball = new THREE.Mesh(ballGeo, new THREE.MeshStandardMaterial({ map: ballTex, roughness: .5 }));
    ball.castShadow = true; scene.add(ball);
    const tee = new THREE.Mesh(new THREE.CylinderGeometry(.18, .32, .3, 12), new THREE.MeshStandardMaterial({ color: 0xff5a1f, roughness: .6 }));
    const A = new THREE.Vector3(12, .62, 5), B = new THREE.Vector3(31, 2.4, -.4);
    tee.position.set(A.x, .15, A.z); tee.castShadow = true; scene.add(tee);
    const shadow = blob(.8);
    const P = 4.2, FLY = 2.6;
    updaters.push((t) => {
      const k = t % P;
      if (k < P - FLY) { ball.position.copy(A); ball.rotation.set(0, .5, -1.15); shadow.position.set(A.x, .02, A.z); shadow.scale.setScalar(1); shadow.material.opacity = .25; return; }
      const s = (k - (P - FLY)) / FLY;
      ball.position.lerpVectors(A, B, s); ball.position.y += 24 * s * (1 - s);
      ball.rotation.set(0, .5, -1.15 - s * 14);
      shadow.position.set(ball.position.x, .02, ball.position.z); const sc = 1 - Math.min(.7, ball.position.y / 12); shadow.scale.setScalar(sc); shadow.material.opacity = .25 * sc;
    });
    return {
      cards: { wide: [[17.5, -4]], narrow: [[0, 2]] },
      cam: { wide: [[-1, 12.5, 33], [12, 4, -2]], narrow: [[0, 22, 40], [0, 9, -20]] },
    };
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
  function layout() {
    const r = canvas.getBoundingClientRect(); const w = r.width, h = r.height;
    renderer.setSize(w, h, false); const wide = w > 900;
    camera.aspect = w / h; camera.fov = wide ? 36 : 58; camera.updateProjectionMatrix();
    const pos = wide ? cfg.cards.wide : cfg.cards.narrow;
    cardObjs.forEach((o) => { const [x, z] = pos[o.i] || [0, 0]; o.x = x; o.z = z; o.ring.position.set(x, .03, z); });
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
    camera.position.set(base.x + Math.sin(t * .12) * 2 + mx * 5, base.y + my * -2.5, base.z + Math.cos(t * .12) * 1.5);
    camera.lookAt(look);
    cardObjs.forEach((o) => {
      o.grp.position.set(o.x, 5.4 + Math.sin(t * 1.1 + o.i * 1.7) * .35, o.z);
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
