"use client";

import dynamic from "next/dynamic";
import { useEffect, useMemo, useState } from "react";
import { GoogleSignInButton } from "@/components/google-sign-in-button";
import { BootLoadingIndicator } from "@/components/boot-loading-indicator";
import { InstallAppButton } from "@/components/install-app-button";
import { ModeCardGrid } from "@/components/mode-card-grid";
import { InvitacionPendienteAviso } from "@/components/invitacion-pendiente-aviso";
import { destinoDeLaPantalla, destinoParaElLogin } from "@/lib/destino-actual";
import {
  guardarInvitacionPendiente,
  leerInvitacionPendiente,
  olvidarInvitacionPendiente,
  type Almacen,
  type ContextoDeInvitacion
} from "@/lib/invitacion-pendiente";
import {
  haySesionDeclarada,
  varianteDelArranque,
  type VarianteDeArranque
} from "@/lib/arranque-honesto";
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
  puestoPropuesto?: string;
  paymentStatus?: string;
  subscriptionPlan?: string;
  initialFullExperience?: boolean;
  initialTab?: string;
  initialFocus?: string;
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
  const [requestedTab, setRequestedTab] = useState(props.initialTab ?? "");

  /*
    DONDE ESTA LA PERSONA AHORA MISMO, armado con los mismos parametros que el servidor le paso a esta
    pantalla. Existe para que el login pueda devolverla aca y no a la casa.

    No se lee `window.location` a proposito: asi el destino es el mismo en el servidor y en el
    navegador, no depende de si el componente ya hidrato, y queda cubierto por una prueba.
  */
  const destinoActual = useMemo(() => destinoDeLaPantalla({
    inviteCode: props.inviteCode,
    joinCode: props.joinCode,
    inviteTeamCode: props.inviteTeamCode,
    puestoPropuesto: props.puestoPropuesto,
    friendlyCode: props.friendlyCode,
    matchId: props.initialMatchId,
    friendlyMatchId: props.initialFriendlyMatchId,
    paymentStatus: props.paymentStatus,
    subscriptionPlan: props.subscriptionPlan,
    tab: props.initialTab
  }), [
    props.inviteCode,
    props.joinCode,
    props.inviteTeamCode,
    props.puestoPropuesto,
    props.friendlyCode,
    props.initialMatchId,
    props.initialFriendlyMatchId,
    props.paymentStatus,
    props.subscriptionPlan,
    props.initialTab
  ]);

  /* El contexto crudo (los codigos), para poder comparar y anotar. `destinoActual` es lo mismo ya
     convertido en direccion: aca se necesita el dato suelto. */
  const contextoActual = useMemo<ContextoDeInvitacion>(
    () => ({
      invite: props.inviteCode,
      join: props.joinCode,
      team: props.inviteTeamCode,
      puesto: props.puestoPropuesto,
      friendly: props.friendlyCode
    }),
    [props.inviteCode, props.joinCode, props.inviteTeamCode, props.puestoPropuesto, props.friendlyCode]
  );

  /*
    ANOTAR LA INVITACION MIENTRAS ESTA PENDIENTE, Y OLVIDARLA CUANDO YA SE RESOLVIO.

    Es el pedido concreto del dueño: que quien recibe una invitacion no tenga que "volver a hacer todo
    de nuevo". El caso que lo rompe es el mas comun de todos: la persona instala la app y la abre DESDE
    EL ICONO — y ahi el telefono abre la direccion de arranque, no el enlace. Sin esta memoria, la
    invitacion se pierde aunque el mensaje siga en el chat.

    Se olvida cuando la persona ya entro CON la invitacion encima: en ese momento la invitacion dejo de
    estar pendiente y seguir ofreciendola seria ofrecer algo que ya esta pasando.
  */
  useEffect(() => {
    try {
      const almacen = window.localStorage as unknown as Almacen;
      if (!Object.keys(contextoActual).some((clave) => Boolean(contextoActual[clave as keyof ContextoDeInvitacion]))) {
        return;
      }
      if (props.data.user) {
        olvidarInvitacionPendiente(almacen);
        return;
      }
      guardarInvitacionPendiente(almacen, contextoActual);
    } catch {
      /* Sin almacen no hay memoria de invitacion, pero la pantalla sigue funcionando igual. */
    }
  }, [contextoActual, props.data.user]);

  /*
    ARRANCAR DIRECTO EN EL ASISTENTE CUANDO LA INVITACION ESTA ESPERANDO (10/10/2026).

    El caso que el dueño marco: la persona recibe el enlace por WhatsApp, entra, se va a Google, instala la
    app y la abre DESDE EL ICONO. Ahi el telefono abre la direccion de arranque (`/app?source=play`), sin el
    `?invite=`, asi que el asistente de cuatro pasos no se monta y lo unico que quedaba era la franja de
    "tenes una invitacion esperando", con un "Continuar" que habia que tocar a mano.

    Ahora, si la app abre sin ninguna invitacion a la vista y hay una guardada, se entra derecho al
    asistente. Se hace una sola vez por apertura (`sessionStorage`) para no empujar a quien ya decidio
    volver atras; y si la persona toco "Ahora no", la invitacion ya no esta guardada, asi que no vuelve.
  */
  useEffect(() => {
    if (typeof window === "undefined") return;
    // Con una invitacion a la vista no se navega a ningun lado: ya la esta viendo.
    if (Object.keys(contextoActual).some((clave) => Boolean(contextoActual[clave as keyof ContextoDeInvitacion]))) {
      return;
    }
    let pendiente: ContextoDeInvitacion | null = null;
    try {
      pendiente = leerInvitacionPendiente(window.localStorage as unknown as Almacen);
    } catch {
      pendiente = null;
    }
    if (!pendiente) return;
    try {
      const claveDeApertura = "fulbito:invitacion-retomada:v1";
      if (window.sessionStorage.getItem(claveDeApertura)) return;
      window.sessionStorage.setItem(claveDeApertura, "1");
    } catch {
      /* Sin `sessionStorage` se retoma igual: el peor caso es que la oferta aparezca dos veces. */
    }
    const destino = destinoDeLaPantalla({
      inviteCode: pendiente.invite,
      joinCode: pendiente.join,
      inviteTeamCode: pendiente.team,
      friendlyCode: pendiente.friendly
    });
    if (destino) window.location.assign(destino);
  }, [contextoActual]);

  function openFullExperience(nextUrl = "/app") {
    if (typeof window !== "undefined" && nextUrl !== "/") {
      window.history.replaceState(window.history.state ?? {}, "", nextUrl);
      // La pestaña la resuelve el servidor al renderizar, y aca no hay recarga: hay
      // que leerla del link que se acaba de abrir. Sin esto la tarjeta de Tiendas (y
      // antes la de Canchas y la de Profes) prometia una seccion y abria Inicio.
      const tab = new URL(nextUrl, window.location.origin).searchParams.get("tab");
      if (tab) setRequestedTab(tab);
    }
    setLoadFullExperience(true);
  }

  async function startGoogleLogin(nextTarget: string, role: AppRole) {
    /*
      EL DESTINO GENERICO SE CAMBIA POR EL DE LA PERSONA.

      Antes esta pantalla le pasaba al login un `/app` escrito a mano. Consecuencia medida en el codigo:
      quien entraba desde una invitacion —sin app y sin cuenta, casi siempre— hacia Google y volvia a
      la CASA, con la invitacion perdida. Tenia que buscarla otra vez, que es exactamente "volver a
      hacer todo de nuevo".

      La regla: si el pedido es el generico (`/app` pelado), se usa el destino actual, que trae la
      invitacion (o el amistoso, o el pago) adentro. Los botones que piden algo concreto —amistoso,
      torneo, tiendas, equipo— siguen mandando lo suyo, porque ahi el destino es una decision, no un
      descuido.
    */
    const destino = destinoParaElLogin(nextTarget, destinoActual);
    if (!props.data.configured) {
      openFullExperience(destino);
      return;
    }
    setLoginPending(role === "organizer" ? "organizer" : role === "captain" ? "captain" : "player");
    try {
      const { createSupabaseBrowserClient } = await import("@/lib/supabase/browser");
      const supabase = createSupabaseBrowserClient();
      const siteOrigin = window.location.origin;
      const callbackUrl = new URL("/auth/callback", siteOrigin);
      callbackUrl.searchParams.set("next", sanitizeInternalNext(destino));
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

  return (
    <>
      {/* La invitacion que quedo esperando, si la hay: se ofrece retomarla sin secuestrar la pantalla. */}
      <InvitacionPendienteAviso contextoActual={contextoActual} />
      <ArenaExperience {...props} initialTab={requestedTab || props.initialTab} />
    </>
  );
}

function ArenaLoadingShell() {
  /*
    ARRANCA NEUTRO, Y ESO ES UNA DECISION, NO UN OLVIDO.

    El estado inicial no afirma nada sobre el usuario, asi que el HTML que se sirve —lo unico que lee un
    buscador, el previsualizador de WhatsApp, o un telefono recien instalado— no puede decirle a alguien
    que su sesion esta activa. La variante cambia recien despues de montar, cuando ya se pueden leer las
    dos senales.

    Medido el 2026-10-06: antes le afirmaba al invitado, en el HTML servido de `/?join=...` (que es por
    donde entra cada invitado a un plantel), que su sesion seguia activa. El porque largo esta en
    `lib/arranque-honesto.ts` y en `DEFECTOS-VERIFICADOS-2026-10-06.md`.

    No hay parpadeo ni salto de hidratacion: el primer dibujado del navegador es identico al del
    servidor, y el cambio ocurre despues.
  */
  const [variante, setVariante] = useState<VarianteDeArranque>(() =>
    varianteDelArranque({ haySesion: false, invitacionPendiente: null })
  );

  useEffect(() => {
    let invitacionPendiente: ContextoDeInvitacion | null = null;
    try {
      invitacionPendiente = leerInvitacionPendiente(window.localStorage as unknown as Almacen);
    } catch {
      /* Sin acceso al almacen se sigue con la variante neutra: no poder leer no puede romper el arranque. */
    }
    setVariante(
      varianteDelArranque({ haySesion: haySesionDeclarada(document.cookie), invitacionPendiente })
    );
  }, []);

  return (
    <div className="game-app-shell arena-boot-shell arena-loading-shell" aria-busy="true">
      <header className="game-topbar">
        <div className="game-brand" aria-label="Fulbito Arena">
          <img alt="" className="game-brand__logo" height={48} src="/assets/icon.svg" width={48} />
          <span>
            <strong>Fulbito Arena</strong>
            <small>{variante.ceja}</small>
          </span>
        </div>
      </header>
      <main className="game-screen">
        <section className="console-hero-panel console-hero-panel--2026">
          <img alt="" className="hero-mark" height={396} src="/assets/icon.svg" width={396} />
          <span>Fulbito Arena</span>
          <h1>{variante.titulo}</h1>
          <p>{variante.detalle}</p>
          <div className="arena-loading-shell__status">
            <BootLoadingIndicator label="Cargando app" />
          </div>

          {/*
            La pantalla que va a llegar, dibujada en vacio.

            No son bloques genericos: es la forma exacta del torneo que se esta por abrir -la
            portada, el podio y la tabla con sus columnas de verdad-. La espera se acorta porque el
            ojo ya tiene donde mirar, y cuando el contenido entra no salta nada de lugar, porque
            cada pieza cae sobre una silueta que ya estaba.

            La barra va aparte: es lo unico de este bloque que dice la verdad sobre el tiempo.

            Va `aria-hidden` a proposito. Es una promesa visual; lo que anuncia el estado real es
            el indicador de arriba, que ya tiene `role="status"`.
          */}
          <div aria-hidden="true" className="fa-carga">
            <span className="fa-carga__barra">
              <i />
            </span>

            <div className="fa-carga__pantalla">
              <article className="fa-carga__portada">
                <span className="fa-carga__sello" />
                <b className="fa-carga__titulo" />
                <i className="fa-carga__texto" />
                <i className="fa-carga__texto fa-carga__texto--corta" />
              </article>

              <article className="fa-carga__podio">
                <span className="fa-carga__puesto" />
                <span className="fa-carga__escudo" />
                <b className="fa-carga__equipo" />
                <span className="fa-carga__puntos" />
              </article>

              <article className="fa-carga__tabla">
                <div className="fa-carga__tabla-cabecera">
                  <span />
                  <span />
                  <b />
                  <span />
                  <span />
                  <span className="fa-carga__columna-fuerte" />
                </div>
                <div className="fa-carga__tabla-fila">
                  <span />
                  <span className="fa-carga__escudo fa-carga__escudo--chico" />
                  <b />
                  <span />
                  <span />
                  <span className="fa-carga__columna-fuerte" />
                </div>
                <div className="fa-carga__tabla-fila">
                  <span />
                  <span className="fa-carga__escudo fa-carga__escudo--chico" />
                  <b />
                  <span />
                  <span />
                  <span className="fa-carga__columna-fuerte" />
                </div>
                <div className="fa-carga__tabla-fila">
                  <span />
                  <span className="fa-carga__escudo fa-carga__escudo--chico" />
                  <b />
                  <span />
                  <span />
                  <span className="fa-carga__columna-fuerte" />
                </div>
              </article>
            </div>
          </div>
        </section>
      </main>
      <nav className="game-tabbar" aria-label="Navegacion principal">
        {["Inicio", "Partidos", "Torneos", "Equipo", "Canchas", "Profes"].map((label) => (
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
              // El `tab` es el que elige la pantalla; `start` solo adelanta el arranque.
              { key: "venues", onClick: () => onOpenFullExperience?.("/app?start=venues&tab=venues") },
              { key: "professors", onClick: () => onOpenFullExperience?.("/app?start=professors&tab=professors") },
              // Tiendas pide sesion antes de abrir: la tienda de un vecino la ve la comunidad
              // con cuenta, no cualquiera que entre a mirar. El destino vuelve a Tiendas.
              { key: "stores", onClick: () => onStartGoogleLogin?.("/app?start=stores&tab=stores", "player") }
            ]}
          />
          {/* Descargar la app. Se dibuja solo si el navegador ofrece instalarla y el telefono
              todavia no la tiene; si ya esta instalada, no aparece nada. */}
          <InstallAppButton variant="hero" />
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
          { label: "Equipo", run: () => onStartGoogleLogin?.("/app?start=squad", "captain") },
          { className: "is-venue-tab", label: "Canchas", run: () => onOpenFullExperience?.("/app?start=venues&tab=venues") },
          { className: "is-professors-tab", label: "Profes", run: () => onOpenFullExperience?.("/app?start=professors&tab=professors") }
        ] as Array<{ className?: string; label: string; run: () => void }>).map((item) => (
          <button className={item.className ?? ""} key={item.label} onClick={item.run} type="button">
            <span>{item.label}</span>
          </button>
        ))}
      </nav>
    </div>
  );
}



