"use client";

import { useEffect, useId, useState } from "react";
import { ChevronRight, Share2, Trophy } from "lucide-react";
import type { ArenaTeam } from "@/lib/types";
import { storedImageFrameCssVars, storedImageFrameShape } from "@/lib/image-frame";
import { conTransicionDeVista, latidoAlTocar } from "@/lib/view-transition";
import { estadoVisibleDe, estadoSinFecha, proximosPartidos, etiquetaDeEstado } from "@/lib/estado-de-partido";
import { useAhora } from "@/lib/use-ahora";

/*
  Estos dos helpers son copias de los que viven en `components/arena-experience.tsx`, donde estan
  declarados como funciones privadas y no se exportan.

  No se pueden importar de alla: ese archivo importa a este componente, asi que traerlos de vuelta
  seria un ciclo entre el padre y el hijo. Se replican aca a proposito. Son funciones de formato
  -que imagen de escudo usar y como escribir una fecha-, no logica de torneo: el escudo y la fecha
  se ven igual que en el resto de la app porque el codigo es el mismo.
*/
function teamBadgeImage(team?: ArenaTeam | null) {
  return team?.badge_icon_url || team?.badge_url || team?.badge_card_url || "";
}

function formatDate(value: string | null) {
  if (!value) return "A confirmar";
  const source = new Date(value);
  const argentinaTime = new Date(source.getTime() - 3 * 60 * 60 * 1000);
  const days = ["dom", "lun", "mar", "mie", "jue", "vie", "sab"];
  const months = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"];
  const day = days[argentinaTime.getUTCDay()];
  const date = String(argentinaTime.getUTCDate()).padStart(2, "0");
  const month = months[argentinaTime.getUTCMonth()];
  const hour = String(argentinaTime.getUTCHours()).padStart(2, "0");
  const minute = String(argentinaTime.getUTCMinutes()).padStart(2, "0");
  return `${day}, ${date} ${month}, ${hour}:${minute}`;
}

/**
 * LA VISTA DE TORNEOS, ADENTRO DE LA APP
 *
 * POR QUE ESTE ARCHIVO EXISTE
 *
 * Esta pantalla vivia adentro de `components/arena-experience.tsx`, que tiene 5.773 lineas y
 * **268.783 bytes**: un limite de 270.000 que una prueba vigila, y que ademas exige que el archivo
 * siga bajando, no que vuelva a crecer. Quedaban 1.217 bytes de margen. Cualquier mejora ahi era
 * imposible: no entraba.
 *
 * Sacar la vista a su propio archivo resuelve las dos cosas a la vez. El archivo grande baja, y
 * esta pantalla se puede leer de una sentada, que es lo que hace falta para poder mejorarla.
 *
 * LAS DECISIONES DE DISEÑO
 *
 * 1. **La fecha es la unidad de navegacion.** Antes la tira de fechas estaba arriba de todo y los
 *    partidos de la fecha elegida aparecian abajo, pero sin decir cual estaba elegida ni cuanto
 *    faltaba de cada una. Ahora cada fecha muestra su avance (3/6) y la activa se marca de verdad.
 *
 * 2. **La tabla es una tabla.** El portal publico ya se corrigio asi y esta pantalla tenia el mismo
 *    problema: filas hechas de botones con seis numeros sueltos, sin encabezado que los explique.
 *    Un lector de pantalla no puede anunciar "Puntos: 12" si no hay columna de puntos.
 *
 * 3. **Los datos llegan calculados.** No se suma nada aca: las posiciones vienen del motor unico
 *    `lib/standings.ts`, el mismo que decide que equipo pasa de ronda. Si esta pantalla calculara
 *    por su cuenta, el organizador veria una tabla y el sistema clasificaria por otra.
 *
 * 4. **La fecha activa la elige quien mira, y se puede compartir.** Los botones de compartir se
 *    mantienen, porque son la razon por la que esta pantalla se usa el dia del partido.
 *
 * NO se toca la barra de pestañas ni las clases compartidas (`.screen-header`, `.console-panel`,
 * `.team-crest`, `.match-tile`, `.mini-stat`): las usan otras pantallas y cambiarlas rompe en otro
 * lado. Todo lo propio de esta vista va con prefijo `tm-`.
 */

/** Lo minimo que necesita un partido de una fecha, para no arrastrar tipos mas grandes. */
export type PartidoDeFecha = {
  id: string;
  status: string;
  home_score: number | null;
  away_score: number | null;
  scheduled_at: string | null;
  homeTeam?: { id: string; short_name?: string | null; name?: string | null } | null;
  awayTeam?: { id: string | null; short_name?: string | null; name?: string | null } | null;
  venue?: { name?: string | null } | null;
};

/** Una fecha del torneo: su etiqueta, su avance y sus partidos. */
export type FechaResumen = {
  key: string;
  label: string;
  finalCount: number;
  matches: PartidoDeFecha[];
};

/**
 * El componente es generico sobre el tipo de fecha.
 *
 * No es adorno: quien lo usa tiene su propio tipo (`RoundSummary`, definido en arena-experience) y
 * necesita recibir de vuelta ESE tipo en el callback de compartir, no una copia parecida. Con el
 * generico, `onCompartirFecha` conserva el tipo exacto del padre y no hay que castear nada.
 */
type Props<TFecha extends FechaResumen> = {
  /** El encabezado de pantalla, que lo sigue armando quien usa este componente. */
  cabecera: React.ReactNode;

  /** La placa de la copa, cuando el torneo es de eliminacion directa. */
  eliminatorias?: React.ReactNode;
  /**
   * El torneo ES de eliminacion directa.
   *
   * Entonces no hay tabla que mostrar: el torneo entero ES el cuadro de cruces. Se usa para que la
   * pantalla muestre el cuadro y no una tabla de cero puntos -que era el reporte del dueño: "en el
   * sorteo se arma como una llave, pero en el mismo torneo es como una tabla"- y para no ofrecer la
   * pestaña "Clasificacion", que no lleva a ninguna parte.
   */
  eliminacionDirecta?: boolean;
  torneoEsLiga: boolean;
  vista: "classification" | "bracket";
  onCambiarVista: (vista: "classification" | "bracket") => void;
  ranking: ArenaTeam[];
  grupos: ArenaTeam[][];
  fechas: TFecha[];
  fechaActiva: TFecha | null;
  onCompartirFecha: (fecha?: TFecha | null) => void;
  onCompartirGrupo?: (grupo: ArenaTeam[], indice: number) => void;
  onAbrirEquipo: (teamId: string) => void;
  mensajeCompartir?: string;
  /** Cuantos puestos clasifican, si el formato lo define. Cero significa que no se resalta ninguno. */
  clasifican?: number;
  /**
   * Cuantos torneos tiene vinculados el usuario, para el boton de "Mis torneos".
   *
   * EL NUMERO ES LA SEÑAL, no un adorno. El dueno reporto el 07/10/2026 que "el boton de mis torneos pasa
   * desapercibido", y una etiqueta sola no dice a donde lleva: "Mis torneos" puede ser uno o pueden ser ocho.
   * Con la cuenta adelante, el boton dice QUE HAY ADENTRO antes de tocarlo -es el "information scent" de
   * siempre: cuanto mas concreto el destino, mas se toca-. Si llega `undefined`, el chip no se dibuja: este
   * componente tambien se usa donde la cuenta no se conoce, y ahi no se inventa un cero.
   */
  cuantosTorneos?: number;
};

/** El escudo del equipo, con el mismo markup y las mismas clases compartidas de siempre. */
function Escudo({ team }: { team?: ArenaTeam | null }) {
  const badgeUrl = teamBadgeImage(team);
  return (
    <span
      className="team-crest"
      data-frame-shape={storedImageFrameShape(team?.badge_frame, "shield")}
      style={
        {
          "--crest": team?.primary_color ?? "#eec15c",
          ...storedImageFrameCssVars(team?.badge_frame, "shield")
        } as React.CSSProperties
      }
    >
      {badgeUrl ? <img alt="" src={badgeUrl} /> : <b>{team?.short_name ?? "FC"}</b>}
    </span>
  );
}

/** Un partido, con su marcador y donde se juega. El estado se deduce igual que en el portal. */
function estadoDe(partido: PartidoDeFecha, ahora: number | null) {
  // Sin la hora a mano -primer dibujado- se usa solo el estado guardado, para que el HTML del servidor
  // y el del navegador coincidan y no se rompa la hidratacion. Ver `lib/estado-de-partido.ts`.
  return ahora === null ? estadoSinFecha(partido) : estadoVisibleDe(partido, ahora);
}

function PartidoDeLaFecha({ partido, ahora }: { partido: PartidoDeFecha; ahora: number | null }) {
  const estado = estadoDe(partido, ahora);
  const marcador =
    estado === "programado"
      ? "VS"
      : estado === "final" || estado === "en-juego"
        ? `${partido.home_score ?? 0} - ${partido.away_score ?? 0}`
        : // No se jugo: no hay 0 a 0 que mostrar.
          "S/R";

  return (
    <li className="tm-partido" data-estado={estado}>
      <span className="tm-partido__equipo">
        <strong>{partido.homeTeam?.short_name ?? partido.homeTeam?.name ?? "LOC"}</strong>
      </span>
      <span className="tm-partido__marcador">
        {marcador}
        <span className="tm-solo-lectores">
          {estado === "programado"
            ? `Programado para el ${formatDate(partido.scheduled_at)}`
            : estado === "final" || estado === "en-juego"
              ? `Resultado ${partido.home_score ?? 0} a ${partido.away_score ?? 0}`
              : `${etiquetaDeEstado(estado)}: estaba para el ${formatDate(partido.scheduled_at)}`}
        </span>
      </span>
      <span className="tm-partido__equipo tm-partido__equipo--visita">
        <strong>{partido.awayTeam?.short_name ?? partido.awayTeam?.name ?? "VIS"}</strong>
        <small>{partido.venue?.name ?? formatDate(partido.scheduled_at)}</small>
      </span>
    </li>
  );
}

/** La tira de fechas y los partidos de la fecha elegida. */
function PanelFechas<TFecha extends FechaResumen>({
  fechas,
  activa,
  onElegir,
  onCompartir,
  equipos,
  ahora
}: {
  fechas: TFecha[];
  activa: TFecha;
  onElegir: (fecha: TFecha) => void;
  onCompartir: (fecha?: TFecha | null) => void;
  equipos: ArenaTeam[];
  ahora: number | null;
}) {
  const completos = activa.matches.filter((partido) => partido.status === "final").length;
  const completo = completos >= activa.matches.length && activa.matches.length > 0;
  /*
    "Proximos" tiene que ser proximos de verdad: antes se llevaba los cuatro primeros que no estuvieran
    cerrados, asi que una fecha del mes pasado llena de partidos sin jugar ocupaba el lugar de lo que
    si viene. Mientras no se sabe la hora (primer dibujado) se mantiene el criterio viejo, para que el
    servidor y el navegador dibujen lo mismo.
  */
  const proximos =
    ahora === null
      ? activa.matches.filter((partido) => partido.status !== "final").slice(0, 4)
      : proximosPartidos(activa.matches, 4, ahora);
  const jugados = activa.matches.filter((partido) => partido.status === "final").slice(0, 4);
  const aMostrar = proximos.length ? proximos : jugados;
  const libres = equipos.filter(
    (equipo) => !activa.matches.some((partido) => partido.homeTeam?.id === equipo.id || partido.awayTeam?.id === equipo.id)
  );

  return (
    <section className="tm-fechas" aria-labelledby="tm-fechas-titulo">
      <header className="tm-fechas__cabecera">
        <div>
          <span className="tm-kicker">Liga por fechas</span>
          <h2 id="tm-fechas-titulo">{activa.label}</h2>
          <p className="tm-nota">
            {completo ? "Fecha completa" : `${completos} de ${activa.matches.length} partidos jugados`}
            {libres.length && libres.length <= 2 ? ` / Libre: ${libres.map((equipo) => equipo.short_name).join(", ")}` : ""}
          </p>
        </div>
        <button className="tm-compartir" onClick={() => onCompartir(activa)} type="button">
          <Share2 size={15} />
          Compartir fecha
        </button>
      </header>

      <div className="tm-fechas__tira" role="group" aria-label="Elegir una fecha">
        {fechas.slice(0, 12).map((fecha) => {
          const jugadosDeLaFecha = fecha.matches.filter((partido) => partido.status === "final").length;
          const esActiva = fecha.key === activa.key;
          return (
            <button
              aria-current={esActiva ? "true" : undefined}
              className={esActiva ? "is-activa" : ""}
              key={fecha.key}
              onClick={() => onElegir(fecha)}
              type="button"
            >
              <span>{fecha.label}</span>
              <b>
                {jugadosDeLaFecha}/{fecha.matches.length}
              </b>
            </button>
          );
        })}
      </div>

      {aMostrar.length ? (
        <ol className="tm-partidos">
          {aMostrar.map((partido) => (
            <PartidoDeLaFecha key={partido.id} partido={partido} ahora={ahora} />
          ))}
        </ol>
      ) : (
        <p className="tm-nota">Esta fecha todavia no tiene partidos cargados.</p>
      )}
    </section>
  );
}

/**
 * El podio compacto.
 *
 * Este bloque YA EXISTIA en la pantalla y se habia quedado afuera al mudar la vista. Se repone tal
 * cual, con sus clases originales (`standings-compact`, `standings-row`), que siguen definidas en
 * globals.css: asi se ve exactamente como se veia.
 *
 * La tabla completa va AL LADO de esto, no en su lugar. Son dos formas de ver lo mismo -una rapida
 * para el telefono, una con todas las columnas- y las dos estaban antes.
 */
function PodioCompacto({
  equipos,
  onAbrirEquipo
}: {
  equipos: ArenaTeam[];
  onAbrirEquipo: (teamId: string) => void;
}) {
  return (
    <div className="standings-compact league-podium">
      {equipos.map((equipo, indice) => (
        <button className="standings-row" key={equipo.id} onClick={() => onAbrirEquipo(equipo.id)} type="button">
          <span>{indice + 1}</span>
          <Escudo team={equipo} />
          <strong>{equipo.short_name}</strong>
          <b>{equipo.points ?? 0}</b>
          <small>
            {equipo.played ?? 0} PJ / GF {equipo.goalsFor ?? 0} / GC {equipo.goalsAgainst ?? 0} / DG {equipo.goalDiff ?? 0}
          </small>
        </button>
      ))}
    </div>
  );
}

/** La tabla de posiciones: un `<table>` de verdad, con encabezados que se anuncian. */
function TablaPosiciones({
  equipos,
  titulo,
  clasifican,
  onAbrirEquipo,
  onCompartirGrupo,
  mensajeCompartir
}: {
  equipos: ArenaTeam[];
  titulo: string;
  clasifican: number;
  onAbrirEquipo: (teamId: string) => void;
  onCompartirGrupo?: (grupo: ArenaTeam[], indice: number) => void;
  mensajeCompartir?: string;
}) {
  const idTitulo = useId();
  return (
    <section className="tm-tabla-bloque" aria-labelledby={idTitulo}>
      <header className="tm-tabla-bloque__cabecera">
        <div>
          <span className="tm-kicker">Posiciones</span>
          <h2 id={idTitulo}>{titulo}</h2>
        </div>
        {onCompartirGrupo ? (
          <button className="tm-compartir" onClick={() => onCompartirGrupo(equipos, 0)} type="button">
            <Share2 size={15} />
            Compartir
          </button>
        ) : null}
      </header>

      {mensajeCompartir ? <p className="tm-nota">{mensajeCompartir}</p> : null}

      <div className="tm-tabla-scroll">
        <table className="tm-tabla">
          <caption className="tm-solo-lectores">
            Tabla de posiciones. Partidos jugados, ganados, empatados, perdidos, goles a favor y en contra, diferencia y puntos.
          </caption>
          <thead>
            <tr>
              <th scope="col">
                <span aria-hidden="true">#</span>
                <span className="tm-solo-lectores">Puesto</span>
              </th>
              <th scope="col">Equipo</th>
              <th scope="col">PJ</th>
              <th className="tm-col-sec" scope="col">
                G
              </th>
              <th className="tm-col-sec" scope="col">
                E
              </th>
              <th className="tm-col-sec" scope="col">
                P
              </th>
              <th className="tm-col-sec" scope="col" title="Goles a favor">
                GF
              </th>
              <th className="tm-col-sec" scope="col" title="Goles en contra">
                GC
              </th>
              <th scope="col" title="Diferencia de gol">
                DG
              </th>
              <th scope="col">Pts</th>
            </tr>
          </thead>
          <tbody>
            {equipos.map((equipo, indice) => (
              <tr data-clasifica={clasifican > 0 && indice < clasifican ? "si" : undefined} key={equipo.id}>
                <td>{indice + 1}</td>
                <th scope="row">
                  <button className="tm-equipo" onClick={() => onAbrirEquipo(equipo.id)} type="button">
                    <Escudo team={equipo} />
                    <span>{equipo.short_name || equipo.name}</span>
                  </button>
                </th>
                <td>{equipo.played ?? 0}</td>
                <td className="tm-col-sec">{equipo.won ?? 0}</td>
                <td className="tm-col-sec">{equipo.drawn ?? 0}</td>
                <td className="tm-col-sec">{equipo.lost ?? 0}</td>
                <td className="tm-col-sec">{equipo.goalsFor ?? 0}</td>
                <td className="tm-col-sec">{equipo.goalsAgainst ?? 0}</td>
                <td>{(equipo.goalDiff ?? 0) > 0 ? `+${equipo.goalDiff}` : (equipo.goalDiff ?? 0)}</td>
                <td className="tm-puntos">{equipo.points ?? 0}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}

/** Los grupos de un torneo de copa. Se mantiene la tabla corta de cuatro por grupo. */
function ClasificacionGrupos({
  grupos,
  onAbrirEquipo,
  onCompartirGrupo
}: {
  grupos: ArenaTeam[][];
  onAbrirEquipo: (teamId: string) => void;
  onCompartirGrupo?: (grupo: ArenaTeam[], indice: number) => void;
}) {
  if (!grupos.length) return null;
  return (
    <section className="tm-grupos" aria-label="Clasificacion por grupos">
      {grupos.map((grupo, indice) => (
        <article className="tm-grupo" key={`grupo-${indice}`}>
          <header>
            <strong>Grupo {String.fromCharCode(65 + indice)}</strong>
            {onCompartirGrupo ? (
              <button className="tm-compartir tm-compartir--chico" onClick={() => onCompartirGrupo(grupo, indice)} type="button">
                <Share2 size={14} />
                Compartir
              </button>
            ) : null}
          </header>
          <ol>
            {grupo.map((equipo, puesto) => (
              <li key={equipo.id}>
                <button onClick={() => onAbrirEquipo(equipo.id)} type="button">
                  <span className="tm-grupo__puesto">{puesto + 1}</span>
                  <Escudo team={equipo} />
                  <strong>{equipo.short_name || equipo.name}</strong>
                  <b>{equipo.points ?? 0}</b>
                </button>
              </li>
            ))}
          </ol>
        </article>
      ))}
    </section>
  );
}

export function LeagueBoard<TFecha extends FechaResumen>({
  cabecera,
  eliminatorias,
  eliminacionDirecta = false,
  torneoEsLiga,
  vista,
  onCambiarVista,
  ranking,
  grupos,
  fechas,
  fechaActiva,
  onCompartirFecha,
  onCompartirGrupo,
  onAbrirEquipo,
  mensajeCompartir,
  clasifican = 0,
  cuantosTorneos
}: Props<TFecha>) {
  /*
    La fecha elegida vive aca adentro, y no en el padre, a proposito.

    En la version anterior la tira de fechas parecia navegacion pero no lo era: cada boton llamaba
    a `shareLeagueRound`, que genera una imagen para mandar por WhatsApp. O sea que tocar "Fecha 3"
    abria el menu de compartir en vez de mostrar la fecha 3, y la fecha que se veia era siempre la
    que `featuredRoundSummary` eligiera por su cuenta. Un control que parece un selector y hace otra
    cosa es peor que no tenerlo.

    Ahora la tira NAVEGA y el boton "Compartir fecha" compartre. Y como elegir una fecha es una
    decision de quien mira y no un dato del torneo, el estado se queda aca: el padre no se entera ni
    tiene que cambiar.
  */
  const [claveElegida, setClaveElegida] = useState<string | null>(null);
  // La hora del navegador, y solo despues de montar: el por que esta en `lib/use-ahora.ts`.
  const ahora = useAhora();
  const activa = fechas.find((fecha) => fecha.key === claveElegida) ?? fechaActiva ?? fechas[0] ?? null;
  const mostrarClasificacion = !eliminacionDirecta && (torneoEsLiga || vista === "classification");

  return (
    <div className="tm-torneo">
      {/*
        La entrada al menu de torneos, desde la pestaña de la barra de abajo.

        Va como ENLACE y no como un cambio de pestaña a mano, y eso es lo importante: abrir el panel
        despues de cambiar de pestaña dejaba el menu cortado -el resumen, los filtros y la primera
        tarjeta, y despues una franja negra que no respondia-. Pidiendolo por la direccion, el panel
        es el dibujo inicial de la pantalla y no un cambio en el medio. Es el mismo camino que usa
        cada tarjeta del menu para abrir su torneo.

        Va arriba del titulo porque es la salida de este torneo hacia los demas: en el orden en que
        se lee la pantalla -de donde puedo ir, que estoy viendo, que dicen los numeros- es lo
        primero que hace falta si el torneo que aparece no es el que uno queria.

        Y ES UN `<a>`, NO UN `<Link>` DE NEXT. Esto es el arreglo del 07/10/2026: el dueño reporto que
        este boton "no funciona". Era exactamente eso. `<Link>` navega en el cliente, sin recargar, asi que
        la pantalla que ya estaba montada recibia un cambio de direccion y no volvia a dibujarse: el panel
        -que por la nota de arriba TIENE que ser el dibujo inicial- no se abria nunca. Con un `<a>` el
        navegador pide la direccion de nuevo y el panel entra como dibujo inicial, que es como fue pensado.

        De paso, el rotulo paso de "Menu de torneos" a "Mis torneos", que es como lo nombro el dueño.
      */}
      <a className="tm-menu-torneos" href="/app?tab=home&foco=torneos">
        <Trophy aria-hidden="true" size={18} />
        <span className="tm-menu-torneos__texto">
          <strong>Mis torneos</strong>
          <small>Ver todos, con la organización y los pagos</small>
        </span>
        {/* La cuenta adelante: dice que hay adentro antes de tocarlo. Ver la nota del prop. */}
        {cuantosTorneos ? (
          <b className="tm-menu-torneos__cuantos">{cuantosTorneos === 1 ? "1 torneo" : `${cuantosTorneos} torneos`}</b>
        ) : null}
        <ChevronRight aria-hidden="true" size={16} />
      </a>

      {cabecera}

      {torneoEsLiga && fechas.length && activa ? (
        <PanelFechas
          activa={activa}
          ahora={ahora}
          equipos={ranking}
          fechas={fechas}
          onCompartir={onCompartirFecha}
          onElegir={(fecha) => {
            /* Cambiar de fecha reemplaza media pantalla: la transicion evita el salto seco. */
            latidoAlTocar();
            conTransicionDeVista(() => setClaveElegida(fecha.key));
          }}
        />
      ) : null}

      {(!eliminacionDirecta && !torneoEsLiga) || grupos.length > 1 ? (
        <section className="tm-pestanias" aria-label="Vista de la competicion">
          <button
            aria-pressed={vista === "classification"}
            className={vista === "classification" ? "is-activa" : ""}
            onClick={() => {
              latidoAlTocar();
              conTransicionDeVista(() => onCambiarVista("classification"));
            }}
            type="button"
          >
            Clasificacion
          </button>
          <button
            aria-pressed={vista === "bracket"}
            className={vista === "bracket" ? "is-activa" : ""}
            onClick={() => {
              latidoAlTocar();
              conTransicionDeVista(() => onCambiarVista("bracket"));
            }}
            type="button"
          >
            Eliminatorias
          </button>
        </section>
      ) : null}

      {eliminacionDirecta ? (
        eliminatorias ?? null
      ) : !ranking.length ? (
        <section className="tm-vacio">
          <Trophy />
          <h2>Sin tabla todavia</h2>
          <p>La clasificacion aparece cuando haya equipos reales en tu torneo.</p>
        </section>
       ) : mostrarClasificacion ? (
         <>
           {/*
             El podio va SIEMPRE que se vea una clasificacion, no solo en los torneos de liga.

             Esta rama es exactamente `torneoEsLiga || vista === "classification"`, que era la
             condicion original de `StandingCompact` en `arena-experience.tsx`. Al mudar la vista se
             habia dejado el podio solo para las ligas, asi que en una copa por grupos -cuando el
             usuario elige "Clasificacion"- la tabla aparecia sin el resumen de arriba que ya tenia.
           */}
           <PodioCompacto equipos={ranking} onAbrirEquipo={onAbrirEquipo} />
           <TablaPosiciones
            clasifican={torneoEsLiga ? clasifican : 0}
            equipos={ranking}
            mensajeCompartir={mensajeCompartir}
            onAbrirEquipo={onAbrirEquipo}
            onCompartirGrupo={torneoEsLiga && grupos.length <= 1 ? undefined : onCompartirGrupo}
            titulo={torneoEsLiga && grupos.length <= 1 ? "Tabla general" : "Clasificacion"}
          />
          {!torneoEsLiga || grupos.length > 1 ? (
            <ClasificacionGrupos grupos={grupos} onAbrirEquipo={onAbrirEquipo} onCompartirGrupo={onCompartirGrupo} />
          ) : null}
        </>
      ) : (
        eliminatorias ?? null
      )}
    </div>
  );
}
