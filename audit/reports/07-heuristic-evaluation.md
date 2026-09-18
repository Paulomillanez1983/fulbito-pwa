# Evaluacion heuristica

## 1. Visibilidad del estado del sistema
Estado: medio-alto.
La app muestra labels, estados y loaders en varias areas, pero el CTA `Canchas` no dio feedback perceptible desde la portada.

## 2. Correspondencia con el mundo real
Estado: alto.
Amistoso, torneo, equipo, cancha y WhatsApp son conceptos naturales para futbol barrial. Riesgo: `Torneo` y `Torneos` mezclados.

## 3. Control y libertad del usuario
Estado: medio.
El usuario puede elegir caminos, pero OAuth directo reduce sensacion de control. Se recomienda explicar antes de redirigir.

## 4. Consistencia
Estado: medio.
Hay buena consistencia visual, pero inconsistencias semanticas: Torneo/Torneos, Canchas como CTA y como tab, Mercado Pago en estados mezclados.

## 5. Prevencion de errores
Estado: medio.
La arquitectura parece contemplar beneficios, vencimientos y pagos, pero no se valido end-to-end. Los formularios con comprobante deben bloquear reenvios duplicados y mostrar estado persistente.

## 6. Reconocimiento antes que memoria
Estado: medio-alto.
Los botones principales ayudan. Deben mejorar las pantallas puente para que el usuario recuerde menos el objetivo elegido antes del login.

## 7. Flexibilidad y eficiencia
Estado: alto potencial.
La app contempla jugadores, capitanes, organizadores, canchas, sponsors y admin. Ese potencial exige segmentacion fuerte para que cada rol vea solo lo necesario.

## 8. Diseno estetico y minimalista
Estado: medio-alto.
La UI es potente y comercial, pero algunas pantallas pueden saturarse si se acumulan banners, cards, beneficios y publicidad.

## 9. Recuperacion de errores
Estado: pendiente.
No se pudo provocar ni medir recuperacion en flujos autenticados sin cuenta sandbox.

## 10. Ayuda y documentacion contextual
Estado: medio.
Hay textos explicativos, pero el mejor siguiente paso es ayuda contextual corta por tarea, no documentacion larga.
