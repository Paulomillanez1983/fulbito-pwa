import type { Metadata } from "next";
import Link from "next/link";
import { CalendarClock, LogIn, Ticket, TriangleAlert } from "lucide-react";

import { InviteResponse } from "@/components/invite-response";
import { inviteKindLabel } from "@/lib/notifications/templates";
import { createSupabaseServerClient, createSupabaseServiceClient } from "@/lib/supabase/server";

/**
 * La pagina donde aterriza una invitacion.
 *
 * POR QUE EXISTE Y POR QUE ES LA PIEZA QUE FALTABA
 * Todo el sistema de invitaciones ya funcionaba: se crea la invitacion, se encola el
 * aviso, sale el mail con el link. Pero el link no llevaba a ningun lado. No es un
 * detalle: quien invita NO tiene la app instalada del otro lado — no tiene cuenta, no
 * tiene push, no tiene campanita. Lo unico que recibe es el mail, y el mail sirve
 * exactamente para una cosa: que toque y entre.
 *
 * POR QUE SE LEE CON EL CLIENTE DE SERVICIO
 * Quien abre esto puede no tener sesion (es el caso normal). Las politicas de fila de
 * `user_invites` dejan leer lo propio a alguien con sesion, y sin sesion no hay
 * "propio": la lectura fallaria y la invitacion seria invisible para quien la recibe.
 * Aca el CODIGO es la credencial, y quien lo tiene es quien fue invitado.
 *
 * LO QUE ESTA PAGINA NUNCA MUESTRA
 * El email al que se mando la invitacion. El link se reenvia por WhatsApp y queda en
 * el historial de un grupo: mostrar la casilla que escribio quien invito convertiria
 * un link reenviado en la direccion de otra persona. Tampoco se dice si esa casilla
 * tiene cuenta: eso es un oraculo para averiguar quien esta registrado en Fulbito.
 *
 * NO SE INDEXA. Un codigo de invitacion publicado en Google es una invitacion abierta
 * a cualquiera, para siempre, y de eso no se vuelve.
 */

export const dynamic = "force-dynamic";
export const revalidate = 0;

export const metadata: Metadata = {
  title: "Invitacion | Fulbito Arena",
  description: "Te invitaron a sumarte a Fulbito.",
  robots: { index: false, follow: false }
};

type InviteRow = {
  id: string;
  code: string;
  kind: string;
  status: string;
  message: string | null;
  expires_at: string;
  inviter_id: string;
  team_id: string | null;
  tournament_id: string | null;
};

/**
 * Carga la invitacion por codigo.
 *
 * El `select` es explicito y NO incluye la casilla del invitado: pedirla seria la
 * forma mas facil de que termine impresa en una pantalla que se reenvia por WhatsApp.
 * Hay un test que compara esta lista de columnas, asi que agregarla ahi tambien falla.
 */
async function cargarInvitacion(code: string) {
  const supabase = createSupabaseServiceClient();
  if (!supabase) return { invite: null as InviteRow | null, inviter: "", destino: "" };

  const { data } = await supabase
    .from("user_invites")
    .select("id,code,kind,status,message,expires_at,inviter_id,team_id,tournament_id")
    .eq("code", code.trim().toLowerCase())
    .maybeSingle();

  const invite = (data as InviteRow | null) ?? null;
  if (!invite) return { invite: null, inviter: "", destino: "" };

  const { data: perfil } = await supabase
    .from("profiles")
    .select("display_name")
    .eq("id", invite.inviter_id)
    .maybeSingle();

  // El nombre del equipo o del torneo, para que el aviso diga a que la estan invitando.
  // Se busca en el que corresponda segun el tipo y no se piden los dos siempre.
  let destino = "";
  if (invite.team_id) {
    const { data: equipo } = await supabase.from("teams").select("name").eq("id", invite.team_id).maybeSingle();
    destino = ((equipo as { name?: string } | null)?.name || "").trim();
  }
  if (!destino && invite.tournament_id) {
    const { data: torneo } = await supabase.from("tournaments").select("name").eq("id", invite.tournament_id).maybeSingle();
    destino = ((torneo as { name?: string } | null)?.name || "").trim();
  }

  return {
    invite,
    inviter: ((perfil as { display_name?: string } | null)?.display_name || "").trim() || "Alguien de Fulbito",
    destino
  };
}

function vencida(invite: InviteRow) {
  const fin = new Date(invite.expires_at).getTime();
  return Number.isFinite(fin) && fin <= Date.now();
}

function fechaCorta(value: string) {
  const fecha = new Date(value);
  if (!Number.isFinite(fecha.getTime())) return "";
  return fecha.toLocaleDateString("es-AR", { day: "2-digit", month: "2-digit" });
}

export default async function InvitePage({ params }: { params: Promise<{ code: string }> }) {
  const { code } = await params;
  const { invite, inviter, destino } = await cargarInvitacion(code);

  const supabase = await createSupabaseServerClient();
  const { data: sesion } = supabase ? await supabase.auth.getUser() : { data: { user: null } };
  const haySesion = Boolean(sesion?.user);

  if (!invite) {
    return (
      <main className="invite-page">
        <div className="invite-card">
          <TriangleAlert size={22} />
          <h1>Esta invitacion no existe</h1>
          <p>
            Puede que el link este incompleto o que la invitacion se haya dado de baja. Pedile a quien te invito que
            te la mande de nuevo.
          </p>
          <Link className="primary-button" href="/">
            Ir a Fulbito
          </Link>
        </div>
      </main>
    );
  }

  const cerrada = invite.status !== "pending" || vencida(invite);
  const yaRespondida = invite.status !== "pending";

  return (
    <main className="invite-page">
      <div className="invite-card">
        <Ticket size={22} />
        <p className="invite-kicker">{inviteKindLabel(invite.kind)}</p>
        <h1>
          {inviter} te invito {destino ? <>a <strong>{destino}</strong></> : "a Fulbito"}
        </h1>

        {invite.message ? <p className="invite-message">&laquo;{invite.message}&raquo;</p> : null}

        <p className="invite-expiry">
          <CalendarClock size={14} />
          {cerrada
            ? yaRespondida
              ? "Esta invitacion ya fue respondida."
              : "Esta invitacion vencio."
            : `Podes responderla hasta el ${fechaCorta(invite.expires_at)}.`}
        </p>

        {cerrada ? (
          <>
            <p className="invite-closed">
              {yaRespondida
                ? "Si no fuiste vos, avisale a quien te invito."
                : "Pedile a quien te invito que te mande una nueva: las invitaciones vencen para que no queden abiertas para siempre."}
            </p>
            <Link className="primary-button" href="/">
              Ir a Fulbito
            </Link>
          </>
        ) : haySesion ? (
          <InviteResponse code={invite.code} destino={destino} kind={invite.kind} />
        ) : (
          <>
            <p>
              Entra con tu cuenta de Google para aceptar. Es un paso: no hay que crear usuario ni contrasena.
            </p>
            {/*
              El `next` devuelve a esta misma pagina despues de entrar, asi que la
              persona no tiene que volver a buscar el link en el mail. Va saneado por
              `sanitizeInternalNext` en la ruta de entrada: no se puede usar para
              mandar a nadie afuera de Fulbito.
            */}
            <a className="primary-button" href={`/auth/start?next=${encodeURIComponent(`/i/${invite.code}`)}&role=player`}>
              <LogIn size={16} />
              Entrar con Google
            </a>
          </>
        )}
      </div>
    </main>
  );
}
