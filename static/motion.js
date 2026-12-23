/* Motion layer: GSAP + ScrollTrigger + SplitText + Lenis. If any of it fails to load,
   app.js already handles the basic reveals, so nothing here is required for the page to work. */
(function () {
  'use strict';
  if (!window.gsap || !window.ScrollTrigger) return;
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  var gsap = window.gsap, ST = window.ScrollTrigger;
  gsap.registerPlugin(ST);
  if (window.SplitText) gsap.registerPlugin(window.SplitText);
  var $$ = function (s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); };
  var fine = matchMedia('(hover: hover) and (pointer: fine)').matches;
  document.documentElement.classList.add('gs');

  /* smooth, weighted scrolling (desktop wheel and trackpad; touch stays native) */
  if (window.Lenis) {
    var lenis = new window.Lenis({ lerp: 0.11, anchors: true });
    lenis.on('scroll', ST.update);
    gsap.ticker.add(function (t) { lenis.raf(t * 1000); });
    gsap.ticker.lagSmoothing(0);
  }

  /* headlines: letters rise into place */
  var split = function (el, opts) {
    if (!window.SplitText) return null;
    return window.SplitText.create(el, { type: 'words,chars', wordsClass: 'sw', charsClass: 'sc' });
  };
  var heroBits = $$('.hero-l > *:not(.mega), .soon-l > *:not(.mega), .phead > *:not(h1)');
  // the intro paragraph is usually the page's largest text (LCP): keep it visible and only slide it
  var heroFade = heroBits.filter(function (el) { return !el.classList.contains('lede'); });
  gsap.set(heroBits, { y: 26 }); gsap.set(heroFade, { opacity: 0 });
  (document.fonts && document.fonts.ready ? document.fonts.ready : Promise.resolve()).then(function () {
    $$('.mega, .phead h1').forEach(function (h) {
      var s = split(h);
      if (!s) return;
      gsap.from(s.chars, { yPercent: 105, rotateX: -70, opacity: 0, transformOrigin: '50% 100%', duration: 0.95, ease: 'power4.out', stagger: 0.022 });
    });
    gsap.to(heroBits, { opacity: 1, y: 0, duration: 0.8, ease: 'power3.out', stagger: 0.07, delay: 0.25, clearProps: 'transform' });

    $$('.sec, .band-h h2, .clash-band h2').forEach(function (h) {
      var s = split(h);
      if (!s) return;
      gsap.from(s.words, { yPercent: 80, opacity: 0, duration: 0.8, ease: 'power3.out', stagger: 0.06, scrollTrigger: { trigger: h, start: 'top 90%', once: true } });
    });
    ST.refresh();
  });

  /* sections tip up into place as they arrive */
  $$('.rv').forEach(function (el) {
    el.classList.remove('rv');
    gsap.from(el, { y: 70, rotateX: 9, opacity: 0, transformPerspective: 1300, transformOrigin: '50% 100%', duration: 1.1, ease: 'power3.out', clearProps: 'transform',
      scrollTrigger: { trigger: el, start: 'top 90%', once: true } });
  });

  /* board rows slide in one after another */
  $$('.board, .runs').forEach(function (b) {
    gsap.from(b.children, { x: -24, opacity: 0, duration: 0.55, ease: 'power2.out', stagger: 0.05, clearProps: 'transform,opacity', scrollTrigger: { trigger: b, start: 'top 88%', once: true } });
  });

  /* wildcards are dealt like a hand of cards */
  $$('.wc-row').forEach(function (row) {
    var cards = row.children, mid = (cards.length - 1) / 2;
    gsap.from(cards, { y: 140, rotation: function (i) { return (i - mid) * 7; }, opacity: 0, duration: 0.9, ease: 'back.out(1.5)', stagger: 0.08, clearProps: 'transform',
      scrollTrigger: { trigger: row, start: 'top 88%', once: true } });
  });
  $$('.feats').forEach(function (row) {
    gsap.from(row.children, { y: 60, opacity: 0, duration: 0.8, ease: 'power3.out', stagger: 0.1, clearProps: 'transform,opacity', scrollTrigger: { trigger: row, start: 'top 88%', once: true } });
  });

  /* numbers count up when they come into view */
  var NUM = /^([+\-\u2212]?)(\d+(?:\.\d+)?)(%?)$/;
  $$('.board .val, .tile-k, .runs b, .wc-own').forEach(function (el) {
    var node = el.firstChild;
    if (!node || node.nodeType !== 3) return;
    var raw = node.nodeValue.trim(), m = raw.match(NUM);
    if (!m) return;
    var sign = m[1], target = parseFloat(m[2]) * (sign === '-' || sign === '\u2212' ? -1 : 1);
    var dec = (m[2].split('.')[1] || '').length, pct = m[3], o = { v: 0 };
    var show = function () { var v = o.v; node.nodeValue = (sign === '+' ? '+' : v < 0 ? '-' : '') + Math.abs(v).toFixed(dec) + pct; };
    show();
    gsap.to(o, { v: target, duration: 1.4, ease: 'power2.out', onUpdate: show, scrollTrigger: { trigger: el, start: 'top 92%', once: true } });
  });

  /* hero text drifts up slower than the page */
  $$('.hero-l, .soon-l').forEach(function (el) {
    gsap.to(el, { yPercent: -14, ease: 'none', scrollTrigger: { trigger: el.parentNode, start: 'top top', end: 'bottom top', scrub: true } });
  });

  /* magnetic buttons */
  if (fine) {
    $$('.btn').forEach(function (b) {
      b.addEventListener('pointermove', function (e) {
        var r = b.getBoundingClientRect();
        gsap.to(b, { x: (e.clientX - r.left - r.width / 2) * 0.22, y: (e.clientY - r.top - r.height / 2) * 0.32, duration: 0.35, ease: 'power3.out' });
      });
      b.addEventListener('pointerleave', function () { gsap.to(b, { x: 0, y: 0, duration: 0.7, ease: 'elastic.out(1, 0.4)' }); });
    });
  }

  /* gameweek preview: chapters, a sticky rail that follows you, numbers that count up */
  var scr = document.querySelector('.scrolly');
  if (scr) {
    var chs = $$('.ch', scr), num = scr.querySelector('.sc-num'), links = $$('.sc-rail li', scr), prog = scr.querySelector('.sc-prog i');
    gsap.fromTo(prog, { scaleY: 0, scaleX: 0 }, { scaleY: 1, scaleX: 1, ease: 'none', scrollTrigger: { trigger: scr.querySelector('.sc-body'), start: 'top 60%', end: 'bottom 70%', scrub: .3 } });
    var setCh = function (i) {
      links.forEach(function (l, k) { l.classList.toggle('on', k === i); l.classList.toggle('done', k < i); });
      var t = chs[i].getAttribute('data-n');
      if (num.textContent === t) return;
      if (window.ScrambleTextPlugin) gsap.to(num, { duration: .5, scrambleText: { text: t, chars: '0123456789', speed: .6 } }); else num.textContent = t;
      gsap.fromTo(num, { scale: 1.25 }, { scale: 1, duration: .6, ease: 'elastic.out(1,.4)' });
    };
    chs.forEach(function (ch, i) {
      ST.create({ trigger: ch, start: 'top 55%', end: 'bottom 55%', onToggle: function (self) { if (self.isActive) setCh(i); } });
      var kids = ch.querySelectorAll('.ch-k, p, li, .sc-cap');
      gsap.from(kids, { y: 34, opacity: 0, duration: .7, ease: 'power3.out', stagger: .06, clearProps: 'transform,opacity', scrollTrigger: { trigger: ch, start: 'top 80%', once: true } });
      var h = ch.querySelector('h2'), sp = h && split(h);
      if (sp) gsap.from(sp.chars, { yPercent: 100, opacity: 0, duration: .6, ease: 'power4.out', stagger: .015, scrollTrigger: { trigger: ch, start: 'top 80%', once: true } });
    });
    $$('.sc-cap strong[data-count]', scr).forEach(function (el, k) {
      var o = { v: 0 }, to = parseFloat(el.getAttribute('data-count'));
      gsap.to(o, { v: to, duration: 1.3, delay: k * .15, ease: 'power2.out', onUpdate: function () { el.textContent = o.v.toFixed(1); }, scrollTrigger: { trigger: el, start: 'top 85%', once: true } });
    });
  }

  addEventListener('load', function () { ST.refresh(); });
})();
