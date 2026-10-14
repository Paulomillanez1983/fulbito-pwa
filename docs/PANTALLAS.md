# PANTALLAS.md — Fulbito Arena (mapa de pantallas, componentes y hojas de estilo)

**Repositorio:** `fulbito-pwa` — rama `main`, commit `2561bf7` (verificado esta ronda con `git rev-parse --short HEAD` y `git rev-parse --abbrev-ref HEAD`).
**Stack:** Next.js 16 App Router + Supabase, PWA mobile-first.
**Fecha de medición:** 14/10/2026.
**Regla de este documento:** cada afirmación va con `archivo:linea` medido en esta ronda. Los conteos salen de comandos ejecutados hoy, no de una lista escrita a mano. Lo que no se pudo verificar está en la sección final **NO VERIFICADO**.

## Conteos reales (medidos esta ronda)

| Qué | Comando | Resultado |
|---|---|---|
| Archivos de página | `Get-ChildItem -Recurse .\app -File -Include page.tsx` | **33** `page.tsx` |
| Archivos de layout | `Get-ChildItem -Recurse .\app -File -Include layout.tsx` | **21** `layout.tsx` |
| Total rutas | suma | **54** archivos de ruta |
| Componentes (total) | `Get-ChildItem .\components -Recurse -File` | **136** archivos |
| Componentes primer nivel | `Get-ChildItem .\components -File` | **116** (113 `.tsx` + 3 `.ts` de acciones) |
| Subcarpetas | `components/equipo` (1), `components/invitacion` (1), `components/torneo` (17), `components/venues-owner` (1) | **20** archivos |

> Nota: el pedido decía "184 archivos" en `components/**`; el conteo real medido es **136**. Ver "NO VERIFICADO".

## Tamaños de hojas y de componentes clave (medidos esta ronda)

| Archivo | Líneas | Bytes |
|---|---|---|
| `app/globals.css` | **47.838** | 1.178.497 |
| `app/critical.css` | 1.232 | 34.167 |
| `app/venue-ui.css` | 2.467 | 74.406 |
| `app/club-ui.css` | 1.507 | 30.219 |
| `app/app/torneo-menu.css` | 993 | 25.551 |
| `app/admin/admin-shell.css` | 892 | 19.718 |
| `app/t/[slug]/torneo-vivo.css` | 661 | 19.624 |
| `app/opiniones/opiniones.css` | 527 | 11.529 |
| `app/overlay/[id]/overlay.css` | 297 | 8.775 |
| `app/transmitir/[id]/enviar.css` | 2.969 | 83.570 |
| `app/contacto/contacto.css` | 151 | 3.363 |
| `app/eliminar-cuenta/eliminar-cuenta.css` | 83 | 1.811 |
| `app/ui-modern.css` | 268 | 11.375 |
| `app/permisos.css` | 97 | 1.887 |
| `components/arena-experience.tsx` | 5.473 | **259.468** |
| `components/phone-broadcast.tsx` | 5.000 | 232.441 |
| `components/professors-screen.tsx` | 2.300 | 112.569 |
| `components/arena-actions.tsx` | 2.293 | 109.113 |
| `components/payment-plan-forms.tsx` | 2.459 | 129.313 |
| `components/sponsor-experience.tsx` | 2.001 | 85.289 |

> Cálculo con evidencia: `app/c/[code]/page.tsx:22-24` afirma que `arena-experience.tsx` está "a menos de 600 bytes de los 270.000 que aguanta el navegador del telefono". El archivo mide **259.468 bytes** (`Get-Item`): faltan **10.532 bytes** para 270.000, no 600. El comentario del código no coincide con el tamaño real medido.

---

## 1. Mapa de rutas

`layout.tsx` raíz cargado para toda la app: `app/layout.tsx:72-100` (monta `PermissionsOnboarding` (:88), `ServiceWorkerRegister` (:90) y `AppUpdateAlert` (:96); `viewportFit: "cover"` en `:65-70`).

| URL | Archivo de página | ¿Requiere sesión? | Qué muestra |
|---|---|---|---|
| `/` | `app/page.tsx` | No (redirige si hay intención/sesión) | Portada/arranque; redirige a `/app` (ver detalle) |
| `/app` | `app/app/page.tsx` | Depende (cookie Supabase o parámetros) | La app completa (arena) |
| `/open-external` | `app/open-external/page.tsx` | No | Puente a navegador externo |
| `/offline` | `app/offline/page.tsx` | No | Pantalla PWA sin conexión |
| `/c/[code]` | `app/c/[code]/page.tsx` | No (pide login para sumar equipo) | Invitación de club a sumar equipo |
| `/e/[slug]` | `app/e/[slug]/page.tsx` | No (sólo marca "dueño") | Ficha pública de equipo |
| `/f/[code]` | `app/f/[code]/page.tsx` | No | Landing de amistoso (vista previa WhatsApp) |
| `/i/[code]` | `app/i/[code]/page.tsx` | No | Landing de invitación (vista previa WhatsApp) |
| `/t/[slug]` | `app/t/[slug]/page.tsx` | No | Portal público del torneo |
| `/t/[slug]/operar` | `app/t/[slug]/operar/page.tsx` | **Sí** (+ acceso de staff) | Panel operativo del torneo |
| `/club` | `app/club/page.tsx` | **Sí** | Panel del club/escuela |
| `/federacion` | `app/federacion/page.tsx` | **Sí** | Panel de federación/liga |
| `/p/[slug]` | `app/p/[slug]/page.tsx` | No (sólo marca "dueño") | Ficha pública de profe/club/escuela/federación |
| `/v/[slug]` | `app/v/[slug]/page.tsx` | No (sólo marca "dueño") | Ficha pública de cancha |
| `/mis-canchas` | `app/mis-canchas/page.tsx` | **Sí** | Panel del dueño de cancha |
| `/transmitir/[id]` | `app/transmitir/[id]/page.tsx` | **Sí** (salvo `?puente=`) | Transmitir desde el teléfono |
| `/obs/[matchId]` | `app/obs/[matchId]/page.tsx` | No | Overlay/scorebug para OBS |
| `/overlay/[id]` | `app/overlay/[id]/page.tsx` | No | Gráfica de transmisión (fuente de navegador OBS) |
| `/admin` | `app/admin/page.tsx` | **Sí** (+ rol admin) | Tablero de pagos/operación |
| `/admin/torneos` | `app/admin/torneos/page.tsx` | **Sí** (+ rol admin) | Administración de torneos |
| `/admin/canchas` | `app/admin/canchas/page.tsx` | **Sí** (+ rol admin) | Administración de sedes |
| `/admin/profesores` | `app/admin/profesores/page.tsx` | **Sí** (+ rol admin) | Administración de profesores |
| `/admin/precios` | `app/admin/precios/page.tsx` | **Sí** (+ rol admin) | Precios y promociones |
| `/admin/publicidad` | `app/admin/publicidad/page.tsx` | **Sí** (+ rol admin) | Sponsors/publicidad |
| `/admin/tiendas` | `app/admin/tiendas/page.tsx` | **Sí** (+ rol admin) | Comercios/tiendas |
| `/admin/emails` | `app/admin/emails/page.tsx` | **Sí** (+ rol admin) | Campañas de email |
| `/terminos` | `app/terminos/page.tsx` | No | Términos y condiciones |
| `/privacidad` | `app/privacidad/page.tsx` | No | Política de privacidad |
| `/responsabilidad` | `app/responsabilidad/page.tsx` | No | Aviso de responsabilidad |
| `/eliminar-cuenta` | `app/eliminar-cuenta/page.tsx` | No | Borrado de cuenta (exigido por Google Play) |
| `/opiniones` | `app/opiniones/page.tsx` | No | Opiniones públicas |
| `/contacto` | `app/contacto/page.tsx` | No | Formulario de contacto |
| `/consentimiento/[token]` | `app/consentimiento/[token]/page.tsx` | No | Autorización de imagen (menores/transmisión) |

Los `layout.tsx` existentes (21) sólo cargan estilos o el envase, salvo el raíz. Detalle en cada sección.

---

## 2. Pantallas

### 2.1 Inicio y navegación

#### `/` — `app/page.tsx` (71 líneas, servidor, `async`)
- **Propósito:** decidir el arranque: mandar a `/app`, o mostrar la puerta/portada.
- **Resolución de ruta:** si hay "intención de experiencia completa" (`join`, `team`, `invite`, `friendly`, `friendlyMatch`, `match`, `payment`, `subscription`, `start`, `tab`) → `redirect(fullExperienceHref)` (`app/page.tsx:57-59`, definido `:17-45`). Si existe cookie de sesión Supabase (`sb-…auth-token`) → `redirect("/app")` (`:61-63`, helper `:47-50`). Si el navegador es in-app (WhatsApp/Instagram/FB) → `<ExternalBrowserGate>` (`:65-67`). Si no → `<HomeBootShell configured={getSupabaseEnv().configured} />` (`:69`).
- **Sesión:** no requiere; la usa sólo para redirigir.
- **Datos:** `getSupabaseEnv()` (`:7`), `detectInAppBrowser(userAgent)` (`:6`).
- **Componentes:** `ExternalBrowserGate`, `HomeBootShell`.
- **Estados:** no hay estado de "no encontrado"; siempre responde algo.

#### `/app` — `app/app/page.tsx` (155 líneas, servidor)
- **Propósito:** montar la experiencia principal (arena) con datos de servidor.
- **Pestañas válidas:** `home, matches, league, squad, venues, professors, stores` (`app/app/page.tsx:20`).
- **Resolución:** si hay intención o cookie de sesión carga la experiencia; si NO y el navegador es in-app → `ExternalBrowserGate` (`:117-119`); si NO → `HomeBootShell` (`:121`).
- **Datos:** `await connection()` (`:124`) y `getArenaData({ joinCode, inviteCode, friendlyCode, teamCode, tournamentId })` (`:125`). Dueño de cancha → pestaña `venues` por defecto (`:131-132`).
- **metadata/OG:** `generateMetadata` (`:68-74`) usa `ogMetadataDeProfes()` si `promo=profes`, si no `ogMetadataDePuesto(puesto)`.
- **Componentes:** `ArenaExperienceLoader` (`:139-153`), `ExternalBrowserGate`, `HomeBootShell`.
- **Layout:** `app/app/layout.tsx` carga `globals.css`, `ui-modern.css`, `torneo-menu.css`, `venue-ui.css`, `club-ui.css` (`:1-11`) y un `<script type="speculationrules">` que prefetchea sólo `/v/*` con `eagerness: "moderate"` (`:35-44`).
- **Estados:** cargando/errores viven dentro de `ArenaExperienceLoader` (ver componentes).

#### `/open-external` — `app/open-external/page.tsx` (30 líneas, servidor)
- **Propósito:** puente que empuja a un navegador externo cuando se abrió desde un in-app.
- **Resolución:** `nextTarget = sanitizeInternalNext(next)` (`:18`). Si hay usuario o NO es in-app → `redirect(nextTarget)` (`:24-26`). Si es in-app sin usuario → `<ExternalBrowserGate>` (`:28`).
- **Datos:** `supabase.auth.getUser()` (`:21-22`).

#### `/offline` — `app/offline/page.tsx` (12 líneas, estático)
- Texto fijo "Modo offline", enlace a `/` (`:1-11`). Layout `app/offline/layout.tsx` sólo carga `globals.css` + `ui-modern.css`.

#### `/c/[code]` — `app/c/[code]/page.tsx` (215 líneas, servidor, `force-dynamic`)
- **Propósito:** pantalla `"El Club X te invita a sumar tu equipo"`; el que la recibe puede no tener cuenta.
- **Resolución del parámetro:** `code` se pasa a la RPC `resolve_club_invite` (`:67`, helper `leerInvitacion` `:63-71`). Si la RPC falla devuelve `null`.
- **Qué hace si el parámetro no existe/venció/revocó/usó:** NO usa `notFound()`; renderiza un panel "Esta invitacion ya no sirve" (`:123-137`) y en metadata título "Esta invitacion ya no sirve" con `robots: index:false` (`:79-81`).
- **Sesión:** sin sesión muestra la invitación + `LoginPanel nextTarget="/c/{code}"` (`:143-157`). Con sesión consulta `teams` con `owner_id` del usuario (`:159-163`) y los clubes de esas fichas en `professors` (`:178`).
- **Componentes:** `ClubInviteAccept` (`:204-211`), `LoginPanel` (`:153`).
- **Layout:** `app/c/layout.tsx` carga `globals.css`+`ui-modern.css`+`club-ui.css` y `robots: index:false` (`:17-21`).

#### `/e/[slug]` — `app/e/[slug]/page.tsx` (202 líneas, servidor, `notFound`)
- **Propósito:** ficha pública de un equipo (pieza de valor del plan gratis).
- **Resolución:** `cargarEquipoPublico(slug)` (`:36`, `:67`). Si `!configurado` muestra aviso; si `!equipo` → **`notFound()`** (`:80`).
- **Indexación condicional:** `esIndexable(plantel)` decide `robots.index/follow` (`:47`, `:53`); un equipo vacío no se indexa.
- **Sesión:** no requerida; `esDueno` compara `equipo.owner_id` con la sesión (`:88-90`).
- **Datos:** `cargarEquipoPublico` (lib), `siteUrl`. JSON-LD `SportsTeam` (`:177-198`).
- **Componentes:** `ShareProfileButton` (`:99-105`), `CalentarVistaPrevia` (`:110`).

#### `/f/[code]` — `app/f/[code]/page.tsx` (116 líneas, servidor, `force-dynamic`)
- **Propósito:** landing de amistoso con vista previa lista para WhatsApp.
- **Datos:** `getFriendlyPreview(code)` (`:20`, `:63`), `getFriendlyWatch(...)` (`:84`), y `after(() => calentarVistaPrevia(paginaDeAmistoso(code)))` (`:76`).
- **Resolución:** si `preview.valid && awayTeamName` muestra bloque de mirar; si no, es invitación a aceptar. NO usa `notFound`.
- **Componentes:** `FriendlyLandingRedirect` (`:106-110`; `autoRedirect={!watch}`), `FriendlyWatchBlock` (`:97`).
- **Layout:** `app/f/[code]/layout.tsx` (`globals.css`+`ui-modern.css`).

#### `/i/[code]` — `app/i/[code]/page.tsx` (98 líneas, servidor, `force-dynamic`)
- **Propósito:** landing de invitación (a torneo/plantel) para el preview de WhatsApp.
- **Datos:** `getInvitePreview(code)` (`:18`, `:61`); `after()` calienta placa (`:70`).
- **Interacción:** la placa entera es un `<a href={hrefDeInvitacion(code)}>` (`:81-87`) que lleva al mismo lugar que el botón (`:92`).
- **Componentes:** `InviteLandingRedirect` (`:92`).

### 2.2 Torneo

#### `/t/[slug]` — `app/t/[slug]/page.tsx` (454 líneas, servidor, `force-dynamic`, `revalidate=0`)
- **Propósito:** portal público del torneo: hero, sponsors, fixture, tabla, goleo, fair play, comunicados y sanciones.
- **Resolución del parámetro:** `.from("tournaments").select("*").eq("slug", slug).eq("commercial_status","active").in("public_visibility",["public","unlisted"]).maybeSingle()` (`:218-224`). Si no hay fila → NO `notFound()`; renderiza "Torneo no publicado" (`:227-238`). `generateMetadata` usa las mismas condiciones (`:43-49`) y si no hay datos devuelve `{}` (`:50`).
- **Datos (líneas concretas):** `tournament_teams` (`:250`), `matches` (`:251`), `tournament_posts` (`:252`), `tournament_documents` (`:253`), `tournament_sponsors` (`:254`), `player_suspensions` (`:255`), `match_events` (`:256`, límite 800), `venues` (`:257`), y si hay equipos: `teams` (`:264`) y `team_members` (`:265`). Standings vía `computeStandings` (`:291`).
- **Sesión:** no requerida.
- **Componentes:** `CalentarVistaPrevia` (`:301`), `FixtureBoard` (`:343`), `StandingsTable` (`:352`), `TorneoLive` (`:349`) — los tres de `components/torneo/*`.
- **Estados:** vacíos explícitos por sección ("Los goleadores aparecen cuando se carguen goles en el acta." `:369`, "Sin comunicados publicados." `:401`, "No hay sanciones abiertas." `:429`, "Los equipos se muestran cuando quedan aprobados." `:448`).
- **Mobile:** el portal usa la clase `tv-portal` y `torneo-vivo.css` (661 líneas) con container queries; `torneo-vivo.css:449` documenta un defecto medido "779 px sobre una pantalla de 384, el doble".

#### `/t/[slug]/operar` — `app/t/[slug]/operar/page.tsx` (141 líneas, servidor, `force-dynamic`)
- **Propósito:** panel operativo del torneo (planillero/árbitro/operador).
- **Resolución:** `tournaments` por `slug` sin filtro de visibilidad (`:46-50`). Si no existe → "Torneo no encontrado" (`:53-61`).
- **Sesión / acceso:** sin usuario → login gate con `LoginPanel nextTarget="/t/{slug}/operar"` (`:65-75`). Luego `claimTournamentStaffInvites` (`:78-82`) y `getTournamentAccess` (`:84`); sin permiso → "Acceso operativo pendiente" (`:85-93`). Si `commercial_status !== "active"` → "Torneo pendiente de activacion" (`:95-103`).
- **Datos:** `tournament_teams` (`:112`), `matches` (`:113`), `tournament_staff` (`:114`), `match_events` (`:115`), `player_suspensions` (`:116`), `teams` (`:123`), `team_members` (`:124`).
- **Componente:** `TournamentOperationsPanel` (`:129-138`).

### 2.3 Club — `/club` — `app/club/page.tsx` (384 líneas, servidor, `force-dynamic`)
- **Propósito:** el club/escuela administra SUS CATEGORÍAS (equipos, responsables, cuerpo técnico, inscripciones, invitaciones, copas).
- **Sesión:** sin usuario → login gate con `LoginPanel nextTarget="/club"` (`:81-95`). Sin ficha de club → "Tu cuenta no tiene un club" con CTA a `/app?tab=professors` (`:107-124`).
- **Datos (líneas):** ficha `professors` con `kind` en `["institucion","escuela","club"]` (`:97-105`, `TIPOS_CON_EQUIPOS` en `:49`); `teams` por `organization_id` (`:131-135`); `tournament_teams` de esos equipos (`:145-148`); `tournaments` para nombres (`:158-161`); `profiles` para responsables (`:179`); `team_staff` (`:195-199`); `professors` de tipo federación/liga para afiliar (`:221-225`); `club_invites` vivas (`:236-242`); copas `tournaments` por `organization_id` (`:280-286`) + conteo en `tournament_teams` (`:291-294`).
- **Multi-club:** si la cuenta tiene varios, nav `?club=<id>` (`:360-368`).
- **Componentes:** `ClubPanel` (`:369-380`), `LoginPanel`.
- **Layout:** `app/club/layout.tsx` carga `globals.css`+`ui-modern.css`+`club-ui.css`, `robots: index:false` (`:20-24`).

### 2.4 Federación — `/federacion` — `app/federacion/page.tsx` (300 líneas, servidor, `force-dynamic`)
- **Propósito:** panel de la institución que agrupa (federación→ligas→clubes; o liga→clubes), con cruce por categoría y copas.
- **Sesión:** sin usuario → login gate (`:70-84`). Sin ficha cabecera (`federacion`/`liga`) → "Tu cuenta no tiene una federacion ni una liga" (`:94-110`).
- **Datos (líneas):** `professors` propias (`:86-90`); afiliados directos por `parent_id` (`:113-117`); clubes de cada liga por `parent_id` (`:128-132`); `teams` de TODAS las fichas afiliadas, incluidas las ligas (`:153-157`, corrección documentada `:138-149`); copas `tournaments` por `organization_id` (`:210-216`) + conteos (`:221-224`).
- **Componentes:** `FederationPanel` (`:281`), `ClubTournaments` (`:282-288`), `LoginPanel`.
- **Nota de permisos:** políticas en migraciones `20260929160000` y `20260929210000` (`:38-40`, `:293-294`).

### 2.5 Perfil público del profe — `/p/[slug]` — `app/p/[slug]/page.tsx` (230 líneas, servidor, `force-dynamic`, `revalidate=0`)
- **Propósito:** ficha pública compartible de profe/club/escuela/federación.
- **Resolución:** `cargarProfesorPublico(slug)` (`:45`, `:66`). Si `!configurado` aviso; si `!profesor` → **`notFound()`** (`:79`).
- **Privacidad de ubicación:** `ubicacionPublica(profesor)` muestra personas a ~1 km y clubes/federaciones exactos (`:86-93`).
- **Sesión:** no requerida; `esDueno` habilita la placa descargable (`:106-108`, `:189-200`).
- **Componentes:** `ShareProfileButton` (`:119`), `CalentarVistaPrevia` (`:124`), `ProfessorOwnMap` (`:205`).
- **Layout:** `app/p/layout.tsx` carga `globals.css`+`ui-modern.css` (existe porque la ficha nació sin estilos, ver comentario `:8-21`).

### 2.6 Venues / canchas

#### `/v/[slug]` — `app/v/[slug]/page.tsx` (364 líneas, servidor, `force-dynamic`, `revalidate=0`)
- **Propósito:** ficha pública de una cancha (precio, formatos, galería, mapa).
- **Resolución:** `cargarCanchaPublica(slug)` (`:57`, `:79`); `!configurado` aviso; `!cancha` → **`notFound()`** (`:92`).
- **Datos de presentación:** helpers de `lib/venues/public-venue` y `lib/venue-options` (`:9-21`); el precio por jugador se calcula, no se inventa (`:223-239`).
- **Sesión:** no requerida; `esDueno` avisa si falta ubicación (`:292-297`).
- **SEO:** JSON-LD `SportsActivityLocation` con claves condicionales (`:323-360`).
- **Componentes:** `ShareProfileButton` (`:131`), `VenueOwnMap` (`:288`).
- **Layout:** `app/v/layout.tsx` carga `globals.css`+`ui-modern.css`+`venue-ui.css` (comentario `:11-31`).

#### `/mis-canchas` — `app/mis-canchas/page.tsx` (110 líneas, servidor, `force-dynamic`)
- **Propósito:** dashboard del dueño de cancha.
- **Sesión:** sin usuario → login gate con `LoginPanel nextTarget="/mis-canchas"` (`:30-41`).
- **Datos (líneas):** `venues` por `owner_id` (`:44-50`), `payment_requests` plan `featured_venue` (`:51-57`), `account_entitlements` (`:58-64`), `billing_plan_settings` sin filtro `is_active` a propósito (`:65-70`), `billing_promotions` activas (`:71-76`). Poda del primer mes con `planesQueLaCuentaYaUso` (`:88-91`).
- **Componente:** `OwnerVenuesDashboard` (`:94-107`).
- **Layout:** `app/mis-canchas/layout.tsx` carga `venue-ui.css`.

### 2.7 Transmisión y vivo

#### `/transmitir/[id]` — `app/transmitir/[id]/page.tsx` (168 líneas, servidor, `force-dynamic`)
- **Propósito:** transmitir el partido desde el navegador del teléfono (WebRTC→puente→RTMP), sin instalar.
- **Resolución:** `loadLiveOverlaySnapshot(supabase, id)` (`:78`); si no hay partido → `<Aviso>` (`:79`).
- **Sesión:** `?puente=` saltea la puerta sólo para pruebas locales (`:86`). Sin usuario → `<Aviso>` de "Entrá con Google" (`:87-88`). Origen del permiso: `friendly_matches` (`:98-102`) o `matches` (`:103-109`); luego `canCreateLiveStream({...})` (`:111-120`).
- **Datos extra:** `stores` activas para el banner de auspiciantes (`:130-135`); `youtubeConectado` desde `process.env.YOUTUBE_CLIENT_ID/REFRESH_TOKEN` (`:153-155`).
- **Componente:** `PhoneBroadcast` (`:158-165`).
- **metadata:** expone `fulbito-version` y `robots: noindex` (`:23-32`).

#### `/obs/[matchId]` — `app/obs/[matchId]/page.tsx` (157 líneas, servidor)
- **Propósito:** overlay/scorebug (marca, equipos, marcador, proveedor) para OBS.
- **Resolución:** `matches` por `id` (`:72`); si no existe → "Partido no encontrado" (`:74-80`).
- **Datos:** `teams` (`:84`), `tournaments` (`:85`), `live_stream_events` (`:86`), `live_replay_clips` (`:94`).
- **Sesión:** no requerida. metadata `robots: noindex`.
- **Mobile:** layout `app/obs/[matchId]/layout.tsx` sólo carga `globals.css`+`ui-modern.css`.

#### `/overlay/[id]` — `app/overlay/[id]/page.tsx` (52 líneas, servidor, `force-dynamic`)
- **Propósito:** gráfica de Fulbito TV para pegar como fuente de navegador en OBS. Pública y sin sesión a propósito (`:20-32`).
- **Resolución:** `loadLiveOverlaySnapshot` (`:36`); si no hay snapshot → mensaje de vacío (`:38-48`).
- **Componente:** `LiveOverlayBoard` (`:50`), con `apiPath=/api/live/overlay/{matchId}`.
- **Layout:** `app/overlay/[id]/layout.tsx` carga SÓLO `overlay.css` (no `globals.css`) para que la capa sea liviana (`:4-8`).

### 2.8 Admin (`app/admin/**`)

Patrón común a todas: `getSupabaseEnv()` → sin config mensaje; sin usuario → login gate con `LoginPanel` (`app/admin/page.tsx:83-96`); roles desde `user_roles` (`:99`) y `hasAllowedAdminAccess(roles, user.email)` (`:102`); si no → "Esta cuenta no tiene rol admin" (`:103-116`). El envase `app/admin/layout.tsx` (32 líneas) carga `globals.css`+`ui-modern.css`+`admin-shell.css`, inyecta `guionDeArranqueDeDensidad()` (`:26`) y monta `AdminShellNav` (`:27`).

| Pantalla | Datos (tablas, Promise.all) | Componente panel |
|---|---|---|
| `app/admin/page.tsx` (274) | 24 consultas en un `Promise.all` (`:118-152`): `payment_requests, payment_messages, support_tickets, support_messages, app_reviews, user_notifications, legal_acceptances, billing_plan_settings, ad_campaigns, ad_campaign_events, teams, team_members, tournament_teams, tournaments, account_entitlements, user_blocks, live_stream_channels, live_stream_permissions, live_stream_events, stream_consent_requests, friendly_match_stream_safety, friendly_matches, match_result_submissions, matches` + `profiles` (`:193-194`) | `AdminPaymentsPanel` (`:243`) |
| `app/admin/torneos/page.tsx` (200) | 16 consultas (`:126-142`): `tournaments, tournament_teams, teams, team_members, matches, venues, tournament_draws, tournament_posts, tournament_documents, tournament_sponsors, tournament_staff, match_events, player_suspensions, account_entitlements, invite_links, invite_acceptances` + `profiles` (`:166`) | `AdminTournamentsPanel` (`:179`) |
| `app/admin/canchas/page.tsx` (99) | `venues`, `payment_requests` (featured_venue), `account_entitlements` (`:72-75`) + `profiles` (`:86`) | `AdminVenuesPanel` (`:90`) |
| `app/admin/profesores/page.tsx` (83) | `professors`, `account_entitlements` (professor_pro) (`:63-66`) + `profiles` (`:72`) | `AdminProfessorsPanel` (`:76`) |
| `app/admin/precios/page.tsx` (74) | `billing_plan_settings`, `billing_promotions` (`:61-64`) | `AdminPricingPanel` (`:67`) |
| `app/admin/publicidad/page.tsx` (93) | `payment_requests` (sponsor/featured_venue), `ad_campaigns`, `ad_campaign_events`, `venues` (`:69-74`) + `profiles` (`:79`) | `AdminAdvertisingPanel` (`:83`) |
| `app/admin/tiendas/page.tsx` (87) | `stores`, `store_reports` (open), `store_products` (`:63-66`) + `profiles` (`:74`) | `AdminStoresPanel` (`:78`) |
| `app/admin/emails/page.tsx` (90) | `profile_emails`, `profiles`, `user_roles`, `account_entitlements`, `email_templates`, `email_campaigns` (`:63-71`); arma destinatarios con `buildEmailRecipients` (`:73-78`) | `AdminEmailsPanel` (`:81`) |

### 2.9 Legales y cuenta

- **`/terminos`** (`app/terminos/page.tsx`, 119) — estática. 12 secciones; `updatedAt = "7 de julio de 2026"` (`:9`). Sin datos de base. Layout sólo estilos (`app/terminos/layout.tsx`).
- **`/privacidad`** (`app/privacidad/page.tsx`, 117) — estática; mismo `updatedAt` (`:9`); enlaza a `/eliminar-cuenta` (`:94`).
- **`/responsabilidad`** (`app/responsabilidad/page.tsx`, 86) — estática; 8 secciones; `updatedAt` (`:9`).
- **`/eliminar-cuenta`** (`app/eliminar-cuenta/page.tsx`, 129) — pública e indexable (`robots: index:true` `:18`), exigida por Google Play (`:8-11`). Monta `DeleteAccountPanel` (`:39`). `updatedAt = "26 de septiembre de 2026"` (`:21`).
- **`/opiniones`** (`app/opiniones/page.tsx`, 222, `force-dynamic`) — pública e indexable (`:58`). Datos: `.from("app_reviews").select("id,rating,body,author_name,reply,replied_at,created_at,hidden_at").is("hidden_at", null).order("created_at",{ascending:false}).limit(200)` (`:77-83`); re-filtra en memoria con `resenasVisibles` (`:85`) para no dibujar ocultas. Orden cambia si hay o no opiniones (`:118-169`). Componente `ReviewStars` (`:147`, `:151`). No hay `AggregateRating` a propósito (`:49-51`).
- **`/contacto`** (`app/contacto/page.tsx`, 77, `force-dynamic`) — pública e indexable (`layout` `robots index:true`). Monta `ContactForm` (`:67`). Comentario documenta que se quitó toda mención a "fútbol adaptado" (`:54-59`).
- **`/consentimiento/[token]`** (`app/consentimiento/[token]/page.tsx`, 89, `force-dynamic`) — usa `createSupabaseServiceClient()` (`:35`). Busca `.from("stream_consent_requests").select("*").eq("token", token).maybeSingle()` (`:48-52`); si no hay → "Link no encontrado" (`:54-63`). Título del objetivo desde `live_stream_events` o `friendly_matches` (`:14-29`). Componente `StreamConsentResponseForm` (`:70`).

### 2.10 Mobile — teléfono del dueño (Samsung SM-S711B, 384 × 749 px)

- **Ancho 384 px** usado como referencia de medición en todo el proyecto: `app/globals.css:10987`, `:35776`, `:36607`, `:38577`, `:38660`, `:42134` (`"La pantalla de Profes se dibujaba a 649 px en un telefono de 384"`), `:42796`; `components/professors-screen.tsx:102` (`"384 px de ancho, 656 px de alto util"`); `components/topbar-store-access.tsx:15,32`; `tests/security/barra-superior.test.mjs:24`, `tests/security/stores.test.mjs:369,868`.
- **Alto 749 px** aparece en `tests/security/partidos-abre-solo-lo-elegido.test.mjs:26` (`altoTotal : 3192 px = 4,3 pantallas de 749 px`).
- **User agent Samsung SM-S711B** (Android 14) en `tests/security/browser-auth-routing.test.mjs:38,48,58,78,83`.
- **Barra de navegación inferior:** variable `--fulbito-mobile-nav-clearance: calc(82px + env(safe-area-inset-bottom))` en `app/globals.css:30932` y `:33815`.
- **Pintado de borde a borde:** `viewportFit: "cover"` en `app/layout.tsx:65-70` (sin él el navegador reservaba franjas de sistema; ver comentario `:54-64`).

---

## 3. Componentes

Los 116 componentes de primer nivel (`components/*.tsx`, `components/*.ts`), uno por uno, en formato corto: **tipo** (cliente si tiene `"use client"`, servidor si no), **exporta** (nombres reales), **quién lo usa** (pantallas o componentes; medido por importaciones) y **tablas/RPC** cuando la consulta vive dentro del propio archivo. Los 20 de subcarpetas van aparte (3.2) y los grandes tienen subsección propia (3.3).

### 3.1 Componentes de primer nivel (116)

| Componente | Tipo | Exporta | Quién lo usa | Tablas/RPC |
|---|---|---|---|---|
| `account-modals.tsx` | cliente | `SubscriptionPanel`, `SupportPanel` | `user-menu.tsx:24,28` | `support_messages`, `support_tickets` |
| `admin-advertising-panel.tsx` | cliente | `AdminAdvertisingPanel` | `app/admin/publicidad` | — |
| `admin-daily-board.tsx` | servidor | `AdminDailyBoard` | `admin-payments-panel` | — |
| `admin-density.tsx` | cliente | `DensidadDeLaLista` | `admin-list-controls` | — |
| `admin-emails-panel.tsx` | cliente | `AdminEmailsPanel` | `app/admin/emails` | `email_campaign_messages`, `email_campaigns`, `user_notifications` |
| `admin-field.tsx` | servidor | `Campo` | `admin-manual-grant`, `admin-payments-panel` | — |
| `admin-list-controls.tsx` | cliente | `useAdminPager`, `AdminListControls`, `matchesAdminQuery` | 7 paneles de `admin-*` | — |
| `admin-manual-grant.tsx` | cliente | `AdminManualGrant` | `admin-payments-panel` | — |
| `admin-payments-panel.tsx` | cliente | `AdminAdCampaignPanel`, `AdminPaymentsPanel` | `app/admin` | `ad_campaigns`, `billing_plan_settings`, `live_stream_audit_logs`, `live_stream_events`, `live_stream_permissions`, `payment_messages`, `support_messages`, `support_tickets` |
| `admin-pricing-panel.tsx` | cliente | `AdminPricingPanel` | `app/admin/precios` | `billing_plan_settings`, `billing_promotions` |
| `admin-professors-panel.tsx` | cliente | `AdminProfessorsPanel` | `app/admin/profesores` | `professors` |
| `admin-realtime-notifications.tsx` | cliente | `AdminRealtimeNotifications` | `admin-payments-panel` | `user_notifications` |
| `admin-reviews.tsx` | cliente | `AdminReviews` | `admin-payments-panel` | `app_reviews` |
| `admin-shell-nav.tsx` | cliente | `AdminShellNav` | `app/admin/layout` | — |
| `admin-stores-panel.tsx` | cliente | `AdminStoresPanel` | `app/admin/tiendas` | `store_reports`, `stores` |
| `admin-tournaments-panel.tsx` | cliente | `AdminTournamentsPanel` | `app/admin/torneos` | — |
| `admin-venues-panel-parts.tsx` | cliente | `AdminVenuePhotoFrameField`, `frameForVenueDerivative`, `FlagCountrySelect`, `AdminVenuesDashboard`, `AdminVenueRequestCard`, `AdminVenueCard` | `admin-venues-panel` | — |
| `admin-venues-panel.tsx` | cliente | `AdminVenuesPanel` | `app/admin/canchas` | `venues` |
| `app-update-alert.tsx` | cliente | `AppUpdateAlert` | `app/layout` | — |
| `arena-actions.tsx` | cliente | `ArenaActions` | `arena-experience.tsx:198` | `match_result_submissions`, `payment_messages`, `payment_requests`, `profile_media_updates`, `team_members`, `teams`, `user_blocks`, `venues`; RPC `record_invite_acceptance` |
| `arena-experience-loader.tsx` | cliente | `ArenaExperienceLoader` | `app/app/page` | — |
| `arena-experience.tsx` | cliente | `ArenaExperience` | `arena-experience-loader.tsx:26` | `friendly_matches`, `team_formation_settings`, `team_members`, `user_roles` |
| `boot-loading-indicator.tsx` | servidor | `BootLoadingIndicator` | `arena-experience-loader` | — |
| `calentar-vista-previa.tsx` | cliente | `CalentarVistaPrevia` | `app/e/[slug]`, `app/p/[slug]`, `app/t/[slug]` | — |
| `category-fields.tsx` | cliente | `nacidosLabel`, `CategoryFields` | `club-invite-team`, `club-team-category-editor`, `team-category-picker`, `torneo-form` | — |
| `club-affiliation.tsx` | cliente | `ClubAffiliation` | `club-panel` | — |
| `club-invite-accept.tsx` | cliente | `ClubInviteAccept`, `clubLink` | `app/c/[code]` | — |
| `club-invite-team.tsx` | cliente | `ClubInviteTeam` | `app/club`, `club-panel` | — |
| `club-panel.tsx` | cliente | `ClubPanel` | `app/club` | — |
| `club-staff-editor.tsx` | cliente | `rolLabel`, `ClubStaffEditor` | `app/club`, `club-panel` | — |
| `club-team-category-editor.tsx` | cliente | `ClubTeamCategoryEditor` | `club-panel` | — |
| `club-tournaments.tsx` | cliente | `ClubTournaments` | `app/club`, `app/federacion`, `club-panel` | — |
| `contact-form.tsx` | cliente | `ContactForm` | `app/contacto` | — |
| `delete-account-panel.tsx` | cliente | `DeleteAccountPanel` | `app/eliminar-cuenta` | — |
| `draw-bolillero.tsx` | cliente | `buildSimulatedDrawTeams`, `resolveDrawRoundLabel`, `resolveDrawDurationSeconds`, `findDrawDestination` | `arena-experience`, `draw-machine-canvas`, `torneo/sorteo-en-inicio` | — |
| `draw-broadcast.tsx` | cliente | `DrawBroadcast` | `arena-experience`, `torneo/sorteo-en-inicio` | — |
| `draw-machine-canvas.tsx` | cliente | (sin `export function`; helpers internos) | `arena-experience`, `torneo/sorteo-en-inicio` | — |
| `draw-share.tsx` | cliente | `dibujarPlacaDelSorteo`, `DrawShare` | `arena-experience`, `torneo/sorteo-en-inicio` | — |
| `equipo-borrar-y-editar.tsx` | cliente | `EquipoBorrarYEditar` | `arena-experience` | — |
| `external-browser-gate.tsx` | cliente | `ExternalBrowserGate` | `app/app/page`, `app/open-external`, `app/page`, `login-panel` | — |
| `federation-panel.tsx` | cliente | `FederationPanel` | `app/federacion` | — |
| `first-run-tutorial.tsx` | cliente | `FirstRunTutorial` | `arena-experience` | — |
| `friendly-landing-redirect.tsx` | cliente | `FriendlyLandingRedirect` | `app/f/[code]` | — |
| `friendly-match-detail.tsx` | cliente | `FriendlyMatchDetail` | `arena-experience` | `friendly_match_stream_safety`, `friendly_matches` |
| `friendly-replay.tsx` | cliente | `FriendlyReplay` | `friendly-match-detail` | — |
| `friendly-watch-block.tsx` | servidor | `FriendlyWatchBlock` | `app/f/[code]` | — |
| `game-navigation.tsx` | cliente | `GameTopbar`, `GameTabbar` | `arena-experience` | — |
| `google-sign-in-button.tsx` | cliente | `GoogleSignInButton` | `arena-experience-loader`, `login-panel`, `user-menu` | — |
| `home-boot-shell.tsx` | servidor | `HomeBootShell` | `app/app/page`, `app/page` | — |
| `image-frame-controls.tsx` | cliente | `defaultImageFrame`, `framePreviewStyle`, `FrameHiddenInputs`, `ImageFrameTuner` | `admin-payments-panel`, `admin-venues-panel-parts`, `arena-actions`, `payment-plan-form-utils` | — |
| `install-app-button.tsx` | cliente | `InstallAppButton` | `arena-experience-loader`, `home-boot-shell`, `user-menu` | — |
| `invitacion-pendiente-aviso.tsx` | cliente | `InvitacionPendienteAviso` | `arena-experience-loader` | — |
| `invite-landing-redirect.tsx` | servidor | `hrefDeInvitacion`, `InviteLandingRedirect` | `app/i/[code]` | — |
| `live-create-form.tsx` | cliente | `LiveCreateForm` | `arena-experience` | — |
| `live-overlay-board.tsx` | cliente | `LiveOverlayBoard` | `app/overlay/[id]` | — |
| `live-score-control.tsx` | cliente | `LiveScoreControl` | `arena-experience`, `friendly-match-detail` | — |
| `live-stream-panel.tsx` | cliente | `LiveStreamPanel` | `arena-experience` | — |
| `live-stream-safety-fields.tsx` | servidor | `LiveStreamSafetyFields` | `arena-experience` | — |
| `location-picker.tsx` | cliente | `LocationPicker` | `professors-screen` | — |
| `login-panel.tsx` | cliente | `LoginPanel` | 13 pantallas (`/admin/*`, `/c/[code]`, `/club`, `/federacion`, `/mis-canchas`, `/t/[slug]/operar`) + `arena-experience` | — |
| `logout-button.tsx` | cliente | `LogoutButton` | **SIN USO detectado** (ningún archivo lo importa) | — |
| `matches-live-gateway.tsx` | cliente | `MatchesLiveGateway` | `arena-experience` | — |
| `match-replay-panel.tsx` | cliente | `MatchReplayPanel` | **SIN USO detectado** (sólo nombrado en comentarios) | — |
| `mercadopago-payment-ui.tsx` | cliente | `MercadoPagoBrandMark`, `SubmitButton` | `equipo/alta-de-equipo-pasos`, `invitacion/wizard-de-aceptacion`, `payment-plan-card-shell`, `payment-plan-forms`, `payment-plan-form-utils` | — |
| `mode-card-grid.tsx` | cliente | `ModeCardGrid` | `arena-experience-loader`, `home-boot-shell` | — |
| `mode-card-icons.tsx` | servidor | `IconSoccerBall`, `IconTrophyCup`, `IconPinPitch`, `IconWhistle`, `IconStorefront` | `mode-card-grid`, `start-guide-panel` | — |
| `my-club-link.tsx` | cliente | `MyClubLink` | `user-menu` | `professors` |
| `notification-preferences.tsx` | cliente | `NotificationPreferences` | `user-menu` | `notification_preferences` |
| `payment-console.tsx` | cliente | `PaymentConsole` | `equipo/alta-de-equipo-pasos` | — |
| `payment-plan-card-shell.tsx` | cliente | `paymentPlanAudienceLabel`, `paymentPlanOutcomeLabel` | `payment-plan-forms` | — |
| `payment-plan-form-utils.tsx` | cliente | 30+ helpers (`canUseMercadoPagoCheckout`, `annualPaymentPlan`, `CheckoutPendingReset`, `TournamentInviteLink`, `ActiveBenefitsPanel`, …) | `arena-experience`, `equipo/alta-de-equipo-pasos`, `invitacion/wizard-de-aceptacion`, `payment-console`, `payment-plan-forms`, `payment-tournaments-panel`, `professors-screen`, `store-register-form`, `torneo/alta-de-torneo` | `payment_messages`, `payment_requests`, `user_blocks` |
| `payment-plan-forms.tsx` | cliente | `CreatorPaymentCard` | `payment-plan-grid` | `professors`, `teams`, `tournament_teams`, `venues` |
| `payment-plan-grid.tsx` | cliente | `PaymentPlanGrid` | `payment-console` | — |
| `payment-return-modal.tsx` | cliente | `paymentReturnDetails`, `PaymentReturnModal` | `arena-experience` | — |
| `payment-tournaments-panel.tsx` | cliente | `MyTournamentsPanel` | `payment-console` | `tournaments` |
| `permissions-onboarding.tsx` | cliente | `PermissionsOnboarding` | `app/layout` | — |
| `phone-broadcast.tsx` | cliente | `PhoneBroadcast` | `app/transmitir/[id]` | `live_stream_events` |
| `pitch-mini-card.tsx` | cliente | `PitchMiniCard` | `arena-experience`, `squad-bench-rail` | — |
| `player-avatar.tsx` | cliente | `PlayerAvatar` | `arena-experience` | — |
| `player-card-flip.tsx` | cliente | `PlayerCardFlip` | `arena-experience` | — |
| `professor-actions.ts` | (sin `"use client"`; módulo de acciones) | exports de acciones | `professor-profile-panel`, `professors-screen` | — |
| `professor-own-map.tsx` | cliente | `ProfessorOwnMap` | `app/p/[slug]` | — |
| `professor-profile-panel.tsx` | cliente | `ProfessorProfilePanel` | `professors-screen` | — |
| `professors-map.tsx` | cliente | `ProfessorsMap` | `professor-own-map`, `professors-screen` | — |
| `professors-screen.tsx` | cliente | `ProfessorsScreen` | `arena-experience` | `professors`, `user_roles`; RPC `professors_mapa` |
| `public-interactive-demo.tsx` | cliente | `PublicInteractiveDemo` | `arena-experience` | — |
| `push-permission-button.tsx` | cliente | `PushPermissionButton` | `user-menu` | — |
| `replay-player.tsx` | cliente | `ReplayPlayer` | `friendly-replay`, `match-replay-panel` | — |
| `review-form.tsx` | cliente | `ReviewForm` | **SIN USO detectado** (ningún archivo lo importa) | `app_reviews` |
| `review-stars.tsx` | cliente | `ReviewStars` | `app/opiniones` | `app_reviews` |
| `service-worker-register.tsx` | cliente | `ServiceWorkerRegister` | `app/layout` | — |
| `share-profile-button.tsx` | cliente | `ShareProfileButton` | `app/e/[slug]`, `app/p/[slug]`, `app/v/[slug]`, `professors-screen` | — |
| `slide-submit-button.tsx` | cliente | `SlideSubmitButton` | **SIN USO detectado** (sólo nombrado en comentarios) | — |
| `sponsor-experience.tsx` | cliente | `ArenaAdBoards`, `SponsorShowpiece3D`, `SponsorSplashOverlay` | `arena-experience.tsx:219,223,227` | `ad_campaign_events` |
| `squad-bench-rail.tsx` | cliente | `SquadBenchRail` | `arena-experience` | — |
| `start-guide-panel.tsx` | cliente | `StartGuidePanel` | `arena-experience` | — |
| `store-actions.ts` | (acciones) | exports de acciones de tienda | `admin-stores-panel`, `store-edit-forms`, `stores-screen` | — |
| `store-edit-forms.tsx` | cliente | `ProductEditForm`, `StoreEditForm`, `DeleteConfirm` | `admin-stores-panel`, `professor-profile-panel`, `store-products-panel`, `stores-screen` | — |
| `store-product-actions.ts` | (acciones) | exports de acciones de producto | `admin-stores-panel`, `store-actions.ts`, `store-edit-forms`, `store-products-panel`, `store-register-form` | — |
| `store-products-panel.tsx` | cliente | `StoreProductsPanel` | `stores-screen` | — |
| `store-register-form.tsx` | cliente | `StoreRegisterForm`, `StoresRegisterPanel` | `stores-screen` | `stores` |
| `stores-screen.tsx` | cliente | `StoresScreen` | `arena-experience` | `ad_campaigns`, `store_products`, `store_reports`, `stores` |
| `stream-consent-response-form.tsx` | cliente | `StreamConsentResponseForm` | `app/consentimiento/[token]` | — |
| `team-category-picker.tsx` | cliente | `TeamCategoryPicker` | `arena-actions`, `invitacion/wizard-de-aceptacion` | `professors` |
| `topbar-store-access.tsx` | cliente | `TopbarStoreAccess` | `user-menu` | `stores` |
| `torneo-form.tsx` | cliente | `TorneoForm` | `club-tournaments`, `federation-panel` | — |
| `tournament-operations-panel.tsx` | cliente | `TournamentOperationsPanel` | `app/t/[slug]/operar` | — |
| `user-menu.tsx` | cliente | `UserMenu` | `arena-experience` | `payment_requests`, `user_notifications` |
| `venue-map.tsx` | cliente | `VenueMap` | `venue-own-map` | — |
| `venue-own-map.tsx` | cliente | `VenueOwnMap` | `app/v/[slug]` | — |
| `venues-empty-map-prompt.tsx` | cliente | `VenuesEmptyMapPrompt` | `venues-screen` | — |
| `venues-marketplace.tsx` | cliente | `VenueRow`, `VenueSpotlight`, `VenueMapPreview` | `venues-screen` | — |
| `venues-menu-hub.tsx` | cliente | `VenuesMenuHub` | `venues-screen` | — |
| `venues-pitch-hero.tsx` | cliente | `VenuesPitchHero` | `venues-screen` | — |
| `venues-register-panel.tsx` | cliente | `VenuesRegisterPanel` | `venues-screen` | — |
| `venues-screen.tsx` | cliente | `VenuesScreen` | `arena-experience` | — |

> Los conteos de "SIN USO detectado" salen de buscar el nombre del archivo y el nombre del export en `app/**` y `components/**` (sin `node_modules`). `logout-button`, `match-replay-panel`, `review-form` y `slide-submit-button` no aparecen importados por ningún archivo; sólo se los nombra en comentarios (`friendly-replay.tsx:15,101`, `arena-experience.tsx:4829`, `mercadopago-payment-ui.tsx:18`, `payment-plan-forms.tsx:1338`, `torneo/alta-de-torneo.tsx:239`).

### 3.2 Componentes en subcarpetas (20)

#### `components/torneo/*` (17)

| Componente | Tipo | Líneas | Exporta | Quién lo usa |
|---|---|---|---|---|
| `agenda-del-inicio.tsx` | cliente | 137 | `AgendaDelInicio` | `arena-experience` |
| `alta-de-torneo.tsx` | cliente | 351 | `CabeceraDelAlta`, `PasosDelAlta`, `OpcionesDeJuego`, `PieDePasos`, `TorneoCreado` | `payment-console`, `payment-plan-forms` |
| `app-torneo-live.tsx` | cliente | 182 | `AppTorneoLive` | `arena-experience` |
| `canales-de-fulbito.tsx` | cliente | 55 | `KickLogo`, `YouTubeLogo`, `youtubeFollowStorageKey`, `useYouTubeFollowState` | `live-create-form`, `seguinos-en-fulbito`, `sorteo-en-inicio` |
| `cuadro-de-llaves-board.tsx` | cliente | 175 | `CuadroDeLlavesBoard` | `arena-experience` |
| `fixture-board.tsx` | **servidor** | 257 | `FixtureBoard` | `app/t/[slug]` (`:343`) |
| `fixture-por-fecha.tsx` | cliente | 102 | `FixturePorFecha` | `arena-experience` |
| `league-board.tsx` | cliente | 608 | `LeagueBoard` | `arena-experience` |
| `piezas-partido.tsx` | cliente | 59 | `teamBadgeImage`, `TeamCrest` | `arena-experience`, `fixture-por-fecha`, `tarjetas-de-partido` |
| `rol-activo.tsx` | cliente | 111 | `playableRoles`, `RoleConsole` | `arena-experience` |
| `seguinos-en-fulbito.tsx` | cliente | 126 | `SeguinosEnFulbito` | `arena-experience` |
| `sorteo-en-inicio.tsx` | cliente | 597 | `DrawLiveTeaser` | `arena-experience` |
| `sorteos-realizados.tsx` | cliente | 122 | `SorteosRealizados` | `sorteo-en-inicio` |
| `standings-table.tsx` | **servidor** | 158 | `StandingsTable` | `app/t/[slug]` (`:352`) |
| `tarjetas-de-partido.tsx` | cliente | 187 | `FriendlyMatchTile`, `ListaDePartidos`, `MatchTile` | `arena-experience`, `agenda-del-inicio` |
| `torneo-live.tsx` | cliente | 106 | `TorneoLive` | `app/t/[slug]` (`:349`) |
| `zona-delicada-del-torneo.tsx` | cliente | 148 | `ZonaDelicadaDelTorneo` | `payment-tournaments-panel` |

#### `components/equipo`, `components/invitacion`, `components/venues-owner`

| Componente | Tipo | Líneas | Exporta | Quién lo usa | Tablas |
|---|---|---|---|---|---|
| `equipo/alta-de-equipo-pasos.tsx` | cliente | 944 | `AltaDeEquipoPasos` | `arena-experience` | — |
| `invitacion/wizard-de-aceptacion.tsx` | cliente | 2.306 | `WizardDeAceptacion`, `equiposElegibles`, `invitacionDeTorneo`, `proEnLaCuenta`, `pagoPendienteEquipoPro` | `arena-experience`, `club-invite-accept` | `teams` |
| `venues-owner/owner-venues-dashboard.tsx` | cliente | 580 | `OwnerVenuesDashboard` | `app/mis-canchas` (`:94`) | — |

### 3.3 Componentes grandes — subsección especial

#### `components/professors-screen.tsx` (2.300 líneas, 112.569 bytes, cliente) — **FIJADO POR LA SUITE DE SEGURIDAD**

Es el directorio público de profes y el alta guiada de una ficha. Exporta `ProfessorsScreen({ userId = null })` (`:944`). Usa las tablas `professors` y `user_roles` y la RPC `professors_mapa` (`:1150`); la lista pública filtra `.eq("status", "verified")` (`:1068`).

**Por qué el refactor está bloqueado:** hay múltiples pruebas que exigen, con `assert.match`, que ciertas estructuras vivan textualmente ADENTRO de este archivo. No es una convención: es un requisito de la suite que falla si el código se mueve a otro módulo.

| Estructura exigida (dentro del archivo) | Línea en el componente | Prueba que la exige (archivo:línea) |
|---|---|---|
| `function ProfessorRow(` | `components/professors-screen.tsx:114` | `tests/security/professor-profile.test.mjs:397` |
| `const professorFlowSteps = [` | `components/professors-screen.tsx:292` | `tests/security/source-invariants.test.mjs:1076` |
| `const ENTRADA_POR_ADAPTADO =` (leído al cargar el módulo) | `components/professors-screen.tsx:940-942` | `tests/security/home-mode-cards.test.mjs:257-260` |
| `const [soloAdaptado, setSoloAdaptado] = useState(ENTRADA_POR_ADAPTADO);` | `components/professors-screen.tsx:964` | `tests/security/home-mode-cards.test.mjs:261` |
| `export function ProfessorsScreen({ userId = null }` | `components/professors-screen.tsx:944` | `tests/security/source-invariants.test.mjs:1069` |
| `className="professor-start-card__cta"` / `className="professor-preview-card"` / `list="professor-neighborhood-options"` / `neighborhoods={neighborhoodSuggestions}` | (dentro del archivo) | `tests/security/source-invariants.test.mjs:1077-1080` |
| NO debe existir `ChevronDown` ni `professor-register-panel` | — | `tests/security/source-invariants.test.mjs:1081-1082` |
| Exactamente **2** ocurrencias de `className="professor-badge-adaptado"` | — | `tests/security/home-mode-cards.test.mjs:246` |
| No puede volver a definir `function paginasVisibles(` (debe importar `@/lib/pagination`) | — | `tests/security/source-invariants.test.mjs:629-642` |

Consecuencia concreta para el dueño: las piezas `ProfessorRow`, `professorFlowSteps` y `ENTRADA_POR_ADAPTADO` **no se pueden extraer a otro archivo** mientras esas aserciones existan; además la suite de seguridad lee el archivo **sin comentarios** en varios casos (`tests/security/source-invariants.test.mjs:624`, `tests/security/alta-minima-y-checklist.test.mjs:19`), así que no alcanza con "dejarlas en un comentario". Otros archivos que también dependen del contenido textual de `professors-screen.tsx`: `tests/security/professor-location.test.mjs:72`, `tests/security/professor-profile.test.mjs` (14 puntos) y `tests/security/home-mode-cards.test.mjs:226`.

#### `components/arena-experience.tsx` (5.473 líneas, 259.468 bytes, cliente)
El cuerpo de la app (`/app`). Importa y orquesta la mayoría de las pantallas internas: `arena-actions`, `professors-screen`, `venues-screen`, `stores-screen`, `user-menu`, `friendly-match-detail`, `equipo/alta-de-equipo-pasos`, `invitacion/wizard-de-aceptacion`, `torneo/*`, `draw-*`, `sponsor-experience`, `start-guide-panel`, `squad-bench-rail`, `player-*`, `live-*`, `payment-return-modal`, `matches-live-gateway`, `first-run-tutorial`, `public-interactive-demo`, `live-stream-safety-fields`. Consulta directamente `friendly_matches`, `team_formation_settings`, `team_members`, `user_roles`.

#### `components/phone-broadcast.tsx` (5.000 líneas, 232.441 bytes, cliente)
La pantalla de transmitir desde el teléfono (`/transmitir/[id]`). Usa `live_stream_events`. Es el segundo archivo más grande del proyecto.

#### `components/admin-*.tsx` (18 archivos)
Paneles del panel administrador. `admin-payments-panel.tsx` (2.603 líneas) es el mayor: orquesta pago, soporte, avisos, reviews y campañas, y consulta 8 tablas. `admin-tournaments-panel.tsx` (1.056) cubre torneos. `admin-venues-panel-parts.tsx` (244) y `admin-venues-panel.tsx` (379) se reparten el panel de canchas. `admin-list-controls.tsx` provee el paginado/filtro usado por los 7 restantes. `admin-daily-board.tsx` (109) y `admin-field.tsx` (36) son piezas reusables; `admin-realtime-notifications.tsx` (275) y `admin-reviews.tsx` (228) viven dentro de `admin-payments-panel`.

#### `components/venues-*.tsx` (6 de primer nivel + 1 en subcarpeta)
`venues-screen.tsx` (845) es el directorio; `venues-marketplace.tsx` (200), `venues-menu-hub.tsx` (89), `venues-pitch-hero.tsx` (48), `venues-register-panel.tsx` (34) y `venues-empty-map-prompt.tsx` (32) son sus piezas; `venue-map.tsx` (501) y `venue-own-map.tsx` (36) dibujan el mapa (usado por `/v/[slug]`); `venues-owner/owner-venues-dashboard.tsx` (580) es el panel del dueño (`/mis-canchas`).

#### `components/store-*.tsx` (+3 `.ts`)
`stores-screen.tsx` (914) es la vitrina (`stores`, `store_products`, `store_reports`, `ad_campaigns`); `store-products-panel.tsx` (249), `store-edit-forms.tsx` (241) y `store-register-form.tsx` (363) son sus piezas; `store-actions.ts`, `store-product-actions.ts` y `admin-stores-panel.tsx` (488) contienen las acciones y el panel de administración.

#### `components/equipo/alta-de-equipo-pasos.tsx` (944 líneas, cliente)
Alta de equipo por pasos; usa `PaymentConsole` y `payment-plan-form-utils`. Lo monta `arena-experience` (no tiene ruta propia).

#### `components/invitacion/wizard-de-aceptacion.tsx` (2.306 líneas, cliente)
Wizard de aceptación de invitación (a torneo/plantel); consulta `teams` (`owner_id`). Lo usan `arena-experience` y `club-invite-accept` (`/c/[code]`).

---

## 4. Hojas de estilo

Conteos reales medidos esta ronda (líneas = `.Count` de `Get-Content`; "reglas~" = ocurrencias de `{`). Todas las rutas son relativas al repo.

| Hoja | Líneas | Reglas~ | De qué se ocupa (evidencia) |
|---|---|---|---|
| `app/globals.css` | **47.838** | — (505 comentarios de bloque de primer nivel, 135 `@media`) | El sistema de diseño completo: variables de marca (`:root { color-scheme: dark; --bg:#05070d; --gold:#f1c75b; --cyan:#34c9ff; --green:#42e68c; --red:#ff6475 }`, `:1-14`), y las reglas de casi todas las pantallas internas. Lo importan casi todos los `layout.tsx` de rama (`app/app`, `app/p`, `app/v`, `app/c`, `app/club`, `app/federacion`, `app/t`, `app/f`, `app/i`, `app/offline`, `app/opiniones`, `app/contacto`, `app/eliminar-cuenta`, `app/terminos`, `app/privacidad`, `app/responsabilidad`, `app/obs`). Define la variable de navegación móvil `--fulbito-mobile-nav-clearance: calc(82px + env(safe-area-inset-bottom))` (`:30932`, `:33815`) y la clase `.professors-screen-flow` (`:36313`, `:37701`, `:42143`). |
| `app/critical.css` | 1.232 | 160 | Estilos mínimos del layout raíz para que la portada no parpadee. Único CSS que carga `app/layout.tsx` (`:7`). Empieza con su propio `:root` (`--critical-bg:#03070b`, `--critical-panel`, `--critical-line`, `--critical-ink`, `--critical-muted`, `--critical-cyan`, `--critical-gold`, `--critical-green`; `:1-11`). |
| `app/permisos.css` | 97 | 13 | Estilos del onboarding de permisos. Cargado por `app/layout.tsx` (`:8`), que a su vez monta `PermissionsOnboarding` (`:88`). |
| `app/ui-modern.css` | 268 | 23 | "CAPA MODERNA DE TODA LA INTERFAZ" (`:2`): unifica piezas compartidas (bordes, radios, foco, movimiento, tipografía, campos, botones) **sin tocar marcado** (`:11-14`). Cargada por las ramas que muestran tarjetas (`app/app`, `app/p`, `app/v`, `app/c`, `app/club`, `app/federacion`, `app/t`, `app/f`, `app/i`, `app/offline`, `app/opiniones`, `app/contacto`, `app/eliminar-cuenta`, `app/terminos`, `app/privacidad`, `app/responsabilidad`, `app/obs`). |
| `app/admin/admin-shell.css` | 892 | 108 | El envase del panel admin (`app/admin/layout.tsx:3`). |
| `app/app/torneo-menu.css` | 993 | 118 | Capa propia del menú de torneos dentro de `/app` (`app/app/layout.tsx:3`). Usa prefijo `tm-` (`:11`). |
| `app/t/[slug]/torneo-vivo.css` | 661 | 83 | Capa del portal público del torneo, importada DESPUÉS de `globals.css` para ganar por cascada (`app/t/[slug]/layout.tsx:10-11`). Documenta defectos medidos a 384 px (`:449`, `:494`). |
| `app/venue-ui.css` | 2.467 | 262 | Interfaz de canchas: ficha pública, directorio, filtros y panel de mapa (`:2`). Archivo aparte **por orden de cascada** (no usa `@layer`; `:4-17`). Cargada por `app/v/layout.tsx`, `app/app/app-layout` y `app/mis-canchas/layout.tsx`. |
| `app/club-ui.css` | 1.507 | 191 | Panel del club, de la federación y selector de categoría (`:2`). Se importa a mano clase por clase a propósito (se documenta un bug por selector `[class*="tag"]`, `:11-14`). Cargada por `app/c/layout.tsx`, `app/club/layout.tsx`, `app/federacion/layout.tsx` y `app/app/layout.tsx`. |
| `app/overlay/[id]/overlay.css` | 297 | 41 | Única hoja de la gráfica de transmisión (capa transparente sobre el video). Es lo único que carga `app/overlay/[id]/layout.tsx` (`:2`), sin `globals.css`, para que la pantalla sea liviana. |
| `app/opiniones/opiniones.css` | 527 | 66 | Propio de la pantalla `/opiniones` (`app/opiniones/layout.tsx:13`). |
| `app/transmitir/[id]/enviar.css` | 2.969 | 350 | Propio de la pantalla de transmitir (`app/transmitir/[id]/page.tsx:5`). La hoja más grande fuera de `globals.css`. |
| `app/contacto/contacto.css` | 151 | 22 | Propio de `/contacto` (`app/contacto/layout.tsx:9`). |
| `app/eliminar-cuenta/eliminar-cuenta.css` | 83 | 11 | Propio de `/eliminar-cuenta` (`app/eliminar-cuenta/layout.tsx:3`). |

Hojas temporales en la raíz del repo (fuera de `app/`, no referenciadas por ninguna ruta): `.tmp-banner-tiendas.css` (22 líneas, 696 bytes) y `.tmp-upgrade-arranque.css` (142 líneas, 3.392 bytes). Son basura de trabajo, no forman parte del build.

> Nota de desactualización (con evidencia): los comentarios de `app/venue-ui.css:7` ("1,1 MB y 44.000 lineas") y `app/app/torneo-menu.css:6` ("1.075.980 bytes y 44.376 lineas") describen un `globals.css` más chico que el medido hoy (1.178.497 bytes, 47.838 líneas). Los comentarios quedaron viejos; el archivo creció ~100 KB desde que se escribieron.

---

## 5. NO VERIFICADO

Lo siguiente no se pudo comprobar en esta ronda (no se afirma nada al respecto):

1. **"184 archivos" en `components/**`.** El pedido lo afirmaba; el conteo real medido es **136** (116 de primer nivel + 20 en subcarpetas). No se encontró de dónde sale el 184.
2. **La afirmación "a menos de 600 bytes de los 270.000" de `arena-experience.tsx`** (`app/c/[code]/page.tsx:23`, `app/club/page.tsx:24`). El archivo mide 259.468 bytes: faltan 10.532 para 270.000. No se verificó contra qué se midió el comentario.
3. **Interior de `components/arena-experience.tsx` (5.473 líneas)** y de `phone-broadcast.tsx` (5.000), `payment-plan-forms.tsx` (2.459), `payment-plan-form-utils.tsx` (1.360) y `sponsor-experience.tsx` (2.001): no se leyeron línea por línea. Lo documentado de ellos es sólo lo medido por importaciones/consultas (tablas y `rpc`) y por los comentarios citados, no su lógica completa. En particular, las interacciones (wizards, drag, estados) de esas pantallas internas de `/app` no se enumeraron.
4. **Estados "cargando"/"error" por componente cliente.** Sólo se documentaron los vacíos explícitos de las páginas de servidor. Los estados internos de los componentes de `arena-experience` no se relevaron.
5. **`notFound()` frente a estado-vacío:** se verificó caso por caso en las páginas leídas, pero no se auditó el `not-found.tsx`/`error.tsx` global (no se encontraron archivos de ese tipo listados por `Get-ChildItem -Include page.tsx,layout.tsx`; no se buscó con otros nombres).
6. **El "384 × 749 px medido por el dueño".** Se verificó el ancho 384 como referencia de medición en el código/tests y el alto 749 en `tests/security/partidos-abre-solo-lo-elegido.test.mjs:26`, y el UA SM-S711B en `tests/security/browser-auth-routing.test.mjs`. No existe una fuente en el repo que registre el par "384 × 749" atribuido al dueño ni la marca del equipo fuera de esos tests.
7. **Uso de `review-form.tsx`, `logout-button.tsx`, `match-replay-panel.tsx` y `slide-submit-button.tsx`.** Se midió que ningún archivo los importa (sólo se los nombra en comentarios). No se determinó si son código muerto definitivo o si se importan por medios no cubiertos por la búsqueda (p. ej. import dinámico por variable), aunque se buscó el nombre del archivo y el nombre del export en todo `app/**` y `components/**`.
8. **Origen de datos de los componentes cliente que reciben todo por props.** Para esos se listan las tablas que aparecen dentro del propio archivo (p. ej. `stores-screen`, `sponsor-experience`), pero varias consultas pueden vivir en `arena-experience.tsx` o en `lib/`; no se trazó cada `props` hasta su consulta.
9. **`components/professor-actions.ts`, `store-actions.ts`, `store-product-actions.ts`** no se abrieron enteros: se documentó su tipo y sus importadores, no cada acción.
10. **Contenido completo de `app/globals.css`.** Sólo se buscó por selector/comentario (no se leyó entero, por tamaño). La descripción de la sección 4 se apoya en sus variables iniciales, su conteo y selectores puntuales, no en una lectura completa.
11. **`draw-machine-canvas.tsx`** no expone `export function` (el escaneo no encontró export con ese patrón); no se determinó cómo se importa exactamente (posible export por otro patrón, p. ej. `export class` o asignación).
