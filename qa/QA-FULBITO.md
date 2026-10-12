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
