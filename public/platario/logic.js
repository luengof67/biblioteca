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

// ---- Tanda 4: documentos y recetas (mismo formato que la clásica) ----
// Colección `documentos`: { title, cat, centro, tags[], desc, sub?,
// filePath/fileName/fileType/fileSize, textoBuscable, textoIndexadoEn,
// receta?{raciones,racionesNum,tiempoPrep,tiempoCoc,tiempoTotal,
// ingredientes[],pasos[],alergenos[],imagen,fuente{url,sitio,autor}} }.
// Los proveedores (cat proveedores) se siguen editando en su ficha de la
// tanda 1: el formulario de documento no los toca para no pisar productos.
export const CATS_DOC = [
  { id: 'libros', name: 'Libros' },
  { id: 'recetas', name: 'Recetas' },
  { id: 'fichas', name: 'Fichas técnicas' },
  { id: 'appcc', name: 'Normativa · APPCC' },
  { id: 'proveedores', name: 'Proveedores' },
  { id: 'catalogos', name: 'Catálogos' },
  { id: 'menus', name: 'Menús' },
  { id: 'formacion', name: 'Formación' },
];
export const nombreCatDoc = id => CATS_DOC.find(c => c.id === id)?.name || texto(id) || 'Documento';

export const SUBCATS_RECETA = [
  { id: 'entrantes', name: 'Entrantes y tapas' }, { id: 'ensaladas', name: 'Ensaladas' },
  { id: 'sopas', name: 'Sopas, cremas y caldos' }, { id: 'arroces', name: 'Arroces' },
  { id: 'pasta', name: 'Pasta' }, { id: 'legumbres', name: 'Legumbres' },
  { id: 'verduras', name: 'Verduras' }, { id: 'huevos', name: 'Huevos' },
  { id: 'pescados', name: 'Pescados y mariscos' }, { id: 'carnes', name: 'Carnes' },
  { id: 'aves', name: 'Aves y caza' }, { id: 'salsas', name: 'Salsas y fondos' },
  { id: 'guarniciones', name: 'Guarniciones' }, { id: 'masas', name: 'Masas y panadería' },
  { id: 'postres', name: 'Postres' }, { id: 'otros', name: 'Otras' },
];
export const nombreSubReceta = id => SUBCATS_RECETA.find(s => s.id === id)?.name || '';

export const ALERGENOS = [
  { id: 'gluten', name: 'Gluten' }, { id: 'crustaceos', name: 'Crustáceos' },
  { id: 'huevos', name: 'Huevos' }, { id: 'pescado', name: 'Pescado' },
  { id: 'cacahuetes', name: 'Cacahuetes' }, { id: 'soja', name: 'Soja' },
  { id: 'lacteos', name: 'Lácteos' }, { id: 'cascara', name: 'Frutos de cáscara' },
  { id: 'apio', name: 'Apio' }, { id: 'mostaza', name: 'Mostaza' },
  { id: 'sesamo', name: 'Sésamo' }, { id: 'sulfitos', name: 'Sulfitos' },
  { id: 'altramuces', name: 'Altramuces' }, { id: 'moluscos', name: 'Moluscos' },
];
export const nombreAlergeno = id => ALERGENOS.find(a => a.id === id)?.name || texto(id);

// Mismas reglas de detección que la clásica (detectarAlergenos).
const ALG_REGLAS = {
  gluten: { si: /\b(harinas?|trigo|cebada|centeno|avena|espelta|kamut|pan|panes|pan rallado|picatostes|pasta|espaguetis?|spaghetti|macarrones?|tallarines|fideos?|lasanas?|canelones|cuscus|couscous|semola|bulgur|seitan|cervezas?|galletas?|bizcochos?|soletillas?|hojaldre|masa quebrada|pasta brisa|obleas?|empanadillas?|tortillas? de trigo|brioche|croissants?|noquis|gnocchi|malta|tempura|panko)\b/,
            no: /\b(sin gluten|harina de (arroz|maiz|garbanzos?|almendras?|coco|trigo sarraceno|castana)|maicena|fecula|pasta de (curry|miso|sesamo|aceitunas?|pimiento|ajo|almendras?|avellanas?|pistachos?|cacao|achiote))\b/ },
  crustaceos: { si: /\b(gambas?|gambones?|langostinos?|carabineros?|cigalas?|bogavantes?|langostas?|cangrejos?|necoras?|buey de mar|centollos?|quisquillas?|camarones?|percebes?|krill)\b/ },
  huevos: { si: /\b(huevos?|yemas?|claras?|mayonesa|alioli|ali oli|merengue)\b/ },
  pescado: { si: /\b(pescados?|bacalao|merluza|pescadilla|atun|bonito|salmon|sardinas?|anchoas?|boquerones?|rape|lubina|dorada|rodaballo|caballa|jurel|emperador|pez espada|trucha|lenguado|gallo|mero|corvina|besugo|sargo|congrio|panga|tilapia|abadejo|arenques?|huevas|fumet|salsa de pescado|katsuobushi|dashi|surimi|palitos de cangrejo)\b/ },
  cacahuetes: { si: /\b(cacahuetes?|mani)\b/ },
  soja: { si: /\b(soja|soya|tofu|tempeh|miso|edamame|tamari)\b/ },
  lacteos: { si: /\b(leche|nata|mantequilla|quesos?|yogur|yogures|yogurt|requeson|mascarpone|ricotta|mozzarella|parmesano|burrata|ghee|suero|kefir|cuajada|bechamel|crema agria|creme fraiche|dulce de leche|helado)\b/,
             no: /\b(leche (de )?(coco|almendras?|avena|soja|arroz)|leche vegetal|mantequilla de (cacahuete|mani|almendras?)|queso vegano)\b/ },
  cascara: { si: /\b(almendras?|avellanas?|nuez|nueces|anacardos?|pistachos?|pecanas?|macadamias?|praline|mazapan|turron|frangipane)\b/, no: /\bnuez moscada\b/ },
  apio: { si: /\b(apio|apionabo)\b/ },
  mostaza: { si: /\b(mostaza)\b/ },
  sesamo: { si: /\b(sesamo|ajonjoli|tahini|tahin|gomasio)\b/ },
  sulfitos: { si: /\b(vinos?|vinagre|jerez|oporto|cava|vermut|vermu|sidra|mosto|pasas|orejones|brandy|cognac|conac|marsala|madeira|mirin|sake)\b/ },
  altramuces: { si: /\b(altramuz|altramuces|lupino|chochos)\b/ },
  moluscos: { si: /\b(mejillones?|almejas?|berberechos?|navajas?|vieiras?|zamburinas?|calamar|calamares|sepia|choco|chocos|pulpo|chipirones?|puntillitas?|chopitos?|ostras?|caracoles?|bigaros?|chirlas?|coquinas?)\b/ },
};
const ALG_PRODUCTOS = [
  [/\b(teriyaki|salsa de soja|shoyu)\b/, ['soja', 'gluten']],
  [/\b(tamari|miso)\b/, ['soja']],
  [/\b(hoisin)\b/, ['soja', 'gluten', 'sesamo']],
  [/\b(ponzu)\b/, ['soja', 'gluten', 'pescado']],
  [/\b(salsa de ostras)\b/, ['moluscos', 'soja', 'gluten']],
  [/\b(worcestershire|perrins|salsa inglesa)\b/, ['pescado', 'sulfitos', 'gluten']],
  [/\b(shichimi|togarashi|furikake|gomasio|za'?atar|dukkah)\b/, ['sesamo']],
  [/\b(ensalada de algas|wakame en ensalada|goma wakame|wakame alinad[ao]|ensalada wakame)\b/, ['sesamo', 'soja']],
  [/\b(pesto)\b/, ['lacteos', 'cascara']],
  [/\b(nutella|crema de cacao)\b/, ['lacteos', 'cascara', 'soja']],
  [/\b(pan de hamburguesa|pan brioche|pan de molde|brioche)\b/, ['gluten', 'huevos', 'lacteos', 'sesamo']],
  [/\b(kimchi)\b/, ['pescado', 'crustaceos']],
  [/\b(curry rojo|curry verde|pasta de curry)\b/, ['crustaceos', 'pescado']],
  [/\b(mayonesa|alioli)\b/, ['huevos', 'mostaza']],
];
export function detectarAlergenos(ingredientes) {
  const out = new Set();
  for (const linea of arr(ingredientes)) {
    const l = String(linea || '');
    if (l.startsWith('## ')) continue;
    const t = norm(l);
    for (const [id, r] of Object.entries(ALG_REGLAS)) {
      if (r.si.test(t) && !(r.no && r.no.test(t))) out.add(id);
    }
    for (const [re, ids] of ALG_PRODUCTOS) if (re.test(t)) ids.forEach(a => out.add(a));
  }
  return ALERGENOS.map(a => a.id).filter(id => out.has(id));
}

export function sinMarkdown(t) {
  return String(t ?? '')
    .replace(/!?\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/\*\*([^*]+)\*\*/g, '$1').replace(/__([^_]+)__/g, '$1')
    .replace(/\s{2,}/g, ' ').trim();
}
const limpiaLineaReceta = l => l.startsWith('## ') ? '## ' + sinMarkdown(l.slice(3)) : sinMarkdown(l);
export const lineasTextoReceta = txt => String(txt || '').split(/\r?\n/)
  .map(s => s.trim()).filter(Boolean)
  .map(s => /^#+\s*/.test(s) ? '## ' + s.replace(/^#+\s*/, '') : s);

const CLASIF_RECETA = [
  ['postres', 5, /\b(postres?|tartas?|bizcochos?|flan|flanes|natillas|helados?|sorbetes?|mousse|galletas?|brownies?|cheesecake|tiramisu|crema catalana|arroz con leche|torrijas?|magdalenas?|muffins?|cupcakes?|cookies?|trufas?|bombones|merengues?|profiteroles?|coulant|panna cotta|pudin|compota|mermelada|confitura|dulces?|reposteria|churros|crepes?|tortitas|gofres|pastel|pasteles|semifrio|bavaresa|cremoso de)\b/],
  ['masas', 4, /\b(pan|panes|masa madre|focaccia|chapata|baguette|brioche|bollos?|bolleria|pizzas?|empanadas?|empanadillas?|hojaldre|masa quebrada|panaderia|croissants?)\b/],
  ['salsas', 4, /\b(salsas?|fondos?|demi ?glace|vinagretas?|mayonesa|alioli|pesto|bechamel|veloute|holandesa|bearnesa|chimichurri|romesco|mojo|mojos|aderezo|reduccion|fumet|caldo base)\b/],
  ['arroces', 4, /\b(arroz|arroces|paella|risotto|fideua)\b/],
  ['pasta', 4, /\b(pasta|espaguetis?|spaghetti|macarrones|tallarines|lasanas?|canelones|raviolis?|noquis|gnocchi|tortellini|penne|fettuccine|tagliatelle|linguine)\b/],
  ['legumbres', 4, /\b(legumbres?|lentejas|garbanzos|alubias|judiones|fabada|cocido|potaje|hummus|humus|frijoles|pochas)\b/],
  ['sopas', 4, /\b(sopas?|cremas? de|crema fria|pures? de|caldos?|consome|gazpacho|salmorejo|ajoblanco|vichyssoise|minestrone|ramen|porra)\b/],
  ['ensaladas', 4, /\b(ensaladas?|ensaladilla|poke|tabule)\b/],
  ['entrantes', 3, /\b(entrantes?|aperitivos?|tapas?|pinchos?|croquetas?|canapes?|montaditos?|brochetas?|nachos|carpaccio|tartar|pate|terrina|tostas?|dip)\b/],
  ['guarniciones', 3, /\b(guarnicion|guarniciones|acompanamiento|pure de patata|patatas fritas|patatas panaderas|patatas asadas)\b/],
  ['huevos', 3, /\b(tortillas?|huevos?|revueltos?|frittata|quiche|shakshuka)\b/],
  ['pescados', 3, /\b(pescados?|marisco|mariscos|bacalao|merluza|atun|bonito|salmon|sardinas|boquerones|rape|lubina|dorada|rodaballo|gambas|langostinos|pulpo|calamares|sepia|mejillones|almejas|vieiras|chipirones|cigalas|bogavante|txangurro|ceviche)\b/],
  ['aves', 3, /\b(pollo|pavo|pato|codorniz|codornices|perdiz|perdices|faisan|pintada|picanton|magret|caza|conejo|liebre|jabali|ciervo|venado|corzo)\b/],
  ['carnes', 3, /\b(carnes?|ternera|vaca|buey|cerdo|cordero|cabrito|cochinillo|secreto|presa|pluma|solomillo|entrecot|chuleton|costillas?|albondigas|hamburguesas?|carrilleras?|rabo de toro|estofado|lomo|callos|guiso de carne)\b/],
  ['verduras', 3, /\b(verduras?|hortalizas|pisto|berenjenas?|calabacin|calabacines|alcachofas|setas|champinones|esparragos|espinacas|acelgas|brocoli|coliflor|menestra|pimientos rellenos|vegano|vegetariano)\b/],
];
export function clasificarReceta(rec) {
  const fuentes = [[rec?.titulo || '', 3], [arr(rec?.categoriaWeb).join(' , '), 4], [arr(rec?.etiquetas).join(' , '), 1]];
  let mejor = null, max = 0;
  for (const [id, peso, re] of CLASIF_RECETA) {
    let p = 0;
    for (const [txt, f] of fuentes) if (re.test(norm(txt))) p += peso * f;
    if (p > max) { max = p; mejor = id; }
  }
  if (mejor) return mejor;
  const ing = norm(arr(rec?.ingredientes).join(' \n '));
  for (const id of ['pescados', 'aves', 'carnes', 'legumbres', 'verduras']) {
    if (CLASIF_RECETA.find(c => c[0] === id)[2].test(ing)) return id;
  }
  return 'otros';
}

// Interpretar texto pegado sin IA, igual que parsearTexto de la clásica.
export function parsearTextoReceta(textoEntrada, tituloPagina = '') {
  const lineas = String(textoEntrada || '').split(/\r?\n/)
    .map(s => s.replace(/[ \t]+/g, ' ').trim()).filter(Boolean);
  const N = lineas.map(norm);
  const RE_ING = /^(los )?ingredientes?\b|^ingredients?\b/;
  const RE_PAS = /^(elaboracion|preparacion|modo de (preparacion|elaboracion|hacerlo)|instrucciones|pasos|procedimiento|metodo|como (se )?(hace|prepara)|directions|instructions|method|steps)\b/;
  const RE_FIN = /^(notas?|consejos?|trucos?|sugerencias?|comentarios?|valoraci|te puede interesar|tambien te puede|recetas relacionadas|otras recetas|comparte|compartir|informacion nutricional|valores nutricionales|nutricion|notes|tips|deja un comentario|suscri)/;
  const encabezado = (n, re) => re.test(n) && n.length < 70;
  let iIng = N.findIndex(n => encabezado(n, RE_ING));
  let iPas = N.findIndex((n, i) => i > iIng && encabezado(n, RE_PAS));
  const fin = desde => {
    const k = N.findIndex((n, i) => i > desde && RE_FIN.test(n) && n.length < 60);
    return k < 0 ? lineas.length : k;
  };
  let ingredientes = [], pasos = [];
  const esCantidad = l => /^([\d½¼¾⅓⅔]|un[ao]?s?\b|medi[oa]\b|una pizca|pizca|sal\b|pimienta\b|aceite\b|chorro|un chorrito|c\/?s\b|al gusto)/i.test(norm(l));
  if (iIng >= 0) {
    const hasta = iPas > iIng ? iPas : fin(iIng);
    ingredientes = lineas.slice(iIng + 1, hasta);
    if (iPas < 0) {
      const esPaso = l => !esCantidad(l) && (l.length >= 90 || (/\.$/.test(l) && l.split(' ').length > 5));
      let k = 0;
      while (k < ingredientes.length && !esPaso(ingredientes[k])) k++;
      pasos = ingredientes.slice(k); ingredientes = ingredientes.slice(0, k);
    }
  } else {
    let best = [0, 0];
    for (let i = 0; i < lineas.length; i++) {
      let j = i;
      while (j < lineas.length && esCantidad(lineas[j]) && lineas[j].length < 90) j++;
      if (j - i > best[1] - best[0]) best = [i, j];
      if (j > i) i = j - 1;
    }
    if (best[1] - best[0] >= 3) {
      iIng = best[0] - 1; ingredientes = lineas.slice(best[0], best[1]); iPas = best[1] - 1;
    }
  }
  if (iPas >= 0 && !pasos.length) pasos = lineas.slice(iPas + 1, fin(iPas));
  const parte = l => /^(para (el|la|los|las)\b|[^.]{2,40}:$)/i.test(l) && l.length < 50;
  const limpiaIng = l => parte(l) ? '## ' + l.replace(/:$/, '') : l.replace(/^[-•·*▪◦–]\s*/, '');
  const limpiaPaso = l => parte(l) ? '## ' + l.replace(/:$/, '')
    : l.replace(/^(paso\s*\d+\s*[:.)-]?\s*|\d{1,2}\s*[.)º-]\s*)/i, '').trim();
  ingredientes = ingredientes.map(limpiaIng).filter(l => l && !/^(imprimir|guardar|print|\d+\s*$)/i.test(norm(l)));
  pasos = pasos.map(limpiaPaso).filter(l => l && l.length > 2);
  const todo = lineas.join('\n');
  const rac = (todo.match(/(\d+)\s*(raciones|personas|comensales|porciones|unidades|servings)/i) || [])[0] || '';
  const tiempo = re => ((todo.match(re) || [])[2] || '').trim();
  const T = '[:\\s]*((?:\\d+\\s*(?:h|horas?|hrs?)\\.?\\s*)?(?:\\d+\\s*(?:min|minutos)\\.?)?)';
  let tituloRec = String(tituloPagina || '').split(/\s+[|·–—-]\s+/)[0].trim();
  if (!tituloRec && iIng > 0 && lineas[0].length < 90) tituloRec = lineas[0];
  return {
    titulo: tituloRec, descripcion: '', raciones: rac,
    tiempoPrep: tiempo(new RegExp('(tiempo de preparaci[oó]n|preparaci[oó]n)' + T, 'i')),
    tiempoCoc: tiempo(new RegExp('(tiempo de cocci[oó]n|cocci[oó]n)' + T, 'i')),
    tiempoTotal: tiempo(new RegExp('(tiempo total|total)' + T, 'i')),
    ingredientes: ingredientes.slice(0, 120), pasos: pasos.slice(0, 80),
  };
}

export function tituloLimpioReceta(t) {
  let x = sinMarkdown(t).split(/\s+[|·–—]\s+|\s+-\s+(?=[A-ZÁÉÍÓÚ][^-]*$)/)[0].trim();
  x = x.replace(/^(la\s+)?(mejor\s+)?receta\s+(f[aá]cil\s+|casera\s+|tradicional\s+|original\s+)?(de|del)\s+/i, '');
  x = x.replace(/^c[oó]mo (hacer|preparar|cocinar)\s+(un[ao]?s?\s+|el\s+|la\s+|los\s+|las\s+)?/i, '')
    .replace(/[:,]\s+(la|una|nuestra|mi)?\s*receta\b.*$/i, '');
  const corto = x.replace(/[,:;.]?\s+(para|que|con la que|con el que|ideal para|perfect[ao]s? para|y sorprende|¡).*$/i, '').trim();
  if (corto.length >= 12) x = corto;
  x = x.replace(/[.!¡]+$/, '').trim();
  return x ? x[0].toUpperCase() + x.slice(1) : t;
}

export const MAX_TEXTO_BUSCABLE = 50000;
export const textoBuscableRecortado = t =>
  String(t || '').replace(/[ \t]+/g, ' ').trim().slice(0, MAX_TEXTO_BUSCABLE);

export function tituloDeArchivo(name) {
  let t = String(name || '').replace(/\.[^.]+$/, '').replace(/[_\-.]+/g, ' ').replace(/\s+/g, ' ').trim();
  t = t ? t.charAt(0).toUpperCase() + t.slice(1) : 'Documento';
  return t.slice(0, 200);
}

// Buscador como el de la clásica (matchesQuery): incluye el texto de dentro
// del PDF (textoBuscable), ingredientes, productos y nombres de archivo.
export function coincideBusquedaDoc(d, q) {
  const consulta = norm(q);
  if (!consulta) return true;
  const hay = [d?.title, d?.titulo, d?.desc, d?.contact, d?.phone, d?.email, d?.fileName,
    nombreCatDoc(d?.cat), nombreSubReceta(d?.sub), ...arr(d?.tags),
    ...arr(d?.receta?.ingredientes), ...arr(d?.receta?.pasos),
    ...arr(d?.productos).map(p => p?.n), ...arr(d?.archivos).map(a => a?.name),
    d?.textoBuscable].map(norm).join(' | ');
  return consulta.split(' ').filter(Boolean).every(w => hay.includes(w));
}

// Datos del formulario de documento (datosFormulario de la clásica).
// Devuelve también los campos a borrar al cambiar de categoría, para
// guardar con updateMask sin pisar el resto (receta, cpProveedor…).
export function datosDocumentoFormulario(v, old = null) {
  const cat = texto(v?.cat) || 'fichas';
  const datos = {
    title: texto(v?.title).slice(0, 200),
    cat,
    centro: texto(v?.centro) || 'ambos',
    tags: Array.isArray(v?.tags) ? v.tags.map(texto).filter(Boolean)
      : String(v?.tags || '').split(',').map(t => t.trim()).filter(Boolean),
    desc: texto(v?.desc),
  };
  const borrar = [];
  for (const k of ['contact', 'phone', 'email', 'horaLimite', 'minimo', 'dias']) {
    if (old && k in old && cat !== 'proveedores') borrar.push(k);
  }
  if (cat === 'recetas' && texto(v?.sub)) datos.sub = texto(v.sub).slice(0, 40);
  else if (old && 'sub' in old) borrar.push('sub');
  return { datos, borrar };
}

export const racionesBaseReceta = r => {
  const n = parseFloat(String(r?.racionesNum
    || (String(r?.raciones || '').match(/\d+([.,]\d+)?/) || [])[0] || '').replace(',', '.'));
  return n > 0 ? n : null;
};

// Datos de receta tal como los guarda guardarReceta de la clásica.
export function datosRecetaFormulario(v) {
  const ingredientes = arr(v?.ingredientes).map(String).map(limpiaLineaReceta).filter(Boolean);
  const pasos = arr(v?.pasos).map(String).map(limpiaLineaReceta).filter(Boolean);
  const raciones = texto(v?.raciones);
  const fuenteUrl = texto(v?.url);
  const fuente = { url: fuenteUrl, sitio: texto(v?.sitio), autor: texto(v?.autor) };
  if (fuenteUrl && !fuente.sitio) {
    try { fuente.sitio = new URL(fuenteUrl).hostname.replace(/^www\./, ''); } catch { /* url a mano */ }
  }
  return {
    title: texto(v?.title).slice(0, 200),
    cat: 'recetas',
    sub: texto(v?.sub) || clasificarReceta({ titulo: v?.title, ingredientes }),
    centro: texto(v?.centro) || 'ambos',
    tags: (Array.isArray(v?.tags) ? v.tags : String(v?.tags || '').split(','))
      .map(t => texto(t)).filter(Boolean).slice(0, 8),
    desc: texto(v?.desc),
    receta: {
      raciones, racionesNum: racionesBaseReceta({ raciones }),
      tiempoPrep: texto(v?.tiempoPrep), tiempoCoc: texto(v?.tiempoCoc),
      tiempoTotal: texto(v?.tiempoTotal),
      ingredientes, pasos,
      alergenos: ALERGENOS.map(a => a.id).filter(id => arr(v?.alergenos).includes(id)),
      imagen: texto(v?.imagen),
      fuente,
    },
  };
}

const fmtNumReceta = n => n >= 10 ? String(Math.round(n))
  : String(Math.round(n * 10) / 10).replace('.', ',');
// Escala la cantidad inicial de un ingrediente (partirCantidad con factor).
export function escalarLineaIngrediente(linea, factor = 1) {
  const l = limpiaLineaReceta(String(linea || ''));
  if (l.startsWith('## ')) return { q: '', resto: l.slice(3), sub: true };
  const m = l.match(RE_CANT);
  if (!m) return { q: '', resto: l, sub: false };
  const a = numeroCantidad(m[1]);
  if (!Number.isFinite(a)) return { q: '', resto: l, sub: false };
  let q = factor === 1 ? m[1] : fmtNumReceta(a * factor);
  if (m[3]) q += '-' + (factor === 1 ? m[3] : fmtNumReceta(numeroCantidad(m[3]) * factor));
  return { q, resto: l.slice(m[0].length), sub: false };
}

// Páginas a compartir de un libro ("12-15, 20"), máx. 20 como la clásica.
export function leerPaginasCompartir(txt, total, max = 20) {
  const pags = [];
  for (const parte of String(txt || '').split(/[,;\s]+/).filter(Boolean)) {
    const m = /^(\d+)(?:\s*-\s*(\d+))?$/.exec(parte);
    if (!m) throw new Error(`No entiendo «${parte}». Escribe por ejemplo: 12-15, 20`);
    let a = +m[1], b = m[2] ? +m[2] : a;
    if (b < a) [a, b] = [b, a];
    if (a < 1 || b > total) throw new Error(`El libro tiene ${total} páginas.`);
    for (let i = a; i <= b; i++) if (!pags.includes(i)) pags.push(i);
    if (pags.length > max) throw new Error(`Máximo ${max} páginas por envío.`);
  }
  if (!pags.length) throw new Error('Escribe qué páginas quieres compartir.');
  return pags.sort((x, y) => x - y);
}
export function resumenPaginas(p) {
  const r = [];
  for (let i = 0; i < p.length; i++) {
    let j = i;
    while (p[j + 1] === p[j] + 1) j++;
    r.push(j > i ? `${p[i]}-${p[j]}` : `${p[i]}`);
    i = j;
  }
  return r.join('_');
}

// ---- Tanda 5: eventos, preparaciones, panel de hoy y gasto ----
// Colecciones `eventos`, `prepFichas` y `prepTareas`, formato exacto de la
// clásica. Evento: { fecha, hora, serv, cliente, centro, pax, paxNota,
// ninos, pan, menuId, platos[{s,n,a?,c?,u?}], parts[], pend[], sala, por }.
// prepFichas (id = clave): { plato, clave, sug, elab[{n,a,compra,prov?}], por }.
// prepTareas (id = clave de tarea): { k, hecho?, fecha?, t?, q?, quitada?,
// enviado? } y manuales { k:'manual', manual:true, t, q, fecha, dest, hecho, c }.
export const SECS_EVENTO = [
  { id: 'coctel', n: 'Cóctel', g: 'Cóctel' },
  { id: 'entrantes', n: 'Entrantes', g: 'Entrantes' },
  { id: 'primero', n: 'Primer plato', g: 'Primeros' },
  { id: 'principal', n: 'Principal', g: 'Principales' },
  { id: 'eleccion', n: 'Principal a elegir', g: 'Principales' },
  { id: 'postre', n: 'Postre', g: 'Postres' },
  { id: 'infantil', n: 'Menú infantil', g: 'Menú infantil' },
  { id: 'otros', n: 'Otros', g: 'Otros' },
];
export const GRUPOS_EVENTO = ['Cóctel', 'Entrantes', 'Primeros', 'Principales', 'Postres', 'Menú infantil', 'Otros'];
export const secEvento = id => SECS_EVENTO.find(s => s.id === id) || SECS_EVENTO[SECS_EVENTO.length - 1];
export const CUANDO_PREP = [
  { id: 'd3', n: '3 días antes', d: 3 }, { id: 'd2', n: '2 días antes', d: 2 },
  { id: 'd1', n: 'Día anterior', d: 1 }, { id: 'd0', n: 'Mismo día', d: 0 },
  { id: 'pase', n: 'Al pase', d: 0 },
];
export const cuandoPrep = id => CUANDO_PREP.find(c => c.id === id) || CUANDO_PREP[2];

export const isoDeFecha = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
export const fechaDeIso = iso => {
  const [y, m, d] = String(iso || '').split('-').map(Number);
  return new Date(y || 2000, (m || 1) - 1, d || 1);
};
export const sumaDiasIso = (iso, n) => {
  const d = fechaDeIso(iso);
  d.setDate(d.getDate() + n);
  return isoDeFecha(d);
};
export const lunesDeIso = iso => {
  const d = fechaDeIso(iso);
  d.setDate(d.getDate() - (d.getDay() + 6) % 7);
  return isoDeFecha(d);
};
const DSEM = ['Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado', 'Domingo'];
const DABR = ['lun', 'mar', 'mié', 'jue', 'vie', 'sáb', 'dom'];
export const diaEvento = iso => {
  const f = fechaDeIso(iso);
  return `${DSEM[(f.getDay() + 6) % 7]} ${f.getDate()}`;
};
export const diaLargoEvento = iso => {
  const f = fechaDeIso(iso);
  return `${DSEM[(f.getDay() + 6) % 7]} ${f.getDate()} de ${f.toLocaleDateString('es-ES', { month: 'long' })}`;
};
export const diaCortoIso = iso => {
  const f = fechaDeIso(iso);
  return `${DABR[(f.getDay() + 6) % 7]} ${f.getDate()}`;
};

export const evTotalPax = e => (+e?.pax || 0) + (+e?.ninos || 0);
export const evPan = e => (e?.pan ? (+e.pax || 0) : 0) + (+e?.ninos || 0);
export const tieneRecuento = l => l?.c !== undefined && l?.c !== null && l?.c !== '';
export function ordenEvento(e) {
  const m = String(e?.hora || '').match(/(\d{1,2})[:.h](\d{2})/);
  if (m) return m[1].padStart(2, '0') + ':' + m[2];
  return ({ Desayuno: '08:00', Almuerzo: '13:00', Comida: '14:00', Cóctel: '14:00', Merienda: '17:30', Cena: '21:00' })[e?.serv] || '12:00';
}
export const ordenarEventos = xs => arr(xs).filter(e => e && !e.borrado)
  .sort((a, b) => (String(a.fecha || '') + ordenEvento(a)).localeCompare(String(b.fecha || '') + ordenEvento(b)));
export const eventosSemana = (eventos, semanaIso, centro = 'todos') => {
  const fin = sumaDiasIso(semanaIso, 6);
  return ordenarEventos(eventos).filter(e => e.fecha >= semanaIso && e.fecha <= fin
    && (centro === 'todos' || (e.centro || 'guadiana') === centro || e.centro === 'ambos'));
};

// Cantidad de un plato en un evento (cantLinea de la clásica).
export function cantLineaEvento(e, l, pct = 60) {
  const pax = +e?.pax || 0, u = Math.max(1, +l?.u || 1);
  let base, esPct = false;
  if (tieneRecuento(l)) base = +l.c;
  else if (l?.s === 'eleccion') { base = Math.ceil(pax * pct / 100); esPct = true; }
  else if (l?.s === 'infantil') base = +e?.ninos || 0;
  else base = pax;
  return { q: base * u, uds: u > 1, pct: esPct };
}
export const claveNombre = n => norm(n).replace(/\([^)]*\)/g, ' ')
  .replace(/[^a-z0-9ñ ]/g, ' ').replace(/\s+/g, ' ').trim();
export const nombreLimpioPlato = n => String(n || '').replace(/\s*\(\d+\)\s*/g, ' ').replace(/\s+/g, ' ').trim();
export const nombreCortoPlato = n => {
  const s = nombreLimpioPlato(n).split(/,|\s+(?:con|al|a la|en|y)\s+/i)[0].trim();
  return s.length > 28 ? s.slice(0, 26) + '…' : s;
};

export function agregarPlatosEventos(evs, pct = 60) {
  const G = {};
  for (const e of arr(evs)) {
    for (const l of arr(e.platos)) {
      if (!l?.n) continue;
      const { q, uds, pct: esPct } = cantLineaEvento(e, l, pct);
      if (!q) continue;
      const g = secEvento(l.s).g, k = claveNombre(l.n) + (uds ? '#u' : '');
      const grp = G[g] || (G[g] = new Map());
      if (!grp.has(k)) grp.set(k, { n: nombreLimpioPlato(l.n) + (uds ? ' (uds)' : ''), tot: 0, por: [] });
      const it = grp.get(k);
      it.tot += q;
      it.por.push(`${e.cliente}${esPct ? '*' : ''} ${q}`);
    }
  }
  return G;
}
export function filasResumenEventos(evs, pct = 60, grupos = GRUPOS_EVENTO) {
  const G = agregarPlatosEventos(evs, pct), filas = [];
  for (const g of grupos) {
    if (!G[g] || !G[g].size) continue;
    filas.push({ g });
    for (const it of G[g].values()) {
      filas.push({
        n: it.n,
        sv: it.por.length > 1 ? it.por.join(' + ') : it.por[0].replace(/\s\d+$/, ''),
        q: it.tot,
      });
    }
  }
  return filas;
}
export function filasPanEventos(evs, porDia) {
  const conPan = arr(evs).filter(e => evPan(e) > 0);
  if (!conPan.length) return [];
  const filas = [{ g: 'Pan · 1 por comensal en menús sentados' }];
  if (porDia) {
    for (const f of [...new Set(conPan.map(e => e.fecha))]) {
      const ds = conPan.filter(e => e.fecha === f);
      filas.push({
        n: `Pan ${diaEvento(f)}`,
        sv: ds.map(e => `${e.cliente} ${evPan(e)}`).join(' + '),
        q: ds.reduce((s, e) => s + evPan(e), 0),
      });
    }
  } else {
    for (const e of conPan) filas.push({ n: 'Pan', sv: e.cliente, q: evPan(e) });
  }
  filas.push({ n: 'Total pan', sv: '', q: conPan.reduce((s, e) => s + evPan(e), 0), t: true });
  return filas;
}
export const notaCalculoEventos = (evs, pct = 60) =>
  arr(evs).some(e => arr(e.platos).some(l => l.s === 'eleccion' && !tieneRecuento(l)))
    ? `* Principales a elegir sin recuento: ${pct} % de los pax para cada opción, redondeado hacia arriba.`
    : 'Principales con su recuento.';

// Menú pegado como texto (leerMenuTexto de la clásica).
export function leerMenuTexto(txt) {
  const out = [];
  let sec = 'entrantes', last = null, prevLen = 0;
  const nuevo = (s, raw) => {
    let n = raw.replace(/^[·•\-–—*]+\s*/, '').replace(/^\d{1,2}\s*[.)]\s+/, '')
      .replace(/^[12]\s*[ºª°]\s*[-–:]?\s*/, '').trim();
    let a = '';
    const m = n.match(/\s*\(\s*([\d\s,.\-–]+)\s*\)\s*\.?\s*$/);
    if (m) {
      a = m[1].replace(/\s+/g, '').replace(/[–.]/g, m[1].includes('-') ? '-' : ',');
      n = n.slice(0, m.index);
    }
    n = n.replace(/[.;:]\s*$/, '').trim();
    if (!n) return;
    last = { s, n, a };
    out.push(last);
  };
  for (const linea of String(txt || '').split(/\r?\n/)) {
    const raw = linea.replace(/\s+/g, ' ').trim();
    if (!raw) continue;
    const l = norm(raw);
    const mAl = raw.match(/^al[eé]rgenos?\s*:?\s*(.+)$/i);
    if (mAl) { if (last) last.a = mAl[1].replace(/\.$/, '').trim(); continue; }
    if (/^\(?\s*[\d\s,.\-–]+\s*\)?\.?$/.test(raw)) {
      if (last) last.a = raw.replace(/[()\s.]/g, '');
      continue;
    }
    if (/€|^(incluid|incluye|precio|iva\b|agua|vino|bebida|cafe|refresco|cerveza|zumo)/.test(l)) continue;
    if (last && prevLen > 40 && /^[a-zñáéíóúü]/.test(raw)) {
      const prev = last, antes = out.length;
      nuevo(prev.s, prev.n + ' ' + raw);
      if (out.length > antes) {
        const nl = out.pop();
        prev.n = nl.n;
        if (nl.a) prev.a = nl.a;
      }
      last = prev; prevLen = raw.length;
      continue;
    }
    prevLen = raw.length;
    let s = null;
    if (/^1\s*[ºª°]/.test(raw)) { sec = 'primero'; nuevo(sec, raw); continue; }
    if (/^2\s*[ºª°]/.test(raw)) { sec = 'principal'; nuevo(sec, raw); continue; }
    if (/^coctel/.test(l) && l.length < 40) s = 'coctel';
    else if (/^entrantes?\b/.test(l) && l.length < 50) s = 'entrantes';
    else if (/^primer/.test(l) && l.length < 30) s = 'primero';
    else if (/elegir|eleccion/.test(l) && l.length < 50) s = 'eleccion';
    else if (/^(segundo|plato principal|principal|plato unico)/.test(l) && l.length < 40) s = 'principal';
    else if (/^postres?\b/.test(l) && l.length < 60) s = 'postre';
    else if (/^(menu infantil|infantil|ninos)/.test(l) && l.length < 40) s = 'infantil';
    if (s) {
      sec = s; last = null;
      const resto = raw.match(/^[^:;]*[:;]\s*(.+)$/);
      if (resto && !/elegir|uno\)?$/i.test(resto[1])) nuevo(sec, resto[1]);
      continue;
    }
    if (/^menu\b/.test(l) && l.length < 40) continue;
    nuevo(sec, raw);
  }
  return out;
}

const lineasEvento = txt => (Array.isArray(txt) ? txt : String(txt || '').split(/\r?\n/))
  .map(s => texto(s)).filter(Boolean).slice(0, 60).map(s => s.slice(0, 200));

// Datos del formulario de evento (guardarEvento de la clásica).
export function datosEventoFormulario(v) {
  const platos = arr(v?.platos).filter(l => texto(l?.n)).slice(0, 120).map(l => {
    const p = { s: secEvento(l.s).id, n: texto(l.n).slice(0, 200) };
    if (texto(l.a)) p.a = texto(l.a).slice(0, 80);
    if (tieneRecuento(l) && !Number.isNaN(+l.c)) p.c = Math.max(0, Math.min(5000, Math.round(+l.c)));
    if (+l.u > 1) p.u = Math.min(50, Math.round(+l.u));
    return p;
  });
  return {
    fecha: texto(v?.fecha),
    hora: texto(v?.hora).slice(0, 20),
    serv: texto(v?.serv) || 'Comida',
    cliente: texto(v?.cliente).slice(0, 200),
    centro: texto(v?.centro) || 'guadiana',
    pax: Math.max(0, Math.min(5000, parseInt(v?.pax, 10) || 0)),
    paxNota: texto(v?.paxNota).slice(0, 40),
    ninos: Math.max(0, Math.min(500, parseInt(v?.ninos, 10) || 0)),
    pan: Boolean(v?.pan),
    menuId: texto(v?.menuId),
    platos,
    parts: lineasEvento(v?.parts),
    pend: lineasEvento(v?.pend),
    sala: texto(v?.sala).slice(0, 300),
  };
}

// Gasto asignado a un evento: estimado (total) y apuntado
// (importeApuntadoTotal) siempre separados, como en el resto de Platario.
export function gastoEventoCalc(evento, pedidosRaw) {
  const ps = arr(pedidosRaw).filter(p => p && !p.borrado && p.estado !== 'preparado'
    && p.eventoId && p.eventoId === evento?.id);
  const estimado = Math.round(ps.reduce((s, p) => s + (numero(p.total) || 0), 0) * 100) / 100;
  const conApuntado = ps.filter(p => numero(p.importeApuntadoTotal ?? p.importeApuntado) !== null);
  const apuntado = conApuntado.length
    ? Math.round(conApuntado.reduce((s, p) => s + numero(p.importeApuntadoTotal ?? p.importeApuntado), 0) * 100) / 100
    : null;
  const pax = evTotalPax(evento);
  return {
    pedidos: ps.length, total: estimado, estimado, apuntado,
    porPax: pax > 0 && ps.length ? estimado / pax : null,
    porPaxApuntado: pax > 0 && apuntado !== null ? apuntado / pax : null,
    sinPrecio: ps.reduce((s, p) => s + (numero(p.sinPrecio) || 0), 0),
  };
}
export function opcionesEventoLista(eventos, hoyIso) {
  const desde = sumaDiasIso(hoyIso, -60);
  return ordenarEventos(eventos).filter(e => e.fecha >= desde)
    .sort((a, b) => (b.fecha + (b.hora || '')).localeCompare(a.fecha + (a.hora || '')));
}
export const nombreEventoDe = (eventos, id) => {
  const e = arr(eventos).find(x => x.id === id);
  return e ? `${diaEvento(e.fecha)} · ${e.cliente}` : '';
};

// ---- Preparaciones (calcularPrep de la clásica) ----
export const idSeguroPrep = k => String(k).replace(/\//g, '-').slice(0, 600);
export function calcularPreparaciones({ eventos = [], prepFichas = [], prepTareas = [],
  semanaIso, centro = 'todos', pct = 60 } = {}) {
  const ini = semanaIso, fin = sumaDiasIso(semanaIso, 9);
  const visible = e => centro === 'todos' || (e.centro || 'guadiana') === centro || e.centro === 'ambos';
  const evs = ordenarEventos(eventos).filter(e => e.fecha >= ini && e.fecha <= fin && visible(e));
  const fichaDe = nombre => arr(prepFichas).find(f => f.clave === claveNombre(nombre));
  const T = new Map(), C = new Map(), sinFicha = new Map(), platos = new Map();
  for (const e of evs) {
    for (const l of arr(e.platos)) {
      if (!l?.n) continue;
      const { q, uds } = cantLineaEvento(e, l, pct);
      const ficha = fichaDe(l.n);
      const enSemana = e.fecha >= ini && e.fecha <= sumaDiasIso(semanaIso, 6);
      if (enSemana && !platos.has(claveNombre(l.n))) {
        platos.set(claveNombre(l.n), { n: nombreLimpioPlato(l.n), ficha: ficha || null });
      }
      if (!ficha) {
        if (enSemana) sinFicha.set(claveNombre(l.n), nombreLimpioPlato(l.n));
        continue;
      }
      for (const el of arr(ficha.elab)) {
        if (!el?.n) continue;
        const cu = cuandoPrep(el.a);
        const fecha = sumaDiasIso(e.fecha, -cu.d);
        const dest = { cli: e.cliente, fecha: e.fecha, q, id: e.id };
        if (el.compra) {
          const k = claveNombre(el.n) + '|' + claveNombre(el.prov || '');
          const c = C.get(k) || { k, n: el.n, prov: el.prov || '', q: 0, uds, dest: [], centros: new Set(), sug: false };
          c.q += q; c.dest.push(dest);
          c.centros.add(e.centro || 'guadiana');
          c.sug = c.sug || Boolean(ficha.sug);
          if (fecha < (c.fecha || '9999')) c.fecha = fecha;
          C.set(k, c);
          continue;
        }
        const key = `${fecha}|${claveNombre(el.n)}${uds ? '#u' : ''}`;
        const t = T.get(key) || {
          key, fecha, fechaOrig: fecha, n: el.n, nOrig: el.n,
          q: 0, uds, d: cu.d, pase: el.a === 'pase', dest: [], sug: false,
        };
        t.q += q; t.dest.push(dest); t.sug = t.sug || Boolean(ficha.sug);
        T.set(key, t);
      }
    }
  }
  const estado = new Map(arr(prepTareas).filter(x => !x.manual).map(x => [x.id, x]));
  const tareas = [];
  for (const t of T.values()) {
    const s = estado.get(idSeguroPrep(t.key));
    if (s) {
      if (s.quitada) continue;
      if (s.fecha) t.fecha = s.fecha;
      if (s.t) t.n = s.t;
      if (s.q !== undefined && s.q !== null && s.q !== '') t.qMan = s.q;
      t.hecho = Boolean(s.hecho);
    }
    tareas.push(t);
  }
  for (const x of arr(prepTareas).filter(x => x.manual
    && (centro === 'todos' || !x.c || x.c === centro || x.c === 'ambos'))) {
    tareas.push({
      key: x.id, manual: true, fecha: x.fecha, n: x.t || '', qMan: x.q,
      hecho: Boolean(x.hecho), d: 0, dest: [], destTxt: x.dest || '', pase: false, centro: x.c || '',
    });
  }
  const compras = [...C.values()]
    .filter(c => c.fecha >= ini && c.fecha <= sumaDiasIso(semanaIso, 6))
    .map(c => ({
      ...c, centros: [...c.centros],
      enviado: Boolean((arr(prepTareas).find(x => x.id === idSeguroPrep(`compra|${ini}|${c.k}`)) || {}).enviado),
    }));
  return { tareas, compras, sinFicha: [...sinFicha.values()], platos: [...platos.values()] };
}
export const qTareaPrep = t => t?.qMan !== undefined && t?.qMan !== null && t?.qMan !== ''
  ? String(t.qMan) : (t?.q ? `${t.q}${t.uds ? ' uds' : ''}` : '');
export function grupoDestinoPrep(t) {
  if (t.manual) return t.destTxt ? '→ ' + t.destTxt : 'Añadidas a mano';
  const vistos = [];
  for (const d of arr(t.dest)) {
    const s = `${d.cli} · ${diaCortoIso(d.fecha)}`;
    if (!vistos.includes(s)) vistos.push(s);
  }
  return '→ ' + vistos.join(' + ');
}
export const desgloseTareaPrep = t => (!t.manual && arr(t.dest).length >= 2)
  ? t.dest.map(d => `${d.cli} ${d.q}`).join(' + ') : '';
export function tareasDelDiaPrep(tareas, f) {
  const hoy = new Map(), adel = new Map();
  for (const t of arr(tareas).filter(x => x.fecha === f)) {
    const esHoy = !t.manual && arr(t.dest).every(d => d.fecha === f);
    const g = esHoy
      ? (t.dest.length === 1 ? t.dest[0].cli : [...new Set(t.dest.map(d => d.cli))].join(' + '))
      : grupoDestinoPrep(t);
    const m = esHoy ? hoy : adel;
    if (!m.has(g)) m.set(g, []);
    m.get(g).push(t);
  }
  for (const ls of hoy.values()) ls.sort((a, b) => (a.pase - b.pase));
  return { hoy, adel };
}
export function tareasAtrasadasCalc(datos, hoyIso) {
  const desde = sumaDiasIso(hoyIso, -7);
  return calcularPreparaciones({ ...datos, semanaIso: desde }).tareas
    .filter(t => !t.hecho && t.fecha >= desde && t.fecha < hoyIso
      && (t.manual || arr(t.dest).some(d => d.fecha >= hoyIso)))
    .sort((a, b) => a.fecha.localeCompare(b.fecha) || a.n.localeCompare(b.n, 'es'));
}
export function datosFichaPrep(nombre, elab) {
  const clave = claveNombre(nombre);
  return {
    plato: nombreLimpioPlato(nombre).slice(0, 200),
    clave,
    sug: false,
    elab: arr(elab).filter(x => texto(x?.n)).slice(0, 60).map(x => {
      const o = { n: texto(x.n).slice(0, 120), a: cuandoPrep(x.a).id, compra: Boolean(x.compra) };
      if (x.compra && texto(x.prov)) o.prov = texto(x.prov).slice(0, 80);
      return o;
    }),
  };
}

// ---- Informe de gasto por periodo/hotel (renderGasto de la clásica,
// separando estimado de apuntado) ----
export const mesPedido = p => {
  if (p?.entregaISO) return String(p.entregaISO).slice(0, 7);
  const c = texto(p?.createdAt);
  return /^\d{4}-\d{2}/.test(c) ? c.slice(0, 7) : '';
};
export function gastoPeriodoCalc(pedidosRaw, { periodo = 'mes', centro = 'todos', ahora = new Date() } = {}) {
  const mesDe = (y, m) => `${y}-${String(m + 1).padStart(2, '0')}`;
  let desde = '', hasta = '9999-99';
  if (periodo === 'mes') desde = mesDe(ahora.getFullYear(), ahora.getMonth());
  else if (periodo === 'mesAnterior') {
    const d = new Date(ahora.getFullYear(), ahora.getMonth() - 1, 1);
    desde = hasta = mesDe(d.getFullYear(), d.getMonth());
  } else if (periodo !== 'todo') {
    const d = new Date(ahora.getFullYear(), ahora.getMonth() - ((+periodo || 1) - 1), 1);
    desde = mesDe(d.getFullYear(), d.getMonth());
  }
  const lista = arr(pedidosRaw)
    .filter(p => p && !p.borrado && p.estado !== 'preparado')
    .filter(p => centro === 'todos' || p.centro === centro || p.centro === 'ambos')
    .filter(p => { const m = mesPedido(p); return m && m >= desde && m <= hasta; })
    .sort((a, b) => String(b.entregaISO || '').localeCompare(String(a.entregaISO || ''))
      || String(b.createdAt || '').localeCompare(String(a.createdAt || '')));
  const suma = (xs, f) => Math.round(xs.reduce((s, p) => s + (f(p) || 0), 0) * 100) / 100;
  const estimadoDe = p => numero(p.total) || 0;
  const apuntadoDe = p => numero(p.importeApuntadoTotal ?? p.importeApuntado);
  const conApuntado = lista.filter(p => apuntadoDe(p) !== null);
  const agrupa = clave => {
    const g = new Map();
    for (const p of lista) {
      const k = clave(p);
      const v = g.get(k) || { k, estimado: 0, apuntado: null, n: 0 };
      v.estimado = Math.round((v.estimado + estimadoDe(p)) * 100) / 100;
      if (apuntadoDe(p) !== null) v.apuntado = Math.round(((v.apuntado || 0) + apuntadoDe(p)) * 100) / 100;
      v.n++;
      g.set(k, v);
    }
    return [...g.values()].sort((a, b) => b.estimado - a.estimado);
  };
  const MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio',
    'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
  return {
    lista,
    n: lista.length,
    estimado: suma(lista, estimadoDe),
    apuntado: conApuntado.length ? suma(conApuntado, apuntadoDe) : null,
    nApuntado: conApuntado.length,
    sinPrecio: lista.reduce((s, p) => s + (numero(p.sinPrecio) || 0), 0),
    porProveedor: agrupa(p => p.prov || 'Sin proveedor'),
    porCentro: agrupa(p => CENTROS_PROVEEDOR[texto(p.centro)] || texto(p.centro) || 'Sin centro'),
    porMes: agrupa(p => {
      const m = mesPedido(p);
      return m ? `${MESES[+m.slice(5) - 1]} ${m.slice(0, 4)}` : 'Sin fecha';
    }),
    asignados: lista.filter(p => p.eventoId),
    sinAsignar: lista.filter(p => !p.eventoId),
  };
}

// ---- Panel de hoy (renderHoy de la clásica) ----
export function alertasPrecioCalc(documentos, centro = 'todos') {
  const out = [];
  for (const d of arr(documentos)) {
    if (!esProveedor(d)) continue;
    const c = d.centro || 'guadiana';
    if (centro !== 'todos' && c !== centro && c !== 'ambos') continue;
    arr(d.productos).forEach((p, i) => {
      if (p?.alerta && Math.abs(p.alerta.pct || 0) >= UMBRAL_ALERTA_PRECIO) out.push({ d, p, i });
    });
  }
  return out;
}
export function panelHoyCalc({ eventos = [], pedidosRaw = [], compra = [], documentos = [],
  prepFichas = [], prepTareas = [], hoyIso, centro = 'todos', pct = 60 } = {}) {
  const manana = sumaDiasIso(hoyIso, 1), ayer = sumaDiasIso(hoyIso, -1);
  const centroOk = c => centro === 'todos' || !c || c === centro || c === 'ambos';
  const diaLetra = iso => DIAS_SEMANA[(fechaDeIso(iso).getDay() + 6) % 7];
  const provs = arr(documentos).filter(d => esProveedor(d)
    && (centro === 'todos' || (d.centro || 'guadiana') === centro || d.centro === 'ambos'));
  const reparte = provs.filter(d => arr(d.dias).includes(diaLetra(hoyIso)));
  const pedir = provs.filter(d => arr(d.dias).includes(diaLetra(manana)));
  const preparadosRaw = arr(pedidosRaw).filter(p => p && !p.borrado
    && p.estado === 'preparado' && centroOk(p.centro));
  const preparados = [...new Map(preparadosRaw
    .map(p => [p.provId, arr(documentos).find(d => d.id === p.provId)])
    .filter(x => x[1])).values()];
  const evs = ordenarEventos(eventos)
    .filter(e => (e.fecha === hoyIso || e.fecha === manana) && centroOk(e.centro));
  const datosPrep = { eventos, prepFichas, prepTareas, centro, pct };
  const lunes = lunesDeIso(hoyIso);
  const proximasTodas = [
    ...calcularPreparaciones({ ...datosPrep, semanaIso: lunes }).tareas,
    ...calcularPreparaciones({ ...datosPrep, semanaIso: sumaDiasIso(lunes, 7) }).tareas,
  ].filter(t => !t.hecho && (t.fecha === hoyIso || t.fecha === manana));
  const proximas = [...new Map(proximasTodas.map(t => [t.key + '|' + t.fecha, t])).values()]
    .filter(t => centro === 'todos' || t.manual || !arr(t.dest).length
      || t.dest.some(x => {
        const e = arr(eventos).find(ev => ev.id === x.id);
        return !e || centroOk(e.centro);
      }));
  const atrasadas = tareasAtrasadasCalc(datosPrep, hoyIso);
  const listaPend = arr(compra).filter(it => !it.hecho && centroOk(it.c));
  const alertas = alertasPrecioCalc(documentos, centro);
  const enviados = arr(pedidosRaw).filter(p => p && !p.borrado && p.estado !== 'preparado');
  const recSin = enviados.filter(p => !p.recepcion
    && (p.entregaISO === hoyIso || p.entregaISO === ayer) && centroOk(p.centro));
  const recInc = enviados.filter(p => p.recepcion?.estado === 'incidencias' && centroOk(p.centro));
  const avisos = atrasadas.length + proximas.length + preparados.length + pedir.length
    + alertas.length + recSin.length + recInc.length
    + evs.filter(e => e.fecha === hoyIso).length + (listaPend.length ? 1 : 0);
  return {
    hoyIso, manana, evs, atrasadas, proximas, preparados, pedir, reparte,
    alertas, recSin, recInc, listaPend, avisos,
    diaMananaNombre: DIAS_LARGO[diaLetra(manana)],
  };
}

// ---- Tanda 6: papelera, copia de seguridad y roles ----
// Papelera = borrado suave (borrado:true) en documentos/eventos/pedidos.
// Restaurar y borrar definitivo: solo admin (reglas y clásica). Un editor
// solo ve lo que eliminó él; el admin lo ve todo.
export const ETIQUETA_PAPELERA = { documentos: 'Ficha', eventos: 'Evento', pedidos: 'Pedido' };
export const fechaMs = v => {
  if (!v) return 0;
  if (typeof v.toDate === 'function') return v.toDate().getTime();
  if (typeof v === 'number') return v;
  return Date.parse(v) || 0;
};
export function tituloPapelera(nombre, d) {
  if (nombre === 'eventos') return `${d?.cliente || 'Evento'}${d?.fecha ? ' · ' + d.fecha : ''}`;
  if (nombre === 'pedidos') return `${d?.prov || 'Pedido'}${d?.entrega ? ' · entrega ' + d.entrega : ''}`;
  return d?.title || 'Ficha';
}
export function itemsPapeleraCalc(borrados, { esAdmin = false, email = '' } = {}) {
  const items = [];
  for (const nombre of Object.keys(ETIQUETA_PAPELERA)) {
    for (const d of arr(borrados?.[nombre])) {
      if (!d?.borrado) continue;
      if (nombre === 'documentos' && esDocPlatario(d)) continue;
      if (esAdmin || (email && d.borradoPor === email)) items.push({ nombre, d });
    }
  }
  return items.sort((a, b) => fechaMs(b.d.borradoEn) - fechaMs(a.d.borradoEn));
}
export const viejosPapelera = (items, ahora = Date.now(), dias = 30) =>
  arr(items).filter(({ d }) => fechaMs(d.borradoEn) && fechaMs(d.borradoEn) < ahora - dias * 86400000);

// Copia completa: mismo JSON que exportarCopia de la clásica (formato 2),
// para que una copia de una se restaure en la otra. Los archivos de
// Storage no van dentro: solo sus rutas.
export const COLECCIONES_COPIA = ['documentos', 'eventos', 'pedidos', 'compra', 'prepFichas', 'prepTareas'];
export const CAMPOS_FECHA_COPIA = ['createdAt', 'updatedAt', 'creadoEn', 'editadoEn', 'borradoEn', 'hechoAt'];
const limpioCopia = v => {
  if (v && typeof v.toDate === 'function') return v.toDate().toISOString();
  if (v instanceof Date) return v.toISOString();
  if (Array.isArray(v)) return v.map(limpioCopia);
  if (v && typeof v === 'object') {
    const o = {};
    for (const [k, x] of Object.entries(v)) if (!k.startsWith('_')) o[k] = limpioCopia(x);
    return o;
  }
  return v;
};
export function construirCopia(colecciones, { email = '', alcance = 'todos los centros', fecha = new Date().toISOString() } = {}) {
  const cols = {}, totales = {};
  for (const nombre of COLECCIONES_COPIA) {
    cols[nombre] = arr(colecciones?.[nombre]).map(limpioCopia);
    totales[nombre] = cols[nombre].length;
  }
  return {
    app: 'Biblioteca de cocina', proyecto: 'biblioteca-cocina', formato: 2,
    fecha, exportadaPor: email, alcance,
    nota: 'Los archivos de Storage no van dentro de este JSON; solo sus rutas (filePath, archivos[].path).',
    totales, colecciones: cols,
  };
}
export function validarCopiaBiblioteca(copia) {
  if (!copia || typeof copia !== 'object') throw new Error('El archivo no es una copia válida.');
  if (Array.isArray(copia.fichas) && !copia.colecciones) {
    copia = { ...copia, colecciones: { documentos: copia.fichas } };
  }
  if (copia.app !== 'Biblioteca de cocina' || !copia.colecciones
    || typeof copia.colecciones !== 'object') {
    throw new Error('El archivo no parece una copia de la Biblioteca.');
  }
  for (const nombre of Object.keys(copia.colecciones)) {
    if (!COLECCIONES_COPIA.includes(nombre)) {
      throw new Error(`Colección desconocida en la copia: ${nombre}`);
    }
    const lista = copia.colecciones[nombre];
    if (!Array.isArray(lista)) throw new Error(`La colección ${nombre} no es una lista.`);
    for (const d of lista) {
      if (!d || typeof d !== 'object' || typeof d.id !== 'string' || !d.id || d.id.includes('/')) {
        throw new Error(`Hay un documento sin id válido en ${nombre}. No se ha restaurado nada.`);
      }
    }
  }
  return copia;
}
// Un documento de la copia listo para escribir: sin id dentro, sin campos
// internos (_) y con las fechas como Date (timestamp), como la clásica.
export function prepararDocRestauracion(original) {
  const { id, ...datos } = original || {};
  for (const k of Object.keys(datos)) if (k.startsWith('_')) delete datos[k];
  for (const k of CAMPOS_FECHA_COPIA) {
    if (typeof datos[k] === 'string' && !Number.isNaN(Date.parse(datos[k]))) {
      datos[k] = new Date(datos[k]);
    }
  }
  return { id: texto(id), datos };
}
// Qué haría restaurar: fusiona por id, nunca borra. Cuenta nuevos,
// actualizados e iguales para enseñarlo antes de confirmar.
export function planRestauracion(copia, actuales = {}) {
  const plan = {};
  for (const nombre of COLECCIONES_COPIA) {
    const enCopia = arr(copia?.colecciones?.[nombre]);
    const ahora = new Map(arr(actuales[nombre]).map(d => [texto(d.id), d]));
    let nuevos = 0, actualiza = 0, iguales = 0;
    for (const d of enCopia) {
      const actual = ahora.get(texto(d.id));
      if (!actual) nuevos++;
      else if (JSON.stringify(limpioCopia(actual)) === JSON.stringify(limpioCopia(d))) iguales++;
      else actualiza++;
    }
    plan[nombre] = { total: enCopia.length, nuevos, actualiza, iguales };
  }
  return plan;
}

// Rol y centros visibles de la cuenta (permitidos/{uid}).
export function textoPermiso(permiso, email = '') {
  if (!permiso) return '';
  const rol = { admin: 'Administrador', editor: 'Editor', lectura: 'Solo lectura' }[permiso.rol]
    || texto(permiso.rol);
  const restringidos = centrosRestringidos(permiso);
  const centros = restringidos.length
    ? restringidos.map(c => CENTROS_PROVEEDOR[c] || c).join(' y ')
    : 'Hotel Guadiana y Hotel Cumbria';
  return [email, rol, centros].filter(Boolean).join(' · ');
}
export const esAdminPermiso = p => p?.rol === 'admin';

// Lectores desde foto o PDF (hoja de la compra, pedido y albarán): el
// lector IA solo recibe imágenes, así que un PDF se convierte página a
// página en el aparato antes de leerlo, una lectura IA por página.
export const MAX_PAGINAS_PDF = 15;
export const MAX_PAGINAS_PDF_COMPRA = MAX_PAGINAS_PDF;
export function esArchivoPdf(nombre = '', tipo = '') {
  return tipo === 'application/pdf' || /\.pdf$/i.test(String(nombre || ''));
}
export function esArchivoFotoOPdf(nombre = '', tipo = '') {
  return esArchivoPdf(nombre, tipo) || /^image\//.test(String(tipo || '')) || !tipo;
}
export function esArchivoHojaCompra(nombre = '', tipo = '') {
  return esArchivoFotoOPdf(nombre, tipo);
}
