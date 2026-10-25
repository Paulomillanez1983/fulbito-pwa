#!/usr/bin/env node
/**
 * VOZ EN OFF (24/10/2026).
 *
 * Google Cloud Text-to-Speech, modelo Chirp 3 HD. Es el que mejor suena en español y el que el
 * dueño aprobó como "locutor".
 *
 * DECISIONES QUE IMPORTAN:
 *  - Idioma `es-US` (español latino neutro). No existe `es-AR` en Google; `es-ES` sería acento de
 *    España y en Córdoba se nota en la primera sílaba.
 *  - El estilo NO se pide con un prompt: Chirp 3 HD no tiene campo de instrucción. Se dirige con el
 *    guion (pausas, comas, contracciones) y con tono y velocidad. Por eso el SSML lleva prosody.
 *  - Si no hay GOOGLE_TTS_API_KEY, la función devuelve null y el motor sigue sin voz, como hasta hoy.
 */

const URL_TTS = "https://texttospeech.googleapis.com/v1/text:synthesize";

export const VOCES = {
  grave: { voz: "es-US-Chirp3-HD-Charon", tono: "-3st", velocidad: 0.98 },
  aguda: { voz: "es-US-Chirp3-HD-Puck", tono: "+2st", velocidad: 1.08 },
  femenina: { voz: "es-US-Chirp3-HD-Kore", tono: "0st", velocidad: 1.0 }
};

const escapar = (t) =>
  String(t)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");

/**
 * Devuelve un Buffer MP3 con la frase hablada, o null si no hay clave o falla.
 * Nunca lanza: la voz es un adorno, no puede tumbar la publicación.
 */
export async function hablar({ texto, estilo = "grave" }) {
  const clave = process.env.GOOGLE_TTS_API_KEY?.trim();
  if (!clave || !texto) return null;

  const ajuste = VOCES[estilo] ?? VOCES.grave;

  /* El SSML es lo que hace que suene hablado y no leído: pausas cortas en las comas y un respiro
     antes del remate. */
  const ssml = `<speak><prosody pitch="${ajuste.tono}" rate="${ajuste.velocidad}">${escapar(
    texto
  )}</prosody></speak>`;

  try {
    const r = await fetch(`${URL_TTS}?key=${encodeURIComponent(clave)}`, {
      method: "POST",
      headers: { "Content-Type": "application/json; charset=UTF-8" },
      body: JSON.stringify({
        input: { ssml },
        voice: { languageCode: "es-US", name: ajuste.voz },
        audioConfig: { audioEncoding: "MP3", sampleRateHertz: 48000 }
      }),
      signal: AbortSignal.timeout(30000)
    });

    if (!r.ok) {
      console.error(`voz ${r.status}: ${(await r.text()).slice(0, 200)}`);
      return null;
    }

    const datos = await r.json();
    if (!datos?.audioContent) {
      console.error("voz: respuesta sin audio");
      return null;
    }
    return Buffer.from(datos.audioContent, "base64");
  } catch (error) {
    console.error(`voz: ${error.message}`);
    return null;
  }
}

/* CLI de prueba: node scripts/social/voz.mjs "texto" grave salida.mp3 */
if (process.argv[1]?.endsWith("voz.mjs")) {
  const [texto, estilo, salida] = process.argv.slice(2);
  const { writeFileSync } = await import("node:fs");
  const audio = await hablar({ texto, estilo });
  if (!audio) {
    console.log("sin audio");
    process.exit(1);
  }
  writeFileSync(salida ?? "voz.mp3", audio);
  console.log(`ok ${audio.length} bytes`);
}
