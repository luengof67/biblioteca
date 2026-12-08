# Biblioteca · Cocina

Sistema de trabajo de cocina de **Hotel Guadiana** y **Hotel Cumbria**: fichas y
documentos, recetas, proveedores con productos y precios, pedidos por
WhatsApp/correo, lista de la compra compartida, eventos con planning de cocina
y preparaciones con tareas. Incluye un lector con IA que lee recetas de webs,
hojas de compra y menús desde foto o PDF.

## Arquitectura

| Pieza | Dónde | Qué hace |
|---|---|---|
| Web / PWA | `public/index.html` | Toda la app en un solo archivo (JS module, Firebase 10.12.2 desde CDN). Instalable, con caché offline (`public/sw.js`). |
| Datos | Firestore | Colecciones `documentos`, `eventos`, `pedidos`, `compra`, `prepFichas`, `prepTareas` y `permitidos` (cuentas autorizadas). Reglas en `firestore.rules`. |
| Archivos | Firebase Storage | PDF e imágenes en `archivos/` (máx. 100 MB). Reglas en `storage.rules`. |
| Lector IA | `worker/src/index.js` | Cloudflare Worker: extrae recetas, lee hojas de compra, tablas y menús con Anthropic. Solo atiende a cuentas de `permitidos`. |
| Android | Capacitor | La misma web empaquetada (`capacitor.config.json`, APK por GitHub Actions). |
| Windows | `windows/` | Electron que abre la web publicada, con impresión/guardado de PDF. |

Centros: `guadiana` (Hotel Guadiana), `hotel2` (Hotel Cumbria) y `ambos`.

## Acceso, roles y papelera (Fase 1)

Solo entra quien tenga un documento en `permitidos` con su UID como ID. Ese
documento puede llevar dos campos (se crean a mano en la consola de Firebase):

- `rol`: `"admin"` | `"editor"` | `"lectura"`. **Sin campo `rol` = editor**
  (compatibilidad: nadie se queda fuera al desplegar).
  - *admin*: todo, incluido restaurar y borrar definitivamente de la papelera,
    y restaurar copias de seguridad.
  - *editor*: crea y edita; al eliminar, manda a la papelera.
  - *lectura*: solo lee; no puede escribir ni usar el lector con IA.
- `centros`: lista, p. ej. `["guadiana"]`. Vacía o con `"ambos"` = los dos
  centros. Un editor de un solo centro no ve ni toca lo del otro; lo marcado
  como `ambos` solo lo edita quien tenga los dos centros (o un admin).

**Papelera:** eliminar una ficha, evento o pedido ya no borra: marca
`borrado: true` y desaparece de las vistas durante 30 días. Solo un admin
restaura o borra definitivamente (botón «Papelera»); un editor ve lo que él
eliminó. La limpieza de más de 30 días es manual, desde la propia papelera.
La lista de la compra y las preparaciones siguen con borrado directo (son
efímeras).

**Auditoría:** las escrituras principales guardan `creadoPor/creadoEn` y
`editadoPor/editadoEn`; la papelera añade `borradoPor/borradoEn`. En la ficha
se muestra quién hizo la última edición.

**Copia de seguridad:** el botón «Copia» descarga un JSON con **todas** las
colecciones (incluida la papelera). Los archivos de Storage no van dentro,
solo sus rutas. Un admin puede restaurar con «Restaurar copia»: fusiona por
id, nunca borra nada, y acepta también el formato antiguo de solo fichas.

**Contraseña:** en el login, «He olvidado mi contraseña» envía el correo de
restablecimiento de Firebase.

## Despliegue

Todo se despliega solo al hacer push a `main` (GitHub Actions):

- `deploy-firebase.yml`: web + reglas de Firestore y Storage.
- `deploy-worker.yml`: lector IA en Cloudflare (secreto `ANTHROPIC_API_KEY`
  guardado en Cloudflare, no en el repo).
- `build-apk.yml` / `build-windows.yml`: instalables.

Para probar en local: sirve `public/` con cualquier servidor estático
(p. ej. `npx serve public`) — ojo, apuntará al Firebase real salvo que cambies
la configuración. Para reglas, usa el emulador de Firebase
(`firebase emulators:start`) antes de desplegar cambios.

## Vuelta atrás

- **Web y reglas:** revertir el commit en `main` y hacer push; Actions
  republica la versión anterior. Las reglas anteriores no conocen los campos
  nuevos (`rol`, `borrado`, auditoría), pero tampoco los prohíben: los datos
  escritos con la Fase 1 siguen siendo legibles. Eso sí, con las reglas
  antiguas cualquiera en `permitidos` vuelve a poder borrar definitivamente y
  la papelera deja de estar protegida (la app antigua ni la muestra).
- **Worker:** revertir el commit en `worker/` y push.
- **Datos:** restaurar la copia JSON previa (solo admin, fusiona sin borrar).

## Migración de roles (resumen)

1. Haz una copia completa con el botón «Copia» y guárdala fuera.
2. En la consola de Firebase → Firestore → `permitidos`, añade a **tu**
   documento `rol: "admin"` y `centros: ["ambos"]` **antes** de desplegar las
   reglas nuevas. Si no, nadie podrá restaurar ni borrar definitivamente.
3. Asigna rol y centros al resto de cuentas (o déjalas sin rol = editor de
   ambos centros).
4. Si vas a restringir a alguien a un centro, revisa que las fichas/eventos/
   pedidos antiguos tengan campo `centro`: sin él, la app restringida no los
   pedirá y no los verá.
5. Despliega primero la app compatible y después las reglas, y verifica con
   una cuenta de cada rol. Checklist completa en `docs/fase-0-1.md`.
