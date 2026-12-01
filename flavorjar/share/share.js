// Flavorjar share page. Reads the same v1 link format as app/lib/share/share_link.dart:
//   #v1.<base64url(raw-deflate(utf8(json)))>     keys: t m y i p x w v s d h f   (see share_link.dart)
// `s` is the whole scene as a compact bit code (app/lib/scenes/scene_codes.dart, docs/research/12_GORSEL_DUZENLEYICI.md 3.3, plate part
// version 2 in docs/research/12_YEMEK_VE_ICECEK_CIZIMI.md 7.2);
// it was added to version 1 as an OPTIONAL key: links without it still open, and a page that cannot read it falls back to w / v.
// No network calls, no cookies, no third parties. All text goes in with textContent (never innerHTML).
(function (root) {
  'use strict';
  var VERSION = 1, MAX_INCOMING = 8000, MAX_INFLATED = 64 * 1024;
  var AXES = ['sweet', 'sour', 'salty', 'bitter', 'umami', 'spicy', 'smoky', 'fresh'];
  var AXIS_COLORS = { sweet: '#D97AA6', sour: '#E9C832', salty: '#3D7DB8', bitter: '#5B7553', umami: '#8A4FD0', spicy: '#E4572E', smoky: '#6E6259', fresh: '#2E8F5A' };

  function ShareError(code, message) { this.code = code; this.message = message; }

  function b64urlToBytes(s) {
    s = s.replace(/-/g, '+').replace(/_/g, '/');
    while (s.length % 4) s += '=';
    if (typeof Buffer !== 'undefined') return new Uint8Array(Buffer.from(s, 'base64'));
    var bin = atob(s), out = new Uint8Array(bin.length);
    for (var i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
    return out;
  }

  async function inflateRaw(bytes) {
    if (typeof DecompressionStream !== 'undefined') {
      var stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('deflate-raw'));
      var reader = stream.getReader(), chunks = [], total = 0;
      for (;;) {
        var r = await reader.read();
        if (r.done) break;
        total += r.value.length;
        if (total > MAX_INFLATED) throw new ShareError('damaged', 'too large');
        chunks.push(r.value);
      }
      var out = new Uint8Array(total), at = 0;
      chunks.forEach(function (c) { out.set(c, at); at += c.length; });
      return out;
    }
    if (typeof require !== 'undefined') { // node (tests)
      return new Uint8Array(require('zlib').inflateRawSync(Buffer.from(bytes), { maxOutputLength: MAX_INFLATED }));
    }
    throw new ShareError('browser', 'This browser cannot open the link.');
  }

  function strs(v) { return Array.isArray(v) ? v.filter(function (e) { return typeof e === 'string'; }) : []; }

  // Accepts "v1.xxxx", "#v1.xxxx" or a whole link. Throws ShareError(code: link | version | damaged | browser).
  async function decodeShare(input) {
    var code = String(input || '').trim();
    var hash = code.indexOf('#');
    if (hash >= 0) code = code.slice(hash + 1);
    if (code.length > MAX_INCOMING) throw new ShareError('damaged', 'too long');
    var m = /^v(\d{1,3})\.([A-Za-z0-9_-]+)$/.exec(code);
    if (!m) throw new ShareError('link', 'no version tag');
    if (parseInt(m[1], 10) !== VERSION) throw new ShareError('version', 'version ' + m[1]);
    var j;
    try {
      var raw = await inflateRaw(b64urlToBytes(m[2]));
      j = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(raw));
    } catch (e) {
      if (e instanceof ShareError) throw e;
      throw new ShareError('damaged', 'cannot be read');
    }
    if (!j || typeof j !== 'object' || typeof j.t !== 'string' || !j.t.trim()) throw new ShareError('damaged', 'no title');
    var x = Array.isArray(j.x) && j.x.length === AXES.length ? j.x.map(function (n) { return typeof n === 'number' ? Math.max(0, Math.min(100, Math.round(n))) : 0; }) : AXES.map(function () { return 0; });
    var d = Array.isArray(j.d) ? j.d : [];
    return {
      title: j.t, minutes: typeof j.m === 'number' ? j.m : null, servings: typeof j.y === 'string' ? j.y : null,
      ingredients: strs(j.i), steps: strs(j.p), taste: x,
      world: typeof j.w === 'string' ? j.w : null, variant: typeof j.v === 'string' ? j.v : null,
      scene: typeof j.s === 'string' && j.s.length <= 64 ? j.s : null,
      drink: typeof d[0] === 'string' ? d[0] : null, drinkWhy: typeof d[1] === 'string' ? d[1] : null,
      sourceHost: typeof j.h === 'string' ? j.h : null, shortened: j.f === 1
    };
  }

  // ---------------------------------------------------------------- scene code

  // Same layout as app/lib/scenes/scene_codes.dart. Version 2 (written today):
  //   version 4 | flags 3 (edited 4, mirror 2, steam 1) | world 5 | light 2 | weather 3 | slot count 4 | slots n x 5 |
  //   archetype 5 | variant 3 | vessel form 4 | body family 6 | sauce family 6 | garnish count 2 | garnish x (kit number 6) | layout 4
  // Version 1 (links made by the first plate generator; still read):
  //   ... | vessel 2 | main 3 | base colour 7 | main colour 7 | garnish count 2 | garnish x (shape 3, colour 7, count 4) | layout 4
  // `codes` is scenes/codes.json (a copy of app/assets/scenes/codes.json). Returns null for anything it cannot read
  // (another layout version, cut off, no table); a code it does not know leaves that one field null. The page draws a SIMPLE plate:
  // `body` and `sauce` are the families' `base` colours (codes.familyHex), `bodyColor` / `sauceColor`; a version 1 link carries its
  // colours as hex already (`fill`, `mainColor`), and they are returned in the same two fields.
  var LEGACY_STYLES = {
    'bowl': ['stew', null], 'glass': ['drink', 'glass'],
    'plate:mound': ['platter', 'meal'], 'plate:fillet': ['fillet', null], 'plate:tacos': ['taco_wrap', 'taco'],
    'plate:rolls': ['parcels', 'roll'], 'plate:stack': ['stack', 'pancakes'], 'plate:eggs': ['eggs', 'fried'], 'plate': ['platter', 'meal'],
    'skillet': ['stir_fry', 'cubes'], 'skillet:eggs': ['eggs', 'pan_sauce']
  };
  var LEGACY_GARNISH = {
    'leaf': 'G01', 'ring': 'G06', 'dot': 'G11', 'cube': 'G16', 'berry': 'G18', 'drop': 'G08', 'olive': 'G17', 'slice': 'G10'
  };

  function decodeScene(code, codes) {
    try {
      if (typeof code !== 'string' || !codes || !/^[A-Za-z0-9_-]{1,64}$/.test(code)) return null;
      var bytes = b64urlToBytes(code);
      if (bytes.length > 24) return null;
      var pos = 0;
      function take(w) {
        if (bytes.length * 8 - pos < w) throw new Error('short');
        var v = 0;
        for (var i = 0; i < w; i++) { v = (v << 1) | ((bytes[pos >> 3] >> (7 - (pos & 7))) & 1); pos++; }
        return v;
      }
      var version = take(4);
      if (version !== 1 && version !== 2) return null;
      var flags = take(3), wc = take(5), vi = take(2), wx = take(3), n = take(4), slotCodes = [], i;
      for (i = 0; i < n; i++) slotCodes.push(take(5));
      var snap = { codeVersion: version, archetype: null, foodVariant: null, form: null, body: null, sauce: null, bodyColor: null, sauceColor: null, garnish: [], variation: 0 };
      var fam = function (c) { return c >= 1 && c <= (codes.families || []).length ? codes.families[c - 1] : null; };
      var famHex = function (c) { return c >= 1 && c <= (codes.familyHex || []).length ? codes.familyHex[c - 1] : null; };
      if (version === 1) {
        var ves = take(2), mn = take(3), fillC = take(7), mainC = take(7), nb = take(2);
        var pal = function (c) { return c >= 1 && c <= codes.palette.length ? codes.palette[c - 1] : null; };
        for (i = 0; i < nb; i++) {
          var sh = take(3), co = take(7), cnt = take(4), shape = codes.shapes[sh], color = pal(co);
          if (shape && color && cnt > 0) { var g = LEGACY_GARNISH[shape] || 'G01'; if (snap.garnish.indexOf(g) < 0) snap.garnish.push(g); }
        }
        snap.variation = take(4);
        var vessel = ves < codes.vessels.length ? codes.vessels[ves] : null;
        var main = mn >= 1 && mn <= codes.mains.length ? codes.mains[mn - 1] : null;
        var st = LEGACY_STYLES[vessel + ':' + main] || LEGACY_STYLES[vessel];
        if (st) { snap.archetype = st[0]; snap.foodVariant = st[1]; }
        snap.sauceColor = pal(fillC); snap.bodyColor = pal(mainC);
      } else {
        var ai = take(5), vv = take(3), fi = take(4), bo = take(6), sa = take(6), ng = take(2);
        for (i = 0; i < ng; i++) { var kit = take(6); if (kit >= 1 && kit <= 32) snap.garnish.push('G' + (kit < 10 ? '0' : '') + kit); }
        snap.variation = take(4);
        snap.archetype = ai < (codes.archetypes || []).length ? codes.archetypes[ai] : null;
        snap.form = fi < (codes.forms || []).length ? codes.forms[fi] : null;
        snap.body = fam(bo); snap.sauce = fam(sa); snap.bodyColor = famHex(bo); snap.sauceColor = famHex(sa);
        snap.foodVariant = null;
      }
      var worldId = null, w = null, slots = {};
      Object.keys(codes.worlds).forEach(function (id) { if (codes.worlds[id].code === wc) { worldId = id; w = codes.worlds[id]; } });
      if (w) {
        for (i = 0; i < slotCodes.length && i < w.slots.length; i++) {
          var opts = w.options[w.slots[i]] || [];
          if (slotCodes[i] === 0) slots[w.slots[i]] = '';
          else if (slotCodes[i] <= opts.length) slots[w.slots[i]] = opts[slotCodes[i] - 1];
        }
      }
      snap.edited = (flags & 4) !== 0; snap.mirror = (flags & 2) !== 0; snap.hot = (flags & 1) !== 0;
      snap.world = worldId; snap.variant = w && vi < w.variants.length ? w.variants[vi] : null;
      snap.weather = w && wx < codes.weather.length ? codes.weather[wx] : null; snap.slots = slots;
      return snap;
    } catch (e) { return null; }
  }

  // ---------------------------------------------------------------- page (browser only)

  function el(tag, cls, text) {
    var e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text != null) e.textContent = text;
    return e;
  }
  function hash32(s) { var h = 2166136261; for (var i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return h >>> 0; }

  // The scene: the pre-rendered plate-less backdrop of the recipe's world, with a simple plate drawn on top in the
  // taste colours of the dish (app/test/share_scene_export_test.dart renders the backdrops).
  async function drawScene(canvas, data, scenes, codes) {
    // The scene code (when this page can read it) names the place, the light, the mirror and the plate colours; a page that
    // cannot read it draws from w / v and the taste colours, as before.
    var snap = data.scene && codes ? decodeScene(data.scene, codes) : null;
    var worldId = (snap && snap.world) || data.world, variantId = (snap && snap.variant) || data.variant;
    var flip = !!(snap && snap.mirror);
    var info = scenes && worldId && scenes[worldId];
    var ctx = canvas.getContext('2d');
    if (!info) { canvas.width = 640; canvas.height = 400; var g = ctx.createLinearGradient(0, 0, 0, 400); g.addColorStop(0, '#0B1621'); g.addColorStop(1, '#10263A'); ctx.fillStyle = g; ctx.fillRect(0, 0, 640, 400); info = { plate: [0.34, 0.74, 0.32, 0.2], tilt: 0.24, shadow: '#000000', skin: { body: '#F4F2EE', inside: '#E8E6E0', rim: '#B0A89A' } }; }
    else {
      var variant = info.variants.indexOf(variantId) >= 0 ? variantId : info.base;
      var img = new Image();
      await new Promise(function (ok) { img.onload = img.onerror = ok; img.src = 'scenes/' + worldId + '_' + variant + '.jpg'; });
      canvas.width = img.naturalWidth || 640; canvas.height = img.naturalHeight || 400;
      if (img.naturalWidth) {
        if (flip) { ctx.save(); ctx.translate(canvas.width, 0); ctx.scale(-1, 1); ctx.drawImage(img, 0, 0); ctx.restore(); }
        else ctx.drawImage(img, 0, 0);
      }
    }
    var W = canvas.width, H = canvas.height, p = info.plate;
    var cx = (p[0] + p[2] / 2) * W, cy = (p[1] + p[3] / 2) * H, rx = p[2] * W / 2, ry = p[3] * H / 2;
    if (flip) cx = W - cx;
    function ell(x, y, a, b, fill) { ctx.beginPath(); ctx.ellipse(x, y, a, b, 0, 0, Math.PI * 2); ctx.fillStyle = fill; ctx.fill(); }
    ctx.globalAlpha = 0.35; ell(cx + rx * 0.05, cy + ry * 0.35, rx * 1.02, ry * 0.9, info.shadow); ctx.globalAlpha = 1;
    ell(cx, cy, rx, ry, info.skin.rim); ell(cx, cy - ry * 0.04, rx * 0.97, ry * 0.94, info.skin.body);
    // The food: the sauce colour (or the body's, when it has no sauce colour) of the code, else the vessel's own inside colour.
    var food = snap && (snap.sauceColor || snap.bodyColor);
    ell(cx, cy - ry * 0.06, rx * 0.8, ry * 0.76, food || info.skin.inside);
    if (snap && (snap.bodyColor || snap.sauceColor)) {
      // a few pieces of the body colour on the sauce, and a dot per garnish group
      var s2 = hash32(data.title);
      var rnd2 = function () { s2 = (Math.imul(s2, 1664525) + 1013904223) >>> 0; return s2 / 4294967296; };
      for (var q = 0; q < 7 && snap.bodyColor; q++) {
        var a2 = rnd2() * Math.PI * 2, d2 = Math.sqrt(rnd2()) * 0.55;
        ell(cx + Math.cos(a2) * d2 * rx, cy - ry * 0.06 + Math.sin(a2) * d2 * ry * 0.85, rx * 0.09, ry * 0.11, snap.bodyColor);
      }
      return;
    }
    var order = data.taste.map(function (v, i) { return [v, i]; }).sort(function (a, b) { return b[0] - a[0]; }).slice(0, 3);
    var seed = hash32(data.title);
    function rnd() { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; return seed / 4294967296; }
    for (var k = 0; k < 14; k++) {
      var ax = order[k % order.length], a = rnd() * Math.PI * 2, d = Math.sqrt(rnd()) * 0.62;
      ell(cx + Math.cos(a) * d * rx, cy - ry * 0.06 + Math.sin(a) * d * ry * 0.9, rx * (0.08 + rnd() * 0.08), ry * (0.1 + rnd() * 0.1), AXIS_COLORS[AXES[ax[1]]]);
    }
  }

  function render(data, scenes, cfg, codes) {
    document.title = data.title + ' · Flavorjar';
    var app = document.getElementById('app');
    app.textContent = '';
    var hero = el('div', 'hero'), canvas = el('canvas'); canvas.setAttribute('role', 'img'); canvas.setAttribute('aria-label', 'An illustration of the dish on a table');
    hero.appendChild(canvas); app.appendChild(hero);
    drawScene(canvas, data, scenes, codes);
    var body = el('div', 'body');
    body.appendChild(el('h1', null, data.title));
    var meta = [];
    if (data.minutes) meta.push(data.minutes + ' min');
    if (data.servings) meta.push(/^\d+$/.test(data.servings) ? data.servings + ' servings' : data.servings);
    if (data.sourceHost) meta.push('from ' + data.sourceHost);
    if (meta.length) body.appendChild(el('p', 'meta', meta.join(' · ')));

    var card = el('section', 'card'); card.appendChild(el('h2', 'label', 'Taste fingerprint'));
    data.taste.map(function (v, i) { return [v, i]; }).filter(function (e) { return e[0] >= 5; }).sort(function (a, b) { return b[0] - a[0]; }).slice(0, 5).forEach(function (e) {
      var row = el('div', 'bar'), track = el('div', 'track'), fill = el('div', 'fill');
      fill.style.width = Math.max(2, e[0]) + '%'; fill.style.background = AXIS_COLORS[AXES[e[1]]];
      track.appendChild(fill);
      row.appendChild(el('span', 'axis', AXES[e[1]].charAt(0).toUpperCase() + AXES[e[1]].slice(1))); row.appendChild(track); row.appendChild(el('span', 'num', String(e[0])));
      card.appendChild(row);
    });
    body.appendChild(card);

    if (data.drink) {
      var pour = el('section', 'card pour'); pour.appendChild(el('h2', 'label', 'Pour with it')); pour.appendChild(el('p', 'drink', data.drink));
      if (data.drinkWhy) pour.appendChild(el('p', 'why', data.drinkWhy));
      body.appendChild(pour);
    }
    if (data.ingredients.length) {
      body.appendChild(el('h2', null, 'Ingredients'));
      var ul = el('ul'); data.ingredients.forEach(function (l) { ul.appendChild(el('li', null, l)); }); body.appendChild(ul);
    }
    if (data.steps.length) {
      body.appendChild(el('h2', null, 'Method'));
      var ol = el('ol'); data.steps.forEach(function (s) { ol.appendChild(el('li', null, s)); }); body.appendChild(ol);
    }
    if (data.shortened) body.appendChild(el('p', 'note', 'This is the short version. The full recipe is in the app.'));
    if (!data.ingredients.length && !data.steps.length) body.appendChild(el('p', 'note', 'Shared as a taste card only. The recipe itself stays with its author' + (data.sourceHost ? ' at ' + data.sourceHost : '') + '.'));

    var cta = el('div', 'cta'), code = (location.hash || '').replace(/^#/, '');
    var open = el('a', 'btn primary', 'Open in Flavorjar'); open.href = cfg.appScheme + '#' + code; cta.appendChild(open);
    [['Get it on Google Play', cfg.playStoreUrl], ['Get it on the App Store', cfg.appStoreUrl]].forEach(function (s) {
      if (s[1]) { var a = el('a', 'btn', s[0]); a.href = s[1]; a.rel = 'noopener'; cta.appendChild(a); }
    });
    body.appendChild(cta);
    body.appendChild(el('p', 'privacy', 'This page was built on your device from the link. The recipe is in the part of the link after the # sign, which is never sent to any server. No cookies, no trackers.'));
    app.appendChild(body);
  }

  function renderProblem(err) {
    var msg = { version: 'This link was made by a newer version of Flavorjar. Update the app to open it.', damaged: 'This link looks cut off or damaged. Ask for it to be sent again.', link: 'This is not a Flavorjar recipe link.', browser: 'This browser is too old to open the link. Open it in the Flavorjar app instead.' }[err && err.code] || 'This link could not be opened.';
    var app = document.getElementById('app'); app.textContent = '';
    var b = el('div', 'body problem'); b.appendChild(el('h1', null, 'Flavorjar')); b.appendChild(el('p', null, msg)); app.appendChild(b);
  }

  async function main() {
    var cfg = window.FJ_CONFIG || {}, scenes = null, codes = null;
    try { var r = await fetch('scenes/scenes.json'); if (r.ok) scenes = await r.json(); } catch (e) {}
    try { var rc = await fetch('scenes/codes.json'); if (rc.ok) codes = await rc.json(); } catch (e) {}
    try { render(await decodeShare(location.hash), scenes, cfg, codes); } catch (e) { renderProblem(e); }
  }

  var api = { decodeShare: decodeShare, decodeScene: decodeScene, ShareError: ShareError, AXES: AXES };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else { root.FJShare = api; document.addEventListener('DOMContentLoaded', main); }
})(typeof window !== 'undefined' ? window : globalThis);
