# Fulbito Arena — cómo está compuesta la aplicación

Actualizado: 22/10/2026. Este documento describe qué hay, dónde vive y cómo se conecta. No incluye claves.

---

## 1. Vista general

```
   Persona (celular / computadora)
              │
              ▼
   ┌──────────────────────────┐
   │  Next.js 16 (Vercel)     │   la app y el panel
   │  fulbitoarena.com.ar     │
   └────────────┬─────────────┘
                │
    ┌───────────┼────────────────┬──────────────┐
    ▼           ▼                ▼              ▼
 Supabase   Mercado Pago       Kick         Meta (Facebook /
 auth, DB,  pagos y cobros   transmisión    Instagram)
 storage                                     │
                                             ▲
                                             │
                              ┌──────────────┴───────────────┐
                              │  Motor de redes (GitHub      │
                              │  Actions, corre sin PC)      │
                              └──────────────┬───────────────┘
                                             │
                              ┌──────────────▼───────────────┐
                              │  Cloudflare Workers AI       │
                              │  imagen del día (flux-2)     │
                              └──────────────────────────────┘
```

## 2. La aplicación

| Zona | Ruta | Qué hace |
|---|---|---|
| Entrada | `/` y `/app` | La app. Abre directo desde Facebook e Instagram, sin pantalla previa |
| Acceso | `/auth/start` | Login con Google. Si viene de una ventana interna de Meta, salta al navegador del teléfono |
| Panel | `/admin` | Usuarios, canchas, torneos, profesores, precios, publicidad, tiendas, correos |
| Cobros | `/admin/pagos` y `/api/admin/grants` | Acreditar un beneficio a mano, incluso sin equipo creado |
| Canchas | `/canchas`, `/mis-canchas` | Búsqueda, horarios, publicación de turnos |
| Clubes | `/club`, `/federacion` | Afiliación, cuerpo técnico, invitaciones a equipos |
| Invitaciones | `/c/[code]`, `/e/[slug]`, `/f/[code]`, `/i/[code]` | Links para sumarse a un club, equipo, fixtura o invitación |
| Transmisión | `/obs/[matchId]`, `/api/live/*` | Integración con Kick para transmitir partidos |
| Legal | `/consentimiento/[token]`, `/eliminar-cuenta` | Consentimiento y baja de cuenta |

## 3. Datos

Supabase concentra todo: **login** (Google), **base** y **archivos**.

Tablas que sostienen el negocio:
- `payment_requests` — cada pago, con su estado y a qué apunta (`target_id`, que puede ser nulo).
- `account_entitlements` — el beneficio vigente de una persona o un equipo.
- Equipos, torneos, canchas, horarios, clubes, profesores y publicidad.

Archivos: bucket `social`, donde el motor deja las imágenes antes de publicarlas.

## 4. Pagos

- Cobro con **Mercado Pago**.
- Reconciliación automática por cron y manual desde el panel.
- Acreditación administrativa: busca a la persona por email y le otorga el beneficio. Si todavía no tiene equipo, queda como **crédito pendiente** y se engancha al primero que cree.
- Un beneficio ya vigente no se vuelve a acreditar: avisa "ya tiene".

## 5. Motor de redes

Corre en **GitHub Actions**, sin depender de ninguna computadora encendida. Tres trabajos:

| Trabajo | Cuándo | Qué hace |
|---|---|---|
| `preparar` | 00:01 (hora argentina) | Sortea el horario del día, elige el tema (clima y diarios), genera la imagen con IA, arma las tres láminas y el reel con música |
| `publicar` | cada hora a los :05 | Publica si es la hora sorteada. Si la hora pasó y no salió, recupera |
| `medir` | 23:30 | Guarda el rendimiento de lo publicado |

Qué publica cada pieza:
- **Instagram**: carrusel de tres láminas, reel con música y historia.
- **Facebook**: una sola imagen y reel. Una sola porque el collage de tres fotos recorta el texto en el celular.

Reglas que ya están puestas:
- El enlace no va en el texto: en Facebook va en el primer comentario, en Instagram manda a la biografía.
- El sello **GRATIS** aparece siempre en las piezas de organizador, club, escuela, federación, cancha y profe, con tres formas distintas para no repetirse.
- La foto no se repite: se bloquean las últimas doce. La música tampoco: rota entre las pistas disponibles sin repetir hasta agotarlas.
- Si la IA falla o se acaba el cupo, publica con la biblioteca de fotos. Nunca se queda sin post.

## 6. Integraciones y dónde viven las claves

| Servicio | Para qué | Dónde está la clave |
|---|---|---|
| Supabase | base, login, archivos | Vercel y GitHub Secrets |
| Mercado Pago | cobros | Vercel |
| Meta (Facebook e Instagram) | publicar, comentar | GitHub Secrets y `.env.local` |
| Cloudflare Workers AI | imagen del día | GitHub Secrets y `.env.local` |
| Kick | transmisión | Vercel |

Las claves de Meta son de un **usuario del sistema** de Business Manager: no caducan y tienen nueve permisos, incluidos los de comentar y subir videos.

## 7. Tareas programadas en Vercel

| Ruta | Horario |
|---|---|
| `/api/cron/calentar-placas` | 06:00 |
| `/api/notifications/dispatch` | 09:00 |
| `/api/admin/notifications/renewals` | 12:00 |
| `/api/payments/mercadopago/reconcile-checkouts` | 12:10 |
| `/api/cron/push` | 12:30 |

## 8. Estado al 22/10/2026

Probado de punta a punta y funcionando:
- Publicación en Instagram: carrusel, reel e historia.
- Publicación en Facebook: imagen y comentario con el enlace.
- Carga de reel en Facebook: verificada en borrador (abre sesión, sube y cierra).
- Comentarios por API en las dos redes.

Pendiente de verificar en una pasada real:
- El reel publicado en Facebook (la mecánica está probada, falta verlo en el feed).
- La imagen generada con IA dentro del flujo diario (el cupo se agota con las pruebas; se renueva cada día).
