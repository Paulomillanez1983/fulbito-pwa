# DIAGNÓSTICO DEL CIRCUITO DE INVITACIÓN — 14/10/2026

**Qué se probó:** el circuito completo, de punta a punta, con datos reales en producción: crear un torneo → invitar a un equipo por WhatsApp → **el equipo acepta desde el teléfono** → queda anotado.

**Resultado:** la primera mitad **funciona**. Y apareció un hallazgo que no esperábamos, que está en §4.

---

## 1. Método (para poder repetirlo)

ADB por WiFi + `chrome_devtools_remote` en `tcp:9222` + `Runtime.evaluate` por WebSocket, con el helper `_telefono/cdp.mjs`. El procedimiento y las dos trampas están en `TELEFONO.md`.

```powershell
& "C:\Users\paulo\scoop\shims\adb.exe" devices
# List of devices attached
# adb-R5CW90V6NZV-Nry9QM._adb-tls-connect._tcp   device

& "C:\Users\paulo\scoop\shims\adb.exe" forward --remove-all
& "C:\Users\paulo\scoop\shims\adb.exe" forward tcp:9222 localabstract:chrome_devtools_remote
curl.exe -s http://127.0.0.1:9222/json/version
# {"Android-Package":"com.android.chrome","Browser":"Chrome/154.0.8037.126", ...}
```

**Regla de oro, y es la que hace que esto funcione:** una sola acción por invocación, `awaitPromise: false` (nunca esperar DENTRO de la página), esperar AFUERA con `Start-Sleep`, y **re-resolver la pestaña por `url`** en cada invocación.

**Las dos trampas, confirmadas otra vez:** una pestaña en segundo plano **no responde a CDP** (el WebSocket abre y después silencio total), y el id del target **cambia** al traer Chrome al frente. En esta corrida había **9 pestañas** abiertas; se trabajó solo contra la de la invitación.

Un dato nuevo que simplifica: **la app es una SPA y el id de pestaña se mantuvo el mismo todo el flujo** (`18271`), aunque la URL cambiara de `/i/54e6741b…` a `/app?invite=54e6741b…` por navegación cliente. O sea: no siempre cambia el target; hay que **verificar**, no suponer.

---

## 2. Recorrido, con los textos reales

Se abrió `https://fulbitoarena.com.ar/i/54e6741b26514f2183e0d1622b1b6bcb` (torneo **Copa Circuito**).

| Pantalla | Lo que se leyó de verdad | Lo que yo esperaba |
|---|---|---|
| Landing | `FULBITO ARENA / SUMATE A COPA CIRCUITO EN FULBITO / Te invitaron a competir... /` botón **"Entrar a la invitacion"** | "Continuar" |
| Paso 1 de 4 · La invitacion | `INVITACIÓN AL TORNEO / Copa Circuito / Sin cuota de inscripción / 7v7 / Hasta 8 equipos / Arranca el 17/10 / Categoria libre` → botón **"Quiero jugar"** | "Continuar" |
| Paso 2 de 4 · Tu equipo | `¿Con qué equipo jugás?` → **PC · Prueba Circuito** + "+ Equipo nuevo" | — |
| tras elegir el equipo | el título **siguió diciendo "Paso 2 de 4"**, y apareció el botón **"Continuar"** | — |
| **Paso 4 de 4 · Anotado** | `Listo, quedaste anotado / Ya estás en Copa Circuito / Juega Prueba Circuito. El organizador ya tiene el aviso.` | — |

Las discrepancias de texto (`"Entrar a la invitacion"` y `"Quiero jugar"` en vez de `"Continuar"`) **no son defectos**: son los nombres reales de los botones. Quedan anotados para no volver a esperar otro texto.

---

## 3. La inscripción, confirmada en la base

No alcanza con que la pantalla diga "quedaste anotado": esto es lo que hay en la base.

| `tournament_teams` | |
|---|---|
| `tournament_id` | `317a5f40-5a5b-406f-b166-c5ab1dc344e5` |
| `team_id` | `8cf6037c-1ceb-4056-b05f-01cdafa9f755` |
| `status` | **`approved`** |
| `created_at` | `2026-10-15 00:31:52 UTC` = **21:31 ART** |

| Torneo | |
|---|---|
| `name` | **Copa Circuito** |
| `max_teams` | **8** |
| `status` | `registration` |
| anotados / aprobados | **1 / 1** |

| Equipo | |
|---|---|
| `name` / `slug` | Prueba Circuito / `prueba-circuito` |
| `owner_id` | `6741b7c6-5775-4c63-b223-13273d50d8c5` (`millanezpaulo@gmail.com`) |
| Beneficio | `team_pro` sobre ESE equipo, 15/10/2026 → 15/11/2026 |

**Y de paso:** `public.tournament_teams` **no tiene columna `id`** — la clave es compuesta (`tournament_id` + `team_id`). Y el email **no vive en `public.profiles`: vive en `auth.users`**. Los dos datos hacen perder media hora la próxima vez.

---

## 4. 🔎 El hallazgo: el paso 3 **no se renderiza** (y está bien que no lo haga)

**El flujo fue 1 → 2 → 4. El "Paso 3 de 4 · Equipo Pro" nunca apareció como pantalla.**

La consulta al DOM buscando ese paso devolvió:

```json
{"hits":[{"tag":"H3","txt":"Equipo Pro ya está activado en Prueba Circuito","visible":false}],
 "buttons":[{"t":"Crear equipo Pro y jugar","visible":false}]}
```

- El texto **existe en el markup pero con `visible:false`**: se renderiza oculto y no se muestra.
- **No existe ningún elemento "Anotarme"** en el DOM, y **no apareció ningún botón de pagar**.

**Por qué pasa, y por qué está bien:** el equipo elegido **ya tiene Equipo Pro**, así que no hay nada que ofrecer ni que cobrar en ese paso y la app salta directo al cierre. Es el comportamiento correcto, y coincide con la decisión de `necesitaPro`: el paso de Pro se muestra **solo** cuando el equipo elegido no lo tiene.

**Lo que esto NO prueba, y hay que decirlo:** la rama que arreglamos hoy —**el equipo SIN Equipo Pro**, donde el paso 3 sí se muestra— **no se ejercitó en esta corrida**. En concreto, no quedó demostrado en vivo que:
- el título diga "Activá Equipo Pro para jugar con \<equipo\>",
- **los botones de pagar aparezcan** (antes se escondían si la cuenta tenía Pro en OTRO equipo, y el invitado quedaba sin salida),
- el pie ofrezca el camino del pago en vez de un "Anotarme" que terminaba en **402**.

**Cómo se prueba, y es a un toque:** en el paso 2 está el botón **"+ Equipo nuevo"**. Un equipo recién creado **no tiene Pro por definición**, así que el paso 3 se va a mostrar. Ese es el camino que queda por recorrer.

---

## 5. Consola y red

- **Cero excepciones JS** (`Runtime.exceptionThrown` no disparó ni una vez).
- **Un solo warning**, y es del navegador, no de la app: `Inline speculation rules cannot currently be modified after they are processed...`.
- **Ningún pedido ≥400 durante el flujo. Ni 402 ni 403.** La inscripción fue **`POST /api/tournament-teams → 200`**, verificado por Resource Timing (`responseStatus: 200`, justo después del click en "Continuar").
- El único 4xx que apareció fue **mi propia sonda de diagnóstico**: un `GET /api/tournament-teams` que devolvió **405** — o sea que ese endpoint **es solo POST**. Buen dato para no volver a confundirse.
- Otros llamados, todos 200: `/api/push/subscribe`, `/api/version`, `/api/invite-links`, `rest/v1/stores`, `rest/v1/payment_requests`.

---

## 6. Veredicto

**La primera mitad del circuito está verificada de punta a punta:** invitar → aceptar desde el teléfono → quedar anotado, con `status approved` en la base, sin errores de consola y sin un solo rechazo de la ruta.

**Lo que queda por probar, en orden:**

1. **La rama sin Equipo Pro** (el paso 3 visible, con los botones de pagar) — con "+ Equipo nuevo" en el paso 2. Es el caso que arreglamos hoy y el único que falta para cerrar la corrección.
2. **La segunda mitad del circuito:** que el equipo **invite a su plantel** y que **los jugadores acepten**. El paso 4 ya muestra "Invitá a tus jugadores (gratis)" y "Invitar un arquero".
3. **El cupo:** la copa tiene `max_teams = 8` y 1 anotado. Falta provocar el rechazo al llegar a 8 — y arreglar antes el hueco de "**paga y queda afuera**", que es el que puede costar plata.
4. **La paridad de modalidades del vivo** y lo demás que ya está diagnosticado aparte.

---

## 7. Evidencia

Capturas en `_qa/`: `telefono-paso-0.png`, `telefono-paso-1.png`, `telefono-paso-2.png`, `telefono-paso-2b.png`, `telefono-paso-4.png`. **No hay `telefono-paso-3.png`**: no hubo tal pantalla que capturar.

Log de eventos del navegador del teléfono: `_telefono/net.jsonl`.

No se instaló nada en el teléfono, no se cambió su configuración, y no se tocó ninguna otra pestaña ni aplicación.
