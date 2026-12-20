import { NextResponse, type NextRequest } from "next/server";

import {
  buscarPersonasConObjetivos,
  duenioDelObjetivo,
  esMesAcreditable,
  esTipoDeObjetivo,
  mensajeDeAcreditacion,
  metadataDeAcreditacion,
  motivoDeAcreditacion,
  motivoMinimoDeAcreditacion,
  motivoValido,
  planParaTipo,
  tituloDeAcreditacion
} from "@/lib/admin-grant";
import { requirePrimaryAdmin } from "@/lib/admin-server";
import { createSupabaseServiceClient } from "@/lib/supabase/server";
import { fulfillApprovedPayment, notifyPaymentReview } from "@/lib/payment-fulfillment";
import type { PaymentRequest } from "@/lib/types";

/**
 * ACREDITARLE UN BENEFICIO A UNA PERSONA, A MANO
 *
 * EL CASO QUE RESUELVE
 *
 * El pago llego y el beneficio no se entrego. Puede haber pasado por Mercado Pago, por
 * transferencia o en efectivo, y la razon por la que no se acredito solo se puede saber mirando:
 * un webhook que no llego, un comprobante que nadie aprobo, una plata que entro a la cuenta y no
 * disparo nada. Lo que no puede pasar es que la persona quede sin lo que pago porque un sistema no
 * se entero.
 *
 * Hasta ahora esto no se podia hacer sin tocar la base: el unico camino para entregar un beneficio
 * exige un pago detras (`account_entitlements.source_payment_request_id`), y no habia forma de
 * crear ese pago desde el panel eligiendo a la persona.
 *
 * POR QUE CREA UN PAGO EN VEZ DE UNA ENTITLEMENT SUELTA
 *
 * La exigencia de que haya un pago detras no es un estorbo: es el registro de por que existe un
 * beneficio que nadie compro. Sin el, cualquier beneficio activo tendria el mismo aspecto que uno
 * pagado, y el dia que haya que explicar de donde salio no habria nada que mirar. Por eso la
 * acreditacion a mano escribe una fila de pago -en cero, porque no se cobra nada nuevo- con el
 * motivo escrito adentro, y despues entrega por el mismo camino que un cobro de verdad.
 *
 * POR QUE NO ES UNA VIA PARA REGALAR BENEFICIOS
 *
 * Tres cosas lo acotan. El plan no lo elige quien llama: sale del catalogo buscando el que
 * corresponde al tipo de objetivo, asi que no se puede acreditar un plan que no exista ni
 * reabrir Tienda PRO, que se saco del catalogo a proposito. Los meses son una lista corta. Y el
 * objetivo tiene que ser de la persona elegida, comprobado con la misma regla que usa el cobro
 * antes de entregar: sin eso quedaria un beneficio colgado sobre algo ajeno, que nadie puede usar
 * y que hace contar una cosa que no paso.
 *
 * QUE QUEDA REGISTRADO
 *
 * Quien lo hizo, cuando, sobre que, por cuantos meses y por que. La verificacion del cobro la hace
 * la persona afuera, en su banco o en Mercado Pago: el sistema no puede comprobarla. Lo unico que
 * puede exigir es que quede escrita.
 *
 * Si la entrega falla, la fila no se pierde ni se borra: queda aprobada y marcada como activacion
 * pendiente, que es el estado que el monitor vigila y que ofrece la accion de reparar en la misma
 * cola de pagos. Un solo lugar donde mirar.
 */

/** Los tipos que se pueden acreditar y con que plan. Es la misma lista que ve la pantalla. */
export async function GET(request: NextRequest) {
  const { supabase, error } = await requirePrimaryAdmin();
  if (error || !supabase) return error;

  const consulta = String(request.nextUrl.searchParams.get("query") || "");
  /*
    LA BUSQUEDA POR CORREO NECESITA LA CLAVE DE SERVICIO.

    `auth.admin.listUsers` solo funciona con la clave de servicio. Con el cliente de sesion fallaba
    en silencio y el admin veia "no hay ninguna persona con ese correo" aunque la cuenta existiera.
    El permiso ya se verifico arriba con `requirePrimaryAdmin()`.
  */
  const lector = createSupabaseServiceClient() ?? supabase;

  /* Si el listado de usuarios falla, se devuelve el motivo en vez de una lista vacía: una búsqueda
     que no encuentra a nadie y una búsqueda rota no pueden verse iguales en pantalla. */
  try {
    const personas = await buscarPersonasConObjetivos(lector, consulta);
    return NextResponse.json({ personas });
  } catch (fallo) {
    return NextResponse.json(
      { personas: [], error: fallo instanceof Error ? fallo.message : "No se pudo buscar." },
      { status: 500 }
    );
  }
}

function rechazo(mensaje: string) {
  return NextResponse.json({ error: mensaje }, { status: 400 });
}

export async function POST(request: NextRequest) {
  const { supabase, userId, error } = await requirePrimaryAdmin();
  if (error || !supabase) return error;

  const body = await request.json();
  const profileId = String(body.profileId || "").trim();
  const tipo = String(body.tipo || "").trim();
  const objetivoId = String(body.objetivoId || "").trim();
  const meses = Number(body.meses);
  const motivo = motivoDeAcreditacion(String(body.motivo || ""));

  if (!profileId) return rechazo("Falta la persona a la que se le acredita.");
  if (!esTipoDeObjetivo(tipo)) return rechazo("Ese tipo de beneficio no existe.");
  const plan = planParaTipo(tipo);
  if (!plan) {
    return rechazo("Ese tipo de beneficio no esta en el catalogo de planes, asi que no se puede acreditar.");
  }
  /* El equipo puede no existir todavia: es el caso de alguien que pago y no se le acredito, o que
     necesita crear su equipo Pro. En ese caso el beneficio queda a nombre de la persona, sin equipo,
     y se engancha cuando el equipo se crea. Para el resto de los tipos el objetivo sigue siendo
     obligatorio. */
  const sinObjetivo = !objetivoId && tipo === "team";
  if (!objetivoId && !sinObjetivo) return rechazo("Falta elegir sobre que se acredita.");
  if (!esMesAcreditable(meses)) return rechazo("Los meses tienen que ser 1, 3, 6 o 12.");
  if (!motivoValido(motivo)) {
    return rechazo(
      `Escribi el motivo de la acreditacion, con al menos ${motivoMinimoDeAcreditacion} caracteres: es el registro de que el cobro se verifico.`
    );
  }

  /*
    SI YA LO TIENE, SE DICE Y NO SE REGISTRA NADA (21/10/2026).

    El credito sin equipo es para alguien que todavia no puede crear su equipo Pro. Si esa persona ya
    tiene Equipo Pro vigente, no hay nada que otorgar: antes se creaba un pago aprobado que despues no
    entregaba nada y la pantalla terminaba diciendo "el pago quedo registrado, pero la entrega fallo",
    que es confuso y ademas deja basura en el historial.
  */
  if (sinObjetivo) {
    const { data: vigente } = await supabase
      .from("account_entitlements")
      .select("expires_at")
      .eq("owner_id", profileId)
      .eq("plan_code", plan.code)
      .gt("expires_at", new Date().toISOString())
      .limit(1);
    if (vigente?.length) {
      const vence = vigente[0].expires_at
        ? new Date(vigente[0].expires_at).toLocaleDateString("es-AR", { day: "2-digit", month: "2-digit", year: "numeric" })
        : null;
      return rechazo(
        `Ya tiene ${plan.title} activo${vence ? ` hasta el ${vence}` : ""}. No hace falta acreditarlo de nuevo.`
      );
    }
  }

  // El objetivo tiene que ser de la persona elegida. Es la misma comprobacion que hace el cobro
  // antes de entregar: sin esto quedaria un beneficio sobre algo ajeno.
  const objetivo = sinObjetivo
    ? { ownerId: profileId, nombre: "equipo por crear" }
    : await duenioDelObjetivo(supabase, tipo, objetivoId);
  if (!objetivo) return rechazo("Ese equipo, torneo, campana, cancha o profesor no existe.");
  if (objetivo.ownerId !== profileId) {
    return rechazo("Eso no es de la persona elegida. Elegi un beneficio suyo.");
  }

  const { data: persona, error: personaError } = await supabase
    .from("profiles")
    .select("id")
    .eq("id", profileId)
    .maybeSingle();
  if (personaError) return rechazo(personaError.message);
  if (!persona) return rechazo("No se encontro la persona.");

  const ahora = new Date().toISOString();

  /*
   * SE ESCRIBE CON LA CLAVE DE SERVICIO, NO CON LA SESION DEL ADMIN.
   *
   * La fila que se crea es un pago a nombre de OTRA persona: `requester_id` es la persona elegida, no el
   * admin que acredita. Y la politica de la tabla solo deja crear pagos PROPIOS:
   *
   *   "users can create own payment requests" ... with check (requester_id = auth.uid())
   *
   * Con la sesion del admin eso no se cumple nunca -el id del admin no es el de la persona acreditada-, asi
   * que el formulario devolvia "new row violates row-level security policy for table payment_requests" y
   * NINGUNA acreditacion a mano podia entrar. Sin acreditar no hay Equipo Pro; sin Equipo Pro no hay fotos
   * de jugador; y sin fotos, ni la ficha ni la card del gol las pueden mostrar.
   *
   * El permiso ya se verifico antes con `requirePrimaryAdmin()` -y el objetivo y su duenio tambien-. Lo que
   * faltaba era el permiso de ESCRITURA sobre una fila ajena, que es exactamente lo que da esta clave.
   *
   * Es el mismo camino que ya usan otras rutas de admin que escriben en nombre de otros
   * (`api/admin/escudos`, `api/admin/stream-safety/review`).
   */
  const escritor = createSupabaseServiceClient();
  if (!escritor) {
    return rechazo("Falta la clave de servicio para poder acreditar. Avisale al administrador tecnico.");
  }

  const { data: creado, error: insertError } = await escritor
    .from("payment_requests")
    .insert({
      requester_id: profileId,
      plan_code: plan.code,
      target_type: tipo,
      /* El panel manda cadena vacía cuando no hay objetivo. Postgres la rechaza como uuid: va null. */
      target_id: objetivoId ? objetivoId : null,
      title: tituloDeAcreditacion(plan, objetivo.nombre),
      // Cero: no se cobra nada nuevo. La plata que esto representa entro por afuera y esta
      // verificada a mano, y el registro de esa verificacion es el motivo.
      amount: 0,
      status: "approved",
      payment_provider: "manual",
      admin_note: `Acreditado a mano: ${motivo}`,
      metadata: metadataDeAcreditacion({ adminId: userId, ahora, meses, motivo, plan }),
      reviewed_by: userId,
      reviewed_at: ahora
    })
    .select()
    .single();

  if (insertError) return rechazo(insertError.message);

  const pago = creado as PaymentRequest;

  try {
    await fulfillApprovedPayment({ existing: pago, reviewerId: userId, supabase });
  } catch (falla) {
    // La entrega fallo. La fila queda aprobada y sin beneficio: si quedara asi nomás, seria plata
    // -o trabajo- sin entregar y sin ninguna señal. Marcada como activacion pendiente cae en el
    // monitor y en la cola, donde ya existe la accion de reintentar la entrega.
    const detalle = falla instanceof Error ? falla.message : "No se pudo entregar el beneficio.";
    // Tambien con la clave de servicio: se esta marcando una fila ajena, la misma razon que arriba.
    const { data: roto } = await escritor
      .from("payment_requests")
      .update({
        provider_status: "approved_activation_pending",
        admin_note: `Acreditado a mano: ${motivo}. La entrega fallo: ${detalle}`
      })
      .eq("id", pago.id)
      .select()
      .single();

    return NextResponse.json(
      {
        request: (roto ?? pago) as PaymentRequest,
        error: `El pago quedo registrado pero la entrega fallo: ${detalle} La fila quedo en la cola de pagos con la accion de acreditar el beneficio.`
      },
      { status: 400 }
    );
  }

  // El aviso va despues de entregar y no puede deshacer la entrega: el beneficio ya esta dado.
  const cuerpo = mensajeDeAcreditacion({ meses, objetivoNombre: objetivo.nombre, planLabel: plan.title });
  let aviso = null;
  try {
    aviso = await notifyPaymentReview({
      existing: pago,
      messageBody: cuerpo,
      reviewerId: userId,
      status: "approved",
      supabase
    });
  } catch {
    aviso = null;
  }

  // Hasta cuando vale: se lee despues de entregar, porque el otorgamiento extiende desde lo que
  // ya habia (una acreditacion sobre un beneficio vigente suma meses, no los reinicia).
  /* Sin objetivo (equipo sin equipo todavia) no hay fila que buscar: comparar un uuid contra ""
     hacia fallar la consulta en silencio y la confirmacion nunca mostraba el vencimiento. */
  const { data: entitlement } = objetivoId
    ? await supabase
        .from("account_entitlements")
        .select("expires_at")
        .eq("owner_id", profileId)
        .eq("plan_code", plan.code)
        .eq("target_type", tipo)
        .eq("target_id", objetivoId)
        .maybeSingle()
    : { data: null };

  return NextResponse.json({
    request: pago,
    message: aviso,
    acreditado: {
      /* El id del pago es lo que permite deshacer desde la misma tarjeta: ver /grants/reverse. */
      pagoId: pago.id,
      meses,
      planCode: plan.code,
      planTitle: plan.title,
      objetivo: objetivo.nombre,
      tipo,
      venceEl: entitlement?.expires_at ?? null
    }
  });
}
