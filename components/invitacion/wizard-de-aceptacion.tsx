"use client";

/**
 * LA ACEPTACION DE UNA INVITACION, PASO A PASO (EL MISMO WIZARD PARA TORNEO Y CLUB).
 *
 * ---------------------------------------------------------------------------
 * POR QUE EXISTE ESTE ARCHIVO
 * ---------------------------------------------------------------------------
 *
 * Hasta el 08/10/2026 la aceptacion de un torneo era UN PANEL LARGO embebido dentro de
 * `components/arena-experience.tsx`: un solo scroll donde lo unico destacado era un bloque "PASO
 * PENDIENTE" ("Inscribi <mi equipo> en esta copa") y el equipo ya venia PRESELECCIONADO en el
 * selector horizontal "MIS EQUIPOS". La inspeccion del 08/10/2026 (para la prueba en el telefono)
 * encontro cuatro problemas: no es paso a paso, no hay "crear equipo" dentro de la aceptacion, el
 * equipo viene preseleccionado (se puede inscribir el equipo equivocado sin darse cuenta) e invitar
 * jugadores esta bloqueado hasta inscribir.
 *
 * La forma la fija el diseno acordado con el dueno (`diseno-aceptacion-paso-a-paso.md`, §2) y sigue
 * la del alta de torneo (`components/torneo/alta-de-torneo.tsx`): cabecera con los puntos de
 * progreso, UN PASO POR PANTALLA, "Atras"/"Continuar" y LOS PASOS SIEMPRE MONTADOS para no perder lo
 * cargado. Las DOS invitaciones (torneo y club) usan ESTE mismo wizard: la mecanica es la misma, lo
 * unico que cambia es que se juega y contra que backend se escribe.
 *
 * ---------------------------------------------------------------------------
 * POR QUE VIVE ACA Y NO ADENTRO DE LA PANTALLA GRANDE
 * ---------------------------------------------------------------------------
 *
 * `components/arena-experience.tsx` tiene tope de peso (270.000 bytes) y 13 pruebas que lo vigilan
 * (ver `TOPE-DE-PESO.md`). La regla del repo es que toda pieza nueva entre en su propio archivo y se
 * exporte a la pantalla grande; al cablear el torneo, el panel embebido SE SACA y la pantalla queda
 * mas liviana, nunca mas pesada.
 *
 * ---------------------------------------------------------------------------
 * LA TRAMPA QUE MAS IMPORTA: LA BANDA DE ANOS
 * ---------------------------------------------------------------------------
 *
 * El disparador `tournament_teams_categoria` (BEFORE INSERT) LANZA EXCEPCION si el torneo tiene banda
 * por edad y el equipo NO tiene `birth_year_from/to`: "Ese equipo no tiene categoria por edad: cargala
 * antes de inscribirlo". Es decir: si el invitado crea su equipo desde aca sin cargar la banda, LA
 * ACEPTACION FALLA en la base. Por eso el paso 2 la exige cuando la invitacion la pida, y por eso,
 * antes de aceptar, se comprueba que la banda del equipo ELEGIDO cruce con la del torneo (con la
 * MISMA funcion que usa la ruta `/api/tournament-teams`: `compitenEnLaMismaCategoria`). Si no cruza,
 * se avisa ANTES de tocar el boton final, no despues con un error de Postgres.
 *
 * ---------------------------------------------------------------------------
 * LOS AVISOS: LO QUE YA EXISTE Y LO QUE NO
 * ---------------------------------------------------------------------------
 *
 * Al ORGANIZADOR ya le llega el aviso por el disparador `tournament_teams_notify_registered` (AFTER
 * INSERT sobre `tournament_teams`, que encola "Se inscribio un equipo"). El wizard NO lo construye:
 * solo lo DICE en el paso 4 para que el invitado sepa que su aceptacion tiene consecuencia. El aviso
 * al invitado queda para otra pasada.
 */

import { useEffect, useMemo, useState } from "react";
import { Check, ChevronLeft, LoaderCircle, ShieldPlus, UserPlus } from "lucide-react";
import { TeamCategoryPicker } from "@/components/team-category-picker";
import { compitenEnLaMismaCategoria, seasonYear, type YearBand } from "@/lib/categories";
import { buildPositionInviteHref } from "@/lib/use-team-player-invite";

/** Un equipo del invitado, con lo que hace falta para decidir si puede anotarse. */
export type EquipoElegible = {
  id: string;
  nombre: string;
  sigla?: string | null;
  /** Para la invitacion de club: en que club esta hoy, si esta en alguno. */
  clubActual?: string | null;
  /** Para la invitacion de torneo: si ese equipo ya esta inscripto en ESTA copa. */
  yaInscripto?: boolean;
  birthYearFrom?: number | null;
  birthYearTo?: number | null;
  gender?: string | null;
  discipline?: string | null;
};

export type InvitacionDeAceptacion =
  | {
      tipo: "torneo";
      codigo: string;
      titulo: string;
      formato: string;
      equiposMax: number | null;
      fecha: string | null;
      cancha: string | null;
      cuota: string;
      banda: YearBand | null;
      permiteExcepcionUnAnio: boolean;
    }
  | {
      tipo: "club";
      codigo: string;
      titulo: string;
      categoria: string;
      banda: YearBand | null;
    };

/** Las cuatro paradas. El corte no es capricho: es el orden en que la persona resuelve el problema. */
const PASOS = [
  { titulo: "La invitacion", ayuda: "Que se juega y para cuando." },
  { titulo: "Tu equipo", ayuda: "Con cual vas. No viene elegido: lo elegis vos." },
  { titulo: "Tus jugadores", ayuda: "Invitados ahora o despues. Este paso no traba la aceptacion." },
  { titulo: "Confirmar", ayuda: "Lo que va a pasar cuando toques el boton." }
] as const;

function whatsappShareHref(text: string) {
  const encoded = encodeURIComponent(text);
  const isMobile = typeof navigator !== "undefined" && /Android|iPhone|iPad|iPod/i.test(navigator.userAgent);
  return isMobile ? `whatsapp://send?text=${encoded}` : `https://wa.me/?text=${encoded}`;
}

function nacidosLabel(banda: YearBand | null): string {
  if (!banda) return "sin banda de edad";
  if (banda.from !== null && banda.to !== null) {
    return banda.from === banda.to ? `nacidos en ${banda.from}` : `nacidos en ${banda.from}-${banda.to}`;
  }
  if (banda.to !== null) return `nacidos hasta ${banda.to}`;
  return `nacidos en ${banda.from} o despues`;
}

export function WizardDeAceptacion({
  equipos,
  invitacion,
  onListo,
  onSalir,
  problema
}: {
  equipos: EquipoElegible[];
  invitacion: InvitacionDeAceptacion | null;
  onListo?: () => void;
  onSalir?: () => void;
  /** Invitacion vencida, revocada o sin usos: se explica y se ofrece pedir una nueva. */
  problema?: string | null;
}) {
  const [paso, setPaso] = useState(0);
  /* SIN PRESELECCION, Y ES A PROPOSITO: elegir por el usuario es como se inscribe el equipo equivocado. */
  const [equipoId, setEquipoId] = useState("");
  const [creado, setCreado] = useState<EquipoElegible | null>(null);
  const [creando, setCreando] = useState(false);
  const [invitados, setInvitados] = useState(0);
  const [error, setError] = useState("");
  const [enviando, setEnviando] = useState(false);
  const [listo, setListo] = useState(false);
  const [origin, setOrigin] = useState("");

  useEffect(() => {
    /* El `origin` para los enlaces de WhatsApp se lee recien al montar: no hay en el servidor. */
    setOrigin(window.location.origin);
  }, []);

  const listaEquipos = useMemo(() => (creado ? [...equipos, creado] : equipos), [equipos, creado]);
  const elegido = listaEquipos.find((equipo) => equipo.id === equipoId) ?? null;

  /* La banda que la invitacion exige, si exige alguna. */
  const banda = invitacion?.banda ?? null;

  /*
   * EL AVISO DE CATEGORIA, ANTES DE ACEPTAR.
   *
   * Se usa la MISMA regla que la ruta `/api/tournament-teams` (`compitenEnLaMismaCategoria`), no una
   * copia: si la ruta y la pantalla decidieran por su cuenta, la pantalla diria que si y la base
   * rechazaria la inscripcion. El caso que mas importa es el equipo SIN banda: el disparador
   * `tournament_teams_categoria` lanza excepcion si el torneo tiene categoria y el equipo no la tiene.
   */
  const avisoDeCategoria = useMemo(() => {
    if (!elegido || !banda || invitacion?.tipo !== "torneo") return "";
    const delEquipo: YearBand | null =
      elegido.birthYearFrom === null && elegido.birthYearTo === null
        ? null
        : { from: elegido.birthYearFrom ?? null, to: elegido.birthYearTo ?? null };
    if (!delEquipo) {
      return "Ese equipo no tiene categoria por edad. Cargala (o crea uno con su categoria) antes de inscribirlo: el torneo es por banda de anos.";
    }
    const compite = compitenEnLaMismaCategoria(
      { birth_year_from: banda.from, birth_year_to: banda.to, gender: null, discipline: null },
      {
        birth_year_from: delEquipo.from,
        birth_year_to: delEquipo.to,
        gender: elegido.gender ?? null,
        discipline: elegido.discipline ?? null
      },
      seasonYear(),
      { permitirExcepcionDeUnAno: invitacion.permiteExcepcionUnAnio }
    );
    if (!compite) {
      return invitacion.permiteExcepcionUnAnio
        ? "Ese equipo no juega la categoria de esta copa."
        : "Ese equipo no juega la categoria de esta copa, y el organizador no habilito la excepcion de un ano.";
    }
    return "";
  }, [elegido, banda, invitacion]);

  /* Los dos motivos por los que un equipo no se puede elegir, con nombre propio. */
  const motivoParaNoElegir = (equipo: EquipoElegible): string => {
    if (invitacion?.tipo === "torneo" && equipo.yaInscripto) {
      return "Ese equipo ya esta inscripto en esta copa.";
    }
    if (invitacion?.tipo === "club" && equipo.clubActual) {
      return `Ese equipo ya esta en ${equipo.clubActual}: un equipo pertenece a un club por vez.`;
    }
    return "";
  };

  const puedeSeguir = paso === 0 ? Boolean(invitacion) : paso === 1 ? Boolean(elegido) && !avisoDeCategoria : true;

  async function aceptar() {
    if (!invitacion || !elegido) return;
    setEnviando(true);
    setError("");
    try {
      if (invitacion.tipo === "torneo") {
        const respuesta = await fetch("/api/tournament-teams", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ teamId: elegido.id, inviteCode: invitacion.codigo })
        });
        const json = (await respuesta.json().catch(() => ({}))) as { error?: string };
        if (!respuesta.ok) throw new Error(json.error || "No se pudo inscribir el equipo.");
      } else {
        const datos = new FormData();
        datos.set("code", invitacion.codigo);
        datos.set("teamId", elegido.id);
        const respuesta = await fetch("/api/clubes/sumar-equipo", { method: "POST", body: datos });
        const json = (await respuesta.json().catch(() => ({}))) as { error?: string };
        if (!respuesta.ok) throw new Error(json.error || "No se pudo sumar el equipo.");
      }
      setListo(true);
      onListo?.();
    } catch (fallo) {
      setError(fallo instanceof Error ? fallo.message : "No se pudo aceptar la invitacion.");
    } finally {
      setEnviando(false);
    }
  }

  /* La pantalla de resultado, igual que la del torneo creado: el check, el nombre y dos salidas. */
  if (listo) {
    return (
      <div className="invitacion-wizard">
        <div className="torneo-creado">
          <div className="torneo-creado__sello">
            <Check size={22} />
          </div>
          <strong>Listo</strong>
          <span className="torneo-creado__nombre">
            {invitacion?.tipo === "torneo" ? `quedaste anotado en ${invitacion.titulo}` : `tu equipo entro a ${invitacion?.titulo}`}
          </span>
          {elegido ? (
            <small>
              Va con <strong>{elegido.nombre}</strong>
              {invitacion?.tipo === "club" ? ` como ${invitacion.categoria}` : ""}. El organizador recibe el aviso en su
              campanita al instante.
            </small>
          ) : null}
          {origenDeAvisos(invitacion) ? <small className="invitacion-wizard__aviso">{origenDeAvisos(invitacion)}</small> : null}
          <div className="invitacion-wizard__acciones">
            <a className="alta-pasos__seguir" href="/app?tab=league">
              Ir a mis torneos
            </a>
            {onSalir ? (
              <button className="alta-pasos__atras" onClick={onSalir} type="button">
                Cerrar
              </button>
            ) : null}
          </div>
        </div>
      </div>
    );
  }

  /* Invitacion caida: se dice claro y se ofrece pedir una nueva. Hoy eso no se explicaba en ningun lado. */
  if (problema || !invitacion) {
    return (
      <div className="invitacion-wizard">
        <section className="invitacion-wizard__panel">
          <span className="invitacion-etiqueta">Invitacion</span>
          <h1>Esta invitacion ya no sirve</h1>
          <p>{problema || "Vencio, la revocaron, o ya se uso. Pedile al organizador que te mande una nueva: se genera en el momento."}</p>
          {onSalir ? (
            <button className="alta-pasos__atras" onClick={onSalir} type="button">
              Volver
            </button>
          ) : null}
        </section>
      </div>
    );
  }

  const tituloFinal = invitacion.tipo === "torneo" ? "Inscribir mi equipo" : "Sumar mi equipo";

  return (
    <div className="invitacion-wizard">
      <header className="alta-pasos__cabecera">
        <div className="alta-pasos__cuenta">
          <span>
            Paso {paso + 1} <b>de {PASOS.length}</b>
          </span>
          <div
            aria-valuemax={PASOS.length}
            aria-valuemin={1}
            aria-valuenow={paso + 1}
            className="alta-pasos__barra"
            role="progressbar"
          >
            {PASOS.map((_, indice) => (
              <i className={indice <= paso ? "is-hecho" : ""} key={indice} />
            ))}
          </div>
        </div>
        <strong>{PASOS[paso].titulo}</strong>
        <small>{PASOS[paso].ayuda}</small>
      </header>

      {/*
        LOS PASOS NO SE DESMONTAN. Los campos dejados sin `value` de React pierden su valor si el
        navegador los saca del arbol; por eso los cuatro se dibujan siempre y solo se muestra uno.
      */}
      <div className="invitacion-wizard__paso" hidden={paso !== 0}>
        <section className="invitacion-wizard__resumen">
          <h2>{invitacion.titulo}</h2>
          <dl className="invitacion-wizard__datos">
            {invitacion.tipo === "torneo" ? (
              <>
                <div>
                  <dt>Formato</dt>
                  <dd>{invitacion.formato}</dd>
                </div>
                <div>
                  <dt>Equipos</dt>
                  <dd>{invitacion.equiposMax ? `Hasta ${invitacion.equiposMax}` : "Sin cupo informado"}</dd>
                </div>
                <div>
                  <dt>Arranca</dt>
                  <dd>{invitacion.fecha || "A confirmar"}</dd>
                </div>
                <div>
                  <dt>Cancha</dt>
                  <dd>{invitacion.cancha || "A confirmar"}</dd>
                </div>
                <div>
                  <dt>Categoria</dt>
                  <dd>{banda ? nacidosLabel(banda) : "Libre (sin banda de edad)"}</dd>
                </div>
                <div>
                  <dt>Cuota</dt>
                  <dd>{invitacion.cuota}</dd>
                </div>
              </>
            ) : (
              <>
                <div>
                  <dt>Club</dt>
                  <dd>{invitacion.titulo}</dd>
                </div>
                <div>
                  <dt>Categoria</dt>
                  <dd>{invitacion.categoria}</dd>
                </div>
                <div>
                  <dt>Banda de anos</dt>
                  <dd>{banda ? nacidosLabel(banda) : "La define el club al aceptar"}</dd>
                </div>
              </>
            )}
          </dl>
        </section>
      </div>

      <div className="invitacion-wizard__paso" hidden={paso !== 1}>
        <p className="invitacion-wizard__guia">
          Un equipo se anota con nombre y categoria. El resto lo completas despues.
        </p>

        {listaEquipos.length === 0 ? (
          <>
            <p className="invitacion-aviso">
              Todavia no tenes ningun equipo en tu cuenta. Crealo aca mismo y segui: no hace falta salir ni volver a abrir el link.
            </p>
            <button className="invitacion-wizard__despues" onClick={() => setCreando(true)} type="button">
              Crear mi equipo
            </button>
          </>
        ) : null}

        <div className="invitacion-wizard__equipos">
          {listaEquipos.map((equipo) => {
            const motivo = motivoParaNoElegir(equipo);
            const seleccionado = equipo.id === equipoId;
            return (
              <button
                aria-pressed={seleccionado}
                className={`invitacion-wizard__equipo ${seleccionado ? "is-elegido" : ""}`}
                disabled={Boolean(motivo)}
                key={equipo.id}
                onClick={() => {
                  setEquipoId(equipo.id);
                  setError("");
                }}
                type="button"
              >
                <strong>
                  {equipo.nombre}
                  {equipo.sigla ? <em>{equipo.sigla}</em> : null}
                </strong>
                <small>{motivo || (banda ? nacidosLabel({ from: equipo.birthYearFrom ?? null, to: equipo.birthYearTo ?? null }) : "Listo para anotarse")}</small>
              </button>
            );
          })}

          <button
            aria-pressed={false}
            className={`invitacion-wizard__equipo invitacion-wizard__equipo--nuevo ${creando ? "is-elegido" : ""}`}
            onClick={() => setCreando(true)}
            type="button"
          >
            <strong>
              <ShieldPlus size={15} /> Nuevo equipo
            </strong>
            <small>Creas el club y sigue el paso, sin salir de aca.</small>
          </button>
        </div>

        {/* El formulario de alta vive SIEMPRE montado abajo de la lista: "+ Nuevo equipo" solo lo revela. */}
        <div className="invitacion-wizard__alta" hidden={!creando}>
          <AltaDeEquipoEnInvitacion
            bandaRequerida={Boolean(banda)}
            codigoTorneo={invitacion.tipo === "torneo" ? invitacion.codigo : null}
            onCreado={(equipo) => {
              setCreado(equipo);
              setEquipoId(equipo.id);
              setCreando(false);
              setError("");
            }}
          />
        </div>

        {elegido ? (
          <p className="invitacion-wizard__elegido">
            Vas con <strong>{elegido.nombre}</strong>
            {banda ? ` · ${nacidosLabel({ from: elegido.birthYearFrom ?? null, to: elegido.birthYearTo ?? null })}` : ""}
          </p>
        ) : null}
        {invitacion.tipo === "club" && elegido?.clubActual ? (
          <p className="invitacion-aviso invitacion-aviso--fuerte">
            {elegido.nombre} ya esta en {elegido.clubActual}. Si aceptas, pasa a {invitacion.titulo}: un equipo
            pertenece a un club por vez.
          </p>
        ) : null}
        {avisoDeCategoria ? <p className="invitacion-aviso invitacion-aviso--fuerte">{avisoDeCategoria}</p> : null}
      </div>

      <div className="invitacion-wizard__paso" hidden={paso !== 2}>
        <p className="invitacion-wizard__guia">
          Cada jugador carga su propia ficha: le mandas el link, completa nombre, dorsal y posicion, y queda en el plantel.
          Este paso NO traba la aceptacion: podes invitar ahora o despues.
        </p>
        {elegido ? (
          <>
            <div className="invitacion-wizard__invitaciones">
              {["Arquero", "Defensa", "Volante", "Delantero"].map((puesto) => {
                const href = buildPositionInviteHref({
                  origin,
                  position: puesto,
                  teamCode: elegido.id,
                  teamName: elegido.nombre,
                  teamProActive: false,
                  tournamentName: invitacion.tipo === "torneo" ? invitacion.titulo : undefined
                });
                return (
                  <a
                    className="invitacion-wizard__invitar"
                    href={href || undefined}
                    key={puesto}
                    onClick={() => setInvitados((cuenta) => cuenta + 1)}
                    rel="noreferrer"
                    target="_blank"
                  >
                    <UserPlus size={15} />
                    Invitar un {puesto.toLowerCase()} por WhatsApp
                  </a>
                );
              })}
            </div>
            <button className="invitacion-wizard__despues" onClick={() => setPaso(3)} type="button">
              Los invito despues
            </button>
          </>
        ) : (
          <p className="invitacion-aviso">Volvi al paso anterior y elegi con que equipo jugas.</p>
        )}
      </div>

      <div className="invitacion-wizard__paso" hidden={paso !== 3}>
        <section className="invitacion-wizard__resumen">
          <h3>Resumen</h3>
          <ul className="invitacion-wizard__resumen-lista">
            <li>
              <span>Que</span>
              <strong>{invitacion.titulo}</strong>
            </li>
            <li>
              <span>Con que equipo</span>
              <strong>{elegido?.nombre ?? "Sin elegir"}</strong>
            </li>
            {invitacion.tipo === "club" ? (
              <li>
                <span>Categoria</span>
                <strong>{invitacion.categoria}</strong>
              </li>
            ) : (
              <li>
                <span>Categoria</span>
                <strong>{banda ? nacidosLabel(banda) : "Libre"}</strong>
              </li>
            )}
            <li>
              <span>Jugadores invitados</span>
              <strong>{invitados === 0 ? "Todavia ninguno" : `${invitados}`}</strong>
            </li>
          </ul>
          <p className="invitacion-wizard__avisos">
            <strong>Avisos que quedan activados:</strong>{" "}
            {invitacion.tipo === "torneo"
              ? "el organizador recibe en su campanita el aviso \"Se inscribio un equipo\" en cuanto aceptes."
              : "el club ve tu equipo en su panel con la categoria, al instante."}
          </p>
        </section>
        {error ? <p className="club-editor-error">{error}</p> : null}
      </div>

      <div className="alta-pasos__pie">
        {paso > 0 ? (
          <button className="alta-pasos__atras" onClick={() => setPaso((actual) => actual - 1)} type="button">
            Atras
          </button>
        ) : (
          <button className="alta-pasos__atras" onClick={onSalir} type="button">
            <ChevronLeft size={15} /> Volver
          </button>
        )}
        {paso < PASOS.length - 1 ? (
          <button
            className="alta-pasos__seguir"
            disabled={!puedeSeguir}
            onClick={() => setPaso((actual) => actual + 1)}
            type="button"
          >
            Continuar
          </button>
        ) : (
          <button className="alta-pasos__seguir" disabled={enviando || !elegido || Boolean(avisoDeCategoria)} onClick={aceptar} type="button">
            {enviando ? <LoaderCircle className="button-spinner" size={15} /> : null}
            {enviando ? "Inscribiendo" : tituloFinal}
          </button>
        )}
      </div>
    </div>
  );
}

/** El aviso al invitado queda para otra pasada: hoy solo el del organizador esta construido. */
function origenDeAvisos(invitacion: InvitacionDeAceptacion | null): string {
  if (invitacion?.tipo === "torneo") return "El organizador ya quedo avisado en su campanita.";
  return "";
}

/*
 * DOS TRADUCTORES, PARA QUE LA PANTALLA GRANDE NO CREZCA.
 *
 * `arena-experience.tsx` esta contra el tope de peso, asi que el armado de los datos del torneo -la
 * banda, la cuota, el cupo, quien ya esta inscripto- vive aca, del lado del wizard. La pantalla grande
 * solo pasa sus filas crudas; la traduccion a lo que el wizard necesita queda en el archivo nuevo.
 */
export function equiposElegibles(
  equipos: {
    id: string;
    name: string;
    short_name?: string | null;
    birth_year_from?: number | null;
    birth_year_to?: number | null;
    gender?: string | null;
    discipline?: string | null;
  }[],
  torneoId: string | null,
  inscriptos: { tournament_id: string; team_id: string }[]
): EquipoElegible[] {
  return equipos.map((equipo) => ({
    id: equipo.id,
    nombre: equipo.name,
    sigla: equipo.short_name ?? null,
    yaInscripto: Boolean(
      torneoId && inscriptos.some((fila) => fila.tournament_id === torneoId && fila.team_id === equipo.id)
    ),
    birthYearFrom: equipo.birth_year_from ?? null,
    birthYearTo: equipo.birth_year_to ?? null,
    gender: equipo.gender ?? null,
    discipline: equipo.discipline ?? null
  }));
}

export function invitacionDeTorneo(
  torneo: {
    name: string;
    field_mode: string;
    max_teams?: number | null;
    starts_on?: string | null;
    registration_fee?: number;
    birth_year_from?: number | null;
    birth_year_to?: number | null;
    allow_one_year_exception?: boolean | null;
  },
  cancha: string | null,
  codigo: string
): InvitacionDeAceptacion {
  const banda =
    torneo.birth_year_from != null || torneo.birth_year_to != null
      ? { from: torneo.birth_year_from ?? null, to: torneo.birth_year_to ?? null }
      : null;
  return {
    tipo: "torneo",
    codigo,
    titulo: torneo.name,
    formato: torneo.field_mode,
    equiposMax: torneo.max_teams ?? null,
    fecha: torneo.starts_on ?? null,
    cancha,
    cuota: (torneo.registration_fee ?? 0) > 0 ? `$${torneo.registration_fee}` : "Sin cuota (bonificado)",
    banda,
    permiteExcepcionUnAnio: torneo.allow_one_year_exception === true
  };
}

/**
 * EL ALTA DE UN EQUIPO DENTRO DE LA ACEPTACION.
 *
 * ---------------------------------------------------------------------------
 * POR QUE ES UN FORMULARIO PROPIO Y NO EL DE LA PANTALLA "EQUIPO"
 * ---------------------------------------------------------------------------
 *
 * El alta de la pantalla grande (`components/arena-actions.tsx`) esta atado al estado de esa pantalla
 * y a su panel. Aca hace falta el MISMO acto -crear un equipo gratis por `POST /api/teams`- pero
 * dentro de un paso, y con una diferencia que no se negocia: cuando la invitacion es por categoria,
 * el formulario TIENE que pedir la banda de anos, porque sin ella el disparador
 * `tournament_teams_categoria` rechaza la inscripcion. `TeamCategoryPicker` es la pieza compartida que
 * ya resuelve club + categoria + banda (la misma que usa el alta de la pantalla Equipo), asi que no
 * hay dos ideas de que es una categoria: se reusa.
 */
function AltaDeEquipoEnInvitacion({
  bandaRequerida,
  codigoTorneo,
  onCreado
}: {
  bandaRequerida: boolean;
  codigoTorneo: string | null;
  onCreado: (equipo: EquipoElegible) => void;
}) {
  const [creando, setCreando] = useState(false);
  const [error, setError] = useState("");

  async function alta(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    const formData = new FormData(event.currentTarget);
    const nombre = String(formData.get("teamName") || "").trim();
    if (!nombre) return setError("El equipo necesita nombre.");
    /*
     * LA BANDA ES OBLIGATORIA CUANDO LA INVITACION ES POR CATEGORIA.
     *
     * Si el invitado no eligio club ni categoria, el equipo se crearia SIN banda y la inscripcion
     * fallaria en la base ("Ese equipo no tiene categoria por edad"). Se corta aca, con un mensaje que
     * explica que falta, en vez de dejar que explote despues.
     */
    if (bandaRequerida && !String(formData.get("organizationId") || "").trim()) {
      return setError("Este torneo es por categoria: elegi de que club es el equipo y su banda de anos antes de crearlo.");
    }
    if (bandaRequerida && !String(formData.get("birthYearFrom") || "").trim() && !String(formData.get("birthYearTo") || "").trim()) {
      return setError("Elegi la categoria del equipo: el torneo es por banda de anos.");
    }
    setCreando(true);
    try {
      if (codigoTorneo) formData.set("inviteCode", codigoTorneo);
      const respuesta = await fetch("/api/teams", { method: "POST", body: formData });
      const json = (await respuesta.json().catch(() => ({}))) as {
        error?: string;
        team?: { id: string; name: string; short_name?: string };
      };
      if (!respuesta.ok || !json.team) throw new Error(json.error || "No se pudo crear el equipo.");
      onCreado({ id: json.team.id, nombre: json.team.name, sigla: json.team.short_name ?? null });
    } catch (fallo) {
      setError(fallo instanceof Error ? fallo.message : "No se pudo crear el equipo.");
    } finally {
      setCreando(false);
    }
  }

  return (
    <form className="action-card" onSubmit={alta}>
      <ShieldPlus />
      <h3>Nuevo equipo</h3>
      <p>El equipo se crea gratis y sin pagar. El escudo y las fotos son de Equipo Pro, y se suman despues.</p>
      <input name="teamName" placeholder="Nombre del club" required />
      <input maxLength={4} name="shortName" placeholder="Sigla" />
      <input name="neighborhood" placeholder="Barrio" />
      <input defaultValue="#eec15c" name="primaryColor" type="color" />
      {/* La categoria: club + banda de anos. Es la que el torneo necesita para aceptar la inscripcion. */}
      <TeamCategoryPicker />
      {error ? <p className="club-editor-error">{error}</p> : null}
      <button disabled={creando} type="submit">
        {creando ? "Creando equipo" : "Crear equipo y seguir"}
      </button>
    </form>
  );
}
