/**
 * EL DIRECTOR DE ARTE (22/10/2026).
 *
 * Un generador de imágenes no sabe de fútbol barrial argentino ni de nuestra marca. Si le pedís "fútbol"
 * devuelve estadios de Champions, camisetas con marcas y gente mirando a cámara. Este módulo arma la
 * directiva completa antes de llamar a la IA: qué escena, con qué luz, con qué lente, qué tiene que
 * quedar fuera del cuadro y qué se repite para que la serie se vea de la misma mano.
 *
 * Dos reglas que no se negocian:
 *   1. Nada de texto en la imagen. Ni carteles, ni banderas con letras, ni pantallas legibles.
 *      El texto lo pone nuestro compositor, donde se lee y donde controlamos el mensaje.
 *   2. Nada de marcas. Ni escudos, ni sponsors, ni indumentaria identificable.
 *
 * La variedad también se dirige: lente, hora y ángulo rotan según la fecha, para que dos publicaciones
 * seguidas no parezcan la misma foto con distinto texto.
 */

const PROHIBIDO =
  "no text, no letters, no words, no numbers, no logos, no brand marks, no watermarks, no signage, " +
  "no readable screens, no club crests, no sponsor patches, no advertising boards";

/** Escenas por tema. Cada una describe qué pasa, no qué se dice. */
const ESCENAS = {
  clasico: [
    "two amateur teams facing each other at the center circle before kickoff, players staring, referee between them",
    "packed neighborhood stand seen from the touchline, supporters leaning on the railing, match blurred in front",
    "two captains shaking hands at midfield, teammates behind them, tension before a derby"
  ],
  lesion: [
    "a player sitting on the grass holding the back of his thigh, teammates kneeling around him, physio arriving",
    "a player stretched on the sideline while the match continues blurred behind, ice bag on the knee",
    "a substitute warming up alone on the touchline, bib in hand, watching the pitch"
  ],
  fichaje: [
    "a new player arriving at a small club with a sports bag, coach greeting him at the gate, morning light",
    "a coach and a player talking beside the pitch, clipboard in hand, others training blurred behind",
    "a row of plain shirts hanging in a simple changing room, boots lined up on the bench"
  ],
  seleccion: [
    "a squad huddled tight with arms over shoulders, captain speaking in the middle, evening light",
    "players in a line doing a warm-up drill, coach watching with arms crossed, long shadows",
    "a group photo pose broken into laughter, players pushing each other, pitch behind"
  ],
  arbitraje: [
    "a referee with a whistle explaining something to two players, both listening, hand raised",
    "a referee writing in a small notebook on the sideline, players waiting at a distance",
    "a linesman running along the touchline, flag down, match blurred in the background"
  ],
  lluvia: [
    "a covered synthetic pitch at night, rain falling outside the roof, floodlights reflecting on wet turf",
    "players warming up under a roof while water drips from the edge, breath visible, cold light",
    "an empty wet pitch at dusk with puddles between the lines, one ball resting near the spot"
  ],
  generico: [
    "an amateur football match in a neighborhood pitch, players competing for the ball, dust in the air",
    "a coach talking to a group of players at halftime, water bottles and bibs on the ground",
    "a player tying his boots on a low wall beside the pitch, bag and ball next to him"
  ]
};

const LENTES = ["35mm documentary lens", "50mm lens", "85mm lens", "24mm wide angle", "135mm lens"];
const LUCES = [
  "late afternoon golden light, long shadows",
  "overcast soft light, muted colors",
  "night under warm floodlights, deep shadows",
  "cold early morning light, light mist",
  "backlit at sunset, flare at the edge of the frame"
];
const ANGULOS = ["eye level", "low angle from the grass", "slightly above, from the stand", "behind the subject, over the shoulder"];

/** Elige con la fecha y una semilla, para que la serie cambie pero sea reproducible. */
function elegir(lista, semilla, sal) {
  return lista[Math.abs(semilla + sal) % lista.length];
}

/**
 * Arma la directiva completa.
 *
 * @param {object} opciones
 * @param {string} opciones.tema    clave del tema del día (clasico, lesion, lluvia, ...)
 * @param {string} opciones.momento texto libre para sumar contexto (opcional)
 * @param {number} opciones.semilla número para variar lente, luz y ángulo
 */
export function construirPrompt({ tema = "generico", momento = "", semilla = 0, genero = "mixto" }) {
  const escenas = ESCENAS[tema] ?? ESCENAS.generico;
  const escena = elegir(escenas, semilla, 1);
  const lente = elegir(LENTES, semilla, 2);
  const luz = elegir(LUCES, semilla, 3);
  const angulo = elegir(ANGULOS, semilla, 4);
  const quienes =
    genero === "mujeres"
      ? "adult women players only, no men in the frame"
      : genero === "hombres"
        ? "adult men players"
        : "adult men and women players together";

  const prompt = [
    "Hyperrealistic documentary sports photograph, vertical 4:5.",
    `Scene: ${escena}.`,
    "Setting: amateur neighborhood football in Córdoba, Argentina. Modest pitch, worn grass or cracked concrete, chain-link fence, simple houses and power lines in the distance, plastic chairs, real people of all ages.",
    `People: ${quienes}. Ordinary amateurs, not professional athletes. Real skin texture, sweat, mud on socks, tired faces, mismatched plain kits in solid colors.`,
    momento ? `Mood: ${momento}.` : "",
    `Camera: ${lente}, ${angulo}, shallow depth of field, natural grain, ${luz}.`,
    "Look: candid and unposed, caught mid-action, 35mm film character, no studio lighting, no retouching gloss.",
    "Framing: vertical composition. Keep every head and face fully inside the frame with space above; nothing important near the top, bottom or side edges; no cropped skulls or half faces.",
    `Strictly excluded: ${PROHIBIDO}.`,
    "If any text or logo would appear, replace it with plain unmarked surfaces."
  ]
    .filter(Boolean)
    .join(" ");

  return { prompt, escena, lente, luz, angulo };
}

/* Planos (25/10/2026).
   Antes eran tres, porque la pieza solo necesitaba tres imágenes: portada y dos láminas. Cuando cada
   red pasó a llevar su propia foto (ver `fotos-redes.mjs`) hicieron falta más, y no alcanza con
   repetir el mismo encuadre con otra semilla: salen fotos casi iguales y el feed lo nota.
   Ahora son ocho encuadres distintos de verdad, de la escena general al detalle. La clave de escena
   rota cada tres planos y el encuadre cada ocho, así que las primeras veinticuatro combinaciones son
   únicas. Misma luz y misma lente para que la serie se lea como una campaña y no como fotos sueltas. */
const PLANOS = [
  "wide establishing shot, the whole scene in frame, environmental context visible",
  "tight detail shot, hands, fabric and texture, shallow depth of field",
  "mid-action shot, bodies moving, slight motion blur, the decisive instant",
  "low angle shot from knee height, subject towering over the frame, sky behind",
  "over-the-shoulder shot, foreground shoulder out of focus, scene beyond",
  "profile shot from the sideline, body in profile, background compressed",
  "environmental portrait, subject still and looking off frame, three quarter body",
  "wide shot from behind, figures walking away toward the pitch, backs to camera"
];

/**
 * La directiva con el hecho del día adentro.
 *
 * A diferencia de `construirPrompt`, acá sí entra lo que pasó: el hecho va como clima emocional y
 * las claves visuales del brief definen la escena. El texto de la noticia nunca entra literal: se
 * insinúa con luz, ropa y terreno.
 *
 * @param {object} opciones
 * @param {object} opciones.brief   lo que devolvió `armarBrief()`
 * @param {number} opciones.plano   0 portada, 1 detalle, 2 acción
 * @param {string} opciones.genero  mujeres | hombres | mixto
 * @param {number} opciones.semilla
 */
export function construirPromptDePlano({ brief = {}, plano = 0, genero = "mixto", semilla = 0 }) {
  const claves = brief.claves?.length ? brief.claves : ESCENAS.generico;
  const clave = claves[plano % claves.length] ?? claves[0];
  const lente = elegir(LENTES, semilla, 2);
  const luz = elegir(LUCES, semilla, 3);
  const angulo = elegir(ANGULOS, semilla, 4);
  const quienes =
    genero === "mujeres"
      ? "adult women players only, no men in the frame"
      : genero === "hombres"
        ? "adult men players"
        : "adult men and women players together";

  const hecho = brief.hecho && brief.tema !== "normal" ? `Subliminal context (never written in the frame): ${brief.hecho}.` : "";

  const prompt = [
    "Hyperrealistic documentary sports photograph, vertical 4:5.",
    `Scene: ${clave}.`,
    hecho,
    "Setting: amateur neighborhood football in Córdoba, Argentina. Modest pitch, worn grass or cracked concrete, chain-link fence, simple houses and power lines in the distance, plastic chairs, real people of all ages.",
    `People: ${quienes}. Ordinary amateurs, not professional athletes. Real skin texture, sweat, mud on socks, tired faces, mismatched plain kits in solid colors.`,
    `Shot: ${PLANOS[plano % PLANOS.length]}.`,
    `Camera: ${lente}, ${angulo}, ${luz}.`,
    "Look: candid and unposed, 35mm film character, natural grain, no studio lighting, no retouching gloss.",
    "Framing: vertical composition. Keep every head and face fully inside the frame with space above; nothing important near the top, bottom or side edges.",
    `Strictly excluded: ${PROHIBIDO}.`,
    "If any text or logo would appear, replace it with plain unmarked surfaces."
  ]
    .filter(Boolean)
    .join(" ");

  return { prompt, clave, lente, luz, angulo, plano };
}
