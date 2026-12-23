// Fantasy Form Guide: sunlit 3D stadium hero (Three.js)
const canvas = document.getElementById('stage');
if (canvas) init().catch((e) => { console.warn('stage', e); canvas.remove(); });

async function init() {
  const THREE = await import('https://cdn.jsdelivr.net/npm/three@0.170.0/build/three.module.min.js');
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const cards = JSON.parse(canvas.dataset.cards || '[]');
  try { await Promise.all([document.fonts.load('900 100px "Archivo"'), document.fonts.load('italic 900 100px "Archivo"'), document.fonts.load('800 100px "Archivo"')]); } catch (e) {}

  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(devicePixelRatio, 1.75));
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.05;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;

  const scene = new THREE.Scene();
  scene.fog = new THREE.Fog(0xe4f2f6, 70, 170);
  const camera = new THREE.PerspectiveCamera(36, 1, 0.1, 400);

  // ---------- light: a bright Saturday afternoon
  scene.add(new THREE.HemisphereLight(0xd8f1ff, 0x4a8a3c, 1.25));
  const sun = new THREE.DirectionalLight(0xfff1d2, 2.6);
  sun.position.set(-34, 48, 26);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  Object.assign(sun.shadow.camera, { left: -60, right: 60, top: 50, bottom: -50, near: 1, far: 160 });
  sun.shadow.bias = -0.0004;
  scene.add(sun);

  const tex = (w, h, draw) => {
    const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d'), w, h);
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t;
  };

  // ---------- pitch (105 x 68 m at half scale)
  const PW = 52.5, PH = 34;
  const pitchTex = tex(2100, 1360, (g, w, h) => {
    for (let i = 0; i < 14; i++) { g.fillStyle = i % 2 ? '#43b04d' : '#3aa245'; g.fillRect(i * w / 14, 0, w / 14 + 1, h); }
    const m = 60, s = (w - 2 * m) / 105;
    g.strokeStyle = 'rgba(255,255,255,.92)'; g.lineWidth = 7;
    g.strokeRect(m, m, w - 2 * m, h - 2 * m);
    g.beginPath(); g.moveTo(w / 2, m); g.lineTo(w / 2, h - m); g.stroke();
    g.beginPath(); g.arc(w / 2, h / 2, 9.15 * s, 0, Math.PI * 2); g.stroke();
    g.fillStyle = '#fff'; g.beginPath(); g.arc(w / 2, h / 2, 9, 0, Math.PI * 2); g.fill();
    [m, w - m].forEach((x, k) => {
      const d = k ? -1 : 1;
      g.strokeRect(Math.min(x, x + d * 16.5 * s), h / 2 - 20.16 * s, 16.5 * s, 40.32 * s);
      g.strokeRect(Math.min(x, x + d * 5.5 * s), h / 2 - 9.16 * s, 5.5 * s, 18.32 * s);
      g.beginPath(); g.arc(x + d * 11 * s, h / 2, 8, 0, Math.PI * 2); g.fill();
      g.beginPath(); g.arc(x + d * 11 * s, h / 2, 9.15 * s, k ? Math.PI * .7 : -Math.PI * .3, k ? Math.PI * 1.3 : Math.PI * .3); g.stroke();
    });
  });
  const pitch = new THREE.Mesh(new THREE.PlaneGeometry(PW + 3, PH + 3), new THREE.MeshStandardMaterial({ map: pitchTex, roughness: .92 }));
  pitch.rotation.x = -Math.PI / 2; pitch.receiveShadow = true; scene.add(pitch);
  const apron = new THREE.Mesh(new THREE.PlaneGeometry(160, 130), new THREE.MeshStandardMaterial({ color: 0x2f8f3d, roughness: 1 }));
  apron.rotation.x = -Math.PI / 2; apron.position.y = -0.02; apron.receiveShadow = true; scene.add(apron);

  // ---------- stands with a crowd
  const crowd = tex(1024, 256, (g, w, h) => {
    g.fillStyle = '#c9d3cd'; g.fillRect(0, 0, w, h);
    const cols = ['#ff5a1f', '#ffffff', '#1d7a43', '#c6f432', '#0d1f16', '#8fd3ff', '#ffc93c', '#e9eef0'];
    for (let r = 0; r < 16; r++) {
      g.fillStyle = 'rgba(0,0,0,.08)'; g.fillRect(0, r * 16 + 13, w, 3);
      for (let x = 0; x < w; x += 7) { if (Math.random() < .82) { g.fillStyle = cols[(Math.random() * cols.length) | 0]; g.fillRect(x, r * 16 + 3, 5, 9); } }
    }
  });
  crowd.wrapS = THREE.RepeatWrapping;
  const standMat = (rep) => { const t = crowd.clone(); t.needsUpdate = true; t.repeat.set(rep, 1); return new THREE.MeshStandardMaterial({ map: t, roughness: .9 }); };
  const concrete = new THREE.MeshStandardMaterial({ color: 0xe9eee9, roughness: .85 });
  const roofMat = new THREE.MeshStandardMaterial({ color: 0xf7f9f6, roughness: .5, metalness: .1 });
  function stand(len, along, side) {
    const grp = new THREE.Group();
    for (let i = 0; i < 4; i++) {
      const tier = new THREE.Mesh(new THREE.BoxGeometry(len, 2.2 + i * 2.4, 3.2), [concrete, concrete, standMat(len / 12), concrete, concrete, standMat(len / 12)]);
      tier.position.set(0, (2.2 + i * 2.4) / 2, i * 3.2);
      tier.castShadow = tier.receiveShadow = true; grp.add(tier);
    }
    const roof = new THREE.Mesh(new THREE.BoxGeometry(len + 2, .5, 9), roofMat);
    roof.position.set(0, 13.5, 6.5); roof.castShadow = true; grp.add(roof);
    for (let x = -len / 2; x <= len / 2; x += len / 4) {
      const post = new THREE.Mesh(new THREE.CylinderGeometry(.18, .18, 13.5), concrete); post.position.set(x, 6.75, 11.6); grp.add(post);
    }
    if (along) { grp.position.set(0, 0, side * (PH / 2 + 5)); if (side < 0) grp.rotation.y = Math.PI; }
    else { grp.rotation.y = side * Math.PI / 2; grp.position.set(side * (PW / 2 + 5), 0, 0); }
    scene.add(grp);
  }
  stand(PW + 6, true, -1); stand(PH + 4, false, -1); stand(PH + 4, false, 1); // camera side left open, TV style

  // ---------- floodlight pylons
  const steel = new THREE.MeshStandardMaterial({ color: 0xb9c4bd, metalness: .6, roughness: .4 });
  [[-1, -1], [1, -1], [-1, 1], [1, 1]].forEach(([sx, sz]) => {
    const g = new THREE.Group();
    const mast = new THREE.Mesh(new THREE.CylinderGeometry(.3, .55, 30, 8), steel); mast.position.y = 15; mast.castShadow = true; g.add(mast);
    const head = new THREE.Mesh(new THREE.BoxGeometry(4.2, 2.6, .5), new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0xfff6d8, emissiveIntensity: .35 }));
    head.position.y = 31; g.add(head);
    g.position.set(sx * (PW / 2 + 15), 0, sz * (PH / 2 + 15)); g.lookAt(0, 0, 0); head.rotation.x = .35;
    scene.add(g);
  });

  // ---------- goals
  const white = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: .3 });
  const netMat = new THREE.MeshBasicMaterial({ color: 0xffffff, wireframe: true, transparent: true, opacity: .35 });
  [-1, 1].forEach((d) => {
    const g = new THREE.Group(), w = 3.66, hgt = 1.22;
    [[-w, hgt / 2], [w, hgt / 2]].forEach(([z, y]) => { const p = new THREE.Mesh(new THREE.CylinderGeometry(.07, .07, hgt * 2), white); p.position.set(0, y * 2 / 2 + .0, z / 2 * 1); p.position.y = hgt; g.add(p); });
    const bar = new THREE.Mesh(new THREE.CylinderGeometry(.07, .07, w), white); bar.rotation.x = Math.PI / 2; bar.position.y = hgt * 2; g.add(bar);
    const net = new THREE.Mesh(new THREE.BoxGeometry(1.4, hgt * 2, w, 3, 6, 10), netMat); net.position.set(d * .7, hgt, 0); g.add(net);
    g.children.forEach((c) => (c.castShadow = true));
    g.position.set(d * (PW / 2 - .1), 0, 0); scene.add(g);
  });

  // ---------- low-poly ball
  const ballGeo = new THREE.IcosahedronGeometry(.9, 1).toNonIndexed();
  const colors = []; for (let i = 0; i < ballGeo.attributes.position.count / 3; i++) { const c = i % 5 === 0 ? 0.08 : 0.97; for (let k = 0; k < 3; k++) colors.push(c, c, c); }
  ballGeo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  const ball = new THREE.Mesh(ballGeo, new THREE.MeshStandardMaterial({ vertexColors: true, flatShading: true, roughness: .45 }));
  ball.castShadow = true; scene.add(ball);

  // ---------- floating captain cards
  const cardObjs = cards.map((c, i) => {
    const face = tex(600, 760, (g, w, h) => {
      g.fillStyle = '#ffffff'; g.fillRect(0, 0, w, h);
      g.fillStyle = '#13a052'; g.fillRect(0, 0, w, 150);
      g.fillStyle = '#c6f432'; g.fillRect(0, 150, w, 14);
      g.fillStyle = '#ffffff'; g.font = '900 64px "Archivo", sans-serif'; g.fillText('0' + (i + 1), 40, 100);
      g.font = '900 34px "Archivo", sans-serif'; g.textAlign = 'right'; g.fillText('CAPTAIN', w - 40, 92); g.textAlign = 'left';
      g.fillStyle = '#0d1f16'; let fs = 120; g.font = `900 ${fs}px "Archivo", sans-serif`;
      const nm = c.n.toUpperCase(); while (g.measureText(nm).width > w - 80 && fs > 50) { fs -= 6; g.font = `900 ${fs}px "Archivo", sans-serif`; }
      g.fillText(nm, 40, 300);
      g.fillStyle = '#5f7266'; g.font = '700 38px "Archivo", sans-serif'; g.fillText(`${c.t} · ${c.p} · ${c.f}`.toUpperCase(), 40, 360);
      g.fillStyle = '#13a052'; g.font = '900 210px "Archivo", sans-serif'; g.fillText(c.v.toFixed(1), 32, 610);
      g.fillStyle = '#5f7266'; g.font = '900 30px "Archivo", sans-serif'; g.fillText('PROJECTED POINTS', 44, 670);
      g.fillStyle = '#ff5a1f'; g.fillRect(0, h - 22, w, 22);
    });
    const grp = new THREE.Group();
    const body = new THREE.Mesh(new THREE.BoxGeometry(4.2, 5.3, .18), [white, white, white, white, new THREE.MeshBasicMaterial({ map: face }), white]);
    body.castShadow = true; grp.add(body);
    const ring = new THREE.Mesh(new THREE.RingGeometry(1.6, 2.1, 48), new THREE.MeshBasicMaterial({ color: 0xc6f432, transparent: true, opacity: .75, side: THREE.DoubleSide }));
    ring.rotation.x = -Math.PI / 2; scene.add(ring);
    scene.add(grp);
    return { grp, ring, i };
  });

  // ---------- layout + camera
  let wide = true, base = new THREE.Vector3(), look = new THREE.Vector3();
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
    camera.position.set(base.x + Math.sin(t * .12) * 2 + mx * 5, base.y + my * -2.5, base.z + Math.cos(t * .12) * 1.5);
    camera.lookAt(look);
    cardObjs.forEach((o) => {
      o.grp.position.set(o.x, 5.4 + Math.sin(t * 1.1 + o.i * 1.7) * .35, o.z);
      o.grp.lookAt(camera.position.x, o.grp.position.y, camera.position.z);
      o.grp.rotateY(Math.sin(t * .6 + o.i) * .12);
      const s = 1 + Math.sin(t * 2 + o.i) * .06; o.ring.scale.set(s, s, s); o.ring.material.opacity = .5 + Math.sin(t * 2 + o.i) * .25;
    });
    const b = Math.abs(Math.sin(t * 2.2)); ball.position.set(10 + Math.sin(t * .5) * 3, .9 + b * 2.6, 1 + Math.cos(t * .5) * 2); ball.rotation.x = t * 3; ball.rotation.z = t * 1.7;
    renderer.render(scene, camera);
  }
  if (reduce) { frame(); return; }
  renderer.setAnimationLoop(() => { if (visible && !document.hidden) frame(); });
  canvas.classList.add('live');
}
