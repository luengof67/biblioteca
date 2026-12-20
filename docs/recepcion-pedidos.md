# Comprobación de recepción de pedidos

Compara el pedido enviado (WhatsApp/correo/copiado) con lo que llega de verdad,
para detectar faltas, sobras y precios distintos en el albarán.

## Flujo

1. En **Pedidos hechos** (lista o vista por día), cada pedido muestra su estado:
   *Sin comprobar*, *Recibido completo* o *Con incidencias*, y el botón
   **Comprobar recepción** (o **Revisar recepción** si ya se comprobó).
2. El modal lista las líneas del pedido (productos y líneas extra) con la
   cantidad pedida y el precio si lo hay. La cantidad recibida viene precargada
   con la pedida cuando es numérica.
   - Si pedida y recibida se pueden interpretar y la unidad coincide, el estado
     es automático: **OK / Falta / Sobra / No llegó** (recibida 0), con una
     tolerancia del 0,5 % por redondeos de báscula.
   - Si no (rangos, unidades distintas, texto libre), se elige a mano.
   - Precio en albarán opcional por línea; si difiere de cualquier precio del
     pedido, se marca «≠ precio del pedido».
3. **Importar paquete** (opcional, recepción única): si otra app ya leyó el
   albarán, su paquete JSON v1 se coteja contra el pedido sin IA; ver
   `docs/recepcion-unica.md`.
4. **Foto del albarán** (opcional): el Worker (`POST /albaran`) lee la foto con
   IA, casa cada línea con la pedida por índice y rellena cantidades y precios,
   marcados como «leído del albarán». Lo no pedido se añade al final como sobra.
   Nunca se guarda nada sin revisar y pulsar **Guardar recepción**. Si la IA no
   está disponible o se llega al límite diario, la comprobación manual funciona.
5. Al guardar queda en el pedido `recepcion { fecha, por, estado, lineas,
   notas }` con auditoría (`editadoPor`/`editadoEn`). Se puede reabrir y
   corregir; al dejarlo completo desaparece el aviso de incidencias.
6. Si hay faltas, no llegó algo o precios distintos: **Copiar reclamación** y,
   si la ficha del proveedor tiene móvil, **Reclamar por WhatsApp** con el
   mensaje ya compuesto (fecha, centro y detalle). No se envía nada solo.
7. **Panel Hoy**: aviso suave de entregas de hoy/ayer sin comprobar y de
   pedidos con incidencias sin resolver; al tocarlos se abre la comprobación.

## Datos y reglas

- `pedidos/{id}.recepcion`: mapa validado en `firestore.rules`
  (`recepcionValida`: estado `completo|incidencias`, máx. 500 líneas, notas
  máx. 1.000 caracteres). Las reglas no pueden recorrer las líneas una a una.
- Pedidos antiguos sin `recepcion` = sin comprobar; no hay migración.
- Roles: lectura puede ver la comprobación pero no guardarla ni usar la foto
  (el Worker rechaza rol `lectura` en rutas con IA, como en el resto).
- La foto del albarán cuenta en el límite diario de IA por usuario.

## Limitaciones

- La comparación automática exige misma unidad (10 kg vs 2 cajas se decide a
  mano) y no convierte formatos (caja ↔ kg).
- El precio del albarán se compara con los precios escritos en el pedido; si
  el pedido no tenía precio, no hay aviso de precio.
- Una sola foto de albarán por lectura; si son varias páginas, se comprueba el
  resto a mano o se repite la foto sobre lo ya rellenado.
