# Proveedores y pedidos en Biblioteca Platario

Rama `prueba/ficha-proveedor`, aprobada por Jose el 25 dic 2026 tras ver que
al abrir un proveedor en Documentos (foto de «antonio megias», filtro Hotel
Guadiana) el detalle salía vacío: solo título y «Biblioteca».

## Causa

De presentación, no de datos. `docFirestore` en `public/platario/logic.js`
trae todos los campos de la ficha, pero `abrir()` en `public/platario/app.js`
solo pintaba descripción, ingredientes, pasos y pase. Ningún campo de
proveedor se renderizaba. Los datos no se han perdido.

## Qué se consigue

En Documentos, al abrir una ficha con categoría `proveedores`, el detalle
muestra lo que ya guarda la Biblioteca clásica, en solo lectura:

- Persona de contacto, teléfono (con llamar y WhatsApp si es móvil),
  correo para pedidos, días de reparto en claro (lunes, miércoles…),
  hora límite de pedido, pedido mínimo y centro
  (Hotel Guadiana / Hotel Cumbria / Ambos centros).
- Tabla de productos que se le compran: producto, formato, precio
  (con precio anterior y alerta de variación si la ficha los trae)
  y fecha de actualización.
- Archivos de la ficha por apartado (Precios · tarifas / Catálogos);
  los PDF se abren dentro de la app con la sesión, como los demás.
- La tarjeta del proveedor enseña contacto · teléfono · nº de productos.
- Campo vacío = «Sin dato», en claro. No se inventa nada: si una ficha
  está vacía de verdad, se ve la estructura completa con «Sin dato» y
  «Sin productos en la ficha».

Recetas, ideas, duplicados y PDF siguen igual: el bloque de proveedor solo
se pinta cuando la categoría es `proveedores`.

## Sin tocar formato ni reglas

No cambia ningún formato compartido ni `firestore.rules`: se lee el mismo
documento (`contact`, `phone`, `email`, `horaLimite`, `minimo`, `dias[]`,
`productos[{n,f,p,fecha}]`, `archivos[]`, `desc`, `centro`) que la
Biblioteca clásica escribe y que Serviciario lee para pedidos. Serviciario
no se ve afectado.

## Prueba

Identidad de prueba (`com.joseluengo.bibliotecaplatario.prueba`,
«Biblioteca Platario (prueba)»), instalable al lado de la definitiva.
Prerelease `biblioteca-platario-ficha-proveedor-prueba` con APK Android e
instalador/portable Windows. Producción y web intactas.

Qué comprobar (PC): instalar la prueba, entrar en Biblioteca, ir a
Documentos, filtro Hotel Guadiana, abrir «antonio megias» y ver su ficha
completa; abrir también «aldo» o «el pozo chencho» y una receta para
confirmar que sigue igual.

Al fusionar (solo con el sí de Jose): restaurar identidad definitiva
(paquete, nombre, título), quitar el workflow de prueba y su prerelease,
desplegar Android/Windows/web y actualizar Descargario.

## Pedidos en Platario (misma rama, 25 dic 2026)

Jose probó la ficha («Salen bien») pero los pedidos que hizo no se
reflejaban. Diagnóstico: Serviciario guarda bien en la colección
`pedidos` de Biblioteca y la clásica los ve; la vista Platario nunca
leía `pedidos`, así que no existía dónde verlos.

Arreglo, solo lectura y sin cambiar formato ni reglas:

- `cargarBiblioteca()` lee también la colección `pedidos` con la misma
  sesión REST (paginada como `documentos`); si esa lectura fallara, los
  documentos siguen y el aviso sale en claro.
- Pestaña **Pedidos**: tarjeta por pedido con proveedor, hotel
  (`hotel2` = Hotel Cumbria, con el filtro de centro existente),
  entrega, estado (preparado/enviado y recepción si la hay), nº de
  líneas y totales estimado/apuntado separados. Al tocarlo, detalle
  con líneas, formato e importe por línea. Papelera (`borrado`) fuera.
- En la ficha del proveedor, como en la clásica: «Pedido preparado,
  sin enviar» aparte y «Últimos pedidos» (5, enlazando por `provId`),
  tocables para abrir el detalle.

Qué comprobar: instalar encima la prueba actualizada, entrar en
Biblioteca, pestaña Pedidos con filtro Hotel Guadiana y luego Hotel
Cumbria, y abrir la ficha de un proveedor con pedido para ver sus
últimos pedidos.

## Tandas 1 y 2: proveedores editables y pedidos completos (25 dic 2026)

Jose eligió empezar el plan para retirar la Biblioteca clásica por las
tandas 1 y 2 juntas, en esta misma rama de prueba. La clásica sigue como
red de seguridad hasta que cada tanda esté probada en real en las dos
cocinas; retirarla es el último paso.

### Tanda 1 · Proveedores editables

- «Nuevo proveedor» en la barra y «Editar proveedor» en la ficha:
  nombre, centro (Guadiana/Cumbria/ambos), contacto, teléfono, correo,
  días de reparto, hora límite, pedido mínimo y nota.
- Productos editables (producto/formato/precio, añadir/quitar). Precio
  cambiado a mano: el anterior pasa a `pa`, fecha de hoy y alerta si
  varía ≥ 10 %, igual que en la clásica; el vínculo `cp` de Preciario
  se conserva.
- Tarifas y catálogos: subir PDF/foto a Storage (`archivos/…`, foto
  grande reducida), quitar con deshacer; el archivo antiguo de la ficha
  (`filePath`/`link`) se puede quitar y solo entonces se borran esos
  campos. Los archivos quitados se borran de Storage tras guardar si la
  cuenta puede (solo admin; si no, quedan fuera de la ficha).
- Se guarda solo lo que cambia (`updateMask`): `cpProveedor` y demás
  campos que Platario no edita quedan intactos. Mover a papelera
  (`borrado` suave) desde la ficha.

### Tanda 2 · Pedidos completos

- «Hacer pedido» desde la ficha y «Editar pedido» desde el detalle:
  centro, entrega (próximo reparto de la ficha), cantidades por
  producto, otros productos a mano, mensaje editable y total estimado.
  Botones: dejar preparado, copiar, correo y WhatsApp con el hotel
  destacado (`🏨 *HOTEL GUADIANA*` / `🏨 *HOTEL CUMBRIA*`), marcando
  `estado`/`via` como la clásica. Desde el detalle también se puede
  enviar/copiar un pedido ya guardado y moverlo a la papelera.
- Historial por día: la pestaña Pedidos agrupa por fecha de entrega,
  con nº de pedidos y total estimado del día.
- Recepción completa: a mano línea a línea (OK/falta/sobra/dañado/no
  llegó, cantidad recibida, precio de albarán con aviso si difiere,
  notas e importe apuntado total separado del estimado), foto del
  albarán con el lector IA existente (`/albaran`, mismo límite diario)
  y paquete TRAZA v1 cotejado sin IA. Nada leído se guarda hasta
  revisar y pulsar «Guardar recepción». Reclamación por WhatsApp o
  copiada, con el hotel destacado.
- «Pedido desde foto»: foto de la hoja de compra leída por el lector
  (`/compra`), grupos por proveedor revisables (proveedor, cantidades,
  entrega, centro) y envío por grupo como en la clásica, guardando
  `origen: "hoja"`.

### Permisos y formato (sin tocar reglas)

- Platario lee ahora `permitidos/{uid}` como la clásica: rol
  admin/editor/lectura y centros. Solo lectura no edita (botones
  ocultos/deshabilitados y aviso en claro); una cuenta de un solo
  hotel pide solo su centro (`runQuery` con `centro IN […]`, porque las
  reglas no filtran) y no ve pedidos ni fichas del otro.
- Mismo Firebase y colecciones (`documentos`, `pedidos`), sin
  migración y sin cambiar `firestore.rules` ni `storage.rules`.
- Compatibilidad con Serviciario verificada contra su
  `lib/pedidos_biblioteca.dart` (main): mismo formato de pedido
  (`provId, prov, centro: guadiana|hotel2, entrega, entregaISO,
  lineas[{n,f,q,p,imp,nota?}], extra, total, sinPrecio, via, estado`)
  y de ficha de proveedor. Al editar un pedido de Serviciario se
  conservan `claveServiciario`, `importeApuntadoTotal`, `eventoId`,
  `recepcion` y los campos aditivos por línea (`categoria`,
  `importeApuntado`, `soloServiciario`, `nota`); al guardar recepción
  se conservan `incidencia`, `importeApuntado` y `recepcionadoEl` por
  línea y la referencia al paquete. El estado `danado` se guarda como
  en Serviciario. Estimado y apuntado nunca se mezclan.
- Las funciones puras de la clásica se copiaron a
  `public/platario/logic.js` porque Platario se empaqueta solo
  (Android/Windows) y no puede importar de `../js`; tests en
  `fusion/tests/logic.test.mjs`.

### Qué probar en real

1. Instalar la prueba y entrar con la cuenta de Biblioteca. Ojo: las
   compilaciones de prueba anteriores a la firma estable (secret
   `DEBUG_KEYSTORE_B64` renovado el 2026-12-25) firmaban cada una con
   una clave distinta, así que Android decía «Aplicación no instalada»
   al instalar encima. Hay que desinstalar solo «Biblioteca Platario
   (prueba)» una vez (no la definitiva) e instalar la nueva; desde
   entonces las siguientes se instalan encima, con `versionCode`
   creciente (1000 + nº de compilación).
2. Editar un proveedor (p. ej. «antonio megias»): cambiar un precio y
   ver precio anterior/alerta; comprobar en Serviciario que la ficha se
   ve igual.
3. Un pedido de cada hotel desde Platario: crear, enviar por WhatsApp
   (hotel destacado), verlo en la pestaña Pedidos agrupado por día, en
   la Biblioteca clásica y en Serviciario.
4. Recepcionar uno a mano y otro con foto de albarán o paquete TRAZA;
   revisar antes de guardar y comprobar la reclamación si hay
   incidencias.
5. Pedido desde foto de una hoja de compra, revisando los grupos.
6. Si hay cuenta de cocina de un solo hotel o de solo lectura,
   comprobar que solo ve su hotel y no puede editar.

Pendiente para retirar la clásica (tandas siguientes): lista de la
compra compartida, documentos/recetas editables con lector IA,
eventos/preparaciones/panel/gasto y cierre (papelera con restaurar,
copia de seguridad, tiempo real/sin conexión).


## Definitiva (25 dic 2026)

Jose probó en real que los pedidos están en Serviciario y en Platario y
aprobó fusionar y desplegar. Identidad definitiva restaurada
(`com.joseluengo.bibliotecaplatario`, «Biblioteca Platario»), workflow de
prueba retirado y firma estable explícita llevada al workflow definitivo
con versionCode creciente. La definitiva anterior firmaba con clave
distinta en cada compilación, así que en el móvil puede tocar desinstalar
una vez la definitiva antigua antes de instalar esta; desde ahora las
siguientes se instalan encima. La Biblioteca clásica sigue viva: quedan
las tandas 3 a 6 (compra, documentos/recetas, eventos/preparaciones y
cierre) antes de retirarla.
