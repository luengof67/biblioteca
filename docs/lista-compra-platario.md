# Lista de la compra en Biblioteca Platario (tanda 3)

Tanda 3 desde `main` (`cfc5965`, tandas 1 y 2 ya definitivas).
Jose eligió seguir con esta tanda el 26 dic 2026, la probó en real
(incluido el arreglo de cantidad con letras, «1 caja») y aprobó
fusionarla y desplegarla ese mismo día. La
Biblioteca clásica sigue viva como red de seguridad: retirarla es el
último paso del plan, tras probar cada tanda en real en las dos cocinas.

## Qué hacía la clásica (auditado en el código)

- Lista compartida en la colección `compra` de `biblioteca-cocina`, en
  tiempo real (SDK de Firestore con caché local). Cada línea es
  `{ t, c, hecho, por, createdAt }` con `c` = `guadiana` | `hotel2`
  (Cumbria) | `ambos`; tachar añade `hechoAt` y destachar lo borra.
  Borrar es directo, sin papelera; «Quitar lo tachado» borra lo hecho.
- Apuntar con el centro elegido (con «Todos» se guarda como `ambos`),
  enviar la lista compartida/copiada con un bloque por hotel
  (`🏨 *HOTEL GUADIANA*` / `🏨 *HOTEL CUMBRIA*`, `textoListaCompraWa`).
- Foto de la hoja escrita a mano: lector `/compra`, revisión línea a
  línea (marcar/desmarcar, editar, proveedor por línea, centro con
  «Los dos», avisos de marcada/repetida/ya en la lista/dudosa) y dos
  salidas: a la lista (se apunta `cantidad producto · notas · Proveedor`)
  o pedidos por proveedor. Varias hojas a la vez.
- La clásica **no** convertía líneas ya apuntadas en la lista en pedidos
  ni marcaba líneas como «pasadas a pedido»: los pedidos salían de la
  foto. La conversión lista → pedidos de esta tanda es nueva, apoyada en
  los pedidos completos de la tanda 2.

## Qué se consigue

Pestaña **Lista de la compra** en Platario, misma lista que la clásica:

- Ver por hotel (filtro de centro de arriba; con «Ambos centros» se
  agrupa Guadiana / Cumbria / Ambos centros), apuntar, editar texto y
  centro, tachar/destachar, borrar y quitar lo tachado. Mismo formato
  exacto en `compra`, sin campos nuevos y sin migración: lo apuntado en
  Platario se ve en la clásica y al revés.
- **Pasar a pedidos**: revisa las pendientes del centro elegido
  (proveedor detectado del sufijo `· Proveedor` que deja la foto, o se
  elige a mano; las de `ambos` eligen hotel), prepara un pedido por
  hotel y proveedor con la pantalla de pedidos de la tanda 2
  (preparado/copiar/correo/WhatsApp con hotel destacado) y, al guardarlo,
  tacha sus líneas en la lista (`hecho` + `hechoAt`, como compradas).
  Así no se vuelven a convertir; si el tachado fallara, repetir el mismo
  botón no duplica el pedido (`savedId`) y reintenta el tachado. Sin
  ficha de proveedor solo se copia el texto y no se tacha nada.
- **Enviar la lista / Copiar lista**: bloques por hotel con el
  encabezado destacado, igual que la clásica (compartir en el móvil,
  copiar en el PC).
- **Foto de hoja escrita**: lector IA existente (`/compra`, mismo límite
  diario), varias hojas, revisión antes de guardar (nada se guarda sin
  confirmar), modo a la lista o pedidos por proveedor según lleve
  proveedor, como en la clásica.
- Roles como en las tandas 1 y 2: cocina de un solo hotel solo pide y ve
  su centro (más `ambos`) y solo apunta ahí; solo lectura ve y envía,
  no edita. Sin tocar `firestore.rules` (la colección `compra` ya
  exigía rol editor y centro permitido; el borrado directo ya estaba
  permitido a editores).
- **No es tiempo real instantáneo**: Platario lee por REST con la sesión
  guardada, sin el SDK de la clásica. La pestaña se refresca sola cada
  15 segundos (si no estás editando ni con un diálogo abierto), al
  entrar en la pestaña y con el botón «Actualizar». La clásica sigue
  siendo instantánea; esto queda para la tanda de cierre si Jose lo pide.
- Serviciario Compra no se toca ni se mezcla: es otra lista.

## Despliegue

Definitiva con identidad `com.joseluengo.bibliotecaplatario` y nombre
«Biblioteca Platario», firma estable (`DEBUG_KEYSTORE_B64`) y
`versionCode` creciente. Release fija
`biblioteca-platario-descargas` con APK Android e instalador/portable
Windows; la web se publica en
https://biblioteca-cocina.web.app/platario/. La Biblioteca clásica
sigue viva: quedan las tandas 4 a 6 antes de retirarla.

Qué comprobar en real:

1. Instalar la definitiva encima y entrar en Biblioteca. Pestaña
   «Lista de la compra».
2. Apuntar una cosa en Guadiana y otra en Cumbria; verlas en la
   Biblioteca clásica en su centro y al revés (Actualizar o esperar
   unos segundos).
3. Pasar una línea a pedido y verlo en Pedidos y en Serviciario, con
   la línea tachada en la lista.
4. Crear un pedido con cantidad con letras («1 caja» de huevos).

## Cantidad con letras (26 dic 2026)

Jose probó la tanda y en la ficha del pedido solo salían números: el
campo de cantidad de cada producto llevaba `inputmode="decimal"` y
Android abría el teclado numérico, sin poder escribir «1 caja» de
huevos. Arreglado en la misma rama: cantidad del pedido, cantidad
recibida en recepción y cantidad de pedido desde foto/lista son texto
libre (`type="text"`, teclado normal, ejemplo «Ej. 1 caja»). La lista
de la compra ya era texto libre entero («1 caja de huevos»). Se guarda
tal cual en `q` (mismo formato que clásica y Serviciario, sin
conversión); el estimado saca el número si puede y, si no hay precio,
sigue «sin precio». Unidades en letras reconocidas al separar la
cantidad (lista → pedidos, extras y recepción): kg, g, l, ml, ud,
caja, bandeja, bolsa, paquete, pieza, docena, botella, lata, bote,
saco, cubo, estuche, garrafa y tarro.
