/* ==========================================================================
   Inventario — Ferretería San José
   Módulo del lado del cliente para el generador de viñetas.
   - Carga el reporte de inventario (Excel .xlsx) con SheetJS.
   - Guarda los productos en el navegador (IndexedDB) — soporta miles de filas.
   - Búsqueda por nombre, ITEM o código de barras (el código se va asignando
     a medida que se crean viñetas y queda guardado en el producto).
   - Registra cambios de precio (exportables a CSV).
   - Publica un archivo de datos (inventario-data.json) para compartir con
     todos los equipos, y lo carga como base si está presente en el sitio.

   API global: window.Inventario
   ========================================================================== */
window.Inventario = (function () {
  'use strict';

  const DB_NAME = 'fsj-inventario';
  const DB_VER = 2;
  const COLS = { productos: 'productos', cambios: 'cambios', meta: 'meta', imagenes: 'imagenes' };

  let db = null;
  let productos = [];            // caché en memoria
  let byItem = new Map();        // item(string) -> producto
  let byCodigo = new Map();      // codigo(normalizado) -> producto
  let cambios = [];              // registro de cambios de precio
  let imagenes = new Map();      // item -> data URI (foto del producto)
  let imagenesT = new Map();     // item -> cuándo se guardó la foto
  let imagenesNombre = new Map(); // item -> cómo se llamaba el producto al guardar la foto
  let fotosServidor = new Set(); // items cuya foto ya está en el servidor (Netlify)
  let fotosMas = {};              // item -> cuántas fotos tiene en el sitio, si son más de una
  let fotosVer = {};              // item -> versión de sus fotos (para no enseñar una vieja)
  let servidorActivo = false;    // ¿hay función de fotos disponible?
  let claveServidor = '';        // clave de entrada del empleado (compatibilidad)
  let claveFotos = '';           // clave EXCLUSIVA para subir fotos (no está en el código)
  const LS_CLAVE_FOTOS = 'fsj-clave-fotos';
  try { claveFotos = localStorage.getItem(LS_CLAVE_FOTOS) || ''; } catch (e) {}
  const API_FOTOS = '/api/fotos';

  /* ------------------- Cambios compartidos (en línea) --------------------
     El sitio es estático, así que los .json publicados son una foto fija del
     día que se subieron. Esta función guarda los cambios sueltos —un precio,
     una promoción, una baja— para que TODOS los vean sin publicar nada.
     Si no está disponible, se sigue trabajando como siempre.               */
  const API_INV = '/api/inventario';
  let invActivo = false;                  // ¿hay servidor de cambios?
  let invEstado = { actualizado: '', count: 0, tope: 0, error: '' };
  let invComprobado = false;   // ¿ya se sabe si hay servidor? (al abrir, todavía no)
  const INV_MAX_LOTE = 200;               // cuántos van en cada envío
  const INV_MAX_DE_GOLPE = 500;           // más que esto: toca publicar, no sincronizar
  let meta = { lastUpload: null, count: 0, baselineAt: null };
  const listeners = [];          // avisos de cambios (para refrescar la vista)

  /* ----------------------------- Utilidades ------------------------------ */
  const normCod = (c) => String(c == null ? '' : c).trim();
  const upper = (s) => String(s == null ? '' : s).trim().toUpperCase();
  const numOf = (v) => { const n = parseFloat(String(v).replace(',', '.')); return isFinite(n) ? n : 0; };

  /* FelTec manda algunos textos con las tildes rotas: «TELÃ©FONOS» en vez de
     «TELéFONOS» (UTF-8 leído como Windows-1252), a veces rotas dos veces:
     «MARIPÃƒÂ“SA». Se arreglan al leer el archivo; si no, llegan así al
     catálogo del cliente. Un texto normal no se toca: solo se cambia si al
     deshacer el error sale UTF-8 válido. */
  const CP1252 = { 0x20AC: 0x80, 0x201A: 0x82, 0x0192: 0x83, 0x201E: 0x84, 0x2026: 0x85, 0x2020: 0x86,
    0x2021: 0x87, 0x02C6: 0x88, 0x2030: 0x89, 0x0160: 0x8A, 0x2039: 0x8B, 0x0152: 0x8C, 0x017D: 0x8E,
    0x2018: 0x91, 0x2019: 0x92, 0x201C: 0x93, 0x201D: 0x94, 0x2022: 0x95, 0x2013: 0x96, 0x2014: 0x97,
    0x02DC: 0x98, 0x2122: 0x99, 0x0161: 0x9A, 0x203A: 0x9B, 0x0153: 0x9C, 0x017E: 0x9E, 0x0178: 0x9F };
  const RE_ROTO = /[\u00C2-\u00C5][\u0080-\u00BF\u0152\u0153\u0160\u0161\u0178\u017D\u017E\u0192\u02C6\u02DC\u2013\u2014\u2018-\u201E\u2020-\u2022\u2026\u2030\u2039\u203A\u20AC\u2122]|\u00E2\u20AC/;
  let _utf8 = null;
  function reparaTexto(s) {
    if (typeof s !== 'string' || !RE_ROTO.test(s)) return s;
    if (!_utf8) { try { _utf8 = new TextDecoder('utf-8', { fatal: true }); } catch (e) { return s; } }
    let t = s;
    for (let vuelta = 0; vuelta < 3 && RE_ROTO.test(t); vuelta++) {
      const bytes = [];
      for (const ch of t) {
        const c = ch.codePointAt(0);
        if (c <= 0xFF) bytes.push(c);
        else if (CP1252[c] != null) bytes.push(CP1252[c]);
        else return t;
      }
      try { t = _utf8.decode(new Uint8Array(bytes)); } catch (e) { return t; }
    }
    return t;
  }
  const reparaFilas = (filas) => (filas || []).map((f) => (Array.isArray(f) ? f.map(reparaTexto) : f));

  function reqP(r) { return new Promise((res, rej) => { r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); }); }
  function txDone(t) { return new Promise((res, rej) => { t.oncomplete = () => res(); t.onerror = () => rej(t.error); t.onabort = () => rej(t.error); }); }
  function store(name, mode) { return db.transaction(name, mode || 'readonly').objectStore(name); }

  /* Guardar y esperar a que quede GUARDADO DE VERDAD.

     `reqP` avisa en cuanto la petición sale bien, pero en ese momento la
     transacción todavía no se ha confirmado. Si el navegador cambia de página
     justo ahí —el empleado pone una oferta y toca otro enlace enseguida—,
     IndexedDB aborta la transacción y el cambio se pierde sin decir nada.
     Esperando a `oncomplete` eso no pasa: cuando esto termina, está escrito. */
  async function guardar(nombre, hacer) {
    const st = store(nombre, 'readwrite');
    const r = await reqP(hacer(st));
    await txDone(st.transaction);
    return r;
  }

  function openDB() {
    return new Promise((res, rej) => {
      const req = indexedDB.open(DB_NAME, DB_VER);
      req.onupgradeneeded = (e) => {
        const d = e.target.result;
        if (!d.objectStoreNames.contains(COLS.productos)) d.createObjectStore(COLS.productos, { keyPath: 'item' });
        if (!d.objectStoreNames.contains(COLS.cambios)) d.createObjectStore(COLS.cambios, { keyPath: 'id', autoIncrement: true });
        if (!d.objectStoreNames.contains(COLS.meta)) d.createObjectStore(COLS.meta, { keyPath: 'k' });
        if (!d.objectStoreNames.contains(COLS.imagenes)) d.createObjectStore(COLS.imagenes, { keyPath: 'item' });
      };
      req.onsuccess = (e) => { db = e.target.result; res(); };
      req.onerror = () => rej(req.error);
    });
  }

  async function loadAll() {
    productos = await reqP(store(COLS.productos).getAll());
    cambios = await reqP(store(COLS.cambios).getAll());
    const imgs = await reqP(store(COLS.imagenes).getAll());
    imagenes = new Map(imgs.map((r) => [String(r.item), r.data]));
    imagenesT = new Map(imgs.map((r) => [String(r.item), r.t || 0]));
    imagenesNombre = new Map(imgs.filter((r) => r.nombre).map((r) => [String(r.item), r.nombre]));
    const m = await reqP(store(COLS.meta).get('meta'));
    meta = (m && m.v) ? m.v : { lastUpload: null, count: 0, baselineAt: null };
    metaLeida = true;
    /* Los grupos de equivalentes viven con lo demás del equipo; el sitio
       manda, pero esto deja la pantalla lista sin esperar a la red. */
    if (meta.equivalencias && Array.isArray(meta.equivalencias.grupos)) EQUIV = meta.equivalencias;
    if (meta.combos && Array.isArray(meta.combos.lista)) COMBOS = meta.combos;
    _cargarSeccionesDeMeta();
    reindex();
  }

  /* ------------------- Avisos de cambio (para las vistas) ---------------- */
  function onCambio(fn) { if (typeof fn === 'function') listeners.push(fn); }
  function emitir(tipo, detalle) {
    for (const fn of listeners) { try { fn(tipo, detalle); } catch (e) {} }
    /* Estos dos no cambian datos: no hace falta que otras pestañas recarguen. */
    if (tipo === 'local' || tipo === 'pendientes' || tipo === 'fotos-indice') return;
    // Aviso entre pestañas del mismo navegador (catálogo abierto en otra pestaña)
    try { localStorage.setItem('fsj-inv-ping', JSON.stringify({ tipo, t: Date.now() })); } catch (e) {}
  }
  // Escucha cambios hechos en otra pestaña y recarga los datos.
  if (typeof window !== 'undefined') {
    window.addEventListener('storage', async (e) => {
      if (e.key !== 'fsj-inv-ping' || !db) return;
      await loadAll();
      for (const fn of listeners) { try { fn('externo'); } catch (err) {} }
    });
  }

  function reindex() {
    byItem = new Map();
    byCodigo = new Map();
    for (const p of productos) {
      byItem.set(String(p.item), p);
      if (p.codigo) byCodigo.set(normCod(p.codigo), p);
    }
  }

  /* Guardar `meta` antes de haberlo LEÍDO del disco lo dejaría en blanco: el
     objeto de memoria arranca vacío, y escribirlo así borra de un golpe
     `baselineAt`, la tabla de proveedores y lo que quedara pendiente de
     mandar. Pasaba de verdad: una pantalla que pedía la tabla de proveedores
     antes de arrancar el inventario dejaba la base creyéndose vacía, y al
     abrirla se volvía a cargar encima el archivo publicado —viejo— pisando el
     Excel del mes que se acababa de cargar en otra pantalla.

     Por eso cualquiera que vaya a TOCAR `meta` antes de que arranque el
     inventario llama primero a esto: se lee lo que hay y se sigue desde ahí,
     en vez de desde el objeto vacío. */
  let metaLeida = false;
  let _leyendoMeta = null;
  async function asegurarMeta() {
    if (metaLeida) return;
    if (!_leyendoMeta) {
      _leyendoMeta = (async () => {
        try {
          const m = await reqP(store(COLS.meta).get('meta'));
          if (m && m.v) meta = m.v;
        } catch (e) { /* si no se puede leer, se sigue con lo que hay */ }
        metaLeida = true;
      })();
    }
    await _leyendoMeta;
  }

  async function saveMeta() {
    await asegurarMeta();
    await guardar(COLS.meta, (st) => st.put({ k: 'meta', v: meta }));
  }

  /* ================ ¿EL MISMO PRODUCTO, U OTRO? =========================
     FelTec numera sus productos (el ITEM) y todo lo nuestro —foto, precio,
     código de barras, ficha, destacado— se cuelga de ese número. Si un día el
     reporte trae con el mismo ITEM un producto DISTINTO, ponerle el nombre
     que trae es lo peor que se puede hacer: la foto, el precio y el código se
     quedan con el número, el nombre cambia, y el cliente ve «CARETA P/SOLDAR»
     con la foto y el precio de una llave de paso.

     Por eso, antes de aceptar el nombre que trae el reporte, se compara con
     el que el reporte había traído antes para ese ITEM. Un cambio chico (una
     medida mal escrita, la marca que se añade, otro orden) pasa; un nombre
     que no comparte casi nada se queda esperando a que una persona diga si
     es el mismo producto.                                                  */
  const _VACIAS = new Set(['DE', 'DEL', 'LA', 'EL', 'LOS', 'LAS', 'P', 'PARA', 'CON', 'C',
                           'S', 'SIN', 'Y', 'X', 'EN', 'A', 'AL', 'O']);
  function _palabrasProducto(t) {
    return _sinAcentos(t).toUpperCase().replace(/[^A-Z0-9]+/g, ' ').split(' ')
      .filter((w) => w && !_VACIAS.has(w) && !/^\d+$/.test(w));
  }
  function _mismaPalabra(x, y) {
    return x === y || (x.length >= 3 && y.length >= 3 && (x.startsWith(y) || y.startsWith(x)));
  }
  /* De 0 (nada en común) a 1 (todas las palabras del más corto están en el
     otro). Las cifras sueltas no cuentan: «1/2» y «3/4» no dicen qué es. */
  function parecidoNombres(a, b) {
    const A = _palabrasProducto(a), B = _palabrasProducto(b);
    if (!A.length || !B.length) return _sinAcentos(a).toUpperCase().trim() === _sinAcentos(b).toUpperCase().trim() ? 1 : 0;
    const usadas = new Set();
    let comunes = 0;
    for (const x of A) {
      for (let j = 0; j < B.length; j++) {
        if (!usadas.has(j) && _mismaPalabra(x, B[j])) { usadas.add(j); comunes++; break; }
      }
    }
    return comunes / Math.min(A.length, B.length);
  }
  /* Otro producto: casi nada en común, o distinto lo que es (la primera
     palabra: TUBO no es CODO) y poco más en común. */
  function esOtroProducto(a, b) {
    if (!String(a || '').trim() || !String(b || '').trim()) return false;
    const s = parecidoNombres(a, b);
    if (s < 0.34) return true;
    const pa = _palabrasProducto(a)[0], pb = _palabrasProducto(b)[0];
    return !!(pa && pb && !_mismaPalabra(pa, pb) && s < 0.6);
  }
  /* El nombre con que FelTec conoce el producto: si el nuestro se corrigió a
     mano, se guarda aparte lo que traía el reporte. */
  function nombreDeReporte(p) { return (p && (p.nombreReporte || p.nombre)) || ''; }

  /* ITEM para lo que se crea en el panel. NUNCA un número: los números los
     pone FelTec, y el siguiente número libre de aquí es justo el que FelTec le
     va a dar a su próximo producto. Así se cruzan: lo creado aquí como 19547 y
     lo que FelTec crea después como 19547 acaban siendo uno solo, con la foto
     y el precio de uno y el nombre del otro. Con la «M-» delante no puede
     pasar. Cuando FelTec le dé su número, se vincula desde «Reparar
     productos cruzados». */
  let _provSeq = 0;
  function _itemProvisional() {
    let k;
    do {
      k = 'M-' + Date.now().toString(36).toUpperCase() + (_provSeq++ % 36).toString(36).toUpperCase();
    } while (byItem.has(k));
    return k;
  }
  function esProvisional(item) { return /^M-/i.test(String(item || '')); }

  /* --------------------- Importar Excel (.xlsx) -------------------------- */
  // Mapea encabezados del reporte FelTec a nuestros campos.
  function mapHeader(header) {
    const H = header.map(upper);
    const find = (names) => { for (const n of names) { const i = H.indexOf(n); if (i >= 0) return i; } return -1; };
    const findRe = (re) => H.findIndex((h) => re.test(h));
    return {
      item: find(['ITEM', 'CODIGO ITEM', 'ID']),
      nombre: find(['PRODUCTO', 'DESCRIPCION', 'NOMBRE']),
      categoria: find(['CATEGORIA', 'CATEGORÍA']),
      unidad: find(['UNIDAD MEDIDA', 'UNIDAD', 'UNIDAD DE MEDIDA']),
      existencia: find(['EXISTENCIA', 'STOCK', 'SALDO']),
      precio: find(['C. VENTA', 'PRECIO VENTA', 'PRECIO', 'P. VENTA', 'PVP']),
      costo: find(['C. COMPRA', 'COSTO', 'COSTO UNITARIO', 'P. COMPRA']),
      codigo: findRe(/COD.*BARRA|BARRA|EAN|UPC|COD\. BARRAS|CODIGO DE BARRA/),
    };
  }

  // El reporte trae una fila final "Totales:" que no es un producto.
  function esFilaDeProducto(item) {
    const v = String(item == null ? '' : item).trim();
    if (!v) return false;
    if (/^totales?\s*:?$/i.test(v)) return false;   // fila de totales
    if (!/\d/.test(v)) return false;                // un ITEM siempre lleva dígitos
    return true;
  }

  // file: File (del <input type=file>). Devuelve {count, sinPrecio, cruces}.
  // opciones.mismos: ITEM que una persona confirmó que SÍ son el mismo producto.
  async function importarExcel(file, opciones) {
    const mismos = new Set(((opciones && opciones.mismos) || []).map(String));
    if (typeof XLSX === 'undefined') throw new Error('No se pudo cargar el lector de Excel (XLSX).');
    const buf = await file.arrayBuffer();
    const wb = XLSX.read(new Uint8Array(buf), { type: 'array' });
    const ws = wb.Sheets[wb.SheetNames[0]];
    const rows = reparaFilas(XLSX.utils.sheet_to_json(ws, { header: 1, raw: true, blankrows: false }));
    if (!rows.length) throw new Error('El archivo está vacío.');
    const col = mapHeader(rows[0]);
    if (col.item < 0 || col.nombre < 0) {
      throw new Error('No se encontraron las columnas ITEM y PRODUCTO en el archivo.');
    }

    /* Se conserva todo lo que se hizo a mano y el archivo no sabe: códigos de
       barra, destacados, costos, marcas, y los productos dados de baja. */
    const prevCod = new Map(), prevDest = new Set(), prevToc = new Map();
    const prev = new Map();
    for (const p of productos) {
      prev.set(String(p.item), p);
      if (p.codigo) prevCod.set(String(p.item), p.codigo);
      if (p.destacado) prevDest.add(String(p.item));
      if (p.tocadoEn) prevToc.set(String(p.item), p.tocadoEn);
    }

    /* Precios que un empleado corrigió DESPUÉS de la última carga de archivo.
       Esos ganan sobre lo que traiga el Excel: el que los escribió sabía algo
       que el sistema todavía no. */
    const desde = Date.parse(meta.lastUpload || '') || 0;
    const editadoAMano = new Set();
    for (const c of cambios) {
      const t = Date.parse(c.fecha || '') || 0;
      const origen = String(c.origen || '');
      if (t > desde && origen !== 'archivo') editadoAMano.add(String(c.item));
    }
    let conservados = 0;

    /* Antes de reescribir la base entera, una copia de cómo estaba. */
    await _respaldoLocal('antes de cargar el Excel (' + (file && file.name || '') + ')');

    const st = store(COLS.productos, 'readwrite');
    st.clear();
    let count = 0, sinPrecio = 0, bajasSinPrecio = 0;
    const cruces = [], vistos = new Set();
    for (let r = 1; r < rows.length; r++) {
      const row = rows[r];
      if (!row || !esFilaDeProducto(row[col.item])) continue;
      const item = String(row[col.item]).trim();
      vistos.add(item);
      const nombreFila = String(row[col.nombre] == null ? '' : row[col.nombre]).trim();
      /* El reporte trae OTRO producto con este ITEM: lo nuestro se queda
         como estaba, entero, y se avisa. Se resuelve en «Reparar productos
         cruzados». */
      const previo = prev.get(item);
      if (previo && !mismos.has(item) && esOtroProducto(nombreDeReporte(previo), nombreFila)) {
        st.put(previo);
        cruces.push({ item, nuestro: previo.nombre, reporte: nombreFila });
        count++;
        continue;
      }
      let codigo = '';
      if (col.codigo >= 0 && row[col.codigo] != null && String(row[col.codigo]).trim() !== '') codigo = String(row[col.codigo]).trim();
      else if (prevCod.has(item)) codigo = prevCod.get(item);
      const ant = prev.get(item);
      let precio = numOf(row[col.precio]);
      /* El C. VENTA que es el costo + IVA no es precio de venta: se queda el
         nuestro, o sin precio si no había. */
      if (col.costo >= 0 && sospechaDePrecio(precio, row[col.costo])) precio = ant ? numOf(ant.precio) : 0;
      if (ant && editadoAMano.has(item) && numOf(ant.precio) !== precio) {
        precio = numOf(ant.precio);      // gana el precio corregido por el empleado
        conservados++;
      }
      if (precio <= 0) sinPrecio++;
      /* Sin precio de venta no se puede vender: queda de baja hasta que alguien
         le ponga precio. Si una persona lo reactivó a mano, se respeta. */
      const bajaPorPrecio = precio <= 0 && !(ant && ant.activoManual);
      if (bajaPorPrecio) bajasSinPrecio++;
      /* Lo que se corrigió a mano en la ficha manda sobre el archivo, y lo
         que el archivo no trae (especificaciones, presentaciones…) se
         conserva: el Object.assign de abajo parte de lo que ya había. */
      const fijados = ant ? fijadosDe(ant) : [];
      const delArchivo = (k, v) => (ant && fijados.indexOf(k) >= 0 && ant[k]) ? ant[k] : v;
      const nuevoP = Object.assign({}, ant || {}, {
        item,
        nombre: delArchivo('nombre', nombreFila),
        categoria: delArchivo('categoria', col.categoria >= 0 ? String(row[col.categoria] || '').trim() : ''),
        unidad: delArchivo('unidad', col.unidad >= 0 ? String(row[col.unidad] || '').trim() : ''),
        existencia: numOf(row[col.existencia]),
        precio,
        codigo,
        bajaMotivo: bajaPorPrecio ? 'sin-precio' : (ant ? (ant.bajaMotivo || '') : ''),
        activoManual: ant ? !!ant.activoManual : false,
        costo: col.costo >= 0 ? numOf(row[col.costo]) : (ant ? numOf(ant.costo) : 0),
        marca: ant ? String(ant.marca || '') : '',
        promoAntes: ant ? numOf(ant.promoAntes) : 0,
        promoHasta: ant ? String(ant.promoHasta || '') : '',
        destacado: prevDest.has(item),
        activo: bajaPorPrecio ? false : (ant ? ant.activo !== false : true),
        tocadoEn: prevToc.get(item) || 0,
      });
      /* Si el nombre es nuestro (corregido a mano), se apunta cómo lo llama
         FelTec: es con eso con lo que se compara la próxima vez. */
      if (nuevoP.nombre !== nombreFila) nuevoP.nombreReporte = nombreFila; else delete nuevoP.nombreReporte;
      st.put(nuevoP);
      count++;
    }
    /* Lo que el archivo no trae NO se borra: lo creado en el panel, los
       dados de baja… Antes desaparecía todo lo que no viniera en el Excel,
       con sus fotos y sus precios colgando de un ITEM que ya no existía. */
    for (const [item, p] of prev) {
      if (vistos.has(item)) continue;
      st.put(p);
      count++;
    }
    await txDone(st.transaction);
    meta.lastUpload = new Date().toISOString();
    meta.baselineAt = meta.lastUpload;   // marca la versión de datos cargada
    meta.count = count;
    await saveMeta();
    await loadAll();
    emitir('import', { cruces: cruces.length });
    return { count, sinPrecio, preciosConservados: conservados, bajasSinPrecio, cruces };
  }

  /* ======================================================================
     REVISIÓN DE DISCREPANCIAS
     analizarArchivo() lee el Excel y compara SIN aplicar nada; devuelve las
     diferencias para que el empleado elija cuáles aplicar.
     ====================================================================== */
  /* El C. VENTA del reporte que en realidad es el COSTO + 13 % de IVA (FelTec
     lo trae así en cientos de productos), o que queda debajo del costo: no es
     un precio de venta. Cruzado con las facturas de nov–dic 2026, los
     productos así se cobran en caja a casi el doble. Si se aplicara, el
     cliente vería el producto al costo. Devuelve '' si el precio es normal. */
  function sospechaDePrecio(precio, costo) {
    precio = numOf(precio); costo = numOf(costo);
    if (!(precio > 0) || !(costo > 0)) return '';
    if (Math.abs(precio - costo * 1.13) <= Math.max(costo * 1.13 * 0.011, 0.01)) return 'costo';
    if (precio < costo) return 'bajo';
    return '';
  }

  async function analizarArchivo(file) {
    if (typeof XLSX === 'undefined') throw new Error('No se pudo cargar el lector de Excel (XLSX).');
    const buf = await file.arrayBuffer();
    const wb = XLSX.read(new Uint8Array(buf), { type: 'array' });
    const ws = wb.Sheets[wb.SheetNames[0]];
    const rows = reparaFilas(XLSX.utils.sheet_to_json(ws, { header: 1, raw: true, blankrows: false }));
    if (!rows.length) throw new Error('El archivo está vacío.');
    const col = mapHeader(rows[0]);
    if (col.item < 0 || col.nombre < 0) throw new Error('No se encontraron las columnas ITEM y PRODUCTO en el archivo.');

    const filas = [];
    for (let r = 1; r < rows.length; r++) {
      const row = rows[r];
      if (!row || !esFilaDeProducto(row[col.item])) continue;
      filas.push({
        item: String(row[col.item]).trim(),
        nombre: String(row[col.nombre] == null ? '' : row[col.nombre]).trim(),
        categoria: col.categoria >= 0 ? String(row[col.categoria] || '').trim() : '',
        unidad: col.unidad >= 0 ? String(row[col.unidad] || '').trim() : '',
        existencia: numOf(row[col.existencia]),
        precio: numOf(row[col.precio]),
        codigo: col.codigo >= 0 ? String(row[col.codigo] || '').trim() : '',
        /* Solo para reconocer el precio que es el costo + IVA: el costo no
           se guarda desde aquí ni se comparte. */
        costo: col.costo >= 0 ? numOf(row[col.costo]) : 0,
      });
    }

    const enArchivo = new Set(filas.map((f) => f.item));
    const nuevos = [], precios = [], iguales = [], cruces = [];
    for (const f of filas) {
      const actual = byItem.get(f.item);
      const sospecha = sospechaDePrecio(f.precio, f.costo);
      if (!actual) {
        /* Nuevo con el costo + IVA por precio: entra SIN precio (de baja)
           hasta que alguien le ponga el de verdad. */
        if (sospecha) { f.sospecha = sospecha; f.precioArchivo = f.precio; f.precio = 0; }
        nuevos.push(f); continue;
      }
      /* Con este ITEM el reporte trae OTRO producto. Ni su nombre ni su
         precio son de lo nuestro: no se ofrecen, se enseñan aparte. */
      if (esOtroProducto(nombreDeReporte(actual), f.nombre)) {
        cruces.push({ item: f.item, nuestro: actual.nombre, reporte: f.nombre,
                      foto: tieneImagen(f.item), precio: numOf(actual.precio), fila: f });
        continue;
      }
      if (f.precio > 0 && Math.abs(f.precio - numOf(actual.precio)) >= 0.005) {
        precios.push({
          item: f.item, nombre: actual.nombre || f.nombre,
          actual: numOf(actual.precio), nuevo: f.precio, fila: f,
          costo: f.costo, sospecha: sospecha,
        });
      } else iguales.push(f.item);
    }
    /* Lo que se creó aquí con número provisional (M-…, por ejemplo desde un
       listado) y ahora llega de FelTec con su ITEM: se une a él, para no
       tener el producto dos veces. Se reconoce por el código de barras o,
       si el reporte no lo trae, por el nombre. */
    const provisionales = productos.filter((p) => esProvisional(p.item) && p.bajaMotivo !== 'vinculado');
    if (provisionales.length && nuevos.length) {
      const provPorBase = new Map();
      for (const p of provisionales) {
        const b = _base(p.nombre);
        if (!provPorBase.has(b)) provPorBase.set(b, []);
        provPorBase.get(b).push(p);
      }
      const usados = new Set();
      for (const f of nuevos) {
        let p = f.codigo ? byCodigo.get(normCod(f.codigo)) : null;
        if (p && (!esProvisional(p.item) || p.bajaMotivo === 'vinculado')) p = null;
        if (!p) { const l = provPorBase.get(_base(f.nombre)) || []; if (l.length === 1) p = l[0]; }
        if (p && !usados.has(String(p.item))) {
          usados.add(String(p.item));
          f.provisional = String(p.item);
          f.provisionalNombre = p.nombre;
        }
      }
    }
    // Productos que están en el sistema pero ya no vienen en el archivo
    const faltantes = productos.filter((p) => !enArchivo.has(String(p.item)) && !esProvisional(p.item))
      .map((p) => ({ item: p.item, nombre: p.nombre, precio: numOf(p.precio) }));

    return { filas, nuevos, precios, faltantes, cruces, sinCambio: iguales.length, total: filas.length };
  }

  /* Aplica el análisis con la selección del empleado.
     sel = { precios: Set/array de items a actualizar,
             nuevos: Set/array de items a agregar,
             quitarFaltantes: bool, empleado: string }                       */
  async function aplicarAnalisis(analisis, sel) {
    sel = sel || {};
    const okPrecio = new Set((sel.precios || []).map(String));
    const okNuevo = new Set((sel.nuevos || []).map(String));
    /* ITEM que una persona confirmó que SÍ son el mismo producto aunque el
       nombre cambie mucho. Los demás cruces no se tocan. */
    const mismos = new Set((sel.mismos || []).map(String));
    const empleado = sel.empleado || '';
    const enArchivo = new Map(analisis.filas.map((f) => [f.item, f]));
    const cruces = [];

    await _respaldoLocal('antes de aplicar el Excel');

    const st = store(COLS.productos, 'readwrite');
    const nuevosCambios = [];
    let actualizados = 0, agregados = 0, quitados = 0;
    const reactivados = new Set(), quitadosAhora = new Set();
    // ITEM que el empleado marcó para dar de baja (se calcula una sola vez)
    const marcadosBaja = sel.quitar ? new Set(sel.quitar.map(String)) : null;

    for (const p of productos) {
      const item = String(p.item);
      const f = enArchivo.get(item);
      if (!f) {
        /* Los que ya no vienen en el archivo NO se borran: se dan de baja.
           Así conservan foto, código de barras e historial de precios, y se
           pueden reactivar. `quitar` trae los ITEM que el empleado marcó. */
        if (sel.quitarFaltantes || (marcadosBaja && marcadosBaja.has(item))) {
          if (p.activo !== false) {
            p.activo = false; p.tocadoEn = Date.now();
            st.put(p); quitados++;
            quitadosAhora.add(item);
          }
        }
        continue;
      }
      /* Del reporte se toma lo que el reporte sabe (nombre, categoría,
         unidad, existencia) y TODO lo demás se conserva: marca, costo,
         especificaciones, presentaciones, oferta, si está de baja…
         Antes el producto se reescribía solo con esos pocos datos, y cada
         carga del Excel borraba en este equipo la marca, el costo, la ficha y
         las bajas; al guardar la base, se borraban para todos. Y lo que se
         corrigió a mano en la ficha manda sobre el reporte. */
      /* El reporte trae OTRO producto con este ITEM: no se toca nada de lo
         nuestro (ni nombre, ni existencia, ni nada). */
      if (!mismos.has(item) && esOtroProducto(nombreDeReporte(p), f.nombre)) {
        cruces.push({ item, nuestro: p.nombre, reporte: f.nombre });
        continue;
      }
      const fijados = fijadosDe(p);
      const delReporte = (k) => (fijados.indexOf(k) < 0 && f[k]) ? f[k] : p[k];
      const actualizado = Object.assign({}, p, {
        item,
        nombre: delReporte('nombre'),
        categoria: delReporte('categoria'),
        unidad: delReporte('unidad'),
        existencia: f.existencia,
        precio: numOf(p.precio),
        codigo: p.codigo || f.codigo || '',
        destacado: !!p.destacado,
        tocadoEn: p.tocadoEn || 0,
      });
      if (f.nombre && actualizado.nombre !== f.nombre) actualizado.nombreReporte = f.nombre;
      else delete actualizado.nombreReporte;
      // El precio solo si el empleado lo aprobó
      if (okPrecio.has(item) && f.precio > 0) {
        const anterior = numOf(p.precio);
        if (Math.abs(f.precio - anterior) >= 0.005) {
          actualizado.precio = f.precio;
          nuevosCambios.push({ item, nombre: actualizado.nombre, anterior, nuevo: f.precio, fecha: new Date().toISOString(), empleado, origen: 'archivo' });
          actualizados++;
          /* Estaba de baja solo por no tener precio: con precio, vuelve. */
          if (actualizado.activo === false && actualizado.bajaMotivo === 'sin-precio') {
            actualizado.activo = true;
            actualizado.bajaMotivo = '';
            reactivados.add(item);
          }
        }
      }
      st.put(actualizado);
    }
    const fichaNueva = (f) => {
      /* Sin precio no se puede vender: entra de baja hasta que lo tenga,
         igual que en la carga completa. */
      const conPrecio = numOf(f.precio) > 0;
      return {
        item: f.item, nombre: f.nombre, categoria: f.categoria, unidad: f.unidad,
        existencia: f.existencia, precio: f.precio, codigo: f.codigo || '', destacado: false,
        activo: conPrecio, bajaMotivo: conPrecio ? '' : 'sin-precio',
        tocadoEn: Date.now(),
      };
    };
    const aVincular = [];
    for (const f of analisis.nuevos) {
      if (!okNuevo.has(f.item)) continue;
      /* Ya está creado aquí con número provisional: se une más abajo. */
      if (f.provisional && byItem.get(f.provisional) && !byItem.has(f.item)) { aVincular.push(f); continue; }
      st.put(fichaNueva(f));
      agregados++;
    }
    await txDone(st.transaction);

    if (nuevosCambios.length) {
      const stc = store(COLS.cambios, 'readwrite');
      for (const c of nuevosCambios) stc.add(c);
      await txDone(stc.transaction);
    }
    meta.lastUpload = new Date().toISOString();
    meta.baselineAt = meta.lastUpload;
    await saveMeta();
    await loadAll();
    emitir('import');

    /* Los provisionales que FelTec ya trae con su ITEM: foto, precio, código
       y ficha pasan a ese ITEM, y el provisional queda de baja («vinculado»).
       Si no se puede (sin conexión para mover la foto…), se da de alta como
       siempre y se puede vincular luego en «Reparar productos cruzados». */
    let vinculados = 0;
    const noVinculados = [];
    for (const f of aVincular) {
      try {
        await moverProducto(f.provisional, { a: f.item, retirar: true, filaDestino: f });
        const d = byItem.get(String(f.item));
        /* Si nadie le había puesto precio y FelTec trae uno, vale el de FelTec. */
        if (d && !(numOf(d.precio) > 0) && numOf(f.precio) > 0) {
          d.precio = numOf(f.precio);
          if (d.bajaMotivo === 'sin-precio') { d.activo = true; d.bajaMotivo = ''; }
          const st2 = store(COLS.productos, 'readwrite'); st2.put(d); await txDone(st2.transaction);
          _empujar([_fichaPublica(d)]);
        }
        vinculados++;
        okNuevo.delete(f.item);        // ya se compartió al moverlo
      } catch (e) {
        noVinculados.push(f);
      }
    }
    if (noVinculados.length) {
      const st3 = store(COLS.productos, 'readwrite');
      for (const f of noVinculados) { st3.put(fichaNueva(f)); agregados++; }
      await txDone(st3.transaction);
      await loadAll();
    }

    /* Lo que el empleado revisó y aceptó se comparte con los demás equipos.
       Si fueran miles (el Excel mensual completo), no: ese es el momento de
       publicar el inventario al sitio, que es más barato que mandar miles de
       cambios sueltos. La pantalla lo dice. */
    const paraCompartir = [];
    for (const c of nuevosCambios) {
      const p = byItem.get(String(c.item));
      if (!p) continue;
      /* El que vuelve al catálogo viaja con su ficha entera: el cliente no
         lo tiene y con solo el precio no lo podría crear. */
      if (reactivados.has(String(p.item))) paraCompartir.push(Object.assign(_fichaPublica(p), { bajaMotivo: '' }));
      else paraCompartir.push({ item: p.item, precio: numOf(p.precio) });
    }
    for (const it of okNuevo) {
      const p = byItem.get(String(it));
      if (!p) continue;
      if (p.activo !== false) paraCompartir.push(_fichaPublica(p));
      else paraCompartir.push({ item: p.item, alta: true, nombre: p.nombre, categoria: p.categoria,
        unidad: p.unidad, existencia: p.existencia, precio: numOf(p.precio),
        codigo: p.codigo || '', activo: false, bajaMotivo: 'sin-precio' });
    }
    for (const p of productos) {
      /* Los que se dieron de baja con esta carga también tienen que
         desaparecer para el cliente, no solo en este equipo. */
      if (p.activo === false && quitadosAhora.has(String(p.item))) {
        paraCompartir.push({ item: p.item, activo: false });
      }
    }
    if (paraCompartir.length) _empujar(paraCompartir);

    let altasSinPrecio = 0;
    for (const f of analisis.nuevos) if (okNuevo.has(f.item) && !(numOf(f.precio) > 0)) altasSinPrecio++;
    return { actualizados, agregados, quitados, cruces, altasSinPrecio, vinculados,
             noVinculados: noVinculados.length,
             compartidos: paraCompartir.length <= INV_MAX_DE_GOLPE ? paraCompartir.length : 0 };
  }

  /* ------------------- Cargar base publicada (JSON) ----------------------
     `op.parcial` es para la base del CLIENTE, que solo trae lo que se enseña:
     faltan los ~4.900 dados de baja. En el equipo de un empleado el catálogo y
     el panel comparten la misma base local, así que abrir el catálogo NO puede
     llevarse por delante lo que el panel necesita. Con `parcial` lo que no
     viene se queda como está, en vez de borrarse.                           */
  async function importarBaseline(data, op) {
    if (!data || !Array.isArray(data.productos)) return 0;
    const parcial = !!(op && op.parcial);

    /* Lo que este equipo ya tenía. Cargar la base publicada NO puede borrar el
       trabajo hecho aquí: códigos de barra asignados, destacados, si el
       producto está dado de baja, y sobre todo los PRECIOS que alguien
       corrigió a mano y todavía no se han publicado. */
    const previo = new Map();
    for (const p of productos) previo.set(String(p.item), p);

    /* Un precio se considera "editado aquí" si hay un cambio registrado en el
       historial posterior a la fecha de la base que llega. Ese gana. */
    const baseAt = Date.parse(data.generatedAt || '') || 0;
    const editadoAqui = new Set();
    for (const c of cambios) {
      const t = Date.parse(c.fecha || '') || 0;
      if (t > baseAt) editadoAqui.add(String(c.item));
    }

    /* La base de aquí se va a reemplazar: antes, una copia. También cuando
       en el equipo de un empleado (base completa) se abre el catálogo, que
       trae nombres nuevos. En el teléfono de un cliente (solo tiene la lista
       del catálogo) no hace falta. */
    if (productos.length && !(op && op.sinRespaldo) && (!parcial || !meta.baselineParcial)) {
      await _respaldoLocal(parcial ? 'antes de abrir el catálogo con datos nuevos' : 'antes de bajar la base del sitio');
    }

    const st = store(COLS.productos, 'readwrite');
    if (!parcial) st.clear();
    let count = 0, preciosConservados = 0, fichasConservadas = 0;
    for (const p of data.productos) {
      const item = String(p.item).trim();
      const ant = previo.get(item);
      let precio = numOf(p.precio);
      if (ant && editadoAqui.has(item) && numOf(ant.precio) !== precio) {
        precio = numOf(ant.precio);          // gana el precio corregido aquí
        preciosConservados++;
      }

      /* Lo que alguien corrigió a mano en la ficha manda sobre lo que trae el
         reporte. Si no, el reporte volvería a poner el nombre mal cada vez que
         se carga, y la corrección duraría hasta la siguiente carga —que es
         justo cuando hace falta que aguante—. La diferencia no se pierde: se
         enseña en el análisis para poder decidir quién tiene razón. */
      const fijados = ant ? fijadosDe(ant) : [];
      const manda = (k, delReporte) => {
        if (fijados.indexOf(k) >= 0 && ant && String(ant[k] || '') !== String(delReporte || '')) {
          fichasConservadas++;
          return String(ant[k] || '');
        }
        return delReporte;
      };

      st.put({
        item,
        nombre: manda('nombre', String(p.nombre || '').trim()),
        categoria: manda('categoria', String(p.categoria || '').trim()),
        unidad: manda('unidad', String(p.unidad || '').trim()),
        existencia: numOf(p.existencia),
        precio: precio,
        costo: numOf(p.costo) || (ant ? numOf(ant.costo) : 0),
        marca: manda('marca', String(p.marca || '').trim() || (ant ? String(ant.marca || '') : '')),
        /* `especificaciones` no viene del reporte: es nuestro y se conserva
           siempre, o se perderia en cada carga. */
        especificaciones: p.especificaciones !== undefined
          ? String(p.especificaciones || '').trim()
          : (ant ? String(ant.especificaciones || '') : ''),
        fichaFijada: p.fichaFijada !== undefined
          ? String(p.fichaFijada || '')
          : (ant ? String(ant.fichaFijada || '') : ''),
        /* Las presentaciones tampoco vienen del reporte: se conservan o se
           perderian en cada carga del Excel. */
        presentaciones: p.presentaciones !== undefined
          ? String(p.presentaciones || '')
          : (ant ? String(ant.presentaciones || '') : ''),
        // el código de barras del archivo manda; si no trae, se conserva el de aquí
        codigo: p.codigo ? String(p.codigo).trim() : (ant && ant.codigo ? ant.codigo : ''),
        destacado: p.destacado !== undefined ? !!p.destacado : !!(ant && ant.destacado),
        activo: p.activo !== undefined ? !!p.activo
                : (numOf(precio) <= 0 && !(ant && ant.activoManual) ? false
                   : (ant ? ant.activo !== false : true)),
        bajaMotivo: p.bajaMotivo !== undefined ? String(p.bajaMotivo || '')
                    : (numOf(precio) <= 0 ? 'sin-precio' : (ant ? String(ant.bajaMotivo || '') : '')),
        activoManual: p.activoManual !== undefined ? !!p.activoManual : !!(ant && ant.activoManual),
        promoAntes: p.promoAntes !== undefined ? numOf(p.promoAntes) : (ant ? numOf(ant.promoAntes) : 0),
        promoHasta: p.promoHasta !== undefined ? String(p.promoHasta || '') : (ant ? String(ant.promoHasta || '') : ''),
        tocadoEn: Number(p.tocadoEn) || (ant ? Number(ant.tocadoEn) || 0 : 0),
        /* Lo que ya se imprimió aquí no se pierde por cargar una base nueva:
           si la que llega no lo trae, se conserva lo de este equipo. */
        etiquetaEn: Number(p.etiquetaEn) || (ant ? Number(ant.etiquetaEn) || 0 : 0),
        etiquetaPrecio: Number(p.etiquetaPrecio) || (ant ? Number(ant.etiquetaPrecio) || 0 : 0),
        nombreReporte: p.nombreReporte !== undefined ? String(p.nombreReporte || '')
                       : (ant ? String(ant.nombreReporte || '') : ''),
        origen: p.origen !== undefined ? String(p.origen || '') : (ant ? String(ant.origen || '') : ''),
      });
      count++;
    }
    await txDone(st.transaction);
    if (preciosConservados) {
      try { console.info('[Inventario] se conservaron ' + preciosConservados + ' precio(s) editados en este equipo'); } catch (e) {}
    }
    meta.lastUpload = data.generatedAt || new Date().toISOString();
    meta.baselineAt = data.generatedAt || null;
    /* Si lo que se cargó fue la base del cliente, este equipo NO tiene la base
       completa aunque la fecha diga que está al día. El panel lo mira para
       volver a pedir la entera en vez de creerse actualizado. */
    meta.baselineParcial = parcial;
    meta.count = count;
    await saveMeta();
    await loadAll();
    return count;
  }

  /* ----------------------------- Búsqueda -------------------------------- */
  /* ================== CÓMO SE BUSCA (una sola regla) ====================
     Una palabra coincide si aparece al PRINCIPIO de alguna palabra del
     texto, no metida en cualquier parte.

     Con la regla de antes —«que esté contenido»— buscar la marca LANCO
     sacaba los cientos de artículos con BLANCO en el nombre, y buscar una
     tuerca «M6» sacaba todo lo que llevara un 6 pegado a algo. Se ignoran
     los acentos, así que «cañeria» encuentra «CAÑERÍA».                  */
  function palabrasDe(q) {
    return _sinAcentos(String(q || '').toLowerCase()).split(/\s+/).filter(Boolean);
  }

  function _empiezaPalabra(texto, t) {
    let i = texto.indexOf(t);
    while (i >= 0) {
      if (i === 0 || !/[a-z0-9]/.test(texto.charAt(i - 1))) return true;
      i = texto.indexOf(t, i + 1);
    }
    return false;
  }

  /* `texto` puede venir con acentos y mayúsculas: se normaliza aquí. */
  function coincideTexto(texto, palabras) {
    if (!palabras || !palabras.length) return true;
    const t = _sinAcentos(String(texto || '').toLowerCase());
    for (const p of palabras) if (!_empiezaPalabra(t, p)) return false;
    return true;
  }

  function buscar(q, limite) {
    q = String(q || '').trim();
    if (q.length < 2) return [];
    const lim = limite || 12;
    const ql = q.toLowerCase();
    const res = [];
    const seen = new Set();
    const add = (p) => { if (p && !seen.has(p.item)) { seen.add(p.item); res.push(p); } };
    // coincidencia exacta por código o ITEM primero
    add(byCodigo.get(normCod(q)));
    add(byItem.get(q));
    /* Todas las palabras tienen que aparecer, pero al PRINCIPIO de alguna
       palabra del nombre, no en cualquier parte.

       Antes bastaba con que la letras estuvieran metidas en medio, y eso
       hacía que buscar la marca «LANCO» sacara los cientos de artículos que
       llevan «BLANCO» en el nombre. Con inicio de palabra, LANCO trae LANCO
       y BLANCO trae BLANCO. Se ignoran los acentos: «cañeria» encuentra
       «CAÑERÍA».                                                          */
    const toks = palabrasDe(ql);
    const sueltos = [];          // los que solo coinciden metidos en medio
    for (const p of productos) {
      if (seen.has(p.item)) continue;
      const nom = _sinAcentos(p.nombre.toLowerCase());
      const cod = (p.codigo || '').toLowerCase();
      if (String(p.item) === q || (cod && cod.includes(ql))) { add(p); continue; }
      if (coincideTexto(nom, toks)) { if (res.length < lim) add(p); }
      else if (sueltos.length < lim && toks.every((t) => nom.includes(t))) sueltos.push(p);
      if (res.length >= lim) break;
    }
    /* Si por inicio de palabra no salió nada, se aflojan las reglas antes que
       decirle a alguien que su producto no existe. */
    if (!res.length) for (const p of sueltos) add(p);
    return res.slice(0, lim);
  }

  // Busca por código de barras asignado y, si no hay, por ITEM (código por defecto).
  function porCodigo(cod) { const c = normCod(cod); return byCodigo.get(c) || byItem.get(c) || null; }
  function porItem(item) { return byItem.get(String(item)) || null; }
  // Código que se imprime en la viñeta: el asignado, o el ITEM por defecto.
  function codigoEfectivo(prod) { return (prod && prod.codigo) ? prod.codigo : (prod ? String(prod.item) : ''); }

  /* ---------------- Asignar código / actualizar precio ------------------- */
  async function asignarCodigo(item, codigo) {
    const p = byItem.get(String(item));
    if (!p) return false;
    const nuevo = normCod(codigo);
    if (p.codigo === nuevo) return true;
    // libera el índice del código anterior si otro producto no lo usa
    if (p.codigo && byCodigo.get(p.codigo) === p) byCodigo.delete(p.codigo);
    p.codigo = nuevo;
    await guardar(COLS.productos, (st) => st.put(p));
    if (nuevo) byCodigo.set(nuevo, p);
    return true;
  }

  // Registra un cambio de precio (si difiere) y actualiza el precio local.
  async function actualizarPrecio(item, nuevoPrecio, empleado, origen) {
    const p = byItem.get(String(item));
    if (!p) return false;
    const anterior = numOf(p.precio);
    const nuevo = numOf(nuevoPrecio);
    if (nuevo <= 0 || Math.abs(nuevo - anterior) < 0.0001) return false;
    p.precio = nuevo;
    p.tocadoEn = Date.now();
    await guardar(COLS.productos, (st) => st.put(p));
    const entry = {
      item: p.item, nombre: p.nombre, anterior, nuevo,
      fecha: new Date().toISOString(), empleado: empleado || '', origen: origen || 'viñetas',
    };
    await guardar(COLS.cambios, (st) => st.add(entry));
    cambios.push(entry);
    _editado(p);
    emitir('precio', { item: p.item, nuevo });
    await _revisarBajaPorPrecio(p.item);   // con precio, vuelve al catálogo
    /* Se comparte con los demás equipos. Si no se puede, queda en cola: el
       precio ya está guardado aquí, no se pierde. */
    if (origen !== 'archivo') _empujar([{ item: p.item, precio: nuevo }]);
    return true;
  }

  /* --------------------------- Fotos de producto -------------------------
     La foto se reduce y se comprime hasta pesar poco (el catálogo la muestra
     a ~250px, así que no hace falta más). Se aceptan los formatos que el
     navegador sepa decodificar; los que no (p. ej. HEIC de iPhone) se avisan
     con un mensaje claro en vez de fallar en silencio.
     ---------------------------------------------------------------------- */
  const IMG_MAX_LADO = 640;      // lado máximo en píxeles
  const IMG_OBJETIVO = 90 * 1024; // objetivo de peso por foto (~90 KB)

  // Decodifica el archivo con el mejor método disponible.
  function _decodificar(file) {
    // createImageBitmap acepta más formatos y no infla el archivo a base64.
    if (typeof createImageBitmap === 'function') {
      return createImageBitmap(file).catch(() => _decodificarConImg(file));
    }
    return _decodificarConImg(file);
  }
  function _decodificarConImg(file) {
    return new Promise((res, rej) => {
      const url = URL.createObjectURL(file);
      const img = new Image();
      img.onload = () => { URL.revokeObjectURL(url); res(img); };
      img.onerror = () => {
        URL.revokeObjectURL(url);
        const ext = (file.name || '').split('.').pop().toLowerCase();
        if (['heic', 'heif'].indexOf(ext) >= 0) {
          rej(new Error('“' + file.name + '” está en formato HEIC (iPhone) y el navegador no puede abrirlo. ' +
            'En el iPhone: Ajustes → Cámara → Formatos → “Más compatible”, o comparte la foto como JPG.'));
        } else {
          rej(new Error('“' + (file.name || 'el archivo') + '” no se pudo abrir como imagen. Usa JPG, PNG o WEBP.'));
        }
      };
      img.src = url;
    });
  }

  async function _procesarImagen(file) {
    if (file && file.size === 0) throw new Error('“' + (file.name || 'el archivo') + '” está vacío.');
    const src = await _decodificar(file);
    const iw = src.width || src.naturalWidth, ih = src.height || src.naturalHeight;
    if (!iw || !ih) throw new Error('No se pudieron leer las dimensiones de la imagen.');

    let w = iw, h = ih;
    if (w > IMG_MAX_LADO || h > IMG_MAX_LADO) {
      const s = Math.min(IMG_MAX_LADO / w, IMG_MAX_LADO / h);
      w = Math.max(1, Math.round(w * s)); h = Math.max(1, Math.round(h * s));
    }
    const c = document.createElement('canvas');
    c.width = w; c.height = h;
    const ctx = c.getContext('2d');
    ctx.fillStyle = '#ffffff'; ctx.fillRect(0, 0, w, h);
    ctx.drawImage(src, 0, 0, w, h);
    if (src.close) src.close();

    // Baja la calidad por pasos hasta acercarse al peso objetivo.
    let q = 0.78, data = c.toDataURL('image/jpeg', q);
    while (data.length * 0.75 > IMG_OBJETIVO && q > 0.42) {
      q -= 0.1;
      data = c.toDataURL('image/jpeg', q);
    }
    if (!data || data.indexOf('data:image') !== 0) throw new Error('No se pudo convertir la imagen.');
    return data;
  }

  async function guardarImagen(item, file) {
    const key = String(item);
    if (!byItem.get(key)) throw new Error('El producto ya no está en el inventario (ITEM ' + key + ').');
    const data = await _procesarImagen(file);
    try {
      const prodFoto = byItem.get(key);
      await guardar(COLS.imagenes, (st) => st.put({ item: key, data, t: Date.now(), nombre: prodFoto ? prodFoto.nombre : '' }));
    } catch (e) {
      if (e && /quota/i.test(e.name + ' ' + e.message)) {
        throw new Error('Ya no hay espacio en este navegador para más fotos. Publica las fotos al sitio y luego borra las que no necesites.');
      }
      throw new Error('No se pudo guardar la foto: ' + (e && e.message ? e.message : 'error de almacenamiento'));
    }
    // Verifica que quedó realmente guardada (no confiar solo en el put).
    const check = await reqP(store(COLS.imagenes).get(key));
    if (!check || !check.data) throw new Error('La foto no quedó guardada. Intenta de nuevo.');
    imagenes.set(key, check.data);
    imagenesT.set(key, Date.now());
    tocar(key);
    // Sube al servidor para que se vea en todos los dispositivos (si está activo)
    const subida = await _subirFotoServidor(key, check.data);
    emitir('imagen', { item: key, servidor: subida });
    return { ok: true, servidor: subida };
  }


  /* ====================== HOJA DE CONTEO (códigos de barra) ==================
     El reporte de FelTec trae el ITEM pero no el código de barras; la hoja de
     conteo trae el código pero no el ITEM. El puente es el nombre: el conteo
     escribe el mismo nombre del reporte MÁS la marca entre paréntesis al final.
     Quitando ese sufijo casan el 98.9% de los productos; para el resto se usa
     el número de modelo que ambos sistemas escriben dentro del nombre, y el
     costo para desempatar cuando hay varios candidatos.
     ========================================================================= */
  function _sinAcentos(t) {
    t = String(t == null ? '' : t);
    try { t = t.normalize('NFD').replace(/[\u0300-\u036f]/g, ''); } catch (e) {}
    return t;
  }
  // nombre comparable: sin la marca final entre paréntesis
  function _base(nombre) {
    let t = _sinAcentos(nombre).toUpperCase();
    t = t.replace(/\([^)]*\)\s*$/, '');
    return t.replace(/\s+/g, ' ').trim();
  }
  function _marcaDe(nombre) {
    const m = /\(([^)]*)\)\s*$/.exec(String(nombre || ''));
    return m ? m[1].replace(/\s+/g, ' ').trim() : '';
  }
  // números de modelo del fabricante (4 a 7 cifras), ignorando fracciones
  function _modelos(nombre) {
    const n = _sinAcentos(nombre).toUpperCase().replace(/\d+\s*\/\s*\d+/g, ' ');
    return (n.match(/(?:^|[^\d])(\d{4,7})(?![\d])/g) || [])
      .map((x) => x.replace(/\D/g, ''));
  }

  /* Lee la hoja de conteo y devuelve lo que se encontró, SIN aplicar nada:
     el panel lo muestra para revisar antes de guardar. */
  async function analizarConteo(file) {
    if (typeof XLSX === 'undefined') throw new Error('No se pudo cargar el lector de Excel (XLSX).');
    const buf = await file.arrayBuffer();
    const wb = XLSX.read(new Uint8Array(buf), { type: 'array' });
    const ws = wb.Sheets[wb.SheetNames[0]];
    const filas = XLSX.utils.sheet_to_json(ws, { header: 1, raw: true, blankrows: false });
    return analizarConteoFilas(filas);
  }

  /* El listado de inventario que vive en el sitio (listado-inventario.json):
     el del conteo anual, ya sin costo, existencia ni nombres de quien contó.
     Se descarga con la sesión abierta y se revisa como si fuera el Excel. */
  async function listadoDelSitio(url) {
    const r = await fetch(url || './listado-inventario.json', { cache: 'no-cache' });
    if (!r.ok) throw new Error('No se encontró el listado de inventario en el sitio.');
    const d = await r.json();
    if (!d || !Array.isArray(d.filas) || !Array.isArray(d.columnas)) throw new Error('El listado del sitio no tiene el formato esperado.');
    return d;
  }
  async function analizarListadoDelSitio(url) {
    const d = await listadoDelSitio(url);
    const res = analizarConteoFilas([d.columnas].concat(d.filas), { completo: true });
    res.listado = { fuente: d.fuente || '', titulo: d.titulo || '', generado: d.generado || '', filas: d.filas.length };
    return res;
  }

  /* analizarConteoFilas(filas, op): lo mismo que analizarConteo, pero con
     las filas ya leídas (la primera con los encabezados, o un título antes).
       op.completo -> el listado es el inventario ENTERO: lo que tenemos y no
                      viene en él se enseña para darlo de baja si se quiere. */
  function analizarConteoFilas(filas, op) {
    op = op || {};
    filas = reparaFilas(filas);

    /* La hoja de conteo, o cualquier LISTADO DE PRODUCTOS que traiga el
       código de barras: el de un proveedor, uno actualizado a mano… Los
       encabezados se buscan por nombre (en cualquier orden) y la cabecera
       puede no ser la primera fila (el archivo trae título). Sin una columna
       de código de barras no es un listado: es el reporte de FelTec, que va
       por su propio camino. */
    const sinTilde = (x) => _sinAcentos(upper(x)).replace(/\s+/g, ' ');
    const busca = (cab, nombres) => { for (const n of nombres) { const i = cab.indexOf(n); if (i >= 0) return i; } return -1; };
    const N_CODIGO = ['CODIGO DE BARRAS', 'COD. BARRAS', 'COD BARRAS', 'CODIGO BARRAS', 'BARRAS', 'EAN', 'UPC', 'CODIGO', 'COD.'];
    const N_NOMBRE = ['PRODUCTO', 'DESCRIPCION', 'NOMBRE', 'ARTICULO', 'NOMBRE DEL PRODUCTO'];
    let iCab = -1;
    for (let i = 0; i < Math.min(filas.length, 15); i++) {
      const f = (filas[i] || []).map(sinTilde);
      if (busca(f, N_CODIGO) >= 0 && busca(f, N_NOMBRE) >= 0) { iCab = i; break; }
    }
    if (iCab < 0) throw new Error('No se encontró la columna CÓDIGO. ¿Es la hoja de conteo?');
    const cab = (filas[iCab] || []).map(sinTilde);
    const col = {
      codigo: busca(cab, N_CODIGO),
      nombre: busca(cab, N_NOMBRE),
      unidad: busca(cab, ['PRES.', 'PRES', 'UNIDAD', 'UNIDAD MEDIDA', 'UNIDAD DE MEDIDA', 'PRESENTACION']),
      costo: busca(cab, ['COSTO', 'C. COMPRA', 'COSTO UNITARIO', 'P. COMPRA']),
      stock: busca(cab, ['STOCK', 'EXISTENCIA', 'CANTIDAD', 'CONTEO']),
      /* Si el listado trae el ITEM de FelTec, es lo más seguro para casar. */
      item: busca(cab, ['ITEM', 'COD. ITEM', 'CODIGO ITEM', 'CODIGO FELTEC']),
      marca: busca(cab, ['MARCA']),
      categoria: busca(cab, ['CATEGORIA', 'LINEA', 'FAMILIA']),
      /* El «#» de cada producto. La hoja del conteo anual trae abajo un
         resumen (MARIO 3060, ARTICULOS CONTADOS…) sin número ni código: no
         son productos. */
      num: busca(cab, ['#', 'N°', 'NO.', 'NUM', 'NUMERO']),
    };
    if (col.item === col.codigo) col.item = -1;
    if (col.nombre < 0) throw new Error('No se encontró la columna PRODUCTO en la hoja de conteo.');
    /* Con ITEM y precio de venta es el reporte de inventario de FelTec
       (aunque traiga código de barras): va por su camino. */
    if (col.item >= 0 && busca(cab, ['C. VENTA', 'PRECIO VENTA', 'P. VENTA', 'PVP']) >= 0) {
      throw new Error('Es el reporte de inventario de FelTec, no un listado.');
    }

    // índices de los productos que ya tenemos
    const porBase = new Map(), porModelo = new Map(), porNombre = new Map();
    const poner = (m, b, p) => { if (!b) return; if (!m.has(b)) m.set(b, []); m.get(b).push(p); };
    for (const p of productos) {
      poner(porBase, _base(p.nombre), p);
      /* También el nombre entero, que manda: «FILTRO DE AGUA 1/2 (SOLO
         REPUESTO)» es así en el inventario, y en el listado viene con la
         marca detrás; sin esto se confundía con «FILTRO DE AGUA 1/2». */
      poner(porNombre, _sinAcentos(p.nombre).toUpperCase().replace(/\s+/g, ' ').trim(), p);
      for (const m of _modelos(p.nombre)) {
        if (!porModelo.has(m)) porModelo.set(m, []);
        porModelo.get(m).push(p);
      }
    }

    /* Para lo que no casa por nombre exacto: los productos agrupados por la
       primera palabra (TUBO, LLAVE, MARTILLO…), y se mira cuánto se parecen. */
    const porPrimera = new Map();
    for (const p of productos) {
      const w = _palabrasProducto(p.nombre)[0];
      if (!w) continue;
      if (!porPrimera.has(w)) porPrimera.set(w, []);
      porPrimera.get(w).push(p);
    }
    const parecidos = (reg) => {
      const w = _palabrasProducto(reg.nombre)[0];
      const l = [];
      for (const p of (porPrimera.get(w) || [])) {
        if (esOtroProducto(reg.nombre, p.nombre)) continue;
        let s = parecidoNombres(reg.nombre, p.nombre);
        /* Que el más largo también se parezca: «MARTILLO» no es igual a
           «MARTILLO UÑA 16 OZ TRUPER» aunque todas sus palabras estén. */
        const A = _palabrasProducto(reg.nombre).length, B = _palabrasProducto(p.nombre).length;
        s = s * (0.6 + 0.4 * Math.min(A, B) / Math.max(A, B));
        if (reg.marca && p.marca && upper(reg.marca) === upper(p.marca)) s += 0.05;
        if (reg.costo > 0 && numOf(p.costo) > 0 && Math.abs(numOf(p.costo) - reg.costo) < 0.02) s += 0.05;
        if (s >= 0.6) l.push({ p, s: Math.min(1, s) });
      }
      return l.sort((a, b) => b.s - a.s);
    };

    const res = { conCodigo: [], parecidos: [], nuevos: [], ambiguos: [], sinCodigo: 0, filas: 0, categoria: '',
                  yaTenian: 0, columnas: Object.keys(col).filter((k) => col[k] >= 0),
                  /* Solo para revisar: no se aplica nada de esto. */
                  ignoradas: [], codigosRaros: [], repetidos: [], otroNombre: [], duplicadas: 0 };

    /* Un código de barras es de cifras (a lo sumo con letras, punto o
       guion): nunca una fecha ni un nombre. En la hoja del conteo hay
       celdas de código con la fecha del conteo o el nombre de quien contó. */
    const codigoRaro = (c) => !!c && (/^\d{1,2}[\/.\-]\d{1,2}[\/.\-]\d{2,4}$/.test(c) || !/\d{3}/.test(c) || /\s/.test(c));

    /* 1) Las filas de producto, limpias. */
    const regs = [];
    let categoria = '';
    for (let i = iCab + 1; i < filas.length; i++) {
      const f = filas[i] || [];
      let codigo = String(f[col.codigo] == null ? '' : f[col.codigo]).trim();
      const nombre = String(f[col.nombre] == null ? '' : f[col.nombre]).trim();
      const primera = String(f[0] == null ? '' : f[0]).trim();
      // fila de categoría: solo trae la primera celda
      if (primera && !codigo && !nombre) { categoria = primera; continue; }
      if (!nombre) continue;
      const numero = col.num >= 0 ? f[col.num] : 1;
      const sinNumero = col.num >= 0 && (numero == null || String(numero).trim() === '' || !isFinite(Number(numero)));
      if (sinNumero && !codigo) { res.ignoradas.push({ fila: i + 1, nombre: nombre }); continue; }
      res.filas++;
      if (codigoRaro(codigo)) { res.codigosRaros.push({ fila: i + 1, codigo: codigo, nombre: nombre }); codigo = ''; }
      if (!codigo) res.sinCodigo++;
      regs.push({
        fila: i + 1,
        codigo: codigo,
        nombre: nombre,
        base: _base(nombre),
        marca: (col.marca >= 0 && String(f[col.marca] || '').trim()) || _marcaDe(nombre),
        categoria: (col.categoria >= 0 && String(f[col.categoria] || '').trim()) || categoria,
        unidad: col.unidad >= 0 ? String(f[col.unidad] || '').trim() : '',
        costo: col.costo >= 0 ? numOf(f[col.costo]) : 0,
        stock: col.stock >= 0 ? numOf(f[col.stock]) : 0,
      });
    }

    /* 2) Un mismo código en dos productos distintos del archivo: no se sabe
       de cuál es, así que no se usa para ninguno (van por el nombre). La
       misma fila repetida se cuenta una vez. */
    const porCodArchivo = new Map();
    for (const r of regs) if (r.codigo) {
      if (!porCodArchivo.has(r.codigo)) porCodArchivo.set(r.codigo, []);
      porCodArchivo.get(r.codigo).push(r);
    }
    const vistasFila = new Set();
    const limpias = [];
    for (const r of regs) {
      const clave = r.codigo + '|' + r.base;
      if (vistasFila.has(clave)) { res.duplicadas++; continue; }
      vistasFila.add(clave);
      const mismos = r.codigo ? porCodArchivo.get(r.codigo) : null;
      if (mismos && new Set(mismos.map((x) => x.base)).size > 1) {
        res.repetidos.push({ fila: r.fila, codigo: r.codigo, nombre: r.nombre });
        r.codigoRepetido = r.codigo;
        r.codigo = '';
      }
      limpias.push(r);
    }

    for (const reg of limpias) {
      const codigo = reg.codigo, nombre = reg.nombre;
      reg.k = reg.codigo + '|' + reg.nombre;

      /* 1) Por ITEM, si el listado lo trae. 2) Por el código de barras: si ya
         lo tiene un producto, ese es (no se toca). */
      const itemListado = col.item >= 0 ? String((filas[reg.fila - 1] || [])[col.item] == null ? '' : filas[reg.fila - 1][col.item]).trim() : '';
      const porItemListado = itemListado ? byItem.get(itemListado) : null;
      const porCodigoYa = codigo ? byCodigo.get(normCod(codigo)) : null;
      /* El código del listado ya lo tiene un producto, pero es OTRO (otro
         nombre del todo): no se toca nada, solo se enseña para revisar. */
      if (porCodigoYa && !porItemListado && esOtroProducto(reg.base, _base(porCodigoYa.nombre))) {
        reg.item = porCodigoYa.item;
        reg.nombreActual = porCodigoYa.nombre;
        res.otroNombre.push(reg);
        continue;
      }
      let cand = porItemListado ? [porItemListado]
               : porCodigoYa ? [porCodigoYa]
               : (porNombre.get(reg.base) || porBase.get(reg.base) || []);
      if (porCodigoYa && !porItemListado) res.yaTenian++;
      if (cand.length > 1) {
        const cerca = cand.filter((p) => reg.costo > 0 && Math.abs(numOf(p.costo) - reg.costo) < 0.02);
        if (cerca.length === 1) cand = cerca;
      }
      if (!cand.length) {                      // segundo intento: número de modelo
        const vistos = new Set(); const porMod = [];
        for (const m of _modelos(nombre)) {
          for (const p of (porModelo.get(m) || [])) {
            if (!vistos.has(p.item)) { vistos.add(p.item); porMod.push(p); }
          }
        }
        cand = porMod;
      }

      if (cand.length === 1) {
        const p = cand[0];
        reg.item = p.item;
        reg.nombreActual = p.nombre;
        reg.codigoActual = p.codigo || '';
        reg.cambia = reg.codigo && reg.codigo !== reg.codigoActual;
        res.conCodigo.push(reg);
      } else if (cand.length > 1) {
        reg.opciones = cand.slice(0, 5).map((p) => ({ item: p.item, nombre: p.nombre }));
        res.ambiguos.push(reg);
      } else {
        /* 3) Escrito distinto: se busca el que más se le parece. Si hay uno
           claro, se propone (una persona lo confirma); si hay varios, se
           dejan elegir. Antes salía como «nuevo» y, si se marcaba, quedaba
           el producto repetido con el código en el duplicado. */
        const l = parecidos(reg);
        const mejor = l[0], segundo = l[1];
        if (mejor && mejor.s >= 0.75 && (!segundo || mejor.s - segundo.s >= 0.1)) {
          reg.item = mejor.p.item;
          reg.nombreActual = mejor.p.nombre;
          reg.codigoActual = mejor.p.codigo || '';
          reg.parecido = Math.round(mejor.s * 100);
          res.parecidos.push(reg);
        } else if (mejor) {
          reg.opciones = l.slice(0, 5).map((x) => ({ item: x.p.item, nombre: x.p.nombre, s: Math.round(x.s * 100) }));
          res.ambiguos.push(reg);
        } else {
          res.nuevos.push(reg);
        }
      }
    }
    /* El mismo producto dos veces en el listado, con códigos distintos: el
       código se le pone una vez (el de la primera fila) y lo otro se enseña. */
    const yaCon = new Map();
    for (const r of res.conCodigo) {
      if (!r.cambia) continue;
      const k = String(r.item);
      if (yaCon.has(k) && yaCon.get(k) !== r.codigo) {
        r.cambia = false;
        res.repetidos.push({ fila: r.fila, codigo: r.codigo, nombre: r.nombre, mismoProducto: r.item });
      } else yaCon.set(k, r.codigo);
    }

    /* Lo que tenemos activo y NO viene en el listado. Solo tiene sentido si
       el listado es el inventario entero (el del sitio, o un archivo que
       trae casi todo): un listado de proveedor no dice nada de lo demás.
       Cuenta como «viene» todo lo que una fila pudo ser: lo seguro, lo
       parecido, cada opción de un dudoso y el dueño de un código. Los de
       número provisional se crearon aquí a propósito: no se proponen. */
    const activosReales = productos.filter((p) => p.activo !== false && !esProvisional(p.item)).length;
    res.completo = !!op.completo || (activosReales > 0 && res.filas >= 0.8 * activosReales);
    res.fuera = [];
    res.posteriores = [];
    if (res.completo) {
      const enLista = new Set();
      for (const r of res.conCodigo) enLista.add(String(r.item));
      for (const r of res.parecidos) enLista.add(String(r.item));
      for (const r of res.otroNombre) enLista.add(String(r.item));
      for (const r of res.ambiguos) for (const o of (r.opciones || [])) enLista.add(String(o.item));
      /* FelTec numera sus productos en orden. Los que tienen un ITEM mayor
         que todos los que casaron con el listado se crearon DESPUÉS de
         sacarlo: no pueden venir en él, y darlos de baja sería un error. */
      let ultimoItem = 0;
      for (const r of res.conCodigo) { const n = Number(r.item); if (isFinite(n) && n > ultimoItem) ultimoItem = n; }
      res.ultimoItemDelListado = ultimoItem;
      for (const p of productos) {
        if (p.activo === false || esProvisional(p.item) || enLista.has(String(p.item))) continue;
        const fila = { item: p.item, nombre: p.nombre, codigo: p.codigo || '',
                       existencia: numOf(p.existencia), precio: numOf(p.precio) };
        if (ultimoItem && Number(p.item) > ultimoItem) res.posteriores.push(fila);
        else res.fuera.push(fila);
      }
      res.fuera.sort((a, b) => String(a.nombre).localeCompare(String(b.nombre), 'es'));
      res.posteriores.sort((a, b) => Number(a.item) - Number(b.item));
    }
    return res;
  }

  /* Aplica lo revisado: asigna códigos de barra, costo y marca, y da de alta los
     productos nuevos que se hayan marcado. */
  async function aplicarConteo(analisis, opciones) {
    opciones = opciones || {};
    const ponerCodigos = opciones.codigos !== false;
    const altaNuevos = !!opciones.altaNuevos;
    const nuevosOk = opciones.nuevosSeleccionados || null;   // Set de códigos
    /* Del listado se toma LA LISTA: códigos y nombres. El costo y la
       existencia solo si se pide: en la hoja del conteo anual son los del día
       que se sacó, y a medio contar no valen. */
    const usarCostos = !!opciones.usarCostos;
    /* De lo que casa seguro, a qué productos se les pone el código (lo que
       quedó marcado en la revisión). Sin la lista, a todos. */
    const codigosOk = opciones.codigosOk ? new Set(opciones.codigosOk.map(String)) : null;

    let codigos = 0, costos = 0, altas = 0, conflictos = 0;
    const nuevosCodigos = [];        // lo que vale la pena compartir
    const puestos = new Set();       // a quién ya se le puso código en esta vuelta
    await _respaldoLocal('antes de aplicar el listado');
    const st = store(COLS.productos, 'readwrite');

    /* Lo que se va a casar: lo seguro, los parecidos que se confirmaron y
       los dudosos a los que se les eligió producto. Un dudoso puede
       elegirse como «nuevo»: va con los nuevos. */
    const okParecidos = new Set((opciones.parecidosOk || []).map(String));
    const elegidos = opciones.elegidos || {};
    const casar = (analisis.conCodigo || []).map((r) =>
      (!r.cambia || (codigosOk && !codigosOk.has(String(r.item)))) ? Object.assign({}, r, { sinCodigo: true }) : r);
    for (const r of (analisis.parecidos || [])) if (okParecidos.has(r.k || (r.codigo + '|' + r.nombre))) casar.push(r);
    const nuevosElegidos = [];
    for (const r of (analisis.ambiguos || [])) {
      const k = r.k || (r.codigo + '|' + r.nombre);
      const e = elegidos[k];
      if (!e) continue;
      if (e === '__nuevo') nuevosElegidos.push(r);
      else casar.push(Object.assign({}, r, { item: e }));
    }
    /* Un código de barras es de UN producto: si ya lo tiene otro, no se
       repite (se cuenta como conflicto para revisarlo). */
    const duenoCodigo = new Map();
    for (const p of productos) if (p.codigo) duenoCodigo.set(normCod(p.codigo), String(p.item));

    if (ponerCodigos) {
      for (const r of casar) {
        const p = byItem.get(String(r.item));
        if (!p) continue;
        let toco = false;
        const dueno = r.codigo ? duenoCodigo.get(normCod(r.codigo)) : null;
        if (r.sinCodigo || !r.codigo || p.codigo === r.codigo) {
          /* nada que cambiar en el código */
        } else if ((dueno && dueno !== String(p.item)) || puestos.has(String(p.item))) {
          conflictos++;
        } else {
          if (p.codigo) duenoCodigo.delete(normCod(p.codigo));
          p.codigo = r.codigo; codigos++; toco = true;
          puestos.add(String(p.item));
          duenoCodigo.set(normCod(r.codigo), String(p.item));
          nuevosCodigos.push({ item: p.item, codigo: r.codigo });
        }
        if (usarCostos && r.costo > 0 && numOf(p.costo) !== r.costo) { p.costo = r.costo; costos++; toco = true; }
        if (r.marca && !p.marca) { p.marca = r.marca; toco = true; }
        if (toco) st.put(p);
      }
    }

    if (altaNuevos || nuevosElegidos.length) {
      /* ITEM provisional, no «el siguiente número»: ese número es el que
         FelTec le dará a su próximo producto (ver _itemProvisional). */
      const aCrear = (altaNuevos ? (analisis.nuevos || []).filter((r) => !nuevosOk || nuevosOk.has(r.codigo + '|' + r.nombre)) : [])
        .concat(nuevosElegidos);
      for (const r of aCrear) {
        /* Si su código ya lo tiene otro producto, no se crea repetido. */
        if (r.codigo && duenoCodigo.has(normCod(r.codigo))) { conflictos++; continue; }
        if (r.codigo) duenoCodigo.set(normCod(r.codigo), 'nuevo');
        const item = _itemProvisional();
        byItem.set(item, { item });          // reservado, para que el siguiente no lo repita
        /* La marca va aparte, como en lo demás: «TUBO X (TRUPER )» queda
           «TUBO X», marca TRUPER (así lo nombra también el reporte de FelTec). */
        const nomSinMarca = String(r.nombre).replace(/\s*\([^)]*\)\s*$/, '').trim() || r.nombre;
        st.put({
          item, nombre: nomSinMarca, categoria: r.categoria,
          unidad: r.unidad || 'Unidad', existencia: usarCostos ? r.stock : 0, precio: 0,
          costo: usarCostos ? r.costo : 0, marca: r.marca, codigo: r.codigo,
          destacado: false, activo: true, tocadoEn: Date.now(), origen: 'panel',
        });
        altas++;
      }
    }

    /* Los que se marcaron para dar de baja porque no vienen en el listado.
       NO se borran: quedan de baja con su foto, su código y su historial, y
       se reactivan desde «Productos de baja». El reporte de FelTec no los
       vuelve a activar solo (eso pasa únicamente con «sin precio»). */
    let bajas = 0;
    const bajasCompartir = [];
    for (const it of (opciones.bajas || [])) {
      const p = byItem.get(String(it));
      if (!p || p.activo === false || esProvisional(p.item)) continue;
      p.activo = false; p.activoManual = false; p.bajaMotivo = 'listado'; p.tocadoEn = Date.now();
      st.put(p); bajas++;
      bajasCompartir.push({ item: p.item, activo: false, activoManual: false, bajaMotivo: 'listado' });
    }

    await txDone(st.transaction);
    meta.cambioSinPublicar = Date.now();
    /* Las altas de la hoja de conteo (y los códigos, si son demasiados para
       mandarlos sueltos) solo llegan a los demás guardando la base. Se marca
       como una carga nueva y Guardar se encarga. El costo no: ese nunca sale
       de este equipo. */
    const aCompartir = nuevosCodigos.concat(bajasCompartir);
    if (altas || aCompartir.length > INV_MAX_DE_GOLPE) {
      meta.lastUpload = new Date().toISOString();
      meta.baselineAt = meta.lastUpload;
    }
    await saveMeta();
    await loadAll();
    emitir('conteo', { codigos: codigos, costos: costos, altas: altas, bajas: bajas });

    /* De la hoja de conteo se comparte el código de barras, que le sirve a
       todo el mundo para escanear, y las bajas. El COSTO no: es lo que
       pagamos nosotros y esto se sirve sin clave. */
    if (aCompartir.length && aCompartir.length <= INV_MAX_DE_GOLPE) {
      _empujar(aCompartir);
    }

    return { codigos: codigos, costos: costos, altas: altas, bajas: bajas, conflictos: conflictos };
  }

  /* ================ CUANDO UN PRODUCTO VUELVE A VERSE ====================
     Al cliente no se le mandan los productos de baja: su catálogo solo tiene
     los visibles. Así que si un producto estaba de baja cuando se guardó la
     base y luego se activa —se le pone precio, o alguien lo da de alta a
     mano—, un cambio que diga solo «activo: sí» no le sirve de nada al
     cliente: no tiene ese producto, no sabe cómo se llama ni cuánto vale, y
     lo descarta.

     Eso es lo que hacía que algunos productos solo se vieran en el catálogo
     con una sesión de empleado abierta EN ESE MISMO NAVEGADOR: ahí el
     catálogo comparte la base del panel, que sí lo tiene todo.

     Por eso, al volverse visible, el cambio viaja con la ficha pública
     entera y marcado como alta: cualquier navegador que no lo tenga lo crea.
     El costo de compra NO va: esto lo lee cualquiera.                    */
  function _fichaPublica(p) {
    return {
      item: p.item, alta: true, activo: true,
      nombre: p.nombre || '', categoria: p.categoria || '', unidad: p.unidad || '',
      existencia: numOf(p.existencia), precio: numOf(p.precio),
      codigo: p.codigo || '', marca: p.marca || '',
      especificaciones: p.especificaciones || '', presentaciones: p.presentaciones || '',
      promoAntes: numOf(p.promoAntes), promoHasta: p.promoHasta || '',
      destacado: !!p.destacado,
    };
  }

  /* ---------------------- Dar de baja / de alta -------------------------
     Nunca se borra un producto: se marca de baja. Así conserva su foto, su
     historial de precios y su código, y se puede volver a activar. */
  /* Poner un precio devuelve al producto al catálogo si estaba de baja solo
     por no tenerlo. Es lo que espera quien acaba de escribirlo. */
  async function _revisarBajaPorPrecio(item) {
    const p = byItem.get(String(item));
    if (!p) return false;
    if (numOf(p.precio) > 0 && p.activo === false && p.bajaMotivo === 'sin-precio') {
      p.activo = true;
      p.bajaMotivo = '';
      await guardar(COLS.productos, (st) => st.put(p));
      emitir('activo', { item: p.item, activo: true });
      /* Vuelve al catálogo: viaja entero, o el cliente no lo puede crear. */
      _empujar([Object.assign(_fichaPublica(p), { bajaMotivo: '' })]);
      return true;
    }
    return false;
  }

  async function setActivo(item, activo) {
    const p = byItem.get(String(item));
    if (!p) return false;
    p.activo = !!activo;
    /* Si una persona lo reactiva, se respeta aunque no tenga precio: no se
       vuelve a bajar solo en la siguiente carga de archivo. */
    p.activoManual = !!activo;
    p.bajaMotivo = activo ? '' : '';
    p.tocadoEn = Date.now();
    await guardar(COLS.productos, (st) => st.put(p));
    meta.cambioSinPublicar = Date.now();
    await saveMeta();
    _editado(p);
    emitir('activo', { item: p.item, activo: p.activo });
    /* Al darlo de alta viaja entero (el cliente puede no tenerlo); al darlo
       de baja basta con decirlo: quien lo tenga, lo esconde. */
    _empujar([p.activo
      ? Object.assign(_fichaPublica(p), { activoManual: p.activoManual, bajaMotivo: '' })
      : { item: p.item, activo: false, activoManual: p.activoManual,
          bajaMotivo: p.bajaMotivo || '' }]);
    return true;
  }
  function esActivo(p) { return !p || p.activo !== false; }
  /* deBaja(q, limite, motivo)
       motivo 'sin-precio' -> las que puso el sistema por venir en cero
       motivo 'manual'     -> las que decidió una persona
       sin motivo          -> todas */
  function deBaja(q, limite, motivo) {
    const ql = String(q || '').trim().toLowerCase();
    return productos.filter(function (p) {
      if (p.activo !== false) return false;
      if (motivo === 'sin-precio' && p.bajaMotivo !== 'sin-precio') return false;
      if (motivo === 'manual' && p.bajaMotivo === 'sin-precio') return false;
      if (!ql) return true;
      return p.nombre.toLowerCase().indexOf(ql) >= 0 || String(p.item) === ql ||
             String(p.codigo || '').toLowerCase() === ql;
    }).slice(0, limite || 200);
  }

  /* Alta manual de un producto que no viene en ningún archivo. */
  async function altaProducto(datos) {
    datos = datos || {};
    const nombre = String(datos.nombre || '').trim();
    if (!nombre) throw new Error('El producto necesita un nombre.');
    /* Sin ITEM de FelTec, uno provisional que nunca choca con los suyos
       (ver _itemProvisional). Si la persona escribe el de FelTec, ese. */
    let item = String(datos.item || '').trim();
    if (!item) item = _itemProvisional();
    if (!/^[A-Za-z0-9._-]{1,40}$/.test(item)) throw new Error('El ITEM solo puede llevar letras, números, guion y punto.');
    if (byItem.get(item)) throw new Error('Ya existe un producto con el ITEM ' + item + '.');
    const codigo = String(datos.codigo || '').trim();
    if (codigo && byCodigo.get(normCod(codigo))) {
      throw new Error('Ese código de barras ya lo tiene otro producto.');
    }
    const p = {
      item: item, nombre: nombre,
      categoria: String(datos.categoria || '').trim(),
      unidad: String(datos.unidad || 'Unidad').trim(),
      existencia: numOf(datos.existencia), precio: numOf(datos.precio),
      costo: numOf(datos.costo), marca: String(datos.marca || '').trim(),
      codigo: codigo, destacado: false, activo: true, tocadoEn: Date.now(),
      origen: 'panel',
    };
    await guardar(COLS.productos, (st) => st.put(p));
    meta.cambioSinPublicar = Date.now();
    await saveMeta();
    await loadAll();
    emitir('alta', { item: item });
    /* Va con `alta: true` para que los demás equipos, que no tienen este
       producto en su archivo, lo puedan crear. El costo NO viaja. */
    _empujar([{
      item: p.item, alta: true, nombre: p.nombre, categoria: p.categoria,
      unidad: p.unidad, existencia: p.existencia, precio: p.precio,
      codigo: p.codigo, marca: p.marca, activo: true, origen: 'panel',
    }]);
    return p;
  }

  /* Cambiar el código de barras de un producto a mano (por si el escáner da
     otro distinto al del archivo). */
  /* ======================== CORREGIR LA FICHA ==========================
     El reporte de FelTec manda casi todo, pero se equivoca: nombres cortados,
     categorías mal puestas, unidades que no son. Antes solo se podía corregir
     la marca y el código; el resto había que aguantarlo hasta el siguiente
     reporte, y el siguiente traía el mismo error.

     Ahora se corrige cualquier campo de la ficha y la corrección se comparte
     como cualquier otro cambio. `especificaciones` es nuestro, no viene del
     reporte: es donde va lo que el nombre no dice (medidas, material, para
     qué sirve).

     Qué se puede tocar y hasta dónde. El tope es el mismo que aguanta el
     servidor (160), salvo la marca, que va más corta porque también es una
     clave para agrupar y buscar.                                          */
  const FICHA_CAMPOS = {
    nombre: 160, categoria: 80, unidad: 40, marca: 60, especificaciones: 160,
  };

  /* Qué campos de este producto están corregidos a mano. */
  function fijadosDe(p) {
    return String((p && p.fichaFijada) || '').split(',').map((x) => x.trim()).filter(Boolean);
  }
  function fichaFijada(item, campo) {
    const p = byItem.get(String(item));
    if (!p) return false;
    const f = fijadosDe(p);
    return campo ? f.indexOf(campo) >= 0 : f;
  }

  /* Soltar una corrección: el campo vuelve a hacer caso al reporte. Es lo que
     se usa al decir «tiene razón el reporte» en el análisis. */
  async function soltarFicha(item, campo) {
    const p = byItem.get(String(item));
    if (!p) return false;
    const quedan = fijadosDe(p).filter((k) => k !== campo);
    p.fichaFijada = quedan.join(',');
    p.tocadoEn = Date.now();
    await guardar(COLS.productos, (st) => st.put(p));
    _editado(p);
    emitir('ficha', { item: p.item, solto: campo });
    _empujar([{ item: p.item, fichaFijada: p.fichaFijada }]);
    return true;
  }

  /* ============ QUÉ DICE EL REPORTE QUE NO DICE LA FICHA ===============
     Al cargar un reporte nuevo hay que poder ver en qué se diferencia de lo
     que tenemos guardado, porque cada diferencia se resuelve distinto:

       · un nombre que alguien corrigió a mano y el reporte trae mal   -> se
         deja la ficha y se avisa
       · un producto que el reporte ya no trae                          -> o
         se dio de baja, o alguien lo borró por error
       · un producto nuevo que la ficha no tiene                        -> hay
         que darlo de alta
       · un precio distinto                                             -> lo
         normal, pero conviene verlo antes de aceptarlo

     Esto NO cambia nada: solo cuenta lo que hay. Quien decide es la persona.
     `filas` es lo que trae el reporte: {item, nombre, categoria, unidad,
     precio, existencia, codigo}.                                         */
  const DIF_CAMPOS = ['nombre', 'categoria', 'unidad', 'codigo'];

  function diferenciasConReporte(filas) {
    const out = { campos: [], faltan: [], nuevos: [], precios: [], total: 0 };
    if (!Array.isArray(filas)) return out;

    const enReporte = new Set();
    for (const f of filas) {
      const item = String(f.item == null ? '' : f.item).trim();
      if (!item) continue;
      enReporte.add(item);
      const p = byItem.get(item);

      if (!p) {
        out.nuevos.push({ item, nombre: String(f.nombre || ''), precio: numOf(f.precio) });
        continue;
      }

      const fijados = fijadosDe(p);
      for (const k of DIF_CAMPOS) {
        if (f[k] === undefined) continue;
        const delReporte = String(f[k] == null ? '' : f[k]).trim();
        const laFicha = String(p[k] || '');
        if (delReporte === laFicha) continue;
        /* Una casilla vacía en el reporte no es una diferencia: es que el
           reporte no trae ese dato. Solo cuenta cuando dice otra cosa. */
        if (!delReporte) continue;
        out.campos.push({
          item, nombre: p.nombre, campo: k, ficha: laFicha, reporte: delReporte,
          fijado: fijados.indexOf(k) >= 0,
        });
      }

      const pr = numOf(f.precio), pa = numOf(p.precio);
      if (f.precio !== undefined && pr !== pa) {
        out.precios.push({ item, nombre: p.nombre, ficha: pa, reporte: pr,
                           sube: pr > pa, dif: pr - pa });
      }
    }

    for (const p of productos) {
      if (enReporte.has(String(p.item))) continue;
      out.faltan.push({ item: p.item, nombre: p.nombre, existencia: numOf(p.existencia),
                        activo: p.activo !== false });
    }

    out.total = out.campos.length + out.faltan.length + out.nuevos.length + out.precios.length;
    return out;
  }

  async function setFicha(item, campos) {
    const p = byItem.get(String(item));    if (!p) return false;
    if (!campos || typeof campos !== 'object') return false;

    const cambio = { item: p.item };
    let toco = false;
    for (const k of Object.keys(FICHA_CAMPOS)) {
      if (campos[k] === undefined) continue;
      const v = String(campos[k] == null ? '' : campos[k]).trim().slice(0, FICHA_CAMPOS[k]);
      if (String(p[k] || '') === v) continue;
      /* Un producto sin nombre no se puede ni buscar ni vender: se deja el
         que tenía antes que dejarlo en blanco. */
      if (k === 'nombre' && !v) continue;
      p[k] = v;
      cambio[k] = v;
      toco = true;
    }
    if (!toco) return true;

    /* Se apunta QUÉ se corrigió a mano. Sin esto, el siguiente reporte de
       FelTec volvería a escribir encima el nombre mal puesto y la corrección
       duraría hasta la próxima carga —que es justo cuando hace falta—.
       Va como texto («nombre,marca») porque es lo que el servidor deja pasar
       y así la corrección la respetan también los demás equipos. */
    const fijados = new Set(fijadosDe(p));
    for (const k of Object.keys(cambio)) if (k !== 'item') fijados.add(k);
    p.fichaFijada = [...fijados].join(',');
    cambio.fichaFijada = p.fichaFijada;

    p.tocadoEn = Date.now();
    await guardar(COLS.productos, (st) => st.put(p));
    _editado(p);
    /* El nombre y la categoría cambian cómo se busca y cómo se agrupa, así
       que hay que rehacer los índices. */
    await loadAll();
    emitir('ficha', { item: p.item, campos: cambio });
    _empujar([cambio]);
    return true;
  }

  /* La marca escrita a mano. El reporte de FelTec no trae columna de marca
     —se deduce del nombre—, pero deducir falla con nombres raros, así que se
     puede corregir. Se comparte como cualquier otro cambio. */
  async function setMarca(item, marca) {
    return setFicha(item, { marca: marca });
  }

  async function setCodigo(item, codigo) {
    const p = byItem.get(String(item));
    if (!p) return false;
    const c = String(codigo || '').trim();
    const otro = c ? byCodigo.get(normCod(c)) : null;
    if (otro && String(otro.item) !== String(item)) {
      throw new Error('Ese código ya lo tiene: ' + otro.nombre);
    }
    p.codigo = c;
    p.tocadoEn = Date.now();
    await guardar(COLS.productos, (st) => st.put(p));
    meta.cambioSinPublicar = Date.now();
    await saveMeta();
    await loadAll();
    _editado(p);
    emitir('codigo', { item: p.item, codigo: c });
    _empujar([{ item: p.item, codigo: c }]);
    return true;
  }


  /* =============================== PROMOCIONES ==========================
     Una promoción es: el precio de antes (tachado) y hasta cuándo dura.
     El precio que se cobra sigue siendo `precio`; `promoAntes` solo sirve para
     enseñar el descuento. Si la fecha ya pasó, la promoción deja de mostrarse
     sola, sin que nadie tenga que acordarse de quitarla.
     ===================================================================== */
  function hoyISO() {
    const d = new Date();
    return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') +
           '-' + String(d.getDate()).padStart(2, '0');
  }

  function enOferta(p) {
    if (!p) return false;
    const antes = numOf(p.promoAntes);
    if (!(antes > 0) || !(numOf(p.precio) > 0) || antes <= numOf(p.precio)) return false;
    if (p.promoHasta && String(p.promoHasta) < hoyISO()) return false;   // ya venció
    return true;
  }

  function descuento(p) {
    if (!enOferta(p)) return 0;
    const antes = numOf(p.promoAntes);
    return Math.round((antes - numOf(p.precio)) / antes * 100);
  }

  /* Pone la promoción. Si no se pasa `antes`, se toma el precio actual como
     precio de antes y el nuevo pasa a ser el de oferta. */
  async function setPromo(item, precioOferta, antes, hasta, empleado) {
    const p = byItem.get(String(item));
    if (!p) return false;
    const oferta = numOf(precioOferta);
    const previo = numOf(antes) > 0 ? numOf(antes) : numOf(p.precio);
    if (!(oferta > 0)) throw new Error('El precio de oferta tiene que ser mayor que cero.');
    if (!(previo > oferta)) throw new Error('El precio de antes tiene que ser MAYOR que el de oferta.');

    if (numOf(p.precio) !== oferta) {
      await actualizarPrecio(item, oferta, empleado || '', 'promoción');
    }
    /* Aquí NO se vuelve a leer el precio del índice. Entre la línea de arriba
       y ésta puede haberse recargado la base (init todavía en marcha, o un
       cambio que llegó de otro equipo), y entonces `byItem` trae objetos
       nuevos leídos del disco —con el precio de ANTES si la escritura de
       `actualizarPrecio` aún no se había confirmado cuando se leyeron—.
       Eso guardaba y compartía la oferta con el precio viejo: promoAntes y
       precio iguales, o sea ninguna oferta. El precio que debe quedar es
       `oferta`, que es el que nos pidieron: se pone y punto. */
    const q = byItem.get(String(item)) || p;
    q.precio = oferta;
    q.promoAntes = previo;
    q.promoHasta = String(hasta || '').trim();
    q.tocadoEn = Date.now();
    await guardar(COLS.productos, (st) => st.put(q));
    meta.cambioSinPublicar = Date.now();
    await saveMeta();
    await loadAll();
    _editado(byItem.get(String(item)));
    emitir('promo', { item: q.item });
    _empujar([{ item: q.item, precio: oferta,
                promoAntes: previo, promoHasta: q.promoHasta }]);
    return true;
  }

  /* Quita la promoción. Si se pide, devuelve el precio al de antes. */
  async function quitarPromo(item, restaurarPrecio, empleado) {
    const p = byItem.get(String(item));
    if (!p) return false;
    const antes = numOf(p.promoAntes);
    if (restaurarPrecio && antes > 0) {
      await actualizarPrecio(item, antes, empleado || '', 'fin de promoción');
    }
    /* Mismo cuidado que en setPromo: el precio que debe quedar se sabe aquí
       —el restaurado, o el que ya tenía—, así que no se vuelve a leer de un
       índice que puede haberse recargado mientras tanto. */
    const q = byItem.get(String(item)) || p;
    const queda = (restaurarPrecio && antes > 0) ? antes : numOf(q.precio);
    q.precio = queda;
    q.promoAntes = 0;
    q.promoHasta = '';
    q.tocadoEn = Date.now();
    await guardar(COLS.productos, (st) => st.put(q));
    meta.cambioSinPublicar = Date.now();
    await saveMeta();
    await loadAll();
    _editado(byItem.get(String(item)));
    emitir('promo', { item: q.item });
    _empujar([{ item: q.item, precio: queda, promoAntes: 0, promoHasta: '' }]);
    return true;
  }

  /* Las promociones puestas. `vencidas:true` incluye las que ya pasaron de
     fecha, para poder limpiarlas. */
  function promociones(opts) {
    opts = opts || {};
    return productos.filter(function (p) {
      const tiene = numOf(p.promoAntes) > 0;
      if (!tiene) return false;
      if (opts.vencidas) return !enOferta(p);
      return enOferta(p);
    }).sort(function (a, b) { return descuento(b) - descuento(a); });
  }

  /* ------------------ ¿Qué falta por publicar al sitio? ------------------
     Los cambios (fotos y precios) viven en este navegador hasta que se
     publican los archivos y se suben al sitio. Esto lo hace visible.        */
  async function marcarPublicado() {
    /* Antes de nada, que salga lo que estaba esperando: si no, se borraría
       del servidor un cambio que todavía no había llegado a él. */
    await _mandarPendiente();
    const corte = new Date().toISOString();
    meta.publicadoEn = Date.now();
    meta.cambioSinPublicar = 0;
    await saveMeta();

    /* El archivo nuevo ya lleva dentro estos cambios, así que en el servidor
       sobran. Se borran los anteriores a este momento; lo que llegue mientras
       se sube el sitio se queda, que si no se perdería. */
    if (invActivo && _claveEnvio()) {
      try {
        const r = await fetch(API_INV, {
          method: 'DELETE',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ clave: _claveEnvio(), hasta: corte }),
        });
        const d = await r.json().catch(() => null);
        if (d && d.ok) invEstado = Object.assign({}, invEstado, { count: d.total || 0, error: '' });
      } catch (e) { /* si falla, se limpia en la siguiente publicación */ }
    }

    emitir('publicado');
    return true;
  }

  function pendientes() {
    const desde = meta.publicadoEn || 0;
    let fotos = 0;
    imagenesT.forEach((t, item) => {
      if ((t || 0) <= desde) return;
      if (servidorActivo && fotosServidor.has(String(item))) return; // ya está en línea
      fotos++;
    });
    const precios = cambios.filter((c) => {
      const t = Date.parse(c.fecha || '');
      return isFinite(t) && t > desde;
    }).length;
    const otros = (meta.cambioSinPublicar || 0) > desde ? 1 : 0;
    return {
      fotos, precios, otros,
      total: fotos + precios + otros,
      publicadoEn: meta.publicadoEn || null,
    };
  }

  /* ============== CAMBIOS COMPARTIDOS ENTRE TODOS LOS EQUIPOS ============
     Antes: Carlos corregía un precio en su teléfono y ese precio existía solo
     en su teléfono. Para que llegara al cliente había que generar el archivo
     y volver a subir el sitio.

     Ahora: el cambio se manda a /api/inventario y cualquiera que abra el
     catálogo lo ve. Los archivos publicados siguen siendo la base (rápidos y
     cacheados); esto es solo lo que ha cambiado ENCIMA de esa base.

     Qué NO se manda: la carga del Excel mensual de FelTec, que toca miles de
     productos. Eso es justo el momento de publicar el inventario de nuevo, y
     al publicarlo esto se vacía solo.
     ===================================================================== */

  /* Marca que a este producto lo tocó una persona en ESTE equipo y cuándo.
     Sirve para no dejar que un cambio viejo de otro equipo pise uno nuevo de
     aquí. Se usa `editadoEn` y no `tocadoEn` porque `tocadoEn` también sube
     con solo mirar el producto en el catálogo. */
  function _editado(p) { if (p) p.editadoEn = Date.now(); return p; }

  /* Aplica a un producto lo que venga del servidor. Devuelve true solo si de
     verdad cambió algo, para no escribir en la base sin motivo. */
  const INV_CAMPOS = ['precio', 'promoAntes', 'promoHasta', 'activo', 'activoManual',
                      'bajaMotivo', 'codigo', 'destacado', 'existencia',
                      'nombre', 'categoria', 'unidad', 'marca', 'especificaciones',
                      'fichaFijada', 'presentaciones', 'nombreReporte', 'origen'];

  async function _aplicarCambioServidor(o) {
    if (!o || !o.item) return false;
    const cuando = Date.parse(o.fecha || '') || 0;
    let p = byItem.get(String(o.item));
    let esNuevo = false;

    if (!p) {
      if (!o.alta) return false;              // no está y no es un alta: nada que hacer
      /* Se crea con lo mínimo y luego se le aplica TODO lo que trae el
         cambio (especificaciones, presentaciones, oferta…), por el mismo
         camino que a cualquier producto. Antes se quedaba en nombre y precio
         y el cliente veía la ficha a medias. */
      p = {
        item: String(o.item), nombre: String(o.nombre || ''),
        categoria: String(o.categoria || ''), unidad: String(o.unidad || 'Unidad'),
        existencia: numOf(o.existencia), precio: numOf(o.precio),
        costo: 0, marca: String(o.marca || ''), codigo: String(o.codigo || ''),
        destacado: false, activo: o.activo !== false, tocadoEn: Date.now(),
      };
      esNuevo = true;
    }

    /* Aquí había una comparación entre DOS RELOJES DISTINTOS: `cuando` es la
       hora del servidor (la pone él al guardar) y `editadoEn` la de este
       equipo. Un teléfono con el reloj atrasado unos minutos hacía que un
       cambio viejo pareciera más nuevo y pisara el que se acababa de hacer:
       el precio se corregía, y al rato volvía solo al anterior.

       La regla correcta no necesita relojes. Lo que el servidor tiene ES la
       verdad —es donde se juntan todos los equipos—, salvo por lo que aquí
       todavía no se ha mandado. Eso, y solo eso, manda sobre lo que baja. */
    if (_tengoSinMandar(o.item)) return false;

    let toco = false;
    for (const k of INV_CAMPOS) {
      if (o[k] === undefined) continue;
      const nuevo = (k === 'precio' || k === 'promoAntes' || k === 'existencia')
        ? numOf(o[k])
        : (k === 'activo' || k === 'activoManual' || k === 'destacado') ? !!o[k] : String(o[k]);
      const actual = (k === 'precio' || k === 'promoAntes' || k === 'existencia')
        ? numOf(p[k])
        : (k === 'activo' || k === 'activoManual' || k === 'destacado') ? (k === 'activo' ? p.activo !== false : !!p[k]) : String(p[k] || '');
      if (nuevo === actual) continue;
      p[k] = nuevo;
      toco = true;
    }
    /* Uno recién creado se guarda siempre, aunque ningún campo haya
       cambiado respecto a lo mínimo con que se creó: si no, se perdía. */
    if (!toco && !esNuevo) return false;
    await guardar(COLS.productos, (st) => st.put(p));
    return true;
  }

  /* Se baja lo que hayan cambiado los demás y se aplica encima de la base. */
  async function _bajarCambiosServidor() {
    let d = null;
    try {
      const r = await fetch(API_INV, {
        cache: 'no-store',
        headers: _claveEnvio() ? { 'x-fsj-clave': _claveEnvio() } : {},
      });
      if (!r.ok) { invActivo = false; invComprobado = true; return 0; }
      d = await r.json();
    } catch (e) { invActivo = false; invComprobado = true; return 0; }

    invComprobado = true;
    if (!d || !d.ok || !d.cambios) { invActivo = false; return 0; }
    invActivo = true;
    invEstado = { actualizado: d.actualizado || '', count: d.count || 0,
                  tope: d.tope || 0, error: '' };

    let aplicados = 0;
    for (const k of Object.keys(d.cambios)) {
      try { if (await _aplicarCambioServidor(d.cambios[k])) aplicados++; }
      catch (e) { /* uno malo no tumba el resto */ }
    }
    if (aplicados) { await loadAll(); emitir('sincronizado', { aplicados }); }
    return aplicados;
  }

  /* --------------------------- Mandar los cambios ------------------------
     Si falla (sin internet, clave vencida), el cambio se guarda en una cola
     que sobrevive al cierre del navegador y se reintenta al volver a abrir.
     Nunca se pierde: en el peor caso queda como antes, para publicar a mano. */
  function _colaGuardada() { return Array.isArray(meta.colaEnvio) ? meta.colaEnvio : []; }

  /* ¿Hay algo de este producto que todavía no ha salido de aquí? Puede estar
     esperando el envío agrupado o en la cola de lo que no se pudo mandar. */
  function _tengoSinMandar(item) {
    const k = String(item);
    if (_porMandar.has(k)) return true;
    return _colaGuardada().some((c) => String(c.item) === k);
  }

  async function _encolar(lista) {
    const cola = _colaGuardada();
    for (const c of lista) {
      const i = cola.findIndex((x) => String(x.item) === String(c.item));
      if (i >= 0) cola[i] = Object.assign({}, cola[i], c);   // el último gana
      else cola.push(c);
    }
    meta.colaEnvio = cola.slice(-1000);
    await saveMeta();
  }

  async function _vaciarCola(items) {
    const fuera = new Set(items.map(String));
    meta.colaEnvio = _colaGuardada().filter((c) => !fuera.has(String(c.item)));
    await saveMeta();
  }

  async function _enviarLote(lista) {
    const r = await fetch(API_INV, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ clave: _claveEnvio(), cambios: lista }),
    });
    const d = await r.json().catch(() => null);
    if (!r.ok) {
      const err = (r.status === 401 || r.status === 403) ? 'clave'
                : (r.status === 409) ? 'lleno' : 'red';
      throw Object.assign(new Error(err), { motivo: err, detalle: d });
    }
    return d;
  }

  /* Los cambios no salen uno por uno: se juntan un cuarto de segundo y se
     mandan de una. Poner una promoción, por ejemplo, toca el precio y luego
     la oferta; si salieran por separado podrían cruzarse en el camino y
     llegar en el orden equivocado. Juntándolos sale un solo cambio completo,
     y de paso son menos viajes. */
  let _porMandar = new Map();
  let _reloj = null;
  let _enCurso = Promise.resolve({ enviados: 0 });
  /* Quien cumple la promesa de la tanda que está esperando. Es UNA por tanda
     y se cumple siempre: salga por el reloj o la adelante Guardar. Antes, si
     se pulsaba Guardar justo después de tocar algo (menos de un cuarto de
     segundo), el reloj se cancelaba, esa promesa no se cumplía nunca y
     Guardar se quedaba en «Guardando…» para siempre. */
  let _cumplirTanda = null;

  function _empujar(lista) {
    if (!Array.isArray(lista) || !lista.length) return _enCurso;
    for (const c of lista) {
      const k = String(c.item);
      _porMandar.set(k, Object.assign({}, _porMandar.get(k) || {}, c));
    }
    clearTimeout(_reloj);
    if (!_cumplirTanda) {
      _enCurso = new Promise(function (listo) { _cumplirTanda = listo; });
    }
    _reloj = setTimeout(_soltarTanda, 250);
    return _enCurso;
  }

  /* Manda lo que está esperando y cumple la promesa de la tanda. */
  function _soltarTanda() {
    clearTimeout(_reloj);
    const juntos = Array.from(_porMandar.values());
    _porMandar = new Map();
    const cumplir = _cumplirTanda;
    _cumplirTanda = null;
    const envio = juntos.length ? _mandarYa(juntos) : Promise.resolve({ enviados: 0 });
    const fin = envio.then(function (r) { return r; }, function () { return { enviados: 0, motivo: 'red' }; });
    if (cumplir) fin.then(cumplir);
    return fin;
  }

  /* Manda los cambios. No corta el trabajo de nadie: si no se puede, se
     encola y la persona sigue con lo suyo. */
  async function _mandarYa(lista) {
    if (!Array.isArray(lista) || !lista.length) return { enviados: 0 };
    if (!_claveEnvio()) { await _encolar(lista); return { enviados: 0, motivo: 'sin-clave' }; }
    if (lista.length > INV_MAX_DE_GOLPE) return { enviados: 0, motivo: 'demasiados' };

    let enviados = 0;
    try {
      for (let i = 0; i < lista.length; i += INV_MAX_LOTE) {
        const trozo = lista.slice(i, i + INV_MAX_LOTE);
        const d = await _enviarLote(trozo);
        enviados += (d && d.guardados) || 0;
        if (d) invEstado = { actualizado: d.actualizado || '', count: d.total || 0,
                             tope: invEstado.tope, error: '' };
      }
      invActivo = true;
      await _vaciarCola(lista.map((c) => c.item));
      emitir('sincronizado', { enviados });
      return { enviados };
    } catch (e) {
      invEstado = Object.assign({}, invEstado, { error: e.motivo || 'red' });
      if (e.motivo !== 'lleno') invActivo = (e.motivo === 'clave');
      await _encolar(lista);
      return { enviados, motivo: e.motivo || 'red' };
    }
  }

  /* Se llama al abrir: reintenta lo que quedó pendiente de la vez pasada. */
  async function _reintentarCola() {
    const cola = _colaGuardada();
    if (!cola.length || !_claveEnvio()) return 0;
    const r = await _mandarYa(cola);
    return r.enviados || 0;
  }

  /* Suelta ya lo que esté esperando el cuarto de segundo. */
  async function _mandarPendiente() {
    if (_porMandar.size || _cumplirTanda) return _soltarTanda();
    await _enCurso.catch(function () {});
    return { enviados: 0 };
  }

  /* ======================= GUARDAR, CON UN SOLO BOTÓN ======================
     Antes había varias formas de que algo llegara al sitio —el cambio suelto
     que se mandaba solo, «Guardar en el sitio» para después del Excel, las
     fotos que se subían al elegirlas, los archivos a mano si todo fallaba— y
     ninguna pantalla decía de verdad qué le faltaba al cliente. El resultado
     era lo que se vio: cosas que solo aparecían en el navegador del empleado.

     Ahora hay una cuenta honrada de lo que el cliente todavía no ve, y un
     botón que lo deja todo al día. Por debajo hace lo que haga falta, en este
     orden:
       1. manda los cambios sueltos que quedaron esperando (sin internet,
          clave vencida, el sitio lleno…)
       2. sube las fotos que se quedaron solo en este equipo
       3. vuelve a mandar proveedores, grupos de equivalentes y combos si la
          última vez no llegaron
       4. guarda la base entera en el sitio SI HACE FALTA: si aquí hay una
          carga del Excel que el sitio no tiene, si el sitio no tiene base, o
          si el registro de cambios sueltos ya es demasiado largo
       5. trae lo que hayan cambiado los demás                              */
  const UMBRAL_REGISTRO = 1500;   // cambios sueltos acumulados: a partir de aquí, consolidar

  function _fotosSoloAqui() {
    const l = [];
    imagenes.forEach((_, item) => {
      const p = byItem.get(String(item));
      if (!p) return;                                     // producto que ya no está
      if (fotosServidor.has(String(item))) return;        // ya está en línea
      /* Si la foto se tomó cuando ese ITEM era OTRO producto, no se sube:
         se cruzaría. Se queda en el equipo hasta que alguien la revise. */
      const de = imagenesNombre.get(String(item));
      if (de && esOtroProducto(de, p.nombre)) return;
      l.push(String(item));
    });
    return l;
  }

  /* ¿Hace falta mandar la base entera? Devuelve el motivo, o '' si no. */
  function _motivoBase() {
    /* Un equipo que solo tiene la base del cliente —la que no trae los dados
       de baja ni los datos internos— NUNCA debe subirla: borraría para todos
       lo que le falta. Primero tiene que bajar la completa. */
    if (meta.baselineParcial) return '';
    if (!productos.length) return '';
    if (!baseEstado.comprobado || !baseEstado.disponible) return '';
    if (!baseEstado.hay) return 'el sitio todavía no tiene la base guardada';
    if ((meta.baselineAt || '') > (baseEstado.generatedAt || '')) {
      return meta.reparado ? 'hay productos reparados que el sitio todavía no tiene'
                           : 'hay una carga del Excel que el sitio todavía no tiene';
    }
    if ((invEstado.count || 0) > UMBRAL_REGISTRO) {
      return 'hay muchos cambios sueltos acumulados y conviene juntarlos';
    }
    return '';
  }

  function pendientesDelCliente() {
    const cola = _porMandar.size + _colaGuardada().length;
    const fotos = servidorActivo ? _fotosSoloAqui().length : 0;
    const motivoBase = _motivoBase();
    /* Solo lo que tiene cambios de aquí sin mandar. Un fallo al LEER no es
       algo que le falte al cliente. */
    const secciones = [];
    if (Object.keys(_provPendientes()).length) secciones.push('proveedores');
    if (meta.equivSinMandar) secciones.push('equivalentes');
    if (meta.combosSinMandar) secciones.push('combos');
    for (const k of Object.keys(SECC)) if (meta[SECC[k].flag]) secciones.push(SECC[k].nombre);
    return {
      cola, fotos, base: !!motivoBase, motivoBase, secciones,
      /* Lo que el cliente no ve, contado de verdad. La base cuenta como una
         cosa aunque lleve miles de productos dentro. */
      total: cola + fotos + (motivoBase ? 1 : 0) + secciones.length,
      sinClave: !_claveEnvio(),
      baseParcial: !!meta.baselineParcial,
      sitio: invActivo,
      comprobado: invComprobado && baseEstado.comprobado,
    };
  }

  let _guardando = null;
  function guardarTodo(onPaso) {
    /* Uno a la vez: dos clics seguidos no suben la base dos veces. */
    if (_guardando) return _guardando;
    _guardando = _guardarTodoYa(onPaso).finally(() => { _guardando = null; });
    return _guardando;
  }

  async function _guardarTodoYa(onPaso) {
    const paso = (fase, extra) => {
      if (typeof onPaso === 'function') { try { onPaso(Object.assign({ fase }, extra || {})); } catch (e) {} }
    };
    const inf = { ok: true, cambios: 0, fotos: 0, fotosFallaron: 0, secciones: [],
                  base: false, baseMotivo: '', recibidos: 0, faltan: [] };

    if (!_claveEnvio()) {
      return Object.assign(inf, { ok: false, faltan: ['no hay sesión: entra con tu nombre y clave'] });
    }

    /* Si este equipo solo tiene la lista del cliente, primero se completa:
       con media base no se puede guardar la base entera. */
    if (meta.baselineParcial) {
      paso('completando');
      await completarBase().catch(() => {});
    }

    // 1) cambios sueltos
    paso('cambios');
    const r0 = await _mandarPendiente();
    inf.cambios += (r0 && r0.enviados) || 0;
    const cola = _colaGuardada();
    if (cola.length) {
      const r = await _mandarYa(cola);
      inf.cambios += (r && r.enviados) || 0;
    }

    // 2) fotos que solo están aquí
    await _cargarIndiceServidor();
    if (servidorActivo) {
      const pend = _fotosSoloAqui();
      for (let i = 0; i < pend.length; i++) {
        paso('fotos', { hechas: i, total: pend.length });
        const ok = await _subirFotoServidor(pend[i], imagenes.get(pend[i]));
        if (ok) inf.fotos++; else inf.fotosFallaron++;
      }
    }

    // 3) lo compartido que no llegó
    paso('ajustes');
    if (Object.keys(_provPendientes()).length) {
      if (await _bajarProveedores().catch(() => false)) inf.secciones.push('proveedores');
    }
    if (meta.equivSinMandar) {
      if (await _mandarEquiv()) inf.secciones.push('equivalentes');
    }
    if (meta.combosSinMandar) {
      if (await _mandarCombos()) inf.secciones.push('combos');
    }
    for (const k of Object.keys(SECC)) {
      if (meta[SECC[k].flag] && await _mandarSeccion(k)) inf.secciones.push(SECC[k].nombre);
    }

    // 4) la base entera, solo si hace falta
    await _metaBaseServidor();
    const motivo = _motivoBase();
    if (motivo) {
      inf.baseMotivo = motivo;
      const r = await guardarBaseEnServidor((p) => paso('base', {
        etapa: p.fase, parte: p.parte, partes: p.partes, enviados: p.enviados, total: p.total }));
      if (r && r.ok) inf.base = true;
      else inf.faltan.push('la base no se pudo guardar (' + ((r && r.motivo) || 'red') + ')');
    }

    // 5) lo de los demás
    paso('trayendo');
    try { const s = await sincronizar(); inf.recibidos = (s && s.recibidos) || 0; } catch (e) {}

    // lo que, aun así, sigue sin llegar
    const quedan = pendientesDelCliente();
    if (quedan.cola) inf.faltan.push(quedan.cola + ' cambio(s) sin mandar');
    if (inf.fotosFallaron) inf.faltan.push(inf.fotosFallaron + ' foto(s) no se pudieron subir');
    if (quedan.secciones.length) inf.faltan.push('no llegó: ' + quedan.secciones.join(', '));
    if (quedan.baseParcial) {
      inf.faltan.push('este equipo tiene la base a medias; se completa sola en cuanto entres');
    }
    inf.ok = !inf.faltan.length;
    paso('listo', { informe: inf });
    emitir('guardado', inf);
    return inf;
  }

  /* Para las pantallas: ¿esto se está compartiendo o no? */
  function estadoSincronizacion() {
    return {
      activo: invActivo,
      /* Mientras esto sea false, la pantalla no debe decir "solo en este
         equipo": todavía se está preguntando. Decirlo antes de tiempo hace
         que alguien crea que tiene que publicar cuando no. */
      comprobado: invComprobado,
      actualizado: invEstado.actualizado,
      enServidor: invEstado.count,
      tope: invEstado.tope,
      pendientes: _colaGuardada().length,
      error: invEstado.error,
      lleno: invEstado.error === 'lleno',
    };
  }

  /* Recoger ahora mismo lo que hayan hecho los demás (botón "actualizar"). */
  async function sincronizar(opciones) {
    const op = opciones || {};
    await _mandarPendiente();      // primero lo de uno, para no pisarlo luego
    await _reintentarCola();

    /* ¿Subieron una base nueva desde otro equipo? Va ANTES de los cambios
       sueltos, porque esos se aplican encima de ella. Al abrir la pantalla
       puede que todavía no hubiera clave; ahora normalmente ya la hay. */
    let base = 0;
    if (op.base !== false) {
      try { base = await _bajarBaseServidor({ publica: !!op.publica }); } catch (e) { base = 0; }
    }
    const n = await _bajarCambiosServidor();
    await _bajarProveedores().catch(() => {});
    await _bajarEquiv().catch(() => {});
    await _bajarCombos().catch(() => {});
    await _bajarSeccion('marcas').catch(() => {});
    await _bajarSeccion('variantes').catch(() => {});
    return { recibidos: n, base, estado: estadoSincronizacion() };
  }

  /* ==================== FOTOS EN EL SERVIDOR (automático) ================
     Si el sitio tiene la función de fotos (Netlify Blobs), las fotos se suben
     solas y se ven en todos los dispositivos sin publicar ni resubir nada.
     Si no está disponible, todo sigue funcionando con el método manual.       */
  function setClaveServidor(c) {
    claveServidor = String(c || '');
    _reintentarBaseConClave();     // ya se puede pedir la base entera del sitio
  }
  function servidorDisponible() { return servidorActivo; }

  /* ---------------------- Clave para subir fotos -------------------------
     La clave de ENTRADA de cada empleado viaja en usuarios.js, que cualquiera
     puede abrir desde el navegador. Por eso subir fotos usa una clave aparte
     (la variable FSJ_CLAVE de Netlify) que NO está en ningún archivo del
     sitio: se escribe una vez en cada equipo y queda guardada aquí.
     Si no se ha configurado ninguna, se sigue usando la del empleado para no
     romper lo que ya funcionaba.                                          */
  function setClaveFotos(c) {
    claveFotos = String(c || '').trim();
    try {
      if (claveFotos) localStorage.setItem(LS_CLAVE_FOTOS, claveFotos);
      else localStorage.removeItem(LS_CLAVE_FOTOS);
    } catch (e) {}
    _reintentarBaseConClave();
    return claveFotos;
  }
  function getClaveFotos() { return claveFotos; }
  function tieneClaveFotos() { return !!claveFotos; }
  function _claveEnvio() { return claveFotos || claveServidor; }

  async function _cargarIndiceServidor() {
    try {
      const r = await fetch(API_FOTOS, { cache: 'no-store' });
      if (!r.ok) return false;
      const d = await r.json();
      if (!d || !Array.isArray(d.items)) return false;
      fotosServidor = new Set(d.items.map(String));
      fotosMas = (d.mas && typeof d.mas === 'object') ? d.mas : {};
      fotosVer = (d.ver && typeof d.ver === 'object') ? d.ver : {};
      servidorActivo = true;
      await _descartarFotosQuitadas(d.quitadas);
      return true;
    } catch (e) { return false; }
  }

  /* Si en el sitio a un producto se le quitaron o movieron las fotos DESPUÉS
     de que este equipo guardara su copia, esa copia ya no vale: se borra.
     Si no, Guardar la volvía a subir y la foto regresaba al ITEM de donde se
     quitó (justo lo que hay que evitar al reparar productos cruzados). */
  async function _descartarFotosQuitadas(quitadas) {
    if (!quitadas || typeof quitadas !== 'object') return 0;
    const fuera = [];
    imagenes.forEach((_, k) => {
      const q = Number(quitadas[k]) || 0;
      if (q && !fotosServidor.has(k) && (imagenesT.get(k) || 0) < q) fuera.push(k);
    });
    if (!fuera.length) return 0;
    try {
      const st = store(COLS.imagenes, 'readwrite');
      for (const k of fuera) st.delete(k);
      await txDone(st.transaction);
    } catch (e) { return 0; }
    for (const k of fuera) { imagenes.delete(k); imagenesT.delete(k); }
    return fuera.length;
  }

  let _ultimoErrorServidor = '';
  // '' = todo bien | 'clave' = la clave de fotos no sirve | 'red' = no se pudo conectar
  function ultimoErrorServidor() { return _ultimoErrorServidor; }

  function _dataUriABlob(dataUri) {
    const [cab, b64] = String(dataUri).split(',');
    const tipo = (/data:([^;]+)/.exec(cab) || [, 'image/jpeg'])[1];
    const bin = atob(b64);
    const u = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i);
    return new Blob([u], { type: tipo });
  }

  /* Con cada foto el sitio guarda el NOMBRE que tenía el producto al subirla.
     Si un día ese ITEM pasa a ser otro producto, se nota: la foto dice
     «llave de paso» y el producto «careta». Lo usa «Reparar productos». */
  function _nombreParaFoto(item) {
    const p = byItem.get(String(item));
    return encodeURIComponent(String((p && p.nombre) || '').slice(0, 100));
  }

  // Sube la foto al servidor. Devuelve true si quedó guardada allí.
  async function _subirFotoServidor(item, dataUri) {
    if (!servidorActivo) return false;
    try {
      const tipo = (/^data:([^;,]+)/i.exec(String(dataUri)) || [, 'image/jpeg'])[1];
      const r = await fetch(API_FOTOS + '/' + encodeURIComponent(item), {
        method: 'POST',
        headers: { 'content-type': tipo, 'x-fsj-clave': _claveEnvio(), 'x-fsj-nombre': _nombreParaFoto(item) },
        body: _dataUriABlob(dataUri),
      });
      if (!r.ok) { _ultimoErrorServidor = (r.status === 401 || r.status === 403) ? 'clave' : 'red'; return false; }
      _ultimoErrorServidor = '';
      fotosServidor.add(String(item));
      const d = await r.json().catch(() => null);
      if (d) _anotarFotos(item, d);
      return true;
    } catch (e) { _ultimoErrorServidor = 'red'; return false; }
  }

  /* Lo que contesta el sitio al tocar las fotos de un producto: cuántas le
     quedan y su versión nueva. */
  function _anotarFotos(item, d) {
    const k = String(item);
    const n = Number(d && d.fotos);
    if (!isFinite(n)) return;
    if (n > 0) fotosServidor.add(k); else fotosServidor.delete(k);
    if (n > 1) fotosMas[k] = n; else delete fotosMas[k];
    if (d.ver) fotosVer[k] = d.ver; else if (n <= 0) delete fotosVer[k];
  }

  async function _borrarFotoServidor(item, n) {
    if (!servidorActivo) return false;
    try {
      const r = await fetch(API_FOTOS + '/' + encodeURIComponent(item) + (n > 1 ? '/' + n : ''), {
        method: 'DELETE', headers: { 'x-fsj-clave': _claveEnvio() },
      });
      if (r.ok) {
        const d = await r.json().catch(() => null);
        /* Si tenía más fotos, la 2 pasa a ser la principal: el producto
           sigue teniendo foto en el sitio. */
        if (d && d.fotos !== undefined) _anotarFotos(item, d);
        else fotosServidor.delete(String(item));
        return true;
      }
    } catch (e) {}
    return false;
  }

  // Peso aproximado de las fotos guardadas (para avisar antes de publicar).
  function pesoImagenes() {
    let bytes = 0;
    imagenes.forEach((v) => { bytes += v.length * 0.75; });
    return { fotos: imagenes.size, mb: +(bytes / 1048576).toFixed(1) };
  }
  async function quitarImagen(item) {
    const key = String(item);
    await guardar(COLS.imagenes, (st) => st.delete(key));
    imagenes.delete(key);
    imagenesT.delete(key);
    await _borrarFotoServidor(key, 1);
    meta.cambioSinPublicar = Date.now();
    await saveMeta();
    emitir('imagen', { item: key });
    return true;
  }
  // Devuelve la foto: la local (data URI) o, si no está, la del servidor (URL).
  function getImagen(item) {
    const k = String(item);
    const local = imagenes.get(k);
    if (local) return local;
    if (fotosServidor.has(k)) return _urlFoto(k, 1);
    return null;
  }
  function _urlFoto(k, n) {
    const v = fotosVer[k];
    return API_FOTOS + '/' + encodeURIComponent(k) + (n > 1 ? '/' + n : '') + (v ? '?v=' + v : '');
  }

  /* ======================= HASTA 3 FOTOS POR PRODUCTO ====================
     La principal es la de siempre: se guarda en este equipo y en el sitio, y
     funciona sin internet. La 2 y la 3 son para ver el producto de más
     cerca en su ficha del catálogo; esas van DIRECTAS al sitio (no se
     quedan en el equipo), así que para subirlas hace falta internet.     */
  const MAX_FOTOS_PRODUCTO = 3;

  function cuantasFotos(item) {
    const k = String(item);
    const hay = imagenes.has(k) || fotosServidor.has(k);
    if (!hay) return 0;
    const m = Number(fotosMas[k]) || 0;
    return fotosServidor.has(k) && m > 1 ? Math.min(m, MAX_FOTOS_PRODUCTO) : 1;
  }
  /* Las fotos del producto, en orden: la principal primero. */
  function fotosDe(item) {
    const k = String(item);
    const n = cuantasFotos(k);
    const l = [];
    if (!n) return l;
    l.push(getImagen(k));
    for (let i = 2; i <= n; i++) l.push(_urlFoto(k, i));
    return l;
  }

  async function subirFotoExtra(item, file) {
    const k = String(item);
    if (!byItem.get(k)) throw new Error('El producto ya no está en el inventario (ITEM ' + k + ').');
    /* Sin principal, la primera que se sube ES la principal. */
    if (!cuantasFotos(k)) return guardarImagen(k, file);
    if (!_claveEnvio()) throw new Error('Entra con tu nombre y clave para subir fotos.');
    await _cargarIndiceServidor();
    if (!servidorActivo) throw new Error('El sitio no responde: las fotos 2 y 3 necesitan internet. Inténtalo en un momento.');
    /* La principal que solo estuviera en este equipo sube primero: si no, la
       nueva quedaría de principal en el sitio. */
    if (!fotosServidor.has(k) && imagenes.has(k)) {
      if (!(await _subirFotoServidor(k, imagenes.get(k)))) {
        throw new Error('No se pudo subir la foto principal primero. Revisa el internet.');
      }
    }
    const n = cuantasFotos(k);
    if (n >= MAX_FOTOS_PRODUCTO) throw new Error('Ya tiene ' + MAX_FOTOS_PRODUCTO + ' fotos. Quita una para poner otra.');
    const data = await _procesarImagen(file);
    const tipo = (/^data:([^;,]+)/i.exec(String(data)) || [, 'image/jpeg'])[1];
    let r;
    try {
      r = await fetch(API_FOTOS + '/' + encodeURIComponent(k) + '/' + (n + 1), {
        method: 'POST',
        headers: { 'content-type': tipo, 'x-fsj-clave': _claveEnvio(), 'x-fsj-nombre': _nombreParaFoto(k) },
        body: _dataUriABlob(data),
      });
    } catch (e) { throw new Error('No se pudo conectar con el sitio. Revisa el internet.'); }
    const d = await r.json().catch(() => null);
    if (!r.ok) {
      if (r.status === 401 || r.status === 403) throw new Error('Tu clave no fue aceptada.');
      throw new Error((d && d.error) ? 'El sitio dijo: ' + d.error : 'No se pudo subir la foto.');
    }
    _anotarFotos(k, d);
    tocar(k);
    emitir('imagen', { item: k, servidor: true, n: d && d.n });
    return { ok: true, n: d && d.n, fotos: cuantasFotos(k) };
  }

  /* Quita la foto n (1 = la principal). Las de detrás se corren. */
  async function quitarFoto(item, n) {
    const k = String(item);
    n = Number(n) || 1;
    if (n === 1) return quitarImagen(k);
    if (!_claveEnvio()) throw new Error('Entra con tu nombre y clave para quitar fotos.');
    await _cargarIndiceServidor();
    if (!(await _borrarFotoServidor(k, n))) throw new Error('No se pudo quitar la foto. Revisa el internet.');
    emitir('imagen', { item: k });
    return true;
  }
  function tieneImagen(item) {
    const k = String(item);
    return imagenes.has(k) || fotosServidor.has(k);
  }
  function fotoEnServidor(item) { return fotosServidor.has(String(item)); }

  /* ------------------------ Destacados (showcase) ------------------------ */
  async function setDestacado(item, valor) {
    const p = byItem.get(String(item));
    if (!p) return false;
    p.destacado = !!valor;
    p.tocadoEn = Date.now();
    await guardar(COLS.productos, (st) => st.put(p));
    meta.cambioSinPublicar = Date.now();
    saveMeta();
    _editado(p);
    emitir('destacado', { item: p.item, valor: p.destacado });
    _empujar([{ item: p.item, destacado: p.destacado }]);
    return true;
  }

  /* ------------- Actividad reciente (modificados o vistos) ---------------
     Marca el producto como "tocado" para el showcase del inicio: se apunta
     cuando se cambia el precio, se sube una foto, se destaca o cuando un
     cliente lo abre/agrega en el catálogo.                                 */
  let _pendienteVisto = null;
  async function tocar(item) {
    const p = byItem.get(String(item));
    if (!p) return false;
    p.tocadoEn = Date.now();
    try { await guardar(COLS.productos, (st) => st.put(p)); } catch (e) { return false; }
    return true;
  }
  // Versión ligera para el catálogo público: agrupa las escrituras.
  function marcarVisto(item) {
    const p = byItem.get(String(item));
    if (!p) return;
    p.tocadoEn = Date.now();
    clearTimeout(_pendienteVisto);
    _pendienteVisto = setTimeout(function () {
      try { store(COLS.productos, 'readwrite').put(p); } catch (e) {}
    }, 400);
  }

  /* ============ ETIQUETAS: QUÉ SE IMPRIMIÓ Y CON QUÉ PRECIO =============
     El problema de verdad no es imprimir, es saber a QUÉ le falta etiqueta.
     Un producto puede estar en la góndola con un precio viejo pegado y nadie
     se entera hasta que un cliente reclama en caja.

     Se guardan dos cosas por producto: cuándo se imprimió su etiqueta y con
     qué precio salió. Comparando ese precio con el de hoy se sabe si la que
     está pegada sirve o hay que cambiarla.                                 */
  function estadoEtiqueta(p) {
    if (!p) return { estado: 'nunca', desde: 0, precio: 0 };
    const cuando = Number(p.etiquetaEn) || 0;
    if (!cuando) return { estado: 'nunca', desde: 0, precio: 0 };
    const impreso = numOf(p.etiquetaPrecio);
    const ahora = numOf(p.precio);
    /* Se comparan en centavos: 3.4 y 3.40 son el mismo precio. */
    if (Math.round(impreso * 100) !== Math.round(ahora * 100)) {
      return { estado: 'desfasada', desde: cuando, precio: impreso, ahora: ahora };
    }
    return { estado: 'ok', desde: cuando, precio: impreso };
  }

  /* Se llama al imprimir o exportar: deja constancia de con qué precio salió
     cada etiqueta. Si se imprime y no se marca, esto no sirve de nada. */
  async function marcarEtiqueta(items) {
    const lista = Array.isArray(items) ? items : [items];
    const tocados = [], paraCompartir = [];
    for (const it of lista) {
      const p = byItem.get(String(it && it.item != null ? it.item : it));
      if (!p) continue;
      p.etiquetaEn = Date.now();
      p.etiquetaPrecio = numOf(p.precio);
      await guardar(COLS.productos, (st) => st.put(p));
      tocados.push(p.item);
      paraCompartir.push({ item: p.item, etiquetaEn: p.etiquetaEn, etiquetaPrecio: p.etiquetaPrecio });
    }
    if (paraCompartir.length) {
      await loadAll();
      /* Se comparte para que no se reimprima en otro equipo lo que aquí ya se
         imprimió. Si el servidor todavía no conoce estos campos, los descarta
         y no pasa nada: cada equipo conserva los suyos. */
      _empujar(paraCompartir);
      emitir('etiqueta', { items: tocados });
    }
    return tocados.length;
  }

  /* A qué le falta etiqueta. `motivo`: 'nunca' | 'desfasada' | 'todos'. */
  function sinEtiqueta(q, limite, motivo) {
    const cual = motivo || 'todos';
    const texto = String(q || '').trim();
    const out = [];
    for (const p of productos) {
      if (p.activo === false) continue;
      if (!(numOf(p.precio) > 0)) continue;          // sin precio no hay etiqueta que poner
      const e = estadoEtiqueta(p);
      if (e.estado === 'ok') continue;
      if (cual !== 'todos' && e.estado !== cual) continue;
      out.push(Object.assign({}, p, { _etiqueta: e }));
    }
    const lista = texto ? _filtrarTexto(out, texto) : out;
    /* Primero las desfasadas: esas están MAL pegadas, no solo ausentes. */
    lista.sort((a, b) => {
      if (a._etiqueta.estado !== b._etiqueta.estado) return a._etiqueta.estado === 'desfasada' ? -1 : 1;
      return numOf(b.existencia) - numOf(a.existencia);
    });
    return lista.slice(0, limite || 200);
  }

  function _filtrarTexto(lista, q) {
    const pal = palabrasDe(q);
    if (!pal.length) return lista;
    return lista.filter((p) => coincideTexto(
      (p.nombre || '') + ' ' + p.item + ' ' + (p.categoria || '') +
      ' ' + (p.codigo || '') + ' ' + (p.marca || ''), pal));
  }

  /* ==================== PROVEEDORES (por marca) =========================
     El reporte de FelTec no trae proveedor: trae ITEM, producto, categoría,
     existencias y precios, y nada más. Pero en la práctica cada marca se le
     compra a alguien, así que el pedido se puede partir por proveedor con
     una tabla marca -> proveedor.

     La tabla NO es de cada equipo, es de la ferretería: si Diego le pone
     proveedor a TRUPER, Carlos tiene que verlo. Vive en el sitio
     (/api/config) y aquí se guarda una copia para poder trabajar aunque no
     haya internet. Al escribir se manda SOLO lo que cambió, para que dos
     personas asignando marcas distintas a la vez no se borren una a otra. */
  const API_CONFIG = '/api/config';
  let provEstado = { comprobado: false, compartida: false, actualizado: '', por: '' };

  function proveedores() { return Object.assign({}, meta.proveedores || {}); }
  function estadoProveedores() {
    return Object.assign({}, provEstado,
      { pendientes: Object.keys(meta.provPendientes || {}).length });
  }

  function _provPendientes() { return Object.assign({}, meta.provPendientes || {}); }

  /* Lo que se asignó sin internet. Si al bajar la tabla del sitio se pisara
     sin más, ese trabajo se perdería en silencio: se vuelve a poner encima y
     se reintenta mandarlo. */
  async function _mandarPendientesProv() {
    const pend = _provPendientes();
    if (!Object.keys(pend).length) return true;
    const ok = await _mandarProveedores({ cambios: pend }, true);
    if (ok) { meta.provPendientes = {}; await saveMeta(); }
    return ok;
  }

  async function _bajarProveedores() {
    const clave = _claveEnvio();
    if (!clave) return false;
    try {
      const r = await fetch(API_CONFIG, { headers: { 'x-fsj-clave': clave }, cache: 'no-store' });
      if (!r.ok) throw new Error('http ' + r.status);
      const d = await r.json();
      if (!d || !d.ok) throw new Error('respuesta rara');

      const delSitio = d.proveedores || {};
      const pend = _provPendientes();
      /* Lo pendiente manda sobre lo del sitio: es más nuevo, todavía no ha
         llegado. Lo demás viene tal cual del sitio. */
      for (const m of Object.keys(pend)) {
        if (pend[m]) delSitio[m] = pend[m]; else delete delSitio[m];
      }
      await asegurarMeta();
      meta.proveedores = delSitio;
      provEstado = { comprobado: true, compartida: true,
                     actualizado: d.actualizado || '', por: d.por || '' };
      await saveMeta();
      await _mandarPendientesProv();
      emitir('proveedores', { total: Object.keys(meta.proveedores).length, delSitio: true });
      return true;
    } catch (e) {
      provEstado = Object.assign({}, provEstado, { comprobado: true, compartida: false });
      return false;
    }
  }

  async function _mandarProveedores(cuerpo, sinReencolar) {
    const clave = _claveEnvio();
    if (!clave) return false;
    try {
      const r = await fetch(API_CONFIG, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(Object.assign({ clave }, cuerpo)),
      });
      const d = await r.json().catch(() => null);
      if (!r.ok || !d || !d.ok) throw new Error((d && d.error) || ('http ' + r.status));
      /* Se toma lo que devolvió el servidor, no lo que mandamos: si otro
         equipo asignó algo mientras tanto, viene incluido. */
      meta.proveedores = d.proveedores || {};
      provEstado = { comprobado: true, compartida: true,
                     actualizado: d.actualizado || '', por: d.por || '' };
      await saveMeta();
      return true;
    } catch (e) {
      provEstado = Object.assign({}, provEstado, { comprobado: true, compartida: false });
      /* No llegó: se apunta para reintentarlo. `sinReencolar` es para el
         propio reintento, que si no se estaría reencolando a sí mismo. */
      if (!sinReencolar && cuerpo && cuerpo.cambios) {
        meta.provPendientes = Object.assign(_provPendientes(), cuerpo.cambios);
        await saveMeta();
      }
      return false;
    }
  }

  async function setProveedorDeMarca(marca, proveedor) {
    const m = upper(marca);
    if (!m) return false;
    const v = String(proveedor || '').trim();
    /* Primero aquí, para que la pantalla responda al momento; después al
       sitio. Si el sitio no está, queda guardado en el equipo igual. */
    await asegurarMeta();
    const mapa = Object.assign({}, meta.proveedores || {});
    if (v) mapa[m] = v; else delete mapa[m];
    meta.proveedores = mapa;
    await saveMeta();
    const cambios = {}; cambios[m] = v;
    await _mandarProveedores({ cambios });
    emitir('proveedores', { marca: m, proveedor: v });
    return true;
  }

  async function setProveedores(mapa) {
    await asegurarMeta();
    const limpio = {};
    for (const k of Object.keys(mapa || {})) {
      const m = upper(k), v = String(mapa[k] || '').trim();
      if (m && v) limpio[m] = v;
    }
    meta.proveedores = limpio;
    await saveMeta();
    /* Cargar un archivo sí reemplaza la tabla entera: es lo que se pidió. */
    await _mandarProveedores({ reemplazar: true, proveedores: limpio });
    emitir('proveedores', { total: Object.keys(limpio).length });
    return Object.keys(limpio).length;
  }

  const SIN_PROVEEDOR = '(sin proveedor asignado)';

  /* ================= VARIOS PROVEEDORES, Y POR PRODUCTO ================
     A casi todo le venden varios, y se le compra al que mejor esté en ese
     momento. Antes solo cabía uno por marca, así que había que elegir de
     antemano y el pedido salía siempre con el mismo.

     Se guardan separados por « | » en el mismo sitio de siempre, para no
     partir en dos la tabla que ya comparten los equipos.

     Y hay productos que no siguen a su marca —la misma marca la traen dos
     distribuidores, o una cosa suelta se la compramos solo a uno—. Esos se
     apuntan por producto, con la clave «#ITEM», y mandan sobre la marca. */
  const SEPARA_PROV = ' | ';
  function _listaProv(txt) {
    return String(txt || '').split('|').map((x) => x.trim()).filter(Boolean);
  }
  function _clave(item) { return '#' + upper(item); }

  function proveedoresDeMarca(marca) {
    const m = upper(marca);
    return _listaProv(meta.proveedores && meta.proveedores[m]);
  }
  /* Los de un producto concreto: los suyos si los tiene, y si no los de su
     marca. Es lo que se usa al partir el pedido. */
  function proveedoresDeProducto(p) {
    if (!p) return [];
    const propios = _listaProv(meta.proveedores && meta.proveedores[_clave(p.item)]);
    return propios.length ? propios : proveedoresDeMarca(p.marca);
  }
  function tieneProveedorPropio(item) {
    return _listaProv(meta.proveedores && meta.proveedores[_clave(item)]).length > 0;
  }

  async function setProveedoresDeMarca(marca, lista) {
    const m = upper(marca);
    if (!m) return false;
    return _guardarProv(m, lista);
  }
  async function setProveedoresDeProducto(item, lista) {
    const k = _clave(item);
    if (k === '#') return false;
    return _guardarProv(k, lista);
  }

  async function _guardarProv(clave, lista) {
    const limpia = (Array.isArray(lista) ? lista : _listaProv(lista))
      .map((x) => String(x || '').trim()).filter(Boolean);
    /* Sin repetidos, respetando el orden: el primero es el de cabecera. */
    const vistos = new Set(), fin = [];
    for (const x of limpia) { const k = x.toUpperCase();
      if (!vistos.has(k)) { vistos.add(k); fin.push(x); } }
    const v = fin.join(SEPARA_PROV);

    await asegurarMeta();
    const mapa = Object.assign({}, meta.proveedores || {});
    if (v) mapa[clave] = v; else delete mapa[clave];
    meta.proveedores = mapa;
    await saveMeta();
    const cambios = {}; cambios[clave] = v;
    await _mandarProveedores({ cambios });
    emitir('proveedores', { clave, proveedores: fin });
    return true;
  }

  /* El de cabecera de una marca: el primero de la lista. Se conserva porque
     hay pantallas que solo enseñan uno. */
  /* ==================== PRODUCTOS QUE SON LO MISMO =====================
     Media ferretería vende la misma cosa con tres nombres: la llave para
     chorro de media es la misma la traiga VALCOBRE, GATO o DUCAS. Para
     pedir bien hay que mirarlos JUNTOS: si de uno quedan dos y del otro
     veinte, no hace falta pedir nada, y por separado el sugerido pediría.

     Un grupo es {id, nombre, items:[...]}. Un producto está en un grupo como
     mucho. Viven en el sitio, en su propia sección, porque son del negocio y
     no de un equipo.

     Vienen sembrados de fábrica —se sacaron del inventario por parecido de
     nombre— y se corrigen a mano: la semilla es un punto de partida, no la
     verdad.                                                              */
  let EQUIV = { grupos: [] };
  let equivEstado = { comprobado: false, compartida: false, actualizado: '', por: '' };
  let _equivSembrada = false;

  function equivalencias() { return EQUIV.grupos.map((g) => Object.assign({}, g)); }
  function grupoDe(item) {
    const k = String(item);
    return EQUIV.grupos.find((g) => g.items.indexOf(k) >= 0) || null;
  }
  /* Los hermanos de un producto: los demás del grupo, ya como productos. */
  function equivalentesDe(item) {
    const g = grupoDe(item);
    if (!g) return [];
    return g.items.filter((x) => x !== String(item))
      .map((x) => byItem.get(x)).filter(Boolean);
  }
  function estadoEquivalencias() { return Object.assign({}, equivEstado); }

  function _idNuevo() {
    let n = 1;
    const usados = new Set(EQUIV.grupos.map((g) => g.id));
    while (usados.has('g' + n)) n++;
    return 'g' + n;
  }

  /* Poner productos en un grupo. Si ya estaban en otro, salen de aquel: un
     producto no puede ser dos cosas a la vez. */
  async function setGrupoEquivalente(nombre, items, id) {
    const lista = (Array.isArray(items) ? items : [items])
      .map((x) => String(x).trim()).filter(Boolean);
    const nom = String(nombre || '').trim().slice(0, 120);
    if (!lista.length || !nom) return false;

    const grupos = EQUIV.grupos.filter((g) => g.id !== id).map((g) => ({
      id: g.id, nombre: g.nombre,
      items: g.items.filter((x) => lista.indexOf(x) < 0),
    })).filter((g) => g.items.length > 1);

    grupos.push({ id: id || _idNuevo(), nombre: nom, items: lista });
    EQUIV = { grupos };
    await _guardarEquiv();
    emitir('equivalencias', { grupos: grupos.length });
    return true;
  }

  async function quitarDeGrupo(item) {
    const k = String(item);
    const grupos = EQUIV.grupos.map((g) => ({
      id: g.id, nombre: g.nombre, items: g.items.filter((x) => x !== k),
    })).filter((g) => g.items.length > 1);
    EQUIV = { grupos };
    await _guardarEquiv();
    emitir('equivalencias', { grupos: grupos.length });
    return true;
  }

  async function borrarGrupo(id) {
    EQUIV = { grupos: EQUIV.grupos.filter((g) => g.id !== id) };
    await _guardarEquiv();
    emitir('equivalencias', { grupos: EQUIV.grupos.length });
    return true;
  }

  async function _guardarEquiv() {
    meta.equivalencias = EQUIV;
    await saveMeta();
    await _mandarEquiv();
  }

  async function _mandarEquiv() {
    const clave = _claveEnvio();
    if (!clave) { equivEstado.compartida = false; return false; }
    try {
      const r = await fetch(API_CONFIG, {
        method: 'POST', headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ clave, que: 'equivalencias', datos: EQUIV }),
      });
      const d = await r.json().catch(() => null);
      if (!r.ok || !d || !d.ok) throw new Error((d && d.error) || ('http ' + r.status));
      equivEstado = { comprobado: true, compartida: true,
                      actualizado: d.actualizado || '', por: d.por || '' };
      if (meta.equivSinMandar) { meta.equivSinMandar = 0; await saveMeta(); }
      return true;
    } catch (e) {
      equivEstado = Object.assign({}, equivEstado, { comprobado: true, compartida: false });
      /* Se apunta que hay cambios de aquí sin mandar, para que «Guardar» los
         mande —y no confunda esto con un simple fallo al leer, en el que
         mandar la copia de aquí pisaría lo que cambiaron los demás—. */
      meta.equivSinMandar = Date.now(); await saveMeta();
      return false;
    }
  }

  async function _bajarEquiv() {
    /* Se leen también sin clave: el catálogo del cliente los usa para
       sugerir «otra marca». Sin clave solo se lee; nunca se siembra ni se
       manda nada. */
    const clave = _claveEnvio();
    try {
      const r = await fetch(API_CONFIG + '?que=equivalencias',
        { headers: clave ? { 'x-fsj-clave': clave } : {}, cache: 'no-store' });
      if (!r.ok) throw new Error('http ' + r.status);
      const d = await r.json();
      if (!d || !d.ok) throw new Error('respuesta rara');
      if (!clave) {
        if (d.datos && Array.isArray(d.datos.grupos)) {
          EQUIV = { grupos: d.datos.grupos.filter((g) => g && g.id && Array.isArray(g.items)) };
        }
        return true;
      }
      if (meta.equivSinMandar) {
        /* Lo de aquí no llegó la otra vez: gana, y se manda ahora. Lo que
           diga el envío es lo que vale para el estado. */
        return await _mandarEquiv();
      } else if (d.datos && Array.isArray(d.datos.grupos)) {
        EQUIV = { grupos: d.datos.grupos.filter((g) => g && g.id && Array.isArray(g.items)) };
        await asegurarMeta();
        meta.equivalencias = EQUIV;
        await saveMeta();
      } else if (!EQUIV.grupos.length) {
        /* El sitio no tiene nada todavía: se siembra con lo que vino de
           fábrica y se sube, para que los demás equipos lo encuentren ya. */
        await _sembrarEquiv();
      }
      equivEstado = { comprobado: true, compartida: true,
                      actualizado: d.actualizado || '', por: d.por || '' };
      return true;
    } catch (e) {
      equivEstado = Object.assign({}, equivEstado, { comprobado: true, compartida: false });
      return false;
    }
  }

  async function _sembrarEquiv() {
    if (_equivSembrada) return 0;
    _equivSembrada = true;
    try {
      const r = await fetch('./equivalencias-semilla.json', { cache: 'no-store' });
      if (!r.ok) return 0;
      const d = await r.json();
      if (!d || !Array.isArray(d.grupos) || !d.grupos.length) return 0;
      /* Solo los que de verdad existen aquí: la semilla se hizo con el
         inventario de un día concreto y desde entonces hay bajas. */
      const grupos = d.grupos.map((g) => ({
        id: g.id, nombre: String(g.nombre || '').slice(0, 120),
        items: (g.items || []).map(String).filter((x) => byItem.has(x)),
      })).filter((g) => g.items.length > 1);
      if (!grupos.length) return 0;
      EQUIV = { grupos };
      await asegurarMeta();
      meta.equivalencias = EQUIV;
      await saveMeta();
      await _mandarEquiv();
      emitir('equivalencias', { grupos: grupos.length, semilla: true });
      return grupos.length;
    } catch (e) { return 0; }
  }

  /* ============== SE VENDE POR VARILLA Y POR QUINTAL ==================
     Muchas cosas se venden de dos formas y a precio distinto: el hierro
     corrugado de 3/8 se vende por varilla o por quintal, y el quintal son
     catorce varillas. El catálogo solo sabía enseñar un precio, así que el
     cliente veía el de la varilla y llamaba para preguntar el del quintal.

     Cada presentación es {nombre, cantidad, precio}: cómo se llama, cuántas
     unidades lleva y cuánto cuesta ENTERA (no por unidad). El precio suelto
     del producto sigue siendo el de una unidad.

     Se guardan dentro del producto como texto, porque así viajan por el
     mismo camino que el resto de la ficha y llegan solas a los demás
     equipos y al catálogo, sin publicar nada.                            */
  const MAX_PRESENTACIONES = 6;

  function presentacionesDe(p) {
    const o = (p && typeof p === 'object') ? p : byItem.get(String(p));
    if (!o) return [];
    let l = [];
    try { l = JSON.parse(o.presentaciones || '[]'); } catch (e) { return []; }
    if (!Array.isArray(l)) return [];
    return l.map((x) => ({
      nombre: String((x && x.nombre) || '').slice(0, 40),
      cantidad: numOf(x && x.cantidad),
      precio: numOf(x && x.precio),
    })).filter((x) => x.nombre && x.cantidad > 0 && x.precio > 0)
      .slice(0, MAX_PRESENTACIONES);
  }

  /* Lo que ahorra comprar la presentación entera en vez de unidad a unidad.
     Es lo que hace que valga la pena enseñarla. */
  function ahorroPresentacion(p, pres) {
    const suelto = numOf(p && p.precio) * numOf(pres && pres.cantidad);
    if (suelto <= 0 || numOf(pres.precio) <= 0) return 0;
    return Math.max(0, suelto - numOf(pres.precio));
  }

  async function setPresentaciones(item, lista) {
    const p = byItem.get(String(item));
    if (!p) return false;
    const limpia = (Array.isArray(lista) ? lista : []).map((x) => ({
      nombre: String((x && x.nombre) || '').trim().slice(0, 40),
      cantidad: numOf(x && x.cantidad),
      precio: numOf(x && x.precio),
    })).filter((x) => x.nombre && x.cantidad > 0 && x.precio > 0)
      .slice(0, MAX_PRESENTACIONES);

    const txt = limpia.length ? JSON.stringify(limpia) : '';
    if (String(p.presentaciones || '') === txt) return true;
    /* Tope de cordura: si no cabe, no se guarda a medias. */
    if (txt.length > 600) throw new Error('Son demasiadas presentaciones.');

    p.presentaciones = txt;
    p.tocadoEn = Date.now();
    await guardar(COLS.productos, (st) => st.put(p));
    _editado(p);
    emitir('presentaciones', { item: p.item, n: limpia.length });
    _empujar([{ item: p.item, presentaciones: txt }]);
    return true;
  }

  /* ================ COSAS QUE SE VENDEN JUNTAS =========================
     Un soldador y una careta se venden por separado, pero quien compra uno
     casi siempre necesita el otro. Un combo es: estos productos, a este
     precio, con este nombre.

     No son de un producto: son de la ferretería, así que viven en el sitio
     como los proveedores. Y son una OFERTA, o sea algo que el cliente tiene
     que poder ver: el catálogo los lee sin clave.                        */
  let COMBOS = { lista: [] };
  let combosEstado = { comprobado: false, compartida: false, actualizado: '', por: '' };

  function combos() {
    return COMBOS.lista.map((c) => Object.assign({}, c, { items: c.items.slice() }));
  }
  /* Los combos en los que entra un producto. Es lo que enseña su tarjeta. */
  function combosDe(item) {
    const k = String(item);
    return COMBOS.lista.filter((c) => c.items.some((x) => String(x.item) === k));
  }
  function estadoCombos() { return Object.assign({}, combosEstado); }

  /* Lo que costaría comprarlo suelto, para poder decir cuánto se ahorra. */
  function precioSuelto(combo) {
    if (!combo) return 0;
    let t = 0;
    for (const x of combo.items) {
      const p = byItem.get(String(x.item));
      if (!p) return 0;                       // falta uno: no se puede decir
      t += numOf(p.precio) * (numOf(x.cant) || 1);
    }
    return Math.round(t * 100) / 100;
  }

  async function setCombo(datos) {
    const d = datos || {};
    const items = (d.items || []).map((x) => ({
      item: String((x && x.item) || '').trim(),
      cant: Math.max(1, Math.round(numOf(x && x.cant) || 1)),
    })).filter((x) => x.item && byItem.has(x.item));
    const nombre = String(d.nombre || '').trim().slice(0, 80);
    const precio = numOf(d.precio);

    if (items.length < 2) throw new Error('Un combo necesita al menos dos productos.');
    if (!nombre) throw new Error('El combo necesita un nombre.');
    if (precio <= 0) throw new Error('El combo necesita un precio.');

    const id = d.id || ('c' + Date.now().toString(36));
    const combo = { id, nombre, items, precio,
                    nota: String(d.nota || '').trim().slice(0, 120),
                    hasta: String(d.hasta || '').trim().slice(0, 10) };
    COMBOS = { lista: COMBOS.lista.filter((c) => c.id !== id).concat([combo]) };
    await _guardarCombos();
    emitir('combos', { id, total: COMBOS.lista.length });
    return combo;
  }

  async function borrarCombo(id) {
    COMBOS = { lista: COMBOS.lista.filter((c) => c.id !== id) };
    await _guardarCombos();
    emitir('combos', { total: COMBOS.lista.length });
    return true;
  }

  async function _guardarCombos() {
    await asegurarMeta();
    meta.combos = COMBOS;
    await saveMeta();
    await _mandarCombos();
  }

  async function _mandarCombos() {
    const clave = _claveEnvio();
    if (!clave) { combosEstado.compartida = false; return false; }
    try {
      const r = await fetch(API_CONFIG, {
        method: 'POST', headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ clave, que: 'combos', datos: COMBOS }),
      });
      const d = await r.json().catch(() => null);
      if (!r.ok || !d || !d.ok) throw new Error((d && d.error) || ('http ' + r.status));
      combosEstado = { comprobado: true, compartida: true,
                       actualizado: d.actualizado || '', por: d.por || '' };
      if (meta.combosSinMandar) { meta.combosSinMandar = 0; await saveMeta(); }
      return true;
    } catch (e) {
      combosEstado = Object.assign({}, combosEstado, { comprobado: true, compartida: false });
      meta.combosSinMandar = Date.now(); await saveMeta();
      return false;
    }
  }

  /* Los combos se leen SIN clave: son una oferta, y el catálogo del cliente
     tiene que poder enseñarlos. */
  async function _bajarCombos() {
    try {
      const r = await fetch(API_CONFIG + '?que=combos', { cache: 'no-store' });
      if (!r.ok) throw new Error('http ' + r.status);
      const d = await r.json();
      if (!d || !d.ok) throw new Error('respuesta rara');
      if (meta.combosSinMandar && _claveEnvio()) {
        return await _mandarCombos();
      } else if (d.datos && Array.isArray(d.datos.lista)) {
        COMBOS = { lista: d.datos.lista.filter((c) => c && c.id && Array.isArray(c.items)) };
        await asegurarMeta();
        meta.combos = COMBOS;
        await saveMeta();
      }
      combosEstado = { comprobado: true, compartida: true,
                       actualizado: d.actualizado || '', por: d.por || '' };
      return true;
    } catch (e) {
      combosEstado = Object.assign({}, combosEstado, { comprobado: true, compartida: false });
      return false;
    }
  }

  /* ============ AJUSTES COMPARTIDOS QUE VE EL CLIENTE ===================
     Dos listas pequeñas que se escriben desde el panel y el catálogo lee
     sin clave:
       · marcas    -> la franja de marcas de arriba del catálogo (nombre y logo)
       · variantes -> productos que son el mismo con distinta medida (el
                      hierro corrugado de 1/4, 3/8, 1/2…): en el catálogo
                      salen en UNA tarjeta con un selector de medida.
     Igual que los combos: se guardan en el equipo, se mandan al sitio, y si
     no llegan queda apuntado y Guardar lo vuelve a mandar.               */
  const SECC = {
    marcas:    { datos: null, flag: 'marcasSinMandar', meta: 'marcasCatalogo', nombre: 'marcas' },
    variantes: { datos: null, flag: 'variantesSinMandar', meta: 'variantes', nombre: 'medidas' },
  };

  function _cargarSeccionesDeMeta() {
    for (const k of Object.keys(SECC)) {
      if (meta[SECC[k].meta] && typeof meta[SECC[k].meta] === 'object') SECC[k].datos = meta[SECC[k].meta];
    }
  }

  async function _mandarSeccion(que) {
    const s = SECC[que];
    const clave = _claveEnvio();
    /* Cuando cambia si queda pendiente, se avisa: la barra de Guardar lo
       cuenta en el momento, sin esperar a su repaso de cada 30 segundos. */
    const marcar = async (pendiente) => {
      const antes = !!meta[s.flag];
      meta[s.flag] = pendiente ? Date.now() : 0;
      await saveMeta();
      if (antes !== pendiente) emitir('pendientes', { seccion: que, pendiente });
    };
    if (!clave) { await marcar(true); return false; }
    try {
      const r = await fetch(API_CONFIG, {
        method: 'POST', headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ clave, que, datos: s.datos }),
      });
      const d = await r.json().catch(() => null);
      if (!r.ok || !d || !d.ok) throw new Error((d && d.error) || ('http ' + r.status));
      if (meta[s.flag]) await marcar(false);
      return true;
    } catch (e) {
      await marcar(true);
      return false;
    }
  }

  async function _bajarSeccion(que) {
    const s = SECC[que];
    try {
      const r = await fetch(API_CONFIG + '?que=' + que, { cache: 'no-store' });
      if (!r.ok) throw new Error('http ' + r.status);
      const d = await r.json();
      if (!d || !d.ok) throw new Error('respuesta rara');
      /* Lo de aquí que no llegó la otra vez gana, y se manda ahora. */
      if (meta[s.flag] && _claveEnvio()) return await _mandarSeccion(que);
      if (d.datos && typeof d.datos === 'object') {
        s.datos = d.datos;
        await asegurarMeta();
        meta[s.meta] = d.datos;
        await saveMeta();
        emitir(que, { origen: 'sitio' });
      }
      return true;
    } catch (e) { return false; }
  }

  async function _guardarSeccion(que, datos) {
    const s = SECC[que];
    s.datos = datos;
    await asegurarMeta();
    meta[s.meta] = datos;
    await saveMeta();
    emitir(que, {});
    return _mandarSeccion(que);
  }

  function _slug(t) {
    return String(t || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '')
      .replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40);
  }

  /* ------------------------- marcas del catálogo ------------------------
     Las de fábrica son las que ya estaban, con sus logos en assets/marcas. */
  const MARCAS_FABRICA = [
    ['STIHL', 'stihl.png', 'stihl', 0], ['TRUPER', 'truper.png', 'truper', 0], ['TOTAL', 'total.png', 'total', 0],
    ['INGCO', 'ingco.png', 'ingco', 0], ['EMTOP', 'emtop.png', 'emtop', 0], ['MAKITA', 'makita.png', 'makita', 0],
    ['DEWALT', 'dewalt.png', 'dewalt', 1], ['STANLEY', 'stanley.png', 'stanley', 0], ['IMACASA', 'imacasa.png', 'imacasa', 1],
    ['PFERD', 'pferd.png', 'pferd', 0], ['YALE', 'yale.png', 'yale', 1], ['SHERWIN-WILLIAMS', 'sherwin-williams.png', 'sherwin', 1],
    ['LANCO', 'lanco.png', 'lanco', 0], ['TECNOLITE', 'tecnolite.png', 'tecnolite', 1], ['HOLCIM', 'holcim.png', 'holcim', 0],
    ['CORINCA', 'corinca.png', 'corinca', 0], ['REFLEX', 'reflex.png', 'reflex', 1], ['HONDA', 'honda.png', 'honda', 0],
    ['KOHLER', 'kohler.png', 'kohler', 0], ['CASTROL', 'castrol.png', 'castrol', 0], ['VALVOLINE', 'valvoline.png', 'valvoline', 1],
    ['TOTALENERGIES', 'totalenergies.png', 'totalenergies', 1],
  ];
  function marcasCatalogo() {
    const d = SECC.marcas.datos;
    if (d && Array.isArray(d.lista)) return d.lista.map((m) => Object.assign({}, m));
    return MARCAS_FABRICA.map((m) => ({ id: _slug(m[0]), nombre: m[0], q: m[2],
                                        logo: 'assets/marcas/' + m[1], sq: !!m[3] }));
  }
  async function setMarcaCatalogo(nombre) {
    const n = String(nombre || '').trim().toUpperCase().slice(0, 40);
    if (!n) throw new Error('La marca necesita un nombre.');
    const id = _slug(n);
    if (!id) throw new Error('Ese nombre no sirve para una marca.');
    const lista = marcasCatalogo();
    const ya = lista.find((m) => m.id === id);
    if (ya) return ya;
    if (lista.length >= 80) throw new Error('Ya hay 80 marcas en la franja. Quita alguna primero.');
    const m = { id, nombre: n, q: n.toLowerCase(), logo: '', sq: false };
    lista.push(m);
    await _guardarSeccion('marcas', { lista });
    return m;
  }
  async function quitarMarcaCatalogo(id) {
    const lista = marcasCatalogo();
    const m = lista.find((x) => x.id === id);
    if (!m) return false;
    if (/^\/api\/fotos\/logo\//.test(m.logo || '')) await _borrarLogo(id).catch(() => {});
    await _guardarSeccion('marcas', { lista: lista.filter((x) => x.id !== id) });
    return true;
  }
  async function moverMarcaCatalogo(id, paso) {
    const lista = marcasCatalogo();
    const i = lista.findIndex((x) => x.id === id);
    const j = i + (paso < 0 ? -1 : 1);
    if (i < 0 || j < 0 || j >= lista.length) return false;
    const t = lista[i]; lista[i] = lista[j]; lista[j] = t;
    await _guardarSeccion('marcas', { lista });
    return true;
  }
  /* El logo se achica y se guarda en el sitio (PNG, para no perder el fondo
     transparente). Si es casi cuadrado, en la franja se dibuja más alto. */
  async function subirLogoMarca(id, file) {
    const lista = marcasCatalogo();
    const m = lista.find((x) => x.id === id);
    if (!m) throw new Error('Esa marca ya no está en la lista.');
    if (!_claveEnvio()) throw new Error('Entra con tu nombre y clave para subir logos.');
    const src = await _decodificar(file);
    const iw = src.width || src.naturalWidth, ih = src.height || src.naturalHeight;
    if (!iw || !ih) throw new Error('No se pudo leer la imagen.');
    const k = Math.min(1, 360 / iw, 180 / ih);
    const c = document.createElement('canvas');
    c.width = Math.max(1, Math.round(iw * k)); c.height = Math.max(1, Math.round(ih * k));
    c.getContext('2d').drawImage(src, 0, 0, c.width, c.height);
    if (src.close) src.close();
    const blob = await new Promise((r) => c.toBlob(r, 'image/png'));
    let r;
    try {
      r = await fetch(API_FOTOS + '/logo/' + encodeURIComponent(id), {
        method: 'POST', headers: { 'content-type': 'image/png', 'x-fsj-clave': _claveEnvio() }, body: blob });
    } catch (e) { throw new Error('No se pudo conectar con el sitio. Revisa el internet.'); }
    const d = await r.json().catch(() => null);
    if (!r.ok || !d || !d.ok) throw new Error((d && d.error) ? 'El sitio dijo: ' + d.error : 'No se pudo subir el logo.');
    m.logo = API_FOTOS + '/logo/' + encodeURIComponent(id) + '?v=' + d.ver;
    m.sq = (iw / ih) < 1.6;
    await _guardarSeccion('marcas', { lista });
    return m;
  }
  async function _borrarLogo(id) {
    const r = await fetch(API_FOTOS + '/logo/' + encodeURIComponent(id), {
      method: 'DELETE', headers: { 'x-fsj-clave': _claveEnvio() } });
    return r.ok;
  }
  async function quitarLogoMarca(id) {
    const lista = marcasCatalogo();
    const m = lista.find((x) => x.id === id);
    if (!m) return false;
    if (/^\/api\/fotos\/logo\//.test(m.logo || '')) await _borrarLogo(id).catch(() => {});
    m.logo = ''; m.sq = false;
    await _guardarSeccion('marcas', { lista });
    return true;
  }

  /* ----------------------- productos por medida -------------------------
     { id, nombre, items: [{ item, etiqueta }] }. Un producto solo puede
     estar en un grupo. */
  const MAX_VARIANTES = 16;
  function variantes() {
    const d = SECC.variantes.datos;
    return (d && Array.isArray(d.lista)) ? d.lista.map((g) => Object.assign({}, g, { items: g.items.slice() })) : [];
  }
  function varianteDe(item) {
    const k = String(item);
    return variantes().find((g) => g.items.some((x) => String(x.item) === k)) || null;
  }
  /* Lo que cambia entre dos nombres: «HIERRO CORRUGADO 3/8 X 6 MTS» y
     «HIERRO CORRUGADO 1/2 X 6 MTS» -> «1/2». */
  function etiquetaSugerida(item, otroItem) {
    const a = byItem.get(String(item)), b = byItem.get(String(otroItem));
    if (!b) return '';
    const pa = new Set(String(a ? a.nombre : '').toUpperCase().split(/\s+/));
    const dif = String(b.nombre).toUpperCase().split(/\s+/).filter((w) => w && !pa.has(w));
    return (dif.join(' ') || b.nombre).slice(0, 30);
  }
  async function setVariante(g) {
    if (!g || !Array.isArray(g.items)) throw new Error('Faltan los productos.');
    const vistos = new Set();
    const items = [];
    for (const x of g.items) {
      const k = String(x && x.item || '');
      if (!k || vistos.has(k) || !byItem.get(k)) continue;
      vistos.add(k);
      items.push({ item: k, etiqueta: String(x.etiqueta || '').trim().slice(0, 30) || etiquetaSugerida(g.items[0].item, k) });
    }
    if (items.length > MAX_VARIANTES) throw new Error('Son demasiadas medidas para un grupo (máximo ' + MAX_VARIANTES + ').');
    /* De menor a mayor: 1/4, 3/8, 1/2, 5/8… (si todas se entienden como medida). */
    const valor = (t) => {
      const x = String(t || '').replace(',', '.');
      let m = /(\d+)\s+(\d+)\/(\d+)/.exec(x);
      if (m) return +m[1] + (+m[2] / +m[3]);
      m = /(\d+)\/(\d+)/.exec(x);
      if (m) return +m[1] / +m[2];
      m = /(\d+(?:\.\d+)?)/.exec(x);
      return m ? +m[1] : NaN;
    };
    if (items.every((x) => isFinite(valor(x.etiqueta)))) items.sort((a, b) => valor(a.etiqueta) - valor(b.etiqueta));
    const id = g.id || ('v' + Date.now().toString(36));
    const nombre = String(g.nombre || '').trim().slice(0, 80) ||
      String((byItem.get(items[0] && items[0].item) || {}).nombre || 'Medidas');
    /* Cada producto, en un solo grupo: se saca de donde estuviera. */
    let lista = variantes().filter((x) => x.id !== id).map((x) =>
      Object.assign(x, { items: x.items.filter((y) => !vistos.has(String(y.item))) }))
      .filter((x) => x.items.length >= 2);
    if (items.length >= 2) lista.push({ id, nombre, items });
    await _guardarSeccion('variantes', { lista });
    return items.length >= 2 ? { id, nombre, items } : null;
  }
  async function quitarDeVariante(item) {
    const g = varianteDe(item);
    if (!g) return false;
    g.items = g.items.filter((x) => String(x.item) !== String(item));
    if (g.items.length >= 2) return !!(await setVariante(g));
    await _guardarSeccion('variantes', { lista: variantes().filter((x) => x.id !== g.id) });
    return true;
  }

  /* Los que se le parecen tanto que solo cambia la medida: mismo nombre salvo
     una o dos palabras. Es para ofrecerlos al armar el grupo, sin tener que
     buscarlos uno por uno entre once mil. */
  function parecidosPorMedida(item, n) {
    const p = byItem.get(String(item));
    if (!p) return [];
    const pal = (t) => String(t || '').toUpperCase().split(/\s+/).filter(Boolean);
    const mias = pal(p.nombre);
    if (mias.length < 2) return [];
    const set = new Set(mias);
    const out = [];
    for (const q of productos) {
      if (q === p || q.activo === false) continue;
      if (p.categoria && q.categoria && q.categoria !== p.categoria) continue;
      const suyas = pal(q.nombre);
      const comunes = suyas.filter((w) => set.has(w)).length;
      const dif = (mias.length - comunes) + (suyas.length - comunes);
      if (comunes < 2 || comunes < mias.length - 2 || dif > 4 || dif === 0) continue;
      out.push({ p: q, s: comunes * 2 - dif });
    }
    out.sort((a, b) => b.s - a.s || a.p.nombre.localeCompare(b.p.nombre, 'es'));
    return out.slice(0, n || 12).map((x) => x.p);
  }

  /* Lo más visto en el catálogo, con cuántas visitas (pide clave). */
  async function visitasTop(n) {
    const clave = _claveEnvio();
    if (!clave) return { ok: false, error: 'sin clave' };
    try {
      const r = await fetch('/api/visitas?top=' + (n || 30) + '&conteo=1',
        { headers: { 'x-fsj-clave': clave }, cache: 'no-store' });
      const d = await r.json().catch(() => null);
      if (!r.ok || !d) return { ok: false, error: (d && d.error) || ('http ' + r.status) };
      return d;
    } catch (e) { return { ok: false, error: 'red' }; }
  }

  /* ----------- las listas para elegir en la ficha: categoría y marca ------- */
  function _valores(campo) {
    const m = new Map();
    for (const p of productos) {
      const v = String(p[campo] || '').trim();
      if (!v) continue;
      m.set(v.toUpperCase(), (m.get(v.toUpperCase()) || 0) + 1);
    }
    return m;
  }
  function categoriasTodas() {
    return [..._valores('categoria').keys()].sort((a, b) => a.localeCompare(b, 'es'));
  }
  function marcasTodas() {
    const m = _valores('marca');
    for (const x of marcasCatalogo()) if (!m.has(x.nombre)) m.set(x.nombre, 0);
    return [...m.keys()].sort((a, b) => a.localeCompare(b, 'es'));
  }

  function proveedorDeMarca(marca) {
    const l = proveedoresDeMarca(marca);
    return l.length ? l[0] : SIN_PROVEEDOR;
  }
  /* Y el de un producto, que es con el que se parte el pedido. */
  function proveedorDeProducto(p) {
    const l = proveedoresDeProducto(p);
    return l.length ? l[0] : SIN_PROVEEDOR;
  }

  // Los N productos más recientes (modificados o vistos) para el showcase.
  function recientes(n) {
    const lim = n || 15;
    const conPrecio = productos.filter((p) => numOf(p.precio) > 0);
    const tocados = conPrecio.filter((p) => p.tocadoEn).sort((a, b) => b.tocadoEn - a.tocadoEn);
    const resto = conPrecio.filter((p) => !p.tocadoEn).sort((a, b) => {
      // sin actividad: primero destacados y con foto, luego con existencia
      const d = (b.destacado ? 1 : 0) - (a.destacado ? 1 : 0); if (d) return d;
      // igual que arriba: cuentan las fotos del sitio, no solo las de este equipo
      const i = (tieneImagen(b.item) ? 1 : 0) - (tieneImagen(a.item) ? 1 : 0); if (i) return i;
      return numOf(b.existencia) - numOf(a.existencia);
    });
    return tocados.concat(resto).slice(0, lim);
  }

  /* ------------------------- Historial de precios ------------------------ */
  function historial(filtro) {
    let list = cambios.slice().sort((a, b) => (a.fecha < b.fecha ? 1 : -1));
    const q = String(filtro || '').trim().toLowerCase();
    if (q) list = list.filter((c) => String(c.nombre).toLowerCase().includes(q) || String(c.item) === q);
    return list;
  }

  async function limpiarCambios() {
    const st = store(COLS.cambios, 'readwrite');
    st.clear();
    await txDone(st.transaction);
    cambios = [];
  }

  /* ----------------------- Publicar / exportar --------------------------- */
  function _download(filename, text, mime) {
    const blob = new Blob([text], { type: mime || 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url; a.download = filename;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  // Genera inventario-data.json (para publicar en el sitio y compartir a todos).
  /* El sitio es estático: TODO archivo que se publica es público, aunque solo
     lo lea el panel. Por eso el COSTO DE COMPRA no se escribe en ninguno de los
     dos: con costo y precio a la vista, cualquiera calcula el margen del
     negocio. El costo vive en el navegador de cada equipo y entra por el Excel.

     Se publican dos archivos:
       inventario-data.json -> base del panel (todos los productos, sin costos)
       catalogo-data.json   -> lo que baja el cliente: solo los productos que
                               puede ver y solo los campos que se enseñan       */
  function publicar() {
    const data = {
      generatedAt: new Date().toISOString(),
      count: productos.length,
      productos: productos.map((p) => ({
        item: p.item, nombre: p.nombre, categoria: p.categoria,
        unidad: p.unidad, existencia: p.existencia, precio: p.precio, codigo: p.codigo || '',
        marca: p.marca || '',
        promoAntes: p.promoAntes || 0, promoHasta: p.promoHasta || '',
        destacado: !!p.destacado, activo: p.activo !== false,
        bajaMotivo: p.bajaMotivo || '', activoManual: !!p.activoManual,
        tocadoEn: p.tocadoEn || 0,
        etiquetaEn: p.etiquetaEn || 0, etiquetaPrecio: p.etiquetaPrecio || 0,
      })),
    };
    _download('inventario-data.json', JSON.stringify(data), 'application/json');
    return data.count;
  }

  /* Archivo del catálogo: solo lo que el cliente puede llegar a ver. Quita los
     dados de baja (más de 4.000) y los campos internos. Baja de unos 3 MB a
     poco más de 1, que en datos móviles es la diferencia entre esperar y
     cerrar la página. */
  function publicarCatalogo() {
    const vis = productos.filter((p) => p.activo !== false);
    const data = {
      generatedAt: new Date().toISOString(),
      count: vis.length,
      productos: vis.map((p) => {
        const o = {
          item: p.item, nombre: p.nombre, categoria: p.categoria,
          unidad: p.unidad, existencia: p.existencia, precio: p.precio,
          codigo: p.codigo || '',
        };
        if (p.marca) o.marca = p.marca;
        if (p.destacado) o.destacado = true;
        /* Lo que el empleado escribio en la ficha para que el cliente lo
           vea: de que es y de que formas se vende. */
        if (p.especificaciones) o.especificaciones = p.especificaciones;
        if (p.presentaciones) o.presentaciones = p.presentaciones;
        if (numOf(p.promoAntes) > 0) { o.promoAntes = numOf(p.promoAntes); o.promoHasta = p.promoHasta || ''; }
        return o;
      }),
    };
    _download('catalogo-data.json', JSON.stringify(data), 'application/json');
    return data.count;
  }

  /* ================= LA BASE, GUARDADA EN EL SITIO ======================
     Los cambios sueltos (un precio, una oferta) ya se comparten solos. Lo
     que seguía atando a los archivos era la carga del Excel mensual: toca
     miles de productos y obligaba a descargar dos .json y volver a subir el
     sitio entero.

     Con esto la base entera se guarda en el sitio (/api/base) y los demás
     equipos la recogen solos. Los .json publicados se quedan de respaldo: si
     el servidor no estuviera, todo sigue funcionando con ellos.

     Va POR PARTES porque son 11.267 productos (unos 3 MB) y de un golpe no
     pasa. El servidor solo la da por buena cuando llegaron TODAS: si se corta
     el internet a la mitad, no queda una base coja, simplemente no cambia
     nada y se vuelve a intentar.                                          */
  const API_BASE = '/api/base';
  const BASE_POR_PARTE = 2000;
  let baseEstado = { comprobado: false, disponible: false, hay: false,
                     generatedAt: '', por: '', count: 0, error: '' };

  function estadoBaseServidor() { return Object.assign({}, baseEstado); }

  async function _metaBaseServidor() {
    try {
      const r = await fetch(API_BASE, { cache: 'no-store' });
      if (!r.ok) throw new Error('http ' + r.status);
      const d = await r.json();
      baseEstado = {
        comprobado: true, disponible: d.disponible !== false,
        hay: !!d.hay, generatedAt: d.generatedAt || '', por: d.por || '',
        count: d.count || 0, partes: d.partes || 0, subida: d.subida || '', error: '',
      };
      return baseEstado.disponible ? d : null;
    } catch (e) {
      baseEstado = Object.assign({}, baseEstado, { comprobado: true, disponible: false, error: 'red' });
      return null;
    }
  }

  /* Trae la base del sitio y la deja como base de este equipo.
     `publica` = la versión del cliente (sin dados de baja, sin campos
     internos); es la única que se puede pedir sin clave.                   */
  let _bajandoBase = null;          // una a la vez: reescribe la base entera
  let _baseFaltaClave = false;      // se saltó porque todavía no había clave
  let _arranque = null;             // lo que está haciendo init()

  async function _bajarBaseServidor(opciones) {
    if (_bajandoBase) { try { await _bajandoBase; } catch (e) {} }
    _bajandoBase = _bajarBaseServidorYa(opciones || {});
    try { return await _bajandoBase; } finally { _bajandoBase = null; }
  }

  /* Al abrir una pantalla del panel todavía no hay clave: el empleado no ha
     escrito la suya. Sin clave no se puede pedir la base del panel, así que se
     carga el archivo publicado y queda apuntado que faltó. En cuanto entra, se
     vuelve a intentar y se queda con la del sitio si es más nueva. */
  function _reintentarBaseConClave() {
    if (!_claveEnvio()) return;
    /* La tabla de proveedores y los grupos de productos equivalentes también
       necesitan clave hasta para leerse, así que se recogen en este mismo
       momento: cuando el empleado entra. */
    Promise.resolve(_arranque).catch(() => {}).then(() => _bajarProveedores()).catch(() => {});
    Promise.resolve(_arranque).catch(() => {}).then(() => _bajarEquiv()).catch(() => {});
    if (!_baseFaltaClave) return;
    _baseFaltaClave = false;
    Promise.resolve(_arranque).catch(() => {})
      .then(() => _bajarBaseServidor())
      .then((n) => { if (n) emitir('sincronizado', { origen: 'base', count: n }); })
      .catch(() => { _baseFaltaClave = true; });
  }

  async function _bajarBaseServidorYa(opciones) {
    const op = opciones || {};
    const d = op.meta || await _metaBaseServidor();
    if (!d || !d.hay) return 0;

    const nueva = d.generatedAt || '';
    /* Si aquí solo está la base del cliente (le faltan los dados de baja), el
       panel pide la completa aunque la fecha diga que está al día. */
    const cojo = !op.publica && !!meta.baselineParcial;
    if (!op.forzar && !cojo && productos.length && !(nueva && nueva > (meta.baselineAt || ''))) return 0;

    const clave = _claveEnvio();
    const full = !op.publica && !!clave;
    /* Sin clave no se puede pedir la base del panel, y la del cliente no
       sirve para el panel: le faltan los dados de baja. Mejor quedarse con el
       archivo publicado que cargar media base — y volver por ella cuando el
       empleado entre. */
    if (!full && !op.publica) { _baseFaltaClave = true; return 0; }

    const partes = full ? (d.partes || 0) : (d.partesCatalogo || d.partes || 0);
    if (!partes) return 0;

    /* Las partes se piden todas a la vez (antes, una detrás de otra: en el
       celular eran 6 esperas seguidas antes de poder enseñar el catálogo) y
       se juntan en su orden. Si una falla, falla todo, igual que antes. */
    let llegadas = 0, recibidos = 0;
    const trozos = await Promise.all(Array.from({ length: partes }, async (_, i) => {
      const cab = full ? { 'x-fsj-clave': clave } : undefined;
      /* Con la versión en la dirección: cada versión tiene la suya y nunca
         llega un trozo de la base anterior guardado en caché. */
      const r = await fetch(API_BASE + '?parte=' + i + (d.subida ? '&v=' + encodeURIComponent(d.subida) : '') +
                            (full ? '&full=1' : ''), { headers: cab });
      if (!r.ok) throw new Error('no llegó la parte ' + i + ' (' + r.status + ')');
      const t = await r.json();
      if (!t.ok || !Array.isArray(t.productos)) throw new Error('parte ' + i + ' vino mal');
      llegadas++; recibidos += t.productos.length;
      if (typeof op.onPaso === 'function') op.onPaso({ parte: llegadas, partes, recibidos });
      return t.productos;
    }));
    const todos = [].concat(...trozos);
    if (!todos.length) return 0;

    const n = await importarBaseline({ generatedAt: nueva, count: todos.length, productos: todos },
                                      { parcial: !full });
    emitir('base-del-servidor', { count: n, generatedAt: nueva, por: d.por || '' });
    return n;
  }

  /* Completa la base de este equipo cuando solo tiene la del cliente: la del
     sitio si la hay (con clave), y si no, el archivo publicado completo. */
  let _completando = null;
  function completarBase() {
    /* Uno a la vez: el intento automático, el botón «Completar ahora» y
       Guardar pueden pedirlo casi juntos, y cada uno bajaría la base entera. */
    if (_completando) return _completando;
    _completando = _completarBaseYa().finally(() => { _completando = null; });
    return _completando;
  }
  async function _completarBaseYa() {
    /* Si la pantalla todavía está arrancando, el arranque mismo puede estar
       cargando la base completa: se espera a que acabe y se mira otra vez.
       Si no, se bajaría el archivo entero (3 MB) dos veces. */
    if (_arranque) await Promise.resolve(_arranque).catch(() => {});
    if (!meta.baselineParcial) return { ok: true, ya: true };
    let n = 0;
    if (_claveEnvio()) {
      try { n = await _bajarBaseServidor({ forzar: true }); } catch (e) { n = 0; }
    }
    if (!n || meta.baselineParcial) {
      for (const url of ['./inventario-data.json', '../inventario-data.json']) {
        try {
          const r = await fetch(url, { cache: 'no-store' });
          if (!r.ok) continue;
          const d = await r.json();
          if (!d || !Array.isArray(d.productos)) continue;
          n = await importarBaseline(d, { parcial: false });
          break;
        } catch (e) { /* no está */ }
      }
    }
    if (n) emitir('import', { origen: 'completar' });
    return { ok: !meta.baselineParcial, count: n };
  }

  function _marcaDeSubida() {
    return 'b' + Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
  }

  async function _postBase(cuerpo, intentos) {
    let ultimo = null;
    for (let i = 0; i < (intentos || 3); i++) {
      try {
        const r = await fetch(API_BASE, {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify(cuerpo),
        });
        const d = await r.json().catch(() => null);
        if (r.ok && d && d.ok) return d;
        /* Clave mala o trozo rechazado: reintentar no arregla nada. */
        if (r.status === 401 || r.status === 400 || r.status === 413) {
          const e = new Error((d && d.error) || ('http ' + r.status));
          e.motivo = r.status === 401 ? 'clave' : 'rechazado';
          throw e;
        }
        ultimo = new Error((d && d.error) || ('http ' + r.status));
        ultimo.motivo = r.status === 409 ? 'incompleta' : 'servidor';
      } catch (e) {
        if (e.motivo === 'clave' || e.motivo === 'rechazado') throw e;
        ultimo = e;
        if (!ultimo.motivo) ultimo.motivo = 'red';
      }
      await new Promise((res) => setTimeout(res, 600 * (i + 1)));
    }
    throw ultimo || new Error('no se pudo guardar');
  }

  /* Sube la base entera. Devuelve { ok, count, partes } o { ok:false, motivo }.
     Mientras sube, los demás siguen viendo la base anterior COMPLETA; solo al
     final se cambia, de golpe.                                             */
  async function guardarBaseEnServidor(onPaso) {
    if (!_claveEnvio()) return { ok: false, motivo: 'sin-clave' };
    if (!productos.length) return { ok: false, motivo: 'sin-datos' };
    /* Si este equipo solo tiene la base del cliente —sin los dados de baja
       ni los datos internos—, subirla borraría para todos lo que le falta. */
    if (meta.baselineParcial) return { ok: false, motivo: 'base-parcial' };

    const d = await _metaBaseServidor();
    if (!baseEstado.disponible && !d) return { ok: false, motivo: 'sin-servidor' };

    const lista = productos.map((p) => ({
      item: p.item, nombre: p.nombre, categoria: p.categoria,
      unidad: p.unidad, existencia: p.existencia, precio: p.precio, codigo: p.codigo || '',
      marca: p.marca || '',
      especificaciones: p.especificaciones || '', presentaciones: p.presentaciones || '',
      fichaFijada: p.fichaFijada || '',
      promoAntes: p.promoAntes || 0, promoHasta: p.promoHasta || '',
      destacado: !!p.destacado, activo: p.activo !== false,
      bajaMotivo: p.bajaMotivo || '', activoManual: !!p.activoManual,
      tocadoEn: p.tocadoEn || 0,
      etiquetaEn: p.etiquetaEn || 0, etiquetaPrecio: p.etiquetaPrecio || 0,
      nombreReporte: p.nombreReporte || '', origen: p.origen || '',
    }));
    /* El costo de compra NO va: la parte del catálogo se sirve sin clave. */

    const subida = _marcaDeSubida();
    const generatedAt = new Date().toISOString();
    const partes = Math.ceil(lista.length / BASE_POR_PARTE);
    let countCatalogo = 0;

    try {
      for (let i = 0; i < partes; i++) {
        if (typeof onPaso === 'function') {
          onPaso({ fase: 'subiendo', parte: i + 1, partes, enviados: i * BASE_POR_PARTE, total: lista.length });
        }
        const r = await _postBase({
          clave: _claveEnvio(), subida, parte: i,
          productos: lista.slice(i * BASE_POR_PARTE, (i + 1) * BASE_POR_PARTE),
        });
        countCatalogo += r.delCatalogo || 0;
      }
      if (typeof onPaso === 'function') onPaso({ fase: 'cerrando', parte: partes, partes, enviados: lista.length, total: lista.length });
      const fin = await _postBase({
        clave: _claveEnvio(), subida, cerrar: true, partes,
        count: lista.length, countCatalogo, generatedAt,
      });

      meta.baselineAt = generatedAt;
      meta.reparado = 0;
      await saveMeta();
      /* Los cambios sueltos anteriores ya están dentro de esta base: sobran
         en el servidor. `marcarPublicado` los borra y apaga el aviso de
         "pendiente de publicar". */
      await marcarPublicado();
      await _metaBaseServidor();
      return { ok: true, count: lista.length, countCatalogo, partes, subida, meta: fin.meta };
    } catch (e) {
      /* No se llamó a `cerrar` (o falló): el sitio sigue con la base de antes,
         entera. No hay nada que deshacer. */
      return { ok: false, motivo: e.motivo || 'red', error: String(e.message || e) };
    }
  }

  /* Genera showcase-data.json: los 15 productos más recientes (modificados o
     vistos) con miniaturas pequeñas, para que la página de inicio cargue
     rápido sin descargar todo el inventario.                               */
  function _miniatura(dataUri, lado) {
    return new Promise((res) => {
      const img = new Image();
      img.onerror = () => res(null);
      img.onload = () => {
        const max = lado || 320;
        let w = img.width, h = img.height;
        if (w > max || h > max) { const s = Math.min(max / w, max / h); w = Math.round(w * s); h = Math.round(h * s); }
        const c = document.createElement('canvas');
        c.width = w; c.height = h;
        const ctx = c.getContext('2d');
        ctx.fillStyle = '#ffffff'; ctx.fillRect(0, 0, w, h);
        ctx.drawImage(img, 0, 0, w, h);
        res(c.toDataURL('image/jpeg', 0.7));
      };
      img.src = dataUri;
    });
  }

  async function publicarShowcase(n) {
    const list = recientes(n || 15);
    const out = [];
    for (const p of list) {
      const full = imagenes.get(String(p.item));
      const mini = full ? await _miniatura(full, 320) : null;
      out.push({
        item: p.item, nombre: p.nombre, categoria: p.categoria, unidad: p.unidad,
        precio: numOf(p.precio), existencia: numOf(p.existencia), destacado: !!p.destacado,
        foto: mini || '',
      });
    }
    const data = { generatedAt: new Date().toISOString(), count: out.length, productos: out };
    const json = JSON.stringify(data);
    _download('showcase-data.json', json, 'application/json');
    return { count: out.length, kb: Math.round(json.length / 1024) };
  }

  // Genera imagenes-data.json (fotos de producto) para publicar en el sitio.
  function publicarImagenes() {
    const obj = {};
    imagenes.forEach((v, k) => { obj[k] = v; });
    const data = { generatedAt: new Date().toISOString(), count: imagenes.size, imagenes: obj };
    _download('imagenes-data.json', JSON.stringify(data), 'application/json');
    return imagenes.size;
  }

  function _csvCell(v) {
    const s = String(v == null ? '' : v);
    return /[",\n;]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
  }
  function exportarCambios() {
    if (!cambios.length) return 0;
    const head = ['ITEM', 'PRODUCTO', 'PRECIO ANTERIOR', 'PRECIO NUEVO', 'FECHA', 'EMPLEADO'];
    const lines = [head.join(',')];
    for (const c of cambios) {
      lines.push([c.item, _csvCell(c.nombre), c.anterior.toFixed(2), c.nuevo.toFixed(2), c.fecha, _csvCell(c.empleado)].join(','));
    }
    _download('cambios-de-precio.csv', '﻿' + lines.join('\r\n'), 'text/csv;charset=utf-8');
    return cambios.length;
  }

  /* ------------------------------ Estado --------------------------------- */
  function stats() {
    let conCodigo = 0, conPrecio = 0, destacados = 0;
    for (const p of productos) { if (p.codigo) conCodigo++; if (p.precio > 0) conPrecio++; if (p.destacado) destacados++; }
    return {
      total: productos.length, conCodigo, conPrecio, destacados,
      conImagen: new Set([...imagenes.keys(), ...fotosServidor]).size,
      fotosEnServidor: fotosServidor.size,
      servidorFotos: servidorActivo,
      cambios: cambios.length, lastUpload: meta.lastUpload, baselineAt: meta.baselineAt,
    };
  }
  const disponible = () => productos.length > 0;

  /* ---------------------- Consultas para el catálogo --------------------- */
  // Productos visibles en el catálogo público: con precio (y existencia si se pide).
  function catalogo(opts) {
    opts = opts || {};
    /* Se muestran los productos con precio y, además, los que no tienen precio
       pero sí foto o están destacados: si alguien se tomó el trabajo de
       prepararlos, deben verse (con "Consultar precio") en vez de desaparecer. */
    let list = productos.filter((p) => {
      if (p.activo === false) return false;         // dado de baja: no se muestra
      if (numOf(p.precio) > 0) return true;
      const k = String(p.item);
      return (imagenes.has(k) || fotosServidor.has(k) || p.destacado) && numOf(p.existencia) > 0;
    });
    if (opts.soloConExistencia) list = list.filter((p) => numOf(p.existencia) > 0);
    if (opts.categoria) list = list.filter((p) => p.categoria === opts.categoria);
    if (opts.soloDestacados) list = list.filter((p) => p.destacado);
    const q = String(opts.q || '').trim().toLowerCase();
    if (q) {
      const toks = palabrasDe(q);
      list = list.filter((p) =>
        coincideTexto(p.nombre + ' ' + (p.marca || ''), toks) ||
        String(p.item) === q || (p.codigo || '').toLowerCase() === q);
    }
    /* OJO: tieneImagen(), no imagenes.has(). La mayoría de las fotos están
       en el sitio (Netlify) y este equipo solo conoce la lista, no el
       archivo. Mirando solo lo local, «Solo con foto» no devolvía nada
       aunque el contador de arriba dijera que hay decenas. */
    if (opts.soloConImagen) list = list.filter((p) => tieneImagen(p.item));
    // Orden: destacados primero, luego los que tienen foto, luego por nombre
    list.sort((a, b) => {
      const d = (b.destacado ? 1 : 0) - (a.destacado ? 1 : 0);
      if (d) return d;
      const i = (tieneImagen(b.item) ? 1 : 0) - (tieneImagen(a.item) ? 1 : 0);
      if (i) return i;
      const pr = (numOf(b.precio) > 0 ? 1 : 0) - (numOf(a.precio) > 0 ? 1 : 0);
      if (pr) return pr;
      return a.nombre.localeCompare(b.nombre, 'es');
    });
    return list;
  }

  /* Productos con existencia a los que les falta el precio.
     Son los que el catálogo muestra como "Consultar precio" (o que ni siquiera
     salen, si tampoco tienen foto ni están destacados). Sirve para encontrarlos
     y ponerles precio de una vez. */
  function sinPrecio(q, limite) {
    const lim = limite || 200;
    const ql = String(q || '').trim().toLowerCase();
    const toks = palabrasDe(ql);
    const list = productos.filter((p) => {
      if (numOf(p.precio) > 0) return false;
      if (numOf(p.existencia) <= 0) return false;
      if (!toks.length) return true;
      return coincideTexto(p.nombre + ' ' + (p.marca || ''), toks) ||
             String(p.item) === ql || (p.codigo || '').toLowerCase() === ql;
    });
    // primero los que ya tienen foto o destacado (ya se están mostrando al cliente)
    list.sort((a, b) => {
      const v = ((tieneImagen(b.item) || b.destacado) ? 1 : 0) - ((tieneImagen(a.item) || a.destacado) ? 1 : 0);
      if (v) return v;
      const e = numOf(b.existencia) - numOf(a.existencia);
      if (e) return e;
      return a.nombre.localeCompare(b.nombre, 'es');
    });
    return list.slice(0, lim);
  }

  function categorias() {
    const m = new Map();
    for (const p of productos) {
      const k = String(p.item);
      const visible = numOf(p.precio) > 0 ||
        ((imagenes.has(k) || fotosServidor.has(k) || p.destacado) && numOf(p.existencia) > 0);
      if (!visible) continue;
      const c = p.categoria || 'Otros';
      m.set(c, (m.get(c) || 0) + 1);
    }
    return [...m.entries()].map(([nombre, count]) => ({ nombre, count }))
      .sort((a, b) => b.count - a.count || a.nombre.localeCompare(b.nombre, 'es'));
  }

  /* ====================== RESPALDOS EN ESTE EQUIPO ======================
     Antes de cada cosa que reescribe la base entera —cargar el Excel, bajar
     la base del sitio, reparar productos— se guarda aquí una copia de cómo
     estaba. Si lo nuevo viene mal, hay de dónde sacar lo de antes. Van en una
     base de datos aparte (no hace falta tocar la de siempre) y se guardan
     la primera y las últimas MAX_RESPALDOS. */
  const RESP_DB = 'fsj-respaldos';
  const MAX_RESPALDOS = 4;
  const CAMPOS_RESPALDO = ['item', 'nombre', 'categoria', 'unidad', 'existencia', 'precio', 'costo',
    'codigo', 'marca', 'especificaciones', 'presentaciones', 'fichaFijada', 'nombreReporte', 'origen',
    'promoAntes', 'promoHasta', 'destacado', 'activo', 'bajaMotivo', 'activoManual',
    'etiquetaEn', 'etiquetaPrecio', 'tocadoEn'];

  function _abrirRespaldos() {
    return new Promise((res, rej) => {
      const r = indexedDB.open(RESP_DB, 1);
      r.onupgradeneeded = (e) => {
        const d = e.target.result;
        if (!d.objectStoreNames.contains('copias')) d.createObjectStore('copias', { keyPath: 'id', autoIncrement: true });
      };
      r.onsuccess = (e) => res(e.target.result);
      r.onerror = () => rej(r.error);
    });
  }
  function _copiaLigera(p) {
    const o = {};
    for (const k of CAMPOS_RESPALDO) if (p[k] !== undefined && p[k] !== '' && p[k] !== null) o[k] = p[k];
    return o;
  }
  async function _respaldoLocal(motivo) {
    if (!productos.length) return null;
    let d = null;
    try {
      d = await _abrirRespaldos();
      const copia = { fecha: new Date().toISOString(), motivo: String(motivo || ''),
                      count: productos.length, baselineAt: meta.baselineAt || '',
                      productos: productos.map(_copiaLigera) };
      const t = d.transaction('copias', 'readwrite');
      t.objectStore('copias').add(copia);
      await txDone(t);
      const t2 = d.transaction('copias', 'readwrite');
      const st = t2.objectStore('copias');
      /* La PRIMERA copia de este equipo no se tira nunca: en un equipo que
         llevaba tiempo sin abrirse es la que tiene los datos de antes. */
      const llaves = (await reqP(st.getAllKeys())).sort((a, b) => a - b);
      const resto = llaves.slice(1);
      for (const k of resto.slice(0, Math.max(0, resto.length - MAX_RESPALDOS))) st.delete(k);
      await txDone(t2);
      return copia.fecha;
    } catch (e) { return null; }
    finally { try { if (d) d.close(); } catch (e) {} }
  }
  /* La lista, sin los productos (para enseñarla). */
  async function respaldosLocales() {
    let d = null;
    try {
      d = await _abrirRespaldos();
      const l = await reqP(d.transaction('copias').objectStore('copias').getAll());
      return l.map((c) => ({ id: c.id, fecha: c.fecha, motivo: c.motivo, count: c.count }))
        .sort((a, b) => (b.fecha > a.fecha ? 1 : -1));
    } catch (e) { return []; }
    finally { try { if (d) d.close(); } catch (e) {} }
  }
  async function respaldoLocal(id) {
    let d = null;
    try {
      d = await _abrirRespaldos();
      return await reqP(d.transaction('copias').objectStore('copias').get(Number(id)));
    } catch (e) { return null; }
    finally { try { if (d) d.close(); } catch (e) {} }
  }
  function respaldarAhora(motivo) { return _respaldoLocal(motivo || 'a mano'); }

  /* Todo lo nuestro en un archivo, para guardarlo fuera del navegador:
     productos (sin el costo de compra), qué fotos hay en el sitio, y los
     ajustes compartidos. Sirve de referencia en «Reparar productos». */
  async function descargarRespaldo(nombreArchivo) {
    await _cargarIndiceServidor();
    const datos = {
      tipo: 'respaldo-fsj', generatedAt: new Date().toISOString(),
      baselineAt: meta.baselineAt || '', count: productos.length,
      productos: productos.map((p) => { const o = _copiaLigera(p); delete o.costo; return o; }),
      fotos: { items: Array.from(fotosServidor), mas: fotosMas, ver: fotosVer },
      equivalencias: EQUIV, combos: COMBOS,
      variantes: SECC.variantes.datos || null, marcas: SECC.marcas.datos || null,
    };
    const f = nombreArchivo || ('respaldo-inventario-' + new Date().toISOString().slice(0, 16).replace(/[:T]/g, '-') + '.json');
    _download(f, JSON.stringify(datos), 'application/json');
    return { archivo: f, count: productos.length };
  }

  /* =================== VERSIONES GUARDADAS EN EL SITIO ==================
     El sitio guarda las últimas bases (ver base.mjs). Se pueden mirar sin
     cambiar nada, para comparar, y gerencia puede devolver el sitio a una. */
  /* Con qué nombre de producto se subió cada foto del sitio (pide clave). */
  async function nombresDeFotos() {
    if (!_claveEnvio()) return {};
    try {
      const r = await fetch(API_FOTOS + '?nombres=1', { headers: { 'x-fsj-clave': _claveEnvio() }, cache: 'no-store' });
      const d = await r.json().catch(() => null);
      return (r.ok && d && d.nombres) ? d.nombres : {};
    } catch (e) { return {}; }
  }

  async function versionesBase() {
    if (!_claveEnvio()) return { ok: false, motivo: 'sin-clave', historial: [] };
    try {
      const r = await fetch(API_BASE + '?versiones=1', { headers: { 'x-fsj-clave': _claveEnvio() }, cache: 'no-store' });
      const d = await r.json().catch(() => null);
      if (!r.ok || !d || !d.ok) return { ok: false, motivo: (d && d.error) || ('http ' + r.status), historial: [] };
      return { ok: true, actual: d.actual, historial: d.historial || [] };
    } catch (e) { return { ok: false, motivo: 'red', historial: [] }; }
  }
  /* Los productos de una versión, SIN cargarlos en este equipo. */
  async function bajarVersionBase(subida, partes) {
    if (!_claveEnvio()) throw new Error('Entra con tu nombre y clave.');
    const todos = [];
    for (let i = 0; i < (partes || 1); i++) {
      const r = await fetch(API_BASE + '?parte=' + i + '&v=' + encodeURIComponent(subida) + '&full=1',
                            { headers: { 'x-fsj-clave': _claveEnvio() } });
      if (!r.ok) throw new Error('No llegó la parte ' + (i + 1) + ' de esa versión.');
      const t = await r.json();
      for (const p of (t.productos || [])) todos.push(p);
    }
    return todos;
  }
  async function restaurarVersionBase(subida) {
    if (!_claveEnvio()) throw new Error('Entra con tu nombre y clave.');
    const r = await fetch(API_BASE, { method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ clave: _claveEnvio(), restaurar: subida }) });
    const d = await r.json().catch(() => null);
    if (!r.ok || !d || !d.ok) throw new Error((d && d.error) || 'No se pudo volver a esa versión.');
    /* Y este equipo la toma ya. */
    const n = await _bajarBaseServidor({ forzar: true });
    if (n) emitir('import', { origen: 'restaurar' });
    return { meta: d.meta, count: n };
  }

  /* ================= REPARAR PRODUCTOS CRUZADOS =========================
     Cuando FelTec le dio a otro producto el ITEM de uno nuestro, en el mismo
     número quedaron mezclados dos productos: el nombre del de FelTec y la
     foto, el precio, el código de barras y la ficha del nuestro. Hay dos
     arreglos, y una persona elige cuál en cada caso:

       · devolverNombre  -> el nombre de ahora está mal y el de antes era el
                            bueno (FelTec sigue llamándolo como antes).
       · moverProducto   -> FelTec de verdad usa ese ITEM para otro producto.
                            Lo nuestro (foto, precio, ficha) se va a otro ITEM
                            —el que FelTec le haya dado, o uno provisional— y
                            el ITEM queda para el producto de FelTec, limpio.

     Lo que es NUESTRO (no viene de FelTec) y se va con el producto:        */
  const CAMPOS_NUESTROS = ['precio', 'promoAntes', 'promoHasta', 'codigo', 'marca',
    'especificaciones', 'presentaciones', 'destacado', 'activo', 'activoManual', 'bajaMotivo',
    'etiquetaEn', 'etiquetaPrecio'];

  function _marcarBaseCambiada() {
    meta.lastUpload = new Date().toISOString();
    meta.baselineAt = meta.lastUpload;
    meta.reparado = Date.now();
  }

  /* El ITEM cambia de nombre en lo compartido: equivalentes, combos,
     medidas y proveedores propios. */
  async function _cambiarItemEnAjustes(de, a) {
    de = String(de); a = String(a);
    let toco = false;
    const gr = EQUIV.grupos.map((g) => {
      if (g.items.indexOf(de) < 0) return g;
      toco = true;
      return Object.assign({}, g, { items: g.items.map((x) => (x === de ? a : x)) });
    });
    if (toco) { EQUIV = { grupos: gr }; await _guardarEquiv(); }

    let tocoC = false;
    const lc = COMBOS.lista.map((c) => {
      if (!c.items.some((x) => String(x.item) === de)) return c;
      tocoC = true;
      return Object.assign({}, c, { items: c.items.map((x) => (String(x.item) === de ? Object.assign({}, x, { item: a }) : x)) });
    });
    if (tocoC) { COMBOS = { lista: lc }; await _guardarCombos(); }

    const vd = SECC.variantes.datos;
    if (vd && Array.isArray(vd.lista) && vd.lista.some((g) => g.items.some((x) => String(x.item) === de))) {
      await _guardarSeccion('variantes', { lista: vd.lista.map((g) => Object.assign({}, g, {
        items: g.items.map((x) => (String(x.item) === de ? Object.assign({}, x, { item: a }) : x)) })) });
    }

    const prov = meta.proveedores || {};
    const k = _clave(de);
    if (prov[k]) {
      await _guardarProv(_clave(a), prov[k]);
      await _guardarProv(k, '');
    }
  }

  async function devolverNombre(item, antes) {
    const p = byItem.get(String(item));
    if (!p) throw new Error('No está el ITEM ' + item + '.');
    const ref = antes || {};
    if (!String(ref.nombre || '').trim()) throw new Error('Falta el nombre de antes.');
    p.nombre = String(ref.nombre).trim();
    if (ref.categoria) p.categoria = String(ref.categoria).trim();
    if (ref.unidad) p.unidad = String(ref.unidad).trim();
    /* Si FelTec lo llama de otra forma, se apunta: así el próximo reporte
       no lo vuelve a pisar ni lo confunde con otro. */
    if (ref.nombreReporte && ref.nombreReporte !== p.nombre) p.nombreReporte = String(ref.nombreReporte);
    else delete p.nombreReporte;
    /* «Es el mismo producto, FelTec solo lo llama distinto»: nuestro nombre
       queda fijo, o el próximo reporte lo cambiaría por el de FelTec. */
    if (ref.fijar) {
      const f = fijadosDe(p);
      if (f.indexOf('nombre') < 0) f.push('nombre');
      p.fichaFijada = f.join(',');
    }
    p.tocadoEn = Date.now();
    await guardar(COLS.productos, (st) => st.put(p));
    _editado(p);
    _marcarBaseCambiada();
    await saveMeta();
    emitir('reparado', { item: p.item, como: 'nombre' });
    _empujar([{ item: p.item, nombre: p.nombre, categoria: p.categoria || '', unidad: p.unidad || '',
                nombreReporte: p.nombreReporte || '', fichaFijada: p.fichaFijada || '' }]);
    return p;
  }

  /* op: { a (ITEM destino; vacío = uno provisional nuevo),
           nombre, categoria, unidad, existencia (para el nuestro si va a uno
           nuevo), fila (lo que dice el reporte de FelTec de `de`, para dejarlo
           como el producto de FelTec) } */
  async function moverProducto(de, op) {
    op = op || {};
    de = String(de);
    const src = byItem.get(de);
    if (!src) throw new Error('No está el ITEM ' + de + '.');
    let a = String(op.a || '').trim();
    if (a && !/^[A-Za-z0-9._-]{1,40}$/.test(a)) throw new Error('El ITEM ' + a + ' no es válido.');
    if (a === de) throw new Error('El ITEM de destino es el mismo.');
    const existia = !!(a && byItem.get(a));
    if (!a) a = _itemProvisional();
    const dst0 = byItem.get(a) || null;
    if (dst0 && tieneImagen(a) && tieneImagen(de)) {
      throw new Error('El ITEM ' + a + ' ya tiene foto. Elige otro o quítale la foto primero.');
    }

    /* 1) Las fotos primero: si no se pueden mover, no se toca nada más. */
    await _cargarIndiceServidor();
    if (fotosServidor.has(de)) {
      if (!_claveEnvio()) throw new Error('Entra con tu nombre y clave para mover fotos.');
      let r, d;
      try {
        r = await fetch(API_FOTOS + '/_mover', { method: 'POST',
          headers: { 'content-type': 'application/json', 'x-fsj-clave': _claveEnvio() },
          body: JSON.stringify({ de, a }) });
        d = await r.json().catch(() => null);
      } catch (e) { throw new Error('No se pudo conectar con el sitio para mover las fotos.'); }
      if (!r.ok || !d || !d.ok) throw new Error('No se pudieron mover las fotos: ' + ((d && d.error) || r.status));
      _anotarFotos(a, { fotos: d.fotosA, ver: d.verA });
      _anotarFotos(de, { fotos: d.fotosDe, ver: d.verDe });
    }
    if (imagenes.has(de)) {
      const dataUri = imagenes.get(de);
      const stI = store(COLS.imagenes, 'readwrite');
      const nomFoto = String(op.nombre || (dst0 && dst0.nombre) || '');
      stI.put({ item: a, data: dataUri, t: imagenesT.get(de) || Date.now(), nombre: nomFoto });
      stI.delete(de);
      await txDone(stI.transaction);
      imagenes.set(a, dataUri); imagenesT.set(a, imagenesT.get(de) || Date.now());
      if (nomFoto) imagenesNombre.set(a, nomFoto); else imagenesNombre.delete(a);
      imagenes.delete(de); imagenesT.delete(de); imagenesNombre.delete(de);
    }

    /* 2) Lo nuestro, al destino. Si el destino es de FelTec, su nombre y su
       existencia se quedan (son de FelTec); si es nuevo, lleva el nombre de
       antes. */
    /* Un ITEM que FelTec tiene (viene en su reporte) pero este equipo todavía
       no: se crea con lo que dice el reporte. Uno que no existe en ningún
       lado es de aquí: nombre de antes y origen «panel». */
    const fd = !dst0 && op.filaDestino ? op.filaDestino : null;
    const dst = Object.assign({}, dst0 || (fd ? {
      item: a, nombre: String(fd.nombre || op.nombre || src.nombre), categoria: String(fd.categoria || ''),
      unidad: String(fd.unidad || 'Unidad'), existencia: numOf(fd.existencia), costo: 0,
    } : {
      item: a, nombre: String(op.nombre || src.nombre), categoria: String(op.categoria || src.categoria || ''),
      unidad: String(op.unidad || src.unidad || 'Unidad'), existencia: numOf(op.existencia), costo: 0,
      origen: 'panel',
    }));
    for (const k of CAMPOS_NUESTROS) if (src[k] !== undefined) dst[k] = src[k];
    const fijos = fijadosDe(src).filter((k) => k === 'marca' || k === 'especificaciones');
    dst.fichaFijada = fijos.join(',');
    if (numOf(dst.precio) > 0 && dst.bajaMotivo === 'sin-precio') { dst.activo = true; dst.bajaMotivo = ''; }
    dst.tocadoEn = Date.now();
    _editado(dst);

    /* 3) Y el ITEM de origen queda como el producto de FelTec, limpio: sin
       foto, sin nuestro precio, sin nuestro código ni ficha. Precio, el del
       reporte; sin él, de baja hasta que alguien se lo ponga (la regla de
       siempre para lo que llega sin precio). */
    const f = op.fila || null;
    const precioF = f ? numOf(f.precio) : 0;
    const limpio = Object.assign({}, src, {
      nombre: f && f.nombre ? String(f.nombre) : src.nombre,
      categoria: f && f.categoria ? String(f.categoria) : src.categoria,
      unidad: f && f.unidad ? String(f.unidad) : src.unidad,
      existencia: f ? numOf(f.existencia) : numOf(src.existencia),
      precio: precioF, promoAntes: 0, promoHasta: '', codigo: '', marca: '',
      especificaciones: '', presentaciones: '', destacado: false, fichaFijada: '',
      activo: precioF > 0, bajaMotivo: precioF > 0 ? '' : 'sin-precio', activoManual: false,
      etiquetaEn: 0, etiquetaPrecio: 0, tocadoEn: Date.now(),
    });
    delete limpio.nombreReporte; delete limpio.origen;
    /* Un ITEM provisional que se vincula con el de FelTec ya no hace falta:
       queda de baja (no se borra, por si acaso). */
    if (op.retirar) { limpio.activo = false; limpio.bajaMotivo = 'vinculado'; limpio.origen = 'panel'; }
    _editado(limpio);

    const st = store(COLS.productos, 'readwrite');
    st.put(dst); st.put(limpio);
    await txDone(st.transaction);

    /* 4) Lo compartido que nombraba al ITEM de origen ahora nombra al nuevo. */
    await loadAll();
    await _cambiarItemEnAjustes(de, a);

    _marcarBaseCambiada();
    await saveMeta();
    await loadAll();
    emitir('reparado', { item: de, a, como: 'mover' });

    /* 5) A los demás equipos y al catálogo, enseguida: los dos enteros. */
    const fichaDst = Object.assign(_fichaPublica(dst), {
      activo: dst.activo !== false, bajaMotivo: dst.bajaMotivo || '', activoManual: !!dst.activoManual,
      fichaFijada: dst.fichaFijada || '', etiquetaEn: numOf(dst.etiquetaEn), etiquetaPrecio: numOf(dst.etiquetaPrecio),
    });
    if (dst.origen) fichaDst.origen = dst.origen;
    const fichaSrc = Object.assign(_fichaPublica(limpio), {
      activo: limpio.activo !== false, bajaMotivo: limpio.bajaMotivo, activoManual: false,
      fichaFijada: '', etiquetaEn: 0, etiquetaPrecio: 0,
    });
    _empujar([fichaDst, fichaSrc]);
    return { de, a, nuevo: !existia, fotos: cuantasFotos(a) };
  }

  /* ------------------------------- Init ---------------------------------- */
  function init(baselineUrls, opciones) {
    /* Se guarda en marcha: si el empleado entra mientras esto todavía carga,
       la base del sitio se pide DESPUÉS, no encima. */
    _arranque = _init(baselineUrls, opciones);
    /* La pantalla de carga (cargando.js) se quita en cuanto hay inventario,
       o si no se pudo cargar: nunca se queda tapando la página. */
    const quitarCarga = () => { try { if (window.FSJ_CARGA) window.FSJ_CARGA.listo(); } catch (e) {} };
    _arranque.then(quitarCarga, quitarCarga);
    return _arranque;
  }

  async function _init(baselineUrls, opciones) {
    const op = opciones || {};
    await openDB();
    await loadAll();

    /* En el catálogo del cliente, si este equipo ya tiene el catálogo de una
       visita anterior, se enseña ya: la pantalla de carga se quita y la
       página se pinta con lo guardado. Lo nuevo del sitio llega después y
       se repinta solo. El panel sigue esperando a tenerlo todo. */
    if (op.publica && productos.length) {
      try { if (window.FSJ_CARGA) window.FSJ_CARGA.listo(); } catch (e) {}
      emitir('local', { count: productos.length });
    }

    /* Los combos se leen sin clave —son una oferta y el catálogo del cliente
       tiene que poder enseñarlos—, así que se piden siempre, también en la
       parte pública, donde nunca hay clave. */
    _bajarCombos().catch(() => {});
    /* Los grupos de «es lo mismo» también: el catálogo los usa para sugerir
       otra marca. Sin clave solo se leen. Con clave los recoge el arranque
       del empleado, que además puede tener que mandar los suyos. */
    if (!_claveEnvio()) _bajarEquiv().catch(() => {});
    /* Las marcas de la franja y los grupos por medida, igual: sin clave. */
    _bajarSeccion('marcas').catch(() => {});
    _bajarSeccion('variantes').catch(() => {});

    /* El índice de fotos del sitio no depende de la base: se pide ya, a la
       vez que ella, y se espera más abajo, donde se esperaba siempre. */
    const indiceFotos = _cargarIndiceServidor();

    /* Primero, la base guardada EN EL SITIO: es la que puede ser más nueva
       que los archivos publicados, porque no hace falta publicar para
       cambiarla. Si no está disponible se sigue con los .json de siempre. */
    let delServidor = 0;
    if (op.baseServidor !== false) {
      try { delServidor = await _bajarBaseServidor({ publica: !!op.publica }); }
      catch (e) { delServidor = 0; }
    }

    // Carga la base publicada del sitio si no hay datos locales, o si la base
    // publicada es más nueva que la que ya tenemos (actualización automática).
    const urls = delServidor ? [] : (baselineUrls || ['./inventario-data.json', '../inventario-data.json']);
    for (const url of urls) {
      try {
        const r = await fetch(url, { cache: 'no-store' });
        if (!r.ok) continue;
        const d = await r.json();
        const baseAt = d.generatedAt || '';
        /* `parcial` cuando lo que se está cargando es el archivo del cliente:
           no trae los dados de baja, y borrarlos aquí dejaría al panel sin
           ellos hasta el próximo Excel. */
        const parcial = !!op.publica && /catalogo-data\.json$/.test(url);
        /* Ojo: aquí NO se fuerza nada. El archivo publicado es viejo por
           definición; volver a cargarlo "por si acaso" pisaría las ofertas y
           los precios que se acaban de tocar en este equipo. Solo la base del
           sitio, que sí está al día, se pide de más. */
        /* Salvo una cosa: si este equipo solo tiene la lista del cliente (le
           faltan los dados de baja), el panel carga el archivo COMPLETO aunque
           sea más viejo. Antes se quedaba esperando a la base del sitio, y si
           el sitio no tenía ninguna guardada, el aviso de «base a medias» no
           se iba nunca. */
        const cojo = !op.publica && !parcial && !!meta.baselineParcial;
        if (!productos.length || cojo || (baseAt && baseAt > (meta.baselineAt || ''))) {
          await importarBaseline(d, { parcial });
        }
        break;
      } catch (e) { /* no disponible */ }
    }
    // ¿Hay servidor de fotos? (Netlify) — si sí, las fotos son automáticas
    await indiceFotos;
    /* El catálogo que ya se enseñó con lo guardado (evento 'local') no
       sabía qué productos tienen foto en el sitio: se avisa para que la
       cuadrícula y la ficha abierta las enseñen ya, sin esperar al final. */
    if (op.publica && servidorActivo) emitir('fotos-indice', { count: fotosServidor.size });

    /* Lo que hayan cambiado los demás desde que se publicó el archivo. Va
       después de la base, porque se aplica ENCIMA de ella. Si no hay servidor
       no pasa nada: se sigue trabajando con lo que hay en el equipo. */
    await _bajarCambiosServidor();
    /* Y lo que quedó pendiente de mandar la última vez (sin internet, o con la
       sesión cerrada). Sin esperar: no hay por qué retrasar la pantalla. */
    _reintentarCola();

    /* Fotos publicadas dentro de un archivo (no pisan las locales del equipo).
       Es el método viejo, de cuando no había servidor de fotos. Si el servidor
       está activo ese archivo sobra, y pedirlo solo deja un 404 en la consola
       de cada página. Se busca únicamente cuando hace falta de verdad. */
    for (const url of (servidorActivo ? [] : ['./imagenes-data.json', '../imagenes-data.json'])) {
      try {
        const r = await fetch(url, { cache: 'no-store' });
        if (!r.ok) continue;
        const d = await r.json();
        if (d && d.imagenes) {
          const st = store(COLS.imagenes, 'readwrite');
          let n = 0;
          for (const k of Object.keys(d.imagenes)) {
            if (imagenes.has(String(k))) continue;      // conserva la local
            st.put({ item: String(k), data: d.imagenes[k] });
            imagenes.set(String(k), d.imagenes[k]);
            n++;
          }
          if (n) await txDone(st.transaction);
        }
        break;
      } catch (e) { /* no disponible */ }
    }
    return stats();
  }

  return {
    init, importarExcel, importarBaseline,
    analizarArchivo, aplicarAnalisis,
    buscar, porCodigo, porItem, codigoEfectivo,
    asignarCodigo, actualizarPrecio,
    guardarImagen, quitarImagen, getImagen, tieneImagen, pesoImagenes,
    setClaveServidor, servidorDisponible, fotoEnServidor,
    sincronizar, estadoSincronizacion,
    setClaveFotos, getClaveFotos, tieneClaveFotos, ultimoErrorServidor,
    palabrasDe, coincideTexto,
    guardarBaseEnServidor, estadoBaseServidor, bajarBaseServidor: _bajarBaseServidor,
    guardarTodo, pendientesDelCliente, completarBase,
    fotosDe, cuantasFotos, subirFotoExtra, quitarFoto, MAX_FOTOS_PRODUCTO,
    marcasCatalogo, setMarcaCatalogo, quitarMarcaCatalogo, moverMarcaCatalogo,
    subirLogoMarca, quitarLogoMarca,
    variantes, varianteDe, setVariante, quitarDeVariante, etiquetaSugerida, MAX_VARIANTES,
    parecidosPorMedida,
    categoriasTodas, marcasTodas, visitasTop,
    estadoEtiqueta, marcarEtiqueta, sinEtiqueta,
    proveedores, setProveedorDeMarca, setProveedores, proveedorDeMarca, SIN_PROVEEDOR,
    proveedoresDeMarca, proveedoresDeProducto, proveedorDeProducto, tieneProveedorPropio,
    setProveedoresDeMarca, setProveedoresDeProducto,
    equivalencias, grupoDe, equivalentesDe, setGrupoEquivalente, quitarDeGrupo,
    borrarGrupo, estadoEquivalencias, bajarEquivalencias: _bajarEquiv,
    presentacionesDe, setPresentaciones, ahorroPresentacion, MAX_PRESENTACIONES,
    combos, combosDe, setCombo, borrarCombo, precioSuelto, estadoCombos,
    bajarCombos: _bajarCombos,
    estadoProveedores, bajarProveedores: _bajarProveedores,
    setDestacado, historial, catalogo, categorias, sinPrecio, recientes, tocar, marcarVisto,
    setMarca, setFicha, soltarFicha, fichaFijada, FICHA_CAMPOS,
    diferenciasConReporte,
    analizarConteo, analizarConteoFilas, analizarListadoDelSitio, listadoDelSitio,
    reparaTexto, reparaFilas, sospechaDePrecio,
    aplicarConteo, setActivo, deBaja, altaProducto, setCodigo,
    parecidoNombres, esOtroProducto, esProvisional, nombreDeReporte, palabrasProducto: _palabrasProducto,
    respaldosLocales, respaldoLocal, respaldarAhora, descargarRespaldo,
    versionesBase, bajarVersionBase, restaurarVersionBase, nombresDeFotos,
    devolverNombre, moverProducto,
    todos: () => productos.slice(),
    setPromo, quitarPromo, promociones, enOferta, descuento,
    publicar, publicarCatalogo, publicarImagenes, publicarShowcase, exportarCambios, limpiarCambios,
    marcarPublicado, pendientes,
    stats, disponible, onCambio,
    get cambios() { return cambios.slice(); },
  };
})();
