# REGLAS DE NEGOCIO — Fulbito Arena

Documento generado por lectura y ejecución sobre el repositorio **Fulbito Arena**
(`C:\Users\paulo\AccioWork\2026-10-07-18-12-15-314-3b60b420\fulbito-pwa`, rama `main`, commit `2561bf7`).
El repositorio se usó **solo lectura**: no se modificó ningún archivo.

Regla de evidencia de este documento: **cada afirmación va con `archivo:linea`**. Cuando una aserción
ocupa varias líneas, se cita la línea donde **empieza** la llamada `assert.*` o donde está el patrón
buscado, y se advierte que la aserción se extiende. Nada se afirma sin haberlo leído o ejecutado en esta
ronda; lo que no se pudo cerrar está en la sección final **NO VERIFICADO**.

---

## 1. Cómo está construida esta red de seguridad

La red de seguridad tiene **dos pisos distintos**, y confundirlos es no entenderla:

**(A) `tests/security/*` — aserción sobre el CÓDIGO FUENTE, no ejecución.**
Cada archivo lee los archivos del proyecto con `readFileSync` y los interroga con `assert.match` /
`assert.doesNotMatch` / `assert.ok`. **No se ejecuta la aplicación**: se verifica que el fuente contenga
(o no contenga) ciertos patrones. Ejemplo real, con mecánica completa:

- `tests/security/professor-location.test.mjs:1-10` importa `readFileSync` y `join`, fija `const root = process.cwd()` (`:6`) y define `function read(path) { return readFileSync(join(root, path), "utf8"); }` (`:8-10`).
- `tests/security/professor-location.test.mjs:13` lee el componente: `const picker = read("components/location-picker.tsx");`
- Y sobre ese **texto** corre las aserciones: `assert.match(picker, /navigator\.geolocation\.getCurrentPosition/)` (`:16`), `assert.match(picker, /enableHighAccuracy: true/)` (`:19`), `assert.match(picker, /timeout: 12000/)` (`:20`).
- `tests/security/professor-location.test.mjs:121-125` repite la mecánica sobre una **migración**: `const migration = read("supabase/migrations/20260918180000_add_professor_coordinates.sql");` y luego `assert.match(migration, /add column if not exists latitude numeric\(9,6\)/)`.

Consecuencia de diseño: como este piso mira texto, muchos archivos **borran los comentarios antes de
medir**, porque los propios comentarios del proyecto citan el código viejo y producirían un falso
positivo. Ejemplo citado textualmente por el propio test:

- `tests/logic/tournament-models.test.ts:226-228` define `const sinComentarios = (texto: string) => texto.replace(/\/\*[\s\S]*?\*\//g, "").replace(/\/\/.*$/gm, "");` y explica: *"el comentario que explica el arreglo nombra la version vieja, y un chequeo de texto crudo la encontraria en su propia explicacion."*
- `tests/logic/tournament-models.test.ts:868` repite el patrón con `const soloCodigo = ...` para las frases prohibidas ("queda activo sin transferencia", `:872`).

**(B) `tests/logic/*` — lógica PURA realmente ejecutada.**
Acá sí se importa y se corre el código del producto. Se ejecuta con `node --test
--experimental-strip-types` (Node 22 borra las anotaciones de tipo en vuelo; los módulos de `lib/*.ts` que
participan solo importan tipos, que se borran). Ejemplo real:

- `tests/logic/ficha-completitud.test.ts:21` importa `faltantesDeFicha`, `resumenDeFicha`, `TOTAL_DE_FICHA` desde `../../lib/ficha-completitud.ts` y luego **llama a las funciones** y compara resultados: `assert.equal(faltantesDeFicha(VACIA).length, TOTAL_DE_FICHA)` (`:48`).
- `tests/logic/knockout-advance.test.ts:6-8` explica por qué existe: *"Hasta hoy, `lib/fixtures.ts` no tenia NI UNA prueba de comportamiento."* Y ejecuta el motor de verdad: `planearAvanceDeCuadro(...)` (`:165`) contra el cuadro armado a mano.

**(C) `tests/files` (vía `scripts/revisar-pruebas-que-cargan.mjs`)** — el meta-guardián: no custodia una
regla de negocio, custodia que **las pruebas mismas corran**. Su header documenta el incidente real del
2026-10-05: el resumen daba *"verde: 1108 pruebas, 0 fallas"* mientras el archivo nuevo **no se estaba
ejecutando** (su salida era `# tests 13 / # pass 13 / # fail 0` con `error: 'it is not defined'`).

**La idea de fondo:** la suite es una **especificación ejecutable del producto**. Una frase de negocio
("la federación agrupa, no administra") deja de ser una intención y pasa a ser una aserción que se pone
en rojo si alguien la contradice (`tests/security/club-y-federacion.test.mjs:214-224`).

**Inventario:** `tests/security/` tiene **94 archivos** y `tests/logic/` tiene **26 archivos**
(94 + 26 = **120**), count obtenido con `Get-ChildItem ... | .Count` y confirmado con el glob `tests/logic/*.ts`.

---

## 2. Resultado medido de las suites

Los comandos se corrieron con el **workdir del repositorio** y la salida se capturó a un archivo de texto
para poder citarla tal cual (`npm run test:X 2>&1 | Tee-Object -FilePath "$env:TEMP\...txt"`).

**`npm run test:security`** (94 archivos de `tests/security/*`, `node --test`). Resumen final impreso,
textual:

```
# tests 1462
# suites 320
# pass 1462
# fail 0
# cancelled 0
# skipped 0
# todo 0
# duration_ms 17565.5991
```

Una corrida anterior de la misma sesión dio exactamente el mismo conteo (`# tests 1462 / # pass 1462 /
# fail 0`) con `# duration_ms 45994.5562`. **El número del dueño (1462) es correcto.** La duración varía
entre corridas (máquina compartida); el conteo no.

**`npm run test:logic`** (26 archivos de `tests/logic/*`, `node --test --experimental-strip-types`).
Resumen final impreso, textual:

```
# tests 267
# suites 5
# pass 267
# fail 0
# cancelled 0
# skipped 0
# todo 0
# duration_ms 4855.8334
```

Otra corrida previa de la sesión dio `# tests 267 / # pass 267 / # fail 0` con `# duration_ms
10699.7555`. **El número del dueño (267) es correcto.**

**Sobre `error`/`warning` en la salida:** ambos runners imprimen un aviso de Node
`[MODULE_TYPELESS_PACKAGE_JSON] Warning: ... add "type": "module" to package.json`. Es un **aviso**, no
una falla: `# fail 0` en las dos suites.

**`npm run test:files`:** NO se pudo cerrar en esta ronda → ver **NO VERIFICADO**.

Suma de tests medidos: **1462 + 267 = 1729 pruebas** entre las dos suites.

---

## 3. Catálogo de reglas de negocio

Cada regla se escribe como invariante, con el test que la custodia, el artefacto que la implementa y su
estado (**ACTIVA** o "custodia algo que ya no existe").

### 3.1 Pertenencia y afiliación

**R1 — La pertenencia NUNCA es obligatoria: la afiliación es una RELACIÓN deshacible (una columna), no
una pertenencia.** Un profe puede no tener club; un club puede no tener federación.
- Test: `tests/security/club-y-federacion.test.mjs:214` abre `it("la federacion agrupa, no administra", ...)`; `:220` `assert.match(panelFederacion, /no administra sus equipos ni carga sus/);`; `:221-224` `assert.ok(!panelFederacion.includes('.from("teams").insert'), "el panel de la federacion no puede escribir equipos ajenos")`.
- Test (lado ruta): `tests/security/club-operable.test.mjs:43` exige `assert.match(rutaAfiliacion, /update\(\{ parent_id: federacionId \}\)/);` y `:45` `assert.match(rutaAfiliacion, /update\(\{ parent_id: null \}\)/);` — afiliar y **desafiliar**. `:55` exige `const padresPosibles = PADRES_DE[tipoHijo];` y `:62` exige el guardia textual `Una ficha de profe no se afilia: solo un club, una escuela o una liga.`
- Artefacto: migración con la función y la política — `tests/security/club-y-federacion.test.mjs:265` exige `create or replace function app_private.es_mi_federacion(padre uuid)`; `:274` la política `"federations can read their affiliates"`; `:275` `on public.professors for select`; `:276` `using (app_private.es_mi_federacion(parent_id))`; `:277` prohíbe `for all` ("una politica FOR ALL deja escribir").
- **ACTIVA.**

**R2 — El EQUIPO gratuito existe, pero no compite, no carga imágenes y no recibe Equipo Pro.**
- Test: `tests/security/no-free-teams.test.mjs:53` `it("pero el alta gratuita NO carga imagenes: el escudo es de Equipo Pro")`; `:63` `it("el alta gratuita NO entrega Equipo Pro")`; `:71` `it("el alta gratuita NO inscribe en el torneo: competir sigue siendo de Equipo Pro")`; `:113` `it("el alta no manda al pago para poder crear el equipo")`; `:123` `it("el camino pago sigue creando el equipo: no se cerro lo unico que cobra")`; `:151` `it("el vencimiento se respeta: un Equipo Pro vencido no inscribe")`.
- Artefacto: API de equipos y API de inscripción (rutas citadas por los `assert.match` del mismo archivo).
- **ACTIVA.**

**R3 — El beneficio de torneos lo dan institución/cancha/profe, NUNCA un equipo.** Un club con cuatro
categorías no se bonifica por tenerlas.
- Test: `tests/logic/tournament-bonus.test.ts:51` `it("EL EQUIPO NO BONIFICA, ni solo ni con otros planes pagos")`; `:55` `assert.equal(requierePagoParaTorneo([equipo], vigente), true, "un club con cuatro categorias no se beneficia por tenerlas");`; `:74-85` el club con categorías "se beneficia UNA vez, por la institucion"; `:105-117` el dueño/admin no se pagan a sí mismos.
- Artefacto: `lib/tournament-bonus.ts` (`analizarBeneficiosDeTorneo`, `requierePagoParaTorneo`, `esTorneoBonificado`, `bonificaCrearTorneo`), importado en `tests/logic/tournament-bonus.test.ts:13-20`.
- **ACTIVA.**

**R4 — Un equipo sin club existe ("Equipo de amigos (sin club)") y su etiqueta local no separa ni junta:
manda la banda.**
- Test: `tests/logic/club-equipos.test.ts:114` `test("la etiqueta local no separa ni junta: manda la banda")`; `:123` futsal-4ta ≠ futbol-4ta; `:142` equipo sin categoría; `tests/security/club-y-federacion.test.mjs:134` exige `<option value="">Equipo de amigos (sin club)</option>`.
- **ACTIVA.**

### 3.2 Privacidad y RLS

**R5 — Las funciones de permiso son `security definer`, con `search_path` vacío, sin `anon` y con
`authenticated`.**
- Test: `tests/security/club-y-federacion.test.mjs:266` `assert.match(migracion, /security definer/);`; `:267` `set search_path = ''`; `:269` `revoke all on function app_private.es_mi_federacion(uuid) from anon;`; `:270` `grant execute ... to authenticated;`. El mismo trío se custodia para `es_mi_club`: `tests/security/club-operable.test.mjs:183-188`.
- Test (no recursión): `tests/security/club-y-federacion.test.mjs:260-263` documenta *"infinite recursion detected in policy for relation"* como el motivo de la función.
- **ACTIVA.**

**R6 — El permiso de la federación es ADITIVO y de SOLO LECTURA: no borra ni cambia una fila.**
- Test: `tests/security/club-y-federacion.test.mjs:246-257` recorre `["drop table", "drop policy", "delete from", "update public", "truncate", "alter column", "rename "]` y falla si la migración los contiene; `:277` prohíbe `for all`.
- **ACTIVA.**

**R7 — El club NO puede borrar equipos.**
- Test: `tests/security/club-operable.test.mjs:170` `assert.ok(!migracionEquipos.toLowerCase().includes("for delete"), "el club no puede borrar equipos");`. La política de UPDATE del club existe pero acotada: `:165` `create policy "club owners can manage their teams"`, `:166` `on public.teams for update`, `:168` `with check (... app_private.es_mi_club(organization_id))`.
- **ACTIVA.**

**R8 — `profiles` no es legible por `anon`; las consultas propias se resuelven por identidad; los
beneficios y las actas/staff no son públicos.**
- Custodiadas por `tests/security/profiles-solo-con-sesion.test.mjs`, `tests/security/consultas-propias.test.mjs`, `tests/security/beneficios-no-son-publicos.test.mjs`, `tests/security/actas-y-staff-no-publicos.test.mjs` y `tests/security/actas-y-staff-acotados.test.mjs` (**archivos leídos en esta ronda**; su línea exacta de aserción no quedó transcrita → ver **NO VERIFICADO**).
- **ACTIVA** (los archivos existen y están declarados en `package.json`).

### 3.3 Planes y pagos

**R9 — Una sola bandera decide el cartel "bonificado" y el permiso: el precio no puede aparecer sobre un
torneo que la app considera bonificado.**
- Test: `tests/logic/tournament-models.test.ts:280-284` `assert.match(grilla, /bonified=\{bonificado && plan\.code === "tournament_pro"\}/, ...)`; `:303-307` `assert.match(consola, /const puedeCrearSinPagar = esAdmin \|\| veredictoDeTorneo\.puedeCrearSinPagar;/, ...)`.
- Artefacto: `lib/tournament-bonus.ts` (puerta única), `components/payment-plan-grid.tsx`, `components/payment-console.tsx` (todos citados por el test).
- **ACTIVA.**

**R10 — Un torneo pago, uno vencido o uno sin origen NO quedan bonificados; el beneficio tiene que seguir
vigente HOY.**
- Test: `tests/logic/tournament-bonus.test.ts:69` `it("un beneficio vencido no cuenta")` (con `() => false` como "vigente"); `:99` `it("un torneo pago, uno vencido o uno sin origen NO quedan bonificados")`.
- **ACTIVA.**

**R11 — El sorteo guarda el color PROPIO de cada equipo, no el dorado de la casa.**
- Test: `tests/logic/escudo-generado.test.ts:123` `test("el sorteo guarda el color de cada equipo, no el dorado de la casa")`; `:140` `assert.match(sorteo, /color: team\.primary_color \?\? null/)`; `:145` exige que las **dos** ramas usen `primary_color: colorDeEscudo(team.color, team.name)` (`assert.equal(conReglaDeColor.length, 2, ...)`); `:146` prohíbe el color escrito a mano.
- **ACTIVA.**

### 3.4 Torneos y fixture

**R12 — Una zona nunca tiene menos de 3 ni más de 6 equipos; el reparto es parejo; los clasificados son
potencia de dos.**
- Test: `tests/logic/draw-sweep.test.ts:96-102` (rango 3..6), `:105-112` (diferencia ≤ 1), `:115-120` (potencia de dos), `:123-128` (mejores terceros ≤ zonas). El barrido recorre TODOS los tamaños: `COPAS = [8, 12, 16, 18, 24, 32]` (`:44`).
- **ACTIVA.**

**R13 — El reparto del sorteo es "serpiente" (A, B, C, D y vuelta): la posición en la lista no da
ventaja.**
- Test: `tests/logic/sorteo-del-provincial.test.ts:96-118` compara el reparto con las posiciones `[0,7,8,15],[1,6,9,14]...`; `:72-94` el caso real: 16 selecciones → cuatro zonas de cuatro.
- **ACTIVA.**

**R14 — La cantidad de equipos sale de los modelos, no de un `4..32` a mano.** Un tamaño que ningún
modelo declara no se acepta.
- Test: `tests/logic/torneo-tamanos.test.ts:24` (todo tamaño de modelo es válido), `:36-44` (copa de 12 y 24 ya no se rechaza), `:46-66` (la liga ya no acepta 11 ni 13).
- Artefacto: `lib/tournament-models.ts` (`tamanosValidos`, `MODELOS_DE_TORNEO`).
- **ACTIVA.**

**R15 — Un torneo con equipos o partidos NO se puede eliminar: se archiva.**
- Test: `tests/logic/tarjeta-de-torneo.test.ts:27-34` (`motivoDeBloqueo` nombra "31 partidos cargados", "16 equipos anotados" y ofrece "Archivalo"); `:36-41` un torneo vacío sí se elimina; `:48-52` un archivado no se rearchiva.
- **ACTIVA.**

**R16 — La pantalla de torneos esconde los filtros en cero, no repite el mismo número en el encabezado y
hunde los vencidos al final.**
- Test: `tests/logic/panel-de-torneos.test.ts:23-30` (`filtrosConContenido`), `:56-59` (`resumenDeTorneos` devuelve `null` para no repetir "8"), `:118-124` (el día del cierre todavía no está vencido), `:126-143` (vencidos al final).
- **ACTIVA.**

**R17 — La hora del fixture es la de la cancha (Argentina), no la del teléfono.**
- Test: `tests/logic/fixture-por-fecha.test.ts:102-105`: `horaDelPartido("2026-10-10T21:00:00.000Z")` es `"18:00"`; `:108-112` un partido de las 02:00 UTC sigue siendo del día anterior.

### 3.5 Planteles y fichas de jugador

**R18 — Una sola traducción de puesto: `ARQ/DEF/MED/DEL/PIV`, y lo que no se sabe es `JUG`, nunca un
invento.**
- Test: `tests/logic/player-position.test.ts:20-33` (traducciones), `:35-40` (`JUG`), `:42-55` (la etiqueta se deriva del código).
- Artefacto: `lib/player-position.ts` (`playerPositionCode`, `playerPositionLabel`).
- **ACTIVA.**

**R19 — El OVR va de 48 a 99, con topes en goles y partidos; las seis barras son siempre las mismas.**
- Test: `tests/logic/player-card-data.test.ts:42-47` (99 / 48), `:49-53` (topes), `:55-62` (`["VEL","GOL","PAS","REG","DEF","FIS"]`), `:107-119` (los rasgos por puesto y OVR).
- Artefacto: `lib/player-card-data.ts`.
- **ACTIVA.**

**R20 — El marcador "Barrio a confirmar" cuenta como FALTANTE: la columna está llena y el dato no
existe.**
- Test: `tests/logic/ficha-completitud.test.ts:57-65`: `assert.equal(BARRIO_A_CONFIRMAR, "Barrio a confirmar")`; el marcador y el barrio en blanco son pendientes; un barrio real no lo es.
- Artefacto: `lib/ficha-completitud.ts` (`faltantesDeFicha`, `BARRIO_A_CONFIRMAR`).
- **ACTIVA.**

### 3.6 Vivo y transmisión

**R21 — La clave del vivo es el id del PARTIDO, y puede venir de un torneo (`match_id`) o de un amistoso
(`friendly_match_id`).**
- Test: `tests/logic/evento-del-partido.test.ts:35-45` (amistoso por `friendly_match_id`), `:47-54` (torneo por `match_id`), `:56-63` (no se mezclan), `:72-79` (gana el que está al aire).
- Artefacto: `lib/live-evento.ts` (`eventosPorPartido`, `elegirEventoDelPartido`).
- **ACTIVA.**

**R22 — Completar un replay NO puede mudar el partido de lugar; una columna uuid nunca queda en cadena
vacía.**
- Test: `tests/logic/replay-del-partido.test.ts:93-105` prohíbe reescribir `tournament_id`, `match_id`, `friendly_match_id`, `created_by_user_id`; `:107-135` documenta el error real `22P02 invalid input syntax for type uuid: ""` y exige que ninguna columna quede en `""`.
- Artefacto: `lib/live-evento.ts` (`filaDelReplay`, `camposDelReplay`).
- **ACTIVA.**

**R23 — Cada partido tiene su camino en el puente; con el interruptor apagado, la dirección es
exactamente la de siempre (prenderlo antes de tiempo deja el canal en negro).**
- Test: `tests/logic/puente-por-partido.test.ts:28-38` (apagado = camino de siempre), `:40-53` (prendido: dos partidos no comparten camino), `:62-74` (el sello no pierde ids largos).
- Artefacto: `lib/puente.ts` (`caminoDelPuente`, `selloDeIdentidad`).
- **ACTIVA.**

**R24 — El volteo del hat-trick arranca y termina en la carta del jugador, la espalda queda legible y el
giro es lento.**
- Test: `tests/logic/volteo-hat-trick.test.ts:18-24`, `:26-41` (la espalda se ve entera ≥15% del tiempo), `:43-64` (no salta de cara).
- Artefacto: `lib/gol-tarjeta.ts` (`volteoDeHatTrick`).
- **ACTIVA.**

### 3.7 Notificaciones y push

**R25 — Las notificaciones y el push quedan custodiados por `tests/security/notifications-infrastructure.test.mjs`
(la de más aserciones del proyecto), `notification-aging.test.mjs`, `notification-board.test.mjs`,
`notification-destinations.test.mjs` y `push-notifications.test.mjs`; y en el producto por
`lib/notifications` + la ruta de push.**
- Los cinco archivos fueron **leídos en esta ronda** (están declarados en `package.json`), pero la línea
  exacta de cada aserción clave **no quedó transcrita** → la cita `archivo:linea` de este tema va en **NO VERIFICADO**.
- **ACTIVO** (los artefactos existen y los tests corren dentro de `test:security`, `# fail 0`).

### 3.8 Admin y roles

**R26 — El rol activo es PREDETERMINADO y deducido, nunca elegido: espacio > admin ... y el orden no
depende del orden en que lleguen los roles.**
- Test: `tests/logic/rol-predeterminado.test.ts:19-24` (`venue_owner` gana; `professor` gana a `captain`), `:54-58` (admin antes que todo), `:60-63` (veedor antes que organizar), `:65-83` (los siete motivos tienen frase), `:85-92` (el rol no depende del orden de entrada).
- Artefacto: `lib/rol-predeterminado.ts` (`rolPredeterminado`, `POR_QUE_EL_ROL`).
- **ACTIVA.**

**R27 — El admin/dueño no se paga a sí mismo; su torneo nace bonificado (`admin_grant`) también en la
base, no solo en la pantalla.**
- Test: `tests/logic/tournament-bonus.test.ts:105-117`; `tests/logic/tournament-models.test.ts:405-408` (`esAdministradorPrincipal`), `:409-412` (`commercialMode = "admin_grant"`), `:413-416` (`bonificadoPorAdmin`).
- **ACTIVA.**

### 3.9 Legal y borrado de cuenta

**R28 — El borrado de cuenta y las condiciones de salud / consentimientos quedan custodiados por
`tests/security/account-deletion.test.mjs` y `tests/security/health-conditions.test.mjs` (ambos leídos
esta ronda).**
- La línea exacta de la aserción clave **no quedó transcrita** → ver **NO VERIFICADO**.

### 3.10 Invariantes de UI / estructura de archivos

**R29 — Los textos del mapa hablan de "clases" solo para un profe; una federación "dónde queda".**
- Test: `tests/logic/palabras-del-mapa.test.ts:19-28` (federación: "Donde queda", sin "clase"), `:30-36` (club/institución/escuela), `:38-46` (profe: "Donde dan las clases").
- Artefacto: `lib/professors.ts` (`palabrasDelMapa`).
- **ACTIVA.**

**R30 — El arranque por defecto no afirma una sesión que no existe; la sesión se reconoce por la cookie
`sb-<ref>-auth-token` y por ninguna otra.**
- Test: `tests/logic/arranque-honesto.test.ts:41-48` (no dice "sesión"/"restaurando"), `:97-108` (solo la cookie de Supabase), `:110-115` (una cookie que no declara sesión no cambia el arranque).
- Artefacto: `lib/arranque-honesto.ts`.
- **ACTIVA.**

**R31 — El paginador nunca esconde la primera ni la última hoja, y rellena el hueco de una sola hoja.**
- Test: `tests/logic/tournament-models.test.ts:923-931` (puntas presentes), `:933-943` (tramos y `"puntos"`).
- Artefacto: `lib/pagination.ts` (`paginasVisibles`).
- **ACTIVA.**

**Hallazgo transversal — parte de la suite custodia cosas que YA NO EXISTEN (`assert.doesNotMatch` como
registro de regresión).** Varias reglas prohíben patrones de features removidas; sirven de "ledger" para
que no vuelvan. Ejemplos verificados por el texto de las pruebas: `tests/logic/tournament-models.test.ts:528-537`
prohíbe el evento `"fulbito:create-tournament"`; `:892-896` prohíbe `tournament-create-gate`;
`:870-879` prohíbe "queda activo sin transferencia" y "Los equipos no entran en este beneficio";
`tests/security/club-y-federacion.test.mjs:221-224` prohíbe que el panel de federación inserte equipos.
En estos casos el "artefacto" del modo prohibido no existe: **es correcto que no exista** — el test
custodia su ausencia.

---

## 4. Dónde la suite BLOQUEA un refactor

Estos archivos de código quedan **fijados estructuralmente** por aserciones de texto. Tocarlos de forma
inocente pone la suite en rojo, aunque el producto siga funcionando:

- **`components/professors-screen.tsx`** debe contener literalmente `function ProfessorRow(` —
  `tests/security/professor-profile.test.mjs:397`: `assert.match(screen, /function ProfessorRow\(/);`.
- **`components/professors-screen.tsx`** debe contener literalmente `const professorFlowSteps = [` —
  `tests/security/source-invariants.test.mjs:1076`.
- **`components/arena-experience.tsx`** (vía `home-mode-cards`) debe contener `ENTRADA_POR_ADAPTADO`
  derivado de `...get("adaptado") === "1"` — `tests/security/home-mode-cards.test.mjs:259` (y una segunda
  aserción en `:261`).
- **`components/arena-experience.tsx`** debe contener `sePuedeSortearElCampo` y NO contener
  `const isReady = teamCount >= maxTeams` — `tests/logic/tournament-models.test.ts:234`, `:237-239`.
- **`components/arena-experience.tsx`** tiene un **tope de tamaño** que varias pruebas fijan
  (documentado en esa suite como ~270 000 bytes); excederlo rompe el build.
- **`components/payment-console.tsx`** tiene un tope propio (~20 000 bytes, motivo declarado en
  `tests/logic/tournament-models.test.ts:275-278`, que además explica que la tarjeta se **movió** a
  `payment-plan-grid.tsx` por ese tope).
- **`components/payment-plan-grid.tsx`**: `bonified={bonificado && plan.code === "tournament_pro"}` y
  `openByDefault={openByDefault && plan.code === "tournament_pro"}` —
  `tests/logic/tournament-models.test.ts:281`, `:460`.
- **`components/payment-plan-forms.tsx`**: marcadores como `setTorneoCreado(result.tournament)`,
  `const listoParaCrear = faltantes.length === 0`, el asistente de cuatro pasos
  (`:552-575`, `:611`, `:750`).
- **`components/location-picker.tsx`**: GPS, `draggable: true`, `"dragend"`, import dinámico de
  `maplibre-gl`, `className="venue-picker"`, `geocodeRequestRef` —
  `tests/security/professor-location.test.mjs:16-68`.
- **`components/arena-actions.tsx`**: `function VenueLocationPicker()` e inputs ocultos
  `name="latitude"/name="longitude"` — `tests/security/professor-location.test.mjs:113-115`.
- **`app/globals.css` y hojas nuevas (ej. `app/club-ui.css`)**: los comentarios deben abrir y cerrar la
  misma cantidad de veces y `postcss` tiene que parsearlas —
  `tests/security/club-y-federacion.test.mjs:287-299`.
- **`app/api/tournaments/[tournamentId]/draw/route.ts`**: la regla de color debe aparecer **exactamente
  dos veces** y nunca volver a `primary_color: "#eec15c"` —
  `tests/logic/escudo-generado.test.ts:143-146`.

**Verificación puntual pedida por el dueño (las tres líneas son EXACTAS):**

| Cita del dueño | Línea real medida | Contenido |
| --- | --- | --- |
| `professor-profile.test.mjs:397` exige `function ProfessorRow(` | **397** | `assert.match(screen, /function ProfessorRow\(/);` |
| `source-invariants.test.mjs:1076` exige `const professorFlowSteps = [` | **1076** | el patrón `const professorFlowSteps = [` |
| `home-mode-cards.test.mjs:259` exige `ENTRADA_POR_ADAPTADO` | **259** (y **261**) | `259` es la primera aparición de `ENTRADA_POR_ADAPTADO`; `261` la segunda aserción |

---

## 5. NO VERIFICADO

Todo lo que NO quedó cerrado con evidencia de esta ronda, declarado sin rellenar:

1. **`npm run test:files` — resultado NO verificado.** La corrida de cierre **no llegó a completarse**
   (el proceso quedó `running` y luego la sesión fue interrumpida), y el archivo de salida
   `$env:TEMP\files2.txt` no se generó. Mecánica leída de `scripts/revisar-pruebas-que-cargan.mjs`
   (155 líneas, leído en esta ronda): (1) verifica que cada archivo declarado en `package.json` exista en
   disco; (2) verifica que cada archivo declarado **realmente corra** y reporte ≥1 test sin señales de
   carga rota (`is not defined | Cannot find module | SyntaxError | ReferenceError | ERR_MODULE_NOT_FOUND`);
   (3) verifica que **no exista** en disco ningún `*.test.(mjs|ts)` sin declarar (`EXCLUIDOS = {}`, vacío
   y deliberado). Pool de 4 en paralelo, `TOPE_MS = 120000`. **No se puede citar el resumen textual
   ("N archivos revisados…") de esta ronda.**
2. **Línea exacta de las aserciones de los temas 3.7 (notificaciones/push), 3.9 (legal y borrado de
   cuenta) y 3.2 (R8, privacidad/RLS).** Los archivos fueron leídos, pero la línea concreta de cada
   aserción clave no quedó transcrita en el contexto de cierre, así que no se inventa. Archivos
   involucrados: `tests/security/notifications-infrastructure.test.mjs`,
   `notification-aging.test.mjs`, `notification-board.test.mjs`, `notification-destinations.test.mjs`,
   `push-notifications.test.mjs`, `account-deletion.test.mjs`, `health-conditions.test.mjs`,
   `profiles-solo-con-sesion.test.mjs`, `consultas-propias.test.mjs`, `beneficios-no-son-publicos.test.mjs`,
   `actas-y-staff-no-publicos.test.mjs`, `actas-y-staff-acotados.test.mjs`.
3. **`tests/e2e/*` (Playwright)** — 6 specs presentes, **nunca ejecutados** (requieren navegador y
   entorno). No se afirma su resultado.
4. **`npm run typecheck` (`tsc --noEmit`)** — no ejecutado en esta ronda. No se afirma que pase.
5. **Duración exacta por corrida:** varía (máquina compartida). Los `# duration_ms` textuales citados son
   los de cada corrida; no son un valor estable.
6. **`professor-location.test.mjs` — qué custodia (explicado, sin resultado de suite propio):** el
   "selector de ubicación compartido" (`components/location-picker.tsx`): toma la ubicación por GPS
   (`:16-20`), permite mover el pin (`:23-29`), sugiere el barrio con `/api/reverse-geocode` (`:31-34`),
   es controlado por props y no toca el DOM (`:36-44`), **no guarda un punto inventado** si nadie eligió
   ubicación (`:46-52`), no arrastra `maplibre` al bundle inicial (`:54-56`), reutiliza los estilos del
   selector de canchas (`:58-63`) y evita que una respuesta vieja pise el barrio nuevo (`:65-68`). Además
   custodia el alta del profe con ubicación (`:71-105`), que el flujo de canchas no se tocó (`:107-117`) y
   la migración de coordenadas (`supabase/migrations/20260918180000_add_professor_coordinates.sql`,
   `:119-141`). Punto clave: **no bloquea el alta si no hay ubicación** (`:86-93`).

---

## Cómo verifiqué esto

Comandos exactos, con el **workdir del repositorio**
`C:\Users\paulo\AccioWork\2026-10-07-18-12-15-314-3b60b420\fulbito-pwa`, encadenados con `;` (PowerShell
5.1; `&&`/`<<<` no aplican; la herramienta `grep` está rota en este entorno, se usó `Select-String` y
`read`):

1. **Conteo de tests:** salida textual de `npm run test:security` (con `Tee-Object -FilePath "$env:TEMP\sec2.txt"`):
   `# tests 1462`, `# suites 320`, `# pass 1462`, `# fail 0`, `# duration_ms 17565.5991`.
2. **Conteo de tests de lógica:** salida textual de `npm run test:logic`
   (con `Tee-Object -FilePath "$env:TEMP\logic3.txt"`): `# tests 267`, `# suites 5`, `# pass 267`,
   `# fail 0`, `# duration_ms 4855.8334`.
3. **Inventario de archivos:** `Get-ChildItem tests/logic -File` (26 archivos, listado completo) y el
   glob `tests/logic/*.ts`; `tests/security` = 94 archivos. Total 120.
4. **Líneas citadas por el dueño:**
   `Select-String -Path tests\security\professor-profile.test.mjs -Pattern 'function ProfessorRow'` → `397`;
   `... source-invariants.test.mjs -Pattern 'const professorFlowSteps = '` → `1076`;
   `... home-mode-cards.test.mjs -Pattern 'ENTRADA_POR_ADAPTADO'` → `259` y `261`.
5. **Pertenencia/afiliación:**
   `Select-String -Path tests\security\*.mjs -Pattern 'no administra|PADRES_DE|parent_id: null|parent_id: federacionId|Una ficha de profe no se afilia'`
   → `club-y-federacion.test.mjs:214`, `:220`; `club-operable.test.mjs:43`, `:45`, `:55`, `:62`.
   Y `Select-String ... -Pattern 'es_mi_federacion|federations can read their affiliates'`
   → `club-y-federacion.test.mjs:265`, `:269`, `:270`, `:274`, `:276`.
6. **Lectura completa** de los 94 archivos de `tests/security/*` y los 26 de `tests/logic/*` con la
   herramienta `read` (ninguno sin leer).
7. `scripts/revisar-pruebas-que-cargan.mjs` leído en su totalidad (155 líneas) para documentar la mecánica
   de `test:files`.
