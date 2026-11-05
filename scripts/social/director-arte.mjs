/**
 * EL DIRECTOR DE ARTE (22/10/2026 · actualizado 2026).
 *
 * Un generador de imágenes no sabe de fútbol barrial argentino ni de nuestra marca. Si le pedís "fútbol"
 * devuelve estadios de Champions, camisetas con marcas y gente mirando a cámara. Este módulo arma la
 * directiva completa antes de llamar a la IA: qué escena, con qué luz, con qué lente, qué tiene que
 * quedar fuera del cuadro y qué se repite para que la serie se vea de la misma mano.
 *
 * Cuatro mundos visuales de alto impacto:
 *   a) Noches de torneo bajo reflectores LED potentes sobre césped sintético vibrante.
 *   b) Atardeceres dorados (golden hour) con contraluz nítido sobre tribunas y canchas de club.
 *   c) Acción y épica deportiva (atajadas en el ángulo, festejos de gol con euforia, barridas limpias).
 *   d) El tercer tiempo y comunidad (asado de club, cantina, entrega de copas y medallas).
 *
 * Dos reglas que no se negocian:
 *   1. Nada de texto en la imagen. Ni carteles, ni banderas con letras, ni pantallas legibles.
 *      El texto lo pone nuestro compositor, donde se lee y donde controlamos el mensaje.
 *   2. Nada de marcas. Ni escudos, ni sponsors, ni indumentaria identificable.
 *
 * La variedad también se dirige: lente, hora, mundo visual y ángulo rotan según la fecha/semilla,
 * para que dos publicaciones seguidas no parezcan la misma foto con distinto texto.
 */

const PROHIBIDO =
  "no text, no letters, no words, no numbers, no logos, no brand marks, no watermarks, no signage, " +
  "no readable screens, no club crests, no sponsor patches, no advertising boards";

/**
 * 4 Mundos visuales de alto impacto para fútbol barrial y torneos amateurs.
 */
const MUNDOS_VISUALES = [
  {
    clave: "noche-led",
    setting:
      "night tournament match at a modern neighborhood amateur football facility in Córdoba, Argentina, illuminated by powerful high-intensity LED floodlights, atmospheric night haze, lush vibrant green turf under crisp white light, dark sky contrast, perimeter safety netting and excited fans on sidelines",
    luz: "crisp night lighting under powerful LED stadium floodlights, high contrast, clean illuminated pitch, dramatic light beams",
    look: "hyper-realistic night sports photography, intense contrast, deep blacks and vibrant illuminated green grass, sharp authentic details, no artificial studio gloss"
  },
  {
    clave: "golden-hour",
    setting:
      "late afternoon golden hour at a scenic neighborhood football club in Córdoba, Argentina, warm sunflare and long dramatic shadows across the well-kept pitch, rustic brick clubhouse, wooden stand in background, sunlit airborne dust particles",
    luz: "warm golden hour backlighting, dramatic rim light on silhouettes, golden sun flare at the edge of the frame, long warm shadows",
    look: "cinematic warm documentary sports photography, rich amber tones, organic 35mm film character, sharp backlight definition"
  },
  {
    clave: "accion-epica",
    setting:
      "epic championship match moment in an amateur tournament in Córdoba, Argentina, electric pitch atmosphere, dynamic turf spray, goalmouth drama, passionate sidelines and intense competitive energy",
    luz: "dynamic daylight sports action lighting, sharp fast-shutter freeze on moving bodies and rising chalk dust, high definition clarity",
    look: "dynamic sports documentary, decisive instant captured mid-action, raw athletic emotion, explosive motion clarity, authentic sweat and grit"
  },
  {
    clave: "tercer-tiempo",
    setting:
      "traditional Argentine amateur club 'tercer tiempo' community celebration in Córdoba, Argentina, lively club canteen and barbecue area (asado), rustic wooden tables, trophy and medals display on side table, warm celebratory neighborhood atmosphere",
    luz: "warm ambient clubhouse lighting mixed with late sunset glow, cozy string lights and glowing grill embers in the background",
    look: "warm candid documentary photo, genuine authentic joy and camaraderie, neighborhood pride, unposed celebratory moments"
  }
];

/** Escenas por tema. Cada una describe qué pasa, no qué se dice. */
const ESCENAS = {
  clasico: [
    "two amateur teams facing each other at the center circle before kickoff under powerful LED floodlights, players staring with fierce determination, referee between them",
    "euphoric goal celebration in a neighborhood derby, players jumping into a passionate group hug near the corner flag during golden hour sunset",
    "goalkeeper diving in full stretch making an athletic fingertip save near the top corner during a high-stakes derby match",
    "two team captains shaking hands with mutual respect at midfield under bright night lights, teammates behind them",
    "packed neighborhood stand seen from the touchline, supporters cheering and leaning on the railing, match action blurred in front"
  ],
  lesion: [
    "a player sitting on the green grass holding the back of his thigh, teammates kneeling attentively around him, physio arriving with medical bag",
    "a player resting on the sideline bench with an ice bag on the knee while the evening match continues with vibrant floodlights behind",
    "a substitute player warming up dynamically on the touchline, bib in hand, intently watching the tactical play on the pitch",
    "team captain helping an injured teammate walk toward the bench with arm over shoulder, true sportsmanship"
  ],
  fichaje: [
    "a new player arriving at an amateur football club with a sports bag, coach welcoming him with a warm handshake at golden hour morning light",
    "a coach and a player discussing match tactics beside the pitch, clipboard in hand, training drills active in the background",
    "neat row of plain solid-color shirts hanging in an authentic club changing room, clean boots lined up on the wooden bench",
    "new squad member jogging onto the vibrant turf for his first team training under the morning sun"
  ],
  seleccion: [
    "a squad huddled tight with arms linked over shoulders in the center circle, captain speaking with passion, dramatic golden hour backlight",
    "championship trophy and medal presentation at the club, players laughing and cheering with arms raised in victory",
    "players in a disciplined line executing a fast-paced warm-up drill, coach watching attentively with arms crossed, long sunset shadows",
    "post-match team celebration around the club barbecue area, players proudly wearing participation medals and sharing laughter"
  ],
  arbitraje: [
    "a referee with whistle in mouth raising a firm hand to explain a call to two listening team captains under bright floodlights",
    "a referee writing carefully in a small match notebook on the touchline while players wait respectfully at a distance",
    "a linesman running along the touchline with flag lowered, fast match action unfolding dynamically in the background",
    "referee and two captains conducting the pre-match coin toss at the center circle under clear skies"
  ],
  lluvia: [
    "a covered synthetic pitch at night during a rainstorm, powerful floodlights reflecting on the wet vibrant green turf, atmospheric rain mist outside the roof",
    "players warming up with high energy under the pavilion roof while rain drips from the awning, breath visible in the cool air",
    "an empty wet pitch at dusk with rain reflections along the white boundary lines, one football resting cleanly near the penalty spot"
  ],
  comunidad: [
    "traditional Argentine club 'tercer tiempo' asado with teammates and families gathered around wooden canteen tables after the match",
    "team captain holding up a tournament trophy surrounded by celebrating teammates at the clubhouse patio",
    "players sharing cold drinks and conversation by the club grill after a hard-fought match, medals hanging from bags"
  ],
  generico: [
    "high-intensity amateur tournament match on vibrant green turf, player executing a clean sliding tackle with ball flying forward",
    "striker leaping high to connect a powerful header towards goal, dramatic low-angle perspective against the afternoon sky",
    "coach giving enthusiastic halftime instructions to the huddled squad, water bottles and tactical board on the grass",
    "goalkeeper punching the ball clear over attacking players inside the crowded six-yard box under bright stadium lights",
    "post-match celebration at the club canteen, players cheering and sharing an asado dinner under warm clubhouse lights"
  ]
};

const LENTES = [
  "35mm documentary lens",
  "50mm prime sports lens",
  "85mm portrait lens",
  "24mm wide angle sports lens",
  "135mm telephoto action lens",
  "70-200mm fast action lens"
];

const LUCES = [
  "crisp night lighting under powerful LED stadium floodlights, high contrast",
  "late afternoon golden hour light, long dramatic shadows and warm sunflare",
  "bright clear daylight with crisp athletic definition and high contrast",
  "overcast soft daylight, rich natural colors and even skin tones",
  "backlit sunset glow with golden rim lighting on players' silhouettes",
  "warm clubhouse evening glow with ambient tungsten lights"
];

const ANGULOS = [
  "eye level documentary perspective",
  "low angle from the grass, looking up dynamically",
  "slightly elevated three-quarter angle from the sideline stand",
  "behind the subject, over the shoulder action angle",
  "close tracking shot at pitch level"
];

/** Elige con la fecha y una semilla, para que la serie cambie pero sea reproducible. */
function elegir(lista, semilla, sal) {
  return lista[Math.abs(semilla + sal) % lista.length];
}

/**
 * Elige el mundo visual según el contexto/tema o rotación determinista por semilla.
 */
function resolverMundoVisual(tema = "", semilla = 0) {
  const t = String(tema).toLowerCase();
  if (t.includes("noche") || t.includes("futsal") || t.includes("luz") || t.includes("luces") || t.includes("led")) {
    return MUNDOS_VISUALES[0]; // nocheLed
  }
  if (t.includes("tarde") || t.includes("atardecer") || t.includes("calor") || t.includes("sol") || t.includes("golden")) {
    return MUNDOS_VISUALES[1]; // goldenHour
  }
  if (t.includes("clasico") || t.includes("final") || t.includes("gol") || t.includes("accion") || t.includes("partido") || t.includes("atajada")) {
    return MUNDOS_VISUALES[2]; // accionEpica
  }
  if (t.includes("comunidad") || t.includes("asado") || t.includes("tercer") || t.includes("premio") || t.includes("copa") || t.includes("festejo")) {
    return MUNDOS_VISUALES[3]; // tercerTiempo
  }
  return MUNDOS_VISUALES[Math.abs(semilla) % MUNDOS_VISUALES.length];
}

/**
 * Arma la directiva completa.
 *
 * @param {object} opciones
 * @param {string} opciones.tema    clave del tema del día (clasico, lesion, lluvia, ...)
 * @param {string} opciones.momento texto libre para sumar contexto (opcional)
 * @param {number} opciones.semilla número para variar lente, luz y ángulo
 * @param {string} opciones.genero  mujeres | hombres | mixto
 */
export function construirPrompt({ tema = "generico", momento = "", semilla = 0, genero = "mixto" }) {
  const escenas = ESCENAS[tema] ?? ESCENAS.generico;
  const escena = elegir(escenas, semilla, 1);
  const lente = elegir(LENTES, semilla, 2);
  const luz = elegir(LUCES, semilla, 3);
  const angulo = elegir(ANGULOS, semilla, 4);
  const mundo = resolverMundoVisual(tema, semilla);

  const quienes =
    genero === "mujeres"
      ? "adult women amateur football players only, no men in the frame"
      : genero === "hombres"
        ? "adult men amateur football players"
        : "adult men and women amateur football players together";

  const prompt = [
    "Hyperrealistic documentary sports photograph, vertical 4:5.",
    `Scene: ${escena}.`,
    `Setting: ${mundo.setting}.`,
    `People: ${quienes}. Authentic amateur athletes with real athletic emotion, natural skin texture, visible athletic effort and sweat, clean solid-color unbranded kits.`,
    momento ? `Mood: ${momento}.` : "",
    `Camera: ${lente}, ${angulo}, shallow depth of field, natural organic film grain, ${luz || mundo.luz}.`,
    `Look: candid and unposed, caught mid-action, ${mundo.look}.`,
    "Framing: vertical composition. Keep every head and face fully inside the frame with space above; nothing important near the top, bottom or side edges; no cropped skulls or half faces.",
    `Strictly excluded: ${PROHIBIDO}.`,
    "If any text or logo would appear, replace it with plain unmarked surfaces."
  ]
    .filter(Boolean)
    .join(" ");

  return { prompt, escena, lente, luz, angulo };
}

/* Planos (25/10/2026).
   Ahora son ocho encuadres distintos de verdad, de la escena general al detalle. La clave de escena
   rota cada tres planos y el encuadre cada ocho, así que las primeras veinticuatro combinaciones son
   únicas. Misma luz y misma lente para que la serie se lea como una campaña y no como fotos sueltas. */
const PLANOS = [
  "wide establishing shot, the whole dynamic scene in frame, rich environmental context visible",
  "tight detail shot, dynamic action focus, boots striking the ball or goalkeeper gloves, shallow depth of field",
  "mid-action shot, explosive athletic movement, slight motion blur, the decisive peak instant",
  "low angle shot from grass level, player towering dynamically over the frame, sky and floodlights behind",
  "over-the-shoulder shot, foreground player out of focus, dynamic match action beyond",
  "profile shot from the sideline, athlete in sharp profile, compressed background atmosphere",
  "environmental portrait, subject focused and looking off frame, three quarter athletic stance",
  "wide shot from behind, players walking together toward the pitch or trophy table, backs to camera"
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
  const mundo = resolverMundoVisual(brief.tema ?? "", semilla + plano * 3);

  const quienes =
    genero === "mujeres"
      ? "adult women amateur football players only, no men in the frame"
      : genero === "hombres"
        ? "adult men amateur football players"
        : "adult men and women amateur football players together";

  const hecho = brief.hecho && brief.tema !== "normal" ? `Subliminal context (never written in the frame): ${brief.hecho}.` : "";

  const prompt = [
    "Hyperrealistic documentary sports photograph, vertical 4:5.",
    `Scene: ${clave}.`,
    hecho,
    `Setting: ${mundo.setting}.`,
    `People: ${quienes}. Authentic amateur players with genuine athletic passion, natural skin texture, visible effort, solid-color unbranded kits.`,
    `Shot: ${PLANOS[plano % PLANOS.length]}.`,
    `Camera: ${lente}, ${angulo}, ${luz || mundo.luz}.`,
    `Look: candid and unposed, 35mm film character, natural grain, ${mundo.look}.`,
    "Framing: vertical composition. Keep every head and face fully inside the frame with space above; nothing important near the top, bottom or side edges.",
    `Strictly excluded: ${PROHIBIDO}.`,
    "If any text or logo would appear, replace it with plain unmarked surfaces."
  ]
    .filter(Boolean)
    .join(" ");

  return { prompt, clave, lente, luz, angulo, plano };
}
