# Verificación — Panel admin con sesión de admin abierta

Fecha: 2026-10-14 · Sitio: https://fulbitoarena.com.ar/admin · Commit en producción: `a03c938`
Cambio bajo prueba: `app/admin/layout.tsx` — la barra de navegación sólo se dibuja si la sesión es de un admin.

## Respuesta directa

**¿El admin logueado ve la barra? SÍ.**

La barra `nav.admin-sections` está presente en el DOM, visible, con sus 4 grupos y sus 8 ítems, en `/admin` y también en las tres secciones que probé. No aparece ninguna puerta ("Entrar como admin" / "Conecta tu cuenta de Google"). El cambio **no** se pasó de estricto.

---

## 1. ¿Con qué cuenta está abierta la sesión?

- **Email: `paulomillanez@gmail.com`** — nombre "Paulo Millanez" (login por Google).
- Fuente: cookie de sesión de Supabase (`sb-tlggovsdkeptwsyytbsz-auth-token`) del dominio `fulbitoarena.com.ar`; el JWT trae `"email":"paulomillanez@gmail.com"`, `provider: google`, `user_id: 9474c853-a575-4ada-96b0-66d521429d61`.
- Nota: el panel NO imprime el email en pantalla (no lo muestra en el topbar ni en la barra). El botón flotante "ADM 1" es el de notificaciones en tiempo real, no la cuenta. Los emails que sí aparecen en el texto de la página son de la tabla "Auditoría legal" (otras cuentas), no de la sesión. El email de la sesión lo leí del token de la cookie.
- El `user_id` de la sesión (`9474c853-…`) coincide con el `adminId` que el panel usa en su payload de servidor.

## 2. ¿El panel cargó?

**Sí, cargó como panel de administración.** En `/admin` se ve el panel completo: topbar "FULBITO ARENA / PANEL ADMIN", "HOY · TU BANDEJA", "MONITOR DE PAGOS", "Últimas 20 operaciones", "Soporte Pro", "Auditoría legal", "Cola principal", etc.

**No** aparece "Entrar como admin" ni "Conecta tu cuenta de Google". No hay puerta de login.

## 3. ¿La barra de navegación está?

**Sí.** DOM: `<nav class="admin-sections" aria-label="Secciones del panel">`. Textos EXACTOS leídos del DOM, en este orden:

- Grupo **"Todos los dias"** → ítem **"Resumen y pagos"** (`/admin`, marcado `aria-current="page"`)
- Grupo **"Operacion"** → ítem **"Torneos"** (`/admin/torneos`)
- Grupo **"Comercial"** → ítems **"Precios"** (`/admin/precios`), **"Publicidad"** (`/admin/publicidad`), **"Campañas"** (`/admin/emails`)
- Grupo **"Contenido"** → ítems **"Canchas"** (`/admin/canchas`), **"Profesores"** (`/admin/profesores`), **"Tiendas"** (`/admin/tiendas`)

Diferencia contra lo que esperabas (crudo): vos contabas "Contenido" como un ítem dentro de "Comercial". En producción **"Contenido" es el título de un grupo**, y sus tres ítems son **Canchas, Profesores y Tiendas**. "Comercial" tiene 3 ítems (Precios, Publicidad, Campañas), no 4. Total real: **4 grupos + 8 ítems**.

## 4. ¿Las secciones siguen andando?

Probé tres; las tres cargan su contenido propio, sin pantalla de error ni 500:

| Sección | URL | Resultado |
|---|---|---|
| Precios | `/admin/precios` | OK — "MONETIZACION", "PRECIOS, PROMOCIONES Y RENOVACIONES", "Valores mensuales", 5 planes / 2 promos activas |
| Canchas | `/admin/canchas` | OK — "GESTIÓN DE CANCHAS", "Listado de canchas", 4 canchas cargadas (Cancha Prueba Revisión, El Fortín F7, Arena La Diez, Potrero San Martín) |
| Profesores | `/admin/profesores` | OK — "ALTA Y VERIFICACION DE PROFESORES", 3 por revisar / 23 publicados / 4 con Professor Pro |

En las tres, la barra `nav.admin-sections` siguió presente y sin errores en el texto de la página (sin "Application error" / "500" / "404").
Sólo navegué y miré; no toqué aprobar/guardar/borrar/modificar.

## 5. En tamaño de teléfono (384 × 749)

**La barra se ve directamente, sin necesidad de menú hamburguesa.** Con el viewport en 384 × 749, `nav.admin-sections` queda `display: block`, `visibility: visible`, anclada en `y=0`, 345 px de ancho × 310 px de alto, dentro del viewport. Los 8 ítems se listan uno por grupo y "Profesores" se resalta como activo. No encontré botón de menú/hamburguesa que la esconda.

- En **384 × 749**: barra visible y alcanzable (sin hamburguesa).
- No probé un ancho en el que NO se viera: a 384 × 749 ya aparece completa.

## 6. Capturas

- Panel con la barra (escritorio): `C:\Users\paulo\AccioWork\2026-10-14-09-34-20-082-17ede6f3\admin-logueado.png`
- Evidencia extra en teléfono 384 × 749: `C:\Users\paulo\AccioWork\2026-10-14-09-34-20-082-17ede6f3\admin-logueado-mobile-384x749.png`

## No pude verificar

- No pude confirmar el email de la sesión leyéndolo "del panel", porque el panel no lo imprime en pantalla; lo leí del token de sesión (cookie de Supabase). Si tu chequeo de admin compara además contra el email, el valor real de la sesión es `paulomillanez@gmail.com`.
- No verifiqué las secciones restantes (Torneos, Publicidad, Campañas, Tiendas, ni las sub-secciones de `/admin`) — sólo las tres pedidas (Precios, Canchas, Profesores).
- No verifiqué el caso "sin sesión" (puerta sin barra): eso ya lo validaste vos por `curl`; acá el navegador estaba logueado.
- No probé ningún ancho distinto de 384 × 749 para el caso móvil.
