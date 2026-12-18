/* ==========================================================================
   Reporte PDF (semanal, mensual o del período que se elija)
   Ferretería San José — solo gerencia

   QUÉ HACE
   Con los mismos archivos del tablero (ZIP de DTE, inventario y, si está, el
   Excel de ventas) arma un PDF con TODAS las métricas que se pueden sacar de
   esos datos, para el período elegido, y lo compara con el período anterior
   si los archivos lo cubren. El PDF se arma en esta computadora y se
   descarga aquí: las ventas no se mandan a ningún lado.
   Lo único que se pide al sitio (si se marca «Incluir el sitio web») son sus
   contadores: fotos, visitas del catálogo y el contador de visitas de
   /api/metricas (sin datos personales). Se LEE con la clave de quien entró
   y no se manda nada de las ventas.

   EL FORMATO (las secciones del PDF, en este orden)
     Portada  Período, con qué se compara y «Lo que hay que mirar».
     1. Ventas            totales, IVA, documentos, ticket, unidades, por día,
                          por día de la semana, por hora, contado y crédito,
                          formas de pago, descuentos, anulaciones, compras.
     2. Productos         ABC (Pareto), los más vendidos en dinero y en
                          unidades, categorías.
     3. Precios y margen  productos con varios precios, ventas debajo del
                          precio habitual, de C. VENTA y del costo; margen por
                          categoría y por producto; ventas con pérdida.
     4. Inventario        valor a costo y a C. VENTA, semáforo, pedido
                          sugerido, urgentes, dinero parado, días de
                          inventario, existencias negativas, sin costo.
     5. Clientes          identificados y VARIOS, recurrentes, nuevos,
                          crédito fiscal, los que más compran, concentración.
     6. Vendedores        cuánto vende y cómo vende cada uno.
     7. Sitio web         visitas, origen, dispositivo, horas, búsquedas y lo
                          que no se encuentra, cotizaciones por WhatsApp,
                          Llamar y Cómo llegar; catálogo publicado, fotos,
                          lo más visto y si se vendió.
     8. Calidad de datos  lo que se leyó, el cuadre con FelTec y los avisos.
     9. Glosario          cómo se calcula cada número.

   El inventario es una foto del día del reporte de FelTec: la sección 4 usa
   las ventas de TODO lo cargado (más días = pedido más confiable).
   ========================================================================== */
(function () {
  'use strict';

  var A = null, U = null;                // window.FSJTablero y sus utilidades
  var OPC = { tipo: 'semana', semana: '', mes: '', desde: '', hasta: '', comparar: true, web: true, clientes: true };
  var CLAVE_OPC = 'fsj-reporte-opciones';
  try {
    var guardadas = JSON.parse(localStorage.getItem(CLAVE_OPC) || '{}') || {};
    ['tipo', 'comparar', 'web', 'clientes'].forEach(function (k) { if (k in guardadas) OPC[k] = guardadas[k]; });
  } catch (e) {}
  function guardarOpc() {
    try {
      localStorage.setItem(CLAVE_OPC, JSON.stringify({ tipo: OPC.tipo, comparar: OPC.comparar, web: OPC.web, clientes: OPC.clientes }));
    } catch (e) {}
  }

  var MESES_L = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre',
                 'octubre', 'noviembre', 'diciembre'];
  var DIAS_L = ['Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado', 'Domingo'];

  /* ============================ 1. PERÍODOS =============================== */
  function dow(s) { return new Date(U.aUTC(s)).getUTCDay(); }                  // 0 = domingo
  function finDeMes(s) { return new Date(Date.UTC(+s.slice(0, 4), +s.slice(5, 7), 0)).toISOString().slice(0, 10); }
  function mesSiguiente(m) { var y = +m.slice(0, 4), n = +m.slice(5, 7); return n === 12 ? (y + 1) + '-01' : y + '-' + String(n + 1).padStart(2, '0'); }
  function mesAnterior(m) { var y = +m.slice(0, 4), n = +m.slice(5, 7); return n === 1 ? (y - 1) + '-12' : y + '-' + String(n - 1).padStart(2, '0'); }
  function nombreMes(m) { return MESES_L[+m.slice(5, 7) - 1] + ' ' + m.slice(0, 4); }
  function rango(desde, hasta) {
    if (desde === hasta) return U.fechaBonita(desde);
    var a = desde.split('-'), b = hasta.split('-');
    if (a[0] === b[0] && a[1] === b[1]) return (+a[2]) + ' al ' + U.fechaBonita(hasta);
    if (a[0] === b[0]) return (+a[2]) + ' ' + U.MESES[+a[1] - 1] + ' al ' + U.fechaBonita(hasta);
    return U.fechaBonita(desde) + ' al ' + U.fechaBonita(hasta);
  }

  /* Semanas de lunes a domingo que caen COMPLETAS en lo cargado. */
  function semanas(D) {
    var l = [];
    for (var lun = U.sumarDias(D.inicio, (8 - dow(D.inicio)) % 7); U.sumarDias(lun, 6) <= D.fin; lun = U.sumarDias(lun, 7)) {
      l.push({ desde: lun, hasta: U.sumarDias(lun, 6) });
    }
    return l.reverse();
  }
  /* Los meses que tocan lo cargado, y si están completos. */
  function meses(D) {
    var l = [];
    for (var m = D.inicio.slice(0, 7); m <= D.fin.slice(0, 7); m = mesSiguiente(m)) {
      var ini = m + '-01', fin = finDeMes(ini);
      var desde = ini < D.inicio ? D.inicio : ini, hasta = fin > D.fin ? D.fin : fin;
      l.push({ mes: m, desde: desde, hasta: hasta, completo: desde === ini && hasta === fin });
    }
    return l.reverse();
  }

  function periodoElegido(D) {
    var p;
    if (OPC.tipo === 'todo') {
      p = { tipo: 'todo', desde: D.inicio, hasta: D.fin, nombre: 'Todo lo cargado', clase: 'del período' };
    } else if (OPC.tipo === 'mes') {
      var ms = meses(D), m = ms.filter(function (x) { return x.mes === OPC.mes; })[0] ||
        ms.filter(function (x) { return x.completo; })[0] || ms[0];
      p = { tipo: 'mes', desde: m.desde, hasta: m.hasta, mes: m, clase: 'mensual',
            nombre: nombreMes(m.mes).replace(/^./, function (c) { return c.toUpperCase(); }) +
              (m.completo ? '' : ' (incompleto: del ' + rango(m.desde, m.hasta) + ')') };
    } else if (OPC.tipo === 'fechas') {
      var d = OPC.desde || D.inicio, h = OPC.hasta || D.fin;
      if (d < D.inicio) d = D.inicio;
      if (h > D.fin) h = D.fin;
      if (h < d) h = d;
      p = { tipo: 'fechas', desde: d, hasta: h, nombre: 'Del ' + rango(d, h), clase: 'del período' };
    } else {
      var ws = semanas(D), w = ws.filter(function (x) { return x.desde === OPC.semana; })[0] || ws[0];
      if (w) p = { tipo: 'semana', desde: w.desde, hasta: w.hasta, nombre: 'Semana del ' + rango(w.desde, w.hasta), clase: 'semanal' };
      else {
        var d7 = U.sumarDias(D.fin, -6);
        if (d7 < D.inicio) d7 = D.inicio;
        p = { tipo: 'semana', desde: d7, hasta: D.fin, nombre: 'Últimos días: del ' + rango(d7, D.fin) +
              ' (no hay una semana completa de lunes a domingo)', clase: 'semanal' };
      }
    }
    p.dias = U.diasEntre(p.desde, p.hasta) + 1;
    return p;
  }

  /* El período anterior, del mismo largo (o el mes anterior entero), solo si
     los archivos lo cubren completo. */
  function periodoAnterior(per, D) {
    var desde, hasta;
    if (per.tipo === 'mes' && per.mes && per.mes.completo) {
      var m = mesAnterior(per.mes.mes);
      desde = m + '-01'; hasta = finDeMes(desde);
    } else {
      hasta = U.sumarDias(per.desde, -1);
      desde = U.sumarDias(per.desde, -per.dias);
    }
    if (desde < D.inicio) return null;
    return { desde: desde, hasta: hasta, dias: U.diasEntre(desde, hasta) + 1, nombre: 'del ' + rango(desde, hasta) };
  }

  /* ============================ 2. CUENTAS ================================ */
  function suma(l, f) { return l.reduce(function (a, x) { return a + (f ? f(x) : x); }, 0); }
  function mediana(l) {
    if (!l.length) return 0;
    var s = l.slice().sort(function (a, b) { return a - b; }), m = Math.floor(s.length / 2);
    return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
  }
  function porDesc(k) { return function (a, b) { return (b[k] || 0) - (a[k] || 0); }; }
  function costoU(it) {
    if (!it || it.sinCosto) return null;
    return A.param().compraConIva ? it.cCompra / 1.13 : it.cCompra;
  }
  /* El mismo criterio del panel de inventario: C. VENTA que es el costo + 13 %. */
  function pareceCostoMasIva(it) {
    return it.cVenta > 0 && it.cCompra > 0 && Math.abs(it.cVenta - it.cCompra * 1.13) <= it.cCompra * 1.13 * 0.011;
  }

  function metricas(s) {
    var I = A.estado().inv, t = s.totales, m = { s: s };

    /* ---- Ventas ---- */
    var v = m.ventas = {
      conIva: t.conIva, sinIva: t.sinIva, iva: t.conIva - t.sinIva, docs: t.docs, lineas: t.lineas, ticket: t.ticket,
      unidades: 0, exento: 0, descuento: 0, docsDescuento: 0, fact: { n: 0, v: 0 }, ccf: { n: 0, v: 0 },
      contado: { n: 0, v: 0 }, credito: { n: 0, v: 0 }, otraCond: { n: 0, v: 0 }, pagos: {}, pagosSinMonto: 0,
    };
    var tickets = [];
    s.ventas.forEach(function (doc) {
      tickets.push(doc.conIva);
      var td = doc.tipo === '03' ? v.ccf : v.fact; td.n++; td.v += doc.conIva;
      var c = doc.condicion === '2' ? v.credito : doc.condicion === '1' ? v.contado : v.otraCond; c.n++; c.v += doc.conIva;
      var conDesc = false;
      doc.lineas.forEach(function (l) {
        v.unidades += l.cant;
        if (!l.gravada) v.exento += l.sinIva;
        if (l.descu > 0) { v.descuento += l.descu; conDesc = true; }
      });
      if (conDesc) v.docsDescuento++;
      var sumaPagos = 0;
      (doc.pagosDet || []).forEach(function (p) {
        if (p.monto > 0) { var k = p.codigo || '99'; v.pagos[k] = (v.pagos[k] || 0) + p.monto; sumaPagos += p.monto; }
      });
      if (!sumaPagos) v.pagosSinMonto += doc.conIva;
    });
    v.ticketMediana = mediana(tickets);
    v.ticketMax = tickets.length ? Math.max.apply(null, tickets) : 0;
    v.lineasDoc = t.docs ? t.lineas / t.docs : 0;
    v.unidadesDoc = t.docs ? v.unidades / t.docs : 0;
    v.productos = s.prods.size;
    var diasV = Object.keys(s.porDia).sort();
    v.diasConVenta = diasV.length;
    v.ventaDia = s.dias ? t.conIva / s.dias : 0;
    v.ventaDiaActivo = diasV.length ? t.conIva / diasV.length : 0;
    v.porDia = s.porDia;
    diasV.forEach(function (f) {
      var x = s.porDia[f];
      if (!v.mejorDia || x.conIva > v.mejorDia.v) v.mejorDia = { fecha: f, v: x.conIva, docs: x.docs };
      if (!v.peorDia || x.conIva < v.peorDia.v) v.peorDia = { fecha: f, v: x.conIva, docs: x.docs };
    });
    v.semana = DIAS_L.map(function (n) { return { nombre: n, v: 0, docs: 0, dias: 0 }; });
    for (var f = s.inicio, g = 0; f <= s.fin && g < 400; f = U.sumarDias(f, 1), g++) {
      var x = v.semana[(dow(f) + 6) % 7], pd = s.porDia[f];
      x.dias++;
      if (pd) { x.v += pd.conIva; x.docs += pd.docs; }
    }
    v.semana.forEach(function (x) { x.prom = x.dias ? x.v / x.dias : 0; });
    v.porHora = s.porHora; v.porHoraDinero = s.porHoraDinero;
    var hp = -1;
    s.porHoraDinero.forEach(function (y, h) { if (hp < 0 || y > s.porHoraDinero[hp]) hp = h; });
    v.horaPico = hp >= 0 && s.porHoraDinero[hp] > 0 ? hp : null;
    var anul = s.anuladosReg.concat(s.invalidadosXls);
    v.anulados = { n: anul.length, v: suma(anul, function (d) { return d.conIva || d.totalPagar || 0; }) };
    v.tasaAnul = (anul.length + t.docs) ? anul.length / (anul.length + t.docs) : 0;
    v.compras14 = { n: s.compras14.length, v: suma(s.compras14, function (d) { return d.totalPagar || d.conIva || 0; }) };

    /* ---- Productos ---- */
    var lista = [];
    s.prods.forEach(function (p, clave) {
      var it = I ? I.items.get(clave) : null;
      lista.push({ clave: clave, codigo: it ? String(it.item) : U.codigoVisible(clave), nombre: it ? it.nombre : p.nombre,
        categoria: it ? (it.categoria || '(sin categoría)') : '(no está en el inventario)',
        cant: p.cant, conIva: p.conIva, sinIva: p.sinIva, p: p, it: it });
    });
    m.prods = lista;
    m.topDinero = lista.slice().sort(porDesc('conIva')).slice(0, 20);
    m.topUnidades = lista.slice().sort(porDesc('cant')).slice(0, 15);
    var tot = suma(lista, function (x) { return x.conIva; }) || 1, acum = 0;
    m.abc = { A: { n: 0, v: 0 }, B: { n: 0, v: 0 }, C: { n: 0, v: 0 } };
    lista.slice().sort(porDesc('conIva')).forEach(function (x) {
      var antes = acum / tot, cl = antes < 0.8 ? 'A' : antes < 0.95 ? 'B' : 'C';
      acum += x.conIva; m.abc[cl].n++; m.abc[cl].v += x.conIva;
    });
    var cats = {};
    lista.forEach(function (x) {
      var c = cats[x.categoria] || (cats[x.categoria] = { nombre: x.categoria, conIva: 0, sinIva: 0, cant: 0, n: 0 });
      c.conIva += x.conIva; c.sinIva += x.sinIva; c.cant += x.cant; c.n++;
    });
    m.categorias = Object.keys(cats).map(function (k) { return cats[k]; }).sort(porDesc('conIva'));

    /* ---- Precios ---- */
    var pr = m.precios = { varios: 0, bajoCVenta: 0, bajoCostoLineas: 0, perdida: 0, conPerdida: [] };
    lista.forEach(function (x) {
      var precios = {}, cu = costoU(x.it), perd = 0;
      x.p.lineas.forEach(function (l) {
        if (!(l.cant > 0)) return;
        precios[l.puCon.toFixed(2)] = 1;
        if (x.it && x.it.cVenta > 0 && l.efCon < x.it.cVenta - 0.005) pr.bajoCVenta++;
        if (cu != null && l.efSin < cu - 0.005) { pr.bajoCostoLineas++; perd += (cu - l.efSin) * l.cant; }
      });
      if (Object.keys(precios).length > 1) pr.varios++;
      if (perd > 0) { pr.perdida += perd; pr.conPerdida.push({ codigo: x.codigo, nombre: x.nombre, perdida: perd, cant: x.cant }); }
    });
    pr.conPerdida.sort(porDesc('perdida'));

    /* ---- Margen (con el costo del inventario) ---- */
    if (I) {
      var mg = m.margenes = { medible: 0, noMedible: 0, costo: 0, porCat: {}, lista: [], sinCostoVendidos: 0 };
      lista.forEach(function (x) {
        var cu = costoU(x.it);
        if (cu == null) { mg.noMedible += x.sinIva; mg.sinCostoVendidos++; return; }
        var c = cu * x.cant, mar = x.sinIva - c;
        mg.medible += x.sinIva; mg.costo += c;
        mg.lista.push({ codigo: x.codigo, nombre: x.nombre, categoria: x.categoria, cant: x.cant, venta: x.sinIva,
                        costo: c, margen: mar, pct: x.sinIva ? mar / x.sinIva : 0 });
        var pc = mg.porCat[x.categoria] || (mg.porCat[x.categoria] = { venta: 0, costo: 0 });
        pc.venta += x.sinIva; pc.costo += c;
      });
      mg.margen = mg.medible - mg.costo;
      mg.pct = mg.medible ? mg.margen / mg.medible : null;
      mg.cobertura = (mg.medible + mg.noMedible) ? mg.medible / (mg.medible + mg.noMedible) : 0;
      mg.cats = Object.keys(mg.porCat).map(function (k) {
        var c = mg.porCat[k]; return { categoria: k, venta: c.venta, costo: c.costo, margen: c.venta - c.costo,
                                       pct: c.venta ? (c.venta - c.costo) / c.venta : 0 };
      }).sort(porDesc('margen'));
      mg.top = mg.lista.slice().sort(porDesc('margen')).slice(0, 12);
      var neg = mg.lista.filter(function (x) { return x.margen < -0.005; });
      mg.nNegativos = neg.length;
      mg.negativos = neg.sort(function (a, b) { return a.margen - b.margen; }).slice(0, 12);
    }

    /* ---- Clientes ---- */
    var cl = m.clientes = { varios: { n: 0, v: 0 }, ident: { n: 0, v: 0 }, mapa: {} };
    s.ventas.forEach(function (doc) {
      if (A.esVarios(doc.receptor)) { cl.varios.n++; cl.varios.v += doc.conIva; return; }
      cl.ident.n++; cl.ident.v += doc.conIva;
      var k = doc.receptor.doc || doc.receptor.nrc || U.normEnc(doc.receptor.nombre);
      var c = cl.mapa[k] || (cl.mapa[k] = { k: k, nombre: doc.receptor.nombre, nrc: doc.receptor.nrc, facturas: 0,
                                            total: 0, ultima: '', credito: 0 });
      c.facturas++; c.total += doc.conIva;
      if (doc.fecha > c.ultima) c.ultima = doc.fecha;
      if (doc.condicion === '2') c.credito += doc.conIva;
    });
    var lc = Object.keys(cl.mapa).map(function (k) { return cl.mapa[k]; }).sort(porDesc('total'));
    cl.unicos = lc.length;
    cl.recurrentes = lc.filter(function (c) { return c.facturas >= 2; }).length;
    var nrc = lc.filter(function (c) { return c.nrc; });
    cl.conNrc = nrc.length; cl.vNrc = suma(nrc, function (c) { return c.total; });
    cl.top = lc.slice(0, 15);
    cl.top10 = cl.ident.v ? suma(lc.slice(0, 10), function (c) { return c.total; }) / cl.ident.v : 0;
    cl.pctIdent = t.docs ? cl.ident.n / t.docs : 0;
    cl.pctIdentV = t.conIva ? cl.ident.v / t.conIva : 0;
    cl.ticketIdent = cl.ident.n ? cl.ident.v / cl.ident.n : 0;
    cl.ticketVarios = cl.varios.n ? cl.varios.v / cl.varios.n : 0;

    /* ---- Vendedores (las mismas cuentas de la pestaña Vendedores) ---- */
    var campoK = s.campoVendedor;
    m.vendCampo = (A.camposVendedor() || []).filter(function (c) { return c.campo === campoK; })[0] || null;
    m.vendedores = campoK ? A.con(s, function () { return A.vendedores(campoK); }) : [];
    pr.bajoHab = suma(m.vendedores, function (x) { return x.bajoHab; });
    pr.bajoHabDinero = suma(m.vendedores, function (x) { return x.bajoHabDinero; });
    return m;
  }

  /* El inventario es del día del reporte de FelTec; se mide con las ventas de
     TODO lo cargado (D), que da un pedido más confiable que una semana. */
  /* FelTec pone existencias enormes (999,978 m³ de grava, 10 millones de
     cubetas de arena) a lo que se vende sin controlar existencia. Eso no es
     inventario: se aparta para que no infle el valor ni los días. */
  var RELLENO = 100000;
  function inventario(D) {
    var I = A.estado().inv;
    if (!I) return null;
    var r = { fecha: I.fecha, n: I.items.size, conExist: 0, negativas: I.negativas, sinCosto: I.sinCosto,
              sinCostoConExist: 0, valorCosto: 0, sospecha: 0, sospechaVendidos: 0, relleno: [], pesados: [],
              dias: D.dias, inicio: D.inicio, fin: D.fin };
    I.items.forEach(function (it) {
      if (it.existencia >= RELLENO) {
        r.relleno.push({ codigo: String(it.item), nombre: it.nombre, existencia: it.existencia });
      } else if (it.existencia > 0) {
        r.conExist++;
        var cu = costoU(it);
        if (cu == null) r.sinCostoConExist++;
        else {
          r.valorCosto += it.existencia * cu;
          r.pesados.push({ codigo: String(it.item), nombre: it.nombre, unidad: it.unidad, existencia: it.existencia,
                           costo: cu, valor: it.existencia * cu });
        }
      }
      if (pareceCostoMasIva(it)) { r.sospecha++; if (D.prods.has(it.clave)) r.sospechaVendidos++; }
    });
    r.pesados = r.pesados.sort(porDesc('valor')).slice(0, 10);
    r.pesados.forEach(function (x) { x.pct = r.valorCosto ? x.valor / r.valorCosto : 0; });
    var sem = r.sem = { rojo: 0, amarillo: 0, verde: 0, gris: 0, sininv: 0 };
    var pedido = r.pedido = { n: 0, costo: 0, sinCosto: 0 }, parado = r.parado = { n: 0, v: 0, sinCosto: 0, lista: [] };
    var cob = [];
    D.filas.forEach(function (f) {
      sem[f.semaforo] = (sem[f.semaforo] || 0) + 1;
      if (f.pedido > 0) { pedido.n++; if (f.costoPedido) pedido.costo += f.costoPedido; else pedido.sinCosto++; }
      if (f.semaforo === 'gris' && f.existencia > 0 && f.existencia < RELLENO) {
        parado.n++;
        if (f.sinCosto) parado.sinCosto++;
        else { parado.v += f.existencia * f.costo; parado.lista.push({ codigo: f.codigo, nombre: f.nombre, categoria: f.categoria,
                                                                       existencia: f.existencia, valor: f.existencia * f.costo }); }
      }
      if (f.cobertura != null) cob.push(f.cobertura);
    });
    parado.lista.sort(porDesc('valor'));
    r.coberturaMediana = cob.length ? mediana(cob) : null;
    r.urgentes = D.filas.filter(function (f) { return f.semaforo === 'rojo'; }).sort(porDesc('ventaDiaria')).slice(0, 25);
    r.sinInvVenta = 0;
    D.filas.forEach(function (f) { if (f.semaforo === 'sininv') { var p = D.prods.get(f.clave); if (p) r.sinInvVenta += p.conIva; } });
    var cogs = 0;
    D.prods.forEach(function (p, k) {
      var it = I.items.get(k), cu = costoU(it);
      if (cu != null && it.existencia < RELLENO) cogs += cu * p.cant;
    });
    r.cogsDia = D.dias ? cogs / D.dias : 0;
    r.diasInventario = r.cogsDia > 0 ? r.valorCosto / r.cogsDia : null;
    return r;
  }

  function calidad(D) {
    var E = A.estado(), Z = E.zip, X = E.xls, I = E.inv, q = {};
    q.json = Z.totalJson; q.porTipo = (D.lectura && D.lectura.porTipo) || {};
    q.anulaciones = Z.anulaciones.length;
    q.anulacionesEnZip = Z.anulaciones.filter(function (a) { return a.enZip; }).length;
    q.ilegibles = Z.ilegibles.length + Z.desconocidos.length;
    q.lineas = D.lectura ? D.lectura.lineasTodas : 0;
    q.codigos = D.lectura ? D.lectura.codigosTodos : 0;
    q.anuladosReg = D.anuladosReg.length; q.invalidados = D.invalidadosXls.length;
    q.compras14 = D.compras14.length; q.otros = D.otrosTipos.length;
    if (X) {
      q.xls = { filas: X.filas.length, facturada: 0, invalidado: 0 };
      X.filas.forEach(function (f) { if (f.estado === 'FACTURADA') q.xls.facturada++; else if (f.estado === 'INVALIDADO') q.xls.invalidado++; });
    }
    q.cuadre = D.cuadre || null;
    var campo = (D.vendCampos || []).filter(function (c) { return c.campo === D.campoVendedor; })[0];
    q.vendedor = campo ? { etiqueta: campo.etiqueta, docs: campo.docs, de: D.ventas.length } : null;
    if (I) q.inv = { archivo: I.archivo, fecha: I.fecha, sinCosto: I.sinCosto, negativas: I.negativas, repetidos: I.repetidos, sinCodigo: I.sinCodigo };
    q.archivos = { zip: Z.archivo, inv: I ? I.archivo : '', xls: X ? X.archivo : '' };
    return q;
  }

  /* Lo que se lee del sitio: solo contadores (sin mandar nada de las ventas).
     per y antWeb son las fechas: el contador del sitio no depende de los
     archivos, así que el período anterior se pide aunque el ZIP no lo traiga. */
  function leerSitio(per, antWeb) {
    var pin = '';
    try { var u = window.FSJAuth && window.FSJAuth.usuario(); pin = (u && u.pin) || ''; } catch (e) {}
    var j = function (url, h) {
      return fetch(url, { headers: h || {}, cache: 'no-store' }).then(function (r) {
        return r.ok ? r.json() : Promise.reject(new Error('respuesta ' + r.status));
      });
    };
    var conClave = function (url) {
      return pin ? j(url, { 'x-fsj-clave': pin }).catch(function (e) { return { error: e.message }; })
                 : Promise.resolve({ error: 'sin clave' });
    };
    var met = function (p) { return p ? conClave('/api/metricas?desde=' + p.desde + '&hasta=' + p.hasta) : Promise.resolve(null); };
    return Promise.all([
      j('/api/base').catch(function () { return null; }),
      j('/api/fotos').catch(function () { return null; }),
      conClave('/api/visitas?top=30&conteo=1'),
      met(per), met(antWeb),
    ]).then(function (r) { return { base: r[0], fotos: r[1], visitas: r[2], met: r[3], metAnt: r[4] }; });
  }
  /* El período anterior para el contador del sitio: igual que periodoAnterior,
     pero sin pedir que los archivos lo cubran. */
  function anteriorWeb(per) {
    var desde, hasta;
    if (per.tipo === 'mes' && per.mes && per.mes.completo) {
      desde = mesAnterior(per.mes.mes) + '-01'; hasta = finDeMes(desde);
    } else {
      hasta = U.sumarDias(per.desde, -1); desde = U.sumarDias(per.desde, -per.dias);
    }
    return { desde: desde, hasta: hasta, nombre: 'del ' + rango(desde, hasta) };
  }
  /* El contador del sitio, ya ordenado para el reporte (o null si no hay). */
  var NOMBRE_ORIGEN = { google: 'Google', bing: 'Bing', 'otro buscador': 'Otro buscador', facebook: 'Facebook', instagram: 'Instagram',
                        whatsapp: 'WhatsApp', tiktok: 'TikTok', youtube: 'YouTube', x: 'X (Twitter)', 'otro sitio': 'Otro sitio',
                        directo: 'Directo o enlace guardado' };
  var NOMBRE_DISP = { movil: 'Celular', tableta: 'Tableta', pc: 'Computadora' };
  var NOMBRE_PAG = { inicio: 'Portada', catalogo: 'Catálogo', otra: 'Otras páginas' };
  function resumenWeb(r) {
    if (!r || !r.ok || !r.total) return null;
    var t = r.total, ev = t.ev || {};
    var s = function (k) { return suma(r.dias || [], function (x) { return Number(x[k]) || 0; }); };
    var lista = function (mapa, nombres) {
      return Object.keys(mapa || {}).map(function (k) { return { k: nombres ? (nombres[k] || k) : k, n: Number(mapa[k]) || 0 }; })
        .filter(function (x) { return x.n > 0; }).sort(porDesc('n'));
    };
    /* El contador guarda marcas y categorías en minúscula: «truper» se muestra «Truper». */
    var nombres = function (l) { l.forEach(function (x) { x.k = x.k.replace(/(^|[\s\-\/])([a-zñ])/g, function (z, p, c) { return p + c.toUpperCase(); }); }); return l; };
    var visitas = t.visitas || 0, cot = ev.cotizaciones || 0;
    return {
      desde: r.desde, hasta: r.hasta, inicio: r.inicio, dias: r.dias || [],
      visitas: visitas, paginas: t.paginas || 0, nuevos: t.nuevos || 0, seg: t.seg || 0,
      porVisita: visitas ? (t.paginas || 0) / visitas : 0, pctNuevos: visitas ? (t.nuevos || 0) / visitas : null,
      segVisita: visitas ? (t.seg || 0) / visitas : 0,
      cot: cot, cotTotal: t.cotTotal || 0, tasaCot: visitas ? cot / visitas : null,
      contactos: (ev.wa || 0) + (ev.waFicha || 0) + (ev.llamar || 0) + (ev.llegar || 0),
      busquedas: s('busquedas'), sinResultado: s('sinResultado'),
      ev: ev, origen: lista(t.origen, NOMBRE_ORIGEN), disp: lista(t.disp, NOMBRE_DISP), pag: lista(t.pag, NOMBRE_PAG),
      ref: lista(t.ref), busq: lista(t.busq), sinRes: lista(t.sinRes), marcas: nombres(lista(t.marcas)), cats: nombres(lista(t.cats)),
      horas: t.horas || {}, sinResMapa: t.sinRes || {},
    };
  }
  /* Segundos a «2 min 10 s». */
  function duracion(seg) {
    seg = Math.round(seg || 0);
    if (seg < 60) return seg + ' s';
    var m = Math.floor(seg / 60), s = seg % 60;
    return m + ' min' + (s ? ' ' + s + ' s' : '');
  }

  function leerEmblema() {
    return fetch('/assets/emblem.png').then(function (r) { return r.ok ? r.blob() : null; }).then(function (b) {
      if (!b) return null;
      return new Promise(function (ok) { var fr = new FileReader(); fr.onload = function () { ok(fr.result); }; fr.onerror = function () { ok(null); }; fr.readAsDataURL(b); });
    }).catch(function () { return null; });
  }

  /* ===================== 3. LO QUE HAY QUE MIRAR ========================== */
  function variacion(act, ant) { return (ant && isFinite(ant) && ant !== 0) ? (act - ant) / Math.abs(ant) : null; }
  /* Un +7,993 % no se lee: si algo se multiplicó por 10 o más, se dice «×80». */
  function pctTxt(x) {
    if (x >= 9) return '×' + U.nf(1 + x, 1);
    return (x >= 0 ? '+' : '') + (x * 100).toFixed(1) + ' %';
  }

  function alertas(M) {
    var l = [], v = M.ventas, d = U.dinero, nf = U.nf, pc = U.pct;
    if (M.ant) {
      var x = variacion(v.conIva, M.ant.ventas.conIva);
      if (x != null) l.push('Las ventas con IVA ' + (x >= 0 ? 'subieron ' : 'bajaron ') + Math.abs(x * 100).toFixed(1) +
        ' % frente al período anterior (' + d(v.conIva) + ' contra ' + d(M.ant.ventas.conIva) + ').');
      var xt = variacion(v.ticket, M.ant.ventas.ticket), xd = variacion(v.docs, M.ant.ventas.docs);
      if (xt != null && xd != null) l.push('Documentos de venta ' + pctTxt(xd) + ' y ticket promedio ' + pctTxt(xt) +
        ': ' + (Math.abs(xd) > Math.abs(xt) ? 'el cambio viene más de cuántas ventas hubo que de cuánto se llevó cada cliente.' :
                'el cambio viene más de cuánto se llevó cada cliente que de cuántas ventas hubo.'));
    }
    /* Los días sin ninguna venta (el sábado, que se cierra) no cuentan como «flojos». */
    var semOrd = v.semana.filter(function (x) { return x.dias && x.v > 0; }).slice().sort(porDesc('prom'));
    var cerrados = v.semana.filter(function (x) { return x.dias && !x.v; }).map(function (x) { return x.nombre.toLowerCase(); });
    if (semOrd.length > 1 && v.conIva > 0) {
      l.push('El día más fuerte es el ' + semOrd[0].nombre.toLowerCase() + ' (' + d(semOrd[0].prom) + ' en promedio) y el más flojo el ' +
        semOrd[semOrd.length - 1].nombre.toLowerCase() + ' (' + d(semOrd[semOrd.length - 1].prom) + ')' +
        (cerrados.length ? ', sin contar ' + cerrados.join(' y ') + ' (sin ventas)' : '') +
        (v.horaPico != null ? '; la hora que más vende es de ' + v.horaPico + ' a ' + (v.horaPico + 1) + ' h.' : '.'));
    }
    if (M.inv) {
      if (M.inv.sem.rojo) l.push(nf(M.inv.sem.rojo) + ' productos están en ROJO: no alcanzan ni para el tiempo de entrega. El pedido sugerido toca ' +
        nf(M.inv.pedido.n) + ' productos' + (M.inv.pedido.costo ? ', unos ' + d(M.inv.pedido.costo) + ' a costo.' : '.'));
      if (M.inv.parado.v > 0) l.push(d(M.inv.parado.v) + ' a costo están parados en ' + nf(M.inv.parado.n) +
        ' productos con existencia que no se vendieron en ' + M.inv.dias + ' días.');
      var p1 = M.inv.pesados[0];
      if (p1 && p1.pct > 0.1) l.push('Revisá ' + p1.codigo + ' ' + p1.nombre + ': solo él es el ' + pc(p1.pct) + ' del valor del inventario (' +
        nf(p1.existencia, p1.existencia % 1 ? 2 : 0) + ' × ' + d(p1.costo) + '). Casi siempre es la unidad mal puesta (metro contra rollo, unidad contra caja).');
      if (M.inv.negativas) l.push(nf(M.inv.negativas) + ' productos tienen existencia NEGATIVA en FelTec (casi siempre, la unidad de medida mal puesta).');
      if (M.inv.sospecha) l.push(nf(M.inv.sospecha) + ' productos tienen en FelTec un C. VENTA que es el costo + IVA (' +
        nf(M.inv.sospechaVendidos) + ' de ellos se vendieron): ese «precio» no es el que se cobra.');
    }
    var pr = M.precios;
    if (pr.bajoHabDinero > 0.5) {
      var peor = M.vendedores.filter(function (x) { return !x.sinNombre; }).slice().sort(porDesc('bajoHabDinero'))[0];
      l.push(d(pr.bajoHabDinero) + ' se dejaron de cobrar al vender ' + nf(pr.bajoHab) + ' veces por debajo del precio habitual' +
        (peor && peor.bajoHabDinero > 0 ? '; el que más: ' + peor.nombre + ' (' + d(peor.bajoHabDinero) + ').' : '.'));
    }
    if (pr.bajoCostoLineas) l.push(nf(pr.bajoCostoLineas) + ' ventas quedaron por DEBAJO DEL COSTO: ' + d(pr.perdida) + ' de pérdida.');
    if (M.margenes && M.margenes.cobertura < 0.6) l.push('El margen solo se puede medir en el ' + pc(M.margenes.cobertura) +
      ' de lo vendido: ' + nf(M.margenes.sinCostoVendidos) + ' productos vendidos no tienen C. COMPRA en FelTec.');
    if (v.anulados.n) l.push(nf(v.anulados.n) + ' documentos anulados o invalidados (' + d(v.anulados.v) + '); ' + pc(v.tasaAnul) + ' de lo facturado.');
    if (M.clientes.pctIdent < 0.5 && v.docs) l.push('El ' + pc(1 - M.clientes.pctIdent) + ' de las facturas va a «VARIOS»: no se sabe quién compra.');
    var wm = M.web && M.web.m;
    if (wm && wm.visitas) {
      var cel = wm.disp.filter(function (x) { return x.k === NOMBRE_DISP.movil; })[0];
      var xv = M.web.ma ? variacion(wm.visitas, M.web.ma.visitas) : null;
      l.push('El sitio tuvo ' + nf(wm.visitas) + ' visitas' + (xv != null ? ' (' + pctTxt(xv) + ' frente al período anterior)' : '') +
        (cel ? ', el ' + pc(cel.n / wm.visitas) + ' desde el celular' : '') + '; se mandaron ' + nf(wm.cot) + ' cotizaciones por WhatsApp' +
        (wm.cotTotal ? ' por ' + d(wm.cotTotal) : '') + '.');
    }
    if (wm && wm.sinRes.length) l.push('Lo que más buscaron en el catálogo sin encontrarlo: ' +
      wm.sinRes.slice(0, 4).map(function (x) { return '«' + x.k + '» (' + nf(x.n) + ')'; }).join(', ') +
      '. Revisá si existe con otro nombre o si conviene traerlo.');
    if (M.web && M.web.vistosSinVenta && M.web.vistosSinVenta.length) l.push(nf(M.web.vistosSinVenta.length) +
      ' de los productos más vistos en el catálogo no se vendieron en el período (ver la sección 7).');
    return l;
  }

  /* ========================= 4. EL PDF (jsPDF) ============================ */
  /* La letra del PDF solo trae el alfabeto de Windows (tildes, ñ, —, ·, …);
     lo demás se cambia por algo que sí se ve. */
  var CAMBIOS = { '≥': '>=', '≤': '<=', '→': '->', '←': '<-', '≈': '~', '✓': '', '✔': '', 'Δ': 'Var.', '−': '-', '\u00A0': ' ', '\u2009': ' ', '\u202F': ' ' };
  var CP1252 = '€‚ƒ„…†‡ˆ‰Š‹ŒŽ‘’“”•–—˜™š›œžŸ';
  function tx(s) {
    s = String(s == null ? '' : s);
    var o = '';
    for (var i = 0; i < s.length; i++) {
      var c = s[i], n = s.charCodeAt(i);
      if (CAMBIOS[c] != null) o += CAMBIOS[c];
      else if (n < 256 || CP1252.indexOf(c) >= 0) o += c;
      else if (n >= 0xD800 && n <= 0xDBFF) { i++; o += '?'; }
      else o += '?';
    }
    return o;
  }

  var C = { nar: [241, 89, 48], azul: [4, 117, 187], osc: [12, 32, 54], gris: [96, 90, 80], linea: [221, 214, 202],
            fondo: [248, 245, 240], verde: [46, 125, 67], rojo: [192, 47, 34], ama: [201, 138, 18], tinta: [28, 28, 28] };

  function Pdf(titulo, sub, emblema) {
    var pdf = new window.jspdf.jsPDF({ unit: 'mm', format: 'letter', compress: true });
    var W = 215.9, H = 279.4, M = 15, AN = W - 2 * M, ARR = 22, ABA = H - 15;
    var o = { pdf: pdf, y: ARR, M: M, AN: AN };
    var color = function (c, que) { pdf['set' + (que || 'Text') + 'Color'](c[0], c[1], c[2]); };
    var letra = function (estilo, tam, c) { pdf.setFont('helvetica', estilo || 'normal'); pdf.setFontSize(tam); color(c || C.tinta); };

    function cabecera() {
      color(C.osc, 'Fill'); pdf.rect(0, 0, W, 12, 'F');
      letra('bold', 9.5, [255, 255, 255]); pdf.text(tx('Ferretería San José'), M, 7.8);
      letra('normal', 8, [210, 222, 233]); pdf.text(tx(titulo + ' · ' + sub), W - M, 7.8, { align: 'right' });
    }
    o.portada = function (lineas) {
      color(C.osc, 'Fill'); pdf.rect(0, 0, W, 46, 'F');
      color(C.nar, 'Fill'); pdf.rect(0, 46, W, 1.6, 'F');
      var x = M;
      if (emblema) { try { pdf.addImage(emblema, 'PNG', M, 9, 26, 26); x = M + 31; } catch (e) {} }
      letra('bold', 21, [255, 255, 255]); pdf.text(tx(titulo), x, 19);
      letra('normal', 12, [210, 222, 233]); pdf.text(tx(sub), x, 27);
      letra('normal', 8.5, [170, 190, 208]);
      lineas.forEach(function (t, i) { pdf.text(tx(t), x, 34 + i * 4.2); });
      o.y = 54;
    };
    o.pagina = function () { pdf.addPage(); cabecera(); o.y = ARR; };
    o.espacio = function (h) { if (o.y + h > ABA) o.pagina(); };
    o.texto = function (s, op) {
      op = op || {};
      var tam = op.tam || 9.3, lh = tam * 0.3528 * 1.38;
      letra(op.negrita ? 'bold' : op.cursiva ? 'italic' : 'normal', tam, op.color);
      var x = op.x || M, ancho = op.ancho || AN - (x - M);
      pdf.splitTextToSize(tx(s), ancho).forEach(function (ln) {
        o.espacio(lh); pdf.text(ln, x, o.y + tam * 0.3528); o.y += lh;
      });
      o.y += op.despues != null ? op.despues : 1.6;
    };
    o.nota = function (s) { o.texto(s, { tam: 8, color: C.gris, cursiva: true, despues: 2.5 }); };
    o.lista = function (items, op) {
      op = op || {};
      items.forEach(function (s) {
        var tam = op.tam || 9.3, lh = tam * 0.3528 * 1.38;
        letra('normal', tam, C.tinta);
        var lns = pdf.splitTextToSize(tx(s), AN - 6);
        o.espacio(lh * Math.min(lns.length, 2));
        color(op.vineta || C.nar); pdf.text('•', M + 1, o.y + tam * 0.3528);
        color(C.tinta);
        lns.forEach(function (ln) { o.espacio(lh); pdf.text(ln, M + 6, o.y + tam * 0.3528); o.y += lh; });
        o.y += 1.2;
      });
      o.y += 1.5;
    };
    /* Cada sección empieza en página nueva, salvo que en la que va quede más
       de media hoja libre (así no quedan páginas casi vacías). */
    o.seccion = function (titulo, intro) {
      if (o.y > 140) o.pagina();
      else if (o.y > ARR + 1) o.y += 6;
      color(C.nar, 'Fill'); pdf.rect(M, o.y, 2.6, 9, 'F');
      letra('bold', 15.5, C.osc); pdf.text(tx(titulo), M + 6, o.y + 7);
      o.y += 13;
      if (intro) o.texto(intro, { tam: 8.8, color: C.gris, despues: 3 });
    };
    /* El título de un apartado no se queda solo al pie: pide lugar para lo
       que viene debajo (una gráfica entera o el comienzo de una tabla). */
    o.sub = function (t, reservar) {
      o.espacio(12 + (reservar || 30)); o.y += 1.5;
      letra('bold', 11, C.osc); pdf.text(tx(t), M, o.y + 4);
      color(C.linea, 'Draw'); pdf.setLineWidth(0.3); pdf.line(M, o.y + 6, M + AN, o.y + 6);
      o.y += 9;
    };
    /* Recuadros grandes: [{ v, l, d: { t, bueno } }] */
    o.kpis = function (lista, cols) {
      cols = cols || 4;
      var gap = 3, w = (AN - gap * (cols - 1)) / cols, h = 22;
      for (var i = 0; i < lista.length; i += cols) {
        o.espacio(h + gap);
        for (var j = 0; j < cols && i + j < lista.length; j++) {
          var k = lista[i + j], x = M + j * (w + gap);
          color(C.fondo, 'Fill'); color(C.linea, 'Draw'); pdf.setLineWidth(0.25);
          pdf.roundedRect(x, o.y, w, h, 1.6, 1.6, 'FD');
          letra('bold', 13, k.color || C.osc);
          pdf.text(pdf.splitTextToSize(tx(k.v), w - 5)[0], x + 3, o.y + 7.6);
          letra('normal', 7.4, C.gris);
          pdf.splitTextToSize(tx(k.l), w - 5).slice(0, 2).forEach(function (ln, n) { pdf.text(ln, x + 3, o.y + 12 + n * 3.1); });
          if (k.d) { letra('bold', 7.4, k.d.bueno == null ? C.gris : k.d.bueno ? C.verde : C.rojo); pdf.text(tx(k.d.t), x + 3, o.y + 19.6); }
        }
        o.y += h + gap;
      }
      o.y += 1;
    };
    /* Pares «dato — valor» en columnas. */
    o.cifras = function (pares, cols) {
      cols = cols || 2;
      var gap = 8, w = (AN - gap * (cols - 1)) / cols, lh = 5.4;
      for (var i = 0; i < pares.length; i += cols) {
        o.espacio(lh);
        for (var j = 0; j < cols && i + j < pares.length; j++) {
          var p = pares[i + j], x = M + j * (w + gap);
          if (!p) continue;
          letra('bold', 8.8, p[2] || C.tinta);
          var val = tx(p[1]), anchoVal = pdf.getTextWidth(val);
          pdf.text(val, x + w, o.y + 3.6, { align: 'right' });
          letra('normal', 8.8, C.gris);
          pdf.text(pdf.splitTextToSize(tx(p[0]), Math.max(20, w - anchoVal - 3))[0], x, o.y + 3.6);
          color(C.linea, 'Draw'); pdf.setLineWidth(0.15); pdf.line(x, o.y + 5, x + w, o.y + 5);
        }
        o.y += lh;
      }
      o.y += 3;
    };
    /* Tabla: cols [{ t, w (peso), a: 'r' }]; celdas: texto o { t, c (color), b (negrita) }. */
    o.tabla = function (cols, filas, op) {
      op = op || {};
      var tam = op.tam || 7.8, lh = tam * 0.3528 * 1.25, pad = 1.5, maxL = op.lineas || 2;
      var peso = suma(cols, function (c) { return c.w || 1; });
      var ws = cols.map(function (c) { return (c.w || 1) / peso * AN; });
      var medir = function (vals, enc) {
        letra(enc ? 'bold' : 'normal', tam);
        var cel = vals.map(function (v, i) {
          var t = v && typeof v === 'object' ? v.t : v;
          var l = pdf.splitTextToSize(tx(t == null ? '' : String(t)), ws[i] - 2 * pad);
          if (!enc && l.length > maxL) { l = l.slice(0, maxL); l[maxL - 1] = l[maxL - 1].replace(/.?.?$/, '…'); }
          return l;
        });
        return { cel: cel, h: Math.max.apply(null, cel.map(function (c) { return Math.max(1, c.length); })) * lh + 2 * pad };
      };
      var escribir = function (f, vals, enc) {
        var x = M;
        f.cel.forEach(function (c, i) {
          var v = vals[i], obj = v && typeof v === 'object';
          letra(enc || (obj && v.b) ? 'bold' : 'normal', tam, enc ? [255, 255, 255] : (obj && v.c) || C.tinta);
          var der = cols[i].a === 'r', xx = der ? x + ws[i] - pad : x + pad;
          c.forEach(function (ln, k) { pdf.text(ln, xx, o.y + pad + tam * 0.3528 * 0.82 + k * lh, { align: der ? 'right' : 'left' }); });
          x += ws[i];
        });
      };
      var enc = cols.map(function (c) { return c.t; }), fe = medir(enc, true);
      var ponerEnc = function () {
        color(C.osc, 'Fill'); pdf.rect(M, o.y, AN, fe.h, 'F');
        escribir(fe, enc, true); o.y += fe.h;
      };
      o.espacio(fe.h + 8); ponerEnc();
      if (!filas.length) { o.texto('(nada en este período)', { tam: 8, color: C.gris, cursiva: true }); return; }
      filas.forEach(function (vals, n) {
        var f = medir(vals, false);
        if (o.y + f.h > ABA) { o.pagina(); ponerEnc(); }
        if (n % 2) { color(C.fondo, 'Fill'); pdf.rect(M, o.y, AN, f.h, 'F'); }
        if (vals.total) { color([236, 230, 220], 'Fill'); pdf.rect(M, o.y, AN, f.h, 'F'); }
        escribir(f, vals, false); o.y += f.h;
      });
      color(C.linea, 'Draw'); pdf.setLineWidth(0.3); pdf.line(M, o.y, M + AN, o.y);
      o.y += 4;
    };
    o.imagen = function (url, h) {
      if (!url) return;
      o.espacio(h + 3);
      pdf.addImage(url, 'PNG', M, o.y, AN, h);
      o.y += h + 4;
    };
    o.cerrar = function (pie) {
      var n = pdf.getNumberOfPages();
      for (var i = 1; i <= n; i++) {
        pdf.setPage(i);
        letra('normal', 7, C.gris);
        pdf.text(tx(pie), M, H - 8);
        pdf.text(tx('Página ' + i + ' de ' + n), W - M, H - 8, { align: 'right' });
      }
      return pdf;
    };
    return o;
  }

  /* Gráficas: Chart.js en un lienzo fuera de la pantalla, pasada a imagen. */
  function grafica(cfg, mmAncho, mmAlto) {
    if (typeof Chart === 'undefined') return null;
    var wpx = Math.round(mmAncho * 4), hpx = Math.round(mmAlto * 4);
    var caja = document.createElement('div');
    caja.style.cssText = 'position:fixed;left:-20000px;top:0;width:' + wpx + 'px;height:' + hpx + 'px';
    var c = document.createElement('canvas');
    c.width = wpx; c.height = hpx; c.style.width = wpx + 'px'; c.style.height = hpx + 'px';
    caja.appendChild(c); document.body.appendChild(caja);
    cfg.options = Object.assign({ responsive: false, animation: false, devicePixelRatio: 2,
                                  plugins: { legend: { display: false } } }, cfg.options || {});
    var url = null;
    try {
      var g = new Chart(c, cfg);
      /* Fondo blanco (si no, la imagen queda transparente). */
      var ctx = c.getContext('2d');
      ctx.save(); ctx.globalCompositeOperation = 'destination-over'; ctx.fillStyle = '#fff';
      ctx.fillRect(0, 0, c.width, c.height); ctx.restore();
      url = c.toDataURL('image/png');
      g.destroy();
    } catch (e) { url = null; }
    caja.remove();
    return url;
  }
  function ejeDinero() { return { ticks: { callback: function (v) { return '$' + U.nf(v); } } }; }

  /* Sección 7, primera parte: el contador de visitas del sitio (medir.js). */
  function seccionVisitas(doc, w, per) {
    var d = U.dinero, nf = U.nf, pc = U.pct, m = w.m, ma = w.ma;
    doc.sub('Visitas en el período');
    if (!w.met || w.met.error) {
      doc.nota('No se pudo leer el contador de visitas del sitio (' + ((w.met && w.met.error) || 'sin respuesta') + '). ' +
        'Hace falta entrar con la clave de gerencia y tener internet.');
      return;
    }
    if (!m || !m.inicio || m.inicio > per.hasta) {
      doc.nota(m && m.inicio ? 'El contador del sitio empezó a contar el ' + U.fechaBonita(m.inicio) + ': este período es anterior.'
                             : 'El contador del sitio todavía no ha contado ninguna visita.');
      return;
    }
    if (m.inicio > per.desde) doc.nota('El contador del sitio empezó el ' + U.fechaBonita(m.inicio) + ': los números de esta sección son solo desde ese día.');
    else if (m.desde > per.desde) doc.nota('El contador se lee hasta 400 días: los números de esta sección son del ' + rango(m.desde, m.hasta) + '.');
    var dif = function (act, ant) {
      if (!ma) return null;
      var x = variacion(act, ant);
      return x == null ? null : { t: pctTxt(x) + ' vs anterior', bueno: Math.abs(x) < 0.0005 ? null : x > 0 };
    };
    var difPts = function (act, ant) {
      if (!ma || act == null || ant == null) return null;
      var x = (act - ant) * 100;
      return { t: (x >= 0 ? '+' : '') + x.toFixed(1) + ' puntos vs anterior', bueno: Math.abs(x) < 0.05 ? null : x > 0 };
    };
    var a = ma || {};
    doc.kpis([
      { v: nf(m.visitas), l: 'Visitas', d: dif(m.visitas, a.visitas), color: C.nar },
      { v: nf(m.paginas), l: 'Páginas vistas (' + nf(m.porVisita, 1) + ' por visita)', d: dif(m.paginas, a.paginas) },
      { v: m.pctNuevos == null ? '—' : pc(m.pctNuevos), l: 'Visitantes nuevos (' + nf(m.nuevos) + ')', d: difPts(m.pctNuevos, a.pctNuevos) },
      { v: duracion(m.segVisita), l: 'Tiempo promedio por visita', d: dif(m.segVisita, a.segVisita) },
      { v: nf(m.cot), l: 'Cotizaciones por WhatsApp', d: dif(m.cot, a.cot), color: C.nar },
      { v: d(m.cotTotal), l: 'Valor cotizado (a precio del catálogo)', d: dif(m.cotTotal, a.cotTotal) },
      { v: m.tasaCot == null ? '—' : pc(m.tasaCot), l: 'Visitas que mandan una cotización', d: difPts(m.tasaCot, a.tasaCot) },
      { v: nf(m.contactos), l: 'Toques en WhatsApp, Llamar y Cómo llegar', d: dif(m.contactos, a.contactos) },
    ], 4);
    if (ma) doc.nota('Comparado con el ' + w.antWeb.nombre.replace(/^del /, '') + '.');
    else if (w.metAnt && w.metAnt.ok) doc.nota('Sin comparación: el contador no cubre completo el período anterior.');

    if (!m.visitas) { doc.nota('No hubo visitas contadas en el período.'); return; }

    /* Por día */
    if (m.dias.length > 1) {
      doc.sub('Visitas y cotizaciones por día', 60);
      doc.imagen(grafica({ type: 'bar', data: {
        labels: m.dias.map(function (x) { return +x.fecha.slice(8, 10) + ' ' + U.MESES[+x.fecha.slice(5, 7) - 1]; }),
        datasets: [{ label: 'Visitas', data: m.dias.map(function (x) { return x.visitas; }), backgroundColor: '#0475BB' },
                   { label: 'Cotizaciones', data: m.dias.map(function (x) { return x.cotizaciones; }), backgroundColor: '#F15930' }] },
        options: { plugins: { legend: { display: true, position: 'top' } }, scales: { y: { beginAtZero: true, ticks: { precision: 0 } } } } },
        186, 52), 52);
    }
    /* Por hora */
    var horas = [], hMin = 6, hMax = 20;
    Object.keys(m.horas).forEach(function (h) { if (m.horas[h] > 0) { hMin = Math.min(hMin, +h); hMax = Math.max(hMax, +h); } });
    for (var h = hMin; h <= hMax; h++) horas.push(h);
    doc.sub('A qué hora entran (hora de El Salvador)', 50);
    doc.imagen(grafica({ type: 'bar', data: { labels: horas.map(function (h) { return h + ' h'; }),
      datasets: [{ data: horas.map(function (h) { return Number(m.horas[String(h)]) || 0; }), backgroundColor: '#0475BB' }] },
      options: { scales: { y: { beginAtZero: true, ticks: { precision: 0 } } } } }, 186, 42), 42);

    /* De dónde y con qué */
    var conPct = function (l, tot) { return l.map(function (x) { return [x.k, nf(x.n) + ' (' + pc(tot ? x.n / tot : 0) + ')']; }); };
    doc.sub('De dónde llegan');
    doc.cifras(conPct(m.origen, m.visitas), 2);
    if (m.ref.length) {
      doc.texto('Otros sitios que mandaron visitas', { negrita: true, tam: 8.6, despues: 1 });
      doc.cifras(m.ref.slice(0, 10).map(function (x) { return [x.k, nf(x.n)]; }), 2);
    }
    doc.sub('Con qué entran y qué páginas ven');
    doc.cifras(conPct(m.disp, m.visitas).concat(m.pag.map(function (x) { return ['Vistas de ' + x.k.toLowerCase(), nf(x.n)]; })), 2);

    /* Qué hacen */
    var ev = m.ev, n = function (k) { return nf(ev[k] || 0); };
    doc.sub('Qué hacen en el sitio');
    doc.cifras([
      ['Fichas de producto abiertas', n('ficha')], ['Productos agregados a la cotización', n('agregar')],
      ['Cotizaciones mandadas por WhatsApp', n('cotizaciones')], ['Valor promedio por cotización', m.cot ? d(m.cotTotal / m.cot) : '—'],
      ['Productos por cotización (promedio)', m.cot ? nf((ev.cotProductos || 0) / m.cot, 1) : '—'], ['Unidades cotizadas', n('cotUnidades')],
      ['Productos cotizados sin precio en el catálogo', n('cotSinPrecio'), ev.cotSinPrecio ? C.ama : null], ['Búsquedas', nf(m.busquedas)],
      ['Búsquedas sin ningún resultado', nf(m.sinResultado) + (m.busquedas ? ' (' + pc(m.sinResultado / m.busquedas) + ')' : ''), m.sinResultado ? C.rojo : null],
      ['«Ver más productos»', n('masProductos')],
      ['Botón de WhatsApp (general)', n('wa')], ['WhatsApp desde la ficha de un producto', n('waFicha')],
      ['Toques en «Llamar»', n('llamar')], ['«Cómo llegar» (total)', n('llegar')],
      ['   a la casa matriz', n('llegarMatriz')], ['   a El Constructor', n('llegarConstructor')],
      ['Entradas desde el carrusel de la portada', n('carrusel')], ['Entradas por el enlace de un producto', n('enlaceProducto')],
    ], 2);

    /* Búsquedas */
    var tablaBusq = function (lista, conSin) {
      var cols = [{ t: '#', w: 0.4, a: 'r' }, { t: 'Lo que escribieron', w: 4 }, { t: 'Veces', w: 0.9, a: 'r' }];
      if (conSin) cols.push({ t: 'Sin resultado', w: 1.1, a: 'r' });
      doc.tabla(cols, lista.slice(0, 20).map(function (x, i) {
        var f = [String(i + 1), x.k, nf(x.n)];
        if (conSin) { var s = Number(m.sinResMapa[x.k]) || 0; f.push(s ? { t: nf(s), c: C.rojo } : '0'); }
        return f;
      }));
    };
    doc.sub('Lo que más buscan en el catálogo');
    tablaBusq(m.busq, true);
    doc.sub('Lo que buscan y NO encuentran');
    if (m.sinRes.length) {
      tablaBusq(m.sinRes, false);
      doc.nota('Cada búsqueda que no dio ningún producto. Puede que el producto exista con otro nombre (agregale ese nombre) o que no lo tengan (vale la pena traerlo).');
    } else doc.nota('Ninguna búsqueda se quedó sin resultado en el período.');
    if (m.marcas.length) {
      doc.sub('Marcas que más tocan');
      doc.cifras(m.marcas.slice(0, 12).map(function (x) { return [x.k, nf(x.n)]; }), 3);
    }
    if (m.cats.length) {
      doc.sub('Categorías que más abren');
      doc.cifras(m.cats.slice(0, 12).map(function (x) { return [x.k, nf(x.n)]; }), 3);
    }
  }

  /* ===================== 5. EL REPORTE, SECCIÓN POR SECCIÓN =============== */
  function armar(M, emblema) {
    var d = U.dinero, nf = U.nf, pc = U.pct, per = M.per;
    var titulo = 'Reporte ' + per.clase;
    var doc = Pdf(titulo, per.nombre, emblema);
    var conAnt = !!M.ant;
    var dif = function (act, ant, menosEsMejor) {
      if (!conAnt) return null;
      var x = variacion(act, ant);
      if (x == null) return null;
      return { t: pctTxt(x) + ' vs anterior', bueno: Math.abs(x) < 0.0005 ? null : menosEsMejor ? x < 0 : x > 0 };
    };
    var difPts = function (act, ant, menosEsMejor) {
      if (!conAnt || ant == null || act == null) return null;
      var x = (act - ant) * 100;
      return { t: (x >= 0 ? '+' : '') + x.toFixed(1) + ' puntos vs anterior', bueno: Math.abs(x) < 0.05 ? null : menosEsMejor ? x < 0 : x > 0 };
    };
    var v = M.ventas, a = conAnt ? M.ant.ventas : {};
    var fila = function (vals, op) { if (op && op.total) vals.total = true; return vals; };
    var rojoSi = function (n, t) { return n < 0 ? { t: t, c: C.rojo } : t; };

    /* ---------- Portada y resumen ---------- */
    doc.portada([
      'Período: ' + rango(per.desde, per.hasta) + ' (' + per.dias + ' días)' +
        (conAnt ? ' · comparado con el período anterior, ' + M.ant.per.nombre : ' · sin comparación (los archivos no traen el período anterior completo)'),
      (M.inv ? 'Inventario de FelTec del ' + U.fechaBonita(M.inv.fecha) + ' · ' : '') +
        'Generado el ' + U.fechaBonita(U.hoyTexto()) + (M.quien ? ' por ' + M.quien : ''),
      'Confidencial: contiene ventas, costos, márgenes y clientes.',
    ]);
    doc.sub('Resumen');
    var mg = M.margenes;
    doc.kpis([
      { v: d(v.conIva), l: 'Ventas con IVA', d: dif(v.conIva, a.conIva), color: C.nar },
      { v: d(v.sinIva), l: 'Ventas sin IVA', d: dif(v.sinIva, a.sinIva) },
      { v: nf(v.docs), l: 'Documentos de venta', d: dif(v.docs, a.docs) },
      { v: d(v.ticket), l: 'Ticket promedio (con IVA)', d: dif(v.ticket, a.ticket) },
      { v: d(v.ventaDia), l: 'Venta por día del período', d: dif(v.ventaDia, a.ventaDia) },
      { v: nf(v.unidades, v.unidades % 1 ? 1 : 0), l: 'Unidades vendidas', d: dif(v.unidades, a.unidades) },
      { v: mg && mg.pct != null ? pc(mg.pct) : '—', l: 'Margen bruto % (en el ' + (mg ? pc(mg.cobertura) : '—') + ' medible)',
        d: mg && conAnt && M.ant.margenes ? difPts(mg.pct, M.ant.margenes.pct) : null },
      { v: mg ? d(mg.margen) : '—', l: 'Margen bruto $ (lo medible)', d: mg && conAnt && M.ant.margenes ? dif(mg.margen, M.ant.margenes.margen) : null },
      { v: pc(M.clientes.pctIdent), l: 'Facturas con cliente identificado', d: difPts(M.clientes.pctIdent, conAnt ? M.ant.clientes.pctIdent : null) },
      { v: d(v.descuento), l: 'Descuentos dados', d: dif(v.descuento, a.descuento, true) },
      { v: nf(v.anulados.n), l: 'Anulados o invalidados (' + pc(v.tasaAnul) + ')', d: dif(v.anulados.n, a.anulados && a.anulados.n, true) },
      { v: M.inv ? nf(M.inv.sem.rojo) : '—', l: 'Productos en rojo (pedir ya)', color: M.inv && M.inv.sem.rojo ? C.rojo : null },
    ]);
    var al = alertas(M);
    if (al.length) { doc.sub('Lo que hay que mirar'); doc.lista(al); }
    doc.nota('Los montos «con IVA» son lo que pagó el cliente; «sin IVA», lo que queda para la ferretería. El margen solo se calcula ' +
      'con los productos que tienen C. COMPRA en FelTec. Cómo se calcula cada número: sección 9.');

    /* ---------- 1. Ventas ---------- */
    doc.seccion('1. Ventas', 'Todo lo facturado en el período (facturas y créditos fiscales), sin anulados, sin lo que FelTec marca ' +
      'INVALIDADO y sin las compras a sujetos excluidos (tipo 14).');
    var dc = function (act, ant, menos) { var x = dif(act, ant, menos); return x ? x.t.replace(' vs anterior', '') : ''; };
    var colsV = [{ t: 'Dato', w: 3 }, { t: 'Este período', w: 1.4, a: 'r' }].concat(conAnt ? [{ t: 'Anterior', w: 1.4, a: 'r' }, { t: 'Cambio', w: 1.1, a: 'r' }] : []);
    var fv = function (n, act, ant, fmt, menos) {
      var r = [n, fmt(act)];
      if (conAnt) r.push(ant == null ? '—' : fmt(ant), ant == null ? '' : dc(act, ant, menos));
      return r;
    };
    var dn = function (x) { return nf(x, x % 1 ? 1 : 0); };
    doc.tabla(colsV, [
      fv('Ventas con IVA', v.conIva, a.conIva, d),
      fv('Ventas sin IVA', v.sinIva, a.sinIva, d),
      fv('IVA cobrado (débito fiscal)', v.iva, a.iva, d),
      fv('Venta exenta o no sujeta (sin IVA)', v.exento, a.exento, d),
      fv('Documentos de venta', v.docs, a.docs, nf),
      fv('· Facturas (consumidor final)', v.fact.n, a.fact && a.fact.n, nf),
      fv('· Créditos fiscales', v.ccf.n, a.ccf && a.ccf.n, nf),
      fv('Venta en créditos fiscales (con IVA)', v.ccf.v, a.ccf && a.ccf.v, d),
      fv('Ticket promedio (con IVA)', v.ticket, a.ticket, d),
      fv('Ticket mediano (la venta «del medio»)', v.ticketMediana, a.ticketMediana, d),
      fv('Venta más grande', v.ticketMax, a.ticketMax, d),
      fv('Unidades vendidas', v.unidades, a.unidades, dn),
      fv('Productos distintos vendidos', v.productos, a.productos, nf),
      fv('Productos por factura (líneas)', v.lineasDoc, a.lineasDoc, function (x) { return nf(x, 1); }),
      fv('Días con venta', v.diasConVenta, a.diasConVenta, nf),
      fv('Venta por día del período', v.ventaDia, a.ventaDia, d),
      fv('Venta por día con ventas', v.ventaDiaActivo, a.ventaDiaActivo, d),
      fv('Descuentos dados', v.descuento, a.descuento, d, true),
      fv('Documentos con descuento', v.docsDescuento, a.docsDescuento, nf, true),
      fv('Anulados o invalidados', v.anulados.n, a.anulados && a.anulados.n, nf, true),
      fv('Monto anulado o invalidado', v.anulados.v, a.anulados && a.anulados.v, d, true),
      fv('Compras a sujetos excluidos (tipo 14)', v.compras14.n, a.compras14 && a.compras14.n, nf),
      fv('Monto de esas compras', v.compras14.v, a.compras14 && a.compras14.v, d),
    ], { tam: 8.2 });
    if (v.mejorDia) doc.cifras([
      ['Mejor día: ' + U.fechaBonita(v.mejorDia.fecha), d(v.mejorDia.v) + ' · ' + nf(v.mejorDia.docs) + ' doc.'],
      ['Día más flojo con ventas: ' + U.fechaBonita(v.peorDia.fecha), d(v.peorDia.v) + ' · ' + nf(v.peorDia.docs) + ' doc.'],
    ], 1);

    doc.sub('Ventas por día (con IVA)', 66);
    var etq = [], val = [], valAnt = [];
    for (var f = per.desde, g = 0; f <= per.hasta && g < 400; f = U.sumarDias(f, 1), g++) {
      etq.push(f.slice(8, 10) + '/' + f.slice(5, 7));
      val.push(U.r2((v.porDia[f] || { conIva: 0 }).conIva));
      if (conAnt) { var fa = U.sumarDias(M.ant.per.desde, g); valAnt.push(fa <= M.ant.per.hasta ? U.r2((a.porDia[fa] || { conIva: 0 }).conIva) : null); }
    }
    var sets = [{ label: 'Este período', data: val, backgroundColor: '#F15930' }];
    if (conAnt) sets.push({ label: 'Período anterior (mismo día de la secuencia)', data: valAnt, backgroundColor: '#C9D6E2' });
    doc.imagen(grafica({ type: 'bar', data: { labels: etq, datasets: sets },
      options: { plugins: { legend: { display: conAnt, position: 'bottom' } }, scales: { y: ejeDinero() } } }, 186, 62), 62);

    doc.sub('Por día de la semana');
    doc.tabla([{ t: 'Día', w: 1.5 }, { t: 'Veces en el período', w: 1.2, a: 'r' }, { t: 'Venta total (con IVA)', w: 1.5, a: 'r' },
               { t: 'Documentos', w: 1, a: 'r' }, { t: 'Promedio por día', w: 1.4, a: 'r' }, { t: '% de la semana', w: 1.1, a: 'r' }],
      v.semana.map(function (x) {
        return [x.nombre, nf(x.dias), d(x.v), nf(x.docs), d(x.prom), pc(v.conIva ? x.v / v.conIva : 0)];
      }));

    doc.sub('Por hora del día', 56);
    var h0 = v.porHora.findIndex(function (x) { return x > 0; }), h1 = 23;
    while (h1 > 0 && !v.porHora[h1]) h1--;
    if (h0 < 0) { h0 = 6; h1 = 17; }
    var eh = [], vh = [];
    for (var h = h0; h <= h1; h++) { eh.push(h + ' h'); vh.push(U.r2(v.porHoraDinero[h])); }
    doc.imagen(grafica({ type: 'bar', data: { labels: eh, datasets: [{ data: vh, backgroundColor: '#0475BB' }] },
      options: { scales: { y: ejeDinero() } } }, 186, 52), 52);
    var hs = [];
    for (h = h0; h <= h1; h++) hs.push([h + ' a ' + (h + 1) + ' h', nf(v.porHora[h]) + ' doc. · ' + d(v.porHoraDinero[h])]);
    doc.cifras(hs, 3);

    doc.sub('Cómo se pagó');
    var pagos = Object.keys(v.pagos).map(function (k) { return { k: k, v: v.pagos[k] }; }).sort(porDesc('v'));
    var totPag = suma(pagos, function (p) { return p.v; });
    doc.tabla([{ t: 'Condición / forma de pago', w: 3 }, { t: 'Documentos', w: 1, a: 'r' }, { t: 'Monto', w: 1.3, a: 'r' }, { t: '%', w: 0.8, a: 'r' }],
      [['Contado', nf(v.contado.n), d(v.contado.v), pc(v.conIva ? v.contado.v / v.conIva : 0)],
       ['A crédito', nf(v.credito.n), d(v.credito.v), pc(v.conIva ? v.credito.v / v.conIva : 0)]]
        .concat(v.otraCond.n ? [['Otra condición o sin dato', nf(v.otraCond.n), d(v.otraCond.v), pc(v.conIva ? v.otraCond.v / v.conIva : 0)]] : [])
        .concat(pagos.map(function (p) { return ['Pagado con: ' + (A.PAGOS[p.k] || 'código ' + p.k), '', d(p.v), pc(totPag ? p.v / totPag : 0)]; }))
        .concat(v.pagosSinMonto > 0.5 ? [['Documentos sin forma de pago registrada', '', d(v.pagosSinMonto), '']] : []));
    doc.nota('La forma de pago es la que FelTec registra en cada factura.');

    /* ---------- 2. Productos y categorías ---------- */
    doc.seccion('2. Productos y categorías', 'Qué se vende: los productos que mueven el dinero, los que mueven unidades y cómo se reparte la venta entre categorías.');
    var abc = M.abc, nP = M.prods.length || 1;
    doc.kpis([
      { v: nf(abc.A.n), l: 'Productos A: hacen el 80 % de la venta (' + pc(abc.A.n / nP) + ' de los vendidos)', color: C.nar },
      { v: nf(abc.B.n), l: 'Productos B: el 15 % siguiente (' + pc(abc.B.n / nP) + ')' },
      { v: nf(abc.C.n), l: 'Productos C: el último 5 % (' + pc(abc.C.n / nP) + ')' },
      { v: nf(M.prods.length), l: 'Productos distintos vendidos', d: dif(M.prods.length, conAnt ? M.ant.prods.length : null) },
    ]);
    doc.nota('Los productos A son los que nunca pueden faltar. Los C se venden poco: conviene revisar cuánto inventario tienen.');
    doc.sub('Los 20 que más venden (en dinero)');
    var totProd = suma(M.prods, function (x) { return x.conIva; }) || 1;
    doc.tabla([{ t: '#', w: 0.4, a: 'r' }, { t: 'Código', w: 0.9 }, { t: 'Producto', w: 4.2 }, { t: 'Categoría', w: 2 },
               { t: 'Unidades', w: 0.9, a: 'r' }, { t: 'Venta con IVA', w: 1.3, a: 'r' }, { t: '%', w: 0.7, a: 'r' }],
      M.topDinero.map(function (x, i) { return [String(i + 1), x.codigo, x.nombre, x.categoria, dn(x.cant), d(x.conIva), pc(x.conIva / totProd)]; }));
    doc.sub('Los 15 que más se mueven (en unidades)');
    doc.tabla([{ t: '#', w: 0.4, a: 'r' }, { t: 'Código', w: 0.9 }, { t: 'Producto', w: 4.4 }, { t: 'Unidad', w: 1 },
               { t: 'Unidades', w: 1, a: 'r' }, { t: 'Venta con IVA', w: 1.3, a: 'r' }],
      M.topUnidades.map(function (x, i) { return [String(i + 1), x.codigo, x.nombre, x.it ? x.it.unidad : '', dn(x.cant), d(x.conIva)]; }));
    doc.sub('Categorías', 74);
    var catTop = M.categorias.slice(0, 12);
    doc.imagen(grafica({ type: 'bar', data: { labels: catTop.map(function (c) { return c.nombre.length > 34 ? c.nombre.slice(0, 33) + '…' : c.nombre; }),
      datasets: [{ data: catTop.map(function (c) { return U.r2(c.conIva); }), backgroundColor: '#0475BB' }] },
      options: { indexAxis: 'y', scales: { x: ejeDinero() } } }, 186, 70), 70);
    var antCat = {};
    if (conAnt) M.ant.categorias.forEach(function (c) { antCat[c.nombre] = c.conIva; });
    doc.tabla([{ t: 'Categoría', w: 3.2 }, { t: 'Productos', w: 0.9, a: 'r' }, { t: 'Unidades', w: 1, a: 'r' },
               { t: 'Venta con IVA', w: 1.3, a: 'r' }, { t: '%', w: 0.7, a: 'r' }].concat(conAnt ? [{ t: 'Cambio', w: 0.9, a: 'r' }] : []),
      M.categorias.slice(0, 30).map(function (c) {
        var r = [c.nombre, nf(c.n), dn(c.cant), d(c.conIva), pc(c.conIva / totProd)];
        if (conAnt) r.push(antCat[c.nombre] ? dc(c.conIva, antCat[c.nombre]) : 'nueva');
        return r;
      }));
    if (M.categorias.length > 30) doc.nota('Se muestran 30 de ' + nf(M.categorias.length) + ' categorías.');

    /* ---------- 3. Precios y margen ---------- */
    var pr = M.precios;
    doc.seccion('3. Precios y margen', 'A cuánto se vendió y cuánto quedó. El «precio habitual» es el que más veces se cobró por ese producto en el período.');
    doc.cifras([
      ['Productos vendidos a más de un precio', nf(pr.varios)],
      ['Ventas debajo del precio habitual', nf(pr.bajoHab || 0)],
      ['Dejado de cobrar por eso', d(pr.bajoHabDinero || 0), (pr.bajoHabDinero || 0) > 0.5 ? C.rojo : null],
      ['Ventas debajo del C. VENTA de FelTec', nf(pr.bajoCVenta)],
      ['Ventas debajo del costo', nf(pr.bajoCostoLineas), pr.bajoCostoLineas ? C.rojo : null],
      ['Pérdida por vender bajo el costo', d(pr.perdida), pr.perdida > 0.5 ? C.rojo : null],
    ], 2);
    if (mg) {
      doc.sub('Margen bruto');
      doc.kpis([
        { v: d(mg.margen), l: 'Margen $ (venta sin IVA − costo)', color: C.verde, d: conAnt && M.ant.margenes ? dif(mg.margen, M.ant.margenes.margen) : null },
        { v: mg.pct != null ? pc(mg.pct) : '—', l: 'Margen %', d: conAnt && M.ant.margenes ? difPts(mg.pct, M.ant.margenes.pct) : null },
        { v: d(mg.medible), l: 'Venta medible (con costo, sin IVA)' },
        { v: pc(mg.cobertura), l: 'De la venta se pudo medir (' + nf(mg.sinCostoVendidos) + ' productos vendidos sin costo)',
          color: mg.cobertura < 0.6 ? C.rojo : null },
      ]);
      doc.nota('Costo = C. COMPRA del inventario' + (A.param().compraConIva ? ' (marcado como que trae IVA: se le quita el 13 %)' : ' (tomado sin IVA)') +
        '. La venta sin costo registrado (' + d(mg.noMedible) + ') no entra en el margen.');
      doc.sub('Margen por categoría');
      doc.tabla([{ t: 'Categoría', w: 3.2 }, { t: 'Venta medible', w: 1.3, a: 'r' }, { t: 'Costo', w: 1.2, a: 'r' },
                 { t: 'Margen $', w: 1.2, a: 'r' }, { t: 'Margen %', w: 0.9, a: 'r' }],
        mg.cats.slice(0, 25).map(function (c) { return [c.categoria, d(c.venta), d(c.costo), rojoSi(c.margen, d(c.margen)), rojoSi(c.pct, pc(c.pct))]; }));
      doc.sub('Los 12 productos que más margen dejan');
      doc.tabla([{ t: 'Código', w: 0.9 }, { t: 'Producto', w: 4 }, { t: 'Unidades', w: 0.9, a: 'r' }, { t: 'Venta', w: 1.1, a: 'r' },
                 { t: 'Costo', w: 1.1, a: 'r' }, { t: 'Margen $', w: 1.1, a: 'r' }, { t: '%', w: 0.8, a: 'r' }],
        mg.top.map(function (x) { return [x.codigo, x.nombre, dn(x.cant), d(x.venta), d(x.costo), d(x.margen), pc(x.pct)]; }));
      doc.sub('Vendidos con pérdida (' + nf(mg.nNegativos) + ' productos)');
      doc.tabla([{ t: 'Código', w: 0.9 }, { t: 'Producto', w: 4 }, { t: 'Unidades', w: 0.9, a: 'r' }, { t: 'Venta', w: 1.1, a: 'r' },
                 { t: 'Costo', w: 1.1, a: 'r' }, { t: 'Margen $', w: 1.1, a: 'r' }, { t: '%', w: 0.8, a: 'r' }],
        mg.negativos.map(function (x) { return [x.codigo, x.nombre, dn(x.cant), d(x.venta), d(x.costo), { t: d(x.margen), c: C.rojo }, { t: pc(x.pct), c: C.rojo }]; }));
      doc.nota('Un margen negativo casi siempre es un costo mal cargado en FelTec (por unidad contra por caja) o un precio que no se actualizó.');
    } else {
      doc.nota('Sin el reporte de inventario no hay costo: cargalo para ver el margen.');
    }

    /* ---------- 4. Inventario y pedido ---------- */
    var iv = M.inv;
    doc.seccion('4. Inventario y pedido', iv ? 'Foto del inventario de FelTec del ' + U.fechaBonita(iv.fecha) + '. La rotación usa las ventas de TODO lo cargado (' +
      rango(iv.inicio, iv.fin) + ', ' + iv.dias + ' días): con más días, el pedido es más confiable.' : '');
    if (!iv) { doc.nota('Cargá el reporte de inventario de FelTec para ver esta sección.'); }
    else {
      var P = A.param();
      doc.kpis([
        { v: d(iv.valorCosto), l: 'Inventario a costo (sin IVA; solo productos con costo)', color: C.osc },
        { v: iv.diasInventario != null ? nf(iv.diasInventario, 0) + ' días' : '—', l: 'Días de inventario (lo que dura al ritmo de venta)' },
        { v: iv.coberturaMediana != null ? nf(iv.coberturaMediana, 0) + ' días' : '—', l: 'Cobertura mediana de lo que se vende' },
        { v: d(iv.parado.v), l: 'Dinero parado (no se vendió en ' + iv.dias + ' días)', color: iv.parado.v > 0 ? C.ama : null },
      ]);
      doc.cifras([
        ['Productos en el inventario', nf(iv.n)],
        ['Con existencia', nf(iv.conExist)],
        ['Con existencia NEGATIVA', nf(iv.negativas), iv.negativas ? C.rojo : null],
        ['Sin costo (C. COMPRA = 0)', nf(iv.sinCosto)],
        ['· de ellos con existencia (no se pueden valorar)', nf(iv.sinCostoConExist)],
        ['C. VENTA que es el costo + IVA', nf(iv.sospecha), iv.sospecha ? C.ama : null],
        ['Vendidos que no están en el inventario', nf(iv.sem.sininv)],
        ['· su venta (con IVA)', d(iv.sinInvVenta)],
        ['Existencia «de relleno» (100,000 o más), apartados', nf(iv.relleno.length), iv.relleno.length ? C.ama : null],
      ], 2);
      if (iv.relleno.length) doc.nota('No se cuentan en el valor ni en los días porque FelTec les pone una existencia enorme a propósito (se venden sin ' +
        'controlar existencia): ' + iv.relleno.map(function (x) { return x.codigo + ' ' + x.nombre + ' (' + nf(x.existencia) + ')'; }).join('; ') + '.');
      doc.sub('Los 10 que más pesan en el valor del inventario');
      doc.tabla([{ t: 'Código', w: 0.9 }, { t: 'Producto', w: 4 }, { t: 'Unidad', w: 1 }, { t: 'Existencia', w: 1, a: 'r' },
                 { t: 'Costo unit.', w: 1, a: 'r' }, { t: 'Valor a costo', w: 1.2, a: 'r' }, { t: '% del total', w: 0.9, a: 'r' }],
        iv.pesados.map(function (x) {
          var raro = x.pct > 0.1;
          return [x.codigo, raro ? { t: x.nombre, c: C.rojo } : x.nombre, x.unidad, nf(x.existencia, x.existencia % 1 ? 2 : 0), d(x.costo),
                  raro ? { t: d(x.valor), c: C.rojo, b: true } : d(x.valor), raro ? { t: pc(x.pct), c: C.rojo, b: true } : pc(x.pct)];
        }));
      doc.nota('Si uno solo pesa mucho más que los demás, revisá en FelTec su existencia, su unidad de medida y su C. COMPRA.');
      doc.sub('Semáforo de existencias', 38);
      doc.imagen(grafica({ type: 'bar', data: { labels: ['Urgente', 'Pedir', 'Bien', 'Sin movimiento'],
        datasets: [{ data: [iv.sem.rojo, iv.sem.amarillo, iv.sem.verde, iv.sem.gris], backgroundColor: ['#c02f22', '#e0a21b', '#2e7d43', '#9a948a'] }] },
        options: { indexAxis: 'y' } }, 186, 34), 34);
      doc.cifras([
        ['Urgente: no alcanza ni para el tiempo de entrega (' + P.entrega + ' días)', nf(iv.sem.rojo), C.rojo],
        ['Pedir: debajo del punto de reorden', nf(iv.sem.amarillo), C.ama],
        ['Bien', nf(iv.sem.verde), C.verde],
        ['Sin movimiento en el período', nf(iv.sem.gris)],
        ['Productos con pedido sugerido', nf(iv.pedido.n)],
        ['Costo estimado del pedido', d(iv.pedido.costo) + (iv.pedido.sinCosto ? ' (+' + nf(iv.pedido.sinCosto) + ' sin costo)' : '')],
        ['Dinero parado (sin movimiento, con existencia)', d(iv.parado.v), iv.parado.v > 0 ? C.ama : null],
        ['Productos parados', nf(iv.parado.n)],
      ], 1);
      doc.nota('Parámetros: entrega ' + P.entrega + ' días, seguridad ' + P.seguridad + ' días, cobertura objetivo ' + P.cobertura +
        ' días. Se cambian en la pestaña «Rotación y pedido».');
      doc.sub('Urgentes: los 25 que más se venden');
      doc.tabla([{ t: 'Código', w: 0.9 }, { t: 'Producto', w: 4 }, { t: 'Existencia', w: 1, a: 'r' }, { t: 'Venta diaria', w: 1, a: 'r' },
                 { t: 'Cobertura', w: 1, a: 'r' }, { t: 'Pedido sugerido', w: 1.1, a: 'r' }],
        iv.urgentes.map(function (x) {
          return [x.codigo, x.nombre, x.negativa ? { t: nf(x.existencia, x.existencia % 1 ? 2 : 0), c: C.rojo } : nf(x.existencia, x.existencia % 1 ? 2 : 0),
                  nf(x.ventaDiaria, 2), x.cobertura == null ? '—' : nf(x.cobertura, 1) + ' d', nf(x.pedido)];
        }));
      doc.sub('Dinero parado: los 15 de más valor');
      doc.tabla([{ t: 'Código', w: 0.9 }, { t: 'Producto', w: 4 }, { t: 'Categoría', w: 2 }, { t: 'Existencia', w: 1, a: 'r' },
                 { t: 'Valor a costo', w: 1.2, a: 'r' }],
        iv.parado.lista.slice(0, 15).map(function (x) { return [x.codigo, x.nombre, x.categoria, nf(x.existencia, x.existencia % 1 ? 2 : 0), d(x.valor)]; }));
    }

    /* ---------- 5. Clientes ---------- */
    var cl = M.clientes;
    doc.seccion('5. Clientes', 'Quién compra. «VARIOS» es la factura sin nombre (consumidor final sin identificar).');
    doc.kpis([
      { v: pc(cl.pctIdent), l: 'Facturas con cliente identificado', d: difPts(cl.pctIdent, conAnt ? M.ant.clientes.pctIdent : null) },
      { v: nf(cl.unicos), l: 'Clientes identificados distintos', d: dif(cl.unicos, conAnt ? M.ant.clientes.unicos : null) },
      { v: nf(cl.recurrentes), l: 'Compraron 2 veces o más en el período' },
      { v: M.clientesNuevos != null ? nf(M.clientesNuevos) : '—', l: 'Nuevos (no compraron en el período anterior)' },
    ]);
    doc.cifras([
      ['Facturas a VARIOS', nf(cl.varios.n)], ['Venta a VARIOS (con IVA)', d(cl.varios.v)],
      ['Facturas a clientes identificados', nf(cl.ident.n)], ['Venta a identificados (con IVA)', d(cl.ident.v)],
      ['Ticket promedio de VARIOS', d(cl.ticketVarios)], ['Ticket promedio de identificados', d(cl.ticketIdent)],
      ['Clientes con NRC (empresas)', nf(cl.conNrc)], ['Compra de clientes con NRC', d(cl.vNrc)],
      ['Los 10 primeros: % de lo identificado', pc(cl.top10)], ['Venta identificada: % del total', pc(cl.pctIdentV)],
    ], 2);
    doc.sub('Los 15 que más compraron');
    doc.tabla([{ t: '#', w: 0.4, a: 'r' }, { t: 'Cliente', w: 4.2 }, { t: 'NRC', w: 0.6 }, { t: 'Compras', w: 0.9, a: 'r' },
               { t: 'Total con IVA', w: 1.3, a: 'r' }, { t: 'A crédito', w: 1.1, a: 'r' }, { t: 'Última compra', w: 1.3 }],
      cl.top.map(function (c, i) {
        return [String(i + 1), OPC.clientes ? c.nombre : 'Cliente ' + (i + 1), c.nrc ? 'sí' : '', nf(c.facturas), d(c.total),
                c.credito ? d(c.credito) : '', U.fechaBonita(c.ultima)];
      }));
    if (!OPC.clientes) doc.nota('Los nombres de los clientes se ocultaron al generar este reporte.');

    /* ---------- 6. Vendedores ---------- */
    doc.seccion('6. Vendedores', M.vendCampo ? 'Vendedor según: ' + M.vendCampo.etiqueta + '. Sirve para conversar con cada uno con números: ' +
      'no solo cuánto factura, sino cómo vende.' : '');
    var L = M.vendedores;
    if (!L.length) doc.nota('Los documentos no traen quién vendió. Ver la pestaña «Vendedores» del tablero para elegir de dónde sacarlo.');
    else {
      var antV = {};
      if (conAnt) (M.ant.vendedores || []).forEach(function (x) { antV[x.clave] = x; });
      doc.imagen(grafica({ type: 'bar', data: { labels: L.map(function (x) { return x.nombre.length > 30 ? x.nombre.slice(0, 29) + '…' : x.nombre; }),
        datasets: [{ data: L.map(function (x) { return U.r2(x.conIva); }), backgroundColor: '#F15930' }] },
        options: { indexAxis: 'y', scales: { x: ejeDinero() } } }, 186, Math.min(80, 14 + L.length * 7)), Math.min(80, 14 + L.length * 7));
      doc.sub('Cuánto vende');
      doc.tabla([{ t: 'Vendedor', w: 2.8 }, { t: 'Venta con IVA', w: 1.3, a: 'r' }, { t: '% total', w: 0.8, a: 'r' }]
        .concat(conAnt ? [{ t: 'Cambio', w: 0.9, a: 'r' }] : [])
        .concat([{ t: 'Doc.', w: 0.7, a: 'r' }, { t: 'Ticket', w: 1, a: 'r' }, { t: 'Prod./fact.', w: 0.9, a: 'r' },
                 { t: 'Días', w: 0.6, a: 'r' }, { t: 'Venta/día trab.', w: 1.2, a: 'r' }]),
        L.map(function (x) {
          var r = [x.nombre, d(x.conIva), pc(x.share)];
          if (conAnt) r.push(antV[x.clave] ? dc(x.conIva, antV[x.clave].conIva) : 'nuevo');
          return r.concat([nf(x.docs), d(x.ticket), nf(x.lineasDoc, 1), nf(x.diasActivos), d(x.ventaDia)]);
        }));
      doc.sub('Cómo vende');
      doc.tabla([{ t: 'Vendedor', w: 2.6 }, { t: 'Margen %', w: 0.9, a: 'r' }, { t: 'Descuentos', w: 1.1, a: 'r' },
                 { t: 'Bajo precio habitual', w: 1.1, a: 'r' }, { t: 'Dejado de cobrar', w: 1.1, a: 'r' }, { t: 'Bajo costo', w: 0.8, a: 'r' },
                 { t: 'Cliente identif.', w: 0.9, a: 'r' }, { t: 'Crédito', w: 0.7, a: 'r' }, { t: 'Anul.', w: 0.7, a: 'r' }],
        L.map(function (x) {
          return [x.nombre, x.margenPct == null ? '—' : rojoSi(x.margenPct, pc(x.margenPct)), d(x.descuento), nf(x.bajoHab),
                  x.bajoHabDinero > 0.5 ? { t: d(x.bajoHabDinero), c: C.rojo } : d(x.bajoHabDinero), x.bajoCosto ? { t: nf(x.bajoCosto), c: C.rojo } : '0',
                  pc(x.pctIdent), nf(x.credito), x.anuladas ? { t: nf(x.anuladas), c: C.ama } : '0'];
        }), { tam: 7.6 });
      doc.sub('Lo de cada uno');
      doc.lista(L.filter(function (x) { return !x.sinNombre; }).map(function (x) {
        var hp = -1;
        x.porHora.forEach(function (n, h) { if (hp < 0 || n > x.porHora[hp]) hp = h; });
        return x.nombre + ': ' + (x.top.slice(0, 3).map(function (p) { return p.nombre; }).join(', ') || '—') +
          (hp >= 0 && x.porHora[hp] ? '. Hora con más ventas: ' + hp + ' a ' + (hp + 1) + ' h' : '') +
          '. Clientes distintos: ' + nf(x.nClientes) + '.';
      }), { tam: 8.4 });
    }

    /* ---------- 7. Sitio web ---------- */
    doc.seccion('7. Sitio web', 'Quién entra a ferreteriasnjose.com, qué busca, qué cotiza, y cómo está el catálogo publicado.');
    var w = M.web;
    if (!w) doc.nota('No se incluyó el sitio web en este reporte.');
    else {
      seccionVisitas(doc, w, per);
      doc.sub('El catálogo publicado');
      var base = w.base && w.base.hay ? w.base : {}, nFotos = w.fotos && w.fotos.items ? w.fotos.items.length : null;
      doc.cifras([
        ['Productos publicados en el catálogo', base.countCatalogo != null ? nf(base.countCatalogo) : '—'],
        ['Productos en la base del sitio', base.count != null ? nf(base.count) : '—'],
        ['Productos con foto', nFotos != null ? nf(nFotos) : '—'],
        ['Catálogo con foto (aprox.)', nFotos != null && base.countCatalogo ? pc(Math.min(1, nFotos / base.countCatalogo)) : '—'],
        ['Última vez que se guardó la base', base.generatedAt ? U.fechaBonita(String(base.generatedAt).slice(0, 10)) + (base.por ? ' (' + base.por + ')' : '') : '—'],
        ['Productos con visitas (últimos 30 días)', w.visitas && !w.visitas.error ? nf(w.vistos.length) : '—'],
      ], 2);
      if (w.visitas && w.visitas.error) doc.nota('No se pudieron leer las visitas del catálogo (' + w.visitas.error + ').');
      else if (w.vistos.length) {
        doc.sub('Lo más visto en el catálogo (últimos 30 días) y si se vendió en el período');
        doc.tabla([{ t: '#', w: 0.4, a: 'r' }, { t: 'Código', w: 0.9 }, { t: 'Producto', w: 4.2 }, { t: 'Visitas', w: 0.9, a: 'r' },
                   { t: 'Precio web', w: 1, a: 'r' }, { t: 'Vendido (u.)', w: 1, a: 'r' }, { t: 'Venta con IVA', w: 1.2, a: 'r' }],
          w.vistos.slice(0, 25).map(function (x, i) {
            return [String(i + 1), x.item, x.nombre, nf(x.visitas), x.precio ? d(x.precio) : '—',
                    x.vendido ? dn(x.vendido) : { t: '0', c: C.rojo }, x.venta ? d(x.venta) : '—'];
          }));
        doc.nota('Las visitas cuentan cada vez que alguien abre la ficha de un producto (agregarlo a la cotización vale 3). ' +
          'Son de los últimos 30 días, no del período del reporte.');
      }
      doc.sub('Lo que no se cuenta');
      doc.lista(['Los equipos donde alguien del personal entró con su clave, ni los robots (Google, los que revisan enlaces).',
        'Quién visita: no se guardan nombres, teléfonos, direcciones IP ni cookies. Las cotizaciones se cuentan sin el nombre ni el número del cliente.',
        'Cómo aparece la ferretería en Google (qué buscan antes de llegar, clics y posición): eso lo da Google Search Console.',
        'Las llamadas y los «cómo llegar» que se piden desde la ficha de Google Maps: eso lo da el Perfil de Empresa de Google.'], { tam: 8.6 });
    }

    /* ---------- 8. Calidad de datos ---------- */
    var q = M.calidad;
    doc.seccion('8. Calidad de datos', 'De dónde salen los números y qué tan completos están.');
    doc.cifras([
      ['ZIP de DTE', q.archivos.zip],
      ['Inventario', q.archivos.inv || '(no se cargó)'],
      ['Excel de ventas', q.archivos.xls || '(no se cargó)'],
    ], 1);
    doc.cifras([
      ['JSON en el ZIP', nf(q.json)], ['Facturas (tipo 01)', nf(q.porTipo['01'] || 0)],
      ['Créditos fiscales (tipo 03)', nf(q.porTipo['03'] || 0)], ['Compras a sujeto excluido (tipo 14)', nf(q.compras14)],
      ['Otros tipos de DTE', nf(q.otros)], ['Registros de anulación', nf(q.anulaciones)],
      ['Anulados que venían en el ZIP (excluidos)', nf(q.anuladosReg)], ['INVALIDADO según el Excel (excluidos)', nf(q.invalidados)],
      ['Líneas de detalle', nf(q.lineas)], ['Códigos distintos', nf(q.codigos)],
      ['JSON ilegibles o que no son de FelTec', nf(q.ilegibles), q.ilegibles ? C.rojo : null],
      ['Vendedor en los documentos', q.vendedor ? nf(q.vendedor.docs) + ' de ' + nf(q.vendedor.de) : 'no viene'],
    ], 2);
    if (q.xls) {
      doc.sub('Cuadre con el Excel de ventas de FelTec');
      var cu = q.cuadre;
      doc.cifras([
        ['Filas del Excel', nf(q.xls.filas)], ['FACTURADA / INVALIDADO', nf(q.xls.facturada) + ' / ' + nf(q.xls.invalidado)],
        ['Total del ZIP (ventas)', cu ? d(cu.sumaVentasZip) : '—'], ['Total del Excel (las mismas)', cu ? d(cu.sumaVentasExcel) : '—'],
        ['Solo en el Excel', cu ? nf(cu.soloExcel.length) : '—', cu && cu.soloExcel.length ? C.ama : null],
        ['Solo en el ZIP', cu ? nf(cu.soloZip.length) : '—', cu && cu.soloZip.length ? C.ama : null],
        ['Con total distinto', cu ? nf(cu.totalesDistintos.length) : '—', cu && cu.totalesDistintos.length ? C.rojo : null],
        ['Diferencia', cu ? d(cu.sumaVentasZip - cu.sumaVentasExcel) : '—', cu && Math.abs(cu.sumaVentasZip - cu.sumaVentasExcel) > 0.05 ? C.rojo : C.verde],
      ], 2);
    }
    if (q.inv) {
      doc.sub('Inventario');
      doc.cifras([
        ['Productos sin costo (C. COMPRA = 0)', nf(q.inv.sinCosto)], ['Existencias negativas', nf(q.inv.negativas)],
        ['ITEM repetidos en el archivo', nf(q.inv.repetidos)], ['Filas sin ITEM', nf(q.inv.sinCodigo)],
      ], 2);
    }

    /* ---------- 9. Glosario ---------- */
    doc.seccion('9. Cómo se calcula cada número');
    var P2 = A.param();
    [['Ventas con IVA', 'Suma de lo facturado en facturas y créditos fiscales (en el crédito fiscal se le suma el 13 %). Sin anulados, sin INVALIDADO y sin tipo 14.'],
     ['Ventas sin IVA', 'Lo mismo sin el 13 %: es lo que queda para la ferretería.'],
     ['Ticket promedio', 'Ventas con IVA ÷ documentos de venta. El mediano es el de la venta del medio: no lo mueve una venta muy grande.'],
     ['Venta por día', 'Ventas ÷ días del período (todos, también los cerrados). «Por día con ventas» divide solo entre los días que se vendió.'],
     ['Productos A, B y C', 'Ordenando los productos por venta: los A suman el primer 80 % del dinero, los B el 15 % siguiente y los C el último 5 %.'],
     ['Precio habitual', 'El precio que más veces se cobró por ese producto en el período. «Dejado de cobrar» = (habitual − cobrado) × unidades.'],
     ['Costo', 'C. COMPRA del inventario de FelTec' + (P2.compraConIva ? ', al que se le quita el 13 %.' : ', tomado sin IVA.') + ' C. COMPRA = 0 es «sin costo», no costo cero.'],
     ['Margen bruto', 'Venta sin IVA − costo de lo vendido, solo con los productos que tienen costo. Margen % = margen ÷ venta medible.'],
     ['Venta diaria (producto)', 'Unidades vendidas en todo lo cargado ÷ días de todo lo cargado.'],
     ['Cobertura', 'Existencia ÷ venta diaria: cuántos días alcanza lo que hay.'],
     ['Punto de reorden', 'Venta diaria × (días de entrega + días de seguridad).'],
     ['Pedido sugerido', 'Venta diaria × cobertura objetivo − existencia, redondeado hacia arriba (nunca negativo).'],
     ['Semáforo', 'Rojo: la cobertura no alcanza para el tiempo de entrega. Amarillo: debajo del punto de reorden. Verde: bien. Gris: no se vendió.'],
     ['Dinero parado', 'Existencia × costo de los productos que no se vendieron en todo lo cargado.'],
     ['Días de inventario', 'Inventario a costo ÷ costo de lo que se vende por día (solo productos con costo).'],
     ['Cliente identificado', 'Factura con nombre del cliente. «VARIOS» o «consumidor final» cuenta como no identificado.'],
     ['Cliente nuevo', 'Identificado en este período que no compró en el período anterior.'],
     ['Venta por día trabajado', 'Venta del vendedor ÷ días en que facturó algo.'],
     ['Comparación', 'Contra el período anterior del mismo largo (la semana anterior, o el mes anterior completo). Solo si los archivos lo traen completo.'],
     ['Visita (sitio web)', 'Cada vez que alguien abre el sitio en una pestaña. Si vuelve otro día, o cierra y vuelve a entrar, es otra visita. No cuenta al personal ni a los robots.'],
     ['Página vista', 'Cada página que se abre dentro de una visita (la portada, el catálogo…).'],
     ['Visitante nuevo', 'Visita de un navegador que nunca había entrado (o que borró sus datos).'],
     ['Tiempo por visita', 'Solo el tiempo con la página a la vista, sumando todas las páginas de la visita.'],
     ['Búsqueda', 'Lo que se escribió en el buscador del catálogo y quedó así al menos un segundo. Las sugerencias que se eligen y las marcas no cuentan como búsqueda.'],
     ['Búsqueda sin resultado', 'Búsqueda que no mostró ningún producto.'],
     ['Visitas que cotizan', 'Cotizaciones mandadas por WhatsApp ÷ visitas. El valor cotizado es a precio del catálogo, no lo que se terminó vendiendo.'],
    ].forEach(function (x) { doc.texto(x[0], { negrita: true, tam: 8.8, despues: 0.3 }); doc.texto(x[1], { tam: 8.6, color: C.gris, despues: 2.2 }); });

    return doc.cerrar('Ferretería San José · ' + titulo + ' · ' + per.nombre + ' · Confidencial');
  }

  /* ========================= 6. GENERAR ================================== */
  function generar(boton, estado) {
    var D = A.datos();
    var per = periodoElegido(D);
    var ant = OPC.comparar ? periodoAnterior(per, D) : null;
    estado.textContent = 'Calculando…';
    boton.disabled = true;
    var listo = function () { boton.disabled = false; };
    var M;
    return Promise.resolve().then(function () {
      M = metricas(A.periodo(per.desde, per.hasta));
      M.per = per;
      if (ant) {
        M.ant = metricas(A.periodo(ant.desde, ant.hasta));
        M.ant.per = ant;
        var antes = {};
        Object.keys(M.ant.clientes.mapa).forEach(function (k) { antes[k] = 1; });
        M.clientesNuevos = Object.keys(M.clientes.mapa).filter(function (k) { return !antes[k]; }).length;
      }
      M.inv = inventario(D);
      M.calidad = calidad(D);
      try { var u = window.FSJAuth && window.FSJAuth.usuario(); M.quien = u ? u.nombre : ''; } catch (e) {}
      estado.textContent = OPC.web ? 'Leyendo el contador del sitio…' : 'Armando el PDF…';
      return Promise.all([OPC.web ? leerSitio(per, OPC.comparar ? anteriorWeb(per) : null) : null, leerEmblema()]);
    }).then(function (r) {
      var web = r[0];
      if (web) {
        var antWeb = OPC.comparar ? anteriorWeb(per) : null;
        var mAnt = resumenWeb(web.metAnt);
        var vis = web.visitas || {}, vistos = [];
        if (!vis.error) {
          (vis.productos || []).filter(function (p) { return p.visitas > 0; }).forEach(function (p) {
            var pv = M.s.prods.get(U.claveCodigo(p.item));
            vistos.push({ item: p.item, nombre: p.nombre, visitas: p.visitas, precio: p.precio, vendido: pv ? pv.cant : 0, venta: pv ? pv.conIva : 0 });
          });
        }
        M.web = { base: web.base, fotos: web.fotos, visitas: vis, vistos: vistos,
                  vistosSinVenta: vistos.filter(function (x) { return !x.vendido; }),
                  met: web.met, metAnt: web.metAnt, antWeb: antWeb, m: resumenWeb(web.met),
                  /* Solo se compara si el contador ya contaba el primer día del período anterior. */
                  ma: mAnt && mAnt.inicio && antWeb && mAnt.inicio <= antWeb.desde ? mAnt : null };
      }
      estado.textContent = 'Armando el PDF…';
      return new Promise(function (ok) { setTimeout(ok, 30); }).then(function () { return armar(M, r[1]); });
    }).then(function (pdf) {
      var nombre = 'reporte-' + (per.tipo === 'fechas' ? 'periodo' : per.tipo === 'todo' ? 'completo' : per.clase) + '-' +
        per.desde + '-al-' + per.hasta + '.pdf';
      pdf.save(nombre);
      estado.textContent = 'Listo: se descargó «' + nombre + '» (' + pdf.getNumberOfPages() + ' páginas).';
      listo();
    }).catch(function (e) {
      listo();
      estado.textContent = '';
      A.error('No se pudo armar el reporte: ' + (e && e.message ? e.message : e));
      if (window.console) console.error(e);
    });
  }

  /* ========================= 7. LA PESTAÑA ================================ */
  function pintar(box) {
    A = window.FSJTablero; U = A.util;
    var D = A.datos();
    if (!D || !D.ventas.length || !D.inicio) {
      box.innerHTML = '<div class="tb-aviso ama">No hay ventas en los archivos cargados: no hay nada para reportar.</div>';
      return;
    }
    if (!window.jspdf || !window.jspdf.jsPDF) {
      box.innerHTML = '<div class="tb-aviso ama">No se cargó la librería del PDF. Recargá la página.</div>';
      return;
    }
    var ws = semanas(D), ms = meses(D), e = U.esc;
    var opt = function (val, txt, sel) { return '<option value="' + e(val) + '"' + (sel ? ' selected' : '') + '>' + e(txt) + '</option>'; };
    box.innerHTML =
      '<div class="tb-bloque">' +
        '<h3>Reporte en PDF</h3>' +
        '<p class="tb-nota">Arma un PDF con todas las métricas de los archivos cargados (' + e(rango(D.inicio, D.fin)) + '). ' +
        'Se genera en esta computadora y se descarga aquí; no se sube a ningún lado.</p>' +
        '<div class="tb-filtros">' +
          '<select id="rp-tipo" aria-label="Qué período">' +
            opt('semana', 'Semanal', OPC.tipo === 'semana') + opt('mes', 'Mensual', OPC.tipo === 'mes') +
            opt('todo', 'Todo lo cargado', OPC.tipo === 'todo') + opt('fechas', 'Elegir fechas', OPC.tipo === 'fechas') +
          '</select>' +
          '<select id="rp-semana" aria-label="Semana">' +
            (ws.length ? ws.map(function (w, i) { return opt(w.desde, 'Semana del ' + rango(w.desde, w.hasta), OPC.semana ? OPC.semana === w.desde : i === 0); }).join('')
                       : opt('', 'Últimos 7 días (no hay una semana completa)', true)) +
          '</select>' +
          '<select id="rp-mes" aria-label="Mes">' +
            ms.map(function (m, i) {
              return opt(m.mes, nombreMes(m.mes) + (m.completo ? '' : ' (incompleto: ' + rango(m.desde, m.hasta) + ')'),
                         OPC.mes ? OPC.mes === m.mes : (ms.some(function (x) { return x.completo; }) ? m === ms.filter(function (x) { return x.completo; })[0] : i === 0));
            }).join('') +
          '</select>' +
          '<span id="rp-fechas"><input type="date" id="rp-desde" min="' + D.inicio + '" max="' + D.fin + '" value="' + e(OPC.desde || D.inicio) + '"> a ' +
            '<input type="date" id="rp-hasta" min="' + D.inicio + '" max="' + D.fin + '" value="' + e(OPC.hasta || D.fin) + '"></span>' +
        '</div>' +
        '<p class="tb-nota" id="rp-resumen"></p>' +
        '<div class="tb-opciones">' +
          '<label><input type="checkbox" id="rp-comparar"' + (OPC.comparar ? ' checked' : '') + '> Comparar con el período anterior</label>' +
          '<label><input type="checkbox" id="rp-web"' + (OPC.web ? ' checked' : '') + '> Incluir el sitio web (visitas, búsquedas, cotizaciones y fotos)</label>' +
          '<label><input type="checkbox" id="rp-clientes"' + (OPC.clientes ? ' checked' : '') + '> Poner los nombres de los clientes</label>' +
        '</div>' +
        '<p><button type="button" class="tb-btn pri" id="rp-pdf">Descargar el PDF</button> <span class="tb-nota" id="rp-estado" role="status"></span></p>' +
      '</div>' +
      '<div class="tb-bloque"><h3>Qué trae el reporte</h3><ol class="tb-formato">' +
        '<li><b>Resumen</b>: 12 números con su cambio contra el período anterior y «lo que hay que mirar».</li>' +
        '<li><b>Ventas</b>: con y sin IVA, IVA, facturas y créditos fiscales, ticket promedio y mediano, unidades, productos por factura, ' +
          'venta por día, por día de la semana y por hora, contado y crédito, formas de pago, descuentos, anulados y compras tipo 14.</li>' +
        '<li><b>Productos y categorías</b>: productos A, B y C, los 20 que más venden en dinero, los 15 que más se mueven y las categorías.</li>' +
        '<li><b>Precios y margen</b>: productos con varios precios, ventas debajo del precio habitual, del C. VENTA y del costo; margen por categoría y por producto.</li>' +
        '<li><b>Inventario y pedido</b>: valor del inventario, días de inventario, semáforo, pedido sugerido, urgentes y dinero parado.</li>' +
        '<li><b>Clientes</b>: identificados contra VARIOS, recurrentes, nuevos, empresas con NRC, los 15 que más compran.</li>' +
        '<li><b>Vendedores</b>: cuánto vende y cómo vende cada uno.</li>' +
        '<li><b>Sitio web</b>: visitas, de dónde llegan, celular o computadora, qué buscan y lo que buscan sin encontrar, ' +
          'cotizaciones por WhatsApp, toques en Llamar y Cómo llegar, fotos y lo más visto (y si se vendió).</li>' +
        '<li><b>Calidad de datos</b> y <b>cómo se calcula cada número</b>.</li>' +
      '</ol>' +
      '<p class="tb-nota">Para que el reporte compare con el período anterior, exportá de FelTec <b>dos semanas</b> (para el semanal) o ' +
        '<b>dos meses</b> (para el mensual) en el mismo ZIP, junto con el inventario del último día.</p></div>';

    var $ = function (id) { return document.getElementById(id); };
    var actualizar = function () {
      OPC.tipo = $('rp-tipo').value;
      OPC.semana = $('rp-semana').value; OPC.mes = $('rp-mes').value;
      OPC.desde = $('rp-desde').value; OPC.hasta = $('rp-hasta').value;
      OPC.comparar = $('rp-comparar').checked; OPC.web = $('rp-web').checked; OPC.clientes = $('rp-clientes').checked;
      guardarOpc();
      $('rp-semana').hidden = OPC.tipo !== 'semana' || !ws.length;
      $('rp-mes').hidden = OPC.tipo !== 'mes';
      $('rp-fechas').hidden = OPC.tipo !== 'fechas';
      var per = periodoElegido(D), ant = periodoAnterior(per, D);
      $('rp-resumen').innerHTML = 'Período: <b>' + e(per.nombre) + '</b> (' + per.dias + ' días). ' +
        (OPC.comparar ? (ant ? 'Se compara con el ' + e(ant.nombre) + '.' : 'Sin comparación: los archivos no traen el período anterior completo.') : '');
    };
    ['rp-tipo', 'rp-semana', 'rp-mes', 'rp-desde', 'rp-hasta', 'rp-comparar', 'rp-web', 'rp-clientes'].forEach(function (id) {
      $(id).addEventListener('change', actualizar);
    });
    actualizar();
    $('rp-pdf').addEventListener('click', function () { generar($('rp-pdf'), $('rp-estado')); });
  }

  window.FSJReporte = { pintar: pintar };
})();
