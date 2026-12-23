(function () {
  // mobile nav
  var t = document.querySelector('.nav-toggle'), nav = document.getElementById('nav');
  if (t) t.addEventListener('click', function () {
    var open = nav.classList.toggle('open');
    t.setAttribute('aria-expanded', open);
  });

  // cookie consent (Google Consent Mode: analytics stays off until "yes")
  var c = document.getElementById('consent');
  function setConsent(v) {
    localStorage.setItem('ffg_consent', v);
    if (window.gtag && v === 'yes') gtag('consent', 'update', { analytics_storage: 'granted' });
    if (c) c.hidden = true;
  }
  if (c && !localStorage.getItem('ffg_consent')) c.hidden = false;
  document.querySelectorAll('[data-consent]').forEach(function (b) {
    b.addEventListener('click', function () { setConsent(b.getAttribute('data-consent')); });
  });
  var reset = document.getElementById('reset-consent');
  if (reset) reset.addEventListener('click', function () { localStorage.removeItem('ffg_consent'); c.hidden = false; });

  // deadline countdown
  var cd = document.querySelector('.countdown');
  if (cd) {
    var end = new Date(cd.getAttribute('data-deadline'));
    var tick = function () {
      var s = Math.floor((end - new Date()) / 1000);
      if (s <= 0) { cd.textContent = '(passed)'; return; }
      var d = Math.floor(s / 86400), h = Math.floor(s % 86400 / 3600), m = Math.floor(s % 3600 / 60);
      cd.textContent = '(' + (d ? d + 'd ' : '') + h + 'h ' + m + 'm to go)';
    };
    tick(); setInterval(tick, 30000);
  }

  // player projections table
  var dataEl = document.getElementById('pdata');
  if (dataEl) {
    var rows = JSON.parse(dataEl.textContent), tbody = document.querySelector('#ptable tbody');
    var sortK = 'proj', dir = -1;
    var pos = document.getElementById('f-pos'), price = document.getElementById('f-price'), q = document.getElementById('f-q');
    function esc(s) { return String(s).replace(/[&<>"]/g, function (ch) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[ch]; }); }
    function render() {
      var p = pos.value, mx = +price.value, term = q.value.trim().toLowerCase();
      var out = rows.filter(function (r) {
        return (!p || r.pos === p) && r.price <= mx && (!term || (r.name + ' ' + r.team).toLowerCase().indexOf(term) > -1);
      }).sort(function (a, b) {
        var x = a[sortK], y = b[sortK];
        return (typeof x === 'string' ? x.localeCompare(y) : x - y) * dir;
      }).slice(0, 200);
      tbody.innerHTML = out.map(function (r) {
        return '<tr><td><strong>' + esc(r.name) + '</strong><span class="sub">' + esc(r.team) + ' · ' + r.pos + '</span></td>' +
          '<td>' + esc(r.fx) + '</td><td class="num">£' + (r.price / 10).toFixed(1) + 'm</td><td class="num">' + r.own.toFixed(1) + '%</td>' +
          '<td class="num">' + r.form.toFixed(1) + '</td><td class="num">' + r.xgi90.toFixed(2) + '</td><td class="num">' + r.pts + '</td>' +
          '<td class="num strong">' + r.proj.toFixed(1) + '</td><td class="num">' + r.proj6.toFixed(1) + '</td></tr>';
      }).join('');
    }
    document.querySelectorAll('#ptable th').forEach(function (th) {
      th.addEventListener('click', function () {
        var k = th.getAttribute('data-k');
        dir = (k === sortK) ? -dir : (k === 'name' || k === 'fx' ? 1 : -1);
        sortK = k;
        document.querySelectorAll('#ptable th').forEach(function (o) { o.classList.remove('asc', 'desc'); });
        th.classList.add(dir === 1 ? 'asc' : 'desc');
        render();
      });
    });
    [pos, price].forEach(function (el) { el.addEventListener('change', render); });
    q.addEventListener('input', render);
    render();
  }
})();
