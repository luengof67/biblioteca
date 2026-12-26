# Tandas 4+5+6 en Biblioteca Platario definitiva

Fusionado en `main` y desplegado el 2026-12-26 tras probarlo Jose
(«fenomenal todo, podemos pasarla a definitiva»). Identidad definitiva
(`com.joseluengo.bibliotecaplatario`, «Biblioteca Platario»), firma
estable y versionCode creciente. Sin cambios de reglas
Firestore/Storage. La Biblioteca clásica sigue viva como red de
seguridad hasta que cocina trabaje una semana solo con Platario y
Jose dé el sí final para retirarla. Mismo Firebase `biblioteca-cocina`, mismas
colecciones y formatos que la Biblioteca clásica, sin migración.
Se guarda solo lo que cambia (`updateMask`), para no pisar campos de
Serviciario (`recepcion`, `importeApuntadoTotal`, `claveServiciario`,
`eventoId`, `cpProveedor`…).

Jose (2026-12-26): «Seguimos, pero mejor hacer todas y luego ya
instalar». Las tres tandas van juntas para instalar de una vez.

## Tanda 4 · Documentos y recetas

- Crear/editar documentos en `documentos` con el formato de la clásica
  (`title, cat, centro, tags, desc, sub` solo en recetas; al cambiar de
  categoría se borran los campos de proveedor/sub como en
  `datosFormulario`). Categorías y subcategorías de receta idénticas.
  Los proveedores se siguen editando en su ficha de la tanda 1 (el
  formulario de documento no ofrece esa categoría para no pisar
  productos/archivos).
- Subir PDF/foto a Storage (`archivos/…`, fotos grandes reducidas),
  varios archivos de golpe al crear (una ficha por archivo, título del
  nombre del archivo, como `saveMany`), quitar archivo, y el PDF se
  indexa al subir (`textoBuscable` máx. 50.000 + `textoIndexadoEn`).
  Botón «Indexar texto para buscar» en fichas PDF sin indexar
  (`indexarPdf`). El buscador encuentra dentro del texto del PDF,
  ingredientes, productos y nombres de archivo (`matchesQuery`).
- Importar receta desde web (`/extraer`), texto pegado (`/texto` con IA
  o `parsearTexto` sin IA) y PDF (texto de las primeras 8 páginas +
  IA si responde), siempre revisable antes de guardar. También a mano
  y «Pasar a ficha de receta» desde un PDF ya guardado (el PDF se queda
  adjunto). Lector IA existente, límite 60/día, nada se guarda sin
  revisar. Detección de alérgenos con las mismas reglas de la clásica,
  marcables a mano y re-detectados al cambiar ingredientes.
- Ficha de receta con raciones escalables, alérgenos, fuente e imagen.
- Imprimir documento, receta (escalada) y listado completo por
  categorías (`printOne`/`printList`/`printReceta`).
- Compartir archivo tal cual; de un libro solo páginas sueltas
  (máx. 20, `compartirPaginas` con pdf-lib desde CDN como la clásica;
  sin red no se pueden extraer páginas). Sin archivo, se comparte
  título/notas/enlace como texto.

## Tanda 5 · Eventos, preparaciones, panel de hoy y gasto

- Colección `eventos` con el formato exacto de la clásica
  (`fecha, hora, serv, cliente, centro, pax, paxNota, ninos, pan,
  menuId, platos[{s,n,a?,c?,u?}], parts, pend, sala, por`): crear,
  editar, duplicar, papelera, menú enlazado, pegar menú como texto
  (`leerMenuTexto`), recuentos, unidades por comensal y % de
  principales a elegir configurable (60 % por defecto).
- Planificación semanal por centro (filtro de arriba), resumen de
  platos con pan, imprimir planning (una hoja por día + resumen de la
  semana) e imprimir preparaciones.
- Preparaciones `prepFichas`/`prepTareas` como la clásica: fichas por
  plato (elaboraciones d3/d2/d1/d0/pase, «lo compro hecho» con
  proveedor, sugeridas en gris), tareas generadas con estado
  (hecha/movida/texto/cantidad/quitada), tareas a mano, «Quedó sin
  hacer» (a hoy/hecha/quitar/todas) y pasar compras hechas a la lista
  de la compra marcando `enviado`.
- Gasto por evento en la tarjeta y en el formulario: estimado y
  apuntado separados, €/pax de cada uno. Los pedidos se asignan a un
  evento al hacerlos/editarlos (selector `eventoId`, como
  `opcionesEvento`); al desasignar se borra el campo.
- Panel de hoy como primera pestaña: lo importante sin bajar en móvil
  (números grandes + chips): eventos hoy/mañana, quedó sin hacer,
  preparaciones, pedidos preparados, pedir hoy/reparten hoy, alertas
  de precios (con descartar), recepciones por comprobar e incidencias,
  lista de la compra y usos de IA de hoy.
- Informe de gasto por periodo (mes, mes anterior, 3/6/12 meses, todo)
  y hotel: por proveedor/centro/mes con barras, estimado y apuntado
  separados, asignados a evento y sin asignar. Solo admin/editor,
  como la clásica. Imprimible.

## Tanda 6 · Cierre

- Papelera de documentos/eventos/pedidos (borrado suave): el editor ve
  solo lo que eliminó él; restaurar, borrar definitivo (con sus
  archivos de Storage) y limpiar lo de más de 30 días, solo admin,
  como marcan las reglas y la clásica.
- Copia de seguridad completa JSON formato 2, idéntica a
  `exportarCopia` (documentos incl. papelera e internos platario-*,
  eventos, pedidos, compra, prepFichas, prepTareas; archivos solo por
  ruta): una copia de Platario se restaura en la clásica y al revés.
  Restaurar solo admin, con plan previo (nuevos/actualiza/iguales por
  colección), confirmación clara, fusión por id sin borrar nada y sin
  reescribir lo igual. Fechas `createdAt/updatedAt/creadoEn/editadoEn/
  borradoEn/hechoAt` vuelven como timestamp, como en la clásica.
- Roles visibles: cuenta, rol y centros bajo el estado y en la copia.
  Solo lectura no edita en ninguna pestaña nueva (documentos, recetas,
  eventos, preparaciones, gasto, papelera); cada cuenta solo su hotel
  en lecturas y formularios, respetando las reglas sin cambiarlas.
- Tiempo real/sin conexión: Platario lee por REST, no hay
  `onSnapshot`. Refresco automático cada 15 s en Hoy, Eventos,
  Preparaciones y Lista de la compra (compra/eventos/preparaciones/
  pedidos; documentos no, pesan por `textoBuscable`). Copia local de
  lectura en el aparato para abrir sin conexión con aviso (sin
  `textoBuscable`: sin red el buscador no encuentra dentro de los PDF).
  Guardar sin red no encola como la clásica: hace falta conexión.
  Límite declarado frente a la clásica: cambios de otro aparato pueden
  tardar hasta 15 s y no hay escritura offline en cola.

## Recortes explícitos (no incluidos)

- **Foto → tabla Word/PDF rellenable (`ft*`)**: no incluido. No bloquea
  retirar la clásica si Jose no lo usa a diario; si lo usa, hay que
  portarlo antes del paso final (lector `/tabla`, editor de tablas,
  Word y PDF rellenable con pdf-lib).
- **Traer precios/proveedores de Preciario (`cp*`, segunda sesión
  ComparaPrecios)**: no incluido. Los vínculos `cp`/`cpProveedor` se
  conservan intactos al editar. No bloquea la retirada si los precios
  ya se mantienen desde Preciario; sí bloquea si Jose sigue trayendo
  precios desde la clásica.
- **Notificaciones del panel** (`avisoNotificacion`, Notification API
  al abrir): no incluido; el panel de hoy enseña los mismos avisos al
  abrir. No bloquea la retirada.
- Imprimir el archivo PDF entero página a página como imagen
  (`printFile` de la clásica): en Platario se imprime la ficha/receta;
  el PDF se abre en el visor interno y desde ahí «Abrir fuera» para
  imprimirlo en su programa. Recorte menor, no bloquea.
- Ocultar importes (ojo de la clásica) y vista historial por días de
  pedidos: no portados tal cual; Pedidos ya agrupa por día de entrega
  con totales. No bloquea.
- Cambiar la dirección del lector IA a mano (`bib.lector`): no; se usa
  la principal con reserva, como en tandas anteriores.

## Compatibilidad comprobada sin entrar en la cuenta de Jose

Por código, colección a colección y campo a campo contra
`public/js/app.js` y `public/js/util.js` de la clásica y contra
`firestore.rules`/`storage.rules` vigentes (sin cambiarlas): mismos
nombres de colección/campo, mismos valores de categoría/sección/
cuándo, mismos límites (título 200, platos 120, parts/pend 60,
elaboraciones 60, textoBuscable 50.000, copia formato 2). Lógica pura
en `public/platario/logic.js` con tests en
`fusion/tests/logic.test.mjs`. No se ha escrito ningún dato de prueba
en su Firebase: la comprobación en real la hace Jose con la prueba
corta de abajo.

## Prueba corta en real (Jose)

1. Instalar la prueba (Android y/o Windows) al lado de la definitiva,
   entrar con su cuenta y mirar el panel Hoy.
2. Crear un documento con un PDF y una receta importada (web o texto),
   revisarla, guardarla y ver ambas en la Biblioteca clásica; buscar
   una palabra de dentro del PDF.
3. Crear un evento de esta semana con platos y particularidades, abrir
   Preparaciones, definir la ficha de un plato, marcar una tarea y
   pasar una compra hecha a la lista.
4. Hacer/editar un pedido asignándolo al evento y ver el gasto €/pax
   en la tarjeta del evento y en el informe de gasto.
5. Mover algo a la papelera y restaurarlo (admin); descargar la copia
   completa y comprobar que el JSON trae las seis colecciones.

## Qué quedaría para retirar la clásica (preparado, NO ejecutado)

Solo tras el sí explícito de Jose a estas tandas ya probadas:

1. Fusionar la rama en `main` quitando la identidad de prueba
   (paquete/nombre definitivos, workflow de prueba fuera), como en las
   tandas 1–3, y desplegar web + Android + Windows definitivos con
   firma estable y `versionCode` creciente. Actualizar Descargario.
2. Web principal pasa a Platario: `biblioteca-cocina.web.app/` sirve
   Platario y la clásica queda una temporada en una ruta secundaria
   (p. ej. `/clasica/`) como red de seguridad, sin borrar su código.
   Revisar `firebase.json` (rewrites del lector `/lector`, service
   worker y caché: que el SW de la clásica no sirva la app vieja).
3. Entradas clásicas Android/Windows: dejar de publicarlas, avisar en
   Descargario y que Jose las desinstale de los aparatos de cocina de
   cada centro tras comprobar Platario en cada uno con su cuenta.
4. Semana de prueba por cocina: Guadiana y Cumbria trabajando solo con
   Platario (hoy, eventos, preparaciones, pedidos, compra, TRAZA
   intacto), con la clásica accesible por si algo falla; anotar
   fricciones y decidir los recortes (`ft*`, `cp*`, notificaciones)
   antes de cerrar.
5. Cierre: retirar la ruta clásica y su código de la web, archivar
   (no borrar) lo que quede, y comprobar copia de seguridad restaurada
   en Platario antes de dar la clásica por retirada. Las reglas y las
   colecciones no cambian en ningún paso.
