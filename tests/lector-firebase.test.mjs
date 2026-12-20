import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import lector from "../functions/lector-core.mjs";

// El núcleo de la Firebase Function es copia del Worker: misma lógica, mismo
// candado (token + permitidos), mismo rol lectura sin IA y mismo contador 60.
const b64 = o => Buffer.from(JSON.stringify(o)).toString("base64url");
const tokenDe = uid => `x.${b64({ aud: "biblioteca-cocina", sub: uid, exp: Math.floor(Date.now() / 1000) + 3600 })}.y`;
const peticion = (uid = "uid1") => new Request("https://biblioteca-cocina.web.app/texto", {
  method: "POST",
  headers: { Origin: "https://biblioteca-cocina.web.app", Authorization: "Bearer " + tokenDe(uid), "Content-Type": "application/json" },
  body: JSON.stringify({ texto: "x".repeat(50) }),
});
const env = { ANTHROPIC_API_KEY: "clave-de-prueba", MODELO: "claude-haiku-5-5", LIMITE_IA_DIA: "60" };

function simularFetch({ rol = "editor", uso = 0 } = {}) {
  const estado = { anthropic: 0 };
  globalThis.fetch = async (url, opts = {}) => {
    url = String(url);
    if (url.includes("/permitidos/"))
      return Response.json({ fields: { rol: { stringValue: rol } } });
    if (url.includes("/iaUso/") && (!opts.method || opts.method === "GET"))
      return Response.json({ fields: { n: { integerValue: String(uso) } } });
    if (url.includes("/iaUso/")) return Response.json({});
    if (url.includes("api.anthropic.com")) {
      estado.anthropic++;
      return Response.json({ content: [{ type: "text", text: JSON.stringify({ titulo: "Sopa", ingredientes: ["1 l de agua"], pasos: ["Hervir"] }) }] });
    }
    throw new Error("fetch inesperado: " + url);
  };
  return estado;
}

test("Firebase /estado anuncia IA y límite 60", async () => {
  const r = await lector.fetch(new Request("https://biblioteca-cocina.web.app/estado"), env);
  assert.deepEqual(await r.json(), { ok: true, ia: true, limiteIa: 60 });
});

test("Firebase sin sesión responde 401", async () => {
  const r = await lector.fetch(new Request("https://biblioteca-cocina.web.app/texto", { method: "POST", body: "{}" }), env);
  assert.equal(r.status, 401);
});

test("Firebase rol lectura no gasta IA (403)", async () => {
  simularFetch({ rol: "lectura" });
  const r = await lector.fetch(peticion("uid-lectura"), env);
  assert.equal(r.status, 403);
});

test("Firebase al llegar a 60 responde 429 sin llamar a Anthropic", async () => {
  const estado = simularFetch({ uso: 60 });
  const r = await lector.fetch(peticion("uid-tope"), env);
  assert.equal(r.status, 429);
  assert.equal(estado.anthropic, 0);
});

test("el núcleo Firebase coincide con el Worker salvo textos de plataforma", () => {
  // Desde el código (sin la cabecera de comentarios de cada archivo).
  const normalizar = s => s
    .slice(s.indexOf("const PROYECTO"))
    .replace(/en el secreto de Firebase|en Cloudflare|de Firebase/g, "PLATAFORMA")
    .replace(/\s+/g, " ")
    .trim();
  const worker = readFileSync(new URL("../worker/src/index.js", import.meta.url), "utf8");
  const core = readFileSync(new URL("../functions/lector-core.mjs", import.meta.url), "utf8");
  assert.equal(normalizar(core), normalizar(worker));
});

test("firebase.json reescribe /lector/** a la función en europe-west1", () => {
  const d = JSON.parse(readFileSync(new URL("../firebase.json", import.meta.url), "utf8"));
  assert.deepEqual(d.hosting.rewrites, [
    { source: "/lector/**", function: { functionId: "lectorBiblioteca", region: "europe-west1" } },
  ]);
  assert.equal(d.functions[0].source, "functions");
});

test("la app usa web.app/lector por defecto y workers.dev solo de reserva", () => {
  const app = readFileSync(new URL("../public/js/app.js", import.meta.url), "utf8");
  assert.match(app, /LECTOR_DEFECTO = "https:\/\/biblioteca-cocina\.web\.app\/lector"/);
  assert.match(app, /LECTOR_RESERVA = "https:\/\/biblioteca-recetas\.luengof67\.workers\.dev"/);
  assert.match(app, /workers\\\.dev\$\/i\.test\(guardada\) \? LECTOR_DEFECTO/);
});
