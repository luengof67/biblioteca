# Recepción única: paquete común v1 de albarán

Idea de la tanda 4: el albarán se lee **una sola vez** (en la app que lo
reciba primero: ComparaPrecios, TRAZA…) y viaja como un paquete JSON común.
Biblioteca lo importa en la comprobación de recepción de un pedido y lo
**coteja contra lo pedido sin volver a leerlo con IA** (sin coste de IA y
sin enviar nada a nadie). La foto del albarán y la comprobación manual
siguen como estaban.

## Formato del paquete (v1)

```json
{
  "version": 1,
  "tipo": "recepcion-albaran",
  "id": "alb-2026-001",
  "centroId": "guadiana",
  "proveedor": { "nombre": "Carnes Serrano" },
  "fecha": "2026-12-21",
  "numeroAlbaran": "A-123",
  "lineas": [
    { "producto": "Solomillo de ternera", "cantidad": 10, "unidad": "kg",
      "precioUnitario": 24.5, "importe": 245, "lote": "L1",
      "caducidad": "2026-12-28" }
  ],
  "totalBase": 245, "iva": 24.5, "total": 269.5,
  "creadoEn": "2026-12-21T09:30:00Z"
}
```

- `centroId`: `"guadiana"` o `"cumbria"`. Ojo: dentro de Biblioteca el
  centro Cumbria se guarda como `"hotel2"` desde siempre; la importación
  traduce `cumbria → hotel2` y no se renombra nada en ningún lado.
- Obligatorios: `version` (= 1), `tipo`, `id`, `centroId`,
  `proveedor.nombre`, `fecha` (`AAAA-MM-DD`) y `lineas` (1–500) con
  `producto` y `cantidad` (≥ 0) por línea. El resto es opcional.
- Números: número JSON o texto numérico español (`"1.234,50"`).
- Campos desconocidos se ignoran (una v1 futura puede añadir campos sin
  romper esta importación). Otra `version` o `tipo` se rechaza con aviso.

Ejemplo listo para probar: `docs/ejemplo-paquete-recepcion.json`.

## Cómo coteja

En **Pedidos hechos → Comprobar recepción → 📦 Importar paquete (.json)**:

1. **Centro y proveedor mandan**: si el paquete es de otro centro o de otro
   proveedor que el pedido, no se aplica nada y se avisa. El proveedor se
   compara sin acentos/mayúsculas y vale que un nombre contenga al otro
   («Serrano» ⊂ «Carnes Serrano»). Nunca se mezclan centros ni proveedores.
2. Cada línea del paquete se casa con una línea pedida por nombre
   (exacto, contenido o mayoría de palabras; el formato entre paréntesis
   del pedido, «Dorada (800/1000)», no cuenta). Dos lotes del mismo
   producto suman cantidad y juntan lote/caducidad; unidades distintas
   (8 kg + 1 caja) no se suman: la segunda queda como línea aparte.
3. Lo pedido que no viene en el paquete queda como **No llegó** (recibido
   0); lo que viene sin estar pedido se añade al final como **Sobra**.
   Falta/Sobra/OK y precio distinto usan las mismas reglas de siempre
   (tolerancia 0,5 % de báscula, precio comparado con el del pedido).
4. Avisos sin bloquear: totales que no cuadran (líneas vs base, base + IVA
   vs total, cantidad × precio vs importe), fecha del albarán distinta de
   la entrega, y si ese mismo paquete (`id`) ya se importó en ese pedido.
5. **Nada se guarda solo**: el cotejo rellena el modal marcado «del
   paquete, revísalo»; Jose corrige lo que quiera y pulsa **Guardar
   recepción** como siempre. La reclamación por WhatsApp/copiar sigue
   siendo manual.

## Qué se guarda (aditivo, sin romper formatos)

Al guardar, `pedidos/{id}.recepcion` lleva lo de siempre y, solo si vino de
un paquete, campos extra que las versiones anteriores ignoran y que
`firestore.rules` ya admite dentro de `recepcion` (no hace falta desplegar
reglas nuevas): `origen: "paquete"`, `paqueteId`, `numeroAlbaran`,
`fechaAlbaran`, `proveedorPaquete`, `totalBase`, `iva`, `total`; y por
línea, si vienen, `origenLinea`, `lote`, `caducidad`, `importeAlbaran`.
Sin paquete, el documento guardado es idéntico al de antes. Al reabrir una
recepción de paquete para corregirla, esa referencia se conserva.

## Limitaciones conocidas

- El casado es por nombre: si la otra app llama al producto muy distinto
  («Ternera solomillo extra» vs «Solomillo»), puede quedar como sobra +
  no llegó; se ve en el modal y se corrige a mano antes de guardar.
- El precio del paquete se compara con cualquier precio escrito en el
  pedido (igual que con la foto): si el pedido lleva precio de caja y el
  paquete precio por kg, puede avisar de precio distinto sin serlo.
- Un paquete = un albarán de un proveedor y un centro. Varias páginas del
  mismo albarán deben venir ya juntas en un solo paquete.
- Todavía no hay exportador: este paso solo importa. Quién genera el
  paquete (ComparaPrecios/TRAZA) es el siguiente paso de la tanda 4.

## Probarlo (rama `prueba/recepcion-unica`, sin fusionar)

- Tests: `npm test` (incluye `tests/paquete-recepcion.test.mjs`) y
  `npm run check`. En GitHub, el workflow de comprobaciones corre también
  en ramas `prueba/**`; ningún workflow despliega desde esta rama.
- A mano: servir `public/` en local, entrar con la cuenta de siempre,
  abrir un pedido de prueba del proveedor/centro del ejemplo e importar
  `docs/ejemplo-paquete-recepcion.json`. Importar no guarda ni envía nada;
  ojo, si pulsas «Guardar recepción» sí escribe en el pedido real que
  tengas abierto, así que usa un pedido creado para la prueba.
