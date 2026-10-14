# Rotación de la clave del puente — PASO 2 de 3

**Proyecto:** `fulbito-pwa` (Vercel)
**Fecha:** 2026-10-14 (hora local, America/Buenos_Aires)
**Alcance:** poner las credenciales nuevas en Vercel y redesplegar. No se tocó nada en el puente.

> Nota de seguridad: por regla explícita, en este documento **no figura el valor de ninguna clave**, ni completo ni parcial. Sólo se informan longitudes en caracteres y entornos.

---

## 1. Variables de entorno modificadas

Se modificaron **únicamente** `PUENTE_USUARIO` y `PUENTE_CLAVE`. Ninguna otra variable fue agregada, borrada ni editada.

| Variable | Entornos (según el panel) | Largo ANTES | Largo DESPUÉS | Resultado |
|---|---|---|---|---|
| `PUENTE_USUARIO` | All Environments (incluye Production) | 7 caracteres | 8 caracteres | Guardado OK — "Updated Environment Variable successfully" (Updated: just now) |
| `PUENTE_CLAVE` | All Environments (incluye Production) | 24 caracteres | 32 caracteres | Guardado OK — "Updated Environment Variable successfully" (Updated: just now) |

Detalles:

- Ambas variables son de tipo **Secret** (write-only): el panel no permite revelar el valor guardado. Al abrir el editor, el campo "Value" aparece vacío y el tipo "Secret" está fijo (la opción "Config" figura deshabilitada con la leyenda "Saved secrets are write-only, so this variable can't be changed to Config").
- **Entornos:** las dos filas muestran la etiqueta **"All Environments"**, por lo que Production queda incluida. No se cambió el selector de entornos (se dejó como estaba).
- **`PUENTE_USUARIO`** quedó con el usuario nuevo (`fulbito2`, 8 caracteres). Se verificó el contenido tipeado en el campo antes de guardar.
- **`PUENTE_CLAVE`** quedó con la clave nueva del puente. La clave se cargó en el campo **desde el portapapeles** (se copió al clipboard por SSH desde el puente, sin pasar por ningún archivo ni por ninguna salida de texto) y se verificó **sólo la longitud: 32 caracteres**, antes de guardar.
- Origen del valor nuevo: `/root/puente-clave-nueva.txt` en el puente (`150.230.90.236`), leído con `sudo` vía SSH y confirmado en 32 caracteres.
- Origen del largo "antes" de `PUENTE_CLAVE`: **no** proviene del panel de Vercel (los secretos no se pueden releer), sino de leer **sólo longitudes** en `/etc/puente-credenciales.conf` del puente con `awk` (se imprimieron nombres y largos, nunca valores). Resultado de esa lectura: `PUENTE_USUARIO 7` y `PUENTE_CLAVE 24`.
- Los avisos de Vercel ("A new deployment is needed for changes to take effect") se aceptaron/descartaron; el redespliegue se hizo a mano desde la lista de Deployments (no con el botón "Redeploy" del aviso).

---

## 2. Deployment nuevo

| Campo | Valor |
|---|---|
| ID del deployment | **9eoeU1LBG** |
| Commit | **7438038** (rama `main`) — "Se le sacan a anon los sobre-permisos, el e2e baja de 7 fallas a 3, y el ejemplo de entorno dice la verdad" |
| Tipo de creación | Redeploy del deployment de producción más reciente (commit 7438038) |
| Entorno | **Production** |
| Estado final | **Ready** |
| Duración del build | 2m 05s |
| Hora del redeploy (disparo) | **2026-10-14 12:20** (hora local) |
| Estado observado Ready | **2026-10-14 12:23** (hora local) |
| URL del deployment | `fulbito-h417nc1qy-paulomillanez1983s-projects.vercel.app` |
| Dominios asignados | `fulbitoarena.com.ar` (+2) y `fulbito-pwa-git-main-paulomillanez1983s-projects.vercel.app` |
| Marca | "Latest" |

El commit no cambió (era lo esperado: el redeploy no cambia el commit).

---

## 3. Cuerpo crudo de `/api/version`

URL: `https://fulbitoarena.com.ar/api/version`

```
{"version":"7438038"}
```

Coincide con el esperado (`{"version":"7438038"}`).

---

## 4. No pude verificar

- **El valor de las variables no se puede releer.** Al ser de tipo *Secret* (write-only), Vercel no expone el valor guardado ni permite revelarlo. La comprobación de `PUENTE_CLAVE` se hizo **sólo por longitud (32 caracteres) en el campo, antes de guardar**; no hay verificación posterior del contenido desde el panel.
- **No se releyó el largo "después" desde el panel**: por lo mismo (el campo aparece vacío en el editor de un secreto ya guardado). El "después" de `PUENTE_USUARIO` (8) y de `PUENTE_CLAVE` (32) corresponde a lo tipeado/pegado y confirmado en el formulario inmediatamente antes de guardar.
- **Desglose exacto de entornos:** el panel muestra la etiqueta "All Environments" para ambas variables; no expandí el selector para listar individualmente Production / Preview / Development. Se asume que "All Environments" los incluye a los tres, con Production incluida.
- **Hora exacta de creación del deployment:** la interfaz muestra tiempos relativos ("3m ago"). La hora 12:20 corresponde al reloj local en el momento de disparar el redeploy (12:20:05), no a una marca de tiempo exacta leída de Vercel.
- **No se verificó funcionalmente** que la app ya esté autenticando contra el puente con el usuario nuevo (prueba de tráfico/transmisión). Eso queda fuera del paso 2.
- **No se tocó ni se verificó el estado del puente** (sigue con los dos usuarios válidos); eso es el paso 3.
