# Fulbito - resumen ejecutivo de usabilidad

Fecha: 2026-07-28
Modo: auditoria quirurgica, sin cambios de producto, sin commit y sin deploy.
URL auditada: https://fulbito-pwa.vercel.app

## Veredicto
Fulbito ya tiene una identidad visual fuerte y una direccion de producto clara: futbol barrial con sensacion premium, PWA, roles, torneos, amistosos, canchas y monetizacion. La UI transmite marca y energia. El punto debil no es visual, sino de claridad operativa: un usuario nuevo todavia puede perder contexto al pasar de la portada al login o al no entender por que camino debe entrar.

## Calificacion actual
- UI visual: 8.2 / 10
- UX y comprension inicial: 7.0 / 10
- Confiabilidad funcional percibida: 7.5 / 10
- PWA/offline basico: 8.0 / 10
- Admin/operacion: 7.7 / 10
- Preparacion comercial: 8.0 / 10

## Lo mas fuerte
- La app comunica futbol, competencia y barrio con identidad propia.
- La pantalla inicial permite reconocer tres caminos importantes: Amistoso, Torneos y Canchas.
- El sistema contempla pagos manuales, Mercado Pago en estado progresivo, admin, canchas, publicidad, torneos y beneficios.
- Hay service worker, manifest y rutas de PWA.
- El panel admin ya esta segmentado en areas importantes: pagos, torneos, canchas, publicidad y precios.

## Riesgos principales
1. La experiencia publica manda a Google demasiado pronto en acciones principales. El usuario pierde contexto antes de ver que va a crear.
2. El CTA de Canchas desde home no mostro cambio perceptible en la prueba ciega, aunque el codigo apunta a `/app?start=venues`.
3. La terminologia alterna entre Torneo y Torneos; para usuarios nuevos eso parece menor, pero aumenta friccion mental.
4. Mercado Pago aparece en varias capas del sistema. Si para usuarios esta en modo Proximamente, el texto debe ser consistente para no prometer pago activo.
5. No se pudo validar completamente el flujo autenticado real sin cuenta de prueba controlada ni acciones con efectos reales.

## Prioridad recomendada
- P1: arreglar el enrutamiento/feedback de Canchas desde home.
- P1: agregar pantalla puente contextual antes/despues de Google para Amistoso y Torneo.
- P1: probar invitaciones torneo -> equipo -> jugador con cuentas de prueba aisladas.
- P2: unificar lenguaje: usar Torneo en singular para seccion, Crear torneo para accion, Mis torneos para listado.
- P2: fijar copy y estado real de Mercado Pago: Proximamente, laboratorio interno o habilitado.

## Conclusion
Fulbito esta visualmente cerca de una app vendible, pero todavia necesita bajar carga cognitiva y cerrar evidencia funcional en los flujos con login, pagos e invitaciones. La app no esta rota en la portada, pero aun no esta 10/10 para usuarios nuevos porque algunos caminos no explican suficientemente que pasara despues.
