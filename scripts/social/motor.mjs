/**
 * MOTOR DE CONTENIDO — MODELO CORREGIDO (21/10/2026).
 *
 * CORRECCIÓN DE FONDO: "organizador" no es sinónimo de "club". Un organizador es quien arma el
 * torneo, y puede ser un club, una escuela, un profesor, una federación o una cancha. Todos ellos
 * pueden tener equipos, y los equipos existen dentro de cualquiera de esos organizadores. Mezclarlos
 * hace que la comunicación le hable a uno solo y deje afuera al resto.
 *
 * CLUB ≠ EQUIPO. El club es la institución; el equipo es el plantel que juega. Un club tiene\n * varios equipos (por categoría), y un equipo puede existir sin club. El escudo y el plantel son del\n * equipo; las categorías y la sede son del club.\n *\n * Pilares: organizador, club, escuela, federación, equipo, jugador, femenino, cancha, profe y
 * plataforma. Cada pieza es PILAR × ÁNGULO × VARIANTE, con firma en el historial para no repetir.
 *
 * Técnicas de persuasión que se usan, sin inventar datos: especificidad (30 segundos, sin planillas),
 * contraste antes/después, pérdida (lo que se pierde por seguir en el cuaderno), humor, curiosidad y
 * habla directa. Nunca cifras falsas ni testimonios inventados.
 */

import { EXTRA } from "./angles-extra.mjs";
import { sanear } from "./lenguaje.mjs";

/* Los cinco tipos de organizador que existen en la app: club, escuela, profe, federación y cancha.
   Para todos ellos organizar es gratis, y eso tiene que verse en la pieza. */
export const TIPOS_ORGANIZADOR = ["club", "escuela", "profe", "federacion", "cancha"];

export function prng(semilla) {
  let a = semilla >>> 0;
  return function siguiente() {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const elegir = (rng, lista) => lista[Math.floor(rng() * lista.length) % lista.length];

export const PILARES = {
  organizador: {
    etiqueta: "PARA EL QUE ORGANIZA",
    paleta: "verde",
    angulos: [
      {
        clave: "fixture",
        titulares: ["Cargás los equipos\ny el fixture sale solo", "El fixture dejó\nde ser una tarde"],
        bajadas: [
          "Elegís formato y equipos: las fechas y los cruces aparecen armados.",
          "Se terminó la planilla con renglones tachados y el primo que no vino."
        ]
      },
      {
        clave: "planilla",
        titulares: ["La planilla del partido\nsin papel", "Goles y tarjetas\ndesde la cancha"],
        bajadas: [
          "El que dirige carga el resultado desde el celular y la tabla se actualiza.",
          "Sin parte por audio ni foto del cuaderno: queda registrado y firmado."
        ]
      },
      {
        /* Sin "sorteo" ni "bolillero": Meta lo leía como juego de azar y bloqueaba la publicación.
           Clave propia: antes decía "fixture" igual que el ángulo de arriba, y como la firma es
           pilar|angulo, los ocho textos de este ángulo pisaban los del otro y quedaba inalcanzable. */
        clave: "grupos",
        titulares: ["El fixture,\narmado en un rato", "Los grupos,\nasignados solos"],
        bajadas: [
          "Cargás los equipos y el sistema arma el fixture: todos ven lo mismo.",
          "Se termina el reparto a mano y la discusión de siempre."
        ]
      }
    ]
  },

  club: {
    etiqueta: "PARA EL CLUB",
    paleta: "azul",
    angulos: [
      {
        clave: "categorias",
        titulares: ["Un club,\ncinco categorías", "Cada categoría\ncon su tabla"],
        bajadas: [
          "Cada categoría con sus equipos y su tabla, sin planteles mezclados.",
          "El club administra todo desde un lugar, no desde cinco teléfonos."
        ]
      },
      {
        /* El escudo y el plantel son del EQUIPO, no del club. Acá se habla de lo que sí es del club:
           la institución que contiene a varios equipos. */
        clave: "institucional",
        titulares: ["El club ordena,\nlos equipos juegan", "Un club,\nmuchos equipos"],
        bajadas: [
          "Cada equipo con su plantel y su categoría, todos bajo el mismo club.",
          "El club deja de ser una lista de grupos sueltos: cada equipo sabe dónde está."
        ]
      }
    ]
  },

  escuela: {
    etiqueta: "PARA LA ESCUELA",
    paleta: "dorado",
    angulos: [
      {
        clave: "escuelita",
        titulares: ["La escuelita\ntambién juega torneo", "Los pibes merecen\ntabla y fixture"],
        bajadas: [
          "Categorías por edad, fixture ordenado y resultados que las familias pueden ver.",
          "Se terminó el cuaderno con los horarios: cada familia ve cuándo juega su hijo."
        ]
      },
      {
        clave: "familias",
        titulares: ["Que las familias\nvean la tabla", "El sábado de la escuelita,\nordenado"],
        bajadas: [
          "Un link para compartir con las familias: categoría, hora y cancha.",
          "Sin grupos de WhatsApp con cuarenta mensajes para saber dónde se juega."
        ]
      }
    ]
  },

  federacion: {
    etiqueta: "PARA LA FEDERACIÓN",
    paleta: "violeta",
    angulos: [
      {
        clave: "ligas",
        titulares: ["Tus clubes afiliados,\nordenados", "Una liga,\nveinte clubes,\nuna tabla"],
        bajadas: [
          "Los equipos se agrupan por club y por categoría: el orden en que la federación los mira.",
          "Inscripciones, categorías y cruces sin planillas paralelas."
        ]
      },
      {
        clave: "control",
        titulares: ["Quién juega contra quién,\nsin discutirlo", "La categoría correcta,\nsiempre"],
        bajadas: [
          "El sistema avisa si dos equipos no pueden competir en la misma categoría.",
          "Se termina el reclamo por edad a mitad de campeonato."
        ]
      }
    ]
  },

  equipo: {
    etiqueta: "PARA EL EQUIPO",
    paleta: "verde",
    angulos: [
      {
        clave: "plantel",
        titulares: ["Invitá al plantel\ncon un link", "El plantel se carga\nsolo"],
        bajadas: [
          "Mandás el link al grupo y cada jugador completa sus datos.",
          "Se terminó la lista del cuaderno que nadie actualiza."
        ]
      },
      {
        clave: "vacio",
        titulares: ["El grupo tiene 47 mensajes\ny nadie sabe la hora", "«¿A qué hora\nera?»\n— todos, siempre"],
        bajadas: [
          "El equipo ve el próximo partido, la cancha y la hora en un solo lugar.",
          "Funciona para cualquier equipo, sea de un club, una escuela o una federación."
        ]
      }
    ]
  },

  jugador: {
    etiqueta: "PARA EL JUGADOR",
    paleta: "menta",
    angulos: [
      {
        clave: "perfil",
        titulares: ["Tu historial,\nno tu memoria", "Los goles quedan,\nno se discuten"],
        bajadas: [
          "Cada partido deja tu planilla: goles, tarjetas y minutos.",
          "Tu ficha se arma sola con lo que se carga en cada fecha."
        ]
      },
      {
        clave: "ver",
        titulares: ["Mirá tu partido\nen vivo", "Tu familia puede\nverte jugar"],
        bajadas: [
          "La transmisión sale con marcador y reloj, y queda guardada.",
          "Le mandás el link a quien quieras: no hace falta instalar nada."
        ]
      }
    ]
  },

  femenino: {
    etiqueta: "FÚTBOL FEMENINO",
    paleta: "magenta",
    angulos: [
      {
        clave: "torneo",
        titulares: ["El femenino\ntambién tiene tabla", "Torneo femenino\ncon fixture propio"],
        bajadas: [
          "Categorías, fechas y tabla como cualquier torneo. Sin pedirlo prestado.",
          "Se organiza igual de fácil que el masculino, con las mismas herramientas."
        ]
      },
      {
        clave: "lugar",
        titulares: ["Acá se juega\nfútbol femenino", "Las pibas juegan,\ny se ve"],
        bajadas: [
          "Canchas, horarios y torneos femeninos en el mismo lugar.",
          "Si organizás fútbol femenino, el torneo se arma en minutos."
        ]
      }
    ]
  },

  cancha: {
    etiqueta: "PARA EL DUEÑO DE CANCHA",
    paleta: "menta",
    angulos: [
      {
        clave: "reserva",
        titulares: ["Que te reserven\nsin llamarte", "Se terminó el\n«te aviso si se libera»"],
        bajadas: [
          "El jugador elige día y hora sobre lo que de verdad está libre.",
          "Vos aceptás desde el panel y el turno queda marcado alquilado."
        ]
      },
      {
        clave: "precios",
        titulares: ["Cada formato,\nsu precio", "F5, F7 y F11\ncon precio propio"],
        bajadas: [
          "Cada formato con su precio y su duración real de turno.",
          "El jugador ve el precio antes de pedir, sin preguntar por privado."
        ]
      }
    ]
  },

  profe: {
    etiqueta: "PARA EL PROFESOR",
    paleta: "violeta",
    angulos: [
      {
        clave: "perfil",
        titulares: ["Tu perfil de profe,\ncon un link", "Que te encuentren\npara entrenar"],
        bajadas: [
          "Perfil público con especialidad, zona y contacto directo.",
          "Se comparte en historias y estados, sin depender del boca en boca."
        ]
      },
      {
        clave: "alumnos",
        titulares: ["Más alumnos,\nmenos difusión", "El profe que\naparece primero"],
        bajadas: [
          "Aparecés en el directorio de profesores, ordenado por zona.",
          "El que busca entrenar en tu barrio te encuentra sin pagar publicidad."
        ]
      }
    ]
  },

  plataforma: {
    etiqueta: "TODO EN UN LUGAR",
    paleta: "dorado",
    angulos: [
      {
        clave: "todo",
        titulares: ["Del fixture al\nturno del sábado", "Torneo, equipo,\ncancha y transmisión"],
        bajadas: [
          "Organizás el torneo, cargás el plantel, reservás la cancha y transmitís.",
          "Lo que antes eran cinco herramientas y un cuaderno, ahora es una pantalla."
        ]
      },
      {
        clave: "quien",
        titulares: ["Si organizás fútbol,\nesto es para vos", "Club, escuela, profe,\nfederación o cancha"],
        bajadas: [
          "Cinco formas de organizar fútbol, un solo lugar para hacerlo.",
          "No importa desde dónde organices: los equipos y los torneos van adentro."
        ]
      }
    ]
  }
};

/* Los ángulos extra se suman acá: el archivo de pilares queda legible y las ampliaciones viven
   aparte, sin tocar lo que ya funciona. */
for (const [pilar, angulos] of Object.entries(EXTRA)) {
  if (PILARES[pilar]) PILARES[pilar].angulos.push(...angulos);
}

import { CTAS_EXTRA, TITULARES_EXTRA } from "./copy-extra.mjs";

const CTAS = {
  organizador: ["Publicá tu torneo", "Armá el fixture"],
  club: ["Sumá tu club", "Ordená tus categorías"],
  escuela: ["Sumá tu escuela", "Armá el torneo"],
  federacion: ["Sumá tu liga", "Ordená tus clubes"],
  equipo: ["Creá tu equipo", "Invitá al plantel"],
  jugador: ["Mirá tu partido", "Creá tu perfil"],
  femenino: ["Armá el torneo femenino", "Sumate"],
  cancha: ["Sumá tu cancha", "Mirá las canchas"],
  profe: ["Creá tu perfil", "Publicá tus clases"],
  plataforma: ["Entrá a fulbitoarena.com.ar", "Descargá la app"]
};

/* MÁS COPY, MÁS ESPACIO (27/10/2026).
 *
 * Con 2 titulares y 2 CTA por ángulo, cada ángulo daba 8 piezas y el total era 440. A los 173 días de
 * historial el banco se agota y el motor recicla: un titular repetido es una publicación repetida.
 *
 * `copy-extra.mjs` suma un tercer titular a cada uno de los 55 ángulos y dos CTA por pilar. La cuenta
 * pasa a 55 × 3 titulares × 2 bajadas × 4 CTA = 1.320 combinaciones. Se inyecta acá, en memoria, para
 * no tocar las 55 estructuras del archivo de datos: si algo sale mal, se borra este bloque y vuelve.
 */
for (const [pilar, datos] of Object.entries(PILARES)) {
  for (const angulo of datos.angulos) {
    const extra = TITULARES_EXTRA[`${pilar}|${angulo.clave}`];
    if (extra?.length) angulo.titulares.push(...extra);
  }
  const ctas = CTAS_EXTRA[pilar];
  if (ctas?.length) CTAS[pilar].push(...ctas);
}

const DESTINOS = {
  organizador: "/app/torneos",
  club: "/app/club",
  escuela: "/app/equipos",
  federacion: "/app/equipos",
  equipo: "/app/equipos",
  jugador: "/app/inicio",
  femenino: "/app/torneos",
  cancha: "/app/canchas",
  profe: "/app/profes",
  plataforma: "/app/inicio"
};

const firma = (pilar, angulo, variante) => `${pilar}|${angulo}|${variante}`;

export function combinacionesDisponibles() {
  let total = 0;
  for (const [pilar, datos] of Object.entries(PILARES)) {
    for (const angulo of datos.angulos) total += angulo.titulares.length * angulo.bajadas.length * CTAS[pilar].length;
  }
  return total;
}

export function generarPieza({
  rng,
  usadas = new Set(),
  pilarPreferido = null,
  evitarPilares = new Set(),
  evitarAngulos = new Set(),
  evitarTitulares = new Set(),
  ocasion = null
}) {
  const preferido = pilarPreferido && !evitarPilares.has(pilarPreferido) ? pilarPreferido : null;
  const pilares = preferido
    ? [preferido]
    : Object.keys(PILARES).filter((clave) => !evitarPilares.has(clave));

  for (let intento = 0; intento < 400; intento += 1) {
    const pilar = elegir(rng, pilares);
    const { etiqueta, paleta, angulos } = PILARES[pilar];
    /* El calendario filtra: un ángulo escrito para fin de año no sale en abril, y uno genérico no
       reemplaza al de la ocasión cuando la fecha corresponde. */
    const permitidos = angulos.filter((a) => !a.ocasion || a.ocasion === ocasion?.clave);
    const conOcasion = permitidos.filter((a) => a.ocasion === ocasion?.clave);
    const bolsa = conOcasion.length && rng() < 0.7 ? conOcasion : permitidos.length ? permitidos : angulos;
    const angulo = elegir(rng, bolsa);
    const variante = {
      titular: Math.floor(rng() * angulo.titulares.length),
      bajada: Math.floor(rng() * angulo.bajadas.length),
      cta: Math.floor(rng() * CTAS[pilar].length),
      layout: Math.floor(rng() * 3)
    };

    const id = firma(pilar, angulo.clave, `${variante.titular}.${variante.bajada}.${variante.cta}`);
    if (usadas.has(id)) continue;
    if (evitarAngulos.has(`${pilar}|${angulo.clave}`)) continue;

    const titular = angulo.titulares[variante.titular];
    if (evitarTitulares.has(titular.replace(/\n/g, " ").toLowerCase())) continue;

    /* LA ENVOLTURA TIENE QUE TENER QUE VER. Un sticker de cumpleaños sobre un titular de sorteo
       se lee como un error de armado. Solo se envuelve cuando el ángulo fue escrito para esa ocasión,
       o cuando la ocasión es una temporada que abarca cualquier tema (cierre de año, arranque,
       vacaciones, primavera). */
    const temporadas = ["findeaño", "inicio-temporada", "vacaciones-invierno", "primavera"];
    const envolver = Boolean(ocasion) && (angulo.ocasion === ocasion.clave || temporadas.includes(ocasion.clave));
    const ctaDeOcasion = envolver && ["cancha", "jugador", "femenino", "equipo", "plataforma"].includes(pilar);

    return {
      id,
      pilar,
      etiqueta,
      paleta,
      angulo: angulo.clave,
      ocasion: ocasion?.clave ?? null,
      layout: ["arriba", "centro", "banda"][variante.layout],
      titular: sanear(titular),
      bajada: sanear(angulo.bajadas[variante.bajada]),
      cta: sanear(ctaDeOcasion ? ocasion.cta : CTAS[pilar][variante.cta]),
      kicker: envolver ? ocasion.kicker : etiqueta,
      /* GRATIS PARA EL QUE ORGANIZA: no es un adorno ni una promoción ocasional, es la razón
         principal para probar la app. En los cinco tipos de organizador va siempre. */
      /* EL MODELO, DICHO BIEN: organizar es gratis para club, escuela, profe, federación y cancha.
         El que paga es el equipo, con su inscripción. Un "GRATIS" suelto hacía creer que todo era
         gratis y después el equipo se encontraba con un costo. */
      sticker: envolver
        ? ocasion.sticker
        : TIPOS_ORGANIZADOR.includes(pilar)
          ? "ORGANIZÁ GRATIS"
          : null,
      brief: envolver ? ocasion.brief : null,
      destino: DESTINOS[pilar]
    };
  }

  return null;
}
