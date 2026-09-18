# Fulbito QA controlado

Esta matriz cubre flujos que modifican Supabase o Storage. Ejecutarlos solo con cuentas y datos de prueba.

## Cuentas

- Admin: `paulomillanez@gmail.com`
- Jugador/capitan QA: cuenta Google de prueba
- Rival QA: cuenta Google de prueba distinta
- Cancha QA: cuenta Google de prueba distinta

## Flujos criticos

1. Login Google
   - Entrar desde home.
   - Validar aceptacion legal si corresponde.
   - Verificar que no aparece publicidad antes de login.

2. Club/equipo
   - Crear equipo gratis.
   - Crear solicitud Equipo Pro.
   - Subir escudo/foto WebP.
   - Editar solo ficha propia del jugador.
   - Verificar que otro usuario no edita fichas ajenas.

3. Amistoso
   - Crear amistoso con fecha y hora obligatorias.
   - Compartir invitacion por WhatsApp.
   - Aceptar como rival.
   - Ver pendiente, confirmado y expiracion.
   - Cargar resultado luego del horario.
   - Compartir resultado.

4. Torneo
   - Crear torneo pago como usuario comun.
   - Crear torneo bonificado desde Cancha Pro.
   - Invitar equipos.
   - Registrar equipo desde link.
   - Fichar jugadores desde link del equipo.
   - Ejecutar bolillero, omitir simulacion y confirmar fixture.
   - Validar grupos/llaves segun configuracion.

5. Pagos manuales
   - Crear solicitud mensual.
   - Crear solicitud anual.
   - Subir comprobante WebP.
   - Aprobar desde admin.
   - Rechazar desde admin.
   - Ver notificaciones de usuario y admin.

6. Canchas
   - Registrar cancha con Google Maps valido.
   - Probar promo primeras 1000 canchas.
   - Aprobar o validar desde admin.
   - Compartir enlace de registro con imagen.

7. Publicidad
   - Crear sponsor LED.
   - Crear sponsor Splash.
   - Ajustar encuadre, escala y animacion.
   - Validar que el logo se renderiza igual en admin, splash y tira inferior.
   - Confirmar frecuencia despues de login y cooldown.

8. Soporte
   - Abrir ticket como Pro.
   - Responder como admin.
   - Cerrar soporte.
   - Validar notificaciones en ambos lados.

9. PWA movil
   - Instalar app.
   - Abrir desde icono.
   - Validar splash, home y botones inferiores.
   - Probar atras del sistema Android.

## Criterio de salida

- Sin errores de consola.
- Sin pantallas superpuestas.
- Imagenes en WebP y encuadradas.
- Permisos correctos por usuario.
- Admin solo accesible para el email autorizado.
- Lighthouse movil objetivo: 90+ sin perder visual premium.
