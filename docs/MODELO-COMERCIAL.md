# Modelo comercial — la regla, y donde vive en el código

**Escrito el 15/10/2026, con las palabras del dueño.** Hasta hoy esta regla sólo existía repartida en comentarios de código. Por eso se borró una copia que era **correcta** (ver "El error que este documento evita").

---

## La regla

> Funciona de la siguiente forma: clubes, federaciones y escuelas pueden crear torneos gratuitos e invitar a equipos. Los equipos son los que pagan. El creador del equipo es el que paga. Cuando el creador del equipo paga, el creador del equipo invita a sus jugadores gratis. Los jugadores son pro con carga de foto completa, pero ya que el creador del equipo ya pagó por el equipo, los usuarios jugadores pueden crear todas sus fichas gratuitas.

---

## Quién paga qué

| Quién | Qué paga | Evidencia |
|---|---|---|
| **Institución** (club, federación, escuela) | Nada por **crear torneos**. Bonifica con el plan activo | `lib/tournament-bonus.ts:38-40` |
| **Cancha PRO** | Su plan; bonifica los torneos que organiza | `lib/tournament-bonus.ts:22`, `:164` |
| **Profesor / Escuela** | `professor_pro`; bonifica sus torneos | `lib/tournament-bonus.ts:23` |
| **Equipo** | **`team_pro`. Es el ingreso.** | `lib/payments.ts` |
| **Jugador** | **Nada, nunca.** Su ficha es Pro porque el equipo pagó | `components/arena-actions.tsx:2213` |

**`team_pro` NO bonifica la creación de torneos, jamás.** Está en `PLANES_QUE_NO_BONIFICAN` (`lib/tournament-bonus.ts:71`) y la razón está escrita: *"un equipo es un plantel, no una institución"*. No es una lista de exclusiones que alguien pueda olvidar — es una regla que nunca consulta `team_pro`. Eso es deliberado y **no se toca**.

---

## Dónde "gratis" es correcto, y dónde está prohibido

Esta es la distinción que hoy me hizo borrar una copia correcta. **"Gratis" no está prohibido: está prohibido prometer gratis lo que cuesta.**

### Es correcto, y se dice (no borrar)

| Copia | Dónde |
|---|---|
| "En modo gratis cargas nombre, dorsal y apodo; la foto se habilita si el club activa Equipo Pro" | `lib/use-team-player-invite.ts:66`, `:102` |
| "Invitá a tus jugadores (gratis)" | `components/invitacion/wizard-de-acceptacion.tsx:1784` |
| "Crear mi equipo gratis" | `app/e/[slug]/page.tsx:168` |
| "Fotos bloqueadas en modo gratis" | `components/arena-actions.tsx:2213` |
| "Equipo gratis" como estado del equipo sin Pro | `components/arena-experience.tsx:2182`, `components/payment-tournaments-panel.tsx:373` |
| "Cancha gratis muestra ubicacion, nombre y WhatsApp" | `components/payment-console-head.ts` |
| "Los clubes si pueden crear torneos gratis" | `docs/UX-INVITACION.md`, principio 2 |

**El criterio:** describen lo que el jugador o el organizador **no** paga (su ficha, invitar al plantel, crear un torneo). Todas son verdaderas.

### Está prohibido

1. **Prometer que competir es gratis.** El defecto medido: la placa de la invitación usaba `SIN_CUOTA` ("Sin cuota (bonificado)") como gancho y le decía "bonificado" a algo que cuesta plata. El dueño lo rechazó de plano. Corregido — ver `wizard-de-acceptacion.tsx:345-348`, `:436-439`, `:453`.
2. **Llamar "bonificado" a lo que cuesta.** Misma fuente.
3. **Mostrar un camino "gratis" como ELECCIÓN de plan** en el cobro del equipo. `tests/security/alta-equipo-cuatro-pasos.test.mjs:317` exige que la palabra no aparezca en el asistente de alta.

---

## Por qué el equipo se crea sin pagar, y la pared está en competir

Es una decisión de densidad, y está escrita: un equipo **sólo juega si hay rivales**. Si para que un equipo exista hubiera que pagar primero, la demanda no entraría y el producto no tendría con qué jugar. Por eso la pared está **en la puerta del torneo**, no en la puerta de la creación: la inscripción devuelve HTTP 402 `team_pro_required` si el equipo no tiene Pro.

Ver `tests/security/no-free-teams.test.mjs`.

---

## La limitación conocida, y dónde se arregla

**Hoy la base no distingue club de escuela de federación.** Las tres son una fila de `professors` que tiene equipos colgando (`teams.organization_id -> professors(id)`, migración `20260929150000`), y la tabla no tiene `kind` ni `type`. Por eso las tres comparten el mismo camino: *"una institución con el plan activo bonifica los torneos que organiza"*.

**Cuando exista la columna que las distinga, hay UN solo lugar donde leerla:** `bonificaCrearTorneo` en `lib/tournament-bonus.ts:139`. Inventar esa distinción antes sería inventar datos que no existen.

---

## El error que este documento evita

El 15/10/2026 vi `"En modo gratis"` en el mensaje de WhatsApp que el DT le manda a un jugador, lo leí como violación del principio 2 de `docs/UX-INVITACION.md` —*"Prohibido prometer gratis sobre equipos"*— y lo borré.

Estaba mal: esa copia describe **la ficha del jugador**, no promete competir, y el jugador efectivamente no paga nada. La edición se revirtió.

**La causa no fue leer mal una línea: fue que la regla no estaba escrita.** El principio 2 dice "prohibido prometer gratis sobre equipos" y se puede leer como "prohibido decir gratis en cualquier lado donde haya un equipo". Este documento cierra esa ambigüedad con el criterio explícito: **está prohibido prometer gratis lo que cuesta; decir lo que no cuesta es obligatorio.**
