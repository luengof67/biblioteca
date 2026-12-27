import { firebaseConfig as cfg } from './config.js';
import {
  norm, titulo, duplicados, clasificarImportacion, docFirestore,
  unirSinDuplicar, sesionDesdeLogin, sesionDesdeRenovacion, tokenVigente,
  rutaPdfMisFichas, esRutaPdf, claveRegistro,
  CAT_IDEA, CAT_DUPLICADO, esDocPlatario, idDocumentoPlatario, camposFirestore,
  fichaProveedor, prepararPedidos, pedidosDeProveedor, esProveedor,
  waNumero, numES, productosFormulario, camposCambiados, entregaISO,
  proximaEntrega, marcarCentroWa, datosPedido, textoPedido,
  cantidadNum, estadoLineaRecepcion, precioDifiere, lineasRecepcionDePedido,
  resumenRecepcion, mensajeReclamacion, validarPaqueteRecepcion,
  cotejarPaqueteRecepcion, permisoDesdeDoc, puedeEditarPermiso,
  centroPermitidoPermiso, centrosRestringidos,
  CENTROS_COMPRA, textoListaCompraWa, prepararCompra, compraVisibleCentro,
  separarCantidadCompra, buscarProveedorNombre, lineasCompraParaPedidos,
  agruparLineasCompraPedidos, lineasFotoCompra,
  okPorDefectoFotoCompra, esArchivoPdf, esArchivoHojaCompra, esArchivoFotoOPdf,
  MAX_PAGINAS_PDF_COMPRA,
  CATS_DOC, nombreCatDoc, SUBCATS_RECETA, nombreSubReceta, ALERGENOS, nombreAlergeno,
  detectarAlergenos, parsearTextoReceta, clasificarReceta, tituloLimpioReceta,
  datosDocumentoFormulario, datosRecetaFormulario, coincideBusquedaDoc,
  tituloDeArchivo, textoBuscableRecortado, lineasTextoReceta, escalarLineaIngrediente,
  racionesBaseReceta, leerPaginasCompartir, resumenPaginas,
  SECS_EVENTO, secEvento, CUANDO_PREP, isoDeFecha, sumaDiasIso, lunesDeIso,
  diaEvento, diaLargoEvento, diaCortoIso, evTotalPax, ordenarEventos, eventosSemana,
  cantLineaEvento, filasResumenEventos, filasPanEventos, notaCalculoEventos,
  leerMenuTexto, datosEventoFormulario, gastoEventoCalc, opcionesEventoLista,
  nombreEventoDe, nombreCortoPlato, tieneRecuento,
  calcularPreparaciones, tareasAtrasadasCalc, tareasDelDiaPrep, qTareaPrep,
  grupoDestinoPrep, desgloseTareaPrep, datosFichaPrep, idSeguroPrep, claveNombre,
  gastoPeriodoCalc, panelHoyCalc, mesPedido,
  ETIQUETA_PAPELERA, tituloPapelera, itemsPapeleraCalc, viejosPapelera, fechaMs,
  COLECCIONES_COPIA, construirCopia, validarCopiaBiblioteca,
  prepararDocRestauracion, planRestauracion, textoPermiso, esAdminPermiso,
} from './logic.js';

const $ = s => document.querySelector(s);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
}[c]));
const leer = (k, d) => {
  try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch { return d; }
};
const guardar = (k, v) => {
  try { localStorage.setItem(k, JSON.stringify(v)); }
  catch { estado('La copia importada es demasiado grande para guardarla en este aparato; se ve solo en esta sesión.'); }
};
const estado = t => { $('#estado').textContent = t; };

let vista = 'hoy';
let platario = [];
let espacios = { ideas: [], documents: [], dishes: [], links: [] };
let biblioteca = [];
let pedidos = [];
let pedidosRaw = [];
let compra = [];
let compraCargada = false;
let compraBorrador = { t: '', c: '' };
let editandoCompraId = null;
let compraEditBorrador = { t: '', c: '' };
let permiso = null;
let eventos = [];
let prepFichas = [];
let prepTareas = [];
let borrados = { documentos: [], eventos: [], pedidos: [] };
let iaUso = null;
let platarioDocs = [];
let sinConexion = false;
let ultimaLectura = '';
let semanaEventos = lunesDeIso(isoDeFecha(new Date()));
let vistaEventos = 'eventos'; // eventos | resumen | prep
let pctEleccion = Math.max(1, +localStorage.getItem('platario.evPct') || 60);
let importado = leer('fusion.importado', { platos: [], ideas: [], documentos: [], enlaces: [] });
let decisionesLocal = leer('fusion.decisiones', {});
let decisionesSync = {};
let ideasGuardadas = [];
let detalleActual = null;
const decisiones = () => ({ ...decisionesLocal, ...decisionesSync });
let sesion = leer('bibliotecaPlatario.sesion', null);

const conFuente = (xs, fuente) => (xs || []).map((x, i) => ({
  ...x,
  id: String(x.slug || (x.id ?? i)),
  fuente,
}));

function fuentes() {
  const platos = [
    ...conFuente(platario, 'Platario'),
    ...conFuente(espacios.dishes, 'Mis fichas · platos'),
    ...conFuente(importado.platos, 'Copia importada'),
  ];
  const documentos = [
    ...conFuente(biblioteca, 'Biblioteca'),
    ...conFuente(espacios.documents, 'Mis fichas y PDFs'),
    ...conFuente(espacios.links, 'Webs'),
    ...conFuente(importado.documentos, 'Copia importada'),
    ...conFuente(importado.enlaces, 'Webs importadas'),
  ];
  const recetas = documentos.filter(d =>
    ['recetas', 'fichas', 'Fichas'].includes(d.cat || d.category) ||
    d.ingredientes || d.pasos || d.receta);
  const guardadas = conFuente(ideasGuardadas, 'Ideas guardadas');
  const clavesGuardadas = new Set(guardadas.map(claveRegistro));
  const ideas = [
    ...guardadas,
    ...conFuente(espacios.ideas, 'Ideario').filter(x => !clavesGuardadas.has(claveRegistro(x))),
    ...conFuente(importado.ideas, 'Ideas importadas').filter(x => !clavesGuardadas.has(claveRegistro(x))),
  ];
  return { platos, recetas, ideas, documentos, pedidos, compra };
}

function coincide(x) {
  const q = norm($('#buscar').value);
  if (q && x.fuente === 'Biblioteca' && !coincideBusquedaDoc(x, $('#buscar').value)) {
    const c0 = $('#centro').value;
    const centros0 = [x.centro || 'ambos'];
    if (c0 === 'todos' || centros0.includes('ambos') || centros0.includes(c0)) return false;
  }
  const c = $('#centro').value;
  const centros = Array.isArray(x.centros) && x.centros.length
    ? x.centros
    : [x.centro || 'ambos'];
  return (!q || norm(JSON.stringify(x)).includes(q)) &&
    (c === 'todos' || centros.includes('ambos') || centros.includes(c));
}

function tarjeta(x) {
  const prov = fichaProveedor(x);
  const tags = [
    x.familia, x.type, x.cat, x.category, x.seccion, x.epoca, x.coste,
    x.estado === 'sugerida' ? 'Por revisar' : x.estado,
    x.favorito ? 'Favorita' : '',
    ...(Array.isArray(x.tags) ? x.tags : []),
    ...(Array.isArray(x.alergenos) ? x.alergenos : []),
  ].filter(Boolean).slice(0, 6);
  return `<button class="tarjeta" data-id="${esc(x.fuente + '|' + x.id)}">
    <span class="fuente">${esc(x.fuente)}</span>
    <h2>${esc(titulo(x))}</h2>
    <div class="meta">${esc(prov?.resumen || x.toque || x.desc || x.descripcion || x.description || x.autor || x.fileName || x.assetFile || x.url || x.link || '')}</div>
    <div class="etiquetas">${tags.map(t => `<span>${esc(t)}</span>`).join('')}</div>
  </button>`;
}

const eur = n => n === null || n === undefined ? '' :
  Number(n).toLocaleString('es-ES', { style: 'currency', currency: 'EUR' });

function totalesPedido(p) {
  const partes = [];
  if (p.totalEstimado !== null) partes.push(`Estimado ${eur(p.totalEstimado)}`);
  if (p.totalApuntado !== null) partes.push(`Apuntado ${eur(p.totalApuntado)}`);
  if (p.sinPrecio) partes.push(`+${p.sinPrecio} sin precio`);
  return partes.join(' · ');
}

function tarjetaPedido(p) {
  const tags = [p.estadoTexto, p.recepcionTexto, p.centroNombre,
    `${p.nLineas} línea${p.nLineas === 1 ? '' : 's'}`].filter(Boolean);
  return `<button class="tarjeta" data-pedido="${esc(p.id)}">
    <span class="fuente">Pedidos · ${esc(p.centroNombre)}</span>
    <h2>${esc(p.prov)}</h2>
    <div class="meta">${esc([p.entrega ? 'Entrega ' + p.entrega : 'Sin fecha de entrega', totalesPedido(p)].filter(Boolean).join(' · '))}</div>
    <div class="etiquetas">${tags.map(t => `<span>${esc(t)}</span>`).join('')}</div>
  </button>`;
}

function abrirDetallePedido(p) {
  const lineas = p.lineas.length || p.extra.length
    ? `<div class="provTabla"><table><thead><tr><th>Cantidad</th><th>Producto</th><th>Formato</th><th>Importe</th></tr></thead>
       <tbody>${p.lineas.map(l => `<tr><td>${esc(l.q || '—')}</td><td>${esc(l.n || 'Sin nombre')}</td>
         <td>${esc(l.f || '—')}</td><td>${l.imp !== null ? esc(eur(l.imp)) : 'sin precio'}</td></tr>`).join('')}
       ${p.extra.map(x => `<tr><td colspan="3">${esc(x)}</td><td>sin precio</td></tr>`).join('')}
       </tbody></table></div>`
    : '<p class="meta">Sin líneas en el pedido.</p>';
  detalleActual = null;
  $('#detalleContenido').innerHTML = `<span class="fuente">Pedidos · ${esc(p.centroNombre)}</span>
    <h2>${esc(p.prov)}</h2>
    <section class="provFicha">
      <div class="provFila"><span>Estado</span><b>${esc(p.estadoTexto)}${p.recepcionTexto ? ' · ' + esc(p.recepcionTexto) : ''}</b></div>
      <div class="provFila"><span>Entrega</span><b>${esc(p.entrega || 'Sin fecha')}</b></div>
      <div class="provFila"><span>Centro</span><b>${esc(p.centroNombre)}</b></div>
      ${p.totalEstimado !== null ? `<div class="provFila"><span>Total estimado</span><b>${esc(eur(p.totalEstimado))}${p.sinPrecio ? ` (+${p.sinPrecio} sin precio)` : ''}</b></div>` : ''}
      ${p.totalApuntado !== null ? `<div class="provFila"><span>Total apuntado</span><b>${esc(eur(p.totalApuntado))}</b></div>` : ''}
      ${p.por ? `<div class="provFila"><span>Por</span><b>${esc(p.por)}</b></div>` : ''}
      ${pedidoRawPorId(p.id)?.eventoId ? `<div class="provFila"><span>Evento</span><b>${esc(nombreEventoDe(eventos, pedidoRawPorId(p.id).eventoId) || 'Evento asignado')}</b></div>` : ''}
    </section>
    <h3>Líneas (${p.nLineas})</h3>${lineas}
    ${accionesPedidoHtml(p)}`;
  $('#detalle').showModal();
}

function pintar() {
  pintarCuenta();
  const f = fuentes();
  const panel = sesion?.refreshToken ? panelHoyActual() : null;
  const tabs = [
    ['hoy', 'Hoy', panel ? panel.avisos : 0],
    ['platos', 'Platos', f.platos.length],
    ['recetas', 'Recetas / Fichas', f.recetas.length],
    ['ideas', 'Ideas', f.ideas.length],
    ['documentos', 'Documentos', f.documentos.length],
    ['eventos', 'Eventos', eventos.length],
    ['preparaciones', 'Preparaciones', ''],
    ['pedidos', 'Pedidos', f.pedidos.length],
    ['gasto', 'Gasto', ''],
    ['papelera', 'Papelera', itemsPapeleraActuales().length],
    ['compra', 'Lista de la compra', compra.filter(it => !it.hecho && compraVisibleCentro(it, $('#centro').value)).length],
    ['duplicados', 'Duplicados por revisar', duplicados([...f.platos, ...f.recetas, ...f.ideas]).length],
  ];
  $('#tabs').innerHTML = tabs.map(([id, n, c]) =>
    `<button data-vista="${id}" ${vista === id ? 'aria-current="page"' : ''}>${n}${c === '' ? '' : ` (${c})`}</button>`).join('');

  if (vista === 'duplicados') {
    const ds = duplicados([...f.platos, ...f.recetas, ...f.ideas])
      .filter(d => coincide(d.a) || coincide(d.b));
    $('#lista').innerHTML = ds.length ? ds.map(d => `<article class="tarjeta dup">
      <span class="fuente">${Math.round(d.similitud * 100)}% parecido</span>
      <h2>${esc(titulo(d.a))}</h2>
      <div class="meta">${esc(d.a.fuente)} ↔ ${esc(d.b.fuente)}: ${esc(titulo(d.b))}</div>
      <div class="fila">${['Manda la primera', 'Manda la segunda', 'Conservar ambas']
        .map(o => `<button data-decision="${esc(d.id)}" data-valor="${o}" class="${decisiones()[d.id] === o ? 'primario' : ''}">${o}</button>`).join('')}</div>
      <small>Se guarda con tu sesión de Biblioteca y se ve en tus otros aparatos; no fusiona ni borra ninguna ficha.</small>
    </article>`).join('')
      : '<div class="vacio"><b>Sin duplicados por revisar</b><p>Entra en Biblioteca para cruzar también sus recetas y documentos.</p></div>';
    return;
  }

  if (vista === 'compra') {
    pintarListaCompra();
    return;
  }
  if (vista === 'hoy') { pintarHoy(panel); return; }
  if (vista === 'eventos' || vista === 'preparaciones') { pintarEventos(); return; }
  if (vista === 'gasto') { pintarGasto(); return; }
  if (vista === 'papelera') { pintarPapelera(); return; }

  if (vista === 'pedidos') {
    const ps = f.pedidos.filter(coincide).slice(0, 500);
    if (!ps.length) {
      $('#lista').innerHTML = `<div class="vacio"><b>Sin pedidos que enseñar</b><p>${sesion?.refreshToken
        ? 'No hay pedidos con este centro o búsqueda. Los de Serviciario y la Biblioteca clásica salen aquí.'
        : 'Entra en Biblioteca para ver los pedidos de cada hotel.'}</p></div>`;
      return;
    }
    const porDia = new Map();
    for (const p of ps) {
      const k = p.entregaISO || '';
      if (!porDia.has(k)) porDia.set(k, []);
      porDia.get(k).push(p);
    }
    $('#lista').innerHTML = [...porDia.entries()]
      .sort((a, b) => (b[0] || '').localeCompare(a[0] || ''))
      .map(([iso, grupo]) => {
        const tot = grupo.reduce((sum, p) => sum + (p.totalEstimado || 0), 0);
        return `<div class="diaPedidos"><h2>${esc(diaLargoPedido(iso))}</h2>
          <span class="meta">${grupo.length} pedido${grupo.length === 1 ? '' : 's'}${tot ? ' · estimado ' + esc(eur(tot)) : ''}</span></div>` +
          grupo.map(tarjetaPedido).join('');
      }).join('');
    return;
  }

  const xs = f[vista].filter(coincide);
  $('#lista').innerHTML = xs.length
    ? xs.slice(0, 500).map(tarjeta).join('')
    : `<div class="vacio"><b>Nada que enseñar todavía</b><p>${vista === 'ideas'
      ? 'Las ideas de Ideario vienen incluidas. Toca «Añadir idea» para guardar una nueva con tu sesión.'
      : 'Entra en Biblioteca o importa una copia JSON.'}</p></div>`;
  if (xs.length > 500) estado(`Se enseñan 500 de ${xs.length}; busca para acotar.`);
}

async function fetchConLimite(url, opciones = {}, ms = 12000) {
  const control = new AbortController();
  const temporizador = setTimeout(() => control.abort(), ms);
  try {
    return await fetch(url, { ...opciones, signal: control.signal });
  } finally {
    clearTimeout(temporizador);
  }
}

function guardarSesion(nueva) {
  sesion = nueva;
  if (sesion?.refreshToken) guardar('bibliotecaPlatario.sesion', sesion);
  else localStorage.removeItem('bibliotecaPlatario.sesion');
  sessionStorage.removeItem('fusion.token');
  $('#sesion').textContent = sesion?.refreshToken ? 'Salir de Biblioteca' : 'Entrar en Biblioteca';
}

async function renovarSesion() {
  if (!sesion?.refreshToken) return false;
  const r = await fetchConLimite(
    `https://securetoken.googleapis.com/v1/token?key=${cfg.apiKey}`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        grant_type: 'refresh_token',
        refresh_token: sesion.refreshToken,
      }),
    },
  );
  const j = await r.json().catch(() => ({}));
  if (!r.ok || !j.id_token) throw new Error(j.error?.message || `renovación ${r.status}`);
  guardarSesion(sesionDesdeRenovacion(j, sesion));
  return true;
}

async function tokenBiblioteca() {
  if (tokenVigente(sesion)) return sesion.idToken;
  if (await renovarSesion()) return sesion.idToken;
  return '';
}

async function cargarPermiso(token) {
  // permitidos/{uid}: rol y centros, igual que en la clásica. Sin documento
  // no hay acceso; las reglas mandan igualmente en cada lectura/escritura.
  let uid = sesion?.uid || '';
  if (!uid) {
    const r = await fetchConLimite(
      `https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=${cfg.apiKey}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ idToken: token }),
      },
    );
    const j = await r.json().catch(() => ({}));
    uid = j.users?.[0]?.localId || '';
    if (uid && sesion) guardarSesion({ ...sesion, uid });
  }
  if (!uid) throw new Error('no se pudo saber la cuenta');
  const r = await fetchConLimite(
    `https://firestore.googleapis.com/v1/projects/${cfg.projectId}/databases/(default)/documents/permitidos/${encodeURIComponent(uid)}`,
    { headers: { Authorization: 'Bearer ' + token } },
  );
  if (r.status === 404) throw new Error('esta cuenta no tiene acceso a Biblioteca');
  if (!r.ok) throw new Error('Biblioteca respondió ' + r.status);
  permiso = permisoDesdeDoc(docFirestore(await r.json()));
  return permiso;
}


// Lee una colección por REST respetando la restricción por centro (las
// reglas no filtran: pedir todo con cuenta de un solo hotel daría error).
async function leerColeccionFirestore(nombre, campoCentro, token, restringidos, reintento = true) {
  if (restringidos.length) {
    const valores = [...restringidos, 'ambos', ...(nombre === 'documentos' ? [''] : [])];
    const r = await fetchConLimite(
      `https://firestore.googleapis.com/v1/projects/${cfg.projectId}/databases/(default)/documents:runQuery`,
      {
        method: 'POST',
        headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          structuredQuery: {
            from: [{ collectionId: nombre }],
            limit: 10000,
            where: {
              fieldFilter: {
                field: { fieldPath: campoCentro },
                op: 'IN',
                value: { arrayValue: { values: valores.map(v => ({ stringValue: v })) } },
              },
            },
          },
        }),
      },
      30000,
    );
    if (r.status === 401 && reintento && sesion?.refreshToken) {
      sesion = { ...sesion, idToken: '', expiraEn: 0 };
      throw new Error('renovar');
    }
    if (!r.ok) throw new Error('Biblioteca respondió ' + r.status);
    const j = await r.json();
    return (Array.isArray(j) ? j : []).filter(x => x.document).map(x => docFirestore(x.document));
  }
  const salida = [];
  let page = '';
  do {
    const u = `https://firestore.googleapis.com/v1/projects/${cfg.projectId}/databases/(default)/documents/${nombre}?pageSize=300${page ? '&pageToken=' + encodeURIComponent(page) : ''}`;
    const r = await fetchConLimite(u, { headers: { Authorization: 'Bearer ' + token } });
    if (r.status === 401 && reintento && sesion?.refreshToken) {
      sesion = { ...sesion, idToken: '', expiraEn: 0 };
      throw new Error('renovar');
    }
    if (!r.ok) throw new Error('Biblioteca respondió ' + r.status);
    const j = await r.json();
    salida.push(...(j.documents || []).map(docFirestore));
    page = j.nextPageToken || '';
  } while (page);
  return salida;
}

async function cargarBiblioteca(reintento = true) {
  const token = await tokenBiblioteca();
  if (!token) return;
  estado('Leyendo Biblioteca…');
  try {
    await cargarPermiso(token);
  } catch (err) {
    permiso = null;
    throw err;
  }
  const restringidos = centrosRestringidos(permiso);
  const leerColeccion = (nombre, campoCentro) =>
    leerColeccionFirestore(nombre, campoCentro, token, restringidos, reintento);
  let docs;
  try {
    docs = await leerColeccion('documentos', 'centro');
  } catch (err) {
    if (err.message === 'renovar') return cargarBiblioteca(false);
    throw err;
  }
  let avisoPedidos = '';
  try {
    const todosPed = await leerColeccion('pedidos', 'centro');
    borrados.pedidos = todosPed.filter(p => p.borrado && centroPermitidoPermiso(permiso, p.centro || ''));
    pedidosRaw = todosPed
      .filter(p => !p.borrado && centroPermitidoPermiso(permiso, p.centro || ''));
    pedidos = prepararPedidos(pedidosRaw);
  } catch (err) {
    if (err.message === 'renovar') return cargarBiblioteca(false);
    pedidos = [];
    pedidosRaw = [];
    avisoPedidos = ' No se pudieron leer los pedidos: ' + err.message;
  }
  let avisoEventos = '';
  try {
    const todosEv = await leerColeccion('eventos', 'centro');
    borrados.eventos = todosEv.filter(e => e.borrado && centroPermitidoPermiso(permiso, e.centro || ''));
    eventos = ordenarEventos(todosEv.filter(e => centroPermitidoPermiso(permiso, e.centro || '')));
  } catch (err) {
    if (err.message === 'renovar') return cargarBiblioteca(false);
    eventos = []; borrados.eventos = [];
    avisoEventos = ' No se pudieron leer los eventos: ' + err.message;
  }
  try {
    // Preparaciones sin centro propio: manda el rol (reglas prepFichas/prepTareas).
    prepFichas = await leerColeccionFirestore('prepFichas', 'centro', token, [], reintento);
    prepTareas = await leerColeccionFirestore('prepTareas', 'centro', token, [], reintento);
  } catch (err) {
    if (err.message === 'renovar') return cargarBiblioteca(false);
    prepFichas = []; prepTareas = [];
    avisoEventos += ' No se pudieron leer las preparaciones: ' + err.message;
  }
  try {
    const hoyIa = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Madrid', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
    const rIa = await fetchConLimite(
      `https://firestore.googleapis.com/v1/projects/${cfg.projectId}/databases/(default)/documents/iaUso/${encodeURIComponent((sesion?.uid || '') + '_' + hoyIa)}`,
      { headers: { Authorization: 'Bearer ' + token } });
    iaUso = rIa.ok ? (+(docFirestore(await rIa.json()).n) || 0) : (rIa.status === 404 ? 0 : null);
  } catch { iaUso = null; }
  let avisoCompra = '';
  try {
    compra = prepararCompra(await leerColeccion('compra', 'c'))
      .filter(it => centroPermitidoPermiso(permiso, it.c || ''));
    compraCargada = true;
  } catch (err) {
    if (err.message === 'renovar') return cargarBiblioteca(false);
    compra = [];
    compraCargada = false;
    avisoCompra = ' No se pudo leer la lista de la compra: ' + err.message;
  }
  const vivos = docs.filter(d => !d.borrado && centroPermitidoPermiso(permiso, d.centro || ''));
  ideasGuardadas = vivos.filter(d => d.cat === CAT_IDEA).map(d => ({
    ...d, titulo: d.title, estado: 'guardada', favorito: Boolean(d.favorito),
  }));
  decisionesSync = Object.fromEntries(
    vivos.filter(d => d.cat === CAT_DUPLICADO && d.clave && d.valor).map(d => [d.clave, d.valor]),
  );
  biblioteca = vivos.filter(d => !esDocPlatario(d));
  platarioDocs = vivos.filter(esDocPlatario);
  borrados.documentos = docs.filter(d => d.borrado && !esDocPlatario(d)
    && centroPermitidoPermiso(permiso, d.centro || ''));
  sinConexion = false;
  ultimaLectura = new Date().toISOString();
  guardarCopiaLocalLectura();
  $('#sesion').textContent = 'Salir de Biblioteca';
  estado(`${biblioteca.length} documentos de Biblioteca leídos · ${pedidos.length} pedidos · ${compra.filter(it => !it.hecho).length} en la lista de la compra · ${ideasGuardadas.length} ideas guardadas · ${Object.keys(decisionesSync).length} decisiones de duplicados sincronizadas.${puedeEditarPermiso(permiso) ? '' : ' Tu cuenta es de solo lectura.'}${avisoPedidos}${avisoCompra}${avisoEventos}`);
  for (const [clave, valor] of Object.entries(decisionesLocal)) {
    if (!(clave in decisionesSync)) guardarDecision(clave, valor).catch(() => {});
  }
}

// ---- Guardar ideas y decisiones con la sesión de Biblioteca ----
// Van como documentos internos platario-* (ver logic.js): solo cuentas
// permitidas leen y solo admin/editor escriben, con las reglas ya vigentes.
async function escribirFirestore(coleccion, id, datos, borrarCampos = []) {
  const token = await tokenBiblioteca().catch(() => '');
  if (!token) throw new Error('sin-sesion');
  const campos = [...Object.keys(datos), ...borrarCampos];
  const mascara = campos
    .map(k => 'updateMask.fieldPaths=' + encodeURIComponent(k)).join('&');
  const r = await fetchConLimite(
    `https://firestore.googleapis.com/v1/projects/${cfg.projectId}/databases/(default)/documents/${coleccion}/${encodeURIComponent(id)}?${mascara}`,
    {
      method: 'PATCH',
      headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' },
      body: JSON.stringify({ fields: camposFirestore(datos) }),
    },
    30000,
  );
  if (!r.ok) {
    const j = await r.json().catch(() => ({}));
    throw new Error(j.error?.message || 'Biblioteca respondió ' + r.status);
  }
}

async function guardarDocumento(id, datos) {
  return escribirFirestore('documentos', id, datos);
}

// Borrado directo (la lista de la compra es efímera, sin papelera, como en
// la clásica; las reglas solo dejan borrar a admin/editor de ese centro).
async function borrarFirestore(coleccion, id) {
  const token = await tokenBiblioteca().catch(() => '');
  if (!token) throw new Error('sin-sesion');
  const r = await fetchConLimite(
    `https://firestore.googleapis.com/v1/projects/${cfg.projectId}/databases/(default)/documents/${coleccion}/${encodeURIComponent(id)}`,
    { method: 'DELETE', headers: { Authorization: 'Bearer ' + token } },
    30000,
  );
  if (!r.ok) {
    const j = await r.json().catch(() => ({}));
    throw new Error(j.error?.message || 'Biblioteca respondió ' + r.status);
  }
}
function pedirSesion(accion) {
  estado(`Entra en Biblioteca para ${accion}: se guarda con tu sesión y se ve en tus otros aparatos.`);
  $('#login').showModal();
}

async function guardarIdea(x, favorito) {
  if (!sesion?.refreshToken) { pedirSesion('guardar la idea'); return false; }
  const clave = claveRegistro(x);
  const datos = {
    title: titulo(x).slice(0, 200),
    cat: CAT_IDEA,
    centro: '',
    clave,
    url: String(x.url || x.link || '').slice(0, 2000),
    desc: String(x.desc || x.descripcion || x.description || x.toque || x.nota || '').slice(0, 2000),
    seccion: String(x.seccion || 'Platos').slice(0, 60),
    autor: String(x.autor || '').slice(0, 200),
    plataforma: String(x.plataforma || x.fuente || '').slice(0, 100),
    estado: 'guardada',
    favorito: Boolean(favorito),
    editadoPor: sesion.email || '',
    textoBuscable: norm([titulo(x), x.desc, x.seccion, x.autor].filter(Boolean).join(' ')).slice(0, 5000),
  };
  await guardarDocumento(idDocumentoPlatario('idea', clave), datos);
  const guardada = { ...datos, id: idDocumentoPlatario('idea', clave), titulo: datos.title };
  ideasGuardadas = [guardada, ...ideasGuardadas.filter(i => claveRegistro(i) !== clave)];
  estado(favorito ? 'Idea guardada como favorita; ya se ve en tus otros aparatos.'
    : 'Idea guardada con tu sesión; ya se ve en tus otros aparatos.');
  pintar();
  return true;
}

async function guardarDecision(clave, valor) {
  decisionesLocal[clave] = valor;
  guardar('fusion.decisiones', decisionesLocal);
  if (!sesion?.refreshToken) return;
  await guardarDocumento(idDocumentoPlatario('dup', clave), {
    title: ('Duplicado: ' + clave).slice(0, 200),
    cat: CAT_DUPLICADO,
    centro: '',
    clave,
    valor,
    editadoPor: sesion.email || '',
  });
  decisionesSync[clave] = valor;
}

// ---- Visor PDF dentro de la app (PDF.js, cargado solo al abrir un PDF) ----
// Los PDF se piden al Storage privado con el token de la sesión guardada;
// sin sesión no se puede abrir ninguno.
let pdfActual = null; // { doc, pagina, escala, blobUrl, titulo }
const blobsPdf = new Map();

async function descargarPdf(ruta) {
  if (blobsPdf.has(ruta)) return blobsPdf.get(ruta);
  const token = await tokenBiblioteca().catch(() => '');
  if (!token) throw new Error('sin-sesion');
  const r = await fetchConLimite(
    `https://firebasestorage.googleapis.com/v0/b/${cfg.storageBucket}/o/${encodeURIComponent(ruta)}?alt=media`,
    { headers: { Authorization: 'Bearer ' + token } },
    60000,
  );
  if (r.status === 404) throw new Error('no-subido');
  if (!r.ok) throw new Error('Storage respondió ' + r.status);
  const blob = await r.blob();
  blobsPdf.set(ruta, blob);
  return blob;
}

async function pintarPaginaPdf() {
  if (!pdfActual) return;
  const { doc, pagina, escala } = pdfActual;
  const page = await doc.getPage(pagina);
  const ancho = Math.min($('#visorCuerpo').clientWidth - 8, 900);
  const base = page.getViewport({ scale: 1 });
  const viewport = page.getViewport({ scale: (ancho / base.width) * escala });
  const canvas = $('#visorCanvas');
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  canvas.width = Math.floor(viewport.width * dpr);
  canvas.height = Math.floor(viewport.height * dpr);
  canvas.style.width = viewport.width + 'px';
  canvas.style.height = viewport.height + 'px';
  const ctx = canvas.getContext('2d');
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  await page.render({ canvasContext: ctx, viewport }).promise;
  $('#visorPagina').textContent = `Página ${pagina} de ${doc.numPages}`;
  $('#visorAnterior').disabled = pagina <= 1;
  $('#visorSiguiente').disabled = pagina >= doc.numPages;
}

async function abrirPdf(ruta, tituloPdf) {
  const visor = $('#visor');
  $('#visorTitulo').textContent = tituloPdf;
  $('#visorPagina').textContent = 'Cargando PDF…';
  $('#visorCanvas').getContext('2d').clearRect(0, 0, 10, 10);
  if (!visor.open) visor.showModal();
  try {
    const blob = await descargarPdf(ruta);
    const pdfjs = await import('./pdfjs/pdf.min.mjs');
    pdfjs.GlobalWorkerOptions.workerSrc = new URL('./pdfjs/pdf.worker.min.mjs', import.meta.url).href;
    const doc = await pdfjs.getDocument({ data: await blob.arrayBuffer() }).promise;
    if (pdfActual?.blobUrl) URL.revokeObjectURL(pdfActual.blobUrl);
    pdfActual = { doc, pagina: 1, escala: 1, blobUrl: URL.createObjectURL(blob), titulo: tituloPdf };
    $('#visorFuera').href = pdfActual.blobUrl;
    await pintarPaginaPdf();
  } catch (err) {
    $('#visorPagina').textContent = err.message === 'sin-sesion'
      ? 'Entra en Biblioteca para abrir este PDF: está guardado en privado.'
      : err.message === 'no-subido'
        ? 'Este PDF aún no está subido al almacén privado de Biblioteca.'
        : 'No se pudo abrir el PDF: ' + err.message;
  }
}

$('#visorCerrar').onclick = () => $('#visor').close();
$('#visorAnterior').onclick = async () => {
  if (pdfActual && pdfActual.pagina > 1) { pdfActual.pagina--; await pintarPaginaPdf(); }
};
$('#visorSiguiente').onclick = async () => {
  if (pdfActual && pdfActual.pagina < pdfActual.doc.numPages) { pdfActual.pagina++; await pintarPaginaPdf(); }
};
$('#visorMas').onclick = async () => {
  if (pdfActual) { pdfActual.escala = Math.min(3, pdfActual.escala * 1.25); await pintarPaginaPdf(); }
};
$('#visorMenos').onclick = async () => {
  if (pdfActual) { pdfActual.escala = Math.max(.5, pdfActual.escala / 1.25); await pintarPaginaPdf(); }
};

// Detalle de proveedor: pinta los campos que ya guarda la ficha clásica
// (contacto, teléfono, email, reparto, hora límite, mínimo, centro,
// productos y archivos). Solo lectura: no se guarda ni se cambia nada,
// así Serviciario sigue leyendo el mismo formato para pedidos.
function detalleProveedor(x) {
  const prov = fichaProveedor(x);
  if (!prov) return '';
  const fila = (etiqueta, valorHtml) =>
    `<div class="provFila"><span>${etiqueta}</span><b>${valorHtml || '<i>Sin dato</i>'}</b></div>`;
  const telHref = prov.telefono.replace(/[^+\d]/g, '');
  const digitos = prov.telefono.replace(/\D/g, '');
  const waNumero = /^[67]\d{8}$/.test(digitos) ? '34' + digitos
    : /^34[67]\d{8}$/.test(digitos) ? digitos
      : /^\+/.test(prov.telefono) && digitos.length >= 10 ? digitos
        : /^00\d{10,}$/.test(digitos) ? digitos.slice(2) : '';
  const productos = prov.productos.length
    ? `<div class="provTabla"><table><thead><tr><th>Producto</th><th>Formato</th><th>Precio</th><th>Actualizado</th></tr></thead>
       <tbody>${prov.productos.map(p => `<tr>
         <td>${esc(p.n || 'Sin nombre')}${p.alerta ? ` <span class="provAlerta">⚠ ${esc(p.alerta)}</span>` : ''}</td>
         <td>${esc(p.f || '—')}</td>
         <td>${esc(p.p || '—')}${p.antes ? `<br><small>antes ${esc(p.antes)}</small>` : ''}</td>
         <td>${esc(p.fecha || '—')}</td></tr>`).join('')}</tbody></table></div>`
    : '<p class="meta">Sin productos en la ficha.</p>';
  const archivos = prov.archivos.length
    ? `<h3>Archivos (${prov.archivos.length})</h3><ul>${prov.archivos.map(a =>
      `<li>${esc(a.apartado)} · ${esc(a.nombre)}${a.ruta && esRutaPdf(a.ruta)
        ? ` <button data-pdf="${esc(a.ruta)}">Abrir PDF</button>` : ''}</li>`).join('')}</ul>`
    : '';
  return `<section class="provFicha">
    ${fila('Persona de contacto', esc(prov.contacto))}
    ${fila('Teléfono', prov.telefono
      ? `<a href="tel:${esc(telHref)}">${esc(prov.telefono)}</a>${waNumero
        ? ` · <a href="https://wa.me/${esc(waNumero)}" target="_blank" rel="noopener">WhatsApp</a>` : ''}` : '')}
    ${fila('Correo para pedidos', prov.email
      ? `<a href="mailto:${esc(prov.email)}">${esc(prov.email)}</a>` : '')}
    ${fila('Días de reparto', esc(prov.dias))}
    ${fila('Hora límite de pedido', esc(prov.horaLimite))}
    ${fila('Pedido mínimo', esc(prov.minimo))}
    ${fila('Centro', esc(prov.centro))}
  </section>
  <h3>Productos que se le compran${prov.productos.length ? ` (${prov.productos.length})` : ''}</h3>
  ${productos}${archivos}${accionesProveedorHtml(x)}${pedidosProveedorHtml(x)}`;
}

// Pedidos del proveedor en su ficha, como en la clásica: preparados sin
// enviar aparte y últimos enviados. Solo lectura; tocar uno lo abre.
function pedidosProveedorHtml(x) {
  if (!sesion?.refreshToken) {
    return '<h3>Pedidos</h3><p class="meta">Entra en Biblioteca para ver los pedidos de este proveedor.</p>';
  }
  const { preparados, ultimos } = pedidosDeProveedor(pedidos, x.id);
  const filaPedido = p => `<button class="tarjeta pedidoFila" data-pedido="${esc(p.id)}">
      <span class="fuente">${esc(p.estadoTexto)}${p.recepcionTexto ? ' · ' + esc(p.recepcionTexto) : ''}</span>
      <h2>${esc(p.entrega ? 'Entrega ' + p.entrega : 'Sin fecha de entrega')}</h2>
      <div class="meta">${esc([p.centroNombre, `${p.nLineas} línea${p.nLineas === 1 ? '' : 's'}`, totalesPedido(p)].filter(Boolean).join(' · '))}</div>
    </button>`;
  if (!preparados.length && !ultimos.length) {
    return '<h3>Pedidos</h3><p class="meta">Sin pedidos de este proveedor todavía.</p>';
  }
  return `${preparados.length ? `<h3>Pedido preparado, sin enviar (${preparados.length})</h3>
      <div class="pedidosFicha">${preparados.map(filaPedido).join('')}</div>` : ''}
    ${ultimos.length ? `<h3>Últimos pedidos (${ultimos.length})</h3>
      <div class="pedidosFicha">${ultimos.slice(0, 5).map(filaPedido).join('')}</div>
      ${ultimos.length > 5 ? '<p><small>Los demás están en la pestaña Pedidos, buscando el proveedor.</small></p>' : ''}` : ''}`;
}

async function abrir(x) {
  let extra = '';
  if (x.filePath && esRutaPdf(x.filePath)) {
    extra = `<p><button class="primario" data-pdf="${esc(x.filePath)}">Abrir PDF</button></p>`;
  } else if (x.filePath && sesion?.refreshToken) {
    try {
      const blob = await descargarPdf(x.filePath);
      extra = `<p><a href="${URL.createObjectURL(blob)}" target="_blank" rel="noopener">Abrir archivo</a></p>`;
    } catch { /* el detalle sigue visible aunque falle el archivo */ }
  }
  const url = x.url || x.link || x.fileUrl;
  const enlace = url && /^https?:\/\//i.test(url)
    ? `<p><a href="${esc(url)}" target="_blank" rel="noopener">Abrir enlace</a></p>` : '';
  const apariciones = Array.isArray(x.appearances) && x.appearances.length
    ? `<h3>Servicios</h3><ul>${x.appearances.map(a =>
      `<li>${esc(a.date || '')} · ${esc(a.service || '')}${a.note ? ' · ' + esc(a.note) : ''}</li>`).join('')}</ul>` : '';
  const rutaPdf = rutaPdfMisFichas(x.assetFile);
  const pdf = x.assetFile
    ? `<p><b>PDF:</b> ${esc(x.assetFile)}${x.pageCount ? ` · ${esc(x.pageCount)} páginas` : ''}<br><small>Guardado en privado en Biblioteca; se abre con tu sesión, dentro de la app.</small></p>
       ${rutaPdf ? `<p><button class="primario" data-pdf="${esc(rutaPdf)}">Abrir PDF</button></p>` : ''}` : '';
  const prov = fichaProveedor(x);
  const datosIdea = prov
    ? ['Proveedores', prov.centro].filter(Boolean).join(' · ')
    : [x.seccion, x.plataforma, x.fuente, x.autor,
      x.estado === 'sugerida' ? 'Por revisar' : x.estado,
      x.favorito ? 'Favorita' : '', x.etiquetas].filter(Boolean).join(' · ');

  detalleActual = x;
  const recetaDetalle = x.fuente === 'Biblioteca' && x.receta ? recetaDetalleHtml(x) : '';
  const accionesDoc = x.fuente === 'Biblioteca' && !prov ? accionesDocumentoHtml(x) : '';
  const esIdea = /Ideario|Ideas/.test(x.fuente || '');
  const botonesIdea = esIdea ? `<div class="fila" style="justify-content:flex-start;margin:12px 0">
    <button class="primario" data-guardar-idea>Guardar idea</button>
    <button data-favorita-idea>${x.favorito ? 'Quitar de favoritas' : 'Marcar favorita'}</button></div>
    <p><small>Se guarda con tu sesión de Biblioteca y aparece en móvil, PC y web.</small></p>` : '';
  $('#detalleContenido').innerHTML = `<span class="fuente">${esc(x.fuente)}</span>
    <h2>${esc(titulo(x))}</h2>
    ${datosIdea ? `<p class="meta">${esc(datosIdea)}</p>` : ''}
    <p>${esc(x.toque || x.desc || x.descripcion || x.description || x.texto || x.nota || '')}</p>
    ${detalleProveedor(x)}${recetaDetalle}${accionesDoc}
    ${x.ingredientes ? `<h3>Ingredientes (${esc(x.raciones || 10)} raciones)</h3><ul>${x.ingredientes.map(i => `<li>${esc(i.c)} ${esc(i.u)} ${esc(i.n)}</li>`).join('')}</ul>` : ''}
    ${x.pasos ? `<h3>Elaboración</h3><ol>${x.pasos.map(p => `<li>${esc(p)}</li>`).join('')}</ol>` : ''}
    ${x.pase ? `<p><b>Pase:</b> ${esc(x.pase)}</p>` : ''}
    ${botonesIdea}${apariciones}${pdf}${enlace}${extra}`;
  $('#detalle').showModal();
}

document.addEventListener('click', e => {
  const t = e.target.closest('[data-vista]');
  if (t) {
    vista = t.dataset.vista;
    pintar();
    if (vista === 'compra' && sesion?.refreshToken) {
      cargarCompraSolo().then(pintar).catch(() => {});
    }
    return;
  }
  const d = e.target.closest('[data-decision]');
  if (d) {
    decisionesLocal[d.dataset.decision] = d.dataset.valor;
    guardar('fusion.decisiones', decisionesLocal);
    pintar();
    if (!sesion?.refreshToken) { pedirSesion('sincronizar la decisión'); return; }
    estado('Guardando la decisión con tu sesión…');
    guardarDecision(d.dataset.decision, d.dataset.valor)
      .then(() => { estado('Decisión guardada; se ve en tus otros aparatos. No se ha fusionado ni borrado ninguna ficha.'); pintar(); })
      .catch(err => estado('La decisión quedó en este aparato, pero no se pudo sincronizar: ' + err.message));
    return;
  }
  if (e.target.closest('[data-guardar-idea]') && detalleActual) {
    guardarIdea(detalleActual, Boolean(detalleActual.favorito))
      .then(ok => { if (ok) $('#detalle').close(); })
      .catch(err => estado('No se pudo guardar la idea: ' + err.message));
    return;
  }
  if (e.target.closest('[data-favorita-idea]') && detalleActual) {
    guardarIdea(detalleActual, !detalleActual.favorito)
      .then(ok => { if (ok) $('#detalle').close(); })
      .catch(err => estado('No se pudo guardar la idea: ' + err.message));
    return;
  }
  const bp = e.target.closest('[data-pdf]');
  if (bp) {
    if (!sesion?.refreshToken) {
      estado('Entra en Biblioteca para abrir el PDF: está guardado en privado.');
      $('#login').showModal();
      return;
    }
    const tit = $('#detalleContenido h2')?.textContent || 'PDF';
    abrirPdf(bp.dataset.pdf, tit);
    return;
  }
  const cp = e.target.closest('[data-pedido]');
  if (cp) {
    const p = pedidos.find(y => y.id === cp.dataset.pedido);
    if (p) abrirDetallePedido(p);
    return;
  }
  const c = e.target.closest('[data-id]');
  if (c) {
    const f = fuentes();
    const x = [...f.platos, ...f.recetas, ...f.ideas, ...f.documentos]
      .find(y => y.fuente + '|' + y.id === c.dataset.id);
    if (x) abrir(x);
  }
});

$('#buscar').addEventListener('input', pintar);
$('#centro').addEventListener('change', () => { compraBorrador.c = ''; pintar(); });
$('#cerrar').onclick = () => $('#detalle').close();

$('#importar').addEventListener('change', async e => {
  const f = e.target.files[0];
  if (!f) return;
  try {
    const nuevo = clasificarImportacion(JSON.parse(await f.text()));
    let total = 0;
    for (const k of Object.keys(importado)) {
      const union = unirSinDuplicar(importado[k], nuevo[k]);
      importado[k] = union.registros;
      total += union.anadidos;
    }
    guardar('fusion.importado', importado);
    estado(total
      ? `Copia importada en este aparato: ${total} registros nuevos, sin duplicar los que ya estaban.`
      : 'Esa copia ya estaba importada; no se ha duplicado nada.');
    pintar();
  } catch {
    estado('Ese archivo no es una copia JSON reconocible.');
  }
});

$('#sesion').onclick = () => {
  if (sesion?.refreshToken) {
    guardarSesion(null);
    biblioteca = [];
    pedidos = [];
    pedidosRaw = [];
    compra = [];
    compraCargada = false;
    eventos = []; prepFichas = []; prepTareas = [];
    borrados = { documentos: [], eventos: [], pedidos: [] };
    iaUso = null; sinConexion = false;
    localStorage.removeItem('platario.copiaLocal');
    permiso = null;
    ideasGuardadas = [];
    decisionesSync = {};
    estado('Sesión cerrada en este aparato.');
    pintar();
  } else {
    if (sesion?.email) $('#email').value = sesion.email;
    $('#login').showModal();
  }
};

$('#loginForm').addEventListener('submit', async e => {
  if (e.submitter?.value !== 'entrar') return;
  e.preventDefault();
  estado('Entrando…');
  try {
    const email = $('#email').value.trim();
    const r = await fetchConLimite(
      `https://identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=${cfg.apiKey}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email, password: $('#password').value, returnSecureToken: true }),
      },
    );
    const j = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(j.error?.message || r.status);
    guardarSesion(sesionDesdeLogin(j, email));
    $('#password').value = '';
    $('#login').close();
    await cargarBiblioteca();
  } catch (err) {
    estado('No se pudo entrar o leer Biblioteca: ' + err.message);
  }
  pintar();
});

$('#anadirIdea').onclick = () => {
  if (!sesion?.refreshToken) { pedirSesion('guardar ideas'); return; }
  $('#ideaForm').reset();
  $('#ideaDialogo').showModal();
};
$('#ideaForm').addEventListener('submit', async e => {
  if (e.submitter?.value !== 'guardar') return;
  e.preventDefault();
  const x = {
    titulo: $('#ideaTitulo').value.trim(),
    url: $('#ideaUrl').value.trim(),
    seccion: $('#ideaSeccion').value,
    desc: $('#ideaDesc').value.trim(),
    autor: $('#ideaAutor').value.trim(),
    favorito: $('#ideaFavorita').checked,
  };
  if (!x.titulo) return;
  try {
    if (await guardarIdea(x, x.favorito)) { $('#ideaDialogo').close(); vista = 'ideas'; pintar(); }
  } catch (err) {
    estado('No se pudo guardar la idea: ' + err.message);
  }
});


// ---- Tandas 1 y 2: proveedores editables y pedidos completos ----
// Mismos formatos que la Biblioteca clásica y Serviciario: proveedores en
// documentos (cat proveedores) y pedidos en pedidos. Se guarda solo lo que
// cambia (updateMask), así recepcion, importeApuntadoTotal, claveServiciario,
// eventoId o cpProveedor nunca se pisan desde aquí.
const CENTROS_APP = [
  { id: 'guadiana', nombre: 'Hotel Guadiana' },
  { id: 'hotel2', nombre: 'Hotel Cumbria' },
];
const nombreCentro = id => CENTROS_APP.find(c => c.id === id)?.nombre
  || (id === 'ambos' ? 'Ambos centros' : id || 'Sin centro');
const puedeEditar = () => puedeEditarPermiso(permiso);
const proveedores = () => biblioteca.filter(esProveedor)
  .sort((a, b) => String(a.title || '').localeCompare(String(b.title || ''), 'es'));
const proveedorPorId = id => biblioteca.find(d => d.id === id && esProveedor(d));
const pedidoRawPorId = id => pedidosRaw.find(p => p.id === id);
const nuevoId = () => {
  const letras = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789';
  const bytes = new Uint8Array(20);
  crypto.getRandomValues(bytes);
  return [...bytes].map(b => letras[b % letras.length]).join('');
};
const selloCreacion = () => ({
  creadoPor: sesion?.email || '', creadoEn: new Date(), createdAt: new Date(),
});
const selloEdicion = () => ({
  editadoPor: sesion?.email || '', editadoEn: new Date(), updatedAt: new Date(),
});

function diaLargoPedido(iso) {
  if (!iso) return 'Sin fecha de entrega';
  const [y, m, d] = iso.split('-').map(Number);
  const t = new Date(y, m - 1, d)
    .toLocaleDateString('es-ES', { weekday: 'long', day: 'numeric', month: 'long' })
    .replace(',', '');
  return t.charAt(0).toUpperCase() + t.slice(1);
}

function opcionesCentro(incluirAmbos) {
  return CENTROS_APP
    .filter(c => centroPermitidoPermiso(permiso, c.id))
    .map(c => `<option value="${c.id}">${c.nombre}</option>`).join('')
    + (incluirAmbos && centroPermitidoPermiso(permiso, 'ambos')
      ? '<option value="ambos">Ambos centros</option>' : '');
}

function exigirSesionEdicion(accion) {
  if (!sesion?.refreshToken) { pedirSesion(accion); return false; }
  if (!permiso) {
    estado('Espera un momento: se está leyendo tu permiso de Biblioteca.');
    return false;
  }
  if (!puedeEditar()) {
    estado('Tu cuenta es de solo lectura: puedes verlo, no cambiarlo.');
    return false;
  }
  return true;
}

async function recargar(mensaje) {
  await cargarBiblioteca().catch(err => estado('Guardado, pero no se pudo recargar: ' + err.message));
  pintar();
  if (mensaje) estado(mensaje);
}

function accionesProveedorHtml(x) {
  if (x.fuente !== 'Biblioteca') return '';
  if (!sesion?.refreshToken) {
    return '<div class="accionesDetalle"><button data-accion="entrar">Entrar para editar y pedir</button></div>';
  }
  if (!puedeEditar()) return '<p class="meta">Tu cuenta es de solo lectura.</p>';
  return `<div class="accionesDetalle">
    <button class="primario" data-accion="hacer-pedido" data-id="${esc(x.id)}">Hacer pedido</button>
    <button data-accion="editar-proveedor" data-id="${esc(x.id)}">Editar proveedor</button>
    <button data-accion="papelera-proveedor" data-id="${esc(x.id)}">Mover a papelera</button>
  </div>`;
}

function accionesPedidoHtml(p) {
  if (!sesion?.refreshToken) {
    return '<div class="accionesDetalle"><button data-accion="entrar">Entrar para trabajar el pedido</button></div>';
  }
  const raw = pedidoRawPorId(p.id);
  const prov = raw ? proveedorPorId(raw.provId) : null;
  const wa = prov ? waNumero(prov.phone) : '';
  return `<div class="accionesDetalle">
    <button class="primario" data-accion="recepcion" data-id="${esc(p.id)}">${raw?.recepcion ? 'Revisar recepción' : 'Comprobar recepción'}</button>
    ${puedeEditar() ? `<button data-accion="editar-pedido" data-id="${esc(p.id)}">Editar pedido</button>
    ${wa ? `<button data-accion="enviar-pedido-wa" data-id="${esc(p.id)}">Enviar por WhatsApp</button>` : ''}
    ${prov?.email ? `<button data-accion="enviar-pedido-mail" data-id="${esc(p.id)}">Enviar por correo</button>` : ''}
    <button data-accion="copiar-pedido" data-id="${esc(p.id)}">Copiar pedido</button>
    <button data-accion="papelera-pedido" data-id="${esc(p.id)}">Mover a papelera</button>`
      : '<span class="meta">Tu cuenta es de solo lectura.</span>'}
  </div>`;
}

// ---- Proveedor editable ----
let provForm = null; // { id|null, original, productos:[], archivos:[] }

function pintarProvProductos() {
  $('#provProductos').innerHTML = provForm.productos.map((p, i) => `
    <div class="filaForm" data-i="${i}">
      <input data-k="n" placeholder="Producto" value="${esc(p.n)}" aria-label="Producto">
      <input data-k="f" placeholder="Formato" value="${esc(p.f)}" aria-label="Formato">
      <input data-k="p" placeholder="Precio" value="${esc(p.p)}" aria-label="Precio">
      <button type="button" data-quitar-producto="${i}" aria-label="Quitar producto">✕</button>
    </div>`).join('') || '<p class="meta">Sin productos todavía.</p>';
  $('#provProductos').querySelectorAll('.filaForm').forEach(fila => {
    const i = +fila.dataset.i;
    fila.querySelectorAll('input').forEach(inp => inp.addEventListener('input', () => {
      provForm.productos[i][inp.dataset.k] = inp.value;
    }));
  });
}

function pintarProvArchivos() {
  for (const sec of ['precios', 'catalogos']) {
    const el = sec === 'precios' ? $('#provArchPrecios') : $('#provArchCatalogos');
    const items = provForm.archivos.map((a, i) => ({ a, i })).filter(x => x.a.sec === sec);
    el.innerHTML = items.map(({ a, i }) => `
      <div class="archFila ${a.quitar ? 'quitado' : ''}">
        <span>📎 ${esc(a.name)}${a.file ? ' (nuevo)' : ''}</span>
        <button type="button" data-archivo="${i}">${a.file ? '✕' : a.quitar ? 'Deshacer' : 'Quitar'}</button>
      </div>`).join('') || '<p class="meta">Ninguno todavía.</p>';
  }
}

function abrirProveedor(id = null) {
  if (!exigirSesionEdicion('editar proveedores')) return;
  const d = id ? proveedorPorId(id) : null;
  if (id && !d) { estado('Ese proveedor ya no está; recarga la lista.'); return; }
  provForm = {
    id: d?.id || null,
    original: d || null,
    productos: (d?.productos || []).map(p => ({
      n: p.n || '', f: p.f || '', p: p.p || '', fecha: p.fecha || '',
      p0: p.p || '', cp: p.cp || '', pa: p.pa || '',
      ...(p.alerta ? { alerta: p.alerta } : {}),
    })),
    archivos: (d?.archivos || []).map(a => ({ ...a })),
  };
  if (d && (d.filePath || d.fileUrl || d.link)) {
    provForm.archivos.unshift({
      sec: 'catalogos', legacy: true,
      name: d.fileName || (d.link ? 'Enlace de Drive' : 'Archivo adjunto'),
    });
  }
  $('#provTitulo').textContent = d ? `Editar proveedor · ${d.title}` : 'Nuevo proveedor';
  $('#provNombre').value = d?.title || '';
  $('#provCentro').innerHTML = opcionesCentro(true);
  $('#provCentro').value = d?.centro || ($('#centro').value !== 'todos' ? $('#centro').value : 'ambos');
  if (![...$('#provCentro').options].some(o => o.value === $('#provCentro').value)) {
    $('#provCentro').selectedIndex = 0;
  }
  $('#provContacto').value = d?.contact || '';
  $('#provTelefono').value = d?.phone || '';
  $('#provEmail').value = d?.email || '';
  $('#provLimite').value = d?.horaLimite || '';
  $('#provMinimo').value = d?.minimo || '';
  $('#provDesc').value = d?.desc || '';
  const dias = new Set(d?.dias || []);
  $('#provDias').innerHTML = ['L', 'M', 'X', 'J', 'V', 'S', 'D']
    .map(x => `<button type="button" data-dia="${x}" class="${dias.has(x) ? 'on' : ''}">${x}</button>`).join('');
  $('#provEstado').textContent = '';
  pintarProvProductos();
  pintarProvArchivos();
  if ($('#detalle').open) $('#detalle').close();
  $('#proveedorDialogo').showModal();
}

async function prepararArchivoSubida(file) {
  const tipo = file.type || (/\.pdf$/i.test(file.name) ? 'application/pdf' : '');
  if (!tipo || !(tipo === 'application/pdf' || tipo.startsWith('image/'))) {
    throw new Error(`«${file.name}»: solo se pueden subir PDF o imágenes.`);
  }
  let f = file.type ? file : new File([file], file.name, { type: tipo });
  if (/^image\/(jpeg|png|webp)$/.test(tipo) && f.size > 1.5 * 1024 * 1024) {
    try {
      const bmp = await createImageBitmap(f);
      const k = Math.min(1, 2400 / Math.max(bmp.width, bmp.height));
      const c = document.createElement('canvas');
      c.width = Math.round(bmp.width * k);
      c.height = Math.round(bmp.height * k);
      const ctx = c.getContext('2d');
      ctx.fillStyle = '#fff';
      ctx.fillRect(0, 0, c.width, c.height);
      ctx.drawImage(bmp, 0, 0, c.width, c.height);
      if (bmp.close) bmp.close();
      const blob = await new Promise(r => c.toBlob(r, 'image/jpeg', 0.85));
      if (blob && blob.size < f.size) {
        f = new File([blob], f.name.replace(/\.[^.]+$/, '') + '.jpg', { type: 'image/jpeg' });
      }
    } catch { /* se sube tal cual */ }
  }
  if (f.size > 100 * 1024 * 1024) throw new Error(`«${file.name}» pesa más de 100 MB.`);
  return f;
}

async function subirArchivoStorage(file, indice) {
  const token = await tokenBiblioteca();
  if (!token) throw new Error('sin-sesion');
  const f = await prepararArchivoSubida(file);
  const path = `archivos/${Date.now()}_${indice}_${f.name.replace(/[^a-zA-Z0-9._-]/g, '_')}`;
  const r = await fetchConLimite(
    `https://firebasestorage.googleapis.com/v0/b/${cfg.storageBucket}/o?uploadType=media&name=${encodeURIComponent(path)}`,
    {
      method: 'POST',
      headers: { Authorization: 'Bearer ' + token, 'Content-Type': f.type },
      body: f,
    },
    120000,
  );
  if (!r.ok) throw new Error('Storage respondió ' + r.status);
  return { path, name: f.name, type: f.type, size: f.size };
}

async function borrarArchivoStorage(path) {
  const token = await tokenBiblioteca().catch(() => '');
  if (!token || !path) return;
  await fetchConLimite(
    `https://firebasestorage.googleapis.com/v0/b/${cfg.storageBucket}/o/${encodeURIComponent(path)}`,
    { method: 'DELETE', headers: { Authorization: 'Bearer ' + token } },
    30000,
  ).catch(() => {});
}

async function guardarProveedor() {
  const nombre = $('#provNombre').value.trim();
  if (!nombre) { $('#provNombre').focus(); return; }
  const btn = $('#provGuardar');
  btn.disabled = true;
  const subidos = [];
  try {
    const nuevos = provForm.archivos.filter(a => a.file);
    const finales = provForm.archivos
      .filter(a => !a.file && !a.quitar && !a.legacy)
      .map(({ sec, path, name, type, size, at }) => Object.fromEntries(
        Object.entries({ sec, path, name, type, size, at }).filter(([, v]) => v !== undefined),
      ));
    for (let i = 0; i < nuevos.length; i++) {
      $('#provEstado').textContent = `Subiendo archivo ${i + 1}/${nuevos.length}…`;
      const subido = await subirArchivoStorage(nuevos[i].file, i);
      subidos.push(subido.path);
      finales.push({ sec: nuevos[i].sec, ...subido, at: new Date().toISOString().slice(0, 10) });
    }
    const datos = {
      title: nombre.slice(0, 200),
      cat: 'proveedores',
      centro: $('#provCentro').value,
      contact: $('#provContacto').value.trim(),
      phone: $('#provTelefono').value.trim(),
      email: $('#provEmail').value.trim(),
      horaLimite: $('#provLimite').value.trim(),
      minimo: $('#provMinimo').value.trim(),
      desc: $('#provDesc').value.trim(),
      dias: [...$('#provDias').querySelectorAll('button.on')].map(b => b.dataset.dia),
      productos: productosFormulario(provForm.productos),
      archivos: finales,
    };
    const legacyQuitado = provForm.archivos.some(a => a.legacy && a.quitar);
    const borrarCampos = legacyQuitado
      ? ['filePath', 'fileName', 'fileType', 'fileSize', 'fileUrl', 'link']
        .filter(k => provForm.original && k in provForm.original)
      : [];
    $('#provEstado').textContent = 'Guardando…';
    if (provForm.id) {
      const cambios = camposCambiados(provForm.original, datos);
      if (Object.keys(cambios).length || borrarCampos.length) {
        await escribirFirestore('documentos', provForm.id,
          { ...cambios, ...selloEdicion() }, borrarCampos);
      }
    } else {
      await escribirFirestore('documentos', nuevoId(),
        { ...datos, tags: [], ...selloCreacion() });
    }
    // Archivos quitados: se borran de Storage solo tras guardar (si la cuenta
    // no puede borrar, quedan huérfanos pero fuera de la ficha, como en la clásica).
    for (const a of provForm.archivos.filter(x => x.quitar && x.path)) {
      borrarArchivoStorage(a.path);
    }
    $('#proveedorDialogo').close();
    vista = 'documentos';
    await recargar(`Proveedor «${nombre}» guardado. Serviciario ya lo ve con los mismos datos.`);
  } catch (err) {
    for (const path of subidos) borrarArchivoStorage(path);
    $('#provEstado').textContent = 'No se pudo guardar: ' + err.message;
  } finally {
    btn.disabled = false;
  }
}

// ---- Pedido completo ----
let pedForm = null; // { prov, pedidoId|null, original }

function datosPedidoFormulario() {
  const cantidades = {};
  $('#pedProductos').querySelectorAll('input[data-i]').forEach(inp => {
    cantidades[inp.dataset.i] = inp.value;
  });
  return datosPedido(pedForm.prov.productos || [], cantidades, $('#pedExtra').value);
}

function componerPedidoFormulario() {
  if (!pedForm) return;
  const v = datosPedidoFormulario();
  $('#pedTexto').value = textoPedido({
    contacto: pedForm.prov.contact,
    centroNombre: nombreCentro($('#pedCentro').value),
    entrega: $('#pedEntrega').value,
    lineas: v.lineas, extra: v.extra,
  });
  $('#pedTotal').textContent = (v.lineas.length || v.extra.length)
    ? `Estimado ${eur(v.total)}${v.sinPrecio ? ` + ${v.sinPrecio} sin precio` : ''}`
    : 'Escribe cantidades o productos para componer el pedido.';
  const vacio = !v.lineas.length && !v.extra.length;
  for (const id of ['pedPreparado', 'pedCopiar', 'pedMail', 'pedWa']) {
    document.getElementById(id).disabled = vacio;
  }
  $('#pedMail').style.display = pedForm.prov.email ? '' : 'none';
  $('#pedWa').style.display = waNumero(pedForm.prov.phone) ? '' : 'none';
}

function abrirPedido(provId, pedidoId = null) {
  if (!exigirSesionEdicion('hacer pedidos')) return;
  const prov = proveedorPorId(provId);
  if (!prov) { estado('Ese proveedor ya no está; recarga la lista.'); return; }
  const original = pedidoId ? pedidoRawPorId(pedidoId) : null;
  pedForm = { prov, pedidoId, original };
  $('#pedTitulo').textContent = `${pedidoId ? 'Editar pedido' : 'Pedido'} · ${prov.title}`;
  $('#pedInfo').textContent = [
    (prov.dias || []).length ? `Reparte: ${prov.dias.join(' ')}` : '',
    prov.horaLimite ? `Pedir antes de: ${prov.horaLimite}` : '',
    prov.minimo ? `Mínimo: ${prov.minimo}` : '',
    original?.recepcion ? 'Ya tiene recepción guardada: editar el pedido no la cambia.' : '',
  ].filter(Boolean).join(' · ');
  $('#pedCentro').innerHTML = opcionesCentro(false);
  const centroFicha = prov.centro && prov.centro !== 'ambos' ? prov.centro : '';
  $('#pedCentro').value = original?.centro || centroFicha
    || ($('#centro').value !== 'todos' ? $('#centro').value : 'guadiana');
  if (![...$('#pedCentro').options].some(o => o.value === $('#pedCentro').value)) {
    $('#pedCentro').selectedIndex = 0;
  }
  $('#pedEntrega').value = original?.entrega || proximaEntrega(prov.dias);
  $('#pedEvento').innerHTML = '<option value="">— Sin asignar —</option>'
    + opcionesEventoLista(eventos, isoDeFecha(new Date())).map(e =>
      `<option value="${esc(e.id)}">${esc(diaEvento(e.fecha))} · ${esc(e.cliente)} · ${evTotalPax(e)} pax · ${esc(nombreCentro(e.centro || 'guadiana'))}</option>`).join('');
  $('#pedEvento').value = original?.eventoId || '';
  const ps = prov.productos || [];
  $('#pedProductos').innerHTML = ps.map((p, i) => `
    <div class="pedFila"><div>${esc(p.n)}<div class="meta">${esc([p.f, p.p].filter(Boolean).join(' · '))}</div></div>
    <input data-i="${i}" type="text" inputmode="text" placeholder="Ej. 1 caja" aria-label="Cantidad de ${esc(p.n)}"></div>`).join('')
    || '<p class="meta">Sin productos en la ficha: escribe el pedido en «Otros productos».</p>';
  const extra = [...(original?.extra || []).map(x =>
    typeof x === 'object' && x ? [x.q, x.n].filter(Boolean).join(' ') : String(x))];
  pedForm.notas = {};
  for (const l of original?.lineas || []) {
    const i = ps.findIndex(p => p.n === l.n && (p.f || '') === (l.f || ''));
    if (i < 0) {
      // Línea que no está en la ficha (p. ej. soloServiciario con importe
      // apuntado): va a extras para editarla, y al guardar se recupera tal cual.
      extra.push(`${l.q || ''} ${l.n}`.trim() + (l.nota ? ` (${l.nota})` : ''));
      continue;
    }
    if (l.nota) pedForm.notas[i] = l.nota;
    const inp = $('#pedProductos').querySelector(`input[data-i="${i}"]`);
    if (inp) inp.value = String(l.q || '');
  }
  $('#pedExtra').value = extra.join('\n');
  $('#pedEstado').textContent = '';
  $('#pedProductos').querySelectorAll('input').forEach(inp =>
    inp.addEventListener('input', componerPedidoFormulario));
  componerPedidoFormulario();
  if ($('#detalle').open) $('#detalle').close();
  $('#pedidoDialogo').showModal();
}

async function guardarPedidoFormulario(via) {
  const v = datosPedidoFormulario();
  // Conservar campos aditivos de Serviciario (categoria, importeApuntado,
  // soloServiciario, nota) de las líneas que ya existían: editar aquí no los pisa.
  if (pedForm.original?.lineas?.length) {
    const usadas = new Set();
    const buscarOriginal = (n, f) => {
      const i = pedForm.original.lineas.findIndex((l, j) =>
        !usadas.has(j) && l.n === n && (l.f || '') === (f || ''));
      if (i >= 0) usadas.add(i);
      return i >= 0 ? pedForm.original.lineas[i] : null;
    };
    v.lineas = v.lineas.map((l, i) => {
      const orig = buscarOriginal(l.n, l.f);
      const nota = pedForm.notas?.[i] || orig?.nota;
      return { ...(orig || {}), ...l, ...(nota ? { nota } : {}) };
    });
    v.extra = v.extra.filter(x => {
      const orig = pedForm.original.lineas.find((l, j) => !usadas.has(j)
        && (l.soloServiciario || l.categoria || l.importeApuntado !== undefined)
        && x.startsWith(`${l.q || ''} ${l.n}`.trim()));
      if (!orig) return true;
      usadas.add(pedForm.original.lineas.indexOf(orig));
      v.lineas.push({ ...orig });
      v.sinPrecio = Math.max(0, v.sinPrecio - 1)
        + (orig.imp === null || orig.imp === undefined ? 1 : 0);
      return false;
    });
  }
  if (!v.lineas.length && !v.extra.length) return null;
  const datos = {
    provId: pedForm.prov.id,
    prov: pedForm.prov.title,
    centro: $('#pedCentro').value,
    entrega: $('#pedEntrega').value.trim(),
    entregaISO: entregaISO($('#pedEntrega').value),
    lineas: v.lineas,
    extra: v.extra,
    total: v.total,
    sinPrecio: v.sinPrecio,
    via: via === 'preparado' ? '' : via,
    estado: via === 'preparado' ? 'preparado' : 'enviado',
    por: sesion?.email || '',
  };
  const eventoId = $('#pedEvento')?.value || '';
  if (eventoId) datos.eventoId = eventoId;
  if (pedForm.pedidoId) {
    const cambios = camposCambiados(pedForm.original, datos);
    const borrarCampos = !eventoId && pedForm.original?.eventoId ? ['eventoId'] : [];
    if (Object.keys(cambios).length || borrarCampos.length) {
      await escribirFirestore('pedidos', pedForm.pedidoId, { ...cambios, ...selloEdicion() }, borrarCampos);
    }
    return pedForm.pedidoId;
  }
  const id = nuevoId();
  await escribirFirestore('pedidos', id, { ...datos, ...selloCreacion() });
  pedForm.pedidoId = id;
  return id;
}

async function accionPedido(via) {
  const texto = $('#pedTexto').value;
  const centroNombre = nombreCentro($('#pedCentro').value);
  const ventana = via === 'wa' ? window.open('', '_blank', 'noopener') : null;
  try {
    $('#pedEstado').textContent = 'Guardando el pedido…';
    await guardarPedidoFormulario(via);
  } catch (err) {
    if (ventana) ventana.close();
    $('#pedEstado').textContent = 'No se pudo guardar el pedido: ' + err.message;
    return;
  }
  if (via === 'wa') {
    const url = `https://wa.me/${waNumero(pedForm.prov.phone)}?text=${encodeURIComponent(marcarCentroWa(texto, centroNombre))}`;
    if (ventana) ventana.location.href = url;
    else window.open(url, '_blank', 'noopener');
  } else if (via === 'mail') {
    const asunto = `Pedido ${centroNombre}${$('#pedEntrega').value.trim() ? ' · ' + $('#pedEntrega').value.trim() : ''}`;
    window.location.href = `mailto:${encodeURIComponent(pedForm.prov.email)}?subject=${encodeURIComponent(asunto)}&body=${encodeURIComponent(texto)}`;
  } else if (via === 'copiar') {
    try { await navigator.clipboard.writeText(marcarCentroWa(texto, centroNombre)); }
    catch { $('#pedTexto').select(); }
  }
  $('#pedidoDialogo').close();
  vista = 'pedidos';
  await recargar(via === 'preparado'
    ? `Pedido de ${pedForm.prov.title} dejado preparado, sin enviar.`
    : `Pedido de ${pedForm.prov.title} guardado como enviado (${centroNombre}).`);
}

// Enviar/copiar un pedido ya guardado desde su detalle, sin reabrir el formulario.
async function enviarPedidoGuardado(id, via) {
  if (!exigirSesionEdicion('enviar pedidos')) return;
  const raw = pedidoRawPorId(id);
  if (!raw) return;
  const prov = proveedorPorId(raw.provId);
  const texto = textoPedido({
    contacto: prov?.contact, centroNombre: nombreCentro(raw.centro),
    entrega: raw.entrega, lineas: raw.lineas || [],
    extra: (raw.extra || []).map(x => typeof x === 'object' && x ? [x.q, x.n].filter(Boolean).join(' ') : String(x)),
  });
  const ventana = via === 'wa' ? window.open('', '_blank', 'noopener') : null;
  try {
    const cambios = camposCambiados(raw, { estado: 'enviado', via, por: sesion?.email || '' });
    if (Object.keys(cambios).length) {
      await escribirFirestore('pedidos', id, { ...cambios, ...selloEdicion() });
    }
  } catch (err) {
    if (ventana) ventana.close();
    estado('No se pudo marcar enviado: ' + err.message);
    return;
  }
  if (via === 'wa' && prov) {
    const url = `https://wa.me/${waNumero(prov.phone)}?text=${encodeURIComponent(marcarCentroWa(texto, nombreCentro(raw.centro)))}`;
    if (ventana) ventana.location.href = url;
    else window.open(url, '_blank', 'noopener');
  } else if (via === 'mail' && prov) {
    const asunto = `Pedido ${nombreCentro(raw.centro)}${raw.entrega ? ' · ' + raw.entrega : ''}`;
    window.location.href = `mailto:${encodeURIComponent(prov.email)}?subject=${encodeURIComponent(asunto)}&body=${encodeURIComponent(texto)}`;
  } else if (via === 'copiar') {
    try { await navigator.clipboard.writeText(marcarCentroWa(texto, nombreCentro(raw.centro))); } catch { /* queda en pantalla */ }
  }
  $('#detalle').close();
  await recargar(`Pedido de ${raw.prov} marcado como enviado.`);
}

async function mandarAPapelera(coleccion, id, nombre) {
  if (!exigirSesionEdicion('mover a la papelera')) return;
  if (!confirm(`¿Mover «${nombre}» a la papelera? Se podrá restaurar durante 30 días desde la Papelera.`)) return;
  try {
    await escribirFirestore(coleccion, id, {
      borrado: true, borradoEn: new Date(), borradoPor: sesion?.email || '', ...selloEdicion(),
    });
    $('#detalle').close();
    await recargar(`«${nombre}» movido a la papelera.`);
  } catch (err) {
    estado('No se pudo mover a la papelera: ' + err.message);
  }
}

// ---- Lector IA (mismo que la clásica: Firebase y reserva solo si no responde) ----
const LECTOR_PRINCIPAL = 'https://biblioteca-cocina.web.app/lector';
const LECTOR_RESERVA = 'https://biblioteca-recetas.luengof67.workers.dev';
async function lectorAlcanzable(base) {
  try {
    const r = await fetchConLimite(base + '/estado', { cache: 'no-store' }, 10000);
    return r.ok;
  } catch { return false; }
}
async function llamarLector(ruta, body) {
  if (!navigator.onLine) throw new Error('Sin conexión no se puede leer la foto.');
  let base = '';
  if (await lectorAlcanzable(LECTOR_PRINCIPAL)) base = LECTOR_PRINCIPAL;
  else if (await lectorAlcanzable(LECTOR_RESERVA)) base = LECTOR_RESERVA;
  if (!base) throw new Error('Desde esta red no se llega al lector. Prueba con otra conexión.');
  const token = await tokenBiblioteca();
  if (!token) throw new Error('sin-sesion');
  const pedir = () => fetchConLimite(base + ruta, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + token },
    body: JSON.stringify(body),
  }, 120000);
  let res;
  try { res = await pedir(); } catch {
    if (!(await lectorAlcanzable(base))) {
      throw new Error('Se cortó la conexión mientras el lector trabajaba. Vuelve a intentarlo con mejor cobertura.');
    }
    res = await pedir();
  }
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || `El lector ha fallado (error ${res.status}).`);
  return data;
}
async function reducirFoto(file, lado = 2000) {
  const bmp = await createImageBitmap(file);
  const k = Math.min(1, lado / Math.max(bmp.width, bmp.height));
  const c = document.createElement('canvas');
  c.width = Math.round(bmp.width * k);
  c.height = Math.round(bmp.height * k);
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, c.width, c.height);
  ctx.drawImage(bmp, 0, 0, c.width, c.height);
  if (bmp.close) bmp.close();
  return c.toDataURL('image/jpeg', 0.85);
}

// PDF → una imagen JPEG por página (con el PDF.js que ya trae la app),
// para leerlo con el mismo lector IA que la foto. Sin subir el PDF entero.
async function paginasPdfAImagenes(file, lado = 1600) {
  const pdfjs = await import('./pdfjs/pdf.min.mjs');
  pdfjs.GlobalWorkerOptions.workerSrc = new URL('./pdfjs/pdf.worker.min.mjs', import.meta.url).href;
  const doc = await pdfjs.getDocument({ data: await file.arrayBuffer() }).promise;
  try {
    if (doc.numPages > MAX_PAGINAS_PDF_COMPRA) {
      throw new Error(`El PDF tiene ${doc.numPages} páginas y solo se leen ${MAX_PAGINAS_PDF_COMPRA} de una vez. Parte el PDF o sube las hojas por foto.`);
    }
    const imagenes = [];
    for (let n = 1; n <= doc.numPages; n++) {
      const pagina = await doc.getPage(n);
      const base = pagina.getViewport({ scale: 1 });
      const escala = Math.min(3, lado / Math.max(base.width, base.height));
      const vista = pagina.getViewport({ scale: escala });
      const c = document.createElement('canvas');
      c.width = Math.round(vista.width);
      c.height = Math.round(vista.height);
      const ctx = c.getContext('2d');
      ctx.fillStyle = '#fff';
      ctx.fillRect(0, 0, c.width, c.height);
      await pagina.render({ canvasContext: ctx, viewport: vista }).promise;
      imagenes.push(c.toDataURL('image/jpeg', 0.85));
    }
    return imagenes;
  } finally {
    if (doc.destroy) doc.destroy();
  }
}

// Una foto es una imagen; un PDF, una imagen por página. Lo usan la lista
// de la compra, «Pedido desde foto o PDF» y el albarán en recepción.
async function imagenesDesdeArchivo(file, lado = 1600) {
  if (esArchivoPdf(file.name, file.type)) return paginasPdfAImagenes(file, lado);
  return [await reducirFoto(file, lado)];
}

// ---- Recepción ----
let recForm = null; // { raw, lineas, paquete }
const REC_EST_TXT = { ok: 'OK', falta: 'Falta', sobra: 'Sobra', danado: 'Dañado', 'no-llego': 'No llegó' };
const recEstadoLinea = l => estadoLineaRecepcion(l.pedida, l.recibida) || l.manual || 'ok';
function recLineasFinales() {
  return recForm.lineas.map(l => ({
    producto: l.producto, pedida: l.pedida, precio: l.precio,
    recibida: String(l.recibida || '').trim(), estado: recEstadoLinea(l),
    precioAlbaran: String(l.precioAlbaran || '').trim(),
    precioDifiere: precioDifiere(l.precio, l.precioAlbaran),
    ...(l.origenLinea ? { origenLinea: l.origenLinea } : {}),
    ...(l.lote ? { lote: l.lote } : {}),
    ...(l.caducidad ? { caducidad: l.caducidad } : {}),
    ...(l.importeAlbaran !== null && l.importeAlbaran !== undefined ? { importeAlbaran: l.importeAlbaran } : {}),
    ...(l.incidencia ? { incidencia: l.incidencia } : {}),
    ...(l.importeApuntado !== null && l.importeApuntado !== undefined ? { importeApuntado: l.importeApuntado } : {}),
    ...(l.recepcionadoEl ? { recepcionadoEl: l.recepcionadoEl } : {}),
  }));
}
function pintarRecepcion() {
  const editable = puedeEditar();
  $('#recLineas').innerHTML = recForm.lineas.map((l, i) => {
    const auto = estadoLineaRecepcion(l.pedida, l.recibida);
    const est = recEstadoLinea(l);
    const dif = precioDifiere(l.precio, l.precioAlbaran);
    return `<div class="recFila">
      <div>${esc(l.producto)}<div class="meta">Pedido: ${esc(l.pedida || '—')}${l.precio ? ' · ' + esc(l.precio) : ''}${l.leida ? (l.origenLinea === 'paquete' ? ' · del paquete, revísalo' : ' · leído del albarán, revísalo') : ''}${l.lote ? ' · lote ' + esc(l.lote) : ''}${l.caducidad ? ' · caduca ' + esc(l.caducidad) : ''}</div></div>
      <input data-recibida="${i}" type="text" inputmode="text" value="${esc(l.recibida)}" placeholder="Ej. 1 caja" aria-label="Cantidad recibida de ${esc(l.producto)}" ${editable ? '' : 'disabled'}>
      ${auto && est !== 'danado'
        ? `<span><b>${REC_EST_TXT[est]}</b></span>`
        : `<select data-manual="${i}" aria-label="Estado de ${esc(l.producto)}" ${editable ? '' : 'disabled'}>
            ${Object.entries(REC_EST_TXT).map(([v, t]) => `<option value="${v}" ${l.manual === v ? 'selected' : ''}>${t}</option>`).join('')}
          </select>`}
      <span><input data-precio="${i}" value="${esc(l.precioAlbaran)}" placeholder="Precio albarán" aria-label="Precio en el albarán de ${esc(l.producto)}" ${editable ? '' : 'disabled'}>
      ${dif ? '<div class="meta">≠ precio del pedido</div>' : ''}</span>
    </div>`;
  }).join('') || '<p class="meta">Este pedido no tiene líneas.</p>';
  $('#recLineas').querySelectorAll('[data-recibida]').forEach(inp =>
    inp.addEventListener('change', () => { recForm.lineas[+inp.dataset.recibida].recibida = inp.value; pintarRecepcion(); }));
  $('#recLineas').querySelectorAll('[data-manual]').forEach(sel =>
    sel.addEventListener('change', () => { recForm.lineas[+sel.dataset.manual].manual = sel.value; pintarRecepcion(); }));
  $('#recLineas').querySelectorAll('[data-precio]').forEach(inp =>
    inp.addEventListener('change', () => { recForm.lineas[+inp.dataset.precio].precioAlbaran = inp.value; pintarRecepcion(); }));
  const r = resumenRecepcion(recLineasFinales());
  const partes = [
    r.ok ? `${r.ok} OK` : '', r.faltas ? `${r.faltas} falta(s)` : '',
    r.noLlego ? `${r.noLlego} no llegó` : '', r.sobras ? `${r.sobras} sobra(s)` : '',
    r.danados ? `${r.danados} dañado(s)` : '',
    r.precios ? `${r.precios} precio(s) distinto(s)` : '',
  ].filter(Boolean).join(' · ');
  $('#recResumen').textContent = r.estado === 'completo'
    ? `Recibido completo: ${partes || 'sin líneas'}.`
    : `Con incidencias: ${partes}.`;
  const hayReclamo = r.faltas || r.noLlego || r.danados || r.precios;
  $('#recCopiarReclamo').style.display = hayReclamo ? '' : 'none';
  const prov = proveedorPorId(recForm.raw.provId);
  $('#recWaReclamo').style.display = hayReclamo && prov && waNumero(prov.phone) ? '' : 'none';
  $('#recGuardar').style.display = editable ? '' : 'none';
}

function abrirRecepcion(id) {
  if (!sesion?.refreshToken) { pedirSesion('ver la recepción'); return; }
  const raw = pedidoRawPorId(id);
  if (!raw) return;
  const base = lineasRecepcionDePedido(raw);
  const previas = raw.recepcion?.lineas || null;
  const lineas = previas
    ? previas.map((l, i) => ({
      producto: l.producto || '', pedida: l.pedida || '',
      precio: (base[i] && base[i].producto === l.producto) ? base[i].precio : (l.precio || ''),
      recibida: l.recibida || '', manual: l.estado || 'ok',
      precioAlbaran: l.precioAlbaran || '', leida: false,
      ...(l.origenLinea ? { origenLinea: l.origenLinea } : {}),
      ...(l.lote ? { lote: l.lote } : {}),
      ...(l.caducidad ? { caducidad: l.caducidad } : {}),
      ...(l.importeAlbaran !== null && l.importeAlbaran !== undefined ? { importeAlbaran: l.importeAlbaran } : {}),
      ...(l.incidencia ? { incidencia: l.incidencia } : {}),
      ...(l.importeApuntado !== null && l.importeApuntado !== undefined ? { importeApuntado: l.importeApuntado } : {}),
      ...(l.recepcionadoEl ? { recepcionadoEl: l.recepcionadoEl } : {}),
    }))
    : base.map(l => ({
      ...l, recibida: cantidadNum(l.pedida) ? l.pedida : '',
      manual: 'ok', precioAlbaran: '', leida: false,
    }));
  recForm = {
    raw, lineas,
    paquete: raw.recepcion?.origen === 'paquete' ? {
      paqueteId: raw.recepcion.paqueteId || '',
      numeroAlbaran: raw.recepcion.numeroAlbaran || '',
      fechaAlbaran: raw.recepcion.fechaAlbaran || '',
      proveedorPaquete: raw.recepcion.proveedorPaquete || '',
      totalBase: raw.recepcion.totalBase ?? null,
      iva: raw.recepcion.iva ?? null,
      total: raw.recepcion.total ?? null,
    } : null,
  };
  $('#recTitulo').textContent = `Recepción · ${raw.prov}`;
  $('#recInfo').textContent = `${nombreCentro(raw.centro)}${raw.entrega ? ' · entrega ' + raw.entrega : ''}`
    + (raw.recepcion ? ` · comprobada${raw.recepcion.por ? ' por ' + raw.recepcion.por : ''}: puedes corregirla y volver a guardar.` : '')
    + (puedeEditar() ? '' : ' · Tu cuenta es de solo lectura.');
  $('#recNotas').value = raw.recepcion?.notas || '';
  $('#recNotas').disabled = !puedeEditar();
  $('#recImporte').value = raw.importeApuntadoTotal !== null && raw.importeApuntadoTotal !== undefined
    ? String(raw.importeApuntadoTotal).replace('.', ',') : '';
  $('#recImporte').disabled = !puedeEditar();
  $('#recFoto').disabled = !puedeEditar();
  $('#recPaquete').disabled = !puedeEditar();
  $('#recEstado').textContent = '';
  pintarRecepcion();
  if ($('#detalle').open) $('#detalle').close();
  $('#recepcionDialogo').showModal();
}

async function guardarRecepcion() {
  if (!recForm || !puedeEditar()) return;
  const lineas = recLineasFinales();
  const r = resumenRecepcion(lineas);
  const recepcion = {
    fecha: new Date().toISOString(), por: sesion?.email || '', estado: r.estado,
    lineas: lineas.map(l => ({
      producto: l.producto, pedida: l.pedida, recibida: l.recibida, estado: l.estado,
      ...(l.precio ? { precio: l.precio } : {}),
      ...(l.precioAlbaran ? { precioAlbaran: l.precioAlbaran } : {}),
      ...(l.origenLinea ? { origenLinea: l.origenLinea } : {}),
      ...(l.lote ? { lote: l.lote } : {}),
      ...(l.caducidad ? { caducidad: l.caducidad } : {}),
      ...(l.importeAlbaran !== null && l.importeAlbaran !== undefined ? { importeAlbaran: l.importeAlbaran } : {}),
      ...(l.incidencia ? { incidencia: l.incidencia } : {}),
      ...(l.importeApuntado !== null && l.importeApuntado !== undefined ? { importeApuntado: l.importeApuntado } : {}),
      ...(l.recepcionadoEl ? { recepcionadoEl: l.recepcionadoEl } : {}),
    })),
    notas: $('#recNotas').value.trim().slice(0, 1000),
    ...(recForm.paquete ? {
      origen: 'paquete',
      ...(recForm.paquete.paqueteId ? { paqueteId: recForm.paquete.paqueteId } : {}),
      ...(recForm.paquete.numeroAlbaran ? { numeroAlbaran: recForm.paquete.numeroAlbaran } : {}),
      ...(recForm.paquete.fechaAlbaran ? { fechaAlbaran: recForm.paquete.fechaAlbaran } : {}),
      ...(recForm.paquete.proveedorPaquete ? { proveedorPaquete: recForm.paquete.proveedorPaquete } : {}),
      ...(recForm.paquete.totalBase !== null ? { totalBase: recForm.paquete.totalBase } : {}),
      ...(recForm.paquete.iva !== null ? { iva: recForm.paquete.iva } : {}),
      ...(recForm.paquete.total !== null ? { total: recForm.paquete.total } : {}),
    } : {}),
  };
  const datos = { recepcion, ...selloEdicion() };
  const borrarCampos = [];
  const importeTxt = $('#recImporte').value.trim();
  if (importeTxt) {
    const importe = numES(importeTxt.replace(/€.*$/, ''));
    if (importe === null || importe < 0) {
      $('#recEstado').textContent = 'El importe apuntado no es un número válido.';
      return;
    }
    datos.importeApuntadoTotal = Math.round(importe * 100) / 100;
  } else if ('importeApuntadoTotal' in recForm.raw) {
    borrarCampos.push('importeApuntadoTotal');
  }
  const btn = $('#recGuardar');
  btn.disabled = true;
  try {
    await escribirFirestore('pedidos', recForm.raw.id, datos, borrarCampos);
    $('#recepcionDialogo').close();
    await recargar(r.estado === 'completo'
      ? `Recepción de ${recForm.raw.prov} guardada: completo.`
      : `Recepción de ${recForm.raw.prov} guardada con incidencias.`);
  } catch (err) {
    $('#recEstado').textContent = 'No se pudo guardar la recepción: ' + err.message;
  } finally {
    btn.disabled = false;
  }
}

function mensajeReclamoActual() {
  const prov = proveedorPorId(recForm.raw.provId);
  return mensajeReclamacion({
    prov: recForm.raw.prov, contacto: prov?.contact,
    centro: nombreCentro(recForm.raw.centro),
    fecha: recForm.raw.entrega || '', lineas: recLineasFinales(),
  });
}

async function albaranDesdeFoto(file) {
  if (!recForm || !file || !puedeEditar()) return;
  if (!esArchivoFotoOPdf(file.name, file.type)) {
    $('#recEstado').textContent = 'Elige una foto o un PDF del albarán.';
    return;
  }
  $('#recEstado').textContent = 'Leyendo el albarán…';
  try {
    // Foto: una imagen. PDF: una imagen por página, leídas en orden y
    // cotejadas sobre las mismas líneas (una lectura IA por página).
    const imagenes = await imagenesDesdeArchivo(file, 2000);
    recForm.paquete = null;
    for (const l of recForm.lineas) {
      delete l.origenLinea; delete l.lote; delete l.caducidad;
      delete l.importeAlbaran; delete l.preciosVarios;
    }
    let casadas = 0;
    const extras = [];
    const fallos = [];
    for (let p = 0; p < imagenes.length; p++) {
      if (imagenes.length > 1) {
        $('#recEstado').textContent = `Leyendo el albarán… página ${p + 1} de ${imagenes.length}.`;
      }
      let r;
      try {
        r = await llamarLector('/albaran', {
          imagen: imagenes[p], tipo: 'image/jpeg',
          lineas: recForm.lineas.map(l => ({ producto: l.producto, cantidad: l.pedida })),
        });
      } catch (e) {
        fallos.push(`Página ${p + 1}: ${e.message || 'no se pudo leer.'}`);
        continue;
      }
      for (const l of r.lineas || []) {
        let i = (Number.isInteger(l.indice) && recForm.lineas[l.indice]) ? l.indice : -1;
        if (i < 0) {
          const n = norm(l.producto);
          i = recForm.lineas.findIndex(x => {
            const m = norm(x.producto);
            return m && (m.includes(n) || n.includes(m));
          });
        }
        if (i >= 0) {
          if (l.cantidad) recForm.lineas[i].recibida = l.cantidad;
          if (l.precio) recForm.lineas[i].precioAlbaran = l.precio;
          recForm.lineas[i].leida = true;
          casadas++;
        } else extras.push(l);
      }
    }
    if (fallos.length === imagenes.length) throw new Error(fallos.join(' '));
    for (const l of extras) {
      recForm.lineas.push({
        producto: l.producto, pedida: '', precio: '', recibida: l.cantidad || '',
        manual: 'sobra', precioAlbaran: l.precio || '', leida: true,
      });
    }
    pintarRecepcion();
    $('#recEstado').textContent = `Albarán leído: ${casadas} línea(s) casadas con el pedido`
      + (extras.length ? ` y ${extras.length} no pedida(s), añadidas al final como sobra` : '')
      + '. Revisa cantidades y precios antes de guardar: no se ha guardado nada todavía.'
      + (fallos.length ? ` No se pudo leer: ${fallos.join(' ')}` : '');
  } catch (err) {
    $('#recEstado').textContent = err.message + ' Puedes comprobar la recepción a mano.';
  }
}

async function paqueteDesdeArchivo(file) {
  if (!recForm || !file || !puedeEditar()) return;
  try {
    if (file.size > 1024 * 1024) throw new Error('El archivo del paquete es demasiado grande (máx. 1 MB).');
    let datos;
    try { datos = JSON.parse(await file.text()); }
    catch { throw new Error('El archivo no es un JSON válido.'); }
    const paquete = validarPaqueteRecepcion(datos);
    const r = cotejarPaqueteRecepcion(recForm.raw, paquete);
    recForm.lineas = r.lineas;
    recForm.paquete = r.meta;
    pintarRecepcion();
    const cab = `Paquete cotejado${r.meta.numeroAlbaran ? ` (albarán ${r.meta.numeroAlbaran})` : ''}: `
      + `${r.casadas} línea(s) casadas con el pedido`
      + (r.extras ? ` y ${r.extras} no pedida(s), añadidas al final como sobra` : '')
      + '. Revisa cantidades y precios antes de guardar: no se ha guardado nada todavía.';
    $('#recEstado').textContent = r.avisos.length ? `${cab} Avisos: ${r.avisos.join(' ')}` : cab;
  } catch (err) {
    $('#recEstado').textContent = err.message
      + ' Puedes comprobar la recepción a mano o con la foto o el PDF del albarán.';
  }
}

// ---- Pedido desde foto o PDF de la hoja de compra ----
let hojaForm = null; // { grupos:[{ prov, nombre, lineas:[{q,n,nota,on}], entrega, savedId, via }] }
function buscarProveedor(nombre) {
  return buscarProveedorNombre(nombre, proveedores());
}
function productoDeFicha(prov, nombre) {
  const ps = prov?.productos || [];
  const t = norm(nombre).split(' ').filter(w => w.length >= 3);
  if (!t.length) return -1;
  let best = -1, bl = 1e9;
  ps.forEach((p, i) => {
    const pn = norm(p.n);
    if (t.every(w => pn.includes(w)) && pn.length < bl) { best = i; bl = pn.length; }
  });
  return best;
}
function datosGrupoHoja(g) {
  const lineas = [], extra = [];
  for (const l of g.lineas.filter(x => x.on && (x.q.trim() || x.n.trim()))) {
    const i = g.prov ? productoDeFicha(g.prov, l.n) : -1;
    if (i >= 0 && l.q.trim()) {
      const p = g.prov.productos[i];
      const imp = datosPedido([p], { 0: l.q }, '').lineas[0]?.imp ?? null;
      lineas.push({
        n: p.n, f: p.f || '', q: l.q.trim(), p: p.p || '', imp,
        ...(l.nota ? { nota: l.nota } : {}),
      });
    } else {
      extra.push([l.q.trim(), l.n.trim()].filter(Boolean).join(' ')
        + (l.nota ? ` (${l.nota})` : ''));
    }
  }
  const total = Math.round(lineas.reduce((s, l) => s + (l.imp || 0), 0) * 100) / 100;
  return {
    lineas, extra, total,
    sinPrecio: lineas.filter(l => l.imp === null).length + extra.length,
  };
}
function pintarHoja() {
  const etiquetaCentro = $('#hojaCentro').closest('label');
  if (etiquetaCentro) {
    etiquetaCentro.style.display = hojaForm?.grupos?.some(g => g.centro) ? 'none' : '';
  }
  if (!hojaForm?.grupos.length) {
    $('#hojaGrupos').innerHTML = '';
    return;
  }
  const ops = proveedores();
  $('#hojaGrupos').innerHTML = hojaForm.grupos.map((g, gi) => {
    const v = datosGrupoHoja(g);
    const wa = g.prov ? waNumero(g.prov.phone) : '';
    return `<section class="grupoHoja" data-g="${gi}">
      <h3>${esc(g.prov ? g.prov.title : g.nombre || 'Sin proveedor')}</h3>
      <p class="meta">${esc(g.prov
        ? [(g.prov.dias || []).length ? `Reparte ${g.prov.dias.join(' ')}` : '',
          g.prov.horaLimite ? `pedir antes de ${g.prov.horaLimite}` : '',
          g.prov.minimo ? `mínimo ${g.prov.minimo}` : '',
          wa ? '' : 'sin móvil para WhatsApp'].filter(Boolean).join(' · ')
        : 'No tiene ficha: elige el proveedor o copia el pedido')}</p>
      <label>Proveedor<select data-prov>
        <option value="">${g.prov ? 'Cambiar proveedor…' : 'Elegir proveedor…'}</option>
        ${ops.map(o => `<option value="${esc(o.id)}" ${g.prov && g.prov.id === o.id ? 'selected' : ''}>${esc(o.title)}</option>`).join('')}
      </select></label>
      ${g.lineas.map((l, li) => `<div class="recFila" data-l="${li}">
        <label><input type="checkbox" data-on ${l.on ? 'checked' : ''} style="width:auto"> Pedir</label>
        <input data-q type="text" inputmode="text" value="${esc(l.q)}" placeholder="Ej. 1 caja" aria-label="Cantidad">
        <input data-n value="${esc(l.n)}" aria-label="Producto">
        <span class="meta">${esc(l.nota || '')}</span>
      </div>`).join('')}
      ${g.centro ? `<label>Centro<select data-centro-grupo>${opcionesCentro(false)}</select></label>` : ''}
      <label>Entrega<input data-entrega value="${esc(g.entrega)}" placeholder="Ej. jueves 12/11"></label>
      <p class="meta">${v.total ? `Estimado ${eur(v.total)}${v.sinPrecio ? ` + ${v.sinPrecio} sin precio` : ''}` : ''}</p>
      <div class="fila filaWrap">
        <button type="button" data-hoja-act="copiar" ${g.guardando ? 'disabled' : ''}>Copiar</button>
        ${g.prov?.email ? `<button type="button" data-hoja-act="mail" ${g.guardando ? 'disabled' : ''}>Correo</button>` : ''}
        ${g.prov ? `<button type="button" data-hoja-act="preparado" ${g.guardando ? 'disabled' : ''}>Dejar preparado</button>` : ''}
        ${wa ? `<button type="button" class="primario" data-hoja-act="wa" ${g.guardando ? 'disabled' : ''}>WhatsApp</button>` : ''}
      </div>
      <p class="meta">${g.via ? '✓ ' + esc({ wa: 'Enviado por WhatsApp', mail: 'Abierto en el correo', copiar: 'Copiado', preparado: 'Guardado preparado, listo para enviar' }[g.via] || '') : ''}</p>
    </section>`;
  }).join('');
  $('#hojaGrupos').querySelectorAll('.grupoHoja').forEach(card => {
    const g = hojaForm.grupos[+card.dataset.g];
    card.querySelectorAll('[data-l]').forEach(row => {
      const l = g.lineas[+row.dataset.l];
      row.querySelector('[data-on]').addEventListener('change', e => { l.on = e.target.checked; pintarHoja(); });
      row.querySelector('[data-q]').addEventListener('input', e => { l.q = e.target.value; });
      row.querySelector('[data-n]').addEventListener('input', e => { l.n = e.target.value; });
    });
    card.querySelector('[data-entrega]').addEventListener('input', e => { g.entrega = e.target.value; });
    const selCentro = card.querySelector('[data-centro-grupo]');
    if (selCentro) {
      selCentro.value = g.centro;
      if (![...selCentro.options].some(o => o.value === selCentro.value)) selCentro.selectedIndex = 0;
      g.centro = selCentro.value;
      selCentro.addEventListener('change', () => { g.centro = selCentro.value; });
    }
    card.querySelector('[data-prov]').addEventListener('change', e => {
      const prov = proveedorPorId(e.target.value);
      if (!prov) return;
      const otro = hojaForm.grupos.find(x => x !== g && x.prov?.id === prov.id);
      if (otro) {
        otro.lineas.push(...g.lineas);
        hojaForm.grupos.splice(hojaForm.grupos.indexOf(g), 1);
      } else {
        g.prov = prov;
        g.nombre = prov.title;
        g.entrega = proximaEntrega(prov.dias);
        g.via = '';
        g.savedId = null;
      }
      pintarHoja();
    });
    card.querySelectorAll('[data-hoja-act]').forEach(b =>
      b.addEventListener('click', () => accionGrupoHoja(g, b.dataset.hojaAct)));
  });
}
async function accionGrupoHoja(g, via) {
  if (g.guardando) return;
  const centro = g.centro || $('#hojaCentro').value;
  if (!centroPermitidoPermiso(permiso, centro)) {
    $('#hojaEstado').textContent = 'Tu cuenta no puede hacer pedidos de ese centro.';
    return;
  }
  const v = datosGrupoHoja(g);
  if (!v.lineas.length && !v.extra.length) return;
  const texto = textoPedido({
    contacto: g.prov?.contact, centroNombre: nombreCentro(centro),
    entrega: g.entrega, lineas: v.lineas, extra: v.extra,
  });
  const ventana = via === 'wa' ? window.open('', '_blank', 'noopener') : null;
  g.guardando = true;
  pintarHoja();
  if (g.prov) {
    const datos = {
      provId: g.prov.id, prov: g.prov.title, centro,
      entrega: g.entrega.trim(), entregaISO: entregaISO(g.entrega),
      lineas: v.lineas, extra: v.extra, total: v.total, sinPrecio: v.sinPrecio,
      via: via === 'preparado' ? '' : via,
      estado: via === 'preparado' ? 'preparado' : 'enviado',
      origen: 'hoja', por: sesion?.email || '',
    };
    try {
      if (g.savedId) {
        await escribirFirestore('pedidos', g.savedId, { ...datos, ...selloEdicion() });
      } else {
        g.savedId = nuevoId();
        await escribirFirestore('pedidos', g.savedId, { ...datos, ...selloCreacion() });
      }
    } catch (err) {
      g.guardando = false;
      if (ventana) ventana.close();
      $('#hojaEstado').textContent = 'No se pudo guardar el pedido: ' + err.message;
      pintarHoja();
      return;
    }
    // Pedido guardado: tachar en la lista las líneas que venían de ella.
    const { marcadas, fallos } = await marcarLineasCompraPedido(g);
    if (fallos) {
      $('#hojaEstado').textContent =
        `Pedido guardado, pero ${fallos} línea(s) no se pudieron tachar en la lista. Vuelve a pulsar el mismo botón: no se duplica el pedido y se reintenta el tachado.`;
    } else if (marcadas) {
      $('#hojaEstado').textContent =
        `Pedido guardado y ${marcadas} línea(s) tachadas en la lista de la compra.`;
    }
  } else if (g.lineas.some(l => l.compraId)) {
    $('#hojaEstado').textContent =
      'Sin ficha de proveedor solo se copia el texto: no se guarda pedido ni se tachan las líneas de la lista.';
  }
  g.guardando = false;
  if (via === 'wa' && g.prov) {
    const url = `https://wa.me/${waNumero(g.prov.phone)}?text=${encodeURIComponent(marcarCentroWa(texto, nombreCentro(centro)))}`;
    if (ventana) ventana.location.href = url;
    else window.open(url, '_blank', 'noopener');
  } else if (via === 'mail' && g.prov) {
    const asunto = `Pedido ${nombreCentro(centro)}${g.entrega.trim() ? ' · ' + g.entrega.trim() : ''}`;
    window.location.href = `mailto:${encodeURIComponent(g.prov.email)}?subject=${encodeURIComponent(asunto)}&body=${encodeURIComponent(texto)}`;
  } else if (via === 'copiar') {
    try { await navigator.clipboard.writeText(marcarCentroWa(texto, nombreCentro(centro))); } catch { /* queda en pantalla */ }
  }
  g.via = via;
  pintarHoja();
  cargarBiblioteca().then(pintar).catch(() => {});
}
async function hojaDesdeFoto(file) {
  if (!file) return;
  if (!esArchivoFotoOPdf(file.name, file.type)) {
    $('#hojaEstado').textContent = 'Elige una foto o un PDF de la hoja.';
    return;
  }
  $('#hojaEstado').textContent = 'Leyendo la hoja…';
  $('#hojaGrupos').innerHTML = '';
  try {
    // Foto: una imagen. PDF: una imagen por página, leídas en orden y
    // agrupadas juntas por proveedor (una lectura IA por página).
    const imagenes = await imagenesDesdeArchivo(file, 1600);
    const lineasLeidas = [];
    const fallos = [];
    let centroLeido = '';
    for (let p = 0; p < imagenes.length; p++) {
      if (imagenes.length > 1) {
        $('#hojaEstado').textContent = `Leyendo la hoja… página ${p + 1} de ${imagenes.length}.`;
      }
      try {
        const r = await llamarLector('/compra', {
          imagen: imagenes[p], tipo: 'image/jpeg',
          proveedores: proveedores().map(d => d.title).slice(0, 200),
        });
        lineasLeidas.push(...(r.lineas || []));
        if (!centroLeido && r.centro) centroLeido = r.centro;
      } catch (e) {
        fallos.push(`Página ${p + 1}: ${e.message || 'no se pudo leer.'}`);
      }
    }
    if (fallos.length === imagenes.length) throw new Error(fallos.join(' '));
    const grupos = new Map();
    for (const l of lineasLeidas) {
      const prov = buscarProveedor(l.proveedor || '');
      const k = prov ? prov.id : l.proveedor ? '?' + norm(l.proveedor) : '';
      if (!grupos.has(k)) {
        grupos.set(k, {
          prov, nombre: prov ? prov.title : (l.proveedor || ''),
          lineas: [], entrega: prov ? proximaEntrega(prov.dias) : '',
          savedId: null, via: '',
        });
      }
      grupos.get(k).lineas.push({
        q: l.cantidad || '', n: l.producto || '', nota: l.notas || '',
        on: !l.marcada,
      });
    }
    hojaForm = {
      grupos: [...grupos.values()].sort((a, b) =>
        (a.prov ? 0 : a.nombre ? 1 : 2) - (b.prov ? 0 : b.nombre ? 1 : 2)
        || String(a.nombre).localeCompare(String(b.nombre), 'es')),
    };
    if (centroLeido && [...$('#hojaCentro').options].some(o => o.value === centroLeido)) {
      $('#hojaCentro').value = centroLeido;
    }
    $('#hojaEstado').textContent = (hojaForm.grupos.length
      ? 'Hoja leída. Revisa cada pedido antes de enviarlo: no se ha guardado nada todavía.'
      : 'No se ha encontrado ninguna línea en la hoja.')
      + (fallos.length ? ` No se pudo leer: ${fallos.join(' ')}` : '');
    pintarHoja();
  } catch (err) {
    $('#hojaEstado').textContent = err.message;
  }
}


// ---- Tanda 3: lista de la compra compartida ----
// Misma colección `compra` y mismo formato que la clásica
// { t, c, hecho, por, createdAt, hechoAt? }: lo apuntado aquí se ve en la
// clásica y al revés, sin migración. Platario lee por REST (sin el SDK en
// tiempo real de la clásica), así que la pestaña se refresca sola cada
// 15 segundos y con el botón «Actualizar»; no es instantáneo como allí.
const centroFiltroCompra = () => $('#centro').value;
const compraDelCentro = () => compra.filter(it => compraVisibleCentro(it, centroFiltroCompra()));
const pendientesCompraCentro = () => compraDelCentro().filter(it => !it.hecho);
const centroCompraDefecto = () => {
  const f = centroFiltroCompra();
  if (f !== 'todos' && centroPermitidoPermiso(permiso, f)) return f;
  if (centroPermitidoPermiso(permiso, 'ambos')) return 'ambos';
  return CENTROS_APP.find(c => centroPermitidoPermiso(permiso, c.id))?.id || 'guadiana';
};

async function cargarCompraSolo() {
  const token = await tokenBiblioteca();
  if (!token) return;
  try {
    compra = prepararCompra(await leerColeccionFirestore(
      'compra', 'c', token, centrosRestringidos(permiso), true,
    )).filter(it => centroPermitidoPermiso(permiso, it.c || ''));
  } catch (err) {
    if (err.message !== 'renovar') throw err;
    const token2 = await tokenBiblioteca();
    compra = prepararCompra(await leerColeccionFirestore(
      'compra', 'c', token2, centrosRestringidos(permiso), false,
    )).filter(it => centroPermitidoPermiso(permiso, it.c || ''));
  }
  compraCargada = true;
}

function filaCompraHtml(it, editable) {
  if (editandoCompraId === it.id) {
    return `<div class="compraEditar" data-id="${esc(it.id)}">
      <input id="compraEditTexto" maxlength="200" value="${esc(compraEditBorrador.t)}" aria-label="Texto de la línea">
      <select id="compraEditCentro" aria-label="Centro">${opcionesCentro(true)}${['guadiana', 'hotel2', 'ambos'].includes(it.c) ? '' : `<option value="${esc(it.c)}">${esc(nombreCentro(it.c))}</option>`}</select>
      <button type="button" class="primario" data-compra="guardar-edicion" data-id="${esc(it.id)}">Guardar</button>
      <button type="button" data-compra="cancelar-edicion">Cancelar</button>
    </div>`;
  }
  const meta = [nombreCentro(it.c), it.por ? it.por.split('@')[0] : ''].filter(Boolean).join(' · ');
  return `<div class="compraFila ${it.hecho ? 'hecho' : ''}" data-id="${esc(it.id)}">
    <button type="button" class="ck" data-compra="alternar" data-id="${esc(it.id)}"
      title="${it.hecho ? 'Volver a pendiente' : 'Tachar como comprado'}"
      aria-label="${it.hecho ? 'Volver a pendiente' : 'Tachar como comprado'}" ${editable ? '' : 'disabled'}>${it.hecho ? '✓' : ''}</button>
    <span class="tx">${esc(it.t)}<small>${esc(meta)}</small></span>
    ${editable ? `<button type="button" class="mini" data-compra="editar" data-id="${esc(it.id)}">Editar</button>
    <button type="button" class="mini" data-compra="borrar" data-id="${esc(it.id)}" title="Quitar de la lista" aria-label="Quitar">✕</button>` : '<span></span><span></span>'}
  </div>`;
}

function gruposCompraHtml(items, editable) {
  const orden = ['guadiana', 'hotel2', 'ambos'];
  const claves = [...orden.filter(c => items.some(it => it.c === c)),
    ...[...new Set(items.map(it => it.c))].filter(c => !orden.includes(c))];
  return claves.map(c => `<h3 class="compraGrupo">${esc(nombreCentro(c))}</h3>`
    + items.filter(it => it.c === c).map(it => filaCompraHtml(it, editable)).join('')).join('');
}

function pintarListaCompra() {
  if (!sesion?.refreshToken) {
    $('#lista').innerHTML = `<div class="vacio"><b>Lista de la compra</b>
      <p>Entra en Biblioteca para ver y apuntar lo que falta en cada hotel. Es la misma lista que la de la Biblioteca clásica.</p>
      <button class="primario" data-accion="entrar">Entrar en Biblioteca</button></div>`;
    return;
  }
  const editable = puedeEditar();
  const delCentro = compraDelCentro();
  const q = norm($('#buscar').value);
  const visibles = q
    ? delCentro.filter(it => norm(`${it.t} ${it.por} ${nombreCentro(it.c)}`).includes(q))
    : delCentro;
  const pend = visibles.filter(it => !it.hecho);
  const hechos = visibles.filter(it => it.hecho)
    .sort((a, b) => String(b.hechoAt || '').localeCompare(String(a.hechoAt || '')));
  const pendCentro = pendientesCompraCentro().length;
  const hechosCentro = delCentro.filter(it => it.hecho).length;
  $('#lista').innerHTML = `<section class="compraPanel">
    <div class="compraCab"><h2>Lista de la compra</h2>
      <button type="button" data-compra="actualizar">Actualizar</button></div>
    <p class="meta">${compraCargada
      ? `${pendCentro} por comprar${centroFiltroCompra() === 'todos' ? ' entre los dos hoteles' : ' en ' + nombreCentro(centroFiltroCompra())}. Se actualiza sola cada 15 segundos en esta pestaña (la clásica es al instante).`
      : 'Leyendo la lista…'}</p>
    ${editable ? `<form class="compraAdd" id="compraAddForm">
        <input id="compraNuevo" maxlength="200" placeholder="Añadir… (ej. 2 kg de cebolla)" value="${esc(compraBorrador.t)}" enterkeyhint="done">
        <select id="compraCentro" aria-label="Centro">${opcionesCentro(true)}</select>
        <button class="primario" type="submit">Añadir</button>
      </form>`
      : '<p class="meta">Tu cuenta es de solo lectura: puedes ver y enviar la lista, no cambiarla.</p>'}
    <div class="compraAcciones">
      <button type="button" data-compra="enviar" ${pendCentro ? '' : 'disabled'}>Enviar la lista</button>
      <button type="button" data-compra="copiar" ${pendCentro ? '' : 'disabled'}>Copiar lista</button>
      <button type="button" data-compra="hoja" title="Plantilla en blanco para rellenar a mano">Hoja para imprimir</button>
      ${editable ? `<button type="button" class="primario" data-compra="a-pedidos" ${pendCentro ? '' : 'disabled'}>Pasar a pedidos (${pendCentro})</button>
      <button type="button" data-compra="foto">Foto o PDF de hoja</button>
      ${hechosCentro ? `<button type="button" data-compra="limpiar">Quitar lo tachado (${hechosCentro})</button>` : ''}` : ''}
    </div>
    ${pend.length ? gruposCompraHtml(pend, editable)
      : `<p class="meta">${q ? 'Nada pendiente con esa búsqueda.' : 'No falta nada. Escribe arriba lo que haya que comprar.'}</p>`}
    ${hechos.length ? `<h3 class="compraGrupo">Comprado (${hechos.length})</h3>${gruposCompraHtml(hechos, editable)}` : ''}
  </section>`;
  const sel = $('#compraCentro');
  if (sel) {
    sel.value = compraBorrador.c || centroCompraDefecto();
    if (![...sel.options].some(o => o.value === sel.value)) sel.selectedIndex = 0;
    compraBorrador.c = sel.value;
    sel.addEventListener('change', () => { compraBorrador.c = sel.value; });
  }
  const inp = $('#compraNuevo');
  if (inp) inp.addEventListener('input', () => { compraBorrador.t = inp.value; });
  $('#compraAddForm')?.addEventListener('submit', e => { e.preventDefault(); anadirCompra(); });
  const editSel = $('#compraEditCentro');
  if (editSel) {
    editSel.value = compraEditBorrador.c;
    if (![...editSel.options].some(o => o.value === editSel.value)) editSel.selectedIndex = 0;
    compraEditBorrador.c = editSel.value;
    editSel.addEventListener('change', () => { compraEditBorrador.c = editSel.value; });
    $('#compraEditTexto').addEventListener('input', e => { compraEditBorrador.t = e.target.value; });
    $('#compraEditTexto').focus();
  }
  $('#lista').querySelectorAll('[data-compra]').forEach(b =>
    b.addEventListener('click', () => accionCompra(b.dataset.compra, b.dataset.id)));
}

// Hoja en blanco para apuntar a mano en cocina, como el botón
// «Hoja para imprimir» de la Biblioteca clásica.
function imprimirHojaLista() {
  const c = centroFiltroCompra();
  const pend = pendientesCompraCentro();
  const conPend = pend.length && confirm(`Hay ${pend.length} cosas en la lista. ¿Imprimirlas ya escritas en la hoja?\n\n(Cancelar = hoja totalmente en blanco)`);
  const FILAS = 31;
  const escritas = conPend ? pend.slice(0, FILAS) : [];
  const filas = Array.from({ length: FILAS }, (_, i) => {
    const it = escritas[i];
    return `<tr><td class="n">${i + 1}</td><td class="ok"><span></span></td><td>${it ? esc(it.t) : ''}</td><td></td><td></td></tr>`;
  }).join('');
  const centro = c === 'todos'
    ? `<div><b>Centro</b> ☐ Guadiana &nbsp; ☐ Cumbria</div>`
    : `<div><b>Centro</b> ${esc(nombreCentro(c))}</div>`;
  $('#printArea').innerHTML = `<h1>Lista de la compra</h1>
    <div class="lh-datos">${centro}<div><b>Fecha</b><span></span></div><div><b>Apuntado por</b><span></span></div></div>
    <table class="lh-tab"><thead><tr><th></th><th>✓</th><th style="width:52%">Producto</th><th style="width:15%">Cantidad</th><th>Notas / proveedor</th></tr></thead>
    <tbody>${filas}</tbody></table>
    <div class="lh-pie"><span>Marca ✓ al comprarlo. Para pasarla a la app: Lista de la compra › «Foto o PDF de hoja».</span><span>Pasado a la app: ☐</span></div>`;
  window.print();
}

async function refrescarCompraConError(err, que) {
  estado(`No se pudo ${que}: ${err.message}. Se recarga la lista para ver cómo quedó.`);
  await cargarCompraSolo().catch(() => {});
  pintar();
}

async function anadirCompra() {
  if (!exigirSesionEdicion('apuntar en la lista')) return;
  const t = compraBorrador.t.trim().slice(0, 200);
  const c = compraBorrador.c || centroCompraDefecto();
  if (!t) { $('#compraNuevo')?.focus(); return; }
  if (!centroPermitidoPermiso(permiso, c)) { estado('Tu cuenta no puede apuntar en ese centro.'); return; }
  const id = nuevoId();
  const datos = { t, c, hecho: false, por: sesion?.email || '', createdAt: new Date() };
  try {
    await escribirFirestore('compra', id, datos);
    compra = prepararCompra([...compra, { ...datos, id, createdAt: datos.createdAt.toISOString() }]);
    compraBorrador.t = '';
    pintar();
    $('#compraNuevo')?.focus();
    estado(`Apuntado en ${nombreCentro(c)}: ${t}. Ya se ve en la Biblioteca clásica.`);
  } catch (err) { refrescarCompraConError(err, 'apuntar'); }
}

async function accionCompra(accion, id) {
  const it = compra.find(x => x.id === id);
  if (accion === 'actualizar') {
    estado('Actualizando la lista…');
    try {
      await cargarCompraSolo();
      pintar();
      estado(`Lista actualizada: ${pendientesCompraCentro().length} por comprar.`);
    } catch (err) { estado('No se pudo actualizar la lista: ' + err.message); }
    return;
  }
  if (accion === 'enviar') return enviarListaCompra();
  if (accion === 'copiar') return copiarListaCompra();
  if (accion === 'hoja') return imprimirHojaLista();
  if (accion === 'a-pedidos') return abrirConversionCompra();
  if (accion === 'foto') return abrirFotoCompra();
  if (!exigirSesionEdicion('cambiar la lista')) return;
  try {
    if (accion === 'alternar' && it) {
      if (it.hecho) await escribirFirestore('compra', id, { hecho: false }, ['hechoAt']);
      else await escribirFirestore('compra', id, { hecho: true, hechoAt: new Date() });
      compra = compra.map(x => x.id === id
        ? { ...x, hecho: !it.hecho, hechoAt: it.hecho ? '' : new Date().toISOString() } : x);
      pintar();
    } else if (accion === 'editar' && it) {
      editandoCompraId = id;
      compraEditBorrador = { t: it.t, c: it.c };
      pintar();
    } else if (accion === 'cancelar-edicion') {
      editandoCompraId = null;
      pintar();
    } else if (accion === 'guardar-edicion' && it) {
      const t = compraEditBorrador.t.trim().slice(0, 200);
      const c = compraEditBorrador.c;
      if (!t) { estado('La línea no puede quedar vacía.'); return; }
      if (!centroPermitidoPermiso(permiso, c)) { estado('Tu cuenta no puede mover la línea a ese centro.'); return; }
      await escribirFirestore('compra', id, { t, c });
      compra = compra.map(x => x.id === id ? { ...x, t, c } : x);
      editandoCompraId = null;
      pintar();
      estado('Línea guardada; se ve igual en la Biblioteca clásica.');
    } else if (accion === 'borrar' && it) {
      await borrarFirestore('compra', id);
      compra = compra.filter(x => x.id !== id);
      if (editandoCompraId === id) editandoCompraId = null;
      pintar();
      estado(`Quitado de la lista: ${it.t}`);
    } else if (accion === 'limpiar') {
      const hechos = compraDelCentro().filter(x => x.hecho);
      if (!hechos.length) return;
      if (!confirm(`¿Quitar de la lista las ${hechos.length} cosas ya compradas?`)) return;
      for (const h of hechos) await borrarFirestore('compra', h.id);
      const ids = new Set(hechos.map(h => h.id));
      compra = compra.filter(x => !ids.has(x.id));
      pintar();
      estado('Lo tachado se ha quitado de la lista.');
    }
  } catch (err) { refrescarCompraConError(err, 'guardar el cambio'); }
}

async function copiarListaCompra() {
  const txt = textoListaCompraWa(pendientesCompraCentro(), CENTROS_COMPRA);
  try {
    await navigator.clipboard.writeText(txt);
    estado('Lista copiada con el hotel destacado: pégala en WhatsApp o en el correo.');
  } catch { estado(txt); }
}

async function enviarListaCompra() {
  const txt = textoListaCompraWa(pendientesCompraCentro(), CENTROS_COMPRA);
  try {
    const share = window.Capacitor?.Plugins?.Share;
    if (share) { await share.share({ title: 'Lista de la compra', text: txt, dialogTitle: 'Enviar la lista' }); return; }
    if (/Android|iPhone|iPad/.test(navigator.userAgent) && navigator.share) {
      await navigator.share({ title: 'Lista de la compra', text: txt });
      return;
    }
  } catch (e) {
    if (e && (e.name === 'AbortError' || /cancel/i.test(String(e.message)))) return;
  }
  copiarListaCompra();
}

// ---- De la lista a pedidos por proveedor ----
let conversionForm = null; // { lineas: [{ compraId, t, c, destino, provId, on }] }

function abrirConversionCompra() {
  if (!exigirSesionEdicion('pasar la lista a pedidos')) return;
  const destinoDefecto = centroFiltroCompra() !== 'todos'
    ? centroFiltroCompra()
    : CENTROS_APP.find(c => centroPermitidoPermiso(permiso, c.id))?.id || 'guadiana';
  conversionForm = {
    lineas: lineasCompraParaPedidos(pendientesCompraCentro(), proveedores())
      .map(l => ({ ...l, destino: l.centro || destinoDefecto })),
  };
  $('#compraPedidosEstado').textContent = '';
  pintarConversionCompra();
  $('#compraPedidosDialogo').showModal();
}

function pintarConversionCompra() {
  const ops = proveedores();
  $('#compraPedidosLineas').innerHTML = conversionForm.lineas.map((l, i) => `
    <div class="fotoFila ${l.on ? '' : 'off'}" data-i="${i}">
      <input type="checkbox" data-on ${l.on ? 'checked' : ''} style="width:auto" aria-label="Pasar a pedido">
      <span><input data-t value="${esc(l.t)}" maxlength="200" aria-label="Producto">
        <span class="meta">${esc(nombreCentro(l.c))}${l.provNombre ? ' · proveedor detectado: ' + esc(l.provNombre) : ''}</span></span>
      <span>
        <select data-prov aria-label="Proveedor">
          <option value="">Sin proveedor</option>
          ${ops.map(o => `<option value="${esc(o.id)}" ${l.provId === o.id ? 'selected' : ''}>${esc(o.title)}</option>`).join('')}
        </select>
        ${l.centro ? '' : `<select data-destino aria-label="Hotel del pedido">${opcionesCentro(false)}</select>`}
      </span>
    </div>`).join('')
    || '<p class="meta">No hay nada pendiente en este centro.</p>';
  $('#compraPedidosLineas').querySelectorAll('.fotoFila').forEach(row => {
    const l = conversionForm.lineas[+row.dataset.i];
    row.querySelector('[data-on]').addEventListener('change', e => {
      l.on = e.target.checked;
      row.classList.toggle('off', !l.on);
    });
    row.querySelector('[data-t]').addEventListener('input', e => { l.t = e.target.value; });
    row.querySelector('[data-prov]').addEventListener('change', e => { l.provId = e.target.value; });
    const destino = row.querySelector('[data-destino]');
    if (destino) {
      destino.value = l.destino;
      if (![...destino.options].some(o => o.value === destino.value)) destino.selectedIndex = 0;
      l.destino = destino.value;
      destino.addEventListener('change', () => { l.destino = destino.value; });
    }
  });
}

function abrirPedidosAgrupados(grupos, aviso) {
  hojaForm = { grupos };
  $('#hojaTitulo').textContent = 'Pedidos por proveedor';
  $('#hojaFoto').closest('label').style.display = 'none';
  $('#hojaFoto').value = '';
  $('#hojaCentro').innerHTML = opcionesCentro(false);
  $('#hojaCentro').value = grupos[0]?.centro || 'guadiana';
  if (![...$('#hojaCentro').options].some(o => o.value === $('#hojaCentro').value)) {
    $('#hojaCentro').selectedIndex = 0;
  }
  $('#hojaEstado').textContent = aviso;
  pintarHoja();
  $('#hojaDialogo').showModal();
}

function prepararPedidosDesdeCompra() {
  const revisadas = conversionForm.lineas
    .filter(l => l.on && l.t.trim())
    .map(l => {
      const { q, n } = separarCantidadCompra(l.t.trim());
      const prov = proveedorPorId(l.provId);
      return {
        compraId: l.compraId, q, n, nota: '', on: true,
        provId: l.provId, provNombre: prov ? prov.title : '',
        centro: l.centro || l.destino,
      };
    });
  if (!revisadas.length) {
    $('#compraPedidosEstado').textContent = 'Marca al menos una línea para preparar pedidos.';
    return;
  }
  const grupos = agruparLineasCompraPedidos(revisadas, proveedores());
  $('#compraPedidosDialogo').close();
  abrirPedidosAgrupados(grupos,
    'Pedidos preparados desde la lista. Al guardar o enviar cada uno, sus líneas se tachan en la lista y no se vuelven a pasar.');
}

// Al guardar un pedido nacido de la lista, sus líneas se tachan como en la
// clásica (hecho + hechoAt): salen de pendientes y no se reconvierten.
async function marcarLineasCompraPedido(g) {
  const ids = [...new Set(g.lineas.filter(l => l.on && l.compraId && (l.q.trim() || l.n.trim())).map(l => l.compraId))];
  let marcadas = 0;
  let fallos = 0;
  for (const id of ids) {
    try {
      await escribirFirestore('compra', id, { hecho: true, hechoAt: new Date() });
      compra = compra.map(x => x.id === id
        ? { ...x, hecho: true, hechoAt: new Date().toISOString() } : x);
      marcadas++;
    } catch { fallos++; }
  }
  return { marcadas, fallos };
}

// ---- Foto de la hoja escrita a mano, a la lista o a pedidos ----
let fotoCompra = null; // { lineas, modo, leyendo }

function abrirFotoCompra() {
  if (!exigirSesionEdicion('pasar la hoja a la lista')) return;
  fotoCompra = { lineas: [], modo: 'lista', leyendo: false };
  $('#fotoCompraFile').value = '';
  $('#fotoCompraMasFile').value = '';
  $('#fotoCompraCentro').innerHTML = opcionesCentro(true);
  $('#fotoCompraCentro').value = centroCompraDefecto();
  if (![...$('#fotoCompraCentro').options].some(o => o.value === $('#fotoCompraCentro').value)) {
    $('#fotoCompraCentro').selectedIndex = 0;
  }
  $('#fotoCompraEstado').textContent = 'Elige la foto o el PDF de la hoja; se revisa antes de guardar nada.';
  pintarFotoCompra();
  $('#fotoCompraDialogo').showModal();
}

async function leerFotosCompra(files, anadir = false) {
  const archivos = [...(files || [])].filter(f => esArchivoHojaCompra(f.name, f.type));
  if (!archivos.length || fotoCompra.leyendo) return;
  fotoCompra.leyendo = true;
  if (!anadir) fotoCompra.lineas = [];
  const hojaBase = fotoCompra.lineas.length
    ? Math.max(...fotoCompra.lineas.map(l => l.hoja)) : 0;
  // Cada foto es una hoja; cada página de un PDF también (cuenta como una
  // lectura IA por página, igual que una foto).
  const imagenes = [];
  const fallosArchivo = [];
  for (const f of archivos) {
    try {
      imagenes.push(...await imagenesDesdeArchivo(f, 1600));
    } catch (e) {
      fallosArchivo.push(`${f.name || 'Archivo'}: ${e.message || 'no se pudo abrir.'}`);
    }
  }
  const fotos = imagenes;
  let listas = 0;
  const aviso = () => {
    $('#fotoCompraEstado').textContent = fotos.length > 1
      ? `Leyendo ${fotos.length} hojas… (${listas} de ${fotos.length} listas)`
      : 'Leyendo la hoja…';
  };
  aviso();
  pintarFotoCompra();
  const leer = async imagen => {
    try {
      return await llamarLector('/compra', {
        imagen, tipo: 'image/jpeg',
        proveedores: proveedores().map(d => d.title).slice(0, 200),
      });
    } catch (e) { return { error: e.message || 'no se pudo leer la hoja.' }; }
    finally { listas++; aviso(); }
  };
  const res = new Array(fotos.length);
  let sig = 0;
  await Promise.all(Array.from({ length: Math.min(3, fotos.length) }, async () => {
    while (sig < fotos.length) { const i = sig++; res[i] = await leer(fotos[i]); }
  }));
  fotoCompra.leyendo = false;
  let centroLeido = '';
  const fallos = [];
  res.forEach((r, i) => {
    const hoja = hojaBase + i + 1;
    if (r.error) { fallos.push(`Hoja ${hoja}: ${r.error}`); return; }
    centroLeido = centroLeido || r.centro || '';
    fotoCompra.lineas.push(...lineasFotoCompra(r, {
      hoja, existentes: compra, previas: fotoCompra.lineas, proveedores: proveedores(),
    }));
  });
  if (!anadir && fotoCompra.lineas.length) {
    // Si casi todo lleva proveedor, lo normal es hacer pedidos; si no, lista.
    fotoCompra.modo = fotoCompra.lineas.filter(l => l.prov).length * 2 >= fotoCompra.lineas.length
      ? 'pedidos' : 'lista';
    fotoCompra.lineas.forEach(l => { l.ok = okPorDefectoFotoCompra(l, fotoCompra.modo); });
    const sel = $('#fotoCompraCentro');
    if (centroLeido && [...sel.options].some(o => o.value === centroLeido)) sel.value = centroLeido;
  } else {
    fotoCompra.lineas.filter(l => l.hoja > hojaBase)
      .forEach(l => { l.ok = okPorDefectoFotoCompra(l, fotoCompra.modo); });
  }
  $('#fotoCompraEstado').textContent = [
    fotoCompra.lineas.length
      ? 'Hoja leída. Revisa cada línea antes de guardar: no se ha guardado nada todavía.'
      : 'No se ha encontrado ninguna línea en la hoja.',
    ...fallosArchivo,
    ...fallos,
  ].join(' ');
  pintarFotoCompra();
}

function pintarFotoCompra() {
  if (!fotoCompra) return;
  $('#fotoCompraModo').querySelectorAll('[data-modo-foto]').forEach(b =>
    b.classList.toggle('on', b.dataset.modoFoto === fotoCompra.modo));
  const ops = proveedores().map(d => d.title);
  const varias = new Set(fotoCompra.lineas.map(l => l.hoja)).size > 1;
  $('#fotoCompraLineas').innerHTML = fotoCompra.lineas.map((l, i) => {
    const tags = [
      varias ? `H${l.hoja}` : '',
      l.marcada ? 'Marcada ✓' : l.rep ? 'Repetida' : (fotoCompra.modo === 'lista' && l.ya) ? 'Ya en la lista' : '',
      l.guardadaId ? 'Ya guardada' : '',
    ].filter(Boolean);
    const provOps = l.prov && !ops.includes(l.prov) ? [l.prov, ...ops] : ops;
    return `<div class="fotoFila ${l.duda ? 'duda' : ''} ${l.ok ? '' : 'off'}" data-i="${i}">
      <input type="checkbox" data-ok ${l.ok ? 'checked' : ''} ${l.guardadaId ? 'disabled' : ''} style="width:auto" aria-label="Añadir">
      <span><input data-t value="${esc(l.t)}" maxlength="200" aria-label="Línea leída">
        ${tags.length ? `<span class="tags">${tags.map(t => `<span>${esc(t)}</span>`).join('')}</span>` : ''}</span>
      <select data-prov aria-label="Proveedor">
        <option value="">Sin proveedor</option>
        ${provOps.map(t => `<option ${t === l.prov ? 'selected' : ''}>${esc(t)}</option>`).join('')}
        <option value="__otro">Otro (escribir)…</option>
      </select>
    </div>`;
  }).join('');
  $('#fotoCompraLineas').querySelectorAll('.fotoFila').forEach(row => {
    const l = fotoCompra.lineas[+row.dataset.i];
    row.querySelector('[data-ok]').addEventListener('change', e => {
      l.ok = e.target.checked;
      row.classList.toggle('off', !l.ok);
      contarFotoCompra();
    });
    row.querySelector('[data-t]').addEventListener('input', e => { l.t = e.target.value; });
    const sel = row.querySelector('[data-prov]');
    sel.addEventListener('change', () => {
      if (sel.value !== '__otro') { l.prov = sel.value; return; }
      const inp = document.createElement('input');
      inp.type = 'text';
      inp.placeholder = 'Proveedor';
      inp.maxLength = 80;
      inp.value = l.prov;
      sel.replaceWith(inp);
      inp.focus();
      inp.select();
      let hecho = false;
      const fin = ok => { if (hecho) return; hecho = true; if (ok) l.prov = inp.value.trim(); pintarFotoCompra(); };
      inp.addEventListener('keydown', e => {
        if (e.key === 'Enter') { e.preventDefault(); fin(true); }
        if (e.key === 'Escape') { e.preventDefault(); fin(false); }
      });
      inp.addEventListener('blur', () => fin(true));
    });
  });
  contarFotoCompra();
}

function contarFotoCompra() {
  const n = fotoCompra.lineas.filter(l => l.ok && l.t.trim() && !l.guardadaId).length;
  const btn = $('#fotoCompraGuardar');
  btn.disabled = !n || fotoCompra.leyendo;
  btn.textContent = fotoCompra.modo === 'pedidos'
    ? (n ? `Preparar pedidos (${n})` : 'Preparar pedidos')
    : (n ? `Añadir ${n} a la lista` : 'Añadir a la lista');
}

async function guardarFotoCompra() {
  const centro = $('#fotoCompraCentro').value;
  const nuevas = fotoCompra.lineas.filter(l => l.ok && l.t.trim() && !l.guardadaId);
  if (!nuevas.length) return;
  if (fotoCompra.modo === 'pedidos') {
    const destino = CENTROS_APP.some(c => c.id === centro) ? centro
      : centroFiltroCompra() !== 'todos' ? centroFiltroCompra()
        : CENTROS_APP.find(c => centroPermitidoPermiso(permiso, c.id))?.id || 'guadiana';
    const revisadas = nuevas.map(l => {
      const editada = l.t.trim() !== l.t0;
      const { q, n } = editada ? separarCantidadCompra(l.t.trim()) : { q: l.q, n: l.n };
      const prov = buscarProveedorNombre(l.prov, proveedores());
      return {
        q, n, nota: editada ? '' : l.notas, on: true,
        provId: prov ? prov.id : '', provNombre: l.prov, centro: destino,
      };
    });
    const grupos = agruparLineasCompraPedidos(revisadas, proveedores(), destino);
    $('#fotoCompraDialogo').close();
    abrirPedidosAgrupados(grupos,
      'Pedidos preparados desde la foto. Revisa cada uno antes de enviarlo: no se ha guardado nada todavía.');
    return;
  }
  if (!centroPermitidoPermiso(permiso, centro)) {
    $('#fotoCompraEstado').textContent = 'Tu cuenta no puede apuntar en ese centro.';
    return;
  }
  const btn = $('#fotoCompraGuardar');
  btn.disabled = true;
  let guardadas = 0;
  let fallo = '';
  for (const l of nuevas) {
    const base = l.t.trim();
    const t = (base + (l.prov && !norm(base).endsWith(norm(l.prov)) ? ` · ${l.prov}` : '')).slice(0, 200);
    const id = nuevoId();
    try {
      await escribirFirestore('compra', id, {
        t, c: centro, hecho: false, por: sesion?.email || '', createdAt: new Date(),
      });
      l.guardadaId = id;
      guardadas++;
    } catch (e) { fallo = e.message; }
  }
  if (fallo) {
    $('#fotoCompraEstado').textContent =
      `Se guardaron ${guardadas} y alguna falló (${fallo}). Las guardadas quedan marcadas y no se duplican si reintentas.`;
    pintarFotoCompra();
    cargarCompraSolo().then(pintar).catch(() => {});
    return;
  }
  $('#fotoCompraDialogo').close();
  vista = 'compra';
  await cargarCompraSolo().catch(() => {});
  pintar();
  estado(guardadas === 1
    ? `1 cosa añadida a la lista de ${nombreCentro(centro)}; ya se ve en la clásica.`
    : `${guardadas} cosas añadidas a la lista de ${nombreCentro(centro)}; ya se ven en la clásica.`);
}

// Refresco de la pestaña de compra (REST, sin tiempo real del SDK).
setInterval(() => {
  if (!['compra', 'hoy', 'eventos', 'preparaciones'].includes(vista)
    || !sesion?.refreshToken || document.hidden) return;
  if (document.querySelector('dialog[open]') || editandoCompraId) return;
  if ($('#lista').contains(document.activeElement)) return;
  refrescarEnVivo().then(pintar).catch(() => {});
}, 15000);


// ---- Botones y formularios de las tandas 1 y 2 ----
document.addEventListener('click', e => {
  const b = e.target.closest('[data-accion]');
  if (b) {
    const id = b.dataset.id;
    if (b.dataset.accion === 'entrar') { $('#detalle').close(); $('#login').showModal(); }
    else if (b.dataset.accion === 'editar-proveedor') abrirProveedor(id);
    else if (b.dataset.accion === 'hacer-pedido') abrirPedido(id);
    else if (b.dataset.accion === 'editar-pedido') {
      const raw = pedidoRawPorId(id);
      if (raw) abrirPedido(raw.provId, id);
    } else if (b.dataset.accion === 'recepcion') abrirRecepcion(id);
    else if (b.dataset.accion === 'enviar-pedido-wa') enviarPedidoGuardado(id, 'wa');
    else if (b.dataset.accion === 'enviar-pedido-mail') enviarPedidoGuardado(id, 'mail');
    else if (b.dataset.accion === 'copiar-pedido') enviarPedidoGuardado(id, 'copiar');
    else if (b.dataset.accion === 'papelera-proveedor') {
      mandarAPapelera('documentos', id, proveedorPorId(id)?.title || 'Proveedor');
    } else if (b.dataset.accion === 'papelera-pedido') {
      mandarAPapelera('pedidos', id, pedidoRawPorId(id)?.prov || 'Pedido');
    }
    return;
  }
  const dia = e.target.closest('[data-dia]');
  if (dia) { dia.classList.toggle('on'); return; }
  const qp = e.target.closest('[data-quitar-producto]');
  if (qp) { provForm.productos.splice(+qp.dataset.quitarProducto, 1); pintarProvProductos(); return; }
  const ar = e.target.closest('[data-archivo]');
  if (ar) {
    const a = provForm.archivos[+ar.dataset.archivo];
    if (a.file) provForm.archivos.splice(+ar.dataset.archivo, 1);
    else a.quitar = !a.quitar;
    pintarProvArchivos();
  }
});

$('#nuevoProveedor').onclick = () => abrirProveedor(null);
$('#pedidoFoto').onclick = () => {
  if (!exigirSesionEdicion('hacer pedidos desde foto o PDF')) return;
  hojaForm = { grupos: [] };
  $('#hojaTitulo').textContent = 'Pedido desde foto o PDF de la hoja de compra';
  $('#hojaFoto').closest('label').style.display = '';
  $('#hojaFoto').value = '';
  $('#hojaCentro').innerHTML = opcionesCentro(false);
  $('#hojaCentro').value = $('#centro').value !== 'todos' ? $('#centro').value : 'guadiana';
  if (![...$('#hojaCentro').options].some(o => o.value === $('#hojaCentro').value)) {
    $('#hojaCentro').selectedIndex = 0;
  }
  $('#hojaEstado').textContent = '';
  $('#hojaGrupos').innerHTML = '';
  $('#hojaDialogo').showModal();
};
$('#hojaFoto').addEventListener('change', e => hojaDesdeFoto(e.target.files[0]));
$('#provAnadirProducto').onclick = () => {
  provForm.productos.push({ n: '', f: '', p: '', fecha: '', p0: '', cp: '', pa: '' });
  pintarProvProductos();
  $('#provProductos').querySelector('.filaForm:last-child input')?.focus();
};
for (const [input, sec] of [['#provFilePrecios', 'precios'], ['#provFileCatalogos', 'catalogos']]) {
  $(input).addEventListener('change', e => {
    for (const f of e.target.files) provForm.archivos.push({ sec, file: f, name: f.name });
    e.target.value = '';
    pintarProvArchivos();
  });
}
$('#proveedorForm').addEventListener('submit', e => {
  if (e.submitter?.value !== 'guardar') return;
  e.preventDefault();
  guardarProveedor();
});
for (const id of ['#pedidoForm', '#recepcionForm', '#hojaForm', '#compraPedidosForm', '#fotoCompraForm']) {
  $(id).addEventListener('submit', e => {
    if (e.submitter?.value !== 'cancelar') e.preventDefault();
  });
}
$('#pedCentro').addEventListener('change', componerPedidoFormulario);
$('#pedEntrega').addEventListener('input', componerPedidoFormulario);
$('#pedExtra').addEventListener('input', componerPedidoFormulario);
$('#pedPreparado').onclick = () => accionPedido('preparado');
$('#pedCopiar').onclick = () => accionPedido('copiar');
$('#pedMail').onclick = () => accionPedido('mail');
$('#pedWa').onclick = () => accionPedido('wa');
$('#recGuardar').onclick = guardarRecepcion;
$('#compraPedidosPreparar').onclick = prepararPedidosDesdeCompra;
$('#fotoCompraFile').addEventListener('change', e => leerFotosCompra(e.target.files));
$('#fotoCompraMasFile').addEventListener('change', e => leerFotosCompra(e.target.files, true));
$('#fotoCompraModo').querySelectorAll('[data-modo-foto]').forEach(b =>
  b.addEventListener('click', () => {
    fotoCompra.modo = b.dataset.modoFoto;
    fotoCompra.lineas.forEach(l => { if (!l.guardadaId) l.ok = okPorDefectoFotoCompra(l, fotoCompra.modo); });
    pintarFotoCompra();
  }));
$('#fotoCompraGuardar').onclick = guardarFotoCompra;
$('#recFoto').addEventListener('change', e => albaranDesdeFoto(e.target.files[0]));
$('#recPaquete').addEventListener('change', e => paqueteDesdeArchivo(e.target.files[0]));
$('#recCopiarReclamo').onclick = async () => {
  try {
    await navigator.clipboard.writeText(marcarCentroWa(mensajeReclamoActual(), nombreCentro(recForm.raw.centro)));
    $('#recEstado').textContent = 'Reclamación copiada: pégala en WhatsApp o en el correo.';
  } catch {
    $('#recEstado').textContent = mensajeReclamoActual();
  }
};
$('#recWaReclamo').onclick = () => {
  const prov = proveedorPorId(recForm.raw.provId);
  if (!prov) return;
  window.open(
    `https://wa.me/${waNumero(prov.phone)}?text=${encodeURIComponent(marcarCentroWa(mensajeReclamoActual(), nombreCentro(recForm.raw.centro)))}`,
    '_blank', 'noopener',
  );
};


// ---- Tandas 4+5+6: documentos/recetas, eventos/preparaciones/hoy/gasto,
// papelera/copia/roles. Mismas colecciones y formatos que la clásica;
// se guarda solo lo que cambia (updateMask) para no pisar campos de
// Serviciario ni de la clásica. ----
const hoyIsoLocal = () => isoDeFecha(new Date());
const centroFiltro = () => $('#centro').value;
const esAdmin = () => esAdminPermiso(permiso);
const docPorId = id => biblioteca.find(d => d.id === id);
const eventoPorId = id => eventos.find(e => e.id === id);

function pintarCuenta() {
  const el = $('#cuentaInfo');
  if (!el) return;
  el.textContent = sesion?.refreshToken && permiso
    ? 'Cuenta: ' + textoPermiso(permiso, sesion.email || '')
      + (sinConexion ? ' · Sin conexión: viendo la última copia leída en este aparato'
        + (ultimaLectura ? ' (' + new Date(ultimaLectura).toLocaleString('es-ES') + ')' : '') : '')
    : '';
}

// Copia local de lectura (tanda 6): abrir sin conexión con lo último
// leído. Sin textoBuscable (pesa demasiado para localStorage): sin red
// el buscador no encuentra dentro de los PDF, y se avisa en pantalla.
function guardarCopiaLocalLectura() {
  try {
    const sinTexto = xs => xs.map(({ textoBuscable, ...resto }) => resto);
    localStorage.setItem('platario.copiaLocal', JSON.stringify({
      fecha: ultimaLectura, permiso,
      biblioteca: sinTexto(biblioteca), platarioDocs: sinTexto(platarioDocs),
      pedidosRaw, compra, eventos,
      prepFichas, prepTareas,
      borrados: { ...borrados, documentos: sinTexto(borrados.documentos) },
      ideasGuardadas, decisionesSync,
    }));
  } catch { /* si no cabe, se sigue sin copia local */ }
}
function cargarCopiaLocalLectura() {
  const c = leer('platario.copiaLocal', null);
  if (!c || !Array.isArray(c.biblioteca)) return false;
  permiso = c.permiso || permiso;
  biblioteca = c.biblioteca;
  platarioDocs = c.platarioDocs || [];
  pedidosRaw = c.pedidosRaw || [];
  pedidos = prepararPedidos(pedidosRaw);
  compra = prepararCompra(c.compra || []);
  compraCargada = true;
  eventos = ordenarEventos(c.eventos || []);
  prepFichas = c.prepFichas || [];
  prepTareas = c.prepTareas || [];
  borrados = c.borrados || { documentos: [], eventos: [], pedidos: [] };
  ideasGuardadas = c.ideasGuardadas || [];
  decisionesSync = c.decisionesSync || {};
  sinConexion = true;
  ultimaLectura = c.fecha || '';
  estado('Sin conexión: viendo la última copia leída en este aparato'
    + (ultimaLectura ? ' (' + new Date(ultimaLectura).toLocaleString('es-ES') + ')' : '')
    + '. Puedes consultar; para guardar hace falta red.');
  return true;
}

// Refresco periódico (REST cada 15 s en hoy/eventos/preparaciones/compra).
// No es el onSnapshot de la clásica: puede tardar hasta 15 s en verse un
// cambio de otro aparato. Documentos no se recargan aquí (pesan por el
// textoBuscable); las alertas de precios se refrescan al recargar entero.
async function refrescarEnVivo() {
  const token = await tokenBiblioteca();
  if (!token) return;
  const restringidos = centrosRestringidos(permiso);
  const leerCol = (n, campo) => leerColeccionFirestore(n, campo, token, restringidos, true);
  const [compraNueva, todosEv, todosPed, fichas, tareas] = await Promise.all([
    leerCol('compra', 'c'), leerCol('eventos', 'centro'), leerCol('pedidos', 'centro'),
    leerColeccionFirestore('prepFichas', 'centro', token, [], true),
    leerColeccionFirestore('prepTareas', 'centro', token, [], true),
  ]);
  compra = prepararCompra(compraNueva).filter(it => centroPermitidoPermiso(permiso, it.c || ''));
  compraCargada = true;
  borrados.eventos = todosEv.filter(e => e.borrado && centroPermitidoPermiso(permiso, e.centro || ''));
  eventos = ordenarEventos(todosEv.filter(e => centroPermitidoPermiso(permiso, e.centro || '')));
  borrados.pedidos = todosPed.filter(p => p.borrado && centroPermitidoPermiso(permiso, p.centro || ''));
  pedidosRaw = todosPed.filter(p => !p.borrado && centroPermitidoPermiso(permiso, p.centro || ''));
  pedidos = prepararPedidos(pedidosRaw);
  prepFichas = fichas;
  prepTareas = tareas;
  sinConexion = false;
  ultimaLectura = new Date().toISOString();
  guardarCopiaLocalLectura();
}

function panelHoyActual() {
  return panelHoyCalc({
    eventos, pedidosRaw, compra, documentos: biblioteca,
    prepFichas, prepTareas, hoyIso: hoyIsoLocal(), centro: centroFiltro(), pct: pctEleccion,
  });
}

function pintarHoy(panel) {
  pintarCuenta();
  if (!sesion?.refreshToken) {
    $('#lista').innerHTML = `<div class="vacio"><b>Panel de hoy</b>
      <p>Entra en Biblioteca para ver eventos de hoy y mañana, preparaciones, pedidos por enviar, recepciones y la lista de la compra de cada hotel.</p>
      <button class="primario" data-accion="entrar">Entrar en Biblioteca</button></div>`;
    return;
  }
  const p = panel || panelHoyActual();
  const chip = (attrs, textoChip, extra, cls = '') =>
    `<button type="button" class="chip ${cls}" ${attrs}>${esc(textoChip)}${extra ? `<small>${esc(extra)}</small>` : ''}</button>`;
  const seccion = (titulo, chips) => chips.length
    ? `<h3 class="hoySeccion">${esc(titulo)}</h3><div class="chips">${chips.join('')}</div>` : '';
  const evChip = e => chip(`data-hoy-evento="${esc(e.id)}" data-fecha="${esc(e.fecha)}"`,
    `${e.fecha === p.hoyIso ? 'Hoy' : 'Mañana'}${e.hora ? ' ' + e.hora : ''} · ${e.cliente}`,
    `${evTotalPax(e)} pax · ${nombreCentro(e.centro || 'guadiana')}`);
  const tareaChip = (t, alerta) => chip('data-hoy-prep="1"',
    `${alerta ? diaCortoIso(t.fecha) : (t.fecha === p.hoyIso ? 'Hoy' : 'Mañana')} · ${t.n}`,
    qTareaPrep(t), alerta ? 'alerta' : '');
  const num = (n, etiqueta, vistaDestino, alerta) =>
    `<button type="button" class="hoyNum ${alerta && n ? 'alerta' : ''}" data-hoy-vista="${vistaDestino}"><b>${n}</b><span>${esc(etiqueta)}</span></button>`;
  const secciones =
    seccion('Eventos hoy y mañana', p.evs.map(evChip))
    + seccion('Quedó sin hacer', p.atrasadas.map(t => tareaChip(t, true)))
    + seccion('Preparaciones hoy y mañana', p.proximas.map(t => tareaChip(t, false)))
    + seccion('Pedidos preparados sin enviar', p.preparados.map(d =>
      chip(`data-hoy-prov="${esc(d.id)}"`, d.title, nombreCentro(d.centro || 'guadiana'))))
    + seccion(`Pedir hoy · llega ${p.diaMananaNombre}`, p.pedir.map(d =>
      chip(`data-hoy-prov="${esc(d.id)}"`, d.title, d.horaLimite ? 'antes de ' + d.horaLimite : '')))
    + seccion('Reparten hoy', p.reparte.map(d =>
      chip(`data-hoy-prov="${esc(d.id)}"`, d.title, d.horaLimite ? 'límite: ' + d.horaLimite : '')))
    + seccion('Alertas de precios', p.alertas.flatMap(a => [
      chip(`data-hoy-prov="${esc(a.d.id)}"`, `${a.d.title} · ${a.p.n}`,
        `${a.p.alerta.antes} → ${a.p.alerta.ahora} (${a.p.alerta.pct > 0 ? '+' : ''}${a.p.alerta.pct} %)`, 'alerta'),
      ...(puedeEditar() ? [chip(`data-descartar-alerta="${esc(a.d.id)}:${a.i}"`, 'Descartar', '')] : []),
    ]))
    + seccion('Recepciones por comprobar', p.recSin.map(x =>
      chip(`data-hoy-rec="${esc(x.id)}"`, `${x.entregaISO === p.hoyIso ? 'Hoy' : 'Ayer'} · ${x.prov}`, nombreCentro(x.centro))))
    + seccion('Pedidos con incidencias', p.recInc.map(x =>
      chip(`data-hoy-rec="${esc(x.id)}"`, x.prov, nombreCentro(x.centro), 'alerta')))
    + seccion('Lista de la compra', p.listaPend.length
      ? [chip('data-hoy-vista="compra"', `${p.listaPend.length} cosa(s) por comprar`,
        ['guadiana', 'hotel2'].map(c => {
          const n = p.listaPend.filter(it => it.c === c || it.c === 'ambos').length;
          return n ? `${nombreCentro(c).replace('Hotel ', '')}: ${n}` : '';
        }).filter(Boolean).join(' · '))] : []);
  $('#lista').innerHTML = `<section class="panel">
    <div class="panelCab"><h2>Hoy${p.avisos ? ` · ${p.avisos} aviso(s)` : ''}</h2>
    <span class="meta">${esc(diaLargoEvento(p.hoyIso))}${centroFiltro() === 'todos' ? ' · ambos hoteles' : ' · ' + esc(nombreCentro(centroFiltro()))}</span></div>
    ${sinConexion ? '<div class="avisoSinConexion">Sin conexión: última copia leída en este aparato. Para guardar hace falta red.</div>' : ''}
    <div class="hoyGrid">
      ${num(p.evs.filter(e => e.fecha === p.hoyIso).length, 'Eventos hoy', 'eventos')}
      ${num(p.atrasadas.length + p.proximas.length, 'Preparaciones', 'preparaciones', p.atrasadas.length)}
      ${num(p.preparados.length + p.pedir.length, 'Pedidos por hacer', 'pedidos')}
      ${num(p.recSin.length + p.recInc.length, 'Recepciones', 'pedidos', p.recInc.length)}
      ${num(p.listaPend.length, 'En la lista', 'compra')}
      ${num(p.alertas.length, 'Alertas precio', 'documentos', true)}
    </div>
    ${secciones || '<p class="meta">Sin avisos: ni eventos hoy/mañana, ni preparaciones pendientes, ni pedidos por enviar.</p>'}
    <div class="panelAcciones">
      <button type="button" data-hoy-vista="eventos">Eventos y planning</button>
      <button type="button" data-hoy-vista="preparaciones">Preparaciones</button>
      <button type="button" data-hoy-vista="gasto">Informe de gasto</button>
      <button type="button" data-accion46="copia">Copia de seguridad</button>
      <button type="button" data-hoy-vista="papelera">Papelera</button>
      <button type="button" data-accion46="actualizar-todo">Actualizar ahora</button>
    </div>
    <p class="meta">${iaUso === null ? '' : `IA hoy: ${iaUso} / 60 uso(s) · `}Se actualiza solo cada 15 segundos en esta pestaña (la clásica es al instante).</p>
  </section>`;
}

// ---- Imprimir (printOne/printList/printReceta/planning de la clásica) ----
function imprimirHtml(html) {
  $('#printArea').innerHTML = html;
  window.print();
}
const pieImprimir = '<p class="meta">Biblioteca Platario · documento de uso interno</p>';
function cabeceraImprimir(subtitulo) {
  const fecha = new Date().toLocaleDateString('es-ES', { day: 'numeric', month: 'long', year: 'numeric' });
  return `<h1>Biblioteca Platario${centroFiltro() === 'todos' ? '' : ' · ' + esc(nombreCentro(centroFiltro()))}</h1>
    <p class="meta">${esc(subtitulo)} · ${esc(fecha)}</p>`;
}
function itemImprimirHtml(d) {
  if (esProveedor(d)) {
    const prov = fichaProveedor(d);
    const linea = [prov.contacto && `Contacto: ${prov.contacto}`, prov.telefono && `Tel: ${prov.telefono}`,
      prov.email && `Email: ${prov.email}`, prov.dias && `Reparto: ${prov.dias}`,
      prov.horaLimite && `Pedir antes de: ${prov.horaLimite}`, prov.minimo && `Mínimo: ${prov.minimo}`,
      `Centro: ${prov.centro}`].filter(Boolean).join(' · ');
    const prods = prov.productos.map(x => `${x.n}${x.f ? ` (${x.f})` : ''}${x.p ? `: ${x.p}` : ''}`).join('; ');
    return `<h3>${esc(d.title)}</h3><p>${esc(linea)}${prods ? `<br><b>Productos:</b> ${esc(prods)}` : ''}${d.desc ? `<br>${esc(d.desc)}` : ''}</p>`;
  }
  const r = d.receta;
  const extra = [
    d.cat === 'recetas' && nombreSubReceta(d.sub) ? `Tipo: ${nombreSubReceta(d.sub)}` : '',
    r?.raciones ? `Raciones: ${r.raciones}` : '',
    r?.alergenos?.length ? `Alérgenos: ${r.alergenos.map(nombreAlergeno).join(', ')}` : '',
    d.desc || '',
    d.tags?.length ? `Etiquetas: ${d.tags.join(', ')}` : '',
    `Centro: ${nombreCentro(d.centro || 'guadiana')}`,
  ].filter(Boolean).join(' · ');
  return `<h3>${esc(d.title)}</h3>${extra ? `<p>${esc(extra)}</p>` : ''}`;
}
function imprimirDocumento(id) {
  const d = docPorId(id);
  if (!d) return;
  if (d.receta) return imprimirReceta(id, 1);
  imprimirHtml(cabeceraImprimir(nombreCatDoc(d.cat)) + itemImprimirHtml(d) + pieImprimir);
}
function imprimirListado() {
  const q = $('#buscar').value;
  const lista = biblioteca.filter(d => coincide({ ...d, fuente: 'Biblioteca' }));
  if (!lista.length) { estado('No hay nada que imprimir con este filtro.'); return; }
  let body = '';
  for (const c of CATS_DOC) {
    const items = lista.filter(d => d.cat === c.id);
    if (!items.length) continue;
    body += `<h2>${esc(c.name)} (${items.length})</h2>` + items.map(itemImprimirHtml).join('');
  }
  imprimirHtml(cabeceraImprimir(`Listado${q ? ' · búsqueda “' + q + '”' : ''} · ${lista.length} ficha(s)`) + body + pieImprimir);
}
function imprimirReceta(id, factor = 1) {
  const d = docPorId(id);
  if (!d?.receta) return imprimirDocumento(id);
  const r = d.receta;
  const base = racionesBaseReceta(r);
  const meta = [
    nombreSubReceta(d.sub) ? `Tipo: ${nombreSubReceta(d.sub)}` : '',
    base ? `Raciones: ${Math.round(base * factor * 10) / 10}${factor !== 1 ? ` (escalada desde ${r.raciones})` : ''}` : (r.raciones ? `Raciones: ${r.raciones}` : ''),
    r.tiempoPrep ? `Preparación: ${r.tiempoPrep}` : '',
    r.tiempoCoc ? `Cocción: ${r.tiempoCoc}` : '',
    r.tiempoTotal ? `Total: ${r.tiempoTotal}` : '',
  ].filter(Boolean).join(' · ');
  const ing = (r.ingredientes || []).map(l => {
    const x = escalarLineaIngrediente(l, factor);
    return x.sub ? `<h3>${esc(x.resto)}</h3>` : `<div>${x.q ? `<b>${esc(x.q)}</b>` : ''}${esc(x.resto)}</div>`;
  }).join('');
  let n = 0;
  const pasos = (r.pasos || []).map(l => {
    const x = escalarLineaIngrediente(l, 1);
    return x.sub ? `<h3>${esc(x.resto)}</h3>` : `<p><b>${++n}.</b> ${esc(l)}</p>`;
  }).join('');
  imprimirHtml(cabeceraImprimir('Recetas')
    + `<h2>${esc(d.title)}</h2><p class="meta">${esc(meta)}</p>
       <p><b>Alérgenos:</b> ${esc(r.alergenos?.length ? r.alergenos.map(nombreAlergeno).join(', ') : 'ninguno marcado')}</p>
       <div class="cols"><div><h3>Ingredientes</h3>${ing}</div><div><h3>Elaboración</h3>${pasos}</div></div>
       ${d.desc ? `<p><b>Notas:</b> ${esc(d.desc)}</p>` : ''}
       ${r.fuente?.url ? `<p class="meta">Fuente: ${esc(r.fuente.sitio || '')} · ${esc(r.fuente.url)}</p>` : ''}`
    + pieImprimir);
}

// ---- Compartir archivo / páginas (compartir/compartirPaginas) ----
async function compartirBlob(blob, nombre, tituloCompartir) {
  const nombreLimpio = String(nombre || 'documento').replace(/[\\/:*?"<>|]+/g, ' ').trim() || 'documento';
  const P = window.Capacitor?.Plugins || {};
  if (P.Share && P.Filesystem) {
    if (blob.size > 30 * 1024 * 1024) {
      throw new Error('El archivo pesa demasiado para compartirlo desde el móvil. Hazlo desde el ordenador.');
    }
    const base64 = await new Promise((ok, mal) => {
      const lector = new FileReader();
      lector.onload = () => ok(String(lector.result).split(',')[1]);
      lector.onerror = mal;
      lector.readAsDataURL(blob);
    });
    const w = await P.Filesystem.writeFile({
      path: `compartir/${nombreLimpio}`, data: base64, directory: 'CACHE', recursive: true,
    });
    try {
      await P.Share.share({ title: tituloCompartir, dialogTitle: 'Compartir', files: [w.uri] });
    } catch (e) { if (!/cancel/i.test(String(e?.message))) throw e; }
    return 'compartido';
  }
  const file = new File([blob], nombreLimpio, { type: blob.type || 'application/octet-stream' });
  if (/Android|iPhone|iPad/.test(navigator.userAgent) && navigator.canShare?.({ files: [file] })) {
    try { await navigator.share({ files: [file], title: tituloCompartir }); return 'compartido'; }
    catch (e) { if (e.name === 'AbortError') return 'cancelado'; }
  }
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url; a.download = nombreLimpio;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 5000);
  return 'descargado';
}
let compartirForm = null; // { doc, blob }
async function compartirDocumento(id) {
  const d = docPorId(id);
  if (!d) return;
  try {
    if (!d.filePath) {
      const textoCompartir = [d.title, d.desc, d.receta?.fuente?.url || d.link || d.fileUrl || '']
        .filter(Boolean).join('\n');
      const P = window.Capacitor?.Plugins || {};
      if (P.Share) await P.Share.share({ title: d.title, text: textoCompartir, dialogTitle: 'Compartir' });
      else if (navigator.share) await navigator.share({ title: d.title, text: textoCompartir });
      else { await navigator.clipboard.writeText(textoCompartir); estado('Texto copiado para compartir.'); }
      return;
    }
    estado('Preparando el archivo para compartir…');
    const blob = await descargarPdf(d.filePath);
    if (d.cat === 'libros' && esRutaPdf(d.filePath)) {
      const pdfjs = await import('./pdfjs/pdf.min.mjs');
      pdfjs.GlobalWorkerOptions.workerSrc = new URL('./pdfjs/pdf.worker.min.mjs', import.meta.url).href;
      const pdf = await pdfjs.getDocument({ data: await blob.arrayBuffer() }).promise;
      compartirForm = { doc: d, blob, numPaginas: pdf.numPages };
      $('#compInfo').textContent = `«${d.title}» tiene ${pdf.numPages} páginas. De un libro se comparten páginas sueltas, máximo 20 por envío.`;
      $('#compPags').value = '1';
      $('#compEstado').textContent = '';
      $('#compartirPaginasDialogo').showModal();
      return;
    }
    const como = await compartirBlob(blob, d.fileName || d.title, d.title);
    estado(como === 'descargado' ? 'Descargado. Adjúntalo en WhatsApp o en el correo.' : 'Compartido.');
  } catch (err) {
    estado('No se pudo compartir: ' + err.message);
  }
}
async function compartirPaginasLibro() {
  if (!compartirForm) return;
  const btn = $('#compGo');
  btn.disabled = true;
  try {
    const pags = leerPaginasCompartir($('#compPags').value, compartirForm.numPaginas);
    $('#compEstado').textContent = 'Preparando las páginas…';
    // pdf-lib desde CDN, como la clásica; sin red no se pueden extraer.
    if (!window.PDFLib) {
      await new Promise((ok, mal) => {
        const sc = document.createElement('script');
        sc.src = 'https://cdnjs.cloudflare.com/ajax/libs/pdf-lib/1.17.1/pdf-lib.min.js';
        sc.onload = ok; sc.onerror = () => mal(new Error('sin red para cargar el extractor de páginas'));
        document.head.appendChild(sc);
      });
    }
    const origen = await window.PDFLib.PDFDocument.load(
      await compartirForm.blob.arrayBuffer(), { ignoreEncryption: true });
    const nuevo = await window.PDFLib.PDFDocument.create();
    nuevo.setTitle(`${compartirForm.doc.title} · pág. ${resumenPaginas(pags).replace(/_/g, ', ')}`);
    (await nuevo.copyPages(origen, pags.map(p => p - 1))).forEach(pg => nuevo.addPage(pg));
    const blob = new Blob([await nuevo.save()], { type: 'application/pdf' });
    $('#compartirPaginasDialogo').close();
    const como = await compartirBlob(blob,
      `${compartirForm.doc.title} - pag ${resumenPaginas(pags)}.pdf`, compartirForm.doc.title);
    estado(como === 'descargado' ? 'Páginas descargadas. Adjúntalas en WhatsApp o en el correo.' : 'Páginas compartidas.');
  } catch (err) {
    $('#compEstado').textContent = 'No se pudieron compartir las páginas: ' + err.message;
  } finally {
    btn.disabled = false;
  }
}

// ---- Texto buscable de PDF (indexarPdf de la clásica) ----
async function extraerTextoPdf(blob) {
  const pdfjs = await import('./pdfjs/pdf.min.mjs');
  pdfjs.GlobalWorkerOptions.workerSrc = new URL('./pdfjs/pdf.worker.min.mjs', import.meta.url).href;
  const tarea = pdfjs.getDocument({ data: await blob.arrayBuffer() });
  const pdf = await tarea.promise;
  let out = '';
  try {
    for (let i = 1; i <= pdf.numPages && out.length < 50000; i++) {
      const page = await pdf.getPage(i);
      const tc = await page.getTextContent();
      out += tc.items.map(it => ('str' in it ? it.str : '') + (it.hasEOL ? '\n' : ' ')).join('') + '\n';
    }
  } finally { try { await tarea.destroy(); } catch { /* ya cerrado */ } }
  return textoBuscableRecortado(out);
}
async function textoBuscableDeArchivo(file) {
  if (!file || !(/pdf/i.test(file.type || '') || /\.pdf$/i.test(file.name || ''))) return '';
  try { return await extraerTextoPdf(file); } catch { return ''; }
}
async function indexarPdfDocumento(id) {
  const d = docPorId(id);
  if (!d?.filePath || !exigirSesionEdicion('indexar el texto del PDF')) return;
  estado('Indexando el texto del PDF…');
  try {
    const textoPdf = await extraerTextoPdf(await descargarPdf(d.filePath));
    if (textoPdf.replace(/\s/g, '').length < 40) {
      estado('Este PDF no tiene texto que se pueda leer (parece un escaneo o una foto), así que no se puede indexar para el buscador.');
      return;
    }
    await escribirFirestore('documentos', id, {
      textoBuscable: textoPdf, textoIndexadoEn: new Date().toISOString(), ...selloEdicion(),
    });
    await recargar(`Texto indexado (${textoPdf.length.toLocaleString('es-ES')} caracteres): ya se puede buscar dentro de este PDF.`);
  } catch (err) {
    estado('No se pudo indexar el PDF: ' + err.message);
  }
}

function recetaDetalleHtml(d) {
  const r = d.receta || {};
  const base = racionesBaseReceta(r);
  const meta = [
    nombreSubReceta(d.sub) ? `Tipo: ${nombreSubReceta(d.sub)}` : 'Sin clasificar',
    r.raciones ? `Raciones: ${r.raciones}` : '',
    r.tiempoPrep ? `Preparación: ${r.tiempoPrep}` : '',
    r.tiempoCoc ? `Cocción: ${r.tiempoCoc}` : '',
    r.tiempoTotal ? `Total: ${r.tiempoTotal}` : '',
    `Centro: ${nombreCentro(d.centro || 'guadiana')}`,
  ].filter(Boolean).join(' · ');
  const ing = (r.ingredientes || []).map(l => {
    const x = escalarLineaIngrediente(l, 1);
    return x.sub ? `<li class="sub">${esc(x.resto)}</li>`
      : `<li>${x.q ? `<span class="q">${esc(x.q)}</span>` : ''}${esc(x.resto)}</li>`;
  }).join('');
  const pasos = (r.pasos || []).map(l => {
    const x = escalarLineaIngrediente(l, 1);
    return x.sub ? `<li class="sub">${esc(x.resto)}</li>` : `<li>${esc(l)}</li>`;
  }).join('');
  return `<section>
    ${r.imagen ? `<p><img src="${esc(r.imagen)}" alt="" referrerpolicy="no-referrer" loading="lazy" style="max-width:100%;border-radius:12px" onerror="this.remove()"></p>` : ''}
    <p class="meta">${esc(meta)}</p>
    <p><b>Alérgenos:</b> ${esc(r.alergenos?.length ? r.alergenos.map(nombreAlergeno).join(', ') : 'ninguno marcado')}</p>
    ${base ? `<label>Raciones a preparar <input id="escRaciones" type="number" min="1" step="1" value="${base}" style="width:110px"></label>` : ''}
    <div class="recetaCols">
      <div><h3>Ingredientes</h3><ul id="recIngLista">${ing || '<li>—</li>'}</ul></div>
      <div><h3>Elaboración</h3><ol class="pasos">${pasos || '<li>—</li>'}</ol></div>
    </div>
    ${r.fuente?.url ? `<p class="meta">Fuente: <a href="${esc(r.fuente.url)}" target="_blank" rel="noopener">${esc(r.fuente.sitio || r.fuente.url)}</a>${r.fuente.autor ? ' · ' + esc(r.fuente.autor) : ''}</p>` : ''}
  </section>`;
}
function accionesDocumentoHtml(x) {
  if (!sesion?.refreshToken) {
    return '<div class="accionesDetalle"><button data-accion="entrar">Entrar para editar</button></div>';
  }
  const esPdf = x.filePath && esRutaPdf(x.filePath);
  return `<div class="accionesDetalle">
    ${puedeEditar() ? `<button class="primario" data-accion46="${x.receta ? 'editar-receta' : 'editar-documento'}" data-id="${esc(x.id)}">${x.receta ? 'Editar receta' : 'Editar documento'}</button>` : '<span class="meta">Tu cuenta es de solo lectura.</span>'}
    <button data-accion46="imprimir-documento" data-id="${esc(x.id)}">Imprimir</button>
    <button data-accion46="compartir-documento" data-id="${esc(x.id)}">Compartir</button>
    ${esPdf && puedeEditar() && !x.textoBuscable ? `<button data-accion46="indexar-pdf" data-id="${esc(x.id)}">Indexar texto para buscar</button>` : ''}
    ${esPdf && puedeEditar() && !x.receta ? `<button data-accion46="pdf-a-receta" data-id="${esc(x.id)}">Pasar a ficha de receta</button>` : ''}
    ${puedeEditar() ? `<button data-accion46="papelera-documento" data-id="${esc(x.id)}">Mover a papelera</button>` : ''}
  </div>`;
}

// ---- Formulario de documento (crear/editar, subir varios) ----
let docForm = null; // { id|null, original }
function syncDocForm() {
  $('#docSubWrap').style.display = $('#docCat').value === 'recetas' ? '' : 'none';
}
function abrirDocumento(id = null) {
  if (!exigirSesionEdicion('crear o editar documentos')) return;
  const d = id ? docPorId(id) : null;
  if (id && !d) { estado('Ese documento ya no está; recarga la lista.'); return; }
  if (d?.receta) return abrirRecetaEditar(d);
  docForm = { id: d?.id || null, original: d || null };
  $('#docTitulo').textContent = d ? `Editar documento · ${d.title}` : 'Nuevo documento';
  $('#docNombre').value = d?.title || '';
  $('#docCat').innerHTML = CATS_DOC.filter(c => c.id !== 'proveedores')
    .map(c => `<option value="${c.id}">${c.name}</option>`).join('');
  $('#docCat').value = d && d.cat !== 'proveedores' ? d.cat : 'fichas';
  $('#docSub').innerHTML = '<option value="">Sin clasificar</option>'
    + SUBCATS_RECETA.map(s => `<option value="${s.id}">${s.name}</option>`).join('');
  $('#docSub').value = d?.sub || '';
  $('#docCentro').innerHTML = opcionesCentro(true);
  $('#docCentro').value = d?.centro || (centroFiltro() !== 'todos' ? centroFiltro() : 'ambos');
  if (![...$('#docCentro').options].some(o => o.value === $('#docCentro').value)) {
    $('#docCentro').selectedIndex = 0;
  }
  $('#docTags').value = (d?.tags || []).join(', ');
  $('#docDesc').value = d?.desc || '';
  $('#docFile').value = '';
  $('#docFile').multiple = !d;
  $('#docArchivoActual').textContent = d?.filePath
    ? `Archivo actual: ${d.fileName || d.filePath}${d.textoBuscable ? ' · texto indexado para buscar' : ''}`
    : (d?.link || d?.fileUrl ? 'Tiene un enlace antiguo adjunto.' : 'Sin archivo adjunto.');
  $('#docQuitarWrap').style.display = d && (d.filePath || d.link || d.fileUrl) ? '' : 'none';
  $('#docQuitarArchivo').checked = false;
  $('#docEstado').textContent = '';
  syncDocForm();
  if ($('#detalle').open) $('#detalle').close();
  $('#documentoDialogo').showModal();
}
async function guardarDocumentoFormulario() {
  const files = [...$('#docFile').files];
  const btn = $('#docGuardar');
  btn.disabled = true;
  const subidos = [];
  try {
    const { datos, borrar } = datosDocumentoFormulario({
      title: $('#docNombre').value, cat: $('#docCat').value, sub: $('#docSub').value,
      centro: $('#docCentro').value, tags: $('#docTags').value, desc: $('#docDesc').value,
    }, docForm.original);
    if (!centroPermitidoPermiso(permiso, datos.centro)) {
      throw new Error('Tu cuenta no puede guardar en ese centro.');
    }
    if (!docForm.id && files.length > 1) {
      // Varios archivos de golpe: una ficha por archivo (saveMany).
      let ok = 0;
      const fallos = [];
      for (let i = 0; i < files.length; i++) {
        let subido = null;
        try {
          $('#docEstado').textContent = `Subiendo ${i + 1}/${files.length}…`;
          const textoPdf = await textoBuscableDeArchivo(files[i]);
          const up = await subirArchivoStorage(files[i], i);
          subido = up.path; subidos.push(up.path);
          await escribirFirestore('documentos', nuevoId(), {
            ...datos, title: tituloDeArchivo(files[i].name),
            filePath: up.path, fileName: up.name, fileType: up.type, fileSize: up.size,
            ...(textoPdf ? { textoBuscable: textoPdf, textoIndexadoEn: new Date().toISOString() } : {}),
            ...selloCreacion(),
          });
          ok++;
        } catch (e) {
          if (subido) borrarArchivoStorage(subido);
          fallos.push(`${files[i].name}: ${e.message}`);
        }
      }
      if (!ok) throw new Error(fallos.join(' · ') || 'no se pudo subir ninguno');
      $('#documentoDialogo').close();
      vista = 'documentos';
      await recargar(`${ok} ficha(s) creadas${fallos.length ? '. Fallaron: ' + fallos.join(' · ') : ''}. Ya se ven en la Biblioteca clásica.`);
      return;
    }
    if (!datos.title) { $('#docNombre').focus(); throw new Error('Ponle un título.'); }
    const borrarCampos = [...borrar];
    let archivoViejo = '';
    if (files[0]) {
      $('#docEstado').textContent = 'Preparando y subiendo el archivo…';
      const textoPdf = await textoBuscableDeArchivo(files[0]);
      const up = await subirArchivoStorage(files[0], 0);
      subidos.push(up.path);
      Object.assign(datos, {
        filePath: up.path, fileName: up.name, fileType: up.type, fileSize: up.size,
      });
      if (textoPdf) {
        datos.textoBuscable = textoPdf;
        datos.textoIndexadoEn = new Date().toISOString();
      } else if (docForm.original?.textoBuscable) {
        borrarCampos.push('textoBuscable', 'textoIndexadoEn');
      }
      if (docForm.original?.fileUrl) borrarCampos.push('fileUrl');
      if (docForm.original?.link) borrarCampos.push('link');
      archivoViejo = docForm.original?.filePath || '';
    } else if (docForm.original && $('#docQuitarArchivo').checked) {
      for (const k of ['filePath', 'fileName', 'fileType', 'fileSize', 'fileUrl', 'link',
        'textoBuscable', 'textoIndexadoEn']) {
        if (k in docForm.original) borrarCampos.push(k);
      }
      archivoViejo = docForm.original.filePath || '';
    }
    $('#docEstado').textContent = 'Guardando…';
    if (docForm.id) {
      const cambios = camposCambiados(docForm.original, datos);
      if (Object.keys(cambios).length || borrarCampos.length) {
        await escribirFirestore('documentos', docForm.id,
          { ...cambios, ...selloEdicion() }, [...new Set(borrarCampos)]);
      }
    } else {
      await escribirFirestore('documentos', nuevoId(), { ...datos, ...selloCreacion() });
    }
    if (archivoViejo && archivoViejo !== datos.filePath) borrarArchivoStorage(archivoViejo);
    $('#documentoDialogo').close();
    vista = datos.cat === 'recetas' ? 'recetas' : 'documentos';
    await recargar(`Documento «${datos.title}» guardado. Ya se ve en la Biblioteca clásica.`);
  } catch (err) {
    for (const path of subidos) borrarArchivoStorage(path);
    $('#docEstado').textContent = 'No se pudo guardar: ' + err.message;
  } finally {
    btn.disabled = false;
  }
}

// ---- Importar / editar receta (web, texto, PDF o a mano; revisable) ----
let recetaFormState = null; // { editId|null, fuente:{sitio,autor}, alg:Set, detectados:Set }
function pintarAlergenosForm() {
  $('#rAlg').innerHTML = ALERGENOS.map(a =>
    `<label class="${recetaFormState.alg.has(a.id) ? 'on' : ''}"><input type="checkbox" value="${a.id}" ${recetaFormState.alg.has(a.id) ? 'checked' : ''}>${a.name}</label>`).join('');
  $('#rAlg').querySelectorAll('input').forEach(i => i.addEventListener('change', () => {
    if (i.checked) recetaFormState.alg.add(i.value); else recetaFormState.alg.delete(i.value);
    i.parentElement.classList.toggle('on', i.checked);
  }));
}
function rellenarRevisionReceta(rec, extra = {}) {
  const ing = (rec.ingredientes || []).map(String).filter(Boolean);
  const pasos = (rec.pasos || []).map(String).filter(Boolean);
  $('#rTitulo').value = String(rec.titulo || '').slice(0, 200);
  $('#rSub').innerHTML = SUBCATS_RECETA.map(s => `<option value="${s.id}">${s.name}</option>`).join('');
  $('#rSub').value = extra.sub || rec.categoria || clasificarReceta(rec);
  $('#rCentro').innerHTML = opcionesCentro(true);
  $('#rCentro').value = extra.centro || (centroFiltro() !== 'todos' ? centroFiltro() : 'ambos');
  if (![...$('#rCentro').options].some(o => o.value === $('#rCentro').value)) $('#rCentro').selectedIndex = 0;
  $('#rRac').value = rec.raciones || '';
  $('#rPrep').value = rec.tiempoPrep || '';
  $('#rCoc').value = rec.tiempoCoc || '';
  $('#rTotal').value = rec.tiempoTotal || '';
  $('#rIng').value = ing.join('\n');
  $('#rPasos').value = pasos.join('\n');
  $('#rTags').value = [...new Set((rec.etiquetas || []).map(t => String(t).trim()).filter(Boolean))].slice(0, 8).join(', ');
  $('#rDesc').value = rec.descripcion || '';
  $('#rImg').value = rec.imagen || '';
  $('#rUrlFuente').value = rec.url || '';
  recetaFormState.fuente = { sitio: rec.sitio || '', autor: rec.autor || '' };
  recetaFormState.detectados = new Set(detectarAlergenos(ing));
  recetaFormState.alg = extra.alergenos
    ? new Set(extra.alergenos)
    : new Set([...(rec.alergenos || []), ...recetaFormState.detectados]);
  pintarAlergenosForm();
}
function mostrarRevisionReceta(rec, aviso = '') {
  if (rec.titulo) rec.titulo = tituloLimpioReceta(rec.titulo);
  rellenarRevisionReceta(rec);
  const url = (rec.url || '').trim();
  const dup = url && biblioteca.find(d => d.receta?.fuente?.url === url);
  $('#recAviso').textContent = dup
    ? `Ya tienes esta receta guardada como «${dup.title}». Si la guardas otra vez tendrás dos fichas.`
    : aviso;
  $('#recPaso1').hidden = true;
  $('#recPaso2').hidden = false;
  $('#recetaGuardar').hidden = false;
  $('#recVolver').hidden = Boolean(recetaFormState.editId);
}
function abrirRecetaNueva() {
  if (!exigirSesionEdicion('importar recetas')) return;
  recetaFormState = { editId: null, fuente: {}, alg: new Set(), detectados: new Set() };
  $('#recetaTitulo').textContent = 'Importar receta';
  $('#recUrl').value = '';
  $('#recTexto').value = '';
  $('#recPdfFile').value = '';
  $('#recEstado1').textContent = '';
  $('#recPaso1').hidden = false;
  $('#recPaso2').hidden = true;
  $('#recetaGuardar').hidden = true;
  $('#recVolver').hidden = true;
  modoReceta('url');
  $('#recetaDialogo').showModal();
}
function abrirRecetaEditar(d) {
  if (!exigirSesionEdicion('editar recetas')) return;
  recetaFormState = { editId: d.id, fuente: {}, alg: new Set(), detectados: new Set() };
  $('#recetaTitulo').textContent = 'Editar receta';
  const r = d.receta || {};
  rellenarRevisionReceta({
    titulo: d.title, descripcion: d.desc, etiquetas: d.tags, raciones: r.raciones,
    tiempoPrep: r.tiempoPrep, tiempoCoc: r.tiempoCoc, tiempoTotal: r.tiempoTotal,
    ingredientes: r.ingredientes, pasos: r.pasos, imagen: r.imagen,
    url: r.fuente?.url, sitio: r.fuente?.sitio, autor: r.fuente?.autor,
  }, { sub: d.sub || clasificarReceta({ titulo: d.title, ingredientes: r.ingredientes }),
    centro: d.centro || 'ambos', alergenos: r.alergenos || [] });
  $('#recAviso').textContent = '';
  $('#recPaso1').hidden = true;
  $('#recPaso2').hidden = false;
  $('#recetaGuardar').hidden = false;
  $('#recVolver').hidden = true;
  if ($('#detalle').open) $('#detalle').close();
  $('#recetaDialogo').showModal();
}
function modoReceta(m) {
  $('#recModo').querySelectorAll('[data-rec-modo]').forEach(b =>
    b.classList.toggle('primario', b.dataset.recModo === m));
  $('#recUrlBox').hidden = m !== 'url';
  $('#recTextoBox').hidden = m !== 'texto';
  $('#recPdfBox').hidden = m !== 'pdf';
  if (m === 'manual') {
    mostrarRevisionReceta({ titulo: '', ingredientes: [], pasos: [] },
      'Escribe la receta y revísala antes de guardarla.');
  }
}
async function leerRecetaEnlace() {
  let url = $('#recUrl').value.trim();
  if (!url) { $('#recUrl').focus(); return; }
  if (!/^https?:\/\//i.test(url)) url = 'https://' + url;
  const btn = $('#recLeer');
  btn.disabled = true;
  $('#recEstado1').textContent = 'Leyendo la receta…';
  try {
    const r = await llamarLector('/extraer', { url, ia: $('#recIaUrl').checked ? 'siempre' : 'auto' });
    let rec = r.receta, aviso = r.aviso || '';
    if (!rec) {
      const m = r.meta || {};
      rec = parsearTextoReceta(r.texto || '', m.titulo || '');
      Object.assign(rec, {
        imagen: m.imagen || '', sitio: m.sitio || '', url: m.url || url,
        descripcion: m.descripcion || '',
      });
      if (!rec.ingredientes.length) {
        $('#recEstado1').textContent = 'No se ha encontrado la receta en esa página. Copia su texto y usa «Pegando el texto».';
        return;
      }
      aviso = 'Esta web no trae los datos de la receta ordenados y se ha leído el texto de la página. Repasa bien ingredientes y pasos.';
    }
    $('#recEstado1').textContent = '';
    mostrarRevisionReceta(rec, aviso);
  } catch (err) {
    $('#recEstado1').textContent = 'No se pudo leer la receta: ' + err.message;
  } finally {
    btn.disabled = false;
  }
}
async function interpretarRecetaTexto() {
  const t = $('#recTexto').value.trim();
  if (t.length < 20) {
    $('#recEstado1').textContent = 'Pega el texto completo de la receta.';
    return;
  }
  const btn = $('#recInterpretar');
  btn.disabled = true;
  try {
    if ($('#recIaTexto').checked) {
      $('#recEstado1').textContent = 'La IA está ordenando la receta…';
      try {
        const r = await llamarLector('/texto', { texto: t });
        $('#recEstado1').textContent = '';
        mostrarRevisionReceta(r.receta, 'Interpretada con IA. Repásala antes de guardarla.');
        return;
      } catch (err) {
        $('#recEstado1').textContent = 'La IA no ha podido (' + err.message + '). Se interpreta sin IA.';
      }
    }
    const rec = parsearTextoReceta(t);
    if (!rec.ingredientes.length && !rec.pasos.length) {
      $('#recEstado1').textContent = 'No he sabido separar ingredientes y pasos. Comprueba que el texto incluye «Ingredientes» y «Elaboración».';
      return;
    }
    mostrarRevisionReceta(rec, rec.ingredientes.length ? '' : 'No se han distinguido los ingredientes. Revísalo antes de guardar.');
  } finally {
    btn.disabled = false;
  }
}
async function recetaDesdePdf(file, docExistente = null) {
  if (!file && !docExistente) return;
  $('#recEstado1').textContent = 'Leyendo el PDF…';
  try {
    const blob = file || await descargarPdf(docExistente.filePath);
    // Como convertirPdf de la clásica: primeras 8 páginas con saltos de línea.
    const pdfjs = await import('./pdfjs/pdf.min.mjs');
    pdfjs.GlobalWorkerOptions.workerSrc = new URL('./pdfjs/pdf.worker.min.mjs', import.meta.url).href;
    const pdf = await pdfjs.getDocument({ data: await blob.arrayBuffer() }).promise;
    let textoPdf = '';
    for (let i = 1; i <= Math.min(pdf.numPages, 8); i++) {
      const page = await pdf.getPage(i);
      const tc = await page.getTextContent();
      let lastY = null;
      for (const it of tc.items) {
        if (!('str' in it)) continue;
        const y = it.transform[5];
        if (lastY !== null && Math.abs(y - lastY) > 2 && !textoPdf.endsWith('\n')) textoPdf += '\n';
        textoPdf += it.str;
        if (it.hasEOL) textoPdf += '\n';
        lastY = y;
      }
      textoPdf += '\n';
    }
    textoPdf = textoPdf.replace(/[ \t]+\n/g, '\n').replace(/\n{3,}/g, '\n\n').trim();
    if (textoPdf.replace(/\s/g, '').length < 40) {
      $('#recEstado1').textContent = 'Este PDF es una foto o un escaneo y no tiene texto que se pueda leer. Usa «Pegando el texto» escribiendo la receta a mano.';
      return;
    }
    let rec = null;
    let aviso = 'Leída del PDF. Repasa ingredientes y pasos antes de guardar.';
    try {
      rec = (await llamarLector('/texto', { texto: textoPdf })).receta;
      aviso = 'Ordenada con IA a partir del PDF. Repásala antes de guardar.';
    } catch { rec = null; }
    if (!rec) rec = parsearTextoReceta(textoPdf, docExistente?.title || tituloDeArchivo(file?.name || ''));
    if (!rec.ingredientes.length && !rec.pasos.length) {
      rec.pasos = textoPdf.split('\n').map(s => s.trim()).filter(Boolean);
      aviso = 'No se han distinguido ingredientes y pasos. Está todo el texto en «Elaboración»: mueve los ingredientes a su recuadro.';
    }
    if (docExistente) {
      rec.titulo = docExistente.title;
      rec.descripcion = docExistente.desc || rec.descripcion || '';
      rec.etiquetas = [...new Set([...(docExistente.tags || []), ...(rec.etiquetas || [])])];
      recetaFormState.editId = docExistente.id;
      $('#recetaTitulo').textContent = 'Pasar a ficha de receta';
      mostrarRevisionReceta(rec, aviso + ' El PDF se queda adjunto a la ficha.');
      $('#rSub').value = docExistente.sub || rec.categoria || clasificarReceta(rec);
      $('#rCentro').value = docExistente.centro || 'ambos';
    } else {
      mostrarRevisionReceta(rec, aviso);
    }
    $('#recEstado1').textContent = '';
  } catch (err) {
    $('#recEstado1').textContent = 'No se pudo leer el PDF: ' + err.message;
  }
}
async function guardarRecetaFormulario() {
  const ingredientes = lineasTextoReceta($('#rIng').value);
  const pasos = lineasTextoReceta($('#rPasos').value);
  if (!$('#rTitulo').value.trim()) {
    $('#recEstado2').textContent = 'Ponle un título a la receta.';
    return;
  }
  if (!ingredientes.length && !pasos.length) {
    $('#recEstado2').textContent = 'La receta no tiene ingredientes ni pasos.';
    return;
  }
  const datos = datosRecetaFormulario({
    title: $('#rTitulo').value, sub: $('#rSub').value, centro: $('#rCentro').value,
    raciones: $('#rRac').value, tiempoPrep: $('#rPrep').value, tiempoCoc: $('#rCoc').value,
    tiempoTotal: $('#rTotal').value, ingredientes, pasos,
    alergenos: [...recetaFormState.alg], tags: $('#rTags').value, desc: $('#rDesc').value,
    imagen: $('#rImg').value, url: $('#rUrlFuente').value,
    sitio: recetaFormState.fuente.sitio, autor: recetaFormState.fuente.autor,
  });
  if (!centroPermitidoPermiso(permiso, datos.centro)) {
    $('#recEstado2').textContent = 'Tu cuenta no puede guardar en ese centro.';
    return;
  }
  const btn = $('#recetaGuardar');
  btn.disabled = true;
  try {
    if (recetaFormState.editId) {
      const original = docPorId(recetaFormState.editId);
      const cambios = camposCambiados(original, datos);
      if (Object.keys(cambios).length) {
        await escribirFirestore('documentos', recetaFormState.editId, { ...cambios, ...selloEdicion() });
      }
    } else {
      await escribirFirestore('documentos', nuevoId(), { ...datos, ...selloCreacion() });
    }
    $('#recetaDialogo').close();
    vista = 'recetas';
    await recargar(`Receta «${datos.title}» guardada en ${nombreSubReceta(datos.sub)}. Ya se ve en la Biblioteca clásica.`);
  } catch (err) {
    $('#recEstado2').textContent = 'No se pudo guardar: ' + err.message;
  } finally {
    btn.disabled = false;
  }
}

// ---- Eventos, planning y preparaciones ----
function tablaFilasHtml(filas) {
  return `<div class="provTabla"><table class="tablaSimple"><thead><tr><th>Plato</th><th>Servicio</th><th class="r">Cantidad</th></tr></thead><tbody>`
    + filas.map(f => f.g
      ? `<tr class="g"><td colspan="3">${esc(f.g)}</td></tr>`
      : `<tr><td>${esc(f.n)}</td><td>${esc(f.sv || '')}</td><td class="r"><b>${esc(String(f.q))}</b></td></tr>`).join('')
    + '</tbody></table></div>';
}
function tarjetaEventoHtml(e) {
  const k = [e.hora, e.serv].filter(Boolean).join(' · ');
  const pax = `${e.pax || 0} pax${e.paxNota ? ' · ' + e.paxNota : ''}${e.ninos ? ` + ${e.ninos} niños` : ''}`;
  const porSec = SECS_EVENTO.map(s => {
    const ls = (e.platos || []).filter(l => l.s === s.id);
    return ls.length ? `<b>${esc(s.n)}</b> ${ls.map(l => esc(l.n)).join(' · ')}` : '';
  }).filter(Boolean);
  const cnt = (e.platos || []).filter(tieneRecuento)
    .map(l => `<span>${esc(nombreCortoPlato(l.n))} <b>${esc(String(l.c))}</b></span>`).join('');
  const g = gastoEventoCalc(e, pedidosRaw);
  return `<button type="button" class="tarjeta evTarjeta" data-evento="${esc(e.id)}">
    <span class="fuente">${esc(k || 'Servicio')}${centroFiltro() === 'todos' ? ' · ' + esc(nombreCentro(e.centro || 'guadiana')) : ''}</span>
    <h2>${esc(e.cliente)} <small>${esc(pax)}</small></h2>
    ${cnt ? `<div class="cnt">${cnt}</div>` : ''}
    <div class="meta">${porSec.join('<br>') || 'Sin platos todavía'}</div>
    ${(e.parts || []).length ? `<div class="al">${e.parts.map(esc).join(' · ')}</div>` : ''}
    ${(e.pend || []).length ? `<div class="pe">⚠ ${e.pend.map(esc).join(' · ')}</div>` : ''}
    ${puedeEditar() && g.pedidos ? `<div class="gasto">Gasto asignado estimado ${esc(eur(g.estimado))}${g.porPax !== null ? ` · ${esc(eur(g.porPax))}/pax` : ''}${g.apuntado !== null ? ` · apuntado ${esc(eur(g.apuntado))}` : ''} (${g.pedidos} pedido(s))</div>` : ''}
  </button>`;
}
function resumenSemanaHtml(evs) {
  const filas = [...filasResumenEventos(evs, pctEleccion), ...filasPanEventos(evs, true)];
  let gasto = '';
  if (puedeEditar() && evs.length) {
    const ids = new Set(evs.map(e => e.id));
    const asignados = pedidosRaw.filter(p => ids.has(p.eventoId) && p.estado !== 'preparado');
    const ini = evs[0].fecha, fin = evs[evs.length - 1].fecha;
    const sinAsignar = pedidosRaw.filter(p => !p.eventoId && p.estado !== 'preparado'
      && p.entregaISO >= ini && p.entregaISO <= fin);
    const total = asignados.reduce((s, p) => s + (p.total || 0), 0);
    const apuntado = asignados.filter(p => p.importeApuntadoTotal != null)
      .reduce((s, p) => s + p.importeApuntadoTotal, 0);
    const pax = evs.reduce((s, e) => s + evTotalPax(e), 0);
    gasto = `<h3 class="hoySeccion">Gasto de la semana</h3><p>${asignados.length
      ? `Asignado a eventos, estimado: <b>${esc(eur(total))}</b>${pax ? ` · ${esc(eur(total / pax))}/pax` : ''}${apuntado ? ` · apuntado ${esc(eur(apuntado))}` : ''} (${asignados.length} pedido(s)).`
      : 'Ningún pedido asignado a los eventos de esta semana todavía.'}
      ${sinAsignar.length ? `<br>Sin asignar con entrega esta semana: ${sinAsignar.map(p => `${esc(p.prov)} (${p.total ? esc(eur(p.total)) : 'sin importe'})`).join(' · ')}.` : ''}</p>`;
  }
  return `<section class="panel"><h2>Servicios de la semana</h2>
    <div class="provTabla"><table class="tablaSimple"><thead><tr><th>Día</th><th>Servicio</th><th class="r">Pax</th></tr></thead><tbody>
    ${evs.map(e => `<tr><td>${esc(diaEvento(e.fecha))}${e.hora ? ' · ' + esc(e.hora) : ''}</td><td>${esc(e.cliente)}${e.serv ? ` <span class="meta">· ${esc(e.serv)}</span>` : ''}</td><td class="r"><b>${e.pax || 0}${e.ninos ? ' + ' + e.ninos : ''}</b></td></tr>`).join('')}
    <tr class="g"><td colspan="2">Total · ${evs.length} servicio(s)</td><td class="r">${evs.reduce((s, e) => s + evTotalPax(e), 0)} pax</td></tr>
    </tbody></table></div>
    <h3 class="hoySeccion">Resumen de platos</h3>
    <p class="meta">${esc(notaCalculoEventos(evs, pctEleccion))}</p>
    ${tablaFilasHtml(filas)}${gasto}</section>`;
}
function pintarEventos() {
  pintarCuenta();
  if (!sesion?.refreshToken) {
    $('#lista').innerHTML = `<div class="vacio"><b>Eventos y preparaciones</b>
      <p>Entra en Biblioteca para ver el planning de cada hotel, las tareas de preparación y el gasto por evento.</p>
      <button class="primario" data-accion="entrar">Entrar en Biblioteca</button></div>`;
    return;
  }
  if (vista === 'preparaciones') vistaEventos = 'prep';
  else if (vistaEventos === 'prep') vistaEventos = 'eventos';
  const fin = sumaDiasIso(semanaEventos, 6);
  const evs = eventosSemana(eventos, semanaEventos, centroFiltro());
  const cab = `<section class="panel">
    <div class="panelCab"><h2>${vistaEventos === 'prep' ? 'Preparaciones' : 'Eventos'}</h2>
    <span class="meta">${centroFiltro() === 'todos' ? 'Ambos hoteles' : esc(nombreCentro(centroFiltro()))} · se actualiza solo cada 15 segundos</span></div>
    ${sinConexion ? '<div class="avisoSinConexion">Sin conexión: última copia leída en este aparato.</div>' : ''}
    <div class="semanaNav">
      <button type="button" data-semana="-7">‹ Semana anterior</button>
      <b>${esc(diaEvento(semanaEventos))} – ${esc(diaLargoEvento(fin))}</b>
      <button type="button" data-semana="7">Semana siguiente ›</button>
      <button type="button" data-semana="hoy">Esta semana</button>
      <label style="margin:0">Principales a elegir <input id="evPct" type="number" min="1" max="200" value="${pctEleccion}" style="width:70px"> %</label>
    </div>
    <div class="panelAcciones">
      ${[['eventos', 'Eventos'], ['resumen', 'Resumen de platos'], ['prep', 'Preparaciones']]
        .map(([v, n]) => `<button type="button" data-vista-eventos="${v}" class="${vistaEventos === v ? 'primario' : ''}">${n}</button>`).join('')}
      ${puedeEditar() ? '<button type="button" class="primario" data-accion46="nuevo-evento">Nuevo evento</button>' : '<span class="meta">Tu cuenta es de solo lectura.</span>'}
      <button type="button" data-accion46="imprimir-planning" ${evs.length ? '' : 'disabled'}>${vistaEventos === 'prep' ? 'Imprimir preparaciones' : 'Imprimir planning'}</button>
    </div></section>`;
  let cuerpo = '';
  if (vistaEventos === 'prep') {
    cuerpo = preparacionesHtml();
  } else if (!evs.length) {
    cuerpo = `<div class="vacio"><b>Sin eventos esta semana</b><p>${puedeEditar() ? 'Pulsa «Nuevo evento» para añadir uno.' : 'No hay servicios en esta semana y centro.'}</p></div>`;
  } else if (vistaEventos === 'resumen') {
    cuerpo = resumenSemanaHtml(evs);
  } else {
    cuerpo = [...new Set(evs.map(e => e.fecha))].map(f => {
      const ds = evs.filter(e => e.fecha === f);
      return `<div class="evDia"><h3>${esc(diaLargoEvento(f))} · ${ds.length} servicio(s) · ${ds.reduce((s, e) => s + evTotalPax(e), 0)} pax</h3></div>`
        + ds.map(tarjetaEventoHtml).join('');
    }).join('');
  }
  $('#lista').innerHTML = cab + cuerpo;
  $('#evPct')?.addEventListener('change', e => {
    pctEleccion = Math.max(1, Math.min(200, parseInt(e.target.value, 10) || 60));
    localStorage.setItem('platario.evPct', String(pctEleccion));
    pintar();
  });
}

function datosPrepActuales() {
  return {
    eventos, prepFichas, prepTareas,
    semanaIso: semanaEventos, centro: centroFiltro(), pct: pctEleccion,
  };
}
function filaTareaHtml(t) {
  const des = desgloseTareaPrep(t);
  const movida = !t.manual && t.fecha !== t.fechaOrig;
  return `<div class="tareaFila ${t.hecho ? 'hecho' : ''} ${t.sug ? 'sug' : ''}" data-tarea="${esc(t.key)}">
    <button type="button" class="ck" data-tarea-hecha aria-label="Hecho" ${puedeEditar() ? '' : 'disabled'}>${t.hecho ? '✓' : ''}</button>
    <button type="button" class="tx" data-tarea-editar style="border:0;text-align:left;background:none;padding:4px 0">
      ${esc(t.n)}${t.pase ? ' <i>al pase</i>' : ''}${movida ? ' <i>movida</i>' : ''}
      ${des ? `<small>${esc(des)}</small>` : ''}</button>
    <b>${esc(qTareaPrep(t))}</b></div>`;
}
function bloquesTareasHtml(mapa) {
  return [...mapa.entries()].map(([g, ls]) =>
    `<h3 class="hoySeccion">${esc(g)}</h3>${ls.map(filaTareaHtml).join('')}`).join('');
}
let prepActual = null; // { tareas, compras, atrasadas }
function preparacionesHtml() {
  const datos = datosPrepActuales();
  const { tareas, compras, sinFicha, platos } = calcularPreparaciones(datos);
  const hoy = hoyIsoLocal();
  const semanaDeHoy = hoy >= semanaEventos && hoy <= sumaDiasIso(semanaEventos, 6);
  const atrasadas = semanaDeHoy ? tareasAtrasadasCalc(datos, hoy) : [];
  prepActual = { tareas, compras, atrasadas };
  const evs = eventosSemana(eventos, semanaEventos, centroFiltro());
  let h = '';
  if (atrasadas.length) {
    h += `<section class="panel"><h2>Quedó sin hacer (${atrasadas.length})</h2>
      <p class="meta">Tareas de días anteriores sin marcar. Pásalas a hoy, márcalas si ya se hicieron o quítalas.</p>
      ${atrasadas.map(t => `<div class="tareaFila ${t.sug ? 'sug' : ''}" data-pendiente="${esc(t.key)}">
        <span class="meta">${esc(diaCortoIso(t.fecha))}</span>
        <span class="tx">${esc(t.n)}<small>${esc(grupoDestinoPrep(t))}</small></span>
        <span><b>${esc(qTareaPrep(t))}</b>
        ${puedeEditar() ? `<button type="button" data-pend-accion="hoy">A hoy</button>
        <button type="button" data-pend-accion="hecha">✓ Hecha</button>
        <button type="button" data-pend-accion="quitar" aria-label="Quitar">✕</button>` : ''}</span></div>`).join('')}
      ${atrasadas.length > 1 && puedeEditar() ? `<div class="panelAcciones"><button type="button" class="primario" data-pend-accion="todas">Pasar las ${atrasadas.length} a hoy</button></div>` : ''}
      </section>`;
  }
  if (platos.length) {
    const sugeridas = platos.filter(p => p.ficha?.sug);
    h += `<section class="panel"><h2>Fichas de los platos de la semana</h2>
      <p class="meta">Pulsa un plato para ver o editar sus elaboraciones. En naranja, sin ficha; en gris, sugerida por revisar.</p>
      <div>${platos.map(p => `<button type="button" class="pchip ${!p.ficha ? 'sin' : p.ficha.sug ? 'sug' : 'ok'}" data-plato-prep="${esc(p.n)}">${esc(p.n)}</button>`).join('')}</div>
      ${sinFicha.length || sugeridas.length ? `<p class="meta">${sinFicha.length ? `<b>${sinFicha.length}</b> sin ficha (no generan tareas)` : ''}${sinFicha.length && sugeridas.length ? ' · ' : ''}${sugeridas.length ? `<b>${sugeridas.length}</b> con ficha sugerida: sus tareas salen en gris` : ''}</p>` : ''}
      </section>`;
  }
  if (compras.length) {
    const pend = compras.filter(c => !c.enviado).length;
    h += `<section class="panel"><h2>Lo que compras hecho</h2>
      <div class="provTabla"><table class="tablaSimple"><thead><tr><th>Producto</th><th>Para</th><th>Proveedor</th><th class="r">Cantidad</th></tr></thead><tbody>
      ${compras.map(c => `<tr><td>${esc(c.n)}${c.enviado ? ' <i>en la lista</i>' : ''}</td>
        <td>${esc([...new Set(c.dest.map(d => `${d.cli} · ${diaCortoIso(d.fecha)}`))].join(' + '))}</td>
        <td>${esc(c.prov || '—')}</td><td class="r"><b>${c.q}${c.uds ? ' uds' : ''}</b></td></tr>`).join('')}
      </tbody></table></div>
      ${puedeEditar() ? `<div class="panelAcciones"><button type="button" class="primario" data-accion46="prep-a-compra" ${pend ? '' : 'disabled'}>${pend ? `Pasar ${pend} a la lista de la compra` : 'Todo pasado a la lista'}</button></div>` : ''}
      </section>`;
  }
  for (let i = 0; i < 7; i++) {
    const f = sumaDiasIso(semanaEventos, i);
    const servs = evs.filter(e => e.fecha === f);
    const { hoy: hoyMap, adel } = tareasDelDiaPrep(tareas, f);
    if (!servs.length && !hoyMap.size && !adel.size) continue;
    const parts = servs.flatMap(e => (e.parts || []).map(p => `${e.cliente}: ${p}`));
    h += `<section class="panel"><div class="panelCab"><h2>${esc(diaLargoEvento(f))}</h2>
      <span class="meta">${servs.length ? esc(servs.map(e => `${e.hora ? e.hora + ' · ' : ''}${e.cliente} ${evTotalPax(e)}`).join(' · ')) : 'sin servicio · día de preparación'}</span>
      ${puedeEditar() ? `<button type="button" data-tarea-nueva="${f}">+ Tarea</button>` : ''}</div>
      <h3 class="hoySeccion">Hoy al pase</h3>${hoyMap.size ? bloquesTareasHtml(hoyMap) : '<p class="meta">—</p>'}
      ${parts.length ? `<p class="al" style="color:#9a3412;font-weight:700">${parts.map(esc).join(' · ')}</p>` : ''}
      <h3 class="hoySeccion">Adelantar</h3>${adel.size ? bloquesTareasHtml(adel) : '<p class="meta">—</p>'}
      </section>`;
  }
  return h || '<div class="vacio"><b>Sin eventos ni tareas esta semana</b><p>Crea un evento y define las preparaciones de sus platos.</p></div>';
}

async function pasarPrepACompra() {
  if (!exigirSesionEdicion('pasar a la lista de la compra')) return;
  const pend = (prepActual?.compras || []).filter(c => !c.enviado);
  if (!pend.length) return;
  try {
    for (const c of pend) {
      const centros = [...new Set(c.centros)];
      const cen = centros.length === 1 ? centros[0] : 'ambos';
      const para = [...new Set(c.dest.map(d => `${d.cli} ${diaCortoIso(d.fecha)}`))].join(', ');
      const t = `${c.n} — ${c.q} ${c.uds ? 'uds' : 'rac.'}${c.prov ? ' · ' + c.prov : ''} (${para})`;
      await escribirFirestore('compra', nuevoId(), {
        t: t.slice(0, 200), c: cen, hecho: false, por: sesion?.email || '', createdAt: new Date(),
      });
      const k = `compra|${semanaEventos}|${c.k}`;
      await escribirFirestore('prepTareas', idSeguroPrep(k), { k, enviado: true });
    }
    await refrescarEnVivo().catch(() => {});
    pintar();
    estado(`${pend.length} producto(s) añadidos a la lista de la compra.`);
  } catch (err) {
    estado('No se pudo pasar a la lista: ' + err.message);
  }
}

// ---- Formulario de evento ----
let evForm = null; // { id|null, original, platos:[] }
function pintarPlatosEvento() {
  $('#evPlatos').innerHTML = evForm.platos.map((l, i) => `
    <div class="plFila" data-i="${i}">
      <select data-k="s" aria-label="Sección">${SECS_EVENTO.map(s =>
        `<option value="${s.id}" ${s.id === l.s ? 'selected' : ''}>${s.n}</option>`).join('')}</select>
      <input data-k="n" maxlength="200" value="${esc(l.n || '')}" placeholder="Plato" aria-label="Plato">
      <input data-k="a" maxlength="80" value="${esc(l.a || '')}" placeholder="Alérgenos" aria-label="Alérgenos">
      <input data-k="c" type="number" min="0" max="5000" inputmode="numeric" value="${tieneRecuento(l) ? esc(String(l.c)) : ''}" placeholder="auto" aria-label="Recuento">
      <input data-k="u" type="number" min="1" max="50" inputmode="numeric" value="${l.u && +l.u > 1 ? esc(String(l.u)) : ''}" placeholder="1 ud" aria-label="Unidades por comensal">
      <button type="button" data-quitar-plato="${i}" aria-label="Quitar plato">✕</button>
    </div>`).join('') || '<p class="meta">Aún no hay platos. Añádelos uno a uno o pega el menú como texto.</p>';
  $('#evPlatos').querySelectorAll('.plFila').forEach(fila => {
    const l = evForm.platos[+fila.dataset.i];
    fila.querySelectorAll('[data-k]').forEach(inp => inp.addEventListener(
      inp.tagName === 'SELECT' ? 'change' : 'input', () => { l[inp.dataset.k] = inp.value; }));
  });
}
function abrirEvento(id = null, copia = null) {
  const e = copia || (id ? eventoPorId(id) : null);
  if (id && !e) { estado('Ese evento ya no está; recarga.'); return; }
  if (!puedeEditar() && e) {
    // Solo lectura: se ve el detalle sin poder guardar.
  } else if (!exigirSesionEdicion('crear o editar eventos')) return;
  evForm = { id: copia ? null : id, original: copia ? null : e, platos: (e?.platos || []).map(l => ({ ...l })) };
  $('#evTitulo').textContent = copia ? 'Nuevo evento (copia)' : id ? 'Editar evento' : 'Nuevo evento';
  const g = e && !copia ? gastoEventoCalc(e, pedidosRaw) : null;
  $('#evGastoInfo').textContent = g?.pedidos
    ? `Gasto asignado estimado ${eur(g.estimado)}${g.porPax !== null ? ` · ${eur(g.porPax)}/pax` : ''}${g.apuntado !== null ? ` · apuntado ${eur(g.apuntado)}` : ''} (${g.pedidos} pedido(s)). Se asigna al hacer el pedido.`
    : '';
  $('#evCentro').innerHTML = opcionesCentro(true);
  const hoy = hoyIsoLocal();
  $('#evFecha').value = e ? (copia ? '' : e.fecha)
    : (hoy >= semanaEventos && hoy <= sumaDiasIso(semanaEventos, 6) ? hoy : semanaEventos);
  $('#evHora').value = e?.hora || '';
  $('#evServ').value = e?.serv || 'Comida';
  $('#evCliente').value = e?.cliente || '';
  $('#evCentro').value = e?.centro || (centroFiltro() !== 'todos' ? centroFiltro() : 'guadiana');
  if (![...$('#evCentro').options].some(o => o.value === $('#evCentro').value)) $('#evCentro').selectedIndex = 0;
  $('#evPax').value = e?.pax ?? '';
  $('#evPaxNota').value = e?.paxNota || '';
  $('#evNinos').value = e?.ninos || '';
  $('#evPan').checked = e ? Boolean(e.pan) : true;
  const menus = biblioteca.filter(d => d.cat === 'menus')
    .sort((a, b) => String(a.title).localeCompare(String(b.title), 'es'));
  $('#evMenu').innerHTML = '<option value="">— Ninguno —</option>' + menus.map(d =>
    `<option value="${esc(d.id)}">${esc(d.title)} · ${esc(nombreCentro(d.centro || 'guadiana'))}</option>`).join('');
  $('#evMenu').value = menus.some(d => d.id === e?.menuId) ? e.menuId : '';
  $('#evMenuVer').disabled = !$('#evMenu').value;
  $('#evParts').value = (e?.parts || []).join('\n');
  $('#evPend').value = (e?.pend || []).join('\n');
  $('#evSala').value = e?.sala || '';
  $('#evPega').hidden = true;
  $('#evPegaTxt').value = '';
  $('#evBorrar').style.display = evForm.id && puedeEditar() ? '' : 'none';
  $('#evDuplicar').style.display = evForm.id ? '' : 'none';
  $('#evGuardar').style.display = puedeEditar() ? '' : 'none';
  $('#evEstado').textContent = puedeEditar() ? '' : 'Tu cuenta es de solo lectura: puedes verlo, no cambiarlo.';
  pintarPlatosEvento();
  $('#eventoDialogo').showModal();
}
async function guardarEventoFormulario() {
  const datos = datosEventoFormulario({
    fecha: $('#evFecha').value, hora: $('#evHora').value, serv: $('#evServ').value,
    cliente: $('#evCliente').value, centro: $('#evCentro').value,
    pax: $('#evPax').value, paxNota: $('#evPaxNota').value, ninos: $('#evNinos').value,
    pan: $('#evPan').checked, menuId: $('#evMenu').value, platos: evForm.platos,
    parts: $('#evParts').value, pend: $('#evPend').value, sala: $('#evSala').value,
  });
  if (!/^\d{4}-\d{2}-\d{2}$/.test(datos.fecha)) {
    $('#evEstado').textContent = 'Pon la fecha del evento.';
    return;
  }
  if (!datos.cliente) {
    $('#evEstado').textContent = 'Pon el nombre del cliente o del evento.';
    return;
  }
  if (!centroPermitidoPermiso(permiso, datos.centro)) {
    $('#evEstado').textContent = 'Tu cuenta no puede guardar en ese centro.';
    return;
  }
  datos.por = sesion?.email || '';
  const btn = $('#evGuardar');
  btn.disabled = true;
  try {
    if (evForm.id) {
      const cambios = camposCambiados(evForm.original, datos);
      if (Object.keys(cambios).length) {
        await escribirFirestore('eventos', evForm.id, { ...cambios, ...selloEdicion() });
      }
    } else {
      await escribirFirestore('eventos', nuevoId(), { ...datos, ...selloCreacion() });
    }
    semanaEventos = lunesDeIso(datos.fecha);
    $('#eventoDialogo').close();
    vista = 'eventos';
    vistaEventos = 'eventos';
    await recargar(`Evento «${datos.cliente}» guardado. Ya se ve en la Biblioteca clásica.`);
  } catch (err) {
    $('#evEstado').textContent = 'No se pudo guardar el evento: ' + err.message;
  } finally {
    btn.disabled = false;
  }
}
function tarjetaEventoImprimir(e, n) {
  const k = [diaEvento(e.fecha), e.serv, e.hora].filter(Boolean).join(' · ');
  const sub = [`${e.pax || 0} pax${e.paxNota ? ' (' + e.paxNota + ')' : ''}`,
    e.ninos ? `${e.ninos} niños` : ''].filter(Boolean).join(' + ');
  const cnt = (e.platos || []).filter(l => tieneRecuento(l) && (l.s === 'eleccion' || l.s === 'principal'));
  let h = `<h2>${n} · ${esc(k)} — ${esc(e.cliente)} <small>· ${esc(sub)}</small></h2>`;
  if (cnt.length) {
    h += `<p>${cnt.map(l => `${esc(nombreCortoPlato(l.n))} <b>${esc(String(l.c))}</b>`).join(' · ')}</p>`;
  }
  if ((e.parts || []).length) h += `<p class="al">Particularidades: ${e.parts.map(esc).join(' · ')}</p>`;
  for (const s of SECS_EVENTO) {
    const ls = (e.platos || []).filter(l => l.s === s.id);
    if (!ls.length) continue;
    h += `<h3>${esc(s.n)}</h3><ul>${ls.map(l =>
      `<li>${esc(l.n)}${l.a ? ` <span class="meta">(${esc(l.a)})</span>` : ''}</li>`).join('')}</ul>`;
  }
  if ((e.pend || []).length) h += `<p class="pe">⚠ Pendiente: ${e.pend.map(esc).join(' · ')}</p>`;
  if (e.sala) h += `<p>Sala: ${esc(e.sala)}</p>`;
  return h;
}
function imprimirPlanning() {
  const evs = eventosSemana(eventos, semanaEventos, centroFiltro());
  if (!evs.length) return;
  if (vistaEventos === 'prep') return imprimirPreparaciones(evs);
  const dias = [...new Set(evs.map(e => e.fecha))];
  let html = dias.map(f => {
    const ds = evs.filter(e => e.fecha === f);
    return `<div class="pag"><h1>${esc(diaLargoEvento(f))}</h1>
      <p class="meta">Cocina${centroFiltro() === 'todos' ? '' : ' · ' + esc(nombreCentro(centroFiltro()))} · ${ds.length} servicio(s) · ${ds.reduce((s, e) => s + evTotalPax(e), 0)} pax</p>
      ${ds.map((e, i) => tarjetaEventoImprimir(e, i + 1)).join('')}
      <h2>Resumen de platos · ${esc(diaEvento(f))}</h2>
      <p class="meta">${esc(notaCalculoEventos(ds, pctEleccion))}</p>
      ${tablaFilasHtml(filasResumenEventos(ds, pctEleccion))}</div>`;
  }).join('');
  html += `<div class="pag"><h1>Resumen de la semana</h1>
    <p class="meta">${esc(diaEvento(dias[0]))} – ${esc(diaEvento(dias[dias.length - 1]))} · ${evs.reduce((s, e) => s + evTotalPax(e), 0)} pax</p>
    <h2>Resumen de platos · semana</h2>
    <p class="meta">${esc(notaCalculoEventos(evs, pctEleccion))}</p>
    ${tablaFilasHtml([...filasResumenEventos(evs, pctEleccion), ...filasPanEventos(evs, true)])}</div>`;
  imprimirHtml(html + pieImprimir);
}
function imprimirPreparaciones(evs) {
  const { tareas, compras } = calcularPreparaciones(datosPrepActuales());
  let html = `<h1>Calendario de preparaciones</h1>
    <p class="meta">Cocina${centroFiltro() === 'todos' ? '' : ' · ' + esc(nombreCentro(centroFiltro()))} · ${esc(diaEvento(semanaEventos))} – ${esc(diaLargoEvento(sumaDiasIso(semanaEventos, 6)))}</p>`;
  if (compras.length) {
    html += `<h2>Lo que compras hecho</h2><table><thead><tr><th>Producto</th><th>Para</th><th>Proveedor</th><th class="r">Cantidad</th></tr></thead><tbody>
      ${compras.map(c => `<tr><td>${esc(c.n)}</td><td>${esc([...new Set(c.dest.map(d => `${d.cli} · ${diaCortoIso(d.fecha)}`))].join(' + '))}</td><td>${esc(c.prov || '—')}</td><td class="r"><b>${c.q}${c.uds ? ' uds' : ''}</b></td></tr>`).join('')}
      </tbody></table>`;
  }
  const fila = t => `<div>${t.hecho ? '✓' : '☐'} ${esc(t.n)}${t.pase ? ' <i>al pase</i>' : ''}${desgloseTareaPrep(t) ? ` <span class="meta">${esc(desgloseTareaPrep(t))}</span>` : ''} <b>${esc(qTareaPrep(t))}</b></div>`;
  const bloques = mapa => [...mapa.entries()].map(([g, ls]) =>
    `<h3>${esc(g)}</h3>${ls.map(fila).join('')}`).join('') || '<p class="meta">—</p>';
  for (let i = 0; i < 7; i++) {
    const f = sumaDiasIso(semanaEventos, i);
    const servs = evs.filter(e => e.fecha === f);
    const { hoy, adel } = tareasDelDiaPrep(tareas, f);
    if (!servs.length && !hoy.size && !adel.size) continue;
    const parts = servs.flatMap(e => (e.parts || []).map(p => `${e.cliente}: ${p}`));
    html += `<div class="pag"><h1>${esc(diaLargoEvento(f))}</h1>
      <p class="meta">${servs.length ? esc(servs.map(e => `${e.hora ? e.hora + ' · ' : ''}${e.cliente} ${evTotalPax(e)}`).join(' · ')) : 'sin servicio · día de preparación'}</p>
      <h2>Hoy al pase</h2>${bloques(hoy)}
      ${parts.length ? `<p class="al">${parts.map(esc).join(' · ')}</p>` : ''}
      <h2>Adelantar</h2>${bloques(adel)}</div>`;
  }
  html += '<p class="meta">Las tareas en gris salen de fichas sugeridas que aún no has revisado.</p>';
  imprimirHtml(html + pieImprimir);
}

// ---- Ficha de preparación y tarea ----
let pfForm = null; // { nombre, clave, elab:[] }
function pintarElabForm() {
  $('#pfElab').innerHTML = pfForm.elab.map((x, i) => `
    <div class="elFila" data-i="${i}">
      <input data-k="n" maxlength="120" value="${esc(x.n || '')}" placeholder="Elaboración (ej. Pilpil de tomate)" aria-label="Elaboración">
      <select data-k="a" aria-label="Cuándo">${CUANDO_PREP.map(c =>
        `<option value="${c.id}" ${c.id === (x.a || 'd1') ? 'selected' : ''}>${c.n}</option>`).join('')}</select>
      <label style="margin:0"><input type="checkbox" data-k="compra" ${x.compra ? 'checked' : ''} style="width:auto"> Lo compro hecho</label>
      <input data-k="prov" maxlength="80" value="${esc(x.prov || '')}" placeholder="Proveedor" aria-label="Proveedor">
      <button type="button" data-quitar-elab="${i}" aria-label="Quitar elaboración">✕</button>
    </div>`).join('') || '<p class="meta">Sin elaboraciones: el plato no generará tareas.</p>';
  $('#pfElab').querySelectorAll('.elFila').forEach(fila => {
    const x = pfForm.elab[+fila.dataset.i];
    fila.querySelectorAll('[data-k]').forEach(inp => inp.addEventListener(
      inp.type === 'checkbox' || inp.tagName === 'SELECT' ? 'change' : 'input',
      () => { x[inp.dataset.k] = inp.type === 'checkbox' ? inp.checked : inp.value; }));
  });
}
function abrirFichaPrep(nombre) {
  const ficha = prepFichas.find(f => f.clave === claveNombre(nombre));
  pfForm = {
    nombre: ficha?.plato || nombre,
    clave: claveNombre(nombre),
    elab: ficha ? (ficha.elab || []).map(x => ({ ...x }))
      : [{ n: '', a: 'd1', compra: false, prov: '' }],
  };
  $('#pfTitulo').textContent = pfForm.nombre;
  $('#pfAviso').hidden = !ficha?.sug;
  $('#pfBorrar').style.display = ficha && puedeEditar() ? '' : 'none';
  $('#pfGuardar').style.display = puedeEditar() ? '' : 'none';
  $('#pfGuardar').textContent = ficha?.sug ? 'Dar por buena y guardar' : 'Guardar';
  $('#pfEstado').textContent = puedeEditar() ? '' : 'Tu cuenta es de solo lectura.';
  pintarElabForm();
  $('#prepFichaDialogo').showModal();
}
async function guardarFichaPrep() {
  if (!exigirSesionEdicion('guardar preparaciones')) return;
  const datos = datosFichaPrep(pfForm.nombre, pfForm.elab);
  try {
    await escribirFirestore('prepFichas', idSeguroPrep(datos.clave), {
      ...datos, por: sesion?.email || '', ...selloEdicion(),
    });
    $('#prepFichaDialogo').close();
    await refrescarEnVivo().catch(() => {});
    pintar();
    estado(`Ficha de «${datos.plato}» guardada.`);
  } catch (err) {
    $('#pfEstado').textContent = 'No se pudo guardar la ficha: ' + err.message;
  }
}
let ptForm = null; // { tarea|null }
function abrirTareaPrep(tarea, fecha) {
  ptForm = { tarea: tarea || null };
  $('#ptTitulo').textContent = tarea ? (tarea.manual ? 'Tarea' : 'Tarea del calendario') : 'Nueva tarea';
  $('#ptTexto').value = tarea?.n || '';
  $('#ptCantidad').value = tarea ? qTareaPrep(tarea) : '';
  $('#ptFecha').value = tarea?.fecha || fecha || hoyIsoLocal();
  $('#ptDest').value = tarea?.manual ? (tarea.destTxt || '') : '';
  $('#ptDestWrap').style.display = tarea && !tarea.manual ? 'none' : '';
  $('#ptInfo').textContent = tarea && !tarea.manual
    ? `Sale de las fichas de: ${[...new Set(tarea.dest.map(d => `${d.cli} (${diaCortoIso(d.fecha)})`))].join(', ')}. Lo que cambies aquí solo afecta a esta tarea.`
    : '';
  $('#ptQuitar').style.display = tarea && puedeEditar() ? '' : 'none';
  $('#ptQuitar').textContent = tarea && !tarea.manual ? 'Quitar del calendario' : 'Eliminar';
  $('#ptGuardar').style.display = puedeEditar() ? '' : 'none';
  $('#ptEstado').textContent = puedeEditar() ? '' : 'Tu cuenta es de solo lectura.';
  $('#prepTareaDialogo').showModal();
}
async function guardarTareaPrep() {
  if (!exigirSesionEdicion('guardar tareas')) return;
  const txt = $('#ptTexto').value.trim().slice(0, 200);
  const q = $('#ptCantidad').value.trim().slice(0, 40);
  const f = $('#ptFecha').value;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(f)) { $('#ptEstado').textContent = 'Pon la fecha.'; return; }
  if (!txt) { $('#ptEstado').textContent = 'Escribe la tarea.'; return; }
  const t = ptForm.tarea;
  try {
    if (!t) {
      const cen = centroFiltro() === 'todos' ? 'ambos' : centroFiltro();
      await escribirFirestore('prepTareas', nuevoId(), {
        k: 'manual', manual: true, t: txt, q, fecha: f,
        dest: $('#ptDest').value.trim().slice(0, 120),
        hecho: false, c: cen, createdAt: new Date(),
      });
    } else if (t.manual) {
      await escribirFirestore('prepTareas', t.key, {
        t: txt, q, fecha: f, dest: $('#ptDest').value.trim().slice(0, 120),
      });
    } else {
      const datos = { k: t.key };
      const borrar = [];
      if (txt !== t.nOrig) datos.t = txt; else borrar.push('t');
      if (q && q !== `${t.q}${t.uds ? ' uds' : ''}`) datos.q = q; else borrar.push('q');
      if (f !== t.fechaOrig) datos.fecha = f; else borrar.push('fecha');
      await escribirFirestore('prepTareas', idSeguroPrep(t.key), datos, borrar);
    }
    $('#prepTareaDialogo').close();
    await refrescarEnVivo().catch(() => {});
    pintar();
    estado('Tarea guardada.');
  } catch (err) {
    $('#ptEstado').textContent = 'No se pudo guardar la tarea: ' + err.message;
  }
}
async function marcarTareaPrep(t) {
  if (!exigirSesionEdicion('marcar tareas')) return;
  try {
    if (t.manual) await escribirFirestore('prepTareas', t.key, { hecho: !t.hecho });
    else await escribirFirestore('prepTareas', idSeguroPrep(t.key), { k: t.key, hecho: !t.hecho });
    await refrescarEnVivo().catch(() => {});
    pintar();
  } catch (err) {
    estado('No se pudo guardar: ' + err.message);
  }
}
async function accionPendientePrep(t, accion) {
  if (!exigirSesionEdicion('mover tareas')) return;
  const hoy = hoyIsoLocal();
  try {
    if (accion === 'hoy' || accion === 'todas') {
      const lista = accion === 'todas' ? (prepActual?.atrasadas || []) : [t];
      for (const x of lista) {
        if (x.manual) await escribirFirestore('prepTareas', x.key, { fecha: hoy });
        else await escribirFirestore('prepTareas', idSeguroPrep(x.key), { k: x.key, fecha: hoy });
      }
      estado(lista.length === 1 ? 'Pasada a hoy.' : `${lista.length} tareas pasadas a hoy.`);
    } else if (accion === 'hecha') {
      await marcarTareaPrep(t);
      return;
    } else if (accion === 'quitar') {
      if (!confirm(`¿Quitar «${t.n}»? Ya no saldrá en el calendario.`)) return;
      if (t.manual) await borrarFirestore('prepTareas', t.key);
      else await escribirFirestore('prepTareas', idSeguroPrep(t.key), { k: t.key, quitada: true });
      estado('Tarea quitada.');
    }
    await refrescarEnVivo().catch(() => {});
    pintar();
  } catch (err) {
    estado('No se pudo guardar: ' + err.message);
  }
}

// ---- Informe de gasto ----
let gastoSel = { periodo: 'mes', centro: '' };
function gastoHtml() {
  const g = gastoPeriodoCalc(pedidosRaw, {
    periodo: gastoSel.periodo, centro: gastoSel.centro || centroFiltro(),
  });
  const barras = (titulo, grupos) => {
    if (!grupos.length) return '';
    const max = Math.max(...grupos.map(x => x.estimado), 1);
    return `<h3 class="gastoSec">${esc(titulo)}</h3>` + grupos.map(x =>
      `<div class="gastoFila"><span>${esc(x.k)} <small class="meta">(${x.n})</small></span>
       <span class="gastoBar"><i style="width:${Math.max(2, Math.round(x.estimado / max * 100))}%"></i></span>
       <span><b>${esc(eur(x.estimado))}</b>${x.apuntado !== null ? `<br><small class="meta">apuntado ${esc(eur(x.apuntado))}</small>` : ''}</span></div>`).join('');
  };
  const asignadoEst = g.asignados.reduce((s, p) => s + (p.total || 0), 0);
  return `<p><b>${g.n}</b> pedido(s) enviado(s) · Total estimado <b>${esc(eur(g.estimado))}</b>${g.sinPrecio ? ` <small>+ ${g.sinPrecio} línea(s) sin precio</small>` : ''}
    ${g.apuntado !== null ? `<br>Total apuntado a mano <b>${esc(eur(g.apuntado))}</b> (${g.nApuntado} pedido(s) con importe apuntado; no se mezcla con el estimado)` : ''}</p>
    ${g.n ? '' : '<p class="meta">No hay pedidos enviados en este periodo.</p>'}
    ${barras('Por proveedor', g.porProveedor)}
    ${barras('Por centro', g.porCentro)}
    ${barras('Por mes de entrega', g.porMes)}
    <h3 class="gastoSec">Coste por evento</h3>
    <p>${g.asignados.length
      ? `${g.asignados.length} pedido(s) asignado(s) a eventos · estimado ${esc(eur(asignadoEst))}. El €/pax sale en la tarjeta de cada evento.`
      : 'Ningún pedido del periodo está asignado a un evento. Asígnalos al hacer el pedido.'}</p>
    ${g.sinAsignar.length ? `<h3 class="gastoSec">Sin asignar a evento (${g.sinAsignar.length})</h3>`
      + g.sinAsignar.slice(0, 20).map(p =>
        `<div class="gastoFila"><span>${esc(p.prov)} <small class="meta">${esc(p.entregaISO ? diaCortoIso(p.entregaISO) : 'sin fecha')} · ${esc(nombreCentro(p.centro))}</small></span><span></span><span>${p.total ? esc(eur(p.total)) : '—'}</span></div>`).join('')
      + (g.sinAsignar.length > 20 ? `<p class="meta">…y ${g.sinAsignar.length - 20} más en Pedidos.</p>` : '') : ''}`;
}
function pintarGasto() {
  pintarCuenta();
  if (!sesion?.refreshToken) {
    $('#lista').innerHTML = `<div class="vacio"><b>Informe de gasto</b>
      <p>Entra en Biblioteca para ver el gasto por proveedor, centro y mes, y el coste por evento.</p>
      <button class="primario" data-accion="entrar">Entrar en Biblioteca</button></div>`;
    return;
  }
  if (!puedeEditar()) {
    $('#lista').innerHTML = '<div class="vacio"><b>Informe de gasto</b><p>Tu cuenta es de solo lectura: el informe de gasto es para admin/editor, como en la clásica.</p></div>';
    return;
  }
  if (!gastoSel.centro) gastoSel.centro = centroFiltro();
  $('#lista').innerHTML = `<section class="panel"><h2>Informe de gasto</h2>
    <p class="meta">Desde los pedidos enviados. Estimado (precios de ficha) y apuntado a mano van separados, nunca mezclados.</p>
    <div class="filaForm4">
      <label>Periodo<select id="gastoPeriodoSel">
        ${[['mes', 'Este mes'], ['mesAnterior', 'Mes anterior'], ['3', 'Últimos 3 meses'],
          ['6', 'Últimos 6 meses'], ['12', 'Últimos 12 meses'], ['todo', 'Todo']]
          .map(([v, n]) => `<option value="${v}" ${gastoSel.periodo === v ? 'selected' : ''}>${n}</option>`).join('')}
      </select></label>
      <label>Centro<select id="gastoCentroSel">
        <option value="todos" ${gastoSel.centro === 'todos' ? 'selected' : ''}>Todos los centros</option>
        ${CENTROS_APP.filter(c => centroPermitidoPermiso(permiso, c.id))
          .map(c => `<option value="${c.id}" ${gastoSel.centro === c.id ? 'selected' : ''}>${c.nombre}</option>`).join('')}
      </select></label>
    </div>
    <div id="gastoCuerpo">${gastoHtml()}</div>
    <div class="panelAcciones"><button type="button" data-accion46="imprimir-gasto">Imprimir informe</button></div>
  </section>`;
  $('#gastoPeriodoSel').addEventListener('change', e => { gastoSel.periodo = e.target.value; pintar(); });
  $('#gastoCentroSel').addEventListener('change', e => { gastoSel.centro = e.target.value; pintar(); });
}

// ---- Papelera ----
const itemsPapeleraActuales = () => itemsPapeleraCalc(borrados, {
  esAdmin: esAdmin(), email: sesion?.email || '',
});
function pintarPapelera() {
  pintarCuenta();
  if (!sesion?.refreshToken) {
    $('#lista').innerHTML = `<div class="vacio"><b>Papelera</b>
      <p>Entra en Biblioteca para ver lo eliminado. Restaurar y borrar definitivamente es solo del administrador.</p>
      <button class="primario" data-accion="entrar">Entrar en Biblioteca</button></div>`;
    return;
  }
  if (!puedeEditar()) {
    $('#lista').innerHTML = '<div class="vacio"><b>Papelera</b><p>Tu cuenta es de solo lectura.</p></div>';
    return;
  }
  const items = itemsPapeleraActuales();
  $('#lista').innerHTML = `<section class="panel"><h2>Papelera (${items.length})</h2>
    <p class="meta">${esAdmin()
      ? 'Eres administrador: puedes restaurar y borrar definitivamente.'
      : 'Solo ves lo que has eliminado tú. Restaurar y borrar definitivamente es del administrador.'}
      Lo de más de 30 días se puede limpiar definitivamente${esAdmin() ? '' : ' (admin)'}.</p>
    ${items.length ? items.map(({ nombre, d }) => {
      const dias = fechaMs(d.borradoEn)
        ? Math.floor((Date.now() - fechaMs(d.borradoEn)) / 86400000) : null;
      const cuando = fechaMs(d.borradoEn)
        ? new Date(fechaMs(d.borradoEn)).toLocaleDateString('es-ES') : '';
      return `<div class="papeleraFila"><div><b>${esc(tituloPapelera(nombre, d))}</b>
        <div class="meta">${esc(ETIQUETA_PAPELERA[nombre])}${d.centro ? ' · ' + esc(nombreCentro(d.centro)) : ''}${cuando ? ' · eliminado ' + esc(cuando) : ''}${d.borradoPor ? ' por ' + esc(d.borradoPor) : ''}${dias !== null ? ` · hace ${dias} día(s)` : ''}</div></div>
        ${esAdmin() ? `<span><button type="button" data-papelera="restaurar" data-col="${nombre}" data-id="${esc(d.id)}">Restaurar</button>
        <button type="button" data-papelera="borrar" data-col="${nombre}" data-id="${esc(d.id)}">Borrar definitivo</button></span>` : ''}
        </div>`;
    }).join('') : '<p class="meta">La papelera está vacía.</p>'}
    <div class="panelAcciones">
      ${esAdmin() ? '<button type="button" data-papelera="limpiar">Borrar definitivo lo de más de 30 días</button>' : ''}
      <button type="button" data-accion46="copia">Copia de seguridad</button>
    </div></section>`;
}
async function accionPapelera(accion, coleccion, id) {
  if (!esAdmin()) { estado('Solo un administrador puede restaurar o borrar definitivamente.'); return; }
  try {
    if (accion === 'restaurar') {
      await escribirFirestore(coleccion, id,
        { borrado: false, ...selloEdicion() }, ['borradoEn', 'borradoPor']);
      await recargar('Restaurado. Ya vuelve a verse en su sitio y en la clásica.');
    } else if (accion === 'borrar') {
      const d = (borrados[coleccion] || []).find(x => x.id === id);
      if (!confirm(`¿Borrar definitivamente «${d ? tituloPapelera(coleccion, d) : ''}»? Esto ya no se puede deshacer.`)) return;
      await borrarFirestore(coleccion, id);
      if (coleccion === 'documentos' && d) {
        if (d.filePath) borrarArchivoStorage(d.filePath);
        for (const a of d.archivos || []) if (a.path) borrarArchivoStorage(a.path);
      }
      await recargar('Borrado definitivo hecho.');
    } else if (accion === 'limpiar') {
      const viejos = viejosPapelera(itemsPapeleraActuales());
      if (!viejos.length) { estado('No hay nada con más de 30 días.'); return; }
      if (!confirm(`¿Borrar definitivamente ${viejos.length} elemento(s) con más de 30 días en la papelera?`)) return;
      let ok = 0;
      for (const { nombre, d } of viejos) {
        try {
          await borrarFirestore(nombre, d.id);
          if (nombre === 'documentos') {
            if (d.filePath) borrarArchivoStorage(d.filePath);
            for (const a of d.archivos || []) if (a.path) borrarArchivoStorage(a.path);
          }
          ok++;
        } catch { /* sigue con el resto */ }
      }
      await recargar(`Papelera limpia: ${ok} borrado(s) definitivo(s).`);
    }
  } catch (err) {
    estado('No se pudo completar: ' + err.message);
  }
}

// ---- Copia de seguridad completa y restauración ----
function coleccionesCopiaActuales() {
  return {
    documentos: [...biblioteca, ...borrados.documentos, ...platarioDocs],
    eventos: [...eventos, ...borrados.eventos],
    pedidos: [...pedidosRaw, ...borrados.pedidos],
    compra,
    prepFichas,
    prepTareas,
  };
}
function abrirCopia() {
  if (!sesion?.refreshToken) { pedirSesion('hacer la copia de seguridad'); return; }
  $('#copiaInfo').textContent = 'Cuenta: ' + textoPermiso(permiso, sesion.email || '')
    + (puedeEditar() ? '' : ' · Solo lectura: puedes descargar la copia, no restaurar.');
  $('#copiaRestaurarWrap').style.display = esAdmin() ? '' : 'none';
  $('#copiaPlan').innerHTML = esAdmin() ? ''
    : '<p class="meta">Restaurar una copia es solo del administrador, como en la clásica.</p>';
  $('#copiaEstado').textContent = '';
  $('#copiaDialogo').showModal();
}
async function exportarCopia() {
  if (!sesion?.refreshToken) { pedirSesion('hacer la copia de seguridad'); return; }
  $('#copiaEstado').textContent = 'Preparando la copia completa…';
  try {
    await cargarBiblioteca();
    const restringidos = centrosRestringidos(permiso);
    const copia = construirCopia(coleccionesCopiaActuales(), {
      email: sesion.email || '',
      alcance: restringidos.length
        ? 'solo centros permitidos a esta cuenta: ' + restringidos.join(', ')
        : 'todos los centros',
    });
    const blob = new Blob([JSON.stringify(copia, null, 2)], { type: 'application/json' });
    const nombre = `biblioteca-copia-completa-${hoyIsoLocal()}.json`;
    const como = await compartirBlob(blob, nombre, 'Copia de seguridad de Biblioteca');
    $('#copiaEstado').textContent = (como === 'descargado' ? 'Copia descargada' : 'Copia compartida')
      + ' · ' + COLECCIONES_COPIA.map(n => `${n}: ${copia.totales[n]}`).join(' · ')
      + '. Los PDF/fotos no van dentro, solo sus rutas.';
    pintar();
  } catch (err) {
    $('#copiaEstado').textContent = 'No se pudo hacer la copia: ' + err.message;
  }
}
async function restaurarCopiaArchivo(file) {
  if (!esAdmin()) {
    $('#copiaEstado').textContent = 'Solo un administrador puede restaurar una copia.';
    return;
  }
  let copia;
  try {
    copia = validarCopiaBiblioteca(JSON.parse(await file.text()));
  } catch (err) {
    $('#copiaEstado').textContent = 'No se ha restaurado nada. ' + err.message;
    return;
  }
  await cargarBiblioteca().catch(() => {});
  const plan = planRestauracion(copia, coleccionesCopiaActuales());
  const resumen = COLECCIONES_COPIA.map(n =>
    `${n}: ${plan[n].total} en la copia (${plan[n].nuevos} nuevo(s), ${plan[n].actualiza} actualiza(n), ${plan[n].iguales} igual(es))`).join('\n');
  $('#copiaPlan').innerHTML = `<h3>Plan de restauración</h3><pre style="white-space:pre-wrap">${esc(resumen)}</pre>`;
  if (!confirm(`Restaurar esta copia del ${copia.fecha || '—'}?\n\n${resumen}\n\nSe fusiona por id: actualiza/crea esos documentos y NO borra nada de lo que haya ahora. Lo igual no se reescribe.`)) {
    $('#copiaEstado').textContent = 'Restauración cancelada; no se ha tocado nada.';
    return;
  }
  const informe = [];
  for (const nombre of COLECCIONES_COPIA) {
    let ok = 0, fallos = 0, saltados = 0;
    const actuales = new Map((coleccionesCopiaActuales()[nombre] || []).map(d => [String(d.id), d]));
    for (const original of copia.colecciones[nombre] || []) {
      const { id, datos } = prepararDocRestauracion(original);
      const actual = actuales.get(id);
      if (actual && JSON.stringify(actual) === JSON.stringify(original)) { saltados++; continue; }
      try {
        await escribirFirestore(nombre, id, datos);
        ok++;
      } catch { fallos++; }
    }
    informe.push(`${nombre}: ${ok} restaurado(s)${saltados ? `, ${saltados} igual(es) sin tocar` : ''}${fallos ? `, ${fallos} con error` : ''}`);
  }
  $('#copiaEstado').textContent = 'Restauración terminada. ' + informe.join(' · ');
  await recargar('Copia restaurada fusionando por id, sin borrar nada.');
}

// ---- Botones y formularios de las tandas 4+5+6 ----
document.addEventListener('click', e => {
  const vistaBtn = e.target.closest('[data-hoy-vista]');
  if (vistaBtn) {
    vista = vistaBtn.dataset.hoyVista;
    if (vista === 'preparaciones') vistaEventos = 'prep';
    pintar();
    if (['compra', 'hoy', 'eventos', 'preparaciones'].includes(vista) && sesion?.refreshToken) {
      refrescarEnVivo().then(pintar).catch(() => {});
    }
    return;
  }
  const evBtn = e.target.closest('[data-hoy-evento]');
  if (evBtn) {
    semanaEventos = lunesDeIso(evBtn.dataset.fecha);
    vista = 'eventos'; vistaEventos = 'eventos';
    pintar();
    abrirEvento(evBtn.dataset.hoyEvento);
    return;
  }
  if (e.target.closest('[data-hoy-prep]')) {
    vista = 'preparaciones'; vistaEventos = 'prep'; pintar();
    return;
  }
  const provBtn = e.target.closest('[data-hoy-prov]');
  if (provBtn) {
    const d = docPorId(provBtn.dataset.hoyProv);
    if (d) abrir({ ...d, fuente: 'Biblioteca' });
    return;
  }
  const recBtn = e.target.closest('[data-hoy-rec]');
  if (recBtn) { abrirRecepcion(recBtn.dataset.hoyRec); return; }
  const alertaBtn = e.target.closest('[data-descartar-alerta]');
  if (alertaBtn) {
    const [id, idx] = alertaBtn.dataset.descartarAlerta.split(':');
    const d = docPorId(id);
    if (!d || !exigirSesionEdicion('descartar alertas')) return;
    const productos = (d.productos || []).map((p, i) => {
      if (i !== +idx) return p;
      const { alerta, ...resto } = p;
      return resto;
    });
    escribirFirestore('documentos', id, { productos, ...selloEdicion() })
      .then(() => recargar('Alerta descartada.'))
      .catch(err => estado('No se pudo descartar la alerta: ' + err.message));
    return;
  }
  const semBtn = e.target.closest('[data-semana]');
  if (semBtn) {
    semanaEventos = semBtn.dataset.semana === 'hoy'
      ? lunesDeIso(hoyIsoLocal())
      : sumaDiasIso(semanaEventos, +semBtn.dataset.semana);
    pintar();
    return;
  }
  const veBtn = e.target.closest('[data-vista-eventos]');
  if (veBtn) {
    vistaEventos = veBtn.dataset.vistaEventos;
    vista = vistaEventos === 'prep' ? 'preparaciones' : 'eventos';
    pintar();
    return;
  }
  const evCard = e.target.closest('[data-evento]');
  if (evCard) { abrirEvento(evCard.dataset.evento); return; }
  const platoPrep = e.target.closest('[data-plato-prep]');
  if (platoPrep) { abrirFichaPrep(platoPrep.dataset.platoPrep); return; }
  const tareaNueva = e.target.closest('[data-tarea-nueva]');
  if (tareaNueva) { abrirTareaPrep(null, tareaNueva.dataset.tareaNueva); return; }
  const tareaFila = e.target.closest('[data-tarea]');
  if (tareaFila) {
    const t = (prepActual?.tareas || []).find(x => x.key === tareaFila.dataset.tarea);
    if (t && e.target.closest('[data-tarea-hecha]')) { marcarTareaPrep(t); return; }
    if (t && e.target.closest('[data-tarea-editar]')) { abrirTareaPrep(t); return; }
  }
  const pendBtn = e.target.closest('[data-pend-accion]');
  if (pendBtn) {
    const fila = pendBtn.closest('[data-pendiente]');
    const t = (prepActual?.atrasadas || []).find(x => x.key === fila?.dataset.pendiente);
    accionPendientePrep(t, pendBtn.dataset.pendAccion);
    return;
  }
  const papBtn = e.target.closest('[data-papelera]');
  if (papBtn) { accionPapelera(papBtn.dataset.papelera, papBtn.dataset.col, papBtn.dataset.id); return; }
  const b = e.target.closest('[data-accion46]');
  if (!b) return;
  const id = b.dataset.id;
  const accion = b.dataset.accion46;
  if (accion === 'editar-documento') abrirDocumento(id);
  else if (accion === 'editar-receta') { const d = docPorId(id); if (d) abrirRecetaEditar(d); }
  else if (accion === 'imprimir-documento') imprimirDocumento(id);
  else if (accion === 'compartir-documento') compartirDocumento(id);
  else if (accion === 'indexar-pdf') indexarPdfDocumento(id);
  else if (accion === 'pdf-a-receta') {
    const d = docPorId(id);
    if (d && exigirSesionEdicion('pasar el PDF a receta')) {
      recetaFormState = { editId: d.id, fuente: {}, alg: new Set(), detectados: new Set() };
      $('#recetaTitulo').textContent = 'Pasar a ficha de receta';
      $('#recPaso1').hidden = false;
      $('#recPaso2').hidden = true;
      $('#recetaGuardar').hidden = true;
      $('#recVolver').hidden = true;
      modoReceta('pdf');
      if ($('#detalle').open) $('#detalle').close();
      $('#recetaDialogo').showModal();
      recetaDesdePdf(null, d);
    }
  } else if (accion === 'papelera-documento') {
    mandarAPapelera('documentos', id, docPorId(id)?.title || 'Documento');
  } else if (accion === 'nuevo-evento') abrirEvento(null);
  else if (accion === 'imprimir-planning') imprimirPlanning();
  else if (accion === 'prep-a-compra') pasarPrepACompra();
  else if (accion === 'imprimir-gasto') {
    imprimirHtml(cabeceraImprimir('Informe de gasto') + gastoHtml() + pieImprimir);
  } else if (accion === 'copia') abrirCopia();
  else if (accion === 'actualizar-todo') {
    estado('Actualizando…');
    recargar('Actualizado.').catch(err => estado('No se pudo actualizar: ' + err.message));
  }
});

$('#nuevoDocumento').onclick = () => abrirDocumento(null);
$('#imprimirListado').onclick = () => imprimirListado();
$('#copiaBtn').onclick = () => abrirCopia();
$('#importarReceta').onclick = () => abrirRecetaNueva();
$('#nuevoEvento').onclick = () => abrirEvento(null);
$('#docCat').addEventListener('change', syncDocForm);
$('#documentoForm').addEventListener('submit', e => {
  if (e.submitter?.value !== 'guardar') return;
  e.preventDefault();
  guardarDocumentoFormulario();
});
$('#recModo').querySelectorAll('[data-rec-modo]').forEach(b =>
  b.addEventListener('click', () => modoReceta(b.dataset.recModo)));
$('#recLeer').onclick = leerRecetaEnlace;
$('#recUrl').addEventListener('keydown', e => {
  if (e.key === 'Enter') { e.preventDefault(); leerRecetaEnlace(); }
});
$('#recInterpretar').onclick = interpretarRecetaTexto;
$('#recPdfFile').addEventListener('change', e => recetaDesdePdf(e.target.files[0]));
$('#recetaGuardar').onclick = guardarRecetaFormulario;
$('#recVolver').onclick = () => {
  $('#recPaso1').hidden = false;
  $('#recPaso2').hidden = true;
  $('#recetaGuardar').hidden = true;
  $('#recVolver').hidden = true;
};
$('#rIng').addEventListener('change', () => {
  if (!recetaFormState) return;
  const ahora = new Set(detectarAlergenos(lineasTextoReceta($('#rIng').value)));
  let cambia = false;
  for (const a of ahora) {
    if (!recetaFormState.detectados.has(a) && !recetaFormState.alg.has(a)) { recetaFormState.alg.add(a); cambia = true; }
  }
  recetaFormState.detectados = ahora;
  if (cambia) pintarAlergenosForm();
});
for (const id of ['#recetaForm', '#eventoForm', '#prepFichaForm', '#prepTareaForm',
  '#gastoForm', '#papeleraForm', '#copiaForm', '#compartirPaginasForm']) {
  $(id).addEventListener('submit', e => {
    if (e.submitter?.value !== 'cancelar') e.preventDefault();
  });
}
$('#evPlatoAdd').onclick = () => {
  const ult = evForm.platos[evForm.platos.length - 1];
  evForm.platos.push({ s: ult ? ult.s : 'entrantes', n: '', a: '' });
  pintarPlatosEvento();
  $('#evPlatos').querySelector('.plFila:last-child input[data-k="n"]')?.focus();
};
document.addEventListener('click', e => {
  const qp = e.target.closest('[data-quitar-plato]');
  if (qp && evForm) { evForm.platos.splice(+qp.dataset.quitarPlato, 1); pintarPlatosEvento(); return; }
  const qe = e.target.closest('[data-quitar-elab]');
  if (qe && pfForm) { pfForm.elab.splice(+qe.dataset.quitarElab, 1); pintarElabForm(); }
});
$('#evPegaBtn').onclick = () => {
  $('#evPega').hidden = !$('#evPega').hidden;
  if (!$('#evPega').hidden) $('#evPegaTxt').focus();
};
$('#evPegaCancel').onclick = () => { $('#evPega').hidden = true; };
$('#evPegaLeer').onclick = () => {
  const nuevos = leerMenuTexto($('#evPegaTxt').value);
  if (!nuevos.length) { $('#evEstado').textContent = 'No he encontrado platos en el texto.'; return; }
  evForm.platos.push(...nuevos);
  $('#evPegaTxt').value = '';
  $('#evPega').hidden = true;
  pintarPlatosEvento();
  $('#evEstado').textContent = `${nuevos.length} plato(s) añadidos: revisa las secciones.`;
};
$('#evServ').addEventListener('change', () => {
  if ($('#evServ').value === 'Cóctel') $('#evPan').checked = false;
});
$('#evMenu').addEventListener('change', () => { $('#evMenuVer').disabled = !$('#evMenu').value; });
$('#evMenuVer').onclick = () => {
  const d = docPorId($('#evMenu').value);
  if (d) abrir({ ...d, fuente: 'Biblioteca' });
};
$('#evGuardar').onclick = guardarEventoFormulario;
$('#evBorrar').onclick = async () => {
  if (!evForm?.id) return;
  $('#eventoDialogo').close();
  await mandarAPapelera('eventos', evForm.id, eventoPorId(evForm.id)?.cliente || 'Evento');
};
$('#evDuplicar').onclick = () => {
  const e = eventoPorId(evForm.id);
  if (!e) return;
  $('#eventoDialogo').close();
  abrirEvento(null, {
    ...e,
    platos: (e.platos || []).map(l => { const c = { ...l }; delete c.c; return c; }),
    pend: [], parts: [],
  });
};
$('#pfAdd').onclick = () => {
  pfForm.elab.push({ n: '', a: 'd1', compra: false, prov: '' });
  pintarElabForm();
  $('#pfElab').querySelector('.elFila:last-child input')?.focus();
};
$('#pfGuardar').onclick = guardarFichaPrep;
$('#pfBorrar').onclick = async () => {
  if (!pfForm || !confirm(`¿Quitar la ficha de «${pfForm.nombre}»? El plato dejará de generar tareas.`)) return;
  try {
    await borrarFirestore('prepFichas', idSeguroPrep(pfForm.clave));
    $('#prepFichaDialogo').close();
    await refrescarEnVivo().catch(() => {});
    pintar();
    estado('Ficha quitada.');
  } catch (err) {
    $('#pfEstado').textContent = 'No se pudo quitar: ' + err.message;
  }
};
$('#ptGuardar').onclick = guardarTareaPrep;
$('#ptQuitar').onclick = async () => {
  const t = ptForm?.tarea;
  if (!t || !exigirSesionEdicion('quitar tareas')) return;
  try {
    if (t.manual) await borrarFirestore('prepTareas', t.key);
    else await escribirFirestore('prepTareas', idSeguroPrep(t.key), { k: t.key, quitada: true });
    $('#prepTareaDialogo').close();
    await refrescarEnVivo().catch(() => {});
    pintar();
    estado('Tarea quitada.');
  } catch (err) {
    $('#ptEstado').textContent = 'No se pudo quitar: ' + err.message;
  }
};
$('#compGo').onclick = compartirPaginasLibro;
$('#copiaExportar').onclick = exportarCopia;
$('#copiaRestaurarFile').addEventListener('change', e => {
  const f = e.target.files[0];
  e.target.value = '';
  if (f) restaurarCopiaArchivo(f);
});
$('#gastoImprimir').onclick = () => imprimirHtml(cabeceraImprimir('Informe de gasto') + gastoHtml() + pieImprimir);
$('#papeleraLimpiar').onclick = () => accionPapelera('limpiar');
document.addEventListener('input', e => {
  if (e.target.id !== 'escRaciones' || !detalleActual?.receta) return;
  const base = racionesBaseReceta(detalleActual.receta);
  const n = parseFloat(String(e.target.value).replace(',', '.'));
  if (!base || !(n > 0)) return;
  const lista = $('#recIngLista');
  if (!lista) return;
  lista.innerHTML = (detalleActual.receta.ingredientes || []).map(l => {
    const x = escalarLineaIngrediente(l, n / base);
    return x.sub ? `<li class="sub">${esc(x.resto)}</li>`
      : `<li>${x.q ? `<span class="q">${esc(x.q)}</span>` : ''}${esc(x.resto)}</li>`;
  }).join('');
});
window.addEventListener('online', () => { if (sinConexion && sesion?.refreshToken) recargar('Conexión recuperada: datos actualizados.'); });
window.addEventListener('offline', () => {
  if (sesion?.refreshToken) {
    sinConexion = true;
    estado('Sin conexión: viendo la última copia leída en este aparato. Para guardar hace falta red.');
    pintar();
  }
});

estado('Cargando Biblioteca Platario…');
const [platarioCargado, espaciosCargados] = await Promise.all([
  fetch('platario.json').then(r => r.ok ? r.json() : []).catch(() => []),
  fetch('datos-espacios.json').then(r => r.ok ? r.json() : espacios).catch(() => espacios),
]);
platario = Array.isArray(platarioCargado) ? platarioCargado : [];
espacios = {
  ideas: espaciosCargados.ideas || [],
  documents: espaciosCargados.documents || [],
  dishes: espaciosCargados.dishes || [],
  links: espaciosCargados.links || [],
};
$('#sesion').textContent = sesion?.refreshToken ? 'Salir de Biblioteca' : 'Entrar en Biblioteca';
estado(`${platario.length} platos de Platario, ${espacios.ideas.length} ideas y ${espacios.documents.length} documentos incluidos.`);

if (sesion?.refreshToken) {
  try {
    await cargarBiblioteca();
  } catch (err) {
    if (!cargarCopiaLocalLectura()) {
      estado('No se pudo leer Biblioteca con la sesión guardada: ' + err.message + '. Entra una vez más.');
      $('#sesion').textContent = 'Entrar en Biblioteca';
    }
  }
}
pintar();
