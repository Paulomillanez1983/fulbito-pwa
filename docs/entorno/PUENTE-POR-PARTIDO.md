# PUENTE_POR_PARTIDO — interruptor + redeploy

- Proyecto: `fulbito-pwa` (owner: `paulomillanez1983s-projects`)
- Fecha/hora de ejecución: **2026-10-14 ~11:28 (-03:00, America/Buenos_Aires)**
- Alcance respetado: sólo se agregó esa variable y se hizo un redeploy. No se tocó código, ni commits, ni el dominio, ni ninguna otra variable de entorno.

---

## 1. Variable de entorno `PUENTE_POR_PARTIDO`

### Antes
- **¿Existía? NO.**
- Búsqueda en Settings → Environment Variables por `PUENTE_POR_PARTIDO` → la UI mostró textualmente:
  > `No Results Found — Your search for "PUENTE_POR_PARTIDO" did not return any results.`
- Valor previo: no aplica (no existía).
- Entornos previos: no aplica.
- No existía ningún duplicado, así que **no se duplicó nada**.

### Después
- Se creó una variable nueva:
  - **Name:** `PUENTE_POR_PARTIDO`
  - **Value:** `1` — verificado abriendo la variable en edición: el campo *Value* mostraba `1`.
  - **Type:** `Config` (valor no sensible → queda legible)
  - **Entornos: sólo `Production`** — verificado en el selector desplegado: `Production ✓` (marcado), `Preview ✗`, `Development ✗`.
- Al guardar, Vercel mostró textualmente:
  > `Added Environment Variable successfully. A new deployment is needed for changes to take effect.`
- La variable quedó listada como: `Config environment variable` · `PUENTE_POR_PARTIDO` · `Production` · `Added just now`.

### Observación sobre el "Type" (no estaba especificado en el pedido)
La UI actual obliga a elegir un **Type**:
- *Secret* — no se puede volver a leer después de guardar (passwords, API keys, tokens).
- *Config* — legible después de guardar (valores no sensibles).

El pedido no especificaba el Type y el valor `1` no es sensible, así que **elegí `Config`** para que el valor quede verificable. Si preferís `Secret`, se cambia desde el menú `...` de la variable → *Edit*.

> Ninguna otra variable fue tocada: no se editó, no se borró ni se agregó otra.

---

## 2. Redeploy

- Deployment de origen: **Production, Ready, commit `afae451`, rama `main`** (fila más reciente antes del redeploy).
  - ID de origen: `H6Urz5ASkCqNCuXTY9pXhu8GFu5Y`
- Acción: menú de tres puntos (`...`) de esa fila → **Redeploy**.
  - En el diálogo: Environment = `Production`; el checkbox **"Use existing Build Cache" quedó SIN marcar** (valor por defecto, no lo toqué).
- **Deployment nuevo:**
  - **ID:** `6eEoWovgWLiz2c6xkUo7KXrGXuzU`
  - **URL:** https://vercel.com/paulomillanez1983s-projects/fulbito-pwa/6eEoWovgWLiz2c6xkUo7KXrGXuzU
  - **Commit:** `afae451` (el redeploy NO cambia el commit)
  - Etiqueta en la lista: `Redeploy of H6Urz5ASk`
  - Entorno: `Production`
  - Estado inicial: `Initializing` → **Estado final: `Ready`**
  - Duración de build: `2m 8s`
  - Hora en que se lo vio `Ready`: **2026-10-14 ~11:28 (-03:00)** (la lista lo mostraba como "3m ago")

---

## 3. Producción responde

- URL: `https://fulbitoarena.com.ar/api/version`
- `Content-Type: application/json`
- **Cuerpo crudo:**

```
{"version":"afae451"}
```

Coincide con lo esperado: el hash sigue siendo `afae451`.

---

## Evidencia (capturas)

- `/api/version`: ![api version](https://sc02.alicdn.com/kf/A3f9cb53f39a34c72aed8b406b71ac15cz.png)
- Lista de Deployments (fila nueva arriba: `Ready 2m 8s` · `Production` · `Redeploy of H6Urz5A...` · `3m ago`; debajo la de `afae451`): ![deployments](https://sc02.alicdn.com/kf/Acc8421419fe04836923910b0641b6cd51.png)

---

## No pude verificar

- **El efecto real de la variable en la app.** `GET /api/version` devuelve `afae451` porque ese es el commit, no porque lea `PUENTE_POR_PARTIDO`. No encontré ningún chequeo en pantalla que confirme que el flag `PUENTE_POR_PARTIDO=1` esté efectivamente activo en runtime. Lo único confirmado es: la variable existe, con valor `1`, en `Production`, y hubo un deploy nuevo (Ready) posterior.
- **La hora exacta (absoluta) de creación del deployment.** La UI de Vercel sólo muestra tiempos relativos ("Just now", "3m ago"); no expone un timestamp absoluto en la lista. Registré la hora de la máquina en el momento de verificar: `2026-10-14 11:28 -03:00`.
- **El "Type" de la variable** no lo indicaba el pedido: elegí `Config` (valor no sensible, verificable). Es la única decisión que tomé por fuera de las instrucciones explícitas.
