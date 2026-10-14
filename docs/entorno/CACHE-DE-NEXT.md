# Caché de `.next`: por qué el build falló y por qué no era el código

## Síntoma

`npm run build` moría en el paso `Running TypeScript ...` con:

```
Failed to type check.
.next/dev/types/routes.d.ts:167:14
Type error: ';' expected.
> 167 |   "/i/[code]": { "code": string; }
      |              ^
```

La compilación previa había sido exitosa (`Compiled successfully in 31.8s`) y el error apuntaba a un archivo **generado**, dentro de `.next`.

## Causa

La caché local `.next` estaba corrupta. El archivo de tipos de rutas de dev tenía el contenido **escrito dos veces con la costura rota**: en la línea 166 quedaba un `{}` suelto y a continuación la lista de rutas, sin el `interface ParamMap {` que debía abrirla.

Comparación medida de los dos archivos:

| Archivo | Líneas | Interfaces | Línea 166 |
|---|---|---|---|
| `.next/dev/types/routes.d.ts` (corrupto) | 263 | 7 | `{}` |
| `.next/types/routes.d.ts` (sano) | — | 4 | `  }` |

El corrupto repetía `LayoutSlotMap`, `PageProps` y `RouteContext`: aparecían en 93/131/162 y otra vez en 191/229/260.

Evidencia guardada: `_entorno/routes.d.ts-CORRUPTO-20261014.txt` (8638 bytes, tal cual estaba).

## Por qué rompía el build

`tsconfig.json` incluye **ambos**:

```
".next/types/**/*.ts",
".next/dev/types/**/*.ts",
```

Entonces el archivo corrupto de dev entraba al programa de `tsc` aunque `next-env.d.ts` importe el de build. El error de sintaxis no venía del código de la aplicación.

## Causa raíz

Dos procesos `next dev` escribiendo el mismo `distDir` (`.next`). En este entorno es fácil de provocar porque `playwright.config.ts` usa:

```
command: "next dev --webpack -p 3210",
reuseExistingServer: true,
```

Dos corridas de e2e solapadas pueden terminar con dos servidores dev sobre el mismo `.next`, y los dos escriben el mismo `routes.d.ts`.

## Arreglo aplicado

1. `.next` se movió a la papelera de reciclaje (no se borró de forma irreversible).
2. Se reconstruyó desde cero: `npm run build` → `Compiled successfully in 96s`, sin errores de tipo, 61 páginas generadas.
3. La caché corrupta se sacó de la papelera definitivamente después de guardar la evidencia.

## Por qué NO es un bug de Next.js

Tras el arreglo, una corrida limpia de `next dev` (la del e2e) regeneró el archivo **sano**:

| | Corrupto | Regenerado limpio |
|---|---|---|
| Interfaces | 7 | 4 |
| Líneas | 263 | 197 |
| Línea 166 | `{}` | `  }` |

Un solo servidor dev produce un archivo bien formado. La duplicación solo aparece con dos escritores concurrentes.

## Alcance real

No afecta a producción. Vercel compila desde un checkout limpio y regenera `.next`. Durante todo el episodio, producción siguió sirviendo `e875fe6` sin interrupción.

## Prevención

1. No correr dos `next dev`, ni dos corridas de e2e, al mismo tiempo sobre el mismo `distDir`.
2. Si el build falla con un error de **sintaxis** dentro de `.next/`, no es el código: hay que tirar la caché y reconstruir.
3. `next-env.d.ts` y `tsconfig.tsbuildinfo` están versionados y se dan vuelta solos: cualquier corrida de `next dev` los cambia a la variante dev y cualquier `build` a la de build. Por eso aparecen como modificados después de correr el e2e. Se restauran con `git restore` y el árbol queda limpio.
