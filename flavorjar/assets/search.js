// Dish search on the home page. No library, no network except the site's own search.json.
(function () {
  'use strict';
  var form = document.getElementById('find');
  if (!form) return;
  var input = document.getElementById('find-q');
  var list = document.getElementById('find-results');
  var status = document.getElementById('find-status');
  var data = null, loading = false;

  function fold(s) {
    return String(s).toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9 ]+/g, ' ').replace(/\s+/g, ' ').trim();
  }

  function load(cb) {
    if (data) { cb(); return; }
    if (loading) return;
    loading = true;
    fetch('search.json').then(function (r) { return r.json(); }).then(function (j) {
      data = j.map(function (e) { return { n: e[0], u: e[1], c: e[2], k: fold(e[0]) }; });
      cb();
    }).catch(function () { loading = false; status.textContent = 'Search could not load. Use the cuisine list below.'; });
  }

  function render() {
    var q = fold(input.value);
    while (list.firstChild) list.removeChild(list.firstChild);
    if (q.length < 2) { status.textContent = ''; return; }
    var words = q.split(' ');
    var hits = data.filter(function (e) { return words.every(function (w) { return e.k.indexOf(w) !== -1; }); });
    hits.sort(function (a, b) {
      var as = a.k.indexOf(q) === 0 ? 0 : 1, bs = b.k.indexOf(q) === 0 ? 0 : 1;
      return as - bs || a.k.length - b.k.length || (a.n < b.n ? -1 : 1);
    });
    hits.slice(0, 12).forEach(function (e) {
      var li = document.createElement('li');
      var a = document.createElement('a');
      a.href = e.u;
      a.textContent = e.n;
      var s = document.createElement('span');
      s.textContent = e.c;
      a.appendChild(s);
      li.appendChild(a);
      list.appendChild(li);
    });
    status.textContent = hits.length === 0 ? 'No dish with that name yet.' : hits.length + (hits.length === 1 ? ' dish found' : ' dishes found') + (hits.length > 12 ? ', showing 12' : '');
  }

  form.hidden = false;
  form.addEventListener('submit', function (ev) {
    ev.preventDefault();
    load(function () { render(); var a = list.querySelector('a'); if (a) location.href = a.href; });
  });
  input.addEventListener('input', function () { load(render); });
  input.addEventListener('focus', function () { load(function () {}); });
})();
