import type { BillingPlanCode, BillingPlanSetting, BillingPromotion, PaymentRequest } from "@/lib/types";

export type PaymentTargetType = "team" | "tournament" | "sponsor" | "venue" | "professor";

export type PaymentPlan = {
  code: BillingPlanCode;
  title: string;
  amount: number;
  regularAmount?: number;
  /**
   * ¿Este precio salio de la base de datos, o es el que quedo escrito a mano?
   *
   * Existe por un caso real y medido: la app mostraba **Equipo Pro a 5.000** mientras la base de datos
   * tenia **17.999** (y Torneo Pro a 15.000 en vez de 29.999). Pasaba cuando la lista de ajustes
   * llegaba vacia: ahi `mergePaymentPlans` devuelve los valores escritos a mano —los que sembro la
   * primera migracion— y la tarjeta los mostraba **como si fueran el precio real**, sin ninguna senal.
   *
   * Con esta marca, la pantalla puede decir "no pudimos cargar el precio" en vez de mentir. Un precio
   * que no salio de la base NO es un precio: es un recuerdo.
   */
  amountConfirmed?: boolean;
  targetType: PaymentTargetType;
  kicker: string;
  description: string;
  features: string[];
  promotion?: {
    id: string;
    title: string;
    badge: string;
    description: string | null;
    discountType: BillingPromotion["discount_type"];
    discountValue: number;
    /**
     * El descuento es del PRIMER MES y una sola vez por cuenta. La tarjeta lo dice con esas palabras
     * ("50% el primer mes") porque es lo que lo distingue de la promo de fundadores (que es 3 meses
     * gratis y despues un % de renovacion): sin este dato, las dos se verian iguales.
     */
    firstMonthOnly: boolean;
    endsAt: string | null;
    appliesToRenewals: boolean;
    maxRedemptions: number | null;
    freeMonths: number;
    renewalDiscountPercent: number | null;
    renewalDiscountEndsAt: string | null;
    requiresGoogleMaps: boolean;
    audience: BillingPromotion["audience"];
  };
};

export const paymentAccount = {
  alias: "FULBITO.AR",
  cvu: "0000168300000004090074"
};

export const paymentPlans: PaymentPlan[] = [
  {
    code: "tournament_pro",
    title: "Crear Torneo Pro",
    amount: 15000,
    targetType: "tournament",
    kicker: "Camino a la copa",
    description: "Crea una copa con zonas + eliminatorias o eliminacion directa. Despues invita equipos por WhatsApp.",
    features: ["Fixture premium", "Llave eliminatoria", "Portada social"]
  },
  {
    code: "team_pro",
    title: "Equipo Pro",
    amount: 5000,
    targetType: "team",
    kicker: "Identidad del club",
    /*
     * Se va "El equipo basico es gratis" (15/10/2026): es la misma limpieza que ya se hizo en el asistente
     * de equipo ("NO HAY CAMINO GRATIS: EL CLUB ES GRATIS, EL EQUIPO PAGA"). Esta es la descripcion de
     * respaldo del plan, y era la ultima que todavia prometia gratuidad en el cobro de Equipo Pro.
     * Ver `tests/security/no-free-teams.test.mjs` para el modelo: el equipo existe sin Pro y no compite.
     */
    description: "Escudo premium, fotos del plantel, cartas estilo juego y estadisticas. Competir en torneos tambien es de Equipo Pro.",
    features: ["Fotos de jugadores", "Cartas FIFA style", "MVP y ranking"]
  },
  {
    code: "sponsor",
    title: "Sponsor local",
    amount: 20000,
    targetType: "sponsor",
    kicker: "Publicidad barrial",
    description: "Marca visible dentro del torneo, fecha, MVP y piezas para compartir.",
    features: ["Banner de fecha", "MVP presentado por", "Logo en cards"]
  },
  {
    code: "featured_venue",
    title: "Cancha destacada",
    amount: 8000,
    targetType: "venue",
    kicker: "Visibilidad sin comision",
    description: "La cancha aparece destacada sin que Fulbito cobre alquileres ni reservas.",
    features: ["Mapa destacado", "Sede partner", "Contacto visible"]
  },
  {
    code: "professor_pro",
    title: "Professor Pro",
    amount: 8000,
    targetType: "professor",
    kicker: "Mismo beneficio que la sede",
    description: "Tu perfil de profesor queda verificado y podes crear torneos sin pagar, igual que una cancha PRO.",
    features: ["Perfil verificado", "Crear torneos incluidos", "Contacto visible"]
  }
  // Tienda PRO se quito a proposito y NO se vuelve a agregar. Cobrar al comerciante
  // por publicar o por "destacar" su ficha es lo que convierte a Fulbito en parte de
  // la cadena comercial (el argumento de la condena a Mercado Libre en "Claps") y el
  // destacado es el rol activo que la Camara Federal observo en "Nike". El directorio
  // de comercios es gratis justamente para quedar del lado del "mero canal" neutral.
];

export const paymentStatusMeta: Record<PaymentRequest["status"], { label: string; tone: string }> = {
  checkout_pending: { label: "Checkout", tone: "pending" },
  pending_review: { label: "Pendiente", tone: "pending" },
  approved: { label: "Aprobado", tone: "approved" },
  rejected: { label: "Revisar", tone: "rejected" },
  cancelled: { label: "Cancelado", tone: "cancelled" }
};

export function formatPaymentMoney(value: number) {
  return `$ ${Math.round(value).toString().replace(/\B(?=(\d{3})+(?!\d))/g, ".")}`;
}

function isPromotionActive(promotion: BillingPromotion, now = Date.now()) {
  if (!promotion.is_active) return false;
  const startsAt = new Date(promotion.starts_at).getTime();
  const endsAt = promotion.ends_at ? new Date(promotion.ends_at).getTime() : null;
  if (Number.isFinite(startsAt) && startsAt > now) return false;
  if (endsAt && Number.isFinite(endsAt) && endsAt < now) return false;
  return true;
}

function promotedAmount(baseAmount: number, promotion: BillingPromotion) {
  if (promotion.discount_type === "percent") {
    const percent = Math.min(100, Math.max(0, promotion.discount_value));
    return Math.max(0, Math.round(baseAmount * (1 - percent / 100)));
  }
  return Math.max(0, Math.round(baseAmount - Math.max(0, promotion.discount_value)));
}

/**
 * La promo de PRIMER MES se cae para una cuenta que ya uso ese plan.
 *
 * Es el lado visible del candado del dueno: "el 50% es una sola vez por cuenta, no renovable, y nada de dar
 * de baja y volver a entrar para que se reactive". El servidor lo hace cumplir con la tabla
 * `billing_promotion_redemptions` (ver la migracion); aca solo se evita OFRECER un precio que la cuenta ya
 * no tiene derecho a pagar. Sin esta poda, un equipo que ya pago veria "50% el primer mes" y la base le
 * rechazaria el cobro al confirmar: peor que no mostrar la promo.
 */
function esPromoDePrimerMesAgotada(promotion: BillingPromotion, planCode: BillingPlanCode, yaUsados: Set<BillingPlanCode>) {
  return promotion.first_month_only === true && yaUsados.has(planCode);
}

function attachPromotion(plan: PaymentPlan, promotions: BillingPromotion[], yaUsados: Set<BillingPlanCode>) {
  const promotion = promotions
    .filter((item) => item.plan_code === plan.code && isPromotionActive(item))
    .filter((item) => !esPromoDePrimerMesAgotada(item, plan.code, yaUsados))
    .map((item) => ({ promotion: item, amount: promotedAmount(plan.amount, item) }))
    .sort((left, right) => left.amount - right.amount || new Date(left.promotion.created_at).getTime() - new Date(right.promotion.created_at).getTime())[0];

  if (!promotion || promotion.amount >= plan.amount) return plan;

  return {
    ...plan,
    amount: promotion.amount,
    regularAmount: plan.amount,
    promotion: {
      id: promotion.promotion.id,
      title: promotion.promotion.title,
      badge: promotion.promotion.badge,
      description: promotion.promotion.description,
      discountType: promotion.promotion.discount_type,
      discountValue: promotion.promotion.discount_value,
      firstMonthOnly: promotion.promotion.first_month_only === true,
      endsAt: promotion.promotion.ends_at,
      appliesToRenewals: promotion.promotion.applies_to_renewals,
      maxRedemptions: promotion.promotion.max_redemptions,
      freeMonths: promotion.promotion.free_months,
      renewalDiscountPercent: promotion.promotion.renewal_discount_percent,
      renewalDiscountEndsAt: promotion.promotion.renewal_discount_ends_at,
      requiresGoogleMaps: promotion.promotion.requires_google_maps,
      audience: promotion.promotion.audience
    }
  };
}

/**
 * Planes que solo se publican cuando Fulbito los habilita a proposito desde
 * billing_plan_settings. Evita exponer en la app un plan cuyo flujo todavia no
 * esta disponible: `PaymentPlanFormRouter` no tiene formulario para un codigo
 * nuevo y la tarjeta quedaria vacia para todos los usuarios.
 */
const activationRequiredPlanCodes: BillingPlanCode[] = ["professor_pro"];

export function mergePaymentPlans(
  settings: BillingPlanSetting[] = [],
  promotions: BillingPromotion[] = [],
  options: { includeUnlaunchedPlans?: boolean; allowUnconfirmedPrices?: boolean; planesYaUsados?: Iterable<BillingPlanCode> } = {}
) {
  const yaUsados = new Set<BillingPlanCode>(options.planesYaUsados ?? []);
  const byCode = new Map(settings.map((setting) => [setting.plan_code, setting]));
  return paymentPlans
    .map((plan) => {
      const setting = byCode.get(plan.code);
      const notLaunched = activationRequiredPlanCodes.includes(plan.code)
        && (!setting || !setting.is_active)
        && !options.includeUnlaunchedPlans;
      if (notLaunched) return null;
      /* Una fila con `is_active = false` es una decision: el plan se OCULTA. */
      if (setting && setting.is_active === false) return null;
      /*
        SIN PRECIO CONFIRMADO, EL PLAN NO SE OFRECE.

        El numero que queda sin fila es el escrito a mano (el que sembro la primera migracion), y ya se
        midio que se filtraba por varios lados a la vez: la tarjeta decia "A confirmar" y la MISMA
        pantalla seguia mostrando "$ 5.000" cuatro veces y un anual de "$ 55.000" calculado sobre ese
        valor viejo. Tapar la tarjeta no alcanzaba.

        Un plan cuyo precio no se pudo leer no se puede comprar: no hay forma de cobrar bien. Se omite.
        El editor del panel si los pide (`allowUnconfirmedPrices`), porque necesita mostrarlos para
        poder cargarlos.
      */
      if (!setting || !setting.is_active) {
        if (!options.allowUnconfirmedPrices) return null;
        return { ...plan, amountConfirmed: false };
      }
      return {
        ...plan,
        title: setting.title,
        amount: setting.amount,
        kicker: setting.kicker,
        description: setting.description,
        features: setting.features.length ? setting.features : plan.features,
        amountConfirmed: true
      };
    })
    .map((plan) => plan ? attachPromotion(plan, promotions, yaUsados) : null)
    .filter((plan): plan is PaymentPlan => Boolean(plan));
}

/**
 * QUE PLANES YA USO ESTA CUENTA, para que la promo de primer mes no se le vuelva a ofrecer.
 *
 * Mira las DOS huellas que la app ya tiene cargadas en `ArenaData`, sin consultar nada nuevo:
 *   1. Cualquier fila de `account_entitlements` -vigente o vencida-. La vencida tambien cuenta: el candado
 *      del dueno es "nada de dar de baja y volver a entrar para que se reactive".
 *   2. Cualquier `payment_request` aprobada del plan, por si el beneficio todavia no se materializo.
 *
 * No decide el permiso de comprar (eso es del servidor); solo decide a quien se le OFRECE el descuento.
 */
export function planesQueLaCuentaYaUso(
  entitlements: Array<{ plan_code?: BillingPlanCode | null; source_payment_request_id?: string | null }> = [],
  solicitudes: Array<{
    id?: string | null;
    plan_code?: BillingPlanCode | null;
    status?: string | null;
    payment_provider?: string | null;
  }> = []
): Set<BillingPlanCode> {
  /*
   * LA ACREDITACION A MANO NO ES UN USO DEL DESCUENTO (26/10/2026).
   *
   * Medido con una cuenta nueva: se le acredito Equipo Pro a mano en el panel -$0, porque la plata entro
   * por afuera- y el asistente paso de "$9.000, 50% el primer mes" a "$17.999" con la leyenda "Ya usaste
   * el descuento del primer mes". Nadie pago nada: lo que se le regalo al usuario le quemo el descuento
   * comercial, y encima lo dejo pagando el precio lleno por un beneficio que todavia no puede usar.
   *
   * La causa: el candado miraba "cualquier pago aprobado del plan" y "cualquier beneficio del plan", y la
   * acreditacion a mano escribe las dos cosas (`payment_provider: "manual"`, monto cero). El candado del
   * dueno -"una sola vez por cuenta, no renovable"- es sobre lo que la cuenta PAGO, no sobre lo que se le
   * otorgo desde el panel.
   *
   * Por eso ahora se excluyen las dos huellas cuando nacen de una fila manual: el pago manual no suma, y
   * el beneficio que salio de ese pago tampoco. El candado de verdad vive en la base
   * (`billing_promotion_redemptions` + el disparador); esto solo evita OFRECER un precio que la base
   * rechazaria. Los dos lados se cambian juntos: ver la migracion
   * `20261026120000_la_acreditacion_a_mano_no_quema_el_primer_mes.sql`.
   */
  const pagosManuales = new Set(
    solicitudes
      .filter((solicitud) => solicitud.payment_provider === "manual" && solicitud.id)
      .map((solicitud) => solicitud.id as string)
  );
  const usados = new Set<BillingPlanCode>();
  for (const item of entitlements) {
    if (!item.plan_code) continue;
    if (item.source_payment_request_id && pagosManuales.has(item.source_payment_request_id)) continue;
    usados.add(item.plan_code);
  }
  for (const solicitud of solicitudes) {
    if (solicitud.plan_code && solicitud.status === "approved" && solicitud.payment_provider !== "manual") {
      usados.add(solicitud.plan_code);
    }
  }
  return usados;
}

/** La etiqueta exacta del descuento de primer mes, para que la pantalla no la escriba a mano. */
export function etiquetaDePrimerMes(discountValue: number) {
  return `${Math.round(discountValue)}% el primer mes`;
}

/**
 * Metadata autoritativa para un checkout de Mercado Pago.
 *
 * Todo lo que define dinero o duracion del beneficio se deriva aca, del lado del
 * servidor. El cliente NO puede influir en `coverage_months`, `free_months`,
 * `paid_months` ni `annual_savings`: si lo intenta, se ignora y se usa el valor
 * calculado. Esto cierra la via por la que un cliente podia pagar el plan anual
 * (11 meses) y pedir cientos de meses de cobertura.
 *
 * Solo se conservan del cliente los datos que son legitimamente suyos: el
 * borrador de alta (equipo/torneo/cancha) y sus actualizaciones post-aprobacion.
 */
const clientOwnedMercadoPagoMetadataKeys = [
  "mercadopago_fulfillment_draft",
  "mercadopago_post_approval_venue_update",
  "mercadopago_post_approval_team_enrollment"
] as const;

export function resolveMercadoPagoMetadata(
  plan: PaymentPlan,
  clientMetadata?: Record<string, unknown> | null
): Record<string, unknown> {
  const client = clientMetadata && typeof clientMetadata === "object" ? clientMetadata : {};
  const rawPeriod = typeof client.billing_period === "string" ? client.billing_period.trim().toLowerCase() : "monthly";
  const billingPeriod: "monthly" | "annual" = rawPeriod === "annual" ? "annual" : "monthly";
  const isAnnual = billingPeriod === "annual";

  const metadata: Record<string, unknown> = {
    billing_period: billingPeriod,
    billing_model: "one_time",
    // Derivado del periodo facturado, nunca del body.
    coverage_months: isAnnual ? 12 : 0,
    paid_months: isAnnual ? 11 : 1,
    monthly_amount: plan.amount,
    annual_savings: isAnnual ? plan.amount : 0,
    // El flujo pago nunca bonifica meses: la promo de fundador solo aplica
    // cuando el importe es cero, y el checkout de Mercado Pago exige importe > 0.
    free_months: 0,
    renewal_discount_percent: null,
    renewal_discount_ends_at: null,
    founder_venue_promo: false,
    promotion_id: plan.promotion?.id ?? null,
    promotion_badge: plan.promotion?.badge ?? null,
    payment_method: typeof client.payment_method === "string" ? client.payment_method.slice(0, 40) : null,
    auto_debit_requested: false
  };

  for (const key of clientOwnedMercadoPagoMetadataKeys) {
    const value = client[key];
    if (value && typeof value === "object") metadata[key] = value;
  }

  return metadata;
}
