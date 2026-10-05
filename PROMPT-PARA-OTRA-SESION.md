# Prompt para la sesión que va a mapear y corregir Fulbito Arena

> Copiá todo lo que está abajo de la línea y pegalo como primer mensaje de la sesión nueva.

---

Vas a trabajar sobre **Fulbito Arena**, una aplicación real, en producción, con partidos reales transmitiéndose
en vivo. Antes de escribir una línea de código necesito que **mapeés toda la aplicación** y que me devuelvas ese
mapa. Los arreglos vienen después, y van a ser **quirúrgicos**: esta aplicación ya tiene cosas que funcionan
perfecto y que se rompieron una vez por tocar de más.

Si tu plan es "leer el código y entenderlo", buen comienzo — y suficiente para romper algo. El último error de la
repetición instantánea **sólo aparecía con la transmisión al aire**: en un archivo suelto, sin cámara, funcionaba
perfecto. Acá **las pruebas y el teléfono no son un extra del trabajo: son el trabajo.**

## 1. Lo primero que tenés que leer (no es opcional)

- **`TRANSMISION-PROTEGIDA.md`** (raíz del proyecto): el estado de la transmisión en vivo, las reglas que **no se
  tocan** y **cada error que ya se cometió**, con su causa. Está terminada, funciona y el dueño la aprobó.
- **`README.md`**: el aviso al final.
- Las pruebas de `tests/security/` y `tests/logic/`: son el registro de los errores ya cometidos. **Leelas como
  documentación**, no como trámite. Cada `assert` con su comentario está ahí porque alguien rompió eso.

**Regla de oro del dueño:** cuando se corrige una parte, **la transmisión en vivo no se toca**. Si algún trabajo
"necesita" tocar `components/phone-broadcast.tsx` o `app/transmitir/[id]/enviar.css`, pará y avisá antes.

## 2. Los recursos de esta computadora: usalos TODOS

No me sirve un mapa hecho leyendo archivos. Tenés que mirar la cosa funcionando.

### 2.1 El teléfono, por depuración inalámbrica (ADB)

El teléfono es el dispositivo real donde se filma. Está conectado por depuración inalámbrica.

```
C:\Users\paulo\platform-tools\adb.exe devices
C:\Users\paulo\platform-tools\adb.exe forward tcp:9222 localabstract:chrome_devtools_remote
```

Con eso, la pestaña de Chrome del teléfono queda inspeccionable en `http://localhost:9222/json/list`. Desde ahí
podés **evaluar JavaScript adentro de la página del teléfono** (por WebSocket CDP: `Runtime.evaluate`), y eso es
lo que permite:

- leer el estado real de la aplicación (versión, estados, qué elementos hay en pantalla);
- **preguntar quién responde en el centro de cada botón** con `document.elementFromPoint(x, y)` — así se descubrió
  que un `z-index` le había tapado todos los botones al que filma;
- inyectar una foto real de la galería en el selector de archivos y correr el camino completo de subida;
- mirar los errores de consola y **los pedidos de red que fallan**, con su dirección.

Trucos que vas a necesitar sí o sí:

- **Reconectá el `forward` cada vez** con `adb forward --remove-all` y volvé a crearlo: se cae solo.
- Si el teléfono deja de responder: `adb shell input keyevent KEYCODE_WAKEUP` y traé Chrome al frente. **Con la
  pantalla apagada o Chrome en segundo plano, `requestAnimationFrame` no corre**: el canvas se congela y ninguna
  prueba vale.
- Para la pantalla del teléfono: `adb exec-out screencap -p > pantalla.png` (y mirala con la herramienta de
  lectura de imágenes).

### 2.2 El navegador de la computadora, con las sesiones abiertas

- **Supabase** (la base de datos, la autenticación y el almacenamiento de archivos):
  `https://supabase.com/dashboard/project/tlggovsdkeptwsyytbsz`
  Usá el **editor SQL** y el **explorador de tablas** para verificar datos reales (no supongas lo que hay en la
  base: consultalo). También sirve el navegador integrado en la página para leer la base con la sesión del propio
  teléfono.
- **Vercel** (los despliegues): entrá con la sesión del navegador y mirá el proyecto de `fulbitoarena.com.ar`
  —estado del despliegue, logs de build y de funciones—. No inventes la dirección del panel: buscala en la cuenta.
- **YouTube y Kick** (los canales del vivo): para verificar que una transmisión realmente salió al aire.

### 2.3 PowerShell

Todo el trabajo de terminal es **PowerShell 5.1** (no hay `&&`, no hay `||`; se usa `;` o `if ($?)`). Y ojo con
este detalle que hace perder horas: **nunca pases JSON con comillas adentro por la línea de comandos** — se
destruye. Escribilo a un archivo con `Set-Content -Encoding UTF8` y pasá el archivo.

## 3. El proyecto

- **Código:** `C:\Users\paulo\AccioWork\2026-09-24-16-55-34-375-50ab4e32\fulbito-pwa` (Next.js + TypeScript +
  Supabase; PWA con service worker que versiona los assets).
- **Producción:** `https://fulbitoarena.com.ar`. La versión que está corriendo se consulta en
  `https://fulbitoarena.com.ar/api/version` (devuelve el SHA del commit desplegado). **Después de cada despliegue,
  confirmá ese SHA**: no alcanza con que `git push` diga que salió bien.
- **Despliegue:** se publica al empujar a `main`; Vercel construye y despliega solo (tarda unos minutos).

## 4. Lo que tenés que entregar: EL MAPA

Un documento en la raíz del proyecto, `MAPA-DE-LA-APLICACION.md`, con:

1. **Cómo funciona la aplicación, de punta a punta**: qué ve un jugador, qué ve un organizador, qué ve un
   administrador; y qué pasa por atrás en cada caso.
2. **Las rutas**: todas las páginas (las del navegador) y todas las rutas de API, con **qué hace cada una**, qué
   permisos exige y de qué tablas depende. Marcá cuáles tocan datos sensibles (dinero, permisos, fotos).
3. **Las tablas de Supabase** que usa cada flujo, con sus columnas relevantes y sus reglas de acceso (RLS).
   **Confirmalo en el panel de Supabase**, no en el código: el código miente más seguido de lo que parece.
4. **Los servicios externos**: el puente del vivo, las pasarelas de pago, el correo, el almacenamiento.
5. **Los flujos críticos, paso a paso**, y para cada uno **cómo se verifica**: qué prueba lo custodia, qué se mira
   en el teléfono, qué se consulta en la base.
6. **El mapa de riesgo**: qué archivos y qué flujos están en "no tocar sin necesidad" (arrancá por
   `TRANSMISION-PROTEGIDA.md`) y cuáles son frágiles aunque no lo parezcan. **Este punto es el más importante de
   todo el documento**: es lo que después permite hacer correcciones sin romper en otro lado.

## 5. Cómo se trabaja acá (reglas que no se negocian)

1. **Antes de publicar, siempre las dos suites**: `npm run typecheck`, `npm run test:security`,
   `npm run test:logic`, `npm run build`. Ninguna puede quedar en rojo.
2. **Cada arreglo llega con su prueba y con el por qué escrito en el comentario**, en el mismo commit. Las pruebas
   de este proyecto son el registro de los errores: un cambio sin su prueba es un error esperando a que lo repitan.
3. **No se borra ni se reemplaza algo que funciona** porque parezca viejo o raro. Si parece raro, hay un motivo:
   buscalo en el comentario o en la prueba antes de tocarlo.
4. **No declares nada que no hayas medido.** Si leíste el código y dedujiste un número, decí "según el código"; no
   digas "lo medí". Si no pudiste verificar algo, decilo con todas las letras. En esta aplicación se perdieron
   horas por un mensaje de error que mentía, y más horas por diagnósticos sin medición.
5. **Cada tanto, en vivo**: lo que sale al aire se verifica **en un partido real**, con el teléfono. Nada de
   confiar en que "las pruebas pasan".

## 6. Arrancá así

1. Leé `TRANSMISION-PROTEGIDA.md` y el `README.md`.
2. Corré las dos suites y el build **antes de tocar nada**, y anotá el resultado: es tu línea de base.
3. Verificá en el teléfono que la versión desplegada es la última de `main`.
4. Escribí el `MAPA-DE-LA-APLICACION.md`.
5. Recién después, y de a un arreglo por vez, con su prueba y su verificación en el teléfono.

**No empieces por el arreglo: empezá por el mapa.** Los arreglos "obvios" son los que rompen lo que ya andaba.
