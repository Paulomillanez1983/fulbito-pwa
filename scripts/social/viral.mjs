/**
 * EL TEXTO QUE ACOMPAÑA LA PIEZA (22/10/2026).
 *
 * Una publicación no circula por estar linda: circula porque alguien se reconoce en la primera línea y
 * porque tiene algo para responder. Hasta ahora el pie era una ficha ordenada —titular, bajada, llamado,
 * hashtags— y el primer comentario era el enlace pelado. Eso informa, no invita.
 *
 * La estructura que se usa acá, en este orden:
 *   1. Apertura con el problema concreto, en el idioma del que organiza. Es la línea que frena el scroll.
 *   2. Detalle que confirma que le estamos hablando a él, no a cualquiera.
 *   3. Qué hace Fulbito, en una línea, sin adjetivos.
 *   4. El modelo dicho derecho: organizar es gratis, la inscripción la paga cada equipo.
 *   5. Una pregunta que se puede contestar en tres palabras. Los comentarios mueven el alcance.
 *   6. El motivo para compartir o etiquetar.
 *   7. Cuatro etiquetas: dos de marca, dos del pilar.
 *
 * El primer comentario no repite el pie ni tira el enlace solo: agrega el dato práctico, deja el enlace
 * y vuelve a preguntar, que es donde se abre la conversación.
 *
 * Todo se elige por fecha: la misma pieza no cambia de texto si el motor corre dos veces.
 */

const APERTURAS = {
  organizador: [
    "Armás el fixture un domingo a la noche, en una planilla que solo entendés vos.",
    "El torneo arranca el sábado y todavía estás recibiendo inscripciones por WhatsApp."
  ],
  club: [
    "Tu club tiene varias categorías y las tablas viven en planillas distintas.",
    "Cada categoría con su grupo de WhatsApp, y nadie sabe dónde se juega el sábado."
  ],
  escuela: [
    "Anotás a los chicos en un cuaderno y después pasás todo a mano.",
    "Las familias preguntan horarios por mensaje y contestás uno por uno."
  ],
  federacion: [
    "La tabla la armás a mano y siempre hay un club que discute un punto.",
    "Cruzar categorías sin que dos equipos queden mal ubicados te lleva la tarde."
  ],
  equipo: [
    "El domingo a la mañana no sabés quién confirmó y quién no.",
    "La información del equipo está repartida entre el grupo y la cabeza del capitán."
  ],
  jugador: [
    "Querés jugar el domingo y no tenés equipo.",
    "Buscás cancha cerca de tu casa y terminás llamando a cinco números."
  ],
  femenino: [
    "El femenino entrena en la cancha que sobra y compite cuando hay lugar.",
    "Armar equipo de mujeres sigue dependiendo de que alguien insista."
  ],
  cancha: [
    "Te llaman para reservar mientras estás jugando un partido.",
    "Los turnos los anotás en un papel que se pierde el mismo día."
  ],
  profe: [
    "Tus alumnos te encuentran por recomendación, no por lo que sabés.",
    "Las clases y los turnos los coordinás por mensaje, uno por uno."
  ],
  plataforma: [
    "Todo el fútbol de tu barrio está repartido en grupos de WhatsApp.",
    "Organizar un torneo hoy significa abrir cuatro planillas y tres grupos."
  ]
};

const CONFIRMACIONES = {
  organizador: "Y cuando el torneo ya empezó, cambiás una fecha y hay que avisarle a veinte personas.",
  club: "Cuando alguien pregunta cómo salió la fecha, hay que buscar en el grupo.",
  escuela: "Si un chico falta, te enterás cuando lo ves faltar dos semanas seguidas.",
  federacion: "El reclamo llega por teléfono y no hay dónde mirar el resultado original.",
  equipo: "Y el que llega tarde igual juega, porque nadie tiene la lista a mano.",
  jugador: "Y el domingo se pasa sin jugar.",
  femenino: "Las que quieren jugar no saben dónde anotarse.",
  cancha: "Y el turno que se canceló queda vacío porque no lo viste a tiempo.",
  profe: "El que te busca no tiene dónde ver tu especialidad ni tu zona.",
  plataforma: "El resultado se carga tres veces y queda distinto en cada lado."
};

const PROMESAS = {
  organizador: "En Fulbito cargás el torneo una vez: el fixture se arma solo y cada equipo ve su fecha.",
  club: "En Fulbito cada categoría tiene su tabla, su fixture y un link para que lo vean las familias.",
  escuela: "En Fulbito cada alumno tiene su ficha, su categoría y su asistencia en el mismo lugar.",
  federacion: "En Fulbito las categorías, los cruces y las tablas salen del mismo sistema.",
  equipo: "En Fulbito el plantel confirma desde el celular y la lista se arma sola.",
  jugador: "En Fulbito buscás equipo y cancha por zona, sin llamar a nadie.",
  femenino: "En Fulbito el femenino tiene su torneo, su fixture y su tabla como cualquier otro.",
  cancha: "En Fulbito publicás tus horarios y las reservas entran sin que contestes el teléfono.",
  profe: "En Fulbito tenés tu perfil con especialidad y zona, y tus alumnos reservan ahí.",
  plataforma: "En Fulbito el torneo, la tabla, la cancha y la inscripción viven en el mismo lugar."
};

const PREGUNTAS = {
  organizador: "¿Cuántos equipos vas a meter este torneo?",
  club: "¿Cuántas categorías manejás hoy?",
  escuela: "¿Cuántos chicos tenés anotados?",
  federacion: "¿Cuántos clubes tiene tu liga?",
  equipo: "¿Cuántos jugadores son en tu equipo?",
  jugador: "¿En qué zona buscás equipo?",
  femenino: "¿Dónde juega el femenino de tu zona?",
  cancha: "¿Cuántas canchas tenés?",
  profe: "¿Qué categorías entrenás?",
  plataforma: "¿Cuántos torneos organizás por año?"
};

/** Un detalle práctico para el primer comentario: no repite el pie, agrega algo. */
const PRACTICOS = {
  organizador: "Se crea el torneo, se cargan los equipos y el fixture sale solo.",
  club: "Cada categoría queda separada, con su tabla y su link para compartir.",
  escuela: "Cada alumno con su ficha, y la asistencia se marca desde el celular.",
  federacion: "Los clubes se agrupan por categoría y los cruces no se pisan.",
  equipo: "El plantel se invita con un link y cada uno confirma desde su teléfono.",
  jugador: "Buscás por zona y te postulás al equipo que te sirve.",
  femenino: "El torneo femenino se crea igual que cualquier otro, con fixture propio.",
  cancha: "Publicás los horarios y el que reserva lo hace sin llamarte.",
  profe: "Tu perfil muestra especialidad, zona y las categorías que entrenás.",
  plataforma: "Torneo, tabla, cancha e inscripción, todo en la misma app."
};

const INVITACIONES = {
  organizador: "Etiquetá al que organiza.",
  club: "Mandáselo al que lleva las categorías.",
  escuela: "Etiquetá a tu profe.",
  federacion: "Compartilo con tu liga.",
  equipo: "Mandale esto a tu capitán.",
  jugador: "Etiquetá a los que juegan con vos.",
  femenino: "Etiquetá a la que arma el equipo.",
  cancha: "Etiquetá al dueño de la cancha.",
  profe: "Etiquetá a tu profe.",
  plataforma: "Etiquetá al que organiza."
};

/** Semilla estable por fecha: la misma pieza no cambia de texto entre corridas. */
function semilla(fecha) {
  return String(fecha ?? "").split("").reduce((suma, letra) => suma + letra.charCodeAt(0), 0);
}

const elegir = (lista, fecha, sal = 0) => {
  const opciones = Array.isArray(lista) ? lista : [lista];
  return opciones[(semilla(fecha) + sal) % opciones.length];
};

/**
 * Arma el texto completo. `pieza` necesita: pilar, apertura propia (opcional), promesa (opcional),
 * pregunta (opcional), modelo y cta.
 */
export function textoDePublicacion(pieza) {
  const pilar = pieza.pilar ?? "plataforma";
  const fecha = pieza.fecha;
  const apertura = pieza.apertura ?? elegir(APERTURAS[pilar] ?? APERTURAS.plataforma, fecha);
  const confirmacion = elegir(CONFIRMACIONES[pilar] ?? CONFIRMACIONES.plataforma, fecha, 1);
  const promesa = pieza.promesa ?? elegir(PROMESAS[pilar] ?? PROMESAS.plataforma, fecha);
  const pregunta = pieza.pregunta ?? elegir(PREGUNTAS[pilar] ?? PREGUNTAS.plataforma, fecha);
  const invitacion = elegir(INVITACIONES[pilar] ?? INVITACIONES.plataforma, fecha, 2);

  return [
    apertura,
    confirmacion,
    promesa,
    /* El modelo, siempre junto al sello: qué es gratis y qué no. */
    pieza.modelo ?? "",
    pregunta,
    `${pieza.cta}. El enlace está en el primer comentario.`,
    invitacion,
    pieza.hashtags ?? ""
  ]
    .filter(Boolean)
    .join("\n\n");
}

/** El primer comentario: dato práctico, enlace y una pregunta corta para abrir la conversación. */
export function primerComentario(pieza, enlace) {
  const pilar = pieza.pilar ?? "plataforma";
  const practico = elegir(PRACTICOS[pilar] ?? PRACTICOS.plataforma, pieza.fecha);
  const pregunta = elegir(PREGUNTAS[pilar] ?? PREGUNTAS.plataforma, pieza.fecha, 3);
  return `${practico}\n\n${pregunta}\n${enlace}`;
}
