/**
 * Herramienta local: comprueba que el navegador pueda PUBLICAR en el puente estando protegido.
 *
 * La duda tecnica es concreta: el puente exige usuario y clave, y el navegador manda esas credenciales
 * en el encabezado `Authorization`. Un encabezado propio hace que el navegador pregunte primero con
 * OPTIONS (CORS), asi que hay que ver si el puente lo permite. Si no lo permite, el diseno tiene que
 * cambiar (por ejemplo, un token en la direccion en vez del encabezado).
 *
 * Uso: node auditar-puente-auth.mjs <paginaDeOrigen> <puenteWhip> <usuario> <clave>
 * Va con el prefijo `auditar-` y por eso no sube en los despliegues.
 */
import { chromium } from "@playwright/test";

const [origen, puente, usuario, clave] = process.argv.slice(2);
if (!origen || !puente) {
  console.error("Faltan argumentos: paginaDeOrigen, puenteWhip, [usuario], [clave]");
  process.exit(1);
}

const browser = await chromium.launch({
  args: [
    "--use-fake-device-for-media-stream",
    "--use-fake-ui-for-media-stream",
    "--autoplay-policy=no-user-gesture-required"
  ]
});
const contexto = await browser.newContext({ permissions: ["camera", "microphone"] });
const pagina = await contexto.newPage();

// Se abre una pagina nuestra solo para que el origen sea el de la app (como en produccion).
await pagina.goto(origen, { waitUntil: "load", timeout: 180000 });

const resultado = await pagina.evaluate(async ({ destino, user, pass }) => {
  try {
    const camara = await navigator.mediaDevices.getUserMedia({ video: true, audio: true });
    const equipo = new RTCPeerConnection({ iceServers: [{ urls: "stun:stun.l.google.com:19302" }] });
    for (const pista of camara.getTracks()) equipo.addTrack(pista, camara);
    await equipo.setLocalDescription(await equipo.createOffer());
    await new Promise((listo) => {
      if (equipo.iceGatheringState === "complete") return listo();
      equipo.addEventListener("icegatheringstatechange", () => {
        if (equipo.iceGatheringState === "complete") listo();
      });
      window.setTimeout(listo, 4000);
    });
    const encabezados = { "Content-Type": "application/sdp" };
    if (user && pass) encabezados.Authorization = `Basic ${window.btoa(`${user}:${pass}`)}`;
    const respuesta = await fetch(destino, {
      method: "POST",
      headers: encabezados,
      body: equipo.localDescription?.sdp ?? ""
    });
    const texto = await respuesta.text();
    return { estado: respuesta.status, largo: texto.length, empiezaCon: texto.slice(0, 40) };
  } catch (error) {
    return { fallo: error instanceof Error ? error.message : String(error) };
  }
}, { destino: puente, user: usuario ?? "", pass: clave ?? "" });

console.log(JSON.stringify(resultado, null, 2));
await browser.close();
