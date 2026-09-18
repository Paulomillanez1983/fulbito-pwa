import type { AppRole } from "@/lib/types";

type HomeBootShellProps = {
  configured: boolean;
};

function googleEntryHref(role: AppRole, next: string, configured: boolean) {
  if (!configured) return next;
  const params = new URLSearchParams({ role, next });
  return `/auth/start?${params.toString()}`;
}

function GoogleMark() {
  return (
    <svg aria-hidden="true" className="google-sign-in-button__mark" focusable="false" viewBox="0 0 18 18">
      <path fill="#4285F4" d="M17.64 9.2c0-.64-.06-1.25-.16-1.84H9v3.48h4.84a4.14 4.14 0 0 1-1.8 2.72v2.26h2.92c1.7-1.57 2.68-3.88 2.68-6.62Z" />
      <path fill="#34A853" d="M9 18c2.43 0 4.47-.8 5.96-2.18l-2.92-2.26c-.8.54-1.84.86-3.04.86-2.34 0-4.33-1.58-5.04-3.7H.94v2.33A9 9 0 0 0 9 18Z" />
      <path fill="#FBBC05" d="M3.96 10.72A5.4 5.4 0 0 1 3.68 9c0-.6.1-1.18.28-1.72V4.95H.94A9 9 0 0 0 0 9c0 1.45.34 2.82.94 4.05l3.02-2.33Z" />
      <path fill="#EA4335" d="M9 3.58c1.32 0 2.5.45 3.43 1.35l2.59-2.59A8.68 8.68 0 0 0 9 0 9 9 0 0 0 .94 4.95l3.02 2.33C4.67 5.16 6.66 3.58 9 3.58Z" />
    </svg>
  );
}

export function HomeBootShell({ configured }: HomeBootShellProps) {
  return (
    <div className="game-app-shell arena-boot-shell">
      <header className="game-topbar">
        <a className="game-brand" href="/">
          <img alt="" className="game-brand__logo" height={48} src="/assets/icon.svg" width={48} />
          <span>
            <strong>Fulbito Arena</strong>
            <small>Online</small>
          </span>
        </a>
        <a
          aria-disabled={!configured}
          aria-label="Entrar con Google"
          className="google-sign-in-button google-sign-in-button--compact top-auth top-auth--login"
          href={googleEntryHref("player", "/app", configured)}
        >
          <GoogleMark />
          <span>Continuar con Google</span>
        </a>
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
            <a href={googleEntryHref("captain", "/app?start=friendly#friendly", configured)}>
              <span>Amistoso</span>
            </a>
            <a href={googleEntryHref("organizer", "/app?start=tournament#pro", configured)}>
              <span>Torneos</span>
            </a>
            <a className="hero-field-button" href="/app?start=venues">
              <span className="hero-field-button__surface" aria-hidden="true" />
              <span className="hero-field-button__label">Canchas</span>
            </a>
            <a className="hero-field-button hero-field-button--professors" href="/app?start=professors">
              <span className="hero-field-button__surface" aria-hidden="true" />
              <span className="hero-field-button__label">Profes</span>
            </a>
          </div>
        </section>
      </main>
      <nav className="game-tabbar" aria-label="Navegacion principal">
        <a className="is-active" href="/">
          <span>Inicio</span>
        </a>
        <a href={googleEntryHref("player", "/app", configured)}>
          <span>Partidos</span>
        </a>
        <a href={googleEntryHref("organizer", "/app?start=tournament#pro", configured)}>
          <span>Torneo</span>
        </a>
        <a href={googleEntryHref("captain", "/app?start=squad", configured)}>
          <span>Equipo</span>
        </a>
        <a className="is-venue-tab" href="/app?start=venues">
          <span>Canchas</span>
        </a>
        <a className="is-professors-tab" href="/app?start=professors">
          <span>Profes</span>
        </a>
      </nav>
    </div>
  );
}
