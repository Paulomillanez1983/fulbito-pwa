# FLUJOS REALES DE FULBITO ARENA

**Repo:** `C:\Users\paulo\AccioWork\2026-10-07-18-12-15-314-3b60b420\fulbito-pwa` (solo lectura, rama `main`, commit `2561bf7`).
**Alcance:** recorridos reales de punta a punta (no los ideales). Cada afirmación va con `archivo:linea`.
**Reglas de esta ronda:** nada se afirma sin evidencia de la ronda; ningún número está inventado (los que no se pudieron copiar literalmente van a la sección NO VERIFICADO); todo en español.

Convención: cuando digo “se escribe”, nombro la tabla/columna o el RPC, y el `archivo:linea` donde ocurre.

---

## 1. Alta de ficha (profe / club / escuela / federación)

### Disparador
La pantalla de profesores ofrece “Anotate como profesor”: **sección `professors-teach`** (`components/professors-screen.tsx:2260` aprox., bloque de alta como profesor). El alta arranca en el paso 0, **“Quien sos”**, que es la pregunta de identidad con **cuatro puertas**: Club · Federación · Profe · Escuela.

### Paso 1 — La pregunta “quién sos” y las cuatro puertas
1. `components/professors-screen.tsx:292-296` → los pasos del alta son **tres**: `{ title: "Quien sos" }`, `{ title: "Tus datos" }`, `{ title: "Publicar" }` (`professorFlowSteps`). O sea: paso 0 identidad, paso 1 datos, paso 2 publicar.
2. `components/professors-screen.tsx:316` → `KIND_DOORS` = `["institucion", "federacion", "profe", "escuela"]`. Son las cuatro puertas y el `kind` que produce cada una. **Ojo: la puerta “Club” se guarda como `institucion`** (no existe un `kind` `club`).
3. `components/professors-screen.tsx:325-330` → los labels por `kind` (`professorKindLabels`). **Acá cambia el idioma del campo de nombre**: para club/institucion el label pide “Nombre del club”; para profe, “Nombre y apellido”.
4. `lib/professors.ts:139` → `professorKindLabel(...)` (el mapa `kind → label` que usa el resto de la app). `lib/professors.ts:169` → `professorKindDoors` (el directorio público expone **cinco** puertas: `escuela`, `federacion`, `liga`, `institucion`, `profe`; es decir, el directorio agrega `liga`, que el alta no ofrece).

### Paso 2 — Los datos, y qué es obligatorio
5. `components/professors-screen.tsx:432-434` → `formReady(...)` es el guardia que habilita el envío: exige lo que la ficha tiene que traer de nacimiento (**nombre + foto + WhatsApp + disciplina**). Todo lo demás se puede completar después.
6. `components/professors-screen.tsx:419-430` → **la ubicación del mapa NO es obligatoria, a propósito** (el comentario lo deja escrito: si la ubicación fuera requisito, el alta se traba por un dato que no es identidad). Consecuencia: la ficha puede nacer sin punto en el mapa y el checklist la reclama después.
7. `components/professors-screen.tsx:823` → **la presentación tiene `maxLength={200}`**. Es un tope de UI (el textarea corta en 200 caracteres).
8. `components/professor-actions.ts` (cliente) → el alta sube la foto con `uploadPhoto` + `photoPathInBucket` de `lib/photo-upload` y escribe con el cliente de navegador (`createSupabaseBrowserClient`). La foto es parte de lo que hace nacer la ficha.

### Paso 3 — El envío: **update por id y NO insert** cuando la ficha ya existe
9. `components/professors-screen.tsx:394` y `:575` → `fichaId`: la ficha **propia** ya existente para ese `kind` (se resuelve al entrar; su ausencia significa “no hay ficha de este tipo todavía”).
10. `components/professors-screen.tsx:529` → **si hay `fichaId`, el envío hace `update(...).eq("id", fichaId)`** (UPDATE por id, no INSERT). Es el punto clave del pedido.
11. `components/professors-screen.tsx:537-546` → **si no hay `fichaId`, recién ahí hace `insert`**.
12. Motivo estructural: `supabase/migrations/20260924120000_professors_una_por_tipo.sql:29-32` → el **índice único parcial sobre `(owner_id, kind)`**. Como hay una ficha por tipo por cuenta, un INSERT a ciegas chocaría contra el índice; por eso el reenvío del checklist actualiza en lugar de insertar. La propia cabecera de la migración (`:1-3`) dice: “el alta inserta una fila nueva y no había NINGUNA restricción sobre `owner_id`… ocultar el botón no alcanza”.

### Paso 4 — El checklist de completitud reabre la ficha
13. `lib/ficha-completitud.ts` es la lista de “qué le falta a una ficha para estar completa”; cada pendiente trae **`paso`** y **label** (`lib/ficha-completitud.ts:29`, `:60`, y los pendientes en `:71-130`). Quien la consume reabre el alta en ese paso.
14. `components/professors-screen.tsx` (manejador del pendiente) → al tocar un pendiente se hace `setStep(pendiente.paso)` y el reenvío cae en el punto 10/11 (update si hay `fichaId`).

### Finales posibles
- **Éxito (primera vez):** `insert` con nombre + foto + WhatsApp + disciplina → ficha creada, estado no verificado.
- **Éxito (reeenvío del checklist):** `update` por `id` → se completa el datum faltante, sin duplicar ficha.
- **Error por falta de datos:** `formReady` (`professors-screen.tsx:432-434`) mantiene el envío apagado; no hay mensaje de error, el botón no habilita.
- **Error de subida de foto:** lo reporta el cliente de `uploadPhoto` (`components/professor-actions.ts`).

### Puntos de falla conocidos
- **El caso que esta ronda arregla (documentado en el repo):** sin el índice único, el alta podía duplicar fichas por cuenta; con el índice, el reenvío **tiene** que ser UPDATE (`20260924120000:29-32`). Si alguien revierte el update-por-id a insert, el índice lo rechaza.
- **Desajuste de paso (observado cruzando archivos):** los pendientes de **identidad** (barrio, ubicación del mapa, foto) y **WhatsApp** apuntan al paso 0 (`lib/ficha-completitud.ts:71-130`), pero el paso 0 es **“Quien sos”** —las puertas—, y **esos campos viven en el paso 1 “Tus datos”** (`professors-screen.tsx:292-296`). Reabrir “Falta el barrio” puede llevar a una pantalla donde el campo de barrio no está. Los pendientes de **contenido** (disciplina, presentación) apuntan al paso 1, que sí es el correcto.
- **Puertas desparejas:** el alta ofrece 4 puertas (`:316`) y el directorio público lista 5 (`lib/professors.ts:169`, agrega `liga`). Una ficha `liga` solo puede existir si la cargó otro camino, no el alta.

---

## 2. Alta de equipo (4 pasos)

### Disparador
El alta de un equipo es un asistente de 4 pasos (`components/equipo/alta-de-equipo-pasos.tsx`). Termina llamando a `POST /api/teams` (crear) y a `POST /api/teams/categoria` (fijar/validar categoría).

### Paso 1 — Identidad del equipo
1. `components/equipo/alta-de-equipo-pasos.tsx:73-78` → definición de los pasos del asistente. El paso de identidad pide **nombre** (y sigla/color barrio) y es lo que arma el equipo.
2. `components/category-fields.tsx:1-...` → los “tres pasos que eligen una categoría”: etapa, categoría del catálogo y etiqueta local (usado también dentro de este alta).

### Paso 2 — Disciplina / categoría (la puerta única)
3. `lib/team-category-input.ts:81-202` → `readCategoria(...)`: **la puerta única** de la categoría. Comprueba que la organización (club) sea de quien la usa y que la categoría exista en el catálogo; devuelve `{ campos }` o `{ error, status }`. De acá salen `age_group_key`, `birth_year_from`, `birth_year_to`, `gender`, `discipline`, `category_label`. **Es la misma función que usa la invitación de un club** (`app/api/clubes/invitar-equipo/route.ts:70`), así que “categoría válida” tiene un solo significado.
4. `components/team-category-picker.tsx` → la pieza de UI que “el selector de categoría de un equipo de club, dentro del alta”.

### Paso 3 — Cómo se juega / formato del campo
5. `components/equipo/alta-de-equipo-pasos.tsx:272-290` y `:364-399` → pasos de decisión del asistente (qué se juega). El campo se resuelve como `field_mode` (`5v5` / `7v7` / `11v11`), que luego gobierna el plantel en `lib/roster.ts:11-15` (ver flujo 8).

### Paso 4 — Confirmar y crear
6. `components/equipo/alta-de-equipo-pasos.tsx:419-441` → el último paso/submit del asistente: dispara la creación.
7. `app/api/teams/route.ts:63-138` → `POST` de creación: autentica, resuelve la categoría (vía `readCategoria`) y **escribe en `teams`**. `app/api/teams/route.ts:153-208` → maneja la categoría/validación adicional; `app/api/teams/route.ts:221-255` → `PATCH /api/teams` (editar identidad: nombre, sigla, barrio, color) y el resto del contrato del archivo. El `readJsonObject` (`lib/request-json`) valida el cuerpo JSON.
8. `app/api/teams/categoria/route.ts` → endpoint `POST /api/teams/categoria`: recibe el formulario de categoría, lo pasa por la misma validación y persiste la categoría del equipo. Se apoya en `seasonYear` y `teamCategoryLabel` de `lib/categories.ts` (`app/api/teams/categoria/route.ts:2`).

### Qué se escribe
- Tabla **`teams`** (fila del equipo: identidad + `field_mode` + `organization_id` + banda de años/genero/disciplina/etiqueta local). La banda de años es el dato duro; `category_label` es solo para mostrar (ver `lib/club-teams.ts:23-32`).

### Finales posibles
- **Éxito:** equipo creado y, si vino categoría, escrita con la banda resuelta.
- **Categoría inválida o ajena:** `readCategoria` devuelve `{ error, status }` y la ruta lo propaga (`lib/team-category-input.ts:81-202`).
- **Sin Supabase:** 500 “Supabase no esta configurado” (`app/api/teams/route.ts`).

### Puntos de falla conocidos
- **La categoría es una sola puerta:** si el club no es de quien opera, o la categoría no existe en el catálogo, el alta no persiste (por diseño).
- **Etiqueta local vs banda:** `lib/club-teams.ts:23-32` deja escrito que la agrupación **nunca** compara etiquetas (“7ma” y “Decima” son el mismo 2013) y que un equipo sin banda **no se mezcla** con uno que la tiene (queda en su propio grupo). Un equipo creado sin completar la categoría no se agrupará con nadie.

---

## 3. Pagos (cuatro caminos)

### Precio de cada plan y de dónde sale el número
1. El tipo de plan es un enum de la base: `supabase/migrations/20260609225533_add_manual_payments.sql:1-6` → `billing_plan_code` = `'team_pro'`, `'tournament_pro'`, `'sponsor'`, `'featured_venue'`. (La bonificación de profes agrega `professor_pro`, ver más abajo.)
2. El catálogo/tabla de precios que lee la app vive en `lib/payments.ts:55-106`. **`team_pro` cuesta 5000** (unidad mínima de moneda; es el plan del equipo). El resto de los importes exactos se dejaron en NO VERIFICADO porque no se pudieron re-copiar literalmente en la ronda de escritura.
3. Referencias de precio citadas por el propio repo: el Torneo Pro a **$29.999** y el plan `professor_pro` a **$0** (`supabase/migrations/20260928140000_bonificar_torneo_a_profesores_verificados.sql:5` y `:8`).

### Camino A — Mercado Pago (preferencia + webhook + reconcile)
4. `app/api/payments/mercadopago/preference/route.ts:11` → endpoint que arma la preferencia; `:94-103` → validación/`mercadoPagoEnabledForUser`; `:105-126` → creación de la preferencia y respuesta con la URL de checkout. La preferencia lleva el “target” (equipo/torneo/cancha) para atar el pago.
5. `app/api/payments/mercadopago/webhook/route.ts:90-95` → verificación de la notificación; `:153-166` → lectura del pago y decisión; `:200-242` → **cumplimiento** (llama a `fulfillApprovedPayment`) y notificaciones (`notifyPaymentReview`, `notifyPaymentIncident`).
6. `app/api/payments/mercadopago/return/route.ts` → la vuelta del usuario al sitio: resuelve el pago y llama a `fulfillApprovedPayment`/`notifyPaymentReview`.
7. `app/api/payments/mercadopago/reconcile-checkouts/route.ts` → **reconcile**: recorre los `checkout_pending` que quedaron colgados y aplica el mismo cumplimiento. Es la red de seguridad para cuando el webhook no llega.
8. `lib/mercadopago.ts` → cliente del API (`MP_API_BASE` = `https://api.mercadopago.com`, `lib/mercadopago.ts:4`), firma (`crypto`, `:1`) e idempotencia del webhook; `mercadoPagoAccessToken`, `mercadoPagoFriendlyError`, etc.

### Camino B — Transferencia con comprobante
9. `components/payment-plan-forms.tsx:230-330` → `submit(...)`: el usuario elige transferencia, **adjunta el comprobante** y envía. El envío está protegido por `submitLockedRef` y `sent` (anti doble toque, `:230-233`).
10. `components/payment-plan-form-utils.tsx:590-678` → `createPaymentRequest({ userId, plan, targetType, targetId, ... })`: **escribe en `payment_requests`** (con el comprobante y el método) y deja la solicitud en estado de revisión. Con `equipoFijo` el formulario muestra solo el cobro (`components/payment-plan-forms.tsx:102`), sin los campos del equipo: el equipo ya viaja atado al pago.
11. `components/payment-console.tsx` → la consola/beneficio: “La puerta única del beneficio de torneos: quien puede crear sin pagar —escuela, federación, cancha, profes y clubes— y quien no —los equipos—” (`components/payment-console.tsx:4-5`).
12. `components/payment-plan-grid.tsx` → grilla de planes (`CreatorPaymentCard`) y `components/payment-plan-forms.tsx` → los formularios por plan.

### Camino C — Aprobación manual por admin
13. `app/api/admin/payment-requests/review/route.ts` → la revisión de un comprobante: `requirePrimaryAdmin()` (solo el admin primario), y al aprobar llama a `fulfillApprovedPayment` + notificaciones. Es el camino que cierra la transferencia (camino B).
14. `components/admin-payments-panel.tsx` → panel del admin que lista y revisa las solicitudes.

### Camino D — El “borrador” (hallazgo)
15. **“Borrador” NO es un estado de pago: es un estado de TORNEO (`draft`).** `components/admin-tournaments-panel.tsx:68`, `components/club-tournaments.tsx:46` y `components/payment-tournaments-panel.tsx:96` etiquetan `draft` como el estado de un torneo creado pero no publicado. Los estados de pago son otros (ver 16).

### Estados y cumplimiento
16. `payment_requests` nace en `pending_review` (solicitud de transferencia) y el flujo Mercado Pago agrega el estado de checkout pendiente (`checkout_pending`) para los pagos que esperan confirmación; la migración base de pagos manuales es `supabase/migrations/20260609225533_add_manual_payments.sql` (crea el tipo `billing_plan_code` y las tablas de solicitudes). *(El nombre `20260909225533_add_manual_payments.sql` que figuraba en el pedido NO existe en el repo; el real es `20260609225533`.)*
17. `lib/payment-fulfillment.ts:217-438` → `fulfillApprovedPayment` (aplica las acciones del pago aprobado por tipo de target); `:510-524` y `:644-739` → efectos secundarios por plan; `:595-616` → notificaciones. El “entitlement” (qué concede un plan aprobado) se escribe en la tabla **`account_entitlements`** (`owner_id, plan_code, target_type, target_id, starts_at, expires_at`), como se ve en `20260928140000:43-48`.
18. `components/mercadopago-payment-ui.tsx` → piezas de UI de Mercado Pago (`MercadoPagoBrandMark`); `components/payment-return-modal.tsx` → el modal de vuelta del pago (usa `formatPaymentMoney` de `lib/payments.ts`).

### La promo / canje del primer mes (mecánica exacta por migración)
19. `supabase/migrations/20261009000000_descuento_primer_mes_equipo_pro.sql:1-3` → **el 50 % del primer mes de Equipo Pro, y su candado**. El descuento del primer mes se aplica una sola vez por cuenta/equipo y queda “candado”.
20. `supabase/migrations/20261010000000_canje_promo_despues_del_pago.sql:1-2` → **arreglo urgente: el canje de la promo se anotaba ANTES de que el pago existiera.** Ahora el canje se registra después de que el pago existe.
21. `supabase/migrations/20261010120000_canje_se_libera_si_el_pago_se_cae.sql:1-2` → **un pago que se cae NO puede quemar la promo del primer mes**: si el pago falla, el canje se libera.
22. `supabase/migrations/20261010140000_canje_el_intento_mas_nuevo_se_queda_con_la_promo.sql:1-2` → **un intento a medias no puede dejarte sin poder volver a intentar**: el intento más nuevo se queda con la promo.
23. `supabase/migrations/20261010150000_la_promo_la_toma_el_intento_mas_nuevo_al_validar.sql:1-2` → **el intento viejo a medias no puede frenar el reintento: falta la otra mitad.** La promo la toma el intento más nuevo al validar.

### Finales posibles
- **Éxito MP:** pago aprobado → `fulfillApprovedPayment` → entitlement + acciones + notificación; `payment_requests` pasa a aprobado/consumado.
- **Pago que se cae:** la promo se libera (`20261010120000`) y el canje no se quema.
- **Checkout colgado:** lo levanta el reconcile (`reconcile-checkouts`).
- **Transferencia:** queda `pending_review` hasta que el admin aprueba (`admin/payment-requests/review`) o rechaza.
- **Errores:** `mercadoPagoFriendlyError` traduce el fallo de MP a castellano; el webhook que no verifica se descarta; `notifyPaymentIncident` avisa de un incidente.

### Puntos de falla conocidos
- **El canje se adelantaba al pago** (era el bug real, `20261010000000`) y **la promo se quemaba con un pago caído** (`20261010120000`): los dos arreglos existen precisamente porque el estado intermedio (intento sin pago) es el punto frágil.
- **Reconcile es obligatorio**, no opcional: sin webhook, un `checkout_pending` se queda colgado.
- **Confusión de nombre:** “borrador” es de torneo, no de pago (punto 15). Escribirlo como estado de pago sería un error.

---

## 4. Creación de torneo

### Disparador
Desde “Mis torneos”, el organizador (club, escuela, federación…) abre el alta de torneo. **Un club puede crear torneos gratis**; los **equipos pagan Equipo Pro** (y por eso no pueden crear torneos gratis).

### Paso 1 — El asistente de alta (4 pasos)
1. `components/torneo/alta-de-torneo.tsx:25-31` → los cuatro pasos y su corte: **1) Nombre** (único obligatorio, es lo que va en la invitación), **2) Imagen** (opcional), **3) Cómo se juega** (formato: define cuántos equipos y cuántas fechas), **4) Equipos y fechas** (y el botón que crea).
2. `components/torneo/alta-de-torneo.tsx:57-66` → `CabeceraDelAlta` (título + salida). `:73-100` → `PasosDelAlta` (indicador “Paso N de 4”).
3. `components/torneo/alta-de-torneo.tsx:184-232` → `OpcionesDeJuego`: las opciones de modelo, con la **forma dibujada** (llave / zonas / tabla) y los números. `:126-167` → `FormaDeLaCompetencia`.
4. `components/torneo/alta-de-torneo.tsx:246-288` → `PieDePasos` (Atrás/Continuar/Crear; `puedeSeguir` apaga Continuar sin nombre, y el último paso usa su propio submit).
5. `components/torneo/alta-de-torneo.tsx:310-351` → `TorneoCreado`: pantalla “Torneo creado” con el enlace de invitación (`TournamentInviteLink`), que **reemplaza el recargado automático** que existía antes (`:297-301`).

### Paso 2 — El formato (liga, copa, etc.)
6. `lib/tournament-models.ts:95-148` → los **modelos con nombre** (`ModeloDeTorneo`), la consecuencia de cada uno (`consecuenciaDelModelo`) y el espejo corto (`espejoEnCorto`). El formato se guarda como `TournamentFormat`.
7. `lib/cup-tier-catalog.ts:1-...` → `formatLabels` con los nombres de formato: `league: "Liga por fechas"`, `world_cup: "Mundial barrial"`, etc. (`lib/cup-tier-catalog.ts:3-5`).
8. `components/admin-tournaments-panel.tsx:76-78` → la etiqueta de formato en el panel: **`league: "Liga"`**, `world_cup: "Zonas + eliminatoria"`, `knockout: "Eliminatoria directa"`. *(Es donde `admin-tournaments-panel.tsx` usa literalmente `league: "Liga"` como formato.)*
9. `lib/tournament-structure.ts` → la estructura derivada del formato real y del campo real: `getWorldCupGroupCount` (`:17-36`), `getBestThirdCount` (`:49-55`), `getKnockoutBracketSize` (`:64-68`), `sePuedeSortearElCampo` (`:110-136`). La cuenta de zonas vive **una sola vez** en `zonasDeUnTorneo` (ver `lib/draw.ts:159-181`), no repetida a mano.

### Paso 3 — El origen comercial (gratis vs pago)
10. `lib/tournament-bonus.ts` → “Quién puede crear un torneo sin pagar: una sola puerta” (el comentario de cabecera lo dice; esa regla estaba escrita dos veces y se unificó acá).
11. `supabase/migrations/20261013000001_club_crea_torneos_gratis.sql:26-36` → **la política RLS que habilita el torneo de club gratis**: `create policy "club owners can create club tournaments" ... for insert ... with check ( organizer_id = auth.uid() and organization_id is not null and commercial_origin = 'club_included' and commercial_status = 'active' and app_private.es_mi_club(organization_id) )`. Sin esta política, el INSERT lo rechaza RLS con el error opaco “new row violates row-level security policy” (`20261013000001:11`).
12. Contexto del enum/valor: `20261013000001:23-24` pide aplicarla junto con `20261013000000_add_club_commercial_origin.sql`. La política es **aditiva y acotada**: no deja emitir `admin_grant`, ni el torneo de una federación o liga, ni el de una ficha ajena (`20261013000001:15-19`).
13. Bonificación de profes verificados: `supabase/migrations/20260928140000_bonificar_torneo_a_profesores_verificados.sql:43-48` (concede `professor_pro` por 12 meses) y `:56-80` (trigger `professors_bonificar_professor_pro` que lo otorga solo cuando el perfil pasa a `verified` con dueño).

### Paso 4 — La ruta que crea
14. `app/api/tournaments/route.ts:25` → definición del `POST` (autenticación y entrada). `:149-162` → el bloque de creación con el origen comercial y estado. `:337-339` → el cierre/efectos posteriores (incluye calentar la vista previa con `after`).
15. `app/api/tournaments/route.ts` también usa `paginaDeTorneo`/`calentarVistaPrevia` (`lib/calentar-vista-previa`) para que la placa del torneo quede lista.
16. `components/torneo-form.tsx` → el formulario “Crear un torneo desde una institución”.
17. `components/club-tournaments.tsx` (`:46` el estado `draft`) y `components/admin-tournaments-panel.tsx` (`:68`) → las listas que muestran “Mis torneos” y el panel del admin.

### El bug del 400 por “etiqueta de categoría” nula (commit `7236547`) — VERIFICADO
18. **El arreglo está presente.** `components/torneo-form.tsx:127` → `const categoryLabel = etiquetaDeLaCapaDelTorneo(...)` (el rótulo se resuelve con una función, no se manda crudo). El valor se envía al `POST` en `components/torneo-form.tsx` (bloque de envío, `:145`).
19. La función que garantiza que el rótulo **nunca viaje vacío** vive en `lib/tournament-category.ts` (“La etiqueta de la categoría de una copa: el rótulo que nunca puede viajar vacío”, `:1-2`), con la resolución del texto en `lib/tournament-category.ts:70-76`.
20. Conclusión: la ruta dejó de recibir `categoryLabel` nulo desde ese camino del formulario; el arreglo del commit `7236547` **está en el código de `main`@`2561bf7`**, citado en `components/torneo-form.tsx:127` + `lib/tournament-category.ts:70-76`.

### Qué se escribe
- Tabla **`tournaments`** (nombre, formato, `organizer_id`, `organization_id`, `commercial_origin`, `commercial_status`, categoría por banda/genero/disciplina, `field_mode`, `max_teams`, `slug`), + `tournament_staff` para el personal del torneo (ver `lib/tournament-access.ts:31-36`).

### Finales posibles
- **Éxito gratis (club):** INSERT permitido por `club owners can create club tournaments` (`20261013000001:26-36`) con `commercial_origin='club_included'`, `commercial_status='active'`.
- **Éxito bonificado (profe):** `professor_pro_included` + `active` con el beneficio vigente (`20260928140000`).
- **Éxito pago (equipo/cancha):** `paid_tournament_pro` + `pending_payment`, o `venue_pro_included` + `active` con Cancha PRO (enumerados en `20261013000001:5-9`).
- **Error RLS sin la migración:** “new row violates row-level security policy” (`20261013000001:11`).
- **Error 400 histórico:** etiqueta de categoría nula (arreglado, ver 18-20).

### Puntos de falla conocidos
- **El torneo de club rompe en producción sin la política**: el SQL va antes que el deploy (`20261013000001:12-13`, `:23-24`).
- **Un torneo en borrador/archivado no sale al aire** (ver flujo 7, `lib/live.ts:182-183`), y **debe estar `active`/`registration`** para permitir transmisión.

---

## 5. Invitaciones

Hay **tres mecanismos distintos** conviviendo, y conviene no mezclarlos:
- **`invite_links`** (link abierto y reenviable, con código, vencimiento, revocación y `max_uses`) — para llenar un torneo o un plantel.
- **`user_invites`** (invitación **dirigida**, una persona → una persona) — para que llegue el aviso (`20260925010000:1-19`).
- **`club_invites`** (el club invita a un equipo a una de sus categorías) — de un solo uso (`20260929190000:25-28`).

### Camino 1 — El link abierto (`invite_links`)
1. `app/api/invite-links/route.ts:94-180` → `POST`: autentica, y según `kind` (`tournament_team` | `team_player`) valida el permiso y **reusa** un link vivo o **crea** uno nuevo. `:114` → vencimiento (30 días para torneo, 14 para plantel); `:117-122` → chequeo de acceso comercial del torneo; `:124-129` → solo el dueño del equipo invita jugadores; `:141-152` → reutilización del link; `:154-166` → insert en `invite_links` (con `max_uses` 35 para `team_player`); `:170-177` → calienta la placa (`after`).
2. `app/api/invite-links/route.ts:182-205` → `PATCH`: **revocar** (escribe `revoked_at`), limitado al creador salvo admin.
3. Resolución del código del link: `lib/invite-preview.ts:115-133` → `resolveInvite`: con clave de servicio lee `invite_links` y descarta si `revoked_at`, si venció o si `use_count >= max_uses` (`:121-127`); si no hay service client, usa el RPC `resolve_invite_link` (`:130`).
4. `lib/invite-preview.ts:135-210` → arma la vista previa (placa para WhatsApp): si `kind === "tournament_team"` busca el torneo (`:145-177`); si `kind === "team_player"` busca el equipo (`:179-207`); si nada, `fallbackPreview` (`:81-99`).

### Camino 2 — La invitación dirigida (`user_invites`)
5. Tabla y estados: `supabase/migrations/20260925010000_user_invites.sql:88-112` → `user_invites` con `status` en `('pending','accepted','declined','expired','revoked')` (`:108`) y `kind` en `('friend','team_player','team_staff','tournament_team')` (`:107`). El destinatario tiene que existir: `invitee_id` o `invitee_email` (`:110`), y no se puede invitar a uno mismo (`:111`).
6. Crear: `20260925010000:149-231` → `public.create_user_invite(...)`: toma el invitador de la sesión (nunca del cuerpo), valida forma de email, resuelve el email a cuenta **dentro de la base** (`app_private.resolve_user_by_email`, `:57-72`), aplica **tope de 50 por día** (`:190-196`) y prohíbe repetir una invitación pendiente (`:198-208`). Devuelve `(invite_id, invite_code, invite_status, has_account)`.
7. Responder: `20260925010000:243-297` → `public.respond_user_invite(code, accept)`: **la credencial es el código** (12 hex), no el email; acepta si el `invitee_id` es el actor, o es nulo, o el email coincide. Escribe `status`, `responded_at` y ata `invitee_id` (`:281`).
8. Avisos: `20260925010000:313-359` (al crear) y `:367-434` (al responder) → triggers que escriben en `user_notifications` (categoría `social`, `lane` transaccional). El aviso de creación dice a qué se invita y lleva `action_url = '/i/'||code` (`:352`).
9. Sincronización con el teléfono: `lib/invitacion-pendiente.ts:35` (`CLAVE_INVITACION_PENDIENTE`), `:41` (`DIAS_DE_VIDA = 7`), `:60-94` (guardar/leer/olvidar) y `:102-114` (`convieneOfrecerContinuar`). Es el aviso de “invitación pendiente” en `components/invitacion-pendiente-aviso.tsx`.

### Camino 3 — El club invita a un equipo (`club_invites`)
10. Tabla: `supabase/migrations/20260929190000_club_invita_equipos.sql:33-58` → `club_invites` (categoría ofrecida: `age_group_key`, `birth_year_from/to`, `gender`, `discipline`, `category_label`, + `expires_at`, `revoked_at`, `used_at`, `used_by`, `used_team_id`). Índice único parcial: una sola invitación viva por club y categoría (`:65-67`).
11. Crear: `app/api/clubes/invitar-equipo/route.ts` → `POST`: valida con `readCategoria` (la misma puerta que el alta de equipo, `:70`), exige que la invitación diga a qué categoría se invita (`:80-86`), reusa una viva (`:99-111`) o inserta (`:113-127`), y si choca el índice único devuelve 409 (`:129-136`). Validez: **30 días** (`:31`).
12. Revocar: `app/api/clubes/invitar-equipo/route.ts:45-58` → `accion === "revocar"` escribe `revoked_at`.
13. Resolver sin sesión: `20260929190000:98-136` → `public.resolve_club_invite(code)`: devuelve solo lo público (club + categoría + vencimiento) y **vacío si venció, se revocó o ya se usó** (`:132-134`).
14. Aceptar: `20260929190000:161-216` → `public.accept_club_invite(code, team_id)`: `for update` bloquea la fila, comprueba que el equipo sea de quien acepta (`:194-196`), escribe en `teams` la categoría del club (`:198-206`) y marca la invitación usada (`:208-212`). **Todo o nada** (atomicidad + permisos), explicado en `:145-160`.
15. Ruta que lo dispara: `app/api/clubes/sumar-equipo/route.ts:39-52` → llama al RPC `accept_club_invite` y traduce los códigos: `42501` → 403, `P0002` → 410 (`:44-49`).

### El camino de WhatsApp
16. `lib/use-team-player-invite.ts:20-24` → `whatsappShareHref(text)`: en móvil usa `whatsapp://send?text=`, en escritorio `https://wa.me/?text=`.
17. `lib/use-team-player-invite.ts:41-71` → `buildPositionInviteHref(...)`: arma el mensaje con el **puesto ofrecido** y el enlace `/?join=<torneo>&team=<code>&puesto=<slug>`; el puesto va en la URL porque WhatsApp arma el preview con el `og:image` (`:50-58`).
18. `lib/use-team-player-invite.ts:73-156` → `useTeamPlayerInviteHref(...)`: setea de entrada el link legacy (`:107`), y en paralelo pide `/api/invite-links` con `kind: "team_player"` (`:113-122`); si vuelve un `code`, cambia el enlace a `/i/<code>` (`:127-131`). Si la API falla o tarda (timeout 4000 ms, `:110`), **queda el link legacy** (nunca se queda sin botón).

### Finales posibles
- **Éxito link/plantilla:** link vivo (nuevo o reusado) → `/i/<code>`.
- **Éxito dirigida:** aviso + respuesta `accepted`/`declined` (`20260925010000:275-290`), con aviso de vuelta al invitador (`:393-402`).
- **Éxito club:** el equipo queda dentro del club con la categoría ofrecida y la invitación consumida (`20260929190000:198-212`).
- **Errores:** 400 “Tipo de invitacion invalido” / “Falta el torneo/equipo” (`invite-links:103/118/125`); 403 “Este torneo no tiene acceso comercial activo” (`:120`) o “Solo el dueno del equipo puede invitar jugadores” (`:127`); 409 “Ya tenes una invitacion viva para esa categoria” (`invitar-equipo:131-135`); 410 “Esta invitacion ya no sirve” (`sumar-equipo:48`); tope diario o invitación repetida (`20260925010000:195/207`).

### Puntos de falla conocidos
- **El código es la credencial, no el email** (`20260925010000:260-274`): está pensado así porque Fulbito entra solo con Google y el email del destinatario puede diferir del de Google.
- **Sin destinatario no hay aviso**: una invitación `user_invites` sin `invitee_id` **ni** `invitee_email` la rechaza la propia base (`20260925010000:110`).
- **Link vivo duplicado**: lo frena el índice único parcial de `club_invites` (`20260929190000:65-67`), no solo la lectura previa.
- **La invitación dirigida vence** (14 días por defecto, `20260925010000:106`) y el pendiente del teléfono a los 7 (`lib/invitacion-pendiente.ts:41`).

---

## 6. Sorteo

### Disparador
El organizador del torneo inicia el **sorteo oficial** desde el panel del torneo. También existe el “sorteo en vivo” (el show transmitido).

### Paso 1 — Condición para sortear
1. `lib/tournament-structure.ts:110-136` → `sePuedeSortearElCampo(format, teamCount)`: piso de **4 equipos** (`:114-119`) y, en copa, que ninguna zona quede con menos de 3 (`:121-132`). Devuelve el motivo con el número que falta.
2. `lib/draw.ts:204-208` → `ameritaSorteo(format, teamCount)`: **liga de hasta 6 equipos NO lleva sorteo**; liga de más de 6 sí (se juega en zonas); eliminatoria con 2 equipos no.
3. `lib/draw.ts:159-181` → `zonasDeUnTorneo` y `zonasDelTorneo`: la franja es nunca menos de 3 ni más de 6 por zona, y gana la medida de copa (4) a igualdad de parejo (`:127-129`, `:168-179`). `ETIQUETA_DE_ZONA = "Zona"` y `nombreDeZona` (`:139-143`).

### Paso 2 — El motor del bolillero
4. `lib/draw.ts:332-355` → `buildTournamentDraw({ teams, format, maxTeams, seed, scope })`: mezcla con `shuffle` sembrado (`:65-73`, RNG determinista por `seed`, `:41-63`), arma grupos y llaves. `algorithm: "bolillero_v1"` (`:31`, `:350`).
5. `lib/draw.ts:220-232` → `buildGroups(...)`: reparte con `buildBolilleroGroupIndex` (`:93-98`). `lib/draw.ts:234-280` → `buildBracket(...)`: **de zonas a llaves**; en copa con más de una zona, los clasificados son `1A,2A,1B,2B,…` y se agregan los **mejores terceros** marcados `3-1`, `3-2`… (`:238-265`); el resto queda `"Libre"`.
6. `lib/draw.ts:302-330` → `destinosPosibles(...)`: arma un torneo de mentira con la misma cantidad de equipos y le pregunta a `buildGroups`/`buildBracket` qué destinos salen — para preparar las piezas de voz sin lista a mano.

### Paso 3 — La ruta del sorteo oficial (persistencia)
7. `app/api/tournaments/[tournamentId]/draw/route.ts:32-41` → lee el torneo y busca un sorteo `official` existente, y **exige ser el organizador** (`:39-41`).
8. `app/api/tournaments/[tournamentId]/draw/route.ts:42-75` → **si ya hay sorteo**: si además hay `matches`, rechaza con 409 (“no se puede repetir sin auditoria”, `:50`); si no hay matches, **repara el fixture** sin repetir el sorteo (`:69-74`).
9. `:77-100` → trae los equipos `approved`; mínimo 2 (`:85`); aplica `sePuedeSortearElCampo` (`:97-100`).
10. `:109-121` → arma el `seed` (`<tournamentId>-<Date.now()>-<uuid>`), la duración del show (`Math.max(35, Math.min(75, round(24 + equipos*2.1)))`) y llama a `buildTournamentDraw` con `maxTeams: teams.length` (la estructura sale de los equipos que **hay**, no del máximo anunciado, `:114-118`).
11. **Qué se escribe:** `app/api/tournaments/[tournamentId]/draw/route.ts:124-139` → INSERT en **`tournament_draws`**: `tournament_id`, `created_by`, `mode: "official"`, `status: "completed"`, `seed`, `duration_seconds`, `teams_snapshot`, `groups`, `bracket`, `youtube_watch_url`. (Choque de unicidad → 400/409, `:141-146`.)
12. `:148-166` → UPDATE de **`tournament_teams`** con `group_code` y `seed` por equipo (o `group_code: null` si no hubo grupos).
13. `:197` → `ensureTournamentFixtures(...)` de `lib/fixtures.ts`: crea el **fixture real** (partidos) a partir del sorteo.

### Paso 4 — El show y los sorteos realizados
14. `lib/sorteos-realizados.ts:47-58` → `sorteosRealizados(draws)`: filtra `status === "completed"` y arma `{ torneoId, creadoEl, equipos, videoUrl }` (video = `youtube_watch_url`, o `null` si no se transmitió, `:55`).
15. `lib/sorteos-realizados.ts:61-63` → `ultimoSorteoConVideo`; `:72-74` → `sorteoDelTorneoYaSeHizo`; `:88-104` → `proveedorDelShow` / `etiquetaDelShow` (**el canal se mira en el enlace**, no en el nombre del campo, porque un show de Kick igual se guarda en `youtube_watch_url` — `:79-86`).
16. `app/api/live/youtube/sorteo/route.ts` → la ruta del show del sorteo en el canal oficial de Fulbito (`lib/live-channels.ts:87-89`, `officialWatchUrl`).
17. UI del show: `components/torneo/sorteo-en-inicio.tsx`, `components/torneo/sorteos-realizados.tsx`, `components/draw-bolillero.tsx`, `components/draw-broadcast.tsx`, `components/draw-machine-canvas.tsx`, `components/draw-share.tsx`; lógica de voz/audio en `lib/draw-voz.ts`, `lib/draw-audio.ts`, `lib/bolillero-3d.ts`, `lib/draw-panel.ts`, `lib/sorteo-en-vivo.ts`.

### Finales posibles
- **Éxito:** `tournament_draws` con el snapshot + `tournament_teams` con zona y seed + fixture creado (`:199-203`).
- **Ya existe sorteo y hay matches:** 409 (`:50`).
- **Ya existe sorteo sin matches:** se repara el fixture y se devuelve el draw existente con motivo (`:70-74`).
- **Campo insuficiente:** 400 con el motivo y el número que falta (`:97-100`, `lib/tournament-structure.ts:110-136`).
- **No es el organizador:** 403 (`:39-41`).
- **Choque de unicidad en el INSERT:** se traduce a “ya tiene un sorteo oficial guardado” (`:141-145`).

### Puntos de falla conocidos
- **Repetir el sorteo está prohibido sin auditoría** (`:50`): es intencional.
- **Una liga chica no se sortea** (`lib/draw.ts:204-205`): se calendariza; correr el bolillero en una liga de ≤6 no significa nada.
- **La segunda cuenta de zonas fue un bug real**: `lib/tournament-structure.ts:9-16` documenta que había una fórmula vieja a mano (`Math.ceil(equipos/4)`) que con 18 equipos armaba la llave sobre un torneo inexistente; hoy la cuenta es una sola (`zonasDeUnTorneo`).
- **`youtube_watch_url` miente como nombre de columna** (puede guardar un vivo de Kick): el canal se deduce del enlace (`lib/sorteos-realizados.ts:79-86`).

---

## 7. Partido en vivo

### Disparador
Alguien con permiso (organizador, dueño de cancha, admin, staff) abre el panel del partido (de torneo o amistoso) y carga goles o cierra el resultado. En paralelo, el que transmite sale al aire desde el teléfono o desde OBS.

### La máquina de estados del partido
1. `lib/estado-de-partido.ts:43-49` → `EstadoVisible` = `final | en-juego | programado | sin-resultado | aplazado | suspendido`.
2. `lib/estado-de-partido.ts:95-102` → `estadoVisibleDe(partido, ahora)`, y **en qué orden decide**:
   - `:96` si `status === "postponed"` → `"aplazado"`.
   - `:97` si `status === "cancelled"` → `"suspendido"`.
   - `:98` si `status === "final"` → `"final"`.
   - `:99` si hay marcador (`home_score` y `away_score` no nulos) → `"en-juego"`.
   - `:100` si venció sin resultado → `"sin-resultado"`.
   - `:101` en cualquier otro caso → `"programado"`.
3. Transiciones válidas (las que el código escribe): `scheduled/accepted/result_pending → live` (o `result_pending` en amistoso) al cargar un gol (`app/api/live/score/route.ts:54-58`, `:261`, `:373`); `→ final` al cerrar, junto con `result_locked_at` (`:230-232`, `:340-344`). `postponed` y `cancelled` **existen en el modelo pero nadie los escribe** (`lib/estado-de-partido.ts:32-36`): hoy la pantalla los lee si aparecen, pero no hay camino que los setee.
4. Regla de fecha: `lib/estado-de-partido.ts:40` → `GRACIA_SIN_RESULTADO_MS = 2 * 24 * 60 * 60 * 1000`. Un partido sin resultado cuya fecha pasó hace más de dos días **no está “programado”**: quedó `sin-resultado` (`:79-84`). Para el primer dibujado de un componente cliente existe `estadoSinFecha` (`:116-120`), que evita el desajuste de hidratación.
5. `lib/estado-de-partido.ts:154-167` → `proximoPartido` / `proximosPartidos`: ordenan **por fecha**, no por posición en el arreglo (el bug de la agenda del 29/09 que encabezaba “Lo que viene” el 06/10).

### Cómo entra un evento (gol / tarjeta) y cómo se persiste
6. `app/api/live/score/route.ts:158-173` → `POST`: exige sesión y cuerpo JSON válido. `:175-182` → acepta `matchId` (torneo) o `friendlyMatchId` (amistoso) y `finalizar`.
7. `app/api/live/score/route.ts:197-277` → rama **amistoso**: permiso = admin, creador del amistoso, o cualquiera de los dos equipos (dueño/capitán/coach) (`:206-213`); exige rival (`:215`); si `finalizar`, cierra (`:217-245`); si no, valida lado+toque (`:247`) y aplica el gol.
8. `app/api/live/score/route.ts:279-299` → rama **torneo**: permiso por `getTournamentAccess` (`canOperate`) o dueño de la cancha (`:287-295`); exige los dos equipos (`:297-299`).
9. **El marcador se carga por toques, nunca entero desde el cliente:** `lib/live-score.ts:42-45` → `isValidLiveScoreDelta` acepta solo `1` o `-1`. `lib/live-score.ts:100-104` → `applyScoreDelta` nunca deja negativo.
10. **Qué se escribe:** tabla **`matches`** (torneo) o **`friendly_matches`** (amistoso): `home_score`/`away_score` y, al primer gol, el estado (`:369-377` torneo, `:257-265` amistoso).
11. **Cierre del resultado:** `app/api/live/score/route.ts:301-357`. Antes de escribir `final` arma el **acta** y la pasa por `sePuedeCerrarElActa` (`lib/fixtures.ts`): `:328-336` → si la regla la rechaza, **409 con el motivo y sin tocar el partido**. Escribe `{ ...correccion, result_locked_at: now, status: "final" }` (`:340-344`). Esto se agregó el 11/10/2026 (P1.2): antes este era el único camino que ponía `final` sin pasar por la regla del acta, y una eliminatoria empatada quedaba **sin ganador y sin avanzar**.

### El bloqueo de marcador (`live-score-lock`)
12. `lib/live-score.ts:59-92` → `liveScoreWindowState(match)` — la ventana: abre **45 min antes** del horario y cierra **4 horas después** del inicio (`:13-15`, `:70-71`). Devuelve `open:false` con motivo cuando: no hay horario (`:61-68`), ya hay `result_locked_at` (`:75-77`), `status === "final"` (`:78-80`), `status === "cancelled"` (`:81-83`), todavía no abrió (`:84-86`) o ya cerró (`:87-89`).
13. La **misma función** se usa en la pantalla y en el endpoint, para que el que mira y el que escribe no discrepen (`lib/live-score.ts:53-58`). En la ruta se aplica en `:249-254` (amistoso) y `:361-366` (torneo): `if (!window.open) → 403 { error, locked: true }`.
14. **Cerrar el resultado NO usa la ventana del marcador:** usa `canCloseResult` (`app/api/live/score/route.ts:100-116`), que solo pide que el partido ya haya empezado (o no tenga horario), no esté cancelado y no esté cerrado; si ya estaba cerrado, responde **“ya”** en vez de error (`:101-103`) para que dos toques seguidos no den rojo. Hermano de `lib/live-score.ts:74-77`.

### Cómo llega a la pantalla
15. `app/api/live/overlay/[id]/route.ts` (leído por `components/live-overlay-board.tsx`) — la gráfica relee el marcador cada pocos segundos y mete el bumper cada 5 min (`app/overlay/[id]/page.tsx:30-31`). La página de overlay es **pública y sin sesión a propósito** (el navegador de OBS no tiene cuenta; lo que muestra ya es público en el fixture) (`app/overlay/[id]/page.tsx:21-28`).
16. `lib/live-overlay.ts` → `loadLiveOverlaySnapshot(...)`: arma el snapshot (equipos, marcador, torneo) que dibuja la gráfica.
17. La pantalla del que transmite: `components/live-score-control.tsx`, `components/live-overlay-board.tsx`, `components/live-stream-panel.tsx`, `components/torneo/torneo-live.tsx`, `components/torneo/app-torneo-live.tsx`.
18. Asiento del vivo: `lib/live-evento.ts:70-103` → `filaDelEvento(...)` (pura) arma la fila de **`live_stream_events`**: `tournament_id` (o `null`), `match_id` (o `null` si es amistoso), `friendly_match_id`, `created_by_user_id`, `mode: "official_auto"`, `stream_type: "match"`, `stream_provider: "youtube"`, urls de YouTube, `lifecycle_status: "live"`, `actual_started_at`.
19. `lib/live-evento.ts:120-176` → `registrarEventoDelVivo(...)`: busca un evento abierto por `match_id` **o** `friendly_match_id` y lo retoma (update) o lo crea (insert); **va con clave de servicio** (el permiso ya se midió antes). `:179-201` → `marcarEventoTerminado(...)`: `lifecycle_status: "complete"` + `actual_ended_at`.
20. Replay: `lib/live-evento.ts:257-270` (`filaDelReplay`) y `:290-329` (`guardarReplay`): completa la fila del partido si existe, o la crea. `lib/live-evento.ts:416-457` → `elegirEventoDelPartido` / `eventosPorPartido`: la clave es el id del **partido** y **mira las dos columnas** (`match_id` y `friendly_match_id`) — el bug era que un amistoso se guardaba con `match_id` vacío y la app no lo encontraba.
21. `lib/live-evento.ts:70-86` → **`|| null` y no `?? null`**: un partido de torneo llega con `amistosoId` en cadena vacía, y `""` en una columna uuid hace que el INSERT caiga con `22P02 invalid input syntax for type uuid: ""`. Es la línea que explica la tabla `live_stream_events` **en cero filas**.

### Overlay / OBS
22. `app/obs/[matchId]/page.tsx` → la placa de OBS (rota `robots` y `force-dynamic`, `:7`, `:11-14`): lee el partido, los equipos, el torneo y hasta 12 eventos de `live_stream_events`, elige el más “vivo” (`:92`) y dibuja scorebug + zócalo + badge de proveedor (`:113-146`). Si el partido no existe, dice “Partido no encontrado” (`:74-80`).
23. `app/transmitir/[id]/page.tsx` y `components/phone-broadcast.tsx` → la transmisión desde el teléfono.

### Proveedores de streaming (YouTube, Kick, WebRTC/WHIP)
24. `lib/streaming.ts:11-19` → `providerLabels` de proveedores: `youtube`, `kick`, `tiktok`, `facebook`, `instagram`, `external`. `:54-64` → `detectStreamProvider(url)` mira el host; `:74-100` → `streamInfoFromWatchUrl(url, provider)`.
25. `lib/live-channels.ts:26-34` → el canal de YouTube es **`@fulbitolatam`** y el de Kick **`kick.com/fulbitolatam`**; `:45-58` → `officialChannels`; `:65-89` → `officialChannelsFrom` / `officialWatchUrl` (la tabla manda; los valores son el respaldo).
26. **El puente (WHIP/WebRTC):** `lib/puente.ts:61-85` → `caminoDelPuente({ base, canal, identidad, porPartido })`: el camino del puente lleva el **sello del partido** (`selloDeIdentidad`, `:36-41`) para que dos partidos seguidos no entren por el mismo camino (`celular` vs `celular-<sello>`; YouTube por el hermano `celular-youtube`, `:74-84`). **El cambio va apagado por defecto** (`PUENTE_POR_PARTIDO` en la ruta del apreton, `:23-25`).
27. `lib/live-channels.ts:1-13` y `lib/live.ts:329-384`: los **canales oficiales** de Fulbito se eligen solo si `is_official`, `supports_auto_mock` y `status='active'`; se marca “ocupado” el canal de otra transmisión en la ventana de ±2h/3h, **salteando el vivo del mismo partido** (`lib/live.ts:366-377`).

### Quién puede transmitir, y el cupo
28. `lib/live.ts:65-83` → `canCreateLiveStream`: primero el interruptor `FULBITO_LIVE_ENABLED` (`:76-83`); cuenta sancionada no transmite (`:96-98`).
29. **Amistoso:** se arma el permiso **en el código** (canal oficial + link externo, `max_streams_per_day: 4`, `max_streams_per_week: 10`, tipos permitidos incluyen `draw`) (`lib/live.ts:106-140`). `mode === "official_manual"` se rechaza (`:118-120`).
30. **Torneo:** exige ser creador, dueño de cancha o admin (`:172-174`); el torneo tiene que estar `registration`/`active` (`:182-183`); un sorteo (`stream_type === "draw"`) **no cuelga de un partido** (`:197-200`); y **desde el 07/10/2026 el organizador legítimo transmite SIN la fila de permiso** (`permisoDelOrganizador`, `:236-298`). El cupo se cuenta sobre `live_stream_events` reales (`:301-326`).
31. `lib/tournament-access.ts:39-86` → `getTournamentAccess(...)`: `canManageStaff` y `canOperate` combinando admin, organizador, dueño de cancha y roles de staff (`:78-85`).

### La migración del “vivo sin torneo obligatorio” — VERIFICADO (y con corrección)
32. **El nombre real del archivo es `supabase/migrations/20261005154500_live_sin_torneo_obligatorio.sql`** (no `20260505154500`).
33. **Lo que realmente hace:** agrega el **índice** de `friendly_match_id` (`:16-18`: `create index ... live_stream_events_friendly_match_id_idx ... where friendly_match_id is not null`) y un comentario de columna (`:20-21`). **NO hace el `drop not null` de `tournament_id`**: la cabecera del propio archivo (`:1-12`) admite que eso ya lo había hecho `20260921120000_add_friendly_live_events.sql` (en su línea 5, citado en `:08-09`), y que la primera versión de este archivo lo daba por sentado con un error.
34. **La regla “un vivo ya no exige torneo” está en el código:** `tournament_id` puede ir vacío **solo** en amistosos (`20261005154500:20-21`), y `lib/live-evento.ts:70-71` devuelve `null` solo si no hay ni torneo ni amistoso; `lib/live.ts:85-88` trata “sin torneo” como amistoso.

### Finales posibles
- **Gol:** 200 con `{ match, score, reason }` (“Gol del local. Va 1 - 0.”) (`:272-276`, `:384-388`).
- **Cierre:** 200 con `{ closed: true, reason, score }` (`:240-244`, `:352-356`).
- **Cierre repetido:** 200 con `{ already: true, closed: true, ... }` (`:225`, `:309`).
- **Fuera de ventana:** 403 `{ error, locked: true }` (`:254`, `:366`).
- **Sin permiso:** 403 (`:212`, `:294`).
- **Acta ilegal (eliminatoria sin ganador):** 409 con el motivo (`:336`).
- **Sin los dos equipos:** 400 (`:215`, `:297-299`).
- **Cierre antes de que empiece:** 409 (`:108-113`).

### Puntos de falla conocidos
- **La ventana de marcador ≠ ventana de cierre** (`:90-99`): no se toca el marcador días después, pero el organizador siempre puede cerrar.
- **El asiento del vivo puede fallar sin romper el video** (`lib/live-evento.ts:166-175`): se loguea y sigue; por eso la tabla pudo quedar en cero sin que nadie lo note.
- **`live_stream_events` vacía** era un bug real medido: la fila se hacía, la base la rechazaba por el `""` (uuid) y el `catch` se lo tragaba (`lib/live-evento.ts:73-86`).
- **El canal “ocupado por sí mismo”**: un vivo viejo del mismo partido bloqueaba el canal; se saltea el propio partido (`lib/live.ts:349-377`).
- **`postponed`/`cancelled` existen pero nadie los escribe** (`lib/estado-de-partido.ts:32-36`).

---

## 8. Planteles

### Disparador
El dueño del equipo (o, en la base, quien dirige) agrega o saca jugadores; y un equipo se inscribe en un torneo.

### Reglas del plantel por formato
1. `lib/roster.ts:11-15` → `rosterRules`: `5v5` → 5 titulares + 5 suplentes = **10**; `7v7` → 7 + 4 = **11**; `11v11` → 11 + 5 = **16**. `lib/roster.ts:17-19` → `getRosterRule(fieldMode)` (por defecto `7v7`).

### Inscribir un equipo en un torneo
2. `app/api/tournament-teams/route.ts:80-88` → `POST`: exige sesión y `teamId` + (`tournamentId` o `inviteCode`).
3. `app/api/tournament-teams/route.ts:90-102` → valida que el equipo exista y que **sea de quien lo inscribe** (`team.owner_id !== auth.user.id → 403`).
4. `app/api/tournament-teams/route.ts:115-139` → **todos los equipos son Equipo Pro**: busca el entitlement `team_pro`/`team` del equipo y, si no está vigente, responde **402** con `code: "team_pro_required"` y `planCode: "team_pro"` (`:130-139`). Es el momento en que el equipo recibe el valor, y por eso la regla se aplica acá (comentario en `:104-114`).
5. `app/api/tournament-teams/route.ts:141-168` → si viene `inviteCode`: **resuelve la invitación antes de aceptarla** (`resolve_invite_link`, `:150-152`), valida categoría (`:160-161`) y recién entonces llama al RPC `accept_tournament_team_invite` (`:163-166`).
6. `app/api/tournament-teams/route.ts:169-181` → si viene `tournamentId`: valida categoría (`:170-171`) y hace **`upsert` en `tournament_teams` con `status: "approved"`** (`onConflict: "tournament_id,team_id"`, `:173-178`).
7. Control de categoría: `app/api/tournament-teams/route.ts:16-59` → `motivoParaNoInscribir(...)`: usa `compitenEnLaMismaCategoria` (la misma regla que cruza clubes), con la excepción de un año si el torneo la habilitó (`:41-51`); devuelve el motivo del rechazo o `null`.

### Agregar un jugador
8. `components/arena-actions.tsx:1868-1907` → arma el `payload` de la ficha (`display_name`, `alias`, `dorsal`, `position`, foto…) y escribe en **`team_members`**: si es auto-registro hace `upsert` por `(team_id, profile_id)` (`:1904`), si lo carga el club hace `insert` (`:1907`).
9. **Reclamo de ficha ajena:** `components/arena-actions.tsx:1888-1901` → si el club ya había cargado a mano una ficha con el mismo nombre+apodo y sin dueño (`profile_id` nulo), **se reclama** (`update { profile_id }`) en vez de crear una segunda ficha. La comparación es en memoria para no tratar `_`/`%` como comodines de SQL (`:1884-1886`).
10. Capitanía: `components/arena-actions.tsx:1909-1916` → si el jugador nuevo es capitán, degrada al anterior (`update { role: "player" }` donde no sea el nuevo).
11. `components/arena-actions.tsx:1924-1931` → si es auto-registro con `pageInviteCode`, llama al RPC `record_invite_acceptance`. `:1917-1923` → reporta la foto actualizada en `profile_media_updates`.

### Sacar un jugador
12. `components/arena-experience.tsx:3923-3937` → `deleteSelectedTeamPlayer(playerId)`: **guarda `selectedTeam.owner_id === data.user.id`** (a nivel UI solo el dueño del equipo), hace `delete()` en `team_members` por `id` + `team_id` (`:3926-3930`) y tira el error hacia arriba, visible en la fila que lo disparó (`:3931-3934`).
13. La base permite más que la UI: `supabase/migrations/20261009120000_borrar_equipo_y_quitar_jugador.sql:77-83` → política de DELETE de `team_members` = `app_private.puede_dirigir(team_id) or profile_id = auth.uid() or app_private.has_role('admin')`. Es decir, el jugador **puede bajarse solo** y quien dirige también, aunque la pantalla hoy solo lo ofrezca al dueño.
14. `20261009120000:49-51` → sacar a alguien del plantel **no borra a la persona**: `team_members` es la ficha dentro del equipo, no la cuenta.

### Borrar un equipo
15. `components/equipo-borrar-y-editar.tsx:99-121` → la baja es en **dos pasos**: primero se muestra qué se lleva puesto (con **números reales** de esa pantalla, `:54-69`: jugadores, inscripciones, amistosos), y al confirmar hace `DELETE /api/teams` con `{ teamId }` (`:103-107`).
16. `components/equipo-borrar-y-editar.tsx:111-116` → tras borrar usa **`router.refresh()`**, no `window.location.reload()`: en una PWA instalada, la recarga la contesta el service worker con la copia vieja y la pantalla mentía (`:36-46`).
17. Editar identidad: `components/equipo-borrar-y-editar.tsx:71-97` → `PATCH /api/teams` (nombre, sigla, barrio, color) y `router.refresh()`.
18. `supabase/migrations/20261009120000_borrar_equipo_y_quitar_jugador.sql:65-70` → política de DELETE de `teams` = `app_private.owns_team(id) or app_private.has_role('admin')`. **Quien maneja el torneo NO borra el equipo** (tiene la acción reversible: desinscribirlo) y **quien maneja el club tampoco** (puede desvincular la categoría) — el porqué está en `:19-29`.
19. Qué se lleva puesto el borrado: por `on delete cascade` se van `team_members`, `tournament_teams`, `team_staff`, `team_formation_settings`, `invite_links` y los `friendly_matches.home_team_id`; los partidos de torneo **no** se borran (`matches.home_team_id/away_team_id` son `on delete set null`) (`20261009120000:31-36`).

### Desinscribir un equipo de un torneo (estados válidos)
20. `supabase/migrations/20261008200000_desinscribir_un_equipo_y_status_valido.sql:35-49` → agrega el **CHECK de estados válidos** de `tournament_teams`: `status in ('approved','pending','waitlist','rejected','withdrawn')` (`:38-40`) y agrega la **política de DELETE** `"quien inscribe puede desinscribir su equipo"` = `app_private.owns_team(team_id) or app_private.can_manage_tournament(tournament_id)` (`:44-49`).
21. Antes de esta migración: `tournament_teams` **no tenía política de DELETE**, así que la base **ignoraba la orden en silencio** (no da error, no borra) (`20261008200000:6-14`). El nombre del creador del torneo es `organizer_id`, **no** `created_by` (`:19-23`).

### No borrar una inscripción (pérdida de datos)
22. `supabase/migrations/20261009120000_borrar_equipo_y_quitar_jugador.sql:1-7` documenta la regla general del proyecto: una baja que la app intenta y la base ignora **en silencio** parece “el botón no anda”. Faltaba el permiso, no el botón.

### Finales posibles
- **Inscripción OK:** 200 con `{ team, tournament }` (`app/api/tournament-teams/route.ts:192-195`).
- **Sin Equipo Pro:** 402 con `code: "team_pro_required"` (`:130-139`).
- **Categoría distinta:** 400 con el motivo (`:160-161`, `:170-171`).
- **No es el dueño del equipo:** 403 (`:100-102`).
- **Invitación vencida/usada:** 400 “Esa invitacion ya no sirve” (`:155-157`).
- **Borrar equipo:** la política de la base (`20261009120000:65-70`); si no aplica, con RLS **afecta cero filas y no da error** (`components/equipo-borrar-y-editar.tsx:17-19`).
- **Quitar jugador:** política de la base (`20261009120000:77-83`); la UI hoy lo limita al dueño (`arena-experience.tsx:3924`).

### Puntos de falla conocidos
- **La UI es más restrictiva que la base** para quitar un jugador: la política deja al propio jugador y a quien dirige (`20261009120000:77-83`), pero la pantalla exige ser dueño (`arena-experience.tsx:3924`). Un jugador que quiere bajarse solo no ve cómo.
- **El borrado de un equipo es global e irreversible** y arrastra historia de torneos que el organizador no maneja (`20261009120000:19-25`).
- **Desinscripción sin endpoint encontrado:** la política de DELETE de `tournament_teams` existe (`20261008200000:44-49`) pero **no encontré en esta ronda una ruta o llamada del cliente que ejecute ese DELETE** (ver “Flujos que NO pude reconstruir completos”).

---

## Flujos que NO pude reconstruir completos

Los siguientes archivos están en el pedido pero **no los leí completos en esta ronda**, así que no afirmo su comportamiento interno (solo lo que quedó citado arriba cuando aparece):

1. `app/api/my/venues/[venueId]/route.ts` — no leído. No documenté qué escribe ni qué valida.
2. `components/squad-bench-rail.tsx`, `components/player-card-flip.tsx`, `components/player-avatar.tsx` — no leídos. La presentación de la carta/banco no quedó reconstruida.
3. `lib/player-card-data.ts`, `lib/player-media.ts` — no leídos.
4. `components/admin-payments-panel.tsx` — no leído el cuerpo (2.478 líneas aprox.). Sé que lista y revisa solicitudes por el endpoint `app/api/admin/payment-requests/review`, pero no los pasos de su UI.
5. `components/club-invite-team.tsx`, `components/club-invite-accept.tsx`, `components/invitacion-pendiente-aviso.tsx` — no leídos (la última llamada se interrumpió por tiempo). El camino de datos sí quedó documentado por las rutas y migraciones.
6. `components/invitacion/wizard-de-aceptacion.tsx` — leídos solo los primeros ~90 renglones (cabecera y decisiones de diseño). **No** reconstruí sus 4 pasos con archivo:linea (solo la descripción de la cabecera: invitación → pagar Equipo Pro → tu equipo → cierre; fuente: comentario de `:50-90`).
7. `components/payment-plan-forms.tsx` — leído el tramo `:230-330` (submit de transferencia) y `:86-102` (`metodoFijo`, `equipoFijo`). El resto del archivo (~2.371 líneas) no se recorrió paso a paso.
8. Migraciones `2026*_mercadopago_*` de junio — no leídas en detalle (solo referenciadas indirectamente por el código de `lib/mercadopago.ts` y las rutas).
9. `app/api/live/**` distintos de `score` y `overlay` — enumerados pero no leídos uno por uno (`events`, `events/auto-create`, `replay`, `replay-clips`, `puente/whip`, `voz`, `escudo`, `kick/**`, `youtube/**`). La mecánica de `score` y la del asiento del evento sí quedaron documentadas.
10. **Desinscribir un equipo:** la política de DELETE existe (`20261008200000:44-49`) pero **no encontré la ruta/llamada del cliente** que la use. Flujo abierto.

---

## NO VERIFICADO

Todo lo que sigue **NO** se pudo comprobar en esta ronda; se deja listado en vez de rellenarlo con una suposición:

1. **Importes exactos de los planes distintos de `team_pro`.** De `lib/payments.ts:55-106` queda confirmado `team_pro` = 5000 y las referencias del repo ($29.999 Torneo Pro, $0 professor_pro). Los demás números de la tabla no se pudieron re-copiar literalmente al escribir el documento.
2. **Los `paso` de cada pendiente de `lib/ficha-completitud.ts`.** Se citó el rango `:71-130` y la semántica (identidad vs contenido), pero **no** se verificó cada línea individual en la ronda de escritura. El “desajuste de paso” del flujo 1 es una observación derivada de cruzar ese rango con `professors-screen.tsx:292-296`; la línea exacta de cada pendiente no quedó fijada.
3. **La línea exacta de `setStep(pendiente.paso)`** en `components/professors-screen.tsx` (manejador del checklist). Se describió por comportamiento, no por línea.
4. **El esquema de la tabla `invite_links`** (columnas exactas, constraints y `kind` del enum) y el DDL del RPC `resolve_invite_link`/`accept_tournament_team_invite`: se usaron por su contrato desde el código (`lib/invite-preview.ts`, `app/api/tournament-teams/route.ts`) pero **no** leí la migración que los crea (`20260618201900`, según el comentario de `20260925010000:4`).
5. **`applyPostApprovalActions`** y la lista completa de lo que concede cada plan aprobado (más allá de `account_entitlements`): citado por nombre desde `app/api/tournament-teams/route.ts:112`, no leído.
6. **El detalle de `lib/tournament-category.ts:70-76`** (la función exacta que arma el rótulo): sé que `torneo-form.tsx:127` la usa y que su cabecera dice que el rótulo nunca viaja vacío, pero no transcribí su cuerpo.
7. **El número de commit exacto donde se arregló el 400**: se cita el commit `7236547` que dio el pedido y el arreglo **presente** en el código (`torneo-form.tsx:127`); no re-ejecuté `git show` en la ronda de escritura para volver a confirmar el hash.
8. **Los estados exactos de pago** (`pending_review`, `approved`, `rejected`, `cancelled`, `checkout_pending`) y cuál migración agrega `checkout_pending`: inferido de `20260609225533` (crea el enum de planes) y del uso en las rutas; el enum completo de `payment_request_status` no se transcribió.
9. **Contenido de `components/category-fields.tsx`** más allá de su cabecera: se citó que define “los tres pasos que eligen una categoría”, no su implementación.
10. **Rutas de `app/api/live/**` y `app/api/payments/mercadopago/**`** no listadas explícitamente en el pedido: enumeradas parcialmente, no todas leídas.
