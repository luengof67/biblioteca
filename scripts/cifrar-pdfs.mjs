// Cifra/descifra el paquete de PDF de Mis fichas (AES-256-GCM).
// La clave vive solo en el secreto de GitHub PDF_MIS_FICHAS_KEY; el paquete
// cifrado puede viajar en el repo público sin publicar los PDF.
// Uso: PDF_MIS_FICHAS_KEY=... node scripts/cifrar-pdfs.mjs cifrar|descifrar entrada salida
import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';

const [modo, entrada, salida] = process.argv.slice(2);
const clave = Buffer.from(process.env.PDF_MIS_FICHAS_KEY || '', 'base64');
if (clave.length !== 32) throw new Error('Falta PDF_MIS_FICHAS_KEY (32 bytes en base64)');
const datos = readFileSync(entrada);
if (modo === 'cifrar') {
  const iv = randomBytes(12);
  const c = createCipheriv('aes-256-gcm', clave, iv);
  const cifrado = Buffer.concat([c.update(datos), c.final()]);
  writeFileSync(salida, Buffer.concat([iv, c.getAuthTag(), cifrado]));
} else if (modo === 'descifrar') {
  const iv = datos.subarray(0, 12), tag = datos.subarray(12, 28);
  const d = createDecipheriv('aes-256-gcm', clave, iv);
  d.setAuthTag(tag);
  writeFileSync(salida, Buffer.concat([d.update(datos.subarray(28)), d.final()]));
} else throw new Error('Modo: cifrar | descifrar');
console.log(modo, entrada, '->', salida);
