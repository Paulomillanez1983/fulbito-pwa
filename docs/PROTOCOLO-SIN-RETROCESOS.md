# Protocolo sin retrocesos

> **Qué resuelve.** Que corregir una parte de la app no desincronice ni haga retroceder otra.
>
> **Cómo se usa.** Antes de tocar nada: `npm run contratos && npm run drift`. Después de tocar:
> lo mismo, más `npm run qa:check`. Si tocás un archivo: `npm run contratos:impacto=<archivo>`.
>
> **Por qué existe.** No es teoría. Está escrito contra seis cosas que se midieron en este repo el
> 27/10/2026 y que están detalladas abajo con su número.

---

## 1. El diagnóstico medido

La app no se rompe por un bug. Se rompe porque **el mismo hecho está escrito en más de un lugar y
nadie arbitra cuál manda**. Eso produce seis grietas concretas:

| # | Grieta | Medición del 27/10/2026 |
|---|---|---|
| G1 | **Tres verdades del esquema**: las migraciones, la base tocada a mano, y el código. | 143 migraciones en el repo · **134 registradas** en la base · **9 aplicadas a mano** sin registro · **2 tablas** (`respaldo_entitlements_20261026`, `respaldo_tournament_pro_20261026`) que ninguna migración crea. |
| G2 | **El esquema no viaja con el código.** | Ningún workflow aplica migraciones. `README.md:72` documenta `supabase db push`, pero el CLI logueado no tiene acceso al proyecto (`docs/DRIFT.md:31`). Las aplica una persona en el SQL editor. |
| G3 | **Nada bloquea.** | Los 8 workflows de `.github/workflows/` escuchan solo `schedule` y `workflow_dispatch`: **ningún push ni PR ejecuta las 1.958 pruebas**. El único control real es el build de Vercel (typecheck). |
| G4 | **La regla vive dos veces.** | 18 reglas con copia en `lib/`, 7 entre endpoints, 5 en componentes. La más cara: "checkout demorado" son **20 min** (`lib/reserva-de-plaza.ts:51`) y **45 min** (`lib/health/conditions.ts:57`). |
| G5 | **El typecheck no mira la base.** | No hay `types/database.ts` generado. `lib/types.ts` (891 líneas) es escrito a mano. Una columna que no existe compila perfecto y falla en producción. |
| G6 | **Las pruebas auditan texto, no comportamiento.** | 1.635 asserts leen el código fuente y buscan cadenas. Detectan "alguien borró una guarda"; no detectan "la regla cambió de significado". |

**El síntoma que ve el usuario** (y que ya está pasando): el 27/10 producción corre `ae6adff`
—el HEAD— contra una base cuyo último registro de migración es del 16/10. Funciona sólo porque
alguien aplicó las 9 migraciones a mano y el esquema quedó igual. **La sincronía hoy es una
coincidencia, no una garantía**: nadie puede demostrarla, y el próximo que corra
`supabase db push` va a reintentar 9 migraciones que la base ya tiene.

---

## 2. El principio

**Un dato tiene un dueño. Todo lo demás se deriva de él o se verifica contra él. Nunca se
re-escribe.**

Se aplica igual a una columna, a un precio, a un permiso y a una etiqueta de pantalla:

| Dato | Dueño único | Todos los demás |
|---|---|---|
| Qué tablas y columnas existen | `supabase/migrations/` + la base | `supabase/catalogo.json` (medido), tipos, `docs/CONTRATOS.md` |
| Cuánto sale un plan | `billing_plan_settings` (base) | lo que muestra la UI, calculado desde ahí |
| Quién puede operar un torneo | `lib/tournament-access.ts` | cada endpoint y cada pantalla |
| Qué estado tiene un partido | `lib/estado-de-partido.ts` | fixture, placa, transmisión |
| Cuándo vence un checkout | un solo número, en un solo archivo | panel, barrido, correo |

Cuando aparece una segunda copia, hay tres salidas y solo tres: **se borra**, **se importa del
dueño**, o **se convierte en un test que compara las dos**. Lo que no se puede hacer es dejarla
ahí "porque funciona".

---

## 3. Las tres capas y la dirección única

```
        ┌──────────────────────────────────────────────┐
   3    │  Presentación   app/ · components/           │  no decide reglas, no escribe estados
        └───────────────▲──────────────────────────────┘
                        │  contratos: tipos, rutas, payloads
        ┌───────────────┴──────────────────────────────┐
   2    │  Contrato       lib/ · app/api/**/route.ts   │  una función por regla
        └───────────────▲──────────────────────────────┘
                        │  catálogo medido + tipos generados
        ┌───────────────┴──────────────────────────────┐
   1    │  Esquema        supabase/migrations/ + base  │  el único lugar que crea o cambia estructura
        └──────────────────────────────────────────────┘
```

**La flecha va en un solo sentido.** Un componente no define un precio; lo lee. Un route handler
no inventa un permiso; llama a la función que lo decide. Una migración no se escribe en el SQL
editor; se escribe en un archivo y se aplica desde ahí.

Cada vez que en este repo se rompió esa dirección, el síntoma apareció lejos de la causa:
`live_stream_permissions` escrito como techo en vez de piso (transmisión rota solo en Torneos),
la navegación de admin con dos reglas distintas, `anon` con sobre-permisos. Los tres están en
`AGENTS.md:26-33`, y los tres son la misma falla: **la regla estaba en el lugar equivocado**.

---

## 4. Las siete piezas (y en qué estado está cada una)

| # | Pieza | Estado | Comando |
|---|---|---|---|
| P1 | **Migración como única vía de cambio de esquema** | ❌ manual | `supabase db push` desde CI, o `psql` con `DATABASE_URL` |
| P2 | **Catálogo medido y versionado** (`supabase/catalogo.json`) | ✅ nuevo | `npm run catalogo` (necesita `SUPABASE_PAT`) |
| P3 | **Verificador de contratos** código ↔ base | ✅ nuevo | `npm run contratos` |
| P4 | **Verificador de drift** migraciones ↔ base | ✅ nuevo | `npm run drift` |
| P5 | **Mapa de contratos y de impacto** | ✅ nuevo | `npm run contratos:mapa` · `npm run contratos:impacto=lib/x.ts` |
| P6 | **CI que bloquea el merge** | ✅ nuevo | `.github/workflows/qa.yml` |
| P7 | **Un invariante ejecutable por regla** | ⚠️ parcial | `npm run test:security` (hoy: texto) |

### P2 · El catálogo medido

`supabase/catalogo.json` es una foto de la base: 72 tablas, 926 columnas, 92 funciones **con su
cuerpo**, 67 triggers, 391 constraints, 297 índices, 237 políticas, 134 migraciones registradas.
Se regenera con `npm run catalogo` y **se commitea**. Es el árbitro: contra esto comparan P3 y P4.

Sin este archivo, cualquier verificación es una deducción. Con este archivo, es una medición —
y el número queda fechado.

### P3 · Contratos: ¿el código pide algo que no existe?

```
$ npm run contratos
Fuente del esquema: catalogo.json (medido 2026-10-27)
Archivos analizados: 449

COLUMNA-INEXISTENTE (1)
  tournament_teams.id  ←  app/api/tournaments/[tournamentId]/route.ts

ENV-NO-DECLARADA (11)
  KICK_CLIENT_ID  ←  lib/kick-live.ts
  YOUTUBE_CLIENT_SECRET  ←  app/api/live/oauth/callback/route.ts
  …
```

Ese `tournament_teams.id` es real y vale como ejemplo de lo que la herramienta encuentra y el ojo
no: la tabla tiene clave primaria compuesta (`tournament_id, team_id`) y **no tiene columna `id`**.
El `select("id", { count: "exact", head: true })` de `app/api/tournaments/[tournamentId]/route.ts:47`
falla, y como la función devuelve `null` ante error, la comprobación previa a borrar un torneo
**nunca puede dar por vacío el torneo**. Un `npm run contratos` lo dice en un segundo.

Mira 449 archivos de `app/`, `lib/` y `components/` y cruza cuatro cosas: tabla, columna del
`select`, RPC, ruta `/api/`, variable de entorno. **Falla con exit 1**, así que corta el merge.

### P4 · Drift: ¿la base es lo que dicen las migraciones?

```
$ npm run drift
Migraciones: repo 143 · base 134
Migraciones del repo sin registrar en la base: 9
Funciones cuyo cuerpo difiere del archivo: 0
Tablas en la base que ninguna migración crea: 2
```

Compara existencia **y cuerpo de función**. Esto es lo que un conteo de tablas no ve: dos
funciones con el mismo nombre y distinta condición cuentan igual en un `count(*)` y hacen otra
cosa en producción. (`docs/DRIFT.md:117` ya advertía que ese era el límite del método anterior.)

### P5 · Impacto: ¿qué se rompe si toco esto?

```
$ npm run contratos:impacto=lib/reserva-de-plaza.ts
Toca 2 objeto(s) de base.
- tournament_teams también lo usa: 18 archivos
- payment_requests también lo usa: 21 archivos
Importan este archivo: 2 rutas
```

`docs/CONTRATOS.md` (generado) es la tabla completa: cada tabla con sus columnas, sus políticas
y **quién la toca**; cada RPC con **quién la llama**; cada ruta con **quién la consume**. Las que
dicen **nadie** son las que hay que mirar antes de borrar o de confiar.

### P6 · El candado

`.github/workflows/qa.yml` corre en cada push y cada PR: contratos, drift, mapa actualizado,
typecheck, `test:files`, `test:security`, `test:logic`. Un trabajo aparte (`vigia`) mide la base
una vez por día y avisa si alguien la tocó a mano, porque **ese es el cambio que no deja rastro
en git**.

### P7 · Un invariante por regla

El registro completo está en `lectura/05-tests.md` §1: 38 invariantes en imperativo, cada uno con
su archivo de test y la fecha del incidente. La regla para lo que venga: **el test se escribe
antes del arreglo, falla con el código viejo, pasa con el nuevo, y queda nombrando la regla, no
la función**.

---

## 5. El ciclo de cambio (8 pasos)

Esto es el protocolo. No hay atajos: cada paso que se saltea es una de las grietas de §1.

1. **Medir la línea de base.**
   ```
   npm run contratos ; npm run drift ; npm run typecheck ; npm run test:security ; npm run test:logic
   ```
   Anotar qué ya estaba en rojo. Sin esto no se puede distinguir "lo rompí yo" de "ya estaba".

2. **Declarar el cambio de contrato, antes de escribir código.**
   Una frase: *"cambia `X`; lo consumen `A`, `B`, `C`; ninguno se entera / hay que tocarlos"*.
   `npm run contratos:impacto=<archivo>` da la lista. Si la lista tiene más de 5 archivos, el
   cambio está mal recortado: se parte.

3. **Esquema primero, y aditivo.** Si hace falta un dato nuevo: migración que **agrega** (columna
   nullable, tabla nueva, valor de enum nuevo). Nunca en el mismo paso: `drop`, `rename`,
   `not null` sin default, cambio de tipo.

4. **Aplicar la migración y volver a medir.** `npm run catalogo && npm run drift`. La base y el
   repo tienen que decir lo mismo antes de escribir una línea de TypeScript. Si no coinciden, se
   arregla eso primero — es el paso que evita el 80 % de los retrocesos.

5. **Código tolerante a los dos mundos.** Lee la columna nueva si está, cae al valor viejo si no.
   Esto es lo que permite que el deploy de Vercel (1 minuto) y la migración (manual) **no tengan
   que ser simultáneos**.

6. **Un invariante nuevo**, en `tests/security/` si es una guarda de código o de permisos, en
   `tests/logic/` si es una regla pura. Falla antes, pasa después.

7. **Correr el candado completo.** `npm run qa:check`. Nada en rojo.

8. **Verificar en producción, no en el build.** `https://fulbitoarena.com.ar/api/version` tiene
   que devolver el SHA que acabás de pushear. "Vercel dijo Ready" no es una medición de que el
   código nuevo esté sirviendo.

---

## 6. La ventana donde nace todo retroceso: expandir y contraer

**El problema no es el cambio, es el instante.** Vercel despliega el código en un minuto; la
migración la aplica una persona, a mano, cuando puede. Durante ese rato hay dos versiones vivas:
código nuevo contra esquema viejo, o esquema nuevo contra código viejo. **Ese hueco es el que
rompe.**

La única forma de que un cambio de esquema no tenga ventana es partirlo en cuatro estados y
desplegar entre ellos:

| Estado | Esquema | Código | Cuándo se avanza |
|---|---|---|---|
| 1. **Expandir** | se agrega lo nuevo; lo viejo sigue | escribe en los dos, lee lo nuevo con caída a lo viejo | cuando el esquema ya está aplicado |
| 2. **Rellenar** | igual | un backfill copia lo viejo a lo nuevo | cuando el 100 % está copiado |
| 3. **Cambiar la lectura** | igual | lee solo lo nuevo | cuando pasó una semana sin errores |
| 4. **Contraer** | se borra lo viejo (**otra migración, otro deploy**) | ya no lo nombra | nunca en el mismo PR que el paso 1 |

**Ejemplo real de este repo, con el riesgo medido.** `tournaments.audience` se agregó el 27/10
con `not null default 'teams'` (`20261027000000_torneos_saben_a_quien_convocan.sql:24-42`). Es
aditivo y seguro. Pero la migración **no está registrada** en la base: si mañana alguien revierte
el código y queda el esquema nuevo, no pasa nada; si alguien revierte la migración y queda el
código nuevo, el `select` de `app/api/tournaments/route.ts` falla con `42703` y el listado de
torneos se cae entero. La asimetría es la que hay que ver: **el esquema puede ir adelante del
código sin romper; el código nunca puede ir adelante del esquema.**

**La regla operativa que sale de eso:**

> **El esquema se aplica siempre antes de desplegar el código que lo usa, y nunca se borra nada
> en el mismo deploy en que se deja de usar.**

Un `drop column` en el mismo PR que el cambio de código es un retroceso esperando la hora.

---

## 7. Quién manda en cada regla duplicada

Estas son las copias detectadas. **La columna "manda" es la decisión, no una observación.** Hasta
que se ejecute, la regla sigue teniendo dos dueños y el retroceso sigue disponible.

| Regla | Copia A | Copia B | Manda | Acción |
|---|---|---|---|---|
| Checkout demorado | `lib/reserva-de-plaza.ts:51` → 20 min | `lib/health/conditions.ts:57` → 45 min | **20 min** (es el que libera la plaza) | que `conditions.ts` importe la constante |
| Cancha PRO | `lib/venues/venue-health.ts:33` (entitlement) | `lib/venues/public-venue.ts:170` (galería + status) | **entitlement** | el badge público deja de decidir por su cuenta |
| Beneficio vigente | `lib/beneficios-de-equipo.ts:45` | `venue-health.ts:33`, `route.ts:101`, `route.ts:127` | `beneficios-de-equipo.ts` | las otras tres importan |
| Operar un torneo | `lib/tournament-access.ts:39` | `admin/match-results/review:57-83`, `live/score:287`, `draw:39`, `operar:95` | `tournament-access.ts` | los cuatro llaman; ninguno reescribe |
| Precio anual | `preference:24-28` (`validAmountForPlan`) | `subscription:92` (`amount !== plan.amount`) | `validAmountForPlan` | `subscription` usa la misma |
| "12 meses pagando 11" | `payment-plan-form-utils.tsx:110-119` | `arena-actions.tsx:1495,2382`, `payment-plan-forms.tsx:847,929,1305` | un solo formateador | cinco copias → una |
| Escudo del equipo | `teamBadgeImage` (piezas-partido) | `colorEquipo` (`draw-machine-canvas.tsx:65`), `dibujarEscudo` (`phone-broadcast.tsx:494`) | `teamBadgeImage` | el sorteo y el vivo lo reciben ya resuelto |
| Crear torneo es gratis | `lib/tournament-origin.ts:69` (nadie lo llama) | `app/api/tournaments/route.ts:268-287` | el route, hoy | **conectar** `origenDeAlta` o borrarlo: una regla escrita y no usada es peor que ninguna |
| Emisión de avisos | `lib/notifications/outbox.ts:11` ("nada fuera de este archivo") | 4 inserts directos (`payment-fulfillment.ts:892`, `admin/notifications:66`, `renewals:133`, `admin-emails-panel.tsx:291`) | `outbox.ts` | los cuatro pasan por el outbox o se documenta por qué no |
| Potencia de dos | `lib/draw.ts:75` | `lib/tournament-structure.ts:5` | `tournament-structure.ts` | `draw.ts` importa |
| Slug | 7 copias | — | `lib/payment-fulfillment.ts:74` (la que tiene fallback) | una función en `lib/`, siete llamadas |
| Distancia | `lib/professors.ts:305` | `lib/venues/public-venue.ts:109` | una sola haversine | se importa |
| Etiqueta de estado | `lib/estado-de-partido.ts:95` | `lib/fixture-por-fecha.ts:179` | `estado-de-partido.ts` | el fixture delega |
| Cupo ocupado | `lib/lugar-en-el-torneo.ts:21` | trigger `validar_cupo_de_la_copa` | **la base** | `lib` muestra lo que la base ya decidió |

---

## 8. Los cinco invariantes que faltan (en orden de costo)

1. **Un solo `11`.** El precio anual no está en la base: se multiplica ×11 en cinco lugares. Un
   test que prohíba `* 11` fuera del formateador único.
2. **Un solo `esCheckoutDemorado`.** Un test que prohíba un segundo `minutes:` de vencimiento.
3. **Un solo `puedeOperarTorneo`.** Un test que prohíba `organizer_id ===` en un route handler.
4. **Ninguna escritura a `user_roles` desde el cliente.** Hoy `arena-experience.tsx:4334` la
   escribe desde el navegador.
5. **Un solo `isActive` de beneficio.** Un test que prohíba `expires_at >` fuera de
   `beneficios-de-equipo.ts`.

Los cinco son del tipo que la suite actual **sí** puede expresar (prohibir una cadena en un
archivo), y son los que más incidentes explican.

---

## 9. Lo que hay que hacer esta semana, en este orden

| # | Tarea | Por qué primero | Riesgo si se saltea |
|---|---|---|---|
| 1 | **Registrar las 9 migraciones aplicadas a mano** (`insert into supabase_migrations.schema_migrations`) | Sin esto, `drift` va a gritar 9 para siempre y el grito se vuelve ruido | el día que haya drift real, nadie lo va a mirar |
| 2 | **Commitear `supabase/catalogo.json` + `qa.yml`** | Es lo que convierte todo esto en un candado | las pruebas siguen sin bloquear nada |
| 3 | **Crear el secreto `SUPABASE_PAT` y poner `npm run catalogo` en el vigía diario** | Detecta el cambio hecho a mano, que es el único que no deja rastro | la base se vuelve a ir 11 días adelante |
| 4 | **Unificar los 20 vs 45 minutos** | Es el que ya está produciendo plazas liberadas antes de tiempo | cobros y liberaciones que no cierran |
| 5 | **Conectar o borrar `tournament-origin.ts`** | Regla escrita, no usada: el próximo que la lea va a creer que rige | se "arregla" el archivo equivocado |
| 6 | **Generar `types/database.ts` y tipar el cliente** | Convierte el typecheck en detector de drift (G5) | el error sigue apareciendo en producción |

El paso 1 es el único que escribe en la base. Se hace **una vez**, con el SQL a la vista, y queda
como migración de libro (`20261027_registrar_migraciones_aplicadas.sql`) para que el repo cuente
la misma historia que la base.

---

## 10. Cómo se corre todo

```
npm run contratos                  # código ↔ base: tablas, columnas, RPC, rutas, env
npm run drift                      # migraciones ↔ base: registro, objetos, cuerpos
npm run contratos:mapa             # regenera docs/CONTRATOS.md
npm run contratos:impacto=lib/x.ts # qué se rompe si toco ese archivo
npm run catalogo                   # vuelve a medir la base (SUPABASE_PAT)
npm run qa:check                   # todo: tipos, contratos, drift, las tres suites, e2e
```

Salidas: 0 = en sincronía. 1 = hay algo desincronizado, y el detalle dice qué archivo y qué objeto.

---

## 11. Límites de este protocolo

Lo que **no** cubre, dicho para que no se confunda con una garantía:

- **No prueba comportamiento.** Verifica que el código pida cosas que existen, no que haga lo
  correcto con ellas. Para eso está el invariante de comportamiento (§5.6), que hay que escribir.
- **No reemplaza la prueba en el teléfono.** Una pantalla se mira en el teléfono (`AGENTS.md:194`).
- **El mapa de impacto es por tabla, no por columna.** Un archivo que lee `teams.name` aparece
  igual que uno que lee `teams.id`.
- **El catálogo es una foto.** Vale hasta la próxima medición; por eso el vigía diario.
- **No decide las reglas de negocio.** §7 propone quién manda en cada duplicado; la decisión es
  del dueño del producto. El protocolo sólo garantiza que, una vez decidido, no vuelva a haber
  dos.
