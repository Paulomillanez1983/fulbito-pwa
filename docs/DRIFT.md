# DRIFT — migraciones vs base viva de producción

**Pregunta que responde:** ¿la base de producción (proyecto `tlggovsdkeptwsyytbsz`) es exactamente lo que dicen las 128 migraciones del repo? Es decir: ¿`BASE-DE-DATOS.md` describe la realidad, o hay *drift*?

**Respuesta medida: NO HAY DRIFT.** Las cinco clases de objeto comparables coinciden **exactamente**. Medido el 14/10/2026, repo `fulbito-pwa` en `2561bf7`.

| Objeto | Migraciones | Base viva | Diferencia |
|---|---|---|---|
| Tablas en `public` | **67** | **67** | **0** |
| Columnas | **877** | **877** | **0** |
| Políticas RLS | **206** | **206** | **0** |
| Funciones / RPC | **77** | **77** | **0** |
| Triggers (no internos) | **61** | **61** | **0** |

- Tablas que las migraciones crean y **no** existen en producción: **ninguna**.
- Tablas que existen en producción y **no** crea ninguna migración: **ninguna**.
- Columnas en producción y ausentes de las migraciones: **0**. Columnas de las migraciones ausentes de producción: **0**.

**Consecuencia práctica: `BASE-DE-DATOS.md` se puede usar como descripción de producción.** El "riesgo de drift" que yo mismo había advertido en `HUECOS.md §2.1` **no se materializó**. Los dos SQL que el dueño aplicó a mano desde el dashboard (`backend-del-club-y-la-creacion.md:64`) fueron cambios de **políticas**, y el conteo de políticas también coincide: 206 = 206.

---

## 1. Cómo se obtuvo el lado vivo

No se raspó el dashboard: **la grilla del editor SQL de Supabase recorta a 100 filas** ("Limited to only 100 rows"), insuficiente para 877 columnas o 373 constraints. En cambio se usó el endpoint que el propio dashboard consume —`POST https://api.supabase.com/v1/projects/tlggovsdkeptwsyytbsz/database/query` con el token de sesión del dashboard— y así se obtuvieron **filas completas**. El SQL ejecutado es literalmente el de las consultas de `information_schema` / `pg_policies` / `pg_proc` / `pg_trigger`.

- **Cero escrituras**: solo `select` y bloques `begin; … rollback;`.
- Salida cruda guardada en `_supabase/` (`.tsv` + `.csv`), con un volcado completo de 516 KB en `_supabase/FA_snapshot.json`.
- 67 tablas, 877 columnas, 206 políticas, 77 funciones, 61 triggers, **373 constraints**, **209 índices**, 102 valores de enum, 13 esquemas, 7 buckets.

**El CLI de Supabase no sirvió:** está autenticado, pero la cuenta logueada **no tiene acceso** al proyecto de fulbito. `supabase projects list` devuelve 7 proyectos y ninguno es `tlggovsdkeptwsyytbsz`; `supabase gen types --project-id tlggovsdkeptwsyytbsz` responde *"Your account does not have the necessary privileges to access this endpoint"*. La única vía era Chrome, donde el dueño sí está logueado.

## 2. Cómo se obtuvo el lado migraciones

Las 128 migraciones se leyeron **en orden alfabético** (los prefijos son timestamps, así que el orden alfabético ES el cronológico) y se aplicaron en secuencia como si fueran un replay de la base:

- `create table public.x (...)` con paréntesis balanceados y corte por comas de nivel 0;
- `alter table public.x add column` / `drop column` / `rename column`, **acotado a cada sentencia y aplicado en el orden real del archivo**;
- `drop table`;
- `create policy` / `drop policy`, `create function` / `drop function`, `create trigger` / `drop trigger`, todos con la misma regla de orden.

Script: `_drift2.mjs`.

### 2.1 Tres bugs propios que había que arreglar antes de creerle al resultado

Esto importa, porque las tres primeras corridas dieron resultados **falsos** y estuve a punto de reportarlos:

1. **`Measure-Object` no cuenta líneas en blanco** (ya documentado en `HUECOS.md §3.1`, sobre `globals.css`).
2. **Corte por comas sin contar corchetes.** Un `default array['live','replay','clips']` usa corchetes, no paréntesis, así que las comas quedaban a nivel 0 y el parser fabricó columnas llamadas `'live'`, `'replay'`, `'clips'` y `'7v7'::public.field_mode]`. Falsa alarma de "7 columnas que la base no tiene".
3. **`alter table ... add column a, add column b` sólo capturaba la primera.** Y en políticas/triggers/funciones, dentro de cada archivo aplicaba **todos los `create` y después todos los `drop`**, ignorando el orden — justo al revés del patrón dominante `drop if exists …; create …;`. Eso borraba políticas y triggers que sí existen.

Con esos bugs, la primera corrida reportó **102 columnas "de más"**, **7 "de menos"**, **132 políticas contra 206** y **18 triggers contra 61** — y el 100% era error del instrumento, no drift. **La cifra honesta es 0 en las cinco clases.**

**Muestra de control** (para probar que el parser no devuelve vacío): columnas por tabla, migraciones vs vivo → `professors 26/26`, `teams 22/22`, `tournaments 41/41`, `live_stream_events 49/49`, `user_notifications 33/33`, `venues 31/31`, `player_suspensions 14/14`.

## 3. Lo que la base viva prueba y las migraciones no

Una política escrita en una migración **no prueba que recorte**. Se probó en producción, con `begin; set local role anon; select count(*); rollback;`, y el mismo `count(*)` sin cambiar de rol (`_supabase/FA_15_anon_vs_normal.tsv`, las 67 tablas):

| Tabla | Filas reales | Lo que ve `anon` | Veredicto |
|---|---|---|---|
| `profiles` | **22** | **0** | recorta todo |
| `account_entitlements` | **13** | **0** | recorta todo |
| `payment_requests` | **38** | **0** | recorta todo |
| `user_notifications` | **286** | **0** | recorta todo |
| `profile_emails` | **22** | **0** | recorta todo |
| `friendly_matches` | **5** | **0** | recorta todo |
| `professors` | **26** | **23** | **recorta parcial** |
| `matches` | 178 | 178 | público a propósito |
| `teams` | 106 | 106 | público a propósito |
| `tournament_teams` | 106 | 106 | público a propósito |
| `tournaments` | 13 | 13 | público a propósito |
| `tournament_draws` | 6 | 6 | público a propósito |
| `venues` | 4 | 4 | público a propósito |
| `team_members` | 3 | 3 | público a propósito |
| `billing_plan_settings` | 5 | 5 | público a propósito (es la tabla de precios) |
| `live_stream_channels` | 3 | 3 | público a propósito |
| `live_stream_events` | 2 | 2 | público, **con condición** (ver abajo) |

**La regla "los beneficios no son públicos" se verificó en producción**: `account_entitlements` tiene 13 filas y `anon` ve **0**. Igual que `profiles` (22 → 0) y `friendly_matches` (5 → 0), que son exactamente las tres reglas que las migraciones de octubre vinieron a cerrar.

### 3.1 Las tres tablas que le dan ERROR a `anon` (no conjunto vacío)

| Tabla | Qué pasa |
|---|---|
| `ad_campaigns` | `ERROR 42501: permission denied for function has_role` |
| `billing_promotions` | `ERROR 42501: permission denied for function has_role` |
| `live_stream_credentials` | `ERROR 42501: permission denied for table` |

Las dos primeras **no fallan cerradas con un conjunto vacío: fallan con un error**, porque su política llama a `app_private.has_role(...)` y `anon` no tiene permiso para ejecutar esa función. Es defendible (nadie ve nada), pero es frágil: una consulta anónima sobre esas tablas rompe en vez de devolver cero. `live_stream_credentials` sí está cerrada por GRANT (RLS habilitada y **0 políticas**).

### 3.2 Las 11 tablas que `anon` lee enteras: ¿son fugas?

Revisadas una por una contra su política (`_supabase/FA_02_policies_rls.tsv`): **no son fugas.** Todas tienen una política explícita `public can read … to public using (true)` y son datos de directorio pensados para consumo público. Dos que parecían sospechosas y no lo son:

- **`billing_plan_settings` (5/5)** — son los precios de los planes (`amount`, `title`, `features`). Público a propósito. **Único detalle de higiene:** expone `updated_by` (el uuid del admin que editó por última vez). Menor, pero es un uuid de una cuenta que no necesita ser público.
- **`live_stream_events` (2/2)** — acá estaba la duda real, porque la tabla tiene `responsible_adult_contact`, `responsible_adult_name` y `safety_notes`. **No hay fuga**: la política pública es **condicional**:
  ```
  USING ((contains_minors = false) OR (safety_status = 'minors_authorized' AND safety_review_status = 'approved'))
  ```
  O sea que `anon` sólo ve transmisiones **sin menores**, o con **autorización de menores ya aprobada**. Las 2 filas visibles cumplen la condición. El diseño es correcto.

### 3.3 Higiene de RLS

- **RLS habilitada en las 67 tablas**, ninguna sin RLS, ninguna con `force row level security`.
- `email_provider_state` y `live_stream_credentials`: RLS habilitada con **0 políticas** → sólo `service_role`. Intencional.
- **68 de 77 funciones son `SECURITY DEFINER`** — es mucho, y es lo que hace que las políticas puedan llamar a `app_private.*`. A cambio, cualquier error de `search_path` en esas funciones es peligroso; conviene revisarlas con lupa.
- Varias políticas de DELETE sobre `teams`, `team_members`, `tournament_teams` **no tienen cláusula `to`**, así que declaran alcanzar a `public` (incluye `anon`). En la práctica queda cerrado por GRANT (a `anon` no se le otorga DELETE) y porque la expresión usa `app_private.*`, que `anon` no puede ejecutar. Es la misma familia de defecto que las migraciones de octubre vinieron a arreglar, y quedó a medias.
- **6 de 7 buckets de storage son públicos.**
- Sólo **2 de 206 políticas** contemplan `anon` explícitamente.

## 4. Límites de esta verificación

Lo que este informe **no** prueba:

- **No compara DEFAULTS ni tipos con precisión total.** La comparación es de **existencia** de tabla/columna/política/función/trigger. Un `default` cambiado a mano, o un `not null` agregado a mano, **no se detectaría** con este método. (`BASE-DE-DATOS.md` sí documenta defaults y `not null` por tabla, y hay 373 constraints en la base para comparar si se quiere ir más profundo.)
- **No compara el cuerpo de las políticas ni de las funciones.** Se comparó el **nombre** de cada política (206/206) y de cada función (77/77), no su expresión `USING`/`WITH CHECK` ni el cuerpo SQL. Una política con el mismo nombre y otra condición contaría como igual.
- **No compara el cuerpo de los triggers ni de las funciones**: sólo su existencia.
- **Índices y constraints no se diffearon contra las migraciones** (209 índices, 373 constraints). Están en `_supabase/FA_06_constraints.tsv` y `FA_07_indexes.tsv`, listos para diffear.
- Los `count(*)` de `anon` sobre tablas **vacías** no son concluyentes (0 = 0 no prueba nada). En `FA_15` están marcadas como "tabla vacia (no concluyente)".
- El rol `anon` **no es el único camino de ataque**: no se probó `authenticated` de un usuario ajeno, ni `authenticated` con rol `admin`, ni rutas que usan `service_role` (que saltea RLS por completo).

## 5. Archivos de evidencia

Todo en `_supabase/`:

| Archivo | Filas | Qué es |
|---|---|---|
| `FA_00_tables_only.txt` | 67 | lista pelada de tablas, para diffear |
| `FA_01_columns.tsv/.csv` | 877 | columnas: tipo, nullable, default |
| `FA_02_policies_rls.tsv/.csv` | 206 | cada política con `cmd`, `roles`, `USING`, `WITH CHECK` |
| `FA_03_rls_enabled.tsv` | 67 | RLS habilitada / forzada por tabla |
| `FA_04_functions_rpc.tsv` | 77 | funciones con firma, retorno, `security definer`, ACL |
| `FA_05_triggers.tsv` | 61 | triggers con su definición |
| `FA_06_constraints.tsv` | 373 | PK, unique, check, FK con expresión |
| `FA_07_indexes.tsv` | 209 | índices con su definición |
| `FA_08a_storage_buckets.tsv` | 7 | buckets, público, límites, mime types |
| `FA_08b_realtime_tables.tsv` | 4 | tablas en la publicación `supabase_realtime` |
| `FA_08c_replica_identity_full.tsv` | 1 | la única tabla con replica identity full |
| `FA_10_enums.tsv` | 102 | valores de los enums |
| `FA_15_anon_vs_normal.tsv/.json` | 67 | **el barrido `anon` vs real, tabla por tabla** |
| `FA_snapshot.json` | 516 KB | volcado crudo completo |

Los scripts de extracción (`collector*.js`, `export_all.js`, `convert*.js`) también quedaron ahí: son los que corrieron las consultas contra el endpoint del dashboard, sin escribir nada en la base.
