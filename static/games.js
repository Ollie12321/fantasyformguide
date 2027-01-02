// Fantasy Form Guide: the games. Squad builder (3D pitch, camera-controls), F1 lights-out reaction test,
// penalty shootout and conversion kicks (both with Rapier physics). Loaded only on pages with a [data-game] block.
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
const coarse = matchMedia('(pointer: coarse)').matches;
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const FX = () => window.FFGplay || { award() {}, badge() {}, pop() {}, celebrate() {}, play() {}, load() {} };
const SH = () => window.FFGshare || null;
const game = (d) => dispatchEvent(new CustomEvent('ffg:game', { detail: d }));
const G = () => window.gsap;
let THREE = null;
const three = async () => THREE || (THREE = await import('three'));
let RP = null;
const rapier = () => RP || (RP = import('https://cdn.jsdelivr.net/npm/@dimforge/rapier3d-compat@0.21.0/dist/rapier.mjs').then(async (m) => { const R = m.default || m; await R.init(); return R; }));

const GAMES = { squad, lights, penalty, kicks };
$$('[data-game]').forEach((el) => { const f = GAMES[el.dataset.game]; if (f) f(el).catch((e) => console.warn('game', el.dataset.game, e)); });

// sound toggle shared by the games (same switch as the hero scenes and the click sounds)
function soundChip(host) {
  const b = document.createElement('button'); b.className = 'chip gsnd'; b.type = 'button';
  const set = () => { const on = localStorage.getItem('ffg_sound') !== '0'; b.textContent = on ? 'Sound on' : 'Sound off'; b.classList.toggle('on', on); };
  b.addEventListener('click', () => { const on = localStorage.getItem('ffg_sound') === '0'; dispatchEvent(new CustomEvent('ffg:sound', { detail: on })); localStorage.setItem('ffg_sound', on ? '1' : '0'); set(); });
  addEventListener('ffg:sound', set); set(); host.appendChild(b); return b;
}

// ---------------------------------------------------------------- shared three.js bits
function tex(w, h, draw) {
  const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t;
}
const fitFont = (g, txt, max, size, weight = '900', it = '') => { let fs = size; do { g.font = `${it}${weight} ${fs}px "Archivo", sans-serif`; fs -= 2; } while (g.measureText(txt).width > max && fs > 14); };
const rr = (g, x, y, w, h, r) => { g.beginPath(); g.roundRect(x, y, w, h, r); };
const matCache = {};
const mc = (c) => matCache[c] || (matCache[c] = new THREE.MeshStandardMaterial({ color: c, roughness: .7 }));
const SKINS = ['#f1c27d', '#e0ac69', '#c68642', '#8d5524', '#ffdbac'], HAIRS = ['#2b1d12', '#111111', '#7a5230', '#d9b26a'];
// the slim jointed player used across the site
function figure(kit, seed = 0) {
  const root = new THREE.Group(), body = new THREE.Group(); root.add(body);
  const add = (geo, c, par, y = 0, x = 0, z = 0) => { const m = new THREE.Mesh(geo, mc(c)); m.position.set(x, y, z); m.castShadow = true; par.add(m); return m; };
  const skin = kit.skin || SKINS[seed % SKINS.length];
  const torso = add(new THREE.BoxGeometry(.5, .6, .28), kit.shirt, body, 1.14);
  if (kit.stripe || kit.band) {
    const tm = new THREE.MeshStandardMaterial({ roughness: .7, map: tex(128, 128, (g, w, h) => { g.fillStyle = kit.shirt; g.fillRect(0, 0, w, h); if (kit.stripe) { g.fillStyle = kit.stripe; for (let i = 1; i < 7; i += 2) g.fillRect(i * w / 7, 0, w / 7, h); } if (kit.band) { g.fillStyle = kit.band; g.fillRect(0, h * .34, w, h * .2); } }) });
    torso.material = [mc(kit.shirt), mc(kit.shirt), mc(kit.shirt), mc(kit.shirt), tm, tm];
  }
  add(new THREE.BoxGeometry(.46, .2, .26), kit.shorts, body, .86);
  add(new THREE.SphereGeometry(.16, 16, 12), skin, body, 1.62);
  add(new THREE.SphereGeometry(.17, 16, 8, 0, Math.PI * 2, 0, Math.PI * .5), kit.hair || HAIRS[seed % HAIRS.length], body, 1.635, 0, -.012);
  const limb = (x, y) => { const g = new THREE.Group(); g.position.set(x, y, 0); body.add(g); return g; };
  const arms = [-.32, .32].map((x) => { const g = limb(x, 1.4); add(new THREE.BoxGeometry(.15, .24, .15).translate(0, -.1, 0), kit.sleeve || kit.shirt, g); add(new THREE.BoxGeometry(.11, .36, .11).translate(0, -.38, 0), kit.glove || skin, g); return g; });
  const legs = [-.12, .12].map((x) => { const g = limb(x, .84); add(new THREE.BoxGeometry(.19, .36, .2).translate(0, -.16, 0), kit.shorts, g); add(new THREE.BoxGeometry(.15, .46, .15).translate(0, -.55, 0), kit.socks, g); add(new THREE.BoxGeometry(.16, .1, .3).translate(0, -.8, .06), '#15191a', g); return g; });
  return { root, body, arms, legs, torso };
}
// renderer + camera that follow their canvas, and a loop that sleeps off-screen
function mini(cv, { fov = 40, shadows = true } = {}) {
  const renderer = new THREE.WebGLRenderer({ canvas: cv, antialias: true, alpha: true, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2)); renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.shadowMap.enabled = shadows; renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(fov, 1, .1, 400);
  const fit = () => { const r = cv.getBoundingClientRect(); if (!r.width) return; renderer.setSize(r.width, r.height, false); camera.aspect = r.width / r.height; camera.updateProjectionMatrix(); W.onResize && W.onResize(r.width, r.height); };
  const W = { renderer, scene, camera, fit, onResize: null, tick: null };
  new ResizeObserver(fit).observe(cv); fit();
  let vis = true; new IntersectionObserver(([e]) => { vis = e.isIntersecting; }).observe(cv);
  const clock = new THREE.Clock();
  renderer.setAnimationLoop(() => { if (!vis || document.hidden) { clock.getDelta(); return; } const dt = Math.min(.05, clock.getDelta()); W.tick && W.tick(dt, clock.elapsedTime); renderer.render(scene, camera); });
  return W;
}
const addLights = (scene, { hemi = 1.3, sun = 2.4, ext = 18, pos = [-8, 18, 10] } = {}) => {
  scene.add(new THREE.HemisphereLight(0xeef8ff, 0x9fbf98, hemi));
  const k = new THREE.DirectionalLight(0xfff2da, sun); k.position.set(...pos); k.castShadow = true; k.shadow.mapSize.set(2048, 2048);
  Object.assign(k.shadow.camera, { left: -ext, right: ext, top: ext, bottom: -ext, near: 1, far: 80 }); k.shadow.bias = -.0005; k.shadow.normalBias = .02; scene.add(k); return k;
};
// grass with mown stripes and painted lines
function grass(w, h, stripes, lines, dark = false) {
  return tex(1024, Math.round(1024 * h / w), (g, W, H) => {
    for (let i = 0; i < stripes; i++) { g.fillStyle = i % 2 ? (dark ? '#2f8a3e' : '#3fa34d') : (dark ? '#36953f' : '#47ad55'); g.fillRect(0, i * H / stripes, W, H / stripes + 1); }
    for (let i = 0; i < 9000; i++) { g.fillStyle = Math.random() < .5 ? 'rgba(0,40,0,.07)' : 'rgba(255,255,220,.05)'; g.fillRect(Math.random() * W, Math.random() * H, 2 + Math.random() * 3, 2 + Math.random() * 5); }
    const sx = W / w, sz = H / h; g.strokeStyle = 'rgba(255,255,255,.92)'; g.lineWidth = Math.max(3, .12 * sx); g.lineCap = 'round';
    lines(g, (x) => (x + w / 2) * sx, (z) => (z + h / 2) * sz, sx);
  });
}
function adBoard(len, txt, col = '#0b1a12') {
  const t = tex(2048, 128, (g, w, h) => { g.fillStyle = col; g.fillRect(0, 0, w, h); g.font = 'italic 900 78px "Archivo", sans-serif'; g.textBaseline = 'middle'; let x = 20, i = 0; while (x < w) { g.fillStyle = i % 2 ? '#c8f53c' : '#ffffff'; g.fillText(txt[i % txt.length], x, h / 2 + 4); x += g.measureText(txt[i % txt.length]).width + 70; i++; } });
  t.wrapS = THREE.RepeatWrapping; t.repeat.x = len / 16;
  const m = new THREE.Mesh(new THREE.BoxGeometry(len, .9, .12), [mc('#111'), mc('#111'), mc('#111'), mc('#111'), new THREE.MeshBasicMaterial({ map: t, toneMapped: false }), mc('#111')]);
  m.userData.tex = t; return m;
}
// a stadium stand behind the action: sky, roof, tiers of seats with the site name picked out in them
function standTex(seatA, seatB, word) {
  return tex(2048, 1024, (g, w, h) => {
    const sky = g.createLinearGradient(0, 0, 0, h * .38); sky.addColorStop(0, '#8ec3ea'); sky.addColorStop(1, '#e4f0f4'); g.fillStyle = sky; g.fillRect(0, 0, w, h * .38);
    g.fillStyle = '#2b3531'; g.fillRect(0, h * .36, w, h * .05); g.fillStyle = '#c9d3cf'; g.fillRect(0, h * .41, w, 6);
    for (let i = 0; i < 26; i++) { const x = (i + .5) * w / 26; g.fillStyle = '#4a5550'; g.fillRect(x - 3, h * .3, 6, h * .08); }
    const top = h * .42, bot = h * .93, rows = 44;
    for (let r = 0; r < rows; r++) { const y = top + (bot - top) * r / rows, rh = (bot - top) / rows; g.fillStyle = r % 2 ? seatA : seatB; g.fillRect(0, y, w, rh); g.fillStyle = 'rgba(0,0,0,.16)'; g.fillRect(0, y + rh - 2, w, 2); }
    g.fillStyle = 'rgba(200,245,60,.42)'; g.font = 'italic 900 120px "Archivo", sans-serif'; g.textAlign = 'center'; g.fillText(word, w / 2, top + (bot - top) * .62);
    for (let x = 0; x < w; x += 14) { g.fillStyle = 'rgba(0,0,0,.08)'; g.fillRect(x, top, 1, bot - top); }
    // aisles
    [.18, .41, .64, .87].forEach((a) => { g.fillStyle = '#9aa59f'; g.fillRect(a * w - 8, top, 16, bot - top); });
    g.fillStyle = '#1b2420'; g.fillRect(0, bot, w, h - bot);
  });
}
const label = (draw, w = 512, h = 168, scale = 2.9) => {
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex(w, h, draw), transparent: true, depthTest: false })); s.renderOrder = 20; s.scale.set(scale, scale * h / w, 1); return s;
};

// ================================================================ SQUAD BUILDER
async function squad(el) {
  await three();
  const D = JSON.parse($('#sbdata').textContent), P = D.p, KITS = D.kits, byId = new Map(P.map((p) => [p.i, p]));
  const LIM = { GK: 2, DEF: 5, MID: 5, FWD: 3 }, MAXXI = { DEF: 5, MID: 5, FWD: 3 }, PREF = { GK: [0], DEF: [0, 1, 2, 3], MID: [0, 1, 2, 3], FWD: [0, 1] }, BUDGET = 1000, KEY = 'ffg_squad';
  const POSES = ['GK', 'DEF', 'MID', 'FWD'];
  let S = { picks: { GK: [], DEF: [], MID: [], FWD: [] }, cap: 0, rated: '' };
  try { const o = JSON.parse(localStorage.getItem(KEY)); if (o && o.picks) { POSES.forEach((k) => { S.picks[k] = (o.picks[k] || []).filter((i) => byId.has(i) && byId.get(i).p === k).slice(0, LIM[k]); }); S.cap = byId.has(o.cap) ? o.cap : 0; S.rated = o.rated || ''; } } catch (e) {}
  // a shared squad: /squad-builder/?t=<ids in base 36>_<captain>. It is shown without touching your own saved one.
  const QS = new URLSearchParams(location.search), note = $('#sb-note'), mate = (QS.get('t') || '').match(/^([0-9a-z]{1,4}(?:-[0-9a-z]{1,4}){10,14})(?:_([0-9a-z]{1,4}))?$/);
  let viewing = false;
  if (mate) {
    const pk = { GK: [], DEF: [], MID: [], FWD: [] };
    [...new Set(mate[1].split('-').map((x) => parseInt(x, 36)))].forEach((i) => { const p = byId.get(i); if (p && pk[p.p].length < LIM[p.p]) pk[p.p].push(i); });
    if (POSES.reduce((a, k) => a + pk[k].length, 0) >= 11) { viewing = true; S = { picks: pk, cap: byId.has(parseInt(mate[2], 36)) ? parseInt(mate[2], 36) : 0, rated: '' }; SH() && SH().track('challenge_open', { game: 'squad' }); }
    else if (note) { note.hidden = false; note.textContent = 'That shared squad could not be loaded, so here is yours.'; }
  }
  const target = viewing ? 0 : Math.min(300, Math.max(0, parseFloat(QS.get('beat')) || 0));
  const save = () => { if (viewing) return; try { const m = {}; ids().forEach((i) => { const p = byId.get(i); m[i] = [p.c, p.t, p.p]; }); S.m = m; localStorage.setItem(KEY, JSON.stringify(S)); } catch (e) {} };
  const ids = (pk = S.picks) => [].concat(pk.GK, pk.DEF, pk.MID, pk.FWD);
  const spent = (pk = S.picks) => ids(pk).reduce((a, i) => a + byId.get(i).c, 0);
  const club = (t, pk = S.picks) => ids(pk).filter((i) => byId.get(i).t === t).length;
  const why = (p) => { if (ids().includes(p.i)) return 'picked'; if (S.picks[p.p].length >= LIM[p.p]) return `You have ${LIM[p.p]} ${p.p} already`; if (club(p.t) >= 3) return `Three from ${p.t} already`; if (spent() + p.c > BUDGET) return `£${((spent() + p.c - BUDGET) / 10).toFixed(1)}m over budget`; return ''; };
  const pm = (c) => `£${(c / 10).toFixed(1)}m`;

  // best XI from the 15 (empty slots fill a 4-4-2 shape until real players take them)
  function lineup(pk = S.picks) {
    const sl = {};
    POSES.forEach((pos) => {
      const f = pk[pos].map((i) => ({ pos, id: i, sc: byId.get(i).x })).sort((a, b) => b.sc - a.sc);
      for (let j = f.length; j < LIM[pos]; j++) f.push({ pos, id: 0, j, sc: (PREF[pos].includes(j) ? -1 : -1.5) - j * .001 });
      sl[pos] = f;
    });
    const xi = [sl.GK[0], ...sl.DEF.slice(0, 3), ...sl.MID.slice(0, 2), sl.FWD[0]], cnt = { DEF: 3, MID: 2, FWD: 1 }, bench = [sl.GK[1]];
    [...sl.DEF.slice(3), ...sl.MID.slice(2), ...sl.FWD.slice(1)].sort((a, b) => b.sc - a.sc).forEach((s) => { if (xi.length < 11 && cnt[s.pos] < MAXXI[s.pos]) { xi.push(s); cnt[s.pos]++; } else bench.push(s); });
    return { xi, bench, form: [cnt.DEF, cnt.MID, cnt.FWD] };
  }
  function score(pk = S.picks, cap = S.cap) {
    const L = lineup(pk), xi = L.xi.filter((s) => s.id);
    const c = cap && xi.some((s) => s.id === cap) ? cap : (xi.slice().sort((a, b) => b.sc - a.sc)[0] || {}).id || 0;
    return { L, cap: c, pts: xi.reduce((a, s) => a + byId.get(s.id).x, 0) + (c ? byId.get(c).x : 0) };
  }
  // auto-pick: cheap bench, then the best 3-4-3 the money allows, then upgrade until nothing improves
  function autoPick() {
    const pk = { GK: [], DEF: [], MID: [], FWD: [] }, taken = new Set(), cl = {}, xiSet = new Set();
    const ok = (p) => !taken.has(p.i) && (cl[p.t] || 0) < 3 && !p.d && p.x6 > 0;
    const take = (p, xi) => { taken.add(p.i); cl[p.t] = (cl[p.t] || 0) + 1; pk[p.p].push(p.i); if (xi) xiSet.add(p.i); };
    const drop = (p) => { taken.delete(p.i); cl[p.t]--; pk[p.p] = pk[p.p].filter((i) => i !== p.i); xiSet.delete(p.i); };
    const val = (p) => p.x6 + 1.5 * p.x;
    ['GK', 'DEF', 'DEF', 'MID'].forEach((pos) => { const c = P.filter((p) => p.p === pos && ok(p)), m = Math.min(...c.map((p) => p.c)); const b = c.filter((p) => p.c <= m + 2).sort((a, b) => b.x6 - a.x6)[0]; if (b) take(b); });
    const need = { GK: 1, DEF: 3, MID: 4, FWD: 3 }; let bank = BUDGET - spent(pk);
    const cheapest = (pos, k) => P.filter((p) => p.p === pos && ok(p)).map((p) => p.c).sort((a, b) => a - b).slice(0, k).reduce((a, b) => a + b, 0);
    const minFill = () => POSES.reduce((a, pos) => a + (need[pos] > 0 ? cheapest(pos, need[pos]) : 0), 0);
    for (const p of P.filter((p) => p.x6 > 0).sort((a, b) => val(b) - val(a))) {
      if (!need[p.p] || !ok(p)) continue;
      need[p.p]--; if (bank - p.c - minFill() < 0) { need[p.p]++; continue; }
      take(p, true); bank -= p.c; if (POSES.every((k) => !need[k])) break;
    }
    for (let it = 0; it < 40; it++) {
      let best = null;
      P.forEach((q) => {
        if (!xiSet.has(q.i)) return;
        P.forEach((r) => { if (r.p !== q.p || taken.has(r.i) || r.d || r.c > bank + q.c || ((cl[r.t] || 0) - (r.t === q.t ? 1 : 0)) >= 3) return; const gain = val(r) - val(q); if (gain > .05 && (!best || gain > best.g)) best = { q, r, g: gain }; });
      });
      if (!best) break; drop(best.q); take(best.r, true); bank += best.q.c - best.r.c;
    }
    return pk;
  }
  let OPT = null; const opt = () => OPT || (OPT = score(autoPick(), 0).pts);
  const rating = (pts) => Math.max(40, Math.min(99, Math.round(40 + 55 * pts / Math.max(1, opt()))));
  const grade = (r) => (r >= 93 ? 'World class' : r >= 86 ? 'Title contenders' : r >= 78 ? 'Top four' : r >= 68 ? 'Mid-table' : 'Relegation scrap');

  // ---- scene
  const cv = $('#sbc', el), stage = $('.sb-stage', el), W = mini(cv, { fov: 38 }), { scene, camera } = W;
  addLights(scene, { ext: 20 });
  const PW = 32, PD = 28;
  const pitch = new THREE.Mesh(new THREE.PlaneGeometry(PW, PD), new THREE.MeshStandardMaterial({ roughness: .92, map: grass(PW, PD, 12, (g, X, Z, s) => {
    g.strokeRect(X(-13.5), Z(-12), X(13.5) - X(-13.5), Z(11.2) - Z(-12)); // touchlines, goal line at z=11.2
    g.beginPath(); g.moveTo(X(-13.5), Z(-8.5)); g.lineTo(X(13.5), Z(-8.5)); g.stroke(); // halfway
    g.beginPath(); g.arc(X(0), Z(-8.5), 3.6 * s, 0, Math.PI); g.stroke(); // centre circle (our half)
    g.strokeRect(X(-8), Z(5.6), 16 * s, 5.6 * s); g.strokeRect(X(-3.6), Z(9.3), 7.2 * s, 1.9 * s); // boxes
    g.beginPath(); g.arc(X(0), Z(7.2), 3.6 * s, Math.PI * 1.17, Math.PI * 1.83); g.stroke();
    g.fillStyle = '#fff'; g.beginPath(); g.arc(X(0), Z(7.6), .16 * s, 0, 7); g.fill(); g.beginPath(); g.arc(X(0), Z(-8.5), .16 * s, 0, 7); g.fill();
  }) }));
  pitch.rotation.x = -Math.PI / 2; pitch.position.z = 1; pitch.receiveShadow = true; scene.add(pitch);
  const apron = new THREE.Mesh(new THREE.PlaneGeometry(120, 120), mc('#2f6e3a')); apron.rotation.x = -Math.PI / 2; apron.position.y = -.02; apron.receiveShadow = true; scene.add(apron);
  // bench strip in front, ad boards behind
  const benchPad = new THREE.Mesh(new THREE.BoxGeometry(17, .22, 3), new THREE.MeshStandardMaterial({ color: '#0b1a12', roughness: .4, metalness: .2 })); benchPad.position.set(0, .11, 13.9); benchPad.receiveShadow = true; scene.add(benchPad);
  const benchTag = label((g, w, h) => { g.fillStyle = '#c8f53c'; rr(g, 4, 4, w - 8, h - 8, 40); g.fill(); g.fillStyle = '#0b1a12'; g.textAlign = 'center'; g.font = 'italic 900 70px "Archivo", sans-serif'; g.fillText('BENCH', w / 2, 112); }, 400, 150, 1.5);
  benchTag.position.set(-8.2, .9, 15.2); scene.add(benchTag);
  const boards = [];
  [[0, -12.4, 0, 30], [-15.4, 0, Math.PI / 2, 26], [15.4, 0, -Math.PI / 2, 26]].forEach(([x, z, ry, len]) => { const b = adBoard(len, ['FANTASY FORM GUIDE', 'SQUAD BUILDER', 'GW' + D.gw]); b.position.set(x, .45, z); b.rotation.y = ry; scene.add(b); boards.push(b); });

  // ---- camera: camera-controls for a smooth, limited orbit (falls back to a fixed view)
  let cc = null;
  const look0 = new THREE.Vector3(0, 0, 3.6), look1 = new THREE.Vector3(0, 0, 4.6);
  const camPos = () => (cv.clientWidth < 620 ? [0, 30, 34] : [0, 21.5, 28.5]);
  camera.position.set(...camPos()); camera.lookAt(look0);
  try {
    const CC = (await import('https://cdn.jsdelivr.net/npm/camera-controls@3.1.2/dist/camera-controls.module.min.js')).default;
    CC.install({ THREE });
    cc = new CC(camera, cv);
    const A = CC.ACTION; cc.mouseButtons.wheel = A.NONE; cc.mouseButtons.right = A.NONE; cc.mouseButtons.middle = A.NONE;
    if (coarse) { cc.touches.one = A.NONE; cc.touches.two = A.NONE; cc.touches.three = A.NONE; }
    cc.smoothTime = .35; cc.draggingSmoothTime = .14; cc.azimuthRotateSpeed = .6; cc.polarRotateSpeed = .5;
    cc.minAzimuthAngle = -.65; cc.maxAzimuthAngle = .65; cc.minPolarAngle = .42; cc.maxPolarAngle = 1.12;
    cc.setLookAt(...camPos(), look0.x, look0.y, look0.z, false);
    cc.minDistance = cc.maxDistance = cc.distance;
    if (coarse) cv.style.touchAction = 'pan-y';
  } catch (e) { cc = null; }
  W.onResize = () => { const lk = narrow() ? look1 : look0; if (cc) { cc.minDistance = 0; cc.maxDistance = Infinity; cc.setLookAt(...camPos(), lk.x, lk.y, lk.z, false); cc.minDistance = cc.maxDistance = cc.distance; } else { camera.position.set(...camPos()); camera.lookAt(lk); } if (slots.size) sync(); };

  // ---- the players on the pitch
  const ROWZ = { GK: 8.7, DEF: 4.7, MID: .5, FWD: -3.9 };
  const slots = new Map(); // key -> {grp, f, lab, key, id, pos, tgt, vy, born, cheer}
  const hits = [];
  const ringGeo = new THREE.TorusGeometry(.62, .05, 8, 48), hitGeo = new THREE.CylinderGeometry(.62, .62, 2.1, 10);
  const hitMat = new THREE.MeshBasicMaterial({ visible: false });
  const ringMat = new THREE.MeshBasicMaterial({ color: '#c8f53c', transparent: true, opacity: .85, toneMapped: false });
  const ghostMat = new THREE.MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: .22, depthWrite: false });
  const kitOf = (p) => { const k = KITS[p.t] || { shirt: '#0fa356', shorts: '#fff', socks: '#0fa356' }; return p.p === 'GK' ? { shirt: k.gk || '#e0a800', shorts: '#15191a', socks: k.gk || '#e0a800', glove: '#f4f4f0' } : k; };
  function nameTag(p, isCap) {
    const k = kitOf(p);
    return label((g, w, h) => {
      g.shadowColor = 'rgba(0,0,0,.35)'; g.shadowBlur = 14; g.shadowOffsetY = 4;
      g.fillStyle = 'rgba(11,26,18,.92)'; rr(g, 8, 8, w - 16, h - 22, 30); g.fill(); g.shadowColor = 'transparent';
      g.fillStyle = k.shirt; rr(g, 8, 8, 22, h - 22, [30, 0, 0, 30]); g.fill();
      const nm = p.n.toUpperCase(); g.fillStyle = '#fff'; fitFont(g, nm, w - (isCap ? 150 : 80), 62); g.fillText(nm, 48, 76);
      g.fillStyle = '#c8f53c'; g.font = '700 30px "Archivo", sans-serif'; g.fillText(`${p.t} · ${pm(p.c)} · ${(p.x * (isCap ? 2 : 1)).toFixed(1)} PTS${isCap ? ' ×2' : ''}`, 48, 124);
      if (isCap) { g.fillStyle = '#c8f53c'; g.beginPath(); g.arc(w - 64, 70, 42, 0, 7); g.fill(); g.fillStyle = '#0b1a12'; g.textAlign = 'center'; g.font = 'italic 900 56px "Archivo", sans-serif'; g.fillText('C', w - 66, 90); g.textAlign = 'left'; }
    }, 512, 168, cv.clientWidth < 620 ? 3.75 : 3.5);
  }
  function emptyTag(pos) {
    return label((g, w, h) => { g.fillStyle = 'rgba(255,255,255,.9)'; rr(g, 6, 6, w - 12, h - 12, 46); g.fill(); g.fillStyle = '#0b1a12'; g.textAlign = 'center'; g.font = '900 54px "Archivo", sans-serif'; g.fillText('+ ' + pos, w / 2, 76); }, 280, 112, cv.clientWidth < 620 ? 2.3 : 1.5);
  }
  function makeSlot(key, s) {
    const grp = new THREE.Group(); scene.add(grp);
    const hit = new THREE.Mesh(hitGeo, hitMat); hit.position.y = 1.05; hit.userData.key = key; grp.add(hit); hits.push(hit);
    const o = { key, id: s.id, pos: s.pos, grp, hit, tgt: new THREE.Vector3(), vy: 0, born: 0, cheer: 0, lift: 0 };
    if (s.id) {
      const p = byId.get(s.id); o.f = figure(kitOf(p), s.id); grp.add(o.f.root);
      o.arm = new THREE.Mesh(new THREE.CylinderGeometry(.095, .095, .08, 16), new THREE.MeshStandardMaterial({ color: '#c8f53c', emissive: '#c8f53c', emissiveIntensity: .5 })); o.arm.position.y = -.12; o.arm.visible = false; o.f.arms[0].add(o.arm);
    } else {
      const ring = new THREE.Mesh(ringGeo, ringMat); ring.rotation.x = -Math.PI / 2; ring.position.y = .03; grp.add(ring); o.ring = ring;
      const disc = new THREE.Mesh(new THREE.CircleGeometry(.6, 32), ghostMat); disc.rotation.x = -Math.PI / 2; disc.position.y = .02; grp.add(disc);
      o.lab = emptyTag(s.pos); o.lab.position.y = .9; grp.add(o.lab);
    }
    slots.set(key, o); return o;
  }
  function killSlot(o, now) {
    slots.delete(o.key); hits.splice(hits.indexOf(o.hit), 1);
    const g = G();
    if (g && !reduce && now) g.to(o.grp.scale, { x: .01, y: .01, z: .01, duration: .3, ease: 'back.in(2)', onComplete: () => scene.remove(o.grp) }); else scene.remove(o.grp);
  }
  const narrow = () => cv.clientWidth < 620;
  const rowX = (i, n, gap) => (i - (n - 1) / 2) * Math.min(narrow() ? 4.1 : gap, (narrow() ? 17.5 : 23) / n);
  let capNow = 0;
  function sync(dropId) {
    const sc = score(), L = sc.L; capNow = sc.cap;
    const want = [];
    POSES.forEach((pos) => { const r = L.xi.filter((s) => s.pos === pos); r.forEach((s, i) => want.push({ s, x: rowX(i, r.length, 5.4), z: ROWZ[pos], bench: false })); });
    L.bench.forEach((s, i) => want.push({ s, x: (i - 1.5) * (narrow() ? 3.4 : 3.6), z: 13.9, bench: true }));
    const keys = new Set(want.map((w) => (w.s.id ? 'p' + w.s.id : 'e' + w.s.pos + w.s.j)));
    [...slots.values()].forEach((o) => { if (!keys.has(o.key)) killSlot(o, true); });
    want.forEach((w) => {
      const key = w.s.id ? 'p' + w.s.id : 'e' + w.s.pos + w.s.j;
      let o = slots.get(key), fresh = false;
      if (!o) { o = makeSlot(key, w.s); fresh = true; }
      o.tgt.set(w.x, w.bench ? .22 : 0, w.z); o.bench = w.bench;
      o.grp.scale.setScalar(w.bench ? .86 : 1);
      if (fresh) { o.grp.position.copy(o.tgt); if (w.s.id === dropId && !reduce) { o.grp.position.y = 9; o.vy = 0; o.dropping = true; } }
      if (w.s.id) {
        const isCap = w.s.id === capNow && !w.bench;
        if (o.capShown !== isCap || !o.lab) { if (o.lab) { o.grp.remove(o.lab); o.lab.material.map.dispose(); } o.lab = nameTag(byId.get(w.s.id), isCap); o.lab.position.y = 2.7; o.grp.add(o.lab); o.capShown = isCap; }
        o.arm.visible = isCap; o.lab.material.opacity = w.bench ? .8 : 1;
      }
    });
  }
  // landing puff
  const puffs = [];
  function puff(at) {
    const m = new THREE.Mesh(new THREE.RingGeometry(.3, .55, 40), new THREE.MeshBasicMaterial({ color: '#c8f53c', transparent: true, opacity: .9, toneMapped: false, depthWrite: false, side: THREE.DoubleSide }));
    m.rotation.x = -Math.PI / 2; m.position.set(at.x, .05, at.z); scene.add(m); puffs.push({ m, age: 0 });
  }
  let T = 0;
  W.tick = (dt, t) => {
    T = t; cc && cc.update(dt);
    boards.forEach((b, i) => { b.userData.tex.offset.x = (t * (i ? .03 : .05)) % 1; });
    slots.forEach((o) => {
      if (o.dropping) {
        o.vy -= 38 * dt; o.grp.position.y += o.vy * dt;
        if (o.grp.position.y <= o.tgt.y) { o.grp.position.y = o.tgt.y; if (Math.abs(o.vy) > 4) { o.vy *= -.32; if (!o.landed) { o.landed = true; puff(o.grp.position); o.cheer = t + 1.4; } } else { o.vy = 0; o.dropping = false; } }
        o.grp.position.x += (o.tgt.x - o.grp.position.x) * Math.min(1, dt * 8); o.grp.position.z += (o.tgt.z - o.grp.position.z) * Math.min(1, dt * 8);
      } else o.grp.position.lerp(o.tgt, Math.min(1, dt * 6));
      if (o.f) {
        const ph = o.id * .37, cheer = o.cheer > t || (o.capShown && (t + ph) % 6 < 1.1);
        const k = Math.sin(t * (cheer ? 9 : 2.2) + ph);
        o.f.root.position.y = (cheer ? Math.abs(Math.sin(t * 8 + ph)) * .38 : 0) + o.lift;
        o.f.arms.forEach((a, j) => { a.rotation.x = cheer ? -2.8 + k * .2 : -.15 + Math.sin(t * 2.2 + ph + j * 3) * .12; a.rotation.z = (j ? 1 : -1) * (cheer ? .35 : .1); });
        o.f.legs.forEach((l, j) => { l.rotation.x = cheer ? Math.sin(t * 8 + j * 3) * .3 : 0; });
        o.f.root.rotation.y = Math.sin(t * .5 + ph) * .25;
        if (o.lab) o.lab.position.y = 2.7 + Math.sin(t * 1.6 + ph) * .05 + o.lift;
        o.lift += ((o === hover ? .25 : 0) - o.lift) * Math.min(1, dt * 10);
      } else if (o.lab) { o.lab.position.y = .95 + Math.sin(t * 2.4 + o.tgt.x) * .08; o.ring.scale.setScalar(1 + Math.sin(t * 3 + o.tgt.x) * .06 + (o === hover ? .25 : 0)); }
    });
    for (let i = puffs.length - 1; i >= 0; i--) { const p = puffs[i]; p.age += dt; p.m.scale.setScalar(1 + p.age * 6); p.m.material.opacity = Math.max(0, .9 - p.age * 1.6); if (p.age > .6) { scene.remove(p.m); puffs.splice(i, 1); } }
  };

  // ---- HUD
  const hudPts = $('#sb-pts'), hudBank = $('#sb-bank'), hudN = $('#sb-n'), bar = $('#sb-barf');
  let shownPts = 0;
  const versus = (pts) => (pts > target + .05 ? `You beat your mate by ${(pts - target).toFixed(1)}` : pts < target - .05 ? `Your mate is ahead by ${(target - pts).toFixed(1)}` : 'Level with your mate');
  function hud() {
    const { pts } = score(), n = ids().length, left = BUDGET - spent();
    if (note && viewing) {
      note.hidden = false; note.innerHTML = `<span><b>A mate's squad: ${pts.toFixed(1)} projected points.</b> Your own squad is safe.</span><a class="btn hot" href="/squad-builder/?beat=${pts.toFixed(1)}">Build one to beat it</a>`;
    } else if (note && target) { note.hidden = false; note.textContent = n === 15 ? versus(pts) + '.' : `Squad to beat: ${target.toFixed(1)} projected points. Pick all 15 to settle it.`; }
    const g = G(); const o = { v: shownPts };
    if (g && !reduce) g.to(o, { v: pts, duration: .8, ease: 'power3.out', onUpdate: () => { hudPts.textContent = o.v.toFixed(1); } }); else hudPts.textContent = pts.toFixed(1);
    if (g && pts > shownPts + .05 && !reduce) g.fromTo(hudPts, { scale: 1.25 }, { scale: 1, duration: .6, ease: 'elastic.out(1,.4)' });
    shownPts = pts;
    hudBank.textContent = pm(left); hudN.textContent = `${n}/15`;
    bar.style.width = Math.min(100, spent() / BUDGET * 100) + '%'; bar.parentElement.classList.toggle('low', left < 40);
  }

  // ---- picker list
  const list = $('#sb-list'), qEl = $('#sb-q'), sortEl = $('#sb-sort'); let posV = '';
  function renderList() {
    const q = qEl.value.trim().toLowerCase(), k = sortEl.value;
    const v = (p) => (k === 'v' ? p.x6 / p.c : k === 'c' ? p.c : p[k]);
    const rows = P.filter((p) => (!posV || p.p === posV) && (!q || p.n.toLowerCase().includes(q) || p.t.toLowerCase().startsWith(q))).sort((a, b) => v(b) - v(a)).slice(0, 150);
    list.innerHTML = rows.map((p) => {
      const w = why(p), kit = kitOf(p), alt = kit.stripe || kit.band || kit.sleeve || kit.shorts;
      return `<li data-i="${p.i}" class="${w === 'picked' ? 'in' : w ? 'no' : ''}"${w && w !== 'picked' ? ` title="${esc(w)}"` : ''}><span class="sb-kit" style="--s:${kit.shirt};--t:${alt}"></span><span class="sb-nm"><b>${esc(p.n)}</b><i>${p.t} · ${p.p}${p.d ? ' · <em>doubt</em>' : ''}</i></span><span class="sb-num"><b>${pm(p.c)}</b><i>${(k === 'x' ? p.x : p.x6).toFixed(1)} pts</i></span><button type="button" aria-label="${w === 'picked' ? 'Remove' : 'Add'} ${esc(p.n)}">${w === 'picked' ? '−' : '+'}</button></li>`;
    }).join('') || '<li class="sb-none">No players match</li>';
  }
  $$('#sb-pos button').forEach((b) => b.addEventListener('click', () => { $$('#sb-pos button').forEach((o) => o.classList.remove('on')); b.classList.add('on'); posV = b.dataset.v; renderList(); }));
  qEl.addEventListener('input', renderList); sortEl.addEventListener('change', renderList);
  const toast = (m) => { const s = SH(); if (s && s.toast) s.toast(m); };
  list.addEventListener('click', (e) => {
    const li = e.target.closest('li[data-i]'); if (!li) return;
    const p = byId.get(+li.dataset.i), w = why(p);
    if (w === 'picked') { remove(p.i); return; }
    if (w) { toast(w); const g = G(); if (g) g.fromTo(li, { x: -8 }, { x: 0, duration: .5, ease: 'elastic.out(1,.3)' }); return; }
    add(p, li);
  });
  const locked = () => { if (viewing) toast('This is a mate\'s squad. Build your own to make changes'); return viewing; };
  function add(p, from, quiet) {
    if (locked()) return;
    S.picks[p.p].push(p.i); save(); sync(p.i); if (!quiet) { hud(); renderList(); }
    const r = from && from.getBoundingClientRect ? from.getBoundingClientRect() : null;
    if (!quiet) { FX().play('ui_pop', .35, 1.1); dispatchEvent(new CustomEvent('ffg:poke', { detail: { what: 'Signed ' + p.n, x: r ? r.left + r.width / 2 : null, y: r ? r.top : null } })); }
    if (!quiet) punch();
    if (!quiet && ids().length === 15) setTimeout(reveal, 900);
  }
  function remove(id) {
    if (locked()) return;
    const p = byId.get(id); S.picks[p.p] = S.picks[p.p].filter((i) => i !== id); if (S.cap === id) S.cap = 0; save(); sync(); hud(); renderList(); FX().play('ui_whoosh', .3);
  }
  function punch() { const g = G(); if (!g || reduce) return; const o = { f: 38 }; g.timeline().to(o, { f: 35.5, duration: .18, ease: 'power2.out', onUpdate: () => { camera.fov = o.f; camera.updateProjectionMatrix(); } }).to(o, { f: 38, duration: .7, ease: 'elastic.out(1,.5)', onUpdate: () => { camera.fov = o.f; camera.updateProjectionMatrix(); } }); }

  // ---- tap a player for the menu, tap an empty slot to filter the list
  const menu = $('#sb-menu'), ray = new THREE.Raycaster(), m2 = new THREE.Vector2();
  let hover = null, down = null;
  const pick = (e) => { const r = cv.getBoundingClientRect(); m2.set((e.clientX - r.left) / r.width * 2 - 1, -(e.clientY - r.top) / r.height * 2 + 1); ray.setFromCamera(m2, camera); const h = ray.intersectObjects(hits, false)[0]; return h ? slots.get(h.object.userData.key) : null; };
  cv.addEventListener('pointermove', (e) => { if (coarse) return; hover = pick(e); cv.style.cursor = hover ? 'pointer' : 'grab'; });
  cv.addEventListener('pointerleave', () => { hover = null; });
  cv.addEventListener('pointerdown', (e) => { down = [e.clientX, e.clientY]; });
  cv.addEventListener('pointerup', (e) => {
    if (!down || Math.hypot(e.clientX - down[0], e.clientY - down[1]) > 7) return; down = null;
    const o = pick(e); menu.hidden = true; if (!o) return;
    const sr = stage.getBoundingClientRect(), x = e.clientX - sr.left, y = e.clientY - sr.top;
    if (!o.id) {
      posV = o.pos; $$('#sb-pos button').forEach((b) => b.classList.toggle('on', b.dataset.v === posV)); renderList();
      const pickEl = $('.sb-pick', el); pickEl.classList.remove('sb-flash'); void pickEl.offsetWidth; pickEl.classList.add('sb-flash');
      if (innerWidth <= 900) pickEl.scrollIntoView({ behavior: 'smooth', block: 'start' });
      FX().play('ui_click', .3); return;
    }
    const p = byId.get(o.id), canCap = !o.bench && o.id !== capNow;
    menu.innerHTML = `<h4>${esc(p.n)}</h4><p>${p.t} · ${p.p} · ${pm(p.c)} · ${p.x.toFixed(1)} pts this week</p>${canCap ? '<button data-a="cap" type="button">Make captain</button>' : o.bench ? '<p class="sb-m-note">On the bench: he starts if he outscores a starter</p>' : '<p class="sb-m-note">Your captain: his points count double</p>'}<button data-a="rm" type="button">Remove</button>${p.s ? `<a href="/players/${p.s}/">Player page →</a>` : ''}`;
    menu.style.left = Math.max(100, Math.min(sr.width - 100, x)) + 'px'; menu.style.top = Math.max(150, y) + 'px'; menu.hidden = false;
    menu.dataset.id = o.id;
    const g = G(); if (g && !reduce) g.fromTo(menu, { scale: .85, opacity: 0 }, { scale: 1, opacity: 1, duration: .35, ease: 'back.out(2)' });
    o.cheer = T + .8;
  });
  menu.addEventListener('click', (e) => {
    const b = e.target.closest('button[data-a]'); if (!b) return; const id = +menu.dataset.id; menu.hidden = true;
    if (b.dataset.a === 'rm') remove(id);
    if (b.dataset.a === 'cap' && !locked()) { S.cap = id; save(); sync(); hud(); const o = slots.get('p' + id); if (o) o.cheer = T + 2; FX().play('ui_coin', .4); FX().pop && FX().pop(e.clientX, e.clientY, 30, true); toast(byId.get(id).n + ' wears the armband'); }
  });
  document.addEventListener('pointerdown', (e) => { if (!menu.hidden && !menu.contains(e.target) && e.target !== cv) menu.hidden = true; });

  // ---- buttons
  let busy = false;
  $('#sb-auto').addEventListener('click', () => {
    if (busy || locked()) return; busy = true; menu.hidden = true;
    const pk = autoPick(); S.picks = { GK: [], DEF: [], MID: [], FWD: [] }; S.cap = 0; sync(); hud(); renderList();
    const order = POSES.flatMap((pos) => pk[pos].map((i) => byId.get(i)));
    order.forEach((p, k) => setTimeout(() => { add(p, null, true); FX().play('ui_click', .25, .9 + k * .04); if (k === order.length - 1) { hud(); renderList(); busy = false; setTimeout(reveal, 1000); } else hud(); }, reduce ? 0 : 140 + k * 120));
  });
  $('#sb-clear').addEventListener('click', () => { if (locked()) return; S.picks = { GK: [], DEF: [], MID: [], FWD: [] }; S.cap = 0; save(); sync(); hud(); renderList(); FX().play('ui_whoosh', .3); });
  const squadPath = (base) => `${base}?t=${ids().map((i) => i.toString(36)).join('-')}_${score().cap.toString(36)}`;
  const shareSquad = () => {
    const sh = SH(); if (!sh) return;
    if (ids().length < 11) { toast('Pick at least 11 players first'); return; }
    sh.link(viewing ? `Rate this FPL squad: ${score().pts.toFixed(1)} projected points. Can you beat it?` : `Rate my FPL squad: ${score().pts.toFixed(1)} projected points for Gameweek ${D.gw}. Can you beat it?`, squadPath('/squad/'), 'squad');
  };
  $('#sb-share').addEventListener('click', shareSquad);
  $('#sb-pic').addEventListener('click', () => {
    const sh = SH(); if (!sh) return;
    const sc = score(), L = sc.L, n = ids().length;
    if (n < 11) { toast('Pick at least 11 players first'); return; }
    const c = sh.drawCard({ kicker: `Gameweek ${D.gw} squad · ${L.form.join('-')}`, title: 'My XI', score: sc.pts.toFixed(1), url: 'fantasyformguide.com/squad-builder', draw: (g, F, Wd) => {
      const rows = [['FWD', 470], ['MID', 640], ['DEF', 810], ['GK', 980]];
      rows.forEach(([pos, y]) => {
        const r = L.xi.filter((s) => s.pos === pos && s.id), gap = Math.min(200, 940 / Math.max(1, r.length));
        r.forEach((s, i) => {
          const p = byId.get(s.id), k = kitOf(p), x = Wd / 2 + (i - (r.length - 1) / 2) * gap, cap = s.id === sc.cap;
          g.fillStyle = k.shirt; g.beginPath(); g.moveTo(x - 46, y - 70); g.lineTo(x - 18, y - 84); g.lineTo(x + 18, y - 84); g.lineTo(x + 46, y - 70); g.lineTo(x + 34, y - 44); g.lineTo(x + 28, y - 50); g.lineTo(x + 28, y); g.lineTo(x - 28, y); g.lineTo(x - 28, y - 50); g.lineTo(x - 34, y - 44); g.closePath(); g.fill();
          g.strokeStyle = 'rgba(11,26,18,.25)'; g.lineWidth = 3; g.stroke();
          if (cap) { g.fillStyle = '#c8f53c'; g.beginPath(); g.arc(x + 36, y - 82, 22, 0, 7); g.fill(); g.fillStyle = '#0b1a12'; g.font = F(900, 28, 1); g.textAlign = 'center'; g.fillText('C', x + 35, y - 72); }
          g.fillStyle = '#0b1a12'; g.textAlign = 'center'; let fs = 30; do { g.font = F(900, fs); fs -= 2; } while (g.measureText(p.n.toUpperCase()).width > gap - 14 && fs > 16); g.fillText(p.n.toUpperCase(), x, y + 38);
          g.fillStyle = '#0fa356'; g.font = F(800, 24); g.fillText((p.x * (cap ? 2 : 1)).toFixed(1) + ' pts', x, y + 68); g.textAlign = 'left';
        });
      });
      g.fillStyle = '#66786d'; g.font = F(700, 26); g.textAlign = 'center';
      g.fillText('Bench: ' + L.bench.filter((s) => s.id).map((s) => byId.get(s.id).n).join(', '), Wd / 2, 1110); g.textAlign = 'left';
    } });
    sh.shareImage(c, `My FPL XI for Gameweek ${D.gw}: ${sc.pts.toFixed(1)} projected points. Beat it: https://fantasyformguide.com${squadPath('/squad/')}`, 'ffg-squad.png');
  });
  soundChip($('.sb-tools', el));

  // ---- the rating reveal when the 15 is complete
  function reveal() {
    if (ids().length !== 15 || $('.sb-rate', stage)) return;
    const { pts } = score(), r = rating(pts), day = new Date().toDateString();
    const ov = document.createElement('div'); ov.className = 'sb-rate';
    ov.innerHTML = `<div><i>Squad rating</i><b>0</b><em>${grade(r)}</em><p>${pts.toFixed(1)} projected points this gameweek${target ? `<br>${versus(pts)}` : ''}</p><div class="sb-rate-b"><button class="btn hot" type="button" data-link-share>Share my squad</button><button class="btn ghost" type="button" data-ok>Done</button></div></div>`;
    stage.appendChild(ov);
    const num = $('b', ov), g = G();
    if (g && !reduce) { const o = { v: 0 }; g.fromTo(ov.firstChild, { scale: .6, opacity: 0 }, { scale: 1, opacity: 1, duration: .6, ease: 'back.out(1.8)' }); g.to(o, { v: r, duration: 1.6, ease: 'power2.out', delay: .2, onUpdate: () => { num.textContent = Math.round(o.v); }, onComplete: () => { FX().celebrate && FX().celebrate(); FX().play('ui_levelup', .45); } }); if (window.ScrambleTextPlugin) g.from($('em', ov), { duration: 1.4, delay: .4, scrambleText: { text: grade(r), chars: 'ABCDEFGHIJKLMNOPQRSTUVWXYZ', speed: .5 } }); }
    else num.textContent = r;
    slots.forEach((o) => { if (o.f) o.cheer = T + 2.4; });
    let paid = false; const pay = () => { if (paid) return; paid = true; if (S.rated !== day) { S.rated = day; save(); game({ pts: 30, why: 'Squad complete', badge: 'gaffer' }); } };
    const close = () => { pay(); if (g) g.to(ov, { opacity: 0, duration: .25, onComplete: () => ov.remove() }); else ov.remove(); };
    $('[data-link-share]', ov).addEventListener('click', shareSquad); $('[data-ok]', ov).addEventListener('click', close); ov.addEventListener('click', (e) => { if (e.target === ov) close(); }); setTimeout(pay, 7000);
  }

  W.onResize(); sync(); hud(); renderList();
  if (!ids().length) setTimeout(() => { const h = $('.sb-hint', el); if (h) h.classList.add('on'); }, 1200);
}

// ================================================================ F1 LIGHTS OUT
async function lights(el) {
  const pods = $$('.lo-pod', el), read = $('.lo-t', el), msg = $('.lo-msg', el), bestEl = $('.lo-best b', el), tierEl = $('.lo-tier', el), shareB = $('.lo-share', el), pad = $('.lo-pad', el);
  const KEY = 'ffg_lights'; let best = +localStorage.getItem(KEY) || 0;
  const show = () => { bestEl.textContent = best ? (best / 1000).toFixed(3) + 's' : '–'; shareB.hidden = !best; };
  show(); soundChip($('.lo-foot', el));
  const TIERS = [[170, 'Alien reflexes', 'Quicker than most of the grid'], [210, 'Pole sitter', 'Right with the fastest F1 starters'], [250, 'Points finish', 'A good, clean getaway'], [320, 'Midfield', 'You lost a couple of places into turn one'], [9e9, 'Asleep on the grid', 'Everyone has gone past you']];
  const tier = (ms) => TIERS.find((t) => ms < t[0]);
  let st = 'idle', timers = [], outAt = 0, last = 0;
  const clear = () => { timers.forEach(clearTimeout); timers = []; };
  const set = (n) => pods.forEach((p, i) => p.classList.toggle('on', i < n));
  function start() {
    clear(); st = 'lighting'; set(0); el.classList.remove('jump', 'done'); read.textContent = '0.000'; tierEl.textContent = ''; msg.textContent = 'Wait for the lights to go out…';
    FX().load && FX().load(['f1_pass']);
    for (let i = 1; i <= 5; i++) timers.push(setTimeout(() => { set(i); FX().play('ui_click', .5, .55); if (navigator.vibrate) try { navigator.vibrate(12); } catch (e) {} }, i * 1000));
    timers.push(setTimeout(() => { st = 'armed'; set(0); outAt = performance.now(); msg.textContent = 'GO!'; }, 5000 + 400 + Math.random() * 2600));
  }
  function hit() {
    if (st === 'idle' || st === 'done') { start(); return; }
    if (st === 'lighting') {
      clear(); st = 'done'; set(0); el.classList.add('jump'); read.textContent = 'JUMP START'; tierEl.textContent = 'Drive-through penalty'; msg.textContent = 'You went before the lights went out. Tap to try again.';
      FX().play('ui_whoosh', .4, .7); const g = G(); if (g && !reduce) g.fromTo(pad, { x: -10 }, { x: 0, duration: .6, ease: 'elastic.out(1,.25)' }); return;
    }
    if (st === 'armed') {
      const ms = performance.now() - outAt; st = 'done'; last = ms; el.classList.add('done');
      const t = tier(ms), g = G(); FX().play('f1_pass', .5, 1.05);
      if (g && !reduce) { const o = { v: 0 }; g.to(o, { v: ms, duration: .7, ease: 'power3.out', onUpdate: () => { read.textContent = (o.v / 1000).toFixed(3) + 's'; } }); } else read.textContent = (ms / 1000).toFixed(3) + 's';
      tierEl.textContent = t[1]; msg.textContent = t[2] + '. Tap to go again.';
      const r = pad.getBoundingClientRect();
      if (!best || ms < best) { const first = !best; best = Math.round(ms); localStorage.setItem(KEY, best); show(); if (!first) { FX().celebrate && FX().celebrate(); tierEl.textContent += ' · New best!'; } game({ pts: first ? 10 : 15, why: first ? 'Lights out' : 'New best', x: r.left + r.width / 2, y: r.top + 40 }); }
      if (ms < 250) game({ pts: 0, badge: 'quickdraw' });
    }
  }
  pad.addEventListener('pointerdown', (e) => { if (e.button > 0) return; e.preventDefault(); hit(); });
  el.addEventListener('keydown', (e) => { if (e.code === 'Space' || e.key === 'Enter') { e.preventDefault(); hit(); } });
  shareB.addEventListener('click', () => {
    const sh = SH(); if (!sh || !best) return; const t = tier(best);
    const c = sh.drawCard({ kicker: 'Lights out reaction test', title: t[1], score: (best / 1000).toFixed(3) + 's', scoreCol: '#e10600', url: 'fantasyformguide.com/f1', draw: (g, F, Wd) => {
      for (let i = 0; i < 5; i++) { const x = 170 + i * 185; g.fillStyle = '#0b1a12'; g.beginPath(); g.roundRect(x - 70, 470, 140, 330, 30); g.fill(); [560, 720].forEach((y) => { g.fillStyle = '#2a0e0e'; g.beginPath(); g.arc(x, y, 52, 0, 7); g.fill(); }); }
      g.fillStyle = '#0b1a12'; g.font = F(800, 44); g.textAlign = 'center'; g.fillText(t[2], Wd / 2, 900); g.fillStyle = '#66786d'; g.font = F(700, 34); g.fillText('F1 drivers react in around 0.2 seconds', Wd / 2, 970); g.fillText('Can you beat me?', Wd / 2, 1030); g.textAlign = 'left';
    } });
    sh.shareImage(c, `My F1 lights-out reaction: ${(best / 1000).toFixed(3)}s (${t[1]}). Beat it: https://fantasyformguide.com/f1/`, 'ffg-lights-out.png');
  });
}

// ================================================================ PENALTY SHOOTOUT (Rapier)
async function penalty(el) {
  await three();
  const cv = $('canvas', el), msg = $('.pk-msg', el), dots = $$('.pk-dots i', el), again = $('.pk-again', el), shareB = $('.pk-share', el), dareB = $('.pk-dare', el);
  soundChip($('.pk-foot', el));
  const W = mini(cv, { fov: 40 }), { scene, camera } = W;
  scene.fog = new THREE.Fog(0xcfe3d2, 40, 90);
  addLights(scene, { ext: 14, pos: [-6, 16, 14] });
  const pitch = new THREE.Mesh(new THREE.PlaneGeometry(60, 40), new THREE.MeshStandardMaterial({ roughness: .92, map: grass(60, 40, 16, (g, X, Z, s) => {
    const L = (z) => Z(z - 20);
    g.beginPath(); g.moveTo(X(-30), L(0)); g.lineTo(X(30), L(0)); g.stroke();
    g.strokeRect(X(-9.16), L(0), 18.32 * s, 5.5 * s); g.strokeRect(X(-20.16), L(0), 40.32 * s, 16.5 * s);
    g.beginPath(); g.arc(X(0), L(11), 9.15 * s, Math.PI * .205, Math.PI * .795); g.stroke();
    g.fillStyle = '#fff'; g.beginPath(); g.arc(X(0), L(11), .2 * s, 0, 7); g.fill();
  }) }));
  pitch.rotation.x = -Math.PI / 2; pitch.position.z = 20; pitch.receiveShadow = true; scene.add(pitch);
  const back = new THREE.Mesh(new THREE.PlaneGeometry(56, 28), new THREE.MeshBasicMaterial({ map: standTex('#2d6690', '#2a5f86', 'FANTASY FORM GUIDE'), fog: false }));
  back.position.set(0, 7.4, -16); scene.add(back);
  const board = adBoard(40, ['FANTASY FORM GUIDE', 'PENALTY SHOOTOUT', location.pathname === '/penalties/' ? 'FIVE FROM FIVE?' : '404 · OFFSIDE']); board.position.set(0, .45, -5.2); scene.add(board);
  // goal frame and net
  const GW = 3.66, GH = 2.44, PR = .06, white = new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: .3 });
  const post = (x) => { const m = new THREE.Mesh(new THREE.CylinderGeometry(PR, PR, GH, 16), white); m.position.set(x, GH / 2, 0); m.castShadow = true; scene.add(m); };
  post(-GW); post(GW);
  const bar = new THREE.Mesh(new THREE.CylinderGeometry(PR, PR, GW * 2 + PR * 2, 16), white); bar.rotation.z = Math.PI / 2; bar.position.set(0, GH, 0); bar.castShadow = true; scene.add(bar);
  const netTex = tex(256, 256, (g, w, h) => { g.strokeStyle = 'rgba(255,255,255,.85)'; g.lineWidth = 3; for (let i = 0; i <= 16; i++) { g.beginPath(); g.moveTo(i * w / 16, 0); g.lineTo(i * w / 16, h); g.stroke(); g.beginPath(); g.moveTo(0, i * h / 16); g.lineTo(w, i * h / 16); g.stroke(); } });
  netTex.wrapS = netTex.wrapT = THREE.RepeatWrapping;
  const netMat = (rx, ry) => { const t = netTex.clone(); t.needsUpdate = true; t.repeat.set(rx, ry); return new THREE.MeshBasicMaterial({ map: t, transparent: true, side: THREE.DoubleSide, depthWrite: false, opacity: .9 }); };
  const ND = 2;
  const netBack = new THREE.Mesh(new THREE.PlaneGeometry(GW * 2, GH * .85, 30, 10), netMat(6, 2)); netBack.position.set(0, GH * .425, -ND); scene.add(netBack);
  const roof = new THREE.Mesh(new THREE.PlaneGeometry(GW * 2, Math.hypot(ND, GH * .15)), netMat(6, 1.6)); roof.position.set(0, GH * .925, -ND / 2); roof.rotation.x = -Math.PI / 2 + Math.atan2(GH * .15, ND); scene.add(roof);
  [-GW, GW].forEach((x) => { const sd = new THREE.Mesh(new THREE.PlaneGeometry(ND, GH), netMat(1.6, 2)); sd.position.set(x, GH / 2, -ND / 2); sd.rotation.y = Math.PI / 2; scene.add(sd); });
  const netPos = netBack.geometry.attributes.position, net0 = Float32Array.from(netPos.array);
  let ripple = null;
  // keeper
  const kp = figure({ shirt: '#ff5aa0', shorts: '#15191a', socks: '#ff5aa0', glove: '#f4f4f0', skin: '#c68642' }, 3);
  kp.root.position.set(0, 0, .35); scene.add(kp.root); // figures face +z, towards the kicker
  // ball
  const ballTex = tex(256, 128, (g, w, h) => { g.fillStyle = '#fafafa'; g.fillRect(0, 0, w, h); g.fillStyle = '#15191a'; for (let i = 0; i < 9; i++) { const x = (i * 57) % w, y = (i * 37) % h; g.beginPath(); for (let k = 0; k < 5; k++) { const a = k / 5 * Math.PI * 2; g.lineTo(x + Math.cos(a) * 13, y + Math.sin(a) * 13); } g.fill(); } });
  const ball = new THREE.Mesh(new THREE.SphereGeometry(.11, 24, 16), new THREE.MeshStandardMaterial({ map: ballTex, roughness: .45 })); ball.castShadow = true; scene.add(ball);
  const SPOT = new THREE.Vector3(0, .11, 11);
  ball.position.copy(SPOT);
  // aim marker on the goal plane
  const aim = new THREE.Mesh(new THREE.RingGeometry(.16, .24, 32), new THREE.MeshBasicMaterial({ color: '#c8f53c', transparent: true, opacity: .95, toneMapped: false, depthTest: false })); aim.renderOrder = 30; aim.position.set(0, 1.2, .05); scene.add(aim);
  const camHome = new THREE.Vector3(0, 1.7, 16.4), lookHome = new THREE.Vector3(0, 1.15, 0);
  camera.position.copy(camHome); camera.lookAt(lookHome);
  W.onResize = (w, h) => { camera.fov = w / h < 1 ? 56 : 40; camera.updateProjectionMatrix(); };
  W.fit();

  // physics
  let R = null, world = null, bBody = null, kBody = null;
  const ready = rapier().then((RA) => {
    R = RA; world = new R.World({ x: 0, y: -9.81, z: 0 }); world.timestep = 1 / 120;
    const fix = (desc, x, y, z, q) => { const b = world.createRigidBody(R.RigidBodyDesc.fixed().setTranslation(x, y, z)); if (q) b.setRotation(q, true); world.createCollider(desc, b); };
    fix(R.ColliderDesc.cuboid(40, .5, 40).setFriction(.6).setRestitution(.45), 0, -.5, 0);
    fix(R.ColliderDesc.cylinder(GH / 2, PR).setRestitution(.7), -GW, GH / 2, 0);
    fix(R.ColliderDesc.cylinder(GH / 2, PR).setRestitution(.7), GW, GH / 2, 0);
    fix(R.ColliderDesc.cylinder(GW + PR, PR).setRestitution(.7), 0, GH, 0, { x: 0, y: 0, z: Math.SQRT1_2, w: Math.SQRT1_2 });
    // the net soaks the ball up
    fix(R.ColliderDesc.cuboid(GW, GH / 2, .05).setRestitution(.05).setFriction(1), 0, GH / 2, -ND - .05);
    fix(R.ColliderDesc.cuboid(GW, .05, ND / 2).setRestitution(.05), 0, GH + .1, -ND / 2);
    [-GW - .08, GW + .08].forEach((x) => fix(R.ColliderDesc.cuboid(.05, GH / 2, ND / 2).setRestitution(.05), x, GH / 2, -ND / 2));
    bBody = world.createRigidBody(R.RigidBodyDesc.dynamic().setTranslation(SPOT.x, SPOT.y, SPOT.z).setCcdEnabled(true).setLinearDamping(.15).setAngularDamping(.6));
    world.createCollider(R.ColliderDesc.ball(.11).setRestitution(.55).setFriction(.5).setDensity(1.2), bBody);
    kBody = world.createRigidBody(R.RigidBodyDesc.kinematicPositionBased().setTranslation(0, 0, .35));
    world.createCollider(R.ColliderDesc.cuboid(.34, 1.02, .2).setTranslation(0, 1.02, 0).setRestitution(.35), kBody);
  });
  // daily shootout: on /penalties/ the first round each day uses a keeper seeded by the date, the same for everyone
  const now0 = new Date(), dayUTC = Date.UTC(now0.getFullYear(), now0.getMonth(), now0.getDate());
  const dayNo = Math.max(1, Math.round((dayUTC - Date.UTC(2026, 11, 23)) / 864e5) + 1);
  const DKEY = 'ffg_pk_daily', dailyOn = el.hasAttribute('data-daily');
  const dailyDone = () => { try { const d = JSON.parse(localStorage.getItem(DKEY) || 'null'); return d && d.day === dayNo ? d : null; } catch (e) { return null; } };
  let daily = dailyOn && !dailyDone();
  // a mate's score to beat: /penalties/?beat=4&d=<daily number>. Your first five kicks settle it, practice does not.
  const QS = new URLSearchParams(location.search), beat = dailyOn && /^[0-5]$/.test(QS.get('beat') || '') ? +QS.get('beat') : -1;
  let settled = false; const vsEl = document.createElement('div');
  const verdict = (n) => { if (beat < 0 || settled) return; settled = true; vsEl.innerHTML = `${n > beat ? 'You win' : n < beat ? 'Your mate wins' : 'All square'}: you scored <b>${n}</b>, they scored <b>${beat}</b>.`; };
  if (beat >= 0) {
    const old = QS.get('d') && +QS.get('d') !== dayNo, dd = dailyDone();
    vsEl.className = 'vs-note'; vsEl.innerHTML = `Your mate scored <b>${beat} out of 5</b>${old ? " on a different day's shootout" : ''}. Beat it.`;
    el.insertBefore(vsEl, el.firstChild); SH() && SH().track('challenge_open', { game: 'penalties' });
    if (dd) verdict(dd.shots.filter(Boolean).length);
  }
  const seeded = (n) => { let a = (dayNo * 2654435761 + n * 40503) >>> 0; return () => { a = (a + 0x6D2B79F5) >>> 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; };
  const modeEl = $('.pk-mode', el);
  const showMode = () => {
    if (!modeEl) return; const d = dailyDone();
    modeEl.innerHTML = daily ? `<b>Daily Shootout #${dayNo}</b><span>Same keeper for everyone today. One go.</span>`
      : d ? `<b>Practice</b><span>Today's daily: ${d.shots.filter(Boolean).length}/5 ${d.shots.map((x) => (x ? '⚽' : '❌')).join('')} · next one at midnight</span>` : `<b>Practice</b><span>Unlimited kicks</span>`;
  };
  showMode();
  // keeper state
  const K = { x: 0, y: 0, rot: 0, tx: 0, ty: 0, trot: 0, dive: 0, at: 1e9, celebrate: 0, sad: 0 };
  let st = 'aim', shots = [], shotAt = 0, info = {}, T = 0, aimV = new THREE.Vector3(0, 1.2, 0), acc = 0;
  const q = new THREE.Quaternion(), e3 = new THREE.Euler();
  const goalPlane = new THREE.Plane(new THREE.Vector3(0, 0, 1), 0), ray = new THREE.Raycaster(), m2 = new THREE.Vector2(), hitP = new THREE.Vector3();
  const aimAt = (e) => { const r = cv.getBoundingClientRect(); m2.set((e.clientX - r.left) / r.width * 2 - 1, -(e.clientY - r.top) / r.height * 2 + 1); ray.setFromCamera(m2, camera); if (ray.ray.intersectPlane(goalPlane, hitP)) { aimV.set(Math.max(-5, Math.min(5, hitP.x)), Math.max(.12, Math.min(3.6, hitP.y)), 0); } };
  cv.addEventListener('pointermove', (e) => { if (st === 'aim') aimAt(e); });
  cv.addEventListener('pointerdown', async (e) => {
    if (st !== 'aim') return; aimAt(e); st = 'wait'; msg.textContent = 'Lacing it…';
    await ready; shoot();
  });
  function shoot() {
    st = 'flight'; shotAt = T; info = { keeper: false, wood: false };
    const rnd = daily ? seeded(shots.length + 1) : Math.random;
    const err = .14 + Math.abs(aimV.x) / GW * .16 + Math.max(0, aimV.y - 1.6) * .12;
    const tx = aimV.x + (rnd() - .5) * 2 * err, ty = Math.max(.11, aimV.y + (rnd() - .5) * 2 * err);
    const vz = 25, t = (SPOT.z - 0) / vz;
    bBody.setTranslation({ x: SPOT.x, y: SPOT.y, z: SPOT.z }, true); bBody.setAngvel({ x: -18, y: (Math.random() - .5) * 8, z: 0 }, true);
    bBody.setLinvel({ x: (tx - SPOT.x) / t, y: (ty - SPOT.y + .5 * 9.81 * t * t) / t, z: -vz }, true);
    // keeper reads it, or doesn't
    const r = rnd(), side = Math.sign(tx) || 1;
    let dx; if (Math.abs(tx) < 1 ? r < .55 : r < .15) dx = 0; else if (r < .62) dx = side; else dx = -side;
    K.dive = dx; K.at = T + .13; K.tx = dx * Math.min(2.25, Math.max(.9, Math.abs(tx) - .5)); K.ty = dx ? Math.min(1.25, Math.max(.05, ty - .55)) : (ty > 1.5 ? .45 : 0); K.trot = dx ? -dx * Math.min(1.35, .55 + ty * .35) : 0;
    FX().play('kick', .7); msg.textContent = '';
    aim.visible = false;
  }
  function result(kind) {
    st = 'result'; const goal = kind === 'goal';
    shots.push(goal); dots.forEach((d, i) => { d.className = i < shots.length ? (shots[i] ? 'g' : 'm') : ''; });
    const words = { goal: info.wood ? 'Off the post and in!' : ['GOAL!', 'Top bins!', 'Buried it!', 'Clinical!'][Math.floor(Math.random() * 4)], saved: 'Saved!', post: 'Off the woodwork!', wide: 'Wide!', over: 'Over the bar!' };
    msg.textContent = words[kind]; msg.className = 'pk-msg ' + (goal ? 'good' : 'bad');
    const g = G(); if (g && !reduce) g.fromTo(msg, { scale: 1.6, opacity: 0 }, { scale: 1, opacity: 1, duration: .5, ease: 'back.out(2.5)' });
    if (goal) { FX().play('goal_roar', .55); FX().pop && FX().pop(innerWidth / 2, innerHeight * .4, 60, true); K.sad = T + 1.5; game({ pts: 3, why: 'Goal' }); }
    else { FX().play('sigh', .5); if (kind === 'saved') K.celebrate = T + 1.6; }
    setTimeout(next, 1900);
  }
  function next() {
    if (shots.length >= 5) {
      const n = shots.filter(Boolean).length; st = 'over';
      const prev = +(localStorage.getItem('ffg_pk_best') || 0), pb = n > prev; if (pb) localStorage.setItem('ffg_pk_best', n);
      msg.className = 'pk-msg ' + (n >= 4 ? 'good' : ''); msg.textContent = `${n} out of 5. ` + (n === 5 ? 'Perfect. Ice cold.' : n >= 4 ? 'Shootout winner.' : n >= 3 ? 'Not bad at all.' : 'The keeper had your number.') + (pb && prev ? ' New best!' : prev && !pb ? ` Your best: ${Math.max(prev, n)}/5.` : '');
      if (pb && prev) game({ pts: 10, why: 'New best' });
      if (daily) { localStorage.setItem(DKEY, JSON.stringify({ day: dayNo, shots })); daily = false; game({ pts: 15, why: 'Daily shootout', badge: 'regular' }); msg.textContent = `Daily #${dayNo}: ${n}/5. ` + msg.textContent.split('. ').slice(1).join('. '); again.textContent = 'Practice mode'; }
      again.hidden = false; shareB.hidden = false; dareB.hidden = false; verdict(n); if (n === 5) { FX().celebrate && FX().celebrate(); game({ pts: 25, why: 'Five from five', badge: 'clinical' }); }
      return;
    }
    reset(); st = 'aim'; msg.className = 'pk-msg'; msg.textContent = `Penalty ${shots.length + 1} of 5. Pick your spot.`;
  }
  function reset() {
    Object.assign(K, { x: 0, y: 0, rot: 0, tx: 0, ty: 0, trot: 0, dive: 0, at: 1e9 });
    if (bBody) { bBody.setTranslation({ x: SPOT.x, y: SPOT.y, z: SPOT.z }, true); bBody.setLinvel({ x: 0, y: 0, z: 0 }, true); bBody.setAngvel({ x: 0, y: 0, z: 0 }, true); }
    ball.position.copy(SPOT); aim.visible = true; netPos.array.set(net0); netPos.needsUpdate = true; ripple = null;
  }
  again.addEventListener('click', () => { showMode(); shots = []; dots.forEach((d) => { d.className = ''; }); again.hidden = true; shareB.hidden = true; dareB.hidden = true; reset(); st = 'aim'; msg.className = 'pk-msg'; msg.textContent = 'Penalty 1 of 5. Pick your spot.'; });
  dareB.addEventListener('click', () => {
    const n = shots.filter(Boolean).length, d = dailyDone(), today = d && d.shots.join() === shots.join();
    SH() && SH().link(today ? `Daily Shootout #${dayNo}: ${n}/5 ${shots.map((x) => (x ? '⚽' : '❌')).join('')} Same keeper for you today. Beat that?` : `I scored ${n}/5 in the penalty shootout. Your go.`, `/penalties/c/${n}/${today ? `?d=${dayNo}` : ''}`, 'penalties');
  });
  shareB.addEventListener('click', () => {
    const sh = SH(); if (!sh) return; const n = shots.filter(Boolean).length;
    const c = sh.drawCard({ kicker: dailyDone() && dailyDone().shots.join() === shots.join() ? `Daily Shootout #${dayNo}` : 'Penalty shootout', title: n === 5 ? 'Ice cold' : n >= 4 ? 'Winner' : 'Shootout', score: `${n}/5`, url: 'fantasyformguide.com', draw: (g, F, Wd) => {
      shots.forEach((s, i) => { const x = Wd / 2 + (i - 2) * 170; g.fillStyle = s ? '#0fa356' : '#ff5a1f'; g.beginPath(); g.arc(x, 680, 62, 0, 7); g.fill(); g.fillStyle = '#fff'; g.font = F(900, 64); g.textAlign = 'center'; g.fillText(s ? '✓' : '✕', x, 702); });
      g.fillStyle = '#0b1a12'; g.font = F(800, 44); g.fillText(location.pathname === '/penalties/' ? 'Can you beat it?' : 'Found a missing page, took five penalties', Wd / 2, 880); g.textAlign = 'left';
    } });
    const d = dailyDone(), grid = shots.map((x) => (x ? '⚽' : '❌')).join('');
    const text = d && d.shots.join() === shots.join() ? `Daily Shootout #${dayNo} ${n}/5\n${grid}\nSame keeper for everyone today: https://fantasyformguide.com/penalties/`
      : `I scored ${n}/5 in the Fantasy Form Guide penalty shootout. Your go: https://fantasyformguide.com/penalties/`;
    sh.shareImage(c, text, 'ffg-penalties.png');
  });
  msg.textContent = 'Penalty 1 of 5. Pick your spot.';
  const ease = (x) => 1 - Math.pow(1 - Math.min(1, Math.max(0, x)), 3);
  W.tick = (dt, t) => {
    T = t;
    board.userData.tex.offset.x = (t * .04) % 1;
    aim.position.lerp(aimV, Math.min(1, dt * 14)); aim.position.z = .05; aim.scale.setScalar(1 + Math.sin(t * 6) * .08);
    // keeper pose
    const d = ease((t - K.at) / .42);
    if (K.dive || K.at < 1e8) { K.x = K.tx * d; K.y = K.ty * Math.sin(Math.min(1, (t - K.at) / .42) * Math.PI * .5) * (1 - Math.max(0, (t - K.at - .8)) * .8); K.y = Math.max(0, K.y); K.rot = K.trot * d; }
    else { K.x = Math.sin(t * 2.1) * .35; K.y = Math.abs(Math.sin(t * 4.2)) * .05; K.rot = 0; }
    kp.root.position.set(K.x, K.y, .35); kp.root.rotation.z = K.rot;
    const diving = K.dive && t > K.at;
    kp.arms.forEach((a, j) => { a.rotation.x = 0; a.rotation.z = diving ? (j ? 1 : -1) * 2.9 * Math.min(1, (t - K.at) * 5) : K.celebrate > t ? (j ? 1 : -1) * (2.6 + Math.sin(t * 12) * .3) : (j ? 1 : -1) * .55; });
    kp.legs.forEach((l, j) => { l.rotation.z = diving ? (j ? .3 : -.3) * d : (j ? .18 : -.18); });
    kp.body.rotation.x = K.sad > t ? .35 : 0;
    // physics
    if (world && (st === 'flight' || st === 'result')) {
      acc += dt;
      while (acc >= world.timestep) {
        acc -= world.timestep;
        e3.set(0, 0, K.rot); q.setFromEuler(e3);
        kBody.setNextKinematicTranslation({ x: K.x, y: K.y, z: .35 }); kBody.setNextKinematicRotation({ x: q.x, y: q.y, z: q.z, w: q.w });
        world.step();
      }
      const p = bBody.translation(), r = bBody.rotation(); ball.position.set(p.x, p.y, p.z); ball.quaternion.set(r.x, r.y, r.z, r.w);
      // contact bookkeeping
      const kc = new THREE.Vector3(K.x - Math.sin(K.rot) * 1.0, K.y + Math.cos(K.rot) * 1.0, .35);
      if (Math.abs(p.z - .35) < .4 && Math.hypot(p.x - kc.x, p.y - kc.y) < 1.25 && bBody.linvel().z > -2) info.keeper = true;
      if ((Math.abs(Math.abs(p.x) - GW) < .25 && p.y < GH + .2 && Math.abs(p.z) < .3) || (Math.abs(p.y - GH) < .25 && Math.abs(p.x) < GW + .2 && Math.abs(p.z) < .3)) info.wood = true;
      if (st === 'flight') {
        if (p.z < -.15) { if (Math.abs(p.x) < GW && p.y < GH) { result('goal'); ripple = { x: p.x, y: p.y, t }; } else result(p.y >= GH ? 'over' : 'wide'); }
        else if (t - shotAt > 2.2 || (bBody.linvel().z > .5 && p.z > 1.2)) result(info.keeper ? 'saved' : info.wood ? 'post' : Math.abs(p.x) >= GW ? 'wide' : 'saved');
      }
    }
    if (ripple) {
      const a = netPos.array, k = t - ripple.t;
      for (let i = 0; i < a.length; i += 3) { const dx = net0[i] - ripple.x, dy = net0[i + 1] - (ripple.y - GH * .425), dd = dx * dx + dy * dy; a[i + 2] = net0[i + 2] - .6 * Math.exp(-dd * 1.2) * Math.exp(-k * 2.5) * Math.cos(k * 14); }
      netPos.needsUpdate = true; if (k > 2.5) ripple = null;
    }
    // camera: a touch of follow on the ball in flight
    const tgt = st === 'flight' || st === 'result' ? new THREE.Vector3(ball.position.x * .25, 1.7, 16.4 - Math.min(2.2, (t - shotAt) * 3)) : camHome;
    camera.position.lerp(tgt, Math.min(1, dt * 3)); camera.lookAt(lookHome);
  };
  ready.catch((e) => { msg.textContent = 'The physics engine did not load. Refresh to try again.'; console.warn(e); });
}

// ================================================================ CONVERSION KICKS (Rapier)
async function kicks(el) {
  await three();
  const cv = $('canvas', el), msg = $('.ck-msg', el), dots = $$('.ck-dots i', el), meter = $('.ck-meter', el), fill = $('.ck-meter i', el), windEl = $('.ck-wind', el), again = $('.ck-again', el), shareB = $('.ck-share', el);
  soundChip($('.ck-foot', el));
  const W = mini(cv, { fov: 44 }), { scene, camera } = W;
  scene.fog = new THREE.Fog(0xd5e6d8, 60, 150);
  addLights(scene, { ext: 40, pos: [-14, 30, 20] });
  const pitch = new THREE.Mesh(new THREE.PlaneGeometry(70, 70), new THREE.MeshStandardMaterial({ roughness: .92, map: grass(70, 70, 14, (g, X, Z, s) => {
    [0, 22, -10].forEach((d) => { g.beginPath(); g.moveTo(X(-35), Z(d)); g.lineTo(X(35), Z(d)); g.stroke(); }); // try line, 22, dead-ball line
    g.setLineDash([1.2 * s, 1.2 * s]); g.beginPath(); g.moveTo(X(-35), Z(5)); g.lineTo(X(35), Z(5)); g.stroke(); g.setLineDash([]);
  }) }));
  pitch.rotation.x = -Math.PI / 2; pitch.receiveShadow = true; scene.add(pitch);
  const apron = new THREE.Mesh(new THREE.PlaneGeometry(300, 300), mc('#3a8f46')); apron.rotation.x = -Math.PI / 2; apron.position.y = -.02; scene.add(apron);
  const sky = new THREE.Mesh(new THREE.PlaneGeometry(200, 100), new THREE.MeshBasicMaterial({ map: standTex('#1a6a40', '#155c37', 'FANTASY FORM GUIDE'), fog: false }));
  sky.position.set(0, 21, -62); sky.scale.set(.7, .62, 1); scene.add(sky);
  const board = adBoard(70, ['FANTASY FORM GUIDE', 'CONVERSION KICKS', 'SIX NATIONS · FEB 2027'], '#0b4f2e'); board.position.set(0, .45, -6); scene.add(board);
  // the posts: uprights 5.6m apart, crossbar at 3m
  const HW = 2.8, CB = 3, UP = 13, PR = .09, wm = new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: .35 });
  [-HW, HW].forEach((x) => { const u = new THREE.Mesh(new THREE.CylinderGeometry(PR, PR, UP, 14), wm); u.position.set(x, UP / 2, 0); u.castShadow = true; scene.add(u); const pad = new THREE.Mesh(new THREE.CylinderGeometry(.32, .32, 1.8, 18), mc('#0b4f2e')); pad.position.set(x, .9, 0); scene.add(pad); });
  const cbar = new THREE.Mesh(new THREE.CylinderGeometry(PR, PR, HW * 2, 14), wm); cbar.rotation.z = Math.PI / 2; cbar.position.set(0, CB, 0); cbar.castShadow = true; scene.add(cbar);
  const flags = [-HW, HW].map((x) => { const f = new THREE.Mesh(new THREE.PlaneGeometry(.8, .5, 8, 1), new THREE.MeshStandardMaterial({ color: '#c8f53c', side: THREE.DoubleSide, roughness: .6 })); f.position.set(x + .4, UP - .3, 0); scene.add(f); return f; });
  const flagP = flags[0].geometry.attributes.position, flag0 = Float32Array.from(flagP.array);
  // ball (a rugby ball is a stretched sphere) and the kicking tee
  const ball = new THREE.Mesh(new THREE.SphereGeometry(.15, 24, 16), new THREE.MeshStandardMaterial({ map: tex(256, 128, (g, w, h) => { g.fillStyle = '#f6f3ea'; g.fillRect(0, 0, w, h); g.fillStyle = '#0b4f2e'; g.fillRect(0, h * .42, w, h * .16); g.fillStyle = '#c8f53c'; g.fillRect(w * .2, h * .44, w * .1, h * .12); }), roughness: .55 }));
  ball.scale.set(1, 1.55, 1); ball.castShadow = true; scene.add(ball);
  const tee = new THREE.Mesh(new THREE.CylinderGeometry(.06, .14, .14, 16), mc('#ff5a1f')); scene.add(tee);
  // aim arrow on the grass
  const arrow = new THREE.Group(); scene.add(arrow);
  const am = new THREE.MeshBasicMaterial({ color: '#c8f53c', transparent: true, opacity: .9, toneMapped: false, depthWrite: false });
  const shaft = new THREE.Mesh(new THREE.PlaneGeometry(.22, 3.2), am); shaft.rotation.x = -Math.PI / 2; shaft.position.set(0, .03, -1.9); arrow.add(shaft);
  const head = new THREE.Mesh(new THREE.CircleGeometry(.5, 3), am); head.rotation.x = -Math.PI / 2; head.rotation.z = Math.PI / 2; head.position.set(0, .03, -3.7); arrow.add(head);
  const trail = new THREE.Line(new THREE.BufferGeometry().setFromPoints(Array.from({ length: 40 }, () => new THREE.Vector3())), new THREE.LineDashedMaterial({ color: '#ffffff', dashSize: .5, gapSize: .35, transparent: true, opacity: .8 })); scene.add(trail);

  const SPOTS = [[0, 22], [9, 25], [-14, 28], [20, 31], [-26, 34]];
  let n = 0, made = [], st = 'aim', wind = 0, yaw = 0, power = 0, kickAt = 0, T = 0, acc = 0, info = {}, prevZ = 0, spin = 0;
  const spot = new THREE.Vector3(), dir = new THREE.Vector3(), camTgt = new THREE.Vector3(), lookTgt = new THREE.Vector3(0, 3, 0);
  function setup() {
    const [x, z] = SPOTS[n]; spot.set(x, 0, z);
    wind = Math.round(((Math.random() - .5) * 2 * (1.5 + n * .9)) * 10) / 10;
    windEl.innerHTML = `<b>${wind < 0 ? '←' : '→'}</b> Wind ${Math.abs(wind).toFixed(1)} m/s`; windEl.style.setProperty('--w', Math.min(1, Math.abs(wind) / 6));
    ball.position.set(x, .27, z); ball.rotation.set(0, 0, 0); tee.position.set(x, .07, z); yaw = 0; power = 0;
    arrow.visible = true; trail.visible = true; meter.hidden = true; fill.style.height = '0%';
    if (bBody) { bBody.setTranslation({ x, y: .27, z }, true); bBody.setLinvel({ x: 0, y: 0, z: 0 }, true); bBody.setAngvel({ x: 0, y: 0, z: 0 }, true); bBody.setGravityScale(0, true); }
    st = 'aim'; msg.className = 'ck-msg'; msg.textContent = `Kick ${n + 1} of 5. ${Math.round(Math.hypot(x, z))}m out. ${coarse ? 'Drag' : 'Move'} to aim, tap to set power.`;
  }
  const base = () => Math.atan2(-spot.x, -spot.z); // heading from the ball to the middle of the posts
  const heading = () => base() + yaw;
  const vel = (pw) => { const sp = 19 + pw * 15, el = .62, h = heading(); return new THREE.Vector3(Math.sin(h) * Math.cos(el) * sp, Math.sin(el) * sp, Math.cos(h) * Math.cos(el) * sp); };
  function preview() {
    const v = vel(.7), p = trail.geometry.attributes.position;
    for (let i = 0; i < p.count; i++) { const t = i * .035; p.setXYZ(i, spot.x + v.x * t, .27 + v.y * t - 4.9 * t * t, spot.z + v.z * t); }
    p.needsUpdate = true; trail.computeLineDistances();
  }
  // physics
  let R = null, world = null, bBody = null;
  const ready = rapier().then((RA) => {
    R = RA; world = new R.World({ x: 0, y: -9.81, z: 0 }); world.timestep = 1 / 120;
    const fix = (desc, x, y, z, q) => { const b = world.createRigidBody(R.RigidBodyDesc.fixed().setTranslation(x, y, z)); if (q) b.setRotation(q, true); world.createCollider(desc, b); };
    fix(R.ColliderDesc.cuboid(150, .5, 150).setFriction(.8).setRestitution(.4), 0, -.5, 0);
    [-HW, HW].forEach((x) => fix(R.ColliderDesc.cylinder(UP / 2, PR).setRestitution(.6), x, UP / 2, 0));
    fix(R.ColliderDesc.cylinder(HW, PR).setRestitution(.6), 0, CB, 0, { x: 0, y: 0, z: Math.SQRT1_2, w: Math.SQRT1_2 });
    bBody = world.createRigidBody(R.RigidBodyDesc.dynamic().setTranslation(spot.x, .27, spot.z).setCcdEnabled(true).setLinearDamping(.04).setGravityScale(0));
    world.createCollider(R.ColliderDesc.ball(.17).setRestitution(.5).setFriction(.6), bBody);
  });
  const yawFrom = (e) => { const r = cv.getBoundingClientRect(); yaw = -((e.clientX - r.left) / r.width - .5) * .7; };
  cv.addEventListener('pointermove', (e) => { if (st === 'aim') yawFrom(e); });
  let meterT0 = 0;
  cv.addEventListener('pointerdown', async (e) => {
    if (st === 'aim') { if (!coarse) yawFrom(e); st = 'power'; meter.hidden = false; meterT0 = T; msg.textContent = 'Tap again to strike it!'; return; }
    if (st === 'power') { st = 'wait'; await ready; kick(); }
  });
  function kick() {
    st = 'flight'; kickAt = T; info = { wood: false }; prevZ = spot.z; spin = 9 + power * 6;
    const v = vel(power); bBody.setTranslation({ x: spot.x, y: .27, z: spot.z }, true); bBody.setGravityScale(1, true); bBody.setLinvel({ x: v.x, y: v.y, z: v.z }, true);
    arrow.visible = false; trail.visible = false; meter.hidden = true; msg.textContent = ''; FX().play('kick', .7, .8);
  }
  function result(ok, word) {
    st = 'result'; made.push(ok); dots.forEach((d, i) => { d.className = i < made.length ? (made[i] ? 'g' : 'm') : ''; });
    msg.className = 'ck-msg ' + (ok ? 'good' : 'bad'); msg.textContent = word;
    const g = G(); if (g && !reduce) g.fromTo(msg, { scale: 1.6, opacity: 0 }, { scale: 1, opacity: 1, duration: .5, ease: 'back.out(2.5)' });
    if (ok) { FX().play('goal_roar', .45); FX().pop && FX().pop(innerWidth / 2, innerHeight * .4, 50, true); game({ pts: 3, why: 'Over!' }); } else FX().play('sigh', .5);
    setTimeout(() => {
      n++;
      if (n >= 5) { const k = made.filter(Boolean).length; st = 'over'; if (k > +(localStorage.getItem('ffg_ck_best') || 0)) localStorage.setItem('ffg_ck_best', k); msg.className = 'ck-msg ' + (k >= 4 ? 'good' : ''); msg.textContent = `${k} from 5. ` + (k === 5 ? 'Perfect off the tee.' : k >= 4 ? 'International class.' : k >= 3 ? 'Decent day with the boot.' : 'Hand the tee to someone else.'); again.hidden = false; shareB.hidden = false; if (k === 5) { FX().celebrate && FX().celebrate(); game({ pts: 25, why: 'Five from five', badge: 'boot' }); } return; }
      setup();
    }, 2100);
  }
  again.addEventListener('click', () => { n = 0; made = []; dots.forEach((d) => { d.className = ''; }); again.hidden = true; shareB.hidden = true; setup(); });
  shareB.addEventListener('click', () => {
    const sh = SH(); if (!sh) return; const k = made.filter(Boolean).length;
    const c = sh.drawCard({ kicker: 'Conversion kicks', title: k === 5 ? 'Perfect' : 'Off the tee', score: `${k}/5`, scoreCol: '#0b4f2e', url: 'fantasyformguide.com/six-nations', draw: (g, F, Wd) => {
      g.strokeStyle = '#0b1a12'; g.lineWidth = 16; g.beginPath(); g.moveTo(Wd / 2 - 160, 1000); g.lineTo(Wd / 2 - 160, 480); g.moveTo(Wd / 2 + 160, 1000); g.lineTo(Wd / 2 + 160, 480); g.moveTo(Wd / 2 - 160, 820); g.lineTo(Wd / 2 + 160, 820); g.stroke();
      made.forEach((s, i) => { const x = Wd / 2 + (i - 2) * 150; g.fillStyle = s ? '#0fa356' : '#ff5a1f'; g.beginPath(); g.ellipse(x, 1080, 46, 30, 0, 0, 7); g.fill(); });
    } });
    sh.shareImage(c, `I kicked ${k}/5 conversions on Fantasy Form Guide. Your go: https://fantasyformguide.com/six-nations/`, 'ffg-kicks.png');
  });
  W.onResize = (w, h) => { camera.fov = w / h < 1 ? 60 : 44; camera.updateProjectionMatrix(); };
  W.fit(); setup();
  const q = new THREE.Quaternion(), ax = new THREE.Vector3();
  W.tick = (dt, t) => {
    T = t; board.userData.tex.offset.x = (t * .03) % 1;
    // flags flutter with the wind
    flags.forEach((f, k) => { const a = f.geometry.attributes.position; for (let i = 0; i < a.count; i++) { const x0 = flag0[i * 3]; a.setZ(i, Math.sin(t * 7 + x0 * 5 + k) * .08 * (x0 + .4)); } a.needsUpdate = true; f.rotation.y = wind < 0 ? Math.PI : 0; f.position.x = (k ? HW : -HW) + (wind < 0 ? -.4 : .4); });
    if (st === 'aim' || st === 'power') { arrow.position.copy(spot); arrow.rotation.y = heading() + Math.PI; preview(); }
    if (st === 'power') { power = .5 - .5 * Math.cos((t - meterT0) * 4.2); fill.style.height = (power * 100).toFixed(1) + '%'; }
    if (world && (st === 'flight' || st === 'result')) {
      acc += dt;
      while (acc >= world.timestep) { acc -= world.timestep; if (st === 'flight') { const v = bBody.linvel(); bBody.setLinvel({ x: v.x + wind * .5 * world.timestep, y: v.y, z: v.z }, true); } world.step(); }
      const p = bBody.translation(); ball.position.set(p.x, p.y, p.z);
      if (st === 'flight') { ax.set(Math.cos(heading()), 0, -Math.sin(heading())); q.setFromAxisAngle(ax, -spin * dt); ball.quaternion.premultiply(q); }
      if ((Math.abs(Math.abs(p.x) - HW) < .3 && Math.abs(p.z) < .3) || (Math.abs(p.y - CB) < .3 && Math.abs(p.x) < HW && Math.abs(p.z) < .3)) info.wood = true;
      if (st === 'flight') {
        if (prevZ > 0 && p.z <= 0) {
          if (Math.abs(p.x) < HW && p.y > CB) result(true, info.wood ? 'Off the post and over!' : ['Over!', 'Bisected the posts!', 'Straight down the middle!'][Math.floor(Math.random() * 3)]);
          else result(false, p.y <= CB && Math.abs(p.x) < HW ? 'Under the bar!' : p.x < 0 ? 'Wide left!' : 'Wide right!');
        } else if (p.y < .3 && t - kickAt > .5) result(false, info.wood ? 'Off the post!' : 'Short!');
        else if (t - kickAt > 5) result(false, 'Wide!');
        prevZ = p.z;
      }
    }
    // camera: behind the ball for the kick, chasing it in flight
    const h = st === 'flight' || st === 'result' ? base() : heading(), bp = st === 'flight' || st === 'result' ? ball.position : spot;
    const back = st === 'flight' || st === 'result' ? 6.5 : 4.6;
    camTgt.set(bp.x - Math.sin(h) * back, Math.max(1.7, (bp.y || 0) * .7 + 1.7), Math.max(9, bp.z - Math.cos(h) * back));
    camera.position.lerp(camTgt, Math.min(1, dt * (st === 'flight' ? 4 : 5))); lookTgt.set(0, 3.6, 0); camera.lookAt(lookTgt);
  };
  ready.catch((e) => { msg.textContent = 'The physics engine did not load. Refresh to try again.'; console.warn(e); });
}
