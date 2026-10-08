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
 * selector horizontal "MIS EQUIPOS". La inspeccion del 08/10/2026 encontro cuatro problemas: no es
 * paso a paso, no hay "crear equipo" dentro de la aceptacion, el equipo viene preseleccionado (se
 * puede inscribir el equipo equivocado sin darse cuenta) e invitar jugadores esta bloqueado hasta
 * inscribir.
 *
 * La forma la fija el diseno acordado con el dueno (`diseno-aceptacion-paso-a-paso.md`, §2): UN PASO
 * POR PANTALLA y LOS PASOS SIEMPRE MONTADOS para no perder lo cargado. Las DOS invitaciones (torneo
 * y club) usan ESTE mismo wizard.
 *
 * ---------------------------------------------------------------------------
 * SEGUNDA VUELTA (08/10/2026): "ES MUY FORMULARIO"
 * ---------------------------------------------------------------------------
 *
 * El dueno miro el primer wizard y fue tajante: "la interfaz del paso a paso honestamente no me
 * gusta porque es muy formulario, necesitamos una UI perfecta para nuestra app". El diagnostico
 * era correcto: el paso 1 era una `<dl>` de datos, el paso 2 una lista de botones planos SIN el
 * escudo, el alta de equipo un formulario de cinco campos sueltos y el paso final otra `<ul>`. Se
 * leia como una planilla, no como Fulbito.
 *
 * Lo que cambio, EN LA PRESENTACION (la logica de los cuatro pasos no se toco):
 *   1. LA INVITACION ES LA PROTAGONISTA. El paso 1 abre con una PLACA —el mismo material de marca
 *      que la placa de vista previa de la invitacion (`app/i/[code]/og.webp`) y que el sorteo: fondo
 *      oscuro, anillo dorado, el ESCUDO y el nombre—. El escudo lo dibuja `lib/escudo-generado.ts`,
 *      la MISMA funcion que usa el tablero, el sorteo y las placas de compartir: no hay un segundo
 *      dibujo de escudo en la app. Los datos que antes eran una `<dl>` ahora son chips.
 *   2. UNA DECISION POR PANTALLA, Y TACTIL. Elegir equipo son TARJETAS GRANDES con el escudo del
 *      equipo (`.invitacion-wizard__equipo` + `.team-crest`, la clase que ya dibuja el escudo en el
 *      cuadro de llaves). Nada de desplegables ni grillas de inputs.
 *   3. JERGA DE LA APP. "¿Con qué equipo jugás?" en vez de "Seleccionar equipo"; "¿Quiénes juegan?"
 *      en vez de "Invitados"; "Listo, quedaste anotado" en vez de "Operación exitosa".
 *   4. CERO CAMPOS VACIOS AL FRENTE. El alta del equipo se pide DENTRO DE UNA TARJETA CON CONTEXTO
 *      ("¿De qué año son los pibes?"), nunca como un formulario de alta abierto.
 *   5. PROGRESO LIVIANO. Los puntos de progreso siguen, pero como señal, no como tramite, y el paso
 *      cambia con una transicion suave (no se recarga nada).
 *
 * ---------------------------------------------------------------------------
 * LA TRAMPA QUE MAS IMPORTA: LA BANDA DE ANOS
 * ---------------------------------------------------------------------------
 *
 * El disparador `tournament_teams_categoria` (BEFORE INSERT) LANZA EXCEPCION si el torneo tiene
 * banda por edad y el equipo NO tiene `birth_year_from/to`. Por eso el paso 2 la exige cuando la
 * invitacion la pide, y por eso, antes de aceptar, se comprueba que la banda del equipo ELEGIDO
 * cruce con la del torneo (con la MISMA funcion que usa la ruta `/api/tournament-teams`:
 * `compitenEnLaMismaCategoria`). Si no cruza, se avisa ANTES de tocar el boton final.
 *
 * ---------------------------------------------------------------------------
 * EL BLOQUEO DE EQUIPO PRO: COMO SE RESUELVE (SIN CALLEJON)
 * ---------------------------------------------------------------------------
 *
 * Reportado por el dueno el 08/10/2026: un invitado NUEVO que crea el equipo dentro de la aceptacion
 * no puede inscribirse porque aparece "Todos los equipos son Equipo Pro: activa Equipo Pro antes de
 * inscribir el equipo" y el flujo queda TRABADO.
 *
 * La regla es DELIBERADA, no un bug: `app/api/tournament-teams/route.ts:104-139` exige un beneficio
 * `team_pro` vigente para inscribir, y `tests/security/no-free-teams.test.mjs` la custodia
 * literalmente como "el unico ingreso del negocio". NO SE TOCA EL MODELO DE NEGOCIO.
 *
 * Lo que SI estaba mal —y es lo que se arregla aca— es la EXPERIENCIA: el invitado nuevo veia un
 * cartel de bloqueo seco, DESPUES de haber creado el equipo y creyendo que podia anotarse. La app
 * le habia prometido, en otra pantalla, que "el equipo gratis puede inscribirse". Ahora el wizard
 * SABE de antemano si el equipo elegido tiene Equipo Pro (lo recibe por `proActivo`) y, cuando no lo
 * tiene, NO muestra un bloqueo: muestra un camino de un toque.
 *
 *   - Se explica QUE falta (competir en esta copa pide Equipo Pro), QUIEN lo paga (el dueno del
 *     equipo, que es el propio invitado) y COMO se destraba (un boton que abre el pago ahi mismo,
 *     `onActivarPro`).
 *   - Nunca queda un cartel muerto: siempre hay una accion. El equipo recien creado NO se pierde:
 *     queda guardado, y la promesa "crealo aca mismo y segui" se cumple en lo que el equipo SI es.
 *   - Si la ruta devolviera igual el 402 (`team_pro_required`) porque los datos de beneficios
 *     estaban viejos, se intercepta y se muestra el MISMO camino, no un error crudo.
 *
 * Criterio del pedido: quien llega invitado por otro tiene que poder entrar. Se resuelve con la
 * mejor experiencia POSIBLE SIN cambiar el modelo de negocio, y queda reportado para que el dueno
 * decida si ademas quiere una excepcion de precio para el invitado nuevo.
 *
 * ---------------------------------------------------------------------------
 * TERCERA VUELTA (08/10/2026): EL PRECIO A LA VISTA Y EL PLANTEL GRATIS
 * ---------------------------------------------------------------------------
 *
 * La segunda vuelta ya ofrecia el camino de un toque, pero contaba el precio de memoria: no lo
 * mostraba. El pedido del dueno fue que el invitado, en la MISMA pantalla, vea el numero (17.999) y
 * "a que esta entrando", sin buscarlo. Ahora el paso de Pro trae `precioPro` (resuelto por el padre
 * con `mergePaymentPlans`, la unica fuente de precio) y la lista de lo que incluye, con el titulo de
 * la copa adentro ("Competir en <copa>"). El boton dice que desbloquea ("Activar Equipo Pro y
 * anotarme"), nunca que falta. Y una vez activo, el equipo queda INSCRIPTO por el propio webhook del
 * pago (`applyPostApprovalActions` inscribe con `status: approved`), asi que la promesa del pie
 * ("apenas se acredite, tu equipo entra a la copa") es exacta y no una vuelta al link.
 *
 * Ademas, el paso 3 dice en voz alta lo que el modelo tiene de mejor: sumar jugadores es GRATIS. Una
 * vez que el equipo pago, entrar al plantel no cuesta nada. Es el premio del que pago, y se nombra.
 *
 * ---------------------------------------------------------------------------
 * POR QUE VIVE ACA Y NO ADENTRO DE LA PANTALLA GRANDE
 * ---------------------------------------------------------------------------
 *
 * `components/arena-experience.tsx` tiene tope de peso (270.000 bytes) y 13 pruebas que lo vigilan
 * (ver `TOPE-DE-PESO.md`). Esta pieza vive en su propio archivo y la pantalla grande solo la monta.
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
 * `titulo` es el nombre corto del paso (el que muestra el progreso); `pregunta` es el titular que ve
 * el usuario, escrito como se le habla a alguien, no como se rotula un campo.
 */
const PASOS = [
  { titulo: "La invitacion", pregunta: "Te invitaron a jugar", ayuda: "Mira de que se trata antes de sumarte." },
  { titulo: "Tu equipo", pregunta: "¿Con qué equipo jugás?", ayuda: "No viene elegido: lo elegís vos." },
  { titulo: "Tus jugadores", pregunta: "¿Quiénes juegan?", ayuda: "Invitálos ahora o después: este paso no traba la aceptación." },
  { titulo: "Confirmar", pregunta: "¿Confirmamos?", ayuda: "Esto es lo que pasa cuando toques el botón." }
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

/** Las iniciales de un nombre, para el escudo dibujado: "Barrio Norte 2013" -> "BN2". */
function iniciales(texto: string): string {
  const palabras = (texto || "").trim().split(/\s+/).filter(Boolean);
  if (!palabras.length) return "FB";
  return palabras.slice(0, 3).map((palabra) => palabra[0]?.toUpperCase() ?? "").join("");
}

/**
 * EL ESCUDO DE UN EQUIPO, con el mismo dibujo de la app.
 *
 * Reusa `.team-crest`: la clase que ya usan el tablero, el cuadro de llaves y las fichas. Si el
 * equipo tiene un escudo cargado (Equipo Pro) se muestra la imagen; si no, la SIGLA sobre el color
 * del club. Es exactamente lo que hace la app en cualquier otro lugar, asi que no hay "un escudo
 * para el wizard" y otro distinto en el resto de la pantalla.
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
 * LA PLACA: la invitacion, dibujada como la app dibuja sus placas.
 *
 * Es el mismo material de la placa de vista previa (`app/i/[code]/og.webp`): fondo oscuro, anillo
 * dorado, el escudo adentro y el titular al lado. El escudo lo genera `crearEscudoSvg`, la funcion
 * de `lib/escudo-generado.ts` que usan el sorteo, el tablero y las placas de compartir. Va SIEMPRE
 * antes de cualquier campo: primero se ve QUE se juega, despues se decide.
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
          <p>
            {esTorneo
              ? "Te invitaron a competir. Elegí tu equipo y quedá anotado en la copa."
              : "Sumá uno de tus equipos a este club."}
          </p>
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

/** El recordatorio compacto: en los pasos 2 a 4, la invitacion sigue a la vista, pero chica. */
function RecordatorioDeInvitiacion({ invitacion }: { invitacion: InvitacionDeAceptacion }) {
  const esTorneo = invitacion.tipo === "torneo";
  return (
    <p className="invitacion-recordatorio">
      <ShieldCheck aria-hidden size={14} />
      <strong>{invitacion.titulo}</strong>
      <span>{esTorneo ? invitacion.formato : invitacion.categoria}</span>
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
   * Camino de un toque hacia Equipo Pro cuando el equipo elegido no lo tiene. El padre abre el pago
   * ahi mismo: el wizard NO bloquea, explica y ofrece. Ver el comentario largo de la cabecera.
   */
  onActivarPro?: (equipo: EquipoElegible) => void;
  /**
   * EL PRECIO A LA VISTA (08/10/2026), YA FORMATEADO (ej. "$ 17.999").
   *
   * El dueño pidio que, en la misma pantalla donde se activa, el precio y "a que esta entrando" se
   * vean sin buscarlos. El wizard NO inventa el numero: lo resuelve el padre con `mergePaymentPlans`
   * sobre `billing_plan_settings` -la unica fuente de precio-, la MISMA que la vitrina de pagos. Si
   * el precio no se pudo confirmar, llega `null` y el paso lo omite: nunca se muestra un precio
   * recordado. (Ver el caso medido en `lib/payments.ts`: 5.000 mostrado contra 17.999 real.)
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

  /*
   * EL CAMINO DE EQUIPO PRO, DECIDIDO ANTES DE TOCAR EL BOTON FINAL.
   *
   * Se sabe de antemano si el equipo elegido tiene Equipo Pro: `proActivo === false` (un equipo
   * recien creado SIEMPRE lo es, porque el alta gratuita no entrega beneficios) o el 402 que devolvio
   * la ruta. Con eso el wizard no muestra un cartel de bloqueo: muestra el paso que falta.
   */
  const necesitaPro = Boolean(
    invitacion?.tipo === "torneo" && elegido && (elegido.proActivo === false || proRequerido)
  );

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
        const json = (await respuesta.json().catch(() => ({}))) as { error?: string; code?: string };
        /*
         * LA RUTA PIDE EQUIPO PRO (402). No se muestra el error crudo: se deja el paso abierto para
         * que el invitado active Equipo Pro con un toque y su equipo entre. Ver la cabecera.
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
              {invitacion?.tipo === "club" ? ` como ${invitacion.categoria}` : ""}. El organizador ya tiene el aviso en
              su campanita.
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
          <h1>Esta invitación ya no sirve</h1>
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
  /* El paso final solo ofrece activar Pro si hay a quien pedirselo; si no, cae en el boton de siempre. */
  const muestraCaminoPro = necesitaPro && Boolean(onActivarPro);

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
        <small>{PASOS[paso].ayuda}</small>
      </header>

      {/* En los pasos 2 a 4, la invitacion sigue presente, pero como recordatorio chico. */}
      {paso > 0 ? <RecordatorioDeInvitiacion invitacion={invitacion} /> : null}

      {/*
        LOS PASOS NO SE DESMONTAN. Los campos dejados sin `value` de React pierden su valor si el
        navegador los saca del arbol; por eso los cuatro se dibujan siempre y solo se muestra uno.
      */}
      <div className="invitacion-wizard__paso" hidden={paso !== 0}>
        {/* LA PLACA PRIMERO: se ve que se juega antes que cualquier campo. */}
        <PlacaDeInvitacion invitacion={invitacion} />
        <p className="invitacion-wizard__guia">
          {invitacion.tipo === "torneo"
            ? "Cuando confirmes, tu equipo queda anotado y el organizador recibe el aviso en su campanita."
            : "Cuando confirmes, tu equipo aparece en el panel del club, con su categoria."}
        </p>
      </div>

      <div className="invitacion-wizard__paso" hidden={paso !== 1}>
        <p className="invitacion-wizard__guia">
          Un equipo se anota con nombre y categoría. El resto lo completás después.
        </p>

        {listaEquipos.length === 0 ? (
          <>
            <p className="invitacion-aviso">
              Todavía no tenés ningún equipo en tu cuenta. Creálo acá mismo y seguí: no hace falta salir ni volver a
              abrir el link.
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
                <EscudoDeEquipo equipo={equipo} />
                <span className="invitacion-wizard__equipo-texto">
                  <strong>
                    {equipo.nombre}
                    {equipo.sigla ? <em>{equipo.sigla}</em> : null}
                  </strong>
                  <small>
                    {motivo ||
                      (banda
                        ? nacidosLabel({ from: equipo.birthYearFrom ?? null, to: equipo.birthYearTo ?? null })
                        : "Listo para anotarse")}
                  </small>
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
              <strong>Equipo nuevo</strong>
              <small>Lo creás acá y seguís, sin salir ni volver a abrir el link.</small>
            </span>
          </button>
        </div>

        {/* El alta vive SIEMPRE montada abajo de la lista: "Equipo nuevo" solo la revela. */}
        <div className="invitacion-wizard__alta" hidden={!creando}>
          <AltaDeEquipoEnInvitiacion
            bandaRequerida={Boolean(banda)}
            codigoTorneo={invitacion.tipo === "torneo" ? invitacion.codigo : null}
            esTorneo={invitacion.tipo === "torneo"}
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
        {/* ESTE ES EL PREMIO DE HABER PAGADO, Y SE DICE: sumarse al plantel es gratis (08/10/2026). */}
        <p className="invitacion-wizard__guia">
          Invitá a tus jugadores: sumarse al plantel es <strong>gratis</strong>. Le mandás el link, cada uno carga
          su propia ficha (nombre, dorsal y posición) y queda en el plantel. Este paso NO traba la aceptación:
          podés invitarlos ahora o después.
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
                  /* El equipo elegido puede ser Pro: se dice la verdad en el mensaje que se comparte. */
                  teamProActive: Boolean(elegido.proActivo),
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
          <p className="invitacion-aviso">Volvé al paso anterior y elegí con qué equipo jugás.</p>
        )}
      </div>

      <div className="invitacion-wizard__paso" hidden={paso !== 3}>
        <section className="invitacion-wizard__resumen">
          <h3>Tu equipo entra así</h3>
          <ul className="invitacion-wizard__resumen-lista">
            <li>
              <span>Qué se juega</span>
              <strong>{invitacion.titulo}</strong>
            </li>
            <li>
              <span>Con qué equipo</span>
              <strong>{elegido?.nombre ?? "Sin elegir"}</strong>
            </li>
            {invitacion.tipo === "club" ? (
              <li>
                <span>Categoría</span>
                <strong>{invitacion.categoria}</strong>
              </li>
            ) : (
              <li>
                <span>Categoría</span>
                <strong>{banda ? nacidosLabel(banda) : "Libre"}</strong>
              </li>
            )}
            <li>
              <span>Jugadores invitados</span>
              <strong>{invitados === 0 ? "Todavía ninguno" : `${invitados}`}</strong>
            </li>
          </ul>
          <p className="invitacion-wizard__avisos">
            <strong>Avisos que quedan activados:</strong>{" "}
            {invitacion.tipo === "torneo"
              ? "el organizador recibe en su campanita el aviso \"Se inscribió un equipo\" en cuanto aceptes."
              : "el club ve tu equipo en su panel con la categoría, al instante."}
          </p>
        </section>

        {/*
          EL CAMINO DE EQUIPO PRO. Reemplaza al cartel de bloqueo: dice qué falta, quién lo paga y
          cómo se destraba en un toque. El equipo ya existe y no se pierde.
        */}
        {muestraCaminoPro ? (
          <section className="invitacion-wizard__pro">
            <span className="invitacion-wizard__pro-eyebrow">
              <Sparkles aria-hidden size={14} /> Un paso más para competir
            </span>
            <h3>Activá Equipo Pro y quedás anotado</h3>
            {/* EL PRECIO A LA VISTA: cuánto sale y a qué se entra, en la misma pantalla que lo activa. */}
            {precioPro ? (
              <p className="invitacion-wizard__pro-precio">
                <strong>{precioPro}</strong>
                <span>Equipo Pro · por mes</span>
              </p>
            ) : null}
            <p>
              En esta copa se compite con <strong>Equipo Pro</strong>. <strong>{elegido?.nombre}</strong> ya quedó
              creado y guardado, así que no se pierde: lo activás vos, que sos el dueño del equipo, y con este
              toque entra a {invitacion.titulo}.
            </p>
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
            <button
              className="invitacion-wizard__pro-cta"
              onClick={() => (elegido ? onActivarPro?.(elegido) : undefined)}
              type="button"
            >
              <ShieldCheck size={16} /> Activar Equipo Pro y anotarme
            </button>
            <small className="invitacion-wizard__pro-pie">
              Se abre el pago acá abajo, con {invitacion.titulo} al lado. Apenas se acredite, tu equipo entra a
              la copa: no tenés que volver a este link.
            </small>
          </section>
        ) : null}

        {error ? <p className="club-editor-error">{error}</p> : null}
      </div>

      <div className="alta-pasos__pie">
        {paso > 0 ? (
          <button className="alta-pasos__atras" onClick={() => setPaso((actual) => actual - 1)} type="button">
            Atrás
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
        ) : muestraCaminoPro ? (
          <button
            className="alta-pasos__seguir"
            onClick={() => (elegido ? onActivarPro?.(elegido) : undefined)}
            type="button"
          >
            <ShieldCheck size={15} /> Activar Equipo Pro y anotarme
          </button>
        ) : (
          <button
            className="alta-pasos__seguir"
            disabled={enviando || !elegido || Boolean(avisoDeCategoria)}
            onClick={aceptar}
            type="button"
          >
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
 * banda, la cuota, el cupo, quien ya esta inscripto y QUIEN TIENE EQUIPO PRO- vive aca, del lado del
 * wizard. La pantalla grande solo pasa sus filas crudas; la traduccion a lo que el wizard necesita
 * queda en el archivo nuevo.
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
   * Los beneficios de la cuenta. Se usan SOLO para saber si el equipo elegido tiene Equipo Pro
   * vigente: con eso el wizard decide entre "inscribir" y "activar Pro", sin ningun bloqueo. Es el
   * mismo criterio que la ruta (`team_pro` + `target_id` del equipo + no vencido).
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
 *
 * ---------------------------------------------------------------------------
 * SEGUNDA VUELTA: NO PARECER UN FORMULARIO DE ALTA
 * ---------------------------------------------------------------------------
 *
 * Antes eran cinco campos sueltos en fila. Ahora se piden DENTRO DE UNA TARJETA CON CONTEXTO: la
 * primera pregunta es "¿Cómo se llama el equipo?", la identidad (sigla y color) va junta y marcada
 * como opcional, y la categoria se pregunta con su propia frase ("¿De qué año son los pibes?"). Se
 * piden los datos MINIMOS: nombre y, si la copa es por banda, la categoria.
 */
function AltaDeEquipoEnInvitiacion({
  bandaRequerida,
  codigoTorneo,
  esTorneo,
  onCreado
}: {
  bandaRequerida: boolean;
  codigoTorneo: string | null;
  esTorneo: boolean;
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
      return setError("Esta copa es por categoría: elegí de qué club es el equipo y su banda de años antes de crearlo.");
    }
    if (bandaRequerida && !String(formData.get("birthYearFrom") || "").trim() && !String(formData.get("birthYearTo") || "").trim()) {
      return setError("Elegí la categoría del equipo: la copa es por banda de años.");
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
      /*
       * UN EQUIPO RECIEN CREADO NO TIENE EQUIPO PRO: el alta gratuita no entrega beneficios (lo
       * custodia `tests/security/no-free-teams.test.mjs`). Por eso el wizard lo sabe de antemano y, si
       * el torneo pide Pro, muestra el camino de activacion en vez de dejar que la ruta lo rechace.
       */
      onCreado({ id: json.team.id, nombre: json.team.name, sigla: json.team.short_name ?? null, proActivo: false });
    } catch (fallo) {
      setError(fallo instanceof Error ? fallo.message : "No se pudo crear el equipo.");
    } finally {
      setCreando(false);
    }
  }

  return (
    <form className="invitacion-alta" onSubmit={alta}>
      <span className="invitacion-alta__eyebrow">
        <ShieldPlus aria-hidden size={14} /> Equipo nuevo
      </span>
      <label className="invitacion-alta__campo">
        <span>¿Cómo se llama el equipo?</span>
        <input autoComplete="off" name="teamName" placeholder="Barrio Norte 2013" required />
      </label>
      <div className="invitacion-alta__fila">
        <label className="invitacion-alta__campo">
          <span>Sigla (opcional)</span>
          <input autoComplete="off" maxLength={4} name="shortName" placeholder="BN13" />
        </label>
        <label className="invitacion-alta__campo invitacion-alta__campo--color">
          <span>Color</span>
          <input defaultValue="#eec15c" name="primaryColor" type="color" />
        </label>
      </div>
      <label className="invitacion-alta__campo">
        <span>Barrio (opcional)</span>
        <input autoComplete="off" name="neighborhood" placeholder="Tu barrio" />
      </label>

      <div className="invitacion-alta__categoria">
        <h4>{bandaRequerida ? "¿De qué año son los pibes?" : "¿Juega en un club?"}</h4>
        {bandaRequerida ? (
          <p className="invitacion-alta__pista">
            Esta copa es por banda de años: sin elegir la categoría, la inscripción no entra.
          </p>
        ) : null}
        {/* La categoria: club + banda de anos. Es la que el torneo necesita para aceptar la inscripcion. */}
        <TeamCategoryPicker />
      </div>

      <p className="invitacion-alta__pista">
        El equipo se crea gratis, sin pagar.
        {esTorneo
          ? " Competir en la copa es de Equipo Pro: si tu equipo no lo tiene, al final te mostramos cómo activarlo en un toque."
          : " El escudo y las fotos se suman después."}
      </p>
      {error ? <p className="club-editor-error">{error}</p> : null}
      <button disabled={creando} type="submit">
        {creando ? "Creando equipo" : "Crear equipo y jugar"}
      </button>
    </form>
  );
}
