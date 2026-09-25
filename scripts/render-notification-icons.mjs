/**
 * Genera los iconos de las notificaciones: la pelota mas uno por tema.
 *
 * POR QUE POR CODIGO
 * El aviso tiene que decir de que se trata antes de que la persona lo lea. Con un solo
 * icono para todo (el cuadrado de la app), una notificacion de pago y una de soporte se
 * veian iguales. Ahora cada tema tiene el suyo, y todos salen del MISMO molde, asi que la
 * familia queda pareja aunque se agreguen temas despues.
 *
 * Los trazos son los de `lucide`, la misma libreria de iconos que usa la app: no se
 * inventan dibujos nuevos ni se despega la notificacion de lo que ya se ve adentro.
 *
 * Uso: node scripts/render-notification-icons.mjs
 */
import { readFile, writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import path from "node:path";
import sharp from "sharp";

const raiz = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const assets = path.join(raiz, "public", "assets");
const iconosLucide = path.join(raiz, "node_modules", "lucide-react", "dist", "esm", "icons");

const TINTA = "#06111d";

/** Saca los trazos de un icono de lucide sin importar React. */
async function trazosDe(nombre) {
  const texto = await readFile(path.join(iconosLucide, `${nombre}.mjs`), "utf8");
  const trazos = [];
  /**
   * Se aplana TODO el archivo antes de buscar. Leyendo linea por linea, los dibujos que
   * lucide escribe en varias lineas (porque el trazo es largo) no se encontraban: `map-pin`
   * ocupa cinco lineas, y el icono de cancha salia como un circulo vacio. Aplanado, no
   * importa como este formateado el original.
   */
  const plano = texto.replace(/\s+/g, " ");
  // `\[\s*` y no `\[`: al aplanar los saltos de linea, queda un espacio entre el corchete y
  // el nombre de la etiqueta, y sin eso no se encontraba ningun dibujo de varias lineas.
  for (const m of plano.matchAll(/\[\s*"([a-z]+)",\s*\{([^{}]*)\}\s*\]/g)) {
    const [, etiqueta, cuerpo] = m;
    const atributos = [];
    for (const par of cuerpo.matchAll(/([a-zA-Z]+):\s*"([^"]*)"/g)) {
      if (par[1] === "key") continue;
      atributos.push(`${par[1]}="${par[2]}"`);
    }
    // Los `key` de React no son atributos del dibujo.
    trazos.push(`<${etiqueta} ${atributos.join(" ")} />`);
  }
  return trazos;
}

/** Oscurece un color de la paleta para el degradado del disco. */
function oscurecer(hex, cuanto = 0.24) {
  const n = parseInt(hex.slice(1), 16);
  const mezcla = (canal) => Math.max(0, Math.round(canal * (1 - cuanto)));
  const r = mezcla((n >> 16) & 255);
  const g = mezcla((n >> 8) & 255);
  const b = mezcla(n & 255);
  return `#${((r << 16) | (g << 8) | b).toString(16).padStart(6, "0")}`;
}

/**
 * El molde: un disco DEL COLOR DEL TEMA con el trazo en blanco.
 *
 * Antes era un disco claro con el trazo oscuro: prolijo, pero en la bandeja los nueve
 * iconos se veian iguales de lejos, todos grises. El color es lo que hace que la persona
 * reconozca el tema de un vistazo, sin leer. Los colores NO son inventados: salen de la
 * paleta de la app (`app/globals.css`).
 */
function disco(contenido, { escala = 3.7, grosorDelTrazo = 1.9, color = "#f1c75b" } = {}) {
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 192 192">
  <defs>
    <linearGradient id="luz" x1="0" y1="0" x2="0.35" y2="1">
      <stop offset="0" stop-color="${color}" />
      <stop offset="0.62" stop-color="${color}" />
      <stop offset="1" stop-color="${oscurecer(color)}" />
    </linearGradient>
  </defs>
  <circle cx="96" cy="96" r="92" fill="url(#luz)" />
  <circle cx="96" cy="96" r="92" fill="none" stroke="rgba(0,0,0,0.2)" stroke-width="4" />
  <g transform="translate(96 96) scale(${escala}) translate(-12 -12)"
     fill="none" stroke="#ffffff" stroke-width="${grosorDelTrazo}"
     stroke-linecap="round" stroke-linejoin="round">
    ${contenido}
  </g>
</svg>`;
}

/** Los temas. `archivo` es el PNG que va a salir; `lucide` es el dibujo. */
const temas = [
  // Un billete, no monedas: las monedas de lucide van en diagonal y quedan chicas y
  // descentradas dentro del circulo.
  // El color de cada tema sale de la paleta de la app. Cuando dos temas comparten color
  // (perfil y gente en cyan, soporte y gente en violeta) el dibujo es distinto, y el dibujo
  // es lo que se lee cuando el icono es chico.
  { archivo: "notification-pago.png", lucide: "banknote", color: "#f1c75b" },
  { archivo: "notification-perfil.png", lucide: "badge-check", color: "#34c9ff" },
  { archivo: "notification-soporte.png", lucide: "life-buoy", color: "#9b7cff" },
  { archivo: "notification-mensaje.png", lucide: "mail", color: "#ff6d6d" },
  { archivo: "notification-cancha.png", lucide: "map-pin", color: "#42e68c" },
  { archivo: "notification-tienda.png", lucide: "store", color: "#ff5a88" },
  { archivo: "notification-gente.png", lucide: "users", color: "#ffcf5f" },
  { archivo: "notification-recordatorio.png", lucide: "clock", color: "#ff6475" },
  { archivo: "notification-novedad.png", lucide: "megaphone", color: "#65e8ff" }
];

async function dibujarDesdeSvg(dibujo, destino, lado) {
  const png = await sharp(Buffer.from(dibujo), { density: 384 })
    .resize(lado, lado, { fit: "contain", background: { r: 0, g: 0, b: 0, alpha: 0 } })
    .png({ compressionLevel: 9 })
    .toBuffer();
  await writeFile(destino, png);
  const meta = await sharp(png).metadata();
  return `${path.basename(destino)}: ${meta.width}x${meta.height} transparente=${meta.hasAlpha} (${png.length} bytes)`;
}

// 1) La pelota: dibujo propio del proyecto, con los paneles que ya usa la app.
const pelota = await readFile(path.join(assets, "notification-pelota.svg"));
console.log(await dibujarDesdeSvg(pelota.toString(), path.join(assets, "notification-pelota.png"), 192));

// 2) El globito de la barra de estado: la pelota en silueta (Android la pinta de un color).
const globito = await readFile(path.join(assets, "notification-badge.svg"));
console.log(await dibujarDesdeSvg(globito.toString(), path.join(assets, "notification-badge.png"), 96));

// 3) Un icono por tema, todos con el mismo molde.
for (const tema of temas) {
  const trazos = await trazosDe(tema.lucide);
  if (!trazos.length) throw new Error(`no se pudieron leer los trazos de ${tema.lucide}`);
  console.log(await dibujarDesdeSvg(disco(trazos.join("\n    "), { color: tema.color }), path.join(assets, tema.archivo), 192));
}
