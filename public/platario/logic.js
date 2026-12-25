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
    uid: j?.localId || '',
    refreshToken: j?.refreshToken || '',
    idToken: j?.idToken || '',
    expiraEn: ahora + Math.max(0, Number(j?.expiresIn || 3600) - 60) * 1000,
  };
}

export function sesionDesdeRenovacion(j, anterior = {}, ahora = Date.now()) {
  return {
    email: anterior.email || '',
    uid: anterior.uid || j?.user_id || '',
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
  if (v instanceof Date) return { timestampValue: v.toISOString() };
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

// Pedidos: viven en la colección `pedidos` de Biblioteca (la clásica los
// lee ahí y Serviciario escribe ahí desde la fuente única). Platario solo
// los lee con la misma sesión y los pinta: no cambia formato ni reglas.
// Total estimado (precios de la ficha, `total`) y total apuntado a mano
// (`importeApuntadoTotal`) van siempre separados, nunca se mezclan.
const numero = v => {
  const n = typeof v === 'number' ? v : Number(String(v ?? '').replace(',', '.'));
  return Number.isFinite(n) ? n : null;
};

export function prepararPedido(p) {
  if (!p || typeof p !== 'object' || p.borrado) return null;
  const lineas = arr(p.lineas)
    .filter(l => l && typeof l === 'object')
    .map(l => ({
      q: texto(l.q), n: texto(l.n), f: texto(l.f),
      p: numero(l.p), imp: numero(l.imp),
    }));
  const extra = arr(p.extra).map(x =>
    texto(typeof x === 'object' && x ? [x.q, x.n].filter(Boolean).join(' ') : x),
  ).filter(Boolean);
  const estado = texto(p.estado) === 'preparado' ? 'preparado' : 'enviado';
  const recepcion = p.recepcion && typeof p.recepcion === 'object' ? p.recepcion : null;
  return {
    id: texto(p.id),
    provId: texto(p.provId),
    prov: texto(p.prov) || 'Proveedor sin nombre',
    centro: texto(p.centro),
    centroNombre: CENTROS_PROVEEDOR[texto(p.centro)] || texto(p.centro) || 'Sin centro',
    entrega: texto(p.entrega) || fechaCorta(p.entregaISO),
    entregaISO: texto(p.entregaISO),
    estado,
    estadoTexto: estado === 'preparado' ? 'Preparado, sin enviar' : 'Enviado',
    recepcionTexto: !recepcion ? ''
      : texto(recepcion.estado) === 'completo' ? 'Recepción completa' : 'Recepción con incidencias',
    lineas,
    extra,
    nLineas: lineas.length + extra.length,
    totalEstimado: numero(p.total),
    totalApuntado: numero(p.importeApuntadoTotal ?? p.importeApuntado),
    sinPrecio: numero(p.sinPrecio) || 0,
    creado: texto(p.createdAt),
    por: texto(p.por),
    via: texto(p.via),
  };
}

export const prepararPedidos = xs => arr(xs).map(prepararPedido).filter(Boolean)
  .sort((a, b) => b.entregaISO.localeCompare(a.entregaISO) || b.creado.localeCompare(a.creado));

// Para la ficha del proveedor, como en la clásica: preparados aparte y
// últimos enviados, enlazando por provId (el id del documento proveedor).
export function pedidosDeProveedor(pedidos, provId) {
  const suyos = prepararPedidos(pedidos).filter(p => p.provId && p.provId === texto(provId));
  return {
    preparados: suyos.filter(p => p.estado === 'preparado'),
    ultimos: suyos.filter(p => p.estado !== 'preparado'),
  };
}

// ---- Tandas 1 y 2: proveedores editables y pedidos completos ----
// Funciones puras equivalentes a las de la Biblioteca clásica (public/js/util.js);
// se copian aquí porque Platario se empaqueta solo (Android/Windows) y no puede
// importar de ../js. Mismos formatos guardados: no se inventa ningún campo nuevo.
export function waNumero(phone) {
  const digits = String(phone || '').replace(/\D/g, '');
  if (/^[67]\d{8}$/.test(digits)) return '34' + digits;
  if (/^34[67]\d{8}$/.test(digits)) return digits;
  if (/^\+/.test(String(phone).trim()) && digits.length >= 10) return digits;
  if (/^00\d{10,}$/.test(digits)) return digits.slice(2);
  return '';
}

export function numES(t) {
  t = String(t || '').trim();
  if (/,/.test(t)) t = t.replace(/\./g, '').replace(',', '.');
  const v = parseFloat(t);
  return Number.isFinite(v) ? v : null;
}

const UNI_Q = s => {
  const m = /\b(kg|kilos?|l|litros?|ud|uds|unidad(?:es)?)\b/i.exec(s || '');
  if (!m) return '';
  const u = m[1].toLowerCase();
  return u.startsWith('k') ? 'kg' : u.startsWith('l') ? 'l' : 'ud';
};

export function importeLinea(q, precio) {
  const mq = /\d+(?:[.,]\d+)?/.exec(q || '');
  if (!mq) return null;
  const qn = numES(mq[0]);
  if (!qn) return null;
  const uni = /(\d[\d.]*(?:,\d+)?)\s*€\s*\/\s*(kg|l|ud)/i.exec(precio || '');
  const pri = /(\d[\d.]*(?:,\d+)?)\s*€/.exec(precio || '');
  if (!pri) return null;
  const uq = UNI_Q(q);
  if (uni && (uq === uni[2].toLowerCase() || uni.index === pri.index)) return qn * numES(uni[1]);
  return qn * numES(pri[1]);
}

export function precioNum(txt) {
  const t = String(txt || '');
  const uni = /([\d.]+(?:,\d+)?|\d+(?:\.\d+)?)\s*€\s*\/\s*(kg|l|ud)/i.exec(t);
  const m = uni || /([\d.]+(?:,\d+)?|\d+(?:\.\d+)?)\s*€?/.exec(t);
  if (!m) return null;
  let n = m[1];
  n = n.includes(',') ? n.replace(/\./g, '').replace(',', '.') : n;
  const v = parseFloat(n);
  return Number.isFinite(v) && v > 0 ? { v, unit: Boolean(uni) } : null;
}

export function variacionPrecio(antes, ahora) {
  const a = precioNum(antes), b = precioNum(ahora);
  if (!a || !b || a.unit !== b.unit) return null;
  const pct = Math.round((b.v - a.v) / a.v * 100);
  return pct === 0 ? null : pct;
}

export const UMBRAL_ALERTA_PRECIO = 10;
export function alertaPrecio(antes, ahora, fecha = new Date().toISOString().slice(0, 10)) {
  const pct = variacionPrecio(antes, ahora);
  return pct !== null && Math.abs(pct) >= UMBRAL_ALERTA_PRECIO
    ? { antes: String(antes), ahora: String(ahora), pct, fecha } : null;
}

// Productos del formulario de proveedor, como en la clásica: precio editado a
// mano guarda el anterior en `pa`, fecha de hoy y alerta si varía >= 10 %;
// `cp` (vínculo Preciario) se conserva tal cual.
export function productosFormulario(filas, hoy = new Date().toISOString().slice(0, 10)) {
  return arr(filas)
    .map(p => ({
      n: texto(p.n), f: texto(p.f), p: texto(p.p),
      fecha: texto(p.fecha), p0: texto(p.p0), cp: texto(p.cp),
      pa: texto(p.pa), alerta: p.alerta || null,
    }))
    .filter(p => p.n)
    .map(p => {
      const cambia = p.p && p.p0 && p.p !== p.p0;
      const pa = cambia ? p.p0 : p.pa;
      const alerta = cambia ? alertaPrecio(p.p0, p.p, hoy)
        : (p.alerta && p.alerta.ahora === p.p ? p.alerta : null);
      return {
        n: p.n, f: p.f, p: p.p,
        fecha: p.p && p.p !== p.p0 ? hoy : (p.p ? p.fecha : ''),
        ...(p.cp ? { cp: p.cp } : {}),
        ...(pa && pa !== p.p ? { pa } : {}),
        ...(alerta ? { alerta } : {}),
      };
    });
}

// Solo los campos que cambian, para guardar con updateMask sin pisar el resto
// de la ficha (cpProveedor, filePath, receta… quedan intactos).
export function camposCambiados(anterior, nuevo) {
  const salida = {};
  for (const [k, v] of Object.entries(nuevo || {})) {
    if (JSON.stringify(anterior?.[k] ?? null) !== JSON.stringify(v ?? null)) salida[k] = v;
  }
  return salida;
}

export function entregaISO(txt, hoy = new Date()) {
  const m = /(\d{1,2})\/(\d{1,2})(?:\/(\d{2,4}))?/.exec(txt || '');
  if (!m) return '';
  const d = +m[1], mo = +m[2];
  if (d < 1 || d > 31 || mo < 1 || mo > 12) return '';
  let y = m[3] ? +m[3] : hoy.getFullYear();
  if (y < 100) y += 2000;
  if (!m[3]) {
    const f = new Date(y, mo - 1, d);
    if ((f - hoy) / 864e5 < -180) y++;
    else if ((f - hoy) / 864e5 > 180) y--;
  }
  return `${y}-${String(mo).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
}

const DIAS_SEMANA = ['L', 'M', 'X', 'J', 'V', 'S', 'D'];
export function proximaEntrega(dias, hoy = new Date()) {
  if (!arr(dias).length) return '';
  for (let i = 1; i <= 7; i++) {
    const f = new Date(hoy.getFullYear(), hoy.getMonth(), hoy.getDate() + i);
    const letra = DIAS_SEMANA[(f.getDay() + 6) % 7];
    if (dias.includes(letra)) {
      return `${DIAS_LARGO[letra]} ${String(f.getDate()).padStart(2, '0')}/${String(f.getMonth() + 1).padStart(2, '0')}`;
    }
  }
  return '';
}

export function encabezadoCentroWa(centro) {
  const c = texto(centro);
  return c ? `🏨 *${c.toLocaleUpperCase('es-ES')}*` : '';
}

export function marcarCentroWa(txt, centro) {
  txt = texto(txt);
  centro = texto(centro);
  if (!centro) return txt;
  const encabezado = encabezadoCentroWa(centro);
  if (txt.includes(encabezado)) return txt;
  const nombre = centro.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const cuerpo = txt
    .replace(new RegExp(`🔴\\s*\\*${nombre}\\*`, 'i'), centro)
    .replace(new RegExp(`\\b(pedido\\s+para|pedido\\s+de)\\s+${nombre}\\b`, 'i'), 'pedido')
    .trim();
  return cuerpo ? `${encabezado}\n${cuerpo}` : encabezado;
}

// Líneas de un pedido desde los productos de la ficha + extras a mano,
// con el mismo formato que guarda la clásica: lineas[{n,f,q,p,imp}], extra[].
export function datosPedido(productos, cantidades, extraTexto) {
  const lineas = arr(productos).map((p, i) => {
    const q = texto(cantidades?.[i]);
    if (!q) return null;
    const imp = importeLinea(q, p.p);
    return {
      n: texto(p.n), f: texto(p.f), q, p: texto(p.p),
      imp: imp === null ? null : Math.round(imp * 100) / 100,
    };
  }).filter(Boolean);
  const extra = String(extraTexto || '').split('\n').map(l => l.trim()).filter(Boolean);
  const total = Math.round(lineas.reduce((s, l) => s + (l.imp || 0), 0) * 100) / 100;
  return {
    lineas, extra, total,
    sinPrecio: lineas.filter(l => l.imp === null).length + extra.length,
  };
}

export function textoPedido({ contacto = '', centroNombre = '', entrega = '', lineas = [], extra = [] } = {}) {
  const ls = [
    ...arr(lineas).map(l => `- ${l.q} · ${l.n}${l.f ? ` (${l.f})` : ''}${l.nota ? ` — ${l.nota}` : ''}`),
    ...arr(extra).map(x => `- ${x}`),
  ];
  const saludo = contacto ? `Hola ${texto(contacto).split(/\s+/)[0]},` : 'Hola,';
  return `${saludo} pedido para ${centroNombre}${texto(entrega) ? ` (entrega ${texto(entrega)})` : ''}:\n\n` +
    (ls.length ? ls.join('\n') : '- ') + '\n\nGracias.';
}

// ---- Recepción (misma lógica que la clásica, más «dañado» de Serviciario) ----
const FRAC = { '½': .5, '¼': .25, '¾': .75, '⅓': 1 / 3, '⅔': 2 / 3, '⅛': .125 };
export function numeroCantidad(s) {
  s = String(s || '').trim();
  let m;
  if ((m = s.match(/^(\d+)\s+(\d+)\/(\d+)$/))) return +m[1] + m[2] / m[3];
  if ((m = s.match(/^(\d+)\/(\d+)$/))) return m[1] / m[2];
  if ((m = s.match(/^(\d+)\s*([½¼¾⅓⅔⅛])$/))) return +m[1] + FRAC[m[2]];
  if (FRAC[s]) return FRAC[s];
  return parseFloat(s.replace(',', '.'));
}
export const RE_CANT = /^((?:\d+\s+\d+\/\d+)|(?:\d+\/\d+)|(?:\d+\s*[½¼¾⅓⅔⅛])|[½¼¾⅓⅔⅛]|(?:\d+(?:[.,]\d+)?))(\s*(?:-|a)\s*(\d+(?:[.,]\d+)?))?(?=\s|[a-zA-Záéíóúñ]|$)/;
export function partirCantidad(linea) {
  const m = String(linea || '').match(RE_CANT);
  if (!m) return ['', linea];
  const a = numeroCantidad(m[1]);
  if (!Number.isFinite(a)) return ['', linea];
  let q = m[1];
  if (m[3]) q += '-' + m[3];
  return [q, String(linea).slice(m[0].length)];
}

const UNIDADES_CANT = {
  kg: 'kg', kilo: 'kg', kilos: 'kg', g: 'g', gr: 'g', gramos: 'g',
  l: 'l', litro: 'l', litros: 'l', ml: 'ml', cl: 'cl',
  ud: 'ud', uds: 'ud', unidad: 'ud', unidades: 'ud',
  caja: 'caja', cajas: 'caja', bandeja: 'bandeja', bandejas: 'bandeja',
  bolsa: 'bolsa', bolsas: 'bolsa', paquete: 'paquete', paquetes: 'paquete',
  pieza: 'pieza', piezas: 'pieza', docena: 'docena', docenas: 'docena',
  botella: 'botella', botellas: 'botella', lata: 'lata', latas: 'lata',
  bote: 'bote', botes: 'bote', saco: 'saco', sacos: 'saco',
  cubo: 'cubo', cubos: 'cubo', estuche: 'estuche', estuches: 'estuche',
  garrafa: 'garrafa', garrafas: 'garrafa', tarro: 'tarro', tarros: 'tarro',
};
export function cantidadNum(txt) {
  const t = texto(txt);
  if (!t) return null;
  const m = t.match(RE_CANT);
  if (!m || m[3]) return null;
  const n = numeroCantidad(m[1]);
  if (!Number.isFinite(n)) return null;
  const resto = t.slice(m[0].length).trim().toLowerCase();
  const palabra = (resto.match(/^[a-záéíóúñ]+/) || [''])[0];
  return { n, unidad: UNIDADES_CANT[palabra] || '' };
}

export function estadoLineaRecepcion(pedida, recibida) {
  if (texto(recibida) === '') return null;
  const p = cantidadNum(pedida), r = cantidadNum(recibida);
  if (!p || !r) return null;
  if (p.unidad && r.unidad && p.unidad !== r.unidad) return null;
  if (r.n === 0 && p.n > 0) return 'no-llego';
  const tol = Math.max(0.01, p.n * 0.005);
  if (Math.abs(r.n - p.n) <= tol) return 'ok';
  return r.n < p.n ? 'falta' : 'sobra';
}

export function preciosDe(txt) {
  const out = [];
  for (const m of String(txt ?? '').matchAll(/([\d.]+(?:,\d+)?|\d+(?:\.\d+)?)\s*€/g)) {
    const v = numES(m[1]);
    if (v !== null && v > 0) out.push(v);
  }
  return out;
}

export function precioDifiere(precioPedido, precioAlbaran) {
  const alb = numES(String(precioAlbaran ?? '').replace(/€.*$/, ''));
  if (alb === null || alb <= 0) return false;
  const precios = preciosDe(precioPedido);
  if (!precios.length) return false;
  return !precios.some(v => Math.abs(v - alb) <= 0.005);
}

export function lineasRecepcionDePedido(p) {
  const lineas = arr(p?.lineas).map(l => ({
    producto: [l.n, l.f ? `(${l.f})` : ''].filter(Boolean).join(' '),
    pedida: texto(l.q), precio: texto(l.p),
  }));
  for (const x of arr(p?.extra)) {
    const textoExtra = texto(typeof x === 'object' && x ? [x.q, x.n].filter(Boolean).join(' ') : x);
    let [q, resto] = partirCantidad(textoExtra);
    const uni = q && resto.match(/^\s*(kg|kilos?|g|gr|l|litros?|ml|cl|uds?|unidades?|cajas?|bandejas?|bolsas?|paquetes?|piezas?|docenas?|botellas?|latas?|botes?|sacos?|cubos?|estuches?|garrafas?|tarros?)\b/i);
    if (uni) { q = `${q} ${uni[1].toLowerCase()}`; resto = resto.slice(uni[0].length); }
    const producto = (q ? resto.replace(/^\s*(de\s+)?/i, '') : textoExtra).trim() || textoExtra;
    lineas.push({ producto, pedida: q || '', precio: '' });
  }
  return lineas;
}

export function resumenRecepcion(lineas) {
  const r = { estado: 'completo', ok: 0, faltas: 0, sobras: 0, noLlego: 0, danados: 0, precios: 0, total: arr(lineas).length };
  for (const l of arr(lineas)) {
    if (l.estado === 'ok') r.ok++;
    else if (l.estado === 'falta') r.faltas++;
    else if (l.estado === 'sobra') r.sobras++;
    else if (l.estado === 'no-llego') r.noLlego++;
    else if (l.estado === 'danado') r.danados++;
    if (l.precioDifiere) r.precios++;
  }
  if (r.faltas || r.sobras || r.noLlego || r.danados || r.precios) r.estado = 'incidencias';
  return r;
}

export function mensajeReclamacion({ prov = '', contacto = '', centro = '', fecha = '', lineas = [] } = {}) {
  const saludo = contacto ? `Hola ${texto(contacto).split(/\s+/)[0]},` : 'Hola,';
  const cab = `revisando el pedido${centro ? ` de ${centro}` : ''}${fecha ? ` con entrega ${fecha}` : ''} he visto estas diferencias:`;
  const detalle = [];
  for (const l of arr(lineas)) {
    if (l.estado === 'no-llego') detalle.push(`- No ha llegado: ${l.producto} (pedido: ${l.pedida || '—'})`);
    else if (l.estado === 'falta') detalle.push(`- Falta: ${l.producto} — pedido ${l.pedida}, recibido ${l.recibida}`);
    else if (l.estado === 'sobra') detalle.push(`- Ha llegado de más: ${l.producto} — pedido ${l.pedida || '—'}, recibido ${l.recibida}`);
    else if (l.estado === 'danado') detalle.push(`- Ha llegado dañado: ${l.producto} — pedido ${l.pedida || '—'}, recibido ${l.recibida || '—'}`);
    if (l.precioDifiere) detalle.push(`- Precio distinto: ${l.producto} — en el pedido ${l.precio}, en el albarán ${l.precioAlbaran}`);
  }
  return `${saludo} ${cab}\n\n${detalle.join('\n')}\n\n¿Me lo puedes revisar, por favor? Gracias.`;
}

// ---- Paquete TRAZA v1 (recepción única), igual que en la clásica ----
export const CENTRO_PAQUETE_A_BIBLIOTECA = { guadiana: 'guadiana', cumbria: 'hotel2' };
const esFechaISO = s => /^\d{4}-\d{2}-\d{2}([T ]\d{2}:\d{2}(:\d{2}(\.\d+)?)?(Z|[+-]\d{2}:?\d{2})?)?$/.test(s);
function numeroPaquete(v, campo, { obligatorio = false } = {}) {
  if (v === null || v === undefined || v === '') {
    if (obligatorio) throw new Error(`Al paquete le falta ${campo}.`);
    return null;
  }
  const n = typeof v === 'number' ? v : numES(String(v).replace(/€.*$/, ''));
  if (n === null || !Number.isFinite(n) || n < 0) {
    throw new Error(`El campo ${campo} del paquete no es un número válido: ${JSON.stringify(v)}`);
  }
  return n;
}
function textoPaquete(v, campo, max, { obligatorio = false } = {}) {
  if (v === null || v === undefined || String(v).trim() === '') {
    if (obligatorio) throw new Error(`Al paquete le falta ${campo}.`);
    return '';
  }
  const s = String(v).trim();
  if (s.length > max) throw new Error(`El campo ${campo} del paquete es demasiado largo.`);
  return s;
}
export function validarPaqueteRecepcion(p) {
  if (!p || typeof p !== 'object' || Array.isArray(p)) throw new Error('El archivo no es un paquete de recepción válido.');
  if (p.tipo !== 'recepcion-albaran') throw new Error(`Este archivo no es un paquete de recepción (tipo: ${JSON.stringify(p.tipo ?? null)}).`);
  if (p.version !== 1) throw new Error(`Versión de paquete no soportada: ${JSON.stringify(p.version ?? null)} (esta app entiende la 1).`);
  const centroId = textoPaquete(p.centroId, 'centroId', 40, { obligatorio: true }).toLowerCase();
  if (!CENTRO_PAQUETE_A_BIBLIOTECA[centroId]) {
    throw new Error(`centroId desconocido en el paquete: ${JSON.stringify(p.centroId)} (debe ser "guadiana" o "cumbria").`);
  }
  const proveedorNombre = textoPaquete(p.proveedor && p.proveedor.nombre, 'proveedor.nombre', 200, { obligatorio: true });
  const fecha = textoPaquete(p.fecha, 'fecha', 40, { obligatorio: true });
  if (!esFechaISO(fecha)) throw new Error(`La fecha del paquete no es válida: ${JSON.stringify(p.fecha)} (se espera AAAA-MM-DD).`);
  if (!Array.isArray(p.lineas) || !p.lineas.length) throw new Error('El paquete no trae líneas de albarán.');
  if (p.lineas.length > 500) throw new Error('El paquete trae más de 500 líneas; no se ha importado nada.');
  const lineas = p.lineas.map((l, i) => {
    if (!l || typeof l !== 'object') throw new Error(`La línea ${i + 1} del paquete no es válida.`);
    const caducidad = textoPaquete(l.caducidad, `caducidad de la línea ${i + 1}`, 40);
    if (caducidad && !esFechaISO(caducidad)) throw new Error(`La caducidad de la línea ${i + 1} no es una fecha válida: ${JSON.stringify(l.caducidad)}.`);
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
    version: 1, tipo: 'recepcion-albaran',
    id: textoPaquete(p.id, 'id', 200, { obligatorio: true }),
    centroId, centro: CENTRO_PAQUETE_A_BIBLIOTECA[centroId],
    proveedor: { nombre: proveedorNombre },
    fecha: fecha.slice(0, 10),
    numeroAlbaran: textoPaquete(p.numeroAlbaran, 'numeroAlbaran', 100),
    lineas,
    totalBase: numeroPaquete(p.totalBase, 'totalBase'),
    iva: numeroPaquete(p.iva, 'iva'),
    total: numeroPaquete(p.total, 'total'),
    creadoEn: textoPaquete(p.creadoEn, 'creadoEn', 40),
  };
}
export function proveedorCoincide(nombrePaquete, nombrePedido) {
  const a = norm(nombrePaquete), b = norm(nombrePedido);
  if (!a || !b) return false;
  return a === b || (a.length >= 4 && b.includes(a)) || (b.length >= 4 && a.includes(b));
}
const PALABRAS_VACIAS = new Set(['de', 'del', 'la', 'el', 'los', 'las', 'con', 'sin', 'en', 'y', 'a']);
const tokensProducto = s => norm(String(s || '').replace(/\([^)]*\)/g, ' ')).split(' ')
  .filter(t => t.length > 1 && !PALABRAS_VACIAS.has(t));
export function parecidoProducto(pedido, albaran) {
  const a = norm(String(pedido || '').replace(/\([^)]*\)/g, ' '));
  const b = norm(albaran);
  if (!a || !b) return 0;
  if (a === b) return 1;
  if (a.includes(b) || b.includes(a)) return 0.9;
  const ta = new Set(tokensProducto(pedido)), tb = new Set(tokensProducto(albaran));
  if (!ta.size || !tb.size) return 0;
  const comunes = [...ta].filter(t => tb.has(t)).length;
  return comunes / Math.max(ta.size, tb.size);
}
const fmtCantidadPaquete = n => String(Math.round(n * 1000) / 1000).replace('.', ',');
const fmtPrecioPaquete = n => String(Math.round(n * 10000) / 10000).replace('.', ',');
const unidadCanonica = u => UNIDADES_CANT[norm(u)] || norm(u);
function agruparLineasPaquete(items) {
  const grupos = new Map();
  for (const it of items) {
    const clave = `${it.destino}|${unidadCanonica(it.linea.unidad)}`;
    if (!grupos.has(clave)) grupos.set(clave, { destino: it.destino, lineas: [] });
    grupos.get(clave).lineas.push(it.linea);
  }
  return [...grupos.values()].map(g => {
    const ls = g.lineas;
    const cantidad = ls.reduce((s, l) => s + l.cantidad, 0);
    const importe = ls.every(l => l.importe !== null) ? ls.reduce((s, l) => s + l.importe, 0) : null;
    const precios = [...new Set(ls.map(l => l.precioUnitario).filter(v => v !== null))];
    const precioUnitario = precios.length === 1 ? precios[0]
      : (importe !== null && cantidad > 0 ? importe / cantidad : null);
    const unir = campo => [...new Set(ls.map(l => l[campo]).filter(Boolean))].join(', ');
    return {
      destino: g.destino, producto: ls[0].producto, cantidad,
      unidad: unidadCanonica(ls[0].unidad) || ls[0].unidad,
      precioUnitario, preciosVarios: precios.length > 1, importe,
      lote: unir('lote'), caducidad: unir('caducidad'), nLineas: ls.length,
    };
  });
}
export function cotejarPaqueteRecepcion(pedido, paquete) {
  const centroPedido = pedido.centro || 'guadiana';
  if (paquete.centro !== centroPedido) {
    throw new Error(`El paquete es de ${paquete.centroId === 'cumbria' ? 'Hotel Cumbria' : 'Hotel Guadiana'} y este pedido es de otro centro. No se ha aplicado nada.`);
  }
  if (!proveedorCoincide(paquete.proveedor.nombre, pedido.prov)) {
    throw new Error(`El paquete es del proveedor «${paquete.proveedor.nombre}» y este pedido es de «${pedido.prov || '—'}». No se ha aplicado nada.`);
  }
  const eurTxt = n => (Math.round(n * 100) / 100).toLocaleString('es-ES', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + ' €';
  const avisos = [];
  if (pedido.recepcion && pedido.recepcion.paqueteId === paquete.id) {
    avisos.push('Este mismo paquete ya se importó en este pedido; se vuelve a cotejar por si quieres corregirlo.');
  }
  if (pedido.entregaISO && paquete.fecha !== pedido.entregaISO) {
    avisos.push(`La fecha del albarán (${paquete.fecha}) no es la de entrega del pedido (${pedido.entregaISO}).`);
  }
  const sumaImportes = paquete.lineas.every(l => l.importe !== null)
    ? paquete.lineas.reduce((s, l) => s + l.importe, 0) : null;
  if (sumaImportes !== null && paquete.totalBase !== null && Math.abs(sumaImportes - paquete.totalBase) > 0.02) {
    avisos.push(`Los importes de las líneas suman ${eurTxt(sumaImportes)} y la base del paquete es ${eurTxt(paquete.totalBase)}.`);
  }
  if (paquete.totalBase !== null && paquete.iva !== null && paquete.total !== null
      && Math.abs(paquete.totalBase + paquete.iva - paquete.total) > 0.02) {
    avisos.push(`Base + IVA (${eurTxt(paquete.totalBase + paquete.iva)}) no cuadra con el total del paquete (${eurTxt(paquete.total)}).`);
  }
  for (const l of paquete.lineas) {
    if (l.precioUnitario !== null && l.importe !== null
        && Math.abs(l.cantidad * l.precioUnitario - l.importe) > Math.max(0.02, l.importe * 0.01)) {
      avisos.push(`«${l.producto}»: cantidad × precio (${eurTxt(l.cantidad * l.precioUnitario)}) no cuadra con su importe (${eurTxt(l.importe)}).`);
    }
  }
  const base = lineasRecepcionDePedido(pedido);
  const pares = [];
  paquete.lineas.forEach((l, i) => base.forEach((b, j) => {
    const s = parecidoProducto(b.producto, l.producto);
    if (s > 0.5) pares.push({ i, j, s });
  }));
  pares.sort((x, y) => y.s - x.s || x.i - y.i || x.j - y.j);
  const destinoDe = new Array(paquete.lineas.length).fill(null);
  const pedidaUsada = new Set();
  for (const par of pares) {
    if (destinoDe[par.i] !== null || pedidaUsada.has(par.j)) continue;
    destinoDe[par.i] = par.j;
    pedidaUsada.add(par.j);
  }
  paquete.lineas.forEach((l, i) => {
    if (destinoDe[i] !== null) return;
    const gemela = paquete.lineas.findIndex((o, k) => k !== i && destinoDe[k] !== null
      && norm(o.producto) === norm(l.producto));
    destinoDe[i] = gemela >= 0 ? destinoDe[gemela] : `extra:${norm(l.producto)}`;
  });
  const grupos = agruparLineasPaquete(paquete.lineas.map((linea, i) => ({ linea, destino: destinoDe[i] })));
  const porDestino = new Map();
  for (const g of grupos) {
    if (typeof g.destino === 'number' && !porDestino.has(g.destino)) porDestino.set(g.destino, g);
  }
  const aLineaModal = (g, pedida, precio, producto) => ({
    producto, pedida, precio,
    recibida: `${fmtCantidadPaquete(g.cantidad)}${g.unidad ? ' ' + g.unidad : ''}`,
    manual: 'sobra',
    precioAlbaran: g.precioUnitario !== null ? fmtPrecioPaquete(g.precioUnitario) : '',
    leida: true, origenLinea: 'paquete',
    ...(g.lote ? { lote: g.lote } : {}),
    ...(g.caducidad ? { caducidad: g.caducidad } : {}),
    ...(g.importe !== null ? { importeAlbaran: Math.round(g.importe * 100) / 100 } : {}),
    ...(g.preciosVarios ? { preciosVarios: true } : {}),
  });
  const lineas = base.map((b, j) => {
    const g = porDestino.get(j);
    if (g) return aLineaModal(g, b.pedida, b.precio, b.producto);
    return {
      producto: b.producto, pedida: b.pedida, precio: b.precio,
      recibida: '0', manual: 'no-llego', precioAlbaran: '', leida: true, origenLinea: 'paquete',
    };
  });
  let extras = 0;
  for (const g of grupos) {
    if (typeof g.destino === 'number' && porDestino.get(g.destino) === g) continue;
    extras++;
    lineas.push(aLineaModal(g, '', '', g.producto));
  }
  const finales = lineas.map(l => ({
    ...l,
    estado: estadoLineaRecepcion(l.pedida, l.recibida) || l.manual,
    precioDifiere: precioDifiere(l.precio, l.precioAlbaran),
  }));
  return {
    lineas, avisos,
    resumen: resumenRecepcion(finales),
    casadas: pedidaUsada.size, extras,
    meta: {
      paqueteId: paquete.id, numeroAlbaran: paquete.numeroAlbaran,
      fechaAlbaran: paquete.fecha, proveedorPaquete: paquete.proveedor.nombre,
      totalBase: paquete.totalBase, iva: paquete.iva, total: paquete.total,
    },
  };
}

// Permiso de la cuenta (permitidos/{uid}), igual que en la clásica.
export function permisoDesdeDoc(d) {
  const rol = ['admin', 'editor', 'lectura'].includes(d?.rol) ? d.rol : 'editor';
  const centros = arr(d?.centros).filter(c => ['guadiana', 'hotel2', 'ambos'].includes(c));
  return { rol, centros };
}
export const puedeEditarPermiso = p => ['admin', 'editor'].includes(p?.rol);
export function centroPermitidoPermiso(p, c) {
  if (!c) return true;
  if (p?.rol === 'admin') return true;
  const centros = arr(p?.centros).filter(x => ['guadiana', 'hotel2'].includes(x));
  if (!centros.length || arr(p?.centros).includes('ambos')) return true;
  if (c === 'ambos') return centros.length >= 2;
  return centros.includes(c);
}
export const centrosRestringidos = p => {
  if (!p || p.rol === 'admin') return [];
  const centros = arr(p.centros).filter(x => ['guadiana', 'hotel2'].includes(x));
  return centros.length && !arr(p.centros).includes('ambos') ? centros : [];
};

// ---- Tanda 3: lista de la compra compartida ----
// Misma colección `compra` y mismo formato que la Biblioteca clásica:
// { t, c: 'guadiana'|'hotel2'|'ambos', hecho, por, createdAt, hechoAt? }.
// No se añade ningún campo: al pasar una línea a pedido se tacha como en
// la clásica (hecho + hechoAt), así la clásica la ve en «Comprado» y no
// se vuelve a convertir. Serviciario Compra es otra cosa y no se toca.
export const CENTROS_COMPRA = [
  { id: 'guadiana', name: 'Hotel Guadiana', short: 'Guadiana' },
  { id: 'hotel2', name: 'Hotel Cumbria', short: 'Cumbria' },
];

// Lista para enviar/compartir, igual que la clásica: un bloque por hotel
// con su encabezado destacado, sin mezclar Guadiana y Cumbria. Lo de ambos
// centros va en su propio bloque y lo sin centro conocido no se asigna.
export function textoListaCompraWa(items = [], centros = CENTROS_COMPRA) {
  const bloques = [];
  const bloque = (titulo, lineas) => {
    if (lineas.length) bloques.push(`${encabezadoCentroWa(titulo)}\n${lineas.map(t => `- ${t}`).join('\n')}`);
  };
  const textoDe = it => texto(it?.t);
  for (const c of centros) {
    bloque(c.name, arr(items).filter(it => it && it.c === c.id).map(textoDe).filter(Boolean));
  }
  bloque('Ambos centros', arr(items).filter(it => it && it.c === 'ambos').map(textoDe).filter(Boolean));
  const conocidos = new Set([...centros.map(c => c.id), 'ambos']);
  bloque('Sin centro asignado', arr(items).filter(it => it && !conocidos.has(it.c)).map(textoDe).filter(Boolean));
  return bloques.length ? `Lista de la compra:\n\n${bloques.join('\n\n')}` : 'Lista de la compra:';
}

// Líneas tal como las guarda la clásica, ordenadas por creación (la clásica
// pide orderBy createdAt asc). Los campos extra que traiga un documento se
// conservan en el objeto, pero Platario solo escribe t/c/hecho/hechoAt.
export function prepararCompra(xs) {
  return arr(xs)
    .filter(x => x && typeof x === 'object' && texto(x.t))
    .map(x => ({ ...x, id: texto(x.id), t: texto(x.t), c: texto(x.c), hecho: Boolean(x.hecho), por: texto(x.por) }))
    .sort((a, b) => texto(a.createdAt).localeCompare(texto(b.createdAt)) || a.id.localeCompare(b.id));
}

export const compraVisibleCentro = (it, filtro) =>
  !filtro || filtro === 'todos' || it?.c === filtro || it?.c === 'ambos';

// «2 kg de cebolla» → { q: '2 kg', n: 'cebolla' }; sin cantidad, q vacío.
export function separarCantidadCompra(t) {
  const textoLinea = texto(t);
  let [q, resto] = partirCantidad(textoLinea);
  if (!q) return { q: '', n: textoLinea };
  const uni = resto.match(/^\s*(kg|kilos?|g|gr|l|litros?|ml|cl|uds?|unidades?|cajas?|bandejas?|bolsas?|paquetes?|piezas?|docenas?|botellas?|latas?|botes?|sacos?|cubos?|estuches?|garrafas?|tarros?)\b/i);
  if (uni) {
    q = `${q} ${uni[1].toLowerCase()}`;
    resto = resto.slice(uni[0].length);
  }
  const n = resto.replace(/^\s*(de\s+)?/i, '').trim();
  return n ? { q, n } : { q: '', n: textoLinea };
}

// Ficha de proveedor que corresponde a un nombre escrito («Makro»,
// «frutas paco»…), con el mismo criterio que la clásica.
export function buscarProveedorNombre(nombre, proveedores = []) {
  const n = norm(nombre);
  if (!n) return null;
  const ps = arr(proveedores).filter(d => d && texto(d.title));
  const palabras = t => norm(t).split(' ').filter(w => w.length >= 4);
  return ps.find(d => norm(d.title) === n)
    || ps.find(d => { const t = norm(d.title); return n.length >= 3 && (t.includes(n) || n.includes(t)); })
    || ps.find(d => {
      const a = palabras(d.title), b = palabras(n);
      return a.length && b.length && a.some(w => b.includes(w));
    })
    || null;
}

// En la clásica, lo que viene de la foto se apunta como «cantidad producto
// · Proveedor». Si el sufijo tras el último « · » es un proveedor con
// ficha, se separa para poder agrupar el pedido; si no, el texto queda
// tal cual (puede ser una nota) y el proveedor se elige a mano.
export function proveedorEnTextoCompra(t, proveedores = []) {
  const textoLinea = texto(t);
  const i = textoLinea.lastIndexOf(' · ');
  if (i > 0) {
    const sufijo = textoLinea.slice(i + 3).trim();
    const prov = buscarProveedorNombre(sufijo, proveedores);
    if (prov) return { texto: textoLinea.slice(0, i).trim(), prov, provNombre: texto(prov.title) };
  }
  return { texto: textoLinea, prov: null, provNombre: '' };
}

// Líneas pendientes listas para revisar antes de pasarlas a pedidos.
// Las ya tachadas (hecho) no entran: ya se compraron o ya pasaron a pedido.
export function lineasCompraParaPedidos(items, proveedores = []) {
  return prepararCompra(items)
    .filter(it => !it.hecho)
    .map(it => {
      const { texto: sinProv, prov, provNombre } = proveedorEnTextoCompra(it.t, proveedores);
      const { q, n } = separarCantidadCompra(sinProv);
      return {
        compraId: it.id, t: sinProv, c: it.c,
        centro: CENTROS_COMPRA.some(x => x.id === it.c) ? it.c : '',
        provId: prov ? texto(prov.id) : '', provNombre,
        q, n, nota: '', on: true,
      };
    });
}

// Agrupa líneas revisadas en un pedido por hotel y proveedor, con la forma
// que ya usa «Pedido desde foto» (grupos con prov/lineas/entrega/savedId).
// Cada línea conserva su compraId para tacharla al guardar el pedido.
export function agruparLineasCompraPedidos(lineas, proveedores = [], centroDefecto = 'guadiana') {
  const grupos = new Map();
  for (const l of arr(lineas).filter(x => x && x.on !== false && (texto(x.q) || texto(x.n)))) {
    const prov = arr(proveedores).find(d => texto(d.id) === texto(l.provId))
      || buscarProveedorNombre(l.provNombre, proveedores);
    const centro = CENTROS_COMPRA.some(x => x.id === l.centro) ? l.centro : centroDefecto;
    const clave = `${centro}|${prov ? texto(prov.id) : l.provNombre ? '?' + norm(l.provNombre) : ''}`;
    if (!grupos.has(clave)) {
      grupos.set(clave, {
        prov: prov || null,
        nombre: prov ? texto(prov.title) : texto(l.provNombre),
        centro,
        lineas: [],
        entrega: prov ? proximaEntrega(prov.dias) : '',
        savedId: null,
        via: '',
      });
    }
    grupos.get(clave).lineas.push({
      q: texto(l.q), n: texto(l.n), nota: texto(l.nota), on: true,
      ...(l.compraId ? { compraId: texto(l.compraId) } : {}),
    });
  }
  const orden = g => (g.prov ? 0 : g.nombre ? 1 : 2);
  return [...grupos.values()].sort((a, b) =>
    a.centro.localeCompare(b.centro) || orden(a) - orden(b)
    || String(a.nombre).localeCompare(String(b.nombre), 'es'));
}

// Texto que se apunta en la lista desde una línea leída de la foto, igual
// que la clásica: «cantidad producto · notas · Proveedor» (máx. 200).
export function textoCompraDesdeFoto(linea, provNombre = '') {
  const t = [texto(linea?.q), texto(linea?.n)].filter(Boolean).join(' ')
    + (texto(linea?.notas) ? ` · ${texto(linea.notas)}` : '');
  return (t + (texto(provNombre) ? ` · ${texto(provNombre)}` : '')).slice(0, 200);
}

export const okPorDefectoFotoCompra = (l, modo) =>
  !l.marcada && !l.rep && (modo === 'pedidos' || !l.ya);

// Líneas leídas de una hoja (respuesta del lector /compra) listas para
// revisar: nada se guarda hasta que Jose confirma. Marca dudosas (?),
// ya marcadas en la hoja, repetidas entre hojas y ya presentes en la lista.
export function lineasFotoCompra(respuesta, { hoja = 1, existentes = [], previas = [], proveedores = [] } = {}) {
  const yaHay = new Set(prepararCompra(existentes).filter(it => !it.hecho).map(it => norm(it.t)));
  const clave = l => norm(l.n) + '|' + norm(l.prov);
  const antes = new Set(arr(previas).map(clave));
  const salida = [];
  for (const l of arr(respuesta?.lineas)) {
    const provLeido = texto(l?.proveedor);
    const prov = buscarProveedorNombre(provLeido, proveedores);
    const provNombre = prov ? texto(prov.title) : provLeido;
    const t = [texto(l?.cantidad), texto(l?.producto)].filter(Boolean).join(' ')
      + (texto(l?.notas) ? ` · ${texto(l.notas)}` : '');
    const conProv = t + (provNombre ? ` · ${provNombre}` : '');
    const x = {
      t, t0: t, q: texto(l?.cantidad), n: texto(l?.producto),
      prov: provNombre, notas: texto(l?.notas),
      ok: false, duda: /\(\?\)/.test(t),
      ya: yaHay.has(norm(t)) || yaHay.has(norm(conProv)) || yaHay.has(norm(l?.producto)),
      marcada: Boolean(l?.marcada), hoja,
    };
    x.rep = antes.has(clave(x));
    antes.add(clave(x));
    salida.push(x);
  }
  return salida;
}
