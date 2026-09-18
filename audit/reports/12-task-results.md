# Resultados por tarea

| ID | Tarea ciega | Resultado | Evidencia | Severidad |
|---|---|---|---|---|
| T-001 | Descubrir que es Fulbito | Parcialmente logrado | Home comunica futbol, fixture, tabla, canchas | Media |
| T-002 | Organizar amistoso | Login correcto, contexto abrupto | `next=/app?start=friendly#friendly` | Media |
| T-003 | Crear torneo | Login correcto, contexto abrupto | `next=/app?start=tournament#pro` | Media |
| T-004 | Entrar como jugador general | Login correcto | `next=/app&role=player` | Baja |
| T-005 | Abrir Canchas desde home | No se percibio cambio | URL siguio `/` | Alta |
| T-006 | Diferenciar torneo vs amistoso | Mejorable | Ambos existen pero faltan pantallas puente | Media |
| T-007 | Comprender pago manual | Pendiente autenticado | Codigo tiene payment cards | Media |
| T-008 | Comprender Mercado Pago | Riesgo de copy | Codigo mezcla proximamente/activo | Media |
| T-009 | Admin aprueba pagos | Pendiente con datos test | Paneles existen | Media |
| T-010 | PWA offline basica | Base existe | `manifest.ts`, `sw.js` | Baja |

## Nota metodologica
Las tareas que requieren login, pago o envio real quedaron como pendientes controlados por la restriccion de no generar efectos reales. No se reportan como bugs confirmados, sino como flujos que requieren sandbox.
