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

  // The page's words, in the app's six languages. `people` and `ticked` continue the sentence that starts with `whole`.
  var TEXT = {
    en: { title: 'A dinner plan', shared: 'Shared from Flavorjar', h1: 'A dinner plan and its shopping list', copy: 'A copy, as it was when it was sent. It does not update by itself.', week: 'This week', menu: 'Menu', list: 'On the list', Starter: 'Starter', Main: 'Main', Side: 'Side', Dessert: 'Dessert',
      whole: 'The whole shopping list is in Flavorjar: sorted by aisle', people: function (n) { return n === 1 ? 'for 1 person' : 'for ' + n + ' people'; }, ticked: function (n) { return n + ' already ticked'; },
      open: 'Open in Flavorjar', ios: 'Get Flavorjar on the App Store', play: 'Get Flavorjar on Google Play', privacy: 'This page was built on your device from the link. The plan is in the part of the link after the # sign, which is never sent to any server. No cookies, no trackers.',
      version: 'This link was made by a newer version of Flavorjar. Update the app to open it.', damaged: 'This link looks cut off or damaged. Ask for it to be sent again.', link: 'This is not a Flavorjar plan link.', browser: 'This browser cannot open the link. Open it in the Flavorjar app.', other: 'This link could not be opened.' },
    tr: { title: 'Akşam yemeği planı', shared: 'Flavorjar’dan paylaşıldı', h1: 'Akşam yemeği planı ve alışveriş listesi', copy: 'Gönderildiği andaki kopyasıdır. Kendiliğinden güncellenmez.', week: 'Bu hafta', menu: 'Menü', list: 'Listede', Starter: 'Başlangıç', Main: 'Ana yemek', Side: 'Yanında', Dessert: 'Tatlı',
      whole: 'Alışveriş listesinin tamamı Flavorjar’da: reyonlara göre sıralı', people: function (n) { return n + ' kişilik'; }, ticked: function (n) { return n + ' satırı işaretli'; },
      open: 'Flavorjar’da aç', ios: 'App Store’dan indir', play: 'Google Play’den indir', privacy: 'Bu sayfa bağlantıdan, senin cihazında oluşturuldu. Plan, bağlantının # işaretinden sonraki kısmındadır; o kısım hiçbir sunucuya gönderilmez. Çerez yok, izleyici yok.',
      version: 'Bu bağlantı Flavorjar’ın daha yeni bir sürümüyle yapılmış. Açmak için uygulamayı güncelle.', damaged: 'Bağlantı eksik ya da bozuk görünüyor. Yeniden gönderilmesini iste.', link: 'Bu bir Flavorjar planı bağlantısı değil.', browser: 'Bu tarayıcı bağlantıyı açamıyor. Flavorjar uygulamasında aç.', other: 'Bağlantı açılamadı.' },
    de: { title: 'Ein Essensplan', shared: 'Aus Flavorjar geteilt', h1: 'Ein Essensplan mit Einkaufsliste', copy: 'Eine Kopie vom Zeitpunkt des Sendens. Sie aktualisiert sich nicht von selbst.', week: 'Diese Woche', menu: 'Menü', list: 'Auf der Liste', Starter: 'Vorspeise', Main: 'Hauptgericht', Side: 'Beilage', Dessert: 'Dessert',
      whole: 'Die ganze Einkaufsliste gibt es in Flavorjar: nach Abteilungen sortiert', people: function (n) { return n === 1 ? 'für 1 Person' : 'für ' + n + ' Personen'; }, ticked: function (n) { return n + ' schon abgehakt'; },
      open: 'In Flavorjar öffnen', ios: 'Flavorjar im App Store laden', play: 'Flavorjar bei Google Play laden', privacy: 'Diese Seite wurde auf deinem Gerät aus dem Link erstellt. Der Plan steht im Teil des Links nach dem #-Zeichen, der nie an einen Server gesendet wird. Keine Cookies, keine Tracker.',
      version: 'Dieser Link stammt aus einer neueren Version von Flavorjar. Aktualisiere die App, um ihn zu öffnen.', damaged: 'Dieser Link scheint abgeschnitten oder beschädigt zu sein. Bitte darum, ihn noch einmal zu senden.', link: 'Das ist kein Flavorjar-Planlink.', browser: 'Dieser Browser kann den Link nicht öffnen. Öffne ihn in der Flavorjar-App.', other: 'Dieser Link konnte nicht geöffnet werden.' },
    fr: { title: 'Un plan de dîners', shared: 'Partagé depuis Flavorjar', h1: 'Un plan de dîners et sa liste de courses', copy: 'Une copie, telle qu’au moment de l’envoi. Elle ne se met pas à jour toute seule.', week: 'Cette semaine', menu: 'Menu', list: 'Sur la liste', Starter: 'Entrée', Main: 'Plat', Side: 'Accompagnement', Dessert: 'Dessert',
      whole: 'La liste de courses complète est dans Flavorjar : triée par rayon', people: function (n) { return n === 1 ? 'pour 1 personne' : 'pour ' + n + ' personnes'; }, ticked: function (n) { return n + (n === 1 ? ' article déjà coché' : ' articles déjà cochés'); },
      open: 'Ouvrir dans Flavorjar', ios: 'Télécharger sur l’App Store', play: 'Télécharger sur Google Play', privacy: 'Cette page a été créée sur votre appareil à partir du lien. Le plan se trouve dans la partie du lien après le signe #, qui n’est jamais envoyée à un serveur. Pas de cookies, pas de traceurs.',
      version: 'Ce lien vient d’une version plus récente de Flavorjar. Mettez l’appli à jour pour l’ouvrir.', damaged: 'Ce lien semble coupé ou abîmé. Demandez qu’on vous le renvoie.', link: 'Ce n’est pas un lien de plan Flavorjar.', browser: 'Ce navigateur ne peut pas ouvrir le lien. Ouvrez-le dans l’appli Flavorjar.', other: 'Ce lien n’a pas pu être ouvert.' },
    es: { title: 'Un plan de cenas', shared: 'Compartido desde Flavorjar', h1: 'Un plan de cenas y su lista de compras', copy: 'Una copia, tal como estaba al enviarla. No se actualiza sola.', week: 'Esta semana', menu: 'Menú', list: 'En la lista', Starter: 'Entrante', Main: 'Principal', Side: 'Guarnición', Dessert: 'Postre',
      whole: 'La lista de compras completa está en Flavorjar: ordenada por secciones', people: function (n) { return n === 1 ? 'para 1 persona' : 'para ' + n + ' personas'; }, ticked: function (n) { return n + (n === 1 ? ' ya marcado' : ' ya marcados'); },
      open: 'Abrir en Flavorjar', ios: 'Descargar en el App Store', play: 'Descargar en Google Play', privacy: 'Esta página se creó en tu dispositivo a partir del enlace. El plan está en la parte del enlace después del signo #, que nunca se envía a ningún servidor. Sin cookies ni rastreadores.',
      version: 'Este enlace es de una versión más nueva de Flavorjar. Actualiza la app para abrirlo.', damaged: 'Este enlace parece cortado o dañado. Pide que te lo envíen de nuevo.', link: 'Este no es un enlace de plan de Flavorjar.', browser: 'Este navegador no puede abrir el enlace. Ábrelo en la app Flavorjar.', other: 'No se pudo abrir este enlace.' },
    pt: { title: 'Um plano de jantares', shared: 'Compartilhado do Flavorjar', h1: 'Um plano de jantares e a lista de compras', copy: 'Uma cópia de quando foi enviada. Ela não se atualiza sozinha.', week: 'Esta semana', menu: 'Cardápio', list: 'Na lista', Starter: 'Entrada', Main: 'Prato principal', Side: 'Acompanhamento', Dessert: 'Sobremesa',
      whole: 'A lista de compras completa está no Flavorjar: organizada por seção', people: function (n) { return n === 1 ? 'para 1 pessoa' : 'para ' + n + ' pessoas'; }, ticked: function (n) { return n + (n === 1 ? ' já marcado' : ' já marcados'); },
      open: 'Abrir no Flavorjar', ios: 'Baixar na App Store', play: 'Baixar no Google Play', privacy: 'Esta página foi criada no seu aparelho a partir do link. O plano está na parte do link depois do sinal #, que nunca é enviada a nenhum servidor. Sem cookies, sem rastreadores.',
      version: 'Este link é de uma versão mais nova do Flavorjar. Atualize o app para abrir.', damaged: 'Este link parece cortado ou danificado. Peça para enviarem de novo.', link: 'Este não é um link de plano do Flavorjar.', browser: 'Este navegador não consegue abrir o link. Abra no app Flavorjar.', other: 'Não foi possível abrir este link.' },
  };

  // The first of the visitor's languages the page speaks; { lang, locale } with the visitor's own region for the dates.
  function pickLang(list) {
    for (var i = 0; i < (list || []).length; i++) {
      var tag = String(list[i] || ''), l = tag.toLowerCase().split('-')[0];
      if (Object.prototype.hasOwnProperty.call(TEXT, l)) return { lang: l, locale: tag };
    }
    return { lang: 'en', locale: 'en' };
  }
  function visitor() {
    var n = typeof navigator !== 'undefined' ? navigator : {};
    return pickLang(n.languages && n.languages.length ? n.languages : [n.language]);
  }
  // A dish in the visitor's language when the sender's names are in it, otherwise its title.
  function shown(o, data, lang) { return o.name && data.lang === lang ? o.name : o.title; }
  // "The whole shopping list is in Flavorjar: sorted by aisle, for 2 people, 1 already ticked."
  function wholeLine(t, data) {
    return [t.whole].concat(data.household ? [t.people(data.household)] : [], data.ticked ? [t.ticked(data.ticked)] : []).join(', ') + '.';
  }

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
    // The sender's own names of the dishes (app 1.2.3 and later): kept beside the title, shown to a visitor who reads that language.
    var lang = typeof j.l === 'string' && Object.prototype.hasOwnProperty.call(TEXT, j.l) ? j.l : null;
    function named(o, id) {
      var n = lang && j.n && typeof j.n === 'object' && Object.prototype.hasOwnProperty.call(j.n, id) ? clean(j.n[id], MAX_TITLE) : null;
      if (n) o.name = n;
      return o;
    }
    var days = [], seen = {};
    (Array.isArray(j.p) ? j.p : []).forEach(function (e) {
      if (!Array.isArray(e) || e.length < 3 || !dateOk(e[0]) || seen[e[0]]) return;
      var title = clean(e[2], MAX_TITLE);
      if (!title || !clean(e[1], 120)) return;
      seen[e[0]] = 1;
      days.push(named({ date: e[0], title: title }, e[1]));
    });
    days.sort(function (a, b) { return a.date < b.date ? -1 : a.date > b.date ? 1 : 0; });
    days = days.slice(0, MAX_DAYS);
    var menu = [];
    if (j.m && typeof j.m === 'object') {
      [['s', 'Starter'], ['m', 'Main'], ['x', 'Side'], ['d', 'Dessert']].forEach(function (c) {
        var r = j.m[c[0]];
        var title = Array.isArray(r) && r.length > 1 ? clean(r[1], MAX_TITLE) : null;
        if (title) menu.push(named({ course: c[1], title: title }, r[0]));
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
      shortened: j.f === 1, lang: lang, code: code,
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
    var v = visitor(), t = TEXT[v.lang];
    document.documentElement.lang = v.lang;
    document.title = t.title + ' · Flavorjar';
    var app = document.getElementById('app');
    app.textContent = '';
    var body = el('div', 'body problem');
    body.appendChild(el('p', 'meta', t.shared));
    body.appendChild(el('h1', null, t.h1));
    body.appendChild(el('p', 'meta', t.copy));

    function card(label, rows) {
      if (!rows.length) return;
      var c = el('section', 'card'); c.appendChild(el('h2', 'label', label));
      rows.forEach(function (r) { c.appendChild(el('p', null, r)); });
      body.appendChild(c);
    }
    card(t.week, data.days.map(function (d) { return dayLabel(d.date, v.locale) + ' · ' + shown(d, data, v.lang); }));
    card(t.menu, data.menu.map(function (c) { return t[c.course] + ' · ' + shown(c, data, v.lang); }));
    card(t.list, data.lines.filter(function (l) { return !l.checked; }).map(function (l) { return l.text; }));
    body.appendChild(el('p', 'meta', wholeLine(t, data)));

    var cta = el('div', 'cta');
    var open = el('a', 'btn primary', t.open); open.href = (cfg.appScheme || 'flavorjar://share/') + 'plan#' + data.code; cta.appendChild(open);
    var ios = isIos(typeof navigator !== 'undefined' ? navigator : null);
    if (cfg.appStoreUrl && (ios || !cfg.playStoreUrl)) { var s = el('a', 'btn', t.ios); s.href = cfg.appStoreUrl; s.rel = 'noopener'; cta.appendChild(s); }
    if (cfg.playStoreUrl && !ios) { var g = el('a', 'btn', t.play); g.href = cfg.playStoreUrl; g.rel = 'noopener'; cta.appendChild(g); }
    if (cfg.appStoreUrl && cfg.playStoreUrl && !ios) { var s2 = el('a', 'btn', t.ios); s2.href = cfg.appStoreUrl; s2.rel = 'noopener'; cta.appendChild(s2); }
    body.appendChild(cta);
    body.appendChild(el('p', 'privacy', t.privacy));
    app.appendChild(body);
  }

  function renderProblem(err) {
    var v = visitor(), t = TEXT[v.lang];
    document.documentElement.lang = v.lang;
    var msg = (err && ['version', 'damaged', 'link', 'browser'].indexOf(err.code) >= 0 && t[err.code]) || t.other;
    var app = document.getElementById('app'); app.textContent = '';
    var b = el('div', 'body problem'); b.appendChild(el('h1', null, 'Flavorjar')); b.appendChild(el('p', null, msg)); app.appendChild(b);
  }

  async function main() {
    var cfg = window.FJ_CONFIG || {};
    try { render(await decodePlan(location.hash), cfg); } catch (e) { renderProblem(e); }
  }

  var api = { decodePlan: decodePlan, dayLabel: dayLabel, isIos: isIos, PlanError: PlanError, TEXT: TEXT, pickLang: pickLang, shown: shown, wholeLine: wholeLine };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else { root.FJPlan = api; document.addEventListener('DOMContentLoaded', main); }
})(typeof window !== 'undefined' ? window : globalThis);
