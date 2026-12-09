import test from "node:test";
import assert from "node:assert/strict";
import { escapeHtml, norm, waNumber, numES, importeLinea, eur, precioNum,
         variacion, alertaPrecio, numero, fmtNum, partirCantidad, validarCopia } from "../public/js/util.js";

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
