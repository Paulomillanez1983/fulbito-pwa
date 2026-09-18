# Auditoria PWA

## Evidencia
- Existe `app/manifest.ts`.
- Existe `public/sw.js`.
- El service worker define cache `fulbito-arena-v21`.
- Incluye assets base y fallback de navegacion hacia `/offline`.
- Incluye manejador de `push`.

## Evaluacion
La base PWA existe y es adecuada para una primera version instalable. La estrategia offline basica esta planteada.

## Riesgos
- Los assets pesados de splash/publicidad/3D deben quedar fuera del camino critico o cargarse progresivamente.
- Si se actualiza mucho la app, el cache versionado debe invalidarse correctamente.
- Las rutas autenticadas offline deben mostrar estados claros: `Sin conexion`, `Datos guardados localmente`, `Reintentar`.

## Recomendaciones
- Agregar prueba automatizada de instalabilidad y manifest.
- Verificar Lighthouse PWA en produccion.
- Probar modo offline real: home, app shell, canchas, equipo, admin no debe prometer sincronizacion.
- Versionar cache en cada deploy relevante.

## Calificacion PWA
8.0 / 10 como base; falta validacion Lighthouse y escenarios offline autenticados.
