import type { SupabaseClient } from "@supabase/supabase-js";

import { createSupabaseServiceClient } from "@/lib/supabase/server";

import { enqueueForAdmins, enqueueNotification } from "@/lib/notifications/outbox";
import {
  adminMailbox,
  paymentActivationPendingForAdmin,
  paymentActivationPendingForUser,
  paymentAmountMismatchForAdmin
} from "@/lib/notifications/templates";
import type { AccountEntitlement, PaymentMessage, PaymentRequest } from "@/lib/types";

type FulfillmentDraft =
  | {
      kind: "team";
      name: string;
      shortName: string;
      neighborhood: string | null;
      primaryColor: string;
      tournamentId?: string | null;
    }
  | {
      kind: "tournament";
      name: string;
      format: "league" | "world_cup" | "knockout";
      fieldMode: "5v5" | "7v7" | "11v11";
      maxTeams: number;
      startsOn?: string | null;
      endsOn?: string | null;
      playableWeekdays?: number[];
      playableStartTime?: string | null;
      playableEndTime?: string | null;
      scheduleNotes?: string | null;
      teamCountDetail?: string | null;
    }
  | {
      kind: "venue";
      name: string;
      neighborhood: string;
      address: string;
      phone: string;
      phoneCountryIso?: string | null;
      phoneCountryCode?: string | null;
      phoneNational?: string | null;
      surface: string;
      fieldModes: string[];
      formatPrices: Record<string, number>;
      pricePerHour: number;
      inscriptionFee: number;
      openHours?: string | null;
      googleMapsUrl?: string | null;
    }
  | {
      kind: "professor";
      name: string;
      neighborhood: string;
      disciplines: string[] | null;
      bio?: string | null;
      phone: string;
      phoneCountryIso?: string | null;
      phoneCountryCode?: string | null;
      phoneNational?: string | null;
      photoUrl?: string | null;
      instagramUrl?: string | null;
    };

function numberMetadata(metadata: Record<string, unknown> | null | undefined, key: string) {
  const value = metadata?.[key];
  const parsed = typeof value === "number" ? value : typeof value === "string" ? Number(value) : 0;
  return Number.isFinite(parsed) ? parsed : 0;
}

function slugify(value: string) {
  return value
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/(^-|-$)/g, "") || "fulbito";
}

function stringMetadata(value: unknown, fallback = "") {
  return typeof value === "string" ? value.trim() : fallback;
}

function nullableString(value: unknown) {
  const parsed = stringMetadata(value);
  return parsed || null;
}

function numberValue(value: unknown, fallback = 0) {
  const parsed = typeof value === "number" ? value : typeof value === "string" ? Number(value) : fallback;
  return Number.isFinite(parsed) ? parsed : fallback;
}

function readFulfillmentDraft(metadata: PaymentRequest["metadata"]): FulfillmentDraft | null {
  const draft = metadata?.mercadopago_fulfillment_draft;
  if (!draft || typeof draft !== "object") return null;
  const data = draft as Record<string, unknown>;
  const kind = data.kind;

  if (kind === "team") {
    const name = stringMetadata(data.name);
    if (!name) return null;
    return {
      kind,
      name,
      shortName: stringMetadata(data.shortName, name.slice(0, 3)).slice(0, 4).toUpperCase(),
      neighborhood: nullableString(data.neighborhood),
      primaryColor: stringMetadata(data.primaryColor, "#eec15c") || "#eec15c",
      tournamentId: nullableString(data.tournamentId)
    };
  }

  if (kind === "tournament") {
    const name = stringMetadata(data.name).slice(0, 42);
    const format = data.format === "league" || data.format === "world_cup" || data.format === "knockout" ? data.format : "league";
    const fieldMode = data.fieldMode === "5v5" || data.fieldMode === "7v7" || data.fieldMode === "11v11" ? data.fieldMode : "7v7";
    const maxTeams = Math.max(4, Math.min(32, Math.round(numberValue(data.maxTeams, format === "league" ? 8 : 16))));
    if (!name) return null;
    return {
      kind,
      name,
      format,
      fieldMode,
      maxTeams,
      startsOn: nullableString(data.startsOn),
      endsOn: nullableString(data.endsOn),
      playableWeekdays: Array.isArray(data.playableWeekdays)
        ? data.playableWeekdays.map((item) => Math.round(numberValue(item, -1))).filter((item) => item >= 0 && item <= 6)
        : [6],
      playableStartTime: nullableString(data.playableStartTime),
      playableEndTime: nullableString(data.playableEndTime),
      scheduleNotes: nullableString(data.scheduleNotes),
      teamCountDetail: nullableString(data.teamCountDetail)
    };
  }

  if (kind === "venue") {
    const name = stringMetadata(data.name);
    const address = stringMetadata(data.address);
    const phone = stringMetadata(data.phone);
    if (!name || !address || !phone) return null;
    const fieldModes = Array.isArray(data.fieldModes)
      ? data.fieldModes.map((item) => stringMetadata(item)).filter(Boolean)
      : [];
    const formatPrices = data.formatPrices && typeof data.formatPrices === "object"
      ? Object.fromEntries(Object.entries(data.formatPrices as Record<string, unknown>).map(([key, value]) => [key, numberValue(value)]))
      : {};
    return {
      kind,
      name,
      neighborhood: stringMetadata(data.neighborhood, "Barrio a confirmar") || "Barrio a confirmar",
      address,
      phone,
      phoneCountryIso: nullableString(data.phoneCountryIso),
      phoneCountryCode: nullableString(data.phoneCountryCode),
      phoneNational: nullableString(data.phoneNational),
      surface: stringMetadata(data.surface, fieldModes.join(",")) || "futbol5",
      fieldModes: fieldModes.length ? fieldModes : ["futbol5"],
      formatPrices,
      pricePerHour: numberValue(data.pricePerHour),
      inscriptionFee: numberValue(data.inscriptionFee),
      openHours: nullableString(data.openHours),
      googleMapsUrl: nullableString(data.googleMapsUrl)
    };
  }

  if (kind === "professor") {
    const name = stringMetadata(data.name);
    const phone = stringMetadata(data.phone);
    if (!name || !phone) return null;
    const disciplines = Array.isArray(data.disciplines)
      ? data.disciplines.map((item) => stringMetadata(item)).filter(Boolean)
      : [];
    return {
      kind,
      name,
      neighborhood: stringMetadata(data.neighborhood, "Barrio a confirmar") || "Barrio a confirmar",
      disciplines: disciplines.length ? disciplines : ["futbol"],
      bio: nullableString(data.bio),
      phone,
      phoneCountryIso: nullableString(data.phoneCountryIso),
      phoneCountryCode: nullableString(data.phoneCountryCode),
      phoneNational: nullableString(data.phoneNational),
      photoUrl: nullableString(data.photoUrl),
      instagramUrl: nullableString(data.instagramUrl)
    };
  }

  return null;
}

/**
 * El identificador de torneo con el que se inscribe viene del borrador que envia
 * el cliente, y la inscripcion se escribe con el cliente de service role, que no
 * pasa por RLS. Sin esta comprobacion, cualquiera podia pagar Equipo Pro y quedar
 * inscripto con estado aprobado en un torneo privado ajeno, salteando al organizador.
 */
async function assertTournamentEnrollmentAllowed(
  supabase: SupabaseClient,
  tournamentId: string,
  requesterId: string
) {
  const { data, error } = await supabase
    .from("tournaments")
    .select("id,organizer_id,public_visibility")
    .eq("id", tournamentId)
    .maybeSingle();
  if (error) throw error;
  if (!data) throw new Error("El torneo indicado para inscribir no existe.");
  const visibility = typeof data.public_visibility === "string" ? data.public_visibility : "public";
  const organizerId = typeof data.organizer_id === "string" ? data.organizer_id : null;
  if (visibility === "public" || organizerId === requesterId) return;
  throw new Error("Solo podes inscribir equipos en torneos publicos o en los que sos organizador.");
}

async function materializeDraftTarget(existing: PaymentRequest, supabase: SupabaseClient) {
  if (existing.target_id) return existing;

  const draft = readFulfillmentDraft(existing.metadata);
  /*
   * ---------------------------------------------------------------------------
   * SIN ASIMETRIA ENTRE CANALES (13/10/2026)
   * ---------------------------------------------------------------------------
   *
   * Antes esta funcion solo materializaba el borrador cuando el proveedor era Mercado Pago (`if
   * (existing.payment_provider !== "mercadopago") return existing;`). Por eso el camino de Transferencia
   * CREABA el equipo en el navegador ANTES de pagar: la aprobacion manual cuelga el derecho de Equipo Pro
   * (`account_entitlements` con `target_type = 'team'`) sobre un `target_id` que tenia que existir ya.
   *
   * Ahora la aprobacion manual entrega por el MISMO camino que Mercado Pago. La materializacion mira el
   * BORRADOR, no el proveedor: si hay `mercadopago_fulfillment_draft`, se materializa (equipo, torneo,
   * cancha o profesor) dentro de la misma aprobacion, y el derecho se cuelga del id recien creado. Asi el
   * equipo NO existe hasta que el pago se aprueba, en cualquiera de los dos canales.
   *
   * SIN BORRADOR NO SE TOCA NADA: un pago manual SIN borrador -los ya aprobados, las acreditaciones a mano
   * de `api/admin/grants`, los otros planes- sale por donde siempre (return temprano). Tampoco se toca
   * ninguna fila historica: si el `target_id` ya existe, se devuelve arriba.
   *
   * La idempotencia es la del patron de Mercado Pago: la busqueda por `slug` antes de insertar (si el
   * equipo ya existe, se reusa) mas `claimFulfillment`, que solo deja ganar al primer intento.
   */
  if (existing.payment_provider !== "mercadopago" && !draft) return existing;

  if (!draft) {
    if (existing.target_type === "sponsor") return existing;
    throw new Error("No se encontro el borrador para materializar el beneficio de Mercado Pago.");
  }

  const slug = `${slugify(draft.name)}-${existing.id.slice(0, 8)}`;
  let targetId = "";
  let targetTitle = existing.title;

  if (draft.kind === "team") {
    const { data: existingTeam, error: existingTeamError } = await supabase
      .from("teams")
      .select("id,name")
      .eq("slug", slug)
      .maybeSingle();
    if (existingTeamError) throw existingTeamError;

    if (existingTeam) {
      targetId = existingTeam.id as string;
      targetTitle = `Equipo Pro mensual - ${existingTeam.name}`;
    } else {
      const { data: team, error: teamError } = await supabase
        .from("teams")
        .insert({
          owner_id: existing.requester_id,
          name: draft.name,
          slug,
          short_name: draft.shortName,
          neighborhood: draft.neighborhood,
          primary_color: draft.primaryColor,
          badge_url: null
        })
        .select("id,name")
        .single();
      if (teamError) throw teamError;
      targetId = team.id as string;
      targetTitle = `Equipo Pro mensual - ${team.name}`;
    }

    if (draft.tournamentId) {
      await assertTournamentEnrollmentAllowed(supabase, draft.tournamentId, existing.requester_id);
      const { error: enrollError } = await supabase
        .from("tournament_teams")
        .upsert(
          { tournament_id: draft.tournamentId, team_id: targetId, status: "approved" },
          { onConflict: "tournament_id,team_id" }
        );
      if (enrollError) throw enrollError;
    }
  }

  if (draft.kind === "tournament") {
    const { data: existingTournament, error: existingTournamentError } = await supabase
      .from("tournaments")
      .select("id,name")
      .eq("slug", slug)
      .maybeSingle();
    if (existingTournamentError) throw existingTournamentError;

    if (existingTournament) {
      targetId = existingTournament.id as string;
      targetTitle = `Torneo barrial mensual - ${existingTournament.name}`;
    } else {
      const rules = `Torneo creado en Fulbito Arena. Formato: ${draft.format}. Cupo: ${draft.maxTeams} equipos. ${draft.teamCountDetail ?? ""} Los equipos pueden sumarse gratis o activar identidad premium.`;
      const { data: tournament, error: tournamentError } = await supabase
        .from("tournaments")
        .insert({
          organizer_id: existing.requester_id,
          venue_id: null,
          name: draft.name,
          slug,
          format: draft.format,
          status: "registration",
          field_mode: draft.fieldMode,
          max_teams: draft.maxTeams,
          starts_on: draft.startsOn ?? null,
          ends_on: draft.endsOn ?? null,
          playable_weekdays: draft.playableWeekdays?.length ? draft.playableWeekdays : [6],
          playable_start_time: draft.playableStartTime ?? null,
          playable_end_time: draft.playableEndTime ?? null,
          schedule_notes: draft.scheduleNotes ?? null,
          registration_fee: 0,
          rules,
          commercial_origin: "paid_tournament_pro",
          commercial_status: "pending_payment",
          commercial_note: "Pendiente de confirmacion Mercado Pago."
        })
        .select("id,name")
        .single();
      if (tournamentError) throw tournamentError;
      targetId = tournament.id as string;
      targetTitle = `Torneo barrial mensual - ${tournament.name}`;
    }
  }

  if (draft.kind === "venue") {
    const { data: existingVenue, error: existingVenueError } = await supabase
      .from("venues")
      .select("id,name")
      .eq("slug", slug)
      .maybeSingle();
    if (existingVenueError) throw existingVenueError;

    if (existingVenue) {
      targetId = existingVenue.id as string;
      targetTitle = `Cancha destacada mensual - ${existingVenue.name}`;
    } else {
      const { data: venue, error: venueError } = await supabase
        .from("venues")
        .insert({
          owner_id: existing.requester_id,
          name: draft.name,
          slug,
          neighborhood: draft.neighborhood,
          address: draft.address,
          phone: draft.phone,
          phone_country_iso: draft.phoneCountryIso,
          phone_country_code: draft.phoneCountryCode,
          phone_national: draft.phoneNational,
          surface: draft.surface,
          field_modes: draft.fieldModes,
          format_prices: draft.formatPrices,
          price_per_hour: draft.pricePerHour,
          inscription_fee: draft.inscriptionFee,
          open_hours: draft.openHours ?? null,
          google_maps_url: draft.googleMapsUrl ?? null,
          verification_note: draft.googleMapsUrl ? "Enlace Google Maps enviado durante alta Mercado Pago." : null,
          status: "pending_pro"
        })
        .select("id,name")
        .single();
      if (venueError) throw venueError;
      targetId = venue.id as string;
      targetTitle = `Cancha destacada mensual - ${venue.name}`;
    }
  }

  if (draft.kind === "professor") {
    const { data: existingProfessor, error: existingProfessorError } = await supabase
      .from("professors")
      .select("id,name")
      .eq("slug", slug)
      .maybeSingle();
    if (existingProfessorError) throw existingProfessorError;

    if (existingProfessor) {
      targetId = existingProfessor.id as string;
      targetTitle = `Professor Pro mensual - ${existingProfessor.name}`;
    } else {
      const { data: professor, error: professorError } = await supabase
        .from("professors")
        .insert({
          owner_id: existing.requester_id,
          name: draft.name,
          slug,
          neighborhood: draft.neighborhood,
          disciplines: draft.disciplines?.length ? draft.disciplines : ["futbol"],
          bio: draft.bio ?? null,
          phone: draft.phone,
          phone_country_iso: draft.phoneCountryIso,
          phone_country_code: draft.phoneCountryCode,
          phone_national: draft.phoneNational,
          photo_url: draft.photoUrl ?? null,
          instagram_url: draft.instagramUrl ?? null,
          status: "pending_pro"
        })
        .select("id,name")
        .single();
      if (professorError) throw professorError;
      targetId = professor.id as string;
      targetTitle = `Professor Pro mensual - ${professor.name}`;
    }
  }

  if (!targetId) return existing;

  const nextMetadata = {
    ...(existing.metadata ?? {}),
    mercadopago_fulfilled_target_id: targetId,
    mercadopago_fulfilled_at: new Date().toISOString()
  };
  const { data: updated, error: updateError } = await supabase
    .from("payment_requests")
    .update({
      target_id: targetId,
      title: targetTitle,
      metadata: nextMetadata
    })
    .eq("id", existing.id)
    .select()
    .single();
  if (updateError) throw updateError;
  return updated as PaymentRequest;
}

async function applyPostApprovalActions(payment: PaymentRequest, supabase: SupabaseClient) {
  const teamEnrollment = payment.metadata?.mercadopago_post_approval_team_enrollment;
  if (
    payment.plan_code === "team_pro" &&
    payment.target_type === "team" &&
    payment.target_id &&
    teamEnrollment &&
    typeof teamEnrollment === "object"
  ) {
    const tournamentId = nullableString((teamEnrollment as Record<string, unknown>).tournamentId);
    if (tournamentId) {
      /*
       * CONSUME LA RESERVA, NO CREA OTRA (16/10/2026). Cuando el pago empezo, la ruta de la preferencia dejo
       * la plaza RESERVADA con `status: "pending"` en ESTA misma clave (`tournament_id,team_id`). Este upsert
       * escribe `approved` sobre ESA fila, asi que la reserva se consume: no queda una segunda fila y el lugar
       * no se cuenta dos veces. El `onConflict` tiene que seguir siendo el mismo, o apareceria una fila nueva.
       * Si no hay reserva -pago viejo o via de transferencia- sigue creando la fila como siempre.
       */
      await assertTournamentEnrollmentAllowed(supabase, tournamentId, payment.requester_id);
      const { error } = await supabase
        .from("tournament_teams")
        .upsert(
          { tournament_id: tournamentId, team_id: payment.target_id, status: "approved" },
          { onConflict: "tournament_id,team_id" }
        );
      if (error) throw error;
    }
  }

  const venueUpdate = payment.metadata?.mercadopago_post_approval_venue_update;
  if (
    payment.plan_code === "featured_venue" &&
    payment.target_type === "venue" &&
    payment.target_id &&
    venueUpdate &&
    typeof venueUpdate === "object"
  ) {
    const data = venueUpdate as Record<string, unknown>;
    const fieldModes = Array.isArray(data.fieldModes)
      ? data.fieldModes.map((item) => stringMetadata(item)).filter(Boolean)
      : [];
    const formatPrices = data.formatPrices && typeof data.formatPrices === "object"
      ? Object.fromEntries(Object.entries(data.formatPrices as Record<string, unknown>).map(([key, value]) => [key, numberValue(value)]))
      : {};
    const updatePayload: Record<string, unknown> = {
      format_prices: formatPrices,
      price_per_hour: numberValue(data.pricePerHour),
      inscription_fee: numberValue(data.inscriptionFee),
      open_hours: nullableString(data.openHours)
    };
    if (fieldModes.length) {
      updatePayload.field_modes = fieldModes;
      updatePayload.surface = stringMetadata(data.surface, fieldModes.join(",")) || fieldModes.join(",");
    }
    const googleMapsUrl = nullableString(data.googleMapsUrl);
    if (googleMapsUrl) {
      updatePayload.google_maps_url = googleMapsUrl;
      updatePayload.verification_note = "Enlace Google Maps actualizado durante alta Mercado Pago.";
    }
    const { error } = await supabase
      .from("venues")
      .update(updatePayload)
      .eq("id", payment.target_id)
      .eq("owner_id", payment.requester_id);
    if (error) throw error;
  }
}

/**
 * Marca el pago como aplicado de forma condicional: solo el primer intento gana.
 * Devuelve false si el beneficio ya estaba otorgado.
 *
 * Sin esto, cada reentrega del webhook (Mercado Pago reintenta) volvia a correr el
 * otorgamiento. Para los pagos sin `target_id` —por ejemplo sponsor— la busqueda de
 * la entitlement vigente no encontraba fila y volvia a otorgar la cobertura completa,
 * asi que un webhook reenviado extendia el beneficio indefinidamente.
 */
async function claimFulfillment(supabase: SupabaseClient, payment: PaymentRequest) {
  const { data, error } = await supabase
    .from("payment_requests")
    .update({
      metadata: {
        ...(payment.metadata ?? {}),
        mercadopago_applied_at: new Date().toISOString()
      }
    })
    .eq("id", payment.id)
    .is("metadata->>mercadopago_applied_at", null)
    .select("id");
  if (error) throw error;
  return Array.isArray(data) && data.length > 0;
}

/** Libera la marca si el otorgamiento fallo, para que el reintento pueda completarlo. */
async function releaseFulfillmentClaim(supabase: SupabaseClient, payment: PaymentRequest) {
  const { mercadopago_applied_at: _appliedAt, ...restMetadata } = (payment.metadata ?? {}) as Record<string, unknown>;
  const { error } = await supabase
    .from("payment_requests")
    .update({ metadata: { ...restMetadata, mercadopago_applied_at: null } })
    .eq("id", payment.id);
  if (error) {
    console.error("[mercadopago-fulfillment-release]", { paymentRequestId: payment.id, error: error.message });
  }
}

/**
 * El otorgamiento escribe con el cliente de service role, que no pasa por RLS.
 * Sin esta comprobacion, un pago podia modificar un torneo o una cancha ajena.
 */
async function assertTournamentOwnership(supabase: SupabaseClient, tournamentId: string, requesterId: string) {
  const { data, error } = await supabase
    .from("tournaments")
    .select("id,organizer_id")
    .eq("id", tournamentId)
    .maybeSingle();
  if (error) throw error;
  if (!data) throw new Error("El torneo del beneficio no existe.");
  if (data.organizer_id === requesterId) return;
  throw new Error("El torneo del beneficio no pertenece a la cuenta que pago. Queda pendiente de revision manual.");
}

async function assertProfessorOwnership(supabase: SupabaseClient, professorId: string, requesterId: string) {
  const { data, error } = await supabase
    .from("professors")
    .select("id,owner_id")
    .eq("id", professorId)
    .maybeSingle();
  if (error) throw error;
  if (!data) throw new Error("El profesor del beneficio no existe.");
  if (data.owner_id === requesterId) return;
  throw new Error("El profesor del beneficio no pertenece a la cuenta que pago. Queda pendiente de revision manual.");
}

async function assertVenueOwnership(supabase: SupabaseClient, venueId: string, requesterId: string) {
  const { data, error } = await supabase
    .from("venues")
    .select("id,owner_id")
    .eq("id", venueId)
    .maybeSingle();
  if (error) throw error;
  if (!data) throw new Error("La cancha del beneficio no existe.");
  if (data.owner_id === requesterId) return;
  throw new Error("La cancha del beneficio no pertenece a la cuenta que pago. Queda pendiente de revision manual.");
}

export function approvedPaymentExpiresAt(existing: PaymentRequest) {
  return approvedPaymentExpiresAtFrom(existing, null);
}

// Techo duro de cobertura. `approvedPaymentExpiresAtFrom` lee metadata que, en el
// flujo de comprobante por transferencia, la inserta el propio cliente desde el
// navegador. Sin este tope, un cliente podia declarar `coverage_months: 600`
// (o `free_months: 600`) y llevarse decadas de beneficio pagando un solo mes.
const maxPaidCoverageMonths = 12;
const maxFreeCoverageMonths = 12;

function clampCoverageMonths(value: number, ceiling: number) {
  const rounded = Math.round(Number.isFinite(value) ? value : 0);
  if (!Number.isFinite(rounded) || rounded <= 0) return 0;
  return Math.min(rounded, ceiling);
}

export function approvedPaymentExpiresAtFrom(existing: PaymentRequest, currentExpiresAt?: string | null) {
  const baseDate = currentExpiresAt && new Date(currentExpiresAt).getTime() > Date.now()
    ? new Date(currentExpiresAt)
    : new Date();
  const billingPeriod = String(existing.metadata?.billing_period || "monthly");
  const paidCeiling = billingPeriod === "annual" ? maxPaidCoverageMonths : 1;
  const coverageMonths = clampCoverageMonths(numberMetadata(existing.metadata, "coverage_months"), paidCeiling);
  if (coverageMonths > 0) {
    const date = new Date(baseDate);
    date.setMonth(date.getMonth() + coverageMonths);
    return date.toISOString();
  }
  const freeMonths = clampCoverageMonths(numberMetadata(existing.metadata, "free_months"), maxFreeCoverageMonths);
  if (existing.plan_code === "featured_venue" && freeMonths > 0) {
    const date = new Date(baseDate);
    date.setMonth(date.getMonth() + freeMonths);
    return date.toISOString();
  }
  const date = new Date(baseDate);
  date.setMonth(date.getMonth() + 1);
  return date.toISOString();
}

export function paymentPlanLabel(planCode: PaymentRequest["plan_code"]) {
  if (planCode === "team_pro") return "Equipo Pro";
  if (planCode === "tournament_pro") return "Torneo Pro";
  if (planCode === "featured_venue") return "Cancha Pro";
  if (planCode === "professor_pro") return "Professor Pro";
  if (planCode === "sponsor") return "Sponsor local";
  return "Beneficio Pro";
}

export function paymentReviewMessage(existing: PaymentRequest, status: "approved" | "rejected", note = "") {
  const freeMonths = numberMetadata(existing.metadata, "free_months");
  const renewalDiscount = numberMetadata(existing.metadata, "renewal_discount_percent");
  const coverageMonths = numberMetadata(existing.metadata, "coverage_months");
  const annualSavings = numberMetadata(existing.metadata, "annual_savings");
  const billingPeriod = String(existing.metadata?.billing_period || "");
  const approvedPlanLabel = paymentPlanLabel(existing.plan_code);
  if (status === "rejected") return `Comprobante rechazado: ${note || "necesitamos revisar el archivo."}`;
  if (billingPeriod === "annual" && coverageMonths >= 12) {
    return `${approvedPlanLabel} anual aprobado: tenes ${coverageMonths} meses activos${annualSavings > 0 ? " con 1 mes bonificado" : ""}${renewalDiscount > 0 ? ` y promo vigente de ${renewalDiscount}% OFF` : ""}.`;
  }
  if (freeMonths > 0) {
    return `${approvedPlanLabel} aprobado: tenes ${freeMonths} meses bonificados${renewalDiscount > 0 ? ` y luego ${renewalDiscount}% OFF segun la promo vigente` : ""}.`;
  }
  return "Comprobante aprobado. Tu beneficio premium ya esta activo.";
}

export async function fulfillApprovedPayment({
  existing,
  reviewerId,
  supabase
}: {
  existing: PaymentRequest;
  reviewerId: string | null;
  supabase: SupabaseClient;
}) {
  /*
    LA ENTREGA ESCRIBE CON LA CLAVE DE SERVICIO (22/10/2026).

    El beneficio es de OTRA persona: `owner_id` es quien lo recibe, no el admin que acredita. La politica
    de `account_entitlements` solo deja crear beneficios propios, asi que con la sesion del admin el
    insert no afectaba ninguna fila y la acreditacion quedaba aprobada sin entregar. Solo funcionaba
    cuando el admin se acreditaba a si mismo, que es el caso que se probo primero.

    Con la clave de servicio la entrega no depende de quien la dispara. Los permisos ya se comprobaron
    antes de llegar aca.
  */
  const escritor = createSupabaseServiceClient() ?? supabase;
  const payment = await materializeDraftTarget(existing, escritor);

  // Idempotencia por pago. Un webhook reenviado no vuelve a extender el beneficio,
  // y dos entregas concurrentes no pueden otorgarlo dos veces.
  const claimed = await claimFulfillment(escritor, payment);
  if (!claimed) return payment;

  try {
    await applyPostApprovalActions(payment, escritor);
    /* Con crédito sin objetivo, `target_id` es null y `.eq()` no compara contra NULL: PostgREST
       devuelve vacío o error. Para ese caso se usa `.is()`. */
    const consultaPrevia = escritor
      .from("account_entitlements")
      .select("expires_at")
      .eq("owner_id", payment.requester_id)
      .eq("plan_code", payment.plan_code)
      .eq("target_type", payment.target_type);
    const { data: currentEntitlement, error: currentEntitlementError } = await (
      payment.target_id ? consultaPrevia.eq("target_id", payment.target_id) : consultaPrevia.is("target_id", null)
    ).maybeSingle();
    if (currentEntitlementError) throw currentEntitlementError;
    const expiresAt = approvedPaymentExpiresAtFrom(payment, currentEntitlement?.expires_at ?? null);
    const entitlement: Omit<AccountEntitlement, "id" | "starts_at" | "created_at"> = {
      owner_id: payment.requester_id,
      plan_code: payment.plan_code,
      target_type: payment.target_type,
      target_id: payment.target_id,
      source_payment_request_id: payment.id,
      expires_at: expiresAt
    };
    /*
      CUANDO EL BENEFICIO NO TIENE OBJETIVO (21/10/2026).

      El upsert con `onConflict` sobre una columna que puede ser nula no resuelve bien el conflicto:
      Postgres no compara NULL con NULL. Para el crédito de equipo, que viaja sin `target_id`, se
      busca a mano y se inserta o actualiza. Sin esto, el pago quedaba aprobado y el beneficio nunca
      se entregaba.
    */
    if (!payment.target_id) {
      const { data: existente } = await escritor
        .from("account_entitlements")
        .select("id")
        .eq("owner_id", payment.requester_id)
        .eq("plan_code", payment.plan_code)
        .eq("target_type", payment.target_type)
        .is("target_id", null)
        .maybeSingle();

      const { error: errorSinObjetivo } = existente
        ? await escritor
            .from("account_entitlements")
            .update({ expires_at: expiresAt, source_payment_request_id: payment.id })
            .eq("id", existente.id)
        : await escritor.from("account_entitlements").insert(entitlement);
      if (errorSinObjetivo) throw errorSinObjetivo;
    } else {
      const { error: entitlementError } = await escritor.from("account_entitlements").upsert(entitlement, {
        onConflict: "owner_id,plan_code,target_type,target_id"
      });
      if (entitlementError) throw entitlementError;
    }

    if (payment.plan_code === "tournament_pro" && payment.target_type === "tournament" && payment.target_id) {
      await assertTournamentOwnership(escritor, payment.target_id, payment.requester_id);
      const { error: tournamentCommercialError } = await escritor
        .from("tournaments")
        .update({
          commercial_origin: "paid_tournament_pro",
          commercial_status: "active",
          commercial_source_payment_request_id: payment.id,
          commercial_note: "Torneo Pro aprobado."
        })
        .eq("id", payment.target_id);
      if (tournamentCommercialError) throw tournamentCommercialError;

      const { error: livePermissionError } = await escritor
        .from("live_stream_permissions")
        .upsert({
          user_id: payment.requester_id,
          tournament_id: payment.target_id,
          can_use_external_link: true,
          can_use_official_auto: true,
          max_streams_per_day: 3,
          max_streams_per_week: 12,
          allowed_stream_types: ["match", "final", "draw"],
          status: "active",
          enabled_by_user_id: reviewerId
        }, { onConflict: "user_id,tournament_id" });
      if (livePermissionError) throw livePermissionError;
    }

    if (payment.plan_code === "featured_venue" && payment.target_type === "venue" && payment.target_id) {
      await assertVenueOwnership(escritor, payment.target_id, payment.requester_id);
      const { error: venueError } = await escritor
        .from("venues")
        .update({ status: "verified" })
        .eq("id", payment.target_id);
      if (venueError) throw venueError;
    }

    // Professor PRO: mismo beneficio que Cancha PRO. El perfil queda verificado y
    // habilita crear torneos incluidos sin pagar (app_private.has_active_professor_pro).
    if (payment.plan_code === "professor_pro" && payment.target_type === "professor" && payment.target_id) {
      await assertProfessorOwnership(escritor, payment.target_id, payment.requester_id);
      const { error: professorError } = await escritor
        .from("professors")
        .update({ status: "verified", verification_note: "Professor Pro aprobado." })
        .eq("id", payment.target_id);
      if (professorError) throw professorError;
    }

    return payment;
  } catch (error) {
    await releaseFulfillmentClaim(escritor, payment);
    throw error;
  }
}

/**
 * Avisa de un problema con un pago, a los dos lados.
 *
 * LOS DOS CASOS QUE NO SE VEIAN
 * - `amount_mismatch`: el importe que informo Mercado Pago no coincide con el plan. No
 *   se acredita el beneficio (defensa en profundidad) y queda para revision manual. Hasta
 *   hoy eso solo se veia entrando al panel: habia plata cobrada sin beneficio entregado y
 *   el admin se enteraba cuando el comprador reclamaba.
 * - `activation_pending`: el pago se aprobo y la activacion fallo. La unica huella era un
 *   `console.error` en los registros de Vercel. Es el peor de los tres: la persona pago y
 *   no tiene lo que pago.
 *
 * Por eso va al admin Y a la persona. A la persona, para que no pague de nuevo ni inicie
 * un reclamo: alguien que pago y no recibio nada, sin ninguna señal, lo primero que hace
 * es volver a pagar.
 *
 * Va por el buzon y no por un envio directo: el aviso se encola con su categoria, su via
 * y su clave de idempotencia, y lo reparte el despachador con reintentos. Un envio dentro
 * del webhook haria que Mercado Pago espere a Gmail.
 */
export async function notifyPaymentIncident({
  existing,
  kind,
  detail,
  paidAmount,
  supabase
}: {
  existing: PaymentRequest;
  kind: "amount_mismatch" | "activation_pending";
  detail: string;
  paidAmount?: number | null;
  supabase: SupabaseClient;
}) {
  const planLabel = paymentPlanLabel(existing.plan_code);
  const { data: perfil } = await supabase
    .from("profiles")
    .select("display_name")
    .eq("id", existing.requester_id)
    .maybeSingle();
  const requesterName = (perfil as { display_name?: string } | null)?.display_name ?? null;

  const paraAdmin = kind === "amount_mismatch"
    ? paymentAmountMismatchForAdmin({
      expectedAmount: Math.round(Number(existing.amount) || 0),
      paidAmount: paidAmount ?? 0,
      planLabel,
      requesterName
    })
    : paymentActivationPendingForAdmin({ detail, planLabel, requesterName });

  await enqueueForAdmins(supabase, {
    actionUrl: paraAdmin.actionUrl,
    body: paraAdmin.body,
    category: paraAdmin.category,
    dedupeKey: `payment-incident:${existing.id}:${kind}`,
    mailbox: adminMailbox,
    metadata: {
      detail,
      kind,
      payment_request_id: existing.id,
      plan_code: existing.plan_code
    },
    notificationType: paraAdmin.notificationType,
    priority: paraAdmin.priority,
    title: paraAdmin.title
  });

  if (kind !== "activation_pending") return;

  const paraPersona = paymentActivationPendingForUser({ planLabel });
  await enqueueNotification(supabase, {
    actionUrl: paraPersona.actionUrl,
    body: paraPersona.body,
    category: paraPersona.category,
    dedupeKey: `payment-activation-pending:${existing.id}`,
    metadata: { payment_request_id: existing.id, plan_code: existing.plan_code },
    notificationType: paraPersona.notificationType,
    priority: paraPersona.priority,
    title: paraPersona.title,
    userId: existing.requester_id
  });
}

export async function notifyPaymentReview({
  existing,
  messageBody,
  reviewerId,
  status,
  supabase
}: {
  existing: PaymentRequest;
  messageBody: string;
  reviewerId: string | null;
  status: "approved" | "rejected";
  supabase: SupabaseClient;
}) {
  const freeMonths = numberMetadata(existing.metadata, "free_months");
  const renewalDiscount = numberMetadata(existing.metadata, "renewal_discount_percent");
  const coverageMonths = numberMetadata(existing.metadata, "coverage_months");
  const billingPeriod = String(existing.metadata?.billing_period || "");
  await supabase
    .from("user_notifications")
    .insert({
      user_id: existing.requester_id,
      title: status === "approved" ? "Beneficio Pro aprobado" : "Comprobante rechazado",
      body: messageBody,
      notification_type: status === "approved" ? "payment_approved" : "payment_rejected",
      target_type: "payment_request",
      target_id: existing.id,
      priority: status === "approved" ? "high" : "normal",
      created_by: reviewerId,
      metadata: {
        plan_code: existing.plan_code,
        target_type: existing.target_type,
        target_id: existing.target_id,
        free_months: freeMonths || null,
        renewal_discount_percent: renewalDiscount || null,
        billing_period: billingPeriod || null,
        coverage_months: coverageMonths || null
      }
    });

  const { data: message, error: messageError } = await supabase
    .from("payment_messages")
    .insert({
      payment_request_id: existing.id,
      sender_id: reviewerId ?? existing.requester_id,
      body: messageBody
    })
    .select()
    .single();

  if (messageError) throw messageError;
  return message as PaymentMessage;
}
