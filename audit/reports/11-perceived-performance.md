# Rendimiento percibido

## Observaciones
La portada carga y responde en Playwright. Las redirecciones a Google funcionan rapido. No se detectaron errores de consola propios en la portada publica durante las pruebas.

## Riesgos de rendimiento
- Animaciones 3D, sponsor splash, WebP de alta calidad y mapas pueden competir por memoria en celulares economicos.
- MapLibre puede sentirse pesado si carga dentro de pantallas con mucho contenido visual.
- Publicidad intersticial frecuente puede mejorar monetizacion pero perjudicar percepcion si aparece en tareas criticas.
- Upload/crop WebP debe ejecutarse con feedback claro para evitar doble envio.

## Recomendaciones
- Lazy-load de 3D/publicidad fuera de primer input.
- Mantener splash corto y sin scroll.
- Medir LCP/INP en mobile con Lighthouse y Web Vitals.
- Diferir MapLibre hasta que el usuario entra a Canchas o toca `Usar ubicacion`.
- Limitar sponsor splash por sesion/evento y nunca tapar confirmaciones criticas.

## Calificacion
7.8 / 10 percibido. Visualmente potente; cuidar que el peso no mate la sensacion premium.
