# Sitio Ferretería San José — carpeta de deploy completa

Tu sitio web con **catálogo showcase + cotización por WhatsApp** y el **panel
interno de empleados**. Súbela tal cual a Netlify: es la carpeta que se publica.

## Contenido

```
index.html               Home: showcase de 15 productos (5 a la vez). El menú
                         "Catálogo" abre el catálogo nuevo.
catalogo.html            NUEVO · Catálogo showcase: fotos, precios, búsqueda,
                         armado de cotización y envío por WhatsApp. (Público)
interno.html             Panel de empleados (entrada con clave personal).
panel-inventario.html    NUEVO · ANÁLISIS DE INVENTARIO. Todo el inventario en una
                         pantalla: cargar, analizar, comprar, ajustar precios,
                         fotos, historial, ofertas, altas y guardar al sitio.
                         Es por donde se empieza y casi lo único que hace falta.
usuarios.js              Solo los NOMBRES y roles. Las claves NO están aquí:
                         viven en Netlify (ver el final de este manual).
acceso.js                Pantalla de entrada: pide tu nombre y luego TU clave
                         (no tocar).
robots.txt               Evita que Google indexe el área de empleados.
analisis-inventario.html NUEVO · Analiza el reporte de FelTec: métricas, errores
                         y el SUGERIDO DE COMPRAS por movimiento.
conversor-marcador.html  NUEVO · Convierte la exportación del marcador
                         biométrico en el cuadro semanal de asistencia, y saca
                         el reporte semanal y los recibos de pago impresos.
netlify.toml             Configuración (necesaria para las fotos automáticas).
netlify/functions/       Funciones del servidor: entrada de empleados, fotos,
                         cambios de inventario compartidos, la base del
                         inventario guardada en el sitio (base.mjs) —lo que
                         quita el paso de publicar tras el Excel mensual— y
                         config.mjs, los ajustes que comparten todos los
                         equipos (proveedores, equivalentes, combos…), y
                         NUEVO · visitas.mjs, que cuenta qué productos se
                         miran en el catálogo (para el carrusel de la portada),
                         y NUEVO · metricas.mjs, el contador de visitas del
                         sitio (ver «Métricas del sitio web»).
medir.js                 NUEVO · El contador de visitas de la portada y el
                         catálogo: sin cookies ni datos personales.
favicon.ico              NUEVO · El ícono de la pestaña del navegador.
sincronia.js             La barra de arriba de las pantallas internas, con el
                         único botón Guardar.
cargando.js              NUEVO · La pantalla de carga (muro de bloques).
inventario-admin.html    NUEVO · Precios, fotos, historial y actualización con
                         revisión de discrepancias. (Interno)
cargar-archivos.html     NUEVO · Ventana para cargar los Excel y revisar uno por
                         uno los cambios antes de aceptarlos. (Interno)
administrar-productos.html NUEVO · Crear, dar de baja y regresar productos,
                         precios y promociones. (Interno)
vinetas-precios.html     Generador de viñetas conectado al inventario. (Interno)
calculadora-fletes.html  Calculadora de fletes. (Interno)
inventario.js            Motor de datos compartido (inventario, fotos, historial).
                         Lo usan TODAS las páginas internas, una sola copia.
analisis.js              NUEVO · La parte que PIENSA del análisis: reconocer
                         columnas, detectar errores y armar el sugerido de
                         compras. La usan el análisis y el tablero, una copia.
catalogo-data.json       NUEVO · Lo que baja el CLIENTE: solo los productos que
                         puede ver y solo los datos que se le enseñan (1 MB).
inventario-data.json     La base del panel: los 11.267 productos, incluidos los
                         dados de baja. No lleva costos de compra.
listado-inventario.json  NUEVO · El listado del conteo anual (INVENTARIO 2026):
                         solo número, código de barras, producto, presentación
                         y categoría. Lo revisa el panel («Listado de
                         inventario del sitio»). Sin costos ni personal.
showcase-data.json       NUEVO · los 15 productos del inicio (archivo pequeño).
showcase-embed.html      NUEVO · el carrusel del inicio (se muestra dentro del
                         home en un marco aislado; no tocar).
imagenes-data.json       (lo generas tú) Fotos de producto publicadas.
catalog-data.js          Catálogo anterior (lo sigue usando el home).
support.js, assets/      Motor del sitio e imágenes.
assets/fuentes/          NUEVO · Las letras del sitio (Anton, Barlow y Barlow
                         Condensed), guardadas en el sitio en vez de pedirlas a
                         Google. Licencias en assets/fuentes/LICENCIAS.txt.
empleados/tablero/       NUEVO · TABLERO DE PEDIDOS (rotación, existencias y
                         pedido sugerido). Todo el personal.
gerencia/tablero/        NUEVO · TABLERO DE GERENCIA: lo mismo + ventas,
                         márgenes, precios, clientes y calidad de datos. Rol admin.
tablero/                 NUEVO · El código del tablero (una sola copia para las
                         dos páginas) y sus librerías en tablero/vendor/.
LEEME-TABLERO.md         NUEVO · Guía corta del tablero para los empleados.
reparar-productos.html   NUEVO · REPARAR PRODUCTOS CRUZADOS: encuentra los
                         productos que quedaron con la foto o el precio de
                         otro y los separa sin perder nada.
assets/vendor/           Librerías guardadas en el sitio (antes venían de
                         servidores ajenos): React, SheetJS (Excel), JsBarcode
                         y jsPDF. Licencias en assets/vendor/LICENCIAS.txt.
```

---

## Qué cambió en esta versión

### Diciembre: modo escáner en las viñetas

Al escanear, el producto entra solo a la hoja de viñetas, sin elegirlo en la
lista. Hay una pantalla nueva, «Escanear viñetas», para pasar productos uno tras
otro con aviso por sonido. Ver «Modo escáner» más abajo.

### Diciembre: el sitio más rápido y con contador de visitas

- **Más rápido en el celular.** Las letras se guardan en el sitio (antes se
  pedían a Google y llegaban tarde), las fotos de la portada y los logos de
  marcas pesan **la cuarta parte** (de 1.7 MB a 0.55 MB en la portada, sin que
  se note la diferencia), y el navegador las guarda una semana. El catálogo ya no
  «salta» mientras carga: se reserva el lugar de las categorías y las marcas.
- **El catálogo abre antes la primera vez.** La base del sitio se baja en partes
  (2,000 productos cada una) y antes se pedían una detrás de otra; ahora se piden
  todas a la vez, igual que la lista de fotos, y las fotos de la primera fila van
  antes que las demás. Vale también para el panel cuando baja la base.
- **Contador de visitas propio, sin datos personales.** Cuenta visitas, de
  dónde llegan, celular o computadora, qué buscan en el catálogo (y lo que buscan
  y **no encuentran**), cotizaciones por WhatsApp y toques en Llamar y Cómo
  llegar. Sale en la sección 7 del **Reporte PDF**. Ver «Métricas del sitio web».
- **Ícono** en la pestaña del navegador.

### Diciembre: reporte PDF semanal o mensual (gerencia)

- **Tablero de gerencia → pestaña «Reporte PDF».** Con los mismos archivos de
  FelTec arma un PDF de la semana, el mes, unas fechas o todo lo cargado, con
  **todas** las métricas que se pueden sacar de ellos y la comparación con el
  período anterior. Se arma en la computadora: ningún dato de ventas sale de
  ella. Ver «Reporte PDF», dentro de «Tablero de ventas y pedidos».
- **La portada tiene título** («Ferretería San José — Corinto, Morazán»),
  descripción para Google, ícono y vista previa con la foto de la fachada al
  compartir el enlace por WhatsApp.

### Diciembre: auditoría, marcador, listados y fotos

La auditoría completa está en `generador-vinetas/AUDITORIA-DIC-2026.md` (fuera de
la carpeta `deploy`: no se sube).

- **Marcador y planilla — urgente antes de enero.** Tenía el año 2026 fijo: desde
  el 2 de enero las semanas habrían salido como la 53, 54… Ahora cada semana lleva
  su año, enero abre la **semana 01** y cada año tiene su **libro** aparte (se
  elige arriba de la tabla del libro). Lo de 2026 se sigue leyendo igual.
- **Marcador: ya no confunde a la gente.** Antes asignaba por el número del reloj
  y la fila de la lista; si el reloj renumeraba o la lista se reordenaba, las horas
  de Mario Díaz caían en Carlos Hernández. Ahora manda el **nombre del usuario del
  reloj** («mariod», «carlosh»), guardado contra el nombre del empleado y
  compartido entre equipos. Si lo de antes contradice el nombre, sale en rojo en
  «Incidencias». Y reconoce apodos de quien no tiene apellido en la lista.
- **Marcador: cada empleado tiene su perfil con su usuario del reloj.** En
  «Ficha de empleados» hay una casilla **«Usuario del reloj»** (`mariod`,
  `carlosh`…). Ya viene llena con los usuarios del archivo AGL_001.TXT de
  agosto–noviembre. Con eso cada archivo se reparte solo: el número que da el
  reloj y el orden de la lista ya no importan. Si en el archivo sale alguien sin
  perfil, desde «Usuarios del marcador» se le **crea el perfil** ahí mismo o se
  marca **«No es empleado»** (el dueño, una prueba) y no vuelve a preguntar. Ver
  «Trabajar solo con el archivo del marcador», más abajo.
- **Listados de productos.** En «Actualizar con un archivo» se puede subir un
  listado actualizado con **código de barras y descripción**: el código va al
  producto que ya existe aunque esté escrito un poco distinto (se confirma), los
  dudosos se eligen, y solo lo nuevo se crea. Un código no se repite en dos
  productos.
- **El listado del conteo anual (INVENTARIO_2026.xlsx) se usa solo como lista.**
  De ese archivo se toman los **códigos de barra** y los **productos que faltan**:
  el costo y el stock son del día que se sacó y, a medio contar, no valen, así
  que no se tocan (hay una casilla para tomarlos si algún día el archivo sí es
  confiable). Al cargarlo:
  - Se pone solo el código a los productos que **no tenían** (vienen marcados).
  - Los que ya tenían **otro** código, los parecidos que ya tenían código y los
    dudosos **no vienen marcados**: cambiar un código es decisión tuya (la
    viñeta impresa lleva el de antes).
  - El **resumen del final** (MARIO 3060, ARTICULOS CONTADOS…), las **fechas o
    nombres escritos en la casilla del código** y los **códigos repetidos** en
    el archivo salen aparte, «solo para revisar»: no se aplica nada de ahí.
  - Los que **no están** en el inventario no vienen marcados. Lo mejor es que
    entren con el reporte de inventario de FelTec (llegan con su ITEM). Si los
    creas desde el listado, quedan con número provisional (M-…), sin precio y
    con existencia 0, y **cuando el reporte de FelTec los traiga se unen solos a
    su ITEM**, con su foto, su precio y su código (el provisional queda de baja
    como «vinculado»).
  - Nunca cambia nombres, precios, existencias ni costos.
- **El listado del conteo anual ya vive en el sitio** (`listado-inventario.json`).
  No hay que subir el Excel: en «Actualizar con un archivo» está el recuadro azul
  **«Listado de inventario del sitio» → «Revisar contra el inventario»**. Sale la
  misma revisión de arriba y, además, el grupo **«Están en el inventario, pero no
  en el listado»**:
  - Nada viene marcado. Marca los que quieras **crear** («No están en el
    inventario») y los que quieras **dar de baja** («…no en el listado»), y
    pulsa *Aplicar lo marcado* y después **Guardar**.
  - Dar de baja **no borra**: el producto deja de verse en el catálogo, conserva
    foto, código, precio e historial, y se reactiva en Productos → «Dados de
    baja». El reporte de FelTec no lo vuelve a activar solo.
  - El archivo publicado lleva **solo** número, código de barras, producto,
    presentación y categoría: ni costo, ni stock, ni quién contó o revisó.
  - Si el conteo no se terminó, puede faltar en el listado algo que sí tienes:
    revisa antes de dar de baja.
  - Para cambiar el listado (otro conteo, uno corregido), se regenera ese archivo
    desde el Excel y se vuelve a subir la carpeta.
  - Los productos con un ITEM **mayor que el último del listado** se crearon en
    FelTec después del conteo: salen aparte («Más nuevos que el listado») y no
    se proponen para baja.
- **Precios que son el costo + IVA: ya no vienen marcados.** Con el reporte real
  del 16 de diciembre, de 2,386 cambios de precio que venían marcados, **874**
  eran el C. VENTA igual al costo + 13 % de IVA (623 bajaban el precio: un
  desarmador de $3.50 a $1.45). En las facturas de nov–dic, esos productos se
  cobraron en caja a casi el doble. Ahora salen en su propio grupo, **sin
  marcar**, con el costo al lado; «Marcar todo» tampoco los marca. Un producto
  nuevo con ese precio entra **sin precio** (de baja) hasta que le pongas el
  suyo. Puede ser parte de lo que «distorsionaba» precios.
- **Tildes rotas de FelTec.** El reporte trae la categoría «ACCESORIOS DE
  TELÃ©FONOS» (y «MARIPÃƒÂ“SA»), y así llegaba al catálogo. Ahora se arreglan
  al leer el archivo, en el panel y en el tablero; un texto normal no se toca.
- **El tablero, probado con los archivos reales (15 nov – 16 dic):** 2,221 JSON,
  2,158 ventas, 61 anulaciones; cuadra al centavo con el Excel de ventas
  ($175,059.51). El vendedor viene en el **apéndice** de cada factura (9
  vendedores, ninguna sin vendedor). En la lista de documentos fuera de las
  ventas, las compras tipo 14 ahora muestran su total (antes salía $0.00).
- **Altas desde el Excel:** el aviso dice cuántas quedaron sin precio (de baja) y
  dónde buscarlas.
- **Fotos:** se retiró «recuperar fotos varadas» (volvía a subir fotos viejas a
  productos que ya eran otros). Cada foto guarda con qué producto se subió, y
  *Reparar productos cruzados* lo usa para encontrar sola las que quedaron mal.
- **El Excel de FelTec se carga en un solo lugar:** Análisis de inventario. El
  botón de Viñetas lleva ahí (antes cargaba el C. VENTA como precio sin revisar).
- **Panel de empleados agrupado por proceso**, con una guía de qué archivo va
  dónde. Las pantallas viejas siguen abriendo, con un aviso de a dónde ir.
- **Sin librerías de servidores ajenos**, y el catálogo del cliente ya no baja la
  de Excel (~250 KB menos por visita).

### 🛠 Productos con la foto o el precio de otro (urgente, octubre)

- **Qué se vio:** en el catálogo, «CARETA P/SOLDAR EMTOP» con la foto y el
  precio de una llave de paso, «CINTA METRICA 5M» a US$35.85 con la foto de
  una ducha, etc. Explicación y arreglo en la sección **Productos cruzados**.
- **Ya no puede volver a pasar:** el reporte de FelTec ya no le cambia el
  nombre a un producto si trae otro completamente distinto con el mismo
  ITEM (lo aparta y avisa), y lo que se crea en el panel lleva un ITEM
  provisional `M-…` que nunca choca con los números de FelTec.
- **Nueva pantalla «Reparar productos cruzados»** (en el panel de empleados).
- **Respaldos:** el sitio guarda las últimas 8 bases (antes tiraba la
  anterior al guardar una nueva), cada equipo guarda copia antes de cada
  carga, y antes de reparar se descarga un archivo con todo.
- **Arreglado también:** después de Guardar, el catálogo podía seguir
  recibiendo trozos de la base anterior guardados en caché hasta 24 horas.

### Tablero de ventas y pedidos (nuevo, octubre)

- **Dos páginas nuevas**: `/empleados/tablero/` (pedidos, para todos) y
  `/gerencia/tablero/` (todo, solo rol `admin`). Están en el panel de empleados
  como *Tablero de pedidos* y *Tablero de gerencia* (esta última solo le aparece
  a quien es admin). Detalle en la sección **Tablero de ventas y pedidos**.
- **Los datos de ventas nunca se suben**: se arrastran los archivos de FelTec y
  el navegador los lee ahí mismo. No usa Guardar ni gasta créditos al trabajar.

### Lo último (octubre)

- **El catálogo abre al instante para quien ya lo visitó.** Si el teléfono del
  cliente ya tiene el catálogo de una visita anterior, se enseña enseguida, sin
  pantalla de carga; lo nuevo del sitio (precios, fotos) llega después y se
  repinta solo, **también en la ficha que ya esté abierta**. Los enlaces
  `catalogo.html?item=…` (los del carrusel de la portada) abren la ficha al
  momento; si el producto es nuevo y el teléfono aún no lo tenía, se abre en
  cuanto llega. `?q=…` busca, y si un `?item=` no existe, se usa la búsqueda.
- **Marcas: el aviso dice la verdad.** Al crear una marca, subir un logo o
  cambiar la franja, si el sitio no lo recibió (sin internet) el aviso lo dice
  en rojo —*«el cliente todavía no lo ve: pulsa Guardar»*— y la barra de arriba
  lo cuenta en el momento, sin esperar.
- **Confirmaciones antes de borrar**: *Quitar logo* (se borra del sitio), *Quitar
  de la franja* (avisa que también se borra el logo subido) y *Sacar del grupo*
  de medidas. Si guardar una medida falla, se avisa; y si al cambiarla las
  medidas se reordenan, la tabla se repinta en el orden que verá el cliente.
- **La base completa se baja una sola vez**, aunque el aviso automático, el
  botón *Completar ahora* y Guardar la pidan casi juntos, o mientras la pantalla
  todavía está arrancando (antes podía bajar el archivo de 3 MB dos veces).
- **Carrusel**: el orden de lo más visto se rehace cada 15 minutos (antes cada
  5): cada vez lee el catálogo entero, y hacerlo más seguido gastaba créditos
  sin que se notara.
- **Arreglado: Guardar podía quedarse en «Guardando…» para siempre** si se
  pulsaba justo después de cambiar algo (menos de un cuarto de segundo, por
  ejemplo escribir un precio y hacer clic en Guardar enseguida). Ahora manda
  ese cambio y termina; el informe también lo cuenta.

### Segunda tanda de septiembre

- **La barra de Guardar ya no tapa nada.** Va arriba, en su sitio, sin quedarse
  pegada. Si bajas por la página y queda algo pendiente, aparece un botón
  pequeño abajo a la derecha: *«Guardar · N pendientes»*.
- **«Base a medias», explicado y arreglado.** Salía cuando en ese navegador se
  había abierto antes el **catálogo de clientes**: el equipo se quedaba con la
  lista del cliente (6.300 productos, sin los dados de baja) en vez de la
  completa (11.200). No hay que entrar a ningún otro lado: ahora el panel la
  completa solo al abrirse, y si el aviso sigue, en la misma barra hay un botón
  **«Completar ahora»**. Antes se quedaba así para siempre si el sitio no tenía
  la base guardada.
- **Categoría y marca se eligen de una lista** (en la ficha y al crear un
  producto), con la opción **«＋ Agregar … nueva»** al final. Así no salen
  «HERRAMIENTAS» y «HERRAMIENTA» como dos categorías distintas.
- **Marcas del catálogo** (Productos → *Marcas del catálogo*): la franja de
  logos de arriba del catálogo del cliente ya no es fija. Se agregan marcas,
  con logo o sin él (sin logo sale **su nombre**), se ordenan y se quitan. Una
  marca nueva creada en la ficha de un producto entra sola a la franja.
- **Productos por medida.** En la ficha del producto, *«Otras medidas del mismo
  producto»*: la ficha sugiere los que se le parecen (el hierro de 1/4, 3/8,
  1/2…) y con un toque se agrupan; a cada uno se le pone la medida que verá el
  cliente. En el catálogo salen en **una sola tarjeta** con botones de medida
  (ordenados de menor a mayor): al elegir una, la tarjeta cambia a ese producto
  —foto, precio, existencia— y se agrega a la cotización ese. En la ficha
  también se cambia de medida.
- **El carrusel de la portada ahora se mueve.** Antes, sin visitas todavía,
  enseñaba el archivo viejo de siempre. Ahora: primero lo más visto; mientras
  haya pocas visitas se completa con destacados, ofertas y productos con foto,
  **y ese relleno cambia cada día**. Agregar un producto a la cotización cuenta
  como tres visitas. En Productos → *Lo que más miran los clientes* ves la
  lista con cuántas visitas tiene cada uno. Funciona también aunque el sitio no
  tenga la base guardada.
- **Enter en el buscador del catálogo** busca, cierra la lista de sugerencias y
  baja el teclado del teléfono.
- **Las «x» de cerrar y quitar** van dibujadas y centradas en cualquier
  teléfono; y el borde naranja de las tarjetas del carrusel ya no se corta al
  pasar el cursor.
- **Pantalla de carga**: si una página tarda, en el centro se va levantando un
  muro de bloques con frases como *«Construyendo algo para ti…»* u *«Ordenando
  la bodega…»*. Si carga rápido, ni se ve. Nunca se queda más de 25 segundos.
- Arreglado: en la ficha, **«Agregar una presentación»** y **«Armar un combo»**
  no respondían al clic.

### Primera tanda de septiembre

**Un solo botón: Guardar.** Arriba de cada pantalla interna (panel, cargar
archivos, administrar productos, fotos e historial, viñetas) hay una barra fija
con **un solo botón, Guardar**. La barra dice la verdad: en verde, *«Todo
guardado. Lo que ves aquí es lo que ve el cliente»*; en amarillo, *«El cliente
todavía no ve todo»* y **qué falta** (una carga del Excel, fotos que solo están
en este equipo, cambios hechos sin internet…). Guardar lo deja todo al día y de
paso trae lo que hicieron los demás. Si intentas cerrar con algo pendiente, el
navegador pregunta. Los botones viejos de «Publicar» y «Traer cambios» ya no
están; la descarga de archivos queda como salida de emergencia.

**Por qué había productos que solo se veían con la sesión abierta.** En el
navegador de un empleado el catálogo comparte la base del panel, que lo tiene
todo; el del cliente no. Tres cosas se quedaban por el camino:
1. Un producto que **volvía** al catálogo (se le ponía precio, o se daba de alta
   a mano) viajaba solo como «activo: sí». El cliente no lo tenía, no sabía ni
   cómo se llamaba, y lo descartaba. Ahora viaja con su ficha pública entera.
2. **Lo cargado del Excel**, las **fotos que no terminaban de subir** y los
   **cambios hechos sin internet** se quedaban en el equipo sin que nada lo
   dijera. Ahora la barra lo cuenta y Guardar lo manda.
3. **Cargar el Excel borraba datos**: cada producto se reescribía con cuatro
   datos del reporte y perdía marca, costo, especificaciones, presentaciones,
   ofertas y **las bajas** (lo dado de baja volvía a aparecer). Al guardar la
   base, se perdía para todos. Ahora se conserva todo y lo corregido a mano en
   la ficha manda sobre el reporte.

**Generador de pedidos:** «Marcar todo» / «Desmarcar todo», una casilla por grupo,
y una pantalla para **revisar el pedido antes de imprimirlo** (ver *Armar el
pedido de verdad*).

**Ficha del producto en el catálogo del cliente:** al tocar un producto se abre
su ficha con **hasta 3 fotos** para verlas de cerca, especificaciones, formas de
venta, los combos debajo y un carrusel de sugeridos (ver *Catálogo*).

**El carrusel de la portada enseña lo más visto** del catálogo en los últimos 30
días (ver *Showcase del inicio*).

### Antes de eso

**Lo primero, porque cambia el día a día: se acabó descargar archivos y volver
a subir el sitio.** Cuando Carlos corrige un precio en su teléfono, o pone una
oferta, o da de baja algo, el cambio sale al momento y lo ven los demás equipos
y el cliente en el catálogo. Y **la carga del Excel mensual tampoco necesita ya
publicar**: se pulsa *Guardar en el sitio* y listo. Los `.json` publicados
quedan de respaldo, por si el sitio no respondiera. Está explicado en **Cómo se
comparten los cambios**, más abajo.

Y otras seis, de la más importante a la menos.

**1. Los costos de compra ya no se publican.** El sitio es estático: *todo*
archivo que se sube es público, aunque solo lo lea el panel. La versión anterior
publicaba el costo de 11.182 productos junto al precio de venta — con esos dos
números cualquiera saca tu margen. Ahora el costo vive solo en el navegador de
cada equipo y entra por el Excel de conteo. **Efecto para ti:** si abres el panel
en una computadora nueva, los costos no estarán hasta que cargues la hoja de
conteo. El análisis de inventario los necesita, así que cárgala primero.

**2. La portada ya no depende de un servidor ajeno.** Se dibujaba con React
traído de `unpkg.com`, y mientras esperaba escondía todo. Si ese servidor iba
lento o estaba caído, el cliente veía una **página en blanco**: ni el teléfono,
ni el WhatsApp, ni el catálogo. Ahora React viaja dentro del sitio (son los
mismos archivos, con la misma firma de seguridad). Y por si acaso, si aun así no
se dibujara nada, a los 6 segundos aparece una pantalla de respaldo con el
nombre de la ferretería y tres botones: catálogo, WhatsApp y llamar.

**3. El catálogo pesa la tercera parte.** El cliente bajaba 3,2 MB para ver
6.316 productos, porque el archivo traía también los 4.951 dados de baja y
campos internos. Ahora baja `catalogo-data.json`: **1 MB** (0,18 MB comprimido).
En datos móviles esa es la diferencia entre esperar y cerrar la página.

**4. Las promociones ya se ven.** Estaban programadas pero no salían en ningún
lado. Ahora, al poner una oferta desde *Administrar productos*, el catálogo
muestra el precio de antes tachado y una etiqueta amarilla con el descuento, y
la viñeta de precio sale ya con el precio anterior y el porcentaje puestos.

**5. Las fotos del sitio pesan la cuarta parte.** De 7,59 MB a 2,04 MB, sin que
se note en pantalla.

**6. Una sola copia del motor.** La página de viñetas llevaba dentro su propia
copia del motor de inventario, y se había quedado atrás. Como las dos copias
usan la misma base del navegador, cargar un Excel desde las viñetas **borraba
los precios corregidos a mano**. Ahora todas las páginas usan el mismo
`inventario.js`.

Y dos arreglos pequeños: en el teléfono el encabezado del catálogo ya no empuja
la página a lo ancho, y la etiqueta de oferta dejó de taparse con el «EN STOCK».

---

## 1) Catálogo showcase + cotización por WhatsApp (clientes)

`catalogo.html` — página pública, enlazada desde el menú "Catálogo" y desde un
botón grande en el home.

- **Showcase**: tarjetas con **foto**, nombre, categoría, **precio**, unidad y
  estado (*En stock* / *Consultar*). Los **destacados** y los que tienen foto
  aparecen primero.
- **Búsqueda** y **filtros** por categoría, "solo con existencia" y "solo con foto".
- El cliente pulsa **Agregar** en cada producto y ajusta cantidades en el panel
  **Mi cotización** (se guarda aunque cierre la página).
- Al pulsar **Enviar por WhatsApp** se abre WhatsApp (al **7493-9560**) con el
  pedido ya redactado:

```
*SOLICITUD DE COTIZACIÓN*
Ferretería San José

*Cliente:* Juan Pérez
*Teléfono:* 7777-8888

*Productos solicitados:*
1. CEMENTO GRIS FORTALEZA 42.5KG
    2 Unidad × US$9.00 = US$18.00
2. CEMENTO REGIONAL 42.5KG
    1 Unidad × US$9.45 = US$9.45

*Total estimado:* US$27.45
```

> Para cambiar el número de WhatsApp: en `catalogo.html`, busca `var WA =`.

### La ficha de cada producto

Al tocar la **foto o el nombre** de un producto se abre su **ficha**:

- **Las fotos de cerca** (hasta 3): en la computadora, al pasar el ratón la foto
  se agranda donde apuntas; al tocarla se abre **a pantalla completa**, donde se
  acerca con otro toque y se pasa de foto con las flechas o deslizando el dedo.
- Nombre, marca, código, si hay existencia, **precio** (con la oferta si la
  tiene) y las **formas de venta** (quintal, tarima…) con lo que se ahorra.
- Cantidad y **Agregar a mi cotización**, y un enlace para **preguntar por ese
  producto por WhatsApp** (el mensaje lleva el enlace a la ficha).
- Las **especificaciones** completas, tal como se escribieron en la ficha del
  panel.
- Debajo, las **ofertas con este producto**: sus combos con las fotos de lo que
  lleva, el precio del combo y lo que se ahorra. **«Agregar el combo»** lo pone
  en la cotización **a precio de combo**, como una sola línea.
- Y debajo, **«También te puede interesar»**, en el mismo formato del carrusel
  de la portada: primero **el mismo producto de otras marcas** (los grupos de
  «es lo mismo» del panel), luego lo que va en sus combos, y después lo más
  parecido de su categoría (primero lo que tiene foto y existencia).

La dirección cambia a `catalogo.html?item=…`: **se puede compartir**, y el botón
«atrás» del teléfono cierra la ficha. Las sugerencias del buscador también
abren la ficha directamente.

> Para poder sugerir «otra marca», los grupos de productos que son lo mismo
> ahora **se leen sin clave** (son solo listas de ITEM). Escribirlos sigue
> pidiendo clave. La tabla de proveedores sigue siendo privada.

---

## 2) Panel interno de empleados

Entra por **“Acceso interno · empleados”** (pie del sitio) → `interno.html`.

La pantalla de entrada tiene **dos pasos**:

1. **Tu nombre de usuario** — se escribe (Diego, Carlos o Mario). **La pantalla
   no muestra ninguna lista**: quien no trabaje aquí no sabe qué nombres existen.
   Da igual mayúsculas, acentos o espacios de más.
2. **Tu clave** — solo sirve la clave **de ese nombre**. Si escribes “Carlos” y
   pones la clave de Diego, no entra.

Si fallas, el mensaje es siempre el mismo (*“Nombre o clave incorrectos”*), sin
decir si lo que estaba mal era el nombre o la clave. A los **5 intentos fallidos**
el equipo queda frenado un minuto, y cada tanda espera más que la anterior.

Se pide una sola vez por sesión y el nombre queda registrado en el historial de
cambios. En el panel, arriba a la derecha, dice **quién está trabajando** y hay
un botón **Salir** para cambiar de persona.

| Usuario | Clave | Rol |
|---|---|---|
| Diego | `4729` | admin |
| Carlos | `1102` | empleado |
| Mario | `2203` | empleado |

> **Para cambiar un nombre o una clave:** abre `usuarios.js`, edita la línea que
> corresponda y vuelve a subir el sitio. Cada empleado debe tener una clave
> distinta; no las compartan entre ellos (el historial se llena con ese nombre).
> `FSJ_CLAVE` de Netlify es **otra cosa** —la clave para subir fotos— y conviene
> que sea distinta de todas estas: ver **Seguridad**.

### Inventario y catálogo (`inventario-admin.html`)

**Pestaña “Productos y fotos”**
- Busca por nombre, ITEM o código de barras.
- **Cambia el precio** en la casilla: se aplica **al instante** y **el catálogo
  lo muestra de inmediato** (sin cargar ningún archivo).
- **Sube la foto** del producto pulsando el recuadro de la imagen. Se reduce y
  comprime sola para que el sitio siga rápido.
- Marca **★ destacado** para que salga primero en el catálogo.
- Tu nombre sale solo (el que elegiste al entrar) y queda registrado en el
  historial de cada cambio de precio.
- **Solo sin precio** (casilla de filtro): lista los productos que tienen
  existencia pero **les falta el precio**. Son los que el catálogo muestra como
  *“Consultar precio”*. Las fichas sin precio salen **marcadas en amarillo** con
  el aviso, para que no se te pasen.

**Pestaña “Historial de precios”**
- Tabla con fecha, producto, precio anterior → nuevo, **% de variación**,
  origen (catálogo / viñetas / archivo) y empleado.
- Filtro por producto y **descarga en CSV**.

**Pestaña “Actualizar inventario”**
- Eliges el Excel nuevo y el sitio **compara antes de aplicar nada**:
  - **Cambios de precio** — lista con precio actual vs. precio del archivo y la
    variación. **Marca cuáles aplicar** (todos / ninguno / uno por uno).
  - **Productos nuevos** — los que no están en el sistema; también los eliges.
  - **Ya no aparecen en el archivo** — solo se quitan si tú lo marcas.
  - Existencias, nombres y categorías se actualizan siempre.
  - Los **códigos de barras** y las **fotos** que ya asignaste se conservan.

### Administrar productos (pestaña nueva)

Aquí se hace el mantenimiento del inventario: cargar la hoja de conteo, agregar
productos a mano y dar de baja o reactivar.

**Hoja de conteo (códigos de barra).** Es la que sale del sistema con las
columnas *CÓDIGO, PRODUCTO, COSTO, STOCK*. No trae el ITEM, así que se cruza por
el nombre: el conteo escribe el mismo nombre del reporte **más la marca entre
paréntesis**. Con eso casan **11,143 de 11,265 productos (98.9%)**. Antes de
guardar nada te muestra cuántos casaron, cuántos no están en el inventario y
cuántos son dudosos, con un **CSV de los que no casaron** para revisarlos.

- Al aplicarla, cada producto recibe su **código de barras**, su **costo** y su
  **marca**. Desde entonces el lector de códigos funciona en las viñetas y en la
  búsqueda del panel.
- Los **dudosos** (varios productos con el mismo nombre) no se tocan a propósito:
  asignarles un código al azar sería peor. Se les pone a mano.

**Agregar un producto.** Para lo que no viene en ningún archivo. El ITEM se
asigna solo. Si escaneas un código que ya tiene otro producto, avisa en vez de
duplicarlo.

**Dar de baja / reactivar.** En *Productos y fotos*, cada ficha tiene el botón
**dar de baja**. Eso **no borra nada**: el producto sale del catálogo y de las
viñetas, pero conserva su **foto, su código y su historial de precios**, y se
reactiva cuando quieras desde la lista de esta pestaña.

> **Lo que nunca se pierde al cargar un archivo.** Ni el reporte ni la hoja de
> conteo pisan lo que se hizo a mano: si un empleado corrigió un precio después
> de la última carga, ese precio **gana** sobre el del archivo. Lo mismo con los
> códigos de barra asignados, los destacados, las fotos y las bajas. Al terminar
> te dice cuántos precios se conservaron.

---

**Pestaña “Publicar al sitio”**
- Descarga `inventario-data.json` (datos), `imagenes-data.json` (fotos) y
  `showcase-data.json` (los 15 del inicio).
- Súbelos a la raíz del sitio, reemplazando los anteriores, y vuelve a desplegar:
  **todos los equipos y los clientes** verán esos precios y fotos.

---

## Análisis de inventario: todo el inventario en una pantalla

`panel-inventario.html` — la primera tarjeta del panel, y la única que hace
falta a diario. Antes el trabajo estaba repartido en cuatro ventanas y había que
ir y volver, buscando el mismo producto en cada una; ahora **todo el inventario
se trabaja aquí**: cargar el archivo, ver los números, revisar errores, decidir
compras, ajustar precios, fotos, historial, ofertas, bajas y altas, y guardar.

**Arriba, cómo está el inventario**: cuántos productos, cuántos con precio,
cuántos con existencia esperando precio, cuántos dados de baja y cuántos
cambios quedan sin publicar. Sin cargar nada.

**Paso 1 · Cargar.** Sueltas el archivo. Reconoce solo si es el reporte de
FelTec (trae ITEM y C. VENTA) o un listado / la hoja de conteo (trae código de
barras). Nada se aplica todavía.

### Primero: ¿qué vas a hacer?

Arriba hay cuatro puertas y se entra por una. Lo demás se esconde, porque
estorba más de lo que ayuda cuando ya sabes a qué viniste. El tablero recuerda
la última que usaste.

| Puerta | Para qué |
|---|---|
| **Actualizar con un archivo** | Cargar el Excel, elegir qué cambios entran, aplicarlos y guardar |
| **Analizar el reporte** | Los números del negocio y los errores, con buscador por producto |
| **Qué comprar** | El sugerido según movimiento, y lo parado con su oferta |
| **Productos** | Precio, código, foto, historial, ofertas, bajas y altas |

**El archivo se lee UNA vez y sirve para las tres primeras.** Cargas el reporte
en «Actualizar», te pasas a «Revisar errores» y ya están ahí; te pasas a «Qué
comprar» y también. Nadie sube el mismo archivo tres veces.

**Buscador en los errores.** Escribes un producto y todas las listas se filtran
a la vez; cada error dice cuántos de los suyos coinciden, así ves de un vistazo
en cuáles está metido. Si no aparece en ninguno, lo dice: *«no aparece en
ningún error, si está en el reporte está limpio»*. Está tanto en el tablero como
en la pantalla de análisis completa.

**Paso 2 · Revisar y elegir — aquí está el buscador.** Escribes «cemento» y de
los 453 cambios te quedan los 18 que te interesan. Tres cosas que importan:

- **Lo que marcas no se pierde al buscar.** La selección no vive en las
  casillas de la tabla, vive aparte; el buscador solo cambia lo que se ve.
- **«Marcar los que se ven» alcanza a todos los que coinciden**, no solo a los
  que caben en pantalla. Si la búsqueda encuentra 300 y solo se pintan 200, el
  botón marca los 300.
- **Buscas por varias palabras y en cualquier orden**, sin acentos: «blanco
  cemento» encuentra «CEMENTO BLANCO CEMEX».

Cada grupo lleva su cuenta de marcados, y abajo el total. Si no hay nada
marcado, el botón de aplicar está apagado. Y **«Marcar todo» nunca marca las
bajas**: dar de baja en masa por un archivo raro es el error caro de esta
pantalla.

Si el archivo no cambia nada —lo normal si ya lo aplicaste— lo dice, en vez de
dejarte una pantalla en blanco.

**Paso 3 · Ajustar.** Buscas o escaneas un producto y corriges el precio y el
código ahí mismo, en la tabla. También das de baja, lo regresas, o pones una
oferta sin salir de la pantalla. Hay filtros rápidos: *con existencia y sin
precio*, *dados de baja*, *en oferta*. Todo se comparte con los demás equipos
al instante.

**El botón «Ficha» abre el producto debajo de su propia fila**: la foto (subirla,
cambiarla, quitarla), el historial de precio con quién lo tocó y cuándo, y la
casilla de destacado para la portada. Eso eran dos ventanas más; ahora no se
pierde ni la búsqueda ni el sitio en la lista. La ficha **no se cierra sola**
aunque llegue un cambio de otro equipo mientras la tienes abierta.

Los productos con foto llevan una etiqueta **FOTO** en la lista, para ver de un
vistazo a cuáles les falta.

**Crear un producto que no viene en ningún archivo** está al final del paso 3,
plegado. Se le pone nombre y precio y queda igual que los demás: entra al
catálogo si tiene precio.

> **Hay un solo botón de guardar: el de la barra de arriba.** Lo que cambias
> en una casilla sale al salir de ella (o con Enter); la barra dice si al
> cliente todavía le falta algo y **Guardar** lo manda todo —también el
> inventario entero después del Excel— y trae lo de los demás. La ficha del
> producto lleva su **«Guardar ficha»** con un «Guardado ✓» solo para que se
> vea; no hace falta pulsarlo.

**Ya no hay paso 4.** Después del Excel mensual la barra se pone en amarillo
(*«hay una carga del Excel que el sitio todavía no tiene»*) y basta con pulsar
**Guardar**. La descarga de archivos sigue ahí, pero solo aparece si Guardar
falla: es la salida de emergencia.

### Lo que absorbió de las otras ventanas

| Lo que hacías antes en… | Ahora está en |
|---|---|
| Análisis de inventario (los números) | **Analizar el reporte → «Qué dice el reporte»** |
| Análisis de inventario (lo congelado) | **Qué comprar → «Parado · ofertas sugeridas»** |
| Fotos e historial | **Productos → botón «Ficha»** |
| Administrar productos (crear uno nuevo) | **Productos → «Crear un producto…»** |
| Cargar archivos | **Actualizar con un archivo** |

### La ficha del producto se corrige entera

En **Productos**, al abrir la ficha de cualquier artículo se puede corregir
**nombre, código, categoría, unidad, marca** y un campo nuevo,
**especificaciones**, que no viene del reporte: es donde van las medidas, el
material o para qué sirve.

> **La corrección aguanta.** Cada producto apunta qué campos se tocaron a mano
> y la siguiente carga del reporte los respeta — si no, el reporte volvería a
> poner el nombre mal cada mes. Eso lo ven todos los equipos.

En **Análisis de inventario**, al cargar el reporte siguiente sale la tarjeta
**«Diferencias con lo guardado»**, que separa los cuatro casos: datos distintos
(con *«vale el reporte»* / *«vale la ficha»* para resolver uno a uno), precios
distintos, productos que la ficha no tiene, y productos que el reporte ya no
trae —avisando de los que tienen existencia guardada, porque cargar el archivo
los dejaría en cero—. No cambia nada por su cuenta.

### Lo que la ficha le cuenta al cliente

Tres cosas se configuran en la **ficha del producto** (panel de empleados) y
salen en el **catálogo del cliente**, sin publicar archivos:

**Especificaciones.** Lo que el nombre no dice: medidas, material, para qué
sirve. Sale bajo el nombre en la tarjeta del catálogo.

**Se vende por volumen.** El hierro corrugado de 3/8 se vende por varilla y por
quintal, y el quintal son 14 varillas. En la ficha se dice cómo se llama la
presentación, cuántas unidades lleva y cuánto cuesta entera; el catálogo la
enseña junto al precio por unidad y calcula **cuánto se ahorra** llevándola.
El precio suelto no se toca.

**Combos.** Un soldador y su careta se venden por separado, pero quien compra
uno casi siempre necesita el otro. Desde la ficha se arma el combo —con qué va
y a cuánto— y la tarjeta de cada producto ofrece llevarlo, diciendo lo que se
ahorra frente a comprarlo suelto.

> **Los combos los lee el catálogo sin clave**, porque son una oferta y el
> cliente tiene que poder verlos. Es la única sección compartida que se lee sin
> clave, y no lleva costos ni nombres de empleados dentro.

### Varios proveedores, y productos que son lo mismo

En **Qué comprar → Quién le vende cada marca** ahora se escriben **varios**,
separados por coma. El primero es el de cabecera, y al armar el pedido se elige
producto por producto a cuál se le compra esta vez — eso no se guarda en la
tabla, porque la mejor oferta cambia de un pedido a otro. También se le pueden
poner proveedores **a un producto concreto**, y mandan sobre los de su marca.

En **Productos que son lo mismo** se agrupan los artículos que son el mismo
aunque se llamen distinto (la llave para chorro de media la traiga VALCOBRE,
GATO o DUCAS). El pedido los mira **juntos**: si de uno quedan dos y del otro
veinte, no hace falta pedir. Vienen **87 grupos sembrados de fábrica**, sacados
del inventario por parecido de nombre; son un punto de partida para corregir a
mano, no la verdad.

### Armar el pedido de verdad

El sugerido dice qué pedir; ahora se convierte en **un pedido que se manda**.

**Marcar.** «Marcar todo» y «Desmarcar todo» arriba (con una búsqueda puesta,
el botón dice *«Marcar los N que se ven»*), y en cada grupo una casilla en la
cabecera de la tabla que marca **el grupo entero** —también lo que no cabe en
las 60 filas que se enseñan—. Cada grupo dice cuántos lleva marcados.

**Revisar el pedido →** abre la hoja **tal como va a salir**, y ahí se trabaja:
- **Cantidades**: escribes encima; se ve cuánto sugería el sistema. En **cero**,
  la línea queda marcada «no va» y no se imprime. Con la **✕** se quita.
- **Agregar** productos que el sugerido no vio: buscador por nombre, ITEM o
  código. Y **«Algo que no está en el inventario»** para lo nuevo que te ofrece
  el vendedor.
- **Indicaciones** que salen arriba en cada hoja (*«pedir precio antes de
  confirmar», «entregar en el local 2»*).
- **Una hoja por** proveedor, marca, categoría, o todo en una. Partido por
  proveedor, cada línea se puede pasar a otro; y el campo **Para** de cada hoja
  se corrige a mano.
- **Dos tipos de hoja**: *para el encargado de compras* (con lo que hay, lo que
  salió, el costo y firmas de Revisó / Autorizó) o *para el vendedor* (solo qué
  y cuánto: **sin costos ni existencias**, se puede mandar tal cual).

**Imprimir o guardar PDF** saca solo las hojas, limpias, una por página (en la
ventana de imprimir elige *Guardar como PDF*). Cada hoja tiene además
**Imprimir solo esta hoja**, **CSV de esta hoja** y **Copiar para mandar**: un
texto listo para pegar en WhatsApp o en un correo, que **nunca lleva costos**.

El pedido a medio revisar **se guarda en el equipo**: si cierras y vuelves, sigue
ahí. «Vaciar el pedido» lo borra.

**Se parte por categoría, por marca o por proveedor.** Lo de proveedor tiene
truco: el reporte de FelTec **no trae esa columna** —trae ITEM, producto,
categoría, existencias y precios, nada más—. Así que se arma aquí: en *«Quién le
vende cada marca»* le pones a cada marca quién se la vende, y con eso el pedido
se parte por proveedor. Se escribe una vez y queda; lo que no tenga proveedor
asignado cae en un grupo aparte, bien visible, para que no se pase por alto.

**Esa tabla la ven todos los equipos.** No es de cada quien, es de la
ferretería: si Diego le pone proveedor a TRUPER, Carlos lo ve al entrar. Vive en
el sitio, y cada equipo guarda una copia para poder trabajar aunque se caiga el
internet — lo que asignes sin conexión queda apuntado y sale solo al actualizar.
Arriba del todo dice si está compartida o si de momento se quedó en tu equipo.

Se manda **solo lo que cambiaste**, no la tabla entera, para que dos personas
asignando marcas distintas al mismo tiempo no se borren una a la otra.

> A quién le compramos es información del negocio: para leer esa tabla **hace
> falta la clave**, igual que para escribirla. El catálogo del cliente no la
> toca.
>
> «Descargar una copia» te la baja como archivo, y «Cargar de un archivo»
> **reemplaza la de todos** — eso sí es a propósito, para cuando la armes
> aparte en una hoja de cálculo.

**«Parado · ofertas sugeridas»** es lo que más rinde: lista lo que lleva meses
sin moverse con el dinero que tiene quieto, lo marcas —con buscador, y «marcar
los que se ven» alcanza a todos los que coinciden— y **pones todas las ofertas
de una sola vez**. La sugerida regala la mitad del margen, con tope del 40%, y
nunca baja del costo. Solo deja marcar lo que de verdad se puede aplicar: si a
un producto le falta el costo, o el precio del archivo no es un precio de venta
de verdad, no trae sugerencia y lo dice.

Las cuatro pantallas viejas siguen funcionando y están enlazadas abajo, plegadas
en **«Pantallas viejas»**, tanto aquí como en el panel interno. Nada se perdió;
lo que cambió es que ya no hace falta entrar en ellas.

---

## Las viñetas se acuerdan de lo que ya imprimiste (nuevo)

El problema nunca fue imprimir, era **saber a qué le falta etiqueta**. Un
producto puede estar en la góndola con un precio viejo pegado y no se descubre
hasta que un cliente reclama en caja.

Ahora, al imprimir (o exportar a PDF/PNG), el sistema **apunta con qué precio
salió cada etiqueta**. Con eso sabe dos cosas:

- **«Sin etiqueta»** (ámbar): a ese producto nunca se le imprimió una.
- **«Precio cambió»** (rojo): la etiqueta pegada dice un precio y hoy vale otro.
  Esta es la grave: en la góndola dice una cosa y en caja se cobra otra.

En *Viñetas de precio* hay una sección **«Qué le falta etiqueta»** con las dos
listas, buscador y un filtro para ver solo las desfasadas. Marcas y pulsas
**«Agregar los marcados a la hoja»**: se llenan solos, se imprimen, y salen de
la lista. En la tabla de productos, cada fila que venga del inventario lleva su
aviso al lado del nombre.

Se comparte entre equipos igual que los precios: si Carlos imprimió la etiqueta
de un producto, a Diego ya no le aparece pendiente. Solo cuenta lo que viene del
inventario — un producto escrito a mano no tiene ITEM al que colgarle nada.

---

## Modo escáner: pasar productos como en la caja

Para etiquetar la tienda entera sin volver a la computadora por cada producto.
Se abre desde el **panel de empleados → «Escanear viñetas»**, o dentro de
*Viñetas de precio* con el botón **«Modo escáner»**.

1. Pulsa **«Probar sonido»** y sube el volumen: el pitido es lo que avisa.
2. Pasa el lector producto a producto. Cada uno entra solo a la hoja, en el
   orden en que se pasó.
3. Pulsa **«Terminar y ver la hoja»** e imprime. **Imprimir**, **PDF** y **PNG** están
   en la barra de arriba, que se queda a la vista al bajar.

| Sonido | Qué pasó |
|---|---|
| Un pitido | Entró a la hoja |
| Dos pitidos | Ya estaba: ahora lleva una copia más |
| Tres pitidos | No tiene precio, o dos productos tienen ese código. No entró |
| Uno grave y largo | El código no está en el inventario. No entró |

- Lo que no entró queda en **«Por revisar del escáner»**, debajo de la tabla,
  aunque se recargue la página. Un producto sin precio no entra porque la viñeta
  saldría en US$0.00.
- Si el gatillo lee dos veces en menos de un segundo, cuenta una sola.
- Si arriba dice **«No está escuchando»**, hay que hacer clic en esa pantalla:
  otra ventana se puso delante y el lector está escribiendo allá.
- Mientras está abierto, la pantalla no se apaga sola y nada de lo que mande el
  lector puede caer en la casilla de un precio.
- Funciona con lectores que mandan Enter, Tab o nada al final, y reconoce el
  mismo código con o sin el cero de delante (UPC de 12 y EAN de 13).
- La hoja **no se vacía al imprimir**. Antes de la tanda siguiente, pulsa
  «Vaciar la hoja y empezar otra».

En las casillas normales de la página también entra solo: al escanear en el
buscador ya no hay que elegir el producto en la lista.

---

## Sugerido de compras (nuevo)

Está dentro de **Análisis de inventario**, debajo del resumen. No usa cantidades
mínimas: una mínima fija pide lo mismo del que vuela que del que lleva un año
parado. Usa el **movimiento** que trae el propio reporte.

La cuenta, sin misterio:

```
salida al día     = SALIDA del periodo ÷ días del periodo
días que aguanta  = EXISTENCIA ÷ salida al día
a pedir           = salida al día × días de cobertura − EXISTENCIA
```

Los días del periodo salen solos del nombre del archivo de FelTec (que los lleva
pegados al final); si no, se escriben a mano. La cobertura la eliges tú: 30 días
por defecto.

El pedido se agrupa **por categoría o por marca**, y cada grupo dice cuántos
productos, cuántas unidades y cuánto cuesta. Se descarga en CSV.

> **La marca sale del nombre del producto**, porque el reporte no trae columna de
> marca. Muchos artículos (placas, abrazaderas, clavos) no la llevan escrita y
> caen en «(sin marca)». Para un pedido completo, agrupa por categoría.

Dos avisos que la pantalla te repite, porque importan:

- **SALIDA es todo lo que salió**, no solo lo vendido. Un traslado a la otra
  sucursal o un ajuste también cuentan.
- **Un mes no sabe de temporada.** Contrástalo con los informes anteriores antes
  de una compra grande.

### Inventario congelado y promociones

Debajo, lo contrario: productos **con existencia y cero salidas** en el periodo.
Es dinero parado. El descuento sugerido regala la **mitad del margen**, con tope
del 40%, y **nunca baja del costo**.

Cuando no hay con qué calcularlo, no se inventa un número — se dice cuál es el
caso: falta el precio, falta el costo, o **el «precio» del archivo no es un
precio** (FelTec escribe a veces el costo+IVA o el doble del costo; en el reporte
de agosto eso pasa en 601 productos). Descontar sobre esos sería vender a
pérdida.

Si un solo producto se lleva más del 15% del dinero quieto, la pantalla lo señala:
casi siempre es una existencia o un costo escritos en otra unidad, no mercadería
de verdad.

---

## Conversor del marcador (nuevo)

> **Reconoce solo a la gente nueva.** El marcador nombra a cada quien igual:
> nombre + la inicial de otro de sus nombres o apellidos — «elvins» es ELVIN de
> SORTO, «ronali» es RONAL ISAAC. Si el usuario no estaba en la tabla, se
> adivina y queda asignado; sale en Incidencias por si se equivocó. Solo
> adivina cuando hay **una** respuesta posible: antes de ponerle las horas a
> otra persona, prefiere pedirte que lo asignes.
>
> **Lo que asignes queda guardado.** Antes vivía solo en memoria y al recargar
> volvía a la tabla de fábrica, así que asignar a alguien nuevo no servía de
> nada. Ahora se guarda y **lo ven los demás equipos**, igual que la lista de
> empleados y el orden del cuadro.
>
> **La hora de almuerzo ya se descuenta.** Un día completo trae **cuatro**
> marcas: entra, sale a almorzar, regresa, se retira. Antes se tomaban solo la
> primera y la última, así que la hora de almuerzo se pagaba como trabajada.
>
> Si un día **no trae las cuatro**, no se inventa nada: se cuenta entero, la
> fila lo dice (*«1 sin almuerzo»*), las casillas vacías quedan en ámbar y sale
> en Incidencias explicando qué se hizo. Descontar una hora que nadie marcó
> sería peor que contarla de más.
>
> Cuando hay más de cuatro marcas, el almuerzo es **el hueco más largo del
> medio** — no se supone que sea la segunda marca, porque hay días con marcas
> repetidas.
>
> **El cuadro se acomoda a tu planilla.** Arrastra el nombre de un empleado o
> la cabecera de un día y quedan en ese orden; al mover a alguien se mueven
> **todas sus horas**, no solo el nombre. Ese orden **se guarda en el sitio**:
> a todos los equipos les sale igual, y la exportación —tanto el Excel como el
> bloque para pegar— respeta el mismo orden. La casilla *«Ver las columnas de
> almuerzo»* las esconde si prefieres el cuadro angosto; las horas se calculan
> igual, con el almuerzo descontado.


`conversor-marcador.html` — convierte la exportación del marcador biométrico
(AGL_001.TXT / NGL_001.TXT) en el cuadro semanal de asistencia, listo para pegar
en la planilla, **y en el reporte con el que se pagan los salarios**. Entra con
tu nombre y clave, como las demás pantallas internas.

**La lista de empleados se edita ahí mismo**, en el Administrador: agregar,
renombrar, mover de lugar y quitar. Cada uno lleva además su **ficha de
planilla** —salario semanal, cargo, si es fijo y si es vendedor—, que es lo que
hace falta para calcular el pago. Todo eso se guarda **en el sitio**: lo ven
todos los equipos.

> **El orden importa.** El número de cada empleado es la fila que le toca en el
> cuadro «📅 Asistencia Anual», así que moverlos en la pantalla mueve filas en la
> planilla. Si agregas gente, la pantalla te avisa de que hay que hacerle sitio
> al cuadro: cada semana ocupa 19 filas y los empleados empiezan en la 7.

Cuando cambias el orden o quitas a alguien, el mapeo de usuarios del marcador y
lo apuntado en el reporte se ajustan solos para que nada termine en la fila de
otro.

### El Administrador — todo lo de la planilla en un solo sitio

La pestaña **Administrador** es donde se configura todo. Se puede usar **sin
cargar ningún archivo**: dar de alta a alguien o corregirle el salario no
obliga a bajar el marcador primero. Tiene cuatro apartados.

**Ficha de empleados.** La lista de la planilla, en su orden. De cada uno:
nombre, **usuario del reloj**, **salario semanal**, cargo, si es **fijo** (solo
al fijo se le descuenta ISSS y AFP) y si es vendedor. Se agrega, se quita y se
reordena desde ahí. La casilla del usuario del reloj sale en rojo si está vacía;
con un archivo cargado, avisa en ámbar a quien **no tiene marcas en el archivo**
— esa persona se quedaría sin horas.

**Usuarios del marcador.** Cada usuario que trae el archivo, con la persona que
le toca. Los que salen en rojo **no tienen perfil** y sus horas no se exportan:
**«Crear su perfil»** pide el nombre completo y lo crea con su usuario ya
puesto; **«No es empleado»** lo deja fuera para siempre (se deshace con «Sí es
empleado»). Elegir a la persona en la lista también le apunta el usuario en su
ficha.

**Trabajar solo con el archivo del marcador.**

1. Carga el archivo del reloj (AGL_001.TXT). Cada usuario va a la persona que
   tiene ese **usuario del reloj** en su ficha. No importa qué número le dé el
   reloj ni en qué fila esté en la lista.
2. Si en «Incidencias» o en la pestaña **Administrador** sale **«Usuario sin
   perfil»** (un aviso por usuario, con cuántos días marcó), ve a «Usuarios del
   marcador» y dale **«Crear su perfil»** o **«No es empleado»**.
3. A un perfil nuevo complétale el **salario** en «Ficha de empleados». Si es
   gente nueva, agrégale también sus filas al cuadro «📅 Asistencia Anual».
4. Si alguien cambia de usuario en el reloj (o tiene dos), escríbelo en su
   ficha, separado por coma: `mariod, mario2`. Un usuario no puede ser de dos
   personas: la pantalla no lo deja.

Todo esto se guarda **en el sitio** y lo ven todos los equipos. Las listas que
ya estaban guardadas, sin usuarios, se completan solas la primera vez que se
carga un archivo: cada ficha queda con el usuario que se le reconoció.

**Pagos y descuentos.** Los viajes, el bono, la comisión y los adelantos de la
semana, con el salario con el que se está calculando y lo que queda a pagar al
lado. Es la misma información que el reporte: escribir en cualquiera de los dos
actualiza el otro.

> **Las ventas de cada vendedor.** A quien está marcado como *vendedor* se le
> puede apuntar lo que vendió en la semana. **No entra en el pago** —de momento
> nadie tiene comisión—: está para ir viendo cómo le va a cada uno y decidir
> más adelante a quién y cuándo asignársela. Por eso es experimental y sale
> **apagada del papel**; la casilla *«Sacar las ventas en el papel»*, en el
> reporte, la enciende para todos los equipos. En el recibo va después del
> total y marcada como informativa.

**Planilla anual.** El libro del año — ver abajo.

**Cómo va cada uno.** Estadísticas de todo el archivo: semanas y días con marca,
horas, promedio por día, horas extra, **entrada promedio**, días que llegó tarde,
días sin almuerzo marcado y días sin salida.

### Reporte semanal — lo que hay que pagar

La pestaña **Reporte semanal** hace las mismas cuentas que la hoja
«💼 Planilla Anual»:

| Concepto | Cómo sale |
|---|---|
| Salario base | `días L-V × (salario/5) + días S-D × (salario/5 × 5.5/9)` |
| Horas extra | las que pasan de 9 h de L-V o de 5.5 h de S-D, a **$2.00** |
| ISSS | **3 %** del bruto, **solo si es fijo** |
| AFP | **7.25 %** del bruto, **solo si es fijo** |
| Total a pagar | bruto − (ISSS + AFP + otras deducciones) |

Los **viajes, el bono, la comisión y los adelantos** el marcador no los sabe: se
escriben en el mismo cuadro. Quedan guardados **por semana** y los ven todos los
equipos, así que quien apunta el viaje y quien imprime el recibo no tienen que
ser el mismo equipo.

Dos botones, los dos imprimen de verdad:

- **Imprimir reporte total** — una hoja apaisada con todos, la fila de TOTALES,
  la explicación de cómo se calculó y sitio para *elaborado / revisado /
  autorizado*.
- **Imprimir recibos** — un recibo por empleado, dos por hoja, con lo calculado
  en una columna y **una columna en blanco para llenar a mano**, más firma, DUI,
  fecha y observaciones.

> **Si la semana viene a medias, avisa.** La semana corre de sábado a viernes.
> Si bajaste el archivo antes del corte del viernes, la pantalla lo dice antes de
> que imprimas recibos por menos de lo que toca.

El Excel que se descarga trae ahora una hoja **«Planilla semana»** con esas
mismas columnas.

### La planilla anual vive en el sitio

**Ya no hace falta el libro de Excel.** Cuando una semana está revisada se
**cierra** —botón en el reporte o en el apartado «Planilla anual»— y queda
guardada en el sitio. El año se va armando con las semanas cerradas, y lo ven
todos los equipos.

Una semana cerrada guarda la línea de cada quien **tal como quedó, con el
salario que tenía esa semana**. Si a alguien le suben el sueldo en octubre, lo
que ya se pagó en marzo no se recalcula: sería reescribir la historia. Si hay
que corregir algo, la semana se **reabre**, se arregla y se vuelve a cerrar.

> **No se pisan entre equipos.** Antes de guardar, el conversor vuelve a traer
> el libro del sitio y le suma lo suyo. Si Diego cierra la semana 36 en la
> oficina mientras Carlos cierra la 34 en el mostrador, quedan las dos.

En el apartado se ve semana por semana (gente, días, horas, lo pagado, quién la
cerró) y persona por persona (lo que lleva cobrado en el año). Tres botones:

- **Cerrar la semana** — la guarda en el libro. Si la semana viene a medias en
  el archivo, pregunta antes.
- **Descargar la planilla anual** — un Excel con cuatro hojas: *Planilla anual*
  (un bloque por semana, con las mismas columnas del libro de antes),
  *Por empleado* (lo acumulado del año), *Semanas* (cuáles están cerradas y
  **cuáles quedaron sin cerrar en medio**) y *Empleados*. Es tu copia en la
  computadora; el original sigue en el sitio.
- **Imprimir el resumen** — una hoja con lo que lleva cobrado cada quien.

---

## Análisis de inventario (nuevo)

**Panel interno → Análisis de inventario.** Sube el reporte de FelTec tal como
sale y te muestra, sin cambiar nada de tu inventario:

**Métricas:** productos, con y sin existencia, sin precio, categorías, valor del
inventario a costo y a precio de venta, ganancia potencial, margen mediano,
productos con y sin movimiento, y lo vendido en el periodo.

**Posibles errores que detecta** (con el detalle y descarga en CSV):

| Error | Qué significa |
|---|---|
| Existencias imposibles | Cantidades enormes (ej. 10,000,266) que inflan el valor del inventario |
| Existencias negativas | Se vendió más de lo registrado |
| Se venden bajo el costo | El precio de venta es menor que el costo |
| Con existencia sin precio | Producto en bodega que no se puede cotizar |
| Margen sospechoso | Margen > 300%: puede faltar un decimal |
| Sin costo de compra | No se puede calcular la ganancia |
| No cuadra el movimiento | Saldo + entradas − salidas ≠ existencia |
| Salidas sin existencia | Se movió y quedó en cero |
| ITEM repetido / sin nombre / sin categoría | Datos incompletos |

También descarta automáticamente la fila **“Totales:”** que trae el reporte y que
no es un producto.

### Historial de informes (afina los resultados)

Cada reporte que analizas queda **guardado en ese equipo** —solo los números y
los ITEM con error, nunca el archivo— y con eso la herramienta te da tres cosas
que un informe suelto no puede dar:

**1. Comparación con el informe anterior.** Arriba aparece qué cambió: productos,
sin precio, valor del inventario y errores totales, cada uno con la diferencia
(*−5 vs. el anterior*). Y una tabla por tipo de error con **cuántos se
corrigieron** y **cuántos aparecieron nuevos**. Así se ve si el trabajo de
limpieza va avanzando o si los errores se están reponiendo solos.

**2. Errores crónicos.** Los productos con el **mismo error en 3 informes o más**.
Esta es la lista que importa: un producto sin precio en un solo reporte puede ser
que se registró ese día; uno sin precio en cinco reportes seguidos es un problema
real que nadie ha tocado. Los de un solo día dejan de hacer ruido.

**3. Tabla de informes anteriores** con fecha, archivo, quién lo analizó,
productos, sin precio, valor a costo y errores; con **descarga en CSV** para ver
la evolución en Excel, y botones para quitar un informe o borrar todo.

> Se guardan los **24 informes más recientes**. El historial es de ese navegador:
> si analizas desde otro equipo, ese equipo lleva su propio historial.

---

## 3) Showcase del inicio (15 productos, 5 a la vez)

La página de inicio tiene un **carrusel con 15 productos, 5 visibles a la vez**
(flechas y puntos), bajo el título **“Lo más visto”** (o *“Te puede
interesar”* mientras haya menos de 3 productos con visitas: el resto se
completa con destacados, ofertas y productos con foto, distintos cada día).

- Se eligen por **lo que más se mira en el catálogo**: cada vez que un cliente
  abre la ficha de un producto cuenta como una visita (una por producto y por
  visita al sitio). Manda lo de los **últimos 30 días**, y el orden se rehace
  cada 15 minutos. Solo se guarda el ITEM y cuántas veces: nada de quién.
- Solo entra lo que se puede vender: dado de baja o sin precio, no sale.
- Cada tarjeta abre **la ficha de su producto** en el catálogo.
- `showcase-data.json` ya solo se usa si el sitio no respondiera; entonces el
  carrusel dice **“Lo más reciente”**, como antes. La portada nunca se queda vacía.
- Lo lleva la función nueva `netlify/functions/visitas.mjs` (se sube sola con la
  carpeta; no hay que configurar nada).
- Técnicamente el carrusel vive en `showcase-embed.html` y el home lo muestra
  dentro de un marco (iframe). Se hizo así a propósito: el home usa React y, si
  se le inserta contenido por fuera, la página puede romperse
  (*“Failed to execute removeChild…”*). Con el marco aparte eso no puede pasar.

## Productos sin precio (importante)

En el reporte de FelTec hay **miles de productos con existencia pero sin precio
de venta** (por ejemplo, la `MOTOSIERRA STIHL 250` venía con precio `0.00`).

Qué hace el sitio con ellos:

| Situación | Qué ve el cliente |
|---|---|
| Sin precio y **con foto** o **★ destacado** | La tarjeta sale con **“Consultar precio”** y el botón **Consultar** |
| Sin precio, **sin foto** y sin ★ | No sale en el catálogo (serían miles de fichas vacías) |
| Con precio | Normal, con su precio |

Si el cliente pide uno de esos por WhatsApp, el mensaje lo dice claro
(*“precio a confirmar”*) y el total no lo suma.

**Para ponerles precio:** en *Inventario y catálogo* marca la casilla
**“Solo sin precio”** y ve escribiéndolos. En cuanto pones el precio, el
producto pasa a mostrarse normal. Las fichas sin precio se ven **en amarillo**
con el aviso, y al subirles una foto el sistema te lo recuerda.

---

## Fotos de producto: qué tener en cuenta

- **Hasta 3 fotos por producto** (no hacen falta en todos). En la ficha del
  panel, la grande es la **principal** —la de la tarjeta del catálogo— y debajo
  van la 2 y la 3 con **«+ foto»**. Cada una se quita con su ✕; si quitas una,
  las de detrás se corren. La principal funciona como siempre (también sin
  internet, y Guardar la sube); **la 2 y la 3 van directas al sitio**, así que
  para subirlas hace falta internet.
- En el catálogo, las tarjetas avisan *«3 fotos»* y en la ficha se ven de cerca.

- Formatos que funcionan: **JPG, PNG y WEBP**.
- **Fotos de iPhone (HEIC) no se pueden abrir en el navegador.** Si te pasa, la
  herramienta te lo dice y deja la lista de fallos a la vista. Solución: en el
  iPhone, **Ajustes → Cámara → Formatos → “Más compatible”**, o comparte la foto
  como JPG (por ejemplo, enviándola por WhatsApp a ti mismo y descargándola).
- Cada foto se reduce a unos **80 KB** automáticamente, así el sitio sigue
  rápido. Si el total de fotos supera los 8 MB, la herramienta te avisa.
- Si una foto no se guarda, **aparece en un recuadro rojo con el motivo** y no
  desaparece hasta que lo cierras, para que sepas exactamente cuáles repetir.

---

## Fotos que se quedaron en un equipo

Si al guardar una foto el sitio no responde, la foto queda en ese equipo y la
barra de arriba lo cuenta: **Guardar** la sube después. Antes había además una
herramienta temporal («recuperar fotos varadas») que se **retiró en diciembre**:
subía cualquier foto vieja de un equipo aunque ese ITEM ya fuera otro producto, y
así se cruzaban fotos. Guardar ya no sube una foto si el producto cambió desde que
se tomó; esas se revisan en *Reparar productos cruzados*.

---

## Fotos automáticas (sin resubir nada)

El sitio incluye una función (`netlify/functions/fotos.mjs`) que guarda las fotos
en **Netlify Blobs**. Con eso, **al subir una foto se ve en todos los dispositivos
al instante**, sin publicar archivos ni volver a desplegar.

- En el panel verás **“fotos automáticas activas”** cuando esté funcionando.
  Con eso, **subir una foto no pide descargar ni publicar nada**: se guarda sola.
- Si dice **“fotos solo en este equipo”**, la función todavía no está desplegada:
  sube el sitio incluyendo las carpetas `netlify/` y `node_modules/`, y el archivo
  `netlify.toml`. Mientras tanto, las fotos sí hay que publicarlas a mano y el
  aviso amarillo te lo explica (con un enlace *“¿Cómo activarlas?”*).
- Los **precios** todavía usan el método de publicar (ver más abajo). Cuando las
  fotos son automáticas, el botón dice **“Publicar precios”** y se descargan
  **2 archivos** en vez de 3.

> **Importante:** `FSJ_CLAVE` quedó configurada con las claves de entrada, y esas
> son públicas (están en `usuarios.js`). Cámbiala por una clave distinta y solo
> tuya: ver **Seguridad**, más abajo.

---

## Cómo se comparten los cambios

**Esto cambió por completo.** Antes, cualquier cosa que tocara un empleado se
quedaba en su equipo hasta que alguien generaba los archivos y volvía a subir
el sitio. Ahora los cambios sueltos se comparten solos.

| Qué cambiaste | Quién lo ve y cuándo |
|---|---|
| **Precio** de un producto | **Todos, al instante.** No hay que publicar nada. |
| **Promoción** (poner o quitar) | **Todos, al instante.** |
| **Dar de baja / regresar** un producto | **Todos, al instante.** |
| **Producto nuevo** creado a mano | **Todos, al instante.** |
| **Código de barras** corregido | **Todos, al instante.** |
| **Foto** de producto | **Todos, al instante.** |
| **Cargar el Excel mensual completo** (miles de filas) | **Todos**, en cuanto pulses *Guardar en el sitio*. |

Arriba de cada pantalla interna hay una barra fija, con **un solo botón:
Guardar**. Dice sin adornos lo que el cliente todavía no ve:

- 🟢 **«Todo guardado. Lo que ves aquí es lo que ve el cliente.»** El botón dice
  *«Guardar y traer lo de los demás»*: sirve para recoger lo nuevo sin recargar.
- 🟡 **«El cliente todavía no ve todo»** y debajo **qué falta**: una carga del
  Excel, *N fotos que solo están en este equipo*, *N cambios sin mandar* (casi
  siempre el internet), proveedores o combos que no llegaron… **Pulsa Guardar.**
- 🔴 **«No se pudo guardar todo»** — dice qué faltó. Vuelve a pulsar; si sigue,
  revisa el internet. Solo entonces aparece la salida de emergencia de
  descargar archivos.
- 🔴 **«Tu clave no fue aceptada»** — sal y vuelve a entrar.

Si cierras la pantalla con algo pendiente, el navegador pregunta antes.

### ¿Y entonces cuándo hay que publicar?

**Para el inventario, ya no hay que publicar nunca** — ni siquiera después del
Excel mensual. Es lo último que cambió, y era lo que faltaba.

(Queda una sola cosa que sigue siendo un archivo: la tira de **15 productos
recientes de la portada**, con sus fotitos. Se hace aparte a propósito, para que
el cliente no tenga que bajarse el catálogo entero solo para ver la portada. Se
ahora solo hace de relleno mientras no haya visitas suficientes: el carrusel
enseña lo más visto del catálogo. Si no lo refrescas, no se rompe nada.)

Antes, la carga del mes tocaba miles de filas y eso no cabía como “cambios
sueltos”: había que descargar dos `.json`, meterlos en la carpeta del sitio y
volver a subirlo entero. Ahora el propio panel **manda el inventario al sitio**
y los demás equipos —y el catálogo del cliente— lo recogen solos.

### Guardar el inventario en el sitio (1 paso)

Después de aplicar el Excel del mes, la barra de arriba se pone en amarillo:
pulsa **Guardar**. Ya está: no se descarga nada, no se sube nada. (Guardar
también manda la base entera si el sitio todavía no tiene ninguna, o si se han
juntado muchos cambios sueltos.)

Mientras se manda verás *“parte 3 de 6”*. Va por partes porque son 11.267
productos, unos 3 MB, y de un solo golpe no pasa. Tarda unos segundos.

> **Si se corta el internet a la mitad, no pasa nada.** El sitio solo cambia de
> base cuando han llegado **todas** las partes. Hasta ese momento, todo el mundo
> sigue viendo la base anterior **completa** — nunca media base. Te dirá que no
> se pudo y vuelves a pulsar.

Cada equipo la recoge en cuanto entra un empleado, y el cliente en cuanto abre
el catálogo.

**Los archivos publicados no desaparecen: quedan de respaldo.** Si algún día el
sitio no respondiera, todo sigue funcionando con ellos, y si Guardar falla
aparece —plegado— el método antiguo de descargar los tres `.json`.

> El costo de compra **no se manda**. La parte que baja el cliente se sirve sin
> clave, así que ahí solo van los datos que se le enseñan; la del panel pide la
> clave del empleado. Ninguna de las dos lleva costos.

---

## 🔒 Seguridad: qué protege esto y qué no

Conviene tenerlo claro, sin adornos.

### Lo que hay que entender

El sitio es **estático**: son archivos que Netlify entrega tal cual, sin servidor
ni base de datos detrás. Eso tiene una consecuencia directa:

> **El candado de las herramientas internas es del lado del cliente.** El archivo
> `usuarios.js` viaja al navegador, así que cualquiera que escriba
> `tusitio.com/usuarios.js` en la barra de direcciones puede leer los nombres y
> las claves. Sirve para que un cliente no entre por curiosidad; **no** detiene a
> alguien que sepa lo que hace.

### Qué se puede perder de verdad

| Qué | ¿Está expuesto? | Cuánto importa |
|---|---|---|
| Nombres, precios de venta y existencias | **Sí**, en `inventario-data.json` | Poco: es justo lo que el catálogo le enseña al cliente |
| **Costos de compra y márgenes** | **No.** Nunca salen del reporte de FelTec: se leen en tu navegador y no se publican | Aquí sí habría daño, y por eso no se publica |
| Datos de clientes | **No se guarda ninguno.** La cotización va directa a WhatsApp | — |
| Cambiar precios o borrar inventario desde fuera | **No se puede.** No hay servidor que acepte cambios; cada equipo guarda lo suyo | — |
| Subir o borrar fotos | Depende de la variable `FSJ_CLAVE` (ver abajo) | **Esto sí era un agujero real** |

### Lo que ya quedó reforzado

- **Las claves salieron del sitio.** Ya no están en `usuarios.js` (que cualquiera
  puede abrir): viven en una variable de Netlify y quien las compara es el
  servidor. En el sitio solo quedan los nombres y los roles.
- **Los costos de compra ya no se publican.** Ni en la base del panel ni en el
  archivo del catálogo. Antes salían junto al precio de venta, y con esos dos
  números cualquiera calcula tu margen.
- **La clave de las fotos ya no es la de entrar.** Antes, `FSJ_CLAVE` en Netlify
  tenía las mismas claves de los empleados, que están publicadas en
  `usuarios.js`: cualquiera podía subir o borrar fotos del catálogo. Ahora el
  panel usa una **clave de fotos aparte**, que se escribe una vez en cada equipo
  y **no está en ningún archivo del sitio**.
- **La función solo acepta imágenes de verdad.** Se comprueba que el archivo sea
  JPG, PNG o WEBP (no basta con ponerle ese nombre), con tope de tamaño, tope de
  cantidad y el ITEM validado.
- **Al fallar el acceso, el mensaje no da pistas** ni confirma qué nombres
  existen, y **frena los intentos** a los 5 fallos.
- **La pantalla ya no muestra la lista de empleados**: hay que escribir el nombre.
- **Google no indexa el área de empleados** (`robots.txt` + `noindex` + cabecera
  `X-Robots-Tag`), así que esas páginas no salen buscando en internet.
- **Estos manuales ya no se pueden leer desde internet.** Van en la misma
  carpeta que se publica; `netlify.toml` hace que el sitio responda “no
  existe” a cada uno (`LEEME-DEPLOY.md`, `COMO-INSTALAR.md`,
  `LEEME-TABLERO.md`). En tu computadora los sigues abriendo normal.
  *Diciembre 2026:* la regla de antes («/*.md») Netlify no la entendía y los
  manuales se estaban sirviendo; ahora va una regla por archivo. Si agregas
  otro `.md`, agrégale su regla. (No tenían claves.)

### Lo que te toca hacer a ti (10 minutos, y es lo que más rinde)

1. **Comprueba la clave de fotos.** Está en Netlify, en
   *Site configuration → Environment variables → `FSJ_CLAVE`*, guardada como
   variable secreta. **No está escrita en ningún archivo del sitio ni en este
   manual, y así debe quedarse.** Si no aparece, créala tú ahí mismo.
   Luego, en el panel, pulsa **“poner clave de fotos”** (sale junto a
   *fotos automáticas activas*) y escríbela una vez en cada equipo que suba
   fotos. Es lo único que hay que teclear por equipo, y queda guardada.
2. **Cambia las claves de entrada cuando alguien deje de trabajar contigo.** Se
   editan en `usuarios.js` y se vuelve a subir el sitio.
3. **Que cada quien use la suya.** Si las comparten, el historial de precios deja
   de servir para saber quién cambió qué, que es medio motivo de tenerlo.

### ¿Hace falta algo más?

**Para una ferretería, con esto estás bien.** Lo que se protege son herramientas
de trabajo, no dinero ni datos personales: lo peor que puede pasar si alguien
entra es que vea precios que de todos modos están en el catálogo. No vale la pena
complicarse más.

Si algún día quieres que el acceso sea de verdad —por ejemplo, si llegas a manejar
costos o datos de clientes dentro del sitio— hay dos caminos, y ambos cuestan:

- **Netlify Identity** (usuarios reales con correo y contraseña, validados en el
  servidor). Es la opción correcta y encaja con lo que ya tienes.
- **Password protection de Netlify** (planes de pago): una contraseña delante de
  todo el sitio o de una carpeta. Rápido, pero es una sola clave para todos y
  perderías el registro de quién hizo cada cambio.

Mientras el área interna solo tenga herramientas de precios y fletes, mi
recomendación es **quedarte como estás y hacer los 3 puntos de arriba**.

## Dos ventanas nuevas en el área de empleados

### 1. Cargar archivos

Una sola pantalla para los dos archivos. Reconoce sola cuál es y **no aplica
nada hasta que tú lo aceptes**:

- **Reporte de FelTec** → te enseña los cambios de precio, los productos nuevos
  y los que ya no vienen. Marcas lo que quieras aplicar, casilla por casilla.
- **Hoja de conteo** → códigos de barra y costos, con los que no casaron aparte.
- Botón para bajar la revisión en **CSV** antes de decidir.
- *"Ya no vienen en el archivo"* nunca se marca solo: dar de baja tiene que ser
  una decisión tuya.

### 2. Administrar productos

- **Buscar y editar**: por nombre, ITEM o **escaneando el código**. Cambias
  precio y código ahí mismo.
- **Sin precio**: la lista de los que vienen en cero, para írselos poniendo.
- **Promociones**: precio de antes tachado, % de descuento y fecha de fin
  opcional. Si le pones fecha, **la oferta se quita sola** ese día.
- **Crear producto** y **Dados de baja** (con el motivo separado).

---

## ⚠️ Los precios del reporte de FelTec no son precios de venta

Esto salió al cruzar los números y **conviene tenerlo muy claro**:

| Qué trae la columna "C. VENTA" | Cuántos |
|---|---|
| El **costo + 13% de IVA** (no es un precio de venta) | **973 · 71%** |
| El **doble del costo** | 101 · 7% |
| Un margen de verdad | 206 · 15% |
| Vendido bajo el costo | 3 |

Por eso el "margen mediano" daba exactamente 13%: no era ganancia, **era el
IVA**. Y por eso productos como `CEMENTO USO GENERAL CEMEX` salen en 0.00
aunque en FelTec tengan su precio: **ese dato no viaja en el archivo**.

**Qué significa en la práctica:** si se publican esos números tal cual, se le
está ofreciendo al cliente el producto **al costo**. El *Análisis de inventario*
ahora los detecta y los lista aparte, y el margen mediano se calcula solo con
los productos que tienen un precio de verdad.

**Regla nueva:** si el archivo trae el precio en cero, el producto queda
**dado de baja** automáticamente (no se ve en el catálogo ni en las viñetas).
En cuanto alguien le pone precio, **vuelve solo**. Son 4,951 productos hoy: se
van poniendo desde *Administrar productos → Sin precio*.

---

## 🛠 Productos cruzados: la foto y el precio de otro

### Qué pasó

Todo lo nuestro —foto, precio, código de barras, ficha, destacado— va
pegado al **ITEM**, el número que FelTec le pone a cada producto. Cuando se
creaba un producto en el panel (*Crear producto*, o las altas de la hoja de
conteo), el panel le ponía **el siguiente número libre**: si el último de
FelTec era 19546, el nuevo quedaba 19547. Pero **ese es justo el número que
FelTec le da a su próximo producto**. Cuando FelTec creó los suyos (las
herramientas EMTOP de la foto), quedaron con los mismos números que nuestras
llaves, inodoros y duchas.

Al cargar el reporte de FelTec, el panel buscaba cada producto por ITEM,
le ponía **el nombre y la categoría del reporte** y le dejaba **el precio,
la foto y el código** (esos no se toman del reporte a propósito). Resultado:
un solo producto con la cara de dos. Si además el equipo tenía la *base a
medias* (la lista del cliente, sin los dados de baja), el «siguiente número»
salía todavía más bajo y podía chocar con productos de FelTec que ya
existían.

> No pude ver los datos del sitio en vivo (desde aquí no se puede entrar a
> ferreteriasnjose.com), así que esto se reconstruyó con el código y la
> foto, y se reprodujo con datos de prueba: el patrón es exactamente ese.
> La pantalla de reparar lo confirma producto por producto.

### Qué se cambió para que no vuelva a pasar

- **El reporte ya no pisa un nombre que no se parece al que había.** Si con
  el mismo ITEM trae otro producto, no se le toca nada (ni nombre, ni
  existencia, ni precio) y se enseña aparte: *«El reporte trae OTRO producto
  con el mismo ITEM»*. Si de verdad es el mismo con otro nombre, se marca y
  se aplica. Vale para el Análisis de inventario, Cargar archivos, Inventario
  y catálogo y la carga rápida de Viñetas.
- **Lo creado en el panel lleva ITEM provisional (`M-…`)**, que FelTec nunca
  usa. Cuando FelTec le dé su número, se vincula en *Reparar productos
  cruzados* y la foto y el precio pasan a ese número.
- **La carga rápida del Excel ya no borra lo que el archivo no trae**
  (lo creado en el panel desaparecía con sus fotos colgando).
- **Respaldos por todos lados:**
  - el sitio guarda las **últimas 8 bases** y gerencia puede volver a una
    (*Reparar productos cruzados → Volver a una base guardada*);
  - cada equipo guarda **una copia antes de cada carga** (la primera copia
    del equipo no se borra nunca);
  - antes de reparar se **descarga un archivo** con todo como estaba.
- **Las fotos que se mueven o quitan ya no vuelven solas:** antes, un equipo
  con una copia vieja de la foto la volvía a subir al pulsar Guardar.

### Qué hacer ahora (en este orden)

1. **Hasta subir esta carpeta, no cargues el Excel de FelTec ni crees
   productos en el panel**: el código viejo sigue cruzándolos.
2. **Sube la carpeta entera** a Netlify (arrastrando `generador-vinetas/deploy`).
3. Si hay **un equipo que no se haya abierto desde antes del problema** (una
   computadora o un teléfono de empleado), ábrelo **primero** en *Reparar
   productos cruzados*: con el código nuevo guarda una copia de lo que tenía
   antes de bajar la base del sitio, y esa copia sale en el paso 1 como
   *«Copia de este equipo»* (pulsa **Usar**). Tiene los nombres buenos.
4. En *Reparar productos cruzados*:
   1. **Descargar respaldo ahora.**
   2. **Paso 1:** el archivo publicado del sitio ya entra solo. Arrastra
      además cualquier `inventario-data.json`, `catalogo-data.json` o
      `respaldo-inventario-….json` que tengas en Descargas, y reportes viejos
      de FelTec (.xlsx).
   3. **Paso 2:** arrastra el reporte de inventario de FelTec **de hoy**. No
      aplica nada: solo dice de quién es hoy cada ITEM.
   4. **Paso 3:** cada producto trae el arreglo propuesto:
      - *Devolver el nombre* → FelTec lo sigue llamando como antes.
      - *Pasar la foto, el precio y la ficha a…* → FelTec usa ese ITEM para
        otro producto. Lo nuestro se va al ITEM que FelTec le dio (si lo
        encuentra, lo propone solo) o a uno provisional, y el ITEM queda para
        el producto de FelTec, sin foto (sin precio queda de baja hasta que
        alguien se lo ponga).
      - Marca **«Ver también los nuevos con foto»** para revisar a ojo los
        productos creados después del último archivo publicado: si no hay
        respaldo con su nombre de antes, escribe el nombre correcto mirando
        la foto.
      - Si ves uno mal en el catálogo, escribe su ITEM o nombre en el
        buscador del paso 3.
   5. **Aplicar lo marcado.** Descarga un respaldo, arregla, mueve las fotos
      en el sitio y guarda. El cliente lo ve enseguida.
5. Abre el catálogo y revisa los destacados.

## Tablero de ventas y pedidos

**Los datos de ventas nunca salen de la computadora.** Se arrastran los archivos
que exporta FelTec, el navegador los lee en memoria y arma el tablero. Nada se
manda al sitio ni a Netlify (comprobado: la página no hace ninguna petición al
trabajar). En el equipo solo se guardan los **parámetros** (días de entrega,
seguridad y cobertura, y si C. COMPRA trae IVA), en `fsj-tablero-parametros`.
Si se cierra la pestaña, hay que volver a arrastrar los archivos.

| Página | Quién | Qué enseña |
|--------|-------|------------|
| `/empleados/tablero/` | Todo el personal | Rotación, existencias y pedido sugerido. **Sin costos, márgenes ni clientes.** |
| `/gerencia/tablero/` | Solo rol `admin` | Resumen, Rotación y pedido (con costo), Precios, Márgenes, Clientes, **Vendedores**, Calidad de datos y **Reporte PDF** |

**Los archivos** (la guía para los empleados está en `LEEME-TABLERO.md`):

1. **ZIP de DTE** (obligatorio). Cuenta como venta lo que trae `identificacion`
   y es tipo 01 (factura, precios con IVA) o 03 (crédito fiscal, sin IVA). El
   tipo 14 es una **compra** y queda fuera. Los registros de anulación se cuentan
   aparte y el documento que anulan deja de contar. Todo se agrupa por código.
2. **Inventario .xlsx** (obligatorio para el pedido), del **último día** del
   período. Si su fecha no coincide con el final del ZIP, sale un aviso.
   C. COMPRA en 0 = *sin costo registrado* (no entra al margen). Existencia
   negativa = error de unidades: se marca y para el pedido cuenta como 0.
3. **Excel de ventas** (opcional): lo que viene **INVALIDADO** ahí deja de contar
   aunque esté en el ZIP, y en Calidad de datos sale el cuadre entre los dos.

**Las cuentas del pedido** (los tres recuadros amarillos se pueden cambiar):

- Venta diaria = vendido ÷ días del período.
- Punto de reorden = venta diaria × (tiempo de entrega + días de seguridad).
- Pedido sugerido = venta diaria × cobertura − existencia (redondeado hacia
  arriba; nunca negativo).
- 🔴 Urgente: los días que alcanza la existencia son menos que el tiempo de
  entrega · 🟡 Pedir: por debajo del punto de reorden · 🟢 Bien · ⚪ Sin movimiento.

**Revisa la «Lectura de archivos»** la primera vez con los archivos de verdad:
ahí salen cuántos JSON, tipos, anulaciones, líneas, códigos y fechas leyó. Con
el período 15 sep – 15 oct deberían salir 1,980 JSON, 1,941 con
«identificacion» (1,932 tipo 01, 8 tipo 03, 1 tipo 14), 39 anulaciones y 4,313
líneas; y con el Excel, 1,926 FACTURADA y 54 INVALIDADO.

**Vendedores (gerencia).** El DTE de Hacienda no tiene un campo «vendedor»;
cada sistema lo deja en otro lugar. El tablero lo busca solo en el
**apéndice** («Vendedor», «Usuario», «Caja»…), en **quien entrega el
documento** (extensión), en «Vendedor: …» dentro de las observaciones, en
campos propios de FelTec y en el **punto de venta**, y elige el que tiene
más pinta de vendedor. Arriba de la pestaña se ve de dónde lo sacó, con
ejemplos, y se puede elegir otro (el equipo se acuerda). También sirve un
Excel con **«Codigo de generacion»** y una columna **Vendedor / Usuario /
Cajero**: se cruza por ese código.

Por vendedor: ventas con y sin IVA, % del total, documentos, ticket
promedio, productos por factura, días con venta y venta por día trabajado,
margen (con el inventario), descuentos dados, **ventas por debajo del
precio habitual** (el precio que más se cobró por ese producto en el
período) y **por debajo del costo**, clientes identificados, créditos
fiscales y documentos **anulados**. Gráficas por vendedor y por día, un
detalle de cada uno (lo que más vende, horas, lo que cobró más barato, sus
anuladas) y **descarga en Excel** para la planilla y las comisiones. Si los
documentos no traen vendedor, la pestaña lo dice y explica cómo tenerlo.
Los empleados no ven esta pestaña.

### Reporte PDF (gerencia)

Pestaña **«Reporte PDF»** del tablero de gerencia. Se cargan los archivos como
siempre, se elige el período y se pulsa **Descargar el reporte**:

- **Semana** (lunes a domingo, solo las completas que hay en el ZIP), **mes**
  (si el ZIP no lo trae entero, el reporte lo dice en la portada), **unas
  fechas** o **todo lo cargado**.
- **Comparar con el período anterior**: la semana o el mes de antes, del mismo
  largo. Para tenerlo hay que exportar de FelTec **dos semanas o dos meses**; si
  el ZIP no trae el período anterior, el reporte sale sin comparación.
- **Incluir el sitio web**: lee del sitio (solo lectura, con tu clave) el
  contador de visitas del período y del anterior, cuántos productos hay
  publicados, cuántos tienen foto y los más vistos del catálogo.
- **Nombres de clientes**: si se desmarca, salen como «Cliente 1, 2…» (para
  pasárselo a alguien sin datos de clientes). Nunca se imprimen DUI ni NIT.

**Lo que trae** (cada número viene de los archivos de FelTec; el glosario del
final dice cómo se calcula):

| Sección | Qué mide |
|---|---|
| Portada y resumen | 12 cifras con su cambio contra el período anterior y «Lo que hay que mirar»: las alertas del período en frases |
| 1. Ventas | Con y sin IVA, IVA, documentos (facturas y créditos fiscales), ticket promedio y mediano, unidades, descuentos, contado y crédito, forma de pago, venta por día, día de la semana y hora, mejor y peor día, anulados y compras tipo 14 |
| 2. Productos y categorías | Los 20 que más venden en dinero y los 15 en unidades, clasificación A/B/C y venta por categoría con su cambio |
| 3. Precios y margen | Ventas debajo del precio habitual (lo que se dejó de cobrar), debajo del costo, margen bruto en $ y %, por categoría, los de más margen y los vendidos con pérdida, y cuánto de la venta se puede medir |
| 4. Inventario y pedido | Valor a costo, días de inventario, cobertura, dinero parado, los 10 que más pesan en el valor, semáforo, pedido sugerido, urgentes, existencias negativas y C. VENTA = costo + IVA |
| 5. Clientes | Identificados contra VARIOS, únicos, recurrentes, nuevos, con NRC, los 15 que más compran y cuánto pesan los 10 primeros |
| 6. Vendedores | Cuánto vende y cómo vende cada uno (margen, lo que dejó de cobrar, clientes identificados, crédito, anuladas) y lo de cada uno |
| 7. Sitio web | Visitas, páginas vistas, visitantes nuevos, tiempo por visita, cotizaciones por WhatsApp y su valor, % de visitas que cotizan, visitas por día y por hora, de dónde llegan, celular o computadora, qué hacen (fichas, agregados, WhatsApp, Llamar, Cómo llegar a cada tienda), lo que más buscan y lo que buscan sin encontrar, marcas y categorías; catálogo publicado, fotos, los más vistos y si se vendieron |
| 8. Calidad de datos | Lo que se leyó, el cuadre con el Excel de ventas y los problemas del inventario |
| 9. Glosario | Cómo se calcula cada número |

**Dos cosas que conviene saber:**

- El **inventario** es una foto del día del reporte de FelTec. La sección 4 usa
  las ventas de todo lo cargado: más días, pedido más confiable.
- Las existencias de **100,000 o más** (FelTec se las pone a la arena y la grava
  para no controlarlas) no se cuentan en el valor ni en el dinero parado; el
  reporte las lista aparte. Si un producto solo pesa más del 10 % del valor del
  inventario, sale en rojo: casi siempre es la unidad mal puesta.

El PDF se llama `reporte-semanal-AAAA-MM-DD-al-AAAA-MM-DD.pdf` (o mensual,
periodo, completo). **Es confidencial:** trae ventas, costos, márgenes y
clientes. En el equipo solo se guardan las opciones elegidas
(`fsj-reporte-opciones`).

**Quién entra.** Es el mismo candado del área de empleados (nombre + clave,
comprobada en el servidor contra `FSJ_USUARIOS`). **No hace falta ninguna
variable nueva.** El tablero de gerencia se abre solo con rol `admin`: para darle
acceso a alguien, ponle `admin` en `FSJ_USUARIOS` **y** en `usuarios.js`.
Ten en cuenta que los costos y márgenes salen del propio Excel de inventario
(C. COMPRA): quien tenga ese archivo ya tiene los costos. Lo que protege de
verdad es no compartir el inventario; la página de gerencia ordena quién ve qué.

Las dos páginas llevan `noindex` (en la página, en `robots.txt` y en
`netlify.toml`): no salen en Google.

**Archivos del tablero:**

```
empleados/tablero/index.html     la página de pedidos
gerencia/tablero/index.html      la página de gerencia (la misma, otra ruta)
tablero/tablero.js               todo el tablero: lee los archivos, calcula y pinta
tablero/tablero.css              los estilos
tablero/acceso-tablero.js        el texto del candado según la página
tablero/reporte.js               NUEVO · el reporte PDF (solo gerencia; usa jsPDF
                                 de assets/vendor/)
tablero/vendor/                  JSZip 3.10.1, SheetJS 0.18.5 y Chart.js 4.4.9,
                                 guardadas en el sitio (licencias en LICENCIAS.txt)
```

## Métricas del sitio web

La portada y el catálogo llevan un contador propio (`medir.js` →
`/api/metricas`). **Se ve en el Reporte PDF, sección 7** (tablero de gerencia →
Reporte PDF → «Incluir el sitio web»). Empezó a contar el día que se subió esta
versión: los períodos anteriores salen sin datos del sitio.

**Qué cuenta**, por día:

- Visitas, páginas vistas, visitantes nuevos y tiempo con la página a la vista.
- De dónde llegan (Google, Facebook, Instagram, WhatsApp, TikTok, otro sitio o
  directo), si es celular, tableta o computadora, y a qué hora.
- Lo que escriben en el buscador del catálogo y cuántos productos salieron; las
  búsquedas que no dieron **ningún** producto van aparte.
- Marcas y categorías que tocan, fichas abiertas, productos agregados.
- Cotizaciones mandadas por WhatsApp: cuántas, cuántos productos, unidades y el
  total a precio del catálogo.
- Toques en WhatsApp, Llamar y Cómo llegar (casa matriz o El Constructor),
  entradas desde el carrusel y por el enlace de un producto.

**Qué NO guarda:** nombres, teléfonos, notas de la cotización, direcciones IP,
cookies ni nada que diga quién es la persona. Los números largos que alguien
escriba en el buscador (un teléfono) se borran. Solo se suman cantidades por día.

**Qué no cuenta:**

- Los robots (Google, los que revisan enlaces) ni los navegadores automáticos.
- **Los equipos del personal:** al entrar con la clave al área de empleados, ese
  equipo deja de contarse para siempre. Para apagarlo en un equipo sin entrar,
  abre una vez `ferreteriasnjose.com/?nomedir=1` (y `?nomedir=0` para volver a
  contarlo).

**Quién lo lee:** solo rol `admin`, con su clave (`GET /api/metricas?desde=&hasta=`,
hasta 400 días). Se guarda en Netlify Blobs (almacén `fsj-metricas`); cada día se
junta en un solo registro la primera vez que se lee. Cuesta una llamada a la
función por visita (al salir de la página), no por clic.

**Fotos y letras en caché:** el navegador guarda las fotos de la portada, los
logos de marcas y el ícono **7 días**, y las letras un año. Si reemplazas una de
esas imágenes con **el mismo nombre de archivo**, algunos clientes pueden ver la
vieja hasta una semana: mejor súbela con otro nombre. Las fotos de producto no
cambian: siguen como antes.

**Lo que este contador no ve** (y conviene activar, son gratis):

- **Google Search Console**: qué buscan en Google antes de llegar, clics y
  posición. Se crea una propiedad de tipo «Prefijo de URL» con
  `https://ferreteriasnjose.com/` y se verifica con la etiqueta HTML. **Ya está
  puesta** en la portada (`google-site-verification` en `index.html`): no la
  quites, o Google deja de reconocer el sitio como tuyo.
- **Perfil de Empresa de Google** (la ficha en Google Maps): llamadas, rutas y
  clics al sitio desde Maps.

## Deploy en Netlify

### Gastar menos créditos

Con el plan por créditos, **cada deploy a producción cuesta 15 créditos**, sin
importar si cambió un archivo o cien. Lo que más ahorra:

1. **No hace falta desplegar para cambiar datos.** Precios, fotos, el Excel del
   mes, ofertas, marcas, combos, medidas: todo eso va con **Guardar** y no gasta
   deploys. Solo hay que subir la carpeta cuando cambia el *código* del sitio.
2. **Juntar los cambios de código** y subirlos de una vez (como esta carpeta),
   en vez de subir cada arreglo por separado.
3. **Las vistas previas (Deploy Previews) no cuestan créditos**: sirven para
   probar antes de publicar. Lo que se publica en producción sí.
4. **El ancho de banda también cuenta** (20 créditos por GB). El sitio ya ayuda:
   el catálogo del cliente se guarda en su teléfono y solo se vuelve a bajar
   cuando cambia la base; las fotos se reducen a ~80 KB.
5. Revisa de vez en cuando en Netlify **Usage & billing** qué se lleva más
   créditos (deploys, ancho de banda, peticiones o funciones).

**Arrastrar a Netlify reemplaza el sitio completo**: lo que no esté en la carpeta
que arrastras desaparece del sitio. Arrastra siempre la carpeta **entera**
`generador-vinetas/deploy`, nunca solo los archivos nuevos (por ejemplo, solo la
carpeta `tablero/`).

Sube esta carpeta como siempre. **Importante:** para que funcionen las fotos
automáticas debe subirse **completa**, incluyendo `netlify.toml`, la carpeta
`netlify/` y `node_modules/`.

Si al abrir el panel dice *“fotos solo en este equipo”*, es que la función no
quedó desplegada. En ese caso, desde la carpeta del sitio:

```bash
npx netlify-cli deploy --prod
```

(la primera vez te pedirá vincular el sitio: elige `luminous-seahorse-5e3f04`).


---

## Claves de los empleados (una sola por persona)

Las claves **ya no están en `usuarios.js`** (ese archivo lo puede abrir cualquiera).
Ahora se guardan en Netlify y el servidor es el que las comprueba.

1. Netlify → tu sitio → **Site configuration → Environment variables**.
2. Crea la variable **`FSJ_USUARIOS`** con este formato, una entrada por persona,
   separadas por coma:

   ```
   Diego:claveDeDiego:admin,Carlos:claveDeCarlos:empleado,Mario:claveDeMario:empleado
   ```

   - El **nombre** debe coincidir con el de la lista de `usuarios.js`.
   - El **rol** es `admin` (puede publicar y actualizar inventario) o `empleado`.
   - La clave puede ser cualquier texto sin comas ni dos puntos; mejor larga que corta.
3. Vuelve a desplegar el sitio (**Deploys → Trigger deploy**) para que la variable quede activa.

Esa misma clave sirve para **entrar** al área de empleados y para **subir fotos**:
ya no hay que escribir una "clave de fotos" en cada equipo. La variable `FSJ_CLAVE`
sigue funcionando si prefieres usarla como clave extra para fotos.

En `usuarios.js` solo se editan **nombres y roles**. Si agregas a alguien ahí,
agrégalo también en `FSJ_USUARIOS`.
