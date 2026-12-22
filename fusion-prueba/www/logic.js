export const norm=s=>String(s||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[^a-z0-9]+/g,' ').trim();
export const titulo=x=>x?.nombre||x?.title||x?.titulo||x?.name||'Sin título';
export function similitud(a,b){const A=new Set(norm(a).split(' ').filter(w=>w.length>2)),B=new Set(norm(b).split(' ').filter(w=>w.length>2));if(!A.size||!B.size)return 0;let n=0;for(const w of A)if(B.has(w))n++;return n/Math.max(A.size,B.size)}
export function duplicados(items){const out=[];for(let i=0;i<items.length;i++)for(let j=i+1;j<items.length;j++){const a=items[i],b=items[j];if(a.fuente===b.fuente)continue;const s=norm(titulo(a))===norm(titulo(b))?1:similitud(titulo(a),titulo(b));if(s>=.86)out.push({id:[a.fuente,a.id,b.fuente,b.id].join('|'),a,b,similitud:s})}return out.sort((x,y)=>y.similitud-x.similitud)}
const arr=v=>Array.isArray(v)?v:[];
export function clasificarImportacion(j){
 const r={platos:[],ideas:[],documentos:[],enlaces:[]};
 if(j?.app==='platario'||j?.platos||j?.ideas){r.platos=arr(j.platos);r.ideas=arr(j.ideas)}
 const docs=j?.colecciones?.documentos||j?.documentos||j?.documents||j?.fichas;
 if(docs)r.documentos=arr(docs);
 for(const k of ['dishes','platosInventario'])if(arr(j?.[k]).length&&!r.platos.length)r.platos=arr(j[k]);
 for(const k of ['ideas','porRevisar','items'])if(arr(j?.[k]).length&&!r.ideas.length)r.ideas=arr(j[k]);
 for(const k of ['links','enlaces','webs'])r.enlaces.push(...arr(j?.[k]));
 if(Array.isArray(j))r.ideas=j;
 return r;
}
export function valorFirestore(v){
 if(!v||typeof v!=='object')return v;
 if('stringValue'in v)return v.stringValue;if('integerValue'in v)return +v.integerValue;if('doubleValue'in v)return +v.doubleValue;
 if('booleanValue'in v)return v.booleanValue;if('timestampValue'in v)return v.timestampValue;if('nullValue'in v)return null;
 if('arrayValue'in v)return arr(v.arrayValue.values).map(valorFirestore);
 if('mapValue'in v)return Object.fromEntries(Object.entries(v.mapValue.fields||{}).map(([k,x])=>[k,valorFirestore(x)]));
 return null;
}
export const docFirestore=d=>({id:String(d.name||'').split('/').pop(),...Object.fromEntries(Object.entries(d.fields||{}).map(([k,v])=>[k,valorFirestore(v)]))});
