/*
 * QUE EQUIPOS TIENEN EQUIPO PRO: UNA SOLA PUERTA (16/10/2026).
 *
 * POR QUE ESTE ARCHIVO EXISTE. La regla "este beneficio es Equipo Pro sobre este equipo y todavia rige"
 * estaba escrita DOS veces dentro de `lib/arena-data.ts`: una para decidir que fotos y escudos se
 * muestran (`equiposConPro`) y otra, distinta y mas permisiva, para `hasTeamProAccess` en
 * `components/arena-actions.tsx`. Dos copias de la misma regla terminan diciendo dos cosas diferentes -el
 * mismo defecto que ya se arreglo con `lib/tournament-bonus.ts`, y por la misma razon-.
 *
 * Y HAY UNA TERCERA RAZON, LA QUE IMPORTA HOY. La regla se calculaba SOLO con los beneficios PROPIOS
 * (`account_entitlements.owner_id = <la persona>`). El jugador invitado a un equipo PRO veia un conjunto
 * VACIO, o sea que su equipo ya pago y la app le respondia "hace falta Equipo Pro": no podia subir su
 * foto ni ver las fotos del plantel. Ahora esta regla es el UNICO lugar que responde "que equipos tienen
 * Pro", y el jugador la alimenta con los equipos que le llegan por herencia -ver `equipos_con_pro_del_usuario`
 * en la migracion `20261016150000`-.
 *
 * ES PURA A PROPOSITO. No toca Supabase, ni el navegador, ni el reloj: recibe beneficios y una forma de
 * preguntar si rigen, y decide. Eso la hace comprobable con una prueba de logica comun -ver
 * `tests/logic/beneficios-de-equipo.test.ts`- y usable desde el servidor y desde el cliente sin cambiar
 * nada. La vigencia llega por parametro para no duplicar aca la regla de vencimiento que ya vive en el
 * proyecto, igual que hace `analizarBeneficiosDeTorneo` de `lib/tournament-bonus.ts`.
 */

/** Lo minimo que hay que saber de un beneficio para decidir si un equipo esta PRO. Compatible con `AccountEntitlement`. */
export type BeneficioDeEquipo = {
  plan_code?: string | null;
  target_type?: string | null;
  target_id?: string | null;
};

/**
 * Lo minimo mas el vencimiento, que es lo que necesita el helper de vigencia.
 * Se separa de `BeneficioDeEquipo` para que el tipo que recibe `equiposConProActivo` siga siendo
 * "solo lo que se mira": la decision de vigencia es de `esActivo`, no de esta funcion.
 */
export type BeneficioDeEquipoConVencimiento = BeneficioDeEquipo & { expires_at?: string | null };

/**
 * ¿Este beneficio de equipo rige hoy?
 *
 * Es la regla de vigencia que estaba escrita en el filtro original: un beneficio sin vencimiento rige
 * siempre, y uno con vencimiento rige mientras no haya pasado. Se expone para que quien calcula los
 * equipos PRO no escriba su propia version -que es como la regla se separo la primera vez-.
 */
export function esBeneficioDeEquipoVigente(beneficio: BeneficioDeEquipoConVencimiento): boolean {
  if (!beneficio || !beneficio.expires_at) return true;
  return new Date(beneficio.expires_at).getTime() > Date.now();
}

/*
 * LA REGLA, ENTERA Y EN UN SOLO LUGAR.
 *
 * Un equipo esta PRO cuando hay un beneficio de plan `team_pro` sobre un equipo (`target_type === "team"`)
 * que nombra a ese equipo (`target_id` presente) y que rige hoy. Los tres terminos son necesarios y por
 * eso estan juntos: sacar cualquiera deja entrar beneficios que no son de equipo -un `team_pro` sobre un
 * torneo, o una fila sin destino-, y esas filas abririan las fotos de un equipo que no pago.
 */
export function equiposConProActivo<T extends BeneficioDeEquipo>(
  beneficios: readonly T[],
  esActivo: (beneficio: T) => boolean
): Set<string> {
  return new Set(
    beneficios
      .filter(
        (beneficio) =>
          beneficio.plan_code === "team_pro" &&
          beneficio.target_type === "team" &&
          Boolean(beneficio.target_id)
      )
      .filter((beneficio) => esActivo(beneficio))
      .map((beneficio) => beneficio.target_id as string)
  );
}

/**
 * La MISMA pregunta, para quien ya tiene el conjunto resuelto.
 *
 * Es el atajo que usa la pantalla: en vez de recorrer beneficios por su cuenta -que es exactamente como
 * `hasTeamProAccess` se separo de `equiposConPro`-, pregunta aca. Una sola puerta para las dos formas.
 */
/**
 * EL CREDITO SIN EQUIPO: EQUIPO PRO ACREDITADO A UNA PERSONA QUE TODAVIA NO TIENE EQUIPO (26/10/2026).
 *
 * Cuando el club acredita Equipo Pro a mano a alguien que todavia no creo su equipo, el beneficio queda
 * con `target_type = "team"` y `target_id` vacio: es un credito a nombre de la persona, que
 * `POST /api/teams` engancha al primer equipo que cree (`app/api/teams/route.ts`).
 *
 * Ese credito es invisible para `equiposConProActivo` -y esta bien, porque no hay equipo-, pero el
 * asistente de alta tiene que saber que existe: medido el 26/10/2026, una cuenta nueva con Equipo Pro ya
 * acreditado (vence 26-oct-2027) llegaba hasta "Paso 3 de 4 - El pago" y se le pedia Mercado Pago o
 * transferencia. La persona tenia el beneficio y la app le pedia pagarlo otra vez.
 *
 * Es la MISMA pregunta que hace el enganche del servidor -plan `team_pro`, destino equipo, `target_id`
 * nulo- para que la pantalla y la base no puedan discrepar.
 */
export function creditoDeEquipoPro<T extends BeneficioDeEquipoConVencimiento>(
  beneficios: readonly T[],
  esActivo: (beneficio: T) => boolean
): { venceEl: string | null } | null {
  const credito = beneficios.find(
    (beneficio) =>
      beneficio.plan_code === "team_pro" &&
      beneficio.target_type === "team" &&
      !beneficio.target_id &&
      esActivo(beneficio)
  );
  if (!credito) return null;
  return { venceEl: credito.expires_at ?? null };
}

export function tieneProDeEquipo(
  /* Acepta tanto el `Set` que devuelve `equiposConProActivo` como la lista de ids que viaja en los datos. */
  equipos: Iterable<string>,
  teamId?: string | null
): boolean {
  if (!teamId) return false;
  for (const id of equipos) {
    if (id === teamId) return true;
  }
  return false;
}
