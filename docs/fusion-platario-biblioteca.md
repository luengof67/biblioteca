# Biblioteca Platario (definitiva)

Fusión aprobada por Jose el 23 de diciembre de 2026. Sustituye a Platario, Ideario de cocina y Mis fichas y PDFs; Biblioteca · Cocina sigue siendo la app de equipo para proveedores, pedidos, compra, eventos y preparaciones.

- **Platos:** catálogo de Platario (336 platos) y platos del inventario de Mis fichas.
- **Recetas / Fichas y Documentos:** lectura en vivo de la colección `documentos` de Biblioteca tras iniciar sesión una vez; la sesión se renueva sola en el aparato. Esta app no escribe en Firestore ni Storage.
- **Ideas:** copia exportada de Ideario incluida en `public/platario/datos-espacios.json`, con estado y favoritos tal cual. El rastreo diario deja de alimentar Ideario al retirarse el espacio.
- **Mis fichas y PDFs:** documentos, platos y webs exportados e incluidos en `datos-espacios.json`. Los PDF originales quedan en la copia de seguridad entregada a Jose; no se publican en este repositorio público ni en la web.
- **Duplicados por revisar:** cruza fuentes por título parecido. La decisión («manda…» / «conservar ambas») solo se guarda en el aparato; no fusiona ni borra fichas.
- **Web:** https://biblioteca-cocina.web.app/platario/
- **Android/Windows:** release fija `biblioteca-platario-descargas`, paquete `com.joseluengo.bibliotecaplatario`.

Sin migración de formatos: Biblioteca conserva su Firebase y colecciones; Platario queda archivado en GitHub sin borrar código.
