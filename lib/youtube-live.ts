/**
 * Transmisiones reales en el canal de Fulbito.
 *
 * Hasta ahora esto era una simulacion: la app guardaba identificadores inventados
 * (`mock-broadcast-...`) y nadie quedaba al aire. Este es el modulo que le habla a YouTube de
 * verdad, con la autorizacion del canal que se conecta una sola vez.
 *
 * Como funciona, en tres pasos, que son los que pide YouTube:
 * 1. Se crea un "stream": ahi YouTube reserva la clave de ingesta (la direccion y la clave que
 *    el que transmite carga en su telefono u OBS).
 * 2. Se crea la "transmision": es la publicacion del canal, con su titulo y su horario.
 * 3. Se unen las dos, para que la publicacion reciba lo que llega por esa clave.
 *
 * La autorizacion del canal se guarda en el servidor (variables de entorno) y nunca se manda al
 * navegador: con ella se crean las transmisiones, asi que el usuario de la app no autoriza nada
 * con Google ni ve ninguna clave del canal.
 */

const youtubeApi = "https://www.googleapis.com/youtube/v3";
const tokenUrl = "https://oauth2.googleapis.com/token";

/** Lo que necesita el que va a transmitir: la direccion, la clave y donde se ve. */
export type IngestaDeVivo = {
  /** Identificador de la transmision en YouTube (sirve para cerrarla). */
  broadcastId: string;
  /** Identificador del stream (la clave de ingesta asociada). */
  streamId: string;
  /** Direccion de ingesta (rtmp) que se carga en el telefono o en OBS. */
  servidor: string;
  /** Clave de ingesta. Es un secreto: solo se muestra a quien tiene permiso para transmitir. */
  clave: string;
  /** Donde lo mira la gente. */
  urlDelVivo: string;
};

/** Error con el detalle que devuelve Google, para poder diagnosticar sin adivinar. */
export class ErrorDeTransmision extends Error {
  constructor(mensaje: string, readonly detalle: string) {
    super(`${mensaje} (${detalle})`);
    this.name = "ErrorDeTransmision";
  }
}

/**
 * Lee el cuerpo de una respuesta de Google una sola vez y explica lo que llego.
 *
 * Antes se pedia `response.json()` derecho. Si Google devolvia un cuerpo vacio, el error que
 * llegaba a la pantalla era "Unexpected end of JSON input": no le dice nada al que quiere
 * transmitir ni a quien tiene que arreglarlo. Ahora el mensaje trae el estado y lo que vino.
 */
async function leerJson<T>(response: Response, etiqueta: string, url: string): Promise<T> {
  const texto = await response.text();
  if (!texto.trim()) {
    throw new ErrorDeTransmision(
      `Google devolvio una respuesta vacia al ${etiqueta}.`,
      `HTTP ${response.status} · ${url}`
    );
  }
  try {
    return JSON.parse(texto) as T;
  } catch {
    throw new ErrorDeTransmision(
      `La respuesta de Google al ${etiqueta} no es un JSON valido.`,
      `HTTP ${response.status} · ${texto.slice(0, 180)}`
    );
  }
}

function configuracion() {
  // `trim()` en las tres: una variable cargada desde PowerShell puede traer un caracter
  // invisible (BOM) y Google rechaza el cliente por eso.
  const clientId = process.env.YOUTUBE_CLIENT_ID?.trim();
  const clientSecret = process.env.YOUTUBE_CLIENT_SECRET?.trim();
  const refreshToken = process.env.YOUTUBE_REFRESH_TOKEN?.trim();
  if (!clientId || !clientSecret) {
    throw new ErrorDeTransmision("Falta configurar la conexion con Google.", "sin YOUTUBE_CLIENT_ID/SECRET");
  }
  if (!refreshToken) {
    throw new ErrorDeTransmision(
      "El canal de Fulbito todavia no esta conectado.",
      "falta conectar el canal una vez"
    );
  }
  return { clientId, clientSecret, refreshToken };
}

/**
 * Convierte la autorizacion guardada en un acceso valido.
 *
 * El refresh token dura; el acceso que se obtiene con el dura una hora. Se pide uno nuevo en
 * cada operacion: son pocas por partido y evita guardar un token que vence.
 */
async function accessToken() {
  const { clientId, clientSecret, refreshToken } = configuracion();
  const response = await fetch(tokenUrl, {
    body: new URLSearchParams({
      client_id: clientId,
      client_secret: clientSecret,
      grant_type: "refresh_token",
      refresh_token: refreshToken
    }),
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    method: "POST"
  });
  const datos = await leerJson<{ access_token?: string; error_description?: string }>(
    response,
    "pedir el acceso al canal",
    tokenUrl
  );
  if (!response.ok || !datos.access_token) {
    throw new ErrorDeTransmision(
      "Google rechazo la autorizacion del canal. Hay que volver a conectarlo.",
      datos.error_description ?? `HTTP ${response.status}`
    );
  }
  return datos.access_token;
}

/**
 * Solo estas dos acciones llevan su nombre en la direccion.
 *
 * En la API v3 la accion la dice el metodo HTTP: se inserta con `POST` a la direccion del
 * recurso (`/liveStreams`) y se lista con `GET` a la misma. Poner `/insert` o `/list` en la
 * ruta devuelve un **404 con el cuerpo vacio**, que es lo que hacia que la pantalla mostrara
 * "Unexpected end of JSON input" y que nunca se creara una transmision.
 */
const accionesConNombre = new Set(["bind", "transition"]);

function urlDe(recurso: string, accion: string, parametros: Record<string, string>) {
  const ruta = accionesConNombre.has(accion) ? `${recurso}/${accion}` : recurso;
  const url = new URL(`${youtubeApi}/${ruta}`);
  Object.entries(parametros).forEach(([clave, valor]) => url.searchParams.set(clave, valor));
  return url;
}

async function llamar<T>(recurso: string, accion: string, token: string, parametros: Record<string, string>, cuerpo?: unknown) {
  const url = urlDe(recurso, accion, parametros);
  // Listar es GET; todo lo demas es POST. Antes era POST siempre, asi que "listar" habria
  // creado un stream nuevo en vez de leer el que ya existe.
  const esListado = accion === "list";
  const response = await fetch(url.toString(), {
    body: !esListado && cuerpo ? JSON.stringify(cuerpo) : undefined,
    headers: {
      Authorization: `Bearer ${token}`,
      ...(cuerpo ? { "Content-Type": "application/json" } : {})
    },
    method: esListado ? "GET" : "POST"
  });
  const datos = await leerJson<T & { error?: { message?: string } }>(
    response,
    `${recurso}/${accion}`,
    `${url.origin}${url.pathname}`
  );
  if (!response.ok) {
    throw new ErrorDeTransmision(`YouTube no acepto la operacion (${recurso}/${accion}).`, datos.error?.message ?? `HTTP ${response.status}`);
  }
  return datos;
}

/**
 * Crea la transmision en el canal de Fulbito y devuelve la clave de ingesta.
 *
 * El titulo lo arma la app con los equipos y el torneo: el que transmite no escribe nada.
 */
/**
 * La hora programada que YouTube acepta.
 *
 * YouTube exige `snippet.scheduledStartTime` y que este en el futuro (`invalidScheduledStartTime`
 * si no). Como el vivo se puede abrir con el partido ya empezado, cuando la hora del partido ya
 * paso se programa unos minutos despues de ahora. No cambia lo que ve la gente: con
 * `enableAutoStart` la publicacion se abre sola en cuanto llega el video.
 */
function horaProgramada(programadoPara?: string) {
  const minimo = Date.now() + 2 * 60 * 1000;
  const propuesto = programadoPara ? new Date(programadoPara).getTime() : 0;
  return new Date(Number.isFinite(propuesto) && propuesto > minimo ? propuesto : minimo).toISOString();
}

/** Lo que se necesita saber de un stream de YouTube para poder reusarlo. */
type StreamDeYouTube = {
  id: string;
  cdn?: { ingestionInfo?: { ingestionAddress?: string; streamName?: string } };
  snippet?: { isDefaultStream?: boolean };
};

/**
 * LA CLAVE QUE YA USA EL PUENTE: la fija del canal, no una nueva.
 *
 * El puente de transmision empuja siempre a la MISMA direccion y clave del canal, porque son las que
 * estan cargadas en el servidor del puente y no cambian. Antes esta funcion creaba una clave nueva en
 * cada transmision (`liveStreams.insert`) y ataba la publicacion a esa clave: el video entraba por la
 * clave fija del puente, la publicacion esperaba otra, y YouTube no mostraba nada. Por eso el camino
 * de YouTube parecia andar y no salia al aire.
 *
 * YouTube deja UNA clave fija por canal: la que Studio llama "clave de transmision predeterminada".
 * Se busca esa. Si el canal todavia no tiene ninguna, se crea una (el comportamiento viejo), que es
 * lo unico razonable cuando no hay nada que reusar.
 */
async function claveDeIngestaDelCanal(token: string, titulo: string): Promise<StreamDeYouTube> {
  const existentes = await llamar<{ items?: StreamDeYouTube[] }>("liveStreams", "list", token, {
    maxResults: "50",
    mine: "true",
    part: "id,snippet,cdn,status"
  });
  const items = existentes.items ?? [];
  // La predeterminada si YouTube la marca; y si el canal tiene una sola, esa es.
  const delCanal = items.find((stream) => stream.snippet?.isDefaultStream) ?? (items.length === 1 ? items[0] : undefined);
  if (delCanal) return delCanal;

  return llamar<StreamDeYouTube>(
    "liveStreams",
    "insert",
    token,
    { part: "snippet,cdn,status" },
    {
      snippet: { title: `${titulo} (ingesta)` },
      cdn: { frameRate: "variable", ingestionType: "rtmp", resolution: "variable" }
    }
  );
}

export async function crearTransmision({
  descripcion,
  programadoPara,
  titulo
}: {
  descripcion?: string;
  /** Cuando empieza el partido, si se sabe. */
  programadoPara?: string;
  titulo: string;
}): Promise<IngestaDeVivo> {
  const token = await accessToken();

  // 1. La clave de ingesta.
  const stream = await claveDeIngestaDelCanal(token, titulo);
  const servidor = stream.cdn?.ingestionInfo?.ingestionAddress;
  const clave = stream.cdn?.ingestionInfo?.streamName;
  if (!stream.id || !servidor || !clave) {
    throw new ErrorDeTransmision("YouTube no devolvio la clave de ingesta.", "respuesta incompleta");
  }

  // 2. La publicacion en el canal. Queda publica y se abre sola cuando empieza a llegar video.
  const broadcast = await llamar<{ id: string }>(
    "liveBroadcasts",
    "insert",
    token,
    { part: "snippet,status,contentDetails" },
    {
      snippet: {
        description: descripcion ?? "",
        // Obligatorio para YouTube y tiene que estar en el futuro.
        scheduledStartTime: horaProgramada(programadoPara),
        title: titulo
      },
      status: { privacyStatus: "public", selfDeclaredMadeForKids: false },
      contentDetails: { enableAutoStart: true, enableAutoStop: true, recordFromStart: true }
    }
  );
  if (!broadcast.id) {
    throw new ErrorDeTransmision("YouTube no devolvio la transmision.", "respuesta incompleta");
  }

  // 3. Se unen: lo que llegue por esa clave sale por esa publicacion.
  await llamar("liveBroadcasts", "bind", token, { id: broadcast.id, part: "id,status", streamId: stream.id });

  return {
    broadcastId: broadcast.id,
    clave,
    servidor,
    streamId: stream.id,
    urlDelVivo: `https://www.youtube.com/watch?v=${broadcast.id}`
  };
}

/**
 * Cierra la transmision cuando termina el partido.
 *
 * Sin esto la publicacion queda como si siguiera al aire. Se ignoran los errores de "ya estaba
 * cerrada": lo importante es que no falle el flujo del que la esta cortando.
 */
export async function cerrarTransmision(broadcastId: string) {
  const token = await accessToken();
  try {
    await llamar("liveBroadcasts", "transition", token, { broadcastStatus: "complete", id: broadcastId, part: "status" });
  } catch (error) {
    const detalle = error instanceof Error ? error.message : "";
    if (detalle.includes("complete") || detalle.includes("invalidTransition")) return;
    throw error;
  }
}

/**
 * Los datos que necesita el que va a transmitir, pedidos en el momento.
 *
 * No se guardan en la base a proposito: la clave es un secreto y se entrega solo a quien tiene
 * permiso para transmitir ese partido, en el momento en que la pide. Lo unico que la app guarda
 * es el identificador del stream, que no sirve para transmitir.
 */
export async function datosDeIngesta(streamId: string) {
  const token = await accessToken();
  const respuesta = await llamar<{
    items?: Array<{ cdn?: { ingestionInfo?: { ingestionAddress?: string; streamName?: string } } }>;
  }>("liveStreams", "list", token, { id: streamId, part: "cdn,status" });

  const ingesta = respuesta.items?.[0]?.cdn?.ingestionInfo;
  if (!ingesta?.ingestionAddress || !ingesta.streamName) {
    throw new ErrorDeTransmision("YouTube no devolvio los datos de esta transmision.", "sin direccion o clave");
  }

  return {
    /** Direccion que se pega en la app de transmision (OBS, Larix). */
    clave: ingesta.streamName,
    /** Para las apps que piden todo junto en un solo campo. */
    direccionCompleta: `${ingesta.ingestionAddress}/${ingesta.streamName}`,
    servidor: ingesta.ingestionAddress
  };
}

/** Como viene la transmision, para poder decirle al que transmite si ya esta al aire. */
export type EstadoDeTransmision = "esperando" | "al-aire" | "prueba" | "terminada" | "sin-empezar";

export async function estadoDeTransmision(broadcastId: string): Promise<EstadoDeTransmision> {
  const token = await accessToken();
  const respuesta = await llamar<{
    items?: Array<{ status?: { lifeCycleStatus?: string } }>;
  }>("liveBroadcasts", "list", token, { id: broadcastId, part: "status" });

  switch (respuesta.items?.[0]?.status?.lifeCycleStatus) {
    case "live":
      return "al-aire";
    case "testing":
      // Llega video pero la transmision todavia no se publico: el que transmite tiene que
      // tocar "pasar a en vivo" en YouTube, o esperar a que se abra sola.
      return "prueba";
    case "complete":
      return "terminada";
    case "ready":
      return "esperando";
    default:
      return "sin-empezar";
  }
}
