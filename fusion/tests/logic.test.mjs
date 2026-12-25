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

import { fichaProveedor, esProveedor } from '../../public/platario/logic.js';

test('ficha de proveedor completa: se prepara todo lo que guarda la clásica', () => {
  const f = fichaProveedor({
    title: 'antonio megias', cat: 'proveedores', centro: 'guadiana',
    contact: 'Antonio', phone: '600 123 456', email: 'pedidos@example.com',
    dias: ['L', 'X', 'V'], horaLimite: '18:00', minimo: '50 €',
    productos: [
      { n: 'Gambón L2', f: 'caja 2 kg', p: '24,50 €', fecha: '2026-12-20', pa: '23,00 €' },
      { n: 'Aguacate', f: '', p: '', fecha: '' },
    ],
    archivos: [{ sec: 'precios', name: 'tarifa.pdf', path: 'archivos/tarifa.pdf' }],
  });
  assert.equal(f.contacto, 'Antonio');
  assert.equal(f.telefono, '600 123 456');
  assert.equal(f.email, 'pedidos@example.com');
  assert.equal(f.dias, 'lunes, miércoles, viernes');
  assert.equal(f.horaLimite, '18:00');
  assert.equal(f.minimo, '50 €');
  assert.equal(f.centro, 'Hotel Guadiana');
  assert.deepEqual(f.productos[0], {
    n: 'Gambón L2', f: 'caja 2 kg', p: '24,50 €', fecha: '20/12/26', antes: '23,00 €', alerta: '',
  });
  assert.equal(f.archivos[0].apartado, 'Precios · tarifas');
  assert.equal(f.resumen, 'Antonio · 600 123 456 · 2 productos');
});

test('ficha de proveedor vacía: estructura sin inventar datos', () => {
  const f = fichaProveedor({ title: 'antonio megias', cat: 'proveedores' });
  assert.equal(f.contacto, '');
  assert.equal(f.telefono, '');
  assert.equal(f.dias, '');
  assert.equal(f.centro, '');
  assert.deepEqual(f.productos, []);
  assert.deepEqual(f.archivos, []);
  assert.equal(f.resumen, '');
});

test('centros y días del proveedor; lo que no es proveedor no lleva ficha', () => {
  assert.equal(fichaProveedor({ cat: 'proveedores', centro: 'hotel2' }).centro, 'Hotel Cumbria');
  assert.equal(fichaProveedor({ cat: 'proveedores', centro: 'ambos' }).centro, 'Ambos centros');
  assert.equal(fichaProveedor({ cat: 'proveedores', dias: ['D', 'fiesta'] }).dias, 'domingo, fiesta');
  assert.equal(esProveedor({ cat: 'recetas' }), false);
  assert.equal(fichaProveedor({ cat: 'recetas', title: 'Sopa' }), null);
  assert.equal(fichaProveedor(null), null);
});

test('los campos de proveedor llegan enteros desde Firestore REST', () => {
  const d = docFirestore({
    name: 'x/documentos/prov1',
    fields: {
      title: { stringValue: 'antonio megias' },
      cat: { stringValue: 'proveedores' },
      phone: { stringValue: '600123456' },
      dias: { arrayValue: { values: [{ stringValue: 'M' }, { stringValue: 'J' }] } },
      productos: {
        arrayValue: {
          values: [{
            mapValue: {
              fields: {
                n: { stringValue: 'Merluza' }, f: { stringValue: 'pieza' },
                p: { stringValue: '18 €' }, fecha: { stringValue: '2026-12-01' },
              },
            },
          }],
        },
      },
    },
  });
  const f = fichaProveedor(d);
  assert.equal(f.telefono, '600123456');
  assert.equal(f.dias, 'martes, jueves');
  assert.equal(f.productos[0].n, 'Merluza');
  assert.equal(f.productos[0].fecha, '01/12/26');
});

import { prepararPedido, prepararPedidos, pedidosDeProveedor } from '../../public/platario/logic.js';

test('pedido de Serviciario: se prepara sin mezclar estimado y apuntado', () => {
  const p = prepararPedido({
    id: 'srv-serviciario-abc', provId: 'prov1', prov: 'antonio megias',
    centro: 'hotel2', entrega: '26/12/26', entregaISO: '2026-12-26',
    estado: 'enviado', total: 120.5, importeApuntadoTotal: 118, sinPrecio: 1,
    claveServiciario: 'x',
    lineas: [{ n: 'Gambón L2', f: 'caja 2 kg', q: '2 cajas', p: 60.25, imp: 120.5 }],
    extra: ['Hielo 1 bolsa'],
    recepcion: { estado: 'incidencias' },
  });
  assert.equal(p.centroNombre, 'Hotel Cumbria');
  assert.equal(p.estadoTexto, 'Enviado');
  assert.equal(p.recepcionTexto, 'Recepción con incidencias');
  assert.equal(p.totalEstimado, 120.5);
  assert.equal(p.totalApuntado, 118);
  assert.equal(p.nLineas, 2);
  assert.equal(p.lineas[0].imp, 120.5);
  assert.deepEqual(p.extra, ['Hielo 1 bolsa']);
});

test('pedidos: papelera fuera, preparados aparte y enlace por provId', () => {
  const pedidos = [
    { id: '1', provId: 'prov1', prov: 'A', centro: 'guadiana', estado: 'preparado', entregaISO: '2026-12-27', lineas: [] },
    { id: '2', provId: 'prov1', prov: 'A', centro: 'guadiana', estado: 'enviado', entregaISO: '2026-12-20', lineas: [], total: 10 },
    { id: '3', provId: 'prov1', prov: 'A', centro: 'guadiana', estado: 'enviado', entregaISO: '2026-12-28', borrado: true, lineas: [] },
    { id: '4', provId: 'otro', prov: 'B', centro: 'hotel2', estado: 'enviado', entregaISO: '2026-12-29', lineas: [] },
  ];
  assert.equal(prepararPedidos(pedidos).length, 3);
  const { preparados, ultimos } = pedidosDeProveedor(pedidos, 'prov1');
  assert.deepEqual(preparados.map(p => p.id), ['1']);
  assert.deepEqual(ultimos.map(p => p.id), ['2']);
  assert.equal(prepararPedido({ id: 'x', borrado: true }), null);
  assert.equal(prepararPedido(null), null);
});
