/**
 * EL ESCUDO QUE FULBITO DIBUJA CUANDO EL EQUIPO NO TIENE UNO SUBIDO.
 *
 * Por que existe: en la base hay 42 equipos y CERO escudos cargados, y los 18 del Torneo Provincial no
 * tienen dueno, asi que nadie puede subirles una imagen. El sorteo terminaba mostrando el escudo
 * generico del tablero (la forma de escudo con el nombre corto) y el torneo se veia sin identidad.
 *
 * Esto no es una imagen de relleno: es un ESCUDO de verdad, propio de cada equipo, hecho con su nombre,
 * su nombre corto y su color. Se genera por codigo, asi que:
 *   - sale siempre igual para el mismo equipo (se puede cachear y comparar),
 *   - no hay que subir ni guardar nada a mano,
 *   - y sirve para CUALQUIER equipo, incluso los que todavia no existen.
 *
 * Cuando el equipo tenga su escudo oficial subido, ese manda: la app prefiere siempre la imagen cargada
 * (`badge_card_url || badge_icon_url || badge_url`) y esto solo queda como piso.
 */

/** El color de la marca cuando el equipo no tiene uno propio. */
export const COLOR_DE_ESCUDO_POR_DEFECTO = "#eec15c";

/**
 * Deja pasar solo un color hexadecimal de seis digitos.
 *
 * No es capricho: el color entra en un SVG como atributo, y si viniera de la base con cualquier cosa
 * -comillas incluidas- se podria cerrar el atributo y meter contenido. Se valida, no se escapa.
 */
export function colorDeEscudo(valor?: string | null) {
  const limpio = (valor ?? "").trim();
  return /^#[0-9a-fA-F]{6}$/.test(limpio) ? limpio.toLowerCase() : COLOR_DE_ESCUDO_POR_DEFECTO;
}

/** El texto de un SVG no puede llevar `&`, `<` ni `>` crudos. */
function escaparXml(texto: string) {
  return texto
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

/**
 * El tamano justo para que el texto entre en el escudo sin salirse.
 *
 * El ancho util son ~420 px de los 512, y en una tipografia gruesa cada letra ocupa mas o menos 0,62
 * del tamano. En vez de dejar un tamano fijo -que desborda con "SEL13 BELLVILLENSE" y queda chico con
 * "CBA"-, se calcula. El tope evita que un nombre de dos letras salga gigante.
 */
function tamanoParaQueEntre(texto: string, maximo: number) {
  const largo = Math.max(1, texto.trim().length);
  return Math.max(18, Math.min(maximo, Math.round(420 / (largo * 0.62))));
}

export type EscudoGenerado = {
  color: string;
  corto: string;
  nombre: string;
  svg: string;
};

/** El nombre corto nunca va vacio: si no hay, se usa el nombre completo. */
export function acortarNombre(nombre: string, corto?: string | null) {
  const limpio = (corto ?? "").trim();
  if (limpio) return limpio;
  return nombre.trim().slice(0, 12).toUpperCase();
}

/**
 * El escudo, en SVG. Mismo equipo, mismo SVG: es una funcion pura.
 *
 * La forma es la del escudo del tablero (el mismo contorno que dibuja la transmision), para que el
 * sorteo y la app hablen el mismo idioma visual.
 */
export function crearEscudoSvg(equipo: { nombre: string; shortName?: string | null; color?: string | null }): EscudoGenerado {
  const nombre = (equipo.nombre ?? "").trim() || "Equipo";
  const corto = acortarNombre(nombre, equipo.shortName);
  const color = colorDeEscudo(equipo.color);

  const tamanoCorto = tamanoParaQueEntre(corto, 140);
  const tamanoNombre = tamanoParaQueEntre(nombre, 34);

  // El contorno del escudo, el mismo del tablero de la transmision.
  const contorno = "M256 16 L488 96 V320 C488 448 372 520 256 560 C140 520 24 448 24 320 V96 Z";
  const interior = "M256 46 L458 116 V320 C458 424 356 486 256 522 C156 486 54 424 54 320 V116 Z";

  const svg = [
    '<svg xmlns="http://www.w3.org/2000/svg" width="512" height="576" viewBox="0 0 512 576">',
    `<title>${escaparXml(nombre)}</title>`,
    "<defs>",
    '<linearGradient id="brillo" x1="0" y1="0" x2="0" y2="1">',
    '<stop offset="0" stop-color="#ffffff" stop-opacity="0.26"/>',
    '<stop offset="1" stop-color="#000000" stop-opacity="0.30"/>',
    "</linearGradient>",
    `<clipPath id="recorte"><path d="${contorno}"/></clipPath>`,
    "</defs>",
    `<path d="${contorno}" fill="${color}"/>`,
    '<g clip-path="url(#recorte)">',
    '<rect x="0" y="0" width="512" height="576" fill="url(#brillo)"/>',
    // La banda diagonal: le da volumen sin ensuciar el nombre.
    '<path d="M-60 320 L300 -60 L372 -60 L12 380 Z" fill="#ffffff" fill-opacity="0.10"/>',
    "</g>",
    `<path d="${contorno}" fill="none" stroke="#0b0f14" stroke-opacity="0.55" stroke-width="14"/>`,
    `<path d="${interior}" fill="none" stroke="#ffffff" stroke-opacity="0.28" stroke-width="4"/>`,
    `<text x="256" y="286" text-anchor="middle" font-family="'Arial Black', Arial, Helvetica, sans-serif"`,
    ` font-weight="900" font-size="${tamanoCorto}" fill="#0b0f14" fill-opacity="0.88">${escaparXml(corto)}</text>`,
    `<text x="256" y="412" text-anchor="middle" font-family="Arial, Helvetica, sans-serif"`,
    ` font-weight="700" font-size="${tamanoNombre}" fill="#0b0f14" fill-opacity="0.76">${escaparXml(nombre)}</text>`,
    "</svg>"
  ].join("");

  return { color, corto, nombre, svg };
}
