/**
 * APRENDER EL HORARIO, NO ADIVINARLO (21/10/2026).
 *
 * Nada de una grilla de "mejores horarios" sacada de un blog: al arranque no sabemos a qué hora mira
 * el que organiza un torneo en Córdoba.
 *
 * La ventana de publicación va de 09:00 a 02:00 —diecisiete horas—, que es el margen que pidió el
 * dueño. Adentro hay cuatro bloques, y el experimento aprende cuál rinde:
 *
 *   mañana     09:00–11:59
 *   tarde      12:00–17:59
 *   noche      18:00–22:59
 *   trasnoche  23:00–02:00
 *
 * Por qué bloques y no horarios sueltos: con una publicación por día, probar los 69 cuartos de hora
 * de la ventana pediría años para tener señal. Con cuatro bloques, unas 30 publicaciones alcanzan
 * para saber cuál funciona. Adentro del bloque ganador, el horario exacto rota entre los menos
 * probados.
 *
 * Reglas:
 *   - Menos de 9 mediciones: exploración pura, bloque y horario al azar.
 *   - Después: UCB sobre los cuatro bloques, con 20% de exploración para no dormirse en un falso
 *     ganador.
 *   - El puntaje pesa más el guardado que el like, y más el seguidor nuevo que todo.
 *
 * El estado vive en `contenido/aprendizaje.json`. Sin métricas cargadas, sigue explorando.
 */

/** Bloques en minutos desde medianoche. La trasnoche pasa de 1440: 23:00 a 02:00. */
export const BLOQUES = [
  { nombre: "mañana", desde: 540, hasta: 719 },
  { nombre: "tarde", desde: 720, hasta: 1079 },
  { nombre: "noche", desde: 1080, hasta: 1379 },
  { nombre: "trasnoche", desde: 1380, hasta: 1560 }
];

export const PASO = 15;

const aHora = (minutos) => {
  const normal = ((minutos % 1440) + 1440) % 1440;
  return `${String(Math.floor(normal / 60)).padStart(2, "0")}:${String(normal % 60).padStart(2, "0")}`;
};

const aMinutos = (hhmm) => {
  const [h, m] = hhmm.split(":").map(Number);
  return h * 60 + m;
};

/** Las franjas de la ventana, en orden. */
export function franjasPosibles() {
  const lista = [];
  for (const bloque of BLOQUES) {
    for (let m = bloque.desde; m <= bloque.hasta; m += PASO) lista.push(aHora(m));
  }
  return lista;
}

export function estadoInicial() {
  return { creado: new Date().toISOString(), publicadas: 0, franjas: {}, porFecha: {}, piezas: [] };
}

const vacia = () => ({ n: 0, puntos: 0 });

/**
 * Cuánto vale una publicación. Un like se da de paso; un guardado es alguien que quiere volver; un
 * seguidor nuevo es la única métrica que hace crecer la cuenta.
 *
 * DOS CORRECCIONES DEL 21/12/2026, con las métricas de las 60 publicaciones medidas a la vista:
 *
 *   1. EL PRIMER COMENTARIO ES NUESTRO. El publicador deja el enlace en el primer comentario, así que
 *      TODAS las publicaciones tienen `comentarios: 1` (el propio). Con peso 3, eso eran 3 puntos fijos
 *      para todas las franjas: los cuatro bloques promediaban 3,30 / 3,17 / 2,37 / 3,00 y el motor
 *      elegía "explotar" una diferencia que era su propio comentario. Se descuenta el primero.
 *   2. EL ALCANCE NO PUNTUABA. Era la única métrica que se movía (1 a 5 cuentas por publicación en los
 *      últimos 30 días, promedio 2,9) mientras likes, guardados y compartidos estaban en cero. Entra
 *      con peso 1: una persona más alcanzada vale lo mismo que un like.
 */
export function puntajeDe(metricas = {}) {
  const likes = Number(metricas.likes ?? 0);
  const guardados = Number(metricas.guardados ?? 0);
  const comentarios = Math.max(0, Number(metricas.comentarios ?? 0) - 1);
  const seguidores = Number(metricas.seguidores ?? 0);
  const alcance = Number(metricas.alcance ?? 0);
  return likes + guardados * 2 + comentarios * 3 + seguidores * 5 + alcance;
}

function horarioEnBloque(bloque, estado, rng) {
  const horas = [];
  for (let m = bloque.desde; m <= bloque.hasta; m += PASO) horas.push(aHora(m));
  const minimo = Math.min(...horas.map((h) => estado.franjas[h]?.n ?? 0));
  const candidatos = horas.filter((h) => (estado.franjas[h]?.n ?? 0) === minimo);
  return candidatos[Math.floor(rng() * candidatos.length)];
}

export function elegirFranja(estado, rng) {
  const medidas = estado.publicadas ?? 0;

  if (medidas < 9) {
    const bloque = BLOQUES[Math.floor(rng() * BLOQUES.length)];
    return { hora: horarioEnBloque(bloque, estado, rng), bloque: bloque.nombre, motivo: "exploración inicial" };
  }

  if (rng() < 0.2) {
    const bloque = BLOQUES[Math.floor(rng() * BLOQUES.length)];
    return { hora: horarioEnBloque(bloque, estado, rng), bloque: bloque.nombre, motivo: "exploración" };
  }

  /* Los bloques sin datos se prueban primero, sorteados para no recorrerlos siempre en el mismo orden. */
  const sinProbar = BLOQUES.filter((bloque) => {
    let n = 0;
    for (let m = bloque.desde; m <= bloque.hasta; m += PASO) n += estado.franjas[aHora(m)]?.n ?? 0;
    return n === 0;
  });
  if (sinProbar.length) {
    const bloque = sinProbar[Math.floor(rng() * sinProbar.length)];
    return { hora: horarioEnBloque(bloque, estado, rng), bloque: bloque.nombre, motivo: "bloque sin probar" };
  }

  let mejor = null;
  let mejorUcb = -1;
  for (const bloque of BLOQUES) {
    let n = 0;
    let puntos = 0;
    for (let m = bloque.desde; m <= bloque.hasta; m += PASO) {
      const datos = estado.franjas[aHora(m)] ?? vacia();
      n += datos.n;
      puntos += datos.puntos;
    }
    const promedio = puntos / n;
    const ucb = promedio + Math.sqrt((2 * Math.log(medidas)) / n);
    if (ucb > mejorUcb) {
      mejorUcb = ucb;
      mejor = bloque;
    }
  }

  return { hora: horarioEnBloque(mejor, estado, rng), bloque: mejor.nombre, motivo: "explotación" };
}

export function bloqueDe(hora) {
  const m = aMinutos(hora);
  const normal = m < 180 ? m + 1440 : m;
  return BLOQUES.find((b) => normal >= b.desde && normal <= b.hasta)?.nombre ?? "fuera de ventana";
}

/**
 * UNA FECHA CUENTA UNA VEZ (21/12/2026). `medir.mjs` vuelve a medir todas las publicaciones en cada
 * pasada (la última medición pisa a la anterior, que es lo correcto), pero antes cada pasada además
 * SUMABA una publicación nueva al estado: con 62 días publicados, `publicadas` llegó a 1.694 y la
 * franja 10:00 tenía n=178. Eso congelaba el término de exploración de UCB (quedaba en ~0,1) y hacía
 * que el motor "explotara" para siempre un promedio que era el comentario propio.
 *
 * Ahora el estado guarda `porFecha: { "2026-12-21": { hora, puntos } }` y `franjas` se recalcula
 * desde ahí: volver a medir un día actualiza su puntaje; no suma una publicación.
 */
export function registrarResultado(estado, { fecha, hora, metricas }) {
  estado.porFecha = estado.porFecha ?? {};
  const clave = fecha ?? `manual-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  estado.porFecha[clave] = { hora, puntos: puntajeDe(metricas) };
  return reconstruirFranjas(estado);
}

/** Recalcula `franjas` y `publicadas` desde `porFecha`. Ver `registrarResultado`. */
export function reconstruirFranjas(estado) {
  const franjas = {};
  for (const { hora, puntos } of Object.values(estado.porFecha ?? {})) {
    const datos = franjas[hora] ?? (franjas[hora] = vacia());
    datos.n += 1;
    datos.puntos += puntos;
  }
  estado.franjas = franjas;
  estado.publicadas = Object.keys(estado.porFecha ?? {}).length;
  return estado;
}

/** Ranking por franja exacta, para ver el detalle. */
export function ranking(estado) {
  return Object.entries(estado.franjas ?? {})
    .map(([hora, datos]) => ({
      hora,
      bloque: bloqueDe(hora),
      publicaciones: datos.n,
      puntos: datos.puntos,
      promedio: datos.n ? Number((datos.puntos / datos.n).toFixed(2)) : 0
    }))
    .sort((a, b) => b.promedio - a.promedio || b.publicaciones - a.publicaciones);
}

/** Ranking por bloque del día: el dato que importa con pocas publicaciones. */
export function rankingBloques(estado) {
  return BLOQUES.map((bloque) => {
    let n = 0;
    let puntos = 0;
    for (let m = bloque.desde; m <= bloque.hasta; m += PASO) {
      const datos = estado.franjas[aHora(m)] ?? vacia();
      n += datos.n;
      puntos += datos.puntos;
    }
    return {
      bloque: bloque.nombre,
      ventana: `${aHora(bloque.desde)}–${aHora(bloque.hasta)}`,
      publicaciones: n,
      puntos,
      promedio: n ? Number((puntos / n).toFixed(2)) : 0
    };
  }).sort((x, y) => y.promedio - x.promedio || y.publicaciones - x.publicaciones);
}

/** Texto legible del bloque de una hora. */
export function ventanaDe(hora) {
  const nombre = bloqueDe(hora);
  const bloque = BLOQUES.find((b) => b.nombre === nombre);
  return bloque ? `${aHora(bloque.desde)}–${aHora(bloque.hasta)}` : "fuera de ventana";
}
