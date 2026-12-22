# Biblioteca · Cocina

Sistema de trabajo de cocina de **Hotel Guadiana** y **Hotel Cumbria**: fichas y
documentos, recetas, proveedores con productos y precios, pedidos por
WhatsApp/correo, lista de la compra compartida, eventos con planning de cocina
y preparaciones con tareas. Incluye un lector con IA que lee recetas de webs,
hojas de compra y menús desde foto o PDF.

## Arquitectura

| Pieza | Dónde | Qué hace |
|---|---|---|
| Web / PWA | `public/` | `index.html` + `css/app.css` + `js/app.js` (JS module, Firebase 10.12.2 desde CDN) y `js/util.js` con las funciones puras. Instalable, con caché offline (`public/sw.js`). |
| Datos | Firestore | Colecciones `documentos`, `eventos`, `pedidos`, `compra`, `prepFichas`, `prepTareas`, `permitidos` (cuentas autorizadas) e `iaUso` (contador diario de IA). Reglas en `firestore.rules`. |
| Archivos | Firebase Storage | PDF e imágenes en `archivos/` (máx. 100 MB). Reglas en `storage.rules`. |
| Lector IA | `functions/` (+ `worker/` de reserva) | Firebase Function `lectorBiblioteca` (europe-west1) tras `biblioteca-cocina.web.app/lector`: extrae recetas, lee hojas de compra, tablas y menús con Anthropic. Solo atiende a cuentas de `permitidos`. El Worker de Cloudflare queda de reserva porque las operadoras cortan `workers.dev` durante los partidos; la app solo cae a él si `/estado` no responde en Firebase antes de enviar nada. |
| Android | Capacitor | La misma web empaquetada (`capacitor.config.json`, APK por GitHub Actions). |
| Windows | `windows/` | Electron que abre la web publicada, con impresión/guardado de PDF. |
| Biblioteca Platario | `public/platario/` + `fusion/` | App definitiva de platos, recetas, ideas y documentos; web en `/platario/`, Android y Windows propios. Lee Biblioteca en solo lectura con sesión persistente. |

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

## Panel Hoy, avisos y límite de IA (Fase 2)

Al entrar se ve el panel **Hoy** (botón «Hoy» con contador): eventos de hoy y
mañana, preparaciones atrasadas y próximas, pedidos preparados sin enviar,
proveedores a los que pedir hoy, alertas de precios y lista de la compra por
centro. Notificación local opcional al abrir la app (una vez al día, solo si
el usuario la activa); el push con la app cerrada requiere FCM y queda como
paso posterior. El lector cuenta los usos de IA por usuario y día en
`iaUso/{uid_fecha}` con límite `LIMITE_IA_DIA` (defecto 60, 0 = sin límite);
al llegar al tope responde 429 y la app muestra «IA hoy: n / límite».
Detalle en `docs/fase-2.md`.

## Gasto, coste por comensal, alertas y búsqueda en PDF (Fase 3)

**Informe de gasto** (solo admin/editor): pedidos enviados por periodo y
centro, barras por proveedor/centro/mes y pedidos sin asignar aparte. Un
pedido puede asignarse a un evento (`eventoId`, al pedir o desde el
historial) y la tarjeta del evento muestra gasto y **€/pax**. Si un precio
varía un 10 % o más al actualizarlo, queda marcado y sale en el panel Hoy.
Al subir un PDF se extrae su texto (`textoBuscable`, máx. 50.000 caracteres)
y el buscador encuentra palabras de dentro; en PDF antiguos, botón «Indexar
texto». Detalle y limitaciones en `docs/fase-3.md`.

## Mantenimiento (Fase 4)

CSS y JS fuera de `index.html` (`public/css/app.css`, `public/js/app.js`),
funciones puras en `public/js/util.js` con tests `node:test` en `tests/`
(sin dependencias) y workflow `checks.yml` que en push/PR comprueba sintaxis,
JSON, reglas y tests sin desplegar nada. En local: `npm run check` y
`npm test`. Detalle en `docs/fase-4.md`.

## Comprobación de recepción de pedidos

En **Pedidos hechos**, cada pedido se puede comprobar contra lo que llega:
a mano o con **foto del albarán** (Worker `POST /albaran`, cuenta en el límite
diario de IA). Marca OK/falta/sobra/no llegó por línea y avisa si el precio
del albarán difiere del pedido; el estado (*sin comprobar / completo / con
incidencias*) se ve en el historial y en el panel Hoy, y con faltas se puede
copiar o enviar por WhatsApp una reclamación ya compuesta. Se guarda en
`pedidos/{id}.recepcion` y se puede corregir reabriéndola. Detalle en
`docs/recepcion-pedidos.md`.

## Biblioteca Platario

Fusiona Platario, Ideario de cocina y Mis fichas y PDFs en una sola app:
336 platos de Platario, ideas y documentos exportados de los espacios, platos
del inventario, webs y lectura en vivo de las recetas/documentos de Biblioteca.
Entras una vez y la sesión se renueva sola en el aparato; esta app no escribe
en Firestore ni Storage. Web:
https://biblioteca-cocina.web.app/platario/ · Android/Windows: release
`biblioteca-platario-descargas`. Detalle en
`docs/fusion-platario-biblioteca.md`.

## Despliegue

Todo se despliega solo al hacer push a `main` (GitHub Actions):

- `deploy-firebase.yml`: web + reglas de Firestore y Storage + lector IA
  (`functions:lectorBiblioteca`; secreto `ANTHROPIC_API_KEY` de Firebase
  Functions, creado desde el PC antes de fusionar; requiere plan Blaze).
- `deploy-worker.yml`: lector IA en Cloudflare (secreto `ANTHROPIC_API_KEY`
  guardado en Cloudflare, no en el repo).
- `build-apk.yml` / `build-windows.yml`: instalables de Biblioteca.
- `biblioteca-platario.yml`: checks, Android, Windows y release fija de
  Biblioteca Platario; su web la publica `deploy-firebase.yml` en `/platario/`.

Para probar en local: sirve `public/` con cualquier servidor estático
(p. ej. `npx serve public`) — ojo, apuntará al Firebase real salvo que cambies
la configuración. Para reglas, usa el emulador de Firebase
(`firebase emulators:start`) antes de desplegar cambios. Antes de subir:
`npm run check && npm test`.

**Orden recomendado al desplegar las fases 2-4 de golpe:** primero asignar el
rol `admin` a tu cuenta (Fase 1), después reglas de Firestore, Worker y app.
Como todo va en el mismo push a `main`, los workflows corren en paralelo: el
contador de IA está hecho para fallar en silencio (fail-open) si el Worker
llega antes que las reglas, y la app antigua ignora los campos nuevos.

## Vuelta atrás

- **Web y reglas:** revertir el commit en `main` y hacer push; Actions
  republica la versión anterior. Las reglas anteriores no conocen los campos
  nuevos (`rol`, `borrado`, auditoría), pero tampoco los prohíben: los datos
  escritos con la Fase 1 siguen siendo legibles. Eso sí, con las reglas
  antiguas cualquiera en `permitidos` vuelve a poder borrar definitivamente y
  la papelera deja de estar protegida (la app antigua ni la muestra).
- **Lector:** revertir el commit en `functions/`/`public/` y push (la app
  vuelve sola al Worker de reserva si Firebase no responde). Worker:
  revertir el commit en `worker/` y push.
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
