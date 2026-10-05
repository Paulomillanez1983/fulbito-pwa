import { NextResponse, type NextRequest } from "next/server";

import { authorizeCronRequest } from "@/lib/cron-auth";
import { siteUrl } from "@/lib/site";

/**
 * PRECALENTAR LAS PLACAS DE VISTA PREVIA.
 *
 * POR QUE EXISTE. Medido el 2026-10-05 contra produccion, con cronometro, pidiendo la placa de un
 * equipo como la pide WhatsApp:
 *
 *   copia ya en el CDN ................. 0,21 s   <- esto ya es instantaneo
 *   funcion despierta, sin copia ....... 0,80 s
 *   funcion dormida .................... 2,10 a 3,48 s
 *
 * Ese ultimo numero es el que se ve como "tarda en cargarse la imagen".
 *
 * DE DONDE SALE ESE TIEMPO, medido dibujando la placa en esta misma maquina: el PRIMER dibujo de
 * cada proceso tarda 1.550 ms y el segundo 192 ms. No es el dibujo —es el mismo—: es la preparacion
 * de la tipografia de marca, que se paga una vez por proceso. Con poco trafico, casi todo pedido de
 * WhatsApp es el primer pedido de su proceso. Y el trabajo de `sharp` (convertir a webp) son 60 a
 * 180 ms: no es el problema, por eso NO se toca.
 *
 * Y ADEMAS, medido tambien: CADA PUBLICACION VACIA LA COPIA DEL CDN. Una placa pedida a las 16:42
 * volvio a responder `MISS` a las 16:56, despues de dos publicaciones. O sea que cada vez que se
 * sube un arreglo, el proximo que comparte un enlace paga el dibujo entero otra vez.
 *
 * LO QUE HACE ESTA RUTA: recorrer las paginas publicas y pedir sus placas, para que cuando alguien
 * comparta el enlace la copia ya este. No dibuja nada propio: pide exactamente lo mismo que va a
 * pedir WhatsApp.
 *
 * DE DONDE SACA LAS PAGINAS: del mapa del sitio, que ya sabe cuales son publicas con las reglas de
 * cada ficha. Repetir esos filtros aca seria tener dos lugares diciendo lo mismo, y el dia que uno
 * cambie el otro empieza a precalentar fichas que no existen.
 *
 * DE DONDE SACA LA DIRECCION DE CADA PLACA: de una sola pagina de cada tipo. Medido: el sufijo
 * (`?61a8f2d9c2095a2b`) es el MISMO para todas las fichas de una misma ruta —los cinco equipos
 * comparten sufijo, los cuatro torneos el suyo— porque lo fija el archivo de la placa, no el dato.
 * Asi se precalientan 33 fichas leyendo 3, en vez de leer las 33 para averiguar algo que es igual.
 * El sufijo CAMBIA cuando cambia el archivo de la placa, y por eso no se guarda: se averigua en cada
 * corrida.
 *
 * CADA CUANTO CORRE, Y POR QUE NO MAS SEGUIDO. Una vez por dia, y NO es una eleccion de diseno: la
 * cuenta es Hobby, y Vercel RECHAZA EL DEPLOY ENTERO si un cron corre mas de una vez por dia.
 * Paso el 2026-10-05 y costo caro: el commit que puso un cron cada quince minutos no se desplego
 * nunca —Vercel no creo ni un deployment— y desde afuera eso se ve EXACTAMENTE igual que una ruta
 * que no existe: la direccion da 404 y la version desplegada no se mueve. Se perdio media hora
 * buscando el problema en el webhook de GitHub. Si algun dia hace falta mas seguido, primero hay que
 * subir de plan; no alcanza con cambiar el numero.
 */

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
/**
 * Tope de tiempo. La corrida normal son tres lecturas de pagina mas las placas en paralelo: unos
 * pocos segundos. El tope esta para que una red lenta no deje la funcion colgada.
 */
export const maxDuration = 60;

/** Las rutas que tienen placa propia. Las otras fichas publicas no dibujan ninguna. */
const TIPOS_CON_PLACA = ["/e/", "/t/", "/p/"];

/** Cuantas placas se piden a la vez. Mas de esto no acelera y suma memoria. */
const A_LA_VEZ = 6;

/** Tope de direcciones por corrida: si el sitio creciera mucho, una corrida no se eterniza. */
const TOPE_DIRECCIONES = 300;

const SEGUNDOS_DE_ESPERA = 10;

export async function GET(request: NextRequest) {
  return calentar(request);
}

/** Tambien POST, para poder dispararlo a mano desde el navegador del admin. */
export async function POST(request: NextRequest) {
  return calentar(request);
}

async function calentar(request: NextRequest) {
  const unauthorized = await authorizeCronRequest(request);
  if (unauthorized) return unauthorized;

  const base = siteUrl.replace(/\/+$/, "");
  const arranque = Date.now();

  let paginas: string[];
  try {
    const respuesta = await fetch(`${base}/sitemap.xml`, {
      cache: "no-store",
      signal: AbortSignal.timeout(SEGUNDOS_DE_ESPERA * 1000)
    });
    if (!respuesta.ok) {
      return NextResponse.json({ error: `El mapa del sitio respondio ${respuesta.status}.` }, { status: 502 });
    }
    paginas = [...(await respuesta.text()).matchAll(/<loc>([^<]+)<\/loc>/g)].map((c) => c[1].trim());
  } catch (error) {
    return NextResponse.json({ error: `No se pudo leer el mapa del sitio: ${motivo(error)}` }, { status: 502 });
  }

  const placas: string[] = [];
  const sinSufijo: string[] = [];

  for (const tipo of TIPOS_CON_PLACA) {
    const delTipo = paginas
      .filter((url) => {
        try {
          return new URL(url).pathname.startsWith(tipo);
        } catch {
          return false;
        }
      })
      .slice(0, TOPE_DIRECCIONES);

    if (!delTipo.length) continue;

    // Una sola lectura por tipo: es lo que enseña el sufijo que comparten todas las fichas.
    const sufijos = await sufijosDeUnaPagina(delTipo[0]);
    if (!sufijos) {
      sinSufijo.push(tipo);
      continue;
    }

    for (const pagina of delTipo) {
      const ficha = pagina.replace(/\/+$/, "");
      placas.push(`${ficha}/opengraph-image${sufijos.og}`);
      // La placa de X es OTRA direccion y tiene su propia copia: sin pedirla, X queda frio.
      // Pero NO todos los tipos tienen una: ver `sufijosDeUnaPagina`.
      if (sufijos.twitter !== null) placas.push(`${ficha}/twitter-image${sufijos.twitter}`);
    }
  }

  /*
    EL ORDEN ROTA EN CADA CORRIDA, y no es un capricho: si una corrida se corta por tiempo —una red
    lenta, un dia de muchos pedidos—, sin rotar se precalentarian SIEMPRE las mismas primeras placas y
    las ultimas no se precalentarian nunca. Como las direcciones vienen agrupadas por tipo, lo que
    quedaria frio para siempre serian los profesores enteros.

    El punto de arranque sale del reloj en minutos, asi que en quince minutos de corridas se pasa por
    todos los puntos de arranque posibles.
  */
  const desde = Math.floor(Date.now() / 60000) % Math.max(placas.length, 1);
  const ordenadas = placas.slice(desde).concat(placas.slice(0, desde));

  const resultados = await enTandas(ordenadas, A_LA_VEZ, (url) => pedir(url, base));
  const fallidas = resultados.filter((r) => !r.ok);

  return NextResponse.json({
    ok: fallidas.length === 0,
    paginasEnElMapa: paginas.length,
    placasPedidas: placas.length,
    hechas: resultados.length - fallidas.length,
    fallidas: fallidas.slice(0, 12),
    tiposSinSufijo: sinSufijo,
    segundos: Number(((Date.now() - arranque) / 1000).toFixed(1))
  });
}

/**
 * Los sufijos de una ficha, sacados de sus propias etiquetas de vista previa.
 *
 * Se leen de la pagina y no se arman a mano: el sufijo lo genera Next y no hay forma de calcularlo
 * desde aca. Leerlo de la pagina que lo publica es lo unico que sigue siendo cierto si Next cambia.
 *
 * LA PLACA DE X PUEDE NO EXISTIR, Y ESO SE MIRA ACA. Medido el 2026-10-05: la ficha del profe no
 * tiene archivo `twitter-image`, asi que declara `twitter:image` apuntando a la MISMA direccion que
 * `og:image` —una direccion que no termina en `/twitter-image`—. Pidiendo igual `/p/<slug>/twitter-image`
 * la ruta juntaba 24 fallas por corrida, una por profe, y ensuciaba el resultado con un error que no
 * era tal: 24 de 66 pedidos. Ahora se pide la placa de X solo cuando la pagina declara una de verdad.
 */
async function sufijosDeUnaPagina(pagina: string): Promise<{ og: string; twitter: string | null } | null> {
  try {
    const respuesta = await fetch(pagina, {
      cache: "no-store",
      signal: AbortSignal.timeout(SEGUNDOS_DE_ESPERA * 1000)
    });
    if (!respuesta.ok) return null;
    const html = await respuesta.text();
    const og = contenidoDe(html, "og:image");
    if (!og) return null;
    const twitter = contenidoDe(html, "twitter:image");
    return {
      og: sufijoDe(og),
      twitter: /\/twitter-image(\?|$)/.test(twitter) ? sufijoDe(twitter) : null
    };
  } catch {
    return null;
  }
}

/** El `content` de una etiqueta de vista previa, o cadena vacia si no esta. */
function contenidoDe(html: string, etiqueta: string) {
  const meta = html.match(new RegExp(`<meta[^>]+(?:property|name)="${etiqueta}"[^>]*>`, "i"));
  if (!meta) return "";
  const contenido = meta[0].match(/content="([^"]*)"/i);
  return contenido ? contenido[1] : "";
}

/** Lo que va despues del `?`: es lo unico que cambia entre una ficha y otra del mismo tipo. */
function sufijoDe(url: string) {
  const pregunta = url.indexOf("?");
  return pregunta === -1 ? "" : url.slice(pregunta);
}

async function pedir(url: string, base: string) {
  try {
    const respuesta = await fetch(url, {
      cache: "no-store",
      signal: AbortSignal.timeout(SEGUNDOS_DE_ESPERA * 1000)
    });
    if (!respuesta.ok) return { ok: false, url: url.replace(base, ""), motivo: `HTTP ${respuesta.status}` };
    // Se consume el cuerpo: si no, la conexion queda abierta y la copia no se cierra del todo.
    await respuesta.arrayBuffer();
    return { ok: true, url: url.replace(base, "") };
  } catch (error) {
    return { ok: false, url: url.replace(base, ""), motivo: motivo(error) };
  }
}

/** Corre `tarea` sobre `elementos` de a `aLaVez`, sin promesas sin esperar. */
async function enTandas<T, R>(elementos: T[], aLaVez: number, tarea: (elemento: T) => Promise<R>): Promise<R[]> {
  const resultados: R[] = [];
  for (let i = 0; i < elementos.length; i += aLaVez) {
    resultados.push(...(await Promise.all(elementos.slice(i, i + aLaVez).map(tarea))));
  }
  return resultados;
}

function motivo(error: unknown) {
  return error instanceof Error ? error.message : "error desconocido";
}
