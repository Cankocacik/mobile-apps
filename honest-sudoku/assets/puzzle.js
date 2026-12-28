/*
 * The page a shared puzzle link lands on (puzzle.html). The puzzle travels in the part of the address after "#", which a
 * browser never sends to a server: this script reads it, draws the board and fills the "Open in the app" link.
 * The address is untrusted input: only 81 characters of 0-9 and "." are accepted, and everything is written to the page
 * with textContent / setAttribute on values built from those characters. Markup is never built from text; there is
 * no network request and nothing is stored.
 * The same file is loaded by a test (mobile/tests/puzzlePage.test.ts) for the two pure functions.
 */
(function () {
  'use strict';
  var BOARD = /^[0-9.]{81}$/;
  var LANGS = ['en', 'tr', 'de'];
  var SCHEME = 'honestsudoku://game?mode=custom&board=';

  /** The puzzle in a location hash ("#5300...", "#board=5300..."): 81 chars with "." for empty cells, or null. */
  function readBoard(hash) {
    if (typeof hash !== 'string') return null;
    var h = hash.charAt(0) === '#' ? hash.slice(1) : hash;
    if (h.indexOf('board=') === 0) h = h.slice(6);
    if (!BOARD.test(h)) return null;
    var board = h.replace(/0/g, '.');
    return /[1-9]/.test(board) ? board : null; // an empty grid is not a puzzle
  }

  /** "?lang=tr" wins, then the first browser language the page has, then English. */
  function pickLang(search, languages) {
    var m = /[?&]lang=([a-z]{2})(?:&|$)/.exec(typeof search === 'string' ? search : '');
    if (m && LANGS.indexOf(m[1]) >= 0) return m[1];
    var list = languages || [];
    for (var i = 0; i < list.length; i++) {
      var l = String(list[i]).slice(0, 2).toLowerCase();
      if (LANGS.indexOf(l) >= 0) return l;
    }
    return 'en';
  }

  /** The in-app link of a board (empty cells as zeros, like the app's own share link). */
  function appLink(board) {
    return SCHEME + board.replace(/\./g, '0');
  }

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = { readBoard: readBoard, pickLang: pickLang, appLink: appLink };
    return;
  }
  if (typeof document === 'undefined') return;

  var SVG = 'http://www.w3.org/2000/svg';
  function el(name, attrs) {
    var n = document.createElementNS(SVG, name);
    for (var k in attrs) if (Object.prototype.hasOwnProperty.call(attrs, k)) n.setAttribute(k, String(attrs[k]));
    return n;
  }

  function draw(svg, board) {
    while (svg.firstChild) svg.removeChild(svg.firstChild);
    var S = 450;
    var c = S / 9;
    svg.appendChild(el('rect', { x: 1.5, y: 1.5, width: S - 3, height: S - 3, rx: 8, class: 'pz-bg' }));
    for (var i = 1; i < 9; i++) {
      var cls = i % 3 === 0 ? 'pz-thick' : 'pz-thin';
      svg.appendChild(el('line', { x1: i * c, y1: 1.5, x2: i * c, y2: S - 1.5, class: cls }));
      svg.appendChild(el('line', { x1: 1.5, y1: i * c, x2: S - 1.5, y2: i * c, class: cls }));
    }
    svg.appendChild(el('rect', { x: 1.5, y: 1.5, width: S - 3, height: S - 3, rx: 8, class: 'pz-frame' }));
    for (var k = 0; k < 81; k++) {
      var ch = board.charAt(k);
      if (ch === '.') continue;
      var t = el('text', { x: (k % 9) * c + c / 2, y: Math.floor(k / 9) * c + c / 2, class: 'pz-digit' });
      t.textContent = ch;
      svg.appendChild(t);
    }
  }

  function render() {
    var root = document.documentElement;
    var lang = pickLang(location.search, navigator.languages || [navigator.language]);
    root.setAttribute('lang', lang);
    root.setAttribute('data-lang', lang);
    var links = document.querySelectorAll('[data-set-lang]');
    for (var i = 0; i < links.length; i++) {
      if (links[i].getAttribute('data-set-lang') === lang) links[i].setAttribute('aria-current', 'true');
      else links[i].removeAttribute('aria-current');
    }
    var board = readBoard(location.hash);
    var svg = document.getElementById('pz-board');
    var open = document.getElementById('pz-open');
    var line = document.getElementById('pz-line');
    if (!board || !svg || !open || !line) {
      root.setAttribute('data-state', 'none');
      if (open) open.removeAttribute('href');
      return;
    }
    draw(svg, board);
    var alt = document.querySelector('#pz-alt [data-l="' + lang + '"]');
    svg.setAttribute('aria-label', alt ? alt.textContent : 'Sudoku');
    open.setAttribute('href', appLink(board));
    line.textContent = board;
    root.setAttribute('data-state', 'ok');
  }

  document.addEventListener('click', function (e) {
    var a = e.target && e.target.closest ? e.target.closest('[data-set-lang]') : null;
    if (!a) return;
    // a plain "?lang=tr" link would drop the "#" part (the puzzle): switch in place instead
    e.preventDefault();
    history.replaceState(null, '', '?lang=' + a.getAttribute('data-set-lang') + location.hash);
    render();
  });
  window.addEventListener('hashchange', render);
  render();
})();
