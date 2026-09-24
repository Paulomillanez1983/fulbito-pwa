"use server";

import { revalidatePath } from "next/cache";

import { createSupabaseServerClient } from "@/lib/supabase/server";

/**
 * Responder una invitacion.
 *
 * POR QUE ES UNA ACCION DEL SERVIDOR Y NO UN INSERT DEL CLIENTE
 * La fila de `user_invites` no tiene politica de escritura: la unica puerta es
 * `respond_user_invite`, que exige sesion, valida que la invitacion siga pendiente y
 * no vencida, y toma el invitado de `auth.uid()`. Si el cliente pudiera escribir la
 * tabla, cualquiera se aceptaria invitaciones ajenas con un update.
 *
 * El codigo es la credencial (quien recibio el aviso es quien lo tiene). El email es
 * solo la direccion a la que le avisamos: por eso la respuesta no exige que la cuenta
 * de Google sea la misma casilla que escribio quien invito.
 */

export type InviteResult = {
  ok: boolean;
  /** `accepted` o `declined` cuando salio bien. */
  status?: string;
  message: string;
};

export async function responderInvitacion(code: string, accept: boolean): Promise<InviteResult> {
  const limpio = (code || "").trim().toLowerCase();
  if (!limpio) return { ok: false, message: "Falta el codigo de la invitacion." };

  const supabase = await createSupabaseServerClient();
  if (!supabase) return { ok: false, message: "Fulbito no esta configurado en este entorno." };

  const { data: sesion } = await supabase.auth.getUser();
  if (!sesion?.user) {
    return { ok: false, message: "Entra con tu cuenta para responder la invitacion." };
  }

  const { data, error } = await supabase.rpc("respond_user_invite", {
    invite_code: limpio,
    accept
  });

  if (error) {
    // Los mensajes que levanta la funcion ya estan en castellano y explican que paso.
    // Cualquier otro error se responde generico a proposito: el detalle de la base no
    // le sirve a la persona y puede contar de mas.
    const propio = /invitacion|Entra con tu cuenta/i.test(error.message || "");
    return {
      ok: false,
      message: propio ? error.message : "No se pudo responder la invitacion. Probá de nuevo en un rato."
    };
  }

  const fila = Array.isArray(data) ? (data[0] as { invite_status?: string } | undefined) : undefined;

  revalidatePath(`/i/${limpio}`);

  return {
    ok: true,
    status: fila?.invite_status,
    message: accept ? "Listo, quedaste dentro." : "Le avisamos a quien te invito."
  };
}
