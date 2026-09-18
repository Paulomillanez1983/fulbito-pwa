# 05 - Auditoria Ciega

Fecha: 2026-07-28
URL auditada: https://fulbito-pwa.vercel.app

## Metodo
Revision automatizada no logueada en mobile Pixel 5 y desktop 1365x900. No se inspecciono codigo funcional, no se hicieron pagos, mensajes ni invitaciones reales.

## Evidencia
- audit/screenshots/blind-mobile-pixel-home.png
- audit/screenshots/blind-mobile-pixel-inicio.png
- audit/screenshots/blind-mobile-pixel-partidos.png
- audit/screenshots/blind-desktop-home.png
- audit/screenshots/blind-desktop-inicio.png
- audit/screenshots/blind-desktop-partidos.png
- audit/screenshots/probe-mobile-amistoso.png
- audit/screenshots/probe-mobile-torneos.png
- audit/screenshots/probe-mobile-canchas.png
- audit/screenshots/probe-mobile-continuar-con-google.png
- audit/data/blind-audit-results.json
- audit/data/blind-task-probes.json
- audit/logs/blind-mobile-pixel-console.json
- audit/logs/blind-desktop-console.json

## Hallazgos iniciales
No se detectaron errores criticos de consola ni requests fallidos en la portada publica. La app carga en mobile y desktop.

Si aparecieron fricciones de UX en la primera decision del usuario:

1. `BA-001` - Las acciones principales `Amistoso`, `Torneos` y `Continuar con Google` redirigen directo a Google OAuth. La URL de retorno conserva la intencion (`start=friendly`, `start=tournament`, `role=player/organizer/captain`), pero el usuario sale de Fulbito antes de recibir una explicacion clara de por que se loguea y que va a ocurrir despues.
2. `BA-002` - Hay inconsistencia de lenguaje entre `Torneos` en la portada y `Torneo` en la barra inferior. Es menor visualmente, pero afecta comprension en una app que necesita guiar roles y caminos.
3. `BA-003` - El CTA publico `Canchas` no produjo cambio perceptible de URL ni de texto visible durante la prueba automatizada. Para el usuario parece que el boton no hizo nada.

## Lectura ciega
La primera pantalla se entiende visualmente como app deportiva premium. El problema principal no es estetico, sino de orientacion: la home ofrece caminos correctos, pero el salto a login es demasiado brusco para tareas con contexto distinto como crear torneo, crear amistoso o buscar canchas.

## Siguiente paso
Completar walkthrough manual por rol y tareas: crear torneo, crear equipo, fichar jugador, registrar cancha gratis/pro, sponsor, admin y notificaciones, usando usuarios de prueba.
