/* ==========================================================================
   medir.js — cuánta gente usa el sitio y qué hace (sin datos personales)

   Va en la portada y en el catálogo. Junta en el teléfono del cliente lo
   que pasa en la página y, AL SALIR de ella, lo manda en un solo aviso a
   /api/metricas (una sola llamada por página vista, para gastar poco).

   QUÉ SE MANDA: la página, de dónde llegó (Google, Facebook, WhatsApp,
   directo…), si es celular, tableta o computadora, cuánto tiempo estuvo,
   qué buscó y cuántos resultados le salieron, qué marcas y categorías
   tocó, cuántas fichas abrió, cuántos productos agregó y, si mandó la
   cotización por WhatsApp, cuántos productos y por cuánto.

   QUÉ NO SE MANDA: ni cookies, ni un número que identifique a la persona,
   ni el nombre, teléfono o nota que escribe en la cotización.

   En el equipo se guarda solo «ya vino antes» (para contar visitas nuevas)
   y, en la pestaña, «ya contamos esta visita».

   NO SE CUENTA: los robots, ni los equipos donde un empleado entró al panel
   (se marcan solos al entrar; ver usuarios.js), ni quien abra el sitio con
   ?nomedir=1 (lo deja marcado en ese equipo; ?nomedir=0 lo quita).

   Las otras páginas le avisan con window.FSJMedir.evento(tipo, dato); si
   todavía no cargó, lo dejan en window.__fsjm y aquí se recoge.
   ========================================================================== */
(function () {
  'use strict';
  var API = '/api/metricas';
  var ls = function (k, v) { try { if (v === undefined) return localStorage.getItem(k); if (v === null) localStorage.removeItem(k); else localStorage.setItem(k, v); } catch (e) {} return null; };
  var ss = function (k, v) { try { if (v === undefined) return sessionStorage.getItem(k); sessionStorage.setItem(k, v); } catch (e) {} return null; };

  var params;
  try { params = new URLSearchParams(location.search); } catch (e) { params = { get: function () { return null; } }; }
  if (params.get('nomedir') === '1') ls('fsj-no-medir', '1');
  if (params.get('nomedir') === '0') ls('fsj-no-medir', null);

  var ua = navigator.userAgent || '';
  var noMedir = ls('fsj-no-medir') === '1' || navigator.webdriver ||
    /bot|crawl|spider|slurp|lighthouse|headless|pagespeed|preview/i.test(ua);

  /* Aunque no se mida, las páginas pueden llamar sin miedo. */
  var api = { evento: function () {}, medido: !noMedir };
  window.FSJMedir = api;
  if (noMedir) { window.__fsjm = []; return; }

  /* ------------------------------ la visita ------------------------------ */
  var ruta = location.pathname.replace(/\/+$/, '') || '/';
  var pag = (ruta === '/' || /\/index(\.html)?$/.test(ruta)) ? 'inicio' : (/\/catalogo(\.html)?$/.test(ruta) ? 'catalogo' : 'otra');
  var nueva = !ss('fsj-m-sesion');
  ss('fsj-m-sesion', '1');
  var primera = nueva && !ls('fsj-m-vino');
  if (nueva) ls('fsj-m-vino', '1');

  function origen() {
    var u = (params.get('utm_source') || '').toLowerCase();
    if (u) {
      if (/google/.test(u)) return 'google';
      if (/face|fb|meta/.test(u)) return 'facebook';
      if (/insta|ig/.test(u)) return 'instagram';
      if (/whats|wa/.test(u)) return 'whatsapp';
      if (/tiktok/.test(u)) return 'tiktok';
      return 'otro sitio';
    }
    if (params.get('fbclid')) return 'facebook';
    if (params.get('gclid') || params.get('gbraid') || params.get('wbraid')) return 'google';
    var h = '';
    try { h = document.referrer ? new URL(document.referrer).hostname.toLowerCase() : ''; } catch (e) {}
    if (h && h !== location.hostname) {
      if (/(^|\.)google\./.test(h)) return 'google';
      if (/(^|\.)bing\.com$/.test(h)) return 'bing';
      if (/yahoo\.|duckduckgo\.|ecosia\.|brave\.com|yandex\./.test(h)) return 'otro buscador';
      if (/facebook\.com$|fb\.com$|fb\.me$|messenger\.com$/.test(h)) return 'facebook';
      if (/instagram\.com$/.test(h)) return 'instagram';
      if (/whatsapp\.(com|net)$|wa\.me$/.test(h)) return 'whatsapp';
      if (/tiktok\.com$/.test(h)) return 'tiktok';
      if (/youtube\.com$|youtu\.be$/.test(h)) return 'youtube';
      if (/(^|\.)t\.co$|twitter\.com$|(^|\.)x\.com$/.test(h)) return 'x';
      ref = h;
      return 'otro sitio';
    }
    /* Sin referencia: las apps que abren el enlace por dentro sí se reconocen. */
    if (/FBAN|FBAV|FB_IAB|FBIOS/.test(ua)) return 'facebook';
    if (/Instagram/.test(ua)) return 'instagram';
    if (/musical_ly|Bytedance|TikTok/i.test(ua)) return 'tiktok';
    return 'directo';
  }
  var ref = '';
  var org = nueva ? origen() : null;

  function dispositivo() {
    if (/iPad|Tablet|PlayBook|Silk/i.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1)) return 'tableta';
    if (/Android/.test(ua) && !/Mobile/.test(ua)) return 'tableta';
    if (/Mobi|iPhone|iPod|Android|Windows Phone/i.test(ua)) return 'movil';
    return 'pc';
  }

  /* --------------------------- lo que pasa aquí --------------------------- */
  var pv = 1, ev = {}, marcas = [], cats = [], busq = {}, cotTotal = 0;
  var sum = function (k, n) { ev[k] = (ev[k] || 0) + (n || 1); };

  /* Búsquedas: cuenta un término cuando se queda quieto 1.2 s (no cada
     letra), una vez por página, con cuántos resultados salieron al final. */
  var actual = null, enviados = {}, saltar = 0, marcaPendiente = (ss('fsj-m-marca') || '').toLowerCase();
  function normQ(q) { return String(q || '').toLowerCase().replace(/\s+/g, ' ').trim(); }
  function asentar(ahora) {
    if (!actual || !actual.q || actual.q.length < 2) return;
    if (ahora - actual.desde < 1200) return;
    if (actual.noCuenta || enviados[actual.q]) return;
    busq[actual.q] = actual.n;
  }
  function busqueda(d) {
    var q = normQ(d && d.q), n = Math.max(0, +(d && d.n) || 0), ahora = Date.now();
    if (actual && actual.q === q) { actual.n = n; if (actual.q in busq) busq[actual.q] = n; return; }
    asentar(ahora);
    actual = q ? { q: q, n: n, desde: ahora } : null;
    /* Lo que pone el catálogo solo (la marca tocada, el nombre del producto
       elegido de la lista) no es algo que el cliente escribió. */
    if (actual && saltar && ahora - saltar < 3000) actual.noCuenta = true;
    saltar = 0;
    if (actual && marcaPendiente && q === marcaPendiente) { actual.noCuenta = true; marcaPendiente = ''; ss('fsj-m-marca', ''); }
  }

  api.evento = function (tipo, d) {
    try {
      if (tipo === 'busqueda') return busqueda(d);
      if (tipo === 'marca') {
        var m = normQ(d); if (!m) return;
        if (marcas.length < 20) marcas.push(m);
        marcaPendiente = m;
        return;
      }
      if (tipo === 'elegido') {
        /* Eligió un producto de la lista: lo que llevaba escrito cuenta ya. */
        if (actual) actual.desde = 0;
        asentar(Date.now());
        saltar = Date.now();
        return;
      }
      if (tipo === 'categoria') { var c = normQ(d); if (c && cats.length < 20) cats.push(c); return; }
      if (tipo === 'cotizacion') {
        sum('cotizaciones'); sum('cotProductos', +(d && d.productos) || 0); sum('cotUnidades', +(d && d.unidades) || 0);
        sum('cotSinPrecio', +(d && d.sinPrecio) || 0); cotTotal += +(d && d.total) || 0;
        enviar();                // abre WhatsApp: se manda ya, por si el teléfono cierra la página
        return;
      }
      if (/^(ficha|agregar|masProductos)$/.test(tipo)) return sum(tipo);
    } catch (e) {}
  };
  (window.__fsjm || []).forEach(function (x) { api.evento(x[0], x[1]); });
  window.__fsjm = { push: function (x) { api.evento(x[0], x[1]); } };

  if (pag === 'catalogo') {
    if (params.get('de') === 'carrusel') sum('carrusel');
    else if (params.get('item') && nueva) sum('enlaceProducto');
  }

  /* Clics que dicen algo, en cualquier parte de la página. */
  document.addEventListener('click', function (e) {
    var a = e.target && e.target.closest ? e.target.closest('a[href]') : null;
    if (!a) return;
    var h = a.getAttribute('href') || '';
    if (/^tel:/i.test(h)) return sum('llamar');
    if (/wa\.me\/|api\.whatsapp\.com|whatsapp:\/\//i.test(h)) return sum(a.classList.contains('fx-wa') ? 'waFicha' : 'wa');
    if (/maps\.app\.goo\.gl|google\.[a-z.]+\/maps|goo\.gl\/maps|waze\.com/i.test(h)) {
      sum('llegar');
      if (/1QAPrKMy8PCnzEaw5/.test(h)) sum('llegarMatriz');
      if (/G1cPYBmCjQwpauWJ8/.test(h)) sum('llegarConstructor');
      return;
    }
    /* Marcas de la portada: llevan al catálogo con ?q=marca. */
    if (pag === 'inicio' && a.classList.contains('mk')) {
      var q = ''; try { q = new URL(a.href).searchParams.get('q') || ''; } catch (er) {}
      if (q) { api.evento('marca', q); ss('fsj-m-marca', q.toLowerCase()); }
    }
  }, true);
  /* El buscador de la portada manda al catálogo: allá se cuenta, con sus resultados. */

  /* --------------------------- tiempo y envío --------------------------- */
  var visible = document.visibilityState !== 'hidden', desde = Date.now(), seg = 0;
  function cortarTiempo() { if (visible) seg += (Date.now() - desde) / 1000; desde = Date.now(); }

  function enviar() {
    cortarTiempo();
    asentar(Date.now() + 5000);
    var lista = Object.keys(busq).map(function (q) { return { q: q, n: busq[q] }; });
    var hay = pv || Object.keys(ev).length || lista.length || marcas.length || cats.length || seg >= 1;
    if (!hay) return;
    var d = { v: 1, pv: pv, pag: pag, seg: Math.round(seg), ev: ev, busq: lista, marcas: marcas, cats: cats, cotTotal: Math.round(cotTotal * 100) / 100 };
    if (pv) { d.nueva = nueva; d.primera = primera; d.disp = dispositivo(); if (org) { d.origen = org; if (ref) d.ref = ref; } }
    var cuerpo = JSON.stringify(d);
    var ok = false;
    try { ok = navigator.sendBeacon && navigator.sendBeacon(API, new Blob([cuerpo], { type: 'application/json' })); } catch (e) {}
    if (!ok) { try { fetch(API, { method: 'POST', body: cuerpo, keepalive: true, headers: { 'content-type': 'application/json' } }).catch(function () {}); } catch (e) {} }
    /* Lo mandado ya no se vuelve a mandar (cada término, una vez por página). */
    lista.forEach(function (x) { enviados[x.q] = 1; });
    pv = 0; ev = {}; marcas = []; cats = []; busq = {}; cotTotal = 0; seg = 0;
  }
  document.addEventListener('visibilitychange', function () {
    if (document.visibilityState === 'hidden') { enviar(); visible = false; }
    else { visible = true; desde = Date.now(); }
  });
  window.addEventListener('pagehide', enviar);
})();
