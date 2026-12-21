import test from "node:test";
import assert from "node:assert/strict";
import { escapeHtml, norm, waNumber, numES, importeLinea, eur, precioNum,
         variacion, alertaPrecio, numero, fmtNum, partirCantidad, validarCopia, cantidadNum, estadoLineaRecepcion,
         precioDifiere, lineasRecepcionDePedido, resumenRecepcion, mensajeReclamacion, marcarCentroWa,
         encabezadoCentroWa, textoListaCompraWa } from "../public/js/util.js";

test("escapeHtml y norm", () => {
  assert.equal(escapeHtml('<a href="x">&'), "&lt;a href=&quot;x&quot;&gt;&amp;");
  assert.equal(norm("Jamón Ibérico Ñ"), "jamon iberico n");
});

test("waNumber normaliza móviles españoles", () => {
  assert.equal(waNumber("600 11 22 33"), "34600112233");
  assert.equal(waNumber("+34 600112233"), "34600112233");
  assert.equal(waNumber("0034600112233"), "34600112233");
  assert.equal(waNumber("12345"), null);
});

test("numES entiende formato español", () => {
  assert.equal(numES("1.234,50"), 1234.5);
  assert.equal(numES("54,50"), 54.5);
  assert.equal(numES("10.5"), 10.5);
  assert.equal(numES("sin número"), null);
});

test("importeLinea: cajas, kilos y sin precio", () => {
  assert.equal(importeLinea("2 cajas", "54,50 €"), 109);
  assert.equal(importeLinea("5 kg", "60,00 € · 12,00 €/kg"), 60);
  assert.equal(importeLinea("3", "10,90 €/kg"), 32.7);
  assert.equal(importeLinea("2 cajas", "sin precio"), null);
  assert.equal(importeLinea("", "54,50 €"), null);
});

test("eur formatea en es-ES", () => {
  assert.match(eur(1234.5), /1234,50\s*€/);
  assert.match(eur(0), /0,00\s*€/);
});

test("precioNum y variacion solo comparan lo comparable", () => {
  assert.deepEqual(precioNum("54,50 € · 10,90 €/kg"), { v: 10.9, unit: true });
  assert.equal(variacion("10,00 €/kg", "11,00 €/kg"), 10);
  assert.equal(variacion("10,00 €/kg", "9,00 €/kg"), -10);
  assert.equal(variacion("10,00 €/kg", "11,00 €"), null);   // unidad distinta
  assert.equal(variacion("10,00 €", "10,04 €"), null);      // redondea a 0
});

test("alertaPrecio respeta el umbral del 10 %", () => {
  assert.equal(alertaPrecio("10,00 €/kg", "10,50 €/kg"), null);
  const a = alertaPrecio("10,00 €/kg", "11,20 €/kg", 10, "2026-12-09");
  assert.equal(a.pct, 12);
  assert.equal(a.fecha, "2026-12-09");
});

test("numero, fmtNum y partirCantidad escalan raciones", () => {
  assert.equal(numero("1 1/2"), 1.5);
  assert.equal(numero("½"), 0.5);
  assert.equal(numero("2,5"), 2.5);
  assert.equal(fmtNum(2.5), "2,5");
  assert.equal(fmtNum(12.4), "12");
  assert.deepEqual(partirCantidad("200 g de harina", 2), ["400", " g de harina"]);
  assert.deepEqual(partirCantidad("1/2 cebolla", 4), ["2", " cebolla"]);
  assert.deepEqual(partirCantidad("sal al gusto", 2), ["", "sal al gusto"]);
});

test("validarCopia acepta formato nuevo y antiguo, rechaza lo demás", () => {
  const nueva = { app: "Biblioteca de cocina", colecciones: { documentos: [{ id: "a" }], eventos: [] } };
  assert.equal(validarCopia(nueva), nueva);
  const antigua = validarCopia({ app: "Biblioteca de cocina", fichas: [{ id: "x" }] });
  assert.deepEqual(antigua.colecciones, { documentos: [{ id: "x" }] });
  assert.throws(() => validarCopia({ app: "Otra", colecciones: {} }), /no parece una copia/);
  assert.throws(() => validarCopia({ app: "Biblioteca de cocina", colecciones: { inventada: [] } }), /desconocida/);
  assert.throws(() => validarCopia({ app: "Biblioteca de cocina", colecciones: { documentos: [{ titulo: "sin id" }] } }), /sin id válido/);
});

test("cantidadNum interpreta cantidades y unidades", () => {
  assert.deepEqual(cantidadNum("10 kg"), { n: 10, unidad: "kg" });
  assert.deepEqual(cantidadNum("2 cajas"), { n: 2, unidad: "caja" });
  assert.deepEqual(cantidadNum("1/2 caja"), { n: 0.5, unidad: "caja" });
  assert.deepEqual(cantidadNum("3"), { n: 3, unidad: "" });
  assert.equal(cantidadNum("2-3 kg"), null);          // rango: manual
  assert.equal(cantidadNum("lo de siempre"), null);
  assert.equal(cantidadNum(""), null);
});

test("estadoLineaRecepcion: ok, falta, sobra, no llegó y manual", () => {
  assert.equal(estadoLineaRecepcion("10 kg", "10 kg"), "ok");
  assert.equal(estadoLineaRecepcion("10 kg", "9,98 kg"), "ok");       // redondeo báscula
  assert.equal(estadoLineaRecepcion("10 kg", "8 kg"), "falta");
  assert.equal(estadoLineaRecepcion("2 cajas", "3 cajas"), "sobra");
  assert.equal(estadoLineaRecepcion("5 kg", "0"), "no-llego");
  assert.equal(estadoLineaRecepcion("10 kg", ""), null);              // sin rellenar
  assert.equal(estadoLineaRecepcion("10 kg", "2 cajas"), null);       // unidades distintas
  assert.equal(estadoLineaRecepcion("lo de siempre", "1 caja"), null);
});

test("precioDifiere compara con cualquier precio del pedido", () => {
  assert.equal(precioDifiere("54,50 € · 10,90 €/kg", "10,90"), false);
  assert.equal(precioDifiere("54,50 € · 10,90 €/kg", "54,50 €"), false);
  assert.equal(precioDifiere("54,50 € · 10,90 €/kg", "11,20"), true);
  assert.equal(precioDifiere("", "11,20"), false);                    // sin precio previo
  assert.equal(precioDifiere("10,00 €", ""), false);                  // sin precio albarán
});

test("lineasRecepcionDePedido incluye productos y extras", () => {
  const ls = lineasRecepcionDePedido({
    lineas: [{ n: "Dorada", f: "800/1000", q: "70", p: "12,00 €/kg" }],
    extra: ["2 kg de cebolla", "hielo"],
  });
  assert.deepEqual(ls[0], { producto: "Dorada (800/1000)", pedida: "70", precio: "12,00 €/kg" });
  assert.deepEqual(ls[1], { producto: "cebolla", pedida: "2 kg", precio: "" });
  assert.deepEqual(ls[2], { producto: "hielo", pedida: "", precio: "" });
});

test("resumenRecepcion y mensajeReclamacion", () => {
  const lineas = [
    { producto: "Dorada", pedida: "70", recibida: "70", estado: "ok" },
    { producto: "Cebolla", pedida: "2 kg", recibida: "1 kg", estado: "falta" },
    { producto: "Hielo", pedida: "1 bolsa", recibida: "0", estado: "no-llego" },
    { producto: "Leche", pedida: "6 l", recibida: "6 l", estado: "ok",
      precio: "1,00 €/l", precioAlbaran: "1,20", precioDifiere: true },
  ];
  const r = resumenRecepcion(lineas);
  assert.equal(r.estado, "incidencias");
  assert.deepEqual([r.ok, r.faltas, r.noLlego, r.precios], [2, 1, 1, 1]);
  assert.equal(resumenRecepcion([{ estado: "ok" }]).estado, "completo");
  const msg = mensajeReclamacion({ contacto: "María López", centro: "Hotel Guadiana",
    fecha: "jueves 10/12", lineas });
  assert.match(msg, /^Hola María,/);
  assert.match(msg, /Falta: Cebolla — pedido 2 kg, recibido 1 kg/);
  assert.match(msg, /No ha llegado: Hielo/);
  assert.match(msg, /Precio distinto: Leche/);
  assert.doesNotMatch(msg, /Dorada/);
});

test("marcarCentroWa: hotel como encabezado destacado", () => {
  const t = "Hola Juan, pedido para Hotel Cumbria (entrega lunes):\n\n- 2 kg · Tomate\n\nGracias.";
  const m = marcarCentroWa(t, "Hotel Cumbria");
  assert.equal(m, "🏨 *HOTEL CUMBRIA*\nHola Juan, pedido (entrega lunes):\n\n- 2 kg · Tomate\n\nGracias.");
  assert.equal(marcarCentroWa(m, "Hotel Cumbria"), m);               // no duplica el encabezado
  // Aunque Jose haya retocado el mensaje y quitado el centro, el encabezado entra igual.
  assert.equal(marcarCentroWa("Hola, pedido:", "Hotel Guadiana"), "🏨 *HOTEL GUADIANA*\nHola, pedido:");
  // Reclamación de recepción: la mención dentro de la frase no se duplica.
  assert.equal(
    marcarCentroWa("Hola María, revisando el pedido de Hotel Guadiana con entrega jueves he visto estas diferencias:", "Hotel Guadiana"),
    "🏨 *HOTEL GUADIANA*\nHola María, revisando el pedido con entrega jueves he visto estas diferencias:");
  // Marca anterior con círculo rojo: se sustituye por el encabezado nuevo.
  assert.equal(
    marcarCentroWa("Hola Juan, pedido para 🔴 *HOTEL CUMBRIA* (entrega lunes):", "Hotel Cumbria"),
    "🏨 *HOTEL CUMBRIA*\nHola Juan, pedido (entrega lunes):");
  assert.equal(encabezadoCentroWa("Hotel Guadiana"), "🏨 *HOTEL GUADIANA*");
  assert.equal(marcarCentroWa(t, ""), t);
});

test("textoListaCompraWa: bloques separados por hotel, sin mezclar", () => {
  const centros = [{ id: "guadiana", name: "Hotel Guadiana" }, { id: "hotel2", name: "Hotel Cumbria" }];
  const txt = textoListaCompraWa([
    { t: "6 kilos · Gambón L2", c: "guadiana" },
    { t: "2 cajas · Cachopo ternera", c: "hotel2" },
    { t: "2 kilos · Gamba blanca", c: "guadiana" },
    { t: "Sal fina", c: "ambos" },
    { t: "Apuntado sin centro", c: "" },
    { t: "   ", c: "guadiana" },
  ], centros);
  assert.equal(txt, [
    "Lista de la compra:",
    "",
    "🏨 *HOTEL GUADIANA*",
    "- 6 kilos · Gambón L2",
    "- 2 kilos · Gamba blanca",
    "",
    "🏨 *HOTEL CUMBRIA*",
    "- 2 cajas · Cachopo ternera",
    "",
    "🏨 *AMBOS CENTROS*",
    "- Sal fina",
    "",
    "🏨 *SIN CENTRO ASIGNADO*",
    "- Apuntado sin centro",
  ].join("\n"));
  // Un solo hotel: un solo bloque, con su encabezado.
  assert.equal(textoListaCompraWa([{ t: "Tomate", c: "hotel2" }], centros),
    "Lista de la compra:\n\n🏨 *HOTEL CUMBRIA*\n- Tomate");
  assert.equal(textoListaCompraWa([], centros), "Lista de la compra:");
});
