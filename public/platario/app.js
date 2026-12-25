import { firebaseConfig as cfg } from './config.js';
import {
  norm, titulo, duplicados, clasificarImportacion, docFirestore,
  unirSinDuplicar, sesionDesdeLogin, sesionDesdeRenovacion, tokenVigente,
  rutaPdfMisFichas, esRutaPdf, claveRegistro,
  CAT_IDEA, CAT_DUPLICADO, esDocPlatario, idDocumentoPlatario, camposFirestore,
  fichaProveedor, prepararPedidos, pedidosDeProveedor,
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

let vista = 'platos';
let platario = [];
let espacios = { ideas: [], documents: [], dishes: [], links: [] };
let biblioteca = [];
let pedidos = [];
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
  return { platos, recetas, ideas, documentos, pedidos };
}

function coincide(x) {
  const q = norm($('#buscar').value);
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

function abrirPedido(p) {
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
    </section>
    <h3>Líneas (${p.nLineas})</h3>${lineas}
    <p><small>Solo lectura: el pedido se crea y se recepciona en Serviciario o en la Biblioteca clásica.</small></p>`;
  $('#detalle').showModal();
}

function pintar() {
  const f = fuentes();
  const tabs = [
    ['platos', 'Platos', f.platos.length],
    ['recetas', 'Recetas / Fichas', f.recetas.length],
    ['ideas', 'Ideas', f.ideas.length],
    ['documentos', 'Documentos', f.documentos.length],
    ['pedidos', 'Pedidos', f.pedidos.length],
    ['duplicados', 'Duplicados por revisar', duplicados([...f.platos, ...f.recetas, ...f.ideas]).length],
  ];
  $('#tabs').innerHTML = tabs.map(([id, n, c]) =>
    `<button data-vista="${id}" ${vista === id ? 'aria-current="page"' : ''}>${n} (${c})</button>`).join('');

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

  if (vista === 'pedidos') {
    const ps = f.pedidos.filter(coincide);
    $('#lista').innerHTML = ps.length
      ? ps.slice(0, 500).map(tarjetaPedido).join('')
      : `<div class="vacio"><b>Sin pedidos que enseñar</b><p>${sesion?.refreshToken
        ? 'No hay pedidos con este centro o búsqueda. Los de Serviciario y la Biblioteca clásica salen aquí.'
        : 'Entra en Biblioteca para ver los pedidos de cada hotel.'}</p></div>`;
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

async function cargarBiblioteca(reintento = true) {
  const token = await tokenBiblioteca();
  if (!token) return;
  estado('Leyendo Biblioteca en solo lectura…');
  const leerColeccion = async nombre => {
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
  };
  let docs;
  try {
    docs = await leerColeccion('documentos');
  } catch (err) {
    if (err.message === 'renovar') return cargarBiblioteca(false);
    throw err;
  }
  // Pedidos en solo lectura, misma sesión: si fallara, documentos sigue.
  let avisoPedidos = '';
  try {
    pedidos = prepararPedidos(await leerColeccion('pedidos'));
  } catch (err) {
    if (err.message === 'renovar') return cargarBiblioteca(false);
    pedidos = [];
    avisoPedidos = ' No se pudieron leer los pedidos: ' + err.message;
  }
  const vivos = docs.filter(d => !d.borrado);
  ideasGuardadas = vivos.filter(d => d.cat === CAT_IDEA).map(d => ({
    ...d, titulo: d.title, estado: 'guardada', favorito: Boolean(d.favorito),
  }));
  decisionesSync = Object.fromEntries(
    vivos.filter(d => d.cat === CAT_DUPLICADO && d.clave && d.valor).map(d => [d.clave, d.valor]),
  );
  biblioteca = vivos.filter(d => !esDocPlatario(d));
  $('#sesion').textContent = 'Salir de Biblioteca';
  estado(`${biblioteca.length} documentos de Biblioteca leídos · ${pedidos.length} pedidos · ${ideasGuardadas.length} ideas guardadas · ${Object.keys(decisionesSync).length} decisiones de duplicados sincronizadas.${avisoPedidos}`);
  // Decisiones tomadas antes en este aparato y aún no sincronizadas: subirlas.
  for (const [clave, valor] of Object.entries(decisionesLocal)) {
    if (!(clave in decisionesSync)) guardarDecision(clave, valor).catch(() => {});
  }
}


// ---- Guardar ideas y decisiones con la sesión de Biblioteca ----
// Van como documentos internos platario-* (ver logic.js): solo cuentas
// permitidas leen y solo admin/editor escriben, con las reglas ya vigentes.
async function guardarDocumento(id, datos) {
  const token = await tokenBiblioteca().catch(() => '');
  if (!token) throw new Error('sin-sesion');
  const mascara = Object.keys(datos)
    .map(k => 'updateMask.fieldPaths=' + encodeURIComponent(k)).join('&');
  const r = await fetchConLimite(
    `https://firestore.googleapis.com/v1/projects/${cfg.projectId}/databases/(default)/documents/documentos/${encodeURIComponent(id)}?${mascara}`,
    {
      method: 'PATCH',
      headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' },
      body: JSON.stringify({ fields: camposFirestore(datos) }),
    },
  );
  if (!r.ok) throw new Error('Biblioteca respondió ' + r.status);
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
  ${productos}${archivos}${pedidosProveedorHtml(x)}`;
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
  const esIdea = /Ideario|Ideas/.test(x.fuente || '');
  const botonesIdea = esIdea ? `<div class="fila" style="justify-content:flex-start;margin:12px 0">
    <button class="primario" data-guardar-idea>Guardar idea</button>
    <button data-favorita-idea>${x.favorito ? 'Quitar de favoritas' : 'Marcar favorita'}</button></div>
    <p><small>Se guarda con tu sesión de Biblioteca y aparece en móvil, PC y web.</small></p>` : '';
  $('#detalleContenido').innerHTML = `<span class="fuente">${esc(x.fuente)}</span>
    <h2>${esc(titulo(x))}</h2>
    ${datosIdea ? `<p class="meta">${esc(datosIdea)}</p>` : ''}
    <p>${esc(x.toque || x.desc || x.descripcion || x.description || x.texto || x.nota || '')}</p>
    ${detalleProveedor(x)}
    ${x.ingredientes ? `<h3>Ingredientes (${esc(x.raciones || 10)} raciones)</h3><ul>${x.ingredientes.map(i => `<li>${esc(i.c)} ${esc(i.u)} ${esc(i.n)}</li>`).join('')}</ul>` : ''}
    ${x.pasos ? `<h3>Elaboración</h3><ol>${x.pasos.map(p => `<li>${esc(p)}</li>`).join('')}</ol>` : ''}
    ${x.pase ? `<p><b>Pase:</b> ${esc(x.pase)}</p>` : ''}
    ${botonesIdea}${apariciones}${pdf}${enlace}${extra}`;
  $('#detalle').showModal();
}

document.addEventListener('click', e => {
  const t = e.target.closest('[data-vista]');
  if (t) { vista = t.dataset.vista; pintar(); return; }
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
    if (p) abrirPedido(p);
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
$('#centro').addEventListener('change', pintar);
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
  } catch {
    estado('La sesión guardada no se pudo renovar. Entra una vez más en Biblioteca.');
    $('#sesion').textContent = 'Entrar en Biblioteca';
  }
}
pintar();
