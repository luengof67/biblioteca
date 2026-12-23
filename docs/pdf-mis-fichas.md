# PDF de Mis fichas dentro de Biblioteca Platario

- Los 33 PDF viven en el Storage privado de Biblioteca, en
  `archivos/mis-fichas-<nombre>.pdf`. La regla `archivos/{nombre}` de
  `storage.rules` solo deja leer a cuentas en `permitidos`.
- La app pide el PDF con el token de la sesión guardada y lo enseña dentro
  con PDF.js (`public/platario/pdfjs/`, se carga solo al abrir un PDF):
  anterior/siguiente, zoom y «Abrir fuera» como reserva. Sin sesión no se
  abre ninguno. También vale para los PDF ya guardados en Biblioteca
  (`filePath`).
- El paquete cifrado y el flujo de subida usados durante la prueba se
  retiraron antes de fusionar a `main`: en producción los PDF ya están en
  Storage y la app solo los lee.
