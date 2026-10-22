/**
 * GENERAR LA FOTO DEL DÍA (22/10/2026).
 *
 * Dos proveedores, en este orden:
 *   1. Cloudflare Workers AI (`flux-1-schnell`): tiene un cupo gratuito diario y sirve de sobra para una
 *      imagen por día. Necesita CLOUDFLARE_ACCOUNT_ID y CLOUDFLARE_AI_TOKEN.
 *   2. Google Gemini (modelo de imagen): mejor calidad, pero ya no tiene nivel gratuito. Necesita
 *      GEMINI_API_KEY.
 *
 * Si no hay ninguna clave, devuelve null y el motor sigue con la biblioteca de fotos. Nunca rompe la
 * publicación: una imagen menos buena es mejor que un día sin publicar.
 */

const MODELO_CLOUDFLARE = "@cf/black-forest-labs/flux-1-schnell";
const MODELO_GOOGLE = "gemini-2.5-flash-image";

export function proveedorDisponible() {
  if (process.env.CLOUDFLARE_ACCOUNT_ID && process.env.CLOUDFLARE_AI_TOKEN) return "cloudflare";
  if (process.env.GEMINI_API_KEY) return "google";
  return null;
}

async function conCloudflare(prompt) {
  const cuenta = process.env.CLOUDFLARE_ACCOUNT_ID;
  const token = process.env.CLOUDFLARE_AI_TOKEN;
  const respuesta = await fetch(`https://api.cloudflare.com/client/v4/accounts/${cuenta}/ai/run/${MODELO_CLOUDFLARE}`, {
    method: "POST",
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
    body: JSON.stringify({ prompt, steps: 8 })
  });

  if (!respuesta.ok) {
    throw new Error(`Cloudflare ${respuesta.status}: ${(await respuesta.text()).slice(0, 200)}`);
  }

  const tipo = respuesta.headers.get("content-type") ?? "";
  if (tipo.includes("application/json")) {
    const datos = await respuesta.json();
    const base64 = datos?.result?.image;
    if (!base64) throw new Error(`Cloudflare sin imagen: ${JSON.stringify(datos).slice(0, 200)}`);
    return Buffer.from(base64, "base64");
  }
  return Buffer.from(await respuesta.arrayBuffer());
}

async function conGoogle(prompt) {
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

  if (!respuesta.ok) {
    throw new Error(`Google ${respuesta.status}: ${(await respuesta.text()).slice(0, 200)}`);
  }

  const datos = await respuesta.json();
  const parte = datos?.candidates?.[0]?.content?.parts?.find((p) => p.inlineData?.data);
  if (!parte) throw new Error("Google no devolvió imagen.");
  return Buffer.from(parte.inlineData.data, "base64");
}

/** Devuelve el PNG como Buffer, o null si no hay proveedor configurado. */
export async function generarImagen(prompt) {
  const proveedor = proveedorDisponible();
  if (!proveedor) return null;
  const buffer = proveedor === "cloudflare" ? await conCloudflare(prompt) : await conGoogle(prompt);
  if (!buffer?.length) throw new Error("La imagen vino vacía.");
  return { buffer, proveedor };
}
