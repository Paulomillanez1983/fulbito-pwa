# Caminata cognitiva

Objetivo: evaluar si una persona que nunca vio Fulbito puede descubrir que hacer sin instrucciones directas.

## Escenario 1: quiero organizar un amistoso
Evidencia: al tocar `Amistoso`, la app redirige a Google OAuth con `next=/app?start=friendly#friendly` y rol `captain`.

Resultado: funcionalmente orientado, pero cognitivamente abrupto. Antes de pedir Google convendria mostrar una tarjeta puente: `Vas a crear un amistoso`, con pasos resumidos: elegir equipo, fecha/hora, cancha y compartir invitacion.

Riesgo: usuarios desconfiados pueden abandonar porque no saben por que Google es necesario.

## Escenario 2: quiero crear un torneo
Evidencia: al tocar `Torneos`, redirige a Google OAuth con `next=/app?start=tournament#pro` y rol `organizer`.

Resultado: el objetivo se conserva tecnicamente en la URL, pero el usuario no ve todavia la promesa concreta antes de autenticarse.

Mejora: pantalla puente o modal compacto antes del OAuth: `Crear torneo barrial`, `Formato`, `Equipos`, `Invitacion por WhatsApp`, `Pago manual o Mercado Pago proximamente`.

## Escenario 3: quiero encontrar o registrar una cancha
Evidencia: al tocar `Canchas` en la portada, la URL quedo en `/` y el texto visible no cambio durante la prueba automatizada.

Resultado: problema de descubrimiento/feedback. El usuario no sabe si toco mal, si la app cargo, si necesita login o si no existe la seccion.

Mejora: hacer que el CTA lleve visiblemente a `/app?start=venues`, muestre loader breve o abra directamente la experiencia de canchas.

## Escenario 4: soy jugador invitado
Limitacion: no se ejecuto flujo autenticado real por restriccion de no generar efectos reales. Debe validarse con cuentas sandbox.

Criterio esperado: el link de jugador debe llevar a login y luego a una sola tarea primaria: completar ficha para ese equipo/torneo. No debe mostrar creacion de torneo como primer camino.

## Escenario 5: admin debe aprobar pagos
Codigo inspeccionado: existen paneles admin para pagos, publicidad, canchas, precios y torneos. La estructura es buena, pero requiere validacion con cola poblada y roles reales.

## Hallazgo transversal
La app ya tiene los caminos importantes. Lo que falta es reducir decisiones simultaneas y conservar contexto despues de login.
