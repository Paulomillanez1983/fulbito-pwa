# UX del que invita — calificación y decisión

**15/10/2026.** Continúa el circuito después de la invitación al torneo y su aceptación (`docs/UX-INVITACION.md`). Ahora la otra mitad: **el DT que invita jugadores a su plantel**.

---

## Cómo se calificó, y qué falta

Se calificó contra los **cuatro principios** de `UX-INVITACION.md` —que son decisiones, no sugerencias— más dos dimensiones propias del que invita: **confianza en el enlace** y **resultado visible**.

**Evidencia usada:** el código, con `archivo:línea`; la **captura real** de la pantalla del plantel tomada del teléfono el 15/10/2026 por ADB + DevTools (5.081 px de alto); y los defectos ya medidos que el propio `tests/e2e/invitacion-en-produccion.spec.ts` documenta.

**Lo que FALTA, y conviene decirlo antes de las notas:** el teléfono no está en la red, así que **no hay capturas frescas**. Por la regla de la casa —*una pantalla se mira, no se deduce*— todo lo de abajo es una **calificación provisoria**: la mitad funcional está verificada en código y en datos reales, la mitad visual está pendiente de captura.

---

## El flujo, mapeado

**Quien invita:** el dueño del equipo. La API lo exige: `app/api/invite-links/route.ts:124-129` → para `kind = "team_player"` sólo invita el dueño.

**Los dos enlaces que conviven.** El botón produce **dos tipos de invitación distintos según el tiempo**, y el DT no lo sabe:

| | Legacy (el que se monta primero) | El bueno (el que llega después) |
|---|---|---|
| Forma | `/?join=<slug>&team=<code>` | `/i/<code>` |
| Dónde | `lib/use-team-player-invite.ts:96-107` | `:113-131` |
| Vence | **Nunca** | 14 días (`route.ts:114`) |
| Se revoca | **No** | Sí (`route.ts:182-205`) |
| Usos | Sin tope | `max_uses: 35` (`route.ts:162`) |
| Cuándo llega | En el acto, siempre | Sólo si la API contesta dentro de **4 s** (`:110`) |

El propio spec lo llama *"el camino de invitación más visible de la app"* (`invitacion-en-produccion.spec.ts:38-39`) y aclara que los enlaces sin token **no vencen**.

**El panel del DT:** `components/arena-experience.tsx:2269-2303` (`team-invite-console`) — "Link del plantel", un botón "Invitar jugadores" (un `<a>` a WhatsApp), un botón "Copiar enlace", y el texto de límite de plantel. Está **detrás de un toque**: vive dentro de un `<details>` (`:5265-5269`).

**Las reglas del plantel:** `lib/roster.ts:11-15` → 5v5 = 5+5, **7v7 = 7+4**, 11v11 = 11+5.

---

## La calificación

| # | Dimensión | Nota | Evidencia |
|---|---|---|---|
| 1 | **Un solo botón principal** | **3 / 10** | La misma acción vive en **5 lugares** de la misma pantalla: `arena-experience.tsx:2259`, `:2283`, `:2307`, `:5241` y `squad-bench-rail.tsx:97`, `:168` — más `arena-actions.tsx:1965`, `:2122`, `:2145`. Y el propio panel pone **dos acciones compitiendo**: "Invitar jugadores" (`:2283`) y "Copiar enlace" (`:2289`) |
| 2 | **Honestidad del precio** | **7 / 10** | El mensaje que sale por WhatsApp dice *"En modo gratis cargas nombre, dorsal y apodo; la foto se habilita si el club activa Equipo Pro"* (`use-team-player-invite.ts:100-104`). **No promete competir gratis** y es consistente con el resto del producto ("Fotos bloqueadas en modo gratis", `arena-actions.tsx:2213`). Ver pregunta 1 |
| 3 | **Confianza en el enlace** | **3 / 10** | El DT manda un enlace que **puede no vencer y no poder revocarse**, y no tiene forma de saber cuál mandó: la UI no muestra vencimiento, ni usos restantes, ni ofrece revocar —aunque la API sí lo soporta (`route.ts:182-205`) |
| 4 | **Resultado visible** | **6 / 10** | Se ve `X / máximo jugadores` y "Plantel completo" (`arena-experience.tsx:2182`, `:2273-2277`). No se ve **quién** falta, quién fue invitado, ni si el enlace sigue vivo |
| 5 | **Lenguaje de cancha** | **7 / 10** | "Link del plantel", "Invita jugadores a tu equipo", "Plantel completo" están bien. El estado vacío dice **"Preparando enlace"** (`:3664`): es un estado del sistema, no información para el DT |
| 6 | **Armonía** (8 px, un radio, 4 tamaños, un acento) | **sin medir** | Necesita captura |

**Promedio de lo medible: 5,2 / 10.** El flujo funciona —el jugador entra, carga su ficha y queda en el plantel— pero **está mal jerarquizado (3) y no da confianza (3)**, que son justo las dos cosas que el plan de la invitación puso como principios.

**Lo bueno, y hay que decirlo:** la copia del panel explica bien qué pasa ("Cada jugador carga su propia ficha: le mandas el link, completa nombre, apodo, dorsal y posicion, y queda en el plantel. El club no carga fichas de otros", `arena-actions.tsx:2142`), y existe "Copiar enlace" por un motivo medido y escrito (`:2287-2288`: los capitanes lo pegan en un grupo y no había botón).

---

## Los defectos, por severidad

**D1 · La misma acción, cinco veces (jerarquía).** Cinco puntos de entrada, uno de ellos escondido detrás de un toque y otro compitiendo con "Copiar enlace". Contra el principio *"un solo botón principal por pantalla"*. **Es el defecto que más castiga la nota.**

**D2 · El enlace del DT no tiene estado.** `invite_links` guarda `expires_at`, `use_count` y `max_uses`, y la API sabe revocar. La pantalla no muestra nada de eso. El DT manda el link y **nunca se entera de nada**: no sabe si venció, cuántos pueden entrar todavía, ni puede cortarlo si se filtró.

**D3 · Dos enlaces, indistinguibles.** El de 4 segundos decide si el DT manda algo revocable o algo eterno. Y el eterno es el que sale **primero y siempre**.

**D4 · "Preparando enlace" como estado.** `:3664`. Un botón deshabilitado está bien (es una decisión de P2 del plan), pero tiene que decir **qué falta**, no el estado interno del sistema.

**D5 · La verificación de este flujo se auto-saltea.** `invitacion-en-produccion.spec.ts:62` se saltea fuera de producción, y `:74` **se saltea si el token hardcodeado venció**. Por eso la suite reporta `22 passed / 16 skipped`: **los skips tapan este flujo**. Es la razón mecánica por la que la copia del mensaje nunca se revisó en una prueba.

---

## Lo que NO se toca, y por qué

Los cuatro principios dicen "no negociables", pero estas tres cosas **parecen defectos y no lo son**. Quedan escritas para que nadie las "arregle" mañana:

1. **"En modo gratis" en el mensaje de WhatsApp.** Está en un producto que usa ese término a propósito y en varios lugares (`arena-actions.tsx:2213`, `:655`). La prohibición del dueño es sobre **equipos que compiten**, y este texto describe la **ficha del jugador**, no promete competir. **Es pregunta para el dueño, no arreglo mío.**
2. **Invitar al plantel es gratis, y se dice.** `wizard-de-acceptacion.tsx:77` y `:1784`: está decidido, es opcional y es una tarea de hospitalidad, no de cobro.
3. **El enlace legacy se monta primero.** `use-team-player-invite.ts:106` lo explica: WhatsApp tiene que quedar usable **ya**, aunque la API tarde. El problema no es que exista; es que el DT no sabe cuál le tocó (D3).

---

## Las decisiones

**Prioridad 1 — Jerarquía (D1).** Un solo camino primario para invitar por pantalla. Los otros puntos de entrada se vuelven secundarios o desaparecen.

**Prioridad 2 — Estado del enlace (D2).** Mostrar vencimiento y usos restantes, y ofrecer revocar. Los datos ya están en `invite_links`; la API ya sabe hacerlo.

**Prioridad 3 — Un solo tipo de enlace (D3).** Decidir si el legacy sigue siendo el de arranque o si se espera el token con un estado visible ("Preparando enlace" → "Generando tu link seguro").

**Prioridad 4 — El estado vacío (D4).** Que diga qué falta.

**Prioridad 5 — La prueba que no se saltea (D5).** El flujo de invitación al plantel necesita una prueba que corra sin depender de un token que vence.

---

## Preguntas para el dueño

1. **"En modo gratis" en el mensaje al jugador:** ¿se queda —porque describe la ficha y el producto ya usa ese término— o se saca?
2. **El link del plantel:** ¿tiene que vencer y poder revocarse, o preferís que **no venza nunca** para que el DT no se quede sin link a mitad de temporada?
3. **Los 9 scrolls:** ¿qué se colapsa? Sin esa decisión, la jerarquía no se puede arreglar de raíz.
