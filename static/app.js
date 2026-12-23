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

  /* ---------- nav ---------- */
  var burger = $('.burger'), nav = $('#nav');
  if (burger) burger.addEventListener('click', function () { burger.setAttribute('aria-expanded', nav.classList.toggle('open')); });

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

  /* ---------- projections table ---------- */
  var pd = $('#pdata');
  if (pd) {
    var rows = JSON.parse(pd.textContent), tbody = $('#ptable tbody'), sortK = 'proj', dir = -1, posV = '';
    var priceEl = $('#f-price'), q = $('#f-q');
    var render = function () {
      var mx = +priceEl.value, term = q.value.trim().toLowerCase();
      tbody.innerHTML = rows.filter(function (r) {
        return (!posV || r.pos === posV) && r.price <= mx && (!term || (r.name + ' ' + r.team).toLowerCase().indexOf(term) > -1);
      }).sort(function (a, b) { var x = a[sortK], y = b[sortK]; return (typeof x === 'string' ? x.localeCompare(y) : x - y) * dir; })
        .slice(0, 200).map(function (r) {
          return '<tr><td><b>' + esc(r.name) + '</b><small>' + esc(r.team) + ' · ' + r.pos + '</small></td><td>' + esc(r.fx) + '</td>' +
            '<td class="n">£' + (r.price / 10).toFixed(1) + 'm</td><td class="n">' + r.own.toFixed(1) + '%</td><td class="n">' + r.form.toFixed(1) + '</td>' +
            '<td class="n">' + r.xgi90.toFixed(2) + '</td><td class="n">' + r.pts + '</td><td class="n"><b style="color:var(--lime);font-family:var(--led)">' + r.proj.toFixed(1) + '</b></td><td class="n">' + r.proj6.toFixed(1) + '</td></tr>';
        }).join('');
    };
    $$('#f-pos button').forEach(function (b) {
      b.addEventListener('click', function () { $$('#f-pos button').forEach(function (o) { o.classList.remove('on'); }); b.classList.add('on'); posV = b.getAttribute('data-v'); render(); });
    });
    $$('#ptable th').forEach(function (th) {
      th.addEventListener('click', function () {
        var k = th.getAttribute('data-k'); dir = (k === sortK) ? -dir : (k === 'name' || k === 'fx' ? 1 : -1); sortK = k;
        $$('#ptable th').forEach(function (o) { o.classList.remove('asc', 'desc'); }); th.classList.add(dir === 1 ? 'asc' : 'desc'); render();
      });
    });
    priceEl.addEventListener('change', render); q.addEventListener('input', render); render();
  }

  /* ---------- Captain Clash ---------- */
  var clashBox = $('#clash');
  if (clashBox) {
    var CD = JSON.parse($('#clashdata').textContent), picks = store.get('ffg_clash', {}), seen = store.get('ffg_clash_seen', {});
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
    var renderClash = function () {
      var t = tally(), html = '<div class="clash-score">' +
        '<div class="score-box fire"><b>' + t.streak + '</b><span>Current streak</span></div>' +
        '<div class="score-box"><b>' + t.best + '</b><span>Best streak</span></div>' +
        '<div class="score-box"><b>' + t.ok + '/' + t.tot + '</b><span>Correct calls</span></div></div>';
      CD.gws.slice().reverse().forEach(function (g) {
        var st = status(g), mine = picks[g.gw] || [];
        var label = st === 'open' ? 'Open · locks ' + new Date(g.deadline).toLocaleString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })
          : st === 'locked' ? 'Locked · results after the last match' : 'Final';
        html += '<section class="gw-block"><div class="gw-title"><h2>Gameweek ' + g.gw + '</h2><span class="st">' + label + '</span></div>';
        g.pairs.forEach(function (p, i) {
          html += '<div class="vs">' + ['a', 'b'].map(function (side, j) {
            var pl = p[side], cls = 'vs-p' + (mine[i] === side ? ' pick' : '');
            if (st === 'done') cls += right(g, i, side) ? ' right' : ' wrong';
            var extra = st === 'done' ? '<span class="pts">' + g.results[pl.id] + ' pts</span>' : '<span class="proj">MODEL ' + pl.proj.toFixed(1) + ' · ' + pl.own.toFixed(1) + '% OWNED</span>';
            var btn = '<button class="' + cls + '" data-gw="' + g.gw + '" data-i="' + i + '" data-side="' + side + '"' + (st !== 'open' ? ' disabled' : '') + '>' +
              '<b>' + esc(pl.name) + '</b><small>' + esc(pl.team) + ' · ' + pl.pos + '</small>' + extra + '</button>';
            return j === 0 ? btn + '<div class="vs-mid">VS</div>' : btn;
          }).join('') + '</div>';
        });
        if (mine.filter(Boolean).length) html += '<div class="share-row"><button class="btn ghost" data-share="' + g.gw + '">Share my card</button></div>';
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
          var nb = $('.vs-p[data-gw="' + gw + '"][data-i="' + i + '"][data-side="' + side + '"]');
          if (nb) burstAt(nb, all ? 140 : 30);
          toast(all ? 'All calls locked in. Good luck!' : 'Call saved');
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
    };
    renderClash();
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
    var renderGuess = function () {
      var html = '<div class="guess-top"><div class="mystery"><span class="q">?</span><div><b>Puzzle #' + (dayIdx + 1) + '</b>' +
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
          '<div class="cta-row"><button class="btn hot" id="g-share">Share result</button><a class="btn ghost" href="/captain-clash/">Play Captain Clash</a></div>' +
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
      var shareBtn = $('#g-share');
      if (shareBtn) shareBtn.addEventListener('click', function () {
        var grid = S.guesses.map(function (id) { return cells(byId[id]).map(function (c) { return emoji[c.cls]; }).join(''); }).join('\n');
        share('Guess the Player #' + (dayIdx + 1) + ' ' + (S.won ? S.guesses.length : 'X') + '/' + MAX + '\n' + grid + '\nhttps://fantasyformguide.com/guess/');
        track('guess_share');
      });
    };
    var pick = function (id) {
      if (S.done || S.guesses.indexOf(id) > -1) return;
      S.guesses.push(id); store.set('ffg_guess', S);
      if (id === targetId) finish(true); else if (S.guesses.length >= MAX) finish(false);
      renderGuess();
      if (!S.done) { var last = $$('.g-row:not(.empty)').pop(); if (last && $$('.y', last).length >= 3) burstAt(last, 24); }
    };
    renderGuess();
  }
})();
