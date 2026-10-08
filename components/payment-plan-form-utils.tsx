"use client";

import { useEffect, useState } from "react";
import type { ChangeEvent } from "react";
import { Banknote, CheckCircle2, ChevronDown, Clipboard, CreditCard, ShieldCheck, Upload } from "lucide-react";
import { FrameHiddenInputs, ImageFrameTuner, defaultImageFrame, framePreviewStyle } from "@/components/image-frame-controls";
import type { ImageFrameDraft } from "@/components/image-frame-controls";
import { MercadoPagoBrandMark } from "@/components/mercadopago-payment-ui";
import { hasAllowedAdminAccess, isAllowedAdminEmail } from "@/lib/admin-access";
import { optimizeImageForUpload, readImageFrameOptions, type ImageFrameOptions, type UploadImagePreset } from "@/lib/image-optimizer";
import { formatPaymentMoney, paymentAccount } from "@/lib/payments";
import { prepararImagenParaSubir } from "@/lib/photo-upload";
import type { PaymentPlan, PaymentTargetType } from "@/lib/payments";
import { createSupabaseBrowserClient } from "@/lib/supabase/browser";
import { MODELOS_DE_TORNEO } from "@/lib/tournament-models";
import type { AccountEntitlement, ArenaData, ArenaTournament, PaymentMessage, PaymentRequest, TournamentFormat } from "@/lib/types";
import { getPhoneCountry, southAmericanPhoneCountries } from "@/lib/venue-options";
import type { SouthAmericanPhoneCountryIso } from "@/lib/venue-options";

export const tournamentFormatOptions: Array<{ value: TournamentFormat; label: string; note: string }> = [
  { value: "league", label: "Liga por fechas", note: "Apertura todos contra todos con tabla general" },
  { value: "world_cup", label: "Zonas + eliminatorias", note: "Ideal para Mundial barrial" },
  { value: "knockout", label: "Eliminacion directa", note: "Llave rapida hasta la final" }
];

// Mercado Pago queda integrado, pero no se habilita al publico hasta cerrar pruebas productivas.
const mercadoPagoPublicCheckoutEnabled = process.env.NEXT_PUBLIC_ENABLE_MERCADOPAGO === "ready";
const mercadoPagoInternalCheckoutEnabled = process.env.NEXT_PUBLIC_MERCADOPAGO_INTERNAL_TEST === "ready";
export type PaymentMethod = "manual" | "mercadopago_checkout";
const mercadoPagoCheckoutStorageKey = "fulbito:mercadopago:checkout";

export function canUseMercadoPagoCheckout(_billingPeriod: "monthly" | "annual", user?: ArenaData["user"]) {
  if (mercadoPagoPublicCheckoutEnabled) return true;
  return isAllowedAdminEmail(user?.email) || hasAllowedAdminAccess(user?.roles ?? [], user?.email);
}

export const tournamentFormatLabels: Record<TournamentFormat, string> = {
  league: "Liga por fechas",
  world_cup: "Zonas + eliminatorias",
  knockout: "Eliminacion directa"
};

function isMobileShareRuntime() {
  if (typeof navigator === "undefined") return false;
  const userAgent = navigator.userAgent || "";
  return /Android|iPhone|iPad|iPod|Mobile/i.test(userAgent) || (/Macintosh/i.test(userAgent) && navigator.maxTouchPoints > 1);
}

function whatsappShareHref(text: string) {
  const encoded = encodeURIComponent(text);
  return isMobileShareRuntime() ? `whatsapp://send?text=${encoded}` : `https://wa.me/?text=${encoded}`;
}

export function formatPromoDate(value: string) {
  const timestamp = new Date(value).getTime();
  if (!Number.isFinite(timestamp)) return "2027";
  const date = new Date(timestamp - 3 * 60 * 60 * 1000);
  const months = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"];
  return `${months[date.getUTCMonth()] ?? "mes"} ${date.getUTCFullYear()}`;
}

export function venueHadProBefore(data: ArenaData, venueId: string) {
  if (!venueId) return false;
  return data.entitlements.some((entitlement) => (
    entitlement.plan_code === "featured_venue" &&
    entitlement.target_type === "venue" &&
    entitlement.target_id === venueId
  )) || data.paymentRequests.some((request) => (
    request.plan_code === "featured_venue" &&
    request.target_type === "venue" &&
    request.target_id === venueId &&
    request.status === "approved"
  ));
}

export function venueRenewalPlan(plan: PaymentPlan): PaymentPlan {
  const renewalDiscount = plan.promotion?.renewalDiscountPercent ?? null;
  if (!renewalDiscount || renewalDiscount <= 0) return plan;
  const baseAmount = plan.regularAmount ?? plan.amount;
  const amount = Math.max(0, Math.round(baseAmount * (1 - Math.min(100, renewalDiscount) / 100)));
  return {
    ...plan,
    amount,
    regularAmount: baseAmount,
    promotion: plan.promotion ? {
      ...plan.promotion,
      badge: `${renewalDiscount}% OFF renovacion`,
      title: "Renovacion Cancha Pro",
      discountValue: renewalDiscount,
      freeMonths: 0,
      audience: "renewals"
    } : undefined
  };
}

export function annualPaymentPlan(plan: PaymentPlan): PaymentPlan {
  const monthlyAmount = Math.max(0, Math.round(plan.amount));
  if (monthlyAmount <= 0) return plan;
  return {
    ...plan,
    amount: monthlyAmount * 11,
    regularAmount: monthlyAmount * 12
  };
}

export function annualVenuePlan(plan: PaymentPlan): PaymentPlan {
  return annualPaymentPlan(plan);
}

type TournamentTeamCountOption = {
  value: number;
  label: string;
  detail: string;
};

export function getLeagueRoundCount(teamCount: number) {
  return teamCount % 2 === 0 ? teamCount - 1 : teamCount;
}

export function getLeagueMatchesPerRound(teamCount: number) {
  return Math.floor(teamCount / 2);
}

export function getLeagueTotalMatches(teamCount: number) {
  return Math.round((teamCount * (teamCount - 1)) / 2);
}

export function describeLeagueTeamCount(teamCount: number) {
  const rounds = getLeagueRoundCount(teamCount);
  const matchesPerRound = getLeagueMatchesPerRound(teamCount);
  const totalMatches = getLeagueTotalMatches(teamCount);
  const freeDateNote = teamCount % 2 === 0 ? "" : " 1 equipo queda libre por fecha.";
  return `${rounds} fechas. ${matchesPerRound} partidos por fecha, ${totalMatches} partidos totales.${freeDateNote} Todos contra todos, tabla general y campeon por puntos.`;
}

export const tournamentTeamCountOptions: Record<TournamentFormat, TournamentTeamCountOption[]> = {
  league: Array.from({ length: 29 }, (_, index) => {
    const value = index + 4;
    return { value, label: String(value), detail: describeLeagueTeamCount(value) };
  }),
  /*
    LAS CANTIDADES DE LA COPA SALEN DE COMO SE JUEGA EN LA REGION, no de la cuenta comoda de 4.

    Hasta ahora solo habia 8, 16 y 32 (todas multiplos de 4), asi que el organizador que tenia 12 o 18
    equipos no podia armar su torneo como se arma de verdad. Se agregan los dos tamaños que la practica
    sostiene:
      - 12 -> 3 zonas de 4 (formato clasico de copa sudamericana).
      - 18 -> 3 zonas de 6, tal como las Eliminatorias de CONCACAF.
    - 24 -> 6 zonas de 4: pasan 12 equipos y los 4 MEJORES TERCEROS, con cuadro de 16. Es el formato del
      Mundial de 1986 a 1994, y ya esta implementado (ver getBestThirdCount y advanceTournamentBracket).
  */
  world_cup: [
    { value: 8, label: "8", detail: "2 zonas de 4. Pasan 2 por zona y arranca en semifinales." },
    { value: 12, label: "12", detail: "3 zonas de 4. Pasan 2 por zona." },
    { value: 16, label: "16", detail: "4 zonas de 4. Pasan 2 por zona y arranca en cuartos." },
    { value: 18, label: "18", detail: "3 zonas de 6. Pasan 2 por zona, como las Eliminatorias de CONCACAF." },
    { value: 24, label: "24", detail: "6 zonas de 4. Pasan 2 por zona y los 4 mejores terceros." },
    { value: 32, label: "32", detail: "8 zonas de 4. Pasan 2 por zona y arranca en octavos." }
  ],
  knockout: [
    { value: 4, label: "4", detail: "Llave directa desde semifinales." },
    { value: 8, label: "8", detail: "Llave directa desde cuartos." },
    { value: 16, label: "16", detail: "Llave directa desde octavos." },
    { value: 32, label: "32", detail: "Llave directa desde dieciseisavos." }
  ]
};

export function getTournamentTeamCountOptions(format: TournamentFormat) {
  return tournamentTeamCountOptions[format] ?? tournamentTeamCountOptions.world_cup;
}

export function getDefaultMaxTeams(format: TournamentFormat) {
  return format === "league" ? 8 : 16;
}

/*
 * LOS MODELOS CON NOMBRE, PARA LA PANTALLA DE CREACION.
 *
 * El organizador no tiene por que saber que existe algo llamado "world_cup". Elige un modelo que se
 * llama como se llama en el futbol de verdad, y el modelo fija el formato y RECORTA las cantidades de
 * equipos que tienen sentido para el. Asi nadie arma sin querer una liga de 30 equipos cuando tenia 6
 * colegios, que es justo el error que hace que una liga de barrio no se pueda jugar.
 *
 * Los modelos viven en `lib/tournament-models.ts` (datos, con sus pruebas). Aca solo se exponen.
 */
export const modelosDeTorneo = MODELOS_DE_TORNEO;

export function getModeloPorId(modelId: string) {
  return MODELOS_DE_TORNEO.find((modelo) => modelo.id === modelId) ?? null;
}

export function getModelosDelFormato(format: TournamentFormat) {
  return MODELOS_DE_TORNEO.filter((modelo) => modelo.formato === format);
}

export function getCantidadesDeModelo(modelId: string): TournamentTeamCountOption[] {
  const modelo = getModeloPorId(modelId);
  if (!modelo) return [];
  return getTournamentTeamCountOptions(modelo.formato).filter((option) => modelo.tamanos.includes(option.value));
}

export const weekdayOptions = [
  { value: 1, label: "Lun" },
  { value: 2, label: "Mar" },
  { value: 3, label: "Mie" },
  { value: 4, label: "Jue" },
  { value: 5, label: "Vie" },
  { value: 6, label: "Sab" },
  { value: 0, label: "Dom" }
];

export function shortTime(value?: string | null) {
  return value ? value.slice(0, 5) : "";
}

export function slugify(value: string) {
  return value
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/(^-|-$)/g, "");
}

export function FlagCountrySelect({
  name,
  value,
  onChange
}: {
  name: string;
  value: SouthAmericanPhoneCountryIso;
  onChange: (value: SouthAmericanPhoneCountryIso) => void;
}) {
  const selected = getPhoneCountry(value);
  return (
    <label className="flag-country-select" title={`${selected.name} ${selected.dialCode}`}>
      <span>{selected.flag}</span>
      <select aria-label={`Pais del WhatsApp: ${selected.name}`} name={name} value={selected.iso} onChange={(event) => onChange(event.target.value as SouthAmericanPhoneCountryIso)}>
        {southAmericanPhoneCountries.map((country) => <option key={country.iso} value={country.iso}>{country.flag}</option>)}
      </select>
    </label>
  );
}

async function optimizeProofFile(file: File) {
  if (file.type === "application/pdf" || !file.type.startsWith("image/")) return file;
  return optimizeImageForUpload(file, "payment_proof");
}

async function uploadProof(userId: string, fileValue: FormDataEntryValue | null) {
  if (!(fileValue instanceof File) || fileValue.size === 0) throw new Error("Adjunta el comprobante de transferencia.");
  const supabase = createSupabaseBrowserClient();
  const optimizedProof = await optimizeProofFile(fileValue);
  const extension = optimizedProof.type === "application/pdf" ? "pdf" : optimizedProof.type === "image/webp" ? "webp" : optimizedProof.name.split(".").pop()?.toLowerCase() || "jpg";
  const proofPath = `${userId}/${Date.now().toString(36)}-${crypto.randomUUID()}.${extension}`;
  const { error } = await supabase.storage.from("payment-proofs").upload(proofPath, optimizedProof, {
    cacheControl: "3600",
    contentType: optimizedProof.type || undefined,
    upsert: false
  });
  if (error) throw error;
  return { proofPath, proofFilename: fileValue.name };
}

export type VenuePaymentMediaSet = {
  logoUrl: string | null;
  markerUrl: string | null;
  cardUrl: string | null;
  heroUrl: string | null;
  frame: ImageFrameOptions | null;
};

export function frameForDerivative(frameOptions: ImageFrameOptions | null | undefined, shape: ImageFrameOptions["shape"] = "none") {
  return { ...(frameOptions ?? {}), shape };
}

export async function uploadVenueDerivative(
  userId: string,
  venueId: string,
  fileValue: FormDataEntryValue | null,
  preset: UploadImagePreset,
  frameOptions: ImageFrameOptions | null | undefined,
  suffix: string
) {
  if (!(fileValue instanceof File) || fileValue.size === 0) return null;
  const supabase = createSupabaseBrowserClient();
  const optimized = await optimizeImageForUpload(fileValue, preset, frameOptions);
  const extension = optimized.type === "image/webp" ? "webp" : optimized.name.split(".").pop()?.toLowerCase() || "jpg";
  const path = `${userId}/${venueId}-${Date.now().toString(36)}-${crypto.randomUUID()}-${suffix}.${extension}`;
  const { error } = await supabase.storage.from("venue-photos").upload(path, optimized, {
    cacheControl: "31536000",
    contentType: optimized.type || undefined,
    upsert: false
  });
  if (error) throw error;
  return supabase.storage.from("venue-photos").getPublicUrl(path).data.publicUrl;
}

export async function uploadVenueMediaSet(userId: string, venueId: string, fileValue: FormDataEntryValue | null, frameOptions?: ImageFrameOptions | null): Promise<VenuePaymentMediaSet | null> {
  if (!(fileValue instanceof File) || fileValue.size === 0) return null;
  const logoUrl = await uploadVenueDerivative(userId, venueId, fileValue, "venue_logo", frameOptions, "logo");
  const markerUrl = await uploadVenueDerivative(userId, venueId, fileValue, "venue_marker", frameForDerivative(frameOptions, "none"), "pin");
  const cardUrl = await uploadVenueDerivative(userId, venueId, fileValue, "venue_card", frameForDerivative(frameOptions, "none"), "card");
  const heroUrl = await uploadVenueDerivative(userId, venueId, fileValue, "venue_cover", frameForDerivative(frameOptions, "none"), "hero");
  return { logoUrl, markerUrl, cardUrl, heroUrl, frame: frameOptions ?? null };
}

/**
 * LA PORTADA DEL TORNEO: SE PIDE SI SE PUEDE, Y SI NO SE SIGUE.
 *
 * ESTE ERA EL DEFECTO QUE IMPEDIA CREAR UN TORNEO, reportado por el dueño el 08/10/2026 con la captura
 * del formulario: en el paso 4, arriba de "Crear torneo", se leia "The source image cannot be decoded".
 *
 * Esa frase es el error crudo del navegador, en ingles, y llegaba asi: su telefono guarda las fotos en
 * HEIC, Chrome no sabe leer HEIC, y esta funcion mandaba el archivo DIRECTO al optimizador. El optimizador
 * fallaba, la excepcion subia hasta el envio del formulario, y el envio se cortaba ENTERO. Resultado: un
 * torneo que no se creaba por una portada que el propio paso 2 invita a saltear -"Si no tenes una ahora,
 * segui: despues la podes cambiar"-.
 *
 * La subida de la foto de un jugador y la de la tienda ya tenian el blindaje -HEIC a WebP y un plan B por
 * canvas-; esta ruta se habia quedado sin el. Ahora la conversion sale de la puerta unica
 * -`prepararImagenParaSubir`-, y la diferencia esta en QUE HACE CUANDO NO PUEDE: devuelve `null`.
 *
 * POR QUE `null` Y NO UNA EXCEPCION, QUE ES LA PARTE QUE IMPORTA. La portada es OPCIONAL, asi que un
 * archivo ilegible no puede frenar el alta: el torneo se crea sin portada, que es exactamente lo que pasa
 * cuando el usuario no sube ninguna. Un dato opcional nunca puede bloquear a uno obligatorio -y si el
 * archivo se puede leer, se sube igual que siempre.
 */
export async function uploadTournamentCover(userId: string, fileValue: FormDataEntryValue | null, frameOptions?: ImageFrameOptions | null) {
  if (!(fileValue instanceof File) || fileValue.size === 0) return null;
  const supabase = createSupabaseBrowserClient();
  const optimized = await prepararImagenParaSubir({
    fallbackName: "portada",
    file: fileValue,
    frameOptions: frameForDerivative(frameOptions, "none"),
    preset: "tournament_cover",
    size: { height: 720, width: 1280 }
  });
  if (!optimized) return null;
  const extension = optimized.type === "image/webp" ? "webp" : optimized.name.split(".").pop()?.toLowerCase() || "jpg";
  const path = `${userId}/${Date.now().toString(36)}-${crypto.randomUUID()}-invite.${extension}`;
  const { error } = await supabase.storage.from("tournament-media").upload(path, optimized, {
    cacheControl: "31536000",
    contentType: optimized.type || undefined,
    upsert: false
  });
  if (error) throw error;
  return {
    path,
    url: supabase.storage.from("tournament-media").getPublicUrl(path).data.publicUrl
  };
}

export function VenueCoverFrameField({ currentUrl }: { currentUrl?: string | null }) {
  const [preview, setPreview] = useState<string | null>(null);
  const [filename, setFilename] = useState("");
  const [frame, setFrame] = useState<ImageFrameDraft>(() => defaultImageFrame("venue"));

  useEffect(() => () => {
    if (preview) URL.revokeObjectURL(preview);
  }, [preview]);

  function onFileChange(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    setFilename(file?.name ?? "");
    setPreview((current) => {
      if (current) URL.revokeObjectURL(current);
      return file ? URL.createObjectURL(file) : null;
    });
  }

  return (
    <div className="venue-cover-frame-field">
      <label className="venue-pro-upload venue-pro-upload--framed">
        <Upload size={17} />
        <span>
          <strong>Foto o logo de la cancha</strong>
          <small>{filename || "JPG, PNG o WebP. Fulbito lo convierte a WebP liviano."}</small>
        </span>
        <input accept="image/png,image/jpeg,image/webp" name="coverFile" onChange={onFileChange} type="file" />
        <FrameHiddenInputs frame={frame} name="coverFile" />
      </label>
      {preview || currentUrl ? (
        <div className="venue-cover-frame-preview">
          <span data-frame-shape={frame.shape} style={framePreviewStyle(frame)}>
            <img alt="" src={preview || currentUrl || ""} />
          </span>
          <ImageFrameTuner allowNoShape frame={frame} label="Ajusta publicacion" onFrameChange={setFrame} variant="venue" />
        </div>
      ) : null}
    </div>
  );
}

export function TournamentCoverFrameField({ disabled }: { disabled?: boolean }) {
  const [preview, setPreview] = useState<string | null>(null);
  const [filename, setFilename] = useState("");
  const [frame, setFrame] = useState<ImageFrameDraft>(() => defaultImageFrame("wide"));

  useEffect(() => () => {
    if (preview) URL.revokeObjectURL(preview);
  }, [preview]);

  function onFileChange(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    setFilename(file?.name ?? "");
    setPreview((current) => {
      if (current) URL.revokeObjectURL(current);
      return file ? URL.createObjectURL(file) : null;
    });
  }

  return (
    <div className="venue-cover-frame-field tournament-cover-frame-field">
      <label className="venue-pro-upload venue-pro-upload--framed">
        <Upload size={17} />
        <span>
          <strong>Imagen para invitacion</strong>
          <small>{filename || "Escudo, club o foto del torneo. Se guarda como WebP liviano."}</small>
        </span>
        <input accept="image/png,image/jpeg,image/webp" disabled={disabled} name="tournamentCoverFile" onChange={onFileChange} type="file" />
        <FrameHiddenInputs frame={frame} name="tournamentCoverFile" />
      </label>
      {preview ? (
        <div className="venue-cover-frame-preview">
          <span data-frame-shape={frame.shape} style={framePreviewStyle(frame)}>
            <img alt="" src={preview} />
          </span>
          <ImageFrameTuner allowNoShape frame={frame} label="Ajusta preview WhatsApp" onFrameChange={setFrame} variant="wide" />
        </div>
      ) : null}
    </div>
  );
}

export async function createPaymentRequest({
  userId,
  plan,
  targetType,
  targetId,
  title,
  note,
  proofFile,
  metadata = {}
}: {
  userId: string;
  plan: PaymentPlan;
  targetType: PaymentTargetType;
  targetId: string | null;
  title: string;
  note: string;
  proofFile: FormDataEntryValue | null;
  metadata?: Record<string, unknown>;
}) {
  const supabase = createSupabaseBrowserClient();
  const { data: block, error: blockError } = await supabase
    .from("user_blocks")
    .select("reason")
    .eq("blocked_user_id", userId)
    .maybeSingle();
  if (blockError) throw blockError;
  if (block) throw new Error(block.reason || "Tu cuenta esta bloqueada para enviar nuevos comprobantes. Escribile al admin de Fulbito.");

  const { data: existingRequest, error: existingError } = await supabase
    .from("payment_requests")
    .select("id")
    .eq("requester_id", userId)
    .eq("plan_code", plan.code)
    .in("status", ["checkout_pending", "pending_review"])
    .limit(1)
    .maybeSingle();
  if (existingError) throw existingError;
  if (existingRequest) throw new Error("Ya tenes una operacion pendiente para este plan. Espera la confirmacion o la cancelacion automatica.");

  const proof = plan.amount > 0 ? await uploadProof(userId, proofFile) : { proofPath: null, proofFilename: null };
  const promotionNote = plan.promotion
    ? `Promo ${plan.promotion.badge}: ${formatPaymentMoney(plan.regularAmount ?? plan.amount)} -> ${formatPaymentMoney(plan.amount)}`
    : "";
  const payerNote = [note, promotionNote].filter(Boolean).join(" / ") || null;
  const { data: request, error: requestError } = await supabase
    .from("payment_requests")
    .insert({
      requester_id: userId,
      plan_code: plan.code,
      target_type: targetType,
      target_id: targetId,
      title,
      amount: plan.amount,
      proof_path: proof.proofPath,
      proof_filename: proof.proofFilename,
      payer_note: payerNote,
      metadata
    })
    .select()
    .single();
  if (requestError) {
    if (proof.proofPath) await supabase.storage.from("payment-proofs").remove([proof.proofPath]);
    throw requestError;
  }

  const { data: message, error: messageError } = await supabase
    .from("payment_messages")
    .insert({
      payment_request_id: request.id,
      sender_id: userId,
      body: note || `Comprobante enviado para ${title}.`
    })
    .select()
    .single();
  if (messageError) throw messageError;

  return { request: request as PaymentRequest, message: message as PaymentMessage };
}

export async function createMercadoPagoCheckoutRequest({
  plan,
  targetType,
  targetId,
  title,
  note,
  metadata = {}
}: {
  plan: PaymentPlan;
  targetType: PaymentTargetType;
  targetId: string | null;
  title: string;
  note: string;
  metadata?: Record<string, unknown>;
}) {
  const response = await fetch("/api/payments/mercadopago/preference", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      planCode: plan.code,
      targetType,
      targetId,
      title,
      amount: plan.amount,
      note,
      metadata
    })
  });
  const payload = await response.json() as { request?: PaymentRequest; checkoutUrl?: string; error?: string };
  if (!response.ok || !payload.request || !payload.checkoutUrl) {
    throw new Error(payload.error || "No se pudo iniciar el pago con Mercado Pago.");
  }
  return { request: payload.request, checkoutUrl: payload.checkoutUrl };
}

export function rememberMercadoPagoCheckout(paymentRequestId: string) {
  window.sessionStorage.setItem(mercadoPagoCheckoutStorageKey, JSON.stringify({
    paymentRequestId,
    createdAt: Date.now()
  }));
}

export function readRememberedMercadoPagoCheckout() {
  const raw = window.sessionStorage.getItem(mercadoPagoCheckoutStorageKey);
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as { paymentRequestId?: unknown; createdAt?: unknown };
    const paymentRequestId = typeof parsed.paymentRequestId === "string" ? parsed.paymentRequestId : "";
    const createdAt = typeof parsed.createdAt === "number" ? parsed.createdAt : 0;
    return paymentRequestId ? { paymentRequestId, createdAt } : null;
  } catch {
    return null;
  }
}

export function clearRememberedMercadoPagoCheckout() {
  window.sessionStorage.removeItem(mercadoPagoCheckoutStorageKey);
}

export async function cancelRememberedMercadoPagoCheckout(paymentRequestId: string) {
  const response = await fetch("/api/payments/mercadopago/cancel-checkout", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ paymentRequestId })
  });
  const payload = await response.json().catch(() => ({})) as {
    cancelled?: boolean;
    error?: string;
    reason?: string;
    request?: PaymentRequest;
    status?: string;
  };
  if (!response.ok && !payload.error) {
    payload.error = `No pudimos preparar un nuevo intento de pago. Codigo ${response.status}.`;
  }
  return payload;
}

export function PaymentMethodChoice({
  amount,
  billingPeriod,
  disabled,
  user,
  value,
  onChange
}: {
  amount: number;
  billingPeriod: "monthly" | "annual";
  disabled?: boolean;
  user: ArenaData["user"];
  value: PaymentMethod;
  onChange: (value: PaymentMethod) => void;
}) {
  if (amount <= 0) return null;
  const canUseMercadoPago = canUseMercadoPagoCheckout(billingPeriod, user);
  const internalLabMode = canUseMercadoPago && !mercadoPagoPublicCheckoutEnabled;
  return (
    <section className="payment-method-choice" aria-label="Metodo de pago">
      <header>
        <div>
          <strong>Como queres pagar</strong>
          <span>{canUseMercadoPago ? internalLabMode ? "Modo prueba interno: solo tu usuario puede abrir Mercado Pago." : "Elegi pago automatico o transferencia con comprobante." : "Por ahora el alta se confirma con transferencia. Mercado Pago queda preparado para activar mas adelante."}</span>
        </div>
        <b>{formatPaymentMoney(amount)}</b>
      </header>
      <div>
        <button className={value === "manual" ? "is-active" : ""} disabled={disabled} onClick={() => onChange("manual")} type="button">
          <Banknote size={18} />
          <span>
            <b>Transferencia</b>
            <small>Copias alias o CVU, subis comprobante y Fulbito lo revisa.</small>
          </span>
        </button>
        <button
          aria-disabled={!canUseMercadoPago}
          className={`${value === "mercadopago_checkout" && canUseMercadoPago ? "is-active" : ""} ${!canUseMercadoPago ? "is-coming-soon" : ""}`.trim()}
          disabled={disabled || !canUseMercadoPago}
          onClick={() => {
            if (!canUseMercadoPago) return;
            onChange("mercadopago_checkout");
          }}
          title={canUseMercadoPago ? "Pago unico con cuenta Mercado Pago" : "Mercado Pago proximamente"}
          type="button"
        >
          <CreditCard size={18} />
          <span>
            <MercadoPagoBrandMark />
            <small>{canUseMercadoPago ? internalLabMode ? "Prueba interna" : "Pagas online y el beneficio se activa al aprobar." : "Proximamente"}</small>
          </span>
        </button>
      </div>
      {value === "mercadopago_checkout" && canUseMercadoPago ? (
        <div className="mercado-pago-payment-brief">
          <ShieldCheck size={18} />
          <span>
            <strong>Pago seguro con Mercado Pago</strong>
            <small>Te llevamos a Mercado Pago. Cuando el pago queda aprobado, volves a Fulbito y el beneficio se activa automaticamente.</small>
            <ol>
              <li>Confirmas el beneficio aca.</li>
              <li>Pagas en Mercado Pago.</li>
              <li>Fulbito actualiza tus beneficios.</li>
            </ol>
          </span>
        </div>
      ) : null}
    </section>
  );
}

export function InlinePaymentAccount({ amount, periodLabel = "mes" }: { amount: number; periodLabel?: string }) {
  const [copied, setCopied] = useState("");

  async function copyValue(value: string, label: string) {
    try {
      await navigator.clipboard.writeText(value);
      setCopied(`${label} copiado`);
      window.setTimeout(() => setCopied(""), 1600);
    } catch {
      setCopied("No se pudo copiar");
    }
  }

  return (
    <div className="inline-payment-account">
      <span>{amount > 0 ? `Transferi ${formatPaymentMoney(amount)} por ${periodLabel} y adjunta el comprobante` : "Promo bonificada: no tenes que transferir para esta alta. Fulbito solo valida la cancha."}</span>
      <button onClick={() => copyValue(paymentAccount.alias, "Alias")} type="button">
        <span>Alias</span>
        <b>{paymentAccount.alias}</b>
        <Clipboard size={15} />
      </button>
      <button onClick={() => copyValue(paymentAccount.cvu, "CVU")} type="button">
        <span>CVU</span>
        <b>{paymentAccount.cvu}</b>
        <Clipboard size={15} />
      </button>
      {copied ? <small>{copied}</small> : null}
    </div>
  );
}

export function ProofField({
  ready,
  sent,
  disabled,
  onReady
}: {
  ready: boolean;
  sent?: boolean;
  disabled?: boolean;
  onReady: (ready: boolean) => void;
}) {
  return (
    <label className={`proof-upload ${sent ? "is-sent" : ""} ${disabled ? "is-disabled" : ""}`}>
      <Upload size={17} />
      <span>{sent ? "Comprobante enviado" : ready ? "Comprobante adjunto" : "Adjuntar comprobante"}</span>
      <input
        accept="image/png,image/jpeg,image/webp,application/pdf"
        disabled={disabled || sent}
        name="proofFile"
        onChange={(event) => {
          const file = event.target.files?.[0];
          onReady(Boolean(file));
        }}
        type="file"
      />
    </label>
  );
}

/**
 * LOS DIAS EN QUE SE JUEGA: LOS ELIGE EL ORGANIZADOR, Y ALCANZA CON UNO.
 *
 * ACA HUBO UN DEFECTO GRAVE, Y FUE PROPIO. El 08/10/2026, al hacer obligatorios la fecha de inicio y el
 * horario, le puse `required` a CADA casilla de dia creyendo aplicar la regla de HTML para grupos. Esa
 * regla es la de los botones de radio, NO la de las casillas: en una casilla, `required` significa "ESTA
 * casilla tiene que estar marcada", asi que con siete casillas obligatorias el navegador exigio las SIETE.
 *
 * El resultado fue exactamente lo que reporto el dueño: "no me da la opcion de que el boton cree el torneo
 * si no marco de lunes a domingo, y el usuario deberia elegir que dia se va a realizar el torneo". Un
 * torneo de los sabados era imposible de crear.
 *
 * La regla correcta es la que el dijo: el usuario elige QUE dias. Y la exige la aplicacion, no el
 * navegador, porque "al menos un dia" no es una regla que HTML sepa expresar en un grupo de casillas.
 * Quien la aplica es el alta -ver `faltantesParaCrear`-, que apaga el boton de crear y dice que falta.
 *
 * Los dias se siguen marcando de a uno, y el que organiza los cambia cuando quiere: eso no se toca.
 */
export function WeekdayPicker({
  defaultValues = [6],
  disabled = false,
  requerido = false,
  unSoloDia = false
}: {
  defaultValues?: number[];
  disabled?: boolean;
  requerido?: boolean;
  /**
   * Una copa de un dia se juega UN dia, y el control tiene que impedirlo, no pedirlo por favor.
   *
   * Pedido del dueño el 08/10/2026: "suponte que es un torneo que es en un solo dia, un torneo rapido: no
   * puede haber seleccion de varios dias, solamente tiene que poder seleccionar un solo dia".
   *
   * Y tiene razon por una razon de producto, no de validacion: si el modelo dice que se juega en una
   * jornada, marcar tres dias no es "una eleccion que despues se corrige", es una contradiccion que la
   * agenda del torneo no puede resolver. Se comporta como un boton de radio -elegir un dia suelta el
   * anterior-, que es la unica forma de que la pantalla diga la verdad todo el tiempo.
   */
  unSoloDia?: boolean;
}) {
  /*
   * El `onChange` vive en el `fieldset` y no en cada casilla: React propaga los eventos de los hijos, asi
   * que una sola funcion cubre los siete y no hay que pasar un manejador siete veces. Solo actua cuando la
   * casilla que cambio quedo MARCADA -desmarcar una no tiene que marcar otra-.
   */
  function alCambiar(event: React.ChangeEvent<HTMLFieldSetElement>) {
    if (!unSoloDia) return;
    const casilla = event.target as unknown as HTMLInputElement;
    if (!casilla.checked) return;
    for (const otra of event.currentTarget.querySelectorAll<HTMLInputElement>('input[name="playableWeekdays"]')) {
      if (otra !== casilla) otra.checked = false;
    }
  }

  return (
    <fieldset
      className={unSoloDia ? "weekday-picker is-un-solo-dia" : "weekday-picker"}
      data-requerido={requerido ? "1" : undefined}
      onChange={alCambiar}
    >
      <legend>{unSoloDia ? "El dia del torneo" : "Dias del torneo"}</legend>
      <div>
        {weekdayOptions.map((day) => (
          <label key={day.value}>
            <input defaultChecked={defaultValues.includes(day.value)} disabled={disabled} name="playableWeekdays" type="checkbox" value={day.value} />
            <span>{day.label}</span>
          </label>
        ))}
      </div>
      {unSoloDia ? (
        <small className="weekday-picker__ayuda">Es una copa de un dia: elegi uno. Si cambias de dia, se mueve.</small>
      ) : requerido ? (
        <small className="weekday-picker__ayuda">Elegi los dias que se juega. Alcanza con uno.</small>
      ) : null}
    </fieldset>
  );
}

export function isRequestPending(request?: PaymentRequest) {
  return request?.status === "pending_review" || request?.status === "checkout_pending";
}

export function pendingRequestMessage(request?: PaymentRequest) {
  if (request?.status === "checkout_pending") return "Hay un pago sin terminar. Si volviste sin pagar, podes reintentar desde aca.";
  if (request?.status === "pending_review") return "Ya enviaste un comprobante. Fulbito lo esta revisando.";
  return "";
}

export function CheckoutPendingReset({
  request,
  onCancelled
}: {
  request?: PaymentRequest;
  onCancelled: (request: PaymentRequest) => void;
}) {
  const [pending, setPending] = useState(false);
  const [message, setMessage] = useState("");
  if (!request || (request.status !== "checkout_pending" && request.status !== "pending_review")) return null;
  const isMercadoPagoCheckout = request.status === "checkout_pending" && request.payment_provider === "mercadopago";

  async function cancelCheckout() {
    if (!request || pending) return;
    setPending(true);
    setMessage("");
    try {
      const result = await cancelRememberedMercadoPagoCheckout(request.id);
      if (result.cancelled && result.request) {
        onCancelled(result.request);
        setMessage("Listo. Ya podes intentar el pago otra vez.");
        return;
      }
      setMessage(result.error || result.reason || (result.request ? "Mercado Pago ya actualizo este pago. Actualiza la app y revisa tus beneficios." : "No pudimos reintentar desde aca. Actualiza la app y proba de nuevo."));
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "No pudimos preparar el reintento.");
    } finally {
      setPending(false);
    }
  }

  return (
    <div className="checkout-pending-reset">
      <strong>{isMercadoPagoCheckout ? "Pago sin terminar" : "Solicitud en revision"}</strong>
      <span>{isMercadoPagoCheckout ? "Si volviste sin pagar, reintenta desde aca. No tenes que cargar los datos otra vez." : "Ya recibimos esta solicitud. Si necesitabas corregir algo, podes preparar un nuevo intento."}</span>
      <button disabled={pending} onClick={cancelCheckout} type="button">
        {pending ? "Preparando..." : isMercadoPagoCheckout ? "Reintentar pago" : "Preparar nuevo intento"}
      </button>
      {message ? <small>{message}</small> : null}
    </div>
  );
}

export function isEntitlementActive(entitlement: AccountEntitlement, now = Date.now()) {
  return !entitlement.expires_at || new Date(entitlement.expires_at).getTime() > now;
}

export function daysLeft(value: string | null) {
  if (!value) return "Activo";
  const diff = new Date(value).getTime() - Date.now();
  if (diff <= 0) return "Vencido";
  const days = Math.ceil(diff / (24 * 60 * 60 * 1000));
  return `${days} dias`;
}

export function formatBenefitDate(value: string | null) {
  if (!value) return "Sin vencimiento";
  const timestamp = new Date(value).getTime();
  if (!Number.isFinite(timestamp)) return "Sin vencimiento";
  const date = new Date(timestamp - 3 * 60 * 60 * 1000);
  const months = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"];
  const day = String(date.getUTCDate()).padStart(2, "0");
  return `${day}-${months[date.getUTCMonth()] ?? "mes"}-${date.getUTCFullYear()}`;
}

export function TournamentInviteLink({ tournament }: { tournament: ArenaTournament }) {
  const [href, setHref] = useState("");
  const [invite, setInvite] = useState<{ id: string; code: string; expires_at: string | null; max_uses: number | null; use_count: number; revoked_at?: string | null } | null>(null);
  const [message, setMessage] = useState("");

  useEffect(() => {
    let cancelled = false;
    async function buildHref() {
      setMessage("");
      let joinUrl = `${window.location.origin}/?join=${encodeURIComponent(tournament.slug)}`;
      try {
        const response = await fetch("/api/invite-links", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ kind: "tournament_team", tournamentId: tournament.id })
        });
        const result = (await response.json()) as { invite?: { id: string; code: string; expires_at: string | null; max_uses: number | null; use_count: number; revoked_at?: string | null }; error?: string };
        if (response.ok && result.invite?.code) {
          joinUrl = `${window.location.origin}/i/${encodeURIComponent(result.invite.code)}`;
          if (!cancelled) setInvite(result.invite);
        }
      } catch {
        // Keep the legacy link available if the invite API is temporarily unavailable.
      }
      const text = `Te invito a jugar ${tournament.name} en Fulbito Arena. Entra a ${joinUrl}, crea o elegi tu equipo y carga el plantel para sumarte a la copa.`;
      if (!cancelled) setHref(whatsappShareHref(text));
    }
    buildHref();
    return () => {
      cancelled = true;
    };
  }, [tournament.id, tournament.name, tournament.slug]);

  async function revokeInvite() {
    if (!invite) return;
    setMessage("Revocando enlace...");
    try {
      const response = await fetch("/api/invite-links", {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ inviteId: invite.id })
      });
      const result = (await response.json()) as { invite?: { revoked_at?: string | null }; error?: string };
      if (!response.ok) throw new Error(result.error || "No se pudo revocar el enlace.");
      setHref("");
      setInvite((current) => current ? { ...current, revoked_at: result.invite?.revoked_at ?? new Date().toISOString() } : current);
      setMessage("Enlace revocado. Al volver a abrir este panel se genera uno nuevo.");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "No se pudo revocar el enlace.");
    }
  }

  if (!href && !message) return null;
  return (
    <div className="whatsapp-invite-stack">
      {href ? <a className="whatsapp-invite" href={href} rel="noreferrer" target="_blank">Invitar equipos por WhatsApp</a> : null}
      {invite ? (
        <small>
          Token: {invite.revoked_at ? "revocado" : invite.expires_at ? `vence ${formatBenefitDate(invite.expires_at)}` : "sin vencimiento"}
          {` / usos ${invite.use_count}${invite.max_uses ? `/${invite.max_uses}` : ""}`}
        </small>
      ) : null}
      {invite && !invite.revoked_at ? <button className="whatsapp-invite-revoke" onClick={revokeInvite} type="button">Revocar enlace</button> : null}
      {message ? <small>{message}</small> : null}
    </div>
  );
}

function entitlementTitle(entitlement: AccountEntitlement, data: ArenaData) {
  if (entitlement.plan_code === "tournament_pro") {
    const tournament = data.tournaments.find((item) => item.id === entitlement.target_id);
    return tournament ? `Torneo Pro - ${tournament.name}` : "Torneo Pro";
  }
  if (entitlement.plan_code === "team_pro") {
    const team = data.teams.find((item) => item.id === entitlement.target_id);
    return team ? `Equipo Pro - ${team.name}` : "Equipo Pro";
  }
  if (entitlement.plan_code === "featured_venue") {
    const venue = data.venues.find((item) => item.id === entitlement.target_id);
    return venue ? `Cancha destacada - ${venue.name}` : "Cancha destacada";
  }
  return "Sponsor local";
}

function ActiveBenefitCard({ entitlement, data }: { entitlement: AccountEntitlement; data: ArenaData }) {
  const [open, setOpen] = useState(false);
  const title = entitlementTitle(entitlement, data);

  return (
    <article className={`active-benefit-card ${open ? "is-open" : ""}`}>
      <button onClick={() => setOpen((current) => !current)} type="button">
        <CheckCircle2 size={17} />
        <span>
          <b>{title}</b>
          <small>{entitlement.expires_at ? `Quedan ${daysLeft(entitlement.expires_at)} / vence ${formatBenefitDate(entitlement.expires_at)}` : "Activo sin vencimiento"}</small>
        </span>
        <ChevronDown size={18} />
      </button>
      {open ? (
        <div>
          <p>Este beneficio ya esta comprado. No hace falta volver a pagarlo hasta que venza.</p>
        <small>Periodo mensual: 30 dias desde la activacion del beneficio.</small>
      </div>
      ) : null}
    </article>
  );
}

export function ActiveBenefitsPanel({
  entitlements,
  data,
  autoOpenKey = 0,
  showEmpty = false
}: {
  entitlements: AccountEntitlement[];
  data: ArenaData;
  autoOpenKey?: number;
  showEmpty?: boolean;
}) {
  const [open, setOpen] = useState(false);
  useEffect(() => {
    if (autoOpenKey > 0) setOpen(true);
  }, [autoOpenKey]);
  if (!entitlements.length) {
    if (!showEmpty) return null;
    return (
      <section className="active-benefits-panel active-benefits-panel--empty is-open" id="active-pro-benefits">
        <div className="active-benefits-panel__empty">
          <CheckCircle2 size={18} />
          <div>
            <strong>No tenes beneficios Pro activos</strong>
            <span>Los beneficios disponibles aparecen abajo. Toca cada tarjeta para ver que incluye y como activarlo.</span>
          </div>
        </div>
      </section>
    );
  }
  const shortestBenefit = entitlements
    .map((entitlement) => entitlement.expires_at)
    .filter(Boolean)
    .sort((a, b) => new Date(a as string).getTime() - new Date(b as string).getTime())[0] ?? null;

  return (
    <section className={`active-benefits-panel ${open ? "is-open" : ""}`} id="active-pro-benefits">
      <button className="active-benefits-panel__toggle" onClick={() => setOpen((current) => !current)} type="button">
        <CheckCircle2 size={18} />
        <div>
          <strong>Beneficios activos</strong>
          <span>{entitlements.length} activos{shortestBenefit ? ` / proximo vencimiento ${formatBenefitDate(shortestBenefit)}` : ""}</span>
        </div>
        <ChevronDown size={18} />
      </button>
      {open ? (
        <div>
          {entitlements.map((entitlement) => (
            <ActiveBenefitCard data={data} entitlement={entitlement} key={entitlement.id} />
          ))}
        </div>
      ) : null}
    </section>
  );
}

