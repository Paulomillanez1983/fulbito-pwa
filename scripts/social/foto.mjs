/**
 * PIEZAS CON FOTO HIPERREALISTA — TRES DISPOSICIONES (21/10/2026).
 *
 * La foto la genera un modelo de imagen: escenas de fútbol amateur, sin marcas y con el tercio
 * inferior en sombra. Acá se compone: foto a sangre, degradé para que el texto se lea, logo, sticker
 * y titular.
 *
 * TRES DISPOSICIONES, porque el mismo formato todos los días aburre:
 *   "abajo"  — titular al pie, el clásico. La foto manda.
 *   "arriba" — titular arriba, el sticker abajo. Cambia el ritmo de lectura.
 *   "bloque" — banda sólida al pie con el texto adentro. Más editorial, más contraste.
 *
 * ZONA SEGURA: Instagram puede publicar 1:1 aunque subas 4:5, así que logo, titular, llamado y firma
 * viven dentro de los 1080x1080 centrales.
 */

import { readFileSync } from "node:fs";
import { extname } from "node:path";

const MIME = { ".png": "image/png", ".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".webp": "image/webp" };
const FUENTE = "'Arial Black','Segoe UI',system-ui,sans-serif";

/* TRES MODELOS DE ESCRITURA Y CUATRO BOTONES (21/10/2026).
   Cambiar solo la disposición dejaba la misma voz: misma letra, mismo botón, misma sensación. Estos
   estilos cambian el tono de la pieza y rotan para que el feed no se lea igual todos los días. */
const ESTILOS = {
  impacto: { familia: FUENTE, mayusculas: true, tracking: -1.6, peso: 900 },
  editorial: { familia: "Georgia,'Times New Roman',serif", mayusculas: false, tracking: -0.4, peso: 700 },
  tecnica: { familia: "'Arial Narrow','Roboto Condensed',system-ui,sans-serif", mayusculas: true, tracking: 0.6, peso: 700 }
};

const escapar = (t) => String(t).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

function incrustar(ruta) {
  const tipo = MIME[extname(ruta).toLowerCase()] ?? "image/jpeg";
  return `data:${tipo};base64,${readFileSync(ruta).toString("base64")}`;
}

function envolver(texto, maximo) {
  const lineas = [];
  /* Accepta saltos reales y también la secuencia literal \n que llega por consola. */
  for (const bloque of String(texto).replace(/\\n/g, "\n").split("\n")) {
    let actual = "";
    for (const palabra of bloque.split(/\s+/).filter(Boolean)) {
      const prueba = actual ? `${actual} ${palabra}` : palabra;
      if (prueba.length > maximo && actual) {
        lineas.push(actual);
        actual = palabra;
      } else {
        actual = prueba;
      }
    }
    if (actual) lineas.push(actual);
  }
  return lineas;
}

/* CUATRO BOTONES CON MOVIMIENTO (21/10/2026).
   Una caja redondeada quieta no llama a nadie. Estos cuatro tienen gesto: cinta inclinada, sombra
   dura, arco con flecha y flecha suelta. Todos con inclinación o desplazamiento, que es lo que da
   sensación de movimiento en una imagen fija. */
function botonSVG({ texto, variante, ancho, margen, y, acento: ACENTO = "#ffd23f" }) {
  const t = escapar(texto);
  const centro = ancho / 2;
  const FUENTE_BOTON = "'Arial Black','Segoe UI',system-ui,sans-serif";

  if (variante === "cinta") {
    return `<g transform="rotate(-2.4 ${centro} ${y + 46})">
      <rect x="${margen - 26}" y="${y}" width="${ancho - margen * 2 + 52}" height="92" fill="${ACENTO}"/>
      <text x="${centro}" y="${y + 60}" fill="#101010" font-family="${FUENTE_BOTON}" font-size="31" font-weight="900" text-anchor="middle" letter-spacing="1.2">${t}</text>
    </g>`;
  }

  if (variante === "sombra") {
    return `<g transform="rotate(-1.2 ${centro} ${y + 46})">
      <rect x="${margen + 10}" y="${y + 10}" width="${ancho - margen * 2}" height="92" fill="#0a1a12"/>
      <rect x="${margen}" y="${y}" width="${ancho - margen * 2}" height="92" fill="${ACENTO}"/>
      <text x="${centro}" y="${y + 60}" fill="#101010" font-family="${FUENTE_BOTON}" font-size="31" font-weight="900" text-anchor="middle" letter-spacing="0.6">${t} →</text>
    </g>`;
  }

  if (variante === "arco") {
    return `<g>
      <circle cx="${margen + 56}" cy="${y + 46}" r="46" fill="${ACENTO}"/>
      <path d="M${margen + 38} ${y + 46} h30 m-10 -10 l10 10 l-10 10" stroke="#101010" stroke-width="5" fill="none" stroke-linecap="round" stroke-linejoin="round"/>
      <text x="${margen + 122}" y="${y + 60}" fill="${ACENTO}" font-family="${FUENTE_BOTON}" font-size="32" font-weight="900" letter-spacing="0.4">${t}</text>
      <rect x="${margen + 122}" y="${y + 74}" width="${Math.min(560, texto.length * 21)}" height="4" fill="${ACENTO}"/>
    </g>`;
  }

  if (variante === "marco") {
    return `<g>
      <rect x="${margen}" y="${y}" width="${ancho - margen * 2}" height="92" fill="none" stroke="${ACENTO}" stroke-width="5"/>
      <text x="${centro}" y="${y + 60}" fill="${ACENTO}" font-family="${FUENTE_BOTON}" font-size="31" font-weight="900" text-anchor="middle" letter-spacing="2">${t}</text>
    </g>`;
  }

  if (variante === "pastilla") {
    return `<g>
      <rect x="${margen}" y="${y + 4}" width="${ancho - margen * 2}" height="84" rx="42" fill="${ACENTO}"/>
      <text x="${centro}" y="${y + 58}" fill="#101010" font-family="${FUENTE_BOTON}" font-size="31" font-weight="900" text-anchor="middle" letter-spacing="0.8">${t}</text>
    </g>`;
  }

  if (variante === "barra") {
    const anchoTexto = Math.min(560, texto.length * 19);
    return `<g>
      <rect x="${margen - 14}" y="${y + 10}" width="${anchoTexto + 28}" height="72" fill="${ACENTO}" opacity="0.9"/>
      <text x="${margen}" y="${y + 60}" fill="#101010" font-family="${FUENTE_BOTON}" font-size="31" font-weight="900" letter-spacing="0.5">${t}</text>
    </g>`;
  }
  /* flecha: el botón es la acción, sin caja. */
  return `<g transform="translate(${margen}, ${y})">
    <text x="0" y="58" fill="${ACENTO}" font-family="${FUENTE_BOTON}" font-size="40" font-weight="900" letter-spacing="-0.5">${t}</text>
    <path d="M0 84 h${Math.min(600, texto.length * 24)}" stroke="#ffd23f" stroke-width="5"/>
    <path d="M${Math.min(600, texto.length * 24) - 14} 74 l16 10 l-16 10" fill="none" stroke="#ffd23f" stroke-width="5" stroke-linecap="round" stroke-linejoin="round"/>
  </g>`;
}

/**
 * El sello de GRATIS, en tres formas. Siempre dice lo mismo, pero no siempre se ve igual: repetir la
 * misma pastilla en la misma esquina todos los días cansa. Rota entre pastilla, cinta inclinada y
 * sello redondo.
 */
function selloSVG({ texto, ancho, margen, banda, acento, variante }) {
  const t = escapar(texto);
  const fuente = "Arial Black,Segoe UI,sans-serif";
  if (variante === 1) {
    return `<g transform="translate(${ancho - margen - 168}, ${banda + 58}) rotate(-7)"><rect width="168" height="50" fill="${acento}"/><text x="84" y="34" text-anchor="middle" font-family="${fuente}" font-size="24" font-weight="800" fill="#05070d">${t}</text></g>`;
  }
  if (variante === 2) {
    const r = 54;
    const cx = ancho - margen - r;
    const cy = banda + 58 + r;
    return `<g transform="rotate(9 ${cx} ${cy})"><circle cx="${cx}" cy="${cy}" r="${r}" fill="${acento}"/><text x="${cx}" y="${cy + 9}" text-anchor="middle" font-family="${fuente}" font-size="21" font-weight="800" fill="#05070d">${t}</text></g>`;
  }
  return `<g transform="translate(${ancho - margen - 196}, ${banda + 52})"><rect width="196" height="58" rx="29" fill="${acento}"/><text x="98" y="39" text-anchor="middle" font-family="${fuente}" font-size="27" font-weight="800" letter-spacing="0.5" fill="#05070d">${t}</text></g>`;
}
export function dibujarFoto(datos) {
  const historia = datos.formato === "historia";
  const ancho = 1080;
  const alto = historia ? 1920 : 1350;
  const margen = 64;
  const layout = datos.layout ?? "abajo";
  /* Modos para video: "soloFoto" deja la imagen limpia; "soloTexto" deja el texto con transparencia
     para superponerlo animado con ffmpeg. */
  const modo = datos.modo ?? "completo";
  const ESTILO = ESTILOS[datos.estilo ?? "impacto"] ?? ESTILOS.impacto;
  const BOTON = datos.boton ?? "pill";
  /* Color de acento rotativo: el amarillo no puede ser el único. */
  const ACENTO = datos.acento ?? "#ffd23f";
  const conFoto = modo !== "soloTexto";
  const conTexto = modo !== "soloFoto";

  const foto = incrustar(datos.fondo);
  /* DIptico: dos fotos separadas por un corte inclinado. Da variedad sin tocar el texto, que sigue
     apoyado abajo sobre el velo. Si falta la segunda foto, cae en la disposicion normal. */
  const foto2 = datos.fondo2 ? incrustar(datos.fondo2) : null;
  const usaDiptico = layout === "diptico" && Boolean(foto2) && conFoto;
  const logo = incrustar(datos.logo);

  /* El titular se ajusta solo. Antes se cortaba en tres líneas sin avisar: un título largo perdía las
     últimas palabras ("…Y NADIE SABE LA"). Ahora se prueba con tamaños cada vez más chicos hasta que
     entre en tres líneas; si ni así entra, se recorta con puntos suspensivos, nunca en silencio. */
  const titularBase = historia ? 92 : 84;
  const anchoUtil = ancho - margen * 2;
  const cortar = (tamano) => {
    const anchoLetra = tamano * (ESTILO.mayusculas ? 0.66 : 0.56);
    return envolver(datos.titular, Math.floor(anchoUtil / anchoLetra));
  };

  let titularTamano = titularBase;
  let lineas = cortar(titularBase);
  for (const tamano of [titularBase - 6, titularBase - 12, titularBase - 18, titularBase - 24]) {
    if (lineas.length <= 3) break;
    titularTamano = tamano;
    lineas = cortar(tamano);
  }
  if (lineas.length > 3) {
    lineas = lineas.slice(0, 3);
    lineas[2] = `${lineas[2].replace(/[,;.]$/, "")}…`;
  }
  const interlineado = titularTamano * 1.02;

  const banda = (alto - 1080) / 2;
  const baseCta = alto - banda - 196;

  /* Posiciones según disposición. */
  let primeraLinea;
  let yKicker;
  let ySticker;
  let bloqueFondo = "";

  if (layout === "arriba") {
    /* Debajo del logo: si no, el kicker queda tapado por la marca. */
    primeraLinea = banda + 336;
    yKicker = primeraLinea - 104;
    ySticker = baseCta - 190;
  } else if (layout === "bloque") {
    const altoBloque = 470;
    const inicio = alto - banda - altoBloque - 96;
    primeraLinea = inicio + 168;
    yKicker = primeraLinea - 100;
    ySticker = inicio - 96;
    bloqueFondo = `<rect x="0" y="${inicio}" width="${ancho}" height="${altoBloque}"
      fill="#06110c" opacity="0.93"/>
      <rect x="${margen}" y="${inicio + 22}" width="${ancho - margen * 2}" height="5" rx="2.5" fill="${ACENTO}"/>`;
  } else {
    const ultimaLinea = baseCta - 52;
    primeraLinea = ultimaLinea - (lineas.length - 1) * interlineado;
    yKicker = primeraLinea - 100;
    ySticker = yKicker - 116;
  }

  return `<svg xmlns="http://www.w3.org/2000/svg" width="${ancho}" height="${alto}" viewBox="0 0 ${ancho} ${alto}" role="img" aria-label="${escapar(datos.titular.replace(/\n/g, " "))}">
  <defs>
    <linearGradient id="velo" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="#000" stop-opacity="${layout === "arriba" ? 0.72 : 0.42}"/>
      <stop offset="0.28" stop-color="#000" stop-opacity="${layout === "arriba" ? 0.35 : 0}"/>
      <stop offset="0.55" stop-color="#000" stop-opacity="0.2"/>
      <stop offset="0.78" stop-color="#000" stop-opacity="0.6"/>
      <stop offset="1" stop-color="#000" stop-opacity="0.92"/>
    </linearGradient>
    <radialGradient id="vineta" cx="50%" cy="45%" r="78%">
      <stop offset="0.55" stop-color="#000" stop-opacity="0"/>
      <stop offset="1" stop-color="#000" stop-opacity="0.5"/>
    </radialGradient>
    ${usaDiptico ? `<linearGradient id="veloDiptico" x1="0" y1="0" x2="0" y2="1"><stop offset="0.28" stop-color="#000" stop-opacity="0"/><stop offset="0.55" stop-color="#000" stop-opacity="0.5"/><stop offset="0.8" stop-color="#000" stop-opacity="0.8"/><stop offset="1" stop-color="#000" stop-opacity="0.95"/></linearGradient><clipPath id="corteIzq"><polygon points="0,0 ${ancho * 0.56},0 ${ancho * 0.4},${alto} 0,${alto}"/></clipPath><clipPath id="corteDer"><polygon points="${ancho * 0.56},0 ${ancho},0 ${ancho},${alto} ${ancho * 0.4},${alto}"/></clipPath>` : ""}
    <filter id="grano">
      <feTurbulence type="fractalNoise" baseFrequency="0.9" numOctaves="2" stitchTiles="stitch"/>
      <feColorMatrix type="saturate" values="0"/>
    </filter>
  </defs>

  ${usaDiptico ? `<g clip-path="url(#corteIzq)"><image href="${foto}" x="0" y="0" width="${ancho}" height="${alto}" preserveAspectRatio="xMidYMid slice"/></g><g clip-path="url(#corteDer)"><image href="${foto2}" x="0" y="0" width="${ancho}" height="${alto}" preserveAspectRatio="xMidYMid slice"/></g><line x1="${ancho * 0.56}" y1="0" x2="${ancho * 0.4}" y2="${alto}" stroke="${ACENTO}" stroke-width="6" opacity="0.9"/>` : ""}
  ${conFoto && !usaDiptico ? `<image href="${foto}" x="0" y="0" width="${ancho}" height="${alto}" preserveAspectRatio="xMidYMid slice"/>` : ""}
  ${conFoto ? `${usaDiptico ? `<rect width="${ancho}" height="${alto}" fill="url(#veloDiptico)"/>` : `<rect width="${ancho}" height="${alto}" fill="url(#velo)"/>`}
    <rect width="${ancho}" height="${alto}" fill="url(#vineta)"/>
    <rect width="${ancho}" height="${alto}" filter="url(#grano)" opacity="0.055"/>` : ""}
  ${bloqueFondo}

  ${conTexto ? `<image href="${logo}" x="${margen}" y="${banda + 36}" width="${historia ? 130 : 112}" height="${historia ? 130 : 112}"/>` : ""}
  ${conTexto && datos.badge ? selloSVG({ texto: datos.badge, ancho, margen, banda, acento: ACENTO, variante: Number(datos.badgeEstilo ?? 0) % 3 }) : ""}

  ${conTexto && datos.sticker
    ? `<g transform="translate(${margen + 6} ${ySticker}) rotate(-3.5)">
         <rect width="${Math.min(600, datos.sticker.length * 30 + 56)}" height="72" rx="10" fill="${ACENTO}"/>
         <text x="28" y="49" fill="#101010" font-family="${FUENTE}" font-size="33" font-weight="900" letter-spacing="0.5">${escapar(datos.sticker)}</text>
       </g>`
    : ""}

  ${conTexto ? `<text x="${margen}" y="${yKicker}" fill="${ACENTO}" font-family="${FUENTE}" font-size="27" font-weight="900" letter-spacing="3.4">${escapar(datos.kicker)}</text>` : ""}

  ${conTexto ? lineas
    .map(
      (linea, i) =>
        (() => {
          /* La última palabra de cada línea va en color: da un punto de lectura y evita el bloque
             de texto plano. */
          const palabras = linea.trim().split(" ");
          const cola = palabras.pop() ?? "";
          const resto = palabras.join(" ");
          const t = (x) => escapar(ESTILO.mayusculas ? x.toUpperCase() : x);
          return `<text x="${margen}" y="${primeraLinea + i * interlineado}" fill="#ffffff" font-family="${ESTILO.familia}" font-size="${titularTamano}" font-weight="${ESTILO.peso}" letter-spacing="${ESTILO.tracking}">${resto ? `${t(resto)} ` : ""}<tspan fill="${ACENTO}">${t(cola)}</tspan></text>`;
        })()
    )
    .join("\n") : ""}

  ${conTexto ? botonSVG({ texto: datos.cta, variante: BOTON, ancho, margen, y: baseCta, acento: ACENTO }) : ""}

  ${conTexto ? `<text x="${margen}" y="${alto - banda - 34}" fill="#ffffff" opacity="0.8" font-family="'Segoe UI',system-ui,sans-serif" font-size="24" font-weight="600">fulbitoarena.com.ar · @fulbitoarena</text>` : ""}
</svg>`;
}
