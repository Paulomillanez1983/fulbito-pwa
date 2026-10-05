# La transmisión en vivo: estado y reglas

> **ESTÁ TERMINADA Y FUNCIONA.** Verificada con un partido real el 04/10/2026, en el teléfono del canal.
> Este archivo existe para que nadie —ni una persona ni otra sesión de trabajo— la rompa sin saber lo que
> tiene adentro. **Todo lo de acá abajo es un error que ya se cometió una vez.**

## Qué hace hoy

- **Filmación desde el teléfono.** Cámara 1280x720 a 30 cuadros → canvas 1280x720 (ahí se dibujan el cartel, el
  reloj, la publicidad, la tarjeta del gol) → WebRTC (WHIP) al puente → reenvío al canal (YouTube/Kick). **Sin
  claves ni direcciones a la vista.**
- **El que filma ve la cámara limpia**, nunca el canvas: tiene que poder seguir filmando aunque esté saliendo una
  repetición.
- **Repetición instantánea, disparada por el gol** (nadie toca nada más): 9 segundos antes del toque y 4 después,
  pasados a 0,75×. Entra y sale con el logotipo chocando contra el lente —cortina transparente, 1,4 segundos cada
  una— y el cambio de imagen pasa escondido debajo de la cortina.
- **La repetición graba la cámara limpia, no el canvas.** Por eso no repite la tarjeta del goleador ni la
  publicidad, y el marcador y el reloj siguen dibujándose **en vivo por encima** de la repetición.
- **La tarjeta del gol** va en el margen izquierdo, en reposo sobre la franja de abajo, con el club **una sola
  vez** (en la barra de color y en el escudo).
- **Los vivos viejos se cierran al cortar**, y un partido no se ocupa el canal a sí mismo.

## Las reglas que NO se tocan

| Regla | Por qué (el error que ya pasó) |
|---|---|
| **El mando del operador es la capa de arriba. Nada de `z-index` en `.enviar__camara`.** | Se le puso `z-index: 1` y el video le tapó **todos los botones**: el camarista se quedó sin poder marcar goles. |
| **La cámara va adelante del canvas; el mando, adelante de todo.** | El orden del HTML ya lo garantiza. Agregar una capa lo rompe. |
| **La repetición se pasa tramo por tramo. Nunca pegada con `MediaSource`.** | Al aire, `MediaSource` soltaba el pegote (`InvalidStateError: This SourceBuffer has been removed from the parent media source`) y la repetición no llegaba a armarse. Suelto, sin transmisión, andaba: fallaba **sólo** al aire. |
| **Cada tramo es un archivo COMPLETO.** | Un archivo armado con pedazos pegados sale **sin duración y sin índices**, y el navegador no lo reproduce. |
| **El cierre de la repetición es de 4 segundos.** | Con 2, el gol queda pegado al final y se corta justo —y la cámara lenta no se puede estirar al aire: el margen tiene que estar en el material—. Con 6, repite el festejo que se acaba de ver en vivo. |
| **Cada gol tiene su repetición: los goles que esperan son una COLA, no una casilla.** | Era una sola casilla (`golPendienteRef`) y cada gol la pisaba sin preguntar: con dos goles seguidos, el primero se quedaba sin su repetición. Y **no se notaba**, porque la repetición del segundo mira 9 segundos hacia atrás y muchas veces muestra los dos goles juntos, así que parecía que había salido todo. Por eso: `golesPendientesRef` es una cola, y el cierre se acota a `gol + 4` para que la espera no se sume al final del material. |
| **El grabador lleva la calidad dicha a mano** (`videoBitsPerSecond: repeticionBits`). | Sin eso elige una bajísima para 720p y la repetición sale pixelada. |
| **Los tramos son de 5 segundos.** | Los empalmes se ven. Con tramos de 2,5 s, una repetición de 15 s tenía **seis parpadeos**. |
| **La cortina es transparente: el fondo lo pone la marca.** | Pintar un rectángulo oscuro es una pantalla negra con un logo encima. El canal pidió: "que se vea solamente el logo, como que choca contra el lente". |
| **La grabación no puede depender de que la pantalla esté visible.** | `requestAnimationFrame` se detiene con la página en segundo plano: el canvas se congela y **eso llega al canal**. |

## Antes de tocar esto

1. Correr **`npm run test:security`** y **`npm run test:logic`**. Los guardianes de esta parte viven en
   `tests/security/kick-live.test.mjs`, `tests/security/live-overlay-graphics.test.mjs` y
   `tests/security/puente-y-bitrate.test.mjs`.
2. Si cambiás algo de la transmisión, **actualizá la prueba que lo custodia y explicá el por qué en el
   comentario**, en el mismo commit. Las pruebas de este proyecto son el registro de los errores ya cometidos:
   un cambio sin su prueba es un error esperando a que lo repitan.
3. **No toques la pantalla del operador para cambiar los gráficos del canal.** Son dos cosas distintas a
   propósito: el canvas es lo que se ve en el canal; la cámara es lo que ve el que filma. Los gráficos se cambian
   en las funciones de dibujo, no en el reparto de capas.
4. **Todo cambio de esta parte se verifica en un partido real**, no sólo con las pruebas. La repetición fallaba
   únicamente al aire.
