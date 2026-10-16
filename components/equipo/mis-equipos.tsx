"use client";

/*
 * MIS EQUIPOS: ELEGIR QUE MIRAS, SIN HABILITAR QUE PUEDES HACER (16/10/2026).
 *
 * POR QUE ESTE ARCHIVO EXISTE. No es una pieza nueva: es el bloque que estaba escrito adentro de
 * `arena-experience.tsx`, que tiene un tope de peso de 270.000 bytes vigilado por doce pruebas, con la
 * consigna textual "debe seguir bajando, no volver a crecer". Cuando el bloque no entro, el camino que
 * el propio repo ya usa -el asistente de alta, el panel del sorteo, las tarjetas de la agenda- es
 * mudarlo a su archivo. Mudarlo hace que la pantalla grande BAJE, que es lo que se pide.
 *
 * QUE RESUELVE. El dueno lo pidio asi: "deberia tener la posibilidad de elegir mi equipo y algun boton
 * donde diga 'Los equipos donde estas jugando como jugador'". Antes la pantalla abria SIEMPRE en el
 * equipo que la cuenta POSEE, asi que el equipo donde la persona JUEGA quedaba inalcanzable aunque el
 * servidor lo mandara.
 *
 * LOS DOS GRUPOS VAN A LA VISTA, no uno detras de un toque. Con dos o tres equipos, esconder un grupo
 * esconde justamente el dato que ayuda a elegir, y elegir mirando es mas rapido que recordar.
 *
 * QUE NO HACE, Y ES LO IMPORTANTE. Esto SOLO cambia que equipo se mira. No habilita nada: las acciones
 * de dueno -inscribir en la copa, invitar, pagar- viven en `arena-actions`, gateadas por `isTeamManager`
 * sobre los equipos que la cuenta POSEE. Elegir que miras no puede habilitar lo que podes hacer, y por
 * eso este componente ni siquiera conoce esas acciones.
 *
 * SIN DEPENDENCIAS A PROPOSITO: recibe datos planos y un callback. No importa el tipo de `ArenaTeam` ni
 * el cliente de Supabase, asi que se puede montar desde cualquier pantalla sin arrastrar nada.
 */

export type EquipoParaElegir = {
  id: string;
  nombre: string;
  /** Lo posee la cuenta que esta mirando. El resto son equipos donde solo juega. */
  esPropio: boolean;
};

export function MisEquipos({
  equipos,
  equipoActualId,
  idsDondeJuego,
  onElegir,
}: {
  equipos: EquipoParaElegir[];
  equipoActualId: string;
  idsDondeJuego: string[];
  onElegir: (id: string) => void;
}) {
  const juegoEn = new Set(idsDondeJuego);
  const propios = equipos.filter((equipo) => equipo.esPropio);
  const ajenos = equipos.filter((equipo) => !equipo.esPropio);

  const chip = (equipo: EquipoParaElegir) => {
    const esElActual = equipo.id === equipoActualId;
    const tambienJuego = juegoEn.has(equipo.id);
    return (
      <button
        aria-selected={esElActual}
        className={esElActual ? "is-actual" : ""}
        key={equipo.id}
        onClick={() => onElegir(equipo.id)}
        role="tab"
        type="button"
      >
        <strong>{equipo.nombre}</strong>
        <small>
          {equipo.esPropio
            ? tambienJuego
              ? "Sos el dueño · jugás"
              : "Sos el dueño"
            : "Jugás acá"}
        </small>
      </button>
    );
  };

  /*
   * Cada equipo aparece UNA sola vez: el grupo lo clasifica por su rol principal -los propios arriba,
   * los ajenos abajo-, asi no hay chips repetidos cuando sos dueno y ademas jugas ahi.
   */
  const grupo = (titulo: string, items: EquipoParaElegir[]) =>
    items.length ? (
      <div className="squad-my-teams__grupo" key={titulo}>
        <p className="squad-my-teams__titulo">{titulo}</p>
        <div className="squad-my-teams__lista" role="tablist">
          {items.map(chip)}
        </div>
      </div>
    ) : null;

  return (
    <section aria-label="Mis equipos" className="squad-my-teams">
      {grupo(propios.length === 1 ? "Equipo donde sos dueño" : "Equipos donde sos dueño", propios)}
      {grupo(ajenos.length === 1 ? "Equipo donde jugás" : "Equipos donde jugás", ajenos)}
    </section>
  );
}
