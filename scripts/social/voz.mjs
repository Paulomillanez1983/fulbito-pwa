#!/usr/bin/env node
/**
 * VOZ EN OFF (24/10/2026 · actualizado 2026).
 *
 * Motor principal gratuito: Microsoft Edge TTS con voces argentinas naturales:
 *   - `es-AR-TomasNeural` (voz masculina / locución de cancha y torneos)
 *   - `es-AR-ElenaNeural` (voz femenina / categorías femeninas y comunidad)
 *
 * Fallback secundario: Google Cloud Text-to-Speech (Chirp 3 HD) si existe GOOGLE_TTS_API_KEY.
 *
 * DECISIONES QUE IMPORTAN:
 *  - Edge TTS es 100% gratuito, sin clave obligatoria y con dicción y acento argentino real.
 *  - Si no hay conectividad o falla el servicio, la función devuelve null y el motor sigue sin voz:
 *    la voz es un adorno que potencia los reels, pero jamás puede tumbar ni frenar la publicación.
 */

import { MsEdgeTTS, OUTPUT_FORMAT } from "msedge-tts";

const URL_GOOGLE_TTS = "https://texttospeech.googleapis.com/v1/text:synthesize";

export const VOCES = {
  grave: {
    edge: { voz: "es-AR-TomasNeural", rate: 0, pitch: -2 },
    google: { voz: "es-US-Chirp3-HD-Charon", tono: "-3st", velocidad: 0.98 }
  },
  aguda: {
    edge: { voz: "es-AR-TomasNeural", rate: 5, pitch: 2 },
    google: { voz: "es-US-Chirp3-HD-Puck", tono: "+2st", velocidad: 1.08 }
  },
  femenina: {
    edge: { voz: "es-AR-ElenaNeural", rate: 0, pitch: 0 },
    google: { voz: "es-US-Chirp3-HD-Kore", tono: "0st", velocidad: 1.0 }
  }
};

const escaparXml = (t) =>
  String(t)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");

/**
 * Sintetiza con Microsoft Edge TTS (voz natural argentina, gratuito).
 */
async function sintetizarEdge({ texto, ajuste }) {
  try {
    const tts = new MsEdgeTTS();
    const config = ajuste?.edge ?? VOCES.grave.edge;
    await tts.setMetadata(config.voz, OUTPUT_FORMAT.AUDIO_24KHZ_48KBITRATE_MONO_MP3);

    const { audioStream, metadataStream } = await tts.toStream(texto, {
      rate: config.rate ? `${config.rate > 0 ? "+" : ""}${config.rate}%` : "+0%",
      pitch: config.pitch ? `${config.pitch > 0 ? "+" : ""}${config.pitch}Hz` : "+0Hz"
    });

    return await new Promise((resolve) => {
      const trozos = [];
      let resuelto = false;

      const timeout = setTimeout(() => {
        finalizar(trozos.length ? Buffer.concat(trozos) : null);
      }, 15000);

      const finalizar = (res) => {
        if (!resuelto) {
          resuelto = true;
          clearTimeout(timeout);
          resolve(res);
        }
      };

      if (metadataStream) {
        metadataStream.on("error", () => {}); // Prevenir errores no capturados
      }

      audioStream.on("data", (chunk) => trozos.push(chunk));
      audioStream.on("end", () => {
        const audio = trozos.length ? Buffer.concat(trozos) : null;
        finalizar(audio && audio.length > 512 ? audio : null);
      });
      audioStream.on("error", (err) => {
        console.warn(`voz (edge): ${err?.message ?? "stream error"}`);
        finalizar(null);
      });
    });
  } catch (error) {
    console.warn(`voz (edge falló): ${error?.message ?? error}`);
    return null;
  }
}

/**
 * Sintetiza con Google Cloud TTS (fallback si está configurado).
 */
async function sintetizarGoogle({ texto, ajuste }) {
  const clave = process.env.GOOGLE_TTS_API_KEY?.trim();
  if (!clave || !texto) return null;

  const config = ajuste?.google ?? VOCES.grave.google;
  const ssml = `<speak><prosody pitch="${config.tono}" rate="${config.velocidad}">${escaparXml(
    texto
  )}</prosody></speak>`;

  try {
    const r = await fetch(`${URL_GOOGLE_TTS}?key=${encodeURIComponent(clave)}`, {
      method: "POST",
      headers: { "Content-Type": "application/json; charset=UTF-8" },
      body: JSON.stringify({
        input: { ssml },
        voice: { languageCode: "es-US", name: config.voz },
        audioConfig: { audioEncoding: "MP3", sampleRateHertz: 48000 }
      }),
      signal: AbortSignal.timeout(20000)
    });

    if (!r.ok) {
      console.warn(`voz (google ${r.status}): ${(await r.text()).slice(0, 160)}`);
      return null;
    }

    const datos = await r.json();
    if (!datos?.audioContent) return null;
    return Buffer.from(datos.audioContent, "base64");
  } catch (error) {
    console.warn(`voz (google): ${error.message}`);
    return null;
  }
}

/**
 * Devuelve un Buffer MP3 con la frase hablada, o null si falla o está desactivada.
 * Desactivada por defecto (en OFF): los videos se publican con música y diseño sonoro limpio.
 */
export async function hablar({ texto, estilo = "grave" }) {
  // Desactivada por decisión de producto / usuario
  if (process.env.HABILITAR_VOZ !== "true") return null;
  if (!texto || typeof texto !== "string" || !texto.trim()) return null;

  const ajuste = VOCES[estilo] ?? VOCES.grave;

  // 1. Intentar Edge TTS (gratuito, acento argentino es-AR-Tomas / es-AR-Elena)
  const audioEdge = await sintetizarEdge({ texto: texto.trim(), ajuste });
  if (audioEdge && audioEdge.length > 0) {
    return audioEdge;
  }

  // 2. Fallback a Google Cloud TTS si hay API Key disponible
  if (process.env.GOOGLE_TTS_API_KEY) {
    const audioGoogle = await sintetizarGoogle({ texto: texto.trim(), ajuste });
    if (audioGoogle && audioGoogle.length > 0) {
      return audioGoogle;
    }
  }

  // 3. Fallback seguro
  return null;
}

/* CLI de prueba: node scripts/social/voz.mjs "texto" grave salida.mp3 */
if (process.argv[1]?.endsWith("voz.mjs")) {
  const [texto, estilo, salida] = process.argv.slice(2);
  const { writeFileSync } = await import("node:fs");
  const audio = await hablar({ texto: texto || "El clásico del barrio se juega en Fulbito Arena.", estilo });
  if (!audio) {
    console.log("sin audio");
    process.exit(1);
  }
  writeFileSync(salida ?? "voz.mp3", audio);
  console.log(`ok ${audio.length} bytes guardados en ${salida ?? "voz.mp3"}`);
}
