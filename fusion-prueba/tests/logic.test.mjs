import test from 'node:test';import assert from 'node:assert/strict';
import {norm,duplicados,clasificarImportacion,docFirestore} from '../www/logic.js';
test('normaliza',()=>assert.equal(norm('Tataki de Atún'),'tataki de atun'));
test('duplicados entre fuentes, no dentro',()=>{const d=duplicados([{id:'1',fuente:'Platario',nombre:'Tataki de atún'},{id:'2',fuente:'Biblioteca',title:'Tataki de atun'},{id:'3',fuente:'Platario',nombre:'Tataki de atún'}]);assert.equal(d.length,2)});
test('clasifica copias',()=>{assert.equal(clasificarImportacion({app:'platario',platos:[{}],ideas:[{}]}).ideas.length,1);assert.equal(clasificarImportacion({colecciones:{documentos:[{}]}}).documentos.length,1);assert.equal(clasificarImportacion({documents:[{}],dishes:[{}],links:[{}]}).enlaces.length,1)});
test('firestore REST',()=>assert.deepEqual(docFirestore({name:'x/documentos/abc',fields:{title:{stringValue:'Sopa'},tags:{arrayValue:{values:[{stringValue:'menú'}]}}}}),{id:'abc',title:'Sopa',tags:['menú']}));
