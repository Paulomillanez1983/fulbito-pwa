/*
 * QUIEN PUEDE CREAR UN TORNEO SIN PAGAR: UNA SOLA PUERTA.
 *
 * POR QUE ESTE ARCHIVO EXISTE. La misma regla estaba escrita DOS veces -en
 * `payment-plan-forms.tsx` y en `payment-console.tsx`- y las dos versiones se separaron: las dos
 * miraban solo al profesor. Un organizador bonificado por su CANCHA veia, en la misma pantalla, la
 * tarjeta "Beneficiado - Queda habilitado en tu beneficio" y abajo "MODALIDAD DE PAGO" con el precio.
 * El dueño lo reporto con una captura. Un defecto que aparece dos veces por tener la regla en dos
 * lados no se arregla dos veces: se arregla TENIENDO UNA.
 *
 * ES PURA A PROPOSITO. No toca Supabase, ni el navegador, ni el reloj: recibe beneficios y decide. Eso
 * la hace comprobable con una prueba de logica comun -ver `tests/logic/tournament-bonus.test.ts`- y
 * usable desde el servidor y desde el cliente sin cambiar nada.
 *
 * LOS BENEFICIADOS, SEGUN EL DUEÑO (08/10/2026): escuela, federacion, cancha, profes y clubes.
 * "No los equipos. En el club que puede tener muchos equipos, por ejemplo, el club Peñarol tiene los
 * equipos de las categorias 13, 14, 15, 16... pero los equipos no estan bonificados."
 *
 * COMO SE RECONOCE CADA UNO CON LO QUE HOY EXISTE EN LA BASE, y no con lo que nos gustaria que
 * exista:
 *
 *   - CANCHA    -> beneficio `featured_venue` sobre `venue`.           Verificado en `lib/payments.ts`.
 *   - PROFES    -> beneficio `professor_pro` sobre `professor`.        Verificado en `lib/payments.ts`.
 *   - ESCUELA   -> fila de `professors` (su institucion).              Ver abajo.
 *   - CLUB      -> fila de `professors` (su institucion).              Ver abajo.
 *   - FEDERACION-> fila de `professors` (su institucion).              Ver abajo.
 *   - EQUIPO    -> `team_pro`. NO bonifica, nunca.                     Ver abajo.
 *
 * POR QUE ESCUELA, CLUB Y FEDERACION COMPARTEN CAMINO, Y POR QUE ESO NO ES UNA SALIDA FACIL. La
 * migracion `20260929150000_teams_categoria_y_organizacion.sql` establece que la institucion es
 * `teams.organization_id -> professors(id)`: o sea que HOY las tres son la misma cosa en los datos, una
 * fila de `professors` que tiene equipos colgando. Y `lib/types.ts` lo dice con las palabras del
 * proyecto: los campos de categoria "son el cimiento de la estructura de clubes, escuelas y
 * federaciones". No hay todavia una columna que diga cual de las tres es -lo verifique: la tabla
 * `professors` no tiene `kind`, `type`, ni nada equivalente-. Inventar esa distincion acá seria
 * inventar datos que no existen.
 *
 * LO QUE SI SE PUEDE DECIR SIN INVENTAR NADA: las tres son INSTITUCIONES con equipos, y una institucion
 * con el plan activo bonifica los torneos que organiza. Cuando exista la columna que distingue club de
 * escuela de federacion, esta funcion es el UNICO lugar donde hay que leerla.
 *
 * POR QUE EL EQUIPO NO ENTRA, Y POR QUE NO HACE FALTA EXCLUIRLO A MANO. El beneficio vive en la
 * INSTITUCION: Peñarol es UNA institucion y U13/U14/U15/U16 son cuatro equipos que cuelgan de ella. Si
 * el beneficio viviera en el equipo, el club tendria que pagarlo cuatro veces. Acá el plan `team_pro`
 * simplemente NO SE MIRA: no hay una lista de exclusiones que alguien pueda olvidar, hay una regla que
 * nunca lo consulta. Una exclusion escrita a mano se puede borrar sin querer; una regla que no lo mira,
 * no.
 */

/** Lo minimo que hay que saber de un beneficio para decidir. Compatible con `ArenaEntitlement`. */
export type BeneficioParaTorneo = {
  plan_code?: string | null;
  target_type?: string | null;
};

export type VeredictoDelBeneficio = {
  /** Si es verdadero, el formulario de alta NO tiene que mostrar la modalidad de pago. */
  puedeCrearSinPagar: boolean;
  /** Cual de los beneficiados lo habilita, para poder mostrarlo en pantalla y para poder depurarlo. */
  motivo: "cancha" | "professor" | "institucion" | null;
  /** Si el unico antecedente es un plan de EQUIPO. Se expone para poder avisar de un error de datos. */
  soloTienePlanDeEquipo: boolean;
};

/**
 * Los planes que NO bonifican la creacion de torneos, nombrados a proposito.
 *
 * `team_pro` esta acá para que quede escrito: un equipo es un plantel, no una institucion. Si alguien
 * agrega un plan nuevo, no hereda el beneficio por descuido -solo los tres de abajo lo dan-.
 */
const PLANES_QUE_NO_BONIFICAN = new Set(["team_pro", "tournament_pro", "sponsor"]);

/** Los que si. */
const CANCHA = "featured_venue";
const PROFESSOR = "professor_pro";

/**
 * Decide si alguien puede crear un torneo sin pagar.
 *
 * @param beneficios los beneficios CRUDOS del usuario. Importante: crudos y no
 *   `userActiveEntitlements`, que viene filtrado por la vitrina de planes y DESCARTA el plan antes de
 *   que se lo pueda evaluar. Ese filtro ya causo el mismo defecto una vez -esta documentado en
 *   `payment-console.tsx`- y es la razon por la que esta funcion pide la lista sin filtrar.
 * @param esActivo como saber si un beneficio rige hoy. Se recibe de afuera para no duplicar acá la
 *   regla de vigencia que ya vive en el proyecto.
 */
export function analizarBeneficiosDeTorneo<T extends BeneficioParaTorneo>(
  beneficios: readonly T[],
  esActivo: (beneficio: T) => boolean
): VeredictoDelBeneficio {
  const vigentes = beneficios.filter((beneficio) => esActivo(beneficio));

  /* La cancha primero: si el organizador es una cancha PRO, se dice "cancha" y no "institucion". */
  const esCancha = vigentes.some(
    (beneficio) => beneficio.plan_code === CANCHA && beneficio.target_type === "venue"
  );
  if (esCancha) return { puedeCrearSinPagar: true, motivo: "cancha", soloTienePlanDeEquipo: false };

  const esProfesor = vigentes.some(
    (beneficio) => beneficio.plan_code === PROFESSOR && beneficio.target_type === "professor"
  );
  if (esProfesor) return { puedeCrearSinPagar: true, motivo: "professor", soloTienePlanDeEquipo: false };

  /*
   * Y la institucion sin tipo declarado: hoy una escuela, un club o una federacion son filas de
   * `professors` con equipos colgando, y su plan llega con `target_type: "professor"` porque es la
   * tabla que las guarda. Se acepta el plan sobre esa institucion, que es lo que la base puede decir.
   */
  const esInstitucion = vigentes.some((beneficio) => beneficio.plan_code === PROFESSOR);
  if (esInstitucion) return { puedeCrearSinPagar: true, motivo: "institucion", soloTienePlanDeEquipo: false };

  const soloEquipo = vigentes.some((beneficio) => beneficio.plan_code === "team_pro");
  return { puedeCrearSinPagar: false, motivo: null, soloTienePlanDeEquipo: soloEquipo };
}

/**
 * Un atajo para el caso mas comun: "¿tengo que mostrarle el precio?".
 *
 * Se lee al reves a proposito en las pantallas que lo usan: `requiresPayment` es la pregunta que
 * contesta, porque en el formulario el estado por defecto es "pago" y lo que hay que probar es la
 * excepcion. Tenerla acá evita que cada pantalla invente su propia negacion.
 */
export function requierePagoParaTorneo<T extends BeneficioParaTorneo>(
  beneficios: readonly T[],
  esActivo: (beneficio: T) => boolean
): boolean {
  return !analizarBeneficiosDeTorneo(beneficios, esActivo).puedeCrearSinPagar;
}

/**
 * La MISMA regla, para quien ya tiene resueltos los dos hechos.
 *
 * El formulario de alta ya sabe si el usuario tiene una cancha PRO (`activeVenueProVenues`) y si tiene
 * una institucion con plan (`activeProfessorProfiles`), pero no tiene a mano la lista cruda de
 * beneficios. En vez de que resuelva el permiso por su cuenta -que es como se separo de la otra copia-,
 * consulta acá. Los dos caminos pasan por la misma decision: que el EQUIPO no bonifica se decide en un
 * solo lugar.
 */
export function bonificaCrearTorneo({
  esAdmin = false,
  tieneCanchaPro,
  tieneInstitucionPro
}: {
  /** El dueño y el administrador no se pagan a si mismos. Ver `esRolQueNoPaga`. */
  esAdmin?: boolean;
  tieneCanchaPro: boolean;
  tieneInstitucionPro: boolean;
}): boolean {
  /* Ojo: `tieneEquipoPro` NO es un parametro, y esa ausencia es la regla. Si alguna vez alguien
     necesitara pasar el estado de un equipo, esto no es el lugar: un equipo no bonifica. */
  if (esAdmin) return true;
  return tieneCanchaPro || tieneInstitucionPro;
}

/*
 * LOS TRES ORIGENES QUE LA APP YA SABE RECONOCER, NOMBRADOS EN UN SOLO LUGAR.
 *
 * Esto NO es una lista nueva: es la que `payment-tournaments-panel.tsx` ya usaba -cada torneo trae su
 * `commercial_origin` y con eso el hub le pone el cartel "Beneficio"-. Estaba escrita alla adentro, en
 * tres comparaciones sueltas, y por eso el formulario de alta no la veia: el hub decia "BENEFICIADO" y
 * el formulario mostraba el precio de $29.999 en la misma pantalla. Esa contradiccion la reporto el
 * dueño con una captura.
 *
 *   - `venue_pro_included`      -> lo incluye una cancha PRO.
 *   - `professor_pro_included`  -> lo incluye un profesor, y tambien una escuela, un club o una
 *                                  federacion, que hoy viven en la misma tabla.
 *   - `admin_grant`             -> lo OTORGO un administrador a mano. Esta es la via de una escuela,
 *                                  una federacion o un club: no se les vende un plan, se les da el
 *                                  beneficio. Sin esta, el caso mas importante de la lista daba "paga".
 *   - `club_included`           -> lo CUBRE EL CLUB que lo organiza, por regla ("los clubes si pueden
 *                                  crear torneos gratis"; el ingreso viene del equipo, `team_pro`). No
 *                                  es un otorgamiento de la administracion: es un hecho del club. Va
 *                                  aparte de `admin_grant` para no ensanchar ese camino, que sigue
 *                                  siendo solo del administrador y de las fichas bonificadas a mano.
 */
export const ORIGENES_BONIFICADOS = new Set(["venue_pro_included", "professor_pro_included", "admin_grant", "club_included"]);

/**
 * ¿Este torneo quedo bonificado? Se lee del ORIGEN con el que se creo, y solo cuenta si sigue activo.
 *
 * Es la MISMA pregunta que se hace el hub para poner el cartel -de hecho ahora el hub deberia llamar a
 * esta funcion en vez de repetir las tres comparaciones-, para que el cartel y el precio no puedan
 * decir cosas distintas nunca mas.
 */
export function esTorneoBonificado(torneo: {
  commercial_origin?: string | null;
  commercial_status?: string | null;
}): boolean {
  if (torneo.commercial_status !== "active") return false;
  return ORIGENES_BONIFICADOS.has(torneo.commercial_origin ?? "");
}

/*
 * EL DUEÑO Y EL ADMINISTRADOR NO SE PAGAN A SI MISMOS.
 *
 * Decidido el 08/10/2026 sobre un hecho, no sobre una suposicion: la cuenta que el dueño usa para
 * probar es la suya, y es la del administrador de la aplicacion. Que a esa cuenta le apareciera una
 * "MODALIDAD DE PAGO" con precio para crear su propio torneo no era un caso borde: era la app
 * cobrandole al dueño por usar su producto. Se resuelve en la misma puerta que los beneficios, para
 * que valga en todas las pantallas y no haya que acordarse en cada una.
 */
export function esRolQueNoPaga(rol?: string | null): boolean {
  return rol === "admin" || rol === "owner" || rol === "founder";
}

/*
 * DE DONDE SALE EL HECHO DE SER ADMINISTRADOR, Y POR QUE NO SE CALCULA ACA.
 *
 * Esta funcion es PURA y no puede saber quien administra: eso vive en la fila de rol `admin` de la base
 * y en la lista de correos autorizados. El hecho llega resuelto por parametro -`esAdmin` en
 * `bonificaCrearTorneo`- y quien lo resuelve es `hasAllowedAdminAccess` de `lib/admin-access.ts`, la
 * MISMA regla que usan las pantallas de administracion. No hay una segunda lista de administradores: si
 * la hubiera, un dia una diria que si y la otra que no, y el que cobra es el que dice que no.
 *
 * Y EL SERVIDOR PREGUNTA LO MISMO ANTES DE ESCRIBIR EL TORNEO, con `esAdministradorPrincipal` de
 * `lib/admin-server.ts`. Esa parte no es una repeticion: es la que importa. Ocultar el precio en el
 * formulario sin cambiarlo en el servidor deja el torneo con `commercial_status = 'pending_payment'`
 * -porque el origen que llega sigue siendo `paid_tournament_pro`-, o sea el defecto no se arregla, se
 * muda a la base de datos, donde ya no hay captura que lo muestre.
 *
 * Los tres lados -formulario, consola y servidor- tienen que dar la misma respuesta. Por eso el caso del
 * dueño se agrega a esta puerta y no se resuelve por separado en cada pantalla: el 08/10/2026 el dueño
 * lo reporto con su propia cuenta y la frase "actualmente me sigue pareciendo pagar".
 */

/** Los cinco beneficiados, con el nombre que usa el dueño. Sirve para pantallas y para pruebas. */
export const BENEFICIADOS_DE_TORNEO = [
  { clave: "escuela", etiqueta: "Escuela", comoSeReconoce: "institucion (fila de professors) con plan activo" },
  { clave: "federacion", etiqueta: "Federación", comoSeReconoce: "institucion (fila de professors) con plan activo" },
  { clave: "cancha", etiqueta: "Cancha", comoSeReconoce: "beneficio featured_venue sobre venue" },
  { clave: "profes", etiqueta: "Profes", comoSeReconoce: "beneficio professor_pro sobre professor" },
  { clave: "club", etiqueta: "Club", comoSeReconoce: "institucion (fila de professors) con plan activo" }
] as const;

/** Y el que NO. Escrito para que la intencion no se pierda en un comentario. */
export const NO_BENEFICIADO = {
  clave: "equipo",
  etiqueta: "Equipo",
  motivo: "un equipo es un plantel de una institucion, no una institucion: el club se beneficia una vez, no una por categoria"
} as const;

export { PLANES_QUE_NO_BONIFICAN };
