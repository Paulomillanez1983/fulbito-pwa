import type { LiveStreamVisibility, StreamSafetyReviewStatus } from "@/lib/types";

export type StreamSafetyStatus = "not_declared" | "no_minors" | "minors_authorized" | "needs_review" | "minors_blocked";
export type StreamChatPolicy = "platform_default" | "moderated" | "off";
export type StreamReplayPolicy = "available" | "pending_review" | "blocked";

export type StreamSafetyInput = {
  containsMinors?: unknown;
  noMinorsConfirmed?: unknown;
  guardianConsentConfirmed?: unknown;
  organizationAuthorized?: unknown;
  privacyNoticeAccepted?: unknown;
  responsibleAdultName?: unknown;
  responsibleAdultContact?: unknown;
  participantCount?: unknown;
  guardianConsentCount?: unknown;
};

export type StreamSafetyDecision = {
  allowed: boolean;
  error: string | null;
  notice: string | null;
  visibility: LiveStreamVisibility;
  values: {
    contains_minors: boolean;
    safety_status: StreamSafetyStatus;
    responsible_adult_name: string | null;
    responsible_adult_contact: string | null;
    guardian_consent_required: boolean;
    guardian_consent_confirmed: boolean;
    organization_authorized: boolean;
    privacy_notice_accepted: boolean;
    participant_count: number;
    guardian_consent_count: number;
    chat_policy: StreamChatPolicy;
    replay_policy: StreamReplayPolicy;
    safety_review_status: StreamSafetyReviewStatus;
    safety_notes: string | null;
  };
};

export function minorSafetyFromFormData(form: FormData): StreamSafetyInput {
  return {
    containsMinors: String(form.get("containsMinors") || "") === "yes",
    noMinorsConfirmed: String(form.get("containsMinors") || "") === "no",
    guardianConsentConfirmed: form.get("guardianConsentConfirmed") === "on",
    organizationAuthorized: form.get("organizationAuthorized") === "on",
    privacyNoticeAccepted: form.get("privacyNoticeAccepted") === "on",
    responsibleAdultName: String(form.get("responsibleAdultName") || ""),
    responsibleAdultContact: String(form.get("responsibleAdultContact") || ""),
    participantCount: String(form.get("participantCount") || "0"),
    guardianConsentCount: String(form.get("guardianConsentCount") || "0")
  };
}

function bool(value: unknown) {
  return value === true || value === "true" || value === "on" || value === "1";
}

function cleanText(value: unknown, maxLength: number) {
  const text = String(value ?? "").trim().replace(/\s+/g, " ");
  return text ? text.slice(0, maxLength) : "";
}

function cleanCount(value: unknown) {
  const count = Number(value ?? 0);
  if (!Number.isFinite(count) || count < 0) return 0;
  return Math.min(Math.floor(count), 200);
}

export function decideStreamSafety(input: StreamSafetyInput | null | undefined, requestedVisibility: LiveStreamVisibility): StreamSafetyDecision {
  const containsMinors = bool(input?.containsMinors);
  const noMinorsConfirmed = bool(input?.noMinorsConfirmed);
  const guardianConsentConfirmed = bool(input?.guardianConsentConfirmed);
  const organizationAuthorized = bool(input?.organizationAuthorized);
  const privacyNoticeAccepted = bool(input?.privacyNoticeAccepted);
  const responsibleAdultName = cleanText(input?.responsibleAdultName, 120);
  const responsibleAdultContact = cleanText(input?.responsibleAdultContact, 120);
  const participantCount = cleanCount(input?.participantCount);
  const guardianConsentCount = cleanCount(input?.guardianConsentCount);
  const declared = containsMinors || noMinorsConfirmed;

  const baseValues = {
    contains_minors: containsMinors,
    safety_status: "not_declared" as StreamSafetyStatus,
    responsible_adult_name: responsibleAdultName || null,
    responsible_adult_contact: responsibleAdultContact || null,
    guardian_consent_required: containsMinors,
    guardian_consent_confirmed: guardianConsentConfirmed,
    organization_authorized: organizationAuthorized,
    privacy_notice_accepted: privacyNoticeAccepted,
    participant_count: participantCount,
    guardian_consent_count: Math.min(guardianConsentCount, participantCount),
    chat_policy: "platform_default" as StreamChatPolicy,
    replay_policy: "available" as StreamReplayPolicy,
    safety_review_status: "draft" as StreamSafetyReviewStatus,
    safety_notes: null
  };

  if (!declared) {
    return {
      allowed: false,
      error: "Antes de transmitir, declara si hay menores identificables en el partido.",
      notice: null,
      visibility: requestedVisibility,
      values: baseValues
    };
  }

  if (!containsMinors) {
    return {
      allowed: true,
      error: null,
      notice: "Transmision habilitada con declaracion sin menores.",
      visibility: requestedVisibility,
      values: {
        ...baseValues,
        safety_status: "no_minors",
        safety_review_status: "approved",
        privacy_notice_accepted: true,
        safety_notes: "El operador declaro que no hay menores identificables."
      }
    };
  }

  const hasResponsibleAdult = responsibleAdultName.length >= 3;
  const authorized = hasResponsibleAdult && guardianConsentConfirmed && organizationAuthorized && privacyNoticeAccepted;
  if (!authorized) {
    return {
      allowed: false,
      error: "Para transmitir menores hace falta adulto responsable, autorizacion de imagen y aceptacion de privacidad.",
      notice: null,
      visibility: requestedVisibility === "private" ? "private" : "unlisted",
      values: {
        ...baseValues,
        safety_status: "needs_review",
        safety_review_status: "pending_review",
        chat_policy: "off",
        replay_policy: "blocked",
        safety_notes: "Declaracion incompleta para menores."
      }
    };
  }

  return {
    allowed: true,
    error: null,
    notice: "Modo menores creado: queda protegido hasta tener consentimiento y aprobacion admin.",
    visibility: requestedVisibility === "private" ? "private" : "unlisted",
    values: {
      ...baseValues,
      safety_status: "needs_review",
      safety_review_status: "pending_review",
      chat_policy: "off",
      replay_policy: "blocked",
      safety_notes: "El operador declaro autorizacion adulta; requiere consentimiento verificable y aprobacion admin."
    }
  };
}
