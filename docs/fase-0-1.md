# Fase 0 + Fase 1 · Checklist de despliegue seguro

Roles por centro, papelera de 30 días, auditoría, copia completa/restauración
y recuperación de contraseña. **Nada de esto está desplegado**: esta guía es
para cuando Jose revise la rama `fase-0-1-seguridad` y decida subirla.

## Fase 0 · Antes de tocar nada

- [ ] Con la app actual, pulsa **«Copia»** y guarda el JSON fuera del móvil
      (correo, Drive…). Con la app nueva la copia ya es completa; si despliegas
      primero la app, haz la copia completa antes de tocar reglas.
- [ ] Anota qué cuentas hay en Firestore → `permitidos` y qué rol y centros
      tendrá cada una. Decide quién es **admin** (al menos Jose).
- [ ] Revisa fichas/eventos/pedidos antiguos sin campo `centro`: una cuenta
      restringida a un centro no los verá. Ponles centro en la consola o
      editándolos desde la app.
- [ ] Trabaja en rama; no despliegues reglas un día de servicio grande.

## Orden de despliegue (importante)

1. **Primero los roles en la consola** (sin desplegar nada):
   - Firestore → `permitidos` → tu documento: añade `rol` = `"admin"` (texto)
     y `centros` = `["ambos"]` (lista con un texto).
   - Al resto: `rol` = `"editor"` o `"lectura"` y `centros` =
     `["guadiana"]`, `["hotel2"]` o `["ambos"]`. Quien no tenga campos sigue
     como editor de ambos centros, igual que hasta ahora.
   - Esto es seguro con la app y reglas actuales: ignoran los campos nuevos.
2. **Después la app** (push de `public/` a `main`): la app nueva funciona con
   las reglas antiguas; la papelera ya marca `borrado` y oculta, aunque el
   borrado definitivo aún no esté protegido por reglas.
3. **Después las reglas** (`firestore.rules` y `storage.rules`) y el
   **Worker** (`worker/`). Desde este momento:
   - solo admin borra definitivamente y restaura;
   - `lectura` no escribe ni usa IA;
   - cada cuenta solo ve/toca sus centros;
   - en Storage, borrar archivos exige admin (o cuenta antigua sin rol).

> ⚠️ Si despliegas las reglas **antes** de asignarte `rol: "admin"`, nadie
> podrá restaurar ni borrar definitivamente hasta que lo asignes en consola.
> No se pierde nada, pero la papelera queda bloqueada.

## Verificación tras desplegar

- [ ] Como admin: eliminar una ficha de prueba → aparece en Papelera →
      restaurar → vuelve. Eliminar de nuevo → borrado definitivo.
- [ ] Como editor: eliminar una ficha → va a papelera; no puede restaurar ni
      borrar definitivo; ve en la papelera solo lo suyo.
- [ ] Como lectura: no ve botones de añadir/importar; no puede guardar; el
      lector IA responde que su cuenta es de solo lectura.
- [ ] Cuenta de un solo centro: no ve fichas/eventos/pedidos del otro; sí los
      marcados «ambos» (pero no puede editarlos si solo tiene un centro).
- [ ] «Copia» descarga el JSON completo; «Restaurar copia» (admin) con ese
      mismo archivo termina con el informe por colección y sin duplicar.
- [ ] «He olvidado mi contraseña» envía el correo de restablecimiento.
- [ ] Pedidos, eventos, lista de la compra y preparaciones siguen como antes.

## Vuelta atrás

- Revertir el commit en `main` y push: Actions republica web y reglas
  anteriores. Los datos nuevos (`borrado`, auditoría) no rompen la app
  antigua, pero lo que esté en la papelera **volverá a verse** en las listas
  (la app antigua no filtra `borrado`) y cualquiera en `permitidos` podrá
  borrar definitivamente otra vez.
- Si algo salió mal con datos: restaurar la copia JSON previa (fusiona por
  id, no borra nada de lo creado después).

## Fuera de alcance en esta fase

- Limpieza automática de la papelera (sin Cloud Functions): es manual, botón
  en la papelera para lo de más de 30 días.
- Papelera para lista de la compra y preparaciones: borrado directo, como
  hasta ahora.
- Copia de los archivos de Storage: el JSON guarda las rutas, no los archivos.
- Avisos/notificaciones, gasto por proveedor y búsqueda en PDF: fases 2 y 3.
