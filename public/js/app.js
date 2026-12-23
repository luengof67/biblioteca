/* Biblioteca · Cocina — aplicación (extraída de index.html en la Fase 4) */
import { initializeApp } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-app.js";
import { getAuth, signInWithEmailAndPassword, signOut, onAuthStateChanged, sendPasswordResetEmail }
  from "https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js";
import { initializeFirestore, getFirestore, persistentLocalCache, persistentMultipleTabManager,
         collection, addDoc, updateDoc, deleteDoc, doc, onSnapshot, query, orderBy, serverTimestamp, deleteField,
         where, getDocs, getDoc, setDoc }
  from "https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js";
import { getStorage, ref as storageRef, uploadBytesResumable, getBlob, getDownloadURL, deleteObject }
  from "https://www.gstatic.com/firebasejs/10.12.2/firebase-storage.js";
import { escapeHtml, norm, waNumber, CAMPOS_FECHA, COLECCIONES_COPIA, validarCopia,
         numES, importeLinea, eur, euros, precioNum, variacion, varHtml, alertaPrecio, numTxt,
         numero, fmtNum, partirCantidad, UMBRAL_ALERTA_PRECIO,
         cantidadNum, estadoLineaRecepcion, precioDifiere, lineasRecepcionDePedido, marcarCentroWa, textoListaCompraWa,
         resumenRecepcion, mensajeReclamacion,
         validarPaqueteRecepcion, cotejarPaqueteRecepcion } from "./util.js";

const firebaseConfig = {
  apiKey: "AIzaSyDLe7TRJQFFxfTAvHwhqwrhcgK6JQaHhvA",
  authDomain: "biblioteca-cocina.firebaseapp.com",
  projectId: "biblioteca-cocina",
  storageBucket: "biblioteca-cocina.firebasestorage.app",
  messagingSenderId: "659918832996",
  appId: "1:659918832996:web:d893cdbac5322d80fce671"
};

const fbApp = initializeApp(firebaseConfig);
const auth = getAuth(fbApp);
let db;
try{
  // Caché local: la lista se ve aunque no haya conexión, y lo que guardes sin red se sube después.
  db = initializeFirestore(fbApp, { localCache: persistentLocalCache({ tabManager: persistentMultipleTabManager() }) });
}catch(_){ db = getFirestore(fbApp); }
const storage = getStorage(fbApp);
const COL = "documentos";

/* ==================== CONFIGURACIÓN ==================== */
const CATS = [
  {id:"libros",     name:"Libros",           color:"#2C3A5E"},
  {id:"recetas",    name:"Recetas",          color:"#B23A32"},
  {id:"fichas",     name:"Fichas técnicas",  color:"#B99244"},
  {id:"appcc",      name:"Normativa · APPCC", color:"#4C7A5A"},
  {id:"proveedores",name:"Proveedores",      color:"#7A5A82"},
  {id:"catalogos",  name:"Catálogos",        color:"#47688C"},
  {id:"menus",      name:"Menús",            color:"#C77A3A"},
  {id:"formacion",  name:"Formación",        color:"#3A7A82"},
];
// Centros. El "id" se guarda en cada ficha: no lo cambies. El "name" y el "short" sí puedes cambiarlos cuando quieras.
const CENTROS = [
  {id:"guadiana", name:"Hotel Guadiana", short:"Guadiana"},
  {id:"hotel2",   name:"Hotel Cumbria",  short:"Cumbria"},
];
const AMBOS = "ambos";
const CENTRO_FICHAS_ANTIGUAS = "guadiana";   // las fichas creadas antes de existir este campo
const MAX_MB = 100;   // debe coincidir con storage.rules

const catById = id => CATS.find(c => c.id === id) || CATS[0];
const centroDe = d => d.centro || CENTRO_FICHAS_ANTIGUAS;
const centroName = id => id===AMBOS ? "Ambos centros" : (CENTROS.find(c=>c.id===id)||{}).name || id;
const centroShort = id => id===AMBOS ? "Ambos" : (CENTROS.find(c=>c.id===id)||{}).short || id;
const DIAS = ["L","M","X","J","V","S","D"];
const HOY = DIAS[(new Date().getDay()+6)%7];
const IS_NATIVE = !!(window.Capacitor && window.Capacitor.isNativePlatform && window.Capacitor.isNativePlatform());
if(IS_NATIVE) document.body.classList.add("native");

const $ = id => document.getElementById(id);
const store = {
  get(k,def){ try{ const v = localStorage.getItem(k); return v===null?def:v; }catch(_){ return def; } },
  set(k,v){ try{ localStorage.setItem(k,v); }catch(_){} }
};

let DOCS = [];
let activeCat = "todas";
let activeSub = "todas";
let activeCentro = store.get("bib.centro","todos");
if(activeCentro!=="todos" && !CENTROS.some(c=>c.id===activeCentro)) activeCentro = "todos";
let query_ = "";
let unsub = null;
let unsubPed = null;
let PEDIDOS = [];      // enviados (historial)
let PREPARADOS = [];   // preparados en la ficha, aún sin enviar
let unsubLista = null;
let LISTA = [];
let unsubEv = null;
let EVENTOS = [];   // eventos (planning de cocina)
let unsubPrep = null;
let PFICHAS = [];   // fichas de preparación por plato
let PTAREAS = [];   // estado de las tareas y tareas a mano
// Permiso de la cuenta (documento permitidos/{uid}: rol y centros).
// Compatibilidad: sin campo rol = editor de ambos centros, como hasta ahora.
let PERMISO = { rol: "editor", centros: [] };
let IA_USO = null;          // usos de IA de hoy (documento iaUso/{uid_fecha})
let unsubIa = null;
let BORRADOS = { documentos: [], eventos: [], pedidos: [] };   // papelera (borrado suave)
const miEmail = () => (auth.currentUser && auth.currentUser.email) || "";
const esAdmin = () => PERMISO.rol === "admin";
const puedeEditar = () => PERMISO.rol === "admin" || PERMISO.rol === "editor";
const centrosPermitidos = () => (PERMISO.centros || []).filter(c => ["guadiana", "hotel2"].includes(c));
const sinRestriccionCentro = () => esAdmin() || !centrosPermitidos().length || (PERMISO.centros || []).includes(AMBOS);
function centroPermitidoApp(c){
  if(sinRestriccionCentro() || !c) return true;
  if(c === AMBOS) return centrosPermitidos().length >= 2;
  return centrosPermitidos().includes(c);
}
// Sellos de auditoría para las escrituras principales.
const selloCreacion = () => ({ creadoPor: miEmail(), creadoEn: serverTimestamp(), createdAt: serverTimestamp() });
const selloEdicion = () => ({ editadoPor: miEmail(), editadoEn: serverTimestamp(), updatedAt: serverTimestamp() });
function aplicarPermisos(){
  const lectura = !puedeEditar();
  ["openAdd", "openImport", "ftBtn"].forEach(id => $(id).classList.toggle("hidden", lectura));
  $("backupBtn").classList.toggle("hidden", lectura);
  $("papeleraBtn").classList.toggle("hidden", lectura);
  $("gastoBtn").classList.toggle("hidden", lectura);
  $("restoreBtn").classList.toggle("hidden", !esAdmin());
  $("papeleraLimpiar").classList.toggle("hidden", !esAdmin());
  renderCentros();
}
async function cargarPermiso(user){
  PERMISO = { rol: "editor", centros: [] };
  try{
    const snap = await getDoc(doc(db, "permitidos", user.uid));
    if(!snap.exists()) return false;
    const d = snap.data() || {};
    PERMISO = {
      rol: ["admin", "editor", "lectura"].includes(d.rol) ? d.rol : "editor",
      centros: Array.isArray(d.centros) ? d.centros.filter(c => ["guadiana", "hotel2", "ambos"].includes(c)) : [],
    };
  }catch(_){ /* sin red o reglas antiguas: se sigue como editor y mandan las reglas */ }
  aplicarPermisos();
  return true;
}
// Consulta respetando la restricción por centro (las reglas no filtran: hay que pedir solo lo permitido).
function consultaCentro(nombre, campo, orden, dir){
  const col = collection(db, nombre);
  if(sinRestriccionCentro()) return query(col, orderBy(orden, dir));
  return query(col, where(campo, "in", [...centrosPermitidos(), AMBOS]));
}
const fechaMs = v => !v ? 0 : typeof v.toDate === "function" ? v.toDate().getTime()
  : typeof v === "number" ? v : (Date.parse(v) || 0);
function ordenarPor(arr, campo, dir){
  return arr.sort((a, b) => (fechaMs(a[campo]) - fechaMs(b[campo])) * (dir === "desc" ? -1 : 1));
}
function pararSuscripciones(){
  if(unsub){ unsub(); unsub = null; }
  if(unsubPed){ unsubPed(); unsubPed = null; }
  if(unsubLista){ unsubLista(); unsubLista = null; }
  if(unsubEv){ unsubEv(); unsubEv = null; }
  if(unsubPrep){ unsubPrep.forEach(f => f()); unsubPrep = null; }
  if(unsubIa){ unsubIa(); unsubIa = null; }
}
let firstPaint = true;
let editingId = null;
let quitarArchivo = false;
// Formulario de proveedor: productos y archivos por apartado.
//  formProd: [{n, f, p, fecha, p0}]   (p0 = precio original, para saber si cambió)
//  formArch: [{sec, path, name, type, size, at, file?, quitar?, legacy?}]
let formProd = [];
let formArch = [];
const SECCIONES = { precios:"Precios · tarifas", catalogos:"Catálogos" };

class AvisoUsuario extends Error {}
const sleep = ms => new Promise(r => setTimeout(r, ms));

/* ==================== ACCESO ==================== */
const loginBtn = $("loginBtn");
async function doLogin(){
  $("authErr").textContent = "";
  const email = $("email").value.trim();
  const pass = $("password").value;
  if(!email || !pass){ $("authErr").textContent = "Escribe tu correo y contraseña."; return; }
  loginBtn.disabled = true; loginBtn.textContent = "Entrando…";
  try{ await signInWithEmailAndPassword(auth, email, pass); }
  catch(e){
    $("authErr").textContent = (e.code==="auth/network-request-failed") ? "Sin conexión. Inténtalo cuando tengas red." : "Correo o contraseña incorrectos.";
    loginBtn.disabled = false; loginBtn.textContent = "Entrar";
  }
}
loginBtn.addEventListener("click", doLogin);
$("forgotBtn").addEventListener("click", async () => {
  const email = $("email").value.trim();
  if(!email){ $("authErr").textContent = "Escribe tu correo y pulsa de nuevo «He olvidado mi contraseña»."; $("email").focus(); return; }
  try{ await sendPasswordResetEmail(auth, email); }catch(_){ /* mensaje neutro: no se confirma si la cuenta existe */ }
  $("authErr").textContent = "Si ese correo tiene cuenta, te llegará un enlace para crear una contraseña nueva. Revisa también la carpeta de spam.";
});
$("password").addEventListener("keydown", e=>{ if(e.key==="Enter") doLogin(); });
$("email").addEventListener("keydown", e=>{ if(e.key==="Enter") $("password").focus(); });
$("logoutBtn").addEventListener("click", ()=>signOut(auth));
$("naLogout").addEventListener("click", ()=>signOut(auth));
$("naCopy").addEventListener("click", async ()=>{
  try{ await navigator.clipboard.writeText($("naUid").textContent); toast("UID copiado"); }
  catch(_){ toast("Mantén pulsado el código para copiarlo"); }
});

onAuthStateChanged(auth, async user => {
  if(user){
    $("authScreen").classList.add("hidden"); $("noAccess").classList.add("hidden"); $("app").classList.remove("hidden");
    const permitido = await cargarPermiso(user);
    if(!permitido){ showNoAccess(user); return; }
    if(auth.currentUser !== user) return;
    subscribeDocs(user);
    // Acceso directo a la lista: biblioteca-cocina.web.app/#lista
    if(location.hash === "#lista") setTimeout(abrirLista, 300);
    if(location.hash === "#eventos") setTimeout(abrirEventos, 300);
  }else{
    pararSuscripciones();
    closeAllOverlays();
    $("app").classList.add("hidden"); $("noAccess").classList.add("hidden"); $("authScreen").classList.remove("hidden");
    loginBtn.disabled=false; loginBtn.textContent="Entrar"; $("password").value=""; DOCS=[]; firstPaint=true;
    PERMISO = { rol: "editor", centros: [] }; BORRADOS = { documentos: [], eventos: [], pedidos: [] };
  }
});

function showNoAccess(user){
  pararSuscripciones();
  $("app").classList.add("hidden");
  $("naUid").textContent = user.uid;
  $("noAccess").classList.remove("hidden");
}

/* ==================== FIRESTORE (en vivo + caché local) ==================== */
function subscribeDocs(user){
  if(unsub) unsub();
  $("grid").innerHTML = `<div class="loading">Cargando…</div>`;
  const q = consultaCentro(COL, "centro", "createdAt", "desc");
  unsub = onSnapshot(q, { includeMetadataChanges:true }, snap => {
    const todos = ordenarPor(snap.docs.map(d => ({ id:d.id, ...d.data({ serverTimestamps:"estimate" }), _pend:d.metadata.hasPendingWrites })), "createdAt", "desc");
    DOCS = todos.filter(d => !d.borrado && !String(d.cat || '').startsWith('platario-'));
    BORRADOS.documentos = todos.filter(d => d.borrado && !String(d.cat || '').startsWith('platario-'));
    setOffline(!navigator.onLine);
    render();
  }, err => {
    if(err.code === "permission-denied"){ showNoAccess(user); return; }
    $("grid").innerHTML = `<div class="empty"><div class="mark">!</div><h3>No se pudieron cargar</h3><p>Revisa tu conexión y vuelve a intentarlo.</p></div>`;
  });
  // Pedidos hechos (historial)
  if(unsubPed) unsubPed();
  unsubPed = onSnapshot(consultaCentro("pedidos", "centro", "createdAt", "desc"), { includeMetadataChanges:false }, snap => {
    const todos = ordenarPor(snap.docs.map(d => ({ id:d.id, ...d.data({ serverTimestamps:"estimate" }) })), "createdAt", "desc");
    BORRADOS.pedidos = todos.filter(p => p.borrado);
    PEDIDOS = todos.filter(p => !p.borrado && p.estado !== "preparado");
    PREPARADOS = todos.filter(p => !p.borrado && p.estado === "preparado");
    if($("histOverlay").classList.contains("show")) renderHist();
    renderHoy();
  }, () => { PEDIDOS = []; PREPARADOS = []; });
  // Lista de la compra (compartida, en tiempo real)
  if(unsubLista) unsubLista();
  unsubLista = onSnapshot(consultaCentro("compra", "c", "createdAt", "asc"), { includeMetadataChanges:false }, snap => {
    LISTA = ordenarPor(snap.docs.map(d => ({ id:d.id, ...d.data({ serverTimestamps:"estimate" }) })), "createdAt", "asc");
    renderLista(); renderHoy();
  }, () => { LISTA = []; renderLista(); });
  // Eventos (planning de cocina)
  if(unsubEv) unsubEv();
  unsubEv = onSnapshot(consultaCentro("eventos", "centro", "fecha", "asc"), { includeMetadataChanges:false }, snap => {
    const todos = snap.docs.map(d => ({ id:d.id, ...d.data({ serverTimestamps:"estimate" }) }))
      .sort((a, b) => String(a.fecha || "").localeCompare(String(b.fecha || "")));
    EVENTOS = todos.filter(e => !e.borrado);
    BORRADOS.eventos = todos.filter(e => e.borrado);
    renderEventos(); renderHoy();
  }, () => { EVENTOS = []; renderEventos(); });
  // Preparaciones: fichas por plato y estado de las tareas
  if(unsubPrep) unsubPrep.forEach(f => f());
  unsubPrep = [
    onSnapshot(collection(db, "prepFichas"), snap => { PFICHAS = snap.docs.map(d => ({ id:d.id, ...d.data() })); renderEventos(); renderHoy(); }, () => { PFICHAS = []; }),
    onSnapshot(collection(db, "prepTareas"), snap => { PTAREAS = snap.docs.map(d => ({ id:d.id, ...d.data() })); renderEventos(); renderHoy(); }, () => { PTAREAS = []; }),
  ];
  // Uso de IA de hoy (lo escribe el Worker; aquí solo se lee para el indicador).
  if(unsubIa) unsubIa();
  unsubIa = onSnapshot(doc(db, "iaUso", `${user.uid}_${fechaMadridISO()}`), snap => {
    IA_USO = snap.exists() ? (+snap.data().n || 0) : 0;
    renderHoy();
  }, () => { IA_USO = null; });
  comprobarLector();   // para saber el límite diario de IA que anuncia el Worker
}
function setOffline(on){ $("offline").classList.toggle("hidden", !on); }
window.addEventListener("online",  ()=>setOffline(false));
window.addEventListener("offline", ()=>setOffline(true));

/* ==================== ARCHIVOS ==================== */
function guessType(name){
  const ext = (name.split(".").pop()||"").toLowerCase();
  return ({pdf:"application/pdf",jpg:"image/jpeg",jpeg:"image/jpeg",png:"image/png",webp:"image/webp",gif:"image/gif",heic:"image/heic",heif:"image/heif"})[ext] || "";
}
async function prepararArchivo(file){
  const type = file.type || guessType(file.name);
  if(!type) throw new AvisoUsuario("Solo se pueden subir PDF o imágenes.");
  let f = file.type ? file : new File([file], file.name, { type });
  // Reducir fotos grandes (las del móvil suelen pesar 3-6 MB)
  if(/^image\/(jpeg|png|webp)$/.test(type) && f.size > 1.5*1024*1024){
    try{
      const bmp = await createImageBitmap(f);
      const s = Math.min(1, 2400 / Math.max(bmp.width, bmp.height));
      const c = document.createElement("canvas");
      c.width = Math.round(bmp.width*s); c.height = Math.round(bmp.height*s);
      const ctx = c.getContext("2d");
      ctx.fillStyle = "#fff"; ctx.fillRect(0,0,c.width,c.height);
      ctx.drawImage(bmp, 0, 0, c.width, c.height);
      if(bmp.close) bmp.close();
      const blob = await new Promise(r => c.toBlob(r, "image/jpeg", 0.85));
      if(blob && blob.size < f.size) f = new File([blob], f.name.replace(/\.[^.]+$/,"") + ".jpg", { type:"image/jpeg" });
    }catch(_){ /* si no se puede reducir, se sube tal cual */ }
  }
  if(f.size > MAX_MB*1024*1024) throw new AvisoUsuario(`El archivo pesa ${(f.size/1048576).toFixed(1)} MB. El máximo es ${MAX_MB} MB.`);
  return f;
}
function subir(path, file, onPct){
  return new Promise((resolve, reject) => {
    const task = uploadBytesResumable(storageRef(storage, path), file, { contentType: file.type });
    task.on("state_changed",
      s => onPct(s.totalBytes ? Math.round(s.bytesTransferred / s.totalBytes * 100) : 0),
      reject, resolve);
  });
}
const borrarArchivo = path => path ? deleteObject(storageRef(storage, path)).catch(()=>{}) : Promise.resolve();
const isPdf = d => (d.fileType||"").includes("pdf") || /\.pdf$/i.test(d.fileName||"");
const isImg = d => (d.fileType||"").startsWith("image");

/* ==================== GUARDAR (crear y editar) ==================== */
// Campos del formulario comunes a una o varias fichas (todo menos título y archivo).
function datosFormulario(old){
  const cat = $("f-cat").value;
  const isProv = cat === "proveedores";
  const data = {
    cat,
    centro: $("f-centro").value,
    tags: $("f-tags").value.split(",").map(t=>t.trim()).filter(Boolean),
    desc: $("f-desc").value.trim(),
  };
  const PROV = { contact:"f-contact", phone:"f-phone", email:"f-email", horaLimite:"f-limite", minimo:"f-minimo" };
  for(const [k,id] of Object.entries(PROV)){
    if(isProv) data[k] = $(id).value.trim();
    else if(old && k in old) data[k] = deleteField();
  }
  if(cat === "recetas" && $("f-sub").value) data.sub = $("f-sub").value;
  else if(old && "sub" in old) data.sub = deleteField();
  if(isProv) data.dias = [...document.querySelectorAll("#daysPicker .day.on")].map(b=>b.dataset.d);
  else if(old && "dias" in old) data.dias = deleteField();
  return data;
}

async function saveDoc(){
  if(!puedeEditar()){ alert("Tu cuenta es de solo lectura."); return; }
  const files = [...$("f-file").files];
  if(!editingId && files.length > 1) return saveMany(files);

  const title = $("f-title").value.trim();
  if(!title){ $("f-title").focus(); return; }
  const btn = $("saveDoc");
  btn.disabled = true; btn.textContent = "Guardando…";

  const old = editingId ? DOCS.find(x => x.id === editingId) : null;
  const data = { title, ...datosFormulario(old) };
  const isProv = data.cat === "proveedores";

  const file = isProv ? null : files[0];   // el archivo general no se usa en proveedores
  let subido = null;
  const subidosProv = [];
  let aBorrar = [];
  try{
    if(isProv){
      data.productos = productosDelFormulario();
      if(cpLinkedProv) data.cpProveedor = cpLinkedProv;
      data.archivos = await prepararArchivosProveedor(btn, subidosProv);
      aBorrar = formArch.filter(a => a.quitar && a.path).map(a => a.path);
    }
    if(file){
      if(!navigator.onLine) throw new AvisoUsuario("Sin conexión no se pueden subir archivos. Guarda la ficha sin archivo o espera a tener red.");
      btn.textContent = "Preparando…";
      const textoPdf = await textoBuscableDeArchivo(file);
      const f = await prepararArchivo(file);
      const path = `archivos/${Date.now()}_${f.name.replace(/[^a-zA-Z0-9._-]/g,"_")}`;
      await subir(path, f, pct => { btn.textContent = `Subiendo… ${pct}%`; });
      subido = path;
      Object.assign(data, { filePath:path, fileName:f.name, fileType:f.type, fileSize:f.size });
      if(textoPdf) Object.assign(data, { textoBuscable: textoPdf, textoIndexadoEn: new Date().toISOString() });
      else if(old && old.textoBuscable){ data.textoBuscable = deleteField(); data.textoIndexadoEn = deleteField(); }
      if(old && old.fileUrl) data.fileUrl = deleteField();
      if(old && old.link) data.link = deleteField();
    }else if(old && quitarArchivo){
      for(const k of ["filePath","fileName","fileType","fileSize","fileUrl","link","textoBuscable","textoIndexadoEn"]) if(k in old) data[k] = deleteField();
    }

    btn.textContent = "Guardando…";
    let write;
    if(old){ Object.assign(data, selloEdicion()); write = updateDoc(doc(db, COL, old.id), data); }
    else   { Object.assign(data, selloCreacion()); write = addDoc(collection(db, COL), data); }
    write.catch(()=>{});
    // Si en 8 s no hay respuesta del servidor, queda guardado en el móvil y se sube solo al volver la red.
    const res = await Promise.race([ write.then(()=>"ok"), sleep(8000).then(()=>"cola") ]);

    if(old && old.filePath && (subido || quitarArchivo) && res === "ok") borrarArchivo(old.filePath);
    if(res === "ok") aBorrar.forEach(borrarArchivo);
    closeOverlay("addOverlay");
    if(!old){ activeCat = "todas"; query_ = ""; $("search").value = ""; render(); }
    toast(res === "cola" ? "Guardado en el dispositivo. Se sincronizará al volver la conexión."
                         : (old ? "Cambios guardados" : "Ficha guardada"));
  }catch(e){
    if(subido) borrarArchivo(subido);   // no dejar archivos huérfanos
    subidosProv.forEach(borrarArchivo);
    alert(e instanceof AvisoUsuario ? e.message : "No se pudo guardar. Revisa tu conexión e inténtalo de nuevo.");
  }finally{
    btn.disabled = false; btn.textContent = "Guardar";
  }
}

// "folleto_verano-2026.pdf" -> "Folleto verano 2026"
function tituloDeArchivo(name){
  let t = String(name||"").replace(/\.[^.]+$/,"").replace(/[_\-.]+/g," ").replace(/\s+/g," ").trim();
  t = t ? t.charAt(0).toUpperCase() + t.slice(1) : "Documento";
  return t.slice(0, 200);
}

// Varios archivos de golpe: una ficha por archivo, con los mismos datos comunes.
async function saveMany(files){
  if(!navigator.onLine){ alert("Sin conexión no se pueden subir archivos. Espera a tener red."); return; }
  const btn = $("saveDoc");
  btn.disabled = true;
  const comunes = datosFormulario(null);
  const n = files.length;
  let ok = 0, cola = 0;
  const fallos = [];

  for(let i = 0; i < n; i++){
    const file = files[i];
    let subido = null;
    try{
      btn.textContent = `Preparando ${i+1}/${n}…`;
      const textoPdf = await textoBuscableDeArchivo(file);
      const f = await prepararArchivo(file);
      const path = `archivos/${Date.now()}_${i}_${f.name.replace(/[^a-zA-Z0-9._-]/g,"_")}`;
      await subir(path, f, pct => { btn.textContent = `Subiendo ${i+1}/${n}… ${pct}%`; });
      subido = path;
      const data = {
        ...comunes,
        title: tituloDeArchivo(file.name),
        filePath:path, fileName:f.name, fileType:f.type, fileSize:f.size,
        ...(textoPdf ? { textoBuscable: textoPdf, textoIndexadoEn: new Date().toISOString() } : {}),
        ...selloCreacion(),
      };
      const write = addDoc(collection(db, COL), data);
      write.catch(()=>{});
      const res = await Promise.race([ write.then(()=>"ok"), sleep(8000).then(()=>"cola") ]);
      if(res === "cola") cola++; else ok++;
    }catch(e){
      if(subido) borrarArchivo(subido);
      fallos.push(`• ${file.name}: ${e instanceof AvisoUsuario ? e.message : "no se pudo subir"}`);
    }
  }

  btn.disabled = false; btn.textContent = "Guardar";
  if(ok + cola > 0){
    closeOverlay("addOverlay");
    activeCat = "todas"; query_ = ""; $("search").value = ""; render();
    toast(`${ok + cola} ficha(s) creadas` + (cola ? " (algunas se sincronizarán al volver la conexión)" : ""));
  }
  if(fallos.length) alert(`No se pudieron subir ${fallos.length} de ${n}:\n\n${fallos.join("\n")}`);
}

/* ==================== PAPELERA (borrado suave, 30 días) ====================
   Eliminar ya no borra: marca borrado:true y desaparece de las vistas.
   Solo un administrador restaura o borra definitivamente desde la Papelera.
   Los archivos de Storage se conservan hasta el borrado definitivo. */
const selloBorrado = () => ({ borrado: true, borradoEn: serverTimestamp(), borradoPor: miEmail(), ...selloEdicion() });
async function mandarAPapelera(nombre, id){
  await updateDoc(doc(db, nombre, id), selloBorrado());
}
async function removeDoc(id){
  const d = DOCS.find(x=>x.id===id); if(!d) return;
  if(!puedeEditar()){ alert("Tu cuenta es de solo lectura."); return; }
  if(!confirm(`¿Mover «${d.title}» a la papelera? Se podrá restaurar durante 30 días.`)) return;
  try{
    const write = mandarAPapelera(COL, id);
    write.catch(()=>{});
    await Promise.race([ write.then(()=>"ok"), sleep(8000).then(()=>"cola") ]);
    closeOverlay("viewOverlay");
    toast("Ficha movida a la papelera");
  }catch(e){ alert("No se pudo eliminar. Inténtalo de nuevo."); }
}
const ETIQUETA_PAPELERA = { documentos: "Ficha", eventos: "Evento", pedidos: "Pedido" };
function tituloPapelera(nombre, d){
  if(nombre === "eventos") return `${d.cliente || "Evento"}${d.fecha ? " · " + d.fecha : ""}`;
  if(nombre === "pedidos") return `${d.prov || "Pedido"}${d.entrega ? " · entrega " + d.entrega : ""}`;
  return d.title || "Ficha";
}
function itemsPapelera(){
  const items = [];
  for(const nombre of Object.keys(BORRADOS))
    for(const d of BORRADOS[nombre])
      if(esAdmin() || d.borradoPor === miEmail()) items.push({ nombre, d });
  return items.sort((a, b) => fechaMs(b.d.borradoEn) - fechaMs(a.d.borradoEn));
}
function abrirPapelera(){
  const items = itemsPapelera();
  const caja = $("papeleraList");
  if(!items.length){
    caja.innerHTML = `<p style="margin:0">La papelera está vacía${esAdmin() ? "" : " (solo ves lo que has eliminado tú)"}.</p>`;
  }else{
    caja.innerHTML = items.map(({ nombre, d }) => {
      const dias = Math.floor((Date.now() - fechaMs(d.borradoEn)) / 86400000);
      const cuando = fechaMs(d.borradoEn) ? new Date(fechaMs(d.borradoEn)).toLocaleDateString("es-ES") : "";
      return `<div style="display:flex;gap:10px;align-items:center;justify-content:space-between;padding:10px 0;border-bottom:1px solid var(--line,#e5e0d5)">
        <div><b>${escapeHtml(tituloPapelera(nombre, d))}</b>
          <div style="font-size:12.5px;opacity:.75">${ETIQUETA_PAPELERA[nombre]}${d.centro ? " · " + escapeHtml(centroShort(d.centro)) : ""} · eliminado ${cuando}${d.borradoPor ? " por " + escapeHtml(d.borradoPor) : ""} · hace ${dias} día(s)</div></div>
        ${esAdmin() ? `<span style="white-space:nowrap"><button class="btn-ghost" data-restaurar="${nombre}:${d.id}">Restaurar</button>
        <button class="btn-ghost" data-borrar-def="${nombre}:${d.id}">Borrar definitivo</button></span>` : ""}
      </div>`;
    }).join("");
    caja.querySelectorAll("[data-restaurar]").forEach(b => b.addEventListener("click", () => restaurarDePapelera(...b.dataset.restaurar.split(":"))));
    caja.querySelectorAll("[data-borrar-def]").forEach(b => b.addEventListener("click", () => borrarDefinitivo(...b.dataset.borrarDef.split(":"))));
  }
  show("papeleraOverlay");
}
async function restaurarDePapelera(nombre, id){
  if(!esAdmin()) return;
  try{
    await updateDoc(doc(db, nombre, id), { borrado: false, borradoEn: deleteField(), borradoPor: deleteField(), ...selloEdicion() });
    toast("Restaurado");
    setTimeout(abrirPapelera, 400);
  }catch(_){ alert("No se pudo restaurar."); }
}
async function borrarDefinitivo(nombre, id){
  if(!esAdmin()) return;
  const d = (BORRADOS[nombre] || []).find(x => x.id === id);
  if(!confirm(`¿Borrar definitivamente «${d ? tituloPapelera(nombre, d) : ""}»? Esto ya no se puede deshacer.`)) return;
  try{
    await deleteDoc(doc(db, nombre, id));
    if(nombre === "documentos" && d){
      borrarArchivo(d.filePath);
      (d.archivos || []).forEach(a => borrarArchivo(a.path));
    }
    toast("Borrado definitivo hecho");
    setTimeout(abrirPapelera, 400);
  }catch(_){ alert("No se pudo borrar definitivamente."); }
}
async function limpiarPapelera(){
  if(!esAdmin()) return;
  const limite = Date.now() - 30 * 86400000;
  const viejos = itemsPapelera().filter(({ d }) => fechaMs(d.borradoEn) && fechaMs(d.borradoEn) < limite);
  if(!viejos.length){ toast("No hay nada con más de 30 días"); return; }
  if(!confirm(`¿Borrar definitivamente ${viejos.length} elemento(s) con más de 30 días en la papelera?`)) return;
  let ok = 0;
  for(const { nombre, d } of viejos){
    try{
      await deleteDoc(doc(db, nombre, d.id));
      if(nombre === "documentos"){ borrarArchivo(d.filePath); (d.archivos || []).forEach(a => borrarArchivo(a.path)); }
      ok++;
    }catch(_){}
  }
  toast(`Papelera limpia: ${ok} borrado(s) definitivo(s)`);
  setTimeout(abrirPapelera, 400);
}

/* ==================== UTILIDADES ==================== */
function parseDriveId(url){
  if(!url) return null;
  const patterns = [/\/file\/d\/([a-zA-Z0-9_-]+)/, /[?&]id=([a-zA-Z0-9_-]+)/, /\/d\/([a-zA-Z0-9_-]+)/];
  for(const p of patterns){ const m = url.match(p); if(m) return m[1]; }
  return null;
}
let toastTimer = null;
function toast(msg){
  const t = $("toast"); t.textContent = msg; t.classList.add("show");
  clearTimeout(toastTimer); toastTimer = setTimeout(()=>t.classList.remove("show"), 3200);
}

function centroVisible(d){
  if(activeCentro === "todos") return true;
  const c = centroDe(d);
  return c === activeCentro || c === AMBOS;
}
function matchesQuery(d, q){
  if(!q) return true;
  const hay = [d.title, d.desc, d.contact, d.phone, d.email, d.fileName, catById(d.cat).name, subName(d.sub), ...(d.tags||[]),
               ...((d.receta && d.receta.ingredientes) || []),
               ...(d.productos||[]).map(p => p.n), ...(d.archivos||[]).map(a => a.name)].map(norm).join(" | ");
  const palabras = q.split(/\s+/);
  if(palabras.every(w => hay.includes(w))) return true;
  // Texto extraído del PDF al subirlo o con «Indexar texto» (Fase 3).
  if(d.textoBuscable){
    const todo = hay + " | " + norm(d.textoBuscable);
    return palabras.every(w => todo.includes(w));
  }
  return false;
}
function subVisible(d){
  if(activeCat !== "recetas" || activeSub === "todas") return true;
  return activeSub === SIN_SUB ? !SUBCATS.some(s=>s.id===d.sub) : d.sub === activeSub;
}
function currentList(){
  const q = norm(query_.trim());
  return DOCS.filter(d => centroVisible(d) && (activeCat==="todas" || d.cat===activeCat) && subVisible(d) && matchesQuery(d, q));
}

/* ==================== VISOR PDF (renderizado por páginas visibles) ==================== */
const PDFJS_VER = "6.1.200";
let pdfjsLib = null;
async function ensurePdfjs(){
  if(pdfjsLib) return pdfjsLib;
  pdfjsLib = await import(`https://cdnjs.cloudflare.com/ajax/libs/pdf.js/${PDFJS_VER}/pdf.min.mjs`);
  pdfjsLib.GlobalWorkerOptions.workerSrc = `https://cdnjs.cloudflare.com/ajax/libs/pdf.js/${PDFJS_VER}/pdf.worker.min.mjs`;
  return pdfjsLib;
}

/* Texto buscable de un PDF (Fase 3): se extrae al subirlo y se guarda en la
   ficha (textoBuscable, máx. 50.000 caracteres) para que el buscador encuentre
   palabras de dentro del documento. Si es un escaneo sin texto, queda vacío. */
const MAX_TEXTO_BUSCABLE = 50000;
async function extraerTextoPdfDatos(datos){
  const lib = await ensurePdfjs();
  const tarea = lib.getDocument({ data: datos });
  const pdf = await tarea.promise;
  let out = "";
  try{
    for(let i = 1; i <= pdf.numPages && out.length < MAX_TEXTO_BUSCABLE; i++){
      const page = await pdf.getPage(i);
      const tc = await page.getTextContent();
      out += tc.items.map(it => ("str" in it ? it.str : "") + (it.hasEOL ? "\n" : " ")).join("") + "\n";
    }
  }finally{ try{ await tarea.destroy(); }catch(_){} }
  return out.replace(/[ \t]+/g, " ").trim().slice(0, MAX_TEXTO_BUSCABLE);
}
async function textoBuscableDeArchivo(file){
  if(!file || !(/pdf/i.test(file.type || "") || /\.pdf$/i.test(file.name || ""))) return "";
  try{ return await extraerTextoPdfDatos(new Uint8Array(await file.arrayBuffer())); }
  catch(_){ return ""; }   // si no se puede leer, la subida sigue igual
}
async function indexarPdf(d, btn){
  if(!puedeEditar() || !d.filePath) return;
  const txtBtn = btn ? btn.innerHTML : "";
  if(btn){ btn.disabled = true; btn.textContent = "Indexando…"; }
  try{
    const blob = await getBlob(storageRef(storage, d.filePath));
    const texto = await extraerTextoPdfDatos(new Uint8Array(await blob.arrayBuffer()));
    if(texto.replace(/\s/g, "").length < 40){
      alert("Este PDF no tiene texto que se pueda leer (parece un escaneo o una foto), así que no se puede indexar para el buscador.");
      return;
    }
    await updateDoc(doc(db, COL, d.id), { textoBuscable: texto, textoIndexadoEn: new Date().toISOString(), ...selloEdicion() });
    toast(`Texto indexado (${texto.length.toLocaleString("es-ES")} caracteres): ya se puede buscar dentro de este PDF`);
    openViewer(d.id);
  }catch(e){
    alert("No se pudo indexar el PDF. Revisa la conexión e inténtalo de nuevo.");
  }finally{
    if(btn && btn.isConnected){ btn.disabled = false; btn.innerHTML = txtBtn; }
  }
}

// Estado del visor abierto, para poder liberar memoria al cerrarlo.
let VS = null;
function cleanupViewer(){
  if(!VS) return;
  try{ VS.io && VS.io.disconnect(); }catch(_){}
  try{ VS.ioc && VS.ioc.disconnect(); }catch(_){}
  try{ VS.loadingTask && VS.loadingTask.destroy(); }catch(_){}
  VS.urls.forEach(u => URL.revokeObjectURL(u));
  VS = null;
}

async function renderPdf(src, container, my){
  container.innerHTML = `<div class="pdf-loading">Cargando documento…</div>`;
  try{
    const lib = await ensurePdfjs();
    if(VS !== my) return;
    my.loadingTask = lib.getDocument({ url: src });
    const pdf = await my.loadingTask.promise;
    if(VS !== my) return;
    my.pdf = pdf;
    const n = pdf.numPages;
    const first = await pdf.getPage(1);
    const vp1 = first.getViewport({ scale:1 });
    if(VS !== my) return;

    container.innerHTML = `<div class="pdf-counter" id="pdfCounter">1 / ${n}</div>`;
    const slots = [];
    for(let i=1; i<=n; i++){
      const s = document.createElement("div");
      s.className = "pdf-slot"; s.dataset.n = i;
      s.style.aspectRatio = `${vp1.width} / ${vp1.height}`;
      s.innerHTML = `<div class="pn">${i}</div>`;
      container.appendChild(s); slots.push(s);
    }

    const tasks = new Map();
    const draw = async slot => {
      if(slot.dataset.state) return;
      const token = String(Math.random());
      slot.dataset.state = token;
      try{
        const page = await pdf.getPage(+slot.dataset.n);
        if(slot.dataset.state !== token || VS !== my) return;
        const base = page.getViewport({ scale:1 });
        slot.style.aspectRatio = `${base.width} / ${base.height}`;
        const dpr = Math.min(window.devicePixelRatio || 1, 2);
        const viewport = page.getViewport({ scale: (Math.max(slot.clientWidth,200) / base.width) * dpr });
        const canvas = document.createElement("canvas");
        canvas.width = Math.floor(viewport.width); canvas.height = Math.floor(viewport.height);
        const t = page.render({ canvasContext: canvas.getContext("2d"), viewport });
        tasks.set(slot, t);
        await t.promise;
        tasks.delete(slot);
        if(slot.dataset.state !== token) return;
        slot.innerHTML = ""; slot.appendChild(canvas);
      }catch(_){ if(slot.dataset.state === token) delete slot.dataset.state; }
    };
    const release = slot => {
      if(!slot.dataset.state) return;
      const t = tasks.get(slot); if(t){ try{ t.cancel(); }catch(_){} tasks.delete(slot); }
      const cv = slot.querySelector("canvas"); if(cv){ cv.width = 0; cv.height = 0; }
      slot.innerHTML = `<div class="pn">${slot.dataset.n}</div>`;
      delete slot.dataset.state;
    };

    // Dibuja solo las páginas cercanas a la vista y libera las lejanas.
    my.io = new IntersectionObserver(entries => {
      for(const e of entries) e.isIntersecting ? draw(e.target) : release(e.target);
    }, { root:container, rootMargin:"1200px 0px" });
    const visibles = new Set();
    my.ioc = new IntersectionObserver(entries => {
      for(const e of entries) e.isIntersecting ? visibles.add(+e.target.dataset.n) : visibles.delete(+e.target.dataset.n);
      if(visibles.size){ const c = $("pdfCounter"); if(c) c.textContent = `${Math.min(...visibles)} / ${n}`; }
    }, { root:container, threshold:0.35 });
    slots.forEach(s => { my.io.observe(s); my.ioc.observe(s); });
    my.ready = true;
    const pb = document.querySelector('[data-act="print-file"]'); if(pb) pb.disabled = false;
  }catch(e){
    if(VS !== my) return;
    container.innerHTML = `<div class="pdf-error"><p>No se pudo mostrar el documento aquí.</p>
      <button class="btn-openpdf" data-act="open-out">Abrir fuera de la app</button></div>`;
    container.querySelector('[data-act="open-out"]').addEventListener("click", ()=>abrirFuera());
  }
}

// Descarga el archivo con la sesión iniciada (sin enlaces públicos permanentes).
async function obtenerArchivo(d, my){
  if(d.filePath){
    const r = storageRef(storage, d.filePath);
    try{
      const blob = await getBlob(r);
      const url = URL.createObjectURL(blob);
      if(VS !== my){ URL.revokeObjectURL(url); return null; }
      my.urls.push(url);
      return url;
    }catch(_){
      // Si el bucket aún no tiene CORS configurado, se usa un enlace temporal generado ahora.
      return await getDownloadURL(r);
    }
  }
  return d.fileUrl || null;   // fichas muy antiguas
}

async function abrirFuera(){
  const d = VS && (VS.file || DOCS.find(x=>x.id===VS.docId)); if(!d) return;
  try{
    const url = d.filePath ? await getDownloadURL(storageRef(storage, d.filePath)) : (d.fileUrl || d.link);
    if(url) window.open(url, "_blank", "noopener");
  }catch(_){ alert("No se pudo abrir el archivo. Revisa la conexión."); }
}
function descargar(){
  const d = VS && (VS.file || DOCS.find(x=>x.id===VS.docId)); if(!d || !VS.url) return;
  const a = document.createElement("a");
  a.href = VS.url; a.download = d.fileName || "documento"; a.target = "_blank"; a.rel = "noopener";
  document.body.appendChild(a); a.click(); a.remove();
}

/* ==================== COMPARTIR ====================
   Menús, catálogos, fichas, tarifas…: se comparte el archivo tal cual.
   Libros: solo páginas sueltas (se monta un PDF nuevo con las elegidas). */
const MAX_HOJAS = 20;          // páginas de un libro por envío
const MAX_MB_MOVIL = 30;       // en la app Android el archivo pasa por memoria
function fichaActual(){ return VS && DOCS.find(x => x.id === VS.docId); }
async function blobActual(){
  if(!VS || !VS.url) throw new AvisoUsuario("El archivo aún se está cargando. Espera un momento.");
  return (await fetch(VS.url)).blob();
}
const blobBase64 = blob => new Promise((ok, mal) => { const r = new FileReader(); r.onload = () => ok(String(r.result).split(",")[1]); r.onerror = mal; r.readAsDataURL(blob); });
async function compartirArchivo(blob, nombre, titulo){
  nombre = nombre.replace(/[\\/:*?"<>|]+/g, " ").replace(/\s+/g, " ").replace(/\s+\./g, ".").trim() || "documento";
  if(IS_NATIVE){
    const P = window.Capacitor.Plugins || {};
    if(!P.Share || !P.Filesystem) throw new AvisoUsuario("Para compartir hace falta la última versión de la app. Instala el APK nuevo.");
    if(blob.size > MAX_MB_MOVIL*1024*1024) throw new AvisoUsuario(`El archivo pesa ${(blob.size/1048576).toFixed(0)} MB, demasiado para compartirlo desde el móvil. Hazlo desde el ordenador.`);
    const w = await P.Filesystem.writeFile({ path:`compartir/${nombre}`, data: await blobBase64(blob), directory:"CACHE", recursive:true });
    try{ await P.Share.share({ title:titulo, dialogTitle:"Compartir", files:[w.uri] }); }
    catch(e){ if(!/cancel/i.test(String(e && e.message))) throw e; }
    return;
  }
  // App de Windows (.exe): se guarda en Descargas\Biblioteca y se abre la carpeta con el archivo marcado.
  if(window.escritorio && window.escritorio.guardarCompartir){
    await window.escritorio.guardarCompartir(nombre, new Uint8Array(await blob.arrayBuffer()));
    toast("Guardado en Descargas › Biblioteca. Arrástralo a WhatsApp o al correo.");
    return;
  }
  // En el .exe antiguo y en navegadores de PC no hay hoja de compartir fiable: se descarga.
  const escritorio = /Electron|Windows NT|Macintosh|X11/.test(navigator.userAgent) && !/Android|iPhone|iPad/.test(navigator.userAgent);
  const file = new File([blob], nombre, { type: blob.type || "application/octet-stream" });
  if(!escritorio && navigator.canShare && navigator.canShare({ files:[file] })){
    try{ await navigator.share({ files:[file], title:titulo }); return; }
    catch(e){ if(e.name === "AbortError") return; /* si el navegador no deja, se descarga */ }
  }
  descargarBlob(blob, nombre);
  toast("Descargado. Adjúntalo en WhatsApp o en el correo.");
}
async function compartir(){
  const d = fichaActual(); if(!d) return;
  const meta = VS.file || d;
  try{
    // Libro en PDF: solo páginas sueltas.
    if(d.cat === "libros" && !VS.file && !isImg(meta)){ abrirCompartirPaginas(d); return; }
    const blob = await blobActual();
    await compartirArchivo(blob, meta.fileName || d.title, d.title);
  }catch(e){ alert(e instanceof AvisoUsuario ? e.message : "No se pudo compartir el archivo."); }
}
function abrirCompartirPaginas(d){
  const n = VS.pdf ? VS.pdf.numPages : 0;
  if(!n){ alert("El libro aún se está cargando. Espera un momento."); return; }
  const actual = parseInt(($("pdfCounter") && $("pdfCounter").textContent) || "1", 10) || 1;
  $("shareTotal").textContent = `(el libro tiene ${n})`;
  $("sharePags").value = String(actual);
  $("shareInfo").textContent = `Puedes poner páginas sueltas y tramos, separados por comas. Máximo ${MAX_HOJAS} páginas por envío.`;
  $("shareErr").textContent = "";
  show("shareOverlay");
  setTimeout(() => $("sharePags").select(), 60);
}
// "12-15, 20" -> [12,13,14,15,20]
function leerPaginas(txt, n){
  const pags = [];
  for(const parte of String(txt).split(/[,;\s]+/).filter(Boolean)){
    const m = /^(\d+)(?:\s*-\s*(\d+))?$/.exec(parte);
    if(!m) throw new AvisoUsuario(`No entiendo «${parte}». Escribe por ejemplo: 12-15, 20`);
    let a = +m[1], b = m[2] ? +m[2] : a; if(b < a) [a, b] = [b, a];
    if(a < 1 || b > n) throw new AvisoUsuario(`El libro tiene ${n} páginas.`);
    for(let i = a; i <= b; i++) if(!pags.includes(i)) pags.push(i);
    if(pags.length > MAX_HOJAS) throw new AvisoUsuario(`Máximo ${MAX_HOJAS} páginas por envío.`);
  }
  if(!pags.length) throw new AvisoUsuario("Escribe qué páginas quieres compartir.");
  return pags.sort((x, y) => x - y);
}
const resumenPaginas = p => { const r = []; for(let i = 0; i < p.length; i++){ let j = i; while(p[j+1] === p[j] + 1) j++; r.push(j > i ? `${p[i]}-${p[j]}` : `${p[i]}`); i = j; } return r.join("_"); };
async function compartirPaginas(){
  const d = fichaActual(); if(!d || !VS.pdf) return;
  const b = $("shareGo"); $("shareErr").textContent = "";
  let pags;
  try{ pags = leerPaginas($("sharePags").value, VS.pdf.numPages); }
  catch(e){ $("shareErr").textContent = e.message; return; }
  b.disabled = true; b.textContent = "Preparando…";
  try{
    await cargarScript(PDFLIB_URL);
    const origen = await window.PDFLib.PDFDocument.load(await (await blobActual()).arrayBuffer(), { ignoreEncryption:true });
    const nuevo = await window.PDFLib.PDFDocument.create();
    nuevo.setTitle(`${d.title} · pág. ${resumenPaginas(pags).replace(/_/g, ", ")}`);
    (await nuevo.copyPages(origen, pags.map(p => p - 1))).forEach(pg => nuevo.addPage(pg));
    const blob = new Blob([await nuevo.save()], { type:"application/pdf" });
    closeOverlay("shareOverlay");
    await compartirArchivo(blob, `${d.title} - pag ${resumenPaginas(pags)}.pdf`, d.title);
  }catch(e){
    $("shareErr").textContent = e instanceof AvisoUsuario ? e.message : "No se pudieron extraer esas páginas de este PDF.";
  }finally{ b.disabled = false; b.textContent = "Compartir"; }
}

/* ==================== IMPRESIÓN ==================== */
function printHeadHtml(subtitulo){
  const fecha = new Date().toLocaleDateString("es-ES",{day:"numeric",month:"long",year:"numeric"});
  const titulo = activeCentro==="todos" ? "Biblioteca · Cocina" : `Biblioteca · ${centroName(activeCentro)}`;
  return `<div class="p-head">
    <div class="p-hanko">蔵</div>
    <div><div class="p-title">${escapeHtml(titulo)}</div>
    <div class="p-meta">${subtitulo} · ${fecha}</div></div>
  </div>`;
}
function itemHtml(d){
  const centro = `<b>Centro:</b> ${escapeHtml(centroName(centroDe(d)))}`;
  if(d.cat === "proveedores"){
    const linea = [
      d.contact?`<b>Contacto:</b> ${escapeHtml(d.contact)}`:"",
      d.phone?`<b>Tel:</b> ${escapeHtml(d.phone)}`:"",
      d.email?`<b>Email:</b> ${escapeHtml(d.email)}`:"",
      (d.dias||[]).length?`<b>Reparto:</b> ${d.dias.join(", ")}`:"",
      d.horaLimite?`<b>Pedir antes de:</b> ${escapeHtml(d.horaLimite)}`:"",
      d.minimo?`<b>Mínimo:</b> ${escapeHtml(d.minimo)}`:"",
      activeCentro==="todos" ? centro : "",
    ].filter(Boolean).join(" &nbsp;·&nbsp; ");
    const prods = (d.productos||[]).map(p => `${escapeHtml(p.n)}${p.f?` (${escapeHtml(p.f)})`:""}${p.p?`: ${escapeHtml(p.p)}`:""}`).join("; ");
    return `<div class="p-item"><div class="n">${escapeHtml(d.title)}</div>
      <div class="d">${linea || "—"}${prods?`<br><b>Productos:</b> ${prods}`:""}${d.desc?`<br>${escapeHtml(d.desc)}`:""}</div></div>`;
  }
  const r = d.receta;
  const extra = [
    d.cat==="recetas" && subName(d.sub) ? `<b>Tipo:</b> ${escapeHtml(subName(d.sub))}` : "",
    r && r.raciones ? `<b>Raciones:</b> ${escapeHtml(r.raciones)}` : "",
    r && (r.alergenos||[]).length ? `<b>Alérgenos:</b> ${r.alergenos.map(algName).join(", ")}` : "",
    d.desc?escapeHtml(d.desc):"",
    (d.tags&&d.tags.length)?`<b>Etiquetas:</b> ${d.tags.map(escapeHtml).join(", ")}`:"",
    activeCentro==="todos" ? centro : "",
  ].filter(Boolean).join(" &nbsp;·&nbsp; ");
  return `<div class="p-item"><div class="n">${escapeHtml(d.title)}</div>${extra?`<div class="d">${extra}</div>`:""}</div>`;
}
// En la app de escritorio se abre una vista previa en PDF; en el navegador, la impresión normal.
function imprimir(){
  if(window.escritorio && window.escritorio.imprimir){
    toast("Preparando la vista previa…");
    window.escritorio.imprimir().catch(() => window.print());
  } else window.print();
}
const PFOOT = `<div class="p-foot">Biblioteca privada · documento de uso interno</div>`;
function printList(){
  const list = currentList();
  if(list.length===0){ alert("No hay nada que imprimir con este filtro."); return; }
  const sub = (activeCat!=="todas" ? catById(activeCat).name : "Listado completo") +
              (query_.trim()?` · búsqueda “${escapeHtml(query_.trim())}”`:"") +
              ` · ${list.length} ${list.length===1?"ficha":"fichas"}`;
  let body = "";
  for(const c of CATS){
    const items = list.filter(d => d.cat===c.id);
    if(c.id === "recetas") items.sort((a,b) => (SUBCATS.findIndex(s=>s.id===a.sub)+99)%99 - (SUBCATS.findIndex(s=>s.id===b.sub)+99)%99 || a.title.localeCompare(b.title, "es"));
    if(!items.length) continue;
    body += `<div class="p-section"><div class="p-cat">${c.name} (${items.length})</div>${items.map(itemHtml).join("")}</div>`;
  }
  $("printArea").innerHTML = printHeadHtml(sub) + body + PFOOT;
  imprimir();
}
function printOne(id){
  const d = DOCS.find(x=>x.id===id); if(!d) return;
  $("printArea").innerHTML = printHeadHtml(catById(d.cat).name) + `<div class="p-section">${itemHtml(d)}</div>` + PFOOT;
  imprimir();
}
// Imprime el archivo (todas las páginas del PDF, o la imagen).
async function printFile(){
  const d = VS && (VS.file || DOCS.find(x=>x.id===VS.docId)); if(!d) return;
  const my = VS;
  const area = $("printArea");
  if(isImg(d) && VS.url){
    area.innerHTML = `<div class="p-page"><img src="${VS.url}" alt=""></div>`;
    const img = area.querySelector("img");
    await new Promise(r => { if(img.complete) r(); else { img.onload = r; img.onerror = r; } });
    imprimir(); return;
  }
  if(!my.pdf){ toast("Espera a que termine de cargar el documento"); return; }
  // App de Windows: el PDF original se abre en el programa de PDF (más nítido y con vista previa).
  if(window.escritorio && window.escritorio.abrirPdf && VS.url){
    try{
      const datos = new Uint8Array(await (await fetch(VS.url)).arrayBuffer());
      await window.escritorio.abrirPdf(d.fileName || d.title || "documento", datos);
      toast("Abierto en tu programa de PDF: imprime desde ahí");
      return;
    }catch(e){ /* si falla, se imprime como siempre */ }
  }
  const n = my.pdf.numPages;
  if(n > 60 && !confirm(`El documento tiene ${n} páginas. ¿Imprimirlo entero?`)) return;
  const btn = document.querySelector('[data-act="print-file"]');
  if(btn) btn.disabled = true;
  try{
    area.innerHTML = "";
    const cv = document.createElement("canvas");
    for(let i=1; i<=n; i++){
      if(VS !== my) return;
      toast(`Preparando impresión… ${i} / ${n}`);
      const page = await my.pdf.getPage(i);
      const vp = page.getViewport({ scale:1.6 });
      cv.width = Math.floor(vp.width); cv.height = Math.floor(vp.height);
      await page.render({ canvasContext: cv.getContext("2d"), viewport: vp }).promise;
      const blob = await new Promise(r => cv.toBlob(r, "image/jpeg", 0.9));
      const url = URL.createObjectURL(blob); my.urls.push(url);
      const div = document.createElement("div"); div.className = "p-page";
      div.innerHTML = `<img src="${url}" alt="">`;
      area.appendChild(div);
      page.cleanup();
    }
    cv.width = 0; cv.height = 0;
    await Promise.all([...area.querySelectorAll("img")].map(img => img.decode().catch(()=>{})));
    $("toast").classList.remove("show");
    imprimir();
  }finally{ if(btn) btn.disabled = false; }
}

/* ==================== RENDER ==================== */
function renderCentros(){
  const el = $("centros");
  const visibles = sinRestriccionCentro() ? CENTROS : CENTROS.filter(c => centrosPermitidos().includes(c.id));
  if(activeCentro !== "todos" && !visibles.some(c => c.id === activeCentro)) activeCentro = "todos";
  const opts = [{id:"todos", short:"Todos"}, ...visibles];
  el.innerHTML = opts.map(c => `<button class="centro ${activeCentro===c.id?'active':''}" role="tab" aria-selected="${activeCentro===c.id}" data-centro="${c.id}">${escapeHtml(c.short)}</button>`).join("");
  el.querySelectorAll(".centro").forEach(b => b.addEventListener("click", () => {
    activeCentro = b.dataset.centro; store.set("bib.centro", activeCentro); render();
  }));
}
function renderFilters(){
  const el = $("filters");
  const base = DOCS.filter(centroVisible);
  const all = [{id:"todas",name:"Todas"}, ...CATS];
  el.innerHTML = all.map(c => {
    const n = c.id==="todas" ? base.length : base.filter(d=>d.cat===c.id).length;
    return `<button class="chip ${activeCat===c.id?'active':''}" data-cat="${c.id}">${c.name}${n?`<span class="n">${n}</span>`:""}</button>`;
  }).join("");
  el.querySelectorAll(".chip").forEach(b => b.addEventListener("click", () => { activeCat = b.dataset.cat; activeSub = "todas"; render(); }));
}
function renderSubfilters(){
  const el = $("subfilters");
  if(activeCat !== "recetas"){ el.classList.add("hidden"); el.innerHTML = ""; return; }
  const recs = DOCS.filter(d => d.cat === "recetas" && centroVisible(d));
  const sin = recs.filter(d => !SUBCATS.some(s=>s.id===d.sub)).length;
  const opts = [{id:"todas", name:"Todas", n:recs.length},
    ...SUBCATS.map(s => ({...s, n:recs.filter(d=>d.sub===s.id).length})).filter(s => s.n || s.id===activeSub),
    ...(sin || activeSub===SIN_SUB ? [{id:SIN_SUB, name:"Sin clasificar", n:sin}] : [])];
  if(!opts.some(o=>o.id===activeSub)) activeSub = "todas";
  el.classList.toggle("hidden", recs.length === 0);
  el.innerHTML = `<span class="lbl">Tipo</span>` + opts.map(o =>
    `<button class="subchip ${activeSub===o.id?"active":""}" data-sub="${o.id}">${escapeHtml(o.name)}${o.n?`<span class="n">${o.n}</span>`:""}</button>`).join("");
  el.querySelectorAll(".subchip").forEach(b => b.addEventListener("click", () => { activeSub = b.dataset.sub; render(); }));
}

const ICO = {
  user:`<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="8" r="4"/><path d="M4 21v-1a6 6 0 0 1 12 0v1"/></svg>`,
  phone:`<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M22 16.9v3a2 2 0 0 1-2.2 2 19.8 19.8 0 0 1-8.6-3 19.5 19.5 0 0 1-6-6 19.8 19.8 0 0 1-3-8.6A2 2 0 0 1 4.1 2h3a2 2 0 0 1 2 1.7c.1.9.3 1.8.6 2.6a2 2 0 0 1-.4 2.1L8.1 9.5a16 16 0 0 0 6 6l1.1-1.1a2 2 0 0 1 2.1-.4c.8.3 1.7.5 2.6.6a2 2 0 0 1 1.7 2Z"/></svg>`,
  mail:`<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="3" y="5" width="18" height="14" rx="2"/><path d="m3 7 9 6 9-6"/></svg>`,
  shop:`<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M3 21h18M6 21V7l6-4 6 4v14M10 21v-4h4v4"/></svg>`,
  cal:`<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M16 3v4M8 3v4M3 9h18M5 5h14a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2Z"/></svg>`,
  clock:`<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/></svg>`,
  euro:`<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M18 7a6 6 0 1 0 0 10M4 10h10M4 14h10"/></svg>`,
  pin:`<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M12 21s-7-6.2-7-12a7 7 0 0 1 14 0c0 5.8-7 12-7 12Z"/><circle cx="12" cy="9" r="2.5"/></svg>`,
  share:`<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="18" cy="5" r="3"/><circle cx="6" cy="12" r="3"/><circle cx="18" cy="19" r="3"/><path d="m8.6 13.5 6.8 4M15.4 6.5l-6.8 4"/></svg>`,
  open:`<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M14 3h7v7M10 14 21 3M21 14v7H3V3h7"/></svg>`,
  print:`<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M6 9V2h12v7M6 18H4a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2h-2M6 14h12v8H6z"/></svg>`,
  down:`<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M12 4v12M6 10l6 6 6-6M4 20h16"/></svg>`,
  people:`<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="9" cy="8" r="3.5"/><path d="M2.5 20v-.5a6.5 6.5 0 0 1 13 0v.5M16 4.5a3.5 3.5 0 0 1 0 7M18.5 14a6.5 6.5 0 0 1 3 5.5v.5"/></svg>`,
  list:`<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M9 6h12M9 12h12M9 18h12M4 6h.01M4 12h.01M4 18h.01"/></svg>`,
  edit:`<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M12 20h9M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4Z"/></svg>`,
};

function render(){
  renderLista();
  $("centroLabel").textContent = activeCentro==="todos" ? "Todos los centros" : centroName(activeCentro);
  renderCentros();
  renderFilters();
  renderSubfilters();
  renderHoy();
  $("cpAllBtn").classList.toggle("hidden", activeCat !== "proveedores");
  $("cpProvBtn").classList.toggle("hidden", activeCat !== "proveedores");
  $("histBtn").classList.toggle("hidden", activeCat !== "proveedores");
  const grid = $("grid");
  const list = currentList();
  const q = query_.trim();
  $("count").innerHTML =
    `<b>${list.length}</b> ${list.length===1?"ficha":"fichas"}` +
    (activeCat!=="todas" ? ` en ${catById(activeCat).name}` : "") +
    (activeCat==="recetas" && activeSub!=="todas" ? ` · ${activeSub===SIN_SUB ? "Sin clasificar" : escapeHtml(subName(activeSub))}` : "") + (q ? ` · “${escapeHtml(q)}”` : "");

  if(list.length===0){
    const vacia = DOCS.filter(centroVisible).length===0;
    grid.innerHTML = `<div class="empty">
      <div class="mark">空</div>
      <h3>${vacia ? "Aún no hay nada aquí" : "Nada por aquí"}</h3>
      <p>${vacia ? "Añade la primera ficha y empieza a organizarlo todo." : "Prueba con otra categoría o búsqueda."}</p>
      <button class="btn-add" id="emptyAdd"><svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" stroke-width="2.2"><path d="M12 5v14M5 12h14"/></svg>Añadir</button>
    </div>`;
    $("emptyAdd").addEventListener("click", ()=>openForm());
    return;
  }

  const anim = firstPaint; firstPaint = false;
  grid.innerHTML = list.map((d,i) => {
    const c = catById(d.cat);
    const isProv = d.cat === "proveedores";
    const badges = [
      activeCentro==="todos" ? `<span class="badge">${escapeHtml(centroShort(centroDe(d)))}</span>` : "",
      isProv && (d.dias||[]).includes(HOY) ? `<span class="badge hoy">Reparte hoy</span>` : "",
      d._pend ? `<span class="badge pend">Sin sincronizar</span>` : "",
    ].join("");
    let middle;
    const r = d.receta;
    if(r){
      const nIng = (r.ingredientes||[]).filter(l=>!l.startsWith("## ")).length;
      const tiempo = r.tiempoTotal || r.tiempoCoc || r.tiempoPrep;
      middle = `<div class="rline">
          ${nIng?`<span>${ICO.list}${nIng} ingredientes</span>`:""}
          ${tiempo?`<span>${ICO.clock}${escapeHtml(tiempo)}</span>`:""}
          ${r.raciones?`<span>${ICO.people}${escapeHtml(r.raciones)}</span>`:""}
        </div>${d.desc ? `<p>${escapeHtml(d.desc)}</p>` : ""}`;
    } else if(isProv){
      const nProd = (d.productos||[]).length;
      const nArch = (d.archivos||[]).length + ((d.filePath||d.fileUrl||d.link) ? 1 : 0);
      middle = `<div class="contact-line">
        ${d.contact?`<span>${ICO.user}${escapeHtml(d.contact)}</span>`:""}
        ${d.phone?`<span>${ICO.phone}${escapeHtml(d.phone)}</span>`:""}
        ${nProd||nArch ? `<span>${ICO.list}${[nProd?`${nProd} producto${nProd===1?"":"s"}`:"", nArch?`${nArch} archivo${nArch===1?"":"s"}`:""].filter(Boolean).join(" · ")}</span>` : ""}
      </div>${!d.contact && !d.phone && d.desc ? `<p>${escapeHtml(d.desc)}</p>` : ""}`;
    } else { middle = d.desc ? `<p>${escapeHtml(d.desc)}</p>` : ""; }
    const tieneArchivo = d.filePath || d.fileUrl || d.link;
    const kind = d.cat === "recetas" && subName(d.sub) ? `${c.name} · ${subName(d.sub)}` : c.name;
    const thumb = r && r.imagen ? `<img class="thumb" src="${escapeHtml(r.imagen)}" alt="" loading="lazy" referrerpolicy="no-referrer">` : "";
    return `<article class="doc${anim?" anim":""}" tabindex="0" data-id="${d.id}" style="--cat:${c.color};${anim?`animation-delay:${Math.min(i,15)*40}ms`:""}">
      ${thumb}<div class="krow"><span class="kind">${escapeHtml(kind)}</span>${badges}</div>
      <h3>${escapeHtml(d.title)}</h3>
      ${middle}
      <div class="tags">${(d.tags||[]).map(t=>`<span class="tag">${escapeHtml(t)}</span>`).join("")}</div>
      <div class="open-hint">${ICO.open}${r?"Ver receta":isProv||!tieneArchivo?"Ver ficha":"Abrir documento"}</div>
    </article>`;
  }).join("");

  grid.querySelectorAll(".doc .thumb").forEach(img => img.addEventListener("error", () => img.remove()));
  grid.querySelectorAll(".doc").forEach(el => {
    const open = () => openViewer(el.dataset.id);
    el.addEventListener("click", open);
    el.addEventListener("keydown", e => { if(e.key==="Enter"||e.key===" "){e.preventDefault();open();} });
  });
}

/* ==================== VISOR / FICHA ==================== */
function openViewer(id){
  const d = DOCS.find(x => x.id===id); if(!d) return;
  cleanupViewer();
  const my = VS = { docId:id, urls:[], url:null, pdf:null };
  $("viewTitle").textContent = d.title;
  const content = $("viewerContent");
  const hasFile = !!(d.filePath || d.fileUrl);
  const driveId = !hasFile ? parseDriveId(d.link) : null;

  const media = hasFile ? `<div id="mediaBox"><div class="media-loading">Cargando archivo…</div></div>`
              : driveId ? `<iframe class="viewer-frame" src="https://drive.google.com/file/d/${driveId}/preview" allow="autoplay"></iframe>`
              : "";
  const fileBtns = hasFile ? `
      <button class="btn-vprint web-only" data-act="print-file" ${isImg(d)?"":"disabled"}>${ICO.print} Imprimir</button>
      <button class="btn-vprint web-only" data-act="download">${ICO.down} Descargar</button>
      <button class="btn-vprint native-only" data-act="open-out">${ICO.open} Abrir fuera</button>
      <button class="btn-vprint" data-act="share" style="color:var(--frio);border-color:var(--frio)">${ICO.share} ${d.cat === "libros" && !isImg(d) ? "Compartir páginas" : "Compartir"}</button>`
    : d.link ? `<a class="btn-vprint" href="${escapeHtml(d.link)}" target="_blank" rel="noopener">${ICO.open} Abrir en Drive</a>` : "";
  const auditoria = d.editadoPor ? `<div style="font-size:12px;opacity:.7;padding:6px 2px">Última edición: ${escapeHtml(d.editadoPor)}${fechaMs(d.editadoEn) ? " · " + new Date(fechaMs(d.editadoEn)).toLocaleString("es-ES") : ""}</div>` : "";
  const meta = (extra) => auditoria + `<div class="viewer-meta">
      <div class="left">${puedeEditar() ? `<button class="btn-del" data-act="del">Eliminar</button><button class="btn-vprint" data-act="edit">${ICO.edit} Editar</button>` : ""}</div>
      <div class="actions">${extra}${fileBtns}</div></div>`;

  if(d.cat === "proveedores"){
    const telHref = (d.phone||"").replace(/[^+\d]/g,"");
    const wa = waNumber(d.phone);
    const diasSet = new Set(d.dias||[]);
    const diasHtml = DIAS.map(x=>`<div class="pday ${diasSet.has(x)?'on':''} ${x===HOY?'today':''}" title="${x===HOY?'Hoy':''}">${x}</div>`).join("");
    const row = (ico, lbl, val) => `<div class="prow"><div class="ico">${ico}</div><div><div class="lbl">${lbl}</div>${val}</div></div>`;
    const v = (txt, html) => txt ? `<div class="val">${html ?? escapeHtml(txt)}</div>` : `<div class="val muted">—</div>`;
    content.innerHTML = `
      <div class="pfiche">
        ${row(ICO.shop, "Proveedor", v(d.title))}
        ${row(ICO.user, "Persona de contacto", v(d.contact))}
        ${row(ICO.phone, "Teléfono", v(d.phone, `<a href="tel:${telHref}">${escapeHtml(d.phone)}</a>${wa?`<a class="wa" href="https://wa.me/${wa}" target="_blank" rel="noopener">WhatsApp</a>`:""}`))}
        ${d.email ? row(ICO.mail, "Correo para pedidos", v(d.email, `<a href="mailto:${escapeHtml(d.email)}">${escapeHtml(d.email)}</a>`)) : ""}
        ${row(ICO.cal, "Días de reparto", `<div class="pdays">${diasHtml}</div>`)}
        ${d.horaLimite ? row(ICO.clock, "Hora límite de pedido", v(d.horaLimite)) : ""}
        ${d.minimo ? row(ICO.euro, "Pedido mínimo", v(d.minimo)) : ""}
        ${row(ICO.pin, "Centro", v(centroName(centroDe(d))))}
      </div>
      ${d.desc?`<div class="pnotes">${escapeHtml(d.desc)}</div>`:""}
      ${productosHtml(d)}
      ${pedidosFichaHtml(d)}
      ${archivosHtml(d, "precios")}
      ${archivosHtml(d, "catalogos")}
      <div id="provMedia"></div>
      <div class="viewer-meta">
        <div class="left">${puedeEditar() ? `<button class="btn-del" data-act="del">Eliminar</button><button class="btn-vprint" data-act="edit">${ICO.edit} Editar</button>` : ""}</div>
        <div class="actions"><button class="btn-vprint" data-act="pedido" style="color:var(--prov);border-color:var(--prov)">${ICO.list} Hacer pedido</button>
          <button class="btn-vprint web-only" data-act="print-one">${ICO.print} Imprimir ficha</button>
          <span id="provFileBtns" class="hidden" style="display:contents">
            <button class="btn-vprint web-only" data-act="print-file">${ICO.print} Imprimir archivo</button>
            <button class="btn-vprint web-only" data-act="download">${ICO.down} Descargar</button>
            <button class="btn-vprint native-only" data-act="open-out">${ICO.open} Abrir fuera</button>
            <button class="btn-vprint" data-act="share" style="color:var(--frio);border-color:var(--frio)">${ICO.share} Compartir</button>
          </span></div></div>`;
  }else if(d.receta){
    content.innerHTML = recetaHtml(d) + media +
      meta(`<button class="btn-vprint web-only" data-act="print-rec">${ICO.print} Imprimir receta</button>` +
        (puedeEditar() && d.filePath && isPdf(d) ? `<button class="btn-vprint" data-act="indexar">${d.textoBuscable ? "Reindexar texto" : "Indexar texto"}</button>` : ""));
  }else if(hasFile || driveId){
    const convertible = d.cat === "recetas" && hasFile && isPdf(d);
    content.innerHTML = media +
      (d.desc ? `<div class="vinfo">${escapeHtml(d.desc)}</div>` : "") +
      meta((convertible ? `<button class="btn-vprint" data-act="convertir" style="color:var(--shu);border-color:#e4c9c6">${ICO.edit} Pasar a ficha de receta</button>` : "") +
        (puedeEditar() && d.filePath && isPdf(d) ? `<button class="btn-vprint" data-act="indexar" title="Extrae el texto del PDF para poder buscar dentro de él">${d.textoBuscable ? "Reindexar texto" : "Indexar texto"}</button>` : ""));
  }else{
    content.innerHTML = `
      <div class="viewer-fallback"><p>Esta ficha <b>no tiene archivo</b> todavía.</p><p style="margin-top:8px">Pulsa <b>Editar</b> para adjuntarle uno.</p></div>
      ${d.desc ? `<div class="vinfo">${escapeHtml(d.desc)}</div>` : ""}
      ${meta(`<button class="btn-vprint web-only" data-act="print-one">${ICO.print} Imprimir ficha</button>`)}`;
  }

  const on = (act, fn) => content.querySelectorAll(`[data-act="${act}"]`).forEach(b => b.addEventListener("click", fn));
  on("del", () => removeDoc(d.id));
  on("edit", () => { closeOverlay("viewOverlay"); openForm(d.id); });
  on("print-one", () => printOne(d.id));
  on("pedido", () => abrirPedido(d.id));
  on("historial", () => abrirHistorial(d.id));
  on("prep-abrir", e => abrirPedido(d.id, PREPARADOS.find(p => p.id === e.currentTarget.dataset.id)));
  on("prep-del", async e => {
    if(!confirm("¿Descartar este pedido preparado?")) return;
    try{ await mandarAPapelera("pedidos", e.currentTarget.dataset.id); toast("Pedido movido a la papelera"); openViewer(d.id); }catch(err){ alert("No se pudo descartar."); }
  });
  on("print-rec", () => printReceta(d.id, (VS && VS.factor) || 1));
  on("convertir", e => convertirPdf(d, e.currentTarget));
  on("indexar", e => indexarPdf(d, e.currentTarget));
  on("print-file", () => printFile());
  on("download", () => descargar());
  on("open-out", () => abrirFuera());
  on("share", () => compartir());
  if(d.receta) activarReceta(d, content);
  if(d.cat === "proveedores") activarProveedor(d, content);
  show("viewOverlay");

  if(hasFile && d.cat !== "proveedores"){
    const box = $("mediaBox");
    obtenerArchivo(d, my).then(url => {
      if(VS !== my) return;
      if(!url){ box.innerHTML = `<div class="pdf-error"><p>No se encontró el archivo.</p></div>`; return; }
      my.url = url;
      if(isImg(d)){
        box.innerHTML = `<div class="imgwrap"><img src="${escapeHtml(url)}" alt=""></div>`;
      }else{
        box.innerHTML = `<div class="pdf-scroll" id="pdfScroll"></div>`;
        renderPdf(url, $("pdfScroll"), my);
      }
    }).catch(() => {
      if(VS !== my) return;
      box.innerHTML = `<div class="pdf-error"><p>No se pudo descargar el archivo. Revisa la conexión.</p></div>`;
    });
  }
}

/* ---- Apartados del proveedor en la ficha ---- */
// Archivos del proveedor por apartado; el archivo único de fichas antiguas va en Catálogos.
function archivosProveedor(d){
  const lista = (d.archivos||[]).map(a => ({ sec:a.sec, name:a.name, size:a.size,
    meta:{ filePath:a.path, fileName:a.name, fileType:a.type } }));
  if(d.filePath || d.fileUrl || d.link) lista.unshift({ sec:"catalogos", name: d.fileName || (d.link ? "Enlace de Drive" : "Archivo"),
    size:d.fileSize, meta:{ filePath:d.filePath, fileUrl:d.fileUrl, link:d.link, fileName:d.fileName, fileType:d.fileType } });
  return lista;
}
const fechaCorta = iso => { const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso||""); return m ? `${m[3]}/${m[2]}/${m[1].slice(2)}` : ""; };
const tamano = b => !b ? "" : b < 1048576 ? `${Math.max(1,Math.round(b/1024))} KB` : `${(b/1048576).toFixed(1)} MB`;

function productosHtml(d){
  const ps = d.productos || [];
  const filas = ps.map((p,i) => `<tr class="${p.alerta ? "alerta" : ""}" data-q="${escapeHtml(norm(p.n+" "+p.f))}">
      <td>${escapeHtml(p.n)}${p.alerta ? `<span class="alerta-tag" title="Variación de precio de al menos el ${UMBRAL_ALERTA_PRECIO} %">⚠ ${p.alerta.pct > 0 ? "+" : ""}${p.alerta.pct} %</span>` : ""}</td><td>${escapeHtml(p.f||"")}</td>
      <td class="pr">${escapeHtml(p.p||"—")}${varHtml(variacion(p.pa, p.p))}${p.pa ? `<div class="fe" title="Precio anterior">antes ${escapeHtml(p.pa)}</div>` : ""}</td><td class="fe">${fechaCorta(p.fecha)}</td></tr>`).join("");
  return `<div class="psec"><h4>Productos que se le compran ${ps.length?`<span class="n">${ps.length}</span>`:""}</h4>
    ${!ps.length ? `<div class="muted">Aún no hay productos. Pulsa <b>Editar</b> para añadirlos.</div>` : `
      ${ps.length > 8 ? `<input class="pfilter" id="prodFilter" placeholder="Buscar producto…">` : ""}
      <table class="ptable"><thead><tr><th>Producto</th><th>Formato</th><th>Precio</th><th>Actualizado</th></tr></thead>
      <tbody>${filas}</tbody></table>`}</div>`;
}
function archivosHtml(d, sec){
  const items = archivosProveedor(d).map((a,i)=>({a,i})).filter(x => x.a.sec === sec);
  const ext = n => ((n||"").split(".").pop()||"").toUpperCase().slice(0,4) || "DOC";
  return `<div class="psec"><h4>${SECCIONES[sec]} ${items.length?`<span class="n">${items.length}</span>`:""}</h4>
    ${!items.length ? `<div class="muted">Ninguno todavía.</div>` : `<div class="flist">${items.map(({a,i}) =>
      `<button class="fitem" data-file="${i}"><span class="ext">${escapeHtml(ext(a.name))}</span><span class="nm">${escapeHtml(a.name)}</span><span class="sz">${tamano(a.size)}</span></button>`).join("")}</div>`}</div>`;
}
function activarProveedor(d, content){
  const lista = archivosProveedor(d);
  content.querySelectorAll(".fitem").forEach(b => b.addEventListener("click", () => verArchivoProveedor(d, lista[+b.dataset.file].meta, b)));
  const pf = content.querySelector("#prodFilter");
  if(pf) pf.addEventListener("input", () => {
    const q = norm(pf.value.trim());
    content.querySelectorAll(".ptable tbody tr").forEach(tr => tr.style.display = !q || tr.dataset.q.includes(q) ? "" : "none");
  });
}
function verArchivoProveedor(d, meta, el){
  if(!meta.filePath && !meta.fileUrl){ if(meta.link) window.open(meta.link, "_blank", "noopener"); return; }
  cleanupViewer();
  const my = VS = { docId:d.id, urls:[], url:null, pdf:null, file:meta };
  $("viewerContent").querySelectorAll(".fitem").forEach(b => b.classList.toggle("sel", b === el));
  $("provFileBtns").classList.remove("hidden");
  const box = $("provMedia");
  box.innerHTML = `<div id="mediaBox"><div class="media-loading">Cargando archivo…</div></div>`;
  box.scrollIntoView({ behavior:"smooth", block:"start" });
  const mb = $("mediaBox");
  obtenerArchivo(meta, my).then(url => {
    if(VS !== my) return;
    if(!url){ mb.innerHTML = `<div class="pdf-error"><p>No se encontró el archivo.</p></div>`; return; }
    my.url = url;
    if(isImg(meta)) mb.innerHTML = `<div class="imgwrap"><img src="${escapeHtml(url)}" alt=""></div>`;
    else { mb.innerHTML = `<div class="pdf-scroll" id="pdfScroll"></div>`; renderPdf(url, $("pdfScroll"), my); }
  }).catch(() => {
    if(VS !== my) return;
    mb.innerHTML = `<div class="pdf-error"><p>No se pudo descargar el archivo. Revisa la conexión.</p></div>`;
  });
}

/* ==================== FORMULARIO (añadir / editar) ==================== */
function buildDaysPicker(){
  const el = $("daysPicker");
  el.innerHTML = DIAS.map(x=>`<button type="button" class="day" data-d="${x}">${x}</button>`).join("");
  el.querySelectorAll(".day").forEach(b=>b.addEventListener("click", ()=>b.classList.toggle("on")));
}
function syncForm(){
  const isProv = $("f-cat").value === "proveedores";
  $("subField").classList.toggle("hidden", $("f-cat").value !== "recetas");
  $("provFields").classList.toggle("hidden", !isProv);
  $("fileField").classList.toggle("hidden", isProv);   // los proveedores usan sus apartados
  $("f-title-label").textContent = isProv ? "Nombre del proveedor" : "Título";
  $("f-title").placeholder = isProv ? "Ej. Pescadería del Sur" : "Ej. Plan APPCC 2026";
  $("f-file-label").innerHTML = isProv ? 'Catálogo o tarifa <span>(PDF o imagen, opcional)</span>' : 'Archivo <span>(PDF o imagen, opcional)</span>';
  $("f-desc-label").innerHTML = isProv ? 'Notas <span>(opcional)</span>' : 'Descripción <span>(opcional)</span>';
  $("f-desc").placeholder = isProv ? "Ej. Condiciones de pago, cómo hacer el pedido…" : "Una línea para reconocerlo";
}
function syncFileUi(){
  const f = $("f-file").files[0];
  const fb = $("filebtn"), txt = $("filebtn-text");
  const old = editingId ? DOCS.find(x=>x.id===editingId) : null;
  const tieneArchivo = old && (old.filePath || old.fileUrl || old.link);
  const cf = $("curfile");
  cf.classList.toggle("hidden", !tieneArchivo || !!f);
  if(tieneArchivo){
    $("curfileName").textContent = "📎 " + (old.fileName || (old.link ? "Enlace de Drive" : "Archivo adjunto"));
    cf.classList.toggle("removed", quitarArchivo);
    $("curfileBtn").textContent = quitarArchivo ? "Deshacer" : "Quitar";
  }
  const n = $("f-file").files.length;
  if(f){ fb.classList.add("chosen"); txt.textContent = n > 1 ? `${n} archivos elegidos` : f.name; }
  else { fb.classList.remove("chosen"); txt.textContent = tieneArchivo ? "Reemplazar por otro archivo" : (editingId ? "Elegir archivo del dispositivo" : "Elegir uno o varios archivos"); }
  // Con varios archivos el título sale de cada nombre de archivo.
  const multi = n > 1;
  $("f-title").disabled = multi;
  $("f-title-multi").classList.toggle("hidden", !multi);
  $("f-file-hint").textContent = editingId
    ? `Máximo ${MAX_MB} MB. Las fotos grandes se reducen solas antes de subirlas.`
    : `Máximo ${MAX_MB} MB por archivo. Puedes elegir varios a la vez: se crea una ficha por cada uno.`;
}
/* ==================== LISTA DE LA COMPRA ====================
   Una lista sola, compartida por toda la cocina: se apunta lo que falta y se tacha al comprarlo.
   Cada cosa va a un centro (Guadiana / Cumbria); con "Todos" arriba se ven las de los dos.
   Funciona sin conexión: Firestore lo guarda y lo sube al volver la red. */
const listaCentroSel = () => $("listaCentro").value || "todos";
const deLista = it => { const c = listaCentroSel(); return c === "todos" || it.c === c || it.c === AMBOS; };
function renderLista(){
  const pend = LISTA.filter(it => !it.hecho).length;
  // Contador del botón: lo pendiente del centro elegido arriba
  const visPend = LISTA.filter(it => !it.hecho && (activeCentro === "todos" || it.c === activeCentro || it.c === AMBOS)).length;
  $("listaBdg").textContent = visPend; $("listaBdg").classList.toggle("hidden", !visPend);
  if(!$("listaOverlay").classList.contains("show")) return;
  const items = LISTA.filter(deLista);
  const p = items.filter(it => !it.hecho), h = items.filter(it => it.hecho)
    .sort((a,b) => (tsDate(b.hechoAt)||0) - (tsDate(a.hechoAt)||0));
  const verCentro = listaCentroSel() === "todos";
  const fila = it => `<div class="lc-item ${it.hecho ? "hecho" : ""}" data-id="${it.id}">
      <span class="ck">${it.hecho ? "✓" : ""}</span>
      <span class="tx">${escapeHtml(it.t)}${verCentro || it.por ? `<small>${[verCentro ? centroShort(it.c) : "", it.por ? it.por.split("@")[0] : ""].filter(Boolean).map(escapeHtml).join(" · ")}</small>` : ""}</span>
      <button type="button" class="x" data-del="${it.id}" title="Quitar de la lista" aria-label="Quitar">✕</button>
    </div>`;
  $("listaPend").innerHTML = p.length ? p.map(fila).join("") : `<div class="lc-vacia">No falta nada. Escribe arriba lo que haya que comprar.</div>`;
  $("listaHechos").innerHTML = h.map(fila).join("");
  $("listaHechosBox").classList.toggle("hidden", !h.length);
  $("listaHechosTit").textContent = `Comprado (${h.length})`;
  $("listaResumen").textContent = p.length ? `${p.length} por comprar` : "";
  $("listaEnviar").disabled = !p.length;
  document.querySelectorAll("#listaPend .lc-item, #listaHechos .lc-item").forEach(el => el.addEventListener("click", e => {
    const id = el.dataset.id, it = LISTA.find(x => x.id === id); if(!it) return;
    if(e.target.closest("[data-del]")){ deleteDoc(doc(db, "compra", id)).catch(()=>{}); return; }
    updateDoc(doc(db, "compra", id), { hecho: !it.hecho, hechoAt: it.hecho ? deleteField() : serverTimestamp() }).catch(()=>{});
  }));
}
function abrirLista(){
  const sel = $("listaCentro");
  sel.innerHTML = [`<option value="todos">Todos</option>`, ...CENTROS.map(c => `<option value="${c.id}">${escapeHtml(c.name)}</option>`)].join("");
  sel.value = activeCentro;
  show("listaOverlay");
  renderLista();
  setTimeout(() => $("listaNuevo").focus(), 80);
}
function añadirLista(e){
  e.preventDefault();
  const t = $("listaNuevo").value.trim(); if(!t) return;
  const c = listaCentroSel() === "todos" ? AMBOS : listaCentroSel();
  addDoc(collection(db, "compra"), { t:t.slice(0,200), c, hecho:false, por:(auth.currentUser && auth.currentUser.email) || "", createdAt:serverTimestamp() }).catch(()=>{});
  $("listaNuevo").value = ""; $("listaNuevo").focus();
}
function limpiarLista(){
  const h = LISTA.filter(it => it.hecho && deLista(it)); if(!h.length) return;
  if(!confirm(`¿Quitar de la lista las ${h.length} cosas ya compradas?`)) return;
  h.forEach(it => deleteDoc(doc(db, "compra", it.id)).catch(()=>{}));
}
async function enviarLista(){
  const p = LISTA.filter(it => !it.hecho && deLista(it)); if(!p.length) return;
  // Un bloque por hotel con su encabezado: con "Todos" no se mezclan centros.
  const txt = textoListaCompraWa(p, CENTROS);
  try{
    if(IS_NATIVE && window.Capacitor.Plugins && window.Capacitor.Plugins.Share){ await window.Capacitor.Plugins.Share.share({ title:"Lista de la compra", text:txt, dialogTitle:"Enviar la lista" }); return; }
    const movil = /Android|iPhone|iPad/.test(navigator.userAgent);
    if(movil && navigator.share){ await navigator.share({ title:"Lista de la compra", text:txt }); return; }
  }catch(e){ if(e && (e.name === "AbortError" || /cancel/i.test(String(e.message)))) return; }
  try{ await navigator.clipboard.writeText(txt); toast("Lista copiada: pégala en WhatsApp o en el correo"); }
  catch(_){ alert(txt); }
}

/* ---- Pasar la hoja escrita a mano con una foto ---- */
async function reducirFoto(f, lado = 2000){
  const bmp = await createImageBitmap(f);
  const k = Math.min(1, lado / Math.max(bmp.width, bmp.height));
  const c = document.createElement("canvas");
  c.width = Math.round(bmp.width*k); c.height = Math.round(bmp.height*k);
  const ctx = c.getContext("2d"); ctx.fillStyle = "#fff"; ctx.fillRect(0,0,c.width,c.height); ctx.drawImage(bmp, 0, 0, c.width, c.height);
  if(bmp.close) bmp.close();
  return c.toDataURL("image/jpeg", 0.85);
}
let LF = [];   // [{ t, t0, q, n, prov, notas, ok, duda, ya, marcada }]
let LF_MODO = "lista";
const provFichas = () => DOCS.filter(d => d.cat === "proveedores").sort((a,b) => a.title.localeCompare(b.title, "es"));
/* Ficha de proveedor que corresponde a lo escrito en la hoja ("Makro", "frutas paco"…). */
function buscarProv(nombre){
  const n = norm(nombre).trim(); if(!n) return null;
  const ps = provFichas(), pal = t => norm(t).split(/[^a-z0-9]+/).filter(w => w.length >= 4);
  return ps.find(d => norm(d.title).trim() === n)
      || ps.find(d => { const t = norm(d.title).trim(); return n.length >= 3 && (t.includes(n) || n.includes(t)); })
      || ps.find(d => { const a = pal(d.title), b = pal(n); return a.length && b.length && a.some(w => b.includes(w)); })
      || null;
}
/* Lee una o varias hojas. Con «añadir», las líneas se suman a las ya leídas. */
async function listaDesdeFoto(files, añadir = false){
  files = [...(files || [])].filter(f => /^image\//.test(f.type) || !f.type);
  if(!files.length) return;
  if(!añadir){
    LF = [];
    $("lfLeyendo").classList.remove("hidden"); $("lfRevisar").classList.add("hidden");
    $("lfAdd").disabled = true; $("lfAdd").textContent = "Añadir a la lista";
    show("lfOverlay");
  }
  $("lfErr").textContent = ""; $("lfMasBtn").classList.add("hidden");
  const yaHay = new Set(LISTA.filter(it => !it.hecho).map(it => norm(it.t)));
  const clave = l => norm(l.n) + "|" + norm(l.prov);
  const antes = new Set(LF.map(clave));
  const hojaN = LF.length ? Math.max(...LF.map(l => l.hoja)) : 0;
  // Todas las hojas a la vez (como mucho 3 en paralelo); el resultado, en el orden elegido.
  let listas = 0;
  const aviso = () => { const t = files.length > 1 ? `Leyendo ${files.length} hojas… (${listas} de ${files.length} listas)` : "Leyendo la hoja…";
                        $("lfLeyendo").textContent = t; $("lfEstado").textContent = añadir ? t : ""; };
  aviso();
  const leer = async f => {
    try{ return await llamarLector("/compra", { imagen: await reducirFoto(f, 1600), tipo:"image/jpeg", proveedores: provFichas().map(d => d.title).slice(0, 200) }); }
    catch(e){ return { error: e instanceof AvisoUsuario ? e.message : "no se pudo leer la foto." }; }
    finally{ listas++; aviso(); }
  };
  const res = new Array(files.length); let sig = 0;
  await Promise.all(Array.from({ length: Math.min(3, files.length) }, async () => { while(sig < files.length){ const i = sig++; res[i] = await leer(files[i]); } }));
  let centro = ""; const fallos = [];
  res.forEach((r, i) => {
    const hoja = hojaN + i + 1;
    if(r.error){ fallos.push(`Hoja ${hoja}: ${r.error}`); return; }
    centro = centro || r.centro;
    r.lineas.forEach(l => {
      // El proveedor va en su etiqueta, no en el texto (así no sale dos veces).
      const prov = l.proveedor || "";
      const t = [l.cantidad, l.producto].filter(Boolean).join(" ") + (l.notas ? ` · ${l.notas}` : "");
      const conProv = t + (prov ? ` · ${(buscarProv(prov) || { title:prov }).title}` : "");
      const x = { t, t0:t, q:l.cantidad || "", n:l.producto, prov, notas:l.notas || "", ok:false, duda: /\(\?\)/.test(t),
                  ya: yaHay.has(norm(t)) || yaHay.has(norm(conProv)) || yaHay.has(norm(l.producto)), marcada: l.marcada, hoja };
      x.rep = antes.has(clave(x));          // ya venía en otra hoja
      antes.add(clave(x));
      LF.push(x);
    });
  });
  $("lfEstado").textContent = ""; $("lfMasBtn").classList.remove("hidden");
  $("lfErr").textContent = fallos.join(" ");
  if(!LF.length){ $("lfLeyendo").classList.add("hidden"); $("lfMasBtn").classList.add("hidden"); return; }
  if(!añadir){
    // Si casi todo lleva proveedor, lo normal es hacer pedidos; si no, pasarlo a la lista.
    LF_MODO = LF.filter(l => l.prov).length * 2 >= LF.length ? "pedidos" : "lista";
    const sel = $("lfCentro");
    sel.innerHTML = [...CENTROS, { id:AMBOS, name:"Los dos" }].map(c => `<option value="${c.id}">${escapeHtml(c.name)}</option>`).join("");
    sel.value = centro || (listaCentroSel() === "todos" ? AMBOS : listaCentroSel());
    $("lfLeyendo").classList.add("hidden"); $("lfRevisar").classList.remove("hidden");
    modoLF(LF_MODO);
  }else{
    LF.filter(l => l.hoja > hojaN).forEach(l => l.ok = okPorDefecto(l, LF_MODO));
    pintarLF();
  }
}
const okPorDefecto = (l, m) => !l.marcada && !l.rep && (m === "pedidos" || !l.ya);
function modoLF(m){
  LF_MODO = m;
  LF.forEach(l => { l.ok = okPorDefecto(l, m); });
  $("lfModo").querySelectorAll("button").forEach(b => b.classList.toggle("on", b.dataset.m === m));
  pintarLF();
}
const provDe = l => l.prov ? (buscarProv(l.prov) || { title:l.prov }).title : "";
function tagLF(l){
  const estado = l.marcada ? "Marcada ✓" : l.rep ? "Repetida" : (LF_MODO === "lista" && l.ya) ? "Ya en la lista" : "";
  return (estado ? `<span class="tag">${estado}</span>` : "") + selProvLF(l);
}
/* Proveedor de cada línea, editable: una de las fichas, otro escrito a mano o ninguno. */
function selProvLF(l){
  const actual = provDe(l), ops = provFichas().map(d => d.title);
  if(actual && !ops.includes(actual)) ops.unshift(actual);
  return `<select class="lf-prov ${actual ? "" : "vacio"}" aria-label="Proveedor">
    <option value="">Sin proveedor</option>
    ${ops.map(t => `<option ${t === actual ? "selected" : ""}>${escapeHtml(t)}</option>`).join("")}
    <option value="__otro">Otro (escribir)…</option></select>`;
}
function pintarLF(){
  const varias = new Set(LF.map(l => l.hoja)).size > 1;
  $("lfList").innerHTML = LF.map((l,i) => `<div class="lf-row ${l.duda ? "duda" : ""} ${l.ok ? "" : "off"}" data-i="${i}">
      <input type="checkbox" ${l.ok ? "checked" : ""} aria-label="Añadir">
      <input type="text" value="${escapeHtml(l.t)}" maxlength="200">
      <span class="tags">${varias ? `<span class="tag">H${l.hoja}</span>` : ""}${tagLF(l)}</span>
    </div>`).join("");
  $("lfList").querySelectorAll(".lf-row").forEach(row => {
    const l = LF[+row.dataset.i];
    row.querySelector("input[type=checkbox]").addEventListener("change", e => { l.ok = e.target.checked; row.classList.toggle("off", !l.ok); contarLF(); });
    row.querySelector("input[type=text]").addEventListener("input", e => { l.t = e.target.value; });
    const sel = row.querySelector(".lf-prov");
    sel.addEventListener("change", () => {
      if(sel.value !== "__otro"){ l.prov = sel.value; pintarLF(); return; }
      // «Otro»: el desplegable se cambia por una casilla para escribirlo
      const inp = document.createElement("input");
      inp.type = "text"; inp.className = "lf-provtxt"; inp.placeholder = "Proveedor"; inp.maxLength = 80; inp.value = l.prov;
      sel.replaceWith(inp); inp.focus(); inp.select();
      let hecho = false;
      const fin = ok => { if(hecho) return; hecho = true; if(ok) l.prov = inp.value.trim(); pintarLF(); };
      inp.addEventListener("keydown", e => { if(e.key === "Enter"){ e.preventDefault(); fin(true); } if(e.key === "Escape"){ e.preventDefault(); e.stopPropagation(); fin(false); } });
      inp.addEventListener("blur", () => fin(true));
    });
  });
  contarLF();
}
function contarLF(){
  const n = LF.filter(l => l.ok && l.t.trim()).length;
  $("lfAdd").disabled = !n;
  $("lfAdd").textContent = LF_MODO === "pedidos" ? (n ? `Preparar pedidos (${n})` : "Preparar pedidos")
                                               : (n ? `Añadir ${n} a la lista` : "Añadir a la lista");
}
function añadirLF(){
  const c = $("lfCentro").value, por = (auth.currentUser && auth.currentUser.email) || "";
  const nuevas = LF.filter(l => l.ok && l.t.trim());
  nuevas.forEach(l => addDoc(collection(db, "compra"), { t:(l.t.trim() + (provDe(l) ? ` · ${provDe(l)}` : "")).slice(0,200), c, hecho:false, por, createdAt:serverTimestamp() }).catch(()=>{}));
  closeOverlay("lfOverlay");
  if(c !== AMBOS && listaCentroSel() !== "todos" && listaCentroSel() !== c){ $("listaCentro").value = c; renderLista(); }
  toast(nuevas.length === 1 ? "1 cosa añadida a la lista" : `${nuevas.length} cosas añadidas a la lista`);
}

/* ---- De la hoja a pedidos por proveedor ---- */
let PF = null;   // { centro, grupos:[{ d, nombre, lineas:[{ q, n, nota, on }], entrega, msg, via, savedId }] }
/* Producto de la ficha que corresponde a lo escrito ("cebolla" → "Cebolla blanca saco 10 kg"). */
function productoDe(d, n){
  const ps = (d && d.productos) || [], t = norm(n).split(/[^a-z0-9]+/).filter(w => w.length >= 3);
  if(!t.length) return -1;
  let best = -1, bl = 1e9;
  ps.forEach((p,i) => { const pn = norm(p.n); if(t.every(w => pn.includes(w)) && pn.length < bl){ best = i; bl = pn.length; } });
  return best;
}
function prepararPedidos(){
  const grupos = new Map();
  LF.filter(l => l.ok && l.t.trim()).forEach(l => {
    const editada = l.t !== l.t0;
    const lin = editada ? { q:"", n:l.t.trim(), nota:"", on:true } : { q:l.q, n:l.n, nota:l.notas, on:true };
    const d = buscarProv(l.prov);
    const k = d ? d.id : l.prov ? "?" + norm(l.prov) : "";
    if(!grupos.has(k)) grupos.set(k, { d, nombre: d ? d.title : l.prov, lineas:[], entrega: d ? proximaEntrega(d.dias) : "", msg:"", via:"", savedId:null });
    grupos.get(k).lineas.push(lin);
  });
  const orden = g => g.d ? 0 : g.nombre ? 1 : 2;
  const c = $("lfCentro").value;
  PF = { centro: CENTROS.some(x => x.id === c) ? c : activeCentro !== "todos" ? activeCentro : CENTROS[0].id,
         grupos: [...grupos.values()].sort((a,b) => orden(a) - orden(b) || (a.nombre||"").localeCompare(b.nombre||"", "es")) };
  PF.grupos.forEach(g => g.msg = msgGrupo(g));
  $("pfCentro").innerHTML = CENTROS.map(x => `<option value="${x.id}">${escapeHtml(x.name)}</option>`).join("");
  $("pfCentro").value = PF.centro;
  closeOverlay("lfOverlay");
  pintarPF();
  aplicarVerImportes();
  show("pfOverlay");
}
/* Líneas del pedido de un proveedor, con el formato del historial de pedidos. */
function datosGrupo(g){
  const lineas = [], extra = [];
  g.lineas.filter(l => l.on && (l.q.trim() || l.n.trim())).forEach(l => {
    const i = g.d ? productoDe(g.d, l.n) : -1;
    if(i >= 0 && l.q.trim()){
      const p = g.d.productos[i], imp = importeLinea(l.q, p.p);
      lineas.push({ n:p.n, f:p.f || "", q:l.q.trim(), p:p.p || "", imp: imp == null ? null : Math.round(imp*100)/100, ...(l.nota ? { nota:l.nota } : {}) });
    }else extra.push([l.q.trim(), l.n.trim()].filter(Boolean).join(" ") + (l.nota ? ` (${l.nota})` : ""));
  });
  const total = Math.round(lineas.reduce((s,l) => s + (l.imp||0), 0)*100)/100;
  return { lineas, extra, total, sinPrecio: lineas.filter(l => l.imp == null).length + extra.length };
}
function msgGrupo(g){
  const v = datosGrupo(g);
  const ls = [...v.lineas.map(l => `- ${l.q} · ${l.n}${l.f ? ` (${l.f})` : ""}${l.nota ? ` — ${l.nota}` : ""}`), ...v.extra.map(x => `- ${x}`)];
  const saludo = g.d && g.d.contact ? `Hola ${g.d.contact.split(/\s+/)[0]},` : "Hola,";
  return `${saludo} pedido para ${centroName(PF.centro)}${g.entrega.trim() ? ` (entrega ${g.entrega.trim()})` : ""}:\n\n${ls.join("\n") || "- "}\n\nGracias.`;
}
const VIA_TXT = { wa:"Enviado por WhatsApp", mail:"Abierto en el correo", copiar:"Copiado", preparado:"Guardado en la ficha: listo para enviar" };
function pintarPF(){
  if(!PF.grupos.length){ $("pfList").innerHTML = `<div class="lc-vacia">No queda ningún pedido por preparar.</div>`; return; }
  const ops = provFichas();
  $("pfList").innerHTML = PF.grupos.map((g,gi) => {
    const d = g.d, wa = d && waNumber(d.phone);
    const info = d ? [(d.dias||[]).length ? `Reparte ${d.dias.join(" ")}` : "", d.horaLimite ? `pedir antes de ${d.horaLimite}` : "", d.minimo ? `mínimo ${d.minimo}` : "",
                      !wa ? "sin móvil para WhatsApp" : ""].filter(Boolean).join(" · ")
                   : g.nombre ? "No tiene ficha: elige el proveedor o copia el pedido" : "Elige a qué proveedor va";
    return `<div class="pf-card ${g.via ? "hecho" : ""}" data-g="${gi}">
      <div class="pf-h">
        <div class="pf-n">${escapeHtml(d ? d.title : g.nombre || "Sin proveedor")}<small>${escapeHtml(info)}</small></div>
        <select data-prov aria-label="Proveedor"><option value="">${d ? "Cambiar proveedor…" : "Elegir proveedor…"}</option>${ops.map(o => `<option value="${o.id}" ${d && d.id === o.id ? "selected" : ""}>${escapeHtml(o.title)}</option>`).join("")}</select>
      </div>
      <div>${g.lineas.map((l,li) => `<div class="pf-l ${l.on ? "" : "off"}" data-l="${li}">
          <input type="checkbox" ${l.on ? "checked" : ""} aria-label="Pedir">
          <input class="q" value="${escapeHtml(l.q)}" placeholder="Cant." aria-label="Cantidad">
          <input class="n" value="${escapeHtml(l.n)}" aria-label="Producto">
          <div class="pf-m"></div>
        </div>`).join("")}</div>
      <div class="pf-pie"><label>Entrega <input data-entrega value="${escapeHtml(g.entrega)}" placeholder="Ej. jueves 12/11"></label><span class="pf-tot imp"></span></div>
      <details class="pf-msg"><summary>Ver o retocar el mensaje</summary><textarea data-msg>${escapeHtml(g.msg)}</textarea></details>
      <div class="pf-acts">
        ${!d ? `<button class="btn-ghost" data-act="lista">Pasar a la lista de la compra</button>` : ""}
        <button class="btn-ghost" data-act="copiar">Copiar</button>
        ${d && d.email ? `<button class="btn-ghost" data-act="mail">Correo</button>` : ""}
        ${d ? `<button class="btn-ghost" data-act="preparado">Dejar en su ficha</button>` : ""}
        ${wa ? `<button class="btn-save btn-wa" data-act="wa">WhatsApp</button>` : ""}
      </div>
      <div class="pf-ok">${g.via ? "✓ " + VIA_TXT[g.via] : ""}</div>
    </div>`;
  }).join("");
  $("pfList").querySelectorAll(".pf-card").forEach(card => {
    const g = PF.grupos[+card.dataset.g];
    const cambio = () => { g.msg = msgGrupo(g); card.querySelector("[data-msg]").value = g.msg; refrescarPF(card, g); };
    card.querySelectorAll(".pf-l").forEach(row => {
      const l = g.lineas[+row.dataset.l];
      row.querySelector("input[type=checkbox]").addEventListener("change", e => { l.on = e.target.checked; row.classList.toggle("off", !l.on); cambio(); });
      row.querySelector("input.q").addEventListener("input", e => { l.q = e.target.value; cambio(); });
      row.querySelector("input.n").addEventListener("input", e => { l.n = e.target.value; l.nota = ""; cambio(); });
    });
    card.querySelector("[data-entrega]").addEventListener("input", e => { g.entrega = e.target.value; cambio(); });
    card.querySelector("[data-msg]").addEventListener("input", e => { g.msg = e.target.value; });
    card.querySelector("[data-prov]").addEventListener("change", e => cambiarProvPF(g, e.target.value));
    card.querySelectorAll("[data-act]").forEach(b => b.addEventListener("click", () => accionPF(g, b.dataset.act)));
    refrescarPF(card, g);
  });
}
function refrescarPF(card, g){
  card.querySelectorAll(".pf-l").forEach(row => {
    const l = g.lineas[+row.dataset.l], i = g.d ? productoDe(g.d, l.n) : -1, m = row.querySelector(".pf-m");
    if(i < 0){ m.textContent = g.d ? "No está entre sus productos: irá como texto" : ""; return; }
    const p = g.d.productos[i], imp = l.q.trim() ? importeLinea(l.q, p.p) : null;
    m.innerHTML = `<b>${escapeHtml(p.n)}</b>${p.f ? ` · ${escapeHtml(p.f)}` : ""}${p.p ? ` · <span class="imp">${escapeHtml(p.p)}${imp != null ? ` → ${eur(imp)}` : ""}</span>` : ""}`;
  });
  const v = datosGrupo(g);
  card.querySelector(".pf-tot").textContent = v.total ? `Estimado ${eur(v.total)}${v.sinPrecio ? ` + ${v.sinPrecio} sin precio` : ""}` : "";
  const vacio = !v.lineas.length && !v.extra.length;
  card.querySelectorAll("[data-act]").forEach(b => b.disabled = vacio);
}
function cambiarProvPF(g, id){
  const d = DOCS.find(x => x.id === id); if(!d) return;
  const otro = PF.grupos.find(x => x !== g && x.d && x.d.id === id);
  if(otro){ otro.lineas.push(...g.lineas); otro.msg = msgGrupo(otro); PF.grupos.splice(PF.grupos.indexOf(g), 1); }
  else { g.d = d; g.nombre = d.title; g.entrega = proximaEntrega(d.dias); g.via = ""; g.savedId = null; g.msg = msgGrupo(g); }
  pintarPF();
}
function guardarPF(g, via){
  const v = datosGrupo(g);
  const data = { provId:g.d.id, prov:g.d.title, centro:PF.centro, entrega:g.entrega.trim(), entregaISO:entregaISO(g.entrega),
    lineas:v.lineas, extra:v.extra, total:v.total, sinPrecio:v.sinPrecio,
    via: via === "preparado" ? "" : via, estado: via === "preparado" ? "preparado" : "enviado", origen:"hoja",
    por:(auth.currentUser && auth.currentUser.email) || "" };
  try{
    if(g.savedId){ Object.assign(data, selloEdicion()); updateDoc(doc(db, "pedidos", g.savedId), data).catch(()=>{}); }
    else { Object.assign(data, selloCreacion()); const ref = doc(collection(db, "pedidos")); g.savedId = ref.id; setDoc(ref, data).catch(()=>{}); }
  }catch(e){ console.warn("No se pudo guardar el pedido", e); }
}
function accionPF(g, act){
  if(act === "lista"){
    const por = (auth.currentUser && auth.currentUser.email) || "";
    const ls = g.lineas.filter(l => l.on && l.n.trim());
    ls.forEach(l => addDoc(collection(db, "compra"), { t:([l.q.trim(), l.n.trim()].filter(Boolean).join(" ") + (l.nota ? ` · ${l.nota}` : "")).slice(0,200),
      c:PF.centro, hecho:false, por, createdAt:serverTimestamp() }).catch(()=>{}));
    PF.grupos.splice(PF.grupos.indexOf(g), 1);
    toast(ls.length === 1 ? "1 cosa añadida a la lista de la compra" : `${ls.length} cosas añadidas a la lista de la compra`);
    pintarPF(); return;
  }
  const txt = g.msg, txtWa = marcarCentroWa(txt, centroName(PF.centro));
  if(act === "copiar") navigator.clipboard.writeText(txtWa).then(() => toast("Pedido copiado")).catch(() => toast("No se pudo copiar: ábrelo en «Ver o retocar el mensaje»"));
  if(act === "wa") window.open(`https://wa.me/${waNumber(g.d.phone)}?text=${encodeURIComponent(txtWa)}`, "_blank", "noopener");
  if(act === "mail"){
    const asunto = `Pedido ${centroName(PF.centro)}${g.entrega.trim() ? " · " + g.entrega.trim() : ""}`;
    window.location.href = `mailto:${encodeURIComponent(g.d.email)}?subject=${encodeURIComponent(asunto)}&body=${encodeURIComponent(txt)}`;
  }
  if(!g.d) return;                       // sin ficha: solo se copia
  guardarPF(g, act); g.via = act;
  if(act === "preparado") toast(`Guardado en la ficha de ${g.d.title}`);
  pintarPF();
}

/* Hoja en blanco para apuntar a mano en cocina y pasarla luego a la app.
   Si hay cosas pendientes, se pueden imprimir ya escritas arriba. */
function imprimirHojaLista(){
  const c = listaCentroSel();
  const pend = LISTA.filter(it => !it.hecho && deLista(it));
  const conPend = pend.length && confirm(`Hay ${pend.length} cosas en la lista. ¿Imprimirlas ya escritas en la hoja?\n\n(Cancelar = hoja totalmente en blanco)`);
  const FILAS = 31;
  const escritas = conPend ? pend.slice(0, FILAS) : [];
  const filas = Array.from({ length: FILAS }, (_, i) => {
    const it = escritas[i];
    return `<tr><td class="n">${i+1}</td><td class="ok"><span></span></td><td>${it ? escapeHtml(it.t) : ""}</td><td></td><td></td></tr>`;
  }).join("");
  const centro = c === "todos"
    ? `<div><b>Centro</b> ☐ Guadiana &nbsp; ☐ Cumbria</div>`
    : `<div><b>Centro</b> ${escapeHtml(centroName(c))}</div>`;
  $("printArea").innerHTML = printHeadHtml("Lista de la compra") +
    `<div class="lh-datos">${centro}<div><b>Fecha</b><span></span></div><div><b>Apuntado por</b><span></span></div></div>
    <table class="lh-tab"><thead><tr><th></th><th>✓</th><th style="width:52%">Producto</th><th style="width:15%">Cantidad</th><th>Notas / proveedor</th></tr></thead>
    <tbody>${filas}</tbody></table>
    <div class="lh-pie"><span>Marca ✓ al comprarlo. Para pasarla a la app: Lista de la compra › «Pasar hojas escritas a mano (fotos)».</span><span>Pasado a la app: ☐</span></div>`;
  imprimir();
}

/* ==================== FOTO → DOCUMENTO RELLENABLE (Word y PDF) ====================
   La foto se reduce en el navegador y el lector (worker) la pasa a la IA, que devuelve las tablas.
   Se revisan aquí y se generan en el propio navegador:
   · Word (.docx): tabla con un control de contenido de texto en cada casilla de precio.
   · PDF: tabla con un campo de formulario en cada casilla de precio. */
let FT = null;   // { foto:{data,tipo,url}, doc:{titulo, tablas:[{titulo, columnas, rellenar, filas}]} }
const cargarScript = (() => { const hechos = {}; return url => hechos[url] || (hechos[url] = new Promise((ok, mal) => {
  const sc = document.createElement("script"); sc.src = url; sc.onload = ok; sc.onerror = () => { delete hechos[url]; mal(new AvisoUsuario("No se pudo cargar una librería. Revisa la conexión.")); };
  document.head.appendChild(sc);
})); })();
const PDFLIB_URL = "https://cdnjs.cloudflare.com/ajax/libs/pdf-lib/1.17.1/pdf-lib.min.js";
const JSZIP_URL  = "https://cdnjs.cloudflare.com/ajax/libs/jszip/3.10.1/jszip.min.js";

function abrirFotoTabla(){
  FT = { foto:null, doc:null };
  $("ftFile").value = ""; $("ftFileTxt").textContent = "Hacer o elegir foto";
  $("ftPrev").classList.add("hidden"); $("ftErr").textContent = "";
  $("ftPaso1").classList.remove("hidden"); $("ftPaso2").classList.add("hidden");
  $("ftLeer").classList.remove("hidden"); $("ftLeer").disabled = true; $("ftLeer").textContent = "Leer tabla";
  ["ftWord","ftPdf"].forEach(id => $(id).classList.add("hidden")); $("ftOtra").hidden = true;
  $("ftCat").innerHTML = CATS.map(c => `<option value="${c.id}">${escapeHtml(c.name)}</option>`).join("");
  $("ftCat").value = activeCat !== "todas" && CATS.some(c => c.id === activeCat) ? activeCat : "proveedores";
  show("ftOverlay");
}
async function ftElegirFoto(){
  const f = $("ftFile").files[0]; if(!f) return;
  $("ftErr").textContent = "";
  try{
    const bmp = await createImageBitmap(f);
    const k = Math.min(1, 2000 / Math.max(bmp.width, bmp.height));
    const c = document.createElement("canvas");
    c.width = Math.round(bmp.width*k); c.height = Math.round(bmp.height*k);
    const ctx = c.getContext("2d"); ctx.fillStyle = "#fff"; ctx.fillRect(0,0,c.width,c.height); ctx.drawImage(bmp, 0, 0, c.width, c.height);
    if(bmp.close) bmp.close();
    const url = c.toDataURL("image/jpeg", 0.85);
    FT.foto = { data:url, tipo:"image/jpeg" };
    $("ftPrev").src = url; $("ftPrev").classList.remove("hidden");
    $("ftFileTxt").textContent = f.name || "Foto elegida";
    $("ftLeer").disabled = false;
  }catch(e){ $("ftErr").textContent = "No se pudo abrir esa imagen. Prueba con otra (JPG o PNG)."; }
}
async function ftLeer(){
  if(!FT.foto) return;
  const b = $("ftLeer"); b.disabled = true; b.textContent = "Leyendo la foto…"; $("ftErr").textContent = "";
  try{
    const r = await llamarLector("/tabla", { imagen:FT.foto.data, tipo:FT.foto.tipo });
    FT.doc = r.documento;
    // Una columna que llega vacía en todas las filas (p. ej. Formato) se marca también para rellenar.
    FT.doc.tablas.forEach(t => t.columnas.forEach((c, ci) => {
      if(!t.rellenar.includes(ci) && t.filas.every(f => !String(f[ci]||"").trim())) t.rellenar = [...t.rellenar, ci].sort((a,b) => a-b);
    }));
    ftMostrarEditor();
  }catch(e){
    $("ftErr").textContent = e instanceof AvisoUsuario ? e.message : "No se pudo leer la foto.";
    b.disabled = false; b.textContent = "Leer tabla";
  }
}
function ftMostrarEditor(){
  $("ftPaso1").classList.add("hidden"); $("ftPaso2").classList.remove("hidden");
  $("ftLeer").classList.add("hidden"); $("ftOtra").hidden = false;
  ["ftWord","ftPdf"].forEach(id => $(id).classList.remove("hidden"));
  $("ftDocTitle").value = FT.doc.titulo;
  ftPintarTablas();
}
function ftPintarTablas(){
  const cont = $("ftTablas");
  cont.innerHTML = FT.doc.tablas.map((t, ti) => `<div class="ft-tabla" data-t="${ti}">
    <div class="ft-th"><input data-k="titulo" value="${escapeHtml(t.titulo)}" placeholder="Título de la tabla (opcional)">
      ${FT.doc.tablas.length > 1 ? `<button type="button" class="x" data-quitar-tabla title="Quitar tabla">✕</button>` : ""}</div>
    <div class="ft-scroll"><table class="ft-grid"><thead><tr>
      ${t.columnas.map((c, ci) => `<th><input data-col="${ci}" value="${escapeHtml(c)}">
        <label><input type="checkbox" data-rell="${ci}" ${t.rellenar.includes(ci) ? "checked" : ""} style="width:auto;min-width:0"> para rellenar</label>
        ${t.columnas.length > 1 ? `<button type="button" class="x" data-quitar-col="${ci}" title="Quitar columna">✕ col.</button>` : ""}</th>`).join("")}
      <th></th></tr></thead><tbody>
      ${t.filas.map((f, ri) => `<tr>${f.map((v, ci) => t.rellenar.includes(ci)
          ? `<td class="rell"><input disabled placeholder="(casilla)"></td>`
          : `<td><input data-r="${ri}" data-c="${ci}" value="${escapeHtml(v)}"></td>`).join("")}
        <td><button type="button" class="x" data-quitar-fila="${ri}" title="Quitar fila">✕</button></td></tr>`).join("")}
    </tbody></table></div>
    <div class="ft-acc"><button type="button" data-mas-fila>+ Fila</button><button type="button" data-mas-col>+ Columna</button>
      <span class="hint" style="align-self:center">${t.filas.length} fila${t.filas.length===1?"":"s"}</span></div>
  </div>`).join("");
  cont.querySelectorAll(".ft-tabla").forEach(box => {
    const t = FT.doc.tablas[+box.dataset.t];
    box.querySelector('[data-k="titulo"]').addEventListener("input", e => t.titulo = e.target.value);
    box.querySelectorAll("[data-col]").forEach(i => i.addEventListener("input", () => t.columnas[+i.dataset.col] = i.value));
    box.querySelectorAll("[data-r]").forEach(i => i.addEventListener("input", () => t.filas[+i.dataset.r][+i.dataset.c] = i.value));
    box.querySelectorAll("[data-rell]").forEach(c => c.addEventListener("change", () => {
      const ci = +c.dataset.rell;
      t.rellenar = c.checked ? [...t.rellenar, ci].sort((a,b)=>a-b) : t.rellenar.filter(x => x !== ci);
      ftPintarTablas();
    }));
    box.querySelectorAll("[data-quitar-fila]").forEach(b => b.addEventListener("click", () => { t.filas.splice(+b.dataset.quitarFila, 1); ftPintarTablas(); }));
    box.querySelectorAll("[data-quitar-col]").forEach(b => b.addEventListener("click", () => {
      const ci = +b.dataset.quitarCol;
      t.columnas.splice(ci, 1); t.filas.forEach(f => f.splice(ci, 1));
      t.rellenar = t.rellenar.filter(x => x !== ci).map(x => x > ci ? x - 1 : x);
      ftPintarTablas();
    }));
    box.querySelector("[data-mas-fila]").addEventListener("click", () => {
      t.filas.push(t.columnas.map(() => "")); ftPintarTablas();
      const nuevo = $("ftTablas").querySelectorAll(`.ft-tabla[data-t="${box.dataset.t}"] tbody tr:last-child input:not([disabled])`)[0]; if(nuevo) nuevo.focus();
    });
    box.querySelector("[data-mas-col]").addEventListener("click", () => {
      t.columnas.push("Nueva"); t.filas.forEach(f => f.push("")); ftPintarTablas();
    });
    const qt = box.querySelector("[data-quitar-tabla]");
    if(qt) qt.addEventListener("click", () => { FT.doc.tablas.splice(+box.dataset.t, 1); ftPintarTablas(); });
  });
}
// Documento listo para exportar: sin filas vacías y con título.
function ftDocumento(){
  const titulo = $("ftDocTitle").value.trim() || "Documento";
  const tablas = FT.doc.tablas.map(t => ({ ...t, filas: t.filas.filter(f => f.some((v, ci) => !t.rellenar.includes(ci) && String(v).trim())) }))
    .filter(t => t.filas.length && t.columnas.length);
  if(!tablas.length) throw new AvisoUsuario("No queda ninguna fila con datos.");
  return { titulo, tablas };
}
const nombreArchivo = t => (t.normalize("NFD").replace(/[̀-ͯ]/g,"").replace(/[^\w\- ]+/g,"").trim().replace(/\s+/g,"-").slice(0,60) || "documento").toLowerCase();
const subtituloDoc = () => `${activeCentro === "todos" ? "Cocina" : centroName(activeCentro)} · ${new Date().toLocaleDateString("es-ES", { day:"numeric", month:"long", year:"numeric" })}`;
function descargarBlob(blob, nombre){
  const url = URL.createObjectURL(blob), a = document.createElement("a");
  a.href = url; a.download = nombre; document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 5000);
}
// Anchos de columna (en proporción): las de rellenar fijas; el resto según el texto más largo.
function anchosColumnas(t, total, anchoRell){
  const fijas = t.rellenar.length * anchoRell, libre = Math.max(total - fijas, total * 0.4);
  const pesos = t.columnas.map((c, ci) => t.rellenar.includes(ci) ? 0
    : Math.min(40, Math.max(6, String(c).length, ...t.filas.map(f => String(f[ci]||"").length))));
  const suma = pesos.reduce((a,b)=>a+b, 0) || 1;
  return t.columnas.map((c, ci) => t.rellenar.includes(ci) ? anchoRell : libre * pesos[ci] / suma);
}

// Las tablas con las mismas columnas se miden juntas, para que salgan todas con los mismos anchos.
function paraMedir(doc, t){
  const k = x => x.columnas.length + "|" + x.rellenar.join(",");
  const g = doc.tablas.filter(x => k(x) === k(t));
  return { columnas: t.columnas.map((c, ci) => g.map(x => String(x.columnas[ci]||"")).sort((a,b) => b.length - a.length)[0]),
           rellenar: t.rellenar, filas: g.flatMap(x => x.filas) };
}

/* ---- Word (.docx) ---- */
async function ftWord(){
  let doc; try{ doc = ftDocumento(); }catch(e){ alert(e.message); return; }
  const b = $("ftWord"); b.disabled = true;
  try{
    await cargarScript(JSZIP_URL);
    const x = s => String(s ?? "").replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/>/g,"&gt;").replace(/"/g,"&quot;");
    const apaisado = doc.tablas.some(t => t.columnas.length > 5);
    const W = apaisado ? 16838 : 11906, H = apaisado ? 11906 : 16838, M = 1000, util = W - 2*M;
    const run = (txt, o = {}) => `<w:r><w:rPr>${o.b ? "<w:b/>" : ""}${o.color ? `<w:color w:val="${o.color}"/>` : ""}<w:sz w:val="${o.sz||20}"/></w:rPr><w:t xml:space="preserve">${x(txt)}</w:t></w:r>`;
    const par = (contenido, o = {}) => `<w:p><w:pPr>${o.kn ? "<w:keepNext/>" : ""}${o.esp ? `<w:spacing w:after="${o.esp}"/>` : `<w:spacing w:after="0"/>`}${o.al ? `<w:jc w:val="${o.al}"/>` : ""}</w:pPr>${contenido}</w:p>`;
    let id = 1;
    const tabla = t => {
      const anchos = anchosColumnas(paraMedir(doc, t), util, 1500).map(Math.round);
      const borde = `<w:top w:val="single" w:sz="4" w:color="9FB0B0"/><w:left w:val="single" w:sz="4" w:color="9FB0B0"/><w:bottom w:val="single" w:sz="4" w:color="9FB0B0"/><w:right w:val="single" w:sz="4" w:color="9FB0B0"/><w:insideH w:val="single" w:sz="4" w:color="9FB0B0"/><w:insideV w:val="single" w:sz="4" w:color="9FB0B0"/>`;
      const celda = (contenido, w, o = {}) => `<w:tc><w:tcPr><w:tcW w:w="${w}" w:type="dxa"/>${o.fondo ? `<w:shd w:val="clear" w:color="auto" w:fill="${o.fondo}"/>` : ""}<w:vAlign w:val="center"/></w:tcPr>${contenido}</w:tc>`;
      const cab = `<w:tr><w:trPr><w:tblHeader/></w:trPr>${t.columnas.map((c, ci) => celda(par(run(c, { b:true, sz:18 }), { kn:true }), anchos[ci], { fondo:"D3DCDC" })).join("")}</w:tr>`;
      const filas = t.filas.map(f => `<w:tr><w:trPr><w:trHeight w:val="400"/></w:trPr>${f.map((v, ci) => t.rellenar.includes(ci)
        ? celda(`<w:sdt><w:sdtPr><w:alias w:val="${x(t.columnas[ci] || "Precio")}"/><w:tag w:val="campo${id}"/><w:id w:val="${id++}"/><w:text/></w:sdtPr><w:sdtContent>${par(run(" ", { sz:20 }))}</w:sdtContent></w:sdt>`, anchos[ci], { fondo:"EEF6F6" })
        : celda(par(run(v, { sz:20 })), anchos[ci])).join("")}</w:tr>`).join("");
      return (t.titulo ? par(run(t.titulo, { b:true, sz:24 }), { esp:80, kn:true }) : "") +
        `<w:tbl><w:tblPr><w:tblW w:w="${util}" w:type="dxa"/><w:tblBorders>${borde}</w:tblBorders><w:tblLayout w:type="fixed"/><w:tblCellMar><w:left w:w="80" w:type="dxa"/><w:right w:w="80" w:type="dxa"/></w:tblCellMar></w:tblPr>` +
        `<w:tblGrid>${anchos.map(a => `<w:gridCol w:w="${a}"/>`).join("")}</w:tblGrid>${cab}${filas}</w:tbl>` + par("", { esp:200 });
    };
    const cuerpo = par(run(doc.titulo, { b:true, sz:32 }), { esp:40 }) + par(run(subtituloDoc(), { sz:18, color:"4A6164" }), { esp:240 }) +
      doc.tablas.map(tabla).join("") +
      par(run("Generado desde una foto con la Biblioteca. Las casillas sombreadas son para rellenar.", { sz:16, color:"4A6164" }));
    const documento = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>${cuerpo}<w:sectPr><w:pgSz w:w="${W}" w:h="${H}"${apaisado ? ` w:orient="landscape"` : ""}/><w:pgMar w:top="${M}" w:right="${M}" w:bottom="${M}" w:left="${M}" w:header="500" w:footer="500" w:gutter="0"/></w:sectPr></w:body></w:document>`;
    const estilos = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:styles xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:docDefaults><w:rPrDefault><w:rPr><w:rFonts w:ascii="Calibri" w:hAnsi="Calibri" w:cs="Calibri"/><w:sz w:val="20"/><w:lang w:val="es-ES"/></w:rPr></w:rPrDefault><w:pPrDefault><w:pPr><w:spacing w:after="0" w:line="252" w:lineRule="auto"/></w:pPr></w:pPrDefault></w:docDefaults></w:styles>`;
    const zip = new JSZip();
    zip.file("[Content_Types].xml", `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/><Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/></Types>`);
    zip.file("_rels/.rels", `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>`);
    zip.file("word/_rels/document.xml.rels", `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>`);
    zip.file("word/document.xml", documento);
    zip.file("word/styles.xml", estilos);
    const blob = await zip.generateAsync({ type:"blob", mimeType:"application/vnd.openxmlformats-officedocument.wordprocessingml.document" });
    descargarBlob(blob, nombreArchivo(doc.titulo) + ".docx");
    toast("Word descargado");
  }catch(e){ alert(e instanceof AvisoUsuario ? e.message : "No se pudo generar el Word."); console.error(e); }
  finally{ b.disabled = false; }
}

/* ---- PDF con campos rellenables ---- */
async function ftPdfBytes(doc){
  await cargarScript(PDFLIB_URL);
  const { PDFDocument, StandardFonts, rgb } = window.PDFLib;
  const pdf = await PDFDocument.create();
  pdf.setTitle(doc.titulo); pdf.setCreator("Biblioteca de cocina");
  const fuente = await pdf.embedFont(StandardFonts.Helvetica), negrita = await pdf.embedFont(StandardFonts.HelveticaBold);
  const form = pdf.getForm();
  // Helvetica solo sabe escribir caracteres de Windows-1252: el resto se cambia por "?".
  const seguro = s => [...String(s ?? "")].map(ch => { try{ fuente.encodeText(ch); return ch; }catch(_){ return "?"; } }).join("");
  const partir = (txt, ancho, f, tam) => {
    const lineas = [];
    String(seguro(txt)).split(/\n/).forEach(par => {
      let l = "";
      par.split(/\s+/).forEach(pal => {
        const prueba = l ? l + " " + pal : pal;
        if(f.widthOfTextAtSize(prueba, tam) <= ancho) l = prueba;
        else { if(l) lineas.push(l); l = pal; while(f.widthOfTextAtSize(l, tam) > ancho && l.length > 1){ let k = l.length; while(k > 1 && f.widthOfTextAtSize(l.slice(0,k), tam) > ancho) k--; lineas.push(l.slice(0,k)); l = l.slice(k); } }
      });
      lineas.push(l);
    });
    return lineas.length ? lineas : [""];
  };
  const apaisado = doc.tablas.some(t => t.columnas.length > 5);
  const [PW, PH] = apaisado ? [842, 595] : [595, 842];
  const M = 36, util = PW - 2*M, TAM = 9, LH = 11, PAD = 4;
  const gris = rgb(0.62, 0.69, 0.69), tinta = rgb(0.05, 0.11, 0.12), suave = rgb(0.29, 0.38, 0.39);
  let pagina, y, nPag = 0, nCampo = 0;
  const nuevaPagina = () => {
    pagina = pdf.addPage([PW, PH]); nPag++; y = PH - M;
    pagina.drawText(seguro(`${doc.titulo} · página ${nPag}`), { x:M, y:18, size:7, font:fuente, color:suave });
  };
  nuevaPagina();
  pagina.drawText(seguro(doc.titulo), { x:M, y:y-16, size:16, font:negrita, color:tinta }); y -= 22;
  pagina.drawText(seguro(subtituloDoc()), { x:M, y:y-10, size:9, font:fuente, color:suave }); y -= 26;

  for(const t of doc.tablas){
    const anchos = anchosColumnas(paraMedir(doc, t), util, 78);
    const xs = anchos.reduce((a, w, i) => (a.push(i ? a[i-1] + anchos[i-1] : M), a), []);
    const filaCab = () => {
      const lin = t.columnas.map((c, ci) => partir(c, anchos[ci] - 2*PAD, negrita, TAM));
      const h = Math.max(...lin.map(l => l.length)) * LH + 2*PAD;
      if(y - h - 22 < M + 14) nuevaPagina();   // el encabezado nunca se queda solo
      t.columnas.forEach((c, ci) => {
        pagina.drawRectangle({ x:xs[ci], y:y-h, width:anchos[ci], height:h, color:rgb(0.83,0.86,0.86), borderColor:gris, borderWidth:0.6 });
        lin[ci].forEach((l, k) => pagina.drawText(l, { x:xs[ci]+PAD, y:y-PAD-TAM-(k*LH)+1, size:TAM, font:negrita, color:tinta }));
      });
      y -= h;
    };
    if(t.titulo){
      if(y - 80 < M) nuevaPagina();   // título + encabezado + al menos una fila
      pagina.drawText(seguro(t.titulo), { x:M, y:y-12, size:11, font:negrita, color:tinta }); y -= 18;
    }
    filaCab();
    t.filas.forEach(f => {
      const lin = f.map((v, ci) => t.rellenar.includes(ci) ? [""] : partir(v, anchos[ci] - 2*PAD, fuente, TAM));
      const h = Math.max(20, Math.max(...lin.map(l => l.length)) * LH + 2*PAD);
      if(y - h < M + 14){ nuevaPagina(); filaCab(); }
      f.forEach((v, ci) => {
        pagina.drawRectangle({ x:xs[ci], y:y-h, width:anchos[ci], height:h, borderColor:gris, borderWidth:0.6,
          color: t.rellenar.includes(ci) ? rgb(0.93,0.96,0.96) : undefined });
        if(t.rellenar.includes(ci)){
          const campo = form.createTextField(`c${++nCampo}`);
          campo.addToPage(pagina, { x:xs[ci]+1.5, y:y-h+1.5, width:anchos[ci]-3, height:h-3, font:fuente, borderWidth:0, backgroundColor:rgb(0.93,0.96,0.96) });
          campo.setFontSize(TAM + 1);
        }else lin[ci].forEach((l, k) => pagina.drawText(l, { x:xs[ci]+PAD, y:y-PAD-TAM-(k*LH)+1, size:TAM, font:fuente, color:tinta }));
      });
      y -= h;
    });
    y -= 16;
  }
  return pdf.save();
}
async function ftPdf(){
  let doc; try{ doc = ftDocumento(); }catch(e){ alert(e.message); return; }
  const b = $("ftPdf"); b.disabled = true;
  try{
    const bytes = await ftPdfBytes(doc);
    descargarBlob(new Blob([bytes], { type:"application/pdf" }), nombreArchivo(doc.titulo) + ".pdf");
    toast("PDF descargado");
  }catch(e){ alert(e instanceof AvisoUsuario ? e.message : "No se pudo generar el PDF."); console.error(e); }
  finally{ b.disabled = false; }
}
// Guarda el PDF rellenable como ficha (así se puede abrir desde cualquier dispositivo).
async function ftGuardar(){
  let doc; try{ doc = ftDocumento(); }catch(e){ alert(e.message); return; }
  if(!navigator.onLine){ alert("Necesitas conexión para guardar en la Biblioteca."); return; }
  const b = $("ftSave"); b.disabled = true; b.textContent = "Guardando…";
  let path = null;
  try{
    const bytes = await ftPdfBytes(doc);
    const nombre = nombreArchivo(doc.titulo) + ".pdf";
    const file = new File([bytes], nombre, { type:"application/pdf" });
    path = `archivos/${Date.now()}_${nombre}`;
    await subir(path, file, pct => { b.textContent = `Subiendo… ${pct}%`; });
    const cat = $("ftCat").value;
    const data = { title:doc.titulo.slice(0,200), cat, centro: activeCentro !== "todos" ? activeCentro : CENTRO_FICHAS_ANTIGUAS,
      tags:["rellenable"], desc:"Documento con casillas de precio generado desde una foto.",
      filePath:path, fileName:nombre, fileType:"application/pdf", fileSize:file.size,
      textoBuscable: [doc.titulo, ...doc.tablas.flatMap(t => [t.titulo, ...(t.columnas || []), ...(t.filas || []).flat()])].join(" ").slice(0, MAX_TEXTO_BUSCABLE),
      textoIndexadoEn: new Date().toISOString(), ...selloCreacion() };
    const w = addDoc(collection(db, COL), data); w.catch(()=>{});
    await Promise.race([ w, sleep(8000) ]);
    toast("Guardado en la Biblioteca");
  }catch(e){
    if(path) borrarArchivo(path);
    alert(e instanceof AvisoUsuario ? e.message : "No se pudo guardar.");
  }finally{ b.disabled = false; b.textContent = "Guardar en la Biblioteca"; }
}

/* ==================== COPIA DE SEGURIDAD COMPLETA Y RESTAURACIÓN ====================
   JSON con documentos, eventos, pedidos, compra, prepFichas y prepTareas
   (incluida la papelera). Los archivos de Storage NO van dentro: van sus rutas
   (filePath / archivos[].path), así que la copia no sustituye a una copia del bucket.
   Restaurar: solo admin, fusiona por id y nunca borra nada. */
function datosCopia(){
  return {
    documentos: [...DOCS, ...BORRADOS.documentos],
    eventos: [...EVENTOS, ...BORRADOS.eventos],
    pedidos: [...PEDIDOS, ...PREPARADOS, ...BORRADOS.pedidos],
    compra: LISTA,
    prepFichas: PFICHAS,
    prepTareas: PTAREAS,
  };
}
function exportarCopia(){
  const limpio = v => {
    if(v && typeof v.toDate === "function") return v.toDate().toISOString();
    if(Array.isArray(v)) return v.map(limpio);
    if(v && typeof v === "object"){ const o = {}; for(const [k, x] of Object.entries(v)) if(!k.startsWith("_")) o[k] = limpio(x); return o; }
    return v;
  };
  const datos = datosCopia();
  const colecciones = {};
  const totales = {};
  for(const nombre of COLECCIONES_COPIA){
    colecciones[nombre] = datos[nombre].map(limpio);
    totales[nombre] = colecciones[nombre].length;
  }
  const copia = {
    app: "Biblioteca de cocina", proyecto: "biblioteca-cocina", formato: 2,
    fecha: new Date().toISOString(), exportadaPor: miEmail(),
    alcance: sinRestriccionCentro() ? "todos los centros" : "solo centros permitidos a esta cuenta: " + centrosPermitidos().join(", "),
    nota: "Los archivos de Storage no van dentro de este JSON; solo sus rutas (filePath, archivos[].path).",
    totales, colecciones,
  };
  const blob = new Blob([JSON.stringify(copia, null, 2)], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url; a.download = `biblioteca-copia-completa-${hoyISO()}.json`;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 5000);
  toast("Copia completa descargada · " + COLECCIONES_COPIA.map(n => `${n}: ${totales[n]}`).join(" · "));
}
async function restaurarCopia(file){
  if(!esAdmin()){ alert("Solo un administrador puede restaurar una copia."); return; }
  let copia;
  try{ copia = validarCopia(JSON.parse(await file.text())); }
  catch(e){ alert("No se ha restaurado nada. " + e.message); return; }
  const resumen = COLECCIONES_COPIA
    .map(n => `${n}: ${(copia.colecciones[n] || []).length}`)
    .join("\n");
  if(!confirm(`Restaurar esta copia del ${copia.fecha || "—"}?\n\n${resumen}\n\nSe fusiona por id: actualiza/crea esos documentos y NO borra nada de lo que haya ahora.`)) return;
  const informe = [];
  for(const nombre of COLECCIONES_COPIA){
    let ok = 0, fallos = 0;
    for(const original of copia.colecciones[nombre] || []){
      const { id, ...datos } = original;
      for(const k of Object.keys(datos)) if(k.startsWith("_")) delete datos[k];
      for(const k of CAMPOS_FECHA)
        if(typeof datos[k] === "string" && !isNaN(Date.parse(datos[k]))) datos[k] = new Date(datos[k]);
      try{ await setDoc(doc(db, nombre, id), datos, { merge: true }); ok++; }
      catch(_){ fallos++; }
    }
    informe.push(`${nombre}: ${ok} restaurado(s)${fallos ? `, ${fallos} con error` : ""}`);
  }
  alert("Restauración terminada.\n\n" + informe.join("\n"));
}

/* ==================== PEDIDOS ==================== */
const DIAS_LARGO = { L:"lunes", M:"martes", X:"miércoles", J:"jueves", V:"viernes", S:"sábado", D:"domingo" };
const MANANA = DIAS[(DIAS.indexOf(HOY)+1)%7];
// Próximo día de reparto a partir de mañana: "jueves 12/11".
function proximaEntrega(dias){
  if(!(dias||[]).length) return "";
  const hoy = new Date();
  for(let i = 1; i <= 7; i++){
    const f = new Date(hoy.getFullYear(), hoy.getMonth(), hoy.getDate()+i);
    const letra = DIAS[(f.getDay()+6)%7];
    if(dias.includes(letra)) return `${DIAS_LARGO[letra]} ${String(f.getDate()).padStart(2,"0")}/${String(f.getMonth()+1).padStart(2,"0")}`;
  }
  return "";
}
/* Eventos elegibles para asignar un pedido: de hace 60 días en adelante. */
function opcionesEvento(sel = ""){
  const desde = isoMasDias(-60);
  const evs = EVENTOS.filter(e => e.fecha >= desde)
    .sort((a, b) => (b.fecha + (b.hora || "")).localeCompare(a.fecha + (a.hora || "")));
  return `<option value="">— Sin asignar —</option>` + evs.map(e =>
    `<option value="${e.id}" ${e.id === sel ? "selected" : ""}>${escapeHtml(evDia(e.fecha))} · ${escapeHtml(e.cliente)} · ${evTotalPax(e)} pax · ${escapeHtml(centroShort(e.centro || CENTRO_FICHAS_ANTIGUAS))}</option>`).join("");
}
const nombreEvento = id => { const e = EVENTOS.find(x => x.id === id); return e ? `${evDia(e.fecha)} · ${e.cliente}` : ""; };
/* Gasto asignado a un evento (pedidos enviados con eventoId) y coste por comensal. */
function gastoEvento(e){
  const ps = PEDIDOS.filter(p => p.eventoId === e.id);
  const total = Math.round(ps.reduce((sum, p) => sum + (p.total || 0), 0) * 100) / 100;
  const pax = evTotalPax(e);
  return { pedidos: ps.length, total, porPax: pax > 0 && ps.length ? total / pax : null,
           sinPrecio: ps.reduce((sum, p) => sum + (p.sinPrecio || 0), 0) };
}
let PED = null;   // { d, cant:{i:texto} }
function abrirPedido(id, prep = null){
  const d = DOCS.find(x => x.id === id); if(!d) return;
  closeOverlay("viewOverlay");   // el pedido sustituye a la ficha (así Escape y el fondo funcionan bien)
  PED = { d, cant:{}, savedId:null };
  $("pedTitle").textContent = `Pedido · ${d.title}`;
  $("pedInfo").innerHTML = [
    (d.dias||[]).length ? `<span>Reparte: <b>${d.dias.join(" ")}</b></span>` : "",
    d.horaLimite ? `<span>Pedir antes de: <b>${escapeHtml(d.horaLimite)}</b></span>` : "",
    d.minimo ? `<span>Mínimo: <b>${escapeHtml(d.minimo)}</b></span>` : "",
  ].join("");
  // Centro: el filtro activo, o el de la ficha; si es "ambos", se elige.
  const c = centroDe(d);
  const opciones = c === AMBOS ? CENTROS : CENTROS.filter(x => x.id === c);
  $("pedCentro").innerHTML = (opciones.length ? opciones : CENTROS).map(x => `<option value="${x.id}">${escapeHtml(x.name)}</option>`).join("");
  if(activeCentro !== "todos" && opciones.some(x => x.id === activeCentro)) $("pedCentro").value = activeCentro;
  $("pedEntrega").value = proximaEntrega(d.dias);
  $("pedEvento").innerHTML = opcionesEvento(prep ? (prep.eventoId || "") : "");
  $("pedExtra").value = "";
  const ps = d.productos || [];
  $("pedProdField").classList.toggle("hidden", !ps.length);
  $("pedList").innerHTML = ps.map((p,i) => `<div class="ped-row" data-i="${i}">
      <div><div>${escapeHtml(p.n)}</div><div class="sub">${escapeHtml([p.f, p.p].filter(Boolean).join(" · "))}</div></div>
      <input data-i="${i}" inputmode="decimal" placeholder="—" aria-label="Cantidad de ${escapeHtml(p.n)}">
    </div>`).join("");
  $("pedList").querySelectorAll("input").forEach(inp => inp.addEventListener("input", () => {
    PED.cant[inp.dataset.i] = inp.value;
    inp.closest(".ped-row").classList.toggle("on", !!inp.value.trim());
    componerPedido();
  }));
  $("pedMail").classList.toggle("hidden", !d.email);
  $("pedWa").classList.toggle("hidden", !waNumber(d.phone));
  if(prep){   // pedido preparado desde la hoja: se rellena y, al enviarlo, deja de estar pendiente
    PED.savedId = prep.id;
    if([...$("pedCentro").options].some(o => o.value === prep.centro)) $("pedCentro").value = prep.centro;
    if(prep.entrega) $("pedEntrega").value = prep.entrega;
    const extra = [...(prep.extra || [])];
    (prep.lineas || []).forEach(l => {
      const i = ps.findIndex(p => p.n === l.n && (p.f||"") === (l.f||""));
      const q = l.q + (l.nota ? ` (${l.nota})` : "");
      if(i < 0){ extra.push(`${q} ${l.n}`); return; }
      PED.cant[i] = q;
      const inp = $("pedList").querySelector(`input[data-i="${i}"]`);
      if(inp){ inp.value = q; inp.closest(".ped-row").classList.add("on"); }
    });
    $("pedExtra").value = extra.join("\n");
  }
  componerPedido();
  aplicarVerImportes();
  show("pedOverlay");
  setTimeout(() => { const f = $("pedList").querySelector("input"); if(f) f.focus(); }, 60);
}
function componerPedido(){
  if(!PED) return;
  const d = PED.d, ps = d.productos || [];
  const lineas = ps.map((p,i) => {
    const q = (PED.cant[i] || "").trim(); if(!q) return "";
    return `- ${q} · ${p.n}${p.f ? ` (${p.f})` : ""}`;
  }).filter(Boolean);
  $("pedExtra").value.split("\n").map(l => l.trim()).filter(Boolean).forEach(l => lineas.push(`- ${l}`));
  const saludo = d.contact ? `Hola ${d.contact.split(/\s+/)[0]},` : "Hola,";
  const centro = centroName($("pedCentro").value);
  const entrega = $("pedEntrega").value.trim();
  $("pedTexto").value = `${saludo} pedido para ${centro}${entrega ? ` (entrega ${entrega})` : ""}:\n\n` +
    (lineas.length ? lineas.join("\n") : "- ") + `\n\nGracias.`;
  const vacio = !lineas.length;
  ["pedWa","pedMail","pedCopiar"].forEach(id => $(id).disabled = vacio);
  const v = lineasPedido();
  $("pedTotal").textContent = eur(v.total);
  $("pedSinPrecio").textContent = v.sinPrecio ? `+ ${v.sinPrecio} sin precio` : "";
  $("pedTotalBox").classList.toggle("hidden", !(PED.d.productos||[]).length);
}
function enviarPedido(via){
  const d = PED && PED.d; if(!d) return;
  const txt = $("pedTexto").value;
  guardarPedido(via);
  if(via === "wa"){
    const n = waNumber(d.phone); if(!n) return;
    window.open(`https://wa.me/${n}?text=${encodeURIComponent(marcarCentroWa(txt, centroName($("pedCentro").value)))}`, "_blank", "noopener");
  }else if(via === "mail"){
    const asunto = `Pedido ${centroName($("pedCentro").value)}${$("pedEntrega").value.trim() ? " · " + $("pedEntrega").value.trim() : ""}`;
    window.location.href = `mailto:${encodeURIComponent(d.email)}?subject=${encodeURIComponent(asunto)}&body=${encodeURIComponent(txt)}`;
  }else{
    navigator.clipboard.writeText(marcarCentroWa(txt, centroName($("pedCentro").value))).then(() => toast("Pedido copiado")).catch(() => { $("pedTexto").select(); toast("Selecciona y copia el texto"); });
  }
}

/* Mostrar u ocultar importes (se recuerda en este dispositivo). */
let verImportes = true;
try{ verImportes = localStorage.getItem("bib.verImportes") !== "0"; }catch(e){}
function aplicarVerImportes(){
  document.body.classList.toggle("sin-importes", !verImportes);
  document.querySelectorAll("[data-ojo]").forEach(b => b.textContent = verImportes ? "Ocultar importes" : "Mostrar importes");
}
function alternarImportes(){
  verImportes = !verImportes;
  try{ localStorage.setItem("bib.verImportes", verImportes ? "1" : "0"); }catch(e){}
  aplicarVerImportes();
}

/* Líneas del pedido que se está haciendo, con su importe. */
function lineasPedido(){
  const ps = (PED && PED.d.productos) || [];
  const lineas = ps.map((p,i) => {
    const q = (PED.cant[i] || "").trim(); if(!q) return null;
    const imp = importeLinea(q, p.p);
    return { n:p.n, f:p.f||"", q, p:p.p||"", imp: imp == null ? null : Math.round(imp*100)/100 };
  }).filter(Boolean);
  const extra = $("pedExtra").value.split("\n").map(l => l.trim()).filter(Boolean);
  const total = Math.round(lineas.reduce((s,l) => s + (l.imp||0), 0)*100)/100;
  const sinPrecio = lineas.filter(l => l.imp == null).length + extra.length;
  return { lineas, extra, total, sinPrecio };
}
// "sábado 07/11" -> "2026-11-07" (año: el que deja la fecha más cerca de hoy)
function entregaISO(txt){
  const m = /(\d{1,2})\/(\d{1,2})(?:\/(\d{2,4}))?/.exec(txt||""); if(!m) return "";
  const d = +m[1], mo = +m[2]; if(d < 1 || d > 31 || mo < 1 || mo > 12) return "";
  let y = m[3] ? +m[3] : new Date().getFullYear(); if(y < 100) y += 2000;
  if(!m[3]){ const hoy = new Date(); const f = new Date(y, mo-1, d); if((f - hoy) / 864e5 < -180) y++; else if((f - hoy) / 864e5 > 180) y--; }
  return `${y}-${String(mo).padStart(2,"0")}-${String(d).padStart(2,"0")}`;
}
/* Guarda (o actualiza, si ya se envió por otra vía) el pedido en el historial. */
function guardarPedido(via){
  const d = PED && PED.d; if(!d) return;
  const { lineas, extra, total, sinPrecio } = lineasPedido();
  const eventoId = $("pedEvento").value;
  const data = { provId:d.id, prov:d.title, centro:$("pedCentro").value,
    entrega:$("pedEntrega").value.trim(), entregaISO:entregaISO($("pedEntrega").value),
    lineas, extra, total, sinPrecio, via, estado:"enviado",
    por:(auth.currentUser && auth.currentUser.email) || "" };
  if(eventoId) data.eventoId = eventoId;
  else if(PED.savedId) data.eventoId = deleteField();
  try{
    if(PED.savedId){
      Object.assign(data, selloEdicion());
      updateDoc(doc(db, "pedidos", PED.savedId), data).catch(()=>{});
    }else{
      Object.assign(data, selloCreacion());
      const ref = doc(collection(db, "pedidos"));
      PED.savedId = ref.id;
      setDoc(ref, data).catch(()=>{});
    }
  }catch(e){ console.warn("No se pudo guardar el pedido", e); }
}

/* ---- Historial de pedidos ---- */
const DIA_CORTO = ["dom","lun","mar","mié","jue","vie","sáb"];
const tsDate = t => !t ? null : typeof t.toDate === "function" ? t.toDate() : typeof t === "number" ? new Date(t) : null;
function fechaPedido(p){
  if(p.entregaISO){ const [y,m,d] = p.entregaISO.split("-").map(Number); const f = new Date(y, m-1, d);
    return { tit:`${DIA_CORTO[f.getDay()]} ${String(d).padStart(2,"0")}/${String(m).padStart(2,"0")}`, mes:p.entregaISO.slice(0,7) }; }
  const c = tsDate(p.createdAt);
  return { tit:"Sin fecha", mes: c ? `${c.getFullYear()}-${String(c.getMonth()+1).padStart(2,"0")}` : "" };
}
const ordenPedidos = (a,b) => (b.entregaISO||"").localeCompare(a.entregaISO||"") || ((tsDate(b.createdAt)||0) - (tsDate(a.createdAt)||0));
const MESES = ["enero","febrero","marzo","abril","mayo","junio","julio","agosto","septiembre","octubre","noviembre","diciembre"];
let HIST_ABIERTO = null;
let HIST_VISTA = "lista";
try{ HIST_VISTA = localStorage.getItem("bib.histVista") === "dia" ? "dia" : "lista"; }catch(e){}
function abrirHistorial(provId=""){
  closeOverlay("viewOverlay");
  const provs = [...new Map(PEDIDOS.map(p => [p.provId, p.prov])).entries()].sort((a,b) => a[1].localeCompare(b[1], "es"));
  $("histProv").innerHTML = `<option value="">Todos</option>` + provs.map(([id,n]) => `<option value="${id}">${escapeHtml(n)}</option>`).join("");
  $("histProv").value = provs.some(([id]) => id === provId) ? provId : "";
  const meses = [...new Set(PEDIDOS.map(p => fechaPedido(p).mes).filter(Boolean))].sort().reverse();
  $("histMes").innerHTML = `<option value="">Todos</option>` + meses.map(m => `<option value="${m}">${MESES[+m.slice(5)-1]} ${m.slice(0,4)}</option>`).join("");
  HIST_ABIERTO = null;
  renderHist();
  aplicarVerImportes();
  show("histOverlay");
}
function renderHist(){
  const prov = $("histProv").value, mes = $("histMes").value;
  $("histList").style.border = ""; $("histList").style.background = "";
  const lista = PEDIDOS
    .filter(p => activeCentro === "todos" || p.centro === activeCentro || p.centro === AMBOS)
    .filter(p => !prov || p.provId === prov)
    .filter(p => !mes || fechaPedido(p).mes === mes)
    .sort(ordenPedidos);
  const suma = lista.reduce((s,p) => s + (p.total||0), 0);
  $("histCount").innerHTML = `<b>${lista.length}</b> pedido${lista.length===1?"":"s"}`;
  $("histSuma").innerHTML = lista.length ? `Total <b>${eur(suma)}</b>` : "";
  $("histNota").textContent = activeCentro === "todos" ? "" : `Solo pedidos de ${centroName(activeCentro)} (cambia el centro arriba para ver los demás).`;
  $("histVista").querySelectorAll("button").forEach(b => b.classList.toggle("on", b.dataset.v === HIST_VISTA));
  if(lista.length && HIST_VISTA === "dia"){ renderHistDias(lista); return; }
  if(!lista.length){ $("histList").innerHTML = `<div class="cp-msg">${PEDIDOS.length ? "No hay pedidos con estos filtros." : "Aún no hay pedidos. Se guardan solos al enviarlos desde «Hacer pedido» en la ficha de un proveedor."}</div>`; return; }
  $("histList").style.border = ""; $("histList").style.background = "";
  $("histList").innerHTML = lista.map(p => {
    const f = fechaPedido(p), c = tsDate(p.createdAt);
    const n = (p.lineas||[]).length + (p.extra||[]).length;
    const abierto = HIST_ABIERTO === p.id;
    return `<button class="hrow" data-id="${p.id}">
        <div class="fe">${f.tit}<small>${c ? `pedido ${String(c.getDate()).padStart(2,"0")}/${String(c.getMonth()+1).padStart(2,"0")}` : ""}</small></div>
        <div class="pv">${escapeHtml(p.prov)} ${recBadgeHtml(p)}<small>${escapeHtml(centroShort(p.centro))} · ${n} línea${n===1?"":"s"}${p.via==="wa"?" · WhatsApp":p.via==="mail"?" · correo":""}</small></div>
        <div class="im imp">${p.total ? eur(p.total) : "—"}${p.sinPrecio ? `<small style="display:block;font-weight:500;font-size:11px;color:var(--sumi-soft)">+${p.sinPrecio} sin precio</small>` : ""}</div>
      </button>
      ${abierto ? `<div class="hdet">
        ${(p.lineas||[]).map(l => `<div class="l"><span>${escapeHtml(l.q)} · ${escapeHtml(l.n)}${l.f ? ` <span style="color:var(--sumi-soft)">(${escapeHtml(l.f)})</span>` : ""}</span><span class="imp">${l.imp != null ? eur(l.imp) : "sin precio"}</span></div>`).join("")}
        ${(p.extra||[]).map(x => `<div class="l"><span>${escapeHtml(x)}</span><span class="imp">sin precio</span></div>`).join("")}
        <div class="acc"><span>${p.entrega ? `Entrega: ${escapeHtml(p.entrega)}` : ""}${p.por ? ` · por ${escapeHtml(p.por)}` : ""}${p.eventoId ? ` · evento: ${escapeHtml(nombreEvento(p.eventoId) || "asignado")}` : ""}${p.recepcion ? ` · recepción ${p.recepcion.estado === "completo" ? "completa" : "con incidencias"}${p.recepcion.por ? ` por ${escapeHtml(p.recepcion.por)}` : ""}` : ""}</span>
        <span style="display:flex;gap:6px;align-items:center;flex-wrap:wrap">
        <button class="rec-btn" data-rec="${p.id}">${p.recepcion ? "Revisar recepción" : "Comprobar recepción"}</button>
        ${puedeEditar() ? `<select data-evsel="${p.id}" aria-label="Evento al que va este pedido">${opcionesEvento(p.eventoId || "")}</select>
        <button data-asignar="${p.id}">Asignar</button><button data-del="${p.id}">Eliminar</button>` : ""}</span></div>
      </div>` : ""}`;
  }).join("");
  $("histList").querySelectorAll(".hrow").forEach(b => b.addEventListener("click", () => { HIST_ABIERTO = HIST_ABIERTO === b.dataset.id ? null : b.dataset.id; renderHist(); }));
  $("histList").querySelectorAll("[data-rec]").forEach(b => b.addEventListener("click", e => {
    e.stopPropagation(); abrirRecepcion(b.dataset.rec);
  }));
  $("histList").querySelectorAll("[data-asignar]").forEach(b => b.addEventListener("click", async e => {
    e.stopPropagation();
    const sel = $("histList").querySelector(`[data-evsel="${b.dataset.asignar}"]`);
    const eventoId = sel ? sel.value : "";
    try{
      await updateDoc(doc(db, "pedidos", b.dataset.asignar),
        { eventoId: eventoId || deleteField(), ...selloEdicion() });
      toast(eventoId ? "Pedido asignado al evento" : "Pedido sin asignar");
    }catch(_){ alert("No se pudo asignar el pedido."); }
  }));
  $("histList").querySelectorAll("[data-del]").forEach(b => b.addEventListener("click", async e => {
    e.stopPropagation();
    if(!confirm("¿Mover este pedido a la papelera? Se podrá restaurar durante 30 días.")) return;
    try{ await mandarAPapelera("pedidos", b.dataset.del); toast("Pedido movido a la papelera"); }catch(err){ alert("No se pudo eliminar."); }
  }));
}
/* ---- Relación de pedidos por día de entrega ---- */
const ISO_HOY = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,"0")}-${String(d.getDate()).padStart(2,"0")}`; };
function diaLargo(iso){
  if(!iso) return "Sin fecha de entrega";
  const [y,m,d] = iso.split("-").map(Number);
  const t = new Date(y, m-1, d).toLocaleDateString("es-ES", { weekday:"long", day:"numeric", month:"long" }).replace(",", "");
  return t.charAt(0).toUpperCase() + t.slice(1);
}
function agruparPorDia(lista){
  const g = new Map();
  lista.forEach(p => { const k = p.entregaISO || ""; if(!g.has(k)) g.set(k, []); g.get(k).push(p); });
  return [...g.entries()].sort((a,b) => (b[0]||"").localeCompare(a[0]||""));   // sin fecha, al final
}
function renderHistDias(lista){
  const hoy = ISO_HOY(), man = (() => { const d = new Date(); d.setDate(d.getDate()+1); return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,"0")}-${String(d.getDate()).padStart(2,"0")}`; })();
  $("histList").innerHTML = agruparPorDia(lista).map(([iso, ps]) => {
    const tot = ps.reduce((s,p) => s + (p.total||0), 0);
    const provs = new Set(ps.map(p => p.provId)).size;
    return `<div class="dia">
      <div class="dia-h"><span class="t">${escapeHtml(diaLargo(iso))}</span>
        ${iso === hoy ? `<span class="marca">HOY</span>` : iso === man ? `<span class="marca">MAÑANA</span>` : ""}
        <span class="r">${ps.length} pedido${ps.length===1?"":"s"}${provs !== ps.length ? ` · ${provs} proveedor${provs===1?"":"es"}` : ""}</span>
        <span class="tot imp">${tot ? eur(tot) : ""}</span>
        <button data-print-dia="${iso}">Imprimir</button></div>
      ${ps.map(p => `<div class="dia-p">
        <div class="dia-pn">${escapeHtml(p.prov)} <small>${escapeHtml(centroShort(p.centro))}</small> ${recBadgeHtml(p)}
          <button class="rec-btn" data-rec="${p.id}">${p.recepcion ? "Revisar recepción" : "Comprobar recepción"}</button>
          <span class="imp">${p.total ? eur(p.total) : ""}</span></div>
        ${(p.lineas||[]).map(l => `<div class="dia-l"><span><span class="q">${escapeHtml(l.q)}</span>${escapeHtml(l.n)}${l.f ? ` <span style="color:var(--sumi-soft)">(${escapeHtml(l.f)})</span>` : ""}</span><span class="imp">${l.imp != null ? eur(l.imp) : ""}</span></div>`).join("")}
        ${(p.extra||[]).map(x => `<div class="dia-l"><span>${escapeHtml(x)}</span><span></span></div>`).join("")}
      </div>`).join("")}
    </div>`;
  }).join("");
  $("histList").style.border = "0"; $("histList").style.background = "none";
  $("histList").querySelectorAll("[data-print-dia]").forEach(b => b.addEventListener("click", () =>
    imprimirDia(b.dataset.printDia, lista.filter(p => (p.entregaISO||"") === b.dataset.printDia))));
  $("histList").querySelectorAll("[data-rec]").forEach(b => b.addEventListener("click", () => abrirRecepcion(b.dataset.rec)));
}
/* Hoja para la recepción de mercancía: lo que llega ese día, por proveedor, con casilla de recibido. */
function imprimirDia(iso, ps){
  const conImp = verImportes;
  const tot = ps.reduce((s,p) => s + (p.total||0), 0);
  const secciones = ps.map(p => `<div class="p-section">
    <div class="p-cat">${escapeHtml(p.prov)}<span class="p-sub">${escapeHtml(centroName(p.centro))}${conImp && p.total ? ` · ${eur(p.total)}` : ""}</span></div>
    <table class="p-tab"><thead><tr><th></th><th>Cantidad</th><th>Producto</th><th>Formato</th>${conImp ? `<th style="text-align:right">Importe</th>` : ""}</tr></thead><tbody>
      ${(p.lineas||[]).map(l => `<tr><td class="ok"><span></span></td><td class="q">${escapeHtml(l.q)}</td><td>${escapeHtml(l.n)}</td><td>${escapeHtml(l.f||"")}</td>${conImp ? `<td class="e">${l.imp != null ? eur(l.imp) : "—"}</td>` : ""}</tr>`).join("")}
      ${(p.extra||[]).map(x => `<tr><td class="ok"><span></span></td><td class="q" colspan="3">${escapeHtml(x)}</td>${conImp ? `<td class="e">—</td>` : ""}</tr>`).join("")}
    </tbody></table></div>`).join("");
  $("printArea").innerHTML = printHeadHtml(`Relación de pedidos · entrega ${diaLargo(iso)}`) + secciones +
    (conImp && tot ? `<div class="p-total">Total estimado del día: ${eur(tot)}</div>` : "") +
    `<div class="p-firma"><div>Recibido por</div><div>Hora</div><div>Incidencias</div></div>` + PFOOT;
  imprimir();
}

/* Últimos pedidos en la ficha del proveedor. */
function pedidosFichaHtml(d){
  const prep = PREPARADOS.filter(p => p.provId === d.id);
  const prepHtml = !prep.length ? "" : `<div class="psec pf-prep"><h4>Pedido preparado, sin enviar <span class="n">${prep.length}</span></h4>
    ${prep.map(p => { const ls = [...(p.lineas||[]).map(l => `${l.q} ${l.n}`), ...(p.extra||[])];
      return `<div class="pf-prow"><div><b>${ls.length} línea${ls.length===1?"":"s"}</b> · ${escapeHtml(centroShort(p.centro))}${p.entrega ? ` · entrega ${escapeHtml(p.entrega)}` : ""}
          <div class="sub">${escapeHtml(ls.slice(0,4).join(", "))}${ls.length > 4 ? "…" : ""}</div></div>
        <button class="btn-ghost" data-act="prep-del" data-id="${p.id}">Descartar</button>
        <button class="btn-save btn-wa" data-act="prep-abrir" data-id="${p.id}">Revisar y enviar</button></div>`; }).join("")}</div>`;
  const ps = PEDIDOS.filter(p => p.provId === d.id).sort(ordenPedidos);
  if(!ps.length) return prepHtml;
  return prepHtml + `<div class="psec"><h4>Últimos pedidos <span class="n">${ps.length}</span></h4>
    <div class="hist">${ps.slice(0,5).map(p => { const n = (p.lineas||[]).length + (p.extra||[]).length;
      return `<div class="hrow" style="cursor:default"><div class="fe">${fechaPedido(p).tit}</div>
        <div class="pv">${n} línea${n===1?"":"s"}<small>${escapeHtml(centroShort(p.centro))}</small></div>
        <div class="im imp">${p.total ? eur(p.total) : "—"}</div></div>`; }).join("")}</div>
    <button class="linkbtn" data-act="historial" style="margin-top:8px">Ver todos sus pedidos →</button></div>`;
}

/* ==================== COMPROBACIÓN DE RECEPCIÓN ====================
   Compara el pedido enviado con lo que llega: a mano o con foto del albarán
   (Worker /albaran). Se guarda en pedidos/{id}.recepcion; nunca se guarda
   nada leído por IA sin que Jose lo revise y pulse «Guardar recepción». */
const REC_EST_TXT = { ok:"OK", falta:"Falta", sobra:"Sobra", "no-llego":"No llegó" };
function recBadgeHtml(p){
  if(!p.recepcion) return `<span class="rec-badge sin">Sin comprobar</span>`;
  return p.recepcion.estado === "completo"
    ? `<span class="rec-badge completo">Recibido completo</span>`
    : `<span class="rec-badge incidencias">Con incidencias</span>`;
}
let REC = null;   // { p, paquete?, lineas:[{producto,pedida,precio,recibida,manual,precioAlbaran,leida,lote?,caducidad?}] }
function abrirRecepcion(id){
  const p = PEDIDOS.find(x => x.id === id); if(!p) return;
  const previas = (p.recepcion && p.recepcion.lineas) || null;
  const base = lineasRecepcionDePedido(p);
  // Si ya se comprobó, se reabre tal cual quedó (para corregir); el precio del
  // pedido se recupera de las líneas actuales por posición cuando se puede.
  const lineas = previas
    ? previas.map((l, i) => ({ producto:l.producto || "", pedida:l.pedida || "",
        precio:(base[i] && base[i].producto === l.producto) ? base[i].precio : (l.precio || ""),
        recibida:l.recibida || "", manual:l.estado || "ok", precioAlbaran:l.precioAlbaran || "", leida:false,
        ...(l.origenLinea ? { origenLinea:l.origenLinea } : {}),
        ...(l.lote ? { lote:l.lote } : {}), ...(l.caducidad ? { caducidad:l.caducidad } : {}),
        ...(l.importeAlbaran != null ? { importeAlbaran:l.importeAlbaran } : {}) }))
    : base.map(l => ({ ...l, recibida: cantidadNum(l.pedida) ? l.pedida : "",
        manual:"ok", precioAlbaran:"", leida:false }));
  REC = { p, lineas,
    // Si la recepción guardada vino de un paquete, se conserva su referencia
    // al corregirla y volver a guardar (campos aditivos, ver recepcion-unica).
    paquete: (p.recepcion && p.recepcion.origen === "paquete")
      ? { paqueteId:p.recepcion.paqueteId || "", numeroAlbaran:p.recepcion.numeroAlbaran || "",
          fechaAlbaran:p.recepcion.fechaAlbaran || "", proveedorPaquete:p.recepcion.proveedorPaquete || "",
          totalBase:p.recepcion.totalBase ?? null, iva:p.recepcion.iva ?? null,
          total:p.recepcion.total ?? null }
      : null };
  $("recTitle").textContent = `Recepción · ${p.prov}`;
  $("recInfo").innerHTML = `${escapeHtml(centroName(p.centro))}${p.entrega ? ` · entrega ${escapeHtml(p.entrega)}` : ""}` +
    (p.recepcion ? ` · comprobada${p.recepcion.por ? ` por ${escapeHtml(p.recepcion.por)}` : ""}: puedes corregirla y volver a guardar.` : "") +
    (puedeEditar() ? "" : " · Tu cuenta es de solo lectura: puedes verla, no guardarla.");
  $("recNotas").value = (p.recepcion && p.recepcion.notas) || "";
  $("recNotas").disabled = !puedeEditar();
  $("recGuardar").classList.toggle("hidden", !puedeEditar());
  $("recFotoFile").disabled = !puedeEditar();
  $("recPaqueteFile").disabled = !puedeEditar();
  recEstado("", "");
  pintarRecepcion();
  show("recOverlay");
}
function recEstado(tipo, msg){
  const el = $("recEstado");
  el.className = "istatus" + (msg ? ` show ${tipo}` : "");
  el.textContent = msg || "";
}
/* Estado efectivo de una línea: automático si se puede comparar; si no, el manual. */
function recEstadoLinea(l){
  return estadoLineaRecepcion(l.pedida, l.recibida) || l.manual || "ok";
}
function recLineasFinales(){
  return REC.lineas.map(l => ({ producto:l.producto, pedida:l.pedida, precio:l.precio,
    recibida:l.recibida.trim(), estado:recEstadoLinea(l),
    precioAlbaran:l.precioAlbaran.trim(),
    precioDifiere: precioDifiere(l.precio, l.precioAlbaran),
    ...(l.origenLinea ? { origenLinea:l.origenLinea } : {}),
    ...(l.lote ? { lote:l.lote } : {}), ...(l.caducidad ? { caducidad:l.caducidad } : {}),
    ...(l.importeAlbaran != null ? { importeAlbaran:l.importeAlbaran } : {}) }));
}
function pintarRecepcion(){
  const editable = puedeEditar();
  $("recList").innerHTML = REC.lineas.map((l, i) => {
    const auto = estadoLineaRecepcion(l.pedida, l.recibida);
    const est = recEstadoLinea(l);
    const dif = precioDifiere(l.precio, l.precioAlbaran);
    return `<div class="rec-row${l.leida ? " leida" : ""}" data-i="${i}">
      <div><div>${escapeHtml(l.producto)}</div>
        <div class="sub">Pedido: ${escapeHtml(l.pedida || "—")}${l.precio ? ` · ${escapeHtml(l.precio)}` : ""}${l.leida ? (l.origenLinea === "paquete" ? " · del paquete, revísalo" : " · leído del albarán, revísalo") : ""}${l.lote ? ` · lote ${escapeHtml(l.lote)}` : ""}${l.caducidad ? ` · caduca ${escapeHtml(l.caducidad)}` : ""}${l.importeAlbaran != null ? ` · importe ${eur(l.importeAlbaran)}` : ""}${l.preciosVarios ? " · varios precios en el paquete, precio medio" : ""}</div></div>
      <input data-recibida="${i}" value="${escapeHtml(l.recibida)}" placeholder="Recibido"
        aria-label="Cantidad recibida de ${escapeHtml(l.producto)}" ${editable ? "" : "disabled"}>
      ${auto
        ? `<span class="rec-est ${est}" data-est="${i}">${REC_EST_TXT[est]}</span>`
        : `<select data-manual="${i}" aria-label="Estado de ${escapeHtml(l.producto)}" ${editable ? "" : "disabled"}>
             ${Object.entries(REC_EST_TXT).map(([v, t]) => `<option value="${v}" ${l.manual === v ? "selected" : ""}>${t}</option>`).join("")}
           </select>`}
      <span class="rec-precio"><input data-precio="${i}" value="${escapeHtml(l.precioAlbaran)}" placeholder="Precio albarán"
        aria-label="Precio en el albarán de ${escapeHtml(l.producto)}" ${editable ? "" : "disabled"}>
        ${dif ? `<span class="rec-precio-aviso">≠ precio del pedido</span>` : ""}</span>
    </div>`;
  }).join("") || `<div class="cp-msg">Este pedido no tiene líneas.</div>`;
  const alCambiar = () => { pintarRecepcion(); };
  $("recList").querySelectorAll("[data-recibida]").forEach(inp => inp.addEventListener("change", () => {
    REC.lineas[+inp.dataset.recibida].recibida = inp.value; alCambiar();
  }));
  $("recList").querySelectorAll("[data-manual]").forEach(sel => sel.addEventListener("change", () => {
    REC.lineas[+sel.dataset.manual].manual = sel.value; alCambiar();
  }));
  $("recList").querySelectorAll("[data-precio]").forEach(inp => inp.addEventListener("change", () => {
    REC.lineas[+inp.dataset.precio].precioAlbaran = inp.value; alCambiar();
  }));
  recResumen();
}
function recResumen(){
  const lineas = recLineasFinales();
  const r = resumenRecepcion(lineas);
  const partes = [
    r.ok ? `${r.ok} OK` : "",
    r.faltas ? `${r.faltas} falta(s)` : "",
    r.noLlego ? `${r.noLlego} no llegó` : "",
    r.sobras ? `${r.sobras} sobra(s)` : "",
    r.precios ? `${r.precios} precio(s) distinto(s)` : "",
  ].filter(Boolean).join(" · ");
  const el = $("recResumen");
  el.className = "istatus show " + (r.estado === "completo" ? "info" : "warn");
  el.textContent = r.estado === "completo"
    ? `Recibido completo: ${partes || "sin líneas"}.`
    : `Con incidencias: ${partes}.`;
  const hayReclamo = r.faltas || r.noLlego || r.precios;
  $("recCopiar").classList.toggle("hidden", !hayReclamo);
  const prov = DOCS.find(d => d.id === REC.p.provId);
  $("recWa").classList.toggle("hidden", !(hayReclamo && prov && waNumber(prov.phone)));
  return r;
}
function recMensaje(){
  const prov = DOCS.find(d => d.id === REC.p.provId);
  return mensajeReclamacion({ prov:REC.p.prov, contacto:prov ? prov.contact : "",
    centro:centroName(REC.p.centro), fecha:REC.p.entrega || "", lineas:recLineasFinales() });
}
async function guardarRecepcion(){
  if(!REC || !puedeEditar()) return;
  const lineas = recLineasFinales();
  const r = resumenRecepcion(lineas);
  const recepcion = {
    fecha: new Date().toISOString(), por: miEmail(), estado: r.estado,
    lineas: lineas.map(l => ({ producto:l.producto, pedida:l.pedida, recibida:l.recibida,
      estado:l.estado, ...(l.precio ? { precio:l.precio } : {}),
      ...(l.precioAlbaran ? { precioAlbaran:l.precioAlbaran } : {}),
      ...(l.origenLinea ? { origenLinea:l.origenLinea } : {}),
      ...(l.lote ? { lote:l.lote } : {}), ...(l.caducidad ? { caducidad:l.caducidad } : {}),
      ...(l.importeAlbaran != null ? { importeAlbaran:l.importeAlbaran } : {}) })),
    notas: $("recNotas").value.trim(),
    // Referencia al paquete importado (aditivo: las versiones anteriores y
    // las reglas actuales lo ignoran/admiten; sin paquete no se escribe).
    ...(REC.paquete ? { origen:"paquete",
      ...(REC.paquete.paqueteId ? { paqueteId:REC.paquete.paqueteId } : {}),
      ...(REC.paquete.numeroAlbaran ? { numeroAlbaran:REC.paquete.numeroAlbaran } : {}),
      ...(REC.paquete.fechaAlbaran ? { fechaAlbaran:REC.paquete.fechaAlbaran } : {}),
      ...(REC.paquete.proveedorPaquete ? { proveedorPaquete:REC.paquete.proveedorPaquete } : {}),
      ...(REC.paquete.totalBase != null ? { totalBase:REC.paquete.totalBase } : {}),
      ...(REC.paquete.iva != null ? { iva:REC.paquete.iva } : {}),
      ...(REC.paquete.total != null ? { total:REC.paquete.total } : {}) } : {}),
  };
  const btn = $("recGuardar"); btn.disabled = true;
  try{
    await updateDoc(doc(db, "pedidos", REC.p.id), { recepcion, ...selloEdicion() });
    REC.p.recepcion = recepcion;   // la suscripción lo refrescará igual
    toast(r.estado === "completo" ? "Recepción guardada: completo" : "Recepción guardada con incidencias");
    recResumen(); renderHist(); renderHoy();
  }catch(e){ alert("No se pudo guardar la recepción. Revisa la conexión e inténtalo otra vez."); }
  btn.disabled = false;
}
/* Foto del albarán: la IA rellena cantidades y precios; Jose revisa y guarda. */
async function albaranDesdeFoto(file){
  if(!REC || !file || !puedeEditar()) return;
  recEstado("info", "Leyendo el albarán…");
  try{
    const r = await llamarLector("/albaran", {
      imagen: await reducirFoto(file), tipo: "image/jpeg",
      lineas: REC.lineas.map(l => ({ producto:l.producto, cantidad:l.pedida })),
    });
    REC.paquete = null;
    for(const l of REC.lineas){ delete l.origenLinea; delete l.lote; delete l.caducidad; delete l.importeAlbaran; delete l.preciosVarios; }
    let casadas = 0; const extras = [];
    for(const l of (r.lineas || [])){
      let i = (Number.isInteger(l.indice) && REC.lineas[l.indice]) ? l.indice : -1;
      if(i < 0){   // casar por nombre si el lector no supo el índice
        const n = norm(l.producto);
        i = REC.lineas.findIndex(x => { const m = norm(x.producto); return m && (m.includes(n) || n.includes(m)); });
      }
      if(i >= 0){
        if(l.cantidad) REC.lineas[i].recibida = l.cantidad;
        if(l.precio) REC.lineas[i].precioAlbaran = l.precio;
        REC.lineas[i].leida = true; casadas++;
      }else extras.push(l);
    }
    for(const l of extras)   // llegó algo que no estaba pedido: línea nueva, sobra
      REC.lineas.push({ producto:l.producto, pedida:"", precio:"", recibida:l.cantidad || "",
        manual:"sobra", precioAlbaran:l.precio || "", leida:true });
    pintarRecepcion();
    recEstado("warn", `Albarán leído: ${casadas} línea(s) casadas con el pedido` +
      (extras.length ? ` y ${extras.length} no pedida(s), añadidas al final como sobra` : "") +
      ". Revisa cantidades y precios antes de guardar: no se ha guardado nada todavía.");
  }catch(e){
    recEstado("err", (e instanceof AvisoUsuario ? e.message : "No se pudo leer el albarán.") +
      " Puedes comprobar la recepción a mano.");
  }
}

/* Paquete común v1 (recepción única): el albarán ya lo leyó otra app; aquí
   solo se coteja contra el pedido, sin IA y sin enviar nada. Si el centro o
   el proveedor no coinciden, no se aplica nada. Jose revisa y guarda. */
async function paqueteDesdeArchivo(file){
  if(!REC || !file || !puedeEditar()) return;
  try{
    if(file.size > 1024 * 1024) throw new Error("El archivo del paquete es demasiado grande (máx. 1 MB).");
    let datos;
    try{ datos = JSON.parse(await file.text()); }
    catch(_){ throw new Error("El archivo no es un JSON válido."); }
    const paquete = validarPaqueteRecepcion(datos);
    const r = cotejarPaqueteRecepcion(REC.p, paquete);
    REC.lineas = r.lineas;
    REC.paquete = r.meta;
    pintarRecepcion();
    const cab = `Paquete cotejado${r.meta.numeroAlbaran ? ` (albarán ${r.meta.numeroAlbaran})` : ""}: ` +
      `${r.casadas} línea(s) casadas con el pedido` +
      (r.extras ? ` y ${r.extras} no pedida(s), añadidas al final como sobra` : "") +
      ". Revisa cantidades y precios antes de guardar: no se ha guardado nada todavía.";
    recEstado(r.avisos.length ? "warn" : "info",
      r.avisos.length ? `${cab} Avisos: ${r.avisos.join(" ")}` : cab);
  }catch(e){
    recEstado("err", (e && e.message ? e.message : "No se pudo importar el paquete.") +
      " Puedes comprobar la recepción a mano o con la foto del albarán.");
  }
}

/* ==================== INFORME DE GASTO (Fase 3) ====================
   Desde los pedidos enviados: por proveedor, centro y mes, con barras CSS.
   Solo admin/editor. Los pedidos sin evento asignado se listan aparte. */
function abrirGasto(){
  if(!puedeEditar()){ alert("Tu cuenta es de solo lectura."); return; }
  $("gastoCentro").innerHTML = `<option value="todos">Todos los centros</option>` +
    CENTROS.map(c => `<option value="${c.id}">${escapeHtml(c.name)}</option>`).join("");
  $("gastoCentro").value = activeCentro;
  renderGasto();
  aplicarVerImportes();
  show("gastoOverlay");
}
function pedidosPeriodo(){
  const per = $("gastoPeriodo").value, cen = $("gastoCentro").value;
  const ahora = new Date();
  const mesDe = (y, m) => `${y}-${String(m + 1).padStart(2, "0")}`;
  let desde = "", hasta = "9999-99";
  if(per === "mes") desde = mesDe(ahora.getFullYear(), ahora.getMonth());
  else if(per === "mesAnterior"){
    const d = new Date(ahora.getFullYear(), ahora.getMonth() - 1, 1);
    desde = hasta = mesDe(d.getFullYear(), d.getMonth());
  }else if(per !== "todo"){
    const d = new Date(ahora.getFullYear(), ahora.getMonth() - (+per - 1), 1);
    desde = mesDe(d.getFullYear(), d.getMonth());
  }
  return PEDIDOS
    .filter(p => cen === "todos" || p.centro === cen || p.centro === AMBOS)
    .filter(p => { const m = fechaPedido(p).mes; return m && m >= desde && m <= hasta; })
    .sort(ordenPedidos);
}
function barrasGasto(titulo, grupos){
  const filas = [...grupos.entries()].map(([k, v]) => ({ k, ...v })).sort((a, b) => b.total - a.total);
  if(!filas.length) return "";
  const max = Math.max(...filas.map(f => f.total), 1);
  return `<div class="gasto-sec">${titulo}</div>` + filas.map(f =>
    `<div class="gasto-row"><span>${escapeHtml(f.k)} <small style="opacity:.65">(${f.n})</small></span>
     <span class="gasto-bar"><i style="width:${Math.max(2, Math.round(f.total / max * 100))}%"></i></span>
     <span class="imp">${eur(f.total)}</span></div>`).join("");
}
function renderGasto(){
  const lista = pedidosPeriodo();
  const total = Math.round(lista.reduce((s, p) => s + (p.total || 0), 0) * 100) / 100;
  const sinPrecio = lista.reduce((s, p) => s + (p.sinPrecio || 0), 0);
  const agrupa = clave => {
    const g = new Map();
    lista.forEach(p => {
      const k = clave(p);
      const v = g.get(k) || { total: 0, n: 0 };
      v.total = Math.round((v.total + (p.total || 0)) * 100) / 100; v.n++;
      g.set(k, v);
    });
    return g;
  };
  const sinAsignar = lista.filter(p => !p.eventoId);
  const asignados = lista.filter(p => p.eventoId);
  $("gastoBox").innerHTML =
    `<div class="hist-resumen"><span><b>${lista.length}</b> pedido(s) enviado(s)</span>
     <span class="imp">Total estimado <b>${eur(total)}</b>${sinPrecio ? ` <small>+ ${sinPrecio} línea(s) sin precio</small>` : ""}</span></div>` +
    (lista.length ? "" : `<div class="cp-msg">No hay pedidos enviados en este periodo.</div>`) +
    barrasGasto("Por proveedor", agrupa(p => p.prov || "Sin proveedor")) +
    barrasGasto("Por centro", agrupa(p => centroName(p.centro))) +
    barrasGasto("Por mes de entrega", agrupa(p => { const m = fechaPedido(p).mes; return m ? `${MESES[+m.slice(5) - 1]} ${m.slice(0, 4)}` : "Sin fecha"; })) +
    `<div class="gasto-sec">Coste por evento</div>
     <div style="font-size:13.5px">${asignados.length
       ? `${asignados.length} pedido(s) asignado(s) a eventos · ${eur(asignados.reduce((s, p) => s + (p.total || 0), 0))}. El €/pax sale en la tarjeta de cada evento.`
       : "Ningún pedido del periodo está asignado a un evento. Asígnalos al hacer el pedido o desde «Pedidos hechos»."}</div>` +
    (sinAsignar.length ? `<div class="gasto-sec">Sin asignar a evento (${sinAsignar.length})</div>` +
      sinAsignar.slice(0, 20).map(p => `<div class="gasto-row"><span>${escapeHtml(p.prov)} <small style="opacity:.65">${escapeHtml(fechaPedido(p).tit)} · ${escapeHtml(centroShort(p.centro))}</small></span><span></span><span class="imp">${p.total ? eur(p.total) : "—"}</span></div>`).join("") +
      (sinAsignar.length > 20 ? `<div class="hint">…y ${sinAsignar.length - 20} más en «Pedidos hechos».</div>` : "") : "");
}

/* ==================== PANEL HOY Y AVISOS (Fase 2) ====================
   Al entrar: eventos de hoy y mañana, preparaciones pendientes/atrasadas,
   pedidos preparados sin enviar, proveedores a los que pedir hoy, lista de
   la compra pendiente y alertas de precios (Fase 3). El contador del botón
   «Hoy» suma los avisos. Notificación local opcional al abrir la app
   (Notification API, solo si el usuario la activa): el push con la app
   cerrada requiere FCM y queda como paso posterior. */
const fechaMadridISO = (d = new Date()) => new Intl.DateTimeFormat("en-CA", { timeZone:"Europe/Madrid", year:"numeric", month:"2-digit", day:"2-digit" }).format(d);
function isoMasDias(n){ const d = new Date(); d.setDate(d.getDate() + n); return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,"0")}-${String(d.getDate()).padStart(2,"0")}`; }
const centroOkPanel = c => activeCentro === "todos" || !c || c === activeCentro || c === AMBOS;
// Alertas de variación de precios: las rellena la Fase 3 en productos[].alerta.
function alertasPrecio(){
  const out = [];
  DOCS.filter(d => d.cat === "proveedores" && centroVisible(d)).forEach(d =>
    (d.productos || []).forEach((p, i) => { if(p.alerta && Math.abs(p.alerta.pct || 0) >= UMBRAL_ALERTA_PRECIO) out.push({ d, p, i }); }));
  return out;
}
function tareasPanel(){
  try{
    const hoy = isoMasDias(0), man = isoMasDias(1);
    const lunes = lunesDe(new Date());
    const proximas = calcularPrep(lunes).tareas
      .concat(calcularPrep(sumaDias(lunes, 7)).tareas)
      .filter(t => !t.hecho && (t.fecha === hoy || t.fecha === man));
    const unicas = [...new Map(proximas.map(t => [t.key + "|" + t.fecha, t])).values()];
    const delCentro = t => activeCentro === "todos" || t.manual || !t.dest.length ||
      t.dest.some(x => { const e = EVENTOS.find(ev => ev.id === x.id); return !e || centroOkPanel(e.centro); });
    return { proximas: unicas.filter(delCentro), atrasadas: tareasAtrasadas().filter(delCentro) };
  }catch(_){ return { proximas: [], atrasadas: [] }; }
}
let NOTIF_HECHA = false;
async function avisoNotificacion(resumen){
  if(NOTIF_HECHA || !resumen) return;
  if(store.get("bib.avisosNotif", "") !== "1" || !("Notification" in window) || Notification.permission !== "granted") return;
  const hoy = fechaMadridISO();
  if(store.get("bib.notifDia", "") === hoy) return;
  NOTIF_HECHA = true;
  try{
    const reg = navigator.serviceWorker && await navigator.serviceWorker.getRegistration().catch(() => null);
    if(reg && reg.showNotification) await reg.showNotification("Biblioteca · Cocina", { body: resumen, icon: "icon-192.png", tag: "biblioteca-hoy" });
    else new Notification("Biblioteca · Cocina", { body: resumen, icon: "icon-192.png", tag: "biblioteca-hoy" });
    store.set("bib.notifDia", hoy);
  }catch(_){ /* algunos navegadores no dejan notificar desde la página: el panel sigue ahí */ }
}
function renderHoy(){
  const el = $("hoybar");
  const hoy = isoMasDias(0), man = isoMasDias(1);
  const provs = DOCS.filter(d => d.cat === "proveedores" && centroVisible(d));
  const reparte = provs.filter(d => (d.dias || []).includes(HOY));
  const pedir = provs.filter(d => (d.dias || []).includes(MANANA));
  const prep = [...new Map(PREPARADOS.filter(p => centroOkPanel(p.centro))
    .map(p => [p.provId, DOCS.find(d => d.id === p.provId)]).filter(x => x[1])).values()];
  const evs = EVENTOS.filter(e => (e.fecha === hoy || e.fecha === man) && centroOkPanel(e.centro))
    .sort((a, b) => (a.fecha + (a.hora || "")).localeCompare(b.fecha + (b.hora || "")));
  const { proximas, atrasadas } = tareasPanel();
  const listaPend = LISTA.filter(it => !it.hecho && centroOkPanel(it.c));
  const listaPorCentro = CENTROS.map(c => ({ c, n: LISTA.filter(it => !it.hecho && (it.c === c.id || it.c === AMBOS)).length })).filter(x => x.n);
  const alertas = alertasPrecio();
  // Recepciones: entregas de hoy/ayer sin comprobar e incidencias sin resolver.
  const ayer = isoMasDias(-1);
  const recSin = PEDIDOS.filter(p => !p.recepcion && (p.entregaISO === hoy || p.entregaISO === ayer) && centroOkPanel(p.centro));
  const recInc = PEDIDOS.filter(p => p.recepcion && p.recepcion.estado === "incidencias" && centroOkPanel(p.centro));
  const avisos = atrasadas.length + proximas.length + prep.length + pedir.length + alertas.length +
    recSin.length + recInc.length +
    evs.filter(e => e.fecha === hoy).length + (listaPend.length ? 1 : 0);
  const bdg = $("hoyBdg");
  if(bdg){ bdg.textContent = avisos; bdg.classList.toggle("hidden", !avisos); }

  const visible = !query_.trim();
  el.classList.toggle("hidden", !visible);
  if(!visible){ el.innerHTML = ""; return; }
  const chip = (attrs, texto, extra, cls = "") =>
    `<button class="hp ${cls}" ${attrs}>${escapeHtml(texto)}${extra ? `<small>${escapeHtml(extra)}</small>` : ""}</button>`;
  const fila = (titulo, chips) => chips.length ? `<div class="hl"><span class="ht">${titulo}</span><div class="hc">${chips.join("")}</div></div>` : "";
  const evChip = e => chip(`data-ev="${e.id}" data-fecha="${e.fecha}"`,
    `${e.fecha === hoy ? "Hoy" : "Mañana"}${e.hora ? " " + e.hora : ""} · ${e.cliente}`,
    `${evTotalPax(e)} pax · ${centroShort(e.centro || CENTRO_FICHAS_ANTIGUAS)}`);
  const tareaChip = t => chip(`data-prep="1"`, `${t.fecha === hoy ? "Hoy" : "Mañana"} · ${t.n}`, qTarea(t));
  const notifBtn = ("Notification" in window) && Notification.permission === "default"
    ? `<button class="linkbtn" id="notifBtn">Activar aviso al abrir la app</button>` : "";
  const iaTxt = IA_USO === null ? "" :
    `IA hoy: ${IA_USO}${LECTOR_LIMITE_IA ? " / " + LECTOR_LIMITE_IA : ""} uso(s)`;
  const secciones =
    fila("Eventos hoy y mañana", evs.map(evChip)) +
    fila("Quedó sin hacer", atrasadas.map(t => chip(`data-prep="1"`, t.n, `${diaCorto(t.fecha)} · ${qTarea(t)}`, "alerta"))) +
    fila("Preparaciones", proximas.map(tareaChip)) +
    fila("Pedidos preparados sin enviar", prep.map(d => chip(`data-id="${d.id}"`, d.title, ""))) +
    fila(`Pedir hoy · llega ${DIAS_LARGO[MANANA]}`, pedir.map(d => chip(`data-id="${d.id}"`, d.title, d.horaLimite ? "antes de " + d.horaLimite : ""))) +
    fila("Reparten hoy", reparte.map(d => chip(`data-id="${d.id}"`, d.title, d.horaLimite ? "límite: " + d.horaLimite : ""))) +
    fila("Alertas de precios", alertas.flatMap(a => [
      chip(`data-id="${a.d.id}"`, `${a.d.title} · ${a.p.n}`,
        `${a.p.alerta.antes} → ${a.p.alerta.ahora} (${a.p.alerta.pct > 0 ? "+" : ""}${a.p.alerta.pct} %)`, "alerta"),
      ...(puedeEditar() ? [chip(`data-descartar-alerta="${a.d.id}:${a.i}"`, "Descartar", "")] : []),
    ])) +
    fila("Recepciones por comprobar", recSin.map(p => chip(`data-rec="${p.id}"`,
      `${p.entregaISO === hoy ? "Hoy" : "Ayer"} · ${p.prov}`, centroShort(p.centro)))) +
    fila("Pedidos con incidencias", recInc.map(p => chip(`data-rec="${p.id}"`,
      p.prov, `${fechaPedido(p).tit} · ${centroShort(p.centro)}`, "alerta"))) +
    fila("Lista de la compra", listaPend.length
      ? [chip(`data-lista="1"`, `${listaPend.length} cosa(s) por comprar`, listaPorCentro.map(x => `${x.c.short}: ${x.n}`).join(" · "))] : []);
  el.innerHTML =
    `<div class="hoy-head"><b>Hoy</b>${avisos ? `<span class="bdg">${avisos}</span>` : ""}<span class="sp"></span>${notifBtn}</div>` +
    (secciones || `<div class="hoy-vacio">Sin avisos: ni eventos hoy/mañana, ni preparaciones pendientes, ni pedidos por enviar.</div>`) +
    (iaTxt ? `<div class="hoy-pie"><span>${escapeHtml(iaTxt)}</span></div>` : "");
  el.querySelectorAll("[data-id]").forEach(b => b.addEventListener("click", () => openViewer(b.dataset.id)));
  el.querySelectorAll("[data-ev]").forEach(b => b.addEventListener("click", () => {
    EV.semana = lunesDe(fechaDe(b.dataset.fecha)); EV.vista = "eventos"; abrirEventos();
  }));
  el.querySelectorAll("[data-prep]").forEach(b => b.addEventListener("click", () => { EV.vista = "prep"; abrirEventos(); }));
  el.querySelectorAll("[data-lista]").forEach(b => b.addEventListener("click", abrirLista));
  el.querySelectorAll("[data-rec]").forEach(b => b.addEventListener("click", () => abrirRecepcion(b.dataset.rec)));
  el.querySelectorAll("[data-descartar-alerta]").forEach(b => b.addEventListener("click", async () => {
    const [id, idx] = b.dataset.descartarAlerta.split(":");
    const d = DOCS.find(x => x.id === id); if(!d) return;
    const productos = (d.productos || []).map((p, i) => { if(i !== +idx) return p; const { alerta, ...resto } = p; return resto; });
    try{ await updateDoc(doc(db, COL, id), { productos, ...selloEdicion() }); toast("Alerta descartada"); }
    catch(_){ toast("No se pudo descartar la alerta"); }
  }));
  const nb = $("notifBtn");
  if(nb) nb.addEventListener("click", async () => {
    try{
      const permiso = await Notification.requestPermission();
      if(permiso === "granted"){ store.set("bib.avisosNotif", "1"); store.set("bib.notifDia", ""); NOTIF_HECHA = false; toast("Aviso activado: al abrir la app verás el resumen del día"); }
      else toast("El navegador no ha dado permiso para notificar");
    }catch(_){ toast("Este navegador no permite notificaciones desde la app"); }
    renderHoy();
  });
  const resumen = [
    evs.filter(e => e.fecha === hoy).length ? `${evs.filter(e => e.fecha === hoy).length} evento(s) hoy` : "",
    atrasadas.length ? `${atrasadas.length} preparación(es) atrasada(s)` : "",
    proximas.length ? `${proximas.length} preparación(es) hoy/mañana` : "",
    pedir.length ? `pedir hoy a ${pedir.map(d => d.title).join(", ")}` : "",
    prep.length ? `${prep.length} pedido(s) preparado(s) sin enviar` : "",
    recSin.length ? `${recSin.length} recepción(es) por comprobar` : "",
    recInc.length ? `${recInc.length} pedido(s) con incidencias` : "",
    listaPend.length ? `${listaPend.length} cosa(s) en la lista de la compra` : "",
  ].filter(Boolean).join(" · ");
  if(resumen) avisoNotificacion(resumen);
}

/* ==================== COMPARAPRECIOS (solo lectura) ====================
   Proyecto de Firebase de la app ComparaPrecios. Se usa una segunda app de
   Firebase con su propia sesión: aquí solo se LEE (proveedores, productos y
   el historial de precios); nunca se escribe nada en ComparaPrecios. */
const CP_CONFIG = {
  apiKey: "AIzaSyC4qVhFLfQoqWyJuXtOl7f_5Hjypcp3JfY",
  authDomain: "comparaprecio-a1191.firebaseapp.com",
  projectId: "comparaprecio-a1191",
  storageBucket: "comparaprecio-a1191.firebasestorage.app",
  messagingSenderId: "1079747123375",
  appId: "1:1079747123375:web:519908be9d18e0651c9c5a"
};
let CP = null;   // { app, auth, db, user, provs:[{id,nombre}], items:[...] }
function cpInit(){
  if(CP) return CP;
  const app = initializeApp(CP_CONFIG, "comparaprecios");
  CP = { app, auth:getAuth(app), db:getFirestore(app), user:null, provs:null, items:[] };
  return CP;
}
const cpUser = () => new Promise(res => { const off = onAuthStateChanged(cpInit().auth, u => { off(); res(u); }); });
let cpLinkedProv = "";   // proveedor de ComparaPrecios enlazado a la ficha que se edita

async function cpOpen(){
  cpInit();
  $("cpErr").textContent = "";
  show("cpOverlay");
  const u = await cpUser();
  if(!u){
    $("cpMain").classList.add("hidden"); $("cpLogin").classList.remove("hidden"); $("cpLogout").hidden = true;
    $("cpApply").disabled = true;
    if(!$("cpEmail").value && auth.currentUser) $("cpEmail").value = auth.currentUser.email || "";
    setTimeout(() => ($("cpEmail").value ? $("cpPass") : $("cpEmail")).focus(), 50);
    return;
  }
  CP.user = u;
  $("cpLogin").classList.add("hidden"); $("cpMain").classList.remove("hidden"); $("cpLogout").hidden = false;
  await cpCargarProveedores();
}
/* Actualiza de golpe los precios de todos los proveedores enlazados con ComparaPrecios.
   Solo toca productos que ya están en cada ficha; los nuevos se cuentan pero no se añaden. */
async function cpActualizarTodos(){
  cpInit();
  const u = await cpUser();
  if(!u){ CP.after = cpActualizarTodos; await cpOpen(); return; }
  if(!navigator.onLine){ alert("Necesitas conexión para actualizar precios."); return; }
  const enlazados = DOCS.filter(d => d.cat === "proveedores" && d.cpProveedor && (d.productos||[]).length);
  if(!enlazados.length){
    alert("Ningún proveedor está enlazado todavía.\n\nEntra en un proveedor → Editar → «Traer productos y últimos precios de ComparaPrecios» y guarda. A partir de ahí se puede actualizar desde aquí.");
    return;
  }
  const btn = $("cpAllBtn"); btn.disabled = true;
  const res = { provs:0, precios:0, sube:0, baja:0, nuevos:0, errores:[] };
  for(let k = 0; k < enlazados.length; k++){
    const d = enlazados[k];
    btn.lastChild.textContent = ` Actualizando ${k+1}/${enlazados.length}…`;
    try{
      const items = await cpUltimosPrecios(d.cpProveedor);
      let cambios = 0;
      const productos = (d.productos||[]).map(p => {
        const it = (p.cp && items.find(i => i.id === p.cp)) || items.find(i => norm(i.n) === norm(p.n));
        if(!it || (it.p === p.p && it.f === p.f)) return p;
        const pct = variacion(p.p, it.p);
        if(pct > 0) res.sube++; else if(pct < 0) res.baja++;
        cambios++;
        const nuevo = { ...p, f:it.f, p:it.p, fecha:it.fecha, cp:it.id, ...(p.p && p.p !== it.p ? { pa:p.p } : {}) };
        const al = alertaPrecio(p.p, it.p);
        if(al) nuevo.alerta = al; else delete nuevo.alerta;
        return nuevo;
      });
      const usados = new Set(productos.map(p => p.cp).filter(Boolean));
      res.nuevos += items.filter(i => !usados.has(i.id) && !productos.some(p => norm(p.n) === norm(i.n))).length;
      if(cambios){
        await updateDoc(doc(db, COL, d.id), { productos, ...selloEdicion() });
        res.provs++; res.precios += cambios;
      }
    }catch(e){ res.errores.push(d.title); }
  }
  btn.disabled = false; btn.lastChild.textContent = " Actualizar precios";
  alert(
    (res.precios ? `${res.precios} precio(s) actualizados en ${res.provs} proveedor(es).` : "Todos los precios ya estaban al día.") +
    (res.sube || res.baja ? `\n↑ ${res.sube} han subido · ↓ ${res.baja} han bajado.` : "") +
    (res.nuevos ? `\n\n${res.nuevos} producto(s) de ComparaPrecios aún no están en las fichas: añádelos desde «Editar» de cada proveedor.` : "") +
    (res.errores.length ? `\n\nNo se pudo actualizar: ${res.errores.join(", ")}.` : "")
  );
}

/* Importar proveedores de ComparaPrecios como fichas nuevas (enlazadas). */
let CPI = [];   // [{id, nombre, contacto, notas, ficha (existente o null)}]
async function cpImportarProveedores(){
  cpInit();
  const u = await cpUser();
  if(!u){ CP.after = cpImportarProveedores; await cpOpen(); return; }
  CP.user = u;
  const sel = $("cpProvCentro");
  sel.innerHTML = [...CENTROS, { id:AMBOS, name:"Ambos centros" }].map(c => `<option value="${c.id}">${escapeHtml(c.name)}</option>`).join("");
  sel.value = activeCentro !== "todos" ? activeCentro : AMBOS;
  $("cpProvList").innerHTML = `<div class="cp-msg">Cargando proveedores…</div>`;
  $("cpProvApply").disabled = true; $("cpProvCount").textContent = "";
  show("cpProvOverlay");
  try{
    const snap = await getDocs(collection(CP.db, "proveedores"));
    const provsBib = DOCS.filter(d => d.cat === "proveedores");
    CPI = snap.docs.map(d => {
      const x = d.data(), nombre = (x.nombre||"").trim();
      const ficha = provsBib.find(f => f.cpProveedor === d.id) || provsBib.find(f => norm(f.title) === norm(nombre)) || null;
      return { id:d.id, nombre, contacto:(x.contacto||"").trim(), notas:(x.notas||"").trim(), ficha };
    }).filter(p => p.nombre).sort((a,b) => a.nombre.localeCompare(b.nombre, "es"));
    CP.provs = CPI.map(p => ({ id:p.id, nombre:p.nombre }));
  }catch(e){
    $("cpProvList").innerHTML = `<div class="cp-msg">No se pudo leer ComparaPrecios${e.code==="permission-denied" ? " (sin permiso con esta cuenta)" : ""}.</div>`;
    return;
  }
  if(!CPI.length){ $("cpProvList").innerHTML = `<div class="cp-msg">ComparaPrecios no tiene proveedores.</div>`; return; }
  $("cpProvList").innerHTML = CPI.map((p,i) => {
    const enlazada = p.ficha && p.ficha.cpProveedor === p.id;
    const tag = enlazada ? "Ya tiene ficha" : p.ficha ? "Ya tiene ficha · se enlazará" : "";
    return `<label class="cp-row ${enlazada ? "ya" : ""}"><input type="checkbox" data-i="${i}" ${enlazada ? "disabled" : "checked"}>
      <div><div class="nm">${escapeHtml(p.nombre)}</div><div class="sub">${escapeHtml(p.contacto || "Sin contacto")}</div></div>
      <div>${tag ? `<span class="tag">${tag}</span>` : ""}</div></label>`;
  }).join("");
  $("cpProvList").querySelectorAll("input").forEach(c => c.addEventListener("change", cpProvContar));
  cpProvContar();
}
function cpProvContar(){
  const marcados = [...$("cpProvList").querySelectorAll("input:checked")].map(c => CPI[+c.dataset.i]);
  const nuevas = marcados.filter(p => !p.ficha).length, enlazar = marcados.length - nuevas;
  $("cpProvCount").textContent = `${marcados.length} elegidos`;
  $("cpProvApply").disabled = !marcados.length;
  $("cpProvApply").textContent = [nuevas ? `Crear ${nuevas} ficha${nuevas===1?"":"s"}` : "", enlazar ? `enlazar ${enlazar}` : ""].filter(Boolean).join(" y ") || "Crear fichas";
}
// "600 11 22 33 / pedidos@x.es" -> { phone, email }
function partirContacto(t){
  const email = (/[^\s,;\/]+@[^\s,;\/]+\.[a-z]{2,}/i.exec(t) || [""])[0];
  const tel = (/(\+?\d[\d\s.\-]{7,}\d)/.exec(t.replace(email, "")) || [""])[0].replace(/[^\d+]/g, "");
  return { phone: tel, email };
}
async function cpProvAplicar(){
  if(!navigator.onLine){ alert("Necesitas conexión para importar."); return; }
  const marcados = [...$("cpProvList").querySelectorAll("input:checked")].map(c => CPI[+c.dataset.i]);
  const conProductos = $("cpProvProds").checked, centro = $("cpProvCentro").value;
  const btn = $("cpProvApply"); btn.disabled = true;
  let creadas = 0, enlazadas = 0, nProd = 0; const fallos = [];
  for(let i = 0; i < marcados.length; i++){
    const p = marcados[i];
    btn.textContent = `Importando ${i+1}/${marcados.length}…`;
    try{
      const productos = conProductos ? (await cpUltimosPrecios(p.id)).map(it => ({ n:it.n, f:it.f, p:it.p, fecha:it.fecha, cp:it.id })) : [];
      if(p.ficha){
        const upd = { cpProveedor:p.id, ...selloEdicion() };
        if(productos.length && !(p.ficha.productos||[]).length){ upd.productos = productos; nProd += productos.length; }
        await updateDoc(doc(db, COL, p.ficha.id), upd);
        enlazadas++;
      }else{
        const { phone, email } = partirContacto(p.contacto);
        const data = { title:p.nombre.slice(0,200), cat:"proveedores", centro, tags:[], desc:p.notas,
          contact:"", phone, email, horaLimite:"", minimo:"", dias:[], cpProveedor:p.id, productos,
          createdAt:serverTimestamp() };
        const write = addDoc(collection(db, COL), data); write.catch(()=>{});
        await Promise.race([ write, sleep(8000) ]);
        creadas++; nProd += productos.length;
      }
    }catch(e){ fallos.push(p.nombre); }
  }
  btn.disabled = false; cpProvContar();
  closeOverlay("cpProvOverlay");
  activeCat = "proveedores"; query_ = ""; $("search").value = ""; render();
  toast([creadas ? `${creadas} fichas creadas` : "", enlazadas ? `${enlazadas} enlazadas` : "", nProd ? `${nProd} productos` : ""].filter(Boolean).join(" · ") || "Nada que importar");
  if(fallos.length) alert(`No se pudieron importar: ${fallos.join(", ")}.`);
}

async function cpLogin(){
  const b = $("cpLoginBtn"); b.disabled = true; b.textContent = "Conectando…"; $("cpErr").textContent = "";
  try{
    await signInWithEmailAndPassword(cpInit().auth, $("cpEmail").value.trim(), $("cpPass").value);
    $("cpPass").value = "";
    if(CP.after){ const sig = CP.after; CP.after = null; closeOverlay("cpOverlay"); sig(); }
    else await cpOpen();
  }catch(e){
    $("cpErr").textContent = e.code === "auth/network-request-failed" ? "Sin conexión." : "Correo o contraseña de ComparaPrecios incorrectos.";
  }finally{ b.disabled = false; b.textContent = "Conectar"; }
}
async function cpCargarProveedores(){
  const sel = $("cpProv");
  if(!CP.provs){
    sel.innerHTML = `<option>Cargando…</option>`; $("cpList").innerHTML = `<div class="cp-msg">Cargando proveedores…</div>`;
    try{
      const snap = await getDocs(collection(CP.db, "proveedores"));
      CP.provs = snap.docs.map(d => ({ id:d.id, nombre:(d.data().nombre||"").trim() })).filter(p => p.nombre)
        .sort((a,b) => a.nombre.localeCompare(b.nombre, "es"));
    }catch(e){
      $("cpList").innerHTML = `<div class="cp-msg">No se pudo leer ComparaPrecios${e.code==="permission-denied" ? " (sin permiso con esta cuenta)" : ""}.</div>`;
      sel.innerHTML = ""; return;
    }
  }
  // Proveedor enlazado, o el que más se parece por nombre.
  const nombre = norm($("f-title").value.trim());
  const parecido = CP.provs.find(p => norm(p.nombre) === nombre)
    || CP.provs.find(p => nombre && (norm(p.nombre).includes(nombre) || nombre.includes(norm(p.nombre))));
  const elegido = CP.provs.some(p => p.id === cpLinkedProv) ? cpLinkedProv : (parecido ? parecido.id : "");
  sel.innerHTML = `<option value="">— Elige el proveedor —</option>` +
    CP.provs.map(p => `<option value="${p.id}">${escapeHtml(p.nombre)}</option>`).join("");
  sel.value = elegido;
  await cpCargarProductos();
}
async function cpCargarProductos(){
  const provId = $("cpProv").value, list = $("cpList");
  CP.items = [];
  $("cpApply").disabled = true; $("cpCount").textContent = "";
  if(!provId){ list.innerHTML = `<div class="cp-msg">Elige el proveedor para ver lo que le compras.</div>`; return; }
  list.innerHTML = `<div class="cp-msg">Buscando precios…</div>`;
  try{
    CP.items = await cpUltimosPrecios(provId);
  }catch(e){
    list.innerHTML = `<div class="cp-msg">No se pudieron leer los precios. Revisa la conexión.</div>`; return;
  }
  cpPintarLista();
}
// Último precio de cada producto que se le compra a un proveedor de ComparaPrecios.
async function cpUltimosPrecios(provId){
    const snap = await getDocs(query(collection(CP.db, "precios"), where("proveedorId", "==", provId)));
    // Último precio de cada producto (los precios no se sobrescriben: manda el más reciente).
    const ult = new Map();
    snap.docs.forEach(d => {
      const x = d.data(); if(!x.productoId) return;
      const t = x.fecha && x.fecha.toMillis ? x.fecha.toMillis() : 0;
      const prev = ult.get(x.productoId);
      if(!prev || t > prev.t) ult.set(x.productoId, { ...x, t });
    });
    const prods = await Promise.all([...ult.keys()].map(id => getDoc(doc(CP.db, "productos", id)).catch(() => null)));
    return prods.filter(pd => pd && pd.exists()).map(pd => {
      const pr = pd.data(), x = ult.get(pd.id);
      const uni = UNI[pr.unidadBase] || "kg";
      const cant = Number(x.cantidad) || 0, paq = Number(x.precioPaquete) || 0, unit = Number(x.precioUnitario) || 0;
      const env = (x.formato || "").trim();
      const formato = env ? `${env}${cant>0 ? ` ${numTxt(cant)} ${uni}` : ""}` : (cant > 1 ? `${numTxt(cant)} ${uni}` : uni);
      const precio = env && paq ? `${euros(paq)}${unit ? ` · ${euros(unit)}/${uni}` : ""}` : `${euros(unit || paq)}/${uni}`;
      return { id:pd.id, n:(pr.nombre||"").trim(), f:formato, p:precio, fecha: x.t ? new Date(x.t).toISOString().slice(0,10) : "" };
    }).filter(i => i.n).sort((a,b) => a.n.localeCompare(b.n, "es"));
}
function cpPintarLista(){
  const list = $("cpList");
  if(!CP.items.length){ list.innerHTML = `<div class="cp-msg">ComparaPrecios no tiene precios de este proveedor.</div>`; return; }
  list.innerHTML = CP.items.map((it,i) => {
    const fila = formProd.find(p => p.cp === it.id) || formProd.find(p => norm(p.n) === norm(it.n));
    const pct = fila ? variacion(fila.p, it.p) : null;
    return `<label class="cp-row"><input type="checkbox" data-i="${i}" checked>
      <div><div class="nm">${escapeHtml(it.n)}${fila ? `<span class="cp-ya">YA EN LA FICHA${fila.p ? ` · tenías ${escapeHtml(fila.p)}` : ""}</span>` : ""}</div><div class="sub">${escapeHtml(it.f)}</div></div>
      <div class="pr">${escapeHtml(it.p)}${varHtml(pct)}<small>${fechaCorta(it.fecha)}</small></div></label>`;
  }).join("");
  list.querySelectorAll("input").forEach(c => c.addEventListener("change", cpContar));
  cpContar();
}
function cpContar(){
  const n = $("cpList").querySelectorAll("input:checked").length;
  $("cpCount").textContent = `${n} de ${CP.items.length} elegidos`;
  $("cpApply").disabled = n === 0;
  $("cpApply").textContent = n ? `Añadir ${n} a la ficha` : "Añadir a la ficha";
}
function cpAplicar(){
  const elegidos = [...$("cpList").querySelectorAll("input:checked")].map(c => CP.items[+c.dataset.i]);
  let nuevos = 0, act = 0;
  for(const it of elegidos){
    const fila = formProd.find(p => p.cp === it.id) || formProd.find(p => norm(p.n) === norm(it.n));
    if(fila){
      const al = alertaPrecio(fila.p, it.p);
      Object.assign(fila, { f:it.f, pa: fila.p && fila.p !== it.p ? fila.p : (fila.pa||""), p:it.p, p0:it.p, fecha:it.fecha, cp:it.id });
      if(al) fila.alerta = al; else delete fila.alerta;
      act++;
    }
    else { formProd.push({ n:it.n, f:it.f, p:it.p, p0:it.p, fecha:it.fecha, cp:it.id }); nuevos++; }
  }
  cpLinkedProv = $("cpProv").value;
  renderProdForm();
  closeOverlay("cpOverlay");
  toast([nuevos ? `${nuevos} añadidos` : "", act ? `${act} actualizados` : ""].filter(Boolean).join(" · ") + ". Revisa y pulsa Guardar.");
}

/* ---- Apartados del proveedor en el formulario ---- */
function renderProdForm(){
  const el = $("prodList");
  el.innerHTML = formProd.map((p,i) => `<div class="prodrow" data-i="${i}">
      <input data-k="n" placeholder="Ej. Aceite de oliva virgen extra" value="${escapeHtml(p.n)}">
      <input data-k="f" placeholder="Garrafa 5 L" value="${escapeHtml(p.f)}">
      <input data-k="p" placeholder="Ej. 32,50 €" value="${escapeHtml(p.p)}">
      <button type="button" class="x" title="Quitar producto">✕</button>
    </div>`).join("");
  el.querySelectorAll(".prodrow").forEach(row => {
    const i = +row.dataset.i;
    row.querySelectorAll("input").forEach(inp => inp.addEventListener("input", () => { formProd[i][inp.dataset.k] = inp.value; }));
    row.querySelector(".x").addEventListener("click", () => { formProd.splice(i,1); renderProdForm(); });
  });
}
function renderArchForm(){
  for(const sec of Object.keys(SECCIONES)){
    const el = $("fl-"+sec);
    const items = formArch.map((a,i)=>({a,i})).filter(x => x.a.sec === sec);
    el.innerHTML = items.map(({a,i}) => `<div class="frow ${a.file?"nuevo":""} ${a.quitar?"quitado":""}" data-i="${i}">
        <span class="nm">📎 ${escapeHtml(a.name)}</span>
        <button type="button" class="x">${a.file ? "✕" : a.quitar ? "Deshacer" : "Quitar"}</button>
      </div>`).join("");
    el.querySelectorAll(".frow").forEach(row => row.querySelector(".x").addEventListener("click", () => {
      const a = formArch[+row.dataset.i];
      if(a.file) formArch.splice(+row.dataset.i, 1);          // nuevo sin subir: se descarta
      else { a.quitar = !a.quitar; if(a.legacy) quitarArchivo = a.quitar; }
      renderArchForm();
    }));
  }
}
function addArchivos(sec){
  const inp = $("fi-"+sec);
  for(const f of inp.files) formArch.push({ sec, file:f, name:f.name });
  inp.value = "";
  renderArchForm();
}
const hoyISO = () => new Date().toISOString().slice(0,10);

/* Sube los archivos nuevos del proveedor y devuelve la lista final.
   `subidos` se rellena según se suben, para poder borrarlos si algo falla. */
async function prepararArchivosProveedor(btn, subidos){
  const nuevos = formArch.filter(a => a.file);
  if(nuevos.length && !navigator.onLine) throw new AvisoUsuario("Sin conexión no se pueden subir archivos. Quítalos o espera a tener red.");
  const finales = formArch.filter(a => !a.file && !a.quitar && !a.legacy)
    .map(({sec,path,name,type,size,at}) => ({sec,path,name,type,size,at}));
  for(let i = 0; i < nuevos.length; i++){
    const a = nuevos[i];
    btn.textContent = `Preparando archivo ${i+1}/${nuevos.length}…`;
    let f;
    try{ f = await prepararArchivo(a.file); }
    catch(e){ throw new AvisoUsuario(`«${a.name}»: ${e instanceof AvisoUsuario ? e.message : "no se pudo preparar"}`); }
    const path = `archivos/${Date.now()}_${i}_${f.name.replace(/[^a-zA-Z0-9._-]/g,"_")}`;
    await subir(path, f, pct => { btn.textContent = `Subiendo archivo ${i+1}/${nuevos.length}… ${pct}%`; });
    subidos.push(path);
    finales.push({ sec:a.sec, path, name:f.name, type:f.type, size:f.size, at:hoyISO() });
  }
  return finales;
}
function productosDelFormulario(){
  return formProd
    .map(p => ({ n:p.n.trim(), f:p.f.trim(), p:p.p.trim(), fecha:p.fecha||"", p0:p.p0, cp:p.cp||"", pa:p.pa||"", alerta:p.alerta || null }))
    .filter(p => p.n)
    .map(p => {
      const cambia = p.p && p.p0 && p.p !== p.p0;          // editado a mano: el anterior pasa a 'pa'
      const pa = cambia ? p.p0 : p.pa;
      // Alerta de variación >= UMBRAL_ALERTA_PRECIO %: nueva si cambió a mano,
      // conservada si venía de ComparaPrecios y el precio no se ha tocado.
      const alerta = cambia ? alertaPrecio(p.p0, p.p) : (p.alerta && p.alerta.ahora === p.p ? p.alerta : null);
      return { n:p.n, f:p.f, p:p.p, fecha: p.p && p.p !== p.p0 ? hoyISO() : (p.p ? p.fecha : ""),
               ...(p.cp ? { cp:p.cp } : {}), ...(pa && pa !== p.p ? { pa } : {}),
               ...(alerta ? { alerta } : {}) };
    });
}

function openForm(id=null){
  const d = id ? DOCS.find(x=>x.id===id) : null;
  if(d && d.receta){ openImport(d.id); return; }   // las recetas importadas se editan con su propio formulario
  $("f-sub").innerHTML = `<option value="">Sin clasificar</option>` + SUBCATS.map(s=>`<option value="${s.id}">${escapeHtml(s.name)}</option>`).join("");
  editingId = d ? d.id : null;
  quitarArchivo = false;
  $("f-file").multiple = !d;   // varios archivos solo al crear
  formProd = ((d && d.productos) || []).map(p => ({ n:p.n||"", f:p.f||"", p:p.p||"", fecha:p.fecha||"", p0:p.p||"", cp:p.cp||"", pa:p.pa||"", ...(p.alerta ? { alerta:p.alerta } : {}) }));
  cpLinkedProv = (d && d.cpProveedor) || "";
  formArch = ((d && d.archivos) || []).map(a => ({...a}));
  if(d && d.cat === "proveedores" && (d.filePath || d.fileUrl || d.link))
    formArch.unshift({ sec:"catalogos", legacy:true, name: d.fileName || (d.link ? "Enlace de Drive" : "Archivo adjunto") });
  ["fi-precios","fi-catalogos"].forEach(i => { $(i).value = ""; });
  $("addTitle").textContent = d ? "Editar ficha" : "Añadir";
  $("f-cat").innerHTML = CATS.map(c=>`<option value="${c.id}">${c.name}</option>`).join("");
  $("f-centro").innerHTML = [...CENTROS.map(c=>`<option value="${c.id}">${escapeHtml(c.name)}</option>`), `<option value="${AMBOS}">Ambos centros</option>`].join("");
  ["f-title","f-tags","f-desc","f-contact","f-phone","f-email","f-limite","f-minimo","f-file"].forEach(i=>{ $(i).value=""; });
  document.querySelectorAll("#daysPicker .day.on").forEach(b=>b.classList.remove("on"));

  if(d){
    $("f-cat").value = d.cat; $("f-centro").value = centroDe(d); $("f-sub").value = d.sub || "";
    $("f-title").value = d.title || ""; $("f-tags").value = (d.tags||[]).join(", "); $("f-desc").value = d.desc || "";
    $("f-contact").value = d.contact || ""; $("f-phone").value = d.phone || ""; $("f-email").value = d.email || "";
    $("f-limite").value = d.horaLimite || ""; $("f-minimo").value = d.minimo || "";
    const dias = new Set(d.dias||[]);
    document.querySelectorAll("#daysPicker .day").forEach(b=>b.classList.toggle("on", dias.has(b.dataset.d)));
  }else{
    if(activeCat!=="todas") $("f-cat").value = activeCat;
    $("f-sub").value = activeCat==="recetas" && SUBCATS.some(s=>s.id===activeSub) ? activeSub : "";
    $("f-centro").value = activeCentro!=="todos" ? activeCentro : AMBOS;
  }
  syncForm(); syncFileUi(); renderProdForm(); renderArchForm();
  show("addOverlay");
  setTimeout(()=>$("f-title").focus(), 50);
}

/* ==================== RECETAS: configuración ==================== */
// Dirección del lector de recetas: Firebase Functions detrás de la propia web
// (las operadoras cortan …workers.dev durante los partidos). El Worker de
// Cloudflare queda de reserva: solo se usa si /estado no responde en Firebase
// antes de enviar nada, para no gastar una lectura de IA dos veces.
const LECTOR_DEFECTO = "https://biblioteca-cocina.web.app/lector";
const LECTOR_RESERVA = "https://biblioteca-recetas.luengof67.workers.dev";
// Una dirección guardada de la época workers.dev se sustituye por la nueva;
// una personalizada distinta se respeta.
const lectorUrl = () => {
  const guardada = (store.get("bib.lector","") || "").trim().replace(/\/+$/,"");
  return !guardada || /\.workers\.dev$/i.test(guardada) ? LECTOR_DEFECTO : guardada;
};

// Tipos de receta. El "id" se guarda en cada ficha: no lo cambies. El "name" sí.
const SUBCATS = [
  {id:"entrantes",    name:"Entrantes y tapas"},
  {id:"ensaladas",    name:"Ensaladas"},
  {id:"sopas",        name:"Sopas, cremas y caldos"},
  {id:"arroces",      name:"Arroces"},
  {id:"pasta",        name:"Pasta"},
  {id:"legumbres",    name:"Legumbres"},
  {id:"verduras",     name:"Verduras"},
  {id:"huevos",       name:"Huevos"},
  {id:"pescados",     name:"Pescados y mariscos"},
  {id:"carnes",       name:"Carnes"},
  {id:"aves",         name:"Aves y caza"},
  {id:"salsas",       name:"Salsas y fondos"},
  {id:"guarniciones", name:"Guarniciones"},
  {id:"masas",        name:"Masas y panadería"},
  {id:"postres",      name:"Postres"},
  {id:"otros",        name:"Otras"},
];
const SIN_SUB = "_sin";
const subName = id => (SUBCATS.find(s=>s.id===id)||{}).name || "";

// Los 14 alérgenos de declaración obligatoria (Reglamento UE 1169/2011)
const ALERGENOS = [
  {id:"gluten",name:"Gluten"},{id:"crustaceos",name:"Crustáceos"},{id:"huevos",name:"Huevos"},{id:"pescado",name:"Pescado"},
  {id:"cacahuetes",name:"Cacahuetes"},{id:"soja",name:"Soja"},{id:"lacteos",name:"Lácteos"},{id:"cascara",name:"Frutos de cáscara"},
  {id:"apio",name:"Apio"},{id:"mostaza",name:"Mostaza"},{id:"sesamo",name:"Sésamo"},{id:"sulfitos",name:"Sulfitos"},
  {id:"altramuces",name:"Altramuces"},{id:"moluscos",name:"Moluscos"},
];
const algName = id => (ALERGENOS.find(a=>a.id===id)||{}).name || id;

// Palabras que delatan cada alérgeno en una línea de ingredientes (sin tildes, en minúscula).
const ALG_REGLAS = {
  gluten:{ si:/\b(harinas?|trigo|cebada|centeno|avena|espelta|kamut|pan|panes|pan rallado|picatostes|pasta|espaguetis?|spaghetti|macarrones?|tallarines|fideos?|lasanas?|canelones|cuscus|couscous|semola|bulgur|seitan|cervezas?|galletas?|bizcochos?|soletillas?|hojaldre|masa quebrada|pasta brisa|obleas?|empanadillas?|tortillas? de trigo|brioche|croissants?|noquis|gnocchi|malta|tempura|panko)\b/,
           no:/\b(sin gluten|harina de (arroz|maiz|garbanzos?|almendras?|coco|trigo sarraceno|castana)|maicena|fecula|pasta de (curry|miso|sesamo|aceitunas?|pimiento|ajo|almendras?|avellanas?|pistachos?|cacao|achiote))\b/ },
  crustaceos:{ si:/\b(gambas?|gambones?|langostinos?|carabineros?|cigalas?|bogavantes?|langostas?|cangrejos?|necoras?|buey de mar|centollos?|quisquillas?|camarones?|percebes?|krill)\b/ },
  huevos:{ si:/\b(huevos?|yemas?|claras?|mayonesa|alioli|ali oli|merengue)\b/ },
  pescado:{ si:/\b(pescados?|bacalao|merluza|pescadilla|atun|bonito|salmon|sardinas?|anchoas?|boquerones?|rape|lubina|dorada|rodaballo|caballa|jurel|emperador|pez espada|trucha|lenguado|gallo|mero|corvina|besugo|sargo|congrio|panga|tilapia|abadejo|arenques?|huevas|fumet|salsa de pescado|katsuobushi|dashi|surimi|palitos de cangrejo)\b/ },
  cacahuetes:{ si:/\b(cacahuetes?|mani)\b/ },
  soja:{ si:/\b(soja|soya|tofu|tempeh|miso|edamame|tamari)\b/ },
  lacteos:{ si:/\b(leche|nata|mantequilla|quesos?|yogur|yogures|yogurt|requeson|mascarpone|ricotta|mozzarella|parmesano|burrata|ghee|suero|kefir|cuajada|bechamel|crema agria|creme fraiche|dulce de leche|helado)\b/,
            no:/\b(leche (de )?(coco|almendras?|avena|soja|arroz)|leche vegetal|mantequilla de (cacahuete|mani|almendras?)|queso vegano)\b/ },
  cascara:{ si:/\b(almendras?|avellanas?|nuez|nueces|anacardos?|pistachos?|pecanas?|macadamias?|praline|mazapan|turron|frangipane)\b/, no:/\bnuez moscada\b/ },
  apio:{ si:/\b(apio|apionabo)\b/ },
  mostaza:{ si:/\b(mostaza)\b/ },
  sesamo:{ si:/\b(sesamo|ajonjoli|tahini|tahin|gomasio)\b/ },
  sulfitos:{ si:/\b(vinos?|vinagre|jerez|oporto|cava|vermut|vermu|sidra|mosto|pasas|orejones|brandy|cognac|conac|marsala|madeira|mirin|sake)\b/ },
  altramuces:{ si:/\b(altramuz|altramuces|lupino|chochos)\b/ },
  moluscos:{ si:/\b(mejillones?|almejas?|berberechos?|navajas?|vieiras?|zamburinas?|calamar|calamares|sepia|choco|chocos|pulpo|chipirones?|puntillitas?|chopitos?|ostras?|caracoles?|bigaros?|chirlas?|coquinas?)\b/ },
};
// Productos preparados que esconden alérgenos (salsas, mezclas de especias…)
const ALG_PRODUCTOS = [
  [/\b(teriyaki|salsa de soja|shoyu)\b/, ["soja","gluten"]],
  [/\b(tamari|miso)\b/, ["soja"]],
  [/\b(hoisin)\b/, ["soja","gluten","sesamo"]],
  [/\b(ponzu)\b/, ["soja","gluten","pescado"]],
  [/\b(salsa de ostras)\b/, ["moluscos","soja","gluten"]],
  [/\b(worcestershire|perrins|salsa inglesa)\b/, ["pescado","sulfitos","gluten"]],
  [/\b(shichimi|togarashi|furikake|gomasio|za'?atar|dukkah)\b/, ["sesamo"]],
  [/\b(ensalada de algas|wakame en ensalada|goma wakame|wakame aliñad[ao]|ensalada wakame)\b/, ["sesamo","soja"]],
  [/\b(pesto)\b/, ["lacteos","cascara"]],
  [/\b(nutella|crema de cacao)\b/, ["lacteos","cascara","soja"]],
  [/\b(pan de hamburguesa|pan brioche|pan de molde|brioche)\b/, ["gluten","huevos","lacteos","sesamo"]],
  [/\b(kimchi)\b/, ["pescado","crustaceos"]],
  [/\b(curry rojo|curry verde|pasta de curry)\b/, ["crustaceos","pescado"]],
  [/\b(mayonesa|alioli)\b/, ["huevos","mostaza"]],
];
// Quita las marcas de formato que traen algunas webs: **negrita**, *cursiva*, [texto](enlace)
function sinMarkdown(t){
  return String(t ?? "")
    .replace(/!?\[([^\]]*)\]\([^)]*\)/g, "$1")
    .replace(/\*\*([^*]+)\*\*/g, "$1").replace(/__([^_]+)__/g, "$1")
    .replace(/(^|[\s(¡¿"«])\*([^*\s](?:[^*\n]*?[^*\s])?)\*(?=$|[\s).,;:!?"»])/g, "$1$2")
    .replace(/(^|[\s(¡¿"«])_([^_\s](?:[^_\n]*?[^_\s])?)_(?=$|[\s).,;:!?"»])/g, "$1$2")
    .replace(/\s{2,}/g, " ").trim();
}
const limpiaLinea = l => l.startsWith("## ") ? "## " + sinMarkdown(l.slice(3)) : sinMarkdown(l);

function detectarAlergenos(ingredientes){
  const out = new Set();
  for(const linea of ingredientes){
    if(linea.startsWith("## ")) continue;
    const t = norm(linea);
    for(const [id, r] of Object.entries(ALG_REGLAS)) if(r.si.test(t) && !(r.no && r.no.test(t))) out.add(id);
    for(const [re, ids] of ALG_PRODUCTOS) if(re.test(t)) ids.forEach(a => out.add(a));
  }
  return [...out];
}

// Clasificación automática por tipo de plato. En empate gana el primero de la lista (tipo de plato antes que producto).
const CLASIF = [
  ["postres",5,/\b(postres?|tartas?|bizcochos?|flan|flanes|natillas|helados?|sorbetes?|mousse|galletas?|brownies?|cheesecake|tiramisu|crema catalana|arroz con leche|torrijas?|magdalenas?|muffins?|cupcakes?|cookies?|trufas?|bombones|merengues?|profiteroles?|coulant|panna cotta|pudin|compota|mermelada|confitura|dulces?|reposteria|churros|crepes?|tortitas|gofres|pastel|pasteles|semifrio|bavaresa|cremoso de)\b/],
  ["masas",4,/\b(pan|panes|masa madre|focaccia|chapata|baguette|brioche|bollos?|bolleria|pizzas?|empanadas?|empanadillas?|hojaldre|masa quebrada|panaderia|croissants?)\b/],
  ["salsas",4,/\b(salsas?|fondos?|demi ?glace|vinagretas?|mayonesa|alioli|pesto|bechamel|veloute|holandesa|bearnesa|chimichurri|romesco|mojo|mojos|aderezo|reduccion|fumet|caldo base)\b/],
  ["arroces",4,/\b(arroz|arroces|paella|risotto|fideua)\b/],
  ["pasta",4,/\b(pasta|espaguetis?|spaghetti|macarrones|tallarines|lasanas?|canelones|raviolis?|noquis|gnocchi|tortellini|penne|fettuccine|tagliatelle|linguine)\b/],
  ["legumbres",4,/\b(legumbres?|lentejas|garbanzos|alubias|judiones|fabada|cocido|potaje|hummus|humus|frijoles|pochas)\b/],
  ["sopas",4,/\b(sopas?|cremas? de|crema fria|pures? de|caldos?|consome|gazpacho|salmorejo|ajoblanco|vichyssoise|minestrone|ramen|porra)\b/],
  ["ensaladas",4,/\b(ensaladas?|ensaladilla|poke|tabule)\b/],
  ["entrantes",3,/\b(entrantes?|aperitivos?|tapas?|pinchos?|croquetas?|canapes?|montaditos?|brochetas?|nachos|carpaccio|tartar|pate|terrina|tostas?|dip)\b/],
  ["guarniciones",3,/\b(guarnicion|guarniciones|acompanamiento|pure de patata|patatas fritas|patatas panaderas|patatas asadas)\b/],
  ["huevos",3,/\b(tortillas?|huevos?|revueltos?|frittata|quiche|shakshuka)\b/],
  ["pescados",3,/\b(pescados?|marisco|mariscos|bacalao|merluza|atun|bonito|salmon|sardinas|boquerones|rape|lubina|dorada|rodaballo|gambas|langostinos|pulpo|calamares|sepia|mejillones|almejas|vieiras|chipirones|cigalas|bogavante|txangurro|ceviche)\b/],
  ["aves",3,/\b(pollo|pavo|pato|codorniz|codornices|perdiz|perdices|faisan|pintada|picanton|magret|caza|conejo|liebre|jabali|ciervo|venado|corzo)\b/],
  ["carnes",3,/\b(carnes?|ternera|vaca|buey|cerdo|cordero|cabrito|cochinillo|secreto|presa|pluma|solomillo|entrecot|chuleton|costillas?|albondigas|hamburguesas?|carrilleras?|rabo de toro|estofado|lomo|callos|guiso de carne)\b/],
  ["verduras",3,/\b(verduras?|hortalizas|pisto|berenjenas?|calabacin|calabacines|alcachofas|setas|champinones|esparragos|espinacas|acelgas|brocoli|coliflor|menestra|pimientos rellenos|vegano|vegetariano)\b/],
];
function clasificar(rec){
  const fuentes = [[rec.titulo||"",3],[(rec.categoriaWeb||[]).join(" , "),4],[(rec.etiquetas||[]).join(" , "),1]];
  let mejor = null, max = 0;
  for(const [id, peso, re] of CLASIF){
    let p = 0;
    for(const [txt, f] of fuentes) if(re.test(norm(txt))) p += peso*f;
    if(p > max){ max = p; mejor = id; }
  }
  if(mejor) return mejor;
  // Si el título no dice nada, mirar el producto principal en los ingredientes
  const ing = norm((rec.ingredientes||[]).join(" \n "));
  for(const id of ["pescados","aves","carnes","legumbres","verduras"]){
    const re = CLASIF.find(c=>c[0]===id)[2];
    if(re.test(ing)) return id;
  }
  return "otros";
}

/* ==================== RECETAS: interpretar texto pegado ==================== */
function parsearTexto(texto, tituloPagina=""){
  const lineas = String(texto||"").split(/\r?\n/).map(s=>s.replace(/[ \t ]+/g," ").trim()).filter(Boolean);
  const N = lineas.map(norm);
  const RE_ING = /^(los )?ingredientes?\b|^ingredients?\b/;
  const RE_PAS = /^(elaboracion|preparacion|modo de (preparacion|elaboracion|hacerlo)|instrucciones|pasos|procedimiento|metodo|como (se )?(hace|prepara)|directions|instructions|method|steps)\b/;
  const RE_FIN = /^(notas?|consejos?|trucos?|sugerencias?|comentarios?|valoraci|te puede interesar|tambien te puede|recetas relacionadas|otras recetas|comparte|compartir|informacion nutricional|valores nutricionales|nutricion|notes|tips|deja un comentario|suscri)/;
  const encabezado = (n, re) => re.test(n) && n.length < 70;

  let iIng = N.findIndex(n => encabezado(n, RE_ING));
  let iPas = N.findIndex((n,i) => i > iIng && encabezado(n, RE_PAS));
  const fin = desde => { const k = N.findIndex((n,i) => i > desde && RE_FIN.test(n) && n.length < 60); return k < 0 ? lineas.length : k; };

  let ingredientes = [], pasos = [];
  const esCantidad = l => /^([\d½¼¾⅓⅔]|un[ao]?s?\b|medi[oa]\b|una pizca|pizca|sal\b|pimienta\b|aceite\b|chorro|un chorrito|c\/?s\b|al gusto)/i.test(norm(l));
  if(iIng >= 0){
    const hasta = iPas > iIng ? iPas : fin(iIng);
    ingredientes = lineas.slice(iIng+1, hasta);
    // Sin encabezado de pasos: los ingredientes acaban donde dejan de parecer ingredientes
    if(iPas < 0){
      const esPaso = l => !esCantidad(l) && (l.length >= 90 || (/\.$/.test(l) && l.split(" ").length > 5));
      let k = 0;
      while(k < ingredientes.length && !esPaso(ingredientes[k])) k++;
      pasos = ingredientes.slice(k); ingredientes = ingredientes.slice(0, k);
    }
  }else{
    // Sin encabezados: el bloque más largo de líneas con cantidad son los ingredientes
    let best = [0,0];
    for(let i=0;i<lineas.length;i++){
      let j=i; while(j<lineas.length && esCantidad(lineas[j]) && lineas[j].length<90) j++;
      if(j-i > best[1]-best[0]) best=[i,j];
      if(j>i) i=j-1;
    }
    if(best[1]-best[0] >= 3){ iIng = best[0]-1; ingredientes = lineas.slice(best[0], best[1]); iPas = best[1]-1; }
  }
  if(iPas >= 0 && !pasos.length) pasos = lineas.slice(iPas+1, fin(iPas));

  const parte = l => /^(para (el|la|los|las)\b|[^.]{2,40}:$)/i.test(l) && l.length < 50;
  const limpiaIng = l => parte(l) ? "## " + l.replace(/:$/,"") : l.replace(/^[-•·*▪◦–]\s*/,"");
  const limpiaPaso = l => parte(l) ? "## " + l.replace(/:$/,"") : l.replace(/^(paso\s*\d+\s*[:.)-]?|\d{1,2}\s*[.)º-]\s*)/i,"").trim();
  ingredientes = ingredientes.map(limpiaIng).filter(l => l && !/^(imprimir|guardar|print|\d+\s*$)/i.test(norm(l)));
  pasos = pasos.map(limpiaPaso).filter(l => l && l.length > 2);

  const todo = lineas.join("\n");
  const rac = (todo.match(/(\d+)\s*(raciones|personas|comensales|porciones|unidades|servings)/i) || [])[0] || "";
  const tiempo = re => ((todo.match(re) || [])[2] || "").trim();
  const T = "[:\\s]*((?:\\d+\\s*(?:h|horas?|hrs?)\\.?\\s*)?(?:\\d+\\s*(?:min|minutos)\\.?)?)";
  let titulo = String(tituloPagina||"").split(/\s+[|·–—-]\s+/)[0].trim();
  if(!titulo && iIng > 0 && lineas[0].length < 90) titulo = lineas[0];
  return {
    titulo, descripcion:"", raciones: rac,
    tiempoPrep: tiempo(new RegExp("(tiempo de preparaci[oó]n|preparaci[oó]n)"+T,"i")),
    tiempoCoc:  tiempo(new RegExp("(tiempo de cocci[oó]n|cocci[oó]n)"+T,"i")),
    tiempoTotal:tiempo(new RegExp("(tiempo total|total)"+T,"i")),
    ingredientes: ingredientes.slice(0,120), pasos: pasos.slice(0,80),
  };
}

/* ==================== RECETAS: escalar raciones ==================== */
const racionesBase = r => { const n = parseFloat(String(r.racionesNum || (String(r.raciones||"").match(/\d+([.,]\d+)?/)||[])[0] || "").replace(",",".")); return n > 0 ? n : null; };

/* ==================== RECETAS: lector (worker) ==================== */
let LECTOR_IA = null;
let LECTOR_LIMITE_IA = 0;   // límite diario que anuncia el Worker en /estado (0 = sin anunciar)
async function llamarLector(ruta, body){
  if(!navigator.onLine) throw new AvisoUsuario("Sin conexión no se pueden leer páginas. Usa «Pegando el texto» o espera a tener red.");
  const base = await baseLector();
  if(!base) throw new AvisoUsuario("Desde esta red no se llega al lector. Prueba con otra conexión (datos móviles o otra wifi).");
  const token = await auth.currentUser.getIdToken();
  const pedir = () => fetch(base + ruta, { method:"POST", headers:{ "Content-Type":"application/json", Authorization:`Bearer ${token}` }, body: JSON.stringify(body) });
  let res;
  try{ res = await pedir(); }
  catch(_){
    // La conexión se cortó a mitad: se reintenta una vez en la MISMA base
    // (cambiar de lector aquí podría gastar dos lecturas de IA).
    if(!(await lectorAlcanzable(base)))
      throw new AvisoUsuario("Desde esta red no se llega al lector. Prueba con otra conexión (datos móviles o otra wifi).");
    try{ res = await pedir(); }
    catch(_){ throw new AvisoUsuario("Se cortó la conexión mientras el lector trabajaba. Vuelve a intentarlo con mejor cobertura."); }
  }
  const data = await res.json().catch(()=>({}));
  if(!res.ok) throw new AvisoUsuario(data.error || `El lector ha fallado (error ${res.status}).`);
  return data;
}
// Base del lector que responde ahora: la principal (Firebase) y, solo si su
// /estado no contesta antes de enviar nada, la reserva (Worker). Se recuerda
// unos minutos para no preguntar en cada lectura.
let LECTOR_BASE = "", LECTOR_BASE_HASTA = 0;
async function baseLector(){
  if(LECTOR_BASE && Date.now() < LECTOR_BASE_HASTA) return LECTOR_BASE;
  const principal = lectorUrl();
  let base = "";
  if(await lectorAlcanzable(principal)) base = principal;
  else if(principal === LECTOR_DEFECTO && await lectorAlcanzable(LECTOR_RESERVA)) base = LECTOR_RESERVA;
  LECTOR_BASE = base; LECTOR_BASE_HASTA = Date.now() + 5 * 60 * 1000;
  return base;
}
async function lectorAlcanzable(base){
  const ac = new AbortController(), t = setTimeout(() => ac.abort(), 10000);
  try{ const r = await fetch(base + "/estado", { signal: ac.signal, cache: "no-store" }); return r.ok; }
  catch(_){ return false; }
  finally{ clearTimeout(t); }
}
async function comprobarLector(){
  LECTOR_IA = null;
  const base = navigator.onLine ? await baseLector() : "";
  if(base){
    try{ const r = await fetch(base + "/estado"); const j = await r.json(); LECTOR_IA = !!j.ia; LECTOR_LIMITE_IA = +j.limiteIa || 0; renderHoy(); }catch(_){ LECTOR_IA = null; }
  }
  syncIaBox();
}
function syncIaBox(){
  $("iaBox").classList.toggle("hidden", !LECTOR_IA);
  if(LECTOR_IA) $("i-ia").checked = IMP.modo === "texto";
}

/* ==================== RECETAS: importador ==================== */
const IMP = { modo:"url", editId:null, fuente:{}, alg:new Set(), detectados:new Set(), dupAviso:"" };

function impEstado(tipo, msg){
  const el = $("impStatus");
  el.className = "istatus" + (msg ? ` show ${tipo}` : "");
  el.textContent = msg || "";
}
function impAviso(tipo, msg){
  const el = $("impAviso");
  el.className = "istatus" + (msg ? ` show ${tipo}` : "");
  el.textContent = msg || "";
}
function impPaso(n){
  $("impPaso1").classList.toggle("hidden", n!==1);
  $("impPaso2").classList.toggle("hidden", n!==2);
  $("impGuardar").classList.toggle("hidden", n!==2);
  $("impAtras").textContent = (n===2 && !IMP.editId) ? "Volver" : "Cancelar";
  $("impOverlay").querySelector(".modal").scrollTop = 0;
}
function impModo(m){
  IMP.modo = m;
  document.querySelectorAll("#impPaso1 .itab").forEach(b => b.classList.toggle("active", b.dataset.modo===m));
  $("impUrlBox").classList.toggle("hidden", m!=="url");
  $("impTxtBox").classList.toggle("hidden", m!=="texto");
  impEstado("", "");
  syncIaBox();
  setTimeout(()=>$(m==="url"?"i-url":"i-txt").focus(), 30);
}

function openImport(editId=null, prefill=null){
  IMP.editId = editId; IMP.fuente = {}; IMP.alg = new Set(); IMP.detectados = new Set();
  $("r-sub").innerHTML = SUBCATS.map(s=>`<option value="${s.id}">${escapeHtml(s.name)}</option>`).join("");
  $("r-centro").innerHTML = [...CENTROS.map(c=>`<option value="${c.id}">${escapeHtml(c.name)}</option>`), `<option value="${AMBOS}">Ambos centros</option>`].join("");
  impEstado("", ""); impAviso("", "");
  $("i-lector").value = lectorUrl();   // la efectiva: la guardada workers.dev ya sale sustituida
  $("impAjustesBox").classList.add("hidden");
  if(editId && prefill){
    const d = DOCS.find(x=>x.id===editId); if(!d) return;
    $("impTitle").textContent = "Pasar a ficha de receta";
    rellenarRevision(prefill.rec, prefill.extra);
    impPaso(2);
    impAviso(prefill.tipo || "warn", prefill.aviso || "");
  }else if(editId){
    const d = DOCS.find(x=>x.id===editId); if(!d) return;
    $("impTitle").textContent = "Editar receta";
    const r = d.receta || {};
    rellenarRevision({
      titulo:d.title, descripcion:d.desc, etiquetas:d.tags, raciones:r.raciones, tiempoPrep:r.tiempoPrep, tiempoCoc:r.tiempoCoc,
      tiempoTotal:r.tiempoTotal, ingredientes:r.ingredientes, pasos:r.pasos, imagen:r.imagen,
      url:(r.fuente||{}).url, sitio:(r.fuente||{}).sitio, autor:(r.fuente||{}).autor,
    }, { sub:d.sub || clasificar({titulo:d.title, ingredientes:r.ingredientes}), centro:centroDe(d), alergenos:r.alergenos||[] });
    impPaso(2);
  }else{
    $("impTitle").textContent = "Importar receta";
    $("i-url").value = ""; $("i-txt").value = "";
    impPaso(1); impModo("url");
    comprobarLector();
  }
  show("impOverlay");
}

function rellenarRevision(rec, extra={}){
  const ing = (rec.ingredientes||[]).map(String).map(limpiaLinea).filter(Boolean);
  const pasos = (rec.pasos||[]).map(String).map(limpiaLinea).filter(Boolean);
  $("r-title").value = sinMarkdown(rec.titulo||"").slice(0,200);
  $("r-sub").value = extra.sub || rec.categoria || clasificar(rec);
  $("r-centro").value = extra.centro || (activeCentro!=="todos" ? activeCentro : AMBOS);
  $("r-rac").value = rec.raciones || "";
  $("r-prep").value = rec.tiempoPrep || ""; $("r-coc").value = rec.tiempoCoc || ""; $("r-total").value = rec.tiempoTotal || "";
  $("r-ing").value = ing.join("\n");
  $("r-pasos").value = pasos.join("\n");
  $("r-tags").value = [...new Set((rec.etiquetas||[]).map(t=>String(t).trim()).filter(Boolean))].slice(0,8).join(", ");
  $("r-desc").value = sinMarkdown(rec.descripcion || "");
  $("r-img").value = rec.imagen || "";
  $("r-url").value = rec.url || "";
  IMP.fuente = { sitio: rec.sitio || "", autor: rec.autor || "" };

  IMP.detectados = new Set(detectarAlergenos(ing));
  IMP.alg = extra.alergenos ? new Set(extra.alergenos) : new Set([...(rec.alergenos||[]), ...IMP.detectados]);
  pintarAlergenos();
  pintarFuente();
}
function pintarAlergenos(){
  const el = $("r-alg");
  el.innerHTML = ALERGENOS.map(a => `<label class="${IMP.alg.has(a.id)?"on":""}"><input type="checkbox" value="${a.id}" ${IMP.alg.has(a.id)?"checked":""}>${a.name}</label>`).join("");
  el.querySelectorAll("input").forEach(i => i.addEventListener("change", () => {
    i.checked ? IMP.alg.add(i.value) : IMP.alg.delete(i.value);
    i.parentElement.classList.toggle("on", i.checked);
  }));
}
function pintarFuente(){
  const url = $("r-url").value.trim(), img = $("r-img").value.trim();
  const box = $("impFuente");
  if(!url && !img){ box.classList.add("hidden"); return; }
  box.classList.remove("hidden");
  const im = $("impImg");
  im.classList.toggle("hidden", !img);
  if(img){ im.onerror = () => im.classList.add("hidden"); im.src = img; }
  let host = ""; try{ host = new URL(url).hostname.replace(/^www\./,""); }catch(_){}
  $("impSitio").textContent = IMP.fuente.sitio || host || "Receta";
  const a = $("impLink");
  a.textContent = url; a.href = url || "#"; a.classList.toggle("hidden", !url);
}
// Al cambiar los ingredientes, marca los alérgenos nuevos que aparezcan (sin desmarcar lo que hayas tocado tú)
function reDetectar(){
  const ahora = new Set(detectarAlergenos(lineasDe("r-ing")));
  let cambia = false;
  for(const a of ahora) if(!IMP.detectados.has(a) && !IMP.alg.has(a)){ IMP.alg.add(a); cambia = true; }
  IMP.detectados = ahora;
  if(cambia) pintarAlergenos();
}
function lineasDe(id){
  return $(id).value.split(/\r?\n/).map(s=>s.trim()).filter(Boolean)
    .map(s => /^#+\s*/.test(s) ? "## " + s.replace(/^#+\s*/,"") : s);
}

// Los títulos de las webs vienen pensados para Google: «Receta de X, para emocionarte en cada bocado | Web»
function tituloLimpio(t){
  let x = sinMarkdown(t).split(/\s+[|·–—]\s+|\s+-\s+(?=[A-ZÁÉÍÓÚ][^-]*$)/)[0].trim();
  x = x.replace(/^(la\s+)?(mejor\s+)?receta\s+(f[aá]cil\s+|casera\s+|tradicional\s+|original\s+)?(de|del)\s+/i, m => /del\s+$/i.test(m) ? "" : "");
  x = x.replace(/^c[oó]mo (hacer|preparar|cocinar)\s+(un[ao]?s?\s+|el\s+|la\s+|los\s+|las\s+)?/i, "")
       .replace(/[:,]\s+(la|una|nuestra|mi)?\s*receta\b.*$/i, "");
  const corto = x.replace(/[,:;.]?\s+(para|que|con la que|con el que|ideal para|perfect[ao]s? para|y sorprende|¡).*$/i, "").trim();
  if(corto.length >= 12) x = corto;
  x = x.replace(/[.!¡]+$/,"").trim();
  return x ? x[0].toUpperCase() + x.slice(1) : t;
}
function mostrarRevision(rec, aviso=""){
  if(rec.titulo) rec.titulo = tituloLimpio(rec.titulo);
  rellenarRevision(rec);
  const url = (rec.url||"").trim();
  const dup = url && DOCS.find(d => d.receta && d.receta.fuente && d.receta.fuente.url === url);
  if(dup) impAviso("warn", `Ya tienes esta receta guardada como «${dup.title}». Si la guardas otra vez tendrás dos fichas.`);
  else if(aviso) impAviso("warn", aviso);
  else impAviso("", "");
  impPaso(2);
}

async function leerEnlace(){
  let url = $("i-url").value.trim();
  if(!url){ $("i-url").focus(); return; }
  if(!/^https?:\/\//i.test(url)) url = "https://" + url;
  const btn = $("impLeer");
  if(btn.disabled) return;
  btn.disabled = true; btn.textContent = "Leyendo…";
  impEstado("info", "Leyendo la receta…");
  try{
    const r = await llamarLector("/extraer", { url, ia: $("i-ia").checked ? "siempre" : "auto" });
    let rec = r.receta, aviso = r.aviso || "";
    if(!rec){
      const m = r.meta || {};
      rec = parsearTexto(r.texto || "", m.titulo || "");
      Object.assign(rec, { imagen:m.imagen||"", sitio:m.sitio||"", url:m.url||url, descripcion:m.descripcion||"" });
      if(!rec.ingredientes.length){
        impEstado("err", "No se ha encontrado la receta en esa página. Copia su texto y usa «Pegando el texto».");
        return;
      }
      aviso = "Esta web no trae los datos de la receta ordenados y se ha leído el texto de la página. Repasa bien ingredientes y pasos.";
    }
    impEstado("", "");
    mostrarRevision(rec, aviso);
  }catch(e){
    impEstado("err", e instanceof AvisoUsuario ? e.message : "No se pudo leer la receta. Inténtalo de nuevo.");
  }finally{
    btn.disabled = false; btn.textContent = "Leer";
  }
}

async function interpretarTexto(){
  const t = $("i-txt").value.trim();
  if(t.length < 20){ $("i-txt").focus(); impEstado("err", "Pega el texto completo de la receta."); return; }
  const btn = $("impInterpretar");
  btn.disabled = true;
  try{
    if(LECTOR_IA && $("i-ia").checked){
      btn.textContent = "Interpretando con IA…"; impEstado("info", "La IA está ordenando la receta…");
      try{
        const r = await llamarLector("/texto", { texto:t });
        impEstado("", "");
        mostrarRevision(r.receta, "Interpretada con IA. Repásala antes de guardarla.");
        return;
      }catch(e){
        impEstado("warn", (e instanceof AvisoUsuario ? e.message : "La IA no ha podido.") + " Se interpreta sin IA.");
      }
    }
    const rec = parsearTexto(t);
    if(!rec.ingredientes.length && !rec.pasos.length){
      impEstado("err", "No he sabido separar ingredientes y pasos. Comprueba que el texto incluye las palabras «Ingredientes» y «Elaboración» (o «Preparación»).");
      return;
    }
    impEstado("", "");
    mostrarRevision(rec, rec.ingredientes.length ? "" : "No se han distinguido los ingredientes. Revísalo antes de guardar.");
  }finally{
    btn.disabled = false; btn.textContent = "Interpretar";
  }
}

async function guardarReceta(){
  const title = $("r-title").value.trim();
  if(!title){ $("r-title").focus(); impAviso("err", "Ponle un título a la receta."); return; }
  const ingredientes = lineasDe("r-ing"), pasos = lineasDe("r-pasos");
  if(!ingredientes.length && !pasos.length){ $("r-ing").focus(); impAviso("err", "La receta no tiene ingredientes ni pasos."); return; }
  const btn = $("impGuardar");
  btn.disabled = true; btn.textContent = "Guardando…";

  const raciones = $("r-rac").value.trim();
  const base = racionesBase({ raciones });
  const fuenteUrl = $("r-url").value.trim();
  const receta = {
    raciones, racionesNum: base,
    tiempoPrep: $("r-prep").value.trim(), tiempoCoc: $("r-coc").value.trim(), tiempoTotal: $("r-total").value.trim(),
    ingredientes, pasos,
    alergenos: ALERGENOS.map(a=>a.id).filter(id => IMP.alg.has(id)),
    imagen: $("r-img").value.trim(),
    fuente: { url: fuenteUrl, sitio: IMP.fuente.sitio || "", autor: IMP.fuente.autor || "" },
  };
  if(fuenteUrl && !receta.fuente.sitio){ try{ receta.fuente.sitio = new URL(fuenteUrl).hostname.replace(/^www\./,""); }catch(_){} }
  const data = {
    title, cat:"recetas", sub: $("r-sub").value, centro: $("r-centro").value,
    tags: $("r-tags").value.split(",").map(t=>t.trim()).filter(Boolean),
    desc: $("r-desc").value.trim(),
    receta,
  };
  const old = IMP.editId ? DOCS.find(x=>x.id===IMP.editId) : null;
  try{
    let write;
    if(old){ Object.assign(data, selloEdicion()); write = updateDoc(doc(db, COL, old.id), data); }
    else   { Object.assign(data, selloCreacion()); write = addDoc(collection(db, COL), data); }
    write.catch(()=>{});
    const res = await Promise.race([ write.then(()=>"ok"), sleep(8000).then(()=>"cola") ]);
    closeOverlay("impOverlay");
    if(!old){ activeCat = "recetas"; activeSub = data.sub; query_ = ""; $("search").value = ""; }
    render();
    toast(res === "cola" ? "Guardada en el dispositivo. Se sincronizará al volver la conexión."
                         : (old ? "Receta actualizada" : `Receta guardada en ${subName(data.sub)}`));
  }catch(e){
    alert("No se pudo guardar. Revisa tu conexión e inténtalo de nuevo.");
  }finally{
    btn.disabled = false; btn.textContent = "Guardar receta";
  }
}

/* ==================== RECETAS: pasar un PDF antiguo a ficha ==================== */
// Alérgenos escritos como etiquetas en fichas antiguas («Leche y lácteos», «Dióxido de azufre y sulfitos»…)
const ALG_ETIQUETA = [
  ["gluten",/gluten|trigo/],["crustaceos",/crustaceo/],["huevos",/huevo/],["pescado",/^pescados?$|pescado/],
  ["cacahuetes",/cacahuete|mani\b/],["soja",/soja/],["lacteos",/lacteo|leche/],["cascara",/cascara|frutos secos/],
  ["apio",/apio/],["mostaza",/mostaza/],["sesamo",/sesamo/],["sulfitos",/sulfito|azufre/],
  ["altramuces",/altramu/],["moluscos",/molusco/],
];
function separarEtiquetas(tags){
  const alg = new Set(), resto = [];
  for(const t of tags||[]){
    const n = norm(t);
    const hit = ALG_ETIQUETA.filter(([,re]) => re.test(n));
    if(hit.length) hit.forEach(([id]) => alg.add(id)); else resto.push(t);
  }
  return { alg:[...alg], resto };
}
async function textoDelPdf(d){
  let pdf = VS && VS.docId === d.id && VS.pdf;
  if(!pdf){
    const lib = await ensurePdfjs();
    const url = (VS && VS.docId === d.id && VS.url) || await getDownloadURL(storageRef(storage, d.filePath));
    pdf = await lib.getDocument({ url }).promise;
  }
  let out = "";
  for(let i = 1; i <= Math.min(pdf.numPages, 8); i++){
    const page = await pdf.getPage(i);
    const tc = await page.getTextContent();
    let lastY = null;
    for(const it of tc.items){
      if(!("str" in it)) continue;
      const y = it.transform[5];
      if(lastY !== null && Math.abs(y - lastY) > 2 && !out.endsWith("\n")) out += "\n";
      out += it.str;
      if(it.hasEOL) out += "\n";
      lastY = y;
    }
    out += "\n";
  }
  return out.replace(/[ \t]+\n/g, "\n").replace(/\n{3,}/g, "\n\n").trim();
}
async function convertirPdf(d, btn){
  const txtBtn = btn ? btn.innerHTML : "";
  if(btn){ btn.disabled = true; btn.textContent = "Leyendo el PDF…"; }
  try{
    const texto = await textoDelPdf(d);
    if(texto.replace(/\s/g,"").length < 40){
      alert("Este PDF es una foto o un escaneo y no tiene texto que se pueda leer. Puedes usar «Importar receta → Pegando el texto» escribiendo la receta a mano.");
      return;
    }
    let rec = null, aviso = "Leída del PDF. Repasa ingredientes y pasos antes de guardar: el PDF se queda adjunto a la ficha.", tipo = "warn";
    if(LECTOR_IA === null) await comprobarLector();
    if(LECTOR_IA){
      try{ rec = (await llamarLector("/texto", { texto })).receta; aviso = "Ordenada con IA a partir del PDF. Repásala antes de guardar: el PDF se queda adjunto."; }
      catch(_){ rec = null; }
    }
    if(!rec) rec = parsearTexto(texto, d.title);
    if(!rec.ingredientes.length && !rec.pasos.length){
      // No se distinguen apartados: todo el texto va a elaboración para repartirlo a mano
      rec.pasos = texto.split("\n").map(s=>s.trim()).filter(Boolean);
      aviso = "No se han distinguido ingredientes y pasos. Está todo el texto en «Elaboración»: mueve los ingredientes a su recuadro.";
    }
    const { alg, resto } = separarEtiquetas(d.tags);
    rec.titulo = d.title;
    rec.descripcion = d.desc || rec.descripcion || "";
    rec.etiquetas = [...new Set([...resto, ...(rec.etiquetas||[])])];
    const detectados = detectarAlergenos(rec.ingredientes || []);
    closeOverlay("viewOverlay");
    openImport(d.id, {
      rec,
      extra:{ sub: d.sub || rec.categoria || clasificar({ ...rec, titulo:d.title }), centro: centroDe(d),
              alergenos: [...new Set([...alg, ...(rec.alergenos||[]), ...detectados])] },
      aviso, tipo,
    });
  }catch(e){
    alert(e instanceof AvisoUsuario ? e.message : "No se pudo leer el PDF. Revisa la conexión e inténtalo de nuevo.");
  }finally{
    if(btn && btn.isConnected){ btn.disabled = false; btn.innerHTML = txtBtn; }
  }
}

/* ==================== RECETAS: ficha (visor) e impresión ==================== */
function ingHtml(r, f){
  return (r.ingredientes||[]).map(limpiaLinea).map(l => {
    if(l.startsWith("## ")) return `<li class="sub">${escapeHtml(l.slice(3))}</li>`;
    const [q, resto] = partirCantidad(l, f);
    return `<li>${q ? `<span class="q">${escapeHtml(q)}</span>` : ""}${escapeHtml(resto)}</li>`;
  }).join("");
}
function recetaHtml(d){
  const r = d.receta || {};
  const base = racionesBase(r);
  const rm = (lbl, val, cls="") => val ? `<div class="rm ${cls}"><div class="lbl">${lbl}</div><div class="val">${val}</div></div>` : "";
  const raciones = base
    ? rm("Raciones", `<button type="button" data-esc="-1" aria-label="Menos">−</button><input id="escN" type="number" min="1" step="1" value="${base}" aria-label="Raciones"><button type="button" data-esc="1" aria-label="Más">+</button>`, "esc")
    : rm("Raciones", escapeHtml(r.raciones||""));
  const alg = (r.alergenos||[]).length
    ? `<b>Alérgenos</b>${r.alergenos.map(a=>`<span class="a">${escapeHtml(algName(a))}</span>`).join("")}`
    : `<b>Alérgenos</b> Ninguno marcado`;
  const pasos = (r.pasos||[]).map(limpiaLinea).map(l => l.startsWith("## ") ? `<li class="sub">${escapeHtml(l.slice(3))}</li>` : `<li>${escapeHtml(l)}</li>`).join("");
  const f = r.fuente || {};
  const fuente = f.url ? `<div class="rsrc">Fuente: <a href="${escapeHtml(f.url)}" target="_blank" rel="noopener">${escapeHtml(f.sitio || f.url)}</a>${f.autor?` · ${escapeHtml(f.autor)}`:""}</div>` : "";
  return `
    ${r.imagen ? `<img class="rec-hero" src="${escapeHtml(r.imagen)}" alt="" referrerpolicy="no-referrer" loading="lazy">` : ""}
    <div class="rec">
      <div class="rmeta">
        ${rm("Tipo", escapeHtml(subName(d.sub) || "Sin clasificar"))}
        ${raciones}
        ${rm("Preparación", escapeHtml(r.tiempoPrep||""))}
        ${rm("Cocción", escapeHtml(r.tiempoCoc||""))}
        ${rm("Total", escapeHtml(r.tiempoTotal||""))}
        ${activeCentro==="todos" ? rm("Centro", escapeHtml(centroName(centroDe(d)))) : ""}
      </div>
      <div class="ralg">${alg}</div>
      <div class="rcols">
        <section class="rsec"><h4>Ingredientes</h4><ul class="ring" id="recIng">${ingHtml(r, 1)}</ul></section>
        <section class="rsec"><h4>Elaboración</h4><ol class="rsteps">${pasos || "<li>—</li>"}</ol></section>
      </div>
      ${d.desc ? `<div class="rnotes">${escapeHtml(d.desc)}</div>` : ""}
      ${fuente}
    </div>`;
}
// Escalado y lista de la compra marcable dentro del visor
function activarReceta(d, content){
  const r = d.receta || {};
  const base = racionesBase(r);
  const hero = content.querySelector(".rec-hero");
  if(hero) hero.addEventListener("error", () => hero.remove());
  const lista = content.querySelector("#recIng");
  const marcar = () => lista.querySelectorAll("li:not(.sub)").forEach(li => li.addEventListener("click", () => li.classList.toggle("done")));
  marcar();
  if(!base) return;
  const inp = content.querySelector("#escN");
  const aplicar = () => {
    let n = parseFloat(String(inp.value).replace(",", "."));
    if(!(n > 0)) return;
    VS.factor = n / base;
    lista.innerHTML = ingHtml(r, VS.factor);
    inp.closest(".rm").classList.toggle("escalado", VS.factor !== 1);
    marcar();
  };
  inp.addEventListener("input", aplicar);
  content.querySelectorAll("[data-esc]").forEach(b => b.addEventListener("click", () => {
    inp.value = Math.max(1, Math.round((parseFloat(inp.value)||base) + +b.dataset.esc)); aplicar();
  }));
}
function printReceta(id, f=1){
  const d = DOCS.find(x=>x.id===id); if(!d) return;
  const r = d.receta || {};
  const base = racionesBase(r);
  const rac = base && f !== 1 ? `${fmtNum(base*f)} raciones (escalada desde ${escapeHtml(r.raciones)})` : escapeHtml(r.raciones||"");
  const meta = [
    subName(d.sub) ? `<b>Tipo:</b> ${escapeHtml(subName(d.sub))}` : "",
    rac ? `<b>Raciones:</b> ${rac}` : "",
    r.tiempoPrep ? `<b>Preparación:</b> ${escapeHtml(r.tiempoPrep)}` : "",
    r.tiempoCoc ? `<b>Cocción:</b> ${escapeHtml(r.tiempoCoc)}` : "",
    r.tiempoTotal ? `<b>Total:</b> ${escapeHtml(r.tiempoTotal)}` : "",
  ].filter(Boolean).join(" &nbsp;·&nbsp; ");
  const ing = (r.ingredientes||[]).map(limpiaLinea).map(l => {
    if(l.startsWith("## ")) return `<div class="pr-sub">${escapeHtml(l.slice(3))}</div>`;
    const [q, resto] = partirCantidad(l, f);
    return `<div>${q ? `<b>${escapeHtml(q)}</b>` : ""}${escapeHtml(resto)}</div>`;
  }).join("");
  let n = 0;
  const pasos = (r.pasos||[]).map(limpiaLinea).map(l => l.startsWith("## ")
    ? `<div class="pr-sub">${escapeHtml(l.slice(3))}</div>`
    : `<div class="pr-step"><b>${++n}.</b><span>${escapeHtml(l)}</span></div>`).join("");
  const alg = (r.alergenos||[]).length ? r.alergenos.map(algName).join(", ") : "ninguno marcado";
  const fu = r.fuente || {};
  $("printArea").innerHTML = printHeadHtml("Recetas") +
    `<div class="pr-title">${escapeHtml(d.title)}</div>
     <div class="pr-meta">${meta}</div>
     <div class="pr-alg"><b>Alérgenos:</b> ${escapeHtml(alg)}</div>
     <div class="pr-cols">
       <div class="pr-ing"><div class="pr-h">Ingredientes</div>${ing}</div>
       <div><div class="pr-h">Elaboración</div>${pasos}</div>
     </div>
     ${d.desc ? `<div class="pr-notes"><b>Notas:</b> ${escapeHtml(d.desc)}</div>` : ""}
     ${fu.url ? `<div class="pr-src">Fuente: ${escapeHtml(fu.sitio||"")} · ${escapeHtml(fu.url)}</div>` : ""}` + PFOOT;
  imprimir();
}

/* ==================== OVERLAYS ==================== */
function show(id){ $(id).classList.add("show"); }
/* ==================== EVENTOS Y PRODUCCIÓN ====================
   Colección "eventos": un documento por servicio (fecha, hora, centro, cliente, pax, platos…).
   Ventana semanal con el resumen de platos y el planning para imprimir (una hoja por día + resumen). */
const SECS = [
  {id:"coctel",    n:"Cóctel",             g:"Cóctel"},
  {id:"entrantes", n:"Entrantes",          g:"Entrantes"},
  {id:"primero",   n:"Primer plato",       g:"Primeros"},
  {id:"principal", n:"Principal",          g:"Principales"},
  {id:"eleccion",  n:"Principal a elegir", g:"Principales"},
  {id:"postre",    n:"Postre",             g:"Postres"},
  {id:"infantil",  n:"Menú infantil",      g:"Menú infantil"},
  {id:"otros",     n:"Otros",              g:"Otros"},
];
const GRUPOS = ["Cóctel","Entrantes","Primeros","Principales","Postres","Menú infantil","Otros"];
const secById = id => SECS.find(s => s.id === id) || SECS[SECS.length-1];
const DSEM = ["Lunes","Martes","Miércoles","Jueves","Viernes","Sábado","Domingo"];

const isoDe = d => `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,"0")}-${String(d.getDate()).padStart(2,"0")}`;
const fechaDe = iso => { const [y,m,d] = String(iso).split("-").map(Number); return new Date(y, (m||1)-1, d||1); };
const lunesDe = d => { const x = new Date(d.getFullYear(), d.getMonth(), d.getDate()); x.setDate(x.getDate() - (x.getDay()+6)%7); return x; };
const sumaDias = (d, n) => { const x = new Date(d); x.setDate(x.getDate()+n); return x; };
const evDia = iso => { const f = fechaDe(iso); return `${DSEM[(f.getDay()+6)%7]} ${f.getDate()}`; };
const evDiaLargo = iso => { const f = fechaDe(iso); return `${DSEM[(f.getDay()+6)%7]} ${f.getDate()} de ${f.toLocaleDateString("es-ES",{month:"long"})}`; };

const EV = { semana: lunesDe(new Date()), vista: "eventos", pct: Math.max(1, +store.get("bib.evPct","60") || 60), editId: null, platos: [] };

function evCentroSel(){ return $("evCentro").value || "todos"; }
function evVisible(e){
  const c = evCentroSel();
  return c === "todos" || (e.centro || CENTRO_FICHAS_ANTIGUAS) === c || e.centro === AMBOS;
}
// Orden dentro del día: por hora si la hay; si no, por el tipo de servicio
function evOrden(e){
  const m = String(e.hora||"").match(/(\d{1,2})[:.h](\d{2})/);
  if(m) return m[1].padStart(2,"0") + ":" + m[2];
  return ({Desayuno:"08:00", Almuerzo:"13:00", Comida:"14:00", Cóctel:"14:00", Merienda:"17:30", Cena:"21:00"})[e.serv] || "12:00";
}
function evSemana(){
  const ini = isoDe(EV.semana), fin = isoDe(sumaDias(EV.semana, 6));
  return EVENTOS.filter(e => e.fecha >= ini && e.fecha <= fin && evVisible(e))
    .sort((a,b) => (a.fecha + evOrden(a)).localeCompare(b.fecha + evOrden(b)));
}
const evTotalPax = e => (+e.pax||0) + (+e.ninos||0);
const evPan = e => (e.pan ? (+e.pax||0) : 0) + (+e.ninos||0);
const tieneRecuento = l => l.c !== undefined && l.c !== null && l.c !== "";

// Cantidad de un plato en un evento
function cantLinea(e, l){
  const pax = +e.pax||0, u = Math.max(1, +l.u||1);
  let base, pct = false;
  if(tieneRecuento(l)) base = +l.c;
  else if(l.s === "eleccion"){ base = Math.ceil(pax * EV.pct / 100); pct = true; }
  else if(l.s === "infantil") base = +e.ninos||0;
  else base = pax;
  return { q: base*u, uds: u > 1, pct };
}
const claveNombre = n => norm(n).replace(/\([^)]*\)/g," ").replace(/[^a-z0-9ñ ]/g," ").replace(/\s+/g," ").trim();
const nombreLimpio = n => String(n||"").replace(/\s*\(\d+\)\s*/g," ").replace(/\s+/g," ").trim();

// Suma los platos de varios eventos, por grupo y por nombre
function agregarPlatos(evs){
  const G = {};
  evs.forEach(e => (e.platos||[]).forEach(l => {
    if(!l.n) return;
    const { q, uds, pct } = cantLinea(e, l);
    if(!q) return;
    const g = secById(l.s).g, k = claveNombre(l.n) + (uds ? "#u" : "");
    const grp = G[g] || (G[g] = new Map());
    if(!grp.has(k)) grp.set(k, { n: nombreLimpio(l.n) + (uds ? " (uds)" : ""), tot: 0, por: [] });
    const it = grp.get(k);
    it.tot += q; it.por.push(`${e.cliente}${pct ? "*" : ""} ${q}`);
  }));
  return G;
}
function filasResumen(evs, grupos = GRUPOS){
  const G = agregarPlatos(evs), filas = [];
  grupos.forEach(g => {
    if(!G[g] || !G[g].size) return;
    filas.push({ g });
    [...G[g].values()].forEach(it => filas.push({ n: escapeHtml(it.n), sv: it.por.length > 1 ? it.por.join(" + ") : it.por[0].replace(/\s\d+$/, ""), q: it.tot }));
  });
  return filas;
}
function tablaHtml(filas, cls){
  return `<table class="${cls}"><tr><th>Plato</th><th>Servicio</th><th class="r">Cantidad</th></tr>` + filas.map(f =>
    f.g ? `<tr class="g"><td colspan="3">${escapeHtml(f.g)}</td></tr>`
        : `<tr class="${f.t?"t":""}"><td>${f.n}</td><td class="sv">${escapeHtml(f.sv||"")}</td><td class="r"><b>${escapeHtml(String(f.q))}</b></td></tr>`).join("") + `</table>`;
}
// Parte la lista en dos columnas sin dejar un título de grupo suelto al final
function partirFilas(filas){
  let i = Math.ceil(filas.length / 2);
  while(i > 0 && i < filas.length && filas[i-1].g) i--;
  return [filas.slice(0, i), filas.slice(i)];
}
function filasPan(evs, porDia){
  const conPan = evs.filter(e => evPan(e) > 0);
  if(!conPan.length) return [];
  const filas = [{ g: "Pan · 1 por comensal en menús sentados" }];
  if(porDia){
    const dias = [...new Set(conPan.map(e => e.fecha))];
    dias.forEach(f => { const ds = conPan.filter(e => e.fecha === f);
      filas.push({ n: `Pan ${escapeHtml(evDia(f))}`, sv: ds.map(e => `${e.cliente} ${evPan(e)}`).join(" + "), q: ds.reduce((s,e) => s + evPan(e), 0) }); });
  } else conPan.forEach(e => filas.push({ n: "Pan", sv: e.cliente, q: evPan(e) }));
  filas.push({ n: "<b>Total pan</b>", sv: "", q: conPan.reduce((s,e) => s + evPan(e), 0), t: true });
  return filas;
}
function notaCalculo(evs){
  const usa = evs.some(e => (e.platos||[]).some(l => l.s === "eleccion" && !tieneRecuento(l)));
  return usa ? `* Principales a elegir sin recuento: ${EV.pct} % de los pax para cada opción, redondeado hacia arriba.` : "Principales con su recuento.";
}

/* ---- Ventana de la semana ---- */
function abrirEventos(){
  const sel = $("evCentro");
  sel.innerHTML = [`<option value="todos">Todos</option>`, ...CENTROS.map(c => `<option value="${c.id}">${escapeHtml(c.name)}</option>`)].join("");
  sel.value = activeCentro;
  $("evPct").value = EV.pct;
  show("evOverlay");
  renderEventos();
}
function renderEventos(){
  if(!$("evOverlay").classList.contains("show")) return;
  const fin = sumaDias(EV.semana, 6);
  const mismoMes = EV.semana.getMonth() === fin.getMonth();
  $("evSemana").textContent = `${EV.semana.getDate()}${mismoMes ? "" : " " + EV.semana.toLocaleDateString("es-ES",{month:"short"})} – ${fin.getDate()} ${fin.toLocaleDateString("es-ES",{month:"long", year:"numeric"})}`;
  $("evVista").querySelectorAll("button").forEach(b => b.classList.toggle("on", b.dataset.v === EV.vista));
  const evs = evSemana();
  $("evImprimir").textContent = EV.vista === "prep" ? "Imprimir preparaciones" : "Imprimir planning";
  if(EV.vista === "prep"){ $("evImprimir").disabled = !renderPrep(); return; }
  $("evImprimir").disabled = !evs.length;
  const box = $("evLista");
  if(!evs.length){ box.innerHTML = `<div class="ev-vacio">No hay eventos esta semana${evCentroSel()==="todos" ? "" : " en " + escapeHtml(centroName(evCentroSel()))}. Pulsa «Nuevo evento» para añadir uno.</div>`; return; }
  if(EV.vista === "resumen"){ box.innerHTML = resumenPantalla(evs); return; }
  const dias = [...new Set(evs.map(e => e.fecha))];
  box.innerHTML = dias.map(f => {
    const ds = evs.filter(e => e.fecha === f);
    return `<div class="ev-dia"><div class="ev-dia-h"><b>${escapeHtml(evDiaLargo(f))}</b><span>${ds.length} servicio${ds.length===1?"":"s"} · ${ds.reduce((s,e)=>s+evTotalPax(e),0)} pax</span></div>
      <div class="ev-dia-b">${ds.map(tarjetaEvento).join("")}</div></div>`;
  }).join("");
  box.querySelectorAll(".ev-card").forEach(b => b.addEventListener("click", () => abrirFormEvento(b.dataset.id)));
}
function tarjetaEvento(e){
  const k = [e.hora, e.serv].filter(Boolean).join(" · ");
  const pax = `${e.pax||0} pax${e.paxNota ? " · " + e.paxNota : ""}${e.ninos ? ` + ${e.ninos} niños` : ""}`;
  const porSec = SECS.map(s => { const ls = (e.platos||[]).filter(l => l.s === s.id); return ls.length ? `<b>${escapeHtml(s.n)}</b> ${ls.map(l => escapeHtml(l.n)).join(" · ")}` : ""; }).filter(Boolean);
  const cnt = (e.platos||[]).filter(l => tieneRecuento(l)).map(l => `<span>${escapeHtml(nombreCorto(l.n))} <b>${escapeHtml(String(l.c))}</b></span>`).join("");
  return `<button type="button" class="ev-card" data-id="${e.id}">
    <div class="k">${escapeHtml(k || "Servicio")}${evCentroSel()==="todos" ? " · " + escapeHtml(centroShort(e.centro || CENTRO_FICHAS_ANTIGUAS)) : ""}</div>
    <h4>${escapeHtml(e.cliente)} <small>${escapeHtml(pax)}</small></h4>
    ${cnt ? `<div class="ev-cnt">${cnt}</div>` : ""}
    <div class="m">${porSec.join("<br>") || "Sin platos todavía"}</div>
    ${(e.parts||[]).length ? `<div class="ev-al">${e.parts.map(escapeHtml).join(" · ")}</div>` : ""}
    ${(e.pend||[]).length ? `<div class="ev-pe">⚠ ${e.pend.map(escapeHtml).join(" · ")}</div>` : ""}
    ${puedeEditar() && gastoEvento(e).pedidos ? `<div class="ev-gasto">Gasto asignado ${eur(gastoEvento(e).total)}${gastoEvento(e).porPax !== null ? ` · ${eur(gastoEvento(e).porPax)}/pax` : ""} (${gastoEvento(e).pedidos} pedido(s))</div>` : ""}
  </button>`;
}
// "Pierna de cordero deshuesada y asada…" → "Pierna de cordero"
function nombreCorto(n){
  const s = nombreLimpio(n).split(/,|\s+(?:con|al|a la|en|y)\s+/i)[0].trim();
  return s.length > 28 ? s.slice(0, 26) + "…" : s;
}
function tablaServicios(evs, cls){
  return `<table class="${cls}"><tr><th>Día</th><th>Servicio</th><th class="r">Pax</th></tr>` + evs.map(e =>
    `<tr><td>${escapeHtml(evDia(e.fecha))}${e.hora ? " · " + escapeHtml(e.hora) : ""}</td><td>${escapeHtml(e.cliente)}${e.serv ? ` <span class="sv">· ${escapeHtml(e.serv)}</span>` : ""}</td><td class="r"><b>${e.pax||0}${e.ninos ? " + " + e.ninos : ""}</b></td></tr>`).join("") +
    `<tr class="g"><td colspan="2">Total · ${evs.length} servicio${evs.length===1?"":"s"}</td><td class="r">${evs.reduce((s,e)=>s+evTotalPax(e),0)} pax</td></tr></table>`;
}
function resumenPantalla(evs){
  const filas = [...filasResumen(evs), ...filasPan(evs, true)];
  const [a, b] = partirFilas(filas);
  let gasto = "";
  if(puedeEditar() && evs.length){
    const ids = new Set(evs.map(e => e.id));
    const asignados = PEDIDOS.filter(p => ids.has(p.eventoId));
    const ini = evs[0].fecha, fin = evs[evs.length - 1].fecha;
    const sinAsignar = PEDIDOS.filter(p => !p.eventoId && p.entregaISO >= ini && p.entregaISO <= fin);
    const total = asignados.reduce((s, p) => s + (p.total || 0), 0);
    const pax = evs.reduce((s, e) => s + evTotalPax(e), 0);
    gasto = `<div class="ev-box"><h3>Gasto de la semana</h3>
      <div style="font-size:13.5px">${asignados.length
        ? `Asignado a eventos: <b>${eur(total)}</b>${pax ? ` · ${eur(total / pax)}/pax` : ""} (${asignados.length} pedido(s)).`
        : "Ningún pedido asignado a los eventos de esta semana todavía."}
      ${sinAsignar.length ? `<br>Sin asignar con entrega esta semana: ${sinAsignar.map(p => `${escapeHtml(p.prov)} (${p.total ? eur(p.total) : "sin importe"})`).join(" · ")}.` : ""}</div></div>`;
  }
  return `<div class="ev-box"><h3>Servicios de la semana</h3>${tablaServicios(evs, "ev-tab")}</div>
    <div class="ev-box"><h3>Resumen de platos</h3><div class="hint">${escapeHtml(notaCalculo(evs))}</div>
    <div class="ev-res">${tablaHtml(a, "ev-tab")}${tablaHtml(b, "ev-tab")}</div></div>` + gasto;
}

/* ---- Planning para imprimir: una hoja por día + resumen de la semana ---- */
function tarjetaPrint(e, n){
  const k = [evDia(e.fecha), e.serv, e.hora].filter(Boolean).join(" · ");
  const sub = [`${e.pax||0} pax${e.paxNota ? " (" + e.paxNota + ")" : ""}`, e.ninos ? `${e.ninos} niños` : ""].filter(Boolean).join(" + ");
  const cnt = (e.platos||[]).filter(l => tieneRecuento(l) && (l.s === "eleccion" || l.s === "principal"));
  let h = `<div class="pl-card ${(e.platos||[]).length > 14 ? "full" : ""}"><div class="pl-k">${n} · ${escapeHtml(k)}</div>
    <h2>${escapeHtml(e.cliente)} <small>· ${escapeHtml(sub)}</small></h2>`;
  if(cnt.length) h += `<div class="pl-cnt">${cnt.map(l => `<div>${escapeHtml(nombreCorto(l.n))}<b>${escapeHtml(String(l.c))}</b></div>`).join("")}</div>`;
  if((e.parts||[]).length) h += `<div class="pl-red"><b>Particularidades:</b> ${e.parts.map(escapeHtml).join(" · ")}</div>`;
  SECS.forEach(s => {
    const ls = (e.platos||[]).filter(l => l.s === s.id); if(!ls.length) return;
    h += `<div class="pl-l">${escapeHtml(s.n)}</div><ul>${ls.map(l => `<li>${escapeHtml(l.n)}${l.a ? ` <span class="pl-al">(${escapeHtml(l.a)})</span>` : ""}</li>`).join("")}</ul>`;
  });
  if((e.pend||[]).length) h += `<div class="pl-amb">⚠ Pendiente: ${e.pend.map(escapeHtml).join(" · ")}</div>`;
  if(e.sala) h += `<div class="pl-sala">Sala: ${escapeHtml(e.sala)}</div>`;
  return h + `</div>`;
}
function resumenPrint(titulo, evs, conPan){
  const filas = [...filasResumen(evs), ...(conPan ? filasPan(evs, true) : [])];
  const [a, b] = partirFilas(filas);
  return `<div class="pl-sum"><h3>${escapeHtml(titulo)}</h3><div class="h">${escapeHtml(notaCalculo(evs))}</div>
    <div class="pl-res">${tablaHtml(a, "pl-tab")}${tablaHtml(b, "pl-tab")}</div></div>`;
}
function imprimirPlanning(){
  const evs = evSemana(); if(!evs.length) return;
  const c = evCentroSel();
  const derecha = `Cocina${c === "todos" ? "" : " · " + centroName(c)}`;
  const dias = [...new Set(evs.map(e => e.fecha))];
  let html = dias.map(f => {
    const ds = evs.filter(e => e.fecha === f);
    return `<div class="pl-pag"><div class="pl-bar"><h1>${escapeHtml(evDiaLargo(f))}</h1><span>${escapeHtml(derecha)} · ${ds.length} servicio${ds.length===1?"":"s"} · ${ds.reduce((s,e)=>s+evTotalPax(e),0)} pax</span></div>
      <div class="pl-grid">${ds.map((e,i) => tarjetaPrint(e, i+1)).join("")}</div>
      ${resumenPrint("Resumen de platos · " + evDia(f), ds, false)}</div>`;
  }).join("");
  const ini = dias[0], fin = dias[dias.length-1];
  html += `<div class="pl-pag"><div class="pl-bar"><h1>Resumen de la semana</h1><span>${escapeHtml(derecha)} · ${escapeHtml(evDia(ini))} – ${escapeHtml(evDia(fin))} · ${evs.reduce((s,e)=>s+evTotalPax(e),0)} pax</span></div>
    <div class="pl-sum"><h3>Servicios</h3>${tablaServicios(evs, "pl-tab")}</div>
    ${resumenPrint("Resumen de platos · semana", evs, true)}</div>`;
  $("printArea").innerHTML = `<div class="pl">${html}</div>`;
  imprimir();
}

/* ---- Formulario del evento ---- */
function opcionesMenu(sel){
  const menus = DOCS.filter(d => d.cat === "menus").sort((a,b) => String(a.title).localeCompare(String(b.title), "es"));
  $("ef-menu").innerHTML = `<option value="">— Ninguno —</option>` + menus.map(d => `<option value="${d.id}">${escapeHtml(d.title)}${activeCentro==="todos" ? " · " + escapeHtml(centroShort(centroDe(d))) : ""}</option>`).join("");
  $("ef-menu").value = menus.some(d => d.id === sel) ? sel : "";
  $("ef-menuVer").disabled = !$("ef-menu").value;
}
function abrirFormEvento(id = null, copia = null){
  const e = copia || (id ? EVENTOS.find(x => x.id === id) : null);
  EV.editId = copia ? null : id;
  $("evFormTitle").textContent = copia ? "Nuevo evento (copia)" : id ? "Editar evento" : "Nuevo evento";
  $("ef-centro").innerHTML = [...CENTROS.map(c => `<option value="${c.id}">${escapeHtml(c.name)}</option>`), `<option value="${AMBOS}">Ambos centros</option>`].join("");
  const hoyIso = isoDe(new Date());
  const iniSem = isoDe(EV.semana), finSem = isoDe(sumaDias(EV.semana, 6));
  $("ef-fecha").value = e ? (copia ? "" : e.fecha) : (hoyIso >= iniSem && hoyIso <= finSem ? hoyIso : iniSem);
  $("ef-hora").value = e ? e.hora || "" : "";
  $("ef-serv").value = e && e.serv ? e.serv : "Comida";
  $("ef-cliente").value = e ? e.cliente || "" : "";
  $("ef-centro").value = e && e.centro ? e.centro : (evCentroSel() !== "todos" ? evCentroSel() : (activeCentro !== "todos" ? activeCentro : CENTROS[0].id));
  $("ef-pax").value = e && e.pax != null ? e.pax : "";
  $("ef-paxnota").value = e ? e.paxNota || "" : "";
  $("ef-ninos").value = e && e.ninos ? e.ninos : "";
  $("ef-pan").checked = e ? !!e.pan : true;
  $("ef-parts").value = e ? (e.parts||[]).join("\n") : "";
  $("ef-pend").value = e ? (e.pend||[]).join("\n") : "";
  $("ef-sala").value = e ? e.sala || "" : "";
  EV.platos = e ? (e.platos||[]).map(l => ({ ...l })) : [];
  opcionesMenu(e ? e.menuId : "");
  $("ef-pega").classList.add("hidden"); $("ef-pegaTxt").value = "";
  $("ef-borrar").classList.toggle("hidden", !EV.editId);
  $("ef-duplicar").classList.toggle("hidden", !EV.editId);
  $("ef-guardar").disabled = false;
  pintarPlatos();
  show("evFormOverlay");
  setTimeout(() => (copia ? $("ef-fecha") : $("ef-cliente")).focus(), 80);
}
function pintarPlatos(){
  const box = $("ef-platos");
  if(!EV.platos.length){ box.innerHTML = `<div class="hint" style="padding:6px 2px">Aún no hay platos. Añádelos uno a uno o pega el menú como texto.</div>`; return; }
  box.innerHTML = EV.platos.map((l, i) => `<div class="pl-row sec-${l.s}" data-i="${i}">
      <select data-k="s">${SECS.map(s => `<option value="${s.id}" ${s.id===l.s?"selected":""}>${escapeHtml(s.n)}</option>`).join("")}</select>
      <input class="n" data-k="n" type="text" maxlength="200" value="${escapeHtml(l.n||"")}" placeholder="Plato">
      <input data-k="a" type="text" maxlength="80" value="${escapeHtml(l.a||"")}" placeholder="Alérgenos">
      <input class="c" data-k="c" type="number" min="0" max="5000" value="${tieneRecuento(l) ? escapeHtml(String(l.c)) : ""}" placeholder="auto" inputmode="numeric">
      <input class="u" data-k="u" type="number" min="1" max="50" value="${l.u && +l.u > 1 ? escapeHtml(String(l.u)) : ""}" placeholder="1" inputmode="numeric">
      <button type="button" class="x" title="Quitar" aria-label="Quitar">✕</button>
    </div>`).join("");
  box.querySelectorAll(".pl-row").forEach(row => {
    const l = EV.platos[+row.dataset.i];
    row.querySelectorAll("[data-k]").forEach(inp => inp.addEventListener(inp.tagName === "SELECT" ? "change" : "input", () => {
      const k = inp.dataset.k; l[k] = inp.value;
      if(k === "s") row.className = `pl-row sec-${l.s}`;
    }));
    row.querySelector(".x").addEventListener("click", () => { EV.platos.splice(+row.dataset.i, 1); pintarPlatos(); });
  });
}
function añadirPlato(){
  const ult = EV.platos[EV.platos.length-1];
  EV.platos.push({ s: ult ? ult.s : "entrantes", n: "", a: "" });
  pintarPlatos();
  const filas = $("ef-platos").querySelectorAll(".pl-row");
  const n = filas[filas.length-1] && filas[filas.length-1].querySelector(".n"); if(n) n.focus();
}

// Lee un menú pegado como texto: cabeceras de sección, platos y alérgenos entre paréntesis al final
function leerMenuTexto(txt){
  const out = []; let sec = "entrantes", last = null, prevLen = 0;
  const nuevo = (s, raw) => {
    let n = raw.replace(/^[·•\-–—*]+\s*/, "").replace(/^\d{1,2}\s*[.)]\s+/, "").replace(/^[12]\s*[ºª°]\s*[-–:]?\s*/, "").trim();
    let a = "";
    const m = n.match(/\s*\(\s*([\d\s,.\-–]+)\s*\)\s*\.?\s*$/);
    if(m){ a = m[1].replace(/\s+/g, "").replace(/[–.]/g, m[1].includes("-") ? "-" : ","); n = n.slice(0, m.index); }
    n = n.replace(/[.;:]\s*$/, "").trim();
    if(!n) return;
    last = { s, n, a }; out.push(last);
  };
  for(const linea of String(txt).split(/\r?\n/)){
    const raw = linea.replace(/\s+/g, " ").trim(); if(!raw) continue;
    const l = norm(raw);
    const mAl = raw.match(/^al[eé]rgenos?\s*:?\s*(.+)$/i);
    if(mAl){ if(last) last.a = mAl[1].replace(/\.$/, "").trim(); continue; }
    if(/^\(?\s*[\d\s,.\-–]+\s*\)?\.?$/.test(raw)){ if(last) last.a = raw.replace(/[()\s.]/g, ""); continue; }
    if(/€|^(incluid|incluye|precio|iva\b|agua|vino|bebida|cafe|refresco|cerveza|zumo)/.test(l)) continue;
    // Continuación de la línea anterior (empieza en minúscula)
    // (solo si la anterior era larga, es decir, una línea partida)
    if(last && prevLen > 40 && /^[a-zñáéíóúü]/.test(raw)){
      const prev = last, antes = out.length;
      nuevo(prev.s, prev.n + " " + raw);   // reconstruye, separando alérgenos si vienen al final
      if(out.length > antes){ const nl = out.pop(); prev.n = nl.n; if(nl.a) prev.a = nl.a; }
      last = prev; prevLen = raw.length;
      continue;
    }
    prevLen = raw.length;
    // Cabeceras
    let s = null;
    if(/^1\s*[ºª°]/.test(raw)) { sec = "primero"; nuevo(sec, raw); continue; }
    if(/^2\s*[ºª°]/.test(raw)) { sec = "principal"; nuevo(sec, raw); continue; }
    if(/^c[oó]ctel/.test(l) && l.length < 40) s = "coctel";
    else if(/^entrantes?\b/.test(l) && l.length < 50) s = "entrantes";
    else if(/^primer/.test(l) && l.length < 30) s = "primero";
    else if(/elegir|eleccion/.test(l) && l.length < 50) s = "eleccion";
    else if(/^(segundo|plato principal|principal|plato unico)/.test(l) && l.length < 40) s = "principal";
    else if(/^postres?\b/.test(l) && l.length < 60) s = "postre";
    else if(/^(menu infantil|infantil|ninos)/.test(l) && l.length < 40) s = "infantil";
    if(s){
      sec = s; last = null;
      const resto = raw.match(/^[^:;]*[:;]\s*(.+)$/);           // "Postre; Fruta entera"
      if(resto && !/elegir|uno\)?$/i.test(resto[1])) nuevo(sec, resto[1]);
      continue;
    }
    if(/^men[uú]\b/.test(l) && l.length < 40) continue;
    nuevo(sec, raw);
  }
  return out;
}

function lineasEv(id){ return $(id).value.split(/\r?\n/).map(s => s.trim()).filter(Boolean).slice(0, 60).map(s => s.slice(0, 200)); }
async function guardarEvento(){
  const fecha = $("ef-fecha").value, cliente = $("ef-cliente").value.trim();
  if(!/^\d{4}-\d{2}-\d{2}$/.test(fecha)){ alert("Pon la fecha del evento."); $("ef-fecha").focus(); return; }
  if(!cliente){ alert("Pon el nombre del cliente o del evento."); $("ef-cliente").focus(); return; }
  const pax = Math.max(0, Math.min(5000, parseInt($("ef-pax").value, 10) || 0));
  const ninos = Math.max(0, Math.min(500, parseInt($("ef-ninos").value, 10) || 0));
  const platos = EV.platos.filter(l => String(l.n||"").trim()).slice(0, 120).map(l => {
    const p = { s: secById(l.s).id, n: String(l.n).trim().slice(0, 200) };
    if(String(l.a||"").trim()) p.a = String(l.a).trim().slice(0, 80);
    if(tieneRecuento(l) && !isNaN(+l.c)) p.c = Math.max(0, Math.min(5000, Math.round(+l.c)));
    if(+l.u > 1) p.u = Math.min(50, Math.round(+l.u));
    return p;
  });
  const data = { fecha, hora: $("ef-hora").value.trim().slice(0, 20), serv: $("ef-serv").value, cliente: cliente.slice(0, 200),
    centro: $("ef-centro").value, pax, paxNota: $("ef-paxnota").value.trim().slice(0, 40), ninos, pan: $("ef-pan").checked,
    menuId: $("ef-menu").value || "", platos, parts: lineasEv("ef-parts"), pend: lineasEv("ef-pend"), sala: $("ef-sala").value.trim().slice(0, 300),
    por: (auth.currentUser && auth.currentUser.email) || "" };
  $("ef-guardar").disabled = true;
  try{
    let write;
    if(EV.editId){ Object.assign(data, selloEdicion()); write = updateDoc(doc(db, "eventos", EV.editId), data); }
    else { Object.assign(data, selloCreacion()); write = addDoc(collection(db, "eventos"), data); }
    // Sin conexión la escritura queda en cola: no esperamos al servidor
    await Promise.race([write, sleep(navigator.onLine ? 8000 : 300)]);
    write.catch(err => { console.error(err); alert("No se pudo guardar el evento en el servidor."); });
    // Lleva la semana a la del evento para verlo
    EV.semana = lunesDe(fechaDe(fecha));
    closeOverlay("evFormOverlay");
    toast(navigator.onLine ? "Evento guardado" : "Guardado en el dispositivo: se subirá al volver la conexión");
    renderEventos();
  }catch(err){
    console.error(err); alert("No se pudo guardar el evento."); $("ef-guardar").disabled = false;
  }
}
async function borrarEvento(){
  if(!EV.editId || !puedeEditar()) return;
  const e = EVENTOS.find(x => x.id === EV.editId);
  if(!confirm(`¿Mover a la papelera el evento «${e ? e.cliente : ""}»${e ? " del " + evDiaLargo(e.fecha) : ""}? Se podrá restaurar durante 30 días.`)) return;
  try{ mandarAPapelera("eventos", EV.editId).catch(()=>{}); closeOverlay("evFormOverlay"); toast("Evento movido a la papelera"); }
  catch(_){ alert("No se pudo eliminar."); }
}

$("eventosBtn").addEventListener("click", abrirEventos);
$("evCentro").addEventListener("change", renderEventos);
$("evPrev").addEventListener("click", () => { EV.semana = sumaDias(EV.semana, -7); renderEventos(); });
$("evNext").addEventListener("click", () => { EV.semana = sumaDias(EV.semana, 7); renderEventos(); });
$("evHoy").addEventListener("click", () => { EV.semana = lunesDe(new Date()); renderEventos(); });
$("evPct").addEventListener("change", () => {
  const v = Math.max(1, Math.min(200, parseInt($("evPct").value, 10) || 60));
  EV.pct = v; $("evPct").value = v; store.set("bib.evPct", String(v)); renderEventos();
});
$("evVista").querySelectorAll("button").forEach(b => b.addEventListener("click", () => { EV.vista = b.dataset.v; renderEventos(); }));
$("evNuevo").addEventListener("click", () => abrirFormEvento());
$("evImprimir").addEventListener("click", () => EV.vista === "prep" ? imprimirPrep() : imprimirPlanning());
$("ef-platoAdd").addEventListener("click", añadirPlato);
$("ef-pegarBtn").addEventListener("click", () => { $("ef-pega").classList.toggle("hidden"); if(!$("ef-pega").classList.contains("hidden")) $("ef-pegaTxt").focus(); });
$("ef-pegaCancel").addEventListener("click", () => { $("ef-pega").classList.add("hidden"); });
$("ef-pegaLeer").addEventListener("click", () => {
  const nuevos = leerMenuTexto($("ef-pegaTxt").value);
  if(!nuevos.length){ alert("No he encontrado platos en el texto."); return; }
  EV.platos.push(...nuevos);
  $("ef-pegaTxt").value = ""; $("ef-pega").classList.add("hidden");
  pintarPlatos(); toast(`${nuevos.length} plato${nuevos.length===1?"":"s"} añadido${nuevos.length===1?"":"s"}: revisa las secciones`);
});
$("ef-serv").addEventListener("change", () => { if($("ef-serv").value === "Cóctel") $("ef-pan").checked = false; });
$("ef-menu").addEventListener("change", () => { $("ef-menuVer").disabled = !$("ef-menu").value; });
$("ef-menuVer").addEventListener("click", () => { const id = $("ef-menu").value; if(id) openViewer(id); });
$("ef-guardar").addEventListener("click", guardarEvento);
$("ef-borrar").addEventListener("click", borrarEvento);
$("ef-duplicar").addEventListener("click", () => {
  const e = EVENTOS.find(x => x.id === EV.editId); if(!e) return;
  closeOverlay("evFormOverlay");
  abrirFormEvento(null, { ...e, platos: (e.platos||[]).map(l => { const c = { ...l }; delete c.c; return c; }), pend: [], parts: [] });
});

/* ==================== PREPARACIONES (fase 2) ====================
   prepFichas: una ficha por plato (id = clave del nombre) con sus elaboraciones:
     { plato, clave, sug, elab:[{ n, a:"d3|d2|d1|d0|pase", compra, prov }] }
     sug = sugerida (sale en gris hasta que la guardas tú).
   prepTareas: estado de las tareas generadas (hecho, movida de día, texto o cantidad cambiados, quitada)
     y tareas añadidas a mano (manual:true). Id = clave de la tarea.
   Lo que se marca «Lo compro hecho» no sale como tarea: va al cuadro de compras y de ahí a la lista. */
const CUANDO = [
  {id:"d3",   n:"3 días antes", d:3},
  {id:"d2",   n:"2 días antes", d:2},
  {id:"d1",   n:"Día anterior", d:1},
  {id:"d0",   n:"Mismo día",    d:0},
  {id:"pase", n:"Al pase",      d:0},
];
const cuandoDe = id => CUANDO.find(c => c.id === id) || CUANDO[2];
const idSeguro = k => String(k).replace(/\//g, "-").slice(0, 600);
const fichaDe = nombre => PFICHAS.find(f => f.clave === claveNombre(nombre));
const PREP = { fichaClave: null, fichaElab: [], tareaKey: null };
const DABR = ["lun","mar","mié","jue","vie","sáb","dom"];
const diaCorto = iso => { const f = fechaDe(iso); return `${DABR[(f.getDay()+6)%7]} ${f.getDate()}`; };

// Eventos que pueden generar tareas en la semana visible (hasta 3 días después)
function eventosParaPrep(desde = EV.semana){
  const ini = isoDe(desde), fin = isoDe(sumaDias(desde, 9));
  return EVENTOS.filter(e => e.fecha >= ini && e.fecha <= fin && evVisible(e))
    .sort((a,b) => (a.fecha + evOrden(a)).localeCompare(b.fecha + evOrden(b)));
}
function calcularPrep(sem = EV.semana){
  const evs = eventosParaPrep(sem);
  const T = new Map(), C = new Map(), sinFicha = new Map(), platos = new Map();
  evs.forEach(e => (e.platos||[]).forEach(l => {
    if(!l.n) return;
    const { q, uds } = cantLinea(e, l);
    const ficha = fichaDe(l.n);
    const enSemana = e.fecha >= isoDe(sem) && e.fecha <= isoDe(sumaDias(sem, 6));
    if(enSemana && !platos.has(claveNombre(l.n))) platos.set(claveNombre(l.n), { n: nombreLimpio(l.n), ficha });
    if(!ficha){ if(enSemana) sinFicha.set(claveNombre(l.n), nombreLimpio(l.n)); return; }
    (ficha.elab||[]).forEach(el => {
      if(!el.n) return;
      const cu = cuandoDe(el.a), fecha = isoDe(sumaDias(fechaDe(e.fecha), -cu.d));
      const dest = { cli: e.cliente, fecha: e.fecha, q, id: e.id };
      if(el.compra){
        const k = claveNombre(el.n) + "|" + claveNombre(el.prov||"");
        const c = C.get(k) || { k, n: el.n, prov: el.prov || "", q: 0, uds, dest: [], centros: new Set(), sug: false };
        c.q += q; c.dest.push(dest); c.centros.add(e.centro || CENTRO_FICHAS_ANTIGUAS); c.sug = c.sug || !!ficha.sug;
        if(fecha < (c.fecha || "9999")) c.fecha = fecha;
        C.set(k, c); return;
      }
      const key = `${fecha}|${claveNombre(el.n)}${uds ? "#u" : ""}`;
      const t = T.get(key) || { key, fecha, fechaOrig: fecha, n: el.n, nOrig: el.n, q: 0, uds, d: cu.d, pase: el.a === "pase", dest: [], sug: false };
      t.q += q; t.dest.push(dest); t.sug = t.sug || !!ficha.sug;
      T.set(key, t);
    });
  }));
  // Estado guardado: hecho, movida, cambiada o quitada
  const estado = new Map(PTAREAS.filter(x => !x.manual).map(x => [x.id, x]));
  const tareas = [];
  T.forEach(t => {
    const s = estado.get(idSeguro(t.key));
    if(s){
      if(s.quitada) return;
      if(s.fecha) t.fecha = s.fecha;
      if(s.t) t.n = s.t;
      if(s.q !== undefined && s.q !== null && s.q !== "") t.qMan = s.q;
      t.hecho = !!s.hecho;
    }
    tareas.push(t);
  });
  // Tareas añadidas a mano
  const cs = evCentroSel();
  PTAREAS.filter(x => x.manual && (cs === "todos" || !x.c || x.c === cs || x.c === AMBOS)).forEach(x =>
    tareas.push({ key: x.id, manual: true, fecha: x.fecha, n: x.t || "", qMan: x.q, hecho: !!x.hecho, d: 0, dest: [], destTxt: x.dest || "", pase: false }));
  const compras = [...C.values()].filter(c => c.fecha >= isoDe(sem) && c.fecha <= isoDe(sumaDias(sem, 6)))
    .map(c => ({ ...c, enviado: !!(PTAREAS.find(x => x.id === idSeguro(`compra|${isoDe(sem)}|${c.k}`)) || {}).enviado }));
  return { tareas, compras, sinFicha: [...sinFicha.values()], platos: [...platos.values()] };
}
const qTarea = t => t.qMan !== undefined && t.qMan !== null && t.qMan !== "" ? String(t.qMan) : (t.q ? `${t.q}${t.uds ? " uds" : ""}` : "");
function grupoDestino(t){
  if(t.manual) return t.destTxt ? "→ " + t.destTxt : "Añadidas a mano";
  const vistos = []; t.dest.forEach(d => { const s = `${d.cli} · ${diaCorto(d.fecha)}`; if(!vistos.includes(s)) vistos.push(s); });
  return "→ " + vistos.join(" + ");
}
function desgloseTarea(t){
  if(t.manual || t.dest.length < 2) return "";
  return t.dest.map(d => `${d.cli} ${d.q}`).join(" + ");
}
// Reparte las tareas de un día en «hoy» (mismo día y al pase, por servicio) y «adelantar» (por destino)
function tareasDelDia(tareas, f){
  const del = tareas.filter(t => t.fecha === f);
  const hoy = new Map(), adel = new Map();
  del.forEach(t => {
    const esHoy = !t.manual && t.dest.every(d => d.fecha === f);
    const g = esHoy ? (t.dest.length === 1 ? t.dest[0].cli : [...new Set(t.dest.map(d => d.cli))].join(" + ")) : grupoDestino(t);
    const m = esHoy ? hoy : adel;
    (m.get(g) || m.set(g, []).get(g)).push(t);
  });
  // Dentro de «hoy», primero lo del mismo día y después lo del pase
  hoy.forEach(ls => ls.sort((a,b) => (a.pase - b.pase)));
  return { hoy, adel };
}

/* ---- Lo que quedó sin hacer en días anteriores ----
   No se pasan solas: salen en «Quedó sin hacer» y tú eliges pasarlas a hoy, darlas por hechas o quitarlas.
   Solo las que aún sirven: las añadidas a mano y las de un servicio que es hoy o más adelante. */
const DIAS_ATRAS = 7;
function tareasAtrasadas(){
  const hoy = isoDe(new Date()), desde = isoDe(sumaDias(new Date(), -DIAS_ATRAS));
  return calcularPrep(sumaDias(new Date(), -DIAS_ATRAS)).tareas
    .filter(t => !t.hecho && t.fecha >= desde && t.fecha < hoy && (t.manual || t.dest.some(d => d.fecha >= hoy)))
    .sort((a,b) => a.fecha.localeCompare(b.fecha) || a.n.localeCompare(b.n, "es"));
}
function pendientesHtml(ls){
  if(!ls.length) return "";
  return `<div class="ev-box pend-box"><h3>Quedó sin hacer <span class="pend-n">${ls.length}</span></h3>
    <div class="hint">Tareas de días anteriores sin marcar. Pásalas a hoy, márcalas si ya se hicieron o quítalas si ya no hacen falta.</div>
    ${ls.map(t => `<div class="pend-t ${t.sug ? "sug" : ""}" data-key="${escapeHtml(t.key)}">
        <span class="pend-d">${escapeHtml(diaCorto(t.fecha))}</span>
        <span class="pend-x">${escapeHtml(t.n)}<small>${escapeHtml(grupoDestino(t))}</small></span>
        <span class="q">${escapeHtml(qTarea(t))}</span>
        <span class="pend-b"><button type="button" class="btn-ghost" data-pa="hoy">A hoy</button><button type="button" class="btn-ghost" data-pa="hecha" title="Ya se hizo">✓ Hecha</button><button type="button" class="btn-ghost" data-pa="quitar" title="Ya no hace falta" aria-label="Quitar">✕</button></span>
      </div>`).join("")}
    ${ls.length > 1 ? `<div class="pl-acts" style="margin-top:10px"><button type="button" class="btn-save" id="pendTodas">Pasar las ${ls.length} a hoy</button></div>` : ""}
  </div>`;
}
function pasarAHoy(t){
  const hoy = isoDe(new Date());
  return (t.manual ? updateDoc(doc(db, "prepTareas", t.key), { fecha: hoy })
                   : setDoc(doc(db, "prepTareas", idSeguro(t.key)), { k: t.key, fecha: hoy }, { merge: true }));
}
function accionPendiente(t, a, todas){
  if(a === "hoy"){ pasarAHoy(t).then(() => toast("Pasada a hoy")).catch(() => toast("No se pudo guardar")); return; }
  if(a === "hecha"){ marcarTarea(t); return; }
  if(a === "quitar"){
    if(!confirm(`¿Quitar «${t.n}»? Ya no saldrá en el calendario.`)) return;
    (t.manual ? deleteDoc(doc(db, "prepTareas", t.key)) : setDoc(doc(db, "prepTareas", idSeguro(t.key)), { k: t.key, quitada: true }, { merge: true }))
      .then(() => toast("Tarea quitada")).catch(() => toast("No se pudo guardar"));
  }
}

/* ---- Vista en pantalla ---- */
function filaTarea(t){
  const des = desgloseTarea(t);
  const movida = !t.manual && t.fecha !== t.fechaOrig;
  return `<div class="pt ${t.hecho ? "hecho" : ""} ${t.sug ? "sug" : ""}" data-key="${escapeHtml(t.key)}">
    <button type="button" class="ck" data-ck aria-label="Hecho">${t.hecho ? "✓" : ""}</button>
    <button type="button" class="tx" data-ed>${escapeHtml(t.n)}${t.pase ? ` <i>al pase</i>` : ""}${movida ? ` <i>movida</i>` : ""}${des ? `<small>${escapeHtml(des)}</small>` : ""}</button>
    <span class="q">${escapeHtml(qTarea(t))}</span></div>`;
}
function bloquesHtml(m){
  return [...m.entries()].map(([g, ls]) => `<div class="pg">${escapeHtml(g)}</div>${ls.map(filaTarea).join("")}`).join("");
}
function renderPrep(){
  const box = $("evLista");
  const { tareas, compras, sinFicha, platos } = calcularPrep();
  const evs = evSemana();
  const sugeridas = platos.filter(p => p.ficha && p.ficha.sug);
  const hoyISO = isoDe(new Date());
  const semanaDeHoy = hoyISO >= isoDe(EV.semana) && hoyISO <= isoDe(sumaDias(EV.semana, 6));
  const atrasadas = semanaDeHoy ? tareasAtrasadas() : [];
  let h = pendientesHtml(atrasadas);
  // Platos de la semana y estado de su ficha
  if(platos.length){
    h += `<div class="ev-box"><h3>Fichas de los platos de la semana</h3>
      <div class="hint">Pulsa un plato para ver o editar sus elaboraciones. <span class="lg sin">sin ficha</span> <span class="lg sug">sugerida, por revisar</span> <span class="lg ok">tuya</span></div>
      <div class="pchips">${platos.map(p => `<button type="button" class="pchip ${!p.ficha ? "sin" : p.ficha.sug ? "sug" : "ok"}" data-plato="${escapeHtml(p.n)}">${escapeHtml(p.n)}</button>`).join("")}</div>
      ${sinFicha.length || sugeridas.length ? `<div class="hint" style="margin:8px 0 0">${sinFicha.length ? `<b>${sinFicha.length}</b> sin ficha (no generan tareas)` : ""}${sinFicha.length && sugeridas.length ? " · " : ""}${sugeridas.length ? `<b>${sugeridas.length}</b> con ficha sugerida: sus tareas salen en gris` : ""}</div>` : ""}</div>`;
  }
  // Lo que se compra hecho
  if(compras.length){
    const pend = compras.filter(c => !c.enviado).length;
    h += `<div class="ev-box"><h3>Lo que compras hecho</h3>
      <table class="ev-tab"><tr><th>Producto</th><th>Para</th><th>Proveedor</th><th class="r">Cantidad</th></tr>${compras.map(c =>
        `<tr class="${c.enviado ? "env" : ""}"><td>${escapeHtml(c.n)}${c.enviado ? ` <i class="ok">en la lista</i>` : ""}</td><td class="sv">${escapeHtml(c.dest.map(d => `${d.cli} · ${diaCorto(d.fecha)}`).filter((v,i,a) => a.indexOf(v) === i).join(" + "))}</td><td class="sv">${escapeHtml(c.prov || "—")}</td><td class="r"><b>${c.q}${c.uds ? " uds" : ""}</b></td></tr>`).join("")}</table>
      <div class="pl-acts" style="margin-top:10px"><button type="button" class="btn-save" id="prepACompra" ${pend ? "" : "disabled"}>${pend ? `Pasar ${pend} a la lista de la compra` : "Todo pasado a la lista"}</button></div></div>`;
  }
  // Días de la semana
  for(let i = 0; i < 7; i++){
    const f = isoDe(sumaDias(EV.semana, i));
    const servs = evs.filter(e => e.fecha === f);
    const { hoy, adel } = tareasDelDia(tareas, f);
    if(!servs.length && !hoy.size && !adel.size) continue;
    const parts = servs.flatMap(e => (e.parts||[]).map(p => `${e.cliente}: ${p}`));
    h += `<div class="ev-dia"><div class="ev-dia-h"><b>${escapeHtml(evDiaLargo(f))}</b><span>${servs.length ? servs.map(e => `${e.hora ? e.hora + " · " : ""}${e.cliente} ${evTotalPax(e)}`).map(escapeHtml).join(" · ") : "sin servicio · día de preparación"}</span>
      <button type="button" class="padd" data-add="${f}">+ Tarea</button></div>
      <div class="pdia">
        <div class="pcol"><h4>Hoy al pase</h4>${hoy.size ? bloquesHtml(hoy) : `<div class="pvac">—</div>`}
          ${parts.length ? `<div class="ev-al">${parts.map(escapeHtml).join(" · ")}</div>` : ""}</div>
        <div class="pcol"><h4 class="adv">Adelantar</h4>${adel.size ? bloquesHtml(adel) : `<div class="pvac">—</div>`}</div>
      </div></div>`;
  }
  if(!h) h = `<div class="ev-vacio">No hay eventos ni tareas esta semana.</div>`;
  box.innerHTML = h;
  box.querySelectorAll("[data-plato]").forEach(b => b.addEventListener("click", () => abrirFicha(b.dataset.plato)));
  box.querySelectorAll("[data-add]").forEach(b => b.addEventListener("click", () => abrirTarea(null, b.dataset.add)));
  box.querySelectorAll(".pt").forEach(row => {
    const t = tareas.find(x => x.key === row.dataset.key); if(!t) return;
    row.querySelector("[data-ck]").addEventListener("click", () => marcarTarea(t));
    row.querySelector("[data-ed]").addEventListener("click", () => abrirTarea(t));
  });
  if($("prepACompra")) $("prepACompra").addEventListener("click", () => pasarACompra(compras));
  box.querySelectorAll(".pend-t").forEach(row => {
    const t = atrasadas.find(x => x.key === row.dataset.key); if(!t) return;
    row.querySelectorAll("[data-pa]").forEach(b => b.addEventListener("click", () => accionPendiente(t, b.dataset.pa)));
  });
  if($("pendTodas")) $("pendTodas").addEventListener("click", () => {
    Promise.all(atrasadas.map(pasarAHoy)).then(() => toast(`${atrasadas.length} tareas pasadas a hoy`)).catch(() => toast("No se pudieron pasar todas"));
  });
  return tareas.length + compras.length;
}
function marcarTarea(t){
  const id = idSeguro(t.key);
  const data = t.manual ? { hecho: !t.hecho } : { k: t.key, hecho: !t.hecho };
  (t.manual ? updateDoc(doc(db, "prepTareas", id), data) : setDoc(doc(db, "prepTareas", id), data, { merge: true })).catch(() => toast("No se pudo guardar"));
}
function pasarACompra(compras){
  const pend = compras.filter(c => !c.enviado); if(!pend.length) return;
  const por = (auth.currentUser && auth.currentUser.email) || "";
  pend.forEach(c => {
    const centros = [...c.centros];
    const cen = centros.length === 1 ? centros[0] : AMBOS;
    const para = c.dest.map(d => `${d.cli} ${diaCorto(d.fecha)}`).filter((v,i,a) => a.indexOf(v) === i).join(", ");
    const t = `${c.n} — ${c.q} ${c.uds ? "uds" : "rac."}${c.prov ? " · " + c.prov : ""} (${para})`;
    addDoc(collection(db, "compra"), { t: t.slice(0, 200), c: cen, hecho: false, por, createdAt: serverTimestamp() }).catch(() => {});
    const k = `compra|${isoDe(EV.semana)}|${c.k}`;
    setDoc(doc(db, "prepTareas", idSeguro(k)), { k, enviado: true }, { merge: true }).catch(() => {});
  });
  toast(`${pend.length} producto${pend.length===1?"":"s"} añadido${pend.length===1?"":"s"} a la lista de la compra`);
}

/* ---- Ficha de preparación de un plato ---- */
function abrirFicha(nombre){
  const f = fichaDe(nombre);
  PREP.fichaClave = claveNombre(nombre);
  PREP.fichaPlato = f ? f.plato : nombreLimpio(nombre);
  PREP.fichaElab = f ? (f.elab||[]).map(x => ({ ...x })) : [{ n: "", a: "d1", compra: false, prov: "" }];
  $("pfTitle").textContent = PREP.fichaPlato;
  $("pfAviso").classList.toggle("hidden", !(f && f.sug));
  $("pfBorrar").classList.toggle("hidden", !f);
  $("pfGuardar").textContent = f && f.sug ? "Dar por buena y guardar" : "Guardar";
  pintarElab();
  show("prepFichaOverlay");
}
function pintarElab(){
  const box = $("pfElab");
  box.innerHTML = PREP.fichaElab.map((x, i) => `<div class="el-row ${x.compra ? "compra" : ""}" data-i="${i}">
      <input class="n" data-k="n" type="text" maxlength="120" value="${escapeHtml(x.n||"")}" placeholder="Elaboración (ej. Pilpil de tomate)">
      <select data-k="a">${CUANDO.map(c => `<option value="${c.id}" ${c.id === (x.a||"d1") ? "selected" : ""}>${c.n}</option>`).join("")}</select>
      <label class="cb"><input type="checkbox" data-k="compra" ${x.compra ? "checked" : ""}> Lo compro hecho</label>
      <input class="prov" data-k="prov" type="text" maxlength="80" value="${escapeHtml(x.prov||"")}" placeholder="Proveedor">
      <button type="button" class="x" title="Quitar" aria-label="Quitar">✕</button>
    </div>`).join("") || `<div class="hint">Sin elaboraciones: el plato no generará tareas.</div>`;
  box.querySelectorAll(".el-row").forEach(row => {
    const x = PREP.fichaElab[+row.dataset.i];
    row.querySelectorAll("[data-k]").forEach(inp => inp.addEventListener(inp.type === "checkbox" || inp.tagName === "SELECT" ? "change" : "input", () => {
      x[inp.dataset.k] = inp.type === "checkbox" ? inp.checked : inp.value;
      if(inp.dataset.k === "compra") row.classList.toggle("compra", inp.checked);
    }));
    row.querySelector(".x").addEventListener("click", () => { PREP.fichaElab.splice(+row.dataset.i, 1); pintarElab(); });
  });
}
async function guardarFicha(){
  const elab = PREP.fichaElab.filter(x => String(x.n||"").trim()).slice(0, 60).map(x => {
    const o = { n: String(x.n).trim().slice(0, 120), a: cuandoDe(x.a).id, compra: !!x.compra };
    if(x.compra && String(x.prov||"").trim()) o.prov = String(x.prov).trim().slice(0, 80);
    return o;
  });
  if(!PREP.fichaClave){ closeOverlay("prepFichaOverlay"); return; }
  const data = { plato: PREP.fichaPlato.slice(0, 200), clave: PREP.fichaClave, sug: false, elab, ...selloEdicion(),
                 por: (auth.currentUser && auth.currentUser.email) || "" };
  setDoc(doc(db, "prepFichas", idSeguro(PREP.fichaClave)), data).catch(() => alert("No se pudo guardar la ficha."));
  closeOverlay("prepFichaOverlay");
  toast("Ficha guardada");
}
function borrarFicha(){
  if(!PREP.fichaClave) return;
  if(!confirm(`¿Quitar la ficha de «${PREP.fichaPlato}»? El plato dejará de generar tareas.`)) return;
  deleteDoc(doc(db, "prepFichas", idSeguro(PREP.fichaClave))).catch(() => {});
  closeOverlay("prepFichaOverlay");
}

/* ---- Tarea (editar una generada o añadir una a mano) ---- */
function abrirTarea(t, fecha){
  PREP.tarea = t || null;
  $("ptTitle").textContent = t ? (t.manual ? "Tarea" : "Tarea del calendario") : "Nueva tarea";
  $("pt-t").value = t ? t.n : "";
  $("pt-q").value = t ? qTarea(t) : "";
  $("pt-fecha").value = t ? t.fecha : fecha;
  $("pt-dest").value = t && t.manual ? t.destTxt : "";
  $("pt-destBox").classList.toggle("hidden", !!(t && !t.manual));
  $("pt-info").textContent = t && !t.manual ? `Sale de las fichas de: ${[...new Set(t.dest.map(d => `${d.cli} (${diaCorto(d.fecha)})`))].join(", ")}. Lo que cambies aquí solo afecta a esta tarea.` : "";
  $("pt-quitar").classList.toggle("hidden", !t);
  $("pt-quitar").textContent = t && !t.manual ? "Quitar del calendario" : "Eliminar";
  show("prepTareaOverlay");
  setTimeout(() => $("pt-t").focus(), 60);
}
function guardarTarea(){
  const t = PREP.tarea;
  const txt = $("pt-t").value.trim().slice(0, 200), q = $("pt-q").value.trim().slice(0, 40), f = $("pt-fecha").value;
  if(!/^\d{4}-\d{2}-\d{2}$/.test(f)){ alert("Pon la fecha."); return; }
  if(!txt){ alert("Escribe la tarea."); return; }
  if(!t){
    const cs = evCentroSel();
    addDoc(collection(db, "prepTareas"), { k: "manual", manual: true, t: txt, q, fecha: f, dest: $("pt-dest").value.trim().slice(0, 120),
      hecho: false, c: cs === "todos" ? AMBOS : cs, createdAt: serverTimestamp() }).catch(() => alert("No se pudo guardar la tarea."));
  } else if(t.manual){
    updateDoc(doc(db, "prepTareas", t.key), { t: txt, q, fecha: f, dest: $("pt-dest").value.trim().slice(0, 120) }).catch(() => alert("No se pudo guardar."));
  } else {
    const data = { k: t.key };
    data.t = txt !== t.nOrig ? txt : deleteField();
    data.q = q && q !== `${t.q}${t.uds ? " uds" : ""}` ? q : deleteField();
    data.fecha = f !== t.fechaOrig ? f : deleteField();
    setDoc(doc(db, "prepTareas", idSeguro(t.key)), data, { merge: true }).catch(() => alert("No se pudo guardar."));
  }
  closeOverlay("prepTareaOverlay");
}
function quitarTarea(){
  const t = PREP.tarea; if(!t) return;
  if(t.manual) deleteDoc(doc(db, "prepTareas", t.key)).catch(() => {});
  else setDoc(doc(db, "prepTareas", idSeguro(t.key)), { k: t.key, quitada: true }, { merge: true }).catch(() => {});
  closeOverlay("prepTareaOverlay");
  toast("Tarea quitada");
}

/* ---- Imprimir el calendario de preparaciones de la semana ---- */
function imprimirPrep(){
  const { tareas, compras } = calcularPrep();
  const evs = evSemana(), c = evCentroSel();
  const derecha = `Cocina${c === "todos" ? "" : " · " + centroName(c)}`;
  const fila = t => `<div class="pp-t ${t.sug ? "sug" : ""}"><span class="pp-b">${t.hecho ? "✓" : ""}</span><span class="pp-n">${escapeHtml(t.n)}${t.pase ? " <i>al pase</i>" : ""}${desgloseTarea(t) ? `<small>${escapeHtml(desgloseTarea(t))}</small>` : ""}</span><b>${escapeHtml(qTarea(t))}</b></div>`;
  const bloques = m => [...m.entries()].map(([g, ls]) => `<div class="pp-g">${escapeHtml(g)}</div>${ls.map(fila).join("")}`).join("") || `<div class="pp-v">—</div>`;
  let dias = "";
  for(let i = 0; i < 7; i++){
    const f = isoDe(sumaDias(EV.semana, i));
    const servs = evs.filter(e => e.fecha === f);
    const { hoy, adel } = tareasDelDia(tareas, f);
    if(!servs.length && !hoy.size && !adel.size) continue;
    const parts = servs.flatMap(e => (e.parts||[]).map(p => `${e.cliente}: ${p}`));
    dias += `<div class="pp-dia"><div class="pp-h"><b>${escapeHtml(evDiaLargo(f))}</b>${servs.length ? servs.map(e => `<span>${escapeHtml(`${e.hora ? e.hora + " · " : ""}${e.cliente} ${evTotalPax(e)}`)}</span>`).join("") : `<span class="nada">sin servicio · día de preparación</span>`}</div>
      <div class="pp-cols"><div><div class="pp-c">Hoy al pase</div>${bloques(hoy)}${parts.length ? `<div class="pl-red">${parts.map(escapeHtml).join(" · ")}</div>` : ""}</div>
      <div><div class="pp-c adv">Adelantar</div>${bloques(adel)}</div></div></div>`;
  }
  const fin = sumaDias(EV.semana, 6);
  let html = `<div class="pl-bar"><h1>Calendario de preparaciones</h1><span>${escapeHtml(derecha)} · ${EV.semana.getDate()} – ${fin.getDate()} ${escapeHtml(fin.toLocaleDateString("es-ES",{month:"long"}))}</span></div>`;
  if(compras.length) html += `<div class="pl-sum"><h3>Lo que compras hecho</h3><table class="pl-tab"><tr><th>Producto</th><th>Para</th><th>Proveedor</th><th class="r">Cantidad</th></tr>${compras.map(cp =>
    `<tr><td>${escapeHtml(cp.n)}</td><td class="sv">${escapeHtml(cp.dest.map(d => `${d.cli} · ${diaCorto(d.fecha)}`).filter((v,i,a) => a.indexOf(v) === i).join(" + "))}</td><td class="sv">${escapeHtml(cp.prov || "—")}</td><td class="r"><b>${cp.q}${cp.uds ? " uds" : ""}</b></td></tr>`).join("")}</table></div>`;
  html += dias;
  html += `<div class="pp-pie">Las tareas en gris salen de fichas sugeridas que aún no has revisado.</div>`;
  $("printArea").innerHTML = `<div class="pl pp">${html}</div>`;
  imprimir();
}

$("prepFichaOverlay").querySelector("#pfAdd").addEventListener("click", () => { PREP.fichaElab.push({ n: "", a: "d1", compra: false, prov: "" }); pintarElab();
  const ns = $("pfElab").querySelectorAll(".n"); if(ns.length) ns[ns.length-1].focus(); });
$("pfGuardar").addEventListener("click", guardarFicha);
$("pfBorrar").addEventListener("click", borrarFicha);
$("pt-guardar").addEventListener("click", guardarTarea);
$("pt-quitar").addEventListener("click", quitarTarea);

function closeOverlay(id){
  $(id).classList.remove("show");
  if(id==="viewOverlay"){ cleanupViewer(); $("viewerContent").innerHTML = ""; }
  if(id==="addOverlay"){ editingId = null; }
  if(id==="impOverlay"){ IMP.editId = null; }
  if(id==="cpOverlay" && CP && !$("cpLogin").classList.contains("hidden")) CP.after = null;
}
function closeAllOverlays(){ ["papeleraOverlay","prepTareaOverlay","prepFichaOverlay","evFormOverlay","evOverlay","pfOverlay","lfOverlay","listaOverlay","cpOverlay","cpProvOverlay","pedOverlay","histOverlay","recOverlay","gastoOverlay","ftOverlay","shareOverlay","addOverlay","viewOverlay","impOverlay"].forEach(closeOverlay); }
document.querySelectorAll("[data-close]").forEach(b=>b.addEventListener("click", e=>closeOverlay(e.target.closest(".overlay").id)));
// Cerrar pinchando fuera solo si el clic EMPIEZA y TERMINA fuera del recuadro
// (al seleccionar texto y soltar el ratón fuera no se cierra). Los formularios no se cierran pinchando fuera.
const SIN_CIERRE_FUERA = ["addOverlay","impOverlay","evFormOverlay","prepFichaOverlay","recOverlay"];
document.querySelectorAll(".overlay").forEach(o=>{
  let desdeFondo = false;
  o.addEventListener("mousedown", e=>{ desdeFondo = e.target===o; });
  o.addEventListener("click", e=>{
    if(e.target===o && desdeFondo && !SIN_CIERRE_FUERA.includes(o.id)) closeOverlay(o.id);
    desdeFondo = false;
  });
});
// Con la revisión de una receta abierta, Escape pregunta antes de descartar lo que has corregido
function impSinGuardar(){ return !$("impPaso2").classList.contains("hidden"); }
document.addEventListener("keydown", e=>{
  if(e.key!=="Escape") return;
  const open = [...document.querySelectorAll(".overlay.show")].pop();
  if(!open) return;
  if(open.id==="impOverlay" && impSinGuardar() && !confirm("¿Cerrar sin guardar la receta?")) return;
  closeOverlay(open.id);
});

$("openAdd").addEventListener("click", ()=>openForm());
$("openImport").addEventListener("click", ()=>openImport());
document.querySelectorAll("#impPaso1 .itab").forEach(b => b.addEventListener("click", ()=>impModo(b.dataset.modo)));
$("impLeer").addEventListener("click", leerEnlace);
$("i-url").addEventListener("keydown", e=>{ if(e.key==="Enter"){ e.preventDefault(); leerEnlace(); } });
$("i-url").addEventListener("paste", ()=>setTimeout(()=>{ if(/^https?:\/\/\S+$/i.test($("i-url").value.trim())) leerEnlace(); }, 30));
$("impInterpretar").addEventListener("click", interpretarTexto);
$("impGuardar").addEventListener("click", guardarReceta);
$("impAtras").addEventListener("click", ()=>{
  if(!$("impPaso2").classList.contains("hidden") && !IMP.editId){ impPaso(1); impAviso("",""); }
  else closeOverlay("impOverlay");
});
$("impAjustes").addEventListener("click", ()=>{ $("impAjustesBox").classList.toggle("hidden"); $("i-lector").focus(); });
$("i-lector").addEventListener("change", ()=>{ store.set("bib.lector", $("i-lector").value.trim()); comprobarLector(); toast("Dirección del lector guardada"); });
$("r-ing").addEventListener("change", reDetectar);
$("r-img").addEventListener("change", pintarFuente);
$("r-url").addEventListener("change", pintarFuente);
$("saveDoc").addEventListener("click", saveDoc);
$("printBtn").addEventListener("click", printList);
$("f-cat").addEventListener("change", syncForm);
$("search").addEventListener("input", e=>{ query_=e.target.value; render(); });
$("f-file").addEventListener("change", syncFileUi);
$("curfileBtn").addEventListener("click", ()=>{ quitarArchivo = !quitarArchivo; syncFileUi(); });
$("prodAdd").addEventListener("click", ()=>{
  formProd.push({ n:"", f:"", p:"", fecha:"", p0:"" }); renderProdForm();
  const rows = $("prodList").querySelectorAll(".prodrow"); rows[rows.length-1].querySelector("input").focus();
});
$("fi-precios").addEventListener("change", ()=>addArchivos("precios"));
$("cpOpen").addEventListener("click", cpOpen);
$("cpAllBtn").addEventListener("click", cpActualizarTodos);
$("cpProvBtn").addEventListener("click", cpImportarProveedores);
$("histBtn").addEventListener("click", () => abrirHistorial());
$("gastoBtn").addEventListener("click", abrirGasto);
$("gastoPeriodo").addEventListener("change", renderGasto);
$("gastoCentro").addEventListener("change", renderGasto);
$("ftBtn").addEventListener("click", abrirFotoTabla);
$("listaBtn").addEventListener("click", abrirLista);
$("hoyBtn").addEventListener("click", () => { query_ = ""; $("search").value = ""; render(); $("hoybar").scrollIntoView({ behavior:"smooth", block:"start" }); });
window.addEventListener("hashchange", () => { if(location.hash === "#lista" && auth.currentUser) abrirLista(); });
$("listaForm").addEventListener("submit", añadirLista);
$("listaCentro").addEventListener("change", renderLista);
$("listaLimpiar").addEventListener("click", limpiarLista);
$("listaEnviar").addEventListener("click", enviarLista);
$("listaHoja").addEventListener("click", imprimirHojaLista);
$("listaFotoFile").addEventListener("change", e => { const f = [...e.target.files]; e.target.value = ""; listaDesdeFoto(f); });
$("lfMasFile").addEventListener("change", e => { const f = [...e.target.files]; e.target.value = ""; listaDesdeFoto(f, true); });
$("lfAdd").addEventListener("click", () => LF_MODO === "pedidos" ? prepararPedidos() : añadirLF());
$("lfModo").querySelectorAll("button").forEach(b => b.addEventListener("click", () => modoLF(b.dataset.m)));
$("pfCentro").addEventListener("change", e => { PF.centro = e.target.value; PF.grupos.forEach(g => g.msg = msgGrupo(g)); pintarPF(); });
$("shareGo").addEventListener("click", compartirPaginas);
$("sharePags").addEventListener("keydown", e => { if(e.key === "Enter") compartirPaginas(); });
$("ftFile").addEventListener("change", ftElegirFoto);
$("ftLeer").addEventListener("click", ftLeer);
$("ftOtra").addEventListener("click", abrirFotoTabla);
$("ftWord").addEventListener("click", ftWord);
$("ftPdf").addEventListener("click", ftPdf);
$("ftSave").addEventListener("click", ftGuardar);
$("ftDocTitle").addEventListener("input", e => { if(FT && FT.doc) FT.doc.titulo = e.target.value; });
$("recGuardar").addEventListener("click", guardarRecepcion);
$("recFotoFile").addEventListener("change", e => { const f = e.target.files[0]; e.target.value = ""; albaranDesdeFoto(f); });
$("recPaqueteFile").addEventListener("change", e => { const f = e.target.files[0]; e.target.value = ""; paqueteDesdeArchivo(f); });
$("recCopiar").addEventListener("click", () => {
  navigator.clipboard.writeText(marcarCentroWa(recMensaje(), centroName(REC.p.centro))).then(() => toast("Reclamación copiada"))
    .catch(() => toast("No se pudo copiar la reclamación"));
});
$("recWa").addEventListener("click", () => {
  const prov = REC && DOCS.find(d => d.id === REC.p.provId);
  const n = prov && waNumber(prov.phone); if(!n) return;
  window.open(`https://wa.me/${n}?text=${encodeURIComponent(marcarCentroWa(recMensaje(), centroName(REC.p.centro)))}`, "_blank", "noopener");
});
$("histProv").addEventListener("change", () => { HIST_ABIERTO = null; renderHist(); });
$("histVista").querySelectorAll("button").forEach(b => b.addEventListener("click", () => {
  HIST_VISTA = b.dataset.v; try{ localStorage.setItem("bib.histVista", HIST_VISTA); }catch(e){}
  HIST_ABIERTO = null; renderHist();
}));
$("histMes").addEventListener("change", () => { HIST_ABIERTO = null; renderHist(); });
document.querySelectorAll("[data-ojo]").forEach(b => b.addEventListener("click", alternarImportes));
aplicarVerImportes();
$("cpProvApply").addEventListener("click", cpProvAplicar);
$("cpProvAll").addEventListener("click", ()=>{ $("cpProvList").querySelectorAll("input:not(:disabled)").forEach(c=>c.checked=true); cpProvContar(); });
$("cpProvNone").addEventListener("click", ()=>{ $("cpProvList").querySelectorAll("input").forEach(c=>c.checked=false); cpProvContar(); });
$("backupBtn").addEventListener("click", exportarCopia);
$("papeleraBtn").addEventListener("click", abrirPapelera);
$("papeleraLimpiar").addEventListener("click", limpiarPapelera);
$("restoreBtn").addEventListener("click", () => $("restoreFile").click());
$("restoreFile").addEventListener("change", e => {
  const f = e.target.files[0]; e.target.value = "";
  if(f) restaurarCopia(f);
});
["pedCentro","pedEntrega","pedExtra"].forEach(id => $(id).addEventListener("input", componerPedido));
$("pedCentro").addEventListener("change", componerPedido);
$("pedWa").addEventListener("click", () => enviarPedido("wa"));
$("pedMail").addEventListener("click", () => enviarPedido("mail"));
$("pedCopiar").addEventListener("click", () => enviarPedido("copiar"));
$("cpLoginBtn").addEventListener("click", cpLogin);
$("cpPass").addEventListener("keydown", e=>{ if(e.key==="Enter") cpLogin(); });
$("cpProv").addEventListener("change", cpCargarProductos);
$("cpAll").addEventListener("click", ()=>{ $("cpList").querySelectorAll("input").forEach(c=>c.checked=true); cpContar(); });
$("cpNone").addEventListener("click", ()=>{ $("cpList").querySelectorAll("input").forEach(c=>c.checked=false); cpContar(); });
$("cpApply").addEventListener("click", cpAplicar);
$("cpLogout").addEventListener("click", async ()=>{ await signOut(cpInit().auth); CP.provs = null; cpOpen(); });
$("fi-catalogos").addEventListener("change", ()=>addArchivos("catalogos"));

/* ==================== INIT ==================== */
buildDaysPicker();
renderCentros();
if(!IS_NATIVE && "serviceWorker" in navigator && location.protocol === "https:"){
  navigator.serviceWorker.register("sw.js").catch(()=>{});
}
