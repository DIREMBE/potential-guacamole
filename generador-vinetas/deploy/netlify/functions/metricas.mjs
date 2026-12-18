/* ==========================================================================
   Métricas del sitio — Ferretería San José

   PARA QUÉ
   Saber cuánta gente entra a la portada y al catálogo, de dónde llega
   (Google, Facebook, WhatsApp…), si es por celular o computadora, qué busca
   (y qué busca SIN encontrar), cuántas cotizaciones manda por WhatsApp y
   cuántos tocan «Llamar» o «Cómo llegar». Lo lee el reporte PDF del tablero
   de gerencia.

   QUÉ SE GUARDA — y qué NO
   Solo SUMAS por día: «hoy 120 visitas, 80 por celular, 14 buscaron
   "cemento"». No se guarda la IP, ni cookies, ni un número por persona, ni
   el nombre o el teléfono que el cliente escribe en la cotización (eso nunca
   sale de su teléfono). Lo que se busca se corta a 40 letras y un número
   largo (un teléfono, un DUI) se cambia por «#».

   RUTAS
     POST /api/metricas   lo manda medir.js una vez por página vista, al
                          salir de ella (sin clave). Responde 204.
     GET  /api/metricas?desde=AAAA-MM-DD&hasta=AAAA-MM-DD
                          las sumas del período, día por día. Solo con la
                          clave de alguien con rol admin (x-fsj-clave).

   CÓMO SE GUARDA
   Netlify Blobs, almacén «fsj-metricas». Cada día se reparte en 8 pedazos
   (d/AAAA-MM-DD/0 … 7) para que dos visitas en el mismo instante casi nunca
   pisen la misma suma. Cuando alguien pide un día que ya terminó, los
   pedazos se juntan en uno solo (r/AAAA-MM-DD) y se borran.
   La cuenta es aproximada, a propósito: si dos visitas caen en el mismo
   pedazo en el mismo instante, una se puede perder. Para ver tendencias sobra.
   ========================================================================== */
import { getStore } from '@netlify/blobs';

const STORE = 'fsj-metricas';
const PEDAZOS = 8;
const MAX_CLAVES = 400;       // tope de términos distintos por mapa y pedazo
const MAX_DIAS = 400;         // lo más largo que se puede pedir de una vez
const BOTS = /bot|crawl|spider|slurp|lighthouse|headless|pagespeed|preview|facebookexternalhit|whatsapp\/|curl|wget|python|node-fetch|axios|go-http/i;

const ORIGENES = ['google', 'bing', 'otro buscador', 'facebook', 'instagram', 'whatsapp', 'tiktok', 'youtube', 'x', 'otro sitio', 'directo'];
const PAGINAS = ['inicio', 'catalogo', 'otra'];
const DISPOSITIVOS = ['movil', 'tableta', 'pc'];
const EVENTOS = ['ficha', 'agregar', 'cotizaciones', 'cotProductos', 'cotUnidades', 'cotSinPrecio', 'wa', 'waFicha',
                 'llamar', 'llegar', 'llegarMatriz', 'llegarConstructor', 'carrusel', 'enlaceProducto', 'masProductos'];

function json(body, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', 'x-content-type-options': 'nosniff' },
  });
}
const vacio = () => new Response(null, { status: 204, headers: { 'cache-control': 'no-store' } });

/* Mismas claves que entrar.mjs (FSJ_USUARIOS = Nombre:clave:rol). */
function esAdmin(clave) {
  const c = String(clave || '').trim();
  if (!c) return false;
  return String(process.env.FSJ_USUARIOS || '').split(',').some((e) => {
    const p = e.split(':');
    return String(p[1] || '').trim() === c && String(p[2] || '').trim().toLowerCase() === 'admin';
  });
}

/* El día y la hora en El Salvador (UTC-6, sin horario de verano). */
function enSV(ms) { return new Date(ms - 6 * 3600 * 1000); }
function dia(ms) { return enSV(ms).toISOString().slice(0, 10); }
function sumarDias(d, n) { return new Date(Date.parse(d + 'T12:00:00Z') + n * 86400000).toISOString().slice(0, 10); }

/* ------------------------------ limpiar lo que llega ------------------------------ */
const entero = (x, max) => { const n = Math.floor(Number(x)); return isFinite(n) && n > 0 ? Math.min(n, max) : 0; };
function texto(x, max) {
  let t = String(x == null ? '' : x).toLowerCase().replace(/\s+/g, ' ').trim();
  try { t = t.normalize('NFD').replace(/[\u0300-\u036f]/g, ''); } catch (e) {}
  t = t.replace(/\d{7,}/g, '#').replace(/[<>"`]/g, '');
  return t.slice(0, max || 40).trim();
}
function lista(x, max) { return Array.isArray(x) ? x.slice(0, max || 20) : []; }

function limpiar(d) {
  const pv = d.pv ? 1 : 0;
  const r = {
    pv,
    nueva: pv && d.nueva ? 1 : 0,
    primera: pv && d.nueva && d.primera ? 1 : 0,
    pag: PAGINAS.includes(d.pag) ? d.pag : 'otra',
    origen: ORIGENES.includes(d.origen) ? d.origen : null,
    ref: d.origen === 'otro sitio' ? texto(d.ref, 60) : '',
    disp: DISPOSITIVOS.includes(d.disp) ? d.disp : null,
    seg: entero(d.seg, 3600),
    busq: [], marcas: [], cats: [], ev: {}, cotTotal: 0,
  };
  for (const b of lista(d.busq, 20)) {
    const q = texto(b && b.q, 40);
    if (q.length >= 2) r.busq.push({ q, n: entero(b.n, 100000), cero: Number(b.n) === 0 });
  }
  for (const m of lista(d.marcas, 20)) { const t = texto(m, 40); if (t) r.marcas.push(t); }
  for (const c of lista(d.cats, 20)) { const t = texto(c, 40); if (t) r.cats.push(t); }
  const ev = d.ev && typeof d.ev === 'object' ? d.ev : {};
  for (const k of EVENTOS) { const n = entero(ev[k], k === 'cotUnidades' ? 100000 : 200); if (n) r.ev[k] = n; }
  const tot = Number(d.cotTotal);
  if (isFinite(tot) && tot > 0) r.cotTotal = Math.min(Math.round(tot * 100) / 100, 1000000);
  return r;
}

/* ------------------------------ sumar ------------------------------ */
function nuevoDoc() {
  return { visitas: 0, paginas: 0, nuevos: 0, seg: 0, cotTotal: 0, pag: {}, origen: {}, ref: {}, disp: {}, horas: {},
           busq: {}, sinRes: {}, marcas: {}, cats: {}, ev: {} };
}
function mas(mapa, k, n) {
  if (!k) return;
  if (!(k in mapa) && Object.keys(mapa).length >= MAX_CLAVES) k = '(otros)';
  mapa[k] = (Number(mapa[k]) || 0) + (n == null ? 1 : n);
}
function sumarVisita(doc, r, hora) {
  doc.paginas += r.pv;
  doc.seg += r.seg;
  doc.cotTotal = Math.round(((Number(doc.cotTotal) || 0) + r.cotTotal) * 100) / 100;
  if (r.pv) mas(doc.pag, r.pag);
  if (r.nueva) {
    doc.visitas += 1;
    doc.nuevos += r.primera;
    if (r.origen) mas(doc.origen, r.origen);
    if (r.ref) mas(doc.ref, r.ref);
    if (r.disp) mas(doc.disp, r.disp);
    mas(doc.horas, String(hora));
  }
  for (const b of r.busq) { mas(doc.busq, b.q); if (b.cero) mas(doc.sinRes, b.q); }
  for (const m of r.marcas) mas(doc.marcas, m);
  for (const c of r.cats) mas(doc.cats, c);
  for (const k of Object.keys(r.ev)) mas(doc.ev, k, r.ev[k]);
}
/* Junta dos sumas (pedazos de un día, o días de un período). */
function juntar(a, b) {
  if (!b) return a;
  for (const k of ['visitas', 'paginas', 'nuevos', 'seg']) a[k] = (Number(a[k]) || 0) + (Number(b[k]) || 0);
  a.cotTotal = Math.round(((Number(a.cotTotal) || 0) + (Number(b.cotTotal) || 0)) * 100) / 100;
  for (const m of ['pag', 'origen', 'ref', 'disp', 'horas', 'busq', 'sinRes', 'marcas', 'cats', 'ev']) {
    a[m] = a[m] || {};
    for (const k of Object.keys(b[m] || {})) a[m][k] = (Number(a[m][k]) || 0) + (Number(b[m][k]) || 0);
  }
  return a;
}
function recortar(mapa, n) {
  return Object.fromEntries(Object.entries(mapa || {}).sort((x, y) => y[1] - x[1]).slice(0, n));
}

/* ------------------------------ leer un período ------------------------------ */
async function leerPeriodo(store, desde, hasta) {
  const hoy = dia(Date.now());
  /* Lo que hay guardado, por mes: una sola lista por mes en vez de un pedido por día. */
  const meses = new Set();
  for (let d = desde; d <= hasta; d = sumarDias(d, 1)) meses.add(d.slice(0, 7));
  const pedazos = {}, resumenes = new Set();
  for (const m of meses) {
    const [ld, lr] = await Promise.all([store.list({ prefix: 'd/' + m }), store.list({ prefix: 'r/' + m })]);
    for (const b of (ld && ld.blobs) || []) {
      const f = b.key.slice(2, 12);
      if (f >= desde && f <= hasta) (pedazos[f] = pedazos[f] || []).push(b.key);
    }
    for (const b of (lr && lr.blobs) || []) {
      const f = b.key.slice(2, 12);
      if (f >= desde && f <= hasta) resumenes.add(f);
    }
  }
  const fechas = [...new Set([...Object.keys(pedazos), ...resumenes])].sort();
  const porDia = {};
  const leer = (k) => store.get(k, { type: 'json' }).catch(() => null);
  for (let i = 0; i < fechas.length; i += 10) {
    await Promise.all(fechas.slice(i, i + 10).map(async (f) => {
      let doc = resumenes.has(f) ? (await leer('r/' + f)) || nuevoDoc() : nuevoDoc();
      const claves = pedazos[f] || [];
      const docs = await Promise.all(claves.map(leer));
      for (const x of docs) juntar(doc, x);
      /* Un día que ya terminó se guarda junto y se borran sus pedazos. */
      if (claves.length && f < hoy) {
        try {
          await store.setJSON('r/' + f, doc);
          await Promise.all(claves.map((k) => store.delete(k).catch(() => {})));
        } catch (e) {}
      }
      porDia[f] = doc;
    }));
  }
  return porDia;
}

export default async (req) => {
  let store;
  try { store = getStore({ name: STORE, consistency: 'strong' }); }
  catch (e) { return json({ ok: false, error: 'almacén no disponible' }, 503); }

  try {
    if (req.method === 'POST') {
      if (BOTS.test(req.headers.get('user-agent') || '')) return vacio();
      const txt = await req.text();
      if (!txt || txt.length > 6000) return vacio();
      let d = null;
      try { d = JSON.parse(txt); } catch (e) { return vacio(); }
      if (!d || typeof d !== 'object') return vacio();
      const r = limpiar(d);
      if (!r.pv && !r.seg && !r.busq.length && !r.marcas.length && !r.cats.length && !Object.keys(r.ev).length) return vacio();
      const ahora = Date.now();
      const k = 'd/' + dia(ahora) + '/' + Math.floor(Math.random() * PEDAZOS);
      let doc = null;
      try { doc = await store.get(k, { type: 'json' }); } catch (e) {}
      if (!doc) {
        doc = nuevoDoc();
        /* El primer día que se midió: el reporte dice «se mide desde…». */
        try { if (!(await store.get('inicio', { type: 'json' }))) await store.setJSON('inicio', { dia: dia(ahora) }); } catch (e) {}
      }
      sumarVisita(doc, r, enSV(ahora).getUTCHours());
      await store.setJSON(k, doc);
      return vacio();
    }

    if (req.method === 'GET') {
      if (!esAdmin(req.headers.get('x-fsj-clave'))) return json({ ok: false, error: 'hace falta la clave de gerencia' }, 401);
      const u = new URL(req.url);
      const re = /^\d{4}-\d{2}-\d{2}$/;
      const hasta = re.test(u.searchParams.get('hasta') || '') ? u.searchParams.get('hasta') : dia(Date.now());
      let desde = re.test(u.searchParams.get('desde') || '') ? u.searchParams.get('desde') : sumarDias(hasta, -29);
      if (desde > hasta) return json({ ok: false, error: 'fechas al revés' }, 400);
      if (sumarDias(desde, MAX_DIAS) < hasta) desde = sumarDias(hasta, -MAX_DIAS);
      let inicio = null;
      try { const x = await store.get('inicio', { type: 'json' }); inicio = (x && x.dia) || null; } catch (e) {}
      const porDia = await leerPeriodo(store, desde, hasta);
      const total = nuevoDoc();
      const dias = [];
      for (let f = desde; f <= hasta; f = sumarDias(f, 1)) {
        const x = porDia[f] || nuevoDoc();
        juntar(total, x);
        dias.push({ fecha: f, visitas: x.visitas, paginas: x.paginas, nuevos: x.nuevos, seg: x.seg,
                    cotizaciones: (x.ev && x.ev.cotizaciones) || 0, cotTotal: x.cotTotal || 0,
                    wa: (x.ev && x.ev.wa) || 0, llamar: (x.ev && x.ev.llamar) || 0, llegar: (x.ev && x.ev.llegar) || 0,
                    busquedas: Object.values(x.busq || {}).reduce((a, n) => a + n, 0),
                    sinResultado: Object.values(x.sinRes || {}).reduce((a, n) => a + n, 0) });
      }
      for (const m of ['busq', 'sinRes', 'marcas', 'cats', 'ref']) total[m] = recortar(total[m], 60);
      return json({ ok: true, desde, hasta, inicio, hoy: dia(Date.now()), dias, total });
    }

    return json({ ok: false, error: 'método no permitido' }, 405);
  } catch (e) {
    return json({ ok: false, error: 'error del servidor' }, 500);
  }
};

export const config = {
  path: '/api/metricas',
};
