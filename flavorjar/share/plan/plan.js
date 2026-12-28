// Flavorjar household plan page. Reads the same h1 link as app/lib/share/house_link.dart (that file documents the keys):
//   #h1.<base64url(raw-deflate(utf8(json)))>
// A copy of a week plan, a menu and the shopping list's marks, as they were when sent; not a live list.
// No network calls, no cookies, no third parties. The code is in the URL fragment, which the browser never sends anywhere.
// All text goes in with textContent (never innerHTML).
(function (root) {
  'use strict';
  var VERSION = 1, MAX_INCOMING = 8000, MAX_INFLATED = 64 * 1024;
  var MAX_DAYS = 7, MAX_LINES = 180, MAX_TEXT = 120, MAX_TITLE = 80;

  function PlanError(code, message) { this.code = code; this.message = message; }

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
        if (total > MAX_INFLATED) throw new PlanError('damaged', 'too large');
        chunks.push(r.value);
      }
      var out = new Uint8Array(total), at = 0;
      chunks.forEach(function (c) { out.set(c, at); at += c.length; });
      return out;
    }
    if (typeof require === 'function') return new Uint8Array(require('zlib').inflateRawSync(Buffer.from(bytes), { maxOutputLength: MAX_INFLATED }));
    throw new PlanError('browser', 'no inflate');
  }

  function clean(v, max) {
    if (typeof v !== 'string') return null;
    var s = v.replace(/[\u0000-\u001F\u007F\u200E\u200F\u202A-\u202E\u2066-\u2069]/g, ' ').replace(/\s+/g, ' ').trim();
    return !s || s.length > max ? null : s;
  }
  function dateOk(s) { return typeof s === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s); }

  // Accepts "h1.xxxx", "#h1.xxxx" or a whole link. Throws PlanError(code: link | version | damaged | browser).
  async function decodePlan(input) {
    var code = String(input || '').trim();
    var hash = code.indexOf('#');
    if (hash >= 0) code = code.slice(hash + 1);
    if (code.length > MAX_INCOMING) throw new PlanError('damaged', 'too long');
    var m = /^h(\d{1,3})\.([A-Za-z0-9_-]+)$/.exec(code);
    if (!m) throw new PlanError('link', 'no version tag');
    if (parseInt(m[1], 10) !== VERSION) throw new PlanError('version', 'version ' + m[1]);
    var j;
    try {
      j = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(await inflateRaw(b64urlToBytes(m[2]))));
    } catch (e) {
      if (e instanceof PlanError) throw e;
      throw new PlanError('damaged', 'cannot be read');
    }
    if (!j || typeof j !== 'object' || Array.isArray(j)) throw new PlanError('damaged', 'not an object');
    var days = [], seen = {};
    (Array.isArray(j.p) ? j.p : []).forEach(function (e) {
      if (!Array.isArray(e) || e.length < 3 || !dateOk(e[0]) || seen[e[0]]) return;
      var title = clean(e[2], MAX_TITLE);
      if (!title || !clean(e[1], 120)) return;
      seen[e[0]] = 1;
      days.push({ date: e[0], title: title });
    });
    days.sort(function (a, b) { return a.date < b.date ? -1 : a.date > b.date ? 1 : 0; });
    days = days.slice(0, MAX_DAYS);
    var menu = [];
    if (j.m && typeof j.m === 'object') {
      [['s', 'Starter'], ['m', 'Main'], ['x', 'Side'], ['d', 'Dessert']].forEach(function (c) {
        var r = j.m[c[0]];
        var title = Array.isArray(r) && r.length > 1 ? clean(r[1], MAX_TITLE) : null;
        if (title) menu.push({ course: c[1], title: title });
      });
    }
    function lines(v) {
      var out = [];
      (Array.isArray(v) ? v : []).slice(0, MAX_LINES).forEach(function (e) {
        var t = Array.isArray(e) ? clean(e[0], MAX_TEXT) : null;
        if (t) out.push({ text: t, checked: e[1] === 1 });
      });
      return out;
    }
    var out = {
      days: days, menu: menu, lines: lines(j.o).concat(lines(j.u)),
      ticked: Array.isArray(j.c) ? Math.min(j.c.length, 300) : 0,
      household: Number.isInteger(j.h) && j.h >= 1 && j.h <= 12 ? j.h : null,
      shortened: j.f === 1, code: code,
    };
    if (!out.days.length && !out.menu.length && !out.lines.length) throw new PlanError('damaged', 'nothing in it');
    return out;
  }

  // "Mon 28 Dec" in the visitor's own language; the date is a calendar day, never shifted by a time zone.
  function dayLabel(key, locale) {
    var p = key.split('-').map(Number), d = new Date(Date.UTC(p[0], p[1] - 1, p[2]));
    try { return new Intl.DateTimeFormat(locale, { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' }).format(d); } catch (e) { return key; }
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

  function render(data, cfg) {
    document.title = 'A dinner plan · Flavorjar';
    var app = document.getElementById('app');
    app.textContent = '';
    var body = el('div', 'body problem');
    body.appendChild(el('p', 'meta', 'Shared from Flavorjar'));
    body.appendChild(el('h1', null, 'A dinner plan and its shopping list'));
    body.appendChild(el('p', 'meta', 'A copy, as it was when it was sent. It does not update by itself.'));

    function card(label, rows) {
      if (!rows.length) return;
      var c = el('section', 'card'); c.appendChild(el('h2', 'label', label));
      rows.forEach(function (r) { c.appendChild(el('p', null, r)); });
      body.appendChild(c);
    }
    var locale = (typeof navigator !== 'undefined' && navigator.language) || 'en';
    card('This week', data.days.map(function (d) { return dayLabel(d.date, locale) + ' · ' + d.title; }));
    card('Menu', data.menu.map(function (c) { return c.course + ' · ' + c.title; }));
    card('On the list', data.lines.filter(function (l) { return !l.checked; }).map(function (l) { return l.text; }));
    body.appendChild(el('p', 'meta', 'Open it in Flavorjar to get the whole shopping list, sorted by aisle' + (data.household ? ', sized for ' + data.household + (data.household === 1 ? ' person' : ' people') : '') + (data.ticked ? ', with ' + data.ticked + ' already ticked' : '') + '.'));

    var cta = el('div', 'cta');
    var open = el('a', 'btn primary', 'Open in Flavorjar'); open.href = (cfg.appScheme || 'flavorjar://share/') + 'plan#' + data.code; cta.appendChild(open);
    var ios = isIos(typeof navigator !== 'undefined' ? navigator : null);
    if (cfg.appStoreUrl && (ios || !cfg.playStoreUrl)) { var s = el('a', 'btn', 'Get Flavorjar on the App Store'); s.href = cfg.appStoreUrl; s.rel = 'noopener'; cta.appendChild(s); }
    if (cfg.playStoreUrl && !ios) { var g = el('a', 'btn', 'Get Flavorjar on Google Play'); g.href = cfg.playStoreUrl; g.rel = 'noopener'; cta.appendChild(g); }
    if (cfg.appStoreUrl && cfg.playStoreUrl && !ios) { var s2 = el('a', 'btn', 'Get Flavorjar on the App Store'); s2.href = cfg.appStoreUrl; s2.rel = 'noopener'; cta.appendChild(s2); }
    body.appendChild(cta);
    body.appendChild(el('p', 'privacy', 'This page was built on your device from the link. The plan is in the part of the link after the # sign, which is never sent to any server. No cookies, no trackers.'));
    app.appendChild(body);
  }

  function renderProblem(err) {
    var msg = { version: 'This link was made by a newer version of Flavorjar. Update the app to open it.', damaged: 'This link looks cut off or damaged. Ask for it to be sent again.', link: 'This is not a Flavorjar plan link.', browser: 'This browser cannot open the link. Open it in the Flavorjar app.' }[err && err.code] || 'This link could not be opened.';
    var app = document.getElementById('app'); app.textContent = '';
    var b = el('div', 'body problem'); b.appendChild(el('h1', null, 'Flavorjar')); b.appendChild(el('p', null, msg)); app.appendChild(b);
  }

  async function main() {
    var cfg = window.FJ_CONFIG || {};
    try { render(await decodePlan(location.hash), cfg); } catch (e) { renderProblem(e); }
  }

  var api = { decodePlan: decodePlan, dayLabel: dayLabel, isIos: isIos, PlanError: PlanError };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else { root.FJPlan = api; document.addEventListener('DOMContentLoaded', main); }
})(typeof window !== 'undefined' ? window : globalThis);
