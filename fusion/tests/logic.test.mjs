import test from 'node:test';
import assert from 'node:assert/strict';
import {
  norm, duplicados, clasificarImportacion, docFirestore, unirSinDuplicar,
  sesionDesdeLogin, sesionDesdeRenovacion, tokenVigente,
} from '../../public/platario/logic.js';

test('normaliza', () => {
  assert.equal(norm('Tataki de Atún'), 'tataki de atun');
});

test('duplicados entre fuentes, no dentro', () => {
  const d = duplicados([
    { id: '1', fuente: 'Platario', nombre: 'Tataki de atún' },
    { id: '2', fuente: 'Biblioteca', title: 'Tataki de atun' },
    { id: '3', fuente: 'Platario', nombre: 'Tataki de atún' },
  ]);
  assert.equal(d.length, 2);
});

test('clasifica copias de Platario, Biblioteca y Mis fichas', () => {
  assert.equal(clasificarImportacion({ app: 'platario', platos: [{}], ideas: [{}] }).ideas.length, 1);
  assert.equal(clasificarImportacion({ colecciones: { documentos: [{}] } }).documentos.length, 1);
  const misFichas = clasificarImportacion({ documents: [{}], dishes: [{}], links: [{}] });
  assert.equal(misFichas.documentos.length, 1);
  assert.equal(misFichas.platos.length, 1);
  assert.equal(misFichas.enlaces.length, 1);
});

test('importar dos veces no duplica', () => {
  const una = unirSinDuplicar([], [{ id: 1, titulo: 'Idea' }, { slug: 'ficha', title: 'Ficha' }]);
  const dos = unirSinDuplicar(una.registros, [{ id: 1, titulo: 'Idea' }, { slug: 'otra', title: 'Otra' }]);
  assert.equal(una.anadidos, 2);
  assert.equal(dos.anadidos, 1);
  assert.equal(dos.registros.length, 3);
});

test('la sesión se guarda y se renueva sin volver a entrar', () => {
  const login = sesionDesdeLogin(
    { idToken: 'id-1', refreshToken: 'refresh-1', expiresIn: '3600' },
    'jose@example.com',
    1000,
  );
  assert.equal(login.refreshToken, 'refresh-1');
  assert.equal(tokenVigente(login, 2000), true);
  assert.equal(tokenVigente(login, login.expiraEn + 1), false);
  const renovada = sesionDesdeRenovacion(
    { id_token: 'id-2', refresh_token: 'refresh-2', expires_in: '3600' },
    login,
    5000,
  );
  assert.equal(renovada.email, 'jose@example.com');
  assert.equal(renovada.idToken, 'id-2');
  assert.equal(renovada.refreshToken, 'refresh-2');
});

test('firestore REST', () => {
  assert.deepEqual(
    docFirestore({
      name: 'x/documentos/abc',
      fields: {
        title: { stringValue: 'Sopa' },
        tags: { arrayValue: { values: [{ stringValue: 'menú' }] } },
      },
    }),
    { id: 'abc', title: 'Sopa', tags: ['menú'] },
  );
});

import { rutaPdfMisFichas, esRutaPdf } from '../../public/platario/logic.js';

test('ruta privada de los PDF de Mis fichas', () => {
  assert.equal(
    rutaPdfMisFichas('ficha-menu-nochebuena-policia-local.pdf'),
    'archivos/mis-fichas-ficha-menu-nochebuena-policia-local.pdf',
  );
  assert.equal(rutaPdfMisFichas('../secreto.pdf'), 'archivos/mis-fichas-secreto.pdf');
  assert.equal(rutaPdfMisFichas('foto.png'), '');
  assert.equal(rutaPdfMisFichas(''), '');
  assert.equal(esRutaPdf('archivos/x.PDF'), true);
  assert.equal(esRutaPdf('archivos/x.jpg'), false);
});

import { CAT_IDEA, esDocPlatario, idDocumentoPlatario, camposFirestore } from '../../public/platario/logic.js';

test('ideas y duplicados sincronizados: id estable y campos Firestore', () => {
  assert.equal(idDocumentoPlatario('idea', 'https://x.es/a'), idDocumentoPlatario('idea', 'https://x.es/a'));
  assert.notEqual(idDocumentoPlatario('idea', 'a'), idDocumentoPlatario('dup', 'a'));
  assert.equal(esDocPlatario({ cat: CAT_IDEA }), true);
  assert.equal(esDocPlatario({ cat: 'recetas' }), false);
  assert.deepEqual(camposFirestore({ title: 'Sopa', favorito: true, n: 2, x: undefined }), {
    title: { stringValue: 'Sopa' },
    favorito: { booleanValue: true },
    n: { integerValue: '2' },
  });
});
