# Guardar ideas y sincronizar duplicados

Definitivo en Biblioteca Platario (aprobado por Jose el 23 dic 2026).

## Qué hace
- **Añadir idea** (botón arriba) y, dentro de cada idea, **Guardar idea** /
  **Marcar favorita**. Se guarda con la sesión de Biblioteca y aparece en
  móvil, PC y web. La copia guardada sustituye a la incluida/importada con
  la misma clave, sin duplicarla en la lista.
- **Duplicados**: tocar «Manda la primera / segunda / Conservar ambas» guarda
  la decisión con la sesión; se ve en los otros aparatos. No fusiona, no
  borra ni oculta ninguna ficha. Las decisiones locales anteriores de ese
  aparato se suben al entrar si aún no están sincronizadas.

## Cómo se guarda
Como documentos internos de la colección `documentos` con categoría
`platario-idea` / `platario-duplicado` y centro vacío. Solo cuentas en
`permitidos` leen y solo admin/editor escriben; `firestore.rules` valida
estrictamente esos campos. La Biblioteca clásica los oculta (filtro
`platario-`).
