"use client";

import { formatBenefitDate } from "@/components/payment-plan-form-utils";

/**
 * EL ENCABEZADO DE LA CONSOLA DE PAGO, EN SU PROPIO ARCHIVO.
 *
 * POR QUE EXISTE. `payment-console.tsx` tiene un tope de peso de 20.000 bytes y, medido el 15/10/2026,
 * estaba en 19.940: sesenta bytes de margen. La decision que habia que agregar -que el encabezado HABLE DEL
 * EQUIPO QUE EL USUARIO ESTA MIRANDO en vez de ofrecerle lo que ese equipo ya tiene- no entraba, y el tope
 * no es capricho: su trabajo es ORQUESTAR. Mover la copia aca deja a la consola decidiendo y a este archivo
 * escribiendo, que es la misma separacion que ya se hizo con la grilla de planes
 * (`payment-plan-grid.tsx`) y con el panel de torneos (`payment-tournaments-panel.tsx`).
 *
 * LO QUE ESTE ARCHIVO GUARDA, Y ES LO IMPORTANTE:
 *
 * 1. LAS TRES PIEZAS DEL ENCABEZADO SON UN SOLO CALCULO. Antes eran tres ternarios anidados y separados
 *    -`paymentHeadKicker`, `paymentHeadTitle`, `paymentHeadCopy`-, cada uno repitiendo la misma cascada de
 *    condiciones. Ahora la cascada se escribe UNA vez: no hay forma de cambiar el titulo de un modo y
 *    olvidarse de su copia.
 *
 * 2. EL EQUIPO EN PANTALLA CAMBIA LO QUE DICE EL ENCABEZADO. Es la decision del 15/10/2026. Medida en el
 *    telefono, en la pantalla de Equipo: el equipo elegido era "Prueba Circuito", la propia pantalla decia
 *    mas arriba "Prueba Circuito tiene Equipo Pro activo", y a 4.035 px -despues de nueve pantallas de
 *    scroll- la consola abria con "ACTIVA IDENTIDAD PREMIUM" y el precio.
 *
 *    OJO CON EL DIAGNOSTICO FACIL: la consola NO estaba cobrando dos veces. Su selector de equipos solo
 *    ofrecia "Jdj9", el unico equipo propio sin Equipo Pro, asi que el filtro de elegibilidad funcionaba. El
 *    defecto era de CONTEXTO: sin saber que el usuario esta mirando un equipo que ya pago, el encabezado solo
 *    podia hablar del plan en abstracto, y en esa pantalla se leia como una segunda oferta.
 *
 * 3. SI EL EQUIPO YA PAGO, SE INFORMA. Dice que lo tiene y hasta cuando vence. Y si queda OTRO equipo sin
 *    Equipo Pro, lo nombra: la consola tiene que seguir vendiendo -Equipo Pro es el unico ingreso-, pero
 *    vendiendo el equipo que corresponde, no el que ya pago. Si no queda ninguno, no se menciona una compra.
 *
 * 4. EL COBRO DE EQUIPO PRO NO PROMETE GRATUIDAD (15/10/2026). Se fue de aca el parrafo que anunciaba un
 *    equipo sin costo. El dueno lo pidio dos veces y el repo YA tenia la regla escrita
 *    (`alta-equipo-cuatro-pasos.test.mjs`: "NO HAY CAMINO GRATIS: EL CLUB ES GRATIS, EL EQUIPO PAGA", con un
 *    test que exige que la palabra `gratis` no aparezca en el cobro del equipo). La limpieza habia pasado
 *    por el asistente y habia dejado afuera esta pantalla.
 *
 *    EL MODELO NO SE TOCO, y esto es lo que no hay que confundir: el equipo se sigue creando sin Equipo Pro
 *    y la inscripcion sigue exigiendolo (HTTP 402). Lo que se saca es la PROMESA, no el camino. Ver
 *    `tests/security/no-free-teams.test.mjs`.
 */
export type DatosDelEncabezado = {
  tournamentHubMode: boolean;
  showNewTournament: boolean;
  puedeCrearSinPagar: boolean;
  esAdmin: boolean;
  teamOnly: boolean;
  venueOnly: boolean;
  tournamentOnly: boolean;
  embeddedVenueRegistration: boolean;
  /** La consola tiene planes que mostrar en la vitrina (`planCodes?.length`). */
  hayPlanes: boolean;
  /** El equipo que la pantalla esta mostrando, si la pantalla sabe cual es. */
  equipoEnFoco: { id: string; nombre: string } | null;
  /** El equipo en foco tiene `team_pro` vigente. */
  equipoEnFocoTienePro: boolean;
  /** El `expires_at` crudo del beneficio de ese equipo. `null` = sin vencimiento. */
  vencimientoDelEquipoEnFoco: string | null;
  /** Queda algun equipo propio sin Equipo Pro: es el unico al que se le puede ofrecer. */
  hayOtroEquipoSinPro: boolean;
};

export function encabezadoDeLaConsola({
  tournamentHubMode,
  showNewTournament,
  puedeCrearSinPagar,
  esAdmin,
  teamOnly,
  venueOnly,
  tournamentOnly,
  embeddedVenueRegistration,
  hayPlanes,
  equipoEnFoco,
  equipoEnFocoTienePro,
  vencimientoDelEquipoEnFoco,
  hayOtroEquipoSinPro
}: DatosDelEncabezado): { kicker: string; title: string; copy: string } {
  const kicker = tournamentHubMode
    ? showNewTournament ? "Crear torneo" : "Panel de torneos"
    : teamOnly ? "Equipo Pro"
      : venueOnly ? "Cancha Pro"
        : tournamentOnly ? "Crear torneo Pro"
          : hayPlanes ? "Beneficios disponibles" : "Crear torneo Pro";

  const title = tournamentHubMode
    ? showNewTournament ? puedeCrearSinPagar ? "Nuevo torneo bonificado" : "Nuevo torneo Pro" : "Torneos"
    : teamOnly ? equipoEnFocoTienePro ? "Ya tenes Equipo Pro" : "Activa identidad premium"
      : venueOnly ? embeddedVenueRegistration ? "Activa la sede Pro" : "Destaca tu cancha"
        : tournamentOnly ? "Crea tu torneo barrial"
          : hayPlanes ? "Activa lo que todavia no tenes" : "Crea tu torneo barrial";

  /*
   * EL EQUIPO EN PANTALLA MANDA. Con `equipoEnFocoTienePro`, esta rama no ofrece: INFORMA que el beneficio
   * ya esta activo, hasta cuando vale y que es lo que ya quedo habilitado, para que el precio de la tarjeta
   * -que es de otro equipo- no se lea como una segunda oferta sobre este.
   */
  const copyDeEquipoPro = equipoEnFocoTienePro
    ? `${equipoEnFoco?.nombre ?? "Este equipo"} tiene Equipo Pro activo${
        vencimientoDelEquipoEnFoco ? ` hasta el ${formatBenefitDate(vencimientoDelEquipoEnFoco)}` : ""
      }. El escudo premium, las imagenes del plantel y competir en torneos ya estan activos.${
        hayOtroEquipoSinPro ? " Abajo podes activarlo en un equipo que todavia no lo tiene." : ""
      }`
    : "Competir en un torneo y las imagenes del plantel son de Equipo Pro. Activalo y el equipo queda listo para jugar.";

  const copy = tournamentHubMode
    ? showNewTournament
      ? puedeCrearSinPagar
        ? esAdmin
          ? "Completa los datos de la copa. Esta cuenta administra Fulbito, asi que el torneo queda bonificado: no se cobra ni se pide comprobante."
          : "Completa los datos de la copa. Tu beneficio esta vigente, asi que este torneo queda bonificado: no se cobra ni se pide comprobante."
        : "Completa los datos de la copa y adjunta el comprobante. Si sos Cancha PRO, podes usar el beneficio incluido sin transferir por el torneo."
      : "Primero ves los torneos donde participa tu equipo y los que organizas. El pago aparece solo si elegis crear un torneo nuevo."
    : teamOnly
      ? copyDeEquipoPro
      : venueOnly
        ? embeddedVenueRegistration
          ? "Cancha PRO suma foto/logo, precios por formato, horarios, promo y validacion de Fulbito."
          : "Cancha gratis muestra ubicacion, nombre y WhatsApp. Cancha Pro habilita foto, precio, promo y visibilidad en mapa y carteleria LED."
        : hayPlanes && !tournamentOnly
          ? "Fulbito oculta los beneficios que ya tenes activos. Aca solo aparecen planes disponibles o pagos pendientes."
          : "Arma la copa, elegi formato, envia invitaciones por WhatsApp y deja que cada club cargue su plantel. Lo premium activa fotos, cartas y estadisticas.";

  return { kicker, title, copy };
}
