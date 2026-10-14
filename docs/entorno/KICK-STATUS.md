# Estado de la conexión de Kick en producción

**¿Kick está conectado? SÍ**

Detalle: `GET /api/live/kick/status` devolvió HTTP 200 con `conectado: true`, `hasClave: true`, `hasServidor: true`, `origen: "api"`. No hay ningún vivo en curso (`alAire: false`) y no se creó nada.

- Fecha de la comprobación: 2026-10-14 (America/Buenos_Aires)
- Navegador: Chrome del dueño, sesión ya abierta en fulbitoarena.com.ar
- Modo: **sólo lectura** — no se autorizó Kick, no se creó ningún vivo, no se tocó el panel de administración.

---

## 1) `GET https://fulbitoarena.com.ar/api/live/kick/status`

**Estado HTTP: 200 OK**

**Cuerpo de la respuesta (crudo, literal):**

```json
{"alAire":false,"conectado":true,"hasClave":true,"hasServidor":true,"origen":"api","servidorEmpiezaCon":"rtmps","titulo":""}
```

Lectura del cuerpo (tal cual, sin interpretarlo):
- `conectado: true`
- `hasClave: true`
- `hasServidor: true`
- `origen: "api"`
- `servidorEmpiezaCon: "rtmps"`
- `alAire: false`
- `titulo: ""`
- **No hay campo `error`.**

---

## 2) `GET https://fulbitoarena.com.ar/api/live/kick/oauth/start`

**Estado HTTP: redirección (3xx).** El navegador no expone el código exacto al leerlo desde la página (respuesta `opaqueredirect`, status 0), pero la respuesta fue un redirect y el cuerpo estaba vacío.

**Cuerpo de la respuesta (crudo):**

```text
(vacío — es una redirección, no devuelve JSON)
```

**A dónde redirige (URL de destino, literal):**

```text
https://id.kick.com/oauth/authorize?response_type=code&client_id=01M32W9SRHFC3RRN0WX9JEG219&redirect_uri=https%3A%2F%2Ffulbitoarena.com.ar%2Fapi%2Flive%2Fkick%2Fcallback&scope=user%3Aread+channel%3Aread+channel%3Awrite+streamkey%3Aread&code_challenge=ONA7yWupnI-lixvcE6Lpsjy0yMWY8W6NV4TyWCVrChU&code_challenge_method=S256&state=yzBzYEpvB4Pw5y1koN_gzQ
```

Notas:
- El endpoint responde correctamente: arma el flujo OAuth de Kick (PKCE, `code_challenge_method=S256`) con los scopes `user:read channel:read channel:write streamkey:read` y `redirect_uri` a `/api/live/kick/callback`.
- **No se completó ningún permiso ni se autorizó nada.** Se miró la primera respuesta, se anotó el destino y se volvió atrás a `https://fulbitoarena.com.ar/app`.
- No apareció ninguna pantalla de login de fulbitoarena.com.ar: la sesión estaba abierta y el servidor redirigió directo a Kick.

---

## 3) `GET https://fulbitoarena.com.ar/api/version`

**Estado HTTP: 200 OK**

**Cuerpo de la respuesta (crudo, literal):**

```json
{"version":"2561bf7"}
```

Commit que sirve producción: **2561bf7**

---

## Qué no pude verificar

- **El código 3xx exacto de `/api/live/kick/oauth/start`** (si fue 302, 307 u otro). La sesión estaba abierta y la redirección funcionó, pero al leerla por `fetch` con `redirect: "manual"` el navegador la devuelve como `opaqueredirect` (status 0, sin cuerpo) por política de CORS, así que el número del código no es observable desde la página. Sí es verificable, y verificado, que fue una redirección hacia `id.kick.com`.
- No se verificó nada más allá de estas 3 URLs (no se probó la publicación del vivo, ni el callback, ni el panel de administración, por la regla de sólo lectura).

**No hubo errores de login en ninguna de las 3 URLs**: ninguna mandó a una pantalla de "Entra con Google" / sign-in. La sesión del dueño en este navegador está abierta y sirvió para las tres consultas.
