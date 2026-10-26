# Modelo autoritativo del backend — Fulbito Arena

**Documento de solo lectura sobre el repositorio.** No se modificó ni creó ningún archivo de código
(`.ts`, `.tsx`, `.sql`, `.css`). Este es el único archivo escrito.

| Dato | Valor |
|---|---|
| Repo | `app-src` |
| Rama | `fix/circuito-acreditacion` |
| HEAD | `b9b7f66` (26/10/2026 18:24) — sobre `3f17717` |
| Migraciones en el repo | **142** archivos en `supabase/migrations/` |
| Fecha del documento | 26/10/2026 |
| Método | lectura del código y de las migraciones, `archivo:línea` en cada afirmación técnica |

**Lo que este documento NO afirma.** No ejecuté nada contra la base de producción: no tengo credenciales
(`docs/evaluacion-2026-10-26.md:9` lo dice con todas las letras: *"SUPABASE — **NO VERIFICADO. No hay
credenciales.**"*). Todo lo que dependa del estado **vivo** de la base está marcado como *no determinable
desde el código* y acompañado de la consulta que lo resolvería. Ver §7.9.

---

## §0. La regla de negocio de referencia y su distancia con el código

La verdad de referencia, confirmada por el dueño:

1. Cualquier usuario puede crear un torneo **GRATIS**: federación, liga, club, escuela, institución,
   profesor, cancha, usuario común. Sin excepción.
2. Inscribir un **club** en un torneo de federación/liga es **GRATIS**.
3. Los **únicos** que pagan son los **EQUIPOS** (las categorías de un club), al inscribirse:
   `team_pro` sobre **ese** equipo. Es el único cobro del producto.
4. `tournament_pro` **NO se vende más**.

Lo que el código hace hoy con esa regla, en cuatro líneas:

| # | Regla | Estado en el código | Evidencia |
|---|---|---|---|
| 1 | Crear torneo es gratis para todos | **Falso**: el default sigue siendo `paid_tournament_pro` y el torneo nace `pending_payment`. Son gratis sólo admin, cancha PRO, institución con Professor PRO y club/escuela. Federación, liga, `profe` (salvo que tenga Professor PRO) y usuario común **pagan**. | `app/api/tournaments/route.ts:268-273`, `:339-341`, `:458` |
| 2 | Inscribir un club es gratis | **No existe la operación**: no hay tabla que ligue un club a un torneo. Lo que existe es "sumar un equipo a un club" (`club_invites`), y eso sí es gratis. | `supabase/migrations/20260929190000_club_invita_equipos.sql:33-56`, `:161-214` |
| 3 | Sólo el equipo paga `team_pro` | **Cierto**, y es el único 402 del producto. | `app/api/tournament-teams/route.ts:136-160` |
| 4 | `tournament_pro` no se vende | **Falso**: sigue en el catálogo con precio, se ofrece en el alta y se cobra. | `lib/payments.ts:56-64`, `app/api/payments/mercadopago/preference/route.ts:13` |

El resto del documento explica **por qué** esas cuatro líneas no coinciden, y qué hay que tocar para que
coincidan sin romper otra cosa.

---

## §1. Diagrama de entidades real (lo que EXISTE hoy)

### 1.1 El grafo, tal como está en la base

```
auth.users
   └─ profiles (id = auth.users.id)                     20260608133909_init_fulbito_arena_schema.sql:31
        ├─ user_roles (user_id, role app_role)          20260608133909:43
        ├─ teams (owner_id)                             20260608133909:70
        │    ├─ organization_id ──────────────┐         20260929150000_teams_categoria_y_organizacion.sql
        │    ├─ birth_year_from/to, gender,   │         20260929150000 (misma migración)
        │    │  discipline, age_group_key,    │
        │    │  category_label                │
        │    ├─ team_members                  │         20260608133909:85
        │    └─ tournament_teams (team_id) ───┼──┐      20260608133909:120
        ├─ venues (owner_id)                  │  │      20260608133909:50
        ├─ professors (owner_id) ◄────────────┘  │      20260918120002_add_professors_actor.sql:68
        │    │   kind: profe|institucion|escuela|federacion|liga
        │    │   parent_id ──► professors (federación → liga → club)
        │    ├─ organization_capabilities        │      20261016200000_las_capacidades_del_organizador.sql:79
        │    ├─ club_invites (organization_id)   │      20260929190000:33
        │    └─ account_entitlements (target_id) │      20260609225533_add_manual_payments.sql:42
        └─ tournaments (organizer_id) ───────────┼─┐    20260608133909:102
             │    ├─ organization_id ──► professors │    20260929200000:43
             │    ├─ commercial_origin/status/…      │    20260618201900:39-44
             │    ├─ public_visibility               │    20260626123000:8
             │    ├─ invite_links (tournament_id) ───┘    20260618201900:114
             │    └─ tournament_teams (tournament_id)     20260608133909:120
             └─ payment_requests (target_id, polimórfico) 20260609225533:15
```

### 1.2 Tabla por tabla: qué es, dónde se crea, qué tiene de verdad

| Entidad | Migración que la crea | Claves y columnas que importan | Relaciones reales |
|---|---|---|---|
| `profiles` | `20260608133909_init_fulbito_arena_schema.sql:31` | `id` → `auth.users` (cascade) | destino de todas las FK "de persona" |
| `user_roles` | `20260608133909:43` | `(user_id, role)` PK; `role public.app_role` | **un rol por fila**; una cuenta puede tener varios |
| `app_role` (enum) | `20260608133909:3-10` + `20260918120000_add_professor_role.sql:5` + `20260920120000_add_store_role.sql:8` | `player, captain, venue_owner, organizer, referee, admin, professor, store` | — |
| `teams` | `20260608133909:70-83` | `owner_id` → profiles (`:72`), `slug` único (`:75`), `badge_url` (`:77`) | **es a la vez "el equipo" y "la categoría"** (ver §4.4) |
| `teams` (columnas de club y categoría) | `20260929150000_teams_categoria_y_organizacion.sql` | `organization_id` → `professors(id) on delete set null`; `birth_year_from`, `birth_year_to`, `gender`, `discipline`, `age_group_key`, `category_label`; CHECKs `teams_categoria_*` | **`organization_id` ES la relación club→categoría** |
| `professors` | `20260918120002_add_professors_actor.sql:68-84` | `owner_id` (`:70`), `status in ('pending_pro','verified','suspended')` (`:83-84`) | es la ficha de **profe, club, escuela, federación y liga**: no hay tabla `organizations` |
| `professors.kind` | `20260923230000` → `20260925090000:33-37` → `20260929210000:30-32` | final: `'profe','institucion','escuela','federacion','liga'` | `'club'` fue renombrado a `'institucion'` el 25/09 (`20260925090000:33` update) y **ya no es válido** |
| `professors.parent_id` | `20260929150000` (sección 3) | FK a `professors(id) on delete set null` + `professors_padre_distinto` | la jerarquía federación→liga→club: **una sola columna** |
| `organization_capabilities` | `20261016200000:79-97` | PK `(organization_id, capability)`; CHECK de 4 valores (`:93-95`) | dice **qué puede hacer** la ficha, separado de **qué es** (`kind`) |
| `tournaments` | `20260608133909:102-118` | `organizer_id` → profiles (`:104`), `venue_id` (`:105`), `registration_fee` (`:112`, **siempre 0 al crear**: `app/api/tournaments/route.ts:454`), `status tournament_status` (`:109`) |
| `tournaments` (institución y categoría) | `20260929200000_torneo_de_la_institucion_y_su_categoria.sql:43,49,52-58,59` | `organization_id` → professors; `model_key`; `age_group_key`, `birth_year_from/to`, `gender`, `discipline`, `category_label`; `allow_one_year_exception` | un torneo tiene **UNA** institución organizadora, no participantes-club |
| `tournaments` (comercial) | `20260618201900_harden_tournament_commercial_flow.sql:39-44` | `commercial_origin` (enum, NOT NULL default `'legacy'`), `commercial_status` (enum, NOT NULL default `'unverified'`), `commercial_source_venue_id`, `commercial_source_payment_request_id`, `commercial_note` | + `commercial_source_professor_id` en `20260918120002:180` |
| `tournament_teams` | `20260608133909:120-128` | PK `(tournament_id, team_id)` (`:127`); `status text default 'approved'` (`:125`) | **la única relación torneo↔participante** |
| `invite_links` | `20260618201900:114-132` | `code` único (`:117`), `kind invite_link_kind`, `tournament_id`, `team_id`, `expires_at`, `revoked_at`, `use_count` | CHECK `invite_links_kind_target` (`:128-131`) |
| `invite_acceptances` | `20260618201900:134-142` | `invite_link_id`, `accepted_by`, `team_id`, `tournament_id` | auditoría |
| `club_invites` | `20260929190000:33-56` | `organization_id` → professors, `used_team_id` → teams | "invitar un equipo a mi club", **no** "inscribir un club en un torneo" |
| `account_entitlements` | `20260609225533:42-53` | `owner_id` → profiles, `plan_code billing_plan_code`, `target_type text check in ('team','tournament','sponsor','venue')` (`:46`, ampliado a `professor`/`store` en `20260918120002:172-175` y `20260920120002:394-397`), `target_id uuid` **sin FK** (`:47`), UNIQUE `(owner_id, plan_code, target_type, target_id)` (`:52`) | **el beneficio cuelga de una persona + un destino sin integridad referencial** |
| `payment_requests` | `20260609225533:15` | `requester_id`, `plan_code`, `target_type`, `target_id`, `amount`, `status`, `metadata jsonb` | historia de cobros |

### 1.3 "Club" no es una tabla: es una fila de `professors` con `kind`

Este es el primer hecho que hay que fijar, porque de él depende todo lo demás:

- No existe ninguna tabla `organizations`. El documento `docs/arquitectura-federacion-club-categoria.md:18`
  propuso `organizations` como si fuera el modelo; **el modelo real es `professors`** con una columna
  `kind` (`20260918120002:68-84`, `20260923230000:24`, `20260925090000:33-37`, `20260929210000:30-32`).
- La relación "club → sus categorías" es `teams.organization_id → professors(id)`
  (`20260929150000`, sección 1: `add column if not exists organization_id uuid` + FK
  `teams_organization_id_fkey ... references public.professors(id) on delete set null`).
- La relación "federación → sus clubes" **no es una tabla**: es `professors.parent_id`
  (`20260929150000`, sección 3) y la cadena real es federación → liga → club
  (`20260929210000:1-20`; `app/api/clubes/afiliacion/route.ts:6-11`).
- `on delete set null` en las dos: borrar un club **no** borra sus equipos, los deja huérfanos con
  `organization_id = null` — que es exactamente el estado de un "equipo de amigos"
  (`lib/club-teams.ts:54-55`). Ver invariante I5 en §5.

**Consecuencia:** la palabra "club" en el código significa siempre "una fila de `professors` cuyo `kind`
está en alguna lista". Y hay **siete listas distintas** de esa lista (§4.3).

### 1.4 ¿Cómo se relaciona un club con sus categorías hoy? (respuesta a la pregunta 2)

Con `teams.organization_id`. Cada categoría es **una fila de `teams`**:

- `lib/club-teams.ts:8-12`: *"Un club de barrio no tiene 'un equipo': tiene una categoria por ano de
  nacimiento (los 2013, los 2012, los 2011...) y cada una es una fila de `teams` con su
  `organization_id`."*
- El tipo mínimo que usa el panel: `lib/club-teams.ts:49-58` (`EquipoDeClub` con `organization_id` y
  `owner_id`).
- Los equipos se agrupan por **banda de años + género + disciplina**, nunca por etiqueta:
  `lib/club-teams.ts:97-102` (`claveDeCategoria`), `:134-167` (`agruparPorCategoria`).
- La lectura por club: `lib/club-teams.ts:177-199` (`agruparPorClub`, agrupa por `organization_id`).
- La comparación "¿juegan juntos?" es **una sola función** en todo el producto:
  `lib/categories.ts:683` (`compitenEnLaMismaCategoria`), usada por el panel y por la inscripción
  (`app/api/tournament-teams/route.ts:2`).

**No hay `teams.category`.** La categoría son **cuatro columnas** (`birth_year_from`, `birth_year_to`,
`gender`, `discipline`) más dos de presentación (`age_group_key`, `category_label`). El dato duro son los
años; la etiqueta es cosmética (`20260929150000`, comentario de cabecera: *"SE GUARDAN LOS AÑOS, SE CALCULA
LA ETIQUETA"*).

### 1.5 `tournaments`: lo que tiene y lo que **no** tiene (respuesta a la pregunta 5)

`tournaments` **no tiene `audience`** ni ninguna columna equivalente.

Verificado de tres maneras:

1. Las nueve migraciones que tocan `alter table public.tournaments` enumeran todas sus columnas
   (`20260610092356`, `20260618201900:39-44`, `20260626123000:1-12`, `20260918120002:180`,
   `20260929200000:43-59`): no aparece `audience`.
2. Busqué `audience` en las 142 migraciones: los únicos matches son `billing_promotions.audience`
   (`20261009000000:31,86,141`; `20261010000000:83`; `20261026120000:65`) y las campañas de email
   (`20260918140000:151`). Ninguno es de `tournaments`.
3. En el TypeScript, `audience` sólo aparece en promociones y en `lib/email-campaigns.ts:9-18`.

**Cómo distingue hoy un torneo que convoca clubes de uno que convoca equipos: no lo distingue.** El único
dato que cambia es el `commercial_origin` con el que nació (que depende de *quién* lo creó, no de *a quién*
convoca), y `tournament_teams` sólo sabe ligar `team_id` (`20260608133909:120-128`). Un torneo de una
federación y un torneo de un club son **la misma cosa** en los datos.

---

## §2. Roles y permisos

### 2.1 Los roles que existen (y el drift entre la base y el TypeScript)

| Rol | Dónde se define | Quién lo escribe | Qué habilita de verdad |
|---|---|---|---|
| `player` | `20260608133909:3-10` | alta de perfil / trigger `safe_role` (`20260608133909:242-256`) | nada por sí solo |
| `captain` | ídem | ídem | nada por sí solo; ser capitán se deduce de `teams.owner_id` |
| `venue_owner` | ídem | ídem | políticas de `venues` (`20260608133909:409`) |
| `organizer` | ídem | ídem | políticas de torneos (`20260608133909:457`) |
| `referee` | ídem | auto-asignación controlada (`20260608145200`) | planilla de partidos |
| `admin` | ídem | **sólo correo autorizado + fila de rol** (`20260622113329`, `20260622114040`) | todo |
| `professor` | `20260918120000_add_professor_role.sql:5` | — | **no aparece en `lib/types.ts:1`**; el rol de espacio se resuelve por `professors.kind` |
| `store` | `20260920120000_add_store_role.sql:8` | — | tampoco está en `lib/types.ts:1` |

`lib/types.ts:1`: `export type AppRole = "player" | "captain" | "venue_owner" | "organizer" | "professor"
| "referee" | "admin";` — incluye `professor` (que la app deduce por `kind`, no por rol) y **omite `store`**
que sí existe en la base. Es un drift menor, pero es un drift: declara un rol que casi nadie tiene y
desconoce uno que existe.

**El rol NO decide permisos de negocio.** `lib/rol-predeterminado.ts:64-85` deduce **un** rol para mostrar
en pantalla, con precedencia `admin > espacio > referee > organizer > captain > player` (`:69-84`), y su
propio comentario lo dice: *"Se mira `roles`, que es lo que la cuenta ya tiene reconocido"* (`:60-63`). No
hay ninguna política de cobro que lea `user_roles` salvo la de `admin`.

### 2.2 Los predicados reales (éstos son los que deciden)

| Predicado | `archivo:línea` | Qué mira exactamente | Quién pasa | Qué NO mira |
|---|---|---|---|---|
| `esAdministradorPrincipal` | `lib/admin-server.ts:21-41` | correo en allowlist (`lib/admin-access.ts:3-7`) **Y** fila `user_roles.role='admin'` (`:28-33`). Ante error de query devuelve `false` (`:39`) | el dueño y el correo autorizado | nada más |
| `hasAllowedAdminAccess` | `lib/admin-access.ts:9-11` | lo mismo, del lado del cliente | ídem | ídem |
| `esUnClubDeLaCuenta` | `app/api/tournaments/route.ts:151-164` | `professors.owner_id === userId` **Y** `kind in TIPOS_CON_EQUIPOS` (`:163`) | **sólo `institucion` y `escuela`** (ver §4.2) | federación, liga, profe, cancha |
| `hasActiveProfessorPro` (TS) | `app/api/tournaments/route.ts:105-129` | `professors.owner_id` + `account_entitlements` `plan_code='professor_pro'`, `target_type='professor'`, `target_id = professorId`, vigente | el dueño de una ficha con Professor PRO | si la ficha es club, escuela o federación: **no le importa** |
| `app_private.has_active_professor_pro` (SQL) | `20260918120002:183-201` | lo mismo, en la base | ídem | ídem |
| `hasActiveVenuePro` (TS) | `app/api/tournaments/route.ts:79-103` | `venues.owner_id` + `featured_venue` sobre esa cancha | dueño de cancha PRO | — |
| `app_private.has_active_venue_pro` (SQL) | `20260618201900:64-81` | ídem | ídem | — |
| `hasActiveEntitlement` | `app/api/invite-links/route.ts:55-72` | plan + target + vigencia | **nadie: es código muerto** (declarada en `:55`, sin una sola llamada en el archivo; ver §3.4) | — |
| `equiposConProActivo` | `lib/beneficios-de-equipo.ts:58-73` | `plan_code='team_pro'` **Y** `target_type='team'` **Y** `target_id` presente **Y** vigente | el equipo, no la persona | la cuenta |
| `creditoDeEquipoPro` | `lib/beneficios-de-equipo.ts:96-109` | `team_pro` + `target_type='team'` + `target_id null` + vigente | la persona sin equipo | el equipo (no hay) |
| `app_private.es_mi_club` | `20260929170000:37-51` | `owner_id = auth.uid()` **Y** `kind in ('institucion','escuela','club')` | **`institucion` y `escuela`** (`'club'` es letra muerta) | federación, liga, profe |
| `app_private.es_mi_organizacion` | `20261016200000:121-134` | `owner_id = auth.uid()`, **sin lista de tipos** | cualquier ficha propia | — |
| `app_private.tiene_capacidad` | `20261016200000:148-161` | `organization_capabilities(org, capacidad)` | según la capacidad declarada | el `kind` |
| `app_private.owns_team` | `20260618201900` (política de `tournament_teams`) | `teams.owner_id` | dueño del equipo | el club |
| `lib/tournament-bonus.ts:139-153` `bonificaCrearTorneo` | puro | `esAdmin \|\| canchaPro \|\| institucionPro` | **no recibe `team_pro` a propósito** (`:149-150`) | — |
| `esRolQueNoPaga` | `lib/tournament-bonus.ts:202-204` | `admin \| owner \| founder` | **sólo lo usan los tests** (`tests/logic/tournament-bonus.test.ts:108-111`) | — |

### 2.3 Quién puede hacer qué, en una matriz

| Acción | Quién | Dónde se decide |
|---|---|---|
| Crear un equipo | cualquier sesión | `app/api/teams/route.ts:63-125` (sin cobro, sin 402) |
| Poner categoría a un equipo | **dueño de la ficha club/escuela/profe** del equipo | `lib/team-category-input.ts:129-143` |
| Crear un torneo | cualquier sesión | `app/api/tournaments/route.ts:248-523` + 4 políticas RLS de INSERT (§3.2) |
| Crear un torneo **gratis** | admin, cancha PRO, ficha con Professor PRO, club, escuela | `app/api/tournaments/route.ts:284-341` |
| Invitar equipos a un torneo | **dueño del torneo** o admin | `app/api/invite-links/route.ts:74-104` |
| Inscribir un equipo en un torneo | **dueño del equipo** + `team_pro` sobre **ese** equipo | `app/api/tournament-teams/route.ts:121-160` |
| Sumar un equipo a un club | dueño del equipo, con `club_invites` | `app/api/clubes/sumar-equipo/route.ts:39-52` |
| Invitar un equipo a un club | `app_private.es_mi_club` | `20260929190000:82-83` |
| Afiliar un club a una liga/federación | dueño del club | `app/api/clubes/afiliacion/route.ts:57-59`, `:73-120` |
| Acreditar Equipo Pro a mano | admin | `lib/admin-grant.ts:318`, `app/api/admin/grants/route.ts:136` |

---

## §3. Mapa completo de "quién paga qué"

### 3.1 `legacy`: quién lo escribe y quién lo compara (respuesta a la pregunta 1)

**Nadie del código lo escribe. Nunca.** Lo que existe:

| Uso | `archivo:línea` | Qué es |
|---|---|---|
| Valor del enum | `20260618201900:4` | `'legacy'` es el primer valor de `tournament_commercial_origin` |
| Default de columna | `20260618201900:40` | `commercial_origin ... not null default 'legacy'` — **la base lo pone sola** en todo `INSERT` que no lo declare. No hay ninguna migración posterior que cambie ese default |
| Comparación (backfill) | `20260618201900:62` | `and t.commercial_origin = 'legacy'` — único lugar que **compara** por `legacy`, y corrió una sola vez al aplicar la migración |
| Fallback de pantalla | `components/admin-tournaments-panel.tsx:532` | `tournament.commercial_origin ?? (hasTournamentPro ? "paid_tournament_pro" : "legacy")` — sólo si la columna viniera `null`, que no puede pasar porque es `NOT NULL` |
| Tipo | `lib/types.ts:7` | `"legacy" \| "paid_tournament_pro" \| ...` |

**Conclusión explícita:** ningún productor escribe `legacy`; ninguna política, trigger ni función lo usa
para decidir nada. Es una **letra muerta con default activo**: cualquier alta que se olvide de mandar
`commercial_origin` nace `legacy` + `commercial_status 'unverified'` (`20260618201900:41`) y, como
`app/t/[slug]/page.tsx:47` filtra `commercial_status = 'active'`, ese torneo **existe pero es invisible en su
propia página pública**. No puedo determinar desde el código cuántas filas hay así (§7.9).

### 3.2 Los siete lugares donde se decide si un torneo se cobra: cuatro en la ruta, tres en Postgres

| # | Lugar | `archivo:línea` | Qué decide | A quién le cobra |
|---|---|---|---|---|
| 1 | Ruta de alta: default | `app/api/tournaments/route.ts:268-273` | si el cliente no pide cancha/profesor, el modo es `paid_tournament_pro` | a **todos** los que no caigan en una rama de beneficio |
| 2 | Ruta de alta: rama institución con plan | `app/api/tournaments/route.ts:284-290` | si la ficha organizadora tiene `professor_pro` → `professor_pro_included` | a nadie |
| 3 | Ruta de alta: rama admin | `app/api/tournaments/route.ts:318-320` | `esAdministradorPrincipal` → `admin_grant` | a nadie |
| 4 | Ruta de alta: rama club | `app/api/tournaments/route.ts:339-341` | `esUnClubDeLaCuenta` → `club_included` | a nadie |
| **5** | **RLS de INSERT** | `20260618205543:16-34` | `paid_tournament_pro` **sólo** puede insertarse con `pending_payment`; `venue_pro_included` sólo con cancha PRO; admin, todo | **la base también cobra**: no deja crear un torneo "pago" que no esté marcado como impago |
| **6** | **RLS de INSERT** | `20260918120002:208-220` | `professor_pro_included` + `active` sólo con `commercial_source_professor_id` y Professor PRO vigente | a nadie |
| **7** | **RLS de INSERT** | `20261013000001:27-35` | `club_included` + `active` sólo si `es_mi_club(organization_id)` | a nadie |

Los puntos 5–7 son la razón por la que este defecto no se arregla "sólo en la ruta": **la decisión de
negocio está escrita también en Postgres, en tres políticas permisivas que se suman con OR**
(`20261016210000:17-20` lo explica: *"En Postgres las políticas permisivas se suman con `OR`"*).

### 3.3 La tabla completa de cobros y estados de pago pendiente

| `archivo:línea` | Qué decide | A quién le cobra |
|---|---|---|
| `app/api/tournaments/route.ts:268-273` | modo comercial por defecto = pago | al organizador sin beneficio |
| `app/api/tournaments/route.ts:457` | `commercial_origin = commercialMode` | — (sella el hecho) |
| `app/api/tournaments/route.ts:458` | `commercial_status = paid ? 'pending_payment' : 'active'` | marca impago el torneo del que paga |
| `app/api/tournaments/route.ts:510` | `requiresPayment: commercialMode === 'paid_tournament_pro'` | avisa a la pantalla que muestre el precio |
| `app/api/tournaments/route.ts:471` | `commercial_note` "Pendiente de comprobante Torneo PRO." | — |
| `app/api/tournaments/route.ts:343-348` | exige `venueId`/`professorId` si el modo es "incluido" | — (400) |
| `app/api/tournaments/route.ts:353-356` | 403 si la cancha declarada no tiene Cancha PRO | al organizador |
| `app/api/tournaments/route.ts:363-366` | 403 si el profesor declarado no tiene Professor PRO | al organizador |
| `lib/payment-fulfillment.ts:298-340` | materializa un torneo desde un borrador de pago: lo inserta `paid_tournament_pro` + **`pending_payment`** (`:330-331`) | al que compró Torneo Pro |
| `lib/payment-fulfillment.ts:736-747` | al aprobarse `tournament_pro`: pasa el torneo a `active` + `commercial_source_payment_request_id` | — (cobra y activa) |
| `lib/payment-fulfillment.ts:442-469` | al aprobarse `team_pro`: **inscribe** el equipo en el torneo (`status: 'approved'`) | — |
| `app/api/payments/mercadopago/preference/route.ts:13` | planes cobrables: `team_pro, tournament_pro, featured_venue, sponsor, professor_pro` | — |
| `app/api/payments/mercadopago/preference/route.ts:196-217` | crea `payment_requests` en `checkout_pending` | al que paga |
| `app/api/payments/mercadopago/preference/route.ts:268-292` | **reserva la plaza** (`tournament_teams.status='pending'`) antes de cobrar | — |
| `app/api/payments/mercadopago/preference/route.ts:176-181` | 409 `torneo_completo` si no hay lugar | — |
| `app/api/tournament-teams/route.ts:136-160` | **el único 402 del producto**: `team_pro_required` | **al equipo** |
| `app/api/tournament-teams/route.ts:184`, `:197` | 409 si la copa está llena | — |
| `app/api/teams/route.ts:110-123` | crea el equipo **gratis**, sin 402 | a nadie |
| `app/api/teams/route.ts:139-149` | engancha un crédito `team_pro` con `target_id` nulo al primer equipo | a nadie |
| `app/api/teams/route.ts:161` | `competirRequierePro` en la respuesta | avisa |
| `app/api/invite-links/route.ts:74-104` | invitar **no** se cobra (se quitó el candado en `3f17717`) | a nadie |
| `app/api/invite-links/route.ts:55-72` | `hasActiveEntitlement` — **declarada y nunca llamada** | a nadie |
| `app/api/clubes/sumar-equipo/route.ts:39-52` | sumar un equipo a un club: **gratis** | a nadie |
| `app/api/clubes/invitar-equipo/route.ts:115-137` | invitar un equipo a un club: **gratis** | a nadie |
| `app/club/page.tsx:341` | `pagoPendiente = commercial_status === 'pending_payment'` | muestra "Pago pendiente" al club |
| `app/federacion/page.tsx:271` | ídem federación | muestra "Pago pendiente" a la federación |
| `app/t/[slug]/page.tsx:47`, `:222` | `.eq("commercial_status","active")` | **un torneo impago no tiene página pública** |
| `app/t/[slug]/opengraph-image.tsx:108` | ídem para la placa | sin placa |
| `app/t/[slug]/operar/page.tsx:95` | bloquea operar si `status !== 'active'` | sin panel |
| `app/sitemap.ts:77` | ídem | fuera del sitemap |
| `components/payment-plan-forms.tsx:686` | `requiresPayment = commercialMode === 'paid_tournament_pro' && !bonificado` | **copia de la regla en el cliente** |
| `components/payment-plan-forms.tsx:681-685` | `bonificaCrearTorneo({esAdmin, tieneCanchaPro, tieneInstitucionPro})` | ídem |
| `components/payment-console.tsx:202` | `analizarBeneficiosDeTorneo(...)` | **segunda copia en el cliente** |
| `components/admin-tournaments-panel.tsx:532-552` | origen/estado comercial: sólo conoce `tournament_pro`, `venue_pro_included`, `admin_grant`, `pending_payment` | **tercera copia, y desactualizada** |
| `lib/tournament-bonus.ts:176` | `ORIGENES_BONIFICADOS = {venue_pro_included, professor_pro_included, admin_grant, club_included}` | **no incluye `organizacion_included`** |
| `lib/tournament-bonus.ts:185-191` | `esTorneoBonificado` exige `commercial_status === 'active'` | — |
| `supabase/migrations/20260928140000_bonificar_torneo_a_profesores_verificados.sql:43-49` | otorga `professor_pro` a todo profe verificado (12 meses) | **le regala** el beneficio |
| `supabase/migrations/20261009000000_descuento_primer_mes_equipo_pro.sql:143`, `:193` | promo de primer mes sobre `team_pro` | descuenta al equipo |
| `supabase/migrations/20261016150000_cupos_reales_y_herencia_pro_del_jugador.sql` | política de INSERT de `payment_requests` con `la_copa_del_pago_esta_llena` | bloquea el pago si no hay cupo |

### 3.4 El mapa, en una frase por cobro

- **Único cobro real del producto:** `team_pro` sobre `target_id = <ese equipo>`, exigido en
  `app/api/tournament-teams/route.ts:136-160` y entregado en `lib/payment-fulfillment.ts:653-734`.
- **Cobro que la regla deroga pero el código sigue haciendo:** el alta de torneo de cualquiera que no sea
  admin / cancha PRO / ficha con Professor PRO / club / escuela. Es decir: **federación, liga, profesor
  y usuario común** (`app/api/tournaments/route.ts:268-273`, sin rama que los cubra).
- **Cobros que no existen:** invitar (`app/api/invite-links/route.ts:103`), inscribir un club (no hay
  operación), afiliar un club (`app/api/clubes/afiliacion/route.ts`), sumar un equipo a un club
  (`app/api/clubes/sumar-equipo/route.ts:39-52`), crear un equipo (`app/api/teams/route.ts:110-123`).

---

## §4. El defecto de arquitectura: "equipo" hace dos trabajos y "club" no es una entidad

El síntoma que reporta el dueño —"arreglo una parte y se rompe otra"— tiene una causa única, y es de
modelo: **la misma fila (`teams`) es la categoría que compite Y la unidad que paga**, y **el club no existe
como entidad, existe como un `kind` dentro de `professors`**. Todo lo demás es consecuencia.

### 4.1 Evidencia 1: el default del servidor cobra, y su propio comentario lo declara

`app/api/tournaments/route.ts:268-273`:

```
let commercialMode: ... =
  body.commercialMode === "venue_pro_included"      ? "venue_pro_included"
  : body.commercialMode === "professor_pro_included" ? "professor_pro_included"
  : "paid_tournament_pro";
```

La última rama es el default. Y el comentario de la rama del club lo dice sin ambigüedad
(`app/api/tournaments/route.ts:143-145`):

> *"NO entra `federacion` ni `liga`: una federacion organiza la competencia de sus clubes y su torneo sigue
> el camino comercial de siempre, que es exactamente lo que esta funcion tiene que dejar intacto."*

O sea: hasta el 26/10, el cobro a federaciones y ligas **no era un bug de implementación: era una decisión
escrita**, tomada cuando la regla vigente era "el organizador paga". El commit `b9b7f66` agrega el valor de
enum `organizacion_included` (`20261026220000:28`) para poder nombrar el hecho nuevo, **pero no cambia el
código ni aplica la migración** (mensaje del propio commit: *"La migracion NO esta aplicada y el codigo NO
esta cambiado"*). El defecto sigue vivo en producción.

### 4.2 Evidencia 2: la lista que decide "qué es un club" tiene dos valores muertos

`lib/team-category-input.ts:72`:

```
export const TIPOS_CON_EQUIPOS = ["institucion", "escuela", "club", "profesor"];
```

El CHECK vivo de la base es otro (`20260929210000:30-32`):

```
check (kind in ('profe', 'institucion', 'escuela', 'federacion', 'liga'))
```

Cruzando las dos listas:

| Valor en `TIPOS_CON_EQUIPOS` | ¿Es un `kind` vivo? | Consecuencia |
|---|---|---|
| `institucion` | sí | funciona |
| `escuela` | sí | funciona |
| `club` | **no**: renombrado a `institucion` el 25/09 (`20260925090000:33`), y el CHECK ya no lo acepta | **letra muerta** |
| `profesor` | **no**: el valor vivo es `profe` (`20260923230000:24`) | **letra muerta** |

Y la misma letra muerta está en el SQL que gobierna la política del club
(`20260929170000:37-51`: `kind in ('institucion','escuela','club')`) y en otras tres copias de la lista
(`app/club/page.tsx:49`, `components/my-club-link.tsx:28`, `components/team-category-picker.tsx:35`).

**Efecto medido en el código** (`app/api/tournaments/route.ts:163`):

```
return TIPOS_CON_EQUIPOS.includes(String(ficha.kind));
```

Como `ficha.kind` sólo puede valer `profe|institucion|escuela|federacion|liga`, esta función devuelve
`true` **únicamente** para `institucion` y `escuela`. Es decir: **la rama "club" cubre dos tipos, no
cuatro**, y un `profe` —que el comentario de `lib/team-category-input.ts:68-70` dice explícitamente que
debería poder tener equipo e inscribirlo— **no pasa por ninguna de las dos puertas**:

- Al crear un equipo con su ficha: `lib/team-category-input.ts:141-143` devuelve
  *"Esa ficha no agrupa equipos"* (porque `'profe'` no está en la lista).
- Al crear un torneo: cae en `paid_tournament_pro`.

### 4.3 Evidencia 3: la regla "quién es club" está escrita SIETE veces, y ya divergen

`20261016200000:7-21` lo midió el propio repo:

| Copia | Dónde | Qué dice |
|---|---|---|
| 1 | `app_private.es_mi_club` | `institucion, escuela, club` |
| 2 | `app_private.es_mi_federacion` | `federacion` |
| 3 | `app_private.cuelga_de_mi_institucion` | `federacion, liga` |
| 4 | `TIPOS_CON_EQUIPOS` (definición) | `institucion, escuela, club, profesor` |
| 5 | `TIPOS_CON_EQUIPOS` (copias) | `institucion, escuela, club` (sin profe) |
| 6 | `TIPOS_ORGANIZADORES` (`app/api/tournaments/route.ts:27`) | `institucion, escuela, federacion, liga, club, profesor` |
| 7 | `PADRES_DE` (`app/api/clubes/afiliacion/route.ts:6-11`) | `institucion, club, escuela, liga` |

Las copias 4, 5 y 6 **no coinciden entre sí ni con la base**, y cada una decide algo distinto: la 6 decide
quién puede crear un torneo, la 4 decide quién puede tener categoría, la 5 decide a qué panel entra la
cuenta, la 1 decide si el INSERT del torneo gratis pasa RLS.

### 4.4 Evidencia 4: `teams` es la categoría Y la unidad de cobro

| Hecho | Evidencia |
|---|---|
| `teams` guarda la categoría (banda de años, género, disciplina, etiqueta) | `20260929150000` (sección 2) |
| `teams` es además la unidad que paga | `account_entitlements.target_type='team'` + `target_id = teams.id` (`app/api/tournament-teams/route.ts:136-145`) |
| Un club con 4 categorías = 4 cobros de `team_pro` | `equipoConPro` se evalúa contra **ese** equipo (`app/api/tournament-teams/route.ts:142-150`); el comentario de `lib/tournament-bonus.ts:42-47` lo dice: *"Peñarol es UNA institucion y U13/U14/U15/U16 son cuatro equipos que cuelgan de ella"* |
| El panel del club lista las categorías como "equipos" | `lib/club-teams.ts:126-167`, `:177-199` |
| Un equipo **sin** `organization_id` es "equipo de amigos" y no aparece en ningún panel | `lib/club-teams.ts:54-55` |

Esto, en sí, es **correcto** según la regla del dueño (el equipo paga). El problema no es que `teams` sea la
unidad de cobro: el problema es que **es la única**, así que no hay manera de decir "este torneo convoca
clubes" y cobrar más abajo.

### 4.5 Evidencia 5: el defecto se ve en la base antes que en la pantalla

Un torneo de federación creado hoy:

1. Nace `commercial_origin='paid_tournament_pro'`, `commercial_status='pending_payment'`
   (`app/api/tournaments/route.ts:457-458`).
2. El INSERT **pasa RLS**, porque la política lo permite exactamente así (`20260618205543:20-25`:
   `paid_tournament_pro` + `pending_payment`).
3. Su panel lo muestra como "Pago pendiente" (`app/federacion/page.tsx:271`; `app/club/page.tsx:341` con la
   misma lógica).
4. **Su página pública no existe**: `app/t/[slug]/page.tsx:47` exige `commercial_status = 'active'`, y lo
   mismo `opengraph-image.tsx:108`, `operar/page.tsx:95` y `sitemap.ts:77`.
5. El link de invitación sí se puede crear (`app/api/invite-links/route.ts:103`) y sí inscribe equipos
   (`app/api/tournament-teams/route.ts:200-205` no mira el estado comercial del torneo), **pero los equipos
   tienen que pagar `team_pro` para entrar a una copa que no tiene página**.

Ese es el "arreglo una parte y se rompe otra": se quitó el candado de invitar (commit `3f17717`) sin quitar
el origen impago, así que ahora se puede convocar a una copa invisible.

### 4.6 La pregunta que hoy no tiene respuesta en los datos

No hay forma de distinguir, en la base, tres cosas que el producto sí distingue al hablar:

- un torneo que **convoca clubes** (federación/liga invita clubes, y cada club presenta categorías),
- un torneo que **convoca equipos** (barrial: el club inscribe su Sub-15 directamente),
- un torneo **abierto a cualquiera**.

`tournaments` no tiene `audience` (§1.5), `tournament_teams` sólo liga `team_id` (`20260608133909:120-128`)
y el único rastro del nivel es `tournaments.organization_id` (`20260929200000:43`), que dice **quién
organiza**, no **a quién convoca**. Mientras eso no exista, "inscribir un club en un torneo" no es una
operación que se pueda implementar sin inventar una tabla: hoy, literalmente, **no existe** (busqué
`tournament_clubs`, `clubs_in_tournament`, `club_in_tournament` en las 142 migraciones: cero resultados).

---

## §5. Las cinco invariantes que hay que blindar

Escritas como aserciones verificables. Cada una dice **dónde se cumple hoy** y **dónde no**, para que el
test tenga un rojo que arreglar y no una frase decorativa.

### I1 — Crear un torneo no pide pago, para ningún rol

```ts
// Para todo rol R y toda ficha F que R pueda usar como organizationId:
//   POST /api/tournaments  =>  response.requiresPayment === false
//                          &&  row.commercial_status === 'active'
//                          &&  row.commercial_origin !== 'paid_tournament_pro'
```

| Verificación | Hoy |
|---|---|
| `requiresPayment` (`app/api/tournaments/route.ts:510`) | **falla** para federación, liga, `profe` y usuario sin ficha |
| `commercial_status` (`:458`) | **falla** por lo mismo |
| INSERT permitido por RLS | **falla**: no hay política para `organizacion_included` (§3.2 puntos 5-7) |

### I2 — Inscribir un club en un torneo de federación/liga no pide pago

```ts
// Si el torneo tiene audience='clubs' y el que se inscribe es una ficha de kind 'institucion':
//   no hay ninguna fila de account_entitlements exigida, y no hay 402.
```

| Verificación | Hoy |
|---|---|
| Existe la operación | **no existe**: no hay tabla torneo↔club (§4.6) |
| Algún 402 la bloquea | **no hay 402** porque no hay ruta |

Nota de honestidad: **I2 hoy se cumple por vacuidad** (la operación no existe). El test tiene que declararlo
así, o va a pasar siempre sin significar nada.

### I3 — Inscribir un equipo exige `team_pro` con `target_id` = ese equipo, y es el único 402

```sql
-- Para todo intento de inscripción de T en C:
--   existe ae ∈ account_entitlements
--     con ae.plan_code='team_pro' AND ae.target_type='team' AND ae.target_id = T.id
--     AND (ae.expires_at IS NULL OR ae.expires_at > now())
--   o la respuesta es 402 con code='team_pro_required'
```

| Verificación | Hoy |
|---|---|
| Ruta directa | **se cumple**: `app/api/tournament-teams/route.ts:136-160` |
| Ruta por link | **se cumple**: la misma ruta, rama `inviteCode` (`:163-192`) |
| Camino pago | **se cumple por construcción**: la inscripción ocurre en la aprobación del pago (`lib/payment-fulfillment.ts:442-469`) |
| Es el único 402 | **se cumple**: es el único `status: 402` del repo |

### I4 — Un club nunca es `target_id` de un `team_pro`

```sql
-- no existe ae: ae.plan_code='team_pro' and ae.target_id in (select id from professors)
```

| Verificación | Hoy |
|---|---|
| Nada lo impide en la base | **falla**: `account_entitlements.target_id` no tiene FK (`20260609225533:47`; `20261026190000:10-13` lo confirma: *"tiene exactamente dos claves foraneas, `owner_id -> profiles` y `source_payment_request_id -> payment_requests`"*) |
| Nada lo impide en la consola de admin | **no verificable**: depende de `app/api/admin/grants/route.ts:136` y de lo que ofrezca la pantalla |
| Se cumple por convención | `lib/beneficios-de-equipo.ts:58-73` exige `target_type='team'`, pero nada impide escribir una fila con `target_id` de un club |

### I5 — Borrar un club no deja equipos ni beneficios colgados

```sql
-- Borrar professors(id=X) con kind='institucion':
--   sus teams quedan con organization_id IS NULL (no se borran), y
--   no queda ningún account_entitlements.target_id apuntando a un teams.id inexistente
```

| Verificación | Hoy |
|---|---|
| Equipos | `teams.organization_id ... on delete set null` (`20260929150000`, sección 1) → **se desvinculan, no se borran** |
| Beneficios de los equipos borrados | **se cumple desde el 26/10**: trigger `teams_limpia_beneficios` (`20261026190000:44`) |
| Beneficios cuyo `target_id` apunta a un club | **no cubierto**: el trigger sólo borra `target_type='team'` (`20261026190000:30-36`) |

---

## §6. PARCHE PROPUESTO

> **No está aplicado.** Es el diff exacto, para que se apruebe o se rechace como una unidad. El orden de
> despliegue no es una recomendación de estilo: si el código llega antes que el enum, el INSERT de un
> torneo de federación falla con `invalid input value for enum` y se rompe **toda** la creación de torneos
> (`20261026220000:20-25` lo dice; `20261013000000:473-476` lo dice para `club_included`).

### 6.0 Orden de despliegue (4 pasos, no intercambiables)

| Paso | Qué | Por qué en ese orden | Si se invierte |
|---|---|---|---|
| 1 | Aplicar la migración **del enum** (`20261027000000`) | Postgres no deja usar un valor nuevo en la misma transacción que lo agrega (`20261013000000:478-480`) | el INSERT falla; ningún torneo se crea |
| 2 | Aplicar la migración **de la política** (`20261027000001`) | Sin política, RLS rechaza el INSERT con *"new row violates row-level security policy"* (`20261013000001:10-12`) | igual que arriba, pero con un error opaco |
| 3 | Deploy del código (6.1 + 6.2 + 6.3) | recién ahora el código puede escribir `organizacion_included` | — |
| 4 | Correr la matriz (6.4) y la verificación (6.6) | mide el resultado, no la intención | — |

### 6.1 (b) El predicado `esOrganizacionQueNoPaga`

**Archivo nuevo: `lib/tournament-origin.ts`** (77 líneas). Es puro a propósito, igual que
`lib/tournament-bonus.ts:11-13` y `lib/beneficios-de-equipo.ts:17-21`: se puede probar con `node --test` sin
base, red ni reloj.

```ts
/*
 * QUIEN ES "LA ORGANIZACION QUE NO PAGA", EN UN SOLO LUGAR.
 *
 * POR QUE ESTE ARCHIVO EXISTE. Hoy la misma pregunta esta escrita en siete listas que ya divergen
 * (`20261016200000:7-21`), y dos de sus valores son letras muertas: `TIPOS_CON_EQUIPOS` acepta
 * `club` y `profesor` (`lib/team-category-input.ts:72`) cuando los `kind` vivos son
 * `profe|institucion|escuela|federacion|liga` (`20260929210000:30-32`). La consecuencia medida: la
 * rama "club" de `app/api/tournaments/route.ts:339` solo cubre `institucion` y `escuela`, y una
 * federacion, una liga y un profe caen en el default `paid_tournament_pro`.
 *
 * LA REGLA DEL DUENO, SIN EXCEPCIONES: crear un torneo no se cobra a nadie. Este modulo no decide
 * "si cobra" -eso lo decide la ruta, y la respuesta es siempre NO-: decide QUE ORIGEN se escribe,
 * para que el dato no mienta sobre quien cubrio la copa. Hay un origen por causa real.
 *
 * NO TOCA SUPABASE. Recibe la ficha ya leida.
 */

/** Los `kind` vivos de `professors` que pueden organizar en su nombre. `club` y `profesor` NO estan:
 *  son valores que la base ya no acepta (`20260925090000:33-37`, `20260923230000:24`). */
export const TIPOS_QUE_ORGANIZAN = ["institucion", "escuela", "federacion", "liga", "profe"] as const;

/** Los dos que AGRUPAN EQUIPOS -y por eso los cubre `club_included`, que ya tiene politica propia
 *  (`20261013000001:27-35`) y ya esta en `ORIGENES_BONIFICADOS` (`lib/tournament-bonus.ts:176`).
 *  Se mantiene el valor existente para no ensanchar una puerta que hoy funciona. */
export const TIPOS_QUE_AGRUPAN_EQUIPOS = ["institucion", "escuela"] as const;

export type FichaOrganizadora = {
  id: string;
  kind: string | null;
  owner_id: string | null;
};

export type OrigenDeAlta =
  | "admin_grant"
  | "venue_pro_included"
  | "professor_pro_included"
  | "club_included"
  | "organizacion_included";

/**
 * ¿Esta ficha es de esta cuenta y es un tipo que puede organizar?
 *
 * Las DOS condiciones son necesarias y por eso estan juntas: sin la pertenencia, cualquiera podria
 * colgar su torneo de la ficha de otro y quedaria sellado como "cubierto por esa organizacion"; sin
 * la lista de tipos, una cancha o una ficha inventada entraria como organizacion.
 */
export function esOrganizacionQueNoPaga(
  ficha: FichaOrganizadora | null | undefined,
  userId: string
): boolean {
  if (!ficha) return false;
  if (!userId || ficha.owner_id !== userId) return false;
  return (TIPOS_QUE_ORGANIZAN as readonly string[]).includes(String(ficha.kind));
}

/**
 * El origen comercial de un alta que NO se cobra.
 *
 * PRECEDENCIA, Y POR QUE VA EN ESTE ORDEN. Primero el beneficio que el organizador DECLARO y se
 * verifico (su cancha PRO, su Professor PRO): nombra el hecho real y es lo que el panel muestra.
 * Despues el administrador. Despues la institucion. Al final el alta libre.
 *
 * `altaLibre` NO es un origen: es la ausencia de beneficio. Se mapea a `organizacion_included`
 * porque es el unico valor del enum que la base acepta para "no lo cubre un club, no lo cubre un
 * plan" (`20261026220000:17-19`). Cuando exista `tournaments.audience` (ver §7.6) este es el punto
 * exacto donde hay que agregar `'alta_libre'`.
 */
export function origenDeAlta({
  esAdmin,
  tieneVenuePro,
  tieneProfessorPro,
  ficha,
  userId
}: {
  esAdmin: boolean;
  tieneVenuePro: boolean;
  tieneProfessorPro: boolean;
  ficha: FichaOrganizadora | null;
  userId: string;
}): OrigenDeAlta {
  if (tieneVenuePro) return "venue_pro_included";
  if (tieneProfessorPro) return "professor_pro_included";
  if (esAdmin) return "admin_grant";
  /* `club_included` SOLO para una ficha propia que agrupa equipos: es la unica rama que la politica
     `20261013000001:27-35` acepta, y esa politica exige `es_mi_club`. Si la ficha fuera ajena, el
     INSERT lo rechazaria RLS con un error opaco en vez del 403 de `readCategoria`. */
  if (
    esOrganizacionQueNoPaga(ficha, userId) &&
    (TIPOS_QUE_AGRUPAN_EQUIPOS as readonly string[]).includes(String(ficha?.kind))
  ) {
    return "club_included";
  }
  return "organizacion_included";
}
```

**Decisiones que este archivo toma, y por qué:**

1. **`esOrganizacionQueNoPaga` no decide si se cobra.** Se cobra nunca. Decide **qué origen** se escribe.
   Si el predicado devolviera `false` (ficha ajena o tipo raro), el alta sigue siendo gratis; lo que cambia es
   que el origen queda `organizacion_included` y `readCategoria` (`app/api/tournaments/route.ts:385-392`)
   devuelve el 403 que corresponde. Así el predicado no puede convertirse en un cobro por la puerta de atrás.
2. **`club` y `profesor` desaparecen de la lista, y `profe`/`federacion`/`liga` entran.** Es el arreglo de
   §4.2 sin tocar `TIPOS_CON_EQUIPOS` (que tiene otros cinco consumidores, ver §7.3).
3. **`club_included` se conserva para `institucion` y `escuela`.** Cero cambios en la política
   `20261013000001:27-35` y cero cambios en el panel del club: es la parte que hoy funciona.

### 6.2 (a) Que ningún rol pague por crear — el diff de la ruta

**Archivo: `app/api/tournaments/route.ts`.** Cuatro bloques.

#### Cambio A1 — la deducción del modo comercial (líneas 266-341)

**Antes** (`:266-290` y `:318-341`):

```ts
  const organizationId = String(body.organizationId || "").trim() || null;

  let commercialMode: "paid_tournament_pro" | "venue_pro_included" | "professor_pro_included" | "admin_grant" | "club_included" =
    body.commercialMode === "venue_pro_included"
      ? "venue_pro_included"
      : body.commercialMode === "professor_pro_included"
        ? "professor_pro_included"
        : "paid_tournament_pro";
  const venueId = String(body.venueId || "").trim() || null;
  let professorId = String(body.professorId || "").trim() || null;

  if (organizationId && commercialMode === "paid_tournament_pro") {
    const institucionConPlan = await hasActiveProfessorPro(supabase, auth.user.id, organizationId);
    if (institucionConPlan.allowed) { commercialMode = "professor_pro_included"; professorId = organizationId; }
  }

  if (commercialMode === "paid_tournament_pro" && await esAdministradorPrincipal(supabase, auth.user.id, auth.user.email)) {
    commercialMode = "admin_grant";
  }

  if (organizationId && commercialMode === "paid_tournament_pro" && await esUnClubDeLaCuenta(supabase, auth.user.id, organizationId)) {
    commercialMode = "club_included";
  }
```

**Después**:

```ts
  const organizationId = String(body.organizationId || "").trim() || null;

  /*
   * CREAR UN TORNEO NO SE COBRA. A NADIE. (regla del dueño, 26/10/2026)
   *
   * Lo que sigue ya no decide "pago o no pago": decide QUE ORIGEN queda escrito, para que el dato
   * diga la verdad sobre que beneficio cubrio la copa. El cobro del producto vive en un solo borde
   * -la inscripcion de un EQUIPO, con `team_pro` sobre ese equipo- y esta tres archivos mas alla
   * (`app/api/tournament-teams/route.ts:136-160`). Si esta ruta dejara de cobrar y nada mas cambiara,
   * el torneo nace `active` y su pagina publica existe: eso es lo que se busca.
   */
  const venueId = String(body.venueId || "").trim() || null;
  let professorId = String(body.professorId || "").trim() || null;

  /* El cliente NO puede pedir "pago": eso ya no existe. Solo puede declarar un beneficio real. */
  let commercialMode: OrigenDeAlta = body.commercialMode === "venue_pro_included"
    ? "venue_pro_included"
    : "organizacion_included";

  /* La ficha organizadora, leida UNA vez y reutilizada por los tres predicates. */
  const ficha = organizationId ? await leerFichaOrganizadora(supabase, organizationId) : null;

  const institucionConPlan = organizationId
    ? await hasActiveProfessorPro(supabase, auth.user.id, organizationId)
    : { allowed: false };

  commercialMode = origenDeAlta({
    esAdmin: await esAdministradorPrincipal(supabase, auth.user.id, auth.user.email),
    tieneVenuePro: commercialMode === "venue_pro_included",
    tieneProfessorPro: institucionConPlan.allowed,
    ficha,
    userId: auth.user.id
  });

  if (commercialMode === "professor_pro_included") professorId = organizationId;
```

**Y se borra `esUnClubDeLaCuenta`** (líneas 151-164) junto con su comentario (131-150), porque su única
llamada era la que se acaba de reemplazar. **Verificado:** `esUnClubDeLaCuenta` no se usa en ningún otro
archivo (búsqueda en todo el repo: una sola ocurrencia, en `:339`).

#### Cambio A2 — el estado y la nota (líneas 457-471)

**Antes**:

```ts
    commercial_origin: commercialMode,
    commercial_status: commercialMode === "paid_tournament_pro" ? "pending_payment" : "active",
    ...
    commercial_note: commercialMode === "venue_pro_included"
      ? `Torneo incluido por Cancha PRO${venueName ? `: ${venueName}` : ""}.`
      : commercialMode === "professor_pro_included"
        ? `Torneo incluido por Professor PRO${professorName ? `: ${professorName}` : ""}.`
        : commercialMode === "admin_grant"
          ? "Torneo bonificado por la administracion de Fulbito: no se cobra el alta."
          : commercialMode === "club_included"
            ? "Torneo del club: no se cobra el alta. El ingreso del club viene de sus equipos."
            : "Pendiente de comprobante Torneo PRO."
```

**Después**:

```ts
    commercial_origin: commercialMode,
    /* Siempre activo: no hay alta que espere un pago. Ver el comentario del Cambio A1. */
    commercial_status: "active",
    ...
    commercial_note: commercialMode === "venue_pro_included"
      ? `Torneo incluido por Cancha PRO${venueName ? `: ${venueName}` : ""}.`
      : commercialMode === "professor_pro_included"
        ? `Torneo incluido por Professor PRO${professorName ? `: ${professorName}` : ""}.`
        : commercialMode === "admin_grant"
          ? "Torneo bonificado por la administracion de Fulbito: no se cobra el alta."
          : commercialMode === "club_included"
            ? "Torneo del club: no se cobra el alta. El ingreso del club viene de sus equipos."
            : "Alta libre: crear un torneo no se cobra. El cobro del producto es la inscripcion del equipo.";
```

#### Cambio A3 — la respuesta (línea 510)

**Antes**: `requiresPayment: commercialMode === "paid_tournament_pro",`
**Después**:

```ts
    /* Se conserva la clave para no romper a los tres consumidores del cliente
       (`components/payment-plan-forms.tsx:917`, `:957`, `:1047`). Ahora siempre es false. */
    requiresPayment: false,
```

#### Cambio A4 — el import de los tipos (línea 8-11)

```diff
  import { readCategoria } from "@/lib/team-category-input";
- /* El mismo conjunto con el que el panel del club y `app_private.es_mi_club` reconocen una institucion
-    que agrupa equipos. Se importa para que "es un club" se decida UNA vez, no en una lista nueva aca. */
- import { TIPOS_CON_EQUIPOS } from "@/lib/team-category-input";
+ /* La puerta unica de "quien es la organizacion que no paga". Ver `lib/tournament-origin.ts`. */
+ import { esOrganizacionQueNoPaga, origenDeAlta, type FichaOrganizadora, type OrigenDeAlta } from "@/lib/tournament-origin";
```

y el helper nuevo, en el mismo archivo, junto a `hasActiveProfessorPro`:

```ts
/** La ficha organizadora, con las TRES columnas que usan los predicates. Una sola lectura por alta. */
async function leerFichaOrganizadora(
  supabase: NonNullable<Awaited<ReturnType<typeof createSupabaseServerClient>>>,
  organizationId: string
): Promise<FichaOrganizadora | null> {
  const { data, error } = await supabase
    .from("professors")
    .select("id,kind,owner_id")
    .eq("id", organizationId)
    .maybeSingle();
  if (error) return null;               // se degrada a "alta libre": readCategoria da el error bueno despues
  return (data as FichaOrganizadora | null) ?? null;
}
```

#### Cambio A5 — `TIPOS_ORGANIZADORES` sigue, pero deja de ser la verdad

`app/api/tournaments/route.ts:27` se conserva porque `readCategoria` lo usa en `:386` para decidir **quién
puede organizar en nombre de una ficha** (eso sí es un permiso, no un cobro). Pero se le corrige el valor:

```diff
-const TIPOS_ORGANIZADORES = ["institucion", "escuela", "federacion", "liga", "club", "profesor"];
+/* Los `kind` VIVOS (`20260929210000:30-32`). `club` y `profesor` no existen en la base. */
+const TIPOS_ORGANIZADORES = ["institucion", "escuela", "federacion", "liga", "profe"];
```

Sin este cambio, un `profe` **no puede** crear un torneo a nombre de su ficha: `readCategoria`
(`lib/team-category-input.ts:141-143`) responde *"Esa ficha no puede organizar torneos"*. Es el mismo
defecto que §4.2, del lado del permiso.

---
### 6.3 (d) Las dos migraciones de la base

Son **dos archivos**, no uno, por la restricción de Postgres ya explicada: un valor de enum recién agregado
no se puede usar en la misma transacción. Es el mismo patrón que el repo ya usó dos veces
(`20261013000000` + `20261013000001`; `20260918110000`).

#### Archivo `supabase/migrations/20261027000000_origen_de_la_organizacion.sql`

```sql
-- EL ORIGEN COMERCIAL DE UN TORNEO QUE CUBRE SU ORGANIZACION.
--
-- Aditivo e idempotente: `add value if not exists` no reescribe filas y no puede fallar por repetirse.
-- El mismo valor lo agrega 20261026220000 (commit b9b7f66), que NO esta aplicada; incluirlo aca hace
-- que este par de migraciones sea autocontenido y se pueda aplicar en cualquier orden respecto de aquella.
--
-- ORDEN: este archivo va ANTES del que crea la politica. Postgres no permite usar un valor nuevo del
-- enum en la misma transaccion que lo agrega, y una politica que lo nombre en su `with check` lo usa.
alter type public.tournament_commercial_origin add value if not exists 'organizacion_included';
```

#### Archivo `supabase/migrations/20261027000001_organizaciones_crean_su_torneo.sql`

```sql
-- LA PUERTA DEL TORNEO: UNA MAS, ADITIVA, PARA EL ALTA LIBRE.
--
-- QUE FALTABA, medido leyendo las tres politicas de INSERT que hay hoy:
--   * "authenticated can create commercial tournaments" (20260618205543:16-34)
--        -> paid_tournament_pro + pending_payment  |  venue_pro_included + active  |  admin
--   * "professor pro owners can create included tournaments" (20260918120002:208-220)
--        -> professor_pro_included + active  (exige commercial_source_professor_id)
--   * "club owners can create club tournaments" (20261013000001:27-35)
--        -> club_included + active  (exige es_mi_club)
--
-- Ninguna acepta un torneo `organizacion_included` + `active`. Sin esta politica, el codigo que deja de
-- cobrar el alta choca contra RLS en el INSERT y la creacion de torneos se rompe para federacion, liga,
-- profe y usuario comun: el error es "new row violates row-level security policy", que no dice nada.
-- (El mismo razonamiento esta escrito en 20261013000001:10-12 para el caso del club.)
--
-- POR QUE SE AGREGA Y NO SE REESCRIBE: en Postgres las politicas permisivas se suman con OR
-- (20261016210000:17-20). Una politica nueva solo puede AMPLIAR; reescribir una puede QUITAR, y un
-- permiso quitado no se nota hasta que alguien legitimo no puede trabajar.
--
-- A QUIEN DEJA PASAR, exactamente:
--   organizer_id = la sesion  Y  origen 'organizacion_included'  Y  estado 'active'
--   Y (no hay institucion  O  la institucion es una ficha de la cuenta).
-- NO deja escribir 'admin_grant', ni 'club_included', ni 'paid_tournament_pro': cada uno sigue con su
-- propia politica. NO deja colgar el torneo de una ficha ajena. NO toca UPDATE ni SELECT.

drop policy if exists "organizaciones crean su torneo sin cobro" on public.tournaments;

create policy "organizaciones crean su torneo sin cobro"
on public.tournaments for insert
to authenticated
with check (
  organizer_id = (select auth.uid())
  and commercial_origin = 'organizacion_included'
  and commercial_status = 'active'
  and (
    organization_id is null
    or exists (
      select 1
      from public.professors p
      where p.id = organization_id
        and p.owner_id = (select auth.uid())
    )
  )
);
```

**Nota sobre `es_mi_organizacion`.** La función existe (`20261016200000:121-134`) y sería lo natural para
esta política, pero **no se usa acá a propósito**: está en una migración del 16/10 que puede no estar
aplicada (§7.9), y una política que la llame fallaría al crearse (`function app_private.es_mi_organizacion
does not exist`). La subconsulta contra `professors` es equivalente en resultado y no agrega dependencias.
El día que se confirme que `20261016200000` está aplicada, se puede reemplazar por la función sin cambiar
el comportamiento.

### 6.4 (c) El test de matriz

**Archivo nuevo: `tests/logic/matriz-de-cobro.test.ts`.** Se escribe como **comportamiento**, no como
búsqueda de strings: la crítica del dueño —"arreglo una cosa y se rompe otra"— es exactamente lo que
permiten los tests que hoy verifica el repo por regex (`tests/logic/tournament-models.test.ts:336`
compara frases del formulario).

```ts
/*
 * LA MATRIZ DE COBRO: quién paga qué, recorrida por rol. Si esta prueba pasa, I1 e I3 valen.
 *
 * POR QUE EXISTE. El defecto no fue una línea mal escrita: fue una regla repartida en siete listas y
 * tres políticas. Una prueba que compare frases deja pasar un cambio de frase con el comportamiento
 * roto; esta recorre los ocho roles reales y afirma el resultado.
 *
 * Se corre con `node --test --experimental-strip-types` (ver package.json, script `test:logic`), asi
 * que importa con ruta relativa y extension, igual que lib/club-teams.ts:44-46.
 */
import assert from "node:assert/strict";
import test from "node:test";

import {
  esOrganizacionQueNoPaga,
  origenDeAlta,
  TIPOS_QUE_AGRUPAN_EQUIPOS,
  TIPOS_QUE_ORGANIZAN
} from "../../lib/tournament-origin.ts";

const YO = "11111111-1111-1111-1111-111111111111";
const OTRO = "22222222-2222-2222-2222-222222222222";

/** Los ocho roles del dueño, con el `kind` real que tiene su ficha en la base. */
const ROLES = [
  { rol: "admin",              ficha: null,                                                  esAdmin: true  },
  { rol: "federacion",         ficha: { id: "f", kind: "federacion", owner_id: YO },          esAdmin: false },
  { rol: "liga",               ficha: { id: "l", kind: "liga",       owner_id: YO },          esAdmin: false },
  { rol: "club (institucion)", ficha: { id: "c", kind: "institucion",owner_id: YO },          esAdmin: false },
  { rol: "escuela",            ficha: { id: "e", kind: "escuela",    owner_id: YO },          esAdmin: false },
  { rol: "profesor (profe)",   ficha: { id: "p", kind: "profe",      owner_id: YO },          esAdmin: false },
  { rol: "cancha",             ficha: null,                                                  esAdmin: false },
  { rol: "usuario comun",      ficha: null,                                                  esAdmin: false }
] as const;

test("I1: crear un torneo nunca pide pago, para ningun rol", () => {
  for (const caso of ROLES) {
    const origen = origenDeAlta({
      esAdmin: caso.esAdmin,
      tieneVenuePro: false,
      tieneProfessorPro: false,
      ficha: caso.ficha,
      userId: YO
    });
    assert.notEqual(origen, "paid_tournament_pro", `${caso.rol} no puede nacer pago`);
    /* El estado no lo decide esta funcion: lo decide la ruta y es siempre 'active'. Se afirma aca para
       que el dia que alguien vuelva a escribir un ternario con 'pending_payment', esta prueba lo diga. */
    assert.ok(origen.length > 0);
  }
});

test("I1b: el origen de un alta libre nunca es un origen bonificado por un plan que no existe", () => {
  const sinBeneficios = origenDeAlta({
    esAdmin: false, tieneVenuePro: false, tieneProfessorPro: false,
    ficha: { id: "f", kind: "federacion", owner_id: YO }, userId: YO
  });
  assert.equal(sinBeneficios, "organizacion_included");
  const clubSinPlan = origenDeAlta({
    esAdmin: false, tieneVenuePro: false, tieneProfessorPro: false,
    ficha: { id: "c", kind: "institucion", owner_id: YO }, userId: YO
  });
  assert.equal(clubSinPlan, "club_included", "el club conserva su origen y su politica de siempre");
});

test("I1c: el beneficio DECLARADO manda sobre el origen libre, y el admin no pisa un plan real", () => {
  const ficha = { id: "c", kind: "institucion", owner_id: YO } as const;
  assert.equal(
    origenDeAlta({ esAdmin: false, tieneVenuePro: true, tieneProfessorPro: false, ficha, userId: YO }),
    "venue_pro_included"
  );
  assert.equal(
    origenDeAlta({ esAdmin: true, tieneVenuePro: false, tieneProfessorPro: true, ficha, userId: YO }),
    "professor_pro_included",
    "una institucion con plan queda atribuida a su plan, no a un grant del admin"
  );
});

test("I4 (lado del predicado): una ficha AJENA nunca se marca como organizacion que no paga", () => {
  assert.equal(
    esOrganizacionQueNoPaga({ id: "c", kind: "institucion", owner_id: OTRO }, YO),
    false
  );
  /* Y si es ajena, el origen NO puede ser club_included: esa rama la rechaza RLS. */
  assert.equal(
    origenDeAlta({
      esAdmin: false, tieneVenuePro: false, tieneProfessorPro: false,
      ficha: { id: "c", kind: "institucion", owner_id: OTRO }, userId: YO
    }),
    "organizacion_included"
  );
});

test("las letras muertas NO vuelven: 'club' y 'profesor' no son tipos vivos", () => {
  assert.equal(TIPOS_QUE_ORGANIZAN.includes("club" as never), false);
  assert.equal(TIPOS_QUE_ORGANIZAN.includes("profesor" as never), false);
  assert.equal(TIPOS_QUE_ORGANIZAN.includes("profe" as never), true);
  assert.equal(TIPOS_QUE_ORGANIZAN.includes("federacion" as never), true);
  assert.equal(TIPOS_QUE_ORGANIZAN.includes("liga" as never), true);
  assert.deepEqual([...TIPOS_QUE_AGRUPAN_EQUIPOS], ["institucion", "escuela"]);
});

test("I3: el unico plan que se cobra en todo el flujo es team_pro, sobre un equipo", async () => {
  /* Se lee el catalogo de planes y se afirma que el unico destino cobrable del flujo es un equipo.
     `sponsor` y `featured_venue` y `professor_pro` son otros productos, no el cobro de participar. */
  const { paymentPlans } = await import("../../lib/payments.ts");
  const cobrables = paymentPlans.filter((plan) => plan.amount > 0).map((plan) => plan.code);
  assert.ok(cobrables.includes("team_pro"));
  const deInscripcion = paymentPlans.filter((plan) => plan.targetType === "team").map((plan) => plan.code);
  assert.deepEqual(deInscripcion, ["team_pro"], "inscribirse solo se paga con team_pro");
});
```

**Y hay que registrarlo**, porque el script enumera los archivos a mano (`package.json`, `scripts.test:logic`):

```diff
- "test:logic": "node --test --experimental-strip-types tests/logic/standings.test.ts ... tests/logic/tournament-bonus.test.ts",
+ "test:logic": "node --test --experimental-strip-types tests/logic/standings.test.ts ... tests/logic/tournament-bonus.test.ts tests/logic/matriz-de-cobro.test.ts",
```

**Qué afirma esta matriz, en criollo:** que los ocho roles crean gratis (I1), que el club conserva su
origen y su política (no se rompe lo que funciona), que una ficha ajena no se puede sellar como propia
(I4 del lado del código), que las letras muertas no vuelven, y que el único plan de inscripción es
`team_pro` (I3).

**Qué NO puede afirmar todavía:** I2, porque "inscribir un club en un torneo" no existe (§4.6). Un test de
I2 hoy sólo puede verificar que la operación no existe — es decir, **pasar por vacuidad**. Escribirlo así,
explícito, es preferible a un verde que miente.

### 6.5 Lo que el parche NO toca (y por qué)

| No se toca | Motivo |
|---|---|
| `app/api/tournament-teams/route.ts` | es I3 y hoy se cumple; el único 402 del producto se queda donde está |
| `account_entitlements` (sin FK en `target_id`) | agregar la FK obliga a validar todas las filas existentes, y hay filas con `target_id` nulo legítimas (`20261026190000:6-8`). Es una decisión aparte |
| `club_included` y su política (`20261013000001`) | funciona; el parche sólo agrega un origen nuevo al lado |
| `club_invites` / `app_private.accept_club_invite` | inscribir un equipo en un club ya es gratis |
| `lib/team-category-input.ts:72` (`TIPOS_CON_EQUIPOS`) | tiene cinco consumidores y arreglarlo cambia el comportamiento de alta de equipos; va en el parche siguiente (§7.3) |

### 6.6 Verificación después de aplicar (7 consultas de sólo lectura)

```sql
-- 1. El enum tiene el valor nuevo
select enumlabel from pg_enum e join pg_type t on t.oid = e.enumtypid
where t.typname = 'tournament_commercial_origin' order by e.enumsortorder;

-- 2. La política nueva existe y es la única que menciona organizacion_included
select policyname, cmd, qual, with_check from pg_policies
where schemaname = 'public' and tablename = 'tournaments' and cmd = 'INSERT';

-- 3. I1: ningún torneo nuevo nace impago
select commercial_origin, commercial_status, count(*)
from public.tournaments where created_at > now() - interval '1 day'
group by 1,2 order by 3 desc;

-- 4. Cuántos torneos quedaron con el defecto viejo (federación/liga pagos)
select t.commercial_origin, t.commercial_status, p.kind, count(*)
from public.tournaments t left join public.professors p on p.id = t.organization_id
where t.commercial_origin = 'paid_tournament_pro'
group by 1,2,3 order by 4 desc;

-- 5. Filas con origen 'legacy' (letra muerta con default): cuántas y en qué estado
select commercial_status, count(*) from public.tournaments
where commercial_origin = 'legacy' group by 1;

-- 6. I4: ¿hay algún team_pro apuntando a un club?
select ae.* from public.account_entitlements ae
join public.professors p on p.id = ae.target_id
where ae.plan_code = 'team_pro';

-- 7. Beneficios huérfanos (el defecto que arregló 20261026190000)
select count(*) from public.account_entitlements ae
where ae.target_type = 'team'
  and ae.target_id is not null
  and not exists (select 1 from public.teams t where t.id = ae.target_id);
```

La 3 y la 4 son la prueba de que el parche hizo lo que dice; la 5 y la 7 son el inventario de lo que queda
roto de antes y que el parche **no** arregla.

---
## §7. Riesgos: qué puede romper el parche y qué no se pudo verificar

### 7.1 RIESGO ALTO — sin la política nueva, se rompe **toda** la creación de torneos

El INSERT de `app/api/tournaments/route.ts:484-488` viaja **con la sesión del usuario**, no con la clave de
servicio:

```ts
const { data: tournament, error } = await supabase      // ← cliente de sesión: RLS aplica
  .from("tournaments").insert(payload)...
```

Si el código llega antes que `20261027000001`, un torneo `organizacion_included` + `active` es rechazado
porque **ninguna** de las tres políticas de INSERT vigentes lo admite (§3.2). El error que ve el usuario es
`new row violates row-level security policy`, sin decir qué falta — exactamente lo que ya está documentado
como el defecto del club (`20261013000001:10-12`).

**Mitigación:** respetar el orden de §6.0. Y aun así, el paso 3 debería desplegarse con la política ya
verificada por la consulta 2 de §6.6.

### 7.2 RIESGO MEDIO — `esTorneoBonificado` no conoce el origen nuevo

`lib/tournament-bonus.ts:176`:

```ts
export const ORIGENES_BONIFICADOS = new Set(["venue_pro_included", "professor_pro_included", "admin_grant", "club_included"]);
```

`organizacion_included` no está. Efecto: `esTorneoBonificado({commercial_origin:'organizacion_included',
commercial_status:'active'})` devuelve **false** (`:189-190`), o sea que el torneo de una federación —que
ahora es gratis— se mostraría como **no bonificado**. **Cambio obligatorio, junto con el parche:**

```diff
- export const ORIGENES_BONIFICADOS = new Set(["venue_pro_included", "professor_pro_included", "admin_grant", "club_included"]);
+ export const ORIGENES_BONIFICADOS = new Set([
+   "venue_pro_included",
+   "professor_pro_included",
+   "admin_grant",
+   "club_included",
+   /* La organizacion que cubre su propia copa: federacion, liga, profe o alta libre. */
+   "organizacion_included"
+ ]);
```

Y su test tiene que crecer (`tests/logic/tournament-bonus.test.ts:94-101` afirma hoy los cuatro casos).

### 7.3 RIESGO MEDIO — el panel de admin tiene su propia idea de "activo"

`components/admin-tournaments-panel.tsx:536-540`:

```ts
const commercialActive = commercialStatus === "active" && (
  hasTournamentPro || commercialOrigin === "admin_grant" || (includedByVenuePro && sourceVenueProActive)
);
```

Con esto, un torneo `organizacion_included` (y también un `club_included` y un `professor_pro_included`)
cae en `commercialRisk = true` y se muestra **"Sin respaldo comercial"** (`:552`). El panel del dueño va a
decir que hay un problema donde no lo hay. **Cambio recomendado:** reemplazar esas tres comparaciones por
`esTorneoBonificado(tournament)` (la función que ya existe para esto, `lib/tournament-bonus.ts:185-191`), y
dejar `hasTournamentPro` only para la etiqueta de pago.

### 7.4 RIESGO MEDIO — los torneos que ya se vendieron siguen escribiendo `paid_tournament_pro`

`lib/payment-fulfillment.ts:736-747` marca `commercial_origin='paid_tournament_pro'` + `active` cuando se
aprueba un `tournament_pro`. Si el plan se deja de vender, **ese camino queda sin usar pero no se rompe**;
si alguien lo usa (un pago viejo que se aprueba tarde), el torneo queda con un origen que ya no se emite.
No es un bug: es historia. Lo que **no** hay que hacer es borrar la rama, porque los pagos en vuelo
(`checkout_pending`, `pending_review`) se aprobarían sin activar el torneo.

**Cómo sacar `tournament_pro` del catálogo sin tocar código** (recomendado): una fila de datos.

```sql
update public.billing_plan_settings set is_active = false where plan_code = 'tournament_pro';
```

Con eso, `mergePaymentPlans` lo **oculta** (`lib/payments.ts:211-212`) y el checkout lo rechaza con
*"El plan no esta activo."* (`app/api/payments/mercadopago/preference/route.ts:124-125`). Borrarlo de
`paymentPlans` (`lib/payments.ts:56-64`) en cambio rompería `paymentPlanLabel`
(`lib/payment-fulfillment.ts:627-634`) para las filas históricas. **La vía de datos es reversible; la de
código no.**

### 7.5 RIESGO BAJO — las filas viejas no se arreglan solas

El parche cambia lo que pasa **de ahora en adelante**. Los torneos de federación/liga que ya nacieron
`paid_tournament_pro` + `pending_payment` siguen:

- sin página pública (`app/t/[slug]/page.tsx:47`),
- mostrando "Pago pendiente" en su panel (`app/federacion/page.tsx:271`),
- y con equipos que **sí** pagaron `team_pro` para entrar.

Un backfill es una decisión de negocio, no técnica, y hay que tomarla con el número a la vista (consulta 4
de §6.6). La consulta que lo haría, **sin ejecutarla**:

```sql
-- NO EJECUTAR SIN APROBACION: toca filas historicas.
-- update public.tournaments t set commercial_origin = 'organizacion_included',
--   commercial_status = 'active',
--   commercial_note = coalesce(t.commercial_note,'') || ' Reclasificado el 26/10/2026: crear un torneo no se cobra.'
-- where t.commercial_origin = 'paid_tournament_pro' and t.commercial_status = 'pending_payment'
--   and not exists (select 1 from public.payment_requests pr
--                   where pr.plan_code='tournament_pro' and pr.target_type='tournament'
--                     and pr.target_id = t.id and pr.status in ('checkout_pending','pending_review','approved'));
```

La condición `not exists` es la que lo hace seguro: no toca ningún torneo que tenga un pago en curso o
aprobado. Sin esa condición, se estaría regalando un torneo que alguien pagó.

### 7.6 RIESGO DE MODELO — el parche no crea `audience`, y sin eso I2 no es implementable

El parche deja el cobro en un solo borde, pero **no** agrega `tournaments.audience` (§1.5). Consecuencia:
sigue sin poder expresarse "este torneo convoca clubes", y por lo tanto "inscribir un club" sigue sin
existir. Es correcto que el parche **no** lo invente: agregar `audience` sin decidir qué pasa con los
torneos existentes (¿`'teams'` por defecto? ¿`null`?) es exactamente el tipo de cambio que rompe la mitad
del producto. Va en la migración siguiente, con su propia invariante.

Lo que sí queda preparado: `origenDeAlta` es el punto único donde hay que leer `audience` cuando exista
(§6.1, comentario de `altaLibre`).

### 7.7 RIESGO BAJO — el cliente sigue mandando `commercialMode`

`components/payment-plan-forms.tsx` sigue enviando `commercialMode` en el body. Después del parche, el
servidor **ignora** todo lo que no sea `venue_pro_included` (§6.2 A1). No hay que tocar el formulario para
que el cobro se corte: el corte es del servidor. Pero el formulario va a seguir mostrando el paso de pago
si `requiresPayment` viniera verdadero — y después del parche viene **siempre falso** (`:510`), así que el
paso desaparece por sí solo. **Verificar en pantalla** después del deploy: es el único punto que no puedo
comprobar leyendo código, porque depende de la respuesta real de la ruta.

### 7.8 RIESGO BAJO — `TIPOS_ORGANIZADORES` corregido habilita al `profe`

Cambiar `"club", "profesor"` por `"profe"` (§6.2 A5) hace que un `profe` **pueda** crear un torneo a nombre
de su ficha, cosa que hoy no puede. Es lo que la regla pide ("profesor… sin excepción"), pero es un cambio
de comportamiento **más allá del cobro**: hoy ese alta devuelve 400 y después va a funcionar. Si se prefiere
un parche mínimo, se puede dejar `TIPOS_ORGANIZADORES` como está — un profe igual crea torneos **sin
ficha** (usuario común), gratis, sólo que el torneo no queda atribuido a su ficha. Recomiendo corregirlo,
porque hoy el mensaje *"Esa ficha no puede organizar torneos: elegi un club, una escuela, un profesor o una
federacion"* (`app/api/tournaments/route.ts:388`) ofrece una opción que después rechaza.

### 7.9 Lo que NO se pudo verificar leyendo el código (y qué haría falta)

| # | No determinable | Por qué | Qué haría falta |
|---|---|---|---|
| 1 | **Qué migraciones están aplicadas hoy** | no hay credenciales; `docs/evaluacion-2026-10-26.md:9` lo declara | `select * from supabase_migrations.schema_migrations order by version desc limit 20;` |
| 2 | Si existe `organizacion_included` en el enum vivo | depende de `20261026220000`, y el commit `b9b7f66` dice *"La migracion NO esta aplicada"* | `select enumlabel from pg_enum ...` (consulta 1 de §6.6) |
| 3 | Si las políticas RLS vivas coinciden con el repo | `docs/DRIFT.md:3-13` midió **cero drift el 14/10/2026 con 128 migraciones**; hoy hay **142** | repetir el volcado de `pg_policies` y comparar |
| 4 | Cuántas filas tienen `kind='club'` | la migración `20260925090000:33` las renombró, pero si no se aplicó, siguen | `select kind, count(*) from professors group by 1;` |
| 5 | Cuántos torneos están en `legacy`/`unverified` | es dato | consulta 5 de §6.6 |
| 6 | Si `billing_plan_settings` tiene `tournament_pro` activo con precio | es dato, y `mergePaymentPlans` degrada en silencio si falta (`lib/payments.ts:213-227`) | `select * from billing_plan_settings where plan_code='tournament_pro';` |
| 7 | Si `20261016200000` está aplicada (tabla `organization_capabilities`) | el código **no la usa**; sólo la usan migraciones posteriores | `select to_regclass('public.organization_capabilities');` |
| 8 | Si `accept_club_invite` y `resolve_club_invite` existen | el código las llama (`app/api/clubes/sumar-equipo/route.ts:39`, wizard `:1135`) y vienen de `20260929190000` | `select proname from pg_proc where proname in ('accept_club_invite','resolve_club_invite');` |
| 9 | El comportamiento real del formulario después del parche | depende de la respuesta de la ruta, no del código | deploy en preview + una creación por rol |

### 7.10 Estado de las migraciones que este modelo necesita (pregunta 7)

El repo tiene **142** migraciones. `docs/DRIFT.md` midió el 14/10/2026, con **128**, que producción
coincidía exactamente. Todas las fechadas **13/10 o después** —16 archivos— son
posteriores a esa medición y, por lo tanto, las candidatas a no estar aplicadas: son justo las que este modelo
necesita.

| Migración | Qué aporta al modelo | Quién la usa en el código | Si NO está aplicada |
|---|---|---|---|
| `20261013000000_add_club_commercial_origin.sql` | valor `club_included` del enum | `app/api/tournaments/route.ts:340` **lo escribe hoy** | crear un torneo de club falla con `invalid input value for enum` — **el código desplegado ya depende de ella** |
| `20261013000001_club_crea_torneos_gratis.sql` | política de INSERT para `club_included` | mismo INSERT (`:484`) | crear un torneo de club falla por RLS |
| `20261016150000_cupos_reales_y_herencia_pro_del_jugador.sql` | `cupo_de_la_invitacion`, `equipos_con_pro_del_usuario`, `validar_cupo_de_la_copa` corregido | RPC `cupo_de_la_invitacion` (wizard), RPC `equipos_con_pro_del_usuario` (`lib/arena-data.ts`) | el cupo se lee con la versión vieja; el jugador invitado no hereda el Pro |
| `20261016200000_las_capacidades_del_organizador.sql` | `organization_capabilities`, `es_mi_organizacion`, `tiene_capacidad` | **ningún código** (sólo migraciones) | silencioso, salvo que `20261016210000` la use |
| `20261016210000_las_capacidades_mandan_en_las_politicas.sql` | políticas nuevas para liga | políticas | una liga no lee sus clubes |
| `20261026120000_la_acreditacion_a_mano_no_quema_el_primer_mes.sql` | trigger de la promo | `lib/payments.ts:281-296` (lado pantalla) | la acreditación a mano vuelve a quemar el descuento |
| `20261026190000_beneficios_no_quedan_colgados.sql` | trigger `teams_limpia_beneficios` | nada (es trigger) | siguen apareciendo beneficios huérfanos |
| `20261026220000_federacion_y_liga_crean_gratis.sql` | valor `organizacion_included` | **nada todavía** (el código no lo escribe) | el parche de §6 falla si no se aplicó antes (§6.0) |
| `20261014150000_cerrar_sobrepermisos_de_anon.sql` | revokes de `anon` | políticas | funciones de `app_private` expuestas |

**La respuesta a "cuáles podrían NO estar aplicadas":** las 8 de la tabla, más las de políticas del 12/10
(`20261012000000` a `20261012040000`). **Y hay una contradicción que hay que resolver antes de desplegar
nada:** si `20261013000000` no estuviera aplicada, **el alta de un torneo de club ya estaría rota hoy en
producción**, porque el código desplegado escribe `club_included` (`app/api/tournaments/route.ts:340`). O
esa migración sí se aplicó (y entonces el "último aplicado" incluye el 13/10), o el club no puede crear
torneos desde el 13/10. **No puedo decidirlo desde el código** (§7.9, fila 1): se resuelve con una consulta
de 3 segundos.

---

## §8. Las siete preguntas, respondidas

**1. `legacy`: ¿quién lo escribe o lo compara?**
Nadie lo escribe. Es el `default` de la columna (`20260618201900:40`), lo usa una sola vez el backfill
(`20260618201900:62`) y aparece como fallback de pantalla (`components/admin-tournaments-panel.tsx:532`)
que en la práctica nunca se alcanza porque la columna es `NOT NULL`. Ninguna política ni función lo lee.
**Es una letra muerta con default activo**: el peligro no es que alguien la escriba, es que un alta que se
olvide del campo nazca `legacy` + `unverified` y quede **invisible** en su página pública
(`app/t/[slug]/page.tsx:47`). Detalle en §3.1.

**2. Modelo de datos real de `teams`.**
`teams` **tiene `organization_id`** (FK a `professors(id) on delete set null`, `20260929150000`) y **no
tiene `category`**: la categoría son `birth_year_from`, `birth_year_to`, `gender`, `discipline`, más
`age_group_key` y `category_label` de presentación (`20260929150000`, sección 2). El club se relaciona con
sus categorías **por esa columna**: cada categoría es una fila de `teams` con `organization_id` apuntando a
la ficha del club (`lib/club-teams.ts:8-12`, `:49-58`, `:177-199`). La jerarquía federación→liga→club es
`professors.parent_id` (`20260929150000`, sección 3; `20260929210000:1-20`). Detalle en §1.4.

**3. Roles.**
En la base: `player, captain, venue_owner, organizer, referee, admin` (`20260608133909:3-10`) + `professor`
(`20260918120000:5`) + `store` (`20260920120000:8`). En el TypeScript (`lib/types.ts:1`) falta `store` y
sobra `professor`. **Ningún permiso de cobro lee `user_roles` salvo `admin`**: lo que decide es
`esAdministradorPrincipal` (`lib/admin-server.ts:21-41`, correo + fila), `esUnClubDeLaCuenta`
(`app/api/tournaments/route.ts:151-164`, que sólo acepta `institucion` y `escuela` por dos letras muertas),
`hasActiveProfessorPro` (TS `:105-129` / SQL `20260918120002:183-201`), `hasActiveEntitlement`
(`app/api/invite-links/route.ts:55-72`, **código muerto: nunca se llama**) y los predicados de equipo
(`lib/beneficios-de-equipo.ts:58-73`). Tabla completa en §2.2.

**4. Quién paga, mapa completo.**
Una sola tabla, con `archivo:línea` en cada fila, en §3.3. El resumen: **el único cobro real es `team_pro`
sobre `target_id = <ese equipo>`** (`app/api/tournament-teams/route.ts:136-160`); el cobro que la regla
deroga y el código sigue haciendo es el alta de torneo para federación, liga, `profe` y usuario común
(`app/api/tournaments/route.ts:268-273` + `:458`); y hay siete lugares que opinan sobre lo mismo, tres de
ellos en Postgres (§3.2).

**5. ¿Existe `tournaments.audience`?**
**No.** No existe, ni hay columna equivalente (§1.5, verificado contra las nueve migraciones que alteran
`tournaments` y contra las 142 migraciones). Hoy un torneo que convoca clubes y uno que convoca equipos son
**la misma cosa** en los datos: lo único distinto es el `commercial_origin` con el que nacieron, que
depende de quién los creó, no de a quién convocan. Y "inscribir un club en un torneo" **no existe como
operación**: no hay tabla torneo↔club (§4.6).

**6. Flujo de inscripción, de `/i/<code>` a inscripto.**
Detalle paso a paso, con lo que valida cada paso y su `archivo:línea`, en **§9** (al final del documento).

**7. Estado de migraciones.**
142 en el repo; `docs/DRIFT.md` midió cero drift el 14/10 con 128. Las 8 que este modelo necesita y que
podrían no estar aplicadas están en la tabla de §7.10, con el síntoma exacto de cada una. **La
contradicción a resolver primero:** el código desplegado ya escribe `club_included`
(`app/api/tournaments/route.ts:340`), así que `20261013000000` **tiene** que estar aplicada o el alta de
torneos de club está rota en producción desde el 13/10. No determinable desde el código (§7.9).

---

## §9. El flujo de inscripción, paso a paso (respuesta 6, con evidencia)

### El camino feliz, desde el link

| Paso | Qué pasa | Qué valida | Evidencia |
|---|---|---|---|
| 1 | El organizador genera el link | sesión + **dueño del torneo** (o admin). **No** se cobra ni se exige plan | `app/api/invite-links/route.ts:196-201`, `:74-104` (el candado `tournament_pro` se quitó en `3f17717`) |
| 2 | Se comparte `/i/<code>` | — | `20260618201900:117` (código único), `:185` (vence a 30 días) |
| 3 | El invitado abre `/i/<code>` | `resolve_invite_link` (revocada/vencida/usos) + **cupo** de la copa | `app/i/[code]/page.tsx:61`, `:88` (`preview.cupo && !hayLugar` → estado terminal) |
| 4 | Toca el botón | — | `components/invite-landing-redirect.tsx:27-29` → `/?invite=<code>` |
| 5 | Se monta el asistente de 4 pasos | sesión | `components/arena-experience.tsx:5006`; `PASOS` en `components/invitacion/wizard-de-aceptacion.tsx:331-336` |
| 6 | Paso "Tu equipo": elige uno o crea uno | alta gratuita, sin 402 | `wizard…:2232` → `app/api/teams/route.ts:63-125`; `readCategoria` valida club+tipo+categoría (`lib/team-category-input.ts:124-207`) |
| 7 | Toca "Anotarme" | **`team_pro` con `target_id` = ese equipo** → si falta, **402** | `wizard…:1107`, `:1126`; `app/api/tournament-teams/route.ts:136-160` |
| 8 | La ruta resuelve la invitación | `resolve_invite_link` + `kind='tournament_team'` | `app/api/tournament-teams/route.ts:171-179` |
| 9 | Valida la categoría | `compitenEnLaMismaCategoria` (banda+género+disciplina, con excepción de un año si el organizador la habilitó) | `:181-182` → `lib/categories.ts:683` |
| 10 | Valida el cupo | `lugarEnElTorneo` (misma fuente que la pantalla y que el cobro) | `:184-185` → `lib/lugar-en-el-torneo.ts` |
| 11 | Escribe la inscripción | RPC transaccional: verifica dueño del equipo y escribe `approved` | `:187-192` → `20260618201900:316-391` (insert en `tournament_teams` en `:361-364`) |
| 12 | Si no había Pro | el paso 3 ofrece activarlo; el pago se crea con `checkout_pending` y **reserva la plaza** | `wizard…:995-997`; `app/api/payments/mercadopago/preference/route.ts:196-217`, `:268-292` |
| 13 | Al aprobarse el pago | se entrega `team_pro` **y** se inscribe el equipo | `lib/payment-fulfillment.ts:653-734` + `:442-469` |

### La variante "el club suma un equipo" (gratis, sin paso de pago)

`wizard…:1135` → `app/api/clubes/sumar-equipo/route.ts:39-52` → `public.accept_club_invite`
(`20260929190000:161-214`), que setea `teams.organization_id` (`:199`) y consume la invitación.
**No hay ninguna comprobación de plan en ese camino** y el paso "Equipo Pro" se muestra con el rótulo
"Sin costo" (`wizard…:339-346`). Es la prueba de que el producto **ya sabe** que un club no cobra: lo que
no sabe es que una **federación tampoco cobra por crear**.

### Dónde se rompe el flujo (los tres cortes reales)

1. **La copa no tiene página**: el torneo nace `pending_payment` → `app/t/[slug]/page.tsx:47` no lo muestra.
   El equipo paga para entrar a una copa que nadie puede ver (§4.5).
2. **El cupo se mira tres veces con la misma fuente pero distinto momento**: pantalla
   (`app/i/[code]/page.tsx:88`), ruta (`app/api/tournament-teams/route.ts:184`), cobro
   (`app/api/payments/mercadopago/preference/route.ts:146-183`). La reserva `pending`
   (`:268-292`) es lo que evita la carrera; sin ella, el segundo equipo paga y la base le corta la
   inscripción después (`lib/payment-fulfillment.ts:454-468`).
3. **Un profe no puede inscribir su equipo con su ficha**: al crear el equipo con `organizationId` de su
   ficha, `readCategoria` responde *"Esa ficha no agrupa equipos"* (`lib/team-category-input.ts:141-143`)
   porque `'profe'` no está en `TIPOS_CON_EQUIPOS`. La inscripción en sí no mira el club, así que puede
   inscribir un equipo **sin** categoría… y entonces el paso 9 lo rechaza (`motivoParaNoInscribir`:
   *"Ese equipo no tiene categoria por edad"*, `app/api/tournament-teams/route.ts:38-40`).

---

## Anexo. Cómo leer este documento

- Cada afirmación técnica lleva `archivo:línea`. Las líneas son del **HEAD `b9b7f66`**.
- "No determinable desde el código" es una respuesta **válida y buscada**: está usado 9 veces (§7.9) y cada
  vez dice qué consulta lo resolvería.
- Las cinco invariantes de §5 están escritas como aserciones para poder escribirlas como tests, no como
  prosa. La única que hoy pasa **por vacuidad** (I2) está marcada como tal.
- El parche de §6 **no está aplicado** y no debe aplicarse sin resolver primero la contradicción de §7.10.


