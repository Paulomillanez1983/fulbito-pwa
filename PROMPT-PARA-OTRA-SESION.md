# Prompt para la sesión que va a recorrer y documentar TODA la aplicación

> **Las reglas permanentes de trabajo no están acá: están en [`AGENTS.md`](AGENTS.md).** Este archivo es
> el pedido que originó la investigación del 14/10/2026 —cuyo resultado vive en `docs/`—, no el contrato
> que rige el día a día. Se conserva porque explica **por qué** existe cada documento.

> Copiá todo lo que está abajo de la línea y pegalo como primer mensaje de la sesión nueva.

---

Vas a trabajar sobre **Fulbito Arena**: una aplicación real, en producción, con partidos transmitiéndose en vivo
todos los días. Tu primer trabajo **no es corregir nada**. Es **recorrer la aplicación entera, de punta a punta,
con el teléfono en la mano**, y devolverme un documento que explique **hasta el último detalle** cómo funciona.
Después, y sólo después, haremos correcciones: de a una, quirúrgicas, y sin romper en otro lado.

Ya nos pasó: arreglamos una cosa y rompimos otra. No vuelve a pasar.

## 0. Antes de escribir una línea

1. Leé **`TRANSMISION-PROTEGIDA.md`** (raíz del proyecto) y el aviso al final del **`README.md`**. Ahí está lo
   que ya funciona, las reglas que no se tocan y **cada error que ya se cometió**, con su causa.
2. Leé las pruebas de `tests/security/` y `tests/logic/` **como documentación**: cada `assert` con su comentario
   está ahí porque alguien rompió eso.
3. Corré `npm run typecheck`, `npm run test:security`, `npm run test:logic`, `npm run build` **antes de tocar
   nada** y anotá el resultado: es tu línea de base.
4. Confirmá qué versión está en producción: `https://fulbitoarena.com.ar/api/version` (devuelve el SHA).

## 1. Recorré la aplicación ENTERA. No una parte: toda.

Andá **ruta por ruta, con el teléfono en la mano**, y ejecutá cada flujo como lo haría un usuario de verdad.
**Mirar el código no alcanza**: entrá a la pantalla y hacelo. Para cada pantalla quiero saber: qué se ve, qué se
puede hacer, qué permisos hacen falta, qué pasa por atrás, y **qué se rompe si se toca**.

Recorré, como mínimo, todo esto — y si algo no existe o se llama distinto, **anotalo: también es un hallazgo**:

- **Entrada y arena**: inicio, navegación, sesión, roles (jugador, organizador, profesor, administrador).
- **Torneos**: crear, inscribir equipos, sorteo, fixture, partidos, tabla, eliminatorias, final, sanciones.
- **Amistosos**: crear, invitar rivales, aceptar, jugar, resultado.
- **Equipos y planteles**: alta de jugadores, número, posición, escudo, colores.
- **Perfiles de jugadores**: ficha, edición, foto (subida y recorte), límite de cambios.
- **Invitaciones entre jugadores y notificaciones en tiempo real** — el dueño quiere arreglar esto: es la parte
  que más le interesa que entiendas.
- **Profesores y academia**.
- **Pagos y suscripciones**: planes, MercadoPago, activación manual, aprobaciones, comprobantes.
- **El vivo**: ficha del partido con el vivo, pantalla que transmite, gráficos que salen al canal, repetición
  instantánea, overlay para OBS, acreditación de la cancha. **Esto no se toca: sólo se entiende y se documenta.**
- **Administración** (el botón ADM): qué puede hacer y qué no.
- **PWA**: instalación, actualización, versión, comportamiento sin conexión.

## 2. Con el teléfono y con la base. No con la imaginación.

### 2.1 El teléfono, por depuración inalámbrica

```
C:\Users\paulo\platform-tools\adb.exe devices
C:\Users\paulo\platform-tools\adb.exe forward tcp:9222 localabstract:chrome_devtools_remote
```

La pestaña de Chrome del teléfono queda inspeccionable en `http://localhost:9222/json/list`, y desde ahí podés
**evaluar JavaScript adentro de la página real** (CDP: `Runtime.evaluate`). Con eso:

- recorrés **la aplicación de verdad**, con los datos y la sesión de verdad;
- leés el estado real (versión, estados, qué hay en pantalla);
- **preguntás quién responde en el centro de cada botón** con `document.elementFromPoint(x, y)` — así se descubrió
  que un `z-index` le había tapado todos los botones al que filma;
- mirás los errores de consola y **los pedidos de red que fallan**, con su dirección.

Trucos que vas a necesitar sí o sí:

- **Rehacé el `forward` cada vez** (`adb forward --remove-all` y de nuevo): se cae solo.
- Si el teléfono no responde: `adb shell input keyevent KEYCODE_WAKEUP` y traé Chrome al frente. **Con la pantalla
  apagada o Chrome en segundo plano, `requestAnimationFrame` no corre** y ninguna prueba vale.
- Para ver la pantalla: `adb exec-out screencap -p > pantalla.png` (funciona; probado).

### 2.2 El navegador de la computadora, con las sesiones abiertas

- **Supabase** (base de datos, autenticación y archivos): `https://supabase.com/dashboard/project/tlggovsdkeptwsyytbsz`
  Usá el **editor SQL** y el **explorador de tablas** para confirmar los datos reales: qué tablas hay, qué
  columnas, qué reglas de acceso. **No supongas lo que hay en la base: consultalo.**
- **Vercel** (despliegues): entrá con la sesión del navegador y mirá el proyecto de `fulbitoarena.com.ar`
  —estado, logs de build y de funciones—. No inventes la dirección: buscala en la cuenta.
- **YouTube y Kick**: los canales del vivo.

### 2.3 PowerShell

Es **PowerShell 5.1**: no hay `&&` ni `||` (se usa `;`). Y este detalle hace perder horas: **nunca pases JSON con
comillas adentro por la línea de comandos** — se destruye. Escribilo a un archivo con `Set-Content -Encoding UTF8`
y pasá el archivo.

## 3. Lo que tenés que entregar: `MAPA-DE-LA-APLICACION.md`

1. **Cómo funciona, contado simple.** Una sección que el dueño entienda sin saber programar: qué hace la
   aplicación, para quién, y qué pasa en cada caso.
2. **Las rutas**: todas las páginas y todas las rutas de API, con qué hace cada una, qué permisos exige, de qué
   tablas depende y **qué se rompe si se toca**. Marcá las sensibles: dinero, permisos, fotos, el vivo.
3. **Las tablas de Supabase**: columnas y **reglas de acceso confirmadas en el panel** (no en el código).
4. **El almacenamiento** y los **servicios externos** (el puente del vivo, los pagos, el correo).
5. **Los flujos críticos, paso a paso**, cada uno con **cómo se verifica**: qué prueba lo custodia, qué se mira en
   el teléfono, qué se consulta en la base.
6. **El mapa de riesgo**: qué no se toca sin necesidad (empezá por `TRANSMISION-PROTEGIDA.md`) y qué es frágil
   aunque no lo parezca. **Es la parte más importante del documento**: es lo que permite corregir sin romper.
7. **Lo que NO pudiste verificar** y por qué. Escrito con todas las letras.

## 4. Las reglas que no se negocian

1. **La transmisión en vivo no se toca.** Si algún trabajo "necesita" tocar `components/phone-broadcast.tsx` o
   `app/transmitir/[id]/enviar.css`, pará y avisá antes.
2. **Las suites, siempre, antes de publicar**: typecheck, seguridad, lógica y build. Ninguna en rojo.
3. **Cada arreglo llega con su prueba y con el por qué escrito**, en el mismo commit.
4. **No se borra ni se reemplaza algo que funciona** porque parezca viejo o raro. Si parece raro, hay un motivo:
   buscalo en el comentario o en la prueba.
5. **No escribas datos reales sin avisar.** Podés recorrer y mirar todo; si para probar algo hay que crear,
   modificar o borrar, **avisá primero** y hacelo sobre datos de prueba.
6. **No declares nada que no hayas medido.** Si lo dedujiste del código, decí "según el código"; no digas "lo
   medí". En esta aplicación se perdieron horas por un mensaje de error que mentía y por diagnósticos sin
   medición.
7. **Lo que sale al aire se verifica en un partido real**, no sólo con las pruebas.

## 5. El orden de trabajo

1. Leer `TRANSMISION-PROTEGIDA.md` y el `README.md`.
2. Correr las suites y anotar la línea de base.
3. Confirmar la versión desplegada.
4. **Recorrer toda la aplicación con el teléfono** (sección 1).
5. Escribir `MAPA-DE-LA-APLICACION.md` (sección 3) y **contarlo simple** (sección 3.1).
6. Recién ahí, un arreglo por vez, con su prueba y su verificación en el teléfono.

**No empieces por el arreglo: empezá por el mapa.** Los arreglos "obvios" son los que rompen lo que ya andaba.
