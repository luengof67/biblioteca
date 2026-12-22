# PDF de Mis fichas dentro de Biblioteca Platario (prueba)

Rama `prueba/pdf-mis-fichas`. Producción no se toca: ni web, ni reglas, ni lector.

- Los 33 PDF viven en el Storage privado de Biblioteca, en
  `archivos/mis-fichas-<nombre>.pdf`. La regla `archivos/{nombre}` de
  `storage.rules` solo deja leer a cuentas en `permitidos`.
- En el repo viajan cifrados (`datos/pdfs-mis-fichas.tgz.enc`, AES-256-GCM;
  clave en el secreto de GitHub `PDF_MIS_FICHAS_KEY`). La CI de la rama los
  descifra y los sube con la cuenta de servicio. Antes de fusionar a main
  hay que retirar el paquete cifrado y este flujo de subida: en definitivo
  los PDF ya están en Storage y la app solo los lee.
- La app pide el PDF con el token de la sesión guardada y lo enseña dentro
  con PDF.js (`public/platario/pdfjs/`, se carga solo al abrir un PDF):
  anterior/siguiente, zoom y «Abrir fuera» como reserva. Sin sesión no se
  abre ninguno. También vale para los PDF ya guardados en Biblioteca
  (`filePath`).
- Instalables de prueba con paquete `.prueba`, al lado de la definitiva,
  en la prerelease `biblioteca-platario-pdf-prueba`. Web de prueba: la
  misma carpeta `public/platario` servida en local; la web de producción
  no cambia hasta fusionar con el sí de Jose.
