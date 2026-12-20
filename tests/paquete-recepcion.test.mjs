import test from "node:test";
import assert from "node:assert/strict";
import { validarPaqueteRecepcion, cotejarPaqueteRecepcion, proveedorCoincide,
         parecidoProducto, CENTRO_PAQUETE_A_BIBLIOTECA } from "../public/js/util.js";

/* Paquete común v1 de recepción única (docs/recepcion-unica.md). */
const paquete = (extra = {}) => validarPaqueteRecepcion({
  version: 1, tipo: "recepcion-albaran", id: "alb-2026-001",
  centroId: "guadiana", proveedor: { nombre: "Carnes Serrano" },
  fecha: "2026-12-21", numeroAlbaran: "A-123",
  lineas: [
    { producto: "Solomillo de ternera", cantidad: 10, unidad: "kg",
      precioUnitario: 24.5, importe: 245, lote: "L1", caducidad: "2026-12-28" },
    { producto: "Cebolla", cantidad: 2, unidad: "kg", precioUnitario: 1.2, importe: 2.4 },
  ],
  totalBase: 247.4, iva: 24.74, total: 272.14,
  creadoEn: "2026-12-21T09:30:00Z",
  ...extra,
});
const pedido = (extra = {}) => ({
  prov: "Carnes Serrano", centro: "guadiana", entregaISO: "2026-12-21",
  lineas: [
    { n: "Solomillo de ternera", q: "10 kg", p: "24,50 €/kg" },
    { n: "Cebolla", q: "2 kg", p: "" },
  ],
  extra: [],
  ...extra,
});

test("validarPaqueteRecepcion normaliza y mapea cumbria a hotel2", () => {
  const p = paquete({ centroId: "cumbria" });
  assert.equal(p.centro, "hotel2");
  assert.equal(CENTRO_PAQUETE_A_BIBLIOTECA.guadiana, "guadiana");
  assert.equal(p.lineas[0].lote, "L1");
  // Números como texto español y campos desconocidos: se aceptan/ignoran.
  const q = paquete({ otroCampo: true, lineas: [
    { producto: "Leche", cantidad: "6", unidad: "L", precioUnitario: "1,05", importe: "6,30" }] });
  assert.equal(q.lineas[0].cantidad, 6);
  assert.equal(q.lineas[0].unidad, "l");
  assert.equal(q.lineas[0].precioUnitario, 1.05);
});

test("validarPaqueteRecepcion rechaza lo que no es un paquete v1", () => {
  assert.throws(() => validarPaqueteRecepcion(null), /no es un paquete/);
  assert.throws(() => paquete({ tipo: "otra-cosa" }), /no es un paquete de recepción/);
  assert.throws(() => paquete({ version: 2 }), /Versión de paquete no soportada/);
  assert.throws(() => paquete({ centroId: "hotel2" }), /centroId desconocido/);
  assert.throws(() => paquete({ proveedor: {} }), /proveedor\.nombre/);
  assert.throws(() => paquete({ fecha: "21/12/2026" }), /fecha del paquete no es válida/);
  assert.throws(() => paquete({ lineas: [] }), /no trae líneas/);
  assert.throws(() => paquete({ lineas: [{ producto: "X", cantidad: -1 }] }), /no es un número válido/);
  assert.throws(() => paquete({ lineas: [{ cantidad: 1 }] }), /producto de la línea 1/);
});

test("proveedorCoincide y parecidoProducto", () => {
  assert.equal(proveedorCoincide("Carnes Serrano", "carnes serrano"), true);
  assert.equal(proveedorCoincide("Serrano", "Carnes Serrano"), true);
  assert.equal(proveedorCoincide("Pescados Ricardo", "Carnes Serrano"), false);
  assert.equal(parecidoProducto("Dorada (800/1000)", "Dorada"), 1);
  assert.equal(parecidoProducto("Solomillo de ternera", "Solomillo ternera"), 1);
  // Compartir solo el genérico no casa: oliva ≠ girasol.
  assert.equal(parecidoProducto("Aceite de oliva", "Aceite de girasol"), 0.5);
  assert.equal(parecidoProducto("Cebolla", "Patata"), 0);
});

test("cotejo completo: todo OK, sin incidencias ni avisos", () => {
  const r = cotejarPaqueteRecepcion(pedido(), paquete());
  assert.equal(r.resumen.estado, "completo");
  assert.equal(r.casadas, 2);
  assert.equal(r.extras, 0);
  assert.deepEqual(r.avisos, []);
  assert.equal(r.lineas[0].recibida, "10 kg");
  assert.equal(r.lineas[0].precioAlbaran, "24,5");
  assert.equal(r.lineas[0].lote, "L1");
  assert.equal(r.lineas[0].caducidad, "2026-12-28");
  assert.equal(r.meta.numeroAlbaran, "A-123");
});

test("cotejo con incidencias: falta, no llegó, sobra no pedida y precio distinto", () => {
  const p = paquete({ lineas: [
    { producto: "Solomillo de ternera", cantidad: 8, unidad: "kg", precioUnitario: 26, importe: 208 },
    { producto: "Huevos camperos", cantidad: 3, unidad: "docena", precioUnitario: 3.5, importe: 10.5 },
  ], totalBase: 218.5, iva: 21.85, total: 240.35 });
  const r = cotejarPaqueteRecepcion(pedido(), p);
  assert.equal(r.resumen.estado, "incidencias");
  assert.deepEqual([r.resumen.faltas, r.resumen.noLlego, r.resumen.sobras, r.resumen.precios],
    [1, 1, 1, 1]);
  assert.equal(r.lineas[1].recibida, "0");            // cebolla pedida, no viene
  assert.equal(r.lineas[2].producto, "Huevos camperos");
  assert.equal(r.lineas[2].manual, "sobra");
  assert.equal(r.extras, 1);
});

test("centro o proveedor distintos: no se aplica nada", () => {
  assert.throws(() => cotejarPaqueteRecepcion(pedido(), paquete({ centroId: "cumbria" })),
    /otro centro\. No se ha aplicado nada/);
  assert.throws(() => cotejarPaqueteRecepcion(pedido({ centro: "hotel2" }), paquete()),
    /otro centro/);
  assert.throws(() => cotejarPaqueteRecepcion(pedido(),
    paquete({ proveedor: { nombre: "Pescados Ricardo" } })), /proveedor «Pescados Ricardo»/);
  // Pedido antiguo sin centro = Guadiana.
  const antiguo = pedido(); delete antiguo.centro;
  assert.equal(cotejarPaqueteRecepcion(antiguo, paquete()).resumen.estado, "completo");
});

test("dos lotes del mismo producto suman; unidades distintas no se mezclan", () => {
  const lotes = paquete({ lineas: [
    { producto: "Solomillo de ternera", cantidad: 6, unidad: "kg", precioUnitario: 24.5, importe: 147, lote: "L1" },
    { producto: "Solomillo de ternera", cantidad: 4, unidad: "kg", precioUnitario: 24.5, importe: 98, lote: "L2" },
    { producto: "Cebolla", cantidad: 2, unidad: "kg", precioUnitario: 1.2, importe: 2.4 },
  ] });
  const r = cotejarPaqueteRecepcion(pedido(), lotes);
  assert.equal(r.resumen.estado, "completo");
  assert.equal(r.lineas[0].recibida, "10 kg");
  assert.equal(r.lineas[0].lote, "L1, L2");

  const mixto = paquete({ lineas: [
    { producto: "Solomillo de ternera", cantidad: 8, unidad: "kg", precioUnitario: 24.5, importe: 196 },
    { producto: "Solomillo de ternera", cantidad: 1, unidad: "caja", precioUnitario: 49, importe: 49 },
    { producto: "Cebolla", cantidad: 2, unidad: "kg", precioUnitario: 1.2, importe: 2.4 },
  ] });
  const r2 = cotejarPaqueteRecepcion(pedido(), mixto);
  assert.equal(r2.lineas.length, 3);                  // ninguna línea se pierde
  assert.equal(r2.resumen.estado, "incidencias");     // falta en kg + caja aparte
});

test("avisos: totales que no cuadran, fecha distinta y paquete ya importado", () => {
  const p = paquete({ fecha: "2026-12-22", total: 999 });
  const r = cotejarPaqueteRecepcion(
    pedido({ recepcion: { estado: "completo", paqueteId: "alb-2026-001", lineas: [] } }), p);
  assert.match(r.avisos.join("\n"), /ya se importó/);
  assert.match(r.avisos.join("\n"), /fecha del albarán \(2026-12-22\)/);
  assert.match(r.avisos.join("\n"), /no cuadra con el total/);
  assert.equal(r.resumen.estado, "completo");         // los avisos no bloquean
});
