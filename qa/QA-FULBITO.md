# QA de Fulbito Arena — qué se cambió, cuándo y cómo se verificó

Registro de control de calidad. Cada cambio entra acá el día que se publica: qué se hizo, por qué, la evidencia, cómo se verifica y cómo se revierte. Los análisis largos (auditorías de base, sincronización, máquina de estados, diseño de las fases P0/P1/P2) viven en el workspace de la sesión del 11/10/2026.

## Protocolo

1. Una cosa por vez (o un grupo chico y coherente).
2. `npm run typecheck` sin errores.
3. `npm run test:security` en verde (al 13/10/2026: **1397**).
4. Si toca la base: migración idempotente y con su reversión.
5. Publicar y **verificar contra producción**, no contra el panel: `https://fulbitoarena.com.ar/api/version` (devuelve el commit desplegado, con `no-store`), `https://fulbitoarena.com.ar/sw.js` (`CACHE_NAME`), y la pantalla real.
6. Anotar acá. Si algo no se pudo verificar en el dispositivo, se dice: no se declara verificado lo que no se probó.

---

## 13/10/2026 · Si hay un pago en curso, la pantalla es del pago · `ac79605`

- **El defecto, mandado en captura por el dueño**: en la pestaña Equipo se veían **dos verdades opuestas a la vez** — arriba "PAGO PENDIENTE / Tenés un pago pendiente de Equipo Pro", y abajo el paso 1 del alta con "¿Cómo se llama tu equipo?", el campo NOMBRE DEL EQUIPO y "Seguir". Su frase: *"no debería aparecer la parte de creación del equipo si hay un pago en curso"*.
- **El cambio**: mientras el pago siga vivo, el asistente **no dibuja nada del alta** (early return en `alta-equipo-pasos.tsx:506`, antes de montar los pasos). Devuelve **solo** el bloque del pago pendiente con sus dos salidas y su confirmación: sin cabecera "Paso N de 4", sin campos, sin pie con "Seguir".
- **Dónde se resolvió y por qué**: en el asistente, no en el padre. El aviso —continuar, cancelar y su confirmación— ya vive en ese archivo y usa ese estado; el padre no tendría que duplicarlo ni decidir cuál de las dos pantallas montar. Al cancelar, `pagoResuelto` apaga el aviso y el asistente vuelve solo.
- **Verificado en el teléfono del dueño** (ADB inalámbrico + inspección del navegador por CDP): reproducido el estado de la captura y comprobado el después — el DOM tiene **0** elementos `.alta-equipo-pasos__paso` y **0** botones "Seguir" mientras el pago está pendiente, y **solo** el bloque `__pendiente`. Captura del después en `telefono/despues-del-fix.png`.
- **Mitad de servidor de la transferencia** (en el mismo commit): `materializeDraftTarget` (`lib/payment-fulfillment.ts:217-249`) dejó de estar atada al proveedor —la guarda pasó de `provider !== "mercadopago"` a `!== "mercadopago" && !draft`—, así que **la aprobación manual también materializa el equipo del borrador**, en la misma aprobación, con el patrón idempotente de Mercado Pago y bajo `claimFulfillment`. El camino de Mercado Pago no cambió y los pagos manuales viejos **sin** borrador salen por el return temprano de siempre, sin tocar filas.
- **Pruebas**: **1430/1430**, `tsc --noEmit` limpio.
- **Pendiente reportado (la mitad de cliente de la transferencia)**: `pagarConTransferencia` **sigue** llamando a `crearEquipo()`. Se detuvo a propósito, con motivo: el formulario de transferencia **exige un `targetId` real** —el evento `fulbito:open-payment-plan` solo fija `equipoFijo` si lo hay (`payment-plan-forms.tsx:2396`)— y su rama manual, sin equipo, **crea el equipo en el navegador** (`:311-337`), o sea reintroduce el mismo defecto y hasta los campos que el asistente quitó. Hacerlo bien exige rework de `TeamProForm` (modo borrador sin `targetId`) y aflojar un invariante que fija `tests/security/wizard-aceptacion.test.mjs:523`.
- **Reversión**: `git revert ac79605`.

---

## 13/10/2026 · "Categoría libre" deja de ser una ausencia invisible · `bad3da6`

- **Lo primero era entender**: "categoría libre" **ya funcionaba por debajo**. El trigger `app_private.validar_categoria_de_la_copa()` (`20260929200000:141-144`) hace `return new` cuando la copa no tiene banda: una copa sin banda no rechaza a nadie, y una con banda rechaza al equipo sin banda (`:152-155`). No faltaba capacidad, **faltaba rótulo**: era la ausencia de categoría, sin nombre elegible.
- **El cambio** (`components/torneo-form.tsx`): el alta institucional ofrece un selector explícito —"Categoria libre" (por **defecto**) o "Categoria por edad (elegir del catalogo)"— y **una sola fuente** decide lo que se manda: en modo libre viaja `CATEGORIA_VACIA`, con las dos bandas en `null`, que es lo que el trigger ya acepta. El camino de una categoría real (la federación, que la precarga) sigue mandando su banda y su `allowOneYearException`. Texto visible: *"Categoria libre: puede jugar cualquier equipo, tenga o no categoria. La copa se crea sin banda de anos, asi que la inscripcion no rechaza a nadie por su edad."*
- **No se tocó el alta de la app** (`payment-plan-forms.tsx`), a propósito: esos torneos ya nacen libres y agregar el control obliga a tocar a la vez el asistente de 4 pasos y el cobro; y si la categoría es de la persona o solo del club/federación es una **decisión del dueño** que el relevamiento dejó abierta (`categorias.md` §f.6). Queda fijado en la prueba para que no se pierda.
- **No se tocó el trigger ni la base**: no hacían falta.
- **Pruebas**: `tests/security/categoria-libre.test.mjs` (7 casos), **1430/1430**, `tsc --noEmit` limpio.
- **Reversión**: `git revert bad3da6`.

---

## 13/10/2026 · Verificación en vivo de los clubes (base) — sin residuo

- **La política RLS nueva se probó de verdad**, no se supuso. Con el Chrome del dueño, en el editor SQL de Supabase, dentro de **una transacción revertida**: `set local role authenticated` + `request.jwt.claims` con el `owner_id` del *Club Atlético Villa Cornú*, y un `insert` de un torneo con `commercial_origin='club_included'` y `commercial_status='active'`. Resultado: **el INSERT pasó** (`en_tx = 1` leído dentro de la misma transacción; sin `new row violates row-level security policy`) y el `rollback` lo borró.
- **Residuo: 0 filas** con nombre `PRUEBA RLS club` (verificado después de cada intento).
- **Dato del esquema que hacía falta**: la columna que enlaza el club es **`organization_id`** → `professors.id`; las únicas columnas `NOT NULL` sin default en `tournaments` son `name` y `slug`.
- **Los dos pagos de prueba** (`184b84ca…` y `50279ab6…`, creados al verificar el pago en el teléfono) quedaron **`cancelled`** — se confirmó en la base, sin escritura: ya estaban cancelados por el botón de la app. **Ningún equipo "PRUEBA ADB" se creó** (cero llamadas a `POST /api/teams`).
- **Lo único que sigue sin verificarse en vivo**: crear un torneo de club **desde la interfaz**. La política y el camino del código están probados; falta el recorrido con el dedo.

---

## 13/10/2026 · El equipo Pro ya no se crea si el pago no se completa

- **Commit**: `3c9e49f` (en producción) — `components/equipo/alta-de-equipo-pasos.tsx` (+392/−98), `components/arena-experience.tsx`, `app/globals.css` (+21), `tests/security/alta-equipo-cuatro-pasos.test.mjs`.
- **El defecto**: el asistente creaba el equipo con `POST /api/teams` al elegir Equipo Pro, **antes** de arrancar el cobro. Quien abría Mercado Pago y no pagaba volvía y **el equipo ya existía** — sin Equipo Pro, sin imágenes, pero existía. Un equipo gratis nacido de un pago que nunca ocurrió.
- **No hizo falta migración ni mecanismo nuevo**: el servidor **ya sabía** hacerlo. `fulfillApprovedPayment` → `materializeDraftTarget` (`lib/payment-fulfillment.ts:217-271`) **inserta el equipo desde el borrador** cuando el pago se aprueba y después cuelga el derecho en `account_entitlements` (`:639-660`); el borrador lo preserva el servidor (`lib/payments.ts:276-314`). Era el mismo camino que el formulario ya usaba: el asistente no lo estaba usando.
- **El cambio**: el camino de Equipo Pro ya no crea el equipo antes de pagar. El checkout arranca con `targetId: null` y el equipo viaja en `fulfillmentDraft` (nombre, sigla, barrio, copa). Si no se paga, no queda ningún equipo creado.
- **Y al volver sin pagar se ofrece terminarlo**: se reusan `pagoPendienteEquipoPro` y `CheckoutPendingReset` —"continuar con el pago" / "cancelar el pago"—, con el resumen del pago pendiente en el paso 3 (`.alta-equipo-pasos__pendiente`).
- **Pendiente conocido, dicho en el código**: el camino de **Transferencia** sí sigue creando el equipo al tocar el botón, y no es una decisión de producto: `materializeDraftTarget` no materializa borradores para proveedores que no son Mercado Pago (`lib/payment-fulfillment.ts:219`), y la transferencia la aprueba el admin a mano, así que el derecho necesita un `target_id` que exista.
- **Verificado**: `tsc --noEmit` limpio, **1419/1419** (23 casos en la prueba del asistente, incluido uno que fija que el camino de Equipo Pro **no** llama a `POST /api/teams` antes del pago). En producción: `/api/version` → `3c9e49f`, `/app` → 200, `sw.js` v38, y el CSS servido trae `.alta-equipo-pasos__pendiente`.
- **Reversión**: `git revert 3c9e49f`.

---

## 13/10/2026 · Los clubes crean torneos gratis — `a49d844`, **COMMITEADO LOCAL, SIN SUBIR**

> ⚠️ **Este cambio NO está en producción y no debe subirse hasta que se apliquen los DOS SQL en Supabase.** Al revés, crear un torneo de club rompe en producción.

- **Commit**: `a49d844` (local; `origin/main` no lo tiene) — `app/api/tournaments/route.ts`, `lib/types.ts`, `lib/tournament-bonus.ts`, `package.json`, `tests/security/club-crea-torneos-gratis.test.mjs` (11 pruebas), y dos migraciones nuevas.
- **La regla del dueño**: *"los clubes sí pueden crear torneos gratis"*. Hoy **no era así**: el torneo de un club nacía `paid_tournament_pro` y quedaba en `commercial_status='pending_payment'` salvo que el club pagara **Professor Pro** (`app/api/tournaments/route.ts:228-250`), y su panel lo mostraba como "Pago pendiente" (`components/club-tournaments.tsx:118`). El club no paga: el ingreso viene del **equipo**.
- **El cambio**: origen comercial propio `club_included`, estado `active`, `includedByClub` en la respuesta. Tipos de ficha que cuentan como club: los que el repo **ya** agrupa como institución —`institucion`, `escuela`, `club`— (`TIPOS_CON_EQUIPOS`, `app_private.es_mi_club`). Los caminos de cancha, Professor Pro, admin y torneo de una persona quedan **idénticos**.
- **Por qué no se reusó `admin_grant`**: nombra un otorgamiento de la administración y su camino está reservado a eso (`esAdministradorPrincipal` + rol `admin` en RLS). Usarlo ensancharía un camino que había que dejar intacto y volvería indistinguible un torneo de club de uno bonificado a mano.
- **La migración que NO era obvia**: además del valor del enum, hace falta una **política RLS de INSERT**. Ninguna de las existentes deja a un dueño de club **no admin** crear un torneo `active` sin pagar. Con el código correcto y sin esa política, **el INSERT lo rechaza la base en silencio**. Se encontró leyendo las políticas reales.
- **SQL a aplicar en Supabase, en este orden** (`000000` antes que `000001`, porque un valor de enum nuevo no se puede usar en la misma transacción que lo crea):
  ```sql
  alter type public.tournament_commercial_origin add value if not exists 'club_included';
  ```
  ```sql
  drop policy if exists "club owners can create club tournaments" on public.tournaments;
  create policy "club owners can create club tournaments"
  on public.tournaments for insert
  to authenticated
  with check (
    organizer_id = (select auth.uid())
    and organization_id is not null
    and commercial_origin = 'club_included'
    and commercial_status = 'active'
    and (select app_private.es_mi_club(organization_id))
  );
  ```
- **Reversión**: la política se revierte con `drop policy`. Un valor de enum de Postgres **no se puede quitar**: la reversión barata es que el código deje de emitirlo (documentado en el encabezado de la migración).
- **Pruebas**: 1416/1416 de seguridad (11 nuevas) y 258/258 de lógica, medidos **antes** de separar este commit.

---

## 13/10/2026 · El paso 3 del alta de equipo vuelve a tener botón

- **Commit**: `2a490dc` — `components/equipo/alta-de-equipo-pasos.tsx` (reescrito el paso 3 y el pie), `app/globals.css` (+34), `tests/security/alta-equipo-cuatro-pasos.test.mjs`, `tests/security/partidos-abre-solo-lo-elegido.test.mjs`.
- **El defecto, reportado por el dueño con el teléfono en la mano**: *"no veo botón en el paso 3, no funciona el paso 3"*. Y Mercado Pago **está habilitado en producción**, así que el paso estaba muerto **para todas las cuentas**.
- **La causa**: el asistente emitía `fulbito:open-payment-plan` **sin `metodo`**, y el receptor setea `equipoFijo` con el equipo resuelto — que es **justamente lo que esconde el selector de método** (`payment-plan-forms.tsx:453`). Sin selector, `paymentMethod` queda vacío: no hay botón de enviar (`:482-489`) y el checkout automático no dispara (`:216-223`, exige `mercadopago_checkout`). La cadena quedaba cerrada por los dos lados.
- **El arreglo**: el paso 3 dibuja **sus dos botones**, igual que el asistente de invitación (que el dueño señaló como el que funcionaba mejor).
  - **Mercado Pago**: llamada **directa** a `iniciarCheckoutEquipoPro` — crea la preferencia, recuerda el checkout y redirige —, sin montar la consola y sin depender del formulario. Mientras arranca, una línea y el doble toque bloqueado. El botón solo se dibuja si el pago está disponible: **nunca un botón muerto**.
  - **Transferencia**: monta la consola con el equipo fijo **y con el método** (`metodo: "transferencia"`), que es el dato que faltaba y el que hace aparecer el botón de enviar.
- **Se va el camino "gratis"**: el dueño corrigió el modelo — el club es la institución y es gratis, **el equipo paga Equipo Pro**, que es el ingreso. "Tu club, gratis" y "Seguir gratis" presentaban un plan gratuito como elección, y eso no existe. Sin precio confirmado, la salida es honesta: el equipo quedó creado **sin Equipo Pro y no puede competir hasta activarlo** (la inscripción devuelve `402 team_pro_required`).
- **Se dice "equipo", no "club"**: el asistente crea un `team`, no un club. Se renombraron los 14 textos visibles.
- **Un defecto que estaba esperando y se apagó**: al montar la consola para Transferencia volvía a verse **arriba el precio que el paso 2 ya había dicho**. El CSS que oculta el encabezado y la tarjeta del plan estaba atado a `.invitacion-wizard__pago`, y la raíz del alta no es esa clase: el asistente lo esquivaba **por clase, no por decisión**. Se amplió la regla al contenedor nuevo y se le dio el aire y el `scroll-margin-top` del `scrollIntoView`.
- **Una prueba existente se repunta sin debilitarla**: el rótulo informativo que vivía en el estado vacío ahora es `titulo: "Tu equipo"`, porque el asistente crea un equipo.
- **Pruebas**: **1405/1405**, `tsc --noEmit` limpio.
- **Verificación en producción**: `/api/version` → `2a490dc`; `/app` → 200; `sw.js` → v38. Y el CSS servido trae `.alta-equipo-pasos__pago .payment-console__head` **y** `.payment-plan-card__summary`, **sin perder** `.invitacion-wizard__pago .payment-console__head`.
- **No verificado**: el paso 3 en un teléfono real (el dueño no tiene ADB conectado; no tengo acceso a su dispositivo).
- **Reversión**: `git revert 2a490dc`.

---

## 13/10/2026 · La pestaña Equipo: crear el club es un asistente de cuatro pasos

- **Commit**: `4ea9e23` — nuevo `components/equipo/alta-de-equipo-pasos.tsx` (613 líneas), `components/arena-experience.tsx` (montaje: `<AltaDeEquipoPasos … />` en `renderSquad`, −15/+8), `app/globals.css` (+370: las 21 clases `alta-equipo-pasos__*`), `tests/security/alta-equipo-cuatro-pasos.test.mjs` (17 pruebas), `tests/security/partidos-abre-solo-lo-elegido.test.mjs` (una aserción repuntada), `package.json`.
- **El pedido**: textual del dueño — "la pantalla equipo para crearlo debe ser en 4 pasos como cuando el usuario acepta la invitacion".
- **Los cuatro defectos que se sacan** (medidos en la revisión previa): (1) el título, **dos veces** — "Crea tu equipo" en la cabecera y "No hay equipo propio" en el estado vacío; (2) el precio, **dos veces** — en la tarjeta del plan y otra vez arriba del selector de método, que con el tachado y la promo eran **tres números** en un teléfono; (3) **dos formularios** pidiendo lo mismo — Nombre/Sigla/Barrio en el alta gratis y otra vez adentro de la tarjeta Pro, así que quien elegía Pro escribía todo de nuevo; (4) **dos entradas distintas** que creaban un equipo, sin un solo lugar que fuera la verdad.
- **El cambio**: cuatro pasos con **un solo camino que crea el club** (`POST /api/teams`, la ruta de siempre). 1) *Tu club*: los campos se piden una vez. 2) *Tu equipo*: qué es gratis y qué suma Pro, con el precio **una sola vez**, siempre leído del plan. 3) *Equipo Pro*: el cobro que **ya existe**, montado con `soloElAlta` y con el equipo ya resuelto (`targetId` por el evento `fulbito:open-payment-plan`), así que **no vuelve a preguntar** nombre, sigla ni barrio; o la confirmación sin costo. 4) *Listo*: lo que quedó activo y el paso siguiente.
- **El molde, no una invención**: el del asistente de invitación —"Paso N de 4" con barra, los cuatro pasos **siempre montados** y ocultos con `hidden`, **un solo botón principal** por pantalla, el atrás del teléfono retrocediendo un paso, y **nunca un botón gris** (si no se puede seguir, el motivo se escribe al lado).
- **La regla de CSS que impide el defecto de raíz**: `.alta-equipo-pasos__paso[hidden] { display: none }`. Sin ella el `display: grid` del contenedor **le gana al `hidden` del markup** y los cuatro pasos se dibujan apilados —con el precio y los dos formularios a la vez—, que es exactamente la pantalla larga que este trabajo viene a sacar. Va sin `!important`, igual que el mismo arreglo de `.invitacion-wizard__paso[hidden]`.
- **Un hueco propio que se cerró**: si el precio no se pudo leer de la base (`planEquipoPro` en `null`), quien elegía Equipo Pro creaba el club y aterrizaba en el paso de pago **sin ningún botón y sin salida** (ese paso monta el cobro solo si el plan existe, y volver un paso no ayudaba porque el paso 2 ya estaba decidido). Ahora ofrece **seguir sin costo**, y corrige el **camino** —no solo el paso— para que el cierre no diga "tu pago quedó en camino" de un pago que nunca se inició.
- **Una prueba existente se cae, y se repunta sin debilitarla**: "la pantalla se llama de una sola manera" exigía `eyebrow="Tu club"` sobre el título que se duplicaba. Ese par se fue con el estado vacío, pero lo que la prueba protege es **el rótulo, no su dirección**: ahora se lo busca donde vive hoy (el paso 1 del asistente), se sigue exigiendo que el rótulo sea opcional, y se agregó que la pantalla **con** equipo conserve su encabezado informativo.
- **Higiene de diff**: una escritura había convertido `arena-experience.tsx` entero a **CRLF** (el repo usa LF), así que el cambio real —8 líneas— se veía como **10.945**. Se normalizó a LF antes de commitear; quedó en 23 líneas (±).
- **Pruebas**: **1397/1397** (17 nuevas), `tsc --noEmit` limpio.
- **No verificado**: la prueba funcional en un teléfono real de los cuatro pasos completos, y el regreso desde Mercado Pago dentro de este asistente. Necesita dispositivo con sesión.
- **Reversión**: `git revert 4ea9e23`.

> ### ⚠️ CORRECCIÓN DEL 13/10/2026 (mismo día, posterior) — este asistente parte de un modelo equivocado
>
> El dueño corrigió el modelo del negocio y tenía razón. Lo que cambia respecto de lo de arriba:
>
> 1. **"Club" no es un equipo.** El club es la **institución** (`professors` con `kind='institucion'`), tiene **muchos** equipos (`teams.organization_id`), uno por categoría. El asistente de arriba crea un `team` y lo llama "club" en 14 textos. Ver `components/club-panel.tsx:10-13` y `supabase/migrations/20260929150000:51-62`.
> 2. **"Gratis" no es una elección de plan.** El club es gratis; **el equipo paga para competir**: sin Equipo Pro vigente la inscripción devuelve **HTTP 402** (`app/api/tournament-teams/route.ts:107-137`: *"TODOS LOS EQUIPOS SON EQUIPO PRO"*). Presentar "Tu club, gratis / Seguir gratis" como alternativa contradice el ingreso del negocio.
> 3. **El paso 3 está MUERTO, no "sin verificar".** El asistente emite `fulbito:open-payment-plan` **sin `metodo`** (`alta-de-equipo-pasos.tsx:267`) y `equipoFijo` es justo lo que **esconde** el selector de método (`payment-plan-forms.tsx:453`); sin método no hay botón de enviar (`:482-489`) ni checkout automático (`:216-223`). Pantalla sin ninguna acción para las cuentas que pueden usar Mercado Pago. El flujo de invitación no tiene este defecto porque dibuja sus **dos** botones y va **directo** a `iniciarCheckoutEquipoPro` (`wizard-de-aceptacion.tsx:1578-1584`, `arena-experience.tsx:5054-5065`).
> 4. **Se perdió el selector de club y categoría.** La pantalla anterior sí lo tenía (`TeamCategoryPicker`, `components/arena-actions.tsx:1984`, primer paso "¿De qué club es?"). Este asistente crea equipos **huérfanos, sin categoría**: es una regresión.
>
> **Estado**: el asistente queda **en revisión**. El informe completo —modelo de cinco capas, quién paga y dónde está la puerta, deuda de vocabulario y plan de corrección por fases— está en `ARQUITECTURA-FULBITO.md` (workspace de la sesión del 13/10/2026). **No se toca ningún camino de dinero hasta que el dueño decida** si los clubes crean torneos gratis (hoy el código los marca `pending_payment` salvo Professor Pro: `app/api/tournaments/route.ts:228-250`) y si un equipo puede existir sin pagar.

---

## 11/10/2026 · P1.4 — El torneo se mantiene al día dentro de la app (tiempo real)

- **Commit**: `2f3357b` — nuevo `components/torneo/app-torneo-live.tsx` (182 líneas), `components/arena-experience.tsx` (import + montaje: `<AppTorneoLive torneoId={data.activeTournament?.id ?? null} />`), `tests/security/tiempo-real-en-la-app.test.mjs` (8 pruebas), `package.json`.
- **El defecto**: el **portal público** ya se actualizaba solo (`components/torneo/torneo-live.tsx`, canal de Realtime + intervalo, montado en `app/t/[slug]/page.tsx`), pero **la app no**: el fixture y las posiciones quedaban congelados hasta navegar o recargar, así que dos personas mirando la misma copa podían ver números distintos.
- **El cambio**: un componente *headless* (no dibuja nada) que escucha los cambios de `matches` **del torneo a la vista** y vuelve a pedir los datos con **`router.refresh()`**, agrupando ráfagas (1,2 s) y con un **piso de 4 s** entre pedidos, más un respaldo por intervalo con la pestaña visible.
- **Cómo se verificó que no rompe nada**:
  - **Nunca recarga la pantalla**: comprobado que el archivo no contiene `location.reload` ni `window.location` (solo `router.refresh()`, 4 usos) → la actualización es de datos, no de pantalla.
  - **No interrumpe ningún flujo**: 10 indicadores de guarda —pago (`.payment-console`), carga de resultado (`.live-score-control`), vivo (`.enviar.is-vivo`), invitación (`.invitacion-wizard`) y sorteo al aire (`.draw-broadcast`)—, los mismos que usa la guarda del service worker.
  - **Ciclo de vida**: sin torneo a la vista no abre ningún canal; lo cierra al desmontar o al cambiar de torneo (2 llamadas de limpieza).
  - **No hizo falta migración**: `matches` **ya estaba publicada** para Realtime desde `20260926160000_partidos_en_vivo.sql:36`. Anotado: `replica identity` sigue en `DEFAULT`, así que un **borrado** de partido no emitiría bajo el filtro (los INSERT/UPDATE de goles y resultados sí); no era requisito de este cambio.
- **Pruebas**: **1383/1383** (ocho nuevas), typecheck limpio.
- **Verificación en producción**: `/api/version` → `2f3357b`; `/app` → 200. El push **volvió a no generar deployment**: se disparó el **Deploy Hook** (HTTP 201) y el build salió. Tercera vez en la sesión.
- **No verificado**: el comportamiento en vivo con dos dispositivos mirando la misma copa (necesita campo).
- **Reversión**: `git revert 2f3357b` (el montaje es una línea; sin él, el componente queda sin usar).

---

## 11/10/2026 · P1.3 — Una sola verdad para la tabla de posiciones (y una corrección al diagnóstico)

- **Commit**: `411fd5b` — `lib/demo.ts` (−45/+19), `tests/security/standings-fuente-unica.test.mjs`, `package.json`.
- **La corrección primero**: la auditoría decía "la tabla de posiciones se calcula en cuatro lugares". Al revisarlo sitio por sitio, **dos de esos sitios no son la tabla**:
  - `components/admin-tournaments-panel.tsx` calcula un **ranking** (`rating` 50 + puntos×4 + ganados×5 + goles + dg×2 − perdidos×2 + bonus de campeón).
  - `components/arena-experience.tsx` calcula un **rating** de escala 42–94 que **mezcla amistosos con peso 0.65**.
  **No se tocaron**: unificarlos habría cambiado lo que ve el organizador, y esa decisión es del dueño.
- **Lo que sí era una copia**: `lib/demo.ts` tenía su propio acumulador. Coincidía con el motor canónico (`lib/standings.ts`) en el núcleo —3/1 puntos, mismos filtros de partido final, mismos acumuladores— y solo difería en los desempates (aplicaba únicamente puntos y diferencia de gol). Ahora **delega en el motor** con los desempates declarados explícitamente (`points`, `goalDiff`), y se comprobó **con los datos reales del demo** que los números en pantalla son **idénticos**.
- **Ya estaba bien**: el portal público, `lib/fixtures.ts` y `lib/tournament-structure.ts` ya delegaban en el motor único. La tabla de posiciones **ya tenía una sola verdad**; lo que sobraba era una copia en los datos de ejemplo.
- **Pruebas**: **1375/1375** (cinco nuevas: que el demo delegue en el motor y que no quede ningún acumulador duplicado). Typecheck limpio.
- **Verificación en producción**: `/api/version` → `411fd5b`; `/app` → 200. **El push volvió a no generar deployment** y hubo que disparar el **Deploy Hook** (segunda vez en la sesión).
- **Reversión**: `git revert 411fd5b`.

---

## 11/10/2026 · P1.1 + P1.2 — Dos huecos de la máquina de estados del torneo

- **Commits**: `0eca295` (las dos correcciones + su prueba). Archivos: `app/api/tournaments/[tournamentId]/route.ts`, `app/api/live/score/route.ts`, `tests/security/cierre-y-archivado.test.mjs`, `package.json`.
- **P1.1 — Des-archivar rompía con 500.** La ruta escribía `status: "published"`, y `published` **no existe** en el enum `tournament_status` (`draft`, `registration`, `active`, `completed`, `archived`; `init_fulbito_arena_schema.sql`). La base rechazaba el valor, la respuesta era un 500 y el torneo quedaba archivado para siempre, sin forma de sacarlo desde la app. Ahora vuelve a **`active`**. Nota para el futuro: si se quisiera devolverlo al estado exacto que tenía, hace falta guardarlo en una columna; hoy la tabla no lo guarda.
- **P1.2 — El cierre desde el vivo no pasaba por la regla del acta.** Era el **único** camino que escribía `status: "final"` sin llamar a `sePuedeCerrarElActa` (`lib/fixtures.ts:320`), que es la regla que el panel ya aplica (`app/api/admin/match-results/review/route.ts:94-103`). El agujero: en una eliminatoria se podía cerrar desde el vivo un partido **empatado** —o con penales también empatados, o con penales en un partido definido en los 90— y quedaba `final` **sin ganador**: el cuadro se trababa en silencio. Ahora se arma el acta con el marcador que se va a escribir y los penales guardados, y si la regla la rechaza devuelve **409 con el mismo motivo que ve el organizador**. La consulta del partido ahora trae `phase` y los penales (sin eso la regla no se podía evaluar).
- **Pruebas**: **1370/1370** (cinco nuevas). Typecheck limpio.
- **INCIDENTE DE DESPLIEGUE, y cómo se resolvió**: el push de `0eca295` **no generó ningún deployment**. Se verificó que el remoto del clon es el repo que Vercel observa (`Paulomillanez1983/fulbito-pwa`, conectado) y que el commit **sí** está en `origin/main` (`git ls-remote`). O sea: la integración de Git no disparó el build. Se resolvió con el **Deploy Hook** del proyecto (`desbloqueo-produccion`, rama `main`): un `POST` a su URL creó el job (`PENDING`) y el build salió. **Para la próxima: si un push no genera deployment, este es el camino** (y verificar siempre con `/api/version`, que es lo que detectó el problema).
- **Verificación en producción (después del build)**: `/api/version` → **`{"version":"0eca295"}`**; `/app` → 200; `PATCH /api/tournaments/no-existe` sin sesión → **401** (la ruta vive y no explota); `sw.js` → `CACHE_NAME = "fulbito-arena-v38"` con `max-age=0, must-revalidate`; `/assets` → `max-age=300`; el HTML de `/app` sigue con los recursos `?dpl=`.
- **No verificado**: el comportamiento funcional fino (des-archivar un torneo real y cerrar una eliminatoria empatada desde el vivo) requiere datos y sesión; queda para la prueba en el teléfono.
- **Reversión**: `git revert 0eca295`.

---

## 11/10/2026 · W1 + W2 — Que la actualización llegue a todos (los dos huecos que faltaban)

- **Commit**: `b2a2002` — `next.config.mjs`, `vercel.json`, `tests/security/actualizacion-siempre.test.mjs`, `package.json`.
- **Lo que ya estaba** (y sigue igual): el service worker pide la versión al abrir y al volver al frente, el HTML declara su propia versión, el servidor la publica en `/api/version` con `no-store`, y el cartel insiste sin recargar en medio de un pago ni de un vivo.
- **W2 — identidad de despliegue** (`next.config.mjs`): `deploymentId` con `VERCEL_DEPLOYMENT_ID` (respaldo: el commit; y `"local"` para que Next nunca reciba un valor vacío). Sin esto, un cliente con la versión anterior guardada **no tenía cómo darse cuenta** de que ya no era la publicada: seguía pidiendo sus recursos —que existen, porque Vercel conserva los despliegues viejos— y seguía navegando con el código viejo hasta que alguien recargara a mano. Con esto Next agrega `?dpl=<id>` a las direcciones de los recursos y **fuerza una recarga completa** cuando el cliente no coincide con el servidor (documentación oficial de Next, opción `deploymentId`).
- **W1 — caché de `/assets/*`** (`vercel.json`): de **siete días** (`max-age=604800`) a **cinco minutos** (`max-age=300, stale-while-revalidate=86400`). Eran logos, íconos y placas que el service worker además tomaba primero de lo guardado: un cambio podía tardar una semana en llegar. `/sw.js` queda igual (`max-age=0, must-revalidate`), que es lo que hace arrancar la cadena.
- **Verificado en producción después del build**:
  - `/api/version` → **`b2a2002`** (el build subió bien con la identidad puesta).
  - El HTML de `/app` trae **37 recursos con `?dpl=`** y **un único identificador** para todos → la identidad de despliegue está activa.
  - `/assets/icon.svg` → `cache-control: public, max-age=300, stale-while-revalidate=86400` (antes 604800).
  - `/sw.js` → sigue `max-age=0, must-revalidate` y `CACHE_NAME = "fulbito-arena-v38"`.
- **Pruebas**: **1364/1364** (cuatro nuevas).
- **Reversión**: quitar la línea `deploymentId` de `next.config.mjs` y devolver el valor de `/assets/(.*)` a `public, max-age=604800, stale-while-revalidate=86400`; o `git revert b2a2002`.
- **Sigue pendiente (W4)**: cuando las dos vías del cartel fallan, ofrecer una salida de fondo —limpiar cachés y volver a pedir el service worker— en vez de reintentar la misma recarga.

---

## 11/10/2026 · P0.5b — Actas y cuerpo técnico acotados a lo que administro (cierra P0)

- **Commit**: `908d206` — `supabase/migrations/20261012040000_actas_y_staff_acotados_a_lo_que_administro.sql`, `tests/security/actas-y-staff-acotados.test.mjs`, `package.json`.
- **El defecto que quedaba**: P0.5 había sacado la lectura anónima, pero para el rol autenticado seguía `using (true)`: con una cuenta cualquiera se podía leer el cuerpo técnico de **cualquier** equipo (con el `profile_id` de cada persona) y las actas de **cualquier** partido, con su campo `note`.
- **Los términos salen del mapa de lecturas** (`informe-p05b-dependencias.md`), no de una suposición:
  - `team_staff` → `app_private.puede_dirigir(team_id)`. Las 3 apariciones son el panel del club (`app/club/page.tsx:196`) y el alta (`app/api/clubes/cuerpo-tecnico/route.ts:79,102`, que corre con `Return=minimal` y no relee). **No alcanza con `owns_team`**: el panel del club muestra equipos cuyo `owner_id` es otro y se quedaba sin cuerpo técnico.
  - `match_result_submissions` → `has_role('admin') or can_manage_match(match_id)`. Se lee desde el panel (`app/admin/page.tsx:150`) y desde la revisión de resultados (`review/route.ts:33,130`), que necesita el acta del partido que administra aunque no sea "suya".
  - `result_confirmations` → `profile_id = auth.uid() or owns_team(team_id) or can_manage_match(match_id)`. **Tabla dormida**: 0 lecturas y 0 escrituras en el código; se acota igual para que el día que se use la regla ya esté puesta.
- **Sin ayudantes nuevos ni `grant` nuevos**: los tres ya estaban habilitados para `authenticated`, así que el rol anónimo no evalúa nada (la lección de P0.3). Tres `alter policy` atómicos, sin eliminar políticas.
- **Verificado en la base**: `pg_policy` → las tres políticas objetivo quedaron `{authenticated}` con las condiciones nuevas; con `set local role anon`: **cuerpo técnico 0, actas 0, confirmaciones 0, sin error**.
- **Verificado en pantallas con sesión**: `/admin` carga y muestra datos reales (3 clubes con Equipo Pro, $14.999 de ingresos, operaciones como "Equipo Pro - VILLA ALLENDE $17.999" y "Torneo barrial - Septiembre Cup", y usuarios reales en la auditoría legal). `/club` carga sin error, con su estado vacío legítimo.
- **Pruebas**: **1361/1361**.
- **Reversión**: `alter policy "team staff is public" on public.team_staff to authenticated using (true); alter policy "public can read result submissions" on public.match_result_submissions to authenticated using (true); alter policy "public can read confirmations" on public.result_confirmations to authenticated using (true);` y `git revert 908d206`.
- **Anotado para el futuro**: un DT que no sea dueño del equipo ni del club no ve su propia ficha en `team_staff` (hoy ninguna pantalla la lee); si hiciera falta, el término a agregar es `profile_id = (select auth.uid())`.
- **No verificado**: el panel de club mostrando el cuerpo técnico de categorías de otros dueños (la cuenta usada no tiene club, así que esa línea no se dibuja).

---

## 11/10/2026 · P0.2b — `profiles` se acota a lo propio (cierra la enumeración)

- **Commit**: `ae9143d` — `supabase/migrations/20261012030000_profiles_se_acotan_a_lo_propio.sql`, `tests/security/profiles-se-acotan-a-lo-propio.test.mjs`, `package.json`.
- **El defecto que quedaba**: P0.2 había sacado la lectura **anónima**, pero la política seguía con `using (true)` para el rol autenticado: con una cuenta cualquiera todavía se podía **enumerar la tabla entera** de personas (nombre, avatar, bio, barrio, posición favorita y el `id`).
- **Cómo se decidió la condición, sin adivinar**: se mapearon las **12 lecturas** de `profiles` con `archivo:línea` (`informe-p02b-dependencias.md`). **10 son del panel de administración** (las cubre `has_role('admin')`), **1 corre con `service_role`** (no pasa por RLS) y **1 es el panel del club** (`app/club/page.tsx:179`, la línea "Responsable de la ficha: …"), la única no administrativa que necesita leer a otra persona.
- **El cambio**: la condición es **yo, el panel, o la gente de mi club**. Para el tercer término se creó el ayudante `app_private.persona_de_mi_club(persona)` —`security definer`, `stable`, `search_path` fijo— que responde si esa persona es el responsable (`owner_id`) de algún equipo que cuelga de un club que yo manejo. Se apoya en lo que ya existía y no se toca: `teams.organization_id` y `app_private.es_mi_club()` (`20260929170000:37`). **No** incluye al cuerpo técnico: el panel lo lee de `team_staff`, que ya trae el nombre copiado. Y está habilitado **solo para `authenticated`** (la lección de P0.3).
- **Verificado en la base**: `pg_policy` de `profiles` → la política de lectura quedó `{authenticated}` con los tres términos (`id = auth.uid()` OR `has_role('admin')` OR `persona_de_mi_club(profiles.id)`). Con `set local role anon`: **0 filas y sin error**.
- **Verificado en pantallas con sesión**: `/admin` sigue mostrando **nombres reales** (el organizador "Paulo Millanez" en todos los torneos, equipos como "Barrio Norte Sub 15", "VILLA ALLENDE", "Rayo") sin ningún relleno; y el menú de cuenta muestra el perfil propio ("Paulo Millanez — Mi equipo: Barrio Norte 2013"). Nota: `/perfil` no existe (404), el perfil se ve desde el avatar.
- **No verificado**: el camino del **panel de club** (la cuenta que usamos no tiene ficha de club, así que la línea del responsable no se dibuja). Es el único término del cambio cuyo efecto no pudimos ver en pantalla.
- **Pruebas**: **1355/1355**.
- **Reversión**: `alter policy "profiles are public arena cards" on public.profiles to authenticated using (true); drop function if exists app_private.persona_de_mi_club(uuid);` y `git revert ae9143d`.

---

## 11/10/2026 · P0.5 — Las actas y el cuerpo técnico dejan de ser públicos

- **Commit**: `3339dfb` — `supabase/migrations/20261012020000_actas_y_cuerpo_tecnico_dejan_de_ser_publicos.sql`, `tests/security/actas-y-staff-no-publicos.test.mjs`, `package.json`.
- **El defecto**: tres políticas de lectura quedaron `for select using (true)` **sin cláusula `to`** (todos los roles, incluido el anónimo): `team staff is public` (`20260929180000:31-33`), `public can read result submissions` y `public can read confirmations` (`20260626220230:68-70` y `:100-102`). Sin tener cuenta se podía leer **quién dirige cada equipo de cada categoría** —con su `profile_id`, que es la persona detrás de la cuenta, su nombre visible y su rol— y **las actas de los partidos** con su campo `note`, que es texto libre escrito por la gente.
- **El cambio**: lo mismo que en P0.2 —se conserva la lectura tal cual, sin condiciones nuevas por fila, y se acota a `to authenticated`— con **tres `alter policy` atómicos**: no se elimina ninguna política, así no hay ni un instante sin lectura.
- **Por qué no rompe**: `team_staff` se lee solo desde el panel de club (`app/api/clubes/cuerpo-tecnico/route.ts:79,102`, `app/club/page.tsx:196`) y ninguna pantalla pública muestra el cuerpo técnico; las actas y confirmaciones se leen solo desde el panel de administración (`app/admin/page.tsx:150`, `app/api/admin/match-results/review/route.ts:33,130`) y se cargan desde la app con sesión. Ninguna de las tres llama a funciones → el rol anónimo simplemente deja de ver filas (sin el riesgo de `42501` de P0.3).
- **Los nombres quedan como estaban** aunque digan "public": renombrar obliga a eliminar y recrear, y en el medio la tabla queda sin lectura. Queda anotado en la migración.
- **Verificado en la base**: `pg_policy` → las tres políticas objetivo con rol **`{authenticated}`** (y las otras cinco de esas tablas también en `{authenticated}`); con `set local role anon` (transacción con `rollback`): **cuerpo técnico 0, actas 0, confirmaciones 0 — y sin ningún error**.
- **Verificado en pantallas con sesión**: `/club` carga sin error (muestra su estado vacío: esta cuenta no tiene ficha de club) y `/admin` sigue mostrando datos reales (3 clubes con Equipo Pro, $14.999 de ingresos activados, 0 comprobantes pendientes).
- **Pruebas**: **1351/1351**.
- **Reversión**: `alter policy "team staff is public" on public.team_staff to public; alter policy "public can read result submissions" on public.match_result_submissions to public; alter policy "public can read confirmations" on public.result_confirmations to public;` y `git revert 3339dfb`.
- **Queda para P0.5b**: que un usuario **con sesión** tampoco pueda leer el cuerpo técnico de cualquier equipo ni las actas de cualquier partido. Necesita los ayudantes (`app_private.puede_dirigir`, `app_private.can_manage_match`) y el mismo cuidado de roles que en P0.3.

---

## 11/10/2026 · P0.4 — Los beneficios dejan de ser públicos

- **Commit**: `d87918c` — `supabase/migrations/20261012010000_beneficios_dejan_de_ser_publicos.sql`, `tests/security/beneficios-no-son-publicos.test.mjs`, `package.json`.
- **El defecto**: la política de lectura de `account_entitlements` —la tabla que dice quién tiene Equipo Pro, Torneo Pro, Cancha Destacada, Profesor Pro o Tienda Pro, con vencimiento y el pago que lo originó— tenía **dos** problemas en la misma política: un término que dejaba leer **todas** las filas de Equipo Pro a cualquiera (`plan_code = 'team_pro' and target_type = 'team'`) y **no tenía cláusula `to`**, así que alcanzaba también al rol anónimo. Con la clave pública que viaja en el navegador se podía averiguar quién paga, de qué equipo, desde cuándo y hasta cuándo.
- **Por qué ese término no hace falta** (verificado en las 30 lecturas de la tabla): todas las pantallas y rutas leen solo lo propio (filtran por `owner_id`), los paneles quedan cubiertos por `has_role('admin')`, y la entrega de pagos usa `service_role` (no pasa por RLS). No hay ninguna pantalla pública que muestre el Pro de otra cuenta.
- **El cambio**: `to authenticated` + el término abierto reemplazado por el dueño del equipo (`target_type = 'team' and owns_team(target_id)`). Se conserva el acceso del dueño de la fila y del administrador, que es lo que usan las pantallas.
- **Y va con `to authenticated` a propósito**: es la lección de P0.3 —una política que un rol evalúa no puede llamar funciones que ese rol no puede ejecutar—, y `owns_team` está habilitada solo para `authenticated` (`20260618213030:14`). La prueba nueva verifica ese grant para que la lección no se pierda.
- **Verificado en la base**: `pg_policy` de `account_entitlements` → **3 políticas, todas `{authenticated}`**, con la lectura en `owner_id = auth.uid() OR has_role('admin') OR (target_type = 'team' AND owns_team(target_id))`, y la vieja `authenticated can read team pro entitlements` eliminada. Con `set local role anon` (transacción con `rollback`): **0 filas y sin error** (no apareció el 42501).
- **Verificado en las pantallas (con sesión)**: `/mis-canchas` carga sin error y `/admin` carga y sigue mostrando datos reales (3 clubes con Equipo Pro, ingresos activados y las últimas operaciones con sus pagos).
- **Pruebas**: **1347/1347**.
- **Reversión**: `alter policy "owners and admins can read entitlements" on public.account_entitlements to public using (owner_id = (select auth.uid()) or (select app_private.has_role('admin')) or (plan_code = 'team_pro'::billing_plan_code and target_type = 'team'));` y `git revert d87918c`.

---

## 11/10/2026 · P0.3 — Los amistosos no son una lista pública

- **Commits**: `c62d4c7` (migración + código) y `196ab1f` (corrección). Archivos: `supabase/migrations/20261012000000_amistosos_dejan_de_ser_lista_publica.sql`, `supabase/migrations/20261012003000_amistosos_publicos_sin_depender_de_funciones.sql`, `lib/arena-data.ts`, `tests/security/amistosos-no-son-lista.test.mjs`.
- **El defecto**: la política de lectura `public can read friendly matches` era `for select using (true)` **sin cláusula `to`**. Comprobado en la base: roles `{}` (PUBLIC) y condición `true`. Con la clave pública que viaja en el navegador, cualquiera podía listar la tabla completa, y cada fila trae `invite_code` —el código que abre el amistoso—. Los códigos reales son **cortos y legibles** (`bn15-mv1k8gxn-zc2f`): listarlos era quedarse con todas las invitaciones.
- **El cambio**: la lectura queda para los amistosos **abiertos** y para los propios (los que creó, los de sus equipos) más el panel de administración. Y se agrega `public.resolver_amistoso_por_codigo(codigo)`, `security definer`, que resuelve el amistoso por su código exacto en cualquier estado y sin sesión: el mismo patrón que el proyecto ya usa en `resolve_invite_link`. Quien tiene el código entra igual que antes; lo que se termina es poder listar la tabla para cosechar códigos.
- **El error que enseñó la lección** (por eso hay dos migraciones): la primera versión dejó **una sola** política con los cinco términos juntos, y al probarla como rol anónimo la base devolvió **`ERROR: 42501: permission denied for function owns_team`**. Una política que se evalúa para `anon` no puede llamar funciones que `anon` no puede ejecutar: no devuelve falso, **falla la consulta entera** —y el visitante sin sesión se quedaba sin lista. La corrección separa la política en dos: la pública, **sin ninguna función** (`status = 'open'`), y la de participantes, `to authenticated`. No se le dio permiso a `anon` sobre los ayudantes (menos privilegio).
- **Verificado en la base**: con `set local role anon` dentro de una transacción con `rollback`, **antes fallaba con 42501 y ahora devuelve 1** (solo el amistoso abierto); y la función devolvió el amistoso del código probado.
- **Verificado en producción**: `api/version` → `196ab1f`; `/f/bn15-mv1k8gxn-zc2f` **sin sesión** sigue mostrando el desafío (13.839 caracteres contra 13.009 del código inexistente, que cae a la portada, igual que antes del cambio); `/app` sin sesión → 200.
- **Lo que cambia de comportamiento, dicho claro**: un usuario deja de ver en la lista los amistosos de otros equipos que ya están arreglados o terminados; los ve quien participa. Es la parte que se nota, y es la que se quiere.
- **Pruebas**: **1342/1342**.
- **Reversión**: `drop policy "los amistosos abiertos son publicos" on public.friendly_matches; drop policy "cada equipo ve sus amistosos" on public.friendly_matches; create policy "public can read friendly matches" on public.friendly_matches for select using (true);` y `git revert 196ab1f c62d4c7`.

---

## 11/10/2026 · P0.2 — `profiles` deja de servirse sin sesión

- **Commit**: `3997b74` — `supabase/migrations/20261011233000_profiles_dejan_de_ser_publicas.sql`, `tests/security/profiles-solo-con-sesion.test.mjs`, `package.json`.
- **El defecto**: la política de lectura `"profiles are public arena cards"` se creó **sin cláusula `to`** (`using (true)`), y en Postgres eso equivale a `to public`. Como la clave pública de Supabase viaja en el navegador, cualquiera podía pedir la tabla completa —`display_name`, `avatar_url`, `bio`, `neighborhood`, `favorite_position` de **todas** las cuentas— **sin tener cuenta**. No era que un usuario viera datos de otro: era que cualquiera podía descargar el directorio de personas.
- **El cambio**: la misma política, acotada a `to authenticated`. Sin condiciones por fila, así que ninguna pantalla cambia de comportamiento.
- **Por qué alcanza y no rompe** (verificado antes de escribir la migración): las 15 lecturas de `profiles` del proyecto usan la sesión o `service_role`; no hay ninguna lectura anónima, y el único cliente sin cookies no toca `profiles`. Los listados de personas no salen de `profiles`: planteles y cuerpo técnico traen nombre y avatar copiados en su propia tabla (`team_members.display_name/avatar_url`, `team_staff.display_name`), y las reseñas en `app_reviews.author_name`.
- **Aplicada en Supabase** y comprobada con `pg_policy`: `profiles are public arena cards` → `{authenticated}`; `users can update own profile` → `{authenticated}`; **ninguna política quedó en `{public}`**.
- **Verificación después de aplicar**: páginas anónimas `/`, `/app`, `/offline`, `/sitemap.xml` (44 URLs), `/i/f52a89ce…` (con su enlace "Entrar a la invitación") y `/t/copa-demostracion-fulbito-mule8rxx` → **todas HTTP 200**. Y el panel `/admin`, con sesión, sigue mostrando **nombres reales** (no los rellenos "Usuario Fulbito" / "Sin perfil visible"). `/club` carga sin error (esa cuenta no tiene ficha de club, por eso no muestra la línea del responsable).
- **Evidencia de pruebas**: `npm run typecheck` limpio y **1336/1336**.
- **Reversión**: `alter policy "profiles are public arena cards" on public.profiles to public;` y, en el repo, `git revert 3997b74`.
- **Queda para P0.2b**: que un usuario autenticado tampoco pueda enumerar a los demás. Depende de dos excepciones (`/admin` y `/club`), así que va sola y con su prueba.

---

## 11/10/2026 · P0.1 — Lo propio del usuario no depende del recorte global

- **Commit**: `lib/arena-data.ts`, `tests/security/consultas-propias.test.mjs`, `package.json`.
- **El defecto**: los equipos se pedían con un recorte global (`limit(360)`, ordenado por fecha de creación) y **recién después** se filtraba por usuario; lo mismo con las fichas (`limit(1400)`), las formaciones (`limit(420)`), los partidos (`limit(800)`) y los amistosos. Un equipo que quedaba fuera de ese recorte **no aparecía ni para su propio dueño**, sin ningún error que lo explicara. Y el invitado sin sesión veía 80 / 240 / 80 contra 360 / 1400 / 800 del logueado: dos personas mirando el mismo torneo, conjuntos distintos.
- **El arreglo**: se pregunta por **identidad**, no por recorte. Dos consultas nuevas (`teams` por `owner_id`, `team_members` por `profile_id`) viajan en el mismo `Promise.all` que el resto, así que **no agregan tiempo**. Si alguno de esos identificadores no vino en la ventana, se piden sus dependientes (fichas, formaciones, partidos de local y de visita, amistosos e inscripciones) y después las copas donde juegan, más las que el usuario organiza.
- **La garantía**: el arreglo **solo suma** (`sumarPor` agrega filas que no estaban, nunca quita). Por eso no puede vaciar una pantalla que hoy funciona: lo único que puede pasar es que aparezca algo que antes no aparecía.
- **Costo**: en el caso normal no cuesta nada (dos consultas en paralelo y la rama de dependientes no corre); en el caso raro, una ronda más y solo para esa persona.
- **Evidencia**: `npm run typecheck` limpio y **1333/1333** pruebas, con seis pruebas nuevas (`tests/security/consultas-propias.test.mjs`) que fijan las consultas por identidad, que viajen en el lote paralelo, los dependientes, y que el arreglo no descarte filas.
- **Verificación en producción**: pendiente de esta publicación — `/api/version` tiene que devolver este commit. La prueba funcional (que un equipo fuera del recorte aparezca) necesita una cuenta con sesión: queda pendiente hasta probarla en el teléfono.
- **Reversión**: `git revert <commit>` (un solo archivo de lógica; no hay migración).
- **Sigue en P0**: cerrar las cinco lecturas abiertas de más (`profiles` sin sesión, `team_staff`, `friendly_matches.invite_code`, `account_entitlements`, notas de actas). Se publican **de a una**.

---

## 09/10/2026 — Tres correcciones publicadas y verificadas

### 21:04 · `65b78b8` — El checkout de Mercado Pago vuelve a abrirse una sola vez
- **Qué**: `components/payment-plan-form-utils.tsx`, `components/invitacion/wizard-de-aceptacion.tsx`.
- **Por qué**: `window.open(url, "_blank", "noopener,noreferrer")` **devuelve `null` siempre** por especificación, así que la guarda `if (ventana) return;` nunca cortaba: el toque en "Mercado Pago" abría la pestaña nueva **y además** navegaba la app al checkout. Se quitó `noopener,noreferrer` y se agregó el refresco al volver del checkout.
- **Verificación**: Vercel `Ready` en 1m 23s, `Latest`/`Current`, dominio apuntando a ese deployment. Typecheck + 1327 pruebas.
- **Reversión**: `git revert 65b78b8`.

### 21:31 · `8d90c09` — La invitación que llega por WhatsApp, y la placa
- **Qué**: `lib/in-app-browser.ts`, `components/invite-landing-redirect.tsx`, `app/i/[code]/page.tsx`, `components/arena-experience-loader.tsx`, su prueba.
- **Por qué**: WhatsApp no estaba en la detección de navegadores internos (solo Facebook e Instagram): el invitado caía en un WebView sin sesión donde Google rechaza el ingreso y **nunca llegaba a los cuatro pasos**. Además la placa de la portada tiene un botón dibujado ("Abrir Invitación") que no se puede tocar, y abrir desde el ícono de la app perdía la invitación.
- **Verificación en producción**: WhatsApp Android → frena con la puerta (17,3 KB); WebView de Android (`; wv)`) → frena (17,6 KB); Chrome Android y Safari de iPhone → sin puerta (28,7 KB, sin falsos positivos). La portada sirve la placa como enlace real.
- **Reversión**: `git revert 8d90c09`.

### 21:37 · `9dfb1da` — Las pantallas dejan de servirse guardadas
- **Qué**: `public/sw.js` (v38), `components/service-worker-register.tsx`, su prueba.
- **Por qué**: la navegación usaba "lo guardado primero, la red en paralelo", así que la primera visita después de cada despliegue dibujaba el HTML **anterior**: la versión nueva recién aparecía en la visita siguiente. Ahora la navegación va **a la red primero**, con **tope de 7 s**. Y la recarga única del service worker ya no corta un flujo: además del vivo y del asistente de invitación, ahora también se frena frente a la consola de pago (`.payment-console`).
- **Verificación en producción**: `sw.js` sirve `CACHE_NAME = "fulbito-arena-v38"` y `ESPERA_MAXIMA_NAVEGACION_MS = 7000`, con `cache-control: max-age=0, must-revalidate`.
- **Reversión**: `git revert 9dfb1da` (vuelve a v37).

---

## Estado de P1 y lo que queda (al 11/10/2026)

- **Hecho y en producción**: P1.1 (des-archivar ya no devuelve 500), P1.2 (el cierre desde el vivo pasa por la regla del acta) y P1.3 (una sola verdad para la tabla de posiciones).
- **Pendiente, con lo que hay que saber antes de tocarlo**:
  1. **Tiempo real del torneo dentro de la app.** El portal público ya lo tiene: `components/torneo/torneo-live.tsx` abre un canal de Realtime (`postgres_changes`) más un intervalo, y se monta en `app/t/[slug]/page.tsx`. En `/app` no hay nada equivalente, así que el fixture y las posiciones quedan congelados hasta navegar o recargar. El cambio mínimo es suscribirse a los cambios de `matches` del torneo que se está mirando y disparar un `router.refresh()` con un freno (debounce), **sin** recargar la página entera, para no repetir el problema que ya se resolvió en la guarda del service worker (no cortar un pago ni un vivo).
  2. **Las confirmaciones de resultado** (`result_confirmations`) existen como tabla, ya tienen su política acotada, y **no tienen ningún camino en la app**: no hay pantalla que confirme ni que dispute. Es una decisión de producto antes que un arreglo: hay que definir quién confirma (¿el rival?, ¿el árbitro?) y qué pasa si no confirma nadie.
  3. **Los dos *rankings*** (panel de admin y app) siguen con criterios propios: si el dueño quiere que sean el mismo, hay que decidir cuál es el criterio bueno antes de unificar.
- **Herramienta a mano**: el **Deploy Hook** del proyecto (`desbloqueo-produccion`, rama `main`). Cuando un push no genera deployment, un `POST` a su URL lo crea. Y siempre verificar con `/api/version`.

---

## Pendiente de decisión (no aplicado)

- **P0 restante**: las cinco lecturas abiertas de más, de a una.
- **Actualización**: bajar el caché de `/assets/*` (hoy 7 días) y agregar `deploymentId` en Next.
- **P1/P2**: una sola fuente de verdad para posiciones y fixture, tiempo real del torneo en la app, huecos de la máquina de estados.

---

## Hecho (ya no está pendiente)

- **14/10/2026** — **El alta de la ficha pide UN dato, y lo que falta se lee como lista** (`94cd92d`). El mínimo eran cuatro respuestas (nombre, barrio, WhatsApp y disciplina); ahora es **el nombre**. **No hizo falta ninguna migración**: `professors.neighborhood` ya tenía el default `'Barrio a confirmar'` y `phone` era nullable — la fricción estaba en la pantalla, no en la tabla. La disciplina se le sigue pidiendo **al profe y a nadie más**, y dejó de venir premarcada en `"futbol"` (le escribía a la ficha un dato que nadie eligió). Después de crear aparece **"Qué sigue"**: una fila por faltante, con el motivo y la cuenta visible. **Medido en vivo en el S23** (ADB + CDP, sirviendo `94cd92d`): las disciplinas arrancan en *"0 elegida(s)"*; con solo el nombre *"Siguiente"* se habilita y la pista dice *"El barrio, el WhatsApp y la foto se completan después"*; con tipo **Profe** el envío queda bloqueado sin disciplina y no hay "Crear ahora"; al tocar **"Club"** las disciplinas **no se tocan** (`disciplinasIntactas: true` — el defecto que se había reportado **no existe**); con tipo Club y solo el nombre aparece **"Crear ahora"**. Se creó una ficha de prueba con el nombre solo y el checklist salió **"0 de 6"** con las seis filas en orden de pasos; **se borró al terminar** y se confirmó que no quedó (`aparecePrueba: false`). `tsc` exit 0 · `test:security` 1457/1457 · `test:logic` 267/267 · `test:files` 120 sin huérfanas.
- **14/10/2026** — **El resumen del alta decía el tipo desde `29e94e8`, y el "Club des-selecciona Fútbol" nunca existió.** Los dos documentos de diseño lo daban por "defecto medido"; se midió el estado real de los chips (`aria-pressed`) y **no cambia**. Corregido en `diseno-creacion-completa.md` y `creacion-instantanea-y-checklist.md` §10, que ahora registran también lo que **no** se hizo.
- **14/10/2026** — **El refactor de `components/professors-screen.tsx` NO se hizo, y queda anotado por qué**: la suite de seguridad **fija la estructura de ese archivo a propósito** (`professor-profile.test.mjs:397` exige `function ProfessorRow(` adentro, `source-invariants.test.mjs:1076` exige `const professorFlowSteps = [`, `home-mode-cards.test.mjs:259` exige `ENTRADA_POR_ADAPTADO`). Mover código obliga a reescribir la red de seguridad: no es churn gratis. **Decisión pendiente del dueño.**
- **13/10/2026** — El **asistente de cuatro pasos** en la pestaña Equipo (`4ea9e23`). Ver la entrada del 13/10/2026.
- **13/10/2026** — **Guardar deja de recargar la pantalla** (`1d08bb2`): eran 4 recargas en `components/arena-actions.tsx`; ahora `router.refresh()`, sin perder el mensaje ni el lugar.
- **11/10/2026** — El **torneo se mantiene al día** dentro de la app (`2f3357b`, P1.4).
