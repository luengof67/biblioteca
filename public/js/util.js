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
