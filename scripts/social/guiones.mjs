/**
 * LOS GUIONES DE LA FÁBRICA (22/12/2026)
 *
 * QUÉ ES ESTO. Hasta hoy el texto de cada pieza salía del banco de `motor.mjs`: 10 pilares × 55
 * ángulos. Acá está la gramática nueva, la que hace que el contenido no se repita durante años:
 *
 *   escena (cómo se ve)  ×  personaje (de quién se habla)  ×  situación (qué le pasa)
 *     ×  ángulo (cómo se cuenta)  ×  remate (cómo cierra)  ×  léxico (los detalles del día)
 *
 * Con las listas de abajo: 16 personajes × 24 situaciones × 10 ángulos = 3.840 guiones por escena,
 * y cada uno cambia según el léxico (categoría, día, hora, lugar, monto, equipos) y el remate.
 *
 * LO QUE SE CONSTRUYÓ PRIMERO. Dos escenas: `chat` (El grupo: un chat de WhatsApp, motor
 * `reel-grupo.mjs`) y `clasico` (el banco de siempre, tal cual). Las otras diez del diseño
 * (pantalla, voz, antes/despues, impacto, cartel, dato, cita, banda, tres, documental) se irán
 * sumando a `ESCENAS`; mientras tanto el planificador sólo elige entre las dos que existen.
 *
 * LA REGLA DE ORO DEL TEXTO: nada de fechas ni de estadísticas inventadas. Los personajes y las
 * situaciones son reconocibles; el número que aparece es el del léxico (y es un ejemplo de cancha,
 * no un dato de la empresa).
 */

const rellenar = (plantilla, ranuras) =>
  plantilla.replace(/\{([A-Z]+)\}/g, (_, k) => String(ranuras[k] ?? ""));

/* ===== PERSONAJES (16) ======================================================
 * `conArticulo` es como se dice en la frase: "sos el organizador del torneo". */
export const PERSONAJES = [
  { clave: "organizador", conArticulo: "el organizador del torneo" },
  { clave: "capitan", conArticulo: "el capitán" },
  { clave: "arquero", conArticulo: "el arquero" },
  { clave: "pibe-nuevo", conArticulo: "el pibe que recién llega" },
  { clave: "capitana", conArticulo: "la capitana" },
  { clave: "profe", conArticulo: "el profe de la escuelita" },
  { clave: "dueno-cancha", conArticulo: "el dueño de la cancha" },
  { clave: "arbitro", conArticulo: "el árbitro" },
  { clave: "delegado", conArticulo: "el delegado de la liga" },
  { clave: "dt-jueves", conArticulo: "el DT del jueves" },
  { clave: "pibe-14", conArticulo: "el pibe de 14 que explica" },
  { clave: "mama", conArticulo: "la mamá que lleva a los chicos" },
  { clave: "veterano", conArticulo: "el veterano del barrio" },
  { clave: "organizadora-femenino", conArticulo: "la organizadora de fútbol femenino" },
  { clave: "tesorero", conArticulo: "el tesorero del club" },
  { clave: "utilero", conArticulo: "el utilero" }
];

/* ===== SITUACIONES (24) =====================================================
 * Van en gerundio a propósito: así entran en cualquier plantilla ("seguís armando el fixture a
 * mano", "estás armando el fixture a mano", "dejá de estar armando el fixture a mano"). */
export const SITUACIONES = [
  { clave: "fixture-mano", texto: "armando el fixture a mano" },
  { clave: "inscripcion-uno-por-uno", texto: "cobrando la inscripción uno por uno" },
  { clave: "goles-en-hoja", texto: "anotando los goles en una hoja" },
  { clave: "tabla-en-planilla", texto: "armando la tabla en una planilla" },
  { clave: "turno-por-whatsapp", texto: "confirmando el turno por WhatsApp" },
  { clave: "cancha-ultimo-momento", texto: "buscando cancha a último momento" },
  { clave: "pase-del-pibe", texto: "averiguando si el pibe tiene pase" },
  { clave: "dni-de-jugadores", texto: "cargando los DNI de los jugadores" },
  { clave: "plata-de-la-hora", texto: "juntando la plata de la hora de cancha" },
  { clave: "amarillas", texto: "contando las amarillas para suspender" },
  { clave: "fecha-por-lluvia", texto: "cambiando la fecha por lluvia" },
  { clave: "alta-de-equipos", texto: "dando de alta los equipos de la liga" },
  { clave: "ordenar-categorias", texto: "ordenando las categorías" },
  { clave: "tabla-goleadores", texto: "cargando la tabla de goleadores" },
  { clave: "reglas-al-grupo", texto: "avisando las reglas al grupo" },
  { clave: "multa-al-que-no-va", texto: "cobrando la multa al que no va" },
  { clave: "conseguir-arbitros", texto: "consiguiendo árbitros" },
  { clave: "pelota-y-conos", texto: "prestando la pelota y los conos" },
  { clave: "planilla-del-partido", texto: "haciendo la planilla del partido" },
  { clave: "quien-juega-sabado", texto: "anunciando quién juega cada sábado" },
  { clave: "resultados-a-mano", texto: "anotando los resultados a mano" },
  { clave: "informar-padres", texto: "informando a los padres" },
  { clave: "cuentas-al-club", texto: "rindiendo cuentas al club" },
  { clave: "resumen-del-torneo", texto: "mandando el resumen del torneo" }
];

/* ===== ÁNGULOS (10) =========================================================
 * Cada uno es una forma de contar la misma situación. `gancho` abre; `cuerpo` acompaña.
 * Ranuras: {P} personaje · {S} situación · {L} lugar · {D} día · {H} hora · {C} categoría.
 * Ninguna plantilla afirma un dato de la empresa: hablan de lo que le pasa a la gente. */
export const ANGULOS = [
  {
    clave: "pregunta",
    gancho: "¿Seguís {S}?",
    titular: "¿Seguís {S}?",
    bajada: "Hay una forma más corta.",
    cuerpo: "En Fulbito Arena lo resolvés en el momento: equipos, fixture, tabla y pases en un solo lugar."
  },
  {
    clave: "pov",
    gancho: "POV: sos {P} y estás {S}.",
    titular: "POV: {S}.",
    bajada: "Te pasó. Se resuelve.",
    cuerpo: "Así se termina: con la app en el celular."
  },
  {
    clave: "antes-despues",
    gancho: "Antes: {S}. Ahora: dos toques.",
    titular: "Antes: {S}.",
    bajada: "Ahora: dos toques.",
    cuerpo: "El fixture y la tabla se arman solos."
  },
  {
    clave: "tutorial",
    gancho: "Dejá de estar {S}: son tres toques.",
    titular: "Dejá de estar {S}.",
    bajada: "Son tres toques.",
    cuerpo: "Cargás los equipos, la app arma el fixture y listo."
  },
  {
    clave: "error-comun",
    gancho: "El error más común es seguir {S}.",
    titular: "El error: seguir {S}.",
    bajada: "Se arregla con una sola cosa.",
    cuerpo: "Se arregla con una sola herramienta."
  },
  {
    clave: "dato-cancha",
    gancho: "El torneo de {C} en {L} no arranca solo: alguien está {S}.",
    titular: "Alguien está {S}.",
    bajada: "En {L}, como todos los {D}.",
    cuerpo: "Ese alguien puede estar mirando el partido en vez de la planilla."
  },
  {
    clave: "historia",
    gancho: "{D}, {H}: {P} sigue {S}.",
    titular: "{D} a la noche: {S}.",
    bajada: "Hasta que cambió de herramienta.",
    cuerpo: "Al final lo resolvió con el celular, en medio del grupo."
  },
  {
    clave: "confesion",
    gancho: "Te confieso: yo también estaba {S}.",
    titular: "Yo también estaba {S}.",
    bajada: "Y no volví a la planilla.",
    cuerpo: "Hasta que probé esto y no volví a la planilla."
  },
  {
    clave: "comparacion",
    gancho: "{S} es como hacer las compras sin lista.",
    titular: "{S}, sin lista.",
    bajada: "Se puede, pero cuesta el día.",
    cuerpo: "Se puede, pero te lleva el día entero."
  },
  {
    clave: "checklist",
    gancho: "{S}, planilla y grupo de WhatsApp: ¿te suena?",
    titular: "{S} y planilla: ¿te suena?",
    bajada: "Entonces esto te sirve.",
    cuerpo: "Entonces esto te sirve."
  }
];

/* ===== REMATES (8) ========================================================== */
export const REMATES = [
  { clave: "link-bio", texto: "Link en la bio." },
  { clave: "proba-gratis", texto: "Probalo gratis: fulbitoarena.com.ar" },
  { clave: "etiqueta", texto: "Etiquetá al que organiza." },
  { clave: "al-grupo", texto: "Mandale esto al grupo del torneo." },
  { clave: "guardalo", texto: "Guardalo para el sábado." },
  { clave: "comenta", texto: "¿Planilla o app? Contestá en comentarios." },
  { clave: "preguntale", texto: "Preguntale al que arma el fixture si sigue con la planilla." },
  { clave: "sitio", texto: "fulbitoarena.com.ar" }
];

/* ===== LÉXICO ================================================================ */
export const LEXICO = {
  categoria: ["Primera", "Reserva", "Senior", "Femenino", "Fútbol 5", "Fútbol 8", "Infantiles", "Veteranos"],
  dia: ["lunes", "martes", "miércoles", "jueves", "viernes", "sábado", "domingo"],
  hora: ["19:00", "20:00", "21:00", "22:00", "23:00", "las 10 de la mañana"],
  lugar: ["Alberdi", "Nueva Córdoba", "Alta Córdoba", "General Paz", "Argüello", "Villa Allende", "San Vicente", "Centro"],
  monto: ["$2.500", "$3.000", "$5.000", "$8.000", "$12.000", "$18.000"],
  equipos: ["6 equipos", "8 equipos", "12 equipos", "16 equipos", "20 equipos"]
};

/* ===== ESCENAS ===============================================================
 * `motor` dice quién dibuja: "grupo" → reel-grupo.mjs (chat); "clasico" → el camino de siempre
 * (reel.mjs + el banco de motor.mjs). Las que todavía no tienen motor no se eligen. */
export const ESCENAS = [
  { clave: "chat", nombre: "El grupo", motor: "grupo" },
  { clave: "clasico", nombre: "Clásico", motor: "clasico" }
];

/* Cómo se llama la serie en pantalla (rótulo chico, arriba de todo, en los reels nuevos). */
export const SERIE = "EL GRUPO";

/**
 * Arma el guion completo: los textos que van a la pantalla y la firma que lo identifica.
 * `seleccion` = { fecha, escena, personaje, situacion, angulo, remate?, lexico? } con las claves.
 */
export function armarGuion(seleccion) {
  const escena = ESCENAS.find((e) => e.clave === seleccion.escena) ?? ESCENAS[0];
  const personaje = PERSONAJES.find((p) => p.clave === seleccion.personaje) ?? PERSONAJES[0];
  const situacion = SITUACIONES.find((s) => s.clave === seleccion.situacion) ?? SITUACIONES[0];
  const angulo = ANGULOS.find((a) => a.clave === seleccion.angulo) ?? ANGULOS[0];
  const remate = REMATES.find((r) => r.clave === seleccion.remate) ?? REMATES[0];
  const lexico = { ...seleccion.lexico };

  const ranuras = {
    P: personaje.conArticulo,
    S: situacion.texto,
    L: lexico.lugar ?? "el barrio",
    D: lexico.dia ?? "sábado",
    H: (lexico.hora ?? "23:00").replace(/^las /, ""),
    C: lexico.categoria ?? "Primera"
  };

  return {
    fecha: seleccion.fecha ?? null,
    escena: escena.clave,
    motor: escena.motor,
    personaje: personaje.clave,
    situacion: situacion.clave,
    angulo: angulo.clave,
    remate: remate.clave,
    lexico,
    firma: [escena.clave, personaje.clave, situacion.clave, angulo.clave].join("|"),
    gancho: rellenar(angulo.gancho, ranuras),
    titular: rellenar(angulo.titular, ranuras),
    bajada: rellenar(angulo.bajada, ranuras),
    cuerpo: rellenar(angulo.cuerpo, ranuras),
    cta: remate.texto
  };
}

/**
 * La conversación de la escena `chat` (El grupo).
 *
 * Seis mensajes: entra el problema (el gancho), entra la respuesta con la captura del fixture,
 * una réplica y el cierre. `remate` es el texto final, distinto por red (cada red cierra distinto).
 * La captura es un dibujo (mini fixture con tres filas), no una captura real de la app.
 */
export function dialogoDelGrupo(guion) {
  const { gancho, cuerpo, lexico } = guion;
  const pregunta = lexico?.categoria
    ? `¿Y la tabla de ${lexico.categoria}?`
    : "¿Y la tabla?";
  const equipo = lexico?.equipos ? `Somos ${lexico.equipos}.` : "Somos un montón.";

  return {
    grupo: "Torneo del barrio",
    sub: `${equipo} 12 participantes`,
    mensajes: [
      { de: "otro", texto: gancho },
      { de: "yo", texto: "Dejá, lo armo con la app y te paso." },
      { de: "tarjeta" },
      { de: "otro", texto: pregunta },
      { de: "yo", texto: cuerpo },
      { de: "otro", texto: "Pasá link." },
      { de: "yo", texto: guion.cta }
    ]
  };
}

/** Las claves de los ejes, para el planificador y las pruebas. */
export const CLAVES = {
  personajes: PERSONAJES.map((p) => p.clave),
  situaciones: SITUACIONES.map((s) => s.clave),
  angulos: ANGULOS.map((a) => a.clave),
  remates: REMATES.map((r) => r.clave),
  escenas: ESCENAS.map((e) => e.clave)
};
