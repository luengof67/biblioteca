# Prueba: Lista de la compra desde PDF

Jose no podía hacer la lista de la compra a partir de un PDF: el selector
solo pedía imagen.

- El selector de la hoja acepta foto(s) y PDF (también al añadir otra hoja).
- Cada página del PDF se convierte a imagen JPEG en el aparato con el
  PDF.js que ya trae la app y la lee el lector IA existente (`/compra`),
  igual que una foto: una lectura IA por página, máximo 15 páginas.
- Lo leído se revisa línea a línea antes de guardar, como con la foto.
  Nada se guarda sin pulsar el botón.
- Sin cambios de servidor, reglas ni formatos.

Otros lectores de Platario: documentos y recetas ya aceptan PDF;
«Pedido desde foto» y la foto del albarán en recepción siguen solo con
imagen (no se han tocado en esta prueba).
