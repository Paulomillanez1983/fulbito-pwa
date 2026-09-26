import { NextResponse, type NextRequest } from "next/server";
import { createSupabaseServerClient, createSupabaseServiceClient } from "@/lib/supabase/server";

/**
 * BORRAR LA CUENTA, DE VERDAD
 *
 * POR QUE EXISTE ESTE ENDPOINT
 *
 * Google Play no acepta una app que deja crear cuenta si no deja borrarla. La politica lo pide
 * con dos formas a la vez: una ruta adentro de la app para pedir el borrado, y una direccion
 * publica que explique el proceso. Hasta ahora Fulbito solo tenia un pedido manual por soporte,
 * que es exactamente lo que la politica NO acepta como unico camino.
 *
 * LAS TRES DECISIONES QUE IMPORTAN
 *
 * 1. BORRA EL USUARIO QUE PIDE, Y SOLO ESE. La sesion se resuelve con las cookies de quien
 *    llama, y el id sale de ahi. Nunca llega por el cuerpo del pedido: si se pudiera mandar un
 *    id, cualquiera con una cuenta borraria la de otro.
 *
 * 2. PIDE UNA CONFIRMACION ESCRITA. Es un boton que no se deshace. Un POST accidental, un
 *    reintento del navegador o un doble toque no pueden alcanzar para borrar una cuenta.
 *
 * 3. LA CLAVE DE SERVICIO SE USA SOLO PARA EL BORRADO. El resto del endpoint trabaja con la
 *    sesion de la persona. La clave de servicio puede tocar cualquier cuenta: se usa una vez,
 *    sobre un id ya verificado, y no se guarda en ningun lado.
 *
 * QUE SE BORRA Y QUE SE CONSERVA
 *
 * La cuenta de auth se borra, y 23 claves foraneas cuelgan de ella en cascada: perfil, roles,
 * plantel, ficha de jugador, beneficios, avisos, mensajes de soporte, pedidos de pago, opinion
 * publicada, constancia legal y demas. Los archivos viven aparte, en Storage, asi que se borran a
 * mano: cada uno escribe en una carpeta que lleva su id (ver `uploadPhoto` en lib/photo-upload.ts),
 * y esa carpeta es la que se vacia.
 *
 * Los comprobantes de pago SI se borran, y no por descuido: `payment_requests` y
 * `payment_messages` caen en cascada, asi que la fila que referencia el archivo se va igual. Dejar
 * el archivo seria dejar un comprobante suelto que ya nadie puede explicar. Se borra todo junto.
 *
 * Lo que sobrevive son las otras 46 claves, que son `on delete set null`: equipos, canchas,
 * tiendas, torneos, publicaciones y las columnas de auditoria. Sobreviven a proposito -un torneo
 * barrial no puede desaparecer porque su organizador se fue- y quedan sin nombre. Eso esta
 * escrito en la pagina publica, porque es justo el detalle que un revisor va a buscar.
 */

/** Los buckets donde cada persona escribe dentro de su propia carpeta, nombrada con su id. */
const BUCKETS_POR_USUARIO = ["player-photos", "team-badges", "venue-photos", "store-photos", "payment-proofs"];

/** La palabra exacta que hay que mandar para que el borrado siga. */
const CONFIRMACION = "ELIMINAR";

export async function POST(request: NextRequest) {
  const supabase = await createSupabaseServerClient();
  if (!supabase) return NextResponse.json({ error: "Supabase no esta configurado." }, { status: 500 });

  const { data: auth, error: authError } = await supabase.auth.getUser();
  if (authError || !auth.user) {
    return NextResponse.json({ error: "Entra con Google para borrar tu cuenta." }, { status: 401 });
  }

  const payload = (await request.json().catch(() => ({}))) as { confirmacion?: string };
  if (payload.confirmacion !== CONFIRMACION) {
    return NextResponse.json(
      { error: `Para borrar la cuenta hay que confirmar. Manda {"confirmacion":"${CONFIRMACION}"}.` },
      { status: 400 }
    );
  }

  const admin = createSupabaseServiceClient();
  if (!admin) {
    return NextResponse.json({ error: "Falta la clave de servicio del servidor." }, { status: 500 });
  }

  const userId = auth.user.id;

  /*
    Los archivos primero, y la cuenta despues. Al reves no se podria: una vez borrada la cuenta
    se pierde la sesion, y quedarian fotos sueltas en un bucket publico, sin nadie que las
    reclame. Se borran antes, aunque el borrado de la cuenta falle.

    Si un bucket falla, el borrado de la cuenta NO se frena: la prioridad es que la cuenta se
    vaya. Lo que se logro borrar se devuelve en la respuesta, asi que un fallo aca se puede ver
    en vez de suponerse.
  */
  const archivos: string[] = [];
  for (const bucket of BUCKETS_POR_USUARIO) {
    try {
      const { data: listado } = await admin.storage.from(bucket).list(userId, { limit: 1000 });
      const nombres = (listado ?? []).map((item) => `${userId}/${item.name}`);
      if (!nombres.length) continue;
      const { error: removeError } = await admin.storage.from(bucket).remove(nombres);
      if (!removeError) archivos.push(`${bucket}: ${nombres.length}`);
    } catch {
      // Un bucket que no contesta no puede impedir que la cuenta se borre.
    }
  }

  const { error: deleteError } = await admin.auth.admin.deleteUser(userId);
  if (deleteError) {
    return NextResponse.json(
      {
        error: deleteError.message,
        archivosBorrados: archivos,
        ayuda: "La cuenta no se pudo borrar. Escribi a soporte para terminarlo a mano."
      },
      { status: 400 }
    );
  }

  return NextResponse.json({ borrada: true, archivosBorrados: archivos });
}
