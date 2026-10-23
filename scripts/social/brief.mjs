/**
 * EL BRIEF DEL DÍA (23/10/2026).
 *
 * Es la directiva que faltaba. Antes, el mundo (clima, noticias) se convertía en una etiqueta y esa
 * etiqueta elegía una de tres escenas fijas. Acá se escribe, en un objeto chico y auditable, qué pasó,
 * qué se puede contar sin forzar y con qué tres imágenes se cuenta.
 *
 * Regla que no se negocia: el hecho entra SUBLIMINAL. La imagen insinúa (cielo cargado, vaho, sol
 * alto) y el texto vende el beneficio del organizador. Nunca se dice "hay tormenta" ni se usa la
 * noticia como gancho de ocasión.
 *
 * El brief se guarda en contenido/<fecha>/brief.json para poder revisar por qué salió cada imagen.
 */

const PUENTES = {
  lluvia: {
    pilar: "cancha",
    tono: "expectativa",
    puente: "La fecha se suspende y se avisa en la app: nadie tiene que llamar a veinte personas.",
    claves: [
      "cielo cargado sobre una cancha de barrio, luz gris",
      "charco entre las líneas de cal, pelota detenida",
      "gente con campera con capucha en la tribuna de tablones"
    ]
  },
  calor: {
    pilar: "profe",
    tono: "verano",
    puente: "Con este calor se juega de noche: horarios claros y turnos que se reservan solos.",
    claves: [
      "sol alto a plomo, sombras cortas, pasto seco",
      "botella de agua y toalla en el borde de la cancha",
      "remera empapada de sudor, piel brillante, esfuerzo real"
    ]
  },
  frio: {
    pilar: "escuela",
    tono: "invierno",
    puente: "Con este frío, el que organiza avisa por la app y no llama uno por uno.",
    claves: [
      "vaho al hablar en el borde de la cancha, luz de invierno",
      "manos en los bolsillos, campera sobre la camiseta",
      "gorro y bufanda en la tribuna, aliento visible"
    ]
  },
  viento: {
    pilar: "cancha",
    tono: "incertidumbre",
    puente: "Si el viento suspende la fecha, todos se enteran en el mismo lugar.",
    claves: [
      "bandera de esquina tensa por el viento",
      "polvo cruzando la cancha en diagonal",
      "pelota desviada en el aire, jugadores mirando arriba"
    ]
  },
  clasico: {
    pilar: "organizador",
    tono: "tensión",
    puente: "El clásico del barrio se juega con fixture y tabla, no con un grupo de WhatsApp.",
    claves: [
      "tribuna de tablones llena, todos de pie",
      "dos camisetas distintas frente a frente en el círculo central",
      "caras tensas durante la formación, sin escudos"
    ]
  },
  lesion: {
    pilar: "equipo",
    tono: "cuidado",
    puente: "La lesión se anota en el plantel y el equipo sabe con quién cuenta.",
    claves: [
      "hielo sobre una rodilla en la banca, partido desenfocado detrás",
      "kinesiólogo agachado en el borde de la cancha",
      "compañero con la mano en el hombro de un jugador sentado"
    ]
  },
  fichaje: {
    pilar: "club",
    tono: "llegada",
    puente: "El pase se carga una vez y aparece en el plantel de todas las categorías.",
    claves: [
      "bolso deportivo en el portón de un club chico, luz de mañana",
      "apretón de manos entre técnico y jugador nuevo",
      "camisetas limpias colgadas en un vestuario simple"
    ]
  },
  seleccion: {
    pilar: "femenino",
    tono: "orgullo",
    puente: "La convocatoria se arma con un link: cada jugador confirma solo.",
    claves: [
      "abrazo grupal antes de salir a la cancha, luz de tarde",
      "calentamiento en fila, sombras largas",
      "bandera sin escudo en la tribuna, gente común"
    ]
  },
  arbitraje: {
    pilar: "federacion",
    tono: "orden",
    puente: "El resultado lo carga el árbitro y la tabla se mueve sola.",
    claves: [
      "silbato en la boca, mano en alto frenando el juego",
      "libreta y lápiz en la mano, jugadores esperando lejos",
      "línea de cal siendo marcada con cal en la mano"
    ]
  },
  normal: {
    pilar: null,
    tono: "cotidiano",
    puente: "El torneo se organiza gratis y los equipos se inscriben solos.",
    claves: []
  },
  "sin-datos": {
    pilar: null,
    tono: "cotidiano",
    puente: "El torneo se organiza gratis y los equipos se inscriben solos.",
    claves: []
  }
};

/* Cuando no hay hecho, la variedad sale de acá: diez escenas de fútbol barrial que no dependen del
   día. Se eligen por fecha, así que el mismo día siempre produce el mismo brief. */
const ESCENAS_NEUTRAS = [
  ["cancha de barrio con alambrado y casas bajas al fondo", "pelota gastada sobre pasto irregular", "arco con red remendada al atardecer"],
  ["vestuario simple con camisetas colgadas", "botines y medias en el piso de cemento", "jugador atándose los botines en el cordón"],
  ["tribuna de tablones con gente de pie", "termo y mate en el borde de la cancha", "manos del técnico con la planilla"],
  ["línea de cal recién marcada", "cono naranja y pelota en el círculo central", "pizarra táctica apoyada en la pared"],
  ["grupo de jugadores estirando en ronda", "arquero acomodándose los guantes", "toalla y botella sobre el banco de suplentes"]
];

function hashFecha(fecha = "") {
  let h = 0;
  for (const c of String(fecha)) h = (h * 31 + c.charCodeAt(0)) % 100000;
  return h;
}

/**
 * @param {object} opciones
 * @param {object} opciones.contexto  lo que devolvió `leerContexto()`
 * @param {string} opciones.fecha     YYYY-MM-DD de la pieza
 * @param {string|null} opciones.pilarSugerido
 */
export function armarBrief({ contexto = {}, fecha = "", pilarSugerido = null }) {
  const tema = contexto.tema ?? "normal";
  const base = PUENTES[tema] ?? PUENTES.normal;
  const claves = base.claves.length ? base.claves : ESCENAS_NEUTRAS[hashFecha(fecha) % ESCENAS_NEUTRAS.length];

  const hecho =
    contexto.hecho ??
    contexto.titular ??
    (tema === "normal" ? "un día común de fútbol barrial" : null);

  return {
    fecha,
    tema,
    hecho,
    fuente: contexto.fuente ?? (contexto.clima ? "clima" : "sin-datos"),
    pilar: pilarSugerido ?? base.pilar ?? null,
    tono: base.tono,
    puente: contexto.puente ?? base.puente,
    sticker: contexto.sticker ?? null,
    claves
  };
}

/** El puente sirve para la primera línea del pie y para el gancho del reel, no para el titular. */
export function lineaDePuente(brief) {
  return brief?.puente ? String(brief.puente) : "";
}
