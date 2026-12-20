// Biblioteca · lector de recetas en Firebase Functions (2ª gen).
//
// Sustituye al Worker de Cloudflare (biblioteca-recetas.…workers.dev), que las
// operadoras españolas cortan durante los partidos. La app llama a
// https://biblioteca-cocina.web.app/lector/… y Hosting reescribe a esta función
// (ver "rewrites" en firebase.json). El Worker queda como reserva en la app.
//
// La lógica es la misma del Worker (lector-core.mjs, copia de worker/src/index.js):
// token de sesión + lista "permitidos" de Firestore, rol "lectura" sin IA y
// contador iaUso con límite de 60 lecturas/día por usuario.
//
// La clave de Anthropic es un secreto de Firebase Functions (nunca en el repo
// ni en el chat). Se crea desde el PC de Jose:
//   firebase functions:secrets:set ANTHROPIC_API_KEY --project biblioteca-cocina
// Requiere plan Blaze en el proyecto (cuota gratuita amplia; maxInstances bajo
// y límite de IA acotan el gasto; conviene alerta de presupuesto).
import { onRequest } from "firebase-functions/v2/https";
import { defineSecret } from "firebase-functions/params";
import lector from "./lector-core.mjs";

const ANTHROPIC_API_KEY = defineSecret("ANTHROPIC_API_KEY");

export const lectorBiblioteca = onRequest(
  {
    region: "europe-west1",
    secrets: [ANTHROPIC_API_KEY],
    maxInstances: 3,          // techo de gasto: el lector es de uso personal
    memory: "512MiB",
    timeoutSeconds: 120,      // por Hosting el corte es 60 s; directo (run.app) llega a 120
    cors: false,              // el CORS lo pone el núcleo, igual que en el Worker
  },
  async (req, res) => {
    const url = new URL(req.originalUrl || req.url, "https://biblioteca-cocina.web.app");
    // Hosting pasa la ruta entera (/lector/estado); el núcleo espera /estado.
    url.pathname = url.pathname.replace(/^\/lector(?=\/|$)/, "") || "/";
    const cabeceras = new Headers();
    for (const [k, v] of Object.entries(req.headers || {})) {
      if (v != null) cabeceras.set(k, Array.isArray(v) ? v.join(", ") : String(v));
    }
    const init = { method: req.method, headers: cabeceras };
    if (req.method !== "GET" && req.method !== "HEAD" && req.rawBody && req.rawBody.length)
      init.body = req.rawBody;
    const respuesta = await lector.fetch(new Request(url, init), {
      ANTHROPIC_API_KEY: (ANTHROPIC_API_KEY.value() || "").trim(),
      MODELO: "claude-haiku-5-5",
      LIMITE_IA_DIA: "60",
    });
    respuesta.headers.forEach((v, k) => res.set(k, v));
    res.status(respuesta.status).send(Buffer.from(await respuesta.arrayBuffer()));
  },
);
