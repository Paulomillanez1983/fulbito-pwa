/*
 * COPY EXTRA — MÁS ESPACIO SIN TOCAR EL ARCHIVO DE DATOS (27/10/2026)
 *
 * EL PROBLEMA MEDIDO. `motor.mjs` tenía 10 pilares, 55 ángulos y, por ángulo, 2 titulares × 2 bajadas
 * × 2 CTA = **8 piezas posibles**. En total, 440 combinaciones. A los 173 días de historial el banco se
 * agota y el motor empieza a reciclar: un titular repetido es una publicación repetida.
 *
 * QUÉ AGREGA ESTE ARCHIVO. Un tercer titular para cada uno de los 55 ángulos y dos CTA más por pilar.
 * La cuenta pasa de 8 a 24 piezas por ángulo: 55 × 3 × 2 × 4 = **1.320** combinaciones, tres veces más.
 *
 * POR QUÉ VA ACÁ Y NO DENTRO DE `motor.mjs`. El archivo de datos tiene 400 líneas y es el corazón del
 * contenido. Un módulo aparte se revisa de un vistazo, se revierte con un `git revert` limpio y no
 * arriesga corromper las 55 estructuras existentes.
 *
 * REGLAS DE ESCRITURA (para el que agregue más):
 *   - Dos líneas, separadas por `\n`, como el resto. Cada línea, corta: el titular se compone en tipografía grande.
 *   - Rioplatense, segunda persona, verbo al frente. Nada de "tu mejor aliado" ni promesas nuevas:
 *     solo se reformula lo que el ángulo ya dice.
 *   - Prohibido inventar funciones. Si no está en la app, no se escribe.
 *   - Si el titular nuevo se parece demasiado a uno existente, no suma: cambialo.
 */

export const TITULARES_EXTRA = {
  /* --- organizador --- */
  "organizador|fixture": ["Armás el torneo\ny el fixture aparece"],
  "organizador|planilla": ["El partido se carga\ndesde la cancha"],
  "organizador|grupos": ["Sorteás los grupos\ny quedan armados"],
  "organizador|cierre": ["Terminá el año\ncon la copa en la mano"],
  "organizador|inscripcion": ["Publicás el torneo\ny te anotás solo"],

  /* --- club --- */
  "club|categorias": ["Cinco categorías,\nun solo club"],
  "club|institucional": ["El club ordenado,\nlos equipos tranquilos"],
  "club|casa": ["Tu club entero,\nen una pantalla"],
  "club|cuaderno": ["El cuaderno se\nquedó sin hojas"],
  "club|todas-categorias": ["Todas las categorías,\nuna sola tabla"],
  "club|equipos-tabla": ["Cada fecha,\nla tabla al día"],

  /* --- escuela --- */
  "escuela|escuelita": ["La escuelita,\ncon tabla propia"],
  "escuela|familias": ["El sábado de la escuelita,\nen una tabla"],
  "escuela|verano": ["En verano\nla cancha no cierra"],
  "escuela|familias-ven": ["Los padres,\ndesde el celular"],
  "escuela|fixture-escuela": ["Su fixture,\nsu tabla"],
  "escuela|tabla-visible": ["La tabla que\nse mira sola"],

  /* --- federación --- */
  "federacion|ligas": ["Veinte clubes,\nuna liga ordenada"],
  "federacion|control": ["La categoría correcta,\nsin discutir"],
  "federacion|afiliados": ["Cada club,\nsu lugar"],
  "federacion|calendario": ["Las fechas de la liga,\nsin cruces"],
  "federacion|calendario-liga": ["Todo el calendario,\nen una pantalla"],
  "federacion|tabla-liga": ["Una liga,\nuna tabla"],

  /* --- equipo --- */
  "equipo|plantel": ["El plantel se arma\ncon un link"],
  "equipo|vacio": ["Cuarenta y siete mensajes\ny ninguna hora"],
  "equipo|reencuentro": ["Volvieron a jugar\nlos del barrio"],
  "equipo|camiseta": ["Nombre, escudo\ny plantel"],
  "equipo|inscripcion": ["Se inscribe una vez\ny juega el torneo"],

  /* --- jugador --- */
  "jugador|perfil": ["Tus goles,\nescritos"],
  "jugador|ver": ["El vivo,\nen el celular"],
  "jugador|cumple": ["Cumpleaños\nen la cancha"],
  "jugador|revancha": ["La revancha\nqueda en la tabla"],

  /* --- femenino --- */
  "femenino|torneo": ["Fixture propio\npara el femenino"],
  "femenino|lugar": ["Las pibas juegan\ny se ven"],
  "femenino|crecimiento": ["Más equipos,\nmejor tabla"],
  "femenino|arranque": ["Armá el equipo\ny jugá el sábado"],

  /* --- cancha --- */
  "cancha|reserva": ["La reserva,\nsin teléfono"],
  "cancha|precios": ["F5, F7 y F11,\ncada uno su precio"],
  "cancha|cumple-cancha": ["La cancha\ntambién festeja"],
  "cancha|torneo-propio": ["Tu cancha,\ntu torneo"],
  "cancha|turnos": ["El que alquila\nve lo que está libre"],
  "cancha|propio-torneo": ["Organizás en\ntu propia cancha"],
  "cancha|fotos": ["La foto vende\nantes que el precio"],
  "cancha|opiniones": ["Tu ficha,\ncon opiniones"],

  /* --- profe --- */
  "profe|perfil": ["Tu perfil,\nun link"],
  "profe|alumnos": ["Más alumnos,\nmenos volantes"],
  "profe|escuelita": ["De las clases\na la escuelita"],
  "profe|verano-profe": ["Pretemporada\ncon torneo propio"],
  "profe|sin-planillas": ["Menos planilla,\nmás cancha"],
  "profe|encontrable": ["Tu nombre,\nprimero en la lista"],
  "profe|torneo-profe": ["Tu torneo,\nsin planillas"],

  /* --- plataforma --- */
  "plataforma|todo": ["Del torneo\nal turno del sábado"],
  "plataforma|quien": ["Si organizás,\nestás en tu lugar"],
  "plataforma|balance": ["El año del barrio,\ncerrado en una tabla"],
  "plataforma|barrio": ["El barrio juega\ny se ve"]
};

export const CTAS_EXTRA = {
  organizador: ["Empezá el torneo", "Cargá los equipos"],
  club: ["Ordená tu club", "Sumá tus categorías"],
  escuela: ["Sumá la escuelita", "Armá su fixture"],
  federacion: ["Afiliá tus clubes", "Ordená la liga"],
  equipo: ["Armá el plantel", "Sumá tu equipo"],
  jugador: ["Seguí tu partido", "Mirá la tabla"],
  femenino: ["Sumá tu equipo", "Armá la tabla"],
  cancha: ["Publicá tu cancha", "Cargá tus turnos"],
  profe: ["Sumate al directorio", "Armá tu torneo"],
  plataforma: ["Probá gratis", "Creá tu torneo"]
};
