# 02 - Inventario de Herramientas

| Herramienta | Disponible | Version / salida | Ruta |
|---|---:|---|---|
| git | si | usage: git [-v | --version] [-h | --help] [-C <path>] [-c <name>=<value>]<br>           [--exec-path[=<path>]] [--html-path] [--man-path] [--info-path]<br>           [-p | --paginate | -P | --no-pager] [--no-replace-objects] [--no-lazy-fetch]<br>           [--no-optional-locks] [--no-advice] [--bare] [--git-dir=<path>] | C:\Users\paulo\scoop\shims\git.exe |
| node | si |  | C:\Program Files\nodejs\node.exe |
| npm | si | npm <command><br><br>Usage:<br> | C:\Program Files\nodejs\npm.cmd |
| npx | si | Microsoft Windows [Versión 10.0.26200.8894]<br>(c) Microsoft Corporation. Todos los derechos reservados.<br><br>C:\Users\paulo\OneDrive\Documentos\GitHub\fulbito-pwa> | C:\Program Files\nodejs\npx.cmd |
| java | si | Sintaxis: java [opciones] <clase principal> [argumentos...]<br>           (para ejecutar una clase)<br>   o  java [opciones] -jar <archivo jar> [argumentos...]<br>           (para ejecutar un archivo jar) | C:\Program Files\Eclipse Adoptium\jdk-21.0.8.9-hotspot\bin\java.exe |
| adb | no | not found | - |

## Observaciones
- No se ejecutaron herramientas destructivas ni flujos reales.
- Lighthouse/axe/Playwright se deben ejecutar en fases posteriores, luego de terminar la auditoria ciega inicial.
- El detalle bruto queda en `audit/data/tool-results.json`.
