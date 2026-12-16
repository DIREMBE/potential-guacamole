# Auditoría del sitio — diciembre 2026

Ferretería San José · ferreteriasnjose.com · carpeta `generador-vinetas/deploy`
(la misma que se subió a Netlify el 28 de octubre, más los arreglos de esta tanda).

Este archivo **no se sube al sitio**: está fuera de la carpeta `deploy`.

---

## 1. ¿Sigue siendo escalable? Sí, con margen

| Qué | Hoy | Tope del sistema | Margen |
|---|---|---|---|
| Productos en la base | 11,267 | 48,000 (24 partes de 2,000) | 4 veces |
| Versiones de la base guardadas en el sitio | 8 | 8 (se tiran las más viejas) | fijo, ~35 MB |
| Fotos (contando la 2.ª y la 3.ª) | no se pudo contar desde aquí | 6,000 (~480 MB) | revisar si pasan de 4,000 |
| Cambios sueltos entre un Guardar y otro | se vacían al guardar la base | 4,000 | holgado |
| Ajustes del marcador (orden, mapeo, bonos) | — | 60 KB | ahora se recortan los bonos de hace más de un año |
| Libro de la planilla | **uno para todos los años** (antes) | 400 KB | **se habría llenado en ~2 años** → ahora uno por año |
| Lo que baja un cliente al abrir el catálogo | 8 llamadas al servidor + 195 KB de código | — | ver recomendaciones 3 y 4 |

**Lo que no escalaba y ya se arregló:**

- **El conversor del marcador tenía el año 2026 fijo.** Desde el 2 de enero de 2027 las semanas
  habrían salido como la 53, 54…, en filas de la planilla que no existen y sumadas al libro de 2026.
  Ahora cada semana lleva su año, enero abre la semana 01 y cada año tiene su propio libro.
- **El libro de la planilla iba en un solo espacio de 400 KB para todos los años.** Ahora cada año
  tiene el suyo (`planilla` para 2026, `planilla-2027`…).

## 2. Lo que se arregló en esta tanda

### Marcador: confundía a Mario Díaz con Carlos Hernández
**Por qué pasaba.** A cada usuario del reloj se le asignaba un empleado **por el número del reloj
(EnNo)** y **por el número de fila** de la lista. El nombre que el reloj imprime en cada marca
(«mariod», «carlosh») no se miraba nunca. Si el reloj volvió a numerar a la gente, o si la lista se
reordenó en otro equipo, las horas de uno caían en el otro.

**Ahora:** manda el **nombre del usuario del reloj**, guardado contra el **nombre del empleado** (no su
fila) y compartido entre equipos. Si lo de antes por número contradice el nombre, se usa el nombre y se
avisa en rojo en «Incidencias». Además se reconocen los apodos de quien no tiene apellido en la lista
(«ilderb», «gersong», «davidr»), que antes quedaban sin asignar.

### Carga de inventario: «no crea los productos que marco»
Se probó en el panel con un reporte de FelTec y con una hoja de conteo: **sí los crea**. Lo que hacía
parecer que no:
- Los que llegan **sin precio** se crean **de baja** (regla de siempre) y no se ven en el catálogo.
  Ahora el mensaje lo dice y dónde encontrarlos.
- En la hoja de conteo, los **«dudosos»** se contaban pero **no se mostraban**: no había forma de
  aplicarlos. Ahora salen y se elige a qué producto van.
- El emparejamiento por nombre era **exacto**: un producto escrito un poco distinto salía como «nuevo»
  y, al marcarlo, se creaba **repetido** con el código en el duplicado.

### Unir un listado de productos actualizado (sin cargar códigos a mano)
En «Actualizar con un archivo» se puede subir cualquier listado con **código de barras** y
**descripción** (los encabezados se reconocen por su nombre, en cualquier orden). Se casa, en orden:
por **ITEM** si el listado lo trae → por el **código** si ya lo tiene un producto → por **nombre igual**
→ por **número de modelo** → por **parecido**. Los parecidos se confirman («¿es el mismo?»), los dudosos
se eligen, y solo lo nuevo de verdad se crea (con ITEM provisional `M-…`). Un código que ya tiene otro
producto **no se repite**.

### Fotos que se cruzan entre productos
Además del cruce de ITEM de octubre (ya cerrado), había otra vía: la herramienta temporal
**«recuperar fotos varadas»** subía cualquier foto vieja guardada en un equipo, aunque ese ITEM ya fuera
otro producto. **Se retiró** (Guardar ya sube las fotos pendientes, con control). Y ahora:
- cada foto se guarda en el sitio **con el nombre del producto** al que se le subió;
- **Reparar productos cruzados** usa ese nombre: encuentra sola una foto que quedó en otro producto;
- una foto que solo está en un equipo **no se sube** si el producto ya es otro.

## 3. Redundancias en los procesos

| Redundancia | Riesgo | Qué se hizo |
|---|---|---|
| El Excel de FelTec se podía cargar en **4 pantallas** (panel, cargar archivos, inventario y catálogo, viñetas), cada una a su manera | La de **Viñetas** tomaba el C. VENTA como precio (en 7 de cada 10 productos es costo + IVA) y **pisaba precios puestos a mano**, sin revisión | Viñetas ya no carga el Excel: el botón lleva al panel, donde se revisa antes de aplicar |
| 3 pantallas viejas que repiten lo del panel | Dos caminos para lo mismo: así se cruzan las cosas | Siguen abriendo (nadie pierde un enlace) con un aviso de retiro y a dónde ir; fuera del menú |
| 4 tarjetas ocultas en el panel de empleados | Confusión al mantener | Quitadas; el panel ahora agrupa por proceso con una guía «qué archivo va dónde» |
| Librerías bajadas de servidores ajenos (jsDelivr, cdnjs) en 8 páginas | Si ese servidor falla, no salen viñetas, PDF ni Excel | Copias guardadas en el sitio (`assets/vendor/`) |
| El catálogo del cliente bajaba la librería de Excel | ~250 KB por visita sin usarse | Quitada |
| «Recuperar fotos varadas» y Guardar hacían lo mismo | La herramienta temporal cruzaba fotos | Retirada |

## 4. Recomendaciones (no hechas todavía)

1. **Retirar del todo las 3 pantallas viejas** (cargar archivos, administrar productos, inventario y
   catálogo) cuando el equipo ya trabaje solo con el panel, y pasar el «historial de informes» al panel.
2. **Una sola lista de personal.** Hoy hay tres: las claves (`FSJ_USUARIOS` + `usuarios.js`), los
   empleados del marcador y los vendedores del tablero. Unirlas evitaría nombres distintos para la
   misma persona.
3. **Caché de Netlify para lo público** (combos, marcas, medidas, equivalencias, fotos, cambios): el
   catálogo pasaría de 8 llamadas al servidor por visita a 1–2 cuando haya tráfico. Hoy el costo es
   bajo; conviene hacerlo antes de una campaña que traiga muchas visitas.
4. **Partir `inventario.js`** (195 KB) en lo que necesita el catálogo y lo del panel: el cliente bajaría
   la mitad.
5. **Contar las fotos** cuando se pueda entrar al sitio desde aquí: el tope es 6,000.
6. **Respaldo mensual fuera de Netlify:** en *Reparar productos cruzados* → «Descargar respaldo ahora».
7. **Seguridad:** el candado de las páginas es del navegador; lo que importa (guardar, fotos, la base del
   panel, la planilla) se comprueba con clave en el servidor. El tablero de gerencia separa la vista,
   pero los costos salen del Excel de inventario: no lo compartas.
