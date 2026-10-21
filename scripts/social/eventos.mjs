/**
 * EL CALENDARIO, EN VOZ BAJA (21/10/2026).
 *
 * Regla que ordena todo este archivo: **la fecha no se nombra**. Un post que dice "Festejá el Día del
 * Padre en la cancha" suena a tarjeta de supermercado y lo saltea todo el mundo. Lo que funciona es
 * lo subliminal: hablar del fútbol que esa fecha evoca y dejar que el que corresponde se reconozca.
 *
 *   Día del Padre  → "ovación para el primero que te llevó a la cancha"
 *   Día de la Madre → "las que juegan y las que alientan desde el alambrado"
 *   Día del Niño   → "hasta que se haga de noche"
 *   Fin de año     → "el último partido del año"
 *
 * Nunca aparece la palabra de la efeméride. Aparece la escena.
 *
 * Dos tipos de fecha:
 *   - **Fijas**, que no se mueven: Reyes, Día del Amigo, Primavera.
 *   - **Calculadas**, como el Día del Padre (tercer domingo de junio) o el Día del Niño (tercer
 *     domingo de agosto). Se calculan para que no queden viejas el año que viene.
 *
 * Las ventanas son más anchas que el día: una despedida de fin de año se organiza desde fines de
 * noviembre, no el 31.
 */

const dos = (n) => String(n).padStart(2, "0");
const clave = (fecha) => `${fecha.getFullYear()}-${dos(fecha.getMonth() + 1)}-${dos(fecha.getDate())}`;

/** n-ésimo domingo del mes (1 = primero). */
function domingoDelMes(anio, mes, n) {
  const primero = new Date(anio, mes, 1);
  const primerDomingo = 1 + ((7 - primero.getDay()) % 7);
  return new Date(anio, mes, primerDomingo + (n - 1) * 7);
}

const OCASIONES = [
  {
    clave: "findeaño",
    desde: "11-20",
    hasta: "01-06",
    cruza: true,
    /* "El último partido del año" es la forma futbolera de decir fin de año sin decirlo. */
    kicker: "EL ÚLTIMO PARTIDO DEL AÑO",
    sticker: "CERRÁ CON UNA FINAL",
    cta: "Reservá la última fecha",
    brief:
      "final de un torneo barrial de noche, trofeo chico sobre una mesa plegable, jugadores cansados y sonrientes, guirnaldas de luces en el alambrado, sin texto ni marcas"
  },
  {
    clave: "cumpleanos",
    desde: "01-01",
    hasta: "12-31",
    siempre: true,
    kicker: "EL FESTEJO QUE SE JUEGA",
    sticker: "SIN SALÓN, SIN SILLAS",
    cta: "Armá el partido",
    brief:
      "festejo de cumpleaños en una cancha de fútbol 5 alquilada, torta sobre mesa plegable al costado, amigos con camisetas comunes, luz cálida de noche, sin texto ni marcas"
  },
  {
    clave: "dia-del-padre",
    desde: "06-10",
    hasta: "06-21",
    /* El padre no se nombra: se lo reconoce en el gesto de haber transmitido el fútbol. */
    kicker: "OVACIÓN PARA EL PRIMERO QUE TE LLEVÓ",
    sticker: "TODAVÍA JUEGA",
    cta: "Reservá el partido",
    brief:
      "hombre de cincuenta años jugando un picadito con gente joven en una cancha de barrio al atardecer, camiseta común, gesto de disfrute, sin texto ni marcas"
  },
  {
    clave: "dia-de-la-madre",
    desde: "10-05",
    hasta: "10-18",
    kicker: "LAS QUE JUEGAN Y LAS QUE ALIENTAN",
    sticker: "DESDE EL ALAMBRADO",
    cta: "Reservá el turno",
    brief:
      "mujeres de distintas edades en una cancha de césped sintético, una jugando y otra alentando desde el alambrado, actitud competitiva y risas, sin texto ni marcas"
  },
  {
    clave: "dia-del-nino",
    desde: "08-01",
    hasta: "08-16",
    kicker: "HASTA QUE SE HAGA DE NOCHE",
    sticker: "LA ESCUELITA SIGUE",
    cta: "Sumá tu escuela",
    brief:
      "chicos de ocho a doce años jugando en una escuelita de fútbol, conos y pelotas, última luz de la tarde, sin texto ni marcas"
  },
  {
    clave: "inicio-temporada",
    desde: "02-01",
    hasta: "03-31",
    kicker: "EL PRIMER PARTIDO DEL AÑO",
    sticker: "ARRANCAMOS",
    cta: "Armá el torneo",
    brief:
      "primer entrenamiento del año en una cancha de barrio, jugadores estirando, pelotas nuevas, luz de mañana, sin texto ni marcas"
  },
  {
    clave: "vacaciones-invierno",
    desde: "07-01",
    hasta: "07-31",
    kicker: "INVIERNO, PERO SE JUEGA",
    sticker: "CANCHA TECHADA",
    cta: "Reservá el turno",
    brief:
      "cancha techada en invierno, vapor del aliento, camperas en el banco, luz artificial, jugadores en movimiento, sin texto ni marcas"
  },
  {
    clave: "dia-del-profe",
    desde: "09-08",
    hasta: "09-17",
    /* El profe no recibe un saludo: recibe la tarde libre que no tenia. La fecha se reconoce por lo
       que le sacamos de encima, no por una tarjeta. */
    kicker: "EL PROFE NO CARGA PLANILLAS",
    sticker: "UN CLIC",
    cta: "Probá el fixture",
    brief:
      "profesor de fútbol con silbato y carpetilla bajo el brazo, mirando el celular al costado de una cancha de barrio, chicos entrenando de fondo, tarde de sol, sin texto ni marcas"
  },
  {
    clave: "primavera",
    desde: "09-15",
    hasta: "10-05",
    kicker: "VUELVE EL OLOR A PASTO",
    sticker: "SE JUEGA AFUERA",
    cta: "Buscá tu cancha",
    brief:
      "tarde de primavera en una cancha de barrio, jugadores con camisetas claras, árboles florecidos detrás del alambrado, sin texto ni marcas"
  }
];

function enVentana(fecha, ocasion) {
  const md = `${dos(fecha.getMonth() + 1)}-${dos(fecha.getDate())}`;
  if (ocasion.siempre) return true;
  if (ocasion.cruza) return md >= ocasion.desde || md <= ocasion.hasta;
  return md >= ocasion.desde && md <= ocasion.hasta;
}

/** Fechas calculadas que se suman a las ventanas fijas. */
function calculadas(fecha) {
  const anio = fecha.getFullYear();
  const lista = [];

  if (clave(fecha) === clave(domingoDelMes(anio, 5, 3))) lista.push("dia-del-padre");
  if (clave(fecha) === clave(domingoDelMes(anio, 9, 3))) lista.push("dia-de-la-madre");
  if (clave(fecha) === clave(domingoDelMes(anio, 7, 3))) lista.push("dia-del-nino");
  if (clave(fecha) === `${anio}-07-20`) lista.push("primavera");
  if (clave(fecha) === `${anio}-12-25`) lista.push("findeaño");
  if (clave(fecha) === `${anio}-12-31` || clave(fecha) === `${anio}-01-01`) lista.push("findeaño");

  return lista;
}

/**
 * Devuelve la ocasión que corresponde a la fecha, o null si es una semana común.
 * Prioriza las calculadas (el día exacto) sobre las ventanas largas.
 */
export function ocasionPara(fecha) {
  const exactas = calculadas(fecha);
  if (exactas.length) {
    const encontrada = OCASIONES.find((o) => o.clave === exactas[0]);
    if (encontrada) return encontrada;
  }

  const especifica = OCASIONES.find((o) => !o.siempre && enVentana(fecha, o));
  if (especifica) return especifica;

  return OCASIONES.find((o) => o.siempre) ?? null;
}

/** Cuántas ocasiones hay en un rango, para planificar. */
export function ocasionesDelRango(desde, dias) {
  const salida = [];
  for (let i = 0; i < dias; i += 1) {
    const fecha = new Date(desde.getTime() + i * 86400000);
    const ocasion = ocasionPara(fecha);
    salida.push({
      fecha: `${fecha.getFullYear()}-${dos(fecha.getMonth() + 1)}-${dos(fecha.getDate())}`,
      ocasion: ocasion ? ocasion.clave : null
    });
  }
  return salida;
}
