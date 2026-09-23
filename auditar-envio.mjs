/**
 * Herramienta local: prueba la transmision desde el navegador contra un puente MediaMTX.
 *
 * Usa una camara simulada de Chromium (`--use-fake-device-for-media-stream`), asi que sirve para
 * verificar el circuito completo sin ocupar un telefono ni usar la clave real del canal:
 *   navegador -> WHIP -> puente -> (reenvio RTMP)
 *
 * Uso: node auditar-envio.mjs <base> <puenteWhip> <idPartido> [segundosExtra] [anchoxalto]
 *
 * OJO con el `puenteWhip`: no puede llevar el usuario y la clave adentro de la direccion
 * (`http://usuario:clave@host/...`). El navegador RECHAZA el `fetch` a una direccion con credenciales
 * ("Request cannot be constructed from a URL that includes credentials"), asi que la prueba no llega a
 * publicar. Para probar contra el puente de verdad hay que entrar con sesion (la ruta de la app le pone
 * las credenciales del lado del servidor); para probar la pantalla sin sesion se usa un puente local,
 * que no pide usuario ni clave: `http://127.0.0.1:8889/celular/whip`.
 * Va con el prefijo `auditar-` y por eso no sube en los despliegues.
 */
import { mkdirSync } from "node:fs";

import { chromium } from "@playwright/test";

const [base, puente, id, esperar, pantalla] = process.argv.slice(2);
if (!base || !puente || !id) {
  console.error("Faltan argumentos: base, puenteWhip, idPartido");
  process.exit(1);
}

mkdirSync("capturas-grafica", { recursive: true });

const browser = await chromium.launch({
  args: [
    "--use-fake-device-for-media-stream",
    "--use-fake-ui-for-media-stream",
    "--autoplay-policy=no-user-gesture-required"
  ]
});
// Con `pantalla` se puede forzar el tamaño (por ejemplo "420x860" para probar como se ve en vertical).
const medidas = /^(\d+)x(\d+)$/.exec(pantalla ?? "");
const contexto = await browser.newContext({
  permissions: ["camera", "microphone"],
  ...(medidas ? { viewport: { width: Number(medidas[1]), height: Number(medidas[2]) } } : {})
});
const pagina = await contexto.newPage();

pagina.on("console", (mensaje) => console.log("consola:", mensaje.text()));
pagina.on("pageerror", (error) => console.log("error de pagina:", error.message));

await pagina.goto(`${base}/transmitir/${id}?puente=${encodeURIComponent(puente)}`, { waitUntil: "load", timeout: 180000 });
await pagina.getByRole("button", { name: /Empezar a transmitir/ }).click();
await pagina.waitForTimeout(9000);

// El parrafo del estado solo existe ANTES de salir al aire: cuando la transmision arranca, esa pantalla
// se reemplaza por el video con los controles. Por eso se lee con una espera corta y, si ya no esta, se
// informa en que estado quedo: sin esto, la prueba se quedaba esperando un texto que ya no existe.
const detalle = await pagina
  .locator("p.enviar__estado")
  .first()
  .textContent({ timeout: 4000 })
  .catch(() => "al aire (la pantalla de preparacion ya no esta)");

// Y se comprueba que el mando nuevo este en pantalla: es lo que usa la persona para anotar los goles.
const mando = await pagina.locator(".enviar__mando").count();
console.log(`mando en pantalla: ${mando > 0 ? "si" : "no"}`);
if (mando > 0) console.log("marcador en el mando:", await pagina.locator(".enviar__tanteador").first().textContent());
console.log("lo que dice la pantalla:", detalle);

// Que el canvas se este dibujando de verdad (si no, se transmitiria negro).
const pintado = await pagina.evaluate(() => {
  const canvas = document.querySelector("canvas");
  if (!canvas) return "sin canvas";
  const lienzo = canvas.getContext("2d");
  const datos = lienzo?.getImageData(0, 0, canvas.width, canvas.height).data;
  if (!datos) return "sin datos";
  let distintos = 0;
  for (let i = 0; i < datos.length; i += 4000) {
    if (datos[i] + datos[i + 1] + datos[i + 2] > 24) distintos += 1;
  }
  return `pixeles con imagen: ${distintos}`;
});
console.log("canvas:", pintado);

// El nombre lleva el tamaño usado: asi se distingue la captura del telefono (vertical) de la de escritorio.
await pagina.screenshot({ path: `capturas-grafica/envio-${pantalla ?? "escritorio"}.png` });

// Con `esperar` se queda al aire ese rato mas: sirve para que otro proceso (ffmpeg) compruebe que el
// video llego de verdad al puente mientras se esta transmitiendo.
const extra = Number(esperar ?? 0);
if (extra > 0) {
  console.log(`quedando al aire ${extra} segundos mas…`);
  await pagina.waitForTimeout(extra * 1000);
}

await browser.close();
