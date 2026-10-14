# RUTAS Y APIS — Fulbito Arena

Repositorio analizado (solo lectura): `C:\Users\paulo\AccioWork\2026-10-07-18-12-15-314-3b60b420\fulbito-pwa`
Rama: `main` · Commit: `2561bf7b6bd57a8e59d4eb7328a232fd3f5216cd` ("Corregir un comentario que quedo mintiendo el mismo dia")
Verificado con `git rev-parse HEAD` (ver sección final).

Todas las citas de este documento son `archivo:linea` del repo, verificadas en esta ronda leyendo el archivo con numeración de líneas.

---

## 0. Cómo se armó la lista de rutas

No se usó una lista escrita a mano. Se ejecutó:

```
Get-ChildItem -Recurse .\app -File | Where-Object { $_.Name -match 'route\.(ts|tsx)$|actions\.ts$|manifest\.ts|robots\.ts|sitemap\.ts' }
```

Resultado real: **70 archivos `route.ts`/`route.tsx`**, **1 archivo de Server Actions** (`app/contacto/actions.ts`) y **3 archivos de metadatos** (`manifest.ts`, `robots.ts`, `sitemap.ts`).

Reparto de los 70 handlers: 1 es `.tsx` (`app/p/[slug]/tarjeta-estado/route.tsx`) y 69 son `.ts`.

---

## 1. TABLA RESUMEN (una fila por ruta)

Leyenda de "Auth": **Pública** = sin sesión ni secreto; **Sesión** = usuario autenticado (`supabase.auth.getUser()`); **+rol** = además un rol/permiso; **Admin** = `requirePrimaryAdmin()` (`lib/admin-server.ts:43`); **Cron** = secreto en cabecera; **Firma** = HMAC del proveedor; **Token** = token de un solo uso del recurso.

| # | Ruta | Métodos | Auth requerida | Tabla(s)/servicio principal(es) |
|---|------|---------|----------------|----------------------------------|
| 1 | `/api/payments/mercadopago/webhook` | POST, GET | Firma HMAC Mercado Pago | `payment_requests` |
| 2 | `/api/payments/mercadopago/preference` | POST | Sesión + MP habilitado | `payment_requests` (+`billing_plan_settings`, `billing_promotions`, `account_entitlements`) |
| 3 | `/api/payments/mercadopago/subscription` | POST | Sesión + MP habilitado | `payment_requests` (+`billing_plan_settings`, `billing_promotions`, `account_entitlements`) |
| 4 | `/api/payments/mercadopago/cancel-checkout` | POST | Sesión (dueño del pago) | `payment_requests` |
| 5 | `/api/payments/mercadopago/return` | GET | Pública | `payment_requests` |
| 6 | `/api/payments/mercadopago/reconcile-checkouts` | GET | Cron (`CRON_SECRET`) | `payment_requests` |
| 7 | `/api/live/score` | POST | Sesión + permiso del partido | `matches`, `friendly_matches` |
| 8 | `/api/live/escudo` | GET | Pública | proxy a Supabase Storage |
| 9 | `/api/live/events/auto-create` | POST | Sesión + `canCreateLiveStream` | `live_stream_events`, `live_stream_audit_logs` |
| 10 | `/api/live/events/[id]/ingest` | GET | Sesión | `live_stream_events` |
| 11 | `/api/live/kick/callback` | GET | Pública (state cookie) | (reexporta `oauth/callback`) |
| 12 | `/api/live/kick/ingest` | POST | Sesión + `canCreateLiveStream` | `friendly_matches`, `live_stream_events` |
| 13 | `/api/live/kick/oauth/callback` | GET | Pública (state + PKCE cookie) | — |
| 14 | `/api/live/kick/oauth/start` | GET | Sesión | — |
| 15 | `/api/live/kick/status` | GET | Sesión | — |
| 16 | `/api/live/oauth/callback` | GET | Pública (state cookie) | — |
| 17 | `/api/live/oauth/start` | GET | Pública | — |
| 18 | `/api/live/overlay/[id]` | GET | Pública | (lectura, no escribe) |
| 19 | `/api/live/puente/whip` | POST | Sesión + `canCreateLiveStream` | `friendly_matches`, `matches`, `tournaments` |
| 20 | `/api/live/replay` | GET, POST | GET pública / POST Sesión + permiso | `live_stream_events` |
| 21 | `/api/live/replay-clips` | POST | Sesión (+RLS) | `live_stream_events`, `live_replay_clips` |
| 22 | `/api/live/voz` | GET, POST | GET pública / POST Sesión | — (motor de voz externo) |
| 23 | `/api/live/youtube/ingest` | GET, POST | Sesión + `canCreateLiveStream` | `friendly_matches` |
| 24 | `/api/live/youtube/partido` | POST, DELETE | Sesión + `canCreateLiveStream` | `matches`, `friendly_matches`, `live_stream_events` |
| 25 | `/api/live/youtube/sorteo` | POST | Sesión + `canCreateLiveStream` | `tournaments` |
| 26 | `/api/tournaments` | GET, POST | GET sin sesión (devuelve `[]`) / POST Sesión | `tournaments`, `tournament_draws` |
| 27 | `/api/tournaments/[tournamentId]` | PATCH, DELETE | Sesión + organizador / `canManageStaff` | `tournaments`, `matches`, `tournament_teams` |
| 28 | `/api/tournaments/[tournamentId]/draw` | POST | Sesión + organizador | `tournaments`, `tournament_draws`, `tournament_teams`, `teams`, `matches` |
| 29 | `/api/tournaments/[tournamentId]/match-sheet` | POST | Sesión + `canOperate` | (vía `createMatchSheetEntry`) |
| 30 | `/api/tournaments/[tournamentId]/staff` | POST | Sesión + `canManageStaff` | `tournament_staff` |
| 31 | `/api/tournament-teams` | POST | Sesión + dueño del equipo + Equipo Pro | `teams`, `account_entitlements`, `tournament_teams`, `tournaments` |
| 32 | `/api/teams` | POST, PATCH, DELETE | Sesión + dueño del equipo | `teams` |
| 33 | `/api/teams/categoria` | POST | Sesión + dueño del equipo | `teams` |
| 34 | `/api/clubes/afiliacion` | POST | Sesión + dueño del club | `professors` |
| 35 | `/api/clubes/cuerpo-tecnico` | POST | Sesión + dueño equipo/club | `teams`, `professors`, `team_staff` |
| 36 | `/api/clubes/invitar-equipo` | POST | Sesión + dueño del club | `club_invites` |
| 37 | `/api/clubes/sumar-equipo` | POST | Sesión | `club_invites`, `teams` (vía RPC `accept_club_invite`) |
| 38 | `/api/admin/emails/send` | GET, POST | Admin | `email_campaign_messages`, `email_campaigns` |
| 39 | `/api/admin/escudos` | POST | Admin | `teams` + Supabase Storage |
| 40 | `/api/admin/grants` | GET, POST | Admin | `payment_requests`, `profiles`, `account_entitlements` |
| 41 | `/api/admin/match-results/review` | POST | Sesión + admin/organizador/staff | `match_result_submissions`, `matches` |
| 42 | `/api/admin/notifications` | POST | Admin | `tournaments`, `tournament_teams`, `teams`, `team_members`, `user_notifications` |
| 43 | `/api/admin/notifications/renewals` | POST (admin) / GET (cron) | Admin **o** `CRON_SECRET` | `account_entitlements`, `user_notifications` |
| 44 | `/api/admin/payment-requests/credit` | POST | Admin | `payment_requests` |
| 45 | `/api/admin/payment-requests/reconcile-mercadopago` | POST | Admin (+`CRON_SECRET`) | (proxy a `reconcile-checkouts`) |
| 46 | `/api/admin/payment-requests/review` | POST | Admin | `payment_requests`, `tournaments` |
| 47 | `/api/admin/stream-safety/review` | POST | Admin (`hasAllowedAdminAccess`) | `live_stream_events`, `stream_consent_requests`, `friendly_match_stream_safety` |
| 48 | `/api/admin/tournament-match-sheet` | POST | Admin | (vía `createMatchSheetEntry`) |
| 49 | `/api/admin/users/block` | POST | Admin | `user_blocks`, `payment_requests`, `payment_messages` |
| 50 | `/api/notifications/dispatch` | GET, POST | Cron / Admin | `user_notifications` |
| 51 | `/api/push/dispatch` | POST | Cron / secret webhook / Admin | `user_notifications`, `push_subscriptions` |
| 52 | `/api/push/subscribe` | GET, POST, DELETE | GET pública / POST+DELETE Sesión | `push_subscriptions` |
| 53 | `/api/invite-links` | POST, PATCH | Sesión | `invite_links`, `tournaments`, `teams`, `account_entitlements` |
| 54 | `/api/stream-consents` | POST | Sesión | `stream_consent_requests`, `live_stream_events`, `friendly_match_stream_safety` |
| 55 | `/api/stream-consents/[token]` | GET, POST | Pública (token) | `stream_consent_requests`, `live_event_media_consents` |
| 56 | `/api/almacenamiento/firma` | POST | Sesión | R2 (sin tabla) |
| 57 | `/api/map-style` | GET | Pública | OpenFreeMap |
| 58 | `/api/reverse-geocode` | GET | Pública | Nominatim (OSM) |
| 59 | `/api/reference-points` | GET | Pública | Overpass (OSM) |
| 60 | `/api/account/delete` | POST | Sesión | `auth.users` (cascada) + Storage |
| 61 | `/api/legal/accept` | POST | Sesión | RPC `record_legal_acceptance` |
| 62 | `/api/cron/calentar-placas` | GET, POST | Cron / Admin | — (pide `/sitemap.xml`) |
| 63 | `/api/cron/push` | GET, POST | Cron / Admin | `user_notifications`, `push_subscriptions` |
| 64 | `/api/version` | GET | Pública | — |
| 65 | `/api/my/venues/[venueId]` | PATCH | Sesión + dueño | `venues` |
| 66 | `/api/auth/callback` | GET | Pública (OAuth Google) | `user_roles` |
| 67 | `/api/auth/start` | GET | Pública | — |
| 68 | `/f/[code]/og.webp` | GET | Pública | (imagen generada) |
| 69 | `/i/[code]/og.webp` | GET | Pública | (imagen generada) |
| 70 | `/p/[slug]/tarjeta-estado` | GET | Pública | (imagen generada) |
| — | `app/manifest.ts` | (MetadataRoute) | Pública | — |
| — | `app/robots.ts` | (MetadataRoute) | Pública | — |
| — | `app/sitemap.ts` | (MetadataRoute) | Pública | `professors`, `venues`, `tournaments`, `teams`, `team_members` |

Rutas **públicas sin ninguna auth** (sin sesión, sin secreto, sin token): #5, #8, #11, #13, #16, #17, #18, #22 (solo GET), #26 (solo GET devuelve lista vacía), #52 (solo GET), #55, #57, #58, #59, #64, #66, #67, #68, #69, #70 y las tres de metadatos.

---

## 2. DETALLE POR RUTA

### 2.1 Pagos (Mercado Pago)

#### 2.1.1 `POST` y `GET` `/api/payments/mercadopago/webhook` — `app/api/payments/mercadopago/webhook/route.ts`
- **Métodos**: `POST` (`:84`) y `GET` (`:248`); el `GET` delega en `POST` (`:249`).
- **Auth**: no usa sesión. Se autentica con la **firma HMAC de Mercado Pago**. Si falta el access token del proveedor responde `503` ("Mercado Pago no esta configurado.", `:85`).
- **Entrada**:
  - Query: `data.id` o `id`, `topic` o `type` (`:75-76`, `:86`).
  - Body (si no viene por query): JSON con `data.id` / `id` y `type` / `topic` (`readWebhookPayload`, `:74-82`).
  - Cabeceras usadas para la firma: `x-signature` y `x-request-id` (`:92-93`).
- **Validación de firma** (`verifyMercadoPagoSignature`, `lib/mercadopago.ts:418-460`):
  - El secreto sale de `MERCADOPAGO_WEBHOOK_SECRET` (`lib/mercadopago.ts:51-53`).
  - Si el secreto está vacío → `return false` (`lib/mercadopago.ts:428`). Si no viene `x-signature` → `false` (`:429`). Se parsea `ts` y `v1` del header (`:431-437`); sin ambos → `false`.
  - Manifest: `id:<dataId.toLowerCase()>;request-id:<requestId>;ts:<timestamp>;` (`:439-444`). El `ts` **no** se valida contra ventana temporal.
  - La guarda `if (!/^[a-f0-9]{64}$/i.test(hash)) return false;` (`:449`) evita un `RangeError` de `timingSafeEqual` (comentario `:446-448`).
  - Comparación en tiempo constante con `crypto.timingSafeEqual` (`:456`).
- **Qué pasa si no valida** → `if (!signatureOk) return NextResponse.json({ error: "Firma invalida." }, { status: 401 })` (`webhook/route.ts:95`).
- **Sin eventId** → responde `200 { ok: true, ignored: "missing_event_id" }` (`:88`).
- **Tablas/Servicios**: `payment_requests` (búsqueda por `external_reference`, `:117`, y por `provider_subscription_id`, `:123`). Consulta a la API de Mercado Pago (`getMercadoPagoPayment/Preapproval/PreapprovalPlan`, `:102-106`).
- **Cliente Supabase**: `createSupabaseServiceClient()` (`:97`); sin `SUPABASE_SERVICE_ROLE_KEY` → `500` (`:98`).
- **Respuestas de error**: `503` sin token MP (`:85`); `401` firma inválida (`:95`); `500` sin service role (`:98`); `400` error al leer/actualizar `payment_requests` (`:118`, `:124`, `:178`).
- **Reglas de negocio**: compara el importe informado contra `existing.amount` y si no coincide marca `provider_status = "amount_mismatch"` para revisión manual (`:151-166`). Aprueba con estados `approved|authorized|active` (`:157-158`). Si la entrega del beneficio falla, deja `provider_status = "approved_activation_pending"` (`:218-225`).
- **Respuesta OK**: `{ ok: true, status, topic, paymentRequestId }` (`:245`).
- **Config de ruta**: ninguna exportada.

#### 2.1.2 `POST` `/api/payments/mercadopago/preference` — `app/api/payments/mercadopago/preference/route.ts`
- **Auth**: Sesión obligatoria. `supabase.auth.getUser()` → `401` ("Tenes que entrar con Google.") (`:31-32`). Además exige que Mercado Pago esté habilitado para el usuario: `mercadoPagoEnabledForUser(auth.user.email)` → `403` (`:36-38`). Sin `MERCADOPAGO_ACCESS_TOKEN` → `503` (`:33-35`).
- **Body (JSON, `readJsonObject`, `:40-41`)**: `planCode`, `targetType`, `targetId`, `title`, `amount`, `note`, `metadata`. Validaciones: `planCode` ∈ `["team_pro","tournament_pro","featured_venue","sponsor","professor_pro"]` (`:11`, `:52`); `targetType` ∈ `["team","tournament","venue","sponsor","professor"]` (`:12`, `:53`); `title` no vacío (`:54`); `amount > 0` (`:55`). El importe se valida contra el precio vigente (`validAmountForPlan`, `:22-26`, `:90-92`).
- **Tablas**: `billing_plan_settings`, `billing_promotions` (`:57-62`), `account_entitlements`, `payment_requests` (`:74-77`), insert/update en `payment_requests` (`:105-125`, `:165-175`).
- **Cliente Supabase**: `createSupabaseServerClient()` (clave publishable, sujeto a RLS) (`:29`).
- **Errores**: `500` sin Supabase (`:30`); `401` sin sesión (`:32`); `503` sin token MP (`:34`); `403` MP no habilitado (`:37`); `400` plan/destino/título/importe inválidos (`:52-55`, `:63-64`, `:88`, `:91`), error de lectura/escritura (`:63-64`, `:102`, `:126`); `409` si ya hay un pago pendiente para ese plan (`:103`); `502` si falla la creación de la preferencia en MP (`:188`).
- **No usa** `runtime`/`dynamic`.

#### 2.1.3 `POST` `/api/payments/mercadopago/subscription` — `app/api/payments/mercadopago/subscription/route.ts`
- Igual estructura que `preference` pero para **suscripción automática mensual**. Auth idéntica (`:28-37`).
- **Plan/target permitidos**: `["team_pro","tournament_pro","featured_venue"]` y `["team","tournament","venue"]` (`:8-9`).
- **Validaciones extra**: exige `targetId` o un borrador de destino (`hasFulfillmentDraft`, `:48`, `:52`); `billing_period` debe ser `"monthly"` (`:55-57`); `amount` debe ser igual al precio mensual (`:92`).
- **Errores**: `400`/`409` análogos; en el `catch` decide `400` (error de configuración), `503` (error temporal) o `502` (resto) según el texto (`:177-179`).
- Llama a `createMercadoPagoPreapprovalPlan` (`lib/mercadopago.ts:325`).

#### 2.1.4 `POST` `/api/payments/mercadopago/cancel-checkout` — `app/api/payments/mercadopago/cancel-checkout/route.ts`
- **Auth**: Sesión (`:23-24`, `401` si falta). Usa **dos** clientes: `createSupabaseServerClient()` (`:21`) y `createSupabaseServiceClient()` (`:25`); sin service role → `503` (`:26-34`).
- **Body (JSON)**: `paymentRequestId` obligatorio (`:38-39`).
- **Autorización de recurso**: consulta `payment_requests` filtrando por `.eq("requester_id", auth.user.id)` (`:44-45`); si no existe → `404 { cancelled: false, reason: "not_found" }` (`:55`).
- **Tabla**: `payment_requests` (update a `cancelled`, `:130-148`).
- **Errores**: `503` sin service role (`:31-34`); `400` sin `paymentRequestId` (`:39`) o error de select/update (`:53`, `:157`); `404` no encontrado (`:55`); `409` cuando la DB no devuelve la fila actualizada (`:82`, `:162`) o cuando MP ya aprobó (`:109-115`, `reason: "provider_already_approved"`).
- Consulta a Mercado Pago `getMercadoPagoPreapproval` / `cancelMercadoPagoPreapproval` (`:100`, `:118`).

#### 2.1.5 `GET` `/api/payments/mercadopago/return` — `app/api/payments/mercadopago/return/route.ts`
- **Auth**: Pública. Se identifica el pago por query.
- **Query**: `payment_request_id`, o `preapproval_id` / `preapproval_plan_id` / `preference_id`, `collection_id` / `payment_id` (`:45-49`).
- **Tabla**: `payment_requests` (select `:51-60`, update `:138-143`). Cliente servicio (`createSupabaseServiceClient()`, `:42`); sin él redirige a `/?payment=mercadopago-server-error` (`:43`).
- **Comportamiento**: es una ruta de **redirección** (no JSON). Redirige a `/?payment=<estado>` con `redirectHome` (`:13-17`). Estados posibles: `mercadopago-config-error` (`:40`), `mercadopago-server-error` (`:43`), `mercadopago-missing-reference` (`:57`), `mercadopago-request-not-found` (`:61`), `mercadopago-update-error` (`:144`), `mercadopago-activation-pending` (`:171`), `mercadopago-approved` / `mercadopago-failure` / `mercadopago-pending` (`:175`).
- Si la consulta a MP falla y el pago ya estaba `active`, reconstruye un payload cacheado (`:77-89`).

#### 2.1.6 `GET` `/api/payments/mercadopago/reconcile-checkouts` — `app/api/payments/mercadopago/reconcile-checkouts/route.ts`
- **Auth propia** (no usa `lib/cron-auth.ts`): lee `process.env.CRON_SECRET` (`:72`); si no está configurado → `503` (`:74`); si `Authorization !== "Bearer <CRON_SECRET>"` → `401` (`:75`).
- **Query**: ninguna. Body: ninguno.
- **Tablas**: `payment_requests` (select `:82-89`, update `:106-116`, `:149-154`). Cliente servicio (`:78`), sin él → `503` (`:79`).
- **Lógica**: toma hasta 50 pagos MP en `checkout_pending`/`pending_review` con `created_at` anterior a 45 minutos (`:81-89`), y reconcilia contra MP.
- **Respuesta**: JSON con conteos `{ checked, approved, rejected, cancelled, stillPending, errors }` (`:92-99`, `:180`).
- **Errores**: `400` error de lectura/update (`:90`).

---

### 2.2 Vivo / Transmisión

#### 2.2.1 `POST` `/api/live/score` — `app/api/live/score/route.ts`
- **Auth**: Sesión (`:162-166`, `401` sin usuario: "Entra con Google para cargar el marcador en vivo.").
- **Body (JSON)**: `friendlyMatchId` o `matchId` (uno obligatorio, `:182`), `slot` (`"home"|"away"`), `delta`, `finalizar` (bool), `marcador: { home, away }` (solo junto a `finalizar`, `normalizarCorreccion`, `:79-88`).
- **Permisos** (dos caminos):
  - Amistoso: admin, creador del amistoso, u dueño/capitán/coach de los equipos (`managesTeam`, `:118-131`; chequeo `:206-213` → `403`).
  - Torneo: `getTournamentAccess(...).canOperate` o dueño de la cancha del partido (`:287-295` → `403`).
- **Tablas**: `friendly_matches` (`:198-202`, update `:226-235`, `:257-265`), `matches` (`:279-283`, update `:338-347`, `:369-377`), `teams`/`team_members` (`:120-129`), `venues` (`:290`), `user_roles` (`:193`).
- **Cliente**: `createSupabaseServerClient()` (RLS) (`:159`).
- **Errores**: `500` sin Supabase (`:160`); `401` sin sesión (`:165`); `400` JSON inválido (`:172`), falta partido (`:182`/`:215`), falta slot/delta (`:247`/`:359`), marcador de corrección inválido (`:220`/`:304`), partido sin los dos equipos (`:297-299`); `404` partido no encontrado (`:204`/`:285`); `403` sin permiso (`:212`/`:294`) y ventana cerrada (`:254`/`:366`) y RLS que devuelve error de update (`:237`/`:267`/`:349`/`:379`); `409` al cerrar un partido no cerrable (`:224`/`:308`) o si el acta es ilegal (`:336`).
- **Regla**: el cierre pasa por `sePuedeCerrarElActa` (`lib/fixtures.ts`) para eliminatorias (`:328-336`, comentario `:311-327`).

#### 2.2.2 `GET` `/api/live/escudo` — `app/api/live/escudo/route.ts`
- **Auth**: Pública. `export const dynamic = "force-dynamic"` (`:12`).
- **Query**: `url` obligatoria (`:17`).
- **Validación**: debe ser `https`, host terminado en `.supabase.co` y path que empiece con `/storage/v1/object/public/` (`almacenamiento` regex `:14`, chequeo `:26-28`). Si no → `403` ("Solo escudos del almacenamiento de Fulbito.").
- **Respuesta**: imagen (bytes) con `Content-Type` del origen o `image/png` y `Cache-Control: public, max-age=86400` (`:34-39`).
- **Errores**: `400` URL inválida (`:23`), `403` destino no permitido (`:27`), `502` fallo de fetch (`:32`, `:41`).

#### 2.2.3 `POST` `/api/live/events/auto-create` — `app/api/live/events/auto-create/route.ts`
- **Auth**: Sesión (`:42-43`, `401`). Luego `canCreateLiveStream(...)` (`:120-137` → `403`).
- **Body**: `tournamentId`, `friendlyMatchId`, `matchId`, `mode`, `streamType`, `streamProvider`, `title`, `description`, `youtubeWatchUrl`, `watchUrl`, `visibility`, `scheduledStartAt`, `sponsorName`, `sponsorUrl`, `minorSafety`.
- **Validaciones**: `mode` ∈ `["external_link","official_auto","official_manual"]` (`:28`); `mode === "official_manual"` → `403` (`:67`); `streamType` ∈ `["match","final","draw","training","press","other"]` (`:29`); `visibility` ∈ `["public","unlisted","private"]` (`:30`); falta torneo/amistoso → `400` (`:65`); falta partido → `400` (`:66`); `decideStreamSafety` puede rechazar (`:62`, `:68`).
- **Tablas**: `friendly_matches` (`:72`), `live_stream_events` (`:102-110`, insert `:217-248`), `live_stream_audit_logs` (insert `:252-267`), `profiles` (upsert `:86-90`).
- **Clientes**: `createSupabaseServerClient()` (`:39`) y `createSupabaseServiceClient()` para asegurar el perfil (`:85`).
- **Errores**: `500` sin Supabase (`:40`); `401` (`:43`); `400` JSON inválido (`:49`), validaciones (`:65-68`), link externo inválido (`:143-148`), insert falla (`:250`); `403` sin elegibilidad (`:136`) o sin canal del proveedor (`:162-167`); `404` amistoso no encontrado (`:73`); `502` si YouTube falla (`:205`).
- Llama a `crearTransmision` (`lib/youtube-live`) para el modo `official_auto` con YouTube (`:190-207`).

#### 2.2.4 `GET` `/api/live/events/[id]/ingest` — `app/api/live/events/[id]/ingest/route.ts`
- **Auth**: Sesión (`:20-23`, `401`).
- **Params**: `[id]` = id del evento (`:25`).
- **Tabla**: `live_stream_events` (`:26-30`).
- **Respuesta**: datos de ingesta de YouTube (`datosDeIngesta`) + estado (`estadoDeTransmision`), con `Cache-Control: no-store` (`:46-49`).
- **Errores**: `500` sin Supabase (`:18`); `401` (`:22`); `404` evento no encontrado (`:33`); `409` sin `youtube_stream_id`/`youtube_broadcast_id` (`:36-38`); `502` fallo YouTube (`:52`).

#### 2.2.5 `GET` `/api/live/kick/callback` — `app/api/live/kick/callback/route.ts`
- **Auth**: Pública. Es solo `export { GET } from "../oauth/callback/route"` (`:9`) — reexporta el handler de `kick/oauth/callback` porque esa dirección está registrada en la consola de Kick (comentario `:1-8`).

#### 2.2.6 `POST` `/api/live/kick/ingest` — `app/api/live/kick/ingest/route.ts`
- **Auth**: Sesión (`:22-23`, `401`) + `canCreateLiveStream` (`:43-53` → `403`).
- **Body**: `friendlyMatchId` obligatorio (`:32-33`), `scheduledStartAt` opcional.
- **Tablas**: `friendly_matches` (`:35-39`), `live_stream_events` (select `:67-75`, insert `:79-96`).
- **Respuesta**: `{ allowed: true, clave, grafica, origen, servidor, titulo, urlDelVivo }` (`:102-111`). La clave del canal Kick **no se guarda** en la fila; se lee del canal (`datosParaTransmitirEnKick`, `:58`).
- **Errores**: `500` (`:20`), `401` (`:23`), `400` JSON inválido (`:29`) o falta `friendlyMatchId` (`:33`) o insert falla (`:97`), `403` sin permiso (`:53`), `404` amistoso no encontrado (`:40`), `502` no se pudo leer el canal de Kick (`:61`).

#### 2.2.7 `GET` `/api/live/kick/oauth/callback` — `app/api/live/kick/oauth/callback/route.ts`
- **Auth**: Pública, protegida por `state` + PKCE en cookies httpOnly (`kick_oauth_state`, `kick_oauth_verifier`, `:15-16`).
- **Validación**: sin `code` → `400` (`:32`); `state !== esperado` o vacío → `400` (`:34`); sin verificador → `400` (`:35`).
- **Respuesta**: HTML (`Cache-Control: no-store`), `200` "Canal de Kick conectado" (`:44`) o `502` si `intercambiarCodigoDeKick` falla (`:41`). Limpia las cookies al responder (`:27-28`).
- Detecta `kick/callback` como alias (ver 2.2.5).

#### 2.2.8 `GET` `/api/live/kick/oauth/start` — `app/api/live/kick/oauth/start/route.ts`
- **Auth**: Sesión (`:17-18`, `401`). Solo el usuario autenticado puede iniciar la conexión del canal.
- **Respuesta**: redirección a la pantalla de autorización de Kick (`:33`), y setea cookies `kick_oauth_state` + `kick_oauth_verifier` httpOnly `maxAge: 600`, `sameSite: "lax"`, `secure` si https (`:34-42`), `Cache-Control: no-store` (`:43`).
- **Errores**: `500` sin Supabase (`:15`) o si falla `crearVerificacionDeKick` (`:30`), `401` (`:18`).

#### 2.2.9 `GET` `/api/live/kick/status` — `app/api/live/kick/status/route.ts`
- **Auth**: Sesión (`:16-17`, `401`).
- **Sin body**.
- **Respuesta**: `{ alAire, conectado: true, hasClave, hasServidor, origen, servidorEmpiezaCon, titulo }` (`:21-29`). Nunca devuelve los valores secretos, solo si existen.
- **Errores**: `500` sin Supabase (`:14`), `401` (`:17`); si `datosParaTransmitirEnKick` falla, responde `200 { conectado: false, error }` (`:31-34`).

#### 2.2.10 `GET` `/api/live/oauth/callback` — `app/api/live/oauth/callback/route.ts`
- **Auth**: Pública; se valida `state` contra la cookie `fulbito_live_oauth_state` (`:22`). Sin `code`/`state` válido → `400` (`:24`).
- **Respuesta**: HTML **con el refresh token de YouTube en pantalla** para copiarlo a `YOUTUBE_REFRESH_TOKEN` (`:49-55`); tramite de arranque único (comentario `:1-12`). `Cache-Control: no-store`.
- **Errores**: `400` si Google devuelve `error` (`:20`) o state no coincide (`:24`); `500` si faltan `YOUTUBE_CLIENT_ID`/`YOUTUBE_CLIENT_SECRET` (`:30`); `502` si no viene `refresh_token` (`:46`).

#### 2.2.11 `GET` `/api/live/oauth/start` — `app/api/live/oauth/start/route.ts`
- **Auth**: **Pública** (no comprueba sesión). Arma la URL de autorización de Google con `scope youtube.force-ssl`, `access_type=offline`, `prompt=consent` (`:29-32`) y `state` en cookie httpOnly (`:36-42`).
- **Errores**: `500` si falta `YOUTUBE_CLIENT_ID` (`:18`).

#### 2.2.12 `GET` `/api/live/overlay/[id]` — `app/api/live/overlay/[id]/route.ts`
- **Auth**: Pública **a propósito** (lo consume el navegador de OBS sin sesión; comentario `:7-13`). `export const dynamic = "force-dynamic"` (`:5`).
- **Params**: `[id]` (`:21`).
- **Respuesta**: snapshot de la gráfica (`loadLiveOverlaySnapshot`), `Cache-Control: no-store` (`:27`).
- **Errores**: `500` sin Supabase (`:18`), `404` partido no encontrado (`:24`). Solo lee, no escribe.

#### 2.2.13 `POST` `/api/live/puente/whip` — `app/api/live/puente/whip/route.ts`
- **Auth**: Sesión (`:26-27`, `401`) + `canCreateLiveStream` en tres ramas: sorteo de torneo (`:65-73`), amistoso (`:82-91`), partido de torneo (`:113-122`). Todas → `403`.
- **Query**: `matchId` (amistoso o partido), `tournamentId` (sorteo), `canal` (por defecto `"kick"`, `:145`). Falta ambos → `400` (`:43-45`).
- **Body**: el "ofrecimiento" SDP en texto plano (`request.text()`, `:160`).
- **Tablas**: `tournaments` (`:58-62`), `friendly_matches` (`:75-79`), `matches` (`:106-110`).
- **Config**: `PUENTE_WHIP_URL` (sin él → `503`, `:146-147`), `PUENTE_POR_PARTIDO` (feature flag, `:148`), `PUENTE_USUARIO`/`PUENTE_CLAVE` (credenciales Basic hacia el puente, `:157-158`, `:169-171`).
- **Respuesta**: SDP del puente con status `201` (`:185-188`). Si el puente no es OK, devuelve su mismo status (`:180-183`).
- **Errores**: `500` (`:24`), `401` (`:27`), `400` (`:44`, `:161`), `404` torneo/partido no encontrado (`:63`, `:111`), `403` sin permiso (`:73`, `:91`, `:122`), `503` puente no configurado (`:147`, `:155`), `502` no se pudo hablar con el puente (`:176`).

#### 2.2.14 `GET` y `POST` `/api/live/replay` — `app/api/live/replay/route.ts`
- **GET (público)**: lee el replay guardado por `matchId` (query, `:122-123`). Usa `createSupabaseServiceClient() ?? supabase` (`:125`). Busca por `match_id` y luego por `friendly_match_id` (`:127-142`). Devuelve `{ event }` (`:134`, `:144`). Sin `matchId` → `400` (`:123`); sin Supabase → `500` (`:120`).
- **POST (sesión)**: `401` sin sesión (`:152`). Body: `{ matchId, watchUrl, titulo }` (`:154`). `watchUrl` debe ser un link reconocido (`liveStreamInfoFromWatchUrl`, `:164-168` → `400`). Resuelve torneo/amistoso del propio partido (`:174-186` → `404`). Permiso con `puedeCargarElReplay` (`:67-99`): partido de torneo → `getTournamentAccess().canOperate`; amistoso → admin, creador o dueño/capitán/coach. Sin permiso → `403` (`:189-194`). Guarda con `guardarReplay` (`:203-211` → `502` si falla). Respuesta `{ ok: true, eventId, creada, provider, label }` (`:213-219`).
- **Nota**: deliberadamente **no** usa `canCreateLiveStream` (comentario `:51-66`).

#### 2.2.15 `POST` `/api/live/replay-clips` — `app/api/live/replay-clips/route.ts`
- **Auth**: Sesión (`:31-32`, `401`).
- **Body**: `liveStreamEventId`, `label` (≥2, ≤80), `description` (≤140), `startsAtSeconds` (0..86400) (`:12-25`, `:41-47`).
- **Tablas**: `live_stream_events` (select `:49-53`), `live_replay_clips` (count `:63-66`, insert `:68-79`).
- **Reglas de seguridad de menores**: si `contains_minors` y no está autorizado → `403` (`:56-58`); si `replay_policy === "blocked"` → `403` (`:59-61`).
- **Errores**: `500` (`:29`), `401` (`:32`), `400` JSON inválido (`:38`), falta replay (`:46`), label corto (`:47`), `404` evento no encontrado (`:55`), `403` por RLS al insertar (`:81`).

#### 2.2.16 `GET` y `POST` `/api/live/voz` — `app/api/live/voz/route.ts`
- **GET (público)**: comprobación de salud del motor de voz. Si `VOZ_URL`/`VOZ_CLAVE` no están → `{ alcanzable: false, configurado: false }` (`:52`). Cachea el resultado 30 s (`:54-63`). **No devuelve la clave ni direcciones** (`:43-44`).
- **POST (sesión)**: `401` sin sesión (`:72`). Body `{ textos: string[] }` (máx. 400 chars por texto, máx. 120 piezas, `:29-30`, `:85-92` → `400`). Sin `VOZ_URL`/`VOZ_CLAVE` → `503` (`:76`). Llama al motor `/decir` con cabecera `X-Clave` (`:95-100`); timeout 25 s (`:33`).
- **Errores**: `500` (`:69`), `401` (`:72`), `503` (`:76`), `400` (`:89`, `:91`), `502` si el motor contesta != 2xx o falla la red (`:104-107`, `:117-123`).

#### 2.2.17 `GET` y `POST` `/api/live/youtube/ingest` — `app/api/live/youtube/ingest/route.ts`
- **Auth**: Sesión (`:31-32`, `401`) + `canCreateLiveStream` (`:54-65` → `403`). GET y POST comparten `atender` (`:15-25`).
- **Parámetros**: `friendlyMatchId` por body (POST) o query (GET) (`:43-44`).
- **Tabla**: `friendly_matches` (`:46-50`).
- **Respuesta**: `{ allowed: true, clave, servidor, urlDelVivo }` (`:73-78`).
- **Errores**: `500` (`:29`), `401` (`:32`), `400` sin amistoso (`:44`), `403` (`:64`), `404` (`:51`), `502` error de YouTube (`:82`).

#### 2.2.18 `POST` y `DELETE` `/api/live/youtube/partido` — `app/api/live/youtube/partido/route.ts`
- **POST**: Sesión (`:28-29`) + `canCreateLiveStream` (`:67-77`). Body `{ matchId }` (`:37`). Crea la publicación en YouTube (`crearTransmision`, `:84`) y asienta el evento en `live_stream_events` (vía `registrarEventoDelVivo`, `:96-103`). Respuesta `{ allowed: true, broadcastId, urlDelVivo }` (`:105`).
- **DELETE**: Sesión (`:129-130`) + mismo permiso (`:155-165`). Query `matchId` y `broadcastId` (`:132-133`, `400` si falta). Cierra la publicación (`cerrarTransmision`, `:168`) y marca el evento terminado (`marcarEventoTerminado`, `:171`). Respuesta `{ closed: true }` (`:172`).
- **Tablas**: `matches` (`:44-48`, `:139-143`), `friendly_matches` (`:62`, `:151`), `live_stream_events` (vía helpers con service role, `:96`/`:171`).
- **Errores**: `500` (`:26`/`:127`), `401` (`:29`/`:130`), `400` (`:38`/`:135`), `403` (`:76`/`:164`), `502` error de YouTube (`:109`/`:175`).

#### 2.2.19 `POST` `/api/live/youtube/sorteo` — `app/api/live/youtube/sorteo/route.ts`
- **Auth**: Sesión (`:28-29`) + `canCreateLiveStream` con `streamType: "draw"` (`:44-52` → `403`).
- **Body/Query**: `tournamentId` (`:38`), `title` opcional.
- **Tabla**: `tournaments` (`:41`).
- **Respuesta**: `{ allowed: true, broadcastId, urlDelVivo }` (`:56-60`).
- **Errores**: `500` (`:26`), `401` (`:29`), `400` sin torneo (`:39`), `403` (`:52`), `404` torneo no encontrado (`:42`), `502` (`:64`).

---

### 2.3 Torneos

#### 2.3.1 `GET` y `POST` `/api/tournaments` — `app/api/tournaments/route.ts`
- **GET**: sin sesión devuelve `{ torneos: [] }` (`:191`) — no es un error, el selector no se dibuja. Con sesión lista los torneos del organizador (`:193-197`) y si tienen sorteo (`:212-217`). Devuelve `{ torneos: [{ id, nombre, formato, cupo, sorteado, bolillas }] }` (`:230-243`). `400` si falla la lectura (`:198`), `500` sin Supabase (`:185`).
- **POST**: requiere sesión (`:250-251`, `401`: "Entra con Google para crear un torneo.").
  - **Body (JSON)**: `name` (obligatorio, ≤42, `:256-257`), `organizationId`, `commercialMode`, `venueId`, `professorId`, `format` (`world_cup|knockout|league`, `:14`, `:415`), `fieldMode` (`5v5|7v7|11v11`, `:15`, `:416`), `maxTeams` (validado con `tamanosValidos`, `:52-57`, `:417-420`), `startsOn`, `endsOn`, `playableWeekdays`, `playableStartTime`, `playableEndTime`, `scheduleNotes`, `heroUrl`, `rules`, `modelKey`, campos de categoría, `allowOneYearException`, `teamCountDetail`.
  - **Regla comercial**: el modo arranca como `paid_tournament_pro` y puede quedar `venue_pro_included`, `professor_pro_included`, `admin_grant` (si es administrador principal, `esAdministradorPrincipal`, `:316-318`) o `club_included` (si la institución es un club de la cuenta, `:337-339`).
  - **Tablas**: `venues`+`account_entitlements` (`hasActiveVenuePro`, `:82-101`), `professors`+`account_entitlements` (`hasActiveProfessorPro`, `:108-126`), `professors` (`esUnClubDeLaCuenta`, `:154-158`), `profiles` (upsert `:409-413`), insert en `tournaments` (`:471-475`).
  - **Cliente**: `createSupabaseServerClient()` (RLS) (`:247`).
  - **Errores**: `500` (`:248`), `401` (`:251`), `400` (`:254`, `:257`, `:342`, `:345`, `:389`, `:419`, `:477`), `403` si la cancha/profesor no tiene PRO activo (`:353`, `:363`).
  - **Config**: usa `after()` para `calentarVistaPrevia(paginaDeTorneo(...))` tras responder (`:493`).

#### 2.3.2 `PATCH` y `DELETE` `/api/tournaments/[tournamentId]` — `app/api/tournaments/[tournamentId]/route.ts`
- Config: `export const dynamic = "force-dynamic"` (`:7`).
- **PATCH (archivar/desarchivar)**: Sesión (`:58-59`) + `getTournamentAccess`; exige `isOrganizer || canManageStaff` (`:61-64` → `403`). Body `{ archived: boolean }` (`:66-74`). Update en `tournaments` a `archived`/`active` (`:89-94`). Errores: `500` (`:56`, `:96`), `401` (`:59`), `400` (`:70`, `:73`), `403` (`:63`), `404` (`:97`).
  - **Nota (bug corregido)**: des-archivar escribe `"active"` y **no** `"published"`, que no existe en el enum `tournament_status` (comentario `:76-88`).
- **DELETE (borrar)**: Sesión (`:107-108`) + `access.isOrganizer` (`:110-111` → `403`). Cuenta `matches` y `tournament_teams` (`contenidoDelTorneo`, `:38-51`); si no se pudo verificar → `503` sin borrar (`:121-126`). Usa `resumenDeTorneo` (`:130`); si `!puedeEliminar` → `409` (`:131-133`). Delete en `tournaments` (`:135`). **Solo borra si el torneo está vacío.**

#### 2.3.3 `POST` `/api/tournaments/[tournamentId]/draw` — `app/api/tournaments/[tournamentId]/draw/route.ts`
- **Auth**: Sesión (`:18-19`, `401`) + `tournament.organizer_id === auth.user.id` (`:39-41` → `403`).
- **Body (opcional)**: `{ youtubeWatchUrl }` (`:10-12`, `:122`).
- **Tablas**: `tournaments` (`:33`), `tournament_draws` (`:34`, insert `:124-139`), `tournament_teams` (`:53-57`, `:77-81`, update `:148-166`), `teams` (`:60`, `:102-105`), `matches` (vía `ensureTournamentFixtures`, `:69`, `:197`).
- **Reglas**: exige ≥2 equipos aprobados (`:85`); `sePuedeSortearElCampo` valida que el campo alcance para el formato (`:97-100` → `400`).
- **Idempotencia**: si ya existe sorteo oficial y hay fixtures → `409` (`:50`); si existe sorteo sin fixtures, repara el fixture sin repetir (`:70-74`); ante violación de unicidad (`23505`) → mensaje específico (`:142-144`).
- **Errores**: `500` (`:16`), `401` (`:19`), `400` (`:23`, `:37`, `:48`, `:58`, `:61`, `:82`, `:85`, `:99`, `:106`, `:145`), `403` (`:40`), `404` (`:38`), `409` (`:50`).

#### 2.3.4 `POST` `/api/tournaments/[tournamentId]/match-sheet` — `app/api/tournaments/[tournamentId]/match-sheet/route.ts`
- Config: `export const dynamic = "force-dynamic"` (`:6`).
- **Auth**: Sesión (`:17-18`, `401`) + `getTournamentAccess(...).canOperate` (`:20-23` → `403`).
- **Body**: `MatchSheetInput` (procesado por `createMatchSheetEntry`, `lib/tournament-match-sheet`).
- **Errores**: `500` (`:15`), `401` (`:18`), `403` (`:22`), `400` JSON inválido (`:29`), y el status que devuelva `createMatchSheetEntry` (`:38`).

#### 2.3.5 `POST` `/api/tournaments/[tournamentId]/staff` — `app/api/tournaments/[tournamentId]/staff/route.ts`
- Config: `export const dynamic = "force-dynamic"` (`:6`).
- **Auth**: Sesión (`:24-25`, `401`) + `getTournamentAccess(...).canManageStaff` (`:27-30` → `403`).
- **Body (JSON)**: `{ email, role }` (`:32-37`). `email` debe contener `@` (`:41`); `role` ∈ `{admin, referee, scorekeeper}` (`allowedInviteRoles`, `:8`, `:42`).
- **Tabla**: `tournament_staff` (select `:44-51`, update `:54-59`, insert `:64-74`).
- **Errores**: `500` (`:22`), `401` (`:25`), `403` (`:29`), `400` (`:36`, `:41`, `:42`, `:60`, `:75`).

#### 2.3.6 `POST` `/api/tournament-teams` — `app/api/tournament-teams/route.ts`
- **Auth**: Sesión (`:84-85`, `401`).
- **Body**: acepta `application/json` o `form-data` (`readPayload`, `:61-78`): `teamId`, `tournamentId`, `inviteCode`. Falta equipo o (copa/invitación) → `400` (`:88`).
- **Autorización**: `team.owner_id === auth.user.id` (`:100-102` → `403`).
- **Paywall**: exige Equipo Pro vigente (`account_entitlements` con `plan_code="team_pro"`, `:115-129`); sin él → **`402`** con `code: "team_pro_required"` (`:130-139`).
- **Tablas/RPC**: `teams` (`:90-94`), `account_entitlements` (`:115-124`), RPC `resolve_invite_link` (`:150-152`) y `accept_tournament_team_invite` (`:163-166`), `tournament_teams` (upsert `:173-178`), `tournaments` (`:183-187`).
- **Validación de categoría**: `motivoParaNoInscribir` compara la categoría del equipo contra la de la copa con `compitenEnLaMismaCategoria` (`:16-59`, `seasonYear()`).
- **Errores**: `500` (`:82`), `401` (`:85`), `400` (`:88`, `:96`, `:153`, `:156`, `:161`, `:167`, `:171`, `:180`, `:189`), `403` (`:101`), `404` (`:97`, `:190`), `402` (`:137`).

#### 2.3.7 `POST`, `PATCH`, `DELETE` `/api/teams` — `app/api/teams/route.ts`
- **POST (crear equipo gratis)**: Sesión (`:67-68`, `401`). `form-data`: `teamName` (obligatorio, `:71-72`), `tournamentId`, `inviteCode`, `shortName`, `neighborhood`, `primaryColor`, campos de categoría. Con `inviteCode`, valida vía RPC `resolve_invite_link` que sea `kind === "tournament_team"` (`:81-90`). Slug único con reintento 2..6 (`:101-107`). Inserta en `teams` (`:110-123`). Respuesta `201 { ok: true, team, competirRequierePro, tournamentId, planCode }` (`:127-137`). Errores: `500` (`:65`), `401` (`:68`), `400` (`:72`, `:83`, `:85`, `:86`, `:87`, `:88`, `:94`, `:125`).
- **PATCH (editar)**: Sesión (`:157-158`) + `equipo.owner_id === auth.user.id` (`:176-178` → `403`). Body JSON (`readJsonObject`): `teamId`, `name`, `shortName` (≤4), `neighborhood`, `primaryColor` (hex validado por `colorValido`, `:17-19`, `:196`). Update con `.select(...)` y chequeo de fila devuelta: sin fila → `403` ("No se pudo guardar el equipo."; comentario `:143-151`). Errores: `500` (`:155`), `401` (`:158`), `400` (`:164`, `:167`, `:174`, `:204`), `403` (`:177`, `:205`), `404` (`:175`).
- **DELETE (borrar)**: Sesión (`:225-226`) + dueño (`:241-243` → `403`). Body JSON `{ teamId }`. Delete con `.select("id")`; sin fila → `403` (`:252`). Errores: `500` (`:223`), `401` (`:226`), `400` (`:232`, `:239`, `:251`), `403` (`:242`, `:252`), `404` (`:240`).

#### 2.3.8 `POST` `/api/teams/categoria` — `app/api/teams/categoria/route.ts`
- **Auth**: Sesión (`:29-31`, `401`).
- **Body**: `form-data`: `teamId`, `organizationId`, y campos `ageGroupKey`, `birthYearFrom`, `birthYearTo`, `gender`, `discipline`, `categoryLabel` (`:34`, `:45-59`).
- **Tabla**: `teams` (select `:37-41`, update `:73-77`).
- **Validación**: `readCategoria` (misma que `POST /api/teams`). Si el equipo no tiene club → `400` (`:47-52`). RLS: si el update no devuelve filas → `403` (`:80-82`, comentario `:66-69`).
- **Errores**: `500` (`:27`), `401` (`:31`), `400` (`:35`, `:49`, `:63`, `:79`), `403` (`:81`), `404` (`:42`).

---

### 2.4 Clubes y equipos

#### 2.4.1 `POST` `/api/clubes/afiliacion` — `app/api/clubes/afiliacion/route.ts`
- **Auth**: Sesión (`:42-44`, `401`). **Autorización**: `club.owner_id === user.id` (`:57-59` → `403`).
- **Body**: `form-data`: `clubId` (obligatorio, `:47-49`), `federacionId` (vacío = desafiliar, `:83`).
- **Tablas**: `professors` (select `:51-55`, `:99-103`; update `parent_id` `:84-88`, `:122-126`).
- **Reglas**: cadena permitida `PADRES_DE` (`:6-11`): `liga→federacion`; `club`/`escuela`→`liga|federacion`; un profe no se afilia (`:74-80`).
- **Errores**: `500` (`:40`), `401` (`:44`), `400` (`:49`, `:77`, `:96`, `:106`, `:110-119`, `:127`), `403` (`:58`, `:90`, `:129`), `404` (`:56`).

#### 2.4.2 `POST` `/api/clubes/cuerpo-tecnico` — `app/api/clubes/cuerpo-tecnico/route.ts`
- **Auth**: Sesión (`:36-38`, `401`). **Autorización**: dueño del equipo **o** dueño del club al que pertenece (`:52-69` → `403`).
- **Body**: `form-data`: `accion` (`sumar`/`quitar`), `teamId`, y para sumar `displayName` (obligatorio, ≤60) y `role` ∈ `["coach","assistant","delegate","kinesiologist","staff"]` (`ROLES_VALIDOS`, `:27`); para quitar, `id`.
- **Tablas**: `teams` (`:45-49`), `professors` (`:55-59`), `team_staff` (delete `:78-83`, insert `:101-104`).
- **Errores**: `500` (`:34`), `401` (`:38`), `400` (`:43`, `:73`, `:84`, `:93`, `:95`, `:98`, `:109`), `403` (`:65`, `:86`), `404` (`:50`), `409` clave única repetida `23505` (`:29-30`, `:106-108`).

#### 2.4.3 `POST` `/api/clubes/invitar-equipo` — `app/api/clubes/invitar-equipo/route.ts`
- **Auth**: Sesión (`:37-39`, `401`).
- **Body**: `form-data`: `accion` (`invitar`/`revocar`, `:42`), `organizationId`, `invitacionId` (revocar) y campos de categoría.
- **Tablas**: `club_invites` (select `:90-97`, update `revoked_at` `:48-52`, insert `:113-127`).
- **Reglas**: una invitación viva por categoría se reutiliza (`:99-111`); validez 30 días (`DIAS_DE_VALIDEZ`, `:31`). Índice único parcial → `409` (`:131-136`).
- **Errores**: `500` (`:35`), `401` (`:39`), `400` (`:47`, `:61`, `:72`, `:82-85`, `:137`), `403` (`:55`), `409` (`:132`).

#### 2.4.4 `POST` `/api/clubes/sumar-equipo` — `app/api/clubes/sumar-equipo/route.ts`
- **Auth**: Sesión (`:29-31`, `401`).
- **Body**: `form-data`: `code` (obligatorio, `:34-36`), `teamId` (obligatorio, `:37`).
- **RPC**: `accept_club_invite` (`:39-42`) — toda la operación (asignar equipo al club + consumir invitación) vive en la base con `for update` (comentario `:7-21`).
- **Mapeo de errores**: `42501` → `403`; `P0002` → `410`; resto → `400` (`:47-49`).

---

### 2.5 Admin

#### 2.5.1 `GET` y `POST` `/api/admin/emails/send` — `app/api/admin/emails/send/route.ts`
- Config: `export const runtime = "nodejs"` (`:33`), `export const dynamic = "force-dynamic"` (`:34`).
- **Auth**: `requirePrimaryAdmin()` en ambos métodos (`:58`, `:64-65`).
- **GET**: devuelve el diagnóstico del proveedor de correo (`emailDeliveryDiagnostic`, `:60`).
- **POST**: body `{ campaignId?, limit?, testEmail? }` (`:79-83`). Modo prueba: manda 1 mail y no toca la base (`:87-154`). Modo campaña: envía pendientes de `email_campaign_messages` por SMTP con `nodemailer` (`:162-207`), marca `sent`/`failed` y actualiza `email_campaigns` (`:230-261`).
- **Tablas**: `email_campaign_messages`, `email_campaigns`.
- **Errores**: `503` si falta credencial de correo (`:68-77`), `400` correo de prueba inválido (`:90`), errores SMTP (`:119`, `:147`, `:187`), `400` error de lectura (`:171`).
- **Sin SMTP configurado** no manda: usa `resolveEmailDeliveryConfig` y devuelve `503` con los faltantes.

#### 2.5.2 `POST` `/api/admin/escudos` — `app/api/admin/escudos/route.ts`
- Config: `export const runtime = "nodejs"` (`:27`), `export const dynamic = "force-dynamic"` (`:28`).
- **Auth**: `requirePrimaryAdmin()` (`:43-44`). Escribe con `createSupabaseServiceClient()` (`:46`); sin ella → `500` (`:47-49`).
- **Body**: `{ teamIds?: string[], forzar?: boolean }` (`:51-66`). `forzar` solo rehace escudos generados (`esEscudoGenerado`, `:62-65`, `:81`).
- **Tablas**: `teams` (select `:68`, update `badge_url/badge_icon_url/badge_card_url` `:105-108`) + bucket `team-badges` carpeta `escudos-generados` (`:30-32`, upload `:94-98`).
- **Respuesta**: `{ ok, revisados, generados, salteados, fallados[] }` (`:117-123`).
- **Errores**: `500` (`:48`), `400` error de lectura (`:72`).

#### 2.5.3 `GET` y `POST` `/api/admin/grants` — `app/api/admin/grants/route.ts`
- **Auth**: `requirePrimaryAdmin()` (`:66`, `:80`).
- **GET**: busca personas con sus objetivos: query `query` (`:69-72`), ≥3 caracteres (`lib/admin-grant.ts:225`).
- **POST**: body `{ profileId, tipo, objetivoId, meses, motivo }` (`:83-88`). Valida: tipo en catálogo (`:91-95`), objetivo existente y ajeno/ajeno (`:106-110`), meses ∈ `[1,3,6,12]` (`:97`), motivo ≥ 12 caracteres (`:98-102`).
- **Escritura con service role** (comentario `:122-140`): inserta un `payment_requests` con `requester_id` = la persona (no el admin) (`:146-165`), luego `fulfillApprovedPayment` (`:172`).
- **Tablas**: `payment_requests`, `profiles`, `account_entitlements` (`:112-116`, `:215-222`).
- **Errores**: `400` por cada validación y por fallo de entrega (`:90-110`, `:143`, `:167`, `:194`).

#### 2.5.4 `POST` `/api/admin/match-results/review` — `app/api/admin/match-results/review/route.ts`
- **Auth**: Sesión (`:16-17`, `401`); luego permite admin (`roles.includes("admin") && isAllowedAdminEmail`, `:57`), **o** personal activo del torneo (`owner|admin|referee|scorekeeper`, `:60-69`), **o** organizador (`:73-79`). Sin ninguno → `403` (`:82-84`).
- **Body**: `{ submissionId, status: "accepted"|"rejected" }` (`:7-10`, `:26-30`).
- **Tablas**: `match_result_submissions` (select `:32-36`, update `:129-134`), `matches` (select `:41-45`, update `:104-121`), `user_roles` (`:50-53`), `tournament_staff` (`:60-67`), `tournaments` (`:73-77`).
- **Regla**: al aceptar, valida el acta con `sePuedeCerrarElActa` (`:94-103`) y avanza la llave con `advanceTournamentBracket` (`:126`).
- **Errores**: `500` (`:14`), `401` (`:17`), `400` (`:23`, `:29`, `:37`, `:46`, `:54`, `:68`, `:78`, `:102`, `:123`), `403` (`:83`, `:123`, `:136`), `404` (`:38`, `:47`).

#### 2.5.5 `POST` `/api/admin/notifications` — `app/api/admin/notifications/route.ts`
- **Auth**: `requirePrimaryAdmin()` (`:5-6`).
- **Body**: `{ action: "tournament_reminder", tournamentId }` (`:9-13`). Acción inválida → `400` (`:12`).
- **Tablas**: `tournaments` (`:15-19`), `tournament_teams` (`:23-26`), `teams` (`:31`), `team_members` (`:32`), insert masivo en `user_notifications` (`:66`).
- **Respuesta**: `{ sent }` (`:64`, `:69`).
- **Errores**: `400` (`:12`, `:13`, `:20`, `:27`, `:35`, `:36`, `:67`), `404` (`:21`).

#### 2.5.6 `POST` y `GET` `/api/admin/notifications/renewals` — `app/api/admin/notifications/renewals/route.ts`
- **POST**: `requirePrimaryAdmin()` (`:40-41`) → genera avisos de renovación.
- **GET**: **auth inline** con `CRON_SECRET` (no usa `lib/cron-auth.ts`): `503` si falta (`:51`), `401` si el Bearer no coincide (`:52`), y usa `createSupabaseServiceClient()` (`:54-55`).
- **Tablas**: `account_entitlements` (select `:68-74`), `user_notifications` (select `:78-83`, insert `:133`).
- **Ventana**: vencen en ≤3 días o vencieron hace ≤30 días (`:63-65`); dedupe por `notificationKey` (`:14-16`, `:86-92`).
- **Errores**: `400` (`:44`, `:58`).

#### 2.5.7 `POST` `/api/admin/payment-requests/credit` — `app/api/admin/payment-requests/credit/route.ts`
- **Auth**: `requirePrimaryAdmin()` (`:47-48`).
- **Body**: `{ requestId, note }` (`:50-54`). `requestId` obligatorio → `400` (`:54`).
- **Regla**: solo acredita pagos que ya figuran `approved` (`:67-72` → `400`). Llama a `fulfillApprovedPayment` (`:75`) y actualiza `payment_requests` (`:88-100`), además de `notifyPaymentReview` (`:108`).
- **Errores**: `400` (`:54`, `:62`, `:69`, `:78`, `:102`), `404` (`:63`).

#### 2.5.8 `POST` `/api/admin/payment-requests/reconcile-mercadopago` — `app/api/admin/payment-requests/reconcile-mercadopago/route.ts`
- **Auth**: `requirePrimaryAdmin()` (`:5-6`) **más** exige `CRON_SECRET` configurado (`:8-11`, `503` si falta).
- **Comportamiento**: hace un `fetch` interno a `/api/payments/mercadopago/reconcile-checkouts` con `Authorization: Bearer <CRON_SECRET>` (`:13-17`) y **reenvía** la respuesta con el mismo status (`:20`). No toca tablas directamente.

#### 2.5.9 `POST` `/api/admin/payment-requests/review` — `app/api/admin/payment-requests/review/route.ts`
- **Auth**: `requirePrimaryAdmin()` (`:7-8`).
- **Body**: `{ requestId, status: "approved"|"rejected", note }` (`:11-16`). `status` inválido → `400` (`:16`).
- **Tablas**: `payment_requests` (select `:18-22`, update `:27-37`), `tournaments` (update al rechazar un Torneo Pro, `:48-58`).
- **Efectos**: al aprobar entrega el beneficio con `fulfillApprovedPayment` (`:44`); notifica con `notifyPaymentReview` (`:62-68`).
- **Errores**: `400` (`:15`, `:16`, `:24`, `:39`, `:46`, `:70`), `404` (`:25`).

#### 2.5.10 `POST` `/api/admin/stream-safety/review` — `app/api/admin/stream-safety/review/route.ts`
- **Auth**: Sesión (`:23-24`) y luego `hasAllowedAdminAccess(roles, email)` (`lib/admin-access.ts:9-11`; chequeo `:26-30` → `403`). Escribe con `createSupabaseServiceClient()` (`:32`); sin ella → `500` (`:33`).
- **Body** (`readJsonObject`): `{ targetType: "live_event"|"friendly_match", liveStreamEventId?, friendlyMatchId?, decision: "approved"|"rejected"|"revoked", note? }` (`:7-13`, `:39-50`).
- **Tablas**: `live_stream_events` (update `:81-86`), `stream_consent_requests` (update `:89-92`, `:135-138`), `friendly_match_stream_safety` (update `:127-132`), `live_stream_audit_logs` (insert `:93-98`).
- **Errores**: `500` (`:21`, `:33`), `401` (`:24`), `403` (`:29`), `400` (`:47`, `:49`, `:50`, `:88`, `:134`).

#### 2.5.11 `POST` `/api/admin/tournament-match-sheet` — `app/api/admin/tournament-match-sheet/route.ts`
- Config: `export const dynamic = "force-dynamic"` (`:6`).
- **Auth**: `requirePrimaryAdmin()` (`:9-10`). Usa `createSupabaseServiceClient() ?? supabase` (`:12`).
- **Body**: `MatchSheetInput` (`:13-18`).
- **Errores**: `400` JSON inválido (`:17`), y el status de `createMatchSheetEntry` (`:21`), `400` si no hay data (`:23`).

#### 2.5.12 `POST` `/api/admin/users/block` — `app/api/admin/users/block/route.ts`
- **Auth**: `requirePrimaryAdmin()` (`:6-7`).
- **Body**: `{ userId, action: "block"|"unblock", reason }` (`:10-12`). No permite auto-bloquearse (`:15`).
- **Tablas**: `user_blocks` (delete `:18`, upsert `:23-31`), `payment_requests` (select `:35-39`, update a `cancelled` `:48-57`), `payment_messages` (insert `:62-69`).
- **Errores**: `400` (`:14`, `:15`, `:19`, `:33`, `:41`, `:59`, `:71`).

---

### 2.6 Notificaciones y push

#### 2.6.1 `GET` y `POST` `/api/notifications/dispatch` — `app/api/notifications/dispatch/route.ts`
- Config: `export const runtime = "nodejs"` (`:29`), `export const dynamic = "force-dynamic"` (`:30`), `export const maxDuration = 60` (`:32`).
- **Auth**: `authorizeCronRequest(request)` (`lib/cron-auth.ts:46-51`; llamada `:43-44`). Admite `Authorization: Bearer CRON_SECRET`, `x-fulbito-push-secret: PUSH_WEBHOOK_SECRET` o sesión de admin principal. Si no autoriza, devuelve el error de `authorizeCronRequest` (401/403/500).
- **Sin body/query**.
- **Tablas**: `user_notifications` (vía `dispatchPendingNotifications`, `:56`) y los canales de `lib/notifications/*`.
- **Respuesta**: `{ ok, ...summary, health: { push, email, espera, salud } }` (`:78-82`).
- **GET y POST** comparten `run` (`:34-40`); el `GET` existe para que Vercel Cron no reciba 405 (comentario `:21-22`).

#### 2.6.2 `POST` `/api/push/dispatch` — `app/api/push/dispatch/route.ts`
- Config: `runtime = "nodejs"` (`:21`), `dynamic = "force-dynamic"` (`:22`).
- **Auth**: `authorizeCronRequest(request)` (`:46-47`).
- **Body**: payload del webhook de Supabase (`{ type, table, record }`); `record` debe tener `id` (string) y `user_id` (string) (`readNotification`, `:31-43`, `:63-69`).
- **Tablas**: `user_notifications` (select `:74-78`, y `deliverPushForMessages`), `push_subscriptions` (vía `deliverPushForMessages`).
- **Idempotencia**: si `existing.pushed_at` ya existe → `200 { ok: true, skipped: "ya enviado" }` (`:82`).
- **Errores**: `503` sin claves VAPID (`:50-55`) o sin service role (`:58-59`), `400` payload inválido (`:65-68`) o error de lectura (`:80`), `404` aviso inexistente (`:81`).

#### 2.6.3 `GET`, `POST`, `DELETE` `/api/push/subscribe` — `app/api/push/subscribe/route.ts`
- Config: `runtime = "nodejs"` (`:12`), `dynamic = "force-dynamic"` (`:13`).
- **GET (público)**: devuelve `{ configured, publicKey, missing }` (`:22-28`). La clave pública VAPID se sirve por API y **no** por `NEXT_PUBLIC_` (comentario `:16-20`).
- **POST (sesión)**: `401` sin usuario (`:39-41`). Body `{ endpoint, keys: { p256dh, auth } }`; `endpoint` debe empezar con `https://` y las dos claves ser no vacías (`:52-54`). **Escritura con service role** para reclamar un `endpoint` que exista a nombre de otra cuenta: borra por `endpoint` y luego inserta (`:78-95`, comentario `:56-77`). Tabla `push_subscriptions`.
- **DELETE (sesión)**: `401` sin usuario (`:111-113`). Body `{ endpoint }` (`:115-119`). Borra con filtro `.eq("endpoint", endpoint).eq("user_id", user.id)` (`:123`).
- **Errores**: `503` sin config Supabase (`:34`, `:106`), `400` (`:53`, `:83`, `:97`, `:118`, `:124`).

---

### 2.7 Invitaciones y consentimiento

#### 2.7.1 `POST` y `PATCH` `/api/invite-links` — `app/api/invite-links/route.ts`
- **Auth**: Sesión en ambos (`:98-99`, `:186-187`, `401`).
- **POST**: body `{ kind: "tournament_team"|"team_player", tournamentId?, teamId? }` (`:102-103`). Autorización: admin (`hasAdminRole`, `:20-30`) o, para torneo, `assertCanCreateTournamentInvite` (organizador + entitlement Torneo Pro/Cancha Pro/admin_grant, `:51-76`), y para equipo `assertCanCreateTeamInvite` (dueño, `:78-92`). Sin permiso → `403` (`:120`, `:127`). Reutiliza un link vivo (`:141-152`). Validez 30 días (torneo) / 14 días (jugadores) (`:114`). Tabla `invite_links` (select `:131-138`, insert `:154-166`). Calienta la vista previa con `after()` (`:150`, `:177`). Errores: `500` (`:96`), `401` (`:99`), `400` (`:103`, `:118`, `:125`, `:139`, `:168`), `403` (`:120`, `:127`).
- **PATCH (revocar)**: body `{ inviteId?, code? }` (`:190-192`). Si no es admin, limita a `created_by = auth.user.id` (`:200`). Update `revoked_at` en `invite_links` (`:195-201`). Errores: `500` (`:184`), `401` (`:187`), `400` (`:192`, `:203`).

#### 2.7.2 `POST` `/api/stream-consents` — `app/api/stream-consents/route.ts`
- **Auth**: Sesión (`:50-53`, `401`).
- **Body** (`readJsonObject`): `{ targetType, liveStreamEventId?, friendlyMatchId?, participantLabel, guardianName?, guardianContact?, consentScope? }` (`:7-15`, `:55-65`). `consentScope` ⊆ `["live","replay","clips","photo"]` (`:17`, `:23-28`). `participantLabel` ≥2 (`:69`).
- **Tablas**: `stream_consent_requests` (insert `:71-87`), `live_stream_events` (update de seguridad `:92-103`), `friendly_match_stream_safety` (upsert `:105-119`).
- **Respuesta**: `{ consent, consentUrl, whatsappUrl }` (`:124-128`). El token se genera con `randomUUID()` + `randomBytes(8)` (`:42-44`).
- **Errores**: `500` (`:48`), `401` (`:52`), `400` (`:67`, `:68`, `:69`), `403` por RLS al insertar (`:89`).

#### 2.7.3 `GET` y `POST` `/api/stream-consents/[token]` — `app/api/stream-consents/[token]/route.ts`
- **Auth**: Pública, autorizada por **token** de la URL (`:156-157`, `:185-187`). Usa `createSupabaseServiceClient()` en todas las operaciones (`:158`, `:187`, `:43`, `:65`, `:80`).
- **GET**: busca por `token` (`:161-165`); `404` si no existe (`:168`); si `pending` y vencido, lo marca `expired` y lo devuelve (`:171-179`). Devuelve una versión saneada (`safeConsent`, `:25-40`).
- **POST (responder)**: body `{ decision: "approved"|"rejected"|"revoked", responderName, responderDocumentLast4, responderRelation, responderContact, responseNote }` (`:6-13`, `:194-210`). Reglas: `approved`/`rejected` exigen `responderName` ≥3; `approved` exige `responderRelation` ≥2 (`:205-210`). Vencido → `410` (`:224`); ya respondido (y no revocación) → `409` (`:227`). Guarda IP y user-agent (`:238-239`). Sincroniza el estado del evento/amistoso con `syncTargetAfterResponse` (`:79-154`, `:255`), que inserta en `live_event_media_consents` (`:86-98`).
- **Tablas**: `stream_consent_requests`, `live_event_media_consents`, `live_stream_events`, `friendly_match_stream_safety`, `friendly_matches` (`targetTitleFor`, `:42-62`).
- **Errores**: `500` (`:159`, `:167`, `:188`, `:218`, `:252`), `404` (`:168`, `:219`), `400` (`:196`, `:206`, `:209`), `410` (`:224`), `409` (`:227`).

---

### 2.8 Almacenamiento y mapas

#### 2.8.1 `POST` `/api/almacenamiento/firma` — `app/api/almacenamiento/firma/route.ts`
- Config: `export const runtime = "nodejs"` (`:44`), `export const dynamic = "force-dynamic"` (`:45`).
- **Auth**: Sesión (`:166-173`, `401`: "Hace falta una sesion para usar el almacenamiento.").
- **Body**: `Pedido` (`:60-63`): `{ modo: "subir"|"leer"|"borrar", bucket, camino|caminos, ... }`. `bucket` debe estar en `BUCKETS_PERMITIDOS` (9 buckets, `:48-58`, `:188`). `camino` validado por `caminoValido` (sin `..`, tramos no vacíos, `:89-93`).
- **Servicio**: firma URLs de **Cloudflare R2** con AWS Signature V4 (firma por consulta, `firmarUrl`, `:102-159`). Credenciales `R2_ENDPOINT`, `R2_BUCKET`, `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY`, `R2_REGION` (`:65-73`); si faltan → `503` (`:176-185`).
- **Modos**: `subir` → URL PUT (900 s) (`:235-245`); `leer` → URL GET (600 s o `segundos`) (`:219-231`); `borrar` → DELETE por objeto (`:192-213`, un 404 no es error).
- **Estado**: el propio comentario del archivo dice **"ESCRITO, SIN PROBAR CONTRA R2"** (`:36-41`). No hay credenciales R2 para probarlo en esta ronda.
- **Errores**: `503` (`:168`, `:182`), `401` (`:172`), `400` (`:189`, `:194`, `:216`), `502` si R2 rechaza la baja (`:209`).

#### 2.8.2 `GET` `/api/map-style` — `app/api/map-style/route.ts`
- **Auth**: Pública.
- **Comportamiento**: pide el estilo Liberty de OpenFreeMap (`ESTILO_ORIGEN`, `:28`), le quita las capas de POI globales (`CAPAS_QUE_NO_VAN`, `:31`, filtro `:59`) y lo sirve con caché en memoria de 12 h (`TTL_MS`, `:34`, `:41`, `:45-47`) y cabecera `cache-control: public, max-age=43200, stale-while-revalidate=86400` (`:38`).
- **Fallback**: si falla o el estilo no tiene capas, **redirige 307** al origen de OpenFreeMap (`:66`, `:69`).

#### 2.8.3 `GET` `/api/reverse-geocode` — `app/api/reverse-geocode/route.ts`
- **Auth**: Pública.
- **Query**: `lat` (−90..90) y `lon` (−180..180) (`:27-28`); inválidas → `400` (`:31`).
- **Servicio**: Nominatim de OpenStreetMap (`:44`), con `revalidate: 60*60*24` (`:49`) y cabecera `Cache-Control: public, s-maxage=86400, stale-while-revalidate=604800` (`:79`).
- **Respuesta**: `{ neighborhood, address, attribution }` (`:71-76`).
- **Errores**: `400` (`:31`), `502` si Nominatim no responde OK (`:53`).

#### 2.8.4 `GET` `/api/reference-points` — `app/api/reference-points/route.ts`
- **Auth**: Pública.
- **Query**: `lat`, `lng`, `km` (recortado a 1..30, `RADIO_MAX_KM`, `:39`, `:109`). Inválidas → `400` (`:107`).
- **Servicio**: Overpass de OpenStreetMap por **GET** (comentario: con POST contesta 406, `:125-134`), con User-Agent identificatorio (`AGENTE`, `:36`). Caché en memoria por zona redondeada 24 h (`TTL_MS`, `:44`, `:111-119`).
- **Respuesta**: `{ puntos, fuente: "OpenStreetMap", atribucion: "© OpenStreetMap contributors" }` (`:115-118`). Máx. 400 puntos (`MAX_PUNTOS`, `:42`).
- **Fallback**: si Overpass falla, devuelve `200` con `puntos: []` (nunca rompe el mapa, `:172-182`).

---

### 2.9 Cuenta y legal

#### 2.9.1 `POST` `/api/account/delete` — `app/api/account/delete/route.ts`
- **Auth**: Sesión (`:55-58`, `401`). El id sale **de la sesión**, nunca del body (comentario `:16-18`).
- **Body**: `{ confirmacion: "ELIMINAR" }` (`CONFIRMACION`, `:49`); distinto → `400` (`:61-66`).
- **Borrado de archivos**: primero vacía las carpetas del usuario en 5 buckets (`BUCKETS_POR_USUARIO`, `:46`; loop `:85-95`). Luego `admin.auth.admin.deleteUser(userId)` con service role (`:97`); sin service role → `500` (`:68-71`).
- **Respuesta**: `{ borrada: true, archivosBorrados }` (`:109`). Si el borrado de la cuenta falla → `400` con `ayuda` (`:98-107`).

#### 2.9.2 `POST` `/api/legal/accept` — `app/api/legal/accept/route.ts`
- **Auth**: Sesión (`:15-16`, `401`).
- **Body**: `{ source? }` (`:18`).
- **RPC**: `record_legal_acceptance` con la versión vigente de `lib/legal.ts` (`legalVersions`, `:19-28`), IP y user-agent (`:26-27`).
- **Respuesta**: `{ acceptance }` (`:31`).
- **Errores**: `500` (`:13`), `401` (`:16`), `400` error de RPC (`:30`).

---

### 2.10 Cron

#### 2.10.1 `GET` y `POST` `/api/cron/calentar-placas` — `app/api/cron/calentar-placas/route.ts`
- Config: `runtime = "nodejs"` (`:52`), `dynamic = "force-dynamic"` (`:53`), `maxDuration = 60` (`:58`).
- **Auth**: `authorizeCronRequest(request)` (`:81-82`) → Bearer `CRON_SECRET` / `x-fulbito-push-secret` / sesión de admin. **Sin secreto configurado queda protegida por la sesión de admin** (no se abre).
- **Comportamiento**: lee `${siteUrl}/sitemap.xml` (`:89-96`) y precalienta las placas `opengraph-image`/`twitter-image` de las fichas `/e/`, `/t/`, `/p/` (`TIPOS_CON_PLACA`, `:61`), a 6 a la vez, tope 300 direcciones (`:64-67`). El orden rota por minuto para no dejar placas frías siempre (`:133-143`).
- **Respuesta**: `{ ok, paginasEnElMapa, placasPedidas, hechas, fallidas, tiposSinSufijo, segundos }` (`:148-156`).
- **Errores**: `502` si el sitemap responde != ok o falla la red (`:94`, `:98`).
- **Cadencia**: el comentario aclara que el plan Hobby de Vercel solo permite crons diarios (`:43-49`).

#### 2.10.2 `GET` y `POST` `/api/cron/push` — `app/api/cron/push/route.ts`
- Config: `runtime = "nodejs"` (`:19`), `dynamic = "force-dynamic"` (`:20`).
- **Auth**: `authorizeCronRequest(request)` (`:31-32`).
- **Tablas**: `user_notifications` (select de pendientes `pushed_at is null`, `:49-54`) y `push_subscriptions` vía `deliverPushForMessages` (`:62`).
- **Respuesta**: `{ ok, pending, ...summary }` (`:59`, `:63`).
- **Errores**: `503` sin claves VAPID (`:36-39`) o sin service role (`:43-44`), `400` error de lectura (`:56`).

---

### 2.11 Infra

#### 2.11.1 `GET` `/api/version` — `app/api/version/route.ts`
- Config: `export const dynamic = "force-dynamic"` (`:17`).
- **Auth**: Pública.
- **De dónde saca el hash**: **directamente de variables de entorno**, no de `lib/version.ts`:
  `const crudo = process.env.VERCEL_GIT_COMMIT_SHA || process.env.VERCEL_DEPLOYMENT_ID || "";` (`:20`) y `const version = crudo ? crudo.slice(0, 7) : "dev";` (`:22`).
- **Respuesta**: `{ version }` con cabecera `cache-control: no-store, max-age=0` (`:23-26`).
- **Ojo (trampa verificada)**: el helper `versionDelCodigo()` de `lib/version.ts:19-22` también lee `VERCEL_GIT_COMMIT_SHA` y hace `slice(0, 7)`, pero **cae a la cadena vacía** (no a `VERCEL_DEPLOYMENT_ID`) y **no lo usa esta ruta**. Son dos implementaciones paralelas de la misma idea: la ruta (para el aviso de actualización vía `components/app-update-alert.tsx`) y el helper (para la pantalla de transmisión y el layout).

#### 2.11.2 `PATCH` `/api/my/venues/[venueId]` — `app/api/my/venues/[venueId]/route.ts`
- **Auth**: Sesión (`:87-89`, `401`).
- **Autorización**: la escritura filtra por `.eq("owner_id", authUser.id)` (`:135-136`); si el update no devuelve fila (`PGRST116`) → `404` (`:141-142`).
- **Body**: `{ name, neighborhood, address, phoneCountryIso, phoneNational, googleMapsUrl, openHours, fieldModes, formatPrices, latitude, longitude }` (`:13-25`). `name` y `neighborhood` ≥2 (`:98-101`); `googleMapsUrl` debe ser de Google (`isAllowedMapsUrl`, `:56-66`, `:107-109`); coordenadas validadas y `(0,0)` rechazado (`readCoordinates`, `:38-44`).
- **Tabla**: `venues` (update `:132-138`).
- **Errores**: `503` sin Supabase (`:85`), `401` (`:89`), `400` (`:95`, `:100`, `:101`, `:108`, `:142`), `404` (`:141`).

#### 2.11.3 `GET` `/api/auth/callback` — `app/auth/callback/route.ts`
- **Auth**: Pública (retorno del OAuth de Google). `code` viene de Google; si falta o falla el intercambio → redirige con `?auth=google-error` (`:15-26`).
- **Query**: `code`, `next` (saneado por `sanitizeInternalNext`, `:11`), `role` (`:12`).
- **Tabla**: `user_roles` (upsert del rol pedido si está en `allowedRoles` = `["player","captain","venue_owner","organizer","professor"]`, `:6`, `:29-31`).
- **Respuesta**: redirección a `next` (`:33`).

#### 2.11.4 `GET` `/api/auth/start` — `app/auth/start/route.ts`
- **Auth**: Pública. Inicia el login con Google (`supabase.auth.signInWithOAuth`, `:24-29`).
- **Query**: `role` (restringido a `publicRoles`, `:6`, `:11`) y `next` (saneado, `:12`).
- **Respuesta**: redirección a Google (`:35`) o al `next` si falla (`:31-33`) / si no hay Supabase (`:17`).

#### 2.11.5 `GET` `/f/[code]/og.webp` — `app/f/[code]/og.webp/route.ts`
- Config: `runtime = "nodejs"` (`:8`), `dynamic = "force-dynamic"` (`:9`), `revalidate = 0` (`:10`).
- **Auth**: Pública. Genera la imagen 1200x630 del amistoso con `next/og` (`ImageResponse`) + `sharp` (`:110-401`).
- **Params**: `[code]` (`:406`); datos vía `getFriendlyPreview(code)` (`:407`).
- **Respuesta**: **`image/webp`** (`sharp(...).webp({ quality: 78, effort: 4 })`, `:424-426`) con `cache-control: public, max-age=3600, s-maxage=86400, stale-while-revalidate=604800` (`:431`).
- Imágenes remotas: si `fetch` falla, cae al icono de la app (`readDefaultImage`, `:45-47`, `:58-66`).

#### 2.11.6 `GET` `/i/[code]/og.webp` — `app/i/[code]/og.webp/route.ts`
- Config: `runtime = "nodejs"` (`:8`), `dynamic = "force-dynamic"` (`:9`), `revalidate = 0` (`:10`).
- **Auth**: Pública. Igual que el anterior pero para **invitaciones** (`getInvitePreview`, `:328`) y con recorte circular del escudo (`foregroundImage`, `:68-90`; nota del bug del logo recortado `:150-165`).
- **Respuesta**: `image/webp` (`:340-342`), `cache-control: public, max-age=3600, s-maxage=86400, stale-while-revalidate=604800` (`:347`).

#### 2.11.7 `GET` `/p/[slug]/tarjeta-estado` — `app/p/[slug]/tarjeta-estado/route.tsx`
- Config: `export const runtime = "nodejs"` (`:37`). Es el único handler `.tsx`.
- **Auth**: **Pública a propósito** (comentario `:31-34`): la placa sale de datos ya públicos de la ficha del profe.
- **Params**: `[slug]` (`:39-41`); datos vía `cargarProfesorPublico(slug)` (`:41`). Sin ficha, devuelve igual una placa de marca (`:43-50`).
- **Respuesta**: placa vertical 1080x1920 (`:214-215`). Devuelve **JPEG** (`sharp(png).jpeg({ quality: 88 })`, `:237`) con `content-type: image/jpeg`, `content-length` y `cache-control: public, max-age=600` (`:240-246`); si la conversión falla, devuelve PNG (`:247-254`).

#### 2.11.8 `app/manifest.ts` — `app/manifest.ts`
- **Pública**. Devuelve el manifest PWA (nombre, íconos, `orientation: "any"`, `screenshots`, `shortcuts`) (`:3-66`). Sin auth, sin tablas.

#### 2.11.9 `app/robots.ts` — `app/robots.ts`
- **Pública**. Reglas: un grupo para rastreadores de vista previa (`facebookexternalhit`, `WhatsApp`, `Twitterbot`, etc., `RASTREADORES_DE_VISTA_PREVIA`, `:48-56`) que **permite** `/i/` y `/f/` y desautoriza `/admin`, `/admin/`, `/api/` (`:62-66`); y el grupo `*` que desautoriza `/app`, `/admin/`, `/api/`, `/mis-canchas`, `/open-external`, `/obs/`, `/overlay/`, `/transmitir/`, `/consentimiento/`, `/i/`, `/f/` (`:68-83`). `sitemap` y `host` desde `siteUrl` (`:86-87`). El comentario `:25-47` documenta que el bloqueo de `/i/` y `/f/` rompía las previews de WhatsApp.

#### 2.11.10 `app/sitemap.ts` — `app/sitemap.ts`
- Config: `export const revalidate = 3600` (`:28`).
- **Pública**. Páginas fijas (`FIJAS`, `:33-41`) + fichas leídas con el **cliente público** (`createClient` con la clave publishable, `clientePublico`, `:50-56`; comentario `:43-49`).
- **Tablas y filtros**: `professors` `status=verified` (`:69`), `venues` `status=verified` (`:70`), `tournaments` `commercial_status=active` + `public_visibility in (public,unlisted)` (`:71-76`), `teams` + `team_members` (solo equipos con plantel, `:77-78`, `:91`, `:109-115`).
- Si la base falla, sale igual con las fijas (`:120-130`).

---

## 3. Server Actions — `app/contacto/actions.ts`

El archivo arranca con `"use server"` (`:1`), lo que lo convierte en Server Actions invocables desde el navegador sin endpoint `route.ts`.

### 3.1 `enviarConsulta(input)` (`:42-137`)
- **Exportadas**: una sola acción, `enviarConsulta` (`:42`); también se exporta el tipo `ContactResult` (`:40`).
- **Firma**: `input: { name, email, topic?, message, honeypot? }` → `Promise<{ ok: boolean; message: string }>` (`:42-48`).
- **Es el único punto de entrada público sin sesión del producto** (comentario `:18-38`).
- **Pasos verificados en el código**:
  1. Trampa anti-bot: `looksLikeBot(input)` → devuelve la misma respuesta que a una persona (`:50-52`).
  2. Validación: `validateContactInput(input)` devuelve el primer problema (`:56-57`).
  3. Cliente: `createSupabaseServiceClient()`; sin él → `{ ok:false, message:"Fulbito no esta configurado en este entorno." }` (`:59-60`).
  4. Huella de origen: `senderFingerprint(ip, user-agent, process.env.CONTACT_FINGERPRINT_SALT)` (`:70`); **no guarda la IP** (comentario `:67`).
  5. Tope: RPC `contact_rate_limit_check` (`:73-76`); si el tope no se puede evaluar, **no deja pasar** (`:78-83`); si hay motivo, devuelve el mensaje traducido (`:85-89`).
  6. Guarda primero el mensaje en `contact_messages` (`:92-96`); si falla → mensaje genérico (`:98-100`).
  7. Encola aviso al admin con `enqueueForAdmins` (campanita/push + mail al buzón `adminMailbox`) (`:104-116`).
  8. Encola acuse de recibo al remitente con `enqueueNotification` (`:118-134`). El cuerpo del acuse **no repite** el mensaje del desconocido (comentario `:118-121`).
- **Tablas/RPC**: `contact_messages` (insert), RPC `contact_rate_limit_check`; la entrega de mail/push queda en cola (no se manda en el request).
- **Respuestas**: nunca lanza; devuelve `{ ok, message }`. No hay códigos HTTP porque es una Server Action.

---

## 4. PATRONES TRANSVERSALES

### 4.1 Cómo se valida la sesión, en general
- El patrón dominante es: `const supabase = await createSupabaseServerClient();` → si es `null`, `500` "Supabase no esta configurado." → `const { data: auth } = await supabase.auth.getUser();` → si no hay usuario, `401`.
- Ejemplos representativos: `app/api/teams/route.ts:64-68`, `app/api/live/score/route.ts:159-166`, `app/api/payments/mercadopago/preference/route.ts:29-32`.
- La autorización por recurso se hace siempre **con un filtro en la consulta** (RLS) o un chequeo explícito de `owner_id`/`organizer_id`, seguido de `.select(...)` tras el update/delete para distinguir "no se guardó por RLS" de "se guardó" (comentarios en `app/api/teams/route.ts:143-151` y `app/api/teams/categoria/route.ts:66-69`).

### 4.2 Clientes Supabase y la clave que usan
- **`lib/supabase/config.ts`**: `getSupabaseEnv()` lee `NEXT_PUBLIC_SUPABASE_URL` y `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` (`:2-3`); `configured = Boolean(url && key)` (`:7`). `getSiteUrl()` (`:11-16`).
- **`lib/supabase/server.ts`**:
  - `createSupabaseServerClient()` (`:6-28`) usa `createServerClient(env.url, env.key, ...)` con `env.key = NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` (`:12`) → **clave publishable, sujeta a RLS**.
  - `createSupabaseServiceClient()` (`:30-41`) usa `process.env.SUPABASE_SERVICE_ROLE_KEY` (`:32`) → **service role, saltea RLS**.
- **`lib/supabase/browser.ts`**: `createSupabaseBrowserClient()` (`:6-13`), `"use client"` (`:1`), `createBrowserClient` con la clave publishable; solo para componentes de navegador.
- **`lib/admin-server.ts`**: `requirePrimaryAdmin()` (`:43-104`) y `esAdministradorPrincipal()` (`:21-41`); ambos combinan `isAllowedAdminEmail(email)` + fila `role = "admin"` en `user_roles`. `esAdministradorPrincipal` devuelve `false` si la consulta falla (comentario `:34-38`).
- **Quién usa el service role**: webhooks de MP y return (`createSupabaseServiceClient`), `admin/escudos`, `admin/grants`, `admin/stream-safety/review`, `admin/tournament-match-sheet`, `cron/*`, `push/*`, `account/delete` (borrado), `notifications/dispatch`, `stream-consents/[token]`, `live/replay` (lectura), y los helpers `registrarEventoDelVivo`/`marcarEventoTerminado`/`guardarReplay`.

### 4.3 Helpers reutilizados y quién los usa

| Helper | Archivo:línea | Qué hace | Quién lo usa |
|--------|---------------|----------|--------------|
| `isAllowedAdminEmail` | `lib/admin-access.ts:5-7` | Compara el email contra `allowedAdminEmails = ["paulomillanez@gmail.com"]` (`:3`) | `lib/admin-server.ts:27,64`, `lib/cron-auth.ts` (vía admin-server), `lib/mercadopago.ts:30`, `app/api/invite-links/route.ts:21`, `app/api/admin/match-results/review/route.ts:57` |
| `hasAllowedAdminAccess` | `lib/admin-access.ts:9-11` | `roles.includes("admin") && isAllowedAdminEmail(email)` | `lib/admin-server.ts:18` (comentario), `app/api/admin/stream-safety/review/route.ts:28` |
| `esAdministradorPrincipal` | `lib/admin-server.ts:21-41` | Responde sí/no sin cortar | `app/api/tournaments/route.ts:316` |
| `requirePrimaryAdmin` | `lib/admin-server.ts:43-104` | Devuelve `{supabase,user,userId,error}`; error 500/401/403/400 | 19 rutas `/api/admin/**`, `lib/cron-auth.ts:48` |
| `cronSecretMatches` | `lib/cron-auth.ts:30-44` | Compara Bearer/`x-fulbito-push-secret` contra `PUSH_WEBHOOK_SECRET` y `CRON_SECRET` en tiempo constante (`safeEqual`, `:23-28`) | `authorizeCronRequest` |
| `authorizeCronRequest` | `lib/cron-auth.ts:46-51` | Secreto válido **o** sesión de admin | `app/api/cron/calentar-placas/route.ts:81`, `app/api/cron/push/route.ts:31`, `app/api/notifications/dispatch/route.ts:43`, `app/api/push/dispatch/route.ts:46` |
| `readJsonObject` | `lib/request-json.ts:3-27` | Lee y valida que el body sea un objeto JSON (400 si no) | `app/api/payments/mercadopago/preference`, `.../subscription`, `app/api/teams/route.ts:160,228`, `app/api/stream-consents/route.ts:55`, `app/api/stream-consents/[token]/route.ts:190`, `app/api/admin/stream-safety/review/route.ts:35` |
| `sanitizeInternalNext` | `lib/safe-next.ts:5-13` | Sanea el `next` de un redirect (solo rutas internas) | `app/auth/callback/route.ts:11`, `app/auth/start/route.ts:12` |
| `isSafeInternalPath` | `lib/safe-next.ts:15-28` | Rechaza `//`, `javascript:`, `data:` y orígenes externos | usado por `sanitizeInternalNext` |
| `getTournamentAccess` | `lib/tournament-access.ts:39-86` | Devuelve `canOperate`, `canManageStaff`, `isAdmin`, `isOrganizer`, `isVenueOwner`, `staffRoles` | `app/api/live/score`, `app/api/live/replay`, `app/api/tournaments/[tournamentId]` (+`draw`, `match-sheet`, `staff`) |
| `claimTournamentStaffInvites` | `lib/tournament-access.ts:17-37` | Reclama invitaciones de staff por email (service role) | no visto en las rutas de esta ronda (ver NO VERIFICADO) |
| `enviar` / `enviarJson` | `lib/panel-api.ts:20`, `:41` | Puente de los formularios de panel hacia las rutas que escriben (`fetch` POST y recarga) | componentes de navegador (no es una ruta del servidor) |
| `versionDelCodigo` | `lib/version.ts:19-22` | `VERCEL_GIT_COMMIT_SHA` recortado a 7 o `""` | pantalla de transmisión y layout (según el comentario `lib/version.ts:1-18`) |

- Roles de staff de torneo: `operatorStaffRoles = {owner, admin, referee, scorekeeper}` y `staffManagerRoles = {owner, admin}` (`lib/tournament-access.ts:5-6`).
- Permiso comercial por entitlement: `hasActiveEntitlement` se repite inline en `app/api/invite-links/route.ts:32-49`, `app/api/tournaments/route.ts:77-127`, `app/api/tournament-teams/route.ts:115-129`.
- Acreditación manual: toda la lógica de tipos/meses/motivo vive en `lib/admin-grant.ts` (`planParaTipo:72`, `mesesAcreditables:90`, `motivoMinimoDeAcreditacion:110`, `metadataDeAcreditacion:145`).

### 4.4 Config de ruta usada (patrón)
- `export const dynamic = "force-dynamic"` aparece en: `live/escudo`, `live/overlay/[id]`, `tournaments/[tournamentId]`, `tournaments/[tournamentId]/match-sheet`, `tournaments/[tournamentId]/staff`, `admin/emails/send`, `admin/escudos`, `admin/tournament-match-sheet`, `almacenamiento/firma`, `cron/calentar-placas`, `cron/push`, `notifications/dispatch`, `push/dispatch`, `push/subscribe`, `version`.
- `export const runtime = "nodejs"` aparece en: `admin/emails/send`, `admin/escudos`, `almacenamiento/firma`, `cron/calentar-placas`, `cron/push`, `notifications/dispatch`, `push/dispatch`, `push/subscribe`, `f/[code]/og.webp`, `i/[code]/og.webp`, `p/[slug]/tarjeta-estado`.
- `export const maxDuration = 60` en `cron/calentar-placas:58` y `notifications/dispatch:32`.
- `export const revalidate = 0` en `f/[code]/og.webp:10` e `i/[code]/og.webp:10`; `export const revalidate = 3600` en `app/sitemap.ts:28`.

### 4.5 Endpoints que devuelven imágenes (patrón)
- `f/[code]/og.webp` y `i/[code]/og.webp`: `next/og` `ImageResponse` compone a PNG y `sharp` reencoda a **webp q78**; nunca devuelven error de texto (tienen respaldo de imagen).
- `p/[slug]/tarjeta-estado`: `next/og` a PNG + `sharp` a **jpeg q88** (fallback PNG).
- `live/escudo`: no compone; hace de **proxy controlado** a Supabase Storage y devuelve los bytes con caché.

---

## 5. NO VERIFICADO

Lo siguiente no pudo confirmarse leyendo solo los archivos de esta ronda; se lista para no rellenarlo con suposiciones:

1. **Comportamiento real de Mercado Pago en producción** (que los webhooks lleguen con `x-signature` y que el secreto esté cargado). En el código, si `MERCADOPAGO_WEBHOOK_SECRET` falta, `verifyMercadoPagoSignature` devuelve siempre `false` (`lib/mercadopago.ts:428`) y **todo webhook responde 401**; no verifiqué el valor de esa variable en el entorno desplegado.
2. **`lib/payment-fulfillment.ts`** (usado por webhook/return/review/credit/grants): no lo leí en esta ronda, así que no documento su interna ni el RPC `mercadopago_post_approval_*` que menciona un comentario de `app/api/teams/route.ts:47-49`.
3. **`lib/live.ts` (`canCreateLiveStream`)**: es el corazón del permiso de transmisión y solo cité sus llamadas y sus decisiones (`allowed`, `reason`, `limits`, `availableChannels`), sin leer su implementación.
4. **`lib/tournament-match-sheet.ts` (`createMatchSheetEntry`)**: devuelve `{ status, error, data }`; no leí la validación interna de `MatchSheetInput`.
5. **RPCs de la base** (`resolve_invite_link`, `accept_tournament_team_invite`, `accept_club_invite`, `contact_rate_limit_check`, `record_legal_acceptance`): cité su invocación y el mapeo de códigos, no su cuerpo SQL.
6. **`claimTournamentStaffInvites`** (`lib/tournament-access.ts:17-37`): no encontré en esta ronda qué ruta lo invoca.
7. **`/api/almacenamiento/firma`**: el propio archivo declara que está "ESCRITO, SIN PROBAR CONTRA R2" (`:36-41`). No hay credenciales para probarlo.
8. **Crons configurados en `vercel.json`**: no leí ese archivo; las cadencias surgen solo de los comentarios del código (`cron/calentar-placas:43-49` menciona cron diario; `notifications/dispatch:21-22` menciona GET de Vercel Cron).
9. **Valores de las variables de entorno** citadas (`PUENTE_*`, `VOZ_*`, `YOUTUBE_*`, `R2_*`, `VAPID`, `CONTACT_FINGERPRINT_SALT`): se documenta de dónde se leen, no si están cargadas en producción.
10. **`lib/site.ts` (`siteUrl`)**: usado por sitemap/robots/calentar-placas/invitar-equipo; no lo leí en esta ronda (solo `getSiteUrl` de `lib/supabase/config.ts:11-16`).
11. **Middleware** (`middleware.ts` u otros): no forma parte de la lista de archivos pedida y no lo revisé; puede haber reglas de sesión/redirect que no figuran acá.

---

## CÓMO VERIFIQUÉ ESTO

- **Comando de descubrimiento** (real, no lista a mano): `Get-ChildItem -Recurse .\app -File | Where-Object { $_.Name -match 'route\.(ts|tsx)$|actions\.ts$|manifest\.ts|robots\.ts|sitemap\.ts' }` → **74 archivos** (70 `route.ts/tsx` + 1 `actions.ts` + 3 de metadatos). El conteo se confirma con otro comando que reportó `ROUTES: 70`, `ACTIONS: 1`.
- **Commit verificado**: `git log -1 --format="%H %s"` → `2561bf7b6bd57a8e59d4eb7328a232fd3f5216cd Corregir un comentario que quedo mintiendo el mismo dia`; `git rev-parse HEAD` → `2561bf7b6bd57a8e59d4eb7328a232fd3f5216cd`.
- **Archivos leídos con numeración de líneas** (conteo exacto): **74** archivos de ruta/acción/metadatos + **13** helpers = **87 archivos**.
  - 74 = los 70 `route.ts/tsx` + `app/contacto/actions.ts` + `app/manifest.ts` + `app/robots.ts` + `app/sitemap.ts`.
  - 13 helpers = `lib/supabase/server.ts`, `lib/supabase/config.ts`, `lib/supabase/browser.ts`, `lib/admin-server.ts`, `lib/admin-access.ts`, `lib/cron-auth.ts`, `lib/request-json.ts`, `lib/safe-next.ts`, `lib/tournament-access.ts`, `lib/panel-api.ts`, `lib/version.ts`, `lib/admin-grant.ts`, `lib/mercadopago.ts`.
- Cada `archivo:linea` de este documento proviene de una lectura con numeración de líneas en esta ronda. No se copiaron números de memoria.
