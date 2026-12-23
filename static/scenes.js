// Fantasy Form Guide: 3D page headings (Three.js + addons).
// data-vis = podium | galaxy | skyline | versus | mystery | trophy
const cv = document.getElementById('vis');
if (cv) init().catch((e) => { console.warn('vis', e); cv.remove(); });

async function init() {
  const THREE = await import('three');
  // let the page paint and settle before the 3D starts; the poster image covers the gap
  if (document.readyState !== 'complete') await new Promise((r) => addEventListener('load', r, { once: true }));
  await new Promise((r) => (window.requestIdleCallback ? requestIdleCallback(r, { timeout: 1200 }) : setTimeout(r, 300)));
  const kind = cv.dataset.vis, D = JSON.parse(cv.dataset.d || 'null');
  // clip mode (?clip=1): the scene fills a vertical 9:16 frame for social videos, rendered frame by frame
  const QS = new URLSearchParams(location.search), CLIP = QS.has('clip');
  if (CLIP) {
    document.documentElement.classList.add('clip');
    const ov = document.createElement('div'); ov.className = 'clipov';
    const e = (s) => String(s || '').replace(/[&<>]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c]));
    ov.innerHTML = `<p>${e(QS.get('k') || document.querySelector('.vhead .kicker')?.textContent)}</p><h2>${e(QS.get('h') || document.querySelector('.vhead h1')?.textContent)}</h2><span>fantasyformguide.com</span>`;
    document.body.appendChild(ov);
  }
  const small = innerWidth <= 900, reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
  try { await Promise.all(['900', 'italic 900', '800', '700'].map((w) => document.fonts.load(`${w} 100px "Archivo"`))); } catch (e) {}

  const renderer = new THREE.WebGLRenderer({ canvas: cv, antialias: true, alpha: true, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  const aniso = renderer.capabilities.getMaxAnisotropy();
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(35, 1, .1, 300);

  scene.add(new THREE.HemisphereLight(0xeef8ff, 0xb7cdb0, 1.35));
  const key = new THREE.DirectionalLight(0xfff2da, 2.5);
  key.position.set(-6, 13, 9); key.castShadow = true; key.shadow.mapSize.set(2048, 2048);
  Object.assign(key.shadow.camera, { left: -14, right: 14, top: 14, bottom: -14, near: 1, far: 50 });
  key.shadow.bias = -.0005; key.shadow.normalBias = .02;
  scene.add(key);
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(90, 90), new THREE.ShadowMaterial({ opacity: .15 }));
  floor.rotation.x = -Math.PI / 2; floor.receiveShadow = true; scene.add(floor);

  // ---------- helpers
  let seed = 7; const rnd = () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296);
  const tex = (w, h, draw) => {
    const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d'), w, h);
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = aniso; return t;
  };
  const fit = (g, txt, max, size, weight = '900') => { let fs = size; do { g.font = `${weight} ${fs}px "Archivo", sans-serif`; fs -= 4; } while (g.measureText(txt).width > max && fs > 20); };
  const rr = (g, x, y, w, h, r) => { g.beginPath(); g.roundRect(x, y, w, h, r); };
  // white card with a coloured band, as a camera-facing sprite
  function card({ top = '', title = '', sub = '', big = '', col = '#0fa356', w = 640, h = 330 }, width = 2.6) {
    const t = tex(w, h, (g) => {
      g.shadowColor = 'rgba(11,26,18,.25)'; g.shadowBlur = 24; g.shadowOffsetY = 8;
      g.fillStyle = '#fff'; rr(g, 16, 10, w - 32, h - 36, 34); g.fill(); g.shadowColor = 'transparent';
      g.save(); rr(g, 16, 10, w - 32, h - 36, 34); g.clip();
      g.fillStyle = col; g.fillRect(16, 10, w - 32, 64); g.fillStyle = '#c8f53c'; g.fillRect(16, 74, w - 32, 8); g.restore();
      g.fillStyle = '#fff'; g.font = '800 32px "Archivo", sans-serif'; g.fillText(top.toUpperCase(), 46, 55);
      g.fillStyle = '#0b1a12'; fit(g, title.toUpperCase(), big ? w - 280 : w - 92, 78); g.fillText(title.toUpperCase(), 44, 168);
      g.fillStyle = '#4d6156'; g.font = '700 34px "Archivo", sans-serif'; g.fillText(sub.toUpperCase(), 46, 226);
      if (big) { g.fillStyle = col; g.font = 'italic 900 120px "Archivo", sans-serif'; g.textAlign = 'right'; g.fillText(big, w - 44, 250); g.textAlign = 'left'; }
    });
    const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: t, transparent: true }));
    s.scale.set(width, width * h / w, 1); return s;
  }
  const chip = (txt, col = '#0b1a12', fg = '#fff', width = 1.3) => {
    const t = tex(320, 110, (g, w, h) => { g.fillStyle = col; rr(g, 6, 6, w - 12, h - 12, 50); g.fill(); g.fillStyle = fg; g.textAlign = 'center'; fit(g, txt, w - 50, 50, '900'); g.fillText(txt, w / 2, 72); });
    const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: t, transparent: true })); s.scale.set(width, width * 110 / 320, 1); return s;
  };
  const loadFont = async () => {
    const [{ FontLoader }, { TextGeometry }] = await Promise.all([import('three/addons/loaders/FontLoader.js'), import('three/addons/geometries/TextGeometry.js')]);
    const font = await new FontLoader().loadAsync('https://cdn.jsdelivr.net/npm/three@0.170.0/examples/fonts/helvetiker_bold.typeface.json');
    return (txt, size, depth) => { const g = new TextGeometry(txt, { font, size, depth, curveSegments: 10, bevelEnabled: true, bevelThickness: depth * .18, bevelSize: size * .035, bevelSegments: 4 }); g.center(); return g; };
  };
  const std = (color, o = {}) => new THREE.MeshStandardMaterial({ color, roughness: .5, ...o });
  // a fake light beam: open cone fading to nothing
  const beam = (r, h, color, op = .22) => {
    const m = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, uniforms: { c: { value: new THREE.Color(color) }, o: { value: op } },
      vertexShader: 'varying float vy; void main(){ vy = uv.y; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.); }',
      fragmentShader: 'uniform vec3 c; uniform float o; varying float vy; void main(){ gl_FragColor = vec4(c, o * pow(vy, 1.6)); }' });
    const b = new THREE.Mesh(new THREE.CylinderGeometry(.15, r, h, 40, 1, true), m); b.position.y = h / 2; return b;
  };
  // slim jointed player, same build as the match scenes
  const shirts = {}, mats = {}, mc = (c) => mats[c] || (mats[c] = std(c, { roughness: .7 }));
  function figure(kit, override) {
    const root = new THREE.Group(), body = new THREE.Group(); root.add(body);
    const add = (geo, c, par, y = 0, x = 0, z = 0) => { const m = new THREE.Mesh(geo, override || mc(c)); m.position.set(x, y, z); m.castShadow = true; par.add(m); return m; };
    const torso = add(new THREE.BoxGeometry(.5, .6, .28), kit.shirt, body, 1.14);
    if (!override && (kit.stripe || kit.band)) { const key = kit.shirt + kit.stripe + kit.band, tm = shirts[key] || (shirts[key] = std('#ffffff', { roughness: .7, map: tex(128, 128, (g, w, h) => { g.fillStyle = kit.shirt; g.fillRect(0, 0, w, h); if (kit.stripe) { g.fillStyle = kit.stripe; for (let i = 1; i < 7; i += 2) g.fillRect(i * w / 7, 0, w / 7, h); } if (kit.band) { g.fillStyle = kit.band; g.fillRect(0, h * .34, w, h * .2); } }) })); torso.material = [mc(kit.shirt), mc(kit.shirt), mc(kit.shirt), mc(kit.shirt), tm, tm]; }
    add(new THREE.BoxGeometry(.46, .2, .26), kit.shorts, body, .86);
    add(new THREE.SphereGeometry(.16, 16, 12), kit.skin || '#e0ac69', body, 1.62);
    add(new THREE.SphereGeometry(.17, 16, 8, 0, Math.PI * 2, 0, Math.PI * .5), kit.hair || '#2b1d12', body, 1.635, 0, -.012);
    const limb = (x, y) => { const g = new THREE.Group(); g.position.set(x, y, 0); body.add(g); return g; };
    const arms = [-.32, .32].map((x) => { const g = limb(x, 1.4); add(new THREE.BoxGeometry(.15, .24, .15).translate(0, -.1, 0), kit.sleeve || kit.shirt, g); add(new THREE.BoxGeometry(.11, .36, .11).translate(0, -.38, 0), kit.skin || '#e0ac69', g); return g; });
    const legs = [-.12, .12].map((x) => { const g = limb(x, .84); add(new THREE.BoxGeometry(.19, .36, .2).translate(0, -.16, 0), kit.shorts, g); add(new THREE.BoxGeometry(.15, .46, .15).translate(0, -.55, 0), kit.socks, g); add(new THREE.BoxGeometry(.16, .1, .3).translate(0, -.8, .06), '#15191a', g); return g; });
    return { root, body, arms, legs };
  }
  // one-shot confetti burst (for a pick, a solve or a win)
  const oneShots = [];
  function popConfetti(x, y, z = 0, n = 160) {
    if (reduce) return;
    const im = new THREE.InstancedMesh(new THREE.PlaneGeometry(.1, .17), new THREE.MeshStandardMaterial({ side: THREE.DoubleSide, roughness: .6 }), n);
    const cols = ['#0fa356', '#c8f53c', '#ff5a1f', '#ffffff', '#ffd23f', '#2f8fe0'], c = new THREE.Color(), P = [], o = new THREE.Object3D();
    for (let i = 0; i < n; i++) { const a = rnd() * Math.PI * 2, sp = 1.5 + rnd() * 3.5; P.push({ x, y, z, vx: Math.cos(a) * sp, vy: 2 + rnd() * 4.5, vz: Math.sin(a) * sp * .6, r: rnd() * 6, s: 2 + rnd() * 6 }); im.setColorAt(i, c.set(cols[i % cols.length])); }
    scene.add(im); let age = 0;
    oneShots.push((t, dt) => {
      age += dt;
      P.forEach((p, i) => { p.vy -= 5.5 * dt; const f = Math.exp(-1.4 * dt); p.vx *= f; p.vz *= f; p.vy = Math.max(p.vy, -1.6); p.x += p.vx * dt; p.y = Math.max(.02, p.y + p.vy * dt); p.z += p.vz * dt;
        o.position.set(p.x + Math.sin(age * 3 + p.r) * .05, p.y, p.z); o.rotation.set(age * p.s + p.r, age * p.s * .7, p.r); o.updateMatrix(); im.setMatrixAt(i, o.matrix); });
      im.instanceMatrix.needsUpdate = true;
      if (age > 5) { scene.remove(im); im.dispose(); return false; }
      return true;
    });
  }
  // confetti that keeps falling through a box
  function confetti(n, w, h, d, y0 = 0) {
    const geo = new THREE.PlaneGeometry(.11, .19), im = new THREE.InstancedMesh(geo, new THREE.MeshStandardMaterial({ side: THREE.DoubleSide, roughness: .6 }), n);
    const cols = ['#0fa356', '#c8f53c', '#ff5a1f', '#ffffff', '#ffd23f', '#2f8fe0'], c = new THREE.Color(), P = [], o = new THREE.Object3D();
    for (let i = 0; i < n; i++) { P.push({ x: (rnd() - .5) * w, y: y0 + rnd() * h, z: (rnd() - .5) * d, r: rnd() * 6, s: 1 + rnd() * 3, v: .5 + rnd() * .7, ph: rnd() * 6 }); im.setColorAt(i, c.set(cols[i % cols.length])); }
    scene.add(im);
    return (t, dt) => {
      P.forEach((p, i) => {
        p.y -= p.v * dt; if (p.y < 0) p.y += h;
        o.position.set(p.x + Math.sin(t * 1.3 + p.ph) * .3, y0 + p.y, p.z); o.rotation.set(t * p.s + p.r, t * p.s * .7, p.r); o.updateMatrix(); im.setMatrixAt(i, o.matrix);
      });
      im.instanceMatrix.needsUpdate = true;
    };
  }
  const kits = {
    green: { shirt: '#0fa356', shorts: '#ffffff', socks: '#0fa356' }, orange: { shirt: '#ff5a1f', shorts: '#13243d', socks: '#ff5a1f' },
    blue: { shirt: '#2f8fe0', shorts: '#ffffff', socks: '#2f8fe0' },
  };
  const skins = ['#f1c27d', '#e0ac69', '#c68642', '#8d5524', '#ffdbac'], hairs = ['#2b1d12', '#111111', '#7a5230', '#d9b26a'];
  const tip = document.createElement('div'); tip.className = 'vtip'; cv.parentElement.appendChild(tip);
  const showTip = (html, x, y) => { if (!html) { tip.classList.remove('on'); return; } tip.innerHTML = html; tip.style.left = x + 'px'; tip.style.top = y + 'px'; tip.classList.add('on'); };

  // ======================================================== SCENES
  const SCENES = {
    // captains: the top three on a podium, captain's armband spinning behind
    async podium() {
      const { RoundedBoxGeometry } = await import('three/addons/geometries/RoundedBoxGeometry.js');
      const glyph = await loadFont();
      const H = [1.9, 1.3, .9], X = [0, -2.55, 2.55], trimC = ['#ffd23f', '#cfd8d3', '#e09a5b'], K = [kits.green, kits.orange, kits.blue];
      const figs = [];
      (D || []).slice(0, 3).forEach((p, i) => {
        const b = new THREE.Mesh(new RoundedBoxGeometry(2.3, H[i], 2.3, 4, .12), std('#ffffff', { roughness: .45 }));
        b.position.set(X[i], H[i] / 2, 0); b.castShadow = b.receiveShadow = true; scene.add(b);
        const tr = new THREE.Mesh(new RoundedBoxGeometry(2.34, .12, 2.34, 2, .05), std(trimC[i], { metalness: .5, roughness: .3 })); tr.position.set(X[i], H[i] - .04, 0); scene.add(tr);
        const num = new THREE.Mesh(glyph(String(i + 1), .75, .12), std(i ? '#0b1a12' : '#0fa356')); num.position.set(X[i], H[i] * .48, 1.2); num.castShadow = true; scene.add(num);
        const f = figure({ ...(p.k || K[i]), skin: skins[i + 1], hair: hairs[i] }); f.root.position.set(X[i], H[i], 0); f.root.rotation.y = -X[i] * .08; scene.add(f.root); figs.push(f);
        const c = card({ top: `0${i + 1} · captain pick`, title: p.n, sub: `${p.t} · ${p.p} · ${p.f}`, big: p.v.toFixed(1), col: i ? '#0b1a12' : '#0fa356' }, i ? 2.9 : 3.3);
        c.position.set(X[i], H[i] + 2.85 + (i ? 0 : .3), 0); scene.add(c); f.card = c;
      });
      // captain's armband: lime band with a C
      const HOME = new THREE.Vector3(small ? 0 : 3.9, small ? 6.6 : 5.9, -.6), HS = small ? .5 : .5;
      const arm = new THREE.Group(); arm.position.copy(HOME); arm.scale.setScalar(HS); scene.add(arm);
      const band = new THREE.Mesh(new THREE.CylinderGeometry(1.5, 1.5, .9, 64, 1, true), std('#c8f53c', { side: THREE.DoubleSide, roughness: .4 })); band.castShadow = true; arm.add(band);
      const edge = new THREE.MeshStandardMaterial({ color: '#0b1a12', roughness: .4 });
      [.45, -.45].forEach((y) => { const e = new THREE.Mesh(new THREE.TorusGeometry(1.5, .05, 10, 64), edge); e.rotation.x = Math.PI / 2; e.position.y = y; arm.add(e); });
      const C = new THREE.Mesh(glyph('C', .62, .14), std('#0b1a12')); C.position.z = 1.56; arm.add(C);
      const C2 = C.clone(); C2.position.z = -1.56; C2.rotation.y = Math.PI; arm.add(C2);
      [-2.55, 0, 2.55].forEach((x, i) => { const b = beam(1.6, 9, i === 1 ? '#fff6cf' : '#ffffff', i === 1 ? .32 : .18); b.position.x = x; b.position.y = 4.5; b.rotation.x = Math.PI; scene.add(b); });
      const fall = confetti(small ? 140 : 260, 10, 8, 4, .2);
      // the armband is yours to place: drag it onto a player (or pick one in the table) and it snaps onto his arm
      const hint = chip('DRAG TO CAPTAIN', '#0b1a12', '#c8f53c', 2.1); scene.add(hint);
      let capIdx = -1, capName = '', drag = false, Tn = 0, snapAt = -9, tag = null;
      const ray = new THREE.Raycaster(), m = new THREE.Vector2(), plane = new THREE.Plane(new THREE.Vector3(0, 0, 1), -1.2), hitP = new THREE.Vector3(), dragP = new THREE.Vector3();
      const wp = new THREE.Vector3(), wq = new THREE.Quaternion(), tmp = new THREE.Vector3(), q0 = new THREE.Quaternion();
      const ndc = (e) => { const r = cv.getBoundingClientRect(); m.set((e.clientX - r.left) / r.width * 2 - 1, -(e.clientY - r.top) / r.height * 2 + 1); ray.setFromCamera(m, camera); };
      const onBand = (e) => { ndc(e); return ray.intersectObject(arm, true).length > 0; };
      const setTag = (txt) => { if (tag) { scene.remove(tag); tag = null; } if (txt) { tag = chip(txt, '#c8f53c', '#0b1a12', 2.9); scene.add(tag); } };
      function choose(i, name, burst, from3d) {
        capIdx = i; capName = name || ''; snapAt = Tn; hint.visible = false;
        setTag(i > 2 && name ? 'C · ' + name.toUpperCase() : '');
        if (burst && i <= 2 && i >= 0) { popConfetti(X[i], H[i] + 2, 0, 200); figs[i].cheerUntil = Tn + 2.6; }
        if (from3d) dispatchEvent(new CustomEvent('ffg:captain', { detail: { i, n: name, burst: true, from: '3d' } }));
      }
      cv.addEventListener('pointermove', (e) => {
        if (drag) { ndc(e); if (ray.ray.intersectPlane(plane, hitP)) dragP.copy(hitP); return; }
        cv.style.cursor = onBand(e) ? 'grab' : '';
      });
      cv.addEventListener('pointerdown', (e) => { if (!onBand(e)) return; drag = true; cv.setPointerCapture(e.pointerId); cv.style.cursor = 'grabbing'; ndc(e); if (ray.ray.intersectPlane(plane, hitP)) dragP.copy(hitP); capIdx = -1; setTag(''); e.preventDefault(); });
      // phones: a finger on the armband drags it instead of scrolling the page; a cancelled touch drops it
      cv.addEventListener('touchstart', (e) => { const t = e.touches[0]; if (t && onBand(t)) e.preventDefault(); }, { passive: false });
      cv.addEventListener('pointercancel', () => { if (!drag) return; drag = false; cv.style.cursor = ''; hint.visible = capIdx < 0; });
      cv.addEventListener('pointerup', (e) => {
        if (!drag) return; drag = false; cv.style.cursor = '';
        const r = cv.getBoundingClientRect(); let best = -1, bd = 1e9;
        figs.forEach((f, i) => { tmp.set(X[i], H[i] + 1.2, 0).project(camera); const sx = (tmp.x + 1) / 2 * r.width + r.left, sy = (1 - tmp.y) / 2 * r.height + r.top, d = Math.hypot(sx - e.clientX, sy - e.clientY); if (d < bd) { bd = d; best = i; } });
        if (best >= 0 && bd < Math.max(110, r.width * .09)) choose(best, (D[best] || {}).n, true, true); else { hint.visible = capIdx < 0; }
      });
      addEventListener('ffg:captain', (e) => { const d = e.detail || {}; if (d.from === '3d') return; choose(d.i, d.n, d.burst, false); });
      if (window.__ffgCap) choose(window.__ffgCap.i, window.__ffgCap.n, false, false);
      return {
        cam: { wide: [[-.6, 4.4, 15.5], [-.6, 3, 0]], narrow: [[-.8, 6, 26], [-.8, 3.4, 0]] },
        update(t, dt) {
          Tn = t;
          if (drag) { arm.position.lerp(dragP, .35); arm.scale.lerp(tmp.setScalar(HS * .8), .2); arm.rotation.set(0, t * 4, .25); }
          else if (capIdx >= 0 && capIdx <= 2) {
            // on his left arm, following the arm as it moves
            const f = figs[capIdx], up = f.arms[0]; up.updateWorldMatrix(true, false); up.getWorldPosition(wp); up.getWorldQuaternion(wq);
            wp.add(tmp.set(0, -.12, 0).applyQuaternion(wq));
            const k = Math.min(1, (t - snapAt) * 3.2);
            arm.position.lerp(wp, k < 1 ? .22 : 1); arm.quaternion.slerp(wq, k < 1 ? .2 : 1); arm.scale.lerp(tmp.setScalar(.1), k < 1 ? .2 : 1);
          } else {
            arm.position.lerp(tmp.set(HOME.x, HOME.y + Math.sin(t * 1.2) * .15, HOME.z), .08); arm.scale.lerp(tmp.setScalar(HS), .1);
            q0.setFromEuler(new THREE.Euler(0, t * .6, .25)); arm.quaternion.slerp(q0, .15);
          }
          hint.position.set(HOME.x - .2, HOME.y + 1.05 + Math.sin(t * 2.4) * .06, HOME.z + .4);
          if (tag) tag.position.set(HOME.x - .3, HOME.y + 1.05, HOME.z + .4);
          figs.forEach((f, i) => {
            const cheer = (f.cheerUntil || 0) > t || (capIdx < 0 && i === 0 && (t % 5) < 2.2) || (capIdx === i && (t % 6) < 1.4), k = Math.sin(t * (cheer ? 9 : 5) + i);
            f.arms.forEach((a, j) => { a.rotation.x = cheer ? -2.8 + k * .2 : -1 - Math.abs(k) * .35; a.rotation.z = (j ? 1 : -1) * (cheer ? .35 : .5); });
            f.root.position.y = H[i] + (cheer ? Math.abs(Math.sin(t * 7)) * .35 : 0);
            f.card.position.y = H[i] + 2.85 + (i ? 0 : .3) + Math.sin(t * 1.4 + i) * .08;
          });
          fall(t, dt);
        },
      };
    },

    // projections: every player as a dot by price, projected points and ownership
    async galaxy() {
      const pd = JSON.parse(document.getElementById('pdata')?.textContent || '[]').filter((p) => p.proj > 0);
      const posC = { GK: '#e0a800', DEF: '#2f8fe0', MID: '#0fa356', FWD: '#ff5a1f' };
      const maxP = Math.max(...pd.map((p) => p.proj)), lo = Math.min(...pd.map((p) => p.price)), hi = Math.max(...pd.map((p) => p.price));
      const G = new THREE.Group(); scene.add(G);
      const pos = (p) => new THREE.Vector3(((p.price - lo) / (hi - lo) - .5) * 9, .25 + p.proj / maxP * 5.2, (Math.log10(p.own + .2) / 2 - .35) * 7);
      const im = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1, 2), new THREE.MeshStandardMaterial({ roughness: .25, metalness: .1 }), pd.length);
      const o = new THREE.Object3D(), c = new THREE.Color();
      pd.forEach((p, i) => { o.position.copy(pos(p)); o.scale.setScalar(.07 + p.proj / maxP * .14); o.updateMatrix(); im.setMatrixAt(i, o.matrix); im.setColorAt(i, c.set(posC[p.pos] || '#888')); });
      G.add(im);
      const grid = new THREE.GridHelper(10, 10, 0x9fb7a8, 0xd3e0d6); grid.position.y = .01; G.add(grid);
      const axis = (a, b, txt, at) => {
        const l = new THREE.Line(new THREE.BufferGeometry().setFromPoints([a, b]), new THREE.LineBasicMaterial({ color: 0x0b1a12, transparent: true, opacity: .45 })); G.add(l);
        const s = chip(txt, 'rgba(255,255,255,.92)', '#0b1a12', 1.5); s.position.copy(at); G.add(s);
      };
      axis(new THREE.Vector3(-5, 0, 5), new THREE.Vector3(5, 0, 5), 'PRICE →', new THREE.Vector3(3.8, .35, 5.6));
      axis(new THREE.Vector3(-5, 0, 5), new THREE.Vector3(-5, 5.8, 5), 'POINTS ↑', new THREE.Vector3(-5, 6.3, 5));
      axis(new THREE.Vector3(-5, 0, 5), new THREE.Vector3(-5, 0, -5), 'OWNED →', new THREE.Vector3(-5.6, .35, -4));
      // the top ten get a drop line and a name tag
      [...pd].sort((a, b) => b.proj - a.proj).slice(0, small ? 4 : 7).forEach((p, k) => {
        const v = pos(p);
        G.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints([v, new THREE.Vector3(v.x, 0, v.z)]), new THREE.LineDashedMaterial({ color: posC[p.pos], dashSize: .12, gapSize: .08 })).computeLineDistances());
        const s = chip(p.name.toUpperCase(), posC[p.pos], '#fff', 1.15); s.position.set(v.x, v.y + .42, v.z); G.add(s);
      });
      let controls = null;
      if (!small) {
        const { OrbitControls } = await import('three/addons/controls/OrbitControls.js');
        controls = new OrbitControls(camera, cv);
        Object.assign(controls, { enableZoom: false, enablePan: false, enableDamping: true, autoRotate: !reduce, autoRotateSpeed: .7, minPolarAngle: .5, maxPolarAngle: 1.45 });
        controls.target.set(0, 2.4, 0);
      } else G.rotation.y = -.5;
      // hover a dot for the player
      const ray = new THREE.Raycaster(), m = new THREE.Vector2();
      cv.addEventListener('pointermove', (e) => {
        const r = cv.getBoundingClientRect(); m.set((e.clientX - r.left) / r.width * 2 - 1, -(e.clientY - r.top) / r.height * 2 + 1);
        ray.setFromCamera(m, camera); const hit = ray.intersectObject(im)[0];
        const pr = cv.parentElement.getBoundingClientRect();
        if (hit) { const p = pd[hit.instanceId]; showTip(`<b>${p.name}</b>${p.team} · ${p.pos} · £${(p.price / 10).toFixed(1)}m<br>${p.proj.toFixed(1)} projected · ${p.own.toFixed(1)}% owned<br><i>Click to find him in the table</i>`, e.clientX - pr.left, e.clientY - pr.top); cv.style.cursor = 'pointer'; }
        else { showTip(''); cv.style.cursor = ''; }
      });
      cv.addEventListener('pointerleave', () => showTip(''));
      // click a dot to jump to that player in the table
      let down = null;
      cv.addEventListener('pointerdown', (e) => { down = [e.clientX, e.clientY]; });
      cv.addEventListener('click', (e) => {
        if (down && Math.hypot(e.clientX - down[0], e.clientY - down[1]) > 6) return;
        const r = cv.getBoundingClientRect(); m.set((e.clientX - r.left) / r.width * 2 - 1, -(e.clientY - r.top) / r.height * 2 + 1);
        ray.setFromCamera(m, camera); const hit = ray.intersectObject(im)[0];
        if (hit) { const p = pd[hit.instanceId]; dispatchEvent(new CustomEvent('ffg:find-player', { detail: { name: p.name, team: p.team } })); }
      });
      return {
        controls,
        cam: { wide: [[9, 7, 12], [0, 2.4, 0]], narrow: [[10, 9.5, 19], [0, 2.6, 0]] },
        update(t) { if (!controls) G.rotation.y = -.5 + t * .15; else controls.update(); },
      };
    },

    // fixtures: the planner as a skyline, easy runs tall and green
    async skyline() {
      const { RoundedBoxGeometry } = await import('three/addons/geometries/RoundedBoxGeometry.js');
      const rows = (D && D.rows) || [], gws = (D && D.g) || [];
      const HGT = [.12, 2.6, 1.8, 1.1, .62, .32], COL = ['#d6ddd7', '#0fa356', '#9fdc80', '#e6ebe4', '#ffb898', '#ff5a1f'], NAME = ['Blank', 'Great', 'Good', 'Even', 'Tough', 'Brutal'];
      const G = new THREE.Group(); G.rotation.y = -.42; scene.add(G);
      const geo = new RoundedBoxGeometry(1, 1, 1, 3, .1); geo.translate(0, .5, 0);
      const n = rows.length * gws.length, im = new THREE.InstancedMesh(geo, new THREE.MeshStandardMaterial({ roughness: .4 }), n);
      im.castShadow = im.receiveShadow = true; G.add(im);
      const cells = [], o = new THREE.Object3D(), c = new THREE.Color(), wh = new THREE.Color('#ffffff');
      const SP = 1.06, ox = (rows.length - 1) / 2, oz = (gws.length - 1) / 2;
      rows.forEach((r, i) => gws.forEach((g, j) => cells.push({ i, j, x: (i - ox) * SP, z: (j - oz) * SP, b: r.b[j], h: HGT[r.b[j]], col: new THREE.Color(COL[r.b[j]]), d: .15 + i * .035 + j * .09 })));
      rows.forEach((r, i) => { const s = chip(r.t, i < 5 ? '#0fa356' : i >= rows.length - 5 ? '#ff5a1f' : '#0b1a12', '#fff', 1.25); s.position.set((i - ox) * SP, .4, (oz + 1.2) * SP); G.add(s); });
      gws.forEach((g, j) => { const s = chip('GW' + g, '#ffffff', '#0b1a12', 1.3); s.position.set((ox + 1.5) * SP, .4, (j - oz) * SP); G.add(s); });
      const ease = (x) => { const c1 = 1.70158, c3 = c1 + 1; return 1 + c3 * Math.pow(x - 1, 3) + c1 * Math.pow(x - 1, 2); };
      const ray = new THREE.Raycaster(), m = new THREE.Vector2();
      cv.addEventListener('pointermove', (e) => {
        const r = cv.getBoundingClientRect(); m.set((e.clientX - r.left) / r.width * 2 - 1, -(e.clientY - r.top) / r.height * 2 + 1);
        ray.setFromCamera(m, camera); const hit = ray.intersectObject(im)[0], pr = cv.parentElement.getBoundingClientRect();
        if (hit) { const k = cells[hit.instanceId], row = rows[k.i]; showTip(`<b>${row.t} · GW${gws[k.j]}</b>${row.c[k.j]} · ${NAME[k.b]}<br><i>Click to see the full run</i>`, e.clientX - pr.left, e.clientY - pr.top); cv.style.cursor = 'pointer'; } else { showTip(''); cv.style.cursor = ''; }
      });
      // click a bar to highlight that team's row in the planner
      let hlRow = -1, hlAt = -9, Tn = 0;
      cv.addEventListener('click', (e) => {
        const r = cv.getBoundingClientRect(); m.set((e.clientX - r.left) / r.width * 2 - 1, -(e.clientY - r.top) / r.height * 2 + 1);
        ray.setFromCamera(m, camera); const hit = ray.intersectObject(im)[0]; if (!hit) return;
        const k = cells[hit.instanceId], tr = document.querySelector(`tr[data-t="${rows[k.i].t}"]`);
        hlRow = k.i; hlAt = Tn;
        if (tr) { tr.scrollIntoView({ behavior: reduce ? 'auto' : 'smooth', block: 'center' }); dispatchEvent(new CustomEvent('ffg:team-scene', { detail: { t: rows[k.i].t } })); }
      });
      cv.addEventListener('pointerleave', () => showTip(''));
      addEventListener('ffg:team', (e) => { const i = rows.findIndex((r) => r.t === e.detail.t); if (i >= 0) { hlRow = i; hlAt = Tn + 999; } else { hlRow = -1; } });
      return {
        cam: { wide: [[-3, 14, 21], [0, .8, 0]], narrow: [[0, 25, 37], [0, .5, 0]] },
        update(t) {
          Tn = t;
          const sweep = (t * .8) % (gws.length + 2), hl = hlAt > t ? 1 : Math.max(0, 1 - (t - hlAt) / 3);
          cells.forEach((k, idx) => {
            const g = ease(Math.min(1, Math.max(0, (t - k.d) / .9))), glow = Math.max(Math.max(0, 1 - Math.abs(sweep - k.j) * 1.4), k.i === hlRow ? hl * (.6 + .4 * Math.sin(t * 10)) : 0);
            o.position.set(k.x, 0, k.z); o.scale.set(.86, Math.max(.001, k.h * g * (1 + glow * .12)), .86); o.updateMatrix(); im.setMatrixAt(idx, o.matrix);
            im.setColorAt(idx, c.copy(k.col).lerp(wh, glow * .35));
          });
          im.instanceMatrix.needsUpdate = true; im.instanceColor.needsUpdate = true;
          G.rotation.y = -.42 + Math.sin(t * .2) * .08;
        },
      };
    },

    // captain clash: two players squaring up under coloured spotlights; they react to your calls and the results
    async versus() {
      const glyph = await loadFont();
      const P0 = (D && D.p) || [], KITS = (D && D.kits) || {};
      const SIDE = [{ x: -2.7, c: '#0fa356', ry: Math.PI / 2 - .55 }, { x: 2.7, c: '#ff5a1f', ry: -Math.PI / 2 + .55 }];
      const dist = (a, b) => { const x = new THREE.Color(a), y = new THREE.Color(b); return Math.hypot(x.r - y.r, x.g - y.g, x.b - y.b) * 255; };
      const change = (k, o) => (dist(k.shirt, o.shirt) < 120 ? (dist('#ffffff', o.shirt) < 120 ? { shirt: '#13243d', shorts: '#13243d', socks: '#13243d' } : { shirt: '#f4f4f0', shorts: '#13243d', socks: '#f4f4f0' }) : k);
      const slots = SIDE.map((s) => {
        const ped = new THREE.Mesh(new THREE.CylinderGeometry(1.25, 1.45, .55, 48), std('#ffffff', { roughness: .4 })); ped.position.set(s.x, .275, 0); ped.castShadow = ped.receiveShadow = true; scene.add(ped);
        const ringM = std(s.c, { emissive: s.c, emissiveIntensity: .4 });
        const ring = new THREE.Mesh(new THREE.TorusGeometry(1.3, .06, 10, 64), ringM); ring.rotation.x = Math.PI / 2; ring.position.set(s.x, .56, 0); scene.add(ring);
        const b = beam(1.7, 9, s.c, .16); b.rotation.x = Math.PI; b.position.set(s.x, 4.5, 0); scene.add(b);
        return { s, ringM, b, f: null, card: null };
      });
      function setPair(pr) {
        if (!pr || pr.length < 2) return;
        const kA = KITS[pr[0].t] || kits.green, kB = change(KITS[pr[1].t] || kits.orange, kA);
        [kA, kB].forEach((k, i) => {
          const sl = slots[i];
          if (sl.f) scene.remove(sl.f.root); if (sl.card) scene.remove(sl.card);
          const f = figure({ ...k, skin: skins[i * 2 + 1], hair: hairs[i] }); f.root.position.set(sl.s.x, .55, 0); f.root.rotation.y = sl.s.ry; f.root.scale.setScalar(1.12); scene.add(f.root); sl.f = f;
          const p = pr[i], cd = card({ top: i ? 'Away corner' : 'Home corner', title: p.n, sub: `${p.t} · model ${(+p.v).toFixed(1)}`, col: SIDE[i].c }, 3.2);
          cd.position.set(sl.s.x, 3.75, 0); scene.add(cd); sl.card = cd;
        });
      }
      setPair(P0);
      const vs = new THREE.Group(); vs.position.set(0, 2.2, .3); scene.add(vs);
      const vm = new THREE.Mesh(glyph('VS', 1.05, .42), [std('#0b1a12', { roughness: .35 }), std('#c8f53c', { roughness: .4 })]); vm.castShadow = true; vs.add(vm);
      // electric arcs between the two
      const arcs = [0, 1, 2].map((k) => { const l = new THREE.Line(new THREE.BufferGeometry().setFromPoints(Array.from({ length: 14 }, () => new THREE.Vector3())), new THREE.LineBasicMaterial({ color: k === 1 ? '#c8f53c' : k ? '#ff5a1f' : '#0fa356', transparent: true })); scene.add(l); return l; });
      const floorT = tex(1024, 1024, (g, w, h) => { const gr = g.createLinearGradient(0, 0, w, 0); gr.addColorStop(0, 'rgba(15,163,86,.35)'); gr.addColorStop(.5, 'rgba(255,255,255,0)'); gr.addColorStop(1, 'rgba(255,90,31,.35)'); g.fillStyle = gr; g.beginPath(); g.arc(w / 2, h / 2, w / 2 - 4, 0, Math.PI * 2); g.fill(); });
      const disc = new THREE.Mesh(new THREE.CircleGeometry(6.5, 64), new THREE.MeshBasicMaterial({ map: floorT, transparent: true, depthWrite: false })); disc.rotation.x = -Math.PI / 2; disc.position.y = .01; scene.add(disc);
      let nextArc = 0, T = 0;
      const st = { pick: -1, at: -9, win: -1 };
      const apply = (d) => {
        if (!d) return;
        if (d.pair) setPair(d.pair);
        st.pick = d.side === 'a' ? 0 : d.side === 'b' ? 1 : -1;
        st.win = d.win === 'a' ? 0 : d.win === 'b' ? 1 : -1;
        if (d.burst && st.pick >= 0) { st.at = T; popConfetti(SIDE[st.pick].x, 3, 0, 140); }
        if (st.win >= 0 && !st.shown) { st.shown = true; popConfetti(SIDE[st.win].x, 4.2, 0, 220); }
      };
      apply(window.__ffgClash); addEventListener('ffg:clash', (e) => apply(e.detail));
      return {
        cam: { wide: [[0, 3.1, 12.5], [0, 2.1, 0]], narrow: [[0, 4, 22], [0, 2.5, 0]] },
        update(t) {
          T = t;
          const beat = Math.pow(Math.max(0, Math.sin(t * 2.2)), 18);
          vs.scale.setScalar(1 + beat * .18); vs.rotation.y = Math.sin(t * .9) * .35; vs.position.y = 2.2 + Math.sin(t * 1.6) * .1;
          slots.forEach((sl, i) => {
            const f = sl.f; if (!f) return;
            const picked = st.pick === i, other = st.pick >= 0 && !picked, won = st.win === i, lost = st.win >= 0 && !won;
            const fresh = t - st.at < 2.8, cheer = won || (picked && fresh), slump = lost || (other && fresh);
            const k = t * 6 + i * 1.7, flex = !slump && (picked || (t + i * 2.5) % 6 < 1.2);
            f.body.rotation.x += ((slump ? .38 : 0) - f.body.rotation.x) * .12;
            if (cheer) {
              f.root.position.y = .55 + Math.abs(Math.sin(t * 7.5 + i)) * .5;
              f.arms.forEach((a, j) => { a.rotation.x = -2.85 + Math.sin(t * 10 + j) * .2; a.rotation.z = (j ? 1 : -1) * .4; });
            } else if (slump) {
              f.root.position.y = .55;
              f.arms.forEach((a, j) => { a.rotation.x += (.15 - a.rotation.x) * .1; a.rotation.z = (j ? 1 : -1) * .08; });
            } else {
              f.root.position.y = .55 + Math.abs(Math.sin(k)) * .06;
              f.arms.forEach((a, j) => { a.rotation.x = flex ? -2.9 : -1.35 + Math.sin(k + j * Math.PI) * .3; a.rotation.z = (j ? 1 : -1) * (flex ? .5 : .15); });
            }
            f.legs.forEach((l, j) => { l.rotation.x = slump ? 0 : Math.sin(k + j * Math.PI) * .12; });
            const hot = picked || won, cold = (other && !won) || lost;
            sl.ringM.emissiveIntensity = hot ? 1.6 + Math.sin(t * 6) * .5 : cold ? .08 : .4;
            sl.b.material.uniforms.o.value = hot ? .36 : cold ? .05 : .16;
            if (sl.card) { sl.card.position.y = 3.75 + Math.sin(t * 1.3 + i) * .07; sl.card.material.opacity = cold ? .55 : 1; }
          });
          if (t > nextArc) {
            nextArc = t + .07;
            arcs.forEach((l, k) => {
              const p = l.geometry.attributes.position;
              for (let i = 0; i < p.count; i++) { const s = i / (p.count - 1), y = 1.9 + Math.sin(s * Math.PI) * (.35 + k * .12); p.setXYZ(i, -1.9 + s * 3.8, y + (rnd() - .5) * .35 * Math.sin(s * Math.PI), (rnd() - .5) * .3); }
              p.needsUpdate = true; l.material.opacity = .35 + rnd() * .65;
            });
          }
        },
      };
    },

    // guess the player: a silhouette on a turntable; each clue you crack fills it in, solving it reveals him
    async mystery() {
      const glyph = await loadFont();
      const KITS = (D && D.kits) || {};
      const T = new THREE.Group(); scene.add(T);
      const plate = new THREE.Mesh(new THREE.CylinderGeometry(1.7, 1.9, .32, 56), std('#0b1a12', { roughness: .35, metalness: .3 })); plate.position.y = .16; plate.castShadow = plate.receiveShadow = true; T.add(plate);
      const rimM = std('#c8f53c', { emissive: '#c8f53c', emissiveIntensity: .7 });
      const rim = new THREE.Mesh(new THREE.TorusGeometry(1.75, .05, 10, 72), rimM); rim.rotation.x = Math.PI / 2; rim.position.y = .33; T.add(rim);
      const shadowMat = new THREE.MeshStandardMaterial({ color: '#122219', roughness: .32, metalness: .35 });
      let f = null;
      const dim = (kit) => { const d = new THREE.Color('#0b1a12'), o = {}; ['shirt', 'shorts', 'socks', 'stripe', 'sleeve', 'band'].forEach((k) => { if (kit[k]) o[k] = '#' + new THREE.Color(kit[k]).lerp(d, .55).getHexString(); }); return o; };
      const setFig = (kit, mat, skin) => {
        if (f) T.remove(f.root);
        f = figure({ ...kit, skin: skin || '#e0ac69', hair: '#1a1a1a' }, mat); f.root.position.y = .32; f.root.scale.setScalar(1.45); T.add(f.root);
        f.arms[0].rotation.z = -.25; f.arms[1].rotation.z = .25;
      };
      setFig(kits.green, shadowMat);
      const back = new THREE.DirectionalLight(0xc8f53c, 3.2); back.position.set(2, 5, -7); scene.add(back);
      const b = beam(2.1, 10, '#ffffff', .28); b.rotation.x = Math.PI; b.position.y = 5; scene.add(b);
      const q = new THREE.Mesh(glyph('?', 1.5, .45), [std('#0fa356', { roughness: .3 }), std('#0a7a40')]); q.position.set(2.5, 3.3, 0); scene.add(q);
      const LABEL = ['TEAM ?', 'POS ?', '£?.?M', 'GOALS ?', 'ASSISTS ?', 'OWNED ?%'];
      const mk = (i, txt, ok) => chip(txt, ok ? '#0fa356' : i % 2 ? '#0b1a12' : '#ffffff', ok ? '#ffffff' : i % 2 ? '#c8f53c' : '#0b1a12', ok ? 1.42 : 1.25);
      const clues = LABEL.map((txt, i) => { const s = mk(i, txt, false); scene.add(s); return s; });
      const shown = [];
      let Tm = 0, pulse = -9, team = null, done = false, won = false, nameCard = null;
      const apply = (d) => {
        if (!d) return;
        (d.clues || []).forEach((c, i) => { if (c.ok && !shown[i]) { shown[i] = 1; scene.remove(clues[i]); clues[i] = mk(i, c.v, true); scene.add(clues[i]); } });
        if (d.team && !team && !d.done) { team = d.team; setFig(dim(KITS[team] || kits.green), null, '#4a3a2c'); }
        if (d.done && !done) {
          done = true; won = d.won; setFig(KITS[d.t] || kits.green, null, '#c68642');
          q.visible = false; b.material.uniforms.c.value.set(won ? '#c8f53c' : '#ffffff'); back.color.set(won ? '#c8f53c' : '#ffffff');
          nameCard = card({ top: won ? 'Got him' : 'It was', title: d.name, sub: d.sub || '', col: won ? '#0fa356' : '#ff5a1f' }, 3.4); nameCard.position.set(0, 4.15, 2.4); scene.add(nameCard);
          if (won && d.burst) popConfetti(0, 3.5, 0, 240);
        }
        if (d.burst) pulse = Tm;
      };
      apply(window.__ffgGuess); addEventListener('ffg:guess', (e) => apply(e.detail));
      return {
        cam: { wide: [[0, 2.9, 11.5], [0, 2, 0]], narrow: [[0, 3.6, 17.5], [0, 2.3, 0]] },
        update(t) {
          Tm = t;
          T.rotation.y = t * (done ? .3 : .5);
          rimM.emissiveIntensity = .7 + Math.max(0, 1 - (t - pulse) * 1.4) * 3;
          q.rotation.y = Math.sin(t * .8) * .6 + .3 + Math.max(0, 1 - (t - pulse) * 1.2) * 6; q.position.y = 3.3 + Math.sin(t * 1.5) * .15;
          if (done && won) { f.root.position.y = .32 + Math.abs(Math.sin(t * 6)) * .25; f.arms.forEach((a, j) => { a.rotation.x = -2.8 + Math.sin(t * 9 + j) * .2; a.rotation.z = (j ? 1 : -1) * .4; }); }
          if (nameCard) nameCard.position.y = 4.15 + Math.sin(t * 1.3) * .08;
          clues.forEach((s, i) => { const a = t * .45 + i / clues.length * Math.PI * 2; s.position.set(Math.cos(a) * 3, 1.1 + (i % 3) * .75 + Math.sin(t + i) * .08, Math.sin(a) * 1.8); });
        },
      };
    },

    // player pages: him on a turntable in his kit, name on his back, doing keepy-ups; tap him to celebrate
    async player() {
      const { RoundedBoxGeometry } = await import('three/addons/geometries/RoundedBoxGeometry.js');
      const P = D || {}, k = P.k || kits.green, gk = P.p === 'GK';
      const kit = gk ? { shirt: k.gk || '#e0a800', shorts: '#15191a', socks: k.gk || '#e0a800' } : k;
      const T = new THREE.Group(); scene.add(T);
      const plate = new THREE.Mesh(new THREE.CylinderGeometry(1.6, 1.8, .3, 64), std('#ffffff', { roughness: .35 })); plate.position.y = .15; plate.castShadow = plate.receiveShadow = true; T.add(plate);
      const rimM = std(kit.shirt, { emissive: kit.shirt, emissiveIntensity: .35 });
      const rim = new THREE.Mesh(new THREE.TorusGeometry(1.66, .05, 10, 80), rimM); rim.rotation.x = Math.PI / 2; rim.position.y = .3; T.add(rim);
      const f = figure({ ...kit, skin: skins[(P.n || '').length % skins.length], hair: hairs[(P.n || '').length % hairs.length] });
      f.root.position.y = .3; f.root.scale.setScalar(1.45); T.add(f.root);
      // surname on the back of the shirt (box face 5 is the back)
      const torso = f.body.children[0], nm = (P.n || '').toUpperCase(), fg = new THREE.Color(kit.shirt).getHSL({}).l > .6 ? '#0b1a12' : '#ffffff';
      const backT = tex(256, 256, (g, w, h) => { g.fillStyle = kit.shirt; g.fillRect(0, 0, w, h); if (kit.stripe) { g.fillStyle = kit.stripe; for (let i = 1; i < 7; i += 2) g.fillRect(i * w / 7, 0, w / 7, h); } g.fillStyle = kit.stripe ? 'rgba(11,26,18,.75)' : 'transparent'; g.fillRect(0, 40, w, 70); g.fillStyle = kit.stripe ? '#fff' : fg; g.textAlign = 'center'; fit(g, nm, w - 30, 56); g.fillText(nm, w / 2, 95); g.font = 'italic 900 110px "Archivo", sans-serif'; g.fillText('★', w / 2, 220); });
      const side = Array.isArray(torso.material) ? torso.material : [torso.material, torso.material, torso.material, torso.material, torso.material, torso.material];
      torso.material = [side[0], side[1], side[2], side[3], side[4], new THREE.MeshStandardMaterial({ map: backT, roughness: .7 })];
      const ball = new THREE.Mesh(new THREE.IcosahedronGeometry(.17, 2), std('#ffffff', { roughness: .4, flatShading: true })); ball.castShadow = true; T.add(ball);
      const c = card({ top: `GW${P.gw || ''} projection`, title: P.n || '', sub: `${P.t || ''} · ${P.p || ''} · £${((P.c || 0) / 10).toFixed(1)}m`, big: (+P.v || 0).toFixed(1), col: '#0fa356' }, 3.1);
      c.position.set(0, 4.35, 0); scene.add(c);
      const b = beam(2, 10, '#fff7d6', .24); b.rotation.x = Math.PI; b.position.y = 5; scene.add(b);
      let Tn = 0, party = -9, spinBoost = 0;
      const ray = new THREE.Raycaster(), m = new THREE.Vector2();
      const hitF = (e) => { const r = cv.getBoundingClientRect(); m.set((e.clientX - r.left) / r.width * 2 - 1, -(e.clientY - r.top) / r.height * 2 + 1); ray.setFromCamera(m, camera); return ray.intersectObject(T, true).length > 0; };
      cv.addEventListener('pointermove', (e) => { cv.style.cursor = hitF(e) ? 'pointer' : ''; });
      cv.addEventListener('click', (e) => { if (!hitF(e)) return; party = Tn; spinBoost = 6; popConfetti(0, 3.2, 0, 160); dispatchEvent(new CustomEvent('ffg:poke', { detail: { what: 'Celebration', x: e.clientX, y: e.clientY } })); });
      addEventListener('ffg:player-cheer', () => { party = Tn; spinBoost = 4; popConfetti(0, 3.4, 0, 220); });
      return {
        cam: { wide: [[0, 2.8, 11], [0, 2.1, 0]], narrow: [[0, 3.6, 17], [0, 2.4, 0]] },
        update(t, dt) {
          Tn = t; spinBoost *= Math.exp(-dt * 1.5); T.rotation.y += dt * (.45 + spinBoost);
          const cheer = t - party < 2.4;
          if (cheer) {
            f.root.position.y = .3 + Math.abs(Math.sin((t - party) * 7)) * .55;
            f.arms.forEach((a, j) => { a.rotation.x = -2.8 + Math.sin(t * 10 + j) * .2; a.rotation.z = (j ? 1 : -1) * .4; });
            f.legs.forEach((l, j) => { l.rotation.x = Math.sin(t * 12 + j * Math.PI) * .4; });
            ball.position.set(.9, .45 + Math.abs(Math.sin(t * 5)) * .2, .5);
          } else {
            // keepy-ups: the right foot flicks up each time the ball comes down
            const ph = (t * 1.4) % 1, y = Math.sin(ph * Math.PI) * 1.15, kick = Math.max(0, 1 - Math.min(ph, 1 - ph) * 6);
            f.root.position.y = .3;
            f.legs[1].rotation.x = -kick * .7; f.legs[0].rotation.x = kick * .1;
            f.arms.forEach((a, j) => { a.rotation.x = -.35 + Math.sin(t * 3 + j) * .08; a.rotation.z = (j ? 1 : -1) * .35; });
            ball.position.set(.17, .76 + y, .62); ball.rotation.x += dt * 6;
          }
          rimM.emissiveIntensity = cheer ? 1.4 + Math.sin(t * 12) * .5 : .35;
          c.position.y = 4.35 + Math.sin(t * 1.3) * .08;
        },
      };
    },

    // about: the model as a machine. Data drops through four rings (the steps of the method) into a ball that glows with points
    async engine() {
      const { RoundedBoxGeometry } = await import('three/addons/geometries/RoundedBoxGeometry.js');
      const STEPS = [['TEAM RATINGS', '#2f8fe0'], ['FIXTURES', '#0fa356'], ['PLAYER OUTPUT', '#ff5a1f'], ['MINUTES', '#e0a800']];
      const rings = STEPS.map(([txt, col], i) => {
        const y = 6.2 - i * 1.25, m = std(col, { emissive: col, emissiveIntensity: .35, metalness: .2, roughness: .35 });
        const r = new THREE.Mesh(new THREE.TorusGeometry(1.5 - i * .12, .09, 14, 80), m); r.rotation.x = Math.PI / 2; r.position.y = y; scene.add(r);
        const c = chip(txt, col, '#fff', 1.7); c.position.set(2.75 - i * .1, y, 0); scene.add(c);
        return { r, m, y, c, pulse: 0 };
      });
      const ballM = std('#ffffff', { roughness: .35, flatShading: true, emissive: '#c8f53c', emissiveIntensity: 0 });
      const ball = new THREE.Mesh(new THREE.IcosahedronGeometry(.85, 1), ballM); ball.position.y = 1.15; ball.castShadow = true; scene.add(ball);
      const base = new THREE.Mesh(new RoundedBoxGeometry(2.6, .3, 2.6, 3, .08), std('#0b1a12', { roughness: .3, metalness: .2 })); base.position.y = .15; base.receiveShadow = true; scene.add(base);
      const out = card({ top: 'Out comes', title: 'Projections', sub: 'Updated twice a day', col: '#0fa356' }, 2.6); out.position.set(-2.9, 1.6, 0); scene.add(out);
      const N = small ? 70 : 140, im = new THREE.InstancedMesh(new THREE.BoxGeometry(.1, .1, .1), new THREE.MeshStandardMaterial({ roughness: .4 }), N);
      const cols = STEPS.map((x) => new THREE.Color(x[1])), cc = new THREE.Color(), o = new THREE.Object3D(), P = [];
      for (let i = 0; i < N; i++) { P.push({ a: rnd() * 6.28, r: .2 + rnd() * .9, y: 7.6 + rnd() * 7, v: 1.3 + rnd() * 1.2, s: rnd() * 6 }); im.setColorAt(i, cc.copy(cols[i % 4])); }
      scene.add(im);
      let glow = 0, Tn = 0;
      const ray = new THREE.Raycaster(), m = new THREE.Vector2();
      cv.addEventListener('click', (e) => { const r = cv.getBoundingClientRect(); m.set((e.clientX - r.left) / r.width * 2 - 1, -(e.clientY - r.top) / r.height * 2 + 1); ray.setFromCamera(m, camera); if (ray.intersectObjects([ball, ...rings.map((x) => x.r)]).length) { glow = 1.6; rings.forEach((x, i) => { x.pulse = Tn + i * .12; }); popConfetti(0, 2, 0, 120); dispatchEvent(new CustomEvent('ffg:poke', { detail: { what: 'Model run', x: e.clientX, y: e.clientY } })); } });
      cv.addEventListener('pointermove', (e) => { const r = cv.getBoundingClientRect(); m.set((e.clientX - r.left) / r.width * 2 - 1, -(e.clientY - r.top) / r.height * 2 + 1); ray.setFromCamera(m, camera); cv.style.cursor = ray.intersectObject(ball).length ? 'pointer' : ''; });
      return {
        cam: { wide: [[0, 4.2, 14], [0, 3.6, 0]], narrow: [[0, 5, 21], [0, 3.8, 0]] },
        update(t, dt) {
          Tn = t;
          P.forEach((p, i) => {
            p.y -= p.v * dt * (1 + glow); if (p.y < 1.3) { p.y = 7.6 + rnd() * 2; glow = Math.min(1.6, glow + .04); }
            const k = Math.max(0, Math.min(1, (p.y - 1.3) / 6)), rr = p.r * (.3 + k * .7), a = p.a + t * (1.2 + p.s * .1);
            o.position.set(Math.cos(a) * rr, p.y, Math.sin(a) * rr); o.rotation.set(t * 2 + p.s, t * 3, 0); o.scale.setScalar(.6 + k * .6); o.updateMatrix(); im.setMatrixAt(i, o.matrix);
          });
          im.instanceMatrix.needsUpdate = true;
          glow *= Math.exp(-dt * 1.4);
          ballM.emissiveIntensity = .15 + glow * .6; ball.rotation.y += dt * (.6 + glow * 3); ball.scale.setScalar(1 + glow * .08);
          rings.forEach((x, i) => { const p = Math.max(0, 1 - Math.abs(t - x.pulse) * 3); x.r.rotation.z = t * (i % 2 ? -.5 : .5); x.m.emissiveIntensity = .35 + Math.max(p, Math.pow(Math.max(0, Math.sin(t * 2 - i * .8)), 8)) * 1.6; x.r.scale.setScalar(1 + p * .15); });
          out.position.y = 1.6 + Math.sin(t * 1.3) * .08;
        },
      };
    },

    // contact: a paper plane looping round an envelope; tap it for a barrel roll
    async plane() {
      const { RoundedBoxGeometry } = await import('three/addons/geometries/RoundedBoxGeometry.js');
      const g = new THREE.BufferGeometry();
      // a folded dart: nose at +z, two wings and a keel
      g.setAttribute('position', new THREE.Float32BufferAttribute([0, 0, 1.2, -.9, .05, -.6, 0, 0, -.45, 0, 0, 1.2, 0, 0, -.45, .9, .05, -.6, 0, 0, 1.2, 0, -.28, -.5, 0, 0, -.45], 3));
      g.computeVertexNormals();
      const plane = new THREE.Mesh(g, std('#ffffff', { side: THREE.DoubleSide, roughness: .5, emissive: '#c8f53c', emissiveIntensity: .25 })); plane.castShadow = true; plane.scale.setScalar(1.25);
      const P = new THREE.Group(); P.add(plane); scene.add(P);
      const env = new THREE.Group(); scene.add(env);
      const body = new THREE.Mesh(new RoundedBoxGeometry(2.4, 1.5, .14, 3, .05), std('#ffffff', { roughness: .5 })); body.castShadow = true; env.add(body);
      const flapG = new THREE.BufferGeometry(); flapG.setAttribute('position', new THREE.Float32BufferAttribute([-1.2, .75, .08, 1.2, .75, .08, 0, -.1, .1], 3)); flapG.computeVertexNormals();
      const flap = new THREE.Mesh(flapG, std('#c8f53c', { side: THREE.DoubleSide, roughness: .5 })); env.add(flap);
      const seal = new THREE.Mesh(new THREE.CylinderGeometry(.2, .2, .06, 32), std('#ff5a1f', { roughness: .4 })); seal.rotation.x = Math.PI / 2; seal.position.set(0, .05, .13); env.add(seal);
      env.position.set(0, 2.4, 0); env.rotation.x = -.15;
      const trailN = 60, trail = new THREE.Line(new THREE.BufferGeometry().setFromPoints(Array.from({ length: trailN }, () => new THREE.Vector3())), new THREE.LineDashedMaterial({ color: '#0fa356', dashSize: .18, gapSize: .14, transparent: true, opacity: .7 }));
      scene.add(trail);
      const hist = []; let roll = 0, Tn = 0;
      const ray = new THREE.Raycaster(), m = new THREE.Vector2(), path = (u, v) => v.set(Math.sin(u) * 3.6, 2.6 + Math.sin(u * 2) * .9, Math.sin(u * 2) * 1.6);
      const pos = new THREE.Vector3(), ahead = new THREE.Vector3();
      cv.addEventListener('click', (e) => { const r = cv.getBoundingClientRect(); m.set((e.clientX - r.left) / r.width * 2 - 1, -(e.clientY - r.top) / r.height * 2 + 1); ray.setFromCamera(m, camera); if (ray.intersectObjects([plane, body, flap]).length) { roll = 1; popConfetti(pos.x, pos.y, pos.z, 100); dispatchEvent(new CustomEvent('ffg:poke', { detail: { what: 'Barrel roll', x: e.clientX, y: e.clientY } })); } });
      cv.addEventListener('pointermove', (e) => { const r = cv.getBoundingClientRect(); m.set((e.clientX - r.left) / r.width * 2 - 1, -(e.clientY - r.top) / r.height * 2 + 1); ray.setFromCamera(m, camera); cv.style.cursor = ray.intersectObjects([plane, body, flap]).length ? 'pointer' : ''; });
      return {
        cam: { wide: [[0, 3.6, 12], [0, 2.6, 0]], narrow: [[0, 4.4, 18], [0, 2.8, 0]] },
        update(t, dt) {
          Tn = t; const u = t * .7;
          path(u, pos); path(u + .05, ahead); P.position.copy(pos); P.lookAt(ahead);
          roll = Math.max(0, roll - dt * .8); plane.rotation.z = Math.sin(u) * -.5 + (1 - roll) * 0 + (roll > 0 ? (1 - roll) * Math.PI * 2 : 0);
          hist.unshift(pos.clone()); if (hist.length > trailN) hist.pop();
          const a = trail.geometry.attributes.position; for (let i = 0; i < trailN; i++) { const h = hist[Math.min(i, hist.length - 1)]; a.setXYZ(i, h.x, h.y, h.z); } a.needsUpdate = true; trail.computeLineDistances();
          env.position.y = 2.4 + Math.sin(t * 1.4) * .12; env.rotation.y = Math.sin(t * .5) * .3;
          seal.scale.setScalar(1 + Math.pow(Math.max(0, Math.sin(t * 2.5)), 12) * .25);
        },
      };
    },

    // privacy: a padlock that clicks shut, with your data orbiting safely inside a ring
    async vault() {
      const { RoundedBoxGeometry } = await import('three/addons/geometries/RoundedBoxGeometry.js');
      const L = new THREE.Group(); L.position.y = 1.8; scene.add(L);
      const gold = new THREE.MeshStandardMaterial({ color: '#0fa356', metalness: .55, roughness: .3 });
      const body = new THREE.Mesh(new RoundedBoxGeometry(2.2, 1.8, .9, 4, .2), gold); body.castShadow = true; L.add(body);
      const hole = new THREE.Mesh(new THREE.CylinderGeometry(.18, .18, .1, 24), std('#0b1a12')); hole.rotation.x = Math.PI / 2; hole.position.set(0, .15, .46); L.add(hole);
      const slot = new THREE.Mesh(new THREE.BoxGeometry(.12, .45, .1), std('#0b1a12')); slot.position.set(0, -.15, .46); L.add(slot);
      const shackle = new THREE.Mesh(new THREE.TorusGeometry(.72, .16, 16, 48, Math.PI), new THREE.MeshStandardMaterial({ color: '#cfd8d3', metalness: .9, roughness: .2 })); shackle.castShadow = true;
      const legs = [-.72, .72].map((x) => { const l = new THREE.Mesh(new THREE.CylinderGeometry(.16, .16, .7, 20), shackle.material); l.position.set(x, -.35, 0); return l; });
      const S = new THREE.Group(); S.add(shackle, ...legs); S.position.y = .95; L.add(S);
      const ringM = new THREE.MeshBasicMaterial({ color: '#c8f53c', transparent: true, opacity: .6, toneMapped: false });
      const ring = new THREE.Mesh(new THREE.TorusGeometry(2.6, .025, 8, 120), ringM); ring.rotation.x = Math.PI / 2 - .25; ring.position.y = 1.8; scene.add(ring);
      const chips = ['STREAKS', 'PICKS', 'SQUAD', 'POINTS'].map((txt, i) => { const c = chip(txt, i % 2 ? '#0b1a12' : '#ffffff', i % 2 ? '#c8f53c' : '#0b1a12', 1.2); scene.add(c); return c; });
      const label = chip('STAYS ON YOUR DEVICE', '#0fa356', '#ffffff', 2.4); label.position.set(0, 4.15, .6); scene.add(label);
      let open = 0, want = 0, Tn = 0, lastToggle = 0;
      const ray = new THREE.Raycaster(), m = new THREE.Vector2();
      cv.addEventListener('click', (e) => { const r = cv.getBoundingClientRect(); m.set((e.clientX - r.left) / r.width * 2 - 1, -(e.clientY - r.top) / r.height * 2 + 1); ray.setFromCamera(m, camera); if (ray.intersectObject(L, true).length) { want = want ? 0 : 1; lastToggle = Tn; if (!want) popConfetti(0, 3, 0, 90); dispatchEvent(new CustomEvent('ffg:poke', { detail: { what: want ? 'Unlocked' : 'Locked', x: e.clientX, y: e.clientY } })); } });
      cv.addEventListener('pointermove', (e) => { const r = cv.getBoundingClientRect(); m.set((e.clientX - r.left) / r.width * 2 - 1, -(e.clientY - r.top) / r.height * 2 + 1); ray.setFromCamera(m, camera); cv.style.cursor = ray.intersectObject(L, true).length ? 'pointer' : ''; });
      return {
        cam: { wide: [[0, 3, 11.5], [0, 2, 0]], narrow: [[0, 3.6, 17], [0, 2.4, 0]] },
        update(t, dt) {
          Tn = t;
          if (t - lastToggle > 6) { want = (Math.floor(t / 4) % 3 === 0) ? 1 : 0; }
          open += (want - open) * Math.min(1, dt * (want ? 4 : 10));
          S.position.y = .95 + open * .55; S.rotation.y = open * 1.1;
          L.rotation.y = Math.sin(t * .6) * .35; L.position.y = 1.8 + Math.sin(t * 1.2) * .08;
          chips.forEach((c, i) => { const a = t * .5 + i / chips.length * Math.PI * 2; c.position.set(Math.cos(a) * 2.6, 1.8 + Math.sin(a) * .64, Math.sin(a) * 2.5); });
          ringM.opacity = .45 + (1 - open) * .3;
        },
      };
    },

    // fantasy sites: a gold cup on a plinth, confetti, sparkle
    async trophy() {
      const [{ RoomEnvironment }, { RoundedBoxGeometry }] = await Promise.all([import('three/addons/environments/RoomEnvironment.js'), import('three/addons/geometries/RoundedBoxGeometry.js')]);
      const pm = new THREE.PMREMGenerator(renderer); scene.environment = pm.fromScene(new RoomEnvironment(), .04).texture;
      const gold = new THREE.MeshStandardMaterial({ color: '#f2c14e', metalness: 1, roughness: .2 });
      const cup = new THREE.Group(); scene.add(cup);
      const prof = [[0, 0], [.95, 0], [.95, .12], [.62, .2], [.5, .32], [.2, .5], [.16, 1.05], [.3, 1.2], [.5, 1.32], [.9, 1.75], [1.15, 2.4], [1.25, 3.05], [1.3, 3.15], [1.18, 3.15], [1.08, 2.5], [.82, 1.9], [.3, 1.55], [0, 1.5]].map(([x, y]) => new THREE.Vector2(x, y));
      const body = new THREE.Mesh(new THREE.LatheGeometry(prof, 72), gold); body.castShadow = true; cup.add(body);
      [-1, 1].forEach((s) => { const h = new THREE.Mesh(new THREE.TorusGeometry(.55, .09, 14, 40, Math.PI * 1.15), gold); h.position.set(s * 1.25, 2.45, 0); h.rotation.z = s > 0 ? -Math.PI * .55 : Math.PI * 1.55; h.castShadow = true; cup.add(h); });
      cup.position.y = 1.15;
      const plinth = new THREE.Mesh(new RoundedBoxGeometry(2.6, 1.15, 2.6, 4, .12), std('#0b1a12', { roughness: .3, metalness: .2 })); plinth.position.y = .575; plinth.castShadow = plinth.receiveShadow = true; scene.add(plinth);
      const plate = new THREE.Mesh(new THREE.PlaneGeometry(1.9, .5), new THREE.MeshStandardMaterial({ map: tex(760, 200, (g, w, h) => { g.fillStyle = '#c8f53c'; rr(g, 0, 0, w, h, 26); g.fill(); g.fillStyle = '#0b1a12'; g.textAlign = 'center'; fit(g, 'FANTASY FORM GUIDE', w - 60, 70); g.fillText('FANTASY FORM GUIDE', w / 2, 128); }), transparent: true, roughness: .4 }));
      plate.position.set(0, .6, 1.31); scene.add(plate);
      const spark = tex(128, 128, (g, w) => { const gr = g.createRadialGradient(64, 64, 0, 64, 64, 64); gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(.25, 'rgba(255,240,180,.8)'); gr.addColorStop(1, 'rgba(255,240,180,0)'); g.fillStyle = gr; g.fillRect(0, 0, w, w); g.fillStyle = '#fff'; g.fillRect(62, 4, 4, 120); g.fillRect(4, 62, 120, 4); });
      const sparks = Array.from({ length: 14 }, (_, i) => { const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: spark, transparent: true, depthWrite: false })); s.userData = { a: rnd() * 6, r: 1.4 + rnd() * .9, y: 1.6 + rnd() * 3, ph: rnd() * 6 }; scene.add(s); return s; });
      const b = beam(2.2, 10, '#fff4cc', .26); b.rotation.x = Math.PI; b.position.y = 5; scene.add(b);
      const fall = confetti(small ? 120 : 220, 9, 8, 5, .2);
      return {
        cam: { wide: [[0, 3.6, 13.6], [0, 2.95, 0]], narrow: [[0, 4.2, 17.5], [0, 2.8, 0]] },
        update(t, dt) {
          cup.rotation.y = t * .55;
          sparks.forEach((s) => { const u = s.userData, a = u.a + t * .3, k = Math.max(0, Math.sin(t * 2.2 + u.ph)); s.position.set(Math.cos(a) * u.r, u.y, Math.sin(a) * u.r); s.scale.setScalar(.15 + k * .45); s.material.opacity = k; });
          fall(t, dt);
        },
      };
    },
  };
  if (!SCENES[kind]) { cv.remove(); return; }
  const S = await SCENES[kind]();

  // ---------- layout: subject sits right of the text on wide screens, under it on narrow ones
  const base = new THREE.Vector3(), look = new THREE.Vector3();
  let wide = true;
  function layout() {
    const r = cv.getBoundingClientRect(), w = r.width, h = r.height;
    renderer.setSize(w, h, false); wide = w > 900 && !CLIP;
    camera.aspect = w / h; camera.fov = wide ? 35 : CLIP ? 50 : 46;
    if (CLIP) camera.setViewOffset(w, h, 0, -h * .06, w, h); else if (wide) camera.setViewOffset(w, h, -w * .2, 0, w, h); else camera.setViewOffset(w, h, 0, -h * .23, w, h);
    camera.updateProjectionMatrix();
    const [b, l] = wide ? S.cam.wide : S.cam.narrow; base.set(...b); look.set(...l);
    if (S.controls) { camera.position.copy(base); S.controls.target.copy(look); S.controls.update(); }
  }
  layout(); addEventListener('resize', layout);
  let mx = 0, my = 0; addEventListener('pointermove', (e) => { mx = e.clientX / innerWidth - .5; my = e.clientY / innerHeight - .5; });
  let visible = true; new IntersectionObserver(([e]) => { visible = e.isIntersecting; }).observe(cv);
  const clock = new THREE.Clock(); let last = 0; const cOff = new THREE.Vector3(), UP = new THREE.Vector3(0, 1, 0);
  function frame(tt) {
    const t = tt ?? clock.getElapsedTime(), dt = Math.min(.05, t - last); last = t;
    if (CLIP) {
      // social clip: dolly in over the first seconds, then a slow orbit
      const e = 1 - Math.pow(1 - Math.min(1, t / 2.8), 3);
      cOff.copy(base).sub(look).multiplyScalar(1 - e * .45).applyAxisAngle(UP, -.5 + e * .5 + Math.max(0, t - 2.8) * .045);
      camera.position.copy(look).add(cOff); camera.lookAt(look);
    } else if (!S.controls) { camera.position.set(base.x + mx * 1.6 + Math.sin(t * .15) * .4, base.y - my * .8, base.z); camera.lookAt(look); }
    S.update(t, dt);
    for (let i = oneShots.length - 1; i >= 0; i--) if (!oneShots[i](t, dt)) oneShots.splice(i, 1);
    renderer.render(scene, camera);
  }
  if (CLIP) { window.__clipFrame = (t) => frame(t); cv.classList.add('live'); window.__clipReady = true; return; }
  if (reduce) { frame(8); cv.classList.add('live'); return; }
  // compile every shader off the main thread first (KHR_parallel_shader_compile), then draw the first
  // frames while the canvas is still invisible behind the poster, so the page never freezes on reveal
  try { await renderer.compileAsync(scene, camera); } catch (e) {}
  await new Promise((r) => requestAnimationFrame(r));
  frame(); await new Promise((r) => setTimeout(r, 30)); frame();
  renderer.setAnimationLoop(() => { if (visible && !document.hidden) frame(); });
  requestAnimationFrame(() => cv.classList.add('live'));
}
