import { firebaseConfig as cfg } from './config.js';
import {
  norm, titulo, duplicados, clasificarImportacion, docFirestore,
  unirSinDuplicar, sesionDesdeLogin, sesionDesdeRenovacion, tokenVigente,
  rutaPdfMisFichas, esRutaPdf,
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
let importado = leer('fusion.importado', { platos: [], ideas: [], documentos: [], enlaces: [] });
let decisiones = leer('fusion.decisiones', {});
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
  const ideas = [
    ...conFuente(espacios.ideas, 'Ideario'),
    ...conFuente(importado.ideas, 'Ideas importadas'),
  ];
  return { platos, recetas, ideas, documentos };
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
    <div class="meta">${esc(x.toque || x.desc || x.descripcion || x.description || x.autor || x.fileName || x.assetFile || x.url || x.link || '')}</div>
    <div class="etiquetas">${tags.map(t => `<span>${esc(t)}</span>`).join('')}</div>
  </button>`;
}

function pintar() {
  const f = fuentes();
  const tabs = [
    ['platos', 'Platos', f.platos.length],
    ['recetas', 'Recetas / Fichas', f.recetas.length],
    ['ideas', 'Ideas', f.ideas.length],
    ['documentos', 'Documentos', f.documentos.length],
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
        .map(o => `<button data-decision="${esc(d.id)}" data-valor="${o}" class="${decisiones[d.id] === o ? 'primario' : ''}">${o}</button>`).join('')}</div>
      <small>La decisión solo se guarda en este aparato; no fusiona ni borra datos.</small>
    </article>`).join('')
      : '<div class="vacio"><b>Sin duplicados por revisar</b><p>Entra en Biblioteca para cruzar también sus recetas y documentos.</p></div>';
    return;
  }

  const xs = f[vista].filter(coincide);
  $('#lista').innerHTML = xs.length
    ? xs.slice(0, 500).map(tarjeta).join('')
    : `<div class="vacio"><b>Nada que enseñar todavía</b><p>${vista === 'ideas'
      ? 'Las ideas de Ideario vienen incluidas; también puedes importar otra copia JSON.'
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
  const docs = [];
  let page = '';
  do {
    const u = `https://firestore.googleapis.com/v1/projects/${cfg.projectId}/databases/(default)/documents/documentos?pageSize=300${page ? '&pageToken=' + encodeURIComponent(page) : ''}`;
    const r = await fetchConLimite(u, { headers: { Authorization: 'Bearer ' + token } });
    if (r.status === 401 && reintento && sesion?.refreshToken) {
      sesion = { ...sesion, idToken: '', expiraEn: 0 };
      return cargarBiblioteca(false);
    }
    if (!r.ok) throw new Error('Biblioteca respondió ' + r.status);
    const j = await r.json();
    docs.push(...(j.documents || []).map(docFirestore));
    page = j.nextPageToken || '';
  } while (page);
  biblioteca = docs.filter(d => !d.borrado);
  $('#sesion').textContent = 'Salir de Biblioteca';
  estado(`${biblioteca.length} documentos de Biblioteca leídos. Sesión guardada; no tienes que entrar cada vez.`);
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
  const datosIdea = [x.seccion, x.plataforma, x.fuente, x.autor,
    x.estado === 'sugerida' ? 'Por revisar' : x.estado,
    x.favorito ? 'Favorita' : '', x.etiquetas].filter(Boolean).join(' · ');

  $('#detalleContenido').innerHTML = `<span class="fuente">${esc(x.fuente)}</span>
    <h2>${esc(titulo(x))}</h2>
    ${datosIdea ? `<p class="meta">${esc(datosIdea)}</p>` : ''}
    <p>${esc(x.toque || x.desc || x.descripcion || x.description || x.texto || x.nota || '')}</p>
    ${x.ingredientes ? `<h3>Ingredientes (${esc(x.raciones || 10)} raciones)</h3><ul>${x.ingredientes.map(i => `<li>${esc(i.c)} ${esc(i.u)} ${esc(i.n)}</li>`).join('')}</ul>` : ''}
    ${x.pasos ? `<h3>Elaboración</h3><ol>${x.pasos.map(p => `<li>${esc(p)}</li>`).join('')}</ol>` : ''}
    ${x.pase ? `<p><b>Pase:</b> ${esc(x.pase)}</p>` : ''}
    ${apariciones}${pdf}${enlace}${extra}`;
  $('#detalle').showModal();
}

document.addEventListener('click', e => {
  const t = e.target.closest('[data-vista]');
  if (t) { vista = t.dataset.vista; pintar(); return; }
  const d = e.target.closest('[data-decision]');
  if (d) {
    decisiones[d.dataset.decision] = d.dataset.valor;
    guardar('fusion.decisiones', decisiones);
    pintar();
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
