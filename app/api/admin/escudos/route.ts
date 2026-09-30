import { NextResponse, type NextRequest } from "next/server";

import { requirePrimaryAdmin } from "@/lib/admin-server";
import { crearEscudoSvg, esEscudoGenerado } from "@/lib/escudo-generado";
import { createSupabaseServiceClient } from "@/lib/supabase/server";

/**
 * GENERA Y VINCULA LOS ESCUDOS DE LOS EQUIPOS QUE NO TIENEN NINGUNO.
 *
 * Por que existe: en la base hay 42 equipos y CERO escudos cargados. El escudo, ademas, es una funcion
 * de Equipo Pro y lo sube el DUENO del equipo (`components/arena-actions.tsx`, campo "Escudo del
 * equipo"), asi que los 18 equipos del Torneo Provincial -que no tienen dueno, los cargo la
 * administracion- no tenian NINGUNA forma de tener escudo: el sorteo los mostraba con el escudo
 * generico del tablero y el torneo se veia sin identidad.
 *
 * Esto cierra esa puerta desde el lado del servidor, que es donde corresponde:
 *   - genera el escudo por codigo (`lib/escudo-generado.ts`), asi que sirve para cualquier equipo,
 *     incluso los que todavia no existen;
 *   - lo sube al almacenamiento con la clave de servicio (el bucket espera carpetas por usuario, que
 *     un equipo sin dueno no tiene);
 *   - y deja el equipo apuntando a el (`badge_url`, `badge_icon_url` y `badge_card_url`), que es lo
 *     que ya leen el sorteo, el tablero, las cartas y los enlaces de WhatsApp.
 *
 * NUNCA pisa un escudo ya cargado: si el equipo tiene uno -propio o subido por su dueno-, se saltea. El
 * escudo generado es el piso, no el techo.
 */
export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const BUCKET = "team-badges";
/** Una carpeta propia, para saber de un vistazo que estos escudos los genero Fulbito. */
const CARPETA = "escudos-generados";

type FilaDeEquipo = {
  id: string;
  name: string | null;
  short_name: string | null;
  primary_color: string | null;
  badge_url: string | null;
};

export async function POST(request: NextRequest) {
  const admin = await requirePrimaryAdmin();
  if (admin.error) return admin.error;

  const escritor = createSupabaseServiceClient();
  if (!escritor) {
    return NextResponse.json({ error: "No hay clave de servicio configurada: no se puede subir el escudo." }, { status: 500 });
  }

  let cuerpo: { teamIds?: unknown; forzar?: unknown } = {};
  try {
    cuerpo = (await request.json()) as { teamIds?: unknown; forzar?: unknown };
  } catch {
    // Sin cuerpo va todo: es el caso normal (el boton del panel).
    cuerpo = {};
  }
  const pedidos = Array.isArray(cuerpo.teamIds)
    ? cuerpo.teamIds.filter((id): id is string => typeof id === "string" && id.trim().length > 0)
    : [];
  /*
   * `forzar` vuelve a generar el escudo... pero SOLO si el que hay lo genero Fulbito (`/escudos-generados/`).
   * Nunca pisa el escudo que subio un club: ese es suyo y manda. Sin este limite, un `forzar` distraido
   * borraria el escudo oficial de un equipo que lo pago.
   */
  const forzar = cuerpo.forzar === true;

  let consulta = escritor.from("teams").select("id,name,short_name,primary_color,badge_url").order("name");
  if (pedidos.length) consulta = consulta.in("id", pedidos);

  const { data, error } = await consulta;
  if (error) return NextResponse.json({ error: error.message }, { status: 400 });

  const filas = (data ?? []) as FilaDeEquipo[];
  const generados: string[] = [];
  const salteados: string[] = [];
  const fallados: { id: string; motivo: string }[] = [];

  for (const fila of filas) {
    const escudoActual = (fila.badge_url ?? "").trim();
    if (escudoActual && !(forzar && esEscudoGenerado(escudoActual))) {
      salteados.push(fila.id);
      continue;
    }

    const escudo = crearEscudoSvg({
      nombre: fila.name ?? "Equipo",
      shortName: fila.short_name,
      color: fila.primary_color
    });

    // Siempre el mismo camino por equipo, con `upsert`: si se corre dos veces, no se acumulan copias.
    const ruta = `${CARPETA}/${fila.id}.svg`;
    const { error: subida } = await escritor.storage.from(BUCKET).upload(ruta, escudo.svg, {
      cacheControl: "31536000",
      contentType: "image/svg+xml",
      upsert: true
    });
    if (subida) {
      fallados.push({ id: fila.id, motivo: subida.message });
      continue;
    }

    const publica = escritor.storage.from(BUCKET).getPublicUrl(ruta).data.publicUrl;
    const { error: guardado } = await escritor
      .from("teams")
      .update({ badge_url: publica, badge_icon_url: publica, badge_card_url: publica })
      .eq("id", fila.id);
    if (guardado) {
      fallados.push({ id: fila.id, motivo: guardado.message });
      continue;
    }

    generados.push(fila.id);
  }

  return NextResponse.json({
    ok: true,
    revisados: filas.length,
    generados: generados.length,
    salteados: salteados.length,
    fallados
  });
}
