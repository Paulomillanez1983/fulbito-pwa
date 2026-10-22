/**
 * REEL A PARTIR DE LAS TRES LÁMINAS (22/10/2026).
 *
 * Las publicaciones de fotos no llevan audio: el sonido solo existe en video. Este módulo arma un
 * video vertical de 1080x1920 con las tres láminas, movimiento lento y fundido entre ellas, para que
 * la pieza pueda salir como Reel —el formato con más alcance— y no solo como carrusel.
 *
 * Cómo se compone: la lámina (4:5) va centrada y detrás se pone la misma imagen ampliada, desenfocada
 * y oscurecida, para llenar el alto sin recortar el texto.
 *
 * La música se mete dentro del archivo, no se pide a la API de Meta: las pistas con licencia de Meta
 * no se pueden adjuntar por API. Si existe `public/assets/musica/pista.mp3`, se usa; si no, el video
 * sale sin audio y se avisa.
 */
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync } from "node:fs";
import { dirname, join } from "node:path";
import sharp from "sharp";

const ANCHO = 1080;
const ALTO = 1920;
const SEGUNDOS_POR_LAMINA = 3;
const FUNDIDO = 0.6;

async function marcoVertical(rutaLamina, destino) {
  const fondo = await sharp(rutaLamina)
    .resize(ANCHO, ALTO, { fit: "cover", position: "attention" })
    .blur(28)
    .modulate({ brightness: 0.42 })
    .toBuffer();

  const frente = await sharp(rutaLamina)
    .resize(ANCHO, 1350, { fit: "cover", position: "attention" })
    .toBuffer();

  await sharp(fondo)
    .composite([{ input: frente, top: Math.round((ALTO - 1350) / 2), left: 0 }])
    .png()
    .toFile(destino);
}

export async function construirReel({ laminas, salida, musica = null }) {
  if (!Array.isArray(laminas) || laminas.length < 2) {
    throw new Error("Un reel necesita al menos dos láminas");
  }
  mkdirSync(dirname(salida), { recursive: true });

  const temporales = [];
  for (const [i, lamina] of laminas.entries()) {
    const destino = join(dirname(salida), `_marco-${i + 1}.png`);
    await marcoVertical(lamina, destino);
    temporales.push(destino);
  }

  const fps = 30;
  const cuadros = SEGUNDOS_POR_LAMINA * fps;
  const entradas = [];
  /* Una sola imagen por entrada: zoompan se encarga de generar los cuadros. Con `-loop 1` cada cuadro
     se multiplicaba por 90 y el video terminaba durando minutos. */
  for (const marco of temporales) entradas.push("-i", marco);

  /* Movimiento lento dentro de cada lámina: sin esto parece una presentación de diapositivas. */
  const filtros = temporales
    .map((_, i) => `[${i}:v]scale=${ANCHO}:${ALTO},zoompan=z='min(1+0.0009*on,1.08)':x='iw/2-(iw/zoom/2)':y='ih/2-(ih/zoom/2)':d=${cuadros}:s=${ANCHO}x${ALTO}:fps=${fps},format=yuv420p[v${i}]`)
    .join(";");

  let cadena = filtros;
  let anterior = "v0";
  for (let i = 1; i < temporales.length; i += 1) {
    const inicio = SEGUNDOS_POR_LAMINA * i - FUNDIDO * i;
    cadena += `;[${anterior}][v${i}]xfade=transition=fade:duration=${FUNDIDO}:offset=${inicio.toFixed(2)}[x${i}]`;
    anterior = `x${i}`;
  }

  const argumentos = ["-y", ...entradas, "-filter_complex", cadena, "-map", `[${anterior}]`];

  const usaMusica = Boolean(musica && existsSync(musica));
  if (usaMusica) {
    argumentos.push("-i", musica, "-map", `${temporales.length}:a`, "-c:a", "aac", "-b:a", "128k", "-shortest");
  }

  argumentos.push(
    "-c:v", "libx264", "-preset", "medium", "-crf", "20",
    "-pix_fmt", "yuv420p", "-movflags", "+faststart", salida
  );

  execFileSync("ffmpeg", argumentos, { stdio: "pipe" });
  return { salida, conMusica: usaMusica, segundos: temporales.length * SEGUNDOS_POR_LAMINA - FUNDIDO * (temporales.length - 1) };
}
