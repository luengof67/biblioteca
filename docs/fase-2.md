# Fase 2 · Avisos y día a día

- **Panel «Hoy»** al entrar (botón «Hoy» con contador de avisos): eventos de
  hoy y mañana con pax y centro, preparaciones atrasadas y de hoy/mañana,
  pedidos preparados sin enviar, proveedores a los que pedir hoy (reparten
  mañana, con su hora límite tal cual está escrita) y los que reparten hoy,
  alertas de precios y lista de la compra pendiente por centro. Respeta el
  centro elegido arriba y desaparece al buscar.
- **Notificación local opcional**: botón «Activar aviso al abrir la app» en el
  panel. Si el usuario da permiso, al abrir la app (una vez al día) sale una
  notificación con el resumen. Es Notification API local: **no** avisa con la
  app cerrada. El push real requiere FCM (tokens por dispositivo + envío desde
  servidor) y queda como paso posterior.
- **Límite de IA por usuario y día**: el Worker cuenta cada llamada a
  Anthropic en `iaUso/{uid_YYYY-MM-DD}` (fecha de Madrid), escrito con el
  token del propio usuario. Las reglas solo dejan a cada cuenta leer su
  contador e incrementarlo de uno en uno; no se puede reiniciar ni borrar.
  Variable `LIMITE_IA_DIA` en `worker/wrangler.toml` (defecto 60; 0 = sin
  límite). Al llegar al tope responde 429 con un mensaje claro. Si el
  contador falla (red o reglas aún sin desplegar), se deja pasar
  (fail-open) para no tumbar el lector.
- La app muestra «IA hoy: n / límite» en el panel cuando puede leer su
  contador; `/estado` del Worker anuncia el límite.

Orden de despliegue: primero reglas de Firestore (colección `iaUso`), después
Worker y app; si el Worker llega antes que las reglas, el contador falla en
silencio y no bloquea a nadie.
