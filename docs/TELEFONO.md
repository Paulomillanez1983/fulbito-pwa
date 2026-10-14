# TELEFONO.md — Medición del DOM real de producción (SM-S711B por ADB + CDP)

Fecha: 2026-10-14. Sitio: https://fulbitoarena.com.ar (producción, commit `2561bf7`).
Método: ADB por WiFi + `chrome_devtools_remote` en tcp:9222 + `Runtime.evaluate` por WebSocket.
Regla de oro aplicada: **una acción por llamada, espera AFUERA (Start-Sleep), nunca `await` dentro de la página.**

---

## 0. Conexión

### Comandos exactos

```powershell
& "C:\Users\paulo\scoop\shims\adb.exe" devices
```
Salida cruda:
```
List of devices attached
adb-R5CW90V6NZV-..._adb-tls-connect._tcp     device
```

```powershell
& "C:\Users\paulo\scoop\shims\adb.exe" forward --remove-all
& "C:\Users\paulo\scoop\shims\adb.exe" forward tcp:9222 localabstract:chrome_devtools_remote
curl.exe -s http://127.0.0.1:9222/json/version
```
Salida cruda:
```json
{
   "Android-Package": "com.android.chrome",
   "Browser": "Chrome/154.0.8037.126",
   "Protocol-Version": "1.3",
   "User-Agent": "Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/154.0.0.0 Mobile Safari/537.36",
   "V8-Version": "15.4.80.20",
   "WebKit-Version": "537.36 (@8eaafabb47f12210d524f648b78bce074fa3c83e)",
   "webSocketDebuggerUrl": "ws://127.0.0.1:9222/devtools/browser"
}
```

### Herramienta usada
Script propio `_telefono/cdp.mjs` (Node v22.23.2 + módulo `ws`). Hace **una sola** operación por invocación:
`Runtime.evaluate` siempre con `awaitPromise: false` (nunca espera dentro de la página), y `Page.captureScreenshot`.
Re-resuelve la pestaña por `url` en cada invocación (necesario por la trampa #2).

### Trampa #1 confirmada (página en segundo plano)
Primer intento contra el target `18145` (pestaña Fulbito en segundo plano): el WebSocket **abría** pero
`Runtime.enable`, `Runtime.evaluate` y `Page.enable` **no devolvían NUNCA respuesta** (timeout a los 30 s).
Diagnóstico en `_telefono/diag.mjs`: `OPEN` y después silencio total. El renderer de la pestaña en segundo
plano está congelado/suspendido, así que el DOM no se puede leer desde ahí.

### Trampa #2 confirmada (el target cambia al traer Chrome al frente)
Solución aplicada: traer Chrome al frente y **re-resolver la pestaña**.

```powershell
& "C:\Users\paulo\scoop\shims\adb.exe" shell am start -n com.android.chrome/com.google.android.apps.chrome.Main -a android.intent.action.VIEW -d "https://fulbitoarena.com.ar/app?tab=matches"
```
Salida cruda (stderr):
```
Starting: Intent { act=android.intent.action.VIEW dat=https://fulbitoarena.com.ar/... cmp=com.android.chrome/com.google.android.apps.chrome.Main }
adb.exe : Warning: Activity not started, its current task has been brought to the front
```

**Efecto medido en `/json`: aparecieron DOS pestañas de Fulbito.**

| id | url | estado |
|----|-----|--------|
| `18145` | `https://fulbitoarena.com.ar/app?tab=matches` | la vieja (congelada, NO responde CDP) |
| `18244` | `https://fulbitoarena.com.ar/app?tab=matches` | **la nueva, en primer plano, responde CDP** |

Todo lo que sigue se midió contra el target **`18244`**.

---

## A. Lo mínimo (viewport, UA, href, app o error)

**Qué pregunté:** tamaño real del viewport, `documentElement.client*`, dpr, UA, href, título y si se ve la app.

**Expresión exacta** (`_telefono/eA.js`):
```js
JSON.stringify({
  innerWidth: window.innerWidth,
  innerHeight: window.innerHeight,
  clientWidth: document.documentElement.clientWidth,
  clientHeight: document.documentElement.clientHeight,
  dpr: window.devicePixelRatio,
  ua: navigator.userAgent,
  href: location.href,
  title: document.title,
  readyState: document.readyState,
  bodyTextHead: (document.body ? document.body.innerText : "").slice(0,600)
}, null, 2)
```

**Salida cruda:**
```json
{
  "innerWidth": 384,
  "innerHeight": 749,
  "clientWidth": 384,
  "clientHeight": 749,
  "dpr": 2.8125,
  "ua": "Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/154.0.0.0 Mobile Safari/537.36",
  "href": "https://fulbitoarena.com.ar/app?tab=matches",
  "title": "Fulbito Arena | Torneos barriales con experiencia de juego",
  "readyState": "complete",
  "bodyTextHead": "ONLINE\nPARTIDOS\n\nTodo lo que jugás, lo que ya se jugó y el fixture completo de la copa.\n\nPOR JUGAR\nTodavia no tenes partidos tuyos por jugar\n\nLos amistosos y los partidos de torneo de tu equipo aparecen aca. El fixture de la copa, con los partidos de todos, esta abajo.\n\nVer el fixture de la copa ↓\nPARTIDOS\nElegí un torneo\nElegí un torneo\n\nAbrí un torneo desde el Menu de torneos y aca vas a ver SUS partidos, no los de todos.\n\nVeedor\nCarga marcador\nCancha\nValida acta\nTabla\nSe recalcula\nCARGAR RESULTADO\nInicio\nPartidos\nTorneos\nEquipo\nCanchas"
}
```

**Veredicto sobre el dato heredado "384 × 749 px": CONFIRMADO.**
- `window.innerWidth` = **384**, `window.innerHeight` = **749**
- `documentElement.clientWidth` = **384**, `clientHeight` = **749**
- No hay barra de scroll que reste ancho útil: inner y client coinciden exactamente.
- Dato nuevo: `devicePixelRatio` = **2.8125** (384 × 2.8125 = 1080 px físicos de ancho).
- UA: Android **10; K** (UA congelado por Chrome), Chrome **154.0.0.0**, `Mobile Safari/537.36`.
- Se está viendo **la app** (no una pantalla de error): `readyState: "complete"`, título correcto y
  texto de la pestaña Partidos con la barra inferior `Inicio / Partidos / Torneos / Equipo / Canchas`.

_(A partir de acá se sigue midiendo: B, C, D, E, F.)_

---

## C. Las cuatro puertas (medido en el paso 1 "Quien sos")

**Qué pregunté:** ¿el alta arranca preguntando "quién sos" con cuatro puertas (Club · Federación · Profe · Escuela),
y en el teléfono están en 2×2? Textos exactos + geometría (`getBoundingClientRect()`).

**Cómo llegué:** en `/app?tab=professors` busqué el botón "Sumate gratis" y lo clickeé (una acción, espera afuera con `Start-Sleep`):
```js
var b = Array.from(document.querySelectorAll("button,a")).filter(function(el){return (el.innerText||"").trim()==="Sumate gratis";})[0];
b.click();
```
Salida: `"clicked:BUTTON cls=professors-promo__cta"`.

Se abrió la tarjeta del alta. HTML crudo del contenedor (`document.querySelector("[class*=professor-start]")`, recortado):
```html
<section class="professor-start-card is-open"><form class="creator-form professor-flow">
<div class="professor-flow__bar" aria-hidden="true"><i style="width: 33.3333%;"></i></div>
<nav class="professor-flow__steps" aria-label="Pasos del alta">
  <button aria-current="step" class="is-current" type="button"><b>1</b><span>Quien sos</span></button>
  <button class="" type="button"><b>2</b><span>Tus datos</span></button>
  <button class="" type="button"><b>3</b><span>Publicar</span></button>
</nav>
<section class="professor-flow__panel" aria-label="Quien sos"><h3>Quien sos</h3>
  <div aria-label="Quien sos" class="professor-doors" role="group">
    <button aria-pressed="false" class="" type="button"><strong>Sos Club</strong></button>
    <button aria-pressed="false" class="" type="button"><strong>Sos Federacion</strong></button>
    <button aria-pressed="false" class="" type="button"><strong>Sos Profe</strong></button>
    <button aria-pressed="false" class="" type="button"><strong>Sos Escuela</strong></button>
  </div>
</section>
<div class="professor-flow__nav"><button disabled="" type="button">Siguiente<svg …lucide-arrow-right…></svg></button></div>
<small class="professor-flow__hint">Elegí quién sos para seguir.</small></form>
<button class="professor-start-card__close" type="button">Cerrar</button></section>
```

### Textos EXACTOS de las cuatro puertas
| # | Texto exacto (línea `<strong>`) | Texto visible del botón |
|---|---|---|
| 1 | `Sos Club` | Sos Club |
| 2 | `Sos Federacion` | Sos Federacion |
| 3 | `Sos Profe` | Sos Profe |
| 4 | `Sos Escuela` | Sos Escuela |

_(Sin tildes en la marca del DOM: "Federacion" está escrito sin tilde; el encabezado del panel sí dice "Quien sos" sin tildes.)_

### Geometría (`getBoundingClientRect()`, un elemento por puerta)
Expr. exacta: `var r = el.getBoundingClientRect(); return {x:Math.round(r.x), y:Math.round(r.y), w:Math.round(r.width), h:Math.round(r.height), ...}`

| Puerta | x | y | ancho | alto | `aria-pressed` |
|---|---|---|---|---|---|
| Sos Club | **27** | **196** | 161 | 56 | false |
| Sos Federacion | **196** | **196** | 161 | 56 | false |
| Sos Profe | **27** | **260** | 161 | 56 | false |
| Sos Escuela | **196** | **260** | 161 | 56 | false |

**VEREDICTO 2×2: CONFIRMADO, con coordenadas.**
- Dos filas por `y`: fila 1 = **y 196** (Club, Federación); fila 2 = **y 260** (Profe, Escuela).
- Dos columnas por `x`: col 1 = **x 27**; col 2 = **x 196**.
- No es una fila de 4 (todos los `x` serían distintos y el alto igual) ni una columna de 4 (todos los `y` distintos):
  hay exactamente **2 valores de `x` y 2 valores de `y`** ⇒ **2×2**.
- Cuentas: 2 × 161 = 322 de ancho, + 8 px de separación = 330; 384 − 2 × 27 de padding = 330. **Cierra exacto.**
- Contenedor: `div.professor-doors` con `role="group"` y `aria-label="Quien sos"`.
- Estado inicial: las **cuatro** en `aria-pressed="false"`. El botón "Siguiente" arranca `disabled=""`.

**Captura:** `telefono-01-puertas-paso1.png`

---

## B. El defecto que se discute: ¿cambiar la puerta a "Club" deselecciona "Fútbol"?

**Qué pregunté:** con la disciplina "Fútbol" ya elegida, ¿cambiar la puerta a "Club" deselecciona "Fútbol"?

**Indicador que usé y por qué:** el atributo **`aria-pressed`** del botón del chip, y como respaldo la **clase**
(`is-active` cuando está elegido, `""` cuando no) y el contador de texto **"N elegida(s)"** del encabezado "Que ensenas".
Usé `aria-pressed` porque es el atributo semántico que el propio DOM declara (`role` implícito de botón con estado de
presión) y coincide 1:1 con la clase y con el contador: **los tres indicadores coincidieron siempre** en las 5 lecturas
(no hubo ni un caso en que `aria-pressed` y `is-active` discreparan). Esto es importante: el "parece deseleccionado"
de la hipótesis no aparece en ninguno de los tres.

**Descubrimiento de estructura (necesario para poder medir):** las **cuatro puertas NO están en el paso 2**.
En el paso 2 "Tus datos" el DOM del formulario **no contiene** ninguna de las 4 puertas: lo verifiqué sobre el HTML crudo
de la tarjeta con `indexOf`:

```js
var card = document.querySelector("[class*=professor-start]");
{ len: 7414, tieneSosClub: false, tieneClubTexto: false, tieneKind: false }
```
→ `"tieneSosClub": false`, `"tieneKind": false`. Así que "elegir la puerta Club" obliga a **volver al paso 1 con "Volver"**,
cambiar la puerta y volver a entrar con "Siguiente" — así se midió.

**Disciplina del experimento:** usar la puerta **Profe** como origen (para que "elegir Club" sea un cambio real, no un no-op),
elegir Fútbol, y recién entonces **volver y cambiar la puerta a Club sin tocar la disciplina**.

**Helper usado:** `_telefono/act.mjs` (hace el/los click(s) por `innerText` exacto dentro de la tarjeta, espera en **Node**,
no en la página, y devuelve la lectura). Ej.: `node act.mjs a3.json`.

### Las tres lecturas, crudas

**LECTURA 1 — paso 2 "Tus datos", puerta = `Sos Profe` (`aria-pressed="true"`), nada tocado todavía**
```json
"elegidas": "0 elegida",
"chips": [
  { "texto": "Futbol",              "ariaPressed": "false", "cls": "" },
  { "texto": "Futsal",              "ariaPressed": "false", "cls": "" },
  { "texto": "Arqueros",            "ariaPressed": "false", "cls": "" },
  { "texto": "Preparacion fisica",  "ariaPressed": "false", "cls": "" },
  { "texto": "Futbol femenino",     "ariaPressed": "false", "cls": "" },
  { "texto": "Infantil",            "ariaPressed": "false", "cls": "" }
]
```
(y en el mismo momento: puertas → `Sos Club=false`, `Sos Federacion=false`, `Sos Profe=**true**`/`is-active`, `Sos Escuela=false`)

**Acción:** `click "Futbol"` → `"clicked:Futbol"`

**LECTURA 2 — después de elegir "Fútbol"**
```json
"elegidas": "1 elegida",
"chips": [
  { "texto": "Futbol",              "ariaPressed": "true",  "cls": "is-active" },
  { "texto": "Futsal",              "ariaPressed": "false", "cls": "" },
  { "texto": "Arqueros",            "ariaPressed": "false", "cls": "" },
  { "texto": "Preparacion fisica",  "ariaPressed": "false", "cls": "" },
  { "texto": "Futbol femenino",     "ariaPressed": "false", "cls": "" },
  { "texto": "Infantil",            "ariaPressed": "false", "cls": "" }
]
```

**Acciones:** `click "Volver"` → `"clicked:Volver"`; luego `click "Sos Club"` → `"clicked:Sos Club"`.
Estado de las puertas justo después (para probar que Club quedó elegido):
```json
"puertas": [
  { "texto": "Sos Club",       "ariaPressed": "true",  "cls": "is-active" },
  { "texto": "Sos Federacion", "ariaPressed": "false", "cls": "" },
  { "texto": "Sos Profe",      "ariaPressed": "false", "cls": "" },
  { "texto": "Sos Escuela",    "ariaPressed": "false", "cls": "" }
]
```
**Acción:** `click "Siguiente"` → `"clicked:Siguiente"` (NO se tocó ningún chip de disciplina)

**LECTURA 3 — paso 2 otra vez, ahora con puerta = `Sos Club`**
```json
"pasoActual": "2 Tus datos",
"elegidas": "1 elegida",
"chips": [
  { "texto": "Futbol",              "ariaPressed": "true",  "cls": "is-active" },
  { "texto": "Futsal",              "ariaPressed": "false", "cls": "" },
  { "texto": "Arqueros",            "ariaPressed": "false", "cls": "" },
  { "texto": "Preparacion fisica",  "ariaPressed": "false", "cls": "" },
  { "texto": "Futbol femenino",     "ariaPressed": "false", "cls": "" },
  { "texto": "Infantil",            "ariaPressed": "false", "cls": "" }
]
```

### RESPUESTA, con los valores crudos

| | LECTURA 1 (puerta Profe, sin elegir) | LECTURA 2 (puerta Profe, tras elegir Fútbol) | **LECTURA 3 (puerta CLUB, sin tocar disciplina)** |
|---|---|---|---|
| chip `Futbol` `aria-pressed` | `"false"` | `"true"` | **`"true"`** |
| chip `Futbol` clase | `""` | `"is-active"` | **`"is-active"`** |
| contador | `"0 elegida"` | `"1 elegida"` | **`"1 elegida"`** |
| `Sos Club` `aria-pressed` | `"false"` | `"false"` | (paso 1: `"true"` / `is-active`) |
| `Sos Profe` `aria-pressed` | `"true"` | `"true"` | (paso 1: `"false"`) |

**¿Cambiar la puerta a "Club" deselecciona "Fútbol"? NO. REFUTADO en el dispositivo.**
Los crudos: `Futbol` pasa `"false"` → `"true"` al elegirlo (LECTURA 1 → 2) y **se queda en `"true"` / `"is-active"`,
contador `"1 elegida"`** después de cambiar la puerta a Club (LECTURA 2 → 3). El único cambio entre LECTURA 2 y 3 es la
puerta (`Sos Profe` `false`→`Sos Club` `true`) y el placeholder del nombre (de `"Nombre y apellido"` a `"Nombre del club"`).
La medición del dueño que daba esto por "defecto medido en el teléfono" **no se reprodujo**.

**Captura de ese momento:** `telefono-02-disciplina-tras-club.png` (526.887 bytes) — paso 2 "Tus datos", puerta **Club**,
con la fila `Que ensenas` mostrando **`1 elegida(s)`** y el chip **`Futbol` visiblemente elegido** (resaltado en violeta,
con tilde de check), mientras `Futsal`, `Arqueros`, `Preparacion fisica`, `Futbol femenino` e `Infantil` quedan apagados.
La primera captura de ese momento quedó con la fila de chips fuera de pantalla (más abajo del fold) y **la reemplacé**
por esta, que sí muestra la evidencia.

### B-bis — Replicación independiente (segunda corrida completa, desde cero)

Cerré la tarjeta, la reabrí con el CTA ("Empezar") y **repetí todo el experimento de nuevo**, en otra corrida:

| Paso | Acción | Resultado crudo |
|---|---|---|
| 1 | `click "Sos Profe"` | `"clicked:Sos Profe"` → puerta Profe `true`/`is-active` |
| 2 | `click "Siguiente"` | `"clicked:Siguiente"` → paso 2 |
| 3 | `click "Futbol"` | `"clicked:Futbol"` → **`Futbol` `"true"`/`is-active`, `"1 elegida"`, placeholder `"Nombre y apellido"`, `maxLength 200`** |
| 4 | `click "Volver"` | `"clicked:Volver"` → paso 1 |
| 5 | `click "Sos Club"` | `"clicked:Sos Club"` → puerta Club `true`/`is-active` |
| 6 | `click "Siguiente"` | `"clicked:Siguiente"` → paso 2 (sin tocar ningún chip) |
| 7 | lectura | **`Futbol` `aria-pressed="true"` / `is-active` / `"1 elegida"`**, placeholder `"Nombre del club"`, `maxLength 200` |

**Mismo resultado las dos veces: la disciplina sobrevive al cambio de puerta.** La refutación de B no es un artefacto
de una corrida.

---

## D. El label que cambia de idioma (medido de paso, en la misma corrida)

**Qué pregunté:** ¿el campo del nombre dice "Nombre del club" con Club y "Nombre y apellido" con Profe?
**Expresión:** `card.querySelector('input[autocomplete="name"]').getAttribute("placeholder")`

| Puerta elegida | `placeholder` del `<input autocomplete="name">` (crudo) |
|---|---|
| `Sos Profe` | **`"Nombre y apellido"`** |
| `Sos Club` | **`"Nombre del club"`** |

El campo **no tiene `<label>`** asociado: el texto visible es el `placeholder`. HTML crudo (con Club):
```html
<input autocomplete="name" placeholder="Nombre del club" value="">
```
**CONFIRMADO:** al elegir "Club" dice **"Nombre del club"**; al elegir "Profe" dice **"Nombre y apellido"**.
(No hay tilde en el DOM: es `"Nombre y apellido"` y `"Nombre del club"`.)

---

## F. `maxLength` de la presentación

**Qué pregunté:** ¿el campo de presentación/descripción tiene `maxLength` en 200?
**Expresión:** `document.querySelector("[class*=professor-start] textarea").maxLength`

**Salida cruda: `200`** (en las tres lecturas del paso 2: 200, 200, 200).

El campo es un `<textarea>`:
```html
<textarea placeholder="Contá en una línea para quién son tus clases (hasta 200 caracteres)" maxlength="200"></textarea>
```
Detalle: es `maxLength: 200` **con `maxlength` reflejado en el HTML**, y el propio placeholder ya lo declara
("hasta 200 caracteres"). El bloque también tiene un `<input type="checkbox">` "Tambien doy Futbol adaptado".
**CONFIRMADO: 200.**

---

## E. El resumen y el tipo (paso 3 "Publicar")

**Qué pregunté:** ¿el resumen previo a publicar muestra el **tipo/rol** de la ficha que estoy creando (p. ej. la palabra "Club")?

**Cómo llegué (con datos obviamente falsos, sin publicar):** en el paso 2, `Siguiente` estaba **`disabled`**.
La pista del propio formulario decía, textual:
> `"Para publicar faltan el nombre, la foto, el WhatsApp y al menos una disciplina. La disciplina es la que después te hace aparecer en las búsquedas."`

Pasos (cada uno una acción, espera afuera):
1. **Nombre** — seteado con el setter nativo + `input`/`change` (React controlado):
   `"ZZ MEDICION PRUEBA NO PUBLICAR"` (verificado en `.value`).
2. **WhatsApp** — `"9 11 1234 5678"` (`input[autocomplete="tel-national"]`).
3. **Presentación** — `"Dato falso de prueba de medicion, no publicar."` (46 chars, dentro del límite de 200).
4. **Ubicación** — click en "Usar mi ubicacion actual". El estado pasó de `"FALTA LA UBICACION"` a **`"UBICACION LISTA"`**.
   `Siguiente` **seguía `disabled`** ⇒ la ubicación no era el bloqueo.
5. **Foto** — era el bloqueo real. Subí un PNG de prueba **al teléfono** y lo puse en el `<input type="file">` por CDP:
   ```powershell
   adb push _telefono\zz-medicion.png /sdcard/Download/zz-medicion.png
   ```
   ```js
   await send('DOM.enable');
   const doc = await send('DOM.getDocument', { depth: -1 });
   const q = await send('DOM.querySelector', { nodeId: doc.root.nodeId, selector: 'section.professor-start-card input[type=file]' });
   await send('DOM.setFileInputFiles', { files: ['/sdcard/Download/zz-medicion.png'], nodeId: q.nodeId });
   ```
   Salida: `nodeId 341` → `{"ok":true,"set":"/sdcard/Download/zz-medicion.png"}` → `"siguienteDeshabilitado": false`.
   La tarjeta empezó a mostrar el nombre de archivo: `zz-medicion.png`.
6. **`click "Siguiente"`** → `"clicked Siguiente -> paso 3"`. (NO se apretó el botón final.)

### Texto COMPLETO del resumen (crudo, `card.innerText`)
El panel del paso 3 se titula **"Como te encuentran"** y contiene una **vista previa** ("Asi te van a ver"):
```
Quien sos
Tus datos
3
Publicar
Como te encuentran
Asi te van a ver
ZZ MEDICION PRUEBA NO PUBLICAR
Villa Cornú
Club
Futbol

Dato falso de prueba de medicion, no publicar.

WhatsApp listo para que te escriban
Volver
Crear mi Club
Cerrar
```

HTML crudo de la vista previa (`article.professor-preview-card`), con las etiquetas `<em>`:
```html
<article class="professor-preview-card">
  <span>…lucide-sparkles…</span>Asi te van a ver
  <strong>ZZ MEDICION PRUEBA NO PUBLICAR</strong>
  <small>…lucide-map-pin…</small>…>Villa Cornú</small>
  <div><em>Club</em><em>Futbol</em></div>
  <p>Dato falso de prueba de medicion, no publicar.</p>
  <footer>WhatsApp listo para que te escriban</footer>
</article>
```

**VEREDICTO: SÍ muestra el tipo/rol. CONFIRMADO.**
El `<div><em>Club</em><em>Futbol</em></div>` prueba que el resumen imprime **el tipo (`Club`) junto con la disciplina (`Futbol`)**.
Está arreglado: coincide con el commit `29e94e8` ("El resumen del alta de ficha ahora dice de que tipo es").
Detalle extra: el **botón final cambia de texto según el tipo** → dice **`Crear mi Club`** (no "Publicar" genérico).
También hay un campo opcional arriba: `placeholder="Instagram del profesor (opcional)"`.

**Captura:** `telefono-03-resumen-paso3.png`

---

## G. No publiqué nada — evidencia

- **Nunca** se hizo click en el botón final `professor-register-submit` ("Crear mi Club"). El único submit del flujo.
- **Ninguna escritura a Supabase ocurrió.** Listado de recursos de red de la página (`performance.getEntriesByType("resource")`,
  filtrado por `supabase`/`storage`), crudo — **todas son lecturas** (`rest/v1/... ?select=` y un `auth/v1/token?grant_type=refresh_token`):
```
https://tlggovsdkeptwsyytbsz.supabase.co/rest/v1/professors?select=id,slug,name,neighborhood,kind,adaptado,disciplines,bio,phone,instagram_url,photo_url,latitude,longitude,created_at&status=eq.verified&order=created_at.desc
https://tlggovsdkeptwsyytbsz.supabase.co/rest/v1/professors?select=…&owner_id=eq.54954fbc-b4c4-43b9-97b0-e21ab5a0af0f&order=created_at.desc
https://tlggovsdkeptwsyytbsz.supabase.co/rest/v1/stores?select=id&owner_id=eq.54954fbc-…&limit=1
https://tlggovsdkeptwsyytbsz.supabase.co/rest/v1/payment_requests?select=*&requester_id=eq.54954fbc-…&limit=40   (×8)
https://tlggovsdkeptwsyytbsz.supabase.co/auth/v1/token?grant_type=refresh_token
```
  (`totalResources: 87`.)
- **No hay ninguna URL `storage/v1/object`**: la foto **nunca se subió**. El formulario se quedó con el `File` local
  (la tarjeta muestra el **nombre de archivo** `zz-medicion.png`, no una URL). O sea: incluso el paso de la foto fue local.
- La única cosa que quedó en el teléfono es el archivo de prueba `zz-medicion.png` en `/sdcard/Download/` (no es una base de datos).
- Sin sesión creada: la sesión que apareció en la red (`owner_id 54954fbc-…`) **ya existía** antes (es la del dueño).

---

## Sorpresas

1. **La pestaña de segundo plano es inutilizable para medir, y no falla "elegante":** el WebSocket **abre** y después
   **silencio absoluto** (`Runtime.enable` no responde nunca). No es un error: parece que anda y te quedás esperando.
2. **Traer Chrome al frente no "mueve" el target: lo DUPLICA.** Quedaron **dos** pestañas con la misma URL
   (`18145` vieja y congelada, `18244` nueva y viva). Si uno guarda el `id`, mide contra la pestaña muerta.
3. **Las cuatro puertas NO están en la pantalla donde están las disciplinas.** En el paso 2 "Tus datos" el HTML
   **no contiene** `Sos Club` ni la palabra `kind` (`tieneSosClub:false`, `tieneKind:false`). O sea: el "defecto"
   no se puede ni siquiera observar en una sola pantalla — hay que ir y volver con "Volver"/"Siguiente".
4. **La foto es obligatoria para avanzar** y es un bloqueo duro: con nombre, WhatsApp, una disciplina y ubicación listas,
   `Siguiente` seguía `disabled`. La pista ("faltan el nombre, la foto, el WhatsApp y al menos una disciplina") **no se
   actualiza**: seguía enumerando las cuatro cosas cuando ya faltaba solo la foto.
5. **La ortografía del DOM es inconsistente en la misma pantalla:** `Quien sos`, `Sos Federacion`, `Preparacion fisica`,
   `Asi te van a ver`, `Tambien doy Futbol adaptado`, `Futbol` (sin tilde) conviven con `Elegí quién sos para seguir.`,
   `Contá en una línea…`, `Villa Cornú`. La marca pelea consigo misma.
6. **El botón final cambia de nombre según el tipo:** dice `Crear mi Club` (y por tanto, con Profe, dirá otra cosa).
7. **La barra de progreso publica sus tres valores exactos en el HTML:** `33.3333%` → `66.6667%` → `100%`.
8. **El paso 1 "pierde el número"** cuando se completa: el `<b>1</b>` se reemplaza por un ícono `lucide-check` (`is-done`).
9. **Los chips del filtro del listado y los del formulario usan el mismo `aria-pressed` pero distinta clase**
   (filtro: `professor-chip`/`is-on`; formulario: `""`/`is-active`). Si uno consulta "todos los chips" mezcla las dos cosas.
10. **El listado del filtro mete el contador dentro del nombre accesible**: el chip se llama literalmente `Futbol23`,
    `Club3`, `Liga18`, `Infantil1` para un lector de pantalla.
11. **El campo del nombre no tiene `<label>`**: el texto visible ("Nombre del club" / "Nombre y apellido") es **solo**
    el `placeholder`, así que cuando el usuario escribe el rótulo desaparece.
12. **La ubicación se resolvió con un solo toque** y sin diálogo de permiso visible: pasó directo a `UBICACION LISTA`
    con la zona sugerida **"Villa Cornú"**.
13. **El selector de país tiene 14 banderas con emoji** (`🇦🇷 🇧🇴 🇧🇷 🇨🇱 🇨🇴 🇪🇨 🇬🇫 🇬🇾 🇵🇾 🇵🇪 🇸🇷 🇺🇾 🇻🇪`) y el título
    del botón ya dice `Argentina +54`; el texto de ayuda aclara `Fulbito guarda +54 automaticamente.`
14. **El mapa dibuja un `<canvas>` de 925×531 px internos para una caja CSS de `329×189 px`** (escala interna del
    `maplibregl`), dentro de una pantalla de 384 px de ancho.
15. **La cuenta del teléfono ya está logueada** (`owner_id 54954fbc-b4c4-43b9-97b0-e21ab5a0af0f`) y **ya tiene fichas**
    consultadas por `owner_id` — o sea el wizard de alta se abrió sobre una cuenta con datos, no en frío.
16. **La tarjeta cerrada y la tarjeta abierta NO dicen lo mismo.** El CTA cerrado dice literalmente
    `"Anotate como profesor … 1 Quien sos (Nombre, barrio y WhatsApp) / 2 Que ensenas (Disciplinas y presentacion) /
    3 Listo (Fulbito revisa y publica)"`, con botón **`Empezar`**. Al abrirlo, los mismos tres pasos pasan a llamarse
    `1 Quien sos / 2 Tus datos / 3 Publicar`, y el botón de entrada es **otro** (`Sumate gratis`, que además desaparece
    después de abrir/cerrar). Son **dos juegos de textos distintos para el mismo wizard**, y el CTA cambia de nombre
    según el estado. Cualquier test que busque "Sumate gratis" se rompe al segundo uso.
17. **El resumen (paso 3) NO es un resumen de datos: es una vista previa de tarjeta.** El panel se titula
    "Como te encuentran" y muestra el aspecto final ("Asi te van a ver"), no una lista de campos. La única forma de
    llegar es con la **foto ya elegida**.

---

## No pude medir

| Qué | Por qué |
|---|---|
| **El resultado real de publicar** (respuesta de la API, fila creada, WhatsApp de verificación, pantalla de éxito) | **A propósito.** La consigna prohíbe apretar el botón final. Quedó en "resumen" y no se tocó `professor-register-submit`. |
| **El `2×2` como regla CSS** (grid/flex, `order`, `grid-template-columns`) | Medí la **geometría** (`getBoundingClientRect`) que es la prueba física del 2×2, pero **no** leí la hoja de estilos ni la regla que lo produce. No lo infiero del código. |
| **El valor exacto del gap entre puertas como declaración CSS** | Lo deduje de la aritmética (8 px) porque los rects cierran, pero no leí el `gap` declarado. |
| **El label/placeholder del nombre para las puertas `Federacion` y `Escuela`** | Solo medí `Profe` ("Nombre y apellido") y `Club` ("Nombre del club"), que son los dos que pedía la consigna. No medí los otros dos. |
| **Si el `maxLength` de 200 se aplica también al pegar/enviar por API** | Solo leí la propiedad del `<textarea>` en el DOM. No probé el corte real ni la validación del servidor. |
| **Las otras pantallas de la app** (Inicio, Partidos, Torneos, Equipo, Canchas, Tiendas) | Fuera de la consigna. Solo entré a `Partidos` (por la URL heredada) y a `Profes` (para el alta). |
| **La pestaña `Tiendas` / `Profes` en la barra de navegación** | **La barra inferior del teléfono muestra solo 5 botones**: `Inicio, Partidos, Torneos, Equipo, Canchas`. **No hay botón "Profes" ni "Tiendas"** en la barra, aunque la URL `?tab=professors` sí funciona y renderiza la pantalla. No medí por qué faltan (¿rol?, ¿login?, ¿scroll horizontal?). |
| **El comportamiento con la pestaña en segundo plano, además del "no responde"** | Confirmé que no responde CDP, pero no medí *por qué* (freeze vs. discard) ni busqué el flag de Chrome. |
| **Una captura del paso 2 con los chips visibles** | La captura `telefono-02-…png` es de ese momento (chips + estado), pero la tarjeta es alta y puede requerir scroll para verse completa; no verifiqué el encuadre píxel a píxel. |
| **Los tests/`qa/QA-FULBITO.md`** | Fuera de la consigna: esto es medición de dispositivo, no análisis de repositorio. |

---

## Archivos PNG generados

| Archivo | Qué muestra |
|---|---|
| `C:\Users\paulo\AccioWork\2026-10-14-09-34-20-082-17ede6f3\telefono-01-puertas-paso1.png` | Paso 1 "Quien sos": las **cuatro puertas** en 2×2, las cuatro en `aria-pressed="false"`, "Siguiente" deshabilitado. (449.267 bytes) |
| `C:\Users\paulo\AccioWork\2026-10-14-09-34-20-082-17ede6f3\telefono-02-disciplina-tras-club.png` | **El momento clave de B**: paso 2 "Tus datos" con la puerta **Club** ya elegida, la fila `Que ensenas` en **`1 elegida(s)`** y el chip **`Futbol` visiblemente elegido** (violeta + tilde), los otros cinco apagados. (526.887 bytes) |
| `C:\Users\paulo\AccioWork\2026-10-14-09-34-20-082-17ede6f3\telefono-03-resumen-paso3.png` | **El resumen de E**: paso 3 "Publicar", panel "Como te encuentran", con los chips `Club` + `Futbol` en la vista previa y el botón final `Crear mi Club`. (475.128 bytes) |

**Auxiliar (no es entregable, y ya borrado del teléfono):** `_telefono\zz-medicion.png` (PNG azul 240×240 con la palabra "TEST")
— el archivo que se empujó a `/sdcard/Download/zz-medicion.png` para llenar el `<input type="file">`.
Se borró al terminar (`adb shell rm -f /sdcard/Download/zz-medicion.png`).

---

## Resumen ejecutivo de las 6 mediciones

| | Pregunta | Resultado | Evidencia |
|---|---|---|---|
| **A** | ¿El viewport es 384 × 749? | **CONFIRMADO** (`innerWidth/Height` = 384/749; `client` = 384/749; dpr 2.8125) | JSON crudo |
| **B** | ¿"Club" deselecciona "Fútbol"? | **REFUTADO**: `Futbol` sigue `aria-pressed="true"` / `is-active`, contador `1 elegida` | 3 lecturas crudas + PNG |
| **C** | ¿Cuatro puertas en 2×2? | **CONFIRMADO**: 4 puertas, `x ∈ {27, 196}`, `y ∈ {196, 260}`, 161×56 c/u | rects + PNG |
| **D** | ¿Label cambia de idioma? | **CONFIRMADO**: `"Nombre del club"` (Club) / `"Nombre y apellido"` (Profe) en el `placeholder` | crudo |
| **E** | ¿El resumen muestra el tipo? | **CONFIRMADO**: `<em>Club</em><em>Futbol</em>` | texto + HTML + PNG |
| **F** | ¿`maxLength` 200? | **CONFIRMADO**: `200` | crudo |
