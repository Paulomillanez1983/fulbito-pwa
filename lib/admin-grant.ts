/**
 * A QUIEN SE LE PUEDE ACREDITAR, Y SOBRE QUE
 *
 * UN SOLO LUGAR QUE SABE QUE ES CADA COSA
 *
 * Cada plan se acredita sobre algo distinto: el de equipo sobre un equipo, el de publicidad sobre
 * una campana, el de cancha sobre una sede. Ese mapa -que tabla y que columna significan "el dueno"
 * de cada tipo- vive aca y lo usan las dos puntas de la herramienta: la busqueda que arma la lista
 * de opciones y la acreditacion que valida antes de escribir. Con dos copias, el dia que una cambie
 * la pantalla ofreceria una cosa y la otra aceptaria otra.
 *
 * POR QUE LA VALIDACION DE DUENO NO SE PUEDE SALTEAR
 *
 * La herramienta la usa el administrador, pero eso no la vuelve segura: si acredita un plan sobre
 * algo que no es de la persona elegida, queda un beneficio colgado en un lugar donde nadie lo
 * puede usar y una ficha contando algo que no paso. Antes de escribir nada se comprueba que el
 * objetivo sea de la persona, con la misma regla que usa el cobro.
 *
 * POR QUE EL CORREO SE BUSCA APARTE
 *
 * El panel muestra el nombre, pero en Mercado Pago y en el banco lo que aparece es el correo. El
 * correo vive en el sistema de cuentas y no en el perfil, asi que se busca ahi. Con el padron
 * actual entra en una sola pagina; si crece, hay que paginar.
 *
 * QUE PLAN LE CORRESPONDE A CADA COSA
 *
 * El plan no lo elige la pantalla: sale del catalogo (`lib/payments.ts`) buscando el que
 * corresponde al tipo de objetivo. Es la unica forma de que Tienda PRO -que se saco del catalogo
 * a proposito, ver el comentario en `paymentPlans`- no pueda volver a entrar por esta puerta.
 * Si el catalogo no tiene plan para un tipo, ese tipo no se puede acreditar.
 */

import type { SupabaseClient } from "@supabase/supabase-js";

import { paymentPlans, type PaymentPlan } from "./payments.ts";

/** De que tabla sale cada tipo de objetivo, y como se llama su dueno y su nombre. */
export const objetivoPorTipo = {
  team: { tabla: "teams", columnaDuenio: "owner_id", columnaNombre: "name", etiqueta: "Equipo" },
  tournament: { tabla: "tournaments", columnaDuenio: "organizer_id", columnaNombre: "name", etiqueta: "Torneo" },
  sponsor: { tabla: "ad_campaigns", columnaDuenio: "created_by", columnaNombre: "advertiser_name", etiqueta: "Publicidad" },
  venue: { tabla: "venues", columnaDuenio: "owner_id", columnaNombre: "name", etiqueta: "Cancha" },
  professor: { tabla: "professors", columnaDuenio: "owner_id", columnaNombre: "name", etiqueta: "Profesor" },
  store: { tabla: "stores", columnaDuenio: "owner_id", columnaNombre: "name", etiqueta: "Tienda" }
} as const;

export type TipoDeObjetivo = keyof typeof objetivoPorTipo;

export function esTipoDeObjetivo(valor: unknown): valor is TipoDeObjetivo {
  return typeof valor === "string" && valor in objetivoPorTipo;
}

/** Un objetivo sobre el que se puede acreditar: un equipo, un torneo, una campana, una sede. */
export type Objetivo = { id: string; nombre: string };

/** Una persona con todo lo que se le puede acreditar. */
export type PersonaConObjetivos = {
  id: string;
  nombre: string;
  /** El correo distingue dos cuentas con el mismo nombre. */
  email?: string | null;
  avatarUrl: string | null;
  objetivos: Record<TipoDeObjetivo, Objetivo[]>;
  /**
   * Hasta cuando tiene Equipo Pro vigente, o null.
   *
   * Existe para que el operador vea el estado ANTES de otorgar: sin esto la ficha no cambiaba despues
   * de acreditar y el boton invitaba a repetir (tres altas en el mismo minuto, 22-oct-2026).
   */
  equipoProHasta?: string | null;
};

/**
 * QUE PLAN LE CORRESPONDE A CADA TIPO DE OBJETIVO
 *
 * El plan sale del tipo de objetivo, nunca de lo que mande la pantalla. Es lo que mantiene a
 * Tienda PRO afuera: no esta en el catalogo, asi que no hay plan que le corresponda y el tipo
 * queda inhabilitado. Y es una sola regla para las dos puntas: la pantalla ofrece exactamente los
 * tipos que devuelve esta funcion y la ruta acepta exactamente los mismos.
 */
export function planParaTipo(tipo: TipoDeObjetivo): PaymentPlan | null {
  return paymentPlans.find((plan) => plan.targetType === tipo) ?? null;
}

export function tiposAcreditables(): TipoDeObjetivo[] {
  return (Object.keys(objetivoPorTipo) as TipoDeObjetivo[]).filter((tipo) => planParaTipo(tipo) !== null);
}

/**
 * POR CUANTO TIEMPO
 *
 * Los meses son una lista corta y cerrada, no un numero libre. Un campo libre en una pantalla que
 * entrega beneficios sin cobrar es un error esperando: un 60 escrito de apuro son cinco anos de
 * beneficio. Los meses se eligen de la lista, no se escriben.
 *
 * Doce es el techo de los dos lados: el otorgamiento no deja pasar mas de doce meses de cobertura,
 * asi que ofrecer mas seria prometer algo que despues se recorta.
 */
export const mesesAcreditables = [1, 3, 6, 12] as const;

export type MesesDeAcreditacion = (typeof mesesAcreditables)[number];

export function esMesAcreditable(valor: unknown): valor is MesesDeAcreditacion {
  return mesesAcreditables.some((mes) => mes === Number(valor));
}

export function textoDeMeses(meses: number): string {
  return meses === 1 ? "1 mes" : `${meses} meses`;
}

/**
 * EL MOTIVO ES OBLIGATORIO, Y ES LARGO A PROPOSITO
 *
 * La verificacion de que el cobro existe la hace la persona afuera, en el banco o en Mercado Pago:
 * el sistema no puede comprobarla. Lo unico que puede exigir es que quede escrito quien la hizo y
 * que encontro. "ok" no es un registro; "MP 15000 del 25/9, esta en la cuenta" si. El minimo no
 * valida que el motivo sea verdad, pero obliga a escribirlo.
 */
export const motivoMinimoDeAcreditacion = 12;

export function motivoDeAcreditacion(texto: string): string {
  return texto.trim().replace(/\s+/g, " ").slice(0, 400);
}

export function motivoValido(texto: string): boolean {
  return motivoDeAcreditacion(texto).length >= motivoMinimoDeAcreditacion;
}

/** El nombre con el que la fila aparece en la cola de pagos. */
export function tituloDeAcreditacion(plan: PaymentPlan, objetivoNombre: string): string {
  return `${plan.title} - ${objetivoNombre}`.slice(0, 120);
}

/** Distingue una acreditacion a mano de un comprobante cargado por el usuario. */
export function esAcreditacionAMano(pago: { metadata?: Record<string, unknown> | null }): boolean {
  return pago.metadata?.manual_grant === true;
}

/**
 * LA COBERTURA DE UNA ACREDITACION A MANO
 *
 * Se escribe con las claves que ya lee el otorgamiento (`coverage_months` y `billing_period`), asi
 * que la acreditacion a mano pasa por el mismo camino que un pago: no hay una segunda forma de
 * calcular hasta cuando vale un beneficio.
 *
 * POR QUE EL PERIODO DICE "annual" AUNQUE SEAN TRES MESES
 *
 * No es una descripcion, es la llave del lector: el otorgamiento deja pasar un mes cuando el
 * periodo es mensual y hasta doce cuando es anual. Ese tope existe porque en el comprobante por
 * transferencia el cliente declara la cobertura desde el navegador. Un periodo anual con la
 * cantidad de meses adentro es, en este lector, un beneficio de varios meses -que es lo que esto
 * es- y evita inventar una clave nueva que el navegador tambien podria escribir.
 */
export function metadataDeAcreditacion({
  adminId,
  ahora,
  meses,
  motivo,
  plan
}: {
  adminId: string;
  ahora: string;
  meses: number;
  motivo: string;
  plan: PaymentPlan;
}): Record<string, unknown> {
  return {
    billing_period: meses > 1 ? "annual" : "monthly",
    billing_model: "manual_grant",
    coverage_months: meses,
    paid_months: meses,
    monthly_amount: plan.amount,
    annual_savings: 0,
    free_months: 0,
    renewal_discount_percent: null,
    renewal_discount_ends_at: null,
    founder_venue_promo: false,
    promotion_id: null,
    promotion_badge: null,
    // La marca, los meses y quien lo entrego. El motivo va tambien en `admin_note`, pero ahi lo
    // puede pisar una reescritura posterior: junto al otorgamiento queda a salvo.
    manual_grant: true,
    manual_grant_months: meses,
    manual_grant_reason: motivo,
    manual_grant_by: adminId,
    manual_grant_at: ahora
  };
}

/**
 * LO QUE SE LE DICE A LA PERSONA
 *
 * No lleva el motivo: el motivo es la nota interna de quien verifico el cobro, con numeros de
 * operacion y cuentas adentro. Lo que la persona necesita saber es que se le entrego, que fue a
 * mano y hasta cuando vale.
 */
export function mensajeDeAcreditacion({
  meses,
  objetivoNombre,
  planLabel
}: {
  meses: number;
  objetivoNombre: string;
  planLabel: string;
}): string {
  return `Acreditamos a mano ${planLabel} de ${objetivoNombre}: el beneficio ya esta activo por ${textoDeMeses(meses)}.`;
}

const objetivosVacios = (): Record<TipoDeObjetivo, Objetivo[]> => ({
  team: [],
  tournament: [],
  sponsor: [],
  venue: [],
  professor: [],
  store: []
});

function perfilesDe(datos: Array<Record<string, unknown>> | null | undefined): Array<{ id: string; nombre: string; avatarUrl: string | null }> {
  return (datos ?? []).map((fila) => ({
    id: String(fila.id),
    nombre: String(fila.display_name ?? fila.name ?? "Sin nombre"),
    avatarUrl: (fila.avatar_url as string | null) ?? null
  }));
}

/**
 * Las personas que coinciden con lo que se escribio, con todo lo que tienen.
 *
 * Se pide con tres letras como minimo: sin eso, la busqueda devolveria el padron entero y la
 * pantalla no serviria para elegir.
 */
export async function buscarPersonasConObjetivos(supabase: SupabaseClient, texto: string): Promise<PersonaConObjetivos[]> {
  const limpio = texto.trim().replace(/[%_]/g, "");
  if (limpio.length < 3) return [];

  let personas: Array<{ id: string; nombre: string; avatarUrl: string | null; email?: string | null }> = [];

  if (limpio.includes("@")) {
    /*
      SE RECORREN TODAS LAS PAGINAS, NO SOLO LA PRIMERA.

      Antes se pedia una sola pagina de 200 usuarios: cualquier cuenta mas vieja que esa ventana no
      existia para la busqueda, y el admin veia "no hay ninguna persona con ese correo" con la cuenta
      ahi adelante. Se corta cuando aparece o cuando se termina el padron.
    */
    const ids: string[] = [];
    const buscado = limpio.toLowerCase();
    for (let pagina = 1; pagina <= 25; pagina += 1) {
      const { data, error } = await supabase.auth.admin.listUsers({ page: pagina, perPage: 200 });
      if (error) throw new Error(`No se pudo listar usuarios: ${error.message}`);
      const usuarios = data?.users ?? [];
      for (const cuenta of usuarios) {
        if ((cuenta.email ?? "").toLowerCase().includes(buscado)) ids.push(cuenta.id);
      }
      if (usuarios.length < 200 || ids.length) break;
    }
    if (!ids.length) return [];
    const { data: perfiles } = await supabase.from("profiles").select("id,display_name,avatar_url").in("id", ids);
    personas = perfilesDe(perfiles);
  } else {
    const { data: perfiles } = await supabase
      .from("profiles")
      .select("id,display_name,avatar_url")
      .ilike("display_name", `%${limpio}%`)
      .limit(8);
    personas = perfilesDe(perfiles);
  }

  if (!personas.length) return [];

  /* Sin el correo, dos cuentas con el mismo nombre son indistinguibles en pantalla. */
  const correos = new Map<string, string>();
  const faltan = new Set(personas.map((persona) => persona.id));
  for (let pagina = 1; pagina <= 25 && faltan.size; pagina += 1) {
    const { data } = await supabase.auth.admin.listUsers({ page: pagina, perPage: 200 });
    const usuarios = data?.users ?? [];
    for (const cuenta of usuarios) {
      if (!faltan.has(cuenta.id)) continue;
      correos.set(cuenta.id, cuenta.email ?? "");
      faltan.delete(cuenta.id);
    }
    if (usuarios.length < 200) break;
  }
  for (const persona of personas) persona.email = correos.get(persona.id) ?? null;

  const ids = personas.map((persona) => persona.id);
  const porPersona = new Map<string, Record<TipoDeObjetivo, Objetivo[]>>();
  for (const persona of personas) porPersona.set(persona.id, objetivosVacios());

  for (const tipo of Object.keys(objetivoPorTipo) as TipoDeObjetivo[]) {
    const { tabla, columnaDuenio, columnaNombre } = objetivoPorTipo[tipo];
    const { data } = await supabase
      .from(tabla)
      .select(`id,${columnaNombre},${columnaDuenio}`)
      .in(columnaDuenio, ids)
      .limit(120);

    for (const fila of (data ?? []) as Array<Record<string, unknown>>) {
      const duenio = String(fila[columnaDuenio] ?? "");
      const grupo = porPersona.get(duenio);
      if (!grupo) continue;
      grupo[tipo].push({ id: String(fila.id), nombre: String(fila[columnaNombre] ?? "Sin nombre") });
    }
  }

  /*
   * LA VIGENCIA DE EQUIPO PRO, PARA QUE EL ADMIN LA VEA ANTES DE OTORGAR (26/10/2026).
   *
   * Medido: se acredito Equipo Pro a mano a una persona, se volvio a abrir su ficha y no habia ninguna
   * senal del beneficio -la fila seguia diciendo "Sin equipos ni torneos cargados"-, asi que el boton
   * invitaba a otorgarlo otra vez. Quedaron tres altas en el mismo minuto.
   *
   * El servidor ya lo rechaza (`POST /api/admin/grants` responde "Ya tiene ... activo hasta ..."), pero
   * enterarse despues de apretar es peor que verlo antes. Esto es solo lectura: la misma consulta que
   * hace la validacion, traida a la lista.
   */
  const { data: vigencias } = await supabase
    .from("account_entitlements")
    .select("owner_id,expires_at")
    .in("owner_id", ids)
    .eq("plan_code", "team_pro")
    .gt("expires_at", new Date().toISOString());

  const equipoProPorPersona = new Map<string, string>();
  for (const fila of (vigencias ?? []) as Array<{ owner_id: string; expires_at: string | null }>) {
    if (!fila.expires_at) continue;
    const actual = equipoProPorPersona.get(fila.owner_id);
    if (!actual || fila.expires_at > actual) equipoProPorPersona.set(fila.owner_id, fila.expires_at);
  }

  return personas.map((persona) => ({
    ...persona,
    objetivos: porPersona.get(persona.id) ?? objetivosVacios(),
    equipoProHasta: equipoProPorPersona.get(persona.id) ?? null
  }));
}

/**
 * De quien es el objetivo, o null si no existe.
 *
 * Es la misma comprobacion que hace el cobro antes de entregar: por eso la acreditacion manual no
 * puede dejar un beneficio sobre algo ajeno.
 */
export async function duenioDelObjetivo(
  supabase: SupabaseClient,
  tipo: TipoDeObjetivo,
  objetivoId: string
): Promise<{ ownerId: string; nombre: string } | null> {
  const { tabla, columnaDuenio, columnaNombre } = objetivoPorTipo[tipo];
  const { data, error } = await supabase
    .from(tabla)
    .select(`id,${columnaNombre},${columnaDuenio}`)
    .eq("id", objetivoId)
    .maybeSingle();
  if (error || !data) return null;
  const fila = data as Record<string, unknown>;
  const ownerId = String(fila[columnaDuenio] ?? "");
  if (!ownerId) return null;
  return { ownerId, nombre: String(fila[columnaNombre] ?? "Sin nombre") };
}
