#!/usr/bin/env node
/**
 * PUBLICACIÓN AUTOMÁTICA POR API (21/10/2026)
 *
 *   node scripts/social/publicar-api.mjs --doctor
 *   node scripts/social/publicar-api.mjs --fecha 2026-10-22 --dry-run
 *   node scripts/social/publicar-api.mjs --fecha 2026-10-22
 *   node scripts/social/publicar-api.mjs --fecha 2026-10-22 --url https://fulbitoarena.com.ar/social/x.png
 *
 * POR QUÉ EXISTE
 *
 * Publicar con el navegador funciona, pero es frágil: si Meta cambia una pantalla, se rompe, y
 * automatizar subidas va contra sus términos. Este es el camino oficial.
 *
 * CÓMO FUNCIONA
 *
 * 1. Instagram no acepta archivos: acepta una URL pública. Si hay clave de servicio de Supabase, la
 *    imagen se sube al bucket `social`. Si no, se copia a `public/social/` y se usa la dirección del
 *    propio sitio (requiere deploy previo).
 * 2. Instagram: se crea un contenedor (`/media`) y se publica (`/media_publish`).
 * 3. Facebook: se publica en la página con `/{page-id}/photos`.
 * 4. En las dos redes, el enlace va en el PRIMER COMENTARIO, no en el texto. Facebook baja el alcance
 *    de las publicaciones que llevan una dirección en el cuerpo; el comentario no paga ese precio.
 *    Fijar el comentario no lo permite la API: queda anotado en el log para hacerlo a mano.
 *
 * `--dry-run` crea el contenedor y NO publica: valida token e imagen sin dejar un post a medias.
 */

import { copyFileSync, existsSync, mkdirSync, readFileSync, readdirSync, statSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { comentarioDePublicacion, separarEnlace } from "./enlace.mjs";
import { resolver } from "./slug.mjs";

const aqui = dirname(fileURLToPath(import.meta.url));
const raiz = resolve(aqui, "../..");
const carpeta = join(raiz, "contenido");
const version = process.env.GRAPH_VERSION ?? "v26.0";
const graph = `https://graph.facebook.com/${version}`;
const bucket = process.env.SOCIAL_BUCKET ?? "social";

const args = process.argv.slice(2);
const tiene = (bandera) => args.includes(`--${bandera}`);
const valor = (clave, porDefecto = null) => {
  const i = args.indexOf(`--${clave}`);
  return i >= 0 && args[i + 1] ? args[i + 1] : porDefecto;
};

/* REINTENTO POR RED (27/10/2026).
 *
 * PROBLEMA. Este script publicaba todo de una vez: si Instagram salía y Facebook fallaba, la hora
 * siguiente no se hacía nada (el día figuraba como publicado) y Facebook no se reintentaba nunca.
 * Si en cambio se volvía a correr entero, Instagram publicaba dos veces.
 *
 * SOLUCIÓN. `--saltar ig,reel_ig` publica SOLO lo que falta. El orquestador lee `publicado.json`,
 * ve qué redes ya salieron y le pasa esa lista. Cada red se puede reintentar sola, sin tocar las
 * demás, y sin riesgo de duplicar.
 *
 * Nombres: `ig` (carrusel/foto de Instagram), `fb` (foto de Facebook), `reel_ig`, `reel_fb`.
 *
 * `--simular` imprime qué publicaría y qué saltearía, y sale sin tocar ninguna API. Sirve para
 * verificar el reparto de un día sin publicar nada.
 */
const SALTAR = new Set(
  String(valor("saltar", "") ?? "")
    .split(",")
    .map((red) => red.trim())
    .filter(Boolean)
);
const saltear = (red) => SALTAR.has(red);
const simulacro = tiene("simular");

const REQUERIDAS = [
  ["IG_USER_ID", "ID de la cuenta profesional de Instagram"],
  ["IG_ACCESS_TOKEN", "token con instagram_content_publish"],
  ["FB_PAGE_ID", "ID de la página de Facebook"],
  ["FB_PAGE_TOKEN", "token con pages_manage_posts"]
];

const OPCIONALES = [
  ["NEXT_PUBLIC_SUPABASE_URL", "para subir la imagen a Storage"],
  ["SUPABASE_SERVICE_ROLE_KEY", "clave de servicio para Storage"]
];

function leerEnvLocal() {
  const ruta = join(raiz, ".env.local");
  if (!existsSync(ruta)) return {};
  const pares = {};
  /* Un BOM al inicio (Windows) rompe el header HTTP con un error críptico de ByteString. */
  const contenido = readFileSync(ruta, "utf8").replace(/^\uFEFF/, "");
  for (const linea of contenido.split(/\r?\n/)) {
    const m = linea.replace(/^\uFEFF/, "").match(/^([A-Z0-9_]+)\s*=\s*(.*)$/);
    if (m) pares[m[1]] = m[2].replace(/^["']|["']$/g, "").replace(/^\uFEFF/, "").trim();
  }
  return pares;
}

/* Los secretos pueden venir con BOM invisible (Windows y algunas CLI lo agregan). Node lo
   rechaza en un header con un error que no dice nada útil, así que se limpia todo de entrada. */
const env = { ...leerEnvLocal(), ...process.env };
for (const clave of Object.keys(env)) {
  if (typeof env[clave] === "string") env[clave] = env[clave].replace(/^\uFEFF/, "").trim();
}
const faltantes = REQUERIDAS.filter(([clave]) => !env[clave]);

if (tiene("doctor")) {
  console.log("\nDiagnóstico de publicación automática\n");
  for (const [clave, descripcion] of [...REQUERIDAS, ...OPCIONALES]) {
    console.log(`  ${env[clave] ? "OK     " : "FALTA  "} ${clave.padEnd(28)} ${descripcion}`);
  }

  if (!faltantes.length) {
    try {
      const ig = await fetch(
        `${graph}/${env.IG_USER_ID}?fields=username,followers_count&access_token=${env.IG_ACCESS_TOKEN}`
      );
      const datos = await ig.json();
      console.log(
        datos.username
          ? `\n  Instagram: @${datos.username} · ${datos.followers_count ?? "?"} seguidores`
          : `\n  Instagram respondió: ${JSON.stringify(datos).slice(0, 160)}`
      );
      const pagina = await fetch(`${graph}/${env.FB_PAGE_ID}?fields=name&access_token=${env.FB_PAGE_TOKEN}`);
      const datosPagina = await pagina.json();
      console.log(`  Página:    ${datosPagina.name ?? JSON.stringify(datosPagina).slice(0, 160)}`);
    } catch (error) {
      console.log(`\n  La validación falló: ${error.message}`);
    }
  } else {
    console.log(`\n  Faltan ${faltantes.length} imprescindibles.`);
  }
  process.exit(0);
}

/* Un simulacro no habla con nadie: puede correr sin tokens. */
if (faltantes.length && !simulacro) {
  console.error(`Faltan credenciales: ${faltantes.map(([c]) => c).join(", ")}`);
  process.exit(1);
}

const hoy = new Date();
const fecha =
  valor("fecha") ??
  `${hoy.getFullYear()}-${String(hoy.getMonth() + 1).padStart(2, "0")}-${String(hoy.getDate()).padStart(2, "0")}`;

const calendario = JSON.parse(readFileSync(join(carpeta, "calendario.json"), "utf8"));
const pieza = calendario.dias?.[fecha]?.[0];
if (!pieza) {
  console.error(`No hay pieza programada para ${fecha}.`);
  process.exit(1);
}

/* Nombre nuevo (con identidad) o el viejo si el archivo ya estaba en disco (27/10/2026). */
const nombreArchivo = resolver({ ...pieza, fecha }, (n) => existsSync(join(carpeta, "publicar", n)), ".png");
const publicado = join(carpeta, "publicar", nombreArchivo);
const original = join(raiz, pieza.archivo.replace(/\.svg$/, ".png"));
const archivo = existsSync(publicado) ? publicado : original;

if (!existsSync(archivo)) {
  console.error(`Falta el PNG (${archivo}). Corré publicar.mjs primero.`);
  process.exit(1);
}

/* LA PIEZA NO SALE SIN VIDEO (26/10/2026).
 *
 * Regla del dueño, textual: "todos los días se tienen que publicar reels, shorts y videos en cada una
 * de las respectivas redes". No es una preferencia de variedad: es obligación diaria, y ninguna pieza
 * puede salir sin video.
 *
 * Hasta hoy este archivo elegía no publicar el reel cuando el mp4 no estaba: avisaba por consola
 * -"Sin reel para esta pieza: las fotos se publicaron igual."- publicaba solo las fotos y terminaba en
 * verde. Así el 26/10 el día quedó "publicado" sin un solo video en Instagram, Facebook ni YouTube, y
 * la corrida de GitHub Actions dio Success. El aviso estaba en un log que nadie lee.
 *
 * El control va ACÁ, antes de publicar la primera foto, no después: si el video falta, la corrida
 * termina en rojo y no se publica nada, así el reintento de más tarde no puede duplicar lo que ya
 * salió (publicado.json no se escribe cuando esto corta).
 */
const baseReel = nombreArchivo.replace(/\.png$/, "");
const rutaReelReal = join(raiz, "contenido", "reels", `reel-${baseReel}.mp4`);
if (!existsSync(rutaReelReal)) {
  /* SI EL VIDEO EXISTE CON OTRO NOMBRE, DECIRLO (27/10/2026).
     Pasó en la prueba completa: la portada salió `…-56fc.png` y el video `…-11ac.mp4`, porque el
     generador y el rasterizador calculaban el nombre en momentos distintos del pipeline. El control
     cortaba —rojo y a la vista, no en silencio— pero el mensaje hablaba de un archivo ausente y no
     decía que el video estaba ahí al lado con otro sufijo: se perdía el día sin entender por qué. */
  const carpetaReels = join(raiz, "contenido", "reels");
  const prefijo = `reel-${pieza.fecha}-${pieza.pilar}-${pieza.angulo}`;
  const hermanos = existsSync(carpetaReels)
    ? readdirSync(carpetaReels).filter((nombre) => nombre.startsWith(prefijo) && nombre.endsWith(".mp4"))
    : [];

  console.error(`::error::Falta el video de la pieza: contenido/reels/reel-${baseReel}.mp4`);
  if (hermanos.length) {
    console.error(
      `Hay ${hermanos.length} video(s) de esta pieza con OTRO sufijo: ${hermanos.join(", ")}. ` +
        "El nombre de la portada y el del reel no coinciden: revisar `slug.mjs` antes de volver a correr."
    );
  } else {
    console.error(
      "La pieza NO se publica: sin reel no hay video en Instagram, Facebook ni historia. " +
        "Revisar el render (generar.mjs / reel.mjs) y volver a correr el día."
    );
  }
  process.exit(1);
}

/* PORTADA PROPIA DE FACEBOOK (25/10/2026).
   Facebook publica una sola imagen. Hasta hoy esa imagen era la primera lámina de Instagram, así que
   el que seguía las dos cuentas veía la misma foto dos veces. `publicar.mjs` deja una segunda portada
   con la foto que el reparto le asignó a Facebook; si no existe —piezas anteriores a este cambio—,
   Facebook usa la de siempre. */
const nombreFb = nombreArchivo.replace(/\.png$/, "-fb.png");
const archivoFb = [join(carpeta, "publicar", nombreFb), join(dirname(archivo), nombreFb)].find((ruta) => existsSync(ruta)) ?? null;

/* SIMULACRO: se corta ANTES de subir nada a ningún lado. Todo lo que sigue —subir la imagen al
   bucket, crear contenedores en Meta— es llamada real; por eso el corte va acá y no más abajo. */
if (simulacro) {
  const rutaReelFbSimulada = join(raiz, "contenido", "reels", `reel-fb-${nombreArchivo.replace(/\.png$/, "")}.mp4`);
  const haria = ["ig", "fb", "reel_ig", "reel_fb"].filter((red) => !saltear(red));
  console.log(`SIMULACRO · ${fecha} · ${pieza.pilar}|${pieza.angulo}`);
  console.log(`  portada Instagram: ${archivo}`);
  console.log(`  portada Facebook : ${archivoFb ?? "(no hay propia, usa la de Instagram)"}`);
  console.log(`  reel             : ${rutaReelReal}`);
  console.log(`  reel de Facebook : ${existsSync(rutaReelFbSimulada) ? rutaReelFbSimulada : "(no hay propio, usa el de Instagram)"}`);
  console.log(`  publicaría        : ${haria.length ? haria.join(", ") : "NADA (todo salteado)"}`);
  console.log(`  saltearía         : ${SALTAR.size ? [...SALTAR].join(", ") : "(nada)"}`);
  process.exit(0);
}


/**
 * Meta procesa el contenido en sus servidores: publicar apenas se crea el contenedor da
 * "Media ID is not available". Esto espera a que el contenedor esté listo, hasta dos minutos.
 */
async function esperarContenedor(id, token, intentos = 12) {
  for (let intento = 1; intento <= intentos; intento += 1) {
    const consulta = await (await fetch(`${graph}/${id}?fields=status_code&access_token=${token}`)).json();
    const estado = consulta.status_code ?? "ERROR";
    if (estado === "FINISHED") return true;
    if (estado === "ERROR") return false;
    await new Promise((listo) => setTimeout(listo, 10000));
  }
  return false;
}
/* ---- 1. Imágenes: una o varias ---- */
/* La pieza puede traer hasta tres imágenes. Las dos extra son foto limpia, sin texto, para que la
   publicación se deslice en Facebook e Instagram. Si falta alguna, se publica con las que haya. */
const archivos = [
  archivo,
  ...[2, 3, 4]
    .map((n) => join(dirname(archivo), `${nombreArchivo.replace(/\.png$/, "")}-${n}.png`))
    .filter((ruta) => existsSync(ruta))
];

const urls = [];
let urlPublica = valor("url");
/* La que usa Facebook: su propia portada si existe, si no la de siempre. */
let urlFacebook = null;

if (urlPublica) {
  urls.push(urlPublica);
} else {
  const puedeStorage = Boolean(env.SUPABASE_SERVICE_ROLE_KEY && env.NEXT_PUBLIC_SUPABASE_URL);

  if (!puedeStorage) {
    const destino = join(raiz, "public", "social");
    mkdirSync(destino, { recursive: true });
    for (const [i, ruta] of archivos.entries()) {
      const nombreDestino = i === 0 ? nombreArchivo : `${nombreArchivo.replace(/\.png$/, "")}-${i + 1}.png`;
      copyFileSync(ruta, join(destino, nombreDestino));
      console.error(`Imagen copiada a public/social/${nombreDestino}`);
    }
    if (archivoFb) {
      copyFileSync(archivoFb, join(destino, nombreFb));
      console.error(`Portada de Facebook copiada a public/social/${nombreFb}`);
    }
    console.error(`Hace falta deploy y después correr con --url https://fulbitoarena.com.ar/social/${nombreArchivo}`);
    process.exit(2);
  }

  for (const [i, ruta] of archivos.entries()) {
    const nombreEnBucket = i === 0 ? nombreArchivo : `${nombreArchivo.replace(/\.png$/, "")}-${i + 1}.png`;
    const subida = await fetch(`${env.NEXT_PUBLIC_SUPABASE_URL}/storage/v1/object/${bucket}/posts/${nombreEnBucket}`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${env.SUPABASE_SERVICE_ROLE_KEY}`,
        "Content-Type": "image/png",
        "x-upsert": "true"
      },
      body: readFileSync(ruta)
    });
    if (!subida.ok) {
      console.error(`No se pudo subir a Storage: ${subida.status} ${await subida.text()}`);
      process.exit(1);
    }
    urls.push(`${env.NEXT_PUBLIC_SUPABASE_URL}/storage/v1/object/public/${bucket}/posts/${nombreEnBucket}`);
    console.log(`Imagen ${i + 1}/${archivos.length} en Storage (${Math.round(statSync(ruta).size / 1024)} KB)`);
  }
  urlPublica = urls[0];

  /* La portada de Facebook viaja aparte: no entra en el carrusel de Instagram porque la portada del
     feed tiene que ser otra foto. Si la subida falla, Facebook cae a la imagen de siempre en vez de
     quedarse sin publicación. */
  if (archivoFb) {
    /* Esta subida es una mejora, no un requisito: si falla, Facebook publica con la imagen de siempre
       en lugar de que la corrida entera se caiga antes de llegar a Instagram. */
    try {
      const subidaFb = await fetch(`${env.NEXT_PUBLIC_SUPABASE_URL}/storage/v1/object/${bucket}/posts/${nombreFb}`, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${env.SUPABASE_SERVICE_ROLE_KEY}`,
          "Content-Type": "image/png",
          "x-upsert": "true"
        },
        body: readFileSync(archivoFb)
      });
      if (subidaFb.ok) {
        urlFacebook = `${env.NEXT_PUBLIC_SUPABASE_URL}/storage/v1/object/public/${bucket}/posts/${nombreFb}`;
        console.log(`Portada de Facebook en Storage (${Math.round(statSync(archivoFb).size / 1024)} KB)`);
      } else {
        console.error(`No se pudo subir la portada de Facebook (${subidaFb.status}). Facebook usa la de Instagram.`);
      }
    } catch (error) {
      console.error(`Portada de Facebook: ${String(error.message).slice(0, 140)}. Facebook usa la de Instagram.`);
    }
  }
}
if (!urlFacebook) urlFacebook = urlPublica;
/* ---- 1.b El texto y el enlace, separados ---- */
/* El enlace NO va en el cuerpo: va en el primer comentario. Si la pieza ya venía con la dirección
   adentro (calendario generado antes del 22/10/2026), se limpia acá. */
const { cuerpo: texto, enlace } = separarEnlace(pieza.pie, pieza.enlace);
/* Instagram no permite tocar un enlace en el comentario: ahi el texto manda a la biografia, que es
   donde el perfil tiene la direccion. Facebook sigue con el enlace en el primer comentario. */
/* Se reemplaza la frase entera, no el sustantivo suelto: cambiar solo "primer comentario" por "la
   biografía" dejaba "el enlace está en el la biografía". */
const textoIg = texto
  .replace(/El enlace está en el primer comentario\./gi, "El enlace está en la biografía.")
  .replace(/el enlace está en el primer comentario/gi, "el enlace está en la biografía")
  .replace(/primer comentario/gi, "la biografía");

const comentario =
  pieza.comentario && enlace && pieza.comentario.includes(enlace)
    ? pieza.comentario
    : enlace
      ? comentarioDePublicacion(pieza, enlace)
      : null;

/**
 * Publica el primer comentario, firmado por la página.
 *
 * Fijarlo no se puede por API: Meta no expone esa acción para comentarios. Se deja anotado en el log
 * para que se fije a mano, que es un toque en la app. El comentario igual queda primero por ser el
 * único y por ser de la página.
 */
async function comentar(ruta, mensaje, token, donde, intentos = 3) {
  /* Instagram tarda unos segundos en aceptar comentarios sobre algo recién publicado: en la prueba del
     22/10 devolvió "Unknown path components" y, dos minutos después, el mismo pedido entró. Por eso se
     reintenta con espera creciente en vez de dar el comentario por perdido. */
  for (let intento = 1; intento <= intentos; intento += 1) {
    try {
      const respuesta = await fetch(`${graph}/${ruta}`, {
        method: "POST",
        body: new URLSearchParams({ message: mensaje, access_token: token })
      });
      const datos = await respuesta.json();
      if (datos.id) {
        console.log(`Primer comentario en ${donde}: ${datos.id}`);
        return datos.id;
      }
      const detalle = JSON.stringify(datos).slice(0, 240);
      if (intento === intentos) {
        console.error(`El comentario en ${donde} falló: ${detalle}`);
        return null;
      }
      const espera = intento * 20;
      console.log(`Comentario en ${donde} rechazado (intento ${intento}). Reintento en ${espera}s.`);
      await new Promise((listo) => setTimeout(listo, espera * 1000));
    } catch (error) {
      if (intento === intentos) {
        console.error(`El comentario en ${donde} falló: ${error.message}`);
        return null;
      }
      await new Promise((listo) => setTimeout(listo, intento * 20000));
    }
  }
  return null;
}

/* ---- 2. Instagram ---- */
/* Con más de una imagen se arma un carrusel: primero un contenedor por foto, después el contenedor
   que las agrupa. Si algún slide falla, se publica sola la primera imagen. */
let idContenedor = null;

if (saltear("ig")) {
  console.log("SKIP ig: ya publicado en esta fecha");
} else {
/* El cuerpo de abajo no se reindentó a propósito: el diff queda en cuatro líneas en vez de ciento
   veinte, y así se puede revisar de verdad. La llave que lo cierra está antes de "3. Facebook". */
if (urls.length > 1) {

  const hijos = [];
  for (const [i, url] of urls.entries()) {
    const respuesta = await fetch(`${graph}/${env.IG_USER_ID}/media`, {
      method: "POST",
      body: new URLSearchParams({
        image_url: url,
        is_carousel_item: "true",
        access_token: env.IG_ACCESS_TOKEN
      })
    });
    const datos = await respuesta.json();
    if (datos.id) hijos.push(datos.id);
    else console.error(`Slide ${i + 1} rechazado: ${JSON.stringify(datos).slice(0, 200)}`);
  }

  if (hijos.length >= 2) {
    const carrusel = await fetch(`${graph}/${env.IG_USER_ID}/media`, {
      method: "POST",
      body: new URLSearchParams({
        media_type: "CAROUSEL",
        children: hijos.join(","),
        caption: textoIg,
        ...(pieza.imagenIa ? { is_ai_generated: "true" } : {}),
        access_token: env.IG_ACCESS_TOKEN
      })
    });
    const datosCarrusel = await carrusel.json();
    if (datosCarrusel.id) {
      idContenedor = datosCarrusel.id;
      console.log(`Carrusel creado con ${hijos.length} imágenes: ${idContenedor}`);
    } else {
      console.error(`El carrusel fue rechazado: ${JSON.stringify(datosCarrusel).slice(0, 240)}`);
    }
  } else {
    console.error("No se pudieron preparar dos slides: se publica una sola imagen.");
  }
}

/* La historia vertical no va al feed: Instagram la recorta a 4:5. Se publica como STORIES, que es
   donde el 9:16 se ve completo. No lleva pie ni comentario: la historia no los muestra. */
const esHistoria = pieza.formatoPublicacion === "historia";

if (!idContenedor) {
  const contenedor = await fetch(`${graph}/${env.IG_USER_ID}/media`, {
    method: "POST",
    body: new URLSearchParams(
      esHistoria
        ? { image_url: urlPublica, media_type: "STORIES", access_token: env.IG_ACCESS_TOKEN }
        : {
            image_url: urlPublica,
            caption: textoIg,
            ...(pieza.imagenIa ? { is_ai_generated: "true" } : {}),
            access_token: env.IG_ACCESS_TOKEN
          }
    )
  });
  const datosContenedor = await contenedor.json();
  if (!datosContenedor.id) {
    console.error(`Instagram rechazó el contenedor: ${JSON.stringify(datosContenedor)}`);
    process.exit(1);
  }
  idContenedor = datosContenedor.id;
  console.log(`Contenedor creado: ${idContenedor}`);
}

if (tiene("dry-run")) {
  console.log("Modo prueba: no se publica nada. El contenedor expira solo en 24 horas.");
  process.exit(0);
}

/* Meta tarda en procesar hasta una imagen: sin esta espera, media_publish devuelve
   "Media ID is not available". */
await esperarContenedor(idContenedor, env.IG_ACCESS_TOKEN);

const publicacion = await fetch(`${graph}/${env.IG_USER_ID}/media_publish`, {
  method: "POST",
  body: new URLSearchParams({ creation_id: idContenedor, access_token: env.IG_ACCESS_TOKEN })
});
const datosPublicacion = await publicacion.json();
console.log(
  datosPublicacion.id
    ? `Instagram publicado: ${datosPublicacion.id}`
    : `Instagram falló: ${JSON.stringify(datosPublicacion)}`
);

/* Campo nuevo de la API (28/09/2026): avisa cuando el texto no quedó pegado o una etiqueta falló.
   Antes se publicaba igual y el problema se veía recién mirando la cuenta. */
if (datosPublicacion.config_issue) {
  console.error(`Instagram avisó un problema de configuración: ${datosPublicacion.config_issue}`);
}

/* COMENTARIO EN INSTAGRAM (23/10/2026).
   Antes no se comentaba nada: se asumía que el enlace no es presionable y confunde. Pero sin el
   enlace en el primer comentario, el que quiere entrar tiene que ir a la biografía. Se comenta
   igual que en Facebook, con el texto del comentario ya preparado. */
/* Una historia no admite comentarios: la API devuelve "(#10) Comments cannot be made on story media". */
if (datosPublicacion.id && comentario && !esHistoria) {
  let publicado = null;
  for (let intento = 1; intento <= 3; intento += 1) {
    const r = await fetch(`${graph}/${datosPublicacion.id}/comments`, {
      method: "POST",
      body: new URLSearchParams({ message: comentario, access_token: env.IG_ACCESS_TOKEN })
    })
      .then((x) => x.json())
      .catch(() => ({}));
    if (r.id) {
      publicado = r.id;
      break;
    }
    if (intento === 3) console.error(`Comentario de Instagram falló: ${JSON.stringify(r).slice(0, 200)}`);
    else await new Promise((listo) => setTimeout(listo, 5000 * intento));
  }
  console.log(publicado ? `Comentario de Instagram: ${publicado}` : "Instagram: sin comentario.");
}
} /* fin del bloque que se saltea con --saltar ig */

/* ---- 3. Facebook ---- */
/* El texto de la foto va en `caption` desde v26.0: `message` quedó marcado como deprecado en la
   referencia de /photos. Se manda `caption` y, si la API lo rechaza, se reintenta con `message` para
   no quedarse sin texto por un cambio de nombre de parámetro. */
async function publicarFoto(parametro) {
  const respuesta = await fetch(`${graph}/${env.FB_PAGE_ID}/photos`, {
    method: "POST",
    body: new URLSearchParams({
      /* La portada propia de Facebook, no la primera lámina de Instagram (25/10/2026). */
      url: urlFacebook,
      [parametro]: texto,
      access_token: env.FB_PAGE_TOKEN
    })
  });
  return { respuesta, datos: await respuesta.json() };
}

/* Varias fotos: se suben primero sin publicar y después se arma una sola publicación con todas.
   Así el lector desliza, igual que en Instagram. Si algo falla, cae a la foto única. */
let datosPagina = null;

/* En Facebook, tres fotos no se muestran como carrusel: se arman como collage en dos columnas y cada
   foto se recorta al centro. Con laminas de texto eso corta la frase ("ega igual?"), como se vio en
   el celular el 22/10. Por eso en Facebook va UNA sola imagen; el carrusel es de Instagram.
   Si algun dia se quiere volver al collage, se activa con FB_MULTIFOTO=1. */
if (saltear("fb")) {
  console.log("SKIP fb: ya publicado en esta fecha");
} else {
if (urls.length > 1 && process.env.FB_MULTIFOTO === "1") {
  const fotos = [];
  for (const [i, url] of urls.entries()) {
    const subida = await fetch(`${graph}/${env.FB_PAGE_ID}/photos`, {
      method: "POST",
      body: new URLSearchParams({
        url,
        published: "false",
        access_token: env.FB_PAGE_TOKEN
      })
    });
    const datos = await subida.json();
    if (datos.id) fotos.push(datos.id);
    else console.error(`Foto ${i + 1} rechazada: ${JSON.stringify(datos).slice(0, 200)}`);
  }

  if (fotos.length >= 2) {
    const cuerpo = new URLSearchParams({ message: texto, access_token: env.FB_PAGE_TOKEN });
    fotos.forEach((id, i) => cuerpo.append(`attached_media[${i}]`, JSON.stringify({ media_fbid: id })));
    const publicacionMultiple = await fetch(`${graph}/${env.FB_PAGE_ID}/feed`, { method: "POST", body: cuerpo });
    const datosMultiple = await publicacionMultiple.json();
    if (datosMultiple.id) {
      datosPagina = { id: datosMultiple.id };
      console.log(`Facebook publicó ${fotos.length} fotos en una sola publicación.`);
    } else {
      console.error(`La publicación con varias fotos falló: ${JSON.stringify(datosMultiple).slice(0, 240)}`);
    }
  }
}

if (!datosPagina?.id) {
  const primera = await publicarFoto("caption");
  datosPagina = primera.datos;
  if (!datosPagina.id && !/caption/i.test(JSON.stringify(datosPagina))) {
    console.error(`Facebook rechazó la foto: ${JSON.stringify(datosPagina).slice(0, 240)}`);
  }
  if (!datosPagina.id) {
    const reintento = await publicarFoto("message");
    datosPagina = reintento.datos;
  }
}
console.log(
  datosPagina.id ? `Facebook publicado: ${datosPagina.id}` : `Facebook falló: ${JSON.stringify(datosPagina)}`
);
} /* fin del bloque que se saltea con --saltar fb */
/* ---- 3.b Reel e historia (Instagram) ---- */
/* El reel lo arma `generar.mjs` con las láminas de la pieza y una pista distinta cada vez. Acá se
   publica como Reel y se reusa el mismo video para la historia: las dos son verticales 1080x1920.
   Va en try/catch: si Meta tarda o rechaza el video, las fotos ya quedaron publicadas. */
/* `rutaReelReal` y `baseReel` se resolvieron arriba, junto con la obligación de video. */
/* Facebook lleva su propio corte: otro modelo, otro ritmo. Si no existe, cae al de Instagram. */
const rutaReelFb = existsSync(join(raiz, "contenido", "reels", `reel-fb-${baseReel}.mp4`))
  ? join(raiz, "contenido", "reels", `reel-fb-${baseReel}.mp4`)
  : rutaReelReal;

if (saltear("reel_ig")) {
  console.log("SKIP reel_ig: ya publicado en esta fecha");
} else if (env.IG_USER_ID && existsSync(rutaReelReal)) {
  try {
    const nombreVideo = `reel-${baseReel}.mp4`;
    const subidaVideo = await fetch(`${env.NEXT_PUBLIC_SUPABASE_URL}/storage/v1/object/${bucket}/posts/${nombreVideo}`, {
      method: "POST",
      headers: {
        apikey: env.SUPABASE_SERVICE_ROLE_KEY,
        Authorization: `Bearer ${env.SUPABASE_SERVICE_ROLE_KEY}`,
        "Content-Type": "video/mp4",
        "x-upsert": "true"
      },
      body: readFileSync(rutaReelReal)
    });
    if (!subidaVideo.ok) throw new Error(`Storage rechazó el video: ${subidaVideo.status}`);

    const urlVideo = `${env.NEXT_PUBLIC_SUPABASE_URL}/storage/v1/object/public/${bucket}/posts/${nombreVideo}`;

    /* Reel y después historia, cada uno con su contenedor y su espera de procesamiento. */
    for (const tipo of ["REELS", "STORIES"]) {
      const cuerpo = new URLSearchParams({
        media_type: tipo,
        video_url: urlVideo,
        access_token: env.IG_ACCESS_TOKEN
      });
      if (tipo === "REELS") {
        cuerpo.set("caption", textoIg);
        cuerpo.set("share_to_feed", "true");
        cuerpo.set("thumb_offset", "1000");
        /* Reel de prueba: Meta lo muestra primero a gente que no nos sigue y lo gradúa solo si rinde.
           Es la única forma que da la API de salir de la propia audiencia. */
        cuerpo.set("trial_params", JSON.stringify({ graduation_strategy: "SS_PERFORMANCE" }));
        if (pieza.imagenIa) cuerpo.set("is_ai_generated", "true");
      }

      let contenedor = await (await fetch(`${graph}/${env.IG_USER_ID}/media`, { method: "POST", body: cuerpo })).json();

      /* Si Meta rechaza el reel de prueba, se publica el reel normal: nunca perder la pieza. */
      if (!contenedor.id && cuerpo.has("trial_params")) {
        console.error(`Reel de prueba rechazado (${JSON.stringify(contenedor).slice(0, 160)}); se publica normal.`);
        cuerpo.delete("trial_params");
        contenedor = await (await fetch(`${graph}/${env.IG_USER_ID}/media`, { method: "POST", body: cuerpo })).json();
      }
      if (!contenedor.id) {
        console.error(`${tipo}: no se creó el contenedor (${JSON.stringify(contenedor).slice(0, 200)})`);
        continue;
      }

      let estado = "IN_PROGRESS";
      for (let intento = 0; intento < 20 && estado === "IN_PROGRESS"; intento += 1) {
        await new Promise((listo) => setTimeout(listo, 15000));
        const consulta = await (await fetch(`${graph}/${contenedor.id}?fields=status_code,status&access_token=${env.IG_ACCESS_TOKEN}`)).json();
        estado = consulta.status_code ?? "ERROR";
        if (estado === "ERROR") console.error(`${tipo}: Meta rechazó el video (${consulta.status ?? "sin detalle"})`);
      }
      if (estado !== "FINISHED") {
        console.error(`${tipo}: quedó en ${estado}, no se publica`);
        continue;
      }

      const publicado = await (await fetch(`${graph}/${env.IG_USER_ID}/media_publish`, {
        method: "POST",
        body: new URLSearchParams({ creation_id: contenedor.id, access_token: env.IG_ACCESS_TOKEN })
      })).json();
      console.log(publicado.id ? `${tipo} publicado: ${publicado.id}` : `${tipo} falló: ${JSON.stringify(publicado).slice(0, 200)}`);
    }
  } catch (error) {
    console.error(`Reel/historia: ${String(error.message).slice(0, 200)}`);
  }
}
/* Ya no existe el camino "sin reel": si el archivo faltara, el control de arriba corta la corrida
   antes de publicar la primera foto. Este console.log -"las fotos se publicaron igual"- era el que
   dejaba pasar el día sin video y con la corrida en verde. */
/* ---- 3.c El mismo reel, ahora en Facebook ---- */
/* Facebook usa otra carga: se abre una sesión, se suben los bytes y recién ahí se publica. El enlace
   va en la descripción porque en un Reel de Facebook sí se puede tocar. */
if (saltear("reel_fb")) {
  console.log("SKIP reel_fb: ya publicado en esta fecha");
} else if (env.FB_PAGE_ID && existsSync(rutaReelFb)) {
  try {
    const video = readFileSync(rutaReelFb);
    const inicio = await (await fetch(
      `${graph}/${env.FB_PAGE_ID}/video_reels?upload_phase=start&access_token=${env.FB_PAGE_TOKEN}`,
      { method: "POST" }
    )).json();

    if (!inicio.video_id || !inicio.upload_url) {
      console.error(`Reel de Facebook: no abrió la carga (${JSON.stringify(inicio).slice(0, 180)})`);
    } else {
      const subida = await fetch(inicio.upload_url, {
        method: "POST",
        headers: {
          Authorization: `OAuth ${env.FB_PAGE_TOKEN}`,
          offset: "0",
          file_size: String(video.length)
        },
        body: video
      });
      if (!subida.ok) console.error(`Reel de Facebook: la carga devolvió ${subida.status}`);
      else {
        /* El enlace NO va en la descripción. Una dirección en el cuerpo de una publicación de Facebook
           reduce el alcance: el sistema prefiere mandar gente fuera de la app. Va en el primer
           comentario, igual que en la publicación de fotos. */
        const descripcion = texto;
        const fin = await (await fetch(
          `${graph}/${env.FB_PAGE_ID}/video_reels?upload_phase=finish&video_id=${inicio.video_id}&video_state=PUBLISHED&description=${encodeURIComponent(descripcion)}&access_token=${env.FB_PAGE_TOKEN}`,
          { method: "POST" }
        )).json();

        if (!fin.success) {
          console.log(`Reel de Facebook falló: ${JSON.stringify(fin).slice(0, 180)}`);
        } else {
          /* Meta devuelve el id del reel sin el prefijo de la página. Comentar con ese id suelto falla
             con "(#12) singular statuses API is deprecated"; el endpoint de comentarios necesita el id
             completo "pagina_post". Se normaliza acá. */
          const crudo = String(fin.post_id ?? inicio.video_id);
          const idReel = crudo.includes("_") ? crudo : `${env.FB_PAGE_ID}_${crudo}`;
          console.log(`Reel de Facebook publicado: ${idReel}`);
          /* Meta tarda unos segundos en habilitar los comentarios del video recién creado. */
          if (comentario) {
            /* Meta tarda en habilitar comentarios del reel: se reintenta hasta ~2 minutos. */
            for (let intento = 1; intento <= 6; intento += 1) {
              const respuesta = await fetch(`${graph}/${idReel}/comments`, {
                method: "POST",
                body: new URLSearchParams({ message: comentario, access_token: env.FB_PAGE_TOKEN })
              })
                .then((r) => r.json())
                .catch(() => ({}));
              if (respuesta.id) {
                console.log(`Comentario del reel de Facebook: ${respuesta.id}`);
                break;
              }
              if (intento < 6) await new Promise((listo) => setTimeout(listo, 6000 * intento));
              else console.error(`Comentario del reel de Facebook falló: ${JSON.stringify(respuesta).slice(0, 200)}`);
            }
          }
        }
      }
    }
  } catch (error) {
    console.error(`Reel de Facebook: ${String(error.message).slice(0, 180)}`);
  }
}

/* El id que devuelve `/photos` es el de la foto; para comentar sirve el del post, que es el que
   aparece en el enlace publico. Se usa el del post cuando viene. */
/* `?.` porque con `--saltar fb` esta publicación no se hizo y `datosPagina` queda en null: sin esto,
   el reintento de Instagram solo reventaría al final por comentar una foto que no existe. */
if (comentario && (datosPagina?.post_id || datosPagina?.id)) {
  await comentar(`${datosPagina.post_id ?? datosPagina.id}/comments`, comentario, env.FB_PAGE_TOKEN, "Facebook");
}

