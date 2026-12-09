# Fase 3 · Negocio: gasto, coste por comensal, alertas y búsqueda en PDF

- **Informe de gasto** (botón «€ Informe de gasto», solo admin/editor):
  pedidos enviados por periodo (este mes, mes anterior, 3/6/12 meses o todo)
  y centro, con total estimado, barras CSS por proveedor, centro y mes de
  entrega, líneas sin precio contadas aparte y lista de pedidos sin asignar
  a evento. Los preparados sin enviar no cuentan.
- **Coste por comensal**: un pedido puede llevar `eventoId`. Se asigna al
  hacer el pedido (selector «Evento al que va este pedido») o después desde
  «Pedidos hechos» → abrir el pedido → Asignar. La tarjeta del evento muestra
  gasto asignado y €/pax; el resumen de la semana suma lo asignado y lista
  los pedidos con entrega esa semana aún sin asignar. Sin asignar = no se
  reparte ni se inventa: queda fuera del coste por comensal.
- **Alertas de variación de precios**: al actualizar productos a mano, desde
  ComparaPrecios en la ficha o con «Actualizar precios», si el precio varía
  un 10 % o más (`UMBRAL_ALERTA_PRECIO` en el código) el producto queda
  marcado en su ficha y sale en el panel Hoy (proveedor, producto,
  antes → ahora y %), con botón «Descartar». Si el siguiente cambio baja del
  umbral, la alerta se quita sola.
- **Búsqueda dentro de PDF**: al subir un PDF (una o varias fichas, y el PDF
  rellenable generado) se extrae su texto con pdf.js y se guarda en la ficha
  como `textoBuscable` (máx. 50.000 caracteres); el buscador principal lo
  incluye. En fichas PDF antiguas, botón «Indexar texto» en el visor.
  Limitaciones: PDF escaneado/foto sin capa de texto no se puede indexar
  (haría falta OCR); los PDF adjuntos en apartados de proveedor
  (precios/catálogos) no se indexan, solo el archivo principal de la ficha.
  Ojo: `textoBuscable` viaja con la ficha en cada sincronización; por eso el
  tope de 50.000 caracteres también está en las reglas.

Reglas: `textoBuscable` ≤ 50.000, `textoIndexadoEn` y `pedidos.eventoId`
validados. Despliegue: reglas y app juntas; la app antigua ignora los campos
nuevos sin romper nada.
