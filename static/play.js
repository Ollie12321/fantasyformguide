/* Play layer: every click answers back, and visits, picks and puzzles earn form points.
   Points, levels, streaks, daily challenges and badges live in this browser only (localStorage), no accounts.
   Kept off the operator and safer-gambling pages on purpose (body.calm). */
(function () {
  'use strict';
  var body = document.body;
  if (!body || body.classList.contains('calm')) return;
  var $ = function (s, r) { return (r || document).querySelector(s); };
  var reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
  var G = function () { return window.gsap; };
  var KEY = 'ffg_play';
  var load = function () { try { return JSON.parse(localStorage.getItem(KEY)) || null; } catch (e) { return null; } };
  var S = load() || { xp: 0, streak: 0, best: 0, last: '', pages: {}, players: 0, seenPlayers: {}, badges: {}, daily: { day: '', done: {} }, pokes: { day: '', n: 0 }, shares: {}, ui: true };
  var save = function () { try { localStorage.setItem(KEY, JSON.stringify(S)); } catch (e) {} };
  var dayStr = function (d) { d = d || new Date(); return d.getFullYear() + '-' + (d.getMonth() + 1) + '-' + d.getDate(); };
  var today = dayStr(), yest = dayStr(new Date(Date.now() - 864e5));

  var LEVELS = [[0, 'Sunday League'], [60, 'Academy'], [150, 'Reserves'], [300, 'First Team'], [500, 'Fan Favourite'], [800, 'Club Captain'], [1200, 'International'], [1800, 'Golden Boot'], [2600, "Ballon d'Or"], [3600, 'Legend']];
  var BADGES = {
    first_call: ['⚡', 'First call', 'Made a Captain Clash pick'],
    detective: ['🔎', 'Detective', 'Solved a Guess the Player'],
    sniper: ['🎯', 'Sniper', 'Solved one in three guesses or fewer'],
    hot3: ['🔥', 'On fire', 'Three days in a row'],
    hot7: ['🏆', 'Week warrior', 'Seven days in a row'],
    scout: ['🧭', 'Scout', 'Opened ten player pages'],
    social: ['📣', 'Hype man', 'Shared a card'],
    explorer: ['🗺️', 'Explorer', 'Visited every main page'],
    hattrick: ['⚽', 'Hat-trick', 'Finished all three daily challenges'],
    owl: ['🦉', 'Night owl', 'Checked in after midnight'],
    early: ['🌅', 'Early doors', 'Checked in before 7am'],
    tinkerer: ['🕹️', 'Tinkerer', 'Played with the 3D scenes'],
    gaffer: ['📋', 'The Gaffer', 'Built a full 15-man squad'],
    quickdraw: ['🚦', 'Quick draw', 'Lights-out reaction under 0.25s'],
    clinical: ['🥅', 'Clinical', 'Scored all five penalties'],
    boot: ['🏉', 'Golden boot', 'Kicked all five conversions'],
    organised: ['📅', 'Organised', 'Put every deadline in your calendar'],
    regular: ['🎟️', 'Regular', 'Played the daily shootout'],
  };
  var CHALLENGES = [['clash', 'Make a Captain Clash call', '/captain-clash/'], ['guess', "Play today's Guess the Player", '/guess/'], ['captains', 'Check the captain picks', '/captains/']];
  var MAIN = ['/', '/captain-clash/', '/guess/', '/captains/', '/players/', '/squad-builder/', '/fixtures/'];
  var lvlOf = function (xp) { var i = 0; while (i + 1 < LEVELS.length && xp >= LEVELS[i + 1][0]) i++; return i; };

  // ---------- sounds (on by default; muting anywhere on the site turns them off everywhere)
  var AC = null, BUF = {}, snd = { on: localStorage.getItem('ffg_sound') !== '0' };
  var NAMES = ['ui_click', 'ui_pop', 'ui_coin', 'ui_levelup', 'ui_badge', 'ui_whoosh', 'kick', 'whistle'];
  function sharedCtx() {
    if (window.__ffgAC) return window.__ffgAC;
    try { window.__ffgAC = new (window.AudioContext || window.webkitAudioContext)({ latencyHint: 'interactive' }); } catch (e) { return null; }
    return window.__ffgAC;
  }
  // phones only let audio start inside a tap: resume right there (never after an await), and keep doing so on
  // later taps in case the first one did not count (a swipe, an iOS interruption, coming back from another app)
  function unlock() {
    var c = window.__ffgAC; if (!c || c.state === 'running' || !snd.on) return;
    var r = c.resume(); if (r && r.catch) r.catch(function () {});
    try { var b = c.createBuffer(1, 1, 22050), src = c.createBufferSource(); src.buffer = b; src.connect(c.destination); src.start(0); } catch (e) {}
  }
  ['touchend', 'pointerup', 'click', 'keydown'].forEach(function (ev) { addEventListener(ev, unlock, { capture: true, passive: true }); });
  function initAudio() {
    if (AC) return; AC = sharedCtx(); if (!AC) return;
    NAMES.forEach(function (n) {
      fetch('/static/audio/' + n + '.mp3?v=1').then(function (r) { return r.arrayBuffer(); }).then(function (a) { return AC.decodeAudioData(a); }).then(function (b) { BUF[n] = b; }).catch(function () {});
    });
  }
  function loadSnd(list) { if (!snd.on) return; initAudio(); if (!AC) return; (list || []).forEach(function (n) { if (BUF[n] || BUF[n] === 0) return; BUF[n] = 0; fetch('/static/audio/' + n + '.mp3?v=1').then(function (r) { return r.arrayBuffer(); }).then(function (a) { return AC.decodeAudioData(a); }).then(function (b) { BUF[n] = b; }).catch(function () { delete BUF[n]; }); }); }
  function play(n, vol, rate, dur) {
    if (!snd.on || !S.ui) return; initAudio(); if (!AC) return; if (!BUF[n]) { loadSnd([n]); return; }
    if (AC.state === 'suspended') { var rp = AC.resume(); if (rp && rp.catch) rp.catch(function () {}); }
    var s = AC.createBufferSource(), g = AC.createGain(); s.buffer = BUF[n]; s.playbackRate.value = rate || 1; g.gain.value = vol == null ? .5 : vol;
    s.connect(g); g.connect(AC.destination); s.start();
    // dur: cut a long recording (a roar, a groan) short with a fade
    if (dur) { var t = AC.currentTime; g.gain.setValueAtTime(g.gain.value, t + dur * .6); g.gain.linearRampToValueAtTime(0, t + dur); s.stop(t + dur + .05); }
  }

  // ---------- matchday atmosphere: a quiet stadium crowd under every page that has no 3D stadium of its own,
  // swelling when points land. Starts on the first tap (browsers block sound before that); calm pages stay silent.
  var CROWD_OK = !document.getElementById('stage') && !body.classList.contains('calm'), BED = .045, crowd = null, crowdTries = 0;
  function crowdStart() {
    if (!CROWD_OK || crowd || !snd.on || !S.ui || !acted) return; initAudio(); if (!AC) return;
    if (!BUF.crowd_bed) { loadSnd(['crowd_bed']); if (crowdTries++ < 20) setTimeout(crowdStart, 500); return; }
    if (AC.state === 'suspended') { var rp = AC.resume(); if (rp && rp.catch) rp.catch(function () {}); }
    var s = AC.createBufferSource(), g = AC.createGain(); s.buffer = BUF.crowd_bed; s.loop = true; g.gain.value = 0;
    s.connect(g); g.connect(AC.destination); s.start(0, Math.random() * 6); g.gain.linearRampToValueAtTime(BED, AC.currentTime + 3);
    crowd = { s: s, g: g };
  }
  function crowdStop() { if (!crowd) return; var c = crowd; crowd = null; crowdTries = 0; c.g.gain.cancelScheduledValues(AC.currentTime); c.g.gain.setTargetAtTime(0, AC.currentTime, .25); setTimeout(function () { try { c.s.stop(); } catch (e) {} }, 1500); }
  function swell(v, sec) { if (!crowd) return; var t = AC.currentTime, g = crowd.g.gain; g.cancelScheduledValues(t); g.setValueAtTime(g.value, t); g.linearRampToValueAtTime(v, t + .3); g.linearRampToValueAtTime(BED, t + .3 + (sec || 1.5)); }
  ['pointerdown', 'keydown'].forEach(function (ev) { addEventListener(ev, function () { setTimeout(function () { crowdStart(); if (CROWD_OK || document.getElementById('stage')) loadSnd(['goal_roar', 'sigh']); }, 0); }, { once: true, passive: true }); });
  document.addEventListener('visibilitychange', function () { var c = window.__ffgAC; if (!c) return; var r = document.hidden ? c.suspend() : (snd.on ? c.resume() : null); if (r && r.catch) r.catch(function () {}); });
  window.addEventListener('ffg:sound', function (e) { snd.on = !!e.detail; if (snd.on) S.ui = true; localStorage.setItem('ffg_sound', snd.on ? '1' : '0'); if (snd.on) { initAudio(); crowdStart(); } else crowdStop(); renderPanel(); syncHsnd(); });
  var acted = false; addEventListener('pointerdown', function () { acted = true; }, { once: true, capture: true }); addEventListener('keydown', function () { acted = true; }, { once: true, capture: true });
  var buzz = function (ms) { if (acted && navigator.vibrate) try { navigator.vibrate(ms); } catch (e) {} };

  // ---------- confetti (canvas-confetti), small pops and big celebrations
  var BRAND = ['#c8f53c', '#0fa356', '#ff5a1f', '#ffd23f', '#5ad1ff', '#ffffff'];
  // canvas-confetti loads on the first tap or key press, not at page load (it costs CPU on phones)
  var cfq = [], cfLoading = false;
  function needConfetti(fn) {
    if (window.confetti) return fn ? fn() : null;
    if (fn) cfq.push(fn);
    if (cfLoading) return; cfLoading = true;
    var sc = document.createElement('script'); sc.src = 'https://cdn.jsdelivr.net/npm/canvas-confetti@1.9.3/dist/confetti.browser.min.js'; sc.async = true;
    sc.onload = function () { var q = cfq; cfq = []; q.forEach(function (f) { try { f(); } catch (e) {} }); };
    document.head.appendChild(sc);
  }
  ['pointerdown', 'keydown'].forEach(function (ev) { addEventListener(ev, function () { needConfetti(); }, { once: true, passive: true }); });
  function pop(x, y, n, big) {
    if (reduce) return;
    if (!window.confetti) return acted ? needConfetti(function () { pop(x, y, n, big); }) : null;
    window.confetti({ particleCount: n || 10, spread: big ? 100 : 70, startVelocity: big ? 38 : 16, ticks: big ? 200 : 55, gravity: 1.1, scalar: big ? 1 : .55, decay: .9,
      origin: { x: x / innerWidth, y: y / innerHeight }, colors: BRAND, disableForReducedMotion: true, zIndex: 120 });
  }
  var ballShape = null;
  function celebrate() {
    if (reduce) return;
    if (!window.confetti) return acted ? needConfetti(celebrate) : null;
    if (!ballShape && window.confetti.shapeFromText) try { ballShape = window.confetti.shapeFromText({ text: '⚽', scalar: 2 }); } catch (e) {}
    var shapes = ballShape ? ['star', 'circle', ballShape] : ['star', 'circle'];
    [[0, .7, 60], [1, .7, 120]].forEach(function (o) {
      window.confetti({ particleCount: 70, angle: o[2], spread: 60, startVelocity: 55, origin: { x: o[0], y: o[1] }, colors: BRAND, shapes: shapes, scalar: 1.2, ticks: 260, zIndex: 120 });
    });
  }

  // ---------- floating "+10" where the points were earned
  function floater(txt, x, y, gold, short) {
    var el = document.createElement('div'); el.className = 'xp-float' + (gold ? ' gold' : ''); el.textContent = txt;
    body.appendChild(el); var w = el.offsetWidth; el.style.left = Math.max(w / 2 + 10, Math.min(innerWidth - w / 2 - 10, x)) + 'px'; el.style.top = Math.max(90, Math.min(innerHeight - 30, y)) + 'px';
    var g = G();
    if (g && !reduce) g.fromTo(el, { y: 0, scale: .6, opacity: 0 }, { y: short ? -24 : -70, scale: 1, opacity: 1, duration: .5, ease: 'back.out(2.5)', onComplete: function () { g.to(el, { y: short ? -40 : -110, opacity: 0, duration: .6, delay: .35, ease: 'power2.in', onComplete: function () { el.remove(); } }); } });
    else setTimeout(function () { el.remove(); }, 1200);
  }

  // ---------- header pill: level ring, name and streak flame
  var pill = document.createElement('button'); pill.type = 'button'; pill.className = 'xp-pill'; pill.setAttribute('aria-haspopup', 'dialog'); pill.setAttribute('aria-expanded', 'false');
  pill.innerHTML = '<span class="xp-ring" aria-hidden="true"><svg viewBox="0 0 36 36"><circle cx="18" cy="18" r="15.5" class="bg"/><circle cx="18" cy="18" r="15.5" class="fg"/></svg><b></b></span><span class="xp-t" aria-hidden="true"><em></em><small></small></span><span class="xp-flame" aria-hidden="true">🔥<i></i></span><span class="sr-only"></span>';
  var topIn = $('.top-in'), burger = $('.burger');
  if (topIn) topIn.insertBefore(pill, burger || null);
  var hsnd = document.createElement('button'); hsnd.type = 'button'; hsnd.className = 'hsnd';
  hsnd.innerHTML = '<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path d="M4 9h4l5-4v14l-5-4H4z" fill="currentColor"/><path class="w" d="M16 8.5a5 5 0 0 1 0 7M18.5 6a8.5 8.5 0 0 1 0 12" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/><path class="x" d="M16.5 9.5l5 5m0-5l-5 5" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg><span class="sr-only">Sound</span>';
  if (topIn) topIn.insertBefore(hsnd, pill);
  function syncHsnd() { var on = snd.on && S.ui; hsnd.setAttribute('aria-pressed', String(on)); hsnd.classList.toggle('off', !on); hsnd.title = on ? 'Mute sound' : 'Turn sound on'; }
  syncHsnd();
  hsnd.addEventListener('click', function (e) { e.stopPropagation(); var on = !(snd.on && S.ui); S.ui = true; save(); window.dispatchEvent(new CustomEvent('ffg:sound', { detail: on })); if (on) play('whistle', .14, 1.1, .45); });
  var panel = document.createElement('div'); panel.className = 'xp-panel'; panel.setAttribute('role', 'dialog'); panel.setAttribute('aria-label', 'Your form'); panel.hidden = true; body.appendChild(panel);
  var shownXp = S.xp;
  function renderPill(xpShown) {
    var xp = xpShown == null ? S.xp : xpShown, i = lvlOf(xp), lo = LEVELS[i][0], hi = (LEVELS[i + 1] || [lo + 1000])[0], f = Math.min(1, (xp - lo) / (hi - lo));
    pill.querySelector('.fg').style.strokeDashoffset = (97.4 * (1 - f)).toFixed(1);
    pill.querySelector('b').textContent = i + 1;
    pill.querySelector('em').textContent = LEVELS[i][1];
    pill.querySelector('small').textContent = Math.round(xp) + ' pts';
    pill.querySelector('.xp-flame i').textContent = S.streak;
    pill.querySelector('.xp-flame').classList.toggle('cold', S.streak < 2);
    pill.querySelector('.sr-only').textContent = 'Your form: level ' + (i + 1) + ', ' + LEVELS[i][1] + ', ' + Math.round(xp) + ' points, ' + S.streak + ' day streak';
  }
  function renderPanel() {
    if (panel.hidden) return;
    var i = lvlOf(S.xp), lo = LEVELS[i][0], nx = LEVELS[i + 1], f = nx ? (S.xp - lo) / (nx[0] - lo) : 1;
    var ch = CHALLENGES.map(function (c) { var ok = S.daily.done[c[0]]; return '<a class="xp-ch' + (ok ? ' ok' : '') + '" href="' + c[2] + '"><i>' + (ok ? '✓' : '') + '</i><span>' + c[1] + '</span><b>+' + (ok ? '✓' : '20') + '</b></a>'; }).join('');
    var nDone = CHALLENGES.filter(function (c) { return S.daily.done[c[0]]; }).length;
    var bd = Object.keys(BADGES).map(function (k) { var b = BADGES[k], got = !!S.badges[k]; return '<div class="xp-b' + (got ? ' got' : '') + '" title="' + b[1] + ': ' + b[2] + '"><span>' + (got ? b[0] : '?') + '</span><small>' + b[1] + '</small></div>'; }).join('');
    panel.innerHTML = '<div class="xp-h"><div class="xp-lvl"><span>Level ' + (i + 1) + '</span><b class="xp-name">' + LEVELS[i][1] + '</b></div><div class="xp-st"><b>' + S.streak + '</b><span>day streak</span></div></div>' +
      '<div class="xp-bar"><span style="width:' + (f * 100).toFixed(1) + '%"></span></div><p class="xp-next">' + (nx ? Math.ceil(nx[0] - S.xp) + ' pts to ' + nx[1] : 'Top level. Legend status.') + '</p>' +
      '<h3>Today\'s challenges <small>' + nDone + '/3 · all three = +50</small></h3>' + ch +
      '<h3>Badges <small>' + Object.keys(S.badges).length + '/' + Object.keys(BADGES).length + '</small></h3><div class="xp-bs">' + bd + '</div>' +
      '<label class="xp-snd"><input type="checkbox"' + (snd.on && S.ui ? ' checked' : '') + '> Matchday sounds</label>' +
      (window.__ffgInstall ? '<button class="chip xp-inst" type="button">📲 Add FFG to your home screen</button>' : (/iP(hone|ad)/.test(navigator.userAgent) && !navigator.standalone ? '<p class="xp-fine">📲 Keep it on your phone: tap Share, then Add to Home Screen.</p>' : '')) +
      '<p class="xp-fine">Points live in this browser only. No account, nothing to sign up for.</p>';
    var ib = panel.querySelector('.xp-inst');
    if (ib) ib.addEventListener('click', function () { var p = window.__ffgInstall; if (!p) return; p.prompt(); p.userChoice.then(function (c) { if (c.outcome === 'accepted') { window.__ffgInstall = null; award(20, 'On your home screen'); renderPanel(); } }); });
    var cb = panel.querySelector('.xp-snd input');
    cb.addEventListener('change', function () { S.ui = cb.checked; save(); window.dispatchEvent(new CustomEvent('ffg:sound', { detail: cb.checked })); });
    var g = G(), nm = panel.querySelector('.xp-name');
    if (g && window.ScrambleTextPlugin && !reduce) g.from(nm, { duration: .8, scrambleText: { text: LEVELS[i][1], chars: 'ABCDEFGHIJKLMNOPQRSTUVWXYZ', speed: .6 } });
    if (g && !reduce) g.from(panel.querySelectorAll('.xp-ch, .xp-b'), { y: 10, opacity: 0, duration: .35, stagger: .025, ease: 'power2.out' });
  }
  function openPanel(open) {
    panel.hidden = !open; pill.setAttribute('aria-expanded', String(open));
    if (open) { renderPanel(); var r = pill.getBoundingClientRect(); panel.style.top = (r.bottom + 10) + 'px'; panel.style.right = Math.max(10, innerWidth - r.right) + 'px'; play('ui_whoosh', .35); var g = G(); if (g && !reduce) g.fromTo(panel, { y: -12, opacity: 0, scale: .97 }, { y: 0, opacity: 1, scale: 1, duration: .35, ease: 'back.out(1.8)' }); }
  }
  pill.addEventListener('click', function (e) { e.stopPropagation(); openPanel(panel.hidden); });
  document.addEventListener('click', function (e) { if (!panel.hidden && !panel.contains(e.target) && e.target !== pill) openPanel(false); });
  document.addEventListener('keydown', function (e) { if (e.key === 'Escape' && !panel.hidden) { openPanel(false); pill.focus(); } });

  // ---------- awarding points
  var queue = [], busy = false;
  function award(pts, why, x, y) {
    queue.push([pts, why, x, y]); if (!busy) next();
  }
  function next() {
    var a = queue.shift(); if (!a) { busy = false; return; } busy = true;
    var pts = a[0], why = a[1], r = pill.getBoundingClientRect();
    var fromPill = a[2] == null, x = fromPill ? r.left + r.width / 2 : a[2], y = a[3] == null ? r.bottom + 100 : a[3];
    var lucky = pts >= 5 && Math.random() < .1; if (lucky) pts *= 2;
    var before = lvlOf(S.xp); S.xp += pts; save();
    floater('+' + pts + (lucky ? ' · double!' : '') + (why ? '  ' + why : ''), x, y, lucky, fromPill);
    play(lucky ? 'ui_levelup' : 'ui_coin', lucky ? .35 : .4, lucky ? 1.3 : 1 + Math.random() * .1); buzz(lucky ? [10, 40, 10] : 8); swell(lucky ? .16 : .09, lucky ? 1.8 : .9);
    if (lucky) pop(x, y, 40, true);
    var g = G(), o = { v: shownXp };
    if (g && !reduce) g.to(o, { v: S.xp, duration: .9, ease: 'power2.out', onUpdate: function () { renderPill(o.v); } });
    else renderPill();
    shownXp = S.xp;
    pill.classList.remove('bump'); void pill.offsetWidth; pill.classList.add('bump');
    if (lvlOf(S.xp) > before) setTimeout(function () { levelUp(lvlOf(S.xp)); }, 700);
    setTimeout(next, 420);
  }
  function badge(k) {
    if (S.badges[k] || !BADGES[k]) return; S.badges[k] = today; save();
    var b = BADGES[k], el = document.createElement('div'); el.className = 'xp-toast';
    el.innerHTML = '<span class="xp-medal">' + b[0] + '</span><div><small>Badge unlocked</small><b>' + b[1] + '</b><em>' + b[2] + '</em></div>';
    body.appendChild(el); play('ui_badge', .4); play('goal_roar', .16, 1.05, 1.8); swell(.14, 2); buzz([12, 50, 12]);
    var g = G();
    setTimeout(function () { el.classList.add('in'); var r = el.getBoundingClientRect(); pop(r.left + 40, r.top + 30, 30, false); }, 30);
    if (g && !reduce) g.fromTo(el.querySelector('.xp-medal'), { rotateY: 0 }, { rotateY: 720, duration: 1.2, ease: 'power3.out', delay: .1 });
    setTimeout(function () { el.classList.remove('in'); setTimeout(function () { el.remove(); }, 500); }, 3800);
  }
  function levelUp(i) {
    var el = document.createElement('div'); el.className = 'xp-lvlup'; el.setAttribute('role', 'status');
    el.innerHTML = '<div class="xp-lvlup-in"><small>Level up</small><b class="n">' + (i + 1) + '</b><h2>' + LEVELS[i][1] + '</h2><p>' + (LEVELS[i + 1] ? 'Next: ' + LEVELS[i + 1][1] + ' at ' + LEVELS[i + 1][0] + ' pts' : 'You made it to the top.') + '</p></div>';
    body.appendChild(el); play('ui_levelup', .5); play('goal_roar', .32, 1, 3); swell(.2, 3); buzz([20, 60, 20, 60, 40]); celebrate();
    var g = G();
    if (g && !reduce) {
      g.fromTo(el.querySelector('.xp-lvlup-in'), { scale: .4, rotate: -8, opacity: 0 }, { scale: 1, rotate: 0, opacity: 1, duration: .7, ease: 'back.out(2)' });
      if (window.SplitText) { var sp = window.SplitText.create(el.querySelector('h2'), { type: 'chars' }); g.from(sp.chars, { yPercent: 120, opacity: 0, stagger: .03, duration: .5, ease: 'back.out(2)', delay: .25 }); }
    }
    var close = function () { el.classList.add('out'); setTimeout(function () { el.remove(); }, 400); };
    el.addEventListener('click', close); setTimeout(close, 3200);
  }
  function challenge(k) {
    if (S.daily.day !== today) S.daily = { day: today, done: {} };
    if (S.daily.done[k]) return; S.daily.done[k] = 1; save();
    var c = CHALLENGES.filter(function (q) { return q[0] === k; })[0];
    award(20, 'Challenge: ' + c[1].toLowerCase());
    if (CHALLENGES.every(function (q) { return S.daily.done[q[0]]; })) setTimeout(function () { award(50, 'Hat-trick!'); badge('hattrick'); celebrate(); }, 900);
  }
  window.FFGplay = { award: award, badge: badge, pop: pop, celebrate: celebrate, play: play, load: loadSnd, ctx: sharedCtx, unlock: unlock };

  // ---------- daily check-in and page visits
  if (S.daily.day !== today) S.daily = { day: today, done: {} };
  if (S.pokes.day !== today) S.pokes = { day: today, n: 0 };
  renderPill();
  var path = location.pathname;
  // arrival rewards: added up into one +points, shown once the page has settled
  setTimeout(function () {
    var lp = 0, lw = [];
    if (S.last !== today) {
      S.streak = S.last === yest ? S.streak + 1 : 1; S.best = Math.max(S.best, S.streak); S.last = today; save();
      lp += 20 + Math.min(S.streak, 7) * 5; lw.push(S.streak > 1 ? 'Day ' + S.streak + ' streak' : 'Daily check-in');
      if (S.streak >= 3) badge('hot3'); if (S.streak >= 7) badge('hot7');
      var h = new Date().getHours(); if (h < 4) badge('owl'); else if (h < 7) badge('early');
    }
    if (!S.pages[path]) { S.pages[path] = 1; save(); if (MAIN.indexOf(path) > -1 || path.indexOf('/players/') === 0) { lp += 5; if (!lw.length) lw.push('New page'); } }
    if (MAIN.every(function (p) { return S.pages[p]; })) badge('explorer');
    if (/^\/players\/[^/]+\/$/.test(path) && !S.seenPlayers[path]) { S.seenPlayers[path] = 1; S.players = (S.players || 0) + 1; save(); lp += 3; if (!lw.length) lw.push('Scouted'); if (S.players >= 10) badge('scout'); }
    if (lp) award(lp, lw[0]);
    if (path === '/captains/') challenge('captains');
  }, 2200);

  // ---------- events from the games and the 3D scenes
  window.addEventListener('ffg:clash', function (e) { if (!e.detail || !e.detail.burst) return; var b = document.activeElement, r = b && b.getBoundingClientRect ? b.getBoundingClientRect() : null; award(10, 'Captain call', r ? r.left + r.width / 2 : null, r ? r.top : null); badge('first_call'); challenge('clash'); });
  var guessN = -1;
  window.addEventListener('ffg:guess', function (e) {
    var d = e.detail; if (!d || !d.burst) return;
    var n = d.clues ? d.clues.filter(function (c) { return c.ok; }).length : 0;
    award(5 + (n > guessN && guessN >= 0 ? (n - guessN) * 2 : 0), d.done ? '' : 'Guess'); guessN = n;
    if (d.done) { challenge('guess'); if (d.won) { var gs = (JSON.parse(localStorage.getItem('ffg_guess') || '{}').guesses || []).length || 6; award(50 + (6 - gs) * 10, 'Solved in ' + gs); badge('detective'); if (gs <= 3) badge('sniper'); } }
  });
  // Guess the Player: a groan for a miss, the crowd erupts for the answer
  window.addEventListener('ffg:guess', function (e) {
    var d = e.detail || {}; if (!d.burst) return;
    if (d.done && d.won) { play('goal_roar', .34, 1, 3.2); swell(.22, 3); }
    else if (d.done) play('sigh', .3, 1, 2.2);
    else play('sigh', .12, 1.12, 1.3);
  });
  window.addEventListener('ffg:game', function (e) { var d = e.detail || {}; if (d.pts) award(d.pts, d.why || '', d.x, d.y); if (d.badge) badge(d.badge); });
  window.addEventListener('ffg:find-player', function () { award(3, 'Found him'); });
  window.addEventListener('ffg:poke', function (e) {
    if (S.pokes.day !== today) S.pokes = { day: today, n: 0 };
    S.pokes.n++; save(); if (S.pokes.n >= 5) badge('tinkerer');
    if (S.pokes.n <= 15) award(2, e.detail && e.detail.what ? e.detail.what : '', e.detail && e.detail.x, e.detail && e.detail.y);
  });

  // ---------- every click answers back: squash, pop, tick, buzz
  var CLICKABLE = 'a, button, .vs-p, .chip, .sp, [role="button"], .wc, summary, label, #ptable tbody tr, .g-row, input[type="range"]';
  document.addEventListener('pointerdown', function (e) {
    var el = e.target.closest && e.target.closest(CLICKABLE); if (!el || el === pill || panel.contains(el)) return;
    if (el.matches('a, button, .btn, .chip, .sp')) play('kick', .16, .9 + Math.random() * .3); else play('ui_click', .3, .95 + Math.random() * .15);
    buzz(6); if (!crowd) crowdStart();
    var g = G();
    if (g && !reduce && el.tagName !== 'TR' && !el.classList.contains('g-row')) g.fromTo(el, { scale: .94 }, { scale: 1, duration: .55, ease: 'elastic.out(1, .38)', overwrite: 'auto', clearProps: 'scale' });
  }, { passive: true });
  document.addEventListener('click', function (e) {
    var el = e.target.closest && e.target.closest(CLICKABLE); if (!el || el === pill || panel.contains(el)) return;
    var x = e.clientX || innerWidth / 2, y = e.clientY || innerHeight / 2;
    pop(x, y, el.matches('.btn.hot, .vs-p') ? 18 : 8);
    if (el.matches('.btn.hot')) { play('whistle', .11, 1.06, .5); swell(.1, 1); } else if (el.matches('.vs-p')) play('ui_pop', .4);
    if (el.matches('[data-share], [data-share-img], #g-share, #g-share-img')) {
      var k = el.id || el.getAttribute('data-share') || el.getAttribute('data-share-img');
      if (!S.shares[today + k]) { S.shares[today + k] = 1; save(); award(15, 'Shared', x, y); badge('social'); }
    }
  });
})();
