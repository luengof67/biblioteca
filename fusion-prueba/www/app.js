import {firebaseConfig as cfg} from './config.js';
import {norm,titulo,duplicados,clasificarImportacion,docFirestore} from './logic.js';
const $=s=>document.querySelector(s),esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const leer=(k,d)=>{try{return JSON.parse(localStorage.getItem(k))??d}catch{return d}},guardar=(k,v)=>{try{localStorage.setItem(k,JSON.stringify(v))}catch{estado('La copia importada es demasiado grande para guardarla en este aparato; se ve solo en esta sesión.')}};
let vista='platos',platario=[],biblioteca=[],importado=leer('fusion.importado',{platos:[],ideas:[],documentos:[],enlaces:[]}),decisiones=leer('fusion.decisiones',{}),token=sessionStorage.getItem('fusion.token')||'';
const estado=t=>$('#estado').textContent=t;
const conFuente=(xs,f)=>xs.map((x,i)=>({...x,id:String(x.id??i),fuente:f}));
function fuentes(){
 const platos=[...conFuente(platario,'Platario'),...conFuente(importado.platos,'Copia importada')];
 const docs=[...conFuente(biblioteca,'Biblioteca'),...conFuente(importado.documentos,'Mis fichas / copia'),...conFuente(importado.enlaces,'Webs')];
 const recetas=docs.filter(d=>['recetas','fichas'].includes(d.cat)||d.ingredientes||d.pasos||d.receta);
 const ideas=conFuente(importado.ideas,'Ideario / Platario');
 return {platos,recetas,ideas,documentos:docs};
}
function coincide(x){const q=norm($('#buscar').value),c=$('#centro').value;const centro=x.centro||'ambos';return(!q||norm(JSON.stringify(x)).includes(q))&&(c==='todos'||centro==='ambos'||centro===c)}
function tarjeta(x){const tags=[x.familia,x.cat,x.epoca,x.coste,x.estado,...(x.tags||[]),...(x.alergenos||[])].filter(Boolean).slice(0,6);
 return `<button class="tarjeta" data-id="${esc(x.fuente+'|'+x.id)}"><span class="fuente">${esc(x.fuente)}</span><h2>${esc(titulo(x))}</h2><div class="meta">${esc(x.toque||x.desc||x.descripcion||x.fileName||x.url||x.link||'')}</div><div class="etiquetas">${tags.map(t=>`<span>${esc(t)}</span>`).join('')}</div></button>`}
function pintar(){
 const f=fuentes(),tabs=[['platos','Platos',f.platos.length],['recetas','Recetas / Fichas',f.recetas.length],['ideas','Ideas',f.ideas.length],['documentos','Documentos',f.documentos.length],['duplicados','Duplicados por revisar',duplicados([...f.platos,...f.recetas,...f.ideas]).length]];
 $('#tabs').innerHTML=tabs.map(([id,n,c])=>`<button data-vista="${id}" ${vista===id?'aria-current="page"':''}>${n} (${c})</button>`).join('');
 if(vista==='duplicados'){
  const ds=duplicados([...f.platos,...f.recetas,...f.ideas]).filter(d=>coincide(d.a)||coincide(d.b));
  $('#lista').innerHTML=ds.length?ds.map(d=>`<article class="tarjeta dup"><span class="fuente">${Math.round(d.similitud*100)}% parecido</span><h2>${esc(titulo(d.a))}</h2><div class="meta">${esc(d.a.fuente)} ↔ ${esc(d.b.fuente)}: ${esc(titulo(d.b))}</div><div class="fila">${['Manda la primera','Manda la segunda','Conservar ambas'].map(o=>`<button data-decision="${esc(d.id)}" data-valor="${o}" class="${decisiones[d.id]===o?'primario':''}">${o}</button>`).join('')}</div><small>La decisión solo se guarda aquí; no fusiona ni borra datos.</small></article>`).join(''):'<div class="vacio"><b>Sin duplicados por revisar</b><p>Importa copias o entra en Biblioteca para cruzar más fuentes.</p></div>';
  return;
 }
 const xs=f[vista].filter(coincide);
 $('#lista').innerHTML=xs.length?xs.slice(0,500).map(tarjeta).join(''):`<div class="vacio"><b>Nada que enseñar todavía</b><p>${vista==='ideas'?'Importa una copia JSON de Platario o Ideario. Las novedades seguirán en «Por revisar»; aquí no se marcan favoritos por ti.':'Entra en Biblioteca o importa una copia JSON.'}</p></div>`;
 if(xs.length>500)estado(`Se enseñan 500 de ${xs.length}; busca para acotar.`);
}
async function cargarBiblioteca(){
 if(!token)return;estado('Leyendo Biblioteca en solo lectura…');let docs=[],page='';
 do{const u=`https://firestore.googleapis.com/v1/projects/${cfg.projectId}/databases/(default)/documents/documentos?pageSize=300${page?'&pageToken='+encodeURIComponent(page):''}`;
 const r=await fetch(u,{headers:{Authorization:'Bearer '+token}});if(!r.ok)throw new Error('Biblioteca respondió '+r.status);const j=await r.json();docs.push(...(j.documents||[]).map(docFirestore));page=j.nextPageToken||''}while(page);
 biblioteca=docs.filter(d=>!d.borrado);$('#sesion').textContent='Salir de Biblioteca';estado(`${biblioteca.length} documentos de Biblioteca leídos. Solo lectura.`);
}
async function abrir(x){
 let extra='';
 if(x.filePath&&token){try{const r=await fetch(`https://firebasestorage.googleapis.com/v0/b/${cfg.storageBucket}/o/${encodeURIComponent(x.filePath)}?alt=media`,{headers:{Authorization:'Bearer '+token}});if(r.ok)extra=`<p><a href="${URL.createObjectURL(await r.blob())}" target="_blank" rel="noopener">Abrir archivo</a></p>`}catch{}}
 const url=x.url||x.link||x.fileUrl;
 $('#detalleContenido').innerHTML=`<span class="fuente">${esc(x.fuente)}</span><h2>${esc(titulo(x))}</h2><p>${esc(x.toque||x.desc||x.descripcion||x.texto||'')}</p>${x.ingredientes?`<h3>Ingredientes (${esc(x.raciones||10)} raciones)</h3><ul>${x.ingredientes.map(i=>`<li>${esc(i.c)} ${esc(i.u)} ${esc(i.n)}</li>`).join('')}</ul>`:''}${x.pasos?`<h3>Elaboración</h3><ol>${x.pasos.map(p=>`<li>${esc(p)}</li>`).join('')}</ol>`:''}${x.pase?`<p><b>Pase:</b> ${esc(x.pase)}</p>`:''}${url?`<p><a href="${esc(url)}" target="_blank" rel="noopener">Abrir enlace</a></p>`:''}${extra}`;
 $('#detalle').showModal();
}
document.addEventListener('click',e=>{
 const t=e.target.closest('[data-vista]');if(t){vista=t.dataset.vista;pintar();return}
 const d=e.target.closest('[data-decision]');if(d){decisiones[d.dataset.decision]=d.dataset.valor;guardar('fusion.decisiones',decisiones);pintar();return}
 const c=e.target.closest('[data-id]');if(c){const f=fuentes(),x=[...f.platos,...f.recetas,...f.ideas,...f.documentos].find(y=>y.fuente+'|'+y.id===c.dataset.id);if(x)abrir(x)}
});
$('#buscar').addEventListener('input',pintar);$('#centro').addEventListener('change',pintar);$('#cerrar').onclick=()=>$('#detalle').close();
$('#importar').addEventListener('change',async e=>{const f=e.target.files[0];if(!f)return;try{const nuevo=clasificarImportacion(JSON.parse(await f.text()));for(const k of Object.keys(importado))importado[k].push(...nuevo[k]);guardar('fusion.importado',importado);estado(`Copia importada solo en este aparato: ${nuevo.platos.length} platos, ${nuevo.ideas.length} ideas, ${nuevo.documentos.length} documentos y ${nuevo.enlaces.length} enlaces. Nada se ha migrado ni borrado.`);pintar()}catch{estado('Ese archivo no es una copia JSON reconocible.')}});
$('#sesion').onclick=()=>{if(token){token='';sessionStorage.removeItem('fusion.token');biblioteca=[];$('#sesion').textContent='Entrar en Biblioteca';estado('Sesión cerrada en esta prueba.');pintar()}else $('#login').showModal()};
$('#loginForm').addEventListener('submit',async e=>{if(e.submitter?.value!=='entrar')return;e.preventDefault();estado('Entrando…');
 try{const r=await fetch(`https://identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=${cfg.apiKey}`,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({email:$('#email').value,password:$('#password').value,returnSecureToken:true})});const j=await r.json();if(!r.ok)throw new Error(j.error?.message||r.status);token=j.idToken;sessionStorage.setItem('fusion.token',token);$('#password').value='';$('#login').close();await cargarBiblioteca()}catch(err){estado('No se pudo entrar o leer Biblioteca: '+err.message)}pintar()});
platario=await fetch('platario.json').then(r=>r.json()).catch(()=>[]);
estado(`${platario.length} platos de Platario cargados. Entra en Biblioteca para cruzar recetas y documentos.`);
if(token)try{await cargarBiblioteca()}catch{token='';sessionStorage.removeItem('fusion.token')}
pintar();
