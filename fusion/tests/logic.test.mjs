import test from 'node:test';
import assert from 'node:assert/strict';
import {
  norm, duplicados, clasificarImportacion, docFirestore, unirSinDuplicar,
  sesionDesdeLogin, sesionDesdeRenovacion, tokenVigente,
  esArchivoPdf, esArchivoHojaCompra, esArchivoFotoOPdf,
  MAX_PAGINAS_PDF, MAX_PAGINAS_PDF_COMPRA,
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

import {
  waNumero, importeLinea, productosFormulario, camposCambiados, entregaISO,
  proximaEntrega, marcarCentroWa, datosPedido, textoPedido,
  estadoLineaRecepcion, lineasRecepcionDePedido, resumenRecepcion,
  mensajeReclamacion, validarPaqueteRecepcion, cotejarPaqueteRecepcion,
  permisoDesdeDoc, puedeEditarPermiso, centroPermitidoPermiso, centrosRestringidos,
} from '../../public/platario/logic.js';

test('proveedor editable: precio a mano guarda anterior, fecha y alerta; cp se conserva', () => {
  const ps = productosFormulario([
    { n: 'Gambón', f: 'caja', p: '30,00 €', p0: '24,50 €', fecha: '2026-12-01', cp: 'cp1' },
    { n: 'Hielo', f: 'bolsa', p: '2 €', p0: '2 €', fecha: '2026-12-01' },
    { n: '  ', f: '', p: '' },
  ], '2026-12-25');
  assert.equal(ps.length, 2);
  assert.equal(ps[0].pa, '24,50 €');
  assert.equal(ps[0].fecha, '2026-12-25');
  assert.equal(ps[0].cp, 'cp1');
  assert.equal(ps[0].alerta.pct, 22);
  assert.equal(ps[1].fecha, '2026-12-01');
  assert.equal(ps[1].alerta, undefined);
});

test('guardar solo campos cambiados no pisa el resto de la ficha', () => {
  assert.deepEqual(
    camposCambiados({ title: 'A', phone: '1', cpProveedor: 'x' }, { title: 'A', phone: '2' }),
    { phone: '2' },
  );
});

test('pedido completo: líneas, total estimado, texto y hotel destacado', () => {
  const d = datosPedido(
    [{ n: 'Plátanos', f: 'kg', p: '2,50 €/kg' }, { n: 'Hielo', f: 'bolsa', p: '' }],
    ['5 kg', '2'],
    'Servilletas\n',
  );
  assert.equal(d.lineas[0].imp, 12.5);
  assert.equal(d.total, 12.5);
  assert.equal(d.sinPrecio, 2);
  assert.equal(importeLinea('2 cajas', '54,50 € · 10,90 €/kg'), 109);
  const txt = textoPedido({
    contacto: 'Antonio Megías', centroNombre: 'Hotel Cumbria', entrega: 'sábado 26/12',
    lineas: d.lineas, extra: d.extra,
  });
  assert.match(txt, /Hola Antonio, pedido para Hotel Cumbria/);
  const wa = marcarCentroWa(txt, 'Hotel Cumbria');
  assert.ok(wa.startsWith('🏨 *HOTEL CUMBRIA*\nHola Antonio, pedido (entrega'));
  assert.equal(waNumero('600 123 456'), '34600123456');
  assert.equal(entregaISO('sábado 26/12', new Date(2026, 11, 25)), '2026-12-26');
  assert.equal(proximaEntrega(['S'], new Date(2026, 11, 25)), 'sábado 26/12');
});

test('recepción: estados, dañado, resumen y reclamación', () => {
  assert.equal(estadoLineaRecepcion('5 kg', '5 kg'), 'ok');
  assert.equal(estadoLineaRecepcion('5 kg', '4 kg'), 'falta');
  assert.equal(estadoLineaRecepcion('5 kg', '0'), 'no-llego');
  const lineas = lineasRecepcionDePedido({
    lineas: [{ n: 'Plátanos', f: 'kg', q: '5 kg', p: '2,50 €/kg' }],
    extra: ['2 kg de cebolla'],
  });
  assert.deepEqual(lineas[1], { producto: 'cebolla', pedida: '2 kg', precio: '' });
  const r = resumenRecepcion([
    { estado: 'ok' }, { estado: 'danado' }, { estado: 'falta', precioDifiere: true },
  ]);
  assert.equal(r.estado, 'incidencias');
  assert.equal(r.danados, 1);
  const msg = mensajeReclamacion({
    contacto: 'Antonio', centro: 'Hotel Guadiana', fecha: '26/12',
    lineas: [{ producto: 'Plátanos', pedida: '5 kg', recibida: '5 kg', estado: 'danado' }],
  });
  assert.match(msg, /Ha llegado dañado: Plátanos/);
});

test('paquete TRAZA: coteja sin mezclar centro ni proveedor', () => {
  const paquete = validarPaqueteRecepcion({
    version: 1, tipo: 'recepcion-albaran', id: 'paq1', centroId: 'cumbria',
    proveedor: { nombre: 'antonio megias' }, fecha: '2026-12-26', numeroAlbaran: 'A1',
    lineas: [{ producto: 'Plátanos', cantidad: 5, unidad: 'kg', precioUnitario: 2.5, importe: 12.5, lote: 'L1' }],
    totalBase: 12.5, iva: 1.25, total: 13.75,
  });
  const pedido = {
    prov: 'antonio megias', centro: 'hotel2', entregaISO: '2026-12-26',
    lineas: [{ n: 'Plátanos', f: 'kg', q: '5 kg', p: '2,50 €/kg' }], extra: [],
  };
  const r = cotejarPaqueteRecepcion(pedido, paquete);
  assert.equal(r.casadas, 1);
  assert.equal(r.resumen.estado, 'completo');
  assert.equal(r.lineas[0].lote, 'L1');
  assert.throws(
    () => cotejarPaqueteRecepcion({ ...pedido, centro: 'guadiana' }, paquete),
    /otro centro/,
  );
});

test('permisos: lectura no edita y cocina ve solo su hotel', () => {
  const lectura = permisoDesdeDoc({ rol: 'lectura', centros: ['hotel2'] });
  assert.equal(puedeEditarPermiso(lectura), false);
  assert.equal(centroPermitidoPermiso(lectura, 'hotel2'), true);
  assert.equal(centroPermitidoPermiso(lectura, 'guadiana'), false);
  assert.equal(centroPermitidoPermiso(lectura, 'ambos'), false);
  assert.deepEqual(centrosRestringidos(lectura), ['hotel2']);
  assert.equal(centroPermitidoPermiso(permisoDesdeDoc({ rol: 'admin', centros: ['hotel2'] }), 'guadiana'), true);
  assert.equal(puedeEditarPermiso(permisoDesdeDoc({})), true);
});

import {
  CENTROS_COMPRA, textoListaCompraWa, prepararCompra, compraVisibleCentro,
  separarCantidadCompra, proveedorEnTextoCompra, lineasCompraParaPedidos,
  agruparLineasCompraPedidos, textoCompraDesdeFoto, lineasFotoCompra,
  okPorDefectoFotoCompra,
} from '../../public/platario/logic.js';

const PROVS_COMPRA = [
  { id: 'p-aldo', title: 'Aldo', dias: ['L', 'X'], productos: [{ n: 'Cebolla blanca', f: 'saco 10 kg', p: '8,00 €' }] },
  { id: 'p-makro', title: 'Makro', dias: ['V'], productos: [] },
];

test('lista de la compra: texto WhatsApp por hotel, como la clásica', () => {
  const txt = textoListaCompraWa([
    { t: '2 kg de cebolla', c: 'guadiana' },
    { t: '1 caja de leche', c: 'hotel2' },
    { t: 'Servilletas', c: 'ambos' },
    { t: 'Sin centro', c: '' },
  ], CENTROS_COMPRA);
  assert.equal(txt, [
    'Lista de la compra:', '',
    '🏨 *HOTEL GUADIANA*', '- 2 kg de cebolla', '',
    '🏨 *HOTEL CUMBRIA*', '- 1 caja de leche', '',
    '🏨 *AMBOS CENTROS*', '- Servilletas', '',
    '🏨 *SIN CENTRO ASIGNADO*', '- Sin centro',
  ].join('\n'));
  assert.equal(textoListaCompraWa([], CENTROS_COMPRA), 'Lista de la compra:');
});

test('lista de la compra: formato de la clásica y filtro por hotel', () => {
  // Documentos tal como los escribe la clásica (addDoc en compra).
  const items = prepararCompra([
    { id: 'b', t: 'Huevos', c: 'hotel2', hecho: false, por: 'cocina@cumbria.es', createdAt: '2026-12-26T08:00:00Z' },
    { id: 'a', t: '2 kg de cebolla · Aldo', c: 'guadiana', hecho: false, por: 'jose@guadiana.es', createdAt: '2026-12-26T07:00:00Z' },
    { id: 'c', t: 'Pan', c: 'ambos', hecho: true, por: '', createdAt: '2026-12-26T06:00:00Z', hechoAt: '2026-12-26T09:00:00Z' },
    { id: 'd', t: '', c: 'guadiana', hecho: false },
  ]);
  assert.deepEqual(items.map(x => x.id), ['c', 'a', 'b']);
  assert.equal(compraVisibleCentro(items[1], 'guadiana'), true);
  assert.equal(compraVisibleCentro(items[1], 'hotel2'), false);
  assert.equal(compraVisibleCentro(items[0], 'hotel2'), true); // ambos se ve en los dos
  assert.equal(compraVisibleCentro(items[2], 'todos'), true);
});

test('lista a pedidos: proveedor del sufijo, cantidad y tachadas fuera', () => {
  assert.deepEqual(separarCantidadCompra('2 kg de cebolla'), { q: '2 kg', n: 'cebolla' });
  assert.deepEqual(separarCantidadCompra('Servilletas'), { q: '', n: 'Servilletas' });
  assert.equal(proveedorEnTextoCompra('2 kg de cebolla · Aldo', PROVS_COMPRA).prov.id, 'p-aldo');
  assert.equal(proveedorEnTextoCompra('2 kg de cebolla · para el menú', PROVS_COMPRA).prov, null);
  const lineas = lineasCompraParaPedidos([
    { id: '1', t: '2 kg de cebolla · Aldo', c: 'guadiana', hecho: false, createdAt: '2026-12-26T07:00:00Z' },
    { id: '2', t: '1 caja de leche · Makro', c: 'hotel2', hecho: false, createdAt: '2026-12-26T07:01:00Z' },
    { id: '3', t: 'Pan · Aldo', c: 'guadiana', hecho: true, createdAt: '2026-12-26T07:02:00Z' },
    { id: '4', t: 'Servilletas', c: 'ambos', hecho: false, createdAt: '2026-12-26T07:03:00Z' },
  ], PROVS_COMPRA);
  assert.deepEqual(lineas.map(l => l.compraId), ['1', '2', '4']); // la tachada no se reconvierte
  assert.equal(lineas[0].provId, 'p-aldo');
  assert.deepEqual([lineas[0].q, lineas[0].n], ['2 kg', 'cebolla']);
  assert.equal(lineas[2].centro, ''); // ambos: el hotel se elige al revisar
  lineas[2].centro = 'hotel2';
  const grupos = agruparLineasCompraPedidos(lineas, PROVS_COMPRA);
  assert.equal(grupos.length, 3);
  const gua = grupos.find(g => g.centro === 'guadiana');
  assert.equal(gua.prov.title, 'Aldo');
  assert.equal(gua.lineas[0].compraId, '1'); // para tacharla al guardar el pedido
  assert.ok(grupos.every(g => g.savedId === null && g.via === ''));
});

test('foto de hoja a lista: revisión con marcada, repetida y ya en lista', () => {
  const existentes = [{ id: 'x', t: '2 kg cebolla · Aldo', c: 'guadiana', hecho: false }];
  const lineas = lineasFotoCompra({
    centro: 'guadiana',
    lineas: [
      { producto: 'cebolla', cantidad: '2 kg', proveedor: 'aldo', notas: '', marcada: false },
      { producto: 'huevos (?)', cantidad: '3 docenas', proveedor: '', notas: 'grandes', marcada: false },
      { producto: 'leche', cantidad: '1 caja', proveedor: 'Makro', notas: '', marcada: true },
    ],
  }, { hoja: 1, existentes, proveedores: PROVS_COMPRA });
  assert.equal(lineas[0].ya, true);
  assert.equal(lineas[0].prov, 'Aldo'); // nombre de la ficha, no el leído
  assert.equal(lineas[1].duda, true);
  assert.equal(okPorDefectoFotoCompra(lineas[0], 'lista'), false); // ya está: no duplicar
  assert.equal(okPorDefectoFotoCompra(lineas[0], 'pedidos'), true);
  assert.equal(okPorDefectoFotoCompra(lineas[2], 'pedidos'), false); // marcada en la hoja
  const segunda = lineasFotoCompra(
    { lineas: [{ producto: 'cebolla', cantidad: '1 kg', proveedor: 'Aldo' }] },
    { hoja: 2, existentes, previas: lineas, proveedores: PROVS_COMPRA },
  );
  assert.equal(segunda[0].rep, true);
  assert.equal(textoCompraDesdeFoto(lineas[1], ''), '3 docenas huevos (?) · grandes');
  assert.equal(textoCompraDesdeFoto(lineas[0], 'Aldo'), '2 kg cebolla · Aldo');
});

test('cantidad con letras: «1 caja» se guarda tal cual y el total no se rompe', () => {
  // Jose, 26-12-2026: en la ficha del pedido solo salían números y no
  // podía poner «1 caja» de huevos. La cantidad es texto libre (q) en el
  // mismo formato de siempre; el estimado saca el número si puede.
  const d = datosPedido(
    [
      { n: 'Huevos', f: 'caja', p: '12,50 €' },
      { n: 'Pan mini burger', f: 'caja', p: '' },
      { n: 'Soja', f: 'botella', p: '3,00 €' },
      { n: 'Queso', f: 'kg', p: '10,00 €/kg' },
      { n: 'Hielo', f: 'bolsa', p: '2 €' },
    ],
    ['1 caja', '14 cajas', '6 botellas', '2,5 kg', 3],
    '',
  );
  assert.deepEqual(d.lineas.map(l => l.q), ['1 caja', '14 cajas', '6 botellas', '2,5 kg', '3']);
  assert.equal(d.lineas[0].imp, 12.5);
  assert.equal(d.lineas[1].imp, null); // sin precio: no se inventa importe
  assert.equal(d.lineas[2].imp, 18);
  assert.equal(d.lineas[3].imp, 25);
  assert.equal(d.lineas[4].imp, 6); // cantidad guardada como número sigue valiendo
  assert.equal(d.total, 61.5);
  assert.equal(d.sinPrecio, 1);
  const txt = textoPedido({ centroNombre: 'Hotel Guadiana', lineas: d.lineas, extra: [] });
  assert.match(txt, /- 1 caja · Huevos/);
  // Lista de la compra → pedidos y recepción entienden la unidad en letras.
  assert.deepEqual(separarCantidadCompra('1 caja de huevos'), { q: '1 caja', n: 'huevos' });
  assert.deepEqual(separarCantidadCompra('6 botellas de soja'), { q: '6 botellas', n: 'soja' });
  assert.equal(estadoLineaRecepcion('1 caja', '1 caja'), 'ok');
  assert.equal(estadoLineaRecepcion('6 botellas', '5 botellas'), 'falta');
});

test('cantidad con letras: ningún campo de cantidad fuerza teclado numérico', async () => {
  const { readFile } = await import('node:fs/promises');
  const app = await readFile(new URL('../../public/platario/app.js', import.meta.url), 'utf8');
  // El único inputmode decimal que queda es el importe apuntado (€).
  assert.ok(!/data-i=.*inputmode="decimal"/.test(app), 'cantidad del pedido sin teclado decimal');
  assert.ok(!/data-recibida=.*inputmode="decimal"/.test(app), 'recibido sin teclado decimal');
  assert.ok(!/data-q .*inputmode="decimal"/.test(app), 'cantidad de foto/lista sin teclado decimal');
  assert.match(app, /data-i="\$\{i\}" type="text" inputmode="text" placeholder="Ej\. 1 caja"/);
});

// ---- Tandas 4+5+6: documentos/recetas, eventos/prep/gasto/hoy, papelera/copia ----
import {
  detectarAlergenos, parsearTextoReceta, clasificarReceta, datosDocumentoFormulario,
  datosRecetaFormulario, coincideBusquedaDoc, tituloDeArchivo, textoBuscableRecortado,
  MAX_TEXTO_BUSCABLE, escalarLineaIngrediente, leerPaginasCompartir,
  datosEventoFormulario, leerMenuTexto, cantLineaEvento, filasResumenEventos,
  filasPanEventos, gastoEventoCalc, calcularPreparaciones, tareasAtrasadasCalc,
  datosFichaPrep, gastoPeriodoCalc, panelHoyCalc, alertasPrecioCalc,
  itemsPapeleraCalc, viejosPapelera, construirCopia, validarCopiaBiblioteca,
  prepararDocRestauracion, planRestauracion, textoPermiso, COLECCIONES_COPIA,
} from '../../public/platario/logic.js';

test('tanda 4: alérgenos como la clásica, con exclusiones', () => {
  assert.deepEqual(
    detectarAlergenos(['200 g de harina de trigo', '2 huevos', '100 ml de nata', 'gambas peladas']),
    ['gluten', 'crustaceos', 'huevos', 'lacteos'],
  );
  assert.deepEqual(detectarAlergenos(['harina de arroz', 'leche de coco', 'nuez moscada']), []);
  assert.deepEqual(detectarAlergenos(['salsa de soja', 'mayonesa']), ['gluten', 'huevos', 'soja', 'mostaza']);
  assert.deepEqual(detectarAlergenos(['## Para la salsa', 'sal']), []);
});

test('tanda 4: texto pegado se separa en ingredientes y pasos', () => {
  const rec = parsearTextoReceta([
    'Tarta de queso', '4 raciones', 'Ingredientes', '500 g de queso crema', '3 huevos',
    'Elaboración', 'Mezclar todo.', 'Hornear 40 minutos.',
  ].join('\n'));
  assert.equal(rec.titulo, 'Tarta de queso');
  assert.deepEqual(rec.ingredientes, ['500 g de queso crema', '3 huevos']);
  assert.deepEqual(rec.pasos, ['Mezclar todo.', 'Hornear 40 minutos.']);
  assert.equal(clasificarReceta(rec), 'postres');
});

test('tanda 4: documento y receta guardan el formato de la clásica', () => {
  const { datos, borrar } = datosDocumentoFormulario(
    { title: 'Menú verano', cat: 'menus', centro: 'hotel2', tags: 'verano, grupos', desc: 'x' },
    { sub: 'carnes', contact: 'Paco', receta: { ingredientes: [] } },
  );
  assert.deepEqual(datos, {
    title: 'Menú verano', cat: 'menus', centro: 'hotel2', tags: ['verano', 'grupos'], desc: 'x',
  });
  assert.ok(borrar.includes('sub') && borrar.includes('contact'));
  const rec = datosRecetaFormulario({
    title: 'Sopa de ajo', sub: '', centro: 'ambos', raciones: '4 raciones',
    ingredientes: ['4 dientes de ajo', 'pan duro'], pasos: ['Dorar el ajo.'],
    alergenos: ['gluten'], url: 'https://www.ejemplo.es/sopa', tags: 'invierno',
  });
  assert.equal(rec.cat, 'recetas');
  assert.equal(rec.sub, 'sopas');
  assert.equal(rec.receta.racionesNum, 4);
  assert.deepEqual(rec.receta.alergenos, ['gluten']);
  assert.equal(rec.receta.fuente.sitio, 'ejemplo.es');
});

test('tanda 4: el buscador encuentra dentro del texto del PDF', () => {
  const d = { title: 'APPCC', cat: 'appcc', textoBuscable: 'Registro de temperaturas del abatidor' };
  assert.equal(coincideBusquedaDoc(d, 'abatidor'), true);
  assert.equal(coincideBusquedaDoc(d, 'temperaturas abatidor'), true);
  assert.equal(coincideBusquedaDoc(d, 'congelador'), false);
  assert.equal(textoBuscableRecortado('x'.repeat(60000)).length, MAX_TEXTO_BUSCABLE);
  assert.equal(tituloDeArchivo('folleto_verano-2026.pdf'), 'Folleto verano 2026');
  assert.deepEqual(escalarLineaIngrediente('200 g de harina', 2), { q: '400', resto: ' g de harina', sub: false });
  assert.deepEqual(leerPaginasCompartir('12-14, 20', 30), [12, 13, 14, 20]);
  assert.throws(() => leerPaginasCompartir('1-25', 30), /Máximo 20/);
});

const EVENTO = {
  id: 'ev1', fecha: '2026-12-28', cliente: 'Grupo A', centro: 'guadiana',
  pax: 100, ninos: 10, pan: true,
  platos: [
    { s: 'entrantes', n: 'Ensalada' },
    { s: 'eleccion', n: 'Carrillada' },
    { s: 'eleccion', n: 'Bacalao', c: 30 },
    { s: 'infantil', n: 'Pasta infantil' },
    { s: 'postre', n: 'Tarta', u: 2 },
  ],
};

test('tanda 5: cantidades de evento (60 %, recuento, niños, uds, pan)', () => {
  assert.equal(cantLineaEvento(EVENTO, EVENTO.platos[0]).q, 100);
  assert.deepEqual(cantLineaEvento(EVENTO, EVENTO.platos[1]), { q: 60, uds: false, pct: true });
  assert.equal(cantLineaEvento(EVENTO, EVENTO.platos[2]).q, 30);
  assert.equal(cantLineaEvento(EVENTO, EVENTO.platos[3]).q, 10);
  assert.deepEqual(cantLineaEvento(EVENTO, EVENTO.platos[4]), { q: 200, uds: true, pct: false });
  const filas = filasResumenEventos([EVENTO]);
  assert.ok(filas.some(f => f.n === 'Carrillada' && f.q === 60));
  assert.equal(filasPanEventos([EVENTO], false).at(-1).q, 110);
  const datos = datosEventoFormulario({ ...EVENTO, parts: '1 celíaco\n2 sin pescado', pend: '' });
  assert.deepEqual(datos.parts, ['1 celíaco', '2 sin pescado']);
  assert.equal(datos.platos[2].c, 30);
});

test('tanda 5: menú pegado se lee por secciones con alérgenos', () => {
  const platos = leerMenuTexto('Entrantes\nEnsalada de tomate (1, 7)\nPostre\nTarta de queso');
  assert.deepEqual(platos, [
    { s: 'entrantes', n: 'Ensalada de tomate', a: '1,7' },
    { s: 'postre', n: 'Tarta de queso', a: '' },
  ]);
});

test('tanda 5: gasto por evento separa estimado y apuntado, €/pax', () => {
  const pedidos = [
    { id: 'p1', eventoId: 'ev1', estado: 'enviado', total: 550, importeApuntadoTotal: 500, sinPrecio: 2 },
    { id: 'p2', eventoId: 'ev1', estado: 'enviado', total: 110 },
    { id: 'p3', eventoId: 'ev1', estado: 'preparado', total: 999 },
    { id: 'p4', eventoId: 'otro', estado: 'enviado', total: 999 },
  ];
  const g = gastoEventoCalc(EVENTO, pedidos);
  assert.equal(g.pedidos, 2);
  assert.equal(g.estimado, 660);
  assert.equal(g.apuntado, 500);
  assert.equal(g.porPax, 6);
  assert.equal(g.sinPrecio, 2);
});

test('tanda 5: preparaciones generan tareas y compras como la clásica', () => {
  const prepFichas = [{
    id: 'ensalada', plato: 'Ensalada', clave: 'ensalada', sug: false,
    elab: [
      { n: 'Lavar lechuga', a: 'd1', compra: false },
      { n: 'Vinagreta', a: 'pase', compra: false },
      { n: 'Pan rallado', a: 'd0', compra: true, prov: 'Aldo' },
    ],
  }];
  const datos = {
    eventos: [EVENTO], prepFichas, prepTareas: [], semanaIso: '2026-12-28', centro: 'todos',
  };
  const { tareas, compras, sinFicha } = calcularPreparaciones(datos);
  assert.equal(tareas.find(t => t.n === 'Lavar lechuga').fecha, '2026-12-27');
  assert.equal(tareas.find(t => t.n === 'Vinagreta').pase, true);
  assert.equal(compras[0].n, 'Pan rallado');
  assert.ok(sinFicha.includes('Carrillada'));
  const conEstado = calcularPreparaciones({
    ...datos,
    prepTareas: [{ id: '2026-12-27|lavar lechuga', k: '2026-12-27|lavar lechuga', hecho: true }],
  });
  assert.equal(conEstado.tareas.find(t => t.n === 'Lavar lechuga').hecho, true);
  const atrasadas = tareasAtrasadasCalc(
    { eventos: [EVENTO], prepFichas, prepTareas: [], centro: 'todos' }, '2026-12-28',
  );
  assert.ok(atrasadas.some(t => t.n === 'Lavar lechuga'));
  assert.deepEqual(datosFichaPrep('Ensalada', [{ n: 'Lavar', a: 'd1', compra: false }]).elab,
    [{ n: 'Lavar', a: 'd1', compra: false }]);
});

test('tanda 5: informe de gasto por periodo y hotel', () => {
  const pedidos = [
    { id: 'p1', prov: 'Aldo', centro: 'guadiana', estado: 'enviado', entregaISO: '2026-12-10', total: 100, importeApuntadoTotal: 90, eventoId: 'ev1' },
    { id: 'p2', prov: 'Aldo', centro: 'hotel2', estado: 'enviado', entregaISO: '2026-12-11', total: 50 },
    { id: 'p3', prov: 'Benivaldo', centro: 'guadiana', estado: 'enviado', entregaISO: '2026-11-11', total: 70 },
    { id: 'p4', prov: 'Aldo', centro: 'guadiana', estado: 'preparado', entregaISO: '2026-12-12', total: 999 },
  ];
  const g = gastoPeriodoCalc(pedidos, { periodo: 'mes', centro: 'guadiana', ahora: new Date(2026, 11, 26) });
  assert.equal(g.n, 1);
  assert.equal(g.estimado, 100);
  assert.equal(g.apuntado, 90);
  assert.equal(g.asignados.length, 1);
  const todo = gastoPeriodoCalc(pedidos, { periodo: 'todo', centro: 'todos', ahora: new Date(2026, 11, 26) });
  assert.equal(todo.estimado, 220);
  assert.equal(todo.porProveedor[0].k, 'Aldo');
});

test('tanda 5: panel de hoy suma avisos sin mezclar centros', () => {
  const documentos = [{
    id: 'prov1', cat: 'proveedores', title: 'Aldo', centro: 'guadiana', dias: ['D'],
    productos: [{ n: 'Aceite', p: '40 €', alerta: { antes: '30 €', ahora: '40 €', pct: 33 } }],
  }];
  assert.equal(alertasPrecioCalc(documentos, 'guadiana').length, 1);
  assert.equal(alertasPrecioCalc(documentos, 'hotel2').length, 0);
  const panel = panelHoyCalc({
    eventos: [{ ...EVENTO, fecha: '2026-12-27' }],
    pedidosRaw: [{ id: 'p1', prov: 'Aldo', centro: 'guadiana', estado: 'enviado', entregaISO: '2026-12-27' }],
    compra: [{ id: 'c1', t: 'cebolla', c: 'guadiana', hecho: false }],
    documentos, prepFichas: [], prepTareas: [], hoyIso: '2026-12-27', centro: 'guadiana',
  });
  assert.equal(panel.evs.length, 1);
  assert.equal(panel.recSin.length, 1);
  assert.equal(panel.listaPend.length, 1);
  assert.ok(panel.avisos >= 3);
});

test('tanda 6: papelera según rol y limpieza de 30 días', () => {
  const borrados = {
    documentos: [
      { id: 'd1', title: 'Ficha', borrado: true, borradoPor: 'a@x.es', borradoEn: '2026-12-20T00:00:00Z' },
      { id: 'd2', title: 'Otra', borrado: true, borradoPor: 'b@x.es', borradoEn: '2026-11-01T00:00:00Z' },
      { id: 'd3', title: 'Idea', cat: 'platario-idea', borrado: true, borradoPor: 'a@x.es' },
    ],
    eventos: [{ id: 'e1', cliente: 'Grupo', fecha: '2026-12-01', borrado: true, borradoPor: 'a@x.es' }],
    pedidos: [],
  };
  assert.equal(itemsPapeleraCalc(borrados, { esAdmin: true }).length, 3);
  assert.equal(itemsPapeleraCalc(borrados, { email: 'a@x.es' }).length, 2);
  const viejos = viejosPapelera(itemsPapeleraCalc(borrados, { esAdmin: true }),
    Date.parse('2026-12-26T00:00:00Z'));
  assert.deepEqual(viejos.map(x => x.d.id), ['d2']);
});

test('tanda 6: copia formato 2 compatible y plan de restauración', () => {
  const colecciones = Object.fromEntries(COLECCIONES_COPIA.map(n => [n, []]));
  colecciones.documentos = [{ id: 'd1', title: 'Sopa', cat: 'recetas', createdAt: '2026-12-01T00:00:00.000Z', _pend: true }];
  const copia = construirCopia(colecciones, { email: 'jose@x.es', fecha: '2026-12-26T00:00:00.000Z' });
  assert.equal(copia.app, 'Biblioteca de cocina');
  assert.equal(copia.formato, 2);
  assert.equal(copia.totales.documentos, 1);
  assert.equal('_' in copia.colecciones.documentos[0], false);
  assert.equal(validarCopiaBiblioteca(copia), copia);
  assert.throws(() => validarCopiaBiblioteca({ app: 'Otra', colecciones: {} }), /no parece una copia/);
  const { id, datos } = prepararDocRestauracion(copia.colecciones.documentos[0]);
  assert.equal(id, 'd1');
  assert.ok(datos.createdAt instanceof Date);
  const plan = planRestauracion(copia, { documentos: [{ id: 'd1', title: 'Sopa distinta' }] });
  assert.deepEqual(plan.documentos, { total: 1, nuevos: 0, actualiza: 1, iguales: 0 });
  const planNuevo = planRestauracion(copia, {});
  assert.equal(planNuevo.documentos.nuevos, 1);
});

test('tanda 6: rol y centros visibles', () => {
  assert.equal(textoPermiso({ rol: 'admin', centros: [] }, 'jose@x.es'),
    'jose@x.es · Administrador · Hotel Guadiana y Hotel Cumbria');
  assert.equal(textoPermiso({ rol: 'lectura', centros: ['hotel2'] }, ''),
    'Solo lectura · Hotel Cumbria');
});

test('hoja de la compra acepta foto y PDF', () => {
  assert.equal(esArchivoPdf('hoja.pdf', ''), true);
  assert.equal(esArchivoPdf('hoja', 'application/pdf'), true);
  assert.equal(esArchivoPdf('hoja.jpg', 'image/jpeg'), false);
  assert.equal(esArchivoHojaCompra('hoja.pdf', 'application/pdf'), true);
  assert.equal(esArchivoHojaCompra('hoja.jpg', 'image/jpeg'), true);
  assert.equal(esArchivoHojaCompra('hoja.docx', 'application/msword'), false);
  assert.ok(MAX_PAGINAS_PDF_COMPRA >= 1);
});

test('pedido y albarán aceptan foto y PDF (mismo criterio que la lista)', () => {
  assert.equal(esArchivoFotoOPdf('hoja.pdf', 'application/pdf'), true);
  assert.equal(esArchivoFotoOPdf('ALBARAN.PDF', ''), true);
  assert.equal(esArchivoFotoOPdf('albaran', 'application/pdf'), true);
  assert.equal(esArchivoFotoOPdf('foto.jpg', 'image/jpeg'), true);
  assert.equal(esArchivoFotoOPdf('foto.png', 'image/png'), true);
  assert.equal(esArchivoFotoOPdf('hoja.docx', 'application/msword'), false);
  assert.equal(esArchivoFotoOPdf('hoja.pdf', 'application/pdf'),
    esArchivoHojaCompra('hoja.pdf', 'application/pdf'));
  assert.equal(MAX_PAGINAS_PDF, MAX_PAGINAS_PDF_COMPRA);
  assert.ok(MAX_PAGINAS_PDF >= 1);
});
