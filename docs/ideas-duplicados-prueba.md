# Guardar ideas y sincronizar duplicados (prueba)

Rama `prueba/ideas-duplicados`. No toca producción: ni web, ni reglas
desplegadas, ni release definitiva. Instalables `.prueba` al lado de la
definitiva.

## Qué hace
- **Añadir idea** (botón arriba) y, dentro de cada idea, **Guardar idea** /
  **Marcar favorita**. Se guarda con la sesión de Biblioteca y aparece en
  móvil, PC y web. La copia guardada sustituye a la incluida/importada con
  la misma clave, sin duplicarla en la lista.
- **Duplicados**: tocar «Manda la primera / segunda / Conservar ambas» guarda
  la decisión con la sesión; se ve en los otros aparatos. No fusiona, no
  borra ni oculta ninguna ficha. Las decisiones locales anteriores de ese
  aparato se suben al entrar si aún no están sincronizadas.

## Cómo se guarda (sin desplegar reglas nuevas)
Como documentos internos de la colección `documentos` con categoría
`platario-idea` / `platario-duplicado` y centro vacío. Con las reglas ya
desplegadas: solo cuentas en `permitidos` leen y solo admin/editor
escriben. La Biblioteca clásica los oculta (filtro `platario-` en esta rama;
en producción aún se verían en «Todas» hasta fusionar).
`firestore.rules` en esta rama añade validación estricta de esos campos;
se desplegará solo al fusionar a `main` con el sí de Jose.

## Antes de fusionar
- Restaurar identidad definitiva (paquete y nombres sin `.prueba`).
- Retirar el workflow de prueba y su prerelease.
- Jose prueba: guardar una idea en un aparato y verla en otro; marcar una
  decisión de duplicado y verla en el otro.
