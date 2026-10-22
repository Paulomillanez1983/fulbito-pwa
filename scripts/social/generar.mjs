#!/usr/bin/env node
/**
 * GENERADOR DE CONTENIDO (21/10/2026)
 *
 *   node scripts/social/generar.mjs --cantidad 7
 *   node scripts/social/generar.mjs --cantidad 3 --pilar cancha --desde 2026-10-25
 *
 * Una pieza por día, en un horario elegido por el motor de aprendizaje: al principio al azar dentro
 * de las ventanas, y con el correr de las mediciones cada vez más cerca de lo que rinde.
 *
 * No publica: deja la placa, el texto y el horario listos en `contenido/`.
 * Para cargar cómo rindió cada una: `node scripts/social/resultado.mjs --hora 07:15 --likes 12 ...`
 */

import { mkdirSync, readFileSync, writeFileSync, existsSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { PILARES, combinacionesDisponibles, generarPieza, prng } from "./motor.mjs";
import { dibujarPieza, pieDePublicacion } from "./pantalla.mjs";
import { comentarioDePublicacion } from "./enlace.mjs";
import { dibujarFoto } from "./foto.mjs";
import { ocasionPara } from "./eventos.mjs";
import { bloqueDe, elegirFranja, estadoInicial, franjasPosibles, ventanaDe } from "./aprendizaje.mjs";
import { ahoraArgentina, horaPorDelante } from "./horario.mjs";
import { VENTANA_SIN_REPETIR, elegirFoto } from "./fotos.mjs";
import { leerContexto } from "./contexto.mjs";
import { construirPrompt } from "./director-arte.mjs";
import { dimensiones, generarImagen, proveedorDisponible } from "./imagen.mjs";
import { elegirMusica } from "./musica.mjs";
import { fraseModelo, leyendaModelo } from "./modelo.mjs";
import { sumarPistaDeJamendo } from "./jamendo.mjs";
import { execFileSync } from "node:child_process";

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
    semilla: Number(valor("semilla", String(Date.now() % 100000)))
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

const { cantidad, formato: formatoPedido, pilar, desde, semilla, tipo: tipoPedido } = argumentos();

if (pilar && !PILARES[pilar]) {
  console.error(`Pilar desconocido: ${pilar}. Opciones: ${Object.keys(PILARES).join(", ")}`);
  process.exit(1);
}

const historial = leerJson(archivoHistorial, []);
const estado = leerJson(archivoAprendizaje, estadoInicial());
const usadas = new Set(historial.map((pieza) => pieza.id));
/* Fotos de las últimas piezas: no se repiten mientras sigan en la ventana. Ver otos.mjs. */
let fotosRecientes = historial.slice(-VENTANA_SIN_REPETIR).map((p) => p.imagen).filter(Boolean);
/* Se completa después de definir GENERO, más abajo. */
let generosRecientes = [];
const titularesUsados = new Set(
  historial.map((pieza) => (pieza.titular ?? "").toLowerCase()).filter(Boolean)
);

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
const BENEFICIOS = {
  organizador: ["Fixture automático, sin planillas", "Cobrá inscripciones desde la app"],
  club: ["Todas tus categorías en un lugar", "Torneos gratis para tu club"],
  escuela: ["Seguimiento de cada alumno", "Turnos y asistencia ordenados"],
  federacion: ["Ligas y torneos oficiales", "Tablas actualizadas solas"],
  equipo: ["Invitá jugadores con un link", "Cuotas y asistencia claras"],
  jugador: ["Encontrá equipo cerca de casa", "Tu historial en un perfil"],
  femenino: ["Fútbol femenino con fixture propio", "Encontrá tu próximo equipo"],
  cancha: ["Publicá tus horarios gratis", "Reservas sin llamadas"],
  profe: ["Tus clases, con alumnos y turnos", "Publicá gratis tus entrenamientos"],
  plataforma: ["Organizá torneos gratis", "Jugá, organizá y reservá en un lugar"]
};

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
    evitarAngulos: new Set(ultimosAngulos.slice(-4)),
    evitarTitulares: titularesUsados
  });

  /* El banco se agotó. Antes que dejar el perfil sin publicar, se recicla una combinación vieja:
     repetir un ángulo de hace meses es menos grave que un día vacío. */
  if (!pieza) {
    pieza = generarPieza({ rng, usadas: new Set(), pilarPreferido: pilar ?? null, ocasion });
    if (pieza) pieza.reciclada = true;
  }

  if (!pieza) {
    console.error("No hay material ni siquiera para reciclar. Revisá motor.mjs.");
    break;
  }

  usadas.add(pieza.id);
  titularesUsados.add(pieza.titular.replace(/\n/g, " ").toLowerCase());
  ultimosPilares.push(pieza.pilar);
  ultimosAngulos.push(`${pieza.pilar}|${pieza.angulo}`);

  const cuentan = (genero) => generosRecientes.filter((g) => g === genero).length;
  const atrasado = cuentan("mujeres") <= cuentan("hombres") ? "mujeres" : "hombres";

  const poolDelPilar = [...new Set([...contexto.fotos, ...(FOTOS[pieza.pilar] ?? TODAS_LAS_FOTOS)])];
  const imagen = elegirFoto({
    delPilar: poolDelPilar,
    todas: TODAS_LAS_FOTOS,
    genero: GENERO,
    atrasado,
    recientes: fotosRecientes,
    rng
  });

  fotosRecientes.push(imagen);
  if (fotosRecientes.length > VENTANA_SIN_REPETIR) fotosRecientes.shift();
  generosRecientes.push(GENERO[imagen]);
  if (generosRecientes.length > 8) generosRecientes.shift();

  const formato = formatoPedido === "mezcla" ? (i % 2 === 0 ? "post" : "historia") : formatoPedido;
  /* Enlace corto: la atribución la agrega el redirect de /app/[seccion]. */
  /* Un solo enlace, corto, que abre la app. Las rutas largas con parámetros se ven a dirección de
     seguimiento y bajan la confianza; la atribución se mide del lado del sitio. */
  const enlace = "https://fulbitoarena.com.ar";

  /* El modelo va en las dos formas: la frase que explica, para el texto, y la leyenda corta, para el
     reel. Sin esto, "todas sus categorías" + GRATIS se leía como que cada equipo jugaba sin costo. */
  const modelo = fraseModelo(pieza.pilar, fechaTexto);
  const leyenda = leyendaModelo(pieza.pilar, fechaTexto);

  piezas.push({
    ...pieza,
    modelo,
    leyenda,
    formato,
    fecha: fechaTexto,
    hora: eleccion.hora,
    motivo: eleccion.motivo,
    imagen,
    poolDelPilar,
    generoAtrasado: atrasado,
    ocasion: pieza.ocasion,
    /* La foto hiperrealista es la regla. La pantalla del producto queda como opcion explicita:
       `--tipo pantalla` o `--tipo mezcla`. */
    tipo: tipoPedido === "mezcla" ? (i % 2 === 0 ? "foto" : "pantalla") : tipoPedido,
    ventana: ventanaDe(eleccion.hora),
    iso: `${fechaTexto}T${eleccion.hora}:00-03:00`,
    enlace,
    /* El enlace no va en el pie: se publica como primer comentario. Ver `enlace.mjs`. */
    pie: pieDePublicacion({ ...pieza, modelo, fecha: fechaTexto }, enlace),
    comentario: comentarioDePublicacion({ ...pieza, modelo, fecha: fechaTexto }, enlace)
  });
}

if (!piezas.length) process.exit(1);

for (const [indice, pieza] of piezas.entries()) {
  const carpetaDia = join(carpeta, pieza.fecha);
  mkdirSync(carpetaDia, { recursive: true });
  const nombre = `${pieza.pilar}-${pieza.angulo}-${pieza.layout}.svg`;
  /* Rotación de voz por índice, no al azar: con sorteo podían salir tres iguales seguidas, que es
     justo lo que se quería evitar. Tres estilos de letra y cuatro botones que no coinciden entre sí
     hasta la doceava pieza. */
  const ESTILOS_VOZ = ["impacto", "editorial", "tecnica"];
  const BOTONES_VOZ = ["cinta", "sombra", "arco", "flecha"];
  const ACENTOS = ["#ffd23f", "#c6ff4a", "#ff8a3d"];
  const indiceVoz = historial.length + indice;
  pieza.estilo = pieza.estilo ?? ESTILOS_VOZ[indiceVoz % ESTILOS_VOZ.length];
  pieza.boton = pieza.boton ?? BOTONES_VOZ[indiceVoz % BOTONES_VOZ.length];
  pieza.acento = pieza.acento ?? ACENTOS[indiceVoz % ACENTOS.length];

  /* Una de cada cuatro piezas lleva DOS fotos con corte inclinado. La variedad de composición se nota
     más que la variedad de foto: dos piezas con la misma imagen se ven distintas si están partidas. */
  const usaDiptico = pieza.tipo === "foto" && indiceVoz % 4 === 3;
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
  const esGratis = PILARES_GRATIS.includes(pieza.pilar);
  pieza.badge = esGratis ? "GRATIS" : null;
  /* El sello cambia de forma y de ángulo: la misma pastilla todos los días aburre. */
  pieza.badgeEstilo = indiceVoz % 3;
  if (esGratis && !/gratis/i.test(pieza.cta ?? "")) pieza.cta = `${pieza.cta} gratis`;

  /* La foto del día: si hay proveedor configurado se dibuja la escena según el tema. Si falla, se usa
     la biblioteca. La publicación nunca depende de que la IA responda. */
  let fondoPrincipal = join(raiz, "public", "assets", "ia", pieza.imagen);
  if (pieza.tipo === "foto" && proveedorDisponible()) {
    /* PREVISIONALIZACIÓN: la imagen no se publica porque sí. Se pide en el encuadre final (4:5) y se
       comprueba que haya vuelto así. Si vuelve cuadrada, se recortaría y podría cortar una cabeza, así
       que se descarta y se regenera. Dos intentos; si los dos fallan, va la foto de la biblioteca. */
    for (let intento = 1; intento <= 2; intento += 1) {
      try {
        const { prompt } = construirPrompt({
          tema: contexto.tema,
          genero: pieza.pilar === "femenino" ? "mujeres" : "mixto",
          semilla: indiceVoz + new Date().getDate() + intento
        });
        const generada = await generarImagen(prompt, { ancho: 1080, alto: 1350 });
        if (!generada) break;

        const { tipo, ancho, alto } = dimensiones(generada.buffer);
        const relacion = ancho / alto;
        if (Math.abs(relacion - 0.8) > 0.02) {
          console.log(`Imagen descartada: ${ancho}x${alto} no es 4:5. Se regenera.`);
          continue;
        }

        const nombreIa = `${pieza.fecha}-${pieza.pilar}-${pieza.angulo}-ia.${tipo === "png" ? "png" : "jpg"}`;
        const rutaIa = join(carpetaDia, nombreIa);
        writeFileSync(rutaIa, generada.buffer);
        fondoPrincipal = rutaIa;
        pieza.imagenIa = nombreIa;
        console.log(`Imagen aprobada: ${ancho}x${alto} con ${generada.proveedor} (intento ${intento}).`);
        break;
      } catch (error) {
        console.log(`Intento ${intento} sin imagen: ${error.message}`);
      }
    }
  }
  const svg =
    pieza.tipo === "foto"
      ? dibujarFoto({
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
        })
      : dibujarPieza({ ...pieza, kicker: pieza.kicker ?? pieza.etiqueta, escena: escenaDe(pieza.pilar, rng) });

  writeFileSync(join(carpetaDia, nombre), svg, "utf8");
  pieza.archivo = `contenido/${pieza.fecha}/${nombre}`;

  /* El reel se arma solo, con una pista distinta cada vez. Si ffmpeg falla, la publicacion queda con
     las laminas y no se pierde el dia. */
  if (pieza.tipo === "foto") {
    try {
      /* Primero se intenta sumar una pista nueva de Jamendo. Si la API no está o falla, la biblioteca
         local —las 15 pistas versionadas— sigue funcionando igual. Nunca se borra una pista existente. */
      try {
        const nueva = await sumarPistaDeJamendo({
          clientId: process.env.JAMENDO_CLIENT_ID,
          carpeta: join(raiz, "public", "assets", "musica"),
          registro: join(raiz, "contenido", "musica-jamendo.json")
        });
        console.log(
          nueva.estado === "ok"
            ? `Jamendo sumó "${nueva.nombre}" (${nueva.artista}, ${nueva.genero}).`
            : `Jamendo: ${nueva.estado}${nueva.detalle ? ` (${nueva.detalle})` : ""}. Se usa la biblioteca.`
        );
      } catch (error) {
        console.log(`Jamendo no respondió (${String(error.message).slice(0, 120)}). Se usa la biblioteca.`);
      }
      const musica = elegirMusica({
        carpeta: join(raiz, "public", "assets", "musica"),
        registro: join(raiz, "contenido", "musica-usada.json"),
        fecha: pieza.fecha,
        necesarios: 12
      });
      const nombreReel = `reel-${pieza.fecha}-${pieza.pilar}-${pieza.angulo}`;
      const argumentos = [
        join(aqui, "reel.mjs"),
        "--foto", fondoPrincipal,
        "--kicker", pieza.etiqueta ?? "FULBITO ARENA",
        "--titular", pieza.titular,
        "--sticker", pieza.badge ?? "",
        "--cta", pieza.cta ?? "",
        "--gancho", GANCHOS[pieza.pilar] ?? GANCHOS.plataforma,
        "--modelo", pieza.leyenda ?? "",
        "--fuente", "Fulbito Arena",
        "--salida", nombreReel
      ];
      if (musica) {
        argumentos.push("--audio", musica.ruta);
        if (musica.desde > 0) argumentos.push("--audio-inicio", String(musica.desde));
      }
      execFileSync(process.execPath, argumentos, { stdio: "pipe", timeout: 240000 });
      pieza.reel = `${nombreReel}.mp4`;
      console.log(`Reel armado${musica ? ` con "${musica.nombre}" desde ${musica.desde}s (${musica.sinUsar} de ${musica.total} sin sonar)` : " sin musica"}.`);
    } catch (error) {
      const detalle = (error.stderr ? error.stderr.toString() : String(error.message)).split("\n").filter(Boolean).slice(-3).join(" | ");
      console.log(`Sin reel: ${detalle.slice(0, 400)}`);
    }
  }

  /* Slides 2 y 3: solo foto, sin texto, para que la publicación se pueda deslizar en Facebook e
     Instagram. Van con fotos distintas a la principal y a la segunda del díptico. Si por lo que sea
     no se pueden dibujar, la publicación sale con una sola imagen. */
  if (pieza.tipo === "foto") {
    for (const [indiceSlide, numero] of [2, 3].entries()) {
      const otra = elegirFoto({
        delPilar: poolDelPilar,
        todas: TODAS_LAS_FOTOS,
        genero: GENERO,
        atrasado,
        recientes: fotosRecientes,
        rng
      });
      fotosRecientes.push(otra);
      if (fotosRecientes.length > VENTANA_SIN_REPETIR) fotosRecientes.shift();
      /* Cada lámina extra vende algo concreto, con la misma identidad de la portada. */
      const beneficios = BENEFICIOS[pieza.pilar] ?? BENEFICIOS.plataforma;
      const svgExtra = dibujarFoto({
        estilo: pieza.estilo,
        boton: pieza.boton,
        acento: pieza.acento,
        fondo: join(raiz, "public", "assets", "ia", otra),
        logo: join(raiz, "public", "assets", "logo-fulbito-transparente.png"),
        kicker: pieza.kicker ?? pieza.etiqueta ?? "FULBITO ARENA",
        titular: beneficios[indiceSlide] ?? beneficios[0],
        sticker: esGratis ? "gratis" : "",
        layout: "abajo",
        cta: esGratis ? "Empezá gratis" : "Entrá a Fulbito",
        badge: pieza.badge,
        badgeEstilo: (pieza.badgeEstilo + indiceSlide + 1) % 3,
        formato: pieza.formato
      });
      writeFileSync(join(carpetaDia, nombre.replace(/\.svg$/, `-${numero}.svg`)), svgExtra, "utf8");
    }
  }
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
    archivo: pieza.archivo,
    pie: pieDePublicacion(pieza, pieza.enlace),
    comentario: comentarioDePublicacion(pieza, pieza.enlace),
    modelo: pieza.modelo ?? null,
  });
  return acc;
}, {});

writeFileSync(
  join(carpeta, "calendario.json"),
  JSON.stringify({ generado: new Date().toISOString(), semilla, formato: formatoPedido, dias: porDia }, null, 2),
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
        archivo: p.archivo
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
