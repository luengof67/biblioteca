# Fusión Platario + Biblioteca + Ideario + Mis fichas (prueba)

Rama `prueba/fusion-platario-biblioteca`. No despliega producción ni migra o borra datos.

- **Platos:** catálogo de Platario (336 platos) incluido como fuente de solo lectura y platos de copias importadas.
- **Recetas / Fichas y Documentos:** lectura en vivo de la colección `documentos` de Biblioteca tras iniciar sesión; la prueba no escribe en Firestore ni Storage.
- **Ideas:** copia JSON de Platario/Ideario importada en el aparato. El rastreo diario sigue dejando novedades en Ideario «Por revisar»; esta prueba no marca favoritos.
- **Mis fichas y PDFs:** se incorpora importando su copia JSON (`documents`, `dishes`, `links` o nombres equivalentes). El espacio no se retira.
- **Duplicados por revisar:** cruza fuentes por título parecido. La decisión («manda…» / «conservar ambas») solo se guarda en el aparato; no fusiona ni borra fichas.
- Instalables separados Android/Windows, paquete `com.joseluengo.bibliotecaplatario.prueba`, prerelease `fusion-platario-prueba`.

Pendiente antes de definitiva: acceso directo y sincronizado a ideas de Platario/Ideario y a Mis fichas sin importar copia, edición en una sola fuente, revisión de duplicados con Jose y prueba con su sesión/datos reales.
