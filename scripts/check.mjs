// Comprobaciones rápidas sin dependencias (Fase 4): sintaxis JS, JSON válido,
// reglas con llaves equilibradas y referencias de index.html/sw.js existentes.
// No despliega nada ni toca Firebase: es el mismo chequeo que corre en CI.
import { execFileSync } from "node:child_process";
import { readFileSync, existsSync } from "node:fs";

let fallos = 0;
const ok = (cond, msg) => { console.log((cond ? "✓ " : "✗ ") + msg); if (!cond) fallos++; };

for (const f of ["public/js/app.js", "public/js/util.js", "public/sw.js", "worker/src/index.js", "functions/index.js", "functions/lector-core.mjs", "windows/main.js", "windows/preload.js"]) {
  try { execFileSync(process.execPath, ["--check", f], { stdio: "pipe" }); ok(true, `sintaxis ${f}`); }
  catch (e) { ok(false, `sintaxis ${f}\n${e.stderr}`); }
}

for (const f of ["package.json", "firebase.json", "capacitor.config.json", "cors.json",
                 "public/manifest.webmanifest", "public/js/package.json", "worker/package.json", "functions/package.json", "windows/package.json"]) {
  try { JSON.parse(readFileSync(f, "utf8")); ok(true, `JSON ${f}`); }
  catch (e) { ok(false, `JSON ${f}: ${e.message}`); }
}

for (const f of ["firestore.rules", "storage.rules"]) {
  const s = readFileSync(f, "utf8");
  const abre = (s.match(/\{/g) || []).length, cierra = (s.match(/\}/g) || []).length;
  ok(abre === cierra && abre > 0, `llaves equilibradas en ${f} (${abre}/${cierra})`);
}
const reglas = readFileSync("firestore.rules", "utf8");
for (const col of ["permitidos", "documentos", "pedidos", "compra", "eventos", "prepFichas", "prepTareas", "iaUso"])
  ok(reglas.includes(`match /${col}/`), `reglas Firestore cubren ${col}`);

const html = readFileSync("public/index.html", "utf8");
for (const ref of ["css/app.css", "js/app.js", "manifest.webmanifest", "icon-192.png"])
  ok(html.includes(ref) && existsSync("public/" + ref), `index.html referencia ${ref} y existe`);
ok(!/<style>/.test(html) && !/<script type="module">/.test(html), "index.html sin CSS/JS incrustados");

const sw = readFileSync("public/sw.js", "utf8");
for (const ref of ["./css/app.css", "./js/app.js", "./js/util.js"])
  ok(sw.includes(ref), `service worker cachea ${ref}`);

if (fallos) { console.error(`\n${fallos} comprobación(es) fallaron.`); process.exit(1); }
console.log("\nTodo correcto.");
