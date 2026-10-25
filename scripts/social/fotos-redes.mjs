/**
 * UNA FOTO POR RED, NO LA MISMA EN TODAS (25/10/2026)
 *
 * El problema que resuelve: hasta hoy se generaban tres imágenes por pieza y esas tres viajaban a
 * todas partes. La portada de Instagram era también la foto de Facebook, y los tres planos alimentaban
 * los cuatro cortes verticales, el 16:9 y TikTok. El que sigue las tres cuentas veía la misma foto
 * cuatro veces con distinto texto.
 *
 * La regla ahora: cada destino tiene su propia foto de entrada (el "lead"). El feed de Instagram usa
 * las fotos de la publicación (portada + láminas), y después cada corte —reel de IG, reel de FB,
 * Short, 16:9 y TikTok— arranca con una imagen que ningún otro destino usa. Los planos de apoyo se
 * reparten con un paso distinto por destino, así ninguna secuencia coincide con otra.
 *
 * Lo que este módulo NO hace: dibujar ni generar. Solo decide qué plano le toca a cada destino y en
 * qué orden conviene generarlos. Si un plano no existe —cuota agotada, error del proveedor—, quien
 * llama resuelve el hueco con la galería; acá se devuelve `null` y nada más.
 *
 * Todo es determinista a partir de la semilla del día: la misma pieza siempre da el mismo reparto, y
 * dos días seguidos no reparten igual.
 */

/**
 * Destinos que necesitan su propia foto de entrada, en orden de prioridad de generación.
 * El feed de Instagram no está en la lista porque usa las fotos de la publicación (portada + láminas),
 * que se generan primero.
 */
export const DESTINOS = ["fbFeed", "igReel", "ytReel", "tv", "tkReel", "fbReel"];

export const NOMBRE_DESTINO = {
  igFeed: "Feed de Instagram",
  fbFeed: "Facebook",
  igReel: "Reel de Instagram",
  ytReel: "Short de YouTube",
  tv: "Video 16:9",
  tkReel: "TikTok",
  fbReel: "Reel de Facebook"
};

/* Planos de más. Con la cuenta justa —una entrada por destino— los apoyos se ven obligados a repetir
   fotos de otras redes. Tres de reserva alcanzan para que ningún corte comparta su trío con otro. */
const RESERVA = 3;

/** Cuántas fotos conviene generar: portada + láminas + una de entrada por destino + reserva. */
export function cantidadDeFotos({ laminas = 2, maximo = 14, minimo = 3 } = {}) {
  const base = 1 + Math.max(0, laminas) + DESTINOS.length + RESERVA;
  const pedido = Number(process.env.FOTOS_POR_PIEZA);
  const total = Number.isFinite(pedido) && pedido > 0 ? pedido : base;
  return Math.max(minimo, Math.min(maximo, Math.floor(total)));
}

/** Rota una lista sin tocar el original. `veces` puede ser cualquier entero. */
function rotar(lista, veces = 0) {
  if (!lista.length) return [];
  const salto = ((Math.trunc(veces) % lista.length) + lista.length) % lista.length;
  return [...lista.slice(salto), ...lista.slice(0, salto)];
}

/**
 * Completa la secuencia de un corte: su foto de entrada y después planos de apoyo.
 *
 * Los apoyos se eligen por uso, no por orden fijo: se toma el plano menos usado hasta ahora y, entre
 * los que empatan, el más cercano en el orden rotado de este destino. Así el pool se reparte parejo en
 * vez de que todos los cortes caigan sobre los mismos dos planos. Nunca repite un plano dentro del
 * mismo corte.
 */
const firma = (indices) => [...indices].sort((a, b) => a - b).join("-");

function completar(entrada, total, paso, uso, conjuntos, largo = 3) {
  if (entrada === null || entrada === undefined) return Array.from({ length: largo }, () => null);
  const secuencia = [entrada];
  /* Todos los planos menos el de entrada, en un orden que cambia según el destino. Se recorre la lista
     entera y no un paso fijo: con paso fijo el corte se quedaba sin candidatos cuando el total y el
     paso compartían divisor, y dos redes terminaban con el mismo trío de fotos. */
  const otros = [];
  for (let i = 0; i < total; i += 1) if (i !== entrada) otros.push(i);
  const vueltos = rotar(otros, paso);
  while (secuencia.length < largo) {
    let elegido = null;
    let mejor = Infinity;
    for (const [k, indice] of vueltos.entries()) {
      if (secuencia.includes(indice)) continue;
      /* Primero, que el plano se haya visto poco. Después, que este corte no termine con el mismo
         trío de fotos que otro: dos reeles con las mismas tres imágenes en distinto orden se leen
         como el mismo video. */
      const repetido = conjuntos.has(firma([...secuencia, indice]));
      const puntaje = (uso.get(indice) ?? 0) * 1000 + (repetido ? 5000 : 0) + k;
      if (puntaje < mejor) {
        mejor = puntaje;
        elegido = indice;
      }
    }
    if (elegido === null) break;
    secuencia.push(elegido);
    uso.set(elegido, (uso.get(elegido) ?? 0) + 1);
  }
  while (secuencia.length < largo) secuencia.push(null);
  conjuntos.add(firma(secuencia.filter((i) => i !== null)));
  return secuencia;
}

/**
 * Reparte los planos.
 *
 * @param {object} opciones
 * @param {number} opciones.total    planos que se van a generar (0..total-1)
 * @param {number} opciones.laminas  láminas extra de la publicación (2 en carrusel3, 3 en carrusel4)
 * @param {number} opciones.semilla  semilla del día, para que el reparto cambie de una pieza a otra
 * @returns {{igFeed: Array<number|null>} & Record<string, Array<number|null>>}
 */
export function planDeFotos({ total, laminas = 2, semilla = 0 } = {}) {
  const n = Math.max(1, Math.floor(Number(total) || 1));
  const pedidasEnFeed = 1 + Math.max(0, laminas);

  const igFeed = [];
  for (let i = 0; i < pedidasEnFeed; i += 1) igFeed.push(i < n ? i : null);

  /* Los planos que quedan libres son los que pueden ser foto de entrada de otra red. Se rotan con la
     semilla: así el mismo plano no le toca siempre a Facebook. */
  const libres = [];
  for (let i = 0; i < n; i += 1) if (!igFeed.includes(i)) libres.push(i);
  const orden = rotar(libres, semilla);

  /* Uso acumulado de cada plano: arranca con las fotos del feed y las entradas ya asignadas, así los
     apoyos caen sobre lo que todavía se vio poco. */
  const uso = new Map();
  for (const indice of igFeed) if (indice !== null) uso.set(indice, (uso.get(indice) ?? 0) + 1);

  const plan = { igFeed };
  const entradas = {};
  DESTINOS.forEach((destino, k) => {
    entradas[destino] = orden[k] ?? null;
    if (entradas[destino] !== null) uso.set(entradas[destino], (uso.get(entradas[destino]) ?? 0) + 1);
  });
  const conjuntos = new Set();
  DESTINOS.forEach((destino, k) => {
    plan[destino] = completar(entradas[destino], n, k + 1, uso, conjuntos, 3);
  });
  return plan;
}

/**
 * Orden en que conviene pedir las imágenes: primero las que más se ven. Si la cuota se corta a mitad
 * de camino, lo que falta es un plano de apoyo, nunca la foto de entrada de una red.
 */
export function ordenDeGeneracion(plan) {
  const orden = [];
  const sumar = (indice) => {
    if (indice === null || indice === undefined) return;
    if (!orden.includes(indice)) orden.push(indice);
  };
  sumar(plan.igFeed[0]);
  for (const destino of DESTINOS) sumar(plan[destino]?.[0]);
  for (const indice of plan.igFeed.slice(1)) sumar(indice);
  for (const destino of DESTINOS) for (const indice of (plan[destino] ?? []).slice(1)) sumar(indice);
  return orden;
}

/** Resumen legible para el log: qué foto de entrada le tocó a cada red. */
export function resumenDelPlan(plan) {
  const lineas = [];
  for (const destino of ["igFeed", ...DESTINOS]) {
    const entrada = plan[destino]?.[0];
    lineas.push(`${NOMBRE_DESTINO[destino] ?? destino}: plano ${entrada === null || entrada === undefined ? "galería" : entrada + 1}`);
  }
  return lineas.join(" · ");
}

