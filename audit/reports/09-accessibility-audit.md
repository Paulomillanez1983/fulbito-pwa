# Auditoria de accesibilidad

## Alcance
Auditoria basada en inspeccion visual, DOM/codigo disponible y navegacion Playwright. No se ejecuto auditoria completa con TalkBack real porque ADB no esta disponible en PATH.

## Hallazgos
- La identidad visual es de alto contraste en gran parte de la UI, pero el fondo oscuro con overlays puede comprometer textos secundarios.
- Los botones con icono en barra inferior necesitan nombre accesible consistente. El texto visible ayuda.
- Algunos elementos visualmente potentes pueden parecer pulsables aunque no lo sean. Debe verificarse con foco de teclado y lector.
- Las pantallas densas con cards, publicidad y bottom nav deben respetar zonas seguras moviles.
- Formularios largos necesitan labels reales, no solo placeholders, para accesibilidad y autocompletado.

## Recomendaciones
- Ejecutar axe/Playwright sobre rutas publicas y autenticadas de prueba.
- Probar navegacion solo teclado en desktop.
- Validar TalkBack en Android real cuando ADB este instalado.
- Garantizar `aria-label` en botones iconicos: notificaciones, perfil, compartir, cerrar publicidad, copiar alias/CVU.
- Evitar que la publicidad o LED tape contenido interactivo.

## Riesgo
Medio. La UI se ve usable, pero las experiencias muy visuales necesitan una pasada formal de accesibilidad antes de produccion masiva.
