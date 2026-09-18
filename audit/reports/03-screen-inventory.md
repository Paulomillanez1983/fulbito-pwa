# 03 - Inventario de Pantallas

## Alcance
Inventario inicial ciego, sin login, sobre produccion publicada.

## Pantallas registradas
| ID | Pantalla | Estado | Evidencia | Observacion |
|---:|---|---|---|---|
| 1 | Home publica mobile | No logueado | `audit/screenshots/blind-mobile-pixel-home.png` | CTAs principales visibles: Continuar con Google, Amistoso, Torneos, Canchas. |
| 2 | Inicio mobile | No logueado | `audit/screenshots/blind-mobile-pixel-inicio.png` | Repite portada. |
| 3 | Partidos mobile | No logueado | `audit/screenshots/blind-mobile-pixel-partidos.png` | Redirige a OAuth. |
| 4 | Home publica desktop | No logueado | `audit/screenshots/blind-desktop-home.png` | Layout desktop carga sin errores visibles. |
| 5 | Inicio desktop | No logueado | `audit/screenshots/blind-desktop-inicio.png` | Repite portada. |
| 6 | Partidos desktop | No logueado | `audit/screenshots/blind-desktop-partidos.png` | Redirige a OAuth. |
| 7 | CTA Amistoso | No logueado | `audit/screenshots/probe-mobile-amistoso.png` | Redirige a Google con retorno `start=friendly`. |
| 8 | CTA Torneos | No logueado | `audit/screenshots/probe-mobile-torneos.png` | Redirige a Google con retorno `start=tournament`. |
| 9 | CTA Canchas | No logueado | `audit/screenshots/probe-mobile-canchas.png` | No se percibe cambio. |
| 10 | CTA Continuar con Google | No logueado | `audit/screenshots/probe-mobile-continuar-con-google.png` | Redirige a Google con rol player. |

## Pendiente
Faltan pantallas autenticadas por rol: jugador, creador de equipo, organizador, cancha, sponsor, admin, notificaciones, pagos manuales y flujos de invitacion. No se auditaron todavia porque el protocolo pide primero relevamiento ciego no invasivo.
