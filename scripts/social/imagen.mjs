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

/* El rápido, para las láminas 2 y 3: el cupo del 9B alcanza para una imagen por día, no para tres.
   Misma directiva, distinto plano; la diferencia de calidad no se nota en una foto de detalle. */
const MODELO_RAPIDO = {
  id: "@cf/black-forest-labs/flux-1-schnell",
  nombre: "flux-1-schnell",
  /* Al revés que el 9B: este NO acepta multipart (400 "Request body is not valid json") y tampoco
     acepta width/height. Devuelve 1024x1024, así que después se encuadra a 4:5 con `encuadrar()`. */
  formato: "json"
};

const MODELO_GOOGLE = "gemini-2.5-flash-image";

function tokenCloudflare() {
  return process.env.CLOUDFLARE_AI_TOKEN || process.env.CLOUDFLARE_API_TOKEN || null;
}

/** Lee ancho y alto del archivo sin dependencias. Sirve para rechazar una imagen mal encuadrada. */
export function dimensiones(buffer) {
  if (buffer.readUInt32BE(0) === 0x89504e47) {
    return { tipo: "png", ancho: buffer.readUInt32BE(16), alto: buffer.readUInt32BE(20) };
  }
  if (buffer[0] === 0xff && buffer[1] === 0xd8) {
    let i = 2;
    while (i < buffer.length - 9) {
      if (buffer[i] !== 0xff) { i += 1; continue; }
      const marca = buffer[i + 1];
      const largo = buffer.readUInt16BE(i + 2);
      if (marca >= 0xc0 && marca <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(marca)) {
        return { tipo: "jpg", alto: buffer.readUInt16BE(i + 5), ancho: buffer.readUInt16BE(i + 7) };
      }
      i += 2 + largo;
    }
  }
  return { tipo: "desconocido", ancho: 0, alto: 0 };
}

/**
 * Recorta y escala a 4:5. El modelo rápido devuelve 1024x1024 y el carrusel necesita 1080x1350: sin
 * esto la lámina se descarta y termina en la galería. `attention` elige el recorte donde hay caras,
 * así no se corta una cabeza al pasar de cuadrado a vertical.
 */
export async function encuadrar(buffer, ancho = 1080, alto = 1350) {
  try {
    const { default: sharp } = await import("sharp");
    return await sharp(buffer)
      .resize(ancho, alto, { fit: "cover", position: "attention" })
      .jpeg({ quality: 88 })
      .toBuffer();
  } catch {
    return null;
  }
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

async function pedirCloudflare(modelo, prompt, cuenta, token, ancho, alto) {
  /* Cada modelo pide un cuerpo distinto. El 9B solo acepta multipart y respeta width/height; el
     schnell solo acepta JSON y devuelve cuadrado. */
  let cuerpo;
  let cabeceras = { Authorization: `Bearer ${token}` };
  if (modelo.formato === "json") {
    cabeceras = { ...cabeceras, "Content-Type": "application/json" };
    cuerpo = JSON.stringify({ prompt, steps: 4 });
  } else {
    const forma = new FormData();
    forma.append("prompt", prompt);
    /* Se pide el encuadre final: asi no hay recorte despues y no se corta ninguna cabeza. */
    forma.append("width", String(ancho));
    forma.append("height", String(alto));
    cuerpo = forma;
  }

  const respuesta = await fetch(`https://api.cloudflare.com/client/v4/accounts/${cuenta}/ai/run/${modelo.id}`, {
    method: "POST",
    headers: cabeceras,
    body: cuerpo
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

/**
 * Devuelve { buffer, proveedor } o null si no hay nada configurado.
 * `modelo: "rapido"` usa flux-1-schnell (cupo amplio) para las láminas secundarias.
 */
export async function generarImagen(prompt, { ancho = 1080, alto = 1350, modelo = "calidad" } = {}) {
  const cuenta = process.env.CLOUDFLARE_ACCOUNT_ID;
  const token = tokenCloudflare();

  if (cuenta && token) {
    const preferido = modelo === "rapido" ? MODELO_RAPIDO : MODELO_CLOUDFLARE;
    const alternativo = modelo === "rapido" ? MODELO_CLOUDFLARE : MODELO_RAPIDO;
    for (const cual of [preferido, alternativo]) {
      try {
        const buffer = await pedirCloudflare(cual, prompt, cuenta, token, ancho, alto);
        return { buffer, proveedor: cual.nombre };
      } catch (error) {
        /* Si uno falla (cupo diario agotado, por ejemplo), prueba el otro, después Google o la biblioteca. */
        console.error(`Imagen: ${error.message}`);
      }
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
