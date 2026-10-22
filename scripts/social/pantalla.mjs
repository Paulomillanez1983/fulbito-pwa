/**
 * PIEZAS DE PRODUCTO (21/10/2026).
 *
 * Las placas anteriores eran texto sobre un fondo: no mostraban el producto y no convencían a nadie.
 * Estas piezas hacen lo contrario — muestran una pantalla de la app dibujada: la tabla que se
 * actualiza, las llaves de la copa, el marcador en vivo, la grilla de turnos.
 *
 * Por qué funciona para un lanzamiento sin usuarios: no necesita fotos de canchas ni de jugadores, y
 * tampoco inventa testimonios. Muestra lo único que ya existe y es verificable: cómo se ve la app.
 *
 * Los datos de las pantallas son de ejemplo (equipos genéricos, un 2 a 1). No se presentan como
 * resultados reales: son la interfaz, no una noticia.
 *
 * Cuatro escenas x tres paletas x titular variable: la variedad sale del producto, no del decorado.
 */

const PALETAS = {
  verde: { fondo: "#07130d", panel: "#0d2118", linea: "rgba(255,255,255,0.10)", acento: "#3ddc84", texto: "#f2fff7", suave: "rgba(242,255,247,0.62)" },
  azul: { fondo: "#050b18", panel: "#0c1a30", linea: "rgba(255,255,255,0.10)", acento: "#5aa9ff", texto: "#eef6ff", suave: "rgba(238,246,255,0.62)" },
  dorado: { fondo: "#0d0a04", panel: "#1a1508", linea: "rgba(255,255,255,0.10)", acento: "#f5c451", texto: "#fff8e6", suave: "rgba(255,248,230,0.62)" }
};

const FUENTE = "'Inter','Segoe UI',system-ui,sans-serif";
const escapar = (t) => String(t).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

function envolver(texto, maximo) {
  const lineas = [];
  for (const bloque of String(texto).split("\n")) {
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

/* ------------------------------ escenas ------------------------------ */

/** Tabla de posiciones: la pantalla que mas se comparte en un torneo. */
function escenaTabla(p, x, y, w, h) {
  const filas = [
    ["1", "Los Pibes", "12", "24"],
    ["2", "Barrio Norte", "12", "21"],
    ["3", "Villa Cornú", "11", "18"],
    ["4", "La Banda", "11", "15"]
  ];
  const alto = 58;
  return `
    <g>
      <text x="${x + 28}" y="${y + 44}" fill="${p.texto}" font-family="${FUENTE}" font-size="24" font-weight="800">Tabla</text>
      <text x="${x + w - 28}" y="${y + 44}" fill="${p.suave}" font-family="${FUENTE}" font-size="18" font-weight="600" text-anchor="end">4 de 12</text>
      ${filas
        .map(([pos, equipo, pj, pts], i) => {
          const fy = y + 76 + i * alto;
          return `
            <rect x="${x + 16}" y="${fy}" width="${w - 32}" height="${alto - 8}" rx="12" fill="${i === 0 ? "rgba(61,220,132,0.10)" : "transparent"}"/>
            <text x="${x + 40}" y="${fy + 34}" fill="${p.suave}" font-family="${FUENTE}" font-size="20" font-weight="700">${pos}</text>
            <text x="${x + 78}" y="${fy + 34}" fill="${p.texto}" font-family="${FUENTE}" font-size="21" font-weight="700">${equipo}</text>
            <text x="${x + w - 110}" y="${fy + 34}" fill="${p.suave}" font-family="${FUENTE}" font-size="19" text-anchor="end">${pj}</text>
            <text x="${x + w - 40}" y="${fy + 34}" fill="${p.acento}" font-family="${FUENTE}" font-size="23" font-weight="800" text-anchor="end">${pts}</text>
            <line x1="${x + 16}" y1="${fy + alto - 8}" x2="${x + w - 16}" y2="${fy + alto - 8}" stroke="${p.linea}" stroke-width="1"/>
          `;
        })
        .join("")}
    </g>`;
}

/** Llaves: semifinales con resultado. */
function escenaLlaves(p, x, y, w, h) {
  const partidos = [
    { a: "Los Pibes", b: "La Banda", ga: 2, gb: 1, top: 34 },
    { a: "Barrio Norte", b: "Villa Cornú", ga: 3, gb: 3, top: h - 118 }
  ];
  return `
    <g>
      <text x="${x + 28}" y="${y + 30}" fill="${p.texto}" font-family="${FUENTE}" font-size="24" font-weight="800">Semifinales</text>
      ${partidos
        .map(
          (m) => `
        <g>
          <rect x="${x + 20}" y="${y + m.top}" width="${w - 40}" height="84" rx="14" fill="rgba(255,255,255,0.04)" stroke="${p.linea}"/>
          <text x="${x + 44}" y="${y + m.top + 34}" fill="${p.texto}" font-family="${FUENTE}" font-size="20" font-weight="700">${m.a}</text>
          <text x="${x + 44}" y="${y + m.top + 64}" fill="${p.suave}" font-family="${FUENTE}" font-size="20" font-weight="600">${m.b}</text>
          <text x="${x + w - 44}" y="${y + m.top + 34}" fill="${p.acento}" font-family="${FUENTE}" font-size="24" font-weight="800" text-anchor="end">${m.ga}</text>
          <text x="${x + w - 44}" y="${y + m.top + 64}" fill="${p.suave}" font-family="${FUENTE}" font-size="24" font-weight="800" text-anchor="end">${m.gb}</text>
        </g>`
        )
        .join("")}
    </g>`;
}

/** Marcador en vivo: la pantalla que se ve en la transmisión. */
function escenaVivo(p, x, y, w, h) {
  return `
    <g>
      <rect x="${x + 20}" y="${y + 30}" width="${w - 40}" height="${h - 70}" rx="20" fill="rgba(255,255,255,0.05)" stroke="${p.linea}"/>
      <circle cx="${x + 46}" cy="${y + 66}" r="7" fill="#ff4d4d"/>
      <text x="${x + 64}" y="${y + 73}" fill="#ff8a8a" font-family="${FUENTE}" font-size="19" font-weight="800" letter-spacing="1">EN VIVO</text>
      <text x="${x + w - 46}" y="${y + 73}" fill="${p.suave}" font-family="${FUENTE}" font-size="19" font-weight="700" text-anchor="end">67'</text>

      <text x="${x + w / 2}" y="${y + h / 2 - 4}" fill="${p.texto}" font-family="${FUENTE}" font-size="76" font-weight="900" text-anchor="middle">2 · 1</text>
      <text x="${x + w / 2}" y="${y + h / 2 + 46}" fill="${p.suave}" font-family="${FUENTE}" font-size="21" font-weight="700" text-anchor="middle">Los Pibes vs Barrio Norte</text>

      <rect x="${x + w / 2 - 90}" y="${y + h - 96}" width="180" height="44" rx="22" fill="${p.acento}"/>
      <text x="${x + w / 2}" y="${y + h - 66}" fill="${p.fondo}" font-family="${FUENTE}" font-size="17" font-weight="800" text-anchor="middle">COMPARTIR</text>
    </g>`;
}

/** Grilla de turnos: la reserva, que es lo que el dueño necesita ver. */
function escenaTurnos(p, x, y, w, h) {
  const horas = ["18:00", "19:15", "20:30", "21:45"];
  return `
    <g>
      <text x="${x + 28}" y="${y + 34}" fill="${p.texto}" font-family="${FUENTE}" font-size="24" font-weight="800">Sábado 24</text>
      <text x="${x + w - 28}" y="${y + 34}" fill="${p.suave}" font-family="${FUENTE}" font-size="18" font-weight="600" text-anchor="end">Fútbol 7 · 90 min</text>
      ${horas
        .map((hora, i) => {
          const ocupado = i === 1;
          const fy = y + 62 + i * 66;
          return `
            <rect x="${x + 20}" y="${fy}" width="${w - 40}" height="56" rx="12" fill="${ocupado ? "rgba(255,255,255,0.03)" : "rgba(61,220,132,0.10)"}" stroke="${ocupado ? p.linea : "rgba(61,220,132,0.35)"}"/>
            <text x="${x + 44}" y="${fy + 36}" fill="${ocupado ? p.suave : p.texto}" font-family="${FUENTE}" font-size="22" font-weight="700">${hora}</text>
            <text x="${x + w - 44}" y="${fy + 36}" fill="${ocupado ? p.suave : p.acento}" font-family="${FUENTE}" font-size="18" font-weight="800" text-anchor="end">${ocupado ? "ALQUILADO" : "LIBRE"}</text>
          `;
        })
        .join("")}
    </g>`;
}

const ESCENAS = { tabla: escenaTabla, llaves: escenaLlaves, vivo: escenaVivo, turnos: escenaTurnos };

/**
 * Dibuja la pieza: titular arriba, pantalla de la app en el medio, llamado abajo.
 */
import { hashtagsDe } from "./hashtags.mjs";
import { pieDePublicacion as pieSinEnlace } from "./enlace.mjs";

export function dibujarPieza(datos) {
  const historia = datos.formato === "historia";
  const ancho = 1080;
  const alto = historia ? 1920 : 1350;
  const margen = 72;
  const p = PALETAS[datos.paleta] ?? PALETAS.verde;

  const titularTamano = historia ? 74 : 68;
  const lineas = envolver(datos.titular, Math.floor((ancho - margen * 2) / (titularTamano * 0.54))).slice(0, 3);

  const yTitular = margen + 74;
  const yPanel = yTitular + lineas.length * titularTamano * 1.06 + 96;
  const panelW = ancho - margen * 2;
  const panelH = historia ? Math.min(780, alto - yPanel - 300) : 620;

  const escena = ESCENAS[datos.escena] ?? escenaTabla;
  /* El boton va pegado al panel, no al pie: si queda flotando abajo, la pieza se ve vacia. */
  const yCta = Math.min(alto - 190, yPanel + panelH + 76);

  return `<svg xmlns="http://www.w3.org/2000/svg" width="${ancho}" height="${alto}" viewBox="0 0 ${ancho} ${alto}" role="img" aria-label="${escapar(datos.titular.replace(/\n/g, " "))}">
  <defs>
    <linearGradient id="fondo" x1="0" y1="0" x2="0.6" y2="1">
      <stop offset="0" stop-color="${p.panel}"/>
      <stop offset="1" stop-color="${p.fondo}"/>
    </linearGradient>
  </defs>

  <rect width="${ancho}" height="${alto}" fill="url(#fondo)"/>

  <text x="${margen}" y="${margen + 28}" fill="${p.acento}" font-family="${FUENTE}" font-size="24" font-weight="800" letter-spacing="3">${escapar(datos.kicker)}</text>

  ${lineas
    .map(
      (linea, i) =>
        `<text x="${margen}" y="${yTitular + i * titularTamano * 1.06 + titularTamano}" fill="${p.texto}" font-family="${FUENTE}" font-size="${titularTamano}" font-weight="800" letter-spacing="-1.5">${escapar(linea)}</text>`
    )
    .join("\n")}

  <g>
    <rect x="${margen}" y="${yPanel}" width="${panelW}" height="${panelH}" rx="26" fill="${p.fondo}" stroke="${p.linea}"/>
    <rect x="${margen}" y="${yPanel}" width="${panelW}" height="58" rx="26" fill="rgba(255,255,255,0.03)"/>
    <circle cx="${margen + 34}" cy="${yPanel + 29}" r="9" fill="${p.acento}"/>
    <text x="${margen + 54}" y="${yPanel + 36}" fill="${p.texto}" font-family="${FUENTE}" font-size="19" font-weight="800">Fulbito Arena</text>
    ${escena(p, margen + 8, yPanel + 58, panelW - 16, panelH - 58)}
  </g>

  <g>
    <rect x="${margen}" y="${yCta}" width="${ancho - margen * 2}" height="86" rx="43" fill="${p.acento}"/>
    <text x="${ancho / 2}" y="${yCta + 56}" fill="${p.fondo}" font-family="${FUENTE}" font-size="30" font-weight="800" text-anchor="middle">${escapar(datos.cta)}</text>
  </g>

  <text x="${margen}" y="${alto - 62}" fill="${p.suave}" font-family="${FUENTE}" font-size="24" font-weight="600">fulbitoarena.com.ar · @fulbitoarena</text>
</svg>`;
}

/**
 * Texto para acompañar la publicacion.
 *
 * Va sin el enlace a proposito: desde el 22/10/2026 la direccion se publica en el primer comentario,
 * porque Facebook baja el alcance de las publicaciones que la llevan en el cuerpo. El porque completo
 * esta en `enlace.mjs`.
 */
export function pieDePublicacion(pieza) {
  return pieSinEnlace({ ...pieza, hashtags: hashtagsDe(pieza.pilar) });
}
