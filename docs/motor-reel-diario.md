# El motor publica reel, Short y 16:9 todos los días

Regla del dueño, textual: *"todos los días se tienen que publicar reels, shorts y videos en cada una
de las respectivas redes"*. No es variedad: es obligación diaria, y ninguna pieza puede salir sin
video.

Base: rama `fix/circuito-acreditacion`, alineada con `origin/main`, partiendo de `b443141`.

---

## §1 La condición exacta que disparaba el salto

**Archivo: `scripts/social/publicar-api.mjs`, línea 577** (estado `HEAD` = `b443141`):

```js
/* :127 */ const nombreArchivo = `${fecha}-${pieza.pilar}-${pieza.angulo}.png`;
/* :500 */ const baseReel = nombreArchivo.replace(/\.png$/, "");
/* :501 */ const rutaReel = join(raiz, "contenido", "reels", `reel-${baseReel}.mp4`);
/* :506 */ const rutaReelReal = rutaReel;
/* :508 */ if (env.IG_USER_ID && existsSync(rutaReelReal)) { /* sube y publica REELS + STORIES */ }
/* :577 */ if (!existsSync(rutaReelReal)) console.log("Sin reel para esta pieza: las fotos se publicaron igual.");
```

**Condición que lo dispara:** que **no exista** el archivo

```
contenido/reels/reel-<fecha>-<pilar>-<angulo>.mp4
```

en el checkout del job `publicar`, donde `<fecha>-<pilar>-<angulo>` sale del mismo `nombreArchivo`
del PNG (línea 127) de la pieza `calendario.dias[fecha][0]`. Es, literalmente, el `else` de un
`existsSync`: no hay ninguna decisión de contenido, ni de variedad, ni de calendario.

**De dónde viene:** entró con `6e134ba` (22/10, "el motor arma el reel solo…"), al principio como
`else` del bloque del reel; después el bloque se reescribió y quedó como un `if` suelto en la 577. El
mensaje "las fotos se publicaron igual" es la confesión del diseño: el publicador sabía que la pieza
salía sin video y lo trataba como normal.

**Del lado del generador no hay ningún "hoy no toca".** `generar.mjs` intenta siempre los cuatro
cortes verticales (`:778-815`) y el 16:9 (`:828-858`); el único condicional por tipo de pieza
(`:702`, con `tipo` forzado a `"foto"` en `:475`) ya estaba desactivado: `--tipo pantalla` solo
existe si se pide a mano. O sea: la ausencia del mp4 nunca fue una elección del motor de contenido,
fue un render que falló y un publicador que lo tapó.

### Cómo se llegó a esa condición el 26/10 (lo que se puede probar con el repo)

1. `447e026` (26/10 03:16 UTC, "contenido: pieza del día"): pieza `club-casa`. Se commitearon los
   cinco mp4 —`reel-`, `reel-fb-`, `reel-yt-`, `reel-tk-`, `reel-tv-2026-10-26-club-casa.mp4`— y
   `youtube.json` con dos entradas (Short + 16:9). Ese día el render funcionó.
2. `accab90` (26/10 08:56 UTC, "contenido: pieza del día"): otra corrida generó `cancha-turnos` y la
   dejó como `calendario.dias["2026-10-26"][0]`, con `reelEstilo: ""` —o sea `armados` vacío: los
   cuatro verticales fallaron— y **sin ningún mp4 nuevo** en `contenido/reels`.
   Sí quedó `contenido/reels/_tv-reel-tv-2026-10-26-cancha-turnos/0000.jpg`: el volcado de cuadros
   del 16:9. Es decir, el render llegó a dibujar fotogramas y murió antes de codificar. Los cuadros de
   los verticales van a `contenido/reels/_cuadros/`, que está en `.gitignore:39`: por eso de esos
   cuatro no queda rastro en el repo.
3. La misma corrida pisó `contenido/2026-10-26/youtube.json` con `[]` (15 líneas → 1).
4. El job `publicar` **no genera nada**: publica lo que está commiteado. Con
   `calendario[0] = cancha-turnos` y solo los mp4 de `club-casa` en disco, `existsSync(rutaReelReal)`
   dio `false` → línea 577 → fotos solas → `exit 0` → `verificar.mjs` (con `b443141`) imprimió
   `la pieza no lleva reel` → **Success**.

**La causa última del fallo de render no está en el repo.** Para saber por qué ffmpeg no codificó esa
tarde hace falta el log del paso "Generar pieza del día" de esa corrida de Actions, que no tengo. No
lo invento. Lo que sí queda probado es el circuito que convirtió ese fallo en un día verde y sin
video.

---

## §2 El diff aplicado

Cuatro archivos, todos en `scripts/social/`. Nada de TikTok (`publicar-tiktok.mjs` intacto) y nada de
TS/TSX.

### 2.1 `publicar-api.mjs` — el salto se elimina, y se elimina ANTES de publicar

El control del video se mueve arriba, junto al control del PNG (`:137-161`):

```js
const baseReel = nombreArchivo.replace(/\.png$/, "");
const rutaReelReal = join(raiz, "contenido", "reels", `reel-${baseReel}.mp4`);
if (!existsSync(rutaReelReal)) {
  console.error(`Falta el video de la pieza: contenido/reels/reel-${baseReel}.mp4`);
  console.error(
    "La pieza NO se publica: sin reel no hay video en Instagram, Facebook ni historia. " +
      "Revisar el render (generar.mjs / reel.mjs) y volver a correr el día."
  );
  process.exit(1);
}
```

Y en el bloque 3.b se borran las declaraciones duplicadas (`rutaReel`, `rutaReelReal`, `baseReel`) y
la línea tolerante:

```diff
-if (!existsSync(rutaReelReal)) console.log("Sin reel para esta pieza: las fotos se publicaron igual.");
```

Por qué **antes** y no después: si el corte fuera después de publicar las fotos, el `exit 1` dejaría
el día a medias y `publicar-si-corresponde.mjs` no escribiría `publicado.json` (`:109-112`), así que
el reintento de las 22:05 volvería a publicar las fotos: duplicado. Puesto antes, un día sin video no
publica nada y el reintento es seguro.

### 2.2 `generar.mjs` — el manifiesto de YouTube se arma con el disco, no con la memoria

```diff
+const nombreShortEnDisco = `reel-yt-${pieza.fecha}-${pieza.pilar}-${pieza.angulo}.mp4`;
+const nombreTvEnDisco = `reel-tv-${pieza.fecha}-${pieza.pilar}-${pieza.angulo}.mp4`;
+const estaEnReels = (nombre) => existsSync(join(raiz, "contenido", "reels", nombre));
+const nombreShort = pieza.reelYt ?? (estaEnReels(nombreShortEnDisco) ? nombreShortEnDisco : null);
+const nombreHorizontal = nombreTv ?? (estaEnReels(nombreTvEnDisco) ? nombreTvEnDisco : null);
 const subidas = [];
-if (pieza.reelYt) { ... }
-if (nombreTv)      { ... }
+if (nombreShort)      { ... }
+if (nombreHorizontal) { ... }
+if (subidas.length < 2) {
+  console.error(`::error::youtube: la pieza ... quedo con ${subidas.length} de 2 videos. Falta ...`);
+}
```

Es el "arreglo de fondo" que el propio archivo dejó anotado como PENDIENTE en `:940-942` (armar
`subidas` mirando el disco). Un mp4 en `contenido/reels` ya es un video armado: una variable en
memoria que se perdió no puede borrarlo del manifiesto.

### 2.3 `subir-youtube.mjs` — "0 de 0 subidos" deja de ser verde

```js
if (!subidas.length) {
  console.error(`youtube: el manifiesto de ${fecha} está vacío: no hay Short ni 16:9 que subir.`);
  console.error("youtube: revisar el render (contenido/reels) y youtube.json antes de dar el día por cerrado.");
  process.exit(1);
}
...
if (hechos.length < subidas.length) {
  console.error(`youtube: faltan ${subidas.length - hechos.length} de ${subidas.length} videos del día.`);
  process.exit(1);
}
```

El 26/10 este script recorrió `[]`, no subió nada, no falló y la corrida cerró en verde. Eso era el
mismo salto, un paso más abajo.

### 2.4 `verificar.mjs` — los reels vuelven a ser obligatorios

Se elimina `hayReelDelDia` (el `null` que convertía la ausencia en "no aplica") y las tres
comprobaciones vuelven a `Boolean(...)`:

```diff
-const hayReelDelDia = (() => { ... youtube.json ... })();
-resultados.push(["Instagram · reel", hayReelDelDia ? Boolean(reel) : null, hayReelDelDia ? ... : "la pieza no lleva reel"]);
+resultados.push(["Instagram · reel", Boolean(reel), reel?.permalink ?? "no aparece"]);
-resultados.push(["Facebook · reel", hayReelDelDia ? Boolean(videoFacebook) : null, ...]);
+resultados.push(["Facebook · reel", Boolean(videoFacebook), videoFacebook ? ... : "no aparece"]);
-resultados.push(["Facebook · comentario del reel", hayReelDelDia ? Boolean(comentarioReel) : null, ...]);
+resultados.push(["Facebook · comentario del reel", Boolean(comentarioReel), comentarioReel ? comentarioReel.id : "no aparece"]);
```

**Intacto:** `resultados.push(["Instagram · historia", null, "no verificable por API"]);` — la API de
Meta no deja leer historias ajenas al creador, así que ahí `null` es la verdad, no una excusa. El
`null` de "va como historia" para el carrusel tampoco se toca.

---

## §3 Verificación

| Control | Resultado |
| --- | --- |
| `node --check scripts/social/publicar-api.mjs` | OK |
| `node --check scripts/social/verificar.mjs` | OK |
| `node --check scripts/social/generar.mjs` | OK |
| `node --check scripts/social/subir-youtube.mjs` | OK |
| `npm run test:security` | **1650 tests · 1647 pass · 3 fail** (idéntico al baseline pedido) |
| `npm run typecheck` | **exit 0** (`tsc --noEmit`, sin salida) |
| `npm run build` | **no corrido**: no se tocó ningún `.ts`/`.tsx` |

Los 3 fallos de `test:security` son los previos, agrupados por TAP así:

1. `not ok 3 - los objetivos que ofrece salen de la misma lista que acepta la ruta` (admin-manual-grant)
2. `not ok 25 - la pantalla` — contiene `not ok 15` (`.venue-row`, "keeps the venues design in a single
   sheet") y `not ok 22` (live-stream, "keeps minor live-stream safety enforced")
3. `not ok 290 - component maintainability boundaries`

Ninguno toca `scripts/social/`. El número de fallos **no subió**.

---

## §4 Qué NO se pudo probar, y por qué

1. **Una corrida real del workflow "Social Fulbito".** No hay acceso a GitHub Actions desde este
   entorno: no puedo disparar `workflow_dispatch` ni leer el log de la corrida #113 (el del paso
   "Generar pieza del día"). Es el único dato que falta para nombrar con certeza por qué ffmpeg no
   codificó el 26/10 a las 08:56.
2. **Una publicación real ni un `--dry-run`.** El checkout no tiene `.env.local` y no hay secretos de
   Meta ni de YouTube, así que `publicar-api.mjs` corta en "Faltan credenciales" (`:110`), mucho antes
   de tocar cualquier red. No se publicó nada desde acá.
3. **El render.** ffmpeg 8.1.1 sí está en esta máquina, pero no se corrió `generar.mjs` completo
   (necesita claves de imagen/Jamendo y arma cinco videos); no reproduje el fallo del 26/10. Por eso
   este cambio **no afirma** que el render esté arreglado: afirma que un render roto ya no puede
   terminar en verde.
4. **La obligación diaria de punta a punta** ("mañana hay reel, Short y 16:9 en las cuatro redes") no
   está probada: solo está probado que **no puede cerrar en verde sin video**, y que el día sin video
   ya no publica fotos solas.

### Duplicados de publicación: análisis antes de commitear

* **Riesgo introducido por este cambio: bajo.** El corte va antes de la primera publicación y
  `publicado.json` no se escribe cuando corta (`publicar-si-corresponde.mjs:109-112`), así que el
  reintento de la red de seguridad de las 22:05 parte de cero: no puede duplicar un post que nunca
  salió.
* **Consecuencia que el dueño tiene que aceptar:** si el render falla, ese día **no se publica nada**
  —ni fotos— y la corrida va en rojo. Es la lectura literal de "ninguna pieza puede salir sin video".
  La alternativa (publicar fotos y avisar) es exactamente lo que se está eliminando.
* **Riesgo preexistente que este cambio NO agrava:** el reel de IG/FB se publica dentro de un
  `try/catch`; si Meta acepta el video pero rechaza el `media_publish`, la corrida sigue verde y quien
  lo agarra es `verificar.mjs` (ahora otra vez obligatorio). Un reintento manual de un día ya
  publicado puede duplicar fotos, porque `publicado.json` sí quedó escrito en ese caso.
* **El nuevo `exit 1` de `subir-youtube.mjs` en subida parcial no duplica:** el registro de lo subido
  se escribe antes de salir, y la corrida siguiente corta en `:64` ("ya subido hoy") sin volver a
  subir.
