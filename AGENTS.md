# Cómo se trabaja en Fulbito Arena

> **Esto no es un README. Es el contrato.**
>
> Lo lee **cualquier** sesión —persona o agente— **antes** de abrir un archivo, consultar una tabla o
> cambiar una pantalla. Si vas a hacer algo en este proyecto, el primer paso es este archivo.
> No hay excepciones y no hay atajos: los atajos son exactamente lo que ya rompió cosas que andaban.

Última actualización: 14/10/2026.

---

## 1. La regla que ordena todo: PRIMERO EL BACKEND, DESPUÉS EL FRONTEND

**Ninguna pantalla se construye —y mucho menos se declara terminada— sobre un contrato de backend que
no se verificó antes.**

El orden, siempre:

1. **Qué hay.** Tablas, columnas, constraints, funciones/RPC, triggers y RLS, medidos en la base **viva**.
2. **Qué se puede hacer.** Rutas de API y route handlers: quién puede llamarlos, con qué sesión, con qué permisos.
3. **Qué se ve.** Recién ahora: componentes, estados, textos, CSS.

### Por qué, con los casos de esta aplicación

No es una preferencia de estilo. Son tres cosas que ya pasaron acá:

- **La transmisión andaba en Amistosos y no en Torneos.** El frontend era el mismo. La diferencia estaba
  en `live_stream_permissions`: estaba escrita como **techo** (recortaba los permisos base) en vez de
  **piso** (los ampliaba). Ninguna cantidad de trabajo en la pantalla lo iba a arreglar.
- **La navegación de administración se veía sin sesión.** El layout y la página comprobaban el acceso con
  dos reglas distintas. El defecto estaba en el backend de la comprobación, no en el dibujo.
- **`anon` tenía sobre-permisos.** Se descubrió midiendo la base viva, no leyendo el código.

En los tres casos el síntoma se veía en la pantalla y la causa estaba en otro lado. Trabajar la pantalla
primero cuesta el doble: se arregla lo que se ve y el problema sigue ahí.

### Las dos excepciones (y son las únicas)

1. **Cambio puramente visual o de texto, sin datos nuevos ni permisos nuevos.** Un color, un espaciado, una
   palabra. No hay contrato que verificar porque no se toca ninguno. Igual se corren las suites.
2. **Bocetos y exploración de diseño que no se publican.** Se puede dibujar antes para entender qué hace
   falta. Pero un boceto **no es** una pantalla: si el diseño descubre que hace falta un dato o un permiso
   que no existe, eso se anota y **se hace primero en el backend**. Recién después se cablea la interfaz.

Lo que **no** es una excepción: "el backend ya debe estar, seguro". Eso es una suposición, y las
suposiciones son lo que este archivo existe para sacar.

---

## 2. El orden de trabajo, en concreto

1. **Leer este archivo.** (Estás acá.)
2. **Leer el mapa:** `docs/INDICE.md` dice dónde está cada cosa y cuánto pesa. Regeneralo con
   `npm run mapa` si el código cambió.
3. **Leer la zona protegida si vas a acercarte a ella:** `TRANSMISION-PROTEGIDA.md`.
4. **Medir la línea de base**, antes de tocar nada:
   ```
   npm run typecheck
   npm run test:security
   npm run test:logic
   ```
   Y confirmar qué versión está en producción: `https://fulbitoarena.com.ar/api/version`.
5. **Investigar el backend de lo que vas a tocar** (§4). Con evidencia, no con deducciones.
6. **Recién ahora, el frontend.**
7. **Verificar** (§7) y **publicar** (§8).

---

## 3. El mapa: qué leer según lo que vayas a tocar

**La documentación vive en `docs/`, dentro del repo, versionada con el código.** Si un dato está mal, se
corrige **acá** — en el mismo lugar donde está el error—, no en un workspace aparte. Una copia paralela se
pudre y empieza a mentir.

| Si vas a tocar… | Leé |
|---|---|
| Cualquier archivo y no sabés dónde está | `docs/INDICE.md` (generado, `npm run mapa`) |
| Tablas, columnas, RLS, RPC, triggers | `docs/BASE-DE-DATOS.md` |
| Rutas, páginas, API, permisos | `docs/RUTAS-Y-APIS.md` |
| Un flujo de punta a punta | `docs/FLUJOS.md` |
| Pantallas y componentes | `docs/PANTALLAS.md` |
| Una regla de negocio | `docs/REGLAS-DE-NEGOCIO.md` |
| Qué quedó sin verificar | `docs/HUECOS.md` |
| Qué se midió contra la base viva y qué no | `docs/DRIFT.md` |
| Cómo se midió todo esto | `docs/AUDITORIA-DOCUMENTOS.md` |
| El teléfono y la depuración inalámbrica | `docs/TELEFONO.md` |
| El puente del vivo (Oracle + MediaMTX) | `docs/entorno/PUENTE-POR-PARTIDO.md` |
| Rotar la clave del puente | `docs/entorno/ROTACION-PASO2.md` |
| YouTube / Kick | `docs/entorno/KICK-STATUS.md` |
| El panel de administración | `docs/entorno/ADMIN-LOGUEADO.md` |
| Por qué el build falla dentro de `.next` | `docs/entorno/CACHE-DE-NEXT.md` |
| La transmisión en vivo | `TRANSMISION-PROTEGIDA.md` (**no se toca sin leer esto**) |
| Cómo se reparte el código y los topes de peso | `TOPE-DE-PESO.md` |
| El pedido original de la investigación | `PROMPT-PARA-OTRA-SESION.md` |

**Las pruebas son documentación.** Cada `assert` de `tests/security/` y `tests/logic/` está ahí porque
alguien rompió eso. Leerlas antes de cambiar algo es más rápido que descubrirlo rompiéndolo.

### Sobre la confiabilidad de `docs/`

Son la investigación del 14/10/2026. `docs/DRIFT.md` es la autoridad sobre **qué se verificó contra la
base viva** y qué se dedujo del código. Antes de apoyar un cambio en un dato de `docs/`, mirá si ese dato
figura como medido o como deducido. Si no está claro: **medilo de nuevo**. Es más barato que equivocarse.

---

## 4. Cómo se investiga (con evidencia, nunca con imaginación)

- **La base viva:** editor SQL de Supabase, proyecto **`tlggovsdkeptwsyytbsz`**
  (`https://supabase.com/dashboard/project/tlggovsdkeptwsyytbsz`). **No supongas lo que hay en la base:
  consultalo.** Las migraciones dicen la intención; la base dice la verdad. Cuando no coinciden, manda la base.
- **Producción:** `https://fulbitoarena.com.ar/api/version` devuelve el SHA desplegado. Nada se declara
  publicado sin ese número.
- **El teléfono:** por depuración inalámbrica, con `adb` (el detalle está en `docs/TELEFONO.md`). Mirar el
  código no alcanza para una pantalla: hay que entrar y usarla.
- **La computadora:** Chrome con las sesiones abiertas para Supabase y Vercel.

**Reglas de evidencia:**

1. **No declares nada que no hayas medido.** Si lo dedujiste del código, decí "según el código". Nunca
   conviertas una deducción en una medición.
2. **Nunca inventes un número, una ruta ni una dirección.** Si falta, se mide o se dice que falta.
3. **Distingue "no hay" de "no lo pude ver".** Son dos cosas distintas y la segunda se escribe con todas
   las letras.
4. **Un arreglo no está hecho hasta que hay una medición que lo muestre funcionando.** Si no lo podés
   medir, decilo.

---

## 5. Backend y frontend, en concreto

**Backend** (va primero):

- Tablas, columnas, constraints, índices y enums.
- **RLS y políticas**: quién puede leer y escribir cada cosa, con `anon` y con `authenticated`.
- Funciones, RPC y triggers.
- Rutas de API y route handlers: qué exigen, qué devuelven, si usan `service_role`.
- Migraciones (`supabase/migrations/`) **y** la comparación contra la base viva.

**Frontend** (va después):

- Componentes, pantallas, estados, textos, CSS.
- Los datos que muestra **salen** del backend ya verificado. Si la pantalla necesita algo que el backend
  no da, eso es un trabajo de backend, no un `select` más ancho en el navegador.

**El puente entre los dos** es donde se rompe todo. Un cambio de backend que altera lo que devuelve una
ruta es un cambio de contrato: hay que revisar quién la consume antes de tocarla.

---

## 6. Las reglas que no se negocian

1. **La transmisión en vivo no se toca sin leer `TRANSMISION-PROTEGIDA.md`.** Si algo "necesita" tocar
   `components/phone-broadcast.tsx` o `app/transmitir/[id]/enviar.css`, **pará y avisá antes**.
2. **No se borra ni se reemplaza algo que funciona** porque parezca viejo o raro. Si parece raro, hay un
   motivo: está en el comentario o en la prueba. Buscalo.
3. **Cada arreglo llega con su prueba y con el por qué escrito**, en el mismo commit.
4. **Archivo aparte siempre.** Toda pieza nueva entra en su propio archivo y se exporta a la pantalla;
   `arena-experience.tsx` no puede pasar de 270.000 bytes. Ver `TOPE-DE-PESO.md`.
5. **Nada de datos reales sin avisar.** Se puede mirar todo. Si para probar hay que crear, modificar o
   **borrar**, se avisa primero. Los datos de prueba se marcan como de prueba.
6. **Las suites se corren antes de publicar.** Ninguna en rojo.
7. **Lo que sale al aire se verifica en un partido real**, no sólo con las pruebas.
8. **El $0 es NUESTRO, no del usuario** (14/10/2026). La factura de infraestructura —Supabase, Vercel,
   Cloudflare, Oracle, GitHub— tiene que ser cero. **El usuario paga lo suyo**: Equipo Pro, cuotas de
   inscripción. Eso es el modelo de negocio, no un desperdicio a eliminar.
   De ahí salen dos reglas duras:
   - **Ninguna optimización puede bajarle la experiencia al usuario para ahorrarnos plata.** Si una idea
     ahorra dólares nuestros recortando algo que el usuario ve, se descarta.
   - **Nada de la infraestructura gratis puede convertirse en un beneficio gratis para el usuario.** Lo que
     hay que abaratar es nuestro costo, no regalar lo que se cobra.
   Y el corolario: como nuestro almacenamiento y nuestro egress son gratis (R2: 10 GB con salida $0), **no
   hay ningún motivo para recortar lo que el usuario sube.** Se guarda el original completo y se muestra
   una versión liviana, en ese orden.

   Ver `AUDITORIA-COSTOS-GRATIS.md` para los límites reales de cada plan y qué queda sin usar.

---

## 7. Cómo se verifica

```
npm run typecheck     # tipos
npm run test:files    # ninguna prueba declarada sin correr, ninguna huérfana
npm run test:security # invariantes: permisos, RLS, transmisión, auth
npm run test:logic    # reglas puras: tablas, sorteos, estados
npm run test:e2e      # Playwright, mobile + desktop
npm run build         # el build de verdad
npm run qa:check      # todo lo anterior en orden
npm run mapa          # regenera docs/INDICE.md después de mover archivos
```

Una pantalla se mira **en el teléfono**, no sólo en las pruebas.

---

## 8. Cómo se publica

1. Las suites en verde (§7).
2. `git push origin main`. Vercel despliega solo.
3. **Verificar que producción quedó en el commit nuevo:**
   `https://fulbitoarena.com.ar/api/version` y comparar contra `git rev-parse --short HEAD`.
4. Si el archivo de progreso o los índices generados quedaron modificados, restaurarlos antes de seguir:
   `git restore tsconfig.tsbuildinfo next-env.d.ts` (se dan vuelta solos entre `dev` y `build`).

---

## 9. Lo que hay que saber de este entorno

- **PowerShell 5.1**: no hay `&&` ni `||` (se usa `;`). Y esto hace perder horas: **nunca pases JSON con
  comillas adentro por la línea de comandos** — se destruye. Escribilo a un archivo con
  `Set-Content -Encoding UTF8` y pasá el archivo.
- **Un solo `next dev` por vez.** Dos servidores dev sobre el mismo `.next` corrompen los tipos generados y
  después el build falla con un error de sintaxis que no tiene nada que ver con el código. Ver
  `docs/entorno/CACHE-DE-NEXT.md`. Si el build falla dentro de `.next`, se tira la caché y se reconstruye.
- **El proyecto es grande** (más de 6 MB de código). No se lee entero: se busca y se lee por bloques, con
  `docs/INDICE.md` como mapa.
- **NUNCA edites un archivo y lo commitees en el mismo mensaje.** Las llamadas de un mismo mensaje corren
  **en paralelo**, así que el `git add` puede ejecutarse **antes** de que la edición se escriba: sale un
  commit **sin el cambio** o, peor, **un arreglo sin su prueba** —que es contra la regla 3 de arriba— y con
  un mensaje que afirma un resultado que no ocurrió. Pasó el 14/10/2026 con `bf511bc`. El orden correcto es
  siempre: **editar → (esperar el resultado) → correr las suites → commitear**.

---

## El resumen, si sólo vas a leer una línea

**Primero se mide y se entiende el backend; después se toca el frontend. Y nada se declara hecho sin una
medición que lo respalde.**
