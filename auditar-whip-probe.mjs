/**
 * Herramienta local: preguntarle al puente como se comporta con las credenciales y con CORS.
 *
 * Se hace desde Node (sin navegador) para separar dos cosas que se confunden facil:
 * - si el puente rechaza o acepta la publicacion segun las credenciales (401 vs 201), y
 * - si el navegador tiene permiso para mandar el encabezado `Authorization` (la respuesta al OPTIONS).
 *
 * Uso: node auditar-whip-probe.mjs <puenteWhip> [usuario] [clave] [origen]
 * Va con el prefijo `auditar-` y por eso no sube en los despliegues.
 */
const [puente, usuario, clave, origen] = process.argv.slice(2);
if (!puente) {
  console.error("Falta la direccion del puente.");
  process.exit(1);
}

const credenciales = usuario && clave ? `Basic ${Buffer.from(`${usuario}:${clave}`).toString("base64")}` : "";

async function probar(nombre, opciones) {
  try {
    const respuesta = await fetch(puente, opciones);
    const encabezados = [...respuesta.headers]
      .filter(([clave2]) => clave2.toLowerCase().startsWith("access-control"))
      .map(([clave2, valor]) => `${clave2}=${valor}`)
      .join(" | ");
    const cuerpo = (await respuesta.text()).slice(0, 50).replace(/\s+/g, " ");
    console.log(`${nombre}: estado ${respuesta.status} | ${encabezados || "sin encabezados CORS"} | ${cuerpo}`);
  } catch (error) {
    console.log(`${nombre}: fallo -> ${error instanceof Error ? error.message : String(error)}`);
  }
}

await probar("POST sin credenciales", {
  method: "POST",
  headers: { "Content-Type": "application/sdp" },
  body: "v=0"
});

await probar("POST con credenciales", {
  method: "POST",
  headers: { "Content-Type": "application/sdp", ...(credenciales ? { Authorization: credenciales } : {}) },
  body: "v=0"
});

await probar("OPTIONS (lo que pregunta el navegador antes)", {
  method: "OPTIONS",
  headers: {
    Origin: origen ?? "https://fulbito-pwa.vercel.app",
    "Access-Control-Request-Method": "POST",
    "Access-Control-Request-Headers": "authorization,content-type"
  }
});
