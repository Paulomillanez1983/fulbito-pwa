#!/usr/bin/env node
/**
 * PUBLICAR EN TIKTOK (24/10/2026).
 *
 * Sube el corte vertical propio de TikTok con la Content Posting API v2.
 *
 * REGLA DE ORO: si no hay credenciales, este script termina en 0 sin hacer nada. Así el motor puede
 * llamarlo siempre y TikTok no puede romper una publicación que ya salió bien en las otras redes.
 *
 * LO QUE HAY QUE SABER ANTES DE ESPERAR QUE SALGA PÚBLICO:
 * La API solo deja publicar como PUBLIC_TO_EVERYONE cuando la app pasó la auditoría de TikTok. Una
 * app sin auditar únicamente puede publicar en SELF_ONLY (privado, solo lo ve el dueño). Por eso el
 * nivel se controla con TIKTOK_PRIVACIDAD y por defecto queda en SELF_ONLY: es preferible un video
 * privado a un error que asuste.
 *
 * Variables:
 *   TIKTOK_CLIENT_KEY, TIKTOK_CLIENT_SECRET, TIKTOK_REFRESH_TOKEN
 *   TIKTOK_PRIVACIDAD  (SELF_ONLY por defecto | PUBLIC_TO_EVERYONE tras la auditoría)
 */

import { existsSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";

const RAIZ = join(import.meta.dirname, "..", "..");
const API = "https://open.tiktokapis.com/v2";

const clave = process.env.TIKTOK_CLIENT_KEY?.trim();
const secreto = process.env.TIKTOK_CLIENT_SECRET?.trim();
const refresco = process.env.TIKTOK_REFRESH_TOKEN?.trim();

const argumento = (nombre, porDefecto = null) => {
  const i = process.argv.indexOf(`--${nombre}`);
  return i >= 0 ? process.argv[i + 1] : porDefecto;
};

const fecha = argumento("fecha", new Date().toISOString().slice(0, 10));

/* Sin credenciales no hay nada que hacer: se sale limpio para no romper la corrida.
   El aviso NOMBRA lo que falta (26/10/2026): el mensaje viejo decía solo "sin credenciales" y así se
   perdió un día entero buscando un problema que era una sola variable sin cargar. */
const FALTAN = [
  ["TIKTOK_CLIENT_KEY", clave],
  ["TIKTOK_CLIENT_SECRET", secreto],
  ["TIKTOK_REFRESH_TOKEN", refresco]
]
  .filter(([, valor]) => !valor)
  .map(([nombre]) => nombre);

if (FALTAN.length) {
  /* `::warning::` es una anotación de GitHub: queda arriba del run, no enterrada en el log. Que
     TikTok esté apagado no puede parecer "todo bien". */
  console.log(`::warning::TikTok omitido: falta ${FALTAN.join(", ")}. No se publica nada en TikTok.`);
  process.exit(0);
}

const mirar = (ruta) => {
  const r = JSON.parse(readFileSync(join(RAIZ, "contenido", fecha, ruta), "utf8"));
  return Array.isArray(r) ? r[0] : r;
};

/* Token: TikTok puede devolver un refresh_token nuevo. Si eso pasa se avisa en el log, porque hay
   que volver a guardarlo: el viejo puede dejar de servir. */
async function obtenerToken() {
  const r = await fetch(`${API}/oauth/token/`, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      client_key: clave,
      client_secret: secreto,
      grant_type: "refresh_token",
      refresh_token: refresco
    }),
    signal: AbortSignal.timeout(30000)
  });
  const datos = await r.json();
  if (!r.ok || !datos.access_token) {
    throw new Error(`token ${r.status}: ${JSON.stringify(datos).slice(0, 300)}`);
  }
  if (datos.refresh_token && datos.refresh_token !== refresco) {
    console.warn("tiktok: AVISO, rotó el refresh token. Hay que guardar el nuevo en el secreto.");
  }
  return datos.access_token;
}

/* Busca el corte propio de TikTok; si no existe, usa el de Instagram como red de seguridad. */
function buscarVideo() {
  const pieza = mirar("tiktok.json");
  const candidatos = [pieza.video, pieza.videoTk].filter(Boolean);
  for (const c of candidatos) {
    const ruta = join(RAIZ, c);
    if (existsSync(ruta)) return { ruta, pieza };
  }
  const reels = join(RAIZ, "contenido", "reels");
  const nombre = pieza.reel;
  if (nombre && existsSync(join(reels, nombre))) return { ruta: join(reels, nombre), pieza };
  return { ruta: null, pieza };
}

const TAMANO_TROZO = 10 * 1024 * 1024; // mínimo recomendado por TikTok: 5 MB; usamos 10.

/* TikTok exige consultar la información del creador ANTES de publicar, y elegir un nivel de
   privacidad que esté entre los que devuelve esa consulta. Si se manda uno que no está permitido,
   la publicación falla. Además sirve para confirmar que el token es de la cuenta correcta. */
async function consultarCreador(token) {
  const r = await fetch(`${API}/post/publish/creator_info/query/`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json; charset=UTF-8"
    },
    body: "{}",
    signal: AbortSignal.timeout(30000)
  });
  const datos = await r.json();
  if (!r.ok || !datos?.data) {
    throw new Error(`creator_info ${r.status}: ${JSON.stringify(datos).slice(0, 250)}`);
  }
  return datos.data;
}

/* El nivel pedido se respeta solo si TikTok lo permite para esta cuenta; si no, se baja al más
   parecido. Nunca se inventa un nivel. */
function elegirPrivacidad(creador) {
  const opciones = creador.privacy_level_options ?? ["SELF_ONLY"];
  const pedido = process.env.TIKTOK_PRIVACIDAD || "SELF_ONLY";
  if (opciones.includes(pedido)) return pedido;
  if (opciones.includes("PUBLIC_TO_EVERYONE")) return "PUBLIC_TO_EVERYONE";
  return opciones[0];
}

async function subir(token, ruta, pieza) {
  const creador = await consultarCreador(token);
  console.log(
    `tiktok: cuenta @${creador.creator_username ?? "?"} · opciones ${(creador.privacy_level_options ?? []).join(",")}`
  );
  const privacidad = elegirPrivacidad(creador);
  /* Si sale en privado hay que verlo sin abrir el log (27/10/2026): un video que solo ve el dueño
     parece publicado y no lo está. La anotación lo pone en la cara de quien mira el run. */
  if (privacidad === "SELF_ONLY") {
    console.log(
      "::warning::TikTok publicó en PRIVADO (SELF_ONLY): el video solo lo ves vos. Hace falta que la app pase la auditoría de TikTok para usar PUBLIC_TO_EVERYONE."
    );
  }
  const tamano = statSync(ruta).size;
  const trozos = Math.ceil(tamano / TAMANO_TROZO);

  const titulo = String(pieza.titulo ?? "").slice(0, 2200);
  const inicio = await fetch(`${API}/post/publish/video/init/`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json; charset=UTF-8"
    },
    body: JSON.stringify({
      post_info: {
        title: titulo,
        privacy_level: privacidad,
        disable_comment: false,
        disable_duet: false,
        disable_stitch: false,
        /* PORTADA (24/10/2026). Sin este campo TikTok usa el PRIMER cuadro, que en nuestras piezas
           es el gancho casi negro: la miniatura del feed saldría negra. 2000 ms cae después del
           arranque, cuando la imagen ya está visible. */
        video_cover_timestamp_ms: 2000,
        /* Declaración obligatoria: el contenido es generado con IA. La API lo muestra como
           "Creator labeled as AI-generated". Además cumple el artículo 6.1 de los términos de Agnes. */
        is_aigc: true,
        /* Es la cuenta de Fulbito promocionando su propio producto, no una sociedad paga. */
        brand_organic_toggle: true,
        brand_content_toggle: false
      },
      source_info: {
        source: "FILE_UPLOAD",
        video_size: tamano,
        chunk_size: TAMANO_TROZO,
        total_chunk_count: trozos
      }
    }),
    signal: AbortSignal.timeout(30000)
  });

  const datos = await inicio.json();
  const publicacion = datos?.data?.publish_id;
  const url = datos?.data?.upload_url;
  if (!inicio.ok || !publicacion || !url) {
    throw new Error(`inicio ${inicio.status}: ${JSON.stringify(datos).slice(0, 400)}`);
  }

  const contenido = readFileSync(ruta);
  for (let i = 0; i < trozos; i += 1) {
    const desde = i * TAMANO_TROZO;
    const hasta = Math.min(desde + TAMANO_TROZO, tamano) - 1;
    const parte = contenido.subarray(desde, hasta + 1);
    const subida = await fetch(url, {
      method: "PUT",
      headers: {
        "Content-Type": "video/mp4",
        "Content-Length": String(parte.length),
        "Content-Range": `bytes ${desde}-${hasta}/${tamano}`
      },
      body: parte,
      signal: AbortSignal.timeout(120000)
    });
    if (!subida.ok) {
      throw new Error(`trozo ${i} ${subida.status}: ${(await subida.text()).slice(0, 200)}`);
    }
  }

  return publicacion;
}

async function esperar(token, publicacion) {
  for (let intento = 0; intento < 20; intento += 1) {
    await new Promise((listo) => setTimeout(listo, 6000));
    const r = await fetch(`${API}/post/publish/status/fetch/`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${token}`,
        "Content-Type": "application/json; charset=UTF-8"
      },
      body: JSON.stringify({ publish_id: publicacion }),
      signal: AbortSignal.timeout(30000)
    });
    const datos = await r.json();
    const estado = datos?.data?.status;
    if (estado === "PUBLISH_COMPLETE") return datos.data;
    if (estado === "FAILED") throw new Error(`publicación falló: ${JSON.stringify(datos.data).slice(0, 300)}`);
  }
  throw new Error("se agotó la espera sin confirmación de TikTok");
}

try {
  const { ruta, pieza } = buscarVideo();
  if (!ruta) {
    console.log(`tiktok: no hay video para ${fecha}, se omite.`);
    process.exit(0);
  }
  const token = await obtenerToken();
  const publicacion = await subir(token, ruta, pieza);
  const final = await esperar(token, publicacion);
  console.log(`tiktok OK · ${publicacion} · ${JSON.stringify(final).slice(0, 200)}`);
} catch (error) {
  /* Nunca se propaga: TikTok no puede tumbar una corrida donde las otras redes ya publicaron. */
  console.error(`tiktok: ${error.message}`);
  process.exit(0);
}
