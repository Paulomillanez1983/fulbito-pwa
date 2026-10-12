# QA de Fulbito Arena — qué se cambió, cuándo y cómo se verificó

Registro de control de calidad. Cada cambio entra acá el día que se publica: qué se hizo, por qué, la evidencia, cómo se verifica y cómo se revierte. Los análisis largos (auditorías de base, sincronización, máquina de estados, diseño de las fases P0/P1/P2) viven en el workspace de la sesión del 11/10/2026.

## Protocolo

1. Una cosa por vez (o un grupo chico y coherente).
2. `npm run typecheck` sin errores.
3. `npm run test:security` en verde (al 11/10/2026: **1333**).
4. Si toca la base: migración idempotente y con su reversión.
5. Publicar y **verificar contra producción**, no contra el panel: `https://fulbitoarena.com.ar/api/version` (devuelve el commit desplegado, con `no-store`), `https://fulbitoarena.com.ar/sw.js` (`CACHE_NAME`), y la pantalla real.
6. Anotar acá. Si algo no se pudo verificar en el dispositivo, se dice: no se declara verificado lo que no se probó.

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

## Pendiente de decisión (no aplicado)

- **P0 restante**: las cinco lecturas abiertas de más, de a una.
- **Actualización**: bajar el caché de `/assets/*` (hoy 7 días) y agregar `deploymentId` en Next.
- **Asistente de cuatro pasos** en la pestaña Equipo (cuando el usuario no tiene equipo).
- **P1/P2**: una sola fuente de verdad para posiciones y fixture, tiempo real del torneo en la app, huecos de la máquina de estados.
