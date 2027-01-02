/* Fantasy Form Guide tools: minutes table filter and the transfer planner. No accounts: everything stays in this browser. */
(function () {
  'use strict';
  var $ = function (s, r) { return (r || document).querySelector(s); };
  var esc = function (s) { return String(s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); };
  var money = function (c) { return '£' + (c / 10).toFixed(1) + 'm'; };

  // ------------------------------------------------------------ minutes table
  var md = $('#mdata');
  if (md) {
    var rows = JSON.parse(md.textContent), posV = '', q = '', limit = 40;
    var body = $('#mtable tbody');
    var more = document.createElement('button'); more.type = 'button'; more.className = 'btn ghost m-more'; more.textContent = 'Show 40 more';
    $('#mtable').closest('.tablebox').after(more);
    more.addEventListener('click', function () { limit += 40; render(); });
    var pc = function (x) { return Math.round(x * 100) + '%'; };
    var cls = function (x) { return x >= 0.85 ? 'm-hi' : x >= 0.6 ? 'm-mid' : 'm-lo'; };
    var render = function () {
      var out = rows.filter(function (r) { return (!posV || r.p === posV) && (!q || (r.n + ' ' + r.t).toLowerCase().indexOf(q) > -1); })
        .sort(function (a, b) { return b.o - a.o; });
      more.hidden = out.length <= limit; out = out.slice(0, limit);
      body.innerHTML = out.map(function (r) {
        var nm = r.s ? '<a href="/players/' + r.s + '/">' + esc(r.n) + '</a>' : esc(r.n);
        return '<tr><td><b>' + nm + '</b><small>' + esc(r.t) + ' · ' + r.p + '</small>' + (r.news ? '<small class="m-only">' + esc(r.news) + '</small>' : '') + '</td><td class="n m-hide">' + money(r.c) + '</td><td class="n m-hide">' + r.o.toFixed(1) +
          '%</td><td class="n"><span class="mpill ' + cls(r.st) + '">' + pc(r.st) + '</span></td><td class="n">' + pc(r.p60) + '</td><td class="m-news m-hide">' + esc(r.news || '') + '</td></tr>';
      }).join('') || '<tr><td colspan="6" class="muted">No players match.</td></tr>';
    };
    document.querySelectorAll('#m-pos button').forEach(function (b) {
      b.addEventListener('click', function () { document.querySelectorAll('#m-pos button').forEach(function (o) { o.classList.remove('on'); }); b.classList.add('on'); posV = b.dataset.v; limit = 40; render(); });
    });
    $('#m-q').addEventListener('input', function (e) { q = e.target.value.trim().toLowerCase(); limit = 40; render(); });
    render();
  }

  // ------------------------------------------------------------ transfer planner
  var td = $('#tpdata');
  if (!td) return;
  var D = JSON.parse(td.textContent), P = D.p, byId = {};
  P.forEach(function (p) { byId[p.i] = p; });
  var LIM = { GK: 2, DEF: 5, MID: 5, FWD: 3 }, ORDER = ['GK', 'DEF', 'MID', 'FWD'], KEY = 'ffg_squad';
  var squad = [];
  try {
    var o = JSON.parse(localStorage.getItem(KEY));
    if (o && o.picks) ORDER.forEach(function (k) { (o.picks[k] || []).forEach(function (i) { if (byId[i] && byId[i].p === k) squad.push(i); }); });
  } catch (e) {}
  var save = function () {
    try {
      var o = JSON.parse(localStorage.getItem(KEY) || '{}') || {};
      o.picks = { GK: [], DEF: [], MID: [], FWD: [] };
      squad.forEach(function (i) { o.picks[byId[i].p].push(i); });
      if (!o.cap || squad.indexOf(o.cap) < 0) o.cap = 0;
      localStorage.setItem(KEY, JSON.stringify(o));
    } catch (e) {}
  };
  var count = function (pos, ids) { return (ids || squad).filter(function (i) { return byId[i].p === pos; }).length; };
  var club = function (tid, ids) { return (ids || squad).filter(function (i) { return byId[i].tid === tid; }).length; };

  // points for one gameweek k from a squad: best XI + captain (brute force formations)
  var xiPts = function (ids, k) {
    var by = { GK: [], DEF: [], MID: [], FWD: [] };
    ids.forEach(function (i) { var p = byId[i]; by[p.p].push(p.g[k] || 0); });
    ORDER.forEach(function (x) { by[x].sort(function (a, b) { return b - a; }); });
    var best = 0;
    for (var d = 3; d <= 5; d++) for (var m = 2; m <= 5; m++) {
      var f = 10 - d - m; if (f < 1 || f > 3) continue;
      var xi = by.GK.slice(0, 1).concat(by.DEF.slice(0, d), by.MID.slice(0, m), by.FWD.slice(0, f));
      if (xi.length < 11) continue;
      var t = xi.reduce(function (a, b) { return a + b; }, 0) + Math.max.apply(null, xi);
      if (t > best) best = t;
    }
    return best;
  };
  var total = function (ids, h) { var t = 0; for (var k = 0; k < h; k++) t += xiPts(ids, k); return t; };
  var horizonPts = function (p, h) { var t = 0; for (var k = 0; k < h; k++) t += p.g[k] || 0; return t; };

  var renderSquad = function () {
    var ul = $('#tp-squad');
    ul.innerHTML = ORDER.map(function (k) {
      var ids = squad.filter(function (i) { return byId[i].p === k; });
      var slots = ids.map(function (i) {
        var p = byId[i];
        return '<li class="tp-pl' + (p.d ? ' doubt' : '') + '"><span class="tp-pos">' + k + '</span><b>' + esc(p.n) + '</b><small>' + esc(p.t) + ' · ' + money(p.c) + (p.st != null ? ' · starts ' + Math.round(p.st * 100) + '%' : '') +
          '</small><button type="button" class="tp-x" data-x="' + i + '" aria-label="Remove ' + esc(p.n) + '">×</button></li>';
      });
      for (var n = ids.length; n < LIM[k]; n++) slots.push('<li class="tp-pl empty"><span class="tp-pos">' + k + '</span><small>Empty: search below to add</small></li>');
      return slots.join('');
    }).join('');
    var spent = squad.reduce(function (a, i) { return a + byId[i].c; }, 0);
    $('#tp-src').innerHTML = squad.length === 15 ? 'Squad value ' + money(spent) + '. Saved on this device and shared with the <a href="/squad-builder/">Squad Builder</a>.' :
      'Add your 15 players (' + squad.length + '/15). If you built a team in the <a href="/squad-builder/">Squad Builder</a>, it loads here automatically.';
  };
  $('#tp-squad').addEventListener('click', function (e) {
    var b = e.target.closest('[data-x]'); if (!b) return;
    squad = squad.filter(function (i) { return i !== +b.dataset.x; }); save(); renderSquad();
  });
  var sugg = $('#tp-sugg'), qi = $('#tp-q');
  qi.addEventListener('input', function () {
    var q = qi.value.trim().toLowerCase();
    if (q.length < 2) { sugg.hidden = true; return; }
    var hits = P.filter(function (p) { return squad.indexOf(p.i) < 0 && (p.n + ' ' + p.t).toLowerCase().indexOf(q) > -1; })
      .sort(function (a, b) { return b.o - a.o; }).slice(0, 8);
    sugg.innerHTML = hits.map(function (p) {
      var full = count(p.p) >= LIM[p.p], tooMany = club(p.tid) >= 3;
      return '<li><button type="button" data-add="' + p.i + '"' + (full || tooMany ? ' disabled' : '') + '><b>' + esc(p.n) + '</b><small>' + esc(p.t) + ' · ' + p.p + ' · ' + money(p.c) +
        (full ? ' · ' + p.p + ' slots full' : tooMany ? ' · 3 from this club already' : '') + '</small></button></li>';
    }).join('') || '<li class="muted">No match</li>';
    sugg.hidden = false;
  });
  sugg.addEventListener('click', function (e) {
    var b = e.target.closest('[data-add]'); if (!b || b.disabled) return;
    squad.push(+b.dataset.add); save(); qi.value = ''; sugg.hidden = true; renderSquad();
  });
  document.addEventListener('click', function (e) { if (!e.target.closest('.tp-add')) sugg.hidden = true; });

  var plan = function () {
    var out = $('#tp-out');
    if (squad.length !== 15) { out.innerHTML = '<p class="muted">Pick all 15 players first (' + squad.length + '/15).</p>'; return; }
    var bank = Math.round((parseFloat($('#tp-bank').value) || 0) * 10), ft = +$('#tp-ft').value, h = +$('#tp-h').value;
    var base = total(squad, h);
    // candidates: the best 30 per position over the horizon that aren't already owned
    var cand = {};
    ORDER.forEach(function (k) {
      cand[k] = P.filter(function (p) { return p.p === k && squad.indexOf(p.i) < 0 && !p.d; })
        .sort(function (a, b) { return horizonPts(b, h) - horizonPts(a, h); }).slice(0, 30);
    });
    var legal = function (ids, spend) {
      if (spend > bank) return false;
      var c = {}; for (var j = 0; j < ids.length; j++) { var t = byId[ids[j]].tid; c[t] = (c[t] || 0) + 1; if (c[t] > 3) return false; }
      return true;
    };
    // singles
    var singles = [];
    squad.forEach(function (o) {
      var po = byId[o];
      cand[po.p].forEach(function (pi) {
        var ids = squad.map(function (i) { return i === o ? pi.i : i; });
        var spend = pi.c - po.c;
        if (!legal(ids, spend)) return;
        singles.push({ out: [o], inn: [pi.i], spend: spend, gain: total(ids, h) - base });
      });
    });
    singles.sort(function (a, b) { return b.gain - a.gain; });
    var best = { 0: { out: [], inn: [], spend: 0, gain: 0 }, 1: singles[0] };
    // pairs and trios built from the top singles (different players out, different players in)
    var top = singles.slice(0, 60);
    var combine = function (moves) {
      var outs = [], inns = [];
      for (var j = 0; j < moves.length; j++) { outs = outs.concat(moves[j].out); inns = inns.concat(moves[j].inn); }
      if (new Set(outs).size !== outs.length || new Set(inns).size !== inns.length) return null;
      var ids = squad.map(function (i) { var k = outs.indexOf(i); return k < 0 ? i : inns[k]; });
      var spend = moves.reduce(function (a, m) { return a + m.spend; }, 0);
      if (!legal(ids, spend)) return null;
      return { out: outs, inn: inns, spend: spend, gain: total(ids, h) - base };
    };
    for (var a = 0; a < top.length; a++) for (var b = a + 1; b < top.length; b++) {
      var r = combine([top[a], top[b]]); if (r && (!best[2] || r.gain > best[2].gain)) best[2] = r;
    }
    var top3 = singles.slice(0, 22);
    for (a = 0; a < top3.length; a++) for (b = a + 1; b < top3.length; b++) for (var c2 = b + 1; c2 < top3.length; c2++) {
      var r3 = combine([top3[a], top3[b], top3[c2]]); if (r3 && (!best[3] || r3.gain > best[3].gain)) best[3] = r3;
    }
    var opts = [0, 1, 2, 3].filter(function (n) { return best[n] && (n === 0 || best[n].gain > 0.1); }).map(function (n) {
      var hits = Math.max(0, n - ft) * 4, net = best[n].gain - hits;
      return { n: n, m: best[n], hits: hits, net: net };
    });
    var winner = opts.reduce(function (a, b) { return b.net > a.net + 0.3 ? b : a; });
    var hl = h === 1 ? 'this gameweek' : 'the next ' + h + ' gameweeks';
    out.innerHTML = '<p class="tp-sum">Your squad is projected to score <b>' + base.toFixed(1) + '</b> points over ' + hl + ' with the best eleven and captain each week.</p>' +
      opts.map(function (o) {
        var moves = o.m.out.map(function (x, k) {
          var po = byId[x], pi = byId[o.m.inn[k]];
          return '<li><span class="tp-out-p">' + esc(po.n) + ' <small>' + money(po.c) + '</small></span><span class="tp-arrow" aria-hidden="true">→</span><span class="tp-in-p">' +
            (pi.s ? '<a href="/players/' + pi.s + '/">' + esc(pi.n) + '</a>' : esc(pi.n)) + ' <small>' + esc(pi.t) + ' · ' + money(pi.c) + '</small></span></li>';
        }).join('');
        var title = o.n === 0 ? 'Roll the transfer' : o.n + ' transfer' + (o.n > 1 ? 's' : '');
        return '<article class="tp-opt' + (o === winner ? ' best' : '') + '"><div class="tp-opt-h"><h3>' + title + (o === winner ? ' <span class="tp-badge">Best</span>' : '') + '</h3><span class="tp-net">' +
          (o.net >= 0 ? '+' : '') + o.net.toFixed(1) + '<small>pts net</small></span></div>' +
          (moves ? '<ul class="tp-moves">' + moves + '</ul>' : '<p class="muted">' + (opts.length === 1 ? 'No transfer improves your projected score: your squad is already in great shape. ' : '') + 'Keep your team and carry the free transfer.</p>') +
          '<p class="muted">' + (o.n ? (o.m.gain >= 0 ? '+' : '') + o.m.gain.toFixed(1) + ' projected' + (o.hits ? ', minus a ' + o.hits + '-point hit' : '') + '. Bank after: ' + money(bank - o.m.spend) + '.' : 'Free transfers can be saved up to five.') + '</p></article>';
      }).join('') + '<p class="muted">Projections are model estimates. A small gain is often worth less than the flexibility of saving a transfer.</p>';
    out.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  };
  $('#tp-go').addEventListener('click', function () { var b = this; b.disabled = true; b.textContent = 'Working it out…'; setTimeout(function () { plan(); b.disabled = false; b.textContent = 'Find my best moves'; }, 30); });
  renderSquad();

  // load a real FPL team by ID, through our small proxy (FPL doesn't let browsers ask it directly)
  var im = $('#tp-import');
  if (im) im.addEventListener('submit', function (e) {
    e.preventDefault();
    var msg = $('#tp-imsg'), id = $('#tp-id').value.trim(), btn = im.querySelector('button');
    if (!/^[0-9]{1,9}$/.test(id)) { msg.textContent = 'Your team ID is a number, for example 1234567.'; return; }
    btn.disabled = true; msg.textContent = 'Loading your team…';
    fetch(im.dataset.api + '/team/' + id).then(function (r) { if (!r.ok) throw new Error(r.status === 404 ? 'missing' : 'down'); return r.json(); }).then(function (t) {
      var ids = (t.picks || []).filter(function (i) { return byId[i]; });
      if (!ids.length) throw new Error('missing');
      squad = ids; save(); renderSquad();
      $('#tp-bank').value = (t.bank / 10).toFixed(1);
      try { localStorage.setItem('ffg_fplid', id); } catch (x) {}
      msg.textContent = 'Loaded ' + t.name + ' from Gameweek ' + t.gw + '. Transfers you made after that deadline are not public yet, so add them below.' + (ids.length < 15 ? ' ' + (15 - ids.length) + ' player(s) could not be matched.' : '');
    }).catch(function (x) { msg.textContent = x.message === 'missing' ? 'We could not find a team with that ID. Check the number and try again.' : 'FPL is not answering right now. Try again in a few minutes, or add your players below.'; })
      .then(function () { btn.disabled = false; });
  });
  try { if (im && localStorage.getItem('ffg_fplid')) $('#tp-id').value = localStorage.getItem('ffg_fplid'); } catch (e) {}
})();
