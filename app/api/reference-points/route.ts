import { NextResponse } from "next/server";

/**
 * Instituciones que existen de verdad en la zona: escuelas, predios deportivos, clubes y centros.
 *
 * PARA QUE SIRVE. El mapa de Profes arranca con poquisimos chinches: solo aparecen los que ya se
 * anotaron en Fulbito. Un mapa casi vacio no le dice nada a nadie, y el que entra a buscar un
 * profe para su hijo no ve ni el barrio. Estos puntos de referencia son el piso: la escuela del
 * barrio, el club, el predio donde se juega. No son fichas nuestras y no se muestran como si lo
 * fueran: van con otro color, sin foto y sin WhatsApp, solo como referencia para ubicarse.
 *
 * DE DONDE SALEN. De OpenStreetMap, por la API Overpass. Es la unica fuente que se puede usar
 * legalmente para esto: los datos de OpenStreetMap son abiertos (licencia ODbL) y se pueden
 * reutilizar citando la fuente. Lo que NO se puede es hacer lo mismo con Google Maps, que prohibe
 * expresamente copiar y guardar nombres y direcciones de negocios (terminos de Google Maps
 * Platform, seccion 3.2.3.a.iii).
 *
 * OBLIGACION DE ATRIBUCION. Todo lo que se dibuje a partir de esta respuesta tiene que mostrar
 * "© OpenStreetMap contributors". Ese credito lo pinta el mapa, no este archivo.
 *
 * POR QUE EN EL SERVIDOR Y NO EN EL NAVEGADOR. Overpass es un servicio publico y gratuito que
 * sostiene la comunidad, con limites de uso estrictos. Si cada telefono preguntara por su cuenta,
 * lo tumbamos nosotros. Aca se pregunta una vez por zona aproximada y se guarda 24 horas, asi
 * cien personas del mismo barrio generan un solo pedido.
 */

const OVERPASS = "https://overpass-api.de/api/interpreter";

/**
 * Quienes somos, para Overpass.
 *
 * No es opcional ni decorativo: Overpass es un servicio gratuito que sostiene la comunidad, y su
 * politica de uso exige que cada aplicacion se identifique para que puedan avisarte si algo va mal
 * en vez de bloquear la IP. Pedirle datos sin decir quien sos es abusar de un recurso compartido.
 */
const AGENTE = "FulbitoArena/1.0 (+https://fulbitoarena.com.ar)";

/** El mapa muestra hasta 25 km, pero el listado de referencia puede mirar un poco mas. */
const RADIO_MAX_KM = 30;

/** Tope duro: una zona densa puede devolver miles de escuelas y no queremos eso en el telefono. */
const MAX_PUNTOS = 400;

const TTL_MS = 24 * 60 * 60 * 1000;

export type PuntoReferencia = {
  id: string;
  name: string;
  kind: string;
  latitude: number;
  longitude: number;
};

/**
 * Que se pregunta. Cada entrada es una etiqueta de OpenStreetMap y como la llamamos nosotros.
 *
 * Se dejan afuera los comercios a proposito: `shop=*` y `amenity=restaurant|bank|pharmacy` son
 * miles de puntos por barrio y no aportan a "donde entrenar". Lo que buscamos es donde hay
 * actividad deportiva y educativa.
 */
const CONSULTAS: Array<{ clave: string; valor: string; kind: string }> = [
  { clave: "amenity", valor: "school", kind: "escuela" },
  { clave: "leisure", valor: "sports_centre", kind: "predio" },
  { clave: "club", valor: "sport", kind: "club" },
  { clave: "amenity", valor: "community_centre", kind: "centro" },
  { clave: "leisure", valor: "stadium", kind: "estadio" }
];

const guardado = new Map<string, { puntos: PuntoReferencia[]; expira: number }>();

function consultaOverpass(lat: number, lng: number, radioKm: number) {
  const alrededor = `(around:${Math.round(radioKm * 1000)},${lat},${lng});`;
  const partes: string[] = [];
  for (const { clave, valor } of CONSULTAS) {
    for (const tipo of ["node", "way", "relation"]) {
      partes.push(`${tipo}["${clave}"="${valor}"]${alrededor}`);
    }
  }
  // `out center` resuelve el centro de las lineas y relaciones (una escuela suele ser un poligono,
  // no un punto) y `tags` trae el nombre, que es lo unico que nos interesa mostrar.
  return `[out:json][timeout:25];\n(\n${partes.join("\n")}\n);\nout center tags;`;
}

type ElementoOverpass = {
  type?: string;
  id?: number;
  lat?: number;
  lon?: number;
  center?: { lat?: number; lon?: number };
  tags?: Record<string, string>;
};

function kindDeEtiquetas(tags: Record<string, string>): string {
  for (const { clave, valor, kind } of CONSULTAS) {
    if (tags[clave] === valor) return kind;
  }
  return "referencia";
}

export async function GET(request: Request) {
  const url = new URL(request.url);
  const lat = Number(url.searchParams.get("lat"));
  const lng = Number(url.searchParams.get("lng"));
  const radioPedido = Number(url.searchParams.get("km") ?? RADIO_MAX_KM);

  if (!Number.isFinite(lat) || !Number.isFinite(lng) || Math.abs(lat) > 90 || Math.abs(lng) > 180) {
    return NextResponse.json({ error: "Falta la ubicacion o no es valida." }, { status: 400 });
  }
  const radioKm = Math.min(Math.max(Number.isFinite(radioPedido) ? radioPedido : RADIO_MAX_KM, 1), RADIO_MAX_KM);

  // La clave se redondea a dos decimales (1,1 km): dos personas del mismo barrio comparten pedido.
  const clave = `${lat.toFixed(2)},${lng.toFixed(2)},${Math.round(radioKm)}`;
  const enCache = guardado.get(clave);
  if (enCache && enCache.expira > Date.now()) {
    return NextResponse.json(
      { puntos: enCache.puntos, fuente: "OpenStreetMap", atribucion: "© OpenStreetMap contributors" },
      { headers: { "cache-control": "public, max-age=3600" } }
    );
  }

  try {
    const corte = AbortSignal.timeout(20000);
    const consulta = consultaOverpass(lat, lng, radioKm);

    /*
     * GET CON LA CONSULTA EN LA DIRECCION, NO POST.
     *
     * Esto se probo y no es un detalle de estilo: con POST, Overpass contesta 406 (No aceptable) y
     * no devuelve nada. Como el mapa tolera la ausencia de puntos de referencia a proposito, el
     * sintoma no era un error en pantalla sino un mapa sin escuelas ni clubes alrededor, en
     * silencio — el peor tipo de falla, la que nadie reporta.
     *
     * Con GET y el User-Agent de arriba, la MISMA consulta contesta 200 y trae los puntos.
     */
    const respuesta = await fetch(`${OVERPASS}?data=${encodeURIComponent(consulta)}`, {
      method: "GET",
      headers: { "user-agent": AGENTE },
      signal: corte,
      cache: "no-store"
    });
    if (!respuesta.ok) throw new Error(`Overpass respondio ${respuesta.status}`);

    const datos = (await respuesta.json()) as { elements?: ElementoOverpass[] };
    const elementos = Array.isArray(datos?.elements) ? datos.elements : [];

    const vistos = new Set<string>();
    const puntos: PuntoReferencia[] = [];
    for (const elemento of elementos) {
      const tags = elemento.tags ?? {};
      const name = (tags.name ?? "").trim();
      // Sin nombre no es un punto de referencia: una mancha mas en el mapa no orienta a nadie.
      if (!name) continue;

      const puntoLat = elemento.lat ?? elemento.center?.lat;
      const puntoLng = elemento.lon ?? elemento.center?.lon;
      if (typeof puntoLat !== "number" || typeof puntoLng !== "number") continue;

      const id = `${elemento.type ?? "nodo"}/${elemento.id ?? puntos.length}`;
      if (vistos.has(id)) continue;
      vistos.add(id);

      puntos.push({ id, name, kind: kindDeEtiquetas(tags), latitude: puntoLat, longitude: puntoLng });
      if (puntos.length >= MAX_PUNTOS) break;
    }

    guardado.set(clave, { puntos, expira: Date.now() + TTL_MS });

    return NextResponse.json(
      { puntos, fuente: "OpenStreetMap", atribucion: "© OpenStreetMap contributors" },
      { headers: { "cache-control": "public, max-age=3600" } }
    );
  } catch {
    /*
     * Overpass se cae, tarda o nos limita: ninguna de las tres puede romper la pantalla. El mapa
     * de Profes es de las fichas de Fulbito; los puntos de referencia son un extra. Si no vienen,
     * se devuelve una lista vacia y el mapa se dibuja igual, con lo nuestro.
     */
    return NextResponse.json(
      { puntos: [], fuente: "OpenStreetMap", atribucion: "© OpenStreetMap contributors" },
      { headers: { "cache-control": "public, max-age=300" } }
    );
  }
}
