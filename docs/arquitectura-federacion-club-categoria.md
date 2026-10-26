# Arquitectura: federación → club → categoría (y quién paga)

**Decisión de arquitectura · 26/10/2026**

## 1. El error de modelado

Hoy «equipo» hace **dos trabajos a la vez**: es la categoría que compite (Sub-15, Primera,
Femenino) **y** es la unidad que paga. Y «club» no es una entidad de primera clase: aparece como un
`organizationId` suelto que a veces viaja en el body y a veces no.

Ese nudo es la causa de que el cobro esté repartido en cuatro lugares (formulario, ruta, candado de
invitaciones, copy de la consola). Mientras «equipo» signifique dos cosas, cada pantalla va a tener
una opinión distinta sobre quién paga.

## 2. El modelo correcto: tres niveles, no dos

```
organizations          (federación / liga / club / escuela / profesor / cancha)
   └─ parent_id        una federación contiene ligas; una liga contiene clubes
teams                  (categoría de un club: división, edad, género)
   └─ organization_id  el club al que pertenece
   └─ category         Sub-15, Primera, Femenino...
tournaments
   └─ audience         'clubs' | 'teams'   ← el nivel al que convoca
```

**La pieza que falta y que ordena todo: `tournaments.audience`.**

- Una **federación o liga** crea un torneo con `audience = 'clubs'`. Convoca **clubes**. El club se
  inscribe y después presenta sus categorías.
- Un **club, cancha o profesor** crea un torneo con `audience = 'teams'`. Convoca **equipos**
  directamente, como funciona hoy el barrial.

Es exactamente lo que describiste: la federación invita clubes, el club invita a sus equipos, y las
categorías son los equipos.

## 3. Quién paga, en una sola frase

> **Se paga por inscribir un EQUIPO (una categoría) en un torneo. No se paga por crear un torneo, ni
> por inscribir un CLUB.**

- Crear torneo: **gratis para todos los roles**, sin excepción. Federación, liga, club, escuela,
  profesor, cancha, usuario común.
- Inscribir un **club** en un torneo `audience='clubs'`: **gratis**. Es el afiliado, no el competidor.
- Inscribir un **equipo/categoría**: **`team_pro` sobre ese equipo**, con `target_id` = ese equipo.
  Es el único 402 posible en todo el flujo.
- Un club **no puede ser** `target` de un `team_pro`: el beneficio es de la categoría.

`tournament_pro` **sale del catálogo**. Si crear y convocar son gratis, no hay nada que vender ahí.
Se conserva `admin_grant` sólo como marca de auditoría de quién habilitó qué.

## 4. Las cinco invariantes que hay que blindar con tests

Esto es la respuesta concreta a «arreglo una cosa y se rompe otra»: no se blinda con copy, se blinda
con una matriz que recorre roles reales y falla antes del deploy.

| # | Invariante |
|---|---|
| **I1** | Crear un torneo **nunca** pide pago, para ningún rol (admin, federación, liga, club, escuela, profesor, cancha, usuario común) |
| **I2** | Inscribir un **club** en un torneo `audience='clubs'` nunca pide pago |
| **I3** | Inscribir un **equipo** exige `team_pro` con `target_id` = ese equipo — el único 402 del flujo |
| **I4** | Un club nunca es `target_id` de un `team_pro` |
| **I5** | Borrar un club borra sus equipos y los beneficios de esos equipos (extiende el cascade de `teams` que ya existe) |

La matriz se escribe como test de comportamiento, no como búsqueda de strings. Hoy las guardas
comprueban que exista una frase en un archivo; por eso un cambio de frase pasa y el comportamiento se
rompe.

## 5. Por qué esto resuelve el problema de fondo

El cobro queda en **un solo borde**: la inscripción de un equipo. Los otros tres lugares donde hoy se
decide «quién paga» desaparecen:

1. ~~el formulario manda `commercialMode`~~ → el servidor decide por hechos, nunca el cliente;
2. ~~default `paid_tournament_pro`~~ → el default es gratis, y el cobro vive en la inscripción;
3. ~~candado `tournament_pro` para invitar~~ → ya eliminado (`3f17717`);
4. ~~copy «Crear torneo Pro»~~ → se va con el plan.

Y la regla deja de depender de que cada pantalla se acuerde: si el servidor no cobra al crear, ninguna
pantalla puede cobrar al crear.

## 6. Qué hay que leer antes de escribir una sola línea de DDL

Ya existen en el repo `lib/club-teams.ts`, `lib/categories.ts`, `lib/team-category-input.ts` y
`lib/rol-predeterminado.ts`. **Parte de este modelo puede estar ya construido.** La migración tiene
que adaptarse a lo que hay, no al revés: primero se leen esos cuatro archivos y el esquema vivo de
`organizations`, `teams` y `tournaments` (`pg_get_functiondef` / `information_schema`), y recién
después se decide qué falta de verdad.

Si `teams.organization_id` y `teams.category` ya existen, esta migración es mucho más chica de lo que
parece: sería agregar `tournaments.audience`, sacar `tournament_pro` del catálogo, y escribir la
matriz.

## 7. Lo que esta decisión NO afirma

- **No afirma que hoy un club pague al crear.** Lo medido es que el admin no paga (`admin_grant`). El
  resto de los roles depende de lo que mande el navegador; eso está sin verificar rol por rol y es
  precisamente lo que la matriz tiene que cerrar.
- **No propone DDL todavía.** Antes hay que leer lo que ya existe (§6).
- **No toca el cobro de los equipos.** `team_pro` queda igual: es el ingreso, y es el único.
