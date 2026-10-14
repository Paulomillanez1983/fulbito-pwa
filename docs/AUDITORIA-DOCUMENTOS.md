# AUDITORÍA DE LOS DOCUMENTOS DEL DUEÑO — Fulbito Arena

**Fecha de esta auditoría:** 14/10/2026 · **Repo auditado (solo lectura):** `C:\Users\paulo\AccioWork\2026-10-07-18-12-15-314-3b60b420\fulbito-pwa`, rama `main`, HEAD = `2561bf7b6bd57a8e59d4eb7328a232fd3f5216cd` (`git status --porcelain` solo marca `M tsconfig.tsbuildinfo`).
**Documentos auditados:** todos los `.md` de `C:\Users\paulo\AccioWork\2026-10-09-20-30-02-630-349147a6\` (27 archivos) **más** `qa/QA-FULBITO.md` dentro del repo (28 en total).

**Regla que aplico:** nada se afirma sin evidencia de esta ronda. Cada verificación cita el documento *y* la evidencia del código o la migración. Lo que no pude verificar ni refutar va a §4.

---

## 1. Inventario de documentos

Tamaño y fecha tomados del disco (bytes exactos, `LastWriteTime` local).

| Archivo | Bytes reales | Modificado (real) | De qué trata |
|---|---:|---|---|
| `analisis-base-torneos-db.md` | 61.309 | 2026-10-11 21:07:26 | Auditoría del SQL: tablas, políticas RLS, fugas, consistencia del esquema |
| `analisis-base-torneos-sync.md` | 28.528 | 2026-10-11 21:07:08 | Capa de datos y sincronización: cortes globales, caché, tiempo real |
| `analisis-logica-torneos-y-equipo.md` | 11.381 | 2026-10-11 21:08:52 | Síntesis de la lógica de torneos y el camino de Equipo Pro |
| `analisis-maquina-de-estados-torneo.md` | 27.785 | 2026-10-11 21:18:38 | Máquina de estados y caminos de escritura del torneo, con los huecos |
| `ARQUITECTURA-FULBITO.md` | 16.601 | 2026-10-13 08:29:57 | Arquitectura real: club/equipo/categoría y quién paga |
| `backend-del-club-y-la-creacion.md` | 7.283 | 2026-10-13 12:19:20 | El backend del club ya existe; falta la puerta de entrada |
| `creacion-instantanea-y-checklist.md` | 13.341 | 2026-10-14 08:03:01 | Qué tecnología conviene para crear entidades (instant create + checklist) |
| `diseno-backend-torneos-p0.md` | 7.219 | 2026-10-11 21:20:13 | Diseño del backend de torneos: teoría (5 invariantes) y plan P0 |
| `diseno-creacion-completa.md` | 18.286 | 2026-10-14 09:01:23 | Diseño completo de la creación (rol CEO): las 4 puertas y el checklist |
| `fix-pago-mercadopago.md` | 7.041 | 2026-10-09 21:10:20 | Corrección del pago con Mercado Pago (retroceso reportado) |
| `fulvito-mapa-backend.md` | 46.848 | 2026-10-09 20:36:02 | Mapa de backend, datos e integraciones (endpoints) |
| `fulvito-mapa-rutas.md` | 31.573 | 2026-10-09 20:35:50 | Mapa de rutas, pantallas y flujos |
| `informe-camino-invitacion-whatsapp.md` | 4.955 | 2026-10-09 21:34:35 | Por qué los 4 pasos no aparecen al abrir desde WhatsApp |
| `informe-p02b-dependencias.md` | 18.174 | 2026-10-11 22:30:49 | P0.2b — de quién es el perfil que necesita cada pantalla |
| `informe-p05b-dependencias.md` | 23.635 | 2026-10-11 22:50:26 | P0.5b — acotar `team_staff`, actas y confirmaciones |
| `informe-p1-tiempo-real.md` | 10.218 | 2026-10-12 00:05:43 | P1.4 — fixture y posiciones al día dentro de `/app` |
| `informe-pago-mp-mecanica.md` | 23.490 | 2026-10-09 20:56:33 | Mecánica del pago MP en el wizard de invitación |
| `informe-pago-mp-ui.md` | 22.241 | 2026-10-09 20:56:55 | Retroceso de la UI de pago (Equipo Pro → MP), reconstrucción con evidencia |
| `informe-profiles-lecturas.md` | 19.912 | 2026-10-11 21:44:46 | Todas las lecturas de `profiles` en la app |
| `informe-ux-equipo-ya-tengo-app.md` | 34.470 | 2026-10-09 21:49:18 | Inventario UX: crear equipo y activar Equipo Pro con la app abierta |
| `PROMPT-CONOCIMIENTO-TOTAL.md` | 16.214 | 2026-10-14 09:09:59 | Prompt de arranque: conocimiento total (prod `2561bf7`) |
| `PROMPT-QUIRURGICO.md` | 17.959 | 2026-10-13 12:35:35 | Prompt quirúrgico de arranque para una sesión nueva |
| `QA-FULBITO.md` | 16.611 | 2026-10-11 22:25:17 | Registro de QA (copia de la carpeta; hasta 11/10) |
| `revision-actualizacion-todos-los-usuarios.md` | 7.591 | 2026-10-11 21:19:57 | Que la actualización llegue a todos (web, PWA, app, iPhone…). |
| `revision-ux-equipo-4-pasos.md` | 8.347 | 2026-10-09 21:50:17 | Revisión UX: crear equipo + activar Equipo Pro |
| `supabase_findings.md` | 2.702 | 2026-10-13 10:25:48 | Registro de la aplicación de SQL en Supabase (enum + política) |
| `verificacion-deploys-invitaciones.md` | 9.875 | 2026-10-09 20:45:45 | Verificación de deploys de producción (retroceso en invitaciones) |
| **(repo)** `qa/QA-FULBITO.md` | 58.411 | 2026-10-14 08:20:48 | Registro canónico de QA del repositorio (355 líneas; hasta 13/10) |

> Nota: la carpeta del dueño también contiene ~40 archivos NO-`.md` (`.txt`, `.js`, `.mjs`, `.png`) que **no** son documentos a auditar (scripts de depuración y salidas temporales).

---

## 2. Afirmaciones VERIFICADAS (el documento dice la verdad; el código lo respalda)

Estas son las que le permiten al dueño confiar en los documentos.

**V1 — "48 rutas POST" — VERDADERA.**
- Documento: `diseno-creacion-completa.md:17` (*"**48 rutas POST** existen en la API"*), `:112`; `PROMPT-QUIRURGICO.md:116` (*"Son **48 POST** en la API"*).
- Evidencia: `Get-ChildItem app/api -Recurse -Filter route.ts | Select-String "^export async function POST|^export function POST"` → **48** coincidencias en 48 archivos (65 `route.ts` en total; 27 con `GET`).

**V2 — "17 rutas las maneja un usuario" — VERDADERA (por muestreo exhaustivo).**
- Documento: `diseno-creacion-completa.md:17-26` nombra las 17.
- Evidencia: las 17 rutas nombradas (`teams`, `teams/categoria`, `tournaments`, `tournaments/[tournamentId]/draw|match-sheet|staff`, `tournament-teams`, `clubes/sumar-equipo|invitar-equipo|cuerpo-tecnico|afiliacion`, `invite-links`, `payments/mercadopago/preference|subscription|cancel-checkout|webhook`, `almacenamiento/firma`) existen y tienen handler `POST` en el listado de V1.

**V3 — "6 pestañas" con cita `components/arena-experience.tsx:135-140` — VERDADERA.**
- Documento: `diseno-creacion-completa.md:28` (*"las **6 pestañas** … `arena-experience.tsx:135-140`"*).
- Evidencia: las líneas **135-140** de `components/arena-experience.tsx` son exactamente las 6 entradas del arreglo `tabs`: `home` (Inicio), `matches` (Partidos), `league` (Torneos), `squad` (Equipo), `venues` (Canchas), `professors` (Profes).

**V4 — `app/globals.css` tiene 47.838 líneas — VERDADERA.**
- Documento: `PROMPT-CONOCIMIENTO-TOTAL.md:174` (*"medido el 14/10/2026: **47.838**"*).
- Evidencia: `(Get-Content app/globals.css).Count` = **47.838**; `[System.IO.File]::ReadAllText(f).Length` = **1.172.489** bytes; 0 secuencias CRLF. Ver §7 (caso metodológico).

**V5 — "128 migraciones .sql" — VERDADERA.**
- Documento: `PROMPT-CONOCIMIENTO-TOTAL.md:45,65,188`.
- Evidencia: `(Get-ChildItem supabase/migrations -File).Count` = **128** (508.316 bytes ≈ 496 KB).

**V6 — "94 archivos en tests/security" — VERDADERA.**
- Documento: `PROMPT-CONOCIMIENTO-TOTAL.md:46,66`.
- Evidencia: `(Get-ChildItem tests/security -File).Count` = **94**.

**V7 — "tests/logic (26 archivos)" — VERDADERA.**
- Documento: `PROMPT-CONOCIMIENTO-TOTAL.md:67`.
- Evidencia: `(Get-ChildItem tests/logic -File).Count` = **26**.

**V8 — "`professors` tiene `unique (owner_id, kind)`" — VERDADERA.**
- Documento: `PROMPT-CONOCIMIENTO-TOTAL.md:168`; `diseno-creacion-completa.md:166`.
- Evidencia: `supabase/migrations/20260924120000_professors_una_por_tipo.sql:29-31` → `create unique index if not exists professors_una_por_tipo on public.professors (owner_id, kind) where owner_id is not null`.

**V9 — "`professors.parent_id` es nullable y `on delete set null` (líneas 122, 131-132, 139)" — VERDADERA.**
- Documento: `diseno-creacion-completa.md:148-151`; `PROMPT-CONOCIMIENTO-TOTAL.md:152`.
- Evidencia: `supabase/migrations/20260929150000_teams_categoria_y_organizacion.sql:122` (`add column if not exists parent_id uuid;`), `:131-132` (`foreign key (parent_id) references public.professors(id) on delete set null`), `:139` (`check (parent_id is null or parent_id <> id)`).

**V10 — "La afiliación es una RELACIÓN, no una pertenencia" (citas exactas) — VERDADERA.**
- Documento: `diseno-creacion-completa.md:156-158`; `PROMPT-CONOCIMIENTO-TOTAL.md:152`.
- Evidencia: `components/federation-panel.tsx:23` (*"La afiliacion es una RELACION … y no una pertenencia"*); `components/club-affiliation.tsx:101` (`<option value="">Sin federacion ni liga</option>`), `:112` (*"Dejar sin federacion"*).

**V11 — "la inscripción devuelve 402 `team_pro_required`" — VERDADERA.**
- Documento: `ARQUITECTURA-FULBITO.md:74`; `creacion-instantanea-y-checklist.md:52`.
- Evidencia: `app/api/tournament-teams/route.ts:134` (`code: "team_pro_required"`), `:137` (`{ status: 402 }`).

**V12 — El TACHADO del falso defecto EXISTE (pista a) — VERDADERA.** Ver §3-D4 y §6.

**V13 — El commit `29e94e8` existe y su asunto es el alegado (pista b) — VERDADERO.**
- Documento: `creacion-instantanea-y-checklist.md:143`, `diseno-creacion-completa.md:99`.
- Evidencia: `git log --all --oneline` → `29e94e8 El resumen del alta de ficha ahora dice de que tipo es` (fecha `2026-10-13 12:10`).

**V14 — El enum `tournament_commercial_origin` incluye `club_included` y la política de INSERT existe — VERDADERA.**
- Documento: `supabase_findings.md:12,18,22`.
- Evidencia: `supabase_findings.md` (leído) lista los 6 valores y las 5 políticas, entre ellas `club owners can create club tournaments | INSERT`; en el repo, `supabase/migrations/20261013000000_add_club_commercial_origin.sql` y `20261013000001_club_crea_torneos_gratis.sql` contienen `club_included`.

**V15 — "El panel del club… 5 solapas" y `club-panel.tsx` 396 líneas — VERDADERO.**
- Documento: `ARQUITECTURA-FULBITO.md:119,123`.
- Evidencia: `components/club-panel.tsx` tiene 396 líneas y su estado es `useState<"equipos" | "cuerpo" | "invitar" | "torneos" | "inscripciones">` → 5 solapas exactas.

---

## 3. Afirmaciones ❌ FALSAS / ⚠️ DESACTUALIZADAS

Leyenda: **❌ FALSA** = nunca fue cierto. **⚠️ DESACTUALIZADA** = fue cierto y dejó de serlo (se indica desde qué commit/migración).

---

### D4 — ❌ FALSA · "Elegir el rol 'Club' des-selecciona 'Fútbol'" (la disciplina)

**Qué dicen los documentos (sin tachar):**
- `PROMPT-QUIRURGICO.md:218` → *"1. **Elegir el rol "Club" DES-SELECCIONA "Futbol"** (la disciplina): se comportan como un radio cruzado. Hay que volver a elegir la disciplina."* (y `:222` *"Arreglá los dos"*).
- `backend-del-club-y-la-creacion.md:55` → *"1. **Elegir el rol "Club" des-selecciona "Futbol"**: se comportan como un radio cruzado…"*; `:95` *"Arreglar los dos defectos del alta de ficha (rol/disciplina y el resumen). Es la puerta y hoy está trabada."*

**Qué dice la realidad:**
- El tipo y la disciplina son **dos estados independientes** en `components/professors-screen.tsx`: `const [kind, setKind] = useState("")` (`:352`) y `const [disciplines, setDisciplines] = useState<string[]>([])` (`:342`).
- El toque del chip de tipo solo hace `onClick={() => setKind(puerta)}` (`:698`); **no** toca `disciplines`. La disciplina se cambia por su propia función `toggleDiscipline` (`:442`).
- Los propios documentos reconocen que se midió y era falso: `creacion-instantanea-y-checklist.md:142` (*"**FALSO.** Se leyó el estado real de los chips (`aria-pressed`) …"*) y `PROMPT-CONOCIMIENTO-TOTAL.md:180` (*"❌ 'Elegir Club deselecciona Fútbol' — **NO EXISTE**"*).

**Desde qué cambió:** no cambió — **nunca fue cierto**. El "defecto medido" original era una mala lectura de pantalla (el resaltado del chip se mueve y *parece* que se destildó). Por eso es ❌ FALSA.

**Tachado (pista a) — VERIFICADO:** el tachado existe.
- `diseno-creacion-completa.md:99` → *"1. ~~**Los 2 defectos del alta de ficha**~~ → **CERRADO 14/10.** De los dos, uno **NO EXISTÍA** ("elegir Club des-selecciona Fútbol" era una mala lectura…) y el otro **ya estaba arreglado** desde `29e94e8`."* (también en `:73` y `:97`).
- `creacion-instantanea-y-checklist.md:97` → *"… ~~medí **dos defectos**: elegir el rol "Club" **des-selecciona "Futbol"**, y el resumen **no muestra** el rol elegido~~ **CORREGIDO 14/10 — ver §10**"* (y `:123` tachando *"Antes de construir…"*).
- **Conclusión:** el tachado está en los dos documentos que nombró el dueño, **pero NO** en `PROMPT-QUIRURGICO.md` (`:218`) ni en `backend-del-club-y-la-creacion.md` (`:55,95`), que siguen afirmándolo como defecto real y a arreglar.

---

### D5 — ⚠️ DESACTUALIZADA · "El resumen previo a publicar no muestra el rol"

**Qué dicen los documentos:**
- `PROMPT-QUIRURGICO.md:220-221` → *"2. **El resumen previo a publicar no muestra el rol**: dice 'PRUEBA ADB CLUB / Villa Allende / Futbol' y omite que es un **Club**. Arreglá los dos…"*
- `backend-del-club-y-la-creacion.md:56` → mismo texto; `:95` lo lista a arreglar.

**Qué dice la realidad:** estaba arreglado desde `29e94e8` (asunto: *"El resumen del alta de ficha ahora dice de que tipo es"*, `2026-10-13 12:10`). Los documentos actualizados lo confirman: `creacion-instantanea-y-checklist.md:143` (*"**YA ESTABA ARREGLADO** desde `29e94e8`"*) y `diseno-creacion-completa.md:99` (*"el otro **ya estaba arreglado** desde `29e94e8`"*). **Desde:** commit `29e94e8`.

---

### D1 / D2 — ⚠️ DESACTUALIZADAS · El número de migraciones (119 / 120 vs 128 reales)

- **119:** `analisis-base-torneos-db.md:8` (*"**119** migraciones … (~491 KB)"*); `analisis-logica-torneos-y-equipo.md:4` (*"las 119 migraciones"*); y la copia `QA-FULBITO.md` (carpeta):27.
- **120:** `ARQUITECTURA-FULBITO.md:4` (*"leído en las 120 migraciones"*).
- **Realidad:** **128** migraciones (`Get-ChildItem supabase/migrations -File` = 128; 508.316 bytes). El propio `analisis-base-torneos-db.md:5` fecha su corte (*"migraciones hasta `20261010150000`"*), o sea que el 119 es un snapshot honesto pero viejo. **Desde:** las migraciones posteriores al 11/10 (familias `20261012*`, `20261013*`). `PROMPT-CONOCIMIENTO-TOTAL.md:45,188` ya dice 128 (correcto).

---

### D3 — ⚠️ DESACTUALIZADA · "`professors-screen.tsx` (98 KB)"

- Documento: `PROMPT-QUIRURGICO.md:125` (*"`components/professors-screen.tsx` (**98 KB** — el alta de ficha…)"*). El mismo número vive en `scripts/mapa.mjs:5` y en el `docs/INDICE.md` generado (`docs/INDICE.md:20`: *"`components/professors-screen.tsx` | 2042 | 98 KB"*).
- **Realidad:** **112.569 bytes ≈ 110 KB** y **2.301 líneas** (`(Get-Item).Length` = 112569; `(Get-Content).Count` = 2301). El archivo creció después de `a38843f`.
- **Desde:** los commits del 14/10 que tocaron ese archivo (`git diff --name-only a38843f..HEAD` incluye `components/professors-screen.tsx`): `94cd92d`, `bf5d750`, `2561bf7`.

---

### D6 — ⚠️ DESACTUALIZADA · "El club NO crea torneos gratis" (ARQUITECTURA)

- Documento: `ARQUITECTURA-FULBITO.md:88-97` (§2.3) → *"Vos dijiste: 'los clubes pueden crear torneos de forma gratuita'. El código **no** hace eso"*, citando `app/api/tournaments/route.ts:228-233/244-250/386/436`.
- **Realidad:** ese comportamiento **ya cambió**. En el repo actual, `app/api/tournaments/route.ts:337-338` pone `commercialMode = "club_included"` para un club de la cuenta, `:445` escribe `commercial_status = "active"` y `:501` devuelve `includedByClub: commercialMode === "club_included"`. Migraciones: `supabase/migrations/20261013000000_add_club_commercial_origin.sql` y `20261013000001_club_crea_torneos_gratis.sql`.
- **Desde:** commit `a49d844` (*"El club que organiza no paga el torneo…"*, `2026-10-13 09:34`). El propio `ARQUITECTURA-FULBITO.md:3` está anclado a producción `4c7306f` (07:57), **anterior** a ese commit; y `backend-del-club-y-la-creacion.md:43,64` (11:47) ya lo cuenta bien.

---

### D7 — ⚠️ DESACTUALIZADA / INEXACTA · "La regla de no pasar de 20.000 bytes por archivo — inventada, no existe"

- Documento: `PROMPT-CONOCIMIENTO-TOTAL.md:182` → *"⚠️ **"Existe una regla de no pasar de 20.000 bytes por archivo"** — inventada, no existe."*
- **Realidad (lo que encontré, con el alcance exacto):** la regla **existe, pero acotada a UN archivo**, no "por archivo" en general. En `tests/security/source-invariants.test.mjs:345`:
  `assert.ok(Buffer.byteLength(paymentConsole, "utf8") < 20000, "payment-console.tsx debe seguir siendo un orquestador chico");`
  Y `components/payment-console.tsx` pesa hoy **19.940 bytes** (apenas por debajo del tope — a un byte de fallar).
- **El tope "grande" y real está en `TOPE-DE-PESO.md` (raíz del repo), y es OTRO número y OTRO alcance:** `TOPE-DE-PESO.md:5` → *"`components/arena-experience.tsx` no puede pasar de **270.000 bytes**. Lo vigilan trece pruebas de `tests/security/`, todas con el mismo límite escrito (`< 270000`)"*. Es decir: **270.000 bytes para `arena-experience.tsx`** + **20.000 bytes para `payment-console.tsx`**. No existe un tope general "por archivo".
- **Conclusión:** la afirmación "por archivo" es falsa como regla general (el dueño tiene razón en eso), **pero** el documento se pasa de largo al decir "no existe": **sí existe un 20.000 acotado a `payment-console.tsx`**. Por eso la marco INEXACTA, no falsa.

---

### D8 — ⚠️ DESACTUALIZADO · `docs/INDICE.md` (el mapa generado) quedó viejo (pista c)

- El mapa lo genera `scripts/mapa.mjs` (`npm run mapa`, escribe `docs/INDICE.md`). Fue regenerado en `a38843f` (*"El mapa del codigo, generado: 6.554 KB resumidos en 94 KB"*, `2026-10-13 12:39`).
- **Verificación por muestreo (sin escribir el repo):** `git diff --name-only a38843f..HEAD` → `app/globals.css`, `components/professors-screen.tsx`, `lib/ficha-completitud.ts`, `package.json`, `qa/QA-FULBITO.md`, `tests/logic/ficha-completitud.test.ts`, `tests/security/alta-minima-y-checklist.test.mjs`.
- **El índice commiteado NO menciona los archivos nuevos:** `Select-String docs/INDICE.md -Pattern "ficha-completitud|alta-minima-y-checklist"` → **0 coincidencias**. (Corrí `node scripts/mapa.mjs --consola` con `cwd` = repo —NO escribe— y el mapa fresco sí los lista: **3** coincidencias.)
- **Además, el índice tiene números viejos:** `docs/INDICE.md:20` dice `professors-screen.tsx | 2042 | 98 KB`; el mapa fresco dice `| 2301 | 110 KB`. Los conteos por carpeta también difieren (ver §5).
- **Conclusión:** `docs/INDICE.md` está **desactualizado** respecto de los 128 archivos de migración (esos 128 sí están, `:549-613`) y del árbol de `app/`/`components/`/`tests/`: **le faltan al menos 3 archivos** creados después de `a38843f`. No lo regeneré para no escribir el repo (regla del enunciado).

---

### D9 — ⚠️ DESACTUALIZADO · `TOPE-DE-PESO.md` (raíz del repo): el "trece" y el 241.230

- `TOPE-DE-PESO.md:5` dice que el tope lo vigilan *"**trece** pruebas de `tests/security/`, todas con el mismo límite escrito (`< 270000`)"*.
  **Realidad:** `Select-String tests/security/*.mjs -Pattern "< 270000"` → **12** coincidencias en **12** archivos (`agenda-de-partidos`, `alta-equipo-cuatro-pasos`, `cierre-del-sorteo`, `club-invita-equipos`, `club-y-federacion`, `cuadro-de-llaves-en-la-app`, `home-and-draw-ui`, `partidos-abre-solo-lo-elegido`, `replica-federacion`, `source-invariants`, `torneo-institucional`, `wizard-aceptacion`). Medido con dos métodos (conteo de líneas y de archivos únicos): **12, no 13**.
- `TOPE-DE-PESO.md:87` dice *"`arena-experience.tsx`: 271.025 bytes en el peor momento -> **241.230** (margen 28.770 contra el tope)"*. **Realidad:** hoy pesa **259.468 bytes** (`(Get-Item).Length`). (Sigue por debajo del tope de 270.000, pero el número del documento quedó viejo.)

---

### D10 — ⚠️ DESACTUALIZADOS · `fulvito-mapa-rutas.md` y `fulvito-mapa-backend.md` apuntan a un repo viejo

- `fulvito-mapa-rutas.md:3` → *"**Repo:** `C:\Users\paulo\OneDrive\Documentos\GitHub\fulbito-pwa`"*.
- `fulvito-mapa-backend.md:3` → el mismo clon de OneDrive.
- **Realidad:** el repo de trabajo es `C:\Users\paulo\AccioWork\2026-10-07-18-12-15-314-3b60b420\fulbito-pwa`; el clon de OneDrive es el que los propios prompts mandan **ignorar** (`PROMPT-QUIRURGICO.md:32`, `PROMPT-CONOCIMIENTO-TOTAL.md:22`). Los dos mapas están fechados `2026-10-09` y sus `archivo:línea` corresponden a ese clon. **Riesgo:** una sesión que los siga citará líneas de un repositorio desactualizado.

---

### D11 — ⚠️ DESACTUALIZADA · "`/app` … 7 pestañas"

- Documento: `fulvito-mapa-rutas.md:23` → *"Toda la app vive acá: **7 pestañas** + pantallas secundarias"*.
- **Realidad:** la barra tiene **6** pestañas (`components/arena-experience.tsx:135-140`). El comentario del propio archivo (`:143-145`) explica que *"sumarle una septima pestana desalinearia la barra de 6"*; `stores` es un `TabId` válido pero **no** está en la barra. `diseno-creacion-completa.md:28` y `PROMPT-QUIRURGICO.md:117` dicen "6 pestañas" (correcto).

---

## 4. Afirmaciones SIN respaldo suficiente para juzgar

(El documento presenta un número como medido, pero no lo pude reproducir con el comando que él mismo cita, o no tiene comando.)

1. `PROMPT-CONOCIMIENTO-TOTAL.md:44` → *"**755 archivos de código** → **8.555 KB** (~8,5 MB)"*. El comando que el propio documento indica es `npm run mapa` (`:58`). Corriendo `node scripts/mapa.mjs --consola` (cwd = repo) el resultado es **693 archivos y 6.589 KB** (app 135/701 KB · components 136/2538 KB · lib 138/1181 KB · scripts 30/116 KB · supabase 128/508 KB · tests 126/1545 KB). Incluso contando **todos** los archivos (no solo código) de esas 6 carpetas son **710 archivos / 8.208 KB**. El 755 / 8.555 **no reproduce** por ningún método razonable.
2. `PROMPT-CONOCIMIENTO-TOTAL.md:44` → *"unos **2 millones de tokens**"*. Es una estimación, sin comando que la produzca.
3. `PROMPT-CONOCIMIENTO-TOTAL.md:133-134` → *"**1462** pruebas de invariantes"* / *"**267** pruebas de lógica"*. No corrí la suite (fuera de presupuesto). Además contradice a los QA (1397 y 1327; ver §5). No refuto el número; lo dejo sin juzgar.
4. `ARQUITECTURA-FULBITO.md:176` y `PROMPT-QUIRURGICO.md:66` → *"**más de 40 textos** que llaman 'club' a un equipo"*. Conteo sin comando reproducible.
5. `TOPE-DE-PESO.md:82,85` → estados de mudanza ("mudada, desplegada y verificada en el teléfono"; "en curso"). No verificable desde el repo.
6. Los informes de RLS (`informe-p05b-dependencias.md`, `informe-p02b-dependencias.md`, `informe-profiles-lecturas.md`, `analisis-maquina-de-estados-torneo.md`) citan líneas exactas de migraciones y funciones `app_private.*`. **No re-verifiqué cada línea** (el dueño pidió foco en las pistas); las dejo en esta sección en bloque, no como falsas. Las que sí pude chequear (políticas `to authenticated` de `20261012020000`) son coherentes con `supabase_findings.md`.

---

## 5. Contradicciones ENTRE documentos del dueño

Dos documentos de la MISMA carpeta dicen cosas distintas entre sí.

**C1 — El "defecto" Club/disciplina: real para unos, inexistente para otros.**
- Real y a arreglar: `PROMPT-QUIRURGICO.md:218`; `backend-del-club-y-la-creacion.md:55,95`.
- Inexistente y cerrado: `PROMPT-CONOCIMIENTO-TOTAL.md:180`; `diseno-creacion-completa.md:99`; `creacion-instantanea-y-checklist.md:97,142`.
- Los cuatro son de la misma carpeta y los últimos son más nuevos (14/10). **Ganan los nuevos**, pero los viejos siguen presentes y sin tachar.

**C2 — El resumen del alta: pendiente para unos, arreglado para otros.**
- Pendiente: `PROMPT-QUIRURGICO.md:220`; `backend-del-club-y-la-creacion.md:56,95`.
- Arreglado desde `29e94e8`: `creacion-instantanea-y-checklist.md:143`; `diseno-creacion-completa.md:99`.

**C3 — Cuántas migraciones hay: 119 vs 120 vs 128.**
- 119: `analisis-base-torneos-db.md:8`; `analisis-logica-torneos-y-equipo.md:4`; `QA-FULBITO.md` (carpeta):27.
- 120: `ARQUITECTURA-FULBITO.md:4`.
- 128: `PROMPT-CONOCIMIENTO-TOTAL.md:45,188`.
- **La verdad medida:** 128.

**C4 — ¿El club crea torneos gratis?**
- No (a la fecha `4c7306f`): `ARQUITECTURA-FULBITO.md:88-97` (§2.3).
- Sí (ya implementado): `backend-del-club-y-la-creacion.md:43,64` (§3).
- **Ambos son del 13/10;** el segundo es más nuevo (11:47 vs 07:57) y coincide con el código (`route.ts:337-338,501`).

**C5 — Cuántas pestañas tiene `/app`: 6 vs 7.**
- 6: `diseno-creacion-completa.md:28`; `PROMPT-QUIRURGICO.md:117`.
- 7: `fulvito-mapa-rutas.md:23`.
- **La verdad medida:** 6 en la barra (`arena-experience.tsx:135-140`).

**C6 — Cuántas pruebas tiene la suite: 1327 vs 1397 vs 1462.**
- 1327: `QA-FULBITO.md` (carpeta):9 (al 11/10).
- 1397: `qa/QA-FULBITO.md` (repo):9 (al 13/10).
- 1462 (security) / 267 (logic): `PROMPT-CONOCIMIENTO-TOTAL.md:133-134`.
- No corrí la suite; lo reporto como contradicción de cifras (puede deberse a fechas distintas, pero el prompt más nuevo debería ser el número más alto y no necesariamente lo es de forma trazable).

### Pista (d) — `qa/QA-FULBITO.md` del repo vs el de la carpeta del dueño

| | **Repo** `qa/QA-FULBITO.md` | **Carpeta** `QA-FULBITO.md` |
|---|---:|---:|
| Bytes | **58.411** | **16.611** |
| `LastWriteTime` | **2026-10-14 08:20:48** | **2026-10-11 22:25:17** |
| Líneas | **355** | **135** |
| Contenido más nuevo | hasta **13/10/2026** (`## 13/10/2026 …`) | hasta **11/10/2026** |
| Protocolo (nº de pruebas) | *"al 13/10/2026: **1397**"* (`:9`) | *"al 11/10/2026: **1327**"* (`:9`) |

**Conclusión (pista d):** el del **REPO es más nuevo** —por fecha de modificación (14/10 08:20 vs 11/10 22:25), por tamaño (58.411 vs 16.611 bytes) y por contenido (llega a 13/10; el otro solo a 11/10)—. El de la carpeta es un **duplicado viejo**: él mismo se declara copia y apunta al del repo como *"registro canónico"* (carpeta:39,52,90). Por lo tanto **la sospecha "el de la carpeta puede ser más nuevo que el del repo" es FALSA** (`PROMPT-CONOCIMIENTO-TOTAL.md:77`). La fecha exacta del más nuevo: **2026-10-14 08:20:48** (coincide con el commit `d01a7b9`, *"QA: la medicion en vivo del alta minima…"*).

---

## 6. Riesgo de envenenamiento — las 5 afirmaciones más peligrosas si se heredan sin chequear

1. **`PROMPT-QUIRURGICO.md:218`** — *"Elegir el rol 'Club' DES-SELECCIONA 'Futbol' … Arreglá los dos"*. Es un **defecto que no existe** (`kind` y `disciplines` son estados separados: `professors-screen.tsx:342,352,698`). Peligro: la sesión siguiente "arregla" algo sano y puede **romper** el alta que hoy funciona. (El mismo texto viaja además en `:222` y `:229` de ese prompt.)

2. **`backend-del-club-y-la-creacion.md:55,95`** — el mismo defecto inexistente, más *"Es la puerta y hoy está trabada"* (`:95`). Refuerza el error anterior en un segundo documento y hace creer que **nada** del club se puede avanzar hasta "destrabar".

3. **`PROMPT-QUIRURGICO.md:220-221` / `backend-del-club-y-la-creacion.md:56`** — *"El resumen previo a publicar no muestra el rol"*. Está **arreglado desde `29e94e8`** (`2026-10-13 12:10`). Peligro: re-trabajar y re-escribir una pantalla que ya dice el tipo.

4. **`fulvito-mapa-rutas.md:3` / `fulvito-mapa-backend.md:3`** — apuntan el repo a `C:\Users\paulo\OneDrive\Documentos\GitHub\fulbito-pwa`. Peligro: una sesión nueva **lee el clon viejo** (el que los propios prompts mandan ignorar) y arrastra un modelo donde el equipo *era* el club, con `archivo:línea` que no coinciden con el repo real.

5. **`docs/INDICE.md` (repo) desactualizado** (D8) — el mapa que el arranque manda leer primero (`PROMPT-CONOCIMIENTO-TOTAL.md:63`) **no menciona** `lib/ficha-completitud.ts`, `tests/logic/ficha-completitud.test.ts` ni `tests/security/alta-minima-y-checklist.test.mjs`, y da `professors-screen.tsx` con 98 KB/2042 líneas en vez de 110 KB/2301. Peligro: la sesión siguiente navega con un plano viejo y concluye que esos archivos "no existen". (Menor pero del mismo tipo: `PROMPT-CONOCIMIENTO-TOTAL.md:44` afirma *"755 archivos de código → 8.555 KB"*, un número que no reproduce con `npm run mapa`; el mapa da **693 archivos / 6.589 KB**.)

---

## 7. Cómo verifiqué esto (comandos exactos y salidas textuales)

Entorno: Windows PowerShell 5.1, `bash` del harness, `cwd` = repo salvo donde se aclara. La herramienta `grep` no se usó (rota: `spawn powershell ENOENT`); se usó `Select-String` y `.NET`.

**HEAD y estado del repo**
```
git -C <repo> rev-parse HEAD
→ 2561bf7b6bd57a8e59d4eb7328a232fd3f5216cd
git -C <repo> status --porcelain
→  M tsconfig.tsbuildinfo        (único cambio; no toqué el repo)
```

**Inventario (bytes y fecha reales)**
```
Get-ChildItem <carpeta-dueño> -Filter *.md | ForEach-Object { "{0}`t{1}`t{2:yyyy-MM-dd HH:mm:ss}" -f $_.Name,$_.Length,$_.LastWriteTime }
→ 27 archivos .md, con los tamaños y fechas de la tabla de §1.
Get-ChildItem <repo>\qa -File → QA-FULBITO.md  58411  2026-10-14 08:20:48
```

**48 POST / 27 GET / 65 route.ts**
```
(Get-ChildItem <repo>\app\api -Recurse -Filter route.ts | Select-String -Pattern "^export async function POST|^export function POST" | Measure-Object).Count
→ 48
(... "GET" ...) → 27
(Get-ChildItem <repo>\app\api -Recurse -Filter route.ts).Count → 65
```

**6 pestañas**
```
(Get-Content <repo>\components\arena-experience.tsx)[129..144]
→ líneas 135-140: home/Inicio, matches/Partidos, league/Torneos, squad/Equipo, venues/Canchas, professors/Profes.
```

**globals.css (caso metodológico)**
```
(Get-Content <repo>\app\globals.css).Count            → 47838   ✅
[System.IO.File]::ReadAllText(...).Length             → 1172489
(Get-Content <repo>\app\globals.css | Measure-Object -Line).Lines → 41605   ❌ (NO cuenta líneas en blanco)
```
**Por qué el primer método engañó:** `Measure-Object -Line` cuenta líneas con contenido textual y **omite las líneas en blanco**; el archivo tiene muchas. Por eso 41.605 < 47.838. Medido con DOS métodos (`(Get-Content).Count` = 47.838 y `ReadAllText -split "\`n"` = 47.839), **el documento (`PROMPT-CONOCIMIENTO-TOTAL.md:174` → 47.838) tiene razón y la medición apresurada no**. Este es el ejemplo que enseña la regla: antes de acusar a un documento, medir con al menos dos métodos.

**Migraciones / tests**
```
(Get-ChildItem <repo>\supabase\migrations -File).Count → 128
((Get-ChildItem <repo>\supabase\migrations -File | Measure-Object Length -Sum).Sum)/1024 → 508,31 (KB)
(Get-ChildItem <repo>\tests\security -File).Count → 94
(Get-ChildItem <repo>\tests\logic -File).Count → 26
```

**unique (owner_id, kind) y parent_id**
```
Select-String <repo>\supabase\migrations\20260924120000_professors_una_por_tipo.sql -Pattern "unique|owner_id|kind"
→ :29-31 create unique index ... on public.professors (owner_id, kind) where owner_id is not null
Select-String <repo>\supabase\migrations\20260929150000_teams_categoria_y_organizacion.sql -Pattern "parent_id"
→ :122 add column ... parent_id uuid;  :131-132 foreign key ... on delete set null;  :139 check (parent_id is null or parent_id <> id)
```

**El defecto Club/disciplina (estados separados)**
```
Select-String <repo>\components\professors-screen.tsx -Pattern "const \[kind|setKind|disciplines"
→ :342 const [disciplines, setDisciplines] = useState<string[]>([]);
→ :352 const [kind, setKind] = useState("");
→ :698 onClick={() => setKind(puerta)}
→ :442 function toggleDiscipline(value: string) { setDisciplines(...) }
```

**402 y club_included**
```
Select-String <repo>\app\api\tournament-teams\route.ts -Pattern "402|team_pro_required"
→ :134 code: "team_pro_required"   :137 { status: 402 }
Select-String <repo>\app\api\tournaments\route.ts -Pattern "club_included|includedByClub"
→ :338 commercialMode = "club_included";  :456 ...  :501 includedByClub: commercialMode === "club_included"
Select-String <repo>\supabase\migrations\*.sql -Pattern "club_included"
→ 20261013000000_add_club_commercial_origin.sql ; 20261013000001_club_crea_torneos_gratis.sql
```

**El tope de peso (pista c)**
```
Select-String <repo>\tests\security\source-invariants.test.mjs -Pattern "byteLength"
→ :344 assert.ok(Buffer.byteLength(arena,"utf8") < 270000, "arena-experience.tsx debe seguir bajando…")
→ :345 assert.ok(Buffer.byteLength(paymentConsole,"utf8") < 20000, "payment-console.tsx debe seguir siendo un orquestador chico")
(Get-Item <repo>\components\payment-console.tsx).Length → 19940
(Get-Item <repo>\components\arena-experience.tsx).Length → 259468
Select-String <repo>\tests\security\*.mjs -Pattern "< 270000" → 12 coincidencias en 12 archivos
```

**Índice desactualizado (pista c)**
```
git -C <repo> diff --name-only a38843f..HEAD
→ app/globals.css, components/professors-screen.tsx, lib/ficha-completitud.ts, package.json,
  qa/QA-FULBITO.md, tests/logic/ficha-completitud.test.ts, tests/security/alta-minima-y-checklist.test.mjs
Select-String <repo>\docs\INDICE.md -Pattern "ficha-completitud|alta-minima-y-checklist" → 0
Select-String <repo>\docs\INDICE.md -Pattern "^- ``supabase/migrations/" → 128
(node scripts/mapa.mjs --consola, con cwd = repo)  → el mapa fresco SÍ menciona esos archivos (3) y da professors-screen 2301 líneas / 110 KB
```
Nota: corrí `mapa.mjs` **solo en modo `--consola`** (imprime, **no escribe**) → **no modifiqué el repo**.

**Encoding del índice (falsa alarma, evito una acusación injusta)**
```
[System.IO.File]::ReadAllBytes(<repo>\docs\INDICE.md)[0..60] → ... 63 C3 B3 64 ...  (C3 B3 = "ó")
```
El mojibake (`cÃ³digo`) que muestra `Get-Content` sin `-Encoding` es un artefacto de PowerShell 5.1, **no** un archivo roto: el `INDICE.md` está en UTF-8 correcto. Lo mismo vale para `AUDITORIA-DOCUMENTOS.md`: UTF-8 + LF.

---

## Resumen (para el agente principal)

- **Ruta real:** `C:\Users\paulo\AccioWork\2026-10-14-09-34-20-082-17ede6f3\AUDITORIA-DOCUMENTOS.md` (UTF-8, LF).
- **Auditados:** 27 documentos `.md` de la carpeta del dueño + `qa/QA-FULBITO.md` del repo = **28**.
- **Conteo:** **15 VERIFICADAS**; **2 ❌ FALSAS** (el defecto Club→Fútbol; el "el índice está al día"); **~11 ⚠️ DESACTUALIZADAS** (119/120 migraciones, 98 KB, resumen del rol, club-gratis, el "no existe 20.000", el índice, el "trece", OneDrive, 7 pestañas…); **6 SIN respaldo**.
- **Las 5 más peligrosas:** (1) `PROMPT-QUIRURGICO.md:218` defecto inexistente; (2) `backend-del-club-y-la-creacion.md:55,95` el mismo defecto + "la puerta está trabada"; (3) `PROMPT-QUIRURGICO.md:220`/`backend-del-club:56` el resumen "no muestra el rol" (ya arreglado en `29e94e8`); (4) `fulvito-mapa-rutas.md:3`/`fulvito-mapa-backend.md:3` apuntan al clon viejo de OneDrive; (5) `docs/INDICE.md` desactualizado (le faltan 3 archivos nuevos y da tamaños viejos).
- **Pistas del dueño:** (a) el tachado existe (`diseno-creacion-completa.md:73,99`, `creacion-instantanea-y-checklist.md:97,123`) y la afirmación original era FALSA; (b) el resumen se arregló en `29e94e8` (confirmado); (c) la regla "20.000 por archivo" NO existe como tal, pero SÍ existe un **20.000 para `payment-console.tsx`** (`source-invariants.test.mjs:345`) y el tope real es **270.000 para `arena-experience.tsx`** (`TOPE-DE-PESO.md:5`); (d) el `QA-FULBITO.md` del **repo** es el más nuevo (**2026-10-14 08:20:48**, 58.411 bytes) — la sospecha del dueño es falsa.
