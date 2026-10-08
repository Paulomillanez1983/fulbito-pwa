import { siteUrl } from "@/lib/site";

/**
 * CALENTAR LA VISTA PREVIA: dejar la placa en la copia del CDN ANTES de que la pida el rastreador.
 *
 * EL PROBLEMA QUE CIERRA, medido el 06/10/2026 contra produccion pidiendo las placas como las pide
 * WhatsApp (rastreador `facebookexternalhit`, sin JavaScript):
 *
 *   placa ya en la copia del CDN .............  80 a 235 ms   <- instantaneo
 *   primer pedido de esa placa (MISS) ........  2.044 a 2.340 ms
 *
 * Y ese primer pedido no se repite: WhatsApp mira cada enlace UNA vez y guarda la tarjeta. Si le toca
 * el MISS, la persona ve la vista previa tarde o directamente no la ve. Ademas cada publicacion de la
 * aplicacion vacia la copia del CDN, asi que el MISS no es algo que pase una sola vez.
 *
 * QUE HACE ESTA FUNCION: pide la PAGINA -que es lo que pide el rastreador primero-, lee de su HTML las
 * dos direcciones de imagen que declara (`og:image` y `twitter:image`, sin inventar ninguna) y las pide,
 * para que la proxima vez esten en la copia. No dibuja nada propio ni toca la base: es el mismo pedido
 * que va a hacer el crawler, hecho antes.
 *
 * DONDE SE LLAMA, Y POR QUE AHI:
 *   - Al crear una invitacion (ruta `/api/invite-links`), para que un enlace recien hecho ya este listo.
 *   - Al abrir una pagina de invitacion, DESPUES de responder (`after()`): el organizador abre el enlace
 *     antes de compartirlo, y ese es justo el momento de dejar la placa lista. Cubre tambien el caso de
 *     una publicacion reciente que vacio la copia.
 *   - El cron diario (`/api/cron/calentar-placas`) cubre el resto, incluido el caso sin visitas.
 *
 * NO PUEDE ROMPER NADA: todo esta envuelto, con tope de tiempo propio, y devuelve lo que pudo calentar
 * en vez de tirar. Si falla, se registra y la pantalla sigue igual.
 */

/** Tope de la pagina: es un HTML, no deberia tardar. */
const TOPE_PAGINA_MS = 5000;
/** Tope de la imagen: el primer dibujo de una placa cuesta ~1,5 s, mas el CDN. */
const TOPE_IMAGEN_MS = 9000;

/** Lee el `content` de una meta por su propiedad o nombre. Devuelve "" si no esta. */
function metaDe(html: string, etiqueta: string) {
  const encontrada = html.match(new RegExp(`<meta[^>]+(?:property|name)=["']${etiqueta}["'][^>]*>`, "i"));
  return encontrada?.[0].match(/content=["']([^"']*)["']/i)?.[1] ?? "";
}

async function pedir(url: string, topeMs: number) {
  try {
    return await fetch(url, { cache: "no-store", signal: AbortSignal.timeout(topeMs) });
  } catch {
    return null;
  }
}

/**
 * Calienta la vista previa de una pagina publica. Nunca tira: devuelve lo que pudo calentar.
 * Se espera a que termine para poder llamarla desde `after()`, que corre despues de la respuesta.
 */
export async function calentarVistaPrevia(pagina: string): Promise<{ calentadas: string[] }> {
  const respuesta = await pedir(pagina, TOPE_PAGINA_MS);
  if (!respuesta?.ok) {
    console.warn("Fulbito: no se pudo leer la pagina para calentar la vista previa", pagina, respuesta?.status ?? "sin respuesta");
    return { calentadas: [] };
  }

  const html = await respuesta.text().catch(() => "");
  const imagenes = [...new Set([metaDe(html, "og:image"), metaDe(html, "twitter:image")].filter(Boolean))];
  const calentadas: string[] = [];

  await Promise.all(
    imagenes.map(async (url) => {
      const imagen = await pedir(url, TOPE_IMAGEN_MS);
      if (!imagen?.ok) return;
      // Hay que LEER el cuerpo: si se corta la conexion sin consumirlo, el CDN puede no guardar copia.
      await imagen.arrayBuffer().catch(() => null);
      calentadas.push(url);
    })
  );

  return { calentadas };
}

/** Las direcciones publicas, armadas en un solo lugar para que nadie las escriba a mano. */
export function paginaDeAmistoso(code: string) {
  return `${siteUrl}/f/${encodeURIComponent(code)}`;
}

export function paginaDeInvitacion(code: string) {
  return `${siteUrl}/i/${encodeURIComponent(code)}`;
}

/**
 * LA PAGINA PUBLICA DEL TORNEO, PARA CALENTAR SU PLACA.
 *
 * POR QUE SE SUMA ESTA, SI YA SE CALIENTA LA INVITACION. Porque el organizador puede compartir DOS
 * enlaces distintos, y hasta el 08/10/2026 solo uno estaba tibio: el de la invitacion -se calienta al
 * crear el token, en `/api/invite-links`-. El de la pagina del torneo, que es el que sale del boton
 * "compartir" y el que queda pegado en el grupo del club, se generaba ENTERO en el momento en que alguien
 * lo abria o lo pegaba en WhatsApp.
 *
 * El dueño lo reporto con la invitacion: "que se envia tarda en cargarse la imagen; entonces tendriamos
 * que precalentarla o crearla en nuestra aplicacion y enviarla ya lista". Dibujar una placa de 1200x630
 * con `next/og` es la parte cara -se compone el HTML y se rasteriza-, y hacerlo en el momento en que
 * alguien mira la vista previa es hacerle pagar la cuenta al que recibe.
 *
 * El momento correcto para pagarla es cuando el torneo NACE: ahi el organizador todavia esta mirando la
 * pantalla de "Torneo creado" y no compartio nada. Ver `app/api/tournaments/route.ts`.
 */
export function paginaDeTorneo(slug: string) {
  return `${siteUrl}/t/${encodeURIComponent(slug)}`;
}
