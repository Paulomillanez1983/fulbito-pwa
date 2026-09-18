"use client";

import dynamic from "next/dynamic";
import { useMemo, useState } from "react";
import { LoaderCircle } from "lucide-react";
import { GoogleSignInButton } from "@/components/google-sign-in-button";
import { sanitizeInternalNext } from "@/lib/safe-next";
import type { AppRole, ArenaData } from "@/lib/types";

const ArenaExperience = dynamic(() => import("@/components/arena-experience").then((mod) => mod.ArenaExperience), {
  ssr: false,
  loading: () => <ArenaLoadingShell />
});

type ArenaExperienceLoaderProps = {
  data: ArenaData;
  friendlyCode?: string;
  inviteCode?: string;
  joinCode?: string;
  inviteTeamCode?: string;
  paymentStatus?: string;
  subscriptionPlan?: string;
  initialFullExperience?: boolean;
  initialTab?: string;
  initialMatchId?: string;
  initialFriendlyMatchId?: string;
};

export function ArenaExperienceLoader(props: ArenaExperienceLoaderProps) {
  const shouldStartFullExperience = useMemo(() => {
    return Boolean(
      props.data.user ||
      props.data.source === "demo" ||
      props.friendlyCode ||
      props.inviteCode ||
      props.joinCode ||
      props.inviteTeamCode ||
      props.paymentStatus ||
      props.subscriptionPlan ||
      props.initialTab ||
      props.initialMatchId ||
      props.initialFriendlyMatchId ||
      props.initialFullExperience
    );
  }, [props.data.source, props.data.user, props.friendlyCode, props.inviteCode, props.joinCode, props.inviteTeamCode, props.paymentStatus, props.subscriptionPlan, props.initialTab, props.initialMatchId, props.initialFriendlyMatchId, props.initialFullExperience]);
  const [loadFullExperience, setLoadFullExperience] = useState(shouldStartFullExperience);
  const [loginPending, setLoginPending] = useState<"player" | "captain" | "organizer" | null>(null);

  function openFullExperience(nextUrl = "/app") {
    if (typeof window !== "undefined" && nextUrl !== "/") {
      window.history.replaceState(window.history.state ?? {}, "", nextUrl);
    }
    setLoadFullExperience(true);
  }

  async function startGoogleLogin(nextTarget: string, role: AppRole) {
    if (!props.data.configured) {
      openFullExperience(nextTarget);
      return;
    }
    setLoginPending(role === "organizer" ? "organizer" : role === "captain" ? "captain" : "player");
    try {
      const { createSupabaseBrowserClient } = await import("@/lib/supabase/browser");
      const supabase = createSupabaseBrowserClient();
      const siteOrigin = window.location.origin;
      const callbackUrl = new URL("/auth/callback", siteOrigin);
      callbackUrl.searchParams.set("next", sanitizeInternalNext(nextTarget));
      callbackUrl.searchParams.set("role", role);
      const { error } = await supabase.auth.signInWithOAuth({
        provider: "google",
        options: {
          redirectTo: callbackUrl.toString()
        }
      });
      if (error) {
        setLoginPending(null);
        window.alert(error.message);
      }
    } catch (error) {
      setLoginPending(null);
      window.alert(error instanceof Error ? error.message : "No pudimos iniciar Google.");
    }
  }

  if (!loadFullExperience) {
    return (
      <ArenaBootShell
        configured={props.data.configured}
        loginPending={loginPending}
        onOpenFullExperience={openFullExperience}
        onStartGoogleLogin={startGoogleLogin}
      />
    );
  }

  return <ArenaExperience {...props} />;
}

function ArenaLoadingShell() {
  return (
    <div className="game-app-shell arena-boot-shell arena-loading-shell" aria-busy="true">
      <header className="game-topbar">
        <div className="game-brand" aria-label="Fulbito Arena">
          <img alt="" className="game-brand__logo" height={48} src="/assets/icon.svg" width={48} />
          <span>
            <strong>Fulbito Arena</strong>
            <small>Restaurando sesion</small>
          </span>
        </div>
      </header>
      <main className="game-screen">
        <section className="console-hero-panel console-hero-panel--2026">
          <img alt="" className="hero-mark" height={396} src="/assets/icon.svg" width={396} />
          <span>Fulbito Arena</span>
          <h1>Volviendo a tu jugada.</h1>
          <p>Estamos recuperando la pantalla donde estabas. Tu sesion sigue activa.</p>
          <div className="arena-loading-shell__status">
            <LoaderCircle className="button-spinner" size={18} />
            <strong>Cargando app</strong>
          </div>
        </section>
      </main>
      <nav className="game-tabbar" aria-label="Navegacion principal">
        {["Inicio", "Partidos", "Torneo", "Equipo", "Canchas", "Profes"].map((label) => (
          <button
            className={label === "Canchas" ? "is-venue-tab" : label === "Profes" ? "is-professors-tab" : ""}
            disabled
            key={label}
            type="button"
          >
            <span>{label}</span>
          </button>
        ))}
      </nav>
    </div>
  );
}

function ArenaBootShell({
  configured = true,
  loginPending = null,
  onOpenFullExperience,
  onStartGoogleLogin
}: {
  configured?: boolean;
  loginPending?: "player" | "captain" | "organizer" | null;
  onOpenFullExperience?: (nextUrl?: string) => void;
  onStartGoogleLogin?: (nextTarget: string, role: AppRole) => void;
}) {
  return (
    <div className="game-app-shell arena-boot-shell">
      <header className="game-topbar">
        <button className="game-brand" type="button">
          <img alt="" className="game-brand__logo" height={48} src="/assets/icon.svg" width={48} />
          <span>
            <strong>Fulbito Arena</strong>
            <small>Online</small>
          </span>
        </button>
        <GoogleSignInButton
          aria-label="Entrar con Google"
          className="top-auth top-auth--login"
          disabled={!configured}
          loading={loginPending === "player"}
          onClick={() => onStartGoogleLogin?.("/app", "player")}
          size="compact"
        >
          Continuar con Google
        </GoogleSignInButton>
      </header>
      <main className="game-screen">
        <section className="console-hero-panel console-hero-panel--2026">
          <img alt="" className="hero-mark" height={396} src="/assets/icon.svg" width={396} />
          <div className="hero-match-strip" aria-hidden="true">
            <b>Fixture</b>
            <i />
            <b>Tabla</b>
            <i />
            <b>Canchas</b>
          </div>
          <span>Fulbito Arena 2026</span>
          <h1>Tu liga por fechas entra en modo juego.</h1>
          <p>Fixture, tabla de posiciones, plantel y canchas con una experiencia de torneo para futbol amateur.</p>
          <div className="hero-actions hero-actions--mode-entry">
            <button disabled={!configured || loginPending === "captain"} onClick={() => onStartGoogleLogin?.("/app?start=friendly#friendly", "captain")} type="button"><span>{loginPending === "captain" ? "Entrando" : "Amistoso"}</span></button>
            <button disabled={!configured || loginPending === "organizer"} onClick={() => onStartGoogleLogin?.("/app?start=tournament#pro", "organizer")} type="button"><span>{loginPending === "organizer" ? "Entrando" : "Torneos"}</span></button>
            <button className="hero-field-button" onClick={() => onOpenFullExperience?.("/app?start=venues")} type="button">
              <span className="hero-field-button__surface" aria-hidden="true" />
              <span className="hero-field-button__label">Canchas</span>
            </button>
            <button className="hero-field-button hero-field-button--professors" onClick={() => onOpenFullExperience?.("/app?start=professors")} type="button">
              <span className="hero-field-button__surface" aria-hidden="true" />
              <span className="hero-field-button__label">Profes</span>
            </button>
          </div>
        </section>
      </main>
      <nav className="game-tabbar" aria-label="Navegacion principal">
        {[
          ["Inicio", "is-active"],
          ["Partidos", ""],
          ["Torneo", ""],
          ["Equipo", ""],
          ["Canchas", ""],
          ["Profes", ""]
        ].map(([label, cls]) => (
          <button
            className={`${cls} ${label === "Canchas" ? "is-venue-tab" : label === "Profes" ? "is-professors-tab" : ""}`.trim()}
            key={label}
            onClick={() => label === "Canchas" ? onOpenFullExperience?.("/app?start=venues") : label === "Profes" ? onOpenFullExperience?.("/app?start=professors") : label === "Inicio" ? undefined : onStartGoogleLogin?.(label === "Torneo" ? "/app?start=tournament#pro" : label === "Equipo" ? "/app?start=squad" : "/app", label === "Torneo" ? "organizer" : label === "Equipo" ? "captain" : "player")}
            type="button"
          >
            <span>{label}</span>
          </button>
        ))}
      </nav>
    </div>
  );
}



