#!/usr/bin/env node
/**
 * GENERADOR DE CONTENIDO (21/10/2026)
 *
 *   node scripts/social/generar.mjs --cantidad 7
 *   node scripts/social/generar.mjs --cantidad 3 --pilar cancha --desde 2026-10-25
 *   node scripts/social/generar.mjs --cantidad 1 --rehacer        ← pisa la pieza del día a propósito
 *
 * UNA FECHA RESUELTA NO SE VUELVE A GENERAR (28/10/2026). Si el día ya tiene su pieza y sus videos en
 * disco, la corrida lo saltea. Antes no había guarda y el cron de GitHub —que se atrasa horas— volvía a
 * generar la misma fecha: el 28/10 se armaron dos piezas completas, la segunda pisó la primera en el
 * calendario y quedaron 30 MB de video huérfano. Para forzar una nueva, `--rehacer`.
 *
 * Una pieza por día, en un horario elegido por el motor de aprendizaje: al principio al azar dentro
 * de las ventanas, y con el correr de las mediciones cada vez más cerca de lo que rinde.
 *
 * No publica: deja la placa, el texto y el horario listos en `contenido/`.
 * Para cargar cómo rindió cada una: `node scripts/social/resultado.mjs --hora 07:15 --likes 12 ...`
 */

import { mkdirSync, readFileSync, readdirSync, writeFileSync, existsSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { PILARES, combinacionesDisponibles, generarPieza, prng } from "./motor.mjs";
import { diaYaResuelto } from "./dia-resuelto.mjs";
import { dibujarPieza, pieDePublicacion } from "./pantalla.mjs";
import { comentarioDePublicacion } from "./enlace.mjs";
import { hashtagsDe } from "./hashtags.mjs";
import { dibujarFoto } from "./foto.mjs";
import { ocasionPara } from "./eventos.mjs";
import { bloqueDe, elegirFranja, estadoInicial, franjasPosibles, ventanaDe } from "./aprendizaje.mjs";
import { ahoraArgentina, horaPorDelante } from "./horario.mjs";
import { VENTANA_SIN_REPETIR, elegirFoto } from "./fotos.mjs";
import { leerContexto } from "./contexto.mjs";
import { construirPrompt, construirPromptDePlano } from "./director-arte.mjs";
import { armarBrief } from "./brief.mjs";
import { elegirGancho } from "./ganchos.mjs";
import { hablar } from "./voz.mjs";
import { claveVisual, ejesDePieza, firmaDePieza, fotoDistinta } from "./firma.mjs";
import { slugDePieza } from "./slug.mjs";
import { sumarEfectosDelDia } from "./sonido.mjs";
import { dimensiones, encuadrar, generarImagen, proveedorDisponible } from "./imagen.mjs";
import { cantidadDeFotos, ordenDeGeneracion, planDeFotos, resumenDelPlan } from "./fotos-redes.mjs";
import { elegirMusica } from "./musica.mjs";
import { fraseModelo, leyendaModelo } from "./modelo.mjs";
import { sumarPistasDeJamendo } from "./jamendo.mjs";
import { execFileSync } from "node:child_process";
import { saludoPara } from "./especiales.mjs";
import { SERIE } from "./guiones.mjs";
import { elegirGuion, leerEstado as leerEstadoGuiones, registrar as registrarGuion } from "./planificador.mjs";

const aqui = dirname(fileURLToPath(import.meta.url));
const raiz = resolve(aqui, "../..");
const carpeta = join(raiz, "contenido");
const archivoHistorial = join(carpeta, "historial.json");
const archivoAprendizaje = join(carpeta, "aprendizaje.json");

function argumentos() {
  const args = process.argv.slice(2);
  const valor = (clave, porDefecto) => {
    const i = args.indexOf(`--${clave}`);
    return i >= 0 && args[i + 1] ? args[i + 1] : porDefecto;
  };
  return {
    cantidad: Number(valor("cantidad", "7")),
    formato: valor("formato", "mezcla"),
    tipo: valor("tipo", "foto"),
    pilar: valor("pilar", null),
    desde: valor("desde", null),
    semilla: Number(valor("semilla", String(Date.now() % 100000))),
    /* `--rehacer` es la única forma de pisar una fecha ya resuelta. Sin esto, la guarda de abajo
       dejaría el día viejo para siempre y no habría manera de corregir una pieza mala. */
    rehacer: args.includes("--rehacer")
  };
}

const leerJson = (ruta, porDefecto) => {
  if (!existsSync(ruta)) return porDefecto;
  try {
    return JSON.parse(readFileSync(ruta, "utf8"));
  } catch {
    return porDefecto;
  }
};

const { cantidad, formato: formatoPedido, pilar, desde, semilla, tipo: tipoPedido, rehacer } = argumentos();

if (pilar && !PILARES[pilar]) {
  console.error(`Pilar desconocido: ${pilar}. Opciones: ${Object.keys(PILARES).join(", ")}`);
  process.exit(1);
}

const historial = leerJson(archivoHistorial, []);
const estado = leerJson(archivoAprendizaje, estadoInicial());
/* LA MEMORIA DE LA FÁBRICA (22/12/2026): una entrada por día con su escena y su guion. */
const estadoGuiones = leerEstadoGuiones(join(carpeta, "guiones-usados.json"));
const usadas = new Set(historial.map((pieza) => pieza.id));
/* LAS FIRMAS QUE YA SALIERON (27/10/2026). El `id` mira tres ejes; la firma mira ocho —foto, música,
   gancho, estilos, formato, disposición y tipografía incluidos—. Una pieza con la misma firma que otra
   no es "parecida": es la misma publicación otra vez. Se corta, no se publica. */
const firmasUsadas = new Set(historial.map((pieza) => pieza.firma).filter(Boolean));
/* PARES TEXTO+FOTO QUE YA SALIERON (27/10/2026). Es el control que corre ANTES de dibujar: si la
   misma pieza vuelve a caer con la misma foto, se cambia la foto y la portada sale distinta. El
   historial lo pide a gritos: `profe|encontrable|0.1.1` con `profe-entrenador.jpg` salió tres veces. */
const visualesUsadas = new Set(
  historial.filter((p) => p.imagen).map((p) => claveVisual(p.id, p.imagen))
);
/* Fotos de las últimas piezas: no se repiten mientras sigan en la ventana. Ver otos.mjs. */
let fotosRecientes = historial.slice(-VENTANA_SIN_REPETIR).map((p) => p.imagen).filter(Boolean);
/* Se completa después de definir GENERO, más abajo. */
let generosRecientes = [];
const titularesUsados = new Set(
  historial.map((pieza) => (pieza.titular ?? "").toLowerCase()).filter(Boolean)
);

/* ============================================================================
   LA GUARDA DE IDEMPOTENCIA (28/10/2026)
   ============================================================================
   QUÉ PASÓ. El 28/10 la pieza se generó dos veces. El Worker la disparó a las 00:05 y el cron de
   GitHub —que ese día llegó SEIS HORAS Y MEDIA tarde— volvió a correr el mismo día a las 06:30. La
   segunda corrida reescribió `calendario.json` con otra pieza: la del día cambió de identidad
   (`equipo/reencuentro` 10:00 → `femenino/crecimiento` 12:15) después de que alguien pudo haberla
   aprobado. Quedaron las dos completas en disco: 10 videos y 13 PNG, 52 MB de los cuales la mitad no
   la conoce nadie.

   POR QUÉ NO ALCANZA CON MIRAR EL CALENDARIO. Porque una pieza puede estar en el calendario y no
   tener videos: el 27/10 la corrida terminó en verde con cero reels. Esa fecha NO está resuelta y hay
   que rehacerla. La guarda exige las dos cosas: la pieza en el calendario **y** sus videos en disco.

   QUÉ MIRA. `reel-`, `reel-fb-`, `reel-yt-`, `reel-tv-`. El de TikTok no: está apagado por falta de
   token, y exigirlo haría que ningún día esté nunca resuelto (mismo criterio que `aprobar-auto.mjs`).

   CÓMO SE SALE. `--rehacer`. Sin esa puerta, una pieza mala no se podría corregir nunca.
   ========================================================================= */
const archivoCalendario = join(carpeta, "calendario.json");
const calendarioPrevio = leerJson(archivoCalendario, { dias: {} });

const fechaMenosDias = (texto, dias) =>
  new Date(new Date(`${texto}T00:00:00Z`).getTime() - dias * 86400000).toISOString().slice(0, 10);

/* La regla no vive acá: la comparte con `aprobar-auto.mjs` (ver `dia-resuelto.mjs`). Acá solo se le
   pasa el calendario ya leído y la raíz del repo. */
const fechaResuelta = (fechaTexto) =>
  diaYaResuelto({
    calendario: calendarioPrevio,
    fecha: fechaTexto,
    existe: existsSync,
    rutaDe: (ruta) => join(raiz, ruta)
  });


/* Cada pilar muestra la pantalla que le corresponde: el torneo se ve en la tabla o en las llaves,
   la transmision en el marcador, la cancha en la grilla de turnos. */
function escenaDe(pilar, rng) {
  const mapa = {
    organizador: ["tabla", "llaves"],
    club: ["tabla"],
    transmision: ["vivo"],
    cancha: ["turnos"],
    profesor: ["tabla"],
    plataforma: ["vivo", "llaves"]
  };
  const opciones = mapa[pilar] ?? ["tabla"];
  return opciones[Math.floor(rng() * opciones.length)];
}

/* El feed alterna dos lenguajes: pantalla del producto y foto con gente. Una sola estética, todos
   los días, se vuelve invisible a la semana. */
/* PARIDAD DE GÉNERO EN LAS PIEZAS (21/10/2026).
   El banco tenía una sola foto de mujeres: 10% de las publicaciones. Acá cada foto declara a quién
   muestra, y el motor elige el género que va atrasado respecto de las últimas ocho piezas. La paridad
   no se deja librada al azar. */
/* LO QUE VENDE CADA LÁMINA (22/10/2026).
   El carrusel no puede ser tres fotos lindas: cada lámina extra explica un beneficio concreto. Para
   organizadores, cancha, profe, escuela, club y federación el beneficio central es el mismo: crear es
   gratis. Por eso el sello GRATIS va en todas las láminas de esos pilares. */
/* EL GANCHO DE LOS PRIMEROS SEGUNDOS (22/10/2026).
   Un reel sin gancho arranca con un zoom lento y no retiene. Este es el primer segundo: una pregunta
   que incomoda al que organiza y lo obliga a quedarse. Va por pilar, sin elegir nada a mano. */
const GANCHOS = {
  organizador: "¿Quién arma el fixture?",
  club: "¿Cuántas categorías tenés?",
  escuela: "¿Seguís anotando en papel?",
  federacion: "¿La tabla la armás a mano?",
  equipo: "¿Dónde está la info del equipo?",
  jugador: "¿Tenés equipo para el domingo?",
  femenino: "¿Dónde juega el femenino?",
  cancha: "¿Te llaman para reservar?",
  profe: "¿Tus alumnos te encuentran?",
  plataforma: "¿Todo en un grupo de WhatsApp?"
};

/* EL GANCHO ROTA (23/10/2026).
   Antes cada pilar tenía una sola frase de apertura: dos reels del mismo pilar abrían igual. Ahora
   alterna entre la pregunta de producto y las diez frases de `ganchos.mjs`, salteando las que ya
   salieron en las últimas doce piezas. La cita va con el autor pegado al texto: si se pasa por
   `--autor`, reel.mjs lo dibuja como fuente y el campo `--fuente` ya está ocupado por la marca. */
/* Ocho modelos de reel. Se evitan los últimos tres: con ocho, un mismo modelo no vuelve antes de
   cuatro días, y como cada uno tiene otra estructura (no solo otro texto) el feed no se lee igual. */
const ESTILOS_REEL = ["impacto", "cartel", "dato", "cita", "banda", "clasico", "tres", "documental"];

/* Formatos de publicación. El carrusel de 3 va dos veces en la ruleta porque es el que mejor
   funciona; la foto simple y el carrusel de 4 cortan la monotonía.

   LA HISTORIA SALIÓ DE LA RULETA (23/10/2026). Un día de historia publicaba SOLO historia: la
   pieza no entraba al feed de Instagram, el control la marcaba como faltante y el día quedaba a
   medias en una de las tres redes. Sigue disponible a mano con `--formato historia`; lo que falta
   es que un día de historia publique además el carrusel. */
const FORMATOS_PUBLICACION = ["carrusel3", "carrusel3", "simple", "carrusel4"];

function elegirFormatoPublicacion(historial, rng) {
  const recientes = historial
    .slice(-2)
    .map((p) => p.formatoPublicacion)
    .filter(Boolean);
  const libres = FORMATOS_PUBLICACION.filter((f) => !recientes.includes(f));
  return libres[Math.floor(rng() * libres.length)] ?? "carrusel3";
}

function elegirEstiloReel(historial, rng) {
  const recientes = historial
    .slice(-3)
    .map((p) => p.reelEstilo)
    .filter(Boolean);
  const libres = ESTILOS_REEL.filter((e) => !recientes.includes(e));
  return libres[Math.floor(rng() * libres.length)] ?? "clasico";
}

/**
 * Tres modelos distintos para el mismo día, uno por red. Se evitan los que salieron en las últimas
 * piezas —el campo guarda "ig:x,fb:y,yt:z", así que se mira cada red por separado— y se sortea sin
 * repetir dentro del día.
 */
function elegirEstilosDelDia(historial, rng, cuantos = 3) {
  const usadosPorRed = { ig: [], fb: [], yt: [], tk: [] };
  for (const p of historial.slice(-3)) {
    for (const par of String(p.reelEstilo ?? "").split(",")) {
      const [red, estilo] = par.split(":");
      if (red && estilo && usadosPorRed[red]) usadosPorRed[red].push(estilo);
    }
  }
  const libres = ESTILOS_REEL.filter((e) => !Object.values(usadosPorRed).flat().includes(e));
  const bolsa = [...(libres.length >= cuantos ? libres : ESTILOS_REEL)];
  const elegidos = [];
  while (elegidos.length < cuantos && bolsa.length) {
    const i = Math.floor(rng() * bolsa.length);
    elegidos.push(bolsa.splice(i, 1)[0]);
  }
  while (elegidos.length < cuantos) elegidos.push("clasico");
  return elegidos;
}

function elegirGanchoDelDia(historial, pilar, rng) {
  /* El historial guarda una lista por red —`ig:cita-3|fb:dato-1|…`— desde que cada pantalla tiene su
     propio gancho. Se desarma para no perder la memoria de lo usado. */
  const usados = historial
    .slice(-12)
    .flatMap((p) => String(p.gancho ?? "").split("|"))
    .map((trozo) => (trozo.includes(":") ? trozo.split(":")[1] : trozo))
    .filter(Boolean);
  if (rng() < 0.5) {
    const cita = elegirGancho(usados, rng);
    return { id: cita.id, texto: cita.autor ? `${cita.texto} — ${cita.autor}` : cita.texto };
  }
  return { id: `pilar-${pilar}`, texto: GANCHOS[pilar] ?? GANCHOS.plataforma };
}

/* UN GANCHO POR PANTALLA (27/10/2026).
 *
 * Antes se elegía UN gancho por día y las cuatro redes abrían el reel con la misma frase: quien seguía
 * Instagram y TikTok veía el mismo video dos veces, con el mismo arranque. Ahora se eligen cinco
 * distintos —uno por red, más el 16:9— y cada pantalla abre distinto. Mismo día, misma pieza, otra
 * entrada.
 *
 * Si el banco de ganchos no alcanza para cinco distintos, se repite el último: es preferible repetir
 * una entrada antes que dejar una red sin texto.
 */
const REDES_CON_GANCHO = ["ig", "fb", "yt", "tk", "tv"];

function ganchosPorRed(historial, pilar, semillaBase) {
  const elegidos = [];
  for (let intento = 0; intento < 24 && elegidos.length < REDES_CON_GANCHO.length; intento += 1) {
    const gancho = elegirGanchoDelDia(historial, pilar, prng(semillaBase + intento * 6971));
    if (!elegidos.some((e) => e.texto === gancho.texto)) elegidos.push(gancho);
  }
  while (elegidos.length < REDES_CON_GANCHO.length) {
    elegidos.push(elegidos[elegidos.length - 1] ?? { id: `pilar-${pilar}`, texto: GANCHOS[pilar] ?? "" });
  }
  return Object.fromEntries(REDES_CON_GANCHO.map((red, i) => [red, elegidos[i]]));
}

/** `ig:cita-3|fb:dato-1|…` — así la firma distingue las cinco entradas, no solo la de Instagram. */
const ganchoCompuesto = (mapa) => Object.entries(mapa).map(([red, g]) => `${red}:${g.id}`).join("|");
/* Cuatro beneficios por pilar, no dos. El carrusel de 4 necesita cuatro distintos y, sobre todo, el
   pie tiene que poder decir algo nuevo cada día: con dos frases por pilar, en una semana se repite. */
const BENEFICIOS = {
  organizador: [
    "Fixture automático, sin planillas",
    "Cobrá inscripciones desde la app",
    "Tabla y resultados al día solos",
    "Avisos a todos en un solo lugar"
  ],
  club: [
    "Todas tus categorías en un lugar",
    "Torneos gratis para tu club",
    "Plantel y pases ordenados",
    "Cuotas y asistencia claras"
  ],
  escuela: [
    "Seguimiento de cada alumno",
    "Turnos y asistencia ordenados",
    "Inscripción online, sin papeles",
    "Avisos a las familias en un toque"
  ],
  federacion: [
    "Ligas y torneos oficiales",
    "Tablas actualizadas solas",
    "Fixture de todas las canchas",
    "El árbitro carga el resultado"
  ],
  equipo: [
    "Invitá jugadores con un link",
    "Cuotas y asistencia claras",
    "Plantel siempre disponible",
    "Cambios de fecha sin llamadas"
  ],
  jugador: [
    "Encontrá equipo cerca de casa",
    "Tu historial en un perfil",
    "Inscripción en dos toques",
    "Reservá cancha cuando quieras"
  ],
  femenino: [
    "Fútbol femenino con fixture propio",
    "Encontrá tu próximo equipo",
    "Tablas y resultados al día",
    "Torneos solo para mujeres"
  ],
  cancha: [
    "Publicá tus horarios gratis",
    "Reservas sin llamadas",
    /* "Cobrá la seña desde la app" SALIÓ (27/10/2026). El dueño lo vio en una pieza y lo marcó: la app
       no cobra señas. El pago de la cancha se coordina por afuera —por WhatsApp o en persona— y la app
       solo muestra horarios y reservas. Prometer un cobro que no existe es la peor clase de copy:
       alguien lo va a intentar y va a descubrir que no está. */
    "Tus turnos, ordenados",
    "Ocupación a la vista"
  ],
  profe: [
    "Tus clases, con alumnos y turnos",
    "Publicá gratis tus entrenamientos",
    "Asistencia y cuotas en un lugar",
    "Tus alumnos te encuentran"
  ],
  plataforma: [
    "Organizá torneos gratis",
    "Jugá, organizá y reservá en un lugar",
    "Todo en una app, sin planillas",
    "Empezá en cinco minutos"
  ]
};

/* Posición del bloque de texto en las láminas. Rota para que el carrusel no sea la misma placa
   repetida: abajo (como estaba), arriba y en bloque lateral. */
const LAYOUTS_LAMINA = ["abajo", "arriba", "bloque"];

const PILARES_GRATIS = ["organizador", "club", "escuela", "federacion", "cancha", "profe"];
const FOTOS = {
  organizador: ["jugadores-festejo.jpg", "equipo-huddle.jpg", "partido-aereo.jpg", "mujeres-equipo.jpg", "hombres-equipo.jpg", "organizador-planilla.jpg", "silbato-planilla.jpg", "tribuna-barrial.jpg", "equipo-mixto-festejo.jpg"],
  club: ["club-categorias.jpg", "equipo-huddle.jpg", "partido-aereo.jpg", "mujeres-equipo.jpg", "hombres-equipo.jpg", "tribuna-barrial.jpg", "vestuario-camisetas.jpg", "equipo-mixto-huddle.jpg", "cancha-barrial-atardecer.jpg"],
  escuela: ["jugador-botines.jpg", "jugador-telefono.jpg", "remate.jpg", "mujeres-entrenadora.jpg", "mujeres-sprint.jpg", "entrenadora-pizarra.jpg", "jugador-botines-atando.jpg", "mujeres-futsal-accion.jpg", "equipo-mixto-huddle.jpg"],
  federacion: ["equipo-huddle.jpg", "club-categorias.jpg", "partido-aereo.jpg", "mujeres-equipo.jpg", "hombres-equipo.jpg", "silbato-planilla.jpg", "tribuna-barrial.jpg", "cancha-sintetica-aerea.jpg"],
  equipo: ["equipo-huddle.jpg", "jugadores-festejo.jpg", "remate.jpg", "mujeres-festejo.jpg", "hombres-equipo.jpg", "equipo-mixto-festejo.jpg", "mujeres-festejo-abrazo.jpg", "vestuario-camisetas.jpg", "barrida-barro.jpg"],
  jugador: ["jugador-botines.jpg", "jugador-telefono.jpg", "arquero.jpg", "mujeres-futsal.jpg", "hombres-futsal.jpg", "jugadora-retrato.jpg", "hombres-arquero-vuelo.jpg", "mujeres-arquera-vuelo.jpg", "jugador-botines-atando.jpg", "mujeres-futsal-accion.jpg"],
  femenino: ["futbol-femenino.jpg", "mujeres-festejo.jpg", "mujeres-futsal.jpg", "mujeres-equipo.jpg", "mujeres-arquera.jpg", "mujeres-futsal-vestuario.jpg", "mujeres-festejo-abrazo.jpg", "mujeres-arquera-vuelo.jpg", "jugadora-retrato.jpg", "mujeres-futsal-accion.jpg", "jugadora-telefono.jpg"],
  cancha: ["jugador-telefono.jpg", "jugadores-festejo.jpg", "partido-aereo.jpg", "mujeres-futsal.jpg", "mujeres-retrato.jpg", "cancha-barrial-atardecer.jpg", "cancha-sintetica-aerea.jpg", "cancha-noche-luces.jpg", "arco-atardecer.jpg", "tribuna-barrial.jpg"],
  profe: ["profe-entrenador.jpg", "jugador-botines.jpg", "remate.jpg", "mujeres-entrenadora.jpg", "hombres-futsal.jpg", "entrenadora-pizarra.jpg", "silbato-planilla.jpg", "jugador-botines-atando.jpg", "organizador-planilla.jpg"],
  plataforma: ["jugadores-festejo.jpg", "club-categorias.jpg", "arquero.jpg", "mujeres-festejo.jpg", "hombres-futsal.jpg", "equipo-mixto-huddle.jpg", "cancha-noche-luces.jpg", "jugadora-retrato.jpg", "hombres-arquero-vuelo.jpg", "mujeres-futsal-vestuario.jpg"]
};

/** A quién muestra cada foto. "mixto" no suma a ninguno de los dos lados: es neutro. */
const GENERO = {
  "futbol-femenino.jpg": "mujeres",
  "mujeres-festejo.jpg": "mujeres",
  "mujeres-entrenadora.jpg": "mujeres",
  "mujeres-futsal.jpg": "mujeres",
  "mujeres-equipo.jpg": "mujeres",
  "mujeres-sprint.jpg": "mujeres",
  "mujeres-arquera.jpg": "mujeres",
  "mujeres-retrato.jpg": "mujeres",
  "jugadores-festejo.jpg": "hombres",
  "jugador-botines.jpg": "hombres",
  "jugador-telefono.jpg": "hombres",
  "profe-entrenador.jpg": "hombres",
  "arquero.jpg": "hombres",
  "remate.jpg": "hombres",
  "hombres-futsal.jpg": "hombres",
  "hombres-equipo.jpg": "hombres",
  "equipo-huddle.jpg": "mixto",
  "club-categorias.jpg": "mixto",
  "partido-aereo.jpg": "mixto",
  "mujeres-futsal-vestuario.jpg": "mujeres",
  "mujeres-arquera-vuelo.jpg": "mujeres",
  "mujeres-festejo-abrazo.jpg": "mujeres",
  "jugadora-telefono.jpg": "mujeres",
  "entrenadora-pizarra.jpg": "mujeres",
  "jugadora-retrato.jpg": "mujeres",
  "mujeres-futsal-accion.jpg": "mujeres",
  "hombres-futsal-noche.jpg": "hombres",
  "hombres-arquero-vuelo.jpg": "hombres",
  "botines-barro.jpg": "hombres",
  "barrida-barro.jpg": "hombres",
  "jugador-botines-atando.jpg": "hombres",
  "cancha-barrial-atardecer.jpg": "mixto",
  "organizador-planilla.jpg": "mixto",
  "equipo-mixto-huddle.jpg": "mixto",
  "cancha-sintetica-aerea.jpg": "mixto",
  "tribuna-barrial.jpg": "mixto",
  "equipo-mixto-festejo.jpg": "mixto",
  "vestuario-camisetas.jpg": "mixto",
  "cancha-noche-luces.jpg": "mixto",
  "silbato-planilla.jpg": "mixto",
  "arco-atardecer.jpg": "mixto"
};

const TODAS_LAS_FOTOS = [...new Set(Object.values(FOTOS).flat())];

/* Últimas ocho piezas: alcanza para saber quién va atrasado sin arrastrar historia vieja. */
generosRecientes = historial
  .slice(-8)
  .map((p) => (p.imagen ? GENERO[p.imagen] : null))
  .filter(Boolean);

/* El día manda un poco: con lluvia fuerte conviene la pieza de canchas y las fotos de interiores. */
const contexto = await leerContexto();
if (contexto.tema === "lluvia") {
  console.log(`Contexto: lluvia ${contexto.probabilidad}% → se prioriza canchas.`);
}
const pilarEfectivo = pilar ?? contexto.pilar ?? null;

const rng = prng(semilla);
const inicio = desde ? new Date(`${desde}T00:00:00`) : new Date();

const ocupadas = new Set();
const piezas = [];
const salteadas = [];
const ultimosPilares = [];

/* Los cinco tipos de organizador. La rotación no se deja al azar: se cuenta cuántas veces salió cada
   uno y se empuja el que va atrasado. */
const TIPOS_ORGANIZADOR = ["club", "escuela", "profe", "federacion", "cancha"];
const conteoTipos = Object.fromEntries(TIPOS_ORGANIZADOR.map((t) => [t, 0]));
for (const h of historial) {
  if (TIPOS_ORGANIZADOR.includes(h.pilar)) conteoTipos[h.pilar] += 1;
}
const ultimosAngulos = [];

for (let i = 0; i < cantidad; i += 1) {
  const fecha = new Date(inicio.getTime() + i * 86400000);
  /* En UTC, porque `inicio` se arma con una fecha sin hora y se lee como UTC. Con los getters locales,
     correrlo desde una máquina argentina producía el día anterior. */
  const fechaTexto = `${fecha.getUTCFullYear()}-${String(fecha.getUTCMonth() + 1).padStart(2, "0")}-${String(fecha.getUTCDate()).padStart(2, "0")}`;

  /* La guarda: si la fecha ya tiene pieza y videos, no se toca. Ver el bloque de arriba. */
  if (!rehacer) {
    const resuelto = fechaResuelta(fechaTexto);
    if (resuelto) {
      console.log(`Salteada ${fechaTexto}: ya tiene pieza («${String(resuelto.previa.titular).slice(0, 60)}») y sus videos.`);
      salteadas.push(fechaTexto);
      continue;
    }
  }

  /* El horario lo decide el experimento, no una tabla. */
  let eleccion = elegirFranja(estado, rng);
  let intentos = 0;
  while (ocupadas.has(`${fechaTexto} ${eleccion.hora}`) && intentos < 20) {
    eleccion = elegirFranja(estado, rng);
    intentos += 1;
  }

  /* Si la generación corre tarde, la hora sorteada puede caer en un momento que ya pasó —la trasnoche
     cruza la medianoche— y esa pieza no se publicaría nunca. Se sortea otra entre las que quedan. */
  if (fechaTexto === ahoraArgentina().fecha) {
    const libres = franjasPosibles().filter((hora) => !ocupadas.has(`${fechaTexto} ${hora}`));
    const corrida = horaPorDelante(eleccion.hora, ahoraArgentina().minutos, rng, libres);
    if (corrida) {
      console.log(`Horario corrido: iba a las ${eleccion.hora} y ya había pasado; va a las ${corrida}.`);
      eleccion = { ...eleccion, hora: corrida, bloque: bloqueDe(corrida) };
    }
  }

  /* ===== SALUDOS: EL 25/12 Y EL 1/1 SALEN A LAS 00:00 (22/12/2026) =====
     El pedido fue concreto: «Feliz Navidad» el 25 a las 00:00 y «Feliz Año Nuevo» el 1.º a las 00:00.
     La hora no se sortea: se fija en "00:00". El Worker de Cloudflare dispara `publicar` en cuanto el
     reloj argentino marca las 00:00 (compara la hora de la pieza con la suya); por eso la pieza tiene
     que estar generada la noche anterior: ver `especiales.mjs --adelantar` y el paso del workflow. */
  const saludoDelDia = saludoPara(fechaTexto);
  if (saludoDelDia) {
    eleccion = { hora: "00:00", motivo: `saludo especial (${saludoDelDia.clave}): sale a las 00:00`, bloque: bloqueDe("00:00") };
    console.log(`Saludo especial (${saludoDelDia.clave}) para ${fechaTexto}: la pieza va a las 00:00.`);
  }

  ocupadas.add(`${fechaTexto} ${eleccion.hora}`);

  /* "Cumpleaños en la cancha" sirve todo el año, pero si se pega a todas las piezas el feed se
     vuelve una agenda de cumpleaños. Se usa en una de cada cinco fechas comunes. */
  for (const p of piezas) {
    if (TIPOS_ORGANIZADOR.includes(p.pilar)) conteoTipos[p.pilar] += 1;
  }
  const minimoTipo = Math.min(...TIPOS_ORGANIZADOR.map((k) => conteoTipos[k]));
  const atrasados = TIPOS_ORGANIZADOR.filter((k) => conteoTipos[k] === minimoTipo);
  /* No siempre: si se fuerza el 100% el feed se vuelve predecible. */
  const tipoSugerido = atrasados.length && rng() < 0.7 ? atrasados[Math.floor(rng() * atrasados.length)] : null;

  const ocasionDetectada = ocasionPara(fecha);
  const ocasion = ocasionDetectada?.clave === "cumpleanos" && rng() > 0.2 ? null : ocasionDetectada;
  let pieza = generarPieza({
    rng,
    usadas,
    pilarPreferido: pilarEfectivo,
    ocasion,
    /* Si se pidió un pilar a propósito, manda el pedido: la variedad no puede cambiarlo. */
    evitarPilares: pilar ? new Set() : new Set(ultimosPilares.slice(-3)),
    /* DOS PIEZAS DEL MISMO PILAR+ÁNGULO EL MISMO DÍA ESCRIBEN EL MISMO ARCHIVO (27/10/2026).
       El nombre del SVG es `<pilar>-<angulo>-<layout>.svg` y el del reel es
       `reel-<fecha>-<pilar>-<angulo>.mp4`: ninguno lleva id. El 27/10 salieron dos `profe|encontrable`
       y quedó un solo juego de cinco mp4 — la segunda pisó el video de la primera. Además de la firma,
       se evita repetir el ángulo del mismo día: así tampoco se pisan los archivos. */
    evitarAngulos: new Set([
      ...ultimosAngulos.slice(-4),
      ...historial
        .filter((p) => p.fecha === fechaTexto)
        .map((p) => String(p.id ?? "").split("|").slice(0, 2).join("|"))
        .filter(Boolean)
    ]),
    evitarTitulares: titularesUsados
  });

  /* El banco se agotó. Antes que dejar el perfil sin publicar, se recicla una combinación vieja:
     repetir un ángulo de hace meses es menos grave que un día vacío. */
  if (!pieza) {
    /* RECICLAR SÍ, REPETIR LO DE AYER NO (27/10/2026).
       El comentario de arriba dice "repetir un ángulo de hace meses", pero se llamaba con
       `usadas: new Set()` —o sea, sin memoria—: podía devolver exactamente la pieza de la semana
       pasada. El historial lo muestra: `profe|encontrable|0.1.1` salió el 2027-05-03, otra vez ese
       mismo día y otra vez el 2027-10-11. Ahora el reciclaje solo puede tocar material de hace más de
       90 días: se compara contra la fecha de la pieza, no contra hoy, porque el calendario se genera
       con meses de anticipación. */
    const limiteReciclaje = new Date(new Date(`${fechaTexto}T00:00:00Z`).getTime() - 90 * 86400000)
      .toISOString()
      .slice(0, 10);
    const usadasRecientes = new Set(
      historial.filter((p) => p.fecha && p.fecha > limiteReciclaje).map((p) => p.id)
    );
    pieza = generarPieza({ rng, usadas: usadasRecientes, pilarPreferido: pilar ?? null, ocasion });
    if (pieza) {
      pieza.reciclada = true;
      console.log(
        `Banco agotado: se recicla ${pieza.id}, material de antes del ${limiteReciclaje}.`
      );
    }
  }

  if (!pieza) {
    console.error("No hay material ni siquiera para reciclar. Revisá motor.mjs.");
    break;
  }

  /* ===== LA FÁBRICA ENTRA ACÁ (22/12/2026) =====
     Dos casos, y los dos son aditivos: la pieza sigue saliendo de `generarPieza` (pilar, paleta,
     layout, foto), y lo que cambia son los textos y el motor que dibuja los verticales.
       · Saludo (25/12, 1/1): titular, bajada y cierre son los del saludo; el video lo arma
         `reel-saludo.mjs` (foto + tipografía + voz).
       · Día "chat": el guion lo elige el planificador (personaje · situación · ángulo). El titular
         corto, la bajada y el cierre son los del guion; los cuatro verticales los dibuja
         `reel-grupo.mjs` (pantalla de chat) en vez de `reel.mjs`.
     El resto de los días queda exactamente como estaba. */
  if (saludoDelDia) {
    pieza = {
      ...pieza,
      titular: saludoDelDia.titulo,
      bajada: saludoDelDia.bajada,
      cta: saludoDelDia.cta,
      kicker: saludoDelDia.kicker,
      sticker: null
    };
    pieza.saludo = saludoDelDia;
    /* La píldora de arriba de la placa sale de contexto.sticker (el gancho del día, p. ej. "Los refuerzos
       los elegís vos"): en un saludo no va. Se vacía acá y sólo para este día. */
    if (contexto) contexto.sticker = "";
  } else {
    const guion = elegirGuion({ estado: estadoGuiones, fecha: fechaTexto });
    if (guion.escena === "chat") {
      pieza = { ...pieza, titular: guion.titular, bajada: guion.bajada, cta: guion.cta };
      pieza.guion = guion;
      console.log(`El grupo para ${fechaTexto}: ${guion.personaje} · ${guion.situacion} · ${guion.angulo} (${guion.firma}).`);
    }
  }

  usadas.add(pieza.id);
  titularesUsados.add(pieza.titular.replace(/\n/g, " ").toLowerCase());
  ultimosPilares.push(pieza.pilar);
  ultimosAngulos.push(`${pieza.pilar}|${pieza.angulo}`);

  const cuentan = (genero) => generosRecientes.filter((g) => g === genero).length;
  const atrasado = cuentan("mujeres") <= cuentan("hombres") ? "mujeres" : "hombres";

  const poolDelPilar = [...new Set([...contexto.fotos, ...(FOTOS[pieza.pilar] ?? TODAS_LAS_FOTOS)])];
  let imagen = elegirFoto({
    delPilar: poolDelPilar,
    todas: TODAS_LAS_FOTOS,
    genero: GENERO,
    atrasado,
    recientes: fotosRecientes,
    rng
  });

  /* LA MISMA FOTO CON EL MISMO TEXTO ES LA MISMA PUBLICACIÓN (27/10/2026).
     Control temprano, antes de dibujar: acá la foto todavía se puede cambiar sin rehacer nada.
     Se busca otra del pilar; si el pilar ya no tiene ninguna libre, se abre a toda la biblioteca.
     No se aborta nunca: si no queda ninguna, se avisa y se sigue con la que había. */
  let alternativa = fotoDistinta({
    id: pieza.id,
    foto: imagen,
    candidatas: poolDelPilar,
    usadas: visualesUsadas,
    rng
  });
  /* El pilar se agota antes que la biblioteca: si no hay libre entre las suyas, se abre a todas. */
  if (!alternativa.cambio && alternativa.motivo === "sin-libres") {
    alternativa = fotoDistinta({
      id: pieza.id,
      foto: imagen,
      candidatas: TODAS_LAS_FOTOS,
      usadas: visualesUsadas,
      rng
    });
  }
  if (alternativa.cambio) {
    console.log(`${pieza.id} ya salió con la foto ${imagen}: se cambia por ${alternativa.foto}.`);
    imagen = alternativa.foto;
  } else if (alternativa.motivo === "sin-libres") {
    console.log(
      `::warning::${pieza.id} repite la foto ${imagen} y no queda ninguna libre. Se publica igual.`
    );
  }
  visualesUsadas.add(claveVisual(pieza.id, imagen));

  fotosRecientes.push(imagen);
  if (fotosRecientes.length > VENTANA_SIN_REPETIR) fotosRecientes.shift();
  generosRecientes.push(GENERO[imagen]);
  if (generosRecientes.length > 8) generosRecientes.shift();

  /* Formato de publicación: rota entre carrusel de 3, carrusel de 4, foto simple e historia vertical.
     Se evitan los dos últimos usados, así no se repite dos días seguidos. `formato` es el lienzo
     (post 4:5 o historia 9:16) y `formatoPublicacion` es lo que decide cuántas láminas se generan. */
  const formatoPublicacion = formatoPedido === "mezcla" ? elegirFormatoPublicacion(historial, rng) : formatoPedido;
  const formato = formatoPublicacion === "historia" ? "historia" : "post";
  /* Láminas extra: carrusel de 3 = dos más, carrusel de 4 = tres más, foto simple e historia = ninguna. */
  const laminasExtra = formatoPublicacion === "carrusel4" ? 3 : formatoPublicacion === "carrusel3" ? 2 : 0;
  /* Enlace corto: la atribución la agrega el redirect de /app/[seccion]. */
  /* Un solo enlace, corto, que abre la app. Las rutas largas con parámetros se ven a dirección de
     seguimiento y bajan la confianza; la atribución se mide del lado del sitio. */
  const enlace = "https://fulbitoarena.com.ar";

  /* El modelo va en las dos formas: la frase que explica, para el texto, y la leyenda corta, para el
     reel. Sin esto, "todas sus categorías" + GRATIS se leía como que cada equipo jugaba sin costo. */
  const modelo = fraseModelo(pieza.pilar, fechaTexto);
  const leyenda = leyendaModelo(pieza.pilar, fechaTexto);

  /* EL PIE Y EL COMENTARIO DE LOS DÍAS DE FÁBRICA (22/12/2026). En un día `chat` o de saludo el texto
     de la publicación sale del guion: el del banco hablaba de otro tema y contradecía al video. */
  const piezaDecir = pieza.guion
    ? [pieza.guion.gancho, pieza.guion.cuerpo, `${pieza.guion.cta} El enlace está en el primer comentario.`, hashtagsDe(pieza.pilar)]
        .filter(Boolean)
        .join("\n\n")
    : pieza.saludo
      ? [pieza.saludo.titulo, pieza.saludo.bajada, "Te desea Fulbito Arena.", hashtagsDe(pieza.pilar)].filter(Boolean).join("\n\n")
      : pieDePublicacion({ ...pieza, modelo, fecha: fechaTexto }, enlace);
  const comentarioDecir = pieza.guion
    ? `${pieza.guion.cta}\n${enlace}`
    : pieza.saludo
      ? `${pieza.saludo.bajada}\n\n${enlace}`
      : comentarioDePublicacion({ ...pieza, modelo, fecha: fechaTexto }, enlace);

  piezas.push({
    ...pieza,
    modelo,
    leyenda,
    formato,
    formatoPublicacion,
    laminasExtra,
    fecha: fechaTexto,
    hora: eleccion.hora,
    motivo: eleccion.motivo,
    imagen,
    poolDelPilar,
    generoAtrasado: atrasado,
    ocasion: pieza.ocasion,
    /* La foto hiperrealista es la regla. La pantalla del producto queda como opcion explicita:
       `--tipo pantalla` o `--tipo mezcla`. */
    /* SIEMPRE FOTO. Antes "mezcla" alternaba con "pantalla", y una pieza de pantalla no genera reel: ese
       día no había Short ni corte 16:9, o sea no había video en ninguna red. La pantalla sigue existiendo
       si se pide explícitamente con --tipo pantalla, pero el flujo diario no la elige. */
  tipo: tipoPedido === "mezcla" ? "foto" : tipoPedido,
    ventana: ventanaDe(eleccion.hora),
    iso: `${fechaTexto}T${eleccion.hora}:00-03:00`,
    enlace,
    /* El enlace no va en el pie: se publica como primer comentario. Ver `enlace.mjs`. */
    pie: piezaDecir,
    comentario: comentarioDecir
  });

  /* LA MEMORIA DE LA FÁBRICA ... */
  if (pieza.guion) {
    registrarGuion(estadoGuiones, { ...pieza.guion, fecha: fechaTexto });
    const rutaGuion = join(carpeta, "guiones", `${fechaTexto}.json`);
    mkdirSync(dirname(rutaGuion), { recursive: true });
    writeFileSync(rutaGuion, JSON.stringify({ ...pieza.guion, fecha: fechaTexto, serie: SERIE }, null, 1), "utf8");
  }
}

/* SALTEAR NO ES FALLAR (21/12/2026). Arriba, si la fecha ya tiene pieza y videos, se saltea. Pero
   esta línea salía en 1 y convertía una fecha resuelta en un job rojo: el cron de GitHub llega 6-7 h
   tarde, después de que el Worker ya generó la pieza, y todos los días quedaba una corrida fallida con
   su notificación ("Salteada 2026-12-21: ya tiene pieza…"). El bloque de más abajo ya decía que no
   generar "tampoco es un error" y salía en verde, pero nunca se alcanzaba por esta línea.
   Sólo es error si se pidió generar y no se generó ni se salteó nada. */
if (!piezas.length) {
  /* Si todo se salteó, el flujo sigue de largo hasta el cierre de abajo, que avisa y sale en verde. */
  if (!salteadas.length) process.exit(1);
}

for (const [indice, pieza] of piezas.entries()) {
  const carpetaDia = join(carpeta, pieza.fecha);
  mkdirSync(carpetaDia, { recursive: true });
  const nombre = `${pieza.pilar}-${pieza.angulo}-${pieza.layout}.svg`;
  /* Rotación de voz por índice, no al azar: con sorteo podían salir tres iguales seguidas, que es
     justo lo que se quería evitar. Tres estilos de letra y cuatro botones que no coinciden entre sí
     hasta la doceava pieza. */
  const ESTILOS_VOZ = ["impacto", "editorial", "tecnica"];
  const BOTONES_VOZ = ["cinta", "sombra", "arco", "flecha", "marco", "pastilla", "barra"];
  const ACENTOS = ["#ffd23f", "#c6ff4a", "#ff8a3d", "#7ee0ff", "#ff6fa5", "#b98cff", "#f2f2f2"];
  const indiceVoz = historial.length + indice;
  pieza.estilo = pieza.estilo ?? ESTILOS_VOZ[indiceVoz % ESTILOS_VOZ.length];
  pieza.boton = pieza.boton ?? BOTONES_VOZ[indiceVoz % BOTONES_VOZ.length];
  pieza.acento = pieza.acento ?? ACENTOS[indiceVoz % ACENTOS.length];

  /* Una de cada cuatro piezas lleva DOS fotos con corte inclinado. La variedad de composición se nota
     más que la variedad de foto: dos piezas con la misma imagen se ven distintas si están partidas. */
  /* SIN DÍPTICO. Una de cada cuatro piezas se armaba como díptico: una sola imagen con dos fotos
     partidas al medio. En el feed se lee como "dos fotos cortadas", no como una pieza. Si va a haber
     más de una imagen, va como carrusel con archivos separados; nunca dos mitades en el mismo cuadro. */
  const usaDiptico = false;
  const poolDelPilar = pieza.poolDelPilar ?? (FOTOS[pieza.pilar] ?? TODAS_LAS_FOTOS);
  const atrasado = pieza.generoAtrasado ?? "mujeres";
  const fondo2 = usaDiptico
    ? elegirFoto({
        delPilar: FOTOS[pieza.pilar] ?? TODAS_LAS_FOTOS,
        todas: TODAS_LAS_FOTOS,
        genero: GENERO,
        atrasado,
        recientes: fotosRecientes,
        rng
      })
    : null;
  pieza.imagen2 = fondo2 ?? null;
  if (fondo2) {
    fotosRecientes.push(fondo2);
    if (fotosRecientes.length > VENTANA_SIN_REPETIR) fotosRecientes.shift();
  }

  /* Crear es gratis para quien organiza: el sello va en la imagen y la palabra en el texto. */
  const esGratis = PILARES_GRATIS.includes(pieza.pilar) && !pieza.saludo && !pieza.guion;
  /* El sello dice para quién es gratis: para el que organiza, no para el jugador. */
  /* En el arte el sello tiene formas de cinta vertical y "ORGANIZÁ GRATIS" se cortaba. El arte lleva
     GRATIS y el contexto lo da el kicker del pilar; el video, que tiene más lugar, dice organizá gratis. */
  pieza.badge = esGratis ? "GRATIS" : null;
  /* El sello cambia de forma y de ángulo: la misma pastilla todos los días aburre. */
  pieza.badgeEstilo = indiceVoz % 3;
  if (esGratis && !/gratis/i.test(pieza.cta ?? "")) pieza.cta = `${pieza.cta} gratis`;

  /* El brief de la pieza: el hecho del día, el puente al producto y las tres claves visuales.
     Se guarda con la pieza para poder revisar por qué salió cada imagen. */
  const brief = armarBrief({ contexto, fecha: pieza.fecha, pilarSugerido: pieza.pilar });
  pieza.brief = brief;

  /* La foto del día: si hay proveedor configurado se dibujan los planos según el brief. Si falla, se
     usa la biblioteca. La publicación nunca depende de que la IA responda. */
  let fondoPrincipal = join(raiz, "public", "assets", "ia", pieza.imagen);
  /* NO ES UNA IMAGEN, SON NUEVE (25/10/2026; antes tres, 23/10/2026).
     Hasta el 23/10 se generaba una sola imagen y las láminas salían de la galería: en el mismo
     carrusel convivía una foto IA con dos de stock y se notaba. Desde el 23/10 fueron tres. Desde hoy
     son tantas como destinos tiene la pieza, porque cada red lleva su propia foto: la portada va con
     el 9B (calidad) y el resto con el rápido, que tiene cupo mucho más amplio. Si un plano falla, ESE
     hueco cae a la galería; la publicación no se pierde y el resto sigue siendo IA.
     REPARTO POR RED (25/10/2026).
     El plan dice qué plano le toca a cada destino antes de generar nada: portada y láminas para el
     feed de Instagram, y una foto de entrada distinta para Facebook, cada reel, el Short, el 16:9 y
     TikTok. Después se generan en orden de prioridad, para que si la cuota se corta a mitad de camino
     lo que falte sea un plano de apoyo y nunca la foto de entrada de una red. */
  const totalFotos = cantidadDeFotos({ laminas: pieza.laminasExtra ?? 0 });
  const planFotos = planDeFotos({
    total: totalFotos,
    laminas: pieza.laminasExtra ?? 0,
    semilla: indiceVoz
  });
  console.log(`Reparto de fotos · ${resumenDelPlan(planFotos)}`);
  const imagenesIa = [];
  if (pieza.tipo === "foto" && proveedorDisponible()) {
    for (const plano of ordenDeGeneracion(planFotos)) {
      for (let intento = 1; intento <= 2; intento += 1) {
        try {
          const { prompt } = construirPromptDePlano({
            brief,
            plano,
            genero: pieza.pilar === "femenino" ? "mujeres" : "mixto",
            semilla: indiceVoz + plano * 7 + intento
          });
          const generada = await generarImagen(prompt, {
            ancho: 1080,
            alto: 1350,
            modelo: plano === 0 ? "calidad" : "rapido"
          });
          if (!generada) break;

          let buffer = generada.buffer;
          let { tipo, ancho, alto } = dimensiones(buffer);
          /* El modelo rápido devuelve cuadrado: se encuadra a 4:5 antes de descartar. */
          if (Math.abs(ancho / alto - 0.8) > 0.02) {
            const recortada = await encuadrar(buffer, 1080, 1350);
            if (recortada) {
              buffer = recortada;
              ({ tipo, ancho, alto } = dimensiones(buffer));
            }
          }
          if (Math.abs(ancho / alto - 0.8) > 0.02) {
            console.log(`Plano ${plano + 1}/${totalFotos} descartado: ${ancho}x${alto} no es 4:5. Se regenera.`);
            continue;
          }

          const nombreIa = `${pieza.fecha}-${pieza.pilar}-${pieza.angulo}-ia-${plano + 1}.${tipo === "png" ? "png" : "jpg"}`;
          const rutaIa = join(carpetaDia, nombreIa);
          writeFileSync(rutaIa, buffer);
          imagenesIa[plano] = rutaIa;
          pieza.imagenesIa = [...(pieza.imagenesIa ?? []), nombreIa];
          if (plano === 0) pieza.imagenIa = nombreIa;
          console.log(`Plano ${plano + 1}/${totalFotos} aprobado: ${ancho}x${alto} con ${generada.proveedor} (intento ${intento}).`);
          break;
        } catch (error) {
          console.log(`Plano ${plano + 1}, intento ${intento} sin imagen: ${error.message}`);
        }
      }
    }
    fondoPrincipal = imagenesIa[0] ?? fondoPrincipal;
  }

  /* RESERVA DE GALERÍA (25/10/2026).
     Si la IA no devolvió un plano —cupo agotado, error del proveedor— ese hueco se llena con una foto
     de la biblioteca que no se haya usado en la ventana reciente. Antes se reservaban dos fotos fijas
     para los cortes; ahora cada red pide la suya, así que la reserva crece bajo demanda y nunca
     entrega dos veces el mismo archivo. */
  const reservaGaleria = () => {
    /* Se elige con el mismo criterio de siempre —pilar, género y ventana sin repetir—, así el
       respaldo de una red no termina mostrando una foto que no le corresponde al público. */
    const elegida = elegirFoto({
      delPilar: poolDelPilar,
      todas: TODAS_LAS_FOTOS,
      genero: GENERO,
      atrasado,
      recientes: [...fotosRecientes, pieza.imagen].filter(Boolean),
      rng
    });
    if (!elegida) return null;
    fotosRecientes.push(elegida);
    if (fotosRecientes.length > VENTANA_SIN_REPETIR) fotosRecientes.shift();
    return join(raiz, "public", "assets", "ia", elegida);
  };

  /* Traduce un plano del plan a un archivo. Un plano que no existe (no había fotos suficientes) o que
     falló termina en la galería: la pieza nunca queda sin imagen. */
  const fotoDe = (indice) => {
    const generada = indice === null || indice === undefined ? null : imagenesIa[indice];
    return generada ?? reservaGaleria();
  };
  const fotosDe = (destino) => (planFotos[destino] ?? []).map(fotoDe).filter(Boolean);
  const fotoFacebook = fotoDe(planFotos.fbFeed?.[0] ?? null);
  /* Queda anotado qué plano le tocó a cada red: es lo que permite auditar después si dos redes
     volvieron a salir con la misma foto. Los huecos (null) son planos que cubrió la galería. */
  pieza.fotosRedes = Object.fromEntries(
    Object.entries(planFotos).map(([destino, plan]) => [
      destino,
      plan.map((indice) =>
        indice === null || indice === undefined || !imagenesIa[indice] ? null : imagenesIa[indice].split(/[\\/]/).pop()
      )
    ])
  );

  /* Las opciones de la portada se arman una sola vez: la de Instagram y la de Facebook tienen que ser
     la misma pieza con otra foto, no dos composiciones parecidas. */
  const opcionesPortada = {
    estilo: pieza.estilo,
    boton: pieza.boton,
    acento: pieza.acento,
    fondo: fondoPrincipal,
    fondo2: fondo2 ? join(raiz, "public", "assets", "ia", fondo2) : null,
    logo: join(raiz, "public", "assets", "logo-fulbito-transparente.png"),
    kicker: pieza.kicker ?? pieza.etiqueta,
    titular: pieza.titular,
    sticker: contexto.sticker || pieza.sticker || "",
    /* Disposiciones rotando: el mismo formato todos los días aburre. */
    layout: usaDiptico
      ? "diptico"
      : pieza.layout === "arriba"
        ? "arriba"
        : pieza.layout === "banda"
          ? "bloque"
          : "abajo",
    cta: pieza.cta,
    badge: pieza.badge,
    badgeEstilo: pieza.badgeEstilo,
    formato: pieza.formato
  };

  const svg =
    pieza.tipo === "foto"
      ? dibujarFoto(opcionesPortada)
      : dibujarPieza({ ...pieza, kicker: pieza.kicker ?? pieza.etiqueta, escena: escenaDe(pieza.pilar, rng) });

  writeFileSync(join(carpetaDia, nombre), svg, "utf8");
  pieza.archivo = `contenido/${pieza.fecha}/${nombre}`;

  /* PORTADA PROPIA DE FACEBOOK (25/10/2026).
     Facebook no usa carrusel: publica una sola imagen, y hasta hoy esa imagen era exactamente la
     primera lámina de Instagram. Ahora se dibuja la misma pieza con la foto que le tocó a Facebook en
     el reparto, con el mismo texto y la misma disposición: misma campaña, otra foto. El PNG de esta
     portada lo arma `publicar.mjs` y `publicar-api.mjs` lo sube aparte. */
  if (pieza.tipo === "foto" && fotoFacebook) {
    const nombreFb = nombre.replace(/\.svg$/, "-fb.svg");
    writeFileSync(join(carpetaDia, nombreFb), dibujarFoto({ ...opcionesPortada, fondo: fotoFacebook }), "utf8");
    pieza.archivoFacebook = `contenido/${pieza.fecha}/${nombreFb}`;
  }

  /* El brief queda escrito: es la directiva que explica por qué salió cada imagen. */
  writeFileSync(join(carpetaDia, "brief.json"), JSON.stringify(brief, null, 2), "utf8");

  /* El reel se arma solo, con una pista distinta cada vez. Si ffmpeg falla, la publicacion queda con
     las laminas y no se pierde el dia. */
  if (pieza.tipo === "foto") {
    try {
      /* Primero se intenta sumar una pista nueva de Jamendo. Si la API no está o falla, la biblioteca
         local —las 15 pistas versionadas— sigue funcionando igual. Nunca se borra una pista existente. */
      try {
        /* CUATRO NUEVAS POR DÍA, NO UNA (27/10/2026).
           La pieza consume cuatro pistas —una por red— y el motor sumaba una por corrida: la
           biblioteca crecía más lento de lo que se gastaba, y por eso la música se repetía aunque el
           registro fuera largo. Ahora se piden las cuatro que hacen falta, y la biblioteca se poda
           para que el repositorio no crezca sin control. */
        const lote = await sumarPistasDeJamendo({
          clientId: process.env.JAMENDO_CLIENT_ID,
          carpeta: join(raiz, "public", "assets", "musica"),
          registro: join(raiz, "contenido", "musica-jamendo.json"),
          cantidad: 4
        });
        if (lote.estado === "ok") {
          console.log(`Jamendo sumó ${lote.pistas.length} pistas nuevas: ${lote.pistas.map((p) => p.nombre).join(", ")}.`);
          if (lote.poda?.borradas) console.log(`Biblioteca podada: ${lote.poda.borradas} archivo(s) viejo(s) fuera, quedan ${lote.poda.quedan}.`);
        } else {
          console.log(`Jamendo: ${lote.estado}. Se usa la biblioteca local.`);
        }
      } catch (error) {
        console.log(`Jamendo no respondió (${String(error.message).slice(0, 120)}). Se usa la biblioteca.`);
      }
      /* UNA PISTA POR RED (23/10/2026).
         El registro de música es por fecha. Usando una clave por red, cada corte consume una pista
         distinta y ninguna red repite la de la otra: ig, fb, yt y la tele llevan cuatro temas. */
      const musicaDe = (sufijo) =>
        elegirMusica({
          carpeta: join(raiz, "public", "assets", "musica"),
          registro: join(raiz, "contenido", "musica-usada.json"),
          fecha: `${pieza.fecha}${sufijo}`,
          necesarios: 12
        });
      /* El reparto de música baja unas líneas, después de `recortes`: las claves se derivan de esa
         lista y no se puede leer una constante antes de declararla. */
      /* Un gancho por pantalla (27/10/2026): mismo día, otra entrada en cada red. */
      let ganchosDelDia = ganchosPorRed(historial, pieza.pilar, semilla);
      let ganchoDelDia = ganchosDelDia.ig;
      pieza.gancho = ganchoCompuesto(ganchosDelDia);
      /* UN CORTE POR RED (23/10/2026).
         Antes se renderizaba un solo vertical y el mismo archivo salía en Instagram, Facebook y
         YouTube. Ahora cada red recibe un modelo distinto: otra estructura, otro ritmo, otro cierre.
         El que sigue las tres cuentas no ve el mismo video tres veces. El 16:9 sigue siendo de la tele. */
      let estilosDelDia = elegirEstilosDelDia(historial, rng, 4);

      /* LA PIEZA NO SALE DOS VECES — Y EL DÍA NO SE CAE (27/10/2026).
         Se firma con los ocho ejes que la hacen distinta y se compara contra todo lo publicado.
         Si la firma ya salió, NO se aborta: se rehace la pieza cambiando los ejes que todavía se
         pueden cambiar sin redibujar la portada —el plan de estilos de los cuatro reels y el gancho—.
         Se prueban diez variantes. Si ninguna alcanza, se publica igual con un aviso: la regla del
         dueño es publicar todos los días, y una repetición se corrige al día siguiente, no con un
         hueco en el calendario. */
      pieza.firma = firmaDePieza({ ...pieza, estilosDelDia });
      if (firmasUsadas.has(pieza.firma)) {
        console.log(`La pieza ${pieza.id} repite firma (${pieza.firma}). Se rehace.`);
        const intentos = [
          ...Array.from({ length: 5 }, (_, k) => ({ eje: "estilos", k })),
          ...Array.from({ length: 5 }, (_, k) => ({ eje: "gancho", k }))
        ];
        for (const intento of intentos) {
          const rngArreglo = prng(semilla + (intento.k + 1) * 7919 + (intento.eje === "gancho" ? 104729 : 0));
          if (intento.eje === "estilos") {
            estilosDelDia = elegirEstilosDelDia(historial, rngArreglo, 4);
          } else {
            ganchosDelDia = ganchosPorRed(historial, pieza.pilar, semilla + (intento.k + 1) * 104729);
            ganchoDelDia = ganchosDelDia.ig;
            pieza.gancho = ganchoCompuesto(ganchosDelDia);
          }
          const candidata = firmaDePieza({ ...pieza, estilosDelDia });
          if (!firmasUsadas.has(candidata)) {
            pieza.firma = candidata;
            console.log(`Rehecha con otro ${intento.eje}: firma ${candidata}.`);
            break;
          }
        }
        if (firmasUsadas.has(pieza.firma)) {
          console.log(
            `::warning::Después de 10 variantes la firma ${pieza.firma} sigue repitiendo. Se publica igual para no perder el día.`
          );
          console.log(
            ejesDePieza({ ...pieza, estilosDelDia })
              .map(([nombre, valor]) => `  ${nombre}: ${valor}`)
              .join("\n")
          );
        }
      }
      firmasUsadas.add(pieza.firma);
      /* UNA SECUENCIA POR RED (25/10/2026). Antes los cuatro cortes verticales —IG, FB, Short y
         TikTok— compartían los mismos tres planos: el que seguía dos cuentas veía el mismo video con
         otro modelo. Ahora cada red arranca con su propia foto de entrada y los planos de apoyo rotan
         distinto, así ninguna secuencia coincide con otra. */
      const fotosReel = {
        ig: fotosDe("igReel"),
        fb: fotosDe("fbReel"),
        yt: fotosDe("ytReel"),
        tk: fotosDe("tkReel")
      };
      const recortes = [
        { red: "ig", sufijo: "", estilo: estilosDelDia[0] },
        { red: "fb", sufijo: "-fb", estilo: estilosDelDia[1] },
        { red: "yt", sufijo: "-yt", estilo: estilosDelDia[2] },
        /* TikTok entra con su propio corte (24/10/2026): mismo criterio que las otras redes, ningún
           video se repite entre plataformas. Si la ruleta no devuelve un cuarto estilo, cae al de IG. */
        { red: "tk", sufijo: "-tk", estilo: estilosDelDia[3] ?? estilosDelDia[0] }
      ];

      /* UNA CLAVE DE MÚSICA POR CADA CORTE QUE EXISTE, DERIVADA DE `recortes` (28/10/2026).
         Acá estaba escrito a mano `{ ig, fb, yt }`. Cuando TikTok entró como cuarto corte, nadie
         agregó su clave: `musicas["tk"]` era undefined y `musicas[corte.red] ?? musica` caía en la
         pista de Instagram. Resultado medido en la corrida del 27/10: IG y TikTok salieron con el
         MISMO tema y el MISMO segundo de entrada ("15-beats-cancha.m4a" desde 9s). El fallback
         silencioso convertía un dato que faltaba en un audio repetido.
         Derivando de `recortes`, sumar una red no puede volver a dejar una clave afuera. */
      const musicas = Object.fromEntries(recortes.map((c) => [c.red, musicaDe(`-${c.red}`)]));
      const musicaTv = musicaDe("-tv");
      const musica = musicas.ig;
      pieza.musica = [...recortes.map((c) => musicas[c.red]), musicaTv]
        .map((m) => m?.nombre)
        .filter(Boolean)
        .join(" | ");

      /* NINGÚN REEL SALE EN "CARTEL" (27/10/2026).
         Cartel es una placa de color SIN FOTO. La regla existía solo para YouTube, con el argumento de
         que en Instagram y Facebook "funciona como pieza tipográfica". En la práctica el reel de
         Facebook salió como una pantalla negra con texto: el dueño lo vio y lo marcó —"un video sale
         sin imagen, solo texto"—. Un reel sin imagen no es un reel.
         Se cambia cartel por banda en TODOS los cortes: banda tiene imagen, gancho y el mismo beneficio. */
      for (const corte of recortes) {
        if (corte.estilo === "cartel") corte.estilo = "banda";
      }
      const armados = [];

      /* LA FÁBRICA (22/12/2026). Lo que necesitan los motores nuevos. La voz del saludo se pide una
         sola vez (Edge TTS, `voz.mjs`, con HABILITAR_VOZ=true en el workflow) y el guion del chat se
         lee del archivo que escribió el generador unas líneas más arriba. */
      const rutaGuionDelDia = pieza.guion ? join(carpeta, "guiones", `${pieza.fecha}.json`) : null;
      let vozDelDia = null;
      if (pieza.saludo) {
        try {
          const audioVoz = await hablar({ texto: pieza.saludo.voz, estilo: "grave" });
          if (audioVoz?.length) {
            mkdirSync(join(carpeta, "voz"), { recursive: true });
            vozDelDia = join(carpeta, "voz", `${pieza.fecha}.mp3`);
            writeFileSync(vozDelDia, audioVoz);
            console.log(`Voz del saludo: ${vozDelDia} (${audioVoz.length} bytes)`);
          } else {
            console.log("Sin voz para el saludo: HABILITAR_VOZ no está en true o el TTS no respondió. Sale con música.");
          }
        } catch (error) {
          console.log(`Sin voz para el saludo: ${String(error.message).slice(0, 120)}`);
        }
      }

      /* DISEÑO SONORO (24/10/2026). Va fuera del bucle: el corte de tele también lo necesita.
         Cuando se declaró adentro, el 16:9 fallaba con "haySonidos is not defined" y la pieza
         salía sin su cuarta edición. Lo destapó el ensayo, no producción. */
            /* DIEZ EFECTOS NUEVOS POR PIEZA, NO UNO POR RENDER (27/10/2026).
         La pieza gasta diez —dos por red— y entraba uno por render: la biblioteca crecía más lento de lo
         que se gastaba, y los reels repetían los mismos golpes. Se baja una vez acá y los cinco cortes
         leen la misma biblioteca. Si Freesound falla, sigue la local sin drama. */
      try {
        const lote = await sumarEfectosDelDia({
          carpeta: join(raiz, "public", "sonido"),
          fecha: pieza.fecha,
          cantidad: 10
        });
        console.log(
          lote.estado === "ok"
            ? `Efectos nuevos: ${lote.nuevos.length}.`
            : `Efectos: ${lote.estado}. Se usa la biblioteca local.`
        );
      } catch (error) {
        console.log(`Efectos: no se pudo sumar (${String(error.message).slice(0, 100)}). Se usa la local.`);
      }

      const carpetaSonidos = join(raiz, "public", "sonido");
      const haySonidos =
        existsSync(carpetaSonidos) &&
        readdirSync(carpetaSonidos).some((f) => /\.(mp3|wav|m4a|ogg|flac)$/i.test(f));

      for (const corte of recortes) {
        /* El nombre lleva la identidad de la pieza (27/10/2026): dos piezas del mismo pilar y ángulo el
     mismo día compartían archivo y una pisaba a la otra. Ver `slug.mjs`. */
  const nombreCorte = `reel${corte.sufijo}-${slugDePieza(pieza)}`;
        const fotosCorte = fotosReel[corte.red]?.length ? fotosReel[corte.red] : [fondoPrincipal].filter(Boolean);
        const ganchoCorte = ganchosDelDia[corte.red]?.texto ?? ganchoDelDia.texto;
        /* LA FÁBRICA (22/12/2026). Tres motores, un mismo contrato: el archivo de salida se llama
           igual (`reel${corte.sufijo}-...`) y después se asigna a pieza.reel / reelFb / reelYt / reelTk.
           Por eso `publicar.mjs` y `aprobar-auto.mjs` no cambian ni una línea.
             · saludo → reel-saludo.mjs (foto + tipografía + voz) · vertical
             · chat   → reel-grupo.mjs (pantalla de chat, sin fotos)
             · resto  → reel.mjs, exactamente como antes */
        const esChat = pieza.guion?.escena === "chat";
        const esSaludo = Boolean(pieza.saludo);
        const argumentos = esSaludo
          ? [
              join(aqui, "reel-saludo.mjs"),
              "--titulo", pieza.titular,
              "--bajada", pieza.bajada ?? "",
              "--kicker", pieza.kicker ?? "",
              "--foto", fotosCorte[0],
              "--formato", "vertical",
              "--fecha", pieza.fecha,
              "--salida", nombreCorte,
              ...(vozDelDia ? ["--voz", vozDelDia] : [])
            ]
          : esChat
            ? [
                join(aqui, "reel-grupo.mjs"),
                "--guion", rutaGuionDelDia,
                "--gancho", ganchoCorte,
                "--red", corte.red,
                "--fecha", pieza.fecha,
                "--salida", nombreCorte
              ]
            : [
          join(aqui, "reel.mjs"),
          "--estilo", corte.estilo,
          "--foto", fotosCorte[0],
          ...(fotosCorte[1] ? ["--foto2", fotosCorte[1]] : []),
          ...(fotosCorte[2] ? ["--foto3", fotosCorte[2]] : []),
          "--kicker", pieza.etiqueta ?? "FULBITO ARENA",
          "--titular", pieza.titular,
          "--sticker", pieza.badge ?? "",
          "--cta", pieza.cta ?? "",
          /* Cada red abre con su propio gancho (27/10/2026). */
          "--gancho", ganchosDelDia[corte.red]?.texto ?? ganchoDelDia.texto,
          "--beneficio", brief.puente ?? "",
          "--beneficios", (BENEFICIOS[pieza.pilar] ?? BENEFICIOS.plataforma).join("|"),
          "--modelo", pieza.leyenda ?? "",
          "--fuente", "Fulbito Arena",
          /* La fecha viaja al render para que los efectos de sonido roten por día (26/10/2026): es la
             misma semilla que usan las fotos, así que la pieza se puede reproducir igual. */
          "--fecha", pieza.fecha,
          /* UNA RED, UN SONIDO (27/10/2026). La rotación de efectos usaba solo la fecha, así que las
             cinco piezas del día —IG, FB, Short, TikTok y el 16:9— llevaban los mismos tres golpes.
             El que seguía dos cuentas escuchaba el mismo audio. Con `--red`, la clave de rotación es
             fecha+red: mismo día, otro archivo de sonido por pantalla. */
          "--red", corte.red,
          "--salida", nombreCorte
        ];
        if (haySonidos) argumentos.push("--sonidos", carpetaSonidos);

        const musicaCorte = musicas[corte.red] ?? musica;
        if (musicaCorte) {
          argumentos.push("--audio", musicaCorte.ruta);
          if (musicaCorte.desde > 0) argumentos.push("--audio-inicio", String(musicaCorte.desde));
        }
        try {
          execFileSync(process.execPath, argumentos, { stdio: "pipe", timeout: 420000 });
          armados.push({ ...corte, estilo: esChat ? "chat" : esSaludo ? "saludo" : corte.estilo, nombre: `${nombreCorte}.mp4` });
          console.log(
            `Reel ${corte.red.toUpperCase()} armado (${corte.estilo})${musicaCorte ? ` con "${musicaCorte.nombre}" desde ${musicaCorte.desde}s` : " sin musica"}.`
          );
        } catch (error) {
          const crudo = error.stderr ? error.stderr.toString() : String(error.message);
          console.log(`Sin reel ${corte.red.toUpperCase()}: ${crudo.split("\n").filter(Boolean).slice(0, 6).join(" | ").slice(0, 300)}`);
        }
      }

      const archivoDe = (red) => armados.find((a) => a.red === red)?.nombre ?? null;
      pieza.reel = archivoDe("ig");
      pieza.reelFb = archivoDe("fb");
      pieza.reelYt = archivoDe("yt");
      pieza.reelTk = archivoDe("tk");
      pieza.reelEstilo = armados.map((a) => `${a.red}:${a.estilo}`).join(",");

      /* CORTE 16:9 PARA LA TELE (23/10/2026).
         El vertical no se puede recortar sin decapitar a la gente, así que se renderiza aparte:
         misma foto, mismo texto, encuadre horizontal. Va al mismo YouTube que el Short. */
      let nombreTv = null;
      try {
        nombreTv = `reel-tv-${slugDePieza(pieza)}`;
        /* La tele también tiene sus propias fotos: es la cuarta pantalla y no repite la del Short. */
        const fotosTv = fotosDe("tv");
        const argsTv = pieza.saludo
          ? [
              join(aqui, "reel-saludo.mjs"),
              "--titulo", pieza.titular,
              "--bajada", pieza.bajada ?? "",
              "--kicker", pieza.kicker ?? "",
              "--foto", fotosTv[0] ?? fondoPrincipal,
              "--formato", "tv",
              "--fecha", pieza.fecha,
              "--salida", nombreTv,
              ...(vozDelDia ? ["--voz", vozDelDia] : [])
            ]
          : [
          join(aqui, "reel-tv.mjs"),
          "--foto", fotosTv[0] ?? fondoPrincipal,
        /* Las otras dos imágenes alimentan las escenas 2 y 3 del aviso de tele. Si alguna falló
           y no existe, reel-tv reutiliza la anterior y recorta distinto: nunca queda sin plano. */
        ...(fotosTv[1] ? ["--foto2", fotosTv[1]] : []),
        ...(fotosTv[2] ? ["--foto3", fotosTv[2]] : []),
          "--kicker", pieza.etiqueta ?? "FULBITO ARENA",
          "--titular", pieza.titular,
          "--beneficio", brief.puente ?? "",
          "--beneficios", (BENEFICIOS[pieza.pilar] ?? BENEFICIOS.plataforma).join("|"),
          "--sticker", pieza.badge ?? "",
          "--cta", pieza.cta ?? "",
          "--fecha", pieza.fecha,
          "--red", "tv",
          "--salida", nombreTv
        ];
        if (musicaTv) {
          argsTv.push("--audio", musicaTv.ruta, "--audio-inicio", String(musicaTv.desde + 7));
        }
        if (haySonidos) argsTv.push("--sonidos", carpetaSonidos);
        execFileSync(process.execPath, argsTv, { stdio: "pipe", timeout: 300000 });
        pieza.reelTv = `${nombreTv}.mp4`;
        console.log(`Corte 16:9 armado: ${nombreTv}.mp4`);
      } catch (error) {
        const detalle = (error.stderr ? error.stderr.toString() : String(error.message)).split("\n").filter(Boolean).slice(-2).join(" | ");
        console.log(`Sin corte 16:9: ${detalle.slice(0, 300)}`);
        nombreTv = null;
      }

      /* Metadatos para YouTube: el vertical va como Short y el horizontal como video común.
         El título del Short lleva #Shorts porque así lo indexa YouTube. */
      const tituloBase = pieza.titular.replace(/\n/g, " ").trim();
      const descripcion = [
        pieza.bajada ? pieza.bajada.replace(/\n/g, " ") : "",
        "",
        brief.puente ?? "",
        "",
        /* SIN ENLACE EN LA DESCRIPCIÓN (24/10/2026). El dueño pidió que la URL no viaje en el texto:
           el enlace vive en el cierre del video (el endcard dice fulbitoarena.com.ar) y nada más.
           La descripción queda con el copy y los hashtags, que son los que ordenan la búsqueda. */
        "Organizá tu torneo gratis",
        "",
        "#Fulbito #FutbolBarrial #FutbolAmateur"
      ]
        .filter((l) => l !== undefined)
        .join("\n")
        .trim();

      /* A YouTube va el corte propio de YouTube, no el de Instagram: es otro modelo.
       *
       * EL MANIFIESTO SE ARMA MIRANDO EL DISCO, NO LAS VARIABLES EN MEMORIA (26/10/2026).
       * El 26/10 `pieza.reelYt` y `nombreTv` llegaron vacios al escribir y el manifiesto salio en `[]`
       * -2 bytes- aunque los cinco mp4 ya estaban renderizados en `contenido/reels` (2,38 / 2,00 /
       * 0,51 / 4,82 / 4,31 MB). `subir-youtube.mjs` recorrio una lista vacia, no subio nada, no fallo,
       * y el dia quedo publicado sin Short y sin 16:9.
       * El mp4 en disco es la prueba de que el video existe: si esta, la entrada va. Una variable en
       * memoria que se perdio no puede borrar un video que ya esta armado. */
  const nombreShortEnDisco = `reel-yt-${slugDePieza(pieza)}.mp4`;
  const nombreTvEnDisco = `reel-tv-${slugDePieza(pieza)}.mp4`;
      const estaEnReels = (nombre) => existsSync(join(raiz, "contenido", "reels", nombre));
      const nombreShort = pieza.reelYt ?? (estaEnReels(nombreShortEnDisco) ? nombreShortEnDisco : null);
      /* CON EXTENSION, SIEMPRE (26/10/2026). `nombreTv` es el nombre SIN `.mp4` —se lo pasa a
         reel-tv como `--salida` y el script le agrega la extension—. Usarlo tal cual armaba la entrada
         `contenido/reels/reel-tv-2026-10-26-plataforma-todo`, sin `.mp4`, y `subir-youtube.mjs` la
         descartaba con "falta contenido/...". El mp4 en disco se llamaba
         `reel-tv-2026-10-26-plataforma-todo.mp4` y nunca se subia: el 16:9 quedaba bloqueado.
         El vertical no tenia el problema porque `pieza.reelYt` ya viene con `.mp4` desde `archivoDe`. */
      const nombreHorizontal = nombreTv
        ? `${nombreTv}.mp4`
        : estaEnReels(nombreTvEnDisco)
          ? nombreTvEnDisco
          : null;
      const subidas = [];
      if (nombreShort) {
        subidas.push({
          archivo: `contenido/reels/${nombreShort}`,
          titulo: `${tituloBase} #Shorts`,
          descripcion,
          tags: "fulbito,futbol barrial,futbol amateur,torneos,canchas"
        });
      }
      if (nombreHorizontal) {
        subidas.push({
          archivo: `contenido/reels/${nombreHorizontal}`,
          titulo: tituloBase,
          descripcion,
          tags: "fulbito,futbol barrial,futbol amateur,torneos,canchas"
        });
      }
      /* TRES VIDEOS POR PIEZA, SIEMPRE (26/10/2026). Vertical para IG y FB, Short y 16:9 para YouTube.
         Si esta corrida no dejo dos entradas para YouTube -una vertical y una horizontal-, la pieza
         esta incompleta y se dice aca, con el nombre del archivo que falta, sin esperar a que alguien
         compare tamanos a mano. */
      if (subidas.length < 2) {
        console.error(
          `::error::youtube: la pieza ${pieza.fecha}-${pieza.pilar}-${pieza.angulo} quedo con ${subidas.length} de 2 videos. ` +
            `Falta ${nombreShort ? "el 16:9" : "el Short"} en contenido/reels.`
        );
      }
      /*
       * NO PISAR UN MANIFIESTO QUE YA TIENE VIDEOS (26/10/2026).
       *
       * El archivo se reescribe entero en cada corrida. El 26/10 la lista se habia escrito bien en una
       * corrida temprana y una corrida posterior -en la que fallaron los renders vertical y 16:9- la piso
       * con `[]`. Los cinco mp4 seguian en contenido/reels (4,31 y 4,82 MB entre ellos) y el dia quedo
       * publicado sin video, sin un solo error.
       *
       * Regla: si esta corrida no produjo ningun video pero el manifiesto ya tiene entradas validas, se
       * conserva el que sirve. Perder un dia de publicacion es peor que publicar un video que ya estaba
       * renderizado.
       */
      const rutaManifiesto = join(carpetaDia, "youtube.json");
      let previas = [];
      try {
        const leido = JSON.parse(readFileSync(rutaManifiesto, "utf8"));
        previas = Array.isArray(leido) ? leido : [];
      } catch {
        previas = [];
      }
      const previasValidas = previas.filter((x) => x && x.archivo && !x.faltante);

      if (!subidas.length && previasValidas.length) {
        console.warn(
          `youtube: esta corrida no produjo videos, pero el manifiesto ya tiene ${previasValidas.length}. NO se pisa.`
        );
      } else {
        writeFileSync(rutaManifiesto, JSON.stringify(subidas, null, 2), "utf8");
      }

      /*
       * QUE EL FALLO DEJE RASTRO (26/10/2026).
       *
       * El 26/10 este manifiesto salio en `[]` -2 bytes- porque `pieza.reelYt` y `nombreTv` llegaron
       * vacios al momento de escribir, aunque los cinco mp4 SI estaban en contenido/reels (2,38 / 2,00 /
       * 0,51 / 4,82 / 4,31 MB). Aguas abajo, `subir-youtube.mjs` leyo la lista vacia, itero cero veces,
       * no subio nada, NO fallo y no escribio la clave `youtube`: el dia quedo como publicado sin video.
       *
       * Nadie se entero hasta que alguien comparo tamanos de archivo a mano. Este bloque existe para que
       * eso no vuelva a pasar en silencio: si no hay nada para subir, se dice por consola con el conteo,
       * y queda escrito un `_diagnostico` en el propio manifiesto para leerlo despues sin reconstruir la
       * historia.
       *
       * PENDIENTE, y es el arreglo de fondo: armar `subidas` mirando los archivos en disco en vez de las
       * variables en memoria, que es lo que fallo. No se hace aca porque necesita comprobar los imports
       * de este archivo y no quiero romper el generador entero por una suposicion.
       */
      if (!subidas.length && !previasValidas.length) {
        const senal = {
          cuando: new Date().toISOString(),
          motivo: "el generador no produjo nombre para el vertical ni para el 16:9 al escribir el manifiesto",
          queMirar: [
            `contenido/reels/reel-yt-<fecha>-<slug>.mp4  (Short)`,
            `contenido/reels/reel-tv-<fecha>-<slug>.mp4  (16:9)`
          ],
          consecuencia: "subir-youtube no sube nada, no falla, y el dia queda publicado sin video"
        };
        console.warn("youtube: manifiesto VACIO - no se va a subir nada. " + senal.motivo);
        console.warn("youtube: revisar si los mp4 existen en contenido/reels antes de dar el dia por cerrado.");
        /* El manifiesto se queda como array vacio: `subir-youtube.mjs` lo recorre con for-of y cambiar
           la forma lo haria romper con un TypeError en vez de avisar. El diagnostico va al lado. */
        writeFileSync(
          join(carpetaDia, "youtube-diagnostico.json"),
          JSON.stringify(senal, null, 2),
          "utf8"
        );
      }

      /* TikTok quiere pie corto y hashtags, no párrafo: la descripción larga funciona en YouTube,
         acá se lee como spam. */
      /* LAS ETIQUETAS SALEN DE LA MISMA FUENTE QUE EL RESTO DEL PIE (26/10/2026).
         Acá había `hashtags`, un nombre que no existe en ningún ámbito de este archivo: el bloque
         tiraba `ReferenceError: hashtags is not defined`, el catch de abajo lo imprimía como
         "Sin reel: ..." y se perdía todo lo que venía después. La fuente real es `hashtagsDe(pilar)`
         de `hashtags.mjs`, que es la misma que usan `pantalla.mjs` y `enlace.mjs` para el pie. */
      const etiquetas = String(pieza.hashtags ?? hashtagsDe(pieza.pilar)).split("\n").join(" ").trim();
      const piezaTikTok = {
        video: pieza.reelTk ? `contenido/reels/${pieza.reelTk}` : null,
        reel: pieza.reelTk ?? null,
        titulo: `${tituloBase} ${etiquetas}`.trim().slice(0, 2200)
      };
      writeFileSync(join(carpetaDia, "tiktok.json"), JSON.stringify(piezaTikTok, null, 2), "utf8");
    } catch (error) {
      /* Las primeras líneas del stderr son las que dicen qué falló; las últimas son el stack de Node. */
      const crudo = error.stderr ? error.stderr.toString() : String(error.message);
      const detalle = crudo.split("\n").filter(Boolean).slice(0, 8).join(" | ");
      console.log(`Sin reel: ${detalle.slice(0, 900)}`);
    }
  }

  /* Slides 2 y 3: solo foto, sin texto, para que la publicación se pueda deslizar en Facebook e
     Instagram. Van con fotos distintas a la principal y a la segunda del díptico. Si por lo que sea
     no se pueden dibujar, la publicación sale con una sola imagen. */
  if (pieza.tipo === "foto") {
    /* El número de láminas viaja en la pieza: este bucle dibuja después de elegir, en otro ámbito. */
    for (const [indiceSlide, numero] of [2, 3, 4].slice(0, pieza.laminasExtra ?? 2).entries()) {
      /* Si la IA trajo la lámina, se usa esa: la galería es el auxilio, no la regla. El plano sale del
         reparto (`igFeed`), no del orden de generación: ahora se generan en orden de prioridad. */
      const iaDeLamina = fotoDe(planFotos.igFeed?.[indiceSlide + 1] ?? null);
      /* Cada lámina extra vende algo concreto, con la misma identidad de la portada. */
      const beneficios = BENEFICIOS[pieza.pilar] ?? BENEFICIOS.plataforma;
      /* Con cuatro beneficios, el punto de arranque corre cada pieza: la lámina 2 no abre siempre
         con la misma frase. */
      const desfaseBeneficios = historial.length % beneficios.length;
      const svgExtra = dibujarFoto({
        estilo: pieza.estilo,
        boton: pieza.boton,
        acento: pieza.acento,
        fondo: iaDeLamina ?? fondoPrincipal,
        logo: join(raiz, "public", "assets", "logo-fulbito-transparente.png"),
        kicker: pieza.kicker ?? pieza.etiqueta ?? "FULBITO ARENA",
        /* El beneficio no cae siempre en el mismo orden y el bloque de texto cambia de lugar:
           abajo, arriba y en bloque. Así dos láminas seguidas no se leen igual ni se componen igual. */
        titular: beneficios[(indiceSlide + desfaseBeneficios) % beneficios.length] ?? beneficios[0],
        sticker: esGratis ? "organizá gratis" : "",
        layout: LAYOUTS_LAMINA[indiceSlide % LAYOUTS_LAMINA.length],
        cta: esGratis ? "Empezá gratis" : "Entrá a Fulbito",
        badge: pieza.badge,
        badgeEstilo: (pieza.badgeEstilo + indiceSlide + 1) % 3,
        formato: pieza.formato
      });
      writeFileSync(join(carpetaDia, nombre.replace(/\.svg$/, `-${numero}.svg`)), svgExtra, "utf8");
    }
  }
}

/* SI NO SE GENERÓ NADA, NO SE ESCRIBE NADA (28/10/2026).
   Antes el calendario se reescribía siempre. Con la guarda, una corrida que saltea el día habría
   escrito un calendario sin ese día: la pieza quedaba en el disco y el motor no la conocía. Se sale
   antes de tocar ningún archivo, y en verde: no generar tampoco es un error. */
if (!piezas.length) {
  console.log(`Nada que generar para ${cantidad === 1 ? "la fecha pedida" : "las fechas pedidas"}.`);
  for (const fecha of salteadas) console.log(`  - ${fecha}: ya tenía pieza y videos`);
  console.log("::notice::No se generó nada nuevo: la pieza ya existe. El calendario quedó como estaba.");
  process.exit(0);
}

const porDia = piezas.reduce((acc, pieza) => {
  (acc[pieza.fecha] ??= []).push({
    hora: pieza.hora,
    ventana: pieza.ventana,
    iso: pieza.iso,
    pilar: pieza.pilar,
    angulo: pieza.angulo,
    layout: pieza.layout,
    titular: pieza.titular.replace(/\n/g, " "),
    imagen: pieza.imagen,
    imagen2: pieza.imagen2 ?? null,
    imagenIa: pieza.imagenIa ?? null,
    sticker: pieza.sticker,
    estilo: pieza.estilo,
    boton: pieza.boton,
    acento: pieza.acento,
    bajada: pieza.bajada,
    cta: pieza.cta,
    enlace: pieza.enlace,
    /* La identidad viaja al calendario (27/10/2026). El que rasteriza y el que publica calculan el
       nombre del archivo desde acá: si falta, la portada y el video salen con sufijos distintos y el
       reel no se encuentra — se publica sin video, sin que nadie se entere. */
     id: pieza.id,
     /* El nombre exacto que usaron los videos, para que nadie lo recalcule distinto (27/10/2026). */
     slug: slugDePieza(pieza),
     archivo: pieza.archivo,
    /* LOS DÍAS DE FÁBRICA YA TRAEN SU PIE (22/12/2026): el guion o el saludo lo escribieron arriba;
       recalcularlo acá desde el banco lo pisaba con el texto de otro tema. */
    pie: pieza.guion || pieza.saludo ? pieza.pie : pieDePublicacion(pieza, pieza.enlace),
    comentario: pieza.guion || pieza.saludo ? pieza.comentario : comentarioDePublicacion(pieza, pieza.enlace),
     modelo: pieza.modelo ?? null,
     /* El formato tiene que viajar al calendario: el que rasteriza y el que publica leen de acá, no
        del objeto en memoria. Sin esto, la historia se recortaba a 4:5. */
     formato: pieza.formato,
     formatoPublicacion: pieza.formatoPublicacion,
     laminasExtra: pieza.laminasExtra ?? 0,
     reelEstilo: pieza.reelEstilo ?? null,
     /* La portada de Facebook es un archivo propio: publicar.mjs tiene que rasterizarla aparte. */
     archivoFacebook: pieza.archivoFacebook ?? null,
     fotosRedes: pieza.fotosRedes ?? null,
   });
  return acc;
}, {});

/* EL CALENDARIO SE MEZCLA, NO SE PISA (28/10/2026).
   Antes se escribía con lo único que había generado esta corrida. Dos consecuencias: generar el día de
   mañana borraba los días ya planificados, y una corrida que salteaba una fecha la hacía desaparecer.
   Ahora se conserva lo anterior y lo nuevo gana en su fecha. Se descarta lo de anteayer para atrás: una
   pieza de hace tres días no se va a publicar, y el archivo no tiene por qué crecer sin fin. */
const porDiaFinal = { ...(calendarioPrevio.dias ?? {}), ...porDia };
const desdeCuandoVale = fechaMenosDias(ahoraArgentina().fecha, 1);
for (const fecha of Object.keys(porDiaFinal)) {
  if (fecha < desdeCuandoVale) delete porDiaFinal[fecha];
}

writeFileSync(
  archivoCalendario,
  JSON.stringify({ generado: new Date().toISOString(), semilla, formato: formatoPedido, dias: porDiaFinal }, null, 2),
  "utf8"
);

writeFileSync(
  archivoHistorial,
  JSON.stringify(
    [
      ...historial,
      ...piezas.map((p) => ({
        id: p.id,
        titular: p.titular.replace(/\n/g, " "),
        imagen: p.imagen,
        fecha: p.fecha,
        hora: p.hora,
        archivo: p.archivo,
        /* Lo que antes no se registraba y por eso la variedad no se podía auditar. */
        formato: p.formato ?? null,
        tipo: p.tipo ?? null,
        musica: p.musica ?? null,
        gancho: p.gancho ?? null,
        reelEstilo: p.reelEstilo ?? null,
        imagenesIa: p.imagenesIa ?? [],
        /* La firma y la semilla viajan al historial: sin esto la variedad no se puede auditar y una
           pieza repetida no se puede detectar. Las piezas viejas quedan en null, a propósito. */
        firma: p.firma ?? null,
        semilla,
        tema: p.brief?.tema ?? null
      }))
    ],
    null,
    2
  ),
  "utf8"
);

/* Las piezas quedan anotadas como programadas: cuando se publiquen, se cargan sus métricas. */
estado.piezas = [
  ...(estado.piezas ?? []),
  ...piezas.map((p) => ({ fecha: p.fecha, hora: p.hora, id: p.id, archivo: p.archivo, estado: "programada" }))
];
writeFileSync(archivoAprendizaje, JSON.stringify(estado, null, 2), "utf8");

/* La memoria de la fábrica: qué guion se usó cada día (ver planificador.mjs). */
writeFileSync(join(carpeta, "guiones-usados.json"), JSON.stringify(estadoGuiones, null, 2), "utf8");

/* NADIE PUBLICA UN DÍA SIN VIDEO (28/10/2026).
   El 27/10 el motor salió en VERDE con CERO reels. Faltaba el import de `statSync` en sonido.mjs y
   los cinco renders murieron con ReferenceError. Cada falla se imprimió como "Sin reel IG: ..." y
   el proceso terminó en 0: el día quedó programado sin un solo video y nadie se enteró hasta que
   se miraron los archivos a mano. Un día sin video es un día perdido, pero un día perdido que dice
   que salió bien es peor, porque apaga la alarma. Ahora la corrida se pone en rojo y dice por qué. */
const sinVideo = piezas.filter((p) => !p.reel && !p.reelYt && !p.reelTk && !p.reelTv);
if (sinVideo.length) {
  for (const p of sinVideo) {
    console.error(`::error::${p.fecha}-${p.pilar}-${p.angulo}: no se armó ningún video.`);
  }
  console.error(`Corrida sin video en ${sinVideo.length} de ${piezas.length} piezas. No se publica nada.`);
  process.exit(1);
}

console.log(`\n${piezas.length} piezas · formato ${formatoPedido} · semilla ${semilla}`);
console.log(
  `Combinaciones posibles: ${combinacionesDisponibles()} · usadas: ${usadas.size} · publicaciones medidas: ${estado.publicadas}\n`
);
for (const pieza of piezas) {
  console.log(
    `${pieza.fecha} ${pieza.hora} (${pieza.ventana.padEnd(11)}) ${pieza.pilar.padEnd(12)} ${pieza.angulo.padEnd(11)} ${pieza.titular.replace(/\n/g, " ")}`
  );
}
console.log(`\nMotivo del horario: ${piezas[0].motivo}`);
console.log(`Calendario: contenido/calendario.json`);
