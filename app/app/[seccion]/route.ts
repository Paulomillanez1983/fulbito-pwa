import { NextResponse, type NextRequest } from "next/server";

/**
 * ENLACES CORTOS PARA REDES (21/10/2026).
 *
 * El enlace con UTMs completo medía casi cien caracteres y se veía como un error de la app:
 *   fulbitoarena.com.ar/app?inicio=torneos&utm_source=instagram&utm_medium=post&utm_campaign=…
 *
 * Acá queda uno solo, legible: **fulbitoarena.com.ar/app/torneos**. La atribución no se pierde: el
 * redirect la agrega del lado del servidor, así que la persona ve un enlace limpio y la medición
 * recibe los parámetros igual.
 *
 * No es un acortador ni un cloaker: el destino es público, el mismo para todos y visible en el
 * `Location`. Solo evita ensuciar el pie de la publicación.
 */

const SECCIONES: Record<string, { destino: string; campana: string }> = {
  inicio: { destino: "/app", campana: "inicio" },
  torneos: { destino: "/app?inicio=torneos", campana: "torneos" },
  equipos: { destino: "/app?inicio=equipos", campana: "equipos" },
  profes: { destino: "/app?inicio=profes", campana: "profes" },
  canchas: { destino: "/canchas", campana: "canchas" },
  club: { destino: "/club", campana: "club" }
};

export function GET(request: NextRequest, contexto: { params: Promise<{ seccion: string }> }) {
  return contexto.params.then(({ seccion }) => {
    const clave = (seccion ?? "").toLowerCase();
    const entrada = SECCIONES[clave];

    if (!entrada) {
      return NextResponse.redirect(new URL("/app", request.url), 302);
    }

    const destino = new URL(entrada.destino, request.url);
    /* Atribución del lado del servidor: la campaña puede venir por `?c=` si se quiere diferenciar
       una tanda de otra, y si no, se usa el nombre de la sección. */
    destino.searchParams.set("utm_source", "redes");
    destino.searchParams.set("utm_medium", "post");
    destino.searchParams.set("utm_campaign", request.nextUrl.searchParams.get("c") ?? entrada.campana);

    return NextResponse.redirect(destino, 302);
  });
}
