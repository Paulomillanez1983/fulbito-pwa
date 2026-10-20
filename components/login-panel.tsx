"use client";

import { useMemo, useState } from "react";
import { ShieldCheck } from "lucide-react";
import { ExternalBrowserGate } from "@/components/external-browser-gate";
import { GoogleSignInButton } from "@/components/google-sign-in-button";
import { roleCatalog } from "@/lib/demo";
import { detectCurrentInAppBrowser } from "@/lib/in-app-browser";
import { sanitizeInternalNext } from "@/lib/safe-next";
import { getSiteUrl } from "@/lib/supabase/config";
import type { AppRole } from "@/lib/types";

const loginRoles: AppRole[] = ["player", "captain", "venue_owner", "organizer", "professor"];

async function getBrowserSupabaseClient() {
  const { createSupabaseBrowserClient } = await import("@/lib/supabase/browser");
  return createSupabaseBrowserClient();
}

const roleEntryCopy: Record<AppRole, { action: string; body: string; cta: string }> = {
  player: {
    action: "Ver mi equipo y completar ficha",
    body: "Para jugadores que quieren ver partidos, cargar dorsal, apodo y confirmar presencia.",
    cta: "Entrar como jugador"
  },
  captain: {
    action: "Cargar club e invitar jugadores",
    body: "Para capitanes o DT que inscriben el equipo en una copa y ordenan el plantel.",
    cta: "Entrar como capitan"
  },
  venue_owner: {
    action: "Registrar cancha",
    body: "Para duenos de sede que quieren publicar ubicacion, WhatsApp y precios.",
    cta: "Entrar como cancha"
  },
  professor: {
    action: "Anotarme como profesor",
    body: "Para profes que dan clases y quieren armar torneos con su propio circuito.",
    cta: "Entrar como profesor"
  },
  organizer: {
    action: "Crear torneo e invitar equipos",
    body: "Para quien arma la copa, define formato, fechas y comparte invitaciones por WhatsApp.",
    cta: "Entrar y crear torneo"
  },
  referee: {
    action: "Cargar resultados oficiales",
    body: "Para veedores que cargan marcador, tarjetas, MVP y validan actas cuando esten habilitados.",
    cta: "Entrar como veedor"
  },
  admin: {
    action: "Administrar Fulbito",
    body: "Panel interno para pagos, auditoria, usuarios y configuracion operativa.",
    cta: "Entrar al panel"
  }
};

export function LoginPanel({
  configured,
  inviteCode,
  joinCode,
  playerInvite = false,
  teamCode,
  tournamentName,
  nextTarget
}: {
  configured: boolean;
  inviteCode?: string;
  joinCode?: string;
  playerInvite?: boolean;
  teamCode?: string;
  tournamentName?: string;
  nextTarget?: string;
}) {
  const inviteMode = Boolean(inviteCode || joinCode || teamCode);
  const playerInviteMode = playerInvite || Boolean(teamCode);
  const [role, setRole] = useState<AppRole>(playerInviteMode ? "player" : inviteMode ? "captain" : "player");
  const selected = roleCatalog[role];
  const selectedCopy = roleEntryCopy[role];
  const disabled = !configured;
  const browserInfo = useMemo(() => detectCurrentInAppBrowser(), []);
  const resolvedNextTarget = useMemo(() => {
    const nextParams = new URLSearchParams();
    if (inviteCode) nextParams.set("invite", inviteCode);
    if (joinCode) nextParams.set("join", joinCode);
    if (teamCode) nextParams.set("team", teamCode);
    const currentPath = typeof window !== "undefined" ? `${window.location.pathname}${window.location.search}${window.location.hash}` : "/app";
    const rawNext = nextParams.size ? `/app?${nextParams.toString()}` : nextTarget ?? currentPath;
    return sanitizeInternalNext(rawNext);
  }, [inviteCode, joinCode, nextTarget, teamCode]);

  const redirectTo = useMemo(() => {
    const siteOrigin = typeof window !== "undefined" ? window.location.origin : getSiteUrl();
    const url = new URL("/auth/callback", siteOrigin);
    url.searchParams.set("next", resolvedNextTarget);
    url.searchParams.set("role", role);
    return url.toString();
  }, [resolvedNextTarget, role]);

  function signInWithGoogle() {
    /* Misma razon que en la portada: /auth/start resuelve el OAuth en el servidor y no depende
       de que el cliente tenga la configuracion de Supabase cargada. */
    window.location.href = `/auth/start?role=${encodeURIComponent(role)}&next=${encodeURIComponent(resolvedNextTarget)}`;
  }

  if (browserInfo.isInAppBrowser) {
    return <ExternalBrowserGate initialInfo={browserInfo} nextTarget={resolvedNextTarget} />;
  }

  return (
    <section className={`login-panel ${inviteMode ? "login-panel--invite" : ""}`} id="login">
      <div>
        <p className="eyebrow">{inviteMode ? "Invitacion recibida" : "Tu copa empieza aca"}</p>
        <h2>{inviteMode ? (playerInviteMode ? "Entra para ficharte" : "Entra para cargar tu equipo") : "Elegi tu rol inicial"}</h2>
        <p>
          {inviteMode
            ? playerInviteMode
              ? `Google confirma tu cuenta y te lleva directo a tu ficha de jugador para ${tournamentName ?? "esta copa"}.`
              : `Google confirma tu cuenta y te lleva a la carga del club para ${tournamentName ?? "esta copa"}.`
            : "Una misma cuenta puede tener varios permisos. Elegi lo que queres hacer ahora; despues podes activar otros roles."}
        </p>
      </div>

      {inviteMode ? null : (
        <div className="role-picker" aria-label="Elegir rol">
          {loginRoles.map((item) => (
            <button
              className={item === role ? "role-chip is-active" : "role-chip"}
              key={item}
              onClick={() => setRole(item)}
              type="button"
            >
              <span>{roleCatalog[item].label}</span>
            </button>
          ))}
        </div>
      )}

      <article className="selected-role-card">
        <ShieldCheck size={20} />
        <div>
          <strong>
            {inviteMode
              ? playerInviteMode
                ? "Jugador invitado"
                : "Capitan / DT del equipo invitado"
              : `${selected.label}: ${selectedCopy.action}`}
          </strong>
          <span>
            {inviteMode
              ? playerInviteMode
                ? "Completar nombre, dorsal, posicion y apodo dentro del equipo correcto."
                : "Crear o elegir club, cargar plantel e inscribirse en la copa correcta."
              : selectedCopy.body}
          </span>
        </div>
      </article>

      <GoogleSignInButton className="google-button" disabled={disabled} onClick={signInWithGoogle}>
        Continuar con Google
      </GoogleSignInButton>
      <p className="legal-consent">
        Al continuar aceptas los <a href="/terminos" target="_blank" rel="noreferrer">Terminos</a>, la{" "}
        <a href="/privacidad" target="_blank" rel="noreferrer">Politica de Privacidad</a> y el{" "}
        <a href="/responsabilidad" target="_blank" rel="noreferrer">Aviso de Responsabilidad</a>.
      </p>
      {!configured ? (
        <p className="login-warning">Supabase todavia no esta configurado en el entorno. La UI queda en modo demo.</p>
      ) : null}
    </section>
  );
}
