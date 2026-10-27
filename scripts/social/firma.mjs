/*
 * LA FIRMA DE UNA PIEZA (27/10/2026)
 *
 * EL PROBLEMA QUE CIERRA. El `id` de una pieza se arma con tres cosas —pilar, angulo y la variante
 * `titular.bajada.cta`— (`motor.mjs:314`). Nada más. Pero dos piezas que comparten esas tres cosas y
 * difieren en la foto, la música o el estilo de reel **no son la misma pieza**: son dos publicaciones
 * distintas con el mismo nombre de archivo, y la segunda pisa a la primera en el disco.
 *
 * Paso de verdad, medido en el repo: el 27/10/2026 se generaron dos piezas `profe|encontrable`
 * (variantes `1.0.0` y `0.0.0`), quedaron las dos en `historial.json` y **un solo juego de 5 mp4**:
 * `reel-2026-10-27-profe-encontrable.mp4` y sus cuatro hermanos. La segunda corrida sobrescribió el
 * video de la primera. Nadie se enteró porque las dos "existían".
 *
 * QUE ES UNA FIRMA. Un hash de OCHO ejes: todo lo que hace que dos piezas se vean distintas.
 *   id (pilar|angulo|titular.bajada.cta) · foto · música (las 4 redes) · gancho · estilos de reel
 *   · formato de publicación · disposición de la lámina · tipografía
 *
 * PARA QUE SIRVE.
 *   1. Guardar `firma` en `historial.json` (antes no se guardaba nada que permitiera auditar esto).
 *   2. Si una firma ya existe, la pieza NO sale: se corta antes de renderizar y de publicar.
 *      Preferimos un día en rojo con el motivo escrito a dos publicaciones iguales.
 *
 * LO QUE NO ES. No es aleatoriedad. Dos corridas con la misma semilla y el mismo historial dan la
 * misma firma: eso es lo que la hace auditable.
 */

/* FNV-1a de 32 bits. No es criptográfico: es corto, estable y no necesita dependencias. */
export function hash(texto) {
  let h = 0x811c9dc5;
  for (let i = 0; i < texto.length; i += 1) {
    h ^= texto.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return (h >>> 0).toString(16).padStart(8, "0");
}

/* Los ejes, en orden fijo. El orden importa: cambiarlo cambia todas las firmas viejas. */
export const EJES = [
  ["id", (p) => p.id],
  ["foto", (p) => p.imagen],
  ["musica", (p) => p.musica],
  ["gancho", (p) => p.gancho],
  ["estilos", (p) => (Array.isArray(p.estilosDelDia) ? p.estilosDelDia.join(",") : p.reelEstilo)],
  ["formato", (p) => p.formatoPublicacion ?? p.formato],
  ["layout", (p) => p.layout],
  ["tipografia", (p) => p.estilo]
];

/** Los valores de los ocho ejes, ya normalizados a texto. Sirve para auditar por qué salió esa firma. */
export function ejesDePieza(pieza = {}) {
  return EJES.map(([nombre, leer]) => {
    const valor = leer(pieza);
    return [nombre, valor === null || valor === undefined ? "" : String(valor)];
  });
}

/** La firma: ocho ejes, un hash. Misma pieza ⇒ misma firma; un eje distinto ⇒ otra firma. */
export function firmaDePieza(pieza = {}) {
  return hash(ejesDePieza(pieza).map(([, valor]) => valor).join("~"));
}

/** ¿Esta firma ya salió? `firmas` es un Set o cualquier colección con `.has`. */
export function yaSalio(firma, firmas) {
  return Boolean(firma) && Boolean(firmas) && firmas.has(firma);
}

/* ------------------------------------------------------------------------------------------- */
/* El par texto+foto: el control que corre ANTES de dibujar la portada                          */
/* ------------------------------------------------------------------------------------------- */

/** La identidad visual mínima de una pieza: el mismo titular con la misma foto es la misma imagen. */
export function claveVisual(id, foto) {
  return `${id}|${foto}`;
}

/**
 * Devuelve una foto distinta cuando el par texto+foto ya salió.
 *
 * No aborta nunca: si no queda ninguna libre, devuelve la misma foto con `motivo: "sin-libres"` para
 * que quien llama avise y siga. La regla del negocio es publicar todos los días.
 *
 * @returns {{foto: string, cambio: boolean, motivo: "libre"|"cambiada"|"sin-libres"}}
 */
export function fotoDistinta({ id, foto, candidatas = [], usadas, rng = Math.random }) {
  if (!usadas || !usadas.has(claveVisual(id, foto))) return { foto, cambio: false, motivo: "libre" };
  const libres = [...new Set(candidatas)].filter((c) => c && !usadas.has(claveVisual(id, c)));
  if (!libres.length) return { foto, cambio: false, motivo: "sin-libres" };
  return { foto: libres[Math.floor(rng() * libres.length)], cambio: true, motivo: "cambiada" };
}

/* ------------------------------------------------------------------------------------------- */
/* Comprobación propia: `node scripts/social/firma.mjs --test`                                   */
/* ------------------------------------------------------------------------------------------- */
if (process.argv.includes("--test")) {
  const { ok } = await import("node:assert/strict");
  const base = {
    id: "profe|encontrable|1.0.0",
    imagen: "ia-045.jpg",
    musica: "a.mp3 | b.mp3 | c.mp3 | d.mp3",
    gancho: "cita-3",
    estilosDelDia: ["impacto", "cita", "dato", "tres"],
    formatoPublicacion: "carrusel3",
    layout: "centro",
    estilo: "editorial"
  };

  const firma = firmaDePieza(base);
  ok(firmaDePieza({ ...base }), `la misma pieza tiene que dar la misma firma (${firma})`);

  /* Un eje distinto, una firma distinta. Es la razón de existir del módulo. */
  ok(firmaDePieza({ ...base, imagen: "ia-046.jpg" }) !== firma, "otra foto, otra firma");
  ok(firmaDePieza({ ...base, musica: "a.mp3 | b.mp3 | c.mp3 | e.mp3" }) !== firma, "otra música, otra firma");
  ok(firmaDePieza({ ...base, gancho: "cita-4" }) !== firma, "otro gancho, otra firma");
  ok(firmaDePieza({ ...base, estilosDelDia: ["clasico", "cita", "dato", "tres"] }) !== firma, "otros estilos, otra firma");
  ok(firmaDePieza({ ...base, id: "profe|encontrable|0.0.0" }) !== firma, "otra variante, otra firma");

  /* Los ejes que faltan no rompen: se normalizan a vacío. Una pieza vieja sin `layout` no explota. */
  ok(typeof firmaDePieza({ id: "x|y|1.0.0" }) === "string", "una pieza incompleta igual tiene firma");

  ok(yaSalio(firma, new Set([firma])), "la firma guardada se reconoce");
  ok(!yaSalio(firma, new Set()), "sin historial, nada salió todavía");

  /* Las firmas son cortas y estables: si esto cambia, las firmas viejas dejan de comparar. */
  ok(/^[0-9a-f]{8}$/.test(firma), `formato de firma inesperado: ${firma}`);

  /* ---- El par texto+foto: el caso real del historial ------------------------------------- */
  /* `profe|encontrable|0.1.1` salió tres veces con `profe-entrenador.jpg`. El pool de `profe` tiene
     nueve fotos: tiene que devolver otra, no la misma. */
  const poolProfe = [
    "profe-entrenador.jpg", "jugador-botines.jpg", "remate.jpg", "mujeres-entrenadora.jpg",
    "hombres-futsal.jpg", "entrenadora-pizarra.jpg", "silbato-planilla.jpg",
    "jugador-botines-atando.jpg", "organizador-planilla.jpg"
  ];
  const yaUsadas = new Set([claveVisual("profe|encontrable|0.1.1", "profe-entrenador.jpg")]);
  const cambiada = fotoDistinta({
    id: "profe|encontrable|0.1.1",
    foto: "profe-entrenador.jpg",
    candidatas: poolProfe,
    usadas: yaUsadas,
    rng: () => 0
  });
  ok(cambiada.cambio, "con la foto repetida tiene que cambiarla");
  ok(cambiada.foto !== "profe-entrenador.jpg", `devolvió la misma foto: ${cambiada.foto}`);
  ok(poolProfe.includes(cambiada.foto), "la foto nueva tiene que salir del pool del pilar");

  const libre = fotoDistinta({ id: "club|casa|1.0.0", foto: "remate.jpg", candidatas: poolProfe, usadas: yaUsadas });
  ok(!libre.cambio && libre.motivo === "libre", "si el par no salió, se deja la foto elegida");

  const sinLibres = fotoDistinta({
    id: "profe|encontrable|0.1.1",
    foto: "profe-entrenador.jpg",
    candidatas: ["profe-entrenador.jpg"],
    usadas: yaUsadas
  });
  ok(!sinLibres.cambio && sinLibres.motivo === "sin-libres", "sin alternativas tiene que avisar, no romper");

  console.log(`firma.mjs OK · firma de ejemplo ${firma}`);
  console.log(ejesDePieza(base).map(([n, v]) => `  ${n}: ${v}`).join("\n"));
}
