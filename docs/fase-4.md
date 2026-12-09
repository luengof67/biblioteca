# Fase 4 · Mantenimiento sin reescritura

## Qué se ha hecho

- **CSS y JS fuera de `index.html`**: `public/css/app.css` (los tres bloques
  `<style>` concatenados en el mismo orden de cascada) y `public/js/app.js`
  (el módulo completo). Es seguro con el despliegue actual: Firebase Hosting
  sirve `public/`, el workflow del APK copia `public/` a `www/` y Electron
  carga la URL publicada. `index.html` queda como estructura (~700 líneas).
- **Service worker** (`biblioteca-v5`): cachea también CSS/JS y los sirve en
  red-primero (como el HTML) para no mezclar un index nuevo con código viejo;
  sin conexión cae a la copia guardada. `firebase.json` pone `no-cache`
  también al CSS.
- **Funciones puras en `public/js/util.js`**: escape/normalización, WhatsApp,
  números e importes, precios y variación/alerta, cantidades de recetas y
  validación de copias. `app.js` las importa; comportamiento idéntico.
  `public/js/package.json` y `worker/package.json` declaran
  `"type": "module"` para que Node pueda comprobar e importar esos archivos
  (en el navegador y en Cloudflare no cambia nada).
- **Tests sin dependencias** (`node:test`, `npm test`): 13 casos sobre
  `util.js` y el Worker con `fetch` simulado (límite de IA, 429, legacy sin
  rol, lectura sin IA). No tocan Firebase ni Anthropic de verdad.
- **CI** (`.github/workflows/checks.yml`): en push a main y en PR corre
  `npm run check` (sintaxis de app/util/sw/worker/windows, JSON válidos,
  llaves de reglas equilibradas y colecciones cubiertas, referencias de
  index.html y sw.js existentes) y `npm test`. No despliega nada; los
  workflows de despliegue y del APK quedan como estaban.

## Qué no se ha hecho (a propósito)

- No se ha partido `app.js` por áreas (proveedores/eventos/preparaciones):
  son ~4.600 líneas con mucho estado compartido y partirlo sin poder probar
  contra Firebase real es el cambio con más riesgo de regresión. Queda como
  trabajo futuro, área a área, con los tests y el CI ya puestos.
- Las reglas de Firestore no se ejecutan en CI (haría falta el emulador de
  Firebase y Java): solo se comprueba estructura básica. Antes de desplegar
  reglas nuevas, probarlas con `firebase emulators:start` si se puede.

## Límites conocidos y pasos posteriores

- **Push real (FCM)**: avisos con la app cerrada; hoy la notificación es
  local al abrir la app.
- **Copia de Storage**: la copia JSON guarda rutas, no los archivos; falta
  una copia programada del bucket.
- **OCR** para PDF escaneados sin capa de texto (hoy no se indexan).
- **Índice de búsqueda** de verdad si `textoBuscable` crece mucho: hoy viaja
  con cada ficha (tope 50.000 caracteres).
- Partir `app.js` por áreas y tests de reglas con emulador.
