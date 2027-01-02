(function () {
  'use strict';
  var $ = function (s, r) { return (r || document).querySelector(s); };
  var $$ = function (s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); };
  var store = {
    get: function (k, d) { try { var v = localStorage.getItem(k); return v ? JSON.parse(v) : d; } catch (e) { return d; } },
    set: function (k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} }
  };
  function esc(s) { return String(s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }
  function track(name, params) { if (window.gtag) gtag('event', name, params || {}); }
  var reduceM = matchMedia('(prefers-reduced-motion: reduce)').matches;
  if (window.gsap) ['Flip', 'ScrambleTextPlugin', 'CustomEase', 'CustomWiggle', 'Physics2DPlugin'].forEach(function (n) { if (window[n]) window.gsap.registerPlugin(window[n]); });
  if (window.CustomWiggle) try { window.CustomWiggle.create('ffgShake', { wiggles: 6, type: 'easeOut' }); } catch (e) {}

  /* ---------- nav ---------- */
  /* ---------- deadline calendar: pick Apple/Outlook (webcal) or Google */
  document.addEventListener('click', function (e) {
    var a = e.target.closest && e.target.closest('.cal-link'); if (!a) return;
    e.preventDefault();
    var old = document.querySelector('.cal-pop'); if (old) { old.remove(); return; }
    var pop = document.createElement('div'); pop.className = 'cal-pop';
    pop.innerHTML = '<a href="' + a.getAttribute('data-gcal') + '" target="_blank" rel="noopener">Google Calendar</a><a href="' + a.getAttribute('href') + '">Apple, Outlook and others</a><a href="/deadlines.ics" download>Download the .ics file</a><small>Updates itself every gameweek. Reminder 2 hours before each deadline.</small>';
    a.insertAdjacentElement('afterend', pop);
    pop.addEventListener('click', function (ev) { if (ev.target.tagName === 'A') { if (!localStorage.getItem('ffg_cal')) { localStorage.setItem('ffg_cal', '1'); window.dispatchEvent(new CustomEvent('ffg:game', { detail: { pts: 10, why: 'Deadlines saved', badge: 'organised' } })); } setTimeout(function () { pop.remove(); }, 300); } });
  });
  /* menu dropdowns: tap or keyboard opens, outside tap or Esc closes (hover handled in CSS) */
  document.addEventListener('click', function (e) {
    var b = e.target.closest && e.target.closest('.dd-b');
    document.querySelectorAll('.dd.open').forEach(function (d) { if (!b || d !== b.parentNode) { d.classList.remove('open'); d.querySelector('.dd-b').setAttribute('aria-expanded', 'false'); } });
    if (b) { var o = b.parentNode.classList.toggle('open'); b.setAttribute('aria-expanded', String(o)); }
  });
  document.addEventListener('keydown', function (e) { if (e.key === 'Escape') document.querySelectorAll('.dd.open').forEach(function (d) { d.classList.remove('open'); }); });
  /* offline support + "add to home screen" */
  if ('serviceWorker' in navigator && location.protocol === 'https:') addEventListener('load', function () { navigator.serviceWorker.register('/sw.js').catch(function () {}); });
  window.addEventListener('beforeinstallprompt', function (e) { e.preventDefault(); window.__ffgInstall = e; window.dispatchEvent(new Event('ffg:installable')); });
  var burger = $('.burger'), nav = $('#nav');
  if (burger) burger.addEventListener('click', function () { burger.setAttribute('aria-expanded', nav.classList.toggle('open')); });
  if (burger && nav) {
    nav.setAttribute('data-lenis-prevent', '');
    var shut = function () { if (nav.classList.contains('open')) { nav.classList.remove('open'); burger.setAttribute('aria-expanded', 'false'); } };
    document.addEventListener('click', function (e) { if (!nav.contains(e.target) && !burger.contains(e.target)) shut(); });
    document.addEventListener('keydown', function (e) { if (e.key === 'Escape') shut(); });
    nav.addEventListener('click', function (e) { if (e.target.closest('a')) setTimeout(shut, 50); });
  }

  /* ---------- consent ---------- */
  var consent = $('#consent');
  if (consent && !localStorage.getItem('ffg_consent')) consent.hidden = false;
  $$('[data-consent]').forEach(function (b) {
    b.addEventListener('click', function () {
      var v = b.getAttribute('data-consent');
      localStorage.setItem('ffg_consent', v);
      if (v === 'yes' && window.gtag) gtag('consent', 'update', { analytics_storage: 'granted' });
      consent.hidden = true;
    });
  });
  var reset = $('#reset-consent');
  if (reset) reset.addEventListener('click', function () { localStorage.removeItem('ffg_consent'); consent.hidden = false; });

  /* ---------- confetti + toast ---------- */
  var cv = $('#fx'), ctx = cv && cv.getContext('2d'), bits = [], raf = null;
  function size() { if (!cv) return; cv.width = innerWidth * devicePixelRatio; cv.height = innerHeight * devicePixelRatio; }
  addEventListener('resize', size); size();
  function burst(x, y, n, spread) {
    if (!ctx || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    var cols = ['#d4ff3a', '#ff5a1f', '#ffc93c', '#5ad1ff', '#eef5ee'];
    x = (x == null ? innerWidth / 2 : x) * devicePixelRatio; y = (y == null ? innerHeight / 3 : y) * devicePixelRatio;
    for (var i = 0; i < (n || 120); i++) {
      var a = Math.random() * Math.PI * 2, s = (Math.random() * (spread || 9) + 3) * devicePixelRatio;
      bits.push({ x: x, y: y, vx: Math.cos(a) * s, vy: Math.sin(a) * s - 6 * devicePixelRatio, r: Math.random() * 6 + 3, c: cols[i % cols.length], rot: Math.random() * 6, vr: Math.random() * .3 - .15, life: 0 });
    }
    if (!raf) loop();
  }
  function loop() {
    ctx.clearRect(0, 0, cv.width, cv.height);
    bits = bits.filter(function (b) { return b.life < 160 && b.y < cv.height + 40; });
    bits.forEach(function (b) {
      b.life++; b.vy += .32 * devicePixelRatio; b.vx *= .985; b.x += b.vx; b.y += b.vy; b.rot += b.vr;
      ctx.save(); ctx.translate(b.x, b.y); ctx.rotate(b.rot); ctx.fillStyle = b.c; ctx.globalAlpha = Math.max(0, 1 - b.life / 160);
      ctx.fillRect(-b.r, -b.r / 2, b.r * 2 * devicePixelRatio / 1.5, b.r * devicePixelRatio / 1.5); ctx.restore();
    });
    raf = bits.length ? requestAnimationFrame(loop) : (ctx.clearRect(0, 0, cv.width, cv.height), null);
  }
  function burstAt(el, n) { var r = el.getBoundingClientRect(); burst(r.left + r.width / 2, r.top + r.height / 2, n || 40, 6); }
  var toastEl;
  function toast(msg) {
    if (!toastEl) { toastEl = document.createElement('div'); toastEl.className = 'toast'; document.body.appendChild(toastEl); }
    toastEl.textContent = msg; toastEl.classList.add('show');
    clearTimeout(toastEl._t); toastEl._t = setTimeout(function () { toastEl.classList.remove('show'); }, 1800);
  }
  function emit(name, key, detail) { window[key] = detail; try { window.dispatchEvent(new CustomEvent(name, { detail: detail })); } catch (e) {} }
  // ---------- image share cards (drawn on a canvas, shared as a PNG where the phone allows it)
  function drawCard(spec) {
    var c = document.createElement('canvas'), W = 1080, H = 1350; c.width = W; c.height = H;
    var g = c.getContext('2d'), F = function (w, s, it) { return (it ? 'italic ' : '') + w + ' ' + s + 'px "Archivo", sans-serif'; };
    var bg = g.createLinearGradient(0, 0, 0, H); bg.addColorStop(0, '#e9f7dc'); bg.addColorStop(.5, '#f4f7ef'); bg.addColorStop(1, '#fff3ea'); g.fillStyle = bg; g.fillRect(0, 0, W, H);
    // faint pitch markings behind everything
    g.save(); g.strokeStyle = 'rgba(15,163,86,.13)'; g.lineWidth = 10; g.beginPath(); g.arc(W / 2, H - 120, 330, Math.PI, 0); g.stroke();
    g.beginPath(); g.moveTo(0, H - 120); g.lineTo(W, H - 120); g.stroke(); g.strokeRect(W / 2 - 300, H - 470, 600, 350); g.restore();
    g.fillStyle = '#0b1a12'; g.fillRect(0, 0, W, 150);
    g.fillStyle = '#c8f53c'; g.fillRect(0, 150, W, 12);
    g.font = F(900, 54); g.fillStyle = '#fff'; g.fillText('FANTASY', 70, 98); var w1 = g.measureText('FANTASY ').width;
    g.font = F(900, 54, 1); g.fillStyle = '#c8f53c'; g.fillText('FORM', 70 + w1, 98); var w2 = g.measureText('FORM ').width;
    g.font = F(900, 54); g.fillStyle = '#fff'; g.fillText('GUIDE', 70 + w1 + w2, 98);
    g.fillStyle = '#0fa356'; g.font = F(800, 40); g.fillText(spec.kicker.toUpperCase(), 70, 260);
    g.fillStyle = '#0b1a12'; g.font = F(900, 96); g.fillText(spec.title.toUpperCase(), 66, 360);
    g.fillStyle = spec.scoreCol || '#0fa356'; g.font = F(900, 170, 1); g.textAlign = 'right'; g.fillText(spec.score, W - 70, 380); g.textAlign = 'left';
    spec.draw(g, F, W, H);
    g.fillStyle = '#0b1a12'; g.beginPath(); g.roundRect(70, H - 170, W - 140, 100, 50); g.fill();
    g.fillStyle = '#c8f53c'; g.font = F(800, 40); g.textAlign = 'center'; g.fillText(spec.url, W / 2, H - 106); g.textAlign = 'left';
    return c;
  }
  function shareImage(canvas, text, name) {
    canvas.toBlob(function (blob) {
      if (!blob) { share(text); return; }
      var file = null; try { file = new File([blob], name, { type: 'image/png' }); } catch (e) {}
      if (file && navigator.canShare && navigator.canShare({ files: [file] })) { navigator.share({ files: [file], text: text }).catch(function () {}); return; }
      var a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name; document.body.appendChild(a); a.click(); a.remove();
      setTimeout(function () { URL.revokeObjectURL(a.href); }, 5000);
      if (navigator.clipboard) navigator.clipboard.writeText(text).catch(function () {});
      toast('Image saved, caption copied');
    }, 'image/png');
  }
  // ---------- share a link: the phone's own share menu, or a small menu of our own where there isn't one
  var SITE = 'https://fantasyformguide.com';
  function shareLink(text, path, what) {
    var url = SITE + path, full = text + ' ' + url;
    track('share_link', { what: what || path });
    if (navigator.share && matchMedia('(pointer: coarse)').matches) { navigator.share({ text: text, url: url }).catch(function (e) { if (e && e.name !== 'AbortError') shareMenu(text, url, full); }); return; }
    shareMenu(text, url, full);
  }
  function shareMenu(text, url, full) {
    var d = document.createElement('dialog'), E = encodeURIComponent; d.className = 'share-menu'; d.setAttribute('aria-label', 'Share');
    d.innerHTML = '<h2>Share</h2><p>' + esc(text) + '</p><div class="share-opts">' +
      '<a class="btn hot" target="_blank" rel="noopener" href="https://wa.me/?text=' + E(full) + '">WhatsApp</a>' +
      '<a class="btn ghost" target="_blank" rel="noopener" href="https://www.facebook.com/sharer/sharer.php?u=' + E(url) + '">Facebook</a>' +
      '<a class="btn ghost" target="_blank" rel="noopener" href="https://twitter.com/intent/tweet?text=' + E(text) + '&url=' + E(url) + '">X</a>' +
      '<button class="btn ghost" type="button" data-copy>Copy link</button></div>' +
      '<input readonly aria-label="Link" value="' + esc(url) + '"><button class="chip" type="button" data-close>Close</button>';
    document.body.appendChild(d);
    d.addEventListener('close', function () { d.remove(); });
    d.addEventListener('click', function (e) {
      if (e.target === d || e.target.closest('[data-close]') || e.target.closest('a')) { d.close(); return; }
      if (!e.target.closest('[data-copy]')) return;
      var inp = $('input', d), done = function () { d.close(); toast('Link copied'); };
      var old = function () { inp.select(); try { if (document.execCommand('copy')) done(); } catch (x) {} };
      if (navigator.clipboard) navigator.clipboard.writeText(full).then(done, old); else old();
    });
    d.showModal();
  }
  window.FFGshare = { drawCard: drawCard, shareImage: shareImage, link: shareLink, track: track, toast: function (m) { toast(m); } };
  $$('[data-link-share]').forEach(function (b) {
    var t = b.getAttribute('data-link-share'); if (t) b.addEventListener('click', function () { shareLink(t, location.pathname); });
  });
  var QS = new URLSearchParams(location.search);
  function share(text) {
    if (navigator.share) { navigator.share({ text: text }).catch(function () {}); return; }
    if (navigator.clipboard) navigator.clipboard.writeText(text).then(function () { toast('Copied. Paste it anywhere'); });
  }

  /* ---------- flip clock ---------- */
  var flip = $('.flip');
  if (flip) {
    var end = new Date(flip.getAttribute('data-deadline')), cells = {};
    $$('b[data-u]', flip).forEach(function (b) { cells[b.getAttribute('data-u')] = b; });
    var tickClock = function () {
      var s = Math.max(0, Math.floor((end - new Date()) / 1000));
      var v = { d: Math.floor(s / 86400), h: Math.floor(s % 86400 / 3600), m: Math.floor(s % 3600 / 60), s: s % 60 };
      Object.keys(v).forEach(function (k) {
        var t = (v[k] < 10 ? '0' : '') + v[k];
        if (cells[k].textContent !== t) { cells[k].textContent = t; cells[k].classList.remove('tick'); void cells[k].offsetWidth; cells[k].classList.add('tick'); }
      });
    };
    tickClock(); setInterval(tickClock, 1000);
  }

  /* ---------- LED boards light up on scroll ---------- */
  var boards = $$('.board');
  if ('IntersectionObserver' in window) {
    var io = new IntersectionObserver(function (es) { es.forEach(function (e) { if (e.isIntersecting) { e.target.classList.add('lit'); io.unobserve(e.target); } }); }, { threshold: .3 });
    boards.forEach(function (b) { io.observe(b); });
  } else boards.forEach(function (b) { b.classList.add('lit'); });

  /* ---------- sections rise into place ---------- */
  var rvs = $$('.rv');
  if ('IntersectionObserver' in window && !matchMedia('(prefers-reduced-motion: reduce)').matches) {
    var ro = new IntersectionObserver(function (es) { es.forEach(function (e) { if (e.isIntersecting) { e.target.classList.add('in'); ro.unobserve(e.target); } }); }, { threshold: .12, rootMargin: '0px 0px -40px 0px' });
    rvs.forEach(function (r) { ro.observe(r); });
  } else rvs.forEach(function (r) { r.classList.add('in'); });

  /* ---------- panels and cards tilt towards the pointer ---------- */
  if (matchMedia('(hover: hover) and (pointer: fine)').matches && !matchMedia('(prefers-reduced-motion: reduce)').matches) {
    var tiltOn = function (el, max) {
      el.addEventListener('pointermove', function (e) {
        var r = el.getBoundingClientRect(), x = (e.clientX - r.left) / r.width, y = (e.clientY - r.top) / r.height;
        el.style.setProperty('--ry', ((x - .5) * max).toFixed(2) + 'deg');
        el.style.setProperty('--rx', ((.5 - y) * max).toFixed(2) + 'deg');
        el.style.setProperty('--gx', (x * 100).toFixed(1) + '%');
        el.style.setProperty('--gy', (y * 100).toFixed(1) + '%');
        el.classList.add('on');
      });
      el.addEventListener('pointerleave', function () { el.classList.remove('on'); el.style.removeProperty('--rx'); el.style.removeProperty('--ry'); });
    };
    $$('.tilt').forEach(function (el) { tiltOn(el, 5); });
    $$('.wc').forEach(function (el) { tiltOn(el, 22); });
  }

  /* ---------- wildcard flip cards ---------- */
  $$('.wc').forEach(function (c) {
    var go = function () { var was = c.classList.contains('flipped'); c.classList.toggle('flipped'); if (!was) { burstAt(c, 26); track('wildcard_flip'); } };
    c.addEventListener('click', go);
    c.addEventListener('keydown', function (e) { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); go(); } });
  });

  /* ---------- your squad, shared with the squad builder (ids plus price, club and position for the checks) ---------- */
  var LIMS = { GK: 2, DEF: 5, MID: 5, FWD: 3 };
  var squadGet = function () { var S = store.get('ffg_squad', null) || {}; S.picks = S.picks || { GK: [], DEF: [], MID: [], FWD: [] }; S.m = S.m || {}; return S; };
  var squadIds = function (S) { return [].concat(S.picks.GK, S.picks.DEF, S.picks.MID, S.picks.FWD); };
  function squadAdd(p) {
    var S = squadGet(), all = squadIds(S);
    if (all.indexOf(p.i) > -1) return 'Already in your squad';
    if (S.picks[p.pos].length >= LIMS[p.pos]) return 'You have ' + LIMS[p.pos] + ' ' + p.pos + ' already';
    var club = 0, spent = 0; all.forEach(function (i) { var m = S.m[i]; if (m) { spent += m[0]; if (m[1] === p.team) club++; } });
    if (club >= 3) return 'Three from ' + p.team + ' already';
    if (spent + p.price > 1000) return '£' + ((spent + p.price - 1000) / 10).toFixed(1) + 'm over budget';
    S.picks[p.pos].push(p.i); S.m[p.i] = [p.price, p.team, p.pos]; store.set('ffg_squad', S); return '';
  }
  window.FFGsquad = { add: squadAdd, get: squadGet, ids: function () { return squadIds(squadGet()); } };

  /* ---------- captains: pick yours (armband buttons, synced with the 3D podium) ---------- */
  var capT = $('table.capt');
  if (capT) {
    var cgw = capT.getAttribute('data-gw'), cst = store.get('ffg_cap', {});
    var markCap = function (i, burst) {
      $$('tbody tr', capT).forEach(function (tr) { tr.classList.toggle('mine', tr.getAttribute('data-i') === String(i)); });
      var tr = $('tbody tr[data-i="' + i + '"]', capT), hint = $('#cap-hint');
      if (hint && tr) hint.innerHTML = 'Your captain: <b>' + esc(tr.getAttribute('data-n')) + '</b>. Drag the armband or tap <span class="capbtn-demo">C</span> to change.';
      if (burst && tr && window.gsap && !reduceM) { window.gsap.fromTo(tr, { scale: 1.04 }, { scale: 1, duration: .7, ease: 'elastic.out(1,.35)' }); burstAt($('.capbtn', tr), 30); }
    };
    var setCap = function (i, n, burst, from3d) {
      var first = cst.gw !== cgw || cst.paid !== cgw;
      cst = { gw: cgw, i: i, n: n, paid: cgw }; store.set('ffg_cap', cst); markCap(i, burst);
      if (burst && first) window.dispatchEvent(new CustomEvent('ffg:game', { detail: { pts: 10, why: 'Captain picked' } }));
      if (burst) toast(n + ' wears the armband');
      if (!from3d) emit('ffg:captain', '__ffgCap', { i: i, n: n, burst: burst });
      track('captain_pick', { player: n });
    };
    capT.addEventListener('click', function (e) {
      var b = e.target.closest('.capbtn'); if (!b) return; var tr = b.closest('tr');
      setCap(+tr.getAttribute('data-i'), tr.getAttribute('data-n'), true, false);
    });
    window.addEventListener('ffg:captain', function (e) { var d = e.detail || {}; if (d.from === '3d') setCap(d.i, d.n, true, true); });
    if (cst.gw === cgw && cst.n != null) { window.__ffgCap = { i: cst.i, n: cst.n }; markCap(cst.i, false); }
  }

  /* ---------- projections table ---------- */
  var pd = $('#pdata');
  if (pd) {
    var rows = JSON.parse(pd.textContent), tbody = $('#ptable tbody'), sortK = 'proj', dir = -1, posV = '';
    var priceEl = $('#f-price'), q = $('#f-q');
    var render = function (anim) {
      var mx = +priceEl.value, term = q.value.trim().toLowerCase();
      var F = window.Flip, state = anim && F && !reduceM ? F.getState(tbody.querySelectorAll('tr')) : null;
      tbody.innerHTML = rows.filter(function (r) {
        return (!posV || r.pos === posV) && r.price <= mx && (!term || (r.name + ' ' + r.team).toLowerCase().indexOf(term) > -1);
      }).sort(function (a, b) { var x = a[sortK], y = b[sortK]; return (typeof x === 'string' ? x.localeCompare(y) : x - y) * dir; })
        .slice(0, 200).map(function (r) {
          return '<tr data-pi="' + r.i + '" data-flip-id="' + esc(r.s || r.name) + '"><td><b>' + (r.s ? '<a href="/players/' + r.s + '/">' + esc(r.name) + '</a>' : esc(r.name)) + '</b><small>' + esc(r.team) + ' · ' + r.pos + '</small></td><td>' + esc(r.fx) + '</td>' +
            '<td class="n">£' + (r.price / 10).toFixed(1) + 'm</td><td class="n">' + r.own.toFixed(1) + '%</td><td class="n">' + r.form.toFixed(1) + '</td>' +
            '<td class="n">' + r.xgi90.toFixed(2) + '</td><td class="n">' + r.pts + '</td><td class="n"><b style="color:var(--green-d)">' + r.proj.toFixed(1) + '</b></td><td class="n">' + r.proj6.toFixed(1) + '</td></tr>';
        }).join('');
      if (state) F.from(state, { targets: tbody.querySelectorAll('tr'), duration: .55, ease: 'power3.inOut', stagger: .008, absolute: false, onEnter: function (els) { return window.gsap.fromTo(els, { opacity: 0, x: -20 }, { opacity: 1, x: 0, duration: .4, stagger: .01 }); }, onLeave: function (els) { return window.gsap.to(els, { opacity: 0, duration: .2 }); } });
    };
    $$('#f-pos button').forEach(function (b) {
      b.addEventListener('click', function () { $$('#f-pos button').forEach(function (o) { o.classList.remove('on'); }); b.classList.add('on'); posV = b.getAttribute('data-v'); render(true); });
    });
    $$('#ptable th').forEach(function (th) {
      th.addEventListener('click', function () {
        var k = th.getAttribute('data-k'); dir = (k === sortK) ? -dir : (k === 'name' || k === 'fx' ? 1 : -1); sortK = k;
        $$('#ptable th').forEach(function (o) { o.classList.remove('asc', 'desc'); }); th.classList.add(dir === 1 ? 'asc' : 'desc'); render(true);
      });
    });
    priceEl.addEventListener('change', function () { render(true); }); q.addEventListener('input', function () { render(false); }); render();
    // hover (or tap on a phone) a row for the player card: next six gameweeks, and add him to your squad
    var KD = JSON.parse(($('#pkits') || {}).textContent || '{}'), KITS = KD.kits || {}, GWS = KD.gws || [], byI = {};
    rows.forEach(function (r) { byI[r.i] = r; });
    var pc = document.createElement('div'); pc.className = 'pcard'; pc.hidden = true; document.body.appendChild(pc);
    var coarseP = matchMedia('(pointer: coarse)').matches, pcFor = null, pcT = null;
    var hidePc = function () { pc.hidden = true; pcFor = null; };
    var showPc = function (r, tr, ev) {
      if (pcFor === r.i && !pc.hidden) return; pcFor = r.i; clearTimeout(pcT);
      var k = KITS[r.team] || {}, sh = r.pos === 'GK' ? (k.gk || '#e0a800') : (k.shirt || '#0fa356'), alt = r.pos === 'GK' ? sh : (k.stripe || k.band || k.sleeve || k.shorts || sh);
      var g = r.g || [], mx = Math.max.apply(null, g.concat([1])), inS = squadIds(squadGet()).indexOf(r.i) > -1;
      pc.innerHTML = '<div class="pc-top"><span class="pc-shirt" style="--s:' + sh + ';--t:' + alt + '"><em>' + r.pos + '</em></span><div class="pc-id"><b>' + esc(r.name) + '</b><i>' + esc(r.team) + ' · ' + r.pos + ' · £' + (r.price / 10).toFixed(1) + 'm' + (r.d ? ' · <u>doubt</u>' : '') + '</i></div><strong>' + r.proj.toFixed(1) + '<small>GW' + (GWS[0] || '') + '</small></strong></div>' +
        '<div class="pc-bars">' + g.map(function (v, j) { return '<span><b>' + v.toFixed(1) + '</b><s style="--h:' + Math.max(4, v / mx * 100).toFixed(0) + '%"></s><i>GW' + (GWS[j] || '') + '</i></span>'; }).join('') + '</div>' +
        '<div class="pc-meta"><span>Owned <b>' + r.own.toFixed(1) + '%</b></span><span>Form <b>' + r.form.toFixed(1) + '</b></span><span>xGI/90 <b>' + r.xgi90.toFixed(2) + '</b></span><span>Next 6 <b>' + r.proj6.toFixed(1) + '</b></span></div>' +
        '<div class="pc-act">' + (inS ? '<a class="btn ghost" href="/squad-builder/">In your squad ✓</a>' : '<button class="btn hot" type="button" data-add>Add to my squad</button>') + (r.s ? '<a class="chip" href="/players/' + r.s + '/">Player page</a>' : '') + (coarseP ? '<button class="chip" type="button" data-x>Close</button>' : '') + '</div>';
      pc.classList.toggle('sheet', coarseP); pc.hidden = false;
      if (!coarseP) {
        var rr = tr.getBoundingClientRect(), x = Math.min(innerWidth - pc.offsetWidth - 12, (ev ? ev.clientX : rr.left + 200) + 26), y = Math.max(76, Math.min(innerHeight - pc.offsetHeight - 12, rr.top + rr.height / 2 - pc.offsetHeight / 2));
        pc.style.left = x + 'px'; pc.style.top = y + 'px';
      }
      if (window.gsap && !reduceM) {
        window.gsap.fromTo(pc, { opacity: 0, y: coarseP ? 40 : 8, scale: coarseP ? 1 : .96 }, { opacity: 1, y: 0, scale: 1, duration: .3, ease: 'back.out(1.6)' });
        window.gsap.from(pc.querySelectorAll('.pc-bars s'), { scaleY: 0, duration: .55, stagger: .05, ease: 'back.out(1.8)', transformOrigin: '50% 100%' });
        window.gsap.from(pc.querySelector('.pc-shirt'), { rotate: -14, scale: .7, duration: .7, ease: 'elastic.out(1,.4)' });
      }
    };
    if (!coarseP) {
      tbody.addEventListener('mouseover', function (e) { var tr = e.target.closest('tr[data-pi]'); if (!tr) return; clearTimeout(pcT); var r = byI[tr.getAttribute('data-pi')]; if (r) showPc(r, tr, e); });
      tbody.addEventListener('mouseleave', function () { pcT = setTimeout(hidePc, 260); });
      pc.addEventListener('mouseenter', function () { clearTimeout(pcT); });
      pc.addEventListener('mouseleave', function () { pcT = setTimeout(hidePc, 200); });
      addEventListener('scroll', function () { if (!pc.hidden && !pc.matches(':hover')) hidePc(); }, { passive: true });
    } else {
      tbody.addEventListener('click', function (e) { if (e.target.closest('a')) return; var tr = e.target.closest('tr[data-pi]'); if (!tr) return; pcFor = null; showPc(byI[tr.getAttribute('data-pi')], tr, e); });
      document.addEventListener('click', function (e) { if (!pc.hidden && !pc.contains(e.target) && !e.target.closest('#ptable tbody')) hidePc(); });
    }
    pc.addEventListener('click', function (e) {
      if (e.target.closest('[data-x]')) { hidePc(); return; }
      var b = e.target.closest('[data-add]'); if (!b) return; var r = byI[pcFor]; if (!r) return;
      var why = squadAdd({ i: r.i, team: r.team, pos: r.pos, price: r.price });
      if (why) { toast(why); if (window.gsap) window.gsap.fromTo(b, { x: -8 }, { x: 0, duration: .5, ease: 'elastic.out(1,.3)' }); return; }
      var n = squadIds(squadGet()).length;
      b.outerHTML = '<a class="btn ghost" href="/squad-builder/">In your squad ✓ (' + n + '/15)</a>';
      toast(r.name + ' signed. ' + n + '/15 in your squad'); burstAt(pc, 30);
      window.dispatchEvent(new CustomEvent('ffg:poke', { detail: { what: 'Signed ' + r.name, x: e.clientX, y: e.clientY } }));
    });
    // the galaxy sends a click here: filter to that player and bring the row into view
    window.addEventListener('ffg:find-player', function (e) {
      q.value = e.detail.name; posV = ''; $$('#f-pos button').forEach(function (o) { o.classList.toggle('on', !o.getAttribute('data-v')); });
      priceEl.value = '999'; render();
      var tr = $('#ptable tbody tr'); var box = $('#ptable');
      if (box) box.scrollIntoView({ behavior: 'smooth', block: 'start' });
      if (tr) { tr.classList.remove('hl'); void tr.offsetWidth; tr.classList.add('hl'); }
      track('galaxy_click');
    });
  }

  /* ---------- player pages: add him to your squad, or make him your captain ---------- */
  var plAct = $('.pl-act');
  if (plAct) {
    var me = JSON.parse(plAct.getAttribute('data-me')), addB = $('[data-pl="add"]', plAct), capB = $('[data-pl="cap"]', plAct);
    var plSync = function () {
      if (squadIds(squadGet()).indexOf(me.i) > -1) addB.outerHTML = '<a class="btn ghost" data-pl="in" href="/squad-builder/">In your squad ✓</a>';
      var c = store.get('ffg_cap', {}); if (c.gw === String(me.gw) && c.n === me.name) capB.textContent = 'Your captain ✓';
    };
    plAct.addEventListener('click', function (e) {
      var b = e.target.closest('[data-pl]'); if (!b) return;
      if (b.getAttribute('data-pl') === 'add') {
        var why = squadAdd(me); if (why) { toast(why); if (window.gsap) window.gsap.fromTo(b, { x: -8 }, { x: 0, duration: .5, ease: 'elastic.out(1,.3)' }); return; }
        var n = squadIds(squadGet()).length; toast(me.name + ' signed. ' + n + '/15 in your squad'); burstAt(b, 34);
        window.dispatchEvent(new CustomEvent('ffg:player-cheer')); window.dispatchEvent(new CustomEvent('ffg:poke', { detail: { what: 'Signed ' + me.name, x: e.clientX, y: e.clientY } })); addB = b; plSync();
      }
      if (b.getAttribute('data-pl') === 'cap') {
        var c = store.get('ffg_cap', {}), first = c.paid !== String(me.gw);
        store.set('ffg_cap', { gw: String(me.gw), i: me.cap, n: me.name, paid: String(me.gw) }); burstAt(b, 34); toast(me.name + ' wears the armband');
        window.dispatchEvent(new CustomEvent('ffg:player-cheer'));
        if (first) window.dispatchEvent(new CustomEvent('ffg:game', { detail: { pts: 10, why: 'Captain picked' } }));
        plSync();
      }
    });
    plSync();
  }

  /* ---------- fixtures: light up a team's run ---------- */
  var fxT = $('table.fixtures');
  if (fxT) {
    var fxClear = $('.fx-clear'), fxBest = $('.fx-best'), litT = '';
    var light = function (t, fromScene) {
      var tr = $('tbody tr[data-t="' + t + '"]', fxT); if (!tr) return;
      if (litT === t && !fromScene) { unlight(); return; }
      litT = t; fxT.classList.add('focus'); $$('tbody tr', fxT).forEach(function (o) { o.classList.toggle('lit', o === tr); });
      if (fxClear) fxClear.hidden = false;
      var cells = $$('td.fd', tr), run = $('td.run', tr), g = window.gsap;
      if (g && !reduceM) {
        g.fromTo(cells, { scale: .55, rotateX: -80, opacity: .2 }, { scale: 1, rotateX: 0, opacity: 1, duration: .6, stagger: .09, ease: 'back.out(2.2)', clearProps: 'transform' });
        var target = parseFloat(run.textContent), o = { v: 0 };
        g.to(o, { v: target, duration: .9, delay: .15, ease: 'power2.out', onUpdate: function () { run.textContent = (o.v >= 0 ? '+' : '') + o.v.toFixed(1); } });
      }
      var rank = $$('tbody tr', fxT).indexOf(tr) + 1;
      toast(tr.querySelector('th').textContent + ': ' + (rank === 1 ? 'the easiest run of all' : rank <= 5 ? 'a top five run' : rank > $$('tbody tr', fxT).length - 5 ? 'one of the toughest runs' : 'run ranked ' + rank));
      if (!fromScene) window.dispatchEvent(new CustomEvent('ffg:team', { detail: { t: t } }));
    };
    var unlight = function () { litT = ''; fxT.classList.remove('focus'); $$('tbody tr', fxT).forEach(function (o) { o.classList.remove('lit'); }); if (fxClear) fxClear.hidden = true; window.dispatchEvent(new CustomEvent('ffg:team', { detail: { t: '' } })); };
    fxT.addEventListener('click', function (e) { var tr = e.target.closest('tbody tr[data-t]'); if (tr) light(tr.getAttribute('data-t')); });
    if (fxBest) fxBest.addEventListener('click', function () { var t = fxBest.getAttribute('data-t'), tr = $('tbody tr[data-t="' + t + '"]', fxT); light(t); if (tr) tr.scrollIntoView({ behavior: reduceM ? 'auto' : 'smooth', block: 'center' }); burstAt(fxBest, 30); });
    if (fxClear) fxClear.addEventListener('click', unlight);
    window.addEventListener('ffg:team-scene', function (e) { light(e.detail.t, true); });
  }

  /* ---------- Captain Clash ---------- */
  var clashBox = $('#clash');
  if (clashBox) {
    var CD = JSON.parse($('#clashdata').textContent), picks = store.get('ffg_clash', {}), seen = store.get('ffg_clash_seen', {});
    var pp = function (p) { return { n: p.name, t: p.team, v: p.proj }; };
    var status = function (g) { return g.results ? 'done' : (new Date() < new Date(g.deadline) ? 'open' : 'locked'); };
    var right = function (g, i, side) {
      var p = g.pairs[i], ra = g.results[p.a.id], rb = g.results[p.b.id];
      return side === 'a' ? ra >= rb : rb >= ra;
    };
    var tally = function () {
      var streak = 0, best = 0, ok = 0, tot = 0;
      CD.gws.forEach(function (g) {
        if (!g.results) return;
        (picks[g.gw] || []).forEach(function (side, i) {
          if (!side) return; tot++;
          if (right(g, i, side)) { ok++; streak++; best = Math.max(best, streak); } else streak = 0;
        });
      });
      return { streak: streak, best: best, ok: ok, tot: tot };
    };
    // a mate's challenge: /captain-clash/?vs=20-aba. Kept so the result can be settled after the gameweek.
    var rivals = store.get('ffg_clash_vs', {}), sent = store.get('ffg_clash_sent', {}), dare = (QS.get('vs') || '').match(/^(\d{1,2})-([ab]{1,5})$/);
    if (dare) {
      var dg = CD.gws.filter(function (g) { return g.gw === +dare[1]; })[0];
      if (dg && dg.pairs.length === dare[2].length && sent[dare[1]] !== dare[2]) { rivals[dare[1]] = dare[2]; store.set('ffg_clash_vs', rivals); track('challenge_open', { game: 'clash' }); }
    }
    var codeOf = function (g) { var m = picks[g.gw] || []; return g.pairs.every(function (p, i) { return m[i]; }) ? g.pairs.map(function (p, i) { return m[i]; }).join('') : ''; };
    var versus = function (g, st) {
      var r = rivals[g.gw]; if (!r) return '';
      var mine = codeOf(g), t, same = 0, me = 0, them = 0;
      g.pairs.forEach(function (p, i) { if (mine && mine[i] === r[i]) same++; if (st === 'done') { if (right(g, i, r[i])) them++; if (mine && right(g, i, mine[i])) me++; } });
      if (st === 'done') t = !mine ? 'Your mate got <b>' + them + ' of ' + g.pairs.length + '</b>. You did not finish your calls that week.' : (me > them ? 'You win' : me < them ? 'Your mate wins' : 'All square') + ': you got <b>' + me + '</b>, they got <b>' + them + '</b>.';
      else if (!mine) t = st === 'open' ? '<b>You have been challenged.</b> Their calls are marked below. Make yours before the deadline.' : 'Your mate challenged you, but the deadline has passed. Get them back next gameweek.';
      else t = same === g.pairs.length ? 'You and your mate made the same calls.' : 'You and your mate disagree on <b>' + (g.pairs.length - same) + ' of ' + g.pairs.length + '</b>. Come back after the last match to see who was right.';
      return '<div class="vs-note">' + t + '</div>';
    };
    var renderClash = function () {
      var t = tally(), html = '<div class="clash-score">' +
        '<div class="score-box fire"><b>' + t.streak + '</b><span>Current streak</span></div>' +
        '<div class="score-box"><b>' + t.best + '</b><span>Best streak</span></div>' +
        '<div class="score-box"><b>' + t.ok + '/' + t.tot + '</b><span>Correct calls</span></div></div>';
      CD.gws.slice().reverse().forEach(function (g) {
        var st = status(g), mine = picks[g.gw] || [];
        var label = st === 'open' ? 'Open · locks ' + new Date(g.deadline).toLocaleString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })
          : st === 'locked' ? 'Locked · results after the last match' : 'Final';
        html += '<section class="gw-block"><div class="gw-title"><h2>Gameweek ' + g.gw + '</h2><span class="st">' + label + '</span></div>' + versus(g, st);
        g.pairs.forEach(function (p, i) {
          html += '<div class="vs">' + ['a', 'b'].map(function (side, j) {
            var pl = p[side], cls = 'vs-p' + (mine[i] === side ? ' pick' : '');
            if (st === 'done') cls += right(g, i, side) ? ' right' : ' wrong';
            var extra = st === 'done' ? '<span class="pts">' + g.results[pl.id] + ' pts</span>' : '<span class="proj">MODEL ' + pl.proj.toFixed(1) + ' · ' + pl.own.toFixed(1) + '% OWNED</span>';
            var btn = '<button class="' + cls + '" data-gw="' + g.gw + '" data-i="' + i + '" data-side="' + side + '"' + (st !== 'open' ? ' disabled' : '') + '>' +
              '<b>' + esc(pl.name) + '</b><small>' + esc(pl.team) + ' · ' + pl.pos + '</small>' + extra + ((rivals[g.gw] || '')[i] === side ? '<span class="vs-them">Your mate</span>' : '') + '</button>';
            return j === 0 ? btn + '<div class="vs-mid">VS</div>' : btn;
          }).join('') + '</div>';
        });
        if (mine.filter(Boolean).length) html += '<div class="share-row">' + (codeOf(g) ? '<button class="btn hot" data-link-share data-dare="' + g.gw + '">' + (g.results ? 'Share my calls' : 'Challenge a mate') + '</button>' : '') + '<button class="btn ' + (codeOf(g) ? 'ghost' : 'hot') + '" data-share-img="' + g.gw + '">Share picture</button><button class="btn ghost" data-share="' + g.gw + '">Copy as text</button></div>';
        html += '</section>';
      });
      clashBox.innerHTML = html;
      $$('.vs-p', clashBox).forEach(function (b) {
        b.addEventListener('click', function () {
          var gw = b.getAttribute('data-gw'), i = +b.getAttribute('data-i'), side = b.getAttribute('data-side');
          picks[gw] = picks[gw] || []; picks[gw][i] = side; store.set('ffg_clash', picks);
          track('clash_pick', { gw: gw });
          var all = picks[gw].filter(Boolean).length === CD.gws.filter(function (g) { return String(g.gw) === gw; })[0].pairs.length;
          renderClash();
          var gp = CD.gws.filter(function (g) { return String(g.gw) === gw; })[0].pairs[i];
          emit('ffg:clash', '__ffgClash', { pair: [pp(gp.a), pp(gp.b)], side: side, burst: true });
          var nb = $('.vs-p[data-gw="' + gw + '"][data-i="' + i + '"][data-side="' + side + '"]');
          if (nb) burstAt(nb, all ? 140 : 30);
          toast(all ? 'All calls locked in. Good luck!' : 'Call saved');
        });
      });
      $$('[data-dare]', clashBox).forEach(function (b) {
        b.addEventListener('click', function () {
          var gw = b.getAttribute('data-dare'), g = CD.gws.filter(function (x) { return String(x.gw) === gw; })[0], code = codeOf(g);
          sent[gw] = code; store.set('ffg_clash_sent', sent);
          shareLink(g.results ? 'How my Gameweek ' + gw + ' captain calls turned out.' : 'My Gameweek ' + gw + ' calls: ' + g.pairs.map(function (p, i) { return p[code[i]].name; }).join(', ') + '. Think you can beat me?', '/captain-clash/c/' + gw + '-' + code + '/', 'clash');
        });
      });
      $$('[data-share]', clashBox).forEach(function (b) {
        b.addEventListener('click', function () {
          var gw = +b.getAttribute('data-share'), g = CD.gws.filter(function (x) { return x.gw === gw; })[0], mine = picks[gw] || [];
          var lines = g.pairs.map(function (p, i) {
            var side = mine[i]; if (!side) return '';
            var me = p[side].name, them = p[side === 'a' ? 'b' : 'a'].name;
            var mark = g.results ? (right(g, i, side) ? '✅' : '❌') : '⚡';
            return mark + ' ' + me + ' over ' + them;
          }).filter(Boolean);
          share('Captain Clash · GW' + gw + '\n' + lines.join('\n') + (g.results ? '\nStreak: ' + tally().streak + ' 🔥' : '') + '\nPlay free: https://fantasyformguide.com/captain-clash/');
          track('clash_share', { gw: gw });
        });
      });
      $$('[data-share-img]', clashBox).forEach(function (b) {
        b.addEventListener('click', function () {
          var gw = +b.getAttribute('data-share-img'), g = CD.gws.filter(function (x) { return x.gw === gw; })[0], mine = picks[gw] || [], t = tally();
          var rows = g.pairs.map(function (p, i) { var side = mine[i]; if (!side) return null; return { me: p[side].name, them: p[side === 'a' ? 'b' : 'a'].name, ok: g.results ? right(g, i, side) : null }; }).filter(Boolean);
          var cv = drawCard({ kicker: 'Captain Clash · GW' + gw, title: 'My calls', score: g.results ? t.streak + '🔥' : rows.length + '/' + g.pairs.length, scoreCol: '#ff5a1f', url: 'fantasyformguide.com/captain-clash',
            draw: function (c, F, W) {
              rows.forEach(function (r, k) {
                var y = 470 + k * 190;
                c.fillStyle = '#ffffff'; c.beginPath(); c.roundRect(70, y, W - 140, 160, 34); c.fill();
                c.fillStyle = r.ok === null ? '#c8f53c' : r.ok ? '#0fa356' : '#ff5a1f'; c.beginPath(); c.roundRect(96, y + 30, 100, 100, 26); c.fill();
                c.fillStyle = r.ok === null ? '#0b1a12' : '#fff'; c.font = F(900, 62); c.textAlign = 'center'; c.fillText(r.ok === null ? '?' : r.ok ? '✓' : '✗', 146, y + 102); c.textAlign = 'left';
                c.fillStyle = '#0b1a12'; c.font = F(900, 54); c.fillText(r.me.toUpperCase(), 232, y + 82);
                c.fillStyle = '#4d6156'; c.font = F(700, 34); c.fillText('over ' + r.them, 234, y + 128);
              });
              c.fillStyle = '#4d6156'; c.font = F(700, 38); c.fillText(g.results ? 'Streak ' + t.streak + ' · best ' + t.best + ' · ' + t.ok + '/' + t.tot + ' right' : 'Locked in. Can you beat me?', 70, 470 + Math.max(1, rows.length) * 190 + 40);
            } });
          shareImage(cv, 'My Captain Clash calls for GW' + gw + '. Play free: https://fantasyformguide.com/captain-clash/', 'captain-clash-gw' + gw + '.png');
          track('clash_share_img', { gw: gw });
        });
      });
    };
    renderClash();
    // tell the 3D arena what to show: the latest gameweek's first clash, your call and the result
    (function () {
      var g = CD.gws[CD.gws.length - 1]; if (!g || !g.pairs.length) return;
      var mine = picks[g.gw] || [], i = mine[0] ? 0 : mine.findIndex(Boolean); if (i < 0) i = 0;
      var p = g.pairs[i], d = { pair: [pp(p.a), pp(p.b)], side: mine[i] || null };
      if (g.results) d.win = g.results[p.a.id] >= g.results[p.b.id] ? 'a' : 'b';
      emit('ffg:clash', '__ffgClash', d);
    })();
    CD.gws.forEach(function (g) {
      if (g.results && !seen[g.gw] && (picks[g.gw] || []).some(function (s, i) { return s && right(g, i, s); })) {
        seen[g.gw] = 1; store.set('ffg_clash_seen', seen); setTimeout(function () { burst(null, null, 200, 11); toast('Results are in!'); }, 400);
      }
    });
  }

  /* ---------- Guess the Player ---------- */
  var gBox = $('#guess');
  if (gBox) {
    var GD = JSON.parse($('#guessdata').textContent), byId = {};
    GD.players.forEach(function (p) { byId[p.i] = p; });
    var now = new Date(), today = Date.UTC(now.getFullYear(), now.getMonth(), now.getDate());
    var p0 = GD.start.split('-'), dayIdx = Math.max(0, Math.round((today - Date.UTC(+p0[0], +p0[1] - 1, +p0[2])) / 86400000));
    var targetId = GD.targets[dayIdx % GD.targets.length], T = byId[targetId];
    var S = store.get('ffg_guess', {});
    if (S.day !== dayIdx) S = { day: dayIdx, guesses: [], done: false, won: false };
    var stats = store.get('ffg_guess_stats', { played: 0, won: 0, streak: 0, best: 0, last: -9 });
    var MAX = 6;
    var cmpNum = function (gv, tv, close, fmt) {
      var d = tv - gv, cls = Math.abs(d) < 1e-9 ? 'y' : (Math.abs(d) <= close ? 'c' : 'n');
      var arrow = cls === 'y' ? '' : (d > 0 ? ' ▲' : ' ▼');
      return { cls: cls, html: fmt(gv) + '<em>' + arrow + '</em>' };
    };
    var cells = function (g) {
      return [
        { cls: g.t === T.t ? 'y' : 'n', html: esc(g.t) },
        { cls: g.p === T.p ? 'y' : 'n', html: g.p },
        cmpNum(g.c, T.c, 5, function (v) { return '£' + (v / 10).toFixed(1); }),
        cmpNum(g.g, T.g, 2, String),
        cmpNum(g.a, T.a, 2, String),
        (function () { var c = cmpNum(g.o, T.o, 3, function (v) { return v.toFixed(1) + '%'; }); if (Math.abs(T.o - g.o) <= .5) c.cls = 'y'; return c; })()
      ];
    };
    var emoji = { y: '🟩', c: '🟨', n: '⬛' };
    var finish = function (won) {
      S.done = true; S.won = won; store.set('ffg_guess', S);
      stats.played++; if (won) { stats.won++; stats.streak = stats.last === dayIdx - 1 ? stats.streak + 1 : 1; stats.best = Math.max(stats.best, stats.streak); stats.last = dayIdx; } else stats.streak = 0;
      store.set('ffg_guess_stats', stats);
      track('guess_finish', { won: won, guesses: S.guesses.length });
      if (won) setTimeout(function () { burst(null, null, 220, 12); }, 600);
    };
    var gBeat = (QS.get('beat') || '').match(/^([1-6]|x)$/), gDay = QS.get('d'), gOld = gDay !== null && +gDay !== dayIdx + 1;
    if (gBeat) track('challenge_open', { game: 'guess' });
    var guessVersus = function () {
      if (!gBeat) return '';
      var n = gBeat[1] === 'x' ? 7 : +gBeat[1], got = n === 7 ? 'could not get it' : 'got it in <b>' + n + '</b>', t;
      if (gOld) t = 'That challenge was for a different day\'s player, and your mate ' + got + '. Here is today\'s.';
      else if (!S.done) t = 'Your mate ' + got + '. Your turn.';
      else { var m = S.won ? S.guesses.length : 7; t = (m < n ? 'You win' : m > n ? 'Your mate wins' : 'All square') + ': your mate ' + got + '.'; }
      return '<div class="vs-note">' + t + '</div>';
    };
    var renderGuess = function () {
      var html = guessVersus() + '<div class="guess-top"><div class="mystery"><span class="q">?</span><div><b>Puzzle #' + (dayIdx + 1) + '</b>' +
        '<span class="muted">Guess ' + Math.min(S.guesses.length + (S.done ? 0 : 1), MAX) + ' of ' + MAX + '</span></div></div>' +
        '<div class="score-box fire"><b>' + stats.streak + '</b><span>Streak</span></div><div class="score-box"><b>' + stats.won + '/' + stats.played + '</b><span>Solved</span></div></div>';
      if (!S.done) html += '<div class="ac"><input id="g-in" autocomplete="off" placeholder="Type a player name…" aria-label="Guess a player"><ul id="g-list" data-lenis-prevent hidden></ul></div>';
      html += '<div class="g-head"><span>Player</span><span>Team</span><span>Pos</span><span>Price</span><span>Goals</span><span>Assists</span><span>Owned</span></div>';
      S.guesses.forEach(function (id) {
        var g = byId[id]; if (!g) return;
        html += '<div class="g-row"><div>' + esc(g.n) + '</div>' + cells(g).map(function (c) { return '<div class="' + c.cls + '">' + c.html + '</div>'; }).join('') + '</div>';
      });
      for (var k = S.guesses.length; k < MAX; k++) html += '<div class="g-row empty">' + '<div></div>'.repeat(7) + '</div>';
      if (S.done) {
        html += '<div class="result' + (S.won ? '' : ' lost') + '"><p class="kicker">' + (S.won ? 'Got him in ' + S.guesses.length : 'Unlucky') + '</p><h2>' + esc(T.n) + '</h2>' +
          '<p>' + esc(T.t) + ' · ' + T.p + ' · £' + (T.c / 10).toFixed(1) + 'm · ' + T.g + ' goals · ' + T.a + ' assists · ' + T.s + ' pts</p>' +
          '<div class="cta-row"><button class="btn hot" id="g-dare" data-link-share>Challenge a mate</button><button class="btn ghost" id="g-share-img">Share picture</button><button class="btn ghost" id="g-share">Copy as text</button><a class="btn ghost" href="/captain-clash/">Play Captain Clash</a></div>' +
          '<p class="muted">New player at midnight.</p></div>';
      }
      gBox.innerHTML = html;
      var inp = $('#g-in'), list = $('#g-list'), sel = 0, matches = [];
      if (inp) {
        var draw = function () {
          list.innerHTML = matches.map(function (p, i) { return '<li data-id="' + p.i + '" class="' + (i === sel ? 'on' : '') + '"><b>' + esc(p.n) + '</b><small>' + esc(p.t) + ' · ' + p.p + '</small></li>'; }).join('');
          list.hidden = !matches.length;
          $$('li', list).forEach(function (li) { li.addEventListener('mousedown', function (e) { e.preventDefault(); pick(+li.getAttribute('data-id')); }); });
        };
        var norm = function (s) { return s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase(); };
        inp.addEventListener('input', function () {
          var t = norm(inp.value.trim()); sel = 0;
          matches = t.length < 2 ? [] : GD.players.filter(function (p) { return norm(p.n).indexOf(t) > -1 && S.guesses.indexOf(p.i) < 0; }).slice(0, 8);
          draw();
        });
        inp.addEventListener('keydown', function (e) {
          if (e.key === 'ArrowDown') { sel = Math.min(sel + 1, matches.length - 1); draw(); e.preventDefault(); }
          else if (e.key === 'ArrowUp') { sel = Math.max(sel - 1, 0); draw(); e.preventDefault(); }
          else if (e.key === 'Enter' && matches[sel]) { pick(matches[sel].i); }
        });
        if (S.guesses.length) inp.focus({ preventScroll: true });
      }
      emitGuess(false);
      var dareG = $('#g-dare');
      if (dareG) dareG.addEventListener('click', function () {
        shareLink(S.won ? 'I got today\'s mystery player in ' + S.guesses.length + '. Can you beat that?' : 'Today\'s mystery player beat me. Can you get it?', '/guess/c/' + (S.won ? S.guesses.length : 'x') + '/?d=' + (dayIdx + 1), 'guess');
      });
      var shareImg = $('#g-share-img');
      if (shareImg) shareImg.addEventListener('click', function () {
        var rowsG = S.guesses.map(function (id) { return cells(byId[id]).map(function (c) { return c.cls; }); });
        var cv = drawCard({ kicker: 'Guess the Player #' + (dayIdx + 1), title: S.won ? 'Solved' : 'Stumped', score: (S.won ? S.guesses.length : 'X') + '/' + MAX, scoreCol: S.won ? '#0fa356' : '#ff5a1f', url: 'fantasyformguide.com/guess',
          draw: function (c, F, W) {
            var labels = ['TEAM', 'POS', 'PRICE', 'GOALS', 'AST', 'OWN'], sz = 118, gap = 22, x0 = (W - (sz * 6 + gap * 5)) / 2, y0 = 470;
            c.fillStyle = '#4d6156'; c.font = F(800, 26); c.textAlign = 'center';
            labels.forEach(function (l, j) { c.fillText(l, x0 + j * (sz + gap) + sz / 2, y0 - 18); });
            rowsG.forEach(function (r, k) { r.forEach(function (cl, j) { c.fillStyle = cl === 'y' ? '#0fa356' : cl === 'c' ? '#ffd23f' : '#2b3a31'; c.beginPath(); c.roundRect(x0 + j * (sz + gap), y0 + k * (sz * .78 + gap), sz, sz * .78, 22); c.fill(); }); });
            c.textAlign = 'left'; c.fillStyle = '#4d6156'; c.font = F(700, 38);
            c.fillText('Streak ' + stats.streak + ' · solved ' + stats.won + '/' + stats.played, x0, y0 + rowsG.length * (sz * .78 + gap) + 50);
          } });
        shareImage(cv, 'Guess the Player #' + (dayIdx + 1) + ' ' + (S.won ? S.guesses.length : 'X') + '/' + MAX + '. Can you do better? https://fantasyformguide.com/guess/', 'guess-the-player-' + (dayIdx + 1) + '.png');
        track('guess_share_img');
      });
      var shareBtn = $('#g-share');
      if (shareBtn) shareBtn.addEventListener('click', function () {
        var grid = S.guesses.map(function (id) { return cells(byId[id]).map(function (c) { return emoji[c.cls]; }).join(''); }).join('\n');
        share('Guess the Player #' + (dayIdx + 1) + ' ' + (S.won ? S.guesses.length : 'X') + '/' + MAX + '\n' + grid + '\nhttps://fantasyformguide.com/guess/');
        track('guess_share');
      });
    };
    // tell the 3D mystery player which clues are cracked
    var emitGuess = function (burst) {
      var vals = [T.t, T.p, '£' + (T.c / 10).toFixed(1) + 'M', T.g + ' GOALS', T.a + ' ASSISTS', T.o.toFixed(1) + '% OWNED'], ok = [0, 0, 0, 0, 0, 0];
      S.guesses.forEach(function (id) { var g = byId[id]; if (g) cells(g).forEach(function (c, j) { if (c.cls === 'y') ok[j] = 1; }); });
      if (S.done) ok = [1, 1, 1, 1, 1, 1];
      emit('ffg:guess', '__ffgGuess', { clues: vals.map(function (v, j) { return { v: v, ok: !!ok[j] }; }), team: ok[0] ? T.t : null, t: T.t, done: S.done, won: S.won, name: T.n, sub: T.t + ' · ' + T.p + ' · £' + (T.c / 10).toFixed(1) + 'm', burst: burst });
    };
    var pick = function (id) {
      if (S.done || S.guesses.indexOf(id) > -1) return;
      S.guesses.push(id); store.set('ffg_guess', S);
      if (id === targetId) finish(true); else if (S.guesses.length >= MAX) finish(false);
      renderGuess(); emitGuess(true);
      var last = $$('.g-row:not(.empty)').pop();
      if (last && window.gsap && !reduceM) {
        window.gsap.from(last.children, { rotateX: -90, opacity: 0, transformOrigin: '50% 0%', duration: .45, stagger: .09, ease: 'back.out(2)' });
        if (!S.won) window.gsap.fromTo(last, { x: 0 }, { x: 9, duration: .6, ease: window.CustomWiggle ? 'ffgShake' : 'none', delay: .7, clearProps: 'x' });
      }
      if (!S.done) { if (last && $$('.y', last).length >= 3) burstAt(last, 24); }
    };
    renderGuess();
  }
})();
