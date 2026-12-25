export const norm = s => String(s || '')
  .normalize('NFD')
  .replace(/[\u0300-\u036f]/g, '')
  .toLowerCase()
  .replace(/[^a-z0-9]+/g, ' ')
  .trim();

export const titulo = x => x?.nombre || x?.title || x?.titulo || x?.name || 'Sin título';

export function similitud(a, b) {
  const A = new Set(norm(a).split(' ').filter(w => w.length > 2));
  const B = new Set(norm(b).split(' ').filter(w => w.length > 2));
  if (!A.size || !B.size) return 0;
  let n = 0;
  for (const w of A) if (B.has(w)) n++;
  return n / Math.max(A.size, B.size);
}

export function duplicados(items) {
  const out = [];
  for (let i = 0; i < items.length; i++) {
    for (let j = i + 1; j < items.length; j++) {
      const a = items[i], b = items[j];
      if (a.fuente === b.fuente) continue;
      const s = norm(titulo(a)) === norm(titulo(b)) ? 1 : similitud(titulo(a), titulo(b));
      if (s >= .86) out.push({ id: [a.fuente, a.id, b.fuente, b.id].join('|'), a, b, similitud: s });
    }
  }
  return out.sort((x, y) => y.similitud - x.similitud);
}

const arr = v => Array.isArray(v) ? v : [];

export function clasificarImportacion(j) {
  const r = { platos: [], ideas: [], documentos: [], enlaces: [] };
  if (j?.app === 'platario' || j?.platos || j?.ideas) {
    r.platos = arr(j.platos);
    r.ideas = arr(j.ideas);
  }
  const docs = j?.colecciones?.documentos || j?.documentos || j?.documents || j?.fichas;
  if (docs) r.documentos = arr(docs);
  for (const k of ['dishes', 'platosInventario']) {
    if (arr(j?.[k]).length && !r.platos.length) r.platos = arr(j[k]);
  }
  for (const k of ['ideas', 'porRevisar', 'items']) {
    if (arr(j?.[k]).length && !r.ideas.length) r.ideas = arr(j[k]);
  }
  for (const k of ['links', 'enlaces', 'webs']) r.enlaces.push(...arr(j?.[k]));
  if (Array.isArray(j)) r.ideas = j;
  return r;
}

export function claveRegistro(x) {
  return String(x?.slug || x?.url || x?.link || x?.id || norm(titulo(x))).toLowerCase();
}

export function unirSinDuplicar(actuales, nuevos) {
  const vistos = new Set(arr(actuales).map(claveRegistro));
  const salida = [...arr(actuales)];
  let anadidos = 0;
  for (const x of arr(nuevos)) {
    const clave = claveRegistro(x);
    if (vistos.has(clave)) continue;
    vistos.add(clave);
    salida.push(x);
    anadidos++;
  }
  return { registros: salida, anadidos };
}

export function sesionDesdeLogin(j, email, ahora = Date.now()) {
  return {
    email: email || j?.email || '',
    refreshToken: j?.refreshToken || '',
    idToken: j?.idToken || '',
    expiraEn: ahora + Math.max(0, Number(j?.expiresIn || 3600) - 60) * 1000,
  };
}

export function sesionDesdeRenovacion(j, anterior = {}, ahora = Date.now()) {
  return {
    email: anterior.email || '',
    refreshToken: j?.refresh_token || anterior.refreshToken || '',
    idToken: j?.id_token || '',
    expiraEn: ahora + Math.max(0, Number(j?.expires_in || 3600) - 60) * 1000,
  };
}

export const tokenVigente = (sesion, ahora = Date.now()) =>
  Boolean(sesion?.idToken && Number(sesion.expiraEn || 0) > ahora);

export function valorFirestore(v) {
  if (!v || typeof v !== 'object') return v;
  if ('stringValue' in v) return v.stringValue;
  if ('integerValue' in v) return +v.integerValue;
  if ('doubleValue' in v) return +v.doubleValue;
  if ('booleanValue' in v) return v.booleanValue;
  if ('timestampValue' in v) return v.timestampValue;
  if ('nullValue' in v) return null;
  if ('arrayValue' in v) return arr(v.arrayValue.values).map(valorFirestore);
  if ('mapValue' in v) {
    return Object.fromEntries(
      Object.entries(v.mapValue.fields || {}).map(([k, x]) => [k, valorFirestore(x)]),
    );
  }
  return null;
}

export const docFirestore = d => ({
  id: String(d.name || '').split('/').pop(),
  ...Object.fromEntries(
    Object.entries(d.fields || {}).map(([k, v]) => [k, valorFirestore(v)]),
  ),
});

// Los PDF de «Mis fichas y PDFs» viven en el Storage privado de Biblioteca,
// bajo archivos/ (solo cuentas permitidas, ver storage.rules), con nombre
// plano porque la regla es archivos/{nombre}. Nunca van en la web pública
// ni en el repositorio.
export function rutaPdfMisFichas(assetFile) {
  const nombre = String(assetFile || '').split(/[\\/]/).pop();
  if (!/^[A-Za-z0-9._-]+\.pdf$/i.test(nombre)) return '';
  return 'archivos/mis-fichas-' + nombre;
}

export const esRutaPdf = ruta => /\.pdf$/i.test(String(ruta || ''));

// Ideas guardadas y decisiones de duplicados se sincronizan como documentos
// de Biblioteca con categoría interna platario-* (la Biblioteca clásica los
// oculta). Así la prueba usa las reglas ya desplegadas: solo cuentas en
// "permitidos" leen y solo admin/editor escriben; no hace falta desplegar
// reglas nuevas para probarlo. Al fusionar, firestore.rules añade la
// validación estricta de estos campos.
export const CAT_IDEA = 'platario-idea';
export const CAT_DUPLICADO = 'platario-duplicado';
export const esDocPlatario = d => [CAT_IDEA, CAT_DUPLICADO].includes(d?.cat);

export function idDocumentoPlatario(tipo, clave) {
  const s = String(clave || '');
  let h1 = 0x811c9dc5, h2 = 0x01000193;
  for (let i = 0; i < s.length; i++) {
    h1 = Math.imul(h1 ^ s.charCodeAt(i), 0x01000193) >>> 0;
    h2 = Math.imul(h2 ^ s.charCodeAt(s.length - 1 - i), 0x85ebca6b) >>> 0;
  }
  return `${tipo}-${h1.toString(16).padStart(8, '0')}${h2.toString(16).padStart(8, '0')}`;
}

export function valorAFirestore(v) {
  if (v === null || v === undefined) return { nullValue: null };
  if (typeof v === 'boolean') return { booleanValue: v };
  if (typeof v === 'number') return Number.isInteger(v) ? { integerValue: String(v) } : { doubleValue: v };
  if (Array.isArray(v)) return { arrayValue: { values: v.map(valorAFirestore) } };
  if (typeof v === 'object') {
    return { mapValue: { fields: Object.fromEntries(Object.entries(v).map(([k, x]) => [k, valorAFirestore(x)])) } };
  }
  return { stringValue: String(v) };
}

export const camposFirestore = obj => Object.fromEntries(
  Object.entries(obj).filter(([, v]) => v !== undefined).map(([k, v]) => [k, valorAFirestore(v)]),
);

// Ficha de proveedor: la Biblioteca clásica guarda contact, phone, email,
// horaLimite, minimo, dias[], productos[{n,f,p,fecha}] y archivos[] en el
// mismo documento (cat "proveedores"), y Serviciario lee eso mismo para
// pedidos. Aquí solo se prepara para pintarla en el detalle de Platario:
// no se cambia ningún formato ni se inventa ningún dato; lo que la ficha
// no tenga sale como "Sin dato".
export const esProveedor = x => (x?.cat || x?.category) === 'proveedores';

const DIAS_LARGO = { L: 'lunes', M: 'martes', X: 'miércoles', J: 'jueves', V: 'viernes', S: 'sábado', D: 'domingo' };
const CENTROS_PROVEEDOR = { guadiana: 'Hotel Guadiana', hotel2: 'Hotel Cumbria', ambos: 'Ambos centros' };
const APARTADOS_PROVEEDOR = { precios: 'Precios · tarifas', catalogos: 'Catálogos' };
const texto = v => String(v ?? '').trim();
const fechaCorta = iso => {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(texto(iso));
  return m ? `${m[3]}/${m[2]}/${m[1].slice(2)}` : texto(iso);
};

export function fichaProveedor(x) {
  if (!esProveedor(x)) return null;
  const dias = arr(x.dias).map(d => DIAS_LARGO[texto(d)] || texto(d)).filter(Boolean);
  const productos = arr(x.productos)
    .filter(p => p && typeof p === 'object')
    .map(p => ({
      n: texto(p.n),
      f: texto(p.f),
      p: texto(p.p),
      fecha: fechaCorta(p.fecha),
      antes: texto(p.pa),
      alerta: p.alerta && p.alerta.pct !== undefined && p.alerta.pct !== null
        ? `${Number(p.alerta.pct) > 0 ? '+' : ''}${p.alerta.pct} %` : '',
    }));
  const archivos = arr(x.archivos)
    .filter(a => a && typeof a === 'object')
    .map(a => ({
      nombre: texto(a.name || a.nombre) || 'Archivo sin nombre',
      apartado: APARTADOS_PROVEEDOR[texto(a.sec)] || texto(a.sec) || 'Archivo',
      ruta: texto(a.path || a.filePath),
    }));
  const centro = CENTROS_PROVEEDOR[texto(x.centro)] || texto(x.centro);
  const ficha = {
    contacto: texto(x.contact),
    telefono: texto(x.phone),
    email: texto(x.email),
    dias: dias.join(', '),
    horaLimite: texto(x.horaLimite),
    minimo: texto(x.minimo),
    centro,
    productos,
    archivos,
  };
  ficha.resumen = [
    ficha.contacto,
    ficha.telefono,
    productos.length ? `${productos.length} producto${productos.length === 1 ? '' : 's'}` : '',
  ].filter(Boolean).join(' · ');
  return ficha;
}
