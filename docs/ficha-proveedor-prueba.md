# Ficha de proveedor en Biblioteca Platario (prueba)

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
