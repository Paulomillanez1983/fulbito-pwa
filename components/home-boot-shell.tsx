import { InstallAppButton } from "@/components/install-app-button";
import { ModeCardGrid } from "@/components/mode-card-grid";
import { googleEntryHref } from "@/lib/auth-entry";

type HomeBootShellProps = {
  configured: boolean;
};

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
          {/* El pill de temporada va en la barra, al lado del logo, como la
              maqueta. Antes vivia adentro del panel y empujaba el contenido hacia
              abajo, que es lo que hacia que se recortara la parte de arriba. */}
          <span className="game-brand__season">Fulbito Arena 2026</span>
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
          <h1>
            Tu liga por <em>fechas</em>
          </h1>
          <p>Fixture, tabla de posiciones, plantel y canchas · experiencia de torneo profesional para futbol amateur.</p>
          <ModeCardGrid
            entries={[
              { href: googleEntryHref("captain", "/app?start=friendly#friendly", configured), key: "friendly" },
              { href: googleEntryHref("organizer", "/app?start=tournament#pro", configured), key: "tournament" },
              // `tab` es lo que elige la pantalla; `start` solo adelanta el arranque
              // de la app. Sin el `tab`, la tarjeta prometia Canchas y abria Inicio.
              { href: "/app?start=venues&tab=venues", key: "venues" },
              { href: "/app?start=professors&tab=professors", key: "professors" },
              // Tiendas es la unica tarjeta que pide sesion antes de entrar: adentro estan los
              // datos del vendedor (razon social y CUIT) y a donde reclamarle, y eso es para la
              // comunidad con cuenta, no para cualquiera que pase por la portada.
              { href: googleEntryHref("player", "/app?start=stores&tab=stores", configured), key: "stores" }
            ]}
          />
          {/* Descargar la app. El boton se dibuja solo si el navegador ofrece instalarla y el
              telefono todavia no la tiene; si ya esta instalada, no aparece nada. */}
          <InstallAppButton variant="hero" />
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
          <span>Torneos</span>
        </a>
        <a href={googleEntryHref("captain", "/app?start=squad", configured)}>
          <span>Equipo</span>
        </a>
        <a className="is-venue-tab" href="/app?start=venues&tab=venues">
          <span>Canchas</span>
        </a>
        <a className="is-professors-tab" href="/app?start=professors&tab=professors">
          <span>Profes</span>
        </a>
      </nav>
      {/*
        PIE LEGAL DE LA PORTADA

        Los cuatro documentos legales existian SOLO adentro del menu de la cuenta, detras del login.
        Un visitante anonimo que llegaba a la portada no tenia como llegar a ellos, y las
        verificaciones de Google (OAuth) y de las tiendas de apps piden que la politica de privacidad
        sea alcanzable desde el sitio publico.

        OJO CON LA FORMA DE CADA ENLACE: el texto va SUELTO adentro del ancla, sin envolverlo en un
        span. La prueba `bottom-tabbar.test.mjs` recorre este archivo buscando span-de-una-sola-palabra
        y exige que sean exactamente las seis etiquetas de la barra de abajo. Envolver "Privacidad"
        rompe esa prueba, y ademas no hace falta: aca el enlace es el texto. (Por eso este comentario
        tampoco escribe el patron con etiquetas: tambien lo contaria.)
      */}
      <footer className="public-legal-footer">
        <nav aria-label="Documentos legales">
          <a href="/privacidad">Privacidad</a>
          <a href="/terminos">Terminos</a>
          <a href="/responsabilidad">Responsabilidad</a>
          <a href="/eliminar-cuenta">Eliminar cuenta</a>
        </nav>
      </footer>
    </div>
  );
}
