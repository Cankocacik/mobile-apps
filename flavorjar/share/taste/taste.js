// Flavorjar taste page. Reads the same t1 link as app/lib/share/taste_link.dart (that file documents the layout):
//   #t1.<base64url(8 taste values x 7 bits | name byte length | name UTF-8 | checksum)>
// No network calls, no cookies, no third parties. The code is in the URL fragment, which the browser never sends anywhere.
// All text goes in with textContent (never innerHTML).
(function (root) {
  'use strict';
  var VERSION = 1, MAX_INCOMING = 200, NAME_MAX = 20, NAME_MAX_BYTES = NAME_MAX * 4;
  var AXES = ['sweet', 'sour', 'salty', 'bitter', 'umami', 'spicy', 'smoky', 'fresh'];
  var AXIS_COLORS = { sweet: '#D97AA6', sour: '#E9C832', salty: '#3D7DB8', bitter: '#5B7553', umami: '#8A4FD0', spicy: '#E4572E', smoky: '#6E6259', fresh: '#2E8F5A' };
  var REFERRER_KEY = 'fj_taste';

  function TasteError(code, message) { this.code = code; this.message = message; }

  function b64urlToBytes(s) {
    s = s.replace(/-/g, '+').replace(/_/g, '/');
    while (s.length % 4) s += '=';
    if (typeof Buffer !== 'undefined') return new Uint8Array(Buffer.from(s, 'base64'));
    var bin = atob(s), out = new Uint8Array(bin.length);
    for (var i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
    return out;
  }

  // Same rule as cleanTasteName in the app: control and format characters become spaces, whitespace collapses, at most 20 characters.
  function cleanName(raw) {
    var s = String(raw).replace(/[\p{C}\p{Zl}\p{Zp}]/gu, ' ').replace(/\s+/g, ' ').trim();
    if (!s) return null;
    var chars = Array.from(s);
    if (chars.length > NAME_MAX) chars = chars.slice(0, NAME_MAX);
    var out = chars.join('').trim();
    return out || null;
  }

  function checksum(bytes, len) {
    var h = 0x811c9dc5;
    for (var i = 0; i < len; i++) { h ^= bytes[i]; h = Math.imul(h, 0x01000193) >>> 0; }
    return (h ^ (h >>> 8) ^ (h >>> 16) ^ (h >>> 24)) & 0xff;
  }

  // Accepts "t1.xxxx", "#t1.xxxx" or a whole link. Throws TasteError(code: link | version | damaged).
  function decodeTaste(input) {
    var code = String(input || '').trim();
    var hash = code.indexOf('#');
    if (hash >= 0) code = code.slice(hash + 1);
    if (code.length > MAX_INCOMING) throw new TasteError('damaged', 'too long');
    var m = /^t(\d{1,3})\.([A-Za-z0-9_-]+)$/.exec(code);
    if (!m) throw new TasteError('link', 'no version tag');
    if (parseInt(m[1], 10) !== VERSION) throw new TasteError('version', 'version ' + m[1]);
    var bytes = b64urlToBytes(m[2]);
    if (bytes.length < 9) throw new TasteError('damaged', 'too short');
    var n = bytes[7];
    if (n > NAME_MAX_BYTES || bytes.length !== 9 + n) throw new TasteError('damaged', 'length');
    if (checksum(bytes, bytes.length - 1) !== bytes[bytes.length - 1]) throw new TasteError('damaged', 'checksum');
    var taste = [], pos = 0, a, i, v;
    for (a = 0; a < AXES.length; a++) {
      v = 0;
      for (i = 0; i < 7; i++) { v = (v << 1) | ((bytes[pos >> 3] >> (7 - (pos & 7))) & 1); pos++; }
      if (v > 100) throw new TasteError('damaged', 'value');
      taste.push(v);
    }
    var name = null;
    if (n > 0) {
      var text;
      try { text = new TextDecoder('utf-8', { fatal: true }).decode(bytes.slice(8, 8 + n)); } catch (e) { throw new TasteError('damaged', 'name'); }
      name = cleanName(text);
      if (name !== text) throw new TasteError('damaged', 'name');
    }
    if (taste.every(function (x) { return x === 0; })) throw new TasteError('damaged', 'no taste in it');
    return { taste: taste, name: name, code: code };
  }

  // The Play Store link of the button: the store page plus the install referrer that carries the same code, so the app
  // can show "how close are you" after the first start. The referrer is read on the phone by the app; nothing is sent here.
  function storeLink(base, code) {
    if (!base) return '';
    var ref = encodeURIComponent(REFERRER_KEY + '=' + code);
    return base + (base.indexOf('?') >= 0 ? '&' : '?') + 'referrer=' + ref;
  }

  // iPhone, iPod, iPad (iPadOS reports a Mac with touch points).
  function isIos(nav) {
    if (!nav) return false;
    var ua = nav.userAgent || '';
    return /iPhone|iPad|iPod/.test(ua) || (/Macintosh/.test(ua) && (nav.maxTouchPoints || 0) > 1);
  }

  // ---------------------------------------------------------------- page (browser only)

  function el(tag, cls, text) {
    var e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text != null) e.textContent = text;
    return e;
  }
  function cap(s) { return s.charAt(0).toUpperCase() + s.slice(1); }

  function render(data, cfg) {
    var title = data.name ? data.name + '’s Taste DNA' : 'A friend’s Taste DNA';
    document.title = title + ' · Flavorjar';
    var app = document.getElementById('app');
    app.textContent = '';
    var body = el('div', 'body problem');
    body.appendChild(el('p', 'meta', 'Shared from Flavorjar'));
    body.appendChild(el('h1', null, title));
    body.appendChild(el('p', 'meta', 'The eight tastes, strongest first. How close is yours?'));

    var card = el('section', 'card'); card.appendChild(el('h2', 'label', 'Taste DNA'));
    data.taste.map(function (v, i) { return [v, i]; }).sort(function (x, y) { return y[0] - x[0] || x[1] - y[1]; }).forEach(function (e) {
      var row = el('div', 'bar'), track = el('div', 'track'), fill = el('div', 'fill');
      fill.style.width = Math.max(2, e[0]) + '%'; fill.style.background = AXIS_COLORS[AXES[e[1]]];
      track.appendChild(fill);
      row.appendChild(el('span', 'axis', cap(AXES[e[1]]))); row.appendChild(track); row.appendChild(el('span', 'num', String(e[0])));
      card.appendChild(row);
    });
    body.appendChild(card);

    var cta = el('div', 'cta');
    var play = storeLink(cfg.tasteStoreUrl || cfg.playStoreUrl, data.code);
    var ios = isIos(typeof navigator !== 'undefined' ? navigator : null);
    var label = 'Find your own taste — take the 1-minute taste test in Flavorjar';
    // iPhone/iPad: the App Store is the main button (Play would be a dead end); everyone else: Play first, App Store second.
    if (ios && cfg.appStoreUrl) { var a0 = el('a', 'btn primary', label); a0.href = cfg.appStoreUrl; a0.rel = 'noopener'; cta.appendChild(a0); }
    else if (play) { var g = el('a', 'btn primary', label); g.href = play; g.rel = 'noopener'; cta.appendChild(g); }
    var open = el('a', 'btn', 'Open in Flavorjar'); open.href = (cfg.appScheme || 'flavorjar://share/') + 'taste#' + data.code; cta.appendChild(open);
    if (cfg.appStoreUrl && !ios) { var s = el('a', 'btn', 'Get it on the App Store'); s.href = cfg.appStoreUrl; s.rel = 'noopener'; cta.appendChild(s); }
    body.appendChild(cta);
    body.appendChild(el('p', 'privacy', 'This page was built on your device from the link. The taste numbers are in the part of the link after the # sign, which is never sent to any server. No cookies, no trackers.'));
    app.appendChild(body);
  }

  function renderProblem(err) {
    var msg = { version: 'This link was made by a newer version of Flavorjar. Update the app to open it.', damaged: 'This link looks cut off or damaged. Ask for it to be sent again.', link: 'This is not a Flavorjar taste link.' }[err && err.code] || 'This link could not be opened.';
    var app = document.getElementById('app'); app.textContent = '';
    var b = el('div', 'body problem'); b.appendChild(el('h1', null, 'Flavorjar')); b.appendChild(el('p', null, msg)); app.appendChild(b);
  }

  function main() {
    var cfg = window.FJ_CONFIG || {};
    try { render(decodeTaste(location.hash), cfg); } catch (e) { renderProblem(e); }
  }

  var api = { isIos: isIos, decodeTaste: decodeTaste, storeLink: storeLink, cleanName: cleanName, TasteError: TasteError, AXES: AXES, REFERRER_KEY: REFERRER_KEY };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else { root.FJTaste = api; document.addEventListener('DOMContentLoaded', main); }
})(typeof window !== 'undefined' ? window : globalThis);
