import test from "node:test";
import assert from "node:assert/strict";
import worker from "../worker/src/index.js";

// Token falso con la forma de un JWT de Firebase (el Worker solo lee el payload;
// la firma la comprueba Firestore, aquí simulado con fetch).
const b64 = o => Buffer.from(JSON.stringify(o)).toString("base64url");
const tokenDe = uid => `x.${b64({ aud: "biblioteca-cocina", sub: uid, exp: Math.floor(Date.now() / 1000) + 3600 })}.y`;
const peticion = (uid = "uid1") => new Request("https://lector/texto", {
  method: "POST",
  headers: { Origin: "https://biblioteca-cocina.web.app", Authorization: "Bearer " + tokenDe(uid), "Content-Type": "application/json" },
  body: JSON.stringify({ texto: "x".repeat(50) }),
});

function simularFetch({ rol = "editor", uso = 0, respuestaIa = null } = {}) {
  const estado = { anthropic: 0, patch: null };
  globalThis.fetch = async (url, opts = {}) => {
    url = String(url);
    if (url.includes("/permitidos/"))
      return Response.json(rol ? { fields: { rol: { stringValue: rol } } } : { fields: {} });
    if (url.includes("/iaUso/") && (!opts.method || opts.method === "GET"))
      return uso === null ? new Response("no", { status: 404 })
                          : Response.json({ fields: { n: { integerValue: String(uso) } } });
    if (url.includes("/iaUso/")) { estado.patch = JSON.parse(opts.body); return Response.json({}); }
    if (url.includes("api.anthropic.com")) {
      estado.anthropic++;
      return Response.json(respuestaIa || { content: [{ type: "text", text: JSON.stringify({ titulo: "Sopa", ingredientes: ["1 l de agua"], pasos: ["Hervir"] }) }] });
    }
    throw new Error("fetch inesperado: " + url);
  };
  return estado;
}
const env = { ANTHROPIC_API_KEY: "clave-de-prueba", LIMITE_IA_DIA: "60" };

test("/estado anuncia IA y límite", async () => {
  const r = await worker.fetch(new Request("https://lector/estado"), env);
  assert.deepEqual(await r.json(), { ok: true, ia: true, limiteIa: 60 });
});

test("al llegar al límite diario responde 429 sin llamar a Anthropic", async () => {
  const e = simularFetch({ uso: 60 });
  const r = await worker.fetch(peticion(), env);
  assert.equal(r.status, 429);
  assert.match((await r.json()).error, /límite de IA de hoy \(60 usos\)/);
  assert.equal(e.anthropic, 0);
});

test("bajo el límite cuenta el uso y responde", async () => {
  const e = simularFetch({ uso: 59 });
  const r = await worker.fetch(peticion(), env);
  assert.equal(r.status, 200);
  assert.equal(e.anthropic, 1);
  assert.equal(e.patch.fields.n.integerValue, "60");
  assert.equal(e.patch.fields.uid.stringValue, "uid1");
});

test("cuenta legacy sin rol cuenta igual; lectura no usa IA", async () => {
  simularFetch({ rol: null, uso: null });
  let r = await worker.fetch(peticion("uid-legacy"), env);
  assert.equal(r.status, 200);
  simularFetch({ rol: "lectura", uso: 0 });
  r = await worker.fetch(peticion("uid-lectura"), env);
  assert.equal(r.status, 403);
});

const peticionAlbaran = (uid = "uid-albaran") => new Request("https://lector/albaran", {
  method: "POST",
  headers: { Origin: "https://biblioteca-cocina.web.app", Authorization: "Bearer " + tokenDe(uid), "Content-Type": "application/json" },
  body: JSON.stringify({ imagen: "data:image/jpeg;base64,AAAA", tipo: "image/jpeg",
    lineas: [{ producto: "Dorada", cantidad: "70" }, { producto: "Cebolla", cantidad: "2 kg" }] }),
});

test("/albaran devuelve líneas casadas por índice y sanea índices imposibles", async () => {
  simularFetch({ uso: 0, respuestaIa: { content: [{ type: "tool_use", input: { lineas: [
    { producto: "DORADA 800/1000", cantidad: "68 ud", precio: "12,50 €/kg", indice: 0 },
    { producto: "Hielo", cantidad: "1 bolsa", precio: "", indice: 99 },
    { producto: "", cantidad: "3", indice: 1 },
  ] } }] } });
  const r = await worker.fetch(peticionAlbaran(), env);
  assert.equal(r.status, 200);
  const j = await r.json();
  assert.equal(j.lineas.length, 2);
  assert.deepEqual(j.lineas[0], { producto: "DORADA 800/1000", cantidad: "68 ud", precio: "12,50 €/kg", indice: 0 });
  assert.equal(j.lineas[1].indice, -1);          // 99 no existe: no estaba pedido
});

test("/albaran: lectura no usa IA y sin clave avisa de comprobar a mano", async () => {
  simularFetch({ rol: "lectura", uso: 0 });
  let r = await worker.fetch(peticionAlbaran("uid-alb-lectura"), env);
  assert.equal(r.status, 403);
  simularFetch({ uso: 0 });
  r = await worker.fetch(peticionAlbaran("uid-alb-sin-clave"), {});
  assert.equal(r.status, 400);
  assert.match((await r.json()).error, /a mano/);
});
