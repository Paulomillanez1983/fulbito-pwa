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
 * PENDIENTE" ("Inscribi <mi equipo> en esta copa") y el equipo ya venia PRESELECCIONADO. La forma la fija
 * el diseno acordado con el dueno (`diseno-aceptacion-paso-a-paso.md`, §2): UN PASO POR PANTALLA y LOS
 * PASOS SIEMPRE MONTADOS para no perder lo cargado. Las DOS invitaciones (torneo y club) usan ESTE wizard.
 *
 * ---------------------------------------------------------------------------
 * TERCERA VUELTA (08/10/2026): EL DUEÑO LE PUSO 4/10 Y PIDIO 10/10
 * ---------------------------------------------------------------------------
 *
 * Sus palabras: "no tenemos que tener un formulario como el que tenemos actualmente, con mucho texto que el
 * usuario tiene que estar leyendo un monton. No se entiende nada. Tiene que ser una UX, una experiencia
 * proactiva que guie al usuario, que el usuario vea y sepa que tiene que hacer apenas mira." Y ademas:
 * "marketing 10/10" - el texto tiene que VENDER lo que gana, no describir el tramite.
 *
 * Las tres capturas que se miraron como prueba del rechazo mostraban, letra por letra, lo que habia que
 * eliminar. Lo que se hizo, EN LA PRESENTACION (la logica de los cuatro pasos y las dos rutas NO se toco):
 *
 *   1. SE ACABARON LOS PARRAFOS. Las frases de mas de una linea se borraron o se volvieron etiqueta.
 *      Presupuesto: 10 palabras explicativas por pantalla. Lo demas son titulares, etiquetas, chips y
 *      valores, que se escanean sin leer.
 *   2. SE ACABARON LOS BOTONES QUE COMPITEN. Una pantalla = una decision + UN boton principal; el unico
 *      secundario es un "Volver" discreto. Y NO HAY BOTONES DESHABILITADOS: si no se puede seguir, el
 *      motivo aparece en la misma linea del boton (`invitacion-wizard__bloqueo`), no en un gris muerto.
 *   3. EL CARTEL DE LA INVITACION APARECE UNA SOLA VEZ, en el paso 1. En los pasos 2 a 4 la invitacion se
 *      recuerda en UNA linea ("Copa Prueba · 5v5 · arranca 9/10"), no en la placa entera repetida.
 *   4. CERO TEXTO CONDICIONAL EN EL CAMINO NORMAL. El "Volve al paso anterior y elegi con que equipo jugas"
 *      era el sintoma de un estado que nunca deberia ser alcanzable: el paso 3 solo se abre con equipo
 *      elegido, asi que el mensaje se fue. Los avisos de casos raros (banda de edad, equipo que ya esta en
 *      otro club) solo existen cuando el caso existe, y son UNA linea.
 *   5. EL RESUMEN ES UN TICKET Y VA SOLO AL FINAL. Se terminaron el "Sin elegir" y el "Todavia ninguno" en
 *      la misma pantalla donde el usuario todavia tiene que elegir. Si un dato no existe, su fila no existe.
 *   6. EL ESTADO VACIO INVITA, NO DIAGNOSTICA. Sin equipos, la pantalla es UN boton grande ("Crea tu equipo
 *      y entra") y una linea. Antes eran tres botones, un recuadro que se leia como error y el principal
 *      escondido debajo de la barra de pestañas.
 *   7. EL ALTA NO ES UN FORMULARIO. A la vista: el ESCUDO VIVO, el nombre y el color (tocable, en muestras).
 *      La sigla se genera del nombre; el barrio y el club se difieren ("los completas despues"). Si la copa
 *      es por banda de anos se pregunta ahi mismo, con la frase humana del dueno: "¿De que anio son los
 *      pibes?".
 *
 * ---------------------------------------------------------------------------
 * LA TRAMPA QUE MAS IMPORTA: LA BANDA DE ANOS
 * ---------------------------------------------------------------------------
 *
 * El disparador `tournament_teams_categoria` (BEFORE INSERT) LANZA EXCEPCION si el torneo tiene banda por
 * edad y el equipo NO tiene `birth_year_from/to`. Por eso el alta la exige cuando la invitacion la pide, y
 * por eso, antes de aceptar, se comprueba que la banda del equipo ELEGIDO cruce con la del torneo (con la
 * MISMA funcion que usa la ruta `/api/tournament-teams`: `compitenEnLaMismaCategoria`). Si no cruza, se
 * avisa ANTES de tocar el boton final.
 *
 * Y hay un dato duro que no se puede diferir: `lib/team-category-input.ts` (regla 1) rechaza una categoria
 * sin club -"La categoria se carga dentro de un club"-. Por eso, cuando la copa es por banda, la pregunta
 * del anio trae consigo `TeamCategoryPicker`, que primero pregunta de que club es el equipo. No es un campo
 * de mas: es la unica puerta por la que la banda puede existir.
 *
 * ---------------------------------------------------------------------------
 * EL BLOQUEO DE EQUIPO PRO: COMO SE RESUELVE (SIN CALLEJON)
 * ---------------------------------------------------------------------------
 *
 * `app/api/tournament-teams/route.ts:104-139` exige un beneficio `team_pro` vigente para inscribir, y
 * `tests/security/no-free-teams.test.mjs` la custodia como "el unico ingreso del negocio". NO SE TOCA EL
 * MODELO DE NEGOCIO. Lo que se arregla es la EXPERIENCIA: el wizard SABE de antemano si el equipo elegido
 * tiene Equipo Pro (lo recibe por `proActivo`) y, cuando no lo tiene, no muestra un bloqueo: muestra el paso
 * que falta, con el precio a la vista (resuelto por el padre con `mergePaymentPlans`, la unica fuente de
 * precio) y un boton que dice lo que DESBLOQUEA ("Activar Equipo Pro y anotarme"), nunca lo que falta. El
 * pago no es un muro ni un cartel rojo. Si la ruta devolviera igual el 402 (`team_pro_required`) porque los
 * beneficios estaban viejos, se intercepta y se muestra el MISMO camino.
 *
 * ---------------------------------------------------------------------------
 * POR QUE VIVE ACA Y NO ADENTRO DE LA PANTALLA GRANDE
 * ---------------------------------------------------------------------------
 *
 * `components/arena-experience.tsx` tiene tope de peso (270.000 bytes) y 13 pruebas que lo vigilan (ver
 * `TOPE-DE-PESO.md`). Esta pieza vive en su propio archivo y la pantalla grande solo la monta.
 */

import { useEffect, useMemo, useState } from "react";
import { Check, ChevronLeft, LoaderCircle, ShieldCheck, ShieldPlus, Sparkles, Trophy, UserPlus } from "lucide-react";
import { TeamCategoryPicker } from "@/components/team-category-picker";
import { compitenEnLaMismaCategoria, seasonYear, type YearBand } from "@/lib/categories";
import { crearEscudoSvg } from "@/lib/escudo-generado";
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
  /** El escudo cargado (Equipo Pro), si lo tiene: la tarjeta del equipo lo muestra. */
  escudo?: string | null;
  /** El color propio del equipo, para el escudo dibujado cuando no hay imagen. */
  color?: string | null;
  /**
   * Si el equipo tiene Equipo Pro vigente. `false` dispara el camino de activacion (no un bloqueo).
   * `undefined` = no se sabe: el wizard intenta inscribir y, si la ruta pide Pro, muestra el camino.
   */
  proActivo?: boolean;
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

/**
 * Las cuatro paradas. El corte no es capricho: es el orden en que la persona resuelve el problema.
 *
 * `titulo` es el nombre corto del paso (el que muestra el progreso); `pregunta` es el titular grande que ve
 * el usuario, escrito como se le habla a alguien. Aca NO hay linea de ayuda por paso: la explicacion, cuando
 * hace falta, vive en el cuerpo de la pantalla y son diez palabras o menos.
 */
const PASOS = [
  { titulo: "La invitacion", pregunta: "Te invitaron a jugar" },
  { titulo: "Tu equipo", pregunta: "¿Con qué equipo jugás?" },
  { titulo: "Tus jugadores", pregunta: "¿Quiénes juegan?" },
  { titulo: "Confirmar", pregunta: "¿Confirmamos?" }
] as const;

function nacidosLabel(banda: YearBand | null): string {
  if (!banda) return "sin banda de edad";
  if (banda.from !== null && banda.to !== null) {
    return banda.from === banda.to ? `nacidos en ${banda.from}` : `nacidos en ${banda.from}-${banda.to}`;
  }
  if (banda.to !== null) return `nacidos hasta ${banda.to}`;
  return `nacidos en ${banda.from} o despues`;
}

/** `2026-10-09` -> `9/10`. La fecha de la copa, en el formato en que se dice en el barrio. */
function fechaCorta(fecha: string | null): string {
  if (!fecha) return "fecha a confirmar";
  const [anio, mes, dia] = fecha.split("-");
  if (!anio || !mes || !dia) return fecha;
  return `${Number(dia)}/${Number(mes)}`;
}

/** Las iniciales de un nombre, para el escudo dibujado: "Barrio Norte 2013" -> "BN2". */
function iniciales(texto: string): string {
  const palabras = (texto || "").trim().split(/\s+/).filter(Boolean);
  if (!palabras.length) return "FB";
  return palabras.slice(0, 3).map((palabra) => palabra[0]?.toUpperCase() ?? "").join("");
}

/**
 * EL ESCUDO DE UN EQUIPO, con el mismo dibujo de la app.
 *
 * Reusa `.team-crest`: la clase que ya usan el tablero, el cuadro de llaves y las fichas. Si el equipo tiene
 * un escudo cargado (Equipo Pro) se muestra la imagen; si no, la SIGLA sobre el color del club.
 */
function EscudoDeEquipo({ equipo }: { equipo: EquipoElegible }) {
  const sigla = (equipo.sigla || equipo.nombre || "").replace(/\s+/g, "").slice(0, 3).toUpperCase() || "EQ";
  return (
    <span className="team-crest" style={{ "--crest": equipo.color || "#eec15c" } as React.CSSProperties}>
      {equipo.escudo ? <img alt="" src={equipo.escudo} /> : <b>{sigla}</b>}
    </span>
  );
}

/**
 * LA PLACA: la invitacion, dibujada como la app dibuja sus placas. APARECE UNA SOLA VEZ, en el paso 1.
 *
 * Es el mismo material de la placa de vista previa (`app/i/[code]/og.webp`): fondo oscuro, anillo dorado, el
 * escudo adentro y el titular al lado. El escudo lo genera `crearEscudoSvg`, la funcion de
 * `lib/escudo-generado.ts` que usan el sorteo, el tablero y las placas de compartir.
 *
 * La linea de abajo VENDE: dice lo que el usuario gana ("tu equipo, en una copa de verdad"), no lo que tiene
 * que hacer para anotarse.
 */
function PlacaDeInvitacion({ invitacion }: { invitacion: InvitacionDeAceptacion }) {
  const esTorneo = invitacion.tipo === "torneo";
  const escudo = useMemo(
    () => crearEscudoSvg({ nombre: invitacion.titulo, shortName: iniciales(invitacion.titulo) }),
    [invitacion.titulo]
  );
  const chips: string[] = esTorneo
    ? [
        invitacion.formato,
        invitacion.equiposMax ? `Hasta ${invitacion.equiposMax} equipos` : "Cupo a confirmar",
        invitacion.fecha ? `Arranca el ${invitacion.fecha}` : "Fecha a confirmar",
        invitacion.cancha ?? "Cancha a confirmar",
        invitacion.banda ? nacidosLabel(invitacion.banda) : "Categoria libre",
        invitacion.cuota
      ]
    : [
        invitacion.categoria,
        invitacion.banda ? nacidosLabel(invitacion.banda) : "La banda la define el club"
      ];
  return (
    <section className="invitacion-placa" aria-label={esTorneo ? "Invitacion al torneo" : "Invitacion del club"}>
      <span className="invitacion-placa__eyebrow">
        {esTorneo ? <Trophy aria-hidden size={13} /> : <ShieldCheck aria-hidden size={13} />}
        {esTorneo ? "Invitación al torneo" : "El club te invita"}
      </span>
      <div className="invitacion-placa__cuerpo">
        <span className="invitacion-placa__escudo" dangerouslySetInnerHTML={{ __html: escudo.svg }} />
        <div className="invitacion-placa__texto">
          <h1>{invitacion.titulo}</h1>
          <p>{esTorneo ? "Tu equipo, en una copa de verdad." : "Sumá tu equipo a este club."}</p>
        </div>
      </div>
      <ul className="invitacion-placa__chips">
        {chips.map((chip) => (
          <li key={chip}>{chip}</li>
        ))}
      </ul>
    </section>
  );
}

/**
 * EL RECORDATORIO COMPACTO: en los pasos 2 a 4, la invitacion sigue a la vista, pero en UNA LINEA.
 *
 * Es la regla del presupuesto: el cartel entero ya se mostro en el paso 1. Repetirlo en cada paso era una de
 * las cosas que hacian que la pantalla no se entendiera. Aca queda lo justo para no perder el contexto:
 * "Copa Prueba · 5v5 · arranca 9/10".
 */
function RecordatorioDeInvitacion({ invitacion }: { invitacion: InvitacionDeAceptacion }) {
  const esTorneo = invitacion.tipo === "torneo";
  const partes = esTorneo
    ? [invitacion.titulo, invitacion.formato, `arranca ${fechaCorta(invitacion.fecha)}`]
    : [invitacion.titulo, invitacion.categoria];
  return (
    <p className="invitacion-recordatorio">
      <ShieldCheck aria-hidden size={14} />
      <strong>{partes.join(" · ")}</strong>
    </p>
  );
}

export function WizardDeAceptacion({
  equipos,
  invitacion,
  onListo,
  onSalir,
  onActivarPro,
  precioPro = null,
  proIncluye = [],
  problema
}: {
  equipos: EquipoElegible[];
  invitacion: InvitacionDeAceptacion | null;
  onListo?: () => void;
  onSalir?: () => void;
  /**
   * Camino de un toque hacia Equipo Pro cuando el equipo elegido no lo tiene. El padre abre el pago ahi
   * mismo: el wizard NO bloquea, explica y ofrece.
   */
  onActivarPro?: (equipo: EquipoElegible) => void;
  /**
   * EL PRECIO A LA VISTA, YA FORMATEADO (ej. "$ 17.999"). El padre lo resuelve con `mergePaymentPlans`
   * sobre `billing_plan_settings` -la unica fuente de precio-. Si no se pudo confirmar, llega `null` y el
   * paso lo omite: nunca se muestra un precio recordado.
   */
  precioPro?: string | null;
  /** Que incluye Equipo Pro, tal como lo publica la base: se listan para que se vea a que se entra. */
  proIncluye?: string[];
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
  /* Se prende si la ruta contesto 402 (team_pro_required): entonces el paso final ofrece activar Pro. */
  const [proRequerido, setProRequerido] = useState(false);
  const [origin, setOrigin] = useState("");
  /*
   * POR QUE NO HAY BOTONES DESHABILITADOS. Un boton gris no explica nada: el usuario toca, no pasa nada, y
   * no sabe por que. Cuando no se puede avanzar, el motivo se escribe aca y se muestra EN LA MISMA LINEA del
   * boton (`invitacion-wizard__bloqueo`). El paso no cambia y el boton sigue vivo.
   */
  const [bloqueo, setBloqueo] = useState("");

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
   * Se usa la MISMA regla que la ruta `/api/tournament-teams` (`compitenEnLaMismaCategoria`), no una copia:
   * si la ruta y la pantalla decidieran por su cuenta, la pantalla diria que si y la base rechazaria la
   * inscripcion. Es un caso raro: por eso su texto es UNA linea y solo existe cuando el caso existe.
   */
  const avisoDeCategoria = useMemo(() => {
    if (!elegido || !banda || invitacion?.tipo !== "torneo") return "";
    const delEquipo: YearBand | null =
      elegido.birthYearFrom === null && elegido.birthYearTo === null
        ? null
        : { from: elegido.birthYearFrom ?? null, to: elegido.birthYearTo ?? null };
    if (!delEquipo) {
      return "Ese equipo no tiene categoría por edad: cargala antes de inscribirlo.";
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
        ? "Ese equipo no juega esta categoría."
        : "Ese equipo no juega esta categoría, y el organizador no habilitó la excepción de un año.";
    }
    return "";
  }, [elegido, banda, invitacion]);

  /*
   * EL CAMINO DE EQUIPO PRO, DECIDIDO ANTES DE TOCAR EL BOTON FINAL.
   *
   * `proActivo === false` (un equipo recien creado SIEMPRE lo es, porque el alta gratuita no entrega
   * beneficios) o el 402 que devolvio la ruta. Con eso el wizard no muestra un cartel de bloqueo: muestra el
   * paso que falta.
   */
  const necesitaPro = Boolean(
    invitacion?.tipo === "torneo" && elegido && (elegido.proActivo === false || proRequerido)
  );

  /* Los dos motivos por los que un equipo no se puede elegir, con nombre propio. */
  const motivoParaNoElegir = (equipo: EquipoElegible): string => {
    if (invitacion?.tipo === "torneo" && equipo.yaInscripto) {
      return "Ya está anotado en esta copa";
    }
    if (invitacion?.tipo === "club" && equipo.clubActual) {
      return `Ya juega en ${equipo.clubActual}`;
    }
    return "";
  };

  async function aceptar() {
    if (!invitacion || !elegido) return;
    setEnviando(true);
    setError("");
    setBloqueo("");
    try {
      if (invitacion.tipo === "torneo") {
        const respuesta = await fetch("/api/tournament-teams", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ teamId: elegido.id, inviteCode: invitacion.codigo })
        });
        const json = (await respuesta.json().catch(() => ({}))) as { error?: string; code?: string };
        /*
         * LA RUTA PIDE EQUIPO PRO (402). No se muestra el error crudo: se deja el paso abierto para que el
         * invitado active Equipo Pro con un toque y su equipo entre.
         */
        if (respuesta.status === 402 || json.code === "team_pro_required") {
          setProRequerido(true);
          return;
        }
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

  /* La pantalla de resultado, en la jerga de la app: "Listo, quedaste anotado", no "Operacion exitosa". */
  if (listo) {
    return (
      <div className="invitacion-wizard">
        <div className="torneo-creado">
          <div className="torneo-creado__sello">
            <Check size={22} />
          </div>
          <strong>Listo, quedaste anotado</strong>
          <span className="torneo-creado__nombre">
            {invitacion?.tipo === "torneo" ? `Ya estás en ${invitacion.titulo}` : `Tu equipo entró a ${invitacion?.titulo}`}
          </span>
          {elegido ? (
            <small>
              Juega <strong>{elegido.nombre}</strong>
              {invitacion?.tipo === "club" ? ` como ${invitacion.categoria}` : ""}. El organizador ya tiene el aviso.
            </small>
          ) : null}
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

  /* Invitacion caida: se dice claro y se ofrece pedir una nueva. */
  if (problema || !invitacion) {
    return (
      <div className="invitacion-wizard">
        <section className="invitacion-wizard__panel">
          <span className="invitacion-etiqueta">Invitación</span>
          <h1>Esta invitación ya no sirve</h1>
          <p>
            {problema ||
              "Venció, la revocaron o ya se usó. Pedile una nueva al organizador: se genera en el momento."}
          </p>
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
  /* El paso final solo ofrece activar Pro si hay a quien pedirselo; si no, cae en el boton de siempre. */
  const muestraCaminoPro = necesitaPro && Boolean(onActivarPro);
  const sinEquipos = listaEquipos.length === 0;

  /*
   * EL UNICO BOTON PRINCIPAL DE CADA PANTALLA. Vive en el pie, siempre en el mismo lugar, y su etiqueta dice
   * lo que hace. Si el paso no se puede cerrar, no se deshabilita: se explica en la misma linea.
   */
  const principal = (() => {
    if (paso === 0) {
      return { etiqueta: "Quiero jugar", onClick: () => setPaso(1) };
    }
    if (paso === 1) {
      return {
        etiqueta: "Seguir",
        onClick: () => {
          if (!elegido) return setBloqueo("Elegí un equipo para seguir.");
          if (avisoDeCategoria) return setBloqueo(avisoDeCategoria);
          setBloqueo("");
          setPaso(2);
        }
      };
    }
    if (paso === 2) {
      return { etiqueta: "Los invito después", onClick: () => setPaso(3) };
    }
    return null;
  })();

  return (
    <div className="invitacion-wizard">
      <header className="alta-pasos__cabecera invitacion-wizard__cabecera">
        <div className="alta-pasos__cuenta">
          <span>
            Paso {paso + 1} <b>de {PASOS.length}</b> · {PASOS[paso].titulo}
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
        <strong>{PASOS[paso].pregunta}</strong>
      </header>

      {/* En los pasos 2 a 4, la invitacion sigue presente, pero en UNA linea. */}
      {paso > 0 ? <RecordatorioDeInvitacion invitacion={invitacion} /> : null}

      {/*
        LOS PASOS NO SE DESMONTAN. Los campos dejados sin `value` de React pierden su valor si el navegador
        los saca del arbol; por eso los cuatro se dibujan siempre y solo se muestra uno.
      */}
      <div className="invitacion-wizard__paso" hidden={paso !== 0}>
        {/* LA PLACA PRIMERO, Y UNA SOLA VEZ: se ve que se juega antes que cualquier otra cosa. */}
        <PlacaDeInvitacion invitacion={invitacion} />
      </div>

      <div className="invitacion-wizard__paso" hidden={paso !== 1}>
        {sinEquipos && !creando ? (
          /* EL ESTADO VACIO INVITA: un boton grande y una linea. Nada de diagnosticos ni de recuadros. */
          <>
            <button className="invitacion-wizard__vacio" onClick={() => setCreando(true)} type="button">
              <ShieldPlus aria-hidden size={20} /> Creá tu equipo y entrá
            </button>
            <p className="invitacion-wizard__guia">Todavía no tenés equipo acá.</p>
          </>
        ) : (
          <>
            {!sinEquipos ? (
              <div className="invitacion-wizard__equipos">
                {listaEquipos.map((equipo) => {
                  const motivo = motivoParaNoElegir(equipo);
                  const seleccionado = equipo.id === equipoId;
                  /* Un equipo que no se puede elegir NO es un boton gris: es una tarjeta con su motivo. */
                  if (motivo) {
                    return (
                      <div className="invitacion-wizard__equipo invitacion-wizard__equipo--bloqueado" key={equipo.id}>
                        <EscudoDeEquipo equipo={equipo} />
                        <span className="invitacion-wizard__equipo-texto">
                          <strong>
                            {equipo.nombre}
                            <em>{motivo}</em>
                          </strong>
                        </span>
                      </div>
                    );
                  }
                  return (
                    <button
                      aria-pressed={seleccionado}
                      className={`invitacion-wizard__equipo ${seleccionado ? "is-elegido" : ""}`}
                      key={equipo.id}
                      onClick={() => {
                        setEquipoId(equipo.id);
                        setError("");
                        setBloqueo("");
                      }}
                      type="button"
                    >
                      <EscudoDeEquipo equipo={equipo} />
                      <span className="invitacion-wizard__equipo-texto">
                        <strong>
                          {equipo.nombre}
                          {equipo.sigla ? <em>{equipo.sigla}</em> : null}
                        </strong>
                      </span>
                    </button>
                  );
                })}

                <button
                  aria-pressed={false}
                  className={`invitacion-wizard__equipo invitacion-wizard__equipo--nuevo ${creando ? "is-elegido" : ""}`}
                  onClick={() => setCreando(true)}
                  type="button"
                >
                  <span className="invitacion-wizard__equipo-mas">
                    <ShieldPlus size={18} />
                  </span>
                  <span className="invitacion-wizard__equipo-texto">
                    <strong>+ Equipo nuevo</strong>
                  </span>
                </button>
              </div>
            ) : null}

            {/* El alta vive SIEMPRE montada: "+ Equipo nuevo" solo la revela. */}
            <div className="invitacion-wizard__alta" hidden={!creando}>
              <AltaDeEquipoEnInvitiacion
                bandaRequerida={Boolean(banda)}
                codigoTorneo={invitacion.tipo === "torneo" ? invitacion.codigo : null}
                onCreado={(equipo) => {
                  setCreado(equipo);
                  setEquipoId(equipo.id);
                  setCreando(false);
                  setError("");
                  setBloqueo("");
                }}
              />
            </div>
          </>
        )}

        {/* Aviso de caso raro: el equipo ya esta en otro club y aceptar lo MUEVE. Una linea, cuando pasa. */}
        {invitacion.tipo === "club" && elegido?.clubActual ? (
          <p className="invitacion-wizard__aviso-linea">
            {elegido.nombre} ya esta en {elegido.clubActual}. Si aceptás, pasa a {invitacion.titulo}: un equipo
            pertenece a un club por vez.
          </p>
        ) : null}
        {avisoDeCategoria ? <p className="invitacion-wizard__aviso-linea">{avisoDeCategoria}</p> : null}
      </div>

      <div className="invitacion-wizard__paso" hidden={paso !== 2}>
        {/* ESTE ES EL PREMIO DE HABER PAGADO, Y SE DICE EN UNA LINEA: sumarse al plantel es gratis. */}
        <p className="invitacion-wizard__guia">
          Sumar jugadores es <strong>gratis</strong>.
        </p>
        <div className="invitacion-wizard__invitaciones">
          {["Arquero", "Defensa", "Volante", "Delantero"].map((puesto) => {
            const href = buildPositionInviteHref({
              origin,
              position: puesto,
              teamCode: elegido?.id ?? "",
              teamName: elegido?.nombre ?? "",
              /* El equipo elegido puede ser Pro: se dice la verdad en el mensaje que se comparte. */
              teamProActive: Boolean(elegido?.proActivo),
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
                Invitar un {puesto.toLowerCase()}
              </a>
            );
          })}
        </div>
      </div>

      <div className="invitacion-wizard__paso" hidden={paso !== 3}>
        {/* EL RESUMEN ES UN TICKET Y VA SOLO ACA: lo que queda anotado. Nunca con campos vacios. */}
        <section className="invitacion-wizard__resumen">
          <h3>Tu equipo entra así</h3>
          <ul className="invitacion-wizard__resumen-lista">
            <li>
              <span>Qué se juega</span>
              <strong>{invitacion.titulo}</strong>
            </li>
            <li>
              <span>Con qué equipo</span>
              <strong>{elegido?.nombre ?? ""}</strong>
            </li>
            <li>
              <span>Categoría</span>
              <strong>
                {invitacion.tipo === "club" ? invitacion.categoria : banda ? nacidosLabel(banda) : "Libre"}
              </strong>
            </li>
            {invitados > 0 ? (
              <li>
                <span>Invitados</span>
                <strong>{invitados}</strong>
              </li>
            ) : null}
          </ul>
        </section>

        {/*
          EL CAMINO DE EQUIPO PRO. No es un cartel de bloqueo: dice QUE se desbloquea, con el precio a la
          vista. El boton vive en el pie, junto al resto: una pantalla, un boton principal.
        */}
        {muestraCaminoPro ? (
          <section className="invitacion-wizard__pro">
            <span className="invitacion-wizard__pro-eyebrow">
              <Sparkles aria-hidden size={14} /> Un paso más para competir
            </span>
            <h3>Activá Equipo Pro y quedás anotado</h3>
            {precioPro ? (
              <p className="invitacion-wizard__pro-precio">
                <strong>{precioPro}</strong>
                <span>Equipo Pro · por mes</span>
              </p>
            ) : null}
            {proIncluye.length ? (
              <ul className="invitacion-wizard__pro-incluye">
                <li>
                  <Check aria-hidden size={14} /> Competir en {invitacion.titulo}
                </li>
                {proIncluye.map((item) => (
                  <li key={item}>
                    <Check aria-hidden size={14} /> {item}
                  </li>
                ))}
              </ul>
            ) : null}
            <small className="invitacion-wizard__pro-pie">
              Apenas se acredite, tu equipo entra a la copa.
            </small>
          </section>
        ) : null}

        {error ? <p className="club-editor-error">{error}</p> : null}
      </div>

      <div className={`alta-pasos__pie ${bloqueo ? "alta-pasos__pie--aviso" : ""}`}>
        {paso > 0 ? (
          <button
            className="alta-pasos__atras"
            onClick={() => {
              setBloqueo("");
              setPaso((actual) => actual - 1);
            }}
            type="button"
          >
            Volver
          </button>
        ) : (
          <button className="alta-pasos__atras" onClick={onSalir} type="button">
            <ChevronLeft size={15} /> Volver
          </button>
        )}
        {principal ? (
          <button className="alta-pasos__seguir" onClick={principal.onClick} type="button">
            {principal.etiqueta}
          </button>
        ) : muestraCaminoPro ? (
          <button
            className="alta-pasos__seguir"
            onClick={() => (elegido ? onActivarPro?.(elegido) : undefined)}
            type="button"
          >
            <ShieldCheck size={15} /> Activar Equipo Pro y anotarme
          </button>
        ) : (
          <button className="alta-pasos__seguir" onClick={aceptar} type="button">
            {enviando ? <LoaderCircle className="button-spinner" size={15} /> : null}
            {enviando ? "Inscribiendo" : tituloFinal}
          </button>
        )}
        {bloqueo ? <small className="invitacion-wizard__bloqueo">{bloqueo}</small> : null}
      </div>
    </div>
  );
}

/*
 * DOS TRADUCTORES, PARA QUE LA PANTALLA GRANDE NO CREZCA.
 *
 * `arena-experience.tsx` esta contra el tope de peso, asi que el armado de los datos del torneo -la banda,
 * la cuota, el cupo, quien ya esta inscripto y QUIEN TIENE EQUIPO PRO- vive aca, del lado del wizard. La
 * pantalla grande solo pasa sus filas crudas.
 */
export function equiposElegibles(
  equipos: {
    id: string;
    name: string;
    short_name?: string | null;
    badge_url?: string | null;
    badge_icon_url?: string | null;
    badge_card_url?: string | null;
    primary_color?: string | null;
    birth_year_from?: number | null;
    birth_year_to?: number | null;
    gender?: string | null;
    discipline?: string | null;
  }[],
  torneoId: string | null,
  inscriptos: { tournament_id: string; team_id: string }[],
  /*
   * Los beneficios de la cuenta. Se usan SOLO para saber si el equipo elegido tiene Equipo Pro vigente: con
   * eso el wizard decide entre "inscribir" y "activar Pro", sin ningun bloqueo. Es el mismo criterio que la
   * ruta (`team_pro` + `target_id` del equipo + no vencido).
   */
  beneficios: { plan_code?: string | null; target_type?: string | null; target_id?: string | null; expires_at?: string | null }[] = []
): EquipoElegible[] {
  const ahora = Date.now();
  return equipos.map((equipo) => {
    const proActivo = beneficios.some((beneficio) => {
      if (beneficio.plan_code !== "team_pro" || beneficio.target_type !== "team") return false;
      if (beneficio.target_id !== equipo.id) return false;
      return !beneficio.expires_at || new Date(beneficio.expires_at).getTime() > ahora;
    });
    return {
      id: equipo.id,
      nombre: equipo.name,
      sigla: equipo.short_name ?? null,
      yaInscripto: Boolean(
        torneoId && inscriptos.some((fila) => fila.tournament_id === torneoId && fila.team_id === equipo.id)
      ),
      birthYearFrom: equipo.birth_year_from ?? null,
      birthYearTo: equipo.birth_year_to ?? null,
      gender: equipo.gender ?? null,
      discipline: equipo.discipline ?? null,
      escudo: equipo.badge_icon_url || equipo.badge_url || equipo.badge_card_url || null,
      color: equipo.primary_color ?? null,
      proActivo
    };
  });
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
 * POR QUE ES UNA PIEZA PROPIA Y NO EL ALTA DE LA PANTALLA "EQUIPO"
 * ---------------------------------------------------------------------------
 *
 * El alta de la pantalla grande (`components/arena-actions.tsx`) esta atado al estado de esa pantalla y a su
 * panel. Aca hace falta el MISMO acto -crear un equipo gratis por `POST /api/teams`- pero dentro de un paso,
 * y con una diferencia que no se negocia: cuando la invitacion es por categoria, el formulario TIENE que
 * pedir la banda de anos, porque sin ella el disparador `tournament_teams_categoria` rechaza la inscripcion.
 *
 * ---------------------------------------------------------------------------
 * TERCERA VUELTA: NO PARECE MAS UN FORMULARIO DE ALTA
 * ---------------------------------------------------------------------------
 *
 * Antes eran cinco campos sueltos (nombre, sigla, color, barrio, club). Ahora, a la vista hay TRES COSAS:
 * el ESCUDO VIVO (que se dibuja mientras se escribe el nombre, con el color elegido), el NOMBRE y el COLOR,
 * y el color se toca en muestras, no en un `input` de color del sistema, que en el telefono abre un dialogo
 * que no se parece a nada de la app. La SIGLA se genera del nombre (nadie la escribe a mano) y el BARRIO y
 * el CLUB se difieren con una linea: "los completas despues".
 *
 * La banda de anos es la unica excepcion, y es por una razon dura: sin la banda la inscripcion no entra en
 * la base. Se pide ahi mismo, con la frase humana del dueno ("¿De que anio son los pibes?"), reusando
 * `TeamCategoryPicker` -la misma pieza que el alta de la pantalla Equipo- para que no haya dos ideas de que
 * es una categoria.
 */
function AltaDeEquipoEnInvitiacion({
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
  const [nombre, setNombre] = useState("");
  const [color, setColor] = useState("#eec15c");
  /* Los colores de la casa: los mismos tonos neon del resto de la app, tocables. */
  const COLORES = ["#eec15c", "#34c9ff", "#42e68c", "#ff7ab8", "#ff6b6b", "#c9a7ff"] as const;
  /* LA SIGLA SE GENERA SOLA, de las iniciales del nombre: "Barrio Norte 2013" -> "BN2". */
  const sigla = useMemo(() => iniciales(nombre).slice(0, 3).toUpperCase(), [nombre]);

  async function alta(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    const formData = new FormData(event.currentTarget);
    const nombreLimpio = nombre.trim();
    if (!nombreLimpio) return setError("Poné el nombre del equipo.");
    /*
     * LA BANDA ES OBLIGATORIA CUANDO LA INVITACION ES POR CATEGORIA.
     *
     * Si el invitado no eligio club ni categoria, el equipo se crearia SIN banda y la inscripcion fallaria
     * en la base ("Ese equipo no tiene categoria por edad"). Se corta aca, en una linea.
     */
    if (bandaRequerida && !String(formData.get("organizationId") || "").trim()) {
      return setError("Esta copa es por categoría: elegí de qué club es el equipo.");
    }
    if (bandaRequerida && !String(formData.get("birthYearFrom") || "").trim() && !String(formData.get("birthYearTo") || "").trim()) {
      return setError("Falta el año de los pibes.");
    }
    setCreando(true);
    try {
      formData.set("teamName", nombreLimpio);
      formData.set("shortName", sigla);
      formData.set("primaryColor", color);
      if (codigoTorneo) formData.set("inviteCode", codigoTorneo);
      const respuesta = await fetch("/api/teams", { method: "POST", body: formData });
      const json = (await respuesta.json().catch(() => ({}))) as {
        error?: string;
        team?: { id: string; name: string; short_name?: string };
      };
      if (!respuesta.ok || !json.team) throw new Error(json.error || "No se pudo crear el equipo.");
      /*
       * UN EQUIPO RECIEN CREADO NO TIENE EQUIPO PRO: el alta gratuita no entrega beneficios (lo custodia
       * `tests/security/no-free-teams.test.mjs`). Por eso el wizard lo sabe de antemano y, si el torneo pide
       * Pro, muestra el camino de activacion en vez de dejar que la ruta lo rechace.
       */
      onCreado({
        id: json.team.id,
        nombre: json.team.name,
        sigla: json.team.short_name ?? sigla,
        color,
        proActivo: false
      });
    } catch (fallo) {
      setError(fallo instanceof Error ? fallo.message : "No se pudo crear el equipo.");
    } finally {
      setCreando(false);
    }
  }

  return (
    <form className="invitacion-alta" onSubmit={alta}>
      <div className="invitacion-alta__identidad">
        {/* EL ESCUDO VIVO: se dibuja mientras se escribe, con la misma clase que el resto de la app. */}
        <span
          aria-hidden
          className="team-crest invitacion-alta__escudo"
          style={{ "--crest": color } as React.CSSProperties}
        >
          <b>{sigla || "EQ"}</b>
        </span>
        <label className="invitacion-alta__campo">
          <span>¿Cómo se llama el equipo?</span>
          <input
            autoComplete="off"
            name="teamName"
            onChange={(event) => setNombre(event.currentTarget.value)}
            placeholder="Barrio Norte 2013"
            required
            value={nombre}
          />
        </label>
      </div>

      <div className="invitacion-alta__colores">
        <span>Color</span>
        {COLORES.map((tono) => (
          <button
            aria-label={`Color ${tono}`}
            aria-pressed={tono === color}
            className={`invitacion-alta__color ${tono === color ? "is-elegido" : ""}`}
            key={tono}
            onClick={() => setColor(tono)}
            style={{ "--swatch": tono } as React.CSSProperties}
            type="button"
          />
        ))}
      </div>

      {/* LA UNICA PREGUNTA QUE NO SE PUEDE DIFERIR, cuando la copa es por banda de anos. */}
      {bandaRequerida ? (
        <div className="invitacion-alta__categoria">
          <h4>¿De qué año son los pibes?</h4>
          <TeamCategoryPicker />
        </div>
      ) : null}

      <p className="invitacion-alta__pista">La sigla, el barrio y el club los completás después.</p>
      {error ? <p className="club-editor-error">{error}</p> : null}
      <button disabled={creando} type="submit">
        {creando ? "Creando equipo" : "Crear equipo y jugar"}
      </button>
    </form>
  );
}
