/*
 * LA PUERTA UNICA DEL ALMACENAMIENTO (08/10/2026).
 *
 * ---------------------------------------------------------------------------
 * POR QUE EXISTE ESTE ARCHIVO
 * ---------------------------------------------------------------------------
 *
 * Hoy `storage.from(` aparece en 11 archivos y 28 lugares: las portadas de torneo, los comprobantes de
 * pago, las fotos de cancha, los escudos, las fotos de tienda y de profesor, y la baja de cuenta. Cada
 * uno arma su propia llamada y su propia URL. Eso se puede leer, pero no se puede MUDAR: el dia que las
 * imagenes salgan de Supabase Storage (plan Free: 1 GB, 5 GB de egress, y el proyecto se pausa a los 7
 * dias sin uso) hacia Cloudflare R2 (10 GB-mes gratis, egress gratis) hay que tocar los 28 lugares y
 * acordarse de todos.
 *
 * Este modulo es ESA puerta: subir un archivo, pedir la URL publica y pedir la URL firmada. Tres
 * operaciones, un solo lugar donde decidir de donde salen las imagenes.
 *
 * ---------------------------------------------------------------------------
 * LA DECISION: IMITA LA INTERFAZ DE SUPABASE (y por que)
 * ---------------------------------------------------------------------------
 *
 * Las funciones de aca devuelven EXACTAMENTE las formas que ya devuelve Supabase:
 *
 *     subirArchivo   -> { error }              (como storage.from(b).upload(...))
 *     urlPublica     -> string                 (como storage.from(b).getPublicUrl(...).data.publicUrl)
 *     urlFirmada     -> { data, error }        (como storage.from(b).createSignedUrl(...))
 *     borrarArchivos -> { error }              (como storage.from(b).remove(...))
 *
 * Por que imitar la forma vieja y no inventar una nueva: para que migrar un lugar sea cambiar el NOMBRE
 * de la llamada, no reescribir el manejo del resultado. El codigo que hoy hace
 *
 *     const { error } = await supabase.storage.from("tournament-media").upload(path, file, opciones);
 *
 * pasa a
 *
 *     const { error } = await subirArchivo(supabase, { bucket: "tournament-media", camino: path, archivo: file, ... });
 *
 * y todo lo de abajo -los `if (error)`, los mensajes, el aviso al usuario- queda igual. Menos riesgo,
 * menos diff, y la regla del dueño: reusar lo que ya hay.
 *
 * El cliente de Supabase entra por PARAMETRO, no se crea adentro: asi el modulo sirve igual desde un
 * componente del navegador (que usa `createSupabaseBrowserClient`) que desde el servidor, sin obligar a
 * nadie a importar la puerta equivocada.
 *
 * ---------------------------------------------------------------------------
 * SE ACTIVA POR CREDENCIALES, NO POR CODIGO
 * ---------------------------------------------------------------------------
 *
 * Si NO estan las variables de entorno de R2, este modulo USA SUPABASE EXACTAMENTE COMO HOY. No hay que
 * tocar nada, ni revertir nada: el despliegue de este archivo, por si solo, no cambia el comportamiento.
 *
 * Si ESTAN (ver `.env.example`), las operaciones salen por R2. La migracion real la decide el dueño el
 * dia que cargue las credenciales, no un despliegue de codigo.
 *
 * La señal que mira el NAVEGADOR es `NEXT_PUBLIC_R2_PUBLIC_BASE_URL` (la direccion publica del bucket de
 * R2, que no es secreta). Las credenciales (access key, secret) son de SERVIDOR y NUNCA llevan el
 * prefijo NEXT_PUBLIC_: viajan solo a `app/api/almacenamiento/firma/route.ts`, que firma las subidas y
 * las bajas. El navegador nunca ve la clave de R2.
 *
 * ---------------------------------------------------------------------------
 * EMPEZAMOS POR LAS PORTADAS DE TORNEO, Y ESTE ES EL MOTIVO
 * ---------------------------------------------------------------------------
 *
 * `tournament-media` es el bucket que mas pesa (portadas de 1280x720) y el bucket PUBLICO de lectura
 * (`public = true` en `20260618211145_add_tournament_media_bucket.sql`). Al ser publico, mover sus
 * LECTURAS a R2 no cambia nada de privacidad: hoy ya se sirven con `getPublicUrl`, que cualquiera abre
 * sin credenciales. Es el unico bucket donde el cambio es 100% reversible y sin letra chica.
 *
 * Los demas buckets quedan mapeados y PENDIENTES (ver el informe): `payment-proofs` es PRIVADO
 * (`public = false`) y se sirve con URL firmada de 600 segundos -ese es el delicado y NO se toca-;
 * `team-badges`, `player-photos`, `venue-photos`, `ad-assets` y los de tienda/profesor son publicos,
 * pero todavia nadie los migro.
 */

/*
 * El cliente de Supabase, con la forma MINIMA que este modulo necesita. No se importa el tipo real
 * (`SupabaseClient`) a proposito: asi este archivo no depende de la version del paquete ni obliga a
 * arrastrar el cliente entero donde se use. Lo que se firma aca es el contrato que las dos ramas
 * (Supabase y R2) cumplen.
 */
type ClienteDeAlmacenamiento = {
  storage: {
    from: (bucket: string) => {
      upload: (camino: string, archivo: Blob, opciones?: Record<string, unknown>) => Promise<{ error: { message: string } | null }>;
      getPublicUrl: (camino: string) => { data: { publicUrl: string } };
      createSignedUrl: (
        camino: string,
        segundos: number
      ) => Promise<{ data: { signedUrl: string } | null; error: { message: string } | null }>;
      remove: (caminos: string[]) => Promise<{ error: { message: string } | null }>;
    };
  };
};

/** Lo mismo que devuelve `upload` y `remove` de Supabase: el error, o nada. */
export type ResultadoDeAlmacenamiento = { error: { message: string } | null };

/** Lo mismo que devuelve `createSignedUrl` de Supabase. */
export type ResultadoDeUrlFirmada = {
  data: { signedUrl: string } | null;
  error: { message: string } | null;
};

export type OpcionesDeSubida = {
  /** El bucket logico, con el mismo nombre que usa Supabase ("tournament-media", "venue-photos"...). */
  bucket: string;
  /** La ruta adentro del bucket (ej. `userId/archivo.webp`), igual que hoy. */
  camino: string;
  archivo: Blob;
  /** Un anio por defecto, el mismo `cacheControl` que ya usa la app para las imagenes publicas. */
  cacheControl?: string;
  contentType?: string;
  upsert?: boolean;
};

/** La ruta de la puerta que firma: las credenciales de R2 viven solo del lado del servidor. */
const RUTA_DE_FIRMA = "/api/almacenamiento/firma";

function basePublicaDeR2(): string {
  return (process.env.NEXT_PUBLIC_R2_PUBLIC_BASE_URL ?? "").trim().replace(/\/+$/, "");
}

/**
 * ¿SEGUIMOS CON SUPABASE O YA ESTAMOS EN R2?
 *
 * Devuelve `true` solo si el navegador puede ver la direccion publica de R2. Esa direccion es la UNICA
 * señal no secreta que hace falta: sin ella, no hay a donde apuntar las lecturas y todo sigue por
 * Supabase, exactamente como hoy. Las credenciales de escritura se validan del lado del servidor, en la
 * ruta de firma.
 */
export function almacenamientoEnR2(): boolean {
  return basePublicaDeR2().length > 0;
}

/** La clave del objeto en R2: el bucket logico es un PREFIJO dentro de un solo bucket fisico. */
function claveEnR2(bucket: string, camino: string): string {
  return `${bucket}/${camino}`.replace(/^\/+/, "");
}

/** El bucket logico entra en las rutas de firma: si no es un nombre sano, no se firma nada. */
function bucketValido(bucket: string): boolean {
  return /^[a-z0-9][a-z0-9-]{0,62}$/.test(bucket);
}

/**
 * LA URL PUBLICA.
 *
 * Es sincrona a proposito: hoy `getPublicUrl` de Supabase tambien lo es, y las pantallas la usan en
 * medio del render. En R2 la URL publica se arma con la base publica + la clave, sin ninguna firma:
 * justamente por eso este bucket tiene que ser publico-lectura.
 */
export function urlPublica(supabase: ClienteDeAlmacenamiento, bucket: string, camino: string): string {
  if (almacenamientoEnR2()) {
    return `${basePublicaDeR2()}/${claveEnR2(bucket, camino)}`;
  }
  return supabase.storage.from(bucket).getPublicUrl(camino).data.publicUrl;
}

/**
 * LA URL FIRMADA (para los buckets PRIVADOS, como `payment-proofs`).
 *
 * En Supabase se delega en `createSignedUrl`. En R2 la firma la hace el servidor (la clave no puede
 * viajar al navegador), asi que esta funcion pide la URL firmada a la ruta de firma. Ningun bucket
 * privado esta migrado todavia: esta rama existe para que el dia que se migre, la puerta ya este.
 */
export async function urlFirmada(
  supabase: ClienteDeAlmacenamiento,
  bucket: string,
  camino: string,
  segundos: number
): Promise<ResultadoDeUrlFirmada> {
  if (!almacenamientoEnR2()) {
    return supabase.storage.from(bucket).createSignedUrl(camino, segundos);
  }
  try {
    const respuesta = await fetch(RUTA_DE_FIRMA, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ modo: "leer", bucket, camino, segundos })
    });
    const json = (await respuesta.json().catch(() => ({}))) as { url?: string; error?: string };
    if (!respuesta.ok || !json.url) {
      return { data: null, error: { message: json.error || "No se pudo firmar la lectura en R2." } };
    }
    return { data: { signedUrl: json.url }, error: null };
  } catch (fallo) {
    return { data: null, error: { message: fallo instanceof Error ? fallo.message : "No se pudo firmar la lectura." } };
  }
}

/**
 * SUBIR UN ARCHIVO.
 *
 * Sin R2 configurado, esta funcion hace, literalmente, la llamada de hoy:
 * `supabase.storage.from(bucket).upload(...)` con las mismas opciones (incluido el `cacheControl` de un
 * anio y el `upsert`). Con R2, le pide al servidor una URL de subida firmada y hace el PUT contra R2:
 * el archivo NO pasa por Supabase ni por un servidor de la app.
 */
export async function subirArchivo(
  supabase: ClienteDeAlmacenamiento,
  { bucket, camino, archivo, cacheControl = "31536000", contentType, upsert = false }: OpcionesDeSubida
): Promise<ResultadoDeAlmacenamiento> {
  if (!almacenamientoEnR2()) {
    return supabase.storage.from(bucket).upload(camino, archivo, { cacheControl, contentType, upsert });
  }
  if (!bucketValido(bucket)) return { error: { message: `Bucket invalido: ${bucket}` } };
  try {
    const pedido = await fetch(RUTA_DE_FIRMA, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ modo: "subir", bucket, camino, contentType, cacheControl, upsert })
    });
    const json = (await pedido.json().catch(() => ({}))) as { url?: string; error?: string };
    if (!pedido.ok || !json.url) {
      return { error: { message: json.error || "El almacenamiento no entrego una URL de subida." } };
    }
    const subida = await fetch(json.url, {
      method: "PUT",
      headers: contentType ? { "content-type": contentType } : undefined,
      body: archivo
    });
    if (!subida.ok) {
      return { error: { message: `R2 rechazo la subida (${subida.status}).` } };
    }
    return { error: null };
  } catch (fallo) {
    return { error: { message: fallo instanceof Error ? fallo.message : "No se pudo subir el archivo." } };
  }
}

/**
 * BORRAR ARCHIVOS. Misma forma que el `remove([...])` de Supabase. En R2 la baja la ejecuta el servidor
 * con su credencial (la firma de un DELETE tambien vive en la ruta de firma).
 */
export async function borrarArchivos(
  supabase: ClienteDeAlmacenamiento,
  bucket: string,
  caminos: string[]
): Promise<ResultadoDeAlmacenamiento> {
  if (caminos.length === 0) return { error: null };
  if (!almacenamientoEnR2()) {
    return supabase.storage.from(bucket).remove(caminos);
  }
  if (!bucketValido(bucket)) return { error: { message: `Bucket invalido: ${bucket}` } };
  try {
    const respuesta = await fetch(RUTA_DE_FIRMA, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ modo: "borrar", bucket, caminos })
    });
    const json = (await respuesta.json().catch(() => ({}))) as { error?: string };
    if (!respuesta.ok || json.error) {
      return { error: { message: json.error || "El almacenamiento no acepto la baja en R2." } };
    }
    return { error: null };
  } catch (fallo) {
    return { error: { message: fallo instanceof Error ? fallo.message : "No se pudo borrar el archivo." } };
  }
}
