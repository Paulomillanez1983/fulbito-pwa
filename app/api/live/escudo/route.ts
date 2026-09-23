import { NextResponse, type NextRequest } from "next/server";

/**
 * Sirve los escudos de los equipos desde NUESTRA direccion.
 *
 * Por que existe: el escudo vive en el almacenamiento (otro dominio). Si el canvas de la transmision
 * dibujara una imagen de otro dominio, el navegador "marca" el canvas y **prohibe transmitirlo**: se
 * caeria toda la transmision. Pasandolo por aca, la imagen es del mismo dominio y el canvas queda limpio.
 *
 * Solo se permite traer archivos de nuestro almacenamiento: no es un proxy abierto.
 */
export const dynamic = "force-dynamic";

const almacenamiento = /\.supabase\.co$/i;

export async function GET(request: NextRequest) {
  const pedido = request.nextUrl.searchParams.get("url") ?? "";

  let destino: URL;
  try {
    destino = new URL(pedido);
  } catch {
    return new NextResponse("Escudo inválido.", { status: 400 });
  }

  if (destino.protocol !== "https:" || !almacenamiento.test(destino.hostname) || !destino.pathname.startsWith("/storage/v1/object/public/")) {
    return new NextResponse("Solo escudos del almacenamiento de Fulbito.", { status: 403 });
  }

  try {
    const respuesta = await fetch(destino, { cache: "no-store" });
    if (!respuesta.ok) return new NextResponse("No se pudo traer el escudo.", { status: 502 });
    const datos = await respuesta.arrayBuffer();
    return new NextResponse(datos, {
      headers: {
        "Content-Type": respuesta.headers.get("content-type") ?? "image/png",
        "Cache-Control": "public, max-age=86400"
      }
    });
  } catch {
    return new NextResponse("No se pudo traer el escudo.", { status: 502 });
  }
}
