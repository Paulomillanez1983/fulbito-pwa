/**
 * Herramienta local: abre la grafica de un partido real y mide lo que el ojo no ve.
 *
 * Lo que mide, y por que:
 * - el ALTO de cada nombre de equipo: un renglon son ~1 linea de texto; si el nombre se partio en
 *   dos, el alto se duplica. Es el indicador de verdad (el ancho no lo detecta porque un texto que
 *   se parte sigue entrando en su caja).
 * - si el nombre se sale de su columna (`scrollWidth > clientWidth`).
 * - la transparencia del cartel: se mira el alfa del PNG que sale de la captura, en el medio del
 *   cartel, para confirmar que la cancha se veria por detras.
 *
 * Uso: node auditar-grafica.mjs <idDePartido> [http://127.0.0.1:3000]
 * Va con el prefijo `auditar-` y por eso no sube en los despliegues.
 */
import { mkdirSync } from "node:fs";

import { chromium } from "@playwright/test";
import sharp from "sharp";

const id = process.argv[2];
const base = process.argv[3] ?? "http://127.0.0.1:3000";
if (!id) {
  console.error("Falta el id del partido.");
  process.exit(1);
}

const url = `${base}/overlay/${id}`;
mkdirSync("capturas-grafica", { recursive: true });

const browser = await chromium.launch();
const pantallas = [
  { nombre: "1920x1080", width: 1920, height: 1080 },
  // La del telefono en vertical, que es donde los nombres largos se partian.
  { nombre: "720x1540", width: 720, height: 1540 }
];

for (const pantalla of pantallas) {
  const pagina = await browser.newPage({ viewport: { width: pantalla.width, height: pantalla.height } });
  await pagina.goto(url, { waitUntil: "load" });
  await pagina.waitForSelector(".overlay-board__name");
  await pagina.waitForTimeout(1500);

  const medidas = await pagina.evaluate(() => {
    const caja = (elemento) => {
      const rect = elemento.getBoundingClientRect();
      return {
        alto: Math.round(rect.height),
        ancho: Math.round(rect.width),
        // Diferencia entre lo que ocupa el texto y lo que entra en la caja.
        seSale: Math.round(elemento.scrollWidth - elemento.clientWidth),
        texto: elemento.textContent
      };
    };
    return {
      cartel: (() => {
        const cartel = document.querySelector(".overlay-board");
        const rect = cartel.getBoundingClientRect();
        return {
          x: Math.round(rect.x),
          y: Math.round(rect.y),
          alto: Math.round(rect.height),
          ancho: Math.round(rect.width),
          fondo: getComputedStyle(cartel).backgroundImage.slice(0, 80)
        };
      })(),
      nombres: [...document.querySelectorAll(".overlay-board__name")].map(caja),
      // Un solo cartel con dos equipos y el resultado: nada de barra de marca ni renglon de estado.
      bloques: [...document.querySelectorAll(".overlay-board > *")].map((nodo) => nodo.className),
      pelota: (() => {
        const bug = document.querySelector(".overlay-channel-bug");
        return { hijos: bug.children.length, clases: [...bug.children].map((hijo) => hijo.className) };
      })()
    };
  });

  const archivo = `capturas-grafica/grafica-${pantalla.nombre}.png`;
  await pagina.screenshot({ omitBackground: true, path: archivo });

  /*
   * El alfa de verdad, medido en los pixeles: se promedia el pedacito de cartel que esta vacio (arriba
   * a la izquierda, adentro del fondo). Si el cartel fuera opaco daria 255; con el vidrio traslucido
   * tiene que quedar bastante mas abajo. Y en el medio de la pantalla tiene que dar 0 (fuera del cartel
   * no hay nada: si no, OBS taparia la cancha con un fondo).
   */
  const { data, info } = await sharp(archivo).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  const alfaEn = (x, y) => data[(y * info.width + x) * info.channels + 3];
  let suma = 0;
  let cuenta = 0;
  for (let x = medidas.cartel.x + 10; x < medidas.cartel.x + 50; x += 1) {
    for (let y = medidas.cartel.y + 4; y < medidas.cartel.y + 8; y += 1) {
      suma += alfaEn(x, y);
      cuenta += 1;
    }
  }

  console.log(`--- ${pantalla.nombre} ---`);
  console.log(JSON.stringify({
    ...medidas,
    alfaPromedioDentroDelCartel: Math.round(suma / Math.max(cuenta, 1)),
    alfaFueraDelCartel: alfaEn(Math.round(info.width / 2), Math.round(info.height / 2))
  }, null, 2));
  await pagina.close();
}

await browser.close();
