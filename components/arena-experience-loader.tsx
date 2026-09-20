"use client";

import dynamic from "next/dynamic";
import { useMemo, useState } from "react";
import { GoogleSignInButton } from "@/components/google-sign-in-button";
import { BootLoadingIndicator } from "@/components/boot-loading-indicator";
import { ModeCardGrid } from "@/components/mode-card-grid";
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
            <BootLoadingIndicator label="Cargando app" />
          </div>
        </section>
      </main>
      <nav className="game-tabbar" aria-label="Navegacion principal">
        {["Inicio", "Partidos", "Torneos", "Canchas", "Equipo", "Profes"].map((label) => (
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
            {/* El pill de temporada va en la barra, al lado del logo, como la
                maqueta. Antes vivia adentro del panel y empujaba el contenido
                hacia abajo. */}
            <strong className="game-brand__season">Fulbito Arena 2026</strong>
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
          <h1>
            Tu liga por <em>fechas</em>
          </h1>
          <p>Fixture, tabla de posiciones, plantel y canchas · experiencia de torneo profesional para futbol amateur.</p>
          <ModeCardGrid
            entries={[
              {
                disabled: !configured || loginPending === "captain",
                key: "friendly",
                onClick: () => onStartGoogleLogin?.("/app?start=friendly#friendly", "captain"),
                pendingLabel: loginPending === "captain" ? "Entrando" : undefined
              },
              {
                disabled: !configured || loginPending === "organizer",
                key: "tournament",
                onClick: () => onStartGoogleLogin?.("/app?start=tournament#pro", "organizer"),
                pendingLabel: loginPending === "organizer" ? "Entrando" : undefined
              },
              { key: "venues", onClick: () => onOpenFullExperience?.("/app?start=venues") },
              { key: "professors", onClick: () => onOpenFullExperience?.("/app?start=professors") },
              { key: "stores" }
            ]}
          />
        </section>
      </main>
      <nav className="game-tabbar" aria-label="Navegacion principal">
        {/* Mismo orden y mismas etiquetas que la maqueta. Cada pestaña lleva su
            accion escrita al lado en vez de una cadena de condiciones: asi el
            orden nuevo no puede desalinear el destino de cada boton. */}
        {([
          { className: "is-active", label: "Inicio", run: () => undefined },
          { label: "Partidos", run: () => onStartGoogleLogin?.("/app", "player") },
          { label: "Torneos", run: () => onStartGoogleLogin?.("/app?start=tournament#pro", "organizer") },
          { className: "is-venue-tab", label: "Canchas", run: () => onOpenFullExperience?.("/app?start=venues") },
          { label: "Equipo", run: () => onStartGoogleLogin?.("/app?start=squad", "captain") },
          { className: "is-professors-tab", label: "Profes", run: () => onOpenFullExperience?.("/app?start=professors") }
        ] as Array<{ className?: string; label: string; run: () => void }>).map((item) => (
          <button className={item.className ?? ""} key={item.label} onClick={item.run} type="button">
            <span>{item.label}</span>
          </button>
        ))}
      </nav>
    </div>
  );
}



