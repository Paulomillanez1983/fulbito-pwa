/**
 * GENERAR LA FOTO DEL DÍA (22/10/2026).
 *
 * Dos modelos de Cloudflare, en cadena, y Google solo si algún día hay clave paga:
 *
 *   1. `flux-2-klein-9b`   — el de mejor calidad (9B). Cupo gratuito chico: alcanza para una imagen
 *                            por día con poco margen.
 *   2. `flux-1-schnell`    — el rápido (12B, pocos pasos). Cupo gratuito mucho más amplio.
 *   3. Google (Gemini)     — solo si existe GEMINI_API_KEY (hoy sin nivel gratuito).
 *
 * Si uno falla, se intenta el siguiente. Si todos fallan, se devuelve null y el motor publica con la
 * biblioteca de fotos: la publicación nunca depende de la IA.
 *
 * Variables: CLOUDFLARE_ACCOUNT_ID, CLOUDFLARE_AI_TOKEN (o CLOUDFLARE_API_TOKEN), GEMINI_API_KEY.
 */

/* Solo el 9B: es el que da piel, manos y luz realistas. El schnell es más rápido pero se nota la
   diferencia, y como hacemos una imagen por día, la calidad manda.
   Ojo: este modelo NO acepta JSON. Pide multipart/form-data; con JSON devuelve 400 "required
   properties at '/' are 'multipart'". */
const MODELO_CLOUDFLARE = {
  id: "@cf/black-forest-labs/flux-2-klein-9b",
  nombre: "flux-2-klein-9b"
};

const MODELO_GOOGLE = "gemini-2.5-flash-image";

function tokenCloudflare() {
  return process.env.CLOUDFLARE_AI_TOKEN || process.env.CLOUDFLARE_API_TOKEN || null;
}

export function proveedorDisponible() {
  if (process.env.CLOUDFLARE_ACCOUNT_ID && tokenCloudflare()) return "cloudflare";
  if (process.env.GEMINI_API_KEY) return "google";
  return null;
}

/** Una imagen de menos de 20 KB es un error disfrazado: se descarta y se prueba el otro modelo. */
function pareceImagen(buffer) {
  return Buffer.isBuffer(buffer) && buffer.length > 20 * 1024;
}

async function pedirCloudflare(modelo, prompt, cuenta, token) {
  const forma = new FormData();
  forma.append("prompt", prompt);
  const respuesta = await fetch(`https://api.cloudflare.com/client/v4/accounts/${cuenta}/ai/run/${modelo.id}`, {
    method: "POST",
    headers: { Authorization: `Bearer ${token}` },
    body: forma
  });

  if (!respuesta.ok) {
    throw new Error(`${modelo.nombre} ${respuesta.status}: ${(await respuesta.text()).slice(0, 160)}`);
  }

  const tipo = respuesta.headers.get("content-type") ?? "";
  let buffer;
  if (tipo.includes("application/json")) {
    const datos = await respuesta.json();
    if (datos?.success === false) {
      throw new Error(`${modelo.nombre}: ${JSON.stringify(datos.errors ?? datos).slice(0, 160)}`);
    }
    const base64 = datos?.result?.image;
    if (!base64) throw new Error(`${modelo.nombre} no devolvió imagen.`);
    buffer = Buffer.from(base64, "base64");
  } else {
    buffer = Buffer.from(await respuesta.arrayBuffer());
  }

  if (!pareceImagen(buffer)) throw new Error(`${modelo.nombre} devolvió una imagen inválida.`);
  return buffer;
}

async function pedirGoogle(prompt) {
  const clave = process.env.GEMINI_API_KEY;
  const respuesta = await fetch(
    `https://generativelanguage.googleapis.com/v1beta/models/${MODELO_GOOGLE}:generateContent?key=${clave}`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        contents: [{ parts: [{ text: prompt }] }],
        generationConfig: { responseModalities: ["IMAGE"] }
      })
    }
  );

  if (!respuesta.ok) throw new Error(`Google ${respuesta.status}: ${(await respuesta.text()).slice(0, 160)}`);
  const datos = await respuesta.json();
  const parte = datos?.candidates?.[0]?.content?.parts?.find((p) => p.inlineData?.data);
  if (!parte) throw new Error("Google no devolvió imagen.");
  return Buffer.from(parte.inlineData.data, "base64");
}

/** Devuelve { buffer, proveedor } o null si no hay nada configurado. */
export async function generarImagen(prompt) {
  const cuenta = process.env.CLOUDFLARE_ACCOUNT_ID;
  const token = tokenCloudflare();

  if (cuenta && token) {
    try {
      const buffer = await pedirCloudflare(MODELO_CLOUDFLARE, prompt, cuenta, token);
      return { buffer, proveedor: MODELO_CLOUDFLARE.nombre };
    } catch (error) {
      /* Si el 9B falla (cupo diario agotado, por ejemplo), sigue Google o la biblioteca. */
      console.error(`Imagen: ${error.message}`);
    }
  }

  if (process.env.GEMINI_API_KEY) {
    try {
      const buffer = await pedirGoogle(prompt);
      return { buffer, proveedor: "google" };
    } catch (error) {
      console.error(`Imagen: ${error.message}`);
    }
  }

  if (!cuenta && !process.env.GEMINI_API_KEY) return null;
  throw new Error("Ningún modelo pudo generar la imagen.");
}
