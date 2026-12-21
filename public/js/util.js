/* Biblioteca · Cocina — funciones puras (sin DOM ni Firebase).
   Extraídas de app.js en la Fase 4 para poder probarlas con node:test
   (tests/util.test.mjs). No añadas aquí nada que toque document/window. */

export const UMBRAL_ALERTA_PRECIO = 10;   // % de variación que genera alerta de precio
export const COLECCIONES_COPIA = ["documentos", "eventos", "pedidos", "compra", "prepFichas", "prepTareas"];

export function escapeHtml(s){return String(s??"").replace(/[&<>"']/g,m=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[m]));}
export const norm = s => String(s??"").normalize("NFD").replace(/[̀-ͯ]/g,"").toLowerCase();
export function waNumber(phone){
  const digits = String(phone||"").replace(/\D/g,"");
  if(/^[67]\d{8}$/.test(digits)) return "34"+digits;                 // móvil español
  if(/^34[67]\d{8}$/.test(digits)) return digits;
  if(/^\+/.test(String(phone).trim()) && digits.length>=10) return digits;
  if(/^00\d{10,}$/.test(digits)) return digits.slice(2);
  return null;
}

export const CAMPOS_FECHA = ["createdAt", "updatedAt", "creadoEn", "editadoEn", "borradoEn", "hechoAt"];
export function validarCopia(copia){
  if(!copia || typeof copia !== "object") throw new Error("El archivo no es una copia válida.");
  // Formato antiguo (solo fichas): se acepta como documentos.
  if(Array.isArray(copia.fichas) && !copia.colecciones) copia = { ...copia, colecciones: { documentos: copia.fichas } };
  if(copia.app !== "Biblioteca de cocina" || !copia.colecciones || typeof copia.colecciones !== "object")
    throw new Error("El archivo no parece una copia de la Biblioteca.");
  for(const nombre of Object.keys(copia.colecciones)){
    if(!COLECCIONES_COPIA.includes(nombre)) throw new Error(`Colección desconocida en la copia: ${nombre}`);
    const arr = copia.colecciones[nombre];
    if(!Array.isArray(arr)) throw new Error(`La colección ${nombre} no es una lista.`);
    for(const d of arr)
      if(!d || typeof d !== "object" || typeof d.id !== "string" || !d.id || d.id.includes("/"))
        throw new Error(`Hay un documento sin id válido en ${nombre}. No se ha restaurado nada.`);
  }
  return copia;
}

/* ---- Importe estimado ---- */
// "1.234,50" -> 1234.5 · "54,50" -> 54.5 · "10.5" -> 10.5
export function numES(t){
  t = String(t||"").trim();
  if(/,/.test(t)) t = t.replace(/\./g,"").replace(",",".");
  const v = parseFloat(t); return isFinite(v) ? v : null;
}
export const UNI_Q = s => { const m = /\b(kg|kilos?|l|litros?|ud|uds|unidad(?:es)?)\b/i.exec(s||""); if(!m) return ""; const u = m[1].toLowerCase(); return u.startsWith("k") ? "kg" : u.startsWith("l") ? "l" : "ud"; };
/* Importe de una línea: cantidad × precio.
   - Si la cantidad lleva unidad (5 kg) y hay precio por esa unidad (€/kg), se usa ese.
   - Si no, el primer importe del precio (el de la caja/bandeja), por ejemplo 2 cajas × 54,50 €. */
export function importeLinea(q, precio){
  const mq = /\d+(?:[.,]\d+)?/.exec(q||""); if(!mq) return null;
  const qn = numES(mq[0]); if(!qn) return null;
  const uni = /(\d[\d.]*(?:,\d+)?)\s*€\s*\/\s*(kg|l|ud)/i.exec(precio||"");
  const pri = /(\d[\d.]*(?:,\d+)?)\s*€/.exec(precio||"");
  if(!pri) return null;
  const uq = UNI_Q(q);
  if(uni && (uq === uni[2].toLowerCase() || uni.index === pri.index)) return qn * numES(uni[1]);
  return qn * numES(pri[1]);
}
export const eur = n => (Math.round(n*100)/100).toLocaleString("es-ES",{minimumFractionDigits:2, maximumFractionDigits:2}) + " €";

export const euros = n => (Math.round(n*100)/100).toLocaleString("es-ES",{minimumFractionDigits:2, maximumFractionDigits:2}) + " €";
export const UNI = { kg:"kg", litro:"L", unidad:"ud" };
/* Número de un precio escrito ("54,50 € · 10,90 €/kg"). Si hay precio por kg/L/ud se usa ese,
   que es el comparable entre formatos; si no, el primer importe. */
export function precioNum(txt){
  const t = String(txt||"");
  const uni = /([\d.]+(?:,\d+)?|\d+(?:\.\d+)?)\s*€\s*\/\s*(kg|l|ud)/i.exec(t);
  const m = uni || /([\d.]+(?:,\d+)?|\d+(?:\.\d+)?)\s*€?/.exec(t);
  if(!m) return null;
  let n = m[1];
  n = n.includes(",") ? n.replace(/\./g,"").replace(",",".") : n;
  const v = parseFloat(n);
  return isFinite(v) && v > 0 ? { v, unit: !!uni } : null;
}
// Variación entre dos precios: "+8 %" / "−3 %", solo si son comparables.
export function variacion(antes, ahora){
  const a = precioNum(antes), b = precioNum(ahora);
  if(!a || !b || a.unit !== b.unit) return null;
  const pct = Math.round((b.v - a.v) / a.v * 100);
  return pct === 0 ? null : pct;
}
export const varHtml = pct => pct == null ? "" : `<span class="var ${pct > 0 ? "sube" : "baja"}">${pct > 0 ? "↑ +" : "↓ −"}${Math.abs(pct)} %</span>`;
/* Alerta si el precio varía al menos UMBRAL_ALERTA_PRECIO % (Fase 3). */
export function alertaPrecio(antes, ahora, umbral = UMBRAL_ALERTA_PRECIO, fecha = new Date().toISOString().slice(0, 10)){
  const pct = variacion(antes, ahora);
  return pct !== null && Math.abs(pct) >= umbral
    ? { antes: String(antes), ahora: String(ahora), pct, fecha } : null;
}
export const numTxt = n => n === Math.round(n) ? String(n) : n.toLocaleString("es-ES",{maximumFractionDigits:2});

export const FRAC = {"½":.5,"¼":.25,"¾":.75,"⅓":1/3,"⅔":2/3,"⅛":.125};
export function numero(s){
  s = s.trim();
  let m;
  if((m = s.match(/^(\d+)\s+(\d+)\/(\d+)$/))) return +m[1] + m[2]/m[3];
  if((m = s.match(/^(\d+)\/(\d+)$/))) return m[1]/m[2];
  if((m = s.match(/^(\d+)\s*([½¼¾⅓⅔⅛])$/))) return +m[1] + FRAC[m[2]];
  if(FRAC[s]) return FRAC[s];
  return parseFloat(s.replace(",", "."));
}
export function fmtNum(n){
  if(n >= 10) return String(Math.round(n));
  const r = Math.round(n*10)/10;
  return String(r).replace(".", ",");
}
export const RE_CANT = /^((?:\d+\s+\d+\/\d+)|(?:\d+\/\d+)|(?:\d+\s*[½¼¾⅓⅔⅛])|[½¼¾⅓⅔⅛]|(?:\d+(?:[.,]\d+)?))(\s*(?:-|a)\s*(\d+(?:[.,]\d+)?))?(?=\s|[a-zA-Záéíóúñ]|$)/;
// Devuelve [cantidad (escalada o no), resto de la línea]
export function partirCantidad(linea, f=1){
  const m = linea.match(RE_CANT);
  if(!m) return ["", linea];
  const a = numero(m[1]);
  if(!isFinite(a)) return ["", linea];
  let q = f===1 ? m[1] : fmtNum(a*f);
  if(m[3]) q += "-" + (f===1 ? m[3] : fmtNum(numero(m[3])*f));
  return [q, linea.slice(m[0].length)];
}


/* ---- Comprobación de recepción de pedidos ----
   Compara lo pedido (líneas del pedido enviado) con lo recibido/albarán.
   Estados de línea: "ok" | "falta" | "sobra" | "no-llego".
   Estado del pedido: "completo" | "incidencias" (sin recepcion = sin comprobar). */
const UNIDADES_CANT = {
  kg:"kg", kilo:"kg", kilos:"kg", g:"g", gr:"g", gramos:"g",
  l:"l", litro:"l", litros:"l", ml:"ml", cl:"cl",
  ud:"ud", uds:"ud", unidad:"ud", unidades:"ud",
  caja:"caja", cajas:"caja", bandeja:"bandeja", bandejas:"bandeja",
  bolsa:"bolsa", bolsas:"bolsa", paquete:"paquete", paquetes:"paquete",
  pieza:"pieza", piezas:"pieza", docena:"docena", docenas:"docena",
};
/* Cantidad interpretable al principio del texto: { n, unidad } o null.
   "10 kg" -> {n:10,unidad:"kg"} · "2 cajas" -> {n:2,unidad:"caja"} · "1/2 caja" -> 0.5
   Rangos ("2-3 kg") y textos sin número devuelven null: comparación manual. */
export function cantidadNum(txt){
  const t = String(txt ?? "").trim();
  if(!t) return null;
  const m = t.match(RE_CANT);
  if(!m || m[3]) return null;                    // sin número o rango: no comparable
  const n = numero(m[1]);
  if(!isFinite(n)) return null;
  const resto = t.slice(m[0].length).trim().toLowerCase();
  const palabra = (resto.match(/^[a-záéíóúñ]+/) || [""])[0];
  return { n, unidad: UNIDADES_CANT[palabra] || "" };
}
/* Estado automático de una línea, o null si no se puede comparar
   (cantidad no interpretable o unidades distintas: lo decide Jose a mano).
   Recibida vacía = aún sin rellenar (null); recibida 0 = no llegó. */
export function estadoLineaRecepcion(pedida, recibida){
  if(String(recibida ?? "").trim() === "") return null;
  const p = cantidadNum(pedida), r = cantidadNum(recibida);
  if(!p || !r) return null;
  if(p.unidad && r.unidad && p.unidad !== r.unidad) return null;
  if(r.n === 0 && p.n > 0) return "no-llego";
  const tol = Math.max(0.01, p.n * 0.005);       // redondeos de báscula: 0,5 %
  if(Math.abs(r.n - p.n) <= tol) return "ok";
  return r.n < p.n ? "falta" : "sobra";
}
/* Todos los importes escritos en un precio ("54,50 € · 10,90 €/kg" -> [54.5, 10.9]). */
export function preciosDe(txt){
  const out = [];
  for(const m of String(txt ?? "").matchAll(/([\d.]+(?:,\d+)?|\d+(?:\.\d+)?)\s*€/g)){
    const v = numES(m[1]); if(v != null && v > 0) out.push(v);
  }
  return out;
}
/* ¿El precio del albarán difiere de cualquiera de los del pedido?
   Sin precio en el pedido o sin precio en el albarán: no hay aviso (false). */
export function precioDifiere(precioPedido, precioAlbaran){
  const alb = numES(String(precioAlbaran ?? "").replace(/€.*$/, ""));
  if(alb == null || alb <= 0) return false;
  const precios = preciosDe(precioPedido);
  if(!precios.length) return false;
  return !precios.some(v => Math.abs(v - alb) <= 0.005);
}
/* Líneas comprobables de un pedido guardado: las de productos y las extra
   escritas a mano ("2 kg de cebolla" -> pedida "2 kg", producto "de cebolla"→"cebolla"). */
export function lineasRecepcionDePedido(p){
  const lineas = (p.lineas || []).map(l => ({
    producto: [l.n, l.f ? `(${l.f})` : ""].filter(Boolean).join(" "),
    pedida: l.q || "", precio: l.p || "",
  }));
  for(const x of (p.extra || [])){
    let [q, resto] = partirCantidad(String(x).trim());
    const uni = q && resto.match(/^\s*(kg|kilos?|g|gr|l|litros?|ml|cl|uds?|unidades?|cajas?|bandejas?|bolsas?|paquetes?|piezas?|docenas?)\b/i);
    if(uni){ q = `${q} ${uni[1].toLowerCase()}`; resto = resto.slice(uni[0].length); }
    const producto = (q ? resto.replace(/^\s*(de\s+)?/i, "") : String(x)).trim() || String(x);
    lineas.push({ producto, pedida: q || "", precio: "" });
  }
  return lineas;
}
/* Resumen de una comprobación: estado global y conteos por incidencia. */
export function resumenRecepcion(lineas){
  const r = { estado: "completo", ok: 0, faltas: 0, sobras: 0, noLlego: 0, precios: 0, total: lineas.length };
  for(const l of lineas){
    if(l.estado === "ok") r.ok++;
    else if(l.estado === "falta") r.faltas++;
    else if(l.estado === "sobra") r.sobras++;
    else if(l.estado === "no-llego") r.noLlego++;
    if(l.precioDifiere) r.precios++;
  }
  if(r.faltas || r.sobras || r.noLlego || r.precios) r.estado = "incidencias";
  return r;
}
/* Mensaje cortés de reclamación para WhatsApp/copiar. No envía nada. */
export function mensajeReclamacion({ prov = "", contacto = "", centro = "", fecha = "", lineas = [] } = {}){
  const saludo = contacto ? `Hola ${String(contacto).split(/\s+/)[0]},` : "Hola,";
  const cab = `revisando el pedido${centro ? ` de ${centro}` : ""}${fecha ? ` con entrega ${fecha}` : ""} he visto estas diferencias:`;
  const detalle = [];
  for(const l of lineas){
    if(l.estado === "no-llego") detalle.push(`- No ha llegado: ${l.producto} (pedido: ${l.pedida || "—"})`);
    else if(l.estado === "falta") detalle.push(`- Falta: ${l.producto} — pedido ${l.pedida}, recibido ${l.recibida}`);
    else if(l.estado === "sobra") detalle.push(`- Ha llegado de más: ${l.producto} — pedido ${l.pedida || "—"}, recibido ${l.recibida}`);
    if(l.precioDifiere) detalle.push(`- Precio distinto: ${l.producto} — en el pedido ${l.precio}, en el albarán ${l.precioAlbaran}`);
  }
  return `${saludo} ${cab}\n\n${detalle.join("\n")}\n\n¿Me lo puedes revisar, por favor? Gracias.`;
}

/* ---- Centro destacado en WhatsApp ----
   El hotel va como encabezado propio, en mayúsculas y negrita de WhatsApp,
   para ver de un vistazo si el pedido es de Guadiana o de Cumbria. Si el
   texto ya nombraba el centro dentro de la frase, esa mención se retira para
   no duplicarla; el resto del mensaje, aunque lo haya retocado Jose, se
   conserva tal cual. */
export function encabezadoCentroWa(centro){
  centro = String(centro ?? "").trim();
  return centro ? `🏨 *${centro.toLocaleUpperCase("es-ES")}*` : "";
}
const escaparRegExp = s => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
export function marcarCentroWa(txt, centro){
  txt = String(txt ?? "").trim(); centro = String(centro ?? "").trim();
  if(!centro) return txt;
  const encabezado = encabezadoCentroWa(centro);
  if(txt.includes(encabezado)) return txt;
  const nombre = escaparRegExp(centro);
  const cuerpo = txt
    // Marca anterior (🔴 *HOTEL…*) dentro de la frase: vuelve a texto plano
    // para poder retirar la mención igual que las demás.
    .replace(new RegExp(`🔴\\s*\\*${nombre}\\*`, "i"), centro)
    .replace(new RegExp(`\\b(pedido\\s+para|pedido\\s+de)\\s+${nombre}\\b`, "i"), "pedido")
    .trim();
  return cuerpo ? `${encabezado}\n${cuerpo}` : encabezado;
}
/* Lista de la compra para enviar/compartir: un bloque por centro, con su
   encabezado, sin mezclar Guadiana y Cumbria en la misma lista. Lo apuntado
   para ambos centros va en su propio bloque (no se duplica en los dos
   hoteles) y lo que no tenga centro conocido no se asigna a ninguno. */
export function textoListaCompraWa(items = [], centros = []){
  const bloques = [];
  const bloque = (titulo, lineas) => {
    if(lineas.length) bloques.push(`${encabezadoCentroWa(titulo)}\n${lineas.map(t => `- ${t}`).join("\n")}`);
  };
  const textoDe = it => String((it && it.t) ?? "").trim();
  for(const c of centros)
    bloque(c.name, items.filter(it => it && it.c === c.id).map(textoDe).filter(Boolean));
  bloque("Ambos centros", items.filter(it => it && it.c === "ambos").map(textoDe).filter(Boolean));
  const conocidos = new Set([...centros.map(c => c.id), "ambos"]);
  bloque("Sin centro asignado", items.filter(it => it && !conocidos.has(it.c)).map(textoDe).filter(Boolean));
  return bloques.length ? `Lista de la compra:\n\n${bloques.join("\n\n")}` : "Lista de la compra:";
}

/* ---- Recepción única: paquete común v1 de albarán ----
   Otra app (ComparaPrecios/TRAZA/…) ya leyó el albarán una vez y lo exporta
   como JSON; aquí se coteja contra el pedido SIN volver a leerlo con IA.
   Formato v1 (ver docs/recepcion-unica.md):
   { version:1, tipo:"recepcion-albaran", id, centroId:"guadiana"|"cumbria",
     proveedor:{ nombre }, fecha, numeroAlbaran,
     lineas:[{ producto, cantidad, unidad, precioUnitario, importe, lote, caducidad }],
     totalBase, iva, total, creadoEn }
   Aditivo: no cambia el formato guardado de pedidos ni de recepcion; los
   campos extra que se guarden (origen, paqueteId, lote…) los ignoran las
   versiones anteriores y firestore.rules ya los admite dentro de recepcion. */
/* El paquete usa "cumbria"; en Biblioteca ese centro se guarda como "hotel2"
   desde siempre (CENTROS en app.js). No renombrar ninguno de los dos lados. */
export const CENTRO_PAQUETE_A_BIBLIOTECA = { guadiana: "guadiana", cumbria: "hotel2" };
const CENTRO_PEDIDO_ANTIGUO = "guadiana";   // pedidos antiguos sin centro = Guadiana

const esFechaISO = s => /^\d{4}-\d{2}-\d{2}([T ]\d{2}:\d{2}(:\d{2}(\.\d+)?)?(Z|[+-]\d{2}:?\d{2})?)?$/.test(s);
/* Número del paquete: acepta número JSON o texto numérico ("1.234,50"). */
function numeroPaquete(v, campo, { obligatorio = false } = {}){
  if(v == null || v === ""){
    if(obligatorio) throw new Error(`Al paquete le falta ${campo}.`);
    return null;
  }
  const n = typeof v === "number" ? v : numES(String(v).replace(/€.*$/, ""));
  if(n == null || !isFinite(n) || n < 0)
    throw new Error(`El campo ${campo} del paquete no es un número válido: ${JSON.stringify(v)}`);
  return n;
}
function textoPaquete(v, campo, max, { obligatorio = false } = {}){
  if(v == null || String(v).trim() === ""){
    if(obligatorio) throw new Error(`Al paquete le falta ${campo}.`);
    return "";
  }
  const s = String(v).trim();
  if(s.length > max) throw new Error(`El campo ${campo} del paquete es demasiado largo.`);
  return s;
}
/* Valida y normaliza un paquete v1. Lanza Error con mensaje claro si no vale;
   no toca nada. Los campos desconocidos se ignoran (compatibilidad v1). */
export function validarPaqueteRecepcion(p){
  if(!p || typeof p !== "object" || Array.isArray(p))
    throw new Error("El archivo no es un paquete de recepción válido.");
  if(p.tipo !== "recepcion-albaran")
    throw new Error(`Este archivo no es un paquete de recepción (tipo: ${JSON.stringify(p.tipo ?? null)}).`);
  if(p.version !== 1)
    throw new Error(`Versión de paquete no soportada: ${JSON.stringify(p.version ?? null)} (esta app entiende la 1).`);
  const centroId = textoPaquete(p.centroId, "centroId", 40, { obligatorio: true }).toLowerCase();
  if(!CENTRO_PAQUETE_A_BIBLIOTECA[centroId])
    throw new Error(`centroId desconocido en el paquete: ${JSON.stringify(p.centroId)} (debe ser "guadiana" o "cumbria").`);
  const proveedorNombre = textoPaquete(p.proveedor && p.proveedor.nombre, "proveedor.nombre", 200, { obligatorio: true });
  const fecha = textoPaquete(p.fecha, "fecha", 40, { obligatorio: true });
  if(!esFechaISO(fecha)) throw new Error(`La fecha del paquete no es válida: ${JSON.stringify(p.fecha)} (se espera AAAA-MM-DD).`);
  if(!Array.isArray(p.lineas) || !p.lineas.length)
    throw new Error("El paquete no trae líneas de albarán.");
  if(p.lineas.length > 500) throw new Error("El paquete trae más de 500 líneas; no se ha importado nada.");
  const lineas = p.lineas.map((l, i) => {
    if(!l || typeof l !== "object") throw new Error(`La línea ${i + 1} del paquete no es válida.`);
    const caducidad = textoPaquete(l.caducidad, `caducidad de la línea ${i + 1}`, 40);
    if(caducidad && !esFechaISO(caducidad))
      throw new Error(`La caducidad de la línea ${i + 1} no es una fecha válida: ${JSON.stringify(l.caducidad)}.`);
    return {
      producto: textoPaquete(l.producto, `producto de la línea ${i + 1}`, 300, { obligatorio: true }),
      cantidad: numeroPaquete(l.cantidad, `cantidad de la línea ${i + 1}`, { obligatorio: true }),
      unidad: textoPaquete(l.unidad, `unidad de la línea ${i + 1}`, 30).toLowerCase(),
      precioUnitario: numeroPaquete(l.precioUnitario, `precioUnitario de la línea ${i + 1}`),
      importe: numeroPaquete(l.importe, `importe de la línea ${i + 1}`),
      lote: textoPaquete(l.lote, `lote de la línea ${i + 1}`, 100),
      caducidad: caducidad.slice(0, 10),
    };
  });
  return {
    version: 1, tipo: "recepcion-albaran",
    id: textoPaquete(p.id, "id", 200, { obligatorio: true }),
    centroId, centro: CENTRO_PAQUETE_A_BIBLIOTECA[centroId],
    proveedor: { nombre: proveedorNombre },
    fecha: fecha.slice(0, 10),
    numeroAlbaran: textoPaquete(p.numeroAlbaran, "numeroAlbaran", 100),
    lineas,
    totalBase: numeroPaquete(p.totalBase, "totalBase"),
    iva: numeroPaquete(p.iva, "iva"),
    total: numeroPaquete(p.total, "total"),
    creadoEn: textoPaquete(p.creadoEn, "creadoEn", 40),
  };
}
/* ¿El proveedor del paquete es el del pedido? Sin acentos ni mayúsculas;
   vale la igualdad o que un nombre contenga al otro ("Serrano" ⊂
   "Carnes Serrano"), para no bloquear por grafías cortas de cada app. */
export function proveedorCoincide(nombrePaquete, nombrePedido){
  const a = norm(nombrePaquete).replace(/\s+/g, " ").trim();
  const b = norm(nombrePedido).replace(/\s+/g, " ").trim();
  if(!a || !b) return false;
  return a === b || (a.length >= 4 && b.includes(a)) || (b.length >= 4 && a.includes(b));
}
const PALABRAS_VACIAS = new Set(["de", "del", "la", "el", "los", "las", "con", "sin", "en", "y", "a"]);
const tokensProducto = s => norm(s).replace(/\([^)]*\)/g, " ").split(/[^a-z0-9]+/)
  .filter(t => t.length > 1 && !PALABRAS_VACIAS.has(t));
/* Parecido entre el producto pedido y el del albarán: 1 exacto, 0 sin relación.
   El formato entre paréntesis del pedido ("Dorada (800/1000)") no cuenta. */
export function parecidoProducto(pedido, albaran){
  const a = norm(pedido).replace(/\([^)]*\)/g, " ").replace(/\s+/g, " ").trim();
  const b = norm(albaran).replace(/\s+/g, " ").trim();
  if(!a || !b) return 0;
  if(a === b) return 1;
  if(a.includes(b) || b.includes(a)) return 0.9;
  const ta = new Set(tokensProducto(pedido)), tb = new Set(tokensProducto(albaran));
  if(!ta.size || !tb.size) return 0;
  const comunes = [...ta].filter(t => tb.has(t)).length;
  return comunes / Math.max(ta.size, tb.size);   // el cotejo exige > 1/2 en común
}
const fmtCantidadPaquete = n => String(Math.round(n * 1000) / 1000).replace(".", ",");
const fmtPrecioPaquete = n => String(Math.round(n * 10000) / 10000).replace(".", ",");
const unidadCanonica = u => UNIDADES_CANT[norm(u).trim()] || norm(u).trim();
/* Agrupa líneas del paquete que caen en el mismo destino (misma línea pedida
   o mismo producto no pedido) y misma unidad: dos lotes del mismo producto
   suman cantidad en vez de contar el segundo como sobra. */
function agruparLineasPaquete(items){
  const grupos = new Map();
  for(const it of items){
    const clave = `${it.destino}|${unidadCanonica(it.linea.unidad)}`;
    if(!grupos.has(clave)) grupos.set(clave, { destino: it.destino, lineas: [] });
    grupos.get(clave).lineas.push(it.linea);
  }
  return [...grupos.values()].map(g => {
    const ls = g.lineas;
    const cantidad = ls.reduce((s, l) => s + l.cantidad, 0);
    const importe = ls.every(l => l.importe != null) ? ls.reduce((s, l) => s + l.importe, 0) : null;
    const precios = [...new Set(ls.map(l => l.precioUnitario).filter(v => v != null))];
    // Precio único si todas coinciden; si no, el medio ponderado por importe.
    const precioUnitario = precios.length === 1 ? precios[0]
      : (importe != null && cantidad > 0 ? importe / cantidad : null);
    const unir = campo => [...new Set(ls.map(l => l[campo]).filter(Boolean))].join(", ");
    return { destino: g.destino, producto: ls[0].producto, cantidad,
      unidad: unidadCanonica(ls[0].unidad) || ls[0].unidad,
      precioUnitario, preciosVarios: precios.length > 1, importe,
      lote: unir("lote"), caducidad: unir("caducidad"), nLineas: ls.length };
  });
}
/* Coteja un paquete ya validado contra un pedido guardado.
   - Centro o proveedor distintos: lanza Error y no se aplica nada (nunca se
     mezclan centros ni proveedores).
   - Devuelve líneas en el mismo formato que usa el modal de recepción
     ({producto,pedida,precio,recibida,manual,precioAlbaran,leida,…}), el
     resumen con incidencias y avisos (totales que no cuadran, fecha distinta
     de la entrega, paquete ya importado antes…). No guarda ni envía nada:
     Jose revisa en el modal y pulsa «Guardar recepción» como siempre. */
export function cotejarPaqueteRecepcion(pedido, paquete){
  const centroPedido = pedido.centro || CENTRO_PEDIDO_ANTIGUO;
  if(paquete.centro !== centroPedido)
    throw new Error(`El paquete es de ${paquete.centroId === "cumbria" ? "Hotel Cumbria" : "Hotel Guadiana"} y este pedido es de otro centro. No se ha aplicado nada.`);
  if(!proveedorCoincide(paquete.proveedor.nombre, pedido.prov))
    throw new Error(`El paquete es del proveedor «${paquete.proveedor.nombre}» y este pedido es de «${pedido.prov || "—"}». No se ha aplicado nada.`);

  const avisos = [];
  if(pedido.recepcion && pedido.recepcion.paqueteId === paquete.id)
    avisos.push("Este mismo paquete ya se importó en este pedido; se vuelve a cotejar por si quieres corregirlo.");
  if(pedido.entregaISO && paquete.fecha !== pedido.entregaISO)
    avisos.push(`La fecha del albarán (${paquete.fecha}) no es la de entrega del pedido (${pedido.entregaISO}).`);
  // Coherencia interna del paquete (solo aviso: el cotejo sigue).
  const sumaImportes = paquete.lineas.every(l => l.importe != null)
    ? paquete.lineas.reduce((s, l) => s + l.importe, 0) : null;
  if(sumaImportes != null && paquete.totalBase != null && Math.abs(sumaImportes - paquete.totalBase) > 0.02)
    avisos.push(`Los importes de las líneas suman ${eur(sumaImportes)} y la base del paquete es ${eur(paquete.totalBase)}.`);
  if(paquete.totalBase != null && paquete.iva != null && paquete.total != null
      && Math.abs(paquete.totalBase + paquete.iva - paquete.total) > 0.02)
    avisos.push(`Base + IVA (${eur(paquete.totalBase + paquete.iva)}) no cuadra con el total del paquete (${eur(paquete.total)}).`);
  for(const l of paquete.lineas)
    if(l.precioUnitario != null && l.importe != null
        && Math.abs(l.cantidad * l.precioUnitario - l.importe) > Math.max(0.02, l.importe * 0.01))
      avisos.push(`«${l.producto}»: cantidad × precio (${eur(l.cantidad * l.precioUnitario)}) no cuadra con su importe (${eur(l.importe)}).`);

  const base = lineasRecepcionDePedido(pedido);
  // Casa cada línea del paquete con una pedida: mejor parecido primero,
  // cada línea pedida se usa una sola vez (los lotes se agrupan después).
  const pares = [];
  paquete.lineas.forEach((l, i) => base.forEach((b, j) => {
    const s = parecidoProducto(b.producto, l.producto);
    if(s > 0.5) pares.push({ i, j, s });
  }));
  pares.sort((x, y) => y.s - x.s || x.i - y.i || x.j - y.j);
  const destinoDe = new Array(paquete.lineas.length).fill(null);
  const pedidaUsada = new Set();
  for(const par of pares){
    if(destinoDe[par.i] != null || pedidaUsada.has(par.j)) continue;
    // Un segundo lote del mismo producto sí puede caer en la misma pedida.
    destinoDe[par.i] = par.j; pedidaUsada.add(par.j);
  }
  // Segundo pase: líneas sin casar cuyo producto ya casó con una pedida
  // (otro lote) van a esa misma pedida; el resto, a producto no pedido.
  paquete.lineas.forEach((l, i) => {
    if(destinoDe[i] != null) return;
    const gemela = paquete.lineas.findIndex((o, k) => k !== i && destinoDe[k] != null
      && norm(o.producto) === norm(l.producto));
    destinoDe[i] = gemela >= 0 ? destinoDe[gemela] : `extra:${norm(l.producto)}`;
  });

  const grupos = agruparLineasPaquete(paquete.lineas.map((linea, i) => ({ linea, destino: destinoDe[i] })));
  // Mismo destino pero unidades distintas (8 kg + 1 caja): el primer grupo
  // coteja contra lo pedido y los demás quedan como línea aparte visible,
  // nunca se suman unidades distintas ni se pierde una línea.
  const porDestino = new Map();
  for(const g of grupos) if(typeof g.destino === "number" && !porDestino.has(g.destino)) porDestino.set(g.destino, g);
  const aLineaModal = (g, pedida, precio, producto) => ({
    producto, pedida, precio,
    recibida: `${fmtCantidadPaquete(g.cantidad)}${g.unidad ? " " + g.unidad : ""}`,
    manual: "sobra",
    precioAlbaran: g.precioUnitario != null ? fmtPrecioPaquete(g.precioUnitario) : "",
    leida: true, origenLinea: "paquete",
    ...(g.lote ? { lote: g.lote } : {}),
    ...(g.caducidad ? { caducidad: g.caducidad } : {}),
    ...(g.importe != null ? { importeAlbaran: Math.round(g.importe * 100) / 100 } : {}),
    ...(g.preciosVarios ? { preciosVarios: true } : {}),
  });
  const lineas = base.map((b, j) => {
    const g = porDestino.get(j);
    if(g) return aLineaModal(g, b.pedida, b.precio, b.producto);
    // Pedido y no viene en el albarán: no llegó (Jose puede corregirlo).
    return { producto: b.producto, pedida: b.pedida, precio: b.precio,
      recibida: "0", manual: "no-llego", precioAlbaran: "", leida: true, origenLinea: "paquete" };
  });
  let extras = 0;
  for(const g of grupos){
    if(typeof g.destino === "number" && porDestino.get(g.destino) === g) continue;
    extras++;
    lineas.push(aLineaModal(g, "", "", g.producto));
  }
  const finales = lineas.map(l => ({ ...l,
    estado: estadoLineaRecepcion(l.pedida, l.recibida) || l.manual,
    precioDifiere: precioDifiere(l.precio, l.precioAlbaran) }));
  return {
    lineas, avisos,
    resumen: resumenRecepcion(finales),
    casadas: pedidaUsada.size, extras,
    meta: { paqueteId: paquete.id, numeroAlbaran: paquete.numeroAlbaran,
      fechaAlbaran: paquete.fecha, proveedorPaquete: paquete.proveedor.nombre,
      totalBase: paquete.totalBase, iva: paquete.iva, total: paquete.total },
  };
}
