# Prueba: Pedido y albarán desde PDF

Jose se topó con que la Lista de la compra solo aceptaba imagen; se
arregló y la definitiva 1.0.9 ya acepta «Foto o PDF de hoja». Quedaban
dos lectores solo con imagen, y esta prueba los iguala:

- «Pedido desde foto o PDF» (botón de la barra superior): el selector
  acepta foto o PDF de la hoja de compra.
- «Foto o PDF del albarán» (dentro de Recepción de un pedido): el
  selector acepta foto o PDF del albarán.
- Cada página del PDF se convierte a imagen JPEG en el aparato con el
  PDF.js que ya trae la app (`imagenesDesdeArchivo`, el mismo mecanismo
  de la lista de la compra) y la lee el lector IA existente (`/compra`
  para el pedido, `/albaran` para el albarán), en orden: una lectura IA
  por página, máximo 15 páginas. Si una página falla, se avisa y se
  sigue con las demás.
- Lo leído se revisa línea a línea antes de guardar, como con la foto.
  Nada se guarda sin pulsar el botón de cada pedido / «Guardar
  recepción».
- Sin cambios de servidor, reglas de Firebase, formatos de datos ni
  límite IA (60/día; cada página cuenta como una lectura, igual que
  una foto).

Con esto ya no queda ningún lector de Platario que pida solo imagen:
documentos, recetas, tarifas/catálogos y lista de la compra ya
aceptaban PDF.
