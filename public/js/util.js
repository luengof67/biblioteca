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

