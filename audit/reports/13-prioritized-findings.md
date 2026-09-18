# Hallazgos priorizados

## P1 - Corregir antes de escalar usuarios

### BA-003 - Canchas no da feedback desde portada
Evidencia: al tocar `Canchas` en la prueba ciega, la URL permanecio en `/` y el texto visible no cambio.
Impacto: el usuario cree que el boton no funciona.
Recomendacion: navegar visiblemente a `/app?start=venues`, mostrar loader o abrir seccion de canchas publica.

### AUTH-001 - Login demasiado abrupto para acciones principales
Evidencia: `Amistoso` y `Torneos` redirigen directamente a Google OAuth.
Impacto: perdida de contexto y confianza.
Recomendacion: pantalla puente contextual antes del login y retorno exacto despues del callback.

### FLOW-001 - Validar invitaciones encadenadas con sandbox
Evidencia: por restricciones no se ejecuto torneo -> equipo -> jugador autenticado.
Impacto: este es el flujo central de negocio; si falla, Fulbito pierde utilidad.
Recomendacion: crear cuentas test: organizador, capitan, jugador, admin; simular torneo, inscripcion y fichaje sin pagos reales.

## P2 - Mejoras importantes

### UX-TERM-001 - Inconsistencia Torneo/Torneos
Evidencia: home usa `Torneos`; barra usa `Torneo`.
Impacto: baja confianza y aumenta carga mental.
Recomendacion: singular para seccion, verbos para acciones.

### PAY-001 - Estado de Mercado Pago debe ser unico
Evidencia: codigo contiene textos de Mercado Pago activo, checkout, pruebas internas y proximamente.
Impacto: confusion comercial y soporte.
Recomendacion: si no esta habilitado publicamente, mostrar `Mercado Pago proximamente` en usuario y dejar checkout solo para laboratorio/admin.

### IA-001 - Roles deben ser progresivos
Evidencia: app soporta muchos roles, pero usuarios nuevos no deben decidir demasiado pronto.
Impacto: friccion inicial.
Recomendacion: preguntar primero tarea: `Jugar`, `Crear torneo`, `Registrar cancha`; inferir rol despues.

## P3 - Pulido

### A11Y-001 - Validar lector y foco
Recomendacion: axe + teclado + TalkBack.

### PERF-001 - Cuidar assets 3D y publicidad
Recomendacion: lazy-load, WebP optimizado y limites de frecuencia.
