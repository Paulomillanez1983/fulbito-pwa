# UX de la invitación — decisión de diseño

**Decidido el 14/10/2026.** Es una **decisión**, no una propuesta: lo que está acá se ejecuta. Cada pantalla se verifica con una captura antes y después (la regla de la casa: una pantalla se mira, no se deduce).

---

## Los cuatro principios, y ninguno se negocia

1. **Una pantalla, una decisión.** Si una pantalla existe solo para llevar a la siguiente, no existe. Hoy la invitación tiene una de esas.
2. **El precio, honesto y visible.** Todos los equipos son pagos (**Equipo Pro**), y es el único ingreso. **Prohibido prometer gratis sobre equipos.** Y la cuota del organizador **no se muestra como si fuera nuestra**: no lo es.
3. **Cero lenguaje interno.** Nada de nombres de planes internos, "bonificado", "instancia", "cuota bonificada". Palabras de cancha.
4. **Armonía con el resto de la app.** Los mismos tokens, el mismo radio, el mismo ritmo, la misma escala de letras. Lo nuevo tiene que parecer parte de la misma app, no un parche.

Y una regla de forma: **un solo botón principal por pantalla.** Nada compite con la decisión.

---

## Las pantallas

### P1 · La portada (el póster vive ACA) — **corregido el 14/10/2026**

**LO QUE YO HABIA DECIDIDO Y ESTABA MAL.** Escribí que la portada de `/i/<codigo>` era *"una pantalla cuyo único trabajo es llevarte a la siguiente"* y que había que eliminarla fusionándola con el póster. **Es falso, y el código lo dice con todas las letras** (`components/invite-landing-redirect.tsx:4-11`):

> *"ANTES SE LLEVABA SOLO. Este componente tenia un `setTimeout` que a los 650 ms hacia `location.replace(...)`. Quien recibe una invitacion —muchas veces sin la app instalada y sin cuenta, llegando de un mensaje de WhatsApp— **no alcanzaba a leer quien lo invitaba ni a que equipo: la pantalla se iba sola**. La invitacion se comportaba como un cartel en la ruta."*

O sea: **la portada ya fue el auto-salto, y se quitó a propósito porque hacía daño.** Tiene un trabajo real —ser la primera impresión de alguien que llega de WhatsApp, sin app y sin cuenta— y encima es **el archivo más barato de la app**: un `<a>` servido por el servidor, sin una línea de JavaScript.

**LA DECISIÓN CORRECTA, ENTONCES, ES LA INVERSA: el póster va ACÁ, no adentro.** La portada es el cartel completo —torneo, **quién invita**, fecha, formato, cupo y el requisito— y el toque entra a la app **directo a elegir equipo**. El póster se saca del paso 1 del asistente, que hoy lo repite: repetirlo es lo que hace que se sientan dos pantallas iguales pegadas.

Y una regla que sale de este error, y queda escrita: **antes de borrar algo que "parece de más", hay que leer su comentario.** Casi todo lo raro de este proyecto está raro por un motivo medido, y el motivo está escrito arriba del código.

**Estructura, de arriba hacia abajo** (el orden es la jerarquía, y la jerarquía es la que hoy no existe):

| Nivel | Qué dice | Por qué ahí |
|---|---|---|
| 1 | **El torneo, grande**: "Copa Circuito" | Es lo que el invitado necesita reconocer primero |
| 2 | **Quién invita**: "Te invita \<organizador\>" + su escudo | Es un link desconocido que pide registrar un equipo: **decir quién invita es lo que lo convierte en una invitación**. Si el dato no existe hoy, se agrega; no se inventa |
| 3 | **Los datos que deciden**, en una línea cada uno: formato, día de arranque, categoría | Hoy van amontonados con el mismo peso |
| 4 | **El cupo como barra**: "4 de 8 equipos anotados" | Es info útil y es la antesala del tope de equipos |
| 5 | **El requisito, explícito**: "Para jugar: Equipo Pro" + el precio, o "Ya lo tenés" | Es lo que hoy falta y lo que hacía que la invitación mintiera |
| 6 | **Una sola acción**: "Quiero jugar" | La única cosa que se puede hacer acá |

**Lo que se va:** la barra de pasos y cualquier contador "Paso N de M".

### P2 · Tu equipo

**Hoy:** "¿Con qué equipo jugás?" con la lista, y la única señal de que el toque entró era que aparecía el botón "Continuar".

**Decisión:** el toque se **tiene que ver en el acto** — la tarjeta elegida se marca, y el botón pasa de apagado a encendido. El botón deshabilitado con un texto que diga qué falta ("Elegí un equipo") es mejor que un botón que aparece de la nada.

### P3 · Equipo Pro

Es el paso del pago, y **no existe cuando el equipo ya lo tiene** (comportamiento verificado y correcto: el flujo salta de P2 al cierre). Cuando sí existe:

- **Qué se paga y de quién es**: "Este plan es de **\<equipo\>**", con el equipo nombrado.
- **Qué incluye**, en beneficios concretos, sin nombres internos.
- **Cuánto sale** y **las dos formas de pagar**, con la transferencia como secundaria visible.
- Una sola acción principal.

### P4 · Anotado

**Hoy es lo mejor que hay:** "Listo, quedaste anotado. Ya estás en Copa Circuito". Se mantiene.

**Lo que se agrega:** **qué pasa después**, que es lo que le falta a la confianza — quién te contacta, cuándo arranca, y el siguiente paso útil (invitar al plantel, que ya existe y funciona).

---

## La armonización, en concreto

Es lo que pidió el dueño con "armonizá la proporción con la visual completa":

| Aspecto | Decisión |
|---|---|
| Ritmo vertical | **Base de 8 px**, sin excepciones nuevas |
| Radios | **Un solo radio de tarjeta** y uno de botón, los que ya usa la app |
| Letras | **Cuatro tamaños como máximo** por pantalla: título, dato, cuerpo y apoyo |
| Color | **Un acento por pantalla.** El acento marca la acción, no decora |
| Acción | Una principal por pantalla, a ancho completo, con altura de toque cómoda |
| Espacio | El aire separa grupos; no se usan líneas donde alcanza el espacio |

---

## Lo que hay que agregar a los datos

Dos cosas que la pantalla necesita y que hay que verificar que existan en la carga de la invitación (si no están, se agregan; **no se inventan**):

1. **El organizador** (nombre y escudo) — para "Te invita \<organizador\>".
2. **El cupo y los anotados** — para "N de M equipos anotados".

---

## Estado de ejecución

| # | Cambio | Estado |
|---|---|---|
| 0 | Las tres promesas de "gratis" sobre equipos | **Hecho** (`af882fa`) |
| 1 | La invitación no cuenta pasos que no existen | **Hecho** (`384b4e5`) — falta la captura |
| 2 | **El póster completo en la portada** (torneo, quién invita, fecha, formato, cupo, requisito) y sacarlo del paso 1 del asistente | Siguiente (**corregido**: no se elimina la portada, se la completa) |
| 3 | La lista de defectos medidos en el teléfono: el nombre repetido, el encabezado amontonado, la zona de abajo pisada y los chips cojos | Pendiente |
| 4 | Respuesta al toque al elegir equipo | Pendiente |
| 5 | El cierre con qué pasa después | Pendiente |

### Los defectos medidos, para no perderlos

Medidos en el teléfono sobre la pantalla real, después del arreglo del cartel:

1. **La mancha del escudo, con su causa medida** (14/10/2026). Lo primero que anoté fue *"el nombre va dos veces"*, y **era una mala lectura mía**: medido en el DOM, el usuario ve **"COPA CIRCUITO" una sola vez** (el `<h1>`), y las otras apariciones están en un `<script>` oculto y en un paso con `display:none`.

   **El defecto real, y su raíz exacta:** el escudo dibuja adentro **el nombre completo del torneo** (`lib/escudo-generado.ts:146-147`) con `font-size` de hasta **34 px** dentro de un `viewBox` de 512 que en el póster se renderiza a **39 px** de ancho. El texto se dibuja entonces a **2,6 px reales**: una **mancha oscura ilegible de 18×3 px** justo debajo del "CC", en el centro de la tarjeta. Y el `<title>` del mismo SVG (línea 128) hace que un lector de pantalla **anuncie el nombre dos veces seguidas**.

   **El arreglo, y por qué NO se hace en el generador a secas:** el nombre grande es legítimo donde el escudo se ve grande —el tablero de la transmisión lo usa así y ahí se lee—. Entonces no se borra: se le agrega al generador una opción para **omitir esa línea**, y el póster la usa. Aditivo: el tablero no cambia. Y el escudo del póster va `aria-hidden`, porque el `<h1>` de al lado ya dice el nombre.
2. **El encabezado está amontonado**: la píldora de estado se corta ("ON…" en vez de "ONLINE") y los badges se montan sobre el borde de los avatares.
3. **La zona de abajo está pisada**: "Volver" y "Quiero jugar" casi tocan la barra de navegación.
4. **Los chips quedaron cojos**: anchos muy desiguales y la segunda fila con un hueco libre a la derecha.
5. **La flecha del scroll se superpone sobre "Quiero jugar"** — es el indicador del navegador del teléfono, **no es nuestro**, y por eso no se toca.

**Una captura por pantalla, antes y después.** Nada se declara terminado sin mirarlo.

---

## Pendiente de decisión del dueño (y no es UX)

**¿Crear un equipo se cobra desde el alta?** Hoy el endpoint lo crea gratis y el cobro está en competir (`app/api/teams/route.ts:30-35`: *"AHORA: el equipo se crea gratis, y la linea se corre al lugar donde si importa"*). El dueño dijo *"ninguno gratis, todos Pro"*. Si esa es la regla, cambia el modelo de producto y **rompe el alta actual**: se hace aparte y con su propio plan, no de refilón dentro de un cambio de presentación.
