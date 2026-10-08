import { NextResponse, type NextRequest } from "next/server";
import { createHash, createHmac } from "node:crypto";

import { createSupabaseServerClient } from "@/lib/supabase/server";

/*
 * LA RUTA QUE FIRMA LAS OPERACIONES CONTRA R2 (08/10/2026).
 *
 * ---------------------------------------------------------------------------
 * POR QUE ESTA ACA Y NO EN EL NAVEGADOR
 * ---------------------------------------------------------------------------
 *
 * Las credenciales de Cloudflare R2 (access key y secret) NO PUEDEN viajar al navegador: cualquiera que
 * abra las herramientas del desarrollador se las llevaria y podria escribir o borrar en el bucket. Por
 * eso la firma vive del lado del servidor y el navegador solo recibe una URL ya firmada y con
 * vencimiento.
 *
 * `lib/almacenamiento.ts` llama a esta ruta SOLO cuando `NEXT_PUBLIC_R2_PUBLIC_BASE_URL` esta cargada.
 * Sin las credenciales de servidor, la app entera sigue usando Supabase Storage como hoy y esta ruta
 * nunca se toca.
 *
 * ---------------------------------------------------------------------------
 * QUE HACE
 * ---------------------------------------------------------------------------
 *
 *   modo "subir"  -> URL firmada (PUT) para subir un archivo directo a R2 desde el navegador.
 *   modo "leer"   -> URL firmada (GET) para leer un objeto de un bucket PRIVADO. Hoy ningun bucket
 *                    privado (`payment-proofs`) esta migrado: la rama existe para cuando toque.
 *   modo "borrar" -> borra los objetos pedidos, con la credencial del servidor.
 *
 * El bucket logico (`tournament-media`, `venue-photos`...) es un PREFIJO adentro de un solo bucket
 * fisico de R2 (`R2_BUCKET`). Asi la migracion con rclone es "copiar la carpeta tournament-media" y no
 * hay que crear un bucket por cada bucket de Supabase.
 *
 * ---------------------------------------------------------------------------
 * ESTADO: ESCRITO, SIN PROBAR CONTRA R2
 * ---------------------------------------------------------------------------
 *
 * No hay credenciales de R2 para probar el camino completo. La rama de Supabase -la que esta activa- ya
 * esta probada por las compuertas; esta ruta solo se ejecuta el dia que el dueño cargue las credenciales.
 * Antes de confiar en ella hay que hacer UNA subida real de portada y mirar el objeto en el panel de R2.
 */

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/* Solo estos buckets pueden firmarse: nadie firma contra un bucket que no sea de Fulbito. */
const BUCKETS_PERMITIDOS = new Set([
  "tournament-media",
  "venue-photos",
  "team-badges",
  "player-photos",
  "ad-assets",
  "payment-proofs",
  "store-photos",
  "store-products",
  "professor-photos"
]);

type Pedido =
  | { modo: "subir"; bucket: string; camino: string; contentType?: string; cacheControl?: string; upsert?: boolean }
  | { modo: "leer"; bucket: string; camino: string; segundos?: number }
  | { modo: "borrar"; bucket: string; caminos: string[] };

function credencialesDeR2(): { endpoint: string; region: string; bucket: string; accessKey: string; secretKey: string } | null {
  const endpoint = (process.env.R2_ENDPOINT ?? "").trim();
  const bucket = (process.env.R2_BUCKET ?? "").trim();
  const accessKey = (process.env.R2_ACCESS_KEY_ID ?? "").trim();
  const secretKey = (process.env.R2_SECRET_ACCESS_KEY ?? "").trim();
  const region = (process.env.R2_REGION ?? "auto").trim() || "auto";
  if (!endpoint || !bucket || !accessKey || !secretKey) return null;
  return { endpoint, region, bucket, accessKey, secretKey };
}

function hmac(clave: Buffer | string, datos: string): Buffer {
  return createHmac("sha256", clave).update(datos, "utf8").digest();
}

function sha256Hex(datos: string): string {
  return createHash("sha256").update(datos, "utf8").digest("hex");
}

/** El nombre del objeto en R2: el bucket logico es el primer tramo de la clave. */
function claveDeR2(bucket: string, camino: string): string {
  return `${bucket}/${camino}`.replace(/^\/+/, "");
}

/** Nada de ".." ni de tramos vacios: una clave armada a mano no puede salirse de su prefijo. */
function caminoValido(camino: string): boolean {
  if (!camino || camino.length > 1024) return false;
  const tramos = camino.split("/");
  return tramos.every((tramo) => tramo.length > 0 && tramo !== "." && tramo !== "..");
}

/**
 * LA FIRMA POR URL (AWS Signature Version 4, en su forma firmada-por-consulta).
 *
 * R2 habla el protocolo S3, asi que la firma es la de siempre. Se firma SOLO el header `host` y el
 * cuerpo se declara `UNSIGNED-PAYLOAD`, que es la forma estandar de las URLs pre-firmadas: el cliente
 * no necesita conocer la clave ni recalcular ningun hash del contenido.
 */
function firmarUrl({
  metodo,
  endpoint,
  region,
  bucket,
  clave,
  accessKey,
  secretKey,
  segundos
}: {
  metodo: "GET" | "PUT" | "DELETE";
  endpoint: string;
  region: string;
  bucket: string;
  clave: string;
  accessKey: string;
  secretKey: string;
  segundos: number;
}): string {
  const url = new URL(endpoint);
  const host = url.host;
  const ahora = new Date();
  const amzDate = ahora.toISOString().replace(/[:-]|\.\d{3}/g, "");
  const dateStamp = amzDate.slice(0, 8);
  const credentialScope = `${dateStamp}/${region}/s3/aws4_request`;
  const uriCanonica = `/${bucket}/${clave.split("/").map(encodeURIComponent).join("/")}`;

  const parametros: Array<[string, string]> = [
    ["X-Amz-Algorithm", "AWS4-HMAC-SHA256"],
    ["X-Amz-Credential", `${accessKey}/${credentialScope}`],
    ["X-Amz-Date", amzDate],
    ["X-Amz-Expires", String(Math.max(1, Math.min(segundos, 604800)))],
    ["X-Amz-SignedHeaders", "host"]
  ];
  const consultaCanonica = parametros
    .slice()
    .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
    .map(([clave_, valor]) => `${encodeURIComponent(clave_)}=${encodeURIComponent(valor)}`)
    .join("&");

  const pedidoCanonico = [
    metodo,
    uriCanonica,
    consultaCanonica,
    `host:${host}\n`,
    "host",
    "UNSIGNED-PAYLOAD"
  ].join("\n");

  const paraFirmar = ["AWS4-HMAC-SHA256", amzDate, credentialScope, sha256Hex(pedidoCanonico)].join("\n");
  const kFecha = hmac(`AWS4${secretKey}`, dateStamp);
  const kRegion = hmac(kFecha, region);
  const kServicio = hmac(kRegion, "s3");
  const kFirma = hmac(kServicio, "aws4_request");
  const firma = createHmac("sha256", kFirma).update(paraFirmar, "utf8").digest("hex");

  return `${url.origin}${uriCanonica}?${consultaCanonica}&X-Amz-Signature=${firma}`;
}

export async function POST(request: NextRequest) {
  /*
   * PRIMERO LA PUERTA: hace falta una sesion. Firmar una subida es escribir en el almacenamiento, asi
   * que no puede hacerlo alguien sin cuenta.
   */
  const supabase = await createSupabaseServerClient();
  if (!supabase) {
    return NextResponse.json({ error: "El almacenamiento no esta configurado." }, { status: 503 });
  }
  const { data: sesion } = await supabase.auth.getUser();
  if (!sesion?.user) {
    return NextResponse.json({ error: "Hace falta una sesion para usar el almacenamiento." }, { status: 401 });
  }

  const credenciales = credencialesDeR2();
  if (!credenciales) {
    /*
     * El navegador solo llega aca si `NEXT_PUBLIC_R2_PUBLIC_BASE_URL` esta cargada. Si ademas faltan las
     * credenciales de servidor, la configuracion esta a medias y hay que decirlo, no fallar en silencio.
     */
    return NextResponse.json(
      { error: "R2 esta a medio configurar: falta R2_ENDPOINT, R2_BUCKET, R2_ACCESS_KEY_ID o R2_SECRET_ACCESS_KEY." },
      { status: 503 }
    );
  }

  const pedido = (await request.json().catch(() => null)) as Pedido | null;
  if (!pedido || !pedido.bucket || !BUCKETS_PERMITIDOS.has(pedido.bucket)) {
    return NextResponse.json({ error: "Pedido de almacenamiento invalido." }, { status: 400 });
  }

  if (pedido.modo === "borrar") {
    const caminos = Array.isArray(pedido.caminos) ? pedido.caminos.filter((c) => typeof c === "string" && caminoValido(c)) : [];
    if (caminos.length === 0) return NextResponse.json({ error: "Nada para borrar." }, { status: 400 });
    for (const camino of caminos) {
      const url = firmarUrl({
        metodo: "DELETE",
        endpoint: credenciales.endpoint,
        region: credenciales.region,
        bucket: credenciales.bucket,
        clave: claveDeR2(pedido.bucket, camino),
        accessKey: credenciales.accessKey,
        secretKey: credenciales.secretKey,
        segundos: 120
      });
      const borrado = await fetch(url, { method: "DELETE" });
      /* Un 404 no es un error: el objeto ya no estaba. */
      if (!borrado.ok && borrado.status !== 404) {
        return NextResponse.json({ error: `R2 no acepto la baja (${borrado.status}).` }, { status: 502 });
      }
    }
    return NextResponse.json({ ok: true });
  }

  if (!caminoValido(pedido.camino)) {
    return NextResponse.json({ error: "Camino de archivo invalido." }, { status: 400 });
  }

  if (pedido.modo === "leer") {
    const url = firmarUrl({
      metodo: "GET",
      endpoint: credenciales.endpoint,
      region: credenciales.region,
      bucket: credenciales.bucket,
      clave: claveDeR2(pedido.bucket, pedido.camino),
      accessKey: credenciales.accessKey,
      secretKey: credenciales.secretKey,
      segundos: pedido.segundos && pedido.segundos > 0 ? pedido.segundos : 600
    });
    return NextResponse.json({ url });
  }

  /* modo "subir": la URL de PUT. Las cabeceras firmadas son solo `host`, asi que el navegador puede
     mandar el Content-Type sin romper la firma. */
  const url = firmarUrl({
    metodo: "PUT",
    endpoint: credenciales.endpoint,
    region: credenciales.region,
    bucket: credenciales.bucket,
    clave: claveDeR2(pedido.bucket, pedido.camino),
    accessKey: credenciales.accessKey,
    secretKey: credenciales.secretKey,
    segundos: 900
  });
  return NextResponse.json({ url });
}
